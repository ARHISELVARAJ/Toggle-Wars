import * as vscode from 'vscode';
import { registerEditorFeatures } from './editor';
import { registerViews } from './views';
import { registerCommands } from './commands';

export function activate(context: vscode.ExtensionContext): void {
  registerEditorFeatures(context);
  registerViews(context);
  registerCommands(context);
}

export function deactivate(): void {}
