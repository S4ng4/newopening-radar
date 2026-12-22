import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildMapsUrl,
  buildOutreachTemplates,
  buildOwnerSearchUrl,
  decodeLicenseType,
  normalizeFeedResponse,
  normalizePhiladelphiaFeed,
  normalizePhiladelphiaRecord,
  normalizeRecord,
} from '../src/adapter.js';
import {
  PRO_PASSWORD_HASH,
  sha256Hex,
  verifyProPassword,
} from '../src/auth.js';
import {
  escapeCsvField,
  exportToCSV,
  formatExportFilename,
} from '../src/csv.js';
import {
  buildEntityResolutionKey,
  resolveEntities,
} from '../src/entities.js';
import {
  extractFacetOptions,
  filterRecords,
  paginateRecords,
  sortRecords,
} from '../src/filters.js';
import {
  clusterLeadsByGrid,
  computeNeighborhoodHeat,
  evaluateTerritoryAlerts,
  filterLeadsByBounds,
  formatBoundsSummary,
  resolveLeadGeo,
} from '../src/geo.js';
import {
  enrichAllLeads,
  enrichLeadIntelligence,
} from '../src/intelligence.js';
import {
  SOURCE_IDS,
  buildPhiladelphiaSourceRecord,
  buildPourWireSourceRecords,
} from '../src/records.js';
import {
  DEFAULT_TENANT_ID,
  createWorkspace,
  deleteTerritoryAlert,
  exportWorkspaceJson,
  importWorkspaceJson,
  isProUnlocked,
  listWorkspaces,
  loadLeadStatuses,
  loadPlanMode,
  loadSavedTerritories,
  savePlanMode,
  saveTerritoryAlert,
  setActiveTenantId,
  setLeadNote,
  setLeadStatus,
  setProUnlocked,
  updateLeadCrm,
} from '../src/storage.js';

function createMockStorage() {
  const backing = new Map();
  return {
    getItem: (k) => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => backing.set(k, String(v)),
    removeItem: (k) => backing.delete(k),
  };
}

test('normalizeRecord handles null and missing optional fields without throwing', () => {
  const rec = normalizeRecord(
    {
      business_name: null,
      legal_name: null,
      venue_type: null,
      street: null,
      city: null,
      zip: null,
      estimated_opening: null,
      status: null,
      confidence: null,
      first_filed: null,
      filings: null,
      page_url: null,
    },
    { metro: 'new-york', metro_name: 'New York City', state: 'NY' }
  );

  assert.ok(rec.id.startsWith('new-york__'));
  assert.equal(rec.businessName, 'Unnamed Venue');
  assert.equal(rec.address, 'Address pending');
  assert.equal(rec.city, 'New York City');
  assert.equal(rec.state, 'NY');
  assert.equal(rec.licenseType, 'Alcohol License');
  assert.equal(rec.filingDate, null);
  assert.equal(rec.status, 'unknown');
});

test('SourceRecord governance preserves sourceId, sourceName, originalRecord, timestamps, and quality flags', () => {
  const raw = {
    business_name: null,
    legal_name: "T.C.'s Bar LLC",
    venue_type: 'bar',
    street: '5th Ave, Brooklyn, 11217',
    city: 'Brooklyn',
    zip: '11217',
    status: 'new',
    first_filed: '2026-12-11',
    filings: [{ source: 'NY SLA', type: 'liquor_license_application', date: '2026-12-11', license_type: '370' }],
    page_url: 'https://pourwire.com/new-york/venue/t-c-s-bar-llc-6fc46a',
  };

  const ts = { collectedAt: '2026-12-19T07:00:00.000Z', lastVerifiedAt: '2026-12-19T07:05:00.000Z' };
  const records = buildPourWireSourceRecords(raw, { metro: 'new-york', metro_name: 'New York City', state: 'NY' }, ts);
  assert.equal(records.length, 1);
  assert.equal(records[0].sourceId, SOURCE_IDS.POURWIRE);
  assert.ok(records[0].sourceName.includes('NY SLA'));
  assert.deepEqual(records[0].originalRecord, raw);
  assert.equal(records[0].collectedAt, ts.collectedAt);
  assert.equal(records[0].lastVerifiedAt, ts.lastVerifiedAt);
  assert.ok(records[0].quality.flags.includes('missing_trade_name'));
  assert.ok(records[0].quality.flags.includes('missing_owner_contact'));
});

