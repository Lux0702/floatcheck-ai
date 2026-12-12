// State
let currentImageDataUrl = '';
let currentAnswerKeyImg = '';
let lastResultMarkdown = '';
let cachedConfig = null;
let cachedHistory = [];
let inputCollapsed = false;

// DOM elements
const tabBtns = document.querySelectorAll('.tab-btn');
const tabPanes = document.querySelectorAll('.tab-pane');
const tabKeyDot = document.getElementById('tabKeyDot');
const btnCheckKey = document.getElementById('btnCheckKey');
const btnPin = document.getElementById('btnPin');
const btnMax = document.getElementById('btnMax');

const inputDrawer = document.getElementById('inputDrawer');
const inputCollapseBar = document.getElementById('inputCollapseBar');
const inputSummaryText = document.getElementById('inputSummaryText');
const btnExpandInput = document.getElementById('btnExpandInput');
const btnToggleInput = document.getElementById('btnToggleInput');
const btnHistory = document.getElementById('btnHistory');
const historyDrawer = document.getElementById('historyDrawer');

const inputText = document.getElementById('inputText');
const imgPreviewWrap = document.getElementById('imgPreviewWrap');
const imgPreview = document.getElementById('imgPreview');
const btnClearImg = document.getElementById('btnClearImg');

const resultTitle = document.getElementById('resultTitle');
const resultBody = document.getElementById('resultBody');
const btnCopyResult = document.getElementById('btnCopyResult');
const followUpInput = document.getElementById('followUpInput');
const btnSendFollowUp = document.getElementById('btnSendFollowUp');

// Answer key elements
const akTitle = document.getElementById('akTitle');
const akText = document.getElementById('akText');
const akFileInput = document.getElementById('akFileInput');
const akImgPreviewWrap = document.getElementById('akImgPreviewWrap');
const akImgPreview = document.getElementById('akImgPreview');
const btnRemoveKeyImg = document.getElementById('btnRemoveKeyImg');
const akStatus = document.getElementById('akStatus');

// Settings elements
const cfgProvider = document.getElementById('cfgProvider');
const boxGemini = document.getElementById('boxGemini');
const boxOpenAI = document.getElementById('boxOpenAI');
const boxCustom = document.getElementById('boxCustom');
const cfgGeminiKey = document.getElementById('cfgGeminiKey');
const cfgGeminiModel = document.getElementById('cfgGeminiModel');
const cfgOpenAIKey = document.getElementById('cfgOpenAIKey');
const cfgOpenAIModel = document.getElementById('cfgOpenAIModel');
const cfgCustomUrl = document.getElementById('cfgCustomUrl');
const cfgCustomKey = document.getElementById('cfgCustomKey');
const cfgCustomModel = document.getElementById('cfgCustomModel');
const cfgLang = document.getElementById('cfgLang');
const cfgExplain = document.getElementById('cfgExplain');
const cfgWatchClip = document.getElementById('cfgWatchClip');
const cfgStatus = document.getElementById('cfgStatus');

// --- Safe Lightweight Markdown Renderer (supports GFM tables, code, lists, bold, italic) ---
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cleanLatexSymbols(text) {
  return String(text)
    .replace(/\$\\checkmark\$/g, '✓')
    .replace(/\\checkmark/g, '✓')
    .replace(/\$\\times\$/g, '✗')
    .replace(/\$\\rightarrow\$/g, '→')
    .replace(/\$\\Rightarrow\$/g, '⇒');
}

function renderInline(text) {
  let out = escapeHtml(cleanLatexSymbols(text));
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return out;
}

