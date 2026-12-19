/**
 * Map Intelligence & Territory Planning Engine (Milestone 3).
 * Pure ES module (zero DOM dependencies, unit-testable in Node).
 *
 * Data Governance:
 *   - Observed parcel geometry (`precision: 'exact'`, `isInferred: false`) is used
 *     whenever present on the administrative SourceRecord (e.g. City of Philadelphia L&I `the_geom`).
 *   - When public feeds provide only block-level streets / ZIP / city (e.g. PourWire public tier),
 *     coordinates are resolved from verified ZIP/city/metro centroids and explicitly tagged
 *     `isInferred: true` with `evidence[]`.
 */

import { hashKey } from './records.js';

export const METRO_CENTROIDS = {
  'new-york': { lat: 40.7128, lng: -74.006, zoom: 11, label: 'New York City, NY' },
  philadelphia: { lat: 39.9526, lng: -75.1652, zoom: 12, label: 'Philadelphia, PA' },
  'los-angeles': { lat: 34.0522, lng: -118.2437, zoom: 10, label: 'Los Angeles, CA' },
  houston: { lat: 29.7604, lng: -95.3698, zoom: 10, label: 'Houston, TX' },
  'dallas-fort-worth': { lat: 32.7767, lng: -96.797, zoom: 10, label: 'Dallas–Fort Worth, TX' },
  austin: { lat: 30.2672, lng: -97.7431, zoom: 11, label: 'Austin, TX' },
  miami: { lat: 25.7617, lng: -80.1918, zoom: 10, label: 'Miami–Fort Lauderdale, FL' },
  phoenix: { lat: 33.4484, lng: -112.074, zoom: 10, label: 'Phoenix, AZ' },
  'chicago-suburbs': { lat: 41.8781, lng: -87.9298, zoom: 10, label: 'Chicago Suburbs, IL' },
};

