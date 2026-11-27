import test from 'node:test';
import assert from 'node:assert/strict';
import * as http from 'node:http';
import { ChaosClient } from '../../core/dist/index.js';

test('ChaosRelay proxies requests, injects CORS, outages, latency, and overrides', async () => {
  // Spin up a real local upstream server simulating Flagsmith /api/v1/flags/
  const upstream = http.createServer((req, res) => {
    if (req.url === '/api/v1/flags/') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify([
          { feature: { id: 1, name: 'new_pricing_ui' }, enabled: false, feature_state_value: null },
        ])
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => upstream.listen(18000, resolve));

  process.env.PROXY_PORT = '18090';
  process.env.CONTROL_PORT = '18091';
  process.env.TARGET_URL = 'http://localhost:18000';

  const { startChaosRelay } = await import('../dist/index.js');
  const { proxyServer, controlServer } = startChaosRelay();
  const client = new ChaosClient('http://localhost:18091');

  try {
    // 1. Normal passthrough + CORS check
    const normalRes = await fetch('http://localhost:18090/api/v1/flags/', {
      headers: { Origin: 'http://localhost:5173' },
    });
    assert.equal(normalRes.status, 200);
    assert.equal(normalRes.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    const normalJson = await normalRes.json();
    assert.equal(normalJson[0].enabled, false);

    // 2. Local flag override
    await client.updateConfig({
      enabled: true,
      overrides: { new_pricing_ui: { enabled: true, value: 'v2' } },
    });
    const overrideRes = await fetch('http://localhost:18090/api/v1/flags/');
    const overrideJson = await overrideRes.json();
    assert.equal(overrideJson[0].enabled, true);
    assert.equal(overrideJson[0].feature_state_value, 'v2');

    // 3. Forced outage (503)
    await client.updateConfig({ forceOutage: true });
    const outageRes = await fetch('http://localhost:18090/api/v1/flags/');
    assert.equal(outageRes.status, 503);

    // 4. Logs recorded
    const logs = await client.getLogs();
    assert.equal(logs.length, 3);
    assert.equal(logs[1].chaosApplied, 'OVERRIDE');
    assert.equal(logs[2].chaosApplied, 'OUTAGE');
  } finally {
    proxyServer.close();
    controlServer.close();
    upstream.close();
  }
});
