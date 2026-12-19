# CalmPulse — Privacy-First Biometric Accessibility & Sensory Overload Guard

[![CalmPulse CI](https://github.com/webinstudio-plugins/calmpulse-smartspectra/actions/workflows/ci.yml/badge.svg)](https://github.com/webinstudio-plugins/calmpulse-smartspectra/actions/workflows/ci.yml)
[![Live Interactive Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-0B5D4A.svg)](https://webinstudio-plugins.github.io/calmpulse-smartspectra/)
[![SmartSpectra SDK](https://img.shields.io/badge/%40smartspectra%2Fnode--sdk-3.5.0-185345.svg)](https://smartspectra.presagetech.com/docs/nodejs)
[![WCAG 2.1 AAA](https://img.shields.io/badge/WCAG%202.1-AAA%20%E2%89%A5%207.0%3A1-4A4223.svg)](#live-ui-preview)
[![License: MIT](https://img.shields.io/badge/License-MIT-0B5D4A.svg)](LICENSE)

> **Try It Instantly in Your Browser (Zero Setup):** [**Launch Live Interactive CalmPulse Web Sandbox**](https://webinstudio-plugins.github.io/calmpulse-smartspectra/)
> **Watch 1080p Full HD Walkthrough (`67.9s`, `1920×1080`, `30fps` H.264 MP4):** [**Watch / Download `calmpulse-smartspectra-demo.mp4` (`v1.1.0` Release)**](https://github.com/webinstudio-plugins/calmpulse-smartspectra/releases/download/v1.1.0/calmpulse-smartspectra-demo.mp4)
> Complete the real 4-item **Informed Consent Gate**, click **Experience live sensory-overload recovery**, watch the WCAG 2.1 AAA adaptive workspace & notification parking unfold in real time, inspect live decoded **`@smartspectra/node-sdk@3.5.0`** protobuf packets (`presage.smartspectra.Metrics`), audit all 5 AAA palettes, and verify 1-click **Revoke & Wipe Memory** (`0 / 360` samples). *(Replays verified `@smartspectra/node-sdk@3.5.0` protobuf sessions in-browser; run locally via `npm start` for live webcam or video-file capture.)*

**CalmPulse** is a contactless biometric accessibility and sensory-overload guard built solo on the **Presage SmartSpectra Node.js SDK (`@smartspectra/node-sdk@3.5.0`)**.

Using a standard webcam (`sdk.useCamera()`) or pre-recorded video (`sdk.useFile()`), CalmPulse requests **Pulse Rate**, **Arterial Pressure Trace (PPG)**, **Heart Rate Variability (HRV / RMSSD / Baevsky Stress Index)**, and **Breathing Rate & Chest/Abdomen Trace** by default, with optional opt-in extended metrics (`enableExtendedMetrics`) for **EDA Proxy (`eda.trace`)**, **Blinking (`face.blinking`)**, and **Meeting-Aware Speech Guard (`face.talking`)**. When sustained physiological drift rises against your initial resting baseline, it steps screen glare, typography scale, motion, and notification clutter down instead of adding another popup.

> **Non-Medical Ergonomics Notice:** CalmPulse is designed exclusively for everyday display ergonomics, sensory comfort, and voluntary breathing pacing. It is **not** a medical device and makes **no** diagnosis, treatment, or clinical decision-making claims.

---

## Why CalmPulse?

When sensory overload or prolonged deadline stress sets in, bright blue-shifted screens, dense typography, unread notification storms, and rapid UI animations amplify autonomic strain. CalmPulse turns real-time physiological signals from Presage SmartSpectra into four calm, deterministic WCAG 2.1 AAA accessibility states:

| State | Trigger Signal | Real-Time Accessibility Adaptation |
| :--- | :--- | :--- |
| **`CALM_FLOW`** | Steady resting baseline (calibrated pulse & breathing) | Daylight workspace (**`16.48:1`** text/surface contrast), `100%` reading scale, `1.55` line height |
| **`ELEVATED_LOAD`** | Rising personal Z-score drift / moderate strain *(held steady when optional `face.talking` reports active speech)* | Warm dusk surface (`15.52:1`), softened alert styling, `+6%` reading scale (`1.65` line height) |
| **`SENSORY_OVERLOAD_GUARD`** | High autonomic strain (`>= 64/100`) or surge in pulse + rapid shallow breathing | **Warm Sepia (`16.06:1`)** or optional **Low-Glare Dark (`13.63:1`)**, **`+15%` reading scale**, **`1.75` line-height**, optional **High-Legibility Typography**, **notification storm collapsed into a single summary**, **reduced motion**, and an adaptive **Guided Breathing Pacer** |
| **`BREAK_INTERVENTION`** | Sustained overload (`>= 5 min` default) | Moonlit twilight sanctuary (**`13.37:1`**), **`+18%` reading scale**, **`1.8` line-height**, and a voluntary 2-minute rest timer that persists until you stop or reset it |

---

## Live UI Preview

> **Verified Live & Automated Quality:**
> - **Hosted Interactive Demo:** [https://webinstudio-plugins.github.io/calmpulse-smartspectra/](https://webinstudio-plugins.github.io/calmpulse-smartspectra/)
> - **1080p Full HD Walkthrough Video (`67.9s`, H.264 MP4):** [Watch / Download `calmpulse-smartspectra-demo.mp4` (`v1.1.0`)](https://github.com/webinstudio-plugins/calmpulse-smartspectra/releases/download/v1.1.0/calmpulse-smartspectra-demo.mp4)
> - **Presage Runtime:** `@smartspectra/node-sdk@3.5.0` verified with 6 core requested metrics (`breathingMetrics` + `cardioMetrics`), optional opt-in extended metrics (`TALKING`, `BLINKING`, `EDA_TRACE`), `frameSentThrough` diagnostics, real `presage.smartspectra.Metrics` protobuf encode/decode round-trips across all 98 sandbox frames, and injected-SDK lifecycle tests for `useCamera()` and `useFile()`.
> - **Automated CI & Visual QA:** **`67/67`** automated unit, security, signal-quality, and integration tests passing on Node 22 & 24 (**GitHub Actions CI GREEN** with `git diff --exit-code -- public docs` sync enforcement), plus headless Playwright verification at `1440×900` desktop and `390×844` mobile (**`0px` overflow**, **`0` console errors**, **`0` failed requests**, **`>= 7.84:1`** engine-audited palette contrast / **`>= 7.12:1`** full-page measured browser contrast).

### 1. Biophilic Daylight Workspace, 1-Click Recovery CTA & Hard Informed Consent Gate
![CalmPulse Daylight Biophilic Hero and Hard Informed Consent Gate Dialog](https://raw.githubusercontent.com/webinstudio-plugins/calmpulse-smartspectra/main/docs/screenshots/01_calmpulse_consent_gate_hero.png)

### 2. Sensory Guard (WCAG AAA `16.06:1` Warm Sepia) — Multi-Signal Telemetry, Live PPG/Breathing Traces & Auto-Synced 4-7-8 Pacer
![CalmPulse Sensory Guard Warm Sepia WCAG AAA 16.06:1 with Live PPG and Chest Breathing SVG Waveforms, Phasic EDA, Speech Guard, and Vestibular-Safe Breathing Pacer](https://raw.githubusercontent.com/webinstudio-plugins/calmpulse-smartspectra/main/docs/screenshots/02_calmpulse_sensory_guard_aaa.png)

### 3. Break Sanctuary (WCAG AAA `13.37:1` Moonlit Twilight Dark) — 4-Stage Stepper & Guilt-Free 2-Minute Rest Timer
![CalmPulse Break Sanctuary Dark Low-Glare WCAG AAA 13.37:1 with 4-Stage Adaptive Stepper, 2-Minute Micro-Break Timer, and Multi-Signal Telemetry](https://raw.githubusercontent.com/webinstudio-plugins/calmpulse-smartspectra/main/docs/screenshots/03_calmpulse_break_sanctuary_lotus.png)

### 4. Live SDK Pipeline & Accessibility Audit Inspector (`presage.smartspectra.Metrics` Protobuf + WCAG AAA Matrix)
![CalmPulse Live SDK Pipeline and Accessibility Audit showing decoded presage.smartspectra.Metrics protobuf JSON, 197 B wire payload, and 0 raw video bytes stored](https://raw.githubusercontent.com/webinstudio-plugins/calmpulse-smartspectra/main/docs/screenshots/04_calmpulse_sdk_pipeline_inspector.png)

### 5. Responsive Mobile Sanctuary (`390×844` · `0px` Horizontal Overflow · WCAG AAA `16.06:1`)
![CalmPulse Mobile 390px Sensory Guard Warm Sepia Layout with Zero Horizontal Overflow](https://raw.githubusercontent.com/webinstudio-plugins/calmpulse-smartspectra/main/docs/screenshots/05_calmpulse_mobile_390px.png)

---

## Architecture

```text
Standard Webcam (sdk.useCamera) / Video File (sdk.useFile) / Verified Protobuf Replay
                                        │
                                        ▼
         ┌────────────────────────────────────────────────────────┐
         │  Hard Consent Gate (src/consent-ledger.mjs)            │ <-- Throws ConsentRequiredError
         │  • 4 explicit informed-consent checks (all unchecked)  │     & HTTP 403 before SDK init!
         │  • Volatile RAM-only ring buffer (max 180s / 360 pts)  │
         │  • Zero disk writes / zero raw video frames retained   │
         │  • 1-click Revoke Consent & Wipe Memory + receipt      │
         └──────────────────────────────┬─────────────────────────┘
                                        │
                                        ▼
         ┌────────────────────────────────────────────────────────┐
         │  SmartSpectra Bridge (src/smartspectra-bridge.mjs)     │
         │  • @smartspectra/node-sdk@3.5.0 (koffi native FFI)     │
         │  • requestedMetrics: breathing + cardio (6/6 metrics)  │
         │  • enableTelemetry: false (privacy-by-default!)        │
         │  • decodeMetrics(buf) + blinking/talking/EDA support   │
         │  • Win32 Unicode/CJK ASCII-safe MediaPipe staging fix  │
         └──────────────────────────────┬─────────────────────────┘
                                        │
                                        ▼
         ┌────────────────────────────────────────────────────────┐
         │  Adaptive Accessibility Engine (src/adaptive-engine.mjs)│
         │  • Initial resting baseline & Z-score + qualified HRV  │
         │  • Meeting-Aware Talking Guard (holds shifts on speech)│
         │  • AAA-level contrast tokens (>= 7.84:1 audited pairs) │
         │  • High-Legibility calm typography (spacing, no ligs)  │
         │  • Adaptive guided breathing pacer (4-7-8 / Box / 5.5) │
         └──────────────────────────────┬─────────────────────────┘
                                        │
                 ┌──────────────────────┴──────────────────────┐
                 ▼                                             ▼
┌─────────────────────────────────────────┐   ┌─────────────────────────────────────────┐
│ Local HTTP + SSE Server + Electron IPC  │   │ Hosted GitHub Pages Interactive Sandbox │
│ • src/server.mjs (127.0.0.1 strict CSP) │   │ • docs/ (same AdaptiveEngine + UI!)     │
│ • electron/main.mjs (bindSmartSpectra)  │   │ • 98 real protobuf-decoded SDK frames   │
└─────────────────────────────────────────┘   └─────────────────────────────────────────┘
```

---

## Quick Start (Under 60 Seconds)

### Option 0 — Instant Browser Experience (No Install Needed)
Visit **[https://webinstudio-plugins.github.io/calmpulse-smartspectra/](https://webinstudio-plugins.github.io/calmpulse-smartspectra/)** and click **Experience live sensory-overload recovery**.

### Prerequisites (Local Native Runtime)
- **Node.js `>= 20`** (tested on Node 22 & 24 LTS)
- Supported native platform for `@smartspectra/node-sdk@3.5.0`: `linux-x64` (glibc >= 2.35), `linux-arm64`, `darwin-arm64`, or `win32-x64`
- *(For live camera or video-file analysis)* A free or premium **Presage SmartSpectra API key** from [physiology.presagetech.com](https://physiology.presagetech.com)

### 1. Install & Verify SDK
```bash
git clone https://github.com/webinstudio-plugins/calmpulse-smartspectra.git
cd calmpulse-smartspectra
npm install
npm run check-sdk
```

### 2. Run Locally

**Option A — Live Webcam or Video File (Real SmartSpectra API Key):**
```bash
# Linux / macOS
export SMARTSPECTRA_API_KEY="your_presage_api_key"
npm start

# Windows PowerShell
$env:SMARTSPECTRA_API_KEY="your_presage_api_key"
npm start
```
Open **http://127.0.0.1:4173**, grant explicit consent in the modal, then click **Start camera** (`sdk.useCamera()`) or provide a local video path and click **Analyze file** (`sdk.useFile()`).

**Option B — Local Instant Replay (No API Key Required):**
```bash
npm run demo
```
Open **http://127.0.0.1:4173**, grant informed consent, and click **Experience live sensory-overload recovery**. Even in local replay mode, CalmPulse encodes real `presage.smartspectra.Metrics` protobuf binary buffers and passes them through `@smartspectra/node-sdk`'s `decodeMetrics(buf)` pipeline end-to-end.

**Option C — Optional Electron Desktop Window:**
```bash
npm install -D electron
npm run desktop
```
Uses Presage's official `@smartspectra/node-sdk/main` (`bindSmartSpectraIpc`) and `@smartspectra/node-sdk/preload` with camera permissions strictly scoped to the local CalmPulse window.

---

## Automated Tests & Pages Build

```bash
npm run build:pages   # Encodes & decodes 98 real protobuf frames -> exports docs/
npm test              # Runs 67 automated unit, security, signal-quality & integration tests (node:test)
```

Verifies:
- Real `@smartspectra/node-sdk@3.5.0` native runtime import, version, metric bundles, all 16 `ValidationCode` mappings, relative/epoch microsecond timestamp normalization, and `Metrics` protobuf encode/decode round-trips across all 98 hosted frames (including `cardio`, `breathing`, `face.blinking`, `face.talking`, and `eda.trace`)
- Engine-level Hard Consent Gate (`ConsentRequiredError` & HTTP `403`), synchronous revocation before native teardown, 180-second expiry across ledger + cached previews/waveforms/engine, session isolation when switching from demo replay to live capture, and 1-click memory wipe receipts
- Mathematical WCAG 2.1 AAA-level contrast verification (`>= 7.84:1` across all 5 palettes' audited pairs using spec `0.04045` sRGB threshold)
- Physiological bounds sanitization, HRV stability/confidence gating (`>= 50%` & `stable: true`), `kMultipleFacesFound` adaptation pause, Meeting-Aware Talking Guard, High-Legibility typography tokens (`118% / 1.8` in Break Sanctuary), adaptive breathing pacer scaling across rates, and immediate Break Sanctuary + steady Elevated Load presets
- Injected-SDK lifecycle tests for `useCamera`, `useFile`, `kError` & file-EOF `kIdle` status handling, `kMetricNotAuthorized` & `frameSentThrough`, native SDK cleanup on start failure, malformed protobuf resilience, `enableTelemetry: false` default, HTTP path-traversal & payload validation, CSP headers, SSE streaming, and byte-identical `public/` -> `docs/` GitHub Pages bundle integrity

---

## Consent & Data Handling Summary

- **Hard Consent Gate:** Camera, video-file, and replay pipelines are blocked in code (`ConsentRequiredError`) until the user completes all four informed-consent checks (none pre-checked).
- **RAM-Only Volatile Storage:** At most **180 seconds** (max 360 numeric samples) of vitals are held in volatile memory. **Zero** video frames or biometrics are written to disk or sent to any CalmPulse cloud database.
- **1-Click Revoke & Wipe:** Clicking **Revoke & wipe memory** (or closing the app) immediately stops sensing, destroys the native SDK session, zeroes buffered samples & packet previews, and logs an auditable session-only receipt.
- **Presage SmartSpectra Disclosure:** Live camera and video-file modes authenticate via `SMARTSPECTRA_API_KEY` over TLS-pinned requests to `physiology.presagetech.com`. CalmPulse explicitly sets **`enableTelemetry: false`** by default; users can optionally opt in during consent (sharing session summaries, device readiness reports, and technical diagnostic/error context per [Presage SDK Telemetry & Privacy](https://presagetech.com/docs/smartspectra-sdk/telemetry-and-privacy); never raw video frames or vitals).
- **Zero Third-Party AI:** CalmPulse sends **zero** biometric signals or user data to any external LLM or analytics service.

---

## License

MIT © 2026 [Webin Studio](mailto:support@webinstudio.co.kr)
