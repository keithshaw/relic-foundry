(function (global) {
  'use strict';

  const RFNS = (global.RF = global.RF || {});

  if (!RFNS.echo) RFNS.echo = {};  // <-- CRITICAL


  RFNS.echo.applyState = function (state) {
    if (!state) return;
    echoXP = state.echoXP ?? echoXP;
    echoLevel = state.echoLevel ?? echoLevel;
    echoThreshold = state.echoThreshold ?? echoThreshold;

    global.currentDepth = echoLevel;
  };

  // ============================================================
  // RELEVANT TUNING DIALS
  // ============================================================
  const TUNING = {
    // --- Debug ---
    DEBUG: false,

    // --- Curve baseline ---
    START_THRESHOLD: 250,       // stable across resets/ascends
    BASE_GROWTH: 1.29,
    BASE_ADD: 5,

    // Early threshold tax to slow 1–10 without harming 20–40 pacing.
    // Each entry applies when nextLevel <= maxLevel.
    EARLY_THRESHOLD_STEPS: [
      { maxLevel: 5,  growth: 2.0, add: 10 }
      // 21+ falls back to BASE_GROWTH/BASE_ADD
    ],

    // --- XP source shaping ---
    // Scrap dominates 0–5; we intentionally damp early scrap XP.
    // Multiplier depends on CURRENT echoLevel at time of award.
    SCRAP_LEVEL_MULTS: [
      { maxLevel: 5,  mult: 0.55 }
    ],

    // Optional global per-source multipliers if you ever want them.
    // Keep these at 1 unless you are intentionally shifting economy.
    SOURCE_BASE_MULT: {
      scrap: .8,
      combat: 1.0,
      other: 1.0,
      generic: 1.0
    },

    // --- Roll snowball control ---
    // The old system effectively gave +1 roll per level forever.
    // This makes early levels feel like a slot machine turbo.
    //
    // Rule: returns how many rolls a *single* newLevel should grant.
    // (Sum across levels gained in one addXP call.)
    EXTRA_ROLL_RULES: [
      { maxLevel: 5,  perLevel: 20 },      // no free roll spam early
      { maxLevel: 10, perLevel: 50 },    // ~1 roll per 2 levels
      { maxLevel: 20, perLevel: 20 }    // gentle ramp
      // 21+ -> 1 roll per level (classic feel returns)
    ]
  };

  // Expose read-only tuning for quick inspection in console
  RFNS.echoTuning = TUNING;

  // ============================================================
  // STATE
  // ============================================================
  let echoXP = 0;
  let echoLevel = 0;
  let echoThreshold = TUNING.START_THRESHOLD;

  // Telemetry / meta for future systems (skill tree, UI, balance)
  let totalXP = 0;
  let totalXPFromScrap = 0;
  let totalXPFromCombat = 0;
  let totalXPFromOther = 0;
  let totalResets = 0;

  // ============================================================
  // HELPERS
  // ============================================================
  // Add this helper function within the (function(global) { ... })(window); scope:
function toSave() {
  return {
    echoXP,
    echoLevel,
    echoThreshold,
    totalXP,
    totalXPFromScrap,
    totalXPFromCombat,
    totalXPFromOther,
    totalResets
  };
}
// Add this helper function within the (function(global) { ... })(window); scope:
function fromSave(data) {
  if (!data || typeof data !== 'object') return;

  echoXP = data.echoXP || 0;
  echoLevel = data.echoLevel || 0;
  
  // NOTE: Recomputing the threshold on load is safer than trusting the saved threshold,
  // especially if the tuning (TUNING.START_THRESHOLD) ever changes, but for stability, 
  // we will load it directly and fall back to the START_THRESHOLD.
  echoThreshold = data.echoThreshold || TUNING.START_THRESHOLD; 

  // Telemetry/Meta state (important for Respec/Prestige calculations)
  totalXP = data.totalXP || 0;
  totalXPFromScrap = data.totalXPFromScrap || 0;
  totalXPFromCombat = data.totalXPFromCombat || 0;
  totalXPFromOther = data.totalXPFromOther || 0;
  totalResets = data.totalResets || 0;
  
  dbg('Loaded State', { echoLevel, echoXP, echoThreshold });
}
  function normalizeXPContext(ctx) {
    let source = 'generic';
    let logFn = null;

    if (typeof ctx === 'string') {
      source = ctx;
    } else if (ctx && typeof ctx === 'object') {
      if (typeof ctx.source === 'string') source = ctx.source;
      if (typeof ctx.logFn === 'function') logFn = ctx.logFn;
    }

    return { source, logFn };
  }

  function getEarlyThresholdStep(nextLevel) {
    for (let i = 0; i < TUNING.EARLY_THRESHOLD_STEPS.length; i++) {
      const s = TUNING.EARLY_THRESHOLD_STEPS[i];
      if (nextLevel <= s.maxLevel) return s;
    }
    return null;
  }

  function computeNextThreshold(currentThreshold, nextLevel) {
    const step = getEarlyThresholdStep(nextLevel);
    const growth = step ? step.growth : TUNING.BASE_GROWTH;
    const add = step ? step.add : TUNING.BASE_ADD;
    return Math.floor(currentThreshold * growth) + add;
  }

  function getScrapLevelMult(currentLevel) {
    for (let i = 0; i < TUNING.SCRAP_LEVEL_MULTS.length; i++) {
      const s = TUNING.SCRAP_LEVEL_MULTS[i];
      if (currentLevel <= s.maxLevel) return s.mult;
    }
    return 1.0;
  }

  function computeSourceMultiplier(source) {
    const base = (TUNING.SOURCE_BASE_MULT[source] ?? 1.0);

    if (source === 'scrap') {
      // Damp early scrap-triggered snowball (your main complaint)
      return base * getScrapLevelMult(echoLevel);
    }

    return base;
  }

  function getExtraRollRate(newLevel) {
    for (let i = 0; i < TUNING.EXTRA_ROLL_RULES.length; i++) {
      const r = TUNING.EXTRA_ROLL_RULES[i];
      if (newLevel <= r.maxLevel) return r.perLevel;
    }
    return 1; // classic late-game behavior
  }

  // Accumulate fractional roll rates safely.
  // Example: perLevel 0.5 across 2 levels -> 1 roll.
  function computeExtraRollsForLevelUps(levels) {
    let rollsFloat = 0;
    for (let i = 0; i < levels.length; i++) {
      rollsFloat += getExtraRollRate(levels[i]);
    }
    return Math.floor(rollsFloat);
  }

  function dbg(...args) {
    if (!TUNING.DEBUG || !global.console) return;
    global.console.log('[RF Echo]', ...args);
  }

  // ============================================================
  // CORE API
  // ============================================================
  function getState() {
    return {
      echoXP,
      echoLevel,
      echoThreshold,

      // Aliases so other systems can treat this as "depth"
      rankDepth: echoLevel,
      depth: echoLevel,

      // Extra telemetry (safe to ignore)
      totals: {
        totalXP,
        totalXPFromScrap,
        totalXPFromCombat,
        totalXPFromOther,
        totalResets
      }
    };
  }

  function reset() {
    // IMPORTANT: Do NOT alter baseline curve on reset/ascend.
    echoXP = 0;
    echoLevel = 0;
    echoThreshold = TUNING.START_THRESHOLD;

    totalXP = 0;
    totalXPFromScrap = 0;
    totalXPFromCombat = 0;
    totalXPFromOther = 0;
    totalResets++;

    dbg('Reset', { echoThreshold });
  }

  /**
   * Adds Echo XP and handles level-ups.
   *
   * @param {number} amount
   * @param {string|Object} [ctx]
   *   - 'scrap' | 'combat' | 'other'
   *   - { source?: string, logFn?: (msg:string)=>void }
   *
   * Returns:
   *  - echoXP, echoLevel, echoThreshold
   *  - extraRolls (kept for compatibility)
   */
  function addXP(amount, ctx) {
    if (!amount) {
      return { echoXP, echoLevel, echoThreshold, extraRolls: 0 };
    }

    let v = Number(amount);
    if (!Number.isFinite(v) || v <= 0) {
      return { echoXP, echoLevel, echoThreshold, extraRolls: 0 };
    }

    const { source, logFn } = normalizeXPContext(ctx);

    // Shape XP by source + early-level rules.
    const sourceMult = computeSourceMultiplier(source);
    const awarded = Math.max(0, Math.round(v * sourceMult));

    // Track awarded XP (not raw) so telemetry matches real progression.
    echoXP += awarded;
    totalXP += awarded;

    if (source === 'scrap') totalXPFromScrap += awarded;
    else if (source === 'combat') totalXPFromCombat += awarded;
    else totalXPFromOther += awarded;

    let levelsGained = 0;
    const gainedLevels = [];

    // Level-up loop:
    // - threshold growth is piecewise early, then stable.
    // - extraRolls are computed AFTER we know which levels we gained.
    while (echoXP >= echoThreshold) {
      echoXP -= echoThreshold;

      const nextLevel = echoLevel + 1;
      echoLevel = nextLevel;
      levelsGained++;
      gainedLevels.push(nextLevel);

      echoThreshold = computeNextThreshold(echoThreshold, nextLevel);

      // Hook point for prestige trigger UI
      if (echoLevel === 25) {
        // show prestige view, etc.
      }
    }
    // After leveling loop finishes:
    if (levelsGained > 0) {
      // Generic: summarize level gains (no spam)
      const first = gainedLevels[0];
      const last = gainedLevels[gainedLevels.length - 1];

      RFNS.toast?.({
        title: levelsGained === 1 ? `Level up! Echo ${last}` : `Level up! Echo ${first} → ${last}`,
        body: `+${levelsGained} level${levelsGained === 1 ? '' : 's'}`,
        type: 'rare',
        duration: 1600
      });

      // Special milestone: unlock ascension at 25
      if (gainedLevels.includes(25)) {
        RFNS.toast?.({
          title: 'Ascension unlocked',
          body: 'You can Ascend at Echo 25.',
          type: 'legendary',
          duration: 3200
        });
      }
    }

    // Compute anti-snowball extra rolls based on *levels gained*.
    const extraRolls = levelsGained > 0
      ? computeExtraRollsForLevelUps(gainedLevels)
      : 0;

    if (levelsGained > 0) {
      dbg('XP Award', {
        source,
        raw: v,
        sourceMult,
        awarded,
        levelsGained,
        gainedLevels,
        extraRolls,
        newLevel: echoLevel,
        newThreshold: echoThreshold
      });

      if (typeof logFn === 'function') {
        logFn(
          `Echo deepens to ${echoLevel}. Threshold now ${echoThreshold}. (+${levelsGained} level${levelsGained > 1 ? 's' : ''})`
        );
      }
    }
    // echoLevel = 30;
    // echoXP = 0;

    return {
      echoXP,
      echoLevel,
      echoThreshold,
      extraRolls
    };
  }

  // PURE helper: how much XP *should* this item give when scrapped?
  // This is intentionally conservative now to reduce early roll→scrap→XP loops.
  function xpFromItem(item) {
    if (!item) return 0;

    let base = 1;
    if (item.rarity === 'rare') base += 1;
    if (item.rarity === 'legendary') base += 3;

    const total = typeof item.total === 'number' ? item.total : 0;

    // Dial that directly affects early scrap power.
    // Higher divisor = less XP from raw stats.
    const STAT_BONUS_DIV = 14; // try 12–16
    const statBonus = Math.floor(total / STAT_BONUS_DIV);

    return base + statBonus;
  }

  RFNS.echo = {
    getState,
    reset,
    addXP,
    xpFromItem,
    toSave,
    fromSave
  };
})(window);
