import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseCliArgs, CliUsageError } = require('../dist/args.js');
const { loadCliConfig, resolveProjectId, CliConfigError } = require('../dist/config.js');
const { buildAuditReport } = require('../dist/audit.js');
const { formatReport } = require('../dist/formatters.js');
const { runCli } = require('../dist/index.js');

function makeTempDirWithFiles(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flagguard-test-'));
  for (const [relPath, content] of Object.entries(files)) {
    const full = path.join(dir, relPath);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf-8');
  }
  return dir;
}

describe('FlagGuard CLI argument parsing', () => {
  it('parses default audit options', () => {
    const parsed = parseCliArgs(['audit'], '/repo');
    assert.equal(parsed.command, 'audit');
    assert.equal(parsed.dir, '/repo');
    assert.equal(parsed.format, 'text');
    assert.equal(parsed.projectId, undefined);
  });

  it('parses --dir, --format, and --project-id', () => {
    const parsed = parseCliArgs(
      ['audit', '--dir', './src', '--format', 'markdown', '--project-id', '42'],
      '/repo'
    );
    assert.equal(parsed.command, 'audit');
    assert.equal(parsed.dir, path.resolve('/repo', './src'));
    assert.equal(parsed.format, 'markdown');
    assert.equal(parsed.projectId, 42);
  });

  it('supports --help and --version', () => {
    assert.equal(parseCliArgs(['--help']).command, 'help');
    assert.equal(parseCliArgs(['--version']).command, 'version');
  });

  it('rejects invalid format, project-id, and unknown commands', () => {
    assert.throws(() => parseCliArgs(['audit', '--format', 'xml']), CliUsageError);
    assert.throws(() => parseCliArgs(['audit', '--project-id', 'abc']), CliUsageError);
    assert.throws(() => parseCliArgs(['deploy']), CliUsageError);
    assert.throws(() => parseCliArgs(['audit', '--dir']), CliUsageError);
  });
});

describe('FlagGuard CLI configuration & project resolution', () => {
  it('requires FLAGSMITH_API_KEY without leaking secrets', () => {
    assert.throws(() => loadCliConfig({}), CliConfigError);
    const cfg = loadCliConfig(
      { FLAGSMITH_API_KEY: 'secret_key_123', FLAGSMITH_PROJECT_ID: '10' },
      99
    );
    assert.equal(cfg.apiUrl, 'http://localhost:8000');
    assert.equal(cfg.projectId, 99);
  });

  it('auto-selects single project and rejects ambiguous multiple projects', async () => {
    const single = await resolveProjectId(undefined, async () => [
      { id: 7, name: 'OnlyProject', organisation: 1 },
    ]);
    assert.equal(single, 7);

    await assert.rejects(
      () =>
        resolveProjectId(undefined, async () => [
          { id: 1, name: 'Alpha', organisation: 1 },
          { id: 2, name: 'Beta', organisation: 1 },
        ]),
      CliConfigError
    );
  });
});

describe('FlagGuard audit engine', () => {
  it('detects undefined (deduplicated), unused, and archived stale flags accurately', () => {
    const report = buildAuditReport({
      targetDir: '/app',
      filesScanned: 2,
      calls: [
        {
          filePath: '/app/src/a.ts',
          flagKey: 'typo_flag',
          methodName: 'hasFeature',
          keyRange: { startLine: 4, startCol: 10, endLine: 4, endCol: 19 },
          callRange: { startLine: 4, startCol: 0, endLine: 4, endCol: 21 },
        },
        {
          filePath: '/app/src/b.ts',
          flagKey: 'typo_flag',
          methodName: 'getValue',
          keyRange: { startLine: 11, startCol: 10, endLine: 11, endCol: 19 },
          callRange: { startLine: 11, startCol: 0, endLine: 11, endCol: 21 },
        },
        {
          filePath: '/app/src/a.ts',
          flagKey: 'old_flag',
          methodName: 'hasFeature',
          keyRange: { startLine: 8, startCol: 10, endLine: 8, endCol: 18 },
          callRange: { startLine: 8, startCol: 0, endLine: 8, endCol: 20 },
        },
        {
          filePath: '/app/src/a.ts',
          flagKey: 'healthy_flag',
          methodName: 'hasFeature',
          keyRange: { startLine: 15, startCol: 10, endLine: 15, endCol: 22 },
          callRange: { startLine: 15, startCol: 0, endLine: 15, endCol: 24 },
        },
      ],
      features: [
        {
          id: 1,
          name: 'healthy_flag',
          type: 'STANDARD',
          default_enabled: true,
          created_date: '2020-01-01T00:00:00Z',
        },
        {
          id: 2,
          name: 'old_flag',
          type: 'STANDARD',
          default_enabled: false,
          is_archived: true,
        },
        {
          id: 3,
          name: 'unused_flag',
          type: 'STANDARD',
          default_enabled: false,
        },
      ],
    });

    assert.equal(report.passed, false);
    assert.equal(report.scannedFilesCount, 2);
    assert.equal(report.totalCallsFound, 4);
    assert.equal(report.issues.length, 3);

    const undef = report.issues.find((i) => i.type === 'UNDEFINED_FLAG');
    assert.ok(undef);
    assert.equal(undef.severity, 'error');
    assert.equal(undef.flagKey, 'typo_flag');
    assert.equal(undef.line, 5);
    assert.match(undef.message, /2 times/);

    const unused = report.issues.find((i) => i.type === 'UNUSED_FLAG');
    assert.ok(unused);
    assert.equal(unused.severity, 'warning');
    assert.equal(unused.flagKey, 'unused_flag');

    const stale = report.issues.find((i) => i.type === 'STALE_FLAG');
    assert.ok(stale);
    assert.equal(stale.severity, 'warning');
    assert.equal(stale.flagKey, 'old_flag');
  });

  it('passes with exit-ready passed=true when only warnings or zero flags exist', () => {
    const emptyReport = buildAuditReport({
      targetDir: '/empty',
      filesScanned: 0,
      calls: [],
      features: [],
    });
    assert.equal(emptyReport.passed, true);
    assert.equal(emptyReport.issues.length, 0);

    const warnOnly = buildAuditReport({
      targetDir: '/app',
      filesScanned: 1,
      calls: [],
      features: [{ id: 1, name: 'unused_only', type: 'STANDARD', default_enabled: false }],
    });
    assert.equal(warnOnly.passed, true);
    assert.equal(warnOnly.issues.length, 1);
    assert.equal(warnOnly.issues[0].severity, 'warning');
  });
});

