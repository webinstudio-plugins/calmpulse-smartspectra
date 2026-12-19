import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  ConsentLedger,
  ConsentRequiredError,
  DEFAULT_RETENTION_SECONDS,
} from '../src/consent-ledger.mjs';
import {
  ADAPTIVE_STATES,
  ACCESSIBILITY_THEMES,
  PACER_PATTERNS,
  AdaptiveEngine,
  computeContrastRatio,
  computeGuidedPacer,
  getAllWcagContrastAudits,
} from '../src/adaptive-engine.mjs';
import {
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
  decodeMetrics,
  setMetricsClass,
  Metrics,
  CALMPULSE_REQUESTED_METRICS,
  CALMPULSE_EXTENDED_METRICS,
  VALIDATION_GUIDANCE,
  extractSampleFromMetricsBuffer,
  encodeSyntheticMetricsPacket,
  getSdkInfo,
  SmartSpectraBridge,
} from '../src/smartspectra-bridge.mjs';
import { createCalmPulseServer } from '../src/server.mjs';

/* ============================================================================
 * 1. Real @smartspectra/node-sdk Module & Protobuf Verification (5 tests)
 * ========================================================================== */

test('SDK 1: real @smartspectra/node-sdk loads and reports version 3.5.0', () => {
  assert.equal(typeof SmartSpectraSDK, 'function');
  assert.equal(SmartSpectraSDK.version, '3.5.0');
  assert.equal(typeof SmartSpectraSDK.availableCameras, 'function');
});

test('SDK 2: all required @smartspectra/node-sdk exports and enums exist', () => {
  assert.ok(CameraSelection && typeof CameraSelection.byId === 'function');
  assert.equal(CameraSelection.default.kind, 'default');
  assert.equal(ProcessingStatus.kRunning, 3);
  assert.equal(SmartSpectraLogLevel.kWarning, 2);
  assert.equal(PixelFormat.kRGB, 0);
  assert.equal(ValidationCode.kOk, 0);
  assert.equal(ValidationCode.kTooDark, 5);
  assert.equal(SmartSpectraErrorCode.kAuthenticationFailed, 2);
  assert.equal(FrameTransform.kNone, 0);
  assert.equal(MetricType.PULSE_RATE, 15);
  assert.equal(MetricType.BREATHING_RATE, 2);
  assert.equal(MetricType.HRV, 17);
  assert.equal(typeof decodeMetrics, 'function');
  assert.equal(typeof setMetricsClass, 'function');
  assert.ok(Array.isArray(faceMetrics) && faceMetrics.includes(MetricType.BLINKING));
});

test('SDK 3: requested metrics bundle uses valid breathingMetrics + cardioMetrics only', () => {
  assert.deepEqual(CALMPULSE_REQUESTED_METRICS, [...breathingMetrics, ...cardioMetrics]);
  assert.deepEqual(CALMPULSE_REQUESTED_METRICS, [0, 1, 2, 15, 16, 17]);
  // Ensure unavailable metrics that cause kConfigurationFailed are NOT requested
  assert.ok(!CALMPULSE_REQUESTED_METRICS.includes(MetricType.APNEA));
  assert.ok(!CALMPULSE_REQUESTED_METRICS.includes(MetricType.BREATHING_AMPLITUDE));
});

test('SDK 4: getSdkInfo inspects installed SDK runtime safely without active capture', () => {
  const info = getSdkInfo('');
  assert.equal(info.packageName, '@smartspectra/node-sdk');
  assert.equal(info.version, '3.5.0');
  assert.equal(info.apiKeyConfigured, false);
  assert.ok(Array.isArray(info.cameras));
  assert.ok(info.verifiedExports.includes('SmartSpectraSDK'));
  assert.ok(info.verifiedExports.includes('decodeMetrics'));
});

test('SDK 5: real Metrics protobuf encode -> decodeMetrics() round-trip extracts all vitals', () => {
  const tsUs = 1_765_700_000_000_000;
  const buf = encodeSyntheticMetricsPacket({
    timestampUs: tsUs,
    pulseBpm: 74.5,
    pulseConfidence: 91.2,
    breathingBpm: 14.3,
    breathingConfidence: 86.4,
    hrvRmssdMs: 52.1,
    hrvBaevsky: 88.5,
    pulseTraceValue: 0.42,
    breathingTraceValue: -0.31,
  });

  assert.ok(Buffer.isBuffer(buf) && buf.length > 0);
  const decodedRaw = decodeMetrics(buf);
  assert.ok(decodedRaw instanceof Metrics || typeof decodedRaw === 'object');

  const sample = extractSampleFromMetricsBuffer(buf, tsUs, 'test-proto');
  assert.equal(sample.source, 'test-proto');
  assert.ok(Math.abs(sample.pulseBpm - 74.5) < 0.01);
  assert.ok(Math.abs(sample.pulseConfidence - 91.2) < 0.01);
  assert.equal(sample.pulseStable, true);
  assert.ok(Math.abs(sample.breathingBpm - 14.3) < 0.01);
  assert.ok(Math.abs(sample.breathingConfidence - 86.4) < 0.01);
  assert.equal(sample.breathingStable, true);
  assert.ok(Math.abs(sample.hrvRmssdMs - 52.1) < 0.01);
  assert.ok(Math.abs(sample.hrvBaevsky - 88.5) < 0.01);
  assert.ok(Math.abs(sample.pulseTrace - 0.42) < 0.01);
  assert.ok(Math.abs(sample.breathingTrace - (-0.31)) < 0.01);
});

/* ============================================================================
 * 2. Hard Consent Gate & RAM-Only Ring Buffer (ConsentLedger, 9 tests)
 * ========================================================================== */

test('Consent 1: assertGranted throws ConsentRequiredError before explicit opt-in', () => {
  const ledger = new ConsentLedger();
  assert.equal(ledger.isGranted(), false);
  assert.throws(() => ledger.assertGranted('start camera'), ConsentRequiredError);
});

test('Consent 2: recordSample refuses data retention before consent is granted', () => {
  const ledger = new ConsentLedger();
  assert.throws(
    () => ledger.recordSample({ pulseBpm: 70, breathingBpm: 13 }),
    ConsentRequiredError,
  );
  assert.equal(ledger.getBufferSize(), 0);
});

test('Consent 3: partial informed consent is rejected with ConsentRequiredError', () => {
  const ledger = new ConsentLedger();
  assert.throws(
    () => ledger.grant({
      cameraAccess: true,
      presageCloudInference: true,
      adaptiveUiChanges: true,
      nonMedicalAcknowledged: false,
    }),
    ConsentRequiredError,
  );
  assert.equal(ledger.isGranted(), false);
});

test('Consent 4: full informed consent succeeds with SDK telemetry OFF by default', () => {
  const ledger = new ConsentLedger();
  const status = ledger.grant({
    cameraAccess: true,
    presageCloudInference: true,
    adaptiveUiChanges: true,
    nonMedicalAcknowledged: true,
  });

  assert.equal(status.granted, true);
  assert.equal(status.sdkTelemetryOptIn, false);
  assert.equal(ledger.isSdkTelemetryEnabled(), false);
  assert.equal(status.retentionPolicy.diskPersistence, false);
  assert.equal(status.retentionPolicy.videoFramesStored, 0);
  assert.equal(status.retentionPolicy.maxRetentionSeconds, DEFAULT_RETENTION_SECONDS);
  assert.equal(status.receipts.length, 1);
  assert.equal(status.receipts[0].type, 'CONSENT_GRANTED');
});

test('Consent 5: explicit SDK telemetry opt-in is respected only when requested', () => {
  const ledger = new ConsentLedger();
  ledger.grant({ acceptAll: true, sdkTelemetryOptIn: true });
  assert.equal(ledger.isSdkTelemetryEnabled(), true);
  assert.equal(ledger.getStatus().sdkDisclosure.sdkTelemetryConfigured, true);
});

test('Consent 6: recordSample strips raw frame buffers and stores numeric fields only', () => {
  const ledger = new ConsentLedger();
  ledger.grant({ acceptAll: true });
  const stored = ledger.recordSample({
    timestampMs: 100_000,
    pulseBpm: 72,
    pulseConfidence: 90,
    breathingBpm: 14,
    breathingConfidence: 88,
    rawVideoFrame: Buffer.from([1, 2, 3, 4]),
    faceImageBase64: 'SHOULD_NEVER_BE_STORED',
  });

  assert.equal('rawVideoFrame' in stored, false);
  assert.equal('faceImageBase64' in stored, false);
  assert.equal(stored.pulseBpm, 72);
  assert.equal(ledger.getBufferedSamples().length, 1);
});

test('Consent 7: ephemeral ring buffer prunes samples older than 180 seconds', () => {
  let clockMs = 1_000_000;
  const ledger = new ConsentLedger({ retentionSeconds: 180, nowFn: () => clockMs });
  ledger.grant({ acceptAll: true });

  ledger.recordSample({ timestampMs: clockMs, pulseBpm: 70 });
  clockMs += 100_000;
  ledger.recordSample({ timestampMs: clockMs, pulseBpm: 72 });
  assert.equal(ledger.getBufferSize(), 2);

  clockMs += 90_000; // First sample is now 190s old -> must be evicted
  ledger.recordSample({ timestampMs: clockMs, pulseBpm: 74 });
  const samples = ledger.getBufferedSamples();
  assert.equal(samples.length, 2);
  assert.equal(samples[0].pulseBpm, 72);
  assert.equal(samples[1].pulseBpm, 74);
});

