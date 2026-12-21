import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { ensureDir, readJson, removeIfExists, writeJsonAtomic } from './fs-safe.js';

const execFileAsync = promisify(execFile);
const GITHUB_URL_RE = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?$/;
const SAFE_PKG_SPEC_RE = /^(?:@[A-Za-z0-9_.-]+\/)?[A-Za-z0-9_.-]+@[0-9A-Za-z.+-]+$/;
const GIT_CANDIDATES = [
  'C:\\Program Files\\Git\\cmd\\git.exe',
  'C:\\Program Files\\Git\\bin\\git.exe',
  '/usr/bin/git',
  '/usr/local/bin/git',
  '/opt/homebrew/bin/git'
];
const NPM_CANDIDATES = ['/usr/bin/npm', '/usr/local/bin/npm', '/opt/homebrew/bin/npm'];

function resolveExecutable(candidates, fallback) {
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return fallback;
}

export function isValidGitHubUrl(url) {
  if (!url || !url.trim()) {
    return true;
  }
  const trimmed = url.trim();
  if (!GITHUB_URL_RE.test(trimmed)) {
    return false;
  }
  const parts = trimmed.replace(/\.git$/, '').split('/').slice(-2);
  return parts.every((part) => part !== '.' && part !== '..');
}

export function isSafePackageSpec(spec) {
  return SAFE_PKG_SPEC_RE.test(spec);
}

export async function execCmd(bin, args, options = {}) {
  try {
    const result = await execFileAsync(bin, args, {
      cwd: options.cwd,
      env: options.env || process.env,
      timeout: options.timeoutMs || 120000,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true
    });
    return { ok: true, code: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (err) {
    return {
      ok: false,
      code: typeof err.code === 'number' ? err.code : 1,
      stdout: String(err.stdout || ''),
      stderr: String(err.stderr || err.message || '')
    };
  }
}

export async function execNpm(args, options = {}) {
  const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  if (fs.existsSync(npmCli)) {
    return execCmd(process.execPath, [npmCli, ...args], options);
  }
  return execCmd(resolveExecutable(NPM_CANDIDATES, 'npm'), args, options);
}

function repoSlugFromUrl(cleanUrl) {
  const trimmed = cleanUrl.replace(/\.git$/, '');
  const parts = trimmed.split('/').slice(-2);
  return `${parts[0]}-${parts[1]}`.replace(/[^A-Za-z0-9_.-]/g, '_');
}

export async function resolveTargetRepo({ repoUrl, defaultRepoPath, reposDir, mode, logger }) {
  const cleanUrl = (repoUrl || '').trim();
  if (!cleanUrl) {
    const isDemo = mode !== 'live';
    return { path: defaultRepoPath, label: './target-app', repoUrl: '', isDemo };
  }
  if (!isValidGitHubUrl(cleanUrl)) {
    throw new Error('Target Repo URL must be a valid https://github.com/owner/repo URL.');
  }

  ensureDir(reposDir);
  const slug = repoSlugFromUrl(cleanUrl);
  const targetDir = path.resolve(reposDir, slug);
  const rootPrefix = `${path.resolve(reposDir)}${path.sep}`;
  if (!targetDir.startsWith(rootPrefix)) {
    throw new Error('Resolved repository path escaped the workspace directory.');
  }

  if (!fs.existsSync(path.join(targetDir, '.git'))) {
    logger.info(`Cloning target repository ${cleanUrl}`, { targetDir }, 'runner');
    const gitBin = resolveExecutable(GIT_CANDIDATES, 'git');
    const cloneRes = await execCmd(gitBin, ['clone', '--depth', '1', cleanUrl, targetDir]);
    if (!cloneRes.ok) {
      throw new Error(`git clone failed: ${cloneRes.stderr.trim()}`);
    }
  } else {
    const gitBin = resolveExecutable(GIT_CANDIDATES, 'git');
    const pullRes = await execCmd(gitBin, ['pull', '--ff-only'], { cwd: targetDir, timeoutMs: 30000 });
    if (pullRes.ok) {
      logger.info(`Synced latest commits in ${slug}`, { targetDir }, 'runner');
    } else {
      logger.warn(`Could not pull latest commits for ${slug}; using local clone`, { reason: pullRes.stderr.trim().slice(0, 160) }, 'runner');
    }
  }
  const pkgJson = readRepoPackageJson(targetDir);
  const hasDeps = Object.keys(pkgJson.dependencies || {}).length > 0;
  if (hasDeps && !fs.existsSync(path.join(targetDir, 'node_modules'))) {
    logger.info(`Installing dependencies in ${slug}`, { targetDir }, 'runner');
    await execNpm(['install', '--no-audit', '--no-fund'], { cwd: targetDir, timeoutMs: 180000 });
  }
  return { path: targetDir, label: slug, repoUrl: cleanUrl, isDemo: false };
}

export function readRepoPackageJson(repoPath) {
  return readJson(path.join(repoPath, 'package.json'), { name: 'unknown', scripts: {}, dependencies: {} });
}

export function restoreDemoTarget(defaultRepoPath) {
  const manifestPath = path.join(defaultRepoPath, 'deps-manifest.json');
  const planPath = path.join(defaultRepoPath, 'night-shift.plan.json');
  const plan = readJson(planPath, null);
  if (plan && Array.isArray(plan.updates)) {
    const packages = {};
    for (const item of plan.updates) {
      packages[item.pkg] = item.fromVersion;
    }
    writeJsonAtomic(manifestPath, { lastUpdated: null, packages });
  }

  const cachePath = path.join(defaultRepoPath, 'src', 'token-cache.js');
  if (fs.existsSync(cachePath)) {
    const source = fs.readFileSync(cachePath, 'utf8');
    const resetSource = source.replace(/DEFAULT_SKEW_MS = \d+;/, 'DEFAULT_SKEW_MS = 0;');
    fs.writeFileSync(cachePath, resetSource, 'utf8');
  }
  removeIfExists(path.join(defaultRepoPath, '.backups', 'deps-manifest.json.bak'));
}
