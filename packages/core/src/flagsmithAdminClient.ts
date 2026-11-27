import type {
  EnvironmentItem,
  FeatureItem,
  FeatureStateItem,
  FlagsmithClientConfig,
  FlagSummary,
  FlagValue,
  ProjectItem,
} from './types';

interface PaginatedResponse<T> {
  results: T[];
  next?: string | null;
}

export class FlagsmithAdminClient {
  private readonly baseUrl: string;
  private readonly authHeader: string;
  public readonly defaultProjectId?: number;

  constructor(config: FlagsmithClientConfig) {
    this.baseUrl = config.apiUrl.replace(/\/+$/, '');
    this.authHeader = this.formatAuthHeader(config.apiKey);
    this.defaultProjectId = config.projectId;
  }

  private formatAuthHeader(apiKey: string): string {
    const trimmed = apiKey.trim();
    if (trimmed.startsWith('Api-Key ') || trimmed.startsWith('Token ')) {
      return trimmed;
    }
    // Flagsmith user auth tokens are 40-char hex strings; Master API Keys use Api-Key
    if (/^[a-f0-9]{40}$/i.test(trimmed)) {
      return `Token ${trimmed}`;
    }
    return `Api-Key ${trimmed}`;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const res = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: this.authHeader,
        ...(init?.headers ?? {}),
      },
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Flagsmith API ${res.status} ${res.statusText} at ${path}: ${body}`);
    }

    if (res.status === 204) {
      return undefined as T;
    }
    return (await res.json()) as T;
  }

  private normalizeNextPath(nextUrl: string): string {
    if (nextUrl.startsWith('http://') || nextUrl.startsWith('https://')) {
      const parsed = new URL(nextUrl);
      return `${parsed.pathname}${parsed.search}`;
    }
    return nextUrl.startsWith('/') ? nextUrl : `/${nextUrl}`;
  }

  private async fetchAllPages<T>(initialPath: string): Promise<T[]> {
    const allResults: T[] = [];
    const visited = new Set<string>();
    let currentPath: string | null = initialPath;

    while (currentPath && !visited.has(currentPath)) {
      visited.add(currentPath);
      const data: T[] | PaginatedResponse<T> = await this.request<T[] | PaginatedResponse<T>>(currentPath);

      if (Array.isArray(data)) {
        allResults.push(...data);
        break;
      }

      if (Array.isArray(data.results)) {
        allResults.push(...data.results);
      }

      currentPath = data.next ? this.normalizeNextPath(data.next) : null;
    }

    return allResults;
  }

  async getProjects(): Promise<ProjectItem[]> {
    return this.fetchAllPages<ProjectItem>('/api/v1/projects/');
  }

  async getEnvironments(projectId: number): Promise<EnvironmentItem[]> {
    return this.fetchAllPages<EnvironmentItem>(
      `/api/v1/environments/?project=${encodeURIComponent(projectId)}`
    );
  }

  async getFeatures(projectId: number): Promise<FeatureItem[]> {
    return this.fetchAllPages<FeatureItem>(
      `/api/v1/projects/${encodeURIComponent(projectId)}/features/`
    );
  }

  async getFeatureStates(environmentApiKey: string, featureId?: number): Promise<FeatureStateItem[]> {
    const query = featureId !== undefined ? `?feature=${encodeURIComponent(featureId)}` : '';
    return this.fetchAllPages<FeatureStateItem>(
      `/api/v1/environments/${encodeURIComponent(environmentApiKey)}/featurestates/${query}`
    );
  }

  async toggleFeatureState(
    environmentApiKey: string,
    featureStateId: number,
    enabled: boolean,
    value?: FlagValue
  ): Promise<FeatureStateItem> {
    const payload: Record<string, unknown> = { enabled };
    if (value !== undefined) {
      payload.feature_state_value = value;
    }
    return this.request<FeatureStateItem>(
      `/api/v1/environments/${encodeURIComponent(environmentApiKey)}/featurestates/${encodeURIComponent(featureStateId)}/`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  }

  async createFeature(
    projectId: number,
    name: string,
    options?: {
      description?: string;
      default_enabled?: boolean;
      initial_value?: FlagValue;
      type?: 'STANDARD' | 'MULTIVARIATE';
    }
  ): Promise<FeatureItem> {
    return this.request<FeatureItem>(
      `/api/v1/projects/${encodeURIComponent(projectId)}/features/`,
      {
        method: 'POST',
        body: JSON.stringify({
          name,
          type: options?.type ?? 'STANDARD',
          description: options?.description ?? '',
          default_enabled: options?.default_enabled ?? false,
          initial_value: options?.initial_value ?? null,
        }),
      }
    );
  }

  /**
   * Fetches all features and their states across every environment in a project.
   */
  async getFlagSummaries(projectId: number): Promise<FlagSummary[]> {
    const [features, environments] = await Promise.all([
      this.getFeatures(projectId),
      this.getEnvironments(projectId),
    ]);

    const statesPerEnv = await Promise.all(
      environments.map(async (env) => ({
        env,
        states: await this.getFeatureStates(env.api_key),
      }))
    );

    return features.map((feature) => {
      const statesByEnvironment: Record<string, FeatureStateItem> = {};
      for (const { env, states } of statesPerEnv) {
        const match = states.find((s) => s.feature === feature.id);
        if (match) {
          statesByEnvironment[env.name] = match;
        }
      }
      return { feature, statesByEnvironment };
    });
  }
}
