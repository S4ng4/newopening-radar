/**
 * NewOpening Radar — Main SPA Controller (Milestone 1: BI, Data Governance & Multi-Tenant CRM).
 */

import {
  buildMapsUrl,
  buildOutreachTemplates,
  buildOwnerSearchUrl,
} from './adapter.js';
import { fetchAllOpenings } from './api.js';
import { verifyProPassword } from './auth.js';
import { EXPORT_PRESETS, exportToCSV } from './csv.js';
import { buildDecisionMakerBlock } from './enrichment.js';
import { deduplicateLeads } from './entities.js';
import {
  extractFacetOptions,
  filterRecords,
  paginateRecords,
  sortRecords,
} from './filters.js';
import {
  computeNeighborhoodHeat,
  evaluateTerritoryAlerts,
  formatBoundsSummary,
} from './geo.js';
import { createMapController } from './map.js';
import { describeQualityFlag } from './records.js';
import {
  createWorkspace,
  deleteTerritoryAlert,
  exportWorkspaceJson,
  getActiveTenantId,
  importWorkspaceJson,
  isProUnlocked,
  listWorkspaces,
  loadLeadStatuses,
  loadPlanMode,
  loadSavedTerritories,
  savePlanMode,
  saveTerritoryAlert,
  setActiveTenantId,
  setLeadStatus,
  setProUnlocked,
  updateLeadCrm,
} from './storage.js';

const PAGE_SIZE = 25;
const FREE_LIMIT = 15;

const STAGE_BADGE_META = {
  qualified: { label: '★ Qualified', cls: 'badge-crm-qualified' },
  contacted: { label: '✓ Contacted', cls: 'badge-crm-contacted' },
  meeting: { label: '◷ Meeting', cls: 'badge-crm-meeting' },
  won: { label: '◆ Won', cls: 'badge-crm-won' },
  disqualified: { label: '✕ Disqualified', cls: 'badge-crm-disqualified' },
};

const EXPORT_PRESET_LABELS = {
  [EXPORT_PRESETS.HUBSPOT]: 'HubSpot CSV',
  [EXPORT_PRESETS.SALESFORCE]: 'Salesforce CSV',
  [EXPORT_PRESETS.STANDARD]: 'Full CSV',
  [EXPORT_PRESETS.JSON]: 'CRM JSON',
};

const state = {
  allRecords: [],
  pipelineStats: { totalSourceRecords: 0, resolvedLeads: 0, mergedDuplicates: 0 },
  fetchedAt: null,
  sourceMode: 'loading',
  metrosLoaded: 0,
  tenantId: getActiveTenantId(),
  leadStatuses: loadLeadStatuses(),
  savedTerritories: loadSavedTerritories(),
  proUnlocked: isProUnlocked(),
  planMode: loadPlanMode(),
  autoDedupe: true,
  exportPreset: EXPORT_PRESETS.HUBSPOT,
  viewMode: 'table',
  mapClusters: true,
  mapHeat: false,
  activeTerritoryId: null,
  activeTerritoryName: null,
  pendingTerritoryBounds: null,
  filters: {
    query: '',
    metro: 'all',
    licenseType: 'all',
    status: 'all',
    scoreTier: 'all',
    crmTag: 'all',
    bounds: null,
  },
  sort: {
    key: 'filingDate',
    direction: 'descending',
  },
  page: 1,
  activeLeadId: null,
  templateType: 'email',
  templateTone: 'standard',
};

const el = {
  workspaceSelect: document.getElementById('workspace-select'),
  btnManageWorkspace: document.getElementById('btn-manage-workspace'),
  sourceBadge: document.getElementById('feed-source-badge'),
  sourceText: document.getElementById('feed-source-text'),
  btnPlanFree: document.getElementById('btn-plan-free'),
  btnPlanPro: document.getElementById('btn-plan-pro'),
  proLockIcon: document.getElementById('pro-lock-icon'),
  btnLockPro: document.getElementById('btn-lock-pro'),
  btnOpenSla: document.getElementById('btn-open-sla'),
  btnThemeToggle: document.getElementById('btn-theme-toggle'),
  btnRefresh: document.getElementById('btn-refresh'),
  freeBanner: document.getElementById('free-tier-banner'),
  btnUnlockPro: document.getElementById('btn-unlock-pro'),

  kpiTotal: document.getElementById('kpi-total-openings'),
  kpiFilteredNote: document.getElementById('kpi-filtered-note'),
  kpiStatusBreakdown: document.getElementById('kpi-status-breakdown'),
  kpiHotLeads: document.getElementById('kpi-hot-leads'),
  kpiQualityAvg: document.getElementById('kpi-quality-avg'),
  kpiDedupeNote: document.getElementById('kpi-dedupe-note'),
  kpiCities: document.getElementById('kpi-cities-count'),
  kpiMetrosBadge: document.getElementById('kpi-metros-badge'),
  kpiUpdated: document.getElementById('kpi-last-updated'),
  kpiLatestFiling: document.getElementById('kpi-latest-filing'),
  kpiCrmSummary: document.getElementById('kpi-crm-summary'),

  filterSearch: document.getElementById('filter-search'),
  filterMetro: document.getElementById('filter-metro'),
  filterLicense: document.getElementById('filter-license'),
  filterScore: document.getElementById('filter-score'),
  filterCrm: document.getElementById('filter-crm'),
  btnResetFilters: document.getElementById('btn-reset-filters'),
  btnEmptyReset: document.getElementById('btn-empty-reset'),
  exportPresetSelect: document.getElementById('export-preset-select'),
  btnExportCsv: document.getElementById('btn-export-csv'),
  exportBtnLabel: document.getElementById('export-btn-label'),
  btnToggleDedupe: document.getElementById('btn-toggle-dedupe'),
  dedupePillLabel: document.getElementById('dedupe-pill-label'),
  resultsCounter: document.getElementById('results-counter'),
  sortStatus: document.getElementById('table-sort-status'),

  activeTerritoryChip: document.getElementById('active-territory-chip'),
  activeTerritoryLabel: document.getElementById('active-territory-label'),
  btnClearTerritoryChip: document.getElementById('btn-clear-territory-chip'),

  mapSection: document.getElementById('map-intelligence-section'),
  mapMetroJumps: document.getElementById('map-metro-jumps'),
  btnMapClusters: document.getElementById('btn-map-clusters'),
  btnMapHeat: document.getElementById('btn-map-heat'),
  btnFilterMapArea: document.getElementById('btn-filter-map-area'),
  btnClearTerritory: document.getElementById('btn-clear-territory'),
  btnSaveTerritory: document.getElementById('btn-save-territory'),
  radarMap: document.getElementById('radar-map'),
  mapGeoSummary: document.getElementById('map-geo-summary'),
  territoryAlertsCount: document.getElementById('territory-alerts-count'),
  territoryAlertsList: document.getElementById('territory-alerts-list'),
  territoryAlertsEmpty: document.getElementById('territory-alerts-empty'),
  mapHotspotsList: document.getElementById('map-hotspots-list'),

  tableSection: document.getElementById('table-section'),
  table: document.getElementById('leads-table'),
  tbody: document.getElementById('leads-tbody'),
  emptyState: document.getElementById('empty-state'),
  paginationBar: document.getElementById('pagination-bar'),
  paginationInfo: document.getElementById('pagination-info'),
  paginationPages: document.getElementById('pagination-pages'),
  btnPrevPage: document.getElementById('btn-prev-page'),
  btnNextPage: document.getElementById('btn-next-page'),

  drawer: document.getElementById('lead-drawer'),
  btnCloseDrawer: document.getElementById('btn-close-drawer'),
  drawerBadges: document.getElementById('drawer-badges'),
  drawerTitle: document.getElementById('drawer-title'),
  drawerLegal: document.getElementById('drawer-legal-name'),
  drawerConfidenceBadge: document.getElementById('drawer-confidence-badge'),
  drawerFreshnessStrip: document.getElementById('drawer-freshness-strip'),
  drawerCommercialWindow: document.getElementById('drawer-commercial-window'),
  drawerOperationalGrid: document.getElementById('drawer-operational-grid'),
  drawerDmOverallBadge: document.getElementById('drawer-dm-overall-badge'),
  drawerDmSummary: document.getElementById('drawer-dm-summary'),
  drawerLinkLinkedin: document.getElementById('drawer-link-linkedin'),
  drawerDmLinkMaps: document.getElementById('drawer-dm-link-maps'),
  drawerContactName: document.getElementById('drawer-contact-name'),
  drawerContactRole: document.getElementById('drawer-contact-role'),
  drawerContactPhone: document.getElementById('drawer-contact-phone'),
  drawerContactEmail: document.getElementById('drawer-contact-email'),
  btnSaveDm: document.getElementById('btn-save-dm'),
  drawerWorkspaceName: document.getElementById('drawer-workspace-name'),
  drawerStageSelect: document.getElementById('drawer-stage-select'),
  drawerAssigneeInput: document.getElementById('drawer-assignee-input'),
  drawerFollowUpInput: document.getElementById('drawer-followup-input'),
  drawerBtnInteresting: document.getElementById('drawer-btn-interesting'),
  drawerBtnContacted: document.getElementById('drawer-btn-contacted'),
  drawerLinkMaps: document.getElementById('drawer-link-maps'),
  drawerLinkGoogle: document.getElementById('drawer-link-google'),
  drawerLinkPourwire: document.getElementById('drawer-link-pourwire'),
  drawerNoteInput: document.getElementById('drawer-note-input'),
  drawerActivityWrap: document.getElementById('drawer-activity-wrap'),
  drawerActivityLog: document.getElementById('drawer-activity-log'),
  drawerScoreCard: document.getElementById('drawer-score-card'),
  drawerInsightsList: document.getElementById('drawer-insights-list'),
  drawerFacts: document.getElementById('drawer-facts'),
  drawerSourceCount: document.getElementById('drawer-source-count'),
  drawerSourceRecords: document.getElementById('drawer-source-records'),
  drawerRawJson: document.getElementById('drawer-raw-json'),
  templateSubjectWrap: document.getElementById('template-subject-wrap'),
  templateSubjectText: document.getElementById('template-subject-text'),
  templateBodyText: document.getElementById('template-body-text'),
  btnCopyTemplate: document.getElementById('btn-copy-template'),
  btnMailtoTemplate: document.getElementById('btn-mailto-template'),

  workspaceDialog: document.getElementById('workspace-dialog'),
  btnCloseWorkspace: document.getElementById('btn-close-workspace'),
  workspaceCreateForm: document.getElementById('workspace-create-form'),
  workspaceNameInput: document.getElementById('workspace-name-input'),
  btnExportWorkspace: document.getElementById('btn-export-workspace'),
  inputImportWorkspace: document.getElementById('input-import-workspace'),

  territoryDialog: document.getElementById('territory-dialog'),
  territoryForm: document.getElementById('territory-form'),
  territoryNameInput: document.getElementById('territory-name-input'),
  territoryBoundsPreview: document.getElementById('territory-bounds-preview'),
  territoryMinScore: document.getElementById('territory-min-score'),
  territoryLicenseSelect: document.getElementById('territory-license-select'),
  btnCloseTerritory: document.getElementById('btn-close-territory'),
  btnCancelTerritory: document.getElementById('btn-cancel-territory'),

  slaDialog: document.getElementById('sla-dialog'),
  btnCloseSla: document.getElementById('btn-close-sla'),
  btnDismissSla: document.getElementById('btn-dismiss-sla'),

  proAuthDialog: document.getElementById('pro-auth-dialog'),
  proAuthForm: document.getElementById('pro-auth-form'),
  proPasswordInput: document.getElementById('pro-password-input'),
  btnTogglePassword: document.getElementById('btn-toggle-password'),
  proAuthError: document.getElementById('pro-auth-error'),
  btnCloseAuth: document.getElementById('btn-close-auth'),
  btnCancelAuth: document.getElementById('btn-cancel-auth'),

  toast: document.getElementById('toast'),
};

