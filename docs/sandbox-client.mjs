import {
  AdaptiveEngine,
  PACER_PATTERNS,
  getAllWcagContrastAudits,
} from './adaptive-engine.mjs';

function randomHex(bytes = 6) {
  const arr = new Uint8Array(bytes);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i += 1) arr[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Browser-side equivalent of `src/consent-ledger.mjs` enforcing the exact same
 * 4-item Hard Consent Gate, 180s/360-sample volatile RAM-only ring buffer,
 * privacy-default `enableTelemetry: false`, and 1-click Revoke & Wipe receipt.
 */
class BrowserConsentLedger {
  constructor() {
    this.retentionSeconds = 180;
    this.maxSamples = 360;
    this._ringBuffer = [];
    this._receipts = [];
    this._latestTimelineMs = null;
    this._lastRecordedWallMs = null;
    this._consent = {
      granted: false,
      grantedAt: null,
      revokedAt: null,
      consentId: null,
      scope: {
        cameraAccess: false,
        presageCloudInference: false,
        adaptiveUiChanges: false,
        nonMedicalAcknowledged: false,
      },
      sdkTelemetryOptIn: false,
      sourceMode: 'hosted-protobuf-replay',
    };
  }

  isGranted() {
    return this._consent.granted === true;
  }

  grant(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    const scope = opts.acceptAll === true
      ? {
          cameraAccess: true,
          presageCloudInference: true,
          adaptiveUiChanges: true,
          nonMedicalAcknowledged: true,
        }
      : {
          cameraAccess: Boolean(opts.cameraAccess),
          presageCloudInference: Boolean(opts.presageCloudInference),
          adaptiveUiChanges: Boolean(opts.adaptiveUiChanges),
          nonMedicalAcknowledged: Boolean(opts.nonMedicalAcknowledged),
        };

    const missing = Object.entries(scope).filter(([, ok]) => !ok).map(([k]) => k);
    if (missing.length > 0) {
      const err = new Error(`Informed consent incomplete: ${missing.join(', ')}`);
      err.code = 'CONSENT_REQUIRED';
      throw err;
    }

    const nowIso = new Date().toISOString();
    const consentId = `cp-${randomHex(6)}`;
    this._consent = {
      granted: true,
      grantedAt: nowIso,
      revokedAt: null,
      consentId,
      scope,
      sdkTelemetryOptIn: opts.sdkTelemetryOptIn === true,
      sourceMode: 'hosted-protobuf-replay',
    };
    this._receipts.push({
      type: 'CONSENT_GRANTED',
      receiptId: `rcpt-${randomHex(4)}`,
      consentId,
      timestamp: nowIso,
      sdkTelemetryEnabled: this._consent.sdkTelemetryOptIn,
      retentionSeconds: this.retentionSeconds,
      storagePolicy: 'RAM_ONLY_ZERO_DISK',
      videoFramesStored: 0,
    });
    if (this._receipts.length > 20) this._receipts = this._receipts.slice(-20);
    return this.getStatus();
  }

  recordSample(sample) {
    if (!this.isGranted()) {
      const err = new Error('Explicit consent required before recording samples.');
      err.code = 'CONSENT_REQUIRED';
      throw err;
    }
    const s = sample && typeof sample === 'object' ? sample : {};
    const wallNowMs = Date.now();
    const timelineMs = Number.isFinite(s.timestampMs) ? s.timestampMs : wallNowMs;
    const sanitized = {
      timestampMs: timelineMs,
      recordedAtMs: wallNowMs,
      pulseBpm: Number.isFinite(s.pulseBpm) ? s.pulseBpm : null,
      breathingBpm: Number.isFinite(s.breathingBpm) ? s.breathingBpm : null,
      hrvRmssdMs: Number.isFinite(s.hrvRmssdMs) ? s.hrvRmssdMs : null,
      edaPhasic: Number.isFinite(s.edaPhasic) ? s.edaPhasic : null,
    };
    if (this._latestTimelineMs !== null && timelineMs < this._latestTimelineMs - 5_000) {
      this._latestTimelineMs = timelineMs;
      this._ringBuffer = this._ringBuffer.filter((item) => item.timestampMs <= timelineMs);
    } else {
      this._latestTimelineMs = this._latestTimelineMs === null
        ? timelineMs
        : Math.max(this._latestTimelineMs, timelineMs);
    }
    this._ringBuffer.push(sanitized);
    this._lastRecordedWallMs = wallNowMs;
    this.pruneExpired(wallNowMs);
  }

  isRetentionExpired(referenceWallMs = Date.now()) {
    this.pruneExpired(referenceWallMs);
    if (this._lastRecordedWallMs === null) return false;
    return (referenceWallMs - this._lastRecordedWallMs) > (this.retentionSeconds * 1000) && this._ringBuffer.length === 0;
  }

  pruneExpired(referenceWallMs = Date.now()) {
    const retentionMs = this.retentionSeconds * 1000;
    const wallCutoff = referenceWallMs - retentionMs;
    const timelineCutoff = this._latestTimelineMs !== null ? this._latestTimelineMs - retentionMs : null;
    this._ringBuffer = this._ringBuffer.filter(
      (item) => item.recordedAtMs >= wallCutoff && (timelineCutoff === null || item.timestampMs >= timelineCutoff),
    );
    if (this._ringBuffer.length > this.maxSamples) {
      this._ringBuffer = this._ringBuffer.slice(-this.maxSamples);
    }
    if (this._ringBuffer.length === 0) this._latestTimelineMs = null;
  }

  revokeAndWipe(reason = 'user_clicked_wipe_button') {
    const samplesPurged = this._ringBuffer.length;
    this._ringBuffer.fill(null);
    this._ringBuffer.length = 0;
    this._latestTimelineMs = null;
    this._lastRecordedWallMs = null;
    const nowIso = new Date().toISOString();
    const priorConsentId = this._consent.consentId;

    this._consent = {
      granted: false,
      grantedAt: null,
      revokedAt: nowIso,
      consentId: null,
      scope: {
        cameraAccess: false,
        presageCloudInference: false,
        adaptiveUiChanges: false,
        nonMedicalAcknowledged: false,
      },
      sdkTelemetryOptIn: false,
      sourceMode: null,
    };

    const receipt = {
      type: 'CONSENT_REVOKED_AND_WIPED',
      receiptId: `rcpt-${randomHex(4)}`,
      priorConsentId,
      timestamp: nowIso,
      reason,
      samplesPurged,
      remainingSamplesInRam: 0,
      diskFilesCreated: 0,
      videoFramesRetained: 0,
    };
    this._receipts.push(receipt);
    if (this._receipts.length > 20) this._receipts = this._receipts.slice(-20);
    return receipt;
  }

  getStatus() {
    this.pruneExpired();
    const oldest = this._ringBuffer[0]?.timestampMs ?? null;
    const newest = this._ringBuffer[this._ringBuffer.length - 1]?.timestampMs ?? null;
    return {
      granted: this._consent.granted,
      grantedAt: this._consent.grantedAt,
      revokedAt: this._consent.revokedAt,
      consentId: this._consent.consentId,
      scope: { ...this._consent.scope },
      sdkTelemetryOptIn: this._consent.sdkTelemetryOptIn,
      sourceMode: this._consent.sourceMode,
      retentionPolicy: {
        storageMedium: 'RAM_ONLY_EPHEMERAL_RING_BUFFER',
        maxRetentionSeconds: this.retentionSeconds,
        maxBufferedSamples: this.maxSamples,
        bufferedSamplesCount: this._ringBuffer.length,
        bufferedSpanSeconds: oldest && newest ? Math.round((newest - oldest) / 1000) : 0,
        diskPersistence: false,
        videoFramesStored: 0,
        thirdPartyAiUsed: false,
        cloudDatabaseUsed: false,
      },
      sdkDisclosure: {
        provider: 'Presage Technologies, Inc. (@smartspectra/node-sdk@3.5.0)',
        endpoint: 'physiology.presagetech.com (local runtime) · Hosted Protobuf Replay Sandbox',
        apiKeyUsedForAuthAndInference: false,
        sdkTelemetryConfigured: this._consent.sdkTelemetryOptIn,
      },
      receipts: this._receipts.map((r) => ({ ...r })),
    };
  }
}

/**
 * Hosted Interactive GitHub Pages Client implementing the exact same snapshot
 * and control surface as `src/server.mjs` without needing a Node.js backend.
 */
export class HostedSandboxClient {
  constructor(onSnapshot) {
    this.onSnapshot = onSnapshot;
    this.ledger = new BrowserConsentLedger();
    this.engine = new AdaptiveEngine({
      baselineWindowSize: 4,
      rollingWindowSize: 3,
      breakThresholdMs: 120_000,
    });
    this.bundle = null;
    this.mode = 'idle';
    this.scenario = 'full_journey';
    this.tick = 0;
    this.timer = null;
    this.packetsDecoded = 0;
    this.pulseWave = [];
    this.breathingWave = [];
    this.lastPacketPreview = null;
    this.lastStageNote = '';
    this.lastValidation = {
      codeName: 'kOk',
      severity: 'ok',
      message: 'Verified @smartspectra/node-sdk@3.5.0 protobuf telemetry ready.',
    };
  }

  async init() {
    const res = await fetch('./data/smartspectra-sessions.json');
    if (!res.ok) throw new Error('Unable to load verified SmartSpectra protobuf session bundle.');
    this.bundle = await res.json();
    this.lastValidation = this.bundle.validationOk || this.lastValidation;
    return this.getSnapshot();
  }

  getSnapshot() {
    if (this.ledger.isRetentionExpired()) {
      this.pulseWave.length = 0;
      this.breathingWave.length = 0;
      this.lastPacketPreview = null;
      this.engine.reset();
    }
    const sdkMeta = this.bundle?.sdk || {
      packageName: '@smartspectra/node-sdk',
      version: '3.5.0',
      requestedMetrics: [0, 1, 2, 15, 16, 17],
      requestedMetricNames: [
        'CHEST_BREATHING',
        'ABDOMEN_BREATHING',
        'BREATHING_RATE',
        'PULSE_RATE',
        'ARTERIAL_PRESSURE_TRACE',
        'HRV',
      ],
    };

    return {
      runtime: 'hosted',
      app: {
        name: 'CalmPulse',
        version: '1.0.0',
        vendor: 'Webin Studio',
        nonMedicalNotice:
          'CalmPulse provides ergonomic UI comfort and wellbeing pacing cues only. It is not a medical device and makes no diagnosis or treatment claims.',
      },
      sdk: {
        ...sdkMeta,
        apiKeyConfigured: false,
        cameras: [],
        hostedSandbox: true,
        replayDisclosure: this.bundle?.replayDisclosure || '',
      },
      session: {
        mode: this.mode,
        running: this.mode !== 'idle',
        scenario: this.scenario,
        processingStatusName: this.mode === 'idle' ? 'kIdle' : 'kRunning',
        packetsDecoded: this.packetsDecoded,
        lastPacketPreview: this.lastPacketPreview,
        lastStageNote: this.lastStageNote,
        lastValidation: this.lastValidation,
        waveforms: {
          pulse: [...this.pulseWave],
          breathing: [...this.breathingWave],
        },
      },
      consent: this.ledger.getStatus(),
      evaluation: this.engine.getSnapshot(),
      pacerPatterns: Object.values(PACER_PATTERNS),
      wcagAudit: this.bundle?.wcagAudit || getAllWcagContrastAudits(),
    };
  }

  _emit() {
    if (typeof this.onSnapshot === 'function') {
      this.onSnapshot(this.getSnapshot());
    }
  }

  grantConsent(body) {
    this.ledger.grant(body);
    this._emit();
    return { ok: true, snapshot: this.getSnapshot() };
  }

  revokeConsent(reason) {
    this.stopSession(false);
    this.pulseWave.length = 0;
    this.breathingWave.length = 0;
    this.packetsDecoded = 0;
    this.lastPacketPreview = null;
    this.lastStageNote = '';
    this.engine.reset();
    const receipt = this.ledger.revokeAndWipe(reason);
    const snapshot = this.getSnapshot();
    this._emit();
    return { ok: true, receipt, snapshot };
  }

  startSession({ scenario = 'full_journey', intervalMs = 1000 } = {}) {
    if (!this.ledger.isGranted()) {
      const err = new Error('Consent required');
      err.status = 403;
      throw err;
    }
    this.stopSession(false);
    this.scenario = this.bundle?.scenarios?.[scenario] ? scenario : 'full_journey';
    this.mode = 'demo';
    this.tick = 0;
    this.engine.reset();
    // When jumping directly to a strained state preset, seed the resting baseline
    // from verified calm_flow frames so Z-score drift & Autonomic Load read accurately immediately.
    if (
      this.scenario !== 'full_journey' &&
      this.scenario !== 'calm_flow' &&
      Array.isArray(this.bundle?.scenarios?.calm_flow?.frames)
    ) {
      const calmFrames = this.bundle.scenarios.calm_flow.frames.slice(0, 4);
      this.engine.seedBaseline(
        calmFrames.map((cf) => cf.sample?.pulseBpm),
        calmFrames.map((cf) => cf.sample?.breathingBpm),
      );
    }
    if (this.scenario === 'break_intervention') {
      for (let i = 0; i < 12; i += 1) {
        this._stepFrame({ emit: false });
        if (this.engine.getSnapshot().state === 'BREAK_INTERVENTION') break;
      }
      this._emit();
    } else {
      this._stepFrame({ emit: true });
    }
    this.timer = setInterval(() => {
      if (!this.ledger.isGranted()) {
        this.stopSession();
        return;
      }
      this._stepFrame({ emit: true });
    }, Math.max(250, intervalMs));
    return { ok: true, snapshot: this.getSnapshot() };
  }

  setScenario(scenario) {
    return this.startSession({ scenario, intervalMs: 1000 });
  }

  _stepFrame({ emit = true } = {}) {
    const frames = this.bundle?.scenarios?.[this.scenario]?.frames;
    if (!Array.isArray(frames) || frames.length === 0) return;
    const loopIndex = Math.floor(this.tick / frames.length);
    const frameIndex = this.tick % frames.length;
    const frame = frames[frameIndex];
    this.tick += 1;

    const maxOffset = Math.max(
      1000,
      ...frames.map((f) => (f.sample?.timestampMs ?? 0) - (frames[0]?.sample?.timestampMs ?? 0)),
    ) + 1000;
    const sample = {
      ...frame.sample,
      timestampMs: (frame.sample?.timestampMs ?? Date.now()) + loopIndex * maxOffset,
    };
    this.ledger.recordSample(sample);
    this.engine.ingest(sample);
    this.packetsDecoded += 1;
    this.lastStageNote = frame.stageNote || '';
    this.lastPacketPreview = {
      ...frame.decodedPacket,
      protobufBase64Preview: frame.protobufBase64.slice(0, 48) + (frame.protobufBase64.length > 48 ? '…' : ''),
      stageNote: frame.stageNote,
    };

    if (Number.isFinite(sample.pulseTrace)) {
      this.pulseWave.push(sample.pulseTrace);
      if (this.pulseWave.length > 48) this.pulseWave = this.pulseWave.slice(-48);
    }
    if (Number.isFinite(sample.breathingTrace)) {
      this.breathingWave.push(sample.breathingTrace);
      if (this.breathingWave.length > 48) this.breathingWave = this.breathingWave.slice(-48);
    }
    if (emit) this._emit();
  }

  stopSession(emitUpdate = true) {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.mode = 'idle';
    if (emitUpdate) this._emit();
    return { ok: true, snapshot: this.getSnapshot() };
  }

  updatePreferences(body = {}) {
    this.engine.setPreferences({
      darkSensoryGuard: body.darkSensoryGuard,
      highLegibilityFont: body.highLegibilityFont,
      pacerPatternId: body.pacerPatternId,
    });
    const snapshot = this.getSnapshot();
    this._emit();
    return { ok: true, snapshot };
  }

  checkReadiness() {
    if (!this.ledger.isGranted()) {
      const err = new Error('Consent required');
      err.status = 403;
      throw err;
    }
    return {
      ok: true,
      readiness: {
        verdict: 'sandbox',
        reason:
          'Hosted GitHub Pages Sandbox replays verified @smartspectra/node-sdk@3.5.0 protobuf telemetry. Run locally with npm start + SMARTSPECTRA_API_KEY for live webcam hardware readiness.',
        liveChecked: false,
      },
    };
  }
}
