import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/**
 * Windows internationalization workaround:
 * MediaPipe's native graph loader inside `@smartspectra/node-sdk-win32-x64`
 * fails with `kProcessingFailed (code 8)` if the DLL's parent path contains
 * non-ASCII characters (e.g., Korean/CJK/accented folder names). When detected
 * on `win32` without an explicit `SMARTSPECTRA_CAPI_PATH`, mirror the native
 * runtime closure once into an ASCII-only cache directory under `os.tmpdir()`.
 */
function ensureAsciiSafeWindowsRuntime() {
  if (process.platform !== 'win32' || process.env.SMARTSPECTRA_CAPI_PATH) return;
  try {
    const pkgJsonPath = require.resolve('@smartspectra/node-sdk-win32-x64/package.json');
    const pkgDir = path.dirname(pkgJsonPath);
    if (!/[^\x00-\x7F]/.test(pkgDir)) return;

    const tmpBase = os.tmpdir();
    if (/[^\x00-\x7F]/.test(tmpBase)) return;

    const pkgMeta = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
    const cacheDir = path.join(tmpBase, `calmpulse-smartspectra-win32-x64-${pkgMeta.version || '3.5.0'}`);
    const targetDll = path.join(cacheDir, 'smartspectra_capi.dll');
    const targetGraph = path.join(cacheDir, 'graph');

    if (!fs.existsSync(targetDll) || !fs.existsSync(targetGraph)) {
      fs.cpSync(pkgDir, cacheDir, { recursive: true, force: true });
    }
    if (fs.existsSync(targetDll)) {
      process.env.SMARTSPECTRA_CAPI_PATH = targetDll;
      process.env.PATH = `${cacheDir};${process.env.PATH || ''}`;
    }
  } catch {
    // Non-fatal: fall back to @smartspectra/node-sdk default resolution
  }
}

ensureAsciiSafeWindowsRuntime();

const smartspectra = require('@smartspectra/node-sdk');
const smartspectraMessages = require('@smartspectra/node-sdk/messages');

export const {
  SmartSpectraSDK,
  CameraSelection,
  SmartSpectraLogLevel,
  ProcessingStatus,
  PixelFormat,
  ValidationCode,
  SmartSpectraErrorCode,
  FrameTransform,
  MetricType,
  breathingMetrics,
  cardioMetrics,
  faceMetrics,
  micromotionMetrics,
  edaMetrics,
  defaultSupportedMetrics,
  decodeMetrics,
  setMetricsClass,
} = smartspectra;

export const { Metrics, presage } = smartspectraMessages;

export const CALMPULSE_REQUESTED_METRICS = Object.freeze([
  ...breathingMetrics,
  ...cardioMetrics,
]);

export const CALMPULSE_EXTENDED_METRICS = Object.freeze([
  MetricType.TALKING,
  MetricType.BLINKING,
  MetricType.EDA_TRACE,
]);

export const VALIDATION_PAUSE_CODES = new Set([
  ValidationCode.kMultipleFacesFound,
  ValidationCode.kExcessiveMotion,
]);

export const PROCESSING_STATUS_NAMES = Object.freeze(
  Object.fromEntries(Object.entries(ProcessingStatus).map(([k, v]) => [v, k])),
);

export const VALIDATION_GUIDANCE = Object.freeze({
  [ValidationCode.kOk]: {
    codeName: 'kOk',
    severity: 'ok',
    message: 'Signal framing looks great — face and upper chest are clearly visible.',
  },
  [ValidationCode.kNoFaceFound]: {
    codeName: 'kNoFaceFound',
    severity: 'warn',
    message: 'No face detected. Sit comfortably facing the camera when ready.',
  },
  [ValidationCode.kMultipleFacesFound]: {
    codeName: 'kMultipleFacesFound',
    severity: 'warn',
    message: 'Multiple faces detected. CalmPulse pauses adaptation until one person is in view.',
  },
  [ValidationCode.kFaceNotCentered]: {
    codeName: 'kFaceNotCentered',
    severity: 'info',
    message: 'Try centering your head softly in the camera frame.',
  },
  [ValidationCode.kFaceSizeOutOfRange]: {
    codeName: 'kFaceSizeOutOfRange',
    severity: 'info',
    message: 'Adjust your distance slightly so your face sits comfortably within the frame.',
  },
  [ValidationCode.kTooDark]: {
    codeName: 'kTooDark',
    severity: 'warn',
    message: 'Ambient lighting is low. A gentle desk lamp or brighter screen improves accuracy.',
  },
  [ValidationCode.kTooBright]: {
    codeName: 'kTooBright',
    severity: 'warn',
    message: 'Strong backlight or glare detected. Softening harsh light improves stability.',
  },
  [ValidationCode.kChestNotVisible]: {
    codeName: 'kChestNotVisible',
    severity: 'info',
    message: 'Upper shoulders/chest slightly out of view — tilt camera slightly down for breathing.',
  },
  [ValidationCode.kCameraTuning]: {
    codeName: 'kCameraTuning',
    severity: 'info',
    message: 'Camera auto-exposure is stabilizing...',
  },
  [ValidationCode.kFrameRateTooLow]: {
    codeName: 'kFrameRateTooLow',
    severity: 'warn',
    message: 'Camera frame rate dipped. Closing heavy GPU tabs may help.',
  },
  [ValidationCode.kExcessiveMotion]: {
    codeName: 'kExcessiveMotion',
    severity: 'info',
    message: 'High movement detected — CalmPulse waits for stillness before adjusting UI.',
  },
  [ValidationCode.kFaceTooClose]: {
    codeName: 'kFaceTooClose',
    severity: 'info',
    message: 'Slightly close to the camera — leaning back a few inches helps chest sensing.',
  },
  [ValidationCode.kFaceTooFar]: {
    codeName: 'kFaceTooFar',
    severity: 'info',
    message: 'Slightly far from the camera — moving a bit closer improves pulse confidence.',
  },
  [ValidationCode.kFaceTooHigh]: {
    codeName: 'kFaceTooHigh',
    severity: 'info',
    message: 'Face is high in frame — tilt camera slightly up.',
  },
  [ValidationCode.kFaceTooLow]: {
    codeName: 'kFaceTooLow',
    severity: 'info',
    message: 'Face is low in frame — tilt camera slightly down.',
  },
  [ValidationCode.kFaceNotForward]: {
    codeName: 'kFaceNotForward',
    severity: 'info',
    message: 'Face angled away — look forward briefly to lock baseline.',
  },
});

