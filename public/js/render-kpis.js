import { el, formatDuration } from './format.js';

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
    return `Active · ${wd.fixesApplied || 0} fixes`;
  }
  return `${wd.scans || 0} scans · ${wd.fixesApplied || 0} auto-fixes`;
}

export function renderKpis(container, status) {
  const metrics = status.metrics || {};
  const report = status.testReport || {};

  const passedRuns = report.suitesPassed || 0;
  const flakyNote = (metrics.flakyDetected || 0) > 0
    ? `${metrics.flakyFixed || 0} flaky fixed`
    : `${report.packagesVerified || 0} verified · ${report.packagesRolledBack || 0} rolled back`;
  const testClass = passedRuns > 0 ? 'text-emerald' : '';

  container.replaceChildren(
    createCard({
      label: 'Packages Updated',
      value: String(metrics.packagesUpdated || 0),
      valueClass: (metrics.packagesUpdated || 0) > 0 ? 'text-emerald' : '',
      sub: `${metrics.packagesChecked || 0} checked · ${metrics.packagesRolledBack || 0} rolled back`
    }),
    createCard({
      label: 'Tests Passed',
      value: String(passedRuns),
      valueClass: testClass,
      sub: flakyNote
    }),
    createCard({
      label: 'Elapsed Runtime',
      value: formatDuration(status.elapsedMs),
      valueClass: status.isRunning ? 'text-emerald' : '',
      sub: buildRuntimeSub(status)
    })
  );
}
