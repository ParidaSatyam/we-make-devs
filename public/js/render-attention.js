import { el } from './format.js';

const BADGE_MAP = {
  rolled_back: { label: 'Rolled back', cls: 'status-rolled_back' },
  flaky_fixed: { label: 'Flaky fixed', cls: 'status-completed' },
  pr_ready: { label: 'PR ready', cls: 'status-completed' },
  needs_review: { label: 'Review', cls: 'status-running' }
};

export function renderAttention(container, countEl, items = []) {
  countEl.textContent = `${items.length} ${items.length === 1 ? 'item' : 'items'}`;
  if (items.length === 0) {
    container.replaceChildren(
      el('div', { className: 'empty-state', textContent: 'Nothing requires morning review yet.' })
    );
    return;
  }

  const nodes = items.map((item) => {
    const badge = BADGE_MAP[item.kind] || BADGE_MAP.needs_review;
    return el('article', { className: 'attention-item' }, [
      el('span', { className: `status-pill ${badge.cls}` }, [
        el('span', { className: 'status-dot' }),
        document.createTextNode(badge.label)
      ]),
      el('div', { className: 'attention-title', textContent: item.title }),
      el('div', { className: 'attention-detail', textContent: item.detail })
    ]);
  });

  container.replaceChildren(...nodes);
}
