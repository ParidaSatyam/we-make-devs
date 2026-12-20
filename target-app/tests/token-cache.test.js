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