// Verified city / borough / suburb centroids across the 9 active US metros
const CITY_CENTROIDS = {
  // NYC Metro
  'manhattan|ny': [40.7831, -73.9712],
  'new york|ny': [40.758, -73.9855],
  'brooklyn|ny': [40.6782, -73.9442],
  'queens|ny': [40.7282, -73.7949],
  'bronx|ny': [40.8448, -73.8648],
  'staten island|ny': [40.5795, -74.1502],
  'flushing|ny': [40.7675, -73.8331],
  'long island city|ny': [40.7447, -73.9485],
  'astoria|ny': [40.7644, -73.9235],
  'ridgewood|ny': [40.7044, -73.9018],
  'jamaica|ny': [40.7027, -73.789],
  'ozone park|ny': [40.6794, -73.8507],
  'forest hills|ny': [40.7181, -73.8448],
  'bayside|ny': [40.7686, -73.7771],
  // Philadelphia
  'philadelphia|pa': [39.9526, -75.1652],
  // Los Angeles Metro
  'los angeles|ca': [34.0522, -118.2437],
  'west hollywood|ca': [34.09, -118.3617],
  'beverly hills|ca': [34.0736, -118.4004],
  'santa monica|ca': [34.0195, -118.4912],
  'marina del rey|ca': [33.9803, -118.4517],
  'pasadena|ca': [34.1478, -118.1445],
  'glendale|ca': [34.1425, -118.2551],
  'burbank|ca': [34.1808, -118.309],
  'culver city|ca': [34.0211, -118.3965],
  'long beach|ca': [33.7701, -118.1937],
  'torrance|ca': [33.8358, -118.3406],
  'north hollywood|ca': [34.1722, -118.379],
  'northridge|ca': [34.2381, -118.5301],
  'santa clarita|ca': [34.3917, -118.5426],
  'inglewood|ca': [33.9617, -118.3531],
  'el monte|ca': [34.0686, -118.0276],
  'south el monte|ca': [34.0519, -118.0467],
  'alhambra|ca': [34.0953, -118.127],
  'arcadia|ca': [34.1397, -118.0353],
  'downey|ca': [33.9401, -118.1332],
  'pomona|ca': [34.0551, -117.75],
  'van nuys|ca': [34.1899, -118.4514],
  'sherman oaks|ca': [34.1508, -118.449],
  'encino|ca': [34.1592, -118.5012],
  // Houston Metro
  'houston|tx': [29.7604, -95.3698],
  'katy|tx': [29.7858, -95.8245],
  'sugar land|tx': [29.6197, -95.6349],
  'the woodlands|tx': [30.1658, -95.4613],
  'spring|tx': [30.0799, -95.4172],
  'pearland|tx': [29.5636, -95.286],
  'pasadena|tx': [29.6911, -95.2091],
  'cypress|tx': [29.9691, -95.6972],
  'humble|tx': [29.9988, -95.2622],
  'baytown|tx': [29.7355, -94.9774],
  'channelview|tx': [29.776, -95.1146],
  'league city|tx': [29.5075, -95.0949],
  'conroe|tx': [30.3119, -95.4561],
  'new caney|tx': [30.1558, -95.1888],
  'missouri city|tx': [29.6186, -95.5377],
  'richmond|tx': [29.5822, -95.7608],
  // Dallas–Fort Worth Metro
  'dallas|tx': [32.7767, -96.797],
  'fort worth|tx': [32.7555, -97.3308],
  'arlington|tx': [32.7357, -97.1081],
  'plano|tx': [33.0198, -96.6989],
  'irving|tx': [32.814, -96.9489],
  'frisco|tx': [33.1507, -96.8236],
  'mckinney|tx': [33.1972, -96.6398],
  'garland|tx': [32.9126, -96.6389],
  'richardson|tx': [32.9483, -96.7299],
  'addison|tx': [32.9618, -96.8292],
  'denton|tx': [33.2148, -97.1331],
  'grapevine|tx': [32.9343, -97.0781],
  'southlake|tx': [32.9412, -97.1342],
  'lewisville|tx': [33.0462, -96.9942],
  'carrollton|tx': [32.9756, -96.8899],
  'little elm|tx': [33.1626, -96.9375],
  'highland village|tx': [33.0918, -97.0467],
  'euless|tx': [32.8371, -97.082],
  'bedford|tx': [32.844, -97.1431],
  'coppell|tx': [32.9546, -97.015],
  'corinth|tx': [33.1476, -97.0642],
  'allen|tx': [33.1032, -96.6706],
  'mesquite|tx': [32.7668, -96.5992],
  'grand prairie|tx': [32.7459, -96.9978],
  // Austin Metro
  'austin|tx': [30.2672, -97.7431],
  'round rock|tx': [30.5083, -97.6789],
  'cedar park|tx': [30.5052, -97.8203],
  'pflugerville|tx': [30.4394, -97.62],
  'georgetown|tx': [30.6333, -97.6772],
  'leander|tx': [30.5788, -97.8531],
  'kyle|tx': [29.9891, -97.8772],
  'san marcos|tx': [29.8833, -97.9414],
  'lakeway|tx': [30.3638, -97.9795],
  'dripping springs|tx': [30.1902, -98.0867],
  // Miami–Fort Lauderdale Metro
  'miami|fl': [25.7617, -80.1918],
  'miami beach|fl': [25.7907, -80.13],
  'fort lauderdale|fl': [26.1224, -80.1373],
  'coral gables|fl': [25.7215, -80.2684],
  'doral|fl': [25.8195, -80.3553],
  'hialeah|fl': [25.8576, -80.2781],
  'hollywood|fl': [26.0112, -80.1495],
  'pembroke pines|fl': [26.0078, -80.2963],
  'plantation|fl': [26.1276, -80.2331],
  'boca raton|fl': [26.3683, -80.1289],
  'west palm beach|fl': [26.7153, -80.0534],
  'aventura|fl': [25.9565, -80.1392],
  'sweetwater|fl': [25.7634, -80.3731],
  'homestead|fl': [25.4687, -80.4776],
  'sunrise|fl': [26.167, -80.2566],
  'deerfield beach|fl': [26.3184, -80.0998],
  'pompano beach|fl': [26.2379, -80.1248],
  'weston|fl': [26.1004, -80.3998],
  'davie|fl': [26.0765, -80.2521],
  'coconut creek|fl': [26.2517, -80.1789],
  'miramar|fl': [25.9861, -80.3036],
  // Phoenix Metro
  'phoenix|az': [33.4484, -112.074],
  'scottsdale|az': [33.4942, -111.9261],
  'tempe|az': [33.4255, -111.94],
  'mesa|az': [33.4152, -111.8315],
  'chandler|az': [33.3062, -111.8413],
  'gilbert|az': [33.3528, -111.789],
  'glendale|az': [33.5387, -112.186],
  'peoria|az': [33.5806, -112.2374],
  'surprise|az': [33.6292, -112.3679],
  'goodyear|az': [33.4353, -112.3577],
  'avondale|az': [33.4356, -112.3496],
  // Chicago Suburbs
  'evanston|il': [42.0451, -87.6877],
  'naperville|il': [41.7508, -88.1535],
  'schaumburg|il': [42.0334, -88.0834],
  'oak park|il': [41.885, -87.7845],
  'skokie|il': [42.0324, -87.7416],
  'northbrook|il': [42.1275, -87.829],
  'glencoe|il': [42.135, -87.7581],
  'glendale heights|il': [41.9203, -88.0798],
  'worth|il': [41.6892, -87.797],
  'west chicago|il': [41.8848, -88.204],
  'aurora|il': [41.7606, -88.3201],
  'joliet|il': [41.525, -88.0817],
  'arlington heights|il': [42.0884, -87.9806],
  'des plaines|il': [42.0334, -87.8834],
  'elmhurst|il': [41.8995, -87.9403],
  'wheaton|il': [41.8661, -88.107],
  'downers grove|il': [41.8089, -88.0112],
  'lombard|il': [41.88, -88.0078],
  'orland park|il': [41.6303, -87.8539],
  'tinley park|il': [41.5731, -87.7933],
  'waukegan|il': [42.3636, -87.8448],
  'oak brook|il': [41.8328, -87.929],
  'palatine|il': [42.1103, -88.0342],
  'highland park|il': [42.1817, -87.8003],
};

