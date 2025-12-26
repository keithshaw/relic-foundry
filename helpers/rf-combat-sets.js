// helpers/rf-combat-sets.js
// Relic Foundry – combat set detection & stat bonuses
// Depends on:
//  - RF.el from rf-dom.js
//  - RF.skillEffects / RF.skillPower from rf-game.js or rf-skilltree.js

(function (global) {
  'use strict';

  const RFNS = (global.RF = global.RF || {});
  const d = global.document;

    // ------------------------------------
  // SET CATALOG (materials + influences)
  // ------------------------------------
  // Fill / tune values here. Values below follow your spec:
  // - Materials: per-piece bonuses apply for pieces > 1 (so piece count 2 => +1 * value, 3 => +2 * value, etc).
  // - Influences: per-piece bonuses apply for pieces > 1 (same rule).
  // You can tune magnitudes freely.
  RFNS.setCatalog = RFNS.setCatalog || {
    materials: {
      iron:    { id: 'iron',    name: 'Iron',    // +2 STR per piece >1
                 perPiece: { type: 'flat', target: 'STR', value: 10 } },
      stone:   { id: 'stone',   name: 'Stone',   // +2 INT per piece >1
                 perPiece: { type: 'flat', target: 'INT', value: 10 } },
      sun:     { id: 'sun',     name: 'Sun',     // +2 AGI per piece >1
                 perPiece: { type: 'flat', target: 'AGI', value: 10 } },
      night:   { id: 'night',   name: 'Night',   // +2 DEX per piece >1
                 perPiece: { type: 'flat', target: 'DEX', value: 10 } },
      frost:   { id: 'frost',   name: 'Frost',   // +1 STR +1 DEX per piece
                 perPieceMulti: [ { type: 'flat', target: 'STR', value: 5 }, { type: 'flat', target: 'DEX', value: 5 } ] },
      storm:   { id: 'storm',   name: 'Storm',   // +1 AGI +1 INT per piece
                 perPieceMulti: [ { type: 'flat', target: 'AGI', value: 5 }, { type: 'flat', target: 'INT', value: 5 } ] },
      gale:    { id: 'gale',    name: 'Gale',    // +1 AGI +1 DEX per piece
                 perPieceMulti: [ { type: 'flat', target: 'AGI', value: 5 }, { type: 'flat', target: 'DEX', value: 5 } ] },
      ash:     { id: 'ash',     name: 'Ash',     // +1 STR +1 INT per piece
                 perPieceMulti: [ { type: 'flat', target: 'STR', value: 5 }, { type: 'flat', target: 'INT', value: 5 } ] }
    },
    influences: {
      Might:     { id: 'Might',     name: 'Might',     field: 'critChance',  perPiece: { type: 'percent', value: 0.05 } }, // +2% crit chance per piece >1
      Power:     { id: 'Power',     name: 'Power',     field: 'damageMult',  perPiece: { type: 'percent', value: 0.05 } }, // +3% damage mult per piece >1
      Precision: { id: 'Precision', name: 'Precision', field: 'hitBonus',    perPiece: { type: 'percent', value: 0.10 } }, // +5% hit per piece >1
      Speed:     { id: 'Speed',     name: 'Speed',     field: 'AP',          perPiece: { type: 'percent',    value: .05    } }, // +.5 AP per piece >1
      Insight:   { id: 'Insight',   name: 'Insight',   field: 'critMult',    perPiece: { type: 'percent', value: 0.10 } }, // +10% crit mult per piece >1
      Grace:     { id: 'Grace',     name: 'Grace',     field: 'HP',          perPiece: { type: 'percent',    value: .10   } }  // +100 HP per piece >1
    }
  };


  // ------------------------------------
  // INTERNAL HELPERS
  // ------------------------------------

  function getMaterialTag(item) {
    if (!item) return null;
    return (
      item.material || // explicit material field
      item.element ||  // e.g. "Iron", "Gale", "Ash"
      null
    );
  }

  function getInfluenceTag(item) {
    if (!item) return null;
    return (
      item.influence ||  // explicit influence field
      item.aspect ||     // alt naming
      item.infusion ||   // alt naming
      null
    );
  }

  function countCombatNodes(effects) {
    if (!effects) return 0;
    let count = 0;
    for (const key in effects) {
      if (!effects[key]) continue;
      if (key === 'combat_core' || key.startsWith('combat_')) {
        count++;
      }
    }
    return count;
  }

  // Designer-configurable defaults: set these at runtime (eg. RF.setThresholds = { material: 3, influence: 2 })
  // - If a threshold value is explicitly set to Infinity, that type is disabled.
  const DEFAULT_MATERIAL_THRESHOLD = 2;
  const DEFAULT_INFLUENCE_THRESHOLD = 2;

  function getMaterialSetThreshold(effects) {
      // FIXED: Material Sets now always require 2 pieces.
      return 2;
  }

function getInfluenceSetThreshold(effects) {
    // FIXED: Influence Sets now always require 2 pieces.
    return 2;
}


  // ------------------------------------
  // PUBLIC: SET CONTEXT
  // ------------------------------------
  // loadout = { weapon, armor, trinket1, trinket2, ... }
  // effects = RF.skillEffects (optional override)
  function computeCombatSetContext(loadout, effectsOverride) {
    const effects = effectsOverride || RFNS.skillEffects || {};

    const matThreshold = getMaterialSetThreshold(effects);
    const infThreshold = getInfluenceSetThreshold(effects);

    const materialCounts = {};
    const influenceCounts = {};

    const slots = loadout || {};
    for (const key of Object.keys(slots)) {
      const it = slots[key];
      if (!it) continue;

      const mat = getMaterialTag(it);
      const inf = getInfluenceTag(it);

      if (mat) {
        materialCounts[mat] = (materialCounts[mat] || 0) + 1;
      }
      if (inf) {
        influenceCounts[inf] = (influenceCounts[inf] || 0) + 1;
      }
    }

    let activeMaterialSets = 0;
    let activeInfluenceSets = 0;
    let hasInfluencePair = false;

    let primaryMaterial = null;
    let primaryMaterialCount = 0;

    for (const mat in materialCounts) {
      const count = materialCounts[mat];
      if (count >= matThreshold && matThreshold !== Infinity) {
        activeMaterialSets++;
      }
      if (count > primaryMaterialCount) {
        primaryMaterialCount = count;
        primaryMaterial = mat;
      }
    }

    let primaryInfluence = null;
    let primaryInfluenceCount = 0;

    for (const inf in influenceCounts) {
      const count = influenceCounts[inf];
      if (count >= infThreshold && infThreshold !== Infinity) {
        activeInfluenceSets++;
      }
      if (count >= 2) {
        hasInfluencePair = true;
      }
      if (count > primaryInfluenceCount) {
        primaryInfluenceCount = count;
        primaryInfluence = inf;
      }
    }

    const combatNodes = countCombatNodes(effects);
    const totalSets = activeMaterialSets + activeInfluenceSets;

return {
      materialCounts,
      influenceCounts,
      activeMaterialSets,
      activeInfluenceSets,
      totalSets,
      hasInfluencePair,
      combatNodes,
      materialThreshold: matThreshold,
      influenceThreshold: infThreshold,
      primaryMaterial,
      primaryMaterialCount,
      primaryInfluence,
      primaryInfluenceCount
    };
  }

// Replacement for applySkillBonusesToStats (around line 238)
// ensure base stats exist BEFORE applying bonuses

function applySkillBonusesToStats(stats, loadout) {
  if (!stats) return stats;

  const result = { ...stats }; // copy from base

  // --- A0. Ensure base combat fields exist BEFORE any math ---
  result.STR        = result.STR        || 0;
  result.DEX        = result.DEX        || 0;
  result.AGI        = result.AGI        || 0;
  result.INT        = result.INT        || 0;

  result.HP         = Number.isFinite(result.HP) ? result.HP : 0;
  result.AP         = Number.isFinite(result.AP) ? result.AP : 0;

  result.hitBonus   = result.hitBonus   || 0;
  result.critChance = result.critChance || 0;
  // If critMult came in as 0/undefined, treat it as 1x
result.critChance = result.critChance || 0;
// critMult is treated as *bonus percent over base*; 0 = no bonus
result.critMult   = Number.isFinite(result.critMult) ? result.critMult : 0;

  result.damageMult = result.damageMult || 1;

  const effects = RFNS.skillEffects || {};
  const sp = RFNS.skillPower || {};
  const catalog = RFNS.setCatalog || { materials: {}, influences: {} };

  const ctx = computeCombatSetContext(loadout, effects);
  const combatNodes = ctx.combatNodes;
  const hasMatSet = ctx.activeMaterialSets > 0;
  const hasInfSet = ctx.activeInfluenceSets > 0;
  const totalSets = ctx.totalSets;
  const hasInfluencePair = ctx.hasInfluencePair;

  // --- BASE & SKILL MULTIPLIERS ---
  const BASE_RESONANT_PER_SET = 0.03; 
  const BASE_ARCHETYPE_PAIR   = 0.05; 
  let multAll = 1;
  let multDEX = 1;
  let multINT = 1;

  // 1. Base resonant sets (apply regardless of skills)
  if (totalSets > 0) {
    multAll *= 1 + BASE_RESONANT_PER_SET * totalSets;
  }

  // 2. Base archetype pair (DEX/INT)
  if (hasInfluencePair) {
    multDEX *= 1 + BASE_ARCHETYPE_PAIR;
    multINT *= 1 + BASE_ARCHETYPE_PAIR;
  }

  // 3. SKILL: combat_core (General Passive)
  if (effects.combat_core) {
    const p = typeof sp.combat_core === 'number' ? sp.combat_core : 1;
    multAll *= 1 + 0.02 * p;
    result.critChance = (result.critChance || 0) + 0.01 * p;
  }

  // 4. SKILL: combat_specialist_1 (Resonant Set Multiplier)
  if (effects.combat_specialist_1 && combatNodes >= 2 && totalSets > 0) {
    const p = typeof sp.combat_specialist_1 === 'number' ? sp.combat_specialist_1 : 1;
    multAll *= 1 + 0.03 * totalSets * p; 
  }

  // 5. SKILL: combat_specialist_2 (Archetype Focus)
  if (effects.combat_specialist_2 && hasInfluencePair) {
    const p = typeof sp.combat_specialist_2 === 'number' ? sp.combat_specialist_2 : 1;
    result.damageMult = (result.damageMult || 1) * (1 + 0.15 * p);
  }

  // 6. SKILL: combat_specialist_3 (Keystone)
  if (effects.combat_specialist_3 && combatNodes >= 4 && hasMatSet && hasInfSet) {
    const p = typeof sp.combat_specialist_3 === 'number' ? sp.combat_specialist_3 : 1;
    result.damageMult = (result.damageMult || 1) * (1 + 0.15 * p);
    result.guaranteedCrits = (result.guaranteedCrits || 0) + 1;
  }
  
  // --- B. Set Synergy Multipliers ---
  let matSynergyMult = 1;
  if (effects['combat_material_1']) matSynergyMult *= 1.50;
  if (effects['combat_material_2']) matSynergyMult *= 1.50;
  if (effects['combat_material_3']) matSynergyMult *= 1.50;

  let infSynergyMult = 1;
  if (effects['combat_influence_1']) infSynergyMult *= 1.50;
  if (effects['combat_influence_2']) infSynergyMult *= 1.50;
  if (effects['combat_influence_3']) infSynergyMult *= 1.50;
  
  // --- C. Single-Set Mastery Bonus ---
  const BASE_MASTERY_PER_PIECE_OVER_3 = 0.02;
  let multMastery = 1;
  if (ctx.primaryMaterialCount > 3) {
    const extra = ctx.primaryMaterialCount - 3;
    multMastery *= 1 + BASE_MASTERY_PER_PIECE_OVER_3 * extra;
  }
  if (ctx.primaryInfluenceCount > 3) {
    const extra = ctx.primaryInfluenceCount - 3;
    multMastery *= 1 + BASE_MASTERY_PER_PIECE_OVER_3 * extra;
  }

  // --- D. Apply multipliers to core stats ---
  result.STR = Math.round(result.STR * multAll * multMastery);
  result.AGI = Math.round(result.AGI * multAll * multMastery);
  result.DEX = Math.round(result.DEX * multAll * multDEX * multMastery);
  result.INT = Math.round(result.INT * multAll * multINT * multMastery);

  // --- E. Stat Milestone Bonus (unchanged) ---
  const STAT_MILESTONE = 50;
  const MILESTONE_BONUSES = {
    STR: { field: 'damageMult', value: 0.03 }, 
    AGI: { field: 'critMult',   value: 0.06 },   
    DEX: { field: 'hitBonus', value: 0.03 }, 
    INT: { field: 'critChance',   value: 0.03 }    
  };
  const coreStats = ['STR', 'AGI', 'DEX', 'INT'];
  for (const stat of coreStats) {
    const value = result[stat] || 0;
    if (value >= STAT_MILESTONE) {
      const milestoneCount = Math.floor(value / STAT_MILESTONE);
      const bonusDef = MILESTONE_BONUSES[stat];
      if (bonusDef) {
        const totalBonus = milestoneCount * bonusDef.value;
        const targetField = bonusDef.field;

        if (targetField === 'damageMult') {
          result[targetField] = (result[targetField] || 1) * (1 + totalBonus);
        } else {
          result[targetField] = (result[targetField] || 0) + totalBonus;
        }
      }
    }
  }

  // --- F. Per-material bonuses (with Synergy Multiplier) ---
  const mats = ctx.materialCounts || {};
  for (const matKey of Object.keys(mats)) {
    const count = mats[matKey];
    if (!count) continue;
    const def = catalog.materials[(matKey || '').toLowerCase()] || catalog.materials[matKey];
    if (!def) continue;

    const extraPieces = Math.max(0, count - 1);
    if (extraPieces === 0) continue; 
    
    const synergyMult = matSynergyMult; 

    const applyEffect = (eff) => {
      const value = eff.value * extraPieces;
      const add  = eff.type === 'flat'    ? Math.round(value * synergyMult) : 0;
      const mult = eff.type === 'percent' ? (1 + value * synergyMult)      : 1;
      const target = eff.target;

      if (eff.type === 'flat') {
        if      (target === 'STR') result.STR += add;
        else if (target === 'DEX') result.DEX += add;
        else if (target === 'AGI') result.AGI += add;
        else if (target === 'INT') result.INT += add;
        else if (target === 'HP')  result.HP  = (result.HP || 0) + add;
      } else if (eff.type === 'percent') {
        if      (target === 'STR') result.STR = Math.round(result.STR * mult);
        else if (target === 'DEX') result.DEX = Math.round(result.DEX * mult);
        else if (target === 'AGI') result.AGI = Math.round(result.AGI * mult);
        else if (target === 'INT') result.INT = Math.round(result.INT * mult);
        else if (target === 'HP')  result.HP  = Math.round(result.HP  * mult);
        else if (target === 'ALL') {
          result.STR = Math.round(result.STR * mult);
          result.DEX = Math.round(result.DEX * mult);
          result.AGI = Math.round(result.AGI * mult);
          result.INT = Math.round(result.INT * mult);
          result.HP  = Math.round(result.HP  * mult);
        }
      }
    };

    if (def.perPiece) applyEffect(def.perPiece);
    if (def.perPieceMulti && Array.isArray(def.perPieceMulti)) {
      def.perPieceMulti.forEach(applyEffect);
    }
  }

  // --- G. Per-influence bonuses (with Synergy Multiplier) ---
  const infs = ctx.influenceCounts || {};
  for (const infKey of Object.keys(infs)) {
    const count = infs[infKey];
    if (!count) continue;
    const def = catalog.influences[infKey] || catalog.influences[(infKey || '').toLowerCase()];
    if (!def) continue;

    const extraPieces = Math.max(0, count - 1);
    if (extraPieces === 0) continue;
    
    const synergyMult = infSynergyMult;

    if (def.perPiece) {
      if (def.perPiece.type === 'flat') {
        const add = def.perPiece.value * extraPieces;
        const finalAdd = Math.round(add * synergyMult);
        const f = def.field;
        // (currently unused, but left here if you want flat AP/HP sets later)
        if (f === 'HP') result.HP += finalAdd;
        if (f === 'AP') result.AP += finalAdd;
      } else if (def.perPiece.type === 'percent') {
        const add = def.perPiece.value * extraPieces;
        const finalAdd = add * synergyMult;
        const f = def.field;
        
        if      (f === 'critChance') result.critChance = (result.critChance || 0) + finalAdd;
        else if (f === 'damageMult') result.damageMult = (result.damageMult || 1) * (1 + finalAdd);
        else if (f === 'hitBonus')   result.hitBonus   = (result.hitBonus   || 0) + finalAdd;
        else if (f === 'critMult') {
          result.critMult = (Number.isFinite(result.critMult) ? result.critMult : 0) + finalAdd;
        }

        else if (f === 'AP') {
          // Accumulate an AP multiplier; applied later in buildPlayerProfile.
          const mult = 1 + finalAdd;
          result.apSpeedMult = (result.apSpeedMult || 1) * mult;
        }

else if (f === 'HP') {
  // Accumulate an HP multiplier; applied later in buildPlayerProfile.
  const mult = 1 + finalAdd;
  result.hpMult = (result.hpMult || 1) * mult;
}


      }
    }
  }

  // --- H. Final cleanup & mirrors ---
  result.total =
    (result.STR || 0) +
    (result.DEX || 0) +
    (result.AGI || 0) +
    (result.INT || 0);

  if (!Number.isFinite(result.HP) || result.HP < 0) result.HP = 0;
  if (!Number.isFinite(result.AP) || result.AP < 0) result.AP = 0;

  if (typeof result.HP === 'number')  result.hpMax = result.HP;
  if (typeof result.AP === 'number')  result.ap    = result.AP;
  if (typeof result.critChance === 'number') result.crit = result.critChance;

  return result;
}




// Replacement for function updateCombatSetMeta(loadout)
function updateCombatSetMeta(loadout) {
  const el = RFNS.el || {};
  if (!el.combatMeta) return;

  const root = el.combatMeta;

  // ------------------------------------
  // 1) SUMMARY LINE (HP / AP / CRIT / DMG)
  // ------------------------------------
    let host = root.querySelector('.combat-set-summary');
    if (!host) {
      host = d.createElement('div');
      host.className = 'combat-set-summary';
      root.appendChild(host);
    }

  const loadoutMeta =
    RFNS.loadout && RFNS.loadout.meta ? RFNS.loadout.meta : null;

  let metaSummary = '';
  if (loadoutMeta && typeof loadoutMeta === 'object') {
    const bits = [];
    if (typeof loadoutMeta.hpMax === 'number')
      bits.push(`HP ${Math.round(loadoutMeta.hpMax)}`);
    if (typeof loadoutMeta.ap === 'number')
      bits.push(`AP ${loadoutMeta.ap}`);
    if (typeof loadoutMeta.critChance === 'number')
      bits.push(`Crit ${Math.round(loadoutMeta.critChance * 100)}%`);
    if (typeof loadoutMeta.damageMult === 'number' && loadoutMeta.damageMult !== 1)
      bits.push(`Dmg ${Math.round(loadoutMeta.damageMult * 100)}%`);
    metaSummary = bits.join(' • ');
  }
  host.textContent = metaSummary || '';

  // ------------------------------------
  // 2) MAIN LIST CONTAINER
  // ------------------------------------
  let echoBonusList = el.echoBonusList;
  if (!echoBonusList || !root.contains(echoBonusList)) {
    echoBonusList = d.createElement('div');
    echoBonusList.className = 'echo-bonus-list';
    root.appendChild(echoBonusList);
    el.echoBonusList = echoBonusList;
  }
  echoBonusList.innerHTML = '';

  const effects = RFNS.skillEffects || {};
  const sp = RFNS.skillPower || {};
  const ctx = computeCombatSetContext(loadout, effects);
  const catalog = RFNS.setCatalog || { materials: {}, influences: {} };

  // Constants (kept from your version)
  const BASE_RESONANT_PER_SET = 0.03;
  const BASE_ARCHETYPE_PAIR = 0.05;
  const BASE_MASTERY_PER_PIECE_OVER_3 = 0.02;
  const SYNERGY_BOOST = 0.50;
  const STAT_MILESTONE = 50;
  const MILESTONE_BONUSES = {
    STR: { field: 'Damage Mult', value: 0.05, suffix: 'x' },
    AGI: { field: 'Hit Bonus', value: 0.05, suffix: '%' },
    DEX: { field: 'Crit Chance', value: 0.05, suffix: '%' },
    INT: { field: 'Crit Mult', value: 0.05, suffix: '%' }
  };

  // Global contribution snapshot (for skill tree section)
  const contributions = {
    combat_core_all: effects.combat_core
      ? (typeof sp.combat_core === 'number' ? 0.02 * sp.combat_core : 0.02)
      : 0,
    combat_core_crit: effects.combat_core
      ? (typeof sp.combat_core === 'number' ? 0.01 * sp.combat_core : 0.01)
      : 0,
    specialist1_perSet: effects.combat_specialist_1
      ? (typeof sp.combat_specialist_1 === 'number'
          ? 0.10 * sp.combat_specialist_1
          : 0.10)
      : 0,
    specialist2_pair: effects.combat_specialist_2
      ? (typeof sp.combat_specialist_2 === 'number'
          ? 0.40 * sp.combat_specialist_2
          : 0.40)
      : 0,
    specialist3_dmg: effects.combat_specialist_3
      ? (typeof sp.combat_specialist_3 === 'number'
          ? 0.30 * sp.combat_specialist_3
          : 0.30)
      : 0,
    matSynergyMult: 1,
    infSynergyMult: 1
  };

  if (effects['combat_material_1'])
    contributions.matSynergyMult *= 1 + SYNERGY_BOOST;
  if (effects['combat_material_2'])
    contributions.matSynergyMult *= 1 + SYNERGY_BOOST;
  if (effects['combat_material_3'])
    contributions.matSynergyMult *= 1 + SYNERGY_BOOST;

  if (effects['combat_influence_1'])
    contributions.infSynergyMult *= 1 + SYNERGY_BOOST;
  if (effects['combat_influence_2'])
    contributions.infSynergyMult *= 1 + SYNERGY_BOOST;
  if (effects['combat_influence_3'])
    contributions.infSynergyMult *= 1 + SYNERGY_BOOST;

  const fmtPct = v => `${Math.round(v * 100)}%`;
  const fmtMult = v => `${Math.round(v * 100)}%`;

  // Helper to make titled sections
  const makeSection = (title) => {
    const sec = d.createElement('div');
    sec.className = 'combat-meta-section';

    const heading = d.createElement('div');
    heading.className = 'combat-meta-heading';
    heading.textContent = title;
    sec.appendChild(heading);

    const body = d.createElement('div');
    body.className = 'combat-meta-body';
    sec.appendChild(body);

    echoBonusList.appendChild(sec);
    return body;
  };

  // Helper to make a row in a section
  const addRow = (body, label, valueText, stateClass) => {
    const row = d.createElement('div');
    row.className = 'combat-meta-row';
    if (stateClass) row.classList.add(stateClass);

    const labelSpan = d.createElement('span');
    labelSpan.className = 'combat-meta-label';
    labelSpan.textContent = label;

    const valueSpan = d.createElement('span');
    valueSpan.className = 'combat-meta-value';
    valueSpan.textContent = valueText;

    row.appendChild(labelSpan);
    row.appendChild(valueSpan);
    body.appendChild(row);
  };

  // ------------------------------------
  // 3) MATERIAL SETS SECTION
  // ------------------------------------
  const matsBody = makeSection('Material Sets');
  const matEntries = Object.entries(ctx.materialCounts || {}).sort(
    (a, b) => b[1] - a[1]
  );

  if (!matEntries.length) {
    addRow(matsBody, 'None', 'No materials equipped that form sets yet.', 'empty');
  } else {
    const threshold = ctx.materialThreshold;
    matEntries.forEach(([matKey, count]) => {
      const def =
        catalog.materials[(matKey || '').toLowerCase()] ||
        catalog.materials[matKey];
      const displayName =
        (def && def.name) ||
        (matKey ? matKey.charAt(0).toUpperCase() + matKey.slice(1) : 'Unknown');

      if (threshold === Infinity) {
        addRow(
          matsBody,
          `${displayName} ×${count}`,
          'Unavailable',
          'blocked'
        );
        return;
      }

      const need = threshold - count;
      const extraPieces = Math.max(0, count - 1);
      const active = count >= threshold;
      const piecesText = `${count}/${threshold} `;

      if (!extraPieces) {
        const text = `${piecesText} – INACTIVE (need ${need} more).`;
        addRow(matsBody, `${displayName} ×${count}`, text, 'potential');
        return;
      }

      let bonuses = [];

      if (def) {
        const matMult = contributions.matSynergyMult;

        const processPieceEffect = (eff) => {
          const baseValue = eff.value * extraPieces;
          if (!baseValue) return;

          if (eff.type === 'flat') {
            const boosted = Math.round(baseValue * matMult);
            const base = Math.round(baseValue);
            const synergy = boosted - base;
            let text = `+${base} ${eff.target}`;
            if (synergy > 0) text += ` (+${synergy})`;
            bonuses.push(text);
          } else if (eff.type === 'percent') {
            const boosted = baseValue * matMult;
            const basePct = Math.round(baseValue * 100);
            const bonusPct = Math.round((boosted - baseValue) * 100);
            const targetLabel =
              eff.target === 'ALL' ? 'all stats' : eff.target;
            let text = `+${basePct}% ${targetLabel}`;
            if (bonusPct > 0) text += ` (+${bonusPct}%)`;
            bonuses.push(text);
          }
        };

        if (def.perPiece) processPieceEffect(def.perPiece);
        if (def.perPieceMulti && Array.isArray(def.perPieceMulti)) {
          def.perPieceMulti.forEach(processPieceEffect);
        }
      }

      // Mastery per-material
      let masteryText = '';
      if (count > 3 && BASE_MASTERY_PER_PIECE_OVER_3 > 0) {
        const masteryBonus = (count - 3) * BASE_MASTERY_PER_PIECE_OVER_3;
        masteryText = `Mastery: +${fmtPct(masteryBonus)} all stats`;
      }

      let valueText;
      if (!active) {
        valueText = `${piecesText} – need ${need} more for set bonus.`;
      } else {
        const parts = [];
        if (bonuses.length) parts.push(bonuses.join(' • '));
        if (masteryText) parts.push(masteryText);
        valueText = `${piecesText} ${parts.join(' • ')}`;
      }

      addRow(
        matsBody,
        `${displayName} ×${count}`,
        valueText,
        active ? 'active' : 'potential'
      );
    });
  }

  // ------------------------------------
  // 4) INFLUENCE SETS SECTION
  // ------------------------------------
  const infBody = makeSection('Influence Sets');
  const infEntries = Object.entries(ctx.influenceCounts || {}).sort(
    (a, b) => b[1] - a[1]
  );

  if (!infEntries.length) {
    addRow(infBody, 'None', 'No influence sets yet.', 'empty');
  } else {
    const threshold = ctx.influenceThreshold;
    infEntries.forEach(([infKey, count]) => {
      const def =
        catalog.influences[infKey] ||
        catalog.influences[(infKey || '').toLowerCase()];
      const displayName =
        (def && def.name) ||
        (infKey ? infKey.charAt(0).toUpperCase() + infKey.slice(1) : 'Unknown');

      if (threshold === Infinity) {
        addRow(
          infBody,
          `${displayName} ×${count}`,
          'Unavailable',
          'blocked'
        );
        return;
      }

      const need = threshold - count;
      const extraPieces = Math.max(0, count - 1);
      const active = count >= threshold;
      const piecesText = `${count}/${threshold} `;

      if (!extraPieces) {
        const text = `${piecesText} – INACTIVE`;
        addRow(infBody, `${displayName} ×${count}`, text, 'potential');
        return;
      }

      let bonuses = [];

      if (def && def.perPiece) {
        const eff = def.perPiece;
        const infMult = contributions.infSynergyMult;
        const baseValue = eff.value * extraPieces;

        if (eff.type === 'flat') {
          const boosted = Math.round(baseValue * infMult);
          const base = Math.round(baseValue);
          const synergy = boosted - base;
          let text = `+${base} ${def.field}`;
          if (synergy > 0) text += ` (+${synergy})`;
          bonuses.push(text);
        } else if (eff.type === 'percent') {
          const boosted = baseValue * infMult;
          const basePct = Math.round(baseValue * 100);
          const bonusPct = Math.round((boosted - baseValue) * 100);
          let text = `+${basePct}% ${def.field}`;
          if (bonusPct > 0) text += ` (+${bonusPct}%)`;
          bonuses.push(text);
        }
      }

      let valueText;
      if (!active) {
        valueText = `${piecesText} – need ${need} more for set bonus.`;
      } else {
        const parts = [];
        if (bonuses.length) parts.push(bonuses.join(' • '));
        valueText = `${piecesText} ${parts.join(' • ')}`;
      }

      addRow(
        infBody,
        `${displayName} ×${count}`,
        valueText,
        active ? 'active' : 'potential'
      );
    });
  }

  // ------------------------------------
  // 5) SKILL TREE BONUSES SECTION
  // ------------------------------------
  const skillBody = makeSection('');
  const skillLines = [];
  let activeBonusCount = 0;

  // Resonent base per set
  if (ctx.totalSets > 0) {
    const base = BASE_RESONANT_PER_SET * ctx.totalSets;
    skillLines.push({
      name: 'Resonance (Passve)',
      text: `+${fmtMult(base)} stats, ${ctx.totalSets} active set(s)`,
      active: true
    });
    activeBonusCount++;
  }

  // Set Mastery (overall)
  let totalMasteryBonus = 0;
  if (ctx.primaryMaterialCount > 3) {
    totalMasteryBonus += (ctx.primaryMaterialCount - 3) * BASE_MASTERY_PER_PIECE_OVER_3;
  }
  if (ctx.primaryInfluenceCount > 3) {
    totalMasteryBonus += (ctx.primaryInfluenceCount - 3) * BASE_MASTERY_PER_PIECE_OVER_3;
  }
  if (totalMasteryBonus > 0) {
    skillLines.push({
      name: 'Set Mastery',
      text: `+${fmtMult(totalMasteryBonus)} stats`,
      active: true
    });
    activeBonusCount++;
  }

  // Core passive
  if (contributions.combat_core_all > 0) {
    const dmgPct = fmtPct(contributions.combat_core_all);
    const critPct = fmtPct(contributions.combat_core_crit);
    skillLines.push({
      name: 'Echo Instinct (Core)',
      text: `+${dmgPct} stats, +${critPct} crit`,
      active: true
    });
    activeBonusCount++;
  }

  // Specialist 1
  if (contributions.specialist1_perSet > 0) {
    const perSet = contributions.specialist1_perSet;
    const total = perSet * ctx.totalSets;
    const unlocked = ctx.combatNodes >= 2 && ctx.totalSets > 0;
    let text = `+${fmtMult(perSet)} damage per active set (${ctx.totalSets} set(s) → ${fmtMult(total)}). `;
    text += unlocked
      ? 'Active.'
      : 'Locked.';
    skillLines.push({
      name: 'Resonant Specialist I',
      text,
      active: unlocked
    });
    if (unlocked) activeBonusCount++;
  }

  // Specialist 2
  if (contributions.specialist2_pair > 0) {
    const bonus = contributions.specialist2_pair;
    const unlocked = ctx.hasInfluencePair;
    let text = `+${fmtPct(bonus)} DEX & INT`;
    text += unlocked
      ? 'Active (pair equipped).'
      : 'Locked (no influence pair yet).';
    skillLines.push({
      name: 'Resonant Specialist II',
      text,
      active: unlocked
    });
    if (unlocked) activeBonusCount++;
  }

  // Specialist 3
  if (contributions.specialist3_dmg > 0) {
    const dmgPct = fmtPct(contributions.specialist3_dmg);
    const unlocked =
      ctx.combatNodes >= 4 &&
      ctx.activeMaterialSets > 0 &&
      ctx.activeInfluenceSets > 0;
    let text = `+${dmgPct} final damage & +1 guaranteed crit per duel. `;
    text += unlocked
      ? 'Active'
      : 'Locked';
    skillLines.push({
      name: 'Echo Archetype Keystone',
      text,
      active: unlocked
    });
    if (unlocked) activeBonusCount++;
  }

  // Synergy context
  if (contributions.matSynergyMult > 1) {
    const bonusPct = fmtPct(contributions.matSynergyMult - 1);
    skillLines.push({
      name: 'Material Synergy',
      text: `All material bonuses +${bonusPct}.`,
      active: true
    });
    activeBonusCount++;
  }
  if (contributions.infSynergyMult > 1) {
    const bonusPct = fmtPct(contributions.infSynergyMult - 1);
    skillLines.push({
      name: 'Influence Synergy',
      text: `All influence bonuses +${bonusPct}.`,
      active: true
    });
    activeBonusCount++;
  }

  // Stat milestones (from meta)
  const metaStats = loadoutMeta || null;
  if (metaStats) {
    const milestoneBits = [];
    for (const stat of ['STR', 'AGI', 'DEX', 'INT']) {
      const value = metaStats[stat] || 0;
      if (value >= STAT_MILESTONE) {
        const milestoneCount = Math.floor(value / STAT_MILESTONE);
        const bonusDef = MILESTONE_BONUSES[stat];
        if (bonusDef) {
          const totalBonus = milestoneCount * bonusDef.value;
          const pct = Math.round(totalBonus * 100);
          milestoneBits.push(`${stat} (${milestoneCount}) → +${pct}% ${bonusDef.field}`);
        }
      }
    }
    if (milestoneBits.length) {
      skillLines.push({
        name: `Stat Milestones (per ${STAT_MILESTONE})`,
        text: milestoneBits.join(' / '),
        active: true
      });
      activeBonusCount++;
    }
  }

  if (skillLines.length === 0) {
    addRow(skillBody, 'None', 'No combat skill bonuses yet.', 'empty');
  } else {
    // Add header row summarizing active bonuses
    const headerRow = d.createElement('div');
    headerRow.className = 'combat-meta-row skill-summary-row';
    headerRow.textContent =
      activeBonusCount > 0
        ? `Skill Bonuses: ${activeBonusCount}`
        : 'No skill bonuses currently active.';
    skillBody.appendChild(headerRow);

    skillLines.forEach(line => {
      addRow(
        skillBody,
        line.name,
        line.text,
        line.active ? 'active' : 'locked'
      );
    });
  }

  // If absolutely nothing rendered, show a generic empty state
  if (!echoBonusList.children.length) {
    const empty = d.createElement('div');
    empty.className = 'echo-bonus-empty';
    empty.innerHTML =
      'No set or skill bonuses yet.<span class="sub">Equip matching relics and unlock combat nodes to see bonuses here.</span>';
    echoBonusList.appendChild(empty);
  }
  // Mirror the same combat meta UI into the loadout screen, if present.
  const gearRoot = d.getElementById('combatMeta-gear');
  if (gearRoot) {
    // Copy everything we just rendered into the main combat meta root
    gearRoot.innerHTML = root.innerHTML;
  }

}


  RFNS.combatSets = {
    computeCombatSetContext,
    applySkillBonusesToStats,
    updateCombatSetMeta
  };
})(window);


