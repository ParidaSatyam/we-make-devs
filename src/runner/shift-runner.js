import { randomUUID } from 'node:crypto';
import { runDependencyUpdate } from '../agents/dependency-updater.js';
import { runFlakyTestGuard, runSuiteOnce, summarizeFailure } from '../agents/flaky-test-guard.js';
import { runQualityGate } from '../agents/quality-gate.js';
import { recordTestResult, writeTestReports } from '../agents/test-reporter.js';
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
  syncPairedUpdateStep,
  updateStep
} from '../state/checkpoint.js';
import { buildMaintenancePlan } from '../state/planner.js';
import { sleep } from '../utils/fs-safe.js';
import { createRunLogger } from '../utils/logger.js';
import { resolveTargetRepo } from '../utils/repo.js';
import { watchRepoLoop } from './watchdog-runner.js';

function applyMetricsDelta(state, delta = {}) {
  for (const [key, value] of Object.entries(delta)) {
    const current = Number(state.metrics[key]) || 0;
    state.metrics[key] = Math.max(0, current + Number(value));
  }
}

async function prepareCheckpoint({ config, repoUrl }) {
  const existing = loadCheckpoint(config.checkpointPath);
  const cleanUrl = (repoUrl || '').trim();
  const hasIncomplete = existing && getNextIncompleteIndex(existing) < existing.steps.length;
  const canResumeWatching = existing && !hasIncomplete && existing.status !== STATUS.IDLE;

  if ((hasIncomplete || canResumeWatching) && cleanUrl && cleanUrl !== existing.repoUrl) {
    throw new Error('Active checkpoint targets a different repository. Reset before switching repos.');
  }

  const logger = createRunLogger({
    runsDir: config.runsDir,
    stateDir: config.stateDir,
    logFileBase: existing ? existing.logFileBase : undefined
  });
  const repoInfo = await resolveTargetRepo({
    repoUrl: existing ? existing.repoUrl : (cleanUrl || config.defaultRepoUrl),
    defaultRepoPath: config.defaultRepoPath,
    reposDir: config.reposDir,
    mode: config.mode,
    logger
  });

  if (hasIncomplete) {
    const priorStatus = existing.status;
    markResumed(existing, priorStatus);
    existing.phase = 'executing';
    existing.nextScanAt = null;
    saveCheckpoint(config.checkpointPath, existing);
    logger.checkpoint(
      `Resumed from step ${existing.recovery.resumedFromStep}/${existing.totalSteps} (prior status: ${priorStatus})`,
      { runId: existing.runId },
      'runner'
    );
    return { state: existing, logger, repoInfo };
  }

  if (canResumeWatching) {
    existing.status = STATUS.RUNNING;
    existing.phase = 'watching';
    existing.pid = process.pid;
    existing.nextScanAt = null;
    saveCheckpoint(config.checkpointPath, existing);
    logger.checkpoint(`Resumed active Night Shift watch session ${existing.runId}`, {}, 'runner');
    return { state: existing, logger, repoInfo };
  }

  const steps = await buildMaintenancePlan({ repoInfo, logger });
  const state = createInitialCheckpoint({
    runId: randomUUID().slice(0, 8),
    targetLabel: repoInfo.label,
    repoUrl: repoInfo.repoUrl,
    logFileBase: logger.getBaseName(),
    steps,
    mode: repoInfo.isDemo ? 'demo' : 'live'
  });
  saveCheckpoint(config.checkpointPath, state);
  logger.checkpoint(`Started Night Shift run ${state.runId} (${steps.length} steps)`, {}, 'runner');
  return { state, logger, repoInfo };
}

