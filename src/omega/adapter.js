import path from 'node:path';
import * as omegaCore from '@future-agi/omega-core';
import * as omegaMemory from '@future-agi/omega-memory';
import * as omegaSdk from '@future-agi/omega-sdk';
import { ensureDir } from '../utils/fs-safe.js';

function initMemoryStore(omegaDir, logger, enabled) {
  if (!enabled) {
    return null;
  }
  const { FileMemoryStore, InMemoryMemoryStore } = omegaMemory;
  const memoryFile = path.join(omegaDir, 'memory.json');

  if (typeof FileMemoryStore === 'function') {
    try {
      return new FileMemoryStore(memoryFile, { lexical: true, encryption: false });
    } catch (err) {
      logger.warn(`FileMemoryStore init failed (${err.message}); falling back to InMemoryMemoryStore`, {}, 'omega');
    }
  }
  if (typeof InMemoryMemoryStore === 'function') {
    return new InMemoryMemoryStore();
  }
  return null;
}

async function initDurableStore(omegaDir, logger) {
  const { SqliteDurableRunStore } = omegaCore;
  if (!SqliteDurableRunStore || typeof SqliteDurableRunStore.open !== 'function') {
    return { store: null, kind: 'file-atomic' };
  }
  try {
    const dbPath = path.join(omegaDir, 'runs.sqlite');
    const store = await SqliteDurableRunStore.open(dbPath);
    return { store, kind: 'sqlite+file-atomic' };
  } catch (err) {
    logger.warn(`SqliteDurableRunStore unavailable (${err.message}); using atomic JSON checkpoints`, {}, 'omega');
    return { store: null, kind: 'file-atomic' };
  }
}

function wrapWithTraced(fn, logger) {
  const { traced } = omegaSdk;
  if (typeof traced !== 'function') {
    return fn;
  }
  try {
    const wrapped = traced(fn);
    return typeof wrapped === 'function' ? wrapped : fn;
  } catch (err) {
    logger.warn(`SDK traced() wrapper skipped: ${err.message}`, {}, 'omega');
    return fn;
  }
}

export async function createOmegaBridge({ omegaDir, logger, memoryEnabled = true }) {
  ensureDir(omegaDir);
  const memoryStore = initMemoryStore(omegaDir, logger, memoryEnabled);
  const durable = await initDurableStore(omegaDir, logger);
  let recordsWritten = 0;

  async function recordMemory({ kind = 'procedural', content, tags = [] }) {
    if (!memoryStore || typeof memoryStore.put !== 'function') {
      return false;
    }
    try {
      await memoryStore.put({
        scope: 'workspace',
        workspaceId: 'night-shift',
        ownerId: 'night-shift',
        kind: String(kind || 'procedural'),
        content: String(content || ''),
        tags: Array.isArray(tags) ? tags.map(String) : [],
        importance: 0.7
      });
      recordsWritten += 1;
      return true;
    } catch (err) {
      logger.warn(`Omega memory write skipped: ${err.message}`, {}, 'omega');
      return false;
    }
  }

  async function traceSpan(label, fn) {
    const run = wrapWithTraced(fn, logger);
    return run(label);
  }

  async function close() {
    if (durable.store && typeof durable.store.close === 'function') {
      try {
        await durable.store.close();
      } catch (err) {
        logger.warn(`Omega durable store close warning: ${err.message}`, {}, 'omega');
      }
    }
  }

  return {
    core: omegaCore,
    sdk: omegaSdk,
    durableStoreKind: durable.kind,
    getMemoryCount: () => recordsWritten,
    recordMemory,
    traceSpan,
    close
  };
}
