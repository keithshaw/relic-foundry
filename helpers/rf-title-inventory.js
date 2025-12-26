// helpers/rf-title-inventory.js
(function (global) {
  'use strict';

  const RFNS = (global.RF = global.RF || {});
  const d = global.document;

  const SAVE_KEY = 'titleInventory';

  // ============================================================
  // RULES (bare bones, deterministic)
  // ============================================================
  // Inventory unlock:
  // - requires: hasAscended + bestDepth >= 25
  // - capacity: 4 at 25, then 8/12/16 at 50/75/100
  //
  // Take slots:
  // - slot 1 unlocks at 25
  // - slot 2 unlocks at 50
  // - slot 3 unlocks at 75
  // - slot 4 unlocks at 100
  const RULES = {
    invPreviewSlots: 8,
    invCaps: [
      { at: 25, cap: 4 },
      { at: 50, cap: 8 },
      { at: 60, cap: 12 },
      { at: 70, cap: 16 },
      { at: 80, cap: 20 },
      { at: 90, cap: 24 },
      { at: 100, cap: 28 }


    ],
    takeSlots: [
      { slot: 1, unlockAt: 25 },
      { slot: 2, unlockAt: 50 },
      { slot: 3, unlockAt: 75 },
      { slot: 4, unlockAt: 100 }
    ]
  };

  // ============================================================
  // HELPERS
  // ============================================================
  function safeNum(n, fallback = 0) {
    return Number.isFinite(n) ? n : fallback;
  }

function cloneRelic(src) {
  if (!src || typeof src !== 'object') return null;

  // Preserve ANY nested icon metadata your renderer might rely on
  try {
    if (typeof global.structuredClone === 'function') {
      return global.structuredClone(src);
    }
  } catch (_) {}

  try {
    return JSON.parse(JSON.stringify(src));
  } catch (_) {
    // last-resort shallow fallback
    return { ...src, stats: { ...(src.stats || {}) } };
  }
}


  function log(...args) {
    console.log('[titleInventory]', ...args);
  }
function trace(where, extra) {
  try {
    console.log('[titleInventory][TRACE]', where, {
      armedSlot: S.armedSlot,
      selectionLocked: isSelectionLocked(),
      invEnabled: S.invEnabled,
      bestDepth: S.bestDepth,
      hasAscended: S.hasAscended,
      equipItemIds: { ...equipItemIds },
      ...extra
    });
  } catch (_) {}
}

  // ============================================================
  // CANONICAL STATE (what matters)
  // ============================================================
  let keptRelics = []; // array of relic objects (must have id)
  let persistedBestDepth = null;

  // Equip selection is the only “loadout” we persist.
  // KeepKeys are derived from slot1/slot2.
  let equipItemIds = { 1: null, 2: null, 3: null, 4: null };

  // Selection lock:
  // - If manualLockOverride is boolean, it wins.
  // - Otherwise, lock follows RF.save.hasPlayableSave() if present.
  let manualLockOverride = null;

  // Debug overrides
  let debugDepthOverride = null;
  let debugAscendedOverride = null;
  let debugIgnoreLocks = false;


  // ============================================================
  // UI STATE (render-time computed)
  // ============================================================
  let S = {
    bestDepth: 0,
    hasAscended: false,

    invEnabled: false,
    invCapacity: 0,
    invVisibleSlots: RULES.invPreviewSlots,

    inv: Array.from({ length: 70 }, () => null),

    equipSlots: RULES.takeSlots.map((cfg) => ({
      slot: cfg.slot,
      locked: true,
      req: `Reach Depth ${cfg.unlockAt}`,
      itemId: null
    })),

    selectedInvIndex: null,
    armedSlot: null
  };

  // ============================================================
  // DOM
  // ============================================================
  let rootEl = null;
  let invGridEl = null;
  let equipGridEl = null;

  let equipModePillEl = null;
  let infoIconEl = null;
  let infoNameEl = null;
  let infoDescEl = null;
  let infoStatsEl = null;

  let actionHintEl = null;

  // Optional buttons (kept but inert for bare-bones)
  let btnDeleteEl = null;
  // ============================================================
  // DELETE CONFIRM STATE (2-click + timeout)
  // ============================================================
  let deleteConfirmArmed = false;
  let deleteConfirmId = null;
  let deleteConfirmTimer = null;

  function resetDeleteConfirm(reason) {
    if (deleteConfirmTimer) {
      clearTimeout(deleteConfirmTimer);
      deleteConfirmTimer = null;
    }
    if (deleteConfirmArmed) log('deleteConfirm:reset', reason || '');
    deleteConfirmArmed = false;
    deleteConfirmId = null;

    if (btnDeleteEl) {
      btnDeleteEl.textContent = 'Delete';
      btnDeleteEl.classList.remove('is-confirm');
      btnDeleteEl.removeAttribute('aria-label');
    }
  }

function snapStats(it) {
  const s = (it && it.stats) ? it.stats : {};
  return {
    STR: safeNum(s.STR, 0),
    DEX: safeNum(s.DEX, 0),
    AGI: safeNum(s.AGI, 0),
    INT: safeNum(s.INT, 0),
    total: safeNum(s.STR, 0) + safeNum(s.DEX, 0) + safeNum(s.AGI, 0) + safeNum(s.INT, 0)
  };
}

function isRegression(existing, incoming) {
  // conservative: only treat as regression if ALL primary stats are <= and at least one is <
  const a = snapStats(existing);
  const b = snapStats(incoming);

  const leAll =
    b.STR <= a.STR &&
    b.DEX <= a.DEX &&
    b.AGI <= a.AGI &&
    b.INT <= a.INT;

  const ltAny =
    b.STR < a.STR ||
    b.DEX < a.DEX ||
    b.AGI < a.AGI ||
    b.INT < a.INT;

  return leAll && ltAny;
}


  function armDeleteConfirm(item) {
    if (!item || !item.id) return;

    deleteConfirmArmed = true;
    deleteConfirmId = item.id;

    if (btnDeleteEl) {
      btnDeleteEl.textContent = 'Confirm';
      btnDeleteEl.classList.add('is-confirm');
      btnDeleteEl.setAttribute('aria-label', `Confirm delete ${item.name || 'relic'}`);
    }

    log('deleteConfirm:armed', { id: item.id, name: item.name });

    // auto-cancel after a moment
    if (deleteConfirmTimer) clearTimeout(deleteConfirmTimer);
    deleteConfirmTimer = setTimeout(() => resetDeleteConfirm('timeout'), 2500);
  }

  // ============================================================
  // ICON RENDERING (fallback-safe)
  // ============================================================
  function rarityToIconColor(rarity) {
    return (rarity === 'rare') ? 'rgba(255,179,71,0.95)' :
      (rarity === 'magic') ? 'rgba(41,224,255,0.95)' :
      (rarity === 'epic') ? 'rgba(157,107,255,0.95)' :
      (rarity === 'cursed') ? 'rgba(255,79,106,0.92)' :
      'rgba(255,255,255,0.45)';
  }

  function renderPxIcon(el, w, h, colorA, colorB) {
    if (!el) return;
    el.innerHTML = '';
    el.style.display = 'grid';
    el.style.gridTemplateColumns = `repeat(${w}, 1fr)`;
    el.style.gridTemplateRows = `repeat(${h}, 1fr)`;
    el.style.gap = '0px';
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const cell = d.createElement('div');
        const on = ((x + y) % 2 === 0) || (x === 0) || (y === h - 1);
        cell.style.background = on ? colorA : colorB;
        cell.style.width = '100%';
        cell.style.height = '100%';
        el.appendChild(cell);
      }
    }
  }

