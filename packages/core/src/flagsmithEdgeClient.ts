import type {
  EvaluatedFlag,
  FlagValue,
  IdentityEvaluationRequest,
  IdentityEvaluationResult,
} from './types';

interface RawSdkFlag {
  feature: {
    id: number;
    name: string;
    type?: string;
  };
  enabled: boolean;
  feature_state_value: FlagValue;
}

interface RawIdentityResponse {
  identifier?: string;
  flags: RawSdkFlag[];
}

export class FlagsmithEdgeClient {
  private readonly baseUrl: string;

  constructor(apiUrl: string) {
    this.baseUrl = apiUrl.replace(/\/+$/, '');
  }

  async getEnvironmentFlags(environmentKey: string): Promise<EvaluatedFlag[]> {
    const res = await fetch(`${this.baseUrl}/api/v1/flags/`, {
      method: 'GET',
      headers: {
        'X-Environment-Key': environmentKey,
      },
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Flagsmith Edge API ${res.status} at /api/v1/flags/: ${body}`);
    }

    const raw = (await res.json()) as RawSdkFlag[];
    return raw.map((item) => ({
      featureName: item.feature.name,
      enabled: item.enabled,
      value: item.feature_state_value,
    }));
  }

  async evaluateIdentity(req: IdentityEvaluationRequest): Promise<IdentityEvaluationResult> {
    const res = await fetch(`${this.baseUrl}/api/v1/identities/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Environment-Key': req.environmentKey,
      },
      body: JSON.stringify({
        identifier: req.identifier,
        traits: req.traits ?? [],
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Flagsmith Edge API ${res.status} at /api/v1/identities/: ${body}`);
    }

    const raw = (await res.json()) as RawIdentityResponse;
    return {
      identifier: raw.identifier ?? req.identifier,
      flags: (raw.flags ?? []).map((item) => ({
        featureName: item.feature.name,
        enabled: item.enabled,
        value: item.feature_state_value,
      })),
    };
  }
}
