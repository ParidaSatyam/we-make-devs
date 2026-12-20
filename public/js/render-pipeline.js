import { el } from './format.js';

function resolveAgentState(status, agentKey) {
  if (status.isRunning) {
    const activeStep = (status.steps || []).find((step) => step.status === 'running');
    if (activeStep && activeStep.agent === agentKey) {
      return { label: 'Running', pillCls: 'status-running' };
    }
    if (status.phase === 'repairing' || status.phase === 'verifying') {
      return { label: agentKey === 'agent2' ? 'Running' : 'Active', pillCls: 'status-running' };
    }
    return { label: 'Active', pillCls: 'status-completed' };
  }
  if (status.status === 'stopped') {
    return { label: 'Stopped', pillCls: 'status-stopped' };
  }
  return { label: 'Idle', pillCls: 'status-idle' };
}

function renderAgentCard(title, state) {
  const pill = el('span', { className: `status-pill ${state.pillCls}` }, [
    el('span', { className: 'status-dot' }),
    document.createTextNode(state.label)
  ]);

  return el('div', { className: 'agent-lane' }, [
    el('div', { className: 'lane-header lane-header-compact' }, [
      el('span', { className: 'lane-title', textContent: title }),
      pill
    ])
  ]);
}

export function renderPipeline(container, metaEl, status) {
  metaEl.textContent = status.isRunning ? 'Active' : (status.status === 'stopped' ? 'Stopped' : 'Idle');

  container.replaceChildren(
    renderAgentCard('Agent 1 · Dependency Updater', resolveAgentState(status, 'agent1')),
    renderAgentCard('Agent 2 · Flaky Test Guard', resolveAgentState(status, 'agent2'))
  );
}