const mapController = createMapController({
  container: el.radarMap,
  onSelectLead: (leadId) => openDrawer(leadId),
});

let toastTimer = null;
function showToast(message) {
  el.toast.textContent = message;
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, 2800);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateUS(isoDate) {
  if (!isoDate) return 'N/A';
  const ts = Date.parse(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(ts)) return isoDate;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(ts));
}

function formatSyncTimeUS(isoTimestamp) {
  if (!isoTimestamp) return '—';
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function licenseBadgeClass(category) {
  switch (category) {
    case 'Full Liquor':
    case 'Bar / Assembly':
      return 'badge-lic-full';
    case 'Beer & Wine':
    case 'Sidewalk Cafe':
      return 'badge-lic-bw';
    case 'Food & Beverage':
    case 'Restaurant (30+ Seats)':
      return 'badge-lic-fb';
    default:
      return 'badge-lic-permit';
  }
}

function scoreBadgeClass(tier) {
  if (tier === 'High-Priority' || tier === 'Hot') return 'score-high';
  if (tier === 'Potential' || tier === 'Warm') return 'score-potential';
  if (tier === 'Qualify') return 'score-qualify';
  return 'score-low';
}

function enrichBadgeClass(status) {
  if (status === 'Verified') return 'enrich-verified';
  if (status === 'Estimated') return 'enrich-estimated';
  return 'enrich-pending';
}

/* ---------------- Theme Toggle (Modern Web Guidance two-state override) ---------------- */

function getSystemColorScheme() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getEffectiveColorScheme() {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta?.content === 'light') return 'light';
  return 'dark';
}

function applyColorScheme(value) {
  const resolved = value === 'light' ? 'light' : 'dark';
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.content = resolved;
  }
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.content = resolved === 'light' ? '#F4F7FC' : '#0B1220';
  }
  el.btnThemeToggle.setAttribute(
    'aria-label',
    resolved === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
  );
  mapController.syncTheme(resolved);
}

function toggleColorScheme() {
  const rendered = getEffectiveColorScheme();
  const target = rendered === 'dark' ? 'light' : 'dark';
  try {
    localStorage.setItem('color-scheme', target);
  } catch {
    // Ignore storage write error
  }
  applyColorScheme(target);
}

/* ---------------- Workspace / Multi-Tenant UI ---------------- */

function renderWorkspacesSelect() {
  const workspaces = listWorkspaces();
  el.workspaceSelect.innerHTML = '';
  for (const ws of workspaces) {
    const opt = document.createElement('option');
    opt.value = ws.id;
    opt.textContent = `${ws.name} (${ws.leadCount})`;
    el.workspaceSelect.appendChild(opt);
  }
  el.workspaceSelect.value = state.tenantId;
  const activeWs = workspaces.find((w) => w.id === state.tenantId);
  if (el.drawerWorkspaceName) {
    el.drawerWorkspaceName.textContent = activeWs?.name || 'Default Team';
  }
}

/* ---------------- Filtering, Facets & KPIs ---------------- */

function getProcessedRows() {
  const sortedAll = sortRecords(state.allRecords, state.sort);
  const filteredRaw = filterRecords(sortedAll, state.filters, state.leadStatuses);
  const filtered = state.autoDedupe ? deduplicateLeads(filteredRaw).leads : filteredRaw;
  if (state.planMode === 'free') {
    return {
      totalMatched: filtered.length,
      rows: filtered.slice(0, FREE_LIMIT),
      isCapped: filtered.length > FREE_LIMIT,
    };
  }
  return {
    totalMatched: filtered.length,
    rows: filtered,
    isCapped: false,
  };
}

function hasActiveFilters() {
  return Boolean(
    state.filters.query.trim() ||
    state.filters.metro !== 'all' ||
    state.filters.licenseType !== 'all' ||
    state.filters.status !== 'all' ||
    state.filters.scoreTier !== 'all' ||
    state.filters.crmTag !== 'all' ||
    state.filters.bounds
  );
}

function populateFacetSelects() {
  const { metros, licenseTypes } = extractFacetOptions(state.allRecords);

  const prevMetro = state.filters.metro;
  el.filterMetro.innerHTML = '<option value="all">All metros</option>';
  for (const m of metros) {
    const opt = document.createElement('option');
    opt.value = m.slug;
    opt.textContent = `${m.name} (${m.state}) — ${m.count}`;
    el.filterMetro.appendChild(opt);
  }
  el.filterMetro.value = metros.some((m) => m.slug === prevMetro) ? prevMetro : 'all';

  const prevLic = state.filters.licenseType;
  el.filterLicense.innerHTML = '<option value="all">All license classes</option>';
  el.territoryLicenseSelect.innerHTML = '<option value="all">All license classes</option>';
  for (const lic of licenseTypes) {
    const opt = document.createElement('option');
    opt.value = lic.value;
    opt.textContent = `${lic.label} (${lic.count})`;
    el.filterLicense.appendChild(opt);

    const opt2 = document.createElement('option');
    opt2.value = lic.value;
    opt2.textContent = lic.label;
    el.territoryLicenseSelect.appendChild(opt2);
  }
  el.filterLicense.value = licenseTypes.some((l) => l.value === prevLic) ? prevLic : 'all';
}

function renderKpis(processed) {
  const total = state.allRecords.length;
  const facets = extractFacetOptions(state.allRecords);

  let countNew = 0;
  let countApproved = 0;
  let highPriorityCount = 0;
  let qualitySum = 0;
  let latestTs = 0;
  let latestIso = null;

  for (const rec of state.allRecords) {
    if (rec.status === 'new') countNew += 1;
    if (rec.status === 'approved') countApproved += 1;
    if ((rec.leadScore || 0) >= 80) highPriorityCount += 1;
    qualitySum += rec.dataQuality?.score || 0;
    if (rec.filingTimestamp > latestTs) {
      latestTs = rec.filingTimestamp;
      latestIso = rec.filingDate;
    }
  }

  const avgQuality = total > 0 ? Math.round(qualitySum / total) : 0;

  const stageCounts = { qualified: 0, contacted: 0, meeting: 0, won: 0 };
  for (const entry of Object.values(state.leadStatuses)) {
    const st = entry?.stage || entry?.status;
    if (st && Object.prototype.hasOwnProperty.call(stageCounts, st)) {
      stageCounts[st] += 1;
    }
  }

  el.kpiTotal.textContent = String(total);
  el.kpiFilteredNote.textContent = hasActiveFilters()
    ? `${processed.totalMatched} filtered`
    : `${countNew} pending`;
  el.kpiStatusBreakdown.textContent = `${state.pipelineStats.totalSourceRecords || total} source records · ${countApproved} issued`;

  el.kpiHotLeads.textContent = String(highPriorityCount);
  el.kpiQualityAvg.textContent = `Quality ${avgQuality}/100`;
  el.kpiDedupeNote.textContent = `0–100 scale · ${state.pipelineStats.mergedDuplicates || 0} duplicates merged`;

  el.kpiCities.textContent = String(facets.uniqueCitiesCount);
  el.kpiMetrosBadge.textContent = `${state.metrosLoaded || facets.metros.length} US metros`;

  el.kpiUpdated.textContent = formatSyncTimeUS(state.fetchedAt);
  el.kpiLatestFiling.textContent = latestIso ? `Latest: ${formatDateUS(latestIso)}` : 'Live Feeds';
  el.kpiCrmSummary.textContent = `${stageCounts.qualified} Qualified · ${stageCounts.contacted} Contacted · ${stageCounts.meeting} Meeting · ${stageCounts.won} Won`;
}

