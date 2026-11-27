import * as http from 'node:http';
import * as crypto from 'node:crypto';
import type { ChaosConfig, ChaosLogEntry, FlagValue } from '@flagsmith-devex/core';

export const DEFAULT_CHAOS_CONFIG: ChaosConfig = {
  enabled: false,
  latencyMs: 0,
  errorRatePercent: 0,
  forceOutage: false,
  overrides: {},
};

const PROXY_PORT = Number(process.env.PROXY_PORT ?? 8090);
const CONTROL_PORT = Number(process.env.CONTROL_PORT ?? 8091);
const TARGET_URL = (process.env.TARGET_URL ?? 'http://localhost:8000').replace(/\/+$/, '');
const MAX_LOGS = 200;

let currentConfig: ChaosConfig = structuredClone(DEFAULT_CHAOS_CONFIG);
const logs: ChaosLogEntry[] = [];
const sseClients = new Set<http.ServerResponse>();

function setCorsHeaders(req: http.IncomingMessage, res: http.ServerResponse): void {
  const origin = req.headers.origin ?? '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Environment-Key, X-Flagsmith-Client, Accept');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
}

function readBody(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function recordLog(entry: ChaosLogEntry): void {
  logs.push(entry);
  if (logs.length > MAX_LOGS) {
    logs.shift();
  }
  const payload = `data: ${JSON.stringify(entry)}\n\n`;
  for (const client of sseClients) {
    client.write(payload);
  }
}

interface RawSdkFlag {
  feature?: { name?: string };
  enabled?: boolean;
  feature_state_value?: FlagValue;
  [key: string]: unknown;
}

function applyOverridesToPayload(
  rawJson: unknown,
  overrides: ChaosConfig['overrides']
): { data: unknown; modified: boolean } {
  let modified = false;

  const patchFlagList = (list: RawSdkFlag[]): void => {
    for (const item of list) {
      const name = item.feature?.name;
      if (!name) continue;
      const override = overrides[name];
      if (!override) continue;

      if (override.enabled !== undefined) {
        item.enabled = override.enabled;
        modified = true;
      }
      if (override.value !== undefined) {
        item.feature_state_value = override.value;
        modified = true;
      }
    }
  };

  if (Array.isArray(rawJson)) {
    patchFlagList(rawJson as RawSdkFlag[]);
  } else if (rawJson && typeof rawJson === 'object' && Array.isArray((rawJson as { flags?: unknown }).flags)) {
    patchFlagList((rawJson as { flags: RawSdkFlag[] }).flags);
  }

  return { data: rawJson, modified };
}

export function startChaosRelay(): { proxyServer: http.Server; controlServer: http.Server } {
  const proxyServer = http.createServer(async (req, res) => {
    setCorsHeaders(req, res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const startTime = Date.now();
    const reqPath = req.url ?? '/';
    const method = req.method ?? 'GET';
    let chaosApplied: ChaosLogEntry['chaosApplied'] = 'NONE';

    try {
      if (currentConfig.enabled && currentConfig.forceOutage) {
        chaosApplied = 'OUTAGE';
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Chaos Relay: Forced Flagsmith Outage (503)' }));
        recordLog({
          id: crypto.randomUUID(),
          timestamp: new Date().toISOString(),
          method,
          path: reqPath,
          statusCode: 503,
          durationMs: Date.now() - startTime,
          chaosApplied,
        });
        return;
      }

      if (currentConfig.enabled && currentConfig.latencyMs > 0) {
        chaosApplied = 'LATENCY';
        await sleep(currentConfig.latencyMs);
      }

      if (
        currentConfig.enabled &&
        currentConfig.errorRatePercent > 0 &&
        Math.random() * 100 < currentConfig.errorRatePercent
      ) {
        chaosApplied = 'ERROR_INJECTED';
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Chaos Relay: Injected Random 500 Error' }));
        recordLog({
          id: crypto.randomUUID(),
          timestamp: new Date().toISOString(),
          method,
          path: reqPath,
          statusCode: 500,
          durationMs: Date.now() - startTime,
          chaosApplied,
        });
        return;
      }

      const bodyBuffer = method === 'GET' || method === 'HEAD' ? undefined : await readBody(req);
      const forwardHeaders: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers)) {
        if (!v) continue;
        const lower = k.toLowerCase();
        if (lower === 'host' || lower === 'accept-encoding' || lower === 'content-length') continue;
        forwardHeaders[k] = Array.isArray(v) ? v.join(', ') : v;
      }

      const upstreamRes = await fetch(`${TARGET_URL}${reqPath}`, {
        method,
        headers: forwardHeaders,
        body: bodyBuffer && bodyBuffer.length > 0 ? new Uint8Array(bodyBuffer) : undefined,
      });

      const contentType = upstreamRes.headers.get('content-type') ?? '';
      let responseBuffer = Buffer.from(await upstreamRes.arrayBuffer());

      const hasOverrides = currentConfig.enabled && Object.keys(currentConfig.overrides).length > 0;
      const isFlagEndpoint = reqPath.includes('/api/v1/flags') || reqPath.includes('/api/v1/identities');

      if (hasOverrides && isFlagEndpoint && upstreamRes.ok && contentType.includes('application/json')) {
        try {
          const parsed = JSON.parse(responseBuffer.toString('utf-8')) as unknown;
          const { data, modified } = applyOverridesToPayload(parsed, currentConfig.overrides);
          if (modified) {
            chaosApplied = 'OVERRIDE';
            responseBuffer = Buffer.from(JSON.stringify(data), 'utf-8');
          }
        } catch {
          // Non-JSON or unexpected shape; pass through untouched
        }
      }

      const outHeaders: Record<string, string> = {};
      upstreamRes.headers.forEach((value, key) => {
        const lower = key.toLowerCase();
        if (lower === 'content-length' || lower === 'transfer-encoding' || lower.startsWith('access-control-')) {
          return;
        }
        outHeaders[key] = value;
      });
      outHeaders['content-length'] = String(responseBuffer.length);

      res.writeHead(upstreamRes.status, outHeaders);
      res.end(responseBuffer);

      recordLog({
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        method,
        path: reqPath,
        statusCode: upstreamRes.status,
        durationMs: Date.now() - startTime,
        chaosApplied,
      });
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: 'Chaos Relay: Upstream Flagsmith unreachable',
          details: err instanceof Error ? err.message : String(err),
        })
      );
      recordLog({
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        method,
        path: reqPath,
        statusCode: 502,
        durationMs: Date.now() - startTime,
        chaosApplied: 'ERROR_INJECTED',
      });
    }
  });

  const controlServer = http.createServer(async (req, res) => {
    setCorsHeaders(req, res);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const reqPath = (req.url ?? '/').split('?')[0];

    if (req.method === 'GET' && reqPath === '/__chaos/config') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(currentConfig));
      return;
    }

    if (req.method === 'POST' && reqPath === '/__chaos/config') {
      try {
        const raw = await readBody(req);
        const patch = JSON.parse(raw.toString('utf-8')) as Partial<ChaosConfig>;
        currentConfig = {
          ...currentConfig,
          ...patch,
          overrides: patch.overrides ?? currentConfig.overrides,
        };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(currentConfig));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON payload' }));
      }
      return;
    }

    if (req.method === 'POST' && reqPath === '/__chaos/reset') {
      currentConfig = structuredClone(DEFAULT_CHAOS_CONFIG);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(currentConfig));
      return;
    }

    if (req.method === 'GET' && reqPath === '/__chaos/logs') {
      if (req.headers.accept?.includes('text/event-stream')) {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });
        res.write(': connected\n\n');
        sseClients.add(res);
        req.on('close', () => {
          sseClients.delete(res);
        });
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(logs));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not Found' }));
  });

  proxyServer.listen(PROXY_PORT, () => {
    console.log(`[Chaos Relay] Proxy listening on http://localhost:${PROXY_PORT} -> ${TARGET_URL}`);
  });

  controlServer.listen(CONTROL_PORT, () => {
    console.log(`[Chaos Relay] Control API listening on http://localhost:${CONTROL_PORT}`);
  });

  return { proxyServer, controlServer };
}

if (require.main === module) {
  startChaosRelay();
}
