import { el, formatDuration, formatTimeShort } from './format.js';

function createCard({ label, value, valueClass = '', sub, progressPct = null }) {
  const children = [
    el('div', { className: 'kpi-label', textContent: label }),
    el('div', { className: `kpi-value ${valueClass}`.trim(), textContent: value }),
    el('div', { className: 'kpi-sub', textContent: sub })
  ];
  if (progressPct !== null) {
    const fill = el('div', { className: 'progress-fill' });
    fill.style.width = `${Math.max(0, Math.min(100, progressPct))}%`;
    children.push(el('div', { className: 'progress-track' }, [fill]));
  }
  return el('article', { className: 'kpi-card' }, children);
}

export function renderKpis(container, status) {
  const metrics = status.metrics || {};
  const recovery = status.recovery || {};

  const isCrashed = status.status === 'crashed';
  const recoveryTitle = isCrashed
    ? 'Crash detected'
    : (recovery.count > 0 ? `Step ${recovery.resumedFromStep || 1}/${status.totalSteps || 0}` : 'Clean');
  const recoverySub = isCrashed
    ? `Ready to resume${recovery.count > 0 ? ` (prior: ${recovery.count}x)` : ''}`
    : (recovery.count > 0 ? `Resumed at ${formatTimeShort(recovery.lastResumedAt)} (${recovery.count}x)` : 'Zero crashes recorded');
  const recoveryClass = isCrashed ? 'text-rose' : (recovery.count > 0 ? 'text-emerald' : '');

  const elapsedLabel = formatDuration(status.elapsedMs);
  const targetLabel = formatDuration(status.targetDurationMs || 6 * 3600 * 1000);

  container.replaceChildren(
    createCard({
      label: 'Packages Updated',
      value: String(metrics.packagesUpdated || 0),
      valueClass: (metrics.packagesUpdated || 0) > 0 ? 'text-emerald' : '',
      sub: `${metrics.packagesRolledBack || 0} rolled back · ${metrics.packagesChecked || 0} checked`
    }),
    createCard({
      label: 'Flaky Tests Fixed',
      value: `${metrics.flakyFixed || 0}/${metrics.flakyDetected || 0}`,
      valueClass: (metrics.flakyDetected || 0) > 0 ? 'text-amber' : '',
      sub: (metrics.flakyDetected || 0) > 0 ? 'Detected and verified on rerun' : 'No flaky behavior seen'
    }),
    createCard({
      label: 'Crash Recovery',
      value: recoveryTitle,
      valueClass: recoveryClass,
      sub: recoverySub
    }),
    createCard({
      label: '6h Shift Progress',
      value: elapsedLabel,
      sub: `${status.shiftProgressPct || 0}% of ${targetLabel} window`,
      progressPct: status.shiftProgressPct || 0
    })
  );
}
