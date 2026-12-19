import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectPhotoBytes, detectMagicFormat } from './ceac-jpeg-check.mjs';

function makeIccDescProfile(name, { mluc = false, trailingNote = '' } = {}) {
  let tagPayload;
  if (mluc) {
    // ICC v4 'mluc' header (16 bytes) + 1 record (12 bytes) + UTF-16BE string
    const strBytes = new Uint8Array(name.length * 2);
    for (let i = 0; i < name.length; i += 1) {
      const code = name.charCodeAt(i);
      strBytes[i * 2] = (code >> 8) & 0xff;
      strBytes[i * 2 + 1] = code & 0xff;
    }
    tagPayload = new Uint8Array(28 + strBytes.length);
    tagPayload.set(new TextEncoder().encode('mluc'), 0);
    // record count = 1, record size = 12
    tagPayload[11] = 1;
    tagPayload[15] = 12;
    // string length at offset 20, string offset at 24 (= 28)
    const dv = new DataView(tagPayload.buffer);
    dv.setUint32(20, strBytes.length, false);
    dv.setUint32(24, 28, false);
    tagPayload.set(strBytes, 28);
  } else {
    const asciiBytes = new TextEncoder().encode(name + '\0');
    tagPayload = new Uint8Array(12 + asciiBytes.length);
    tagPayload.set(new TextEncoder().encode('desc'), 0);
    const dv = new DataView(tagPayload.buffer);
    dv.setUint32(8, asciiBytes.length, false);
    tagPayload.set(asciiBytes, 12);
  }

  const noteBytes = new TextEncoder().encode(trailingNote);
  // 128-byte header + 4-byte tag count + 12-byte tag entry = 144 bytes before tagPayload
  const total = 144 + tagPayload.length + noteBytes.length;
  const icc = new Uint8Array(total);
  const dv = new DataView(icc.buffer);
  dv.setUint32(0, total, false);
  dv.setUint32(128, 1, false); // 1 tag
  icc.set(new TextEncoder().encode('desc'), 132);
  dv.setUint32(136, 144, false);
  dv.setUint32(140, tagPayload.length, false);
  icc.set(tagPayload, 144);
  icc.set(noteBytes, 144 + tagPayload.length);
  return icc;
}

