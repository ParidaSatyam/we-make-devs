import { fetchLogs, fetchStatus, resetShift, startShift, stopShift } from './api.js';
import { formatStatusLabel } from './format.js';
import { renderAttention } from './render-attention.js';
import { renderKpis } from './render-kpis.js';
import { renderLogs } from './render-logs.js';
import { renderPipeline } from './render-pipeline.js';

const els = {
  statusPill: document.getElementById('status-pill'),
  statusText: document.getElementById('status-text'),
  targetMeta: document.getElementById('target-meta'),
  form: document.getElementById('controls-form'),
  repoInput: document.getElementById('repo-url-input'),
  btnStart: document.getElementById('btn-start'),
  btnStop: document.getElementById('btn-stop'),
  btnReset: document.getElementById('btn-reset'),
  banner: document.getElementById('banner-error'),
  kpis: document.getElementById('kpi-row'),
  pipeline: document.getElementById('pipeline-container'),
  pipelineMeta: document.getElementById('pipeline-meta'),
  logViewer: document.getElementById('log-viewer'),
  logFileLabel: document.getElementById('log-file-label'),
  attentionList: document.getElementById('attention-list'),
  attentionCount: document.getElementById('attention-count'),
  filterChips: Array.from(document.querySelectorAll('.filter-chip'))
};

let activeLevel = 'ALL';
let pollingBusy = false;
let networkErrorActive = false;

function showError(message) {
  if (!message) {
    els.banner.classList.add('hidden');
    els.banner.textContent = '';
    return;
  }
  els.banner.textContent = message;
  els.banner.classList.remove('hidden');
}

function updateHeader(status) {
  const pillState = status.isRunning
    ? (status.status === 'resumed' ? 'resumed' : 'running')
    : (status.status || 'idle');

  els.statusPill.className = `status-pill status-${pillState}`;
  els.statusText.textContent = formatStatusLabel(pillState);

  const storeName = status.omega?.durableStore || 'file-atomic';
  els.targetMeta.textContent = `Target: ${status.targetLabel || './target-app'} · Store: ${storeName}`;

  els.btnStart.disabled = Boolean(status.isRunning);
  els.btnStop.disabled = !status.isRunning;
  els.btnReset.disabled = Boolean(status.isRunning);
}

async function refresh() {
  if (pollingBusy) {
    return;
  }
  pollingBusy = true;
  try {
    const [status, logs] = await Promise.all([fetchStatus(), fetchLogs(activeLevel, 200)]);
    if (networkErrorActive) {
      networkErrorActive = false;
      showError('');
    }
    updateHeader(status);
    renderKpis(els.kpis, status);
    renderPipeline(els.pipeline, els.pipelineMeta, status);
    renderLogs(els.logViewer, els.logFileLabel, logs);
    renderAttention(els.attentionList, els.attentionCount, status.attention || []);
  } catch (err) {
    networkErrorActive = true;
    showError(`Unable to reach Night Shift API: ${err.message}`);
  } finally {
    pollingBusy = false;
  }
}

els.form.addEventListener('submit', async (event) => {
  event.preventDefault();
  showError('');
  try {
    await startShift(els.repoInput.value.trim());
    await refresh();
  } catch (err) {
    showError(err.message);
  }
});

els.btnStop.addEventListener('click', async () => {
  showError('');
  try {
    await stopShift();
    await refresh();
  } catch (err) {
    showError(err.message);
  }
});

els.btnReset.addEventListener('click', async () => {
  showError('');
  try {
    await resetShift();
    await refresh();
  } catch (err) {
    showError(err.message);
  }
});

for (const chip of els.filterChips) {
  chip.addEventListener('click', () => {
    activeLevel = chip.dataset.level || 'ALL';
    for (const item of els.filterChips) {
      item.classList.toggle('active', item === chip);
    }
    refresh();
  });
}

refresh();
setInterval(refresh, 2000);
