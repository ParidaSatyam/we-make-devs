import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { add, clamp, roundCurrency } from '../src/calculator.js';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('calculator arithmetic helpers work correctly', () => {
  assert.equal(add(2, 3), 5);
  assert.equal(clamp(12, 0, 10), 10);
  assert.equal(roundCurrency(19.995), 20);
});

test('legacy-parser compatibility contract holds', () => {
  const manifestPath = path.join(ROOT_DIR, 'deps-manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const legacyVersion = manifest.packages?.['legacy-parser'] || '0.9.4';
  assert.notEqual(
    legacyVersion,
    '1.0.0',
    'Breaking API change: legacy-parser@1.0.0 removed v0.9 tuple parser'
  );
});
