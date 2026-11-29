import type { FlagSource, IFlags, IFlagsmith } from 'flagsmith/types';

export type DemoFlagKey =
  | 'new_pricing_ui'
  | 'promo_banner_text'
  | 'ai_smart_search'
  | 'legacy_checkout_v1';

export type PersonaId = 'anonymous' | 'pro';

export type ConnectionStatus =
  | 'initializing'
  | 'connected'
  | 'degraded'
  | 'config_error';

export interface FlagsmithSnapshot {
  status: ConnectionStatus;
  persona: PersonaId;
  pendingPersona: PersonaId | null;
  flags: IFlags;
  isFromServer: boolean;
  isFetching: boolean;
  source: FlagSource;
  lastSuccessAt: string | null;
  lastError: string | null;
  apiUrl: string;
  hasEnvKey: boolean;
  pollIntervalMs: number;
}

export const DEFAULT_FLAGS: IFlags<DemoFlagKey> = {
  new_pricing_ui: { enabled: false, value: null },
  promo_banner_text: { enabled: false, value: null },
  ai_smart_search: { enabled: false, value: null },
  legacy_checkout_v1: { enabled: true, value: null },
};

export interface FlagsmithControllerOptions {
  sdk: IFlagsmith;
  apiUrl: string;
  envKey: string;
  pollIntervalMs: number;
  fetchImpl?: typeof fetch;
}

function buildIdentityContext(envKey: string, persona: PersonaId) {
  if (persona === 'pro') {
    return {
      environment: { apiKey: envKey },
      identity: {
        identifier: 'demo_pro_user',
        traits: { plan: 'pro' },
      },
    };
  }
  return {
    environment: { apiKey: envKey },
    identity: null,
  };
}

export class FlagsmithStoreController {
  private readonly sdk: IFlagsmith;
  private readonly apiUrl: string;
  private readonly envKey: string;
  private readonly pollIntervalMs: number;
  private readonly fetchImpl?: typeof fetch;
  private readonly hasEnvKey: boolean;

  private snapshot: FlagsmithSnapshot;
  private listeners = new Set<() => void>();

  private queue: Promise<void> = Promise.resolve();
  private activeOperations = 0;
  private stopped = true;
  private generation = 0;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private initialized = false;
  private confirmedPersona: PersonaId = 'anonymous';
  private contextOutOfSync = false;
  private switchingPersona = false;

  constructor(options: FlagsmithControllerOptions) {
    this.sdk = options.sdk;
    this.apiUrl = options.apiUrl;
    this.envKey = options.envKey;
    this.pollIntervalMs = options.pollIntervalMs;
    this.fetchImpl = options.fetchImpl;
    this.hasEnvKey =
      options.envKey.length > 0 &&
      options.envKey !== 'your_flagsmith_environment_key_here';

    this.snapshot = {
      status: this.hasEnvKey ? 'initializing' : 'config_error',
      persona: 'anonymous',
      pendingPersona: null,
      flags: DEFAULT_FLAGS,
      isFromServer: false,
      isFetching: this.hasEnvKey,
      source: 'DEFAULT_FLAGS' as FlagSource,
      lastSuccessAt: null,
      lastError: this.hasEnvKey
        ? null
        : 'Missing VITE_FLAGSMITH_ENV_KEY. Copy .env.example to .env.local and add your Flagsmith environment key.',
      apiUrl: this.apiUrl,
      hasEnvKey: this.hasEnvKey,
      pollIntervalMs: this.pollIntervalMs,
    };
  }

  public getSnapshot = (): FlagsmithSnapshot => {
    return this.snapshot;
  };

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private updateSnapshot(updater: (prev: FlagsmithSnapshot) => FlagsmithSnapshot): void {
    this.snapshot = updater(this.snapshot);
    for (const listener of this.listeners) {
      listener();
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      this.activeOperations += 1;
      try {
        return await task();
      } finally {
        this.activeOperations -= 1;
      }
    };

    const resultPromise = this.queue.then(run, run);
    this.queue = resultPromise.then(
      () => undefined,
      () => undefined
    );
    return resultPromise;
  }

