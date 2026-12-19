import crypto from 'node:crypto';

/**
 * Thrown whenever any camera, video-file, or SmartSpectra SDK session attempts
 * to initialize without active, explicit user consent.
 */
export class ConsentRequiredError extends Error {
  constructor(message = 'Explicit user camera & signal consent is required before starting CalmPulse sensing.') {
    super(message);
    this.name = 'ConsentRequiredError';
    this.code = 'CONSENT_REQUIRED';
  }
}

export const DEFAULT_RETENTION_SECONDS = 180;
export const MAX_BUFFER_SAMPLES = 360;

/**
 * Privacy-first in-memory consent gate and volatile vitals ring buffer.
 *
 * Guarantees enforced in code:
 * 1. Hard Consent Gate: `assertGranted()` throws `ConsentRequiredError` unless
 *    explicit opt-in consent is currently active.
 * 2. Ephemeral RAM-Only Storage: stores at most `retentionSeconds` (default 180s)
 *    of numeric physiological samples in volatile memory. Zero disk writes,
 *    zero video frames retained, zero cloud databases.
 * 3. Privacy-by-Default SDK Telemetry: `sdkTelemetryOptIn` defaults to `false`
 *    (passed as `enableTelemetry: false` to `SmartSpectraSDK`).
 * 4. 1-Click Revoke & Wipe: immediately purges all buffered samples and emits a
 *    session-only transparency receipt.
 */
export class ConsentLedger {
  constructor(options = {}) {
    this.retentionSeconds = Number.isFinite(options.retentionSeconds) && options.retentionSeconds > 0
      ? Math.min(options.retentionSeconds, 180)
      : DEFAULT_RETENTION_SECONDS;
    this.maxSamples = Number.isFinite(options.maxSamples) && options.maxSamples > 0
      ? Math.min(options.maxSamples, MAX_BUFFER_SAMPLES)
      : MAX_BUFFER_SAMPLES;
    this.nowFn = typeof options.nowFn === 'function' ? options.nowFn : () => Date.now();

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
      sourceMode: null,
    };

    /** @type {Array<Record<string, unknown>>} */
    this._ringBuffer = [];
    this._latestTimelineMs = null;
    this._lastRecordedWallMs = null;

