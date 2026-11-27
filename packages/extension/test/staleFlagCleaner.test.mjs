import test from 'node:test';
import assert from 'node:assert/strict';
import { AstFlagScanner } from '../../core/dist/index.js';

class TestableStaleFlagCleaner {
  constructor(store) {
    this.scanner = new AstFlagScanner();
    this.store = store;
  }

  cleanFlag(sourceText, call, options) {
    if (!call.ifStatement) {
      throw new Error('Call is not an ifStatement');
    }

    const env = options?.targetEnv || this.store.getActiveEnvironment();
    const envState = this.store.getEnvironmentState(call.flagKey, env);
    const isEnabled = envState?.enabled ?? false;

    // Check inversion
    const lines = sourceText.split(/\r?\n/);
    const ifLine = lines[call.ifStatement.fullRange.startLine];
    const isInverted = /if\s*\(\s*!/.test(ifLine);

    const keepThenBranch = isInverted ? !isEnabled : isEnabled;
    const ifRange = call.ifStatement;

    const getTextInRange = (range) => {
      if (range.startLine === range.endLine) {
        return lines[range.startLine].substring(range.startCol, range.endCol);
      }
      const parts = [];
      parts.push(lines[range.startLine].substring(range.startCol));
      for (let i = range.startLine + 1; i < range.endLine; i++) {
        parts.push(lines[i]);
      }
      parts.push(lines[range.endLine].substring(0, range.endCol));
      return parts.join('\n');
    };

    let replacementText = '';
    let branchKept = 'removed';

    if (keepThenBranch) {
      branchKept = 'then';
      const rawThen = getTextInRange(ifRange.thenBodyRange);
      replacementText = this.adjustIndentation(rawThen, ifRange.fullRange.startCol);
    } else if (ifRange.elseBodyRange) {
      branchKept = 'else';
      const rawElse = getTextInRange(ifRange.elseBodyRange);
      replacementText = this.adjustIndentation(rawElse, ifRange.fullRange.startCol);
    } else {
      branchKept = 'removed';
      replacementText = '';
    }

    // Nested flag check
    const nestedCalls = replacementText.length > 0 ? this.scanner.scanSourceText('test.tsx', replacementText) : [];
    const nestedFlagsDetected = Array.from(new Set(nestedCalls.map((c) => c.flagKey)));

    // Apply replacement to sourceText
    const startLine = ifRange.fullRange.startLine;
    const startCol = ifRange.fullRange.startCol;
    const endLine = ifRange.fullRange.endLine;
    const endCol = ifRange.fullRange.endCol;

    const before = lines.slice(0, startLine);
    const after = lines.slice(endLine + 1);

    const targetLineStart = lines[startLine].substring(0, startCol);
    const targetLineEnd = lines[endLine].substring(endCol);

    let middle = '';
    if (replacementText.length > 0) {
      middle = targetLineStart + replacementText.trim() + targetLineEnd;
    } else {
      middle = (targetLineStart + targetLineEnd).trim();
    }

    const resultLines = [...before];
    if (middle.length > 0) {
      resultLines.push(middle);
    }
    resultLines.push(...after);

    return {
      success: true,
      branchKept,
      replacementText,
      nestedFlagsDetected,
      modifiedText: resultLines.join('\n'),
    };
  }

  adjustIndentation(text, baseCol) {
    const lines = text.split(/\r?\n/);
    while (lines.length > 0 && lines[0].trim().length === 0) lines.shift();
    while (lines.length > 0 && lines[lines.length - 1].trim().length === 0) lines.pop();
    if (lines.length === 0) return '';

    let minIndent = Infinity;
    for (const line of lines) {
      if (line.trim().length > 0) {
        const leading = line.match(/^(\s*)/)?.[1].length ?? 0;
        if (leading < minIndent) minIndent = leading;
      }
    }
    if (minIndent === Infinity) minIndent = 0;
    const outerIndent = ' '.repeat(baseCol);

    return lines
      .map((line) => {
        if (line.trim().length === 0) return '';
        const stripped = line.slice(minIndent);
        return `${outerIndent}${stripped}`;
      })
      .join('\n');
  }
}

test('Feature 5: Stale Flag AST Cleaner test suite', async (t) => {
  const flagsMap = new Map([
    ['enabled_flag', { enabled: true }],
    ['disabled_flag', { enabled: false }],
  ]);

  const mockStore = {
    getActiveEnvironment: () => 'Development',
    getEnvironmentState: (key) => flagsMap.get(key),
  };

  const scanner = new AstFlagScanner();
  const cleaner = new TestableStaleFlagCleaner(mockStore);

  await t.test('1. Cleans ON flag: unwraps then-branch, removes else-branch and outer if', () => {
    const code = `
function render() {
  if (flagsmith.hasFeature("enabled_flag")) {
    showNewFeature();
  } else {
    showOldFeature();
  }
}
`.trim();

    const calls = scanner.scanSourceText('render.tsx', code);
    assert.equal(calls.length, 1);
    assert.ok(calls[0].ifStatement);

    const result = cleaner.cleanFlag(code, calls[0]);
    assert.equal(result.branchKept, 'then');
    assert.ok(result.modifiedText.includes('showNewFeature();'));
    assert.equal(result.modifiedText.includes('showOldFeature();'), false);
    assert.equal(result.modifiedText.includes('flagsmith.hasFeature'), false);
  });

  await t.test('2. Cleans OFF flag with else-branch: keeps else-branch, removes then-branch', () => {
    const code = `
function render() {
  if (flagsmith.hasFeature("disabled_flag")) {
    showNewFeature();
  } else {
    showFallbackFeature();
  }
}
`.trim();

    const calls = scanner.scanSourceText('render.tsx', code);
    assert.equal(calls.length, 1);

    const result = cleaner.cleanFlag(code, calls[0]);
    assert.equal(result.branchKept, 'else');
    assert.ok(result.modifiedText.includes('showFallbackFeature();'));
    assert.equal(result.modifiedText.includes('showNewFeature();'), false);
    assert.equal(result.modifiedText.includes('flagsmith.hasFeature'), false);
  });

  await t.test('3. Cleans OFF flag without else-branch: deletes entire dead if-block', () => {
    const code = `
function render() {
  const start = 1;
  if (flagsmith.hasFeature("disabled_flag")) {
    deadCode();
  }
  const end = 2;
}
`.trim();

    const calls = scanner.scanSourceText('render.tsx', code);
    const result = cleaner.cleanFlag(code, calls[0]);
    assert.equal(result.branchKept, 'removed');
    assert.equal(result.modifiedText.includes('deadCode()'), false);
    assert.ok(result.modifiedText.includes('const start = 1;'));
    assert.ok(result.modifiedText.includes('const end = 2;'));
  });

  await t.test('4. Inverted condition: if (!flagsmith.hasFeature("enabled_flag"))', () => {
    const code = `
function render() {
  if (!flagsmith.hasFeature("enabled_flag")) {
    showLegacy();
  } else {
    showModern();
  }
}
`.trim();

    const calls = scanner.scanSourceText('render.tsx', code);
    // Since flag is enabled and condition is !enabled -> keeps else-branch!
    const result = cleaner.cleanFlag(code, calls[0]);
    assert.equal(result.branchKept, 'else');
    assert.ok(result.modifiedText.includes('showModern();'));
    assert.equal(result.modifiedText.includes('showLegacy();'), false);
  });

  await t.test('5. Nested flag detection: detects inner flag and reports for safety warning', () => {
    const code = `
function render() {
  if (flagsmith.hasFeature("enabled_flag")) {
    initParent();
    if (flagsmith.hasFeature("nested_beta_search")) {
      initBetaSearch();
    }
  }
}
`.trim();

    const calls = scanner.scanSourceText('render.tsx', code);
    const parentCall = calls.find((c) => c.flagKey === 'enabled_flag');
    assert.ok(parentCall);

    const result = cleaner.cleanFlag(code, parentCall);
    assert.equal(result.branchKept, 'then');
    assert.equal(result.nestedFlagsDetected.length, 1);
    assert.equal(result.nestedFlagsDetected[0], 'nested_beta_search');
  });
});
