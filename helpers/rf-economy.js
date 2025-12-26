// helpers/rf-economy.js
// Relic Foundry – economy + loot math helpers
// Centralizes stat caps, loot multipliers, and skill-based roll/orb scaling.

(function (global) {
  'use strict';

  const RFNS = (global.RF = global.RF || {});

  const DEFAULTS = {
    statCapTotal: 1000,
    lootStatMult: 1,
    orbChargePerRoll: 0.07,
    scrapRollsPerItem: 0.5
  };

  function getTuning() {
    return RFNS.tuning || {};
  }

  function getSkillEffects() {
    return RFNS.skillEffects || {};
  }

  function getSkillPower() {
    return RFNS.skillPower || {};
  }

  // Hard cap on total stats to avoid runaway orb inflation
  function clampItemStatsToCap(item, maxTotal) {
    if (!item || !item.stats) return item;

    const tuning = getTuning();
    let cap;

    if (typeof maxTotal === 'number') {
      cap = maxTotal;
    } else if (typeof tuning.statCapTotal === 'number') {
      cap = tuning.statCapTotal;
    } else {
      cap = DEFAULTS.statCapTotal;
    }

    const s = item.stats;
    const order = ['STR', 'DEX', 'AGI', 'INT'];

    let total = order.reduce((sum, key) => sum + (s[key] || 0), 0);
    if (total <= cap) {
      item.total = total;
      return item;
    }

    // Reduce highest stats until we hit the cap.
    while (total > cap) {
      let maxKey = null;
      let maxVal = -Infinity;
      for (const key of order) {
        const v = s[key] || 0;
        if (v > maxVal) {
          maxVal = v;
          maxKey = key;
        }
      }
      if (!maxKey || s[maxKey] <= 0) break;
      s[maxKey] -= 1;
      total -= 1;
    }

    item.total = total;
    return item;
  }

  // Orb charge per roll, modified by Forge/Econ skills
  function getEffectiveOrbChargePerRoll() {
    const tuning = getTuning();
    const effects = getSkillEffects();
    const sp = getSkillPower();

    const base =
      typeof tuning.orbChargePerRoll === 'number'
        ? tuning.orbChargePerRoll
        : DEFAULTS.orbChargePerRoll;

    let mult = 1;

    if (effects.forge_core) {
      const p =
        typeof sp.forge_core === 'number' ? sp.forge_core : 1;
      mult *= 1 + 0.10 * p; // base +10% per point
    }

    if (effects.forge_orb_income_charge) {
      const p =
        typeof sp.forge_orb_income_charge === 'number'
          ? sp.forge_orb_income_charge
          : 1;
      mult *= 1 + 0.50 * p; // base +50% per point
    }

    if (effects.eco_echo_1) {
        const p = typeof sp.eco_echo_1 === 'number' ? sp.eco_echo_1 : 1;
        mult *= 1 + 0.25 * p; // +25% base charge per point
    }

    if (effects.eco_scrap_2) {
      const p =
        typeof sp.eco_scrap_2 === 'number' ? sp.eco_scrap_2 : 1;
      mult *= 1 + 0.10 * p; // base +10% per point
    }

    return base * mult;
  }



  // Scrap → Rolls base multiplier, modified by Economy roll nodes
  function getScrapRollsMultiplier() {
    const tuning = getTuning();
    const effects = getSkillEffects();
    const sp = getSkillPower();

    const base =
      typeof tuning.scrapRollsPerItem === 'number'
        ? tuning.scrapRollsPerItem
        : DEFAULTS.scrapRollsPerItem;

    let mult = base;

    if (effects.eco_core) {
      const p =
        typeof sp.eco_core === 'number' ? sp.eco_core : 1;
      mult *= 1 + 0.5 * p; // baseline +5 per point
    }

    if (effects.eco_rolls_1) {
      const p =
        typeof sp.eco_rolls_1 === 'number' ? sp.eco_rolls_1 : 1;
      mult *= 1 + 0.10 * p; // base +10% per point
    }

    if (effects.eco_rolls_2) {
      const p =
        typeof sp.eco_rolls_2 === 'number' ? sp.eco_rolls_2 : 1;
      mult *= 1 + 0.20 * p; // base +20% per point
    }

    return mult;
  }

  // Apply loot multiplier + global stat cap to a rolled item
  function applyLootStatMultiplier(item) {
    const tuning = getTuning();
    const mult =
      typeof tuning.lootStatMult === 'number'
        ? tuning.lootStatMult
        : DEFAULTS.lootStatMult;

    if (!item || !item.stats) {
      // safety net: still enforce *some* cap so garbage items can't explode
      return clampItemStatsToCap(item, 60);
    }

    const s = item.stats;
    if (mult !== 1) {
      s.STR = Math.max(0, Math.round((s.STR || 0) * mult));
      s.DEX = Math.max(0, Math.round((s.DEX || 0) * mult));
      s.AGI = Math.max(0, Math.round((s.AGI || 0) * mult));
      s.INT = Math.max(0, Math.round((s.INT || 0) * mult));
    }

    item.total =
      (s.STR || 0) +
      (s.DEX || 0) +
      (s.AGI || 0) +
      (s.INT || 0);

    return clampItemStatsToCap(item);
  }

    // Orbcraft / shop discount – no longer modified by Economy Paragon.
  // Left here in case you want a global tuning knob later.
  function getOrbcraftDiscountMultiplier() {
    return 1; // no discount by default
  }


  // Expose on RF.econ namespace
  const econ = (RFNS.econ = RFNS.econ || {});
  econ.clampItemStatsToCap = clampItemStatsToCap;
  econ.getEffectiveOrbChargePerRoll = getEffectiveOrbChargePerRoll;
  econ.getScrapRollsMultiplier = getScrapRollsMultiplier;
  econ.applyLootStatMultiplier = applyLootStatMultiplier;
  econ.getOrbcraftDiscountMultiplier = getOrbcraftDiscountMultiplier; // ← NEW
})(window);

