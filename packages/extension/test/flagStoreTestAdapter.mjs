// Adapter to test FlagStore in pure Node.js test runner without full VS Code runtime
class MockEventEmitter {
  constructor() {
    this.listeners = [];
    this.event = (l) => {
      this.listeners.push(l);
      return { dispose: () => { this.listeners = this.listeners.filter(x => x !== l); } };
    };
  }
  fire(data) { for (const l of this.listeners) l(data); }
  dispose() { this.listeners = []; }
}

const mockVscode = {
  EventEmitter: MockEventEmitter,
  workspace: {
    getConfiguration: () => ({
      get: (k) => {
        if (k === 'apiUrl') return 'http://localhost:19001';
        if (k === 'apiKey') return 'test-master-api-key';
        if (k === 'projectId') return 1;
        if (k === 'activeEnvironment') return 'Development';
        if (k === 'refreshInterval') return 0;
        return undefined;
      }
    })
  }
};

// We create FlagStore class with injected mock vscode
import {
  FlagsmithAdminClient,
} from '../../core/dist/index.js';

export class FlagStore {
  client = null;
  config;
  flagsMap = new Map();
  environments = [];
  activeEnvironment;
  connectionStatus = 'UNCONFIGURED';
  lastSyncTime = null;
  lastError = null;
  refreshTimer = null;

  _onDidUpdateFlags = new MockEventEmitter();
  onDidUpdateFlags = this._onDidUpdateFlags.event;

  _onDidChangeConnectionStatus = new MockEventEmitter();
  onDidChangeConnectionStatus = this._onDidChangeConnectionStatus.event;

  constructor(customConfig) {
    this.config = {
      apiUrl: customConfig?.apiUrl || 'http://localhost:19001',
      apiKey: customConfig?.apiKey || 'test-master-api-key',
      projectId: customConfig?.projectId ?? 1,
      activeEnvironment: customConfig?.activeEnvironment || 'Development',
      refreshIntervalMs: customConfig?.refreshIntervalMs ?? 0,
    };
    this.activeEnvironment = this.config.activeEnvironment;
    this.initClient();
  }

  initClient() {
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

  getConnectionStatus() { return this.connectionStatus; }
  getLastSyncTime() { return this.lastSyncTime; }
  getLastError() { return this.lastError; }
  getActiveEnvironment() { return this.activeEnvironment; }
  getEnvironments() { return [...this.environments]; }
  getFlag(name) { return this.flagsMap.get(name); }
  getAllFlags() { return Array.from(this.flagsMap.values()); }
  getFlagNames() { return Array.from(this.flagsMap.keys()); }
  hasFlag(name) { return this.flagsMap.has(name); }

  getEnvironmentState(flagName, envName) {
    const flag = this.flagsMap.get(flagName);
    if (!flag) return undefined;

    const targetEnv = envName ?? this.activeEnvironment;
    const state = flag.statesByEnvironment[targetEnv];
    if (!state) {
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

  hasDrift(flagName) {
    const flag = this.flagsMap.get(flagName);
    if (!flag) return false;
    const states = Object.values(flag.statesByEnvironment);
    if (states.length <= 1) return false;
    const firstState = states[0].enabled;
    return states.some((s) => s.enabled !== firstState);
  }

  async refresh(silent = false) {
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
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.lastError = message;
      if (this.flagsMap.size > 0) {
        this.setConnectionStatus('USING_CACHE');
      } else {
        this.setConnectionStatus('OFFLINE');
      }
      if (!silent) {
        this._onDidUpdateFlags.fire(this.getAllFlags());
      }
    }
  }

  async toggleFlag(flagName, envName, targetState) {
    if (!this.client) throw new Error('Flagsmith client is not configured');
    const flag = this.flagsMap.get(flagName);
    if (!flag) throw new Error(`Flag '${flagName}' not found in cache`);

    const targetEnvName = envName ?? this.activeEnvironment;
    const envObj = this.environments.find(
      (e) => e.name.toLowerCase() === targetEnvName.toLowerCase()
    );
    if (!envObj) throw new Error(`Environment '${targetEnvName}' not found`);

    const currentState = flag.statesByEnvironment[envObj.name];
    if (!currentState) throw new Error(`No state found for flag '${flagName}' in '${targetEnvName}'`);

    const nextState = targetState !== undefined ? targetState : !currentState.enabled;
    const updated = await this.client.toggleFeatureState(
      envObj.api_key,
      currentState.id,
      nextState,
      currentState.feature_state_value
    );
    flag.statesByEnvironment[envObj.name] = updated;
    this._onDidUpdateFlags.fire(this.getAllFlags());
    return true;
  }

  async createFlag(name, description = '', defaultEnabled = false) {
    if (!this.client || !this.config.projectId) throw new Error('Flagsmith client is not configured');
    const created = await this.client.createFeature(this.config.projectId, name, {
      description,
      default_enabled: defaultEnabled,
      type: 'STANDARD',
    });
    await this.refresh();
    return created;
  }

  setConnectionStatus(status) {
    if (this.connectionStatus !== status) {
      this.connectionStatus = status;
      this._onDidChangeConnectionStatus.fire(status);
    }
  }

  dispose() {
    this._onDidUpdateFlags.dispose();
    this._onDidChangeConnectionStatus.dispose();
    this.flagsMap.clear();
  }
}
