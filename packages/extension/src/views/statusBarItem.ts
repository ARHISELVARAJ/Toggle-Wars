import * as vscode from 'vscode';
import { ChaosClient, type ChaosConfig } from '@flagsmith-devex/core';
import { FlagStore, type ConnectionStatus } from '../editor/flagStore';
import { ConfigManager } from '../config/configManager';

export class StatusBarController implements vscode.Disposable {
  private readonly statusBarItem: vscode.StatusBarItem;
  private readonly store: FlagStore;
  private readonly configManager: ConfigManager;
  private chaosClient: ChaosClient;
  private chaosConfig: ChaosConfig | null = null;
  private readonly disposables: vscode.Disposable[] = [];
  private chaosCheckTimer: NodeJS.Timeout | null = null;

  constructor(store?: FlagStore, configManager?: ConfigManager) {
    this.store = store ?? FlagStore.getInstance();
    this.configManager = configManager ?? ConfigManager.getInstance();

    const cfg = this.configManager.getConfig();
    this.chaosClient = new ChaosClient(cfg.chaosControlUrl);

    this.statusBarItem = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
      100
    );
    this.statusBarItem.command = 'flagsmithLens.statusBarMenu';
    this.disposables.push(this.statusBarItem);

    // Register status bar menu command
    this.disposables.push(
      vscode.commands.registerCommand('flagsmithLens.statusBarMenu', () => {
        this.showQuickPickMenu();
      })
    );

    // React to store updates
    this.disposables.push(
      this.store.onDidUpdateFlags(() => this.update()),
      this.store.onDidChangeConnectionStatus(() => this.update()),
      this.configManager.onDidChangeConfig((newConfig) => {
        this.chaosClient = new ChaosClient(newConfig.chaosControlUrl);
        this.checkChaosState();
        this.update();
      })
    );

