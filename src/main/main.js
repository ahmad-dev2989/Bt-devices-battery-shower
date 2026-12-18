const path = require('path');
const {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  Tray,
  Menu,
  nativeImage,
  powerMonitor,
} = require('electron');
const { loadSettings, saveSettings, DEFAULT_SETTINGS } = require('./settings');
const { getDesktopWallpaperInfo } = require('./wallpaper');
const { BatteryService } = require('./batteryService');

const BASE_CARD_WIDTH = 420;
const BASE_CARD_HEIGHT = 152;
const BASE_CORNER_RADIUS = 43;
const MIN_BASE_HEIGHT = 60;
const MAX_BASE_HEIGHT = 440;
const SHADOW_PAD = 18; // margin around card so outer drop shadow isn't clipped

let widgetWindow = null;
let settingsWindow = null;
let tray = null;
let settings = null;
let batteryService = null;
let wallpaperTimer = null;
let lastWallpaperKey = '';
let lastWallpaperInfo = null;
let isQuitting = false;
let currentBaseHeight = BASE_CARD_HEIGHT;
let shrinkTimer = null;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

function getAssetPath(filename) {
  return path.join(__dirname, '..', '..', 'assets', filename);
}

function getCardDimensions(currentSettings, baseHeightOverride) {
  const scale = currentSettings && Number.isFinite(currentSettings.widgetScale) ? currentSettings.widgetScale : 1.0;
  const baseH = Number.isFinite(baseHeightOverride) ? baseHeightOverride : currentBaseHeight;
  const cardWidth = Math.round(BASE_CARD_WIDTH * scale);
  const cardHeight = Math.round(baseH * scale);
  const cornerRadius = Math.min(
    Math.round(BASE_CORNER_RADIUS * scale),
    Math.floor(cardHeight / 2),
    Math.floor(cardWidth / 2)
  );
  return {
    scale,
    cardWidth,
    cardHeight,
    cornerRadius,
    winWidth: cardWidth + SHADOW_PAD * 2,
    winHeight: cardHeight + SHADOW_PAD * 2,
  };
}

function getWidgetHwndString() {
  if (!widgetWindow || widgetWindow.isDestroyed()) return null;
  try {
    const buf = widgetWindow.getNativeWindowHandle();
    if (buf.length >= 8) return buf.readBigUInt64LE(0).toString();
    return buf.readUInt32LE(0).toString();
  } catch {
    return null;
  }
}

function computeWidgetPlacement(currentSettings) {
  const display = screen.getPrimaryDisplay();
  const workArea = display.workArea;
  const bounds = display.bounds;
  const margin = currentSettings.edgeMargin ?? 24;
  const dims = getCardDimensions(currentSettings);

  let cardX = workArea.x + margin;
  let cardY = workArea.y + margin;

  switch (currentSettings.position) {
    case 'top-left':
      cardX = workArea.x + margin;
      cardY = workArea.y + margin;
      break;
    case 'top-center':
      cardX = workArea.x + Math.round((workArea.width - dims.cardWidth) / 2);
      cardY = workArea.y + margin;
      break;
    case 'top-right':
      cardX = workArea.x + workArea.width - dims.cardWidth - margin;
      cardY = workArea.y + margin;
      break;
    case 'bottom-left':
      cardX = workArea.x + margin;
      cardY = workArea.y + workArea.height - dims.cardHeight - margin;
      break;
    case 'bottom-center':
      cardX = workArea.x + Math.round((workArea.width - dims.cardWidth) / 2);
      cardY = workArea.y + workArea.height - dims.cardHeight - margin;
      break;
    case 'bottom-right':
      cardX = workArea.x + workArea.width - dims.cardWidth - margin;
      cardY = workArea.y + workArea.height - dims.cardHeight - margin;
      break;
    default:
      break;
  }

  return {
    winX: cardX - SHADOW_PAD,
    winY: cardY - SHADOW_PAD,
    winWidth: dims.winWidth,
    winHeight: dims.winHeight,
    cardWidth: dims.cardWidth,
    cardHeight: dims.cardHeight,
    cornerRadius: dims.cornerRadius,
    scale: dims.scale,
    cardRelX: cardX - bounds.x,
    cardRelY: cardY - bounds.y,
    screenWidth: bounds.width,
    screenHeight: bounds.height,
  };
}

