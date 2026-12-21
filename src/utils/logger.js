import fs from 'node:fs';
import path from 'node:path';
import { ensureDir, timestampSlug } from './fs-safe.js';

const VALID_LEVELS = new Set(['INFO', 'CHECKPOINT', 'WARN', 'ERROR']);

export function createRunLogger({ runsDir, stateDir, logFileBase, silent = false }) {
  ensureDir(runsDir);
  if (stateDir) {
    ensureDir(stateDir);
  }
  const baseName = logFileBase || `night-shift-${timestampSlug()}`;
  const textPath = path.join(runsDir, `${baseName}.log`);
  const jsonlPath = path.join(runsDir, `${baseName}.jsonl`);
  const stateTextPath = stateDir ? path.join(stateDir, 'state.log') : '';
  const stateJsonlPath = stateDir ? path.join(stateDir, 'state.jsonl') : '';

  function write(level, message, meta = {}, source = 'runner') {
    const normalized = VALID_LEVELS.has(level) ? level : 'INFO';
    const ts = new Date().toISOString();
    const textLine = `[${ts}] [${normalized}] [${source}] ${message}`;
    const event = { ts, level: normalized, source, message, meta };
    const jsonLine = `${JSON.stringify(event)}\n`;

    fs.appendFileSync(textPath, `${textLine}\n`, 'utf8');
    fs.appendFileSync(jsonlPath, jsonLine, 'utf8');
    if (stateTextPath) {
      fs.appendFileSync(stateTextPath, `${textLine}\n`, 'utf8');
      fs.appendFileSync(stateJsonlPath, jsonLine, 'utf8');
    }
    if (!silent) {
      console.log(textLine);
    }
    return event;
  }

  return {
    getBaseName: () => baseName,
    getPaths: () => ({ textPath, jsonlPath }),
    info: (msg, meta, src) => write('INFO', msg, meta, src),
    checkpoint: (msg, meta, src) => write('CHECKPOINT', msg, meta, src),
    warn: (msg, meta, src) => write('WARN', msg, meta, src),
    error: (msg, meta, src) => write('ERROR', msg, meta, src)
  };
}

export function findLatestLogBase(runsDir) {
  if (!fs.existsSync(runsDir)) {
    return '';
  }
  const files = fs.readdirSync(runsDir)
    .filter((name) => name.startsWith('night-shift-') && name.endsWith('.jsonl'))
    .sort((a, b) => a.localeCompare(b));
  if (files.length === 0) {
    return '';
  }
  return files.at(-1).replace(/\.jsonl$/, '');
}

export function readLogEntries({ runsDir, stateDir, scope = 'run', logFileBase, level = 'ALL', limit = 200 }) {
  let jsonlPath = '';
  let logFile = '';

  if (scope === 'all' && stateDir) {
    jsonlPath = path.join(stateDir, 'state.jsonl');
    logFile = 'state/state.log';
  } else {
    const baseName = logFileBase || findLatestLogBase(runsDir);
    if (!baseName) {
      return { logFile: '', entries: [] };
    }
    const safeBase = path.basename(baseName);
    const resolvedRuns = path.resolve(runsDir);
    jsonlPath = path.resolve(resolvedRuns, `${safeBase}.jsonl`);
    if (!jsonlPath.startsWith(`${resolvedRuns}${path.sep}`)) {
      return { logFile: '', entries: [] };
    }
    logFile = `${safeBase}.log`;
  }

  if (!fs.existsSync(jsonlPath)) {
    return { logFile, entries: [] };
  }

  const wantedLevel = String(level || 'ALL').toUpperCase();
  const maxItems = Math.max(1, Math.min(1000, Number(limit) || 200));
  const rawLines = fs.readFileSync(jsonlPath, 'utf8').split(/\r?\n/);
  const parsed = [];

  for (const line of rawLines) {
    if (!line.trim()) {
      continue;
    }
    try {
      const entry = JSON.parse(line);
      if (wantedLevel === 'ALL' || entry.level === wantedLevel) {
        parsed.push(entry);
      }
    } catch (err) {
      console.warn(`[logger] Skipped malformed log line: ${err.message}`);
    }
  }
  return {
    logFile,
    entries: parsed.slice(-maxItems)
  };
}
