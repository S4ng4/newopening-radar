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
  extractFacetOptions,
  filterRecords,
  paginateRecords,
  sortRecords,
} from '../src/filters.js';
import {
  escapeCsvField,
  exportToCSV,
  formatExportFilename,
} from '../src/csv.js';
import {
  PRO_PASSWORD_HASH,
  sha256Hex,
  verifyProPassword,
} from '../src/auth.js';
import {
  isProUnlocked,
  loadLeadStatuses,
  loadPlanMode,
  savePlanMode,
  setLeadNote,
  setLeadStatus,
  setProUnlocked,
} from '../src/storage.js';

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

test('normalizeRecord falls back to legal_name when business_name is null and decodes US state license codes', () => {
  const nyRecord = normalizeRecord(
    {
      business_name: null,
      legal_name: "T.C.'s Bar LLC",
      venue_type: 'bar',
      street: '5th Ave, Brooklyn, 11217',
      city: 'Brooklyn',
      zip: '11217',
      estimated_opening: 'Feb 2027 – Apr 2027',
      status: 'new',
      confidence: 0.55,
      first_filed: '2026-12-11',
      filings: [{ source: 'NY SLA', type: 'liquor_license_application', date: '2026-12-11', license_type: '370' }],
      page_url: 'https://pourwire.com/new-york/venue/t-c-s-bar-llc-6fc46a',
    },
    { metro: 'new-york', metro_name: 'New York City', state: 'NY' }
  );

  assert.equal(nyRecord.id, 'new-york__t-c-s-bar-llc-6fc46a');
  assert.equal(nyRecord.businessName, "T.C.'s Bar LLC");
  assert.equal(nyRecord.address, '5th Ave');
  assert.equal(nyRecord.licenseType, 'Full Liquor');
  assert.equal(nyRecord.licenseCode, '370');
  assert.equal(nyRecord.status, 'new');

  const flBeerWine = decodeLicenseType([
    { source: 'Florida ABT', type: 'license_issued', date: '2026-12-11', license_type: '2COP' },
  ]);
  assert.equal(flBeerWine.category, 'Beer & Wine');

  const txFull = decodeLicenseType([
    { source: 'TX TABC', type: 'liquor_license_application', date: '2026-12-11', license_type: 'FB' },
    { source: 'TX TABC', type: 'liquor_license_application', date: '2026-12-11', license_type: 'MB' },
  ]);
  assert.equal(txFull.category, 'Full Liquor');
  assert.equal(txFull.code, 'FB + MB');
});

test('filterRecords, sortRecords, and paginateRecords combine cleanly (25 rows/page)', () => {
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

  const normalized = normalizeFeedResponse(sampleFeed);
  assert.equal(normalized.length, 32);
  assert.equal(normalized[0].city, 'West Hollywood');

  const fullLiquorOnly = filterRecords(normalized, { licenseType: 'Full Liquor', status: 'new' });
  assert.ok(fullLiquorOnly.every((r) => r.licenseType === 'Full Liquor' && r.status === 'new'));

  const queryMatch = filterRecords(normalized, { query: 'roma sunset' });
  assert.equal(queryMatch.length, 1);
  assert.equal(queryMatch[0].businessName, 'Bistro "Roma", Inc.');

  const sorted = sortRecords(normalized, { key: 'filingDate', direction: 'descending' });
  assert.ok(sorted[0].filingTimestamp >= sorted[sorted.length - 1].filingTimestamp);

  const page1 = paginateRecords(sorted, 1, 25);
  const page2 = paginateRecords(sorted, 2, 25);
  assert.equal(page1.items.length, 25);
  assert.equal(page2.items.length, 7);
  assert.equal(page1.totalPages, 2);

  const facets = extractFacetOptions(normalized);
  assert.equal(facets.uniqueCitiesCount, 1);
});

test('exportToCSV escapes commas, quotes, newlines and exports only filtered rows', () => {
  assert.equal(escapeCsvField('Simple'), 'Simple');
  assert.equal(escapeCsvField('Hello, "World"'), '"Hello, ""World"""');
  assert.equal(escapeCsvField('Line1\nLine2'), '"Line1\nLine2"');
  assert.equal(escapeCsvField(null), '');

  const rows = [
    normalizeRecord(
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
    ),
  ];

  const statuses = { 'austin__osteria-bella': { status: 'contacted' } };
  const fixedDate = new Date(2026, 11, 14); // 2026-12-14
  assert.equal(formatExportFilename(fixedDate), 'new-openings-2026-12-14.csv');

  const result = exportToCSV(rows, statuses, { date: fixedDate, triggerDownload: false });
  assert.equal(result.filename, 'new-openings-2026-12-14.csv');
  assert.equal(result.rowCount, 1);
  assert.ok(result.csv.includes('"Osteria ""Bella"", LLC"'));
  assert.ok(result.csv.includes(',Contacted,'));
  assert.equal(result.csv.split('\r\n').length, 2);
});

test('buildMapsUrl and buildOwnerSearchUrl produce valid encoded URLs', () => {
  const rec = normalizeRecord(
    {
      business_name: "T.C.'s Bar & Grill",
      street: '5th Ave, Brooklyn, 11217',
      city: 'Brooklyn',
      zip: '11217',
    },
    { metro: 'new-york', metro_name: 'New York City', state: 'NY' }
  );

  const maps = buildMapsUrl(rec);
  assert.ok(maps.startsWith('https://www.google.com/maps/search/?api=1&query='));
  assert.ok(decodeURIComponent(maps).includes('5th Ave, Brooklyn, NY, 11217'));

  const search = buildOwnerSearchUrl(rec);
  assert.ok(search.startsWith('https://www.google.com/search?q='));
  assert.ok(decodeURIComponent(search).includes("T.C.'s Bar & Grill"));

  const templates = buildOutreachTemplates(rec);
  assert.ok(templates.standard.emailSubject.includes("T.C.'s Bar & Grill"));
  assert.ok(templates.concise.callScript.includes("T.C.'s Bar & Grill"));
});

