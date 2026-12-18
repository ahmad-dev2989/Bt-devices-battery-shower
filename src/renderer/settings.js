const SWATCHES = [
  '#ffffff',
  '#38bdf8',
  '#34d399',
  '#fbbf24',
  '#fb7185',
  '#c084fc',
  '#cbd5e1',
  '#0f172a',
];

const POSITION_LABELS = {
  'top-left': 'Top Left',
  'top-center': 'Top Center',
  'top-right': 'Top Right',
  'bottom-left': 'Bottom Left',
  'bottom-center': 'Bottom Center',
  'bottom-right': 'Bottom Right',
};

const els = {
  btnClose: document.getElementById('btn-close'),
  btnDone: document.getElementById('btn-done'),
  btnReset: document.getElementById('btn-reset'),
  btnMatchColors: document.getElementById('btn-match-colors'),
  positionLabel: document.getElementById('position-label'),
  posBtns: Array.from(document.querySelectorAll('.pos-btn')),
  inputTextColor: document.getElementById('input-text-color'),
  textColorHex: document.getElementById('text-color-hex'),
  textColorPreview: document.getElementById('text-color-preview'),
  textSwatches: document.getElementById('text-swatches'),
  inputIconColor: document.getElementById('input-icon-color'),
  iconColorHex: document.getElementById('icon-color-hex'),
  iconColorPreview: document.getElementById('icon-color-preview'),
  iconSwatches: document.getElementById('icon-swatches'),
  inputSize: document.getElementById('input-size'),
  sizeVal: document.getElementById('size-val'),
  sizeDims: document.getElementById('size-dims'),
  inputRefraction: document.getElementById('input-refraction'),
  refractionVal: document.getElementById('refraction-val'),
  inputMargin: document.getElementById('input-margin'),
  marginVal: document.getElementById('margin-val'),
  glassBtns: Array.from(document.querySelectorAll('[data-glass]')),
  layerBtns: Array.from(document.querySelectorAll('[data-layer]')),
  inputSpotify: document.getElementById('input-spotify'),
  spotifyStatus: document.getElementById('spotify-status'),
  inputStartup: document.getElementById('input-startup'),
};

let currentSettings = null;
let lastSnapshot = null;

function buildSwatches(container, onSelect) {
  container.innerHTML = '';
  for (const hex of SWATCHES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch-btn';
    btn.dataset.color = hex;
    btn.style.backgroundColor = hex;
    btn.title = hex;
    btn.addEventListener('click', () => onSelect(hex));
    container.appendChild(btn);
  }
}

function renderSettings(settings) {
  if (!settings) return;
  currentSettings = settings;

  els.positionLabel.textContent = POSITION_LABELS[settings.position] || 'Top Left';
  for (const btn of els.posBtns) {
    btn.classList.toggle('active', btn.dataset.pos === settings.position);
  }

  const textCol = (settings.textColor || '#ffffff').toLowerCase();
  els.inputTextColor.value = textCol;
  els.textColorHex.textContent = textCol;
  els.textColorPreview.style.backgroundColor = textCol;
  for (const b of els.textSwatches.querySelectorAll('.swatch-btn')) {
    b.classList.toggle('active', b.dataset.color === textCol);
  }

  const iconCol = (settings.iconColor || '#ffffff').toLowerCase();
  els.inputIconColor.value = iconCol;
  els.iconColorHex.textContent = iconCol;
  els.iconColorPreview.style.backgroundColor = iconCol;
  for (const b of els.iconSwatches.querySelectorAll('.swatch-btn')) {
    b.classList.toggle('active', b.dataset.color === iconCol);
  }

  const scale = Number.isFinite(settings.widgetScale) ? settings.widgetScale : 1.0;
  els.inputSize.value = String(scale);
  els.sizeVal.textContent = `${Math.round(scale * 100)}%`;
  els.sizeDims.textContent = `${Math.round(420 * scale)} px wide`;

  els.inputRefraction.value = String(settings.refractionStrength ?? 28);
  els.refractionVal.textContent = String(settings.refractionStrength ?? 28);

  els.inputMargin.value = String(settings.edgeMargin ?? 24);
  els.marginVal.textContent = `${settings.edgeMargin ?? 24}px`;

  for (const b of els.glassBtns) {
    b.classList.toggle('active', b.dataset.glass === settings.glassMode);
  }

  for (const b of els.layerBtns) {
    b.classList.toggle('active', b.dataset.layer === settings.placementMode);
  }

  els.inputSpotify.checked = Boolean(settings.spotifyEnabled);
  els.inputStartup.checked = Boolean(settings.launchAtLogin);
}