function makeSyntheticJpeg({
  width = 600,
  height = 600,
  marker = 0xc0,
  bitDepth = 8,
  components = 3,
  exactTotalBytes = null,
  padBytes = 90_000,
  iccBytes = null,
  splitIccReverse = false,
  orientation = 1,
  bigEndianLongExif = false,
} = {}) {
  const parts = [Uint8Array.from([0xff, 0xd8])];

  if (orientation !== null) {
    let exif;
    if (bigEndianLongExif) {
      exif = new Uint8Array([
        0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
        0x4d, 0x4d, 0x00, 0x2a,             // MM, 42
        0x00, 0x00, 0x00, 0x08,             // IFD0 offset = 8
        0x00, 0x01,                         // 1 entry
        0x01, 0x12, 0x00, 0x04,             // tag 0x0112, LONG
        0x00, 0x00, 0x00, 0x01,             // count = 1
        0x00, 0x00, 0x00, orientation & 0xff,
        0x00, 0x00, 0x00, 0x00,
      ]);
    } else {
      exif = new Uint8Array([
        0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
        0x49, 0x49, 0x2a, 0x00,             // II, 42
        0x08, 0x00, 0x00, 0x00,             // IFD0 offset = 8
        0x01, 0x00,                         // 1 entry
        0x12, 0x01, 0x03, 0x00,             // tag 0x0112, SHORT
        0x01, 0x00, 0x00, 0x00,             // count = 1
        orientation & 0xff, (orientation >> 8) & 0xff, 0x00, 0x00,
        0x00, 0x00, 0x00, 0x00,
      ]);
    }
    const len = exif.length + 2;
    parts.push(Uint8Array.from([0xff, 0xe1, (len >> 8) & 0xff, len & 0xff]), exif);
  }

  if (iccBytes) {
    if (splitIccReverse) {
      const mid = Math.floor(iccBytes.length / 2);
      const chunks = [
        { seq: 2, data: iccBytes.subarray(mid) },
        { seq: 1, data: iccBytes.subarray(0, mid) },
      ];
      for (const c of chunks) {
        const prefix = new TextEncoder().encode('ICC_PROFILE\0');
        const payload = new Uint8Array(14 + c.data.length);
        payload.set(prefix, 0);
        payload[12] = c.seq;
        payload[13] = 2;
        payload.set(c.data, 14);
        const len = payload.length + 2;
        parts.push(Uint8Array.from([0xff, 0xe2, (len >> 8) & 0xff, len & 0xff]), payload);
      }
    } else {
      const prefix = new TextEncoder().encode('ICC_PROFILE\0');
      const payload = new Uint8Array(14 + iccBytes.length);
      payload.set(prefix, 0);
      payload[12] = 1;
      payload[13] = 1;
      payload.set(iccBytes, 14);
      const len = payload.length + 2;
      parts.push(Uint8Array.from([0xff, 0xe2, (len >> 8) & 0xff, len & 0xff]), payload);
    }
  }

  const sof = Uint8Array.from([
    0xff, marker, 0x00, 0x0b, bitDepth,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    components, 0x01, 0x11, 0x00,
  ]);
  parts.push(sof);
  parts.push(Uint8Array.from([0xff, 0xda, 0x00, 0x02]));

  const headerAndTrailer = parts.reduce((n, p) => n + p.length, 0) + 2;
  const fill = exactTotalBytes !== null ? Math.max(0, exactTotalBytes - headerAndTrailer) : padBytes;
  if (fill > 0) parts.push(new Uint8Array(fill));
  parts.push(Uint8Array.from([0xff, 0xd9]));

  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

test('passes compliant 600x600 baseline 24-bit sRGB JPEG under 240,000 bytes and <= 20:1', () => {
  const buf = makeSyntheticJpeg({
    width: 600,
    height: 600,
    marker: 0xc0,
    padBytes: 90_000,
    iccBytes: makeIccDescProfile('sRGB IEC61966-2.1'),
    orientation: 1,
  });
  const r = inspectPhotoBytes(buf);
  assert.equal(r.format, 'jpeg');
  assert.equal(r.encoding, 'baseline');
  assert.equal(r.bitDepth, 8);
  assert.equal(r.components, 3);
  assert.equal(r.iccProfile, 'sRGB');
  assert.equal(r.exifOrientation, 1);
  assert.equal(r.passAllBinaryChecks, true);
});

test('detects Apple ICC v4 mluc UTF-16BE Display P3 even when raw bytes mention sRGB elsewhere and chunks arrive out of order', () => {
  const icc = makeIccDescProfile('Display P3', { mluc: true, trailingNote: 'compatible with sRGB fallback' });
  const buf = makeSyntheticJpeg({
    width: 600,
    height: 600,
    iccBytes: icc,
    splitIccReverse: true,
    padBytes: 90_000,
  });
  const r = inspectPhotoBytes(buf);
  assert.equal(r.iccProfile, 'Display P3');
  assert.equal(r.ds160Checks.srgbSafe, false);
  assert.equal(r.passAllBinaryChecks, false);
});

test('enforces exact integer 20:1 boundary on 1200x1200 (215,950 fails, 216,000 passes)', () => {
  const failBuf = makeSyntheticJpeg({ width: 1200, height: 1200, exactTotalBytes: 215_950 });
  const rFail = inspectPhotoBytes(failBuf);
  assert.equal(rFail.bytes, 215_950);
  assert.equal(rFail.ds160Checks.compressionRatioAtMost20, false);
  assert.equal(rFail.passAllBinaryChecks, false);

  const passBuf = makeSyntheticJpeg({ width: 1200, height: 1200, exactTotalBytes: 216_000 });
  const rPass = inspectPhotoBytes(passBuf);
  assert.equal(rPass.bytes, 216_000);
  assert.equal(rPass.ds160Checks.compressionRatioAtMost20, true);
  assert.equal(rPass.passAllBinaryChecks, true);
});

test('flags progressive JPEG, extended sequential SOF1, grayscale 1-component, and big-endian EXIF LONG orientation 6', () => {
  const prog = inspectPhotoBytes(makeSyntheticJpeg({ marker: 0xc2, padBytes: 90_000, orientation: 6, bigEndianLongExif: true }));
  assert.equal(prog.encoding, 'progressive');
  assert.equal(prog.ds160Checks.isBaseline, false);
  assert.equal(prog.exifOrientation, 6);
  assert.equal(prog.ds160Checks.orientationBaked, false);

  const ext = inspectPhotoBytes(makeSyntheticJpeg({ marker: 0xc1, padBytes: 90_000 }));
  assert.equal(ext.encoding, 'extended_sequential');
  assert.equal(ext.ds160Checks.isBaseline, false);

  const gray = inspectPhotoBytes(makeSyntheticJpeg({ components: 1, padBytes: 90_000 }));
  assert.equal(gray.ds160Checks.is24BitColor, false);
  assert.equal(gray.passAllBinaryChecks, false);
});

test('detects renamed PNG and WebP magic bytes', () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  assert.equal(detectMagicFormat(png), 'png');
  const webp = new TextEncoder().encode('RIFF\x00\x00\x00\x00WEBP');
  assert.equal(detectMagicFormat(webp), 'webp');
});