// Verified neighborhood-level ZIP centroids for dense urban hubs (Philadelphia & NYC)
const ZIP_CENTROIDS = {
  // Philadelphia ZIPs (fallback if a future L&I row lacks the_geom)
  '19102': [39.9529, -75.166],
  '19103': [39.9519, -75.1743],
  '19104': [39.9587, -75.1966],
  '19106': [39.9502, -75.1476],
  '19107': [39.9509, -75.1586],
  '19122': [39.9765, -75.1449],
  '19123': [39.9647, -75.1496],
  '19125': [39.9776, -75.1286],
  '19127': [40.0268, -75.2229],
  '19128': [40.0445, -75.2266],
  '19130': [39.968, -75.175],
  '19145': [39.9219, -75.1818],
  '19146': [39.9396, -75.1782],
  '19147': [39.9367, -75.1544],
  '19148': [39.9182, -75.1546],
  // NYC high-density ZIPs
  '10001': [40.7506, -73.9972],
  '10002': [40.7157, -73.9863],
  '10003': [40.7317, -73.9892],
  '10004': [40.6886, -74.0182],
  '10005': [40.7061, -74.0088],
  '10007': [40.7135, -74.0079],
  '10011': [40.742, -74.0005],
  '10012': [40.7255, -73.9983],
  '10013': [40.72, -74.0048],
  '10014': [40.7339, -74.0054],
  '10016': [40.7453, -73.9781],
  '10017': [40.7523, -73.9726],
  '10018': [40.7553, -73.9933],
  '10019': [40.7654, -73.9858],
  '10021': [40.7692, -73.9585],
  '10022': [40.7586, -73.9678],
  '10023': [40.7764, -73.9827],
  '10024': [40.7864, -73.9752],
  '10025': [40.798, -73.9665],
  '10027': [40.8116, -73.9536],
  '10028': [40.7764, -73.9532],
  '10036': [40.759, -73.9896],
  '11201': [40.6939, -73.9894],
  '11211': [40.712, -73.9539],
  '11215': [40.6673, -73.985],
  '11217': [40.6828, -73.9786],
  '11222': [40.7285, -73.9499],
  '11238': [40.6789, -73.9632],
  '11101': [40.7447, -73.9345],
  '11102': [40.7717, -73.9255],
  '11103': [40.7623, -73.9143],
};

/**
 * Small deterministic visual jitter (~150–400m) for inferred centroid points ONLY
 * so overlapping ZIP/city records remain individually inspectable when zoomed in,
 * without ever altering exact observed parcel coordinates.
 */
function deterministicCentroidSpread(seed, lat, lng, radiusDeg = 0.004) {
  const h1 = parseInt(hashKey(`${seed}:a`).slice(0, 6), 36);
  const h2 = parseInt(hashKey(`${seed}:b`).slice(0, 6), 36);
  const angle = ((h1 % 3600) / 3600) * Math.PI * 2;
  const dist = (0.25 + ((h2 % 750) / 1000)) * radiusDeg;
  return {
    lat: Number((lat + Math.cos(angle) * dist).toFixed(6)),
    lng: Number((lng + Math.sin(angle) * dist).toFixed(6)),
  };
}

/**
 * Resolve a CommercialLead's coordinates with strict governance metadata.
 * Never claims an inferred centroid is an exact parcel coordinate.
 */
