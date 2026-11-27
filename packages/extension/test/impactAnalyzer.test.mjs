import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { AstFlagScanner } from '../../core/dist/index.js';

class TestableImpactAnalyzer {
  constructor() {
    this.scanner = new AstFlagScanner();
  }

  analyzeDirectory(flagKey, rootDir) {
    const { calls } = this.scanner.scanDirectory(rootDir);
    const matchingCalls = calls.filter((c) => c.flagKey === flagKey);
    const affectedFilePaths = new Set();
    let conditionalBlocks = 0;

    const references = matchingCalls.map((call) => {
      affectedFilePaths.add(call.filePath);
      const hasIf = Boolean(call.ifStatement);
      if (hasIf) conditionalBlocks++;

      const relativePath = path.relative(rootDir, call.filePath);
      let lineText = '';
      try {
        const content = fs.readFileSync(call.filePath, 'utf-8');
        const lines = content.split(/\r?\n/);
        lineText = lines[call.callRange.startLine]?.trim() ?? '';
      } catch {
        lineText = `${call.methodName}("${call.flagKey}")`;
      }

      return {
        filePath: call.filePath,
        relativePath,
        line: call.callRange.startLine + 1,
        col: call.callRange.startCol + 1,
        methodName: call.methodName,
        hasIfStatement: hasIf,
        lineText,
      };
    });

    return {
      flagKey,
      totalReferences: matchingCalls.length,
      filesAffected: affectedFilePaths.size,
      conditionalBlocks,
      references,
    };
  }
}

test('Feature Flag Impact Analyzer test suite', async (t) => {
  // Create a realistic multi-file temporary workspace
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagsmith-impact-test-'));
  const srcDir = path.join(tempDir, 'src');
  const pagesDir = path.join(srcDir, 'pages');
  const compDir = path.join(srcDir, 'components');
  fs.mkdirSync(pagesDir, { recursive: true });
  fs.mkdirSync(compDir, { recursive: true });

  // File 1: Pricing page with 2 references of new_pricing_ui (1 conditional, 1 getValue)
  const file1 = path.join(pagesDir, 'Pricing.tsx');
  fs.writeFileSync(
    file1,
    `
    import flagsmith from 'flagsmith';
    export function Pricing() {
      if (flagsmith.hasFeature("new_pricing_ui")) {
        return <div>New Pricing</div>;
      }
      const config = flagsmith.getValue("new_pricing_ui");
      return <div>Old Pricing</div>;
    }
    `
  );

  // File 2: Header component with 1 reference of new_pricing_ui (conditional)
  const file2 = path.join(compDir, 'Header.tsx');
  fs.writeFileSync(
    file2,
    `
    import flagsmith from 'flagsmith';
    export function Header() {
      if (flagsmith.hasFeature("new_pricing_ui")) {
        return <a href="/pricing">Special Pricing</a>;
      }
      return null;
    }
    `
  );

  // File 3: Banner component using a DIFFERENT flag (promo_banner_text)
  const file3 = path.join(compDir, 'Banner.tsx');
  fs.writeFileSync(
    file3,
    `
    import flagsmith from 'flagsmith';
    export function Banner() {
      const banner = flagsmith.getValue("promo_banner_text");
      return <div>{banner}</div>;
    }
    `
  );

  const analyzer = new TestableImpactAnalyzer();

  try {
    await t.test('1. Analyzes impact of "new_pricing_ui" across multiple files', () => {
      const impact = analyzer.analyzeDirectory('new_pricing_ui', tempDir);

      assert.equal(impact.flagKey, 'new_pricing_ui');
      // File 1 has 2 references, File 2 has 1 reference -> total 3 references
      assert.equal(impact.totalReferences, 3);
      // Files affected: Pricing.tsx and Header.tsx -> 2 files
      assert.equal(impact.filesAffected, 2);
      // Conditional blocks: 1 in Pricing.tsx, 1 in Header.tsx -> 2 conditionals
      assert.equal(impact.conditionalBlocks, 2);

      // Verify reference items
      assert.equal(impact.references.length, 3);
      assert.ok(impact.references.some((r) => r.relativePath.includes('Pricing.tsx')));
      assert.ok(impact.references.some((r) => r.relativePath.includes('Header.tsx')));
    });

    await t.test('2. Analyzes impact of "promo_banner_text" (single file, 0 conditionals)', () => {
      const impact = analyzer.analyzeDirectory('promo_banner_text', tempDir);

      assert.equal(impact.totalReferences, 1);
      assert.equal(impact.filesAffected, 1);
      assert.equal(impact.conditionalBlocks, 0);
      assert.equal(impact.references[0].methodName, 'getValue');
      assert.ok(impact.references[0].lineText.includes('flagsmith.getValue("promo_banner_text")'));
    });

    await t.test('3. Returns 0 impact for an unused flag', () => {
      const impact = analyzer.analyzeDirectory('unused_nonexistent_flag', tempDir);

      assert.equal(impact.totalReferences, 0);
      assert.equal(impact.filesAffected, 0);
      assert.equal(impact.conditionalBlocks, 0);
      assert.equal(impact.references.length, 0);
    });
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
