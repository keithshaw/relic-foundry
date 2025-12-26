// rf-stash.js
// Relic Foundry – Stash / Inventory System
// Fully rebuilt for Skill Tree integration, schema safety, and future upgrades.

(function (global) {
  "use strict";

  const RFNS = (global.RF = global.RF || {});

  // =======================================================
  // Core Stash State
  // =======================================================
  let items = [];
  let currentSort = "newest";
  let currentFilter = "all";

  // =======================================================
  // Utility Helpers
  // =======================================================

  function effects() {
    return RFNS.skillEffects || {};
  }

  // Guarantee stats exist and are normalized
  function normalizeStats(raw) {
    return {
      STR: raw?.STR || 0,
      DEX: raw?.DEX || 0,
      AGI: raw?.AGI || 0,
      INT: raw?.INT || 0,
    };
  }

  // Compute total reliably
  function computeTotal(stats) {
    return (
      (stats.STR || 0) +
      (stats.DEX || 0) +
      (stats.AGI || 0) +
      (stats.INT || 0)
      );
  }

  // Rarity ranking (skill tree can modify)
  function rarityRank(r, eff) {
    let base =
    r === "legendary" ? 3 : r === "rare" ? 2 : r === "common" ? 1 : 0;

    // ECON → Legendary Appreciation
    if (eff.econ_stash_rarity_boost && r === "legendary") base += 1;

    return base;
  }

  // Advanced filters (material/influence)
  function passesFilter(it, filter) {
    if (filter === "all") return true;

    switch (filter) {
      case "common":
      case "rare":
      case "legendary":
      return it.rarity === filter;

      case "material":
      return !!it.element;

      case "influence":
      return !!it.influence;

      default:
      return true;
    }
  }

  // =======================================================
  // State Accessors
  // =======================================================

  function getState() {
    return {
      items: items.slice(),
      sort: currentSort,
      filter: currentFilter,
    };
  }

  function reset() {
    items = [];
    currentSort = "newest";
    currentFilter = "all";
  }

  // =======================================================
  // Mutators
  // =======================================================

  function addItem(item) {
    if (!item) return;

    // Schema normalization
    item.stats = normalizeStats(item.stats);
    item.total = computeTotal(item.stats);
    item.createdAt = item.createdAt || Date.now();
    item.rarity = item.rarity || "common";
    item.id = item.id || `it_${Math.random().toString(36).slice(2)}`;

    // Optional new schema fields
    item.element = item.element || null;     // Iron / Ash / Frost / Sun...
    item.influence = item.influence || null; // arcane / holy / void...

    items.push(item);
  }

  function removeItemById(id) {
    const idx = items.findIndex((i) => i.id === id);
    if (idx === -1) return null;
    return items.splice(idx, 1)[0];
  }

  // Used by skills like "Economy → Auto Scrap Commons"
  // function removeByRarity(rarity) {
  //   const removed = [];
  //   const kept = [];
  //   for (const it of items) {
  //     (it.rarity === rarity ? removed : kept).push(it);
  //   }
  //   items = kept;
  //   return removed;
  // }
  function removeByRarity(rarity) {
    const removed = [];
    let write = 0;

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.rarity === rarity) {
        // Scrapped
        removed.push(it);
      } else {
        // Keep in-place, compacting array
        items[write++] = it;
      }
    }

    // Truncate array to new length
    items.length = write;
    return removed;
  }

  function setSort(key) {
    const allowed = [
    "newest",
    "rarity",
    "total",
    "str",
    "dex",
    "agi",
    "int",
    "material",
    "influence",
    ];
    currentSort = allowed.includes(key) ? key : "newest";
  }

  function setFilter(key) {
    const allowed = [
    "all",
    "common",
    "rare",
    "legendary",
    "material",
    "influence",
    ];
    currentFilter = allowed.includes(key) ? key : "all";
  }

  // =======================================================
  // Sorting Helpers
  // =======================================================

  // function compareMaterial(a, b) {
  //   const ea = a.element || "";
  //   const eb = b.element || "";
  //   if (ea !== eb) return ea > eb ? 1 : -1;
  //   return computeTotal(b.stats) - computeTotal(a.stats);
  // }

  // function compareInfluence(a, b) {
  //   const ia = a.influence || "";
  //   const ib = b.influence || "";
  //   if (ia !== ib) return ia > ib ? 1 : -1;
  //   return computeTotal(b.stats) - computeTotal(a.stats);
  // }
  function getSafeTotal(it) {
    if (typeof it.total === "number") return it.total;
    const stats = normalizeStats(it.stats || {});
    const total = computeTotal(stats);
    it.stats = stats;
    it.total = total;
    return total;
  }

  function compareMaterial(a, b) {
    const ea = a.element || "";
    const eb = b.element || "";
    if (ea !== eb) return ea > eb ? 1 : -1;

    const aTot = getSafeTotal(a);
    const bTot = getSafeTotal(b);
    return bTot - aTot;
  }

  function compareInfluence(a, b) {
    const ia = a.influence || "";
    const ib = b.influence || "";
    if (ia !== ib) return ia > ib ? 1 : -1;

    const aTot = getSafeTotal(a);
    const bTot = getSafeTotal(b);
    return bTot - aTot;
  }


  // =======================================================
  // View Layer (Filtered + Sorted)
  // =======================================================

  function getView() {
    const eff = effects();
    const sortKey = currentSort;
    const filterKey = currentFilter;

  // Filter
  let list;
  if (filterKey === "all") {
    // Clone once so we don't mutate base array when sorting
    list = items.slice();
  } else {
    // Manual filter loop is slightly cheaper than .filter for large arrays
    list = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (passesFilter(it, filterKey)) {
        list.push(it);
      }
    }
  }

  // Sort
  list.sort((a, b) => {
    const aStats = a.stats;
    const bStats = b.stats;
    const aTot = typeof a.total === "number" ? a.total : computeTotal(aStats);
    const bTot = typeof b.total === "number" ? b.total : computeTotal(bStats);

    switch (sortKey) {
      case "rarity": {
        const ra = rarityRank(a.rarity, eff);
        const rb = rarityRank(b.rarity, eff);
        if (ra !== rb) return rb - ra;
        return bTot - aTot;
      }

      case "total":
      return bTot - aTot;

      case "str":
      return (bStats.STR - aStats.STR) || (bTot - aTot);

      case "dex":
      return (bStats.DEX - aStats.DEX) || (bTot - aTot);

      case "agi":
      return (bStats.AGI - aStats.AGI) || (bTot - aTot);

      case "int":
      return (bStats.INT - aStats.INT) || (bTot - aTot);

      case "material":
      return compareMaterial(a, b);

      case "influence":
      return compareInfluence(a, b);

      case "newest":
      default:
      return (b.createdAt || 0) - (a.createdAt || 0);
    }
  });

  return list;
}


  // =======================================================
  // Loadout Helpers
  // =======================================================

  function getBestForSlot(slot, limit) {
    const max = typeof limit === "number" ? limit : 5;
    return items
    .filter((it) => !slot || it.slot === slot)
    .sort((a, b) => b.total - a.total)
    .slice(0, max);
  }

  // =======================================================
  // Export API
  // =======================================================

  RFNS.stash = {
    getState,
    getView,
    reset,
    addItem,
    removeItemById,
    removeByRarity,
    setSort,
    setFilter,
    getBestForSlot,
  };
})(window);
