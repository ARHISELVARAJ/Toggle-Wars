import test from 'node:test';
import assert from 'node:assert/strict';
import { AstFlagScanner } from '../dist/index.js';

test('AstFlagScanner detects hasFeature, getValue, useFlags, and if/else ranges', () => {
  const scanner = new AstFlagScanner();
  const sample = `
    if (flagsmith.hasFeature("new_pricing_ui")) {
      renderNewPricing();
    } else {
      renderOldPricing();
    }
    const banner = flagsmith.getValue("promo_banner_text");
    const flags = useFlags(["ai_smart_search", "legacy_checkout_v1"]);
  `;

  const calls = scanner.scanSourceText('sample.tsx', sample);
  assert.equal(calls.length, 4);

  assert.equal(calls[0].flagKey, 'new_pricing_ui');
  assert.equal(calls[0].methodName, 'hasFeature');
  assert.ok(calls[0].ifStatement, 'Expected ifStatement range for hasFeature in if condition');
  assert.ok(calls[0].ifStatement.elseBodyRange, 'Expected elseBodyRange');

  assert.equal(calls[1].flagKey, 'promo_banner_text');
  assert.equal(calls[1].methodName, 'getValue');
  assert.equal(calls[1].ifStatement, undefined);

  assert.equal(calls[2].flagKey, 'ai_smart_search');
  assert.equal(calls[2].methodName, 'useFlags');

  assert.equal(calls[3].flagKey, 'legacy_checkout_v1');
  assert.equal(calls[3].methodName, 'useFlags');
});
