// helpers/rf-hellforge.js
(function (global) {
  'use strict';

  const RFNS = (global.RF = global.RF || {});
  const d = global.document;

  // ============================================================
  // Hell Forge v0 — Chaotic Recombination (inventory -> 1 output or none)
  // - Two inventory items, same rarity, both total < 250
  // - Spend rolls only (default 1000)
  // - Consumes BOTH items
  // - Produces ONE item (mutated tags) or nothing (backlash)
  // ============================================================

// ✅ Post-effects roll after the main outcome (can stack)
const CONFIG = {
  rollCost: 1000,
  maxTotalExclusive: 250,
  backlashChance: 0.05,

  outcomes: [
    { id: 'unchanged', w: 0.25 },
    { id: 'swap_material', w: 0.20 },
    { id: 'swap_influence', w: 0.20 },
    { id: 'swap_both', w: 0.20 },
    { id: 'random_material', w: 0.10 }
  ],

  post: {
    // cap “math-warping” effects so it doesn’t get unreadable
    maxStatWarpEffects: 2,

    effects: {
      lucky:      { chance: 1,   min: 1,   max: 10, metaKey: 'hellforge-luck' },
      scorched:   { chance: 5,   min: 5,   max: 10, metaKey: 'hellforge-stability' },
      fractured:  { chance: 2, min: 2,   max: 10,  metaKey: 'hellforge-chaos' },
      resonant:   { chance: 2,   min: 2,   max: 10,  metaKey: 'hellforge-resonance' },
      polarized:  { chance: 2, min: 2, max: 10,  metaKey: 'hellforge-polarity' }
    }
  }
};

// ✅ SINGLE definition (remove any other HELLFORGE_RUNES in the file)
const HELLFORGE_RUNES = {
  lucky: [
    ['✦'],
    ['✧','✦'],
    ['✶','✦','✧'],
    ['⟡','✦'],
    ['✶','⟡','✦']
  ],
  scorched: [
    ['⟁'],
    ['⟁','≡'],
    ['⟠','≡','⟁'],
    ['⟁','⟁'],
    ['≡','⟠']
  ],
  fractured: [
    ['⧗'],
    ['⧗','⧖'],
    ['⧗','⧖','⧗'],
    ['⧖','⧖']
  ],
  resonant: [
    ['⟐'],
    ['⟐','⟐'],
    ['⟐','⟁'],
    ['⟐','≡','⟐']
  ],
  polarized: [
    ['⇋'],
    ['⇋','⇌'],
    ['⇌','⇋'],
    ['⇋','⇋']
  ]
};



  // ============================================================
  // DOM refs
  // ============================================================
  const el = {
    root: null,
    tabBtn: null,

    aSel: null,
    bSel: null,
    aCard: null,
    bCard: null,

    btn: null,
    cost: null,
    log: null,

    resultCard: null
  };

  // Map select value -> item reference
  let indexA = [];
  let indexB = [];
  let lastResult = null;
  let selectedA = null;
  let selectedB = null;

  let pickerSlot = null;     // 'a' or 'b'
  let pickerIndex = [];      // [{ key, item }]


  // ============================================================
  // Inventory adapters (keep these tolerant)
  // ============================================================
function getInventoryItems() {
  if (RFNS.game && typeof RFNS.game.getInventoryItems === 'function') {
    return RFNS.game.getInventoryItems() || [];
  }
  if (Array.isArray(global.items)) return global.items;
  return [];
}
function normalizeTagsFromName(it) {
  if (!it) return it;

  // 1) material: prefer explicit, else element, else first word of name
  if (!it.material) {
    it.material = it.element || (it.name ? String(it.name).split(' ')[0] : null);
  }

  // 2) influence: parse "of X" from the end of the name
  if (!it.influence && it.name) {
    const m = String(it.name).match(/\sof\s(.+)$/i);
    if (m && m[1]) it.influence = m[1].trim();
  }
// 2.5) also backfill keys if catalog exists
if (!it.materialKey && it.material) {
  const m = resolveMaterial(it.material);
  if (m.key) it.materialKey = m.key;
}
if (!it.influenceKey && it.influence) {
  const inf = resolveInfluence(it.influence);
  if (inf.key) it.influenceKey = inf.key;
}

  // 3) stash a "coreName" (name without material + without "of influence")
  if (!it.coreName && it.name) {
    let core = String(it.name);

    // remove leading material token if it matches
    const mat = it.material ? String(it.material) : '';
    if (mat && core.toLowerCase().startsWith(mat.toLowerCase() + ' ')) {
      core = core.slice(mat.length + 1);
    }

    // remove trailing " of Influence"
    core = core.replace(/\sof\s.+$/i, '').trim();
    it.coreName = core || 'Relic';
  }

  return it;
}
function applyRuneSet(it, type) {
  if (!it || !HELLFORGE_RUNES[type]) return it;

  if (it.hfRuneSetId == null) {
    it.hfRuneSetId = Math.floor(Math.random() * 999999);
  }

  const sets = HELLFORGE_RUNES[type];
  const idx = it.hfRuneSetId % sets.length;
  const choice = sets[idx];

  it.hfRunes = Array.from(new Set([...(it.hfRunes || []), ...choice]));
  return it;
}


function rebuildNameFromTags(it) {
  if (!it) return it;

  const mat = it.material ? String(it.material) : '';
  const inf = it.influence ? String(it.influence) : '';
  const core = it.coreName ? String(it.coreName) : 'Relic';

  // normalize casing
  const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;

  const material = cap(mat);
  const influence = cap(inf);

  let name = '';
  if (material) name += material + ' ';
  name += core;
  if (influence) name += ' of ' + influence;

  it.name = name.trim();
  return it;
}



function removeInventoryItem(target) {
  // ✅ Prefer game source-of-truth inventory API
  try {
    if (RFNS.game) {
      if (typeof RFNS.game.removeInventoryItemById === 'function' && target?.id != null) {
        return !!RFNS.game.removeInventoryItemById(target.id);
      }
      if (typeof RFNS.game.removeInventoryItemRef === 'function') {
        return !!RFNS.game.removeInventoryItemRef(target);
      }
    }
  } catch (_) {}


    // Fallback: if stash.items exists
    if (stash && Array.isArray(stash.items)) {
      const i = stash.items.indexOf(target);
      if (i !== -1) {
        stash.items.splice(i, 1);
        return true;
      }
    }

    return false;
  }

function addInventoryItem(item) {
  // ✅ Prefer game source-of-truth inventory API
  try {
    if (RFNS.game && typeof RFNS.game.addInventoryItem === 'function') {
      return !!RFNS.game.addInventoryItem(item);
    }
  } catch (_) {}

    if (Array.isArray(global.items)) {
      global.items.push(item);
      return true;
    }

    if (stash && Array.isArray(stash.items)) {
      stash.items.push(item);
      return true;
    }

    return false;
  }

  // ============================================================
  // Rolls adapter (very tolerant)
  // ============================================================
  function getRollsAvailable() {
    // Prefer a future API if you add it
    if (RFNS.game && typeof RFNS.game.getRolls === 'function') return RFNS.game.getRolls();

    // Common global variable in your roller code
    if (typeof global.rollsLeft === 'number') return global.rollsLeft;

    // Sometimes stored in run stats/meta; if none, treat as infinite (but disable UI)
    return null;
  }

  function spendRolls(n) {
    if (!n || n <= 0) return true;

    if (RFNS.game && typeof RFNS.game.spendRolls === 'function') {
      return !!RFNS.game.spendRolls(n);
    }

    if (typeof global.rollsLeft === 'number') {
      if (global.rollsLeft < n) return false;
      global.rollsLeft -= n;
      return true;
    }

    return false;
  }

  // ============================================================
  // Helpers
  // ============================================================
  function cloneItem(it) {
    // keep it simple: structured clone via JSON (items are plain data)
    return JSON.parse(JSON.stringify(it));
  }

  function getItemKey(it, idx) {
    // Try stable-ish keys
    if (it && it.id != null) return `id:${it.id}`;
    if (it && it.createdAt != null) return `t:${it.createdAt}`;
    return `i:${idx}`;
  }

  function getDisplayName(it) {
    const name = it?.name || 'Unknown relic';
    const rar = it?.rarity ? String(it.rarity) : '';
    const mat = it?.material ? String(it.material) : '';
    const inf = it?.influence ? String(it.influence) : '';
    const total = typeof it?.total === 'number' ? it.total : computeTotal(it);
    const bits = [rar, mat, inf].filter(Boolean).join(' • ');
    return `${name}${bits ? ` — ${bits}` : ''} (Total ${total})`;
  }
function getMetaBonusValue(key) {
  try {
    const ms = RFNS.metashop;
    if (ms && typeof ms.getTotalBonusValue === 'function') {
      return Number(ms.getTotalBonusValue(key) || 0);
    }
  } catch (_) {}
  return 0;
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function getEffectChance01(effectId) {
  const ef = CONFIG.post?.effects?.[effectId];
  if (!ef) return 0;

  let ch = Number(ef.chance || 0);

  // Meta shaping:
  // - Stability reduces scorched
  // - Luck increases lucky
  const meta = getMetaBonusValue(ef.metaKey);

  // Simple default slope: +0.25% per meta point
  // For scorched, invert (stability makes it less likely)
  const slope = 0.0025;
  if (effectId === 'scorched') ch = ch - meta * slope;
  else ch = ch + meta * slope;

  // IMPORTANT: your config “chance” numbers look like % (1 == 1%)
  // convert to 0..1 probability
  ch = ch / 100;

  return clamp01(ch);
}

function rollEffectPower(effectId) {
  const ef = CONFIG.post?.effects?.[effectId];
  if (!ef) return 0;

  const min = Number(ef.min ?? 0);
  const max = Number(ef.max ?? min);
  if (max <= min) return min;

  return min + Math.random() * (max - min);
}

function ensureNameMark(it, mark) {
  if (!it) return it;
  const m = String(mark || '').trim();
  if (!m) return it;

  const n = String(it.name || '').trim();
  // avoid double-stacking the same mark
  if (n.startsWith(m + ' ')) return it;

  it.name = (m + ' ' + n).trim();
  return it;
}
const STAT_KEYS = ['STR','DEX','AGI','INT'];

function ensureStats(it) {
  it.stats = it.stats || {};
  for (const k of STAT_KEYS) it.stats[k] = Number(it.stats[k] || 0);
  return it;
}

function pickTwoDistinctStats() {
  const a = STAT_KEYS[Math.floor(Math.random() * STAT_KEYS.length)];
  let b = a;
  while (b === a) b = STAT_KEYS[Math.floor(Math.random() * STAT_KEYS.length)];
  return [a, b];
}

function pickOneStatExcluding(exclude) {
  let k = exclude;
  while (k === exclude) k = STAT_KEYS[Math.floor(Math.random() * STAT_KEYS.length)];
  return k;
}

/** Move amount FROM src TO dst (clamped so src never goes < 0) */
function transferStat(it, src, dst, amount) {
  ensureStats(it);
  amount = Math.max(0, Number(amount || 0));
  const take = Math.min(it.stats[src] || 0, amount);
  it.stats[src] = (it.stats[src] || 0) - take;
  it.stats[dst] = (it.stats[dst] || 0) + take;
}

function applyFractured(it, power) {
  if (!it) return it;
  it.hfFractured = true;
  it.hfFracturedPower = Number(power || 1);
  applyRuneSet(it, 'fractured');
  return it;
}

// Resonant: concentrate into 2 stats by pulling from the other two.
// power 1..5 -> pullFraction ~ 0.22..0.42
function applyResonant(it, power) {
  if (!it) return it;
  ensureStats(it);

  const [k1, k2] = pickTwoDistinctStats();
  const others = STAT_KEYS.filter(k => k !== k1 && k !== k2);

  const p = clamp(Number(power || 1), 1, 5);
  const pullFrac = 0.22 + (p - 1) * 0.05; // 0.22..0.42

  // total available to pull from others
  const pool = others.reduce((s,k) => s + (it.stats[k] || 0), 0);
  const pull = pool * pullFrac;

  // split pull across the two chosen stats
  const to1 = pull * (0.5 + (Math.random() * 0.2 - 0.1)); // ~50/50 with wobble
  const to2 = pull - to1;

  // drain from others proportionally
  for (const src of others) {
    const srcVal = it.stats[src] || 0;
    const take = pool > 0 ? (pull * (srcVal / pool)) : 0;
    it.stats[src] = Math.max(0, srcVal - take);
  }

  it.stats[k1] = (it.stats[k1] || 0) + to1;
  it.stats[k2] = (it.stats[k2] || 0) + to2;

  // round to ints (your game looks integer-based)
  for (const k of STAT_KEYS) it.stats[k] = Math.max(0, Math.round(it.stats[k]));

  it.hfResonant = true;
  it.hfResonantPower = p;
  it.hfResonantKeys = [k1, k2];
  applyRuneSet(it, 'resonant');

  it.total = computeTotal(it);
  return it;
}

// Polarized: one stat spikes by stealing from one opposing stat.
// power 0.5..4 -> stealFrac 0.20..0.55
function applyPolarized(it, power) {
  if (!it) return it;
  ensureStats(it);

  const pos = STAT_KEYS[Math.floor(Math.random() * STAT_KEYS.length)];
  const neg = pickOneStatExcluding(pos);

  const p = clamp(Number(power || 1), 0.5, 4);
  const stealFrac = 0.20 + (p - 0.5) * (0.35 / 3.5); // 0.20..0.55

  const stealAmt = Math.round((it.stats[neg] || 0) * stealFrac);
  transferStat(it, neg, pos, stealAmt);

  // keep ints
  for (const k of STAT_KEYS) it.stats[k] = Math.max(0, Math.round(it.stats[k]));

  it.hfPolarized = true;
  it.hfPolarizedPower = p;
  it.hfPolarizedPair = { pos, neg };
  applyRuneSet(it, 'polarized');

  it.total = computeTotal(it);
  return it;
}

function applyLucky(it, power) {
  if (!it) return it;
  ensureStats(it);

  // keep your “+10 all stats” vibe, let power scale it slightly if you want
  const p = clamp(Number(power || 1), 1, 10);
  const add = 10; // keep fixed for now; if you want: Math.round(8 + p * 0.8)

  it.stats.STR += add;
  it.stats.DEX += add;
  it.stats.AGI += add;
  it.stats.INT += add;

  it.hfLucky = true;
  it.hfLuckyPower = p;
  applyRuneSet(it, 'lucky');

  it.total = computeTotal(it);
  return it;
}

function applyScorched(it, power) {
  if (!it) return it;

  it.hfScorched = true;
  it.hfScorchedPower = clamp(Number(power || 1), 1, 10);
  applyRuneSet(it, 'scorched');

  return it;
}



function rollPostEffects(it) {
  if (!it) return { item: it, flags: {} };
  const flags = {};

  const maxWarp = Number(CONFIG.post?.maxStatWarpEffects ?? 2);
  let warpCount = 0;

  // define which effects count as “warp”
  const isWarp = (id) => (id === 'lucky' || id === 'resonant' || id === 'polarized');

  // roll order matters: lucky first is fun, then warps, then cosmetics
  const order = ['lucky', 'resonant', 'polarized', 'scorched', 'fractured'];

  for (const id of order) {
    const ef = CONFIG.post?.effects?.[id];
    if (!ef) continue;

    if (isWarp(id) && warpCount >= maxWarp) continue;

    const ch = getEffectChance01(id);
    if (Math.random() >= ch) continue;

    const power = rollEffectPower(id);

    if (id === 'lucky') applyLucky(it, power);
    else if (id === 'scorched') applyScorched(it, power);
    else if (id === 'fractured') applyFractured(it, power);
    else if (id === 'resonant') applyResonant(it, power);
    else if (id === 'polarized') applyPolarized(it, power);

    flags[id] = true;
    if (isWarp(id)) warpCount++;
  }

  // always keep totals sane
  it.total = computeTotal(it);
  return { item: it, flags };
}


  function computeTotal(it) {
    const s = (it && it.stats) || {};
    return (s.STR || 0) + (s.DEX || 0) + (s.AGI || 0) + (s.INT || 0);
  }

function pickRandomMaterialKeyOrName() {
  const cat = RFNS.setCatalog?.materials;
  if (cat && typeof cat === 'object') {
    const keys = Object.keys(cat);
    if (keys.length) return keys[Math.floor(Math.random() * keys.length)];
  }
  const fallback = ['Iron','Stone','Sun','Night','Frost','Storm','Gale','Ash'];
  return fallback[Math.floor(Math.random() * fallback.length)];
}


  function pickOutcomeId() {
    // backlash separate
    if (Math.random() < CONFIG.backlashChance) return 'backlash';

    const totalW = CONFIG.outcomes.reduce((a, o) => a + o.w, 0);
    let r = Math.random() * totalW;

    for (let i = 0; i < CONFIG.outcomes.length; i++) {
      r -= CONFIG.outcomes[i].w;
      if (r <= 0) return CONFIG.outcomes[i].id;
    }
    return CONFIG.outcomes[CONFIG.outcomes.length - 1].id;
  }

  function validatePair(a, b) {
    if (!a || !b) return 'Pick two relics.';
    if (a === b) return 'Pick two different relics.';

    const ra = a.rarity || '';
    const rb = b.rarity || '';
    if (!ra || !rb || ra !== rb) return 'Both relics must share the same rarity.';

    const ta = typeof a.total === 'number' ? a.total : computeTotal(a);
    const tb = typeof b.total === 'number' ? b.total : computeTotal(b);

    if (ta >= CONFIG.maxTotalExclusive || tb >= CONFIG.maxTotalExclusive) {
      return `Hell Forge v0 only works on relics under Total ${CONFIG.maxTotalExclusive}.`;
    }

    return null;
  }

  function getInfluenceKey(it) {
  if (!it) return null;
  if (it.influenceKey) return String(it.influenceKey);

  // try resolve from display/name
  const inf = resolveInfluence(it.influence);
  return inf.key || null;
}

function getMaterialKey(it) {
  if (!it) return null;
  if (it.materialKey) return String(it.materialKey);

  const m = resolveMaterial(it.material || it.element);
  return m.key || null;
}

function applyInfluenceFromKey(it, key) {
  const cat = RFNS.setCatalog?.influences;
  if (!it) return it;
  if (!key) {
    it.influenceKey = null;
    it.influence = null;
    return it;
  }
  const k = String(key);
  it.influenceKey = k;
  it.influence = (cat && cat[k]?.name) ? String(cat[k].name) : k;
  return it;
}

function applyMaterialFromKey(it, key) {
  const cat = RFNS.setCatalog?.materials;
  if (!it) return it;
  if (!key) {
    it.materialKey = null;
    it.material = null;
    it.element = null;
    return it;
  }
  const k = String(key);
  it.materialKey = k;
  it.material = (cat && cat[k]?.name) ? String(cat[k].name) : k;
  it.element = it.material; // back-compat
  return it;
}

function resolveMaterial(val) {
  const cat = RFNS.setCatalog?.materials;
  if (!cat || !val) return { key: null, name: String(val) };

  const s = String(val);

  // if caller passed a key
  if (cat[s]) return { key: s, name: cat[s]?.name || s };

  // if caller passed a display name, find matching key
  const hitKey = Object.keys(cat).find(k => {
    const nm = cat[k]?.name;
    return nm && String(nm).toLowerCase() === s.toLowerCase();
  });

  if (hitKey) return { key: hitKey, name: cat[hitKey]?.name || s };

  return { key: null, name: s };
}

function resolveInfluence(val) {
  const cat = RFNS.setCatalog?.influences;
  if (!cat || !val) return { key: null, name: String(val) };

  const s = String(val);

  if (cat[s]) return { key: s, name: cat[s]?.name || s };

  const hitKey = Object.keys(cat).find(k => {
    const nm = cat[k]?.name;
    return nm && String(nm).toLowerCase() === s.toLowerCase();
  });

  if (hitKey) return { key: hitKey, name: cat[hitKey]?.name || s };

  return { key: null, name: s };
}

function finalizeHellforgeIdentity(it) {
  if (!it) return it;

  // Normalize against catalog (store both key + display)
  const m = resolveMaterial(it.material);
  const inf = resolveInfluence(it.influence);

  it.materialKey = m.key || it.materialKey || null;
  it.material = m.name;

  it.influenceKey = inf.key || it.influenceKey || null;
  it.influence = inf.name;

  // Back-compat + common sort key
  it.element = it.material;

  it.total = typeof it.total === 'number' ? it.total : computeTotal(it);
  it.updatedAt = Date.now();

  return it;
}

function recombine(aIn, bIn) {
  const A = normalizeTagsFromName(cloneItem(aIn));
  const B = normalizeTagsFromName(cloneItem(bIn));

  const pickA = Math.random() < 0.5;
  const survivor = pickA ? A : B;
  const other = pickA ? B : A;

  const outcome = pickOutcomeId();
const otherMatKey = getMaterialKey(other);
const otherInfKey = getInfluenceKey(other);

if (outcome === 'swap_material') {
  applyMaterialFromKey(survivor, otherMatKey);
}
else if (outcome === 'swap_influence') {
  applyInfluenceFromKey(survivor, otherInfKey);
}
else if (outcome === 'swap_both') {
  applyMaterialFromKey(survivor, otherMatKey);
  applyInfluenceFromKey(survivor, otherInfKey);
}
else if (outcome === 'random_material') {
  // this function returns a key OR a name; resolve it to a key if possible
  const pick = pickRandomMaterialKeyOrName();
  const resolved = resolveMaterial(pick);
  applyMaterialFromKey(survivor, resolved.key || pick);
}

  rebuildNameFromTags(survivor);
  finalizeHellforgeIdentity(survivor);

  survivor.id = `hf-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  survivor.createdAt = Date.now();
  delete survivor._iconSeed;

const aSeed = (A?._iconSeed ?? 0) >>> 0;
const bSeed = (B?._iconSeed ?? 0) >>> 0;
const base = `${A?.id||A?.name||''}|${B?.id||B?.name||''}|${survivor.id}`;
const baseSeed = (global.makeSeedFromString ? global.makeSeedFromString(base) : 0) >>> 0;

survivor._iconSeed = (aSeed ^ (bSeed << 1) ^ baseSeed) >>> 0;

  // (optional) ensure rune choice stays stable too
  if (survivor.hfRuneSetId == null) survivor.hfRuneSetId = survivor._iconSeed % 999999;


  // ✅ roll post-effects (can stack with the above)
  const postRes = rollPostEffects(survivor);

  // If lucky changed stats, rebuild totals + keep name the same (identity mechanic)
  if (postRes.flags.lucky) {
    postRes.item.total = computeTotal(postRes.item);
  }
  applyRunesToName(postRes.item);
  finalizeHellforgeFlags(postRes.item);
  return {
    outcome,
    item: postRes.item,
    survivor: pickA ? 'A' : 'B',
    post: postRes.flags
  };
}




function outcomeText(id, item) {
  let base = '';
  switch (id) {
    case 'backlash': base = 'BACKLASH — both relics are consumed. Nothing survives.'; break;
    case 'unchanged': base = 'One relic survives unchanged.'; break;
    case 'swap_material': base = 'One relic survives with its MATERIAL replaced.'; break;
    case 'swap_influence': base = 'One relic survives with its INFLUENCE replaced.'; break;
    case 'swap_both': base = 'One relic survives with MATERIAL + INFLUENCE replaced.'; break;
    case 'random_material': base = 'One relic survives with a RANDOM MATERIAL.'; break;
    default: base = 'The forge resolves.'; break;
  }

  if (item?.hfLucky) base += '\nLUCKY — +10 to all stats.';
  if (item?.hfScorched) base += '\nSCORCHED — marked by the forge.';
  if (item?.hfFractured) base += '\nFRACTURED — unstable runic fracture.';
if (item?.hfResonant) base += `\nRESONANT — power concentrates (${(item.hfResonantKeys||[]).join('+') || '2 stats'}).`;
if (item?.hfPolarized) base += `\nPOLARIZED — extremes distort (${item.hfPolarizedPair?.pos || '?'} ↑ / ${item.hfPolarizedPair?.neg || '?'} ↓).`;

  return base;
}

  function logLine(s) {
    if (!el.log) return;
    el.log.textContent = (s ? String(s) : '') + '\n' + el.log.textContent;
  }

  // ============================================================
  // Rendering
  // ============================================================
  function renderItemCard(host, item) {
    if (!host) return;

    const icon = host.querySelector('.hf-item-icon');
    const name = host.querySelector('.hf-item-name');
    const meta = host.querySelector('.hf-item-meta');
    const str = host.querySelector('.hf-stat-str');
    const dex = host.querySelector('.hf-stat-dex');
    const agi = host.querySelector('.hf-stat-agi');
    const int = host.querySelector('.hf-stat-int');
    // clear state
    host.classList.remove('hf-is-scorched', 'hf-is-lucky');
    if (item?.hfScorched) host.classList.add('hf-is-scorched');
    if (item?.hfLucky) host.classList.add('hf-is-lucky');


    if (!item) {
      if (icon) icon.innerHTML = '';
      if (name) name.textContent = 'No relic selected';
      if (meta) meta.textContent = 'Pick a relic from your inventory.';
      if (str) str.textContent = '0';
      if (dex) dex.textContent = '0';
      if (agi) agi.textContent = '0';
      if (int) int.textContent = '0';
      return;
    }

    const s = item.stats || {};
    const total = typeof item.total === 'number' ? item.total : computeTotal(item);

if (icon) {
  icon.innerHTML = '';

  // ✅ Make hellforge icon container use the renderer's "small icon" path
  icon.classList.add('slot-icon-shell');

  // ✅ Center + clip (in case canvas still overflows)
  icon.style.display = 'grid';
  icon.style.placeItems = 'center';
  icon.style.overflow = 'hidden';

  if (global.RF && typeof global.RF.drawItemIconInto === 'function') {
    global.RF.drawItemIconInto(icon, item);
  } else if (typeof global.drawItemIconInto === 'function') {
    global.drawItemIconInto(icon, item);
  } else {
    icon.textContent = item.material ? String(item.material).slice(0, 1) : '★';
  }
}


    if (name) name.textContent = item.name || 'Unknown relic';
    if (meta) {
      const bits = [
        item.rarity,
        item.material,
        item.influence,
        `Total ${total}`
      ].filter(Boolean);
      meta.textContent = bits.join(' • ');
    }

    if (str) str.textContent = String(s.STR || 0);
    if (dex) dex.textContent = String(s.DEX || 0);
    if (agi) agi.textContent = String(s.AGI || 0);
    if (int) int.textContent = String(s.INT || 0);
  }



  function findByKey(list, key) {
    if (!key) return null;
    const hit = list.find(o => o.key === key);
    return hit ? hit.item : null;
  }



function getSelectedPair() {
  return { a: selectedA, b: selectedB };
}

function buildPickerIndex() {
  const items = getInventoryItems() || [];
  pickerIndex = items.map((it, idx) => ({ key: getItemKey(it, idx), item: it }));
}

function renderSocket(slot, item) {
  const isA = slot === 'a';
  const btn = isA ? el.slotA : el.slotB;
  const host = isA ? el.slotAIcon : el.slotBIcon;
  const hint = isA ? el.slotAHint : el.slotBHint;

  if (!btn || !host || !hint) return;

  host.innerHTML = '';
  if (!item) {
    btn.classList.remove('is-filled');
    hint.textContent = 'Click to choose';
    return;
  }

  btn.classList.add('is-filled');
  hint.textContent = (item.name || 'Relic').slice(0, 18);

  // draw icon into socket
  host.classList.add('slot-icon-shell');
  host.style.display = 'grid';
  host.style.placeItems = 'center';
  host.style.overflow = 'hidden';

  // draw icon into socket
  const px = 28;
  if (global.RF && typeof global.RF.drawItemIconInto === 'function') {
    global.RF.drawItemIconInto(host, item, px);
  } else if (typeof global.drawItemIconInto === 'function') {
    global.drawItemIconInto(host, item, px);
  } else {
    host.textContent = item.material ? String(item.material).slice(0,1) : '★';
  }
}

function syncUI() {
  // cards
  renderItemCard(el.aCard, selectedA);
  renderItemCard(el.bCard, selectedB);

  // sockets
  renderSocket('a', selectedA);
  renderSocket('b', selectedB);

  // cost + button
  refreshButton();
}

function refreshButton() {
  if (!el.btn) return;

  const rolls = getRollsAvailable();
  const { a, b } = getSelectedPair();
  const err = validatePair(a, b);

  if (el.cost) el.cost.textContent = `${CONFIG.rollCost} rolls`;

  // rolls unknown => disable
  if (rolls == null) {
    el.btn.disabled = true;
    el.btn.textContent = 'ROLLS NOT WIRED';
    return;
  }

  if (err) {
    el.btn.disabled = true;
    el.btn.textContent = err.toUpperCase();
    return;
  }

  if (rolls < CONFIG.rollCost) {
    el.btn.disabled = true;
    el.btn.textContent = `NEED ${CONFIG.rollCost} ROLLS`;
    return;
  }

  el.btn.disabled = false;
  el.btn.textContent = `RECOMBINE`;
}

function openResultModal(outcomeId, item) {
  if (!el.resultModal) return;

if (el.outcomeText) el.outcomeText.textContent = outcomeText(outcomeId, item);

  // render into MODAL card only
  const host = el.resultCardModal;
  if (!host) return;

  if (item) {
    renderItemCard(host, item);

    // force meta line to something nice
    const meta = host.querySelector('.hf-item-meta');
    if (meta) {
      meta.textContent = [
        item?.rarity,
        item?.material,
        item?.influence,
        `Total ${typeof item?.total === 'number' ? item.total : computeTotal(item)}`
      ].filter(Boolean).join(' • ');
    }
  } else {
    // backlash
    renderItemCard(host, null);
    const nm = host.querySelector('.hf-item-name');
    const meta = host.querySelector('.hf-item-meta');
    if (nm) nm.textContent = 'Ash';
    if (meta) meta.textContent = 'Nothing survived the backlash.';
  }

  el.resultModal.classList.remove('hidden');
  d.body.classList.add('rf-modal-open');
}
function finalizeHellforgeFlags(it) {
  if (!it) return it;

  // Ensure rune array exists
  if (!Array.isArray(it.hfRunes)) it.hfRunes = [];

  // Ensure flags bag exists (this is what rf-icons prefers)
  it.flags = it.flags && typeof it.flags === 'object' ? it.flags : {};

  // Backfill from runes if needed (safety)
  const runes = it.hfRunes.join('');
  if (runes && it.hfLucky == null && /✦|✧|✶|⟡/.test(runes)) it.hfLucky = true;
  if (runes && it.hfScorched == null && /⟁|≡|⟠/.test(runes)) it.hfScorched = true;
  if (runes && it.hfFractured == null && /⧗|⧖/.test(runes)) it.hfFractured = true;
  if (runes && it.hfResonant == null && /⟐/.test(runes)) it.hfResonant = true;
  if (runes && it.hfPolarized == null && /⇋|⇌/.test(runes)) it.hfPolarized = true;

  // ✅ Mirror top-level -> flags (so renderer sees it)
  it.flags.hfLucky     = !!it.hfLucky;
  it.flags.hfScorched  = !!it.hfScorched;
  it.flags.hfFractured = !!it.hfFractured;
  it.flags.hfResonant  = !!it.hfResonant;
  it.flags.hfPolarized = !!it.hfPolarized;

  return it;
}



function closeResultModal() {
  if (!el.resultModal) return;
  el.resultModal.classList.add('hidden');
  d.body.classList.remove('rf-modal-open');
}

  function renderResult(item) {
    if (!el.resultCard) return;
    renderItemCard(el.resultCard, item);
  }
function applyRunesToName(it) {
  if (!it || !Array.isArray(it.hfRunes) || !it.hfRunes.length) return it;
  if (it._hfRunesAppliedToName) return it;

  const prefix = it.hfRunes.join('');
  const n = String(it.name || '').trim();

  // avoid double-prefix even if flag missing
  if (!n.startsWith(prefix + ' ')) {
    it.name = `${prefix} ${n}`.trim();
  }

  it._hfRunesAppliedToName = true;
  return it;
}


  // ============================================================
  // Action
  // ============================================================
function onRecombine() {
  const { a, b } = getSelectedPair();
  const err = validatePair(a, b);
  if (err) return;

  const ok = global.confirm(
    `Hell Forge will consume BOTH relics.\n` +
    `Cost: ${CONFIG.rollCost} rolls.\n\nProceed?`
  );
  if (!ok) return;

  if (!spendRolls(CONFIG.rollCost)) {
    logLine(`Not enough rolls. Need ${CONFIG.rollCost}.`);
    refreshButton();
    return;
  }

  // remove inputs
  const removedA = removeInventoryItem(a);
  const removedB = removeInventoryItem(b);

  logLine('— Hell Forge ignites —');
  logLine(`Input A: ${getDisplayName(a)}`);
  logLine(`Input B: ${getDisplayName(b)}`);
  if (!removedA || !removedB) {
    logLine('⚠️ Could not remove one or both inputs from inventory. (Check stash remove API.)');
  }

// snapshot inputs (so log doesn't get confused if objects mutate later)
const snapA = {
  id: a?.id, name: a?.name, material: a?.material || a?.element, influence: a?.influence,
  total: (typeof a?.total === 'number') ? a.total : computeTotal(a)
};
const snapB = {
  id: b?.id, name: b?.name, material: b?.material || b?.element, influence: b?.influence,
  total: (typeof b?.total === 'number') ? b.total : computeTotal(b)
};

const { outcome, item, survivor, post } = recombine(a, b);
logLine(outcomeText(outcome, item));

if (item) {
  const outSnap = {
    id: item?.id, name: item?.name, material: item?.material || item?.element, influence: item?.influence,
    total: (typeof item?.total === 'number') ? item.total : computeTotal(item)
  };

  // figure out which input was chosen as the base
  const base = survivor === 'A' ? snapA : survivor === 'B' ? snapB : null;

  if (base) {
    const dm = (base.material !== outSnap.material) ? `material ${base.material || '—'} → ${outSnap.material || '—'}` : null;
    const di = (base.influence !== outSnap.influence) ? `influence ${base.influence || '—'} → ${outSnap.influence || '—'}` : null;
    const dn = (base.name !== outSnap.name) ? `name "${base.name || '—'}" → "${outSnap.name || '—'}"` : null;

    logLine(`Base: ${survivor} (id ${base.id ?? '—'})`);
    logLine(`Δ: ${[dm, di, dn].filter(Boolean).join(' | ') || '(no visible change)'}`);
  } else {
    // fallback if you don't return survivor yet
    logLine(`Δ: material ${snapA.material || '—'}/${snapB.material || '—'} → ${outSnap.material || '—'}`);
    logLine(`Δ: influence ${snapA.influence || '—'}/${snapB.influence || '—'} → ${outSnap.influence || '—'}`);
  }
}


  let out = null;

  if (item) {
    item.total = typeof item.total === 'number' ? item.total : computeTotal(item);
    item.hellForged = true;
    addInventoryItem(item);
    out = item;
    logLine(`Output: ${getDisplayName(item)}`);
  } else {
    logLine(`Output: (none)`);
  }

  // refresh other UIs
  try { RFNS.stashView?.refresh?.(); RFNS.render?.stash?.(); } catch (_) {}
  try { RFNS.topbar?.refresh?.(); } catch (_) {}

  // show result overlay
  openResultModal(outcome, out);

  // clear altar selections so you must choose again
  selectedA = null;
  selectedB = null;
  syncUI();
}


  // ============================================================
  // UI injection
  // ============================================================
function injectUI(root) {
  root.innerHTML = `
    <div class="hf-root hf-root--dark" id="hf-root">
      <header class="hf-header hf-header--dark">
        <div class="hf-title">
          <div class="hf-title__kicker">Chaotic Recombination</div>
          <div class="hf-title__name">Hell Forge</div>
        </div>

        <div class="hf-costpill hf-costpill--dark">
          <div class="hf-costpill__label">Cost</div>
          <div class="hf-costpill__value" id="hf-cost">—</div>
        </div>
      </header>

      <div class="hf-stage hf-stage--altar">
        <!-- ALTAR -->
        <section class="hf-altar" aria-label="Hellforge Altar">
          <div class="hf-altar__runes" aria-hidden="true">
            <span class="hf-rune"></span><span class="hf-rune"></span><span class="hf-rune"></span>
            <span class="hf-rune"></span><span class="hf-rune"></span><span class="hf-rune"></span>
            <span class="hf-rune"></span><span class="hf-rune"></span><span class="hf-rune"></span>
          </div>

          <div class="hf-altar__row">
            <button class="hf-socketbtn" id="hf-slot-a" type="button" aria-label="Choose Offering A">
              <div class="hf-socketbtn__badge">A</div>
              <div class="hf-socketbtn__icon" id="hf-slot-a-icon"></div>
              <div class="hf-socketbtn__hint" id="hf-slot-a-hint">Click to choose</div>
            </button>

            <div class="hf-channel hf-channel--dark">
              <div class="hf-channel__title">Recombination</div>
              <div class="hf-channel__sub">
                Same rarity • Under Total ${CONFIG.maxTotalExclusive}
              </div>
              <div class="hf-channel__bar"><i></i></div>
            </div>

            <button class="hf-socketbtn" id="hf-slot-b" type="button" aria-label="Choose Offering B">
              <div class="hf-socketbtn__badge">B</div>
              <div class="hf-socketbtn__icon" id="hf-slot-b-icon"></div>
              <div class="hf-socketbtn__hint" id="hf-slot-b-hint">Click to choose</div>
            </button>
          </div>

          <div class="hf-actions hf-actions--altar">
            <button class="btn btn-primary hf-btn hf-btn--hell" id="hf-recombine-btn" disabled>
              RECOMBINE
            </button>

            <div class="hf-warn hf-warn--dark">
              Consumes both offerings. Backlash may leave only ash.
            </div>
          </div>

          <div class="hf-embers hf-embers--dark" aria-hidden="true"></div>
        </section>

        <!-- CARDS -->
        <section class="hf-cards">
          <div class="hf-card hf-card--dark" id="hf-card-a">
            <header class="hf-card__head">
              <div class="hf-item-icon"></div>
              <div class="hf-card__text">
                <div class="hf-item-name">Offering A</div>
                <div class="hf-item-meta">Click slot A to choose a relic.</div>
              </div>
            </header>
            <div class="hf-stats">
              <div class="hf-stat hf-stat--str"><span>STR</span><b class="hf-stat-str">0</b></div>
              <div class="hf-stat hf-stat--dex"><span>DEX</span><b class="hf-stat-dex">0</b></div>
              <div class="hf-stat hf-stat--agi"><span>AGI</span><b class="hf-stat-agi">0</b></div>
              <div class="hf-stat hf-stat--int"><span>INT</span><b class="hf-stat-int">0</b></div>
            </div>
          </div>

          <div class="hf-card hf-card--dark" id="hf-card-b">
            <header class="hf-card__head">
              <div class="hf-item-icon"></div>
              <div class="hf-card__text">
                <div class="hf-item-name">Offering B</div>
                <div class="hf-item-meta">Click slot B to choose a relic.</div>
              </div>
            </header>
            <div class="hf-stats">
              <div class="hf-stat hf-stat--str"><span>STR</span><b class="hf-stat-str">0</b></div>
              <div class="hf-stat hf-stat--dex"><span>DEX</span><b class="hf-stat-dex">0</b></div>
              <div class="hf-stat hf-stat--agi"><span>AGI</span><b class="hf-stat-agi">0</b></div>
              <div class="hf-stat hf-stat--int"><span>INT</span><b class="hf-stat-int">0</b></div>
            </div>
          </div>
        </section>

        <pre id="hf-log" class="hf-log hf-log--dark"></pre>
      </div>

      <!-- PICKER MODAL -->
      <div class="hf-modal hidden" id="hf-picker-modal" role="dialog" aria-modal="true">
        <div class="hf-modal__backdrop" data-close="1"></div>
        <div class="hf-modal__panel">
          <header class="hf-modal__head">
            <div class="hf-modal__title" id="hf-picker-title">Choose Offering</div>
            <button class="hf-x" id="hf-picker-close" type="button" aria-label="Close">✕</button>
          </header>

          <div class="hf-modal__sub" id="hf-picker-sub">
            Select a relic from your inventory.
          </div>

          <div class="hf-list" id="hf-picker-list"></div>
        </div>
      </div>

      <!-- RESULT MODAL -->
      <div class="hf-modal hidden" id="hf-result-modal" role="dialog" aria-modal="true">
        <div class="hf-modal__backdrop" data-close="1"></div>
        <div class="hf-modal__panel hf-modal__panel--result">
          <header class="hf-modal__head">
            <div class="hf-modal__title">Forge Outcome</div>
            <button class="hf-x" id="hf-result-close" type="button" aria-label="Close">✕</button>
          </header>

          <div class="hf-outcome" id="hf-outcome-text">—</div>

          <div class="hf-card hf-card--dark hf-card--resultmodal" id="hf-result-card-modal">
            <header class="hf-card__head">
              <div class="hf-item-icon"></div>
              <div class="hf-card__text">
                <div class="hf-item-name">Result</div>
                <div class="hf-item-meta">—</div>
              </div>
            </header>
            <div class="hf-stats">
              <div class="hf-stat hf-stat--str"><span>STR</span><b class="hf-stat-str">0</b></div>
              <div class="hf-stat hf-stat--dex"><span>DEX</span><b class="hf-stat-dex">0</b></div>
              <div class="hf-stat hf-stat--agi"><span>AGI</span><b class="hf-stat-agi">0</b></div>
              <div class="hf-stat hf-stat--int"><span>INT</span><b class="hf-stat-int">0</b></div>
            </div>
          </div>

          <div class="hf-modal__footer">
            <button class="btn hf-btn hf-btn--ghost" id="hf-result-ok" type="button">Back to altar</button>
          </div>
        </div>
      </div>
    </div>
    <style>
        /* ============================================================
   HELL FORGE — CLEAN LEGIBILITY PASS (DROP-IN)
   Scope: ONLY inside #orb-panel-hellforge and #hf-root
   Goals:
   - consistent tokens + text hierarchy
   - clearer panels / separators
   - modal UX + real hidden behavior
   - icon/canvas scaling that beats inline sizes
   ============================================================ */

/* ---------- ROOT + TOKENS ---------- */
/* Support either structure:
   A) <div id="hf-root" class="hf-root--dark">...</div>
   B) <div id="orb-panel-hellforge"><div id="hf-root">...</div></div>
*/
#orb-panel-hellforge #hf-root,
#hf-root {
  /* Core palette */
  --hf-bg0: #05060f;
  --hf-bg1: rgba(10, 12, 26, 0.92);
  --hf-bg2: rgba(18, 22, 46, 0.92);

  --hf-line: rgba(255, 255, 255, 0.10);
  --hf-line2: rgba(255, 255, 255, 0.16);

  --hf-text: rgba(255, 255, 255, 0.92);
  --hf-muted: rgba(220, 230, 255, 0.70);
  --hf-dim: rgba(220, 230, 255, 0.55);

  --hf-accent1: rgba(41, 224, 255, 0.95);
  --hf-accent2: rgba(255, 179, 71, 0.92);
  --hf-danger: rgba(255, 79, 106, 0.92);
  --hf-good: rgba(53, 227, 155, 0.92);
  --hf-a3: rgba(157, 107, 255, 0.92);

  color: var(--hf-text);
  text-rendering: geometricPrecision;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

/* Subtle text lift on gradients */
#orb-panel-hellforge #hf-root * ,
#hf-root *{
  text-shadow: 0 1px 0 rgba(0,0,0,0.35);
}

/* ---------- LAYOUT WRAPPER ---------- */
#orb-panel-hellforge #hf-root.hf-root,
#hf-root.hf-root{
  display: grid;
  gap: 14px;
  padding: 12px;
}

/* ---------- HEADER ---------- */
#orb-panel-hellforge #hf-root .hf-header,
#hf-root .hf-header{
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  padding: 10px 12px;
  border: 1px solid var(--hf-line);
  border-radius: 14px;
  background:
    radial-gradient(120% 160% at 20% 0%, rgba(41,224,255,.12), transparent 55%),
    radial-gradient(120% 160% at 80% 0%, rgba(255,179,71,.10), transparent 55%),
    linear-gradient(180deg, rgba(255,255,255,.06), rgba(255,255,255,.02));
  box-shadow: 0 10px 30px rgba(0,0,0,.35);
}

#orb-panel-hellforge #hf-root .hf-title__kicker,
#hf-root .hf-title__kicker{
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--hf-dim);
  font-weight: 800;
  font-size: 11px;
}

