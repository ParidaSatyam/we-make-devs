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
