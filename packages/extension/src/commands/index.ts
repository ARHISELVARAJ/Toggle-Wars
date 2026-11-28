import * as vscode from 'vscode';
import { FlagStore } from '../editor/flagStore';
import { ConfigManager } from '../config/configManager';
import { StudioWebviewPanel } from '../views/studioWebviewPanel';

export function registerCommands(context: vscode.ExtensionContext): void {
  const store = FlagStore.getInstance();
  const configManager = ConfigManager.getInstance();

  context.subscriptions.push(
    // 1. Refresh Flags
    vscode.commands.registerCommand('flagsmithLens.refreshFlags', async () => {
      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: 'Flagsmith: Refreshing feature flags...',
          cancellable: false,
        },
        async () => {
          try {
            await store.refresh(false);
            const count = store.getAllFlags().length;
            const env = store.getActiveEnvironment();
            vscode.window.showInformationMessage(
              `Flagsmith: Successfully synced ${count} flags for environment '${env}'.`
            );
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            vscode.window.showErrorMessage(`Flagsmith refresh failed: ${msg}`);
          }
        }
      );
    }),

    // 2. Switch Environment (Supports optional direct environment item from TreeView or string)
    vscode.commands.registerCommand('flagsmithLens.switchEnvironment', async (target?: unknown) => {
      let chosenEnv: string | undefined;

      if (typeof target === 'string') {
        chosenEnv = target.trim();
      } else if (target && typeof target === 'object') {
        const treeItem = target as {
          data?: { envName?: string };
          label?: string;
        };
        chosenEnv =
          treeItem.data?.envName ||
          (typeof treeItem.label === 'string'
            ? treeItem.label.replace(/\s*\(Active\)$/i, '').trim()
            : undefined);
      }

      // If no valid environment provided, show interactive QuickPick
      if (!chosenEnv) {
        let environments = store.getEnvironments();

        if (environments.length === 0) {
          // Try refreshing if empty
          await store.refresh(true).catch(() => {});
          environments = store.getEnvironments();
        }

        const activeEnv = store.getActiveEnvironment();
        let envNames: string[] = environments.map((e) => e.name);

        if (envNames.length === 0) {
          // Fallback to standard environments if offline or unconfigured
          envNames = ['Development', 'Production', 'Staging'];
        }

        const items: vscode.QuickPickItem[] = envNames.map((name) => ({
          label:
            name.toLowerCase() === activeEnv.toLowerCase()
              ? `$(check) ${name}`
              : `$(server-environment) ${name}`,
          description:
            name.toLowerCase() === activeEnv.toLowerCase()
              ? 'Currently active'
              : undefined,
        }));

        const selected = await vscode.window.showQuickPick(items, {
          placeHolder: `Select active Flagsmith environment (Current: ${activeEnv})`,
        });

        if (!selected) return;
        chosenEnv = selected.label.replace(/^\$\([a-z-]+\)\s*/, '').trim();
      }

      store.setActiveEnvironment(chosenEnv);

      // Persist to configuration
      try {
        await configManager.updateSetting('activeEnvironment', chosenEnv);
      } catch {
        // Ignored if in untrusted workspace
      }

      vscode.window.showInformationMessage(
        `Flagsmith: Switched active environment to '${chosenEnv}'.`
      );
    }),

    // 3. TreeView Toggle Delegator (Accepts TreeItem or string, extracts flag key, delegates to toggleFlag)
    vscode.commands.registerCommand('flagsmithLens.toggleFlagFromTree', async (item?: unknown) => {
      let flagKey: string | undefined;

      if (typeof item === 'string') {
        flagKey = item.trim();
      } else if (item && typeof item === 'object') {
        const treeItem = item as {
          data?: { flag?: { feature?: { name?: string } } };
          label?: string;
        };
        flagKey = treeItem.data?.flag?.feature?.name || treeItem.label;
      }

      if (!flagKey) {
        vscode.window.showWarningMessage('Flagsmith: No feature flag selected to toggle.');
        return;
      }

      // Delegate directly to Member 2's command
      await vscode.commands.executeCommand('flagsmithLens.toggleFlag', flagKey);
    }),

    // 4. Create Flag
    vscode.commands.registerCommand('flagsmithLens.createFlag', async () => {
      const name = await vscode.window.showInputBox({
        prompt: 'Enter unique feature flag name (e.g., enable_smart_checkout)',
        validateInput: (value) => {
          const trimmed = value.trim();
          if (!trimmed) return 'Flag name cannot be empty.';
          if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
            return 'Flag name can only contain alphanumeric characters, underscores, and hyphens.';
          }
          if (store.hasFlag(trimmed)) {
            return `A feature flag named '${trimmed}' already exists in this project.`;
          }
          return null;
        },
      });

      if (!name) return;

      const description = await vscode.window.showInputBox({
        prompt: `Enter description for '${name}' (optional)`,
      });

      if (description === undefined) return;

      const defaultChoice = await vscode.window.showQuickPick(
        [
          { label: 'Disabled (OFF)', description: 'Flag starts disabled across environments', value: false },
          { label: 'Enabled (ON)', description: 'Flag starts enabled across environments', value: true },
        ],
        {
          placeHolder: `Default state for '${name}'`,
        }
      );

      if (!defaultChoice) return;

      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `Creating flag '${name}' in Flagsmith...`,
        },
        async () => {
          try {
            await store.createFlag(name.trim(), description.trim(), defaultChoice.value);
            vscode.window.showInformationMessage(
              `Flagsmith: Feature flag '${name}' created successfully!`
            );
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            vscode.window.showErrorMessage(`Failed to create flag '${name}': ${msg}`);
          }
        }
      );
    }),

    // 5. Open Studio Webview
    vscode.commands.registerCommand('flagsmithLens.openStudio', (initialTab?: 'persona' | 'chaos') => {
      StudioWebviewPanel.render(context.extensionUri, initialTab);
    }),

    // 6. Set Master API Key
    vscode.commands.registerCommand('flagsmithLens.setApiKey', async () => {
      const current = await configManager.getApiKey();
      const input = await vscode.window.showInputBox({
        prompt: 'Enter Flagsmith Master API Key or Organisation User Token',
        password: true,
        value: current ? '********' : '',
        placeHolder: 'e.g. ser.xxx... or user token',
        ignoreFocusOut: true,
      });

      if (input === undefined) return;

      if (input === '********') {
        // User didn't change anything
        return;
      }

      await configManager.setApiKey(input);

      if (input.trim().length === 0) {
        vscode.window.showInformationMessage('Flagsmith: API Key removed from SecretStorage.');
      } else {
        vscode.window.showInformationMessage('Flagsmith: API Key securely saved.');
        await store.refresh(false).catch(() => {});
      }
    })
  );
}
