// ============================================================================
// SHARED CONTRACTS FOR FLAGSMITH DEVEX SUITE
// Locked in Phase 0 so all 4 teammates can build independently in parallel.
// ============================================================================

export type FlagValue = string | number | boolean | null;

// --- Flagsmith Admin / Management Models ---

export interface FlagsmithClientConfig {
  /** Base URL of Flagsmith server, e.g. "http://localhost:8000" */
  apiUrl: string;
  /** Organisation / User Master API key for Management API */
  apiKey: string;
  /** Default project ID */
  projectId?: number;
}

export interface ProjectItem {
  id: number;
  name: string;
  organisation: number;
}

export interface EnvironmentItem {
  id: number;
  name: string;
  api_key: string;
  project: number;
}

export interface FeatureItem {
  id: number;
  name: string;
  type: 'STANDARD' | 'MULTIVARIATE';
  description?: string | null;
  initial_value?: FlagValue;
  default_enabled: boolean;
  is_archived?: boolean;
  created_date?: string;
  tags?: number[];
}

export interface FeatureStateItem {
  id: number;
  feature: number;
  feature_name?: string;
  enabled: boolean;
  feature_state_value: FlagValue;
  environment: number;
}

/** Unified view of a flag across environments (used by VS Code UI & CLI) */
export interface FlagSummary {
  feature: FeatureItem;
  /** Map of environment name (e.g. "Development", "Production") -> FeatureStateItem */
  statesByEnvironment: Record<string, FeatureStateItem>;
}

// --- Flagsmith Edge / Identity Evaluation Models ---

export interface TraitValue {
  trait_key: string;
  trait_value: string | number | boolean;
}

export interface IdentityEvaluationRequest {
  environmentKey: string;
  identifier: string;
  traits?: TraitValue[];
}

export interface EvaluatedFlag {
  featureName: string;
  enabled: boolean;
  value: FlagValue;
}

export interface IdentityEvaluationResult {
  identifier: string;
  flags: EvaluatedFlag[];
}

// --- AST Code Scanner Models (used by VS Code Editor & FlagGuard CLI) ---

export interface TextRange {
  startLine: number; // 0-indexed
  startCol: number;  // 0-indexed
  endLine: number;   // 0-indexed
  endCol: number;    // 0-indexed
}

export interface IfStatementRange {
  /** Full `if (flagsmith.hasFeature(...)) { ... } else { ... }` range */
  fullRange: TextRange;
  /** Range of the `then` block body (inner statements without outer braces) */
  thenBodyRange: TextRange;
  /** Range of the `else` block body if present */
  elseBodyRange?: TextRange;
}

export interface ScannedFlagCall {
  filePath: string;
  flagKey: string;
  methodName: 'hasFeature' | 'getValue' | 'useFlags' | 'other';
  /** Range of the flag string literal itself (for Diagnostics & Hover) */
  keyRange: TextRange;
  /** Range of the full call expression */
  callRange: TextRange;
  /** Present when the call is directly inside an `if (...)` condition (for Stale Cleaner) */
  ifStatement?: IfStatementRange;
}

// --- FlagGuard CLI Audit Models ---

export type AuditSeverity = 'error' | 'warning' | 'info';

export interface AuditIssue {
  severity: AuditSeverity;
  type: 'UNDEFINED_FLAG' | 'UNUSED_FLAG' | 'STALE_FLAG';
  flagKey: string;
  filePath?: string;
  line?: number;
  message: string;
}

export interface AuditReport {
  scannedFilesCount: number;
  totalCallsFound: number;
  issues: AuditIssue[];
  passed: boolean;
}

// --- Chaos & Resilience Proxy Models (localhost:8090 & localhost:8091) ---

export interface LocalFlagOverride {
  enabled?: boolean;
  value?: FlagValue;
}

export interface ChaosConfig {
  /** Whether chaos rules are active */
  enabled: boolean;
  /** Artificial delay in milliseconds added to every proxied request */
  latencyMs: number;
  /** Percentage (0-100) of requests to fail with HTTP 500/503 */
  errorRatePercent: number;
  /** Force complete outage (100% HTTP 503) */
  forceOutage: boolean;
  /** In-flight overrides by flag key without mutating Flagsmith DB */
  overrides: Record<string, LocalFlagOverride>;
}

export interface ChaosLogEntry {
  id: string;
  timestamp: string;
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  chaosApplied: 'NONE' | 'LATENCY' | 'ERROR_INJECTED' | 'OUTAGE' | 'OVERRIDE';
}
