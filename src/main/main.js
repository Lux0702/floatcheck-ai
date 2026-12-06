const {
  app,
  BrowserWindow,
  ipcMain,
  globalShortcut,
  desktopCapturer,
  screen,
  clipboard,
  Tray,
  Menu,
  nativeImage,
} = require('electron');
const path = require('path');
const { execFile } = require('child_process');
const { loadConfig, saveConfig, loadHistory, addHistoryItem, clearHistory } = require('./store');
const { runAI, testConnection } = require('./aiService');

// Ensure single instance
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let orbWindow = null;
let panelWindow = null;
let captureWindow = null;
let tray = null;
let pendingSnipMode = 'ask'; // 'ask' | 'translate' | 'grammar' | 'check_ai' | 'check_key' | 'answer_key_img'
let lastClipboardText = '';
let clipboardTimer = null;

const ORB_COLLAPSED = { width: 76, height: 76 };
const ORB_EXPANDED = { width: 292, height: 392 };

function getAssetPath(name) {
  return path.join(__dirname, '..', '..', 'assets', name);
}

function broadcastOrbStatus() {
  if (!orbWindow || orbWindow.isDestroyed()) return;
  const cfg = loadConfig();
  const hasAnswerKey = Boolean(cfg.answerKey?.text?.trim() || cfg.answerKey?.imageDataUrl);
  orbWindow.webContents.send('orb:status', {
    hasAnswerKey,
    answerKeyTitle: cfg.answerKey?.title || '',
    provider: cfg.provider,
  });
}

