export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) {
      continue;
    }
    if (key === 'className') {
      node.className = value;
    } else if (key === 'textContent') {
      node.textContent = String(value);
    } else if (!key.toLowerCase().startsWith('on')) {
      node.setAttribute(key, String(value));
    }
  }
  for (const child of children) {
    if (child === null || child === undefined) {
      continue;
    }
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

export function formatDuration(ms) {
  const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return [hours, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export function formatTimeShort(iso) {
  if (!iso) {
    return '--:--:--';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '--:--:--';
  }
  return date.toTimeString().slice(0, 8);
}

export function formatStatusLabel(status) {
  const map = {
    idle: 'Idle',
    running: 'Running',
    resumed: 'Resumed',
    completed: 'Completed',
    stopped: 'Stopped',
    crashed: 'Crashed',
    pending: 'Pending',
    rolled_back: 'Rolled back'
  };
  return map[status] || status || 'Idle';
}