test('Consent 8: ring buffer enforces hard maxSamples memory cap', () => {
  let clockMs = 5_000_000;
  const ledger = new ConsentLedger({ maxSamples: 5, nowFn: () => clockMs });
  ledger.grant({ acceptAll: true });

  for (let i = 0; i < 12; i += 1) {
    clockMs += 1000;
    ledger.recordSample({ timestampMs: clockMs, pulseBpm: 60 + i });
  }
  const samples = ledger.getBufferedSamples();
  assert.equal(samples.length, 5);
  assert.equal(samples[0].pulseBpm, 67);
  assert.equal(samples[4].pulseBpm, 71);
});

test('Consent 9: revokeAndWipe clears all RAM samples, revokes gate, and logs receipt', () => {
  const ledger = new ConsentLedger();
  ledger.grant({ acceptAll: true });
  for (let i = 0; i < 5; i += 1) {
    ledger.recordSample({ timestampMs: Date.now() + i * 1000, pulseBpm: 75 });
  }
  assert.equal(ledger.getBufferSize(), 5);

  const receipt = ledger.revokeAndWipe('unit_test_wipe');
  assert.equal(receipt.type, 'CONSENT_REVOKED_AND_WIPED');
  assert.equal(receipt.samplesPurged, 5);
  assert.equal(receipt.remainingSamplesInRam, 0);
  assert.equal(receipt.diskFilesCreated, 0);
  assert.equal(ledger.getBufferSize(), 0);
  assert.equal(ledger.isGranted(), false);
  assert.throws(() => ledger.assertGranted('after wipe'), ConsentRequiredError);
});

/* ============================================================================
 * 3. Physiology -> Accessibility Adaptive Engine & WCAG AAA (10 tests)
 * ========================================================================== */

test('Engine 1: computeContrastRatio verifies exact WCAG 2.1 luminance ratios', () => {
  assert.equal(computeContrastRatio('#FFFFFF', '#000000'), 21);
  assert.equal(computeContrastRatio('#1E1810', '#1E1810'), 1);
  assert.throws(() => computeContrastRatio('not-a-hex', '#FFFFFF'), RangeError);
});

test('Engine 2: ALL accessibility theme palettes strictly meet WCAG AAA (>= 7.0:1)', () => {
  for (const [stateName, theme] of Object.entries(ACCESSIBILITY_THEMES)) {
    const p = theme.palette;
    const textContrast = computeContrastRatio(p.text, p.surface);
    const bgContrast = computeContrastRatio(p.text, p.bg);
    const mutedContrast = computeContrastRatio(p.muted, p.surface);
    const accentContrast = computeContrastRatio(p.accentText, p.accent);

    assert.ok(textContrast >= 7.0, `${stateName} text/surface ${textContrast} < 7.0`);
    assert.ok(bgContrast >= 7.0, `${stateName} text/bg ${bgContrast} < 7.0`);
    assert.ok(mutedContrast >= 7.0, `${stateName} muted/surface ${mutedContrast} < 7.0`);
    assert.ok(accentContrast >= 7.0, `${stateName} accent ${accentContrast} < 7.0`);

    if (theme.darkVariantPalette) {
      const d = theme.darkVariantPalette;
      assert.ok(computeContrastRatio(d.text, d.surface) >= 7.0, `${stateName} dark text/surface < 7.0`);
      assert.ok(computeContrastRatio(d.muted, d.surface) >= 7.0, `${stateName} dark muted/surface < 7.0`);
      assert.ok(computeContrastRatio(d.accentText, d.accent) >= 7.0, `${stateName} dark accent < 7.0`);
    }
  }
});

test('Engine 3: resting baseline readings calibrate and remain in CALM_FLOW', () => {
  const engine = new AdaptiveEngine({ baselineWindowSize: 6, rollingWindowSize: 4 });
  let snap;
  for (let i = 0; i < 6; i += 1) {
    snap = engine.ingest({
      timestampMs: 1_000_000 + i * 1000,
      pulseBpm: 68 + (i % 2),
      pulseConfidence: 90,
      breathingBpm: 13.0,
      breathingConfidence: 88,
      hrvRmssdMs: 55,
      hrvBaevsky: 75,
    });
  }
  assert.equal(snap.state, ADAPTIVE_STATES.CALM_FLOW);
  assert.equal(snap.baseline.calibrated, true);
  assert.equal(snap.theme.typography.fontScale, 1.0);
  assert.equal(snap.theme.motion.reducedMotion, false);
  assert.equal(snap.theme.contrastMetrics.meetsWcagAAA, true);
});

test('Engine 4: low-confidence readings do not falsely trigger sensory overload', () => {
  const engine = new AdaptiveEngine();
  engine.ingest({
    timestampMs: 1000,
    pulseBpm: 68,
    pulseConfidence: 90,
    breathingBpm: 13,
    breathingConfidence: 85,
  });
  const noisy = engine.ingest({
    timestampMs: 2000,
    pulseBpm: 130,
    pulseConfidence: 15, // Below minimum confidence 40
    breathingBpm: 28,
    breathingConfidence: 20, // Below minimum confidence 45
  });
  assert.equal(noisy.state, ADAPTIVE_STATES.CALM_FLOW);
  assert.equal(noisy.metrics.pulseReliable, false);
  assert.equal(noisy.metrics.breathingReliable, false);
});

test('Engine 5: moderate autonomic drift transitions to ELEVATED_LOAD and dims chatter', () => {
  const engine = new AdaptiveEngine({ baselineWindowSize: 4, rollingWindowSize: 3 });
  for (let i = 0; i < 4; i += 1) {
    engine.ingest({
      timestampMs: i * 1000,
      pulseBpm: 68,
      pulseConfidence: 90,
      breathingBpm: 13,
      breathingConfidence: 85,
    });
  }
  let snap;
  for (let i = 4; i < 8; i += 1) {
    snap = engine.ingest({
      timestampMs: i * 1000,
      pulseBpm: 84,
      pulseConfidence: 88,
      breathingBpm: 17.5,
      breathingConfidence: 84,
    });
  }
  assert.equal(snap.state, ADAPTIVE_STATES.ELEVATED_LOAD);
  assert.equal(snap.theme.motion.notificationChatterDimmed, true);
  assert.equal(snap.theme.pacerOpen, false);
});

test('Engine 6: high pulse + rapid breathing activates SENSORY_OVERLOAD_GUARD (WCAG AAA +15% + reducedMotion)', () => {
  const engine = new AdaptiveEngine({ baselineWindowSize: 4, rollingWindowSize: 3 });
  for (let i = 0; i < 4; i += 1) {
    engine.ingest({
      timestampMs: i * 1000,
      pulseBpm: 68,
      pulseConfidence: 90,
      breathingBpm: 13,
      breathingConfidence: 85,
    });
  }
  let snap;
  for (let i = 4; i < 8; i += 1) {
    snap = engine.ingest({
      timestampMs: i * 1000,
      pulseBpm: 102,
      pulseConfidence: 90,
      breathingBpm: 23.0,
      breathingConfidence: 86,
      hrvBaevsky: 245,
    });
  }
  assert.equal(snap.state, ADAPTIVE_STATES.SENSORY_OVERLOAD_GUARD);
  assert.equal(snap.theme.id, 'sensory-overload-guard-sepia');
  assert.equal(snap.theme.typography.fontScale, 1.15);
  assert.equal(snap.theme.typography.lineHeight, 1.75);
  assert.equal(snap.theme.motion.reducedMotion, true);
  assert.equal(snap.theme.pacerOpen, true);
  assert.ok(snap.theme.contrastMetrics.textOnSurface >= 7.0);
});

test('Engine 7: darkSensoryGuard preference switches guard to low-glare dark AAA palette', () => {
  const engine = new AdaptiveEngine({ baselineWindowSize: 2, rollingWindowSize: 2 });
  engine.ingest({ timestampMs: 0, pulseBpm: 66, pulseConfidence: 90, breathingBpm: 12.5, breathingConfidence: 88 });
  engine.ingest({ timestampMs: 1000, pulseBpm: 67, pulseConfidence: 90, breathingBpm: 12.6, breathingConfidence: 88 });
  engine.ingest({ timestampMs: 2000, pulseBpm: 104, pulseConfidence: 90, breathingBpm: 24, breathingConfidence: 88 });
  const guard = engine.ingest({ timestampMs: 3000, pulseBpm: 105, pulseConfidence: 90, breathingBpm: 24, breathingConfidence: 88 });
  assert.equal(guard.state, ADAPTIVE_STATES.SENSORY_OVERLOAD_GUARD);

  const darkSnap = engine.setPreferences({ darkSensoryGuard: true });
  assert.equal(darkSnap.theme.id, 'sensory-overload-guard-dark');
  assert.equal(darkSnap.theme.palette.bg, '#121413');
  assert.equal(darkSnap.theme.contrastMetrics.meetsWcagAAA, true);
});

