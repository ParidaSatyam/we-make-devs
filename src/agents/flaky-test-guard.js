import fs from 'node:fs';
import path from 'node:path';
import { copyFileSafe, readJson } from '../utils/fs-safe.js';
import { execCmd, execNpm } from '../utils/repo.js';

const SIMPLE_ARG_RE = /^[A-Za-z0-9_./-]+$/;

function parseDirectNodeTestArgs(repoPath) {
  const pkgJson = readJson(path.join(repoPath, 'package.json'), null);
  const testScript = String(pkgJson?.scripts?.test || '').trim();
  if (testScript === 'node --test') {
    return ['--test'];
  }
  if (!testScript.startsWith('node --test ')) {
    return null;
  }
  const args = testScript.slice('node --test '.length).trim().split(/\s+/);
  if (args.length === 0 || !args.every((arg) => SIMPLE_ARG_RE.test(arg))) {
    return null;
  }
  return ['--test', ...args];
}

export function summarizeFailure(res) {
  const raw = `${res.stderr || ''}\n${res.stdout || ''}`.trim();
  const lines = raw.split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !/^Command failed:/i.test(line));
  const meaningful = lines.find((line) => /ERR_MODULE_NOT_FOUND|Cannot find module|AssertionError|not ok|error:|fail/i.test(line))
    || lines[0]
    || 'Test suite exited with non-zero status';
  return meaningful.slice(0, 220);
}

function listDemoTests(repoPath) {
  const testsDir = path.join(repoPath, 'tests');
  if (!fs.existsSync(testsDir)) {
    return [];
  }
  return fs.readdirSync(testsDir)
    .filter((file) => file.endsWith('.test.js'))
    .map((file) => path.join(testsDir, file));
}

