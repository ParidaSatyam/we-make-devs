import { el, formatStatusLabel } from './format.js';

function renderStepCard(step) {
  const pill = el('span', { className: `status-pill status-${step.status}` }, [
    el('span', { className: 'status-dot' }),
    document.createTextNode(formatStatusLabel(step.status))
  ]);

  const metaParts = [`${step.fromVersion} -> ${step.toVersion}`];
  if (step.durationMs !== null && step.durationMs !== undefined) {
    metaParts.push(`${(step.durationMs / 1000).toFixed(1)}s`);
  }

  return el('div', { className: `step-card is-${step.status}` }, [
    el('div', { className: 'step-top' }, [
      el('span', { className: 'step-name', textContent: `${step.index + 1}. ${step.title}` }),
      pill
    ]),
    el('div', { className: 'step-detail', textContent: step.summary || metaParts.join(' · ') })
  ]);
}

function renderLane(title, roleTag, steps) {
  const doneCount = steps.filter((s) => s.status === 'completed' || s.status === 'rolled_back').length;
  const body = steps.length > 0
    ? el('div', { className: 'step-list' }, steps.map(renderStepCard))
    : el('div', { className: 'empty-state', textContent: 'Start a shift to generate steps.' });

  return el('div', { className: 'agent-lane' }, [
    el('div', { className: 'lane-header' }, [
      el('span', { className: 'lane-title', textContent: title }),
      el('span', { className: 'mono-meta', textContent: `${roleTag} · ${doneCount}/${steps.length}` })
    ]),
    body
  ]);
}

export function renderPipeline(container, metaEl, status) {
  const steps = Array.isArray(status.steps) ? status.steps : [];
  metaEl.textContent = `${status.completedSteps || 0} / ${status.totalSteps || 0} steps`;

  const agent1Steps = steps.filter((step) => step.agent === 'agent1');
  const agent2Steps = steps.filter((step) => step.agent === 'agent2');

  container.replaceChildren(
    renderLane('Agent 1 · Dependency Updater', 'UPDATE', agent1Steps),
    renderLane('Agent 2 · Flaky Test Guard', 'VERIFY', agent2Steps)
  );
}
