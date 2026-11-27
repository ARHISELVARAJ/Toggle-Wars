import type { ChaosConfig } from '@flagsmith-devex/core';

// Member 1: Implement HTTP reverse proxy (:8090 -> :8000 with CORS) and Control API (:8091)
export const DEFAULT_CHAOS_CONFIG: ChaosConfig = {
  enabled: false,
  latencyMs: 0,
  errorRatePercent: 0,
  forceOutage: false,
  overrides: {},
};
