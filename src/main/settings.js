const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const VALID_POSITIONS = new Set([
  'top-left',
  'top-center',
  'top-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
]);

const DEFAULT_SETTINGS = {
  position: 'top-left',
  textColor: '#ffffff',
  iconColor: '#ffffff',
  placementMode: 'desktop', // 'desktop' | 'top'
  glassMode: 'refraction', // 'refraction' | 'transparent'
  widgetScale: 1.0,
  spotifyEnabled: false,
  edgeMargin: 24,
  refractionStrength: 28,
  launchAtLogin: true,
};

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function sanitizeHexColor(val, fallback) {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1], g = trimmed[2], b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

function sanitizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const position = VALID_POSITIONS.has(src.position) ? src.position : DEFAULT_SETTINGS.position;
  const placementMode = src.placementMode === 'top' ? 'top' : 'desktop';
  const glassMode = src.glassMode === 'transparent' ? 'transparent' : 'refraction';
  const edgeMargin = Number.isFinite(Number(src.edgeMargin))
    ? Math.max(8, Math.min(72, Math.round(Number(src.edgeMargin))))
    : DEFAULT_SETTINGS.edgeMargin;
  const refractionStrength = Number.isFinite(Number(src.refractionStrength))
    ? Math.max(0, Math.min(48, Math.round(Number(src.refractionStrength))))
    : DEFAULT_SETTINGS.refractionStrength;
  const rawScale = Number(src.widgetScale);
  const widgetScale = Number.isFinite(rawScale)
    ? Math.max(0.7, Math.min(1.4, Math.round(rawScale * 20) / 20))
    : DEFAULT_SETTINGS.widgetScale;

  return {
    position,
    textColor: sanitizeHexColor(src.textColor, DEFAULT_SETTINGS.textColor),
    iconColor: sanitizeHexColor(src.iconColor, DEFAULT_SETTINGS.iconColor),
    placementMode,
    glassMode,
    widgetScale,
    spotifyEnabled: Boolean(src.spotifyEnabled),
    edgeMargin,
    refractionStrength,
    launchAtLogin: typeof src.launchAtLogin === 'boolean' ? src.launchAtLogin : DEFAULT_SETTINGS.launchAtLogin,
  };
}

function loadSettings() {
  const filePath = getSettingsPath();
  try {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf8');
      return sanitizeSettings(JSON.parse(content));
    }
  } catch (err) {
    console.error('Failed to load settings:', err);
  }
  const initial = { ...DEFAULT_SETTINGS };
  saveSettings(initial);
  return initial;
}

function saveSettings(settings) {
  const clean = sanitizeSettings(settings);
  const filePath = getSettingsPath();
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(clean, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to save settings:', err);
  }
  return clean;
}

module.exports = {
  DEFAULT_SETTINGS,
  VALID_POSITIONS,
  loadSettings,
  saveSettings,
  sanitizeSettings,
};