export function resolveLeadGeo(lead) {
  // 1. Observed exact parcel geometry from source (e.g. City of Philadelphia L&I the_geom)
  const observedRecord = (lead.sourceRecords || []).find(
    (sr) => Number.isFinite(sr.observedLat) && Number.isFinite(sr.observedLng)
  );
  if (observedRecord) {
    return {
      lat: observedRecord.observedLat,
      lng: observedRecord.observedLng,
      precision: 'exact',
      precisionLabel: 'Exact Parcel (Observed)',
      isInferred: false,
      evidence: [`Observed parcel geometry from ${observedRecord.sourceName}`],
    };
  }

  if (Number.isFinite(lead.observedLat) && Number.isFinite(lead.observedLng)) {
    return {
      lat: lead.observedLat,
      lng: lead.observedLng,
      precision: 'exact',
      precisionLabel: 'Exact Parcel (Observed)',
      isInferred: false,
      evidence: [`Observed coordinates from ${lead.source || 'source record'}`],
    };
  }

  // 2. Verified ZIP centroid (inferred)
  const zip5 = typeof lead.zip === 'string' ? lead.zip.trim().slice(0, 5) : '';
  if (zip5 && ZIP_CENTROIDS[zip5]) {
    const [baseLat, baseLng] = ZIP_CENTROIDS[zip5];
    const spread = deterministicCentroidSpread(lead.id || zip5, baseLat, baseLng, 0.0045);
    return {
      lat: spread.lat,
      lng: spread.lng,
      precision: 'zip_centroid',
      precisionLabel: `ZIP ${zip5} Centroid (Inferred)`,
      isInferred: true,
      evidence: [`Inferred from ZIP ${zip5} centroid — exact street geometry not provided in public filing`],
    };
  }

  // 3. Verified city / borough centroid (inferred)
  const cityKey = `${String(lead.city || '').trim().toLowerCase()}|${String(lead.state || '').trim().toLowerCase()}`;
  if (CITY_CENTROIDS[cityKey]) {
    const [baseLat, baseLng] = CITY_CENTROIDS[cityKey];
    const spread = deterministicCentroidSpread(lead.id || cityKey, baseLat, baseLng, 0.012);
    return {
      lat: spread.lat,
      lng: spread.lng,
      precision: 'city_centroid',
      precisionLabel: 'City Centroid (Inferred)',
      isInferred: true,
      evidence: [`Inferred from ${lead.city}, ${lead.state} city centroid — exact street geometry not provided`],
    };
  }

  // 4. Metro area hub centroid (inferred)
  const metro = METRO_CENTROIDS[lead.metro];
  if (metro) {
    const spread = deterministicCentroidSpread(lead.id || lead.metro, metro.lat, metro.lng, 0.025);
    return {
      lat: spread.lat,
      lng: spread.lng,
      precision: 'metro_centroid',
      precisionLabel: 'Metro Area Centroid (Inferred)',
      isInferred: true,
      evidence: [`Inferred from ${metro.label} metro centroid — city/ZIP centroid unavailable`],
    };
  }

  return null;
}

/**
 * Check whether a geo coordinate lies inside a geographic bounding box.
 */
export function isPointInBounds(geo, bounds) {
  if (!bounds) return true;
  if (!geo || !Number.isFinite(geo.lat) || !Number.isFinite(geo.lng)) return false;
  return (
    geo.lat <= bounds.north &&
    geo.lat >= bounds.south &&
    geo.lng <= bounds.east &&
    geo.lng >= bounds.west
  );
}

/**
 * Filter an array of leads to those inside a territory bounding box.
 */
export function filterLeadsByBounds(leads, bounds) {
  if (!bounds || !Array.isArray(leads)) return Array.isArray(leads) ? leads : [];
  return leads.filter((lead) => isPointInBounds(lead?.geo, bounds));
}

/**
 * Fast zoom-aware spatial grid clustering for map markers.
 */
