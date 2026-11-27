import test from 'node:test';
import assert from 'node:assert/strict';
import { AstFlagScanner } from '../../core/dist/index.js';

class TestableCompletionProvider {
  constructor(store) {
    this.store = store;
  }

  provideCompletionItems(linePrefix) {
    const match = /(?:\bflagsmith\.)?\b(?:hasFeature|getValue|isFeatureEnabled|useFlags)\s*\(\s*(?:\[\s*)?['"]([^'"]*)$/.test(
      linePrefix
    );
    if (!match) return undefined;

    const flags = this.store.getAllFlags();
    return flags.map((flag) => {
      const devState = this.store.getEnvironmentState(flag.feature.name, 'Development');
      const prodState = this.store.getEnvironmentState(flag.feature.name, 'Production');
      const devLabel = devState?.enabled ? 'DEV: ON' : 'DEV: OFF';
      const prodLabel = prodState?.enabled ? 'PROD: ON' : 'PROD: OFF';

      let markdownTable = `| Environment | State | Value |\n| :--- | :--- | :--- |\n`;
      for (const [env, state] of Object.entries(flag.statesByEnvironment)) {
        const icon = state.enabled ? '🟢 ON' : '🔴 OFF';
        markdownTable += `| **${env}** | ${icon} | \`${JSON.stringify(state.feature_state_value)}\` |\n`;
      }

      return {
        label: flag.feature.name,
        detail: `🚩 Flagsmith [${devLabel} | ${prodLabel}] (${flag.feature.type})`,
        insertText: flag.feature.name,
        documentation: markdownTable,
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
        markdown: `### ⚠️ Flagsmith: Flag Not Found\n\nFlag \`${flagKey}\` is **not registered** in your active Flagsmith project.\n\n[💡 **Create flag '${flagKey}' in Flagsmith**](command:flagsmithLens.createMissingFlag)`,
      };
    }

    const activeEnv = this.store.getActiveEnvironment();
    const hasDrift = this.store.hasDrift(flagKey);
    let md = `### 🚩 Flagsmith Feature: \`${flagKey}\`\n\n`;
    md += `| Environment | Status | Value |\n| :--- | :--- | :--- |\n`;
    for (const [env, state] of Object.entries(flag.statesByEnvironment)) {
      const icon = state.enabled ? '🟢 ON' : '🔴 OFF';
      md += `| **${env}** | ${icon} | \`${JSON.stringify(state.feature_state_value)}\` |\n`;
    }

    if (hasDrift) {
      md += `\n⚠️ **Environment Drift Detected:** Feature states differ between environments.\n`;
    }

    return {
      isFound: true,
      flagKey,
      hasDrift,
      activeEnv,
      markdown: md,
    };
  }
}

test('Feature 4 Deep Verification Suite: Autocomplete edge cases & Hover boundary precision', async (t) => {
  const flagsMap = new Map([
    [
      'new_pricing_ui',
      {
        feature: { id: 101, name: 'new_pricing_ui', type: 'STANDARD', description: 'Redesigned pricing tier' },
        statesByEnvironment: {
          Development: { enabled: true, feature_state_value: null },
          Production: { enabled: false, feature_state_value: null },
        },
      },
    ],
    [
      'promo_banner_text',
      {
        feature: { id: 102, name: 'promo_banner_text', type: 'STANDARD', description: 'Remote config string' },
        statesByEnvironment: {
          Development: { enabled: true, feature_state_value: 'EarlyBird2026' },
          Production: { enabled: true, feature_state_value: 'EarlyBird2026' },
        },
      },
    ],
  ]);

  const mockStore = {
    getActiveEnvironment: () => 'Development',
    getAllFlags: () => Array.from(flagsMap.values()),
    getFlag: (key) => flagsMap.get(key),
    getEnvironmentState: (key, env) => flagsMap.get(key)?.statesByEnvironment[env || 'Development'],
    hasDrift: (key) => {
      const f = flagsMap.get(key);
      return f ? f.statesByEnvironment.Development.enabled !== f.statesByEnvironment.Production.enabled : false;
    },
  };

  const completionProvider = new TestableCompletionProvider(mockStore);
  const hoverProvider = new TestableHoverProvider(mockStore);

  await t.test('1. Autocomplete triggers across different SDK syntax variants', () => {
    // Double quotes
    assert.ok(completionProvider.provideCompletionItems('flagsmith.hasFeature("'));
    // Single quotes
    assert.ok(completionProvider.provideCompletionItems("flagsmith.hasFeature('"));
    // getValue
    assert.ok(completionProvider.provideCompletionItems('flagsmith.getValue("'));
    // React hook useFlags
    assert.ok(completionProvider.provideCompletionItems('useFlags(["'));
    // Spaces between call and quote
    assert.ok(completionProvider.provideCompletionItems('flagsmith.hasFeature(   "'));
  });

  await t.test('2. Autocomplete rejects false positives', () => {
    // Normal string assignment
    assert.equal(completionProvider.provideCompletionItems('const name = "'), undefined);
    // Method that ends with hasFeature but isn't it
    assert.equal(completionProvider.provideCompletionItems('myObj.notAhasFeature("'), undefined);
    // Already closed quotes
    assert.equal(completionProvider.provideCompletionItems('flagsmith.hasFeature("some_flag"); const x = "'), undefined);
  });

  await t.test('3. Autocomplete items contain rich environment markdown documentation', () => {
    const items = completionProvider.provideCompletionItems('flagsmith.hasFeature("');
    assert.equal(items.length, 2);

    const pricingItem = items.find((i) => i.label === 'new_pricing_ui');
    assert.ok(pricingItem);
    assert.ok(pricingItem.documentation.includes('| **Development** | 🟢 ON | `null` |'));
    assert.ok(pricingItem.documentation.includes('| **Production** | 🔴 OFF | `null` |'));

    const bannerItem = items.find((i) => i.label === 'promo_banner_text');
    assert.ok(bannerItem);
    assert.ok(bannerItem.documentation.includes('"EarlyBird2026"'));
  });

  await t.test('4. Hover boundary precision: start, middle, and end of flag string', () => {
    // Line 0: index 27 to 40 is "new_pricing_ui"
    // `if (flagsmith.hasFeature("new_pricing_ui")) {`
    //  012345678901234567890123456 78901234567890
    //                            " new_pricing_ui "
    // startCol=27, endCol=40
    const code = `if (flagsmith.hasFeature("new_pricing_ui")) {`;

    // Start of flag name (col 27)
    const hoverStart = hoverProvider.provideHover('App.tsx', code, 0, 27);
    assert.ok(hoverStart, 'Expected hover at start column');
    assert.equal(hoverStart.flagKey, 'new_pricing_ui');

    // Middle of flag name (col 33)
    const hoverMiddle = hoverProvider.provideHover('App.tsx', code, 0, 33);
    assert.ok(hoverMiddle, 'Expected hover at middle column');
    assert.equal(hoverMiddle.flagKey, 'new_pricing_ui');

    // End of flag name (col 40)
    const hoverEnd = hoverProvider.provideHover('App.tsx', code, 0, 40);
    assert.ok(hoverEnd, 'Expected hover at end column');
    assert.equal(hoverEnd.flagKey, 'new_pricing_ui');

    // Outside flag name: col 25 (the '(' character)
    const hoverOutside = hoverProvider.provideHover('App.tsx', code, 0, 25);
    assert.equal(hoverOutside, undefined, 'Expected no hover outside flag key');
  });

  await t.test('5. Hover shows drift alert when DEV ≠ PROD and omits it when DEV == PROD', () => {
    const code = `
      flagsmith.hasFeature("new_pricing_ui");
      flagsmith.getValue("promo_banner_text");
    `;

    // Line 1: new_pricing_ui (has drift)
    const hoverWithDrift = hoverProvider.provideHover('App.tsx', code, 1, 28);
    assert.ok(hoverWithDrift);
    assert.equal(hoverWithDrift.hasDrift, true);
    assert.ok(hoverWithDrift.markdown.includes('Environment Drift Detected'));

    // Line 2: promo_banner_text (no drift)
    const hoverNoDrift = hoverProvider.provideHover('App.tsx', code, 2, 28);
    assert.ok(hoverNoDrift);
    assert.equal(hoverNoDrift.hasDrift, false);
    assert.equal(hoverNoDrift.markdown.includes('Environment Drift Detected'), false);
  });

  await t.test('6. Hover over missing/typo flag gives 1-click QuickFix create prompt', () => {
    const code = `flagsmith.hasFeature("non_existent_flag");`;
    const hoverMissing = hoverProvider.provideHover('App.tsx', code, 0, 25);
    assert.ok(hoverMissing);
    assert.equal(hoverMissing.isFound, false);
    assert.ok(hoverMissing.markdown.includes('Flag Not Found'));
    assert.ok(hoverMissing.markdown.includes('Create flag'));
  });
});