function renderSpotifyStatus(snapshot) {
  if (snapshot) lastSnapshot = snapshot;
  const snap = snapshot || lastSnapshot;
  if (!currentSettings || !currentSettings.spotifyEnabled) {
    els.spotifyStatus.textContent = 'Show rotating cover & playback progress';
    return;
  }
  const sp = snap && snap.spotify;
  if (sp && sp.active) {
    const label = sp.artist ? `${sp.title} — ${sp.artist}` : sp.title;
    els.spotifyStatus.textContent = `${sp.isPlaying ? 'Playing' : 'Paused'}: ${label}`;
  } else {
    els.spotifyStatus.textContent = 'Waiting for Spotify playback...';
  }
}

async function patchSettings(partial) {
  const updated = await window.batteryApp.updateSettings(partial);
  renderSettings(updated);
}

async function init() {
  buildSwatches(els.textSwatches, (hex) => patchSettings({ textColor: hex }));
  buildSwatches(els.iconSwatches, (hex) => patchSettings({ iconColor: hex }));

  for (const btn of els.posBtns) {
    btn.addEventListener('click', () => patchSettings({ position: btn.dataset.pos }));
  }

  els.inputTextColor.addEventListener('input', (e) => patchSettings({ textColor: e.target.value }));
  els.inputIconColor.addEventListener('input', (e) => patchSettings({ iconColor: e.target.value }));

  els.btnMatchColors.addEventListener('click', () => {
    if (currentSettings) {
      patchSettings({ iconColor: currentSettings.textColor });
    }
  });

  els.inputSize.addEventListener('input', (e) => {
    patchSettings({ widgetScale: Number(e.target.value) });
  });

  els.inputRefraction.addEventListener('input', (e) => {
    patchSettings({ refractionStrength: Number(e.target.value) });
  });

  els.inputMargin.addEventListener('input', (e) => {
    patchSettings({ edgeMargin: Number(e.target.value) });
  });

  for (const b of els.glassBtns) {
    b.addEventListener('click', () => patchSettings({ glassMode: b.dataset.glass }));
  }

  for (const b of els.layerBtns) {
    b.addEventListener('click', () => patchSettings({ placementMode: b.dataset.layer }));
  }

  els.inputSpotify.addEventListener('change', (e) => {
    patchSettings({ spotifyEnabled: e.target.checked });
  });

  els.inputStartup.addEventListener('change', (e) => {
    patchSettings({ launchAtLogin: e.target.checked });
  });

  els.btnReset.addEventListener('click', async () => {
    const reset = await window.batteryApp.resetSettings();
    renderSettings(reset);
  });

  els.btnClose.addEventListener('click', () => window.batteryApp.closeSettings());
  els.btnDone.addEventListener('click', () => window.batteryApp.closeSettings());

  window.batteryApp.onSettingsUpdate((s) => {
    renderSettings(s);
    renderSpotifyStatus(null);
  });
  window.batteryApp.onBatteryUpdate((snap) => renderSpotifyStatus(snap));

  const state = await window.batteryApp.getInitialState();
  renderSettings(state.settings);
  renderSpotifyStatus(state.batteries);
}

init();
