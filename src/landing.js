/**
 * New Opening Radar — 3D Cylindrical Page-Turn Landing Controller.
 *
 * - Fluid 3D cylindrical page-turn presentation across 5 radar sectors (000°..288°),
 *   driven by mouse wheel, trackpad, touch swipe, edge arrows, dock controls, or keyboard.
 * - Zero fluorescent laser line; smooth spring-damped 3D perspective curvature with
 *   azimuth dial sync, inert focus isolation, and prefers-reduced-motion safety.
 * - Loads weekly 7-day refreshed filings (`./assets/landing/weekly-demo.json`)
 *   showing 3 newest real filings per US metro across 9 supported cities.
 * - Zero links to the main app; only Google Maps per card and #request-sample form.
 */

const DEMO_JSON_URL = './assets/landing/weekly-demo.json';
const SAMPLE_REQUEST_EMAIL = 'hello@newopeningradar.com';
const FACE_COUNT = 5;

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

function modFace(n) {
  return ((n % FACE_COUNT) + FACE_COUNT) % FACE_COUNT;
}

function initCylinderDeck() {
  const stage = document.getElementById('cylinder-stage');
  const faces = [...document.querySelectorAll('.cylinder-face')];
  const sheets = faces.map((f) => f.querySelector('.face-sheet'));
  const navLinks = [...document.querySelectorAll('.sector-link')];
  const dockTicks = [...document.querySelectorAll('.hud-tick')];

  const azimuthNeedle = document.getElementById('azimuth-needle');
  const azimuthReadout = document.getElementById('azimuth-readout');
  const reticleBeam = document.getElementById('hero-reticle-beam');
  const backdropSweep = document.getElementById('radar-backdrop-sweep');
  const scaleFill = document.getElementById('hud-scale-fill');
  const sectorCountEl = document.getElementById('hud-sector-count');

  const prevBtns = [document.getElementById('hud-prev'), document.getElementById('edge-prev')].filter(Boolean);
  const nextBtns = [document.getElementById('hud-next'), document.getElementById('edge-next')].filter(Boolean);

  if (!stage || faces.length === 0) return;

  const reducedMotionMq = window.matchMedia('(prefers-reduced-motion: reduce)');

  let currentTurn = 0;
  let targetTurn = 0;
  let activeIdx = 0;
  let isDragging = false;
  let rafId = 0;
  let lastFrameTs = 0;
  let wheelLockUntil = 0;

  function updateChrome(idx) {
    activeIdx = idx;
    navLinks.forEach((el) => {
      el.classList.toggle('is-active', Number(el.dataset.faceJump) === idx);
    });
    dockTicks.forEach((el) => {
      const isAct = Number(el.dataset.faceJump) === idx;
      el.classList.toggle('is-active', isAct);
      if (isAct) el.setAttribute('aria-current', 'page');
      else el.removeAttribute('aria-current');
    });
    if (sectorCountEl) {
      sectorCountEl.textContent = `0${idx + 1} / 0${FACE_COUNT}`;
    }
    if (scaleFill) {
      scaleFill.style.transform = `scaleX(${((idx + 1) / FACE_COUNT).toFixed(4)})`;
    }

    faces.forEach((face, i) => {
      const isAct = i === idx;
      face.classList.toggle('is-active', isAct);
      face.inert = !isAct;
    });
  }

  function renderCylinder() {
    const reduced = reducedMotionMq.matches;
    const vw = window.innerWidth;
    const isMobile = vw < 960;
    const radiusX = isMobile ? vw * 0.94 : Math.min(vw * 0.86, 1080);
    const radiusZ = isMobile ? vw * 0.5 : Math.min(vw * 0.56, 660);
    const stepAngle = isMobile ? 56 : 62;

    faces.forEach((face, i) => {
      let d = ((i - currentTurn) % FACE_COUNT + FACE_COUNT) % FACE_COUNT;
      if (d > FACE_COUNT / 2) d -= FACE_COUNT;
      const absD = Math.abs(d);
      const sheet = sheets[i];

      if (reduced) {
        const visible = absD < 0.5;
        face.style.visibility = visible ? 'visible' : 'hidden';
        face.style.opacity = visible ? '1' : '0';
        face.style.transform = 'none';
        face.style.zIndex = visible ? '20' : '1';
        if (sheet) sheet.style.setProperty('--turn-glare', '0');
        return;
      }

      if (absD > 1.32) {
        face.style.visibility = 'hidden';
        face.style.opacity = '0';
        face.style.zIndex = '1';
        return;
      }

      const angleDeg = d * stepAngle;
      const rad = (angleDeg * Math.PI) / 180;
      const tx = Math.sin(rad) * radiusX;
      const tz = (Math.cos(rad) - 1) * radiusZ;
      const scale = 1 - absD * (isMobile ? 0.06 : 0.085);
      const opacity = Math.max(0, 1 - Math.pow(absD, 1.35) * 0.88);
      const glare = Math.min(1, absD * 1.1);

      face.style.visibility = 'visible';
      face.style.opacity = opacity.toFixed(3);
      face.style.zIndex = String(Math.round(20 - absD * 10));
      face.style.transform = `translate3d(${tx.toFixed(1)}px, 0px, ${tz.toFixed(1)}px) rotateY(${angleDeg.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
      if (sheet) sheet.style.setProperty('--turn-glare', glare.toFixed(3));
    });

    // Smoothly rotate azimuth dial & concentric backdrop with cylinder angle
    const deg = (((currentTurn * 72) % 360) + 360) % 360;
    const degLabel = `${String(Math.round(deg) % 360).padStart(3, '0')}°`;
    if (azimuthReadout) azimuthReadout.textContent = degLabel;

    const rot = `rotate(${deg.toFixed(2)}deg)`;
    if (azimuthNeedle) azimuthNeedle.style.transform = rot;
    if (reticleBeam) reticleBeam.style.transform = rot;
    if (backdropSweep) backdropSweep.style.transform = rot;
  }

  function tick(ts) {
    if (!lastFrameTs) lastFrameTs = ts;
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastFrameTs) / 1000));
    lastFrameTs = ts;

    if (!isDragging) {
      if (reducedMotionMq.matches) {
        currentTurn = targetTurn;
      } else {
        const alpha = 1 - Math.exp(-9.4 * dt);
        currentTurn += (targetTurn - currentTurn) * alpha;
        if (Math.abs(targetTurn - currentTurn) < 0.0008) {
          currentTurn = targetTurn;
        }
      }
    }

    renderCylinder();

    if (isDragging || currentTurn !== targetTurn) {
      rafId = window.requestAnimationFrame(tick);
    } else {
      rafId = 0;
      lastFrameTs = 0;
    }
  }

  function startLoop() {
    if (!rafId) {
      lastFrameTs = 0;
      rafId = window.requestAnimationFrame(tick);
    }
  }

  function turnBy(delta) {
    targetTurn = Math.round(targetTurn) + delta;
    updateChrome(modFace(targetTurn));
    startLoop();
  }

  function jumpToFace(destIdx) {
    const normalizedDest = modFace(destIdx);
    const currentBase = Math.round(targetTurn);
    const curIdx = modFace(currentBase);
    let delta = normalizedDest - curIdx;
    if (delta > FACE_COUNT / 2) delta -= FACE_COUNT;
    if (delta < -FACE_COUNT / 2) delta += FACE_COUNT;
    targetTurn = currentBase + delta;
    updateChrome(normalizedDest);
    startLoop();
  }

  // Click navigation (header links, CTAs, bottom dock ticks)
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-face-jump]');
    if (!trigger) return;
    const idx = Number(trigger.dataset.faceJump);
    if (!Number.isFinite(idx)) return;
    e.preventDefault();
    jumpToFace(idx);
  });

  prevBtns.forEach((btn) => btn.addEventListener('click', () => turnBy(-1)));
  nextBtns.forEach((btn) => btn.addEventListener('click', () => turnBy(1)));

  // Keyboard navigation
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (document.activeElement?.getAttribute('role') === 'tab') return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') {
      e.preventDefault();
      turnBy(1);
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault();
      turnBy(-1);
    }
  });

  // Mouse wheel / trackpad gesture -> fluid cylindrical page turn
  stage.addEventListener(
    'wheel',
    (e) => {
      const sheet = sheets[activeIdx];
      const absX = Math.abs(e.deltaX);
      const absY = Math.abs(e.deltaY);
      const dominant = absX > absY ? e.deltaX : e.deltaY;

      // If active sheet can still scroll vertically inside itself, honor internal scroll first
      if (absY >= absX && sheet && sheet.scrollHeight > sheet.clientHeight + 4) {
        const atTop = sheet.scrollTop <= 1;
        const atBottom = sheet.scrollTop + sheet.clientHeight >= sheet.scrollHeight - 2;
        if ((e.deltaY < 0 && !atTop) || (e.deltaY > 0 && !atBottom)) {
          return;
        }
      }

      if (Math.abs(dominant) < 10) return;
      e.preventDefault();

      const now = performance.now();
      if (now < wheelLockUntil) return;
      wheelLockUntil = now + 520;
      turnBy(dominant > 0 ? 1 : -1);
    },
    { passive: false }
  );

  // Touch horizontal swipe -> live fluid cylinder drag & magnetic snap
  let touchStartX = 0;
  let touchStartY = 0;
  let touchAxis = null; // 'x' | 'y' | null
  let dragStartTurn = 0;

  stage.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      touchAxis = null;
      dragStartTurn = currentTurn;
    },
    { passive: true }
  );

  stage.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - touchStartX;
      const dy = e.touches[0].clientY - touchStartY;

      if (!touchAxis && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
        touchAxis = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'y';
      }

      if (touchAxis === 'x') {
        e.preventDefault();
        isDragging = true;
        currentTurn = dragStartTurn - dx / Math.max(260, window.innerWidth * 0.85);
        startLoop();
      }
    },
    { passive: false }
  );

  function finishTouchDrag(endX) {
    if (!isDragging) return;
    isDragging = false;
    const dx = endX - touchStartX;
    const threshold = Math.min(72, window.innerWidth * 0.16);
    if (dx < -threshold) {
      targetTurn = Math.round(dragStartTurn) + 1;
    } else if (dx > threshold) {
      targetTurn = Math.round(dragStartTurn) - 1;
    } else {
      targetTurn = Math.round(dragStartTurn);
    }
    updateChrome(modFace(targetTurn));
    startLoop();
  }

  stage.addEventListener(
    'touchend',
    (e) => {
      const endX = e.changedTouches?.[0]?.clientX ?? touchStartX;
      finishTouchDrag(endX);
      touchAxis = null;
    },
    { passive: true }
  );

  stage.addEventListener(
    'touchcancel',
    () => {
      finishTouchDrag(touchStartX);
      touchAxis = null;
    },
    { passive: true }
  );

  window.addEventListener('resize', () => renderCylinder(), { passive: true });
  reducedMotionMq.addEventListener('change', () => renderCylinder());

  // Direct hash cold-start (#live-demo, #scoring, #timeline, #request-sample)
  if (window.location.hash) {
    const id = window.location.hash.slice(1);
    const idx = faces.findIndex((f) => f.id === id || (id === 'governance' && f.id === 'timeline'));
    if (idx > 0) {
      currentTurn = idx;
      targetTurn = idx;
    }
  }

  updateChrome(modFace(targetTurn));
  renderCylinder();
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
    const category = document.getElementById('req-category')?.value?.trim() || '';
    const email = document.getElementById('req-email')?.value?.trim() || '';

    if (!category || !email || !email.includes('@')) {
      statusEl.classList.add('is-error');
      statusEl.textContent = 'Enter your supplier category and work email.';
      return;
    }

    statusEl.classList.remove('is-error');
    const subject = `Sample Request — ${city} (${category})`;
    const body = [
      `City / Metro: ${city}`,
      `Supplier Category: ${category}`,
      `Work Email: ${email}`,
    ].join('\n');

    const mailtoUrl = `mailto:${SAMPLE_REQUEST_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    statusEl.textContent = `Opening email client for ${city}...`;
    window.location.href = mailtoUrl;
  });
}

initCylinderDeck();
initWeeklyDemo();
initSampleRequestForm();
