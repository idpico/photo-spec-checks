# photo-spec-checks

Zero-dependency JavaScript utility from **IDPico** (`https://idpico.com`) for inspecting binary image requirements commonly enforced by online passport and visa portals—including the US Department of State DS-160 / DV Lottery `20:1` JPEG compression limit, Baseline vs. Progressive encoding, 24-bit RGB color depth, ICC color spaces (including Apple `mluc` UTF-16BE Display P3), and EXIF orientation tags.

Everything runs **100% locally** on raw file bytes (`Uint8Array` / `ArrayBuffer`) in both Node.js and modern browsers. No network requests, no external dependencies, and no image uploads.

---

## What It Checks

| Check | Why portals reject it | How this utility verifies it |
|---|---|---|
| **True file format (Magic bytes)** | Photos renamed from `.heic`, `.webp`, or `.png` to `.jpg` fail strict JPEG uploaders. | Reads leading file signature bytes directly instead of trusting the file extension. |
| **JPEG encoding (`SOF0` vs `SOF2`)** | Progressive JPEGs (`0xFFC2` and arithmetic progressive markers) can pass basic dimension checks yet fail backend portal processing. | Scans JPEG `SOF` frame markers and verifies Baseline DCT (`0xFFC0`). |
| **24-bit RGB color depth** | Official rules require 24-bit color (8-bit precision × 3 components); grayscale (1-component) or CMYK (4-component) JPEGs fail. | Reads sample precision and component count directly from the `SOF` header. |
| **Pixel dimensions & aspect ratio** | US DS-160 requires `600×600` to `1,200×1,200 px` (1:1 square); DV requires `600×600 px`; UK online requires `≥ 600×750 px`. | Extracts width and height directly from the JPEG `SOF` header. |
| **`20:1` JPEG compression ratio** | US State Department digital rules cap compression at `≤ 20:1` (`W × H × 3 <= fileBytes × 20`). At `1,200×1,200 px`, any JPEG smaller than `216,000` bytes (`216 kB` decimal) exceeds `20:1`. | Evaluates exact integer math (`W × H × 3 <= bytes × 20`) with zero floating-point rounding drift. |
| **File size ceiling (`≤ 240,000` bytes)** | Some portals count `240 kB` as `240,000` bytes (decimal) while others allow `245,760` bytes (binary `240 KiB`). | Enforces conservative `≤ 240,000` bytes so passing files clear both decimal and binary ceilings, and reports exact bytes alongside both units. |
| **Embedded ICC color profile (`APP2`)** | Smartphone cameras often embed `Display P3` instead of `sRGB`, triggering color-space rejections. | Reassembles multi-chunk `ICC_PROFILE\0` segments in sequence order and parses the ICC tag-table `desc` entry (both ASCII `desc` and Apple UTF-16BE `mluc`). |
| **EXIF orientation (`0x0112`)** | Unbaked orientation values (`2`–`8`) can appear rotated or mirrored on legacy portals that ignore EXIF tags. | Parses the first `Exif\0\0` TIFF IFD0 (verifying magic `42`, byte order `II`/`MM`, SHORT/LONG type, and valid `1..8` range). |

---

## Quick Start (Node.js 18+ or Browser ESM)

CLI (Node.js 18+):

```bash
node ceac-jpeg-check.mjs path/to/photo.jpg
```

Example JSON output:

```json
{
  "format": "jpeg",
  "bytes": 148320,
  "kbDecimal": 148.3,
  "kbBinary": 144.8,
  "width": 600,
  "height": 600,
  "bitDepth": 8,
  "components": 3,
  "encoding": "baseline",
  "iccProfile": "sRGB",
  "exifOrientation": 1,
  "compressionRatio": 7.28,
  "ds160Checks": {
    "isJpeg": true,
    "isBaseline": true,
    "is24BitColor": true,
    "isSquare": true,
    "dimensions600to1200": true,
    "under240kB": true,
    "compressionRatioAtMost20": true,
    "orientationBaked": true,
    "srgbSafe": true
  },
  "passAllBinaryChecks": true
}
```

Browser or Node ESM import (zero top-level Node builtins; safe to import directly in browser modules):

```js
import { inspectPhotoBytes } from './ceac-jpeg-check.mjs';

const bytes = new Uint8Array(await file.arrayBuffer());
const report = inspectPhotoBytes(bytes);
```

Run the built-in test suite:

```bash
node --test ceac-jpeg-check.test.mjs
```

---

## Scope & Limitations

This utility verifies **binary file compliance only**. It does **not** verify facial geometry, head height, lighting, shadows, background color, expression, glasses, or photo recency. For visual and biometric checks, visit [idpico.com](https://idpico.com).

*Maintained by Homestead Goods LLC ([IDPico](https://idpico.com)). Independent open-source utility; not affiliated with any government agency.*
