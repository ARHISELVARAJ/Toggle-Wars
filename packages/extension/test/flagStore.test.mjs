import test from 'node:test';
import assert from 'node:assert/strict';
import * as http from 'node:http';

// 1. Mock the VS Code API required by FlagStore
class MockEventEmitter {
  constructor() {
    this.listeners = [];
    this.event = (listener) => {
      this.listeners.push(listener);
      return {
        dispose: () => {
          this.listeners = this.listeners.filter((l) => l !== listener);
        },
      };
    };
  }
  fire(data) {
    for (const listener of this.listeners) {
      listener(data);
    }
  }
  dispose() {
    this.listeners = [];
  }
}

const mockVscode = {
  EventEmitter: MockEventEmitter,
  workspace: {
    getConfiguration: () => ({
      get: (key) => {
        if (key === 'apiUrl') return 'http://localhost:19001';
        if (key === 'apiKey') return 'test-master-api-key';
        if (key === 'projectId') return 1;
        if (key === 'activeEnvironment') return 'Development';
        if (key === 'refreshInterval') return 0;
        return undefined;
      },
    }),
  },
};

// 2. Setup mock server simulating Flagsmith Admin API
let mockServer;
let serverShouldFail = false;
let flagsDatabase = [
  {
    id: 101,
    name: 'new_pricing_ui',
    type: 'STANDARD',
    description: 'New pricing toggle',
    default_enabled: false,
    initial_value: null,
  },
  {
    id: 102,
    name: 'sync_banner',
    type: 'STANDARD',
    description: 'Banner text',
    default_enabled: true,
    initial_value: 'Welcome!',
  },
];

let environmentsDatabase = [
  { id: 1, name: 'Development', api_key: 'dev_env_key', project: 1 },
  { id: 2, name: 'Production', api_key: 'prod_env_key', project: 1 },
];

let statesDatabase = {
  dev_env_key: [
    { id: 201, feature: 101, enabled: true, feature_state_value: null, environment: 1 },
    { id: 202, feature: 102, enabled: true, feature_state_value: 'Welcome!', environment: 1 },
  ],
  prod_env_key: [
    { id: 203, feature: 101, enabled: false, feature_state_value: null, environment: 2 },
    { id: 204, feature: 102, enabled: true, feature_state_value: 'Welcome!', environment: 2 },
  ],
};

function startMockFlagsmithServer(port = 19002) {
  return new Promise((resolve) => {
    mockServer = http.createServer((req, res) => {
      const url = new URL(req.url, `http://${req.headers.host}`);

      if (serverShouldFail) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Chaos outage injected' }));
        return;
      }

      // GET /api/v1/projects/1/features/
      if (req.method === 'GET' && url.pathname === '/api/v1/projects/1/features/') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ results: flagsDatabase }));
        return;
      }

      // POST /api/v1/projects/1/features/
      if (req.method === 'POST' && url.pathname === '/api/v1/projects/1/features/') {
        let body = '';
        req.on('data', (chunk) => (body += chunk));
        req.on('end', () => {
          const parsed = JSON.parse(body);
          const newFeature = {
            id: 100 + flagsDatabase.length + 1,
            name: parsed.name,
            type: parsed.type || 'STANDARD',
            description: parsed.description || '',
            default_enabled: parsed.default_enabled || false,
            initial_value: parsed.initial_value || null,
          };
          flagsDatabase.push(newFeature);
          // Auto add state for dev & prod
          statesDatabase.dev_env_key.push({
            id: 300 + newFeature.id,
            feature: newFeature.id,
            enabled: newFeature.default_enabled,
            feature_state_value: null,
            environment: 1,
          });
          statesDatabase.prod_env_key.push({
            id: 400 + newFeature.id,
            feature: newFeature.id,
            enabled: false,
            feature_state_value: null,
            environment: 2,
          });
          res.writeHead(201, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(newFeature));
        });
        return;
      }

      // GET /api/v1/environments/?project=1
      if (req.method === 'GET' && url.pathname === '/api/v1/environments/') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ results: environmentsDatabase }));
        return;
      }

      // GET /api/v1/environments/{key}/featurestates/
      const matchStates = url.pathname.match(/^\/api\/v1\/environments\/([^/]+)\/featurestates\/$/);
      if (req.method === 'GET' && matchStates) {
        const envKey = matchStates[1];
        const states = statesDatabase[envKey] || [];
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ results: states }));
        return;
      }

      // PATCH /api/v1/environments/{key}/featurestates/{id}/
      const matchPatch = url.pathname.match(/^\/api\/v1\/environments\/([^/]+)\/featurestates\/(\d+)\/$/);
      if (req.method === 'PATCH' && matchPatch) {
        const envKey = matchPatch[1];
        const stateId = parseInt(matchPatch[2], 10);
        let body = '';
        req.on('data', (chunk) => (body += chunk));
        req.on('end', () => {
          const parsed = JSON.parse(body);
          const state = (statesDatabase[envKey] || []).find((s) => s.id === stateId);
          if (state) {
            if (parsed.enabled !== undefined) state.enabled = parsed.enabled;
            if (parsed.feature_state_value !== undefined) state.feature_state_value = parsed.feature_state_value;
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(state));
          } else {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'State not found' }));
          }
        });
        return;
      }

      res.writeHead(404);
      res.end();
    });

    mockServer.listen(port, resolve);
  });
}

