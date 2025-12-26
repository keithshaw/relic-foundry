// helpers/rf-runstats.js
(function (global) {
  'use strict';

  const RFNS = (global.RF = global.RF || {});
  const d = global.document;

  // ----------------------------------------------------------
  // Config
  // ----------------------------------------------------------
  const SAVE_KEY = 'runStats';
  const VERSION = 1;

  // Your confirm button id is VERY likely this (based on your project),
  // but we keep a small fallback list.
  const ASCEND_CONFIRM_IDS = [
    'btn-pres-confirm',
    'btn-prestige-confirm',
    'btn-ascend-confirm'
  ];

  // Debug toggle
  const DEBUG = false;
  function log(...args) {
    if (!DEBUG) return;
    try { console.log('[runStats]', ...args); } catch (e) {}
  }

  // ----------------------------------------------------------
  // State
  // ----------------------------------------------------------
  function blankTotals() {
    return {
      runs: 0,
      timeSec: 0,
      bestDepth: 0,
      duels: 0,
      wins: 0,
      losses: 0,
      rollsSpent: 0,
      itemsRolled: 0,
      itemsScrapped: 0,
      legendaries: 0
    };
  }

  const state = {
    v: VERSION,
    all: blankTotals(),
    current: {
      id: 1,
      startTs: Date.now(),
      timeSecSaved: 0,
      bestDepth: 0,
      duels: 0,
      wins: 0,
      losses: 0,
      rollsSpent: 0,
      itemsRolled: 0,
      itemsScrapped: 0,
      legendaries: 0
    }
  };

  function clampInt(n) {
    const v = Number.isFinite(n) ? n : 0;
    return Math.max(0, Math.floor(v));
  }

  function getTopbar() {
    return RFNS.topbar || null;
  }

  function nowRunTimeSec() {
    const topbar = getTopbar();
    if (topbar && typeof topbar.getRunTimeSeconds === 'function') {
      return clampInt(topbar.getRunTimeSeconds());
    }
    return clampInt((Date.now() - (state.current.startTs || Date.now())) / 1000);
  }

  function syncBestDepthFromLive() {
    const ds = RFNS.duelStats || {};
    const bd = clampInt(ds.bestDepthWin || ds.bestDepth || 0);

    state.current.bestDepth = Math.max(clampInt(state.current.bestDepth), bd);
    state.all.bestDepth = Math.max(clampInt(state.all.bestDepth), bd);
  }

  // ----------------------------------------------------------
  // Lifecycle
  // ----------------------------------------------------------
  function ensureRunStartedOnce(reason) {
    // If player has never recorded a run, bootstrap one.
    // Runs are defined ascension→ascension, but we need a "current run"
    // even before the first ascension.
    if (ensureRunStartedOnce.__done) return;
    ensureRunStartedOnce.__done = true;

    if (!state.all.runs || state.all.runs <= 0) {
      startRun(reason || 'bootstrap');
    } else {
      log('bootstrap skipped (runs already exist):', state.all.runs);
    }
  }

  function startRun(reason) {
    state.all.runs = clampInt(state.all.runs) + 1;

    state.current = {
      id: clampInt(state.current.id || 0) + 1,
      startTs: Date.now(),
      timeSecSaved: 0,
      bestDepth: 0,
      duels: 0,
      wins: 0,
      losses: 0,
      rollsSpent: 0,
      itemsRolled: 0,
      itemsScrapped: 0,
      legendaries: 0
    };

    // Optional: restart the timer if your topbar supports it.
    const topbar = getTopbar();
    if (topbar && typeof topbar.startRunTimer === 'function') {
      topbar.startRunTimer();
    }

    // log('startRun:', reason || '');
  }

  function endRun(reason) {
    const t = nowRunTimeSec();
    state.current.timeSecSaved = t;

    syncBestDepthFromLive();

    state.all.timeSec += clampInt(t);
    state.all.duels += clampInt(state.current.duels);
    state.all.wins += clampInt(state.current.wins);
    state.all.losses += clampInt(state.current.losses);
    state.all.rollsSpent += clampInt(state.current.rollsSpent);
    state.all.itemsRolled += clampInt(state.current.itemsRolled);
    state.all.itemsScrapped += clampInt(state.current.itemsScrapped);
    state.all.legendaries += clampInt(state.current.legendaries);

    log('endRun:', reason || '', { timeSec: t });
  }

  // ----------------------------------------------------------
  // Instrumentation (call from anywhere later)
  // ----------------------------------------------------------
  function inc(key, amt) {
    const a = clampInt(amt == null ? 1 : amt);
    if (!state.current || typeof state.current !== 'object') return;
    if (!(key in state.current)) return;
    state.current[key] = clampInt(state.current[key]) + a;
  }

  function setMax(key, val) {
    const v = clampInt(val);
    if (!state.current || typeof state.current !== 'object') return;
    if (!(key in state.current)) return;
    state.current[key] = Math.max(clampInt(state.current[key]), v);
  }

  // ----------------------------------------------------------
  // UI ViewModel (used by rf-render modal)
  // ----------------------------------------------------------
  function getViewModel() {
    syncBestDepthFromLive();
    return {
      current: {
        runs: 1,
        timeSec: nowRunTimeSec(),
        bestDepth: clampInt(state.current.bestDepth),
        duels: clampInt(state.current.duels),
        wins: clampInt(state.current.wins),
        losses: clampInt(state.current.losses),
        rollsSpent: clampInt(state.current.rollsSpent),
        itemsRolled: clampInt(state.current.itemsRolled),
        itemsScrapped: clampInt(state.current.itemsScrapped),
        legendaries: clampInt(state.current.legendaries)
      },
      all: {
        runs: clampInt(state.all.runs),
        timeSec: clampInt(state.all.timeSec),
        bestDepth: clampInt(state.all.bestDepth),
        duels: clampInt(state.all.duels),
        wins: clampInt(state.all.wins),
        losses: clampInt(state.all.losses),
        rollsSpent: clampInt(state.all.rollsSpent),
        itemsRolled: clampInt(state.all.itemsRolled),
        itemsScrapped: clampInt(state.all.itemsScrapped),
        legendaries: clampInt(state.all.legendaries)
      }
    };
  }

  // ----------------------------------------------------------
  // Save contract (rf-save auto-discovery)
  // ----------------------------------------------------------
  function toSave() {
    state.current.timeSecSaved = nowRunTimeSec();
    return {
      v: VERSION,
      all: state.all,
      current: state.current
    };
  }

  function fromSave(data) {
    if (!data || typeof data !== 'object') return;

    if (data.all && typeof data.all === 'object') {
      state.all = Object.assign(blankTotals(), data.all);
    }
    if (data.current && typeof data.current === 'object') {
      state.current = Object.assign(
        {
          id: 1,
          startTs: Date.now(),
          timeSecSaved: 0,
          bestDepth: 0,
          duels: 0,
          wins: 0,
          losses: 0,
          rollsSpent: 0,
          itemsRolled: 0,
          itemsScrapped: 0,
          legendaries: 0
        },
        data.current
      );
    }

    // Restore timer baseline if supported
    const topbar = getTopbar();
    if (topbar && typeof topbar.restoreRunTimerFromElapsed === 'function') {
      topbar.restoreRunTimerFromElapsed(clampInt(state.current.timeSecSaved));
    }

    // log('fromSave ok');
  }

  function hardReset() {
    state.all = blankTotals();
    state.current = {
      id: 1,
      startTs: Date.now(),
      timeSecSaved: 0,
      bestDepth: 0,
      duels: 0,
      wins: 0,
      losses: 0,
      rollsSpent: 0,
      itemsRolled: 0,
      itemsScrapped: 0,
      legendaries: 0
    };
    ensureRunStartedOnce.__done = false;
    log('hardReset');
  }

  // ----------------------------------------------------------
  // Wiring (no rf-game.js edits)
  // ----------------------------------------------------------
  function findFirstByIds(ids) {
    for (let i = 0; i < ids.length; i++) {
      const el = d.getElementById(ids[i]);
      if (el) return el;
    }
    return null;
  }

  function wireAscendConfirm() {
    const btn = findFirstByIds(ASCEND_CONFIRM_IDS);
    if (!btn || btn.__rf_runStatsWired) return false;
    btn.__rf_runStatsWired = true;

    // Capture phase: snapshot time BEFORE game resets anything
    btn.addEventListener(
      'click',
      () => {
        endRun('ascension');
        startRun('post-ascension');
      },
      { capture: true }
    );

    // log('wired ascend confirm:', btn.id);
    return true;
  }

  function wireRuntimeClick() {
    const topbar = getTopbar();
    const render = RFNS.render;

    if (!topbar || !render) return false;
    if (typeof topbar.setRuntimeClickable !== 'function') return false;
    if (typeof topbar.onRuntimeClick !== 'function') return false;
    if (typeof render.openRunStatsModal !== 'function') return false;

    if (wireRuntimeClick.__done) return true;
    wireRuntimeClick.__done = true;

    topbar.setRuntimeClickable(true);
    topbar.onRuntimeClick(() => render.openRunStatsModal());

    log('runtime click wired');
    return true;
  }

  function wireKeyboardFallback() {
    if (wireKeyboardFallback.__done) return;
    wireKeyboardFallback.__done = true;

    global.addEventListener('keydown', (e) => {
      // Don't hijack typing
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      // Press "r" to open runstats
      if (e.key === 'r' || e.key === 'R') {
        if (RFNS.render && typeof RFNS.render.openRunStatsModal === 'function') {
          RFNS.render.openRunStatsModal();
        }
      }
    });

    // log('keyboard fallback wired (R opens stats)');
  }

  function wireHardClearReset() {
    if (wireHardClearReset.__done) return;
    wireHardClearReset.__done = true;

    global.addEventListener('rf:clearSave', (e) => {
      const hard = !!(e && e.detail && e.detail.hard);
      if (hard) hardReset();
    });

    // log('rf:clearSave listener wired');
  }

  function bootWireLoop() {
    let tries = 0;
    const maxTries = 400; // ~40s at 100ms

    const t = global.setInterval(() => {
      tries++;

      // Always ensure at least one "current run" exists early
      ensureRunStartedOnce('boot');

      // UI + lifecycle hooks
      wireRuntimeClick();
      wireAscendConfirm();
      wireKeyboardFallback();
      wireHardClearReset();

      // stop once the important hooks are wired
      const ok = !!wireRuntimeClick.__done && (wireAscendConfirm() || !!findFirstByIds(ASCEND_CONFIRM_IDS));

      if ((ok && tries > 10) || tries >= maxTries) {
        global.clearInterval(t);
        // log('wire loop done', { tries, ok });
      }
    }, 100);
  }

  // ----------------------------------------------------------
  // Export module
  // ----------------------------------------------------------
  RFNS.runStats = {
    saveKey: SAVE_KEY,
    toSave,
    fromSave,

    startRun,
    endRun,
    hardReset,

    inc,
    setMax,

    getViewModel
  };
// ----------------------------------------------------------
// Explicit save registration (avoids one-time auto-discovery trap)
// ----------------------------------------------------------
(function registerWithSave() {
  const save = RFNS.save;
  if (!save || typeof save.register !== 'function') return;

  // Avoid double-register across hot reloads
  if (registerWithSave.__done) return;
  registerWithSave.__done = true;

  save.register(
    SAVE_KEY,
    () => RFNS.runStats && typeof RFNS.runStats.toSave === 'function' ? RFNS.runStats.toSave() : undefined,
    (data) => { if (RFNS.runStats && typeof RFNS.runStats.fromSave === 'function') RFNS.runStats.fromSave(data); },
    { priority: 2, optional: true }
  );

  try { console.log('[runStats] registered with RF.save'); } catch (_) {}
})();

  bootWireLoop();
})(window);
