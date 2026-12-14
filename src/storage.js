/**
 * localStorage persistence for CRM lead states ("contacted" / "interested"),
 * user notes, and plan mode. Seamlessly normalizes legacy Italian status keys.
 */

const STORAGE_KEY = 'newopening_radar_crm_v1';
const PLAN_KEY = 'newopening_radar_plan_v1';

const STATUS_ALIASES = {
  contattato: 'contacted',
  interessante: 'interested',
  contacted: 'contacted',
  interested: 'interested',
};

function normalizeStatusKey(status) {
  if (!status) return undefined;
  return STATUS_ALIASES[String(status).toLowerCase()] || undefined;
}

function getStorage(storageOverride) {
  if (storageOverride) return storageOverride;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Load all saved lead statuses from localStorage.
 * Shape: { [leadId]: { status?: 'contacted' | 'interested', note?: string, updatedAt: string } }
 */
export function loadLeadStatuses(storageOverride) {
  const store = getStorage(storageOverride);
  if (!store) return {};
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};

    const normalized = {};
    for (const [id, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry !== 'object') continue;
      const mapped = normalizeStatusKey(entry.status);
      normalized[id] = {
        ...entry,
        ...(mapped ? { status: mapped } : {}),
      };
      if (!mapped) delete normalized[id].status;
    }
    return normalized;
  } catch {
    return {};
  }
}

/**
 * Persist lead statuses map to localStorage.
 */
export function saveLeadStatuses(statuses, storageOverride) {
  const store = getStorage(storageOverride);
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(statuses || {}));
    return true;
  } catch {
    return false;
  }
}

/**
 * Toggle or set a lead's CRM status ("contacted" | "interested" | null).
 */
export function setLeadStatus(statuses, leadId, nextStatus, storageOverride) {
  const updated = { ...(statuses || {}) };
  const current = updated[leadId] || {};
  const canonicalNext = normalizeStatusKey(nextStatus);
  const canonicalCurrent = normalizeStatusKey(current.status);

  if (!canonicalNext || canonicalCurrent === canonicalNext) {
    if (current.note) {
      updated[leadId] = { note: current.note, updatedAt: new Date().toISOString() };
    } else {
      delete updated[leadId];
    }
  } else {
    updated[leadId] = {
      ...current,
      status: canonicalNext,
      updatedAt: new Date().toISOString(),
    };
  }

  saveLeadStatuses(updated, storageOverride);
  return updated;
}

/**
 * Save a free-text sales note on a lead.
 */
export function setLeadNote(statuses, leadId, note, storageOverride) {
  const updated = { ...(statuses || {}) };
  const trimmed = String(note || '').trim();
  const current = updated[leadId] || {};

  if (!trimmed && !current.status) {
    delete updated[leadId];
  } else {
    updated[leadId] = {
      ...current,
      note: trimmed,
      updatedAt: new Date().toISOString(),
    };
  }

  saveLeadStatuses(updated, storageOverride);
  return updated;
}

/**
 * Load plan mode ("pro" | "free").
 */
export function loadPlanMode(storageOverride) {
  const store = getStorage(storageOverride);
  if (!store) return 'pro';
  try {
    const value = store.getItem(PLAN_KEY);
    return value === 'free' ? 'free' : 'pro';
  } catch {
    return 'pro';
  }
}

export function savePlanMode(mode, storageOverride) {
  const store = getStorage(storageOverride);
  if (!store) return;
  try {
    store.setItem(PLAN_KEY, mode === 'free' ? 'free' : 'pro');
  } catch {
    // Ignore storage quota errors
  }
}
