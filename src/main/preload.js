const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('batteryApp', {
  getInitialState: () => ipcRenderer.invoke('app:get-initial-state'),
  updateSettings: (partial) => ipcRenderer.invoke('app:update-settings', partial),
  resetSettings: () => ipcRenderer.invoke('app:reset-settings'),
  refreshBatteries: () => ipcRenderer.invoke('app:refresh-batteries'),
  openSettings: () => ipcRenderer.invoke('app:open-settings'),
  closeSettings: () => ipcRenderer.invoke('app:close-settings'),
  showWidgetMenu: () => ipcRenderer.invoke('app:show-widget-menu'),
  reportContentHeight: (baseHeight) => ipcRenderer.invoke('app:report-content-height', baseHeight),

  onBatteryUpdate: (cb) => {
    const handler = (_event, data) => cb(data);
    ipcRenderer.on('battery:update', handler);
    return () => ipcRenderer.removeListener('battery:update', handler);
  },
  onSettingsUpdate: (cb) => {
    const handler = (_event, data) => cb(data);
    ipcRenderer.on('settings:update', handler);
    return () => ipcRenderer.removeListener('settings:update', handler);
  },
  onBackdropUpdate: (cb) => {
    const handler = (_event, data) => cb(data);
    ipcRenderer.on('backdrop:update', handler);
    return () => ipcRenderer.removeListener('backdrop:update', handler);
  },
});