function buildBackdropPayload(placement, wallpaperInfo) {
  return {
    cardRelX: placement.cardRelX,
    cardRelY: placement.cardRelY,
    cardWidth: placement.cardWidth,
    cardHeight: placement.cardHeight,
    cornerRadius: placement.cornerRadius,
    scale: placement.scale,
    isBottom: Boolean(settings && settings.position && settings.position.startsWith('bottom')),
    screenWidth: placement.screenWidth,
    screenHeight: placement.screenHeight,
    wallpaper: wallpaperInfo || {
      imageUrl: null,
      style: '10',
      tile: false,
      backgroundColor: '#0f172a',
      mtimeMs: 0,
    },
  };
}

function applyLaunchAtLogin(enabled) {
  if (!app.isPackaged) return;
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      path: process.execPath,
    });
  } catch (err) {
    console.error('Failed to configure login item:', err);
  }
}

function applyWidgetPlacementAndMode() {
  if (!widgetWindow || widgetWindow.isDestroyed()) return;
  const placement = computeWidgetPlacement(settings);
  widgetWindow.setResizable(true);
  widgetWindow.setBounds({
    x: placement.winX,
    y: placement.winY,
    width: placement.winWidth,
    height: placement.winHeight,
  });
  widgetWindow.setResizable(false);

  if (settings.placementMode === 'top') {
    widgetWindow.setAlwaysOnTop(true, 'floating');
  } else {
    widgetWindow.setAlwaysOnTop(false);
  }

  if (batteryService) {
    batteryService.setPinTarget(getWidgetHwndString(), settings.placementMode);
  }

  widgetWindow.webContents.send('backdrop:update', buildBackdropPayload(placement, lastWallpaperInfo));
}

function broadcastSettings() {
  if (widgetWindow && !widgetWindow.isDestroyed()) {
    widgetWindow.webContents.send('settings:update', settings);
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.webContents.send('settings:update', settings);
  }
  updateTrayMenu();
}

async function refreshWallpaper(forceSend = false) {
  const info = await getDesktopWallpaperInfo();
  const key = JSON.stringify(info);
  const changed = key !== lastWallpaperKey;
  lastWallpaperKey = key;
  lastWallpaperInfo = info;

  if ((changed || forceSend) && widgetWindow && !widgetWindow.isDestroyed()) {
    const placement = computeWidgetPlacement(settings);
    widgetWindow.webContents.send('backdrop:update', buildBackdropPayload(placement, info));
  }
}