#orb-panel-hellforge #hf-root .hf-title__name,
#hf-root .hf-title__name{
  color: var(--hf-text);
  font-weight: 900;
  font-size: 20px;
  line-height: 1.05;
}

/* Cost pill */
#orb-panel-hellforge #hf-root .hf-costpill,
#hf-root .hf-costpill{
  display: grid;
  gap: 2px;
  padding: 6px 10px;
  border-radius: 999px;
  border: 1px solid var(--hf-line2);
  background: rgba(0,0,0,0.30);
  box-shadow:
    0 10px 22px rgba(0,0,0,0.35),
    inset 0 1px 0 rgba(255,255,255,0.06);
  text-align: right;
}

#orb-panel-hellforge #hf-root .hf-costpill__label,
#hf-root .hf-costpill__label{
  color: var(--hf-dim);
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  font-size: 10px;
}

#orb-panel-hellforge #hf-root .hf-costpill__value,
#hf-root .hf-costpill__value{
  color: var(--hf-text);
  font-weight: 900;
  font-size: 12px;
}

/* ---------- STAGE GRID ---------- */
#orb-panel-hellforge #hf-root .hf-stage,
#hf-root .hf-stage{
  display: grid;
  gap: 12px;
  grid-template-columns: minmax(240px, 1fr) minmax(280px, 1.2fr) minmax(240px, 1fr);
  grid-template-areas:
    "left cube right"
    "result result result";
  align-items: start;
}

