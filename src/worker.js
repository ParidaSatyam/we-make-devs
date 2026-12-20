import { config } from './config.js';
import { runShift } from './runner/shift-runner.js';
import { resetCheckpoint } from './state/checkpoint.js';
import { removeIfExists } from './utils/fs-safe.js';
import { restoreDemoTarget } from './utils/repo.js';

const args = new Set(process.argv.slice(2));

if (args.has('--reset')) {
  resetCheckpoint(config.checkpointPath);
  removeIfExists(config.morningReportJsonPath);
  removeIfExists(config.morningReportMdPath);
  restoreDemoTarget(config.defaultRepoPath);
  console.log('[worker] Checkpoint and Morning Report cleared; demo target restored.');
  process.exit(0);
}

const controller = new AbortController();

function handleSignal(sig) {
  console.log(`[worker] Received ${sig}; halting gracefully while preserving checkpoint.`);
  controller.abort();
}

process.on('SIGINT', () => handleSignal('SIGINT'));
process.on('SIGTERM', () => handleSignal('SIGTERM'));

runShift({ config, repoUrl: config.defaultRepoUrl, signal: controller.signal, stayActive: true })
  .catch((err) => {
    console.error(`[worker] Fatal shift error: ${err.message}`);
    process.exitCode = 1;
  });
