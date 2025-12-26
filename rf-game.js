// rf-game.js
// Relic Foundry – game layer
// Depends on:
//  - RF.randInt / RF.clamp / RF.randChoice / RF.generateItem from rf-core.js + rf-items.js
//  - RF.el from rf-dom.js
//  - RF.render from rf-render.js
//  - RF.combat from rf-combat.js
//  - RF.orbs from rf-orbs.js
//  - RF.echo from rf-echo.js
//  - (optionally) RF.stash from rf-stash.js
//  - drawItemIconInto(container, item) from rf-icons.js
(function(global) {
    'use strict';
    const RFNS = global.RF || {};
    const combatSets = RFNS.combatSets || {};
    // Shared loadout module (rf-loadout.js)
    const loadoutModule = RFNS.loadout || null;
    const loadout = loadoutModule && typeof loadoutModule.getLoadout === 'function' ? loadoutModule.getLoadout() : {
        weapon: null,
        armor: null,
        trinket1: null,
        trinket2: null
    };
    RFNS.loadout = loadout;
    // --- ENHANCED deferredItemAndLoadoutRestore (Ready to Paste) ---
    function deferredItemAndLoadoutRestore(snapData) {
        if (!snapData || !snapData.items) {
            dbgLoad('Deferred: Aborting restore, snapData is missing or empty.');
            return;
        }
        dbgLoad('Starting DEFERRED item and loadout restore.', snapData);
        // 1. RE-CREATE LIVE ITEMS (With robust error handling)
        if (global.RF.items && typeof global.RF.items.createFromSave === 'function') {
            let liveItems = [];
            let failedItems = 0;
            // Loop through the raw saved data and try to create live objects
            const savedRawItems = Array.isArray(snapData.items) ? snapData.items : [];
            dbgLoad(`Deferred: Attempting to process ${savedRawItems.length} raw saved items.`);
            savedRawItems.forEach((itemData, index) => {
                try {
                    const liveItem = global.RF.items.createFromSave(itemData);
                    if (liveItem && liveItem.id) {
                        liveItems.push(liveItem);
                    } else {
                        failedItems++;
                        console.error(`[RF.gameCore:Load] Deferred: Failed to create live item at index ${index}. Result:`, liveItem);
                    }
                } catch (e) {
                    failedItems++;
                    console.error(`[RF.gameCore:Load] Deferred: CRASH during item creation at index ${index}. Error:`, e);
                }
            });
            // Populate global item arrays
            items.length = 0;
            liveItems.forEach(item => items.push(item));
            dbgLoad(`Deferred: SUCCESSFULLY recreated ${liveItems.length} live item objects. Failed: ${failedItems}.`);
            // Rebuild stash
            if (RFNS.stash && typeof RFNS.stash.reset === 'function') RFNS.stash.reset();
            if (RFNS.stash && typeof RFNS.stash.addItem === 'function') {
                items.forEach(it => RFNS.stash.addItem(it));
                dbgLoad(`Deferred: Stash rebuilt with ${items.length} live items.`);
            }
        } else {
            console.error("[RF.game] FATAL: Cannot restore items: RFNS.items not found post-init. Loadout cannot be re-wired.");
            return;
        }
        // 2. RE-WIRE LOADOUT 
        const savedLoadoutIDs = snapData.loadout || {};
        const newLoadout = {};
        const loadoutKeysot = ['weapon', 'armor', 'trinket1', 'trinket2'];
        let equippedCount = 0;
        dbgLoad('Deferred: Starting Loadout re-wiring loop.', savedLoadoutIDs);
        loadoutKeys.forEach(k => {
            const itemId = savedLoadoutIDs[k];
            if (itemId) {
                // Find the LIVE item object in the NOW-POPULATED 'items' array
                const liveItem = items.find(i => i && i.id === itemId);
                if (liveItem) {
                    newLoadout[k] = liveItem;
                    equippedCount++;
                    dbgLoad(`Deferred: SUCCESS! Re-wired slot ${k} with item ID ${itemId}`);
                } else {
                    newLoadout[k] = null;
                    console.warn(`[RF.gameCore:Load] Deferred: Item ID ${itemId} for slot ${k} NOT FOUND in live item list. Unequipping.`);
                }
            }
        });
        if (global.RF.loadout && typeof global.RF.loadout.setLoadout === 'function') {
            global.RF.loadout.setLoadout(newLoadout);
            dbgLoad(`Deferred: Loadout successfully set with ${equippedCount} items.`);
        }
        // 3. FINAL REFRESH UI
        syncLoadoutMeta();
        refreshLoadout();
        refreshMeta();
        scheduleStashRefresh(true);
        dbgLoad('DEFERRED restore COMPLETE. UI refreshed.');
        // 4. APPLY MODULE STATE (echo/orbs/skilltree)
        if (pendingModuleRestore) {
            const mod = pendingModuleRestore;
            if (mod.echoState && global.RF.echo?.applyState) {
                global.RF.echo.applyState(mod.echoState);
                dbgLoad("[DeferredRestore] Echo state applied.");
            }
            if (mod.orbState && global.RF.orbs?.applyState) {
                global.RF.orbs.applyState(mod.orbState);
                dbgLoad("[DeferredRestore] Orb state applied.");
            }
            if (mod.skilltreeState && global.RF.skilltree?.loadState) {
                global.RF.skilltree.loadState(mod.skilltreeState);
                dbgLoad("[DeferredRestore] Skilltree state applied.");
            }
        }
    }
    // ------------------------------------
    // SKILL EFFECTS GLOBAL VIEW
    // ------------------------------------
    // Updated by rf-skilltree via rf-game wiring below.
    RFNS.skillEffects = RFNS.skillEffects || {};

    function hasSkillEffect(key) {
        return !!RFNS.skillEffects[key];
    }
    RFNS.hasSkillEffect = hasSkillEffect;
    // Small convenience so we don't keep re-typing this
    function getSkillEffects() {
        return RFNS.skillEffects || {};
    }
    // Hard cap on total stats (delegates to helpers/rf-economy.js)
    function clampItemStatsToCap(item, maxTotal) {
        const econ = RFNS.econ || null;
        if (econ && typeof econ.clampItemStatsToCap === 'function') {
            return econ.clampItemStatsToCap(item, maxTotal);
        }
        // Fallback: no-op if helper isn't loaded
        return item;
    }
    // Orb charge per roll, modified by Forge/Econ skills (delegates to helpers/rf-economy.js)
    function getEffectiveOrbChargePerRoll() {
        const econ = RFNS.econ || null;
        if (econ && typeof econ.getEffectiveOrbChargePerRoll === 'function') {
            return econ.getEffectiveOrbChargePerRoll();
        }
        // Fallback: base tuning only
        const base = typeof tuning.orbChargePerRoll === 'number' ? tuning.orbChargePerRoll : 0.1;
        return base;
    }
    // Scrap → Rolls multiplier (delegates to helpers/rf-economy.js)
    function getScrapRollsMultiplier() {
        const econ = RFNS.econ || null;
        if (econ && typeof econ.getScrapRollsMultiplier === 'function') {
            return econ.getScrapRollsMultiplier();
        }
        // Fallback: base tuning only
        const base = typeof tuning.scrapRollsPerItem === 'number' ? tuning.scrapRollsPerItem : 0.8;
        return base;
    }
    // Called per-item when scrapped; wires Salvage Siphon / Echo Salvage etc.
    function applyScrapSkillBonuses(item) {
        if (!item) return;
        const effects = getSkillEffects();
        const sp = RFNS.skillPower || {};
        const rarity = item.rarity || 'common';
        const total = typeof item.total === 'number' ? item.total : 0;
        const isGood = rarity === 'rare' || rarity === 'legendary' || total >= 24;
        // Scrap Savant – extra rolls from good scrap
        if (effects.eco_scrap_1) {
            const p = typeof sp.eco_scrap_1 === 'number' ? sp.eco_scrap_1 : 1;
            if (rarity === 'rare') {
                awardScrapRolls(0.5 * p);
            } else if (rarity === 'legendary') {
                awardScrapRolls(1 * p);
            }
        }
        // Forge: Salvage Siphon – every scrap feeds the orb bar
        if (effects.forge_orb_income_scrap) {
            const p = typeof sp.forge_orb_income_scrap === 'number' ? sp.forge_orb_income_scrap : 1;
            const base = 0.08 * p;
            const bonus = isGood ? 0.12 * p : 0;
            addOrbCharge(base + bonus);
        }
        // Echo Salvage – extra orb charge from good items
        if (effects.eco_scrap_2 && isGood) {
            const p = typeof sp.eco_scrap_2 === 'number' ? sp.eco_scrap_2 : 1;
            addOrbCharge(0.20 * p);
        }
        // Total Reclaim – keystone: more rolls + charge from premium scrap
        if (effects.eco_scrap_keystone && isGood) {
            const p = typeof sp.eco_scrap_keystone === 'number' ? sp.eco_scrap_keystone : 1;
            awardScrapRolls(0.5 * p);
            addOrbCharge(0.15 * p);
        }
    }
    // Endless Stock: once unlocked, skills are free & you get a big roll grant
    let endlessStockUnlocked = false;
    // Ascension (Prestige) unlock state
    // Starts locked; unlocks at Echo level 25.
    let prestigeUnlocked = false;
    let prestigeFirstShown = false;
    // Prestige UI state
    let prestigeKeepSlotKey = null;
    let prestigeKeepSlotKey2 = null;
    // Meta currency state (simple global bucket for now)
    const metaState = (RFNS.metaState = RFNS.metaState || {
        total: 0,
        hasPrestiged: false,
        keptRelic: null
    });
    // Meta shop: Temporal Momentum roll-speed multiplier
    function getMetaRollSpeedMultiplier() {
        // RFNS should already exist at top of this file, but guard just in case
        const root = global.RF || RFNS || {};
        const ms = root.metashop;
        if (ms && typeof ms.getTotalBonusValue === 'function') {
            // meta-rolls-2 stores 0.01, 0.05, 0.10, etc. per rank
            const total = ms.getTotalBonusValue('meta-rolls-2') || 0;
            return 1 + total; // 0.01 → 1.01×, 1.0 → 2×, etc.
        }
        return 1;
    }

    function getMetaTotal() {
        // Prefer metashop if loaded
        if (RFNS.metashop && typeof RFNS.metashop.getShards === 'function') {
            return RFNS.metashop.getShards();
        }
        const v = metaState && typeof metaState.total === 'number' ? metaState.total : 0;
        return v < 0 ? 0 : v;
    }

    function setMetaTotal(next) {
        const n = next < 0 ? 0 : Math.floor(next);
        metaState.total = n;
        if (RFNS.metashop && typeof RFNS.metashop.setShards === 'function') {
            RFNS.metashop.setShards(n);
        }
        return n;
    }

    function addMetaCurrency(amount) {
        const inc = typeof amount === 'number' ? amount : 0;
        if (inc <= 0) return;
        const next = getMetaTotal() + inc;
        setMetaTotal(next);
        if (RFNS.render && typeof RFNS.render.logEcho === 'function') {
            RFNS.render.logEcho(`Ascension: +${inc} meta currency (total: ${next}).`);
        }
    }
function getPrestigeMetaForDepth(depth) {
  const d = (typeof depth === 'number' && isFinite(depth)) ? Math.floor(depth) : 0;
  if (d < 25) return 0;

  let meta = 1;

  const pre = Math.min(d, 50) - 25;
  meta += Math.floor(pre / 2);

  if (d > 50) {
    const post = d - 50;
    meta += post + Math.floor(post / 2);
  }

  // ✅ Deep Diver add-on
  if (RFNS.metashop && typeof RFNS.metashop.getDeepDiverBonus === 'function') {
    meta += RFNS.metashop.getDeepDiverBonus(d);
  }

  return meta;
}



    function updatePrestigeConfirmState() {
        const el = RFNS.el || {};
        const btn = el.btnPresConfirm;
        if (!btn) return;
        const depth = getRankDepthForSkilltree();
        const metaGain = getPrestigeMetaForDepth(depth);
        const hasChoice = !!prestigeKeepSlotKey;
        // Need at least 1 meta AND a chosen relic
        const canPrestige = metaGain > 0 && hasChoice;
        btn.disabled = !canPrestige;
    }

    function updatePrestigePanel() {
        const el = RFNS.el || {};
        if (!el.viewPres) return; // safety
        const depth = getRankDepthForSkilltree();
        const metaGain = getPrestigeMetaForDepth(depth);
        // CHANGE THIS WHEN READY:
        // const hasSecondSlotUnlocked = depth >= 50;
        const hasSecondSlotUnlocked = depth >= 75;
        // Depth + meta labels
        if (el.presDepthVal) el.presDepthVal.textContent = depth;
        if (el.presDepthValInline) el.presDepthValInline.textContent = depth;
        if (el.presMetaGain) el.presMetaGain.textContent = metaGain;
        if (el.presMetaGainInline) el.presMetaGainInline.textContent = metaGain;
        // -----------------------------
        // Build set of "already kept" relic IDs from Title Inventory take slots
        // -----------------------------
        const alreadyKeptIds = new Set();
        try {
            const ti = RFNS.titleInventory;
            if (ti && typeof ti.getTakeLoadout === 'function') {
                const take = ti.getTakeLoadout() || {};
                Object.values(take).forEach((relic) => {
                    if (relic && relic.id) alreadyKeptIds.add(relic.id);
                });
            }
        } catch (e) {
            console.warn('[Ascension] Could not read Title Inventory take slots (filter skipped)', e);
        }
        // -----------------------------
        // Build equipped list once
        // -----------------------------
        const slots = ['weapon', 'armor', 'trinket1', 'trinket2'];
        const equippedAll = [];
        slots.forEach((slotKey) => {
            const item = loadout[slotKey];
            if (!item) return;
            const total = typeof item.total === 'number' ? item.total : 0;
            let label;
            if (slotKey === 'weapon') label = `Weapon – ${item.name} (${total})`;
            else if (slotKey === 'armor') label = `Armor – ${item.name} (${total})`;
            else if (slotKey === 'trinket1') label = `Trinket 1 – ${item.name} (${total})`;
            else if (slotKey === 'trinket2') label = `Trinket 2 – ${item.name} (${total})`;
            else label = `${slotKey} – ${item.name} (${total})`;
            equippedAll.push({
                slotKey,
                label,
                item
            });
        });
        // ✅ NEW: only show non-keepers (exclude anything already in take slots)
        const equipped = equippedAll.filter((e) => {
            const id = e?.item?.id;
            return !id || !alreadyKeptIds.has(id);
        });
        // -----------------------------
        // Primary select (always)
        // -----------------------------
        const select1 = el.presKeepSelect;
        if (select1) {
            const prevValue = select1.value;
            select1.innerHTML = '';
            const placeholder = document.createElement('option');
            placeholder.value = '';
            placeholder.disabled = true;
            if (equipped.length === 0) {
                placeholder.textContent = 'No new equipped relics to keep…';
                placeholder.selected = true;
                select1.appendChild(placeholder);
                // No selectable options
                select1.disabled = true;
                prestigeKeepSlotKey = null;
            } else {
                placeholder.textContent = 'Choose an equipped relic…';
                placeholder.selected = true;
                select1.appendChild(placeholder);
                equipped.forEach(({
                    slotKey,
                    label
                }) => {
                    const opt = document.createElement('option');
                    opt.value = slotKey;
                    opt.textContent = label;
                    select1.appendChild(opt);
                });
                // Restore previous selection if still valid, otherwise default
                let newSlot = null;
                if (prevValue && equipped.some((e) => e.slotKey === prevValue)) {
                    newSlot = prevValue;
                } else if (equipped.length > 0) {
                    newSlot = equipped[0].slotKey;
                }
                prestigeKeepSlotKey = newSlot;
                select1.disabled = false;
                select1.value = newSlot || '';
            }
        }
        // -----------------------------
        // Second select (depth gate)
        // -----------------------------
        const select2 = el.presKeepSelect2;
        const keep2Block = el.presKeep2Block;
        const keep2Hint = el.presKeep2Hint;
        if (keep2Block) {
            keep2Block.classList.toggle('is-locked', !hasSecondSlotUnlocked);
            keep2Block.classList.toggle('is-unlocked', hasSecondSlotUnlocked);
        }
        if (select2) {
            const prevValue2 = select2.value;
            select2.innerHTML = '';
            // Need 2+ choices AFTER filtering, because primary is excluded
            if (!hasSecondSlotUnlocked || equipped.length < 2) {
                const opt = document.createElement('option');
                opt.value = '';
                opt.disabled = true;
                opt.selected = true;
                opt.textContent = hasSecondSlotUnlocked ? 'Equip a second NEW relic to use this slot…' : 'Reach depth 50 to unlock a second relic…';
                select2.appendChild(opt);
                select2.disabled = true;
                prestigeKeepSlotKey2 = null;
            } else {
                const placeholder2 = document.createElement('option');
                placeholder2.value = '';
                placeholder2.textContent = 'Optional: choose a second relic…';
                placeholder2.disabled = true;
                placeholder2.selected = !prevValue2;
                select2.appendChild(placeholder2);
                let newSlot2 = null;
                equipped.forEach(({
                    slotKey,
                    label
                }) => {
                    if (slotKey === prestigeKeepSlotKey) return; // cannot match primary
                    const opt = document.createElement('option');
                    opt.value = slotKey;
                    opt.textContent = label;
                    select2.appendChild(opt);
                    if (!newSlot2 && prevValue2 === slotKey) newSlot2 = slotKey;
                });
                select2.disabled = false;
                prestigeKeepSlotKey2 = newSlot2 || null;
                select2.value = prestigeKeepSlotKey2 || '';
            }
            if (keep2Hint) {
                keep2Hint.textContent = hasSecondSlotUnlocked ? 'Optional: keep a second, different relic at depth 75+.' : 'Unlocks at depth 75. You’ll be able to keep a second relic.';
            }
        }
        // Enable / disable confirm button based on state
        updatePrestigeConfirmState();
    }
    // Fallback helpers if rf-core isn't loaded for some reason
    const randChoice = RFNS.randChoice || function(arr) {
        if (!arr || !arr.length) return null;
        return arr[Math.floor(Math.random() * arr.length)];
    };
    const randInt = RFNS.randInt || function(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min;
    };
    const clamp = RFNS.clamp || function(v, min, max) {
        return v < min ? min : v > max ? max : v;
    };
    // Item generation is handled by rf-items.js
    const generateItem = RFNS.generateItem || function() {
        // super basic fallback so UI doesn't explode if rf-items.js is missing
        const stats = {
            STR: 1,
            DEX: 1,
            AGI: 1,
            INT: 1
        };
        return {
            id: Date.now() + '-' + Math.random().toString(16).slice(2),
            name: 'Mysterious Relic',
            slot: 'trinket',
            subtype: 'token',
            element: 'Iron',
            rarity: 'common',
            stats,
            total: 4
        };
    };
    // ------------------------------------
    // TUNING / DEV DIALS
    // ------------------------------------
    const defaultTuning = {
        lootStatMult: 1, // scales item stats on roll
        orbChargePerRoll: 0.07, // charge added per roll
        scrapRollsPerItem: 0.4, // rolls gained per scrapped item
        echoXpFromCombatMult: 1.8, // multiplier on duel echo XP
        echoXpFromScrapMult: 5, // multiplier on scrap echo XP
        duelDifficulty: 1.6, // passed into combat.runCombatTrial
        autoRollDelayMs: 50, // ms between auto-rolls
        // NEW: core dials (no UI needed, tweak from console)
        statCapTotal: 1000, // global max total stats per item
        initialRolls: 200, // rolls at session start / reset
        endlessStockBonusRolls: 300 // rolls gained when unlocking Endless Stock
    };
    // One dial per skill (numeric skills only) – code-only, tweak via RF.skillPower
    const defaultSkillPower = {
        forge_core: 1,
        forge_orb_income_charge: 1,
        eco_core: 1,
        eco_scrap_1: .5,
        eco_scrap_2: .5,
        eco_scrap_keystone: .5,
        eco_rolls_1: .5,
        eco_rolls_2: .5,
        forge_orb_income_scrap: 1,
        forge_orb_income_boss: 10,
        combat_core: .5,
        combat_specialist_1: .5,
        combat_specialist_2: .5,
        combat_specialist_3: .5
    };
    // Expose core tuning + per-skill power on RF for console hacking
    const tuning = (RFNS.tuning = RFNS.tuning || {});
    Object.keys(defaultTuning).forEach(key => {
        if (typeof tuning[key] !== 'number') {
            tuning[key] = defaultTuning[key];
        }
    });
    const skillPower = (RFNS.skillPower = RFNS.skillPower || {});
    Object.keys(defaultSkillPower).forEach(key => {
        if (typeof skillPower[key] !== 'number') {
            skillPower[key] = defaultSkillPower[key];
        }
    });
    let currentItem = null;
    let items = [];
    let rollsLeft = getInitialRollsWithMeta();
    // AFTER: let rollsLeft = getInitialRollsWithMeta();
    let stashIndex = {}; // <-- REQUIRED GLOBAL
    let pendingModuleRestore = null;
    let bestThisSession = null;
    let autoRolling = false;
    let autoRollInterval = null;
    let autoDueling = false;
    let autoDuelInterval = null;
    let totalLegendary = 0;
    let streak = 0;
    let bestItemName = '—';
    let collectionSet = new Set();
    // Echo Orbs + duel tracking
    let duelCount = 0;
    // Duel stats (for UI)
    let duelStats = {
        totalDuels: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        standoffs: 0,
        bestDepthWin: 0,
        totalEchoFromDuels: 0
    };
    // ------------------------------------
    // SHOP VIEW / ORBCRAFT EXCHANGE
    // ------------------------------------
    // What each shop tile actually does
    const shopItems = [{
        slot: 0,
        name: '50 Rolls',
        desc: 'Some more rolls.',
        costType: 'orbs', // costs 2 Orb
        costAmount: 2,
        rewardType: 'rolls', // gives 50 Rolls
        rewardAmount: 50
    }, {
        slot: 1,
        name: '10 Orbs',
        desc: 'An orb.',
        costType: 'rolls', // costs 1000 Rolls
        costAmount: 1000,
        rewardType: 'orbs', // gives 1 Orb
        rewardAmount: 10
    }, {
        slot: 2,
        name: '100 Orb',
        desc: '100 orbs.',
        costType: 'rolls', // costs 10,000 Rolls
        costAmount: 10000,
        rewardType: 'orbs', // gives 100 Orbs
        rewardAmount: 100
    }, {
        slot: 3,
        name: '5000 Rolls',
        desc: '5000 rolls.',
        costType: 'orbs', // costs 200 Orbs
        costAmount: 200,
        rewardType: 'rolls', // gives 5000 rolls
        rewardAmount: 5000
    }];
    RFNS.game = RFNS.game || {};
    // Rolls API (source of truth = this closure variable)
    RFNS.game.getRolls = function() {
        return typeof rollsLeft === 'number' ? rollsLeft : 0;
    };
    RFNS.game.spendRolls = function(n) {
        n = Math.floor(Number(n || 0));
        if (n <= 0) return true;
        if (typeof rollsLeft !== 'number') rollsLeft = 0;
        if (rollsLeft < n) return false;
        rollsLeft -= n;
        // keep UI consistent everywhere
        try {
            refreshMeta();
        } catch (e) {}
        try {
            refreshShopHud();
        } catch (e) {}
        try {
            scheduleSave?.('hellforge');
        } catch (e) {}
        return true;
    };
    // Inventory API (so Hellforge doesn't rely on window.items)
    RFNS.game.getInventoryItems = function() {
        return Array.isArray(items) ? items : [];
    };
    RFNS.game.removeInventoryItemById = function(id) {
        if (!Array.isArray(items)) return null;
        const i = items.findIndex(it => it && it.id === id);
        if (i === -1) return null;
        return items.splice(i, 1)[0];
    };
    RFNS.game.addInventoryItem = function(it) {
        if (!it || !Array.isArray(items)) return false;
        items.push(it);
        return true;
    };
    RFNS.game.removeInventoryItemById = function(id) {
        const idx = items.findIndex(it => it && it.id === id);
        if (idx === -1) return false;
        items.splice(idx, 1);
        try {
            stash?.removeItemById?.(id);
        } catch (e) {}
        try {
            scheduleStashRefresh?.();
        } catch (e) {}
        try {
            scheduleSave?.('hellforge');
        } catch (e) {}
        return true;
    };
    RFNS.game.addInventoryItem = function(it) {
        if (!it) return false;
        items.push(it);
        try {
            stash?.addItem?.(it);
        } catch (e) {}
        try {
            scheduleStashRefresh?.();
        } catch (e) {}
        try {
            scheduleSave?.('hellforge');
        } catch (e) {}
        return true;
    };
    // Orbcraft price helper – currently no paragon discount.
    function getDiscountedCost(item) {
        if (!item || !item.costAmount) return 0;
        const base = Math.ceil(item.costAmount);
        return Math.max(1, base);
    }
    // ------------------------------------
    // Roll speed Paragon (eco_paragon) → auto-roll multiplier
    // ------------------------------------
    function getRollSpeedMultiplierFromParagon() {
        const effects = RFNS.skillEffects || {};
        const rank = effects && typeof effects.eco_paragon === 'number' ? effects.eco_paragon : 0;
        if (rank <= 0) return 1;
        // +2% per rank, capped at 2× faster
        const mult = 1 + 0.02 * rank;
        return Math.min(mult, 2);
    }
    // Currency access for the shop
    function getShopCurrency(type) {
        if (type === 'rolls') {
            return rollsLeft || 0;
        }
        if (type === 'orbs') {
            if (typeof orbsModule.getOrbs === 'function') {
                return orbsModule.getOrbs() || 0;
            }
            return 0;
        }
        return 0;
    }
    // Apply +/- to a currency; returns true if it actually worked.
    // NOTE: spending orbs assumes you eventually add something like
    // orbs.spendOrbs(count) in rf-orbs.js; until then, Orb-cost items
    // will just fail gracefully.
    function applyShopCurrencyDelta(type, delta) {
        if (!delta) return true;
        if (type === 'rolls') {
            rollsLeft = Math.max(0, (rollsLeft || 0) + delta);
            return true;
        }
        if (type === 'orbs') {
            // Gain orbs
            if (delta > 0 && typeof orbsModule.gainBossOrb === 'function') {
                const depth = getRankDepthForSkilltree ? getRankDepthForSkilltree() : 0;
                for (let i = 0; i < delta; i++) {
                    orbsModule.gainBossOrb(depth, render.logOrb);
                }
                refreshOrbs();
                return true;
            }
            // Spend orbs – requires a helper in rf-orbs.js
            const spendFn = orbsModule.spendOrbs || orbsModule.debugSpendOrbs;
            if (delta < 0 && typeof spendFn === 'function') {
                spendFn(-delta, render.logOrb);
                refreshOrbs();
                return true;
            }
            // If we can’t spend orbs yet, say so and block the purchase
            return false;
        }
        return true;
    }

    function canAffordShopItem(item) {
        if (!item || !item.costType) return true;
        const have = getShopCurrency(item.costType);
        const cost = getDiscountedCost(item);
        return have >= cost;
    }
    const shopLogLines = [];

    function logShop(message) {
        if (!message) return;
        shopLogLines.push(message);
        if (shopLogLines.length > 60) {
            shopLogLines.splice(0, shopLogLines.length - 60);
        }
        const box = d.getElementById('shop-log');
        if (box) {
            box.textContent = shopLogLines.join('\n');
            box.scrollTop = box.scrollHeight || 0;
        }
    }

    function refreshShopHud() {
        const rolls = getShopCurrency('rolls');
        const orbs = getShopCurrency('orbs');
        const rollsEl = d.getElementById('shop-scrap-amount');
        const orbsEl = d.getElementById('shop-orb-amount');
        if (rollsEl) rollsEl.textContent = Math.round(rolls);
        if (orbsEl) orbsEl.textContent = Math.round(orbs);
        // Enable / disable Buy buttons
        if (!el.viewShop) return;
        shopItems.forEach(item => {
            const btn = el.viewShop.querySelector('.shop-item-buy[data-slot="' + item.slot + '"]');
            if (!btn) return;
            const affordable = canAffordShopItem(item);
            btn.disabled = !affordable;
            btn.classList.toggle('btn-disabled', !affordable);
        });
    }

    function handleShopBuy(slot) {
        const item = shopItems.find(x => x.slot === slot);
        if (!item) return;
        if (!canAffordShopItem(item)) {
            logShop(`Not enough ${item.costType} to buy ${item.name}.`);
            return;
        }
        const discountedCost = getDiscountedCost(item);
        // Pay cost (discounted)
        const paid = applyShopCurrencyDelta(item.costType, -discountedCost);
        if (!paid) {
            logShop(`Shop cannot spend ${item.costType} yet – wire spending into rf-orbs.js.`);
            return;
        }
        // Grant reward
        applyShopCurrencyDelta(item.rewardType, item.rewardAmount);
        // Optional: show base vs discounted cost, or just discounted
        if (discountedCost !== item.costAmount) {
            logShop(`Bought ${item.name} for ${discountedCost} ${item.costType} (base ${item.costAmount}).`);
        } else {
            logShop(`Bought ${item.name} for ${item.costAmount} ${item.costType}.`);
        }
        // Keep everything in sync
        refreshMeta();
        refreshShopHud();
        scheduleSave('shop');
    }
    // --- NEW HELPERS: inventory <-> loadout moves ---
    function getRankDepthForSkilltree() {
        // Try a few possible fields so we don't have to re-wire echo later.
        const es = echo.getState ? echo.getState() : null;
        if (!es) return 0;
        if (typeof es.rankDepth === 'number') return es.rankDepth;
        if (typeof es.depth === 'number') return es.depth;
        if (typeof es.echoLevel === 'number') return es.echoLevel; // fallback
        return 0;
    }

    function findInventoryIndexById(id) {
        return items.findIndex(it => it && it.id === id);
    }
    // Put a slot’s item back into inventory + stash
    function unequipSlotToInventory(slotKey) {
        const existing = loadout[slotKey];
        if (!existing) return;
        // push back into inventory
        items.push(existing);
        if (stash.addItem) {
            stash.addItem(existing);
        }
        loadout[slotKey] = null;
        refreshLoadout();
        scheduleStashRefresh();
        scheduleSave('equip');
    }
    // Equip a specific item into a slot, moving things between inv/loadout
    function equipItemToSlot(slotKey, item) {
        RFNS.tutorial?.signal('equipped');
        if (!slotKey || !item) return;
        const id = item.id;
        // 1) Remove this relic from any other slot (prevents double-equip)
        for (const key of Object.keys(loadout)) {
            if (loadout[key] && loadout[key].id === id) {
                if (key === slotKey) continue; // same slot, we’re about to overwrite
                loadout[key] = null;
            }
        }
        // 2) Remove it from inventory
        const idx = findInventoryIndexById(id);
        if (idx !== -1) {
            items.splice(idx, 1);
            if (stash.removeItemById) {
                stash.removeItemById(id);
            }
        }
        // 3) Send currently-equipped item in this slot back to inventory
        const existing = loadout[slotKey];
        if (existing) {
            items.push(existing);
            if (stash.addItem) {
                stash.addItem(existing);
            }
        }
        // 4) Equip
        loadout[slotKey] = item;
        refreshLoadout();
        scheduleStashRefresh();
        scheduleSave('equip');
    }
    // Combat state
    let lastCombatResult = null;
    let lastCombatLog = [];
    // Sort / filter for stash
    let currentSort = 'newest'; // 'newest' | 'rarity' | 'total' | 'str' | 'int' | 'dex' | 'agi'
    let currentFilter = 'all'; // rarity filter: 'all' | 'common' | 'rare' | 'legendary'
    // Extra filters for Stash view
    // 'all' = no filter for that group (logic can live in rf-stash-view later)
    let currentFilterType = 'all'; // 'all' | 'weapon' | 'armor' | 'trinket'
    let currentFilterMaterial = 'all'; // 'all' | 'stone' | 'iron' | 'gale' | 'ash' | 'sun' | 'night' | 'frost'
    let currentFilterInfluence = 'all'; // 'all' | 'might' | 'power' | 'precision' | 'speed' | 'insight' | 'grace'
    // Performance: throttle stash rendering while lots of items are changing
    // Active top-level view
    //   'roller' | 'stash' | 'loadout' | 'combat' | 'orbs'
    let currentView = 'roller';
    // ------------------------------------
    // DOM & RENDER HOOKS
    // ------------------------------------
    const d = global.document;
    const el = RFNS.el || {};
    const render = RFNS.render || {};
    const combat = RFNS.combat || {};
    const orbsModule = RFNS.orbs || {};
    const echo = RFNS.echo || {};
    const stash = RFNS.stash || {}; // optional mirror, not source of truth
    const skilltree = RFNS.skilltree || {};
    const topbar = RFNS.topbar || null; // new: global top bar API
    // ------------------------------------
    // META SNAPSHOT
    // ------------------------------------
    function getMetaSnapshot() {
        const echoState = echo.getState ? echo.getState() : {
            echoXP: 0,
            echoLevel: 0,
            echoThreshold: 25
        };
        const orbCount = orbsModule.getOrbs ? orbsModule.getOrbs() : 0;
        // Depth = whatever Echo is using for rank/depth
        const depth = getRankDepthForSkilltree();
        // ----- Orb charge percentage (using rf-orbs.getOrbState) -----
        let orbChargePct = 0;
        if (typeof orbsModule.getOrbState === 'function') {
            const state = orbsModule.getOrbState() || {};
            const charge = state.orbCharge || 0;
            const threshold = state.threshold || 0;
            if (threshold > 0) {
                orbChargePct = (charge / threshold) * 100;
            }
        } else if (typeof orbsModule.getOrbCharge === 'function') {
            // Fallback: assume threshold 10 if state isn't exposed
            const charge = orbsModule.getOrbCharge() || 0;
            const threshold = 10;
            orbChargePct = (charge / threshold) * 100;
        }
        const echoXP = echoState.echoXP || 0;
        const echoThreshold = typeof echoState.echoThreshold === 'number' ? echoState.echoThreshold : 25;
        return {
            // Rolls (for top bar + meta card)
            rollsLeft,
            // Meta card stuff
            echoXP,
            echoThreshold,
            collectionSize: collectionSet.size,
            totalLegendary,
            streak,
            bestItemName,
            echoLevel: echoState.echoLevel || 0,
            orbs: orbCount,
            // Global top bar fields
            depth,
            orbChargePct,
            // Meta currency across ascensions
            metaTotal: getMetaTotal()
        };
    }

    function refreshCurrentItem() {
        if (render.currentItem) {
            render.currentItem(currentItem);
        }
    }

    function refreshMeta() {
        const snapshot = getMetaSnapshot();
        // Existing meta card renderer (middle of the UI)
        if (render.meta) {
            render.meta(snapshot);
        }
        // -----------------------------
        // Global top bar wiring (via RF.topbar)
        // -----------------------------
        const topbar = RFNS.topbar || {};
        // Depth (rank / echo depth)
        const depthVal = Math.round(typeof snapshot.depth === 'number' ? snapshot.depth : 0);
        // Rolls left
        const rollsVal = Math.round(typeof snapshot.rollsLeft === 'number' ? snapshot.rollsLeft : 0);
        // Echo progress X/Y
        const echoXP = Math.round(typeof snapshot.echoXP === 'number' ? snapshot.echoXP : 0);
        const echoThreshold = Math.round(typeof snapshot.echoThreshold === 'number' ? snapshot.echoThreshold : 25);
        // Echo level (for Prestige unlock)
        const echoLevelVal = Math.round(typeof snapshot.echoLevel === 'number' ? snapshot.echoLevel : 0);
        // Orb count
        const orbsCount = Math.round(typeof snapshot.orbs === 'number' ? snapshot.orbs : 0);
        // Orb charge percentage (clamp 0–100 just in case)
        let orbChargePct = typeof snapshot.orbChargePct === 'number' ? snapshot.orbChargePct : 0;
        orbChargePct = Math.max(0, Math.min(100, Math.round(orbChargePct)));
        // Effective loadout stat total (after skill bonuses)
        let statsTotal = 0;
        try {
            const s = getEffectiveLoadoutStats();
            statsTotal = s && typeof s.total === 'number' ? Math.round(s.total) : 0;
        } catch (e) {
            statsTotal = 0;
        }
        // Call into rf-topbar.js – numbers are now clamped / integer
        if (typeof topbar.setDepth === 'function') {
            topbar.setDepth(depthVal);
        }
        if (typeof topbar.setRolls === 'function') {
            topbar.setRolls(rollsVal);
        }
        if (typeof topbar.setEcho === 'function') {
            topbar.setEcho(echoXP, echoThreshold);
        }
        if (typeof topbar.setOrbs === 'function') {
            topbar.setOrbs(orbsCount);
        }
        if (typeof topbar.setCharge === 'function') {
            topbar.setCharge(orbChargePct);
        }
        if (typeof topbar.setStats === 'function') {
            topbar.setStats(statsTotal);
        }
        // -----------------------------
        // Wire Echo pill click → Ascension view (once)
        // -----------------------------
        if (topbar && typeof topbar.onEchoClick === 'function' && !refreshMeta._echoClickWired) {
            topbar.onEchoClick(() => {
                if (!prestigeUnlocked) return; // locked until Echo 25+
                setActiveView('pres');
            });
            refreshMeta._echoClickWired = true;
        }
        if (topbar && !refreshMeta._topbarClicksWired) {
            // Depth → maybe open map / trials
            if (topbar.onDepthClick) {
                topbar.setDepthClickable(true);
                topbar.onDepthClick(() => setActiveView('combat'));
            }
            // Rolls → open main forge view
            if (topbar.onRollsClick) {
                topbar.setRollsClickable(true);
                topbar.onRollsClick(() => setActiveView('roller'));
            }
            // Orbs → orb management
            if (topbar.onOrbsClick) {
                topbar.setOrbsClickable(true);
                topbar.onOrbsClick(() => setActiveView('orbs'));
            }
            // Charge → maybe open orb details
            if (topbar.onChargeClick) {
                topbar.setChargeClickable(true);
                topbar.onChargeClick(() => setActiveView('skills'));
            }
            // Stats → open build stats sheet
            if (topbar.onStatsClick) {
                topbar.setStatsClickable(true);
                topbar.onStatsClick(() => setActiveView('loadout'));
            }
            refreshMeta._topbarClicksWired = true;
        }
        // -----------------------------
        // Ascension unlock at Echo level 25
        // -----------------------------
        if (echoLevelVal >= 25 && !prestigeUnlocked) {
            prestigeUnlocked = true;
            // Make the Echo pill visually clickable (if topbar supports it)
            if (typeof topbar.setEchoClickable === 'function') {
                topbar.setEchoClickable(true);
            }
            // Auto-open Ascension view once on first unlock
            if (!prestigeFirstShown) {
                prestigeFirstShown = true;
                setActiveView('pres');
            }
        }
        // Keep the shop header (Rolls / Orbs + button states) in sync too
        refreshShopHud();
    }

    function refreshLoadout() {
        // 1) Recompute + stash the loadout meta (set bonuses + combat modifiers)
        syncLoadoutMeta();
        // 2) Effective stats (includes set/skill bonuses if your engines do that)
        const effStats = getEffectiveLoadoutStats();
        // 3) Update the Loadout panel (this calls renderLoadoutBonuses + Echo block)
        if (render.loadout) {
            render.loadout(loadout, effStats);
        }
        // 4) Keep top bar "Stats" pill in sync with equipped loadout
        if (topbar && typeof topbar.setStats === 'function') {
            const total = effStats && typeof effStats.total === 'number' ? effStats.total : 0;
            topbar.setStats(total);
        }
        // 5) Keep orb target dropdown in sync with equipped items
        refreshOrbTargetDropdown();
        // 6) Update combat-related meta UI:
        //    - Set summary / Echo bonus panel (rf-combat-sets)
        //    - Meta stat cards (HP/AP/Crit/Hit/Dmg) via rf-combat helper
        if (combatSets && combatSets.updateCombatSetMeta) {
            combatSets.updateCombatSetMeta(loadout);
        }
        if (combat && typeof combat.updateMetaFromStats === 'function') {
            combat.updateMetaFromStats(effStats);
        }
    }

    function refreshCombat() {
        if (render.combat) {
            render.combat(lastCombatResult, lastCombatLog, duelStats);
        }
        if (combatSets && combatSets.updateCombatSetMeta) {
            combatSets.updateCombatSetMeta(loadout);
        }
    }

    function refreshOrbs() {
        if (render.orbs) {
            const count = orbsModule.getOrbs ? orbsModule.getOrbs() : 0;
            render.orbs(count);
        }
        // New: keep the per-item infusion hint in sync
        updateOrbTargetHint();
    }
    let stashRefreshCount = 0;

    function scheduleStashRefresh(force) {
        const stashView = RFNS.stashView;
        if (!stashView || typeof stashView.scheduleRefresh !== 'function') {
            return;
        }
        const hardForce = !!force;
        // 🧠 If stash isn't even the active view and this isn't a forced refresh,
        // skip the work. You already call scheduleStashRefresh(true) in the
        // places where you *really* need it (e.g., after restore / equip changes).
        if (!hardForce && currentView !== 'stash') {
            return;
        }
        stashRefreshCount++;
        stashView.scheduleRefresh({
            items,
            autoRolling,
            currentView,
            sortKey: currentSort,
            filterKey: currentFilter, // rarity
            filterType: currentFilterType, // weapon/armor/trinket
            filterMaterial: currentFilterMaterial, // stone/iron/gale/ash/sun/night/frost
            filterInfluence: currentFilterInfluence, // might/power/precision/speed/insight/grace
            onSelect(item) {
                currentItem = item;
                refreshCurrentItem();
                setActiveView('roller');
            }
        }, hardForce);
    }
    // ------------------------------------
    // VIEW SWITCHING
    // ------------------------------------
    function closeLoadoutOverlay() {
        const picker = RFNS.loadoutPicker;
        if (picker && typeof picker.closeOverlay === 'function') {
            picker.closeOverlay(el);
        } else if (el.loadoutPicker) {
            el.loadoutPicker.style.display = 'none';
        }
    }

    function setActiveView(viewName) {
      RFNS.tutorial?.signal('view', viewName);

        currentView = viewName;
        const panels = {
            title: el.viewTitle, // ✅ ADD THIS
            roller: el.viewRoller,
            metashop: el.viewMetashop,
            stash: el.viewStash,
            loadout: el.viewLoadout,
            combat: el.viewCombat,
            orbs: el.viewOrbs,
            skills: el.viewSkilltree,
            shop: el.viewShop,
            pres: el.viewPres, // NEW: Prestige view (no bottom tab)
            'title-inventory': el.viewTitleInventory
        };
        const tabs = {
            roller: el.tabRoller,
            stash: el.tabStash,
            loadout: el.tabLoadout,
            combat: el.tabCombat,
            orbs: el.tabOrbs,
            skills: el.tabSkilltree
            // no tab for pres – accessed via topbar Echo pill
        };
        // Show / hide views
        Object.keys(panels).forEach(key => {
            const panel = panels[key];
            if (!panel) return;
            const active = key === viewName;
            panel.classList.toggle('rf-view--active', active);
            panel.style.display = active ? 'block' : 'none';
        });
        // Update bottom-nav tabs
        Object.keys(tabs).forEach(key => {
            const tab = tabs[key];
            if (!tab) return;
            const active = key === viewName;
            tab.classList.toggle('rf-tab--active', active);
            tab.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        // if you leave loadout, close picker overlay
        if (viewName !== 'loadout') {
            closeLoadoutOverlay();
        }
        // whenever we land on the Stash screen, make sure stash is fresh
        if (viewName === 'stash') {
            scheduleStashRefresh();
        }
        // Whenever we land on Prestige, refresh its panel
        if (viewName === 'pres') {
            updatePrestigePanel();
        }
        // View-specific helper hooks
        if (RF && RF.titleInventory && typeof RF.titleInventory.onViewChange === 'function') {
            RF.titleInventory.onViewChange(viewName);
        }
    }
    // ------------------------------------
    // ECHO DEPTH HOOKS
    // ------------------------------------
    function applyEchoXP(amount, source) {
        if (!echo.addXP) return;
        const v = typeof amount === 'number' ? amount : 0;
        if (v <= 0) return;
        const ctx = {
            source: source || 'generic'
        };
        if (render && typeof render.logEcho === 'function') {
            ctx.logFn = render.logEcho;
        }
        // Update Echo progression
        const res = echo.addXP(v, ctx);
        // Keep rolls in sync with any extra rolls granted on level-up
        if (res && res.extraRolls) {
            rollsLeft += res.extraRolls;
        }
        // Immediately sync Rank Depth → Skill Tree points
        if (skilltree && typeof skilltree.syncRankDepth === 'function') {
            skilltree.syncRankDepth();
        }
        // Make sure the top meta bar updates whenever Echo changes
        notifySkilltreeRollsChanged();
        refreshMeta();
    }

    function notifySkilltreeRollsChanged() {
        if (skilltree && typeof skilltree.onRollsChanged === "function") {
            skilltree.onRollsChanged();
        }
    }

    function applyEchoFromItem(item) {
        if (!item) return;
        const base = echo.xpFromItem ? echo.xpFromItem(item) : 0;
        if (base <= 0) return;
        const scrapMult = typeof tuning.echoXpFromScrapMult === 'number' ? tuning.echoXpFromScrapMult : defaultTuning.echoXpFromScrapMult;
        const perItemCap = 30;
        const xp = Math.min(base * scrapMult, perItemCap);
        if (xp > 0) {
            applyEchoXP(xp, 'scrap');
        }
    }

    function getEchoLevelSafe() {
        const es = echo.getState ? echo.getState() : {
            echoLevel: 0
        };
        return es.echoLevel || 0;
    }

    function awardScrapRolls(count) {
        const mult = getScrapRollsMultiplier();
        rollsLeft += count * mult;
    }
    /////////
    // ------------------------------------
    // SAVE / LOAD (localStorage)
    // ------------------------------------
    const SAVE_KEY = 'RF_SAVE_v1';
    let saveTimer = null;

    function sanitizeItem(it) {
        if (!it) return null;
        return {
            id: it.id,
            name: it.name,
            slot: it.slot,
            subtype: it.subtype,
            element: it.element,
            rarity: it.rarity,
            stats: {
                ...(it.stats || {})
            },
            total: typeof it.total === 'number' ? it.total : 0,
            createdAt: it.createdAt || null
        };
    }

    function buildSaveSnapshot() {
        const RFNS = window.RF || (window.RF = {});
        // -------------------------------
        // MODULE STATES
        // -------------------------------
        const echoState = RFNS.echo && typeof RFNS.echo.toSave === "function" ? RFNS.echo.toSave() || null : null;
        const orbState = (orbsModule && typeof orbsModule.toSave === "function" ? (orbsModule.toSave() ?? null) : null) ?? (orbsModule && typeof orbsModule.getOrbState === "function" ? (orbsModule.getOrbState() ?? null) : null) ?? null;
        const skilltreeState = RFNS.skilltree && typeof RFNS.skilltree.toSave === "function" ? RFNS.skilltree.toSave() || null : null;
        // -------------------------------
        // LOADOUT (NEW CANONICAL SHAPE)
        // -------------------------------
        // IDs only. This is what your deferred rewire should prefer.
        const loadoutState = RFNS.loadout && typeof RFNS.loadout.toSave === "function" ? RFNS.loadout.toSave() || null : null;
        // -------------------------------
        // LOADOUT (LEGACY SHAPE)
        // -------------------------------
        // Keep this temporarily so older saves / older restore code don't break.
        // You can delete this later once you're confident everything is migrated.
        const legacyLoadout = {};
        try {
            if (typeof loadout !== "undefined" && loadout && typeof sanitizeItem === "function") {
                Object.keys(loadout).forEach(k => {
                    legacyLoadout[k] = sanitizeItem(loadout[k]);
                });
            }
        } catch (_) {}
        // -------------------------------
        // META (SAFE)
        // -------------------------------
        const safeMeta = metaState ? {
            total: typeof getMetaTotal === "function" ? getMetaTotal() : (metaState.total || 0),
            hasPrestiged: !!metaState.hasPrestiged,
            keptRelic: typeof sanitizeItem === "function" ? sanitizeItem(metaState.keptRelic) : (metaState.keptRelic || null)
        } : null;
        // -------------------------------
        // MAIN SNAPSHOT
        // -------------------------------
        return {
            v: 1,
            ts: Date.now(),
            // --- CORE RUN STATE ---
            currentView,
            rollsLeft,
            items: (Array.isArray(items) ? items : []).map(it => typeof sanitizeItem === "function" ? sanitizeItem(it) : it),
            currentItemId: currentItem ? currentItem.id : null,
            // ✅ New canonical ID-only loadout
            loadoutState,
            // 🧓 Legacy object-shape loadout (temporary bridge)
            loadout: legacyLoadout,
            collection: Array.from(collectionSet || []),
            totalLegendary,
            streak,
            bestItemName,
            duelCount,
            duelStats,
            endlessStockUnlocked,
            // --- FILTER UI ---
            sort: currentSort,
            filter: {
                rarity: currentFilter,
                type: currentFilterType,
                material: currentFilterMaterial,
                influence: currentFilterInfluence
            },
            // --- MODULE STATES ---
            echoState,
            orbState,
            skilltreeState,
            // --- META RUN STATE ---
            metaState: safeMeta,
            // --- EXTRA ---
            // Keep this for safety; prefer echoState.depth if you ever consolidate later.
            currentDepth: typeof currentDepth === "number" ? currentDepth : (echoState && typeof echoState.depth === "number" ? echoState.depth : null),
            skillPointsSpent: RFNS.skilltree && typeof RFNS.skilltree.getPointsSpent === "function" ? RFNS.skilltree.getPointsSpent() : 0
        };
    }

    function applySaveSnapshot(snap) {
        if (!snap || snap.v !== 1) {
            dbgLoad(`Load failed: Snapshot is null or version (${snap?.v}) is not 1.`);
            return false;
        }
        dbgLoad("Starting snapshot application (SAFE MODE).", snap);
        const RFNS = window.RF || (window.RF = {});
        // -----------------------------------------------------------------------
        // 1) RESTORE META STATE
        // -----------------------------------------------------------------------
        if (snap.metaState && metaState) {
            metaState.total = Math.max(0, snap.metaState.total || 0);
            metaState.hasPrestiged = !!snap.metaState.hasPrestiged;
            metaState.keptRelic = snap.metaState.keptRelic || null;
        }
        // -----------------------------------------------------------------------
        // 2) RESTORE BASIC RUN VARIABLES
        // -----------------------------------------------------------------------
        if (typeof snap.rollsLeft === "number") rollsLeft = snap.rollsLeft;
        if (snap.currentView) currentView = snap.currentView;
        // Restore depth (raw), actual echo module will be restored deferred
        if (typeof snap.currentDepth === "number") {
            currentDepth = snap.currentDepth;
        }
        // -----------------------------------------------------------------------
        // 3) RESTORE ITEMS (RAW ONLY)
        // -----------------------------------------------------------------------
        items.length = 0;
        const savedItems = Array.isArray(snap.items) ? snap.items : [];
        for (const item of savedItems) items.push(item);
        dbgLoad(`Loaded ${items.length} raw item data blobs. Live object creation deferred.`);
        // Build a RAW index for immediate lookup safety.
        // Deferred pass will replace with LIVE objects + final index.
        const rawIndex = {};
        for (const it of items) {
            if (it && it.id) rawIndex[it.id] = it;
        }
        try {
            if (typeof stashIndex !== "undefined") {
                stashIndex = rawIndex;
            }
        } catch (_) {}
        // -----------------------------------------------------------------------
        // 4) RESTORE CURRENT ITEM (RAW)
        // -----------------------------------------------------------------------
        currentItem = null;
        if (snap.currentItemId) {
            currentItem = rawIndex[snap.currentItemId] || null;
            dbgLoad(`Current Item ID ${snap.currentItemId} loaded (raw): ${!!currentItem}.`);
        }
        // -----------------------------------------------------------------------
        // 5) RESTORE COLLECTION + SIMPLE STATS
        // -----------------------------------------------------------------------
        collectionSet = new Set(Array.isArray(snap.collection) ? snap.collection : []);
        totalLegendary = snap.totalLegendary || 0;
        streak = snap.streak || 0;
        bestItemName = snap.bestItemName || "—";
        duelCount = snap.duelCount || 0;
        duelStats = snap.duelStats || duelStats;
        endlessStockUnlocked = !!snap.endlessStockUnlocked;
        // -----------------------------------------------------------------------
        // 6) RESTORE FILTERS
        // -----------------------------------------------------------------------
        currentSort = snap.sort || currentSort;
        const f = snap.filter || {};
        currentFilter = f.rarity || currentFilter;
        currentFilterType = f.type || currentFilterType;
        currentFilterMaterial = f.material || currentFilterMaterial;
        currentFilterInfluence = f.influence || currentFilterInfluence;
        // -----------------------------------------------------------------------
        // 7) QUEUE MODULE + LOADOUT RESTORE (DEFERRED)
        // -----------------------------------------------------------------------
        pendingModuleRestore = {
            echoState: snap.echoState || null,
            orbState: snap.orbState || null,
            skilltreeState: snap.skilltreeState || null,
            // ✅ Prefer new canonical shape
            loadoutState: snap.loadoutState || null,
            // 🧓 Legacy fallback if needed by your deferred restore
            loadoutLegacy: snap.loadout || null
        };
        dbgLoad("Module state queued for deferred restore.");
        // -----------------------------------------------------------------------
        // 8) LIGHT UI BASE REFRESH
        // -----------------------------------------------------------------------
        // These should be safe even before full rehydration.
        try {
            refreshMeta();
        } catch (_) {}
        try {
            refreshCombat();
        } catch (_) {}
        try {
            refreshOrbs();
        } catch (_) {}
        try {
            scheduleStashRefresh(true);
        } catch (_) {}
        dbgLoad("Snapshot application COMPLETE (Safe Mode).");
        // IMPORTANT:
        // Your init should call deferredItemAndLoadoutRestore(snap)
        // and THEN switch views / do final refresh.
        return true;
    }

    function hasSave() {
        try {
            return !!global.localStorage.getItem(SAVE_KEY);
        } catch (e) {
            return false;
        }
    }

    function saveGame(immediate) {
        try {
            const snap = buildSaveSnapshot();
            global.localStorage.setItem(SAVE_KEY, JSON.stringify(snap));
            // Refresh title buttons if we’re on title
            if (render && typeof render.title === 'function') {
                render.title({
                    hasPrestiged: !!(metaState && metaState.hasPrestiged),
                    metaTotal: getMetaTotal(),
                    bestDepth: getRankDepthForSkilltree(),
                    keptItem: metaState && metaState.keptRelic,
                    hasSave: true
                });
            }
            if (immediate && render && typeof render.logEcho === 'function') {
                render.logEcho('Run saved.');
            }
        } catch (e) {
            // silent fail
        }
    }

    function scheduleSave(reason) {
        // Debounce to avoid hammering storage during auto-roll loops
        if (saveTimer) {
            global.clearTimeout(saveTimer);
            saveTimer = null;
        }
        saveTimer = global.setTimeout(() => {
            saveTimer = null;
            saveGame(false);
        }, 250);
    }

    function clearSave() {
        try {
            global.localStorage.removeItem(SAVE_KEY);
        } catch (e) {}
        if (render && typeof render.title === 'function') {
            render.title({
                hasPrestiged: !!(metaState && metaState.hasPrestiged),
                metaTotal: getMetaTotal(),
                bestDepth: getRankDepthForSkilltree(),
                keptItem: metaState && metaState.keptRelic,
                hasSave: false
            });
        }
    }
    /**
     * Executes the item and loadout re-wiring AFTER all modules are initialized.
     * This resolves the race condition caused by the save adapter running too early.
     * Assumes RF.items and RF.loadout are now available.
     */
    function deferredItemAndLoadoutRestore(snapData) {
        if (!snapData || !Array.isArray(snapData.items)) return;
        dbgLoad("Starting DEFERRED item + loadout restore.", snapData);
        const RFNS = global.RF || (global.RF = {});
        const itemsArr = global.items || [];
        let stashIndexLocal = {};
        // -------------------------------
        // 1) LIVE ITEM REHYDRATION
        // -------------------------------
        const createFromSave = RFNS.items?.createFromSave;
        if (typeof createFromSave !== "function") {
            console.error("[RF.game] FATAL: RF.items.createFromSave missing.");
            return;
        }
        const liveItems = snapData.items.map(createFromSave).filter(Boolean);
        itemsArr.length = 0;
        for (const it of liveItems) itemsArr.push(it);
        dbgLoad(`Deferred: Recreated ${liveItems.length} live item objects.`);
        // -------------------------------
        // 2) REBUILD STASH + stashIndex
        // -------------------------------
        // Prefer a local index build; only assign to global stashIndex if it exists.
        if (RFNS.stash?.reset) RFNS.stash.reset();
        stashIndexLocal = {};
        if (RFNS.stash?.addItem) {
            for (const it of itemsArr) {
                RFNS.stash.addItem(it);
                if (it && it.id != null) stashIndexLocal[it.id] = it;
            }
        } else {
            // Fallback index even if stash module isn't present
            for (const it of itemsArr) {
                if (it && it.id != null) stashIndexLocal[it.id] = it;
            }
        }
        // If your game expects a global stashIndex variable, keep it in sync.
        try {
            if (typeof stashIndex !== "undefined") {
                stashIndex = stashIndexLocal;
            }
        } catch (_) {}
        dbgLoad(`Deferred: Stash rebuilt with ${itemsArr.length} items.`);
        // -------------------------------
        // 3) RE-WIRE LOADOUT (NEW + LEGACY)
        // -------------------------------
        const savedLoadoutState = snapData.loadoutState; // ✅ new shape: IDs only
        const savedLoadoutLegacy = snapData.loadout; // 🧓 legacy shape: objects
        const newLoadout = {
            weapon: null,
            armor: null,
            trinket1: null,
            trinket2: null
        };
        let equippedCount = 0;
        // ---- New path: IDs only ----
        if (savedLoadoutState && typeof savedLoadoutState === "object") {
            for (const slot of Object.keys(newLoadout)) {
                const id = savedLoadoutState[slot];
                if (!id) continue;
                const liveItem = stashIndexLocal[id];
                if (liveItem) {
                    newLoadout[slot] = liveItem;
                    equippedCount++;
                    dbgLoad(`Deferred: Rewired ${slot} with ${id} (loadoutState)`);
                }
            }
        }
        // ---- Legacy path: saved objects with .id ----
        else if (savedLoadoutLegacy && typeof savedLoadoutLegacy === "object") {
            for (const slot of Object.keys(newLoadout)) {
                const saved = savedLoadoutLegacy[slot];
                const id = saved && saved.id;
                if (!id) continue;
                const liveItem = stashIndexLocal[id];
                if (liveItem) {
                    newLoadout[slot] = liveItem;
                    equippedCount++;
                    dbgLoad(`Deferred: Rewired ${slot} with ${id} (legacy loadout)`);
                }
            }
        }
        if (RFNS.loadout?.setLoadout) {
            RFNS.loadout.setLoadout(newLoadout);
        } else {
            // Ultra-fallback: mutate if module missing setLoadout
            const lo = RFNS.loadout?.get ? RFNS.loadout.get() : null;
            if (lo) Object.assign(lo, newLoadout);
        }
        dbgLoad(`Deferred: Loadout set (${equippedCount} items).`);
        // -------------------------------
        // 4) RESTORE ECHO + ORBS
        // -------------------------------
        // Support both naming styles: restore() or fromSave()
        if (snapData.echoState) {
            if (RFNS.echo?.restore) RFNS.echo.restore(snapData.echoState);
            else if (RFNS.echo?.fromSave) RFNS.echo.fromSave(snapData.echoState);
            dbgLoad("Deferred: Echo state restored.");
        }
        if (snapData.orbState) {
            if (RFNS.orbs?.restore) RFNS.orbs.restore(snapData.orbState);
            else if (RFNS.orbs?.fromSave) RFNS.orbs.fromSave(snapData.orbState);
            dbgLoad("Deferred: Orbs state restored.");
        }
        // -------------------------------
        // 5) RESTORE DEPTH (critical)
        // -------------------------------
        if (typeof snapData.currentDepth === "number") {
            if (RFNS.echo?.setDepth) {
                RFNS.echo.setDepth(snapData.currentDepth);
            }
        }
        // -------------------------------
        // 6) RESTORE SKILLTREE
        // -------------------------------
        if (snapData.skilltreeState) {
            if (RFNS.skilltree?.restore) RFNS.skilltree.restore(snapData.skilltreeState);
            else if (RFNS.skilltree?.fromSave) RFNS.skilltree.fromSave(snapData.skilltreeState);
            dbgLoad("Deferred: Skilltree restored.");
        }
        // -------------------------------
        // 7) FINAL UI REFRESH
        // -------------------------------
        try {
            global.syncLoadoutMeta?.();
        } catch (_) {}
        try {
            global.refreshLoadout?.();
        } catch (_) {}
        try {
            global.refreshMeta?.();
        } catch (_) {}
        try {
            global.refreshCombat?.();
        } catch (_) {}
        try {
            global.refreshOrbs?.();
        } catch (_) {}
        try {
            global.scheduleStashRefresh?.(true);
        } catch (_) {}
        dbgLoad("DEFERRED restore COMPLETE.");
    }
    // Add this helper function at the top of your rf-game.js file (or where global helpers are defined)
    function dbgLoad(msg, data) {
        if (global.console && global.RF.DEBUG_SAVE) {
            // Log with a specific tag for easy filtering
            console.log(`[RF.gameCore:Load] ${msg}`, data || '');
        }
    }
    // -------------------------------------------------------------
    // DEFERRED MODULE RESTORE (runs AFTER items are live-restored)
    // -------------------------------------------------------------
    function deferredRestoreModules() {
        if (!pendingModuleRestore) return;
        const {
            echoState,
            orbState,
            skilltreeState,
            loadoutSnapshot
        } = pendingModuleRestore;
        dbgLoad('[DeferredRestore] Starting.');
        // --- Echo state ---
        if (echoState && RF.echo && typeof RF.echo.applyState === 'function') {
            try {
                RF.echo.applyState(echoState);
                dbgLoad('[DeferredRestore] Echo state restored.');
            } catch (e) {
                console.error('[DeferredRestore] Echo restore FAILED', e);
            }
        }
        // --- Orb state ---
        if (orbState && RF.orbs && typeof RF.orbs.applyState === 'function') {
            try {
                RF.orbs.applyState(orbState);
                dbgLoad('[DeferredRestore] Orb state restored.');
            } catch (e) {
                console.error('[DeferredRestore] Orb restore FAILED', e);
            }
        }
        // --- Skilltree state ---
        if (skilltreeState && RF.skilltree && typeof RF.skilltree.applySaveState === 'function') {
            try {
                RF.skilltree.applySaveState(skilltreeState);
                dbgLoad('[DeferredRestore] Skilltree restored.');
            } catch (e) {
                console.error('[DeferredRestore] Skilltree restore FAILED', e);
            }
        }
        // --- Loadout restore by item IDs ---
        if (loadoutSnapshot && RF.loadout && typeof RF.loadout.setLoadout === 'function') {
            try {
                const rebuilt = {};
                for (const k of Object.keys(loadoutSnapshot)) {
                    const raw = loadoutSnapshot[k];
                    rebuilt[k] = raw && raw.id ? (stashIndex[raw.id] || null) : null;
                }
                RF.loadout.setLoadout(rebuilt);
                dbgLoad('[DeferredRestore] Loadout restored.');
            } catch (e) {
                console.error('[DeferredRestore] Loadout restore FAILED', e);
            }
        }
        pendingModuleRestore = null;
        // Final meta refresh now that EVERYTHING exists
        refreshMeta();
        refreshCombat();
        refreshOrbs();
        scheduleStashRefresh(true);
        dbgLoad('[DeferredRestore] COMPLETE.');
    }

    function loadGame() {
        try {
            const raw = global.localStorage.getItem(SAVE_KEY);
            if (!raw) return false;
            const snap = JSON.parse(raw);
            return applySaveSnapshot(snap);
        } catch (e) {
            return false;
        }
    }
    // Expose a small API for debug + rf-render title check
    RFNS.game = RFNS.game || {};
    RFNS.game.save = saveGame;
    RFNS.game.load = loadGame;
    RFNS.game.clearSave = clearSave;
    RFNS.game.hasSave = hasSave;
    RFNS.game.scheduleSave = scheduleSave;
    // Safety: save on tab close
    global.addEventListener('beforeunload', () => {
        if (RFNS.save && typeof RFNS.save.saveNow === 'function') {
            RFNS.save.saveNow('beforeunload');
        } else {
            saveGame(false); // fallback
        }
    });
    ///////////
    // ------------------------------------
    // LOADOUT SYSTEM
    // ------------------------------------
    function unequipItemById(id) {
        let changed = false;
        if (loadoutModule && typeof loadoutModule.unequipById === 'function') {
            changed = loadoutModule.unequipById(id);
        } else {
            for (const key of Object.keys(loadout)) {
                if (loadout[key] && loadout[key].id === id) {
                    loadout[key] = null;
                    changed = true;
                }
            }
        }
        if (changed) {
            refreshLoadout();
            // Make sure stash view stays in sync if visible
            scheduleStashRefresh();
        }
    }

    function autoSlotForItem(item) {
        // Prefer shared loadout logic
        if (loadoutModule && typeof loadoutModule.autoSlotFor === 'function') {
            return loadoutModule.autoSlotFor(item);
        }
        // Fallback: local logic
        if (!item) return null;
        if (item.slot === 'weapon') return 'weapon';
        if (item.slot === 'armor') return 'armor';
        if (item.slot === 'trinket') {
            if (!loadout.trinket1) return 'trinket1';
            if (!loadout.trinket2) return 'trinket2';
            return 'trinket1';
        }
        return null;
    }

    function equipCurrentItemAuto() {
        if (!currentItem) return;
        const slotKey = autoSlotForItem(currentItem);
        if (!slotKey) return;
        equipItemToSlot(slotKey, currentItem);
    }

    function getBaseLoadoutStats() {
        // Prefer rf-loadout.js if present
        if (loadoutModule && typeof loadoutModule.getBaseStats === 'function') {
            return loadoutModule.getBaseStats();
        }
        // Fallback: local computation
        const total = {
            STR: 0,
            DEX: 0,
            AGI: 0,
            INT: 0,
            total: 0
        };
        for (const key of Object.keys(loadout)) {
            const it = loadout[key];
            if (!it || !it.stats) continue;
            total.STR += it.stats.STR || 0;
            total.DEX += it.stats.DEX || 0;
            total.AGI += it.stats.AGI || 0;
            total.INT += it.stats.INT || 0;
        }
        total.total = total.STR + total.DEX + total.AGI + total.INT;
        return total;
    }
    // Build and stash the loadout "meta" object used by UI breakdowns
    // (set bonuses, skill effects, combat modifiers, etc.).
    function syncLoadoutMeta() {
        let meta = null;
        // If a dedicated loadout module exposes its own meta, prefer that.
        if (loadoutModule && typeof loadoutModule.getMeta === 'function') {
            meta = loadoutModule.getMeta() || null;
        }
        // Otherwise, reuse the combatSets context (already used by combat).
        else if (combatSets && typeof combatSets.computeCombatSetContext === 'function') {
            meta = combatSets.computeCombatSetContext(loadout) || null;
        }
        // If we still don't have anything, clear any stale meta and bail.
        if (!meta) {
            if (RFNS.loadout) {
                RFNS.loadout.meta = null;
            }
            if (loadout) {
                loadout.meta = null;
            }
            return;
        }
        // Ensure RFNS.loadout exists for rf-render.js
        RFNS.loadout = RFNS.loadout || {};
        // Expose meta in both places rf-render.js checks:
        //  - RFNS.loadout.meta (global)
        //  - loadout.meta (the object passed into renderLoadout)
        RFNS.loadout.meta = meta;
        loadout.meta = meta;
    }
    // Effective stats for the *equipped* loadout, including set + skill bonuses.
    function getEffectiveLoadoutStats() {
        // Prefer rf-loadout.js if present
        if (loadoutModule && typeof loadoutModule.getEffectiveStats === 'function') {
            return loadoutModule.getEffectiveStats();
        }
        // Fallback: use old combatSets engine if available
        if (!combatSets || !combatSets.applySkillBonusesToStats) {
            return getBaseLoadoutStats();
        }
        const base = getBaseLoadoutStats();
        return combatSets.applySkillBonusesToStats(base, loadout);
    }
    // When the skill tree changes, this is our central recompute hook.
    function recomputeSkillDerivedModifiers() {
        const effects = getSkillEffects();
        // Push orb unlocks into rf-orbs if it supports it
        if (orbsModule && typeof orbsModule.setUnlocks === 'function') {
            const orbTypes = ['basic'];
            if (effects.forge_orb_type_material) orbTypes.push('material');
            if (effects.forge_orb_type_influence) orbTypes.push('influence');
            if (effects.forge_orb_type_shift) orbTypes.push('stat-shift');
            const storeFlags = {
                basicStore: !!effects.eco_echo_1,
                advancedStore: !!effects.eco_echo_2,
                keystoneStore: !!effects.eco_echo_keystone
            };
            orbsModule.setUnlocks({
                orbTypes,
                store: storeFlags
            });
        }
        // Endless Stock: on first time unlock, grant a big roll injection
        const hadKeystone = endlessStockUnlocked;
        const hasKeystone = !!effects.eco_rolls_keystone;
        if (hasKeystone && !hadKeystone) {
            endlessStockUnlocked = true;
            const bonus = typeof tuning.endlessStockBonusRolls === 'number' ? tuning.endlessStockBonusRolls : defaultTuning.endlessStockBonusRolls;
            rollsLeft += bonus;
            if (render && typeof render.logEcho === 'function') {
                render.logEcho(`Endless Stock acquired: +${bonus} rolls and free skills.`);
            }
            refreshMeta();
            scheduleSave('skills');
            notifySkilltreeRollsChanged();
        } else if (!hasKeystone && hadKeystone) {
            // If you somehow respec out of Endless Stock, turn off free-skill mode
            endlessStockUnlocked = false;
            notifySkilltreeRollsChanged();
        }
        // Recompute any derived displays
        refreshLoadout();
        refreshMeta();
    }
    // ------------------------------------
    // ORB TARGET (EQUIPPED GEAR ONLY)
    // ------------------------------------
    let orbTargetSlotKey = null;

    function getEquippedSlots() {
        const entries = [];
        for (const key of Object.keys(loadout)) {
            // Skip non-relic / meta bookkeeping slots
            if (key === 'meta' || key === 'echoMeta' || key === 'currency') continue;
            const it = loadout[key];
            if (!it) continue;
            // Never show "undefined"
            const itemName = it.name || it.displayName || it.baseName || 'Relic';
            let label;
            if (key === 'weapon') label = `Weapon – ${itemName}`;
            else if (key === 'armor') label = `Armor – ${itemName}`;
            else if (key === 'trinket1') label = `Trinket 1 – ${itemName}`;
            else if (key === 'trinket2') label = `Trinket 2 – ${itemName}`;
            else {
                // Capitalize any other slot key
                const prettyKey = key.charAt(0).toUpperCase() + key.slice(1);
                label = `${prettyKey} – ${itemName}`;
            }
            entries.push({
                slotKey: key,
                item: it,
                label
            });
        }
        return entries;
    }

    function ensureOrbTargetSlot() {
        const equipped = getEquippedSlots();
        if (!equipped.length) {
            orbTargetSlotKey = null;
            return;
        }
        const stillValid = equipped.find(e => e.slotKey === orbTargetSlotKey);
        if (!stillValid) {
            orbTargetSlotKey = equipped[0].slotKey;
        }
    }

    function getOrbTargetItem() {
        if (!orbTargetSlotKey) return null;
        return loadout[orbTargetSlotKey] || null;
    }

    function refreshOrbTargetDropdown() {
        if (!el.orbTargetSelect) return;
        const select = el.orbTargetSelect;
        const equipped = getEquippedSlots();
        select.innerHTML = '';
        if (!equipped.length) {
            const opt = d.createElement('option');
            opt.value = '';
            opt.textContent = 'No relics equipped';
            opt.disabled = true;
            opt.selected = true;
            select.appendChild(opt);
            return;
        }
        equipped.forEach(entry => {
            const opt = d.createElement('option');
            opt.value = entry.slotKey;
            opt.textContent = entry.label;
            if (entry.slotKey === orbTargetSlotKey) {
                opt.selected = true;
            }
            select.appendChild(opt);
        });
    }

    function updateOrbTargetHint() {
        // Optional hint labels in the DOM
        const hintPrimary = d.getElementById('orb-hint');
        const hintDup = d.getElementById('orb-hint-dup');
        if (!hintPrimary && !hintDup) return;
        const target = getOrbTargetItem();
        const apply = (el, text) => {
            if (!el) return;
            el.textContent = text;
        };
        // No target equipped at all
        if (!target) {
            apply(hintPrimary, 'Choose a relic above to infuse with Echo Orbs.');
            apply(hintDup, 'Equip a relic and select it as the forge target to see infusion cost.');
            return;
        }
        // No helper available yet (safety)
        if (!orbsModule.getOrbUsageInfo) {
            apply(hintPrimary, `${target.name || 'Current relic'} is ready for infusion.`);
            apply(hintDup, '');
            return;
        }
        const info = orbsModule.getOrbUsageInfo(target);
        const uses = info.uses || 0;
        const cost = info.nextCost || 1;
        const have = info.orbsAvailable || 0;
        const baseLabel = `${target.name || 'Current relic'} — infusions: ${uses} · next infusion costs ${cost} orb${cost === 1 ? '' : 's'}`;
        const suffix = have >= cost ? ` (you have ${have})` : ` (you have ${have}; need ${cost - have} more)`;
        const msg = baseLabel + suffix;
        apply(hintPrimary, msg);
        apply(hintDup, msg);
    }
    // ------------------------------------
    // LOADOUT PICKER (OVERLAY)
    // ------------------------------------
    function openLoadoutOverlay(slotKey) {
        const picker = RFNS.loadoutPicker;
        if (!picker || typeof picker.openOverlay !== 'function') return;
        picker.openOverlay({
            slotKey,
            loadout,
            items,
            el,
            onEquip(targetSlotKey, item) {
                equipItemToSlot(targetSlotKey, item);
            },
            onUnequip(targetSlotKey) {
                unequipSlotToInventory(targetSlotKey);
            }
        });
    }
    // ------------------------------------
    // COMBAT SYSTEM (delegates to rf-combat.js)
    // ------------------------------------
    function runCombatTrial() {
        if (!combat.runCombatTrial) {
            // safety: if rf-combat.js isn't loaded, do nothing
            return;
        }
        const s = getEffectiveLoadoutStats();
        const echoLevel = getEchoLevelSafe();
        const setContext = combatSets && combatSets.computeCombatSetContext ? combatSets.computeCombatSetContext(loadout) : null;
        const skillEffectsSnapshot = {
            ...(RFNS.skillEffects || {})
        };
        const outcome = combat.runCombatTrial({
            stats: s,
            echoLevel,
            duelCount,
            difficulty: tuning.duelDifficulty || 1,
            // NEW: pass through set + skill context for richer combat logic / logs
            sets: setContext,
            skillEffects: skillEffectsSnapshot
        });
        // update local state from outcome
        duelCount = outcome.duelCount;
        lastCombatResult = outcome.result;
        lastCombatLog = outcome.log || [];
        const reward = outcome.reward || {
            echoXP: 0,
            bonusRolls: 0,
            orb: false,
            orbDepth: null
        };
        const r = lastCombatResult;
        // Update duelStats (ignore no-gear)
        if (r && r.outcome && r.outcome !== 'no-gear') {
            duelStats.totalDuels++;
            if (r.outcome === 'win') {
                duelStats.wins++;
                const depth = r.enemyLevel || 0;
                if (depth > duelStats.bestDepthWin) {
                    duelStats.bestDepthWin = depth;
                }
            } else if (r.outcome === 'loss') {
                duelStats.losses++;
            } else if (r.outcome === 'draw') {
                duelStats.draws++;
            } else if (r.outcome === 'standoff') {
                duelStats.standoffs++;
            }
        }
        // apply rewards
        let xpApplied = 0;
        if (reward.echoXP) {
            const mult = tuning.echoXpFromCombatMult || 1;
            xpApplied = Math.round(reward.echoXP * mult);
            if (xpApplied > 0) {
                applyEchoXP(xpApplied, 'combat');
            }
            // (no extra sync here; applyEchoXP already notifies the tree + meta)
        }
        if (reward.bonusRolls) {
            rollsLeft += Math.round(reward.bonusRolls);
        }
        // Boss orbs – Forge Orb Income (boss) scales drops with skill power
        if (reward.orb && orbsModule.gainBossOrb) {
            const effects = getSkillEffects();
            const sp = RFNS.skillPower || {};
            let drops = 1;
            if (effects.forge_orb_income_boss) {
                const p = typeof sp.forge_orb_income_boss === 'number' ? sp.forge_orb_income_boss : 1;
                drops += p; // base +1 extra orb at power 1
            }
            for (let i = 0; i < drops; i++) {
                orbsModule.gainBossOrb(reward.orbDepth, render.logOrb);
            }
            refreshOrbs();
        }
        if (xpApplied > 0) {
            duelStats.totalEchoFromDuels += xpApplied;
        }
        // reflect updated meta + combat in UI
        refreshMeta();
        refreshCombat();
    }
    // Auto-duel toggler (long-press Fight button)
    function toggleAutoDuel(on, opts) {
        const silent = !!(opts && opts.silent);
        if (typeof on === 'boolean') autoDueling = on;
        else autoDueling = !autoDueling;
        if (autoDueling) {
          RFNS.tutorial?.signal('delving');

            if (autoDuelInterval) {
                global.clearInterval(autoDuelInterval);
            }
            if (el.btnFight) {
                el.btnFight.classList.add('auto-on');
                el.btnFight.textContent = 'Auto-dueling…';
            }
            // ✅ Toast ON (once, player-facing)
            if (!silent) {
                RFNS.toast?.({
                    title: 'Auto-duel enabled',
                    body: 'Fighting echoes automatically.',
                    type: 'info',
                    duration: 1800
                });
            }
            const delay = 700; // ms between duels
            autoDuelInterval = global.setInterval(() => {
                runCombatTrial();
                // stop if we lose or have no gear
                if (!lastCombatResult) return;
                const o = lastCombatResult.outcome;
                if (o === 'no-gear') {
                    toggleAutoDuel(false, {
                        reason: 'no-gear'
                    });
                }
            }, delay);
        } else {
            if (autoDuelInterval) {
                global.clearInterval(autoDuelInterval);
                autoDuelInterval = null;
            }
            if (el.btnFight) {
                el.btnFight.classList.remove('auto-on');
                el.btnFight.textContent = 'Fight next Echo';
            }
            // ✅ Toast OFF
            if (!silent) {
                RFNS.toast?.({
                    title: 'Auto-duel stopped',
                    type: 'info',
                    duration: 1400
                });
            }
        }
    }
    // ------------------------------------
    // ORB SYSTEM (delegates to rf-orbs.js)
    // ------------------------------------
    function addOrbCharge(amount) {
        if (!amount || !orbsModule.addCharge) return;
        orbsModule.addCharge(amount, render.logOrb);
        refreshOrbs();
    }

    function useOrbOnEquipped() {
        if (!orbsModule.useOnItem) return;
        const targetItem = getOrbTargetItem();
        if (!targetItem) {
            // no equipped target – just refresh orbs so any "no orbs" msg shows
            refreshOrbs();
            return;
        }
        const res = orbsModule.useOnItem(targetItem, render.logOrb);
        if (!res || !res.changed) {
            // no change, but still refresh orbs (e.g., "no orbs" message)
            refreshOrbs();
            return;
        }
        const cap = typeof tuning.statCapTotal === 'number' ? tuning.statCapTotal : defaultTuning.statCapTotal;
        const newItem = clampItemStatsToCap(res.item, cap);
        // put upgraded item back into the same loadout slot
        if (orbTargetSlotKey && loadout[orbTargetSlotKey]) {
            loadout[orbTargetSlotKey] = newItem;
        }
        // 🔥 NEW: update the forge target card with the upgraded item
        if (orbsModule.updateForgeTargetCard) {
            orbsModule.updateForgeTargetCard(newItem);
        }
        // optionally also show it on the main item card
        currentItem = newItem;
        refreshMeta();
        refreshCurrentItem();
        refreshLoadout();
        scheduleStashRefresh();
        refreshOrbs();
        scheduleSave('orb-use');
    }
    // ------------------------------------
    // SCRAP / BULK SCRAP
    // ------------------------------------
    function scrapItemById(id) {
        const idx = items.findIndex(i => i.id === id);
        if (idx === -1) return;
        const [removed] = items.splice(idx, 1);
        // keep optional stash module in sync
        if (stash.removeItemById) {
            stash.removeItemById(id);
        }
        unequipItemById(removed.id);
        // Echo from item + scrap rolls
        applyEchoFromItem(removed);
        awardScrapRolls(1);
        // Skill-based bonuses (Scrap Savant, Salvage Siphon, Echo Salvage, etc.)
        applyScrapSkillBonuses(removed);
        if (currentItem && currentItem.id === removed.id) {
            currentItem = null;
            refreshCurrentItem();
        }
        refreshMeta();
        scheduleStashRefresh();
        refreshLoadout();
        scheduleSave('scrap');
    }
const COMMON_STASH_CAP = 500;
const RARE_STASH_CAP = 500;


function countCommonInStash() {
  // Prefer stash module if it exposes items; otherwise fall back to `items`.
  if (stash && typeof stash.getItems === 'function') {
    const arr = stash.getItems() || [];
    return arr.reduce((n, it) => n + (it?.rarity === 'common' ? 1 : 0), 0);
  }
  return items.reduce((n, it) => n + (it?.rarity === 'common' ? 1 : 0), 0);
}
function countRareInStash() {
  // Prefer stash module if it exposes items; otherwise fall back to `items`.
  if (stash && typeof stash.getItems === 'function') {
    const arr = stash.getItems() || [];
    return arr.reduce((n, it) => n + (it?.rarity === 'rare' ? 1 : 0), 0);
  }
  return items.reduce((n, it) => n + (it?.rarity === 'rare' ? 1 : 0), 0);
}
function fireAutoScrapIndicator() {
  const el = document.getElementById('autoscrap-indicator');
  if (!el) return;

  el.classList.remove('is-firing');
  // force reflow so the animation retriggers
  void el.offsetWidth;
  el.classList.add('is-firing');
}
function fireAutoScrapIndicatorRare() {
  const el = document.getElementById('autoscrap-indicator-rare');
  if (!el) return;

  el.classList.remove('is-firing');
  // force reflow so the animation retriggers
  void el.offsetWidth;
  el.classList.add('is-firing');
}
function autoScrapNewItem(item, reason) {
  // This mirrors the *effects* of scrapping, but without removing from arrays
  // (because we’re scrapping before it ever gets added).
  applyEchoFromItem(item);
  awardScrapRolls(1);
  applyScrapSkillBonuses(item);
}

    function bulkScrapByRarity(rarity) {
        if (!rarity) return;
        let scrapped = 0;
        const kept = [];
        for (const it of items) {
            if (it.rarity === rarity) {
                scrapped++;
                unequipItemById(it.id);
                applyEchoFromItem(it);
                applyScrapSkillBonuses(it);
                // mirror stash module
                if (stash.removeItemById) {
                    stash.removeItemById(it.id);
                }
            } else {
                kept.push(it);
            }
        }
        if (!scrapped) return;
        items = kept;
        RFNS.runStats?.inc('itemsScrapped', scrapped);
        // stash module also Supportorts bulk
        if (stash.removeByRarity) {
            stash.removeByRarity(rarity);
        }

        function fmtRolls(n) {
            return Number.isInteger(n) ? n : n.toFixed(2).replace(/\.00$/, '');
        }
        // capture rolls before
        const rollsBefore = rollsLeft;
        awardScrapRolls(scrapped);
        const mult = getScrapRollsMultiplier();
        const rawGain = Math.max(0, rollsLeft - rollsBefore);
        const rollsGained = fmtRolls(rawGain);
        // compute actual gain (respects skills, meta, future changes)
        RF.toast(`Scrapped ${scrapped} items`, {
            body: `+${rollsGained} rolls (×${mult.toFixed(2)})`,
            type: rollsGained >= 10 ? 'rare' : 'good'
        });
        refreshMeta();
        scheduleStashRefresh();
        refreshLoadout();
        scheduleSave('scrap');
    }
    // ------------------------------------
    // ROLL / AUTO ROLL
    // ------------------------------------
    // Loot stat multiplier / stat cap (delegates to helpers/rf-economy.js)
    function applyLootStatMultiplier(item) {
        const econ = RFNS.econ || null;
        if (econ && typeof econ.applyLootStatMultiplier === 'function') {
            return econ.applyLootStatMultiplier(item);
        }
        // Fallback: return item unchanged if helper isn't loaded
        return item;
    }

    function getMetaBonusRolls() {
        if (RFNS.metashop && typeof RFNS.metashop.getTotalBonusValue === 'function') {
            return RFNS.metashop.getTotalBonusValue('meta-rolls-1') || 0;
        }
        return 0;
    }

    function getBaseInitialRolls() {
        return typeof tuning.initialRolls === 'number' ? tuning.initialRolls : defaultTuning.initialRolls;
    }

    function getInitialRollsWithMeta() {
        return getBaseInitialRolls() + getMetaBonusRolls();
    }
    // New helper function for the end of performRoll
    function applyRollSkillBonuses() {
        const effects = RFNS.skillEffects || {};
        const sp = RFNS.skillPower || {};
        // Critical Roll Chance (eco_rolls_3)
        if (effects.eco_rolls_3) {
            const p = typeof sp.eco_rolls_3 === 'number' ? sp.eco_rolls_3 : 1;
            const chance = 0.05 * p; // 5% chance per point
            if (Math.random() < chance) {
                // Call performRoll with 'true' to skip cost, charge, and recursion
                performRoll(true);
                if (RFNS.render && RFNS.render.logEcho) {
                    // Log the bonus roll for the user
                    RFNS.render.logEcho('Critical Roll: Gained a free bonus relic!');
                }
            }
        }
    }
    // Full replacement for function performRoll
function performRoll(isBonusRoll) {
  // If it's a bonus roll, we skip cost check and deduction.
  if (!isBonusRoll && rollsLeft <= 0) return;

  let item = generateItem();
  item.createdAt = Date.now();

  // Apply loot tuning
  item = applyLootStatMultiplier(item);

  // ✅ NEW: cap enforcement (auto-scrap before adding)
  const isCommonCapped = item?.rarity === 'common' && countCommonInStash() >= COMMON_STASH_CAP;
  const isRareCapped   = item?.rarity === 'rare'   && countRareInStash()   >= RARE_STASH_CAP;

  if (isCommonCapped || isRareCapped) {
    // Still count the roll happening (optional, but usually desired)
    RFNS.runStats?.inc('itemsRolled', 1);

    // Deduct cost + orb charge like a normal paid roll
    if (!isBonusRoll) {
      rollsLeft--;
      RFNS.runStats?.inc('rollsSpent', 1);

      const charge = getEffectiveOrbChargePerRoll();
      addOrbCharge(charge);

      applyRollSkillBonuses();
      scheduleSave('roll');
    }

    // Optional: still track collection even if it got scrapped
    if (item?.subtype) collectionSet.add(item.subtype);

    if(item.rarity === 'common' && isCommonCapped){
      fireAutoScrapIndicator();

    }else if(item.rarity === 'rare' && isRareCapped){
      fireAutoScrapIndicatorRare();
    }

    const capMsg =
      item.rarity === 'common'
        ? `Common cap (${COMMON_STASH_CAP}) reached`
        : `Rare cap (${RARE_STASH_CAP}) reached`;

    autoScrapNewItem(item, capMsg);

    refreshMeta();
    scheduleStashRefresh();
    refreshCurrentItem(); // currentItem unchanged / not set to scrapped item
    return;
  }

  // Normal add flow
  items.push(item);
  RFNS.runStats?.inc('itemsRolled', 1);
  if (item && item.rarity === 'legendary') RFNS.runStats?.inc('legendaries', 1);

  // mirror stash module if present
  if (stash.addItem) {
    stash.addItem(item);
  }

  currentItem = item;

  if (item && item.rarity === 'legendary') {
    const name = item.name || 'Legendary';
    const power = Number.isFinite(item.total) ? item.total : null;
    RFNS.toast?.({
      title: power != null ? `LEGENDARY • ${power}` : 'LEGENDARY',
      body: name,
      type: 'legendary',
      duration: 1600
    });
  }

  // Only deduct cost if it's NOT a bonus roll
  if (!isBonusRoll) {
    rollsLeft--;
    RFNS.runStats?.inc('rollsSpent', 1);
  }

  collectionSet.add(item.subtype);

  if (item.rarity === 'legendary') {
    totalLegendary++;
    streak++;
  } else {
    streak = 0;
  }

  if (!bestThisSession || item.total > bestThisSession.total) {
    bestThisSession = item;
    bestItemName = `${item.total} (${item.name})`;
  }

  // drip charge into orb bar (scaled by Forge/Econ skills)
  // Only grant charge if it's NOT a bonus roll
  if (!isBonusRoll) {
    const charge = getEffectiveOrbChargePerRoll();
    addOrbCharge(charge);
  }

  // Check for skill bonuses after roll is complete
  if (!isBonusRoll) {
    applyRollSkillBonuses();
    scheduleSave('roll');
  }

  refreshCurrentItem();
  refreshMeta();
  scheduleStashRefresh();
}


    function toggleAutoRoll(on, opts) {
        RFNS.tutorial?.signal('rolled');

        const silent = !!(opts && opts.silent);
        const reason = (opts && opts.reason) || '';
        if (typeof on === 'boolean') autoRolling = on;
        else autoRolling = !autoRolling;
        if (autoRolling) {
            if (autoRollInterval) global.clearInterval(autoRollInterval);
            const baseDelay = tuning.autoRollDelayMs && tuning.autoRollDelayMs > 0 ? tuning.autoRollDelayMs : defaultTuning.autoRollDelayMs;

            function getSpeedInfo() {
                const paragonMult = getRollSpeedMultiplierFromParagon();
                const metaMult = getMetaRollSpeedMultiplier();
                const combinedMult = Math.max(1, paragonMult * metaMult);
                const effectiveDelay = Math.max(10, Math.round(baseDelay / combinedMult));
                return {
                    paragonMult,
                    metaMult,
                    combinedMult,
                    effectiveDelay
                };
            }
            let info = getSpeedInfo();
            let effectiveDelay = info.effectiveDelay;
            // ✅ Toast only on player-triggered enable
            if (!silent) {
                const ms = effectiveDelay;
                const mult = info.combinedMult;
                const body = `${ms}ms / roll  (×${mult.toFixed(2)})`;
                RFNS.toast?.({
                    title: 'Auto-roll enabled',
                    body,
                    type: 'info',
                    duration: 1900
                });
            }
            autoRollInterval = global.setInterval(() => {
                if (!autoRolling) return;
                // ✅ Detect roll-speed changes (paragon/meta) and rebuild interval
                const next = getSpeedInfo();
                const nextDelay = next.effectiveDelay;
                if (nextDelay !== effectiveDelay) {
                    effectiveDelay = nextDelay;
                    global.clearInterval(autoRollInterval);
                    autoRollInterval = null;
                    // restart quietly (no enable toast spam)
                    toggleAutoRoll(true, {
                        silent: false,
                        reason: 'speed-change'
                    });
                    return;
                }
                if (rollsLeft <= 0) {
                    toggleAutoRoll(false, {
                        reason: 'no-rolls'
                    });
                    return;
                }
                performRoll();
            }, effectiveDelay);
        } else {
            if (autoRollInterval) {
                global.clearInterval(autoRollInterval);
                autoRollInterval = null;
            }
            // ✅ Only toast when not silent
            if (!silent) {
                const body = reason === 'no-rolls' ? 'Out of rolls.' : '';
                RFNS.toast?.({
                    title: 'Auto-roll stopped',
                    body,
                    type: 'info',
                    duration: 1400
                });
            }
        }
    }

    function applyTitleTakeSlotsToRunLoadout() {
        console.groupCollapsed('[applyTitleTakeSlotsToRunLoadout]');
        try {
            const ti = RFNS?.titleInventory;
            if (!ti || typeof ti.getTakeLoadout !== 'function') {
                console.warn('❌ titleInventory missing/getTakeLoadout missing');
                return false;
            }
            const take = ti.getTakeLoadout() || {};
            console.log('✅ Take slots:', take);
            // Validate loadout
            if (!loadout || typeof loadout !== 'object') {
                console.error('❌ loadout missing or invalid', loadout);
                return false;
            }
            // Clear loadout (optional, but consistent)
            loadout.weapon = null;
            loadout.armor = null;
            loadout.trinket1 = null;
            loadout.trinket2 = null;
            console.log('🧹 Cleared loadout');
            // Equip each taken relic into the correct run slot based on relic.slot
            const taken = [take[1], take[2], take[3], take[4]].filter(Boolean);
            taken.forEach((relic) => {
                const slot = relic.slot || relic.equipSlot || relic.type;
                if (!slot) console.warn('⚠️ relic missing slot/type', relic);
                if (slot === 'weapon') {
                    loadout.weapon = relic;
                    console.log('🗡 Equipped weapon', relic);
                } else if (slot === 'armor') {
                    loadout.armor = relic;
                    console.log('🛡 Equipped armor', relic);
                } else if (slot === 'trinket') {
                    if (!loadout.trinket1) {
                        loadout.trinket1 = relic;
                        console.log('✨ Equipped trinket1', relic);
                    } else if (!loadout.trinket2) {
                        loadout.trinket2 = relic;
                        console.log('✨ Equipped trinket2', relic);
                    } else {
                        console.warn('⚠️ Both trinket slots full, skipping', relic);
                    }
                } else {
                    console.warn('⚠️ Unknown relic.slot, skipping', slot, relic);
                }
            });
            // // Make sure items[] contains equipped relics (if your UI/stash expects it)
            // if (!Array.isArray(items)) items = [];
            // const byId = new Set(items.filter(Boolean).map(it => it.id));
            // [loadout.weapon, loadout.armor, loadout.trinket1, loadout.trinket2].forEach((it) => {
            //   if (it && it.id && !byId.has(it.id)) {
            //     items.push(it);
            //     byId.add(it.id);
            //     console.log('➕ Injected into items[]', it);
            //   }
            // });
            if (typeof syncLoadoutMeta === 'function') syncLoadoutMeta();
            if (typeof refreshLoadout === 'function') refreshLoadout();
            console.log('✅ applyTitleTakeSlotsToRunLoadout SUCCESS', {
                loadout
            });
            return true;
        } catch (err) {
            console.error('💥 applyTitleTakeSlotsToRunLoadout FATAL', err);
            return false;
        } finally {
            console.groupEnd();
        }
        console.log('[applyTitleTakeSlotsToRunLoadout] loadout AFTER', JSON.stringify(loadout));
        setTimeout(() => {
            console.log('[applyTitleTakeSlotsToRunLoadout] loadout 50ms later', JSON.stringify(loadout));
        }, 50);
    }

    function getPrestigeKeptItem(slotKeyOverride) {
        const slotKey = typeof slotKeyOverride === 'string' ? slotKeyOverride : prestigeKeepSlotKey;
        if (!slotKey) return null;
        const src = loadout[slotKey];
        if (!src) return null;
        // shallow clone so resets don’t mutate it later
        return {
            ...src,
            stats: {
                ...(src.stats || {})
            }
        };
    }

    function takeIndexForLoadoutSlot(slotKey) {
        if (slotKey === 'weapon') return 1;
        if (slotKey === 'armor') return 2;
        if (slotKey === 'trinket1') return 3;
        if (slotKey === 'trinket2') return 4;
        return null;
    }

    function handleBackToTitleClick() {
        saveGame(true);
        setActiveView('title');
        // Leave fullscreen mode
        d.body.classList.remove('rf-fullscreen-view');
        if (render && typeof render.title === 'function') {
            render.title({
                hasPrestiged: !!(metaState && metaState.hasPrestiged),
                metaTotal: getMetaTotal(),
                bestDepth: getRankDepthForSkilltree(),
                keptItem: metaState && metaState.keptRelic,
                hasSave: true
            });
        }
        // ✅ LOCK inventory selection because we are RESUMING an active run
        const hasPlayable = RFNS.save && typeof RFNS.save.hasPlayableSave === 'function' ? RFNS.save.hasPlayableSave() : RFNS.save && typeof RFNS.save.hasSave === 'function' ? RFNS.save.hasSave() : false;
        if (RFNS.titleInventory && typeof RFNS.titleInventory.setSelectionLocked === 'function') {
            RFNS.titleInventory.setSelectionLocked(!!hasPlayable, 'back-to-title');
        }
    }

    function maybeApplyTitleTakeSlotsToRunLoadout(reason) {
        console.groupCollapsed('[maybeApplyTitleTakeSlotsToRunLoadout]', reason);
        try {
            const ti = RFNS?.titleInventory;
            if (!ti || typeof ti.getTakeLoadout !== 'function') {
                console.log('skip: no titleInventory / getTakeLoadout');
                return false;
            }
            const take = ti.getTakeLoadout() || {};
            const takeIds = Object.values(take).filter(Boolean).map(r => r.id).filter(Boolean);
            if (takeIds.length === 0) {
                console.log('skip: no take relics');
                return false;
            }
            const anyEquipped = !!(loadout?.weapon || loadout?.armor || loadout?.trinket1 || loadout?.trinket2);
            const anyDuels = !!(duelStats && (duelStats.totalDuels || 0) > 0);
            if (anyEquipped || anyCurrent || anyDuels) {
                console.log('skip: run already active — assume resume', {
                    anyEquipped,
                    anyCurrent,
                    anyDuels
                });
                return false;
            }
            console.log('apply: fresh run, injecting kept relics', takeIds);
            return applyTitleTakeSlotsToRunLoadout();
        } finally {
            console.groupEnd();
        }
    }

    function toastRunStartSummary(isResume) {
        if (!RFNS.toast) return;
        // Best-effort: pull meta shop upgrades (your metashop helper uses this shape)
        const ms = RFNS.metashop;
        const st = ms && typeof ms.getState === 'function' ? ms.getState() : (ms && ms.state) || null;
        const up = (st && st.upgrades) ? st.upgrades : {};
        // Turn upgrades into a short readable list (only show active)
        const lines = [];
        // NOTE: adjust keys/labels if your upgrade ids differ
        if ((up.meta_rolls || 0) > 0) lines.push(`+${up.meta_rolls} starting rolls`);
        if ((up.roll_speed || 0) > 0) lines.push(`Roll speed: rank ${up.roll_speed}`);
        if ((up.echo_overclock || 0) > 0) lines.push(`Echo Overclock: rank ${up.echo_overclock}`);
        if ((up.scrap_mult || 0) > 0) lines.push(`Scrap bonus: rank ${up.scrap_mult}`);
        const body = lines.length ? lines.join('\n') : 'No meta bonuses applied yet.';
        RFNS.toast({
            title: isResume ? 'Resumed run' : 'New run started',
            body,
            type: isResume ? 'info' : 'good',
            duration: 5000
        });
    }
    function resolveLiveItemById(id) {
  if (!id) return null;

  // 1) Try stash module if you have one
  try {
    const st = RFNS.stash || stash; // whichever exists in this file
    if (st && typeof st.getItemById === 'function') {
      const it = st.getItemById(id);
      if (it) return it;
    }
  } catch (_) {}

  // 2) Try common global arrays
  try {
    if (Array.isArray(items)) {
      const it = items.find(x => x && x.id === id);
      if (it) return it;
    }
  } catch (_) {}

  try {
    if (globalThis.RF && Array.isArray(globalThis.RF.items)) {
      const it = globalThis.RF.items.find(x => x && x.id === id);
      if (it) return it;
    }
  } catch (_) {}

  // 3) Try currentItem (if your game uses it)
  try {
    if (typeof currentItem === 'object' && currentItem && currentItem.id === id) return currentItem;
  } catch (_) {}

  return null;
}

function resolveKeptFromLoadoutSlot(slotKey) {
  // loadout[slotKey] might be:
  // - a live object
  // - a stale clone from run start
  // - null
  const raw = loadout && slotKey ? loadout[slotKey] : null;
  if (!raw || !raw.id) return null;

  const live = resolveLiveItemById(raw.id);
  return live || raw; // fallback, but we prefer live
}

    // ------------------------------------
    // WIRE BUTTONS
    // ------------------------------------
    function wireButtons() {
        // ---------- BACK TO TITLE (save + return) ----------
        // Wire both possible buttons
        ['btn-back-to-title', 'btn-to-title'].forEach((id) => {
            const btn = d.getElementById(id);
            if (btn) {
                btn.addEventListener('click', handleBackToTitleClick);
            }
        });
        // ---------- ASCENSION SHOP (from title) ----------
        const btnMetaShop = el.btnTitleMetashop || d.getElementById('btn-title-meta-shop');
        if (btnMetaShop) {
            btnMetaShop.addEventListener('click', () => {
                // Save current state before leaving title
                saveGame(true);
                // Enter fullscreen metashop mode
                d.body.classList.add('rf-fullscreen-view');
                // Show metashop view
                setActiveView('metashop');
                // Refresh metashop UI in case shards/ranks changed
                if (RFNS.metashop && typeof RFNS.metashop.refreshUI === 'function') {
                    RFNS.metashop.refreshUI();
                }
            });
        }
        // ---------- SETTINGS POPUP ----------
        if (el.btnSettings && el.settingsPopover) {
            const pop = el.settingsPopover;
            const setOpen = open => {
                pop.classList.toggle('is-open', !!open);
            };
            el.btnSettings.addEventListener('click', e => {
                e.stopPropagation();
                const isOpen = pop.classList.contains('is-open');
                setOpen(!isOpen);
            });
            // Click outside to close
            d.addEventListener('click', e => {
                if (!pop.classList.contains('is-open')) return;
                if (pop.contains(e.target) || e.target === el.btnSettings) return;
                setOpen(false);
            });
            // Escape to close
            d.addEventListener('keydown', e => {
                if (e.key === 'Escape') {
                    setOpen(false);
                }
            });
        }
        // ---------- TITLE SCREEN ----------
        const btnContinue = el.btnTitleContinue || d.getElementById('btn-title-continue');
        const btnClear = el.btnTitleClearSave || d.getElementById('btn-title-clear-save');
function postAscensionUISync(opts) {
  const o = opts || {};
  const log = (...a) => console.log('[Ascension][UI]', ...a);

  // ---- Skilltree UI ----
  try {
    // If your skilltree module has a UI refresh method, call it.
    // Common patterns: refreshUI(), render(), updateUI(), onViewChange()
    if (skilltree) {
      if (typeof skilltree.refreshUI === 'function') skilltree.refreshUI();
      else if (typeof skilltree.render === 'function') skilltree.render();
      else if (typeof skilltree.updateUI === 'function') skilltree.updateUI();
      else if (typeof skilltree.onViewChange === 'function') skilltree.onViewChange('skilltree');
    }

    // If you have a global refresher that re-paints skill tree / perks etc
    if (typeof refreshSkilltree === 'function') refreshSkilltree();

  } catch (e) {
    console.warn('[Ascension][UI] skilltree refresh failed', e);
  }

  // ---- Auto duel / auto roll button UI ----
  // The key is: your toggles changed state, but the buttons might not re-render.
  try {
    if (typeof refreshCombat === 'function') refreshCombat();
  } catch (_) {}

  try {
    if (typeof refreshLoadout === 'function') refreshLoadout();
  } catch (_) {}

  try {
    // If you have explicit button renderers, call them here:
    if (typeof refreshAutoButtons === 'function') refreshAutoButtons();
  } catch (_) {}

  // ---- Topbar / timers ----
  try {
    if (typeof refreshMeta === 'function') refreshMeta();
    if (typeof refreshOrbs === 'function') refreshOrbs();
  } catch (_) {}

  if (!o.silent) log('postAscensionUISync complete');
}

        function hardResetRunForNewGame() {
            if (skilltree && typeof skilltree.hardReset === 'function') {
                skilltree.hardReset();
            }
            autoRolling = false;
            autoDueling = false;
            currentItem = null;
            items = [];
            collectionSet.clear();
            rollsLeft = getInitialRollsWithMeta();
            bestThisSession = null;
            bestItemName = '—';
            totalLegendary = 0;
            streak = 0;
            duelCount = 0;
            lastCombatLog = [];
            lastCombatResult = null;
            duelStats = {
                totalDuels: 0,
                wins: 0,
                losses: 0,
                draws: 0,
                standoffs: 0,
                bestDepthWin: 0,
                totalEchoFromDuels: 0
            };
            currentSort = 'newest';
            currentFilter = 'all';
            currentFilterType = 'all';
            currentFilterMaterial = 'all';
            currentFilterInfluence = 'all';
            if (stash.reset) stash.reset();
            if (echo.reset) echo.reset();
            if (orbsModule && typeof orbsModule.reset === 'function') {
                orbsModule.reset();
            }
            endlessStockUnlocked = false;
            syncLoadoutMeta();
            refreshLoadout();
            refreshMeta();
            refreshCombat();
            refreshOrbs();
            scheduleStashRefresh(true);
        }
        if (el.btnTitleStart) {
            el.btnTitleStart.addEventListener('click', () => {
                // Full fresh run: nuke save & reset runtime
                hardResetRunForNewGame();
                // Clear new-format save (and legacy key as a safety)
                if (RFNS.save && typeof RFNS.save.clearSave === 'function') {
                    RFNS.save.clearSave({
                        hard: true
                    });
                } else {
                    clearSave(); // legacy fallback
                }
                // Immediately record the fresh run in the new system
                if (RFNS.save && typeof RFNS.save.saveNow === 'function') {
                    RFNS.save.saveNow('new-run');
                }
                if (RFNS.topbar && typeof RFNS.topbar.startRunTimer === 'function') {
                    RFNS.topbar.startRunTimer();
                }
                setActiveView('roller');
                RFNS.tutorial?.maybeStartOnNewRun();
                RFNS.tutorial?.signal('loaded');
            });
        }
        if (btnContinue) {
            btnContinue.onclick = () => {
                // console.group('[Continue]');
                // ✅ Resume = loadout already equipped (only)
                const isResume = !!(loadout?.weapon || loadout?.armor || loadout?.trinket1 || loadout?.trinket2);
                // console.log('isResume', isResume);
                // console.log('TI take BEFORE', RFNS.titleInventory?.getTakeLoadout?.());
                if (!isResume) {
                    hardResetRunForNewGame();
                    // Apply after view init to avoid clobber
                    setActiveView('roller');
                    setTimeout(() => {
                        // console.log('[Continue] applying take slots post-view');
                        applyTitleTakeSlotsToRunLoadout();
                        syncLoadoutMeta?.();
                        refreshLoadout?.();
                    }, 0);
                } else {
                    setActiveView('roller');
                    refreshMeta();
                    refreshCombat();
                }
                RFNS.titleInventory?.setSelectionLocked(true, 'continue->enter-run');
                console.groupEnd();
            };
        }
        if (btnClear) {
            btnClear.addEventListener('click', () => {
                const ok = window.confirm('Clear ALL save data?\n\nThis deletes your run + inventory + progress on this device.\nThis cannot be undone.');
                if (!ok) return;
                // Remove new-format save
                if (RFNS.save && typeof RFNS.save.clearSave === 'function') {
                    RFNS.save.clearSave({
                        hard: true
                    });
                }
                // Also clear the legacy key
                clearSave();
                // Optional: tell title-inventory runtime to reset immediately (if you already added this listener)
                try {
                    window.dispatchEvent(new Event('rf:clearSave'));
                } catch (_) {}
                // Re-render title with "no save" state
                if (RFNS.render && typeof RFNS.render.title === 'function') {
                    RFNS.render.title({
                        hasPrestiged: !!(metaState && metaState.hasPrestiged),
                        metaTotal: getMetaTotal(),
                        bestDepth: getRankDepthForSkilltree(),
                        keptItem: metaState && metaState.keptRelic,
                        hasSave: false
                    });
                }
            });
        }
        // ---------- PRESTIGE VIEW ----------
        if (el.btnPresClose) {
            el.btnPresClose.addEventListener('click', () => {
                setActiveView('roller');
            });
        }
        if (el.btnPresLater) {
            el.btnPresLater.addEventListener('click', () => {
                setActiveView('roller');
            });
        }
        // Keep-select dropdown
        if (el.presKeepSelect) {
            el.presKeepSelect.addEventListener('change', (evt) => {
                prestigeKeepSlotKey = evt.target.value || null;
                // When primary changes, re-run panel update so second select
                // can drop the newly-chosen slot from its options.
                updatePrestigePanel();
            });
        }
        if (el.presKeepSelect2) {
            el.presKeepSelect2.addEventListener('change', (evt) => {
                const val = evt.target.value;
                prestigeKeepSlotKey2 = val || null;
                updatePrestigeConfirmState();
            });
        }
        // Confirm Ascension: grant meta, keep one relic, hard-reset run
        if (el.btnPresConfirm) {
            el.btnPresConfirm.addEventListener('click', () => {
                const depth = getRankDepthForSkilltree();
                const metaGain = getPrestigeMetaForDepth(depth);
                if (!prestigeKeepSlotKey) {
                    console.warn('[Ascension] No relic selected to keep.');
                    return;
                }
                if (metaGain <= 0) {
                    console.warn('[Ascension] No meta to gain at this depth.');
                    return;
                }
                const keptItem1 = resolveKeptFromLoadoutSlot(prestigeKeepSlotKey);
                if (!keptItem1) {
                    console.warn('[Ascension] Primary selected slot is empty, aborting.');
                    return;
                }
                // Second relic is optional + gated by depth 75+
                let keptItem2 = null;
                if (depth >= 75 && prestigeKeepSlotKey2 && prestigeKeepSlotKey2 !== prestigeKeepSlotKey) {
                  keptItem2 = resolveKeptFromLoadoutSlot(prestigeKeepSlotKey2);
                }
                // 1) Award meta currency + mark meta state
                addMetaCurrency(metaGain);
                // ✅ Ascension summary toast
                const keptCount = 1 + (keptItem2 ? 1 : 0);
                RFNS.toast?.({
                    title: 'Ascension Complete',
                    body: `+${metaGain} shards\nKept ${keptCount} relic${keptCount === 1 ? '' : 's'}`,
                    type: metaGain >= 100 ? 'legendary' : 'rare',
                    duration: 4200
                });
                metaState.hasPrestiged = true;
                metaState.bestDepth = Math.max(metaState.bestDepth || 0, depth);
                // ✅ Temporarily unlock Title Inventory so we can record take slots
                // (optional) keep legacy fields ONLY for UI compatibility during transition
                metaState.keptRelic = keptItem1;
                metaState.keptRelic2 = keptItem2 || null;
                // 2) Hard-reset run state
                if (skilltree && typeof skilltree.hardReset === 'function') {
                    skilltree.hardReset();
                }
                // Clear items & stash
                items = [];
                currentItem = null;
                collectionSet.clear();
                if (stash.reset) {
                    stash.reset();
                }
                // Reset rolls
                rollsLeft = getInitialRollsWithMeta();
                // // Reset loadout, then re-equip kept relic
                //   Object.keys(loadout).forEach(k => {
                //     loadout[k] = null;
                //   });
                //   // Re-equip kept relics
                //   loadout[prestigeKeepSlotKey] = keptItem1;
                //   if (keptItem2 && prestigeKeepSlotKey2 && prestigeKeepSlotKey2 !== prestigeKeepSlotKey) {
                //     loadout[prestigeKeepSlotKey2] = keptItem2;
                //   }
                Object.keys(loadout).forEach(k => {
                    loadout[k] = null;
                });
                // Reset duel/combat state
                duelCount = 0;
                lastCombatLog = [];
                lastCombatResult = null;
                totalLegendary = 0;
                streak = 0;
                bestThisSession = null;
                bestItemName = '—';
                duelStats = {
                    totalDuels: 0,
                    wins: 0,
                    losses: 0,
                    draws: 0,
                    standoffs: 0,
                    bestDepthWin: 0,
                    totalEchoFromDuels: 0
                };
                toggleAutoDuel(false, {
                    silent: true
                });
                toggleAutoRoll(false, {
                    silent: true
                });
                // Reset filters / sort
                currentSort = 'total';
                currentFilter = 'all';
                currentFilterType = 'all';
                currentFilterMaterial = 'all';
                currentFilterInfluence = 'all';
                if (stash.setSort) stash.setSort('total');
                if (stash.setFilter) stash.setFilter('all');
                // Reset Echo progression (depth/level/xp)
                if (echo.reset) {
                    echo.reset();
                }
                // Reset Orbs if engine supports it
                if (orbsModule && typeof orbsModule.reset === 'function') {
                    orbsModule.reset();
                }
                // Turn off Endless Stock on fresh cycle
                endlessStockUnlocked = false;
                // Reset Ascension unlock state for next run
                prestigeUnlocked = false;
                prestigeFirstShown = false;
                if (topbar && typeof topbar.setEchoClickable === 'function') {
                    topbar.setEchoClickable(false);
                }
                // Recompute & refresh all UI
                syncLoadoutMeta();
                refreshLoadout();
                refreshMeta();
                refreshCombat();
                refreshOrbs();
                scheduleStashRefresh(true);
                scheduleSave('meta');
                if (topbar && typeof topbar.startRunTimer === 'function') {
                    topbar.startRunTimer();
                }
                // 3) Update title screen with post-prestige state
                if (RFNS.render && typeof RFNS.render.title === 'function') {
                    RFNS.render.title({
                        hasPrestiged: true,
                        metaTotal: getMetaTotal(),
                        bestDepth: depth,
                        keptItem: metaState.keptRelic
                    });
                }
                // ============================================================
                // ✅ ASCENSION: record kept relics + take slots (ONCE, from live items)
                // ============================================================
                const ti = RFNS.titleInventory;
                if (ti && typeof ti.upsertKeptRelic === 'function') {
                  // clone at the moment of ascension so later resets can't mutate it
                  const k1 = (typeof structuredClone === 'function') ? structuredClone(keptItem1) : JSON.parse(JSON.stringify(keptItem1));
                  ti.upsertKeptRelic(k1, 'ascension:kept1');

                  if (keptItem2) {
                    const k2 = (typeof structuredClone === 'function') ? structuredClone(keptItem2) : JSON.parse(JSON.stringify(keptItem2));
                    ti.upsertKeptRelic(k2, 'ascension:kept2');
                  }
                }

                if (ti && typeof ti.setTakeSlot === 'function') {
                  const idx1 = takeIndexForLoadoutSlot(prestigeKeepSlotKey);
                  if (idx1) ti.setTakeSlot(idx1, keptItem1.id);

                  if (keptItem2) {
                    const idx2 = takeIndexForLoadoutSlot(prestigeKeepSlotKey2);
                    if (idx2 && idx2 !== idx1) ti.setTakeSlot(idx2, keptItem2.id);
                  }
                }

                // ✅ After ascension there is NO active run, so leave it unlocked on title
                RFNS.titleInventory?.setSelectionLocked(false, 'ascend->back-to-title');
                // 4) Go back to title
                // Force UI to match reset state (some views may not be mounted yet)
                postAscensionUISync({ silent: true });
                requestAnimationFrame(() => postAscensionUISync({ silent: true }));

                setActiveView('title');

            });
        }
        // Helper to visually mark auto state
        function markAutoState(btn, isActive) {
            if (!btn) return;
            btn.classList.toggle('is-auto', isActive);
            btn.setAttribute('data-auto', isActive ? '1' : '0');
            btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        }
        // Track local auto state for these buttons
        let isAutoRolling = false;
        let isAutoDueling = false;
        // Generate button: click = toggle auto-roll
        if (el.btnGenerate) {
            el.btnGenerate.addEventListener('click', () => {
                // Flip local state
                isAutoRolling = !isAutoRolling;
                // Toggle the actual auto-roll loop (existing function)
                toggleAutoRoll();
                // Update visuals
                markAutoState(el.btnGenerate, isAutoRolling);
            });
            // Optional: ensure initial state attributes are set
            markAutoState(el.btnGenerate, isAutoRolling);
        }
        // Fight button: click = toggle auto-duel
        el.btnFight.addEventListener('click', () => {
            isAutoDueling = !isAutoDueling;
            // ✅ Force the loop to match the UI state (no implicit toggling)
            toggleAutoDuel(isAutoDueling);
            markAutoState(el.btnFight, isAutoDueling);
        });
        // ---------- SHOP (Forge / Orbcraft) ----------
        if (el.orbShopBtn) {
            // Orbs screen -> Shop
            el.orbShopBtn.addEventListener('click', () => setActiveView('shop'));
        }
        el.orbHellForgeBtn = d.getElementById('orb-hellforge-btn');
        el.orbForgeBtn = d.getElementById('orb-forge-btn');

        function setOrbForgeMode(mode) {
            const pForge = d.getElementById('orb-panel-forge');
            const pHell = d.getElementById('orb-panel-hellforge');
            const btnForge = d.getElementById('orb-forge-btn');
            const btnHell = d.getElementById('orb-hellforge-btn');
            // chips: keep both classes correct
            if (btnForge) {
                btnForge.classList.toggle('chip-strong', mode === 'forge');
                btnForge.classList.toggle('chip', mode !== 'forge');
            }
            if (btnHell) {
                btnHell.classList.toggle('chip-strong', mode === 'hell');
                btnHell.classList.toggle('chip', mode !== 'hell');
            }
            // HARD HIDE (no CSS ambiguity)
            if (pForge) pForge.style.display = (mode === 'forge') ? '' : 'none';
            if (pHell) pHell.style.display = (mode === 'hell') ? '' : 'none';
            // optional: keep your hidden class in sync for readability
            if (pForge) pForge.classList.toggle('hidden', mode !== 'forge');
            if (pHell) pHell.classList.toggle('hidden', mode !== 'hell');
            if (mode === 'hell' && window.RF?.hellforge) {
                RF.hellforge.mount('orb-panel-hellforge');
                RF.hellforge.refresh();
            }
        }
        el.orbForgeBtn?.addEventListener('click', () => setOrbForgeMode('forge'));
        el.orbHellForgeBtn?.addEventListener('click', () => setOrbForgeMode('hell'));
        // KEEP THIS AS-IS:
        el.orbShopBtn?.addEventListener('click', () => setActiveView('shop'));
        if (el.tabOrb2) {
            // Shop header "Forge" tab -> back to Orbs
            el.tabOrb2.addEventListener('click', () => setActiveView('orbs'));
        }
        if (el.viewShop) {
            // Bind Buy buttons inside the Shop view
            const buyButtons = el.viewShop.querySelectorAll('.shop-item-buy');
            buyButtons.forEach(btn => {
                const slot = Number(btn.getAttribute('data-slot') || '0');
                btn.addEventListener('click', () => {
                    handleShopBuy(slot);
                });
            });
        }
        const bindUseOrbBtn = btn => {
            if (!btn) return;
            btn.addEventListener('click', () => {
                useOrbOnEquipped();
            });
        };
        bindUseOrbBtn(el.btnUseOrbCurrentDup);
        // Orb target dropdown (equipped gear)
        if (el.orbTargetSelect) {
            el.orbTargetSelect.addEventListener('change', () => {
                const val = el.orbTargetSelect.value;
                if (val && loadout[val]) {
                    orbTargetSlotKey = val;
                } else {
                    orbTargetSlotKey = null;
                }
                // NEW: keep forge card in sync
                if (orbsModule.updateForgeTargetCard) {
                    orbsModule.updateForgeTargetCard(orbTargetSlotKey ? loadout[orbTargetSlotKey] : null);
                }
                // Existing behavior
                updateOrbTargetHint();
            });
        }
        // Click the forge card to open the target picker
        const forgeCardEl = d.getElementById('orb-item-panel');
        if (forgeCardEl && el.orbTargetSelect) {
            forgeCardEl.addEventListener('click', () => {
                const select = el.orbTargetSelect;
                select.focus();
                try {
                    if (typeof select.showPicker === 'function') {
                        select.showPicker();
                    } else {
                        select.click();
                    }
                } catch (e) {
                    // If showPicker complains, fall back to click
                    select.click();
                }
            });
        }
        if (el.btnScrapCurrent) {
            el.btnScrapCurrent.addEventListener('click', () => {
                if (!currentItem) return;
                scrapItemById(currentItem.id);
            });
        }
        if (el.btnCopyJson) {
            el.btnCopyJson.addEventListener('click', () => {
                if (!currentItem) return;
                const payload = JSON.stringify(currentItem, null, 2);
                if (global.navigator.clipboard && global.navigator.clipboard.writeText) {
                    global.navigator.clipboard.writeText(payload).catch(() => {});
                }
            });
        }
        if (el.btnNewSession) {
            el.btnNewSession.addEventListener('click', () => {
                if (skilltree && typeof skilltree.hardReset === 'function') {
                    skilltree.hardReset();
                }
                autoRolling = false;
                autoDueling = false;
                currentItem = null;
                items = [];
                rollsLeft = getInitialRollsWithMeta();
                bestThisSession = null;
                bestItemName = '—';
                totalLegendary = 0;
                streak = 0;
                collectionSet.clear();
                duelCount = 0;
                lastCombatLog = [];
                lastCombatResult = null;
                currentSort = 'newest';
                currentFilter = 'all';
                currentFilterType = 'all';
                currentFilterMaterial = 'all';
                currentFilterInfluence = 'all';
                duelStats = {
                    totalDuels: 0,
                    wins: 0,
                    losses: 0,
                    draws: 0,
                    standoffs: 0,
                    bestDepthWin: 0,
                    totalEchoFromDuels: 0
                };
                toggleAutoDuel(false); // safety
                if (stash.reset) {
                    stash.reset();
                }
                if (stash.setSort) stash.setSort('newest');
                if (stash.setFilter) stash.setFilter('all');
                if (echo.reset) {
                    echo.reset();
                }
                endlessStockUnlocked = false;
                // Reset Ascension unlock state for this fresh run
                prestigeUnlocked = false;
                prestigeFirstShown = false;
                if (topbar && typeof topbar.setEchoClickable === 'function') {
                    topbar.setEchoClickable(false);
                }
                refreshCurrentItem();
                refreshMeta();
                scheduleStashRefresh();
                refreshLoadout();
                refreshCombat();
                refreshOrbs();
            });
        }
        if (el.btnEquipCurrent) {
            el.btnEquipCurrent.addEventListener('click', () => {
                equipCurrentItemAuto();
            });
        }
        // ---------- STASH SORT ----------
        if (el.sortNewest) el.sortNewest.addEventListener('click', () => {
            currentSort = 'newest';
            if (stash.setSort) stash.setSort('newest');
            scheduleStashRefresh();
        });
        if (el.sortRarity) el.sortRarity.addEventListener('click', () => {
            currentSort = 'rarity';
            if (stash.setSort) stash.setSort('rarity');
            scheduleStashRefresh();
        });
        if (el.sortTotal) el.sortTotal.addEventListener('click', () => {
            currentSort = 'total';
            if (stash.setSort) stash.setSort('total');
            scheduleStashRefresh();
        });
        if (el.sortStr) el.sortStr.addEventListener('click', () => {
            currentSort = 'str';
            if (stash.setSort) stash.setSort('str');
            scheduleStashRefresh();
        });
        // NEW: INT / DEX / AGI sort chips
        if (el.sortInt) el.sortInt.addEventListener('click', () => {
            currentSort = 'int';
            if (stash.setSort) stash.setSort('int');
            scheduleStashRefresh();
        });
        if (el.sortDex) el.sortDex.addEventListener('click', () => {
            currentSort = 'dex';
            if (stash.setSort) stash.setSort('dex');
            scheduleStashRefresh();
        });
        if (el.sortAgi) el.sortAgi.addEventListener('click', () => {
            currentSort = 'agi';
            if (stash.setSort) stash.setSort('agi');
            scheduleStashRefresh();
        });
        // ---------- STASH FILTER: RARITY (Show group) ----------
        if (el.filterAll) el.filterAll.addEventListener('click', () => {
            currentFilter = 'all';
            if (stash.setFilter) stash.setFilter('all');
            scheduleStashRefresh();
        });
        if (el.filterCommon) el.filterCommon.addEventListener('click', () => {
            currentFilter = 'common';
            if (stash.setFilter) stash.setFilter('common');
            scheduleStashRefresh();
        });
        if (el.filterRare) el.filterRare.addEventListener('click', () => {
            currentFilter = 'rare';
            if (stash.setFilter) stash.setFilter('rare');
            scheduleStashRefresh();
        });
        if (el.filterLegendary) el.filterLegendary.addEventListener('click', () => {
            currentFilter = 'legendary';
            if (stash.setFilter) stash.setFilter('legendary');
            scheduleStashRefresh();
        });
        // ---------- STASH FILTER: TYPE (Weapons / Armor / Trinkets) ----------
        const setTypeFilter = key => {
            // Toggle off if clicking the same active filter
            if (currentFilterType === key) {
                currentFilterType = 'all';
            } else {
                currentFilterType = key;
            }
            const activeKey = currentFilterType;
            if (el.filterTypeWeapons) {
                el.filterTypeWeapons.classList.toggle('chip-strong', activeKey === 'weapon');
            }
            if (el.filterTypeArmor) {
                el.filterTypeArmor.classList.toggle('chip-strong', activeKey === 'armor');
            }
            if (el.filterTypeTrinkets) {
                el.filterTypeTrinkets.classList.toggle('chip-strong', activeKey === 'trinket');
            }
            scheduleStashRefresh();
        };
        if (el.filterTypeWeapons) {
            el.filterTypeWeapons.addEventListener('click', () => setTypeFilter('weapon'));
        }
        if (el.filterTypeArmor) {
            el.filterTypeArmor.addEventListener('click', () => setTypeFilter('armor'));
        }
        if (el.filterTypeTrinkets) {
            el.filterTypeTrinkets.addEventListener('click', () => setTypeFilter('trinket'));
        }
        // ---------- STASH FILTER: MATERIAL ----------
        const setMaterialFilter = key => {
            if (currentFilterMaterial === key) {
                currentFilterMaterial = 'all';
            } else {
                currentFilterMaterial = key;
            }
            const activeKey = currentFilterMaterial;
            const mark = (btn, k) => {
                if (!btn) return;
                btn.classList.toggle('chip-strong', activeKey === k);
            };
            mark(el.filterMatStone, 'stone');
            mark(el.filterMatIron, 'iron');
            mark(el.filterMatGale, 'gale');
            mark(el.filterMatAsh, 'ash');
            mark(el.filterMatSun, 'sun');
            mark(el.filterMatNight, 'night');
            mark(el.filterMatFrost, 'frost');
            mark(el.filterMatStorm, 'storm');
            scheduleStashRefresh();
        };
        if (el.filterMatStone) {
            el.filterMatStone.addEventListener('click', () => setMaterialFilter('stone'));
        }
        if (el.filterMatIron) {
            el.filterMatIron.addEventListener('click', () => setMaterialFilter('iron'));
        }
        if (el.filterMatGale) {
            el.filterMatGale.addEventListener('click', () => setMaterialFilter('gale'));
        }
        if (el.filterMatAsh) {
            el.filterMatAsh.addEventListener('click', () => setMaterialFilter('ash'));
        }
        if (el.filterMatSun) {
            el.filterMatSun.addEventListener('click', () => setMaterialFilter('sun'));
        }
        if (el.filterMatNight) {
            el.filterMatNight.addEventListener('click', () => setMaterialFilter('night'));
        }
        if (el.filterMatFrost) {
            el.filterMatFrost.addEventListener('click', () => setMaterialFilter('frost'));
        }
        if (el.filterMatStorm) {
            el.filterMatStorm.addEventListener('click', () => setMaterialFilter('storm'));
        }
        // ---------- STASH FILTER: INFLUENCE ----------
        const setInfluenceFilter = key => {
            if (currentFilterInfluence === key) {
                currentFilterInfluence = 'all';
            } else {
                currentFilterInfluence = key;
            }
            const activeKey = currentFilterInfluence;
            const markInf = (btn, k) => {
                if (!btn) return;
                btn.classList.toggle('chip-strong', activeKey === k);
            };
            markInf(el.filterInfMight, 'might');
            markInf(el.filterInfPower, 'power');
            markInf(el.filterInfPrecision, 'precision');
            markInf(el.filterInfSpeed, 'speed');
            markInf(el.filterInfInsight, 'insight');
            markInf(el.filterInfGrace, 'grace');
            scheduleStashRefresh();
        };
        if (el.filterInfMight) {
            el.filterInfMight.addEventListener('click', () => setInfluenceFilter('might'));
        }
        if (el.filterInfPower) {
            el.filterInfPower.addEventListener('click', () => setInfluenceFilter('power'));
        }
        if (el.filterInfPrecision) {
            el.filterInfPrecision.addEventListener('click', () => setInfluenceFilter('precision'));
        }
        if (el.filterInfSpeed) {
            el.filterInfSpeed.addEventListener('click', () => setInfluenceFilter('speed'));
        }
        if (el.filterInfInsight) {
            el.filterInfInsight.addEventListener('click', () => setInfluenceFilter('insight'));
        }
        if (el.filterInfGrace) {
            el.filterInfGrace.addEventListener('click', () => setInfluenceFilter('grace'));
        }
        // ---------- BULK SCRAP ----------
        if (el.btnScrapCommon) el.btnScrapCommon.addEventListener('click', () => {
            bulkScrapByRarity('common');
        });
        if (el.btnScrapRare) el.btnScrapRare.addEventListener('click', () => {
            bulkScrapByRarity('rare');
        });
        if (el.btnScrapLegendary) el.btnScrapLegendary.addEventListener('click', () => {
            bulkScrapByRarity('legendary');
        });
        // Echo tabs (Duel vs Orb) – inner tabs inside Combat view
        if (el.tabEchoDuel && el.tabEchoOrb && el.panelEchoDuel && el.panelEchoOrb) {
            const activateTab = which => {
                const duelActive = which === 'duel';
                el.tabEchoDuel.classList.add('chip');
                el.tabEchoOrb.classList.add('chip');
                el.tabEchoDuel.classList.toggle('chip-strong', duelActive);
                el.tabEchoOrb.classList.toggle('chip-strong', !duelActive);
                el.panelEchoDuel.style.display = duelActive ? 'block' : 'none';
                el.panelEchoOrb.style.display = duelActive ? 'none' : 'block';
            };
            // initial state: Duel tab
            activateTab('duel');
            el.tabEchoDuel.addEventListener('click', () => activateTab('duel'));
            el.tabEchoOrb.addEventListener('click', () => activateTab('orb'));
        }
        // Bottom nav tabs (top-level views)
        if (el.tabRoller) {
            el.tabRoller.addEventListener('click', () => setActiveView('roller'));
        }
        if (el.tabStash) {
            el.tabStash.addEventListener('click', () => setActiveView('stash'));
        }
        if (el.tabLoadout) {
            el.tabLoadout.addEventListener('click', () => setActiveView('loadout'));
        }
        if (el.tabCombat) {
            el.tabCombat.addEventListener('click', () => setActiveView('combat'));
        }
        // if (el.tabOrbs) {
        //   el.tabOrbs.addEventListener('click', () => {
        //     setActiveView('orbs');
        //     // 🔥 Sync forge card when ORBS view is opened
        //     if (orbsModule.updateForgeTargetCard) {
        //       orbsModule.updateForgeTargetCard(getOrbTargetItem());
        //     }
        //   });
        // }
        if (el.tabOrbs) {
            el.tabOrbs.addEventListener('click', () => {
                setActiveView('orbs');
                // Wire up the select/backdrop (safe to call multiple times)
                if (orbsModule.initForgeSelectBackdrop) {
                    orbsModule.initForgeSelectBackdrop();
                }
                // Sync forge card when ORBS view is opened
                if (orbsModule.updateForgeTargetCard) {
                    orbsModule.updateForgeTargetCard(getOrbTargetItem());
                }
            });
        }
        // Skill tab: use combat view and scroll to Skill Tree card
        if (el.tabSkilltree) {
            el.tabSkilltree.addEventListener('click', () => {
                setActiveView('skills');
                const card = d.querySelector('.skilltree-card');
                if (card) {
                    card.scrollIntoView({
                        behavior: 'smooth',
                        block: 'start'
                    });
                }
            });
        }
        // Loadout slot clicks -> open overlay picker
        const bindSlotClick = (slotEl, slotKey) => {
            if (!slotEl) return;
            slotEl.style.cursor = 'pointer';
            slotEl.addEventListener('click', () => {
                setActiveView('loadout');
                openLoadoutOverlay(slotKey);
            });
        };
        bindSlotClick(el.loadoutWeaponSlot, 'weapon');
        bindSlotClick(el.loadoutArmorSlot, 'armor');
        bindSlotClick(el.loadoutTrinket1Slot, 'trinket1');
        bindSlotClick(el.loadoutTrinket2Slot, 'trinket2');
        // Overlay close button
        if (el.loadoutPickerClose) {
            el.loadoutPickerClose.addEventListener('click', () => {
                closeLoadoutOverlay();
            });
        }
        // // Finally hook the dev dials (if present in DOM)
        // if (RFNS.tuningUI && typeof RFNS.tuningUI.init === 'function') {
        //   RFNS.tuningUI.init();
        // }
    }
    // -------------------------------
    // gameCore save adapter
    // -------------------------------
    if (RFNS.save && typeof RFNS.save.register === "function") {
        RFNS.save.register("gameCore",
            // -------- SAVE FN --------
            () => {
                if (typeof buildSaveSnapshot !== "function") return undefined;
                const snap = buildSaveSnapshot();
                if (!snap) return undefined;
                // =============================
                // ECHO
                // =============================
                const rawEcho = (echo && typeof echo.toSave === "function" ? echo.toSave() : echo?.getState?.()) || null;
                snap.echoState = rawEcho ? {
                    echoXP: Number.isFinite(rawEcho.echoXP) ? rawEcho.echoXP : rawEcho.xp || 0,
                    echoLevel: Number.isFinite(rawEcho.echoLevel) ? rawEcho.echoLevel : rawEcho.depth || 0,
                    echoThreshold: Number.isFinite(rawEcho.echoThreshold) ? rawEcho.echoThreshold : rawEcho.threshold || 10,
                } : {
                    echoXP: 0,
                    echoLevel: 0,
                    echoThreshold: 10
                };
                // =============================
                // ORBS
                // =============================
                const rawOrb = (orbsModule && typeof orbsModule.toSave === "function" ? orbsModule.toSave() : orbsModule?.getOrbState?.()) || null;
                snap.orbState = {
                    orbs: (rawOrb && Number.isFinite(rawOrb.orbs) && rawOrb.orbs) || orbsModule?.getOrbs?.() || 0,
                    orbCharge: (rawOrb && Number.isFinite(rawOrb.orbCharge) && rawOrb.orbCharge) || (rawOrb && Number.isFinite(rawOrb.charge) && rawOrb.charge) || orbsModule?.getOrbCharge?.() || 0,
                };
                // =============================
                // SKILLTREE
                // =============================
                const rawTree = (RFNS.skilltree && typeof RFNS.skilltree.toSave === "function" ? RFNS.skilltree.toSave() : RFNS.skilltree?.getState?.()) || null;
                snap.skilltreeState = rawTree ? {
                    totalPointsEarned: rawTree.totalPointsEarned ?? 0,
                    spentPoints: rawTree.spentPoints ?? 0,
                    unspentPoints: rawTree.unspentPoints ?? 0,
                    nodes: rawTree.nodes ?? {},
                    activeEffects: rawTree.activeEffects ?? {},
                } : null;
                // =============================
                // LOADOUT
                // =============================
                snap.loadoutState = RFNS.loadout?.toSave ? RFNS.loadout.toSave() : null;
                // =============================
                // RUN TIMER  (THIS WAS MISSING)
                // =============================
                if (RFNS.topbar && typeof RFNS.topbar.getRunTimeSeconds === "function") {
                    snap.runTimeSeconds = RFNS.topbar.getRunTimeSeconds();
                } else if (typeof snap.runTimeSeconds === "undefined") {
                    snap.runTimeSeconds = 0;
                }
                // =============================
                // TITLE INVENTORY (kept relics + equip slots)
                // =============================
                if (RFNS.titleInventory && typeof RFNS.titleInventory.toSave === "function") {
                    snap.titleInventoryState = RFNS.titleInventory.toSave();
                }
                // =============================
                // ITEMS: persist icon identity + rune identity
                // =============================
                (function persistItemVisualIdentity() {
                    // snap items (from buildSaveSnapshot)
                    const snapItems = snap?.items || snap?.gameCore?.items || (snap?.data?.gameCore?.items); // extra tolerance
                    if (!Array.isArray(snapItems)) return;
                    // live items source-of-truth
                    const liveItems = (RFNS.game?.getInventoryItems?.() || global.items || stash?.items || []);
                    if (!Array.isArray(liveItems) || !liveItems.length) return;
                    const liveById = new Map(liveItems.map(it => [String(it?.id), it]));
                    for (const s of snapItems) {
                        const live = liveById.get(String(s?.id));
                        const seed = live?.iconSeed ?? live?._iconSeed ?? s?.iconSeed ?? s?._iconSeed;
                        if (seed != null) {
                            // ✅ prefer non-underscore for long-term stability
                            s.iconSeed = seed >>> 0;
                            // optional: keep underscore too (back-compat if any code expects it)
                            s._iconSeed = seed >>> 0;
                        }
                        // ✅ persist hellforge marks too (supports item.flags.* or flat item.*)
                        const lf = live?.flags || live || {};
                        s.flags = s.flags || {};
                        if (lf.hfLucky != null) s.flags.hfLucky = !!lf.hfLucky;
                        if (lf.hfScorched != null) s.flags.hfScorched = !!lf.hfScorched;
                        if (lf.hfFractured != null) s.flags.hfFractured = !!lf.hfFractured;
                        if (lf.hfResonant != null) s.flags.hfResonant = !!lf.hfResonant;
                        if (lf.hfPolarized != null) s.flags.hfPolarized = !!lf.hfPolarized;
                        // (optional) keep flat mirrors too if any code expects them
                        if (lf.hfLucky != null) s.hfLucky = !!lf.hfLucky;
                        if (lf.hfScorched != null) s.hfScorched = !!lf.hfScorched;
                        if (lf.hfFractured != null) s.hfFractured = !!lf.hfFractured;
                        if (lf.hfResonant != null) s.hfResonant = !!lf.hfResonant;
                        if (lf.hfPolarized != null) s.hfPolarized = !!lf.hfPolarized;
                        // ✅ keep rune set stable too
                        if (live?.hfRuneSetId != null) s.hfRuneSetId = live.hfRuneSetId;
                        if (Array.isArray(live?.hfRunes)) s.hfRunes = live.hfRunes.slice();
                    }
                })();
                return snap;
            },
            // -------- LOAD FN --------
            (data) => {
                if (!data) return;
                if (typeof applySaveSnapshot === "function") applySaveSnapshot(data);
                // =============================
                // ITEMS: re-hydrate icon/rune identity onto live items
                // =============================
                (function restoreItemVisualIdentity() {
                    const savedItems = data?.items || data?.gameCore?.items || data?.data?.gameCore?.items;
                    if (!Array.isArray(savedItems) || !Array.isArray(global.items)) return;
                    const savedById = new Map(savedItems.map(s => [String(s?.id), s]));
                    for (const it of global.items) {
                        const s = savedById.get(String(it?.id));
                        if (!s) continue;
                        const seed = s.iconSeed ?? s._iconSeed;
                        if (seed != null) {
                            it.iconSeed = seed >>> 0;
                            it._iconSeed = seed >>> 0;
                        }
                        if (s.hfRuneSetId != null) it.hfRuneSetId = s.hfRuneSetId;
                        if (Array.isArray(s.hfRunes)) it.hfRunes = s.hfRunes.slice();
                        // ✅ restore hellforge marks onto live items
                        const sf = s?.flags || s || {};
                        it.flags = it.flags || {};
                        if (sf.hfLucky != null) it.flags.hfLucky = !!sf.hfLucky;
                        if (sf.hfScorched != null) it.flags.hfScorched = !!sf.hfScorched;
                        if (sf.hfFractured != null) it.flags.hfFractured = !!sf.hfFractured;
                        if (sf.hfResonant != null) it.flags.hfResonant = !!sf.hfResonant;
                        if (sf.hfPolarized != null) it.flags.hfPolarized = !!sf.hfPolarized;
                        // flat mirrors (optional)
                        if (sf.hfLucky != null) it.hfLucky = !!sf.hfLucky;
                        if (sf.hfScorched != null) it.hfScorched = !!sf.hfScorched;
                        if (sf.hfFractured != null) it.hfFractured = !!sf.hfFractured;
                        if (sf.hfResonant != null) it.hfResonant = !!sf.hfResonant;
                        if (sf.hfPolarized != null) it.hfPolarized = !!sf.hfPolarized;
                    }
                })();
                // LOADOUT
                if (data.loadoutState && RFNS.loadout?.fromSave) {
                    const opts = {};
                    if (Array.isArray(global.items)) {
                        opts.items = global.items;
                        opts.getItemById = (id) => global.items.find((it) => it?.id === id);
                    }
                    const hydrated = RFNS.loadout.fromSave(data.loadoutState, opts);
                    RFNS.loadout.setLoadout?.(hydrated, opts);
                }
                // TITLE INVENTORY (restore)
                if (data.titleInventoryState && RFNS.titleInventory?.fromSave) {
                    RFNS.titleInventory.fromSave(data.titleInventoryState);
                }
                // ECHO
                if (data.echoState) {
                    const e = data.echoState;
                    const normalized = {
                        echoXP: e.echoXP ?? e.xp ?? 0,
                        echoLevel: e.echoLevel ?? e.depth ?? 0,
                        echoThreshold: e.echoThreshold ?? e.threshold ?? 10,
                    };
                    echo.fromSave?.(normalized) || echo.applyState?.(normalized) || echo.restore?.(normalized);
                }
                // ORBS
                if (data.orbState) {
                    const o = data.orbState;
                    const normalized = {
                        orbs: o.orbs ?? 0,
                        orbCharge: o.orbCharge ?? o.charge ?? 0,
                    };
                    orbsModule.fromSave?.(normalized) || orbsModule.applyState?.(normalized);
                }
                // SKILLTREE
                if (data.skilltreeState) {
                    const s = data.skilltreeState;
                    const normalized = {
                        totalPointsEarned: s.totalPointsEarned ?? 0,
                        spentPoints: s.spentPoints ?? 0,
                        unspentPoints: s.unspentPoints ?? 0,
                        nodes: s.nodes ?? {},
                        activeEffects: s.activeEffects ?? {},
                    };
                    RFNS.skilltree.fromSave?.(normalized) || RFNS.skilltree.restore?.(normalized) || RFNS.skilltree.applyState?.(normalized);
                }
                // RUN TIMER (restore)
                if (typeof data.runTimeSeconds === 'number' && RFNS.topbar?.restoreRunTimerFromElapsed) {
                    RFNS.topbar.restoreRunTimerFromElapsed(data.runTimeSeconds);
                } else if (RFNS.topbar?.stopRunTimer) {
                    RFNS.topbar.stopRunTimer();
                }
                if (RFNS.DEBUG_SAVE) console.log("[RF.gameCore] fromSave complete");
            }, {
                priority: 0
            });
    }
    // --- The main initRelicFoundry function (Ready to Paste) ---
    function initRelicFoundry() {
        // 0) Try to load saved state BEFORE rendering anything
        let restored = null;
        if (RFNS.save && typeof RFNS.save.loadNow === 'function') {
            restored = RFNS.save.loadNow({
                silent: true
            });
            if (RFNS.DEBUG_SAVE) {
                console.log('[RF.game] initRelicFoundry loadNow result:', restored);
            }
        }
        // 1) Wire buttons early (safe)
        wireButtons();
        // 2) Skill tree wiring must exist BEFORE we apply saved skilltree state
        if (RFNS.skilltree && RFNS.skilltree.init) {
            RFNS.skilltree.init({
                getRankDepth: getRankDepthForSkilltree,
                getRolls: () => rollsLeft,
                modifyRolls: delta => {
                    if (!delta) return;
                    rollsLeft += delta;
                    if (rollsLeft < 0) rollsLeft = 0;
                    refreshMeta();
                    notifySkilltreeRollsChanged();
                },
                onChange: skillState => {
                    RFNS.skillEffects = (skillState && skillState.activeEffects) || {};
                    recomputeSkillDerivedModifiers();
                }
            });
            if (RFNS.skilltree.syncRankDepth) {
                RFNS.skilltree.syncRankDepth();
            }
        }
        // ensure overlay is hidden initially
        closeLoadoutOverlay();
        // 3) BASE render (safe mode)
        refreshCurrentItem();
        refreshMeta();
        scheduleStashRefresh();
        refreshLoadout();
        refreshCombat();
        refreshOrbs();
        // 4) POST-INIT FINAL RESTORATION (CRITICAL STEP)
        // Items + stash + loadout rewire
        if (restored && restored.data) {
            deferredItemAndLoadoutRestore(restored.data);
        }
        // 5) Restore echo/orbs/skilltree from pendingModuleRestore
        // (Do this only if deferredItemAndLoadoutRestore no longer does it)
        if (typeof deferredRestoreModules === 'function') {
            deferredRestoreModules();
        }
        // 6) Determine if we can continue
        const canContinue = RFNS.save && typeof RFNS.save.hasPlayableSave === 'function' ? RFNS.save.hasPlayableSave() : RFNS.save && typeof RFNS.save.hasSave === 'function' ? RFNS.save.hasSave() : false;
        // 7) Title should know if a save exists
        if (RFNS.render && typeof RFNS.render.title === 'function') {
            RFNS.render.title({
                hasPrestiged: !!(metaState && metaState.hasPrestiged),
                metaTotal: getMetaTotal(),
                bestDepth: getRankDepthForSkilltree(),
                keptItem: metaState && metaState.keptRelic,
                hasSave: canContinue
            });
        }
        // 8) Land on title view
        setActiveView('title');

        // 1) Try to load existing save early
        RF.save.loadNow({
            silent: true
        });
        // 3) Start autosave
        RF.save.startAutoSave(15000);
    }
    global.document.addEventListener('DOMContentLoaded', initRelicFoundry);
})(window);