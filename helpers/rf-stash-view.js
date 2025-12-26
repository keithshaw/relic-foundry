// helpers/rf-stash-view.js
// Relic Foundry – Stash view + sort/filter rendering helper
// Uses RF.el + RF.render, but does NOT own the items array.
// rf-game passes in a context when it wants the stash rendered.

(function (global) {
  'use strict';

  const RFNS = (global.RF = global.RF || {});
  const d = global.document;

  // Throttling for auto-roll spam
  let lastRenderTime = 0;
  let scheduled = false;
  const STASH_RENDER_MIN_MS_AUTO = 400;

  // Last context we received from rf-game (items, sort/filter, etc.)
  let lastCtx = null;

  function rarityRank(r) {
    if (r === 'legendary') return 3;
    if (r === 'rare') return 2;
    if (r === 'common') return 1;
    return 0;
  }

  /**
   * items: Array<item>
   * sortKey: 'newest' | 'rarity' | 'total' | 'str' | 'int' | 'dex' | 'agi'
   * rarityKey: 'all' | 'common' | 'rare' | 'legendary'
   * typeKey: 'all' | 'weapon' | 'armor' | 'trinket'
   * materialKey: 'all' | 'stone' | 'iron' | 'gale' | 'ash' | 'sun' | 'night' | 'frost'
   * influenceKey: 'all' | 'might' | 'power' | 'precision' | 'speed' | 'insight' | 'grace'
   */
  function getFilteredSortedItems(
    items,
    sortKey,
    rarityKey,
    typeKey,
    materialKey,
    influenceKey
  ) {
    let list = items.slice();

    const rarityFilter =
      rarityKey && rarityKey !== 'all' ? rarityKey : null;
    const typeFilter =
      typeKey && typeKey !== 'all' ? typeKey : null;
    const materialFilter =
      materialKey && materialKey !== 'all' ? materialKey : null;
    const influenceFilter =
      influenceKey && influenceKey !== 'all' ? influenceKey : null;

    if (rarityFilter || typeFilter || materialFilter || influenceFilter) {
      list = list.filter(it => {
        if (!it) return false;

        // rarity
        if (rarityFilter && it.rarity !== rarityFilter) return false;

        // type (slot)
        if (typeFilter) {
          const slot = (it.slot || '').toLowerCase();
          if (slot !== typeFilter) return false;
        }

        // material (element / material tag)
        if (materialFilter) {
          const mat = (
            it.element ||
            it.material ||
            ''
          ).toLowerCase();
          if (mat !== materialFilter) return false;
        }

        // influence (influence / inf tag)
        if (influenceFilter) {
          const inf = (
            it.influence ||
            it.inf ||
            ''
          ).toLowerCase();
          if (inf !== influenceFilter) return false;
        }

        return true;
      });
    }

    // Sort
    list.sort((a, b) => {
      const aStats = a.stats || {};
      const bStats = b.stats || {};
      const aCreated = a.createdAt || 0;
      const bCreated = b.createdAt || 0;
      const aTotal = a.total || 0;
      const bTotal = b.total || 0;

      switch (sortKey) {
        case 'rarity': {
          const ra = rarityRank(a.rarity);
          const rb = rarityRank(b.rarity);
          if (rb !== ra) return rb - ra; // higher rarity first
          if (bTotal !== aTotal) return bTotal - aTotal;
          return bCreated - aCreated;
        }
        case 'total': {
          if (bTotal !== aTotal) return bTotal - aTotal;
          return bCreated - aCreated;
        }
        case 'str':
        case 'int':
        case 'dex':
        case 'agi': {
          const lower = sortKey.toLowerCase();              // 'str'
          const upper = lower.toUpperCase();                // 'STR'
          const capital =
            lower.charAt(0).toUpperCase() + lower.slice(1); // 'Str'

          const getStat = stats =>
            (stats[upper] ??
             stats[lower] ??
             stats[capital] ??
             0);

          const aVal = getStat(aStats);
          const bVal = getStat(bStats);

          if (bVal !== aVal) return bVal - aVal;
          if (bTotal !== aTotal) return bTotal - aTotal;
          return bCreated - aCreated;
        }
        case 'newest':
        default:
          // newest first
          return bCreated - aCreated;
      }
    });

    return list;
  }

  function updateSortFilterChips(
    sortKey,
    rarityKey,
    typeKey,
    materialKey,
    influenceKey
  ) {
    // IMPORTANT: grab the live RF.el each time (rf-dom may have loaded later)
    const el = RFNS.el || {};

    // ----- SORT CHIPS -----
    const sortButtons = [
      { key: 'newest', el: el.sortNewest },
      { key: 'rarity', el: el.sortRarity },
      { key: 'total', el: el.sortTotal },
      { key: 'str', el: el.sortStr },
      { key: 'int', el: el.sortInt },
      { key: 'dex', el: el.sortDex },
      { key: 'agi', el: el.sortAgi }
    ];
    sortButtons.forEach(btn => {
      if (!btn.el) return;
      btn.el.classList.toggle('chip-strong', btn.key === sortKey);
    });

    // ----- RARITY FILTER (Show group) -----
    const filterButtons = [
      { key: 'all', el: el.filterAll },
      { key: 'common', el: el.filterCommon },
      { key: 'rare', el: el.filterRare },
      { key: 'legendary', el: el.filterLegendary }
    ];
    filterButtons.forEach(btn => {
      if (!btn.el) return;
      btn.el.classList.toggle('chip-strong', btn.key === rarityKey);
    });

    // Normalized keys for others
    const type = typeKey || 'all';
    const mat = materialKey || 'all';
    const inf = influenceKey || 'all';

    // ----- TYPE FILTER -----
    const mark = (btn, active) => {
      if (!btn) return;
      btn.classList.toggle('chip-strong', !!active);
    };

    mark(el.filterTypeWeapons, type === 'weapon');
    mark(el.filterTypeArmor, type === 'armor');
    mark(el.filterTypeTrinkets, type === 'trinket');

    // ----- MATERIAL FILTER -----
    mark(el.filterMatStone, mat === 'stone');
    mark(el.filterMatIron, mat === 'iron');
    mark(el.filterMatGale, mat === 'gale');
    mark(el.filterMatAsh, mat === 'ash');
    mark(el.filterMatSun, mat === 'sun');
    mark(el.filterMatNight, mat === 'night');
    mark(el.filterMatFrost, mat === 'frost');

    // ----- INFLUENCE FILTER -----
    mark(el.filterInfMight, inf === 'might');
    mark(el.filterInfPower, inf === 'power');
    mark(el.filterInfPrecision, inf === 'precision');
    mark(el.filterInfSpeed, inf === 'speed');
    mark(el.filterInfInsight, inf === 'insight');
    mark(el.filterInfGrace, inf === 'grace');
  }

  function doStashRender() {
    const render = RFNS.render || {};
    if (!render.stash || !lastCtx) return;

    const el = RFNS.el || {};

    const {
      items,
      sortKey,
      filterKey,
      filterType,
      filterMaterial,
      filterInfluence,
      onSelect
    } = lastCtx;

    const effectiveSort = sortKey || 'newest';
    const effectiveRarity = filterKey || 'all';
    const effectiveType = filterType || 'all';
    const effectiveMaterial = filterMaterial || 'all';
    const effectiveInfluence = filterInfluence || 'all';

    const viewItems = getFilteredSortedItems(
      items || [],
      effectiveSort,
      effectiveRarity,
      effectiveType,
      effectiveMaterial,
      effectiveInfluence
    );

    render.stash(viewItems, {
      sort: effectiveSort,
      filter: effectiveRarity,
      filterType: effectiveType,
      filterMaterial: effectiveMaterial,
      filterInfluence: effectiveInfluence,
      onSelect: item => {
        if (typeof onSelect === 'function') {
          onSelect(item);
        }
      }
    });

    updateSortFilterChips(
      effectiveSort,
      effectiveRarity,
      effectiveType,
      effectiveMaterial,
      effectiveInfluence
    );

    // Make sure the stash root actually exists (in case DOM wiring changed)
    if (!el.stashList) return;
  }

  /**
   * scheduleRefresh(ctx, force)
   *
   * ctx = {
   *   items: Array<item>,
   *   autoRolling: boolean,
   *   currentView: 'stash' | ...,
   *   sortKey: 'newest' | 'rarity' | 'total' | 'str' | 'int' | 'dex' | 'agi',
   *   filterKey: 'all' | 'common' | 'rare' | 'legendary',
   *   filterType: 'all' | 'weapon' | 'armor' | 'trinket',
   *   filterMaterial: 'all' | 'stone' | 'iron' | 'gale' | 'ash' | 'sun' | 'night' | 'frost',
   *   filterInfluence: 'all' | 'might' | 'power' | 'precision' | 'speed' | 'insight' | 'grace',
   *   onSelect: (item) => void
   * }
   */
  function scheduleRefresh(ctx, force) {
    const render = RFNS.render || {};
    if (!render.stash) return;

    // Always use the latest DOM refs from rf-dom
    const el = RFNS.el || {};

    // Remember latest context
    lastCtx = ctx || lastCtx;
    if (!lastCtx) return;

    const now = global.performance ? performance.now() : Date.now();

    // force = user actions (sort/filter buttons, manual refresh)
    if (force) {
      doStashRender();
      lastRenderTime = now;
      return;
    }

    const stashVisible =
      lastCtx.currentView === 'stash' &&
      el.viewStash &&
      el.viewStash.classList.contains('rf-view--active');

    if (!stashVisible) {
      scheduled = false;
      return;
    }

    if (
      lastCtx.autoRolling &&
      now - lastRenderTime < STASH_RENDER_MIN_MS_AUTO
    ) {
      return;
    }

    if (scheduled) return;
    scheduled = true;

    global.requestAnimationFrame(() => {
      scheduled = false;
      lastRenderTime = global.performance ? performance.now() : Date.now();
      doStashRender();
    });
  }

  RFNS.stashView = {
    scheduleRefresh,
    rarityRank
  };
})(window);
