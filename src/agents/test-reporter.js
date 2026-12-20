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

export function formatMarkdownReport(state) {
  const report = state?.testReport || createEmptyReport();
  const lines = [
    '# Night Shift — Morning Reporter Summary',
    '',
    `- **Generated:** ${report.generatedAt || new Date().toISOString()}`,
    `- **Target:** ${state?.targetLabel || './target-app'}`,
    `- **Status:** ${state?.status || 'idle'}`,
    `- **Suites Passed / Run:** ${report.suitesPassed} / ${report.totalSuitesRun}`,
    `- **Packages Updated (Verified):** ${state?.metrics?.packagesUpdated || report.packagesVerified}`,
    `- **Packages Rolled Back:** ${report.packagesRolledBack}`,
    `- **Flaky Fixed / Detected:** ${report.flakyFixed} / ${report.flakyDetected}`,
    `- **Auto-Fixes Applied:** ${report.autoFixesApplied}`,
    '',
    '| Package | Version | Runs | Outcome | Details |',
    '| --- | --- | --- | --- | --- |'
  ];

  for (const item of report.entries) {
    const version = item.fromVersion === item.toVersion
      ? item.fromVersion
      : `${item.fromVersion} -> ${item.toVersion}`;
    const detail = (item.fixApplied || item.reason || '-').replaceAll('|', '/');
    lines.push(`| ${item.pkg} | ${version} | ${item.passed}/${item.runs} | ${item.outcome} | ${detail} |`);
  }

  if (report.entries.length === 0) {
    lines.push('| (none) | - | 0/0 | idle | No test runs recorded yet. |');
  }
  return `${lines.join('\n')}\n`;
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
