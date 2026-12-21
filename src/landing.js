/**
 * New Opening Radar — Standalone Horizontal Radar Sweep Landing Controller.
 *
 * - Converts vertical scroll into horizontal 360° radar sweep across 5 sectors on desktop
 *   (powered by native CSS Scroll-Driven Animations with compositor JS fallback).
 * - Drives live azimuth degree telemetry (000° -> 360°), sweeping laser readout,
 *   sector navigation jumps, keyboard/trackpad support, and the 7-day refreshed
 *   3-openings-per-city live demo.
 * - Zero links to the main app; only Google Maps per card and #request-sample form.
 */

const DEMO_JSON_URL = './assets/landing/weekly-demo.json';
const SAMPLE_REQUEST_EMAIL = 'Asangalli01@gmail.com';
const SECTOR_COUNT = 5;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateShort(iso) {
  if (!iso) return 'N/A';
  const ts = iso.length === 10 ? Date.parse(`${iso}T00:00:00Z`) : Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(ts));
}

function formatCountdownToNextRefresh(nextIso) {
  const nextTs = Date.parse(nextIso || '');
  if (!Number.isFinite(nextTs)) return '7-day cycle';
  const diffMs = nextTs - Date.now();
  if (diffMs <= 0) return 'Refresh due';
  const totalHours = Math.ceil(diffMs / (60 * 60 * 1000));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return days > 0 ? `Next refresh ${days}d ${hours}h` : `Next refresh ${hours}h`;
}

function tierClass(tier) {
  if (tier === 'Hot') return 'tier-hot';
  if (tier === 'Warm') return 'tier-warm';
  return 'tier-monitor';
}

