import path from 'node:path';
import { readJson } from '../utils/fs-safe.js';
import { execNpm } from '../utils/repo.js';

function createStepPair(entry, pairIndex) {
  const slug = entry.pkg.replace(/[^A-Za-z0-9_-]/g, '-').toLowerCase();
  const baseIndex = pairIndex * 2;
  const updateStep = {
    id: `update-${slug}`,
    index: baseIndex,
    agent: 'agent1',
    agentLabel: 'Dependency Updater',
    kind: 'update',
    title: `Update ${entry.pkg}`,
    pkg: entry.pkg,
    fromVersion: entry.fromVersion,
    toVersion: entry.toVersion,
    behavior: entry.behavior || 'live',
    status: 'pending',
    attempts: 0,
    summary: '',
    startedAt: null,
    finishedAt: null,
    durationMs: null
  };
  const verifyStep = {
    id: `verify-${slug}`,
    index: baseIndex + 1,
    agent: 'agent2',
    agentLabel: 'Flaky Test Guard',
    kind: 'verify',
    title: `Verify ${entry.pkg}`,
    pkg: entry.pkg,
    fromVersion: entry.fromVersion,
    toVersion: entry.toVersion,
    behavior: entry.behavior || 'live',
    status: 'pending',
    attempts: 0,
    summary: '',
    startedAt: null,
    finishedAt: null,
    durationMs: null
  };
  return [updateStep, verifyStep];
}

function parseOutdatedJson(stdout, logger) {
  const trimmed = String(stdout || '').trim();
  if (!trimmed) {
    return [];
  }
  try {
    const data = JSON.parse(trimmed);
    const updates = [];
    for (const [pkg, info] of Object.entries(data)) {
      const current = info.current || '';
      const wanted = info.wanted || '';
      if (!current || !wanted || current === wanted) {
        if (current && info.latest && info.latest !== current) {
          logger.info(`Skipping ${pkg} (${current}): only major bump ${info.latest} available`, { pkg }, 'agent1');
        }
        continue;
      }
      updates.push({ pkg, fromVersion: current || '0.0.0', toVersion: wanted, behavior: 'live' });
      if (updates.length >= 5) {
        break;
      }
    }
    return updates;
  } catch (err) {
    logger.warn(`Failed to parse npm outdated JSON: ${err.message}`, {}, 'agent1');
    return [];
  }
}

export async function buildMaintenancePlan({ repoInfo, logger }) {
  let updates = [];

  if (repoInfo.isDemo) {
    const planPath = path.join(repoInfo.path, 'night-shift.plan.json');
    const demoPlan = readJson(planPath, { updates: [] });
    updates = Array.isArray(demoPlan.updates) ? demoPlan.updates : [];
    logger.info(`Loaded ${updates.length} planned updates from local demo manifest`, { label: repoInfo.label }, 'agent1');
  } else {
    logger.info(`Scanning outdated npm packages in ${repoInfo.label}`, {}, 'agent1');
    const res = await execNpm(['outdated', '--json'], { cwd: repoInfo.path, timeoutMs: 60000 });
    if (!res.ok && !res.stdout.trim() && res.stderr.trim()) {
      logger.warn(`npm outdated warning: ${res.stderr.trim().slice(0, 200)}`, {}, 'agent1');
    }
    updates = parseOutdatedJson(res.stdout, logger);
    if (updates.length === 0) {
      logger.info('No safe semver updates needed; scheduling baseline health check', {}, 'agent1');
      updates = [{ pkg: 'baseline-suite', fromVersion: 'current', toVersion: 'current', behavior: 'baseline' }];
    }
  }

  const steps = [];
  updates.forEach((entry, idx) => {
    const [updateStep, verifyStep] = createStepPair(entry, idx);
    steps.push(updateStep, verifyStep);
  });
  return steps;
}
