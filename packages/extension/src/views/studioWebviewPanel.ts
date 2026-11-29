import * as vscode from 'vscode';
import * as crypto from 'node:crypto';
import {
  FlagsmithEdgeClient,
  ChaosClient,
  type ChaosConfig,
  type TraitValue,
} from '@flagsmith-devex/core';
import { FlagStore } from '../editor/flagStore';
import { ConfigManager } from '../config/configManager';
import { getWebviewContent } from './webviewHtml';

export class StudioWebviewPanel {
  public static currentPanel: StudioWebviewPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private readonly extensionUri: vscode.Uri;
  private readonly store: FlagStore;
  private readonly configManager: ConfigManager;
  private chaosClient: ChaosClient;
  private edgeClient: FlagsmithEdgeClient;
  private unsubscribeChaosLogs: (() => void) | null = null;
  private disposables: vscode.Disposable[] = [];

  private constructor(
    panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
    initialTab: 'persona' | 'chaos' = 'persona'
  ) {
    this.panel = panel;
    this.extensionUri = extensionUri;
    this.store = FlagStore.getInstance();
    this.configManager = ConfigManager.getInstance();

    const config = this.configManager.getConfig();
    this.chaosClient = new ChaosClient(config.chaosControlUrl);
    this.edgeClient = new FlagsmithEdgeClient(config.apiUrl);

    this.panel.iconPath = new vscode.ThemeIcon('symbol-flags');

    // Set HTML content
    const nonce = this.getNonce();
    this.panel.webview.html = getWebviewContent(
      this.panel.webview,
      this.extensionUri,
      nonce,
      initialTab
    );

    // Message handler
    this.panel.webview.onDidReceiveMessage(
      (message) => this.handleWebviewMessage(message),
      null,
      this.disposables
    );

    // Clean up on close
    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);

    // Initial data hydration
    this.sendInitialData();

    // Start live SSE chaos log stream
    this.startChaosLogStream();
  }

  public static render(
    extensionUri: vscode.Uri,
    initialTab: 'persona' | 'chaos' = 'persona'
  ): StudioWebviewPanel {
    if (StudioWebviewPanel.currentPanel) {
      StudioWebviewPanel.currentPanel.panel.reveal(vscode.ViewColumn.One);
      if (initialTab) {
        StudioWebviewPanel.currentPanel.panel.webview.postMessage({
          command: 'switchTab',
          tab: initialTab,
        });
      }
      return StudioWebviewPanel.currentPanel;
    }

    const panel = vscode.window.createWebviewPanel(
      'flagsmithStudio',
      'Flagsmith Studio',
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [extensionUri],
      }
    );

    StudioWebviewPanel.currentPanel = new StudioWebviewPanel(
      panel,
      extensionUri,
      initialTab
    );
    return StudioWebviewPanel.currentPanel;
  }

  private async sendInitialData(): Promise<void> {
    const environments = this.store.getEnvironments();
    const activeEnv = this.store.getActiveEnvironment();

    let chaosConfig: ChaosConfig | null = null;
    try {
      chaosConfig = await this.chaosClient.getConfig();
    } catch {
      // Chaos relay might not be active, will degrade gracefully
    }

    this.panel.webview.postMessage({
      command: 'initData',
      environments,
      activeEnv,
      chaosConfig,
    });
  }

  private startChaosLogStream(): void {
    if (this.unsubscribeChaosLogs) {
      this.unsubscribeChaosLogs();
      this.unsubscribeChaosLogs = null;
    }

    try {
      this.unsubscribeChaosLogs = this.chaosClient.subscribeLogs(
        (logEntry) => {
          this.panel.webview.postMessage({
            command: 'chaosLogEntry',
            log: logEntry,
          });
        },
        () => {
          // Stream error or disconnected; will retry on reload
        }
      );
    } catch {
      // Ignore initial subscription failures if chaos relay is offline
    }
  }

  private async handleWebviewMessage(message: {
    command: string;
    environmentName?: string;
    identifier?: string;
    traits?: TraitValue[];
    patch?: Partial<ChaosConfig>;
    tab?: string;
  }): Promise<void> {
    switch (message.command) {
      case 'evaluatePersona':
        await this.handleEvaluatePersona(
          message.environmentName,
          message.identifier,
          message.traits
        );
        break;

      case 'updateChaosConfig':
        if (message.patch) {
          await this.handleUpdateChaosConfig(message.patch);
        }
        break;

      case 'resetChaosConfig':
        await this.handleResetChaosConfig();
        break;

      case 'refreshChaosLogs':
        this.startChaosLogStream();
        break;
    }
  }

  private async handleEvaluatePersona(
    environmentName?: string,
    identifier?: string,
    traits?: TraitValue[]
  ): Promise<void> {
    if (!identifier) {
      this.panel.webview.postMessage({
        command: 'personaError',
        message: 'Identifier is required for identity evaluation.',
      });
      return;
    }

    // Resolve environment API key
    const envs = this.store.getEnvironments();
    const targetEnv = environmentName ?? this.store.getActiveEnvironment();
    const envObj = envs.find(
      (e) => e.name.toLowerCase() === targetEnv.toLowerCase()
    );

    const envKey =
      envObj?.api_key || this.configManager.getConfig().environmentKey;

    if (!envKey) {
      this.panel.webview.postMessage({
        command: 'personaError',
        message: `No SDK Environment Key found for '${targetEnv}'. Please check environment configuration.`,
      });
      return;
    }

    try {
      const result = await this.edgeClient.evaluateIdentity({
        environmentKey: envKey,
        identifier,
        traits: traits ?? [],
      });

      this.panel.webview.postMessage({
        command: 'personaResult',
        identifier: result.identifier,
        flags: result.flags,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.panel.webview.postMessage({
        command: 'personaError',
        message: `Flagsmith Edge API evaluation error: ${msg}`,
      });
    }
  }

  private async handleUpdateChaosConfig(
    patch: Partial<ChaosConfig>
  ): Promise<void> {
    try {
      const updated = await this.chaosClient.updateConfig(patch);
      this.panel.webview.postMessage({
        command: 'chaosConfigUpdated',
        config: updated,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.panel.webview.postMessage({
        command: 'chaosError',
        message: `Failed to communicate with Chaos Control API (:8091): ${msg}`,
      });
    }
  }

  private async handleResetChaosConfig(): Promise<void> {
    try {
      const reset = await this.chaosClient.resetConfig();
      this.panel.webview.postMessage({
        command: 'chaosConfigUpdated',
        config: reset,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.panel.webview.postMessage({
        command: 'chaosError',
        message: `Failed to reset chaos configuration: ${msg}`,
      });
    }
  }

  private getNonce(): string {
    return crypto.randomBytes(16).toString('base64');
  }

  public dispose(): void {
    StudioWebviewPanel.currentPanel = undefined;

    if (this.unsubscribeChaosLogs) {
      this.unsubscribeChaosLogs();
      this.unsubscribeChaosLogs = null;
    }

    this.panel.dispose();

    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables = [];
  }
}