function createOrbWindow() {
  const cfg = loadConfig();
  const primary = screen.getPrimaryDisplay().workArea;
  const defaultX = primary.x + primary.width - ORB_COLLAPSED.width - 28;
  const defaultY = primary.y + Math.round(primary.height * 0.35);

  const startX = cfg.orbPosition?.x ?? defaultX;
  const startY = cfg.orbPosition?.y ?? defaultY;

  orbWindow = new BrowserWindow({
    width: ORB_COLLAPSED.width,
    height: ORB_COLLAPSED.height,
    x: startX,
    y: startY,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    focusable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  orbWindow.setAlwaysOnTop(true, 'screen-saver');
  orbWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  orbWindow.loadFile(path.join(__dirname, '..', 'renderer', 'orb.html'));

  orbWindow.webContents.on('did-finish-load', () => {
    broadcastOrbStatus();
  });

  orbWindow.on('blur', () => {
    // Collapse menu if user clicks elsewhere
    if (orbWindow && !orbWindow.isDestroyed()) {
      orbWindow.webContents.send('orb:status', { forceCollapse: true });
      resizeOrb(false);
    }
  });
}

function resizeOrb(expanded) {
  if (!orbWindow || orbWindow.isDestroyed()) return;
  const bounds = orbWindow.getBounds();
  const target = expanded ? ORB_EXPANDED : ORB_COLLAPSED;

  // Keep the orb icon anchored visually on screen
  const display = screen.getDisplayNearestPoint({ x: bounds.x, y: bounds.y });
  const wa = display.workArea;

  let newX = bounds.x;
  let newY = bounds.y;

  if (expanded) {
    if (newX + target.width > wa.x + wa.width) {
      newX = wa.x + wa.width - target.width - 8;
    }
    if (newY + target.height > wa.y + wa.height) {
      newY = wa.y + wa.height - target.height - 8;
    }
    newX = Math.max(wa.x + 8, newX);
    newY = Math.max(wa.y + 8, newY);
  }

  orbWindow.setBounds({
    x: Math.round(newX),
    y: Math.round(newY),
    width: target.width,
    height: target.height,
  });
}

function createPanelWindow() {
  if (panelWindow && !panelWindow.isDestroyed()) return panelWindow;

  const cfg = loadConfig();
  const wa = screen.getPrimaryDisplay().workArea;
  const initW = Math.min(cfg.panelSize?.width || 600, wa.width - 40);
  const initH = Math.min(cfg.panelSize?.height || 740, wa.height - 40);

  panelWindow = new BrowserWindow({
    width: initW,
    height: initH,
    minWidth: 420,
    minHeight: 480,
    show: false,
    frame: false,
    transparent: false,
    backgroundColor: '#0f172a',
    alwaysOnTop: true,
    resizable: true,
    skipTaskbar: false,
    icon: getAssetPath('icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  panelWindow.setAlwaysOnTop(true, 'floating');
  panelWindow.loadFile(path.join(__dirname, '..', 'renderer', 'panel.html'));

  let resizeSaveTimer = null;
  panelWindow.on('resize', () => {
    if (!panelWindow || panelWindow.isDestroyed() || panelWindow.isMaximized()) return;
    clearTimeout(resizeSaveTimer);
    resizeSaveTimer = setTimeout(() => {
      if (!panelWindow || panelWindow.isDestroyed()) return;
      const [w, h] = panelWindow.getSize();
      saveConfig({ panelSize: { width: w, height: h } });
    }, 400);
  });

  panelWindow.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      panelWindow.hide();
    }
  });

  return panelWindow;
}

function positionAndShowPanel(tab) {
  const win = createPanelWindow();
  const [pw, ph] = win.getSize();

  let anchorX = 100;
  let anchorY = 100;
  if (orbWindow && !orbWindow.isDestroyed()) {
    const ob = orbWindow.getBounds();
    const display = screen.getDisplayNearestPoint({ x: ob.x, y: ob.y });
    const wa = display.workArea;

    // Place panel to the left of the orb if orb is on the right half, else to the right
    if (ob.x > wa.x + wa.width / 2) {
      anchorX = ob.x - pw - 12;
    } else {
      anchorX = ob.x + ORB_COLLAPSED.width + 12;
    }
    anchorY = ob.y - 40;

    anchorX = Math.max(wa.x + 12, Math.min(anchorX, wa.x + wa.width - pw - 12));
    anchorY = Math.max(wa.y + 12, Math.min(anchorY, wa.y + wa.height - ph - 12));
  }

  if (!win.isVisible()) {
    win.setPosition(Math.round(anchorX), Math.round(anchorY));
  }
  win.show();
  win.focus();

  if (tab) {
    if (win.webContents.isLoading()) {
      win.webContents.once('did-finish-load', () => {
        win.webContents.send('panel:switch-tab', tab);
      });
    } else {
      win.webContents.send('panel:switch-tab', tab);
    }
  }
  return win;
}

function sendPayloadToPanel(payload) {
  const win = positionAndShowPanel(payload.targetTab || 'result');
  const send = () => win.webContents.send('panel:payload', payload);
  if (win.webContents.isLoading()) {
    win.webContents.once('did-finish-load', send);
  } else {
    send();
  }
}

async function captureActiveDisplayDataUrl() {
  const cursorPt = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursorPt);
  const scale = display.scaleFactor || 1;
  const thumbW = Math.round(display.size.width * scale);
  const thumbH = Math.round(display.size.height * scale);

  const wasOrbVisible = orbWindow && !orbWindow.isDestroyed() && orbWindow.isVisible();
  const wasPanelVisible = panelWindow && !panelWindow.isDestroyed() && panelWindow.isVisible();

  if (wasOrbVisible) orbWindow.hide();
  if (wasPanelVisible) panelWindow.hide();

  await new Promise((r) => setTimeout(r, 140));

  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: thumbW, height: thumbH },
    });

    // Match by display_id if possible, else first screen
    let source = sources.find((s) => String(s.display_id) === String(display.id)) || sources[0];
    if (!source) {
      throw new Error('Không thể chụp màn hình (không tìm thấy nguồn hiển thị).');
    }
    const dataUrl = source.thumbnail.toDataURL();
    return { dataUrl, display };
  } finally {
    if (wasOrbVisible && orbWindow && !orbWindow.isDestroyed()) {
      orbWindow.showInactive();
    }
  }
}

async function startSnipOverlay(mode = 'ask') {
  pendingSnipMode = mode;
  resizeOrb(false);

  if (captureWindow && !captureWindow.isDestroyed()) {
    captureWindow.close();
  }

  try {
    const { dataUrl, display } = await captureActiveDisplayDataUrl();

    captureWindow = new BrowserWindow({
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height,
      frame: false,
      transparent: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      movable: false,
      fullscreenable: false,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    captureWindow.setAlwaysOnTop(true, 'screen-saver');
    captureWindow.loadFile(path.join(__dirname, '..', 'renderer', 'capture.html'));

    captureWindow.webContents.once('did-finish-load', () => {
      captureWindow.webContents.send('capture:init', {
        dataUrl,
        mode,
        scaleFactor: display.scaleFactor || 1,
      });
      captureWindow.focus();
    });
  } catch (err) {
    console.error('Snip failed:', err);
    sendPayloadToPanel({
      source: 'error',
      error: err.message,
    });
  }
}

async function scanFullScreen(mode) {
  resizeOrb(false);
  try {
    const { dataUrl } = await captureActiveDisplayDataUrl();
    const cfg = loadConfig();
    const hasKey = Boolean(cfg.answerKey?.text?.trim() || cfg.answerKey?.imageDataUrl);
    const resolvedMode = mode || (hasKey ? 'check_key' : 'check_ai');

    sendPayloadToPanel({
      source: 'fullscreen',
      imageDataUrl: dataUrl,
      mode: resolvedMode,
      autoRun: true,
    });
  } catch (err) {
    sendPayloadToPanel({
      source: 'error',
      error: err.message,
    });
  }
}

function sendCopyShortcutWindows() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve();
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-WindowStyle',
        'Hidden',
        '-Command',
        "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('^c')",
      ],
      { timeout: 2500 },
      () => resolve()
    );
  });
}

