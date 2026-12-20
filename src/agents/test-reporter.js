import fs from 'node:fs';
import path from 'node:path';
import { ensureDir, writeJsonAtomic } from '../utils/fs-safe.js';

export function createEmptyReport() {
  return {
    generatedAt: null,
    totalSuitesRun: 0,
    suitesPassed: 0,
    suitesFailed: 0,
    packagesVerified: 0,
    packagesRolledBack: 0,
    flakyDetected: 0,
    flakyFixed: 0,
    autoFixesApplied: 0,
    entries: []
  };
}

function recomputeTotals(report) {
  let totalSuitesRun = 0;
  let suitesPassed = 0;
  let suitesFailed = 0;
  let packagesVerified = 0;
  let packagesRolledBack = 0;
  let flakyDetected = 0;
  let flakyFixed = 0;
  let autoFixesApplied = 0;

  for (const entry of report.entries) {
    totalSuitesRun += Number(entry.runs) || 0;
    suitesPassed += Number(entry.passed) || 0;
    suitesFailed += Number(entry.failed) || 0;
    if (entry.outcome === 'verified' || entry.outcome === 'flaky_fixed') {
      packagesVerified += 1;
    }
    if (entry.outcome === 'rolled_back') {
      packagesRolledBack += 1;
    }
    if (entry.outcome === 'flaky_fixed' || entry.outcome === 'flaky_review') {
      flakyDetected += 1;
    }
    if (entry.outcome === 'flaky_fixed') {
      flakyFixed += 1;
    }
    if (entry.outcome === 'auto_fixed') {
      autoFixesApplied += 1;
    }
  }

  report.totalSuitesRun = totalSuitesRun;
  report.suitesPassed = suitesPassed;
  report.suitesFailed = suitesFailed;
  report.packagesVerified = packagesVerified;
  report.packagesRolledBack = packagesRolledBack;
  report.flakyDetected = flakyDetected;
  report.flakyFixed = flakyFixed;
  report.autoFixesApplied = autoFixesApplied;
}

export function recordTestResult(state, entry) {
  if (!state.testReport) {
    state.testReport = createEmptyReport();
  }
  const normalized = {
    id: entry.id || `${entry.pkg}-${entry.outcome}-${entry.ts || Date.now()}`,
    pkg: entry.pkg || 'suite',
    fromVersion: entry.fromVersion || '-',
    toVersion: entry.toVersion || '-',
    runs: Number(entry.runs) || 0,
    passed: Number(entry.passed) || 0,
    failed: Number(entry.failed) || 0,
    outcome: entry.outcome || 'verified',
    fixApplied: entry.fixApplied || '',
    reason: entry.reason || '',
    durationMs: Number(entry.durationMs) || 0,
    ts: entry.ts || new Date().toISOString()
  };

  const replaceIdx = entry.replaceByPkg
    ? state.testReport.entries.findIndex((item) => item.pkg === normalized.pkg && item.replaceByPkg)
    : -1;
  if (replaceIdx >= 0) {
    state.testReport.entries[replaceIdx] = { ...normalized, replaceByPkg: true };
  } else {
    state.testReport.entries.unshift({ ...normalized, replaceByPkg: Boolean(entry.replaceByPkg) });
    if (state.testReport.entries.length > 50) {
      state.testReport.entries = state.testReport.entries.slice(0, 50);
    }
  }

  state.testReport.generatedAt = new Date().toISOString();
  recomputeTotals(state.testReport);
  return state.testReport;
}

function formatClock(iso) {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) {
    return new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

export function buildMorningSummaryLines(state) {
  const report = state?.testReport || createEmptyReport();
  const metrics = state?.metrics || {};
  const attention = Array.isArray(state?.attention) ? state.attention : [];
  const lines = [];

  const updated = metrics.packagesUpdated || report.packagesVerified || 0;
  if (updated > 0) {
    const noun = updated === 1 ? 'package' : 'packages';
    lines.push(`${updated} ${noun} updated, all checks passed`);
  } else if (report.suitesPassed > 0) {
    const checkNoun = report.suitesPassed === 1 ? 'check' : 'checks';
    lines.push(`${report.suitesPassed} ${checkNoun} passed, repository healthy`);
  }

  const flakyFixed = metrics.flakyFixed || report.flakyFixed || 0;
  if (flakyFixed > 0) {
    const noun = flakyFixed === 1 ? 'flaky test' : 'flaky tests';
    lines.push(`${flakyFixed} ${noun} fixed`);
  }

  if (report.autoFixesApplied > 0) {
    const noun = report.autoFixesApplied === 1 ? 'issue' : 'issues';
    lines.push(`${report.autoFixesApplied} ${noun} auto-fixed, all checks passed`);
  }

  const rolledBack = metrics.packagesRolledBack || report.packagesRolledBack || 0;
  if (rolledBack > 0 && report.autoFixesApplied === 0) {
    const noun = rolledBack === 1 ? 'package' : 'packages';
    lines.push(`${rolledBack} unsafe ${noun} safely pinned to compatible version`);
  }

  const gate = state?.qualityGate;
  if (gate && (gate.status === 'PASSED' || gate.status === 'FAILED')) {
    const suffix = gate.source === 'sonarcloud' ? '' : ' (local check)';
    const label = gate.status === 'PASSED' ? 'Passed' : `Failed (${gate.issueCount} issues)`;
    lines.push(`SonarQube quality gate: ${label}${suffix}`);
  }

  const prCount = attention.filter((item) => item.kind === 'pr_ready' || item.kind === 'flaky_fixed').length;
  const reviewCount = attention.filter((item) => item.kind === 'needs_review' || item.kind === 'rolled_back').length;
  const needsParts = [];
  if (prCount > 0) {
    needsParts.push(`${prCount} pull ${prCount === 1 ? 'request' : 'requests'} to approve`);
  }
  if (reviewCount > 0) {
    needsParts.push(`${reviewCount} ${reviewCount === 1 ? 'item' : 'items'} to review`);
  }
  if (needsParts.length > 0) {
    lines.push(`Needs you: ${needsParts.join(' · ')}`);
  }

  if (lines.length === 0) {
    lines.push('Repository checked. Nothing requires your attention.');
  }
  return lines;
}

export function formatMarkdownReport(state) {
  const clock = formatClock(state?.testReport?.generatedAt || state?.updatedAt);
  const lines = buildMorningSummaryLines(state);
  return [
    'Morning report',
    clock,
    'Good morning. Here is what happened while you were asleep:',
    '',
    ...lines.map((line) => `- ${line}`),
    ''
  ].join('\n');
}

export function writeTestReports({ stateDir, state }) {
  ensureDir(stateDir);
  const report = state.testReport || createEmptyReport();
  const jsonPath = path.join(stateDir, 'morning-report.json');
  const mdPath = path.join(stateDir, 'morning-report.md');
  writeJsonAtomic(jsonPath, report);
  fs.writeFileSync(mdPath, formatMarkdownReport(state), 'utf8');
  return { jsonPath, mdPath, report };
}