@media (max-width: 980px){
  #orb-panel-hellforge #hf-root .hf-stage,
  #hf-root .hf-stage{
    display:block;
    grid-template-columns: 1fr;
    grid-template-areas:
      "cube"
      "left"
      "right"
      "result";
  }
}
@media (max-width: 1200px){
  #orb-panel-hellforge #hf-root .hf-stage,
  #hf-root .hf-stage{
    display:block;
    grid-template-columns: 1fr;
    grid-template-areas:
      "cube"
      "left"
      "right"
      "result";
  }
}

#orb-panel-hellforge #hf-root .hf-side--left,
#hf-root .hf-side--left{ grid-area: left; }
#orb-panel-hellforge #hf-root .hf-side--right,
#hf-root .hf-side--right{ grid-area: right; }
#orb-panel-hellforge #hf-root .hf-cube,
#hf-root .hf-cube{ grid-area: cube; }
#orb-panel-hellforge #hf-root .hf-result,
#hf-root .hf-result{ grid-area: result; }

/* Panel head */
#orb-panel-hellforge #hf-root .hf-panelhead,
#hf-root .hf-panelhead{
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 0 2px;
  margin-bottom: 6px;
}
#orb-panel-hellforge #hf-root .hf-paneltitle,
#hf-root .hf-paneltitle{
  font-weight: 900;
  letter-spacing: .02em;
}
#orb-panel-hellforge #hf-root .hf-panelhint,
#hf-root .hf-panelhint{
  font-size: 11px;
  color: var(--hf-muted);
  opacity: .85;
}

