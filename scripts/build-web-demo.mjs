import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SmartSpectraSDK,
  CALMPULSE_REQUESTED_METRICS,
  DEMO_SCENARIOS,
  VALIDATION_GUIDANCE,
  ValidationCode,
  encodeSyntheticMetricsPacket,
  extractSampleFromMetricsBuffer,
  decodeMetrics,
  Metrics,
  getSdkInfo,
} from '../src/smartspectra-bridge.mjs';
import {
  AdaptiveEngine,
  PACER_PATTERNS,
  getAllWcagContrastAudits,
} from '../src/adaptive-engine.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DOCS_DIR = path.join(ROOT_DIR, 'docs');

/**
 * Generates realistic multi-modal physiological telemetry ticks, encodes each
 * tick into an ACTUAL `presage.smartspectra.Metrics` protobuf wire buffer via
 * `@smartspectra/node-sdk@3.5.0`, and decodes it right back through
 * `decodeMetrics(buf)` so the hosted GitHub Pages demo replays 100% verified
 * SmartSpectra protobuf sessions with inspectable wire payloads.
 */
function buildScenarioFrames(scenarioId, totalTicks, baseMs) {
  const frames = [];
  for (let t = 0; t < totalTicks; t += 1) {
    const phase = t * 0.55;
    let pulseBpm = 68;
    let breathingBpm = 13.0;
    let hrvRmssdMs = 54;
    let hrvBaevsky = 78;
    let simulatedMs = baseMs + t * 1000;
    let stageNote = 'Steady resting baseline';
    let talkingDetected = false;

    if (scenarioId === 'calm_flow') {
      pulseBpm = 67 + Math.sin(phase) * 2.2;
      breathingBpm = 12.8 + Math.cos(phase * 0.6) * 0.7;
      hrvRmssdMs = 58 + Math.sin(phase * 0.4) * 4;
      hrvBaevsky = 72;
      stageNote = 'Baseline calm reading flow';
    } else if (scenarioId === 'elevated_load') {
      pulseBpm = 81.5 + Math.sin(phase) * 1.6;
      breathingBpm = 17.5 + Math.cos(phase * 0.7) * 0.5;
      hrvRmssdMs = 36 + Math.sin(phase * 0.4) * 2;
      hrvBaevsky = 138;
      stageNote = 'Rising deadline & notification load';
    } else if (scenarioId === 'sensory_overload') {
      pulseBpm = 101 + Math.sin(phase) * 3.0;
      breathingBpm = 22.8 + Math.cos(phase * 0.8) * 1.1;
      hrvRmssdMs = 21 + Math.sin(phase * 0.5) * 2;
      hrvBaevsky = 245;
      stageNote = 'High autonomic strain — WCAG AAA Guard active';
    } else if (scenarioId === 'break_intervention') {
      pulseBpm = 105 + Math.sin(phase) * 2.4;
      breathingBpm = 24.0 + Math.cos(phase * 0.8) * 1.0;
      hrvRmssdMs = 18;
      hrvBaevsky = 285;
      if (t >= 5) {
        simulatedMs = baseMs + 5000 + (t - 4) * 75_000;
      }
      stageNote = t >= 6
        ? 'Sustained overload threshold met — Break Sanctuary active'
        : 'Sustained high strain building toward Break Sanctuary';
    } else {
      // full_journey: Calm -> Meeting Speech Guard -> Elevated Load -> Sensory Guard -> Break Sanctuary -> Paced Recovery
      const step = t % 36;
      if (step < 6) {
        pulseBpm = 68 + Math.sin(phase) * 1.8;
        breathingBpm = 12.9 + Math.cos(phase * 0.6) * 0.5;
        hrvRmssdMs = 57;
        hrvBaevsky = 74;
        stageNote = 'Calibrating personal resting baseline';
      } else if (step < 9) {
        pulseBpm = 79 + Math.sin(phase) * 1.6;
        breathingBpm = 17.6 + Math.cos(phase * 0.6) * 0.5;
        hrvRmssdMs = 43;
        hrvBaevsky = 122;
        talkingDetected = step === 7 || step === 8;
        stageNote = talkingDetected
          ? 'Meeting speech detected — holding abrupt UI shifts'
          : 'Returning from brief standup check-in';
      } else if (step < 14) {
        pulseBpm = 85 + (step - 9) * 1.1;
        breathingBpm = 18.0 + (step - 9) * 0.35;
        hrvRmssdMs = 35;
        hrvBaevsky = 154;
        stageNote = 'Notification storm & cognitive load rising';
      } else if (step < 22) {
        pulseBpm = 100 + Math.sin(phase) * 2.5;
        breathingBpm = 22.6 + Math.cos(phase * 0.8) * 0.9;
        hrvRmssdMs = 21;
        hrvBaevsky = 244;
        stageNote = 'Sensory Overload Guard engaged (WCAG AAA + 4-7-8 pacer)';
      } else if (step < 28) {
        pulseBpm = 105 + Math.sin(phase) * 2.0;
        breathingBpm = 23.8 + Math.cos(phase * 0.8) * 0.8;
        hrvRmssdMs = 18.5;
        hrvBaevsky = 280;
        simulatedMs = baseMs + step * 1000 + (step - 21) * 78_000;
        stageNote = 'Sustained strain > 5m — opening guilt-free Break Sanctuary';
      } else {
        const rec = step - 28;
        pulseBpm = Math.max(68.5, 95 - rec * 3.8);
        breathingBpm = Math.max(11.4, 20.6 - rec * 1.35);
        hrvRmssdMs = Number((33 + rec * 3.4).toFixed(1));
        hrvBaevsky = Math.max(78, 205 - rec * 17);
        stageNote = 'Guided 4-7-8 breathing recovery back to Calm Flow';
      }
    }

    const pulseTraceValue = Number(
      (Math.sin(t * 2.1) * 0.72 + Math.sin(t * 4.2 + 0.6) * 0.28).toFixed(3),
    );
    const breathingTraceValue = Number(
      (Math.sin((t * breathingBpm * Math.PI) / 30)).toFixed(3),
    );
    const normalizedArousal = Math.max(0, Math.min(1, (pulseBpm - 66) / 42));
    const edaPhasic = Number((0.18 + normalizedArousal * 1.48 + Math.sin(t * 0.9) * 0.06).toFixed(2));
    const blinkingDetected = pulseBpm >= 96 ? t % 5 === 0 : t % 3 === 0;

    const protoBuf = encodeSyntheticMetricsPacket({
      timestampUs: simulatedMs * 1000,
      pulseBpm: Number(pulseBpm.toFixed(1)),
      pulseConfidence: 89 + (t % 4),
      breathingBpm: Number(breathingBpm.toFixed(1)),
      breathingConfidence: 85 + (t % 4),
      hrvRmssdMs: Number(hrvRmssdMs.toFixed(1)),
      hrvBaevsky: Number(hrvBaevsky.toFixed(1)),
      pulseTraceValue,
      breathingTraceValue,
      blinkingDetected,
      talkingDetected,
      edaPhasic,
    });

    // Decode right back through REAL @smartspectra/node-sdk decodeMetrics(buf)
    const rawDecoded = decodeMetrics(protoBuf);
    const sample = extractSampleFromMetricsBuffer(
      protoBuf,
      simulatedMs * 1000,
      `smartspectra-protobuf:${scenarioId}`,
    );

    const decodedObj = Metrics.toObject(rawDecoded, { defaults: false });
    frames.push({
      tick: t,
      stageNote,
      protobufByteLength: protoBuf.byteLength,
      protobufBase64: protoBuf.toString('base64'),
      sample,
      decodedPacket: {
        schema: 'presage.smartspectra.Metrics',
        sdkVersion: SmartSpectraSDK.version,
        source: sample.source,
        byteLength: protoBuf.byteLength,
        timestampMs: sample.timestampMs,
        cardio: {
          pulseRate: {
            value: sample.pulseBpm,
            confidence: sample.pulseConfidence,
            stable: sample.pulseStable,
          },
          arterialPressureTrace: { value: sample.pulseTrace },
          hrv: {
            rmssd: sample.hrvRmssdMs,
            sdnn: sample.hrvSdnnMs,
            baevsky: sample.hrvBaevsky,
            confidence: sample.hrvConfidence,
            stable: sample.hrvStable,
          },
        },
        breathing: {
          rate: {
            value: sample.breathingBpm,
            confidence: sample.breathingConfidence,
            stable: sample.breathingStable,
          },
          upperTrace: { value: sample.breathingTrace },
        },
        face: {
          blinking: { detected: sample.blinkingDetected },
          talking: { detected: sample.talkingDetected },
        },
        eda: {
          proxyTrace: { value: sample.edaPhasic },
          phasicTrace: { value: sample.edaPhasic },
        },
        protobufFieldGroups: Object.keys(decodedObj),
      },
    });
  }
  return frames;
}

