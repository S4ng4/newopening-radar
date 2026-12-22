/**
 * Multi-Tenant Persistent CRM Storage + Pro Demo Unlock Gate.
 *
 * Isolates all CRM leads, pipeline stages, assignees, follow-up dates, notes,
 * and immutable activity logs per workspace (`tenantId`).
 * Transparently migrates legacy v1 `localStorage` CRM records into the default tenant.
 */

import { PRO_PASSWORD_HASH } from './auth.js';

const LEGACY_STORAGE_KEY = 'newopening_radar_crm_v1';
const TENANTS_STORAGE_KEY = 'newopening_radar_tenants_v2';
const ACTIVE_TENANT_KEY = 'newopening_radar_active_tenant_v2';
const PLAN_KEY = 'newopening_radar_plan_v1';
const PRO_UNLOCK_KEY = 'newopening_radar_pro_unlocked_v1';

export const DEFAULT_TENANT_ID = 'default';

export const CRM_STAGES = [
  { id: 'unworked', label: 'Unworked' },
  { id: 'qualified', label: 'Qualified' },
  { id: 'contacted', label: 'Contacted' },
  { id: 'meeting', label: 'Meeting / Demo' },
  { id: 'won', label: 'Won' },
  { id: 'disqualified', label: 'Disqualified' },
];

const STAGE_ALIASES = {
  contattato: 'contacted',
  interessante: 'qualified',
  interested: 'qualified',
  contacted: 'contacted',
  qualified: 'qualified',
  meeting: 'meeting',
  won: 'won',
  disqualified: 'disqualified',
  unworked: 'unworked',
};