/* ---------- SELECT ---------- */
#orb-panel-hellforge #hf-root .hf-selectwrap,
#hf-root .hf-selectwrap{ position: relative; margin-bottom: 10px; }

#orb-panel-hellforge #hf-root .hf-select,
#hf-root .hf-select{
  width: 100%;
  appearance: none;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--hf-line);
  background: rgba(0,0,0,.22);
  color: inherit;
  outline: none;
}

#orb-panel-hellforge #hf-root .hf-select:focus,
#hf-root .hf-select:focus{
  border-color: var(--hf-line2);
  box-shadow: 0 0 0 2px rgba(41,224,255,.12);
}

#orb-panel-hellforge #hf-root .hf-selectglow,
#hf-root .hf-selectglow{
  pointer-events: none;
  position: absolute;
  inset: -6px;
  border-radius: 14px;
  background:
    radial-gradient(60% 80% at 30% 0%, rgba(41,224,255,.18), transparent 60%),
    radial-gradient(60% 80% at 70% 0%, rgba(255,179,71,.12), transparent 60%);
  opacity: .65;
  filter: blur(10px);
}

/* ---------- CARDS ---------- */
#orb-panel-hellforge #hf-root .hf-card,
#hf-root .hf-card{
  border-radius: 16px;
  border: 1px solid var(--hf-line);
  background:
    radial-gradient(120% 140% at 30% 0%, rgba(157,107,255,.10), transparent 55%),
    radial-gradient(120% 140% at 70% 0%, rgba(41,224,255,.10), transparent 55%),
    linear-gradient(180deg, rgba(255,255,255,.06), rgba(255,255,255,.02));
  box-shadow: 0 14px 40px rgba(0,0,0,.35);
  overflow: hidden;
}

