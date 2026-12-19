/**
 * NewOpening Radar — Main SPA Controller (English UI).
 */

import {
  buildMapsUrl,
  buildOutreachTemplates,
  buildOwnerSearchUrl,
} from './adapter.js';
import { fetchAllOpenings } from './api.js';
import { exportToCSV } from './csv.js';
import {
  extractFacetOptions,
  filterRecords,
  paginateRecords,
  sortRecords,
} from './filters.js';
import { verifyProPassword } from './auth.js';
import {
  isProUnlocked,
  loadLeadStatuses,
  loadPlanMode,
  savePlanMode,
  setLeadNote,
  setLeadStatus,
  setProUnlocked,
} from './storage.js';

const PAGE_SIZE = 25;
const FREE_LIMIT = 15;

const state = {
  allRecords: [],
  fetchedAt: null,
  sourceMode: 'loading',
  metrosLoaded: 0,
  leadStatuses: loadLeadStatuses(),
  proUnlocked: isProUnlocked(),
  planMode: loadPlanMode(), // 'free' by default until Pro Demo unlocked
  filters: {
    query: '',
    metro: 'all',
    licenseType: 'all',
    status: 'all',
    crmTag: 'all',
  },
  sort: {
    key: 'filingDate',
    direction: 'descending',
  },
  page: 1,
  activeLeadId: null,
  templateType: 'email', // 'email' | 'call'
  templateTone: 'standard', // 'standard' | 'concise'
};

// DOM References
const el = {
  sourceBadge: document.getElementById('feed-source-badge'),
  sourceText: document.getElementById('feed-source-text'),
  btnPlanFree: document.getElementById('btn-plan-free'),
  btnPlanPro: document.getElementById('btn-plan-pro'),
  proLockIcon: document.getElementById('pro-lock-icon'),
  btnLockPro: document.getElementById('btn-lock-pro'),
  btnRefresh: document.getElementById('btn-refresh'),
  freeBanner: document.getElementById('free-tier-banner'),
  btnUnlockPro: document.getElementById('btn-unlock-pro'),

  kpiTotal: document.getElementById('kpi-total-openings'),
  kpiFilteredNote: document.getElementById('kpi-filtered-note'),
  kpiStatusBreakdown: document.getElementById('kpi-status-breakdown'),
  kpiCities: document.getElementById('kpi-cities-count'),
  kpiMetrosBadge: document.getElementById('kpi-metros-badge'),
  kpiUpdated: document.getElementById('kpi-last-updated'),
  kpiLatestFiling: document.getElementById('kpi-latest-filing'),
  kpiCrmSummary: document.getElementById('kpi-crm-summary'),

  filterSearch: document.getElementById('filter-search'),
  filterMetro: document.getElementById('filter-metro'),
  filterLicense: document.getElementById('filter-license'),
  filterCrm: document.getElementById('filter-crm'),
  btnResetFilters: document.getElementById('btn-reset-filters'),
  btnEmptyReset: document.getElementById('btn-empty-reset'),
  btnExportCsv: document.getElementById('btn-export-csv'),
  exportBtnLabel: document.getElementById('export-btn-label'),
  resultsCounter: document.getElementById('results-counter'),
  sortStatus: document.getElementById('table-sort-status'),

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
  drawerBtnInteresting: document.getElementById('drawer-btn-interesting'),
  drawerBtnContacted: document.getElementById('drawer-btn-contacted'),
  drawerLinkMaps: document.getElementById('drawer-link-maps'),
  drawerLinkGoogle: document.getElementById('drawer-link-google'),
  drawerLinkPourwire: document.getElementById('drawer-link-pourwire'),
  drawerNoteInput: document.getElementById('drawer-note-input'),
  drawerFacts: document.getElementById('drawer-facts'),
  drawerRawJson: document.getElementById('drawer-raw-json'),
  templateSubjectWrap: document.getElementById('template-subject-wrap'),
  templateSubjectText: document.getElementById('template-subject-text'),
  templateBodyText: document.getElementById('template-body-text'),
  btnCopyTemplate: document.getElementById('btn-copy-template'),
  btnMailtoTemplate: document.getElementById('btn-mailto-template'),

  proAuthDialog: document.getElementById('pro-auth-dialog'),
  proAuthForm: document.getElementById('pro-auth-form'),
  proPasswordInput: document.getElementById('pro-password-input'),
  btnTogglePassword: document.getElementById('btn-toggle-password'),
  proAuthError: document.getElementById('pro-auth-error'),
  btnCloseAuth: document.getElementById('btn-close-auth'),
  btnCancelAuth: document.getElementById('btn-cancel-auth'),

  toast: document.getElementById('toast'),
};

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

