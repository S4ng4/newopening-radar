/**
 * New Opening Radar — Standalone Concept-Test Landing Page Controller.
 *
 * - Loads weekly 7-day refreshed filings (`./assets/landing/weekly-demo.json`)
 *   showing 3 newest real filings per US metro across 9 supported cities.
 * - Zero links to the main app; only Google Maps per card and the
 *   on-page "Request a sample for your city" form (`#request-sample`).
 * - Provides Modern Web Guidance fallbacks for scroll progress & reveal animations.
 */

const DEMO_JSON_URL = './assets/landing/weekly-demo.json';
const SAMPLE_REQUEST_EMAIL = 'hello@newopeningradar.com';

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
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(ts));
}

function formatCountdownToNextRefresh(nextIso) {
  const nextTs = Date.parse(nextIso || '');
  if (!Number.isFinite(nextTs)) return 'Refreshed every 7 days';
  const diffMs = nextTs - Date.now();
  if (diffMs <= 0) return 'Weekly refresh scheduled shortly';
  const totalHours = Math.ceil(diffMs / (60 * 60 * 1000));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return days > 0 ? `Next refresh in ${days}d ${hours}h` : `Next refresh in ${hours}h`;
}

function tierClass(tier) {
  if (tier === 'Hot') return 'tier-hot';
  if (tier === 'Warm') return 'tier-warm';
  return 'tier-monitor';
}

function initScrollProgressFallback() {
  if (CSS.supports('animation-timeline: scroll()')) return;
  if (!window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return;
  const bar = document.getElementById('scroll-progress');
  if (!bar) return;

  const update = () => {
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const pct = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
    bar.style.transform = `scaleX(${pct})`;
  };
  window.addEventListener('scroll', update, { passive: true });
  update();
}

function initRevealFallback() {
  if (CSS.supports('(animation-timeline: view()) and (animation-range: entry)')) return;
  if (!window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return;
  const nodes = document.querySelectorAll('.reveal-card');
  if (nodes.length === 0 || !('IntersectionObserver' in window)) return;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-fallback-visible');
          observer.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.12 }
  );

  nodes.forEach((node) => {
    node.classList.add('is-fallback-hidden');
    observer.observe(node);
  });
}

function initCursorSpotlights() {
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  if (!window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return;

  document.addEventListener(
    'pointermove',
    (e) => {
      const card = e.target.closest('.spotlight-card');
      if (!card) return;
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
      card.style.setProperty('--my', `${e.clientY - rect.top}px`);
    },
    { passive: true }
  );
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
    updatedEl.textContent = `Updated ${formatDateShort(demoData.updatedAt)} · Next cycle ${formatDateShort(demoData.nextUpdateAt)}`;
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
    cityTitleEl.textContent = `${selected.name}, ${selected.state} — 3 Newest Filings`;
  }
  if (citySourceEl) {
    citySourceEl.textContent = `Source: ${selected.provider} · Refreshed every 7 days`;
  }

  // Sync the sample request city dropdown when a visitor picks a city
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
      const geoLabel = item.geoIsInferred ? 'Centroid · Inferred' : 'Exact Parcel · Observed';
      return `
        <article class="spotlight-card demo-card">
          <div class="demo-card-head">
            <span class="demo-score ${tierClass(item.scoreTier)}" title="Deterministic inferred commercial score">${item.leadScore}/100 · ${escapeHtml(item.scoreTier)}</span>
            <time class="demo-date" datetime="${escapeHtml(item.filingDate || '')}">Filed ${escapeHtml(formatDateShort(item.filingDate))}</time>
          </div>
          <div>
            <h3 class="demo-venue">${escapeHtml(item.businessName)}</h3>
            <p class="demo-address">${escapeHtml(item.address)} · ${escapeHtml(item.city)}, ${escapeHtml(item.state)}${item.zip ? ` ${escapeHtml(item.zip)}` : ''}</p>
          </div>
          <div class="demo-tags">
            <span class="signal-chip is-status">${escapeHtml(item.statusLabel)}</span>
            <span class="signal-chip" title="Inferred from administrative license code">${escapeHtml(item.licenseType)} · Inf</span>
            <span class="signal-chip ${geoCls}">${escapeHtml(geoLabel)}</span>
          </div>
          <div class="demo-card-meta">
            <span class="demo-source-line">${escapeHtml(item.sourceName)}</span>
            <a class="demo-maps-link" href="${escapeHtml(item.mapsUrl)}" target="_blank" rel="noopener noreferrer">
              View Location on Google Maps <span aria-hidden="true">↗</span>
            </a>
          </div>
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
    // Keep embedded fallback snapshot when opened offline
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
    const category = document.getElementById('req-category')?.value?.trim() || '';
    const email = document.getElementById('req-email')?.value?.trim() || '';

    if (!category || !email || !email.includes('@')) {
      statusEl.classList.add('is-error');
      statusEl.textContent = 'Please enter your supplier category and a valid work email.';
      return;
    }

    statusEl.classList.remove('is-error');
    const subject = `Sample Request — ${city} (${category})`;
    const body = [
      `Hi New Opening Radar team,`,
      ``,
      `Please send a weekly sample of recent public hospitality filings for my market:`,
      `- City / Metro: ${city}`,
      `- Supplier Category: ${category}`,
      `- Work Email: ${email}`,
    ].join('\n');

    const mailtoUrl = `mailto:${SAMPLE_REQUEST_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    statusEl.textContent = `Prepared sample request for ${city}. Opening your email client...`;
    window.location.href = mailtoUrl;
  });
}

initScrollProgressFallback();
initRevealFallback();
initCursorSpotlights();
initWeeklyDemo();
initSampleRequestForm();
