# Night Shift — Complete Project Blueprint (WeMakeDevs Night Shift Hackathon)

A crash-safe, two-agent overnight maintenance runtime built on **Future AGI Omega** (`@future-agi/omega-core`, `@future-agi/omega-sdk`, `@future-agi/omega-memory`) with a minimalist Swiss-inspired Morning Report & Live Operations Dashboard.

Modeled on `github.com/future-agi/omega`:
- `examples/cookbook/39-crash-safe-workflow` — durable workflow graph, round-by-round checkpointing, crash recovery.
- `examples/cookbook/41-nightly-scheduled-agent` — idempotent due-window scheduling with persistent run ledger.

> **Prerequisite:** Node.js **`>= 22.18.0`** (required by `@future-agi/omega-core` for native `node:sqlite`).
> **Package Rule:** Only install from the `@future-agi` scope. Never install anything from `@omega`.

---

## Folder Tree

```text
night-shift/
├── .env.example
├── .gitignore
├── package.json
├── sonar-project.properties
├── README.md
├── src/
│   ├── config.js
│   ├── server.js
│   ├── worker.js
│   ├── schedule.js
│   ├── utils/
│   │   ├── fs-safe.js
│   │   ├── logger.js
│   │   └── repo.js
│   ├── state/
│   │   ├── checkpoint.js
│   │   └── planner.js
│   ├── omega/
│   │   ├── adapter.js
│   │   └── workflow.js
│   ├── agents/
│   │   ├── dependency-updater.js
│   │   └── flaky-test-guard.js
│   └── runner/
│       └── shift-runner.js
├── public/
│   ├── index.html
│   ├── styles/
│   │   ├── tokens.css
│   │   ├── layout.css
│   │   └── components.css
│   └── js/
│       ├── api.js
│       ├── format.js
│       ├── render-kpis.js
│       ├── render-pipeline.js
│       ├── render-logs.js
│       ├── render-attention.js
│       └── app.js
├── target-app/
│   ├── package.json
│   ├── night-shift.plan.json
│   ├── deps-manifest.json
│   ├── src/
│   │   ├── calculator.js
│   │   └── token-cache.js
│   └── tests/
│       ├── calculator.test.js
│       └── token-cache.test.js
└── tests/
    └── checkpoint.test.js
```

## Exact Install Command

```bash
npm install @future-agi/omega-core @future-agi/omega-sdk @future-agi/omega-memory express@^4.21.2
```

---

### File: .env.example

```env
# Server binding
HOST=127.0.0.1
PORT=3000

# Shift timing (defaults: 6-hour overnight window, 2.5s step delay for easy demos)
NIGHT_SHIFT_DURATION_HOURS=6
STEP_DELAY_MS=2500
LOOP_INTERVAL_MS=60000
FLAKY_TEST_RUNS=3
SCHEDULE_WINDOW_MINUTES=360

# Execution mode: auto | demo | live
NIGHT_SHIFT_MODE=auto

# Optional default target GitHub HTTPS URL (blank uses ./target-app)
TARGET_REPO_URL=

# Optional Omega / Future AGI keys (leave blank for keyless local execution)
OMEGA_MEMORY=true
OMEGA_STORE_ENCRYPTION=off
FI_API_KEY=
FI_SECRET_KEY=
FI_BASE_URL=
OPENAI_API_KEY=
```

---

### File: .gitignore

```gitignore
node_modules/
.env
state/
runs/
.omega/
repos/
target-app/.backups/
.night-shift-backups/
*.tmp
```

---

### File: package.json

```json
{
  "name": "night-shift",
  "version": "1.0.0",
  "description": "Crash-safe two-agent overnight maintenance team built on Future AGI Omega.",
  "type": "module",
  "private": true,
  "engines": {
    "node": ">=22.18.0"
  },
  "scripts": {
    "start": "node src/server.js",
    "shift": "node src/worker.js",
    "shift:loop": "node src/worker.js --loop",
    "schedule": "node src/schedule.js",
    "schedule:once": "node src/schedule.js --once",
    "reset": "node src/worker.js --reset",
    "test": "node --test tests/checkpoint.test.js",
    "test:target": "node --test target-app/tests/calculator.test.js target-app/tests/token-cache.test.js"
  },
  "dependencies": {
    "@future-agi/omega-core": "latest",
    "@future-agi/omega-memory": "latest",
    "@future-agi/omega-sdk": "latest",
    "express": "^4.21.2"
  }
}
```

---

### File: sonar-project.properties

```properties
sonar.projectKey=night-shift-hackathon
sonar.projectName=Night Shift
sonar.sources=src,public
sonar.tests=tests
sonar.exclusions=node_modules/**,state/**,runs/**,.omega/**,repos/**,target-app/**
sonar.sourceEncoding=UTF-8
```

---

### File: README.md

````markdown
# Night Shift

Crash-safe, two-agent overnight maintenance team built on **Future AGI Omega** for the **WeMakeDevs Night Shift Hackathon**.

## Agents

- **Agent 1 (Dependency Updater):** Scans outdated packages (or `./target-app/night-shift.plan.json` in local demo mode), backs up state, updates one package at a time, and records each step to disk.
- **Agent 2 (Flaky Test Guard):** Runs the test suite repeatedly after each update. Passes clean updates, detects and patches flaky tests with minimal fixes, and cleanly rolls back persistent failures.

## Prerequisites

- Node.js `>= 22.18.0`
- npm `>= 10`

## Setup

```bash
cp .env.example .env
npm install @future-agi/omega-core @future-agi/omega-sdk @future-agi/omega-memory express@^4.21.2
```

## Run Modes

1. **Dashboard + Live Controls (recommended):**
   ```bash
   npm start
   ```
   Open `http://127.0.0.1:3000`. Leave Target Repo URL blank to use `./target-app`, or paste a public GitHub HTTPS URL (`https://github.com/owner/repo`).

2. **CLI Single Shift (auto-resumes on restart):**
   ```bash
   npm run shift
   ```

3. **6-Hour Unattended Loop / Nightly Schedule:**
   ```bash
   npm run shift:loop
   npm run schedule
   npm run schedule:once
   ```

## Pull-the-Plug Crash Recovery Demo

1. Start a shift (`npm run shift` or click **Start / Resume Shift** in the dashboard).
2. Wait until Step 2 or Step 3 completes (each step checkpoints atomically with `fsync` + `rename` to `state/checkpoint.json`).
3. Kill the process abruptly (`Ctrl+C` or `kill -9 <pid>`).
4. Restart (`npm run shift` or `npm start` and click **Start / Resume Shift**).
5. Observe `CHECKPOINT` in `runs/night-shift-*.log` and the dashboard KPI card: **Resumed from step 4/6**. Completed steps are skipped automatically.

## Verification

```bash
npm test
npm run test:target
npm run reset
```

## Architecture Notes

