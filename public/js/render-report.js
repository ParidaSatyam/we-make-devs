import { el } from './format.js';

const OUTCOME_BADGES = {
  verified: { label: 'Verified', cls: 'status-completed' },
  flaky_fixed: { label: 'Flaky fixed', cls: 'status-completed' },
  auto_fixed: { label: 'Auto-fixed', cls: 'status-completed' },
  flaky_review: { label: 'Flaky review', cls: 'status-running' },
  baseline_fail: { label: 'Baseline fail', cls: 'status-rolled_back' },
  rolled_back: { label: 'Rolled back', cls: 'status-rolled_back' }
};

export function renderReport(container, metaEl, report = {}) {
  const entries = Array.isArray(report.entries) ? report.entries : [];
  const passed = report.suitesPassed || 0;
  const total = report.totalSuitesRun || 0;
  const verified = report.packagesVerified || 0;
  const rolledBack = report.packagesRolledBack || 0;
  const fixes = report.autoFixesApplied || 0;

  metaEl.textContent = `${passed}/${total} runs passed · ${verified} verified · ${rolledBack} rolled back${fixes > 0 ? ` · ${fixes} auto-fixed` : ''}`;

  if (entries.length === 0) {
    container.replaceChildren(
      el('div', { className: 'empty-state', textContent: 'Start Night Shift to populate the Morning Reporter.' })
    );
    return;
  }

  const rows = entries.map((item) => {
    const badge = OUTCOME_BADGES[item.outcome] || OUTCOME_BADGES.verified;
    const version = item.fromVersion === item.toVersion
      ? item.fromVersion
      : `${item.fromVersion} -> ${item.toVersion}`;
    const pill = el('span', { className: `status-pill ${badge.cls}` }, [
      el('span', { className: 'status-dot' }),
      document.createTextNode(badge.label)
    ]);
    return el('tr', {}, [
      el('td', { className: 'mono-cell', textContent: item.pkg }),
      el('td', { className: 'mono-cell muted-cell', textContent: version }),
      el('td', { className: 'mono-cell', textContent: `${item.passed}/${item.runs}` }),
      el('td', {}, [pill]),
      el('td', { className: 'detail-cell', textContent: item.fixApplied || item.reason || '-' })
    ]);
  });

  const table = el('table', { className: 'report-table' }, [
    el('thead', {}, [
      el('tr', {}, [
        el('th', { textContent: 'Package' }),
        el('th', { textContent: 'Version' }),
        el('th', { textContent: 'Runs' }),
        el('th', { textContent: 'Outcome' }),
        el('th', { textContent: 'Details / Fix' })
      ])
    ]),
    el('tbody', {}, rows)
  ]);

  container.replaceChildren(el('div', { className: 'report-scroll' }, [table]));
}
