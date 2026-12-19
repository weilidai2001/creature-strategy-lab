// The field notebook on this device: progress, drafts, recent runs and named plans.
// One JSON record in localStorage with a schema version. If storage fails, play carries on in
// memory and the app says "This session is not saved" and offers a backup file.

import { validatePlan, SCHEMA_VERSION as RUN_SCHEMA } from './engine.js';

export const STORE_KEY = 'creature-strategy-lab';
export const STORE_SCHEMA = 1;
export const KEEP_RUNS = 10;
export const MAX_BACKUP_CHARS = 2000000;

export function defaultStore() {
  return {
    schemaVersion: STORE_SCHEMA,
    companion: 'Pip',
    prefs: { eink: null, predict: true, speed: 1, music: true, sfx: true },
    lastMission: null,
    missions: {},
    notebook: [],
    seen: {},
    learned: {},
  };
}

export function missionState(store, id) {
  if (!store.missions[id]) store.missions[id] = { cleared: false, bestTurn: null, hintLevel: 0, draft: null, runs: [], surprise: null };
  return store.missions[id];
}

export function loadStore(storage) {
  const base = defaultStore();
  try {
    const raw = storage.getItem(STORE_KEY);
    if (!raw) return base;
    const d = JSON.parse(raw);
    if (!d || d.schemaVersion !== STORE_SCHEMA) return base;
    return {
      schemaVersion: STORE_SCHEMA,
      companion: typeof d.companion === 'string' && d.companion ? d.companion : base.companion,
      prefs: Object.assign(base.prefs, d.prefs || {}),
      lastMission: typeof d.lastMission === 'string' ? d.lastMission : null,
      missions: d.missions && typeof d.missions === 'object' ? d.missions : {},
      notebook: Array.isArray(d.notebook) ? d.notebook : [],
      seen: d.seen && typeof d.seen === 'object' ? d.seen : {},
      learned: d.learned && typeof d.learned === 'object' ? d.learned : {},
    };
  } catch (e) {
    return base;
  }
}

export function saveStore(storage, store) {
  try {
    storage.setItem(STORE_KEY, JSON.stringify(store));
    return true;
  } catch (e) {
    return false;
  }
}

// Keep pinned runs and the latest KEEP_RUNS others, newest first.
export function addRun(store, missionId, entry) {
  const ms = missionState(store, missionId);
  ms.runs.unshift(entry);
  let kept = 0;
  ms.runs = ms.runs.filter((r) => {
    if (r.pinned) return true;
    kept++;
    return kept <= KEEP_RUNS;
  });
  return ms;
}

export function cleanName(name, fallback) {
  const s = String(name || '').replace(/[<>&"]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
  return s || fallback;
}

export function makeBackup(store, now) {
  return JSON.stringify(
    {
      app: 'creature-strategy-lab',
      schemaVersion: STORE_SCHEMA,
      runSchemaVersion: RUN_SCHEMA,
      exportedAt: now || null,
      data: {
        companion: store.companion,
        progress: Object.keys(store.missions).reduce((acc, id) => {
          const m = store.missions[id];
          acc[id] = { cleared: !!m.cleared, bestTurn: m.bestTurn || null };
          return acc;
        }, {}),
        notebook: store.notebook,
      },
    },
    null,
    2,
  );
}

// Validate everything before writing anything: size, JSON, schema, every plan, every name.
// Unknown operations or versions are rejected with a readable message.
export function readBackup(text, knownMissionIds) {
  if (typeof text !== 'string' || text.length > MAX_BACKUP_CHARS) return { ok: false, error: 'That file is too big to be a notebook backup.' };
  let d;
  try {
    d = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: 'That file isn’t a notebook backup (it isn’t JSON).' };
  }
  if (!d || d.app !== 'creature-strategy-lab') return { ok: false, error: 'That file is from a different app.' };
  if (d.schemaVersion !== STORE_SCHEMA) return { ok: false, error: 'That backup is from a version this app can’t read (version ' + d.schemaVersion + ').' };
  const data = d.data || {};
  const notebook = Array.isArray(data.notebook) ? data.notebook : [];
  if (notebook.length > 500) return { ok: false, error: 'That backup has too many plans.' };
  const plans = [];
  for (let i = 0; i < notebook.length; i++) {
    const e = notebook[i];
    if (!e || typeof e !== 'object' || !e.plan) return { ok: false, error: 'Plan ' + (i + 1) + ' is damaged.' };
    const v = validatePlan(e.plan, null);
    if (!v.ok) return { ok: false, error: 'Plan ' + (i + 1) + ' (' + cleanName(e.name, 'unnamed') + '): ' + (v.errors[0] || 'it has empty slots') + '.' };
    if (e.missionId && knownMissionIds.indexOf(e.missionId) === -1) return { ok: false, error: 'Plan ' + (i + 1) + ' is for an island this version doesn’t have.' };
    plans.push(e);
  }
  const progress = {};
  const p = data.progress && typeof data.progress === 'object' ? data.progress : {};
  for (const id of Object.keys(p)) {
    if (knownMissionIds.indexOf(id) === -1) continue;
    const bt = p[id] && p[id].bestTurn;
    progress[id] = { cleared: !!(p[id] && p[id].cleared), bestTurn: typeof bt === 'number' && isFinite(bt) && bt >= 1 && bt <= 30 ? Math.floor(bt) : null };
  }
  return { ok: true, data: { companion: typeof data.companion === 'string' ? cleanName(data.companion, 'Pip') : null, progress, notebook: plans } };
}

// Import as a copy: plans get new ids and never replace what is already saved.
export function mergeBackup(store, data, makeId, now) {
  for (const id of Object.keys(data.progress)) {
    const ms = missionState(store, id);
    const p = data.progress[id];
    if (p.cleared) {
      ms.cleared = true;
      if (p.bestTurn && (!ms.bestTurn || p.bestTurn < ms.bestTurn)) ms.bestTurn = p.bestTurn;
    }
  }
  let added = 0;
  for (const e of data.notebook) {
    const plan = JSON.parse(JSON.stringify(e.plan));
    plan.id = makeId();
    store.notebook.push({
      id: makeId(),
      name: cleanName(e.name, 'Restored plan'),
      missionId: e.missionId || null,
      createdAt: typeof e.createdAt === 'number' ? e.createdAt : now,
      plan,
      tiny: e.tiny && Array.isArray(e.tiny.actions) ? { outcome: String(e.tiny.outcome), finalTurn: Number(e.tiny.finalTurn) || 0, actions: e.tiny.actions.filter((a) => typeof a === 'string').slice(0, 30) } : null,
      restored: true,
    });
    added++;
  }
  if (data.companion && store.companion === 'Pip') store.companion = data.companion;
  return added;
}