  private scheduleNextPoll(expectedGeneration: number): void {
    if (this.stopped || expectedGeneration !== this.generation || !this.hasEnvKey) {
      return;
    }
    if (this.pollTimer !== null) {
      clearTimeout(this.pollTimer);
    }
    this.pollTimer = setTimeout(() => {
      this.pollTimer = null;
      void this.runPoll(expectedGeneration);
    }, this.pollIntervalMs);
  }

  private applySuccess(
    confirmedPersona: PersonaId,
    source: FlagSource,
    isFromServer: boolean
  ): void {
    const currentFlags = this.sdk.getAllFlags();
    this.confirmedPersona = confirmedPersona;
    this.updateSnapshot((prev) => ({
      ...prev,
      persona: confirmedPersona,
      pendingPersona: null,
      flags: Object.keys(currentFlags).length > 0 ? { ...currentFlags } : prev.flags,
      isFromServer,
      isFetching: false,
      source,
      status: isFromServer ? 'connected' : prev.status === 'connected' ? 'degraded' : 'initializing',
      lastError: null,
      lastSuccessAt: isFromServer ? new Date().toISOString() : prev.lastSuccessAt,
    }));
  }

  private applyFailure(errorMessage: string, source: FlagSource): void {
    const currentFlags = this.sdk.getAllFlags();
    this.updateSnapshot((prev) => ({
      ...prev,
      persona: this.confirmedPersona,
      pendingPersona: null,
      flags: Object.keys(currentFlags).length > 0 ? { ...currentFlags } : prev.flags,
      isFromServer: false,
      isFetching: false,
      source,
      status: 'degraded',
      lastError: errorMessage,
    }));
  }

