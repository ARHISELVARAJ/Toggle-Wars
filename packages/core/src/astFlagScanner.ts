import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript';
import type { IfStatementRange, ScannedFlagCall, TextRange } from './types';

const DEFAULT_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx']);
const IGNORED_DIRS = new Set(['node_modules', 'dist', 'out', 'build', '.git', '.next']);

function toTextRange(sourceFile: ts.SourceFile, startPos: number, endPos: number): TextRange {
  const start = sourceFile.getLineAndCharacterOfPosition(startPos);
  const end = sourceFile.getLineAndCharacterOfPosition(endPos);
  return {
    startLine: start.line,
    startCol: start.character,
    endLine: end.line,
    endCol: end.character,
  };
}

function getScriptKind(filePath: string): ts.ScriptKind {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.tsx') return ts.ScriptKind.TSX;
  if (ext === '.jsx') return ts.ScriptKind.JSX;
  if (ext === '.js') return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function getCallMethodName(expr: ts.LeftHandSideExpression): ScannedFlagCall['methodName'] | null {
  if (ts.isIdentifier(expr)) {
    if (expr.text === 'hasFeature') return 'hasFeature';
    if (expr.text === 'getValue') return 'getValue';
    if (expr.text === 'useFlags') return 'useFlags';
    return null;
  }

  if (ts.isPropertyAccessExpression(expr)) {
    const name = expr.name.text;
    if (name === 'hasFeature') return 'hasFeature';
    if (name === 'getValue') return 'getValue';
    if (name === 'isFeatureEnabled') return 'hasFeature';
  }

  return null;
}

function getStringLiteralValue(node: ts.Expression): { value: string; start: number; end: number } | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return {
      value: node.text,
      // Exclude quotes so diagnostics/hover highlight the key cleanly
      start: node.getStart() + 1,
      end: node.getEnd() - 1,
    };
  }
  return null;
}

function extractIfStatementRange(
  sourceFile: ts.SourceFile,
  callNode: ts.CallExpression
): IfStatementRange | undefined {
  let current: ts.Node | undefined = callNode.parent;

  // Allow direct `if (flagsmith.hasFeature("x"))` or `if (!flagsmith.hasFeature("x"))`
  while (current && ts.isPrefixUnaryExpression(current)) {
    current = current.parent;
  }

  if (!current || !ts.isIfStatement(current) || current.expression === undefined) {
    return undefined;
  }

  // Ensure the call is part of the `if` condition, not inside the body
  const callStart = callNode.getStart(sourceFile);
  const condStart = current.expression.getStart(sourceFile);
  const condEnd = current.expression.getEnd();
  if (callStart < condStart || callStart > condEnd) {
    return undefined;
  }

  const getBodyRange = (stmt: ts.Statement): TextRange => {
    if (ts.isBlock(stmt)) {
      return toTextRange(sourceFile, stmt.getStart(sourceFile) + 1, stmt.getEnd() - 1);
    }
    return toTextRange(sourceFile, stmt.getStart(sourceFile), stmt.getEnd());
  };

  const result: IfStatementRange = {
    fullRange: toTextRange(sourceFile, current.getStart(sourceFile), current.getEnd()),
    thenBodyRange: getBodyRange(current.thenStatement),
  };

  if (current.elseStatement) {
    result.elseBodyRange = getBodyRange(current.elseStatement);
  }

  return result;
}

export class AstFlagScanner {
  scanSourceText(filePath: string, sourceText: string): ScannedFlagCall[] {
    const sourceFile = ts.createSourceFile(
      filePath,
      sourceText,
      ts.ScriptTarget.Latest,
      true,
      getScriptKind(filePath)
    );

    const results: ScannedFlagCall[] = [];

    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const methodName = getCallMethodName(node.expression);
        if (methodName) {
          if (methodName === 'useFlags' && node.arguments.length > 0 && ts.isArrayLiteralExpression(node.arguments[0])) {
            for (const el of node.arguments[0].elements) {
              const lit = getStringLiteralValue(el);
              if (lit && lit.value.length > 0) {
                results.push({
                  filePath,
                  flagKey: lit.value,
                  methodName: 'useFlags',
                  keyRange: toTextRange(sourceFile, lit.start, lit.end),
                  callRange: toTextRange(sourceFile, node.getStart(sourceFile), node.getEnd()),
                });
              }
            }
          } else if (node.arguments.length > 0) {
            const lit = getStringLiteralValue(node.arguments[0]);
            if (lit && lit.value.length > 0) {
              results.push({
                filePath,
                flagKey: lit.value,
                methodName,
                keyRange: toTextRange(sourceFile, lit.start, lit.end),
                callRange: toTextRange(sourceFile, node.getStart(sourceFile), node.getEnd()),
                ifStatement: extractIfStatementRange(sourceFile, node),
              });
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };

    visit(sourceFile);
    return results;
  }

  scanFile(filePath: string): ScannedFlagCall[] {
    const content = fs.readFileSync(filePath, 'utf-8');
    return this.scanSourceText(filePath, content);
  }

  scanDirectory(rootDir: string): { filesScanned: number; calls: ScannedFlagCall[] } {
    let filesScanned = 0;
    const calls: ScannedFlagCall[] = [];

    const walk = (dir: string): void => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          if (!IGNORED_DIRS.has(entry.name)) {
            walk(path.join(dir, entry.name));
          }
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          if (DEFAULT_EXTENSIONS.has(ext)) {
            const fullPath = path.join(dir, entry.name);
            filesScanned += 1;
            calls.push(...this.scanFile(fullPath));
          }
        }
      }
    };

    walk(rootDir);
    return { filesScanned, calls };
  }
}