async function captureHighlightedText(mode = 'ask', fromHotkey = false) {
  resizeOrb(false);

  if (fromHotkey) {
    // Wait briefly for user to release hotkey modifiers, then send Ctrl+C
    await new Promise((r) => setTimeout(r, 120));
    await sendCopyShortcutWindows();
    await new Promise((r) => setTimeout(r, 120));
  }

  const text = (clipboard.readText() || '').trim();
  const img = clipboard.readImage();
  const hasClipboardImg = !img.isEmpty();

  if (text) {
    sendPayloadToPanel({
      source: 'text',
      text,
      mode,
      autoRun: mode !== 'ask',
    });
  } else if (hasClipboardImg) {
    sendPayloadToPanel({
      source: 'clipboard-image',
      imageDataUrl: img.toDataURL(),
      mode,
      autoRun: mode !== 'ask',
    });
  } else {
    sendPayloadToPanel({
      source: 'empty',
      text: '',
      mode: 'ask',
      info: 'Chưa thấy chữ trong Clipboard. Hãy bôi đen chữ rồi bấm Ctrl+C (hoặc bấm phím tắt Ctrl+Shift+D ngay khi đang bôi đen).',
    });
  }
}

function setupClipboardWatcher() {
  if (clipboardTimer) {
    clearInterval(clipboardTimer);
    clipboardTimer = null;
  }
  const cfg = loadConfig();
  if (!cfg.autoWatchClipboard) return;

  lastClipboardText = clipboard.readText() || '';
  clipboardTimer = setInterval(() => {
    const current = (clipboard.readText() || '').trim();
    if (current && current !== lastClipboardText && current.length <= 8000) {
      lastClipboardText = current;
      if (orbWindow && !orbWindow.isDestroyed()) {
        orbWindow.webContents.send('orb:status', {
          clipboardPulse: true,
          snippet: current.slice(0, 60),
        });
      }
    }
  }, 800);
}

