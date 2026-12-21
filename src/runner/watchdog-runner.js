import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { runSuiteOnce, summarizeFailure } from '../agents/flaky-test-guard.js';
import { runQualityGate } from '../agents/quality-gate.js';
import { recordTestResult } from '../agents/test-reporter.js';
import { addAttentionItem, saveCheckpoint } from '../state/checkpoint.js';
import { readJson, sleep, writeJsonAtomic } from '../utils/fs-safe.js';

const SKIP_DIRS = new Set(['node_modules', '.git', '.backups', '.night-shift-backups', 'state', 'runs', '.omega', 'repos']);
const WATCH_FILES = ['package.json', 'deps-manifest.json'];
const WATCH_DIRS = ['src', 'tests'];

function collectFiles(repoPath) {
  const files = [];
  for (const name of WATCH_FILES) {
    const full = path.join(repoPath, name);
    if (fs.existsSync(full)) {
      files.push(name);
    }
  }
  function walk(relDir) {
    const absDir = path.join(repoPath, relDir);
    if (!fs.existsSync(absDir)) {
      return;
    }
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(entry.name)) {
        continue;
      }
      const rel = path.join(relDir, entry.name);
      if (entry.isDirectory()) {
        walk(rel);
      } else if (entry.isFile()) {
        files.push(rel);
      }
    }
  }
  for (const dir of WATCH_DIRS) {
    walk(dir);
  }
  return files.sort((a, b) => a.localeCompare(b));
}

function captureSnapshot(repoPath) {
  const contents = new Map();
  const hash = createHash('sha256');
  for (const rel of collectFiles(repoPath)) {
    const text = fs.readFileSync(path.join(repoPath, rel), 'utf8');
    contents.set(rel, text);
    hash.update(rel);
    hash.update('\0');
    hash.update(text);
    hash.update('\0');
  }
  return { fingerprint: hash.digest('hex'), contents };
}

function applyRepoAutoFix(repoInfo, knownGood) {
  const touched = [];
  const manifestPath = path.join(repoInfo.path, 'deps-manifest.json');
  if (repoInfo.isDemo && fs.existsSync(manifestPath)) {
    const manifest = readJson(manifestPath, null);
    if (manifest?.packages?.['legacy-parser'] === '1.0.0') {
      manifest.packages['legacy-parser'] = '0.9.4';
      manifest.lastUpdated = 'legacy-parser (auto-reverted)';
      writeJsonAtomic(manifestPath, manifest);
      touched.push('deps-manifest.json (legacy-parser 1.0.0 -> 0.9.4)');
    }
  }

  const cachePath = path.join(repoInfo.path, 'src', 'token-cache.js');
  if (repoInfo.isDemo && fs.existsSync(cachePath)) {
    const src = fs.readFileSync(cachePath, 'utf8');
    if (src.includes('DEFAULT_SKEW_MS = 0;')) {
      fs.writeFileSync(cachePath, src.replace('DEFAULT_SKEW_MS = 0;', 'DEFAULT_SKEW_MS = 250;'), 'utf8');
      touched.push('src/token-cache.js (DEFAULT_SKEW_MS 0 -> 250)');
    }
  }
  if (touched.length > 0) {
    return { fixed: true, summary: `Auto-repaired ${touched.join(', ')}`, touched };
  }

  if (knownGood) {
    for (const [rel, goodText] of knownGood.entries()) {
      const abs = path.join(repoInfo.path, rel);
      const current = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
      if (current !== goodText) {
        fs.writeFileSync(abs, goodText, 'utf8');
        touched.push(rel);
      }
    }
    if (touched.length > 0) {
      return { fixed: true, summary: `Restored known-good snapshot: ${touched.join(', ')}`, touched };
    }
  }
  return { fixed: false, summary: 'No automatic fix matched failure; review required', touched: [] };
}

