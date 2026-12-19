/**
 * CalmPulse Physiology -> Accessibility Adaptive Engine
 *
 * Translates contactless pulse, breathing, and HRV signals from Presage
 * SmartSpectra into respectful, WCAG AAA accessible UI adaptations and
 * synchronized guided breathing rhythms.
 *
 * Non-medical notice: CalmPulse provides ergonomic UI comfort and wellbeing
 * pacing cues only. It does NOT diagnose, treat, or make clinical decisions.
 */

export const ADAPTIVE_STATES = Object.freeze({
  CALM_FLOW: 'CALM_FLOW',
  ELEVATED_LOAD: 'ELEVATED_LOAD',
  SENSORY_OVERLOAD_GUARD: 'SENSORY_OVERLOAD_GUARD',
  BREAK_INTERVENTION: 'BREAK_INTERVENTION',
});

export const PACER_PATTERNS = Object.freeze({
  BOX_4_4_4_4: {
    id: 'BOX_4_4_4_4',
    label: 'Box Breathing (4-4-4-4)',
    description: 'Equal inhale, hold, exhale, hold phases for steady grounding.',
    basePhasesSec: { inhale: 4, holdIn: 4, exhale: 4, holdOut: 4 },
  },
  RELAX_4_7_8: {
    id: 'RELAX_4_7_8',
    label: 'Extended Exhale (4-7-8)',
    description: 'Longer exhale ratio to gently invite down-regulation.',
    basePhasesSec: { inhale: 4, holdIn: 7, exhale: 8, holdOut: 0 },
  },
  RESONANCE_5_5: {
    id: 'RESONANCE_5_5',
    label: 'Resonance Pace (5.5s / 5.5s)',
    description: 'Smooth ~5.5 breaths/min cadence without breath holds (gentle for anxiety).',
    basePhasesSec: { inhale: 5.5, holdIn: 0, exhale: 5.5, holdOut: 0 },
  },
});

/**
 * WCAG 2.1 relative luminance and contrast ratio calculator.
 * Used both for runtime transparency reporting and automated WCAG AAA (>= 7.0:1) tests.
 */
export function parseHexColor(hex) {
  const normalized = String(hex || '').trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    throw new RangeError(`Invalid 6-digit hex color: ${hex}`);
  }
  return {
    r: parseInt(normalized.slice(0, 2), 16) / 255,
    g: parseInt(normalized.slice(2, 4), 16) / 255,
    b: parseInt(normalized.slice(4, 6), 16) / 255,
  };
}