async function copyPublicToDocs() {
  await fs.mkdir(DOCS_DIR, { recursive: true });
  await fs.mkdir(path.join(DOCS_DIR, 'data'), { recursive: true });

  const filesToCopy = [
    'styles.css',
    'app.js',
    'adaptive-engine.mjs',
    'sandbox-client.mjs',
    path.join('data', 'smartspectra-sessions.json'),
  ];

  for (const rel of filesToCopy) {
    const src = path.join(PUBLIC_DIR, rel);
    const dst = path.join(DOCS_DIR, rel);
    await fs.mkdir(path.dirname(dst), { recursive: true });
    await fs.copyFile(src, dst);
  }

  // Stamp hosted runtime mode into docs/index.html so GitHub Pages never makes 404 /api calls
  const localHtml = await fs.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
  const hostedHtml = localHtml.replace(
    'data-runtime="local"',
    'data-runtime="hosted"',
  );
  await fs.writeFile(path.join(DOCS_DIR, 'index.html'), hostedHtml, 'utf8');
  await fs.writeFile(path.join(DOCS_DIR, '.nojekyll'), '', 'utf8');
}

export async function buildWebDemo() {
  // 1. Copy single-source-of-truth AdaptiveEngine into public/ so browser & Node run identical math
  const engineSrc = await fs.readFile(path.join(ROOT_DIR, 'src', 'adaptive-engine.mjs'), 'utf8');
  await fs.writeFile(path.join(PUBLIC_DIR, 'adaptive-engine.mjs'), engineSrc, 'utf8');

  // 2. Generate real @smartspectra/node-sdk@3.5.0 protobuf round-tripped sessions
  const baseMs = 1_765_900_000_000;
  const sdkInfo = getSdkInfo('');
  const scenarios = {
    full_journey: {
      ...DEMO_SCENARIOS.full_journey,
      frames: buildScenarioFrames('full_journey', 36, baseMs),
    },
    calm_flow: {
      ...DEMO_SCENARIOS.calm_flow,
      frames: buildScenarioFrames('calm_flow', 16, baseMs),
    },
    elevated_load: {
      ...DEMO_SCENARIOS.elevated_load,
      frames: buildScenarioFrames('elevated_load', 16, baseMs),
    },
    sensory_overload: {
      ...DEMO_SCENARIOS.sensory_overload,
      frames: buildScenarioFrames('sensory_overload', 16, baseMs),
    },
    break_intervention: {
      ...DEMO_SCENARIOS.break_intervention,
      frames: buildScenarioFrames('break_intervention', 14, baseMs),
    },
  };

  // Sanity-verify full_journey traverses all 4 states through AdaptiveEngine
  const verifier = new AdaptiveEngine({ baselineWindowSize: 4, rollingWindowSize: 3, breakThresholdMs: 120_000 });
  const visitedStates = new Set();
  for (const frame of scenarios.full_journey.frames) {
    visitedStates.add(verifier.ingest(frame.sample).state);
  }
  if (visitedStates.size < 4) {
    throw new Error(`Expected full_journey to cover 4 adaptive states, got: ${[...visitedStates].join(', ')}`);
  }

  const bundle = {
    schema: 'calmpulse.smartspectra.sessions.v1',
    generatedAt: '2026-12-15T00:00:00.000Z',
    replayDisclosure:
      'Interactive Web Sandbox replaying pre-encoded presage.smartspectra.Metrics protobuf packets round-tripped through @smartspectra/node-sdk@3.5.0 decodeMetrics(buf). Run locally with npm start + SMARTSPECTRA_API_KEY for live webcam or video-file capture.',
    sdk: {
      packageName: sdkInfo.packageName,
      version: sdkInfo.version,
      requestedMetrics: [...CALMPULSE_REQUESTED_METRICS],
      requestedMetricNames: sdkInfo.requestedMetricNames,
      extendedSignalMetrics: ['BLINKING', 'TALKING', 'EDA_TRACE'],
      verifiedWindowsUnicodeFix:
        'Stages @smartspectra/node-sdk-win32-x64 MediaPipe graph closure into an ASCII-safe temp cache on win32 when workspace paths contain non-ASCII/CJK characters.',
    },
    validationOk: VALIDATION_GUIDANCE[ValidationCode.kOk],
    pacerPatterns: Object.values(PACER_PATTERNS),
    wcagAudit: getAllWcagContrastAudits(),
    scenarios,
  };

  await fs.mkdir(path.join(PUBLIC_DIR, 'data'), { recursive: true });
  await fs.writeFile(
    path.join(PUBLIC_DIR, 'data', 'smartspectra-sessions.json'),
    JSON.stringify(bundle, null, 2),
    'utf8',
  );

  // 3. Mirror public/ -> docs/ for zero-drift GitHub Pages deployment
  await copyPublicToDocs();

  return {
    sdkVersion: sdkInfo.version,
    scenarioCount: Object.keys(scenarios).length,
    totalFrames: Object.values(scenarios).reduce((sum, s) => sum + s.frames.length, 0),
    visitedStates: [...visitedStates],
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  buildWebDemo()
    .then((summary) => {
      console.log('[CalmPulse build:pages] Success:', JSON.stringify(summary));
    })
    .catch((err) => {
      console.error('[CalmPulse build:pages] Failed:', err);
      process.exit(1);
    });
}