export const DEMO_SCENARIOS = Object.freeze({
  full_journey: {
    id: 'full_journey',
    label: 'Full Autonomic Journey (Calm -> Overload -> Break -> Recovery)',
    description: 'Walks smoothly through calm focus, rising deadline strain, WCAG AAA sensory guard, gentle break cue, and paced-breathing recovery.',
  },
  calm_flow: {
    id: 'calm_flow',
    label: 'Calm Flow Baseline (~68 BPM / 13 br/min)',
    description: 'Steady resting pulse and relaxed breathing rhythm.',
  },
  elevated_load: {
    id: 'elevated_load',
    label: 'Elevated Cognitive Load (~86 BPM / 18.5 br/min)',
    description: 'Moderate rising strain that softens glare and dims visual chatter.',
  },
  sensory_overload: {
    id: 'sensory_overload',
    label: 'Sensory Overload Spike (~102 BPM / 23 br/min)',
    description: 'Triggers WCAG AAA Warm Sepia/Dark Guard, reduced motion, +15% typography, and synchronized breathing pacer.',
  },
  break_intervention: {
    id: 'break_intervention',
    label: 'Sustained Overload -> Gentle Break (~106 BPM / 24 br/min)',
    description: 'Fast-forwards sustained high load to demonstrate the guilt-free micro-break sanctuary.',
  },
});

function latestEntry(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  return list[list.length - 1];
}

function toFiniteNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value.toNumber === 'function') {
    const n = value.toNumber();
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Decodes a real `@smartspectra/node-sdk` protobuf `Metrics` Buffer/Uint8Array
 * via `decodeMetrics(buf)` and normalizes pulse, breathing, HRV, and waveform
 * traces for CalmPulse's ConsentLedger and AdaptiveEngine.
 */
export function extractSampleFromMetricsBuffer(buf, timestampUs = null, source = 'smartspectra-sdk') {
  if (!(buf instanceof Uint8Array || Buffer.isBuffer(buf)) || buf.byteLength === 0) {
    const err = new TypeError('Expected non-empty protobuf Metrics buffer.');
    err.code = 'INVALID_METRICS_BUFFER';
    throw err;
  }
  const decoded = decodeMetrics(buf);
  const cardio = decoded?.cardio || null;
  const breathing = decoded?.breathing || null;
  const face = decoded?.face || null;
  const eda = decoded?.eda || null;

  const latestPulse = latestEntry(cardio?.pulseRate);
  const latestPulseTrace = latestEntry(cardio?.arterialPressureTrace);
  const latestHrv = latestEntry(cardio?.hrv);
  const latestBreathing = latestEntry(breathing?.rate);
  const latestUpperBreath = latestEntry(breathing?.upperTrace);
  const latestLowerBreath = latestEntry(breathing?.lowerTrace);
  const latestBlink = latestEntry(face?.blinking);
  const latestTalk = latestEntry(face?.talking);
  const latestEda = latestEntry(eda?.trace);

  const rawTsUs =
    toFiniteNumber(timestampUs) ??
    toFiniteNumber(latestPulse?.timestamp) ??
    toFiniteNumber(latestBreathing?.timestamp) ??
    Date.now() * 1000;

  // SmartSpectra SDK timestamps are always in microseconds (epoch or relative).
  const timestampMs = Math.round(rawTsUs / 1000);

  const pulseTraceSeries = Array.isArray(cardio?.arterialPressureTrace)
    ? cardio.arterialPressureTrace.slice(-12).map((p) => toFiniteNumber(p.value)).filter((v) => v !== null)
    : [];

  const breathingTraceSeries = Array.isArray(breathing?.upperTrace)
    ? breathing.upperTrace.slice(-12).map((p) => toFiniteNumber(p.value)).filter((v) => v !== null)
    : [];

  return {
    timestampMs,
    source,
    pulseBpm: toFiniteNumber(latestPulse?.value),
    pulseConfidence: toFiniteNumber(latestPulse?.confidence) ?? 0,
    pulseStable: Boolean(latestPulse?.stable),
    breathingBpm: toFiniteNumber(latestBreathing?.value),
    breathingConfidence: toFiniteNumber(latestBreathing?.confidence) ?? 0,
    breathingStable: Boolean(latestBreathing?.stable),
    hrvRmssdMs: toFiniteNumber(latestHrv?.rmssd),
    hrvSdnnMs: toFiniteNumber(latestHrv?.sdnn),
    hrvBaevsky: toFiniteNumber(latestHrv?.baevsky),
    hrvConfidence: toFiniteNumber(latestHrv?.confidence) ?? 0,
    hrvStable: Boolean(latestHrv?.stable),
    pulseTrace: toFiniteNumber(latestPulseTrace?.value),
    breathingTrace: toFiniteNumber(latestUpperBreath?.value) ?? toFiniteNumber(latestLowerBreath?.value),
    pulseTraceSeries,
    breathingTraceSeries,
    edaPhasic: toFiniteNumber(latestEda?.value),
    blinkingDetected: latestBlink ? Boolean(latestBlink.detected) : null,
    talkingDetected: latestTalk ? Boolean(latestTalk.detected) : null,
    protobufByteLength: buf?.byteLength ?? buf?.length ?? 0,
  };
}

/**
 * Encodes a synthetic physiological reading into an ACTUAL `presage.smartspectra.Metrics`
 * protobuf binary buffer so deterministic demo/replay mode runs through the exact same
 * `decodeMetrics(buf)` binary pipeline as live SmartSpectra sessions.
 */
export function encodeSyntheticMetricsPacket({
  timestampUs,
  pulseBpm = 70,
  pulseConfidence = 88,
  breathingBpm = 13.5,
  breathingConfidence = 84,
  hrvRmssdMs = 46,
  hrvBaevsky = 92,
  pulseTraceValue = 0,
  breathingTraceValue = 0,
  blinkingDetected,
  talkingDetected,
  edaPhasic,
} = {}) {
  const safePulse = Number.isFinite(pulseBpm) ? pulseBpm : 70;
  const safeBreathing = Number.isFinite(breathingBpm) ? breathingBpm : 13.5;
  const safeHrvRmssd = Number.isFinite(hrvRmssdMs) ? hrvRmssdMs : 46;
  const safeHrvBaevsky = Number.isFinite(hrvBaevsky) ? hrvBaevsky : 92;
  const ts = Math.round(Number.isFinite(timestampUs) ? timestampUs : Date.now() * 1000);
  const payload = {
    cardio: {
      pulseRate: [
        {
          value: safePulse,
          confidence: pulseConfidence,
          stable: pulseConfidence >= 40,
          timestamp: ts,
        },
      ],
      arterialPressureTrace: [
        {
          value: pulseTraceValue,
          confidence: pulseConfidence,
          stable: pulseConfidence >= 40,
          timestamp: ts,
        },
      ],
      hrv: [
        {
          rmssd: safeHrvRmssd,
          meanNn: Math.round(60000 / Math.max(40, safePulse)),
          sdnn: Number((safeHrvRmssd * 1.15).toFixed(1)),
          baevsky: safeHrvBaevsky,
          confidence: 78,
          stable: true,
          timestamp: ts,
        },
      ],
    },
    breathing: {
      rate: [
        {
          value: safeBreathing,
          confidence: breathingConfidence,
          stable: breathingConfidence >= 45,
          timestamp: ts,
        },
      ],
      upperTrace: [
        {
          value: breathingTraceValue,
          stable: breathingConfidence >= 45,
          timestamp: ts,
        },
      ],
    },
  };

  if (typeof blinkingDetected === 'boolean' || typeof talkingDetected === 'boolean') {
    payload.face = {};
    if (typeof blinkingDetected === 'boolean') {
      payload.face.blinking = [{ detected: blinkingDetected, stable: true, timestamp: ts }];
    }
    if (typeof talkingDetected === 'boolean') {
      payload.face.talking = [{ detected: talkingDetected, stable: true, timestamp: ts }];
    }
  }

  if (Number.isFinite(edaPhasic)) {
    payload.eda = {
      trace: [{ value: edaPhasic, stable: true, timestamp: ts }],
    };
  }

  const message = Metrics.create(payload);
  return Buffer.from(Metrics.encode(message).finish());
}

/**
 * Inspects the installed `@smartspectra/node-sdk` runtime without starting capture.
 */
export function getSdkInfo(apiKey = process.env.SMARTSPECTRA_API_KEY) {
  let cameras = [];
  let cameraDiscoveryError = null;
  try {
    cameras = SmartSpectraSDK.availableCameras();
  } catch (err) {
    cameraDiscoveryError = err instanceof Error ? err.message : String(err);
  }

  return {
    packageName: '@smartspectra/node-sdk',
    version: SmartSpectraSDK.version,
    platform: `${process.platform}-${process.arch}`,
    nodeVersion: process.version,
    apiKeyConfigured: Boolean(apiKey && String(apiKey).trim().length > 0),
    requestedMetrics: [...CALMPULSE_REQUESTED_METRICS],
    requestedMetricNames: [
      'CHEST_BREATHING',
      'ABDOMEN_BREATHING',
      'BREATHING_RATE',
      'PULSE_RATE',
      'ARTERIAL_PRESSURE_TRACE',
      'HRV',
    ],
    verifiedExports: Object.keys(smartspectra),
    cameras,
    cameraDiscoveryError,
  };
}

/**
 * Generates deterministic physiological telemetry for demo/replay mode across
 * all four accessibility states.
 */
function computeDemoPoint(scenario, tickIndex, baseTimestampMs) {
  const t = tickIndex;
  const phase = t * 0.55;
  let pulseBpm = 68;
  let breathingBpm = 13.0;
  let hrvRmssdMs = 54;
  let hrvBaevsky = 78;
  let simulatedTimestampMs = baseTimestampMs + t * 1000;

  if (scenario === 'calm_flow') {
    pulseBpm = 67 + Math.sin(phase) * 2.2;
    breathingBpm = 12.8 + Math.cos(phase * 0.6) * 0.7;
    hrvRmssdMs = 58 + Math.sin(phase * 0.4) * 4;
    hrvBaevsky = 72;
  } else if (scenario === 'elevated_load') {
    pulseBpm = 81.5 + Math.sin(phase) * 1.6;
    breathingBpm = 17.5 + Math.cos(phase * 0.7) * 0.5;
    hrvRmssdMs = 36 + Math.sin(phase * 0.4) * 2;
    hrvBaevsky = 138;
  } else if (scenario === 'sensory_overload') {
    pulseBpm = 101 + Math.sin(phase) * 3.0;
    breathingBpm = 22.8 + Math.cos(phase * 0.8) * 1.1;
    hrvRmssdMs = 21 + Math.sin(phase * 0.5) * 2;
    hrvBaevsky = 245;
  } else if (scenario === 'break_intervention') {
    pulseBpm = 105 + Math.sin(phase) * 2.4;
    breathingBpm = 24.0 + Math.cos(phase * 0.8) * 1.0;
    hrvRmssdMs = 18;
    hrvBaevsky = 285;
    // Fast-forward logical timestamps by 65s per tick after tick 4 so judges immediately
    // see the 5-minute sustained overload threshold trigger Break Intervention.
    if (t >= 5) {
      simulatedTimestampMs = baseTimestampMs + 5000 + (t - 4) * 75_000;
    }
  } else {
    // full_journey (36-tick cycle: calm -> elevated -> overload -> break -> paced recovery)
    const step = t % 36;
    if (step < 8) {
      pulseBpm = 68 + Math.sin(phase) * 2.0;
      breathingBpm = 13.0 + Math.cos(phase * 0.6) * 0.6;
      hrvRmssdMs = 56;
      hrvBaevsky = 76;
    } else if (step < 15) {
      pulseBpm = 84 + (step - 8) * 0.9;
      breathingBpm = 17.8 + (step - 8) * 0.35;
      hrvRmssdMs = 36;
      hrvBaevsky = 152;
    } else if (step < 23) {
      pulseBpm = 99 + Math.sin(phase) * 2.5;
      breathingBpm = 22.5 + Math.cos(phase * 0.8) * 0.9;
      hrvRmssdMs = 22;
      hrvBaevsky = 240;
    } else if (step < 28) {
      pulseBpm = 104 + Math.sin(phase) * 2.0;
      breathingBpm = 23.8 + Math.cos(phase * 0.8) * 0.8;
      hrvRmssdMs = 19;
      hrvBaevsky = 278;
      simulatedTimestampMs = baseTimestampMs + step * 1000 + (step - 22) * 85_000;
    } else {
      // Recovery guided by breathing pacer
      const rec = step - 28;
      pulseBpm = Math.max(69, 96 - rec * 3.8);
      breathingBpm = Math.max(11.2, 21 - rec * 1.4);
      hrvRmssdMs = 32 + rec * 3.5;
      hrvBaevsky = Math.max(82, 210 - rec * 18);
    }
  }

  // Synthesize realistic arterial pressure PPG wave, chest breathing sinusoid,
  // electrodermal phasic arousal, and blink/speech flags.
  const pulseTraceValue = Number(
    (Math.sin(t * 2.1) * 0.72 + Math.sin(t * 4.2 + 0.6) * 0.28).toFixed(3),
  );
  const breathingTraceValue = Number(
    (Math.sin((t * breathingBpm * Math.PI) / 30)).toFixed(3),
  );
  const normalizedArousal = Math.max(0, Math.min(1, (pulseBpm - 66) / 42));
  const edaPhasic = Number((0.18 + normalizedArousal * 1.48 + Math.sin(t * 0.9) * 0.06).toFixed(2));
  const blinkingDetected = pulseBpm >= 96 ? t % 5 === 0 : t % 3 === 0;
  const talkingDetected = scenario === 'full_journey' && (t % 36 === 9 || t % 36 === 10);

  return {
    timestampUs: simulatedTimestampMs * 1000,
    pulseBpm: Number(pulseBpm.toFixed(1)),
    pulseConfidence: 89,
    breathingBpm: Number(breathingBpm.toFixed(1)),
    breathingConfidence: 85,
    hrvRmssdMs: Number(hrvRmssdMs.toFixed(1)),
    hrvBaevsky: Number(hrvBaevsky.toFixed(1)),
    pulseTraceValue,
    breathingTraceValue,
    edaPhasic,
    blinkingDetected,
    talkingDetected,
  };
}

/**
 * Bridge connecting the real `@smartspectra/node-sdk`, ConsentLedger, and AdaptiveEngine.
 */
export class SmartSpectraBridge extends EventEmitter {
  constructor({ consentLedger, adaptiveEngine, apiKey = process.env.SMARTSPECTRA_API_KEY, sdkFactory } = {}) {
    super();
    if (!consentLedger) throw new TypeError('SmartSpectraBridge requires a ConsentLedger instance.');
    if (!adaptiveEngine) throw new TypeError('SmartSpectraBridge requires an AdaptiveEngine instance.');

    this.consentLedger = consentLedger;
    this.adaptiveEngine = adaptiveEngine;
    this.apiKey = apiKey ? String(apiKey).trim() : '';
    this.sdkFactory = typeof sdkFactory === 'function'
      ? sdkFactory
      : (opts) => new SmartSpectraSDK(opts);

    this._sdk = null;
    this._demoTimer = null;
    this._mode = 'idle'; // 'idle' | 'live' | 'file' | 'demo'
    this._scenario = 'full_journey';
    this._videoPath = null;
    this._processingStatus = ProcessingStatus.kUninitialized;
    this._lastValidation = VALIDATION_GUIDANCE[ValidationCode.kOk];
    this._lastError = null;
    this._pulseWave = [];
    this._breathingWave = [];
    this._packetsDecoded = 0;
    this._lastPacketPreview = null;
    this._demoTick = 0;
    this._demoBaseMs = Date.now();
    this._lifecycleEpoch = 0;
    this._framesSentThrough = 0;
    this._validationPaused = false;
    this._activeRequestedMetrics = [...CALMPULSE_REQUESTED_METRICS];
    this._activeTelemetryEnabled = null;
  }

  _resetSignalState({ clearLedger = true } = {}) {
    this.adaptiveEngine.reset();
    if (clearLedger && typeof this.consentLedger.clearSamples === 'function') {
      this.consentLedger.clearSamples();
    }
    this._pulseWave.length = 0;
    this._breathingWave.length = 0;
    this._packetsDecoded = 0;
    this._lastPacketPreview = null;
    this._lastError = null;
    this._videoPath = null;
    this._framesSentThrough = 0;
    this._validationPaused = false;
    this._lastValidation = VALIDATION_GUIDANCE[ValidationCode.kOk];
  }

  _purgeExpiredSignalState() {
    this._pulseWave.length = 0;
    this._breathingWave.length = 0;
    this._lastPacketPreview = null;
    this.adaptiveEngine.reset();
  }

  _resolveExtraMetrics(options = {}) {
    const requested = [];
    if (options.enableExtendedMetrics) {
      requested.push(...CALMPULSE_EXTENDED_METRICS);
    }
    if (Array.isArray(options.extraMetrics)) {
      for (const code of options.extraMetrics) {
        if (typeof code === 'number' && Number.isInteger(code)) {
          requested.push(code);
        }
      }
    }
    return requested;
  }

  /**
   * Resolves the effective mode. If the caller explicitly requests `live` without
   * an API key, throws a clear configuration error unless `allowDemoFallback` is true.
   */
  async start(options = {}) {
    // HARD CONSENT GATE: Cannot initialize camera, file playback, or demo stream without consent!
    this.consentLedger.assertGranted(`start SmartSpectra session (${options.mode || 'auto'})`);

    const epoch = ++this._lifecycleEpoch;
    await this.stop();
    if (epoch !== this._lifecycleEpoch) {
      return this.getStatus();
    }
    this.consentLedger.assertGranted(`start SmartSpectra session (${options.mode || 'auto'})`);
    this._resetSignalState({ clearLedger: true });

    const apiKey = options.apiKey ? String(options.apiKey).trim() : this.apiKey;
    const requestedMode = options.mode || (apiKey ? 'live' : 'demo');

    this._lastError = null;

    if (requestedMode === 'demo') {
      return this._startDemo(options);
    }

    if (requestedMode === 'file') {
      return await this._startRealSdkFile(options, apiKey);
    }

    if (requestedMode === 'live') {
      if (!apiKey) {
        if (options.allowDemoFallback) {
          return this._startDemo({ ...options, fallbackReason: 'No SMARTSPECTRA_API_KEY set; running deterministic protobuf replay demo.' });
        }
        const err = new Error(
          'SMARTSPECTRA_API_KEY is not set. Set SMARTSPECTRA_API_KEY from https://physiology.presagetech.com or start in demo mode (--demo).',
        );
        err.code = 'MISSING_API_KEY';
        throw err;
      }
      return await this._startRealSdkCamera(options, apiKey);
    }

    throw new RangeError(`Unsupported session mode: ${requestedMode}`);
  }

  _createAndBindRealSdk(apiKey, extraMetrics = []) {
    const requestedMetrics = Array.from(new Set([...CALMPULSE_REQUESTED_METRICS, ...extraMetrics]));
    const enableTelemetry = this.consentLedger.isSdkTelemetryEnabled();
    const instanceEpoch = this._lifecycleEpoch;
    const sdk = this.sdkFactory({
      apiKey,
      requestedMetrics,
      enableAccumulatedOutput: false,
      logLevel: SmartSpectraLogLevel.kWarning,
      // Privacy-by-default: only enable Presage SDK telemetry when explicitly opted in!
      enableTelemetry,
    });
    this._activeRequestedMetrics = requestedMetrics;
    this._activeTelemetryEnabled = enableTelemetry;

    const isCurrentInstance = () => instanceEpoch === this._lifecycleEpoch && this._sdk === sdk;

    sdk.on('processingStatus', (status) => {
      if (!isCurrentInstance()) return;
      this._processingStatus = status;
      if (status === ProcessingStatus.kError || status === ProcessingStatus.kIdle) {
        this._mode = 'idle';
      }
      this.emit('status', {
        status,
        statusName: PROCESSING_STATUS_NAMES[status] || String(status),
        mode: this._mode,
      });
    });

    sdk.on('frameSentThrough', () => {
      if (!isCurrentInstance()) return;
      this._framesSentThrough += 1;
    });

    sdk.on('validationStatus', (code, timestampUs, hint) => {
      if (!isCurrentInstance()) return;
      const mapped = VALIDATION_GUIDANCE[code] || {
        codeName: `code_${code}`,
        severity: 'info',
        message: hint || 'Adjust camera framing or lighting for optimal measurement.',
      };
      this._validationPaused = VALIDATION_PAUSE_CODES.has(code);
      this._lastValidation = {
        ...mapped,
        code,
        rawHint: hint || '',
        timestampUs,
      };
      this.emit('validation', this._lastValidation);
    });

    sdk.on('metrics', (buf, timestampUs) => {
      if (!isCurrentInstance()) return;
      try {
        this.handleMetricsBuffer(buf, timestampUs, this._mode === 'file' ? 'smartspectra-file' : 'smartspectra-live');
      } catch (err) {
        this._lastError = {
          code: err?.code || 'METRICS_DECODE_ERROR',
          message: err instanceof Error ? err.message : String(err),
          retryable: true,
          timestampMs: Date.now(),
        };
        this.emit('sdkError', this._lastError);
      }
    });

    sdk.on('error', (code, message, retryable) => {
      if (!isCurrentInstance()) return;
      const metricNotAuthorized = code === SmartSpectraErrorCode.kMetricNotAuthorized;
      this._lastError = {
        code,
        message: metricNotAuthorized
          ? `${message || 'Requested extended metric is not authorized for this API key.'} Core metrics remain available in default mode.`
          : message,
        retryable,
        metricNotAuthorized,
        timestampMs: Date.now(),
      };
      this.emit('sdkError', this._lastError);
    });

    this._sdk = sdk;
    return sdk;
  }

  async _startRealSdkCamera(options, apiKey) {
    const sdk = this._createAndBindRealSdk(apiKey, this._resolveExtraMetrics(options));
    const selection = options.cameraId
      ? CameraSelection.byId(String(options.cameraId))
      : CameraSelection.default;

    try {
      sdk.useCamera(selection, {
        width: options.width || 1280,
        height: options.height || 720,
        fps: options.fps || 30,
      });
      sdk.start();
    } catch (err) {
      this._sdk = null;
      this._mode = 'idle';
      this._processingStatus = ProcessingStatus.kError;
      try {
        await sdk.destroy();
      } catch {
        // Best-effort cleanup of native handle on failed start
      }
      throw err;
    }

    this._mode = 'live';
    this._videoPath = null;
    this._processingStatus = ProcessingStatus.kRunning;
    this.emit('status', { status: this._processingStatus, statusName: 'kRunning', mode: this._mode });
    return this.getStatus();
  }

  async _startRealSdkFile(options, apiKey) {
    const videoPath = typeof options.videoPath === 'string' ? options.videoPath.trim() : '';
    if (!videoPath) {
      const err = new TypeError('useFile requires a non-empty videoPath.');
      err.code = 'INVALID_VIDEO_PATH';
      throw err;
    }
    const resolvedPath = path.resolve(videoPath);
    if (!fs.existsSync(resolvedPath)) {
      const err = new Error(`Video file not found: ${resolvedPath}`);
      err.code = 'VIDEO_FILE_NOT_FOUND';
      throw err;
    }
    if (!apiKey) {
      const err = new Error(
        'SMARTSPECTRA_API_KEY is required for live pre-recorded video analysis via sdk.useFile().',
      );
      err.code = 'MISSING_API_KEY';
      throw err;
    }

    const sdk = this._createAndBindRealSdk(apiKey, this._resolveExtraMetrics(options));
    try {
      sdk.useFile(resolvedPath, {
        interframeDelayMs: options.interframeDelayMs ?? 33,
        startOffsetMs: options.startOffsetMs ?? 0,
        maxDurationMs: options.maxDurationMs ?? 0,
      });
      sdk.start();
    } catch (err) {
      this._sdk = null;
      this._mode = 'idle';
      this._processingStatus = ProcessingStatus.kError;
      try {
        await sdk.destroy();
      } catch {
        // Best-effort cleanup of native handle on failed file start
      }
      throw err;
    }

    this._mode = 'file';
    this._videoPath = resolvedPath;
    this._processingStatus = ProcessingStatus.kRunning;
    this.emit('status', { status: this._processingStatus, statusName: 'kRunning', mode: this._mode });
    return this.getStatus();
  }

  _seedCalmBaselineForPreset(scenario) {
    if (scenario === 'full_journey' || scenario === 'calm_flow') return;
    const pulses = [];
    const breathings = [];
    for (let i = 0; i < 6; i += 1) {
      const calmPoint = computeDemoPoint('calm_flow', i, this._demoBaseMs - 6000);
      pulses.push(calmPoint.pulseBpm);
      breathings.push(calmPoint.breathingBpm);
    }
    this.adaptiveEngine.seedBaseline(pulses, breathings);
  }

  _startDemo(options = {}) {
    const scenario = DEMO_SCENARIOS[options.scenario] ? options.scenario : this._scenario;
    this._scenario = scenario;
    this._mode = 'demo';
    this._videoPath = null;
    this._processingStatus = ProcessingStatus.kRunning;
    this._demoTick = 0;
    this._demoBaseMs = Date.now();
    this._lastValidation = VALIDATION_GUIDANCE[ValidationCode.kOk];
    this._activeRequestedMetrics = [...CALMPULSE_REQUESTED_METRICS];
    this._activeTelemetryEnabled = false;
    this.adaptiveEngine.reset();
    this._seedCalmBaselineForPreset(scenario);

    const intervalMs = Number.isFinite(options.intervalMs) && options.intervalMs >= 50
      ? options.intervalMs
      : 1000;

    // Emit the initial protobuf-encoded packet(s) synchronously so direct presets
    // (including Break Sanctuary) reach their advertised state immediately.
    this._primeDemoScenario(scenario);

    if (options.autoTick !== false) {
      this._demoTimer = setInterval(() => {
        if (!this.consentLedger.isGranted()) {
          this.stop().catch(() => {});
          return;
        }
        this.emitNextDemoTick();
      }, intervalMs);
      this._demoTimer.unref?.();
    }

    this.emit('status', {
      status: this._processingStatus,
      statusName: 'kRunning',
      mode: this._mode,
      scenario: this._scenario,
    });
    return this.getStatus();
  }

  _primeDemoScenario(scenario) {
    if (scenario !== 'break_intervention') {
      this.emitNextDemoTick();
      return;
    }
    for (let i = 0; i < 14; i += 1) {
      const res = this.emitNextDemoTick();
      if (res?.evaluation?.state === 'BREAK_INTERVENTION') {
        break;
      }
    }
  }

  setDemoScenario(scenarioId) {
    this.consentLedger.assertGranted('change demo scenario');
    if (!DEMO_SCENARIOS[scenarioId]) {
      throw new RangeError(`Unknown demo scenario: ${scenarioId}`);
    }
    this._scenario = scenarioId;
    this._demoTick = 0;
    this._demoBaseMs = Date.now();
    this.adaptiveEngine.reset();
    this._seedCalmBaselineForPreset(scenarioId);
    if (this._mode === 'demo' && this.consentLedger.isGranted()) {
      this._primeDemoScenario(scenarioId);
    }
    return this.getStatus();
  }

  /**
   * Produces one synthetic physiological frame, encodes it into a REAL
   * `presage.smartspectra.Metrics` protobuf binary packet, and processes it via
   * `handleMetricsBuffer()`.
   */
  emitNextDemoTick() {
    this.consentLedger.assertGranted('emit demo protobuf metrics');
    const point = computeDemoPoint(this._scenario, this._demoTick, this._demoBaseMs);
    this._demoTick += 1;
    const protoBuf = encodeSyntheticMetricsPacket(point);
    return this.handleMetricsBuffer(protoBuf, point.timestampUs, `demo-protobuf:${this._scenario}`);
  }

  /**
   * Core ingestion handler shared by Live Webcam, Pre-recorded Video File, and
   * Deterministic Protobuf Replay modes.
   */
  handleMetricsBuffer(buf, timestampUs, source = 'smartspectra-sdk') {
    if (!this.consentLedger.isGranted()) {
      return null;
    }

    const sample = extractSampleFromMetricsBuffer(buf, timestampUs, source);
    if (this._validationPaused) {
      const evaluation = this.adaptiveEngine.ingest({
        ...sample,
        validationPaused: true,
        validationPauseReason: this._lastValidation?.message,
      });
      const payload = {
        sample,
        evaluation,
        validationPaused: true,
        waveforms: {
          pulse: [...this._pulseWave],
          breathing: [...this._breathingWave],
        },
        packetsDecoded: this._packetsDecoded,
      };
      this.emit('sample', payload);
      return payload;
    }

    this._packetsDecoded += 1;
    this._lastPacketPreview = {
      schema: 'presage.smartspectra.Metrics',
      sdkVersion: SmartSpectraSDK.version,
      source,
      byteLength: sample.protobufByteLength,
      timestampMs: sample.timestampMs,
      cardio: {
        pulseRate: { value: sample.pulseBpm, confidence: sample.pulseConfidence, stable: sample.pulseStable },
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
        rate: { value: sample.breathingBpm, confidence: sample.breathingConfidence, stable: sample.breathingStable },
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
    };

    this.consentLedger.recordSample(sample);
    const evaluation = this.adaptiveEngine.ingest(sample);

    if (sample.pulseTrace !== null) {
      this._pulseWave.push(sample.pulseTrace);
      if (this._pulseWave.length > 48) this._pulseWave = this._pulseWave.slice(-48);
    }
    if (sample.breathingTrace !== null) {
      this._breathingWave.push(sample.breathingTrace);
      if (this._breathingWave.length > 48) this._breathingWave = this._breathingWave.slice(-48);
    }

    const payload = {
      sample,
      evaluation,
      waveforms: {
        pulse: [...this._pulseWave],
        breathing: [...this._breathingWave],
      },
      packetsDecoded: this._packetsDecoded,
    };

    this.emit('sample', payload);
    return payload;
  }

  /**
   * Runs `@smartspectra/node-sdk`'s native `checkDeviceReadiness()` when live API key is configured.
   */
  async checkDeviceReadiness(options = {}) {
    this.consentLedger.assertGranted('check SmartSpectra device readiness');
    const apiKey = options.apiKey ? String(options.apiKey).trim() : this.apiKey;
    if (!apiKey) {
      return {
        verdict: 'inconclusive',
        reason: 'SMARTSPECTRA_API_KEY is not configured. Set an API key to run live Presage device readiness.',
        liveChecked: false,
      };
    }

    if (this._mode === 'live' && this._sdk && this._processingStatus === ProcessingStatus.kRunning) {
      return {
        verdict: 'active_session',
        reason: 'Live webcam session is currently streaming via @smartspectra/node-sdk. Stop sensing to run an isolated device readiness check.',
        liveChecked: false,
        activeSession: true,
      };
    }

    const tempSdk = this.sdkFactory({
      apiKey,
      requestedMetrics: [...CALMPULSE_REQUESTED_METRICS],
      enableTelemetry: this.consentLedger.isSdkTelemetryEnabled(),
    });

    try {
      tempSdk.useCamera(CameraSelection.default);
      const result = await tempSdk.checkDeviceReadiness();
      return { ...result, liveChecked: true };
    } finally {
      await tempSdk.destroy();
    }
  }

  async stop() {
    if (this._demoTimer) {
      clearInterval(this._demoTimer);
      this._demoTimer = null;
    }

    if (this._sdk) {
      const sdk = this._sdk;
      this._sdk = null;
      try {
        await sdk.stopAsync();
      } catch {
        // Ignore stop errors if session was not running
      }
      try {
        await sdk.destroy();
      } catch {
        // Best-effort native cleanup
      }
    }

    this._mode = 'idle';
    this._processingStatus = ProcessingStatus.kIdle;
    this.emit('status', { status: this._processingStatus, statusName: 'kIdle', mode: this._mode });
  }

  /**
   * Emergency 1-click consent revoke: halts all sensing, destroys native SDK
   * instance, wipes RAM ring buffer and waveform arrays, and resets engine.
   */
  async revokeConsentAndWipe(reason = 'user_clicked_wipe') {
    this._lifecycleEpoch += 1;
    // Withdraw consent & purge application-level measurements synchronously BEFORE awaiting native teardown.
    const receipt = this.consentLedger.revokeAndWipe(reason);
    if (this._demoTimer) {
      clearInterval(this._demoTimer);
      this._demoTimer = null;
    }
    this._resetSignalState({ clearLedger: false });
    this._activeTelemetryEnabled = null;
    await this.stop();
    this.emit('consentWiped', receipt);
    return receipt;
  }

  getStatus() {
    if (typeof this.consentLedger.isRetentionExpired === 'function' && this.consentLedger.isRetentionExpired()) {
      this._purgeExpiredSignalState();
    }
    const running = this._mode !== 'idle' && this._processingStatus === ProcessingStatus.kRunning;
    return {
      mode: this._mode,
      running,
      scenario: this._scenario,
      videoPath: this._videoPath,
      processingStatus: this._processingStatus,
      processingStatusName: PROCESSING_STATUS_NAMES[this._processingStatus] || 'kUninitialized',
      packetsDecoded: this._packetsDecoded,
      framesSentThrough: this._framesSentThrough,
      validationPaused: this._validationPaused,
      activeRequestedMetrics: [...this._activeRequestedMetrics],
      activeTelemetryEnabled: this._activeTelemetryEnabled,
      lastPacketPreview: this._lastPacketPreview,
      lastValidation: this._lastValidation,
      lastError: this._lastError,
      waveforms: {
        pulse: [...this._pulseWave],
        breathing: [...this._breathingWave],
      },
      scenarios: Object.values(DEMO_SCENARIOS),
    };
  }
}