#orb-panel-hellforge #hf-root .hf-card__head,
#hf-root .hf-card__head{
  display: grid;
  grid-template-columns: 56px 1fr;
  gap: 10px;
  padding: 12px;
  align-items: center;
}

#orb-panel-hellforge #hf-root .hf-item-name,
#hf-root .hf-item-name{
  font-weight: 900;
  line-height: 1.15;
}

#orb-panel-hellforge #hf-root .hf-item-meta,
#hf-root .hf-item-meta{
  font-size: 11px;
  color: var(--hf-muted);
  opacity: .95;
  margin-top: 2px;
}

/* Stats chips */
#orb-panel-hellforge #hf-root .hf-stats,
#hf-root .hf-stats{
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
  padding: 0 12px 12px;
}

#orb-panel-hellforge #hf-root .hf-stat,
#hf-root .hf-stat{
  padding: 8px 10px;
  border-radius: 999px;
  border: 1px solid var(--hf-line);
  background: rgba(0,0,0,.20);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  color: var(--hf-muted);
}
#orb-panel-hellforge #hf-root .hf-stat b,
#hf-root .hf-stat b{
  font-size: 12px;
  color: var(--hf-text);
  font-weight: 900;
}

/* ---------- ICON BOXES + CANVAS OVERRIDES (IMPORTANT) ---------- */
/* Card icons */
#orb-panel-hellforge #hf-root .hf-item-icon,
#hf-root .hf-item-icon{
  width: 56px;
  height: 56px;
  border-radius: 12px;
  border: 1px solid var(--hf-line);
  background:
    radial-gradient(120% 120% at 30% 20%, rgba(41,224,255,.18), rgba(0,0,0,.18)),
    linear-gradient(180deg, rgba(255,255,255,.06), rgba(255,255,255,.02));
  display: grid;
  place-items: center;
  overflow: hidden;
}

