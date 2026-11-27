import * as vscode from 'vscode';
import { FlagStore, type FlagStoreConfig } from '../editor/flagStore';

export interface ExtensionConfig {
  apiUrl: string;
  projectId: number;
  activeEnvironment: string;
  environmentKey: string;
  chaosControlUrl: string;
  refreshInterval: number;
}

const SECRET_API_KEY = 'flagsmith.apiKey';
const CONFIG_SECTION = 'flagsmith';

export class ConfigManager implements vscode.Disposable {
  private static instance: ConfigManager | undefined;
  private readonly context: vscode.ExtensionContext;
  private readonly store: FlagStore;
  private readonly disposables: vscode.Disposable[] = [];

  private readonly _onDidChangeConfig = new vscode.EventEmitter<ExtensionConfig>();
  public readonly onDidChangeConfig: vscode.Event<ExtensionConfig> = this._onDidChangeConfig.event;

  constructor(context: vscode.ExtensionContext, store?: FlagStore) {
    this.context = context;
    this.store = store ?? FlagStore.getInstance();

    // Listen for workspace configuration modifications
    this.disposables.push(
      vscode.workspace.onDidChangeConfiguration(async (e) => {
        if (e.affectsConfiguration(CONFIG_SECTION)) {
          await this.syncWithStore();
          this._onDidChangeConfig.fire(this.getConfig());
        }
      })
    );
  }

  public static initialize(context: vscode.ExtensionContext, store?: FlagStore): ConfigManager {
    if (!ConfigManager.instance) {
      ConfigManager.instance = new ConfigManager(context, store);
    }
    return ConfigManager.instance;
  }

  public static getInstance(): ConfigManager {
    if (!ConfigManager.instance) {
      throw new Error('ConfigManager has not been initialized. Call ConfigManager.initialize() first.');
    }
    return ConfigManager.instance;
  }

  public static resetInstance(): void {
    if (ConfigManager.instance) {
      ConfigManager.instance.dispose();
      ConfigManager.instance = undefined;
    }
  }

  /**
   * Retrieves non-sensitive extension settings from VS Code workspace configuration.
   */
  public getConfig(): ExtensionConfig {
    const wsConfig = vscode.workspace.getConfiguration(CONFIG_SECTION);

    const apiUrl =
      wsConfig.get<string>('apiUrl') ||
      process.env.FLAGSMITH_API_URL ||
      'http://localhost:8000';

    const projectId =
      wsConfig.get<number>('projectId') ??
      (process.env.FLAGSMITH_PROJECT_ID ? parseInt(process.env.FLAGSMITH_PROJECT_ID, 10) : 1);

    const activeEnvironment =
      wsConfig.get<string>('activeEnvironment') ||
      process.env.FLAGSMITH_ENVIRONMENT ||
      'Development';

    const environmentKey =
      wsConfig.get<string>('environmentKey') ||
      process.env.FLAGSMITH_ENVIRONMENT_KEY ||
      '';

    const chaosControlUrl =
      wsConfig.get<string>('chaosControlUrl') ||
      process.env.FLAGSMITH_CHAOS_CONTROL_URL ||
      'http://localhost:8091';

    const refreshInterval =
      wsConfig.get<number>('refreshInterval') ?? 10;

    return {
      apiUrl,
      projectId,
      activeEnvironment,
      environmentKey,
      chaosControlUrl,
      refreshInterval,
    };
  }

  /**
   * Securely loads API Key from SecretStorage (with fallback to env var for headless CI).
   */
  public async getApiKey(): Promise<string> {
    const secretKey = await this.context.secrets.get(SECRET_API_KEY);
    if (secretKey && secretKey.trim().length > 0) {
      return secretKey.trim();
    }
    return (process.env.FLAGSMITH_API_KEY || '').trim();
  }

  /**
   * Securely stores API Key in SecretStorage. Never saves to settings.json.
   */
  public async setApiKey(key: string): Promise<void> {
    const trimmed = key.trim();
    if (trimmed.length === 0) {
      await this.deleteApiKey();
    } else {
      await this.context.secrets.store(SECRET_API_KEY, trimmed);
    }
    await this.syncWithStore();
    this._onDidChangeConfig.fire(this.getConfig());
  }

  /**
   * Removes API Key from SecretStorage.
   */
  public async deleteApiKey(): Promise<void> {
    await this.context.secrets.delete(SECRET_API_KEY);
    await this.syncWithStore();
    this._onDidChangeConfig.fire(this.getConfig());
  }

  /**
   * Updates a non-sensitive configuration value in VS Code configuration.
   */
  public async updateSetting<K extends keyof ExtensionConfig>(
    key: K,
    value: ExtensionConfig[K],
    target: vscode.ConfigurationTarget = vscode.ConfigurationTarget.Global
  ): Promise<void> {
    const wsConfig = vscode.workspace.getConfiguration(CONFIG_SECTION);
    await wsConfig.update(key, value, target);
  }

  /**
   * Synchronizes current config and secrets with the shared FlagStore singleton.
   */
  public async syncWithStore(): Promise<void> {
    const config = this.getConfig();
    const apiKey = await this.getApiKey();

    const storeConfig: Partial<FlagStoreConfig> = {
      apiUrl: config.apiUrl,
      apiKey,
      projectId: config.projectId,
      activeEnvironment: config.activeEnvironment,
      refreshIntervalMs: config.refreshInterval > 0 ? config.refreshInterval * 1000 : 0,
    };

    this.store.updateConfig(storeConfig);
  }

  public dispose(): void {
    this._onDidChangeConfig.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}
