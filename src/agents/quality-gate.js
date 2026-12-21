import fs from 'node:fs';
import path from 'node:path';

const SKIP_DIRS = new Set(['node_modules', '.git', 'state', 'runs', '.omega', 'repos', '.backups', '.night-shift-backups']);
const RULES = [
  { id: 'no-eval', label: 'Unsafe eval call', pattern: /\beval\s*\(/ },
  { id: 'no-new-function', label: 'Unsafe Function constructor', pattern: /\bnew\s+Function\s*\(/ },
  { id: 'no-innerhtml', label: 'Unsafe DOM innerHTML write', pattern: /\.innerHTML\s*=/ },
  { id: 'no-document-write', label: 'Unsafe document write call', pattern: /\bdocument\.write\s*\(/ },
  { id: 'no-debugger', label: 'Leftover debugger statement', pattern: /\bdebugger\s*;/ },
  { id: 'no-empty-catch', label: 'Empty catch block', pattern: /\bcatch(?:\s*\([^()]{0,64}\))?\s*\{\s*\}/ },
  { id: 'no-secret-token', label: 'Possible hardcoded secret', pattern: /\b(?:sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/ }
];

function listSourceFiles(rootDir) {
  const results = [];
  const scanRoots = ['src', 'public'];

  function walk(dir) {
    if (!fs.existsSync(dir)) {
      return;
    }
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(entry.name)) {
        continue;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && /\.(?:m?js|cjs)$/.test(entry.name)) {
        results.push(full);
      }
    }
  }

  for (const rel of scanRoots) {
    walk(path.join(rootDir, rel));
  }
  return results;
}

function runLocalQualityGate(repoPath) {
  const files = listSourceFiles(repoPath);
  const issues = [];

  for (const filePath of files) {
    const content = fs.readFileSync(filePath, 'utf8');
    const relPath = path.relative(repoPath, filePath);
    for (const rule of RULES) {
      if (rule.pattern.test(content)) {
        issues.push({ rule: rule.id, file: relPath, message: rule.label });
      }
    }
  }

  const passed = issues.length === 0;
  return {
    status: passed ? 'PASSED' : 'FAILED',
    source: 'local-check',
    filesScanned: files.length,
    issueCount: issues.length,
    issues: issues.slice(0, 10),
    checkedAt: new Date().toISOString()
  };
}

async function fetchSonarCloudGate({ hostUrl, projectKey, token }) {
  const base = (hostUrl || 'https://sonarcloud.io').replace(/\/$/, '');
  if (!base.startsWith('https://')) {
    throw new Error('SonarQube host URL must use HTTPS.');
  }
  const url = `${base}/api/qualitygates/project_status?projectKey=${encodeURIComponent(projectKey)}`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) {
    throw new Error(`SonarQube API returned HTTP ${response.status}`);
  }
  const data = await response.json();
  const rawStatus = data?.projectStatus?.status || 'NONE';
  const conditions = Array.isArray(data?.projectStatus?.conditions) ? data.projectStatus.conditions : [];
  const failing = conditions.filter((item) => item.status === 'ERROR');
  return {
    status: rawStatus === 'OK' ? 'PASSED' : 'FAILED',
    rawStatus,
    source: 'sonarcloud',
    filesScanned: 0,
    issueCount: failing.length,
    issues: failing.map((item) => ({
      rule: item.metricKey || 'quality-gate',
      file: projectKey,
      message: `${item.metricKey}: ${item.actualValue} (threshold ${item.errorThreshold})`
    })),
    checkedAt: new Date().toISOString()
  };
}

export function createEmptyQualityGate() {
  return {
    status: 'PENDING',
    source: 'local-check',
    filesScanned: 0,
    issueCount: 0,
    issues: [],
    checkedAt: null
  };
}

export async function runQualityGate({ repoPath, sonarConfig = {}, logger }) {
  const hasRemote = Boolean(sonarConfig.token && sonarConfig.projectKey);
  if (hasRemote) {
    try {
      const gate = await fetchSonarCloudGate(sonarConfig);
      logger?.info(`SonarQube Cloud quality gate: ${gate.status}`, { projectKey: sonarConfig.projectKey }, 'sonar');
      return gate;
    } catch (err) {
      logger?.warn(`SonarQube Cloud check unavailable (${err.message}); running local static gate`, {}, 'sonar');
    }
  }

  const gate = runLocalQualityGate(repoPath);
  logger?.info(
    `Quality gate (local check): ${gate.status} (${gate.filesScanned} files, ${gate.issueCount} issues)`,
    {},
    'sonar'
  );
  return gate;
}
