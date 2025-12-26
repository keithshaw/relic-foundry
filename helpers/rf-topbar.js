// rf-topbar.js
// Relic Foundry – global top bar controller
// Exposes RF.topbar with setter methods the game layer can call.
//
// Depends on the DOM structure:
//   #topbar-depth
//   #topbar-rolls
//   #topbar-echo
//   #label-orbs
//   #topbar-orb-charge
//   #topbar-stats
//
// Each setter clamps to sane integers and triggers a subtle
// pulse animation when the value actually changes.

(function (global) {
  'use strict';

  const d = global.document;
  const RFNS = (global.RF = global.RF || {});

  // Value spans
  const depthEl = d.getElementById('topbar-depth');
  const rollsEl = d.getElementById('topbar-rolls');
  const echoEl = d.getElementById('topbar-echo');
  const orbsEl = d.getElementById('label-orbs');
  const chargeEl = d.getElementById('topbar-orb-charge');
  const statsEl = d.getElementById('topbar-stats');
  const runtimeEl = d.getElementById('topbar-runtime'); // NEW


  // Remember last rendered values so we only animate on change
  const last = {
    depth: null,
    rolls: null,
    echo: null,
    orbs: null,
    charge: null,
    stats: null,
    runtime: null          // NEW

  };
  function setRuntimeClickable(enabled) {
    setChipClickable(runtimeEl, enabled);
  }
  function onRuntimeClick(handler) {
    onChipClick(runtimeEl, handler);
  }

  // Compact number formatter: 1k, 10k, 1.5m, 2b, etc.
  function formatNumberShort(v) {
    if (v == null || !Number.isFinite(v)) return '0';
    const n = Math.floor(Math.max(0, v));

    if (n < 1000) return String(n);

    if (n < 1_000_000) {
      const val = n / 1_000; // thousands
      return (val % 1 === 0 ? val.toFixed(0) : val.toFixed(1)) + 'k';
    }

    if (n < 1_000_000_000) {
      const val = n / 1_000_000; // millions
      return (val % 1 === 0 ? val.toFixed(0) : val.toFixed(1)) + 'm';
    }

    const val = n / 1_000_000_000; // billions
    return (val % 1 === 0 ? val.toFixed(0) : val.toFixed(1)) + 'b';
  }

  // Backwards compat alias if you ever referenced formatRolls somewhere else
  function formatRolls(v) {
    return formatNumberShort(v);
  }

  // Generic “update + pulse” helper
  function updatePill(valueEl, newText, key) {
    if (!valueEl) return;

    // No-op if nothing changed
    if (last[key] === newText) return;
    last[key] = newText;

    valueEl.textContent = newText;

    const chip = valueEl.closest('.topbar-chip');
    if (!chip) return;

    // Restart CSS animation by toggling the class
    chip.classList.remove('topbar-chip--changed');
    // Force reflow so the animation can replay
    // eslint-disable-next-line no-unused-expressions
    chip.offsetWidth;
    chip.classList.add('topbar-chip--changed');
  }

  // -----------------------------
  // Public API – all clamped/rounded
  // -----------------------------

  function setDepth(depth) {
    const v = Math.max(0, Math.floor(depth || 0));
    updatePill(depthEl, String(v), 'depth');
  }

  function setRolls(rolls) {
    const v = Math.max(0, Math.floor(rolls || 0));
    const text = formatNumberShort(v);
    updatePill(rollsEl, text, 'rolls');
  }

  function setOrbs(count) {
    const v = Math.max(0, Math.floor(count || 0));
    const text = formatNumberShort(v);   // <-- now compact
    updatePill(orbsEl, text, 'orbs');
  }


  // echoCurrent / echoCap are both integers, rendered as "X/Y" → now "%".
  function setEcho(echoCurrent, echoCap) {
    const cur = Math.max(0, Math.floor(echoCurrent || 0));
    const cap = Math.max(1, Math.floor(echoCap || 1));
    const text = Math.round((cur / cap) * 100) + '%';
    updatePill(echoEl, text, 'echo');
  }


  let lastChargeValue = 0;       // last seen % (0–100)
  let chargeGainEvents = [];     // { t, delta } for last 5s

  function setCharge(pct) {
    let v = typeof pct === 'number' ? pct : 0;
    if (!Number.isFinite(v)) v = 0;
    v = Math.max(0, Math.min(100, Math.round(v)));

    const now =
      (global.performance && global.performance.now
        ? global.performance.now()
        : Date.now()) / 1000; // seconds

    // Track ALL positive charge gain
    const delta = Math.max(0, v - lastChargeValue); // only count gains, ignore spends
    if (delta > 0) {
      chargeGainEvents.push({ t: now, delta }); // delta is in "percent points" (0–100 scale)
    }
    lastChargeValue = v;

    // Keep only events from the last 60 seconds
    const cutoff = now - 60;
    chargeGainEvents = chargeGainEvents.filter((e) => e.t >= cutoff);

    // Sum total gain over the last 5s (on 0–100 scale)
    const totalDelta = chargeGainEvents.reduce((sum, e) => sum + e.delta, 0);

    // Convert to "full bars per second"
    // 100% gain = 1 full bar.
    const barsGainedInWindow = totalDelta / 100;
    const rate = barsGainedInWindow / 60; // per second

    // Format: e.g. "0.40/s"
    const label = rate > 0 ? rate.toFixed(2) + '/s' : '0/s';

    updatePill(chargeEl, label, 'charge');
  }

  // Effective loadout total
  function setStats(total) {
    const v = Math.max(0, Math.floor(total || 0));
    updatePill(statsEl, String(v), 'stats');
  }
  // -----------------------------
  // Run timer (HH:MM:SS since run start)
  // -----------------------------

  let runStartMs = null;
  let runTimerRaf = null;

  function formatRunTime(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds || 0));

    const hours = Math.floor(s / 3600);
    const minutes = Math.floor((s % 3600) / 60);
    const seconds = s % 60;

    const hh = String(hours).padStart(2, '0');
    const mm = String(minutes).padStart(2, '0');
    const ss = String(seconds).padStart(2, '0');

    return `${hh}:${mm}:${ss}`;
  }

  function setRuntimeLabel(text) {
    updatePill(runtimeEl, text, 'runtime');
  }

  function tickRunTimer() {
    if (runStartMs == null) return;

    const now = Date.now();
    const elapsedSec = Math.floor((now - runStartMs) / 1000);
    const label = formatRunTime(elapsedSec);
    setRuntimeLabel(label);

    runTimerRaf = global.requestAnimationFrame(tickRunTimer);
  }

  function startRunTimer() {
    // Reset baseline to "now" and restart the loop
    runStartMs = Date.now();

    // Immediately show 00:00:00 (or 00:00:01 after first tick, if you prefer)
    setRuntimeLabel('00:00:00');

    if (runTimerRaf != null) {
      global.cancelAnimationFrame(runTimerRaf);
      runTimerRaf = null;
    }

    runTimerRaf = global.requestAnimationFrame(tickRunTimer);
  }

  function stopRunTimer() {
    runStartMs = null;
    if (runTimerRaf != null) {
      global.cancelAnimationFrame(runTimerRaf);
      runTimerRaf = null;
    }
  }
  function getRunTimeSeconds() {
    if (runStartMs == null) return 0;
    return Math.floor((Date.now() - runStartMs) / 1000);
  }

  function restoreRunTimerFromElapsed(seconds) {
    const s = Math.max(0, Math.floor(seconds || 0));

    // Rebuild runStartMs so the timer "continues" from where it left off
    runStartMs = Date.now() - s * 1000;

    // Render immediately
    const label = formatRunTime(s);
    setRuntimeLabel(label);

    // Restart the ticking loop
    if (runTimerRaf != null) {
      global.cancelAnimationFrame(runTimerRaf);
      runTimerRaf = null;
    }
    runTimerRaf = global.requestAnimationFrame(tickRunTimer);
  }

  // -----------------------------
  // Generic clickable helpers
  // -----------------------------