export async function runSuiteOnce({ repoInfo, step, attempt }) {
  const env = {
    ...process.env,
    NIGHT_SHIFT_ACTIVE_PKG: step.pkg,
    NIGHT_SHIFT_TEST_RUN: String(attempt)
  };
  if (repoInfo.isDemo) {
    const files = listDemoTests(repoInfo.path);
    return execCmd(process.execPath, ['--test', ...files], { cwd: repoInfo.path, env, timeoutMs: 30000 });
  }
  const directArgs = parseDirectNodeTestArgs(repoInfo.path);
  if (directArgs) {
    return execCmd(process.execPath, directArgs, { cwd: repoInfo.path, env, timeoutMs: 120000 });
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
  let lastFailure = '';
  for (let attempt = 1; attempt <= totalRuns; attempt += 1) {
    if (signal?.aborted) {
      return { aborted: true, results, lastFailure };
    }
    const res = await runSuiteOnce({ repoInfo, step, attempt });
    results.push(res.ok);
    const label = res.ok ? 'PASS' : 'FAIL';
    const detail = res.ok ? '' : summarizeFailure(res);
    if (!res.ok && detail) {
      lastFailure = detail;
    }
    const suffix = detail ? ` — ${detail}` : '';
    logger.info(`Test run ${attempt}/${totalRuns} for ${step.pkg}: ${label}${suffix}`, { pkg: step.pkg, attempt }, 'agent2');
  }
  return { aborted: false, results, lastFailure };
}

function makeReportEntry(step, { runs, passed, outcome, fixApplied = '', reason = '', startedMs }) {
  return {
    pkg: step.pkg,
    fromVersion: step.fromVersion,
    toVersion: step.toVersion,
    runs,
    passed,
    failed: Math.max(0, runs - passed),
    outcome,
    fixApplied,
    reason,
    durationMs: Date.now() - startedMs,
    replaceByPkg: true,
    ts: new Date().toISOString()
  };
}

export async function runFlakyTestGuard({ step, repoInfo, flakyRuns, logger, omega, signal }) {
  const startedMs = Date.now();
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
      reportEntry: makeReportEntry(step, {
        runs: flakyRuns,
        passed: passedCount,
        outcome: 'verified',
        reason: summary,
        startedMs
      }),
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
      const recheckPassed = recheck.results.filter(Boolean).length;
      if (!recheck.aborted && recheckPassed === flakyRuns) {
        const summary = `Patched flaky TTL skew (0 -> 250ms); ${flakyRuns}/${flakyRuns} green`;
        logger.info(summary, { pkg: step.pkg }, 'agent2');
        await omega.recordMemory({ kind: 'procedural', content: `${step.pkg}: ${summary}`, tags: ['agent2', 'flaky-fix'] });
        return {
          status: 'completed',
          summary,
          metricsDelta: { flakyDetected: 1, flakyFixed: 1 },
          reportEntry: makeReportEntry(step, {
            runs: flakyRuns,
            passed: recheckPassed,
            outcome: 'flaky_fixed',
            fixApplied: 'Patched DEFAULT_SKEW_MS 0 -> 250ms in src/token-cache.js',
            reason: `Initial run flaky (${passedCount}/${flakyRuns}), rerun ${flakyRuns}/${flakyRuns} passed`,
            startedMs
          }),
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
      reportEntry: makeReportEntry(step, {
        runs: flakyRuns,
        passed: passedCount,
        outcome: 'flaky_review',
        reason: batch.lastFailure || `Intermittent failure (${passedCount}/${flakyRuns} passed)`,
        startedMs
      }),
      attention: {
        id: `flaky-${step.pkg}`,
        kind: 'needs_review',
        title: `Flaky test detected: ${step.pkg}`,
        detail: `${passedCount}/${flakyRuns} runs passed; manual inspection advised.`
      }
    };
  }

  const isNoChange = step.behavior === 'baseline' || step.fromVersion === step.toVersion;
  if (isNoChange) {
    const pkgJson = readJson(path.join(repoInfo.path, 'package.json'), null);
    const hasDeps = Object.keys(pkgJson?.dependencies || {}).length > 0;
    if (!repoInfo.isDemo && hasDeps && !fs.existsSync(path.join(repoInfo.path, 'node_modules'))) {
      logger.info('Installing missing dependencies before re-checking baseline suite', {}, 'agent2');
      await execNpm(['install', '--no-audit', '--no-fund'], { cwd: repoInfo.path, timeoutMs: 180000 });
      const recheck = await runAttempts({ repoInfo, step, totalRuns: flakyRuns, logger, signal });
      const recheckPassed = recheck.results.filter(Boolean).length;
      if (!recheck.aborted && recheckPassed === flakyRuns) {
        const summary = `Auto-repaired missing node_modules; ${flakyRuns}/${flakyRuns} checks passed`;
        logger.checkpoint(summary, { pkg: step.pkg }, 'agent2');
        await omega.recordMemory({ kind: 'procedural', content: summary, tags: ['agent2', 'auto-fix'] });
        return {
          status: 'completed',
          summary,
          metricsDelta: {},
          reportEntry: makeReportEntry(step, {
            runs: flakyRuns,
            passed: recheckPassed,
            outcome: 'auto_fixed',
            fixApplied: 'Installed missing dependencies to restore baseline tests',
            reason: summary,
            startedMs
          }),
          attention: {
            id: `autofix-${step.pkg}`,
            kind: 'flaky_fixed',
            title: `Auto-fixed: ${step.pkg}`,
            detail: summary
          }
        };
      }
    }

    const summary = `Baseline check requires review (0/${flakyRuns} passed)`;
    logger.warn(`${summary}${batch.lastFailure ? ` — ${batch.lastFailure}` : ''}`, { pkg: step.pkg }, 'agent2');
    await omega.recordMemory({ kind: 'procedural', content: summary, tags: ['agent2', 'baseline-fail'] });
    return {
      status: 'completed',
      summary,
      metricsDelta: {},
      reportEntry: makeReportEntry(step, {
        runs: flakyRuns,
        passed: 0,
        outcome: 'baseline_fail',
        reason: batch.lastFailure || 'Baseline tests failed before any dependency change',
        startedMs
      }),
      attention: {
        id: `baseline-${step.pkg}`,
        kind: 'needs_review',
        title: `Baseline needs review (${step.pkg})`,
        detail: batch.lastFailure || `Baseline suite failed without a version change.`
      }
    };
  }

  logger.warn(`Incompatibility detected after ${step.pkg}@${step.toVersion}; repairing to ${step.fromVersion}`, { pkg: step.pkg }, 'agent2');
  rollbackTarget({ repoInfo });
  const verifyRepair = await runAttempts({ repoInfo, step, totalRuns: flakyRuns, logger, signal });
  const repairPassed = verifyRepair.results.filter(Boolean).length;
  const repairGreen = !verifyRepair.aborted && repairPassed === flakyRuns;

  if (repairGreen) {
    const summary = `Auto-repaired ${step.pkg} (pinned ${step.fromVersion}); ${flakyRuns}/${flakyRuns} checks passed`;
    logger.checkpoint(summary, { pkg: step.pkg }, 'agent2');
    await omega.recordMemory({ kind: 'procedural', content: summary, tags: ['agent2', 'auto-fix', step.pkg] });
    return {
      status: 'completed',
      rolledBackPkg: step.pkg,
      summary,
      metricsDelta: { packagesRolledBack: 1, packagesUpdated: -1 },
      reportEntry: makeReportEntry(step, {
        runs: flakyRuns,
        passed: repairPassed,
        outcome: 'auto_fixed',
        fixApplied: `Pinned compatible ${step.pkg}@${step.fromVersion} and verified ${flakyRuns}/${flakyRuns} green`,
        reason: batch.lastFailure || `Incompatible ${step.toVersion} repaired automatically`,
        startedMs
      }),
      attention: {
        id: `autofix-${step.pkg}`,
        kind: 'flaky_fixed',
        title: `Auto-fixed: ${step.pkg} compatibility`,
        detail: `Kept ${step.fromVersion} after ${step.toVersion} broke tests; all ${flakyRuns} checks passed.`
      }
    };
  }

  const reasonSuffix = batch.lastFailure ? ` — ${batch.lastFailure}` : '';
  const summary = `Restored ${step.pkg} to ${step.fromVersion}; manual review still needed${reasonSuffix}`;
  logger.error(summary, { pkg: step.pkg }, 'agent2');
  await omega.recordMemory({ kind: 'procedural', content: summary, tags: ['agent2', 'rollback', step.pkg] });
  return {
    status: 'rolled_back',
    rolledBackPkg: step.pkg,
    summary,
    metricsDelta: { packagesRolledBack: 1, packagesUpdated: -1 },
    reportEntry: makeReportEntry(step, {
      runs: flakyRuns,
      passed: repairPassed,
      outcome: 'rolled_back',
      fixApplied: `Restored ${step.pkg} from ${step.toVersion} to ${step.fromVersion}`,
      reason: batch.lastFailure || `Failed after restore (${repairPassed}/${flakyRuns})`,
      startedMs
    }),
    attention: {
      id: `rollback-${step.pkg}`,
      kind: 'rolled_back',
      title: `Needs review: ${step.pkg}`,
      detail: batch.lastFailure || `Failed all ${flakyRuns} test runs. Restored ${step.fromVersion}.`
    }
  };
}