function renderRelicIcon(el, item, sizePx) {
  if (!el) return;

  const px = Math.max(1, Number(sizePx || 40));

  // ✅ CRITICAL: remove placeholder grid styling from renderPxIcon()
  el.innerHTML = '';
  el.removeAttribute('style');      // <-- wipes grid-template-columns/rows, gap, etc.

  // Re-apply our intended icon box styling
  el.style.width = px + 'px';
  el.style.height = px + 'px';
  el.style.minWidth = px + 'px';
  el.style.minHeight = px + 'px';
  el.style.display = 'grid';
  el.style.placeItems = 'center';
  el.style.overflow = 'hidden';
  el.style.imageRendering = 'pixelated';

  if (global.RF && typeof global.RF.drawItemIconInto === 'function') {
    try {
      global.RF.drawItemIconInto(el, item, px);

const c = el.querySelector('canvas.item-icon-canvas');
if (c) {
  // ✅ only scale via CSS (do NOT touch canvas.width/height after drawing)
  c.style.setProperty('width', '100%', 'important');
  c.style.setProperty('height', '100%', 'important');
  c.style.setProperty('display', 'block', 'important');
  c.style.setProperty('image-rendering', 'pixelated', 'important');
  return;
}


      // if renderer injected something else, still try to make it fill
      const child = el.firstElementChild;
      if (child) {
        child.style.setProperty('width', '100%', 'important');
        child.style.setProperty('height', '100%', 'important');
        child.style.setProperty('display', 'block', 'important');
        child.style.objectFit = 'contain';
        return;
      }
    } catch (e) {
      console.warn('[titleInventory] drawItemIconInto failed, falling back', e);
    }
  }

  // fallback placeholder
  const w = px >= 24 ? 8 : 4;
  renderPxIcon(el, w, w, rarityToIconColor(item && item.rarity), 'rgba(0,0,0,0.22)');
}






  // ============================================================
  // PROGRESS DETECTION (more tolerant)
  // ============================================================