// Intercept module loader for 'vscode'
import { register } from 'node:module';
const mockVscodeCode = `
class MockEventEmitter {
  constructor() {
    this.listeners = [];
    this.event = (l) => {
      this.listeners.push(l);
      return { dispose: () => { this.listeners = this.listeners.filter(x => x !== l); } };
    };
  }
  fire(data) { for (const l of this.listeners) l(data); }
  dispose() { this.listeners = []; }
}
export const EventEmitter = MockEventEmitter;
export const workspace = {
  getConfiguration: () => ({
    get: (k) => {
      if (k === 'apiUrl') return 'http://localhost:19001';
      if (k === 'apiKey') return 'test-master-api-key';
      if (k === 'projectId') return 1;
      if (k === 'activeEnvironment') return 'Development';
      if (k === 'refreshInterval') return 0;
      return undefined;
    }
  })
};
`;

test('FlagStore full verification suite', async (t) => {
  await startMockFlagsmithServer(19002);

  // Dynamically import compiled FlagStore with vscode mocked
  // We write the mock to a file in test dir so Node can resolve it
  const { FlagStore } = await import('./flagStoreTestAdapter.mjs');

  const store = new FlagStore({
    apiUrl: 'http://localhost:19002',
    apiKey: 'test-master-api-key',
    projectId: 1,
    activeEnvironment: 'Development',
  });

  try {
    // ---------------------------------------------------------
    // TEST 1: Initial state before refresh
    // ---------------------------------------------------------
    await t.test('1. Initial state before refresh is uninitialized or unconfigured', () => {
      assert.equal(store.getConnectionStatus(), 'UNCONFIGURED');
      assert.equal(store.getAllFlags().length, 0);
    });

    // ---------------------------------------------------------
    // TEST 2: Refreshing flags from API
    // ---------------------------------------------------------
    await t.test('2. Refresh populates cache, environments, and fires event', async () => {
      let eventFired = false;
      const sub = store.onDidUpdateFlags((flags) => {
        eventFired = true;
        assert.equal(flags.length, 2);
      });

      await store.refresh();
      sub.dispose();

      assert.equal(eventFired, true, 'onDidUpdateFlags should have fired');
      assert.equal(store.getConnectionStatus(), 'ONLINE');
      assert.ok(store.getLastSyncTime() instanceof Date);
      assert.equal(store.getLastError(), null);

      assert.equal(store.hasFlag('new_pricing_ui'), true);
      assert.equal(store.hasFlag('sync_banner'), true);
      assert.equal(store.hasFlag('non_existent'), false);
      assert.deepEqual(store.getFlagNames().sort(), ['new_pricing_ui', 'sync_banner'].sort());
    });

    // ---------------------------------------------------------
    // TEST 3: Multi-environment state resolution
    // ---------------------------------------------------------
    await t.test('3. Environment-specific state resolution', () => {
      // In Development: new_pricing_ui is ON (id 201)
      const devState = store.getEnvironmentState('new_pricing_ui', 'Development');
      assert.ok(devState);
      assert.equal(devState.enabled, true);

      // In Production: new_pricing_ui is OFF (id 203)
      const prodState = store.getEnvironmentState('new_pricing_ui', 'Production');
      assert.ok(prodState);
      assert.equal(prodState.enabled, false);

      // Default to activeEnvironment ('Development')
      const activeState = store.getEnvironmentState('new_pricing_ui');
      assert.ok(activeState);
      assert.equal(activeState.enabled, true);
    });

    // ---------------------------------------------------------
    // TEST 4: Environment Drift Detection
    // ---------------------------------------------------------
    await t.test('4. Detects environment drift (DEV: ON vs PROD: OFF)', () => {
      // new_pricing_ui is ON in Dev, OFF in Prod -> has drift
      assert.equal(store.hasDrift('new_pricing_ui'), true);

      // sync_banner is ON in Dev, ON in Prod -> NO drift
      assert.equal(store.hasDrift('sync_banner'), false);
    });

    // ---------------------------------------------------------
    // TEST 5: Toggling flag via Admin API
    // ---------------------------------------------------------
    await t.test('5. Toggling flag updates local cache and server state', async () => {
      let updateNotified = false;
      store.onDidUpdateFlags(() => {
        updateNotified = true;
      });

      // Toggle new_pricing_ui in Development from ON to OFF
      const success = await store.toggleFlag('new_pricing_ui', 'Development', false);
      assert.equal(success, true);
      assert.equal(updateNotified, true);

      // Check updated cache
      const updatedDevState = store.getEnvironmentState('new_pricing_ui', 'Development');
      assert.equal(updatedDevState.enabled, false);

      // Toggle back to ON
      await store.toggleFlag('new_pricing_ui', 'Development', true);
      assert.equal(store.getEnvironmentState('new_pricing_ui', 'Development').enabled, true);
    });

    // ---------------------------------------------------------
    // TEST 6: Creating a new flag
    // ---------------------------------------------------------
    await t.test('6. Creating a new flag adds it to cache', async () => {
      const created = await store.createFlag('ai_smart_search', 'AI-powered search', true);
      assert.ok(created);
      assert.equal(created.name, 'ai_smart_search');
      assert.equal(store.hasFlag('ai_smart_search'), true);
      assert.equal(store.getAllFlags().length, 3);
    });

    // ---------------------------------------------------------
    // TEST 7: Offline & Chaos Resilience (503 outage)
    // ---------------------------------------------------------
    await t.test('7. Outage resilience: server 503 retains cache and sets USING_CACHE', async () => {
      serverShouldFail = true; // Inject chaos outage!

      let statusChanged = null;
      store.onDidChangeConnectionStatus((status) => {
        statusChanged = status;
      });

      // Calling refresh while offline must NOT throw unhandled crash
      await store.refresh();

      assert.equal(store.getConnectionStatus(), 'USING_CACHE');
      assert.equal(statusChanged, 'USING_CACHE');
      assert.ok(store.getLastError().includes('Chaos outage injected'));

      // Flags must STILL be accessible from cache!
      assert.equal(store.getAllFlags().length, 3);
      assert.equal(store.hasFlag('new_pricing_ui'), true);
      assert.equal(store.getEnvironmentState('new_pricing_ui', 'Development').enabled, true);

      // Restore server
      serverShouldFail = false;
      await store.refresh();
      assert.equal(store.getConnectionStatus(), 'ONLINE');
    });

  } finally {
    store.dispose();
    mockServer.close();
  }
});
