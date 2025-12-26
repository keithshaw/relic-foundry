// rf-items.js
// FULL REBUILD – Skilltree-aligned Item Generator
// Supports: material identity, influence identity, rarity tiers, clean naming,
// predictable power bands, stable item metadata.
// Exports: RF.generateItem()

(function (global) {
  'use strict';

  const RF = global.RF || (global.RF = {});

  // RNG fallback helpers
  const randChoice =
    RF.randChoice ||
    function (arr) {
      return arr[Math.floor(Math.random() * arr.length)];
    };

  const randInt =
    RF.randInt ||
    function (min, max) {
      return Math.floor(Math.random() * (max - min + 1)) + min;
    };

  const clamp =
    RF.clamp ||
    function (v, min, max) {
      return v < min ? min : v > max ? max : v;
    };

  // --------------------------------------------
  // RARITIES — stronger identity & power bands
  // --------------------------------------------
  const RARITIES = ['common', 'rare', 'legendary'];

  const RARITY_ROLLS = {
    common:   { base: 1, bonus: 0, mult: 1.00, min: 1, max: 5 },
    rare:     { base: 2, bonus: 1, mult: 1.25, min: 3, max: 10 },
    legendary:{ base: 6, bonus: 4, mult: 3.00, min: 12, max: 25 }
  };

  const RARITY_CHANCE = {
    common: 90,
    rare: 9.9,
    legendary: 0.1
  };

  // --------------------------------------------
  // MATERIALS — Stat Identity (Forge Tree loves this)
  // --------------------------------------------
  const MATERIALS = [
    'Ash', 'Stone', 'Frost', 'Gale', 'Storm', 'Sun', 'Night', 'Iron'
  ];

  function materialBias(mat) {
    switch (mat) {
      case 'Stone': return { STR: 3, DEX: 0, AGI: 0, INT: 2 };
      case 'Iron':  return { STR: 3, DEX: 1, AGI: 0, INT: 1 };

      case 'Gale':  return { STR: 0, DEX: 2, AGI: 3, INT: 0 };
      case 'Storm': return { STR: 1, DEX: 1, AGI: 3, INT: 0 };

      case 'Ash':   return { STR: 0, DEX: 3, AGI: 2, INT: 0 };
      case 'Sun':   return { STR: 1, DEX: 1, AGI: 1, INT: 2 };

      case 'Night': return { STR: 0, DEX: 1, AGI: 1, INT: 3 };
      case 'Frost': return { STR: 0, DEX: 0, AGI: 1, INT: 3 };

      default:      return { STR: 0, DEX: 0, AGI: 0, INT: 0 };
    }
  }

  // --------------------------------------------
  // INFLUENCE — Stat identity (Combat Tree likes this)
  // --------------------------------------------
  const INFLUENCES = [
    'Might', 'Power', 'Precision', 'Speed', 'Insight', 'Grace'
  ];

  function influenceBias(inf) {
    switch (inf) {
      case 'Might':    return { STR: 3, DEX: 0, AGI: 0, INT: 0 };
      case 'Power':    return { STR: 2, DEX: 1, AGI: 0, INT: 0 };
      case 'Precision':return { STR: 0, DEX: 3, AGI: 0, INT: 0 };
      case 'Speed':    return { STR: 0, DEX: 1, AGI: 3, INT: 0 };
      case 'Insight':  return { STR: 0, DEX: 0, AGI: 0, INT: 3 };
      case 'Grace':    return { STR: 0, DEX: 2, AGI: 2, INT: 0 };
      default:         return { STR: 0, DEX: 0, AGI: 0, INT: 0 };
    }
  }

  // --------------------------------------------
  // SLOTS / SUBTYPES
  // --------------------------------------------
  const WEAPON_SUBTYPES = ['sword', 'axe', 'bow', 'staff', 'dagger', 'greatsword', 'hammer'];
  const ARMOR_SUBTYPES  = ['helm', 'mail', 'plate', 'boots', 'cloak', 'shield', 'crown'];
  const TRINKET_SUBTYPES= ['ring', 'token', 'sigil', 'charm', 'amulet', 'brooch', 'idol', 'orb'];

  function rollSlot() {
    const r = Math.random();
    if (r < 0.40) return 'weapon';
    if (r < 0.75) return 'armor';
    return 'trinket';
  }

  function rollSubtype(slot) {
    if (slot === 'weapon') return randChoice(WEAPON_SUBTYPES);
    if (slot === 'armor')  return randChoice(ARMOR_SUBTYPES);
    return randChoice(TRINKET_SUBTYPES);
  }

  // --------------------------------------------
  // BASE STAT SHAPES PER SLOT/SUBTYPE
  // --------------------------------------------
  function baseSlotStats(slot, subtype) {
    if (slot === 'weapon') {
      return { STR: 4, DEX: subtype === 'bow' ? 4 : 3, AGI: 2, INT: subtype === 'staff' ? 4 : 1 };
    }
    if (slot === 'armor') {
      return { STR: 3, DEX: 1, AGI: 2, INT: 2 };
    }
    // trinkets
    return { STR: 1, DEX: 2, AGI: 2, INT: 3 };
  }

  // --------------------------------------------
  // MAIN STAT ROLLER — final formula
  // --------------------------------------------
  function generateStats(slot, subtype, rarity, material, influence) {
    const rarityCfg = RARITY_ROLLS[rarity] || RARITY_ROLLS.common;
    const baseShape = baseSlotStats(slot, subtype);
    const matBias   = materialBias(material);
    const infBias   = influenceBias(influence);

    const stats = { STR:0, DEX:0, AGI:0, INT:0 };

    for (const k of Object.keys(stats)) {
      let v = 0;

      // slot/subtype identity
      v += baseShape[k];

      // small randomness
      v += randInt(0, rarityCfg.base);

      // rarity scaling
      v *= rarityCfg.mult;

      // material identity
      v += matBias[k];

      // influence identity
      v += infBias[k];

      // final clamp
      stats[k] = clamp(Math.round(v), rarityCfg.min, rarityCfg.max);
    }
    return stats;
  }

  // --------------------------------------------
  // RARITY ROLLER
  // --------------------------------------------
  function rollRarity() {
    const t =
      RARITY_CHANCE.common +
      RARITY_CHANCE.rare +
      RARITY_CHANCE.legendary;

    let r = Math.random() * t;

    if (r < RARITY_CHANCE.common) return 'common';
    r -= RARITY_CHANCE.common;

    if (r < RARITY_CHANCE.rare) return 'rare';
    return 'legendary';
  }

  // --------------------------------------------
  // NAME GENERATION — consistent & readable
  // --------------------------------------------
  function buildName(material, subtype, influence) {
    const prettySubtype = subtype.charAt(0).toUpperCase() + subtype.slice(1);
    return `${material} ${prettySubtype} of ${influence}`;
  }

  // --------------------------------------------
  // MAIN PUBLIC GENERATOR
  // --------------------------------------------
  function generateItem() {
    const slot     = rollSlot();
    const subtype  = rollSubtype(slot);
    const rarity   = rollRarity();
    const material = randChoice(MATERIALS);
    const influence= randChoice(INFLUENCES);

    const stats = generateStats(slot, subtype, rarity, material, influence);

    const total =
      stats.STR + stats.DEX + stats.AGI + stats.INT;

    return {
      id: Date.now() + '-' + Math.random().toString(16).slice(2),

      name: buildName(material, subtype, influence),

      slot,
      subtype,
      rarity,

      // Explicit tags for set logic
      material,
      influence,
      element: material, // backward compatibility

      stats,
      total,

      createdAt: Date.now()
    };
  }

  RF.ITEM_FAMILIES = {
    rarities: RARITIES.slice(),
    materials: MATERIALS.slice(),
    influences: INFLUENCES.slice()
  };

  RF.generateItem = generateItem;

})(window);
