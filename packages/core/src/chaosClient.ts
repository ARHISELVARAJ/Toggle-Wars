import type { ChaosConfig, ChaosLogEntry } from './types';

export class ChaosClient {
  private readonly controlUrl: string;

  constructor(controlUrl = 'http://localhost:8091') {
    this.controlUrl = controlUrl.replace(/\/+$/, '');
  }

  async getConfig(): Promise<ChaosConfig> {
    const res = await fetch(`${this.controlUrl}/__chaos/config`);
    if (!res.ok) {
      throw new Error(`Chaos Control API error ${res.status}`);
    }
    return (await res.json()) as ChaosConfig;
  }

  async updateConfig(patch: Partial<ChaosConfig>): Promise<ChaosConfig> {
    const res = await fetch(`${this.controlUrl}/__chaos/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      throw new Error(`Chaos Control API error ${res.status}`);
    }
    return (await res.json()) as ChaosConfig;
  }

  async resetConfig(): Promise<ChaosConfig> {
    const res = await fetch(`${this.controlUrl}/__chaos/reset`, {
      method: 'POST',
    });
    if (!res.ok) {
      throw new Error(`Chaos Control API error ${res.status}`);
    }
    return (await res.json()) as ChaosConfig;
  }

  async getLogs(): Promise<ChaosLogEntry[]> {
    const res = await fetch(`${this.controlUrl}/__chaos/logs`);
    if (!res.ok) {
      throw new Error(`Chaos Control API error ${res.status}`);
    }
    return (await res.json()) as ChaosLogEntry[];
  }

  /**
   * Subscribes to live Server-Sent Events from the Chaos Proxy.
   * Returns an unsubscribe function that closes the stream.
   */
  subscribeLogs(
    onLog: (entry: ChaosLogEntry) => void,
    onError?: (err: Error) => void
  ): () => void {
    const controller = new AbortController();

    (async () => {
      try {
        const res = await fetch(`${this.controlUrl}/__chaos/logs`, {
          headers: { Accept: 'text/event-stream' },
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          throw new Error(`Failed to subscribe to chaos logs: ${res.status}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';

          for (const frame of frames) {
            const dataLine = frame
              .split('\n')
              .find((line) => line.startsWith('data: '));
            if (dataLine) {
              try {
                const entry = JSON.parse(dataLine.slice(6)) as ChaosLogEntry;
                onLog(entry);
              } catch {
                // Ignore malformed keepalive frames
              }
            }
          }
        }
      } catch (err) {
        if (!controller.signal.aborted && onError) {
          onError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    })();

    return () => controller.abort();
  }
}