  public start(): void {
    if (!this.hasEnvKey || !this.stopped) {
      return;
    }

    this.stopped = false;
    this.generation += 1;
    const currentGen = this.generation;

    if (this.initialized) {
      this.scheduleNextPoll(currentGen);
      return;
    }

    void this.enqueue(async () => {
      if (this.stopped || currentGen !== this.generation) {
        return;
      }
      if (this.initialized) {
        this.scheduleNextPoll(currentGen);
        return;
      }

      this.initialized = true;
      this.updateSnapshot((prev) => ({ ...prev, isFetching: true }));

      try {
        await this.sdk.init({
          api: this.apiUrl,
          evaluationContext: {
            environment: { apiKey: this.envKey },
          },
          defaultFlags: DEFAULT_FLAGS,
          cacheFlags: false,
          ...(this.fetchImpl ? { fetch: this.fetchImpl } : {}),
          onChange: (_prevFlags, params, loadingState) => {
            if (this.stopped) return;
            if (loadingState.error) {
              this.applyFailure(loadingState.error.message, loadingState.source);
              return;
            }
            if (this.switchingPersona) {
              return;
            }
            this.applySuccess(this.confirmedPersona, loadingState.source, params.isFromServer);
          },
          onError: (err) => {
            if (this.stopped) return;
            if (this.switchingPersona) {
              return;
            }
            this.applyFailure(err.message || 'Flagsmith SDK network error', 'CACHE' as FlagSource);
          },
        });

        const loading = this.sdk.loadingState;
        if (loading?.error) {
          this.applyFailure(
            loading.error.message,
            loading.source ?? ('DEFAULT_FLAGS' as FlagSource)
          );
        } else if (loading?.source === ('SERVER' as FlagSource)) {
          this.applySuccess(this.confirmedPersona, 'SERVER' as FlagSource, true);
        } else {
          // Cache/defaults loaded while initial server fetch may still be settling
          const currentFlags = this.sdk.getAllFlags();
          this.updateSnapshot((prev) => ({
            ...prev,
            flags: Object.keys(currentFlags).length > 0 ? { ...currentFlags } : prev.flags,
            isFromServer: false,
            isFetching: false,
            source: loading?.source ?? ('DEFAULT_FLAGS' as FlagSource),
          }));
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'SDK initialization failed';
        this.applyFailure(message, 'DEFAULT_FLAGS' as FlagSource);
      } finally {
        this.scheduleNextPoll(currentGen);
      }
    });
  }

  public stop(): void {
    this.stopped = true;
    this.generation += 1;
    if (this.pollTimer !== null) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private async runPoll(expectedGeneration: number): Promise<void> {
    if (this.stopped || expectedGeneration !== this.generation || !this.hasEnvKey) {
      return;
    }

    if (this.activeOperations > 0) {
      this.scheduleNextPoll(expectedGeneration);
      return;
    }

    await this.enqueue(async () => {
      if (this.stopped || expectedGeneration !== this.generation) {
        return;
      }

      this.updateSnapshot((prev) => ({ ...prev, isFetching: true }));

      try {
        if (this.contextOutOfSync) {
          await this.sdk.setContext(buildIdentityContext(this.envKey, this.confirmedPersona));
        } else {
          await this.sdk.getFlags();
        }

        const loading = this.sdk.loadingState;
        if (loading?.error) {
          this.applyFailure(loading.error.message, loading.source ?? ('CACHE' as FlagSource));
        } else {
          this.contextOutOfSync = false;
          this.applySuccess(
            this.confirmedPersona,
            loading?.source ?? ('SERVER' as FlagSource),
            true
          );
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to reach Flagsmith Chaos Proxy';
        this.applyFailure(message, 'CACHE' as FlagSource);
      }
    });

    this.scheduleNextPoll(expectedGeneration);
  }

  public switchPersona = async (nextPersona: PersonaId): Promise<void> => {
    if (!this.hasEnvKey) return;

    this.updateSnapshot((prev) => ({
      ...prev,
      pendingPersona: nextPersona,
      isFetching: true,
    }));

    await this.enqueue(async () => {
      const previousPersona = this.confirmedPersona;
      this.switchingPersona = true;
      try {
        await this.sdk.setContext(buildIdentityContext(this.envKey, nextPersona));

        const loading = this.sdk.loadingState;
        if (loading?.error) {
          this.contextOutOfSync = nextPersona !== previousPersona;
          this.applyFailure(loading.error.message, loading.source ?? ('CACHE' as FlagSource));
          return;
        }

        this.contextOutOfSync = false;
        this.applySuccess(nextPersona, loading?.source ?? ('SERVER' as FlagSource), true);
      } catch (err) {
        this.contextOutOfSync = nextPersona !== previousPersona;
        const message = err instanceof Error ? err.message : 'Persona switch failed';
        this.applyFailure(message, 'CACHE' as FlagSource);
      } finally {
        this.switchingPersona = false;
      }
    });
  };

  public refreshNow = async (): Promise<void> => {
    if (!this.hasEnvKey) return;

    await this.enqueue(async () => {
      this.updateSnapshot((prev) => ({ ...prev, isFetching: true }));

      try {
        if (this.contextOutOfSync) {
          await this.sdk.setContext(buildIdentityContext(this.envKey, this.confirmedPersona));
        } else {
          await this.sdk.getFlags();
        }

        const loading = this.sdk.loadingState;
        if (loading?.error) {
          this.applyFailure(loading.error.message, loading.source ?? ('CACHE' as FlagSource));
        } else {
          this.contextOutOfSync = false;
          this.applySuccess(
            this.confirmedPersona,
            loading?.source ?? ('SERVER' as FlagSource),
            true
          );
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Manual refresh failed';
        this.applyFailure(message, 'CACHE' as FlagSource);
      }
    });
  };
}