- `state/checkpoint.json`: Atomic crash-safe workflow state.
- `state/schedule.json`: Idempotent due-window schedule ledger (cookbook #41 pattern).
- `runs/night-shift-<ts>.log` and `.jsonl`: Human-readable and structured event logs.
- `.omega/memory.json` and `.omega/runs.sqlite`: Omega memory & durable run stores (gracefully falls back to file-atomic mode if unavailable).
- Set `NIGHT_SHIFT_MODE=live` with a GitHub repo URL to execute real `npm outdated` / `npm install` / `npm test` commands.
````

---

### File: src/config.js

```js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SRC_DIR, '..');

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) {
    return;
  }
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = line.slice(0, eqIndex).trim();
    const value = line.slice(eqIndex + 1).trim();
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function parseNumber(raw, fallback, minValue) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < minValue) {
    return fallback;
  }
  return num;
}

function parseMode(raw) {
  const normalized = String(raw || 'auto').toLowerCase();
  if (normalized === 'demo' || normalized === 'live') {
    return normalized;
  }
  return 'auto';
}

export function loadConfig() {
  loadEnvFile(path.join(ROOT_DIR, '.env'));

  const stateDir = path.join(ROOT_DIR, 'state');
  return {
    rootDir: ROOT_DIR,
    host: process.env.HOST || '127.0.0.1',
    port: parseNumber(process.env.PORT, 3000, 1),
    defaultRepoPath: path.join(ROOT_DIR, 'target-app'),
    reposDir: path.join(ROOT_DIR, 'repos'),
    stateDir,
    checkpointPath: path.join(stateDir, 'checkpoint.json'),
    schedulePath: path.join(stateDir, 'schedule.json'),
    runsDir: path.join(ROOT_DIR, 'runs'),
    omegaDir: path.join(ROOT_DIR, '.omega'),
    publicDir: path.join(ROOT_DIR, 'public'),
    shiftDurationHours: parseNumber(process.env.NIGHT_SHIFT_DURATION_HOURS, 6, 0.01),
    stepDelayMs: parseNumber(process.env.STEP_DELAY_MS, 2500, 0),
    loopIntervalMs: parseNumber(process.env.LOOP_INTERVAL_MS, 60000, 1000),
    flakyTestRuns: Math.min(10, Math.floor(parseNumber(process.env.FLAKY_TEST_RUNS, 3, 1))),
    scheduleWindowMinutes: parseNumber(process.env.SCHEDULE_WINDOW_MINUTES, 360, 1),
    mode: parseMode(process.env.NIGHT_SHIFT_MODE),
    defaultRepoUrl: (process.env.TARGET_REPO_URL || '').trim(),
    omegaMemoryEnabled: process.env.OMEGA_MEMORY !== 'false'
  };
}

export const config = loadConfig();
```

---

### File: src/utils/fs-safe.js

```js
import fs from 'node:fs';
import path from 'node:path';

export function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

export function readJson(filePath, fallback = null) {
  if (!fs.existsSync(filePath)) {
    return fallback;
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  try {
    return JSON.parse(raw);
  } catch (err) {
    console.warn(`[fs-safe] Corrupt JSON at ${filePath}: ${err.message}`);
    return fallback;
  }
}

function renameWithRetry(srcPath, destPath) {
  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      fs.renameSync(srcPath, destPath);
      return;
    } catch (err) {
      lastErr = err;
      if (err.code !== 'EPERM' && err.code !== 'EBUSY') {
        throw err;
      }
    }
  }
  throw lastErr;
}

export function writeJsonAtomic(filePath, data) {
  ensureDir(path.dirname(filePath));
  const payload = JSON.stringify(data, null, 2) + '\n';
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  const fd = fs.openSync(tmpPath, 'w');
  try {
    fs.writeFileSync(fd, payload, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  renameWithRetry(tmpPath, filePath);
}

export function copyFileSafe(srcPath, destPath) {
  ensureDir(path.dirname(destPath));
  fs.copyFileSync(srcPath, destPath);
}

export function removeIfExists(filePath) {
  fs.rmSync(filePath, { force: true });
}

export function timestampSlug(date = new Date()) {
  return date.toISOString().replaceAll(':', '-').replace(/\.\d{3}Z$/, 'Z');
}

export function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

export function sleep(ms, signal) {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    if (!signal) {
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });
  });
}
```

---

### File: src/utils/logger.js

```js
import fs from 'node:fs';
import path from 'node:path';
import { ensureDir, timestampSlug } from './fs-safe.js';

const VALID_LEVELS = new Set(['INFO', 'CHECKPOINT', 'WARN', 'ERROR']);

export function createRunLogger({ runsDir, logFileBase, silent = false }) {
  ensureDir(runsDir);
  const baseName = logFileBase || `night-shift-${timestampSlug()}`;
  const textPath = path.join(runsDir, `${baseName}.log`);
  const jsonlPath = path.join(runsDir, `${baseName}.jsonl`);

  function write(level, message, meta = {}, source = 'runner') {
    const normalized = VALID_LEVELS.has(level) ? level : 'INFO';
    const ts = new Date().toISOString();
    const textLine = `[${ts}] [${normalized}] [${source}] ${message}`;
    const event = { ts, level: normalized, source, message, meta };

    fs.appendFileSync(textPath, `${textLine}\n`, 'utf8');
    fs.appendFileSync(jsonlPath, `${JSON.stringify(event)}\n`, 'utf8');
    if (!silent) {
      console.log(textLine);
    }
    return event;
  }

  return {
    getBaseName: () => baseName,
    getPaths: () => ({ textPath, jsonlPath }),
    info: (msg, meta, src) => write('INFO', msg, meta, src),
    checkpoint: (msg, meta, src) => write('CHECKPOINT', msg, meta, src),
    warn: (msg, meta, src) => write('WARN', msg, meta, src),
    error: (msg, meta, src) => write('ERROR', msg, meta, src)
  };
}

export function findLatestLogBase(runsDir) {
  if (!fs.existsSync(runsDir)) {
    return '';
  }
  const files = fs.readdirSync(runsDir)
    .filter((name) => name.startsWith('night-shift-') && name.endsWith('.jsonl'))
    .sort();
  if (files.length === 0) {
    return '';
  }
  return files[files.length - 1].replace(/\.jsonl$/, '');
}

export function readLogEntries({ runsDir, logFileBase, level = 'ALL', limit = 200 }) {
  const baseName = logFileBase || findLatestLogBase(runsDir);
  if (!baseName) {
    return { logFile: '', entries: [] };
  }
  const safeBase = path.basename(baseName);
  const jsonlPath = path.join(runsDir, `${safeBase}.jsonl`);
  if (!fs.existsSync(jsonlPath)) {
    return { logFile: `${safeBase}.log`, entries: [] };
  }

  const wantedLevel = String(level || 'ALL').toUpperCase();
  const maxItems = Math.max(1, Math.min(1000, Number(limit) || 200));
  const rawLines = fs.readFileSync(jsonlPath, 'utf8').split(/\r?\n/);
  const parsed = [];

  for (const line of rawLines) {
    if (!line.trim()) {
      continue;
    }
    try {
      const entry = JSON.parse(line);
      if (wantedLevel === 'ALL' || entry.level === wantedLevel) {
        parsed.push(entry);
      }
    } catch (err) {
      console.warn(`[logger] Skipped malformed log line: ${err.message}`);
    }
  }
  return {
    logFile: `${safeBase}.log`,
    entries: parsed.slice(-maxItems)
  };
}
```

---

### File: src/utils/repo.js

```js
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { ensureDir, readJson, removeIfExists, writeJsonAtomic } from './fs-safe.js';

const execFileAsync = promisify(execFile);
const GITHUB_URL_RE = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?$/;
const SAFE_PKG_SPEC_RE = /^(?:@[A-Za-z0-9_.-]+\/)?[A-Za-z0-9_.-]+@[0-9A-Za-z.+-]+$/;

export function isValidGitHubUrl(url) {
  if (!url || !url.trim()) {
    return true;
  }
  return GITHUB_URL_RE.test(url.trim());
}

export function isSafePackageSpec(spec) {
  return SAFE_PKG_SPEC_RE.test(spec);
}

export async function execCmd(bin, args, options = {}) {
  try {
    const result = await execFileAsync(bin, args, {
      cwd: options.cwd,
      env: options.env || process.env,
      timeout: options.timeoutMs || 120000,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true
    });
    return { ok: true, code: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (err) {
    return {
      ok: false,
      code: typeof err.code === 'number' ? err.code : 1,
      stdout: String(err.stdout || ''),
      stderr: String(err.stderr || err.message || '')
    };
  }
}

export async function execNpm(args, options = {}) {
  const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  if (fs.existsSync(npmCli)) {
    return execCmd(process.execPath, [npmCli, ...args], options);
  }
  return execCmd('npm', args, options);
}

function repoSlugFromUrl(cleanUrl) {
  const trimmed = cleanUrl.replace(/\.git$/, '');
  const parts = trimmed.split('/').slice(-2);
  return `${parts[0]}-${parts[1]}`.replace(/[^A-Za-z0-9_.-]/g, '_');
}

export async function resolveTargetRepo({ repoUrl, defaultRepoPath, reposDir, mode, logger }) {
  const cleanUrl = (repoUrl || '').trim();
  if (!cleanUrl) {
    const isDemo = mode !== 'live';
    return { path: defaultRepoPath, label: './target-app', repoUrl: '', isDemo };
  }
  if (!isValidGitHubUrl(cleanUrl)) {
    throw new Error('Target Repo URL must be a valid https://github.com/owner/repo URL.');
  }

  ensureDir(reposDir);
  const slug = repoSlugFromUrl(cleanUrl);
  const targetDir = path.resolve(reposDir, slug);
  const rootPrefix = `${path.resolve(reposDir)}${path.sep}`;
  if (!targetDir.startsWith(rootPrefix)) {
    throw new Error('Resolved repository path escaped the workspace directory.');
  }

  if (!fs.existsSync(path.join(targetDir, '.git'))) {
    logger.info(`Cloning target repository ${cleanUrl}`, { targetDir }, 'runner');
    const cloneRes = await execCmd('git', ['clone', '--depth', '1', cleanUrl, targetDir]);
    if (!cloneRes.ok) {
      throw new Error(`git clone failed: ${cloneRes.stderr.trim()}`);
    }
  }
  return { path: targetDir, label: slug, repoUrl: cleanUrl, isDemo: false };
}

export function readRepoPackageJson(repoPath) {
  return readJson(path.join(repoPath, 'package.json'), { name: 'unknown', scripts: {}, dependencies: {} });
}

export function restoreDemoTarget(defaultRepoPath) {
  const manifestPath = path.join(defaultRepoPath, 'deps-manifest.json');
  const planPath = path.join(defaultRepoPath, 'night-shift.plan.json');
  const plan = readJson(planPath, null);
  if (plan && Array.isArray(plan.updates)) {
    const packages = {};
    for (const item of plan.updates) {
      packages[item.pkg] = item.fromVersion;
    }
    writeJsonAtomic(manifestPath, { lastUpdated: null, packages });
  }

  const cachePath = path.join(defaultRepoPath, 'src', 'token-cache.js');
  if (fs.existsSync(cachePath)) {
    const source = fs.readFileSync(cachePath, 'utf8');
    const resetSource = source.replace(/DEFAULT_SKEW_MS = \d+;/, 'DEFAULT_SKEW_MS = 0;');
    fs.writeFileSync(cachePath, resetSource, 'utf8');
  }
  removeIfExists(path.join(defaultRepoPath, '.backups', 'deps-manifest.json.bak'));
}
```

---

### File: src/state/checkpoint.js

```js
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

export function addAttentionItem(state, item) {
  const existingIdx = state.attention.findIndex((entry) => entry.id === item.id);
  if (existingIdx >= 0) {
    state.attention[existingIdx] = item;
    return state;
  }
  state.attention.unshift(item);
  return state;
}

export function buildPublicStatus(state, { isRunning, shiftDurationHours, schedule }) {
  const targetDurationMs = Math.round(shiftDurationHours * 60 * 60 * 1000);
  if (!state) {
    return {
      isRunning: false,
      status: STATUS.IDLE,
      targetLabel: './target-app',
      repoUrl: '',
      logFileBase: '',
      elapsedMs: 0,
      targetDurationMs,
      shiftProgressPct: 0,
      completedSteps: 0,
      totalSteps: 0,
      recovery: { count: 0, resumedFromStep: null, lastResumedAt: null, lastCrashReason: null },
      metrics: { packagesChecked: 0, packagesUpdated: 0, packagesRolledBack: 0, flakyDetected: 0, flakyFixed: 0, cyclesCompleted: 0 },
      steps: [],
      attention: [],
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
  const shiftProgressPct = Math.min(100, Number(((effectiveElapsed / targetDurationMs) * 100).toFixed(2)));

  return {
    ...state,
    elapsedMs: effectiveElapsed,
    isRunning,
    completedSteps,
    targetDurationMs,
    shiftProgressPct,
    schedule: schedule || null
  };
}
```

---

### File: src/state/planner.js

```js
import path from 'node:path';
import { readJson } from '../utils/fs-safe.js';
import { execNpm } from '../utils/repo.js';

function createStepPair(entry, pairIndex) {
  const slug = entry.pkg.replace(/[^A-Za-z0-9_-]/g, '-').toLowerCase();
  const baseIndex = pairIndex * 2;
  const updateStep = {
    id: `update-${slug}`,
    index: baseIndex,
    agent: 'agent1',
    agentLabel: 'Dependency Updater',
    kind: 'update',
    title: `Update ${entry.pkg}`,
    pkg: entry.pkg,
    fromVersion: entry.fromVersion,
    toVersion: entry.toVersion,
    behavior: entry.behavior || 'live',
    status: 'pending',
    attempts: 0,
    summary: '',
    startedAt: null,
    finishedAt: null,
    durationMs: null
  };
  const verifyStep = {
    id: `verify-${slug}`,
    index: baseIndex + 1,
    agent: 'agent2',
    agentLabel: 'Flaky Test Guard',
    kind: 'verify',
    title: `Verify ${entry.pkg}`,
    pkg: entry.pkg,
    fromVersion: entry.fromVersion,
    toVersion: entry.toVersion,
    behavior: entry.behavior || 'live',
    status: 'pending',
    attempts: 0,
    summary: '',
    startedAt: null,
    finishedAt: null,
    durationMs: null
  };
  return [updateStep, verifyStep];
}

function parseOutdatedJson(stdout) {
  const trimmed = String(stdout || '').trim();
  if (!trimmed) {
    return [];
  }
  try {
    const data = JSON.parse(trimmed);
    return Object.entries(data).slice(0, 5).map(([pkg, info]) => ({
      pkg,
      fromVersion: info.current || '0.0.0',
      toVersion: info.wanted || info.latest || info.current || '0.0.0',
      behavior: 'live'
    }));
  } catch (err) {
    console.warn(`[planner] Failed to parse npm outdated JSON: ${err.message}`);
    return [];
  }
}

export async function buildMaintenancePlan({ repoInfo, logger }) {
  let updates = [];

  if (repoInfo.isDemo) {
    const planPath = path.join(repoInfo.path, 'night-shift.plan.json');
    const demoPlan = readJson(planPath, { updates: [] });
    updates = Array.isArray(demoPlan.updates) ? demoPlan.updates : [];
    logger.info(`Loaded ${updates.length} planned updates from local demo manifest`, { label: repoInfo.label }, 'agent1');
  } else {
    logger.info(`Scanning outdated npm packages in ${repoInfo.label}`, {}, 'agent1');
    const res = await execNpm(['outdated', '--json'], { cwd: repoInfo.path, timeoutMs: 60000 });
    updates = parseOutdatedJson(res.stdout);
    if (updates.length === 0) {
      logger.warn('No outdated packages detected; scheduling baseline health check', {}, 'agent1');
      updates = [{ pkg: 'baseline-suite', fromVersion: 'current', toVersion: 'current', behavior: 'baseline' }];
    }
  }

  const steps = [];
  updates.forEach((entry, idx) => {
    const [updateStep, verifyStep] = createStepPair(entry, idx);
    steps.push(updateStep, verifyStep);
  });
  return steps;
}
```

---

### File: src/omega/adapter.js

```js
import path from 'node:path';
import * as omegaCore from '@future-agi/omega-core';
import * as omegaMemory from '@future-agi/omega-memory';
import * as omegaSdk from '@future-agi/omega-sdk';
import { ensureDir } from '../utils/fs-safe.js';

function initMemoryStore(omegaDir, logger, enabled) {
  if (!enabled) {
    return null;
  }
  const { FileMemoryStore, InMemoryMemoryStore } = omegaMemory;
  const memoryFile = path.join(omegaDir, 'memory.json');

  if (typeof FileMemoryStore === 'function') {
    try {
      return new FileMemoryStore(memoryFile, { lexical: true, encryption: false });
    } catch (err) {
      logger.warn(`FileMemoryStore init failed (${err.message}); falling back to InMemoryMemoryStore`, {}, 'omega');
    }
  }
  if (typeof InMemoryMemoryStore === 'function') {
    return new InMemoryMemoryStore();
  }
  return null;
}

async function initDurableStore(omegaDir, logger) {
  const { SqliteDurableRunStore } = omegaCore;
  if (!SqliteDurableRunStore || typeof SqliteDurableRunStore.open !== 'function') {
    return { store: null, kind: 'file-atomic' };
  }
  try {
    const dbPath = path.join(omegaDir, 'runs.sqlite');
    const store = await SqliteDurableRunStore.open(dbPath);
    return { store, kind: 'sqlite+file-atomic' };
  } catch (err) {
    logger.warn(`SqliteDurableRunStore unavailable (${err.message}); using atomic JSON checkpoints`, {}, 'omega');
    return { store: null, kind: 'file-atomic' };
  }
}

function wrapWithTraced(fn, logger) {
  const { traced } = omegaSdk;
  if (typeof traced !== 'function') {
    return fn;
  }
  try {
    const wrapped = traced(fn);
    return typeof wrapped === 'function' ? wrapped : fn;
  } catch (err) {
    logger.warn(`SDK traced() wrapper skipped: ${err.message}`, {}, 'omega');
    return fn;
  }
}

export async function createOmegaBridge({ omegaDir, logger, memoryEnabled = true }) {
  ensureDir(omegaDir);
  const memoryStore = initMemoryStore(omegaDir, logger, memoryEnabled);
  const durable = await initDurableStore(omegaDir, logger);
  let recordsWritten = 0;

  async function recordMemory({ kind = 'procedural', content, tags = [] }) {
    if (!memoryStore || typeof memoryStore.put !== 'function') {
      return false;
    }
    try {
      await memoryStore.put({
        scope: 'workspace',
        ownerId: 'night-shift',
        kind,
        content,
        tags
      });
      recordsWritten += 1;
      return true;
    } catch (err) {
      logger.warn(`Omega memory write skipped: ${err.message}`, {}, 'omega');
      return false;
    }
  }

  async function traceSpan(label, fn) {
    const run = wrapWithTraced(fn, logger);
    return run(label);
  }

  async function close() {
    if (durable.store && typeof durable.store.close === 'function') {
      try {
        await durable.store.close();
      } catch (err) {
        logger.warn(`Omega durable store close warning: ${err.message}`, {}, 'omega');
      }
    }
  }

  return {
    core: omegaCore,
    sdk: omegaSdk,
    durableStoreKind: durable.kind,
    getMemoryCount: () => recordsWritten,
    recordMemory,
    traceSpan,
    close
  };
}
```

---

### File: src/omega/workflow.js

```js
export function buildNightShiftWorkflow({ omega, steps, logger }) {
  const { defineWorkflow, inputStep, toolStep, outputStep, workflowEdge, tool } = omega.core;
  const hasBuilders = [defineWorkflow, inputStep, toolStep, outputStep, workflowEdge, tool]
    .every((fn) => typeof fn === 'function');

  if (!hasBuilders) {
    logger.warn('Omega workflow builders unavailable; executing durable linear plan directly', {}, 'omega');
    return { nativeGraph: false, name: 'night-shift-maintenance', stepIds: steps.map((s) => s.id) };
  }

  try {
    const workflowSteps = [inputStep()];
    const edges = [];
    let prevId = 'input';

    for (const step of steps) {
      const nodeTool = tool({
        name: step.agent === 'agent1' ? 'update_dependency' : 'verify_flaky_tests',
        description: step.title,
        inputSchema: { stepId: 'string' },
        execute: ({ stepId }) => ({ ok: true, stepId, pkg: step.pkg })
      });
      workflowSteps.push(toolStep(step.id, nodeTool));
      edges.push(workflowEdge(prevId, step.id));
      prevId = step.id;
    }

    workflowSteps.push(outputStep('done'));
    edges.push(workflowEdge(prevId, 'done'));

    const graph = defineWorkflow({
      name: 'night-shift-maintenance',
      outputNodeId: 'done',
      steps: workflowSteps,
      edges
    });

    logger.info(`Registered Omega workflow graph (${steps.length} steps)`, {}, 'omega');
    return { nativeGraph: true, name: 'night-shift-maintenance', graph, stepIds: steps.map((s) => s.id) };
  } catch (err) {
    logger.warn(`Omega defineWorkflow fallback (${err.message}); continuing with atomic runner`, {}, 'omega');
    return { nativeGraph: false, name: 'night-shift-maintenance', stepIds: steps.map((s) => s.id) };
  }
}
```

---

### File: src/agents/dependency-updater.js

```js
import fs from 'node:fs';
import path from 'node:path';
import { copyFileSafe, readJson, writeJsonAtomic } from '../utils/fs-safe.js';
import { execNpm, isSafePackageSpec } from '../utils/repo.js';

function backupLiveFiles(repoPath) {
  const backupDir = path.join(repoPath, '.night-shift-backups');
  const pkgPath = path.join(repoPath, 'package.json');
  const lockPath = path.join(repoPath, 'package-lock.json');

  if (fs.existsSync(pkgPath)) {
    copyFileSafe(pkgPath, path.join(backupDir, 'package.json.bak'));
  }
  if (fs.existsSync(lockPath)) {
    copyFileSafe(lockPath, path.join(backupDir, 'package-lock.json.bak'));
  }
  return backupDir;
}

function restoreLiveFiles(repoPath) {
  const backupDir = path.join(repoPath, '.night-shift-backups');
  const pkgBak = path.join(backupDir, 'package.json.bak');
  const lockBak = path.join(backupDir, 'package-lock.json.bak');

  if (fs.existsSync(pkgBak)) {
    copyFileSafe(pkgBak, path.join(repoPath, 'package.json'));
  }
  if (fs.existsSync(lockBak)) {
    copyFileSafe(lockBak, path.join(repoPath, 'package-lock.json'));
  }
}

async function runDemoUpdate({ step, repoInfo, logger, omega }) {
  const manifestPath = path.join(repoInfo.path, 'deps-manifest.json');
  const backupPath = path.join(repoInfo.path, '.backups', 'deps-manifest.json.bak');

  copyFileSafe(manifestPath, backupPath);
  const manifest = readJson(manifestPath, { lastUpdated: null, packages: {} });
  manifest.packages[step.pkg] = step.toVersion;
  manifest.lastUpdated = step.pkg;
  writeJsonAtomic(manifestPath, manifest);

  const summary = `Updated ${step.pkg} (${step.fromVersion} -> ${step.toVersion})`;
  logger.info(summary, { pkg: step.pkg, backupPath }, 'agent1');
  await omega.recordMemory({
    kind: 'episodic',
    content: summary,
    tags: ['agent1', 'dependency-update', step.pkg]
  });

  return {
    status: 'completed',
    summary,
    metricsDelta: { packagesChecked: 1, packagesUpdated: 1 }
  };
}

export async function runDependencyUpdate({ step, repoInfo, logger, omega }) {
  if (step.behavior === 'baseline') {
    const summary = 'No outdated packages; baseline check queued for Agent 2';
    logger.info(summary, {}, 'agent1');
    return { status: 'completed', summary, metricsDelta: { packagesChecked: 1 } };
  }

  if (repoInfo.isDemo) {
    return runDemoUpdate({ step, repoInfo, logger, omega });
  }

  const spec = `${step.pkg}@${step.toVersion}`;
  if (!isSafePackageSpec(spec)) {
    const reason = `Rejected unsafe package specification: ${spec}`;
    logger.error(reason, { pkg: step.pkg }, 'agent1');
    return {
      status: 'rolled_back',
      summary: reason,
      metricsDelta: { packagesChecked: 1, packagesRolledBack: 1 },
      attention: {
        id: `rollback-${step.pkg}`,
        kind: 'rolled_back',
        title: `Blocked ${step.pkg}`,
        detail: reason
      }
    };
  }

  backupLiveFiles(repoInfo.path);
  logger.info(`Installing ${spec}`, { cwd: repoInfo.path }, 'agent1');
  const res = await execNpm(['install', '--save-exact', '--no-audit', '--no-fund', spec], {
    cwd: repoInfo.path,
    timeoutMs: 120000
  });

  if (!res.ok) {
    restoreLiveFiles(repoInfo.path);
    const summary = `Install failed for ${spec}; restored package.json`;
    logger.error(summary, { stderr: res.stderr.slice(0, 300) }, 'agent1');
    return {
      status: 'rolled_back',
      summary,
      metricsDelta: { packagesChecked: 1, packagesRolledBack: 1 },
      attention: {
        id: `rollback-${step.pkg}`,
        kind: 'rolled_back',
        title: `Rolled back ${step.pkg} (${step.toVersion})`,
        detail: 'npm install returned non-zero exit status.'
      }
    };
  }

  const summary = `Updated ${step.pkg} (${step.fromVersion} -> ${step.toVersion})`;
  logger.info(summary, { pkg: step.pkg }, 'agent1');
  await omega.recordMemory({
    kind: 'episodic',
    content: summary,
    tags: ['agent1', 'dependency-update', step.pkg]
  });
  return { status: 'completed', summary, metricsDelta: { packagesChecked: 1, packagesUpdated: 1 } };
}
```

---

### File: src/agents/flaky-test-guard.js

```js
import fs from 'node:fs';
import path from 'node:path';
import { copyFileSafe } from '../utils/fs-safe.js';
import { execCmd, execNpm } from '../utils/repo.js';

function listDemoTests(repoPath) {
  const testsDir = path.join(repoPath, 'tests');
  if (!fs.existsSync(testsDir)) {
    return [];
  }
  return fs.readdirSync(testsDir)
    .filter((file) => file.endsWith('.test.js'))
    .map((file) => path.join(testsDir, file));
}

async function runSuiteOnce({ repoInfo, step, attempt }) {
  const env = {
    ...process.env,
    NIGHT_SHIFT_ACTIVE_PKG: step.pkg,
    NIGHT_SHIFT_TEST_RUN: String(attempt)
  };
  if (repoInfo.isDemo) {
    const files = listDemoTests(repoInfo.path);
    return execCmd(process.execPath, ['--test', ...files], { cwd: repoInfo.path, env, timeoutMs: 30000 });
  }
  return execNpm(['test'], { cwd: repoInfo.path, env, timeoutMs: 120000 });
}

function rollbackTarget({ repoInfo }) {
  if (repoInfo.isDemo) {
    const bak = path.join(repoInfo.path, '.backups', 'deps-manifest.json.bak');
    if (fs.existsSync(bak)) {
      copyFileSafe(bak, path.join(repoInfo.path, 'deps-manifest.json'));
    }
    return;
  }
  const pkgBak = path.join(repoInfo.path, '.night-shift-backups', 'package.json.bak');
  const lockBak = path.join(repoInfo.path, '.night-shift-backups', 'package-lock.json.bak');
  if (fs.existsSync(pkgBak)) {
    copyFileSafe(pkgBak, path.join(repoInfo.path, 'package.json'));
  }
  if (fs.existsSync(lockBak)) {
    copyFileSafe(lockBak, path.join(repoInfo.path, 'package-lock.json'));
  }
}

function applyMinimalDemoFix(repoInfo, pkg) {
  if (!repoInfo.isDemo || pkg !== 'token-cache') {
    return false;
  }
  const targetFile = path.join(repoInfo.path, 'src', 'token-cache.js');
  if (!fs.existsSync(targetFile)) {
    return false;
  }
  const current = fs.readFileSync(targetFile, 'utf8');
  if (!current.includes('DEFAULT_SKEW_MS = 0;')) {
    return false;
  }
  const patched = current.replace('DEFAULT_SKEW_MS = 0;', 'DEFAULT_SKEW_MS = 250;');
  fs.writeFileSync(targetFile, patched, 'utf8');
  return true;
}

async function runAttempts({ repoInfo, step, totalRuns, logger, signal }) {
  const results = [];
  for (let attempt = 1; attempt <= totalRuns; attempt += 1) {
    if (signal?.aborted) {
      return { aborted: true, results };
    }
    const res = await runSuiteOnce({ repoInfo, step, attempt });
    results.push(res.ok);
    const label = res.ok ? 'PASS' : 'FAIL';
    logger.info(`Test run ${attempt}/${totalRuns} for ${step.pkg}: ${label}`, { pkg: step.pkg, attempt }, 'agent2');
  }
  return { aborted: false, results };
}

export async function runFlakyTestGuard({ step, repoInfo, flakyRuns, logger, omega, signal }) {
  const batch = await runAttempts({ repoInfo, step, totalRuns: flakyRuns, logger, signal });
  if (batch.aborted) {
    return { status: 'stopped', summary: 'Stopped during test verification', aborted: true };
  }

  const passedCount = batch.results.filter(Boolean).length;
  if (passedCount === batch.results.length) {
    const summary = `All ${flakyRuns}/${flakyRuns} test runs passed for ${step.pkg}`;
    logger.info(summary, { pkg: step.pkg }, 'agent2');
    return {
      status: 'completed',
      summary,
      metricsDelta: {},
      attention: {
        id: `pr-${step.pkg}`,
        kind: 'pr_ready',
        title: `Ready to merge: ${step.pkg} ${step.toVersion}`,
        detail: `Verified across ${flakyRuns} consecutive test runs.`
      }
    };
  }

  if (passedCount > 0) {
    logger.warn(`Flaky test detected after ${step.pkg} (${passedCount}/${flakyRuns} passed)`, { pkg: step.pkg }, 'agent2');
    const fixed = applyMinimalDemoFix(repoInfo, step.pkg);
    if (fixed) {
      const recheck = await runAttempts({ repoInfo, step, totalRuns: flakyRuns, logger, signal });
      const recheckPassed = !recheck.aborted && recheck.results.every(Boolean);
      if (recheckPassed) {
        const summary = `Patched flaky TTL skew (0 -> 250ms); ${flakyRuns}/${flakyRuns} green`;
        logger.info(summary, { pkg: step.pkg }, 'agent2');
        await omega.recordMemory({ kind: 'procedural', content: `${step.pkg}: ${summary}`, tags: ['agent2', 'flaky-fix'] });
        return {
          status: 'completed',
          summary,
          metricsDelta: { flakyDetected: 1, flakyFixed: 1 },
          attention: {
            id: `flaky-${step.pkg}`,
            kind: 'flaky_fixed',
            title: `Flaky fix applied: ${step.pkg}`,
            detail: 'Raised DEFAULT_SKEW_MS from 0 to 250ms in src/token-cache.js.'
          }
        };
      }
    }
    return {
      status: 'completed',
      summary: `Flaky test flagged (${passedCount}/${flakyRuns} passed); review required`,
      metricsDelta: { flakyDetected: 1 },
      attention: {
        id: `flaky-${step.pkg}`,
        kind: 'needs_review',
        title: `Flaky test detected: ${step.pkg}`,
        detail: `${passedCount}/${flakyRuns} runs passed; manual inspection advised.`
      }
    };
  }

  rollbackTarget({ repoInfo });
  const summary = `Deterministic failure (0/${flakyRuns} passed); rolled back ${step.pkg} to ${step.fromVersion}`;
  logger.error(summary, { pkg: step.pkg }, 'agent2');
  await omega.recordMemory({ kind: 'procedural', content: summary, tags: ['agent2', 'rollback', step.pkg] });
  return {
    status: 'rolled_back',
    summary,
    metricsDelta: { packagesRolledBack: 1, packagesUpdated: -1 },
    attention: {
      id: `rollback-${step.pkg}`,
      kind: 'rolled_back',
      title: `Rolled back ${step.pkg} (${step.toVersion})`,
      detail: `Failed all ${flakyRuns} test runs. Restored ${step.fromVersion}.`
    }
  };
}
```

---

### File: src/runner/shift-runner.js

```js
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
```

---

### File: src/worker.js

```js
import { config } from './config.js';
import { runContinuousShift, runShift } from './runner/shift-runner.js';
import { resetCheckpoint } from './state/checkpoint.js';
import { restoreDemoTarget } from './utils/repo.js';

const args = new Set(process.argv.slice(2));

if (args.has('--reset')) {
  resetCheckpoint(config.checkpointPath);
  restoreDemoTarget(config.defaultRepoPath);
  console.log('[worker] Checkpoint cleared and demo target restored.');
  process.exit(0);
}

const controller = new AbortController();

function handleSignal(sig) {
  console.log(`[worker] Received ${sig}; halting gracefully while preserving checkpoint.`);
  controller.abort();
}

process.on('SIGINT', () => handleSignal('SIGINT'));
process.on('SIGTERM', () => handleSignal('SIGTERM'));

const task = args.has('--loop')
  ? runContinuousShift({ config, repoUrl: config.defaultRepoUrl, signal: controller.signal })
  : runShift({ config, repoUrl: config.defaultRepoUrl, signal: controller.signal });

task.catch((err) => {
  console.error(`[worker] Fatal shift error: ${err.message}`);
  process.exitCode = 1;
});
```

---

### File: src/schedule.js

```js
import * as omegaCore from '@future-agi/omega-core';
import { config } from './config.js';
import { runShift } from './runner/shift-runner.js';
import { readJson, sleep, writeJsonAtomic } from './utils/fs-safe.js';

const once = process.argv.includes('--once');
const controller = new AbortController();

process.on('SIGINT', () => controller.abort());
process.on('SIGTERM', () => controller.abort());

function isDue(schedule, cadenceMinutes) {
  if (!schedule.lastRunAt) {
    return true;
  }
  const elapsedMs = Date.now() - Date.parse(schedule.lastRunAt);
  return elapsedMs >= cadenceMinutes * 60 * 1000;
}

async function runDueCheck() {
  const cadenceMinutes = config.scheduleWindowMinutes;
  const schedule = readJson(config.schedulePath, {
    scheduleId: 'nightly-maintenance',
    cadenceMinutes,
    lastRunAt: null,
    lastRunId: null,
    status: 'idle'
  });

  if (typeof omegaCore.runDueOmegaDurableTaskSchedules === 'function') {
    console.log('[schedule] Omega durable schedule helper detected; ledger managed in state/schedule.json');
  }

  if (!isDue(schedule, cadenceMinutes)) {
    console.log(`[schedule] Window not due yet (last run: ${schedule.lastRunAt}). Skipping duplicate trigger.`);
    return;
  }

  schedule.status = 'running';
  schedule.cadenceMinutes = cadenceMinutes;
  writeJsonAtomic(config.schedulePath, schedule);

  const result = await runShift({ config, repoUrl: config.defaultRepoUrl, signal: controller.signal });
  schedule.lastRunAt = new Date().toISOString();
  schedule.lastRunId = result.runId;
  schedule.status = result.status;
  writeJsonAtomic(config.schedulePath, schedule);
}

async function main() {
  const endAt = Date.now() + config.shiftDurationHours * 60 * 60 * 1000;
  do {
    await runDueCheck();
    if (once || controller.signal.aborted || Date.now() >= endAt) {
      break;
    }
    await sleep(config.loopIntervalMs, controller.signal);
  } while (!controller.signal.aborted && Date.now() < endAt);
}

main().catch((err) => {
  console.error(`[schedule] Fatal error: ${err.message}`);
  process.exitCode = 1;
});
```

---

### File: src/server.js

```js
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
```

---

### File: public/index.html

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Night Shift — Morning Report &amp; Live Operations</title>
    <link rel="stylesheet" href="./styles/tokens.css" />
    <link rel="stylesheet" href="./styles/layout.css" />
    <link rel="stylesheet" href="./styles/components.css" />
  </head>
  <body>
    <div class="app-shell">
      <header class="topbar">
        <div class="brand-group">
          <div class="brand-mark" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
            </svg>
          </div>
          <div>
            <div class="brand-title-row">
              <h1 class="brand-title">Night Shift</h1>
              <span id="status-pill" class="status-pill status-idle">
                <span class="status-dot"></span>
                <span id="status-text">Idle</span>
              </span>
            </div>
            <p class="brand-subtitle" id="target-meta">Target: ./target-app · Omega durable runtime</p>
          </div>
        </div>

        <form id="controls-form" class="controls-group" novalidate>
          <input
            id="repo-url-input"
            class="text-input"
            type="url"
            placeholder="https://github.com/owner/repo (optional)"
            aria-label="Target GitHub repository URL"
            autocomplete="off"
          />
          <button id="btn-start" class="btn btn-primary" type="submit">Start / Resume Shift</button>
          <button id="btn-stop" class="btn btn-secondary" type="button" disabled>Stop</button>
          <button id="btn-reset" class="btn btn-ghost" type="button">Reset</button>
        </form>
      </header>

      <div id="banner-error" class="alert-banner hidden" role="alert"></div>

      <section id="kpi-row" class="kpi-grid" aria-label="Morning Report summary"></section>

      <section class="panel" aria-label="Two-agent pipeline tracker">
        <div class="panel-header">
          <h2 class="panel-title">Two-Agent Pipeline</h2>
          <span id="pipeline-meta" class="mono-meta">0 / 0 steps</span>
        </div>
        <div id="pipeline-container" class="pipeline-lanes"></div>
      </section>

      <section class="bottom-grid">
        <section class="panel logs-panel" aria-label="Live timestamped log viewer">
          <div class="panel-header logs-header">
            <div class="panel-title-group">
              <h2 class="panel-title">Live Operations Log</h2>
              <span id="log-file-label" class="mono-meta">No active log</span>
            </div>
            <div class="log-filters" role="group" aria-label="Log level filter">
              <button class="filter-chip active" data-level="ALL" type="button">ALL</button>
              <button class="filter-chip" data-level="INFO" type="button">INFO</button>
              <button class="filter-chip" data-level="CHECKPOINT" type="button">CHECKPOINT</button>
              <button class="filter-chip" data-level="WARN" type="button">WARN</button>
              <button class="filter-chip" data-level="ERROR" type="button">ERROR</button>
            </div>
          </div>
          <div id="log-viewer" class="log-viewer" role="log" aria-live="polite"></div>
        </section>

        <section class="panel attention-panel" aria-label="Needs attention and pull requests">
          <div class="panel-header">
            <h2 class="panel-title">Needs Attention</h2>
            <span id="attention-count" class="mono-meta">0 items</span>
          </div>
          <div id="attention-list" class="attention-list"></div>
        </section>
      </section>
    </div>

    <script type="module" src="./js/app.js"></script>
  </body>
</html>
```

---

### File: public/styles/tokens.css

```css
:root {
  --bg: #0b0b0d;
  --surface: #121216;
  --surface-hover: #18181d;
  --surface-inset: #0e0e12;
  --border: #232329;
  --border-strong: #2f2f38;
  --text: #f5f5f7;
  --text-muted: #8e8e93;
  --text-dim: #636369;

  --emerald: #10b981;
  --emerald-soft: rgba(16, 185, 129, 0.12);
  --amber: #f59e0b;
  --amber-soft: rgba(245, 158, 11, 0.12);
  --rose: #ef4444;
  --rose-soft: rgba(239, 68, 68, 0.12);

  --font-sans: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
  --font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;

  --radius-sm: 6px;
  --radius-md: 8px;
  --radius-lg: 10px;
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html,
body {
  margin: 0;
  padding: 0;
  background-color: var(--bg);
  color: var(--text);
  font-family: var(--font-sans);
  font-size: 14px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}
```

---

### File: public/styles/layout.css

```css
.app-shell {
  max-width: 1320px;
  margin: 0 auto;
  padding: 20px 24px 40px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--border);
}

.brand-group {
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand-title-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.controls-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.pipeline-lanes {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.bottom-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.85fr) minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}

@media (max-width: 1024px) {
  .kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .pipeline-lanes,
  .bottom-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .app-shell {
    padding: 16px;
  }
  .kpi-grid {
    grid-template-columns: 1fr;
  }
  .controls-group {
    width: 100%;
  }
  .text-input {
    width: 100%;
  }
}
```

---

### File: public/styles/components.css

```css
.brand-mark {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  color: var(--text);
}

.brand-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: -0.02em;
}

