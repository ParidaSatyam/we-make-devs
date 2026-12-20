import { el, formatDuration, formatTimeShort } from './format.js';

function createCard({ label, value, valueClass = '', sub }) {
  return el('article', { className: 'kpi-card' }, [
    el('div', { className: 'kpi-label', textContent: label }),
    el('div', { className: `kpi-value ${valueClass}`.trim(), textContent: value }),
    el('div', { className: 'kpi-sub', textContent: sub })
  ]);
}

function buildRuntimeSub(status) {
  const wd = status.watchdog || {};
  if (status.isRunning && status.phase === 'repairing') {
    return `Auto-repairing · ${wd.fixesApplied || 0} fixes`;
  }
  if (status.isRunning && (status.phase === 'watching' || status.phase === 'verifying')) {
    return `Watching · ${wd.scans || 0} scans · ${wd.fixesApplied || 0} fixes`;
  }
  if (status.isRunning) {
    return `Executing updates · ${wd.fixesApplied || 0} fixes`;
  }
  return `${wd.scans || 0} scans · ${wd.fixesApplied || 0} auto-fixes`;
}

export function renderKpis(container, status) {
  const metrics = status.metrics || {};
  const recovery = status.recovery || {};
  const report = status.testReport || {};

  const isCrashed = status.status === 'crashed';
  const recoveryTitle = isCrashed
    ? 'Crash detected'
    : (recovery.count > 0 ? `Step ${recovery.resumedFromStep || 1}/${status.totalSteps || 0}` : 'Clean');
  const recoverySub = isCrashed
    ? `Ready to resume${recovery.count > 0 ? ` (prior: ${recovery.count}x)` : ''}`
    : (recovery.count > 0 ? `Resumed at ${formatTimeShort(recovery.lastResumedAt)} (${recovery.count}x)` : 'Zero crashes recorded');
  const recoveryClass = isCrashed ? 'text-rose' : (recovery.count > 0 ? 'text-emerald' : '');

  const passedRuns = report.suitesPassed || 0;
  const totalRuns = report.totalSuitesRun || 0;
  const flakyNote = (metrics.flakyDetected || 0) > 0
    ? `${metrics.flakyFixed || 0}/${metrics.flakyDetected} flaky fixed`
    : `${report.packagesVerified || 0} verified · ${report.packagesRolledBack || 0} rolled back`;
  const testClass = totalRuns === 0 ? '' : (report.suitesFailed > 0 ? 'text-amber' : 'text-emerald');

  container.replaceChildren(
    createCard({
      label: 'Packages Updated',
      value: String(metrics.packagesUpdated || 0),
      valueClass: (metrics.packagesUpdated || 0) > 0 ? 'text-emerald' : '',
      sub: `${metrics.packagesChecked || 0} checked · ${metrics.packagesRolledBack || 0} rolled back`
    }),
    createCard({
      label: 'Tests Passed',
      value: `${passedRuns}/${totalRuns}`,
      valueClass: testClass,
      sub: flakyNote
    }),
    createCard({
      label: 'Crash Recovery',
      value: recoveryTitle,
      valueClass: recoveryClass,
      sub: recoverySub
    }),
    createCard({
      label: 'Elapsed Runtime',
      value: formatDuration(status.elapsedMs),
      valueClass: status.isRunning ? 'text-emerald' : '',
      sub: buildRuntimeSub(status)
    })
  );
}