function getBestDepth() {
  if (Number.isFinite(debugDepthOverride)) return debugDepthOverride;

  const ms = RFNS.metaState || {};

  // Collect candidates (some may be current-run; max() prevents regressions)
  const candidates = [];

  // Prefer explicit "best" style fields when present
  if (Number.isFinite(ms.bestDepth)) candidates.push(ms.bestDepth);
  if (Number.isFinite(ms.best)) candidates.push(ms.best);
  if (Number.isFinite(ms.bestThisSession)) candidates.push(ms.bestThisSession);

  // Keep persisted lifetime best
  if (Number.isFinite(persistedBestDepth)) candidates.push(persistedBestDepth);

  // Optional helper (if it returns lifetime-best in your project)
  if (typeof global.getRankDepthForSkilltree === 'function') {
    const v = global.getRankDepthForSkilltree();
    if (Number.isFinite(v)) candidates.push(v);
  }

  const best = candidates.length ? Math.max(...candidates) : 0;

  // ✅ CRITICAL: latch lifetime best so it can never go down later
  if (!Number.isFinite(persistedBestDepth) || best > persistedBestDepth) {
    persistedBestDepth = best;
  }

  return best;
}


  function getHasAscended() {
    if (typeof debugAscendedOverride === 'boolean') return debugAscendedOverride;

    const ms = RFNS.metaState;

    // Support the names you (and older code) might use
    const flags = [
      ms && ms.hasPrestiged,
      ms && ms.hasAscended,
      ms && ms.hasAscendedOnce,
      ms && ms.hasAscendedEver,
      ms && ms.didAscend
    ].filter(v => typeof v === 'boolean');

    if (flags.length) return !!flags.some(Boolean);

    // Legacy kept relic fields
    if (ms && (ms.keptRelic || ms.keptRelic2)) return true;

    return false;
  }

// ============================================================
// LOCKING (LOCAL + MANUAL ONLY)
// ============================================================
// IMPORTANT:
// - RF.save.hasPlayableSave() is NOT a reliable lock signal in your project
//   (it returns true forever after first ascension because meta.hasPrestiged).
// - So title inventory must NOT depend on it.
// - Bare-bones behavior: unlocked by default, lock only if you manually lock it.
function hasPlayableRunSave() {
  try {
    // You said this exists and is reliable for “a run exists”
    // even if it was unreliable for “lock forever after first ascension”.
    // Here we only use it as “there is an active run snapshot”.
    return !!(RFNS.save && typeof RFNS.save.hasPlayableSave === 'function' && RFNS.save.hasPlayableSave());
  } catch (_) {}
  return false;
}

// Lock = manual override if explicitly set, else derive from playable run
function isSelectionLocked() {
  if (typeof manualLockOverride === 'boolean') return manualLockOverride;
  return hasPlayableRunSave();
}

function setSelectionLocked(locked, reason) {
  manualLockOverride = !!locked;
  refreshUI();
}

function clearSelectionLockOverride(reason) {
  manualLockOverride = null; // back to derived behavior
  refreshUI();
}


  // ============================================================
  // RULES EVALUATION (single source of truth)
  // ============================================================
  function computeInventoryCapacity(depth, hasAscended) {
    if (!hasAscended) return 0;
    if (depth < 25) return 0;

    let cap = 4;
    for (const t of RULES.invCaps) {
      if (depth >= t.at) cap = t.cap;
    }
    return cap;
  }

  function computeVisibleSlots(depth, hasAscended) {
    if (!hasAscended) return RULES.invPreviewSlots;
    const cap = computeInventoryCapacity(depth, hasAscended);
    return Math.max(RULES.invPreviewSlots, cap || RULES.invPreviewSlots);
  }

  function applyRules() {
    const depth = safeNum(getBestDepth(), 0);
    const asc = !!getHasAscended();

    S.bestDepth = depth;
    S.hasAscended = asc;

    S.invCapacity = computeInventoryCapacity(depth, asc);
    S.invVisibleSlots = computeVisibleSlots(depth, asc);
    S.invEnabled = (asc && depth >= 25 && S.invCapacity > 0);

    // Compute equip slots (never trust saved locked flags)
    S.equipSlots = RULES.takeSlots.map((cfg) => {
      const unlocked = debugIgnoreLocks || (asc && depth >= cfg.unlockAt);
      const itemId = unlocked ? (equipItemIds[cfg.slot] || null) : null;

      return {
        slot: cfg.slot,
        locked: !unlocked,
        req: unlocked ? null : `Reach Depth ${cfg.unlockAt}`,
        itemId
      };
    });

    // If armed slot is now locked, clear it
    if (S.armedSlot) {
      const s = S.equipSlots.find(x => x.slot === S.armedSlot);
      if (!s || s.locked) S.armedSlot = null;
    }
  }

  // ============================================================
  // DATA SHAPING
  // ============================================================
  function enforceCapacity() {
   return;
 }

  function rebuildInvFromKeptRelics() {
    const inv = Array.from({ length: 70 }, () => null);

    const src = (S.invEnabled ? keptRelics : []).slice(0, Math.max(0, S.invCapacity));
    for (let i = 0; i < Math.min(src.length, inv.length); i++) inv[i] = cloneRelic(src[i]);

    S.inv = inv;

    // Clean equipped ids if they no longer exist in inv
    const invIds = new Set(S.inv.filter(Boolean).map(it => it.id));
    for (const slot of [1, 2, 3, 4]) {
      const id = equipItemIds[slot];
      if (id && !invIds.has(id)) equipItemIds[slot] = null;
    }

		    // If selected index now empty, clear
		    if (S.selectedInvIndex != null && !S.inv[S.selectedInvIndex]) {
		      S.selectedInvIndex = null;
		    }
  }

