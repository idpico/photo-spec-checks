#!/usr/bin/env node
/**
 * ceac-jpeg-check.mjs
 * Zero-dependency browser & Node.js ESM binary inspector for passport & visa upload files
 * (US State Department DS-160 / DV 20:1 compression ratio, Baseline vs Progressive,
 * 24-bit color depth, ICC color profile desc/mluc UTF-16BE, and EXIF orientation).
 *
 * MIT License — Copyright (c) 2026 Homestead Goods LLC (https://idpico.com)
 */

const SOF_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
const PROGRESSIVE_SOF = new Set([0xc2, 0xc6, 0xca, 0xce]);

function rawAscii(buf, start, len) {
  let out = '';
  const end = Math.min(buf.length, start + len);
  for (let i = start; i < end; i += 1) {
    out += String.fromCharCode(buf[i]);
  }
  return out;
}

const u16be = (b, o) => (b[o] << 8) | b[o + 1];
const u32be = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;

export function detectMagicFormat(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (
    b.length >= 8 &&
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  ) return 'png';
  if (b.length >= 12 && rawAscii(b, 0, 4) === 'RIFF' && rawAscii(b, 8, 4) === 'WEBP') return 'webp';
  if (b.length >= 12 && rawAscii(b, 4, 4) === 'ftyp') {
    const brand = rawAscii(b, 8, 4).toLowerCase();
    if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(brand)) return 'heic';
    if (/^(avif|avis)$/.test(brand)) return 'avif';
  }
  return 'unknown';
}

function parseExifOrientation(tiff) {
  if (!tiff || tiff.length < 8) return null;
  const little = tiff[0] === 0x49 && tiff[1] === 0x49;
  if (!little && !(tiff[0] === 0x4d && tiff[1] === 0x4d)) return null;
  const r16 = (o) => (little ? tiff[o] | (tiff[o + 1] << 8) : (tiff[o] << 8) | tiff[o + 1]);
  const r32 = (o) => (little
    ? (tiff[o] | (tiff[o + 1] << 8) | (tiff[o + 2] << 16) | (tiff[o + 3] << 24)) >>> 0
    : u32be(tiff, o));
  if (r16(2) !== 42) return null;
  const ifdPos = r32(4);
  if (ifdPos + 2 > tiff.length) return null;
  const count = Math.min(r16(ifdPos), 400);
  for (let i = 0; i < count; i += 1) {
    const entry = ifdPos + 2 + i * 12;
    if (entry + 12 > tiff.length) break;
    const tag = r16(entry);
    if (tag !== 0x0112) continue;
    const type = r16(entry + 2);
    const valCount = r32(entry + 4);
    if (valCount < 1) return null;
    const val = type === 3 ? r16(entry + 8) : type === 4 ? r32(entry + 8) : null;
    return val !== null && val >= 1 && val <= 8 ? val : null;
  }
  return null;
}

function readIccDescription(icc) {
  if (icc.length < 132) return '';
  const tagCount = Math.min(u32be(icc, 128), 256);
  for (let i = 0; i < tagCount && 132 + i * 12 + 12 <= icc.length; i += 1) {
    const at = 132 + i * 12;
    if (rawAscii(icc, at, 4) !== 'desc') continue;
    const off = u32be(icc, at + 4);
    const size = u32be(icc, at + 8);
    if (off + 12 > icc.length) return '';
    const type = rawAscii(icc, off, 4);
    if (type === 'desc') {
      const n = u32be(icc, off + 8);
      return rawAscii(icc, off + 12, Math.min(n, size, 200)).replace(/\0.*$/, '');
    }
    if (type === 'mluc' && off + 28 <= icc.length) {
      const strLen = u32be(icc, off + 20);
      const strOff = off + u32be(icc, off + 24);
      let s = '';
      for (let k = 0; k + 1 < Math.min(strLen, 400) && strOff + k + 1 < icc.length; k += 2) {
        s += String.fromCharCode((icc[strOff + k] << 8) | icc[strOff + k + 1]);
      }
      return s;
    }
    return '';
  }
  return '';
}

function classifyIccProfile(chunks) {
  if (!chunks.length) return 'untagged (assumed sRGB)';
  const ordered = [...chunks].sort((a, b) => a.seq - b.seq);
  const total = ordered.reduce((sum, c) => sum + c.data.length, 0);
  const icc = new Uint8Array(total);
  let offset = 0;
  for (const c of ordered) {
    icc.set(c.data, offset);
    offset += c.data.length;
  }
  const desc = readIccDescription(icc);
  if (/display\s*p3|dci-?p3|\bp3\b/i.test(desc)) return 'Display P3';
  if (/adobe\s*rgb/i.test(desc)) return 'Adobe RGB';
  if (/prophoto/i.test(desc)) return 'ProPhoto RGB';
  if (/srgb|iec\s*61966/i.test(desc)) return 'sRGB';
  return 'other ICC profile';
}

