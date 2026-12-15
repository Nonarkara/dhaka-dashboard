#!/usr/bin/env node
/**
 * Unit falsifiers for src/gibs-png.ts — the tile decoder the satellite gate
 * trusts to tell a real GIBS observation from a blank placeholder.
 *
 * Fixtures are synthetic PNGs built here (correct CRCs, real zlib streams,
 * planted scanline filters), so each verdict traces to bytes this file made.
 * Mutations cover the decoder's refusal paths: corrupt signature, truncated
 * chunks, missing end, interlace, bad filter, oversized header, wrong bit
 * depth, short scanlines. One documented leniency is pinned as-is: chunk
 * CRCs are skipped, not verified (integrity comes from TLS transport plus
 * the content checks below, never from the CRC field).
 * Run: node --import ./scripts/lib/ts-resolver.mjs scripts/test-gibs-png.mjs
 */
import assert from 'node:assert/strict';
import zlib from 'node:zlib';

const { inspectGibsTile, decodeGibsPalette, workerInflate } = await import('../src/gibs-png.ts');
const inflate = async bytes => new Uint8Array(zlib.inflateSync(bytes));

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = bytes => {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), Buffer.from(data)]);
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function ihdr(width, height, colorType, { bitDepth = 8, interlace = 0 } = {}) {
  const b = Buffer.alloc(13);
  b.writeUInt32BE(width, 0); b.writeUInt32BE(height, 4);
  b[8] = bitDepth; b[9] = colorType; b[12] = interlace;
  return chunk('IHDR', b);
}

// rows: array of {filter: 0|1|2|5, bytes: Uint8Array} with bytes ALREADY in
// stored (filtered) form — the caller encodes filters explicitly per case.
function png({ width, height, colorType = 3, palette = null, transparency = null, rows, interlace = 0, bitDepth = 8, iend = true, truncateIdat = false }) {
  const parts = [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ihdr(width, height, colorType, { bitDepth, interlace })];
  if (palette) parts.push(chunk('PLTE', palette));
  if (transparency) parts.push(chunk('tRNS', transparency));
  const raw = Buffer.concat(rows.map(r => Buffer.concat([Buffer.from([r.filter]), Buffer.from(r.bytes)])));
  const idat = chunk('IDAT', zlib.deflateSync(raw));
  parts.push(truncateIdat ? idat.subarray(0, idat.length - 6) : idat);
  if (iend) parts.push(chunk('IEND', Buffer.alloc(0)));
  return new Uint8Array(Buffer.concat(parts));
}

const P = { rows: indices => [{ filter: 0, bytes: Uint8Array.from(indices) }] };

