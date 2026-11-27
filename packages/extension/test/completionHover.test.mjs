import test from 'node:test';
import assert from 'node:assert/strict';
import { AstFlagScanner } from '../../core/dist/index.js';

class TestableCompletionProvider {
  constructor(store) {
    this.store = store;
  }

  provideCompletionItems(linePrefix) {
    const match = /(?:flagsmith\.)?(?:hasFeature|getValue|isFeatureEnabled|useFlags)\s*\(\s*(?:\[\s*)?['"]([^'"]*)$/.test(
      linePrefix
    );
    if (!match) return undefined;

    const flags = this.store.getAllFlags();
    return flags.map((flag) => {
      const devState = this.store.getEnvironmentState(flag.feature.name, 'Development');
      const prodState = this.store.getEnvironmentState(flag.feature.name, 'Production');
      const devLabel = devState?.enabled ? 'DEV: ON' : 'DEV: OFF';
      const prodLabel = prodState?.enabled ? 'PROD: ON' : 'PROD: OFF';

      return {
        label: flag.feature.name,
        detail: `🚩 Flagsmith [${devLabel} | ${prodLabel}] (${flag.feature.type})`,
        insertText: flag.feature.name,
        description: flag.feature.description,
      };
    });
  }
}

class TestableHoverProvider {
  constructor(store) {
    this.scanner = new AstFlagScanner();
    this.store = store;
  }

  provideHover(fileName, sourceText, line, col) {
    if (!sourceText.includes('flagsmith') && !sourceText.includes('hasFeature') && !sourceText.includes('useFlags')) {
      return undefined;
    }

    const calls = this.scanner.scanSourceText(fileName, sourceText);
    const match = calls.find((c) => {
      const k = c.keyRange;
      if (line !== k.startLine) return false;
      return col >= k.startCol && col <= k.endCol;
    });

    if (!match) return undefined;

    const flagKey = match.flagKey;
    const flag = this.store.getFlag(flagKey);

    if (!flag) {
      return {
        isFound: false,
        flagKey,
        markdown: `### ⚠️ Flagsmith: Flag Not Found\nFlag \`${flagKey}\` is not registered.`,
      };
    }

    const activeEnv = this.store.getActiveEnvironment();
    const hasDrift = this.store.hasDrift(flagKey);

    return {
      isFound: true,
      flagKey,
      hasDrift,
      activeEnv,
      markdown: `### 🚩 Flagsmith Feature: \`${flagKey}\`\nEnvironment table...`,
    };
  }
}

test('Feature 4: Autocomplete & Hover test suite', async (t) => {
  const flagsMap = new Map([
    [
      'new_pricing_ui',
      {
        feature: { id: 1, name: 'new_pricing_ui', type: 'STANDARD', description: 'New pricing page' },
        statesByEnvironment: {
          Development: { enabled: true, feature_state_value: null },
          Production: { enabled: false, feature_state_value: null },
        },
      },
    ],
    [
      'promo_banner_text',
      {
        feature: { id: 2, name: 'promo_banner_text', type: 'STANDARD', description: 'Top promo banner' },
        statesByEnvironment: {
          Development: { enabled: true, feature_state_value: '50% Off' },
          Production: { enabled: true, feature_state_value: '50% Off' },
        },
      },
    ],
  ]);

  const mockStore = {
    getActiveEnvironment: () => 'Development',
    getAllFlags: () => Array.from(flagsMap.values()),
    getFlag: (key) => flagsMap.get(key),
    getEnvironmentState: (key, env) => {
      const f = flagsMap.get(key);
      if (!f) return undefined;
      return f.statesByEnvironment[env || 'Development'];
    },
    hasDrift: (key) => {
      const f = flagsMap.get(key);
      if (!f) return false;
      return f.statesByEnvironment.Development.enabled !== f.statesByEnvironment.Production.enabled;
    },
  };

  const completionProvider = new TestableCompletionProvider(mockStore);
  const hoverProvider = new TestableHoverProvider(mockStore);

  await t.test('1. Autocomplete triggers inside flagsmith.hasFeature("', () => {
    const items = completionProvider.provideCompletionItems('if (flagsmith.hasFeature("');
    assert.ok(items);
    assert.equal(items.length, 2);

    assert.equal(items[0].label, 'new_pricing_ui');
    assert.ok(items[0].detail.includes('DEV: ON | PROD: OFF'));

    assert.equal(items[1].label, 'promo_banner_text');
    assert.ok(items[1].detail.includes('DEV: ON | PROD: ON'));
  });

  await t.test('2. Autocomplete does not trigger on unrelated code', () => {
    const items = completionProvider.provideCompletionItems('const message = ("');
    assert.equal(items, undefined);
  });

  await t.test('3. Hover over valid flag returns flag information and drift status', () => {
    const code = `if (flagsmith.hasFeature("new_pricing_ui")) {`;
    // Line 0, character 27 is inside "new_pricing_ui"
    const hover = hoverProvider.provideHover('App.tsx', code, 0, 27);
    assert.ok(hover);
    assert.equal(hover.isFound, true);
    assert.equal(hover.flagKey, 'new_pricing_ui');
    assert.equal(hover.hasDrift, true);
  });

  await t.test('4. Hover over unknown flag returns not found alert', () => {
    const code = `if (flagsmith.hasFeature("unknown_flag")) {`;
    const hover = hoverProvider.provideHover('App.tsx', code, 0, 27);
    assert.ok(hover);
    assert.equal(hover.isFound, false);
    assert.equal(hover.flagKey, 'unknown_flag');
    assert.ok(hover.markdown.includes('Flag Not Found'));
  });

  await t.test('5. Hover outside flag calls returns undefined', () => {
    const code = `if (flagsmith.hasFeature("new_pricing_ui")) {`;
    // Hovering at col 2 (on 'if')
    const hover = hoverProvider.provideHover('App.tsx', code, 0, 2);
    assert.equal(hover, undefined);
  });
});
