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
    raw[rowStart] = 0; // filter None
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
  const invDenom = 1 / denom;
  const u = (dot11 * dot02 - dot01 * dot12) * invDenom;
  const v = (dot00 * dot12 - dot01 * dot02) * invDenom;
  return u >= 0 && v >= 0 && u + v <= 1;
}

function renderSquareIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const scale = maskable ? 0.68 : 0.84;
  const cx = size * 0.5;
  const cy = size * 0.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const nx = x / size;
      const ny = y / size;

      // Rich deep AuraCine purple backdrop
      const gradT = nx * 0.45 + ny * 0.55;
      let r = lerp(26, 8, gradT);
      let g = lerp(10, 4, gradT);
      let b = lerp(52, 16, gradT);

      // Subtle radial purple glow behind emblem
      const dx = (x - cx) / (size * 0.5);
      const dy = (y - cy) / (size * 0.5);
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 0.85) {
        const glow = Math.pow(1 - dist / 0.85, 2) * 0.48;
        r = lerp(r, 147, glow);
        g = lerp(g, 51, glow);
        b = lerp(b, 234, glow);
      }

      // Emblem normalized coordinates
      const ex = (x - cx) / (size * 0.5 * scale) * 0.5 + 0.5;
      const ey = (y - cy) / (size * 0.5 * scale) * 0.5 + 0.5;

      // Outer rounded square crest border (non-maskable)
      if (!maskable) {
        const bx = Math.abs(nx - 0.5);
        const by = Math.abs(ny - 0.5);
        if (Math.max(bx, by) > 0.45 && Math.max(bx, by) < 0.468) {
          r = lerp(r, 168, 0.35);
          g = lerp(g, 85, 0.35);
          b = lerp(b, 247, 0.35);
        }
      }

      // Stylized "A" monogram
      const inOuterA = pointInTriangle(ex, ey, 0.5, 0.12, 0.84, 0.88, 0.16, 0.88);
      const inInnerHole = pointInTriangle(ex, ey, 0.5, 0.34, 0.62, 0.64, 0.38, 0.64);
      const inBottomCut = pointInTriangle(ex, ey, 0.5, 0.72, 0.67, 0.88, 0.33, 0.88);

      if (inOuterA && !inInnerHole && !inBottomCut) {
        const ct = (ex + ey) * 0.5;
        r = lerp(192, 124, ct);
        g = lerp(132, 58, ct);
        b = lerp(252, 237, ct);
      }

      // Crisp white play triangle accent inside lower-center of "A"
      const inPlay = pointInTriangle(ex, ey, 0.455, 0.665, 0.58, 0.745, 0.455, 0.825);
      if (inPlay) {
        r = 255;
        g = 255;
        b = 255;
      }

      buf[idx] = Math.round(r);
      buf[idx + 1] = Math.round(g);
      buf[idx + 2] = Math.round(b);
      buf[idx + 3] = 255;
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

      let r = lerp(24, 8, nx * 0.5 + ny * 0.5);
      let g = lerp(9, 4, nx * 0.5 + ny * 0.5);
      let b = lerp(48, 16, nx * 0.5 + ny * 0.5);

      const dx = (x - cx) / (width * 0.45);
      const dy = (y - cy) / (height * 0.65);
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 1) {
        const glow = Math.pow(1 - dist, 2) * 0.5;
        r = lerp(r, 147, glow);
        g = lerp(g, 51, glow);
        b = lerp(b, 234, glow);
      }

      // Centered Emblem on TV Banner
      const ex = (x - cx) / (height * 0.62) + 0.5;
      const ey = (y - cy) / (height * 0.62) + 0.5;
      const inOuterA = pointInTriangle(ex, ey, 0.5, 0.12, 0.84, 0.88, 0.16, 0.88);
      const inInnerHole = pointInTriangle(ex, ey, 0.5, 0.34, 0.62, 0.64, 0.38, 0.64);
      const inBottomCut = pointInTriangle(ex, ey, 0.5, 0.72, 0.67, 0.88, 0.33, 0.88);

      if (inOuterA && !inInnerHole && !inBottomCut) {
        r = lerp(192, 139, ey);
        g = lerp(132, 92, ey);
        b = lerp(252, 246, ey);
      }

      const inPlay = pointInTriangle(ex, ey, 0.455, 0.665, 0.58, 0.745, 0.455, 0.825);
      if (inPlay) {
        r = 255;
        g = 255;
        b = 255;
      }

      // Subtle frame border
      if (x < 3 || x >= width - 3 || y < 3 || y >= height - 3) {
        r = lerp(r, 168, 0.35);
        g = lerp(g, 85, 0.35);
        b = lerp(b, 247, 0.35);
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
  console.log(`[AuraCine] Generated ${generatedCount} fallback icon(s) in public/`);
} else {
  console.log("[AuraCine] Using committed 3D gold & neon-purple icons in public/");
}
