import fs from "fs";
import path from "path";
import zlib from "zlib";

const publicDir = path.resolve(process.cwd(), "public");
if (!fs.existsSync(publicDir)) {
  fs.mkdirSync(publicDir, { recursive: true });
}

// CRC32 helper for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([lenBuf, combined, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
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
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function lerp(a, b, t) {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function sdRoundedRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return outside + inside - r;
}

function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const v0x = cx - ax;
  const v0y = cy - ay;
  const v1x = bx - ax;
  const v1y = by - ay;
  const v2x = px - ax;
  const v2y = py - ay;

  const dot00 = v0x * v0x + v0y * v0y;
  const dot01 = v0x * v1x + v0y * v1y;
  const dot02 = v0x * v2x + v0y * v2y;
  const dot11 = v1x * v1x + v1y * v1y;
  const dot12 = v1x * v2x + v1y * v2y;

  const denom = dot00 * dot11 - dot01 * dot01;
  if (denom === 0) return false;
  const inv = 1 / denom;
  const u = (dot11 * dot02 - dot01 * dot12) * inv;
  const v = (dot00 * dot12 - dot01 * dot02) * inv;
  return u >= 0 && v >= 0 && u + v <= 1;
}

function inRect(x, y, x0, y0, x1, y1) {
  return x >= x0 && x <= x1 && y >= y0 && y <= y1;
}

// Geometric bold "S" + "F" vector bitmap in normalized [0..1] glyph space
function inSFMonogram(ex, ey) {
  // Position glyphs neatly left-of-center so the red Play disc sits harmoniously bottom-right
  const sx = ex - 0.14;
  const sy = ey - 0.25;
  const sw = 0.28;
  const sh = 0.44;
  const t = 0.082; // bold stroke

  let hitS = false;
  if (sx >= 0 && sx <= sw && sy >= 0 && sy <= sh) {
    // Top bar
    if (inRect(sx, sy, 0.015, 0, sw, t)) hitS = true;
    // Upper left bar
    if (inRect(sx, sy, 0, 0.015, t, sh * 0.52)) hitS = true;
    // Middle bar
    if (inRect(sx, sy, 0.015, sh * 0.5 - t * 0.5, sw - 0.015, sh * 0.5 + t * 0.5)) hitS = true;
    // Lower right bar
    if (inRect(sx, sy, sw - t, sh * 0.48, sw, sh - 0.015)) hitS = true;
    // Bottom bar
    if (inRect(sx, sy, 0, sh - t, sw - 0.015, sh)) hitS = true;
  }

  // "F" monogram slightly overlapping right half
  const fx = ex - 0.46;
  const fy = ey - 0.25;
  const fw = 0.26;
  const fh = 0.44;

  let hitF = false;
  if (fx >= 0 && fx <= fw && fy >= 0 && fy <= fh) {
    // Stem
    if (inRect(fx, fy, 0, 0, t, fh)) hitF = true;
    // Top bar
    if (inRect(fx, fy, 0, 0, fw, t)) hitF = true;
    // Mid bar
    if (inRect(fx, fy, 0, fh * 0.44 - t * 0.45, fw * 0.82, fh * 0.44 + t * 0.55)) hitF = true;
  }

  return hitS || hitF;
}

function renderSFCrestPixel(nx, ny, ex, ey, maskable) {
  // Deep pure black obsidian gradient
  const gradT = clamp01(nx * 0.45 + ny * 0.55);
  let r = lerp(20, 0, gradT);
  let g = lerp(20, 0, gradT);
  let b = lerp(24, 2, gradT);

  // Radial crimson glow centered slightly behind SF + Play
  const dx = (nx - 0.5) * 2;
  const dy = (ny - 0.46) * 2;
  const dist = Math.hypot(dx, dy);
  if (dist < 1.05) {
    const glow = Math.pow(1 - dist / 1.05, 2.2) * 0.42;
    r = lerp(r, 239, glow);
    g = lerp(g, 52, glow);
    b = lerp(b, 52, glow);
  }

  // Diagonal subtle sheen
  if (nx * 1.15 + ny * 0.55 < 0.72) {
    r = lerp(r, 255, 0.025);
    g = lerp(g, 255, 0.025);
    b = lerp(b, 255, 0.025);
  }

  // Crisp red/silver crest border (non-maskable)
  if (!maskable) {
    const dBorder = Math.abs(sdRoundedRect(nx, ny, 0.5, 0.5, 0.455, 0.455, 0.19));
    if (dBorder < 0.011) {
      const bt = clamp01(nx * 0.6 + ny * 0.4);
      const borderA = clamp01(1 - dBorder / 0.011) * 0.85;
      const br = lerp(239, 220, bt);
      const bg = lerp(68, 38, bt);
      const bb = lerp(68, 38, bt);
      r = lerp(r, br, borderA);
      g = lerp(g, bg, borderA);
      b = lerp(b, bb, borderA);
    }
  }

  // Crisp white/silver "SF" monogram
  if (inSFMonogram(ex, ey)) {
    const lt = clamp01((ey - 0.24) / 0.48);
    r = lerp(255, 212, lt);
    g = lerp(255, 212, lt);
    b = lerp(255, 218, lt);
  }

  // Red Play Badge Disc (lower-right accent anchor)
  const px = 0.735;
  const py = 0.685;
  const pr = 0.165;
  const dPlay = Math.hypot(ex - px, ey - py);

  // Soft outer red shadow halo around Play disc
  if (dPlay >= pr && dPlay < pr + 0.1) {
    const halo = Math.pow(1 - (dPlay - pr) / 0.1, 2) * 0.42;
    r = lerp(r, 239, halo);
    g = lerp(g, 52, halo);
    b = lerp(b, 52, halo);
  }

  if (dPlay < pr) {
    if (dPlay > pr - 0.022) {
      // Crisp crimson ring
      r = 239;
      g = 68;
      b = 68;
    } else {
      // Pure black interior disc
      r = 10;
      g = 10;
      b = 12;
      // Vibrant crimson Play triangle
      const inPlay = pointInTriangle(
        ex,
        ey,
        px - 0.048,
        py - 0.075,
        px + 0.078,
        py,
        px - 0.048,
        py + 0.075
      );
      if (inPlay) {
        const pt = clamp01((ey - (py - 0.075)) / 0.15);
        r = lerp(255, 220, pt);
        g = lerp(88, 38, pt);
        b = lerp(88, 38, pt);
      }
    }
  }

  return [Math.round(r), Math.round(g), Math.round(b), 255];
}

function renderSquareIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const scale = maskable ? 0.66 : 0.92;
  const samples = size <= 64 ? 3 : 2;
  const invSamples = 1 / (samples * samples);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rr = 0;
      let gg = 0;
      let bb = 0;
      let aa = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const nx = (x + (sx + 0.5) / samples) / size;
          const ny = (y + (sy + 0.5) / samples) / size;

          if (!maskable && sdRoundedRect(nx, ny, 0.5, 0.5, 0.5, 0.5, 0.22) > 0) {
            continue;
          }

          const ex = (nx - 0.5) / scale + 0.5;
          const ey = (ny - 0.5) / scale + 0.5;
          const [r, g, b, a] = renderSFCrestPixel(nx, ny, ex, ey, maskable);
          rr += r;
          gg += g;
          bb += b;
          aa += a;
        }
      }

      const idx = (y * size + x) * 4;
      buf[idx] = Math.round(rr * invSamples);
      buf[idx + 1] = Math.round(gg * invSamples);
      buf[idx + 2] = Math.round(bb * invSamples);
      buf[idx + 3] = Math.round(aa * invSamples);
    }
  }
  return encodePng(size, size, buf);
}

function renderTvBanner(width = 320, height = 180) {
  const buf = Buffer.alloc(width * height * 4);
  const cx = width * 0.5;
  const cy = height * 0.5;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const nx = x / width;
      const ny = y / height;

      let r = lerp(18, 0, nx * 0.45 + ny * 0.55);
      let g = lerp(18, 0, nx * 0.45 + ny * 0.55);
      let b = lerp(22, 2, nx * 0.45 + ny * 0.55);

      // Subtle crimson spotlight behind centered SF emblem
      const dx = (x - cx) / (width * 0.42);
      const dy = (y - cy) / (height * 0.65);
      const dist = Math.hypot(dx, dy);
      if (dist < 1) {
        const glow = Math.pow(1 - dist, 2.2) * 0.44;
        r = lerp(r, 239, glow);
        g = lerp(g, 52, glow);
        b = lerp(b, 52, glow);
      }

      // Centered SF + Play emblem
      const ex = (x - cx) / (height * 0.86) + 0.5;
      const ey = (y - cy) / (height * 0.86) + 0.5;

      if (inSFMonogram(ex, ey)) {
        const lt = clamp01((ey - 0.24) / 0.48);
        r = lerp(255, 212, lt);
        g = lerp(255, 212, lt);
        b = lerp(255, 218, lt);
      }

      const px = 0.735;
      const py = 0.685;
      const pr = 0.165;
      const dPlay = Math.hypot(ex - px, ey - py);
      if (dPlay < pr) {
        if (dPlay > pr - 0.022) {
          r = 239;
          g = 68;
          b = 68;
        } else {
          r = 10;
          g = 10;
          b = 12;
          if (
            pointInTriangle(
              ex,
              ey,
              px - 0.048,
              py - 0.075,
              px + 0.078,
              py,
              px - 0.048,
              py + 0.075
            )
          ) {
            r = 239;
            g = 68;
            b = 68;
          }
        }
      }

      // Crisp crimson hairline frame border
      if (x < 3 || x >= width - 3 || y < 3 || y >= height - 3) {
        r = lerp(r, 239, 0.55);
        g = lerp(g, 68, 0.55);
        b = lerp(b, 68, 0.55);
      }

      buf[idx] = Math.round(r);
      buf[idx + 1] = Math.round(g);
      buf[idx + 2] = Math.round(b);
      buf[idx + 3] = 255;
    }
  }
  return encodePng(width, height, buf);
}

const targets = [
  { name: "favicon-32x32.png", render: () => renderSquareIcon(32, false) },
  { name: "pwa-192x192.png", render: () => renderSquareIcon(192, false) },
  { name: "pwa-512x512.png", render: () => renderSquareIcon(512, false) },
  { name: "pwa-maskable-512x512.png", render: () => renderSquareIcon(512, true) },
  { name: "apple-touch-icon.png", render: () => renderSquareIcon(180, false) },
  { name: "tv-banner.png", render: () => renderTvBanner(320, 180) },
];

const force = process.argv.includes("--force");
let generatedCount = 0;

for (const item of targets) {
  const outPath = path.join(publicDir, item.name);
  if (force || !fs.existsSync(outPath)) {
    fs.writeFileSync(outPath, item.render());
    generatedCount++;
  }
}

if (generatedCount > 0) {
  console.log(`[StreamFlow] Generated ${generatedCount} SF black-and-red icon(s) in public/`);
} else {
  console.log("[StreamFlow] SF icons already present in public/");
}
