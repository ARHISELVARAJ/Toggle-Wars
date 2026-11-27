import * as vscode from 'vscode';
import { AstFlagScanner, type ScannedFlagCall, type TextRange } from '@flagsmith-devex/core';
import { FlagStore } from './flagStore';

export interface CleanResult {
  success: boolean;
  branchKept: 'then' | 'else' | 'removed';
  replacementText: string;
  nestedFlagsDetected: string[];
}

export class StaleFlagCleaner {
  private readonly scanner = new AstFlagScanner();
  private readonly store: FlagStore;

  constructor(store?: FlagStore) {
    this.store = store ?? FlagStore.getInstance();
  }

  private toVsRange(r: TextRange): vscode.Range {
    return new vscode.Range(r.startLine, r.startCol, r.endLine, r.endCol);
  }

  /**
   * Refactors and unwraps the conditional if-statement containing a feature flag.
   */
  public async cleanFlag(
    document: vscode.TextDocument,
    call: ScannedFlagCall,
    options?: {
      targetEnv?: string;
      skipConfirmations?: boolean;
    }
  ): Promise<CleanResult> {
    if (!call.ifStatement) {
      throw new Error(`Flag call for '${call.flagKey}' is not wrapped in an if-statement condition.`);
    }

    const env = options?.targetEnv ?? this.store.getActiveEnvironment();
    const envState = this.store.getEnvironmentState(call.flagKey, env);
    const isEnabled = envState?.enabled ?? false;

    // Check if the condition is inverted, e.g. `if (!flagsmith.hasFeature(...))`
    const fullIfText = document.getText(this.toVsRange(call.ifStatement.fullRange));
    const condPrefixMatch = fullIfText.match(/^if\s*\(\s*(!)/);
    const isInverted = Boolean(condPrefixMatch);

    // Winning branch determination
    // If enabled & not inverted -> keep then branch
    // If disabled & inverted -> keep then branch
    // Otherwise -> keep else branch
    const keepThenBranch = isInverted ? !isEnabled : isEnabled;

    const ifRange = call.ifStatement;
    let replacementText = '';
    let branchKept: 'then' | 'else' | 'removed' = 'removed';

    if (keepThenBranch) {
      branchKept = 'then';
      const rawThen = document.getText(this.toVsRange(ifRange.thenBodyRange));
      replacementText = this.adjustIndentation(rawThen, ifRange.fullRange.startCol);
    } else if (ifRange.elseBodyRange) {
      branchKept = 'else';
      const rawElse = document.getText(this.toVsRange(ifRange.elseBodyRange));
      replacementText = this.adjustIndentation(rawElse, ifRange.fullRange.startCol);
    } else {
      branchKept = 'removed';
      replacementText = '';
    }

    // Check for nested flags inside the winning branch (Safety Guard)
    const nestedCalls = replacementText.length > 0
      ? this.scanner.scanSourceText(document.fileName, replacementText)
      : [];
    const nestedFlagsDetected = Array.from(new Set(nestedCalls.map((c) => c.flagKey)));

    if (!options?.skipConfirmations) {
      // 1. Nested Flag Warning
      if (nestedFlagsDetected.length > 0) {
        const warnChoice = await vscode.window.showWarningMessage(
          `⚠️ NESTED FLAG DETECTED: Unwrapping '${call.flagKey}' contains nested flag(s): ${nestedFlagsDetected.join(', ')}. Unwrapping will promote them to unconditional execution. Proceed?`,
          { modal: true },
          'Proceed with Refactor'
        );
        if (warnChoice !== 'Proceed with Refactor') {
          return { success: false, branchKept, replacementText, nestedFlagsDetected };
        }
      }

      // 2. Cleanup Confirmation Prompt
      const actionDesc =
        branchKept === 'removed'
          ? `remove dead if-block for '${call.flagKey}' (Flag is OFF in ${env})`
          : `unwrap '${call.flagKey}' and keep ${branchKept.toUpperCase()} branch (Flag is ${isEnabled ? 'ON' : 'OFF'} in ${env})`;

      const choice = await vscode.window.showInformationMessage(
        `Flagsmith AST Cleaner: Are you sure you want to ${actionDesc}?`,
        'Confirm Refactor',
        'Cancel'
      );
      if (choice !== 'Confirm Refactor') {
        return { success: false, branchKept, replacementText, nestedFlagsDetected };
      }
    }

    // Apply WorkspaceEdit
    const edit = new vscode.WorkspaceEdit();
    const targetRange = this.toVsRange(ifRange.fullRange);
    edit.replace(document.uri, targetRange, replacementText);

    const applied = await vscode.workspace.applyEdit(edit);

    if (applied && !options?.skipConfirmations) {
      vscode.window.showInformationMessage(
        `Flagsmith: Successfully refactored '${call.flagKey}'. Preserved ${branchKept} branch.`
      );
    }

    return {
      success: applied,
      branchKept,
      replacementText,
      nestedFlagsDetected,
    };
  }

  /**
   * Adjusts leading indentation of unwrapped block body statements to align with outer column.
   */
  public adjustIndentation(text: string, baseCol: number): string {
    const lines = text.split(/\r?\n/);
    // Remove blank first and last lines if empty
    while (lines.length > 0 && lines[0].trim().length === 0) {
      lines.shift();
    }
    while (lines.length > 0 && lines[lines.length - 1].trim().length === 0) {
      lines.pop();
    }

    if (lines.length === 0) return '';

    // Find minimum indentation among non-empty lines
    let minIndent = Infinity;
    for (const line of lines) {
      if (line.trim().length > 0) {
        const leadingSpaces = line.match(/^(\s*)/)?.[1].length ?? 0;
        if (leadingSpaces < minIndent) minIndent = leadingSpaces;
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
