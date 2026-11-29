import * as vscode from 'vscode';
import {
  type FlagSummary,
  type EnvironmentItem,
  type FeatureItem,
  type FlagValue,
} from '@flagsmith-devex/core';
import { FlagStore, type ConnectionStatus } from '../editor/flagStore';

export type TreeItemType = 'environment' | 'flag' | 'info' | 'error';

export class FlagsmithTreeItem extends vscode.TreeItem {
  constructor(
    public readonly label: string,
    public readonly collapsibleState: vscode.TreeItemCollapsibleState,
    public readonly itemType: TreeItemType,
    public readonly data?: {
      environment?: EnvironmentItem;
      flag?: FlagSummary;
      envName?: string;
      isActiveEnv?: boolean;
    }
  ) {
    super(label, collapsibleState);
    this.setupItem();
  }

  private setupItem(): void {
    if (this.itemType === 'environment') {
      const isCurrent = this.data?.isActiveEnv ?? false;
      this.contextValue = isCurrent ? 'active-environment-item' : 'environment-item';
      this.iconPath = isCurrent
        ? new vscode.ThemeIcon('check', new vscode.ThemeColor('charts.green'))
        : new vscode.ThemeIcon('server-environment');
      this.tooltip = `Environment: ${this.label}${isCurrent ? ' (Active)' : ''}`;
    } else if (this.itemType === 'flag') {
      this.contextValue = 'flag-item';
      const flag = this.data?.flag;
      const envName = this.data?.envName;
      if (flag && envName) {
        const state = flag.statesByEnvironment[envName];
        const isEnabled = state ? state.enabled : flag.feature.default_enabled;
        const val = state ? state.feature_state_value : (flag.feature.initial_value ?? null);

        this.iconPath = isEnabled
          ? new vscode.ThemeIcon('circle-filled', new vscode.ThemeColor('testing.iconPassed'))
          : new vscode.ThemeIcon('circle-outline', new vscode.ThemeColor('testing.iconFailed'));

        const descParts: string[] = [isEnabled ? 'ON' : 'OFF'];
        if (val !== null && val !== undefined && val !== '') {
          descParts.push(`val: ${JSON.stringify(val)}`);
        }
        if (this.hasEnvironmentDrift(flag)) {
          descParts.push('⚡ Drift');
        }
        this.description = descParts.join(' • ');

        this.tooltip = new vscode.MarkdownString(
          `### \`${flag.feature.name}\`\n\n` +
          `- **Environment:** \`${envName}\`\n` +
          `- **State:** \`${isEnabled ? 'ENABLED (ON)' : 'DISABLED (OFF)'}\`\n` +
          `- **Type:** \`${flag.feature.type}\`\n` +
          (val !== null && val !== undefined ? `- **Value:** \`${JSON.stringify(val)}\`\n` : '') +
          (flag.feature.description ? `\n*${flag.feature.description}*\n` : '')
        );

        this.command = {
          command: 'flagsmithLens.showFlagDetails',
          title: 'Show Flag Details',
          arguments: [flag.feature.name],
        };
      }
    } else if (this.itemType === 'info') {
      this.contextValue = 'info-item';
      this.iconPath = new vscode.ThemeIcon('info');
    } else if (this.itemType === 'error') {
      this.contextValue = 'error-item';
      this.iconPath = new vscode.ThemeIcon('warning', new vscode.ThemeColor('problemsWarningIcon.foreground'));
    }
  }

  private hasEnvironmentDrift(flag: FlagSummary): boolean {
    const states = Object.values(flag.statesByEnvironment);
    if (states.length <= 1) return false;
    const first = states[0].enabled;
    return states.some((s) => s.enabled !== first);
  }
}

