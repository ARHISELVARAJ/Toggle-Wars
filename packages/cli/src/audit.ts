import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  AstFlagScanner,
  FlagsmithAdminClient,
  type AuditIssue,
  type AuditReport,
  type FeatureItem,
  type ProjectItem,
  type ScannedFlagCall,
} from '@flagsmith-devex/core';
import { CliConfigError, loadCliConfig, resolveProjectId } from './config';

export interface AuditInput {
  targetDir: string;
  filesScanned: number;
  calls: ScannedFlagCall[];
  features: FeatureItem[];
}

function formatLocation(targetDir: string, call: ScannedFlagCall): string {
  const relPath = path.relative(targetDir, call.filePath) || call.filePath;
  return `${relPath}:${call.keyRange.startLine + 1}`;
}

export function buildAuditReport(input: AuditInput): AuditReport {
  const { targetDir, filesScanned, calls, features } = input;
  const featureByName = new Map<string, FeatureItem>();
  for (const feature of features) {
    featureByName.set(feature.name, feature);
  }

  const callsByFlagKey = new Map<string, ScannedFlagCall[]>();
  for (const call of calls) {
    const list = callsByFlagKey.get(call.flagKey);
    if (list) {
      list.push(call);
    } else {
      callsByFlagKey.set(call.flagKey, [call]);
    }
  }

  const issues: AuditIssue[] = [];

  // A. Undefined flags (referenced in code, absent in Flagsmith)
  for (const [flagKey, flagCalls] of callsByFlagKey.entries()) {
    if (!featureByName.has(flagKey)) {
      const first = flagCalls[0];
      const relPath = path.relative(targetDir, first.filePath) || first.filePath;
      const line = first.keyRange.startLine + 1;
      const locations = flagCalls.map((c) => formatLocation(targetDir, c)).join(', ');

      issues.push({
        severity: 'error',
        type: 'UNDEFINED_FLAG',
        flagKey,
        filePath: relPath,
        line,
        message:
          flagCalls.length === 1
            ? `Flag "${flagKey}" is referenced at ${relPath}:${line} but does not exist in Flagsmith.`
            : `Flag "${flagKey}" is referenced ${flagCalls.length} times (${locations}) but does not exist in Flagsmith.`,
      });
    }
  }

  // B. Unused flags (in Flagsmith, no matching reference in scanned source files)
  for (const feature of features) {
    if (!callsByFlagKey.has(feature.name)) {
      issues.push({
        severity: 'warning',
        type: 'UNUSED_FLAG',
        flagKey: feature.name,
        message: `Flag "${feature.name}" exists in Flagsmith (id=${feature.id}) but has no references in scanned source files.`,
      });
    }
  }

  // C. Stale flags (marked is_archived: true in Flagsmith and still referenced in code)
  for (const [flagKey, flagCalls] of callsByFlagKey.entries()) {
    const feature = featureByName.get(flagKey);
    if (feature && feature.is_archived === true) {
      const first = flagCalls[0];
      const relPath = path.relative(targetDir, first.filePath) || first.filePath;
      const line = first.keyRange.startLine + 1;
      const locations = flagCalls.map((c) => formatLocation(targetDir, c)).join(', ');

      issues.push({
        severity: 'warning',
        type: 'STALE_FLAG',
        flagKey,
        filePath: relPath,
        line,
        message:
          flagCalls.length === 1
            ? `Flag "${flagKey}" is archived in Flagsmith (is_archived=true) but still referenced at ${relPath}:${line}.`
            : `Flag "${flagKey}" is archived in Flagsmith (is_archived=true) but still referenced ${flagCalls.length} times (${locations}).`,
      });
    }
  }

  const hasErrors = issues.some((issue) => issue.severity === 'error');

  return {
    scannedFilesCount: filesScanned,
    totalCallsFound: calls.length,
    issues,
    passed: !hasErrors,
  };
}

export interface AdminApiLike {
  getProjects(): Promise<ProjectItem[]>;
  getFeatures(projectId?: number): Promise<FeatureItem[]>;
}

export async function executeAudit(options: {
  dir: string;
  projectIdOverride?: number;
  env: NodeJS.ProcessEnv;
  createClient?: (config: { apiUrl: string; apiKey: string; projectId?: number }) => AdminApiLike;
}): Promise<AuditReport> {
  if (!fs.existsSync(options.dir)) {
    throw new CliConfigError(`Target directory does not exist: "${options.dir}".`);
  }
  const stat = fs.statSync(options.dir);
  if (!stat.isDirectory()) {
    throw new CliConfigError(`Target path is not a directory: "${options.dir}".`);
  }

  const config = loadCliConfig(options.env, options.projectIdOverride);
  const client = options.createClient
    ? options.createClient(config)
    : new FlagsmithAdminClient(config);

  const projectId = await resolveProjectId(config.projectId, () => client.getProjects());
  const features = await client.getFeatures(projectId);

  const scanner = new AstFlagScanner();
  const scanResult = scanner.scanDirectory(options.dir);

  return buildAuditReport({
    targetDir: options.dir,
    filesScanned: scanResult.filesScanned,
    calls: scanResult.calls,
    features,
  });
}
