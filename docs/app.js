const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const isHosted = root.dataset.runtime === 'hosted' || location.protocol === 'file:' || location.hostname.endsWith('github.io');
let sandbox;
let pendingStart = null;
const replayIntro = $('state-description').textContent;
const schemaPreview = $('protobuf-json').textContent;
const schemaCaption = $('packet-caption').textContent;
const forcedColors = window.matchMedia('(forced-colors: active)');
const scenarios = [...document.querySelectorAll('.scenario-btn')];
const systemMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const steps = [...document.querySelectorAll('[data-step]')];
const stages = {
  CALM_FLOW: ['Calm Flow', 'Your workspace is set for comfortable reading.'],
  ELEVATED_LOAD: ['Elevated Load', 'Softer colors and wider spacing give your eyes a little more room.'],
  SENSORY_OVERLOAD_GUARD: ['Sensory Guard', 'Text is larger and distractions are quieter. Follow the pacer if you like.'],
  BREAK_INTERVENTION: ['Break Sanctuary', 'Take a short screen break whenever you’re ready.'],
};
const state = {
  snapshot: null,
  reduceMotion: false,
  pacer: null,
  autoPacer: false,
  audioCtx: null,
  breakTimer: null,
  returnFocus: null,
};

function write(id, content) {
  const node = $(id);
  // Repeated samples must not re-announce the same live region.
  if (node.textContent !== String(content)) node.textContent = content;
}

// Keep credentials, tokens and secret-like strings out of the UI.
function guidance(message, fallback) {
  if (typeof message !== 'string' || !message.trim()) return fallback;
  const sensitive = /api[ _-]?key|token|secret|bearer|[a-z0-9_-]{32,}/i;
  return sensitive.test(message) ? fallback : message;
}

async function request(url, options) {
  if (isHosted) throw new Error('Local server unavailable in sandbox');
  const response = await fetch(url, options);
  if (!response.ok) {
    const error = new Error('Request failed');
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? {} : response.json();
}

function apiPost(route, body = {}) {
  return request('./api/' + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

// The browser ledger emits complete snapshots. Local POST responses can be partial.
const localClient = {
  grantConsent: (body) => apiPost('consent/grant', body),
  revokeConsent: (reason) => apiPost('consent/revoke', { reason }),
  startSession: (body) => apiPost('session/start', body),
  setScenario: (scenario) => apiPost('demo/scenario', { scenario }),
  stopSession: () => apiPost('session/stop'),
  updatePreferences: (body) => apiPost('preferences', body),
  checkReadiness: () => apiPost('session/readiness'),
};
const client = () => isHosted ? sandbox : localClient;

function playGentleChime(freq) {
  if (!$('pacer-audio-toggle').checked) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = state.audioCtx ??= new Ctx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.045, ctx.currentTime + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // Ignore already-disconnected audio nodes.
      }
    };
    osc.start();
    osc.stop(ctx.currentTime + 0.48);
  } catch {
    // The visual guide works without audio.
  }
}

function renderTrace(id, values) {
  const svg = $(id + '-svg');
  const samples = Array.isArray(values) ? values.filter(Number.isFinite) : [];
  const area = $(id + '-area');
  const line = $(id + '-line');
  const dot = $(id + '-dot');
  const title = svg.previousElementSibling.textContent;
  svg.parentElement.classList.toggle('sampled', samples.length > 0);
  dot.setAttribute('visibility', samples.length ? 'visible' : 'hidden');
  if (!samples.length) {
    line.setAttribute('points', '0,42 592,42');
    area.removeAttribute('d');
    svg.setAttribute('aria-label', title + ', awaiting samples');
    return;
  }

  const min = Math.min(...samples);
  const span = Math.max(...samples) - min;
  const points = samples.map((value, index) => {
    const x = samples.length === 1 ? 592 : 592 * index / (samples.length - 1);
    const y = span ? 75 - (value - min) / span * 66 : 42;
    return [x.toFixed(1), y.toFixed(1)];
  });
  const path = points.join(' ');
  line.setAttribute('points', path);
  area.setAttribute('d', samples.length > 1 ? 'M' + path + ' L592 84 H0 Z' : '');
  dot.setAttribute('cy', points.at(-1)[1]);
  svg.setAttribute('aria-label', title + ', ' + samples.length + ' samples. Latest value ' + samples.at(-1).toFixed(2));
}