    this.startChaosPolling();
    this.update();
    this.statusBarItem.show();
  }

  private startChaosPolling(): void {
    this.checkChaosState();
    // Poll chaos relay status every 15s to update badge
    this.chaosCheckTimer = setInterval(() => {
      this.checkChaosState();
    }, 15000);
  }

  public async checkChaosState(): Promise<void> {
    try {
      this.chaosConfig = await this.chaosClient.getConfig();
    } catch {
      this.chaosConfig = null;
    }
    this.update();
  }

  public update(): void {
    const status: ConnectionStatus = this.store.getConnectionStatus();
    const env = this.store.getActiveEnvironment();
    const flagsCount = this.store.getAllFlags().length;

    let icon = '$(symbol-flags)';
    let statusText = env;

    if (status === 'UNCONFIGURED') {
      this.statusBarItem.text = '$(key) Flagsmith: Unconfigured';
      this.statusBarItem.backgroundColor = new vscode.ThemeColor(
        'statusBarItem.warningBackground'
      );
      this.statusBarItem.tooltip =
        'Flagsmith Master API key is missing. Click to configure.';
      return;
    }

    if (status === 'ONLINE') {
      icon = '$(symbol-flags)';
      this.statusBarItem.backgroundColor = undefined;
    } else if (status === 'USING_CACHE') {
      icon = '$(warning)';
      statusText = `${env} (Cached)`;
      this.statusBarItem.backgroundColor = new vscode.ThemeColor(
        'statusBarItem.warningBackground'
      );
    } else if (status === 'OFFLINE') {
      icon = '$(error)';
      statusText = `${env} (Offline)`;
      this.statusBarItem.backgroundColor = new vscode.ThemeColor(
        'statusBarItem.errorBackground'
      );
    }

    let text = `${icon} Flagsmith: [${statusText}]`;

    // Append Chaos badge if active
    if (this.chaosConfig && this.chaosConfig.enabled) {
      if (this.chaosConfig.forceOutage) {
        text += ' | $(flame) Chaos: OUTAGE (503)';
      } else if (this.chaosConfig.errorRatePercent > 0) {
        text += ` | $(flame) Chaos: ${this.chaosConfig.errorRatePercent}% ERR`;
      } else if (this.chaosConfig.latencyMs > 0) {
        text += ` | $(watch) Chaos: +${this.chaosConfig.latencyMs}ms`;
      } else {
        text += ' | $(flame) Chaos: ON';
      }
    }

    this.statusBarItem.text = text;

    // Rich tooltip
    const syncTime = this.store.getLastSyncTime();
    const syncStr = syncTime ? syncTime.toLocaleTimeString() : 'Never';
    const lastErr = this.store.getLastError();

    const tooltip = new vscode.MarkdownString('', true);
    tooltip.appendMarkdown(`### Flagsmith DevEx Suite\n\n`);
    tooltip.appendMarkdown(`- **Active Environment:** \`${env}\`\n`);
    tooltip.appendMarkdown(`- **Connection Status:** \`${status}\`\n`);
    tooltip.appendMarkdown(`- **Cached Flags:** \`${flagsCount}\`\n`);
    tooltip.appendMarkdown(`- **Last Sync:** \`${syncStr}\`\n`);
    if (this.chaosConfig) {
      tooltip.appendMarkdown(
        `- **Chaos Relay (:8091):** \`${this.chaosConfig.enabled ? 'ACTIVE' : 'IDLE'}\`\n`
      );
    }
    if (lastErr) {
      tooltip.appendMarkdown(`\n⚠️ *${lastErr}*\n`);
    }
    tooltip.appendMarkdown(`\n*Click to open Flagsmith Actions menu.*`);

    this.statusBarItem.tooltip = tooltip;
  }

  private async showQuickPickMenu(): Promise<void> {
    const env = this.store.getActiveEnvironment();
    const chaosActive = this.chaosConfig?.enabled ?? false;

    const items: Array<vscode.QuickPickItem & { action: string }> = [
      {
        label: '$(sync) Refresh Flags',
        description: 'Fetch latest flags from Flagsmith Admin API',
        action: 'refresh',
      },
      {
        label: `$(server-environment) Switch Environment`,
        description: `Current: ${env}`,
        action: 'switchEnv',
      },
      {
        label: '$(layout-panel) Open Flagsmith Studio',
        description: 'Persona Simulator & Chaos Controller Webview',
        action: 'openStudio',
      },
      {
        label: '$(add) Create Feature Flag',
        description: 'Create a new flag in current project',
        action: 'createFlag',
      },
      {
        label: chaosActive
          ? '$(flame) Chaos Proxy: Active (Click to Open Studio)'
          : '$(zap) Chaos Proxy: Idle (Click to Open Studio)',
        description: chaosActive
          ? `${this.chaosConfig?.latencyMs}ms delay, ${this.chaosConfig?.errorRatePercent}% err`
          : 'Configure latency, 503 outage & overrides',
        action: 'openStudioChaos',
      },
      {
        label: '$(key) Set Master API Key',
        description: 'Securely update Flagsmith API Key in SecretStorage',
        action: 'setApiKey',
      },
    ];

    const selected = await vscode.window.showQuickPick(items, {
      placeHolder: `Flagsmith [${env}] • Quick Actions`,
    });

    if (!selected) return;

    switch (selected.action) {
      case 'refresh':
        await vscode.commands.executeCommand('flagsmithLens.refreshFlags');
        break;
      case 'switchEnv':
        await vscode.commands.executeCommand('flagsmithLens.switchEnvironment');
        break;
      case 'openStudio':
      case 'openStudioChaos':
        await vscode.commands.executeCommand('flagsmithLens.openStudio');
        break;
      case 'createFlag':
        await vscode.commands.executeCommand('flagsmithLens.createFlag');
        break;
      case 'setApiKey':
        await vscode.commands.executeCommand('flagsmithLens.setApiKey');
        break;
    }
  }

  public dispose(): void {
    if (this.chaosCheckTimer) {
      clearInterval(this.chaosCheckTimer);
      this.chaosCheckTimer = null;
    }
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}