test('Entity resolution deduplicates multi-filing venues while retaining all traceable sourceRecords', () => {
  const ts = { collectedAt: '2026-12-19T07:00:00.000Z', lastVerifiedAt: '2026-12-19T07:00:00.000Z' };
  const txMulti = buildPourWireSourceRecords(
    {
      business_name: 'Home Foods Bistro',
      legal_name: 'HOME FOODS BISTRO LLC',
      street: '9817 Bissonnet St, Houston, 77036',
      city: 'Houston',
      zip: '77036',
      status: 'new',
      first_filed: '2026-12-15',
      filings: [
        { source: 'TX TABC', type: 'liquor_license_application', date: '2026-12-15', license_type: 'FB' },
        { source: 'TX TABC', type: 'liquor_license_application', date: '2026-12-15', license_type: 'MB' },
      ],
      page_url: 'https://pourwire.com/houston/venue/home-foods-bistro',
    },
    { metro: 'houston', metro_name: 'Houston', state: 'TX' },
    ts
  );

  // Add a near-duplicate filing with slightly different punctuation/casing for same venue
  const txDup = buildPourWireSourceRecords(
    {
      business_name: 'HOME FOODS BISTRO, LLC',
      legal_name: 'Home Foods Bistro LLC',
      street: '9817 Bissonnet Street, Houston, 77036',
      city: 'Houston',
      zip: '77036',
      status: 'in_buildout',
      first_filed: '2026-12-16',
      filings: [{ source: 'City Permits', type: 'building_permit', date: '2026-12-16', license_type: null }],
    },
    { metro: 'houston', metro_name: 'Houston', state: 'TX' },
    ts
  );

  assert.equal(buildEntityResolutionKey(txMulti[0]), buildEntityResolutionKey(txDup[0]));

  const { leads, stats } = resolveEntities([...txMulti, ...txDup]);
  assert.equal(stats.totalSourceRecords, 3);
  assert.equal(stats.resolvedLeads, 1);
  assert.equal(stats.mergedDuplicates, 2);
  assert.equal(leads[0].sourceRecords.length, 3);
  assert.equal(leads[0].status, 'in_buildout');
});

test('Opening Intelligence & Lead Scoring explicitly tag inferences and never claim confirmed openings', () => {
  const phlSource = buildPhiladelphiaSourceRecord({
    licensenum: '1026290',
    licensetype: 'Food Preparing and Serving (30+ SEATS)',
    licensestatus: 'Active',
    initialissuedate: '2026-12-16T22:26:18Z',
    business_name: 'Philly Po Boy Company',
    legalname: 'Philly Po Boy Company',
    address: null,
    zip: null,
    business_mailing_address: '102 West Berks Street Space 2 philadelphia, PA  19122 USA',
    ownercontact1name: 'Gregory Lynch',
  });

  const { leads } = resolveEntities([phlSource]);
  const enriched = enrichLeadIntelligence(leads[0], Date.parse('2026-12-19T00:00:00Z'));

  assert.equal(enriched.inferences.licenseCategory.isInferred, true);
  assert.ok(enriched.inferences.licenseCategory.evidence.length > 0);
  assert.equal(enriched.inferences.openingWindow.isInferred, true);
  assert.equal(enriched.inferences.leadScore.isInferred, true);
  assert.ok(enriched.leadScore >= 80 && enriched.leadScore <= 100);
  assert.equal(enriched.scoreTier, 'High-Priority');
  assert.ok(!/confirmed opening/i.test(enriched.signalStage));
  assert.ok(!/confirmed opening/i.test(enriched.estimatedOpening));
  assert.ok(enriched.inferences.commercialInsights.length >= 2);
});

test('filterRecords, sortRecords (by leadScore & date), and paginateRecords work cleanly', () => {
  const sampleFeed = {
    metro: 'los-angeles',
    metro_name: 'Los Angeles',
    state: 'CA',
    openings: Array.from({ length: 32 }, (_, idx) => ({
      business_name: idx === 0 ? 'Bistro "Roma", Inc.' : `Venue ${idx + 1}`,
      legal_name: `Venue ${idx + 1} LLC`,
      venue_type: idx % 2 === 0 ? 'restaurant' : 'bar',
      street: `${100 + idx} W Sunset Blvd, West Hollywood, 90069`,
      city: 'WEST HOLLYWOOD',
      zip: '90069',
      status: idx < 10 ? 'approved' : 'new',
      first_filed: `2026-12-${String((idx % 12) + 1).padStart(2, '0')}`,
      filings: [{ source: 'CA ABC', type: 'liquor_license_application', license_type: idx % 3 === 0 ? '41' : '47' }],
      page_url: `https://pourwire.com/los-angeles/venue/venue-${idx + 1}`,
    })),
  };

  const sourceRecords = sampleFeed.openings.flatMap((o) => buildPourWireSourceRecords(o, sampleFeed));
  const { leads } = resolveEntities(sourceRecords);
  const enriched = enrichAllLeads(leads, Date.parse('2026-12-19T00:00:00Z'));

  assert.equal(enriched.length, 32);
  const byScore = sortRecords(enriched, { key: 'leadScore', direction: 'descending' });
  assert.ok(byScore[0].leadScore >= byScore[byScore.length - 1].leadScore);

  const queryMatch = filterRecords(enriched, { query: 'roma sunset' });
  assert.equal(queryMatch.length, 1);

  const page1 = paginateRecords(byScore, 1, 25);
  const page2 = paginateRecords(byScore, 2, 25);
  assert.equal(page1.items.length, 25);
  assert.equal(page2.items.length, 7);

  const facets = extractFacetOptions(enriched);
  assert.equal(facets.uniqueCitiesCount, 1);
});

