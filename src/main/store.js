const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const DEFAULT_CONFIG = {
  provider: 'gemini', // 'gemini' | 'openai' | 'custom'
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash',
  openaiApiKey: '',
  openaiModel: 'gpt-4o-mini',
  customBaseUrl: 'https://api.openai.com/v1',
  customApiKey: '',
  customModel: 'gpt-4o-mini',
  targetLang: 'Tiếng Việt',
  explainStyle: 'short', // 'short' | 'detailed'
  autoWatchClipboard: false,
  orbPosition: null, // { x, y }
  panelSize: { width: 600, height: 740 },
  answerKey: {
    title: '',
    text: '',
    imageDataUrl: '',
    updatedAt: null,
  },
};

function getConfigPath() {
  return path.join(app.getPath('userData'), 'floatcheck-config.json');
}

function getHistoryPath() {
  return path.join(app.getPath('userData'), 'floatcheck-history.json');
}

function loadConfig() {
  try {
    const filePath = getConfigPath();
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        panelSize: {
          ...DEFAULT_CONFIG.panelSize,
          ...(parsed.panelSize || {}),
        },
        answerKey: {
          ...DEFAULT_CONFIG.answerKey,
          ...(parsed.answerKey || {}),
        },
      };
    }
  } catch (err) {
    console.error('Failed to load config:', err);
  }
  return {
    ...DEFAULT_CONFIG,
    panelSize: { ...DEFAULT_CONFIG.panelSize },
    answerKey: { ...DEFAULT_CONFIG.answerKey },
  };
}

function saveConfig(partial) {
  const current = loadConfig();
  const next = {
    ...current,
    ...partial,
    panelSize: partial.panelSize
      ? { ...current.panelSize, ...partial.panelSize }
      : current.panelSize,
    answerKey: partial.answerKey
      ? { ...current.answerKey, ...partial.answerKey }
      : current.answerKey,
  };
  try {
    const filePath = getConfigPath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(next, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save config:', err);
  }
  return next;
}

function loadHistory() {
  try {
    const filePath = getHistoryPath();
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    console.error('Failed to load history:', err);
  }
  return [];
}

function saveHistory(items) {
  try {
    const filePath = getHistoryPath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(items.slice(0, 20), null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save history:', err);
  }
}

function addHistoryItem(entry) {
  const list = loadHistory();
  const item = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    mode: entry.mode || 'check_ai',
    text: (entry.text || '').slice(0, 2000),
    hasImage: Boolean(entry.hasImage),
    markdown: entry.markdown || '',
  };
  list.unshift(item);
  const trimmed = list.slice(0, 20);
  saveHistory(trimmed);
  return trimmed;
}

function clearHistory() {
  saveHistory([]);
  return [];
}

module.exports = {
  DEFAULT_CONFIG,
  loadConfig,
  saveConfig,
  loadHistory,
  addHistoryItem,
  clearHistory,
};