/**
 * Compute currently visible dataset (respecting plan mode + filters + sort).
 */
function getProcessedRows() {
  const sortedAll = sortRecords(state.allRecords, state.sort);
  const filtered = filterRecords(sortedAll, state.filters, state.leadStatuses);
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
    state.filters.crmTag !== 'all'
  );
}

/**
 * Populate metro and license dropdowns from loaded dataset.
 */
function populateFacetSelects() {
  const { metros, licenseTypes } = extractFacetOptions(state.allRecords);

  const prevMetro = state.filters.metro;
  el.filterMetro.innerHTML = '<option value="all">All cities / metro areas</option>';
  for (const m of metros) {
    const opt = document.createElement('option');
    opt.value = m.slug;
    opt.textContent = `${m.name} (${m.state}) — ${m.count}`;
    el.filterMetro.appendChild(opt);
  }
  el.filterMetro.value = metros.some((m) => m.slug === prevMetro) ? prevMetro : 'all';

  const prevLic = state.filters.licenseType;
  el.filterLicense.innerHTML = '<option value="all">All license types</option>';
  for (const lic of licenseTypes) {
    const opt = document.createElement('option');
    opt.value = lic.value;
    opt.textContent = `${lic.label} (${lic.count})`;
    el.filterLicense.appendChild(opt);
  }
  el.filterLicense.value = licenseTypes.some((l) => l.value === prevLic) ? prevLic : 'all';
}

/**
 * Render Top Bar KPI cards.
 */
function renderKpis(processed) {
  const total = state.allRecords.length;
  const facets = extractFacetOptions(state.allRecords);

  let countNew = 0;
  let countApproved = 0;
  let latestTs = 0;
  let latestIso = null;

  for (const rec of state.allRecords) {
    if (rec.status === 'new') countNew += 1;
    if (rec.status === 'approved') countApproved += 1;
    if (rec.filingTimestamp > latestTs) {
      latestTs = rec.filingTimestamp;
      latestIso = rec.filingDate;
    }
  }

  let contactedCount = 0;
  let interestingCount = 0;
  for (const entry of Object.values(state.leadStatuses)) {
    if (entry?.status === 'contacted') contactedCount += 1;
    if (entry?.status === 'interested') interestingCount += 1;
  }

  el.kpiTotal.textContent = String(total);
  el.kpiFilteredNote.textContent = hasActiveFilters()
    ? `${processed.totalMatched} filtered`
    : `${countNew} new`;
  el.kpiStatusBreakdown.textContent = `${countNew} new filings · ${countApproved} approved`;

  el.kpiCities.textContent = String(facets.uniqueCitiesCount);
  el.kpiMetrosBadge.textContent = `${state.metrosLoaded || facets.metros.length} US metros`;

  el.kpiUpdated.textContent = formatSyncTimeUS(state.fetchedAt);
  el.kpiLatestFiling.textContent = latestIso ? `Latest filing: ${formatDateUS(latestIso)}` : 'Live Feeds';
  el.kpiCrmSummary.textContent = `${contactedCount} Contacted · ${interestingCount} Interested saved locally`;
}

/**
 * Render loading skeleton while fetching.
 */
