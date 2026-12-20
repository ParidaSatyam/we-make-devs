import { el } from './format.js';

export function formatReportClock(iso) {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) {
    return new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

export function buildDigestLines(status) {
  const report = status.testReport || {};
  const metrics = status.metrics || {};
  const attention = Array.isArray(status.attention) ? status.attention : [];
  const lines = [];

  const updated = metrics.packagesUpdated || report.packagesVerified || 0;
  if (updated > 0) {
    const noun = updated === 1 ? 'package' : 'packages';
    lines.push({ text: `${updated} ${noun} updated, all checks passed`, cls: 'digest-ok' });
  } else if ((report.suitesPassed || 0) > 0) {
    const noun = report.suitesPassed === 1 ? 'check' : 'checks';
    lines.push({ text: `${report.suitesPassed} ${noun} passed, repository healthy`, cls: 'digest-ok' });
  }

  const flakyFixed = metrics.flakyFixed || report.flakyFixed || 0;
  if (flakyFixed > 0) {
    const noun = flakyFixed === 1 ? 'flaky test' : 'flaky tests';
    lines.push({ text: `${flakyFixed} ${noun} fixed`, cls: 'digest-ok' });
  }

  if ((report.autoFixesApplied || 0) > 0) {
    const noun = report.autoFixesApplied === 1 ? 'issue' : 'issues';
    lines.push({ text: `${report.autoFixesApplied} ${noun} auto-fixed, all checks passed`, cls: 'digest-ok' });
  }

  const rolledBack = metrics.packagesRolledBack || report.packagesRolledBack || 0;
  if (rolledBack > 0 && (report.autoFixesApplied || 0) === 0) {
    const noun = rolledBack === 1 ? 'package' : 'packages';
    lines.push({ text: `${rolledBack} unsafe ${noun} safely pinned to compatible version`, cls: 'digest-warn' });
  }

  const gate = status.qualityGate;
  if (gate && (gate.status === 'PASSED' || gate.status === 'FAILED')) {
    const suffix = gate.source === 'sonarcloud' ? '' : ' (local check)';
    const label = gate.status === 'PASSED' ? 'Passed' : `Failed (${gate.issueCount || 0} issues)`;
    lines.push({
      text: `SonarQube quality gate: ${label}${suffix}`,
      cls: gate.status === 'PASSED' ? 'digest-ok' : 'digest-warn'
    });
  }

  const prCount = attention.filter((item) => item.kind === 'pr_ready' || item.kind === 'flaky_fixed').length;
  const reviewCount = attention.filter((item) => item.kind === 'needs_review' || item.kind === 'rolled_back').length;
  const needs = [];
  if (prCount > 0) {
    needs.push(`${prCount} pull ${prCount === 1 ? 'request' : 'requests'} to approve`);
  }
  if (reviewCount > 0) {
    needs.push(`${reviewCount} ${reviewCount === 1 ? 'item' : 'items'} to review`);
  }
  if (needs.length > 0) {
    lines.push({ text: `Needs you: ${needs.join(' · ')}`, cls: 'digest-needs' });
  }

  return lines;
}

function buildDigestContent(status) {
  const lines = buildDigestLines(status);
  const listItems = lines.length > 0
    ? lines.map((item) => el('li', { className: `digest-item ${item.cls}`, textContent: item.text }))
    : [el('li', { className: 'digest-item digest-info', textContent: 'Repository checked. Nothing requires your attention.' })];

  return [
    el('p', { className: 'digest-greeting', textContent: 'Good morning. Here is what happened while you were asleep:' }),
    el('ul', { className: 'digest-list' }, listItems)
  ];
}

export function renderReport(container, metaEl, status = {}, isShiftRunning = false) {
  const report = status.testReport || {};
  const entries = Array.isArray(report.entries) ? report.entries : [];

  if (isShiftRunning) {
    metaEl.textContent = 'Running · report ready on Stop';
    container.replaceChildren(
      el('div', { className: 'empty-state', textContent: 'Night Shift is active. Morning report will pop up when you click Stop.' })
    );
    return;
  }

  const solvedCount = (status.metrics?.packagesUpdated || 0)
    + (status.metrics?.flakyFixed || 0)
    + (report.autoFixesApplied || 0);
  metaEl.textContent = formatReportClock(report.generatedAt || status.updatedAt);

  if (entries.length === 0 && solvedCount === 0) {
    metaEl.textContent = 'Ready';
    container.replaceChildren(
      el('div', { className: 'empty-state', textContent: 'Start Night Shift to generate the morning report when you stop.' })
    );
    return;
  }

  container.replaceChildren(el('div', { className: 'digest-card' }, buildDigestContent(status)));
}

export function renderReportModal(bodyEl, timeEl, status = {}) {
  const report = status.testReport || {};
  timeEl.textContent = formatReportClock(report.generatedAt || status.updatedAt);
  bodyEl.replaceChildren(...buildDigestContent(status));
}
