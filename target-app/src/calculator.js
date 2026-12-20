export function add(a, b) {
  return a + b;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function roundCurrency(amount) {
  return Math.round(amount * 100) / 100;
}
