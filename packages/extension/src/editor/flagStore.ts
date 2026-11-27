import * as vscode from 'vscode';
import {
  FlagsmithAdminClient,
  type FlagSummary,
  type FeatureItem,
  type EnvironmentItem,
  type FeatureStateItem,
  type FlagValue,
} from '@flagsmith-devex/core';

export type ConnectionStatus = 'ONLINE' | 'OFFLINE' | 'USING_CACHE' | 'UNCONFIGURED';

export interface FlagStoreConfig {
  apiUrl: string;
  apiKey: string;
  projectId?: number;
  activeEnvironment?: string;
  refreshIntervalMs?: number;
}

export class FlagStore implements vscode.Disposable {
  private static instance: FlagStore | undefined;

  private client: FlagsmithAdminClient | null = null;
  private config: FlagStoreConfig;
  private flagsMap: Map<string, FlagSummary> = new Map();
  private environments: EnvironmentItem[] = [];
  private activeEnvironment: string;
  private connectionStatus: ConnectionStatus = 'UNCONFIGURED';
  private lastSyncTime: Date | null = null;
  private lastError: string | null = null;
  private refreshTimer: NodeJS.Timeout | null = null;

  private readonly _onDidUpdateFlags = new vscode.EventEmitter<FlagSummary[]>();
  public readonly onDidUpdateFlags: vscode.Event<FlagSummary[]> = this._onDidUpdateFlags.event;

  private readonly _onDidChangeConnectionStatus = new vscode.EventEmitter<ConnectionStatus>();
  public readonly onDidChangeConnectionStatus: vscode.Event<ConnectionStatus> = this._onDidChangeConnectionStatus.event;

  constructor(customConfig?: Partial<FlagStoreConfig>) {
    this.config = this.resolveConfig(customConfig);
    this.activeEnvironment = this.config.activeEnvironment ?? 'Development';
    this.initClient();
  }

  public static getInstance(customConfig?: Partial<FlagStoreConfig>): FlagStore {
    if (!FlagStore.instance) {
      FlagStore.instance = new FlagStore(customConfig);
    } else if (customConfig) {
      FlagStore.instance.updateConfig(customConfig);
    }
    return FlagStore.instance;
  }

  public static resetInstance(): void {
    if (FlagStore.instance) {
      FlagStore.instance.dispose();
      FlagStore.instance = undefined;
    }
  }

  private resolveConfig(overrides?: Partial<FlagStoreConfig>): FlagStoreConfig {
    const vsConfig = vscode.workspace.getConfiguration('flagsmith');
    const apiUrl =
      overrides?.apiUrl ||
      vsConfig.get<string>('apiUrl') ||
      process.env.FLAGSMITH_API_URL ||
      'http://localhost:8000';

    const apiKey =
      overrides?.apiKey ||
      vsConfig.get<string>('apiKey') ||
      process.env.FLAGSMITH_API_KEY ||
      '';

    const projectId =
      overrides?.projectId ??
      vsConfig.get<number>('projectId') ??
      (process.env.FLAGSMITH_PROJECT_ID ? parseInt(process.env.FLAGSMITH_PROJECT_ID, 10) : 1);

    const activeEnvironment =
      overrides?.activeEnvironment ||
      vsConfig.get<string>('activeEnvironment') ||
      process.env.FLAGSMITH_ENVIRONMENT ||
      'Development';

    const refreshIntervalMs =
      overrides?.refreshIntervalMs ??
      vsConfig.get<number>('refreshInterval') ??
      10000;

    return {
      apiUrl,
      apiKey,
      projectId,
      activeEnvironment,
      refreshIntervalMs,
    };
  }

  private initClient(): void {
    if (!this.config.apiUrl || !this.config.apiKey) {
      this.client = null;
      this.setConnectionStatus('UNCONFIGURED');
      return;
    }

    this.client = new FlagsmithAdminClient({
      apiUrl: this.config.apiUrl,
      apiKey: this.config.apiKey,
      projectId: this.config.projectId,
    });
  }

  public updateConfig(newConfig: Partial<FlagStoreConfig>): void {
    this.config = { ...this.config, ...newConfig };
    if (newConfig.activeEnvironment) {
      this.activeEnvironment = newConfig.activeEnvironment;
    }
    this.initClient();
    this.refresh();
  }

  public getConnectionStatus(): ConnectionStatus {
    return this.connectionStatus;
  }

  public getLastSyncTime(): Date | null {
    return this.lastSyncTime;
  }

  public getLastError(): string | null {
    return this.lastError;
  }

  public getActiveEnvironment(): string {
    return this.activeEnvironment;
  }

  public setActiveEnvironment(env: string): void {
    if (this.activeEnvironment !== env) {
      this.activeEnvironment = env;
      this._onDidUpdateFlags.fire(this.getAllFlags());
    }
  }

  public getEnvironments(): EnvironmentItem[] {
    return [...this.environments];
  }

  public getFlag(name: string): FlagSummary | undefined {
    return this.flagsMap.get(name);
  }

  public getAllFlags(): FlagSummary[] {
    return Array.from(this.flagsMap.values());
  }

  public getFlagNames(): string[] {
    return Array.from(this.flagsMap.keys());
  }

  public hasFlag(name: string): boolean {
    return this.flagsMap.has(name);
  }

