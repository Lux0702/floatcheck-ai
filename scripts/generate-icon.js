// Generates a crisp 256x256 PNG and valid Windows ICO file in assets/
// Pure Node.js (uses built-in zlib), zero external dependencies.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const assetsDir = path.join(__dirname, '..', 'assets');
fs.mkdirSync(assetsDir, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const crc = crc32(Buffer.concat([typeBuf, data]));
  crcBuf.writeUInt32BE(crc, 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter type 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function clamp(v, lo = 0, hi = 255) {
  return Math.max(lo, Math.min(hi, Math.round(v)));
}

function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.44;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const dist = Math.hypot(dx, dy);

      // Soft circular badge with indigo-to-cyan gradient
      const aa = Math.max(0, Math.min(1, r - dist + 1.2));
      if (aa <= 0) {
        buf[idx] = 0;
        buf[idx + 1] = 0;
        buf[idx + 2] = 0;
        buf[idx + 3] = 0;
        continue;
      }

      const t = (x + y) / (2 * size);
      // Deep indigo (#4F46E5) -> Electric cyan (#06B6D4)
      let cr = 79 + (6 - 79) * t;
      let cg = 70 + (182 - 70) * t;
      let cb = 229 + (212 - 229) * t;

      // Subtle glossy highlight at top-left
      const hlDist = Math.hypot(dx + size * 0.14, dy + size * 0.16);
      const hl = Math.max(0, 1 - hlDist / (size * 0.42));
      cr += hl * 48;
      cg += hl * 56;
      cb += hl * 64;

      // White inner ring near edge
      const ringDist = Math.abs(dist - r * 0.88);
      const ringAlpha = Math.max(0, 1 - ringDist / (size * 0.022)) * 0.28;
      cr = cr * (1 - ringAlpha) + 255 * ringAlpha;
      cg = cg * (1 - ringAlpha) + 255 * ringAlpha;
      cb = cb * (1 - ringAlpha) + 255 * ringAlpha;

      // Checkmark glyph (representing "Check & Verify")
      const s = size;
      const d1 = distToSegment(x, y, s * 0.30, s * 0.52, s * 0.44, s * 0.66);
      const d2 = distToSegment(x, y, s * 0.44, s * 0.66, s * 0.72, s * 0.36);
      const checkDist = Math.min(d1, d2);
      const stroke = s * 0.055;
      const checkAlpha = Math.max(0, Math.min(1, stroke - checkDist + 1.2));

      // Sparkle star at top-right inside circle
      const sx = x - s * 0.68;
      const sy = y - s * 0.66;
      const starDist = Math.min(
        Math.hypot(sx, sy * 3.2),
        Math.hypot(sx * 3.2, sy)
      );
      const starAlpha = Math.max(0, Math.min(1, s * 0.065 - starDist + 1.0));

      const fgAlpha = Math.max(checkAlpha, starAlpha * 0.92);
      cr = cr * (1 - fgAlpha) + 255 * fgAlpha;
      cg = cg * (1 - fgAlpha) + 255 * fgAlpha;
      cb = cb * (1 - fgAlpha) + 255 * fgAlpha;

      buf[idx] = clamp(cr);
      buf[idx + 1] = clamp(cg);
      buf[idx + 2] = clamp(cb);
      buf[idx + 3] = clamp(aa * 255);
    }
  }
  return encodePNG(size, size, buf);
}

// ICO format wrapping PNG (supported on Windows Vista+ and electron-builder)
function buildICO(pngBuffers, sizes) {
  const count = pngBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(count, 4);

  const entries = [];
  let offset = 6 + count * 16;
  for (let i = 0; i < count; i++) {
    const entry = Buffer.alloc(16);
    const sz = sizes[i] >= 256 ? 0 : sizes[i];
    entry[0] = sz;
    entry[1] = sz;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(pngBuffers[i].length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += pngBuffers[i].length;
  }
  return Buffer.concat([header, ...entries, ...pngBuffers]);
}

const png256 = renderIcon(256);
const png64 = renderIcon(64);
const png32 = renderIcon(32);

fs.writeFileSync(path.join(assetsDir, 'icon.png'), png256);
fs.writeFileSync(path.join(assetsDir, 'icon.ico'), buildICO([png256, png64, png32], [256, 64, 32]));
console.log('Generated assets/icon.png and assets/icon.ico successfully.');