function applyMotion() {
  const evaluation = state.snapshot?.evaluation;
  const required = systemMotion.matches || forcedColors.matches || (evaluation?.theme?.motion?.reducedMotion ?? isGuard(root.dataset.state));
  const reduced = required || state.reduceMotion;
  $('motion-toggle').disabled = required;
  $('motion-toggle').checked = reduced;
  write('motion-badge', required ? 'Motion reduced' : 'Reduce motion');
  if (root.dataset.reducedMotion !== String(reduced)) {
    root.dataset.reducedMotion = String(reduced);
    if (state.pacer) paintPacer();
    else drawProgress(0, 1);
  }
}

systemMotion.addEventListener('change', applyMotion);
$('motion-toggle').addEventListener('change', (event) => {
  state.reduceMotion = event.target.checked;
  applyMotion();
});

function isGuard(stage) {
  return stage === 'SENSORY_OVERLOAD_GUARD' || stage === 'BREAK_INTERVENTION';
}

function applyTheme(evaluation, granted, running) {
  const stage = granted && Object.hasOwn(stages, evaluation?.state) ? evaluation.state : 'CALM_FLOW';
  const theme = evaluation?.theme;
  const prefs = evaluation?.preferences || {};
  const darkSensoryGuard = Boolean(prefs.darkSensoryGuard);
  const highLegibilityFont = Boolean(prefs.highLegibilityFont);
  const pacerPatternId = prefs.pacerPatternId || 'RELAX_4_7_8';
  const palette = stage === 'BREAK_INTERVENTION' || (isGuard(stage) && darkSensoryGuard)
    ? 'dark' : isGuard(stage) ? 'sepia' : stage === 'ELEVATED_LOAD' ? 'warm' : 'daylight';
  const [label, description] = stages[stage];
  root.dataset.legible = String(highLegibilityFont);
  $('legible-font-toggle').checked = highLegibilityFont;
  $('dark-guard-toggle').checked = darkSensoryGuard;
  const pattern = $('pacer-pattern-select');
  if (pattern.value !== pacerPatternId) pattern.value = pacerPatternId;
  if (root.dataset.state !== stage || root.dataset.palette !== palette) {
    root.dataset.state = stage;
    root.dataset.palette = palette;
    // Use the same foreground, surface and button pairs as the engine's audit.
    const paletteMatchesStage = granted || evaluation?.state === 'CALM_FLOW';
    const colors = paletteMatchesStage ? theme?.palette : null;
    if (colors) {
      for (const [key, value] of Object.entries({
        bg: colors.bg, surface: colors.surface, ink: colors.text, muted: colors.muted,
        accent: colors.accent, 'on-accent': colors.accentText,
      })) root.style.setProperty('--' + key, value);
    } else {
      for (const key of ['bg', 'surface', 'ink', 'muted', 'accent', 'on-accent']) {
        root.style.removeProperty('--' + key);
      }
    }
    for (const step of steps) {
      if (step.dataset.step === stage) step.setAttribute('aria-current', 'step');
      else step.removeAttribute('aria-current');
    }
    write('adaptive-state-heading', label);
    write('palette-label', { dark: 'Low-glare dark', sepia: 'Warm sepia', warm: 'Warm dusk', daylight: 'Daylight' }[palette]);
    write('tok-chatter', isGuard(stage) ? 'Parked' : palette === 'warm' ? 'Softened' : 'Normal');
  }
  // Consume typography tokens directly from AdaptiveEngine as the single source of truth.
  const typo = theme?.typography;
  if (typo) {
    root.style.setProperty('--scale', String(typo.fontScale));
    root.style.setProperty('--leading', String(typo.lineHeight));
    root.style.setProperty('--reading-letter-spacing', `${typo.letterSpacingEm ?? 0}em`);
    root.style.setProperty('--reading-word-spacing', `${typo.wordSpacingEm ?? 0}em`);
    write('tok-scale', `${Math.round(typo.fontScale * 100)}%`);
    write('tok-lh', String(typo.lineHeight));
  } else {
    write('tok-scale', '100%');
    write('tok-lh', '1.55');
  }
  const contrastVal = theme?.contrastMetrics?.textOnSurface;
  const ratio = Number.isFinite(contrastVal) ? contrastVal.toFixed(2) + ':1' : '16.48:1';
  write('wcag-badge', forcedColors.matches ? 'System colors' : 'WCAG AAA · ' + ratio);
  write('tok-contrast', forcedColors.matches ? 'System' : ratio);
  write('state-description', !granted ? replayIntro : !running ? 'Replay the journey or choose a source in'
    : evaluation?.talkingGuardActive ? 'Speech detected. Your workspace stays steady while you speak.' : description);
  $('session-link').hidden = !granted || !!running;
  write('evaluation-reason', granted && running ? guidance(evaluation?.reason, description) : '');
  applyMotion();
  // Keep an active user-started 2-minute rest timer alive across automatic state changes.
  const showBreak = Boolean(granted && (state.breakTimer !== null || (running && theme?.breakBanner)));
  if (!showBreak && !$('break-sanctuary').hidden) resetBreak();
  $('break-sanctuary').hidden = !showBreak;

  // Entering an assisted state starts guidance once. A stop survives further samples.
  const auto = !!(granted && running && theme?.pacerOpen);
  if (auto && !state.autoPacer && !state.pacer) startPacerLoop();
  state.autoPacer = auto;
}

