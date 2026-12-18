const els = {
  windowStage: document.getElementById('window-stage'),
  widgetContent: document.getElementById('widget-content'),
  lgFilter: document.getElementById('lg-filter'),
  dispImg: document.getElementById('lg-disp-img'),
  dispMap: document.getElementById('lg-disp-map'),
  backdropClip: document.getElementById('backdrop-clip'),
  wallpaperStage: document.getElementById('wallpaper-stage'),
  wallpaperImg: document.getElementById('wallpaper-img'),
  liquidGlass: document.getElementById('liquid-glass'),
  laptopIconWrap: document.getElementById('laptop-icon-wrap'),
  laptopPercent: document.getElementById('laptop-percent'),
  btSection: document.getElementById('bt-section'),
  btCountBadge: document.getElementById('bt-count-badge'),
  btList: document.getElementById('bt-list'),
  spotifySection: document.getElementById('spotify-section'),
  spotifyDisc: document.getElementById('spotify-disc'),
  spotifyCover: document.getElementById('spotify-cover'),
  spotifyFallback: document.getElementById('spotify-fallback'),
  spotifyTitle: document.getElementById('spotify-title'),
  spotifyArtist: document.getElementById('spotify-artist'),
  spotifyProgressFill: document.getElementById('spotify-progress-fill'),
  btnRefresh: document.getElementById('btn-refresh'),
  btnSettings: document.getElementById('btn-settings'),
};

let currentSettings = null;
let currentBaseHeight = 152;
let lastDispKey = '';
let lastReportedBaseHeight = 0;

let spotifyLive = {
  active: false,
  isPlaying: false,
  positionSeconds: 0,
  durationSeconds: 0,
  updatedAtMs: 0,
  trackKey: '',
};

/**
 * Generates an optical liquid-glass refraction displacement map for the current
 * card dimensions and corner radius using its signed distance field (SDF) gradient.
 */