test('exportToCSV escapes RFC 4180 fields, includes governance columns, and exports only filtered rows', () => {
  assert.equal(escapeCsvField('Simple'), 'Simple');
  assert.equal(escapeCsvField('Hello, "World"'), '"Hello, ""World"""');
  assert.equal(escapeCsvField('Line1\nLine2'), '"Line1\nLine2"');
  assert.equal(escapeCsvField(null), '');

  const sr = buildPourWireSourceRecords(
    {
      business_name: 'Osteria "Bella", LLC',
      street: '123 Main St, Austin, 78701',
      city: 'Austin',
      zip: '78701',
      status: 'new',
      first_filed: '2026-12-12',
      filings: [{ source: 'TX TABC', license_type: 'MB' }],
      page_url: 'https://pourwire.com/austin/venue/osteria-bella',
    },
    { metro: 'austin', metro_name: 'Austin', state: 'TX' }
  );
  const { leads } = resolveEntities(sr);
  const enriched = enrichAllLeads(leads, Date.parse('2026-12-19T00:00:00Z'));

  const crmMap = { 'austin__osteria-bella': { stage: 'contacted', assignee: 'Alex', followUpDate: '2026-12-22' } };
  const fixedDate = new Date(2026, 11, 14);
  assert.equal(formatExportFilename(fixedDate), 'new-openings-2026-12-14.csv');

  const result = exportToCSV(enriched, crmMap, { date: fixedDate, triggerDownload: false });
  assert.equal(result.filename, 'new-openings-2026-12-14.csv');
  assert.equal(result.rowCount, 1);
  assert.ok(result.csv.includes('Lead Score (Inferred)'));
  assert.ok(result.csv.includes('"Osteria ""Bella"", LLC"'));
  assert.ok(result.csv.includes(',Contacted,Alex,2026-12-22,'));
  assert.equal(result.csv.split('\r\n').length, 2);
});

test('Multi-tenant CRM isolates workspaces, migrates legacy v1 entries, logs activity, and supports JSON backup/restore', () => {
  const mockStorage = createMockStorage();

  // Seed legacy v1 data to verify transparent migration
  mockStorage.setItem(
    'newopening_radar_crm_v1',
    JSON.stringify({
      'houston__dumpling-world': { status: 'contattato', note: 'Call Tuesday', updatedAt: '2026-12-14T10:00:00.000Z' },
      'miami__matsuri': { status: 'interested', updatedAt: '2026-12-14T11:00:00.000Z' },
    })
  );

  const defaultLeads = loadLeadStatuses(mockStorage);
  assert.equal(defaultLeads['houston__dumpling-world'].stage, 'contacted');
  assert.equal(defaultLeads['houston__dumpling-world'].note, 'Call Tuesday');
  assert.equal(defaultLeads['miami__matsuri'].stage, 'qualified');

  // Create second tenant workspace — must be completely isolated
  const phillyWs = createWorkspace('Philly Beverage Team', mockStorage);
  assert.equal(phillyWs.id, 'philly-beverage-team');
  assert.equal(listWorkspaces(mockStorage).length, 2);
  assert.deepEqual(loadLeadStatuses(mockStorage), {});

  let phillyLeads = updateLeadCrm(
    {},
    'philadelphia__li_1026290',
    { stage: 'meeting', assignee: 'Sam', followUpDate: '2026-12-23', note: 'Bring IPA samples' },
    mockStorage,
    phillyWs.id
  );
  assert.equal(phillyLeads['philadelphia__li_1026290'].stage, 'meeting');
  assert.equal(phillyLeads['philadelphia__li_1026290'].assignee, 'Sam');
  assert.ok(phillyLeads['philadelphia__li_1026290'].activityLog.length >= 2);

  // Switch back to default tenant: Philly lead must NOT leak into default tenant
  setActiveTenantId(DEFAULT_TENANT_ID, mockStorage);
  const reloadedDefault = loadLeadStatuses(mockStorage);
  assert.equal(reloadedDefault['philadelphia__li_1026290'], undefined);
  assert.equal(reloadedDefault['houston__dumpling-world'].stage, 'contacted');

  // Export & import workspace JSON into a fresh storage instance
  const backupJson = exportWorkspaceJson(mockStorage, phillyWs.id);
  const freshStorage = createMockStorage();
  const imported = importWorkspaceJson(backupJson, freshStorage);
  assert.equal(imported.id, 'philly-beverage-team');
  assert.equal(loadLeadStatuses(freshStorage, imported.id)['philadelphia__li_1026290'].stage, 'meeting');
});

