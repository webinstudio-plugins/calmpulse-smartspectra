const $ = (id) => document.getElementById(id);
const root = document.documentElement;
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
  const response = await fetch(url, options);
  if (!response.ok) {
    const error = new Error('Request failed');
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? {} : response.json();
}

function apiPost(url, body = {}) {
  return request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function playGentleChime(freq) {
  if (!$('pacer-audio-toggle').checked) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = state.audioCtx ??= new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.045, ctx.currentTime + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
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

// Read the colors actually used by the review, independent of the server palette.
function surfaceContrast(styles) {
  const luminance = (property) => {
    const hex = styles.getPropertyValue(property).trim().slice(1);
    return hex.match(/../g).reduce((total, pair, i) => {
      const c = parseInt(pair, 16) / 255;
      const linear = c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
      return total + linear * [.2126, .7152, .0722][i];
    }, 0);
  };
  const ink = luminance('--ink');
  const surface = luminance('--surface');
  return ((Math.max(ink, surface) + .05) / (Math.min(ink, surface) + .05)).toFixed(1);
}

function applyMotion() {
  const evaluation = state.snapshot?.evaluation;
  const required = systemMotion.matches || (evaluation?.theme?.motion?.reducedMotion ?? isGuard(root.dataset.state));
  const reduced = required || state.reduceMotion;
  $('motion-toggle').disabled = required;
  $('motion-toggle').checked = reduced;
  write('motion-badge', required ? 'Motion reduced' : 'Reduce motion');
  if (root.dataset.reducedMotion !== String(reduced)) {
    root.dataset.reducedMotion = String(reduced);
    if (state.pacer) paintPacer();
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
  const guard = isGuard(stage);
  const theme = evaluation?.theme;
  const dark = Boolean(evaluation?.preferences?.darkSensoryGuard);
  const palette = guard ? (dark ? 'dark' : 'sepia') : stage === 'ELEVATED_LOAD' ? 'warm' : 'daylight';
  const [label, description] = stages[stage];

  if (root.dataset.state !== stage || root.dataset.palette !== palette) {
    root.dataset.state = stage;
    root.dataset.palette = palette;
    for (const step of steps) {
      if (step.dataset.step === stage) step.setAttribute('aria-current', 'step');
      else step.removeAttribute('aria-current');
    }
    const styles = getComputedStyle(root);
    const ratio = surfaceContrast(styles);
    write('adaptive-state-heading', label);
    write('palette-label', { dark: 'Dark low glare', sepia: 'Warm sepia', warm: 'Soft light', daylight: 'Daylight' }[palette]);
    write('wcag-badge', 'WCAG AAA · ' + ratio + ':1');
    write('tok-contrast', ratio + ':1');
    write('tok-scale', Math.round(Number(styles.getPropertyValue('--scale')) * 100) + '%');
    write('tok-lh', styles.getPropertyValue('--leading').trim());
  }
  write('state-description', !granted ? 'Sensing is off. Review consent when you’re ready to begin.'
    : !running ? 'Select a demo, camera or video file in' : description);
  $('session-link').hidden = !granted || !!running;
  write('evaluation-reason', granted && running ? guidance(evaluation?.reason, description) : '');
  applyMotion();
  $('dark-guard-toggle').checked = dark;
  const dim = guard || !!theme?.motion?.notificationChatterDimmed;
  $('chatter-toast').classList.toggle('dimmed', dim);
  write('tok-chatter', dim ? 'Dimmed' : 'Normal');
  write('chatter-text', dim ? '3 comments saved for later' : 'Build passed · 3 new comments');

  const showBreak = granted && (stage === 'BREAK_INTERVENTION' || !!theme?.breakBanner);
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
    : state.snapshot.session?.running ? 'Calibrating' : 'Waiting');
  write('overload-timer', (sustainedOverloadSeconds ?? 0) + 's');
  const m = metrics || {};
  write('pulse-val', m.pulseBpm?.toFixed(1) ?? '—');
  write('breathing-val', m.breathingBpm?.toFixed(1) ?? '—');
  write('pulse-meta', `Pulse confidence ${m.pulseConfidence ?? '—'}% · Z ${baseline?.pulseZScore ?? '—'}σ`);
  write('breathing-meta', `Breathing confidence ${m.breathingConfidence ?? '—'}% · Z ${baseline?.breathingZScore ?? '—'}σ`);
  write('prq-val', m.pulseToBreathingRatio ?? '—');
  write('hrv-val', m.hrvRmssdMs ?? '—');
  write('hrv-meta', 'Stress index · ' + (m.hrvBaevsky ?? '—'));
  renderTrace('pulse', waveforms?.pulse);
  renderTrace('breathing', waveforms?.breathing);
  const pacer = evaluation?.pacer;
  if (pacer?.patternId) $('pacer-pattern-select').value = pacer.patternId;
  const measured = pacer?.measuredBreathingBpm ?? m.breathingBpm;
  write('pacer-measured', (measured ?? '—') + ' br/min');
  write('pacer-target', (pacer?.targetBreathingBpm ?? '—') + ' br/min');
  write('pacer-sync-pill', measured && state.snapshot.session?.running ? 'Auto-synced' : 'Manual');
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
  const receipts = (consent?.receipts || []).slice(-5).reverse();
  const list = $('receipt-list');
  list.replaceChildren();
  for (const receipt of receipts) {
    const li = document.createElement('li');
    const time = receipt.timestamp ? receipt.timestamp.slice(11, 19) + ' UTC · ' : '';
    li.textContent = time + (receipt.type === 'CONSENT_REVOKED_AND_WIPED'
      ? `Revoked · ${receipt.samplesPurged} samples cleared`
      : 'Granted · Diagnostics ' + (receipt.sdkTelemetryEnabled ? 'on' : 'off'));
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
    write('api-key-status', sdk.apiKeyConfigured
      ? `Live processing configured · Cameras found on this device: ${sdk.cameras?.length ?? 0}`
      : 'Live processing needs server configuration. Demo replay is available.');
  }
  const running = !!session?.running;
  write('source-badge', running ? ({ live: 'Live camera', file: 'Video file', demo: 'Demo replay' }[session.mode] || 'Active') : 'Standby');
  $('source-badge').classList.toggle('running', running);
  write('packets-pill', (session?.packetsDecoded ?? 0) + ' packets');
  $('stop-session-btn').disabled = !running;
  write('validation-banner', running
    ? guidance(session.lastValidation?.message, 'Listening for signal updates…')
    : 'Sensing is off. Start a session to see live traces.');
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
  state.snapshot = snap;
  renderSession(snap.session, snap.sdk);
  renderConsent(snap.consent);
  renderEvaluation(granted ? snap.evaluation : null, granted ? snap.session?.waveforms : null);
  applyTheme(snap.evaluation, granted, snap.session?.running);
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

// Consent is required for every sensing action, including replay and readiness.
const modal = $('consent-modal');
function openConsentModal(trigger) {
  state.returnFocus = trigger;
  $('consent-form').reset();
  $('chk-telemetry').checked = Boolean(state.snapshot?.consent?.sdkTelemetryOptIn);
  write('consent-error', '');
  modal.showModal();
  modal.scrollTop = 0;
  $('chk-camera').focus({ preventScroll: true });
}

function ensureConsentOrPrompt(trigger) {
  if (state.snapshot?.consent?.granted) return true;
  openConsentModal(trigger);
  return false;
}

$('open-consent-btn').addEventListener('click', (event) => openConsentModal(event.currentTarget));
$('close-modal-btn').addEventListener('click', () => modal.close());
$('cancel-consent-btn').addEventListener('click', () => modal.close());
// Native Escape dispatches cancel followed by close, just like the buttons above.
modal.addEventListener('close', () => {
  const trigger = state.returnFocus;
  state.returnFocus = null;
  (trigger?.isConnected && !trigger.disabled ? trigger : $('open-consent-btn')).focus();
});

async function syncSnapshot(result) {
  if (result?.snapshot) renderSnapshot(result.snapshot);
  else renderSnapshot(await request('/api/state'));
}

$('consent-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('grant-consent-btn').disabled = true;
  try {
    const result = await apiPost('/api/consent/grant', {
      cameraAccess: $('chk-camera').checked,
      presageCloudInference: $('chk-processing').checked,
      adaptiveUiChanges: $('chk-ui').checked,
      nonMedicalAcknowledged: $('chk-nonmedical').checked,
      sdkTelemetryOptIn: $('chk-telemetry').checked,
    });
    await syncSnapshot(result);
    modal.close();
  } catch {
    write('consent-error', 'Could not confirm consent. Check the connection and try again.');
  } finally {
    $('grant-consent-btn').disabled = false;
  }
});

$('wipe-btn').addEventListener('click', async () => {
  stopPacerLoop();
  resetBreak();
  try {
    const result = await apiPost('/api/consent/revoke', { reason: 'user_clicked_wipe_button' });
    await syncSnapshot(result);
    $('open-consent-btn').focus();
  } catch {
    write('connection-status', 'Could not verify the memory wipe. Check the connection and try again.');
  }
});

async function startSession(button, body) {
  if (!ensureConsentOrPrompt(button)) return;
  write('readiness-output', '');
  const session = state.snapshot.session;
  try {
    if (body.mode === 'demo' && session?.running && session.mode === 'demo') {
      try {
        await apiPost('/api/demo/scenario', { scenario: body.scenario });
        return;
      } catch (error) {
        if (![404, 405, 409].includes(error.status)) throw error;
      }
    }
    await apiPost('/api/session/start', body);
  } catch {
    write('readiness-output', body.mode === 'demo' ? 'Could not start replay. Check the session and try again.'
      : 'Could not start sensing. Check device readiness and the selected input.');
  }
}

$('start-live-btn').addEventListener('click', (event) => startSession(event.currentTarget, { mode: 'live' }));
$('start-file-btn').addEventListener('click', (event) => {
  const videoPath = $('video-path-input').value.trim();
  if (!videoPath) {
    write('readiness-output', 'Enter the path to a local video file.');
    $('video-path-input').focus();
    return;
  }
  startSession(event.currentTarget, { mode: 'file', videoPath });
});
document.querySelectorAll('.scenario-btn').forEach((button) => {
  button.addEventListener('click', () => startSession(button, {
    mode: 'demo', scenario: button.dataset.scenario, intervalMs: 1000,
  }));
});

$('check-readiness-btn').addEventListener('click', async (event) => {
  if (!ensureConsentOrPrompt(event.currentTarget)) return;
  write('readiness-output', 'Checking device readiness…');
  try {
    const { readiness } = await apiPost('/api/session/readiness');
    const verdict = guidance(readiness.verdict, 'Check complete').toUpperCase();
    write('readiness-output', verdict + ' · ' + guidance(readiness.reason, 'Review the camera and server setup.'));
  } catch {
    write('readiness-output', 'Device check unavailable. Check your connection and camera permissions.');
  }
});

$('stop-session-btn').addEventListener('click', async () => {
  try {
    await apiPost('/api/session/stop');
    stopPacerLoop();
    write('readiness-output', 'Session stopped.');
  } catch {
    write('readiness-output', 'Unable to confirm that sensing stopped. Try again or revoke consent.');
  }
});

async function updatePreference(body, outputId) {
  write(outputId, '');
  try {
    const result = await apiPost('/api/preferences', body);
    await syncSnapshot(result);
  } catch {
    if (state.snapshot) renderSnapshot(state.snapshot);
    write(outputId, 'Could not update the preference. Please try again.');
  }
}
$('dark-guard-toggle').addEventListener('change', (event) => {
  updatePreference({ darkSensoryGuard: event.target.checked }, 'preference-status');
});
$('pacer-pattern-select').addEventListener('change', async (event) => {
  const active = state.pacer && state.pacer.pausedAt == null;
  stopPacerLoop();
  await updatePreference({ pacerPatternId: event.target.value }, 'pacer-status');
  if (active && !state.pacer) startPacerLoop();
});

function connectEvents() {
  const events = new EventSource('/api/events');
  events.addEventListener('state', (event) => {
    renderSnapshot(JSON.parse(event.data));
    write('connection-status', '');
  });
  events.addEventListener('sample', (event) => {
    const payload = JSON.parse(event.data);
    const session = { ...payload.session, waveforms: payload.waveforms ?? payload.session?.waveforms };
    renderSnapshot({
      ...state.snapshot,
      session,
      consent: payload.consent ?? state.snapshot?.consent,
      evaluation: payload.evaluation,
    });
  });
  events.addEventListener('validation', (event) => {
    if (state.snapshot?.session?.running) {
      write('validation-banner', guidance(JSON.parse(event.data).message, 'Checking signal quality…'));
    }
  });
  events.addEventListener('consentWiped', (event) => {
    renderSnapshot(JSON.parse(event.data).snapshot);
  });
  events.addEventListener('sdkError', () => {
    write('readiness-output', 'Signal processing stopped responding. Check device readiness before restarting.');
  });
  events.addEventListener('error', async () => {
    write('connection-status', 'Signal updates interrupted. Reconnecting…');
    try {
      await request('/api/health');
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
  try {
    await syncSnapshot();
  } catch {
    write('connection-status', 'Unable to load the dashboard. Waiting for a connection…');
  }
  connectEvents();
})();