describe('FlagGuard CLI end-to-end execution & formatters (mocked API)', () => {
  it('returns exit code 1 with valid JSON on undefined flag and never leaks API key', async () => {
    const tmpDir = makeTempDirWithFiles({
      'src/app.tsx': `
        if (flagsmith.hasFeature("missing_flag")) {
          console.log("hi");
        }
      `,
    });

    const stdoutLines = [];
    const stderrLines = [];
    const secretKey = 'super_secret_mgmt_key_do_not_print';

    try {
      const code = await runCli(
        ['audit', '--dir', tmpDir, '--format', 'json', '--project-id', '1'],
        {
          stdout: (t) => stdoutLines.push(t),
          stderr: (t) => stderrLines.push(t),
          isStdoutTty: false,
          cwd: tmpDir,
          env: { FLAGSMITH_API_KEY: secretKey, FLAGSMITH_API_URL: 'http://localhost:8000' },
        },
        () => ({
          getProjects: async () => [{ id: 1, name: 'Test', organisation: 1 }],
          getFeatures: async () => [
            { id: 10, name: 'unused_remote', type: 'STANDARD', default_enabled: true },
          ],
        })
      );

      assert.equal(code, 1);
      assert.equal(stderrLines.length, 0);
      const parsed = JSON.parse(stdoutLines.join('\n'));
      assert.equal(parsed.passed, false);
      assert.equal(parsed.scannedFilesCount, 1);
      assert.equal(parsed.totalCallsFound, 1);
      assert.ok(!stdoutLines.join('\n').includes(secretKey));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('returns exit code 0 when only warnings exist and formats markdown/text cleanly', async () => {
    const tmpDir = makeTempDirWithFiles({
      'src/feature.ts': `const val = flagsmith.getValue("archived_flag");`,
    });

    const stdoutLines = [];
    const stderrLines = [];

    try {
      const code = await runCli(
        ['audit', '--dir', tmpDir, '--format', 'markdown'],
        {
          stdout: (t) => stdoutLines.push(t),
          stderr: (t) => stderrLines.push(t),
          isStdoutTty: false,
          cwd: tmpDir,
          env: { FLAGSMITH_API_KEY: 'test_key' },
        },
        () => ({
          getProjects: async () => [{ id: 1, name: 'Solo', organisation: 1 }],
          getFeatures: async () => [
            { id: 5, name: 'archived_flag', type: 'STANDARD', default_enabled: false, is_archived: true },
          ],
        })
      );

      assert.equal(code, 0);
      const md = stdoutLines.join('\n');
      assert.match(md, /# FlagGuard Audit Report/);
      assert.match(md, /\*\*Status:\*\* PASSED/);
      assert.match(md, /STALE_FLAG/);

      const textOut = formatReport(
        {
          scannedFilesCount: 1,
          totalCallsFound: 1,
          passed: true,
          issues: [
            {
              severity: 'warning',
              type: 'STALE_FLAG',
              flagKey: 'archived_flag',
              filePath: 'src/feature.ts',
              line: 1,
              message: 'Archived flag referenced.',
            },
          ],
        },
        'text',
        { color: true }
      );
      assert.match(textOut, /Warnings \(1\):/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('returns exit code 2 on missing config or API error without printing secrets', async () => {
    const stderrLines = [];
    const codeMissing = await runCli(['audit'], {
      stdout: () => {},
      stderr: (t) => stderrLines.push(t),
      isStdoutTty: false,
      cwd: process.cwd(),
      env: {},
    });
    assert.equal(codeMissing, 2);
    assert.match(stderrLines.join('\n'), /FLAGSMITH_API_KEY/);

    const apiErrLines = [];
    const secretKey = 'secret_never_log_me';
    const codeApiErr = await runCli(
      ['audit', '--project-id', '1'],
      {
        stdout: () => {},
        stderr: (t) => apiErrLines.push(t),
        isStdoutTty: false,
        cwd: process.cwd(),
        env: { FLAGSMITH_API_KEY: secretKey },
      },
      () => ({
        getProjects: async () => [],
        getFeatures: async () => {
          throw new Error('ECONNREFUSED');
        },
      })
    );
    assert.equal(codeApiErr, 2);
    assert.ok(!apiErrLines.join('\n').includes(secretKey));
  });
});
