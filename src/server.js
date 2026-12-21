import fs from 'node:fs';
import express from 'express';
import { createEmptyReport, formatMarkdownReport } from './agents/test-reporter.js';
import { config } from './config.js';
import { runShift } from './runner/shift-runner.js';
import {
  STATUS,
  buildPublicStatus,
  loadCheckpoint,
  resetCheckpoint,
  saveCheckpoint
} from './state/checkpoint.js';
import { isPidAlive, readJson, removeIfExists } from './utils/fs-safe.js';
import { readLogEntries } from './utils/logger.js';
import { isValidGitHubUrl, restoreDemoTarget } from './utils/repo.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));
app.use(express.static(config.publicDir));

let activeController = null;
let activePromise = null;

function markStaleCrashOnBoot() {
  const state = loadCheckpoint(config.checkpointPath);
  if (!state) {
    return;
  }
  const activeStatuses = state.status === STATUS.RUNNING || state.status === STATUS.RESUMED;
  if (activeStatuses && !isPidAlive(state.pid)) {
    state.status = STATUS.CRASHED;
    state.recovery.lastCrashReason = 'process_exit';
    saveCheckpoint(config.checkpointPath, state);
  }
}

function getIsRunning(state) {
  if (activeController) {
    return true;
  }
  if (!state) {
    return false;
  }
  return (state.status === STATUS.RUNNING || state.status === STATUS.RESUMED) && isPidAlive(state.pid);
}

app.get('/api/status', (_req, res) => {
  const state = loadCheckpoint(config.checkpointPath);
  const schedule = readJson(config.schedulePath, null);
  res.json(buildPublicStatus(state, {
    isRunning: getIsRunning(state),
    schedule
  }));
});

app.get('/api/logs', (req, res) => {
  const state = loadCheckpoint(config.checkpointPath);
  const result = readLogEntries({
    runsDir: config.runsDir,
    stateDir: config.stateDir,
    scope: String(req.query.scope || 'run'),
    logFileBase: state?.logFileBase || '',
    level: String(req.query.level || 'ALL'),
    limit: Number(req.query.limit || 200)
  });
  res.json(result);
});

app.get('/api/report', (_req, res) => {
  const state = loadCheckpoint(config.checkpointPath);
  const report = state?.testReport || readJson(config.morningReportJsonPath, createEmptyReport());
  const markdown = fs.existsSync(config.morningReportMdPath)
    ? fs.readFileSync(config.morningReportMdPath, 'utf8')
    : formatMarkdownReport(state || { testReport: report });
  res.json({ path: 'state/morning-report.md', report, markdown });
});

app.post('/api/start', (req, res) => {
  const existing = loadCheckpoint(config.checkpointPath);
  if (getIsRunning(existing)) {
    return res.status(409).json({ error: 'Night Shift is already running.' });
  }
  const repoUrl = String(req.body?.repoUrl || '').trim();
  if (!isValidGitHubUrl(repoUrl)) {
    return res.status(400).json({ error: 'Invalid GitHub HTTPS URL.' });
  }
  const hasSteps = existing && Array.isArray(existing.steps) && existing.steps.length > 0;
  if (hasSteps && repoUrl && repoUrl !== existing.repoUrl) {
    return res.status(409).json({
      error: `Active checkpoint targets ${existing.targetLabel || './target-app'}. Click Reset before switching repos.`
    });
  }

  activeController = new AbortController();
  activePromise = runShift({ config, repoUrl, signal: activeController.signal, stayActive: true })
    .catch((err) => {
      console.error(`[server] Shift failed: ${err.message}`);
      const current = loadCheckpoint(config.checkpointPath);
      if (current) {
        current.status = STATUS.CRASHED;
        current.phase = 'idle';
        current.recovery.lastCrashReason = err.message;
        saveCheckpoint(config.checkpointPath, current);
      }
    })
    .finally(() => {
      activeController = null;
      activePromise = null;
    });

  return res.status(202).json({ ok: true, mode: 'nightshift', repoUrl: repoUrl || './target-app' });
});

app.post('/api/stop', async (_req, res) => {
  try {
    const state = loadCheckpoint(config.checkpointPath);
    if (activeController) {
      activeController.abort();
      if (activePromise) {
        let timerId;
        const timeoutPromise = new Promise((resolve) => {
          timerId = setTimeout(resolve, 2500);
        });
        try {
          await Promise.race([activePromise, timeoutPromise]);
        } finally {
          clearTimeout(timerId);
        }
      }
      return res.json({ ok: true, status: 'stopped' });
    }
    if (state && Number.isInteger(state.pid) && state.pid > 0 && isPidAlive(state.pid) && state.pid !== process.pid) {
      process.kill(state.pid, 'SIGTERM');
      return res.json({ ok: true, status: 'stopping_external' });
    }
    return res.json({ ok: true, status: 'idle' });
  } catch (err) {
    console.error(`[server] Stop handler failed: ${err.message}`);
    return res.status(500).json({ error: 'Failed to stop Night Shift.' });
  }
});

app.post('/api/reset', (_req, res) => {
  const state = loadCheckpoint(config.checkpointPath);
  if (getIsRunning(state)) {
    return res.status(409).json({ error: 'Stop the active shift before resetting.' });
  }
  resetCheckpoint(config.checkpointPath);
  removeIfExists(config.morningReportJsonPath);
  removeIfExists(config.morningReportMdPath);
  restoreDemoTarget(config.defaultRepoPath);
  return res.json({ ok: true, status: 'reset' });
});

markStaleCrashOnBoot();

app.listen(config.port, config.host, () => {
  console.log(`[server] Night Shift dashboard listening on http://${config.host}:${config.port}`);
});
