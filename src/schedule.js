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

  const result = await runShift({
    config,
    repoUrl: config.defaultRepoUrl,
    signal: controller.signal,
    stayActive: !once
  });
  schedule.lastRunAt = new Date().toISOString();
  schedule.lastRunId = result.runId;
  schedule.status = result.status;
  writeJsonAtomic(config.schedulePath, schedule);
}

async function main() {
  const endAt = config.shiftDurationHours > 0
    ? Date.now() + config.shiftDurationHours * 60 * 60 * 1000
    : Infinity;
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
