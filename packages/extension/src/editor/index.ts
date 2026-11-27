import * as vscode from 'vscode';
import { FlagStore } from './flagStore';

export * from './flagStore';

// Member 2: Register CodeLens, Diagnostics, CodeActions (QuickFix + Stale Cleaner), Hover, and Autocomplete
export function registerEditorFeatures(context: vscode.ExtensionContext): void {
  const store = FlagStore.getInstance();
  context.subscriptions.push(store);

  // Initial fetch on activation
  store.refresh(true).catch(() => {});
  store.startAutoRefresh();
}
