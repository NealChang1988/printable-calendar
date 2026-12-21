const PREFIX = 'printable-calendar:';

/**
 * @param {string} tool
 * @param {Record<string, unknown>} defaults
 */
export function loadState(tool, defaults) {
  try {
    const raw = localStorage.getItem(PREFIX + tool);
    if (!raw) return { ...defaults };
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return { ...defaults };
  }
}

/**
 * @param {string} tool
 * @param {Record<string, unknown>} state
 */
export function saveState(tool, state) {
  localStorage.setItem(PREFIX + tool, JSON.stringify(state));
}

/** @param {string} tool */
export function clearState(tool) {
  localStorage.removeItem(PREFIX + tool);
}

/**
 * Settings that are safe to put in a shareable URL. Personal notes and lists stay local.
 * @param {Record<string, unknown>} state
 * @param {string[]} keys
 */
export function settingsToParams(state, keys) {
  const params = new URLSearchParams();
  for (const key of keys) {
    const value = state[key];
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  return params;
}

/**
 * @param {Record<string, unknown>} state
 * @param {string[]} keys
 */
export function applyParams(state, keys) {
  const params = new URLSearchParams(location.search);
  for (const key of keys) {
    if (!params.has(key)) continue;
    const raw = params.get(key) || '';
    const current = state[key];
    if (typeof current === 'boolean') state[key] = raw === 'true' || raw === '1';
    else if (typeof current === 'number') state[key] = Number(raw);
    else state[key] = raw;
  }
  return state;
}