export function clusterLeadsByGrid(leads, zoom = 11) {
  const safeLeads = (leads || []).filter((l) => l?.geo && Number.isFinite(l.geo.lat) && Number.isFinite(l.geo.lng));
  if (zoom >= 14) {
    return safeLeads.map((lead) => ({
      id: lead.id,
      isCluster: false,
      lat: lead.geo.lat,
      lng: lead.geo.lng,
      count: 1,
      hotCount: (lead.leadScore || 0) >= 75 ? 1 : 0,
      avgScore: lead.leadScore || 0,
      exactCount: lead.geo.precision === 'exact' ? 1 : 0,
      leads: [lead],
    }));
  }

  // Adaptive degree grid size by zoom level
  const cellSize = zoom <= 5 ? 2.2 : zoom <= 7 ? 0.6 : zoom <= 9 ? 0.16 : zoom <= 11 ? 0.045 : 0.016;
  const buckets = new Map();

  for (const lead of safeLeads) {
    const row = Math.floor(lead.geo.lat / cellSize);
    const col = Math.floor(lead.geo.lng / cellSize);
    const key = `${row}:${col}`;
    const list = buckets.get(key) || [];
    list.push(lead);
    buckets.set(key, list);
  }

  const clusters = [];
  for (const [key, group] of buckets.entries()) {
    const count = group.length;
    const lat = group.reduce((s, l) => s + l.geo.lat, 0) / count;
    const lng = group.reduce((s, l) => s + l.geo.lng, 0) / count;
    const hotCount = group.filter((l) => (l.leadScore || 0) >= 75).length;
    const avgScore = Math.round(group.reduce((s, l) => s + (l.leadScore || 0), 0) / count);
    const exactCount = group.filter((l) => l.geo.precision === 'exact').length;

    clusters.push({
      id: count === 1 ? group[0].id : `cluster_${key}`,
      isCluster: count > 1,
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      count,
      hotCount,
      avgScore,
      exactCount,
      leads: group,
    });
  }

  return clusters;
}

/**
 * Aggregate neighborhood / ZIP hotspots for the Neighborhood Heat layer and Hotspot sidebar.
 */
export function computeNeighborhoodHeat(leads, maxHotspots = 18) {
  const safeLeads = (leads || []).filter((l) => l?.geo && Number.isFinite(l.geo.lat) && Number.isFinite(l.geo.lng));
  const groups = new Map();

  for (const lead of safeLeads) {
    const zip5 = typeof lead.zip === 'string' && lead.zip.trim().length >= 5 ? lead.zip.trim().slice(0, 5) : '';
    const key = zip5 ? `${lead.city}|${lead.state}|${zip5}` : `${lead.city}|${lead.state}`;
    const label = zip5 ? `${lead.city}, ${lead.state} (${zip5})` : `${lead.city}, ${lead.state}`;
    const bucket = groups.get(key) || { id: key, label, city: lead.city, state: lead.state, zip: zip5 || null, leads: [] };
    bucket.leads.push(lead);
    groups.set(key, bucket);
  }

  const list = [...groups.values()].map((b) => {
    const count = b.leads.length;
    const lat = b.leads.reduce((s, l) => s + l.geo.lat, 0) / count;
    const lng = b.leads.reduce((s, l) => s + l.geo.lng, 0) / count;
    const hotCount = b.leads.filter((l) => (l.leadScore || 0) >= 75).length;
    const avgScore = Math.round(b.leads.reduce((s, l) => s + (l.leadScore || 0), 0) / count);
    return {
      id: b.id,
      label: b.label,
      city: b.city,
      state: b.state,
      zip: b.zip,
      lat: Number(lat.toFixed(5)),
      lng: Number(lng.toFixed(5)),
      count,
      hotCount,
      avgScore,
    };
  });

  list.sort((a, b) => b.count - a.count || b.hotCount - a.hotCount || b.avgScore - a.avgScore);
  const maxCount = list[0]?.count || 1;
  return list.slice(0, maxHotspots).map((item) => ({
    ...item,
    intensity: Number(Math.max(0.2, Math.min(1, item.count / maxCount)).toFixed(2)),
  }));
}

/**
 * Evaluate saved territory alerts against the live lead dataset.
 */
export function evaluateTerritoryAlerts(leads, savedTerritories = []) {
  const safeLeads = Array.isArray(leads) ? leads : [];
  return (savedTerritories || []).map((territory) => {
    const matched = safeLeads.filter((lead) => {
      if (!isPointInBounds(lead?.geo, territory.bounds)) return false;
      if (territory.minScore && (lead.leadScore || 0) < territory.minScore) return false;
      if (territory.licenseType && territory.licenseType !== 'all' && lead.licenseType !== territory.licenseType) {
        return false;
      }
      return true;
    });
    const hotCount = matched.filter((l) => (l.leadScore || 0) >= 75).length;
    return {
      ...territory,
      matchCount: matched.length,
      hotCount,
    };
  });
}

/**
 * Format bounding box into concise coordinate summary string.
 */
export function formatBoundsSummary(bounds) {
  if (!bounds) return '';
  return `${bounds.south.toFixed(2)}°–${bounds.north.toFixed(2)}°N, ${bounds.west.toFixed(2)}°–${bounds.east.toFixed(2)}°E`;
}
