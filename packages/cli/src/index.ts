#!/usr/bin/env node
import * as fs from 'node:fs';
import * as path from 'node:path';
import { CliUsageError, getHelpText, parseCliArgs } from './args';
import { executeAudit, type AdminApiLike } from './audit';
import { CliConfigError } from './config';
import { formatReport } from './formatters';

export interface CliIo {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  isStdoutTty: boolean;
  cwd: string;
  env: NodeJS.ProcessEnv;
}

function getCliVersion(): string {
  try {
    const pkgPath = path.resolve(__dirname, '..', 'package.json');
    const raw = fs.readFileSync(pkgPath, 'utf-8');
    const parsed = JSON.parse(raw) as { version?: string };
    return parsed.version ?? '0.1.0';
  } catch {
    return '0.1.0';
  }
}

export async function runCli(
  argv: string[],
  io: CliIo,
  createClient?: (config: { apiUrl: string; apiKey: string; projectId?: number }) => AdminApiLike
): Promise<number> {
  try {
    const parsed = parseCliArgs(argv, io.cwd);

    if (parsed.command === 'help') {
      io.stdout(getHelpText());
      return 0;
    }

    if (parsed.command === 'version') {
      io.stdout(`flagguard v${getCliVersion()}`);
      return 0;
    }

    const report = await executeAudit({
      dir: parsed.dir,
      projectIdOverride: parsed.projectId,
      env: io.env,
      createClient,
    });

    const useColor = io.isStdoutTty && !io.env.NO_COLOR;
    const output = formatReport(report, parsed.format, { color: useColor });
    io.stdout(output);

    return report.passed ? 0 : 1;
  } catch (err) {
    if (err instanceof CliUsageError || err instanceof CliConfigError) {
      io.stderr(`Error: ${err.message}`);
      return 2;
    }
    const message = err instanceof Error ? err.message : String(err);
    io.stderr(`Execution Error: ${message}`);
    return 2;
  }
}

if (require.main === module) {
  runCli(process.argv.slice(2), {
    stdout: (text) => process.stdout.write(`${text}\n`),
    stderr: (text) => process.stderr.write(`${text}\n`),
    isStdoutTty: Boolean(process.stdout.isTTY),
    cwd: process.cwd(),
    env: process.env,
  }).then((exitCode) => {
    process.exitCode = exitCode;
  });
}