export function relativeLuminance(hex) {
  const { r, g, b } = parseHexColor(hex);
  const linearize = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function computeContrastRatio(hexA, hexB) {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

/**
 * Verified accessibility design tokens for each adaptive state.
 * Every text/surface pair in SENSORY_OVERLOAD_GUARD and BREAK_INTERVENTION
 * meets or exceeds WCAG 2.1 AAA (>= 7.0:1 for normal text).
 */
export const ACCESSIBILITY_THEMES = Object.freeze({
  [ADAPTIVE_STATES.CALM_FLOW]: Object.freeze({
    id: 'calm-flow',
    label: 'Calm Flow',
    wcagLevel: 'AAA',
    palette: Object.freeze({
      bg: '#F6F8F7',
      surface: '#FFFFFF',
      surfaceAlt: '#EDF3F0',
      border: '#C6D4CE',
      text: '#13221D',
      muted: '#3B524A',
      accent: '#0B5D4A',
      accentText: '#FFFFFF',
      ring: '#0B5D4A',
      warn: '#8A4B08',
    }),
    typography: Object.freeze({
      fontScale: 1.0,
      lineHeight: 1.55,
      letterSpacingEm: 0,
      maxMeasureCh: 72,
    }),
    motion: Object.freeze({
      reducedMotion: false,
      transitionMs: 280,
      notificationChatterDimmed: false,
    }),
    pacerOpen: false,
    breakBanner: false,
  }),

  [ADAPTIVE_STATES.ELEVATED_LOAD]: Object.freeze({
    id: 'elevated-load',
    label: 'Elevated Load — Soft Focus',
    wcagLevel: 'AAA',
    palette: Object.freeze({
      bg: '#EFECE4',
      surface: '#F8F6F0',
      surfaceAlt: '#E6E1D6',
      border: '#BFB7A8',
      text: '#1C1E1C',
      muted: '#424841',
      accent: '#185345',
      accentText: '#FFFFFF',
      ring: '#185345',
      warn: '#7A4106',
    }),
    typography: Object.freeze({
      fontScale: 1.06,
      lineHeight: 1.65,
      letterSpacingEm: 0.01,
      maxMeasureCh: 68,
    }),
    motion: Object.freeze({
      reducedMotion: false,
      transitionMs: 420,
      notificationChatterDimmed: true,
    }),
    pacerOpen: false,
    breakBanner: false,
  }),

  [ADAPTIVE_STATES.SENSORY_OVERLOAD_GUARD]: Object.freeze({
    id: 'sensory-overload-guard-sepia',
    label: 'Sensory Overload Guard (WCAG AAA Warm Sepia)',
    wcagLevel: 'AAA',
    palette: Object.freeze({
      bg: '#F3EAD8',
      surface: '#FAF4E8',
      surfaceAlt: '#EAE0CB',
      border: '#B9A788',
      text: '#1E1810',
      muted: '#4A3D2C',
      accent: '#5B3E16',
      accentText: '#FAF4E8',
      ring: '#5B3E16',
      warn: '#6E2F0A',
    }),
    darkVariantPalette: Object.freeze({
      bg: '#121413',
      surface: '#1B1F1D',
      surfaceAlt: '#242A27',
      border: '#49544F',
      text: '#ECE8DF',
      muted: '#BFB9AC',
      accent: '#7CD4B8',
      accentText: '#121413',
      ring: '#7CD4B8',
      warn: '#F2B880',
    }),
    typography: Object.freeze({
      fontScale: 1.15,
      lineHeight: 1.75,
      letterSpacingEm: 0.02,
      maxMeasureCh: 62,
    }),
    motion: Object.freeze({
      reducedMotion: true,
      transitionMs: 0,
      notificationChatterDimmed: true,
    }),
    pacerOpen: true,
    breakBanner: false,
  }),

  [ADAPTIVE_STATES.BREAK_INTERVENTION]: Object.freeze({
    id: 'break-intervention',
    label: 'Gentle Micro-Break Sanctuary (WCAG AAA Dark)',
    wcagLevel: 'AAA',
    palette: Object.freeze({
      bg: '#151B1E',
      surface: '#1E272B',
      surfaceAlt: '#263237',
      border: '#4B5E66',
      text: '#EEF1EE',
      muted: '#BCC7C9',
      accent: '#8FD3C1',
      accentText: '#151B1E',
      ring: '#8FD3C1',
      warn: '#F3C18A',
    }),
    typography: Object.freeze({
      fontScale: 1.18,
      lineHeight: 1.8,
      letterSpacingEm: 0.025,
      maxMeasureCh: 58,
    }),
    motion: Object.freeze({
      reducedMotion: true,
      transitionMs: 0,
      notificationChatterDimmed: true,
    }),
    pacerOpen: true,
    breakBanner: true,
  }),
});

/**
 * Returns a complete WCAG 2.1 AAA (>= 7.0:1) contrast audit across every
 * CalmPulse palette so the UI inspector and CI suite share one source of truth.
 */
export function getAllWcagContrastAudits() {
  const rows = [];
  for (const [stateName, theme] of Object.entries(ACCESSIBILITY_THEMES)) {
    const pushAudit = (id, label, palette) => {
      const textOnSurface = computeContrastRatio(palette.text, palette.surface);
      const textOnBg = computeContrastRatio(palette.text, palette.bg);
      const mutedOnSurface = computeContrastRatio(palette.muted, palette.surface);
      const accentButton = computeContrastRatio(palette.accentText, palette.accent);
      rows.push({
        id,
        state: stateName,
        label,
        bg: palette.bg,
        surface: palette.surface,
        text: palette.text,
        accent: palette.accent,
        textOnSurface,
        textOnBg,
        mutedOnSurface,
        accentButton,
        meetsWcagAAA:
          textOnSurface >= 7.0 &&
          textOnBg >= 7.0 &&
          mutedOnSurface >= 7.0 &&
          accentButton >= 7.0,
      });
    };
    pushAudit(theme.id, theme.label, theme.palette);
    if (theme.darkVariantPalette) {
      pushAudit(
        'sensory-overload-guard-dark',
        'Sensory Overload Guard (WCAG AAA Low-Glare Dark)',
        theme.darkVariantPalette,
      );
    }
  }
  return rows;
}

/**
 * Computes a synchronized guided breathing pacer schedule gently stepped down
 * from the user's current measured breathing rate so the transition feels
 * attainable rather than abrupt.
 */
export function computeGuidedPacer(measuredBreathingBpm, patternId = 'RELAX_4_7_8') {
  const pattern = PACER_PATTERNS[patternId] || PACER_PATTERNS.RELAX_4_7_8;
  const currentBpm = Number.isFinite(measuredBreathingBpm) && measuredBreathingBpm > 3
    ? measuredBreathingBpm
    : 14;

  // Step down gradually (at most 35% slower than current pace, bounded between 5.5 and 12 br/min)
  // so someone breathing quickly (e.g., 24 br/min) is not immediately forced into a 4 br/min gasp.
  const targetBpm = Number(
    Math.max(5.5, Math.min(12.0, currentBpm * 0.65)).toFixed(1),
  );
  const targetCycleSec = Number((60 / targetBpm).toFixed(2));
  const baseTotal =
    pattern.basePhasesSec.inhale +
    pattern.basePhasesSec.holdIn +
    pattern.basePhasesSec.exhale +
    pattern.basePhasesSec.holdOut;

  // Scale base pattern proportionally to match attainable physiological cycle duration
  const scale = Math.max(0.26, Math.min(1.25, targetCycleSec / baseTotal));
  const scalePhase = (base) => (base > 0 ? Math.max(0.8, Number((base * scale).toFixed(1))) : 0);
  const phasesSec = {
    inhale: scalePhase(pattern.basePhasesSec.inhale),
    holdIn: scalePhase(pattern.basePhasesSec.holdIn),
    exhale: scalePhase(pattern.basePhasesSec.exhale),
    holdOut: scalePhase(pattern.basePhasesSec.holdOut),
  };
  const totalCycleSec = Number(
    (phasesSec.inhale + phasesSec.holdIn + phasesSec.exhale + phasesSec.holdOut).toFixed(1),
  );

  return {
    patternId: pattern.id,
    label: pattern.label,
    description: pattern.description,
    measuredBreathingBpm: Number(currentBpm.toFixed(1)),
    targetBreathingBpm: Number((60 / totalCycleSec).toFixed(1)),
    totalCycleSec,
    phasesSec,
  };
}

function mean(values) {
  if (!values.length) return null;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

function stdDev(values, avg) {
  if (values.length < 2 || avg === null) return 0;
  const variance = values.reduce((acc, v) => acc + (v - avg) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/**
 * Stateful sliding-window physiological evaluator driving CalmPulse's four
 * accessibility & wellbeing states.
 */
export class AdaptiveEngine {
  constructor(options = {}) {
    this.baselineWindowSize = options.baselineWindowSize ?? 12;
    this.rollingWindowSize = options.rollingWindowSize ?? 6;
    // Default sustained overload duration before Break Intervention is 300s (5 minutes),
    // configurable for tests and interactive demonstrations.
    this.breakThresholdMs = options.breakThresholdMs ?? 5 * 60 * 1000;
    this.minPulseConfidence = options.minPulseConfidence ?? 40;
    this.minBreathingConfidence = options.minBreathingConfidence ?? 45;
    this.darkSensoryGuard = Boolean(options.darkSensoryGuard);
    this.highLegibilityFont = Boolean(options.highLegibilityFont);
    this.pacerPatternId = options.pacerPatternId || 'RELAX_4_7_8';

    this.reset();
  }

  reset() {
    this._baselinePulse = [];
    this._baselineBreathing = [];
    this._recentSamples = [];
    this._state = ADAPTIVE_STATES.CALM_FLOW;
    this._overloadStartedAtMs = null;
    this._lastEvaluation = null;
    this._stateHistory = [];
  }

  /**
   * Calibrates the personal resting baseline (for direct demo preset jumps)
   * without filling the live rolling window with stale calm samples.
   */
  seedBaseline(pulseValues = [], breathingValues = []) {
    this._baselinePulse = pulseValues
      .filter((v) => Number.isFinite(v) && v > 20 && v <= 250)
      .slice(0, this.baselineWindowSize);
    this._baselineBreathing = breathingValues
      .filter((v) => Number.isFinite(v) && v > 2 && v <= 80)
      .slice(0, this.baselineWindowSize);
  }

  setPreferences(prefs = {}) {
    if (typeof prefs.darkSensoryGuard === 'boolean') {
      this.darkSensoryGuard = prefs.darkSensoryGuard;
    }
    if (typeof prefs.highLegibilityFont === 'boolean') {
      this.highLegibilityFont = prefs.highLegibilityFont;
    }
    if (typeof prefs.pacerPatternId === 'string' && PACER_PATTERNS[prefs.pacerPatternId]) {
      this.pacerPatternId = prefs.pacerPatternId;
    }
    if (this._lastEvaluation) {
      this._lastEvaluation = this._attachPresentation(this._lastEvaluation);
    }
    return this.getSnapshot();
  }

  /**
   * Feeds a new physiological sample and returns the complete adaptive UI state.
   */
  ingest(sample) {
    const timestampMs = Number.isFinite(sample?.timestampMs) ? sample.timestampMs : Date.now();
    const rawPulse = Number.isFinite(sample?.pulseBpm) ? sample.pulseBpm : null;
    const pulseBpm = rawPulse !== null && rawPulse > 20 && rawPulse <= 250 ? rawPulse : null;
    const pulseConfidence = Number.isFinite(sample?.pulseConfidence)
      ? Math.max(0, Math.min(100, sample.pulseConfidence))
      : 0;
    const rawBreathing = Number.isFinite(sample?.breathingBpm) ? sample.breathingBpm : null;
    const breathingBpm = rawBreathing !== null && rawBreathing > 2 && rawBreathing <= 80 ? rawBreathing : null;
    const breathingConfidence = Number.isFinite(sample?.breathingConfidence)
      ? Math.max(0, Math.min(100, sample.breathingConfidence))
      : 0;
    const hrvRmssdMs = Number.isFinite(sample?.hrvRmssdMs) && sample.hrvRmssdMs >= 0
      ? sample.hrvRmssdMs
      : null;
    const hrvBaevsky = Number.isFinite(sample?.hrvBaevsky) && sample.hrvBaevsky >= 0
      ? sample.hrvBaevsky
      : null;
    const hrvConfidence = Number.isFinite(sample?.hrvConfidence)
      ? Math.max(0, Math.min(100, sample.hrvConfidence))
      : 0;
    const hrvStable = sample?.hrvStable === true;
    const hrvReliable = hrvBaevsky !== null && hrvStable && hrvConfidence >= 50;
    const edaPhasic = Number.isFinite(sample?.edaPhasic) && sample.edaPhasic >= 0
      ? sample.edaPhasic
      : null;
    const blinkingDetected = typeof sample?.blinkingDetected === 'boolean' ? sample.blinkingDetected : null;
    const talkingDetected = typeof sample?.talkingDetected === 'boolean' ? sample.talkingDetected : null;
    const validationPaused = sample?.validationPaused === true;
    const validationPauseReason = typeof sample?.validationPauseReason === 'string'
      ? sample.validationPauseReason
      : null;

    const pulseReliable = !validationPaused && pulseBpm !== null && pulseConfidence >= this.minPulseConfidence;
    const breathingReliable = !validationPaused && breathingBpm !== null && breathingConfidence >= this.minBreathingConfidence;

    // Build initial calibration baseline from the earliest reliable calm readings.
    if (pulseReliable && this._baselinePulse.length < this.baselineWindowSize) {
      this._baselinePulse.push(pulseBpm);
    }
    if (breathingReliable && this._baselineBreathing.length < this.baselineWindowSize) {
      this._baselineBreathing.push(breathingBpm);
    }

    if (pulseReliable || breathingReliable) {
      this._recentSamples.push({
        timestampMs,
        pulseBpm: pulseReliable ? pulseBpm : null,
        pulseConfidence,
        breathingBpm: breathingReliable ? breathingBpm : null,
        breathingConfidence,
        hrvRmssdMs: hrvReliable ? hrvRmssdMs : null,
        hrvBaevsky: hrvReliable ? hrvBaevsky : null,
      });
      if (this._recentSamples.length > this.rollingWindowSize) {
        this._recentSamples = this._recentSamples.slice(
          this._recentSamples.length - this.rollingWindowSize,
        );
      }
    }

    const recentPulses = this._recentSamples
      .map((s) => s.pulseBpm)
      .filter((v) => v !== null);
    const recentBreathings = this._recentSamples
      .map((s) => s.breathingBpm)
      .filter((v) => v !== null);

    const rollingPulse = mean(recentPulses);
    const rollingBreathing = mean(recentBreathings);

    const basePulseMean = mean(this._baselinePulse) ?? rollingPulse ?? 70;
    const basePulseSd = Math.max(stdDev(this._baselinePulse, basePulseMean), 5.5);
    const baseBreathingMean = mean(this._baselineBreathing) ?? rollingBreathing ?? 13.5;
    const baseBreathingSd = Math.max(stdDev(this._baselineBreathing, baseBreathingMean), 2.0);

    const pulseZ = rollingPulse !== null ? (rollingPulse - basePulseMean) / basePulseSd : 0;
    const breathingZ = rollingBreathing !== null
      ? (rollingBreathing - baseBreathingMean) / baseBreathingSd
      : 0;

    // Pulse-to-Breathing Ratio (PRQ): typical calm rest ~4.0-5.0; dips toward <3.6 during
    // shallow rapid breathing or rises sharply when pulse surges alone.
    const pulseToBreathingRatio = rollingPulse !== null && rollingBreathing && rollingBreathing > 0
      ? Number((rollingPulse / rollingBreathing).toFixed(2))
      : null;

    // Composite autonomic strain score (0..100) combining personal Z-score drift,
    // absolute tachypnea/tachycardia ergonomics thresholds, and optional HRV Baevsky index.
    let strainScore = 0;
    if (rollingPulse !== null) {
      strainScore += Math.min(30, Math.max(0, pulseZ) * 9);
      if (rollingPulse >= 90) strainScore += (rollingPulse - 90) * 1.25;
    }
    if (rollingBreathing !== null) {
      strainScore += Math.min(30, Math.max(0, breathingZ) * 10);
      if (rollingBreathing >= 19.5) strainScore += (rollingBreathing - 19.5) * 2.6;
    }
    if (pulseToBreathingRatio !== null && pulseToBreathingRatio < 3.6) {
      strainScore += (3.6 - pulseToBreathingRatio) * 10;
    }
    if (hrvReliable && hrvBaevsky > 160) {
      strainScore += Math.min(18, (hrvBaevsky - 160) / 10);
    }
    strainScore = Math.round(Math.max(0, Math.min(100, strainScore)));

    // Determine sensory overload / elevated load condition
    const isHighAutonomicLoad =
      (rollingPulse !== null && rollingBreathing !== null &&
        ((rollingPulse >= 94 && rollingBreathing >= 20.5) ||
         (pulseZ >= 3.2 && breathingZ >= 2.6))) ||
      strainScore >= 64;

    const isElevatedLoad =
      !isHighAutonomicLoad &&
      (strainScore >= 28 ||
        pulseZ >= 1.5 ||
        breathingZ >= 1.4 ||
        (rollingPulse !== null && rollingPulse >= 82) ||
        (rollingBreathing !== null && rollingBreathing >= 17.5));

    let nextState = ADAPTIVE_STATES.CALM_FLOW;
    let reason = 'Baseline pulse and breathing rhythm are steady.';
    let sustainedOverloadMs = 0;
    let talkingGuardActive = false;

    if (validationPaused) {
      // Do not escalate or accumulate sustained overload while framing/motion validation pauses adaptation.
      this._overloadStartedAtMs = null;
      nextState = this._state;
      reason = validationPauseReason || 'Adaptation paused until camera validation returns to normal.';
    } else if (!pulseReliable && !breathingReliable) {
      // Never escalate UI aggressively on low-confidence frames, and do not count unreliable intervals toward break duration.
      this._overloadStartedAtMs = null;
      nextState = this._state;
      reason = 'Waiting for stable SmartSpectra signal confidence (>= 40% pulse / >= 45% breathing).';
    } else if (
      talkingDetected === true &&
      this._state !== ADAPTIVE_STATES.SENSORY_OVERLOAD_GUARD &&
      this._state !== ADAPTIVE_STATES.BREAK_INTERVENTION &&
      strainScore < 85
    ) {
      // Meeting-aware ergonomics: speech naturally alters breathing cadence; avoid jarring mid-sentence UI jumps.
      talkingGuardActive = true;
      nextState = this._state;
      reason = 'Active speech detected (face.talking) — holding abrupt UI transitions until you pause speaking.';
    } else if (isHighAutonomicLoad) {
      if (this._overloadStartedAtMs === null || timestampMs < this._overloadStartedAtMs) {
        this._overloadStartedAtMs = timestampMs;
      }
      sustainedOverloadMs = Math.max(0, timestampMs - this._overloadStartedAtMs);

      if (sustainedOverloadMs >= this.breakThresholdMs) {
        nextState = ADAPTIVE_STATES.BREAK_INTERVENTION;
        reason = `Sustained elevated pulse (${rollingPulse?.toFixed(0) ?? '--'} BPM) & rapid breathing (${rollingBreathing?.toFixed(1) ?? '--'} br/min) for ${Math.round(sustainedOverloadMs / 1000)}s — offering a gentle guilt-free micro-break.`;
      } else {
        nextState = ADAPTIVE_STATES.SENSORY_OVERLOAD_GUARD;
        reason = `Autonomic strain score ${strainScore}/100 (pulse drift +${pulseZ.toFixed(1)}σ, breathing ${rollingBreathing?.toFixed(1) ?? '--'} br/min) — activating WCAG AAA Sensory Overload Guard & breathing pacer.`;
      }
    } else if (isElevatedLoad) {
      this._overloadStartedAtMs = null;
      nextState = ADAPTIVE_STATES.ELEVATED_LOAD;
      reason = `Mild load detected (pulse ${rollingPulse?.toFixed(0) ?? '--'} BPM, breathing ${rollingBreathing?.toFixed(1) ?? '--'} br/min) — softening chrome glare and dimming peripheral chatter.`;
    } else {
      this._overloadStartedAtMs = null;
      nextState = ADAPTIVE_STATES.CALM_FLOW;
      reason = `Steady autonomic balance (PRQ ${pulseToBreathingRatio ?? '--'}, strain ${strainScore}/100) — normal calm workspace.`;
    }

    if (nextState !== this._state) {
      this._stateHistory.push({
        from: this._state,
        to: nextState,
        timestampMs,
        reason,
      });
      if (this._stateHistory.length > 25) {
        this._stateHistory = this._stateHistory.slice(this._stateHistory.length - 25);
      }
      this._state = nextState;
    }

    const core = {
      timestampMs,
      state: this._state,
      reason,
      strainScore,
      talkingGuardActive,
      sustainedOverloadSeconds: Math.round(sustainedOverloadMs / 1000),
      breakThresholdSeconds: Math.round(this.breakThresholdMs / 1000),
      metrics: {
        pulseBpm: pulseBpm !== null ? Number(pulseBpm.toFixed(1)) : null,
        pulseConfidence: Number(pulseConfidence.toFixed(1)),
        pulseReliable,
        breathingBpm: breathingBpm !== null ? Number(breathingBpm.toFixed(1)) : null,
        breathingConfidence: Number(breathingConfidence.toFixed(1)),
        breathingReliable,
        hrvRmssdMs: hrvRmssdMs !== null ? Number(hrvRmssdMs.toFixed(1)) : null,
        hrvBaevsky: hrvBaevsky !== null ? Number(hrvBaevsky.toFixed(1)) : null,
        hrvConfidence: Number(hrvConfidence.toFixed(1)),
        hrvStable,
        hrvReliable,
        edaPhasic: edaPhasic !== null ? Number(edaPhasic.toFixed(2)) : null,
        blinkingDetected,
        talkingDetected,
        pulseToBreathingRatio,
      },
      baseline: {
        calibrated:
          this._baselinePulse.length >= Math.min(4, this.baselineWindowSize) &&
          this._baselineBreathing.length >= Math.min(4, this.baselineWindowSize),
        pulseMeanBpm: Number(basePulseMean.toFixed(1)),
        pulseStdDev: Number(basePulseSd.toFixed(2)),
        breathingMeanBpm: Number(baseBreathingMean.toFixed(1)),
        breathingStdDev: Number(baseBreathingSd.toFixed(2)),
        pulseZScore: Number(pulseZ.toFixed(2)),
        breathingZScore: Number(breathingZ.toFixed(2)),
      },
      stateHistory: this._stateHistory.slice(-8),
    };

    this._lastEvaluation = this._attachPresentation(core);
    return this._lastEvaluation;
  }

  _attachPresentation(evaluation) {
    const baseTheme = ACCESSIBILITY_THEMES[evaluation.state] || ACCESSIBILITY_THEMES.CALM_FLOW;
    const useDarkGuard =
      evaluation.state === ADAPTIVE_STATES.SENSORY_OVERLOAD_GUARD &&
      this.darkSensoryGuard &&
      baseTheme.darkVariantPalette;

    const palette = useDarkGuard ? baseTheme.darkVariantPalette : baseTheme.palette;
    const textOnSurfaceContrast = computeContrastRatio(palette.text, palette.surface);
    const mutedOnSurfaceContrast = computeContrastRatio(palette.muted, palette.surface);
    const accentContrast = computeContrastRatio(palette.accentText, palette.accent);

    return {
      ...evaluation,
      theme: {
        id: useDarkGuard ? 'sensory-overload-guard-dark' : baseTheme.id,
        label: useDarkGuard
          ? 'Sensory Overload Guard (WCAG AAA Low-Glare Dark)'
          : baseTheme.label,
        wcagLevel: baseTheme.wcagLevel,
        palette,
        typography: this.highLegibilityFont
          ? {
              ...baseTheme.typography,
              letterSpacingEm: Math.max(baseTheme.typography.letterSpacingEm, 0.045),
              wordSpacingEm: 0.16,
              lineHeight: Math.max(baseTheme.typography.lineHeight, 1.8),
              dyslexiaSafe: true,
            }
          : {
              ...baseTheme.typography,
              wordSpacingEm: 0,
              dyslexiaSafe: false,
            },
        motion: baseTheme.motion,
        pacerOpen: baseTheme.pacerOpen,
        breakBanner: baseTheme.breakBanner,
        contrastMetrics: {
          textOnSurface: textOnSurfaceContrast,
          mutedOnSurface: mutedOnSurfaceContrast,
          accentButton: accentContrast,
          meetsWcagAAA:
            textOnSurfaceContrast >= 7.0 &&
            mutedOnSurfaceContrast >= 7.0 &&
            accentContrast >= 7.0,
        },
      },
      pacer: computeGuidedPacer(
        evaluation.metrics.breathingReliable ? evaluation.metrics.breathingBpm : null,
        this.pacerPatternId,
      ),
      preferences: {
        darkSensoryGuard: this.darkSensoryGuard,
        highLegibilityFont: this.highLegibilityFont,
        pacerPatternId: this.pacerPatternId,
      },
    };
  }

  getSnapshot() {
    if (this._lastEvaluation) return this._lastEvaluation;
    return this._attachPresentation({
      timestampMs: Date.now(),
      state: ADAPTIVE_STATES.CALM_FLOW,
      reason: 'Awaiting explicit consent and initial SmartSpectra frames.',
      strainScore: 0,
      talkingGuardActive: false,
      sustainedOverloadSeconds: 0,
      breakThresholdSeconds: Math.round(this.breakThresholdMs / 1000),
      metrics: {
        pulseBpm: null,
        pulseConfidence: 0,
        pulseReliable: false,
        breathingBpm: null,
        breathingConfidence: 0,
        breathingReliable: false,
        hrvRmssdMs: null,
        hrvBaevsky: null,
        hrvConfidence: 0,
        hrvStable: false,
        hrvReliable: false,
        edaPhasic: null,
        blinkingDetected: null,
        talkingDetected: null,
        pulseToBreathingRatio: null,
      },
      baseline: {
        calibrated: false,
        pulseMeanBpm: null,
        pulseStdDev: null,
        breathingMeanBpm: null,
        breathingStdDev: null,
        pulseZScore: 0,
        breathingZScore: 0,
      },
      stateHistory: [],
    });
  }
}
