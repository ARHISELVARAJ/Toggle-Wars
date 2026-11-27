import * as vscode from 'vscode';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { AstFlagScanner, type ScannedFlagCall } from '@flagsmith-devex/core';

export interface ImpactReference {
  filePath: string;
  relativePath: string;
  line: number; // 1-indexed for display
  col: number;  // 1-indexed for display
  methodName: string;
  hasIfStatement: boolean;
  lineText?: string;
}

export interface ImpactSummary {
  flagKey: string;
  totalReferences: number;
  filesAffected: number;
  conditionalBlocks: number;
  references: ImpactReference[];
}

export class FeatureFlagImpactAnalyzer {
  private readonly scanner = new AstFlagScanner();

  /**
   * Scans workspace root folders and aggregates all occurrences of the specified flag.
   */
  public analyzeWorkspace(flagKey: string, customRoots?: string[]): ImpactSummary {
    const roots: string[] = [];

    if (customRoots && customRoots.length > 0) {
      roots.push(...customRoots);
    } else if (vscode.workspace.workspaceFolders) {
      for (const folder of vscode.workspace.workspaceFolders) {
        roots.push(folder.uri.fsPath);
      }
    }

    const allCalls: ScannedFlagCall[] = [];

    for (const root of roots) {
      if (fs.existsSync(root)) {
        const { calls } = this.scanner.scanDirectory(root);
        allCalls.push(...calls);
      }
    }

    const matchingCalls = allCalls.filter((c) => c.flagKey === flagKey);
    const affectedFilePaths = new Set<string>();
    let conditionalBlocks = 0;

    const references: ImpactReference[] = matchingCalls.map((call) => {
      affectedFilePaths.add(call.filePath);
      const hasIf = Boolean(call.ifStatement);
      if (hasIf) conditionalBlocks++;

      // Compute friendly relative path
      let relativePath = call.filePath;
      for (const root of roots) {
        if (call.filePath.startsWith(root)) {
          relativePath = path.relative(root, call.filePath);
          break;
        }
      }

      // Read the specific line text for snippet preview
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

  /**
   * Displays an interactive QuickPick modal with 1-click jump-to-code navigation.
   */
  public async showImpactQuickPick(flagKey: string): Promise<void> {
    const summary = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Scanning workspace for '${flagKey}' impact...`,
      },
      async () => this.analyzeWorkspace(flagKey)
    );

    if (summary.totalReferences === 0) {
      vscode.window.showInformationMessage(
        `Flagsmith Impact: No code references found for flag '${flagKey}'.`
      );
      return;
    }

    interface ImpactQuickPickItem extends vscode.QuickPickItem {
      ref: ImpactReference;
    }

    const items: ImpactQuickPickItem[] = summary.references.map((ref) => ({
      label: `$(file-code) ${ref.relativePath}:${ref.line}`,
      description: ref.hasIfStatement ? '🔀 Conditional Block' : `📌 ${ref.methodName}()`,
      detail: ref.lineText,
      ref,
    }));

    const title = `Impact: "${flagKey}" (${summary.totalReferences} refs in ${summary.filesAffected} files, ${summary.conditionalBlocks} conditionals)`;

    const selected = await vscode.window.showQuickPick(items, {
      title,
      placeHolder: 'Select a reference to jump to its location in code...',
      matchOnDescription: true,
      matchOnDetail: true,
    });

    if (selected) {
      const doc = await vscode.workspace.openTextDocument(selected.ref.filePath);
      const editor = await vscode.window.showTextDocument(doc);
      const pos = new vscode.Position(selected.ref.line - 1, selected.ref.col - 1);
      editor.selection = new vscode.Selection(pos, pos);
      editor.revealRange(
        new vscode.Range(pos, pos),
        vscode.TextEditorRevealType.InCenter
      );
    }
  }
}