function renderMarkdown(md) {
  if (!md) return '';
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  let html = '';
  let inCode = false;
  let codeLines = [];
  let inList = false;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim().startsWith('```')) {
      if (inList) { html += '</ul>'; inList = false; }
      if (!inCode) {
        inCode = true;
        codeLines = [];
      } else {
        inCode = false;
        html += `<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`;
      }
      i++;
      continue;
    }

    if (inCode) {
      codeLines.push(line);
      i++;
      continue;
    }

    // Table detection
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
    ) {
      if (inList) { html += '</ul>'; inList = false; }
      const parseRow = (r) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());

      const headers = parseRow(line);
      html += '<table><thead><tr>';
      headers.forEach((h) => { html += `<th>${renderInline(h)}</th>`; });
      html += '</tr></thead><tbody>';
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        const cols = parseRow(lines[i]);
        html += '<tr>';
        cols.forEach((c) => { html += `<td>${renderInline(c)}</td>`; });
        html += '</tr>';
        i++;
      }
      html += '</tbody></table>';
      continue;
    }

    // Bullet list
    const listMatch = line.match(/^\s*[-*•]\s+(.+)$/);
    if (listMatch) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${renderInline(listMatch[1])}</li>`;
      i++;
      continue;
    } else if (inList) {
      html += '</ul>';
      inList = false;
    }

    // Headings
    const hMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      html += `<h${level}>${renderInline(hMatch[2])}</h${level}>`;
      i++;
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('> ')) {
      html += `<blockquote>${renderInline(line.trim().slice(2))}</blockquote>`;
      i++;
      continue;
    }

    if (line.trim() === '') {
      i++;
      continue;
    }

    html += `<p>${renderInline(line)}</p>`;
    i++;
  }

  if (inList) html += '</ul>';
  if (inCode) html += `<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`;
  return html;
}

// --- Tab Navigation ---
function switchTab(tabName) {
  tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
  tabPanes.forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));
}

tabBtns.forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

document.getElementById('btnHide').addEventListener('click', () => {
  window.floatAPI.hidePanel();
});

btnPin.addEventListener('click', async () => {
  const pinned = await window.floatAPI.togglePinPanel();
  btnPin.classList.toggle('active-pin', pinned);
  btnPin.title = pinned
    ? 'Đang ghim luôn nổi trên cùng (Nhấp để tắt)'
    : 'Đã bỏ ghim (Nhấp để ghim luôn nổi)';
});

btnMax.addEventListener('click', async () => {
  const maxed = await window.floatAPI.toggleMaximizePanel();
  btnMax.textContent = maxed ? '❐' : '⛶';
});

function setInputCollapsed(collapsed) {
  inputCollapsed = collapsed;
  inputDrawer.classList.toggle('hidden', collapsed);
  inputCollapseBar.classList.toggle('hidden', !collapsed);
  btnToggleInput.textContent = collapsed ? '▾ Hiện khung nhập' : '▴ Đọc rộng';

  if (collapsed) {
    const snippet = inputText.value.trim().slice(0, 42);
    if (currentImageDataUrl && snippet) {
      inputSummaryText.textContent = `🖼️ Ảnh + "${snippet}..."`;
    } else if (currentImageDataUrl) {
      inputSummaryText.textContent = '🖼️ Đã đính kèm ảnh chụp màn hình';
    } else if (snippet) {
      inputSummaryText.textContent = `📝 "${snippet}${inputText.value.trim().length > 42 ? '...' : ''}"`;
    } else {
      inputSummaryText.textContent = '📖 Đang ở chế độ đọc rộng';
    }
  }
}

btnExpandInput.addEventListener('click', () => setInputCollapsed(false));
btnToggleInput.addEventListener('click', () => setInputCollapsed(!inputCollapsed));

function renderHistoryDrawer() {
  if (!cachedHistory.length) {
    historyDrawer.innerHTML = `<div class="empty-state" style="padding:6px;">Chưa có lịch sử kiểm tra nào.</div>`;
    return;
  }
  const rows = cachedHistory
    .map((item, idx) => {
      const time = new Date(item.createdAt).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const label = MODE_LABELS[item.mode] || 'Kết quả';
      const preview = item.text
        ? item.text.slice(0, 38)
        : item.hasImage
          ? '(Ảnh chụp màn hình)'
          : '';
      return `<button class="history-item" data-hidx="${idx}">
        <span class="h-main"><b>${escapeHtml(label)}</b> ${escapeHtml(preview)}</span>
        <span class="h-time">${time}</span>
      </button>`;
    })
    .join('');

  historyDrawer.innerHTML = `${rows}<div class="history-footer"><button id="btnClearHistory" class="mini-btn">🗑️ Xóa lịch sử</button></div>`;

  historyDrawer.querySelectorAll('.history-item').forEach((el) => {
    el.addEventListener('click', () => {
      const item = cachedHistory[Number(el.dataset.hidx)];
      if (!item) return;
      showSavedResult(item);
      historyDrawer.classList.add('hidden');
    });
  });

  const clearBtn = document.getElementById('btnClearHistory');
  if (clearBtn) {
    clearBtn.addEventListener('click', async () => {
      cachedHistory = await window.floatAPI.clearHistory();
      updateHistoryButton();
      renderHistoryDrawer();
    });
  }
}

function updateHistoryButton() {
  btnHistory.textContent = cachedHistory.length ? `🕘 Lịch sử (${cachedHistory.length})` : '🕘 Lịch sử';
}

function showSavedResult(item) {
  if (!item) return;
  lastResultMarkdown = item.markdown || '';
  resultTitle.textContent = MODE_LABELS[item.mode] || 'Kết quả đã lưu';
  resultBody.innerHTML = renderMarkdown(lastResultMarkdown);
  btnCopyResult.classList.toggle('hidden', !lastResultMarkdown);
  setInputCollapsed(true);
}

btnHistory.addEventListener('click', () => {
  const isHidden = historyDrawer.classList.contains('hidden');
  if (isHidden) {
    renderHistoryDrawer();
    historyDrawer.classList.remove('hidden');
  } else {
    historyDrawer.classList.add('hidden');
  }
});

// --- Preview helpers ---
function setInputImage(dataUrl) {
  currentImageDataUrl = dataUrl || '';
  if (currentImageDataUrl) {
    imgPreview.src = currentImageDataUrl;
    imgPreviewWrap.classList.remove('hidden');
  } else {
    imgPreview.src = '';
    imgPreviewWrap.classList.add('hidden');
  }
}

function setAnswerKeyImage(dataUrl) {
  currentAnswerKeyImg = dataUrl || '';
  if (currentAnswerKeyImg) {
    akImgPreview.src = currentAnswerKeyImg;
    akImgPreviewWrap.classList.remove('hidden');
    btnRemoveKeyImg.classList.remove('hidden');
  } else {
    akImgPreview.src = '';
    akImgPreviewWrap.classList.add('hidden');
    btnRemoveKeyImg.classList.add('hidden');
  }
}

btnClearImg.addEventListener('click', () => setInputImage(''));

// Allow Ctrl+V image paste in Result tab or Answer Key tab
window.addEventListener('paste', (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (!file) continue;
      const reader = new FileReader();
      reader.onload = () => {
        const activeTab = document.querySelector('.tab-pane.active')?.id;
        if (activeTab === 'tab-answerkey') {
          setAnswerKeyImage(reader.result);
        } else {
          setInputImage(reader.result);
        }
      };
      reader.readAsDataURL(file);
      break;
    }
  }
});

// --- Run AI ---
const MODE_LABELS = {
  translate: '🌐 Dịch nhanh',
  grammar: '✍️ Kiểm tra ngữ pháp Anh / Trung',
  check_ai: '🎓 Chế độ 1: Tra đáp án AI',
  check_key: '✅ Chế độ 2: Chấm theo Đáp án đã gửi',
  followup: '💬 Trả lời câu hỏi tiếp theo',
};

async function executeAI(mode, extra = {}) {
  const text = inputText.value.trim();
  const imageDataUrl = currentImageDataUrl;

  if (mode !== 'followup' && !text && !imageDataUrl) {
    resultBody.innerHTML = `<div class="error-box">Chưa có nội dung để kiểm tra. Hãy dán chữ, chụp vùng màn hình, hoặc bấm Quét toàn trang.</div>`;
    return;
  }

  resultTitle.textContent = MODE_LABELS[mode] || 'Kết quả';
  btnCopyResult.classList.add('hidden');
  resultBody.innerHTML = `<div class="loading-box"><div class="spinner"></div><span>AI đang phân tích...</span></div>`;

  const res = await window.floatAPI.runAI({
    mode,
    text,
    imageDataUrl,
    ...extra,
  });

  if (!res.ok) {
    resultBody.innerHTML = `<div class="error-box">⚠️ ${escapeHtml(res.error)}</div>`;
    return;
  }

  lastResultMarkdown = res.markdown;
  if (Array.isArray(res.history)) {
    cachedHistory = res.history;
    updateHistoryButton();
  }
  resultBody.innerHTML = renderMarkdown(res.markdown);
  btnCopyResult.classList.remove('hidden');
  setInputCollapsed(true);
}

document.querySelectorAll('.act-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    executeAI(btn.dataset.mode);
  });
});

btnCopyResult.addEventListener('click', async () => {
  if (!lastResultMarkdown) return;
  await navigator.clipboard.writeText(lastResultMarkdown);
  btnCopyResult.textContent = '✓ Đã copy';
  setTimeout(() => { btnCopyResult.textContent = '📋 Copy'; }, 1500);
});

async function handleFollowUp() {
  const q = followUpInput.value.trim();
  if (!q) return;
  followUpInput.value = '';
  await executeAI('followup', {
    followUp: q,
    previousResult: lastResultMarkdown,
  });
}

btnSendFollowUp.addEventListener('click', handleFollowUp);
followUpInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleFollowUp();
});

// Capture bar buttons
document.getElementById('btnSnip').addEventListener('click', () => {
  window.floatAPI.startSnip('ask');
});
document.getElementById('btnScanPage').addEventListener('click', () => {
  window.floatAPI.scanFullScreen();
});
document.getElementById('btnClipboard').addEventListener('click', () => {
  window.floatAPI.checkHighlightedText('ask');
});

// --- Answer Key Tab ---
function updateAnswerKeyIndicators(ak) {
  const hasKey = Boolean(ak?.text?.trim() || ak?.imageDataUrl);
  tabKeyDot.classList.toggle('hidden', !hasKey);
  btnCheckKey.classList.toggle('has-key', hasKey);
  btnCheckKey.textContent = hasKey ? '✅ So Đáp án đã gửi (Sẵn sàng)' : '✅ So Đáp án đã gửi';
}

document.getElementById('btnSnipKey').addEventListener('click', () => {
  window.floatAPI.startSnip('answer_key_img');
});

akFileInput.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => setAnswerKeyImage(reader.result);
  reader.readAsDataURL(file);
});

btnRemoveKeyImg.addEventListener('click', () => setAnswerKeyImage(''));

document.getElementById('btnSaveKey').addEventListener('click', async () => {
  const ak = await window.floatAPI.saveAnswerKey({
    title: akTitle.value.trim(),
    text: akText.value.trim(),
    imageDataUrl: currentAnswerKeyImg,
  });
  updateAnswerKeyIndicators(ak);
  akStatus.className = 'status-msg';
  akStatus.textContent = '✓ Đã lưu Đáp án chuẩn! Giờ bạn có thể quét trang để chấm nhanh.';
});

document.getElementById('btnClearKey').addEventListener('click', async () => {
  const ak = await window.floatAPI.clearAnswerKey();
  akTitle.value = '';
  akText.value = '';
  setAnswerKeyImage('');
  updateAnswerKeyIndicators(ak);
  akStatus.className = 'status-msg';
  akStatus.textContent = 'Đã xóa Đáp án chuẩn.';
});

document.getElementById('btnScanWithKey').addEventListener('click', async () => {
  // Save current edits first before scanning
  await window.floatAPI.saveAnswerKey({
    title: akTitle.value.trim(),
    text: akText.value.trim(),
    imageDataUrl: currentAnswerKeyImg,
  });
  window.floatAPI.scanFullScreen('check_key');
});

// --- Settings Tab ---
function syncProviderBoxes() {
  const p = cfgProvider.value;
  boxGemini.classList.toggle('hidden', p !== 'gemini');
  boxOpenAI.classList.toggle('hidden', p !== 'openai');
  boxCustom.classList.toggle('hidden', p !== 'custom');
}

cfgProvider.addEventListener('change', syncProviderBoxes);

function readSettingsForm() {
  return {
    provider: cfgProvider.value,
    geminiApiKey: cfgGeminiKey.value.trim(),
    geminiModel: cfgGeminiModel.value,
    openaiApiKey: cfgOpenAIKey.value.trim(),
    openaiModel: cfgOpenAIModel.value,
    customBaseUrl: cfgCustomUrl.value.trim(),
    customApiKey: cfgCustomKey.value.trim(),
    customModel: cfgCustomModel.value.trim(),
    targetLang: cfgLang.value,
    explainStyle: cfgExplain.value,
    autoWatchClipboard: cfgWatchClip.checked,
  };
}

document.getElementById('btnSaveCfg').addEventListener('click', async () => {
  cachedConfig = await window.floatAPI.saveConfig(readSettingsForm());
  cfgStatus.className = 'status-msg';
  cfgStatus.textContent = '✓ Đã lưu cài đặt thành công!';
});

document.getElementById('btnTestCfg').addEventListener('click', async () => {
  cfgStatus.className = 'status-msg';
  cfgStatus.textContent = 'Đang kiểm tra kết nối AI...';
  const res = await window.floatAPI.testConnection(readSettingsForm());
  if (res.ok) {
    cfgStatus.className = 'status-msg';
    cfgStatus.textContent = `✓ ${res.text.slice(0, 80)}`;
  } else {
    cfgStatus.className = 'status-msg err';
    cfgStatus.textContent = `✕ ${res.error}`;
  }
});

// --- Initial Load & IPC Listeners ---
async function init() {
  cachedConfig = await window.floatAPI.getConfig();
  cfgProvider.value = cachedConfig.provider || 'gemini';
  cfgGeminiKey.value = cachedConfig.geminiApiKey || '';
  cfgGeminiModel.value = cachedConfig.geminiModel || 'gemini-2.5-flash';
  cfgOpenAIKey.value = cachedConfig.openaiApiKey || '';
  cfgOpenAIModel.value = cachedConfig.openaiModel || 'gpt-4o-mini';
  cfgCustomUrl.value = cachedConfig.customBaseUrl || 'https://api.openai.com/v1';
  cfgCustomKey.value = cachedConfig.customApiKey || '';
  cfgCustomModel.value = cachedConfig.customModel || 'gpt-4o-mini';
  cfgLang.value = cachedConfig.targetLang || 'Tiếng Việt';
  cfgExplain.value = cachedConfig.explainStyle || 'short';
  cfgWatchClip.checked = Boolean(cachedConfig.autoWatchClipboard);
  syncProviderBoxes();

  akTitle.value = cachedConfig.answerKey?.title || '';
  akText.value = cachedConfig.answerKey?.text || '';
  setAnswerKeyImage(cachedConfig.answerKey?.imageDataUrl || '');
  updateAnswerKeyIndicators(cachedConfig.answerKey);

  // Restore last saved result so closing/reopening never loses your work
  cachedHistory = await window.floatAPI.getHistory();
  updateHistoryButton();
  if (cachedHistory.length > 0) {
    showSavedResult(cachedHistory[0]);
  }
}

window.floatAPI.onSwitchTab((tab) => {
  switchTab(tab);
});

window.floatAPI.onPanelPayload((payload) => {
  if (payload.targetTab) {
    switchTab(payload.targetTab);
  }

  if (payload.source === 'answer-key-captured') {
    setAnswerKeyImage(payload.imageDataUrl);
    updateAnswerKeyIndicators({ text: akText.value, imageDataUrl: payload.imageDataUrl });
    akStatus.className = 'status-msg';
    akStatus.textContent = '✓ Đã chụp ảnh Đáp án chuẩn!';
    return;
  }

  if (payload.source === 'error') {
    resultBody.innerHTML = `<div class="error-box">⚠️ ${escapeHtml(payload.error)}</div>`;
    return;
  }

  if (payload.source === 'empty') {
    resultBody.innerHTML = `<div class="empty-state">${escapeHtml(payload.info)}</div>`;
    return;
  }

  if (typeof payload.text === 'string') {
    inputText.value = payload.text;
  } else if (payload.imageDataUrl) {
    inputText.value = '';
  }

  if (payload.imageDataUrl) {
    setInputImage(payload.imageDataUrl);
  } else if (payload.source === 'text') {
    setInputImage('');
  }

  if (payload.autoRun && payload.mode && payload.mode !== 'ask') {
    executeAI(payload.mode);
  } else {
    setInputCollapsed(false);
    resultTitle.textContent = 'Đã nhận nội dung — Chọn thao tác bên trên';
    resultBody.innerHTML = `<div class="empty-state">Chọn <b>🌐 Dịch nhanh</b>, <b>✍️ Ngữ pháp</b>, <b>🎓 Tra đáp án AI</b>, hoặc <b>✅ So Đáp án đã gửi</b>.</div>`;
  }
});

init();
