const canvas = document.getElementById('bgCanvas');
const ctx = canvas.getContext('2d');
const sizeTag = document.getElementById('sizeTag');

let sourceImg = null;
let selecting = false;
let startX = 0;
let startY = 0;
let curX = 0;
let curY = 0;

function draw() {
  if (!sourceImg) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Draw full frozen screenshot
  ctx.drawImage(sourceImg, 0, 0, w, h);

  // Dimmed backdrop
  ctx.fillStyle = 'rgba(2, 6, 23, 0.48)';
  ctx.fillRect(0, 0, w, h);

  if (selecting) {
    const rx = Math.min(startX, curX);
    const ry = Math.min(startY, curY);
    const rw = Math.abs(curX - startX);
    const rh = Math.abs(curY - startY);

    if (rw > 2 && rh > 2) {
      // Clear selection cutout by redrawing crisp image region
      const scaleX = sourceImg.naturalWidth / w;
      const scaleY = sourceImg.naturalHeight / h;
      ctx.drawImage(
        sourceImg,
        rx * scaleX,
        ry * scaleY,
        rw * scaleX,
        rh * scaleY,
        rx,
        ry,
        rw,
        rh
      );

      // Selection border
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.strokeRect(rx + 1, ry + 1, rw - 2, rh - 2);
    }
  }
}

window.floatAPI.onCaptureInit(({ dataUrl }) => {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  sourceImg = new Image();
  sourceImg.onload = () => {
    draw();
  };
  sourceImg.src = dataUrl;
});

window.addEventListener('mousedown', (e) => {
  if (e.button === 2) {
    window.floatAPI.captureCancel();
    return;
  }
  if (e.button !== 0 || !sourceImg) return;
  selecting = true;
  startX = e.clientX;
  startY = e.clientY;
  curX = e.clientX;
  curY = e.clientY;
  draw();
});

window.addEventListener('mousemove', (e) => {
  if (!selecting) return;
  curX = e.clientX;
  curY = e.clientY;
  draw();

  const rw = Math.abs(curX - startX);
  const rh = Math.abs(curY - startY);
  if (rw > 6 && rh > 6) {
    sizeTag.style.display = 'block';
    sizeTag.textContent = `${Math.round(rw)} × ${Math.round(rh)}`;
    sizeTag.style.left = `${Math.min(Math.min(startX, curX), window.innerWidth - 90)}px`;
    sizeTag.style.top = `${Math.max(8, Math.min(startY, curY) - 26)}px`;
  }
});

window.addEventListener('mouseup', (e) => {
  if (!selecting || !sourceImg) return;
  selecting = false;
  sizeTag.style.display = 'none';

  const rx = Math.min(startX, e.clientX);
  const ry = Math.min(startY, e.clientY);
  const rw = Math.abs(e.clientX - startX);
  const rh = Math.abs(e.clientY - startY);

  if (rw < 10 || rh < 10) {
    window.floatAPI.captureCancel();
    return;
  }

  const scaleX = sourceImg.naturalWidth / canvas.width;
  const scaleY = sourceImg.naturalHeight / canvas.height;
  const sx = Math.round(rx * scaleX);
  const sy = Math.round(ry * scaleY);
  const sw = Math.max(1, Math.round(rw * scaleX));
  const sh = Math.max(1, Math.round(rh * scaleY));

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  const octx = out.getContext('2d');
  octx.drawImage(sourceImg, sx, sy, sw, sh, 0, 0, sw, sh);

  const croppedDataUrl = out.toDataURL('image/png');
  window.floatAPI.captureComplete({ croppedDataUrl });
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    window.floatAPI.captureCancel();
  }
});

window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.floatAPI.captureCancel();
});
