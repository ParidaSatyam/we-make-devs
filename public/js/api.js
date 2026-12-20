async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Request failed (${response.status})`);
  }
  return payload;
}

export function fetchStatus() {
  return requestJson('/api/status');
}

export function fetchLogs(level = 'ALL', limit = 200) {
  const params = new URLSearchParams({ level, limit: String(limit) });
  return requestJson(`/api/logs?${params.toString()}`);
}

export function fetchReport() {
  return requestJson('/api/report');
}

export function startShift(repoUrl = '') {
  return requestJson('/api/start', {
    method: 'POST',
    body: JSON.stringify({ repoUrl })
  });
}

export function stopShift() {
  return requestJson('/api/stop', { method: 'POST' });
}

export function resetShift() {
  return requestJson('/api/reset', { method: 'POST' });
}