function renderSkeleton() {
  const rows = [];
  for (let i = 0; i < 8; i += 1) {
    rows.push(`
      <tr class="skeleton-row">
        <td><div class="skeleton-bar" style="width: 75%"></div></td>
        <td><div class="skeleton-bar" style="width: 85%"></div></td>
        <td><div class="skeleton-bar" style="width: 60%"></div></td>
        <td><div class="skeleton-bar" style="width: 55%"></div></td>
        <td><div class="skeleton-bar" style="width: 70%; margin-left: auto"></div></td>
      </tr>
    `);
  }
  el.tbody.innerHTML = rows.join('');
}

/**
 * Render table rows, pagination, plan controls, and KPIs.
 */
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

  renderKpis(processed);

  el.btnResetFilters.hidden = !hasActiveFilters();
  el.btnExportCsv.disabled = processed.rows.length === 0;
  el.exportBtnLabel.textContent = processed.rows.length > 0
    ? `Export Leads to CSV (${processed.rows.length})`
    : 'Export Leads to CSV';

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

  const html = paginated.items.map((rec) => {
    const crmStatus = state.leadStatuses[rec.id]?.status || '';
    const mapsUrl = buildMapsUrl(rec);
    const searchUrl = buildOwnerSearchUrl(rec);
    const isSelected = state.activeLeadId === rec.id;

    const crmBadgeHtml = crmStatus === 'contacted'
      ? '<span class="badge badge-crm-contattato">✓ Contacted</span>'
      : crmStatus === 'interested'
        ? '<span class="badge badge-crm-interessante">★ Interested</span>'
        : '';

    const rowClasses = [
      crmStatus === 'contacted' ? 'is-contacted' : '',
      isSelected ? 'is-selected' : '',
    ].filter(Boolean).join(' ');

    return `
      <tr data-lead-id="${escapeHtml(rec.id)}" class="${rowClasses}">
        <th scope="row">
          <div class="venue-cell">
            <div class="venue-name-row">
              <span class="venue-name">${escapeHtml(rec.businessName)}</span>
              ${crmBadgeHtml}
            </div>
            <div class="venue-meta">
              <span>${escapeHtml(rec.venueTypeLabel)}</span>
              ${rec.legalName && rec.legalName.toLowerCase() !== rec.businessName.toLowerCase()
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
            <span class="badge ${licenseBadgeClass(rec.licenseType)}">${escapeHtml(rec.licenseType)}</span>
            <div class="license-sub">
              <span class="code-chip">${escapeHtml(rec.licenseCode)}</span>
              <span class="badge badge-status-${escapeHtml(rec.status)}">${escapeHtml(rec.statusLabel)}</span>
            </div>
          </div>
        </td>
        <td>
          <div class="date-cell">
            <time class="date-main" datetime="${escapeHtml(rec.filingDate || '')}">${escapeHtml(formatDateUS(rec.filingDate))}</time>
            <span class="date-sub">${rec.estimatedOpening ? `Est. opening: ${escapeHtml(rec.estimatedOpening)}` : 'Opening date TBD'}</span>
          </div>
        </td>
        <td class="col-actions">
          <div class="actions-row" data-no-row-click="true">
            <button
              type="button"
              class="action-icon-btn ${crmStatus === 'interested' ? 'is-interesting-active' : ''}"
              data-row-crm="interested"
              data-lead-id="${escapeHtml(rec.id)}"
              title="Mark as Interested"
              aria-label="Mark ${escapeHtml(rec.businessName)} as Interested"
              aria-pressed="${crmStatus === 'interested'}"
            >★</button>
            <button
              type="button"
              class="action-icon-btn ${crmStatus === 'contacted' ? 'is-contacted-active' : ''}"
              data-row-crm="contacted"
              data-lead-id="${escapeHtml(rec.id)}"
              title="Mark as Contacted"
              aria-label="Mark ${escapeHtml(rec.businessName)} as Contacted"
              aria-pressed="${crmStatus === 'contacted'}"
            >✓</button>
            <a
              class="action-icon-btn"
              href="${escapeHtml(mapsUrl)}"
              target="_blank"
              rel="noopener noreferrer"
              title="Open location in Google Maps"
              aria-label="Open ${escapeHtml(rec.businessName)} in Google Maps"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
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
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <circle cx="11" cy="11" r="8"/>
                <path d="m21 21-4.3-4.3"/>
              </svg>
            </a>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  el.tbody.innerHTML = html;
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
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages = [1];
  if (current > 3) pages.push('...');
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  for (let p = start; p <= end; p += 1) pages.push(p);
  if (current < total - 2) pages.push('...');
  pages.push(total);
  return pages;
}

/* ---------------- Detail Drawer (Native <dialog> + Top-Layer Fallbacks) ---------------- */

let supportsDisplayTransition;
function canTransitionDisplay() {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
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

async function closeDrawerAnimated() {
  if (!el.drawer.open) return;
  if (!supportsTopLayerExit()) {
    el.drawer.setAttribute('data-closing', '');
    const animations = el.drawer.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 400)),
      ]);
    }
    if (!el.drawer.hasAttribute('data-closing')) return;
    el.drawer.removeAttribute('data-closing');
  }
  el.drawer.close();
}

function renderDrawerContent(rec) {
  if (!rec) return;
  const crmEntry = state.leadStatuses[rec.id] || {};
  const crmStatus = crmEntry.status || '';

  el.drawerTitle.textContent = rec.businessName;
  el.drawerLegal.textContent = rec.legalName && rec.legalName.toLowerCase() !== rec.businessName.toLowerCase()
    ? `Legal entity: ${rec.legalName}`
    : `${rec.venueTypeLabel} · ${rec.metroName} (${rec.state || 'US'})`;

  el.drawerBadges.innerHTML = `
    <span class="badge ${licenseBadgeClass(rec.licenseType)}">${escapeHtml(rec.licenseType)} · ${escapeHtml(rec.licenseCode)}</span>
    <span class="badge badge-status-${escapeHtml(rec.status)}">${escapeHtml(rec.statusLabel)}</span>
    ${crmStatus === 'contacted' ? '<span class="badge badge-crm-contattato">✓ Contacted</span>' : ''}
    ${crmStatus === 'interested' ? '<span class="badge badge-crm-interessante">★ Interested</span>' : ''}
  `;

  el.drawerBtnInteresting.classList.toggle('is-active-interessante', crmStatus === 'interested');
  el.drawerBtnInteresting.setAttribute('aria-pressed', String(crmStatus === 'interested'));
  el.drawerBtnContacted.classList.toggle('is-active-contattato', crmStatus === 'contacted');
  el.drawerBtnContacted.setAttribute('aria-pressed', String(crmStatus === 'contacted'));

  el.drawerLinkMaps.href = buildMapsUrl(rec);
  el.drawerLinkGoogle.href = buildOwnerSearchUrl(rec);
  if (rec.pageUrl) {
    el.drawerLinkPourwire.href = rec.pageUrl;
    el.drawerLinkPourwire.textContent = rec.metro === 'philadelphia' ? 'OpenDataPhilly L&I ↗' : 'PourWire Record ↗';
    el.drawerLinkPourwire.hidden = false;
  } else {
    el.drawerLinkPourwire.hidden = true;
  }

  el.drawerNoteInput.value = crmEntry.note || '';

  const facts = [
    ['Address', rec.address],
    ['City & State', `${rec.city}${rec.state ? `, ${rec.state}` : ''}${rec.zip ? ` ${rec.zip}` : ''}`],
    ['Metro Area', rec.metroName],
    ['Filing Date', formatDateUS(rec.filingDate)],
    ['Estimated Opening', rec.estimatedOpening || 'Not estimated'],
    ...(rec.ownerName ? [['Owner / Contact', rec.ownerName]] : []),
    ['Signal Confidence', rec.confidence != null ? `${Math.round(rec.confidence * 100)}%` : 'N/A'],
    ['License Detail', rec.licenseDetail || rec.licenseCode],
    ['Data Source', rec.source || 'PourWire (pourwire.com)'],
  ];

  el.drawerFacts.innerHTML = facts
    .map(([label, val]) => `<div class="fact-item"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(val)}</dd></div>`)
    .join('');

  renderDrawerTemplate(rec);
  el.drawerRawJson.textContent = JSON.stringify(
    {
      normalized_id: rec.id,
      metro: rec.metro,
      state: rec.state,
      source: rec.source,
      ...rec.raw,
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
    state.fetchedAt = result.fetchedAt;
    state.sourceMode = result.mode;
    state.metrosLoaded = result.metrosLoaded;

    if (result.mode === 'live') {
      el.sourceBadge.className = 'source-pill is-live';
      el.sourceText.textContent = `Live US (${result.metrosLoaded} metros · +Philly)`;
    } else {
      el.sourceBadge.className = 'source-pill is-snapshot';
      el.sourceText.textContent = `Offline snapshot (${result.metrosLoaded} metros)`;
    }

    populateFacetSelects();
    render();
    if (forceRefresh) {
      showToast(`Feeds refreshed: ${result.records.length} leads loaded`);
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
    crmTag: 'all',
  };
  state.page = 1;
  el.filterSearch.value = '';
  el.filterMetro.value = 'all';
  el.filterLicense.value = 'all';
  el.filterCrm.value = 'all';
  document.querySelectorAll('[data-status-filter]').forEach((btn) => {
    const active = btn.dataset.statusFilter === 'all';
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  render();
}

function wireEvents() {
  el.filterSearch.addEventListener('input', (e) => {
    state.filters.query = e.target.value;
    state.page = 1;
    render();
  });

  el.filterMetro.addEventListener('change', (e) => {
    state.filters.metro = e.target.value;
    state.page = 1;
    render();
  });

  el.filterLicense.addEventListener('change', (e) => {
    state.filters.licenseType = e.target.value;
    state.page = 1;
    render();
  });

  el.filterCrm.addEventListener('change', (e) => {
    state.filters.crmTag = e.target.value;
    state.page = 1;
    render();
  });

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

  function openProAuthDialog() {
    el.proPasswordInput.value = '';
    el.proPasswordInput.type = 'password';
    el.proPasswordInput.removeAttribute('aria-invalid');
    el.proAuthError.hidden = true;
    el.btnTogglePassword.textContent = 'Show';
    el.btnTogglePassword.setAttribute('aria-pressed', 'false');
    el.btnTogglePassword.setAttribute('aria-label', 'Show password');
    if (!el.proAuthDialog.open) {
      el.proAuthDialog.removeAttribute('data-closing');
      el.proAuthDialog.showModal();
    }
    el.proPasswordInput.focus();
  }

  async function closeDialogAnimated(dialogEl) {
    if (!dialogEl?.open) return;
    if (!supportsTopLayerExit()) {
      dialogEl.setAttribute('data-closing', '');
      const animations = dialogEl.getAnimations({ subtree: true });
      if (animations.length > 0) {
        await Promise.race([
          Promise.allSettled(animations.map((a) => a.finished)),
          new Promise((r) => setTimeout(r, 400)),
        ]);
      }
      if (!dialogEl.hasAttribute('data-closing')) return;
      dialogEl.removeAttribute('data-closing');
    }
    dialogEl.close();
  }

  el.btnTogglePassword.addEventListener('click', () => {
    const showing = el.proPasswordInput.type === 'text';
    el.proPasswordInput.type = showing ? 'password' : 'text';
    el.btnTogglePassword.textContent = showing ? 'Show' : 'Hide';
    el.btnTogglePassword.setAttribute('aria-pressed', String(!showing));
    el.btnTogglePassword.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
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
    const candidate = el.proPasswordInput.value;
    const ok = await verifyProPassword(candidate);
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
  el.proAuthDialog.addEventListener('cancel', (event) => {
    if (!supportsTopLayerExit()) {
      event.preventDefault();
      closeDialogAnimated(el.proAuthDialog);
    }
  });
  el.proAuthDialog.addEventListener('close', () => {
    el.proPasswordInput.value = '';
    el.proAuthDialog.returnValue = '';
  });

  el.btnRefresh.addEventListener('click', () => loadData(true));

  el.btnExportCsv.addEventListener('click', () => {
    const processed = getProcessedRows();
    if (processed.rows.length === 0) return;
    const { filename, rowCount } = exportToCSV(processed.rows, state.leadStatuses);
    showToast(`Exported ${rowCount} leads to ${filename}`);
  });

  el.table.querySelectorAll('button[data-sort-btn]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.sortBtn;
      if (state.sort.key === key) {
        state.sort.direction = state.sort.direction === 'ascending' ? 'descending' : 'ascending';
      } else {
        state.sort.key = key;
        state.sort.direction = key === 'filingDate' ? 'descending' : 'ascending';
      }
      state.page = 1;
      render();
      el.sortStatus.textContent = `Sorted by ${btn.textContent.trim()}, ${state.sort.direction}`;
    });
  });

  el.tbody.addEventListener('click', (e) => {
    const crmBtn = e.target.closest('button[data-row-crm]');
    if (crmBtn) {
      e.stopPropagation();
      const leadId = crmBtn.dataset.leadId;
      const targetStatus = crmBtn.dataset.rowCrm;
      state.leadStatuses = setLeadStatus(state.leadStatuses, leadId, targetStatus);
      const updatedStatus = state.leadStatuses[leadId]?.status;
      render();
      if (state.activeLeadId === leadId && el.drawer.open) {
        const rec = state.allRecords.find((r) => r.id === leadId);
        renderDrawerContent(rec);
      }
      showToast(
        updatedStatus === 'contacted'
          ? 'Lead marked as Contacted'
          : updatedStatus === 'interested'
            ? 'Lead marked as Interested'
            : 'CRM status cleared'
      );
      return;
    }

    if (e.target.closest('[data-no-row-click]') || e.target.closest('a, button')) {
      return;
    }

    const row = e.target.closest('tr[data-lead-id]');
    if (row) {
      openDrawer(row.dataset.leadId);
    }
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

  el.btnCloseDrawer.addEventListener('click', () => closeDrawerAnimated());

  el.drawer.addEventListener('cancel', (event) => {
    if (!supportsTopLayerExit()) {
      event.preventDefault();
      closeDrawerAnimated();
    }
  });

  el.drawer.addEventListener('close', () => {
    state.activeLeadId = null;
    el.drawer.returnValue = '';
    render();
  });

  if (!('closedBy' in HTMLDialogElement.prototype)) {
    for (const dialogEl of [el.drawer, el.proAuthDialog]) {
      const isOutside = (e) => {
        const r = dialogEl.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      dialogEl.addEventListener('pointerdown', (e) => {
        pressedOutside = isOutside(e);
      });
      dialogEl.addEventListener('pointerup', (e) => {
        if (pressedOutside && isOutside(e)) closeDialogAnimated(dialogEl);
      });
    }
  }

  [el.drawerBtnInteresting, el.drawerBtnContacted].forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!state.activeLeadId) return;
      const targetStatus = btn.dataset.crmAction;
      state.leadStatuses = setLeadStatus(state.leadStatuses, state.activeLeadId, targetStatus);
      const rec = state.allRecords.find((r) => r.id === state.activeLeadId);
      renderDrawerContent(rec);
      render();
      const updatedStatus = state.leadStatuses[state.activeLeadId]?.status;
      showToast(
        updatedStatus === 'contacted'
          ? 'Lead marked as Contacted'
          : updatedStatus === 'interested'
            ? 'Lead marked as Interested'
            : 'CRM status cleared'
      );
    });
  });

  el.drawerNoteInput.addEventListener('input', (e) => {
    if (!state.activeLeadId) return;
    state.leadStatuses = setLeadNote(state.leadStatuses, state.activeLeadId, e.target.value);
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
