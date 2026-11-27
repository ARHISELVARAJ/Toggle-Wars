import * as vscode from 'vscode';
import { AstFlagScanner, type ScannedFlagCall } from '@flagsmith-devex/core';
import { FlagStore } from './flagStore';

export class FlagsmithCodeLensProvider implements vscode.CodeLensProvider, vscode.Disposable {
  private readonly scanner = new AstFlagScanner();
  private readonly store: FlagStore;
  private readonly disposables: vscode.Disposable[] = [];

  private readonly _onDidChangeCodeLenses = new vscode.EventEmitter<void>();
  public readonly onDidChangeCodeLenses: vscode.Event<void> = this._onDidChangeCodeLenses.event;

  constructor(store?: FlagStore) {
    this.store = store ?? FlagStore.getInstance();

    // Re-render CodeLenses whenever flag states or connection status change
    this.disposables.push(
      this.store.onDidUpdateFlags(() => this._onDidChangeCodeLenses.fire()),
      this.store.onDidChangeConnectionStatus(() => this._onDidChangeCodeLenses.fire())
    );
  }

  public provideCodeLenses(
    document: vscode.TextDocument,
    _token: vscode.CancellationToken
  ): vscode.CodeLens[] {
    const supportedLangs = ['typescript', 'typescriptreact', 'javascript', 'javascriptreact'];
    if (!supportedLangs.includes(document.languageId)) {
      return [];
    }

    const sourceText = document.getText();
    // Quick heuristic: skip AST parsing if flagsmith is not mentioned
    if (!sourceText.includes('flagsmith') && !sourceText.includes('hasFeature') && !sourceText.includes('useFlags')) {
      return [];
    }

    const scannedCalls = this.scanner.scanSourceText(document.fileName, sourceText);
    const lenses: vscode.CodeLens[] = [];

    for (const call of scannedCalls) {
      const line = call.callRange.startLine;
      const range = new vscode.Range(line, call.callRange.startCol, line, call.callRange.endCol);

      // 1. Status CodeLens (Dev / Prod status, Drift, and Offline indicator)
      const statusTitle = this.formatStatusTitle(call.flagKey);
      lenses.push(
        new vscode.CodeLens(range, {
          title: statusTitle,
          command: 'flagsmithLens.showFlagDetails',
          arguments: [call.flagKey],
          tooltip: 'Click to view flag configuration across environments',
        })
      );

      // 2. Toggle Action CodeLens
      const activeEnv = this.store.getActiveEnvironment();
      lenses.push(
        new vscode.CodeLens(range, {
          title: `Toggle (${activeEnv})`,
          command: 'flagsmithLens.toggleFlag',
          arguments: [call.flagKey],
          tooltip: `Toggle '${call.flagKey}' in ${activeEnv}`,
        })
      );

      // 3. Clean Stale Flag Action CodeLens (shown only if wrapped in an if-statement)
      if (call.ifStatement) {
        lenses.push(
          new vscode.CodeLens(range, {
            title: 'Clean',
            command: 'flagsmithLens.cleanFlag',
            arguments: [document.uri, call],
            tooltip: `Refactor and unwrap if-condition for '${call.flagKey}'`,
          })
        );
      }

      // 4. Impact Analyzer Action CodeLens
      lenses.push(
        new vscode.CodeLens(range, {
          title: '🔍 Impact',
          command: 'flagsmithLens.analyzeImpact',
          arguments: [call.flagKey],
          tooltip: `Find all references of '${call.flagKey}' across workspace`,
        })
      );
    }

    return lenses;
  }

  private formatStatusTitle(flagKey: string): string {
    const connStatus = this.store.getConnectionStatus();

    if (connStatus === 'OFFLINE') {
      return `⚠️ Flagsmith Offline (Cached) • ${flagKey}`;
    }

    const flag = this.store.getFlag(flagKey);
    if (!flag) {
      return `⚠️ Flag '${flagKey}' not found in Flagsmith`;
    }

    // Resolve Dev & Prod states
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

  public dispose(): void {
    this._onDidChangeCodeLenses.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
