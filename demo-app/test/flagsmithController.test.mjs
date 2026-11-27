import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import flagsmithPkg from 'flagsmith';
import { FlagsmithStoreController } from '../src/lib/flagsmithController.ts';

if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
}

const { createFlagsmithInstance } = flagsmithPkg;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeFlagsPayload(overrides = {}) {
  const base = [
    { feature: { id: 1, name: 'new_pricing_ui' }, enabled: true, feature_state_value: null },
    { feature: { id: 2, name: 'promo_banner_text' }, enabled: true, feature_state_value: 'Live Promo' },
    { feature: { id: 3, name: 'ai_smart_search' }, enabled: false, feature_state_value: null },
    { feature: { id: 4, name: 'legacy_checkout_v1' }, enabled: true, feature_state_value: null },
  ];
  return base.map((item) => {
    const patch = overrides[item.feature.name];
    return patch ? { ...item, ...patch } : item;
  });
}

describe('FlagsmithStoreController (real flagsmith v7 SDK)', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
  });

  it('1. Serializes concurrent refreshNow and switchPersona calls without overlapping fetch requests', async () => {
    let activeFetches = 0;
    let maxConcurrentFetches = 0;
    const requestUrls = [];

    const sdk = createFlagsmithInstance();
    const fetchImpl = async (url, init) => {
      activeFetches += 1;
      maxConcurrentFetches = Math.max(maxConcurrentFetches, activeFetches);
      requestUrls.push(String(url));
      await sleep(30);
      activeFetches -= 1;

      if (String(url).includes('/identities/')) {
        const body = JSON.parse(String(init?.body ?? '{}'));
        const isPro = body.traits?.some((t) => t.trait_key === 'plan' && t.trait_value === 'pro');
        return new Response(
          JSON.stringify({
            identifier: body.identifier,
            traits: body.traits ?? [],
            flags: makeFlagsPayload({
              ai_smart_search: { enabled: Boolean(isPro), feature_state_value: null },
            }),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(JSON.stringify(makeFlagsPayload()), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const controller = new FlagsmithStoreController({
      sdk,
      apiUrl: 'http://localhost:8090/api/v1/',
      envKey: 'test-env-key',
      pollIntervalMs: 5000,
      fetchImpl,
    });

    controller.start();
    await sleep(50);

    // Fire overlapping operations simultaneously
    await Promise.all([
      controller.refreshNow(),
      controller.switchPersona('pro'),
      controller.refreshNow(),
    ]);

    controller.stop();

    assert.equal(maxConcurrentFetches, 1, 'SDK network requests must never overlap');
    assert.equal(controller.getSnapshot().persona, 'pro');
    assert.equal(controller.getSnapshot().flags.ai_smart_search.enabled, true);
    assert.ok(
      requestUrls.some((u) => u.includes('/identities/')),
      'Expected identity evaluation request for Pro persona'
    );
  });

  it('2. Retains previously confirmed persona and marks flags stale when switchPersona fails', async () => {
    let failIdentities = false;
    const sdk = createFlagsmithInstance();

    const fetchImpl = async (url) => {
      if (String(url).includes('/identities/') && failIdentities) {
        return new Response(JSON.stringify({ error: 'Chaos 500' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(makeFlagsPayload()), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const controller = new FlagsmithStoreController({
      sdk,
      apiUrl: 'http://localhost:8090/api/v1/',
      envKey: 'test-env-key',
      pollIntervalMs: 5000,
      fetchImpl,
    });

    controller.start();
    await sleep(30);

    const beforeFailure = controller.getSnapshot();
    assert.equal(beforeFailure.status, 'connected');
    assert.equal(beforeFailure.persona, 'anonymous');
    const confirmedTimestamp = beforeFailure.lastSuccessAt;
    assert.ok(confirmedTimestamp);

    failIdentities = true;
    await controller.switchPersona('pro');

    const afterFailure = controller.getSnapshot();
    assert.equal(afterFailure.persona, 'anonymous', 'Must not display unconfirmed persona');
    assert.equal(afterFailure.pendingPersona, null);
    assert.equal(afterFailure.status, 'degraded');
    assert.equal(afterFailure.isFromServer, false);
    assert.equal(afterFailure.lastSuccessAt, confirmedTimestamp, 'Must not update lastSuccessAt on failure');
    assert.equal(afterFailure.flags.new_pricing_ui.enabled, true, 'Must preserve last-known flags');

    controller.stop();
  });

  it('3. Preserves flags during outage and recovers automatically when proxy returns 200', async () => {
    let forceOutage = false;
    let remoteBanner = 'Initial Banner';
    const sdk = createFlagsmithInstance();

    const fetchImpl = async () => {
      if (forceOutage) {
        return new Response(JSON.stringify({ error: 'Injected Outage' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify(
          makeFlagsPayload({
            promo_banner_text: { enabled: true, feature_state_value: remoteBanner },
          })
        ),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const controller = new FlagsmithStoreController({
      sdk,
      apiUrl: 'http://localhost:8090/api/v1/',
      envKey: 'test-env-key',
      pollIntervalMs: 40,
      fetchImpl,
    });

    controller.start();
    await sleep(30);
    assert.equal(controller.getSnapshot().status, 'connected');
    assert.equal(controller.getSnapshot().flags.promo_banner_text.value, 'Initial Banner');

    // Trigger outage
    forceOutage = true;
    await sleep(70);

    const degraded = controller.getSnapshot();
    assert.equal(degraded.status, 'degraded');
    assert.equal(degraded.isFromServer, false);
    assert.equal(degraded.flags.promo_banner_text.value, 'Initial Banner');

    // Recover proxy with updated flag value
    forceOutage = false;
    remoteBanner = 'Recovered Banner';
    await sleep(80);

    const recovered = controller.getSnapshot();
    assert.equal(recovered.status, 'connected');
    assert.equal(recovered.isFromServer, true);
    assert.equal(recovered.lastError, null);
    assert.equal(recovered.flags.promo_banner_text.value, 'Recovered Banner');

    controller.stop();
  });

  it('4. Stops polling cleanly on stop() and does not leak duplicate loops on restart', async () => {
    let fetchCount = 0;
    const sdk = createFlagsmithInstance();

    const fetchImpl = async () => {
      fetchCount += 1;
      return new Response(JSON.stringify(makeFlagsPayload()), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const controller = new FlagsmithStoreController({
      sdk,
      apiUrl: 'http://localhost:8090/api/v1/',
      envKey: 'test-env-key',
      pollIntervalMs: 30,
      fetchImpl,
    });

    // Simulate StrictMode mount -> unmount -> remount
    controller.start();
    controller.stop();
    controller.start();

    await sleep(90);
    controller.stop();
    await sleep(15);

    const countAtStop = fetchCount;
    await sleep(90);
    assert.equal(fetchCount, countAtStop, 'No further polls may fire after stop()');
  });
});