/* Socket icons (altar buttons) */
#orb-panel-hellforge #hf-root .hf-socketbtn__icon,
#hf-root .hf-socketbtn__icon{
  width: 44px;
  height: 44px;
  border-radius: 14px;
  border: 1px dashed rgba(255,255,255,.16);
  display: grid;
  place-items: center;
  overflow: hidden;
  background: rgba(0,0,0,.18);
}

/* Picker list icons */
#orb-panel-hellforge #hf-root .hf-pick__icon,
#hf-root .hf-pick__icon{
  width: 44px;
  height: 44px;
  border-radius: 12px;
  border: 1px solid rgba(255,255,255,.12);
  background: rgba(0,0,0,.18);
  overflow: hidden;
  display: grid;
  place-items: center;
}

/* Beat inline canvas sizing from renderer */
#orb-panel-hellforge #hf-root canvas.item-icon-canvas,
#hf-root canvas.item-icon-canvas,
#orb-panel-hellforge #hf-root .item-icon-canvas,
#hf-root .item-icon-canvas{
  width: 100% !important;
  height: 100% !important;
  display: block !important;
}

/* ---------- CUBE / ALTAR ---------- */
#orb-panel-hellforge #hf-root .hf-stage--altar,
#hf-root .hf-stage--altar{
  background:
    radial-gradient(900px 420px at 50% 12%, rgba(41,224,255,0.08), transparent 60%),
    radial-gradient(900px 520px at 50% 78%, rgba(157,107,255,0.10), transparent 60%),
    linear-gradient(180deg, rgba(10,12,26,0.35), rgba(5,6,15,0.35));
  border: 1px solid var(--hf-line);
  box-shadow:
    0 20px 50px rgba(0,0,0,0.55),
    inset 0 1px 0 rgba(255,255,255,0.06);
  border-radius: 18px;
}

#orb-panel-hellforge #hf-root .hf-altar,
#hf-root .hf-altar{
  position: relative;
  border-radius: 18px;
  border: 1px solid var(--hf-line);
  box-shadow: 0 22px 70px rgba(0,0,0,.55);
  overflow: hidden;
  padding: 14px;
}

#orb-panel-hellforge #hf-root .hf-altar__runes,
#hf-root .hf-altar__runes{
  display: grid;
  grid-template-columns: repeat(9, 1fr);
  gap: 6px;
  margin-bottom: 12px;
}

#orb-panel-hellforge #hf-root .hf-rune,
#hf-root .hf-rune{
  height: 6px;
  border-radius: 999px;
  border: 1px solid rgba(255,255,255,.10);
  background:
    linear-gradient(90deg,
      rgba(41,224,255,.00),
      rgba(41,224,255,.22),
      rgba(255,179,71,.20),
      rgba(255,79,106,.10),
      rgba(0,0,0,0));
}

#orb-panel-hellforge #hf-root .hf-altar__row,
#hf-root .hf-altar__row{
  display: grid;
  grid-template-columns: 92px 1fr 92px;
  align-items: center;
  gap: 12px;
}
@media (max-width: 720px){
  #orb-panel-hellforge #hf-root .hf-altar__row,
  #hf-root .hf-altar__row{
    grid-template-columns: 60px 130px 60px;
    font-size: 14px;
  }
}

/* Socket buttons */
#orb-panel-hellforge #hf-root .hf-socketbtn,
#hf-root .hf-socketbtn{
  height: 92px;
  border-radius: 18px;
  border: 1px solid var(--hf-line2);
  background:
    radial-gradient(90% 90% at 30% 20%, rgba(255,79,106,.16), rgba(0,0,0,.22)),
    radial-gradient(90% 90% at 70% 60%, rgba(41,224,255,.10), transparent 60%);
  box-shadow:
    0 18px 50px rgba(0,0,0,.55),
    inset 0 0 0 1px rgba(0,0,0,.25);
  position: relative;
  display: grid;
  place-items: center;
  cursor: pointer;
  transition: transform .08s ease, filter .08s ease;
}
#orb-panel-hellforge #hf-root .hf-socketbtn:hover,
#hf-root .hf-socketbtn:hover{ transform: translateY(-1px); filter: brightness(1.05); }
#orb-panel-hellforge #hf-root .hf-socketbtn:active,
#hf-root .hf-socketbtn:active{ transform: translateY(0px); filter: brightness(.98); }

#orb-panel-hellforge #hf-root .hf-socketbtn__badge,
#hf-root .hf-socketbtn__badge{
  position: absolute;
  top: 8px;
  left: 10px;
  font-weight: 900;
  font-size: 12px;
  opacity: .80;
}

#orb-panel-hellforge #hf-root .hf-socketbtn__hint,
#hf-root .hf-socketbtn__hint{
  margin-top: 6px;
  font-size: 11px;
  color: var(--hf-accent1);
  opacity: .9;
}