function sofEncodingName(marker) {
  if (marker === 0xc0) return 'baseline';
  if (marker === 0xc1) return 'extended_sequential';
  if (PROGRESSIVE_SOF.has(marker)) return 'progressive';
  if (marker === 0xc3 || marker === 0xc7 || marker === 0xcb || marker === 0xcf) return 'lossless';
  return 'other_sof';
}

export function inspectPhotoBytes(bytes) {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const format = detectMagicFormat(buf);
  const report = {
    format,
    bytes: buf.length,
    kbDecimal: Number((buf.length / 1000).toFixed(1)),
    kbBinary: Number((buf.length / 1024).toFixed(1)),
    width: null,
    height: null,
    bitDepth: null,
    components: null,
    encoding: null,
    iccProfile: 'untagged (assumed sRGB)',
    exifOrientation: 1,
    compressionRatio: null,
    ds160Checks: null,
    passAllBinaryChecks: false,
  };

  if (format !== 'jpeg') return report;

  let pos = 2;
  let exifParsed = false;
  const iccChunks = [];

  while (pos + 2 <= buf.length) {
    if (buf[pos] !== 0xff) break;
    while (pos < buf.length && buf[pos] === 0xff) pos += 1;
    if (pos >= buf.length) break;
    const marker = buf[pos];
    pos += 1;

    if (marker === 0x00 || marker === 0xd9 || marker === 0xda) break; // stuffed/EOI/SOS
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;

    if (pos + 2 > buf.length) break;
    const segLen = u16be(buf, pos);
    if (segLen < 2 || pos + segLen > buf.length) break;
    const payload = buf.subarray(pos + 2, pos + segLen);

    if (SOF_MARKERS.has(marker) && payload.length >= 6 && report.encoding === null) {
      report.encoding = sofEncodingName(marker);
      report.bitDepth = payload[0];
      report.height = u16be(payload, 1);
      report.width = u16be(payload, 3);
      report.components = payload[5];
    } else if (marker === 0xe1 && !exifParsed && payload.length >= 6 && rawAscii(payload, 0, 6) === 'Exif\0\0') {
      exifParsed = true;
      const ori = parseExifOrientation(payload.subarray(6));
      if (ori !== null) report.exifOrientation = ori;
    } else if (marker === 0xe2 && payload.length > 14 && rawAscii(payload, 0, 12) === 'ICC_PROFILE\0') {
      iccChunks.push({ seq: payload[12], data: payload.subarray(14) });
    }

    pos += segLen;
  }

  report.iccProfile = classifyIccProfile(iccChunks);

  const is24BitColor = report.bitDepth === 8 && report.components === 3;
  let exactRatioAtMost20 = false;

  if (report.width && report.height && report.components && report.bytes > 0) {
    const rawUncompressedBytes = report.width * report.height * report.components;
    report.compressionRatio = Number((rawUncompressedBytes / report.bytes).toFixed(2));
    exactRatioAtMost20 = is24BitColor && rawUncompressedBytes <= report.bytes * 20;
  }

  const ds160Checks = {
    isJpeg: report.format === 'jpeg',
    isBaseline: report.encoding === 'baseline',
    is24BitColor,
    isSquare: Boolean(report.width && report.height && report.width === report.height),
    dimensions600to1200: Boolean(
      report.width && report.height &&
      report.width >= 600 && report.width <= 1200 &&
      report.height >= 600 && report.height <= 1200
    ),
    under240kB: report.bytes <= 240_000,
    compressionRatioAtMost20: exactRatioAtMost20,
    orientationBaked: report.exifOrientation === 1,
    srgbSafe: report.iccProfile === 'sRGB' || report.iccProfile.startsWith('untagged'),
  };

  report.ds160Checks = ds160Checks;
  report.passAllBinaryChecks = Object.values(ds160Checks).every(Boolean);
  return report;
}

async function runCliIfDirect() {
  if (typeof process === 'undefined' || !process.versions?.node || !process.argv?.[1]) return;
  const [{ default: fs }, { pathToFileURL }] = await Promise.all([
    import('node:fs'),
    import('node:url'),
  ]);
  if (import.meta.url !== pathToFileURL(process.argv[1]).href) return;
  const filePath = process.argv[2];
  if (!filePath) {
    console.error('Usage: node ceac-jpeg-check.mjs <path-to-image>');
    process.exit(2);
  }
  const data = fs.readFileSync(filePath);
  const result = inspectPhotoBytes(data);
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.passAllBinaryChecks ? 0 : 1);
}

runCliIfDirect();
