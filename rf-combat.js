// rf-combat.js
// Relic Foundry — Combat Engine (v2 stat curve pass)
//
// PURPOSE:
// - Preserve existing combat loop + feel.
// - Redefine STR/DEX/AGI/INT → power so that:
//   * 0–1000 is a meaningful journey.
//   * soft-cap vs equal-level enemies lands later.
//   * pushing +1 to +5 levels stays a real goal.
// - Keep forging fantasy intact without early stat trivialization.
//
// EXTERNAL DIALS:
// - RF.combatTuning can override DEFAULT_TUNING (merged deeply).

(function (global) {
  'use strict';

  const RFNS = (global.RF = global.RF || {});
  const d = global.document;
  // Remember which meta rows are expanded across re-renders


  const metaRowOpenState = {
    hp: false,
    ap: false,
    crit: false,
    'crit-mult': false,
    hit: false,
    dmg: false
  };
  const META_GROUPS = {
    hp: ['hp', 'ap'],
    ap: ['hp', 'ap'],

    crit: ['crit', 'crit-mult'],
    'crit-mult': ['crit', 'crit-mult'],

    hit: ['hit', 'dmg'],
    dmg: ['hit', 'dmg']
  };
  // -----------------------------
  // Core helpers
  // -----------------------------
  const randInt =
    RFNS.randInt ||
    function (min, max) {
      return Math.floor(Math.random() * (max - min + 1)) + min;
    };

  const clamp =
    RFNS.clamp ||
    function (v, min, max) {
      return v < min ? min : v > max ? max : v;
    };

  // -----------------------------
  // Tuning
  // -----------------------------
  const DEFAULT_TUNING = {
    debug: {
      enabled: false,
      logProfiles: true,
      logOutcomeSummary: true
    },

    // Global pacing dial — scales HP for both sides.
    ttkMult: 5,

    // Safety limit for infinite loops.
    maxRounds: 16,

    // -------------------------
    // PLAYER — IDENTITY
    // -------------------------
    player: {
      // HP shaping
      baseHP: 50,
      hpPerStr: 4.5,
      hpPerInt: 2.2,

      // AP shaping
      baseAP: 1,
      apPerAgi: 20,
      apExp: 0.7,

      // Hit shaping (DEX vs enemy AGI)
      baseHit: 0.15,
      hitPerDexAgiDiff: 0.01, // supports linear backup formula (see playerHitChance)
      hitClampMin: 0.25,
      hitClampMax: 1.0,

      // Crit shaping
      baseCrit: 0.01,
      critPerInt: 0.0003,
      critClampMin: 0.02,
      critClampMax: 1.0,

      // Crit damage base multiplier
      critMultBase: 1.6
    },

    // -------------------------
    // ENEMY — SCALING & SHAPE
    // -------------------------
    enemy: {
      baseHP: 30,
      hpPerLevel: 7,
      rngLevelSpread: 5,

      statPerLevel: 1,

      // Stat weighting keeps archetypes consistent
      statWeights: {
        STR: 1.0,
        DEX: 0.9,
        AGI: 0.8,
        INT: 0.9
      },

      // HP contributions from enemy stats
      hpFromStr: 1,
      hpFromInt: 0.5,

      // AP curve
      apPerAgi: 40,
      apExp: 0.5,

      // Hit formula
      baseHit: 0.50,
      hitPerDexAgiDiff: 0.01,
      hitClampMin: 0.10,
      hitClampMax: 0.95,

      // Crit formula
      baseCrit: 0.05,
      critPerInt: 0.0002,
      critClampMin: 0.02,
      critClampMax: 0.40,

      // Crit damage base
      critMultBase: 1.40
    },

    // Boss push
    boss: {
      mult: 1.4
    },

    // XP rewards
    rewards: {
      xpPerLevel: 40,
      xpPerTotalDiv: 5,
      drawXpMin: 1,

      // Steep multipliers for “fight higher, level faster”.
      levelMultTiers: [
        { at: 45, mult: 6 },
        { at: 40, mult: 4 },
        { at: 35, mult: 3 },
        { at: 30, mult: 2 }
      ]
    }
  };

  // Merge external overrides without losing defaults.
  const T = (function mergeTuning() {
    const user = RFNS.combatTuning || {};
    const out = JSON.parse(JSON.stringify(DEFAULT_TUNING));

    function deepAssign(dst, src) {
      if (!src || typeof src !== 'object') return dst;
      Object.keys(src).forEach((k) => {
        const sv = src[k];
        const dv = dst[k];
        if (sv && typeof sv === 'object' && !Array.isArray(sv)) {
          dst[k] = deepAssign(dv && typeof dv === 'object' ? dv : {}, sv);
        } else {
          dst[k] = sv;
        }
      });
      return dst;
    }

    deepAssign(out, user);
    RFNS.combatTuning = out;
    return out;
  })();
// Meta shop – Echo Overclock: amplifies Paragon XP bonus (meta-rolls-3)
function getMetaEchoXPBonusMultiplier() {
  const ms = RFNS.metashop;
  if (!ms || typeof ms.getTotalBonusValue !== 'function') return 1;

  // meta-rolls-3 values: 0.01, 0.10, 0.50, 1.00, 10.00, etc.
  const total = ms.getTotalBonusValue('meta-rolls-3') || 0;
  return 1 + total; // 0.01 → 1.01× Paragon bonus, 1.0 → 2×, 10 → 11×, etc.
}

  // -----------------------------
  // Skill effect helpers
  // -----------------------------
  function hasSkillEffect(key) {
    const effects = RFNS.skillEffects || {};
    return !!(effects && effects[key]);
  }

  function getSkillEffectRank(key) {
    const effects = RFNS.skillEffects || {};
    if (!effects || effects[key] == null) return 0;

    const v = effects[key];
    if (v === true) return 1; // non-paragon node
    if (typeof v === 'number') return v; // paragon rank
    return 0;
  }

  // -----------------------------
  // Core math helpers
  // -----------------------------
  function computeAPFromAGI(agi, baseAp, perAgi, exp) {
    if (agi <= 0) return baseAp;
    const apRaw = agi / perAgi;
    let ap = baseAp + Math.pow(apRaw, exp);
    if (ap < 1) ap = 1;
    return ap;
  }

  // Deterministic enemy build for UI / previews (no RNG).
  function buildEnemyProfileNoRNG(depth, difficulty, isBoss) {
    const baseLevel = Math.max(1, depth);
    const enemyLevel = Math.max(1, Math.round(baseLevel));

    let levelForStats = Math.round(baseLevel * difficulty);
    if (isBoss) levelForStats = Math.round(levelForStats * T.boss.mult);

    let statMult;
    if (levelForStats <= 50) {
      // simple linear: stats ~ 40 × level
      statMult = levelForStats * 0.25;
    } else {
      // boom past 50: each extra level grows stronger
      statMult = levelForStats * 0.275;
    }

    const statBase = (5 + levelForStats * T.enemy.statPerLevel) * statMult;

    const STR = Math.round(statBase * T.enemy.statWeights.STR);
    const DEX = Math.round(statBase * T.enemy.statWeights.DEX);
    const AGI = Math.round(statBase * T.enemy.statWeights.AGI);
    const INT = Math.round(statBase * T.enemy.statWeights.INT);

    return {
      level: enemyLevel,
      levelForStats,
      STR,
      DEX,
      AGI,
      INT
    };
  }

  function buildEnemyProfile(depth, difficulty, isBoss) {
    const lvlNoise = randInt(0, T.enemy.rngLevelSpread);
    const baseLevel = Math.max(1, depth + lvlNoise);

    const enemyLevel = Math.max(1, Math.round(baseLevel));

    // levelForStats is the “true difficulty level”
    let levelForStats = Math.round(baseLevel * difficulty);
    if (isBoss) levelForStats = Math.round(levelForStats * T.boss.mult);

    let statMult;
    if (levelForStats <= 50) {
      statMult = levelForStats * 0.25;
    } else {
      statMult = levelForStats * 0.275;
    }

    const statBase = (5 + levelForStats * T.enemy.statPerLevel) * statMult;

    const STR = Math.round(statBase * T.enemy.statWeights.STR);
    const DEX = Math.round(statBase * T.enemy.statWeights.DEX);
    const AGI = Math.round(statBase * T.enemy.statWeights.AGI);
    const INT = Math.round(statBase * T.enemy.statWeights.INT);

    // Enemy HP scales with level + STR/INT shape
    let hp =
      T.enemy.baseHP +
      enemyLevel * T.enemy.hpPerLevel +
      STR * T.enemy.hpFromStr +
      INT * T.enemy.hpFromInt;

    // Enemy AP curve
    let ap = computeAPFromAGI(AGI, 1, T.enemy.apPerAgi, T.enemy.apExp);

    // Global pacing
    hp = Math.max(1, Math.round(hp * T.ttkMult));

    const enemy = {
      level: enemyLevel,
      levelForStats,
      STR,
      DEX,
      AGI,
      INT,
      maxHP: hp,
      hp,
      ap
    };

    if (T.debug.enabled && T.debug.logProfiles) {
      try {
        console.log('[RF Combat] Enemy profile', {
          depth,
          difficulty,
          isBoss: !!isBoss,
          enemyLevel,
          levelForStats,
          STR,
          DEX,
          AGI,
          INT,
          maxHP: hp,
          ap
        });
      } catch (_) {}
    }

    return enemy;
  }

  // -----------------------------
  // Hit / crit / damage helpers
  // -----------------------------
  function playerHitChance(player, enemy) {
    // Logistic curve: DEX vs enemy AGI
    const ratio = player.DEX / Math.max(1, enemy.AGI);
    let hit = 1 / (1 + Math.exp(-(ratio * 4 - 2)));
    // Add gear bonuses
    hit += (player.hitBonus || 0);

    return clamp(hit, T.player.hitClampMin, T.player.hitClampMax);
  }

  function enemyHitChance(player, enemy) {
    const ratio = enemy.DEX / Math.max(1, player.AGI);
    let hit = 1 / (1 + Math.exp(-(ratio * 4 - 2)));
    return clamp(hit, T.enemy.hitClampMin, T.enemy.hitClampMax);
  }

  function playerCritChance(player) {
    const crit =
      T.player.baseCrit +
      player.INT * T.player.critPerInt +
      (player.critBonus || 0);

    return clamp(crit, T.player.critClampMin, T.player.critClampMax);
  }

  function enemyCritChance(enemy) {
    const crit =
      T.enemy.baseCrit +
      enemy.INT * T.enemy.critPerInt;

    return clamp(crit, T.enemy.critClampMin, T.enemy.critClampMax);
  }

  // Damage identity:
  // - STR sets floor
  // - DEX widens upper bound
  function rollPlayerDamage(player) {
    const minBase = Math.max(1, player.STR);
    const maxBase = Math.max(minBase + 1, player.STR + Math.floor(player.DEX / 2));

    let dmg = randInt(minBase, maxBase);
    dmg = Math.round(dmg * player.dmgMult);
    return Math.max(1, dmg);
  }

  function rollEnemyDamage(enemy) {
    const minBase = Math.max(1, enemy.STR);
    const maxBase = Math.max(minBase + 1, enemy.STR + Math.floor(enemy.DEX / 2));

    let dmg = randInt(minBase, maxBase);
    return Math.max(1, dmg);
  }

  function applyPlayerCrit(player, dmg, state) {
    // Guaranteed crits are a controlled burst mechanic.
    if (state.remainingGuaranteedCrits > 0) {
      state.remainingGuaranteedCrits--;
      const bonus = player.critMultBonus || 0; // e.g. 0.10 for +10%
      const mult  = T.player.critMultBase * (1 + bonus);

      return { crit: true, dmg: Math.round(dmg * mult) };
    }

    const critChance = playerCritChance(player);
    if (Math.random() < critChance) {
      const bonus = player.critMultBonus || 0; // 0.10 = +10%
      const mult  = T.player.critMultBase * (1 + bonus);
      return { crit: true, dmg: Math.round(dmg * mult) };
    }


    return { crit: false, dmg };
  }

  function applyEnemyCrit(enemy, dmg) {
    const critChance = enemyCritChance(enemy);
    if (Math.random() < critChance) {
      const mult = T.enemy.critMultBase;
      return { crit: true, dmg: Math.round(dmg * mult) };
    }
    return { crit: false, dmg };
  }

  // -----------------------------
  // Turn sequencing
  // -----------------------------
  // Build an interleaved action sequence for a round.
  // Example:
  //   playerAP=3, enemyAP=2 => ['P', 'E', 'P', 'E', 'P']
  function buildTurnSequence(playerAP, enemyAP) {
    const total = playerAP + enemyAP;
    const seq = [];

    let pUsed = 0;
    let eUsed = 0;

    for (let i = 0; i < total; i++) {
      const pCan = pUsed < playerAP;
      const eCan = eUsed < enemyAP;

      if (!pCan && !eCan) break;

      // Fair scheduler: pick side whose usage ratio is lower.
      const pRatio = pCan ? (pUsed + 1) / playerAP : Infinity;
      const eRatio = eCan ? (eUsed + 1) / enemyAP : Infinity;

      if (pRatio <= eRatio) {
        seq.push('P');
        pUsed++;
      } else {
        seq.push('E');
        eUsed++;
      }
    }

    return seq;
  }

  // -----------------------------
  // Meta UI helper
  // -----------------------------
// -----------------------------
// Meta UI helper (compact + tap-to-reveal)
// -----------------------------
function renderMetaPanels(player, enemy) {
  if (!d || !player) return;

  const raw = player.rawStats || {};
  const loadoutMeta = RFNS.loadout && RFNS.loadout.meta;
  const combatBonus = (loadoutMeta && loadoutMeta.combatBonus) || {};

  // Damage preview
  const minBase = Math.max(1, player.STR);
  const maxBase = Math.max(minBase + 1, player.STR + Math.floor(player.DEX / 3));
  const minDmg = Math.round(minBase * player.dmgMult);
  const maxDmg = Math.round(maxBase * player.dmgMult);

  const critChance = Math.round(playerCritChance(player) * 100);
  // up top in renderMetaPanels
  const critBonus = player.critMultBonus || 0;
  const critMult  = T.player.critMultBase * (1 + critBonus);


  // Enemy for hit estimate
  let currentEnemy = enemy;
  if (!currentEnemy) {
    const depth = RFNS.lastEchoLevel || 1;
    const difficulty = RFNS.lastEchoDifficulty || 1;
    const isBoss = !!RFNS.lastEchoIsBoss;
    currentEnemy = buildEnemyProfileNoRNG(depth, difficulty, isBoss);
  }
  const hitChanceVsEnemy = Math.round(playerHitChance(player, currentEnemy) * 100);

  // -----------------------------
  // Compact breakdown builders
  // -----------------------------
  function hpBreakdown() {
    const baseHP = T.player.baseHP;
    const hpSTR = player.STR * T.player.hpPerStr;
    const hpINT = player.INT * T.player.hpPerInt;
    const hpGear = raw.hpMax || 0;

    const totalRaw = baseHP + hpSTR + hpINT + hpGear;
    if (!totalRaw) return '';

    const scale = player.maxHP / totalRaw;
    const b = Math.round(baseHP * scale);
    const s = Math.round(hpSTR * scale);
    const i = Math.round(hpINT * scale);
    const g = Math.round(hpGear * scale);
    const parts = [];
    if (b) parts.push(`Base ${b}`);
    if (s) parts.push(`+${s} STR`);
    if (i) parts.push(`+${i} INT`);
    if (g) parts.push(`+${g} Stat Threshold BONUS`);
    return parts.join(' • ');
  }

  function apBreakdown() {
    const base = T.player.baseAP;
    const apRaw = computeAPFromAGI(player.AGI, base, T.player.apPerAgi, T.player.apExp);
    if (raw.ap && Math.round(raw.ap) === player.ap) return `${player.ap} from gear`;
    const fromAgi = apRaw - base;
    const parts = [`Base ${base.toFixed(2)}`];
    if (fromAgi > 0.01) parts.push(`+${fromAgi.toFixed(2)} AGI`);
    return parts.join(' • ');
  }

  function critBreakdown() {
    const base = T.player.baseCrit * 100;
    const fromInt = player.INT * T.player.critPerInt * 100;
    const fromGear = (player.critBonus || 0) * 100;

    const parts = [`Base ${base.toFixed(1)}%`];
    if (fromInt) parts.push(`+${fromInt.toFixed(1)}% INT`);
    if (fromGear) parts.push(`+${fromGear.toFixed(1)}% Stat Threshold BONUS`);
    return parts.join(' • ');
  }

  function critMultBreakdown() {
    const base = `Base x${T.player.critMultBase.toFixed(2)}`;
    const bonusPct = (player.critMultBonus || 0) * 100;
    const parts = [base];

    if (bonusPct > 0) {
      const total = (T.player.critMultBase * (1 + (player.critMultBonus || 0))).toFixed(2);
      parts.push(`+${bonusPct.toFixed(0)}% gear/skills → x${total}`);
    }

    return parts.join(' • ');
  }

  function hitBreakdown() {
    const ratio = player.DEX / Math.max(1, currentEnemy.AGI);
    const baseHit = 1 / (1 + Math.exp(-(ratio * 4 - 2)));
    const basePct = Math.round(baseHit * 100);
    const bonus = Math.round((player.hitBonus || 0) * 100);
    const parts = [`${basePct}% from DEX vs AGI`];
    if (bonus) parts.push(`+${bonus}% Stat Threshold BONUS`);
    return parts.join(' • ');
  }

  function dmgBreakdown() {
    const base = `Base ${minBase}–${maxBase}`;
    const mult = player.dmgMult !== 1 ? `×${player.dmgMult.toFixed(2)} mult` : '';
    return [base, mult].filter(Boolean).join(' • ');
  }

  // Set bonuses
  let setsLine = '';
  {
    const parts = [];
    if (combatBonus.dmgMult && combatBonus.dmgMult !== 1)
      parts.push(`DMG×${combatBonus.dmgMult.toFixed(2)}`);
    if (combatBonus.crit)
      parts.push(`Crit +${Math.round(combatBonus.crit * 100)}%`);
    if (combatBonus.dodge)
      parts.push(`Dodge +${Math.round(combatBonus.dodge * 100)}%`);
    if (parts.length)
      setsLine = `<div class="meta-line"><span class="meta-label">Sets</span><span>${parts.join(' • ')}</span></div>`;
  }

  // Enemy stats
  let enemyStatsLine = '';
  {
    const L = enemy ? 'Enemy' : 'Est. Enemy';
    enemyStatsLine = `
      <div class="meta-line meta-enemy-stats"><span class="meta-label">${L} STR</span><span>${currentEnemy.STR}</span></div>
      <div class="meta-line meta-enemy-stats"><span class="meta-label">${L} DEX</span><span>${currentEnemy.DEX}</span></div>
      <div class="meta-line meta-enemy-stats"><span class="meta-label">${L} AGI</span><span>${currentEnemy.AGI}</span></div>
      <div class="meta-line meta-enemy-stats"><span class="meta-label">${L} INT</span><span>${currentEnemy.INT}</span></div>
    `;
  }

  // -----------------------------
  // Final HTML (tap-to-reveal wrappers)
  // -----------------------------
  function rowBreakClass(key) {
    return metaRowOpenState[key] ? 'meta-break' : 'meta-break hidden';
  }

  const blockHtml = `
    <div class="meta-block">

      <div class="meta-row" data-key="hp">
        <div class="meta-line"><span class="meta-label">HP</span> <span>${player.maxHP}</span></div>
        <div class="${rowBreakClass('hp')}">${hpBreakdown()}</div>
      </div>

      <div class="meta-row" data-key="ap">
        <div class="meta-line"><span class="meta-label">AP</span> <span>${player.ap}</span></div>
        <div class="${rowBreakClass('ap')}">${apBreakdown()}</div>
      </div>

      <div class="meta-row" data-key="crit">
        <div class="meta-line"><span class="meta-label">Crit</span> <span>${critChance}%</span></div>
        <div class="${rowBreakClass('crit')}">${critBreakdown()}</div>
      </div>

      <div class="meta-row" data-key="crit-mult">
        <div class="meta-line"><span class="meta-label">Crit Mult</span> <span>x${critMult.toFixed(2)}</span></div>
        <div class="${rowBreakClass('crit-mult')}">${critMultBreakdown()}</div>
      </div>

      <div class="meta-row" data-key="hit">
        <div class="meta-line"><span class="meta-label">Hit (vs enemy)</span> <span>${hitChanceVsEnemy}%</span></div>
        <div class="${rowBreakClass('hit')}">${hitBreakdown()}</div>
      </div>

      <div class="meta-row" data-key="dmg">
        <div class="meta-line"><span class="meta-label">Damage</span> <span>${minDmg}–${maxDmg}</span></div>
        <div class="${rowBreakClass('dmg')}">${dmgBreakdown()}</div>
      </div>

      ${setsLine}
      ${enemyStatsLine}

    </div>
  `;


  // Inject
  const combatMetaPanel = d.getElementById('metaStats');
  if (combatMetaPanel) combatMetaPanel.innerHTML = blockHtml;

  const loadoutMetaPanel = d.getElementById('metaStats-gear');
  if (loadoutMetaPanel) loadoutMetaPanel.innerHTML = blockHtml;

  const panels = d.querySelectorAll('.meta-row');
  panels.forEach((row) => {
    row.addEventListener('click', () => {
      const key = row.getAttribute('data-key');
      if (!key) return;

      // Which keys should move together?
      const group = META_GROUPS[key] || [key];

      // Decide the next open state based on the first key in the group
      const nextOpen = !metaRowOpenState[group[0]];

      // Update state for every key in the group
      group.forEach((k) => {
        metaRowOpenState[k] = nextOpen;
      });

      // Apply to ALL rows for those keys (both panels / both columns)
      group.forEach((k) => {
        const rowsSameKey = d.querySelectorAll(`.meta-row[data-key="${k}"]`);
        rowsSameKey.forEach((r) => {
          const br = r.querySelector('.meta-break');
          if (!br) return;
          br.classList.toggle('hidden', !nextOpen);
        });
      });
    });
  });
}




  // -----------------------------
  // Build player profile
  // -----------------------------
  function buildPlayerProfile(stats, isBoss, enemy) {
    const STR = stats.STR || 0;
    const DEX = stats.DEX || 0;
    const AGI = stats.AGI || 0;
    const INT = stats.INT || 0;

    const total =
      typeof stats.total === 'number'
        ? stats.total
        : STR + DEX + AGI + INT;

    // Base HP from STR/INT
    let hp =
      T.player.baseHP +
      STR * T.player.hpPerStr +
      INT * T.player.hpPerInt;

    // Base AP from AGI curve
    let ap = computeAPFromAGI(
      AGI,
      T.player.baseAP,
      T.player.apPerAgi,
      T.player.apExp
    );

    // AP override if gear precomputes AP
    if (typeof stats.ap === 'number' && stats.ap > 0) {
      ap = stats.ap;
    }

    // 🔽 NEW: Speed influence multiplier
    if (typeof stats.apSpeedMult === 'number' && stats.apSpeedMult > 0) {
      ap *= stats.apSpeedMult;
    }

    // Bonus HP from gear
    if (typeof stats.hpMax === 'number' && stats.hpMax > 0) {
      hp += stats.hpMax;
    }
// 🔽 NEW: %HP multiplier (Grace influence etc.)
if (typeof stats.hpMult === 'number' && stats.hpMult > 0) {
  hp *= stats.hpMult;
}

    // Derived multipliers/bonuses from gear
    const dmgMult = stats.damageMult || 1;
    const hitBonus = stats.hitBonus || 0;
    const critBonus = stats.critChance || 0;
    const critMultBonus = stats.critMult || 0;
    const guaranteedCrits = stats.guaranteedCrits || 0;

    // Global pacing (TTK)
    hp = Math.max(1, Math.round(hp * T.ttkMult));
    ap = Math.max(1, Math.round(ap));

    const player = {
      STR,
      DEX,
      AGI,
      INT,
      total,
      maxHP: hp,
      hp,
      ap,
      dmgMult,
      hitBonus,
      critBonus,
      critMultBonus,
      guaranteedCrits
    };

    // Keep original input stats around just for UI breakdowns
    player.rawStats = stats;

    // Update UI meta panels
    renderMetaPanels(player, enemy);


    if (T.debug.enabled && T.debug.logProfiles) {
      try {
        const critPct = Math.round(playerCritChance(player) * 100);
        console.log('[RF Combat] Player profile', {
          STR,
          DEX,
          AGI,
          INT,
          total,
          maxHP: player.maxHP,
          ap: player.ap,
          dmgMult: player.dmgMult,
          hitBonus: player.hitBonus,
          critChancePct: critPct,
          critMultBonus: player.critMultBonus,
          isBoss: !!isBoss
        });
      } catch (_) {}
    }

    return player;
  }

  // -----------------------------
  // Combat trial
  // -----------------------------
  function runCombatTrial(ctx) {
    const s =
      ctx && ctx.stats
        ? ctx.stats
        : { STR: 0, DEX: 0, AGI: 0, INT: 0, total: 0 };

    let duelCount = (ctx && ctx.duelCount) || 0;
    const depth = Math.max(1, (ctx && ctx.echoLevel) || 1);

    const difficulty = clamp(
      typeof ctx.difficulty === 'number' ? ctx.difficulty : 1,
      0.25,
      5
    );

    const log = [];
    const reward = {
      echoXP: 0,
      bonusRolls: 0,
      orb: false,
      orbDepth: null
    };

    // No-gear guardrail
    if ((s.total || 0) <= 0) {
      log.push('You have no gear equipped. The echoes refuse to duel an empty silhouette.');
      return { duelCount, result: { outcome: 'no-gear' }, log, reward };
    }

    // Boss cadence
    duelCount++;
    const isBoss = duelCount % 10 === 0;

    log.push(isBoss ? `— Echo Boss Duel #${duelCount} —` : `— Echo Duel #${duelCount} —`);

    // Build combatants (enemy first so we can feed it into player meta)
    const enemy = buildEnemyProfile(depth, difficulty, isBoss);
    const player = buildPlayerProfile(s, isBoss, enemy);

    // Persist last matchup for meta estimates in other views
    RFNS.lastEchoLevel = depth;
    RFNS.lastEchoDifficulty = difficulty;
    RFNS.lastEchoIsBoss = isBoss;

    let playerHP = player.hp;
    let enemyHP = enemy.hp;

    const playerAP = player.ap;
    const enemyAP = enemy.ap;

    const playerHit = playerHitChance(player, enemy);
    const enemyHit = enemyHitChance(player, enemy);

    const perDuelState = {
      remainingGuaranteedCrits: player.guaranteedCrits || 0
    };

    log.push(`Your echo power meets a depth-${enemy.level} reflection.`);

    if (T.debug.enabled && T.debug.logProfiles) {
      try {
        console.log('[RF Combat] Matchup snapshot', {
          depth,
          duelCount,
          isBoss,
          playerAP,
          enemyAP,
          playerHitPct: Math.round(playerHit * 100),
          enemyHitPct: Math.round(enemyHit * 100),
          playerCritPct: Math.round(playerCritChance(player) * 100),
          enemyCritPct: Math.round(enemyCritChance(enemy) * 100)
        });
      } catch (_) {}
    }

    // Rounds
    const turnSequence = buildTurnSequence(playerAP, enemyAP);

    roundLoop: for (let round = 1; round <= T.maxRounds; round++) {

      for (let t = 0; t < turnSequence.length; t++) {
        if (playerHP <= 0 || enemyHP <= 0) break roundLoop;

        const actor = turnSequence[t];

        if (actor === 'P') {
          // Player action
          if (Math.random() > playerHit) {
            log.push('You miss.');
            continue;
          }

          let dmg = rollPlayerDamage(player);
          const critRes = applyPlayerCrit(player, dmg, perDuelState);
          dmg = critRes.dmg;

          log.push(
            critRes.crit
              ? `You CRIT for ${dmg} damage!`
              : `You hit for ${dmg} damage.`
          );

          enemyHP -= dmg;
          if (enemyHP <= 0) {
            log.push('The echo shatters.');
            break roundLoop;
          }
        } else {
          // Enemy action
          if (Math.random() > enemyHit) {
            log.push('The echo whiffs.');
            continue;
          }

          let dmg = rollEnemyDamage(enemy);
          const critRes = applyEnemyCrit(enemy, dmg);
          dmg = critRes.dmg;

          log.push(
            critRes.crit
              ? `The echo CRITS you for ${dmg}.`
              : `The echo hits you for ${dmg}.`
          );

          playerHP -= dmg;
          if (playerHP <= 0) {
            log.push('You fall, the relics flicker.');
            break roundLoop;
          }
        }
      }
    }

    // Outcome
    let outcome;
    if (playerHP <= 0 && enemyHP <= 0) outcome = 'draw';
    else if (enemyHP <= 0) outcome = 'win';
    else if (playerHP <= 0) outcome = 'loss';
    else outcome = 'timeout';
          // -----------------------------
      // RunStats (duels / outcomes / depth)
      // -----------------------------
      if (RFNS.runStats) {
        RFNS.runStats.inc('duels', 1);

        if (outcome === 'win') RFNS.runStats.inc('wins', 1);
        else if (outcome === 'loss') RFNS.runStats.inc('losses', 1);

        // Best depth this run / all-time is already synced from duelStats in runStats,
        // but this guarantees it updates even if duelStats isn't bumped yet.
        if (outcome === 'win') RFNS.runStats.setMax('bestDepth', depth);
      }

    // Rewards
    if (outcome === 'win') {
      const lvl = enemy.levelForStats || enemy.level;

      // Tiered multiplier based on effective enemy level.
      let finalLevelMult = 1;
      for (let i = 0; i < T.rewards.levelMultTiers.length; i++) {
        const tier = T.rewards.levelMultTiers[i];
        if (lvl >= tier.at) {
          finalLevelMult = tier.mult;
          break;
        }
      }

      // Base XP from level + stats
      let baseXP =
        lvl * T.rewards.xpPerLevel * finalLevelMult +
        Math.floor((s.total || 0) / T.rewards.xpPerTotalDiv);

      // Skill-driven XP multipliers (non-Paragon)
      if (hasSkillEffect('combat_core')) baseXP *= 1.05;
      if (hasSkillEffect('combat_specialist_1')) baseXP *= 1.5;
      if (hasSkillEffect('combat_specialist_3')) baseXP *= 2.0;

      // Snapshot BEFORE Paragon so we can isolate the Paragon bonus
      const xpBeforeParagon = baseXP;

      // Start from base (no paragon)
      let totalXP = xpBeforeParagon;

      // Paragon scaling
      const combatParagonRank = getSkillEffectRank('combat_paragon');
      if (combatParagonRank > 0) {
        const perRankBonus = 1.4; // 1.25-1.4

        // Paragon bonus is "extra" on top of base:
        //   extra = base * (perRankBonus * rank)
        let paragonExtra = xpBeforeParagon * (perRankBonus * combatParagonRank);

        // Meta shop: Echo Overclock amplifies ONLY this Paragon extra
        const metaParagonMult = getMetaEchoXPBonusMultiplier();
        paragonExtra *= metaParagonMult;

        totalXP += paragonExtra;
      }

      // Final XP before any boss bonus
      reward.echoXP = Math.round(totalXP);
      reward.bonusRolls = 1 + Math.floor(depth / 5);

      if (isBoss) {
        reward.orb = true;
        reward.orbDepth = depth;

          // 10× total XP: add 9× extra on top of the base
          const bossBonus = reward.echoXP * combatParagonRank;
          reward.echoXP += bossBonus;


          // ✅ Boss-only detailed toast
          if (RFNS.toast) {
            const orbLine = `Orb gained (Depth ${depth})`;
            const xpLine = `Boss bonus: +${Math.round(bossBonus)} Echo (x10)`;
            const rollsLine = `+${reward.bonusRolls} rolls`;

            RFNS.toast({
              title: 'Echo Boss Defeated',
              body: ``,
              type: 'legendary',
              duration: 2200
            });
          }
        


        reward.echoXP += bossBonus;

        log.push(
          `Boss bonus: +${bossBonus} Echo (x10 total).`
        );
      }
      log.push(`Victory. +${reward.echoXP} Echo, +${reward.bonusRolls} rolls.`);
      
    }else if (outcome === 'draw' || outcome === 'timeout') {
      const xp = Math.max(T.rewards.drawXpMin, Math.floor(enemy.level * 0.75));
      reward.echoXP = xp;
      log.push(`Stalemate. +${reward.echoXP} Echo for effort.`);
    } else {
      log.push('Defeat. The vault remembers.');
    }

    const result = {
      outcome,
      playerHP: Math.max(0, Math.round(playerHP)),
      enemyHP: Math.max(0, Math.round(enemyHP)),
      enemyLevel: enemy.level,
      isBoss
    };

    if (T.debug.enabled && T.debug.logOutcomeSummary) {
      try {
        console.log('[RF Combat] Outcome', {
          duelCount,
          depth,
          isBoss,
          outcome,
          playerHP: result.playerHP,
          enemyHP: result.enemyHP,
          enemyLevel: result.enemyLevel,
          reward
        });
      } catch (_) {}
    }

    return { duelCount, result, log, reward };
  }

  // -----------------------------
  // Meta UI hooks
  // -----------------------------
  function updateMetaFromStats(effStats) {
    if (!effStats || typeof effStats !== 'object') return;
    // No explicit enemy → uses estimated enemy in renderMetaPanels.
    buildPlayerProfile(effStats, false);
  }

  function updateMetaVsEnemy(playerStats, enemy) {
    if (!playerStats || !enemy) return;
    buildPlayerProfile(playerStats, false, enemy);
  }

  // -----------------------------
  // Public API
  // -----------------------------
  RFNS.combat = {
    runCombatTrial,
    updateMetaFromStats,
    updateMetaVsEnemy
  };
})(window);