test('Engine 8: sustained overload exceeding 5 minutes triggers BREAK_INTERVENTION', () => {
  const engine = new AdaptiveEngine({
    baselineWindowSize: 2,
    rollingWindowSize: 2,
    breakThresholdMs: 300_000,
  });
  engine.ingest({ timestampMs: 0, pulseBpm: 68, pulseConfidence: 90, breathingBpm: 13, breathingConfidence: 86 });
  engine.ingest({ timestampMs: 1_000, pulseBpm: 68, pulseConfidence: 90, breathingBpm: 13, breathingConfidence: 86 });
  engine.ingest({ timestampMs: 2_000, pulseBpm: 103, pulseConfidence: 90, breathingBpm: 23.5, breathingConfidence: 86 });
  const atStart = engine.ingest({ timestampMs: 3_000, pulseBpm: 104, pulseConfidence: 90, breathingBpm: 24.0, breathingConfidence: 86 });
  assert.equal(atStart.state, ADAPTIVE_STATES.SENSORY_OVERLOAD_GUARD);

  // 310 seconds later — sustained overload crosses 300s break threshold
  const atBreak = engine.ingest({ timestampMs: 313_000, pulseBpm: 105, pulseConfidence: 90, breathingBpm: 24.2, breathingConfidence: 86 });
  assert.equal(atBreak.state, ADAPTIVE_STATES.BREAK_INTERVENTION);
  assert.equal(atBreak.theme.breakBanner, true);
  assert.equal(atBreak.theme.motion.reducedMotion, true);
  assert.ok(atBreak.sustainedOverloadSeconds >= 300);
});

test('Engine 9: paced-breathing recovery returns state back to CALM_FLOW and clears overload timer', () => {
  const engine = new AdaptiveEngine({ baselineWindowSize: 2, rollingWindowSize: 2, breakThresholdMs: 60_000 });
  engine.ingest({ timestampMs: 0, pulseBpm: 68, pulseConfidence: 90, breathingBpm: 13, breathingConfidence: 86 });
  engine.ingest({ timestampMs: 1_000, pulseBpm: 68, pulseConfidence: 90, breathingBpm: 13, breathingConfidence: 86 });
  engine.ingest({ timestampMs: 2_000, pulseBpm: 102, pulseConfidence: 90, breathingBpm: 23, breathingConfidence: 86 });
  engine.ingest({ timestampMs: 3_000, pulseBpm: 103, pulseConfidence: 90, breathingBpm: 23.5, breathingConfidence: 86 });
  assert.equal(engine.getSnapshot().state, ADAPTIVE_STATES.SENSORY_OVERLOAD_GUARD);

  engine.ingest({ timestampMs: 70_000, pulseBpm: 103, pulseConfidence: 90, breathingBpm: 23.5, breathingConfidence: 86 });
  assert.equal(engine.getSnapshot().state, ADAPTIVE_STATES.BREAK_INTERVENTION);

  engine.ingest({ timestampMs: 75_000, pulseBpm: 70, pulseConfidence: 90, breathingBpm: 12.5, breathingConfidence: 88 });
  const recovered = engine.ingest({ timestampMs: 76_000, pulseBpm: 69, pulseConfidence: 90, breathingBpm: 12.0, breathingConfidence: 88 });
  assert.equal(recovered.state, ADAPTIVE_STATES.CALM_FLOW);
  assert.equal(recovered.sustainedOverloadSeconds, 0);
});

test('Engine 10: computeGuidedPacer tunes rhythm smoothly to measured breathing BPM across all patterns', () => {
  const fastRelax = computeGuidedPacer(24, 'RELAX_4_7_8');
  assert.equal(fastRelax.patternId, 'RELAX_4_7_8');
  assert.ok(fastRelax.targetBreathingBpm < 24 && fastRelax.targetBreathingBpm >= 5.0);
  assert.ok(fastRelax.phasesSec.exhale > fastRelax.phasesSec.inhale);

  const box = computeGuidedPacer(16, 'BOX_4_4_4_4');
  assert.equal(box.phasesSec.inhale, box.phasesSec.exhale);
  assert.equal(box.phasesSec.holdIn, box.phasesSec.holdOut);

  const resonance = computeGuidedPacer(14, 'RESONANCE_5_5');
  assert.equal(resonance.phasesSec.holdIn, 0);
  assert.equal(resonance.phasesSec.holdOut, 0);
  assert.ok(PACER_PATTERNS.RESONANCE_5_5.id === resonance.patternId);
});

/* ============================================================================
 * 4. SmartSpectra Bridge Lifecycle & Integration (7 tests)
 * ========================================================================== */

function createFakeSdkHarness() {
  const calls = [];
  const listeners = new Map();
  const fakeSdk = {
    on(ev, cb) {
      listeners.set(ev, cb);
      return this;
    },
    useCamera(selection, opts) {
      calls.push({ method: 'useCamera', selection, opts });
      return this;
    },
    useFile(videoPath, opts) {
      calls.push({ method: 'useFile', videoPath, opts });
      return this;
    },
    start() {
      calls.push({ method: 'start' });
    },
    async stopAsync() {
      calls.push({ method: 'stopAsync' });
    },
    async destroy() {
      calls.push({ method: 'destroy' });
    },
    async checkDeviceReadiness() {
      calls.push({ method: 'checkDeviceReadiness' });
      return { verdict: 'ready', reason: 'Simulated device ready.' };
    },
    emitFake(ev, ...args) {
      const cb = listeners.get(ev);
      if (cb) cb(...args);
    },
  };
  return { fakeSdk, calls, listeners };
}

test('Bridge 1: start() throws ConsentRequiredError in both demo and live modes before consent', async () => {
  const bridge = new SmartSpectraBridge({
    consentLedger: new ConsentLedger(),
    adaptiveEngine: new AdaptiveEngine(),
    apiKey: 'dummy-key',
  });
  await assert.rejects(() => bridge.start({ mode: 'demo' }), ConsentRequiredError);
  await assert.rejects(() => bridge.start({ mode: 'live' }), ConsentRequiredError);
});

test('Bridge 2: live mode without SMARTSPECTRA_API_KEY throws actionable MISSING_API_KEY error', async () => {
  const ledger = new ConsentLedger();
  ledger.grant({ acceptAll: true });
  const bridge = new SmartSpectraBridge({
    consentLedger: ledger,
    adaptiveEngine: new AdaptiveEngine(),
    apiKey: '',
  });
  await assert.rejects(() => bridge.start({ mode: 'live' }), (err) => err.code === 'MISSING_API_KEY');
});

test('Bridge 3: useFile validates empty or missing video paths before invoking SDK', async () => {
  const ledger = new ConsentLedger();
  ledger.grant({ acceptAll: true });
  const bridge = new SmartSpectraBridge({
    consentLedger: ledger,
    adaptiveEngine: new AdaptiveEngine(),
    apiKey: 'test-key-only',
  });
  await assert.rejects(() => bridge.start({ mode: 'file', videoPath: '' }), (err) => err.code === 'INVALID_VIDEO_PATH');
  await assert.rejects(
    () => bridge.start({ mode: 'file', videoPath: path.join(os.tmpdir(), 'definitely_missing_video_12345.mp4') }),
    (err) => err.code === 'VIDEO_FILE_NOT_FOUND',
  );
});

test('Bridge 4: live camera session passes enableTelemetry: false by default and decodes real protobuf packets', async () => {
  const ledger = new ConsentLedger();
  ledger.grant({ acceptAll: true }); // sdkTelemetryOptIn defaults to false
  const engine = new AdaptiveEngine({ baselineWindowSize: 2, rollingWindowSize: 2 });
  const { fakeSdk, calls } = createFakeSdkHarness();
  let capturedOpts = null;

  const bridge = new SmartSpectraBridge({
    consentLedger: ledger,
    adaptiveEngine: engine,
    apiKey: 'test-key-only',
    sdkFactory: (opts) => {
      capturedOpts = opts;
      return fakeSdk;
    },
  });

  await bridge.start({ mode: 'live' });
  assert.equal(capturedOpts.enableTelemetry, false);
  assert.deepEqual(capturedOpts.requestedMetrics, CALMPULSE_REQUESTED_METRICS);
  assert.equal(calls[0].method, 'useCamera');
  assert.equal(calls[0].selection.kind, 'default');
  assert.equal(calls[1].method, 'start');

  // Emit validation status + real binary protobuf Metrics buffer
  fakeSdk.emitFake('validationStatus', ValidationCode.kTooDark, 1000, 'dark');
  assert.equal(bridge.getStatus().lastValidation.codeName, 'kTooDark');

  const protoBuf = encodeSyntheticMetricsPacket({
    timestampUs: 1_765_700_000_000_000,
    pulseBpm: 71.2,
    pulseConfidence: 92,
    breathingBpm: 13.5,
    breathingConfidence: 87,
    pulseTraceValue: 0.55,
    breathingTraceValue: 0.25,
  });
  fakeSdk.emitFake('metrics', protoBuf, 1_765_700_000_000_000);

  assert.equal(bridge.getStatus().packetsDecoded, 1);
  assert.equal(ledger.getBufferSize(), 1);
  assert.ok(Math.abs(engine.getSnapshot().metrics.pulseBpm - 71.2) < 0.05);

  await bridge.stop();
  assert.ok(calls.some((c) => c.method === 'stopAsync'));
  assert.ok(calls.some((c) => c.method === 'destroy'));
});

