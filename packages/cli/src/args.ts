import * as path from 'node:path';

export type OutputFormat = 'text' | 'json' | 'markdown';

export interface AuditCommandOptions {
  command: 'audit';
  dir: string;
  format: OutputFormat;
  projectId?: number;
}

export interface HelpCommandOptions {
  command: 'help';
}

export interface VersionCommandOptions {
  command: 'version';
}

export type ParsedCliCommand =
  | AuditCommandOptions
  | HelpCommandOptions
  | VersionCommandOptions;

export class CliUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliUsageError';
  }
}

export function getHelpText(): string {
  return [
    'FlagGuard CLI — Flagsmith Code Drift & Stale Flag Auditor',
    '',
    'Usage:',
    '  flagguard audit [options]',
    '  flagguard --help',
    '  flagguard --version',
    '',
    'Options for audit:',
    '  -d, --dir <path>         Directory to scan (default: current working directory)',
    '  -f, --format <format>    Output format: text | json | markdown (default: text)',
    '  -p, --project-id <id>    Flagsmith project ID (overrides FLAGSMITH_PROJECT_ID)',
    '  -h, --help               Show this help message',
    '  -v, --version            Show CLI version',
    '',
    'Environment Variables:',
    '  FLAGSMITH_API_URL        Flagsmith base URL (default: http://localhost:8000)',
    '  FLAGSMITH_API_KEY        Flagsmith Management API key or token (required)',
    '  FLAGSMITH_PROJECT_ID     Default Flagsmith project ID (optional if only 1 project exists)',
    '',
    'Exit Codes:',
    '  0  Audit passed (no undefined flags)',
    '  1  Audit failed (undefined flags found in code)',
    '  2  Configuration, argument, or API error',
  ].join('\n');
}

function readNextValue(argv: string[], index: number, flag: string): string {
  const next = argv[index + 1];
  if (next === undefined || next.startsWith('-')) {
    throw new CliUsageError(`Missing value for option "${flag}".`);
  }
  return next;
}

export function parseCliArgs(argv: string[], cwd: string = process.cwd()): ParsedCliCommand {
  if (argv.length === 0) {
    return { command: 'help' };
  }

  let command: string | undefined;
  let dir = cwd;
  let format: OutputFormat = 'text';
  let projectId: number | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--help' || arg === '-h') {
      return { command: 'help' };
    }
    if (arg === '--version' || arg === '-v') {
      return { command: 'version' };
    }

    if (arg === '--dir' || arg === '-d') {
      const val = readNextValue(argv, i, arg);
      dir = path.resolve(cwd, val);
      i += 1;
      continue;
    }

    if (arg.startsWith('--dir=')) {
      const val = arg.slice('--dir='.length).trim();
      if (!val) throw new CliUsageError('Option "--dir=" requires a non-empty path.');
      dir = path.resolve(cwd, val);
      continue;
    }

    if (arg === '--format' || arg === '-f') {
      const val = readNextValue(argv, i, arg).toLowerCase();
      if (val !== 'text' && val !== 'json' && val !== 'markdown') {
        throw new CliUsageError(
          `Invalid format "${val}". Supported formats: text, json, markdown.`
        );
      }
      format = val;
      i += 1;
      continue;
    }

    if (arg.startsWith('--format=')) {
      const val = arg.slice('--format='.length).trim().toLowerCase();
      if (val !== 'text' && val !== 'json' && val !== 'markdown') {
        throw new CliUsageError(
          `Invalid format "${val}". Supported formats: text, json, markdown.`
        );
      }
      format = val;
      continue;
    }

    if (arg === '--project-id' || arg === '-p') {
      const val = readNextValue(argv, i, arg);
      const parsed = Number(val);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        throw new CliUsageError(`Invalid project ID "${val}". Must be a positive integer.`);
      }
      projectId = parsed;
      i += 1;
      continue;
    }

    if (arg.startsWith('--project-id=')) {
      const val = arg.slice('--project-id='.length).trim();
      const parsed = Number(val);
      if (!val || !Number.isInteger(parsed) || parsed <= 0) {
        throw new CliUsageError(`Invalid project ID "${val}". Must be a positive integer.`);
      }
      projectId = parsed;
      continue;
    }

    if (arg.startsWith('-')) {
      throw new CliUsageError(`Unknown option "${arg}". Run "flagguard --help" for usage.`);
    }

    if (!command) {
      command = arg;
    } else {
      throw new CliUsageError(`Unexpected positional argument "${arg}".`);
    }
  }

  if (command !== 'audit') {
    throw new CliUsageError(
      `Unknown command "${command ?? ''}". Supported command: "audit". Run "flagguard --help" for usage.`
    );
  }

  return {
    command: 'audit',
    dir,
    format,
    projectId,
  };
}