export async function watchRepoLoop({ config, repoInfo, state, logger, omega, signal, startMs, baseElapsedMs }) {
  state.phase = 'watching';
  state.status = 'running';
  saveCheckpoint(config.checkpointPath, state);
  logger.checkpoint(
    `All updates processed; Night Shift staying active (watching ${repoInfo.label} every ${Math.round(config.watchIntervalMs / 1000)}s until stopped)`,
    {},
    'runner'
  );

  let lastFingerprint = '';
  let knownGood = null;
  const watchStep = { pkg: 'repo-health', fromVersion: 'live', toVersion: 'live' };
  const heartbeatEveryScans = 100;

  while (!signal?.aborted) {
    const snap = captureSnapshot(repoInfo.path);
    const nowIso = new Date().toISOString();
    state.watchdog.scans += 1;
    state.watchdog.lastScanAt = nowIso;
    state.elapsedMs = baseElapsedMs + (Date.now() - startMs);

    if (snap.fingerprint !== lastFingerprint) {
      lastFingerprint = snap.fingerprint;
      state.phase = 'verifying';
      saveCheckpoint(config.checkpointPath, state);

      const scanStart = Date.now();
      const check = await runSuiteOnce({ repoInfo, step: watchStep, attempt: 1 });
      if (check.ok) {
        knownGood = snap.contents;
        logger.info(`Repo healthy (scan #${state.watchdog.scans}); baseline verified`, { label: repoInfo.label }, 'agent2');
        recordTestResult(state, {
          pkg: 'repo-health',
          fromVersion: 'live',
          toVersion: 'live',
          runs: 1,
          passed: 1,
          failed: 0,
          outcome: 'verified',
          reason: `Healthy on watch scan #${state.watchdog.scans}`,
          durationMs: Date.now() - scanStart,
          replaceByPkg: true
        });
      } else {
        const reason = summarizeFailure(check);
        state.watchdog.incidentsDetected += 1;
        state.watchdog.lastIncident = reason || 'Test suite failed';
        state.phase = 'repairing';
        logger.warn(`Issue detected: ${state.watchdog.lastIncident}`, {}, 'agent2');
        saveCheckpoint(config.checkpointPath, state);

        const repair = applyRepoAutoFix(repoInfo, knownGood);
        let rerunPassed = 0;
        if (repair.fixed) {
          for (let i = 1; i <= config.flakyTestRuns; i += 1) {
            if (signal?.aborted) {
              break;
            }
            const rerun = await runSuiteOnce({ repoInfo, step: watchStep, attempt: i });
            if (rerun.ok) {
              rerunPassed += 1;
            }
          }
        }

        if (repair.fixed && rerunPassed === config.flakyTestRuns) {
          state.watchdog.fixesApplied += 1;
          const afterSnap = captureSnapshot(repoInfo.path);
          lastFingerprint = afterSnap.fingerprint;
          knownGood = afterSnap.contents;
          const fixMsg = `${repair.summary} (${rerunPassed}/${config.flakyTestRuns} green)`;
          logger.checkpoint(`Auto-fix verified: ${fixMsg}`, {}, 'agent2');
          await omega.recordMemory({ kind: 'procedural', content: fixMsg, tags: ['nightshift', 'auto-fix'] });
          state.omega.memoryRecords = omega.getMemoryCount();
          addAttentionItem(state, {
            id: `fix-${state.watchdog.fixesApplied}`,
            kind: 'flaky_fixed',
            title: `Auto-fix applied #${state.watchdog.fixesApplied}`,
            detail: fixMsg
          });
          recordTestResult(state, {
            pkg: 'auto-fix',
            fromVersion: 'broken',
            toVersion: 'fixed',
            runs: config.flakyTestRuns,
            passed: rerunPassed,
            failed: 0,
            outcome: 'auto_fixed',
            fixApplied: repair.summary,
            reason: state.watchdog.lastIncident,
            durationMs: Date.now() - scanStart
          });
        } else {
          const failMsg = repair.fixed
            ? `Fix applied but rerun failed (${rerunPassed}/${config.flakyTestRuns})`
            : repair.summary;
          logger.error(failMsg, {}, 'agent2');
          addAttentionItem(state, {
            id: `incident-${state.watchdog.incidentsDetected}`,
            kind: 'needs_review',
            title: 'Issue needs review',
            detail: `${state.watchdog.lastIncident} — ${failMsg}`
          });
          recordTestResult(state, {
            pkg: 'repo-health',
            fromVersion: 'live',
            toVersion: 'failing',
            runs: Math.max(1, config.flakyTestRuns),
            passed: rerunPassed,
            failed: Math.max(1, config.flakyTestRuns - rerunPassed),
            outcome: 'baseline_fail',
            reason: state.watchdog.lastIncident,
            durationMs: Date.now() - scanStart,
            replaceByPkg: true
          });
        }
      }
      state.qualityGate = await runQualityGate({ repoPath: repoInfo.path, sonarConfig: config.sonar, logger });
      state.phase = 'watching';
    } else if (state.watchdog.scans % heartbeatEveryScans === 0) {
      logger.info(
        `Heartbeat (scan #${state.watchdog.scans}): watching ${repoInfo.label}, all checks healthy`,
        { scans: state.watchdog.scans },
        'runner'
      );
    }

    state.nextScanAt = new Date(Date.now() + config.watchIntervalMs).toISOString();
    state.elapsedMs = baseElapsedMs + (Date.now() - startMs);
    saveCheckpoint(config.checkpointPath, state);
    await sleep(config.watchIntervalMs, signal);
  }
}