function getItemById(id) {
  if (!id) return null;

  // 1) First: current visible inv
  for (const it of S.inv) if (it && it.id === id) return it;

  // 2) Then: full keptRelics (even if not currently visible due to cap/gating)
  for (const it of keptRelics) if (it && it.id === id) return cloneRelic(it);

  // 3) Last-ditch: global arrays if they exist (optional, safe)
  try {
    const pools = [];
    if (Array.isArray(global.items)) pools.push(global.items);
    if (global.RF && Array.isArray(global.RF.items)) pools.push(global.RF.items);
    pools.forEach(arr => {
      for (const it of arr) if (it && it.id === id) return it;
    });
  } catch (_) {}

  return null;
}


  function getSelectedItem() {
    if (S.selectedInvIndex == null) return null;
    return S.inv[S.selectedInvIndex] || null;
  }
function deleteRelicById(id) {
  if (!id) return false;

  // remove from keptRelics
  const before = keptRelics.length;
  keptRelics = (keptRelics || []).filter(r => r && r.id !== id);

  // clear from take slots if equipped
  for (const s of [1,2,3,4]) {
    if (equipItemIds[s] === id) equipItemIds[s] = null;
  }

  // clear selection if it was pointing at that item
  if (S.selectedInvIndex != null) {
    const cur = S.inv[S.selectedInvIndex];
    if (cur && cur.id === id) S.selectedInvIndex = null;
  }

		// if we actually deleted something, rebuild/refresh
		if (keptRelics.length !== before) {
		  // ✅ toast (best-effort name)
		  const name =
		    (S.selectedInvIndex != null && S.inv[S.selectedInvIndex] && S.inv[S.selectedInvIndex].id === id)
		      ? (S.inv[S.selectedInvIndex].name || 'Relic')
		      : ((keptRelics.find(r => r && r.id === id)?.name) || 'Relic'); // might be gone already

		  RFNS.toast?.({
		    title: 'Relic deleted',
		    body: ``,
		    type: 'bad',
		    duration: 1400
		  });

		  refreshUI();
		  setInfo(null);
		  return true;
		}


  // trace('delete:miss', { id });
  return false;
}

  function getKeepSelection() {
    const s1 = equipItemIds[1] || null;
    const s2 = equipItemIds[2] || null;
    return { a: s1, b: (s2 && s2 !== s1) ? s2 : null };
  }

  function getSelectedKeptRelics() {
    const sel = getKeepSelection();
    return {
      a: sel.a ? cloneRelic(getItemById(sel.a)) : null,
      b: sel.b ? cloneRelic(getItemById(sel.b)) : null
    };
  }
function assignItemToArmedSlot(item) {
	let clearedVictimSlot = null; // track type-cap clearing for toast
  // trace('assign:start', { itemId: item && item.id, itemName: item && item.name });

  if (!item || !item.id) return false;
  if (!S.invEnabled) return false;

  const armed = Number(S.armedSlot);
  if (![1, 2, 3, 4].includes(armed)) {
    // trace('assign:fail:not-armed', { armed: S.armedSlot });
    return false;
  }

  if (isSelectionLocked()) {
    // trace('assign:fail:locked');
    return false;
  }

  // IMPORTANT: re-evaluate rules right before assignment
  applyRules();
  const slotObj = S.equipSlots.find(s => s.slot === armed);

  if (!slotObj || slotObj.locked) {
    // trace('assign:fail:slot-locked', { slotObj });
    return false;
  }

  // Enforce uniqueness across slots
  for (const s of [1, 2, 3, 4]) {
    if (s !== armed && equipItemIds[s] === item.id) equipItemIds[s] = null;
  }
  // ------------------------------------------------------------
  // TYPE CAPS (title take slots are generic, run loadout is typed)
  // - weapon: max 1
  // - armor:  max 1
  // - trinket:max 2
  // If adding would exceed the cap, auto-clear an existing slot
  // of the same type (prefer lowest take slot, not the one we're arming).
  // ------------------------------------------------------------
  const type = String(item.slot || '').toLowerCase(); // "weapon"|"armor"|"trinket"
  const validType = (type === 'weapon' || type === 'armor' || type === 'trinket');

  if (validType) {
    // Build current selection by slot -> relicType
    const picked = [1,2,3,4]
      .map(s => ({ takeSlot: s, id: equipItemIds[s], relic: equipItemIds[s] ? getItemById(equipItemIds[s]) : null }))
      .filter(x => x.id && x.relic && x.relic.id);

    const sameTypeSlots = picked
      .filter(x => String(x.relic.slot || '').toLowerCase() === type)
      .map(x => x.takeSlot);

    const cap = (type === 'trinket') ? 2 : 1;

    // If we are about to exceed cap, clear one existing same-type slot
    // (don’t clear the armed slot; it’s about to be set anyway)
    if (sameTypeSlots.length >= cap) {
      // choose a victim slot to clear (lowest slot number that isn't the armed one)
      const victim = sameTypeSlots
        .filter(s => s !== armed)
        .sort((a,b) => a - b)[0];

      if (victim) {
        equipItemIds[victim] = null;
        clearedVictimSlot = victim;


        // trace('assign:typecap:cleared', { type, cap, victim });
      } else {
        // edge case: only slot is armed (rare), just proceed
        // trace('assign:typecap:edge', { type, cap, sameTypeSlots });
      }
    }
  }

  equipItemIds[armed] = item.id;
  S.armedSlot = null;

	// ✅ toast
	if (RFNS.toast) {
	  const type = String(item.slot || '').toLowerCase();
	  const slotLabel = `Slot ${armed}`;
	  const name = item.name || 'Relic';

	  const body = clearedVictimSlot
	    ? `${slotLabel} • ${type || 'relic'}\nCleared Slot ${clearedVictimSlot} (type cap)`
	    : `${slotLabel} • ${type || 'relic'}`;

	  RFNS.toast({
	    title: `Equipped: ${name}`,
	    body,
	    type: 'good',
	    duration: 1400
	  });
	}

  // trace('assign:ok', { equippedSlot: armed, equippedItemId: item.id });

  // Single authoritative rerender
  refreshUI();

  // Keep info panel showing the item you clicked
  setInfo(item);

  return true;
}

  // ============================================================
  // UI INFO PANEL
  // ============================================================
