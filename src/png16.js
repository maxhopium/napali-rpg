// Minimal PNG decoder for grayscale heightmaps (8- or 16-bit, non-interlaced).
// Canvas 2D can't read 16-bit samples (it quantises to 8-bit RGBA), so we parse the file ourselves:
// collect the IDAT chunks, inflate them with the browser's built-in DecompressionStream('deflate')
// (zlib format, exactly what PNG uses), then undo the per-row filters.

async function inflate(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('DecompressionStream not supported');
  const ds = new DecompressionStream('deflate');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}

export async function decodePNG(buffer) {
  const b = new Uint8Array(buffer);
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) if (b[i] !== sig[i]) throw new Error('not a PNG');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 8, width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = []; let idatLen = 0;
  while (p < b.length) {
    const len = dv.getUint32(p); const type = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]);
    const data = b.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { width = dv.getUint32(p + 8); height = dv.getUint32(p + 12); bitDepth = b[p + 16]; colorType = b[p + 17]; interlace = b[p + 20]; }
    else if (type === 'IDAT') { idat.push(data); idatLen += len; }
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (colorType !== 0) throw new Error('heightmap PNG must be grayscale (color type 0), got ' + colorType);
  if (bitDepth !== 16 && bitDepth !== 8) throw new Error('unsupported bit depth ' + bitDepth);
  if (interlace) throw new Error('interlaced PNG not supported');
  const z = new Uint8Array(idatLen); let o = 0; for (const c of idat) { z.set(c, o); o += c.length; }
  const raw = await inflate(z);
  const bpp = bitDepth / 8, stride = width * bpp;
  if (raw.length < height * (stride + 1)) throw new Error('truncated PNG data');
  const cur = new Uint8Array(stride), prev = new Uint8Array(stride);
  const out = bitDepth === 16 ? new Uint16Array(width * height) : new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, up = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = row[i];
      if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) { const pp = a + up - c, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      cur[i] = v & 255;
    }
    const ro = y * width;
    if (bitDepth === 16) for (let x = 0; x < width; x++) out[ro + x] = (cur[x * 2] << 8) | cur[x * 2 + 1];
    else out.set(cur, ro);
    prev.set(cur);
  }
  return { width, height, bitDepth, data: out };
}