test('Legacy adapter helpers (buildMapsUrl, buildOwnerSearchUrl, normalizePhiladelphiaRecord, decodeLicenseType) remain backward-compatible', () => {
  const phl = normalizePhiladelphiaRecord({
    licensenum: '1026290',
    licensetype: 'Food Preparing and Serving (30+ SEATS)',
    licensestatus: 'Active',
    initialissuedate: '2026-12-08T22:26:18Z',
    business_name: 'Philly Po Boy Company',
    business_mailing_address: '102 West Berks Street Space 2 philadelphia, PA  19122 USA',
    ownercontact1name: 'Gregory Lynch',
  });
  assert.equal(phl.id, 'philadelphia__li_1026290');
  assert.equal(phl.ownerName, 'Gregory Lynch');
  assert.ok(decodeURIComponent(buildMapsUrl(phl)).includes('102 West Berks Street Space 2, Philadelphia, PA, 19122'));
  assert.ok(decodeURIComponent(buildOwnerSearchUrl(phl)).includes('Gregory Lynch'));
  assert.ok(buildOutreachTemplates(phl).standard.emailBody.includes('Gregory Lynch'));

  const txFull = decodeLicenseType([
    { source: 'TX TABC', license_type: 'FB' },
    { source: 'TX TABC', license_type: 'MB' },
  ]);
  assert.equal(txFull.category, 'Full Liquor');
  assert.equal(normalizeFeedResponse({ metro: 'austin', openings: [] }).length, 0);
  assert.equal(normalizePhiladelphiaFeed([]).length, 0);
});

test('Pro Demo password gate defaults to Free mode until unlocked via SHA-256 verification', async () => {
  const mockStorage = createMockStorage();

  mockStorage.setItem('newopening_radar_plan_v1', 'pro');
  assert.equal(isProUnlocked(mockStorage), false);
  assert.equal(loadPlanMode(mockStorage), 'free');

  assert.equal(await verifyProPassword(''), false);
  assert.equal(await verifyProPassword('wrong-password'), false);
  assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(PRO_PASSWORD_HASH.length, 64);

  setProUnlocked(true, mockStorage);
  savePlanMode('pro', mockStorage);
  assert.equal(isProUnlocked(mockStorage), true);
  assert.equal(loadPlanMode(mockStorage), 'pro');

  setProUnlocked(false, mockStorage);
  assert.equal(isProUnlocked(mockStorage), false);
  assert.equal(loadPlanMode(mockStorage), 'free');
});

test('Map Intelligence preserves observed Philadelphia parcel coordinates and explicitly tags inferred centroids', () => {
  const phlExact = buildPhiladelphiaSourceRecord({
    licensenum: '1029999',
    licensetype: 'Food Preparing and Serving (30+ SEATS)',
    licensestatus: 'Active',
    initialissuedate: '2026-12-17T12:00:00Z',
    business_name: 'Rittenhouse Oyster Bar',
    legalname: 'RITTENHOUSE OYSTER LLC',
    address: '1800 Walnut St',
    zip: '19103',
    lat: 39.95012,
    lng: -75.17145,
    ownercontact1name: 'Elena Park',
  });
  const nycInferred = buildPourWireSourceRecords(
    {
      business_name: 'Gowanus Taproom',
      street: '3rd Ave, Brooklyn, 11217',
      city: 'Brooklyn',
      zip: '11217',
      status: 'new',
      first_filed: '2026-12-16',
      filings: [{ source: 'NY SLA', license_type: '370' }],
    },
    { metro: 'new-york', metro_name: 'New York City', state: 'NY' }
  );

  const { leads } = resolveEntities([phlExact, ...nycInferred]);
  const enriched = enrichAllLeads(leads, Date.parse('2026-12-19T00:00:00Z'));

  const phlLead = enriched.find((l) => l.metro === 'philadelphia');
  const nycLead = enriched.find((l) => l.metro === 'new-york');

  assert.equal(phlLead.geo.precision, 'exact');
  assert.equal(phlLead.geo.isInferred, false);
  assert.equal(phlLead.geo.lat, 39.95012);
  assert.equal(phlLead.geo.lng, -75.17145);
  assert.equal(phlLead.inferences.location.isInferred, false);

  assert.equal(nycLead.geo.precision, 'zip_centroid');
  assert.equal(nycLead.geo.isInferred, true);
  assert.ok(nycLead.geo.evidence[0].includes('11217'));
  assert.equal(nycLead.inferences.location.isInferred, true);

  // CSV export must include Latitude, Longitude, and Geo Precision columns
  const csvRes = exportToCSV([phlLead, nycLead], {}, { triggerDownload: false });
  assert.ok(csvRes.csv.includes('Latitude,Longitude,Geo Precision'));
  assert.ok(csvRes.csv.includes('39.95012,-75.17145,exact (observed)'));
  assert.ok(csvRes.csv.includes('zip_centroid (inferred)'));
});