function buildLiquidGlassDisplacementMap(cardW, cardH, cornerR) {
  const safeW = Math.max(40, Math.round(cardW));
  const safeH = Math.max(40, Math.round(cardH));
  const safeR = Math.max(4, Math.min(Math.round(cornerR), Math.floor(safeH / 2), Math.floor(safeW / 2)));

  const key = `${safeW}x${safeH}r${safeR}`;
  if (key === lastDispKey) return;
  lastDispKey = key;

  els.lgFilter.setAttribute('width', String(safeW));
  els.lgFilter.setAttribute('height', String(safeH));
  els.dispImg.setAttribute('width', String(safeW));
  els.dispImg.setAttribute('height', String(safeH));

  const canvas = document.createElement('canvas');
  canvas.width = safeW;
  canvas.height = safeH;
  const ctx = canvas.getContext('2d');
  const imgData = ctx.createImageData(safeW, safeH);
  const data = imgData.data;

  const halfW = safeW / 2;
  const halfH = safeH / 2;
  const bx = halfW - safeR;
  const by = halfH - safeR;
  const bevel = Math.max(14, Math.min(Math.floor(safeH * 0.42), Math.round(34 * (safeW / 420))));

  function roundedRectSdf(px, py) {
    const x = Math.abs(px - halfW) - bx;
    const y = Math.abs(py - halfH) - by;
    const qx = Math.max(x, 0);
    const qy = Math.max(y, 0);
    return Math.hypot(qx, qy) + Math.min(Math.max(x, y), 0) - safeR;
  }

  function surfaceHeight(px, py) {
    const d = roundedRectSdf(px, py);
    if (d >= 0) return 0;
    const insideDist = -d;
    const edgeTerm = insideDist < bevel
      ? Math.pow(1 - insideDist / bevel, 2.15)
      : 0;
    const nx = (px - halfW) / halfW;
    const ny = (py - halfH) / halfH;
    const centerDome = 0.045 * (nx * nx + ny * ny);
    return edgeTerm + centerDome;
  }

  for (let y = 0; y < safeH; y++) {
    for (let x = 0; x < safeW; x++) {
      const idx = (y * safeW + x) * 4;
      const d = roundedRectSdf(x + 0.5, y + 0.5);

      if (d > 1) {
        data[idx] = 128;
        data[idx + 1] = 128;
        data[idx + 2] = 128;
        data[idx + 3] = 255;
        continue;
      }

      const gx = surfaceHeight(x + 1.5, y + 0.5) - surfaceHeight(x - 0.5, y + 0.5);
      const gy = surfaceHeight(x + 0.5, y + 1.5) - surfaceHeight(x + 0.5, y - 0.5);

      const r = Math.max(0, Math.min(255, Math.round(128 + gx * 420)));
      const g = Math.max(0, Math.min(255, Math.round(128 + gy * 420)));

      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const url = canvas.toDataURL('image/png');
  els.dispImg.setAttribute('href', url);
  els.dispImg.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', url);
}

function createBatterySvg(percent, isCharging, size = 'small') {
  const pct = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const isCompact = size === 'compact';
  const w = isCompact ? 24 : 28;
  const h = isCompact ? 13 : 15;
  const bodyW = isCompact ? 20 : 23;
  const bodyH = isCompact ? 11 : 13;
  const strokeW = isCompact ? 1.4 : 1.5;
  const rx = isCompact ? 3 : 3.5;

  const pad = isCompact ? 2.2 : 2.5;
  const maxFillW = bodyW - pad * 2;
  const fillW = pct > 0 ? Math.max(2, (maxFillW * pct) / 100) : 0;
  const fillH = bodyH - pad * 2;
  const fillRx = isCompact ? 1.2 : 1.5;

  const nubX = bodyW + 1.2;
  const nubW = 2;
  const nubH = isCompact ? 4.8 : 5.5;
  const nubY = (h - nubH) / 2;
  const bodyY = (h - bodyH) / 2;

  const boltSvg = isCharging
    ? `<path d="M${bodyW * 0.56} ${bodyY + 1.5} L${bodyW * 0.35} ${h * 0.54} H${bodyW * 0.5} L${bodyW * 0.43} ${bodyY + bodyH - 1.5} L${bodyW * 0.67} ${h * 0.45} H${bodyW * 0.51} Z" fill="rgba(15, 23, 42, 0.9)" stroke="#ffffff" stroke-width="0.8" stroke-linejoin="round" />`
    : '';

  return `
    <svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
      <rect x="1" y="${bodyY}" width="${bodyW - 1}" height="${bodyH}" rx="${rx}" fill="rgba(255,255,255,0.08)" stroke="currentColor" stroke-width="${strokeW}" />
      ${fillW > 0 ? `<rect x="${pad + 0.4}" y="${bodyY + pad}" width="${fillW}" height="${fillH}" rx="${fillRx}" fill="currentColor" />` : ''}
      <rect x="${nubX}" y="${nubY}" width="${nubW}" height="${nubH}" rx="1" fill="currentColor" opacity="0.88" />
      ${boltSvg}
    </svg>
  `;
}

function getCategoryGlyph(category) {
  switch (category) {
    case 'headphones':
    case 'audio':
      return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>`;
    case 'earbuds':
      return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"/><path d="M7 10v8"/><path d="M17 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"/><path d="M17 10v8"/></svg>`;
    case 'speaker':
      return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="3"/><circle cx="12" cy="14" r="4"/><circle cx="12" cy="6.5" r="1.2"/></svg>`;
    case 'mouse':
      return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="3" width="12" height="18" rx="6"/><line x1="12" y1="7" x2="12" y2="11"/></svg>`;
    case 'keyboard':
      return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/></svg>`;
    case 'gamepad':
      return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><line x1="6" y1="12" x2="10" y2="12"/><line x1="8" y1="10" x2="8" y2="14"/><line x1="15" y1="13" x2="15.01" y2="13"/><line x1="18" y1="11" x2="18.01" y2="11"/><rect x="2" y="6" width="20" height="12" rx="4"/></svg>`;
    case 'watch':
      return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="6" width="10" height="12" rx="3"/><path d="M9 6V3h6v3M9 18v3h6v-3"/></svg>`;
    case 'phone':
      return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="3"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>`;
    default:
      return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="6.5 6.5 17.5 17.5 12 23 12 1 17.5 6.5 6.5 17.5"/></svg>`;
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function updateSpotifyProgressBar() {
  if (!spotifyLive.active || spotifyLive.durationSeconds <= 0) {
    els.spotifyProgressFill.style.width = '0%';
    return;
  }
  let pos = spotifyLive.positionSeconds;
  if (spotifyLive.isPlaying) {
    pos += (Date.now() - spotifyLive.updatedAtMs) / 1000;
  }
  const pct = Math.max(0, Math.min(100, (pos / spotifyLive.durationSeconds) * 100));
  els.spotifyProgressFill.style.width = `${pct.toFixed(2)}%`;
}

function renderSpotify(spotify) {
  const enabled = Boolean(currentSettings && currentSettings.spotifyEnabled);
  if (!enabled || !spotify || !spotify.active) {
    els.spotifySection.classList.add('is-hidden');
    els.spotifyDisc.classList.remove('is-playing');
    spotifyLive.active = false;
    return;
  }

  els.spotifySection.classList.remove('is-hidden');
  els.spotifyDisc.classList.toggle('is-playing', Boolean(spotify.isPlaying));

  els.spotifyTitle.textContent = spotify.title || 'Spotify';
  els.spotifyArtist.textContent = spotify.artist ? `— ${spotify.artist}` : '';

  if (spotify.coverDataUrl) {
    if (els.spotifyCover.getAttribute('src') !== spotify.coverDataUrl) {
      els.spotifyCover.src = spotify.coverDataUrl;
    }
    els.spotifyCover.classList.remove('is-hidden');
    els.spotifyFallback.classList.add('is-hidden');
  } else {
    els.spotifyCover.classList.add('is-hidden');
    els.spotifyFallback.classList.remove('is-hidden');
  }

  spotifyLive = {
    active: true,
    isPlaying: Boolean(spotify.isPlaying),
    positionSeconds: Number(spotify.positionSeconds) || 0,
    durationSeconds: Number(spotify.durationSeconds) || 0,
    updatedAtMs: Date.now(),
    trackKey: spotify.trackKey || '',
  };
  updateSpotifyProgressBar();
}

function syncDynamicHeight() {
  const measured = Math.max(60, Math.min(440, Math.ceil(els.widgetContent.offsetHeight)));
  currentBaseHeight = measured;

  const scale = currentSettings && Number.isFinite(currentSettings.widgetScale) ? currentSettings.widgetScale : 1.0;
  const cardW = Math.round(420 * scale);
  const cardH = Math.round(measured * scale);
  const cornerR = Math.min(Math.round(43 * scale), Math.floor(cardH / 2), Math.floor(cardW / 2));

  applySize(cardW, cardH, cornerR, scale);

  if (measured !== lastReportedBaseHeight) {
    lastReportedBaseHeight = measured;
    window.batteryApp.reportContentHeight(measured);
  }
}

function renderBatteries(snapshot) {
  if (!snapshot) return;
  const laptop = snapshot.laptop || {};

  if (laptop.hasBattery) {
    els.laptopPercent.textContent = `${laptop.percent}%`;
    els.laptopIconWrap.innerHTML = createBatterySvg(laptop.percent, laptop.isCharging, 'compact');
  } else {
    els.laptopPercent.textContent = 'AC';
    els.laptopIconWrap.innerHTML = createBatterySvg(100, true, 'compact');
  }

  const btDevices = Array.isArray(snapshot.bluetooth) ? snapshot.bluetooth : [];
  els.btCountBadge.textContent = String(btDevices.length);

  if (btDevices.length === 0) {
    els.btSection.classList.add('is-hidden');
    els.btList.innerHTML = '';
  } else {
    els.btSection.classList.remove('is-hidden');
    els.btList.innerHTML = btDevices
      .map((dev) => {
        const safeName = escapeHtml(dev.name || 'Bluetooth Device');
        const pct = Math.max(0, Math.min(100, Number(dev.percent) || 0));
        return `
          <div class="bt-row">
            <div class="bt-row-left">
              <span class="bt-category-icon" title="${escapeHtml(dev.category || 'bluetooth')}">${getCategoryGlyph(dev.category)}</span>
              <span class="bt-device-name" title="${safeName}">${safeName}</span>
            </div>
            <div class="bt-row-right">
              <span class="battery-icon-wrap">${createBatterySvg(pct, false, 'small')}</span>
              <span class="bt-percent">${pct}%</span>
            </div>
          </div>
        `;
      })
      .join('');
  }

  renderSpotify(snapshot.spotify);
  syncDynamicHeight();
}

function applySize(cardW, cardH, cornerR, scale) {
  const w = Number.isFinite(cardW) ? cardW : 420;
  const h = Number.isFinite(cardH) ? cardH : 152;
  const r = Number.isFinite(cornerR) ? cornerR : 43;
  const s = Number.isFinite(scale) ? scale : 1;

  document.documentElement.style.setProperty('--card-w', `${w}px`);
  document.documentElement.style.setProperty('--card-h', `${h}px`);
  document.documentElement.style.setProperty('--corner-r', `${r}px`);
  document.documentElement.style.setProperty('--ui-scale', String(s));

  buildLiquidGlassDisplacementMap(w, h, r);
}

function applySettings(settings) {
  if (!settings) return;
  currentSettings = settings;
  document.documentElement.style.setProperty('--text-color', settings.textColor || '#ffffff');
  document.documentElement.style.setProperty('--icon-color', settings.iconColor || '#ffffff');

  const isTransparent = settings.glassMode === 'transparent';
  els.backdropClip.classList.toggle('is-hidden', isTransparent);
  els.liquidGlass.classList.toggle('is-transparent-mode', isTransparent);

  els.windowStage.classList.toggle('is-bottom', Boolean(settings.position && settings.position.startsWith('bottom')));

  const dispScale = Number.isFinite(settings.refractionStrength) ? settings.refractionStrength : 28;
  els.dispMap.setAttribute('scale', String(dispScale));

  if (!settings.spotifyEnabled) {
    els.spotifySection.classList.add('is-hidden');
  }
  syncDynamicHeight();
}

function applyBackdrop(backdrop) {
  if (!backdrop) return;

  const { cardRelX, cardRelY, cardWidth, cardHeight, cornerRadius, scale, isBottom, screenWidth, screenHeight, wallpaper } = backdrop;
  els.windowStage.classList.toggle('is-bottom', Boolean(isBottom));

  if (cardWidth && cardHeight) {
    applySize(cardWidth, cardHeight, cornerRadius, scale);
  }

  const stage = els.wallpaperStage;
  const img = els.wallpaperImg;

  stage.style.width = `${screenWidth}px`;
  stage.style.height = `${screenHeight}px`;
  stage.style.transform = `translate3d(${-cardRelX}px, ${-cardRelY}px, 0)`;
  stage.style.backgroundColor = (wallpaper && wallpaper.backgroundColor) || '#0f172a';

  if (wallpaper && wallpaper.imageUrl) {
    if (wallpaper.tile) {
      img.style.display = 'none';
      stage.style.backgroundImage = `url("${wallpaper.imageUrl}")`;
      stage.style.backgroundRepeat = 'repeat';
      stage.style.backgroundPosition = 'top left';
      stage.style.backgroundSize = 'auto';
    } else {
      stage.style.backgroundImage = 'none';
      img.style.display = 'block';
      if (img.getAttribute('src') !== wallpaper.imageUrl) {
        img.src = wallpaper.imageUrl;
      }
      const style = String(wallpaper.style || '10');
      if (style === '6') {
        img.style.objectFit = 'contain';
      } else if (style === '2') {
        img.style.objectFit = 'fill';
      } else if (style === '0') {
        img.style.objectFit = 'none';
      } else {
        img.style.objectFit = 'cover';
      }
    }
  } else {
    img.style.display = 'none';
    stage.style.backgroundImage = 'none';
  }
}

async function init() {
  buildLiquidGlassDisplacementMap(420, currentBaseHeight, 43);

  els.btnRefresh.addEventListener('click', (e) => {
    e.stopPropagation();
    window.batteryApp.refreshBatteries();
  });

  els.btnSettings.addEventListener('click', (e) => {
    e.stopPropagation();
    window.batteryApp.openSettings();
  });

  els.liquidGlass.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    window.batteryApp.showWidgetMenu();
  });

  window.batteryApp.onBatteryUpdate((snapshot) => renderBatteries(snapshot));
  window.batteryApp.onSettingsUpdate((settings) => applySettings(settings));
  window.batteryApp.onBackdropUpdate((backdrop) => applyBackdrop(backdrop));

  setInterval(() => {
    if (spotifyLive.active && spotifyLive.isPlaying) {
      updateSpotifyProgressBar();
    }
  }, 250);

  const state = await window.batteryApp.getInitialState();
  applySettings(state.settings);
  applyBackdrop(state.backdrop);
  renderBatteries(state.batteries);
}

init();