function renderEvaluation(evaluation, waveforms) {
  const { metrics = {}, baseline, strainScore, sustainedOverloadSeconds } = evaluation || {};
  const score = Math.max(0, Math.min(100, strainScore ?? 0));
  $('strain-bar').value = score;
  write('strain-score', score);
  write('baseline-status', baseline?.calibrated
    ? `${baseline.pulseMeanBpm} bpm / ${baseline.breathingMeanBpm} br/min`
    : state.snapshot?.session?.running ? 'Calibrating' : 'Waiting');
  write('overload-timer', (sustainedOverloadSeconds ?? 0) + 's');
  const m = metrics || {};
  write('pulse-val', m.pulseBpm?.toFixed(1) ?? '—');
  write('breathing-val', m.breathingBpm?.toFixed(1) ?? '—');
  write('pulse-meta', `Pulse confidence ${m.pulseConfidence ?? '—'}% · Z ${baseline?.pulseZScore ?? '—'}σ`);
  write('breathing-meta', `Breathing confidence ${m.breathingConfidence ?? '—'}% · Z ${baseline?.breathingZScore ?? '—'}σ`);
  write('prq-val', m.pulseToBreathingRatio ?? '—');
  write('hrv-val', m.hrvRmssdMs ?? '—');
  write('hrv-meta', 'Stress index · ' + (m.hrvBaevsky ?? '—'));
  write('eda-val', Number.isFinite(m.edaPhasic) ? m.edaPhasic.toFixed(2) : '—');
  write('blink-val', m.blinkingDetected == null ? '—' : m.blinkingDetected ? 'Blink detected' : 'Normal');
  const held = evaluation?.talkingGuardActive === true;
  $('speech-cell').classList.toggle('held', held);
  write('talk-val', held ? 'Speaking · Held' : m.talkingDetected == null ? '—' : m.talkingDetected ? 'Speaking' : 'Quiet');
  const confidence = (value) => Number.isFinite(value) ? value + '%' : '—';
  write('conf-val', evaluation && state.snapshot?.session?.lastPacketPreview
    ? confidence(m.pulseConfidence) + ' / ' + confidence(m.breathingConfidence) : '—');
  renderTrace('pulse', waveforms?.pulse);
  renderTrace('breathing', waveforms?.breathing);
  const pacer = evaluation?.pacer;
  const measured = m.breathingBpm;
  write('pacer-measured', (measured ?? '—') + ' br/min');
  write('pacer-target', (pacer?.targetBreathingBpm ?? '—') + ' br/min');
  write('pacer-sync-pill', measured && state.snapshot?.session?.running ? 'Auto-synced' : 'Manual');
  showSchedule(state.pacer?.phases ?? getActivePacerPhases());
}

