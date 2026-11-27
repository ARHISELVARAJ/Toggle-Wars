import test from 'node:test';
import assert from 'node:assert/strict';
import { AstFlagScanner } from '../../core/dist/index.js';

// Realistic sample TypeScript component
const SAMPLE_REACT_CODE = `
import React from 'react';
import flagsmith from 'flagsmith';

export const PricingPage: React.FC = () => {
  // Flag 1: In an if-statement, has drift (Dev: ON, Prod: OFF)
  if (flagsmith.hasFeature("new_pricing_ui")) {
    return <NewPricing />;
  }

  // Flag 2: Standalone getValue call, no drift (Dev: ON, Prod: ON)
  const banner = flagsmith.getValue("promo_banner_text");

  // Flag 3: Unknown / typo'd flag
  if (flagsmith.hasFeature("new_checkuot_ui")) {
    return <Checkout />;
  }

  return <OldPricing banner={banner} />;
};
`;

class MockCodeLens {
  constructor(range, command) {
    this.range = range;
    this.command = command;
  }
}

class TestableCodeLensProvider {
  constructor(store) {
    this.scanner = new AstFlagScanner();
    this.store = store;
  }

  provideCodeLenses(fileName, sourceText) {
    const scannedCalls = this.scanner.scanSourceText(fileName, sourceText);
    const lenses = [];

    for (const call of scannedCalls) {
      const line = call.callRange.startLine;
      const range = { startLine: line, startCol: call.callRange.startCol, endLine: line, endCol: call.callRange.endCol };

      const statusTitle = this.formatStatusTitle(call.flagKey);
      lenses.push(new MockCodeLens(range, { title: statusTitle, command: 'flagsmithLens.showFlagDetails', arguments: [call.flagKey] }));

      const activeEnv = this.store.getActiveEnvironment();
      lenses.push(new MockCodeLens(range, { title: `Toggle (${activeEnv})`, command: 'flagsmithLens.toggleFlag', arguments: [call.flagKey] }));

      if (call.ifStatement) {
        lenses.push(new MockCodeLens(range, { title: 'Clean', command: 'flagsmithLens.cleanFlag', arguments: [fileName, call] }));
      }

      lenses.push(new MockCodeLens(range, { title: '🔍 Impact', command: 'flagsmithLens.analyzeImpact', arguments: [call.flagKey] }));
    }

    return lenses;
  }

  formatStatusTitle(flagKey) {
    const connStatus = this.store.getConnectionStatus();
    if (connStatus === 'OFFLINE') return `⚠️ Flagsmith Offline (Cached) • ${flagKey}`;

    const flag = this.store.getFlag(flagKey);
    if (!flag) return `⚠️ Flag '${flagKey}' not found in Flagsmith`;

    const devState = this.store.getEnvironmentState(flagKey, 'Development');
    const prodState = this.store.getEnvironmentState(flagKey, 'Production');
    const activeState = this.store.getEnvironmentState(flagKey);

    const devBadge = devState?.enabled ? 'DEV: ON' : 'DEV: OFF';
    const prodBadge = prodState?.enabled ? 'PROD: ON' : 'PROD: OFF';
    const currentIndicator = activeState?.enabled ? '🟢' : '🔴';

    const hasDrift = this.store.hasDrift(flagKey);
    const driftBadge = hasDrift ? ' ⚡ Drift' : '';
    const cacheBadge = connStatus === 'USING_CACHE' ? ' (Cached)' : '';

    return `${currentIndicator} [${devBadge} | ${prodBadge}]${driftBadge}${cacheBadge}`;
  }
}