function setChipClickable(valueEl, enabled) {
  if (!valueEl) return;
  const chip = valueEl.closest('.topbar-chip');
  if (!chip) return;

  const on = !!enabled;

  chip.classList.toggle('topbar-chip--link', on);

  if (on) {
    chip.setAttribute('role', 'button');
    chip.setAttribute('tabindex', '0');

    // 🔽 NEW: ensure clicks actually reach the chip
    chip.style.pointerEvents = 'auto';
    valueEl.style.pointerEvents = 'auto';
    valueEl.style.cursor = 'pointer';
  } else {
    chip.removeAttribute('role');
    chip.removeAttribute('tabindex');

    // restore original behavior
    valueEl.style.pointerEvents = '';
    valueEl.style.cursor = '';
  }
}


  function onChipClick(valueEl, handler) {
    if (!valueEl || typeof handler !== 'function') return;
    const chip = valueEl.closest('.topbar-chip') || valueEl;

    chip.addEventListener('click', handler);
    chip.addEventListener('keypress', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        handler(ev);
      }
    });
  }

  // -----------------------------
  // Echo pill (existing API, now using generic helpers)
  // -----------------------------

  function setEchoClickable(enabled) {
    setChipClickable(echoEl, enabled);
  }

  function onEchoClick(handler) {
    onChipClick(echoEl, handler);
  }

  // -----------------------------
  // New: per-chip click APIs
  // -----------------------------

  function setDepthClickable(enabled) {
    setChipClickable(depthEl, enabled);
  }
  function onDepthClick(handler) {
    onChipClick(depthEl, handler);
  }

  function setRollsClickable(enabled) {
    setChipClickable(rollsEl, enabled);
  }
  function onRollsClick(handler) {
    onChipClick(rollsEl, handler);
  }

  function setOrbsClickable(enabled) {
    setChipClickable(orbsEl, enabled);
  }
  function onOrbsClick(handler) {
    onChipClick(orbsEl, handler);
  }

  function setChargeClickable(enabled) {
    setChipClickable(chargeEl, enabled);
  }
  function onChargeClick(handler) {
    onChipClick(chargeEl, handler);
  }

  function setStatsClickable(enabled) {
    setChipClickable(statsEl, enabled);
  }
  function onStatsClick(handler) {
    onChipClick(statsEl, handler);
  }

  RFNS.topbar = {
    // values
    setDepth,
    setRolls,
    setEcho,
    setOrbs,
    setCharge,
    setStats,

    startRunTimer,   // NEW
    stopRunTimer, 
    getRunTimeSeconds,            // NEW
    restoreRunTimerFromElapsed, 
    setEchoClickable,
    onEchoClick,

    setDepthClickable,
    onDepthClick,
    setRollsClickable,
    onRollsClick,
    setOrbsClickable,
    onOrbsClick,
    setChargeClickable,
    onChargeClick,
    setStatsClickable,
    onStatsClick,
    formatNumberShort,
    setRuntimeClickable,
    onRuntimeClick
  };
})(window);