function renderConsent(consent) {
  const granted = Boolean(consent?.granted);
  const retention = consent?.retentionPolicy;
  const count = retention?.bufferedSamplesCount ?? 0;
  write('consent-pill', granted ? 'Consent active' : 'Consent locked');
  $('wipe-btn').hidden = $('wipe-btn').disabled = !granted && !count;
  write('ram-samples', count + ' / ' + (retention?.maxBufferedSamples ?? 360));
  write('disclosure-telemetry', consent?.sdkTelemetryOptIn ? 'on' : 'off');
  write('disclosure-consent-id', consent?.consentId || 'none');
  $('experience-recovery-btn').setAttribute('aria-haspopup', granted ? 'false' : 'dialog');
  const receipts = (consent?.receipts || []).slice().reverse();
  const list = $('receipt-list');
  const latest = receipts[0]?.receiptId ?? '';
  if (list.dataset.latest === latest) return;
  list.dataset.latest = latest;
  list.replaceChildren();
  for (const receipt of receipts) {
    const li = document.createElement('li');
    const time = receipt.timestamp ? receipt.timestamp.slice(11, 19) + ' UTC · ' : '';
    li.textContent = time + (receipt.type === 'CONSENT_REVOKED_AND_WIPED'
      ? `Revoke & wipe · ${receipt.samplesPurged} samples purged`
      : 'Granted · Telemetry ' + (receipt.sdkTelemetryEnabled ? 'on' : 'off'));
    list.appendChild(li);
  }
  if (!receipts.length) {
    const li = document.createElement('li');
    li.textContent = 'No consent actions yet.';
    list.appendChild(li);
  }
}

function renderSession(session, sdk) {
  if (sdk) {
    write('disclosure-sdk-ver', 'v' + sdk.version);
    write('sdk-package', sdk.packageName + '@' + sdk.version);
    const captureEnabled = !isHosted && sdk.apiKeyConfigured;
    for (const id of ['start-live-btn', 'start-file-btn', 'video-path-input']) $(id).disabled = !captureEnabled;
    $('local-help').hidden = captureEnabled;
    write('api-key-status', isHosted ? 'Sandbox replay runs in this browser without camera or file access.' : sdk.apiKeyConfigured
      ? `Live processing configured · Cameras found on this device: ${sdk.cameras?.length ?? 0}`
      : 'Live processing needs server configuration. Demo replay is available.');
  }
  const running = !!session?.running;
  write('source-badge', running ? ({ live: 'Live camera', file: 'Video file', demo: 'Demo replay' }[session.mode] || 'Active') : 'Standby');
  $('source-badge').classList.toggle('running', running);
  write('packets-pill', session.packetsDecoded === 1 ? '1 packet' : session.packetsDecoded + ' packets');
  $('stop-session-btn').disabled = !running;
  const replay = running && session.mode === 'demo';
  write('experience-label', replay && session.scenario === 'full_journey'
    ? 'Restart full recovery' : 'Experience live sensory-overload recovery');
  for (const button of scenarios) {
    button.setAttribute('aria-pressed', String(replay && button.dataset.scenario === session.scenario));
  }
  const { evaluation, consent } = state.snapshot || {};
  const stageFallback = stages[evaluation?.state]?.[1] ?? stages.CALM_FLOW[1];
  const cue = evaluation?.talkingGuardActive ? 'Meeting speech detected — holding workspace changes.'
    : !evaluation?.baseline?.calibrated && evaluation?.state === 'CALM_FLOW'
      ? 'Calibrating personal resting baseline' : stageFallback;
  write('validation-banner', !running ? (session?.packetsDecoded ? 'Stopped. Showing the last sample.' : 'Start a session to see live traces.')
    : replay ? session.lastStageNote || cue : guidance(session?.lastValidation?.message, 'Listening for signal updates…'));
  const packet = consent?.granted && session?.lastPacketPreview;
  write('proto-bytes', packet ? packet.byteLength + ' B' : '—');
  write('packet-caption', packet ? (running ? 'Latest decoded packet' : 'Last decoded packet · Session stopped') : schemaCaption);
  write('protobuf-json', packet ? JSON.stringify(packet, null, 2) : schemaPreview);
}

