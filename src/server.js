import express from 'express';
import { config } from './config.js';
import { runContinuousShift, runShift } from './runner/shift-runner.js';
import {
  STATUS,
  buildPublicStatus,
  loadCheckpoint,
  resetCheckpoint,
  saveCheckpoint
} from './state/checkpoint.js';
import { isPidAlive, readJson } from './utils/fs-safe.js';
import { readLogEntries } from './utils/logger.js';
import { isValidGitHubUrl, restoreDemoTarget } from './utils/repo.js';

const app = express();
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
    shiftDurationHours: config.shiftDurationHours,
    schedule
  }));
});

app.get('/api/logs', (req, res) => {
  const state = loadCheckpoint(config.checkpointPath);
  const result = readLogEntries({
    runsDir: config.runsDir,
    logFileBase: state?.logFileBase || '',
    level: String(req.query.level || 'ALL'),
    limit: Number(req.query.limit || 200)
  });
  res.json(result);
});

app.post('/api/start', (req, res) => {
  const existing = loadCheckpoint(config.checkpointPath);
  if (getIsRunning(existing)) {
    return res.status(409).json({ error: 'A shift is already running.' });
  }
  const repoUrl = String(req.body?.repoUrl || '').trim();
  if (!isValidGitHubUrl(repoUrl)) {
    return res.status(400).json({ error: 'Invalid GitHub HTTPS URL.' });
  }

  const loop = Boolean(req.body?.loop);
  activeController = new AbortController();
  const runner = loop
    ? runContinuousShift({ config, repoUrl, signal: activeController.signal })
    : runShift({ config, repoUrl, signal: activeController.signal });

  activePromise = runner
    .catch((err) => {
      console.error(`[server] Shift failed: ${err.message}`);
      const current = loadCheckpoint(config.checkpointPath);
      if (current && current.status !== STATUS.COMPLETED) {
        current.status = STATUS.CRASHED;
        current.recovery.lastCrashReason = err.message;
        saveCheckpoint(config.checkpointPath, current);
      }
    })
    .finally(() => {
      activeController = null;
      activePromise = null;
    });

  return res.status(202).json({ ok: true, mode: loop ? 'loop' : 'single', repoUrl: repoUrl || './target-app' });
});

app.post('/api/stop', async (_req, res) => {
  const state = loadCheckpoint(config.checkpointPath);
  if (activeController) {
    activeController.abort();
    if (activePromise) {
      await Promise.race([activePromise, new Promise((resolve) => setTimeout(resolve, 2500))]);
    }
    return res.json({ ok: true, status: 'stopped' });
  }
  if (state && isPidAlive(state.pid) && state.pid !== process.pid) {
    process.kill(state.pid, 'SIGTERM');
    return res.json({ ok: true, status: 'stopping_external' });
  }
  return res.json({ ok: true, status: 'idle' });
});

app.post('/api/reset', (_req, res) => {
  const state = loadCheckpoint(config.checkpointPath);
  if (getIsRunning(state)) {
    return res.status(409).json({ error: 'Stop the active shift before resetting.' });
  }
  resetCheckpoint(config.checkpointPath);
  restoreDemoTarget(config.defaultRepoPath);
  return res.json({ ok: true, status: 'reset' });
});

markStaleCrashOnBoot();

app.listen(config.port, config.host, () => {
  console.log(`[server] Night Shift dashboard listening on http://${config.host}:${config.port}`);
});