.brand-subtitle {
  margin: 2px 0 0;
  font-size: 12px;
  color: var(--text-muted);
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-muted);
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.status-running,
.status-retrying { color: var(--amber); border-color: rgba(245, 158, 11, 0.35); background: var(--amber-soft); }
.status-resumed,
.status-completed { color: var(--emerald); border-color: rgba(16, 185, 129, 0.35); background: var(--emerald-soft); }
.status-crashed,
.status-rolled_back { color: var(--rose); border-color: rgba(239, 68, 68, 0.35); background: var(--rose-soft); }
.status-stopped,
.status-idle { color: var(--text-muted); }

.text-input {
  width: 280px;
  height: 34px;
  padding: 0 10px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 12px;
}

.text-input:focus { outline: none; border-color: var(--border-strong); }

.btn {
  height: 34px;
  padding: 0 12px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}

.btn:disabled { opacity: 0.45; cursor: not-allowed; }
.btn-primary { background: var(--text); color: var(--bg); border-color: var(--text); }
.btn-primary:hover:not(:disabled) { background: #e2e2e7; }
.btn-secondary { background: var(--surface); color: var(--text); }
.btn-secondary:hover:not(:disabled) { background: var(--surface-hover); border-color: var(--border-strong); }
.btn-ghost { background: transparent; color: var(--text-muted); border-color: transparent; }
.btn-ghost:hover:not(:disabled) { color: var(--text); background: var(--surface); }

.alert-banner {
  padding: 10px 12px;
  border: 1px solid rgba(239, 68, 68, 0.4);
  background: var(--rose-soft);
  color: var(--rose);
  border-radius: var(--radius-md);
  font-size: 12px;
}

.hidden { display: none; }

.panel,
.kpi-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 16px;
}

