import * as vscode from 'vscode';
import { FlagStore } from '../editor/flagStore';
import { FlagsmithTreeProvider } from './flagsmithTreeProvider';
import { StatusBarController } from './statusBarItem';
import { StudioWebviewPanel } from './studioWebviewPanel';

export * from './flagsmithTreeProvider';
export * from './statusBarItem';
export * from './studioWebviewPanel';

export function registerViews(context: vscode.ExtensionContext): void {
  const store = FlagStore.getInstance();

  // 1. Register Sidebar Tree Provider
  const treeProvider = new FlagsmithTreeProvider(store);
  const treeView = vscode.window.createTreeView('flagsmithLens.flagsView', {
    treeDataProvider: treeProvider,
    showCollapseAll: true,
  });

  context.subscriptions.push(treeProvider, treeView);

  // 2. Register Status Bar Controller
  const statusBar = new StatusBarController(store);
  context.subscriptions.push(statusBar);
}