#orb-panel-hellforge #hf-root .hf-socketbtn.is-filled,
#hf-root .hf-socketbtn.is-filled{
  border-color: rgba(255,79,106,.55);
  box-shadow:
    0 18px 60px rgba(255,79,106,.12),
    0 18px 50px rgba(0,0,0,.55),
    inset 0 0 0 1px rgba(0,0,0,.25);
}

/* Channel bar */
#orb-panel-hellforge #hf-root .hf-channel,
#hf-root .hf-channel{
  border-radius: 14px;
  border: 1px solid var(--hf-line);
  background:
    radial-gradient(120% 120% at 50% 0%, rgba(255,79,106,.10), transparent 60%),
    rgba(0,0,0,.22);
  padding: 10px 12px;
}

#orb-panel-hellforge #hf-root .hf-channel__title,
#hf-root .hf-channel__title{
  font-weight: 900;
  letter-spacing: .02em;
}

#orb-panel-hellforge #hf-root .hf-channel__sub,
#hf-root .hf-channel__sub{
  font-size: 11px;
  color: var(--hf-text);
  opacity: .9;
  margin-top: 2px;
}

#orb-panel-hellforge #hf-root .hf-channel__bar,
#hf-root .hf-channel__bar{
  height: 10px;
  border-radius: 999px;
  border: 1px solid rgba(255,255,255,.10);
  background: rgba(0,0,0,.25);
  margin-top: 10px;
  overflow: hidden;
}
#orb-panel-hellforge #hf-root .hf-channel__bar i,
#hf-root .hf-channel__bar i{
  display: block;
  height: 100%;
  width: 55%;
  background: linear-gradient(90deg, rgba(41,224,255,.10), rgba(41,224,255,.35), rgba(255,179,71,.30), rgba(255,79,106,.20));
  animation: hfflow 2.4s linear infinite;
}
@keyframes hfflow{
  0%{ transform: translateX(-35%); }
  100%{ transform: translateX(120%); }
}

/* Actions */
#orb-panel-hellforge #hf-root .hf-actions,
#hf-root .hf-actions{
  display: grid;
  gap: 8px;
  margin-top: 12px;
  align-items: center;
  justify-items: center;
}

#orb-panel-hellforge #hf-root .hf-btn,
#hf-root .hf-btn{
  width: 100%;
  border-radius: 14px;
  padding: 12px 14px;
  font-weight: 900;
  letter-spacing: .10em;
  text-transform: uppercase;
  box-shadow: 0 18px 50px rgba(0,0,0,.55);
}

#orb-panel-hellforge #hf-root .hf-warn,
#hf-root .hf-warn{
  font-size: 11px;
  color: var(--hf-danger);
  opacity: .9;
  text-align: center;
  padding: 0 10px 6px;
}

/* Embers overlay */
#orb-panel-hellforge #hf-root .hf-embers,
#hf-root .hf-embers{
  position: absolute;
  inset: -40px;
  background:
    radial-gradient(26px 26px at 18% 22%, rgba(255,79,106,.18), transparent 60%),
    radial-gradient(22px 22px at 70% 35%, rgba(255,179,71,.16), transparent 60%),
    radial-gradient(18px 18px at 42% 70%, rgba(157,107,255,.14), transparent 60%),
    radial-gradient(22px 22px at 84% 78%, rgba(41,224,255,.10), transparent 60%);
  filter: blur(12px);
  pointer-events: none;
  animation: hfSmoke 6s ease-in-out infinite;
}
@keyframes hfSmoke{
  0%,100%{ transform: translateY(0px); opacity: .72; }
  50%{ transform: translateY(10px); opacity: .86; }
}

/* ---------- RESULT PEDESTAL + LOG ---------- */
#orb-panel-hellforge #hf-root .hf-result__pedestal,
#hf-root .hf-result__pedestal{
  position: relative;
  padding: 12px;
  border-radius: 18px;
  border: 1px solid var(--hf-line);
  background: rgba(0,0,0,.14);
  overflow: hidden;
}

#orb-panel-hellforge #hf-root .hf-result__aura,
#hf-root .hf-result__aura{
  position: absolute;
  inset: -40px;
  background:
    radial-gradient(50% 50% at 50% 30%, rgba(53,227,155,.12), transparent 55%),
    radial-gradient(50% 50% at 50% 60%, rgba(41,224,255,.10), transparent 60%),
    radial-gradient(50% 50% at 50% 80%, rgba(255,79,106,.08), transparent 65%);
  filter: blur(12px);
  opacity: .85;
  pointer-events: none;
}

#orb-panel-hellforge #hf-root .hf-log,
#hf-root .hf-log{
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: 14px;
  border: 1px solid var(--hf-line);
  background: rgba(0,0,0,.28);
  max-height: 180px;
  overflow: auto;
}

/* ---------- MODAL UX (NO GLOBAL LEAKS) ---------- */
#orb-panel-hellforge #hf-root .hf-modal,
#hf-root .hf-modal{
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: grid;
}

/* Make "hidden" actually hide */
#orb-panel-hellforge #hf-root .hf-modal.hidden,
#hf-root .hf-modal.hidden{ display: none !important; }

#orb-panel-hellforge #hf-root .hf-modal__backdrop,
#hf-root .hf-modal__backdrop{
  position: absolute;
  inset: 0;
  background: rgba(0,0,0,.72);
  backdrop-filter: blur(8px);
}

#orb-panel-hellforge #hf-root .hf-modal__panel,
#hf-root .hf-modal__panel{
  position: relative;
  z-index: 1;
  width: min(860px, calc(100% - 24px));
  border-radius: 18px;
  border: 1px solid rgba(255,255,255,.12);
  background:
    radial-gradient(140% 160% at 50% 0%, rgba(255,79,106,.16), transparent 55%),
    radial-gradient(140% 160% at 50% 100%, rgba(41,224,255,.10), transparent 60%),
    linear-gradient(180deg, rgba(255,255,255,.06), rgba(0,0,0,.22));
  box-shadow: 0 30px 90px rgba(0,0,0,.70);
  overflow: hidden;
  pointer-events: auto;
}

#orb-panel-hellforge #hf-root .hf-modal__panel--result,
#hf-root .hf-modal__panel--result{
  width: min(720px, calc(100% - 24px));
}

/* Result heat effect */
#orb-panel-hellforge #hf-root .hf-modal__panel--result::before,
#hf-root .hf-modal__panel--result::before{
  content: "";
  position: absolute;
  inset: -40%;
  background:
    radial-gradient(closest-side, rgba(255,80,80,.18), transparent 60%),
    radial-gradient(closest-side, rgba(255,180,60,.10), transparent 55%),
    radial-gradient(closest-side, rgba(120,0,0,.18), transparent 60%);
  filter: blur(10px);
  opacity: .9;
  pointer-events: none;
  animation: hfHeatPulse 2.6s ease-in-out infinite;
}
@keyframes hfHeatPulse{
  0%,100%{ transform: scale(1) rotate(0deg); opacity: .75; }
  50%{ transform: scale(1.03) rotate(1deg); opacity: 1; }
}

#orb-panel-hellforge #hf-root .hf-modal__head,
#hf-root .hf-modal__head{
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  border-bottom: 1px solid rgba(255,255,255,.10);
}

#orb-panel-hellforge #hf-root .hf-modal__title,
#hf-root .hf-modal__title{
  font-weight: 900;
  letter-spacing: .02em;
}

#orb-panel-hellforge #hf-root .hf-x,
#hf-root .hf-x{
  border: 1px solid rgba(255,255,255,.12);
  background: rgba(0,0,0,.18);
  border-radius: 12px;
  padding: 6px 10px;
  cursor: pointer;
}

#orb-panel-hellforge #hf-root .hf-modal__sub,
#hf-root .hf-modal__sub{
  padding: 10px 14px 0;
  color: var(--hf-muted);
  opacity: .95;
  font-size: 12px;
}

#orb-panel-hellforge #hf-root .hf-list,
#hf-root .hf-list{
  padding: 12px 14px 14px;
  display: grid;
  gap: 10px;
  max-height: 58vh;
  overflow: auto;
}

#orb-panel-hellforge #hf-root .hf-pick,
#hf-root .hf-pick{
  border-radius: 14px;
  border: 1px solid rgba(255,255,255,.12);
  background: rgba(0,0,0,.22);
  padding: 10px 12px;
  display: grid;
  grid-template-columns: 44px 1fr auto;
  gap: 10px;
  align-items: center;
  cursor: pointer;
}
#orb-panel-hellforge #hf-root .hf-pick:hover,
#hf-root .hf-pick:hover{
  border-color: rgba(255,79,106,.35);
  background: rgba(0,0,0,.26);
}

#orb-panel-hellforge #hf-root .hf-pick__name,
#hf-root .hf-pick__name{
  color: var(--hf-muted);

  font-weight: 900;
  line-height: 1.1;
}
#orb-panel-hellforge #hf-root .hf-pick__meta,
#hf-root .hf-pick__meta{
  color: var(--hf-muted);
  opacity: .95;
  font-size: 11px;
  margin-top: 2px;
}
#orb-panel-hellforge #hf-root .hf-pick__tag,
#hf-root .hf-pick__tag{
  font-size: 11px;
  color: var(--hf-muted);
  opacity: .85;
  padding-left: 10px;
}

