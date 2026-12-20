import { randomUUID } from 'node:crypto';
import { runDependencyUpdate } from '../agents/dependency-updater.js';
import { runFlakyTestGuard } from '../agents/flaky-test-guard.js';
import { createOmegaBridge } from '../omega/adapter.js';
import { buildNightShiftWorkflow } from '../omega/workflow.js';
import {
  STATUS,
  addAttentionItem,
  createInitialCheckpoint,
  getNextIncompleteIndex,
  loadCheckpoint,
  markResumed,
  saveCheckpoint,
  updateStep
} from '../state/checkpoint.js';
import { buildMaintenancePlan } from '../state/planner.js';
import { sleep } from '../utils/fs-safe.js';
import { createRunLogger } from '../utils/logger.js';
import { resolveTargetRepo } from '../utils/repo.js';

function applyMetricsDelta(state, delta = {}) {
  for (const [key, value] of Object.entries(delta)) {
    const current = Number(state.metrics[key]) || 0;
    state.metrics[key] = Math.max(0, current + Number(value));
  }
}

async function prepareCheckpoint({ config, repoUrl, preserveProgress = false }) {
  const existing = loadCheckpoint(config.checkpointPath);
  const canResume = existing
    && existing.status !== STATUS.COMPLETED
    && getNextIncompleteIndex(existing) < existing.steps.length;

  const cleanUrl = (repoUrl || '').trim();
  if (canResume && cleanUrl && cleanUrl !== existing.repoUrl) {
    throw new Error('Active checkpoint targets a different repository. Reset before switching repos.');
  }

  const logger = createRunLogger({
    runsDir: config.runsDir,
    logFileBase: canResume ? existing.logFileBase : undefined
  });
  const repoInfo = await resolveTargetRepo({
    repoUrl: canResume ? existing.repoUrl : (cleanUrl || config.defaultRepoUrl),
    defaultRepoPath: config.defaultRepoPath,
    reposDir: config.reposDir,
    mode: config.mode,
    logger
  });

  if (canResume) {
    const priorStatus = existing.status;
    markResumed(existing, priorStatus);
    saveCheckpoint(config.checkpointPath, existing);
    logger.checkpoint(
      `Resumed from step ${existing.recovery.resumedFromStep}/${existing.totalSteps} (prior status: ${priorStatus})`,
      { runId: existing.runId },
      'runner'
    );
    return { state: existing, logger, repoInfo };
  }

  const priorCycles = existing?.metrics?.cyclesCompleted || 0;
  const priorElapsed = preserveProgress && existing?.status === STATUS.COMPLETED
    ? (Number(existing.elapsedMs) || 0)
    : 0;
  const steps = await buildMaintenancePlan({ repoInfo, logger });
  const state = createInitialCheckpoint({
    runId: randomUUID().slice(0, 8),
    targetLabel: repoInfo.label,
    repoUrl: repoInfo.repoUrl,
    logFileBase: logger.getBaseName(),
    steps,
    mode: repoInfo.isDemo ? 'demo' : 'live'
  });
  state.metrics.cyclesCompleted = priorCycles;
  state.elapsedMs = priorElapsed;
  saveCheckpoint(config.checkpointPath, state);
  logger.checkpoint(`Started new Night Shift run ${state.runId} (${steps.length} steps)`, {}, 'runner');
  return { state, logger, repoInfo };
}

export async function runShift({ config, repoUrl = '', signal, preserveProgress = false }) {
  const { state, logger, repoInfo } = await prepareCheckpoint({ config, repoUrl, preserveProgress });
  const omega = await createOmegaBridge({
    omegaDir: config.omegaDir,
    logger,
    memoryEnabled: config.omegaMemoryEnabled
  });
  const wf = buildNightShiftWorkflow({ omega, steps: state.steps, logger });
  state.omega.durableStore = omega.durableStoreKind;
  state.omega.nativeGraph = wf.nativeGraph;
  saveCheckpoint(config.checkpointPath, state);

  const runStartMs = Date.now();
  const baseElapsedMs = Number(state.elapsedMs) || 0;

  try {
    const startIdx = getNextIncompleteIndex(state);
    for (let idx = startIdx; idx < state.steps.length; idx += 1) {
      if (signal?.aborted) {
        state.status = STATUS.STOPPED;
        state.elapsedMs = baseElapsedMs + (Date.now() - runStartMs);
        saveCheckpoint(config.checkpointPath, state);
        logger.warn(`Paused gracefully before step ${idx + 1}/${state.totalSteps}`, {}, 'runner');
        return state;
      }

      const step = state.steps[idx];
      const stepStarted = Date.now();
      updateStep(state, idx, { status: 'running', attempts: (step.attempts || 0) + 1, startedAt: new Date().toISOString() });
      saveCheckpoint(config.checkpointPath, state);

      await sleep(config.stepDelayMs, signal);
      if (signal?.aborted) {
        updateStep(state, idx, { status: 'pending' });
        state.status = STATUS.STOPPED;
        state.elapsedMs = baseElapsedMs + (Date.now() - runStartMs);
        saveCheckpoint(config.checkpointPath, state);
        logger.warn(`Paused gracefully during step ${idx + 1}/${state.totalSteps}`, {}, 'runner');
        return state;
      }

      const outcome = await omega.traceSpan(step.id, () => (
        step.agent === 'agent1'
          ? runDependencyUpdate({ step, repoInfo, logger, omega })
          : runFlakyTestGuard({ step, repoInfo, flakyRuns: config.flakyTestRuns, logger, omega, signal })
      ));

      if (outcome.aborted) {
        updateStep(state, idx, { status: 'pending' });
        state.status = STATUS.STOPPED;
        state.elapsedMs = baseElapsedMs + (Date.now() - runStartMs);
        saveCheckpoint(config.checkpointPath, state);
        return state;
      }

      applyMetricsDelta(state, outcome.metricsDelta);
      if (outcome.attention) {
        addAttentionItem(state, outcome.attention);
      }
      state.omega.memoryRecords = omega.getMemoryCount();
      state.elapsedMs = baseElapsedMs + (Date.now() - runStartMs);
      updateStep(state, idx, {
        status: outcome.status,
        summary: outcome.summary,
        finishedAt: new Date().toISOString(),
        durationMs: Date.now() - stepStarted
      });
      saveCheckpoint(config.checkpointPath, state);
      logger.checkpoint(`Saved checkpoint after step ${idx + 1}/${state.totalSteps}: ${outcome.status}`, { stepId: step.id }, 'runner');
    }

    state.status = STATUS.COMPLETED;
    state.completedAt = new Date().toISOString();
    state.elapsedMs = baseElapsedMs + (Date.now() - runStartMs);
    state.metrics.cyclesCompleted = (state.metrics.cyclesCompleted || 0) + 1;
    saveCheckpoint(config.checkpointPath, state);
    logger.checkpoint(`Night Shift completed (${state.completedAt})`, { runId: state.runId }, 'runner');
    return state;
  } finally {
    await omega.close();
  }
}

export async function runContinuousShift({ config, repoUrl = '', signal }) {
  const maxMs = config.shiftDurationHours * 60 * 60 * 1000;
  const started = Date.now();
  while (!signal?.aborted && Date.now() - started < maxMs) {
    await runShift({ config, repoUrl, signal, preserveProgress: true });
    if (signal?.aborted || Date.now() - started >= maxMs) {
      break;
    }
    await sleep(config.loopIntervalMs, signal);
  }
}
