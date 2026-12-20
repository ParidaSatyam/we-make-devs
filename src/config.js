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
    shiftDurationHours: parseNumber(process.env.NIGHT_SHIFT_DURATION_HOURS, 0, 0),
    stepDelayMs: parseNumber(process.env.STEP_DELAY_MS, 2500, 0),
    loopIntervalMs: parseNumber(process.env.LOOP_INTERVAL_MS, 60000, 1000),
    watchIntervalMs: parseNumber(process.env.WATCH_INTERVAL_MS, 5000, 1000),
    flakyTestRuns: Math.min(10, Math.floor(parseNumber(process.env.FLAKY_TEST_RUNS, 3, 1))),
    scheduleWindowMinutes: parseNumber(process.env.SCHEDULE_WINDOW_MINUTES, 360, 1),
    mode: parseMode(process.env.NIGHT_SHIFT_MODE),
    defaultRepoUrl: (process.env.TARGET_REPO_URL || '').trim(),
    omegaMemoryEnabled: process.env.OMEGA_MEMORY !== 'false',
    stateLogPath: path.join(stateDir, 'state.log'),
    stateJsonlPath: path.join(stateDir, 'state.jsonl'),
    morningReportJsonPath: path.join(stateDir, 'morning-report.json'),
    morningReportMdPath: path.join(stateDir, 'morning-report.md'),
    sonar: {
      hostUrl: (process.env.SONAR_HOST_URL || 'https://sonarcloud.io').trim(),
      projectKey: (process.env.SONAR_PROJECT_KEY || '').trim(),
      token: (process.env.SONAR_TOKEN || '').trim()
    }
  };
}

export const config = loadConfig();
