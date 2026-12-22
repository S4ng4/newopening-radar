/**
 * Interactive Map Intelligence Controller (Milestone 3).
 *
 * Wraps Leaflet (`window.L`) with graceful degradation when offline:
 *   - Light/Dark CartoDB basemaps synced automatically with color-scheme
 *   - Zoom-aware score-colored clustering (`clusterLeadsByGrid`)
 *   - Observed exact parcel vs. inferred centroid visual differentiation
 *   - Neighborhood heat circle overlay (`computeNeighborhoodHeat`)
 *   - Active territory bounding-box overlay + metro/hotspot navigation
 */

import {
  METRO_CENTROIDS,
  clusterLeadsByGrid,
  computeNeighborhoodHeat,
} from './geo.js';

const TILE_LAYERS = {
  light: {
    base: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    ref: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
  },
  dark: {
    base: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    ref: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
  },
};

const TILE_ATTRIBUTION = 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap';

const US_DEFAULT_CENTER = [38.5, -95.8];
const US_DEFAULT_ZOOM = 4;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function scoreToneKey(scoreTier, score) {
  const n = Number(score);
  if (scoreTier === 'High-Priority' || scoreTier === 'Hot' || n >= 80) return 'hot';
  if (scoreTier === 'Potential' || scoreTier === 'Warm' || n >= 60) return 'warm';
  return 'monitor';
}

function buildLeadPopupHtml(lead) {
  const tier = scoreToneKey(lead.scoreTier, lead.leadScore);
  const precisionText = lead.geo?.isInferred
    ? `${lead.geo.precisionLabel}`
    : 'Exact Parcel (Observed)';
  const precisionCls = lead.geo?.isInferred ? 'map-pop-inferred' : 'map-pop-exact';
  const confidenceLabel = lead.enrichment?.signalConfidence?.label || 'Administrative Filing';

  return `
    <div class="map-popup">
      <div class="map-popup-head">
        <span class="map-popup-score score-${escapeHtml(tier)}">${lead.leadScore ?? '—'}</span>
        <strong class="map-popup-title">${escapeHtml(lead.businessName)}</strong>
      </div>
      <div class="map-popup-addr">${escapeHtml(lead.address)} · ${escapeHtml(lead.city)}, ${escapeHtml(lead.state)}</div>
      <div class="map-popup-tags">
        <span class="map-popup-chip">${escapeHtml(lead.licenseType)}</span>
        <span class="map-popup-chip ${precisionCls}">${escapeHtml(precisionText)}</span>
        <span class="map-popup-chip">${escapeHtml(confidenceLabel)}</span>
      </div>
      <div class="map-popup-footer">
        <span class="map-popup-date">${escapeHtml(lead.enrichment?.freshness?.filedLabel || `Filed: ${lead.filingDate || 'N/A'}`)}</span>
        <button type="button" class="map-popup-btn" data-map-open-lead="${escapeHtml(lead.id)}">Open Lead &amp; CRM →</button>
      </div>
    </div>
  `;
}