function renderSnapshot(snap) {
  const granted = Boolean(snap.consent?.granted);
  if (!granted && state.snapshot?.consent?.granted) {
    stopPacerLoop();
    resetBreak();
    $('video-path-input').value = '';
    $('consent-form').reset();
    write('readiness-output', '');
  }
  // Palette definitions are fixed for the lifetime of this engine.
  if (snap.wcagAudit && !$('wcag-audit-body').rows.length) renderAudit(snap.wcagAudit);
  state.snapshot = snap;
  renderSession(snap.session, snap.sdk);
  renderConsent(snap.consent);
  applyTheme(snap.evaluation, granted, snap.session?.running);
  renderEvaluation(granted ? snap.evaluation : null, granted ? snap.session?.waveforms : null);
}


// A complete cycle uses one set of measured timings, even as new samples arrive.
function getActivePacerPhases() {
  const preset = {
    RELAX_4_7_8: [4, 7, 8, 0],
    BOX_4_4_4_4: [4, 4, 4, 4],
    RESONANCE_5_5: [5.5, 0, 5.5, 0],
  };
  const pacer = state.snapshot?.consent?.granted ? state.snapshot.evaluation?.pacer : null;
  const ph = pacer?.phasesSec;
  const timings = ph && pacer.patternId === $('pacer-pattern-select').value
    ? [ph.inhale, ph.holdIn, ph.exhale, ph.holdOut]
    : preset[$('pacer-pattern-select').value] || preset.RELAX_4_7_8;
  const phases = [
    { label: 'Inhale', freq: 396, from: 0, to: 1 },
    { label: 'Soft Hold', freq: 432, from: 1, to: 1 },
    { label: 'Exhale', freq: 330, from: 1, to: 0 },
    { label: 'Rest', freq: 330, from: 0, to: 0 },
  ].map((phase, i) => ({ ...phase, sec: Number(timings[i]) }));
  return phases.filter((phase) => Number.isFinite(phase.sec) && phase.sec > 0);
}

function showSchedule(phases) {
  write('pacer-schedule', phases.map(({ label, sec }) => label + ' ' + sec + 's').join(' · '));
}

function setPacerAction(label) {
  write('pacer-button-label', label);
  $('pacer-action').setAttribute('d', label === 'Pause pacer' ? 'M5 4h3v12H5zM12 4h3v12h-3z' : 'M5 3l11 7-11 7z');
}

function drawProgress(progress, expansion) {
  if (root.dataset.reducedMotion === 'true') {
    $('pacer-linear').value = Math.round(progress * 100);
    return;
  }
  $('pacer-arc').setAttribute('stroke-dashoffset', 100 * (1 - progress));
  $('arc-tip').setAttribute('transform', `rotate(${360 * progress} 150 150)`);
  $('breath-rings').setAttribute('transform', `translate(150 150) scale(${.91 + .09 * expansion})`);
}

function paintPacer() {
  const loop = state.pacer;
  if (!loop) return;
  clearTimeout(loop.timer);
  const now = loop.pausedAt ?? performance.now();
  let phase = loop.phases[loop.index];
  if (now >= loop.start + phase.sec * 1000) {
    loop.start += phase.sec * 1000;
    loop.index++;
    // Discard a long hidden-tab gap instead of playing a burst of missed cues.
    if (loop.index === loop.phases.length || now - loop.start > 500) {
      loop.phases = getActivePacerPhases();
      showSchedule(loop.phases);
      loop.index = 0;
      if (now - loop.start > 500) loop.start = now;
    }
    phase = loop.phases[loop.index];
    if (!document.hidden && loop.pausedAt == null) playGentleChime(phase.freq);
  }
  const elapsed = (now - loop.start) / 1000;
  const progress = Math.min(1, elapsed / phase.sec);
  const ease = (1 - Math.cos(Math.PI * progress)) / 2;
  drawProgress(progress, phase.from + (phase.to - phase.from) * ease);
  write('pacer-phase-label', loop.pausedAt == null ? phase.label : 'Paused');
  const reduced = root.dataset.reducedMotion === 'true';
  const left = Math.max(0, phase.sec - elapsed);
  write('pacer-countdown', (reduced ? Math.ceil(left) : (Math.ceil(left * 10) / 10).toFixed(1)) + 's');
  if (loop.pausedAt == null) {
    loop.timer = setTimeout(paintPacer, Math.min(reduced ? 500 : 32, Math.ceil(left * 1000)));
  }
}

