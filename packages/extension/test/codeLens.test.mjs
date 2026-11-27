import test from 'node:test';
import assert from 'node:assert/strict';
import { AstFlagScanner } from '../../core/dist/index.js';

// Mock CodeLens and Range
class MockRange {
  constructor(startLine, startCol, endLine, endCol) {
    this.startLine = startLine;
    this.startCol = startCol;
    this.endLine = endLine;
    this.endCol = endCol;
  }
}

class MockCodeLens {
  constructor(range, command) {
    this.range = range;
    this.command = command;
  }
}

// Mock CodeLens Provider logic for testing without full VS Code binary
class TestableCodeLensProvider {
  constructor(mockStore) {
    this.scanner = new AstFlagScanner();
    this.store = mockStore;
  }

  provideCodeLenses(fileName, sourceText, languageId = 'typescript') {
    const supportedLangs = ['typescript', 'typescriptreact', 'javascript', 'javascriptreact'];
    if (!supportedLangs.includes(languageId)) return [];

    if (!sourceText.includes('flagsmith') && !sourceText.includes('hasFeature') && !sourceText.includes('useFlags')) {
      return [];
    }

    const scannedCalls = this.scanner.scanSourceText(fileName, sourceText);
    const lenses = [];

    for (const call of scannedCalls) {
      const line = call.callRange.startLine;
      const range = new MockRange(line, call.callRange.startCol, line, call.callRange.endCol);

      // Status
      const statusTitle = this.formatStatusTitle(call.flagKey);
      lenses.push(new MockCodeLens(range, { title: statusTitle, command: 'flagsmithLens.showFlagDetails', arguments: [call.flagKey] }));

      // Toggle
      const activeEnv = this.store.getActiveEnvironment();
      lenses.push(new MockCodeLens(range, { title: `Toggle (${activeEnv})`, command: 'flagsmithLens.toggleFlag', arguments: [call.flagKey] }));

      // Clean
      if (call.ifStatement) {
        lenses.push(new MockCodeLens(range, { title: 'Clean', command: 'flagsmithLens.cleanFlag', arguments: [fileName, call] }));
      }

      // Impact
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

test('CodeLens Provider test suite', async (t) => {
  const mockStore = {
    activeEnvironment: 'Development',
    getActiveEnvironment() { return this.activeEnvironment; },
    getConnectionStatus() { return 'ONLINE'; },
    getFlag(key) {
      if (key === 'new_pricing_ui') {
        return {
          feature: { id: 1, name: 'new_pricing_ui' },
          statesByEnvironment: {
            Development: { enabled: true, feature_state_value: null },
            Production: { enabled: false, feature_state_value: null },
          },
        };
      }
      if (key === 'synced_flag') {
        return {
          feature: { id: 2, name: 'synced_flag' },
          statesByEnvironment: {
            Development: { enabled: true, feature_state_value: null },
            Production: { enabled: true, feature_state_value: null },
          },
        };
      }
      return undefined;
    },
    getEnvironmentState(key, env) {
      const f = this.getFlag(key);
      if (!f) return undefined;
      const target = env || this.activeEnvironment;
      return f.statesByEnvironment[target];
    },
    hasDrift(key) {
      const f = this.getFlag(key);
      if (!f) return false;
      const states = Object.values(f.statesByEnvironment);
      return states.some((s) => s.enabled !== states[0].enabled);
    },
  };

  const provider = new TestableCodeLensProvider(mockStore);

  await t.test('1. Generates status, toggle, clean, and impact lenses for if-wrapped flag', () => {
    const code = `
      if (flagsmith.hasFeature("new_pricing_ui")) {
        showNewPricing();
      }
    `;

    const lenses = provider.provideCodeLenses('App.tsx', code);
    assert.equal(lenses.length, 4);

    // Lens 1: Status with drift
    assert.equal(lenses[0].command.title, '🟢 [DEV: ON | PROD: OFF] ⚡ Drift');
    assert.equal(lenses[0].command.command, 'flagsmithLens.showFlagDetails');

    // Lens 2: Toggle
    assert.equal(lenses[1].command.title, 'Toggle (Development)');
    assert.equal(lenses[1].command.command, 'flagsmithLens.toggleFlag');

    // Lens 3: Clean (because it is in an if-condition)
    assert.equal(lenses[2].command.title, 'Clean');
    assert.equal(lenses[2].command.command, 'flagsmithLens.cleanFlag');

    // Lens 4: Impact
    assert.equal(lenses[3].command.title, '🔍 Impact');
    assert.equal(lenses[3].command.command, 'flagsmithLens.analyzeImpact');
  });

  await t.test('2. Standalone flag without if-statement omits Clean lens', () => {
    const code = `
      const banner = flagsmith.getValue("synced_flag");
    `;

    const lenses = provider.provideCodeLenses('Header.tsx', code);
    assert.equal(lenses.length, 3); // Status, Toggle, Impact (no Clean)
    assert.equal(lenses[0].command.title, '🟢 [DEV: ON | PROD: ON]');
    assert.equal(lenses[1].command.title, 'Toggle (Development)');
    assert.equal(lenses[2].command.title, '🔍 Impact');
  });

  await t.test('3. Unknown flag warns developer in CodeLens title', () => {
    const code = `
      if (flagsmith.hasFeature("unknown_typo_flag")) {
        doSomething();
      }
    `;

    const lenses = provider.provideCodeLenses('Payment.tsx', code);
    assert.equal(lenses[0].command.title, "⚠️ Flag 'unknown_typo_flag' not found in Flagsmith");
  });

  await t.test('4. Offline status indicates cached state', () => {
    mockStore.getConnectionStatus = () => 'OFFLINE';
    const code = `
      flagsmith.hasFeature("new_pricing_ui");
    `;

    const lenses = provider.provideCodeLenses('Pricing.tsx', code);
    assert.ok(lenses[0].command.title.includes('⚠️ Flagsmith Offline (Cached)'));
  });
});