test('Spatial clustering, neighborhood heat, bounding-box filtering, and territory alert evaluation work deterministically', () => {
  const sampleLeads = [
    {
      id: 'phl-1',
      businessName: 'Center City Bistro',
      city: 'Philadelphia',
      state: 'PA',
      zip: '19103',
      metro: 'philadelphia',
      licenseType: 'Restaurant (30+ Seats)',
      leadScore: 86,
      scoreTier: 'Hot',
      geo: { lat: 39.951, lng: -75.172, precision: 'exact', isInferred: false },
    },
    {
      id: 'phl-2',
      businessName: 'Rittenhouse Wine Bar',
      city: 'Philadelphia',
      state: 'PA',
      zip: '19103',
      metro: 'philadelphia',
      licenseType: 'Bar / Assembly',
      leadScore: 82,
      scoreTier: 'High-Priority',
      geo: { lat: 39.952, lng: -75.171, precision: 'exact', isInferred: false },
    },
    {
      id: 'nyc-1',
      businessName: 'SoHo Lounge',
      city: 'New York',
      state: 'NY',
      zip: '10012',
      metro: 'new-york',
      licenseType: 'Full Liquor',
      leadScore: 64,
      scoreTier: 'Potential',
      geo: { lat: 40.7255, lng: -73.9983, precision: 'zip_centroid', isInferred: true },
    },
  ];

  // Zoomed out clusters the two Philly points together; zoomed in (>=14) separates every lead
  const zoomedOut = clusterLeadsByGrid(sampleLeads, 11);
  assert.equal(zoomedOut.length, 2);
  const phlCluster = zoomedOut.find((c) => c.count === 2);
  assert.equal(phlCluster.isCluster, true);
  assert.equal(phlCluster.hotCount, 2);
  assert.equal(phlCluster.exactCount, 2);

  const zoomedIn = clusterLeadsByGrid(sampleLeads, 15);
  assert.equal(zoomedIn.length, 3);
  assert.ok(zoomedIn.every((c) => !c.isCluster));

  // Neighborhood heat ranks 19103 (2 leads) ahead of 10012 (1 lead)
  const hotspots = computeNeighborhoodHeat(sampleLeads, 5);
  assert.equal(hotspots[0].zip, '19103');
  assert.equal(hotspots[0].count, 2);
  assert.equal(hotspots[0].intensity, 1);

  // Bounding-box filter isolates Center City Philadelphia
  const centerCityBounds = { north: 39.96, south: 39.94, east: -75.15, west: -75.19 };
  assert.equal(filterLeadsByBounds(sampleLeads, centerCityBounds).length, 2);
  assert.equal(filterRecords(sampleLeads, { bounds: centerCityBounds }).length, 2);
  assert.ok(formatBoundsSummary(centerCityBounds).includes('39.94'));

  // Territory alert evaluation honors bounds, minScore, and licenseType
  const alerts = evaluateTerritoryAlerts(sampleLeads, [
    { id: 't1', name: 'Center City All', bounds: centerCityBounds, minScore: 0, licenseType: 'all' },
    { id: 't2', name: 'Center City Bars', bounds: centerCityBounds, minScore: 80, licenseType: 'Bar / Assembly' },
  ]);
  assert.equal(alerts[0].matchCount, 2);
  assert.equal(alerts[0].hotCount, 2);
  assert.equal(alerts[1].matchCount, 1);
  assert.equal(resolveLeadGeo({ id: 'fallback-1', metro: 'austin', city: 'Unknown', state: 'TX' }).precision, 'metro_centroid');
});