test('Feature 2 End-to-End Deep Verification on Realistic React Component', async (t) => {
  let activeEnv = 'Development';
  let connStatus = 'ONLINE';

  const mockDb = {
    new_pricing_ui: {
      Development: { enabled: true, value: null },
      Production: { enabled: false, value: null },
    },
    promo_banner_text: {
      Development: { enabled: true, value: 'Winter Sale 50%' },
      Production: { enabled: true, value: 'Winter Sale 50%' },
    },
  };

  const store = {
    getActiveEnvironment: () => activeEnv,
    setActiveEnvironment: (env) => { activeEnv = env; },
    getConnectionStatus: () => connStatus,
    setConnectionStatus: (st) => { connStatus = st; },
    getFlag: (key) => {
      if (!mockDb[key]) return undefined;
      return {
        feature: { id: 1, name: key },
        statesByEnvironment: {
          Development: { enabled: mockDb[key].Development.enabled, feature_state_value: mockDb[key].Development.value },
          Production: { enabled: mockDb[key].Production.enabled, feature_state_value: mockDb[key].Production.value },
        },
      };
    },
    getEnvironmentState: (key, env) => {
      if (!mockDb[key]) return undefined;
      const target = env || activeEnv;
      return mockDb[key][target];
    },
    hasDrift: (key) => {
      if (!mockDb[key]) return false;
      return mockDb[key].Development.enabled !== mockDb[key].Production.enabled;
    },
    toggleFlag: (key, env) => {
      const target = env || activeEnv;
      mockDb[key][target].enabled = !mockDb[key][target].enabled;
    },
  };

  const provider = new TestableCodeLensProvider(store);

  await t.test('1. Verifies exact CodeLens placement and count across 3 flag occurrences', () => {
    const lenses = provider.provideCodeLenses('PricingPage.tsx', SAMPLE_REACT_CODE);

    // Flag 1 (new_pricing_ui in if): 4 lenses (Status, Toggle, Clean, Impact)
    // Flag 2 (promo_banner_text in getValue): 3 lenses (Status, Toggle, Impact)
    // Flag 3 (new_checkuot_ui typo in if): 4 lenses (Status, Toggle, Clean, Impact)
    // Total = 4 + 3 + 4 = 11 lenses
    assert.equal(lenses.length, 11);
  });

  await t.test('2. Flag 1: Verifies Drift badge, Dev/Prod status, and line placement', () => {
    const lenses = provider.provideCodeLenses('PricingPage.tsx', SAMPLE_REACT_CODE);

    const flag1Lenses = lenses.filter(l => l.command.arguments?.[0] === 'new_pricing_ui' || l.command.arguments?.[1]?.flagKey === 'new_pricing_ui');
    assert.equal(flag1Lenses.length, 4);

    // Line check (line 6 in 0-indexed is line 7 of code: "if (flagsmith.hasFeature("new_pricing_ui"))")
    assert.equal(flag1Lenses[0].range.startLine, 6);

    // Status title check
    assert.equal(flag1Lenses[0].command.title, '🟢 [DEV: ON | PROD: OFF] ⚡ Drift');

    // Toggle button title check
    assert.equal(flag1Lenses[1].command.title, 'Toggle (Development)');

    // Clean button check
    assert.equal(flag1Lenses[2].command.title, 'Clean');

    // Impact button check
    assert.equal(flag1Lenses[3].command.title, '🔍 Impact');
  });

  await t.test('3. Flag 2: Verifies No-Drift state and omission of Clean button for standalone calls', () => {
    const lenses = provider.provideCodeLenses('PricingPage.tsx', SAMPLE_REACT_CODE);

    const flag2Lenses = lenses.filter(l => l.command.arguments?.[0] === 'promo_banner_text');
    assert.equal(flag2Lenses.length, 3); // Status, Toggle, Impact (Clean is absent!)

    assert.equal(flag2Lenses[0].command.title, '🟢 [DEV: ON | PROD: ON]');
    assert.equal(flag2Lenses[0].range.startLine, 11);
  });

  await t.test('4. Flag 3: Verifies typo/missing flag warning in CodeLens', () => {
    const lenses = provider.provideCodeLenses('PricingPage.tsx', SAMPLE_REACT_CODE);

    const flag3Lenses = lenses.filter(l => l.command.arguments?.[0] === 'new_checkuot_ui' || l.command.arguments?.[1]?.flagKey === 'new_checkuot_ui');
    assert.equal(flag3Lenses.length, 4);

    assert.equal(flag3Lenses[0].command.title, "⚠️ Flag 'new_checkuot_ui' not found in Flagsmith");
  });

  await t.test('5. Reactive Toggle Simulation: Toggling flag in Dev updates CodeLens dynamically', () => {
    // Before toggle: new_pricing_ui is DEV: ON | PROD: OFF (Drift: true)
    let lenses = provider.provideCodeLenses('PricingPage.tsx', SAMPLE_REACT_CODE);
    assert.equal(lenses[0].command.title, '🟢 [DEV: ON | PROD: OFF] ⚡ Drift');

    // Action: User clicks Toggle button
    store.toggleFlag('new_pricing_ui', 'Development');

    // After toggle: DEV is now OFF, PROD is OFF (Both OFF -> NO Drift!)
    lenses = provider.provideCodeLenses('PricingPage.tsx', SAMPLE_REACT_CODE);
    assert.equal(lenses[0].command.title, '🔴 [DEV: OFF | PROD: OFF]');
  });

  await t.test('6. Environment Switch Simulation: Switching to Production updates Toggle button & Indicator', () => {
    store.setActiveEnvironment('Production');

    const lenses = provider.provideCodeLenses('PricingPage.tsx', SAMPLE_REACT_CODE);
    // In Production, active state is OFF (🔴)
    assert.ok(lenses[0].command.title.startsWith('🔴'));
    // Toggle button now targets Production
    assert.equal(lenses[1].command.title, 'Toggle (Production)');
  });

  await t.test('7. Chaos / Offline Resilience Simulation: Switches to Offline badge without errors', () => {
    store.setConnectionStatus('OFFLINE');

    const lenses = provider.provideCodeLenses('PricingPage.tsx', SAMPLE_REACT_CODE);
    assert.equal(lenses[0].command.title, '⚠️ Flagsmith Offline (Cached) • new_pricing_ui');
  });
});