test('Bridge 5: headless useFile mode resolves video path and starts SmartSpectra file playback', async () => {
  const tmpFile = path.join(os.tmpdir(), `calmpulse_test_${Date.now()}.mp4`);
  fs.writeFileSync(tmpFile, Buffer.from('fake-mp4-header'));
  try {
    const ledger = new ConsentLedger();
    ledger.grant({ acceptAll: true });
    const { fakeSdk, calls } = createFakeSdkHarness();
    const bridge = new SmartSpectraBridge({
      consentLedger: ledger,
      adaptiveEngine: new AdaptiveEngine(),
      apiKey: 'test-key-only',
      sdkFactory: () => fakeSdk,
    });

    await bridge.start({ mode: 'file', videoPath: tmpFile });
    assert.equal(calls[0].method, 'useFile');
    assert.equal(calls[0].videoPath, path.resolve(tmpFile));
    assert.equal(bridge.getStatus().mode, 'file');
    await bridge.stop();
  } finally {
    fs.rmSync(tmpFile, { force: true });
  }
});

test('Bridge 6: demo protobuf replay traverses CALM_FLOW -> ELEVATED_LOAD -> SENSORY_OVERLOAD_GUARD -> BREAK_INTERVENTION', async () => {
  const ledger = new ConsentLedger();
  ledger.grant({ acceptAll: true });
  const engine = new AdaptiveEngine({ baselineWindowSize: 4, rollingWindowSize: 3, breakThresholdMs: 120_000 });
  const bridge = new SmartSpectraBridge({
    consentLedger: ledger,
    adaptiveEngine: engine,
    apiKey: '',
  });

  await bridge.start({ mode: 'demo', scenario: 'full_journey', autoTick: false });
  const seen = new Set([engine.getSnapshot().state]);

  for (let i = 0; i < 32; i += 1) {
    const res = bridge.emitNextDemoTick();
    seen.add(res.evaluation.state);
  }

  assert.ok(seen.has(ADAPTIVE_STATES.CALM_FLOW), 'Missing CALM_FLOW');
  assert.ok(seen.has(ADAPTIVE_STATES.ELEVATED_LOAD), 'Missing ELEVATED_LOAD');
  assert.ok(seen.has(ADAPTIVE_STATES.SENSORY_OVERLOAD_GUARD), 'Missing SENSORY_OVERLOAD_GUARD');
  assert.ok(seen.has(ADAPTIVE_STATES.BREAK_INTERVENTION), 'Missing BREAK_INTERVENTION');
  assert.equal(bridge.getStatus().packetsDecoded, 33);
  await bridge.stop();
});

test('Bridge 7: revokeConsentAndWipe halts sensing, purges RAM buffer & waveforms, and resets engine', async () => {
  const ledger = new ConsentLedger();
  ledger.grant({ acceptAll: true });
  const engine = new AdaptiveEngine();
  const bridge = new SmartSpectraBridge({ consentLedger: ledger, adaptiveEngine: engine, apiKey: '' });

  await bridge.start({ mode: 'demo', scenario: 'sensory_overload', autoTick: false });
  bridge.emitNextDemoTick();
  bridge.emitNextDemoTick();
  assert.ok(ledger.getBufferSize() >= 3);
  assert.ok(bridge.getStatus().waveforms.pulse.length >= 3);

  const receipt = await bridge.revokeConsentAndWipe('emergency_wipe');
  assert.equal(receipt.remainingSamplesInRam, 0);
  assert.equal(ledger.isGranted(), false);
  assert.equal(bridge.getStatus().running, false);
  assert.equal(bridge.getStatus().waveforms.pulse.length, 0);
  assert.equal(engine.getSnapshot().state, ADAPTIVE_STATES.CALM_FLOW);
});

/* ============================================================================
 * 5. Local HTTP + SSE Server End-to-End API (6 tests)
 * ========================================================================== */

test('Server 1: GET /api/health and GET / serve healthy dashboard with strict security headers', async () => {
  const app = createCalmPulseServer({ apiKey: '' });
  const { url } = await app.listen(0, '127.0.0.1');
  try {
    const healthRes = await fetch(`${url}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('x-frame-options'), 'DENY');
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.sdkVersion, '3.5.0');
    assert.equal(health.consentGranted, false);

    const htmlRes = await fetch(`${url}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('CalmPulse'));
    assert.ok(html.includes('Informed Consent'));
  } finally {
    await app.close();
  }
});

test('Server 2: POST /api/session/start before consent returns 403 CONSENT_REQUIRED', async () => {
  const app = createCalmPulseServer({ apiKey: '' });
  const { url } = await app.listen(0, '127.0.0.1');
  try {
    const res = await fetch(`${url}/api/session/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'demo', scenario: 'calm_flow' }),
    });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.code, 'CONSENT_REQUIRED');
  } finally {
    await app.close();
  }
});

test('Server 3: POST /api/consent/grant enforces full scope and unlocks sensing', async () => {
  const app = createCalmPulseServer({ apiKey: '' });
  const { url } = await app.listen(0, '127.0.0.1');
  try {
    const badRes = await fetch(`${url}/api/consent/grant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cameraAccess: true }),
    });
    assert.equal(badRes.status, 403);

    const okRes = await fetch(`${url}/api/consent/grant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cameraAccess: true,
        presageCloudInference: true,
        adaptiveUiChanges: true,
        nonMedicalAcknowledged: true,
      }),
    });
    assert.equal(okRes.status, 200);
    const body = await okRes.json();
    assert.equal(body.consent.granted, true);
    assert.equal(body.consent.sdkTelemetryOptIn, false);
  } finally {
    await app.close();
  }
});

test('Server 4: granted demo session decodes protobuf metrics and exposes WCAG AAA state via /api/state', async () => {
  const app = createCalmPulseServer({ apiKey: '' });
  const { url } = await app.listen(0, '127.0.0.1');
  try {
    await fetch(`${url}/api/consent/grant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acceptAll: true }),
    });

    const startRes = await fetch(`${url}/api/session/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'demo', scenario: 'sensory_overload', intervalMs: 5000 }),
    });
    assert.equal(startRes.status, 200);

    const stateRes = await fetch(`${url}/api/state`);
    const snap = await stateRes.json();
    assert.equal(snap.session.mode, 'demo');
    assert.ok(snap.session.packetsDecoded >= 1);
    assert.equal(snap.evaluation.theme.contrastMetrics.meetsWcagAAA, true);
    assert.ok(snap.consent.retentionPolicy.bufferedSamplesCount >= 1);
  } finally {
    await app.close();
  }
});

test('Server 5: POST /api/preferences and POST /api/demo/scenario update live state', async () => {
  const app = createCalmPulseServer({ apiKey: '' });
  const { url } = await app.listen(0, '127.0.0.1');
  try {
    await fetch(`${url}/api/consent/grant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acceptAll: true }),
    });
    await fetch(`${url}/api/session/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'demo', scenario: 'sensory_overload', intervalMs: 5000 }),
    });

    const prefRes = await fetch(`${url}/api/preferences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ darkSensoryGuard: true, pacerPatternId: 'BOX_4_4_4_4' }),
    });
    const prefBody = await prefRes.json();
    assert.equal(prefBody.evaluation.preferences.darkSensoryGuard, true);
    assert.equal(prefBody.evaluation.pacer.patternId, 'BOX_4_4_4_4');

    const scenRes = await fetch(`${url}/api/demo/scenario`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario: 'calm_flow' }),
    });
    const scenBody = await scenRes.json();
    assert.equal(scenBody.session.scenario, 'calm_flow');
  } finally {
    await app.close();
  }
});

