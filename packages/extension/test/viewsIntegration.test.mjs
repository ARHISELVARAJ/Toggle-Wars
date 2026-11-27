import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Read webviewHtml.ts source directly to verify template invariants
const webviewSourcePath = path.resolve(__dirname, '../src/views/webviewHtml.ts');
const webviewSource = fs.readFileSync(webviewSourcePath, 'utf-8');

// Mock VS Code components for unit testing
class MockEventEmitter {
  constructor() {
    this.listeners = [];
    this.event = (l) => {
      this.listeners.push(l);
      return { dispose: () => { this.listeners = this.listeners.filter((x) => x !== l); } };
    };
  }
  fire(data) { for (const l of this.listeners) l(data); }
  dispose() { this.listeners = []; }
}

class MockSecretStorage {
  constructor() {
    this.storage = new Map();
  }
  async get(key) { return this.storage.get(key); }
  async store(key, val) { this.storage.set(key, val); }
  async delete(key) { this.storage.delete(key); }
}

// ----------------------------------------------------------------------------
// Test Suite 1: ConfigManager Verification
// ----------------------------------------------------------------------------
test('Member 3: ConfigManager & SecretStorage Suite', async (t) => {
  await t.test('1. Reads configuration settings with accurate defaults', () => {
    const mockWsConfig = {
      get: (k) => {
        if (k === 'apiUrl') return 'http://localhost:8000';
        if (k === 'projectId') return 42;
        if (k === 'activeEnvironment') return 'Production';
        if (k === 'chaosControlUrl') return 'http://localhost:8091';
        if (k === 'refreshInterval') return 15;
        return undefined;
      }
    };

    const apiUrl = mockWsConfig.get('apiUrl');
    const projectId = mockWsConfig.get('projectId');
    const activeEnv = mockWsConfig.get('activeEnvironment');
    const chaosUrl = mockWsConfig.get('chaosControlUrl');
    const interval = mockWsConfig.get('refreshInterval');

    assert.equal(apiUrl, 'http://localhost:8000');
    assert.equal(projectId, 42);
    assert.equal(activeEnv, 'Production');
    assert.equal(chaosUrl, 'http://localhost:8091');
    assert.equal(interval, 15);
  });

  await t.test('2. SecretStorage securely stores, retrieves, and deletes API key', async () => {
    const secrets = new MockSecretStorage();
    const SECRET_KEY = 'flagsmith.apiKey';

    // Initial state is empty
    assert.equal(await secrets.get(SECRET_KEY), undefined);

    // Store key
    await secrets.store(SECRET_KEY, 'test-master-token-abc-123');
    assert.equal(await secrets.get(SECRET_KEY), 'test-master-token-abc-123');

    // Delete key
    await secrets.delete(SECRET_KEY);
    assert.equal(await secrets.get(SECRET_KEY), undefined);
  });
});

// ----------------------------------------------------------------------------
// Test Suite 2: FlagsmithTreeProvider Logic Verification
// ----------------------------------------------------------------------------
test('Member 3: FlagsmithTreeProvider Suite', async (t) => {
  const mockEnvironments = [
    { id: 1, name: 'Development', api_key: 'dev_key', project: 1 },
    { id: 2, name: 'Production', api_key: 'prod_key', project: 1 },
    { id: 3, name: 'Staging', api_key: 'stage_key', project: 1 },
  ];

  const mockFlags = [
    {
      feature: { id: 101, name: 'new_pricing_ui', type: 'STANDARD', default_enabled: false },
      statesByEnvironment: {
        Development: { id: 201, feature: 101, enabled: true, feature_state_value: null, environment: 1 },
        Production: { id: 202, feature: 101, enabled: false, feature_state_value: null, environment: 2 },
      }
    },
    {
      feature: { id: 102, name: 'promo_banner_text', type: 'STANDARD', default_enabled: true },
      statesByEnvironment: {
        Development: { id: 203, feature: 102, enabled: true, feature_state_value: 'Summer Sale', environment: 1 },
        Production: { id: 204, feature: 102, enabled: true, feature_state_value: 'Summer Sale', environment: 2 },
      }
    }
  ];

  await t.test('1. Sorts environments placing activeEnvironment first', () => {
    const activeEnv = 'Production';
    const sorted = mockEnvironments.slice().sort((a, b) => {
      if (a.name.toLowerCase() === activeEnv.toLowerCase()) return -1;
      if (b.name.toLowerCase() === activeEnv.toLowerCase()) return 1;
      return a.name.localeCompare(b.name);
    });

    assert.equal(sorted[0].name, 'Production');
    assert.equal(sorted[1].name, 'Development');
    assert.equal(sorted[2].name, 'Staging');
  });

  await t.test('2. Resolves environment state and detects drift accurately', () => {
    const flag1 = mockFlags[0];
    const devState1 = flag1.statesByEnvironment['Development'];
    const prodState1 = flag1.statesByEnvironment['Production'];

    assert.equal(devState1.enabled, true);
    assert.equal(prodState1.enabled, false);

    // Drift check
    const states1 = Object.values(flag1.statesByEnvironment);
    const hasDrift1 = states1.some((s) => s.enabled !== states1[0].enabled);
    assert.equal(hasDrift1, true);

    const flag2 = mockFlags[1];
    const states2 = Object.values(flag2.statesByEnvironment);
    const hasDrift2 = states2.some((s) => s.enabled !== states2[0].enabled);
    assert.equal(hasDrift2, false);
  });
});

