import * as vscode from 'vscode';
import { AstFlagScanner } from '@flagsmith-devex/core';
import { FlagStore } from './flagStore';

export class FlagsmithCompletionProvider implements vscode.CompletionItemProvider {
  private readonly store: FlagStore;

  constructor(store?: FlagStore) {
    this.store = store ?? FlagStore.getInstance();
  }

  public provideCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position,
    _token: vscode.CancellationToken,
    _context: vscode.CompletionContext
  ): vscode.CompletionItem[] | undefined {
    const linePrefix = document.lineAt(position).text.substring(0, position.character);

    // Heuristic: check if inside hasFeature(", getValue(", isFeatureEnabled(", or useFlags(["
    const match = /(?:\bflagsmith\.)?\b(?:hasFeature|getValue|isFeatureEnabled|useFlags)\s*\(\s*(?:\[\s*)?['"]([^'"]*)$/.test(
      linePrefix
    );

    if (!match) {
      return undefined;
    }

    const flags = this.store.getAllFlags();
    return flags.map((flag) => {
      const item = new vscode.CompletionItem(flag.feature.name, vscode.CompletionItemKind.Field);
      
      const devState = this.store.getEnvironmentState(flag.feature.name, 'Development');
      const prodState = this.store.getEnvironmentState(flag.feature.name, 'Production');
      const devLabel = devState?.enabled ? 'DEV: ON' : 'DEV: OFF';
      const prodLabel = prodState?.enabled ? 'PROD: ON' : 'PROD: OFF';

      item.detail = `🚩 Flagsmith [${devLabel} | ${prodLabel}] (${flag.feature.type})`;

      const doc = new vscode.MarkdownString();
      doc.isTrusted = true;
      doc.appendMarkdown(`### \`${flag.feature.name}\`\n\n`);
      if (flag.feature.description) {
        doc.appendMarkdown(`*${flag.feature.description}*\n\n`);
      }
      doc.appendMarkdown(`- **Type:** \`${flag.feature.type}\`\n`);
      doc.appendMarkdown(`- **Default Enabled:** \`${flag.feature.default_enabled}\`\n`);
      doc.appendMarkdown(`- **Initial Value:** \`${JSON.stringify(flag.feature.initial_value)}\`\n\n`);

      doc.appendMarkdown(`| Environment | State | Value |\n| :--- | :--- | :--- |\n`);
      for (const [envName, state] of Object.entries(flag.statesByEnvironment)) {
        const icon = state.enabled ? '🟢 ON' : '🔴 OFF';
        doc.appendMarkdown(`| **${envName}** | ${icon} | \`${JSON.stringify(state.feature_state_value)}\` |\n`);
      }

      item.documentation = doc;
      item.insertText = flag.feature.name;
      return item;
    });
  }
}

export class FlagsmithHoverProvider implements vscode.HoverProvider {
  private readonly scanner = new AstFlagScanner();
  private readonly store: FlagStore;

  constructor(store?: FlagStore) {
    this.store = store ?? FlagStore.getInstance();
  }

  public provideHover(
    document: vscode.TextDocument,
    position: vscode.Position,
    _token: vscode.CancellationToken
  ): vscode.Hover | undefined {
    const supportedLangs = ['typescript', 'typescriptreact', 'javascript', 'javascriptreact'];
    if (!supportedLangs.includes(document.languageId)) {
      return undefined;
    }

    const text = document.getText();
    if (!text.includes('flagsmith') && !text.includes('hasFeature') && !text.includes('useFlags')) {
      return undefined;
    }

    const calls = this.scanner.scanSourceText(document.fileName, text);
    const line = position.line;
    const col = position.character;

    // Find the call whose keyRange covers the hover position
    const match = calls.find((c) => {
      const k = c.keyRange;
      if (line !== k.startLine) return false;
      return col >= k.startCol && col <= k.endCol;
    });

    if (!match) {
      return undefined;
    }

    const flagKey = match.flagKey;
    const range = new vscode.Range(
      match.keyRange.startLine,
      match.keyRange.startCol,
      match.keyRange.endLine,
      match.keyRange.endCol
    );

    const flag = this.store.getFlag(flagKey);
    const md = new vscode.MarkdownString();
    md.isTrusted = true;

    if (!flag) {
      md.appendMarkdown(`### ⚠️ Flagsmith: Flag Not Found\n\n`);
      md.appendMarkdown(`Flag \`${flagKey}\` is **not registered** in your active Flagsmith project.\n\n`);
      const createUri = vscode.Uri.parse(
        `command:flagsmithLens.createMissingFlag?${encodeURIComponent(JSON.stringify([flagKey, document.uri]))}`
      );
      md.appendMarkdown(`[💡 **Create flag '${flagKey}' in Flagsmith**](${createUri})`);
      return new vscode.Hover(md, range);
    }

    // Flag Header
    const activeEnv = this.store.getActiveEnvironment();
    const activeState = this.store.getEnvironmentState(flagKey);
    const statusIcon = activeState?.enabled ? '🟢 ON' : '🔴 OFF';

    md.appendMarkdown(`### 🚩 Flagsmith Feature: \`${flagKey}\` (${statusIcon} in ${activeEnv})\n\n`);
    if (flag.feature.description) {
      md.appendMarkdown(`> *${flag.feature.description}*\n\n`);
    }

    md.appendMarkdown(`| Environment | Status | Value |\n| :--- | :--- | :--- |\n`);
    for (const [env, state] of Object.entries(flag.statesByEnvironment)) {
      const icon = state.enabled ? '🟢 ON' : '🔴 OFF';
      const val = state.feature_state_value !== null ? `\`${JSON.stringify(state.feature_state_value)}\`` : '`null`';
      md.appendMarkdown(`| **${env}** | ${icon} | ${val} |\n`);
    }

    // Drift warning
    if (this.store.hasDrift(flagKey)) {
      md.appendMarkdown(`\n⚠️ **Environment Drift Detected:** Feature states differ between environments.\n\n`);
    }

    // Interactive Action links inside Hover
    const toggleUri = vscode.Uri.parse(
      `command:flagsmithLens.toggleFlag?${encodeURIComponent(JSON.stringify([flagKey]))}`
    );
    const impactUri = vscode.Uri.parse(
      `command:flagsmithLens.analyzeImpact?${encodeURIComponent(JSON.stringify([flagKey]))}`
    );

    md.appendMarkdown(`---\n`);
    md.appendMarkdown(`[🔄 **Toggle (${activeEnv})**](${toggleUri}) &nbsp;|&nbsp; [🔍 **Impact Analysis**](${impactUri})`);

    return new vscode.Hover(md, range);
  }
}
