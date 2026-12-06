const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('floatAPI', {
  // Orb & Window controls
  openPanel: (tab) => ipcRenderer.send('orb:open-panel', tab),
  hidePanel: () => ipcRenderer.send('panel:hide'),
  toggleMaximizePanel: () => ipcRenderer.invoke('panel:toggle-maximize'),
  togglePinPanel: () => ipcRenderer.invoke('panel:toggle-pin'),
  moveOrb: (dx, dy) => ipcRenderer.send('orb:move', { dx, dy }),
  saveOrbPos: () => ipcRenderer.send('orb:save-pos'),
  setOrbExpanded: (expanded) => ipcRenderer.send('orb:set-expanded', expanded),
  quitApp: () => ipcRenderer.send('app:quit'),

  // Capture & Highlight actions
  startSnip: (mode) => ipcRenderer.send('action:start-snip', mode),
  scanFullScreen: (mode) => ipcRenderer.send('action:scan-fullscreen', mode),
  checkHighlightedText: (mode) => ipcRenderer.send('action:check-highlighted', mode),
  captureComplete: (rect) => ipcRenderer.send('capture:complete', rect),
  captureCancel: () => ipcRenderer.send('capture:cancel'),

  // AI, History & Config
  getConfig: () => ipcRenderer.invoke('config:get'),
  saveConfig: (partial) => ipcRenderer.invoke('config:save', partial),
  saveAnswerKey: (answerKey) => ipcRenderer.invoke('answerKey:save', answerKey),
  clearAnswerKey: () => ipcRenderer.invoke('answerKey:clear'),
  getHistory: () => ipcRenderer.invoke('history:get'),
  clearHistory: () => ipcRenderer.invoke('history:clear'),
  runAI: (payload) => ipcRenderer.invoke('ai:run', payload),
  testConnection: (configOverride) => ipcRenderer.invoke('ai:test', configOverride),

  // Event listeners from Main -> Renderer
  onPanelPayload: (cb) => {
    const listener = (_, data) => cb(data);
    ipcRenderer.on('panel:payload', listener);
    return () => ipcRenderer.removeListener('panel:payload', listener);
  },
  onSwitchTab: (cb) => {
    const listener = (_, tab) => cb(tab);
    ipcRenderer.on('panel:switch-tab', listener);
    return () => ipcRenderer.removeListener('panel:switch-tab', listener);
  },
  onOrbStatus: (cb) => {
    const listener = (_, status) => cb(status);
    ipcRenderer.on('orb:status', listener);
    return () => ipcRenderer.removeListener('orb:status', listener);
  },
  onCaptureInit: (cb) => {
    const listener = (_, data) => cb(data);
    ipcRenderer.on('capture:init', listener);
    return () => ipcRenderer.removeListener('capture:init', listener);
  },
});
