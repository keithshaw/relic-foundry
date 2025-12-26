// rf-render.js
// Relic Foundry – rendering layer
// Depends on:
//  - RF.el from rf-dom.js
//  - drawItemIconInto(container, item) from rf-icons.js

(function (global) {
  'use strict';

  const RFNS = (global.RF = global.RF || {});
  const el = RFNS.el || {};
  const d = global.document;

  // ------------------------------------
  // iOS viewport fix
  // ------------------------------------
  function fixIOSViewport() {
    const vw = global.innerWidth;
    d.documentElement.style.setProperty('--vw', `${vw}px`);
  }
  global.addEventListener('resize', fixIOSViewport);
  global.addEventListener('orientationchange', fixIOSViewport);
  fixIOSViewport();

  // Small helper so we can render icons even if rf-dom isn't wired
  function safeDrawItemIcon(container, item) {
    if (!container) return;
    container.innerHTML = '';
    if (!item) return;

    if (typeof global.drawItemIconInto === 'function') {
      global.drawItemIconInto(container, item);
    } else {
      // fallback badge
      const span = d.createElement('span');
      span.className = 'slot-icon-fallback';
      span.textContent = item.rarity ? item.rarity[0].toUpperCase() : '?';
      container.appendChild(span);
    }
  }

  // ------------------------------------
  // ORB LOG
  // ------------------------------------
  const orbLog = [];

  function logOrb(message) {
    if (!message) return;
    orbLog.push(message);
    if (orbLog.length > 80) {
      orbLog.splice(0, orbLog.length - 80);
    }

    const applyToBox = box => {
      if (!box) return;
      box.textContent = orbLog.join('\n');
      if (box.scrollHeight) {
        box.scrollTop = box.scrollHeight;
      }
    };

    // main combat view
    applyToBox(el.orbLines);
    // optional Forge tab duplicate
    applyToBox(el.orbLinesDup);
  }

  // ------------------------------------
  // ORB RENDER
  // ------------------------------------
  function renderOrbs(orbs) {
    const count = typeof orbs === 'number' ? orbs : 0;

    const updateSummary = summaryEl => {
      if (!summaryEl) return;
        summaryEl.textContent = `Echo Orbs: ${count}`;
    };

    // Summary text – combat view + optional Forge tab
    updateSummary(el.orbSummary);
    updateSummary(el.orbSummaryDup);

    // Top-card meta label
    if (el.labelOrbs) {
      el.labelOrbs.textContent = count;
    }

    const updateButton = btn => {
      if (!btn) return;
      if (count > 0) {
        btn.disabled = false;
        btn.textContent = 'Use orb on current relic';
      } else {
        btn.disabled = true;
        btn.textContent = 'No orb available';
      }
    };

    updateButton(el.btnUseOrbCurrentDup);
  }

  // ==========================================================
  // COMBAT RENDER – wired to your new IDs
  // ==========================================================
  function renderCombat(result, logLines, stats) {
    const lines = Array.isArray(logLines) ? logLines : [];
    const s = stats || {};
    const total = s.totalDuels || 0;
    const wins = s.wins || 0;
    const losses = s.losses || 0;
    const draws = s.draws || 0;
    const standoffs = s.standoffs || 0;
    const bestDepth = s.bestDepthWin || 0;
    const totalEcho = s.totalEchoFromDuels || 0;
    const winRate = total > 0 ? Math.round((wins / total) * 100) : 0;
    const fmt =
      RFNS.topbar && typeof RFNS.topbar.formatNumberShort === 'function'
        ? RFNS.topbar.formatNumberShort
        : (v) => String(v || 0);

    const totalEchoStr = fmt(totalEcho);


    const summaryBox = d.getElementById('combat-summary');
    const statsBox = d.getElementById('combat-stats');
    const logBox = d.getElementById('combat-log');

    // ---- Summary card ----
    if (summaryBox) {
      if (!result || result.outcome === 'no-gear') {
        summaryBox.innerHTML = `
          <p class="combat-line">
            Best clear: <span class="value">—</span>
            · Echo gained: <span class="value">${totalEcho}</span>
          </p>
          <p class="combat-line warning">
            Equip at least one relic to duel an echo.
          </p>
        `;
      } else {
        const r = result;
        const typeLabel = r.isBoss ? 'Echo Boss' : 'echo';
        const label =
          r.outcome === 'win'
            ? `Victory vs depth-${r.enemyLevel} ${typeLabel}`
            : r.outcome === 'loss'
            ? `Defeat vs depth-${r.enemyLevel} ${typeLabel}`
            : r.outcome === 'draw'
            ? `Double KO vs depth-${r.enemyLevel} ${typeLabel}`
            : `Standoff vs depth-${r.enemyLevel} ${typeLabel}`;

        summaryBox.innerHTML = `
          <p class="combat-line primary">
            ${label}.
          </p>

          <p class="combat-line">
            HP left: <span class="value">${r.playerHP}</span> ·
            Echo HP left: <span class="value">${r.enemyHP}</span>
          </p>

          <p class="combat-line">
            Win-rate: <span class="value">${winRate}%</span> ·
            Best: <span class="value">depth ${bestDepth}</span>
          </p>

          <p class="combat-line">
            Echo gained: <span class="value">${totalEchoStr}</span>
          </p>
        `;
      }
    }

    // ---- Extra stats box (top of card) ----
    if (statsBox) {
      if (!total) {
        statsBox.innerHTML = `
          <div class="meta-line">
            Duels: <span>0</span>
          </div>
          <div class="meta-line">
            W / L / D: <span>0</span> / <span>0</span> / <span>0</span>
          </div>
          <div class="meta-line">
            Best depth: <span>0</span>
          </div>
        `;
      } else {
        statsBox.innerHTML = `
          <div class="meta-line">
            Duels: <span>${total}</span>
          </div>
          <div class="meta-line">
            W / L / D:
            <span>${wins}</span> /
            <span>${losses}</span> /
            <span>${draws}</span>
          </div>
          <div class="meta-line">
            Standoffs: <span>${standoffs}</span> · Win rate: <span>${winRate}%</span>
          </div>
          <div class="meta-line">
            Best depth: <span>${bestDepth}</span>
          </div>
        `;
      }
    }

    // ---- Log ----
    if (logBox) {
      logBox.textContent = lines.join('\n');
      if (logBox.scrollHeight) {
        logBox.scrollTop = logBox.scrollHeight;
      }
    }

    // Keep Echo Vault set-bonus block synced with current loadout meta
    if (RFNS.loadout && RFNS.loadout.meta) {
      renderEchoBonusBreakdown(RFNS.loadout.meta);
    }
  }

  // ------------------------------------
  // CURRENT ITEM RENDER
  // ------------------------------------
  function renderCurrentItem(item) {
    if (!item) {
      if (el.cardName) el.cardName.textContent = '';
      if (el.cardType) el.cardType.textContent = '';
      if (el.cardRarity) el.cardRarity.textContent = '';
      if (el.cardStr) el.cardStr.textContent = '-';
      if (el.cardDex) el.cardDex.textContent = '-';
      if (el.cardAgi) el.cardAgi.textContent = '-';
      if (el.cardInt) el.cardInt.textContent = '-';
      if (el.cardTotal) el.cardTotal.textContent = '-';
      if (el.cardIconContainer) el.cardIconContainer.innerHTML = '';
      return;
    }

    const it = item;
    if (el.cardName) el.cardName.textContent = it.name;
    if (el.cardType) el.cardType.textContent = `${it.slot} · ${it.subtype}`;
    if (el.cardRarity) {
      el.cardRarity.textContent = it.rarity.toUpperCase();
      el.cardRarity.className = 'rarity-tag rarity-' + it.rarity;
    }
    if (el.cardStr) el.cardStr.textContent = it.stats.STR;
    if (el.cardDex) el.cardDex.textContent = it.stats.DEX;
    if (el.cardAgi) el.cardAgi.textContent = it.stats.AGI;
    if (el.cardInt) el.cardInt.textContent = it.stats.INT;
    if (el.cardTotal) el.cardTotal.textContent = it.total;

    if (el.cardIconContainer && global.drawItemIconInto) {
      el.cardIconContainer.innerHTML = '';
      global.drawItemIconInto(el.cardIconContainer, it);
    }
  }

  // ------------------------------------
  // META RENDER (topbar labels etc.)
  // ------------------------------------
  function renderMeta(meta) {
    if (!meta) meta = {};
    const rollsLeft = meta.rollsLeft ?? 0;
    const echoXP = meta.echoXP ?? 0;
    const echoThreshold = meta.echoThreshold ?? 0;
    const collectionSize = meta.collectionSize ?? 0;
    const totalLegendary = meta.totalLegendary ?? 0;
    const streak = meta.streak ?? 0;
    const bestItemName = meta.bestItemName ?? '—';
    const echoLevel = meta.echoLevel ?? 0;
    const orbs = meta.orbs ?? 0;
// TOPBAR / ROLLS LABEL
  if (el.labelRollsLeft) {
    if (window.RF && RF.topbar && typeof RF.topbar.setRolls === 'function') {
      RF.topbar.setRolls(rollsLeft);
    } else {
      // fallback if topbar not wired yet
      el.labelRollsLeft.textContent = Math.round(rollsLeft);
    }
  }
    if (el.labelScrapHeat) {
      const xpDisp = Math.round(echoXP * 100) / 100;
      const thrDisp = Math.round(echoThreshold * 100) / 100;
      el.labelScrapHeat.textContent = `Echo ${Math.round(xpDisp)}/${thrDisp}`;
    }

    if (el.labelCollection) el.labelCollection.textContent = collectionSize;
    if (el.labelLegendaries) el.labelLegendaries.textContent = totalLegendary;
    if (el.labelStreak) el.labelStreak.textContent = streak;
    if (el.labelBest) el.labelBest.textContent = bestItemName;
    if (el.labelRank) el.labelRank.textContent = echoLevel;

    // keep top-card orb label in sync too
    if (el.labelOrbs) el.labelOrbs.textContent = orbs;
  }
  // ------------------------------------
  // TITLE SCREEN RENDER
  // ------------------------------------
  // ------------------------------------
  // TITLE SCREEN RENDER
  // ------------------------------------
function renderTitleScreen(opts) {
  if (!el.viewTitle) return;

  opts = opts || {};
  const metaState = RFNS.metaState || {};
  const duelStats = RFNS.duelStats || {};

  // -----------------------------
  // Buttons
  // -----------------------------
  const newRunBtn =
    d.getElementById('btn-title-start') ||
    el.btnTitleStart ||
    null;

  const continueBtn =
    d.getElementById('btn-title-continue') ||
    el.btnTitleContinue ||
    null;

  const clearBtn =
    d.getElementById('btn-title-clear-save') ||
    el.btnTitleClearSave ||
    null;

  // Save awareness: prefer explicit opts.hasSave, else ask RF.save
  let hasSave = false;
  if (typeof opts.hasSave === 'boolean') {
    hasSave = opts.hasSave;
  } else if (RFNS.save && typeof RFNS.save.hasSave === 'function') {
    hasSave = RFNS.save.hasSave();
  }

  if (newRunBtn) newRunBtn.classList.toggle('is-hidden', hasSave);
  if (continueBtn) continueBtn.classList.toggle('is-hidden', !hasSave);
  if (clearBtn) clearBtn.classList.toggle('is-hidden', !hasSave);

  // -----------------------------
  // Meta / Ascension state
  // -----------------------------
  const rawMetaTotal =
    typeof metaState.total === 'number' ? metaState.total : 0;

  const metaTotal =
    typeof opts.metaTotal === 'number'
      ? opts.metaTotal
      : rawMetaTotal;

  const rawBestDepth =
    typeof duelStats.bestDepthWin === 'number'
      ? duelStats.bestDepthWin
      : 0;

  const bestDepth =
    typeof opts.bestDepth === 'number'
      ? opts.bestDepth
      : rawBestDepth;

  const rawHasPrestiged = !!metaState.hasPrestiged;

  const hasPrestiged =
    typeof opts.hasPrestiged === 'boolean'
      ? opts.hasPrestiged
      : (rawHasPrestiged || metaTotal > 0);

  // Stats text
  if (el.titleBestDepth) el.titleBestDepth.textContent = bestDepth;
  if (el.titleMetaTotal) el.titleMetaTotal.textContent = metaTotal;

  // -----------------------------
  // Prestige / awakening hint
  // -----------------------------
  if (el.titlePrestigeHint) {
    const valNode = el.titlePrestigeHint.querySelector('.rf-title-status-value');
    if (valNode) {
      if (!hasPrestiged && best(Depth) < 25) {
        valNode.textContent = 'Unawakened';
      } else if (!hasPrestiged && bestDepth >= 25) {
        valNode.textContent = 'Ascension ready';
      } else {
        valNode.textContent = 'Ascended';
      }
    }
  }

  // -----------------------------
  // Copy blocks
  // -----------------------------
  if (el.titleCopyFirstRun)
    el.titleCopyFirstRun.classList.toggle('is-hidden', hasPrestiged);

  if (el.titleCopyPostPrestige)
    el.titleCopyPostPrestige.classList.toggle('is-hidden', !hasPrestiged);

  // -----------------------------
  // Ascension shop button
  // -----------------------------
  if (el.btnTitleMetashop)
    el.btnTitleMetashop.classList.toggle('is-hidden', !hasPrestiged);

  // -----------------------------
  // Kept relic card
  // -----------------------------
  let keptItem =
    opts.keptItem ||
    (RFNS.titleInventory && RFNS.titleInventory.getTakeLoadout
      ? (RFNS.titleInventory.getTakeLoadout()[1] || null)  // “primary” display = take slot 1 (weapon)
      : null) ||
    metaState.keptRelic ||
    null;


  if (el.titleKeptRelicWrap) {
    const showKept = !!(hasPrestiged && keptItem);
    el.titleKeptRelicWrap.classList.toggle('is-hidden', !showKept);

    if (showKept && keptItem) {
      if (el.titleKeptRelicName)
        el.titleKeptRelicName.textContent = keptItem.name || 'Bound relic';

      if (el.titleKeptRelicStats && keptItem.stats) {
        const s = keptItem.stats;
        el.titleKeptRelicStats.textContent =
          `STR ${s.STR} · DEX ${s.DEX} · AGI ${s.AGI} · INT ${s.INT}`;
      }

      if (el.titleKeptRelicCard) {
        const iconShell = el.titleKeptRelicCard.querySelector('.rf-title-kept-icon');
        if (iconShell) safeDrawItemIcon(iconShell, keptItem);
      }
    }
  }
}




  // ==========================================================
  // LOADOUT RENDER – wired to your new IDs
  // ==========================================================
  function renderLoadout(loadout, stats) {
    const ld = loadout || {};
    const w = ld.weapon || null;
    const a = ld.armor || null;
    const t1 = ld.trinket1 || null;
    const t2 = ld.trinket2 || null;

    const slots = [
      {
        item: w,
        nameId: 'loadout-weapon-name',
        iconId: 'loadout-weapon-icon',
        emptyLabel: 'Empty weapon slot'
      },
      {
        item: a,
        nameId: 'loadout-armor-name',
        iconId: 'loadout-armor-icon',
        emptyLabel: 'Empty armor slot'
      },
      {
        item: t1,
        nameId: 'loadout-trinket1-name',
        iconId: 'loadout-trinket1-icon',
        emptyLabel: 'Empty trinket slot'
      },
      {
        item: t2,
        nameId: 'loadout-trinket2-name',
        iconId: 'loadout-trinket2-icon',
        emptyLabel: 'Empty trinket slot'
      }
    ];

    slots.forEach(slot => {
      const nameEl = d.getElementById(slot.nameId);
      const iconShell = d.getElementById(slot.iconId);
      const item = slot.item;

      if (nameEl) {
        if (!item) {
          nameEl.textContent = slot.emptyLabel;
          nameEl.classList.add('slot-empty');
        } else {
          nameEl.textContent = item.name || 'Unknown relic';
          nameEl.classList.remove('slot-empty');
        }
      }

      safeDrawItemIcon(iconShell, item);
    });

    // Effective stats
    const s = stats || { STR: 0, DEX: 0, AGI: 0, INT: 0, total: 0 };
    const total =
      typeof s.total === 'number'
        ? s.total
        : (s.STR || 0) + (s.DEX || 0) + (s.AGI || 0) + (s.INT || 0);

    const setText = (id, value) => {
      const node = d.getElementById(id);
      if (node) node.textContent = Math.round(value || 0);
    };

    setText('loadout-str', s.STR);
    setText('loadout-dex', s.DEX);
    setText('loadout-agi', s.AGI);
    setText('loadout-int', s.INT);
    setText('loadout-total', total);

    // Prefer meta on this loadout, fall back to global
    const meta =
      (ld && ld.meta) ||
      (RFNS.loadout && RFNS.loadout.meta) ||
      null;

    if (meta) {
      renderLoadoutBonuses(meta);     // badges under Loadout panel
      renderEchoBonusBreakdown(meta); // block in Echo Vault
    } else {
      // Still clear the Loadout bonuses area so it isn't stuck
      const bonusZone = d.getElementById('loadout-bonus-zone');
      if (bonusZone) {
        bonusZone.innerHTML =
          '<span class="set-badge set-badge--empty">No set bonuses active.</span>';
      }
    }
  }

  // ------------------------------------
  // STASH RENDER (sort + filter inside)
  // ------------------------------------
  function sortAndFilterItems(items, sort, filter) {
    let list = Array.isArray(items) ? items.slice() : [];

    // filter
    if (filter && filter !== 'all') {
      list = list.filter(i => i.rarity === filter);
    }

    // sort
    if (sort === 'rarity') {
      const order = { legendary: 0, rare: 1, common: 2 };
      list.sort((a, b) => {
        const ra = order[a.rarity] ?? 99;
        const rb = order[b.rarity] ?? 99;
        if (ra !== rb) return ra - rb;
        return b.total - a.total;
      });
    } else if (sort === 'total') {
      list.sort((a, b) => b.total - a.total);
    } else if (sort === 'str') {
      list.sort((a, b) => b.stats.STR - a.stats.STR);
    } else {
      // newest (by createdAt ascending)
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }

    return list;
  }

  function renderStash(items, opts) {
    if (!el.stashList) return;

    const sort = (opts && opts.sort) || 'newest';
    const filter = (opts && opts.filter) || 'all';
    const onSelect =
      (opts && opts.onSelect) ||
      function () {};

    el.stashList.innerHTML = '';

    const sorted = sortAndFilterItems(items, sort, filter);
    for (const it of sorted) {
      const row = d.createElement('button');
      row.type = 'button';
      row.className = 'stash-row';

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

      row.addEventListener('click', () => {
        onSelect(it);
      });

      el.stashList.appendChild(row);

      if (global.drawItemIconInto) {
        global.drawItemIconInto(iconShell, it);
      }
    }
  }

  // ==========================================================
  // LOADOUT BONUS BADGES (sets + skills)
  // ==========================================================
  function renderLoadoutBonuses(meta) {
    const zone =
      d.getElementById('loadout-bonus-zone') ||
      el.loadoutBonusZone ||
      null;

    if (!zone) return;

    // No meta → show empty message
    if (!meta) {
      zone.innerHTML =
        '<span class="set-badge set-badge--empty">No set bonuses active.</span>';
      return;
    }

    const descs = meta.descriptions || [];
    let html = '';

    for (const dsc of descs) {
      let label = '';

      if (dsc.type === 'material') {
        label = `${dsc.material} ${dsc.pieces}p – ${dsc.desc}`;
      } else if (dsc.type === 'influence') {
        label = `${dsc.influence} ${dsc.pieces}p – ${dsc.desc}`;
      } else if (dsc.type === 'skill') {
        label = dsc.desc;
      }

      if (label) {
        html += `<span class="set-badge">${label}</span>`;
      }
    }

    if (!html) {
      html =
        '<span class="set-badge set-badge--empty">No set bonuses active.</span>';
    }

    zone.innerHTML = html;
  }

  // ==========================================================
  // ECHO VAULT BREAKDOWN BLOCK
  // ==========================================================
  function renderEchoBonusBreakdown(meta) {
    if (!meta) return;

    const echoZone =
      d.getElementById('echo-bonus-zone') || el.echoBonusZone || null;

    const listEl =
      d.getElementById('echo-bonus-list') ||
      (echoZone &&
        echoZone.querySelector('.echo-bonus-list'));

    if (!echoZone || !listEl) return;

    const descs = meta.descriptions || [];
    const cb = meta.combatBonus || {};

    // If nothing, show the empty message
    if (!descs.length && !cb.crit && !cb.dodge && !cb.dmgMult) {
      listEl.innerHTML = `
        <div class="echo-bonus-empty">
          No set bonuses active yet.
          <span class="sub">Equip matching relics to unlock set effects.</span>
        </div>`;
      return;
    }

    let html = '';

    const sections = [
      { key: 'material', title: 'Material sets' },
      { key: 'influence', title: 'Influence sets' },
      { key: 'skill', title: 'Skill effects' }
    ];

    for (const sec of sections) {
      const list = descs.filter(d => d.type === sec.key);
      if (!list.length) continue;

      html += `<div class="echo-section">
        <div class="echo-section-title">${sec.title}</div>`;

      for (const dsc of list) {
        if (sec.key === 'material') {
          html += `<div class="echo-line">
            <strong>${dsc.material} ${dsc.pieces}p</strong>
            <span class="echo-line-desc">${dsc.desc}</span>
          </div>`;
        } else if (sec.key === 'influence') {
          html += `<div class="echo-line">
            <strong>${dsc.influence} ${dsc.pieces}p</strong>
            <span class="echo-line-desc">${dsc.desc}</span>
          </div>`;
        } else {
          html += `<div class="echo-line">
            <span class="echo-line-desc">${dsc.desc}</span>
          </div>`;
        }
      }

      html += `</div>`;
    }

    // Combat stat summary
    html += `<div class="echo-section">
      <div class="echo-section-title">Combat modifiers</div>`;

    if (cb.crit) {
      html += `<div class="echo-line">
        <strong>Crit chance</strong>
        <span class="echo-line-desc">+${cb.crit}%</span>
      </div>`;
    }
    if (cb.dodge) {
      html += `<div class="echo-line">
        <strong>Dodge</strong>
        <span class="echo-line-desc">+${cb.dodge}%</span>
      </div>`;
    }
    if (cb.dmgMult) {
      html += `<div class="echo-line">
        <strong>Damage multiplier</strong>
        <span class="echo-line-desc">×${cb.dmgMult.toFixed(2)}</span>
      </div>`;
    }

    html += `</div>`;

    listEl.innerHTML = html;
  }

  // --------------------------------------------------
  // SKILLTREE TABS (Forge / Combat / Economy)
  // --------------------------------------------------
  function initSkilltreeTabs() {
    const tabs = d.querySelectorAll('.skilltree-tab');
    const branches = d.querySelectorAll('.skilltree-branch');
    if (!tabs.length || !branches.length) return;

    function activateBranch(branchKey) {
      // highlight tab
      tabs.forEach(tab => {
        const target = tab.getAttribute('data-branch-target');
        tab.classList.toggle('is-active', target === branchKey);
      });

      // show / hide branches (CSS media query only uses this on small screens)
      branches.forEach(branch => {
        const isMatch = branch.classList.contains(
          'skilltree-branch--' + branchKey
        );
        branch.classList.toggle('is-active', isMatch);
      });
    }

    tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        const target = tab.getAttribute('data-branch-target');
        if (!target) return;
        activateBranch(target);
      });
    });

    // Default to Forge on load
    activateBranch('forge');
  }


  // ==========================================================
  // RUN STATS MODAL (Current vs All-time)
  // ==========================================================
  let runStatsModalEl = null;

  function fmtInt(n) {
    const v = Number.isFinite(n) ? Math.floor(n) : 0;
    return v.toLocaleString();
  }

  function fmtTime(s) {
    const sec = Math.max(0, Math.floor(s || 0));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const ss = sec % 60;
    return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(ss).padStart(2,'0')}`;
  }

  function ensureRunStatsModal() {
    if (runStatsModalEl) return runStatsModalEl;

    const wrap = d.createElement('div');
    wrap.id = 'rf-runstats-modal';
    wrap.innerHTML = `
      <div class="rs-backdrop" data-rs-close="1"></div>
      <div class="rs-card" role="dialog" aria-modal="true">
        <div class="rs-top">
          <div>
            <div class="rs-title">Run Stats</div>
            <div class="rs-sub">Click the timer anytime. Runs = ascension → ascension.</div>
          </div>
          <button class="rs-close" data-rs-close="1">Close</button>
        </div>

        <div class="rs-tabs">
          <button class="rs-tab is-active" data-rs-tab="current">Current run</button>
          <button class="rs-tab" data-rs-tab="all">All-time</button>
        </div>

        <div class="rs-grid" id="rs-grid"></div>
      </div>
    `;

    d.body.appendChild(wrap);

    const close = () => { wrap.style.display = 'none'; };
    wrap.addEventListener('click', (e) => {
      const t = e.target;
      if (t && t.getAttribute && t.getAttribute('data-rs-close') === '1') close();
    });

    // Tab switching
    wrap.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-rs-tab]') : null;
      if (!btn) return;
      const tab = btn.getAttribute('data-rs-tab');
      setRunStatsModalTab(tab);
    });

    runStatsModalEl = wrap;
    return wrap;
  }

  let currentRunStatsTab = 'current';

  function setRunStatsModalTab(tab) {
    currentRunStatsTab = (tab === 'all') ? 'all' : 'current';
    if (!runStatsModalEl) return;

    const tabs = runStatsModalEl.querySelectorAll('[data-rs-tab]');
    tabs.forEach((b) => b.classList.toggle('is-active', b.getAttribute('data-rs-tab') === currentRunStatsTab));

    // Re-render using latest data
    if (RFNS.runStats && typeof RFNS.runStats.getViewModel === 'function') {
      renderRunStatsGrid(RFNS.runStats.getViewModel());
    }
  }

function renderRunStatsGrid(vm) {
  if (!runStatsModalEl) return;
  const grid = runStatsModalEl.querySelector('#rs-grid');
  if (!grid) return;

  const src =
    currentRunStatsTab === 'all'
      ? (vm.all || {})
      : (vm.current || {});

  const rows = [
    { key: 'time', label: 'Time', value: fmtTime(src.timeSec) },
    { key: 'runs', label: 'Runs', value: fmtInt(src.runs) },
    { key: 'depth', label: 'Deepest Win', value: fmtInt(src.bestDepth) },

    { key: 'duels', label: 'Duels', value: fmtInt(src.duels) },
    { key: 'wins', label: 'Wins', value: fmtInt(src.wins) },
    { key: 'losses', label: 'Losses', value: fmtInt(src.losses) },

    { key: 'rollsSpent', label: 'Rolls spent', value: fmtInt(src.rollsSpent) },
    { key: 'itemsRolled', label: 'Items rolled', value: fmtInt(src.itemsRolled) },
    { key: 'itemsScrapped', label: 'Items scrapped', value: fmtInt(src.itemsScrapped) },
    { key: 'legendaries', label: 'Legendaries', value: fmtInt(src.legendaries) }
  ];

  grid.innerHTML = rows
    .map(row => `
      <div class="rs-row" data-k="${row.key}">
        <div class="rs-k">${row.label}</div>
        <div class="rs-v">${row.value}</div>
      </div>
    `)
    .join('');
}


  function openRunStatsModal() {
    const wrap = ensureRunStatsModal();
    wrap.style.display = 'block';

    // Default to current each open (feels best)
    currentRunStatsTab = 'current';
    setRunStatsModalTab('current');

    if (RFNS.runStats && typeof RFNS.runStats.getViewModel === 'function') {
      renderRunStatsGrid(RFNS.runStats.getViewModel());
    }
  }






  // kick it once on load
  initSkilltreeTabs();

  // ------------------------------------
  // EXPORT
  // ------------------------------------
  RFNS.render = RFNS.render || {};
  RFNS.render.currentItem = renderCurrentItem;
  RFNS.render.meta = renderMeta;
  RFNS.render.stash = renderStash;
  RFNS.render.loadout = renderLoadout;
  RFNS.render.combat = renderCombat;
  RFNS.render.orbs = renderOrbs;
  RFNS.render.logOrb = logOrb;
  RFNS.render.title = renderTitleScreen; 
  RFNS.render.openRunStatsModal = openRunStatsModal;


})(window);
