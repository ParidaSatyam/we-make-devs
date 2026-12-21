import { el, formatTimeShort } from './format.js';

function levelColorClass(level) {
  if (level === 'CHECKPOINT') {
    return 'text-emerald';
  }
  if (level === 'WARN') {
    return 'text-amber';
  }
  if (level === 'ERROR') {
    return 'text-rose';
  }
  return 'log-src';
}

export function renderLogs(container, fileLabelEl, payload) {
  fileLabelEl.textContent = payload.logFile || 'No active log';
  const entries = Array.isArray(payload.entries) ? payload.entries : [];

  if (entries.length === 0) {
    container.replaceChildren(
      el('div', { className: 'empty-state', textContent: 'No log events match the selected filter.' })
    );
    return;
  }

  const allowedLevels = new Set(['INFO', 'CHECKPOINT', 'WARN', 'ERROR']);
  const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 48;
  const rows = entries.map((entry) => {
    const safeLevel = allowedLevels.has(entry.level) ? entry.level : 'INFO';
    return el('div', { className: `log-row log-level-${safeLevel}` }, [
      el('span', { className: 'log-ts', textContent: formatTimeShort(entry.ts) }),
      el('span', { className: levelColorClass(safeLevel), textContent: safeLevel }),
      el('span', { className: 'log-src', textContent: entry.source || 'sys' }),
      el('span', { className: 'log-msg', textContent: entry.message || '' })
    ]);
  });

  container.replaceChildren(...rows);
  if (nearBottom) {
    container.scrollTop = container.scrollHeight;
  }
}