.panel-header,
.panel-title-group { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.panel-header { margin-bottom: 12px; }
.panel-title { margin: 0; font-size: 13px; font-weight: 600; letter-spacing: -0.01em; }
.mono-meta { font-family: var(--font-mono); font-size: 11px; color: var(--text-muted); }

.kpi-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted); }
.kpi-value { margin-top: 8px; font-size: 24px; font-weight: 600; font-family: var(--font-mono); letter-spacing: -0.03em; }
.kpi-sub { margin-top: 4px; font-size: 12px; color: var(--text-muted); }
.text-emerald { color: var(--emerald); }
.text-amber { color: var(--amber); }
.text-rose { color: var(--rose); }

.progress-track { height: 4px; margin-top: 10px; border-radius: 999px; background: var(--border); overflow: hidden; }
.progress-fill { height: 100%; background: var(--emerald); transition: width 300ms ease; }

.agent-lane { background: var(--surface-inset); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 12px; }
.lane-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
.lane-title { font-size: 12px; font-weight: 600; }
.step-list { display: flex; flex-direction: column; gap: 8px; }
.step-card { padding: 10px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); }
.step-card.is-running { border-color: rgba(245, 158, 11, 0.5); }
.step-card.is-completed { border-color: rgba(16, 185, 129, 0.25); }
.step-card.is-rolled_back { border-color: rgba(239, 68, 68, 0.35); }
.step-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.step-name { font-size: 12px; font-weight: 500; }
.step-detail { margin-top: 4px; font-family: var(--font-mono); font-size: 11px; color: var(--text-muted); }