    /** Session-only transparency log (lives only in RAM; never written to disk). */
    this._receipts = [];
  }

  /**
   * Explicitly grants opt-in consent. All four informed consent acknowledgements
   * must be true (unless `acceptAll: true` is passed by an explicit UI action
   * where the user checked every required consent checkbox).
   */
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

    const missing = Object.entries(scope)
      .filter(([, ok]) => !ok)
      .map(([key]) => key);

    if (missing.length > 0) {
      throw new ConsentRequiredError(
        `Informed consent incomplete. Missing acknowledgement(s): ${missing.join(', ')}.`,
      );
    }

    const nowIso = new Date(this.nowFn()).toISOString();
    const consentId = `cp-${crypto.randomBytes(6).toString('hex')}`;

    this._consent = {
      granted: true,
      grantedAt: nowIso,
      revokedAt: null,
      consentId,
      scope,
      // Privacy-by-default: Presage SDK telemetry stays OFF unless user explicitly opts in.
      sdkTelemetryOptIn: opts.sdkTelemetryOptIn === true,
      sourceMode: typeof opts.sourceMode === 'string' && opts.sourceMode.trim() ? opts.sourceMode.trim() : 'unspecified',
    };

    const receipt = {
      type: 'CONSENT_GRANTED',
      receiptId: `rcpt-${crypto.randomBytes(4).toString('hex')}`,
      consentId,
      timestamp: nowIso,
      sdkTelemetryEnabled: this._consent.sdkTelemetryOptIn,
      retentionSeconds: this.retentionSeconds,
      storagePolicy: 'RAM_ONLY_ZERO_DISK',
      videoFramesStored: 0,
    };
    this._appendReceipt(receipt);
    return this.getStatus();
  }

  /**
   * Hard gate called by the SmartSpectra bridge before constructing or starting
   * any camera, file, or demo sensing pipeline.
   */
  assertGranted(operation = 'start sensing') {
    if (!this._consent.granted) {
      throw new ConsentRequiredError(
        `Blocked "${operation}": explicit opt-in consent has not been granted.`,
      );
    }
  }

  isGranted() {
    return this._consent.granted === true;
  }

  isSdkTelemetryEnabled() {
    return this._consent.granted === true && this._consent.sdkTelemetryOptIn === true;
  }

  /**
   * Records a numeric physiological sample into the volatile RAM ring buffer.
   * Refuses to retain any sample when consent is not granted, and strips any
   * raw frame buffers so video data can never enter storage.
   */
  recordSample(sample) {
    this.assertGranted('record physiological sample');
    const s = sample && typeof sample === 'object' ? sample : {};
    const wallNowMs = this.nowFn();
    const timelineMs = Number.isFinite(s.timestampMs) ? s.timestampMs : wallNowMs;

    // Explicitly whitelist numeric/status fields only (never video/image bytes).
    const sanitized = {
      timestampMs: timelineMs,
      recordedAtMs: wallNowMs,
      pulseBpm: Number.isFinite(s.pulseBpm) ? s.pulseBpm : null,
      pulseConfidence: Number.isFinite(s.pulseConfidence) ? s.pulseConfidence : null,
      pulseStable: Boolean(s.pulseStable),
      breathingBpm: Number.isFinite(s.breathingBpm) ? s.breathingBpm : null,
      breathingConfidence: Number.isFinite(s.breathingConfidence) ? s.breathingConfidence : null,
      breathingStable: Boolean(s.breathingStable),
      hrvRmssdMs: Number.isFinite(s.hrvRmssdMs) ? s.hrvRmssdMs : null,
      hrvBaevsky: Number.isFinite(s.hrvBaevsky) ? s.hrvBaevsky : null,
      pulseTrace: Number.isFinite(s.pulseTrace) ? s.pulseTrace : null,
      breathingTrace: Number.isFinite(s.breathingTrace) ? s.breathingTrace : null,
      edaPhasic: Number.isFinite(s.edaPhasic) ? s.edaPhasic : null,
      blinkingDetected: typeof s.blinkingDetected === 'boolean' ? s.blinkingDetected : null,
      talkingDetected: typeof s.talkingDetected === 'boolean' ? s.talkingDetected : null,
      source: typeof s.source === 'string' ? s.source : 'unknown',
    };

    // If a new replay scenario or a second pre-recorded video restarts with earlier
    // timestamps, reset the timeline epoch so new samples are not falsely pruned.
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
    return sanitized;
  }

  /**
   * Clears all buffered physiological samples (e.g., when switching sensing source
   * from demo replay to live camera) while preserving active consent & receipts.
   */
  clearSamples() {
    for (let i = 0; i < this._ringBuffer.length; i += 1) {
      this._ringBuffer[i] = null;
    }
    this._ringBuffer.length = 0;
    this._latestTimelineMs = null;
    this._lastRecordedWallMs = null;
  }

  /**
   * Returns true if samples were previously recorded and have now all aged out
   * past the retention window.
   */
  isRetentionExpired(referenceWallMs = this.nowFn()) {
    this.pruneExpired(referenceWallMs);
    if (this._lastRecordedWallMs === null) return false;
    return (referenceWallMs - this._lastRecordedWallMs) > (this.retentionSeconds * 1000) && this._ringBuffer.length === 0;
  }

  /**
   * Enforces the hard 180-second volatile sliding window across BOTH wall-clock
   * ingestion time and sample timeline (so pre-recorded video timestamps via
   * `sdk.useFile()` are retained accurately without premature eviction).
   */
  pruneExpired(referenceWallMs = this.nowFn()) {
    const retentionMs = this.retentionSeconds * 1000;
    const wallCutoffMs = referenceWallMs - retentionMs;
    const timelineCutoffMs = this._latestTimelineMs !== null
      ? this._latestTimelineMs - retentionMs
      : null;

    if (this._ringBuffer.length > 0) {
      this._ringBuffer = this._ringBuffer.filter((item) => {
        const withinWall = item.recordedAtMs >= wallCutoffMs;
        const withinTimeline = timelineCutoffMs === null || item.timestampMs >= timelineCutoffMs;
        return withinWall && withinTimeline;
      });
    }
    if (this._ringBuffer.length > this.maxSamples) {
      this._ringBuffer = this._ringBuffer.slice(this._ringBuffer.length - this.maxSamples);
    }
    if (this._ringBuffer.length === 0) {
      this._latestTimelineMs = null;
    }
    return this._ringBuffer.length;
  }

  getBufferedSamples() {
    this.pruneExpired();
    return this._ringBuffer.map((item) => ({ ...item }));
  }

  getBufferSize() {
    this.pruneExpired();
    return this._ringBuffer.length;
  }

  /**
   * 1-click "Revoke Consent & Wipe Memory".
   * Zeroes references, purges all buffered vitals, disables consent, and
   * returns an auditable session-only receipt.
   */
  revokeAndWipe(reason = 'user_requested') {
    const samplesPurged = this._ringBuffer.length;
    for (let i = 0; i < this._ringBuffer.length; i += 1) {
      this._ringBuffer[i] = null;
    }
    this._ringBuffer.length = 0;
    this._latestTimelineMs = null;
    this._lastRecordedWallMs = null;

    const nowIso = new Date(this.nowFn()).toISOString();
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
      receiptId: `rcpt-${crypto.randomBytes(4).toString('hex')}`,
      priorConsentId,
      timestamp: nowIso,
      reason,
      samplesPurged,
      remainingSamplesInRam: this._ringBuffer.length,
      diskFilesCreated: 0,
      videoFramesRetained: 0,
    };
    this._appendReceipt(receipt);
    return receipt;
  }

  _appendReceipt(receipt) {
    this._receipts.push(receipt);
    if (this._receipts.length > 20) {
      this._receipts = this._receipts.slice(this._receipts.length - 20);
    }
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
        provider: 'Presage Technologies, Inc. (@smartspectra/node-sdk)',
        endpoint: 'physiology.presagetech.com (TLS-pinned authenticated API)',
        apiKeyUsedForAuthAndInference: true,
        sdkTelemetryConfigured: this._consent.sdkTelemetryOptIn,
        sdkTelemetryNote: this._consent.sdkTelemetryOptIn
          ? 'Optional Presage SDK telemetry enabled by user (session summaries, readiness reports, and technical diagnostics per Presage policy; no raw video frames or vitals).'
          : 'Presage SDK telemetry disabled via enableTelemetry: false (CalmPulse privacy default).',
      },
      receipts: this._receipts.map((r) => ({ ...r })),
    };
  }
}