test('Server 6: POST /api/consent/revoke wipes RAM and GET /api/events streams SSE', async () => {
  const app = createCalmPulseServer({ apiKey: '' });
  const { url } = await app.listen(0, '127.0.0.1');
  try {
    // Verify SSE initial state frame
    const controller = new AbortController();
    const sseRes = await fetch(`${url}/api/events`, { signal: controller.signal });
    assert.equal(sseRes.status, 200);
    assert.ok(sseRes.headers.get('content-type').includes('text/event-stream'));
    const reader = sseRes.body.getReader();
    const { value } = await reader.read();
    const chunk = new TextDecoder().decode(value);
    assert.ok(chunk.includes('event: state'));
    controller.abort();

    // Grant, record, then revoke & wipe
    await fetch(`${url}/api/consent/grant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acceptAll: true }),
    });
    await fetch(`${url}/api/session/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'demo', scenario: 'calm_flow', intervalMs: 5000 }),
    });

    const wipeRes = await fetch(`${url}/api/consent/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'test_end_to_end_wipe' }),
    });
    assert.equal(wipeRes.status, 200);
    const wipeBody = await wipeRes.json();
    assert.equal(wipeBody.receipt.remainingSamplesInRam, 0);
    assert.equal(wipeBody.snapshot.consent.granted, false);
    assert.equal(wipeBody.snapshot.session.running, false);
  } finally {
    await app.close();
  }
});

/* ============================================================================
 * 6. Multi-Modal Signals, Accessibility Preferences & Hosted Demo Build (6 tests)
 * ========================================================================== */

test('Extended 1: real protobuf round-trip preserves blinking, talking, and phasic EDA signals', () => {
  const tsUs = 1_765_900_000_000_000;
  const buf = encodeSyntheticMetricsPacket({
    timestampUs: tsUs,
    pulseBpm: 98.4,
    pulseConfidence: 91,
    breathingBpm: 21.8,
    breathingConfidence: 87,
    hrvRmssdMs: 24.5,
    hrvBaevsky: 230,
    pulseTraceValue: 0.64,
    breathingTraceValue: -0.41,
    blinkingDetected: true,
    talkingDetected: true,
    edaPhasic: 1.38,
  });

  const sample = extractSampleFromMetricsBuffer(buf, tsUs, 'multimodal-proto');
  assert.equal(sample.blinkingDetected, true);
  assert.equal(sample.talkingDetected, true);
  assert.ok(Math.abs(sample.edaPhasic - 1.38) < 0.02);
  assert.ok(sample.protobufByteLength > 20);
});

test('Extended 2: Meeting-Aware Talking Guard holds abrupt UI escalation while actively speaking', () => {
  const engine = new AdaptiveEngine({ baselineWindowSize: 2, rollingWindowSize: 2 });
  engine.ingest({ timestampMs: 0, pulseBpm: 68, pulseConfidence: 90, breathingBpm: 13.0, breathingConfidence: 86 });
  engine.ingest({ timestampMs: 1000, pulseBpm: 68, pulseConfidence: 90, breathingBpm: 13.0, breathingConfidence: 86 });

  const whileSpeaking = engine.ingest({
    timestampMs: 2000,
    pulseBpm: 83,
    pulseConfidence: 90,
    breathingBpm: 17.6,
    breathingConfidence: 86,
    talkingDetected: true,
  });
  assert.equal(whileSpeaking.state, ADAPTIVE_STATES.CALM_FLOW);
  assert.equal(whileSpeaking.talkingGuardActive, true);
  assert.equal(whileSpeaking.metrics.talkingDetected, true);

  const afterSpeaking = engine.ingest({
    timestampMs: 3000,
    pulseBpm: 83,
    pulseConfidence: 90,
    breathingBpm: 17.6,
    breathingConfidence: 86,
    talkingDetected: false,
  });
  assert.equal(afterSpeaking.state, ADAPTIVE_STATES.ELEVATED_LOAD);
  assert.equal(afterSpeaking.talkingGuardActive, false);
});

test('Extended 3: highLegibilityFont preference enables dyslexia-safe spacing and propagates over HTTP API', async () => {
  const app = createCalmPulseServer({ apiKey: '' });
  const { url } = await app.listen(0, '127.0.0.1');
  try {
    const res = await fetch(`${url}/api/preferences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ highLegibilityFont: true }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.evaluation.preferences.highLegibilityFont, true);
    assert.equal(body.evaluation.theme.typography.dyslexiaSafe, true);
    assert.ok(body.evaluation.theme.typography.letterSpacingEm >= 0.04);
    assert.ok(body.evaluation.theme.typography.wordSpacingEm >= 0.15);
  } finally {
    await app.close();
  }
});

test('Extended 4: getAllWcagContrastAudits certifies all 5 CalmPulse palettes >= 7.0:1 AAA', () => {
  const audits = getAllWcagContrastAudits();
  assert.equal(audits.length, 5);
  for (const row of audits) {
    assert.equal(row.meetsWcagAAA, true, `Palette ${row.id} failed WCAG AAA`);
    assert.ok(row.textOnSurface >= 7.0);
    assert.ok(row.mutedOnSurface >= 7.0);
    assert.ok(row.accentButton >= 7.0);
  }
});

test('Extended 5: SmartSpectraBridge exposes decoded packet preview and wipes it on revoke', async () => {
  const ledger = new ConsentLedger();
  ledger.grant({ acceptAll: true });
  const bridge = new SmartSpectraBridge({
    consentLedger: ledger,
    adaptiveEngine: new AdaptiveEngine(),
    apiKey: '',
  });
  await bridge.start({ mode: 'demo', scenario: 'sensory_overload', autoTick: false });
  const preview = bridge.getStatus().lastPacketPreview;
  assert.ok(preview && preview.schema === 'presage.smartspectra.Metrics');
  assert.equal(preview.sdkVersion, '3.5.0');
  assert.ok(preview.byteLength > 20);
  assert.equal(typeof preview.eda.phasicTrace.value, 'number');

  await bridge.revokeConsentAndWipe('test_wipe_preview');
  assert.equal(bridge.getStatus().lastPacketPreview, null);
});

test('Extended 6: hosted GitHub Pages bundle exists with verified protobuf sessions and zero root-absolute assets', () => {
  const docsIndex = path.resolve(process.cwd(), 'docs', 'index.html');
  const docsBundle = path.resolve(process.cwd(), 'docs', 'data', 'smartspectra-sessions.json');
  const nojekyll = path.resolve(process.cwd(), 'docs', '.nojekyll');

  assert.ok(fs.existsSync(docsIndex), 'docs/index.html missing — run npm run build:pages');
  assert.ok(fs.existsSync(docsBundle), 'docs/data/smartspectra-sessions.json missing');
  assert.ok(fs.existsSync(nojekyll), 'docs/.nojekyll missing');

  const html = fs.readFileSync(docsIndex, 'utf8');
  assert.ok(html.includes('data-runtime="hosted"'), 'docs/index.html must stamp hosted runtime');
  assert.ok(!html.includes('href="/styles.css"'), 'docs/index.html must use relative ./styles.css');
  assert.ok(!html.includes('src="/app.js"'), 'docs/index.html must use relative ./app.js');

  const bundle = JSON.parse(fs.readFileSync(docsBundle, 'utf8'));
  assert.equal(bundle.sdk.version, '3.5.0');
  assert.equal(Object.keys(bundle.scenarios).length, 5);
  assert.ok(bundle.scenarios.full_journey.frames.length >= 30);
  assert.ok(bundle.scenarios.full_journey.frames[0].protobufBase64.length > 20);
  assert.equal(bundle.wcagAudit.length, 5);
});

/* ============================================================================
 * 7. Adversarial Edge-Case, Security, SDK Resilience & Parity Tests (14 tests)
 * ========================================================================== */

test('Hardening 1: every numeric ValidationCode in @smartspectra/node-sdk@3.5.0 has plain-language guidance', () => {
  const numericCodes = Object.entries(ValidationCode).filter(([, v]) => typeof v === 'number');
  assert.ok(numericCodes.length >= 16);
  for (const [name, code] of numericCodes) {
    assert.ok(VALIDATION_GUIDANCE[code], `Missing VALIDATION_GUIDANCE mapping for ${name} (${code})`);
    assert.equal(VALIDATION_GUIDANCE[code].codeName, name);
    assert.ok(VALIDATION_GUIDANCE[code].message.length > 10);
  }
});

test('Hardening 2: AdaptiveEngine rejects zero, negative, NaN, and out-of-range physiological readings', () => {
  const engine = new AdaptiveEngine({ baselineWindowSize: 4, rollingWindowSize: 3 });
  const bad1 = engine.ingest({
    timestampMs: 1000,
    pulseBpm: 0,
    pulseConfidence: 95,
    breathingBpm: -4,
    breathingConfidence: 95,
    hrvRmssdMs: -12,
    hrvBaevsky: -50,
    edaPhasic: -1,
  });
  assert.equal(bad1.metrics.pulseBpm, null);
  assert.equal(bad1.metrics.breathingBpm, null);
  assert.equal(bad1.metrics.pulseReliable, false);
  assert.equal(bad1.metrics.breathingReliable, false);
  assert.equal(bad1.metrics.hrvRmssdMs, null);
  assert.equal(bad1.metrics.hrvBaevsky, null);
  assert.equal(bad1.metrics.edaPhasic, null);
  assert.equal(bad1.state, ADAPTIVE_STATES.CALM_FLOW);

  const bad2 = engine.ingest({
    timestampMs: 2000,
    pulseBpm: Number.NaN,
    pulseConfidence: 150,
    breathingBpm: 999,
    breathingConfidence: -20,
  });
  assert.equal(bad2.metrics.pulseConfidence, 100);
  assert.equal(bad2.metrics.breathingConfidence, 0);
  assert.equal(bad2.metrics.breathingBpm, null);

  // Subsequent valid calm readings calibrate cleanly without zero-poisoning
  for (let i = 0; i < 4; i += 1) {
    engine.ingest({
      timestampMs: 3000 + i * 1000,
      pulseBpm: 68,
      pulseConfidence: 90,
      breathingBpm: 13,
      breathingConfidence: 88,
    });
  }
  const snap = engine.getSnapshot();
  assert.equal(snap.baseline.calibrated, true);
  assert.equal(snap.baseline.pulseMeanBpm, 68);
  assert.equal(snap.state, ADAPTIVE_STATES.CALM_FLOW);
});

test('Hardening 3: BREAK_INTERVENTION reason never emits "undefined" and handles backward clock jumps', () => {
  const engine = new AdaptiveEngine({ baselineWindowSize: 2, rollingWindowSize: 2, breakThresholdMs: 30_000 });
  engine.ingest({ timestampMs: 100_000, pulseBpm: 68, pulseConfidence: 90, breathingBpm: 13, breathingConfidence: 88 });
  engine.ingest({ timestampMs: 101_000, pulseBpm: 68, pulseConfidence: 90, breathingBpm: 13, breathingConfidence: 88 });
  // Trigger high strain using pulse + Baevsky HRV with missing breathing
  engine.ingest({ timestampMs: 102_000, pulseBpm: 135, pulseConfidence: 92, breathingBpm: null, breathingConfidence: 0, hrvBaevsky: 320 });
  const guard = engine.ingest({ timestampMs: 103_000, pulseBpm: 136, pulseConfidence: 92, breathingBpm: null, breathingConfidence: 0, hrvBaevsky: 320 });
  assert.equal(guard.state, ADAPTIVE_STATES.SENSORY_OVERLOAD_GUARD);

  // Backward timestamp jump resets overload start instead of stalling forever
  const rewound = engine.ingest({ timestampMs: 50_000, pulseBpm: 136, pulseConfidence: 92, breathingBpm: null, breathingConfidence: 0, hrvBaevsky: 320 });
  assert.equal(rewound.sustainedOverloadSeconds, 0);

  // 35s later after rewind crosses break threshold cleanly without "undefined"
  const atBreak = engine.ingest({ timestampMs: 85_000, pulseBpm: 136, pulseConfidence: 92, breathingBpm: null, breathingConfidence: 0, hrvBaevsky: 320 });
  assert.equal(atBreak.state, ADAPTIVE_STATES.BREAK_INTERVENTION);
  assert.ok(!atBreak.reason.includes('undefined'), `Reason contained undefined: ${atBreak.reason}`);
});

