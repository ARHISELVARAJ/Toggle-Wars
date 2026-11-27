import * as vscode from 'vscode';
import { FlagStore } from './flagStore';
import { FlagsmithCodeLensProvider } from './codeLensProvider';
import { FlagsmithDiagnosticProvider, FLAG_DIAGNOSTIC_CODE } from './diagnosticsProvider';
import { FlagsmithCompletionProvider, FlagsmithHoverProvider } from './completionHoverProvider';

export * from './flagStore';
export * from './codeLensProvider';
export * from './diagnosticsProvider';
export * from './completionHoverProvider';

export function registerEditorFeatures(context: vscode.ExtensionContext): void {
  const store = FlagStore.getInstance();
  context.subscriptions.push(store);

  const selector: vscode.DocumentFilter[] = [
    { language: 'typescript', scheme: 'file' },
    { language: 'typescriptreact', scheme: 'file' },
    { language: 'javascript', scheme: 'file' },
    { language: 'javascriptreact', scheme: 'file' },
  ];

  // 1. Register CodeLens Provider
  const codeLensProvider = new FlagsmithCodeLensProvider(store);
  context.subscriptions.push(
    codeLensProvider,
    vscode.languages.registerCodeLensProvider(selector, codeLensProvider)
  );

  // 2. Register Diagnostics & QuickFix Provider
  const diagnosticProvider = new FlagsmithDiagnosticProvider(store);
  context.subscriptions.push(
    diagnosticProvider,
    vscode.languages.registerCodeActionsProvider(selector, diagnosticProvider, {
      providedCodeActionKinds: [vscode.CodeActionKind.QuickFix],
    })
  );

  // 3. Register Autocomplete & Hover Providers
  const completionProvider = new FlagsmithCompletionProvider(store);
  const hoverProvider = new FlagsmithHoverProvider(store);
  context.subscriptions.push(
    vscode.languages.registerCompletionItemProvider(
      selector,
      completionProvider,
      '"',
      "'",
      '`'
    ),
    vscode.languages.registerHoverProvider(selector, hoverProvider)
  );

  // 4. Register Commands
  context.subscriptions.push(
    vscode.commands.registerCommand('flagsmithLens.toggleFlag', async (flagKey?: string) => {
      if (!flagKey) {
        vscode.window.showErrorMessage('No flag specified to toggle.');
        return;
      }

      const activeEnv = store.getActiveEnvironment();
      const current = store.getEnvironmentState(flagKey);
      if (!current) {
        vscode.window.showErrorMessage(`Flag '${flagKey}' not found in active Flagsmith cache.`);
        return;
      }

      const nextState = !current.enabled;
      const isProd = activeEnv.toLowerCase().includes('prod');

      if (isProd) {
        const choice = await vscode.window.showWarningMessage(
          `⚠️ PRODUCTION GUARD: Toggle '${flagKey}' to ${nextState ? 'ON' : 'OFF'} in ${activeEnv}?`,
          { modal: true },
          'Confirm Production Toggle'
        );
        if (choice !== 'Confirm Production Toggle') return;
      } else {
        const choice = await vscode.window.showInformationMessage(
          `Toggle '${flagKey}' from ${current.enabled ? 'ON' : 'OFF'} ➔ ${nextState ? 'ON' : 'OFF'} in ${activeEnv}?`,
          'Confirm',
          'Cancel'
        );
        if (choice !== 'Confirm') return;
      }

      try {
        await store.toggleFlag(flagKey, activeEnv, nextState);
        vscode.window.showInformationMessage(
          `Flagsmith: '${flagKey}' is now ${nextState ? 'ON' : 'OFF'} in ${activeEnv}.`
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        vscode.window.showErrorMessage(`Flagsmith toggle failed: ${msg}`);
      }
    }),

    vscode.commands.registerCommand('flagsmithLens.showFlagDetails', async (flagKey?: string) => {
      if (!flagKey) return;
      const flag = store.getFlag(flagKey);
      if (!flag) {
        vscode.window.showWarningMessage(`Flag '${flagKey}' is not present in Flagsmith.`);
        return;
      }

      const items = Object.entries(flag.statesByEnvironment).map(([env, state]) => ({
        label: `${state.enabled ? '🟢' : '🔴'} ${env}`,
        description: `State: ${state.enabled ? 'ON' : 'OFF'} | Value: ${JSON.stringify(state.feature_state_value)}`,
      }));

      await vscode.window.showQuickPick(items, {
        placeHolder: `Flagsmith Feature: ${flagKey} (${flag.feature.type})`,
      });
    }),

    vscode.commands.registerCommand('flagsmithLens.createMissingFlag', async (flagKey?: string, uri?: vscode.Uri) => {
      if (!flagKey) return;

      const desc = await vscode.window.showInputBox({
        prompt: `Enter description for new flag '${flagKey}' (or press Enter to accept default)`,
        value: `Created via VS Code QuickFix from ${uri ? vscode.workspace.asRelativePath(uri.fsPath) : 'code'}`,
      });
      if (desc === undefined) return;

      try {
        await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: `Creating flag '${flagKey}' in Flagsmith...`,
          },
          async () => {
            await store.createFlag(flagKey, desc, false);
          }
        );

        vscode.window.showInformationMessage(
          `Flagsmith: Flag '${flagKey}' created successfully in Flagsmith!`
        );

        // Re-analyze active documents to immediately clear squigglies
        for (const editor of vscode.window.visibleTextEditors) {
          diagnosticProvider.analyzeDocument(editor.document);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        vscode.window.showErrorMessage(`Failed to create flag '${flagKey}': ${msg}`);
      }
    }),

    vscode.commands.registerCommand('flagsmithLens.analyzeImpact', async (flagKey?: string) => {
      if (!flagKey) return;
      vscode.window.showInformationMessage(`Flagsmith: Analyzing impact for '${flagKey}' across workspace...`);
    }),

    vscode.commands.registerCommand('flagsmithLens.cleanFlag', async (_uri?: vscode.Uri, _call?: unknown) => {
      vscode.window.showInformationMessage('Flagsmith: Stale flag clean triggered!');
    })
  );

  // Initial fetch on activation
  store.refresh(true).catch(() => {});
  store.startAutoRefresh();
}
