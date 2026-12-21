import { fetchLogs, fetchReport, fetchStatus, resetShift, startShift, stopShift } from './api.js';
import { formatStatusLabel } from './format.js';
import { renderAttention } from './render-attention.js';
import { renderKpis } from './render-kpis.js';
import { renderLogs } from './render-logs.js';
import { renderPipeline } from './render-pipeline.js';
import { renderReport, renderReportModal } from './render-report.js';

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
  sonarPill: document.getElementById('sonar-gate-pill'),
  sonarText: document.getElementById('sonar-gate-text'),
  reportContainer: document.getElementById('report-container'),
  reportMeta: document.getElementById('report-meta'),
  btnViewReport: document.getElementById('btn-view-report'),
  btnCopyReport: document.getElementById('btn-copy-report'),
  modal: document.getElementById('morning-modal'),
  modalTime: document.getElementById('morning-modal-time'),
  modalBody: document.getElementById('morning-modal-body'),
  btnCloseModal: document.getElementById('btn-close-modal'),
  btnModalCopy: document.getElementById('btn-modal-copy'),
  btnModalDone: document.getElementById('btn-modal-done'),
  logViewer: document.getElementById('log-viewer'),
  logFileLabel: document.getElementById('log-file-label'),
  attentionList: document.getElementById('attention-list'),
  attentionCount: document.getElementById('attention-count'),
  filterChips: Array.from(document.querySelectorAll('.filter-chip'))
};

let activeLevel = 'ALL';
let pollingBusy = false;
let networkErrorActive = false;
let latestStatus = null;

const ALLOWED_STATUS_CLASSES = new Set(['idle', 'running', 'resumed', 'completed', 'stopped', 'crashed']);

function showError(message) {
  if (!message) {
    els.banner.classList.add('hidden');
    els.banner.textContent = '';
    return;
  }
  els.banner.textContent = message;
  els.banner.classList.remove('hidden');
}

function openModal() {
  if (!latestStatus) {
    return;
  }
  renderReportModal(els.modalBody, els.modalTime, latestStatus);
  if (!els.modal.open) {
    els.modal.showModal();
  }
}

function closeModal() {
  if (els.modal.open) {
    els.modal.close();
  }
}

function updateHeader(status) {
  const rawState = status.isRunning
    ? (status.status === 'resumed' ? 'resumed' : 'running')
    : (status.status || 'idle');
  const pillState = ALLOWED_STATUS_CLASSES.has(rawState) ? rawState : 'idle';

  let labelText = formatStatusLabel(pillState);
  if (status.isRunning) {
    if (status.phase === 'repairing') {
      labelText = 'Running · Repairing';
    } else if (status.phase === 'verifying') {
      labelText = 'Running · Verifying';
    } else if (status.phase === 'watching') {
      labelText = 'Running · Watching';
    }
  }
  els.statusPill.className = `status-pill status-${pillState}`;
  els.statusText.textContent = labelText;

  const storeName = status.omega?.durableStore || 'file-atomic';
  const memCount = status.omega?.memoryRecords || 0;
  els.targetMeta.textContent = `Target: ${status.targetLabel || './target-app'} · Store: ${storeName} · ${memCount} memories`;

  const gate = status.qualityGate || {};
  if (gate.status === 'PASSED') {
    els.sonarPill.className = 'status-pill status-completed';
    els.sonarText.textContent = gate.source === 'sonarcloud' ? 'SonarQube: Passed' : 'SonarQube: Passed (local)';
  } else if (gate.status === 'FAILED') {
    els.sonarPill.className = 'status-pill status-rolled_back';
    els.sonarText.textContent = `SonarQube: Failed (${gate.issueCount || 0})`;
  } else {
    els.sonarPill.className = 'status-pill status-idle';
    els.sonarText.textContent = 'SonarQube: Pending';
  }

  const hasReport = !status.isRunning && Array.isArray(status.testReport?.entries) && status.testReport.entries.length > 0;
  els.btnStart.disabled = Boolean(status.isRunning);
  els.btnStop.disabled = !status.isRunning;
  els.btnReset.disabled = Boolean(status.isRunning);
  els.btnCopyReport.disabled = !hasReport;
  els.btnViewReport.disabled = !hasReport;
}

async function copyReportMarkdown(targetBtn, defaultLabel) {
  showError('');
  try {
    const payload = await fetchReport();
    await navigator.clipboard.writeText(payload.markdown || '');
    targetBtn.textContent = 'Copied';
    setTimeout(() => { targetBtn.textContent = defaultLabel; }, 1500);
  } catch (err) {
    showError(`Unable to copy report: ${err.message}`);
  }
}

async function refresh() {
  if (pollingBusy) {
    return;
  }
  pollingBusy = true;
  try {
    const [status, logs] = await Promise.all([fetchStatus(), fetchLogs(activeLevel, 200)]);
    latestStatus = status;
    if (networkErrorActive) {
      networkErrorActive = false;
      showError('');
    }
    updateHeader(status);
    renderKpis(els.kpis, status);
    renderPipeline(els.pipeline, els.pipelineMeta, status);
    renderReport(els.reportContainer, els.reportMeta, status, Boolean(status.isRunning));
    renderLogs(els.logViewer, els.logFileLabel, logs);
    renderAttention(els.attentionList, els.attentionCount, status.attention || []);
  } catch (err) {
    networkErrorActive = true;
    showError(`Unable to reach Night Shift API: ${err.message}`);
  } finally {
    pollingBusy = false;
  }
}

function runSafely(promise) {
  promise.catch((err) => {
    showError(err.message);
  });
}

els.form.addEventListener('submit', (event) => {
  event.preventDefault();
  showError('');
  closeModal();
  runSafely(startShift(els.repoInput.value.trim()).then(() => refresh()));
});

els.btnStop.addEventListener('click', () => {
  showError('');
  runSafely(stopShift().then(() => refresh()).then(() => openModal()));
});

els.btnReset.addEventListener('click', () => {
  showError('');
  closeModal();
  runSafely(resetShift().then(() => refresh()));
});

for (const chip of els.filterChips) {
  chip.addEventListener('click', () => {
    activeLevel = chip.dataset.level || 'ALL';
    for (const item of els.filterChips) {
      item.classList.toggle('active', item === chip);
    }
    runSafely(refresh());
  });
}

els.btnViewReport.addEventListener('click', openModal);
els.btnCopyReport.addEventListener('click', () => {
  runSafely(copyReportMarkdown(els.btnCopyReport, 'Copy MD'));
});
els.btnModalCopy.addEventListener('click', () => {
  runSafely(copyReportMarkdown(els.btnModalCopy, 'Copy'));
});
els.btnCloseModal.addEventListener('click', closeModal);
els.btnModalDone.addEventListener('click', closeModal);
els.modal.addEventListener('click', (event) => {
  if (event.target === els.modal) {
    closeModal();
  }
});

runSafely(refresh());
setInterval(() => {
  runSafely(refresh());
}, 2000);
