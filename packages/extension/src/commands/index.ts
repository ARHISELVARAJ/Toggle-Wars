import * as vscode from 'vscode';

// Member 3: Register Command Palette commands (Refresh, Switch Environment, Create Flag, Open Studio)
export function registerCommands(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('flagsmithLens.refreshFlags', () => {
      vscode.window.showInformationMessage('Flagsmith: Refresh Flags wired!');
    })
  );
}