test('Multi-tenant saved territory alerts persist per workspace, remain isolated, and round-trip via JSON backup', () => {
  const mockStorage = createMockStorage();
  const bounds = { north: 39.97, south: 39.93, east: -75.14, west: -75.19 };

  // Save alert in Default Team
  const saved = saveTerritoryAlert(
    { name: 'Center City Philly', bounds, minScore: 80, licenseType: 'all' },
    mockStorage,
    DEFAULT_TENANT_ID
  );
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, 'Center City Philly');
  assert.equal(loadSavedTerritories(mockStorage, DEFAULT_TENANT_ID).length, 1);

  // Second tenant must NOT see Default Team's saved territory alerts
  const nycWs = createWorkspace('NYC Spirits Team', mockStorage);
  assert.equal(loadSavedTerritories(mockStorage, nycWs.id).length, 0);

  // Save a separate territory in NYC workspace, export & import into fresh storage
  saveTerritoryAlert(
    { name: 'Lower Manhattan', bounds: { north: 40.75, south: 40.70, east: -73.97, west: -74.02 }, minScore: 60 },
    mockStorage,
    nycWs.id
  );
  const json = exportWorkspaceJson(mockStorage, nycWs.id);
  const freshStorage = createMockStorage();
  const imported = importWorkspaceJson(json, freshStorage);
  assert.equal(loadSavedTerritories(freshStorage, imported.id).length, 1);
  assert.equal(loadSavedTerritories(freshStorage, imported.id)[0].name, 'Lower Manhattan');

  // Delete alert in Default Team
  const afterDel = deleteTerritoryAlert(saved[0].id, mockStorage, DEFAULT_TENANT_ID);
  assert.equal(afterDel.length, 0);
});

test('SaaS foundation config guards and Supabase SQL schema enforce RLS, category exclusivity, and masked public samples', async () => {
  const { readFileSync } = await import('node:fs');
  const {
    APP_CONFIG,
    PLAN_TIERS,
    VENDOR_CATEGORIES,
    isStripeConfigured,
    isSupabaseConfigured,
  } = await import('../src/config.js');

  // Default placeholders must evaluate as unconfigured until real credentials/links are supplied
  assert.equal(isSupabaseConfigured(APP_CONFIG), false);
  assert.equal(isStripeConfigured(APP_CONFIG), false);
  assert.equal(
    isSupabaseConfigured({
      supabaseUrl: 'https://abcdef123456.supabase.co',
      supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid_anon_key_example',
    }),
    true
  );
  assert.equal(
    isStripeConfigured({
      stripe: {
        pilotPaymentLink: 'https://buy.stripe.com/live_pilot_99',
        exclusivePaymentLink: 'https://buy.stripe.com/live_exclusive_199',
      },
    }),
    true
  );
  assert.equal(PLAN_TIERS.pilot.monthlyUsd, 99);
  assert.equal(PLAN_TIERS.exclusive.monthlyUsd, 199);
  assert.equal(PLAN_TIERS.exclusive.isExclusive, true);
  assert.ok(VENDOR_CATEGORIES.some((c) => c.id === 'pos'));

  // Verify supabase/schema.sql contains mandatory security & exclusivity guarantees
  const sql = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.source_records/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.commercial_leads/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.customers/i);
  assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_unique_active_exclusive_per_metro_category/i);
  assert.match(sql, /ON public\.customers \(metro, vendor_category\)/i);
  assert.match(sql, /ALTER TABLE public\.commercial_leads ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /ALTER TABLE public\.customers ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /REVOKE ALL ON public\.commercial_leads FROM anon/i);
  assert.match(sql, /CREATE OR REPLACE VIEW public\.public_sample_leads AS/i);
  assert.match(sql, /GRANT SELECT ON public\.public_sample_leads TO anon, authenticated/i);
});

test('Weekly landing demo dataset exposes exactly 3 openings per city on a 7-day refresh cadence', async () => {
  const { readFileSync } = await import('node:fs');
  const demo = JSON.parse(readFileSync(new URL('../assets/landing/weekly-demo.json', import.meta.url), 'utf8'));

  assert.equal(demo.refreshCadenceDays, 7);
  assert.equal(demo.perCityLimit, 3);
  assert.equal(demo.cities.length, 9);
  const diffDays = Math.round((Date.parse(demo.nextUpdateAt) - Date.parse(demo.updatedAt)) / (24 * 60 * 60 * 1000));
  assert.equal(diffDays, 7);

  for (const city of demo.cities) {
    assert.equal(city.openings.length, 3, `${city.slug} should contain exactly 3 demo openings`);
    for (const item of city.openings) {
      assert.ok(item.businessName);
      assert.ok(typeof item.leadScore === 'number');
      assert.ok(item.mapsUrl.startsWith('https://www.google.com/maps'));
    }
  }
});