function initRadarSweep() {
  const track = document.getElementById('radar-track');
  const laserBeam = document.getElementById('radar-laser-beam');
  const laserTag = document.getElementById('laser-tag');
  const azimuthNeedle = document.getElementById('azimuth-needle');
  const azimuthReadout = document.getElementById('azimuth-readout');
  const reticleBeam = document.getElementById('hero-reticle-beam');
  const backdropSweep = document.getElementById('radar-backdrop-sweep');
  const scaleFill = document.getElementById('hud-scale-fill');
  const sectorCountEl = document.getElementById('hud-sector-count');
  const prevBtn = document.getElementById('hud-prev');
  const nextBtn = document.getElementById('hud-next');

  const panels = [...document.querySelectorAll('.radar-panel')];
  const navLinks = [...document.querySelectorAll('.sector-link')];
  const hudTicks = [...document.querySelectorAll('.hud-tick')];

  const reducedMotionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
  const desktopMq = window.matchMedia('(min-width: 960px)');
  const nativeScrollTimeline = CSS.supports('(animation-timeline: scroll()) and (animation-range: 0% 100%)');

  let activeSector = 0;
  let rafId = 0;

  function isHorizontalMode() {
    return desktopMq.matches && !reducedMotionMq.matches;
  }

  function getProgress() {
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    return Math.min(1, Math.max(0, window.scrollY / maxScroll));
  }

  function setActiveSector(idx) {
    const clamped = Math.max(0, Math.min(SECTOR_COUNT - 1, idx));
    activeSector = clamped;

    navLinks.forEach((el) => {
      el.classList.toggle('is-active', Number(el.dataset.sectorJump) === clamped);
    });
    hudTicks.forEach((el) => {
      el.classList.toggle('is-active', Number(el.dataset.sectorJump) === clamped);
    });
    if (sectorCountEl) {
      sectorCountEl.textContent = `0${clamped + 1} / 0${SECTOR_COUNT}`;
    }
  }

  function syncTelemetry() {
    rafId = 0;
    const progress = getProgress();
    const deg = Math.round(progress * 360);
    const degLabel = `${String(deg).padStart(3, '0')}°`;

    if (azimuthReadout) azimuthReadout.textContent = degLabel;
    if (laserTag) laserTag.textContent = degLabel;

    // Determine active sector based on horizontal progress or vertical viewport
    if (isHorizontalMode()) {
      const sectorIdx = Math.round(progress * (SECTOR_COUNT - 1));
      setActiveSector(sectorIdx);
    } else {
      const midY = window.innerHeight * 0.35;
      let closest = 0;
      let bestDist = Infinity;
      panels.forEach((panel, i) => {
        const rect = panel.getBoundingClientRect();
        const dist = Math.abs(rect.top - midY);
        if (dist < bestDist) {
          bestDist = dist;
          closest = i;
        }
      });
      setActiveSector(closest);
    }

    // Compositor JS fallback when native CSS Scroll-Driven Animations are unavailable
    if (!nativeScrollTimeline && !reducedMotionMq.matches) {
      const rot = `rotate(${(progress * 360).toFixed(2)}deg)`;
      if (azimuthNeedle) azimuthNeedle.style.transform = rot;
      if (reticleBeam) reticleBeam.style.transform = rot;
      if (backdropSweep) backdropSweep.style.transform = rot;

      if (laserBeam) {
        const xVw = 5 + progress * 92;
        laserBeam.style.transform = `translate3d(${xVw.toFixed(2)}vw, 0, 0)`;
      }

      if (isHorizontalMode()) {
        if (track) track.style.transform = `translate3d(${(-progress * 80).toFixed(3)}%, 0, 0)`;
        if (scaleFill) scaleFill.style.transform = `scaleX(${progress.toFixed(4)})`;
      } else if (track) {
        track.style.transform = '';
      }
    }
  }

  function scheduleSync() {
    if (!rafId) {
      rafId = window.requestAnimationFrame(syncTelemetry);
    }
  }

  function jumpToSector(idx) {
    const target = Math.max(0, Math.min(SECTOR_COUNT - 1, idx));
    const behavior = reducedMotionMq.matches ? 'auto' : 'smooth';

    if (isHorizontalMode()) {
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const y = (target / (SECTOR_COUNT - 1)) * maxScroll;
      window.scrollTo({ top: y, behavior });
    } else {
      const panel = panels[target];
      if (panel) {
        const y = panel.getBoundingClientRect().top + window.scrollY - 64;
        window.scrollTo({ top: Math.max(0, y), behavior });
      }
    }
  }

  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-sector-jump]');
    if (!trigger) return;
    const idx = Number(trigger.dataset.sectorJump);
    if (!Number.isFinite(idx)) return;
    e.preventDefault();
    jumpToSector(idx);
  });

  if (prevBtn) prevBtn.addEventListener('click', () => jumpToSector(activeSector - 1));
  if (nextBtn) nextBtn.addEventListener('click', () => jumpToSector(activeSector + 1));

  // Keyboard Left/Right sweeps horizontally between radar sectors on desktop
  document.addEventListener('keydown', (e) => {
    if (!isHorizontalMode()) return;
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (document.activeElement?.getAttribute('role') === 'tab') return;
    e.preventDefault();
    jumpToSector(activeSector + (e.key === 'ArrowRight' ? 1 : -1));
  });

  // Convert horizontal trackpad swipes seamlessly into runway travel on desktop
  window.addEventListener(
    'wheel',
    (e) => {
      if (!isHorizontalMode()) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 2) {
        window.scrollBy({ top: e.deltaX, behavior: 'auto' });
      }
    },
    { passive: true }
  );

  window.addEventListener('scroll', scheduleSync, { passive: true });
  window.addEventListener('resize', scheduleSync, { passive: true });
  desktopMq.addEventListener('change', scheduleSync);
  reducedMotionMq.addEventListener('change', scheduleSync);

  // Support direct hash cold-start (#live-demo, #scoring, #timeline, #request-sample)
  if (window.location.hash) {
    const targetId = window.location.hash.slice(1);
    const idx = panels.findIndex((p) => p.id === targetId || (targetId === 'governance' && p.id === 'timeline'));
    if (idx > 0) {
      window.setTimeout(() => jumpToSector(idx), 60);
    }
  }

  syncTelemetry();
}

