import fs from 'node:fs';
import path from 'node:path';
import { copyFileSafe, readJson, writeJsonAtomic } from '../utils/fs-safe.js';
import { execNpm, isSafePackageSpec } from '../utils/repo.js';

function backupLiveFiles(repoPath) {
  const backupDir = path.join(repoPath, '.night-shift-backups');
  const pkgPath = path.join(repoPath, 'package.json');
  const lockPath = path.join(repoPath, 'package-lock.json');

  if (fs.existsSync(pkgPath)) {
    copyFileSafe(pkgPath, path.join(backupDir, 'package.json.bak'));
  }
  if (fs.existsSync(lockPath)) {
    copyFileSafe(lockPath, path.join(backupDir, 'package-lock.json.bak'));
  }
  return backupDir;
}

function restoreLiveFiles(repoPath) {
  const backupDir = path.join(repoPath, '.night-shift-backups');
  const pkgBak = path.join(backupDir, 'package.json.bak');
  const lockBak = path.join(backupDir, 'package-lock.json.bak');

  if (fs.existsSync(pkgBak)) {
    copyFileSafe(pkgBak, path.join(repoPath, 'package.json'));
  }
  if (fs.existsSync(lockBak)) {
    copyFileSafe(lockBak, path.join(repoPath, 'package-lock.json'));
  }
}

async function runDemoUpdate({ step, repoInfo, logger, omega }) {
  const manifestPath = path.join(repoInfo.path, 'deps-manifest.json');
  const backupPath = path.join(repoInfo.path, '.backups', 'deps-manifest.json.bak');

  copyFileSafe(manifestPath, backupPath);
  const manifest = readJson(manifestPath, { lastUpdated: null, packages: {} });
  manifest.packages[step.pkg] = step.toVersion;
  manifest.lastUpdated = step.pkg;
  writeJsonAtomic(manifestPath, manifest);

  const summary = `Updated ${step.pkg} (${step.fromVersion} -> ${step.toVersion})`;
  logger.info(summary, { pkg: step.pkg, backupPath }, 'agent1');
  await omega.recordMemory({
    kind: 'episodic',
    content: summary,
    tags: ['agent1', 'dependency-update', step.pkg]
  });

  return {
    status: 'completed',
    summary,
    metricsDelta: { packagesChecked: 1, packagesUpdated: 1 }
  };
}

export async function runDependencyUpdate({ step, repoInfo, logger, omega }) {
  if (step.behavior === 'baseline') {
    const summary = 'No outdated packages; baseline check queued for Agent 2';
    logger.info(summary, {}, 'agent1');
    return { status: 'completed', summary, metricsDelta: { packagesChecked: 1 } };
  }

  if (step.fromVersion && step.fromVersion === step.toVersion) {
    const summary = `${step.pkg} already at ${step.toVersion}; skipped reinstall`;
    logger.info(summary, { pkg: step.pkg }, 'agent1');
    return { status: 'completed', summary, metricsDelta: { packagesChecked: 1 } };
  }

  if (repoInfo.isDemo) {
    return runDemoUpdate({ step, repoInfo, logger, omega });
  }

  const spec = `${step.pkg}@${step.toVersion}`;
  if (!isSafePackageSpec(spec)) {
    const reason = `Rejected unsafe package specification: ${spec}`;
    logger.error(reason, { pkg: step.pkg }, 'agent1');
    return {
      status: 'rolled_back',
      summary: reason,
      metricsDelta: { packagesChecked: 1, packagesRolledBack: 1 },
      attention: {
        id: `rollback-${step.pkg}`,
        kind: 'rolled_back',
        title: `Blocked ${step.pkg}`,
        detail: reason
      }
    };
  }

  backupLiveFiles(repoInfo.path);
  logger.info(`Installing ${spec}`, { cwd: repoInfo.path }, 'agent1');
  const res = await execNpm(['install', '--save-exact', '--no-audit', '--no-fund', spec], {
    cwd: repoInfo.path,
    timeoutMs: 120000
  });

  if (!res.ok) {
    restoreLiveFiles(repoInfo.path);
    const summary = `Install failed for ${spec}; restored package.json`;
    logger.error(summary, { stderr: res.stderr.slice(0, 300) }, 'agent1');
    return {
      status: 'rolled_back',
      summary,
      metricsDelta: { packagesChecked: 1, packagesRolledBack: 1 },
      attention: {
        id: `rollback-${step.pkg}`,
        kind: 'rolled_back',
        title: `Rolled back ${step.pkg} (${step.toVersion})`,
        detail: 'npm install returned non-zero exit status.'
      }
    };
  }

  const summary = `Updated ${step.pkg} (${step.fromVersion} -> ${step.toVersion})`;
  logger.info(summary, { pkg: step.pkg }, 'agent1');
  await omega.recordMemory({
    kind: 'episodic',
    content: summary,
    tags: ['agent1', 'dependency-update', step.pkg]
  });
  return { status: 'completed', summary, metricsDelta: { packagesChecked: 1, packagesUpdated: 1 } };
}