function stopPacerLoop() {
  clearTimeout(state.pacer?.timer);
  state.pacer = null;
  setPacerAction('Start pacer');
  write('pacer-phase-label', 'Ready');
  write('pacer-countdown', 'At your pace');
  drawProgress(0, 1);
}

function startPacerLoop() {
  clearTimeout(state.pacer?.timer);
  const phases = getActivePacerPhases();
  if (!phases.length) return;
  state.pacer = { phases, index: 0, start: performance.now(), pausedAt: null };
  setPacerAction('Pause pacer');
  showSchedule(phases);
  paintPacer();
  playGentleChime(phases[0].freq);
}

$('toggle-pacer-btn').addEventListener('click', () => {
  const loop = state.pacer;
  if (!loop) return startPacerLoop();
  if (loop.pausedAt == null) {
    loop.pausedAt = performance.now();
    setPacerAction('Resume pacer');
  } else {
    loop.start += performance.now() - loop.pausedAt;
    loop.pausedAt = null;
    setPacerAction('Pause pacer');
  }
  paintPacer();
});

function resetBreak() {
  clearInterval(state.breakTimer);
  state.breakTimer = null;
  write('break-clock', '02:00');
  $('start-break-timer-btn').disabled = false;
}

$('start-break-timer-btn').addEventListener('click', () => {
  resetBreak();
  $('start-break-timer-btn').disabled = true;
  const end = Date.now() + 120000;
  state.breakTimer = setInterval(() => {
    const seconds = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
    const ss = String(seconds % 60).padStart(2, '0');
    write('break-clock', mm + ':' + ss);
    if (!seconds) {
      clearInterval(state.breakTimer);
      state.breakTimer = null;
      $('start-break-timer-btn').disabled = false;
      playGentleChime(528);
    }
  }, 1000);
});
$('dismiss-break-btn').addEventListener('click', resetBreak);

// The table reports the engine's palette pairs, even when system colors override them.
function renderAudit(rows) {
  const body = $('wcag-audit-body');
  const names = {
    'calm-flow': 'Calm Flow · Daylight',
    'elevated-load': 'Elevated Load · Warm',
    'sensory-overload-guard-sepia': 'Sensory Guard · Sepia',
    'sensory-overload-guard-dark': 'Sensory Guard · Dark',
    'break-intervention': 'Break Sanctuary · Twilight',
  };
  const headers = [...body.closest('table').querySelectorAll('thead th')];
  body.replaceChildren();
  for (const row of rows) {
    const tr = body.insertRow();
    const name = document.createElement('th');
    name.scope = 'row';
    const chips = document.createElement('span');
    chips.className = 'chips';
    chips.setAttribute('aria-hidden', 'true');
    for (const color of [row.surface, row.accent, row.text]) {
      const dot = document.createElement('i');
      dot.style.backgroundColor = color;
      chips.append(dot);
    }
    name.append(chips, names[row.id] ?? row.label);
    tr.append(name);
    const ratios = [row.textOnSurface, row.mutedOnSurface, row.accentButton];
    for (const ratio of ratios) {
      const cell = tr.insertCell();
      cell.dataset.label = headers[cell.cellIndex].textContent;
      cell.textContent = ratio.toFixed(2) + ':1';
    }
    const result = document.createElement('span');
    result.className = 'pill';
    result.textContent = row.meetsWcagAAA && ratios.every(value => value >= 7)
      ? 'PASS ≥ 7.0:1' : 'Below 7.0:1';
    tr.insertCell().append(result);
  }
}

const tabs = [...document.querySelectorAll('[role="tab"]')];
function activateTab(next) {
  for (const tab of tabs) {
    const selected = tab === next;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    $(tab.getAttribute('aria-controls')).hidden = !selected;
  }
  next.focus();
}
tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => activateTab(tab));
  tab.addEventListener('keydown', (event) => {
    const keys = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 };
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    activateTab(tabs[(keys[event.key] + tabs.length) % tabs.length]);
  });
});

const modal = $('consent-modal');
function openConsentModal(trigger, scenario = null) {
  pendingStart = scenario;
  state.returnFocus = trigger;
  $('consent-form').reset();
  write('consent-intro', scenario
    ? 'Granting consent starts the simulated replay immediately. Your camera stays off. Revoke anytime to wipe the samples.'
    : 'Review all four permissions. Granting consent alone leaves the camera off. Revoke anytime to wipe the samples.');
  write('consent-error', '');
  modal.showModal();
  modal.scrollTop = 0;
  $('chk-camera').focus({ preventScroll: true });
}

