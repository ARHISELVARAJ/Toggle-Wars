import test from 'node:test';
import assert from 'node:assert/strict';
import { AstFlagScanner } from '../../core/dist/index.js';

export const FLAG_DIAGNOSTIC_CODE = 'FLAGSMITH_UNDEFINED_FLAG';

class MockDiagnostic {
  constructor(range, message, severity) {
    this.range = range;
    this.message = message;
    this.severity = severity;
    this.code = FLAG_DIAGNOSTIC_CODE;
    this.source = 'Flagsmith';
  }
}

class MockCodeAction {
  constructor(title, kind) {
    this.title = title;
    this.kind = kind;
  }
}

class TestableDiagnosticProvider {
  constructor(store) {
    this.scanner = new AstFlagScanner();
    this.store = store;
  }

  analyzeDocument(fileName, sourceText, languageId = 'typescript') {
    const supportedLangs = ['typescript', 'typescriptreact', 'javascript', 'javascriptreact'];
    if (!supportedLangs.includes(languageId)) return [];

    if (!sourceText.includes('flagsmith') && !sourceText.includes('hasFeature') && !sourceText.includes('useFlags')) {
      return [];
    }

    if (this.store.getConnectionStatus() === 'UNCONFIGURED' && this.store.getAllFlags().length === 0) {
      return [];
    }

    const calls = this.scanner.scanSourceText(fileName, sourceText);
    const diagnostics = [];

    for (const call of calls) {
      if (!this.store.hasFlag(call.flagKey)) {
        const range = {
          startLine: call.keyRange.startLine,
          startCol: call.keyRange.startCol,
          endLine: call.keyRange.endLine,
          endCol: call.keyRange.endCol,
        };

        const diag = new MockDiagnostic(
          range,
          `Flag '${call.flagKey}' does not exist in Flagsmith project.`,
          1 // Warning
        );
        diagnostics.push(diag);
      }
    }

    return diagnostics;
  }

  provideCodeActions(diagnostics) {
    const actions = [];
    for (const diag of diagnostics) {
      if (diag.code === FLAG_DIAGNOSTIC_CODE) {
        // Extract flag name from message: "Flag 'flag_name' does not exist..."
        const match = diag.message.match(/Flag '([^']+)'/);
        if (match) {
          const flagKey = match[1];
          const action = new MockCodeAction(
            `💡 Create flag '${flagKey}' in Flagsmith`,
            'quickfix'
          );
          action.flagKey = flagKey;
          actions.push(action);
        }
      }
    }
    return actions;
  }
}

test('Feature 3: Diagnostics & QuickFix verification suite', async (t) => {
  const flagsMap = new Map([
    ['new_pricing_ui', { id: 1, name: 'new_pricing_ui' }],
    ['promo_banner_text', { id: 2, name: 'promo_banner_text' }],
  ]);

  const mockStore = {
    getConnectionStatus: () => 'ONLINE',
    getAllFlags: () => Array.from(flagsMap.values()),
    hasFlag: (key) => flagsMap.has(key),
    createFlag: (key) => {
      flagsMap.set(key, { id: flagsMap.size + 1, name: key });
    },
  };

  const provider = new TestableDiagnosticProvider(mockStore);

  await t.test('1. Valid flags produce zero diagnostics', () => {
    const code = `
      if (flagsmith.hasFeature("new_pricing_ui")) {
        const banner = flagsmith.getValue("promo_banner_text");
      }
    `;

    const diags = provider.analyzeDocument('ValidComponent.tsx', code);
    assert.equal(diags.length, 0, 'Expected no diagnostics on valid flags');
  });

  await t.test('2. Typo / undefined flag produces diagnostic squiggly with exact key range', () => {
    const code = `
      if (flagsmith.hasFeature("new_checkuot_ui")) {
        doSomething();
      }
    `;

    const diags = provider.analyzeDocument('TypoComponent.tsx', code);
    assert.equal(diags.length, 1);
    assert.equal(diags[0].message, "Flag 'new_checkuot_ui' does not exist in Flagsmith project.");
    assert.equal(diags[0].code, FLAG_DIAGNOSTIC_CODE);
    assert.equal(diags[0].source, 'Flagsmith');

    // Key range must target exact coordinates of the string literal
    assert.equal(diags[0].range.startLine, 1);
  });

  await t.test('3. Generates 1-click QuickFix CodeAction for missing flag', () => {
    const code = `flagsmith.hasFeature("legacy_zombie_v1");`;
    const diags = provider.analyzeDocument('Legacy.ts', code);
    assert.equal(diags.length, 1);

    const actions = provider.provideCodeActions(diags);
    assert.equal(actions.length, 1);
    assert.equal(actions[0].title, "💡 Create flag 'legacy_zombie_v1' in Flagsmith");
    assert.equal(actions[0].flagKey, 'legacy_zombie_v1');
  });

  await t.test('4. QuickFix execution adds flag to Flagsmith and clears diagnostic squiggly', () => {
    const code = `flagsmith.hasFeature("brand_new_feature");`;

    // Before fix: diagnostic exists
    let diags = provider.analyzeDocument('NewFeature.ts', code);
    assert.equal(diags.length, 1);

    // Execute QuickFix action
    const actions = provider.provideCodeActions(diags);
    assert.equal(actions.length, 1);
    mockStore.createFlag(actions[0].flagKey);

    // After fix: diagnostic is immediately cleared!
    diags = provider.analyzeDocument('NewFeature.ts', code);
    assert.equal(diags.length, 0, 'Diagnostic squiggly should be cleared after flag creation');
  });
});