/* ---------------- Map Intelligence & Territory Planning ---------------- */

function setViewMode(mode) {
  const safeMode = ['table', 'split', 'map'].includes(mode) ? mode : 'table';
  state.viewMode = safeMode;

  document.querySelectorAll('[data-view-mode]').forEach((btn) => {
    const active = btn.dataset.viewMode === safeMode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  const showMap = safeMode === 'split' || safeMode === 'map';
  const showTable = safeMode === 'table' || safeMode === 'split';

  el.mapSection.hidden = !showMap;
  el.mapSection.classList.toggle('is-full-map', safeMode === 'map');
  el.tableSection.hidden = !showTable;

  if (showMap) {
    const wasReady = mapController.isReady();
    mapController.init(getEffectiveColorScheme());
    mapController.syncTheme(getEffectiveColorScheme());
    mapController.invalidateSize();
    if (!wasReady && state.filters.metro !== 'all') {
      mapController.flyToMetro(state.filters.metro);
    }
  }

  render();
}

function clearTerritoryFilter(silent = false) {
  state.filters.bounds = null;
  state.activeTerritoryId = null;
  state.activeTerritoryName = null;
  state.page = 1;
  render();
  if (!silent) showToast('Territory area filter cleared');
}

function syncMetroJumpButtons() {
  if (!el.mapMetroJumps) return;
  el.mapMetroJumps.querySelectorAll('[data-map-metro]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.mapMetro === state.filters.metro);
  });
}

function renderMapIntelligence(processed) {
  const hasBounds = Boolean(state.filters.bounds);
  el.activeTerritoryChip.hidden = !hasBounds;
  el.btnClearTerritory.hidden = !hasBounds;
  if (hasBounds) {
    el.activeTerritoryLabel.textContent = state.activeTerritoryName
      ? `Territory: ${state.activeTerritoryName}`
      : `Area: ${formatBoundsSummary(state.filters.bounds)}`;
  }

  el.btnMapClusters.classList.toggle('is-active', state.mapClusters);
  el.btnMapClusters.setAttribute('aria-pressed', String(state.mapClusters));
  el.btnMapHeat.classList.toggle('is-active', state.mapHeat);
  el.btnMapHeat.setAttribute('aria-pressed', String(state.mapHeat));
  syncMetroJumpButtons();

  const mapped = processed.rows.filter((r) => r.geo && Number.isFinite(r.geo.lat) && Number.isFinite(r.geo.lng));
  const exactCount = mapped.filter((r) => !r.geo.isInferred).length;
  const inferredCount = mapped.length - exactCount;
  if (el.mapGeoSummary) {
    el.mapGeoSummary.textContent = `${mapped.length} mapped · ${exactCount} exact parcel · ${inferredCount} inferred`;
  }

  // Update Leaflet canvas when visible
  if (state.viewMode !== 'table' && mapController.isReady()) {
    mapController.update({
      leads: processed.rows,
      showClusters: state.mapClusters,
      showHeat: state.mapHeat,
      activeBounds: state.filters.bounds,
      activeLeadId: state.activeLeadId,
    });
  }

  // Evaluate and render Saved Territory Alerts for active tenant
  const evaluated = evaluateTerritoryAlerts(state.allRecords, state.savedTerritories);
  el.territoryAlertsCount.textContent = String(evaluated.length);
  el.territoryAlertsEmpty.hidden = evaluated.length > 0;
  el.territoryAlertsList.innerHTML = evaluated
    .map((t) => {
      const isActive = state.activeTerritoryId === t.id;
      const rules = [
        t.minScore > 0 ? `Score ≥${t.minScore}` : null,
        t.licenseType && t.licenseType !== 'all' ? t.licenseType : null,
      ].filter(Boolean).join(' · ');

      return `
        <li class="territory-item ${isActive ? 'is-active' : ''}">
          <div class="territory-item-top">
            <span class="territory-name">${escapeHtml(t.name)}</span>
            <span class="badge ${t.hotCount > 0 ? 'badge-lic-full' : 'badge-city'}">${t.matchCount} leads${t.hotCount > 0 ? ` · ${t.hotCount} High-Priority` : ''}</span>
          </div>
          <div class="territory-meta">${escapeHtml(formatBoundsSummary(t.bounds))}${rules ? ` · ${escapeHtml(rules)}` : ''}</div>
          <div class="territory-item-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-apply-territory="${escapeHtml(t.id)}">${isActive ? 'Re-center' : 'Apply & Zoom'}</button>
            <button type="button" class="btn btn-ghost btn-sm" data-delete-territory="${escapeHtml(t.id)}" aria-label="Delete territory ${escapeHtml(t.name)}">Delete</button>
          </div>
        </li>
      `;
    })
    .join('');

  // Render Top Active Hotspots from current filtered rows
  const hotspots = computeNeighborhoodHeat(processed.rows, 8);
  if (hotspots.length === 0) {
    el.mapHotspotsList.innerHTML = '<li class="territory-empty">No mapped leads in current filter set.</li>';
  } else {
    el.mapHotspotsList.innerHTML = hotspots
      .map(
        (spot) => `
          <li>
            <button type="button" class="hotspot-btn" data-hotspot-lat="${spot.lat}" data-hotspot-lng="${spot.lng}">
              <span class="hotspot-label">${escapeHtml(spot.label)}</span>
              <span class="hotspot-metrics">${spot.count} · ${spot.hotCount} High-Pri</span>
            </button>
          </li>
        `
      )
      .join('');
  }
}

function renderSkeleton() {
  const rows = [];
  for (let i = 0; i < 8; i += 1) {
    rows.push(`
      <tr class="skeleton-row">
        <td><div class="skeleton-bar" style="width: 44px"></div></td>
        <td><div class="skeleton-bar" style="width: 78%"></div></td>
        <td><div class="skeleton-bar" style="width: 82%"></div></td>
        <td><div class="skeleton-bar" style="width: 65%"></div></td>
        <td><div class="skeleton-bar" style="width: 55%"></div></td>
        <td><div class="skeleton-bar" style="width: 75%; margin-left: auto"></div></td>
      </tr>
    `);
  }
  el.tbody.innerHTML = rows.join('');
}

function render() {
  const processed = getProcessedRows();
  const paginated = paginateRecords(processed.rows, state.page, PAGE_SIZE);
  state.page = paginated.page;

  const isFree = state.planMode === 'free';
  el.btnPlanFree.classList.toggle('is-active', isFree);
  el.btnPlanFree.setAttribute('aria-pressed', String(isFree));
  el.btnPlanPro.classList.toggle('is-active', !isFree);
  el.btnPlanPro.setAttribute('aria-pressed', String(!isFree));
  el.proLockIcon.hidden = state.proUnlocked;
  el.btnLockPro.hidden = !state.proUnlocked;
  el.freeBanner.hidden = !isFree;

  if (el.btnToggleDedupe && el.dedupePillLabel) {
    el.btnToggleDedupe.classList.toggle('is-active', state.autoDedupe);
    el.btnToggleDedupe.setAttribute('aria-pressed', String(state.autoDedupe));
    const mergedCount = state.pipelineStats.mergedDuplicates || 0;
    el.dedupePillLabel.textContent = state.autoDedupe
      ? `Auto-Dedupe ON${mergedCount > 0 ? ` (${mergedCount})` : ''}`
      : 'Auto-Dedupe OFF';
  }

  renderWorkspacesSelect();
  renderKpis(processed);
  renderMapIntelligence(processed);

  el.btnResetFilters.hidden = !hasActiveFilters();
  el.btnExportCsv.disabled = processed.rows.length === 0;
  const presetLabel = EXPORT_PRESET_LABELS[state.exportPreset] || 'CSV';
  el.exportBtnLabel.textContent = processed.rows.length > 0
    ? `Export ${presetLabel} (${processed.rows.length})`
    : `Export ${presetLabel}`;

  if (processed.rows.length === 0) {
    el.resultsCounter.textContent = '0 leads found';
  } else if (processed.isCapped) {
    el.resultsCounter.textContent = `Free preview: ${processed.rows.length} of ${processed.totalMatched} matching leads`;
  } else {
    el.resultsCounter.textContent = `${processed.totalMatched} matching leads · Page ${paginated.page} of ${paginated.totalPages}`;
  }

  for (const th of el.table.querySelectorAll('thead th[data-sort-key]')) {
    if (th.dataset.sortKey === state.sort.key) {
      th.setAttribute('aria-sort', state.sort.direction);
    } else {
      th.removeAttribute('aria-sort');
    }
  }

  if (paginated.items.length === 0) {
    el.tbody.innerHTML = '';
    el.emptyState.hidden = false;
    el.paginationBar.hidden = true;
    return;
  }

  el.emptyState.hidden = true;
  el.paginationBar.hidden = false;

  el.tbody.innerHTML = paginated.items.map((rec) => {
    const crm = state.leadStatuses[rec.id] || {};
    const stage = crm.stage || crm.status || '';
    const stageMeta = STAGE_BADGE_META[stage];
    const mapsUrl = buildMapsUrl(rec);
    const searchUrl = buildOwnerSearchUrl(rec);
    const isSelected = state.activeLeadId === rec.id;
    const qTier = (rec.dataQuality?.tier || 'Medium').toLowerCase();
    const breakdown = rec.inferences?.leadScore?.breakdown || [];
    const confidence = rec.enrichment?.signalConfidence;
    const freshness = rec.enrichment?.freshness;

    const rowClasses = [
      stage === 'contacted' || stage === 'won' ? 'is-contacted' : '',
      isSelected ? 'is-selected' : '',
    ].filter(Boolean).join(' ');

    const breakdownItemsHtml = breakdown
      .map(
        (b) =>
          `<li><span class="sp-pts">+${b.points}</span><span><strong>${escapeHtml(b.factor)}:</strong> ${escapeHtml(b.reason)}</span></li>`
      )
      .join('');

    return `
      <tr data-lead-id="${escapeHtml(rec.id)}" class="${rowClasses}">
        <td class="score-td">
          <div class="score-cell-wrap" data-no-row-click="true">
            <button
              type="button"
              class="score-trigger"
              data-score-popover-btn="true"
              aria-label="Score ${rec.leadScore ?? 0} out of 100 (${escapeHtml(rec.scoreTier || 'N/A')}). Click or hover for breakdown."
              aria-expanded="false"
            >
              <span class="score-pill ${scoreBadgeClass(rec.scoreTier)}">${rec.leadScore ?? '—'}</span>
              <span class="score-tier-sub">${escapeHtml(rec.scoreTier || 'N/A')}</span>
            </button>
            <div class="score-popover" role="tooltip">
              <div class="score-popover-head">
                <strong>Score ${rec.leadScore ?? 0}/100 · ${escapeHtml(rec.scoreTier || 'N/A')}</strong>
                <span>Why this score</span>
              </div>
              <ul class="score-popover-list">${breakdownItemsHtml}</ul>
            </div>
          </div>
        </td>
        <th scope="row">
          <div class="venue-cell">
            <div class="venue-name-row">
              <span class="venue-name">${escapeHtml(rec.businessName)}</span>
              ${stageMeta ? `<span class="badge ${stageMeta.cls}">${stageMeta.label}</span>` : ''}
            </div>
            <div class="venue-meta">
              <span class="quality-dot quality-${qTier}" title="Data quality: ${rec.dataQuality?.score ?? 0}/100 (${rec.dataQuality?.tier || 'Medium'})"></span>
              <span>${escapeHtml(rec.venueTypeLabel)}</span>
              ${confidence ? `<span class="confidence-mini confidence-${escapeHtml(confidence.tone)}">${escapeHtml(confidence.label)}</span>` : ''}
              ${crm.contactName || rec.ownerName ? `<span>· ${escapeHtml(crm.contactName || rec.ownerName)}</span>` : ''}
              ${!crm.contactName && !rec.ownerName && rec.legalName && rec.legalName.toLowerCase() !== rec.businessName.toLowerCase()
                ? `<span>· ${escapeHtml(rec.legalName)}</span>`
                : ''}
            </div>
          </div>
        </th>
        <td>
          <div class="address-cell">
            <span class="street-text" title="${escapeHtml(rec.address)}">${escapeHtml(rec.address)}</span>
            <div class="city-row">
              <span class="badge badge-city">${escapeHtml(rec.city)}</span>
              ${rec.state ? `<span class="badge-state">${escapeHtml(rec.state)}</span>` : ''}
            </div>
          </div>
        </td>
        <td>
          <div class="license-cell">
            <div class="license-top-row">
              <span class="badge ${licenseBadgeClass(rec.licenseType)}">${escapeHtml(rec.licenseType)}</span>
              <span class="inferred-tag" title="Inferred from administrative filing code">Inf</span>
            </div>
            <div class="license-sub">
              <span class="code-chip">${escapeHtml(rec.licenseCode)}</span>
              <span class="badge badge-status-${escapeHtml(rec.status)}">${escapeHtml(rec.statusLabel)}</span>
            </div>
          </div>
        </td>
        <td>
          <div class="date-cell">
            <div class="date-top-row">
              <time class="date-main" datetime="${escapeHtml(rec.filingDate || '')}">${escapeHtml(formatDateUS(rec.filingDate))}</time>
              <span class="code-chip" title="Traceable administrative source records">${rec.sourceCount || 1} src</span>
            </div>
            <span class="date-sub">${escapeHtml(freshness?.filedLabel || rec.estimatedOpening || 'Timeline unknown')}</span>
          </div>
        </td>
        <td class="col-actions">
          <div class="actions-row" data-no-row-click="true">
            <button
              type="button"
              class="action-icon-btn ${stage === 'qualified' ? 'is-interesting-active' : ''}"
              data-row-crm="qualified"
              data-lead-id="${escapeHtml(rec.id)}"
              title="Mark as Qualified"
              aria-label="Mark ${escapeHtml(rec.businessName)} as Qualified"
              aria-pressed="${stage === 'qualified'}"
            >★</button>
            <button
              type="button"
              class="action-icon-btn ${stage === 'contacted' ? 'is-contacted-active' : ''}"
              data-row-crm="contacted"
              data-lead-id="${escapeHtml(rec.id)}"
              title="Mark as Contacted"
              aria-label="Mark ${escapeHtml(rec.businessName)} as Contacted"
              aria-pressed="${stage === 'contacted'}"
            >✓</button>
            <a
              class="action-icon-btn"
              href="${escapeHtml(mapsUrl)}"
              target="_blank"
              rel="noopener noreferrer"
              title="Open location in Google Maps"
              aria-label="Open ${escapeHtml(rec.businessName)} in Google Maps"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/>
                <circle cx="12" cy="10" r="3"/>
              </svg>
            </a>
            <a
              class="action-icon-btn"
              href="${escapeHtml(searchUrl)}"
              target="_blank"
              rel="noopener noreferrer"
              title="Search owner / website on Google"
              aria-label="Search owner or website for ${escapeHtml(rec.businessName)} on Google"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <circle cx="11" cy="11" r="8"/>
                <path d="m21 21-4.3-4.3"/>
              </svg>
            </a>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  renderPagination(paginated);
}

function renderPagination(paginated) {
  el.paginationInfo.textContent = `Showing ${paginated.startIndex + 1}–${paginated.endIndex} of ${paginated.totalItems} leads`;
  el.btnPrevPage.disabled = paginated.page <= 1;
  el.btnNextPage.disabled = paginated.page >= paginated.totalPages;

  el.paginationPages.innerHTML = '';
  const pagesToShow = buildPageNumbers(paginated.page, paginated.totalPages);
  for (const item of pagesToShow) {
    if (item === '...') {
      const span = document.createElement('span');
      span.className = 'page-ellipsis';
      span.textContent = '…';
      el.paginationPages.appendChild(span);
    } else {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `page-btn ${item === paginated.page ? 'is-current' : ''}`;
      btn.textContent = String(item);
      btn.setAttribute('aria-label', `Go to page ${item}`);
      if (item === paginated.page) btn.setAttribute('aria-current', 'page');
      btn.addEventListener('click', () => {
        state.page = item;
        render();
        el.table.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
      el.paginationPages.appendChild(btn);
    }
  }
}

function buildPageNumbers(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = [1];
  if (current > 3) pages.push('...');
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  for (let p = start; p <= end; p += 1) pages.push(p);
  if (current < total - 2) pages.push('...');
  pages.push(total);
  return pages;
}

/* ---------------- Native <dialog> Top-Layer Exit Support ---------------- */

let supportsDisplayTransition;
function canTransitionDisplay() {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) return false;
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransition;
}

function supportsTopLayerExit() {
  return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
}

async function closeDialogAnimated(dialogEl) {
  if (!dialogEl?.open) return;
  if (!supportsTopLayerExit()) {
    dialogEl.setAttribute('data-closing', '');
    const animations = dialogEl.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 350)),
      ]);
    }
    if (!dialogEl.hasAttribute('data-closing')) return;
    dialogEl.removeAttribute('data-closing');
  }
  dialogEl.close();
}

/* ---------------- Detail Drawer Rendering ---------------- */

function renderDrawerContent(rec) {
  if (!rec) return;
  const crmEntry = state.leadStatuses[rec.id] || {};
  const stage = crmEntry.stage || crmEntry.status || 'unworked';
  const stageMeta = STAGE_BADGE_META[stage];
  const enrichment = rec.enrichment || {};
  const confidence = enrichment.signalConfidence || {
    label: 'Administrative Filing',
    tone: 'early',
    description: 'Early administrative license signal.',
  };
  const freshness = enrichment.freshness || {
    filedLabel: 'Filing date N/A',
    ingestedLabel: 'Ingestion time N/A',
    freshnessTier: 'Undated',
  };
  const operational = enrichment.operationalData || {
    estimatedVenueType: rec.venueTypeLabel || 'Hospitality Venue',
    venueTypeStatus: 'Estimated',
    liquorLicenseStatus: 'Pending',
    liquorLicenseDetail: rec.licenseType || 'Unverified',
    investmentTier: 'Tier 3 · Standard',
    investmentTierStatus: 'Estimated',
  };
  const windowInfo = enrichment.commercialWindow || {
    label: 'Ideal for: POS, Beverage, Services',
    vendors: [],
    stageCategory: 'Pre-Opening',
    rationale: '',
  };
  const dm = buildDecisionMakerBlock(rec, crmEntry);

  el.drawerTitle.textContent = rec.businessName;
  el.drawerLegal.textContent = rec.legalName && rec.legalName.toLowerCase() !== rec.businessName.toLowerCase()
    ? `Legal entity: ${rec.legalName}`
    : `${rec.venueTypeLabel} · ${rec.metroName} (${rec.state || 'US'})`;

  el.drawerBadges.innerHTML = `
    <span class="score-pill ${scoreBadgeClass(rec.scoreTier)}">${rec.leadScore ?? '—'}/100 · ${escapeHtml(rec.scoreTier || 'N/A')}</span>
    <span class="badge ${licenseBadgeClass(rec.licenseType)}">${escapeHtml(rec.licenseType)}</span>
    <span class="badge badge-status-${escapeHtml(rec.status)}">${escapeHtml(rec.statusLabel)}</span>
    ${stageMeta ? `<span class="badge ${stageMeta.cls}">${stageMeta.label}</span>` : ''}
  `;

  // Actionable Lead Enrichment — Confidence Badge & Freshness
  if (el.drawerConfidenceBadge) {
    el.drawerConfidenceBadge.textContent = confidence.label;
    el.drawerConfidenceBadge.className = `confidence-badge confidence-${confidence.tone}`;
    el.drawerConfidenceBadge.title = confidence.description || '';
  }

  if (el.drawerFreshnessStrip) {
    el.drawerFreshnessStrip.innerHTML = `
      <span class="freshness-chip">⏱ ${escapeHtml(freshness.filedLabel)}</span>
      <span class="freshness-chip">↻ ${escapeHtml(freshness.ingestedLabel)}</span>
      <span class="freshness-chip freshness-tier">${escapeHtml(freshness.freshnessTier)}</span>
    `;
  }

  if (el.drawerCommercialWindow) {
    el.drawerCommercialWindow.innerHTML = `
      <div class="cw-top">
        <span class="cw-kicker">Commercial Timing Window</span>
        <span class="code-chip">${escapeHtml(windowInfo.stageCategory)}</span>
      </div>
      <div class="cw-headline">${escapeHtml(windowInfo.label)}</div>
      <p class="cw-rationale">${escapeHtml(windowInfo.rationale || confidence.description || '')}</p>
      ${windowInfo.vendors?.length
        ? `<div class="cw-vendors">${windowInfo.vendors.map((v) => `<span class="cw-vendor-pill">${escapeHtml(v)}</span>`).join('')}</div>`
        : ''}
    `;
  }

  if (el.drawerOperationalGrid) {
    const liqCls =
      operational.liquorLicenseStatus === 'Yes'
        ? 'enrich-verified'
        : operational.liquorLicenseStatus === 'Pending'
          ? 'enrich-estimated'
          : 'enrich-pending';
    el.drawerOperationalGrid.innerHTML = `
      <div class="op-item">
        <span class="op-label">Estimated Venue Type</span>
        <strong class="op-val">${escapeHtml(operational.estimatedVenueType)}</strong>
        <span class="enrich-badge ${enrichBadgeClass(operational.venueTypeStatus)}">${escapeHtml(operational.venueTypeStatus)}</span>
      </div>
      <div class="op-item">
        <span class="op-label">Liquor License</span>
        <strong class="op-val">${escapeHtml(operational.liquorLicenseStatus)}</strong>
        <span class="enrich-badge ${liqCls}" title="${escapeHtml(operational.liquorLicenseDetail || '')}">${escapeHtml(operational.liquorLicenseStatus === 'Yes' ? 'Active' : operational.liquorLicenseStatus === 'Pending' ? 'Pending' : 'Not Filed')}</span>
      </div>
      <div class="op-item">
        <span class="op-label">Est. Investment Tier</span>
        <strong class="op-val">${escapeHtml(operational.investmentTier)}</strong>
        <span class="enrich-badge ${enrichBadgeClass(operational.investmentTierStatus)}">${escapeHtml(operational.investmentTierStatus)}</span>
      </div>
    `;
  }

  if (el.drawerDmOverallBadge) {
    el.drawerDmOverallBadge.textContent = dm.overallStatus;
    el.drawerDmOverallBadge.className = `enrich-badge ${enrichBadgeClass(dm.overallStatus)}`;
  }

  if (el.drawerDmSummary) {
    el.drawerDmSummary.innerHTML = `
      <div class="dm-row">
        <span class="dm-key">Owner / LLC</span>
        <span class="dm-val">${escapeHtml(dm.name || dm.entityName)}</span>
        <span class="enrich-badge ${enrichBadgeClass(dm.nameStatus)}">${escapeHtml(dm.nameStatus)}</span>
      </div>
      <div class="dm-row">
        <span class="dm-key">Role</span>
        <span class="dm-val">${escapeHtml(dm.role)}</span>
        <span class="enrich-badge ${enrichBadgeClass(dm.roleStatus)}">${escapeHtml(dm.roleStatus)}</span>
      </div>
      <div class="dm-row">
        <span class="dm-key">Phone</span>
        <span class="dm-val">${dm.phone ? `<a href="tel:${escapeHtml(dm.phone)}">${escapeHtml(dm.phone)}</a>` : 'Not in public filing'}</span>
        <span class="enrich-badge ${enrichBadgeClass(dm.phoneStatus)}">${escapeHtml(dm.phoneStatus)}</span>
      </div>
      <div class="dm-row">
        <span class="dm-key">Email</span>
        <span class="dm-val">${dm.email ? `<a href="mailto:${escapeHtml(dm.email)}">${escapeHtml(dm.email)}</a>` : 'Not in public filing'}</span>
        <span class="enrich-badge ${enrichBadgeClass(dm.emailStatus)}">${escapeHtml(dm.emailStatus)}</span>
      </div>
    `;
  }

  if (el.drawerLinkLinkedin) el.drawerLinkLinkedin.href = dm.linkedinUrl;
  if (el.drawerDmLinkMaps) el.drawerDmLinkMaps.href = dm.mapsUrl;
  if (el.drawerContactName) el.drawerContactName.value = crmEntry.contactName || rec.ownerName || '';
  if (el.drawerContactRole) el.drawerContactRole.value = crmEntry.contactRole || '';
  if (el.drawerContactPhone) el.drawerContactPhone.value = crmEntry.contactPhone || '';
  if (el.drawerContactEmail) el.drawerContactEmail.value = crmEntry.contactEmail || '';

  el.drawerStageSelect.value = stage || 'unworked';
  el.drawerAssigneeInput.value = crmEntry.assignee || '';
  el.drawerFollowUpInput.value = crmEntry.followUpDate || '';
  el.drawerNoteInput.value = crmEntry.note || '';

  el.drawerBtnInteresting.classList.toggle('is-active-qualified', stage === 'qualified');
  el.drawerBtnInteresting.setAttribute('aria-pressed', String(stage === 'qualified'));
  el.drawerBtnContacted.classList.toggle('is-active-contacted', stage === 'contacted');
  el.drawerBtnContacted.setAttribute('aria-pressed', String(stage === 'contacted'));

  const log = Array.isArray(crmEntry.activityLog) ? crmEntry.activityLog : [];
  if (log.length > 0) {
    el.drawerActivityWrap.hidden = false;
    el.drawerActivityLog.innerHTML = log
      .slice(0, 8)
      .map((item) => `<li><span>${escapeHtml(item.detail)}</span><span class="activity-time">${escapeHtml(formatSyncTimeUS(item.timestamp))}</span></li>`)
      .join('');
  } else {
    el.drawerActivityWrap.hidden = true;
    el.drawerActivityLog.innerHTML = '';
  }

  el.drawerLinkMaps.href = buildMapsUrl(rec);
  el.drawerLinkGoogle.href = buildOwnerSearchUrl(rec);
  if (rec.pageUrl) {
    el.drawerLinkPourwire.href = rec.pageUrl;
    el.drawerLinkPourwire.textContent = rec.metro === 'philadelphia' ? 'OpenDataPhilly L&I ↗' : 'PourWire Record ↗';
    el.drawerLinkPourwire.hidden = false;
  } else {
    el.drawerLinkPourwire.hidden = true;
  }

  // Opening Intelligence & Score Breakdown (0–100 Commercial Scale)
  const scoreObj = rec.inferences?.leadScore || { score: rec.leadScore || 0, tier: rec.scoreTier || 'Low Priority', breakdown: [] };
  const barCls =
    scoreObj.tier === 'High-Priority'
      ? 'is-hot'
      : scoreObj.tier === 'Potential'
        ? 'is-warm'
        : scoreObj.tier === 'Qualify'
          ? 'is-qualify'
          : '';
  el.drawerScoreCard.innerHTML = `
    <div class="score-header-row">
      <strong>Commercial Priority: ${scoreObj.score}/100 (${escapeHtml(scoreObj.tier)})</strong>
      <span class="code-chip">${escapeHtml(confidence.label)}</span>
    </div>
    <div class="score-bar-track"><div class="score-bar-fill ${barCls}" style="width:${scoreObj.score}%"></div></div>
    <ul class="score-breakdown">
      ${(scoreObj.breakdown || []).map((b) => `<li><span><strong>${escapeHtml(b.factor)}:</strong> ${escapeHtml(b.reason)}</span><span class="score-pts">+${b.points}</span></li>`).join('')}
    </ul>
  `;

  const insights = rec.inferences?.commercialInsights || [];
  el.drawerInsightsList.innerHTML = insights
    .map((ins) => `
      <li>
        ${ins.isInferred ? '<span class="inferred-tag">Inferred</span> ' : '<span class="code-chip">Observed</span> '}
        ${escapeHtml(ins.text)}
        <span class="insight-evidence">Evidence: ${escapeHtml((ins.evidence || []).join(' · '))}</span>
      </li>
    `)
    .join('');

  const facts = [
    ['Address', rec.address],
    ['City & State', `${rec.city}${rec.state ? `, ${rec.state}` : ''}${rec.zip ? ` ${rec.zip}` : ''}`],
    ['Metro Area', rec.metroName],
    ...(rec.geo
      ? [
          ['Geo Precision', rec.geo.precisionLabel],
          ['Coordinates', `${rec.geo.lat.toFixed(5)}, ${rec.geo.lng.toFixed(5)}`],
        ]
      : []),
    ['Filing Date', `${formatDateUS(rec.filingDate)} (${freshness.filedLabel})`],
    ['Est. Window (Inferred)', rec.estimatedOpening || 'Unknown'],
    ...(rec.ownerName ? [['Owner / Contact', rec.ownerName]] : []),
    ['Deduplication Key', rec.deduplication?.entityKey || rec.entityKey || '—'],
    ['Data Quality', `${rec.dataQuality?.score ?? 0}/100 (${rec.dataQuality?.tier || 'Medium'})`],
    ['Last Verified', formatSyncTimeUS(rec.lastVerifiedAt)],
  ];

  el.drawerFacts.innerHTML = facts
    .map(([label, val]) => `<div class="fact-item"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(val)}</dd></div>`)
    .join('');

  // Traceable Administrative Source Records
  const linked = Array.isArray(rec.sourceRecords) ? rec.sourceRecords : [];
  el.drawerSourceCount.textContent = `${linked.length} record${linked.length === 1 ? '' : 's'}`;
  el.drawerSourceRecords.innerHTML = linked.map((sr) => `
    <article class="source-record-card">
      <div class="source-record-head">
        <span>${escapeHtml(sr.sourceName)}</span>
        <span class="code-chip">Quality ${sr.quality?.score ?? 0}/100</span>
      </div>
      <div class="source-record-meta">
        <span>sourceId: ${escapeHtml(sr.sourceId)}</span>
        <span>recordId: ${escapeHtml(sr.sourceRecordId)}</span>
        <span>filing: ${escapeHtml(sr.filingCode || sr.filingType || 'N/A')}</span>
        <span>collected: ${escapeHtml(formatSyncTimeUS(sr.collectedAt))}</span>
      </div>
      ${sr.quality?.flags?.length
        ? `<div class="quality-flags">${sr.quality.flags.map((f) => `<span class="code-chip" title="${escapeHtml(describeQualityFlag(f))}">${escapeHtml(f)}</span>`).join('')}</div>`
        : '<span class="insight-evidence">All core completeness checks passed.</span>'}
    </article>
  `).join('');

  renderDrawerTemplate(rec);
  el.drawerRawJson.textContent = JSON.stringify(
    {
      lead_id: rec.id,
      deduplication: rec.deduplication || { entityKey: rec.entityKey },
      score: { value: rec.leadScore, tier: rec.scoreTier, breakdown: scoreObj.breakdown },
      enrichment: { ...enrichment, decisionMaker: dm },
      source_ids: rec.sourceIds,
      geo: rec.geo,
      collected_at: rec.collectedAt,
      last_verified_at: rec.lastVerifiedAt,
      data_quality: rec.dataQuality,
      original_records: linked.map((sr) => sr.originalRecord),
    },
    null,
    2
  );
}

function renderDrawerTemplate(rec) {
  const templates = buildOutreachTemplates(rec);
  const pack = templates[state.templateTone] || templates.standard;

  document.querySelectorAll('[data-tpl-tone]').forEach((btn) => {
    const active = btn.dataset.tplTone === state.templateTone;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  document.querySelectorAll('[data-tpl-type]').forEach((btn) => {
    const active = btn.dataset.tplType === state.templateType;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  if (state.templateType === 'email') {
    el.templateSubjectWrap.hidden = false;
    el.templateSubjectText.textContent = pack.emailSubject;
    el.templateBodyText.value = pack.emailBody;
    el.btnMailtoTemplate.hidden = false;
    el.btnMailtoTemplate.href = `mailto:?subject=${encodeURIComponent(pack.emailSubject)}&body=${encodeURIComponent(pack.emailBody)}`;
  } else {
    el.templateSubjectWrap.hidden = true;
    el.templateBodyText.value = pack.callScript;
    el.btnMailtoTemplate.hidden = true;
  }
}

function openDrawer(leadId) {
  const rec = state.allRecords.find((r) => r.id === leadId);
  if (!rec) return;
  state.activeLeadId = leadId;
  renderDrawerContent(rec);
  render();
  if (!el.drawer.open) {
    el.drawer.removeAttribute('data-closing');
    el.drawer.showModal();
  }
}

/* ---------------- Data Loading & Event Wiring ---------------- */

async function loadData(forceRefresh = false) {
  el.sourceBadge.className = 'source-pill';
  el.sourceText.textContent = 'Refreshing US feeds...';
  el.btnRefresh.disabled = true;
  renderSkeleton();

  try {
    const result = await fetchAllOpenings({ forceRefresh });
    state.allRecords = result.records;
    state.pipelineStats = result.stats || {
      totalSourceRecords: result.records.length,
      resolvedLeads: result.records.length,
      mergedDuplicates: 0,
    };
    state.fetchedAt = result.fetchedAt;
    state.sourceMode = result.mode;
    state.metrosLoaded = result.metrosLoaded;

    if (result.mode === 'live') {
      const hasPhilly = result.records.some((r) => r.metro === 'Philadelphia');
      el.sourceBadge.className = 'source-pill is-live';
      el.sourceText.textContent = hasPhilly
        ? `Live US (${result.metrosLoaded} metros · +Philly)`
        : `Live US (${result.metrosLoaded} metros)`;
    } else {
      el.sourceBadge.className = 'source-pill is-snapshot';
      el.sourceText.textContent = `Offline snapshot (${result.metrosLoaded} metros)`;
    }

    populateFacetSelects();
    render();
    if (forceRefresh) {
      showToast(`Feeds refreshed: ${result.records.length} resolved leads`);
    }
  } catch (err) {
    console.error(err);
    el.sourceBadge.className = 'source-pill is-snapshot';
    el.sourceText.textContent = 'Load error';
    showToast('Error loading live feeds.');
  } finally {
    el.btnRefresh.disabled = false;
  }
}

function resetAllFilters() {
  state.filters = {
    query: '',
    metro: 'all',
    licenseType: 'all',
    status: 'all',
    scoreTier: 'all',
    crmTag: 'all',
    bounds: null,
  };
  state.activeTerritoryId = null;
  state.activeTerritoryName = null;
  state.page = 1;
  el.filterSearch.value = '';
  el.filterMetro.value = 'all';
  el.filterLicense.value = 'all';
  el.filterScore.value = 'all';
  el.filterCrm.value = 'all';
  document.querySelectorAll('[data-status-filter]').forEach((btn) => {
    const active = btn.dataset.statusFilter === 'all';
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  if (mapController.isReady()) {
    mapController.flyToMetro('all');
  }
  render();
}

function wireEvents() {
  // Theme toggle + cross-tab & OS sync
  applyColorScheme(document.querySelector('meta[name="color-scheme"]')?.content || 'light dark');
  el.btnThemeToggle.addEventListener('click', toggleColorScheme);
  window.addEventListener('storage', (e) => {
    if (e.key === 'color-scheme') applyColorScheme(e.newValue || 'light dark');
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    mapController.syncTheme(getEffectiveColorScheme());
  });

  // Multi-Tenant Workspace switching & management
  el.workspaceSelect.addEventListener('change', (e) => {
    state.tenantId = setActiveTenantId(e.target.value);
    state.leadStatuses = loadLeadStatuses(undefined, state.tenantId);
    state.savedTerritories = loadSavedTerritories(undefined, state.tenantId);
    state.activeTerritoryId = null;
    state.activeTerritoryName = null;
    state.filters.bounds = null;
    state.page = 1;
    render();
    showToast(`Switched workspace to ${el.workspaceSelect.selectedOptions[0]?.textContent || state.tenantId}`);
  });

  el.btnManageWorkspace.addEventListener('click', () => {
    el.workspaceNameInput.value = '';
    if (!el.workspaceDialog.open) el.workspaceDialog.showModal();
    el.workspaceNameInput.focus();
  });
  el.btnCloseWorkspace.addEventListener('click', () => closeDialogAnimated(el.workspaceDialog));

  el.workspaceCreateForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const created = createWorkspace(el.workspaceNameInput.value);
    if (!created) return;
    state.tenantId = created.id;
    state.leadStatuses = loadLeadStatuses(undefined, state.tenantId);
    state.savedTerritories = loadSavedTerritories(undefined, state.tenantId);
    state.activeTerritoryId = null;
    state.activeTerritoryName = null;
    state.filters.bounds = null;
    state.page = 1;
    closeDialogAnimated(el.workspaceDialog);
    render();
    showToast(`Created workspace "${created.name}"`);
  });

  el.btnExportWorkspace.addEventListener('click', () => {
    const json = exportWorkspaceJson(undefined, state.tenantId);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `newopening-workspace-${state.tenantId}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Workspace JSON backup exported');
  });

  el.inputImportWorkspace.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const imported = importWorkspaceJson(text);
      state.tenantId = imported.id;
      state.leadStatuses = loadLeadStatuses(undefined, state.tenantId);
      state.savedTerritories = loadSavedTerritories(undefined, state.tenantId);
      closeDialogAnimated(el.workspaceDialog);
      render();
      showToast(`Imported workspace "${imported.name}"`);
    } catch {
      showToast('Invalid workspace JSON file');
    } finally {
      e.target.value = '';
    }
  });

  // View Mode Switcher (Table | Split | Map)
  document.querySelectorAll('[data-view-mode]').forEach((btn) => {
    btn.addEventListener('click', () => setViewMode(btn.dataset.viewMode));
  });

  // Map Intelligence Controls
  el.mapMetroJumps.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-map-metro]');
    if (!btn) return;
    const slug = btn.dataset.mapMetro;
    state.filters.metro = slug;
    state.filters.bounds = null;
    state.activeTerritoryId = null;
    state.activeTerritoryName = null;
    el.filterMetro.value = slug;
    state.page = 1;
    render();
    mapController.flyToMetro(slug);
  });

  el.btnMapClusters.addEventListener('click', () => {
    state.mapClusters = !state.mapClusters;
    render();
  });

  el.btnMapHeat.addEventListener('click', () => {
    state.mapHeat = !state.mapHeat;
    render();
    showToast(state.mapHeat ? 'Neighborhood heat overlay enabled' : 'Neighborhood heat overlay hidden');
  });

  el.btnFilterMapArea.addEventListener('click', () => {
    const bounds = mapController.getCurrentBounds();
    if (!bounds) {
      showToast('Map view must be initialized first');
      return;
    }
    state.filters.bounds = bounds;
    state.activeTerritoryId = null;
    state.activeTerritoryName = null;
    state.page = 1;
    render();
    const processed = getProcessedRows();
    showToast(`Filtered to map area (${processed.rows.length} leads)`);
  });

  el.btnClearTerritory.addEventListener('click', () => clearTerritoryFilter());
  el.btnClearTerritoryChip.addEventListener('click', () => clearTerritoryFilter());

  el.btnSaveTerritory.addEventListener('click', () => {
    const bounds = state.filters.bounds || mapController.getCurrentBounds();
    if (!bounds) {
      showToast('Switch to Split or Map view to capture a territory area');
      return;
    }
    state.pendingTerritoryBounds = bounds;
    el.territoryNameInput.value = state.activeTerritoryName || '';
    el.territoryBoundsPreview.textContent = formatBoundsSummary(bounds);
    el.territoryMinScore.value =
      state.filters.scoreTier === 'High-Priority'
        ? '80'
        : state.filters.scoreTier === 'Potential'
          ? '60'
          : state.filters.scoreTier === 'Qualify'
            ? '40'
            : '0';
    el.territoryLicenseSelect.value = state.filters.licenseType || 'all';
    if (!el.territoryDialog.open) {
      el.territoryDialog.removeAttribute('data-closing');
      el.territoryDialog.showModal();
    }
    el.territoryNameInput.focus();
  });

  el.btnCloseTerritory.addEventListener('click', () => closeDialogAnimated(el.territoryDialog));
  el.btnCancelTerritory.addEventListener('click', () => closeDialogAnimated(el.territoryDialog));

  // Lead Standards & SLA Modal
  if (el.btnOpenSla && el.slaDialog) {
    el.btnOpenSla.addEventListener('click', () => {
      if (!el.slaDialog.open) {
        el.slaDialog.removeAttribute('data-closing');
        el.slaDialog.showModal();
      }
    });
  }
  if (el.btnCloseSla && el.slaDialog) {
    el.btnCloseSla.addEventListener('click', () => closeDialogAnimated(el.slaDialog));
  }
  if (el.btnDismissSla && el.slaDialog) {
    el.btnDismissSla.addEventListener('click', () => closeDialogAnimated(el.slaDialog));
  }

  el.territoryForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = el.territoryNameInput.value.trim();
    const bounds = state.pendingTerritoryBounds || mapController.getCurrentBounds();
    if (!name || !bounds) return;

    const updated = saveTerritoryAlert(
      {
        name,
        bounds,
        minScore: Number(el.territoryMinScore.value) || 0,
        licenseType: el.territoryLicenseSelect.value || 'all',
      },
      undefined,
      state.tenantId
    );
    state.savedTerritories = updated;
    const created = updated[0];
    if (created) {
      state.filters.bounds = created.bounds;
      state.activeTerritoryId = created.id;
      state.activeTerritoryName = created.name;
    }
    closeDialogAnimated(el.territoryDialog);
    render();
    showToast(`Saved territory alert "${name}"`);
  });

  el.territoryAlertsList.addEventListener('click', (e) => {
    const applyBtn = e.target.closest('[data-apply-territory]');
    if (applyBtn) {
      const id = applyBtn.dataset.applyTerritory;
      const target = state.savedTerritories.find((t) => t.id === id);
      if (!target) return;
      state.filters.metro = 'all';
      el.filterMetro.value = 'all';
      state.filters.bounds = target.bounds;
      state.activeTerritoryId = target.id;
      state.activeTerritoryName = target.name;
      if (target.licenseType && target.licenseType !== 'all') {
        state.filters.licenseType = target.licenseType;
        el.filterLicense.value = target.licenseType;
      }
      if (target.minScore >= 80) {
        state.filters.scoreTier = 'High-Priority';
        el.filterScore.value = 'High-Priority';
      } else if (target.minScore >= 60) {
        state.filters.scoreTier = 'Potential';
        el.filterScore.value = 'Potential';
      }
      state.page = 1;
      render();
      mapController.fitToBounds(target.bounds);
      showToast(`Applied territory "${target.name}"`);
      return;
    }

    const delBtn = e.target.closest('[data-delete-territory]');
    if (delBtn) {
      const id = delBtn.dataset.deleteTerritory;
      state.savedTerritories = deleteTerritoryAlert(id, undefined, state.tenantId);
      if (state.activeTerritoryId === id) {
        clearTerritoryFilter(true);
      } else {
        render();
      }
      showToast('Territory alert removed');
    }
  });

  el.mapHotspotsList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-hotspot-lat]');
    if (!btn) return;
    const lat = Number(btn.dataset.hotspotLat);
    const lng = Number(btn.dataset.hotspotLng);
    mapController.flyToPoint(lat, lng, 13);
  });

  // Filters
  el.filterSearch.addEventListener('input', (e) => { state.filters.query = e.target.value; state.page = 1; render(); });
  el.filterMetro.addEventListener('change', (e) => {
    state.filters.metro = e.target.value;
    state.filters.bounds = null;
    state.activeTerritoryId = null;
    state.activeTerritoryName = null;
    state.page = 1;
    render();
    if (state.viewMode !== 'table' && mapController.isReady()) {
      mapController.flyToMetro(state.filters.metro);
    }
  });
  el.filterLicense.addEventListener('change', (e) => { state.filters.licenseType = e.target.value; state.page = 1; render(); });
  el.filterScore.addEventListener('change', (e) => { state.filters.scoreTier = e.target.value; state.page = 1; render(); });
  el.filterCrm.addEventListener('change', (e) => { state.filters.crmTag = e.target.value; state.page = 1; render(); });

  if (el.btnToggleDedupe) {
    el.btnToggleDedupe.addEventListener('click', () => {
      state.autoDedupe = !state.autoDedupe;
      state.page = 1;
      render();
      showToast(
        state.autoDedupe
          ? 'Auto-Deduplication enabled (Normalized Address + Entity Name)'
          : 'Auto-Deduplication paused for current view/export'
      );
    });
  }

  if (el.exportPresetSelect) {
    el.exportPresetSelect.value = state.exportPreset;
    el.exportPresetSelect.addEventListener('change', (e) => {
      state.exportPreset = e.target.value || EXPORT_PRESETS.HUBSPOT;
      render();
    });
  }

  document.querySelectorAll('[data-status-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filters.status = btn.dataset.statusFilter;
      state.page = 1;
      document.querySelectorAll('[data-status-filter]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      render();
    });
  });

  el.btnResetFilters.addEventListener('click', resetAllFilters);
  el.btnEmptyReset.addEventListener('click', resetAllFilters);

  // Plan Switcher + Pro Demo Password Gate
  const openProAuthDialog = () => {
    el.proPasswordInput.value = '';
    el.proPasswordInput.type = 'password';
    el.proPasswordInput.removeAttribute('aria-invalid');
    el.proAuthError.hidden = true;
    el.btnTogglePassword.textContent = 'Show';
    el.btnTogglePassword.setAttribute('aria-pressed', 'false');
    if (!el.proAuthDialog.open) {
      el.proAuthDialog.removeAttribute('data-closing');
      el.proAuthDialog.showModal();
    }
    el.proPasswordInput.focus();
  };

  const switchPlan = (mode) => {
    if (mode === 'pro' && !state.proUnlocked) {
      openProAuthDialog();
      return;
    }
    state.planMode = mode;
    state.page = 1;
    savePlanMode(mode);
    render();
    showToast(mode === 'free' ? 'Free Preview active (15 leads)' : 'Pro Demo active (full history)');
  };

  el.btnPlanFree.addEventListener('click', () => switchPlan('free'));
  el.btnPlanPro.addEventListener('click', () => switchPlan('pro'));
  el.btnUnlockPro.addEventListener('click', () => switchPlan('pro'));
  el.btnLockPro.addEventListener('click', () => {
    state.proUnlocked = false;
    setProUnlocked(false);
    state.planMode = 'free';
    savePlanMode('free');
    state.page = 1;
    render();
    showToast('Pro Demo locked — returned to Free Preview');
  });

  el.btnTogglePassword.addEventListener('click', () => {
    const showing = el.proPasswordInput.type === 'text';
    el.proPasswordInput.type = showing ? 'password' : 'text';
    el.btnTogglePassword.textContent = showing ? 'Show' : 'Hide';
    el.btnTogglePassword.setAttribute('aria-pressed', String(!showing));
    el.proPasswordInput.focus();
  });

  el.proPasswordInput.addEventListener('input', () => {
    if (el.proPasswordInput.getAttribute('aria-invalid') === 'true') {
      el.proPasswordInput.removeAttribute('aria-invalid');
      el.proAuthError.hidden = true;
    }
  });

  el.proAuthForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = await verifyProPassword(el.proPasswordInput.value);
    if (ok) {
      state.proUnlocked = true;
      setProUnlocked(true);
      state.planMode = 'pro';
      savePlanMode('pro');
      state.page = 1;
      await closeDialogAnimated(el.proAuthDialog);
      render();
      showToast('Pro Demo unlocked — full dataset enabled');
    } else {
      el.proAuthError.hidden = false;
      el.proPasswordInput.setAttribute('aria-invalid', 'true');
      el.proPasswordInput.select();
      el.proPasswordInput.focus();
    }
  });

  el.btnCloseAuth.addEventListener('click', () => closeDialogAnimated(el.proAuthDialog));
  el.btnCancelAuth.addEventListener('click', () => closeDialogAnimated(el.proAuthDialog));
  el.proAuthDialog.addEventListener('close', () => {
    el.proPasswordInput.value = '';
    el.proAuthDialog.returnValue = '';
  });

  el.btnRefresh.addEventListener('click', () => loadData(true));

  el.btnExportCsv.addEventListener('click', () => {
    const processed = getProcessedRows();
    if (processed.rows.length === 0) return;
    const { filename, rowCount, duplicatesRemoved } = exportToCSV(
      processed.rows,
      state.leadStatuses,
      {
        preset: state.exportPreset,
        deduplicate: state.autoDedupe,
      }
    );
    const dedupeNote = duplicatesRemoved > 0 ? ` (${duplicatesRemoved} duplicates skipped)` : '';
    showToast(`Exported ${rowCount} leads to ${filename}${dedupeNote}`);
  });

  el.table.querySelectorAll('button[data-sort-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.sortBtn;
      if (state.sort.key === key) {
        state.sort.direction = state.sort.direction === 'ascending' ? 'descending' : 'ascending';
      } else {
        state.sort.key = key;
        state.sort.direction = (key === 'filingDate' || key === 'leadScore') ? 'descending' : 'ascending';
      }
      state.page = 1;
      render();
      el.sortStatus.textContent = `Sorted by ${btn.textContent.trim()}, ${state.sort.direction}`;
    });
  });

  const closeAllScorePopovers = (exceptWrap = null, markDismissed = false) => {
    document.querySelectorAll('.score-cell-wrap').forEach((wrap) => {
      if (wrap !== exceptWrap) {
        const wasOpen = wrap.classList.contains('is-open');
        wrap.classList.remove('is-open');
        const btn = wrap.querySelector('[data-score-popover-btn]');
        if (btn) btn.setAttribute('aria-expanded', 'false');
        if (markDismissed && (wasOpen || wrap.matches(':hover') || wrap.contains(document.activeElement))) {
          wrap.classList.add('is-dismissed');
          if (btn && document.activeElement === btn) btn.blur();
          wrap.addEventListener('mouseleave', () => wrap.classList.remove('is-dismissed'), { once: true });
        }
      }
    });
  };

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.score-cell-wrap')) {
      closeAllScorePopovers(null, false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAllScorePopovers(null, true);
  });

  el.tbody.addEventListener('click', (e) => {
    const scoreBtn = e.target.closest('[data-score-popover-btn]');
    if (scoreBtn) {
      e.stopPropagation();
      const wrap = scoreBtn.closest('.score-cell-wrap');
      wrap.classList.remove('is-dismissed');
      const willOpen = !wrap.classList.contains('is-open');
      closeAllScorePopovers(wrap, false);
      wrap.classList.toggle('is-open', willOpen);
      scoreBtn.setAttribute('aria-expanded', String(willOpen));
      return;
    }

    const crmBtn = e.target.closest('button[data-row-crm]');
    if (crmBtn) {
      e.stopPropagation();
      const leadId = crmBtn.dataset.leadId;
      const targetStage = crmBtn.dataset.rowCrm;
      state.leadStatuses = setLeadStatus(state.leadStatuses, leadId, targetStage, undefined, state.tenantId);
      const updated = state.leadStatuses[leadId]?.stage;
      render();
      if (state.activeLeadId === leadId && el.drawer.open) {
        renderDrawerContent(state.allRecords.find((r) => r.id === leadId));
      }
      showToast(updated ? `Lead stage: ${updated}` : 'Lead reset to unworked');
      return;
    }

    if (e.target.closest('[data-no-row-click]') || e.target.closest('a, button')) return;
    const row = e.target.closest('tr[data-lead-id]');
    if (row) openDrawer(row.dataset.leadId);
  });

  el.btnPrevPage.addEventListener('click', () => {
    if (state.page > 1) {
      state.page -= 1;
      render();
      el.table.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  });
  el.btnNextPage.addEventListener('click', () => {
    state.page += 1;
    render();
    el.table.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  // Drawer close & backdrop fallbacks
  el.btnCloseDrawer.addEventListener('click', () => closeDialogAnimated(el.drawer));
  el.drawer.addEventListener('close', () => {
    state.activeLeadId = null;
    el.drawer.returnValue = '';
    render();
  });

  for (const dialogEl of [el.drawer, el.proAuthDialog, el.workspaceDialog, el.territoryDialog, el.slaDialog].filter(Boolean)) {
    dialogEl.addEventListener('cancel', (event) => {
      if (!supportsTopLayerExit()) {
        event.preventDefault();
        closeDialogAnimated(dialogEl);
      }
    });
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const isOutside = (e) => {
        const r = dialogEl.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      dialogEl.addEventListener('pointerdown', (e) => { pressedOutside = isOutside(e); });
      dialogEl.addEventListener('pointerup', (e) => { if (pressedOutside && isOutside(e)) closeDialogAnimated(dialogEl); });
    }
  }

  // Drawer CRM & Decision Maker Enrichment Controls
  const applyDrawerPatch = (patch, toastMsg) => {
    if (!state.activeLeadId) return;
    state.leadStatuses = updateLeadCrm(state.leadStatuses, state.activeLeadId, patch, undefined, state.tenantId);
    const rec = state.allRecords.find((r) => r.id === state.activeLeadId);
    renderDrawerContent(rec);
    render();
    if (toastMsg) showToast(toastMsg);
  };

  if (el.btnSaveDm) {
    el.btnSaveDm.addEventListener('click', () => {
      applyDrawerPatch(
        {
          contactName: el.drawerContactName?.value || '',
          contactRole: el.drawerContactRole?.value || '',
          contactPhone: el.drawerContactPhone?.value || '',
          contactEmail: el.drawerContactEmail?.value || '',
        },
        'Decision maker contact saved (ready for HubSpot / Salesforce export)'
      );
    });
  }

  el.drawerStageSelect.addEventListener('change', (e) => applyDrawerPatch({ stage: e.target.value }, `Stage updated: ${e.target.value}`));
  el.drawerAssigneeInput.addEventListener('change', (e) => applyDrawerPatch({ assignee: e.target.value }, 'Assignee saved'));
  el.drawerFollowUpInput.addEventListener('change', (e) => applyDrawerPatch({ followUpDate: e.target.value }, 'Follow-up date saved'));
  el.drawerNoteInput.addEventListener('input', (e) => {
    if (!state.activeLeadId) return;
    state.leadStatuses = updateLeadCrm(state.leadStatuses, state.activeLeadId, { note: e.target.value }, undefined, state.tenantId);
  });

  [el.drawerBtnInteresting, el.drawerBtnContacted].forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!state.activeLeadId) return;
      state.leadStatuses = setLeadStatus(state.leadStatuses, state.activeLeadId, btn.dataset.crmAction, undefined, state.tenantId);
      const rec = state.allRecords.find((r) => r.id === state.activeLeadId);
      renderDrawerContent(rec);
      render();
      const updated = state.leadStatuses[state.activeLeadId]?.stage;
      showToast(updated ? `Lead stage: ${updated}` : 'Lead reset to unworked');
    });
  });

  document.querySelectorAll('[data-tpl-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.templateType = btn.dataset.tplType;
      const rec = state.allRecords.find((r) => r.id === state.activeLeadId);
      if (rec) renderDrawerTemplate(rec);
    });
  });

  document.querySelectorAll('[data-tpl-tone]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.templateTone = btn.dataset.tplTone;
      const rec = state.allRecords.find((r) => r.id === state.activeLeadId);
      if (rec) renderDrawerTemplate(rec);
    });
  });

  el.btnCopyTemplate.addEventListener('click', async () => {
    const text = state.templateType === 'email'
      ? `Subject: ${el.templateSubjectText.textContent}\n\n${el.templateBodyText.value}`
      : el.templateBodyText.value;
    try {
      await navigator.clipboard.writeText(text);
      showToast('Template copied to clipboard');
    } catch {
      el.templateBodyText.select();
      document.execCommand('copy');
      showToast('Template copied to clipboard');
    }
  });
}

wireEvents();
loadData(false);