test('Standalone concept-test landing.html contains zero links to index.html and zero out-of-scope SaaS claims', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../landing.html', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../src/landing.js', import.meta.url), 'utf8');
  const combined = `${html}\n${js}`;

  assert.doesNotMatch(combined, /index\.html/i);
  assert.doesNotMatch(combined, /s4ng4\.github\.io/i);
  assert.doesNotMatch(combined, /open app|open radar|launch |view workspace/i);
  assert.doesNotMatch(combined, /\$99|\$199|exclusiv|\bcrm\b|\bcsv\b|alert|digest|real-time|owner contact/i);
  assert.match(html, /href="#request-sample"/);
  assert.match(html, /Refreshed every 7 days/i);
  assert.match(js, /Asangalli01@gmail\.com/);
  for (const fieldId of ['req-city', 'req-category', 'req-role', 'req-team-size', 'req-current-method', 'req-source', 'req-company', 'req-email']) {
    assert.match(html, new RegExp(`id="${fieldId}"`), `landing.html should include ${fieldId}`);
  }
});

test('Actionable Lead Enrichment provides signal confidence, freshness, decision maker badges, operational data, and timing window', async () => {
  const { buildDecisionMakerBlock, SIGNAL_CONFIDENCE_LEVELS, ENRICHMENT_BADGES } = await import('../src/enrichment.js');
  const ts = { collectedAt: '2026-12-21T18:00:00.000Z', lastVerifiedAt: '2026-12-21T18:00:00.000Z' };

  const buildoutRecords = buildPourWireSourceRecords(
    {
      business_name: 'Fishtown Roast & Bar',
      legal_name: 'FISHTOWN ROAST LLC',
      venue_type: 'bar',
      street: '1420 Frankford Ave, Philadelphia, 19125',
      city: 'Philadelphia',
      zip: '19125',
      status: 'in_buildout',
      first_filed: '2026-12-18',
      filings: [{ source: 'City Permits', type: 'building_permit', date: '2026-12-18', license_type: 'MB' }],
    },
    { metro: 'philadelphia', metro_name: 'Philadelphia', state: 'PA' },
    ts
  );

  const { leads } = resolveEntities(buildoutRecords);
  const enriched = enrichLeadIntelligence(leads[0], Date.parse('2026-12-21T20:00:00.000Z'));

  assert.equal(enriched.enrichment.signalConfidence.label, SIGNAL_CONFIDENCE_LEVELS.VERIFIED_BUILDOUT);
  assert.equal(enriched.enrichment.freshness.filedDaysAgo, 3);
  assert.equal(enriched.enrichment.freshness.filedLabel, 'Filed 3 days ago');
  assert.equal(enriched.enrichment.freshness.ingestedLabel, 'Ingested 2 hours ago');
  assert.equal(enriched.enrichment.decisionMaker.phoneStatus, ENRICHMENT_BADGES.PENDING);
  assert.equal(enriched.enrichment.decisionMaker.emailStatus, ENRICHMENT_BADGES.PENDING);
  assert.ok(enriched.enrichment.decisionMaker.linkedinUrl.startsWith('https://www.linkedin.com/search/results/people/'));
  assert.ok(enriched.enrichment.commercialWindow.label.includes('Ideal for:'));
  assert.equal(enriched.enrichment.operationalData.liquorLicenseStatus, 'Pending');

  // Rep CRM override upgrades decision maker badges to Verified
  const mergedDm = buildDecisionMakerBlock(enriched, {
    contactName: 'Marco Rossi',
    contactRole: 'Managing Partner',
    contactEmail: 'marco@fishtownroast.com',
    contactPhone: '215-555-0194',
  });
  assert.equal(mergedDm.overallStatus, ENRICHMENT_BADGES.VERIFIED);
  assert.equal(mergedDm.emailStatus, ENRICHMENT_BADGES.VERIFIED);
  assert.equal(mergedDm.phoneStatus, ENRICHMENT_BADGES.VERIFIED);
});

test('Standardized 0-100 scoring tiers classify High-Priority, Potential, Qualify, and Low Priority cleanly', async () => {
  const { classifyScoreTier } = await import('../src/intelligence.js');
  assert.equal(classifyScoreTier(92), 'High-Priority');
  assert.equal(classifyScoreTier(80), 'High-Priority');
  assert.equal(classifyScoreTier(79), 'Potential');
  assert.equal(classifyScoreTier(60), 'Potential');
  assert.equal(classifyScoreTier(59), 'Qualify');
  assert.equal(classifyScoreTier(40), 'Qualify');
  assert.equal(classifyScoreTier(39), 'Low Priority');
  assert.equal(classifyScoreTier(0), 'Low Priority');

  const rows = [
    { id: 'a', scoreTier: 'High-Priority', leadScore: 88, metro: 'philadelphia', licenseType: 'Full Liquor', status: 'new' },
    { id: 'b', scoreTier: 'Potential', leadScore: 68, metro: 'philadelphia', licenseType: 'Beer & Wine', status: 'new' },
    { id: 'c', scoreTier: 'Qualify', leadScore: 48, metro: 'philadelphia', licenseType: 'Food & Beverage', status: 'approved' },
    { id: 'd', scoreTier: 'Low Priority', leadScore: 25, metro: 'philadelphia', licenseType: 'Alcohol License', status: 'unknown' },
  ];
  assert.equal(filterRecords(rows, { scoreTier: 'High-Priority' }).length, 1);
  assert.equal(filterRecords(rows, { scoreTier: 'Hot' }).length, 1); // backward-compatible alias
  assert.equal(filterRecords(rows, { scoreTier: 'Potential' }).length, 1);
  assert.equal(filterRecords(rows, { scoreTier: 'Qualify' }).length, 1);
  assert.equal(filterRecords(rows, { scoreTier: 'Low Priority' }).length, 1);
});

