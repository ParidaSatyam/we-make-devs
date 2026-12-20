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