function createWidgetWindow() {
  const placement = computeWidgetPlacement(settings);

  widgetWindow = new BrowserWindow({
    x: placement.winX,
    y: placement.winY,
    width: placement.winWidth,
    height: placement.winHeight,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    focusable: true,
    show: false,
    alwaysOnTop: settings.placementMode === 'top',
    backgroundColor: '#00000000',
    icon: getAssetPath('icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  widgetWindow.loadFile(path.join(__dirname, '..', 'renderer', 'widget.html'));

  widgetWindow.once('ready-to-show', () => {
    if (!widgetWindow || widgetWindow.isDestroyed()) return;
    widgetWindow.showInactive();
    applyWidgetPlacementAndMode();
    if (batteryService && batteryService.getLastSnapshot()) {
      widgetWindow.webContents.send('battery:update', batteryService.getLastSnapshot());
    }
  });

  // Keep widget visible on desktop even if Windows "Show Desktop" (Win+D) tries to minimize it
  widgetWindow.on('minimize', () => {
    if (!isQuitting && widgetWindow && !widgetWindow.isDestroyed()) {
      setTimeout(() => {
        if (widgetWindow && !widgetWindow.isDestroyed()) {
          widgetWindow.restore();
          widgetWindow.showInactive();
        }
      }, 60);
    }
  });

  widgetWindow.on('closed', () => {
    widgetWindow = null;
  });
}

function openSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    if (settingsWindow.isMinimized()) settingsWindow.restore();
    settingsWindow.show();
    settingsWindow.focus();
    return;
  }

  settingsWindow = new BrowserWindow({
    width: 520,
    height: 780,
    resizable: false,
    maximizable: false,
    minimizable: true,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    icon: getAssetPath('icon.ico'),
    title: 'Liquid Glass Battery — Settings',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  settingsWindow.loadFile(path.join(__dirname, '..', 'renderer', 'settings.html'));
  settingsWindow.once('ready-to-show', () => {
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.show();
      settingsWindow.focus();
    }
  });

  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

function buildContextMenu() {
  const positions = [
    { id: 'top-left', label: 'Top Left' },
    { id: 'top-center', label: 'Top Center' },
    { id: 'top-right', label: 'Top Right' },
    { id: 'bottom-left', label: 'Bottom Left' },
    { id: 'bottom-center', label: 'Bottom Center' },
    { id: 'bottom-right', label: 'Bottom Right' },
  ];

  return Menu.buildFromTemplate([
    {
      label: 'Customize Widget (Settings)',
      click: () => openSettingsWindow(),
    },
    {
      label: 'Position',
      submenu: positions.map((p) => ({
        label: p.label,
        type: 'radio',
        checked: settings.position === p.id,
        click: () => updateAndApplySettings({ position: p.id }),
      })),
    },
    {
      label: settings.placementMode === 'top' ? 'Pin to Desktop (Behind Apps)' : 'Keep Always on Top',
      click: () =>
        updateAndApplySettings({
          placementMode: settings.placementMode === 'top' ? 'desktop' : 'top',
        }),
    },
    { type: 'separator' },
    {
      label: 'Refresh Batteries',
      click: () => batteryService && batteryService.refresh(),
    },
    {
      label: 'Launch on Windows Startup',
      type: 'checkbox',
      checked: Boolean(settings.launchAtLogin),
      click: (item) => updateAndApplySettings({ launchAtLogin: item.checked }),
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
}

function updateTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(buildContextMenu());
}

function updateTrayTooltip(snapshot) {
  if (!tray || !snapshot) return;
  const lap = snapshot.laptop;
  const laptopText = lap && lap.hasBattery ? `Laptop ${lap.percent}%` : 'AC Power';
  const btCount = Array.isArray(snapshot.bluetooth) ? snapshot.bluetooth.length : 0;
  tray.setToolTip(`Liquid Glass Battery — ${laptopText} • ${btCount} BT device${btCount === 1 ? '' : 's'}`);
}

function createTray() {
  const icon = nativeImage.createFromPath(getAssetPath('tray-icon.png'));
  tray = new Tray(icon);
  tray.setToolTip('Liquid Glass Battery');
  updateTrayMenu();
  tray.on('click', () => openSettingsWindow());
  tray.on('double-click', () => openSettingsWindow());
}

function updateDynamicContentHeight(nextBaseHeight) {
  const clamped = Math.max(MIN_BASE_HEIGHT, Math.min(MAX_BASE_HEIGHT, Math.round(nextBaseHeight)));
  if (clamped === currentBaseHeight) return;

  const prevHeight = currentBaseHeight;
  currentBaseHeight = clamped;

  if (!widgetWindow || widgetWindow.isDestroyed()) return;

  if (shrinkTimer) {
    clearTimeout(shrinkTimer);
    shrinkTimer = null;
  }

  if (clamped > prevHeight) {
    // Expand window immediately so CSS height transition has room without clipping
    applyWidgetPlacementAndMode();
  } else {
    // Let CSS shrink transition finish before shrinking native window bounds
    shrinkTimer = setTimeout(() => {
      shrinkTimer = null;
      applyWidgetPlacementAndMode();
    }, 280);
  }
}

function updateAndApplySettings(partial) {
  const prevSpotify = settings ? settings.spotifyEnabled : false;
  settings = saveSettings({ ...settings, ...partial });
  if (batteryService) {
    batteryService.setSpotifyEnabled(settings.spotifyEnabled);
    if (settings.spotifyEnabled && !prevSpotify) {
      batteryService.refresh();
    }
  }
  applyLaunchAtLogin(settings.launchAtLogin);
  applyWidgetPlacementAndMode();
  broadcastSettings();
  return settings;
}

function registerIpc() {
  ipcMain.handle('app:get-initial-state', async () => {
    if (!lastWallpaperInfo) {
      await refreshWallpaper(false);
    }
    const placement = computeWidgetPlacement(settings);
    return {
      settings,
      batteries: batteryService ? batteryService.getLastSnapshot() : null,
      backdrop: buildBackdropPayload(placement, lastWallpaperInfo),
    };
  });

  ipcMain.handle('app:update-settings', (_event, partial) => {
    return updateAndApplySettings(partial);
  });

  ipcMain.handle('app:reset-settings', () => {
    return updateAndApplySettings({ ...DEFAULT_SETTINGS });
  });

  ipcMain.handle('app:refresh-batteries', () => {
    if (batteryService) batteryService.refresh();
    return true;
  });

  ipcMain.handle('app:open-settings', () => {
    openSettingsWindow();
    return true;
  });

  ipcMain.handle('app:close-settings', () => {
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.close();
    }
    return true;
  });

  ipcMain.handle('app:show-widget-menu', () => {
    if (widgetWindow && !widgetWindow.isDestroyed()) {
      buildContextMenu().popup({ window: widgetWindow });
    }
    return true;
  });

  ipcMain.handle('app:report-content-height', (_event, baseHeight) => {
    if (Number.isFinite(Number(baseHeight))) {
      updateDynamicContentHeight(Number(baseHeight));
    }
    return true;
  });
}

app.on('second-instance', () => {
  if (widgetWindow && !widgetWindow.isDestroyed()) {
    widgetWindow.showInactive();
  }
  openSettingsWindow();
});

app.whenReady().then(async () => {
  settings = loadSettings();
  applyLaunchAtLogin(settings.launchAtLogin);

  registerIpc();
  await refreshWallpaper(false);

  batteryService = new BatteryService();
  batteryService.setSpotifyEnabled(settings.spotifyEnabled);
  batteryService.on('update', (snapshot) => {
    updateTrayTooltip(snapshot);
    if (widgetWindow && !widgetWindow.isDestroyed()) {
      widgetWindow.webContents.send('battery:update', snapshot);
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.webContents.send('battery:update', snapshot);
    }
  });
  batteryService.start();

  createWidgetWindow();
  createTray();

  wallpaperTimer = setInterval(() => {
    refreshWallpaper(false);
  }, 4000);

  screen.on('display-metrics-changed', () => {
    applyWidgetPlacementAndMode();
    refreshWallpaper(true);
  });

  powerMonitor.on('on-ac', () => batteryService && batteryService.refresh());
  powerMonitor.on('on-battery', () => batteryService && batteryService.refresh());
  powerMonitor.on('resume', () => {
    batteryService && batteryService.refresh();
    refreshWallpaper(true);
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  if (wallpaperTimer) clearInterval(wallpaperTimer);
  if (batteryService) batteryService.stop();
});

app.on('window-all-closed', (e) => {
  // Keep running in tray/widget
  e.preventDefault();
});
