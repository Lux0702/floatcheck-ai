const orbBtn = document.getElementById('orbBtn');
const quickMenu = document.getElementById('quickMenu');
const keyDot = document.getElementById('keyDot');
const keyBadge = document.getElementById('keyBadge');
const pulseRing = document.getElementById('pulseRing');

let isExpanded = false;
let isDragging = false;
let didDrag = false;
let lastScreenX = 0;
let lastScreenY = 0;
let pulseTimeout = null;

function setExpanded(next) {
  isExpanded = next;
  if (isExpanded) {
    quickMenu.classList.remove('hidden');
  } else {
    quickMenu.classList.add('hidden');
  }
  window.floatAPI.setOrbExpanded(isExpanded);
}

orbBtn.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  isDragging = true;
  didDrag = false;
  lastScreenX = e.screenX;
  lastScreenY = e.screenY;
});

window.addEventListener('mousemove', (e) => {
  if (!isDragging) return;
  const dx = e.screenX - lastScreenX;
  const dy = e.screenY - lastScreenY;
  if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
    didDrag = true;
    lastScreenX = e.screenX;
    lastScreenY = e.screenY;
    window.floatAPI.moveOrb(dx, dy);
  }
});

window.addEventListener('mouseup', () => {
  if (!isDragging) return;
  isDragging = false;
  if (didDrag) {
    window.floatAPI.saveOrbPos();
  } else {
    pulseRing.classList.add('hidden');
    setExpanded(!isExpanded);
  }
});

// Right click opens panel directly
orbBtn.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  setExpanded(false);
  window.floatAPI.openPanel('result');
});

document.querySelectorAll('[data-action]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const action = btn.getAttribute('data-action');
    setExpanded(false);

    if (action === 'snip') {
      window.floatAPI.startSnip('ask');
    } else if (action === 'scan') {
      window.floatAPI.scanFullScreen();
    } else if (action === 'highlight') {
      window.floatAPI.checkHighlightedText('ask');
    } else if (action === 'answerkey') {
      window.floatAPI.openPanel('answerkey');
    } else if (action === 'panel') {
      window.floatAPI.openPanel('result');
    } else if (action === 'settings') {
      window.floatAPI.openPanel('settings');
    } else if (action === 'quit') {
      window.floatAPI.quitApp();
    }
  });
});

window.floatAPI.onOrbStatus((status) => {
  if (status.forceCollapse) {
    isExpanded = false;
    quickMenu.classList.add('hidden');
    return;
  }
  if (typeof status.hasAnswerKey === 'boolean') {
    keyDot.classList.toggle('hidden', !status.hasAnswerKey);
    keyBadge.classList.toggle('hidden', !status.hasAnswerKey);
  }
  if (status.clipboardPulse) {
    pulseRing.classList.remove('hidden');
    if (pulseTimeout) clearTimeout(pulseTimeout);
    pulseTimeout = setTimeout(() => {
      pulseRing.classList.add('hidden');
    }, 4500);
  }
});
