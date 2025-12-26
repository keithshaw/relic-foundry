// helpers/rf-orbs.js
// Relic Foundry – Echo Orb engine
// Drop-in module for Orbs + Orb Charge
//
// Design goals:
// - Mirror the Echo module pattern (private state + toSave/fromSave)
// - Avoid overwriting/multi-defining methods
// - Be safe if loaded before/after other RF modules
//
// Reads (optional):
// - RF.skillEffects
// - RF.game.applyEchoXP (for keystone conversion)
// - RF.skillPower (if you later wire ranks)
//
// Exposes:
// - RF.orbs.{ toSave, fromSave, applyState, ... }

(function (global) {
  'use strict';

  const RFNS = (global.RF = global.RF || {});
  const d = global.document;

  // ============================================================
  // STATE
  // ============================================================
  let orbs = 0;
  let orbCharge = 0;

  // How much charge is required to mint 1 Echo Orb
  const ORB_THRESHOLD = 10;
  // Total power cap for Orb Forge (cannot infuse past this)
  const ORB_ITEM_MAX_TOTAL = 1000;

  function isItemMaxed(item) {
    const t = item && typeof item.total === 'number' ? item.total : 0;
    return t >= ORB_ITEM_MAX_TOTAL;
  }

  // ============================================================
  // SAVE / LOAD (Echo-style)
  // ============================================================
// in rf-orbs.js
function toSave() {
  return {
    orbs,
    orbCharge,
    charge: orbCharge, // legacy alias
    threshold: ORB_THRESHOLD
  };
}
  // Update the Orb Forge target card UI (optional helper)
  function updateForgeTargetCard(item) {
    const iconEl       = d.getElementById('orb-target-icon');
    const nameEl       = d.getElementById('orb-target-name');
    const metaEl       = d.getElementById('orb-target-meta');
    const infusionsEl  = d.getElementById('orb-target-infusions');
    const costEl       = d.getElementById('orb-target-cost');
    const strEl        = d.getElementById('orb-stat-str');
    const dexEl        = d.getElementById('orb-stat-dex');
    const agiEl        = d.getElementById('orb-stat-agi');
    const intEl        = d.getElementById('orb-stat-int');
    const btnEl        = d.getElementById('btn-use-orb-current-dup');

    // If the view isn't mounted, bail quietly
    if (!iconEl || !nameEl) return;

    if (!item) {
      iconEl.innerHTML = '';
      nameEl.textContent = 'No target selected';
      metaEl && (metaEl.textContent = 'Select a relic to infuse with Echo Orbs.');

      infusionsEl && (infusionsEl.textContent = '–');
      costEl && (costEl.textContent = '–');

      strEl && (strEl.textContent = 0);
      dexEl && (dexEl.textContent = 0);
      agiEl && (agiEl.textContent = 0);
      intEl && (intEl.textContent = 0);

      if (btnEl) {
        btnEl.disabled = true;
        btnEl.textContent = 'No orb available';
      }
      return;
    }

    // Icon
    iconEl.innerHTML = '';
    if (typeof global.drawItemIconInto === 'function') {
      global.drawItemIconInto(iconEl, item);
    } else {
      iconEl.textContent = item.material || '★';
    }

    // Text meta
    nameEl.textContent = item.name || 'Unknown relic';
    if (metaEl) {
      const slot = item.slot || item.slotKey || '';
      const material = item.material || '';
      const rarity = item.rarity || '';
      const bits = [rarity, material, slot].filter(Boolean);
      metaEl.textContent = bits.join(' • ');
    }

    // Stats
    const stats = item.stats || {};
    strEl && (strEl.textContent = stats.STR || 0);
    dexEl && (dexEl.textContent = stats.DEX || 0);
    agiEl && (agiEl.textContent = stats.AGI || 0);
    intEl && (intEl.textContent = stats.INT || 0);

    // Infusions / cost
    const usage = getOrbUsageInfo(item);
        // Visual "maxed" state on the card
    const panelEl = d.getElementById('orb-item-panel');
    if (panelEl) panelEl.classList.toggle('orb-item--maxed', !!usage.isMaxed);

    infusionsEl && (infusionsEl.textContent = usage.uses);
    costEl && (costEl.textContent = usage.nextCost);

    if (btnEl) {
      if (usage.isMaxed) {
        btnEl.disabled = true;
        btnEl.textContent = 'Maxed (1000)';
      } else if (usage.canAfford) {
        btnEl.disabled = false;
        btnEl.textContent =
          `Infuse for ${usage.nextCost} orb${usage.nextCost === 1 ? '' : 's'}`;
      } else {
        btnEl.disabled = true;
        btnEl.textContent =
          `Need ${usage.nextCost} orb${usage.nextCost === 1 ? '' : 's'}`;
      }
    }
  }

function fromSave(state) {
  if (!state || typeof state !== 'object') return;

  const o = state.orbs;
  const c = state.orbCharge ?? state.charge ?? 0;

  orbs = (typeof o === 'number' && Number.isFinite(o)) ? o : 0;
  orbCharge = (typeof c === 'number' && Number.isFinite(c)) ? c : 0;
}

  // Alias for older code paths that may call applyState
  function applyState(state) {
    fromSave(state);
  }

  // ============================================================
  // HELPERS
  // ============================================================
  function getEffects() {
    return RFNS.skillEffects || {};
  }
// ============================================================
// TITLE INVENTORY SYNC (kept relics should stay upgraded)
// ============================================================
function titleInvHasId(id) {
  try {
    const ti = RFNS.titleInventory;
    if (!ti || typeof ti.getKeptRelics !== 'function') return false;
    const kept = ti.getKeptRelics(); // clones; fine for small lists
    return Array.isArray(kept) && kept.some(r => r && r.id === id);
  } catch (_) {}
  return false;
}

function syncToTitleInventoryIfPresent(item, reason) {
  try {
    const ti = RFNS.titleInventory;
    if (!ti || typeof ti.upsertKeptRelic !== 'function') return false;
    if (!item || !item.id) return false;

    // Only sync if it already exists in title inventory (avoid accidental adds/toasts)
    if (!titleInvHasId(item.id)) return false;

    return !!ti.upsertKeptRelic(item, reason || 'orb-upgrade');
  } catch (e) {
    console.warn('[orbs] titleInventory sync failed', e);
    return false;
  }
}

  // Charge multiplier – Forge → Charge subtree
  function getChargeMultiplier(effects) {
    let mult = 1;

    if (effects.forge_core) mult *= 1.05;
    if (effects.forge_orb_income_charge) mult *= 1.25;
    if (effects.eco_echo_1) mult *= 1.25;
    if (effects.eco_echo_2) mult *= 1.25;
    if (effects.eco_echo_keystone) mult *= 1.25;

    if (effects.forge_orb_income_scrap) mult *= 1.15;

    // Paragon: Overcharged Matrix
    // Each rank gives +12% charge from ALL sources.
    const forgeParagonRank = effects.forge_paragon || 0;
    if (forgeParagonRank > 0) {
      mult *= (1 + 0.12 * forgeParagonRank);
    }

    return mult;
  }

  // Material stat affinity (patched to use item.material)
  function materialFavoredStat(material) {
    switch (material) {
      case 'Iron':
      case 'Stone':
        return 'STR';
      case 'Gale':
      case 'Storm':
        return 'AGI';
      case 'Sun':
      case 'Ash':
        return 'DEX';
      case 'Night':
      case 'Frost':
        return 'INT';
      default:
        return null;
    }
  }
  function getInfluenceId(item) {
    if (!item) return null;
    const raw =
      item.influence ||
      item.aspect ||
      item.infusion ||
      null;
    if (!raw) return null;
    return String(raw).toLowerCase();
  }

  // Influence stat affinity – maps your suffixes to bias weights
  // These are *added* to the base [1,1,1,1] weights in pickStatKey.
  function getInfluenceBias(item) {
    const id = getInfluenceId(item);
    if (!id) return null;

    // weights for STR / DEX / AGI / INT
    switch (id) {
      case 'might':
        // Physical bruiser: STR + AGI
        return { STR: 3, DEX: 0, AGI: 2, INT: 0 };

      case 'power':
        // Battlemage: STR + INT
        return { STR: 2, DEX: 0, AGI: 0, INT: 2 };

      case 'precision':
        // Sharpshooter: hard DEX, a bit INT
        return { STR: 0, DEX: 3, AGI: 0, INT: 1 };

      case 'speed':
        // Skirmisher: AGI + DEX
        return { STR: 0, DEX: 2, AGI: 3, INT: 0 };

      case 'insight':
        // Caster: INT primary, DEX supporting
        return { STR: 0, DEX: 1, AGI: 0, INT: 3 };

      case 'grace':
        // Support / guardian: INT + a bit of DEX/AGI
        return { STR: 0, DEX: 1, AGI: 1, INT: 2 };

      default:
        return null;
    }
  }

  // Weighted stat picker for orb upgrades
  function pickStatKey(item, effects) {
    const stats = (item && item.stats) || {};
    const keys = ['STR', 'DEX', 'AGI', 'INT'];
    const weights = [1, 1, 1, 1];

    const values = keys.map(k => stats[k] || 0);
    const maxVal = Math.max(...values);
    const minVal = Math.min(...values);

    // Orb Power – Controlled Infusion (favor current highest AND penalize lowest)
    if (effects.forge_orb_power_control) {
      keys.forEach((k, idx) => {
        if ((stats[k] || 0) === maxVal) weights[idx] += 2;
        if ((stats[k] || 0) === minVal) weights[idx] = Math.max(0, weights[idx] - 1);
      });
    }

    // Orb Types – Material (use item.material)
    if (effects.forge_orb_type_material && item && item.material) {
      const favored = materialFavoredStat(item.material);
      if (favored) {
        const idx = keys.indexOf(favored);
        if (idx !== -1) weights[idx] += 2;
      }
    }

    // Orb Types – Influence (use item.influence to shape the bias)
    if (effects.forge_orb_type_influence) {
      const infBias = getInfluenceBias(item);
      if (infBias) {
        keys.forEach((k, idx) => {
          const extra = infBias[k] || 0;
          if (extra > 0) weights[idx] += extra;
        });
      } else {
        // Fallback: if no known influence, keep your old generic behavior
        keys.forEach((k, idx) => {
          if (k === 'DEX' || k === 'INT') weights[idx] += 1;
        });
      }
    }


    // Weighted selection
    const total = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * total;

    for (let i = 0; i < keys.length; i++) {
      r -= weights[i];
      if (r <= 0) return keys[i];
    }
    return keys[keys.length - 1];
  }

  // Shift Architect helper
  function bumpLowestStat(item) {
    if (!item || !item.stats) return null;

    const stats = item.stats;
    const keys = ['STR', 'DEX', 'AGI', 'INT'];
    const values = keys.map(k => stats[k] || 0);

    const maxVal = Math.max(...values);
    const minVal = Math.min(...values);

    if (maxVal === minVal) return null; // Already balanced

    const difference = maxVal - minVal;
    const bonus = Math.min(5, Math.floor(difference * 0.5));

    const entries = keys.map(k => [k, stats[k] || 0]);
    const lowest = entries.filter(e => e[1] === minVal);

    if (!lowest.length) return null;

    const chosen = lowest[Math.floor(Math.random() * lowest.length)][0];
    stats[chosen] = (stats[chosen] || 0) + bonus;

    return chosen;
  }

  // Core upgrade math
  function applyOrbUpgrade(item, effects) {
    const stats = (item.stats = item.stats || {});
    const deltas = { STR: 0, DEX: 0, AGI: 0, INT: 0 };

    let pips = 2;

    if (effects.forge_orb_power_amp) pips++;
    if (effects.forge_orb_type_material) pips++;
    if (effects.forge_orb_type_influence) pips++;

    // Reworked Keystone: Scales pips with item's infusion count
    if (effects.forge_orb_power_keystone) {
      const uses = item.orbUses || 0;
      const keystoneBonus = Math.max(1, Math.floor(uses / 2));
      pips += keystoneBonus;
    }

    for (let i = 0; i < pips; i++) {
      const k = pickStatKey(item, effects);
      stats[k] = (stats[k] || 0) + 1;
      deltas[k] += 1;
    }

    if (effects.forge_orb_type_shift) {
      const shifted = bumpLowestStat(item);
      if (shifted) deltas[shifted] = (deltas[shifted] || 0) + 1;
    }

    const STR = stats.STR || 0;
    const DEX = stats.DEX || 0;
    const AGI = stats.AGI || 0;
    const INT = stats.INT || 0;

    item.total = STR + DEX + AGI + INT;

    return { stats, total: item.total, deltas };
  }

  // Orb cost curve
  function computeOrbCost(uses) {
    const effects = getEffects();
    const u = Math.max(0, (uses | 0));

    const raw = Math.pow(1.3, u);
    let finalCost = Math.max(1, Math.round(raw));

    // Orb cost reduction hook (eco_echo_2)
    if (effects.eco_echo_2) {
      const reductionRate = 0.10; // 10% baseline
      const maxReduction = 0.50;
      const reduction = Math.min(maxReduction, reductionRate);
      finalCost = Math.max(1, Math.round(finalCost * (1 - reduction)));
    }

    return finalCost;
  }

  function getOrbUsageInfo(item) {
    const uses = item && typeof item.orbUses === 'number' ? item.orbUses : 0;
    const cost = computeOrbCost(uses);
    const available = orbs;

    const maxed = isItemMaxed(item);

    return {
      uses,
      nextCost: cost,
      orbsAvailable: available,
      isMaxed: maxed,
      canAfford: !maxed && (available >= cost)
    };
  }


  // ============================================================
  // ORB CHARGE + KEYSTONE XP CONVERSION
  // ============================================================
  function applyScrapKeystoneBonus(chargeAmount, effects, logFn) {
    if (!effects.eco_echo_keystone) return;

    const xpBonus = chargeAmount * 0.5; // 50% of charge -> Echo XP
    const applyEchoXP = RFNS.game && RFNS.game.applyEchoXP;

    if (xpBonus > 0 && typeof applyEchoXP === 'function') {
      applyEchoXP(xpBonus, 'combat-orb');
      if (logFn) {
        logFn(`Keystone: Converted +${Math.round(xpBonus)} charge to Echo XP.`);
      }
    }
  }

  /**
   * Adds orb charge.
   *
   * Supported call styles:
   *  - addCharge(amount, 'scrap'|'boss'|'generic', logFn)
   *  - addCharge(amount, logFn)  // legacy convenience
   */
  function addCharge(amount, source, logFn) {
    if (!amount) return;

    // Legacy signature: addCharge(amount, logFn)
    if (typeof source === 'function' && logFn == null) {
      logFn = source;
      source = 'generic';
    }

    source = source || 'generic';

    const effects = getEffects();
    let effective = Number(amount) * getChargeMultiplier(effects);

    if (!Number.isFinite(effective) || effective <= 0) return;

    // Keystone: special scrap behavior
    if (source === 'scrap' && effects.eco_echo_keystone) {
      effective *= 2.0;
      if (effective > 0) applyScrapKeystoneBonus(effective, effects, logFn);
    }

    orbCharge += effective;

    while (orbCharge >= ORB_THRESHOLD) {
      orbs++;
      orbCharge -= ORB_THRESHOLD;
    }
  }

  function applyScrapCharge(rawAmount, logFn) {
    addCharge(rawAmount, 'scrap', logFn);
  }
  // ------------------------------------------------------------
  // Orb Forge: target select backdrop wiring
  // ------------------------------------------------------------
  function initForgeSelectBackdrop() {
    const selectEl   = d.getElementById('orb-target-select');
    const backdropEl = d.getElementById('orb-select-backdrop');

    // If the DOM for the forge view isn't mounted yet, bail quietly
    if (!selectEl || !backdropEl) return;

    // Prevent double-binding if we init multiple times
    if (selectEl._rfBackdropWired) return;
    selectEl._rfBackdropWired = true;

    // When the select gains focus, show the invisible backdrop
    selectEl.addEventListener('focus', () => {
      backdropEl.classList.add('active');
    });

    // When the select loses focus, hide the backdrop
    selectEl.addEventListener('blur', () => {
      backdropEl.classList.remove('active');
    });

    // Clicking anywhere on the backdrop closes the select
    backdropEl.addEventListener('click', () => {
      backdropEl.classList.remove('active');
      selectEl.blur(); // closes the native dropdown on desktop
    });
  }

  // ============================================================
  // INCOME SOURCES
  // ============================================================
  function gainBossOrb(depth, logFn) {
    const effects = getEffects();
    const depthLevel = Math.max(1, depth || 1);

    let gainedOrbs = 1;
    let gainedCharge = 0;

    if (effects.forge_orb_income_boss) {
      gainedOrbs += 1;
      gainedCharge += depthLevel * 5.0;
    }

    if (gainedOrbs < 1) gainedOrbs = 1;

    orbs += gainedOrbs;

    // if (logFn) {
    //   const d = depth != null ? depth : '?';
    //   const b = gainedOrbs > 1 ? ` (+${gainedOrbs - 1} bonus)` : '';
    //   logFn(`+${gainedOrbs} Echo Orb from Depth-${d} boss${b}. Total: ${orbs}`);
    // }

    // if (gainedCharge > 0) addCharge(gainedCharge, 'boss', logFn);
  }

  // ============================================================
  // PUBLIC ACCESS / UI HELPERS
  // ============================================================
  function getOrbs() {
    return orbs;
  }

  function getOrbCharge() {
    return orbCharge;
  }

function getOrbState() {
  return { 
    orbs, 
    orbCharge, 
    charge: orbCharge, // legacy alias
    threshold: ORB_THRESHOLD 
  };
}


  function getOrbProfile() {
    const effects = getEffects();

    return {
      power: {
        basePips: 2,
        hasAmplifiedInfusion: !!effects.forge_orb_power_amp,
        hasKeystoneInfusion: !!effects.forge_orb_power_keystone
      },
      types: {
        materialBias: !!effects.forge_orb_type_material,
        influenceBias: !!effects.forge_orb_type_influence,
        shiftLowest: !!effects.forge_orb_type_shift
      },
      income: {
        hasCoreBoost: !!effects.forge_core,
        hasChargeBoost: !!effects.forge_orb_income_charge,
        hasScrapBoost: !!effects.forge_orb_income_scrap,
        bossBonus: !!effects.forge_orb_income_boss
      }
    };
  }

  function reset() {
    orbs = 0;
    orbCharge = 0;
  }

  // ============================================================
  // ORB → ITEM UPGRADE
  // ============================================================
  function useOnItem(item, logFn) {
    if (!item) {
      if (logFn) logFn('No relic selected.');
      return { item, changed: false };
    }
    if (isItemMaxed(item)) {
      if (logFn) logFn(`${item.name} is maxed at ${ORB_ITEM_MAX_TOTAL} total.`);
      return { item, changed: false, maxed: true };
    }

    const ogTotal = item.total;
    const currentUses = typeof item.orbUses === 'number'
      ? item.orbUses
      : 0;

    const cost = computeOrbCost(currentUses);

    if (orbs < cost) {
      if (logFn) {
        logFn(
          `This relic needs ${cost} Echo Orbs for the next infusion ` +
          `(you only have ${orbs}).`
        );
      }
      return { item, changed: false };
    }

    const effects = getEffects();

    orbs -= cost;
    item.orbUses = currentUses + 1;

    const { stats, total, deltas } = applyOrbUpgrade(item, effects);

    // ✅ Stamp upgrade so Title Inventory regression guard will accept it
    item.updatedAt = Date.now();
    item._tiUpdatedAt = item.updatedAt;

    // ✅ Keep Title Inventory copy in sync (if this relic lives there)
    syncToTitleInventoryIfPresent(item, 'orb-upgrade');
    if (logFn) {
      const STR = stats.STR || 0;
      const DEX = stats.DEX || 0;
      const AGI = stats.AGI || 0;
      const INT = stats.INT || 0;

      const infusions = item.orbUses || 0;
      const nextCost = computeOrbCost(infusions);

logFn(
  [
    `Spent ${cost} Echo Orbs on ${item.name}`,
    `Total Infusions: ${infusions}`,
    `Δ Stats:   STR ${deltas.STR}  DEX ${deltas.DEX}  AGI ${deltas.AGI}  INT ${deltas.INT}`,
    `Result:    STR ${STR}  DEX ${DEX}  AGI ${AGI}  INT ${INT}`,
    `Totals:    ${ogTotal} → ${total}`,
    `Next Cost: ${nextCost}`
  ].join('\n')
);


    }

    return { item, changed: true, deltas };
  }

  function previewUseOnItem(item) {
    if (!item) {
      return {
        changed: false,
        stats: null,
        total: null,
        deltas: null,
        previewItem: null
      };
    }

    const effects = getEffects();
    const previewItem = {
      ...item,
      stats: { ...(item.stats || {}) }
    };

    const result = applyOrbUpgrade(previewItem, effects);

    return {
      changed: true,
      stats: { ...result.stats },
      total: result.total,
      deltas: { ...result.deltas },
      previewItem
    };
  }

  function spendOrbs(count, logFn) {
    const n = count | 0;
    if (n <= 0) return false;

    if (orbs < n) {
      if (logFn) logFn(`Not enough Echo Orbs (need ${n}, have ${orbs}).`);
      return false;
    }

    orbs -= n;

    if (logFn) {
      logFn(
        `Spent ${n} Echo Orb${n === 1 ? '' : 's'}. ` +
        `Remaining: ${orbs}.`
      );
    }

    return true;
  }

  // ============================================================
  // EXPORT (IMPORTANT: includes save hooks)
  // ============================================================
  RFNS.orbs = {
    saveKey: 'orbs',
    // State
    reset,
    getOrbs,
    getOrbCharge,
    getOrbState,
    getOrbProfile,

    // Charge
    addCharge,
    applyScrapCharge,

    // Income
    gainBossOrb,

    // Item Infusions
    useOnItem,
    previewUseOnItem,
    computeOrbCost,
    getOrbUsageInfo,
    spendOrbs,
    updateForgeTargetCard,
    initForgeSelectBackdrop,  


    // Save/Load (AUTO-DISCOVERY expects both)
    toSave,
    fromSave,
    applyState
  };

})(window);
