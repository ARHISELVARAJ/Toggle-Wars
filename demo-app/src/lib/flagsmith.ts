import { useEffect, useMemo, useSyncExternalStore } from 'react';
import flagsmith from 'flagsmith';
import {
  DEFAULT_FLAGS,
  FlagsmithStoreController,
  type ConnectionStatus,
  type DemoFlagKey,
  type FlagsmithSnapshot,
  type PersonaId,
} from './flagsmithController';

export {
  DEFAULT_FLAGS,
  FlagsmithStoreController,
  flagsmith,
  type ConnectionStatus,
  type DemoFlagKey,
  type FlagsmithSnapshot,
  type PersonaId,
};

const DEFAULT_API_URL = 'http://localhost:8090/api/v1/';
const DEFAULT_POLL_MS = 2000;

function getEnvConfig() {
  const envKey = (import.meta.env.VITE_FLAGSMITH_ENV_KEY ?? '').trim();
  const rawApiUrl = (import.meta.env.VITE_FLAGSMITH_API_URL ?? DEFAULT_API_URL).trim();
  const apiUrl = rawApiUrl.endsWith('/') ? rawApiUrl : `${rawApiUrl}/`;
  const parsedPoll = Number(import.meta.env.VITE_POLL_INTERVAL_MS ?? DEFAULT_POLL_MS);
  const pollIntervalMs = Number.isFinite(parsedPoll) && parsedPoll >= 500 ? parsedPoll : DEFAULT_POLL_MS;

  return {
    envKey,
    apiUrl,
    pollIntervalMs,
  };
}

export function useFlagsmithStore() {
  const { envKey, apiUrl, pollIntervalMs } = getEnvConfig();

  const controller = useMemo(
    () =>
      new FlagsmithStoreController({
        sdk: flagsmith,
        apiUrl,
        envKey,
        pollIntervalMs,
      }),
    [apiUrl, envKey, pollIntervalMs]
  );

  const snapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot
  );

  useEffect(() => {
    controller.start();
    return () => {
      controller.stop();
    };
  }, [controller]);

  return {
    snapshot,
    switchPersona: controller.switchPersona,
    refreshNow: controller.refreshNow,
  };
}
