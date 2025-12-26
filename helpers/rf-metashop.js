// helpers/rf-metashop.js
(function (global) {
  'use strict';
  const RFNS = (global.RF = global.RF || {});
  const d = global.document;

  // ----------------------------------------------------
  // Upgrade definitions
  // ----------------------------------------------------
  const UPGRADE_DEFS = {
    // Deep Pockets – flat extra rolls
    'meta-rolls-1': {
      id: 'meta-rolls-1',
      maxRank: 5,
      costs: [1, 10, 100, 1000, 10000],
      values: [10, 100, 1000, 10000, 100000],
      kind: 'rolls',
      label: 'Deep Pockets'
    },

    // Temporal Momentum – roll speed %
    'meta-rolls-2': {
      id: 'meta-rolls-2',
      maxRank: 5,
      costs: [1, 10, 100, 1000, 10000],
      values: [0.01, 0.05, 0.10, 0.50, 1.00], // +1%, +5%, ...
      kind: 'rollSpeed',
      label: 'Temporal Momentum'
    },

    // Echo Overclock – echo XP %
    'meta-rolls-3': {
      id: 'meta-rolls-3',
      maxRank: 5,
      costs: [1, 10, 100, 1000, 10000],
      values: [0.01, 0.10, 0.50, 2.00, 10.00], // +1%, +10%, ...
      kind: 'echoXP',
      label: 'Echo Overclock'
    },
    // Deep Diver — bonus shards for depth > 50 (step shrinks with rank)
    'meta-shards-deep': {
      id: 'meta-shards-deep',
      maxRank: 5,
      costs: [1, 10, 100, 1000, 10000],
      // values = step size per rank: +1 shard per X depths above threshold
      values: [5, 4, 3, 2, 1],
      kind: 'shardsDeep',
      label: 'Deep Diver',
      threshold: 25
    }

  };

  function getUpgradeDef(id) {
    return UPGRADE_DEFS[id] || null;
  }

  // ----------------------------------------------------
  // Internal state
  // ----------------------------------------------------
  const DEFAULT_STATE = {
    shards: 0,
    spent: 0,
    upgrades: {}
  };

let metaState = {
  shards: 0,
  spent: 0,
  upgrades: {}
};

// --- helpers to mirror RF.metaState.total ---
// function getTotalBonusValue(id) {
//   const def = getUpgradeDef(id);
//   if (!def) return 0;

//   const rank = getRank(id);

//   // ✅ Special: Deep Diver uses "step by current rank", not a cumulative sum
//   if (def.kind === 'shardsDeep') {
//     if (!Array.isArray(def.values) || rank <= 0) return 0;
//     return def.values[Math.min(rank - 1, def.values.length - 1)] || 0; // step size
//   }

//   // Default: cumulative sum
//   if (!Array.isArray(def.values)) return 0;
//   let total = 0;
//   for (let i = 0; i < rank && i < def.values.length; i++) {
//     total += def.values[i];
//   }
//   return total;
// }

function readGlobalShards() {
  const coreMeta = RFNS.metaState;
  if (coreMeta && typeof coreMeta.total === 'number') {
    const n = Math.floor(coreMeta.total);
    return n < 0 ? 0 : n;
  }
  return metaState.shards || 0;
}

function writeGlobalShards(v) {
  const n = Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;

  // Update local state used for saving:
  metaState.shards = n;

  // Mirror into the core meta state used by Ascension:
  if (!RFNS.metaState || typeof RFNS.metaState !== 'object') {
    RFNS.metaState = { total: n, hasPrestiged: false, keptRelic: null };
  } else {
    RFNS.metaState.total = n;
  }
}

function cloneState() {
  return {
    shards: readGlobalShards(),
    spent: metaState.spent,
    upgrades: Object.assign({}, metaState.upgrades)
  };
}

function getState() {
  return cloneState();
}

function setState(next) {
  if (!next || typeof next !== 'object') return;

  const shards = Number.isFinite(next.shards)
    ? Math.max(0, Math.floor(next.shards))
    : readGlobalShards();

  const spent = Number.isFinite(next.spent)
    ? Math.max(0, Math.floor(next.spent))
    : 0;

  const upgrades =
    next.upgrades && typeof next.upgrades === 'object' ? next.upgrades : {};

  writeGlobalShards(shards);
  metaState.spent = spent;
  metaState.upgrades = Object.assign({}, upgrades);

  refreshAllUI();
}

// Shards / spent helpers
function getShards() {
  return readGlobalShards();
}
function setShards(v) {
  writeGlobalShards(v);
  refreshCurrencyUI();
}
function addShards(delta) {
  const cur = readGlobalShards();
  const n = Number.isFinite(delta) ? Math.floor(delta) : 0;
  setShards(cur + n);
}


  function getSpent() {
    return metaState.spent || 0;
  }
  function setSpent(v) {
    const n = Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
    metaState.spent = n;
    refreshSpentUI();
  }
  function addSpent(delta) {
    const cur = getSpent();
    const n = Number.isFinite(delta) ? Math.floor(delta) : 0;
    setSpent(cur + n);
  }

  // Rank helpers
  function getRank(id) {
    const r = metaState.upgrades[id];
    return Number.isFinite(r) && r > 0 ? r : 0;
  }

  function setRank(id, rank) {
    const def = getUpgradeDef(id);
    if (!def) return;

    const r = Math.max(0, Math.min(def.maxRank || 1, Math.floor(rank)));
    if (r <= 0) {
      delete metaState.upgrades[id];
    } else {
      metaState.upgrades[id] = r;
    }

    refreshCardUI(id);
  }

  // ----------------------------------------------------
  // Save/Load adapter
  // ----------------------------------------------------
  function toSave() {
  return cloneState();
}

function fromSave(data) {
  if (!data || typeof data !== 'object') return;

  const shards = Number.isFinite(data.shards)
    ? Math.max(0, Math.floor(data.shards))
    : readGlobalShards();

  const spent = Number.isFinite(data.spent)
    ? Math.max(0, Math.floor(data.spent))
    : 0;

  const upgrades =
    data.upgrades && typeof data.upgrades === 'object' ? data.upgrades : {};

  writeGlobalShards(shards);
  metaState.spent = spent;
  metaState.upgrades = Object.assign({}, upgrades);

  refreshAllUI();
}


  // ----------------------------------------------------
  // Cost / bonus math
  // ----------------------------------------------------
  function getNextCost(id) {
    const def = getUpgradeDef(id);
    if (!def) return null;

    const rank = getRank(id);
    const maxRank = def.maxRank || 1;
    if (rank >= maxRank) return null;

    if (Array.isArray(def.costs)) {
      return def.costs[rank] || null;
    }
    const base = def.baseCost || 1;
    const mult = def.costMult || 10;
    return Math.floor(base * Math.pow(mult, rank));
  }

function getTotalBonusValue(id) {
  const def = getUpgradeDef(id);
  if (!def) return 0;

  const rank = getRank(id);
  if (rank <= 0) return 0;

  // ✅ Deep Diver: return CURRENT step size (not cumulative)
  if (def.kind === 'shardsDeep') {
    if (!Array.isArray(def.values)) return 0;
    return def.values[Math.min(rank - 1, def.values.length - 1)] || 0;
  }

  // Default: cumulative sum
  if (!Array.isArray(def.values)) return 0;
  let total = 0;
  for (let i = 0; i < rank && i < def.values.length; i++) {
    total += def.values[i];
  }
  return total;
}

function getDeepDiverBonus(depth) {
  const def = getUpgradeDef('meta-shards-deep');
  if (!def) return 0;

  const rank = getRank(def.id);
  if (rank <= 0) return 0;

  const d = Number.isFinite(depth) ? Math.floor(depth) : 0;
  const thr = Number.isFinite(def.threshold) ? def.threshold : 50;
  if (d <= thr) return 0;

  const step = Array.isArray(def.values)
    ? (def.values[Math.min(rank - 1, def.values.length - 1)] || 0)
    : 0;

  if (!step || step <= 0) return 0;
  return Math.floor((d - thr) / step);
}

function formatBonus(def, total) {
  // Deep Diver: total = current step size (X)
  if (def.kind === 'shardsDeep') {
    const thr = Number.isFinite(def.threshold) ? def.threshold : 50;

    if (!total || total <= 0) return `Depth > ${thr}: +0 shards`;
    if (total === 1) return `Depth > ${thr}: +1 shard per depth`;
    return `Depth > ${thr}: +1 shard / ${total} depths`;
  }

  // Existing upgrades
  if (!total || total <= 0) {
    if (def.kind === 'rolls') return '+0 rolls';
    if (def.kind === 'rollSpeed') return '+0% roll speed';
    if (def.kind === 'echoXP') return '+0% Echo XP';
    return '+0';
  }

  switch (def.kind) {
    case 'rolls':
      return `+${total.toLocaleString('en-US')} rolls`;
    case 'rollSpeed': {
      const pct = total * 100;
      return `+${pct.toFixed(0)}% roll speed`;
    }
    case 'echoXP': {
      const pct = total * 100;
      const str = pct >= 100 ? pct.toFixed(0) : pct.toFixed(1);
      return `+${str}% Echo XP`;
    }
    default:
      return `+${total}`;
  }
}



  function buyUpgrade(id) {
    const def = getUpgradeDef(id);
    if (!def) return { ok: false, reason: 'unknown-upgrade' };

    const rank = getRank(id);
    const maxRank = def.maxRank || 1;

    if (rank >= maxRank) {
      return { ok: false, reason: 'maxed', rank, maxRank };
    }

    const cost = getNextCost(id);
    if (cost == null) {
      return { ok: false, reason: 'no-cost', rank };
    }

    const shards = getShards();
    if (shards < cost) {
      return { ok: false, reason: 'no-shards', cost, shards };
    }

    // Spend + rank up
    setShards(shards - cost);
    addSpent(cost);
    setRank(id, rank + 1);

    // Persist
    if (RFNS.save && typeof RFNS.save.saveNow === 'function') {
      RFNS.save.saveNow('metashop-buy');
    }

    return {
      ok: true,
      id,
      cost,
      newRank: rank + 1,
      shards: getShards()
    };
  }

  // ----------------------------------------------------
  // UI wiring
  // ----------------------------------------------------
  let rootEl = null;
  let totalEl = null;
  let spentEl = null;

  const cardMap = new Map(); // id -> { card, rankEl, costEl, bonusEl, button }

  function refreshCurrencyUI() {
    if (totalEl) {
      totalEl.textContent = getShards().toLocaleString('en-US');
    }
  }

  function refreshSpentUI() {
    if (spentEl) {
      spentEl.textContent = getSpent().toLocaleString('en-US');
    }
  }

  function refreshCardUI(id) {
    const entry = cardMap.get(id);
    const def = getUpgradeDef(id);
    if (!entry || !def) return false;

    const { card, rankEl, costEl, bonusEl, button } = entry;
    const rank = getRank(id);
    const maxRank = def.maxRank || 1;

    let affordable = false;

    // Card-level classes
    card.classList.toggle('metashop-card--active', rank > 0);

    // Progress bar
    const progress = Math.max(0, Math.min(1, rank / maxRank));
    card.style.setProperty('--meta-progress', String(progress));

    // Rank text
    if (rankEl) {
      rankEl.dataset.rank = String(rank);
      rankEl.textContent = `${rank} / ${maxRank}`;
    }

    // Bonus summary
    if (bonusEl) {
      const bonusVal = getTotalBonusValue(id);
      bonusEl.textContent = formatBonus(def, bonusVal);
    }

    const nextCost = getNextCost(id);
    if (!button) return false;

    if (nextCost == null) {
      // Maxed
      if (costEl) {
        costEl.removeAttribute('data-cost');
        costEl.textContent = 'Maxed';
      }
      button.textContent = 'Maxed';
      button.disabled = true;
      button.classList.add('is-disabled');
      card.classList.remove('metashop-card--affordable');
      return false;
    }

    // Cost
    if (costEl) {
      costEl.dataset.cost = String(nextCost);
      costEl.textContent =
        `${nextCost.toLocaleString('en-US')} shard${nextCost === 1 ? '' : 's'}`;
    }

    const canAfford = getShards() >= nextCost;
    affordable = canAfford && rank < maxRank;

    button.disabled = !canAfford;
    button.classList.toggle('is-disabled', !canAfford);
    button.textContent = canAfford ? 'Buy rank' : 'Need shards';

    card.classList.toggle('metashop-card--affordable', affordable);

    return affordable;
  }

  function refreshAllUI() {
    refreshCurrencyUI();
    refreshSpentUI();

    let anyAffordable = false;
    let anyRanked = false;

    cardMap.forEach((_entry, id) => {
      const affordable = refreshCardUI(id);
      if (affordable) anyAffordable = true;
      if (getRank(id) > 0) anyRanked = true;
    });

    if (rootEl) {
      rootEl.classList.toggle('metashop--can-buy', anyAffordable);
      rootEl.classList.toggle('metashop--has-ranks', anyRanked);
    }
  }

  function attachCardHandlers() {
    cardMap.forEach((entry, id) => {
      const { card, button } = entry;
      if (!button) return;

      button.addEventListener('click', () => {
        const res = buyUpgrade(id);

        if (!res.ok) {
          if (res.reason === 'no-shards') {
            card.classList.add('metashop-card--shake');
            setTimeout(() => card.classList.remove('metashop-card--shake'), 180);
          }
          return;
        }
        // UI already updated via setRank/setShards
        refreshAllUI();
      });
    });
  }

  function initMetashop() {
    rootEl = d.getElementById('view-metashop');
    if (!rootEl) return;

    totalEl = rootEl.querySelector('#meta-total');
    spentEl = rootEl.querySelector('#meta-spent');

    const cards = rootEl.querySelectorAll('.metashop-card[data-upgrade-id]');
    cards.forEach((card) => {
      const id = card.getAttribute('data-upgrade-id');
      if (!id) return;

      const rankEl = card.querySelector('.meta-rank');
      const costEl = card.querySelector('.meta-cost');
      const bonusEl = card.querySelector('.bonus-value');

      const button = card.querySelector('.metashop-buy');

      cardMap.set(id, { card, rankEl, costEl, bonusEl, button });
    });

    attachCardHandlers();
    refreshAllUI();
  }

  // ----------------------------------------------------
  // Public API
  // ----------------------------------------------------
  RFNS.metashop = {
    getUpgradeDef,
    getState,
    setState,
    toSave,
    fromSave,
    getShards,
    setShards,
    addShards,
    getSpent,
    setSpent,
    addSpent,
    getRank,
    setRank,
    getNextCost,
    getTotalBonusValue,
    buyUpgrade,
    initMetashop,
    refreshUI: refreshAllUI,
    getDeepDiverBonus
  };

  // Save adapter
  if (RFNS.save && typeof RFNS.save.register === 'function') {
    RFNS.save.register(
      'metashop',
      () => RFNS.metashop.toSave(),
      (data) => RFNS.metashop.fromSave(data),
      { priority: 4, optional: true }
    );
  }

  // Auto-init
  if (d.readyState === 'loading') {
    global.addEventListener('DOMContentLoaded', initMetashop);
  } else {
    initMetashop();
  }
})(window);
