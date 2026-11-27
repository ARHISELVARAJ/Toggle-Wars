import type { AuditIssue, AuditReport, AuditSeverity } from '@flagsmith-devex/core';

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
};

function colorize(text: string, code: string, useColor: boolean): string {
  return useColor ? `${code}${text}${ANSI.reset}` : text;
}

function escapeMarkdownCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

export function formatJsonReport(report: AuditReport): string {
  return JSON.stringify(report, null, 2);
}

export function formatMarkdownReport(report: AuditReport): string {
  const errorCount = report.issues.filter((i) => i.severity === 'error').length;
  const warningCount = report.issues.filter((i) => i.severity === 'warning').length;
  const statusText = report.passed ? 'PASSED' : 'FAILED';

  const lines: string[] = [
    '# FlagGuard Audit Report',
    '',
    `**Status:** ${statusText}`,
    '',
    '| Metric | Value |',
    '| :--- | :--- |',
    `| Scanned Files | ${report.scannedFilesCount} |`,
    `| Flag References Found | ${report.totalCallsFound} |`,
    `| Errors | ${errorCount} |`,
    `| Warnings | ${warningCount} |`,
    '',
  ];

  if (report.issues.length === 0) {
    lines.push('No issues found.');
    return lines.join('\n');
  }

  lines.push('## Issues', '');
  lines.push('| Severity | Type | Flag Key | Location | Message |');
  lines.push('| :--- | :--- | :--- | :--- | :--- |');

  for (const issue of report.issues) {
    const location = issue.filePath
      ? `${issue.filePath}${issue.line ? `:${issue.line}` : ''}`
      : '—';
    lines.push(
      `| ${issue.severity.toUpperCase()} | ${issue.type} | \`${escapeMarkdownCell(issue.flagKey)}\` | ${escapeMarkdownCell(location)} | ${escapeMarkdownCell(issue.message)} |`
    );
  }

  return lines.join('\n');
}

export function formatTextReport(
  report: AuditReport,
  options: { color?: boolean } = {}
): string {
  const useColor = options.color ?? false;
  const errorIssues = report.issues.filter((i) => i.severity === 'error');
  const warningIssues = report.issues.filter((i) => i.severity === 'warning');
  const infoIssues = report.issues.filter((i) => i.severity === 'info');

  const lines: string[] = [
    colorize('FlagGuard Audit Report', ANSI.bold, useColor),
    `Scanned files: ${report.scannedFilesCount}`,
    `Flag references found: ${report.totalCallsFound}`,
    `Result: ${
      report.passed
        ? colorize('PASSED', ANSI.green + ANSI.bold, useColor)
        : colorize('FAILED', ANSI.red + ANSI.bold, useColor)
    } (${errorIssues.length} error(s), ${warningIssues.length} warning(s))`,
  ];

  const appendGroup = (title: string, color: string, group: AuditIssue[]) => {
    if (group.length === 0) return;
    lines.push('', colorize(`${title} (${group.length}):`, color + ANSI.bold, useColor));
    for (const issue of group) {
      const loc = issue.filePath
        ? ` [${issue.filePath}${issue.line ? `:${issue.line}` : ''}]`
        : '';
      lines.push(
        `  - ${colorize(issue.type, color, useColor)} (${issue.flagKey})${loc}: ${issue.message}`
      );
    }
  };

  appendGroup('Errors', ANSI.red, errorIssues);
  appendGroup('Warnings', ANSI.yellow, warningIssues);
  appendGroup('Info', ANSI.cyan, infoIssues);

  if (report.issues.length === 0) {
    lines.push('', colorize('No flag drift or stale flag issues detected.', ANSI.green, useColor));
  }

  return lines.join('\n');
}

export function formatReport(
  report: AuditReport,
  format: 'text' | 'json' | 'markdown',
  options: { color?: boolean } = {}
): string {
  switch (format) {
    case 'json':
      return formatJsonReport(report);
    case 'markdown':
      return formatMarkdownReport(report);
    case 'text':
    default:
      return formatTextReport(report, options);
  }
}

export type { AuditSeverity };