test('Hardening 4: ConsentLedger handles backward replay timeline reset and null inputs cleanly', () => {
  let clockMs = 1_765_900_000_000;
  const ledger = new ConsentLedger({ retentionSeconds: 180, nowFn: () => clockMs });
  assert.throws(() => ledger.grant(null), ConsentRequiredError);
  ledger.grant({ acceptAll: true });

  // Simulate break_intervention fast-forwarded timeline (+750s ahead of base)
  ledger.recordSample({ timestampMs: clockMs + 750_000, pulseBpm: 105 });
  assert.equal(ledger.getBufferSize(), 1);

  // Switch back to calm_flow starting at base timestamp (750s earlier)
  clockMs += 1000;
  ledger.recordSample({ timestampMs: clockMs, pulseBpm: 68 });
  assert.equal(ledger.getBufferSize(), 1);
  assert.equal(ledger.getBufferedSamples()[0].pulseBpm, 68);

  // Null sample is safely sanitized without throwing TypeError
  clockMs += 1000;
  const nullSample = ledger.recordSample(null);
  assert.equal(nullSample.pulseBpm, null);
  assert.equal(ledger.getBufferSize(), 2);
});

test('Hardening 5: SmartSpectraBridge destroys native SDK handle if useCamera or start throws', async () => {
  const ledger = new ConsentLedger();
  ledger.grant({ acceptAll: true });
  let destroyed = false;
  const failingSdk = {
    on() { return this; },
    useCamera() { throw new Error('Simulated camera busy'); },
    start() {},
    async stopAsync() {},
    async destroy() { destroyed = true; },
  };
  const bridge = new SmartSpectraBridge({
    consentLedger: ledger,
    adaptiveEngine: new AdaptiveEngine(),
    apiKey: 'test-key',
    sdkFactory: () => failingSdk,
  });

  await assert.rejects(() => bridge.start({ mode: 'live' }), /Simulated camera busy/);
  assert.equal(destroyed, true);
  assert.equal(bridge.getStatus().running, false);
  assert.equal(bridge.getStatus().mode, 'idle');
});

test('Hardening 6: corrupt or empty protobuf metrics buffer emits sdkError instead of crashing', async () => {
  const ledger = new ConsentLedger();
  ledger.grant({ acceptAll: true });
  const { fakeSdk } = createFakeSdkHarness();
  const bridge = new SmartSpectraBridge({
    consentLedger: ledger,
    adaptiveEngine: new AdaptiveEngine(),
    apiKey: 'test-key',
    sdkFactory: () => fakeSdk,
  });

  assert.throws(
    () => extractSampleFromMetricsBuffer(null),
    (err) => err.code === 'INVALID_METRICS_BUFFER',
  );
  assert.throws(
    () => extractSampleFromMetricsBuffer(Buffer.alloc(0)),
    (err) => err.code === 'INVALID_METRICS_BUFFER',
  );

  const errors = [];
  bridge.on('sdkError', (e) => errors.push(e));
  await bridge.start({ mode: 'live' });
  fakeSdk.emitFake('metrics', Buffer.alloc(0), 1000);
  fakeSdk.emitFake('metrics', Buffer.from([0xff, 0xff, 0xff, 0xff]), 2000);

  assert.equal(errors.length, 2);
  assert.equal(bridge.getStatus().packetsDecoded, 0);
  await bridge.stop();
});

test('Hardening 7: setDemoScenario enforces consent gate, seeds calm baseline for presets, and handles concurrent starts', async () => {
  const ledger = new ConsentLedger();
  const engine = new AdaptiveEngine({ baselineWindowSize: 4, rollingWindowSize: 3 });
  const bridge = new SmartSpectraBridge({ consentLedger: ledger, adaptiveEngine: engine, apiKey: '' });

  assert.throws(() => bridge.setDemoScenario('sensory_overload'), ConsentRequiredError);

  ledger.grant({ acceptAll: true });
  // Concurrent starts should cleanly serialize without leaking timers
  await Promise.all([
    bridge.start({ mode: 'demo', scenario: 'calm_flow', intervalMs: 5000, autoTick: false }),
    bridge.start({ mode: 'demo', scenario: 'sensory_overload', intervalMs: 5000, autoTick: false }),
  ]);
  // Emit 2 more ticks so the 3-sample rolling window crosses from seeded calm baseline to overload
  bridge.emitNextDemoTick();
  bridge.emitNextDemoTick();

  const snap = engine.getSnapshot();
  assert.equal(snap.baseline.calibrated, true);
  assert.equal(snap.state, ADAPTIVE_STATES.SENSORY_OVERLOAD_GUARD);
  assert.ok(snap.baseline.pulseZScore > 2.0, `Expected pulseZScore > 2.0, got ${snap.baseline.pulseZScore}`);
  await bridge.stop();
});

test('Hardening 8: checkDeviceReadiness while live camera is active avoids colliding camera handle', async () => {
  const ledger = new ConsentLedger();
  ledger.grant({ acceptAll: true });
  let sdkCreateCount = 0;
  const { fakeSdk } = createFakeSdkHarness();
  const bridge = new SmartSpectraBridge({
    consentLedger: ledger,
    adaptiveEngine: new AdaptiveEngine(),
    apiKey: 'test-key',
    sdkFactory: () => {
      sdkCreateCount += 1;
      return fakeSdk;
    },
  });

  await bridge.start({ mode: 'live' });
  const readiness = await bridge.checkDeviceReadiness();
  assert.equal(readiness.verdict, 'active_session');
  assert.equal(readiness.activeSession, true);
  assert.equal(readiness.liveChecked, false);
  assert.equal(sdkCreateCount, 1);
  await bridge.stop();
});

test('Hardening 9: HTTP server blocks encoded path traversal, directory reads, and malformed URIs', async () => {
  const app = createCalmPulseServer({ apiKey: '' });
  const { host, port, url } = await app.listen(0, '127.0.0.1');
  const rawGet = (rawPath) => new Promise((resolve, reject) => {
    const req = http.request({ host, port, path: rawPath, method: 'GET' }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end();
  });
  try {
    // Encoded slash (%2f) bypasses WHATWG URL dot-segment normalization and must be blocked with 403
    const travEncodedSlash = await rawGet('/%2e%2e%2fpackage.json');
    assert.equal(travEncodedSlash, 403);

    const travNested = await rawGet('/data/%2e%2e%2f%2e%2e%2fpackage.json');
    assert.equal(travNested, 403);

    const travNormalized = await rawGet('/%2e%2e/package.json');
    assert.ok(travNormalized === 403 || travNormalized === 404);

    const malformed = await rawGet('/%E0%A4%A');
    assert.equal(malformed, 400);

    const dirReq = await fetch(`${url}/data`);
    assert.equal(dirReq.status, 404);

    const headReq = await fetch(`${url}/`, { method: 'HEAD' });
    assert.equal(headReq.status, 200);
    assert.equal(headReq.headers.get('x-frame-options'), 'DENY');
  } finally {
    await app.close();
  }
});

test('Hardening 10: HTTP API rejects null/array/malformed/oversized JSON bodies and unconsented scenario switch', async () => {
  const app = createCalmPulseServer({ apiKey: '' });
  const { url } = await app.listen(0, '127.0.0.1');
  try {
    const nullBody = await fetch(`${url}/api/consent/grant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'null',
    });
    assert.equal(nullBody.status, 400);

    const arrBody = await fetch(`${url}/api/preferences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '[]',
    });
    assert.equal(arrBody.status, 400);

    const badJson = await fetch(`${url}/api/preferences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid',
    });
    assert.equal(badJson.status, 400);

    const oversized = await fetch(`${url}/api/preferences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pad: 'x'.repeat(70 * 1024) }),
    });
    assert.equal(oversized.status, 413);

    const unconsentedScenario = await fetch(`${url}/api/demo/scenario`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario: 'sensory_overload' }),
    });
    assert.equal(unconsentedScenario.status, 403);
  } finally {
    await app.close();
  }
});

