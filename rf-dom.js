// rf-dom.js
// Relic Foundry – DOM hook map
// Exposes RF.el with all main UI elements.
//
// Goals:
// - Central place to resolve DOM references (RF.el.*).
// - Safe to call multiple times (after partials/views are injected).
// - Never hard-crash if an element is missing (null is OK).
//
// Dev tip:
// - Set RF.DEBUG_DOM = true to log missing "required" elements.

(function (global) {
  'use strict';

  const d = global.document;
  const RFNS = (global.RF = global.RF || {});

  RFNS.DEBUG_DOM = RFNS.DEBUG_DOM || false;

  // ---------------------------
  // Query helpers
  // ---------------------------
  function byId(id) {
    return d ? d.getElementById(id) : null;
  }
  function q(sel) {
    return d ? d.querySelector(sel) : null;
  }

  // ---------------------------
  // Build hook map (one place)
  // ---------------------------
  function buildElMap() {
    return {
      // ------------------------------------
      // TOP BAR META
      // ------------------------------------
      topbarDepth: byId('topbar-depth'),
      topbarRolls: byId('topbar-rolls'),
      topbarEcho: byId('topbar-echo'),
      topbarOrbCharge: byId('topbar-orb-charge'),
      topbarStats: byId('topbar-stats'),

      // ------------------------------------
      // TITLE SCREEN
      // ------------------------------------
      viewTitle: byId('view-title'),
      titleInventory: byId('title-inventory'),

      // status / copy blocks
      titleBestDepth: byId('title-best-depth'),
      titleMetaTotal: byId('title-meta-total'),
      titlePrestigeHint: byId('title-prestige-hint'),

      titleCopyFirstRun: byId('title-copy-first-run'),
      titleCopyPostPrestige: byId('title-copy-post-prestige'),

      // kept relic preview (post-prestige)
      titleKeptRelicWrap: byId('title-kept-relic-wrap'),
      titleKeptRelicCard: byId('title-kept-relic-card'),
      titleKeptRelicName: byId('title-kept-relic-name'),
      titleKeptRelicStats: byId('title-kept-relic-stats'),

      // title CTAs
      btnTitleStart: byId('btn-title-start'),
      btnTitleMetashop: byId('btn-title-meta-shop'),

      // ------------------------------------
      // Current item card (roller)
      // ------------------------------------
      cardName: byId('item-name'),
      cardType: byId('item-type'),
      cardRarity: byId('item-rarity'),
      cardStr: byId('stat-str'),
      cardDex: byId('stat-dex'),
      cardAgi: byId('stat-agi'),
      cardInt: byId('stat-int'),
      cardTotal: byId('stat-total'),
      cardIconContainer: byId('item-icon'),

      // Main buttons
      btnGenerate: byId('btn-generate'),
      btnScrapCurrent: byId('btn-scrap'),
      btnCopyJson: byId('btn-copy-json'),
      btnNewSession: byId('btn-new-session'),

      // Combat buttons
      btnFight: byId('btn-fight'),

      // Meta labels (legacy + topbar bridge)
      // NOTE: labelRollsLeft / labelRank are pointed at the topbar spans
      // so existing meta code still works.
      labelRollsLeft: byId('topbar-rolls'),
      labelScrapHeat: byId('label-heat'),
      labelCollection: byId('label-collection'),
      labelLegendaries: byId('label-legendaries'),
      labelStreak: byId('label-streak'),
      labelBest: byId('label-best'),
      labelRank: byId('topbar-depth'),
      labelOrbs: byId('label-orbs'),

      // Stash
      stashList: byId('stash-list'),
      sortNewest: byId('sort-newest'),
      sortRarity: byId('sort-rarity'),
      sortTotal: byId('sort-total'),

      sortStr: byId('sort-str'),
      sortInt: byId('sort-int'),
      sortDex: byId('sort-dex'),
      sortAgi: byId('sort-agi'),

      filterAll: byId('filter-all'),
      filterCommon: byId('filter-common'),
      filterRare: byId('filter-rare'),
      filterLegendary: byId('filter-legendary'),

      filterTypeWeapons: byId('filter-type-weapons'),
      filterTypeArmor: byId('filter-type-armor'),
      filterTypeTrinkets: byId('filter-type-trinkets'),

      filterMatStone: byId('filter-mat-stone'),
      filterMatIron: byId('filter-mat-iron'),
      filterMatGale: byId('filter-mat-gale'),
      filterMatAsh: byId('filter-mat-ash'),
      filterMatSun: byId('filter-mat-sun'),
      filterMatNight: byId('filter-mat-night'),
      filterMatFrost: byId('filter-mat-frost'),
      filterMatStorm: byId('filter-mat-storm'),

      filterInfMight: byId('filter-inf-might'),
      filterInfPower: byId('filter-inf-power'),
      filterInfPrecision: byId('filter-inf-precision'),
      filterInfSpeed: byId('filter-inf-speed'),
      filterInfInsight: byId('filter-inf-insight'),
      filterInfGrace: byId('filter-inf-grace'),

      btnScrapCommon: byId('scrap-common'),
      btnScrapRare: byId('scrap-rare'),
      btnScrapLegendary: byId('scrap-legendary'),

      // Loadout panel
      loadoutWeaponSlot: byId('loadout-weapon-slot'),
      loadoutArmorSlot: byId('loadout-armor-slot'),
      loadoutTrinket1Slot: byId('loadout-trinket1-slot'),
      loadoutTrinket2Slot: byId('loadout-trinket2-slot'),

      loadoutWeaponName: byId('loadout-weapon-name'),
      loadoutArmorName: byId('loadout-armor-name'),
      loadoutTrinket1Name: byId('loadout-trinket1-name'),
      loadoutTrinket2Name: byId('loadout-trinket2-name'),

      loadoutWeaponIcon: byId('loadout-weapon-icon'),
      loadoutArmorIcon: byId('loadout-armor-icon'),
      loadoutTrinket1Icon: byId('loadout-trinket1-icon'),
      loadoutTrinket2Icon: byId('loadout-trinket2-icon'),

      loadoutStr: byId('loadout-str'),
      loadoutDex: byId('loadout-dex'),
      loadoutAgi: byId('loadout-agi'),
      loadoutInt: byId('loadout-int'),
      loadoutTotal: byId('loadout-total'),

      // Loadout bonus & combat bonus zones
      loadoutBonusZone: byId('loadout-bonus-zone'),
      echoBonusZone: byId('echo-bonus-zone'),
      setStatsGear: byId('set-stats-gear'),

      // Shop
      orbShopBtn: byId('orb-shop-btn'),
      orbForgeBtn: byId('orbForgeBtn'),

      // Combat panel
      combatSummary: byId('combat-summary'),
      combatLog: byId('combat-log'),
      combatStats: byId('combat-stats'),
      combatMeta: byId('combat-meta'),

      // Echo Orb forge (combat view – optional / legacy)
      orbSummary: byId('orb-summary'),
      orbLines: byId('orb-lines'),
      btnUseOrbCurrent: byId('btn-use-orb-current'),
      orbTargetSelect: byId('orb-target-select'),

      // Duplicate orb controls in Orbs view
      orbSummaryDup: byId('orb-summary-dup'),
      orbLinesDup: byId('orb-lines-dup'),
      btnUseOrbCurrentDup: byId('btn-use-orb-current-dup'),

      // Echo tabs (inner – may be null if not present)
      tabEchoDuel: byId('tab-echo-duel'),
      tabEchoOrb: byId('tab-echo-orb'),
      panelEchoDuel: byId('echo-panel-duel'),
      panelEchoOrb: byId('echo-panel-orb'),

      // Loadout picker overlay
      loadoutPicker: byId('loadout-picker'),
      loadoutPickerTitle: byId('loadout-picker-title'),
      loadoutPickerList: byId('loadout-picker-list'),
      loadoutPickerClose: byId('loadout-picker-close'),

      // Top-level views (non-title)
      viewRoller: byId('view-roller'),
      viewStash: byId('view-stash'),
      viewLoadout: byId('view-loadout'),
      viewCombat: byId('view-combat'),
      viewOrbs: byId('view-orbs'),
      viewSkilltree: byId('view-skilltree'),
      viewShop: byId('view-shop'),
      viewPres: byId('view-pres'),
      viewMetashop: byId('view-metashop'),

      // Shop tab header
      tabOrb2: byId('tab-orb2'),

      // Bottom nav tabs
      tabRoller: byId('tab-roller'),
      tabStash: byId('tab-stash'),
      tabLoadout: byId('tab-loadout'),
      tabCombat: byId('tab-combat'),
      tabOrbs: byId('tab-orbs'),
      tabSkilltree: byId('tab-skilltree'),

      // Prestige view controls
      btnPresClose: byId('btn-pres-close'),
      btnPresLater: byId('btn-pres-later'),
      btnPresConfirm: byId('btn-pres-confirm'),
      presKeepSelect: byId('pres-keep-select'),
      presDepthVal: byId('pres-depth-val'),
      presDepthValInline: byId('pres-depth-val-inline'),
      presMetaGain: byId('pres-meta-gain'),
      presMetaGainInline: byId('pres-meta-gain-inline'),

      presKeepSelect2: byId('pres-keep-select-2'),
      presKeep2Block: byId('pres-keep-2-block'),
      presKeep2Hint: byId('pres-keep-2-hint'),

      // Settings
      btnSettings: byId('btn-open-settings'),
      settingsPopover: q('.settings-popover')
    };
  }

  // ---------------------------
  // Refresh + dev checks
  // ---------------------------
  function warnMissingRequired(el) {
    if (!RFNS.DEBUG_DOM) return;

    const required = [
      // Put only "must exist for the game to function" ids here.
      // (Keep this list short to avoid noise.)
      'view-title',
      'view-roller',
      'topbar-rolls',
      'topbar-depth'
    ];

    required.forEach((id) => {
      // if it’s required, we expect it to be resolved byId(id)
      const keyGuess = null; // (we keep it simple: warn by id)
      if (!byId(id)) {
        log(`[missing] #${id}`);
      }
    });

    function log(msg) {
      try {
        console.warn('[RF.dom]', msg);
      } catch (_) {}
    }
  }

  // Public refresh API (safe to call after injecting partials)
  function refresh() {
    RFNS.el = buildElMap();
    warnMissingRequired(RFNS.el);
    return RFNS.el;
  }

  // Attach helper namespace (optional, but useful)
  RFNS.dom = RFNS.dom || {};
  RFNS.dom.refresh = refresh;
  RFNS.dom.byId = byId;
  RFNS.dom.q = q;

  // Initial build
  refresh();

  // If this script loads early, rebuild once DOM is ready
  try {
    if (d && d.readyState !== 'complete' && d.readyState !== 'interactive') {
      d.addEventListener('DOMContentLoaded', () => refresh());
    }
  } catch (_) {}
})(window);
