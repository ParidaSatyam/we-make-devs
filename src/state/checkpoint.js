import { createEmptyQualityGate } from '../agents/quality-gate.js';
import { createEmptyReport } from '../agents/test-reporter.js';
import { readJson, removeIfExists, writeJsonAtomic } from '../utils/fs-safe.js';

export const STATUS = {
  IDLE: 'idle',
  RUNNING: 'running',
  RESUMED: 'resumed',
  COMPLETED: 'completed',
  STOPPED: 'stopped',
  CRASHED: 'crashed'
};

export function createInitialCheckpoint({ runId, targetLabel, repoUrl, logFileBase, steps, mode }) {
  const now = new Date().toISOString();
  return {
    version: 1,
    runId,
    pid: process.pid,
    status: STATUS.RUNNING,
    phase: 'executing',
    runMode: 'nightshift',
    nextScanAt: null,
    mode,
    targetLabel,
    repoUrl: repoUrl || '',
    logFileBase,
    startedAt: now,
    updatedAt: now,
    elapsedMs: 0,
    completedAt: null,
    currentStepIndex: 0,
    totalSteps: steps.length,
    recovery: {
      count: 0,
      resumedFromStep: null,
      lastResumedAt: null,
      lastCrashReason: null
    },
    metrics: {
      packagesChecked: 0,
      packagesUpdated: 0,
      packagesRolledBack: 0,
      flakyDetected: 0,
      flakyFixed: 0,
      cyclesCompleted: 0
    },
    steps,
    attention: [],
    testReport: createEmptyReport(),
    qualityGate: createEmptyQualityGate(),
    watchdog: {
      scans: 0,
      incidentsDetected: 0,
      fixesApplied: 0,
      lastScanAt: null,
      lastIncident: null
    },
    omega: {
      memoryRecords: 0,
      workflowName: 'night-shift-maintenance',
      durableStore: 'file-atomic',
      nativeGraph: false
    }
  };
}

export function loadCheckpoint(checkpointPath) {
  return readJson(checkpointPath, null);
}

export function saveCheckpoint(checkpointPath, state) {
  state.updatedAt = new Date().toISOString();
  writeJsonAtomic(checkpointPath, state);
  return state;
}

export function resetCheckpoint(checkpointPath) {
  removeIfExists(checkpointPath);
}

export function getNextIncompleteIndex(state) {
  if (!state || !Array.isArray(state.steps)) {
    return 0;
  }
  const idx = state.steps.findIndex(
    (step) => step.status !== 'completed' && step.status !== 'rolled_back'
  );
  return idx === -1 ? state.steps.length : idx;
}

export function markResumed(state, reason) {
  const nextIndex = getNextIncompleteIndex(state);
  const displayStep = Math.min(nextIndex + 1, Math.max(1, state.totalSteps));
  state.recovery.count += 1;
  state.recovery.resumedFromStep = displayStep;
  state.recovery.lastResumedAt = new Date().toISOString();
  state.recovery.lastCrashReason = reason || 'interrupted_run';
  state.pid = process.pid;
  state.status = STATUS.RESUMED;
  state.currentStepIndex = nextIndex;
  return state;
}

export function updateStep(state, index, patch) {
  if (!state.steps[index]) {
    return state;
  }
  state.steps[index] = { ...state.steps[index], ...patch };
  state.currentStepIndex = index;
  return state;
}

export function syncPairedUpdateStep(state, pkg, patch) {
  const idx = state.steps.findIndex((step) => step.agent === 'agent1' && step.pkg === pkg);
  if (idx >= 0) {
    state.steps[idx] = { ...state.steps[idx], ...patch };
  }
  return state;
}

export function addAttentionItem(state, item) {
  const existingIdx = state.attention.findIndex((entry) => entry.id === item.id);
  if (existingIdx >= 0) {
    state.attention[existingIdx] = item;
    return state;
  }
  state.attention.unshift(item);
  return state;
}

export function buildPublicStatus(state, { isRunning, schedule }) {
  if (!state) {
    return {
      isRunning: false,
      status: STATUS.IDLE,
      phase: 'idle',
      runMode: 'nightshift',
      nextScanAt: null,
      targetLabel: './target-app',
      repoUrl: '',
      logFileBase: '',
      elapsedMs: 0,
      completedSteps: 0,
      totalSteps: 0,
      recovery: { count: 0, resumedFromStep: null, lastResumedAt: null, lastCrashReason: null },
      metrics: { packagesChecked: 0, packagesUpdated: 0, packagesRolledBack: 0, flakyDetected: 0, flakyFixed: 0, cyclesCompleted: 0 },
      steps: [],
      attention: [],
      testReport: createEmptyReport(),
      qualityGate: createEmptyQualityGate(),
      watchdog: { scans: 0, incidentsDetected: 0, fixesApplied: 0, lastScanAt: null, lastIncident: null },
      omega: { memoryRecords: 0, workflowName: 'night-shift-maintenance', durableStore: 'file-atomic', nativeGraph: false },
      schedule: schedule || null
    };
  }

  const completedSteps = state.steps.filter(
    (s) => s.status === 'completed' || s.status === 'rolled_back'
  ).length;
  const updatedMs = Date.parse(state.updatedAt || '');
  const liveDelta = isRunning && Number.isFinite(updatedMs) ? Math.max(0, Date.now() - updatedMs) : 0;
  const effectiveElapsed = (Number(state.elapsedMs) || 0) + liveDelta;

  return {
    ...state,
    runMode: 'nightshift',
    phase: isRunning ? (state.phase || 'executing') : 'idle',
    elapsedMs: effectiveElapsed,
    isRunning,
    completedSteps,
    testReport: state.testReport || createEmptyReport(),
    qualityGate: state.qualityGate || createEmptyQualityGate(),
    watchdog: state.watchdog || { scans: 0, incidentsDetected: 0, fixesApplied: 0, lastScanAt: null, lastIncident: null },
    schedule: schedule || null
  };
}