export function createMapController({ container, onSelectLead, onViewportChange } = {}) {
  let map = null;
  let baseTileLayer = null;
  let refTileLayer = null;
  let markersLayer = null;
  let heatLayer = null;
  let boundsRect = null;
  let currentScheme = 'light';
  let lastRenderState = {
    leads: [],
    showClusters: true,
    showHeat: false,
    activeBounds: null,
    activeLeadId: null,
  };

  function hasLeaflet() {
    return typeof window !== 'undefined' && typeof window.L !== 'undefined';
  }

  function attachTileLayers(scheme) {
    if (!map || !hasLeaflet()) return;
    const L = window.L;
    if (baseTileLayer) map.removeLayer(baseTileLayer);
    if (refTileLayer) map.removeLayer(refTileLayer);

    const cfg = TILE_LAYERS[scheme === 'dark' ? 'dark' : 'light'];
    baseTileLayer = L.tileLayer(cfg.base, {
      attribution: TILE_ATTRIBUTION,
      maxNativeZoom: 16,
      maxZoom: 18,
    }).addTo(map);
    refTileLayer = L.tileLayer(cfg.ref, {
      maxNativeZoom: 16,
      maxZoom: 18,
      opacity: 0.9,
      interactive: false,
    }).addTo(map);
    refTileLayer.bringToBack();
    baseTileLayer.bringToBack();
  }

  function renderOfflineNotice() {
    if (!container) return;
    container.innerHTML = `
      <div class="map-fallback-notice">
        <strong>Interactive map tiles unavailable offline</strong>
        <p>Table, filters, territory presets, and CSV export remain fully operational.</p>
      </div>
    `;
  }

  function init(initialScheme = 'light') {
    if (map) return true;
    if (!container) return false;
    if (!hasLeaflet()) {
      renderOfflineNotice();
      return false;
    }

    const L = window.L;
    container.innerHTML = '';

    map = L.map(container, {
      center: US_DEFAULT_CENTER,
      zoom: US_DEFAULT_ZOOM,
      minZoom: 3,
      maxZoom: 18,
      zoomControl: true,
      preferCanvas: true,
    });

    currentScheme = initialScheme === 'dark' ? 'dark' : 'light';
    attachTileLayers(currentScheme);

    heatLayer = L.layerGroup().addTo(map);
    markersLayer = L.layerGroup().addTo(map);

    map.on('zoomend', () => {
      renderMarkersOnly();
      if (typeof onViewportChange === 'function') {
        onViewportChange(getCurrentBounds(), map.getZoom());
      }
    });

    map.on('moveend', () => {
      if (typeof onViewportChange === 'function') {
        onViewportChange(getCurrentBounds(), map.getZoom());
      }
    });

    // Delegate click on "Open Lead & CRM" inside Leaflet popups
    container.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-map-open-lead]');
      if (btn && typeof onSelectLead === 'function') {
        e.preventDefault();
        e.stopPropagation();
        onSelectLead(btn.dataset.mapOpenLead);
      }
    });

    return true;
  }

  function syncTheme(scheme) {
    const target = scheme === 'dark' ? 'dark' : 'light';
    if (target === currentScheme && baseTileLayer) return;
    currentScheme = target;
    attachTileLayers(currentScheme);
    renderBoundsRect();
  }

  function renderHeatOnly() {
    if (!map || !heatLayer || !hasLeaflet()) return;
    const L = window.L;
    heatLayer.clearLayers();
    if (!lastRenderState.showHeat) return;

    const hotspots = computeNeighborhoodHeat(lastRenderState.leads, 24);
    for (const spot of hotspots) {
      const baseRadius = 750 + spot.intensity * 2600;
      const fillColor = spot.hotCount > 0 ? '#FF647C' : '#FFBF69';

      // Outer density halo
      L.circle([spot.lat, spot.lng], {
        radius: baseRadius * 1.45,
        stroke: false,
        fillColor,
        fillOpacity: 0.1 + spot.intensity * 0.14,
        interactive: false,
      }).addTo(heatLayer);

      // Inner density core with tooltip
      const core = L.circle([spot.lat, spot.lng], {
        radius: baseRadius * 0.65,
        color: fillColor,
        weight: 1,
        opacity: 0.45,
        fillColor,
        fillOpacity: 0.22 + spot.intensity * 0.22,
      });
      core.bindTooltip(
        `<strong>${escapeHtml(spot.label)}</strong><br/>${spot.count} leads · ${spot.hotCount} Hot · Avg ${spot.avgScore}/100`,
        { direction: 'top', sticky: true }
      );
      core.on('click', () => {
        map.flyTo([spot.lat, spot.lng], Math.max(map.getZoom(), 13), { duration: 0.5 });
      });
      core.addTo(heatLayer);
    }
  }

  function renderMarkersOnly() {
    if (!map || !markersLayer || !hasLeaflet()) return;
    const L = window.L;
    markersLayer.clearLayers();

    const { leads, showClusters, activeLeadId } = lastRenderState;
    if (!Array.isArray(leads) || leads.length === 0) return;

    const effectiveZoom = showClusters ? map.getZoom() : 16;
    const items = clusterLeadsByGrid(leads, effectiveZoom);

    for (const item of items) {
      if (item.isCluster) {
        const sizeCls = item.count >= 25 ? 'cluster-lg' : item.count >= 8 ? 'cluster-md' : 'cluster-sm';
        const toneCls = item.hotCount > 0 ? 'cluster-hot' : item.avgScore >= 60 ? 'cluster-warm' : 'cluster-monitor';
        const sizePx = item.count >= 25 ? 42 : item.count >= 8 ? 36 : 30;

        const icon = L.divIcon({
          className: `radar-cluster-icon ${sizeCls} ${toneCls}`,
          html: `<span>${item.count}</span>`,
          iconSize: [sizePx, sizePx],
          iconAnchor: [sizePx / 2, sizePx / 2],
        });

        const marker = L.marker([item.lat, item.lng], { icon });
        marker.bindTooltip(
          `<strong>${item.count} leads</strong> · ${item.hotCount} High-Priority · Avg ${item.avgScore}/100${item.exactCount > 0 ? `<br/>${item.exactCount} exact parcel` : ''}`,
          { direction: 'top' }
        );
        marker.on('click', () => {
          const coords = item.leads.map((l) => [l.geo.lat, l.geo.lng]);
          const groupBounds = L.latLngBounds(coords);
          if (groupBounds.isValid() && map.getZoom() < 13) {
            const targetZoom = Math.min(14, Math.max(map.getZoom() + 2, map.getBoundsZoom(groupBounds, false, [40, 40])));
            map.flyTo(groupBounds.getCenter(), targetZoom, { duration: 0.45 });
          } else {
            map.flyTo([item.lat, item.lng], Math.min(16, map.getZoom() + 2), { duration: 0.45 });
          }
        });
        marker.addTo(markersLayer);
      } else {
        const lead = item.leads[0];
        const tierCls = scoreToneKey(lead.scoreTier, lead.leadScore);
        const geoCls = lead.geo?.isInferred ? 'pin-inferred' : 'pin-exact';
        const selCls = lead.id === activeLeadId ? 'pin-selected' : '';

        const icon = L.divIcon({
          className: `radar-pin-icon pin-${tierCls} ${geoCls} ${selCls}`,
          html: `<span>${lead.leadScore ?? ''}</span>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });

        const marker = L.marker([item.lat, item.lng], { icon });
        marker.bindPopup(buildLeadPopupHtml(lead), {
          maxWidth: 280,
          minWidth: 220,
          className: 'radar-leaflet-popup',
        });
        marker.addTo(markersLayer);
      }
    }
  }

  function renderBoundsRect() {
    if (!map || !hasLeaflet()) return;
    const L = window.L;
    if (boundsRect) {
      map.removeLayer(boundsRect);
      boundsRect = null;
    }
    const b = lastRenderState.activeBounds;
    if (!b) return;
    const stroke = currentScheme === 'light' ? '#3F6B00' : '#C7F36B';
    boundsRect = L.rectangle(
      [
        [b.south, b.west],
        [b.north, b.east],
      ],
      {
        color: stroke,
        weight: 2,
        dashArray: '6 5',
        fillColor: '#C7F36B',
        fillOpacity: 0.09,
        interactive: false,
      }
    ).addTo(map);
  }

  function update(nextState = {}) {
    lastRenderState = { ...lastRenderState, ...nextState };
    if (!map) return;
    renderHeatOnly();
    renderMarkersOnly();
    renderBoundsRect();
  }

  function getCurrentBounds() {
    if (!map) return null;
    const b = map.getBounds();
    return {
      north: Number(b.getNorth().toFixed(5)),
      south: Number(b.getSouth().toFixed(5)),
      east: Number(b.getEast().toFixed(5)),
      west: Number(b.getWest().toFixed(5)),
    };
  }

  function flyToMetro(slug) {
    if (!map) return;
    if (!slug || slug === 'all') {
      map.flyTo(US_DEFAULT_CENTER, US_DEFAULT_ZOOM, { duration: 0.55 });
      return;
    }
    const hub = METRO_CENTROIDS[slug];
    if (hub) {
      map.flyTo([hub.lat, hub.lng], hub.zoom, { duration: 0.55 });
    }
  }

  function flyToPoint(lat, lng, zoom = 14) {
    if (!map || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    map.flyTo([lat, lng], zoom, { duration: 0.5 });
  }

  function fitToBounds(bounds) {
    if (!map || !bounds) return;
    map.fitBounds(
      [
        [bounds.south, bounds.west],
        [bounds.north, bounds.east],
      ],
      { padding: [24, 24], maxZoom: 15, animate: true }
    );
  }

  function invalidateSize() {
    if (!map) return;
    setTimeout(() => {
      if (map) map.invalidateSize({ animate: false });
    }, 60);
  }

  return {
    init,
    syncTheme,
    update,
    getCurrentBounds,
    flyToMetro,
    flyToPoint,
    fitToBounds,
    invalidateSize,
    isReady: () => Boolean(map),
  };
}