test('localStorage persistence retains Contacted and Interested across reloads (and migrates legacy keys)', () => {
  const backing = new Map();
  const mockStorage = {
    getItem: (k) => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => backing.set(k, String(v)),
  };

  let state = loadLeadStatuses(mockStorage);
  assert.deepEqual(state, {});

  state = setLeadStatus(state, 'houston__dumpling-world', 'contacted', mockStorage);
  state = setLeadStatus(state, 'miami__matsuri', 'interested', mockStorage);
  state = setLeadNote(state, 'houston__dumpling-world', 'Follow up Tuesday', mockStorage);

  const reloaded = loadLeadStatuses(mockStorage);
  assert.equal(reloaded['houston__dumpling-world'].status, 'contacted');
  assert.equal(reloaded['houston__dumpling-world'].note, 'Follow up Tuesday');
  assert.equal(reloaded['miami__matsuri'].status, 'interested');

  const toggled = setLeadStatus(reloaded, 'houston__dumpling-world', 'contacted', mockStorage);
  assert.equal(toggled['houston__dumpling-world'].status, undefined);
  assert.equal(toggled['houston__dumpling-world'].note, 'Follow up Tuesday');
});

test('normalizePhiladelphiaRecord parses L&I fields, ownerName, address/ZIP, and handles nulls safely', () => {
  const phl = normalizePhiladelphiaRecord({
    licensenum: '1026290',
    licensetype: 'Food Preparing and Serving (30+ SEATS)',
    licensestatus: 'Active',
    initialissuedate: '2026-12-08T22:26:18Z',
    business_name: 'Philly Po Boy Company',
    legalname: 'Philly Po Boy Company',
    address: null,
    zip: null,
    business_mailing_address: '102 West Berks Street Space 2 philadelphia, PA  19122 USA',
    ownercontact1name: 'Gregory Lynch',
  });

  assert.equal(phl.id, 'philadelphia__li_1026290');
  assert.equal(phl.city, 'Philadelphia');
  assert.equal(phl.state, 'PA');
  assert.equal(phl.metro, 'philadelphia');
  assert.equal(phl.address, '102 West Berks Street Space 2');
  assert.equal(phl.zip, '19122');
  assert.equal(phl.ownerName, 'Gregory Lynch');
  assert.equal(phl.licenseType, 'Restaurant (30+ Seats)');
  assert.equal(phl.filingDate, '2026-12-08');
  assert.equal(phl.status, 'approved');

  const maps = buildMapsUrl(phl);
  assert.ok(decodeURIComponent(maps).includes('102 West Berks Street Space 2, Philadelphia, PA, 19122'));

  const templates = buildOutreachTemplates(phl);
  assert.ok(templates.standard.emailBody.includes('Gregory Lynch'));
  assert.ok(templates.concise.callScript.includes('Gregory Lynch'));

  const nullSafe = normalizePhiladelphiaRecord({ licensenum: null, business_name: null, legalname: null });
  assert.equal(nullSafe.businessName, 'Unnamed Venue');
  assert.equal(nullSafe.city, 'Philadelphia');
  assert.equal(nullSafe.state, 'PA');

  const feed = normalizePhiladelphiaFeed([
    { licensenum: '1025690', licensetype: 'Special Assembly Occupancy', licensestatus: 'Active', initialissuedate: '2026-12-02T16:55:38Z', business_name: 'Three Pigs LLC (The Little Gay Pub)', business_mailing_address: '102 S 13th St Philadelphia, PA 19107 USA', ownercontact1name: 'Benjamin Gander' },
  ]);
  const filtered = filterRecords([phl, ...feed], { metro: 'philadelphia', query: 'gander' });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].licenseType, 'Bar / Assembly');

  const csvOut = exportToCSV(filtered, {}, { triggerDownload: false });
  assert.ok(csvOut.csv.includes('Benjamin Gander'));
  assert.ok(csvOut.csv.includes('Philadelphia'));
});

test('Pro Demo password gate defaults to Free mode until unlocked via SHA-256 verification', async () => {
  const backing = new Map();
  const mockStorage = {
    getItem: (k) => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => backing.set(k, String(v)),
    removeItem: (k) => backing.delete(k),
  };

  // Even if legacy plan key was set to "pro", locked browsers stay in "free" mode
  mockStorage.setItem('newopening_radar_plan_v1', 'pro');
  assert.equal(isProUnlocked(mockStorage), false);
  assert.equal(loadPlanMode(mockStorage), 'free');

  // Invalid / empty passwords must fail
  assert.equal(await verifyProPassword(''), false);
  assert.equal(await verifyProPassword('wrong-password'), false);
  assert.equal(await sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(PRO_PASSWORD_HASH.length, 64);

  // Unlocking persists across reloads and enables Pro mode
  setProUnlocked(true, mockStorage);
  savePlanMode('pro', mockStorage);
  assert.equal(isProUnlocked(mockStorage), true);
  assert.equal(loadPlanMode(mockStorage), 'pro');

  // Locking revokes Pro access and falls back to Free mode
  setProUnlocked(false, mockStorage);
  assert.equal(isProUnlocked(mockStorage), false);
  assert.equal(loadPlanMode(mockStorage), 'free');
});