export function normalizeCrmStage(stage) {
  if (!stage) return '';
  return STAGE_ALIASES[String(stage).toLowerCase()] || '';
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

function createDefaultStore() {
  return {
    version: 2,
    tenants: {
      [DEFAULT_TENANT_ID]: {
        id: DEFAULT_TENANT_ID,
        name: 'Default Team',
        createdAt: new Date().toISOString(),
        leads: {},
        savedTerritories: [],
      },
    },
  };
}

/**
 * Load the full multi-tenant CRM store, migrating any legacy v1 entries on first read.
 */
function loadTenantStore(storageOverride) {
  const store = getStorage(storageOverride);
  const fallback = createDefaultStore();
  if (!store) return fallback;

  try {
    const rawV2 = store.getItem(TENANTS_STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      if (parsed && typeof parsed === 'object' && parsed.tenants && typeof parsed.tenants === 'object') {
        if (!parsed.tenants[DEFAULT_TENANT_ID]) {
          parsed.tenants[DEFAULT_TENANT_ID] = fallback.tenants[DEFAULT_TENANT_ID];
        }
        for (const tenant of Object.values(parsed.tenants)) {
          if (tenant && typeof tenant === 'object') {
            if (!tenant.leads || typeof tenant.leads !== 'object') tenant.leads = {};
            if (!Array.isArray(tenant.savedTerritories)) tenant.savedTerritories = [];
          }
        }
        return parsed;
      }
    }

    // One-time transparent migration from v1 single-tenant CRM map
    const rawV1 = store.getItem(LEGACY_STORAGE_KEY);
    if (rawV1) {
      const legacy = JSON.parse(rawV1);
      if (legacy && typeof legacy === 'object') {
        const migrated = {};
        for (const [leadId, entry] of Object.entries(legacy)) {
          if (!entry || typeof entry !== 'object') continue;
          const stage = normalizeCrmStage(entry.stage || entry.status);
          const updatedAt = entry.updatedAt || new Date().toISOString();
          migrated[leadId] = {
            stage: stage || undefined,
            status: stage || undefined,
            assignee: '',
            followUpDate: '',
            note: entry.note || '',
            activityLog: stage
              ? [{ timestamp: updatedAt, action: 'stage_change', detail: `Migrated status: ${stage}` }]
              : [],
            updatedAt,
          };
        }
        fallback.tenants[DEFAULT_TENANT_ID].leads = migrated;
        store.setItem(TENANTS_STORAGE_KEY, JSON.stringify(fallback));
      }
    }
  } catch {
    return fallback;
  }

  return fallback;
}

function persistTenantStore(data, storageOverride) {
  const store = getStorage(storageOverride);
  if (!store) return false;
  try {
    store.setItem(TENANTS_STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function getActiveTenantId(storageOverride) {
  const store = getStorage(storageOverride);
  const data = loadTenantStore(storageOverride);
  if (!store) return DEFAULT_TENANT_ID;
  try {
    const saved = store.getItem(ACTIVE_TENANT_KEY);
    if (saved && data.tenants[saved]) return saved;
  } catch {
    // Ignore storage read error
  }
  return DEFAULT_TENANT_ID;
}

export function setActiveTenantId(tenantId, storageOverride) {
  const store = getStorage(storageOverride);
  const data = loadTenantStore(storageOverride);
  const validId = data.tenants[tenantId] ? tenantId : DEFAULT_TENANT_ID;
  if (store) {
    try {
      store.setItem(ACTIVE_TENANT_KEY, validId);
    } catch {
      // Ignore storage write error
    }
  }
  return validId;
}

export function listWorkspaces(storageOverride) {
  const data = loadTenantStore(storageOverride);
  return Object.values(data.tenants).map((t) => ({
    id: t.id,
    name: t.name,
    createdAt: t.createdAt,
    leadCount: Object.keys(t.leads || {}).length,
    territoryCount: Array.isArray(t.savedTerritories) ? t.savedTerritories.length : 0,
  }));
}

export function createWorkspace(name, storageOverride) {
  const cleanName = String(name || '').trim();
  if (!cleanName) return null;
  const data = loadTenantStore(storageOverride);
  const baseSlug = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28) || 'workspace';

  let id = baseSlug;
  let counter = 2;
  while (data.tenants[id]) {
    id = `${baseSlug}-${counter}`;
    counter += 1;
  }

  data.tenants[id] = {
    id,
    name: cleanName,
    createdAt: new Date().toISOString(),
    leads: {},
    savedTerritories: [],
  };
  persistTenantStore(data, storageOverride);
  setActiveTenantId(id, storageOverride);
  return { id, name: cleanName, leadCount: 0, territoryCount: 0 };
}

/**
 * Load all CRM lead records for the active (or specified) tenant.
 */
export function loadLeadStatuses(storageOverride, tenantIdOverride) {
  const data = loadTenantStore(storageOverride);
  const tenantId = tenantIdOverride || getActiveTenantId(storageOverride);
  const leads = data.tenants[tenantId]?.leads || {};
  const result = {};
  for (const [id, entry] of Object.entries(leads)) {
    if (!entry || typeof entry !== 'object') continue;
    const stage = normalizeCrmStage(entry.stage || entry.status);
    result[id] = {
      ...entry,
      ...(stage ? { stage, status: stage } : {}),
      activityLog: Array.isArray(entry.activityLog) ? entry.activityLog : [],
    };
    if (!stage) {
      delete result[id].stage;
      delete result[id].status;
    }
  }
  return result;
}

export function saveLeadStatuses(statuses, storageOverride, tenantIdOverride) {
  const data = loadTenantStore(storageOverride);
  const tenantId = tenantIdOverride || getActiveTenantId(storageOverride);
  if (!data.tenants[tenantId]) {
    data.tenants[tenantId] = {
      id: tenantId,
      name: tenantId,
      createdAt: new Date().toISOString(),
      leads: {},
      savedTerritories: [],
    };
  }
  data.tenants[tenantId].leads = statuses || {};
  return persistTenantStore(data, storageOverride);
}

/**
 * Update any combination of CRM fields (`stage`, `assignee`, `followUpDate`, `note`)
 * and append an entry to the immutable activity log.
 */
export function updateLeadCrm(statuses, leadId, patch = {}, storageOverride, tenantIdOverride) {
  const updated = { ...(statuses || {}) };
  const current = updated[leadId] || { activityLog: [] };
  const nowIso = new Date().toISOString();
  const nextLog = Array.isArray(current.activityLog) ? [...current.activityLog] : [];

  let nextStage = normalizeCrmStage(current.stage || current.status);
  if (Object.prototype.hasOwnProperty.call(patch, 'stage')) {
    const requested = normalizeCrmStage(patch.stage);
    const resolved = requested === 'unworked' ? '' : requested;
    if (resolved !== nextStage) {
      nextStage = resolved;
      nextLog.unshift({
        timestamp: nowIso,
        action: 'stage_change',
        detail: resolved ? `Stage set to ${resolved}` : 'Stage reset to unworked',
      });
    }
  }

  const nextAssignee = Object.prototype.hasOwnProperty.call(patch, 'assignee')
    ? String(patch.assignee || '').trim()
    : (current.assignee || '');

  const nextFollowUp = Object.prototype.hasOwnProperty.call(patch, 'followUpDate')
    ? String(patch.followUpDate || '').trim()
    : (current.followUpDate || '');

  const nextNote = Object.prototype.hasOwnProperty.call(patch, 'note')
    ? String(patch.note || '').trim()
    : (current.note || '');

  const nextContactName = Object.prototype.hasOwnProperty.call(patch, 'contactName')
    ? String(patch.contactName || '').trim()
    : (current.contactName || '');

  const nextContactRole = Object.prototype.hasOwnProperty.call(patch, 'contactRole')
    ? String(patch.contactRole || '').trim()
    : (current.contactRole || '');

  const nextContactPhone = Object.prototype.hasOwnProperty.call(patch, 'contactPhone')
    ? String(patch.contactPhone || '').trim()
    : (current.contactPhone || '');

  const nextContactEmail = Object.prototype.hasOwnProperty.call(patch, 'contactEmail')
    ? String(patch.contactEmail || '').trim()
    : (current.contactEmail || '');

  if (Object.prototype.hasOwnProperty.call(patch, 'assignee') && nextAssignee !== (current.assignee || '')) {
    nextLog.unshift({
      timestamp: nowIso,
      action: 'assignee_change',
      detail: nextAssignee ? `Assigned to ${nextAssignee}` : 'Unassigned',
    });
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'followUpDate') && nextFollowUp !== (current.followUpDate || '')) {
    nextLog.unshift({
      timestamp: nowIso,
      action: 'followup_change',
      detail: nextFollowUp ? `Follow-up scheduled: ${nextFollowUp}` : 'Follow-up cleared',
    });
  }

  if (
    (Object.prototype.hasOwnProperty.call(patch, 'contactName') && nextContactName !== (current.contactName || '')) ||
    (Object.prototype.hasOwnProperty.call(patch, 'contactEmail') && nextContactEmail !== (current.contactEmail || '')) ||
    (Object.prototype.hasOwnProperty.call(patch, 'contactPhone') && nextContactPhone !== (current.contactPhone || ''))
  ) {
    nextLog.unshift({
      timestamp: nowIso,
      action: 'enrichment_update',
      detail: 'Decision maker contact enriched',
    });
  }

  if (
    !nextStage &&
    !nextAssignee &&
    !nextFollowUp &&
    !nextNote &&
    !nextContactName &&
    !nextContactRole &&
    !nextContactPhone &&
    !nextContactEmail
  ) {
    delete updated[leadId];
  } else {
    updated[leadId] = {
      ...(nextStage ? { stage: nextStage, status: nextStage } : {}),
      assignee: nextAssignee,
      followUpDate: nextFollowUp,
      note: nextNote,
      contactName: nextContactName,
      contactRole: nextContactRole,
      contactPhone: nextContactPhone,
      contactEmail: nextContactEmail,
      activityLog: nextLog.slice(0, 25),
      updatedAt: nowIso,
    };
  }

  saveLeadStatuses(updated, storageOverride, tenantIdOverride);
  return updated;
}

/**
 * Toggle or set a lead's CRM stage (backward-compatible helper).
 */
export function setLeadStatus(statuses, leadId, nextStatus, storageOverride, tenantIdOverride) {
  const current = statuses?.[leadId];
  const curStage = normalizeCrmStage(current?.stage || current?.status);
  const reqStage = normalizeCrmStage(nextStatus);
  const target = !reqStage || curStage === reqStage ? 'unworked' : reqStage;
  return updateLeadCrm(statuses, leadId, { stage: target }, storageOverride, tenantIdOverride);
}

/**
 * Save a free-text sales note on a lead (backward-compatible helper).
 */
export function setLeadNote(statuses, leadId, note, storageOverride, tenantIdOverride) {
  return updateLeadCrm(statuses, leadId, { note }, storageOverride, tenantIdOverride);
}

/**
 * Export the active workspace CRM data as portable JSON.
 */
export function exportWorkspaceJson(storageOverride, tenantIdOverride) {
  const data = loadTenantStore(storageOverride);
  const tenantId = tenantIdOverride || getActiveTenantId(storageOverride);
  const tenant = data.tenants[tenantId] || data.tenants[DEFAULT_TENANT_ID];
  return JSON.stringify(
    {
      schema: 'newopening-radar-workspace-v2',
      exportedAt: new Date().toISOString(),
      workspace: tenant,
    },
    null,
    2
  );
}

/**
 * Import a workspace JSON backup into the multi-tenant store.
 */
export function importWorkspaceJson(jsonString, storageOverride) {
  const parsed = JSON.parse(jsonString);
  const ws = parsed?.workspace;
  if (!ws || typeof ws !== 'object' || typeof ws.leads !== 'object') {
    throw new Error('Invalid workspace backup file');
  }
  const data = loadTenantStore(storageOverride);
  const tenantId = typeof ws.id === 'string' && ws.id.trim() ? ws.id.trim() : DEFAULT_TENANT_ID;
  data.tenants[tenantId] = {
    id: tenantId,
    name: typeof ws.name === 'string' && ws.name.trim() ? ws.name.trim() : 'Imported Workspace',
    createdAt: ws.createdAt || new Date().toISOString(),
    leads: ws.leads || {},
    savedTerritories: Array.isArray(ws.savedTerritories) ? ws.savedTerritories : [],
  };
  persistTenantStore(data, storageOverride);
  setActiveTenantId(tenantId, storageOverride);
  return data.tenants[tenantId];
}

/* ---------------- Saved Territory Alerts (Multi-Tenant) ---------------- */

function sanitizeBounds(bounds) {
  if (!bounds || typeof bounds !== 'object') return null;
  const north = Number(bounds.north);
  const south = Number(bounds.south);
  const east = Number(bounds.east);
  const west = Number(bounds.west);
  if (![north, south, east, west].every(Number.isFinite)) return null;
  return {
    north: Number(Math.max(north, south).toFixed(5)),
    south: Number(Math.min(north, south).toFixed(5)),
    east: Number(Math.max(east, west).toFixed(5)),
    west: Number(Math.min(east, west).toFixed(5)),
  };
}

export function loadSavedTerritories(storageOverride, tenantIdOverride) {
  const data = loadTenantStore(storageOverride);
  const tenantId = tenantIdOverride || getActiveTenantId(storageOverride);
  const list = data.tenants[tenantId]?.savedTerritories;
  return Array.isArray(list) ? list.filter((t) => t && t.id && t.bounds) : [];
}

export function saveTerritoryAlert(territory, storageOverride, tenantIdOverride) {
  const cleanName = String(territory?.name || '').trim();
  const bounds = sanitizeBounds(territory?.bounds);
  if (!cleanName || !bounds) return loadSavedTerritories(storageOverride, tenantIdOverride);

  const data = loadTenantStore(storageOverride);
  const tenantId = tenantIdOverride || getActiveTenantId(storageOverride);
  if (!data.tenants[tenantId]) {
    data.tenants[tenantId] = {
      id: tenantId,
      name: tenantId,
      createdAt: new Date().toISOString(),
      leads: {},
      savedTerritories: [],
    };
  }

  const minScoreNum = Number(territory.minScore);
  const minScore = Number.isFinite(minScoreNum) && minScoreNum > 0
    ? Math.min(100, Math.max(0, Math.round(minScoreNum)))
    : 0;
  const licenseType = territory.licenseType && territory.licenseType !== 'all'
    ? String(territory.licenseType)
    : 'all';

  const existing = Array.isArray(data.tenants[tenantId].savedTerritories)
    ? data.tenants[tenantId].savedTerritories
    : [];
  const id = typeof territory.id === 'string' && territory.id.trim()
    ? territory.id.trim()
    : `terr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

  const entry = {
    id,
    name: cleanName,
    bounds,
    minScore,
    licenseType,
    createdAt: territory.createdAt || new Date().toISOString(),
  };

  const idx = existing.findIndex((t) => t.id === id);
  const next = idx >= 0
    ? existing.map((t, i) => (i === idx ? entry : t))
    : [entry, ...existing].slice(0, 25);

  data.tenants[tenantId].savedTerritories = next;
  persistTenantStore(data, storageOverride);
  return next;
}

export function deleteTerritoryAlert(territoryId, storageOverride, tenantIdOverride) {
  const data = loadTenantStore(storageOverride);
  const tenantId = tenantIdOverride || getActiveTenantId(storageOverride);
  if (!data.tenants[tenantId]) return [];
  const existing = Array.isArray(data.tenants[tenantId].savedTerritories)
    ? data.tenants[tenantId].savedTerritories
    : [];
  const next = existing.filter((t) => t.id !== territoryId);
  data.tenants[tenantId].savedTerritories = next;
  persistTenantStore(data, storageOverride);
  return next;
}

/* ---------------- Pro Demo Password Unlock Gate ---------------- */

export function isProUnlocked(storageOverride) {
  const store = getStorage(storageOverride);
  if (!store) return false;
  try {
    return store.getItem(PRO_UNLOCK_KEY) === PRO_PASSWORD_HASH;
  } catch {
    return false;
  }
}

export function setProUnlocked(unlocked, storageOverride) {
  const store = getStorage(storageOverride);
  if (!store) return false;
  try {
    if (unlocked) {
      store.setItem(PRO_UNLOCK_KEY, PRO_PASSWORD_HASH);
    } else if (typeof store.removeItem === 'function') {
      store.removeItem(PRO_UNLOCK_KEY);
    } else {
      store.setItem(PRO_UNLOCK_KEY, '');
    }
    return true;
  } catch {
    return false;
  }
}

export function loadPlanMode(storageOverride) {
  if (!isProUnlocked(storageOverride)) return 'free';
  const store = getStorage(storageOverride);
  if (!store) return 'free';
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
    const safeMode = mode === 'pro' && isProUnlocked(storageOverride) ? 'pro' : 'free';
    store.setItem(PLAN_KEY, safeMode);
  } catch {
    // Ignore storage quota errors
  }
}