export async function runShift({ config, repoUrl = '', signal, stayActive = true }) {
  const { state, logger, repoInfo } = await prepareCheckpoint({ config, repoUrl });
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
  let baselineBrokenReason = '';

  if (!repoInfo.isDemo && getNextIncompleteIndex(state) < state.steps.length) {
    const preCheck = await runSuiteOnce({ repoInfo, step: { pkg: 'baseline' }, attempt: 1 });
    if (!preCheck.ok) {
      baselineBrokenReason = summarizeFailure(preCheck);
      logger.warn(`Pre-existing test failure detected before updates: ${baselineBrokenReason}`, {}, 'agent2');
    }
  }

  try {
    const startIdx = getNextIncompleteIndex(state);
    for (let idx = startIdx; idx < state.steps.length; idx += 1) {
      if (signal?.aborted) {
        break;
      }

      const step = state.steps[idx];
      const stepStarted = Date.now();
      state.phase = 'executing';
      updateStep(state, idx, { status: 'running', attempts: (step.attempts || 0) + 1, startedAt: new Date().toISOString() });
      saveCheckpoint(config.checkpointPath, state);

      await sleep(config.stepDelayMs, signal);
      if (signal?.aborted) {
        updateStep(state, idx, { status: 'pending' });
        break;
      }

      const outcome = await omega.traceSpan(step.id, () => (
        step.agent === 'agent1'
          ? runDependencyUpdate({ step, repoInfo, logger, omega })
          : runFlakyTestGuard({
            step: baselineBrokenReason ? { ...step, behavior: 'baseline' } : step,
            repoInfo,
            flakyRuns: config.flakyTestRuns,
            logger,
            omega,
            signal
          })
      ));

      if (outcome.aborted) {
        updateStep(state, idx, { status: 'pending' });
        break;
      }

      applyMetricsDelta(state, outcome.metricsDelta);
      if (outcome.rolledBackPkg) {
        syncPairedUpdateStep(state, outcome.rolledBackPkg, {
          status: outcome.status === 'completed' ? 'completed' : 'rolled_back',
          summary: outcome.summary
        });
      }
      if (outcome.reportEntry) {
        recordTestResult(state, outcome.reportEntry);
      }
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

    if (signal?.aborted) {
      state.qualityGate = await runQualityGate({ repoPath: repoInfo.path, sonarConfig: config.sonar, logger });
      state.status = STATUS.STOPPED;
      state.phase = 'idle';
      state.nextScanAt = null;
      state.elapsedMs = baseElapsedMs + (Date.now() - runStartMs);
      saveCheckpoint(config.checkpointPath, state);
      writeTestReports({ stateDir: config.stateDir, state });
      logger.warn('Night Shift stopped gracefully; Morning Reporter finalized.', {}, 'runner');
      return state;
    }

    state.qualityGate = await runQualityGate({ repoPath: repoInfo.path, sonarConfig: config.sonar, logger });
    saveCheckpoint(config.checkpointPath, state);

    if (startIdx < state.steps.length) {
      state.metrics.cyclesCompleted = (state.metrics.cyclesCompleted || 0) + 1;
    }

    if (stayActive) {
      await watchRepoLoop({ config, repoInfo, state, logger, omega, signal, startMs: runStartMs, baseElapsedMs });
      state.qualityGate = await runQualityGate({ repoPath: repoInfo.path, sonarConfig: config.sonar, logger });
      state.status = STATUS.STOPPED;
      state.phase = 'idle';
      state.nextScanAt = null;
      state.elapsedMs = baseElapsedMs + (Date.now() - runStartMs);
      saveCheckpoint(config.checkpointPath, state);
      writeTestReports({ stateDir: config.stateDir, state });
      logger.warn('Night Shift stopped by user; Morning Reporter finalized and saved.', {}, 'runner');
      return state;
    }

    state.status = STATUS.COMPLETED;
    state.phase = 'idle';
    state.completedAt = new Date().toISOString();
    state.elapsedMs = baseElapsedMs + (Date.now() - runStartMs);
    saveCheckpoint(config.checkpointPath, state);
    return state;
  } finally {
    await omega.close();
  }
}