test('CRM-ready HubSpot/Salesforce/JSON exports deduplicate normalized address+entity and index.html includes Lead Standards & SLA modal', async () => {
  const { readFileSync } = await import('node:fs');
  const { EXPORT_PRESETS } = await import('../src/csv.js');
  const { deduplicateLeads } = await import('../src/entities.js');

  const dupRows = [
    {
      id: 'phl-a',
      businessName: 'South Street Tavern LLC',
      address: '627 South Street',
      city: 'Philadelphia',
      state: 'PA',
      zip: '19147',
      source: 'City of Philadelphia L&I',
      filingDate: '2026-12-19',
      leadScore: 86,
      scoreTier: 'High-Priority',
      sourceCount: 2,
      enrichment: {
        signalConfidence: { label: 'Administrative Filing' },
        commercialWindow: { label: 'Ideal for: POS, Kitchen Equipment, Beverage Distributors' },
      },
    },
    {
      id: 'phl-b',
      businessName: 'SOUTH STREET TAVERN, INC.',
      address: '627 South St Suite 2',
      city: 'Philadelphia',
      state: 'PA',
      zip: '19147',
      source: 'PourWire',
      filingDate: '2026-12-18',
      leadScore: 72,
      scoreTier: 'Potential',
      sourceCount: 1,
    },
  ];

  const deduped = deduplicateLeads(dupRows);
  assert.equal(deduped.leads.length, 1);
  assert.equal(deduped.removedCount, 1);
  assert.equal(deduped.leads[0].id, 'phl-a');

  const crmMap = {
    'phl-a': {
      contactName: 'Elena Vance',
      contactEmail: 'elena@southsttavern.com',
      contactPhone: '(215) 555-0144',
      note: 'Interested in toast POS quote',
    },
  };

  const hubspot = exportToCSV(dupRows, crmMap, {
    preset: EXPORT_PRESETS.HUBSPOT,
    deduplicate: true,
    triggerDownload: false,
    date: new Date('2026-12-21T00:00:00Z'),
  });
  assert.equal(hubspot.filename, 'new-openings-hubspot-2026-12-21.csv');
  assert.equal(hubspot.rowCount, 1);
  assert.equal(hubspot.duplicatesRemoved, 1);
  assert.ok(
    hubspot.content.includes(
      'Company Name,Street Address,City,State,Zip,Contact Name,Email,Phone,Lead Source,Filing Date,Opening Stage,Lead Score,Notes'
    )
  );
  assert.ok(hubspot.content.includes('elena@southsttavern.com'));

  const salesforce = exportToCSV(dupRows, crmMap, {
    preset: EXPORT_PRESETS.SALESFORCE,
    deduplicate: true,
    triggerDownload: false,
    date: new Date('2026-12-21T00:00:00Z'),
  });
  assert.equal(salesforce.filename, 'new-openings-salesforce-2026-12-21.csv');
  assert.ok(salesforce.content.includes('Company,Street,City,State,PostalCode,LastName,Title,Email,Phone,LeadSource,Filing_Date__c,Opening_Stage__c,Lead_Score__c,Rating,Description'));

  const jsonExport = exportToCSV(dupRows, crmMap, {
    preset: EXPORT_PRESETS.JSON,
    deduplicate: true,
    triggerDownload: false,
    date: new Date('2026-12-21T00:00:00Z'),
  });
  const parsed = JSON.parse(jsonExport.content);
  assert.equal(parsed.totalLeads, 1);
  assert.equal(parsed.leads[0].crmFields.Email, 'elena@southsttavern.com');

  const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(indexHtml, /id="btn-open-sla"/);
  assert.match(indexHtml, /id="sla-dialog"/);
  assert.match(indexHtml, /Lead Standards &amp; SLA/);
  assert.match(indexHtml, /id="export-preset-select"/);
  assert.match(indexHtml, /id="btn-toggle-dedupe"/);
});