function setInfo(item) {
  if (!infoNameEl || !infoDescEl || !infoStatsEl || !infoIconEl) return;

  if (!item) {
    infoNameEl.textContent = '';
    infoDescEl.textContent = '';
    infoStatsEl.innerHTML = `
      <span class="stat-pill">STR 0</span>
      <span class="stat-pill">DEX 0</span>
      <span class="stat-pill">AGI 0</span>
      <span class="stat-pill">INT 0</span>
    `;
    // placeholder only when no item
    renderPxIcon(infoIconEl, 8, 8, 'rgba(255,255,255,0.10)', 'rgba(0,0,0,0.22)');
    return;
  }

  infoNameEl.textContent = item.name || '';
  infoDescEl.textContent = item.desc || '';
  infoStatsEl.innerHTML = `
    <span class="stat-pill">STR ${safeNum(item.stats && item.stats.STR, 0)}</span>
    <span class="stat-pill">DEX ${safeNum(item.stats && item.stats.DEX, 0)}</span>
    <span class="stat-pill">AGI ${safeNum(item.stats && item.stats.AGI, 0)}</span>
    <span class="stat-pill">INT ${safeNum(item.stats && item.stats.INT, 0)}</span>
  `;

  // ✅ show the actual relic icon in the info panel
  renderRelicIcon(infoIconEl, item, 40);
}


  function updateModePill() {
    if (!equipModePillEl) return;

    if (!S.invEnabled) {
      equipModePillEl.textContent = 'Locked: Ascend at Depth 25+ to unlock inventory';
      return;
    }

    if (isSelectionLocked()) {
      equipModePillEl.textContent = 'Locked: Active run (selection frozen)';
      return;
    }

    equipModePillEl.textContent = S.armedSlot
      ? `Mode: Equip → Slot ${S.armedSlot}`
      : 'Mode: Inspect';
  }

  function refreshHint() {
    if (!actionHintEl) return;

    if (!S.invEnabled) {
      actionHintEl.textContent = 'Inventory unlocks after your first Ascension at Depth 25+.';
      return;
    }

    if (isSelectionLocked()) {
      actionHintEl.textContent =
        'Selection locked: you have an active run. Finish/Ascend to change your loadout.';
      return;
    }

    const it = getSelectedItem();
    actionHintEl.textContent = it
      ? (S.armedSlot ? 'Click to assign this item to the armed take-slot.' : 'Click a take-slot to arm it, then pick an item.')
      : 'Pick a take-slot (left), then pick an item (right).';
  }

  // ============================================================
  // RENDER
  // ============================================================
  function renderEquipSlots() {
    if (!equipGridEl) return;
    equipGridEl.innerHTML = '';

    const frozen = isSelectionLocked();

    S.equipSlots.forEach((slotObj) => {
      const slotEl = d.createElement('div');
      slotEl.className =
        'equip-slot' +
        (slotObj.locked ? ' is-locked' : '') +
        (S.armedSlot === slotObj.slot ? ' is-armed' : '') +
        (frozen && !slotObj.locked ? ' is-frozen' : '');

      const head = d.createElement('div');
      head.className = 'equip-slot-head';

      const label = d.createElement('div');
      label.className = 'equip-slot-label';
      label.textContent = `Take ${slotObj.slot}`;

      const req = d.createElement('div');
      req.className = 'equip-slot-req';
      req.textContent = slotObj.locked
        ? (slotObj.req || 'Locked')
        : (frozen ? 'Locked (Active Run)' : (slotObj.itemId ? 'Selected' : 'Empty'));

      head.appendChild(label);
      head.appendChild(req);

      const body = d.createElement('div');
      body.className = 'equip-slot-body';

      const icon = d.createElement('div');
      icon.className = 'px-icon big';

      const meta = d.createElement('div');
      const name = d.createElement('div');
      name.className = 'equip-name';

      const sub = d.createElement('div');
      sub.className = 'equip-sub';

      if (slotObj.locked) {
        renderPxIcon(icon, 8, 8, 'rgba(255,255,255,0.10)', 'rgba(0,0,0,0.22)');
        name.textContent = 'Locked';
        sub.textContent = slotObj.req || '';
      } else if (slotObj.itemId) {
        const it = getItemById(slotObj.itemId);
        renderRelicIcon(icon, it, 38);
        name.textContent = it ? it.name : 'Unknown Relic';
        sub.textContent = it ? `${String(it.rarity || '').toUpperCase()} · STR ${safeNum(it.stats && it.stats.STR, 0)}` : '—';
      } else {
        renderPxIcon(icon, 8, 8, 'rgba(255,255,255,0.12)', 'rgba(0,0,0,0.22)');
        name.textContent = 'Empty';
        sub.textContent = 'Click to select';
      }

      meta.appendChild(name);
      meta.appendChild(sub);

      body.appendChild(icon);
      body.appendChild(meta);

      slotEl.appendChild(head);
      slotEl.appendChild(body);

      slotEl.addEventListener('click', () => {
        if (slotObj.locked) return;
        if (!S.invEnabled) return;

        if (isSelectionLocked()) {
          log('blocked: arm take slot while locked');
          return;
        }
        S.armedSlot = (S.armedSlot === slotObj.slot) ? null : slotObj.slot;
        // trace('equipSlot:toggle', { slot: slotObj.slot, nowArmed: S.armedSlot });

        updateModePill();
        renderEquipSlots();
        refreshHint();
      });

      equipGridEl.appendChild(slotEl);
    });
  }

  function renderInventoryGrid() {
    if (!invGridEl) return;
    invGridEl.innerHTML = '';

    const visible = safeNum(S.invVisibleSlots, RULES.invPreviewSlots);
    const enabled = !!S.invEnabled;

    for (let idx = 0; idx < visible; idx++) {
      const item = S.inv[idx];
      const empty = !item;

      const cell = d.createElement('div');
      cell.className =
        'inv-cell' +
        (empty ? ' is-empty' : '') +
        (S.selectedInvIndex === idx ? ' is-selected' : '') +
        (!enabled ? ' is-locked' : '');

      if (!empty) {
        const icon = d.createElement('div');
        icon.className = 'px-icon small';
        renderRelicIcon(icon, item, 29);
        cell.appendChild(icon);

        cell.addEventListener('mouseenter', () => setInfo(item));
      }

			cell.addEventListener('click', () => {
			  if (!enabled) return;
			  if (!item) return;

			  // trace('invCell:click', { idx, itemId: item.id });
			  let selectedItemId = null;
			  // Always allow inspect
				S.selectedInvIndex = idx;
				selectedItemId = item.id;
				setInfo(item);
				resetDeleteConfirm('inv-cell-click');


			  // If we’re in equip mode, try equip
			  if (S.armedSlot) {
			    const ok = assignItemToArmedSlot(item);
			    if (!ok) {
			      // If equip fails, keep mode pill accurate and don’t silently “do nothing”
			      updateModePill();
			      renderEquipSlots();
			      renderInventoryGrid();
			      refreshHint();
			    }
			    return; // assignItemToArmedSlot already refreshUI()’d
			  }

			  // Otherwise just update UI normally
			  updateModePill();
			  renderEquipSlots();
			  renderInventoryGrid();
			  refreshHint();
			});


      invGridEl.appendChild(cell);
    }
  }

  function refreshUI() {
    if (!rootEl) return;

    // Do NOT toggle lock class before rules exist
    applyRules();
    enforceCapacity();
    rebuildInvFromKeptRelics();

    rootEl.classList.toggle('is-selection-locked', isSelectionLocked());

    updateModePill();
    renderEquipSlots();
    renderInventoryGrid();
    refreshHint();
    if (btnDeleteEl) {
      const sel = getSelectedItem();
		const canDelete = !!S.invEnabled && !!sel && !isSelectionLocked();
		btnDeleteEl.disabled = !canDelete;


      // If confirm is armed but selection/lock changed, cancel it.
      if (!canDelete) {
        resetDeleteConfirm('disabled');
      } else if (deleteConfirmArmed && sel && sel.id !== deleteConfirmId) {
        resetDeleteConfirm('selection-changed');
      }
    }

    // // Hard-disable delete if it exists (bare bones)
    // if (btnDeleteEl) btnDeleteEl.disabled = true;
  }

  // ============================================================
  // PUBLIC API (minimal but useful)
  // ============================================================
