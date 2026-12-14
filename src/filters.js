/**
 * Client-side search, combinable filtering, sorting, and pagination engine.
 * Pure ES module (zero DOM dependencies).
 */

const textCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/**
 * Filter normalized lead records by combinable criteria.
 *
 * @param {Array<object>} records
 * @param {object} criteria
 * @param {string} [criteria.query]
 * @param {string} [criteria.metro]
 * @param {string} [criteria.licenseType]
 * @param {string} [criteria.status]
 * @param {string} [criteria.crmTag]
 * @param {Record<string, { status?: string }>} [leadStatuses]
 */
export function filterRecords(records, criteria = {}, leadStatuses = {}) {
  if (!Array.isArray(records) || records.length === 0) return [];

  const q = String(criteria.query || '').trim().toLowerCase();
  const metro = criteria.metro && criteria.metro !== 'all' ? String(criteria.metro).toLowerCase() : null;
  const licenseType = criteria.licenseType && criteria.licenseType !== 'all' ? String(criteria.licenseType) : null;
  const status = criteria.status && criteria.status !== 'all' ? String(criteria.status).toLowerCase() : null;
  const crmTag = criteria.crmTag && criteria.crmTag !== 'all' ? String(criteria.crmTag).toLowerCase() : null;

  return records.filter((rec) => {
    if (!rec) return false;

    if (metro && rec.metro !== metro) return false;
    if (licenseType && rec.licenseType !== licenseType) return false;
    if (status && rec.status !== status) return false;

    if (crmTag) {
      const currentTag = leadStatuses[rec.id]?.status || '';
      if (crmTag === 'unworked') {
        if (currentTag) return false;
      } else if (currentTag !== crmTag) {
        return false;
      }
    }

    if (q) {
      const haystack = [
        rec.businessName,
        rec.legalName,
        rec.ownerName,
        rec.address,
        rec.rawStreet,
        rec.city,
        rec.state,
        rec.metroName,
        rec.licenseType,
        rec.licenseCode,
        rec.venueTypeLabel,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      // Support multi-word queries where every token must match
      const tokens = q.split(/\s+/).filter(Boolean);
      for (const token of tokens) {
        if (!haystack.includes(token)) return false;
      }
    }

    return true;
  });
}

/**
 * Stable sort using Intl.Collator for strings and numeric comparison for timestamps.
 */
export function sortRecords(records, { key = 'filingDate', direction = 'descending' } = {}) {
  if (!Array.isArray(records)) return [];
  const factor = direction === 'ascending' ? 1 : -1;

  return [...records].sort((a, b) => {
    let cmp = 0;
    switch (key) {
      case 'businessName':
        cmp = textCollator.compare(a.businessName || '', b.businessName || '');
        break;
      case 'city':
        cmp = textCollator.compare(`${a.city || ''} ${a.state || ''}`, `${b.city || ''} ${b.state || ''}`);
        break;
      case 'licenseType':
        cmp = textCollator.compare(`${a.licenseType || ''} ${a.licenseCode || ''}`, `${b.licenseType || ''} ${b.licenseCode || ''}`);
        break;
      case 'filingDate':
      default:
        cmp = (a.filingTimestamp || 0) - (b.filingTimestamp || 0);
        if (cmp === 0) {
          cmp = textCollator.compare(a.businessName || '', b.businessName || '');
        }
        break;
    }
    return cmp * factor;
  });
}

/**
 * Paginate an array of records (default 25 per page per spec).
 */
export function paginateRecords(records, requestedPage = 1, pageSize = 25) {
  const safeList = Array.isArray(records) ? records : [];
  const safeSize = Math.max(1, Number(pageSize) || 25);
  const totalItems = safeList.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const page = Math.min(Math.max(1, Math.floor(Number(requestedPage) || 1)), totalPages);
  const startIndex = (page - 1) * safeSize;
  const endIndex = Math.min(startIndex + safeSize, totalItems);

  return {
    items: safeList.slice(startIndex, endIndex),
    page,
    pageSize: safeSize,
    totalItems,
    totalPages,
    startIndex,
    endIndex,
  };
}

/**
 * Extract sorted select dropdown options with live counts from the dataset.
 */
export function extractFacetOptions(records) {
  const metroMap = new Map();
  const licenseMap = new Map();
  const citiesSet = new Set();

  for (const rec of records || []) {
    if (!rec) continue;
    const prevMetro = metroMap.get(rec.metro) || {
      slug: rec.metro,
      name: rec.metroName || rec.metro,
      state: rec.state || '',
      count: 0,
    };
    prevMetro.count += 1;
    metroMap.set(rec.metro, prevMetro);

    const licKey = rec.licenseType || 'Alcohol License';
    licenseMap.set(licKey, (licenseMap.get(licKey) || 0) + 1);

    if (rec.city) {
      citiesSet.add(`${rec.city.toLowerCase()}|${rec.state || ''}`);
    }
  }

  const metros = [...metroMap.values()].sort((a, b) => textCollator.compare(a.name, b.name));
  const licenseTypes = [...licenseMap.entries()]
    .map(([label, count]) => ({ value: label, label, count }))
    .sort((a, b) => b.count - a.count || textCollator.compare(a.label, b.label));

  return {
    metros,
    licenseTypes,
    uniqueCitiesCount: citiesSet.size,
  };
}