function renderCityDemo(demoData, activeSlug) {
  const tabsEl = document.getElementById('demo-city-tabs');
  const gridEl = document.getElementById('demo-openings-grid');
  const cityTitleEl = document.getElementById('demo-city-title');
  const citySourceEl = document.getElementById('demo-city-source');
  const updatedEl = document.getElementById('demo-updated-meta');
  const countdownEl = document.getElementById('demo-refresh-countdown');

  const cities = Array.isArray(demoData?.cities) ? demoData.cities : [];
  if (cities.length === 0 || !tabsEl || !gridEl) return;

  const selected = cities.find((c) => c.slug === activeSlug) || cities[0];

  if (updatedEl) {
    updatedEl.textContent = `Updated ${formatDateShort(demoData.updatedAt)}`;
  }
  if (countdownEl) {
    countdownEl.textContent = formatCountdownToNextRefresh(demoData.nextUpdateAt);
  }

  tabsEl.innerHTML = cities
    .map((city) => {
      const isSelected = city.slug === selected.slug;
      return `
        <button
          type="button"
          role="tab"
          class="city-tab"
          id="tab-${escapeHtml(city.slug)}"
          data-city-slug="${escapeHtml(city.slug)}"
          aria-selected="${isSelected}"
          tabindex="${isSelected ? '0' : '-1'}"
        >
          <span>${escapeHtml(city.name)}</span>
          <span class="city-tab-state">${escapeHtml(city.state)}</span>
        </button>
      `;
    })
    .join('');

  if (cityTitleEl) {
    cityTitleEl.textContent = `${selected.name}, ${selected.state}`;
  }
  if (citySourceEl) {
    citySourceEl.textContent = `${selected.provider} · 3 newest`;
  }

  const reqCitySelect = document.getElementById('req-city');
  if (reqCitySelect) {
    const label = `${selected.name}, ${selected.state}`;
    const match = [...reqCitySelect.options].find((o) => o.value === label);
    if (match) reqCitySelect.value = label;
  }

  const cards = (selected.openings || []).slice(0, 3);
  gridEl.setAttribute('aria-labelledby', `tab-${selected.slug}`);
  gridEl.innerHTML = cards
    .map((item) => {
      const geoCls = item.geoIsInferred ? '' : 'is-exact';
      const geoLabel = item.geoIsInferred ? 'ZIP Centroid · Inf' : 'Exact Parcel';
      return `
        <article class="demo-card">
          <div class="demo-card-head">
            <span class="demo-score ${tierClass(item.scoreTier)}">${item.leadScore}/100 · ${escapeHtml(item.scoreTier)}</span>
            <time class="demo-date" datetime="${escapeHtml(item.filingDate || '')}">${escapeHtml(formatDateShort(item.filingDate))}</time>
          </div>
          <div>
            <h3 class="demo-venue">${escapeHtml(item.businessName)}</h3>
            <p class="demo-address">${escapeHtml(item.address)} · ${escapeHtml(item.city)}, ${escapeHtml(item.state)}</p>
          </div>
          <div class="demo-tags">
            <span class="signal-chip is-status">${escapeHtml(item.statusLabel)}</span>
            <span class="signal-chip">${escapeHtml(item.licenseType)} · Inf</span>
            <span class="signal-chip ${geoCls}">${escapeHtml(geoLabel)}</span>
          </div>
          <a class="demo-maps-link" href="${escapeHtml(item.mapsUrl)}" target="_blank" rel="noopener noreferrer">
            Google Maps <span aria-hidden="true">↗</span>
          </a>
        </article>
      `;
    })
    .join('');
}