function upsertKeptRelic(relic, reason) {
  if (!relic || !relic.id) return false;

  applyRules(); // ensure S.invCapacity is up to date

  const incoming = cloneRelic(relic);

  // Find existing copy (if any)
  const existingIdx = (keptRelics || []).findIndex(r => r && r.id === incoming.id);
  const existing = existingIdx >= 0 ? keptRelics[existingIdx] : null;

  // Ensure existing has a stamp (backfill once)
  if (existing && !Number.isFinite(existing._tiUpdatedAt)) {
    existing._tiUpdatedAt = Number.isFinite(existing.updatedAt) ? existing.updatedAt : (Number.isFinite(existing.createdAt) ? existing.createdAt : Date.now());
  }

  // Ensure incoming has a stamp (if caller didn’t provide one, treat as "unknown/old")
  if (!Number.isFinite(incoming._tiUpdatedAt)) {
    // If the run item has its own updatedAt, respect it, else assume it's NOT authoritative.
    // This is key: start-of-run snapshots often have no updatedAt signal.
    incoming._tiUpdatedAt = Number.isFinite(incoming.updatedAt)
      ? incoming.updatedAt
      : (Number.isFinite(incoming.createdAt) ? incoming.createdAt : 0);
  }

  // ✅ Regression guard:
  // If existing is newer OR incoming looks like a stat regression, refuse overwrite.
  if (existing) {
			const existingStats = snapStats(existing);
			const incomingStats = snapStats(incoming);

			// If incoming is clearly better (higher total), allow it even if stamp looks older.
			// This avoids “upgrade didn’t stick” when caller forgot to set updatedAt.
			const incomingImproved = incomingStats.total > existingStats.total;

			const newerStampWins =
			  !incomingImproved && ((existing._tiUpdatedAt || 0) > (incoming._tiUpdatedAt || 0));

			const statsRegress = isRegression(existing, incoming);

			if (newerStampWins || statsRegress) {
			  console.warn('[titleInventory] 🛑 blocked keptRelic overwrite (regression)',
			    {
			      id: incoming.id,
			      name: incoming.name,
			      reason: reason || '(none)',
			      existingStamp: existing._tiUpdatedAt,
			      incomingStamp: incoming._tiUpdatedAt,
			      existingStats,
			      incomingStats,
			      incomingImproved
			    }
			  );
			  refreshUI();
			  return false;
			}

  }

  // Remove existing (replacing is always allowed if not blocked)
  const existed = !!existing;
  keptRelics = (keptRelics || []).filter(r => r && r.id !== incoming.id);

  // If this is a NEW relic and we’re at/over cap, block the add
  if (!existed && S.invEnabled) {
    const cap = safeNum(S.invCapacity, 0);
    if (cap > 0 && keptRelics.length >= cap) {
      RFNS.toast?.({
        title: 'Inventory full',
        body: `Unlock more capacity by pushing best depth higher.`,
        type: 'bad',
        duration: 1600
      });
      refreshUI();
      return false;
    }
  }

  // ✅ Stamp as authoritative NOW (titleInventory accepted this version)
  incoming._tiUpdatedAt = Date.now();

  keptRelics.unshift(incoming);

  console.log('[titleInventory] ✅ upsert keptRelic',
    {
      id: incoming.id,
      name: incoming.name,
      reason: reason || '(none)',
      stats: snapStats(incoming),
      stamp: incoming._tiUpdatedAt
    }
  );

  refreshUI();
  return true;
}



  function setTakeSlot(slotNum, itemId) {
    if (isSelectionLocked()) {
      log('blocked: setTakeSlot while locked', slotNum);
      return false;
    }
    const slot = Number(slotNum);
    if (![1, 2, 3, 4].includes(slot)) return false;

    applyRules();
    const cfg = S.equipSlots.find(s => s.slot === slot);
    if (!cfg || cfg.locked) return false;

    equipItemIds[slot] = itemId || null;
    refreshUI();
    return true;
  }

  function getTakeLoadout() {
    // {1: relic|null, 2: relic|null, 3: relic|null, 4: relic|null}
    const out = {};
    for (const slot of [1, 2, 3, 4]) {
      const id = equipItemIds[slot];
      out[slot] = id ? cloneRelic(getItemById(id)) : null;
    }
    return out;
  }

  function setKeptRelics(arr) {
    keptRelics = Array.isArray(arr) ? arr.map(cloneRelic).filter(Boolean) : [];
    refreshUI();
  }

  function getKeptRelics() {
    return (keptRelics || []).map(cloneRelic);
  }

  function debugStatus() {
    applyRules();
    log('status', {
      bestDepth: S.bestDepth,
      hasAscended: S.hasAscended,
      invEnabled: S.invEnabled,
      invCapacity: S.invCapacity,
      invVisibleSlots: S.invVisibleSlots,
      keptRelicsCount: keptRelics.length,
      equipItemIds: { ...equipItemIds },
      equipSlots: S.equipSlots.map(s => ({ slot: s.slot, locked: s.locked, itemId: s.itemId })),
      selectionLocked: isSelectionLocked(),
      manualLockOverride
    });
  }

  // ============================================================
  // SAVE / LOAD (don’t persist computed locks)
  // ============================================================
  function toSave() {
    applyRules();
    enforceCapacity();

    return {
      keptRelics: (keptRelics || []).map(cloneRelic),
      equip: { ...equipItemIds },
      bestDepth: safeNum(S.bestDepth, 0)
    };
  }

  function fromSave(src) {
    const data = src && typeof src === 'object' ? src : {};

    keptRelics = Array.isArray(data.keptRelics) ? data.keptRelics.map(cloneRelic).filter(Boolean) : [];
		// Backfill _tiUpdatedAt for older saves
		(keptRelics || []).forEach(r => {
		  if (!r) return;
		  if (!Number.isFinite(r._tiUpdatedAt)) {
		    r._tiUpdatedAt = Number.isFinite(r.updatedAt) ? r.updatedAt : (Number.isFinite(r.createdAt) ? r.createdAt : Date.now());
		  }
		});

    const eq = data.equip && typeof data.equip === 'object' ? data.equip : {};
    equipItemIds = {
      1: (typeof eq[1] === 'string') ? eq[1] : (typeof eq['1'] === 'string' ? eq['1'] : null),
      2: (typeof eq[2] === 'string') ? eq[2] : (typeof eq['2'] === 'string' ? eq['2'] : null),
      3: (typeof eq[3] === 'string') ? eq[3] : (typeof eq['3'] === 'string' ? eq['3'] : null),
      4: (typeof eq[4] === 'string') ? eq[4] : (typeof eq['4'] === 'string' ? eq['4'] : null)
    };

    persistedBestDepth = Number.isFinite(data.bestDepth) ? data.bestDepth : null;

    refreshUI();
  }

  // ============================================================
  // VIEW HOOK
  // ============================================================
  let didInit = false;

  function initTitleInventory() {
    if (didInit) return;
    didInit = true;

    rootEl = d.getElementById('title-inventory');
    if (!rootEl) return;

    invGridEl = rootEl.querySelector('#invGrid');
    equipGridEl = rootEl.querySelector('#equipGrid');

    equipModePillEl = rootEl.querySelector('#equipModePill');
    infoIconEl = rootEl.querySelector('#infoIcon');
    infoNameEl = rootEl.querySelector('#infoName');
    infoDescEl = rootEl.querySelector('#infoDesc');
    infoStatsEl = rootEl.querySelector('#infoStats');

    actionHintEl = rootEl.querySelector('#actionHint');

    btnDeleteEl = rootEl.querySelector('#btnDelete');
if (btnDeleteEl) {
  btnDeleteEl.addEventListener('click', () => {
    if (!S.invEnabled) return;

    if (isSelectionLocked()) {
      log('blocked: delete while locked');
      resetDeleteConfirm('locked');
      return;
    }

    const it = getSelectedItem();
    if (!it || !it.id) {
      log('delete: no selected item');
      resetDeleteConfirm('no-selection');
      return;
    }

    // First click arms confirm
    if (!deleteConfirmArmed || deleteConfirmId !== it.id) {
      armDeleteConfirm(it);
      return;
    }

    // Second click confirms
    resetDeleteConfirm('confirmed');
    deleteRelicById(it.id);
  });
}


    setInfo(null);
    refreshUI();
    // log('✅ mounted');
  }