function createTray() {
  const iconImg = nativeImage.createFromPath(getAssetPath('icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(iconImg);
  tray.setToolTip('FloatCheck AI — Dịch, Ngữ pháp & Chấm đáp án');

  const menu = Menu.buildFromTemplate([
    {
      label: 'Mở bảng điều khiển',
      click: () => positionAndShowPanel('result'),
    },
    {
      label: 'Chụp vùng màn hình (Ctrl+Shift+S)',
      click: () => startSnipOverlay('ask'),
    },
    {
      label: 'Quét toàn trang chấm đáp án (Ctrl+Shift+A)',
      click: () => scanFullScreen(),
    },
    {
      label: 'Kiểm tra chữ bôi đen (Ctrl+Shift+D)',
      click: () => captureHighlightedText('ask', false),
    },
    { type: 'separator' },
    {
      label: 'Hiện / Ẩn Icon nổi',
      click: () => {
        if (!orbWindow || orbWindow.isDestroyed()) return;
        if (orbWindow.isVisible()) orbWindow.hide();
        else orbWindow.show();
      },
    },
    {
      label: 'Cài đặt API',
      click: () => positionAndShowPanel('settings'),
    },
    { type: 'separator' },
    {
      label: 'Thoát FloatCheck AI',
      click: () => {
        app.isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
  tray.on('click', () => {
    if (orbWindow && !orbWindow.isDestroyed()) {
      orbWindow.show();
    }
    positionAndShowPanel('result');
  });
}

function registerShortcuts() {
  globalShortcut.unregisterAll();

  // Ctrl+Shift+S -> Snip region & choose action
  globalShortcut.register('CommandOrControl+Shift+S', () => {
    startSnipOverlay('ask');
  });

  // Ctrl+Shift+A -> Instant full-page scan & check answers
  globalShortcut.register('CommandOrControl+Shift+A', () => {
    scanFullScreen();
  });

  // Ctrl+Shift+D -> Copy highlighted text & open quick check
  globalShortcut.register('CommandOrControl+Shift+D', () => {
    captureHighlightedText('ask', true);
  });
}

function setupIPC() {
  ipcMain.on('orb:open-panel', (_, tab) => {
    resizeOrb(false);
    positionAndShowPanel(tab || 'result');
  });

  ipcMain.on('panel:hide', () => {
    if (panelWindow && !panelWindow.isDestroyed()) {
      panelWindow.hide();
    }
  });

  ipcMain.handle('panel:toggle-maximize', () => {
    if (!panelWindow || panelWindow.isDestroyed()) return false;
    if (panelWindow.isMaximized()) {
      panelWindow.unmaximize();
      return false;
    } else {
      panelWindow.maximize();
      return true;
    }
  });

  ipcMain.handle('panel:toggle-pin', () => {
    if (!panelWindow || panelWindow.isDestroyed()) return true;
    const next = !panelWindow.isAlwaysOnTop();
    panelWindow.setAlwaysOnTop(next, next ? 'floating' : 'normal');
    return next;
  });

  ipcMain.on('orb:move', (_, { dx, dy }) => {
    if (!orbWindow || orbWindow.isDestroyed()) return;
    const b = orbWindow.getBounds();
    orbWindow.setPosition(Math.round(b.x + dx), Math.round(b.y + dy));
  });

  ipcMain.on('orb:save-pos', () => {
    if (!orbWindow || orbWindow.isDestroyed()) return;
    const b = orbWindow.getBounds();
    saveConfig({ orbPosition: { x: b.x, y: b.y } });
  });

  ipcMain.on('orb:set-expanded', (_, expanded) => {
    resizeOrb(Boolean(expanded));
  });

  ipcMain.on('app:quit', () => {
    app.isQuitting = true;
    app.quit();
  });

  ipcMain.on('action:start-snip', (_, mode) => {
    startSnipOverlay(mode || 'ask');
  });

  ipcMain.on('action:scan-fullscreen', (_, mode) => {
    scanFullScreen(mode);
  });

  ipcMain.on('action:check-highlighted', (_, mode) => {
    captureHighlightedText(mode || 'ask', false);
  });

  ipcMain.on('capture:complete', (_, { croppedDataUrl }) => {
    if (captureWindow && !captureWindow.isDestroyed()) {
      captureWindow.close();
      captureWindow = null;
    }
    if (!croppedDataUrl) return;

    if (pendingSnipMode === 'answer_key_img') {
      const cfg = loadConfig();
      saveConfig({
        answerKey: {
          ...cfg.answerKey,
          imageDataUrl: croppedDataUrl,
          updatedAt: new Date().toISOString(),
        },
      });
      broadcastOrbStatus();
      sendPayloadToPanel({
        targetTab: 'answerkey',
        source: 'answer-key-captured',
        imageDataUrl: croppedDataUrl,
      });
      return;
    }

    sendPayloadToPanel({
      source: 'snip',
      imageDataUrl: croppedDataUrl,
      mode: pendingSnipMode,
      autoRun: pendingSnipMode !== 'ask',
    });
  });

  ipcMain.on('capture:cancel', () => {
    if (captureWindow && !captureWindow.isDestroyed()) {
      captureWindow.close();
      captureWindow = null;
    }
  });

  ipcMain.handle('config:get', () => loadConfig());

  ipcMain.handle('config:save', (_, partial) => {
    const updated = saveConfig(partial);
    broadcastOrbStatus();
    setupClipboardWatcher();
    return updated;
  });

  ipcMain.handle('answerKey:save', (_, answerKey) => {
    const updated = saveConfig({
      answerKey: {
        ...answerKey,
        updatedAt: new Date().toISOString(),
      },
    });
    broadcastOrbStatus();
    return updated.answerKey;
  });

  ipcMain.handle('answerKey:clear', () => {
    const updated = saveConfig({
      answerKey: {
        title: '',
        text: '',
        imageDataUrl: '',
        updatedAt: null,
      },
    });
    broadcastOrbStatus();
    return updated.answerKey;
  });

  ipcMain.handle('history:get', () => loadHistory());

  ipcMain.handle('history:clear', () => clearHistory());

  ipcMain.handle('ai:run', async (_, payload) => {
    const cfg = loadConfig();
    try {
      const markdown = await runAI(cfg, payload);
      const history = addHistoryItem({
        mode: payload.mode,
        text: payload.text || payload.followUp || '',
        hasImage: Boolean(payload.imageDataUrl),
        markdown,
      });
      return { ok: true, markdown, history };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });

  ipcMain.handle('ai:test', async (_, configOverride) => {
    const cfg = { ...loadConfig(), ...(configOverride || {}) };
    try {
      const text = await testConnection(cfg);
      return { ok: true, text };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });
}

app.on('second-instance', () => {
  if (orbWindow && !orbWindow.isDestroyed()) {
    orbWindow.show();
    orbWindow.focus();
  }
  positionAndShowPanel('result');
});

app.whenReady().then(() => {
  createOrbWindow();
  createPanelWindow();
  createTray();
  registerShortcuts();
  setupIPC();
  setupClipboardWatcher();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (clipboardTimer) clearInterval(clipboardTimer);
});
