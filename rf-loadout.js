// rf-loadout.js
// Relic Foundry – Loadout + derived stats + set/meta engine.
// Save-ready + resilient ID rehydration.

(function (global) {
  'use strict';

  const RFNS = (global.RF = global.RF || {});

  // -------------------------------------------------------------
  // CONSTANTS / SHARED KEYS
  // -------------------------------------------------------------
  const LOADOUT_KEYS = ['weapon', 'armor', 'trinket1', 'trinket2'];

  // -------------------------------------------------------------
  // INTERNAL LOADOUT STATE (stable reference)
  // -------------------------------------------------------------
  const loadout = {
    weapon: null,
    armor: null,
    trinket1: null,
    trinket2: null
  };

  // -------------------------------------------------------------
  // META CACHE CONTROL
  // -------------------------------------------------------------
  function ensureExportShell() {
    RFNS.loadout = RFNS.loadout || {};
  }

  function invalidateMeta() {
    ensureExportShell();
    RFNS.loadout.meta = null;
  }

  // -------------------------------------------------------------
  // ITEM RESOLUTION HELPERS
  // -------------------------------------------------------------
  // We allow three shapes in slots:
  // 1) null
  // 2) live item object  { id, stats, material, influence, slot, ... }
  // 3) raw id string     "abc123"  (temporary, until items hydrate)
  //
  // This keeps load order flexible and avoids losing slot data.
  function resolveItemRef(ref, opts) {
    if (!ref) return null;

    // Already a live item object
    if (typeof ref === 'object') return ref;

    // Raw id -> attempt to resolve if we can
    const id = String(ref);

    const getItemById =
      opts && typeof opts.getItemById === 'function'
        ? opts.getItemById
        : null;

    if (getItemById) {
      try {
        const found = getItemById(id);
        return found || id;
      } catch (_) {
        return id;
      }
    }

    const itemsArr = opts && Array.isArray(opts.items) ? opts.items : null;
    if (itemsArr) {
      const found = itemsArr.find(it => it && it.id === id);
      return found || id;
    }

    // No resolver available yet → preserve id
    return id;
  }

  function normalizeIncomingLoadout(obj, opts) {
    const out = {};
    for (const k of LOADOUT_KEYS) {
      if (obj && Object.prototype.hasOwnProperty.call(obj, k)) {
        out[k] = resolveItemRef(obj[k], opts);
      }
    }
    return out;
  }

  // -------------------------------------------------------------
  // SAVE / LOAD HELPERS
  // -------------------------------------------------------------
  // toSave: store IDs only (safe even if slot contains raw id string)
  function toSave() {
    const saveState = {};
    for (const k of LOADOUT_KEYS) {
      const v = loadout[k];
      if (!v) {
        saveState[k] = null;
      } else if (typeof v === 'string') {
        saveState[k] = v;
      } else {
        saveState[k] = v.id || null;
      }
    }
    return saveState;
  }

  // fromSave: rehydrate saved ids into live items when possible.
  // If not resolvable yet, keeps id string to be resolved later.
  function fromSave(savedLoadout, opts) {
    const base = {
      weapon: null,
      armor: null,
      trinket1: null,
      trinket2: null
    };
    if (!savedLoadout || typeof savedLoadout !== 'object') return base;

    for (const k of LOADOUT_KEYS) {
      base[k] = resolveItemRef(savedLoadout[k], opts);
    }
    return base;
  }

  // -------------------------------------------------------------
  // ACCESSORS
  // -------------------------------------------------------------
  function getLoadout() {
    return loadout;
  }

  // New function to allow external systems (rf-game.js) to set the internal state.
  // Accepts live items or ids. Optional opts:
  //   { items: [...], getItemById: fn }
  function setLoadout(newLoadoutObj, opts) {
    if (!newLoadoutObj || typeof newLoadoutObj !== 'object') return;

    const normalized = normalizeIncomingLoadout(newLoadoutObj, opts);

    // Maintain reference stability
    Object.assign(loadout, normalized);

    // Clear missing keys explicitly
    for (const k of LOADOUT_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(newLoadoutObj, k)) {
        loadout[k] = null;
      }
    }

    invalidateMeta();
  }

  function reset() {
    for (const k of LOADOUT_KEYS) loadout[k] = null;
    invalidateMeta();
  }

  // -------------------------------------------------------------
  // EQUIP / UNEQUIP
  // -------------------------------------------------------------
  function unequipById(id) {
    if (!id) return false;
    let changed = false;

    for (const k of LOADOUT_KEYS) {
      const v = loadout[k];
      if (!v) continue;

      if (typeof v === 'string') {
        if (v === id) {
          loadout[k] = null;
          changed = true;
        }
      } else if (v.id === id) {
        loadout[k] = null;
        changed = true;
      }
    }

    if (changed) invalidateMeta();
    return changed;
  }

  function autoSlotFor(item) {
    if (!item) return null;

    // If an id string sneaks in here, we can't infer slot
    if (typeof item === 'string') return null;

    if (item.slot === 'weapon') return 'weapon';
    if (item.slot === 'armor') return 'armor';
    if (item.slot === 'trinket') {
      if (!loadout.trinket1) return 'trinket1';
      if (!loadout.trinket2) return 'trinket2';
      return 'trinket1';
    }
    return null;
  }

  function equipAuto(item) {
    const slot = autoSlotFor(item);
    if (!slot) return null;

    loadout[slot] = item;
    invalidateMeta();
    return slot;
  }

  // -------------------------------------------------------------
  // BASE STATS (after orbs)
  // -------------------------------------------------------------
  function getBaseStats() {
    const t = { STR: 0, DEX: 0, AGI: 0, INT: 0, total: 0 };

    for (const k of LOADOUT_KEYS) {
      const it = loadout[k];

      // Skip null + raw id strings
      if (!it || typeof it === 'string' || !it.stats) continue;

      t.STR += it.stats.STR || 0;
      t.DEX += it.stats.DEX || 0;
      t.AGI += it.stats.AGI || 0;
      t.INT += it.stats.INT || 0;
    }

    t.total = t.STR + t.DEX + t.AGI + t.INT;
    return t;
  }

  // =============================================================
  // SET COUNTING HELPERS
  // =============================================================
  function countByMaterial() {
    const map = {};
    for (const slot of Object.values(loadout)) {
      if (!slot || typeof slot === 'string') continue;
      const m = slot.material;
      if (!m) continue;
      map[m] = (map[m] || 0) + 1;
    }
    return map;
  }

  function countByInfluence() {
    const map = {};
    for (const slot of Object.values(loadout)) {
      if (!slot || typeof slot === 'string') continue;
      const inf = slot.influence;
      if (!inf) continue;
      map[inf] = (map[inf] || 0) + 1;
    }
    return map;
  }

  // =============================================================
  // MATERIAL SET BONUSES — STAT BONUSES
  // =============================================================
  function materialBias(mat) {
    const helper =
      (RFNS.materialBias && RFNS.materialBias(mat)) ||
      (RFNS.items &&
        RFNS.items.materialBias &&
        RFNS.items.materialBias(mat));

    return (
      helper || {
        STR: 0,
        DEX: 0,
        AGI: 0,
        INT: 0
      }
    );
  }

  function computeMaterialSetBonuses(materialMap) {
    const statBonus = { STR: 0, DEX: 0, AGI: 0, INT: 0 };
    const descriptions = [];

    for (const [mat, count] of Object.entries(materialMap)) {
      if (count < 2) continue;

      const bias = materialBias(mat);
      const ordered = Object.entries(bias)
        .filter(([_, v]) => v > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([k]) => k);

      let bonusDesc = '';

      if (count >= 4) {
        for (const stat of ordered) statBonus[stat] += 10;
        bonusDesc = `+10 to ${ordered.join(', ')}`;
      } else if (count === 3) {
        const topTwo = ordered.slice(0, 2);
        for (const stat of topTwo) statBonus[stat] += 6;
        bonusDesc = `+6 to ${topTwo.join(', ')}`;
      } else if (count === 2) {
        const top = ordered[0];
        if (top) {
          statBonus[top] += 3;
          bonusDesc = `+3 to ${top}`;
        }
      }

      descriptions.push({
        type: 'material',
        material: mat,
        pieces: count,
        desc: bonusDesc
      });
    }

    return { statBonus, descriptions };
  }

  // =============================================================
  // SKILLTREE BONUSES
  // =============================================================
  function computeSkillTreeBonuses() {
    const effects = RFNS.skillEffects || {};

    const statBonus = { STR: 0, DEX: 0, AGI: 0, INT: 0 };
    const combatBonus = { dmgMult: 1.0, crit: 0 };
    const descriptions = [];

    if (effects['combat_specialist_1']) {
      combatBonus.dmgMult *= 1.05;
      descriptions.push({
        type: 'skill',
        id: 'combat_specialist_1',
        desc: '+5% damage (Resonant Set)'
      });
    }

    if (effects['combat_specialist_2']) {
      combatBonus.dmgMult *= 1.10;
      descriptions.push({
        type: 'skill',
        id: 'combat_specialist_2',
        desc: '+10% influence strength'
      });
    }

    if (effects['combat_specialist_3']) {
      combatBonus.crit += 5;
      combatBonus.dmgMult *= 1.15;
      descriptions.push({
        type: 'skill',
        id: 'combat_specialist_3',
        desc: '+1 guaranteed crit, +15% dmg (Echo Archetype)'
      });
    }

    return { statBonus, combatBonus, descriptions };
  }

  // =============================================================
  // FINAL MERGING OF ALL BONUSES
  // =============================================================
  function computeLoadoutMeta() {
    const materials = countByMaterial();
    const influences = countByInfluence();

    const mat = computeMaterialSetBonuses(materials);

    const computeInfluenceSetBonusesFn =
      RFNS.computeInfluenceSetBonuses ||
      function () {
        return {
          statBonus: { STR: 0, DEX: 0, AGI: 0, INT: 0 },
          combatBonus: {
            crit: 0,
            dodge: 0,
            dmgMult: 1.0,
            insightPower: 0,
            speedPower: 0
          },
          descriptions: []
        };
      };

    const inf = computeInfluenceSetBonusesFn(influences);
    const skills = computeSkillTreeBonuses();

    const statBonus = { STR: 0, DEX: 0, AGI: 0, INT: 0 };
    for (const k of Object.keys(statBonus)) {
      statBonus[k] =
        (mat.statBonus[k] || 0) +
        (skills.statBonus[k] || 0) +
        (inf.statBonus ? inf.statBonus[k] || 0 : 0);
    }

    const combatBonus = {
      crit:
        (inf.combatBonus.crit || 0) +
        (skills.combatBonus.crit || 0),
      dodge: inf.combatBonus.dodge || 0,
      dmgMult:
        (inf.combatBonus.dmgMult || 1.0) *
        (skills.combatBonus.dmgMult || 1.0),
      insightPower: inf.combatBonus.insightPower || 0,
      speedPower: inf.combatBonus.speedPower || 0
    };

    const descriptions = [
      ...mat.descriptions,
      ...inf.descriptions,
      ...skills.descriptions
    ];

    return {
      materials,
      influences,
      statBonus,
      combatBonus,
      descriptions
    };
  }

  // -------------------------------------------------------------
  // EFFECTIVE STATS (after set bonuses)
  // -------------------------------------------------------------
  function getMeta() {
    ensureExportShell();

    // Return cached meta if valid
    if (RFNS.loadout.meta) return RFNS.loadout.meta;

    const baseStats = getBaseStats();
    const coreMeta = computeLoadoutMeta();

    const effectiveStats = {
      STR: (baseStats.STR || 0) + (coreMeta.statBonus.STR || 0),
      DEX: (baseStats.DEX || 0) + (coreMeta.statBonus.DEX || 0),
      AGI: (baseStats.AGI || 0) + (coreMeta.statBonus.AGI || 0),
      INT: (baseStats.INT || 0) + (coreMeta.statBonus.INT || 0)
    };

    effectiveStats.total =
      effectiveStats.STR +
      effectiveStats.DEX +
      effectiveStats.AGI +
      effectiveStats.INT;

    const meta = {
      materials: coreMeta.materials,
      influences: coreMeta.influences,
      statBonus: coreMeta.statBonus,
      combatBonus: coreMeta.combatBonus,
      descriptions: coreMeta.descriptions,
      baseStats,
      effectiveStats
    };

    RFNS.loadout.meta = meta;
    return meta;
  }

  function getEffectiveStats() {
    const meta = getMeta();
    return meta && meta.effectiveStats
      ? meta.effectiveStats
      : { STR: 0, DEX: 0, AGI: 0, INT: 0, total: 0 };
  }

  // -------------------------------------------------------------
  // EXPORT (merge-friendly)
  // -------------------------------------------------------------
  RFNS.loadout = Object.assign(RFNS.loadout || {}, {
    get: getLoadout,
    setLoadout,
    reset,
    unequipById,
    equipAuto,
    getBaseStats,
    getMeta,
    getEffectiveStats,
    toSave,
    fromSave,
    meta: null
  });
})(window);