// 1. Palette tile with both extremes present carries content.
{
  const tile = png({ width: 4, height: 1, palette: [0, 0, 0, 255, 255, 255], rows: P.rows([0, 1, 0, 1]) });
  const v = await inspectGibsTile(tile, inflate);
  assert.deepEqual(v, { hasData: true, reason: 'has-content', range: 255 });
}
// 2. A single uniform colour is the placeholder signature.
{
  const tile = png({ width: 4, height: 1, palette: [0, 0, 0, 255, 255, 255], rows: P.rows([0, 0, 0, 0]) });
  assert.deepEqual(await inspectGibsTile(tile, inflate), { hasData: false, reason: 'uniform-colour', range: 0 });
}
// 3. All-transparent palette pixels: nothing opaque to measure.
{
  const tile = png({ width: 2, height: 1, palette: [0, 0, 0, 255, 255, 255], transparency: [0, 0], rows: P.rows([0, 0]) });
  assert.deepEqual(await inspectGibsTile(tile, inflate), { hasData: false, reason: 'no-opaque-pixels' });
}
// 4. Transparent pixels are skipped; the opaque remainder still measures.
{
  const tile = png({ width: 3, height: 1, palette: [9, 9, 9, 0, 0, 0, 255, 255, 255], transparency: [0], rows: P.rows([0, 1, 2]) });
  assert.deepEqual(await inspectGibsTile(tile, inflate), { hasData: true, reason: 'has-content', range: 255 });
}
// 5-8. True-colour and friends through the inspector.
{
  const rgb = png({ width: 2, height: 1, colorType: 2, rows: P.rows([0, 0, 0, 255, 255, 255]) });
  assert.deepEqual(await inspectGibsTile(rgb, inflate), { hasData: true, reason: 'has-content', range: 255 });
  await assert.rejects(() => decodeGibsPalette(rgb, inflate), /not a palette image/);
  const rgbaClear = png({ width: 2, height: 1, colorType: 6, rows: P.rows([200, 10, 10, 0, 10, 200, 10, 0]) });
  assert.deepEqual(await inspectGibsTile(rgbaClear, inflate), { hasData: false, reason: 'no-opaque-pixels' });
  const gray = png({ width: 2, height: 1, colorType: 0, rows: P.rows([0, 255]) });
  assert.deepEqual(await inspectGibsTile(gray, inflate), { hasData: true, reason: 'has-content', range: 255 });
  const la = png({ width: 2, height: 1, colorType: 4, rows: P.rows([255, 0, 0, 0]) });
  assert.deepEqual(await inspectGibsTile(la, inflate), { hasData: false, reason: 'no-opaque-pixels' });
}
// 9-16. Refusal paths all read as not-a-png through the inspector.
{
  const good = png({ width: 2, height: 1, palette: [0, 0, 0, 255, 255, 255], rows: P.rows([0, 1]) });
  const badSig = Uint8Array.from(good); badSig[0] = 0;
  assert.equal((await inspectGibsTile(badSig, inflate)).reason, 'not-a-png');
  const truncated = png({ width: 2, height: 1, palette: [0, 0, 0, 255, 255, 255], rows: P.rows([0, 1]), truncateIdat: true });
  assert.equal((await inspectGibsTile(truncated, inflate)).reason, 'not-a-png');
  const noEnd = png({ width: 2, height: 1, palette: [0, 0, 0, 255, 255, 255], rows: P.rows([0, 1]), iend: false });
  assert.equal((await inspectGibsTile(noEnd, inflate)).reason, 'not-a-png');
  const interlaced = png({ width: 2, height: 1, palette: [0, 0, 0, 255, 255, 255], rows: P.rows([0, 1]), interlace: 1 });
  assert.equal((await inspectGibsTile(interlaced, inflate)).reason, 'not-a-png');
  const badFilter = png({ width: 2, height: 1, palette: [0, 0, 0, 255, 255, 255], rows: [{ filter: 5, bytes: Uint8Array.from([0, 1]) }] });
  assert.equal((await inspectGibsTile(badFilter, inflate)).reason, 'not-a-png');
  const sixteenBit = png({ width: 2, height: 1, colorType: 2, bitDepth: 16, rows: P.rows([0, 0, 0, 0, 255, 255, 255, 0]) });
  assert.equal((await inspectGibsTile(sixteenBit, inflate)).reason, 'not-a-png');
  const shortRows = png({ width: 4, height: 2, palette: [0, 0, 0, 255, 255, 255], rows: P.rows([0, 1]) });
  assert.equal((await inspectGibsTile(shortRows, inflate)).reason, 'not-a-png', 'scanline count must match the header');
  const oversized = png({ width: 2000, height: 2000, palette: [0, 0, 0], rows: P.rows([0]) });
  assert.equal((await inspectGibsTile(oversized, inflate)).reason, 'not-a-png');
  assert.equal((await inspectGibsTile(new Uint8Array(0), inflate)).reason, 'not-a-png');
  assert.equal((await inspectGibsTile(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), inflate)).reason, 'not-a-png', 'JPEG bytes are not a PNG');
}
// 17. Filtered rows decode back to the planted indices (Sub on row 0, Up on row 1).
{
  // Row 0 planted [1,2,4,4] stored Sub-filtered (bpp=1): [1, 1, 2, 0]
  // Row 1 planted [4,4,2,1] stored Up-filtered vs row 0: [3, 2, 254, 253]
  const tile = png({
    width: 4, height: 2, palette: [0, 0, 0, 40, 40, 40, 80, 80, 80, 120, 120, 120, 200, 200, 200],
    rows: [
      { filter: 1, bytes: Uint8Array.from([1, 1, 2, 0]) },
      { filter: 2, bytes: Uint8Array.from([3, 2, 254, 253]) },
    ],
  });
  const raster = await decodeGibsPalette(tile, inflate);
  assert.deepEqual([...raster.indices], [1, 2, 4, 4, 4, 4, 2, 1]);
  assert.deepEqual([...raster.palette.slice(0, 6)], [0, 0, 0, 40, 40, 40]);
  assert.equal(raster.width, 4); assert.equal(raster.height, 2);
}
// 18. Chunk CRCs are skipped, not verified (documented leniency, pinned).
{
  const tile = Uint8Array.from(png({ width: 2, height: 1, palette: [0, 0, 0, 255, 255, 255], rows: P.rows([0, 1]) }));
  tile[tile.length - 1] ^= 0xff; // corrupt the IEND CRC
  assert.equal((await inspectGibsTile(tile, inflate)).hasData, true);
}
// 19. workerInflate round-trips a zlib stream through DecompressionStream.
{
  const payload = new TextEncoder().encode('dhaka-tile-payload-0123456789'.repeat(40));
  const inflated = await workerInflate(new Uint8Array(zlib.deflateSync(payload)));
  assert.deepEqual([...inflated], [...payload]);
}

console.log('✓ GIBS PNG decoder: 19 fixture groups — content, uniform, transparent, refused, filtered and inflated paths all verdict as planted.');