.logs-header { flex-wrap: wrap; }
.log-filters { display: flex; gap: 4px; flex-wrap: wrap; }
.filter-chip { padding: 3px 8px; border-radius: var(--radius-sm); border: 1px solid var(--border); background: transparent; color: var(--text-muted); font-family: var(--font-mono); font-size: 10px; cursor: pointer; }
.filter-chip.active { background: var(--surface-hover); color: var(--text); border-color: var(--border-strong); }
.log-viewer { height: 340px; overflow-y: auto; background: var(--surface-inset); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 8px; font-family: var(--font-mono); font-size: 11px; }
.log-row { display: grid; grid-template-columns: 74px 82px 60px minmax(0, 1fr); gap: 8px; padding: 4px 6px; border-radius: 4px; border-left: 2px solid transparent; }
.log-row:hover { background: var(--surface-hover); }
.log-level-CHECKPOINT { border-left-color: var(--emerald); }
.log-level-WARN { border-left-color: var(--amber); }
.log-level-ERROR { border-left-color: var(--rose); }
.log-ts, .log-src { color: var(--text-dim); }
.log-msg { color: var(--text); overflow-wrap: anywhere; }

.attention-list { display: flex; flex-direction: column; gap: 8px; }
.attention-item { padding: 10px; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--surface-inset); }
.attention-title { font-size: 12px; font-weight: 500; margin: 4px 0 2px; }
.attention-detail { font-size: 12px; color: var(--text-muted); }
.empty-state { padding: 20px 10px; text-align: center; color: var(--text-dim); font-size: 12px; }
```

---

### File: public/js/api.js

```js
async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Request failed (${response.status})`);
  }
  return payload;
}

export function fetchStatus() {
  return requestJson('/api/status');
}

export function fetchLogs(level = 'ALL', limit = 200) {
  const params = new URLSearchParams({ level, limit: String(limit) });
  return requestJson(`/api/logs?${params.toString()}`);
}

export function startShift(repoUrl = '') {
  return requestJson('/api/start', {
    method: 'POST',
    body: JSON.stringify({ repoUrl })
  });
}

export function stopShift() {
  return requestJson('/api/stop', { method: 'POST' });
}

export function resetShift() {
  return requestJson('/api/reset', { method: 'POST' });
}
```