$('open-consent-btn').addEventListener('click', (event) => openConsentModal(event.currentTarget));
$('close-modal-btn').addEventListener('click', () => modal.close());
$('cancel-consent-btn').addEventListener('click', () => modal.close());
modal.addEventListener('close', () => {
  pendingStart = null;
  const trigger = state.returnFocus;
  state.returnFocus = null;
  (trigger?.isConnected && !trigger.disabled ? trigger : $('open-consent-btn')).focus();
});

async function syncSnapshot(result) {
  if (result?.snapshot) renderSnapshot(result.snapshot);
  else if (!isHosted) renderSnapshot(await request('./api/state'));
}

$('consent-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if ($('grant-consent-btn').disabled) return;
  $('grant-consent-btn').disabled = true;
  try {
    const result = await client().grantConsent({
      cameraAccess: $('chk-camera').checked,
      presageCloudInference: $('chk-processing').checked,
      adaptiveUiChanges: $('chk-ui').checked,
      nonMedicalAcknowledged: $('chk-nonmedical').checked,
      sdkTelemetryOptIn: $('chk-telemetry').checked,
    });
    await syncSnapshot(result);
    const scenario = pendingStart;
    pendingStart = null;
    if (!modal.open) return;
    modal.close();
    if (scenario) await startSession({ mode: 'demo', scenario });
  } catch (err) {
    write('consent-error', err?.code === 'CONSENT_REQUIRED' || err?.status === 403
      ? 'Please check all four required informed-consent items to continue.'
      : 'Could not confirm consent. Check the connection and try again.');
  } finally {
    $('grant-consent-btn').disabled = false;
  }
});

$('wipe-btn').addEventListener('click', async () => {
  stopPacerLoop();
  resetBreak();
  try {
    if (!client()) return;
    await syncSnapshot(await client().revokeConsent('user_clicked_wipe_button'));
    $('open-consent-btn').focus();
  } catch {
    write('connection-status', 'Could not verify the memory wipe. Check the connection and try again.');
  }
});

async function startSession(body) {
  write('readiness-output', '');
  write('connection-status', '');
  if (!client()) {
    write('connection-status', 'Still loading session bundle. Please try again in a moment.');
    return;
  }
  const session = state.snapshot?.session;
  try {
    if (session?.mode === 'demo' && body.mode === 'demo') {
      await client().setScenario(body.scenario);
    } else {
      await client().startSession(body);
    }
  } catch {
    const error = body.mode === 'demo' ? 'Could not start replay. Check the session and try again.'
      : 'Could not start sensing. Check device readiness and the selected input.';
    write('readiness-output', error);
    write('connection-status', error);
  }
}

function playScenario(button, scenario) {
  if (!state.snapshot?.consent.granted) return openConsentModal(button, scenario);
  return startSession({ mode: 'demo', scenario });
}
$('experience-recovery-btn').addEventListener('click', (event) => playScenario(event.currentTarget, 'full_journey'));
for (const button of scenarios) {
  button.addEventListener('click', () => playScenario(button, button.dataset.scenario));
}

// Hardware access always requires a separate, explicit action after consent.
$('start-live-btn').addEventListener('click', (event) => {
  if (!state.snapshot?.consent.granted) return openConsentModal(event.currentTarget);
  startSession({ mode: 'live' });
});
$('start-file-btn').addEventListener('click', (event) => {
  if (!state.snapshot?.consent.granted) return openConsentModal(event.currentTarget);
  const videoPath = $('video-path-input').value.trim();
  if (!videoPath) {
    write('readiness-output', 'Enter the path to a local video file.');
    $('video-path-input').focus();
    return;
  }
  startSession({ mode: 'file', videoPath });
});

$('check-readiness-btn').addEventListener('click', async (event) => {
  if (!state.snapshot?.consent.granted) return openConsentModal(event.currentTarget);
  write('readiness-output', 'Checking device readiness…');
  try {
    const { readiness } = await client().checkReadiness();
    const verdict = guidance(readiness.verdict, 'Check complete').toUpperCase();
    const reason = isHosted ? readiness.reason : guidance(readiness.reason, $('api-key-status').textContent);
    write('readiness-output', verdict + ' · ' + reason);
  } catch {
    write('readiness-output', 'Device check unavailable. Check your connection and camera permissions.');
  }
});

