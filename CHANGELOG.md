# Public Engineering & Specification Audit Changelog

All dates in UTC/ISO format. This changelog tracks public specification verifications, privacy hardening, and measurable accuracy improvements shipped on [idpico.com](https://idpico.com).

## 2026-12

### `idpico-free-tools` v0.5.0 (2026-12-18)
- **Public KB resizer tool**: Launched `/tools/resize-image-in-kb/` running 100% locally in the browser with zero image uploads.
- **Seven portal presets & safety guardrails**: Added presets for US Visa (DS-160 / DV), India OCI (Photo + Signature), India Passport Seva (`630×810`), US Passport Online, UK Passport / Visa, Canada Visa (IRCC), and China Visa (COVA), all enforcing zero null-byte padding and lowercase safe filenames.
- **True Baseline sRGB 4:4:4 encoding & dual-base readouts**: Implemented pure-JS ITU-T T.81 Baseline 4:4:4 encoding to raise small portal photos legitimately without dummy padding, paired with decimal/binary safety buffers and exact `kB / KiB / bytes` reporting.
- **Local face auto-centering & non-blocking pre-flight**: Integrated zero-telemetry client-side face centering, an interactive `Adjust` crop modal, and a non-blocking local pre-flight check displayed below the free download action.

### `idpico-photo-tool` v0.8.0 (2026-12-17)
- **Browser-local binary pre-check**: Added pure-JS `ArrayBuffer` inspection for true file format magic bytes, JPEG `SOF0` Baseline vs. `SOF2` Progressive frames, `APP2` ICC color profiles (Display P3 / Adobe RGB), EXIF orientation/mirror/lens/software/date tags, `> 20:1` compression ratio, `< 54 KB` small-file warnings, and outer-edge border bars.
- **Visual compliance overlays**: Added crown-to-chin head-height ruler, eye-line safety band, tilt indicators, and `CIELAB ΔE76` hair/clothing contrast inspection directly on result previews.
- **Customer-first three-state UX**: Hidden checkout on failed uploads with distance-calibrated retake guidance (`1.5 m / 5 ft`, `50 cm / 2 ft` off wall); explicit borderline confirmation state; UK GOV.UK manual-review note helper on strict crop-only passes.
- **Zero third-party SDK telemetry**: Patched build pipeline across both the live camera guide worker and pre-check vision bundle to strip upstream MediaPipe usage logging (`0` external telemetry pings verified across 70+ second camera runs).

### `idpico-free-tools` v0.3.0 (2026-12-16)
- **Client-side KB resizer plugin**: Deployed 100% browser-local file-size resizing plugin (`10–240 KB` presets plus custom min/max range) supporting both compression and quality-first file-size raising, top-anchored framing crops, 300 DPI JFIF headers, and batch ZIP download (standalone tool page rollout scheduled after QA).

### `idpico-photo-tool` v0.7.1 & Engine Calibration (2026-12-15)
- **Square-shoulder alignment**: Added `shoulders` pose check (`8°` threshold) synchronized with backend validation.
- **Expression & teeth calibration**: Verified across 82 labeled portraits, improving US tooth-smile detection (`77/82 → 82/82`) and neutral-expression accuracy (`66/82 → 78/82`) with `0` false rejections.

### `idpico-photo-tool` v0.7.0 (2026-12-15)
- Added drag-and-drop photo entry across tool pages and explicit yellow disclosure notices whenever background normalization runs on crop-preferred specifications.

### Primary Official Specification Audits (2026-12-09 – 2026-12-16)
- Audited primary documentation for US Department of State (passport print, MyTravelGov online renewal, DS-160, DV Lottery), UK GOV.UK & HMPO Photo Standards v51.0, and European Commission / ICAO Doc 9303 Schengen guidelines.
- Maintained non-sold disclosures for offline-only documents (including Canadian passports, Australian passports, US Green Cards, German domestic passports, French passports/IDs, and domestic Indian Passport Seva applications).
