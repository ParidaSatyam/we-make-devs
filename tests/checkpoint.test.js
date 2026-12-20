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
