import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runQualityGate } from '../src/agents/quality-gate.js';
import { formatMarkdownReport, recordTestResult } from '../src/agents/test-reporter.js';
import {
  STATUS,
  buildPublicStatus,
  createInitialCheckpoint,
  getNextIncompleteIndex,
  loadCheckpoint,
  markResumed,
  saveCheckpoint,
  syncPairedUpdateStep,
  updateStep
} from '../src/state/checkpoint.js';
import { createRunLogger, readLogEntries } from '../src/utils/logger.js';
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

test('logger appends all entries to persistent state/state.log and omits 6h fields', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'night-shift-log-'));
  const runsDir = path.join(tmpDir, 'runs');
  const stateDir = path.join(tmpDir, 'state');
  const logger = createRunLogger({ runsDir, stateDir, logFileBase: 'night-shift-one', silent: true });
  logger.checkpoint('First run checkpoint', {}, 'runner');

  const loggerTwo = createRunLogger({ runsDir, stateDir, logFileBase: 'night-shift-two', silent: true });
  loggerTwo.info('Second run event', {}, 'agent1');

  const all = readLogEntries({ runsDir, stateDir, scope: 'all', level: 'ALL', limit: 50 });
  assert.equal(all.logFile, 'state/state.log');
  assert.equal(all.entries.length, 2);

  const pub = buildPublicStatus(null, { isRunning: false, schedule: null });
  assert.equal('targetDurationMs' in pub, false);
  assert.equal('shiftProgressPct' in pub, false);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('test reporter computes exact counts and syncPairedUpdateStep marks rollbacks', () => {
  const state = createInitialCheckpoint({
    runId: 'rpt1',
    targetLabel: './target-app',
    repoUrl: '',
    logFileBase: 'night-shift-test',
    steps: [
      { id: 'update-legacy-parser', agent: 'agent1', pkg: 'legacy-parser', status: 'completed' },
      { id: 'verify-legacy-parser', agent: 'agent2', pkg: 'legacy-parser', status: 'rolled_back' }
    ],
    mode: 'demo'
  });

  syncPairedUpdateStep(state, 'legacy-parser', { status: 'rolled_back', summary: 'Rolled back to 0.9.4' });
  assert.equal(state.steps[0].status, 'rolled_back');

  recordTestResult(state, { pkg: 'tiny-math', fromVersion: '1.2.0', toVersion: '1.3.0', runs: 3, passed: 3, failed: 0, outcome: 'verified', replaceByPkg: true });
  recordTestResult(state, { pkg: 'legacy-parser', fromVersion: '0.9.4', toVersion: '1.0.0', runs: 3, passed: 0, failed: 3, outcome: 'rolled_back', replaceByPkg: true });

  assert.equal(state.testReport.suitesPassed, 3);
  assert.equal(state.testReport.totalSuitesRun, 6);
  assert.equal(state.testReport.packagesVerified, 1);
  assert.equal(state.testReport.packagesRolledBack, 1);
  state.qualityGate = { status: 'PASSED', source: 'sonarcloud', issueCount: 0 };
  const md = formatMarkdownReport(state);
  assert.equal(md.includes('Morning report'), true);
  assert.equal(md.includes('Good morning. Here is what happened while you were asleep:'), true);
  assert.equal(md.includes('1 unsafe package safely pinned to compatible version'), true);
  assert.equal(md.includes('SonarQube quality gate: Passed'), true);
  assert.equal(md.includes('the process stopped'), false);
  assert.equal(md.includes('Command failed:'), false);
});

test('local quality gate passes clean code and flags unsafe patterns', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'night-shift-gate-'));
  const srcDir = path.join(tmpDir, 'src');
  fs.mkdirSync(srcDir, { recursive: true });
  fs.writeFileSync(path.join(srcDir, 'clean.js'), 'export const value = 42;\n', 'utf8');

  const passResult = await runQualityGate({ repoPath: tmpDir });
  assert.equal(passResult.status, 'PASSED');
  assert.equal(passResult.source, 'local-check');

  fs.writeFileSync(path.join(srcDir, 'bad.js'), 'const out = eval("1 + 1");\n', 'utf8');
  const failResult = await runQualityGate({ repoPath: tmpDir });
  assert.equal(failResult.status, 'FAILED');
  assert.equal(failResult.issueCount, 1);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
