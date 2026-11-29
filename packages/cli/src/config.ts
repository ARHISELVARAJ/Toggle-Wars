import type { ProjectItem } from '@flagsmith-devex/core';

export class CliConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliConfigError';
  }
}

export interface ResolvedCliConfig {
  apiUrl: string;
  apiKey: string;
  projectId?: number;
}

export function loadCliConfig(
  env: NodeJS.ProcessEnv,
  projectIdOverride?: number
): ResolvedCliConfig {
  const rawApiUrl = (env.FLAGSMITH_API_URL ?? 'http://localhost:8000').trim();
  const apiUrl = rawApiUrl.replace(/\/+$/, '');
  if (!apiUrl) {
    throw new CliConfigError(
      'FLAGSMITH_API_URL is empty. Set it to your Flagsmith server URL (e.g. http://localhost:8000).'
    );
  }

  const apiKey = (env.FLAGSMITH_API_KEY ?? '').trim();
  if (!apiKey) {
    throw new CliConfigError(
      'Missing FLAGSMITH_API_KEY environment variable. Set FLAGSMITH_API_KEY to a valid Flagsmith Management API key or token.'
    );
  }

  if (projectIdOverride !== undefined) {
    return {
      apiUrl,
      apiKey,
      projectId: projectIdOverride,
    };
  }

  const rawProjectId = (env.FLAGSMITH_PROJECT_ID ?? '').trim();
  if (!rawProjectId) {
    return {
      apiUrl,
      apiKey,
    };
  }

  const parsedProjectId = Number(rawProjectId);
  if (!Number.isInteger(parsedProjectId) || parsedProjectId <= 0) {
    throw new CliConfigError(
      `Invalid FLAGSMITH_PROJECT_ID "${rawProjectId}". Expected a positive integer.`
    );
  }

  return {
    apiUrl,
    apiKey,
    projectId: parsedProjectId,
  };
}

export async function resolveProjectId(
  configuredProjectId: number | undefined,
  fetchProjects: () => Promise<ProjectItem[]>
): Promise<number> {
  if (configuredProjectId !== undefined) {
    return configuredProjectId;
  }

  const projects = await fetchProjects();
  if (projects.length === 0) {
    throw new CliConfigError(
      'No Flagsmith projects were found for the provided credentials. Create a project or specify --project-id.'
    );
  }

  if (projects.length === 1) {
    return projects[0].id;
  }

  const availableList = projects.map((p) => `  - ${p.id}: ${p.name}`).join('\n');
  throw new CliConfigError(
    `Multiple Flagsmith projects found and no project ID was specified.\n` +
      `Pass --project-id <id> or set FLAGSMITH_PROJECT_ID to select one of:\n${availableList}`
  );
}