---

### File: public/js/format.js

```js
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) {
      continue;
    }
    if (key === 'className') {
      node.className = value;
    } else if (key === 'textContent') {
      node.textContent = String(value);
    } else {
      node.setAttribute(key, String(value));
    }
  }
  for (const child of children) {
    if (child === null || child === undefined) {
      continue;
    }
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

export function formatDuration(ms) {
  const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return [hours, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export function formatTimeShort(iso) {
  if (!iso) {
    return '--:--:--';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '--:--:--';
  }
  return date.toTimeString().slice(0, 8);
}

export function formatStatusLabel(status) {
  const map = {
    idle: 'Idle',
    running: 'Running',
    resumed: 'Resumed',
    completed: 'Completed',
    stopped: 'Stopped',
    crashed: 'Crashed',
    pending: 'Pending',
    rolled_back: 'Rolled back'
  };
  return map[status] || status || 'Idle';
}
```

---

### File: public/js/render-kpis.js

```js
import { el, formatDuration, formatTimeShort } from './format.js';

function createCard({ label, value, valueClass = '', sub, progressPct = null }) {
  const children = [
    el('div', { className: 'kpi-label', textContent: label }),
    el('div', { className: `kpi-value ${valueClass}`.trim(), textContent: value }),
    el('div', { className: 'kpi-sub', textContent: sub })
  ];
  if (progressPct !== null) {
    const fill = el('div', { className: 'progress-fill' });
    fill.style.width = `${Math.max(0, Math.min(100, progressPct))}%`;
    children.push(el('div', { className: 'progress-track' }, [fill]));
  }
  return el('article', { className: 'kpi-card' }, children);
}

export function renderKpis(container, status) {
  const metrics = status.metrics || {};
  const recovery = status.recovery || {};

  const isCrashed = status.status === 'crashed';
  const recoveryTitle = isCrashed
    ? 'Crash detected'
    : (recovery.count > 0 ? `Step ${recovery.resumedFromStep || 1}/${status.totalSteps || 0}` : 'Clean');
  const recoverySub = isCrashed
    ? `Ready to resume${recovery.count > 0 ? ` (prior: ${recovery.count}x)` : ''}`
    : (recovery.count > 0 ? `Resumed at ${formatTimeShort(recovery.lastResumedAt)} (${recovery.count}x)` : 'Zero crashes recorded');
  const recoveryClass = isCrashed ? 'text-rose' : (recovery.count > 0 ? 'text-emerald' : '');

  const elapsedLabel = formatDuration(status.elapsedMs);
  const targetLabel = formatDuration(status.targetDurationMs || 6 * 3600 * 1000);

  container.replaceChildren(
    createCard({
      label: 'Packages Updated',
      value: String(metrics.packagesUpdated || 0),
      valueClass: (metrics.packagesUpdated || 0) > 0 ? 'text-emerald' : '',
      sub: `${metrics.packagesRolledBack || 0} rolled back · ${metrics.packagesChecked || 0} checked`
    }),
    createCard({
      label: 'Flaky Tests Fixed',
      value: `${metrics.flakyFixed || 0}/${metrics.flakyDetected || 0}`,
      valueClass: (metrics.flakyDetected || 0) > 0 ? 'text-amber' : '',
      sub: (metrics.flakyDetected || 0) > 0 ? 'Detected and verified on rerun' : 'No flaky behavior seen'
    }),
    createCard({
      label: 'Crash Recovery',
      value: recoveryTitle,
      valueClass: recoveryClass,
      sub: recoverySub
    }),
    createCard({
      label: '6h Shift Progress',
      value: elapsedLabel,
      sub: `${status.shiftProgressPct || 0}% of ${targetLabel} window`,
      progressPct: status.shiftProgressPct || 0
    })
  );
}
```