test('Hardening 11: HostedSandboxClient enforces consent gate, preserves RAM samples on scenario rewind, and wipes cleanly', async () => {
  const { HostedSandboxClient } = await import('../public/sandbox-client.mjs');
  const bundlePath = path.resolve(process.cwd(), 'docs', 'data', 'smartspectra-sessions.json');
  const bundleData = JSON.parse(fs.readFileSync(bundlePath, 'utf8'));

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => bundleData });
  const sandbox = new HostedSandboxClient(() => {});
  try {
    await sandbox.init();
    assert.throws(() => sandbox.startSession({ scenario: 'full_journey' }), (e) => e.status === 403);

    sandbox.grantConsent({ acceptAll: true });
    sandbox.startSession({ scenario: 'break_intervention', intervalMs: 60_000 });
    for (let i = 0; i < 6; i += 1) sandbox._stepFrame();
    assert.ok(sandbox.getSnapshot().consent.retentionPolicy.bufferedSamplesCount >= 1);

    // Switch back from fast-forwarded break_intervention to calm_flow — must NOT evict new samples!
    sandbox.setScenario('calm_flow');
    const afterRewind = sandbox.getSnapshot();
    assert.ok(
      afterRewind.consent.retentionPolicy.bufferedSamplesCount >= 1,
      'Expected bufferedSamplesCount >= 1 after switching from break_intervention to calm_flow',
    );

    const wiped = sandbox.revokeConsent('test_sandbox_wipe');
    assert.equal(wiped.receipt.remainingSamplesInRam, 0);
    assert.equal(wiped.snapshot.consent.granted, false);
    assert.equal(wiped.snapshot.session.packetsDecoded, 0);
  } finally {
    sandbox.stopSession(false);
    globalThis.fetch = originalFetch;
  }
});

test('Hardening 12: WCAG 2.1 contrast audit covers all 5 palettes using spec 0.04045 sRGB threshold', () => {
  // #0A0A0A sits inside the 0.03928..0.04045 range; verify exact WCAG 2.1 luminance calculation
  assert.equal(computeContrastRatio('#FFFFFF', '#000000'), 21);
  const audits = getAllWcagContrastAudits();
  assert.equal(audits.length, 5);
  const minMeasured = Math.min(
    ...audits.flatMap((a) => [a.textOnSurface, a.textOnBg, a.mutedOnSurface, a.accentButton]),
  );
  assert.ok(minMeasured >= 7.0, `Minimum contrast ${minMeasured} fell below 7.0:1 AAA`);
});

test('Hardening 13: public/ and docs/ bundles stay strictly byte-synced with single-source AdaptiveEngine', () => {
  const root = process.cwd();
  const srcEngine = fs.readFileSync(path.join(root, 'src', 'adaptive-engine.mjs'), 'utf8');
  const pubEngine = fs.readFileSync(path.join(root, 'public', 'adaptive-engine.mjs'), 'utf8');
  const docsEngine = fs.readFileSync(path.join(root, 'docs', 'adaptive-engine.mjs'), 'utf8');
  assert.equal(pubEngine, srcEngine);
  assert.equal(docsEngine, srcEngine);

  for (const rel of ['app.js', 'styles.css', 'sandbox-client.mjs', path.join('data', 'smartspectra-sessions.json')]) {
    const pubContent = fs.readFileSync(path.join(root, 'public', rel), 'utf8');
    const docsContent = fs.readFileSync(path.join(root, 'docs', rel), 'utf8');
    assert.equal(docsContent, pubContent, `Drift detected between public/${rel} and docs/${rel}`);
  }
});

test('Hardening 14: all 98 hosted protobufBase64 frames decode cleanly through real @smartspectra/node-sdk decodeMetrics()', () => {
  const docsBundle = path.resolve(process.cwd(), 'docs', 'data', 'smartspectra-sessions.json');
  const bundle = JSON.parse(fs.readFileSync(docsBundle, 'utf8'));
  let totalDecoded = 0;
  for (const [scenarioId, scenario] of Object.entries(bundle.scenarios)) {
    for (const frame of scenario.frames) {
      const wireBuf = Buffer.from(frame.protobufBase64, 'base64');
      assert.equal(wireBuf.byteLength, frame.protobufByteLength, `${scenarioId}#${frame.tick} byteLength mismatch`);
      const sample = extractSampleFromMetricsBuffer(wireBuf, frame.sample.timestampMs * 1000, frame.sample.source);
      assert.ok(Math.abs(sample.pulseBpm - frame.sample.pulseBpm) < 0.05);
      assert.ok(Math.abs(sample.breathingBpm - frame.sample.breathingBpm) < 0.05);
      assert.ok(Math.abs(sample.hrvRmssdMs - frame.sample.hrvRmssdMs) < 0.05);
      assert.equal(sample.talkingDetected, frame.sample.talkingDetected);
      assert.equal(sample.blinkingDetected, frame.sample.blinkingDetected);
      totalDecoded += 1;
    }
  }
  assert.equal(totalDecoded, 98);
});

/* ============================================================================
 * 8. Astra 6.3 High Judge-Audit Regression Hardening Tests (10 tests)
 * ========================================================================== */

test('Hardening 15: switching from synthetic demo replay to live camera clears stale engine, waveforms & preview', async () => {
  const ledger = new ConsentLedger();
  ledger.grant({ acceptAll: true });
  const engine = new AdaptiveEngine({ baselineWindowSize: 4, rollingWindowSize: 3, breakThresholdMs: 120_000 });
  const { fakeSdk } = createFakeSdkHarness();
  const bridge = new SmartSpectraBridge({
    consentLedger: ledger,
    adaptiveEngine: engine,
    apiKey: 'test-key-only',
    sdkFactory: () => fakeSdk,
  });

  await bridge.start({ mode: 'demo', scenario: 'break_intervention', autoTick: false });
  assert.equal(engine.getSnapshot().state, ADAPTIVE_STATES.BREAK_INTERVENTION);
  assert.ok(bridge.getStatus().packetsDecoded > 0);
  assert.ok(ledger.getBufferSize() > 0);

  await bridge.start({ mode: 'live' });
  const liveStatus = bridge.getStatus();
  assert.equal(liveStatus.mode, 'live');
  assert.equal(liveStatus.packetsDecoded, 0);
  assert.equal(liveStatus.lastPacketPreview, null);
  assert.equal(liveStatus.waveforms.pulse.length, 0);
  assert.equal(ledger.getBufferSize(), 0);
  assert.equal(engine.getSnapshot().state, ADAPTIVE_STATES.CALM_FLOW);
  assert.equal(engine.getSnapshot().metrics.pulseBpm, null);
  await bridge.stop();
});

test('Hardening 16: SDK kError and file EOF (kIdle) stop reporting running=true and prevent fake readiness', async () => {
  const ledger = new ConsentLedger();
  ledger.grant({ acceptAll: true });
  const { fakeSdk } = createFakeSdkHarness();
  const bridge = new SmartSpectraBridge({
    consentLedger: ledger,
    adaptiveEngine: new AdaptiveEngine(),
    apiKey: 'test-key-only',
    sdkFactory: () => fakeSdk,
  });

  await bridge.start({ mode: 'live' });
  assert.equal(bridge.getStatus().running, true);

  fakeSdk.emitFake('processingStatus', ProcessingStatus.kError);
  assert.equal(bridge.getStatus().running, false);
  assert.equal(bridge.getStatus().mode, 'idle');

  const readinessAfterErr = await bridge.checkDeviceReadiness();
  assert.notEqual(readinessAfterErr.activeSession, true);

  // File EOF (kIdle) also transitions running to false
  const tmpFile = path.join(os.tmpdir(), `calmpulse_eof_${Date.now()}.mp4`);
  fs.writeFileSync(tmpFile, Buffer.from('fake-mp4'));
  try {
    await bridge.start({ mode: 'file', videoPath: tmpFile });
    assert.equal(bridge.getStatus().running, true);
    fakeSdk.emitFake('processingStatus', ProcessingStatus.kIdle);
    assert.equal(bridge.getStatus().running, false);
  } finally {
    await bridge.stop();
    fs.rmSync(tmpFile, { force: true });
  }
});

test('Hardening 17: low-confidence/unstable HRV cannot push strain into SENSORY_OVERLOAD_GUARD', () => {
  const engine = new AdaptiveEngine({ baselineWindowSize: 4, rollingWindowSize: 3 });
  for (let i = 0; i < 4; i += 1) {
    engine.ingest({ timestampMs: i * 1000, pulseBpm: 68, pulseConfidence: 90, breathingBpm: 13, breathingConfidence: 88 });
  }
  const withoutHrv = engine.ingest({
    timestampMs: 5000,
    pulseBpm: 84,
    pulseConfidence: 90,
    breathingBpm: 18,
    breathingConfidence: 88,
  });

  const engine2 = new AdaptiveEngine({ baselineWindowSize: 4, rollingWindowSize: 3 });
  for (let i = 0; i < 4; i += 1) {
    engine2.ingest({ timestampMs: i * 1000, pulseBpm: 68, pulseConfidence: 90, breathingBpm: 13, breathingConfidence: 88 });
  }
  const withUnreliableHrv = engine2.ingest({
    timestampMs: 5000,
    pulseBpm: 84,
    pulseConfidence: 90,
    breathingBpm: 18,
    breathingConfidence: 88,
    hrvBaevsky: 340,
    hrvConfidence: 1,
    hrvStable: false,
  });

  assert.equal(withUnreliableHrv.metrics.hrvReliable, false);
  assert.equal(withUnreliableHrv.strainScore, withoutHrv.strainScore);
  assert.equal(withUnreliableHrv.state, withoutHrv.state);
});

