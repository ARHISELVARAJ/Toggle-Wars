import test from 'node:test';
import assert from 'node:assert/strict';
import * as http from 'node:http';
import { FlagsmithAdminClient } from '../dist/index.js';

test('FlagsmithAdminClient follows pagination next URLs across all list endpoints', async () => {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost:18050');
    const page = url.searchParams.get('page') ?? '1';
    res.writeHead(200, { 'Content-Type': 'application/json' });

    if (url.pathname === '/api/v1/projects/') {
      if (page === '1') {
        res.end(JSON.stringify({
          results: [{ id: 1, name: 'Proj A', organisation: 1 }],
          next: 'http://some-internal-host:8000/api/v1/projects/?page=2',
        }));
      } else {
        res.end(JSON.stringify({
          results: [{ id: 2, name: 'Proj B', organisation: 1 }],
          next: null,
        }));
      }
      return;
    }

    if (url.pathname === '/api/v1/environments/') {
      if (page === '1') {
        res.end(JSON.stringify({
          results: [{ id: 10, name: 'Dev', api_key: 'dev_key', project: 1 }],
          next: '/api/v1/environments/?project=1&page=2',
        }));
      } else {
        res.end(JSON.stringify({
          results: [{ id: 11, name: 'Prod', api_key: 'prod_key', project: 1 }],
          next: null,
        }));
      }
      return;
    }

    if (url.pathname === '/api/v1/projects/1/features/') {
      if (page === '1') {
        res.end(JSON.stringify({
          results: [{ id: 100, name: 'flag_1', type: 'STANDARD', default_enabled: false }],
          next: 'http://localhost:18050/api/v1/projects/1/features/?page=2',
        }));
      } else {
        res.end(JSON.stringify({
          results: [{ id: 101, name: 'flag_2', type: 'STANDARD', default_enabled: true }],
          next: null,
        }));
      }
      return;
    }

    if (url.pathname === '/api/v1/environments/dev_key/featurestates/') {
      if (page === '1') {
        res.end(JSON.stringify({
          results: [{ id: 200, feature: 100, enabled: true, feature_state_value: null, environment: 10 }],
          next: '/api/v1/environments/dev_key/featurestates/?page=2',
        }));
      } else {
        res.end(JSON.stringify({
          results: [{ id: 201, feature: 101, enabled: false, feature_state_value: 'v2', environment: 10 }],
          next: null,
        }));
      }
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => server.listen(18050, resolve));

  try {
    const client = new FlagsmithAdminClient({
      apiUrl: 'http://localhost:18050',
      apiKey: 'test-key',
      projectId: 1,
    });

    const projects = await client.getProjects();
    assert.deepEqual(projects.map((p) => p.id), [1, 2]);

    const envs = await client.getEnvironments(1);
    assert.deepEqual(envs.map((e) => e.id), [10, 11]);

    const features = await client.getFeatures(1);
    assert.deepEqual(features.map((f) => f.name), ['flag_1', 'flag_2']);

    const states = await client.getFeatureStates('dev_key');
    assert.deepEqual(states.map((s) => s.id), [200, 201]);
  } finally {
    server.close();
  }
});