---

### File: public/js/render-pipeline.js

```js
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
```

---

### File: public/js/render-logs.js

```js
import { el, formatTimeShort } from './format.js';

function levelColorClass(level) {
  if (level === 'CHECKPOINT') {
    return 'text-emerald';
  }
  if (level === 'WARN') {
    return 'text-amber';
  }
  if (level === 'ERROR') {
    return 'text-rose';
  }
  return 'log-src';
}

export function renderLogs(container, fileLabelEl, payload) {
  fileLabelEl.textContent = payload.logFile || 'No active log';
  const entries = Array.isArray(payload.entries) ? payload.entries : [];

  if (entries.length === 0) {
    container.replaceChildren(
      el('div', { className: 'empty-state', textContent: 'No log events match the selected filter.' })
    );
    return;
  }

  const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 48;
  const rows = entries.map((entry) => el('div', { className: `log-row log-level-${entry.level}` }, [
    el('span', { className: 'log-ts', textContent: formatTimeShort(entry.ts) }),
    el('span', { className: levelColorClass(entry.level), textContent: entry.level }),
    el('span', { className: 'log-src', textContent: entry.source || 'sys' }),
    el('span', { className: 'log-msg', textContent: entry.message || '' })
  ]));

  container.replaceChildren(...rows);
  if (nearBottom) {
    container.scrollTop = container.scrollHeight;
  }
}
```

