import * as vscode from 'vscode';
import { FlagStore } from './flagStore';
import { FlagsmithCodeLensProvider } from './codeLensProvider';

export * from './flagStore';
export * from './codeLensProvider';

export function registerEditorFeatures(context: vscode.ExtensionContext): void {
  const store = FlagStore.getInstance();
  context.subscriptions.push(store);

  // 1. Register CodeLens Provider for TS and JS documents
  const codeLensProvider = new FlagsmithCodeLensProvider(store);
  const selector: vscode.DocumentFilter[] = [
    { language: 'typescript', scheme: 'file' },
    { language: 'typescriptreact', scheme: 'file' },
    { language: 'javascript', scheme: 'file' },
    { language: 'javascriptreact', scheme: 'file' },
  ];

  context.subscriptions.push(
    codeLensProvider,
    vscode.languages.registerCodeLensProvider(selector, codeLensProvider)
  );

  // 2. Register CodeLens Action Commands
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

    vscode.commands.registerCommand('flagsmithLens.analyzeImpact', async (flagKey?: string) => {
      if (!flagKey) return;
      vscode.window.showInformationMessage(`Flagsmith: Analyzing impact for '${flagKey}' across workspace...`);
    }),

    vscode.commands.registerCommand('flagsmithLens.cleanFlag', async (_uri?: vscode.Uri, call?: unknown) => {
      vscode.window.showInformationMessage('Flagsmith: Stale flag clean triggered!');
    })
  );

  // Initial fetch on activation
  store.refresh(true).catch(() => {});
  store.startAutoRefresh();
}
