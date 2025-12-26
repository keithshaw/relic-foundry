// helpers/rf-loadout-picker.js
// Relic Foundry – Loadout Picker overlay
// Pure DOM helper. rf-game passes in items/loadout + callbacks.

(function (global) {
  'use strict';

  const RFNS = (global.RF = global.RF || {});
  const d = global.document;

  // Known sets (for validation when parsing names)
  const MATERIALS = ['Ash', 'Stone', 'Frost', 'Gale', 'Storm', 'Sun', 'Night', 'Iron'];
  const INFLUENCES = ['Might', 'Power', 'Precision', 'Speed', 'Insight', 'Grace'];

  function rarityRank(r) {
    if (r === 'legendary') return 3;
    if (r === 'rare') return 2;
    if (r === 'common') return 1;
    return 0;
  }

  function getSlotTypeForKey(slotKey) {
    if (slotKey === 'weapon') return 'weapon';
    if (slotKey === 'armor') return 'armor';
    return 'trinket'; // trinket1 / trinket2
  }

  // --- Helpers: derive material / influence from item ---
  // --- Helpers: derive material / influence from item ---

  function getItemMaterial(it) {
    if (!it) return null;

    // 1) Prefer actual schema fields
    let val =
      it.element ||          // stash schema
      it.material ||         // older / alt schema
      it.mat ||              // ultra-short alt
      null;

    if (val && typeof val === 'string') {
      const clean = val.trim();
      if (clean) return clean;
    }

    // 2) Look for any known material anywhere in the name
    if (it.name && typeof it.name === 'string') {
      const lowerName = it.name.toLowerCase();
      const found = MATERIALS.find(m =>
        lowerName.includes(m.toLowerCase())
      );
      if (found) return found;

      // 3) As a fallback, try the first word
      const parts = it.name.trim().split(/\s+/);
      if (parts.length) return parts[0];
    }

    return null;
  }

  function getItemInfluence(it) {
    if (!it) return null;

    // 1) Prefer actual schema fields
    let val =
      it.influence ||                              // stash schema
      (Array.isArray(it.influences) && it.influences[0]) || // alt schema
      null;

    if (val && typeof val === 'string') {
      const clean = val.trim();
      if (clean) return clean;
    }

    // 2) Look for known influences anywhere in the name
    if (it.name && typeof it.name === 'string') {
      const lowerName = it.name.toLowerCase();

      const found = INFLUENCES.find(i =>
        lowerName.includes(i.toLowerCase())
      );
      if (found) return found;

      // 3) Fallback: "… of Speed", "… of Grace"
      const m = it.name.match(/\bof\s+([A-Za-z]+)/i);
      if (m && m[1]) return m[1];
    }

    return null;
  }


  // Build all candidate items for a slot (sorted, but NOT sliced)
  function buildCandidatesForSlot(slotKey, items) {
    const slotType = getSlotTypeForKey(slotKey);

    let list = (items || []).filter(it => {
      if (!it) return false;
      if (it.slot !== slotType) return false;
      return true;
    });

    // sort by total desc, then rarity, then newest
    list.sort((a, b) => {
      const at = a.total || 0;
      const bt = b.total || 0;
      if (bt !== at) return bt - at;

      const ra = rarityRank(a.rarity);
      const rb = rarityRank(b.rarity);
      if (rb !== ra) return rb - ra;

      const ac = a.createdAt || 0;
      const bc = b.createdAt || 0;
      return bc - ac;
    });

    return list;
  }

  function closeOverlay(elRefs) {
    const el = elRefs || RFNS.el || {};
    if (el.loadoutPicker) {
      el.loadoutPicker.style.display = 'none';
    }
  }

  /**
   * openOverlay(ctx)
   *
   * ctx = {
   *   slotKey: 'weapon' | 'armor' | 'trinket1' | 'trinket2',
   *   loadout: LoadoutObject,
   *   items: Array<item>,
   *   el: RF.el,
   *   onEquip(slotKey, item): void,
   *   onUnequip(slotKey): void
   * }
   */
  function openOverlay(ctx) {
    if (!ctx) return;

    const { slotKey, loadout, items, el, onEquip, onUnequip } = ctx;
    if (!el || !el.loadoutPicker || !el.loadoutPickerList) return;

    const listRoot = el.loadoutPickerList;
    const pickerRoot = el.loadoutPicker;

    // Title
    if (el.loadoutPickerTitle) {
      const label =
        slotKey === 'weapon'
          ? 'Weapon'
          : slotKey === 'armor'
          ? 'Armor'
          : slotKey === 'trinket1'
          ? 'Trinket 1'
          : 'Trinket 2';
      el.loadoutPickerTitle.textContent = `Choose ${label}`;
    }

    // Currently equipped item in this slot (if any)
    const equipped = (loadout && loadout[slotKey]) || null;

    // All candidates (sorted)
    const allCandidates = buildCandidatesForSlot(slotKey, items || []);

    // -----------------------------
    // Material / Influence filters
    // -----------------------------
    let currentMatFilter = 'all';
    let currentInfFilter = 'all';

    const materialMap = new Map();
    const influenceMap = new Map();

    allCandidates.forEach(it => {
      const mat = getItemMaterial(it);
      if (mat) {
        const key = mat.toLowerCase();
        if (!materialMap.has(key)) materialMap.set(key, mat);
      }

      const inf = getItemInfluence(it);
      if (inf) {
        const key = inf.toLowerCase();
        if (!influenceMap.has(key)) influenceMap.set(key, inf);
      }
    });

    const materialOptions = Array.from(materialMap.entries()).sort((a, b) =>
      a[1].localeCompare(b[1])
    );
    const influenceOptions = Array.from(influenceMap.entries()).sort((a, b) =>
      a[1].localeCompare(b[1])
    );

    // Create or refresh filter bar every time
    let filterBar = pickerRoot.querySelector('.loadout-picker-filters');
    let materialSelect;
    let influenceSelect;

    if (!filterBar) {
      filterBar = d.createElement('div');
      filterBar.className = 'loadout-picker-filters';
      // Insert filters above the list, relative to the list's actual parent
      if (listRoot.parentNode) {
        listRoot.parentNode.insertBefore(filterBar, listRoot);
      } else {
        pickerRoot.appendChild(filterBar);
      }
    } else {
      // clear previous contents (so we don't reuse stale options)
      filterBar.innerHTML = '';
    }

    // ----- Material -----
    const matWrap = d.createElement('label');
    matWrap.className = 'loadout-filter';

    const matSpan = d.createElement('span');
    matSpan.className = 'loadout-filter-label';
    matSpan.textContent = 'Material';

    materialSelect = d.createElement('select');
    materialSelect.className = 'loadout-filter-select';

    const matAll = d.createElement('option');
    matAll.value = 'all';
    matAll.textContent = 'All';
    materialSelect.appendChild(matAll);

    materialOptions.forEach(([key, label]) => {
      const opt = d.createElement('option');
      opt.value = key;
      opt.textContent = label;
      materialSelect.appendChild(opt);
    });

    matWrap.appendChild(matSpan);
    matWrap.appendChild(materialSelect);

    // ----- Influence -----
    const infWrap = d.createElement('label');
    infWrap.className = 'loadout-filter';

    const infSpan = d.createElement('span');
    infSpan.className = 'loadout-filter-label';
    infSpan.textContent = 'Influence';

    influenceSelect = d.createElement('select');
    influenceSelect.className = 'loadout-filter-select';

    const infAll = d.createElement('option');
    infAll.value = 'all';
    infAll.textContent = 'All';
    influenceSelect.appendChild(infAll);

    influenceOptions.forEach(([key, label]) => {
      const opt = d.createElement('option');
      opt.value = key;
      opt.textContent = label;
      influenceSelect.appendChild(opt);
    });

    infWrap.appendChild(infSpan);
    infWrap.appendChild(influenceSelect);

    filterBar.appendChild(matWrap);
    filterBar.appendChild(infWrap);

    // Default filter values
    materialSelect.value = 'all';
    influenceSelect.value = 'all';
    currentMatFilter = 'all';
    currentInfFilter = 'all';


    function passesFilters(it) {
      if (!it) return false;

      if (currentMatFilter !== 'all') {
        const mat = getItemMaterial(it);
        if (!mat || mat.toLowerCase() !== currentMatFilter) return false;
      }

      if (currentInfFilter !== 'all') {
        const inf = getItemInfluence(it);
        if (!inf || inf.toLowerCase() !== currentInfFilter) return false;
      }

      return true;
    }

    // -----------------------------
    // Rendering
    // -----------------------------
    function renderList() {
      listRoot.innerHTML = '';

      const handleRowClick = ev => {
        const row = ev.currentTarget;
        const action = row.dataset.action;

        if (action === 'unequip') {
          if (typeof onUnequip === 'function') {
            onUnequip(slotKey);
          }
        } else if (action === 'equip') {
          const id = row.dataset.itemId;
          const chosen = (items || []).find(x => x && x.id === id);
          if (chosen && typeof onEquip === 'function') {
            onEquip(slotKey, chosen);
          }
        }

        closeOverlay(el);
      };

      // --- Unequip row ---
      const unequipBtn = d.createElement('button');
      unequipBtn.type = 'button';
      unequipBtn.className = 'stash-row';
      unequipBtn.dataset.action = 'unequip';

      const unequipLeft = d.createElement('div');
      unequipLeft.className = 'stash-left';

      if (equipped) {
        const iconShell = d.createElement('div');
        iconShell.className = 'stash-icon-shell';
        if (global.drawItemIconInto) {
          global.drawItemIconInto(iconShell, equipped);
        }
        unequipLeft.appendChild(iconShell);
      }

      const unequipTextWrap = d.createElement('div');
      unequipTextWrap.className = 'stash-text';

      const unequipName = d.createElement('div');
      unequipName.className = 'stash-name';
      unequipName.textContent = 'Unequip';

      const unequipType = d.createElement('div');
      unequipType.className = 'stash-type';

      if (equipped) {
        const s = equipped.stats || {};
        const str = s.STR || 0;
        const dex = s.DEX || 0;
        const agi = s.AGI || 0;
        const int = s.INT || 0;
        const total =
          typeof equipped.total === 'number'
            ? equipped.total
            : str + dex + agi + int;

        unequipType.textContent =
          `${equipped.name} — STR ${str} · DEX ${dex} · ` +
          `AGI ${agi} · INT ${int} (Total ${total})`;
      } else {
        unequipType.textContent = 'No relic equipped in this slot.';
      }

      unequipTextWrap.appendChild(unequipName);
      unequipTextWrap.appendChild(unequipType);
      unequipLeft.appendChild(unequipTextWrap);
      unequipBtn.appendChild(unequipLeft);
      listRoot.appendChild(unequipBtn);

      unequipBtn.addEventListener('click', handleRowClick);

      // --- Filtered candidate items from inventory ---
      const filtered = allCandidates.filter(passesFilters);
      const candidatesToShow = filtered.slice(0, 10);

      if (!candidatesToShow.length) {
        const emptyRow = d.createElement('div');
        emptyRow.className = 'stash-row';
        const textWrap = d.createElement('div');
        textWrap.className = 'stash-text';
        const nameEl = d.createElement('div');
        nameEl.className = 'stash-name';
        nameEl.textContent = 'No matching relics in inventory.';
        const typeEl = d.createElement('div');
        typeEl.className = 'stash-type';
        typeEl.textContent = 'Adjust filters or roll more items.';
        textWrap.appendChild(nameEl);
        textWrap.appendChild(typeEl);
        emptyRow.appendChild(textWrap);
        listRoot.appendChild(emptyRow);
        return;
      }

      candidatesToShow.forEach(it => {
        const row = d.createElement('button');
        row.type = 'button';
        row.className = 'stash-row';
        row.dataset.action = 'equip';
        row.dataset.itemId = it.id;

        const left = d.createElement('div');
        left.className = 'stash-left';

        const iconShell = d.createElement('div');
        iconShell.className = 'stash-icon-shell';
        left.appendChild(iconShell);

        const textWrap = d.createElement('div');
        textWrap.className = 'stash-text';
        const nameEl = d.createElement('div');
        nameEl.className = 'stash-name';
        nameEl.textContent = it.name;
        const typeEl = d.createElement('div');
        typeEl.className = 'stash-type';
        typeEl.textContent = `${it.slot} · ${it.subtype}`;
        textWrap.appendChild(nameEl);
        textWrap.appendChild(typeEl);
        left.appendChild(textWrap);

        const right = d.createElement('div');
        right.className = 'stash-right';
        const totalEl = d.createElement('span');
        totalEl.className = 'stash-total';
        totalEl.textContent = it.total;
        const rarityTag = d.createElement('span');
        rarityTag.className = 'rarity-tag small rarity-' + it.rarity;
        rarityTag.textContent = it.rarity.toUpperCase();
        right.appendChild(totalEl);
        right.appendChild(rarityTag);

        row.appendChild(left);
        row.appendChild(right);

        listRoot.appendChild(row);

        if (global.drawItemIconInto) {
          global.drawItemIconInto(iconShell, it);
        }

        row.addEventListener('click', handleRowClick);
      });
    }

    // Wire filter events
    if (materialSelect) {
      materialSelect.onchange = function () {
        currentMatFilter = this.value || 'all';
        renderList();
      };
    }
    if (influenceSelect) {
      influenceSelect.onchange = function () {
        currentInfFilter = this.value || 'all';
        renderList();
      };
    }

    // Initial render
    renderList();

    // Show overlay
    pickerRoot.style.display = 'block';
  }

  RFNS.loadoutPicker = {
    openOverlay,
    closeOverlay
  };
})(window);