  /**
   * Retrieves state of a flag in a specific environment (defaults to activeEnvironment).
   */
  public getEnvironmentState(
    flagName: string,
    envName?: string
  ): { enabled: boolean; value: FlagValue; stateItem?: FeatureStateItem } | undefined {
    const flag = this.flagsMap.get(flagName);
    if (!flag) return undefined;

    const targetEnv = envName ?? this.activeEnvironment;
    const state = flag.statesByEnvironment[targetEnv];
    if (!state) {
      // Fallback: check case-insensitive environment match or default_enabled
      const matchKey = Object.keys(flag.statesByEnvironment).find(
        (k) => k.toLowerCase() === targetEnv.toLowerCase()
      );
      if (matchKey && flag.statesByEnvironment[matchKey]) {
        const matched = flag.statesByEnvironment[matchKey];
        return {
          enabled: matched.enabled,
          value: matched.feature_state_value,
          stateItem: matched,
        };
      }
      return {
        enabled: flag.feature.default_enabled,
        value: flag.feature.initial_value ?? null,
      };
    }

    return {
      enabled: state.enabled,
      value: state.feature_state_value,
      stateItem: state,
    };
  }

  /**
   * Checks if flag states differ across environments (e.g., Development vs Production).
   */
  public hasDrift(flagName: string): boolean {
    const flag = this.flagsMap.get(flagName);
    if (!flag) return false;

    const states = Object.values(flag.statesByEnvironment);
    if (states.length <= 1) return false;

    const firstState = states[0].enabled;
    return states.some((s) => s.enabled !== firstState);
  }

  /**
   * Refreshes flag data from Flagsmith Admin API.
   * Handles offline and chaos failure gracefully without throwing unhandled exceptions.
   */
  public async refresh(silent = false): Promise<void> {
    if (!this.client || !this.config.projectId) {
      this.setConnectionStatus('UNCONFIGURED');
      return;
    }

    try {
      const [environments, summaries] = await Promise.all([
        this.client.getEnvironments(this.config.projectId),
        this.client.getFlagSummaries(this.config.projectId),
      ]);

      this.environments = environments;
      this.flagsMap.clear();
      for (const summary of summaries) {
        this.flagsMap.set(summary.feature.name, summary);
      }

      this.lastSyncTime = new Date();
      this.lastError = null;
      this.setConnectionStatus('ONLINE');
      this._onDidUpdateFlags.fire(summaries);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastError = message;

      if (this.flagsMap.size > 0) {
        // We have cached data! Maintain cache and set status to USING_CACHE
        this.setConnectionStatus('USING_CACHE');
      } else {
        this.setConnectionStatus('OFFLINE');
      }

      if (!silent) {
        // Fire with existing cached flags so UI can still render with offline badge
        this._onDidUpdateFlags.fire(this.getAllFlags());
      }
    }
  }

  /**
   * Toggles a flag in the specified environment (defaults to activeEnvironment).
   */
  public async toggleFlag(
    flagName: string,
    envName?: string,
    targetState?: boolean
  ): Promise<boolean> {
    if (!this.client) {
      throw new Error('Flagsmith client is not configured');
    }

    const flag = this.flagsMap.get(flagName);
    if (!flag) {
      throw new Error(`Flag '${flagName}' not found in cache`);
    }

    const targetEnvName = envName ?? this.activeEnvironment;
    const envObj = this.environments.find(
      (e) => e.name.toLowerCase() === targetEnvName.toLowerCase()
    );

    if (!envObj) {
      throw new Error(`Environment '${targetEnvName}' not found`);
    }

    const currentState = flag.statesByEnvironment[envObj.name];
    if (!currentState) {
      throw new Error(`No state found for flag '${flagName}' in '${targetEnvName}'`);
    }

    const nextState = targetState !== undefined ? targetState : !currentState.enabled;

    try {
      const updated = await this.client.toggleFeatureState(
        envObj.api_key,
        currentState.id,
        nextState,
        currentState.feature_state_value
      );

      // Update local cache immediately
      flag.statesByEnvironment[envObj.name] = updated;
      this._onDidUpdateFlags.fire(this.getAllFlags());
      return true;
    } catch (err) {
      await this.refresh(true); // Attempt re-sync on failure
      throw err;
    }
  }

  /**
   * Creates a new flag directly in Flagsmith and refreshes cache.
   */
  public async createFlag(
    name: string,
    description = '',
    defaultEnabled = false
  ): Promise<FeatureItem | null> {
    if (!this.client || !this.config.projectId) {
      throw new Error('Flagsmith client is not configured');
    }

    const created = await this.client.createFeature(this.config.projectId, name, {
      description,
      default_enabled: defaultEnabled,
      type: 'STANDARD',
    });

    await this.refresh();
    return created;
  }

  public startAutoRefresh(): void {
    this.stopAutoRefresh();
    const interval = this.config.refreshIntervalMs ?? 10000;
    if (interval > 0) {
      this.refreshTimer = setInterval(() => {
        this.refresh(true).catch(() => {});
      }, interval);
    }
  }

  public stopAutoRefresh(): void {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  private setConnectionStatus(status: ConnectionStatus): void {
    if (this.connectionStatus !== status) {
      this.connectionStatus = status;
      this._onDidChangeConnectionStatus.fire(status);
    }
  }

  public dispose(): void {
    this.stopAutoRefresh();
    this._onDidUpdateFlags.dispose();
    this._onDidChangeConnectionStatus.dispose();
    this.flagsMap.clear();
  }
}