export class FlagsmithTreeProvider
  implements vscode.TreeDataProvider<FlagsmithTreeItem>, vscode.Disposable
{
  private readonly store: FlagStore;
  private readonly disposables: vscode.Disposable[] = [];

  private readonly _onDidChangeTreeData = new vscode.EventEmitter<
    FlagsmithTreeItem | undefined | null | void
  >();
  public readonly onDidChangeTreeData: vscode.Event<
    FlagsmithTreeItem | undefined | null | void
  > = this._onDidChangeTreeData.event;

  constructor(store?: FlagStore) {
    this.store = store ?? FlagStore.getInstance();

    // Re-render tree when flags change or connection status changes
    this.disposables.push(
      this.store.onDidUpdateFlags(() => this._onDidChangeTreeData.fire()),
      this.store.onDidChangeConnectionStatus(() => this._onDidChangeTreeData.fire())
    );
  }

  public refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  public getTreeItem(element: FlagsmithTreeItem): vscode.TreeItem {
    return element;
  }

  public async getChildren(element?: FlagsmithTreeItem): Promise<FlagsmithTreeItem[]> {
    const status: ConnectionStatus = this.store.getConnectionStatus();

    // Root level: return environments
    if (!element) {
      if (status === 'UNCONFIGURED') {
        return [
          new FlagsmithTreeItem(
            'Flagsmith: API Key not set',
            vscode.TreeItemCollapsibleState.None,
            'info'
          ),
          new FlagsmithTreeItem(
            'Run "Flagsmith: Set Master API Key"',
            vscode.TreeItemCollapsibleState.None,
            'error'
          ),
        ];
      }

      const environments = this.store.getEnvironments();
      const flags = this.store.getAllFlags();
      const activeEnv = this.store.getActiveEnvironment();

      if (environments.length === 0) {
        if (flags.length > 0) {
          // If no environment objects loaded yet, render flags under activeEnv
          return flags.map(
            (flag) =>
              new FlagsmithTreeItem(
                flag.feature.name,
                vscode.TreeItemCollapsibleState.None,
                'flag',
                { flag, envName: activeEnv, isActiveEnv: true }
              )
          );
        }

        const lastError = this.store.getLastError();
        return [
          new FlagsmithTreeItem(
            lastError ? `Connection Issue: ${lastError}` : 'No environments or flags found.',
            vscode.TreeItemCollapsibleState.None,
            lastError ? 'error' : 'info'
          ),
        ];
      }

      // Return environment nodes, sorted so activeEnvironment is first
      return environments
        .slice()
        .sort((a, b) => {
          if (a.name.toLowerCase() === activeEnv.toLowerCase()) return -1;
          if (b.name.toLowerCase() === activeEnv.toLowerCase()) return 1;
          return a.name.localeCompare(b.name);
        })
        .map((env) => {
          const isActive = env.name.toLowerCase() === activeEnv.toLowerCase();
          const label = isActive ? `${env.name} (Active)` : env.name;
          const collapsible = isActive
            ? vscode.TreeItemCollapsibleState.Expanded
            : vscode.TreeItemCollapsibleState.Collapsed;

          return new FlagsmithTreeItem(label, collapsible, 'environment', {
            environment: env,
            envName: env.name,
            isActiveEnv: isActive,
          });
        });
    }

    // Children of an Environment: return flags in that environment
    if (element.itemType === 'environment' && element.data?.envName) {
      const envName = element.data.envName;
      const flags = this.store.getAllFlags();

      if (flags.length === 0) {
        return [
          new FlagsmithTreeItem(
            'No feature flags created yet in this project.',
            vscode.TreeItemCollapsibleState.None,
            'info'
          ),
        ];
      }

      return flags.map(
        (flag) =>
          new FlagsmithTreeItem(
            flag.feature.name,
            vscode.TreeItemCollapsibleState.None,
            'flag',
            {
              flag,
              envName,
              isActiveEnv: element.data?.isActiveEnv,
            }
          )
      );
    }

    return [];
  }

  public dispose(): void {
    this._onDidChangeTreeData.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}
