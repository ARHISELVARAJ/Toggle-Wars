import * as vscode from 'vscode';
import { AstFlagScanner, type ScannedFlagCall } from '@flagsmith-devex/core';
import { FlagStore } from './flagStore';

export const FLAG_DIAGNOSTIC_CODE = 'FLAGSMITH_UNDEFINED_FLAG';

export class FlagsmithDiagnosticProvider implements vscode.CodeActionProvider, vscode.Disposable {
  private readonly scanner = new AstFlagScanner();
  private readonly store: FlagStore;
  private readonly diagnosticCollection: vscode.DiagnosticCollection;
  private readonly disposables: vscode.Disposable[] = [];
  private debounceTimer: NodeJS.Timeout | null = null;

  constructor(store?: FlagStore) {
    this.store = store ?? FlagStore.getInstance();
    this.diagnosticCollection = vscode.languages.createDiagnosticCollection('flagsmith');
    this.disposables.push(this.diagnosticCollection);

    // Refresh diagnostics whenever flags in the store update
    this.disposables.push(
      this.store.onDidUpdateFlags(() => {
        for (const editor of vscode.window.visibleTextEditors) {
          this.analyzeDocument(editor.document);
        }
      })
    );

    // Analyze document when opened
    this.disposables.push(
      vscode.workspace.onDidOpenTextDocument((doc) => this.analyzeDocument(doc))
    );

    // Analyze document when changed (debounced to 300ms)
    this.disposables.push(
      vscode.workspace.onDidChangeTextDocument((event) => {
        this.triggerDebouncedAnalysis(event.document);
      })
    );

    // Analyze document on save
    this.disposables.push(
      vscode.workspace.onDidSaveTextDocument((doc) => this.analyzeDocument(doc))
    );

    // Initial pass over any already-open editors
    for (const editor of vscode.window.visibleTextEditors) {
      this.analyzeDocument(editor.document);
    }
  }

  private triggerDebouncedAnalysis(document: vscode.TextDocument): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.analyzeDocument(document);
    }, 300);
  }

  public analyzeDocument(document: vscode.TextDocument): vscode.Diagnostic[] {
    const supportedLangs = ['typescript', 'typescriptreact', 'javascript', 'javascriptreact'];
    if (!supportedLangs.includes(document.languageId)) {
      this.diagnosticCollection.delete(document.uri);
      return [];
    }

    const text = document.getText();
    if (!text.includes('flagsmith') && !text.includes('hasFeature') && !text.includes('useFlags')) {
      this.diagnosticCollection.delete(document.uri);
      return [];
    }

    // If store is unconfigured or has no flags yet, don't generate false-positive squigglies
    if (this.store.getConnectionStatus() === 'UNCONFIGURED' && this.store.getAllFlags().length === 0) {
      this.diagnosticCollection.delete(document.uri);
      return [];
    }

    const calls = this.scanner.scanSourceText(document.fileName, text);
    const diagnostics: vscode.Diagnostic[] = [];

    for (const call of calls) {
      if (!this.store.hasFlag(call.flagKey)) {
        const range = new vscode.Range(
          call.keyRange.startLine,
          call.keyRange.startCol,
          call.keyRange.endLine,
          call.keyRange.endCol
        );

        const diagnostic = new vscode.Diagnostic(
          range,
          `Flag '${call.flagKey}' does not exist in Flagsmith project.`,
          vscode.DiagnosticSeverity.Warning
        );
        diagnostic.code = FLAG_DIAGNOSTIC_CODE;
        diagnostic.source = 'Flagsmith';
        diagnostics.push(diagnostic);
      }
    }

    this.diagnosticCollection.set(document.uri, diagnostics);
    return diagnostics;
  }

  /**
   * CodeActionProvider implementation: provides 1-click QuickFix to create missing flags.
   */
  public provideCodeActions(
    document: vscode.TextDocument,
    range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext,
    _token: vscode.CancellationToken
  ): vscode.CodeAction[] {
    const actions: vscode.CodeAction[] = [];

    for (const diagnostic of context.diagnostics) {
      if (diagnostic.code === FLAG_DIAGNOSTIC_CODE) {
        const flagKey = document.getText(diagnostic.range);
        if (flagKey) {
          const cleanFlagKey = flagKey.replace(/['"`]/g, '').trim();

          const createAction = new vscode.CodeAction(
            `💡 Create flag '${cleanFlagKey}' in Flagsmith`,
            vscode.CodeActionKind.QuickFix
          );
          createAction.isPreferred = true;
          createAction.diagnostics = [diagnostic];
          createAction.command = {
            command: 'flagsmithLens.createMissingFlag',
            title: `Create '${cleanFlagKey}'`,
            arguments: [cleanFlagKey, document.uri],
          };

          actions.push(createAction);
        }
      }
    }

    return actions;
  }

  public dispose(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.diagnosticCollection.clear();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