// ============================================================
// RESPOND TO SAVE CLEARS (your clear-save button clears localStorage,
// but this module's runtime state was staying alive until refresh)
// ============================================================
function resetRuntimeState(reason) {
  keptRelics = [];
  equipItemIds = { 1: null, 2: null, 3: null, 4: null };
  persistedBestDepth = null;
  S.selectedInvIndex = null;
  S.armedSlot = null;
  log('resetRuntimeState', reason || '');
  refreshUI();
}

try {
  global.addEventListener('rf:clearSave', () => resetRuntimeState('rf:clearSave'));
} catch (_) {}

  function onViewChange(viewId) {
    if (viewId !== 'title') return;
// entering title should never be locked in bare-bones mode

    let tries = 0;
    const tick = () => {
      tries++;
      initTitleInventory();

      if (d.getElementById('title-inventory')) {
        refreshUI();
        return;
      }

      if (tries < 10) setTimeout(tick, 50);
      else console.warn('[RF.titleInventory] ❌ not found after retries');
    };

    tick();
  }

  // ============================================================
  // EXPORT
  // ============================================================
  RFNS.titleInventory = {
    saveKey: SAVE_KEY,
    toSave,
    fromSave,

    initTitleInventory,
    refreshUI,
    onViewChange,

    // core
    upsertKeptRelic,
    setKeptRelics,
    getKeptRelics,

    setTakeSlot,
    getTakeLoadout,

    // selection/keys
    getKeepSelection,
    getSelectedKeptRelics,

    // locking
    setSelectionLocked,
    clearSelectionLockOverride,
    isSelectionLocked,

		debug: {
		  status: debugStatus,
		  setDepth: (n) => { debugDepthOverride = Number.isFinite(n) ? n : null; refreshUI(); },
		  setAscended: (b) => { debugAscendedOverride = (typeof b === 'boolean') ? b : null; refreshUI(); },
		  ignoreLocks: (b) => { debugIgnoreLocks = !!b; refreshUI(); }
		}

  };

  if (d.readyState === 'loading') {
    global.addEventListener('DOMContentLoaded', initTitleInventory);
  } else {
    initTitleInventory();
  }
})(window);
