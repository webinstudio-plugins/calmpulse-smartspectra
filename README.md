# CalmPulse — Privacy-First Biometric Accessibility & Sensory Overload Guard

[![CalmPulse CI](https://github.com/webinstudio-plugins/calmpulse-smartspectra/actions/workflows/ci.yml/badge.svg)](https://github.com/webinstudio-plugins/calmpulse-smartspectra/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-0B5D4A.svg)](LICENSE)
[![SmartSpectra SDK](https://img.shields.io/badge/%40smartspectra%2Fnode--sdk-3.5.0-185345.svg)](https://smartspectra.presagetech.com/docs/nodejs)

**CalmPulse** is a contactless biometric accessibility and sensory-overload guard built on the **Presage SmartSpectra SDK (`@smartspectra/node-sdk@3.5.0`)** for neurodivergent (ADHD, autism), migraine-prone, photophobic, and screen-fatigued developers and knowledge workers.

Using a standard webcam (or pre-recorded video via `sdk.useFile()`), CalmPulse monitors real-time **Pulse Rate**, **Arterial Pressure Trace (PPG)**, **Heart Rate Variability (HRV / RMSSD / Baevsky Index)**, and **Breathing Rate & Chest Trace**—and automatically de-escalates sensory harshness before burnout or overload spirals.

> **Non-Medical Ergonomics Notice:** CalmPulse is designed exclusively for everyday display ergonomics, sensory comfort, and voluntary breathing pacing. It is **not** a medical device and makes **no** diagnosis, treatment, or clinical decision-making claims.

---

## Why CalmPulse?

When sensory overload or prolonged deadline stress sets in, bright blue-shifted screens, dense typography, unread notification badges, and rapid UI animations amplify autonomic strain. CalmPulse turns real-time physiological signals from Presage SmartSpectra into four calm, deterministic accessibility states:

| State | Trigger Signal | Real-Time Accessibility Adaptation |
| :--- | :--- | :--- |
| **`CALM_FLOW`** | Steady resting baseline (calibrated pulse & breathing) | Clean daylight studio workspace (`>= 7:1` WCAG AAA contrast), `1.0x` scale, `1.55` line height |
| **`ELEVATED_LOAD`** | Rising personal Z-score drift / moderate pulse & breathing load | Warm dusk surface softens screen glare, subtle peripheral focus cue, dims peripheral notification chatter |
| **`SENSORY_OVERLOAD_GUARD`** | High autonomic strain (`>= 64/100`) or surge in pulse + rapid shallow breathing | **WCAG AAA Warm Sepia** (or optional **Low-Glare Dark Photophobia** mode, `>= 7:1` verified contrast), **`+15%` font scale**, **`1.75` line-height**, **global reduced-motion suppression**, and an auto-tuned **Synchronized Breathing Pacer** |
| **`BREAK_INTERVENTION`** | Sustained overload (`>= 5 min` default) | Deep twilight sanctuary (`>= 7:1` AAA) with a gentle, guilt-free 2-minute micro-break timer and zero dark patterns |

---

## Live UI Preview

> **Verified Live Run:** `@smartspectra/node-sdk@3.5.0` live runtime verified with **`6/6`** requested physiological metrics authorized by Presage's `MetricGatingCalculator`, **`sdk.useFile()`** pre-recorded video pipeline verified, and **`37/37`** automated tests passing (**GitHub Actions CI GREEN**, baseline run `#49417260433`).

### 1. Biophilic Daylight Hero & Hard Informed Consent Gate
![CalmPulse Daylight Biophilic Hero and Hard Informed Consent Gate Dialog](https://raw.githubusercontent.com/webinstudio-plugins/calmpulse-smartspectra/main/docs/screenshots/01_calmpulse_consent_gate_hero.png)

### 2. Sensory Guard (WCAG AAA `13.4:1` Warm Sepia) — Live PPG/Breathing Waveforms & Adaptive PR Reader
![CalmPulse Sensory Guard Warm Sepia WCAG AAA 13.4:1 with Live PPG and Chest Breathing SVG Waveforms and Adaptive PR Review Reader](https://raw.githubusercontent.com/webinstudio-plugins/calmpulse-smartspectra/main/docs/screenshots/02_calmpulse_sensory_guard_aaa.png)

### 3. Break Sanctuary (WCAG AAA `13.9:1` Low-Glare Twilight) — 4-Stage Stepper & Lotus Breathing Pacer
![CalmPulse Break Sanctuary Dark Low-Glare WCAG AAA 13.9:1 with 4-Stage Adaptive Stepper, 2-Minute Micro-Break Timer, and Lotus Breathing Pacer](https://raw.githubusercontent.com/webinstudio-plugins/calmpulse-smartspectra/main/docs/screenshots/03_calmpulse_break_sanctuary_lotus.png)

---

## Architecture

```text
Standard Webcam / Video File (.mp4) / Deterministic Protobuf Replay
                              │
                              ▼
       ┌──────────────────────────────────────────────┐
       │  Hard Consent Gate (src/consent-ledger.mjs)  │  <-- Throws ConsentRequiredError
       │  • 4 explicit informed-consent checks        │      before SDK can initialize!
       │  • Volatile RAM-only ring buffer (max 180s)  │
       │  • Zero disk writes / zero stored frames     │
       │  • 1-click Revoke Consent & Wipe Memory      │
       └──────────────────────┬───────────────────────┘
                              │
                              ▼
       ┌──────────────────────────────────────────────┐
       │  SmartSpectra Bridge                         │
       │  (src/smartspectra-bridge.mjs)               │
       │  • @smartspectra/node-sdk@3.5.0 (koffi FFI)  │
       │  • requestedMetrics: breathing + cardio      │
       │  • enableTelemetry: false (privacy default!) │
       │  • decodeMetrics(buf) protobuf decoding      │
       │  • Live webcam (useCamera) + File (useFile)  │
       └──────────────────────┬───────────────────────┘
                              │
                              ▼
       ┌──────────────────────────────────────────────┐
       │  Adaptive Accessibility Engine               │
       │  (src/adaptive-engine.mjs)                   │
       │  • Rolling personal baseline & Z-score drift │
       │  • Pulse-to-Breathing Ratio (PRQ) & HRV      │
       │  • Verified WCAG 2.1 AAA tokens (>= 7.0:1)   │
       │  • Attainable breathing pacer (4-7-8 / Box)  │
       └──────────────────────┬───────────────────────┘
                              │
                              ▼
       ┌──────────────────────────────────────────────┐
       │  Local HTTP + SSE Server (src/server.mjs)    │
       │  + Optional Electron Wrapper (electron/)     │
       │  + WCAG AAA Adaptive Dashboard (public/)     │
       └──────────────────────────────────────────────┘
```

---

## Quick Start (Under 60 Seconds)

### Prerequisites
- **Node.js `>= 20`** (Node 24 LTS recommended)
- Supported native runtime platform for `@smartspectra/node-sdk@3.5.0`: `linux-x64` (glibc >= 2.35), `linux-arm64`, `darwin-arm64`, or `win32-x64`
- *(For live camera or video-file analysis)* A free or premium **Presage SmartSpectra API key** from [physiology.presagetech.com](https://physiology.presagetech.com)

### 1. Install
```bash
git clone https://github.com/webinstudio-plugins/calmpulse-smartspectra.git
cd calmpulse-smartspectra
npm install
```

### 2. Verify Installed `@smartspectra/node-sdk` Runtime
```bash
npm run check-sdk
```

### 3. Run Locally

**Option A — Live Webcam or Video File (Real SmartSpectra API Key):**
```bash
# Linux / macOS
export SMARTSPECTRA_API_KEY="your_presage_api_key"
npm start

# Windows PowerShell
$env:SMARTSPECTRA_API_KEY="your_presage_api_key"
npm start
```
Open **http://127.0.0.1:4173**, review and grant explicit consent in the modal, then click **Start Live Webcam** or supply a local video path and click **Analyze File** (`sdk.useFile()`).

**Option B — Judge / CI Instant Evaluation (No API Key Required):**
```bash
npm run demo
```
Open **http://127.0.0.1:4173**, grant consent in the modal, and click any scenario (**Full Journey**, **Calm Flow**, **Elevated Load**, **Sensory Overload**, or **Break Sanctuary**). Even in demo mode, CalmPulse encodes real `presage.smartspectra.Metrics` protobuf binary packets and passes them through `@smartspectra/node-sdk`'s `decodeMetrics(buf)` pipeline end-to-end.

**Option C — Optional Electron Desktop Window:**
```bash
npm install -D electron
npm run desktop
```
Uses Presage's official `@smartspectra/node-sdk/main` (`bindSmartSpectraIpc`) and `@smartspectra/node-sdk/preload` with camera permissions strictly scoped to the local CalmPulse window.

---

## Automated Tests

```bash
npm test
```

Runs **37 unit and integration tests** (`node:test`) verifying:
- Real `@smartspectra/node-sdk@3.5.0` native runtime import, version, metric bundles, and `Metrics` protobuf encode/decode round-trip
- Engine-level Hard Consent Gate (`ConsentRequiredError`), raw-frame stripping, 180-second volatile ring-buffer eviction, and 1-click memory wipe receipts
- Mathematical WCAG 2.1 AAA contrast verification (`>= 7.0:1`) for every adaptive palette (including Warm Sepia and Low-Glare Dark Photophobia modes)
- Rolling baseline calibration, confidence gating, autonomic state transitions (`CALM_FLOW -> ELEVATED_LOAD -> SENSORY_OVERLOAD_GUARD -> BREAK_INTERVENTION -> recovery`), and synchronized breathing pacer math
- Live `useCamera`, headless `useFile`, `enableTelemetry: false` privacy default, HTTP REST API, CSP security headers, and SSE streaming

---

## Consent & Data Handling Summary

- **Hard Consent Gate:** Camera and SDK pipelines are blocked in code (`ConsentRequiredError`) until the user completes all four informed-consent checks. No covert or auto-starting capture is possible.
- **RAM-Only Volatile Storage:** At most **180 seconds** (max 360 numeric samples) of vitals are held in volatile memory. **Zero** video frames or biometrics are written to disk or sent to any CalmPulse server or cloud database.
- **1-Click Revoke & Wipe:** Clicking **Revoke Consent & Wipe Memory** (or closing the app) immediately stops sensing, destroys the native SDK session, zeroes buffered samples, and logs a session-only transparency receipt.
- **Presage SmartSpectra Disclosure:** Live camera and video-file modes authenticate via `SMARTSPECTRA_API_KEY` over TLS-pinned requests to `physiology.presagetech.com`. CalmPulse explicitly sets **`enableTelemetry: false`** by default; users can optionally opt in during consent per [Presage SDK Telemetry & Privacy](https://smartspectra.presagetech.com/docs/telemetry-and-privacy).
- **Zero Third-Party AI:** CalmPulse does not send biometric signals or user data to any third-party LLM or external AI API.

---

## License

MIT © 2026 [Webin Studio](mailto:support@webinstudio.co.kr)