#orb-panel-hellforge #hf-root .hf-outcome,
#hf-root .hf-outcome{
  padding: 12px 14px 0;
  letter-spacing: .04em;
  text-transform: uppercase;
  font-weight: 800;
  opacity: .95;
}

#orb-panel-hellforge #hf-root .hf-modal__footer,
#hf-root .hf-modal__footer{
  padding: 12px 14px 14px;
  display: flex;
  justify-content: flex-end;
  border-top: 1px solid rgba(255,255,255,.10);
}

#orb-panel-hellforge #hf-root .hf-btn--ghost,
#hf-root .hf-btn--ghost{
  border: 1px solid rgba(255,255,255,.14);
  background: rgba(0,0,0,.18);
  border-radius: 14px;
  padding: 10px 12px;
}

/* Optional: lock scroll when modal open (only if you add/remove this class) */
body.rf-modal-open { overflow: hidden; }

/* Optional: if you *intentionally* want to hide the old side-by-side cards area:
   (Comment OUT if you want the cards visible again) */
/* #orb-panel-hellforge #hf-root .hf-cards { display: none !important; } */
/* =========================
   Hellforge post-effects
   (pure cosmetic)
   ========================= */

/* Name tint */
#orb-panel-hellforge #hf-root .hf-card.hf-is-scorched .hf-item-name,
#hf-root .hf-card.hf-is-scorched .hf-item-name{
  color: rgba(255, 140, 110, 0.95);
  text-shadow: 0 1px 0 rgba(0,0,0,0.5), 0 0 16px rgba(255,90,60,0.18);
}

#orb-panel-hellforge #hf-root .hf-card.hf-is-lucky .hf-item-name,
#hf-root .hf-card.hf-is-lucky .hf-item-name{
  color: rgba(255, 230, 140, 0.98);
  text-shadow: 0 1px 0 rgba(0,0,0,0.55), 0 0 18px rgba(255,220,120,0.20);
}

/* Icon heat / gold filters (canvas/img/svg inside icon boxes) */
#orb-panel-hellforge #hf-root .hf-card.hf-is-scorched .hf-item-icon canvas,
#hf-root .hf-card.hf-is-scorched .hf-item-icon canvas,
#orb-panel-hellforge #hf-root .hf-card.hf-is-scorched .hf-item-icon img,
#hf-root .hf-card.hf-is-scorched .hf-item-icon img{
  filter: sepia(0.55) saturate(1.25) contrast(1.05) brightness(0.92);
}

#orb-panel-hellforge #hf-root .hf-card.hf-is-lucky .hf-item-icon canvas,
#hf-root .hf-card.hf-is-lucky .hf-item-icon canvas,
#orb-panel-hellforge #hf-root .hf-card.hf-is-lucky .hf-item-icon img,
#hf-root .hf-card.hf-is-lucky .hf-item-icon img{
  filter: saturate(1.25) brightness(1.05) drop-shadow(0 0 10px rgba(255,220,120,0.25));
}

/* Optional: border accents */
#orb-panel-hellforge #hf-root .hf-card.hf-is-scorched .hf-item-icon,
#hf-root .hf-card.hf-is-scorched .hf-item-icon{
  border-color: rgba(255, 90, 60, 0.28);
}

#orb-panel-hellforge #hf-root .hf-card.hf-is-lucky .hf-item-icon,
#hf-root .hf-card.hf-is-lucky .hf-item-icon{
  border-color: rgba(255, 220, 120, 0.28);
}
.hf-cards{
  display: none;
}
    </style>
  `;

// main UI
el.aCard = root.querySelector('#hf-card-a');
el.bCard = root.querySelector('#hf-card-b');
el.btn  = root.querySelector('#hf-recombine-btn');
el.cost = root.querySelector('#hf-cost');
el.log  = root.querySelector('#hf-log');

el.slotA = root.querySelector('#hf-slot-a');
el.slotB = root.querySelector('#hf-slot-b');
el.slotAIcon = root.querySelector('#hf-slot-a-icon');
el.slotBIcon = root.querySelector('#hf-slot-b-icon');
el.slotAHint = root.querySelector('#hf-slot-a-hint');
el.slotBHint = root.querySelector('#hf-slot-b-hint');

// picker modal
el.pickerModal = root.querySelector('#hf-picker-modal');
el.pickerTitle = root.querySelector('#hf-picker-title');
el.pickerSub   = root.querySelector('#hf-picker-sub');
el.pickerList  = root.querySelector('#hf-picker-list');
el.pickerClose = root.querySelector('#hf-picker-close');

// result modal
el.resultModal = root.querySelector('#hf-result-modal');
el.resultClose = root.querySelector('#hf-result-close');
el.resultOk    = root.querySelector('#hf-result-ok');
el.outcomeText = root.querySelector('#hf-outcome-text');
el.resultCardModal = root.querySelector('#hf-result-card-modal');



  // events are wired in the JS section below
  }
function openPicker(slot) {
  pickerSlot = slot; // 'a' or 'b'
  buildPickerIndex();

  if (!el.pickerModal || !el.pickerList) return;

  el.pickerTitle.textContent = slot === 'a' ? 'Choose Offering A' : 'Choose Offering B';
  el.pickerSub.textContent = 'Pick a legendary relic from your inventory.';

  el.pickerList.innerHTML = '';

  const other = slot === 'a' ? selectedB : selectedA;

// ✅ Filter: LEGENDARIES + under Total cap
const eligible = (pickerIndex || []).filter(({ item }) => {
  const r = (item?.rarity || '').toString().toLowerCase();
  if (r !== 'legendary') return false;

  const total = (typeof item?.total === 'number') ? item.total : computeTotal(item);

  // Match validatePair: must be UNDER 250 (exclusive)
  return total < CONFIG.maxTotalExclusive;

  // If you actually want "250 or less", use:
  // return total <= CONFIG.maxTotalExclusive;
});


  // If none, show empty state + still open modal
  if (!eligible.length) {
    el.pickerSub.textContent = 'No legendary relics found in your inventory.';
    el.pickerList.innerHTML = `<div class="hf-empty">No legendaries available.</div>`;
    el.pickerModal.classList.remove('hidden');
    d.body.classList.add('rf-modal-open');
    return;
  }

  eligible.forEach(({ item }) => {
    // still prevent picking same relic in both slots
    if (other && item === other) return;

    const row = d.createElement('button');
    row.type = 'button';
    row.className = 'hf-pick';

    const icon = d.createElement('div');
    icon.className = 'hf-pick__icon';
    icon.classList.add('slot-icon-shell');
    icon.style.display = 'grid';
    icon.style.placeItems = 'center';
    icon.style.overflow = 'hidden';

    const text = d.createElement('div');

    const nm = d.createElement('div');
    nm.className = 'hf-pick__name';
    nm.textContent = item?.name || 'Unknown relic';

    const meta = d.createElement('div');
    meta.className = 'hf-pick__meta';
    meta.textContent = [
      item?.rarity,
      item?.material,
      item?.influence,
      `Total ${typeof item?.total === 'number' ? item.total : computeTotal(item)}`
    ].filter(Boolean).join(' • ');

    text.appendChild(nm);
    text.appendChild(meta);

    const tag = d.createElement('div');
    tag.className = 'hf-pick__tag';
    tag.textContent = 'Choose';

    row.appendChild(icon);
    row.appendChild(text);
    row.appendChild(tag);

    // icon draw
    try {
      if (global.RF && typeof global.RF.drawItemIconInto === 'function') {
        global.RF.drawItemIconInto(icon, item);
      } else if (typeof global.drawItemIconInto === 'function') {
        global.drawItemIconInto(icon, item);
      } else {
        icon.textContent = item?.material ? String(item.material).slice(0, 1) : '★';
      }
    } catch (_) {}

    row.addEventListener('click', () => {
      if (pickerSlot === 'a') selectedA = item;
      else selectedB = item;

      closePicker();
      syncUI();
    });

    el.pickerList.appendChild(row);
  });

  el.pickerModal.classList.remove('hidden');
  d.body.classList.add('rf-modal-open');
}

function closePicker() {
  if (!el.pickerModal) return;
  el.pickerModal.classList.add('hidden');
  d.body.classList.remove('rf-modal-open');
  pickerSlot = null;
}

  // ============================================================
  // Public lifecycle
  // ============================================================
function mount(rootId) {
  const root = d.getElementById(rootId);
  if (!root) return false;

  // always rebuild UI so edits apply
  el.root = root;
  injectUI(root);

  // wire events (fresh every mount)
  el.slotA?.addEventListener('click', () => openPicker('a'));
  el.slotB?.addEventListener('click', () => openPicker('b'));

  el.pickerClose?.addEventListener('click', closePicker);
  el.resultClose?.addEventListener('click', closeResultModal);
  el.resultOk?.addEventListener('click', closeResultModal);

  el.pickerModal?.addEventListener('click', (e) => {
    if (e.target?.getAttribute?.('data-close') === '1') closePicker();
  });
  el.resultModal?.addEventListener('click', (e) => {
    if (e.target?.getAttribute?.('data-close') === '1') closeResultModal();
  });

  el.btn?.addEventListener('click', onRecombine);

  // FORCE modals shut on entry
  closePicker();
  closeResultModal();

  syncUI();

  root._rfHellForgeMounted = true;
  return true;
}



  function refresh() {
    if (!el.root) return;
    syncUI();
  }


  RFNS.hellforge = {
    mount,
    refresh,
    config: CONFIG
  };
})(window);