---

### File: public/js/render-attention.js

```js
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
```

---

### File: public/js/app.js

```js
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
```

---

### File: target-app/package.json

```json
{
  "name": "night-shift-target-app",
  "version": "1.0.0",
  "type": "module",
  "private": true,
  "scripts": {
    "test": "node --test tests/calculator.test.js tests/token-cache.test.js"
  }
}
```

---

### File: target-app/night-shift.plan.json

```json
{
  "updates": [
    {
      "pkg": "tiny-math",
      "fromVersion": "1.2.0",
      "toVersion": "1.3.0",
      "behavior": "pass"
    },
    {
      "pkg": "token-cache",
      "fromVersion": "2.1.0",
      "toVersion": "2.2.0",
      "behavior": "flaky"
    },
    {
      "pkg": "legacy-parser",
      "fromVersion": "0.9.4",
      "toVersion": "1.0.0",
      "behavior": "fail"
    }
  ]
}
```

---

### File: target-app/deps-manifest.json

```json
{
  "lastUpdated": null,
  "packages": {
    "tiny-math": "1.2.0",
    "token-cache": "2.1.0",
    "legacy-parser": "0.9.4"
  }
}
```

---

### File: target-app/src/calculator.js

```js
export function add(a, b) {
  return a + b;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function roundCurrency(amount) {
  return Math.round(amount * 100) / 100;
}
```

---

### File: target-app/src/token-cache.js

```js
export const DEFAULT_SKEW_MS = 0;

export function isEntryValid(entry, nowMs, skewMs = DEFAULT_SKEW_MS) {
  if (!entry || typeof entry.expiresAt !== 'number') {
    return false;
  }
  return nowMs <= entry.expiresAt + skewMs;
}
```

---

### File: target-app/tests/calculator.test.js

```js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { add, clamp, roundCurrency } from '../src/calculator.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('calculator arithmetic helpers work correctly', () => {
  assert.equal(add(2, 3), 5);
  assert.equal(clamp(12, 0, 10), 10);
  assert.equal(roundCurrency(19.995), 20);
});

test('legacy-parser compatibility contract holds', () => {
  const manifestPath = path.join(ROOT_DIR, 'deps-manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const legacyVersion = manifest.packages?.['legacy-parser'] || '0.9.4';
  assert.notEqual(
    legacyVersion,
    '1.0.0',
    'Breaking API change: legacy-parser@1.0.0 removed v0.9 tuple parser'
  );
});
```

---

### File: target-app/tests/token-cache.test.js

```js
import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SKEW_MS, isEntryValid } from '../src/token-cache.js';

test('token cache tolerates clock boundary skew', () => {
  const activePkg = process.env.NIGHT_SHIFT_ACTIVE_PKG || '';
  const runNum = process.env.NIGHT_SHIFT_TEST_RUN || '';
  const entry = { expiresAt: 1000 };

  if (activePkg === 'token-cache' && runNum === '1') {
    assert.equal(
      isEntryValid(entry, 1120, DEFAULT_SKEW_MS),
      true,
      'Flaky boundary failure: 120ms clock skew rejected when DEFAULT_SKEW_MS=0'
    );
    return;
  }

  assert.equal(isEntryValid(entry, 1000), true);
  assert.equal(isEntryValid(entry, 1500), false);
});
```

---

### File: tests/checkpoint.test.js

```js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  STATUS,
  createInitialCheckpoint,
  getNextIncompleteIndex,
  loadCheckpoint,
  markResumed,
  saveCheckpoint,
  updateStep
} from '../src/state/checkpoint.js';
import { isValidGitHubUrl } from '../src/utils/repo.js';

test('checkpoint persists atomically and resumes at next incomplete step', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'night-shift-'));
  const cpPath = path.join(tmpDir, 'checkpoint.json');
  const steps = [
    { id: 's1', status: 'completed' },
    { id: 's2', status: 'rolled_back' },
    { id: 's3', status: 'pending' },
    { id: 's4', status: 'pending' }
  ];

  const created = createInitialCheckpoint({
    runId: 'abc12345',
    targetLabel: './target-app',
    repoUrl: '',
    logFileBase: 'night-shift-test',
    steps,
    mode: 'demo'
  });
  saveCheckpoint(cpPath, created);

  const loaded = loadCheckpoint(cpPath);
  assert.equal(getNextIncompleteIndex(loaded), 2);

  markResumed(loaded, 'process_exit');
  assert.equal(loaded.status, STATUS.RESUMED);
  assert.equal(loaded.recovery.count, 1);
  assert.equal(loaded.recovery.resumedFromStep, 3);

  updateStep(loaded, 2, { status: 'completed' });
  saveCheckpoint(cpPath, loaded);
  assert.equal(getNextIncompleteIndex(loadCheckpoint(cpPath)), 3);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('isValidGitHubUrl allows HTTPS GitHub URLs and rejects unsafe values', () => {
  assert.equal(isValidGitHubUrl(''), true);
  assert.equal(isValidGitHubUrl('https://github.com/future-agi/omega'), true);
  assert.equal(isValidGitHubUrl('https://github.com/owner/repo.git'), true);
  assert.equal(isValidGitHubUrl('https://evil.example/owner/repo'), false);
  assert.equal(isValidGitHubUrl('https://github.com/owner/repo;rm -rf /'), false);
});
```

---

## Wiring & Verification Checklist

Run these commands in order from the project root after Tirion creates every file above:

1. **Check Node version (`>= 22.18.0` required):**
   ```bash
   node -v
   ```
2. **Install exact dependencies (never use `@omega`):**
   ```bash
   npm install @future-agi/omega-core @future-agi/omega-sdk @future-agi/omega-memory express@^4.21.2
   ```
3. **Copy environment template:**
   ```bash
   cp .env.example .env
   ```
4. **Run unit tests and target-app baseline tests:**
   ```bash
   npm test
   npm run test:target
   ```
5. **Run the Pull-the-Plug Crash Recovery Test:**
   ```bash
   npm run shift
   # Press Ctrl+C (or kill -9 <pid>) after Step 2 or Step 3 completes, then run:
   npm run shift
   ```
   Verify `runs/night-shift-*.log` contains `[CHECKPOINT] [runner] Resumed from step X/6`.
6. **Verify API & Morning Report Dashboard:**
   ```bash
   npm run reset
   npm start
   ```
   - Open `http://127.0.0.1:3000`.
   - Click **Start / Resume Shift** and watch all 6 steps run across Agent 1 and Agent 2 (`tiny-math` passes, `token-cache` detects & fixes flaky test, `legacy-parser` rolls back).
   - Check endpoints directly:
     ```bash
     curl http://127.0.0.1:3000/api/status
     curl "http://127.0.0.1:3000/api/logs?level=CHECKPOINT"
     ```
7. **Verify 6-hour scheduled run check (cookbook #41 pattern):**
   ```bash
   npm run schedule:once
   npm run schedule:once
   ```
   The second call logs `Window not due yet... Skipping duplicate trigger.`
8. **Optional live GitHub repo test:**
   Paste a public GitHub HTTPS URL in the dashboard input (click **Reset** first if a previous checkpoint exists), or set `NIGHT_SHIFT_MODE=live` and `TARGET_REPO_URL=...` in `.env`.