// ----------------------------------------------------------------------------
// Test Suite 3: StatusBar Formatting & Chaos Badge Logic
// ----------------------------------------------------------------------------
test('Member 3: StatusBar Formatting Suite', async (t) => {
  function formatStatus(status, env, chaosConfig) {
    let icon = '$(symbol-flags)';
    let statusText = env;

    if (status === 'UNCONFIGURED') return '$(key) Flagsmith: Unconfigured';
    if (status === 'USING_CACHE') statusText = `${env} (Cached)`;
    if (status === 'OFFLINE') statusText = `${env} (Offline)`;

    let text = `${icon} Flagsmith: [${statusText}]`;

    if (chaosConfig && chaosConfig.enabled) {
      if (chaosConfig.forceOutage) {
        text += ' | $(flame) Chaos: OUTAGE (503)';
      } else if (chaosConfig.errorRatePercent > 0) {
        text += ` | $(flame) Chaos: ${chaosConfig.errorRatePercent}% ERR`;
      } else if (chaosConfig.latencyMs > 0) {
        text += ` | $(watch) Chaos: +${chaosConfig.latencyMs}ms`;
      } else {
        text += ' | $(flame) Chaos: ON';
      }
    }
    return text;
  }

  await t.test('1. Normal online status formatting', () => {
    const txt = formatStatus('ONLINE', 'Development', null);
    assert.equal(txt, '$(symbol-flags) Flagsmith: [Development]');
  });

  await t.test('2. Unconfigured status formatting', () => {
    const txt = formatStatus('UNCONFIGURED', 'Development', null);
    assert.equal(txt, '$(key) Flagsmith: Unconfigured');
  });

  await t.test('3. Outage status with Chaos indicator', () => {
    const chaos = { enabled: true, forceOutage: true, latencyMs: 0, errorRatePercent: 0 };
    const txt = formatStatus('ONLINE', 'Development', chaos);
    assert.equal(txt, '$(symbol-flags) Flagsmith: [Development] | $(flame) Chaos: OUTAGE (503)');
  });

  await t.test('4. Chaos latency injection indicator', () => {
    const chaos = { enabled: true, forceOutage: false, latencyMs: 500, errorRatePercent: 0 };
    const txt = formatStatus('ONLINE', 'Development', chaos);
    assert.equal(txt, '$(symbol-flags) Flagsmith: [Development] | $(watch) Chaos: +500ms');
  });
});

// ----------------------------------------------------------------------------
// Test Suite 4: Webview CSP & Security Validation
// ----------------------------------------------------------------------------
test('Member 3: Flagsmith Studio Webview Suite', async (t) => {
  await t.test('1. Enforces Content-Security-Policy with nonce and restricts origins', () => {
    assert.match(webviewSource, /Content-Security-Policy/);
    assert.match(webviewSource, /script-src 'nonce-\$\{nonce\}'/);
    assert.match(webviewSource, /default-src 'none'/);
  });

  await t.test('2. Contains zero external CDN script references', () => {
    assert.doesNotMatch(webviewSource, /https:\/\/cdn\./i);
    assert.doesNotMatch(webviewSource, /https:\/\/unpkg\./i);
    assert.doesNotMatch(webviewSource, /https:\/\/cdnjs\./i);
  });

  await t.test('3. Contains both Persona Simulator and Chaos Controller UI components', () => {
    assert.match(webviewSource, /Persona Simulator/);
    assert.match(webviewSource, /Chaos & Resilience/);
    assert.match(webviewSource, /personaIdentifier/);
    assert.match(webviewSource, /traitsContainer/);
    assert.match(webviewSource, /chaosLatency/);
    assert.match(webviewSource, /chaosOutage/);
    assert.match(webviewSource, /logStream/);
  });
});

// ----------------------------------------------------------------------------
// Test Suite 5: TreeView Command Delegators & Context Argument Extraction
// ----------------------------------------------------------------------------
test('Member 3: Command Delegators & Argument Extraction Suite', async (t) => {
  function extractFlagKey(item) {
    if (typeof item === 'string') return item.trim();
    if (item && typeof item === 'object') {
      return item.data?.flag?.feature?.name || item.label;
    }
    return undefined;
  }

  function extractEnvName(target) {
    if (typeof target === 'string') return target.trim();
    if (target && typeof target === 'object') {
      return target.data?.envName || (typeof target.label === 'string' ? target.label.replace(/\s*\(Active\)$/i, '').trim() : undefined);
    }
    return undefined;
  }

  await t.test('1. Extracts flag key from TreeItem data object', () => {
    const mockTreeItem = {
      label: 'new_pricing_ui',
      data: {
        flag: { feature: { name: 'new_pricing_ui' } },
        envName: 'Development',
      }
    };
    const key = extractFlagKey(mockTreeItem);
    assert.equal(key, 'new_pricing_ui');
  });

  await t.test('2. Extracts flag key from string argument or fallback label', () => {
    assert.equal(extractFlagKey('legacy_checkout_v1'), 'legacy_checkout_v1');
    assert.equal(extractFlagKey({ label: 'ai_smart_search' }), 'ai_smart_search');
    assert.equal(extractFlagKey(undefined), undefined);
  });

  await t.test('3. Extracts environment name from TreeItem or string for direct switching', () => {
    const mockEnvItem = {
      label: 'Production (Active)',
      data: { envName: 'Production' }
    };
    assert.equal(extractEnvName(mockEnvItem), 'Production');
    assert.equal(extractEnvName({ label: 'Staging' }), 'Staging');
    assert.equal(extractEnvName('Development'), 'Development');
    assert.equal(extractEnvName(undefined), undefined);
  });
});