test('Hardening 18: kMultipleFacesFound pauses adaptation and unreliable intervals reset overload duration', async () => {
  const ledger = new ConsentLedger();
  ledger.grant({ acceptAll: true });
  const engine = new AdaptiveEngine({ baselineWindowSize: 2, rollingWindowSize: 2, breakThresholdMs: 30_000 });
  const { fakeSdk } = createFakeSdkHarness();
  const bridge = new SmartSpectraBridge({
    consentLedger: ledger,
    adaptiveEngine: engine,
    apiKey: 'test-key-only',
    sdkFactory: () => fakeSdk,
  });

  await bridge.start({ mode: 'live' });
  fakeSdk.emitFake('validationStatus', ValidationCode.kMultipleFacesFound, 1_000_000, 'multiple faces');
  assert.equal(bridge.getStatus().validationPaused, true);

  const highBuf = encodeSyntheticMetricsPacket({
    timestampUs: 2_000_000,
    pulseBpm: 112,
    pulseConfidence: 95,
    breathingBpm: 25,
    breathingConfidence: 95,
    hrvBaevsky: 300,
  });
  fakeSdk.emitFake('metrics', highBuf, 2_000_000);
  assert.equal(engine.getSnapshot().state, ADAPTIVE_STATES.CALM_FLOW);
  assert.equal(ledger.getBufferSize(), 0);

  // Unreliable frames between two high readings cannot accumulate sustained break duration
  const engineGap = new AdaptiveEngine({ baselineWindowSize: 2, rollingWindowSize: 2, breakThresholdMs: 30_000 });
  engineGap.ingest({ timestampMs: 0, pulseBpm: 68, pulseConfidence: 90, breathingBpm: 13, breathingConfidence: 88 });
  engineGap.ingest({ timestampMs: 1000, pulseBpm: 68, pulseConfidence: 90, breathingBpm: 13, breathingConfidence: 88 });
  engineGap.ingest({ timestampMs: 2000, pulseBpm: 104, pulseConfidence: 90, breathingBpm: 24, breathingConfidence: 88 });
  engineGap.ingest({ timestampMs: 3000, pulseBpm: 104, pulseConfidence: 90, breathingBpm: 24, breathingConfidence: 88 });
  assert.equal(engineGap.getSnapshot().state, ADAPTIVE_STATES.SENSORY_OVERLOAD_GUARD);
  // 5 minutes of unreliable input resets sustained overload timer
  engineGap.ingest({ timestampMs: 60_000, pulseBpm: 104, pulseConfidence: 10, breathingBpm: 24, breathingConfidence: 10 });
  const resumed = engineGap.ingest({ timestampMs: 400_000, pulseBpm: 104, pulseConfidence: 90, breathingBpm: 24, breathingConfidence: 88 });
  assert.equal(resumed.state, ADAPTIVE_STATES.SENSORY_OVERLOAD_GUARD);
  assert.equal(resumed.sustainedOverloadSeconds, 0);
  await bridge.stop();
});

test('Hardening 19: computeGuidedPacer produces genuinely distinct adaptive targets across breathing rates for 4-7-8', () => {
  const slow = computeGuidedPacer(9, 'RELAX_4_7_8');
  const mid = computeGuidedPacer(14, 'RELAX_4_7_8');
  const fast = computeGuidedPacer(22.2, 'RELAX_4_7_8');

  assert.ok(slow.targetBreathingBpm < mid.targetBreathingBpm, `Expected slow (${slow.targetBreathingBpm}) < mid (${mid.targetBreathingBpm})`);
  assert.ok(mid.targetBreathingBpm < fast.targetBreathingBpm, `Expected mid (${mid.targetBreathingBpm}) < fast (${fast.targetBreathingBpm})`);
  assert.ok(fast.targetBreathingBpm >= 11.0 && fast.targetBreathingBpm <= 12.5);
  assert.ok(fast.phasesSec.exhale > fast.phasesSec.inhale);
});

test('Hardening 20: relative microsecond SDK timestamps normalize explicitly to milliseconds', () => {
  const buf = encodeSyntheticMetricsPacket({ timestampUs: 1_000_000, pulseBpm: 72, breathingBpm: 14 });
  const sample = extractSampleFromMetricsBuffer(buf, 1_000_000, 'relative-ts');
  assert.equal(sample.timestampMs, 1000);
});

test('Hardening 21: revokeConsentAndWipe closes ingestion gate synchronously even during slow native stopAsync', async () => {
  const ledger = new ConsentLedger();
  ledger.grant({ acceptAll: true });
  let resolveStop;
  const slowSdk = {
    on() { return this; },
    useCamera() { return this; },
    start() {},
    stopAsync() {
      return new Promise((resolve) => { resolveStop = resolve; });
    },
    async destroy() {},
  };
  const bridge = new SmartSpectraBridge({
    consentLedger: ledger,
    adaptiveEngine: new AdaptiveEngine(),
    apiKey: 'test-key-only',
    sdkFactory: () => slowSdk,
  });

  await bridge.start({ mode: 'live' });
  const revokePromise = bridge.revokeConsentAndWipe('slow_stop_test');
  // Consent MUST already be revoked before slow native stopAsync finishes
  assert.equal(ledger.isGranted(), false);
  const buf = encodeSyntheticMetricsPacket({ timestampUs: 2_000_000, pulseBpm: 99, breathingBpm: 22 });
  assert.equal(bridge.handleMetricsBuffer(buf, 2_000_000), null);
  resolveStop();
  const receipt = await revokePromise;
  assert.equal(receipt.remainingSamplesInRam, 0);
});

test('Hardening 22: 180-second wall-clock retention expiry clears lastPacketPreview, waveforms & engine snapshot', () => {
  let clockMs = 1_765_900_000_000;
  const ledger = new ConsentLedger({ retentionSeconds: 180, nowFn: () => clockMs });
  ledger.grant({ acceptAll: true });
  const engine = new AdaptiveEngine();
  const bridge = new SmartSpectraBridge({ consentLedger: ledger, adaptiveEngine: engine, apiKey: '' });

  const buf = encodeSyntheticMetricsPacket({ timestampUs: clockMs * 1000, pulseBpm: 105, breathingBpm: 23, pulseTraceValue: 0.7 });
  bridge.handleMetricsBuffer(buf, clockMs * 1000, 'expiry-test');
  assert.equal(bridge.getStatus().lastPacketPreview.cardio.pulseRate.value, 105);

  clockMs += 181_000;
  const expiredStatus = bridge.getStatus();
  assert.equal(ledger.getBufferSize(), 0);
  assert.equal(expiredStatus.lastPacketPreview, null);
  assert.equal(expiredStatus.waveforms.pulse.length, 0);
  assert.equal(engine.getSnapshot().metrics.pulseBpm, null);
});

test('Hardening 23: optional enableExtendedMetrics requests TALKING/BLINKING/EDA_TRACE and tracks frameSentThrough', async () => {
  const ledger = new ConsentLedger();
  ledger.grant({ acceptAll: true });
  const { fakeSdk } = createFakeSdkHarness();
  let capturedOpts = null;
  const bridge = new SmartSpectraBridge({
    consentLedger: ledger,
    adaptiveEngine: new AdaptiveEngine(),
    apiKey: 'test-key-only',
    sdkFactory: (opts) => {
      capturedOpts = opts;
      return fakeSdk;
    },
  });

  await bridge.start({ mode: 'live', enableExtendedMetrics: true });
  for (const m of CALMPULSE_EXTENDED_METRICS) {
    assert.ok(capturedOpts.requestedMetrics.includes(m), `Missing extended metric ${m}`);
  }
  fakeSdk.emitFake('frameSentThrough');
  fakeSdk.emitFake('frameSentThrough');
  assert.equal(bridge.getStatus().framesSentThrough, 2);

  fakeSdk.emitFake('error', SmartSpectraErrorCode.kMetricNotAuthorized, 'EDA not authorized', false);
  assert.equal(bridge.getStatus().lastError.metricNotAuthorized, true);
  await bridge.stop();
});

test('Hardening 24: HostedSandboxClient Break Sanctuary enters BREAK_INTERVENTION immediately and Elevated Load stays stable', async () => {
  const { HostedSandboxClient } = await import('../public/sandbox-client.mjs');
  const bundlePath = path.resolve(process.cwd(), 'docs', 'data', 'smartspectra-sessions.json');
  const bundleData = JSON.parse(fs.readFileSync(bundlePath, 'utf8'));

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => bundleData });
  const sandbox = new HostedSandboxClient(() => {});
  try {
    await sandbox.init();
    sandbox.grantConsent({ acceptAll: true });

    // Break Sanctuary MUST reach BREAK_INTERVENTION immediately on selection (zero 6-second wait)
    const breakRes = sandbox.startSession({ scenario: 'break_intervention', intervalMs: 60_000 });
    assert.equal(breakRes.snapshot.evaluation.state, ADAPTIVE_STATES.BREAK_INTERVENTION);
    assert.equal(breakRes.snapshot.evaluation.theme.typography.fontScale, 1.18);
    assert.equal(breakRes.snapshot.evaluation.theme.typography.lineHeight, 1.8);

    // Elevated Load MUST remain steadily in ELEVATED_LOAD across all 16 frames without oscillating into Guard
    sandbox.startSession({ scenario: 'elevated_load', intervalMs: 60_000 });
    for (let i = 0; i < 16; i += 1) {
      assert.equal(
        sandbox.getSnapshot().evaluation.state,
        ADAPTIVE_STATES.ELEVATED_LOAD,
        `Elevated Load drifted out of ELEVATED_LOAD at frame ${i}`,
      );
      sandbox._stepFrame({ emit: false });
    }
  } finally {
    sandbox.stopSession(false);
    globalThis.fetch = originalFetch;
  }
});
