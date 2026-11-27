import * as vscode from 'vscode';
import { FlagStore } from './editor/flagStore';
import { ConfigManager } from './config/configManager';
import { registerEditorFeatures } from './editor';
import { registerViews } from './views';
import { registerCommands } from './commands';

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  // 1. Initialize central FlagStore singleton
  const store = FlagStore.getInstance();

  // 2. Initialize ConfigManager and synchronize stored secrets (API key) with store
  const configManager = ConfigManager.initialize(context, store);
  context.subscriptions.push(configManager);
  await configManager.syncWithStore().catch(() => {});

  // 3. Register Member 2 Editor Features (CodeLens, Diagnostics, Hover, Autocomplete, Stale Cleaner)
  registerEditorFeatures(context);

  // 4. Register Member 3 Views (Sidebar TreeView, Status Bar Item)
  registerViews(context);

  // 5. Register Member 3 Command Palette actions
  registerCommands(context);
}

export function deactivate(): void {
  FlagStore.resetInstance();
  ConfigManager.resetInstance();
}