$('stop-session-btn').addEventListener('click', async () => {
  try {
    await client().stopSession();
    stopPacerLoop();
    resetBreak();
    write('readiness-output', 'Session stopped.');
  } catch {
    write('readiness-output', 'Unable to confirm that sensing stopped. Try again or revoke consent.');
  }
});

async function updatePreference(body, outputId) {
  write(outputId, '');
  if (!client()) return;
  try {
    await syncSnapshot(await client().updatePreferences(body));
  } catch {
    if (state.snapshot) renderSnapshot(state.snapshot);
    write(outputId, 'Could not update the preference. Please try again.');
  }
}
$('dark-guard-toggle').addEventListener('change', (event) => {
  updatePreference({ darkSensoryGuard: event.target.checked }, 'preference-status');
});
$('legible-font-toggle').addEventListener('change', (event) => {
  updatePreference({ highLegibilityFont: event.target.checked }, 'preference-status');
});
$('pacer-pattern-select').addEventListener('change', async (event) => {
  const active = state.pacer && state.pacer.pausedAt == null;
  stopPacerLoop();
  await updatePreference({ pacerPatternId: event.target.value }, 'pacer-status');
  if (active && !state.pacer) startPacerLoop();
});
forcedColors.addEventListener('change', () => {
  if (state.snapshot) renderSnapshot(state.snapshot);
});

function connectEvents() {
  const safeParse = (raw) => {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  };
  const events = new EventSource('./api/events');
  events.addEventListener('state', (event) => {
    const snap = safeParse(event.data);
    if (!snap) return;
    renderSnapshot(snap);
    write('connection-status', '');
  });
  events.addEventListener('sample', (event) => {
    const payload = safeParse(event.data);
    if (!payload || !payload.consent?.granted) return;
    const session = { ...payload.session, waveforms: payload.waveforms ?? payload.session?.waveforms };
    renderSnapshot({
      ...state.snapshot,
      session,
      consent: payload.consent ?? state.snapshot?.consent,
      evaluation: payload.evaluation,
    });
  });
  events.addEventListener('validation', (event) => {
    const data = safeParse(event.data);
    if (data && state.snapshot?.session?.running && state.snapshot.session.mode !== 'demo') {
      write('validation-banner', guidance(data.message, 'Checking signal quality…'));
    }
  });
  events.addEventListener('consentWiped', (event) => {
    const data = safeParse(event.data);
    if (data?.snapshot) renderSnapshot(data.snapshot);
  });
  events.addEventListener('sdkError', () => {
    write('readiness-output', 'Signal processing stopped responding. Check device readiness before restarting.');
  });
  events.addEventListener('error', async () => {
    write('connection-status', 'Signal updates interrupted. Reconnecting…');
    try {
      await request('./api/health');
    } catch {
      if (events.readyState !== EventSource.OPEN) {
        write('connection-status', 'Server unavailable. Displayed readings may be out of date. Reconnecting…');
      }
    }
  });
  events.addEventListener('open', () => write('connection-status', ''));
}

(async function init() {
  applyMotion();
  if (isHosted) {
    root.dataset.runtime = 'hosted';
    $('sandbox-label').hidden = false;
    $('local-label').hidden = true;
    $('local-help').hidden = false;
    write('api-key-status', 'Sandbox replay runs entirely in your browser.');
    $('grant-consent-btn').disabled = true;
    try {
      // The Pages export supplies the sandbox's adaptive-engine module and session bundle.
      const { HostedSandboxClient } = await import('./sandbox-client.mjs');
      sandbox = new HostedSandboxClient((snap) => renderSnapshot(snap));
      renderSnapshot(await sandbox.init());
      $('grant-consent-btn').disabled = false;
    } catch {
      write('connection-status', 'Replay unavailable. Serve the complete Pages export over HTTP and reload.');
    }
    return;
  }
  try {
    await syncSnapshot();
  } catch {
    write('connection-status', 'Unable to load the dashboard. Waiting for a connection…');
  }
  connectEvents();
})();