async function initWeeklyDemo() {
  const embeddedEl = document.getElementById('weekly-demo-bootstrap');
  let demoData = null;

  if (embeddedEl?.textContent) {
    try {
      demoData = JSON.parse(embeddedEl.textContent);
    } catch {
      demoData = null;
    }
  }

  let activeSlug = 'philadelphia';
  if (demoData) {
    renderCityDemo(demoData, activeSlug);
  }

  try {
    const res = await fetch(DEMO_JSON_URL, { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const fresh = await res.json();
      if (fresh && Array.isArray(fresh.cities) && fresh.cities.length > 0) {
        demoData = fresh;
        renderCityDemo(demoData, activeSlug);
      }
    }
  } catch {
    // Keep offline fallback snapshot
  }

  const tabsEl = document.getElementById('demo-city-tabs');
  if (!tabsEl) return;

  tabsEl.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-city-slug]');
    if (!tab || !demoData) return;
    activeSlug = tab.dataset.citySlug;
    renderCityDemo(demoData, activeSlug);
  });

  tabsEl.addEventListener('keydown', (e) => {
    if (!demoData || !['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
    const tabs = [...tabsEl.querySelectorAll('[role="tab"]')];
    const currentIdx = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
    if (currentIdx < 0) return;

    e.preventDefault();
    let nextIdx = currentIdx;
    if (e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % tabs.length;
    if (e.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
    if (e.key === 'Home') nextIdx = 0;
    if (e.key === 'End') nextIdx = tabs.length - 1;

    const nextSlug = tabs[nextIdx].dataset.citySlug;
    activeSlug = nextSlug;
    renderCityDemo(demoData, nextSlug);
    document.getElementById(`tab-${nextSlug}`)?.focus();
  });
}

function initSampleRequestForm() {
  const form = document.getElementById('sample-request-form');
  const statusEl = document.getElementById('sample-form-status');
  if (!form || !statusEl) return;

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const city = document.getElementById('req-city')?.value?.trim() || '';
    const categoryEl = document.getElementById('req-category');
    const emailEl = document.getElementById('req-email');
    const category = categoryEl?.value?.trim() || '';
    const role = document.getElementById('req-role')?.value?.trim() || '';
    const teamSize = document.getElementById('req-team-size')?.value?.trim() || '';
    const currentMethod = document.getElementById('req-current-method')?.value?.trim() || '';
    const source = document.getElementById('req-source')?.value?.trim() || '';
    const company = document.getElementById('req-company')?.value?.trim() || 'Not provided';
    const email = emailEl?.value?.trim() || '';

    if (!category) {
      statusEl.classList.add('is-error');
      statusEl.textContent = 'Select your supplier category.';
      categoryEl?.focus();
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      statusEl.classList.add('is-error');
      statusEl.textContent = 'Enter a valid work email address.';
      emailEl?.focus();
      return;
    }

    statusEl.classList.remove('is-error');
    const subject = `[New Opening Radar] Sample Request — ${city} | ${category}`;
    const body = [
      'NEW OPENING RADAR — SAMPLE REQUEST & MARKETING PROFILE',
      '',
      '[TARGET MARKET]',
      `- City / Metro: ${city}`,
      `- Supplier Category: ${category}`,
      '',
      '[BUYER & TARGETING INSIGHTS]',
      `- Role: ${role}`,
      `- Sales Team Size: ${teamSize}`,
      `- Current Discovery Method: ${currentMethod}`,
      `- Acquisition Channel: ${source}`,
      '',
      '[CONTACT]',
      `- Company: ${company}`,
      `- Work Email: ${email}`,
      `- Submitted: ${new Date().toISOString()}`,
    ].join('\n');

    const mailtoUrl = `mailto:${SAMPLE_REQUEST_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

    statusEl.innerHTML = `
      <span>Ready for <strong>${escapeHtml(SAMPLE_REQUEST_EMAIL)}</strong>.</span>
      <a class="status-fallback-link" href="${escapeHtml(mailtoUrl)}">Open email draft ↗</a>
      <button type="button" class="status-copy-btn" id="copy-sample-request">Copy summary</button>
    `;

    const copyBtn = document.getElementById('copy-sample-request');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(`To: ${SAMPLE_REQUEST_EMAIL}\nSubject: ${subject}\n\n${body}`);
          copyBtn.textContent = 'Copied ✓';
        } catch {
          copyBtn.textContent = 'Copy unavailable';
        }
      });
    }

    window.location.href = mailtoUrl;
  });
}

initRadarSweep();
initWeeklyDemo();
initSampleRequestForm();
