  // rf-skilltree.js
  // Relic Foundry – Skill Tree system
  // Logic + DOM wiring; visuals driven by existing CSS.
  // Depends on: rf-echo.js for rank depth (via rf-game.js hooks)

  (function (global) {
    'use strict';

    const RFNS = global.RF || (global.RF = {});

    const NODE_ROLL_COST = 50;
    const RESPEC_ROLL_COST = 1000;

    // ------------------------------------
    // DEFINITIONS
    // ------------------------------------
    // Simple linear path per branch for now.
    // "freeRoot: true" = always active, no cost.
    const BRANCH_DEFS = [
      // =========================
      // FORGE – Orb specialization
      // =========================
      // Root
      {
        id: 'forge-core',
        branch: 'forge',
        label: 'Echo Forge Core',
        freeRoot: true,
        prereq: null,
        tier: 0,
        theme: 'baseline',
        effectKey: 'forge_core'
      },

      // Subtree A – Orb TYPES (material / aspect / shift)
      {
        id: 'forge-materia-1',
        branch: 'forge',
        label: 'Essence Shaper',
        freeRoot: false,
        prereq: 'forge-core',
        tier: 1,
        theme: 'orb-types',
        effectKey: 'forge_orb_type_material'
      },
      {
        id: 'forge-materia-2',
        branch: 'forge',
        label: 'Aspect Shaper',
        freeRoot: false,
        prereq: 'forge-materia-1',
        tier: 2,
        theme: 'orb-types',
        effectKey: 'forge_orb_type_influence'
      },
      {
        id: 'forge-conductor',
        branch: 'forge',
        label: 'Shift Architect',
        freeRoot: false,
        prereq: 'forge-materia-2',
        tier: 3,
        theme: 'orb-types',
        effectKey: 'forge_orb_type_shift'
      },

      // Subtree B – Orb INCOME (charge / scrap / bosses)
      {
        id: 'forge-elevate-1',
        branch: 'forge',
        label: 'Charge Conduit',
        freeRoot: false,
        prereq: 'forge-core',
        tier: 1,
        theme: 'orb-income',
        effectKey: 'forge_orb_income_charge'
      },
      {
        id: 'forge-elevate-2',
        branch: 'forge',
        label: 'Salvage Siphon',
        freeRoot: false,
        prereq: 'forge-elevate-1',
        tier: 2,
        theme: 'orb-income',
        effectKey: 'forge_orb_income_scrap'
      },
      {
        id: 'forge-echo-forge',
        branch: 'forge',
        label: 'Echo Miner',
        freeRoot: false,
        prereq: 'forge-elevate-2',
        tier: 3,
        theme: 'orb-income',
        effectKey: 'forge_orb_income_boss'
      },

      // Subtree C – Orb POWER (per-use strength / control)
      {
        id: 'forge-precision-1',
        branch: 'forge',
        label: 'Amplified Infusion',
        freeRoot: false,
        prereq: 'forge-core',
        tier: 1,
        theme: 'orb-power',
        effectKey: 'forge_orb_power_amp'
      },
      {
        id: 'forge-precision-2',
        branch: 'forge',
        label: 'Controlled Infusion',
        freeRoot: false,
        prereq: 'forge-precision-1',
        tier: 2,
        theme: 'orb-power',
        effectKey: 'forge_orb_power_control'
      },
      {
        id: 'forge-perfect',
        branch: 'forge',
        label: 'Perfect Infusion',
        freeRoot: false,
        prereq: 'forge-precision-2',
        tier: 3,
        theme: 'orb-power',
        effectKey: 'forge_orb_power_keystone'
      },

      // =========================
      // COMBAT – 3 subtrees
      // =========================

      // Root
      {
        id: 'combat-core',
        branch: 'combat',
        label: 'Echo Instinct',
        freeRoot: true,
        prereq: null,
        tier: 0,
        theme: 'baseline',
        effectKey: 'combat_core'
      },

      // SUBTREE A — Material Set Unlock Path
      {
        id: 'combat-material-1',
        branch: 'combat',
        label: 'Material Synergy I',
        freeRoot: false,
        prereq: 'combat-core',
        tier: 1,
        theme: 'material',
        effectKey: 'combat_material_1'
      },
      {
        id: 'combat-material-2',
        branch: 'combat',
        label: 'Material Synergy II',
        freeRoot: false,
        prereq: 'combat-material-1',
        tier: 2,
        theme: 'material',
        effectKey: 'combat_material_2'
      },
      {
        id: 'combat-material-3',
        branch: 'combat',
        label: 'Material Synergy III',
        freeRoot: false,
        prereq: 'combat-material-2',
        tier: 3,
        theme: 'material',
        effectKey: 'combat_material_3'
      },

      // SUBTREE B — Influence Set Unlock Path
      {
        id: 'combat-influence-1',
        branch: 'combat',
        label: 'Influence Attunement I',
        freeRoot: false,
        prereq: 'combat-core',
        tier: 1,
        theme: 'influence',
        effectKey: 'combat_influence_1'
      },
      {
        id: 'combat-influence-2',
        branch: 'combat',
        label: 'Influence Attunement II',
        freeRoot: false,
        prereq: 'combat-influence-1',
        tier: 2,
        theme: 'influence',
        effectKey: 'combat_influence_2'
      },
      {
        id: 'combat-influence-3',
        branch: 'combat',
        label: 'Influence Attunement III',
        freeRoot: false,
        prereq: 'combat-influence-2',
        tier: 3,
        theme: 'influence',
        effectKey: 'combat_influence_3'
      },

      // SUBTREE C — Set Specialist (Combat DPS/Echo Path)
      {
        id: 'combat-specialist-1',
        branch: 'combat',
        label: 'Resonant Set',
        freeRoot: false,
        prereq: 'combat-core',
        tier: 1,
        theme: 'specialist',
        effectKey: 'combat_specialist_1'
      },
      {
        id: 'combat-specialist-2',
        branch: 'combat',
        label: 'Archetype Focus',
        freeRoot: false,
        prereq: 'combat-specialist-1',
        tier: 2,
        theme: 'specialist',
        effectKey: 'combat_specialist_2'
      },
      {
        id: 'combat-specialist-3',
        branch: 'combat',
        label: 'Echo Archetype',
        freeRoot: false,
        prereq: 'combat-specialist-2',
        tier: 3,
        theme: 'specialist',
        effectKey: 'combat_specialist_3'
      },

      // =========================
      // ECONOMY – 3 paths
      // =========================
      // Root
      {
        id: 'eco-core',
        branch: 'economy',
        label: 'Foundation',
        freeRoot: true,
        prereq: null,
        tier: 0,
        theme: 'baseline',
        effectKey: 'eco_core'
      },

      // Rolls subtree: more rolls, safety valve
      {
        id: 'eco-rolls-1',
        branch: 'economy',
        label: 'Loaded Dice',
        freeRoot: false,
        prereq: 'eco-core',
        tier: 1,
        theme: 'rolls',
        effectKey: 'eco_rolls_1'
      },
      {
        id: 'eco-rolls-2',
        branch: 'economy',
        label: 'Deep Pockets',
        freeRoot: false,
        prereq: 'eco-rolls-1',
        tier: 2,
        theme: 'rolls',
        effectKey: 'eco_rolls_2'
      },
      {
        id: 'eco-rolls-keystone',
        branch: 'economy',
        label: 'Endless Stock',
        freeRoot: false,
        prereq: 'eco-rolls-2',
        tier: 3,
        theme: 'rolls',
        effectKey: 'eco_rolls_keystone'
      },

      // Scrap subtree: make trash worth something (but no loops)
      {
        id: 'eco-scrap-1',
        branch: 'economy',
        label: 'Scrap Savant',
        freeRoot: false,
        prereq: 'eco-core',
        tier: 1,
        theme: 'scrap',
        effectKey: 'eco_scrap_1'
      },
      {
        id: 'eco-scrap-2',
        branch: 'economy',
        label: 'Echo Salvage',
        freeRoot: false,
        prereq: 'eco-scrap-1',
        tier: 2,
        theme: 'scrap',
        effectKey: 'eco_scrap_2'
      },
      {
        id: 'eco-scrap-keystone',
        branch: 'economy',
        label: 'Total Reclaim',
        freeRoot: false,
        prereq: 'eco-scrap-2',
        tier: 3,
        theme: 'scrap',
        effectKey: 'eco_scrap_keystone'
      },

      // Store / Echo Wealth subtree: roll store mastery
      {
        id: 'eco-echo-1',
        branch: 'economy',
        label: 'Market License',
        freeRoot: false,
        prereq: 'eco-core',
        tier: 1,
        theme: 'wealth',
        effectKey: 'eco_echo_1'
      },
      {
        id: 'eco-echo-2',
        branch: 'economy',
        label: "Echo Collector's Permit",
        freeRoot: false,
        prereq: 'eco-echo-1',
        tier: 2,
        theme: 'wealth',
        effectKey: 'eco_echo_2'
      },
      {
        id: 'eco-echo-keystone',
        branch: 'economy',
        label: 'Celestial Contract',
        freeRoot: false,
        prereq: 'eco-echo-2',
        tier: 3,
        theme: 'wealth',
        effectKey: 'eco_echo_keystone'
      },
          // =========================
      // FORGE PARAGON – repeatable sink
      // =========================
      {
        id: 'forge-paragon',
        branch: 'forge',
        label: 'Overcharged Matrix',
        freeRoot: false,
        // You can change this if you later want stricter gating.
        prereq: 'forge-echo-forge',
        tier: 4,
        theme: 'paragon',
        effectKey: 'forge_paragon',
        isParagon: true
      },

      // =========================
      // COMBAT PARAGON – repeatable sink
      // =========================
      {
        id: 'combat-paragon',
        branch: 'combat',
        label: 'Echo Veteran',
        freeRoot: false,
        prereq: 'combat-specialist-3',
        tier: 4,
        theme: 'paragon',
        effectKey: 'combat_paragon',
        isParagon: true
      },

      // =========================
      // ECONOMY PARAGON – repeatable sink
      // =========================
      {
        id: 'eco-paragon',
        branch: 'economy',
        label: 'Quiet Patronage',
        freeRoot: false,
        prereq: 'eco-echo-keystone',
        tier: 4,
        theme: 'paragon',
        effectKey: 'eco_paragon',
        isParagon: true
      }

    ];

    // -------------------------------------------------
    // Effect descriptions for tooltips / previews
    // -------------------------------------------------
  const EFFECT_DESCRIPTIONS = {
      // FORGE branch
      forge_core:
        'Unlocks the Forge branch. Small global bonus (~+10% charge / ~+5% scrap/rolls).',

      forge_orb_type_material:
        "Infusion bias: pips are more likely to land on the item’s material-favored stat (STR, DEX, AGI, or INT). Grants +1 bonus pip per infusion.",
      forge_orb_type_influence:
        'Infusion bias: pips are more likely to land on the item’s influence-favored stat. Grants +1 bonus pip per infusion.', //swap these? v
      forge_orb_type_shift:
        'Infusion bias: extra weight toward the lowest stat on the item, helping to smooth out lopsided stats.',

      forge_orb_income_charge:
        'Increases orb charge +50%',
      forge_orb_income_scrap:
        'Increases orb charge gained from scrap +15%', //balance
      forge_orb_income_boss:
        'Bosses drop extra Echo Orbs and grant bonus orb charge scaled by boss depth.',

      forge_orb_power_amp:
        'Increases pips per infusion (base is 2; this adds +1 pip). Infusions are stronger.',
      forge_orb_power_control:
        'Infusion favors the highest stat and is less likely to hit the lowest stat.',
      forge_orb_power_keystone:
        'Keystone: grants bonus pips that scale with the item’s total infusion count (minimum +1 pip, +1 per 2 past infusions).',

      // COMBAT branch
      combat_core:
        'Passive: additive +2% damage mult, additive +1% crit chance and +5% Echo XP from duel wins.',

      combat_material_1: 'Grants +50% Material Synergy',
      combat_material_2: 'Grants an additional +50% Material Synergy.', //make sexier
      combat_material_3: 'Grants a final +50% Material Synergy.',

      combat_influence_1: 'Grants +50% Influence Synergy',
      combat_influence_2: 'Grants an additional +50% Influence Synergy.', //make sexier
      combat_influence_3: 'Grants a final +50% Influence Synergy.',

      combat_specialist_1:
        'Adds a +3% damage multiplier per *active* set and +50% Echo XP from duel wins.',
      combat_specialist_2:
        'Boosts DEX and INT by +20% (multiplicative) if an Influence Pair is equipped.', //todo check this
      combat_specialist_3:
        'Keystone: +1 guaranteed crit, +15% damage, +100% Echo XP from duels.',

      // ECONOMY branch
      eco_core:
        'Small global boost to scrap→rolls and scrap→charge conversion (~+10%).',

      eco_rolls_1: 'Scrap +30%',
      eco_rolls_2: 'Scrap +40% ',
      eco_rolls_keystone:
        'Keystone: Instantly gives you 300 rolls.',

      eco_scrap_1:
        'Improves scrap returns for higher-rarity items (rares and legendaries).',//todo check this
      eco_scrap_2:
        'Scrapping rare items gives +10%  more orb charge',
      eco_scrap_keystone:
        'Extra rolls and extra charge when clearing out junk in batches.',//todo check this

      eco_echo_1:
        'Orb charge gain (~+25%).',
      eco_echo_2:
        'Reduces orb infusion costs by 10%.',
      eco_echo_keystone:
        'Keystone: Charge gained from scrap by 2×, and converts 50% of scrap charge gain into Echo XP.',
    // =========================
      // PARAGON (repeatable) nodes
      // =========================
      forge_paragon:
        'Paragon (repeatable): each rank increases orb charge gained from all sources by +12%.',

      combat_paragon:
        'Paragon (repeatable): each rank increases Echo XP gained from combat victories by 1.2x.',

      eco_paragon:
        'Paragon (repeatable): each rank increases auto-roll speed by +2%'
    };

    const defsById = {};
    const freeRootIds = [];
    BRANCH_DEFS.forEach(def => {
      defsById[def.id] = def;
      if (def.freeRoot) freeRootIds.push(def.id);
    });

    // ------------------------------------
    // STATE
    // ------------------------------------
    const state = {
      lastDepthSeen: 0, // last rank depth we synced
      totalPointsEarned: 0, // sum of all rank-depth gains
      spentPoints: 0,
      unspentPoints: 0,
      nodes: {}, // id -> 'active'
      paragonRanks: {} // id -> rank (for isParagon nodes)
    };


    // initialize roots as active
    freeRootIds.forEach(id => {
      state.nodes[id] = 'active';
    });

    // config is provided by rf-game.js
    let config = {
      getRankDepth: null, // () => number
      getRolls: null, // () => number
      modifyRolls: null, // (delta:number) => void
      onChange: null // (state) => void
    };

    // ------------------------------------
    // DOM HOOKS
    // ------------------------------------
    const dom = {
      pointsEl: null,
      container: null,
      respecBtn: null,
      nodeButtons: new Map(), // id -> button

      // Skill info panel bits
      infoPanel: null,
      infoTitle: null,
      infoTags: null,
      infoBody: null,
      infoClose: null
    };

    let previewNodeId = null;

    // -------------------------------------------------
    // Tooltip augmentation – append effect text
    // -------------------------------------------------
    function augmentSkillTooltipsWithEffects() {
      if (!dom || !dom.nodeButtons) return;

      dom.nodeButtons.forEach((btn, id) => {
        const def = defsById[id];
        if (!def) return;

        const effectKey = def.effectKey;
        const effectDesc = effectKey ? EFFECT_DESCRIPTIONS[effectKey] : null;
        if (!effectDesc) return;

        // What the button already thinks its "base" title is
        const baseTitle =
          btn.dataset.baseTitle || btn.getAttribute('title') || def.label || id;

        btn.dataset.baseTitle = baseTitle;

        // If updateDom has already built a cost/status tooltip, keep that
        const existing = btn.getAttribute('title') || '';
        let costAndStatus = '';

        if (existing && existing !== baseTitle) {
          const parts = existing.split('\n\n');
          if (parts.length > 1) {
            costAndStatus = parts.slice(1).join('\n\n');
          }
        }

        const sections = [];
        if (baseTitle) sections.push(baseTitle);
        sections.push('Effect: ' + effectDesc);
        if (costAndStatus) sections.push(costAndStatus);

        btn.title = sections.join('\n\n');
      });
    }

    // -------------------------------------------------
    // Skill info helper: build preview payload
    // -------------------------------------------------
    function buildSkillInfo(id) {
      const def = defsById[id];
      if (!def) return null;

      const effectKey = def.effectKey;
      const effectDesc = effectKey ? EFFECT_DESCRIPTIONS[effectKey] : null;

      const tags = [];

      // branch tag
      if (def.branch === 'forge') tags.push('Forge');
      else if (def.branch === 'combat') tags.push('Combat');
      else if (def.branch === 'economy') tags.push('Economy');

      // theme tag -> nicer label
      if (def.theme) {
        const THEME_LABELS = {
          'orb-types': 'Orb Types',
          'orb-income': 'Orb Income',
          'orb-power': 'Orb Power',
          material: 'Materials',
          influence: 'Influence',
          specialist: 'Set Specialist',
          rolls: 'Rolls',
          scrap: 'Scrap',
          wealth: 'Orbcraft Store',
          baseline: 'Core',
          paragon: 'Paragon'
        };

        const themeLabel = THEME_LABELS[def.theme] || def.theme;
        tags.push(themeLabel);
      }

      // tier tag
      if (typeof def.tier === 'number') {
        tags.push(`Tier ${def.tier}`);
      }

      return {
        title: def.label || id,
        tags,
        description: effectDesc || 'Effect description coming soon.'
      };
    }

    function clearPreviewHighlight() {
      if (!dom.nodeButtons) return;
      dom.nodeButtons.forEach(btn => {
        btn.classList.remove('skill-node--preview');
      });
      previewNodeId = null;
    }

    function showSkillInfo(id) {
      if (!dom.infoPanel || !dom.infoBody) return;

      const info = buildSkillInfo(id);
      if (!info) return;

      // Fill content
      if (dom.infoTitle) {
        dom.infoTitle.textContent = info.title;
      }
      if (dom.infoTags) {
        dom.infoTags.textContent = info.tags.join(' • ');
      }
      dom.infoBody.textContent = info.description;

      // Highlight the node being previewed
      clearPreviewHighlight();
      const btn = dom.nodeButtons.get(id);
      if (btn) {
        btn.classList.add('skill-node--preview');
        previewNodeId = id;
      }

      dom.infoPanel.classList.add('is-visible');
      dom.infoPanel.setAttribute('aria-hidden', 'false');
    }

    function hideSkillInfo() {
      if (!dom.infoPanel) return;
      dom.infoPanel.classList.remove('is-visible');
      dom.infoPanel.setAttribute('aria-hidden', 'true');
      clearPreviewHighlight();
    }

    function initDom() {
      const d = global.document;
      if (!d) return;

      dom.pointsEl = d.getElementById('skill-points') || null;
      dom.container = d.getElementById('skilltree-container') || null;
      dom.respecBtn = d.getElementById('btn-skill-respec') || null;

      // Skill info panel bits
      dom.infoPanel = d.getElementById('skill-info') || null;
      dom.infoTitle = d.getElementById('skill-info-title') || null;
      dom.infoTags = d.getElementById('skill-info-tags') || null;
      dom.infoBody = d.getElementById('skill-info-body') || null;
      dom.infoClose = d.getElementById('skill-info-close') || null;

      dom.nodeButtons.clear();
      if (dom.container) {
        const nodes = dom.container.querySelectorAll('[data-skill-id]');
        nodes.forEach(btn => {
          const id = btn.getAttribute('data-skill-id');
          if (!id) return;
          dom.nodeButtons.set(id, btn);

          // Cache the original description once
          if (!btn.dataset.baseTitle) {
            btn.dataset.baseTitle = btn.getAttribute('title') || '';
          }
        });
      }

      // Wire node handlers (tap = buy, long-press = preview)
      dom.nodeButtons.forEach((btn, id) => {
        const LONG_PRESS_MS = 450;
        let pressTimer = null;
        let longPressFired = false;

        function startPress() {
          if (pressTimer) {
            global.clearTimeout(pressTimer);
          }
          longPressFired = false;

          pressTimer = global.setTimeout(() => {
            longPressFired = true;
            showSkillInfo(id);
          }, LONG_PRESS_MS);
        }

        function cancelPress() {
          if (pressTimer) {
            global.clearTimeout(pressTimer);
            pressTimer = null;
          }
        }

        // Pointer down: start long-press detection
        btn.addEventListener('mousedown', e => {
          if (e.button !== 0) return; // only left-click
          startPress();
        });
        btn.addEventListener(
          'touchstart',
          () => {
            startPress();
          },
          { passive: true }
        );

        // Pointer up / leave / cancel: stop timer
        ['mouseup', 'mouseleave', 'touchend', 'touchcancel'].forEach(ev => {
          btn.addEventListener(ev, () => {
            cancelPress();
          });
        });

        // Click = purchase, unless it was a long-press preview
        btn.addEventListener('click', () => {
          if (longPressFired) {
            longPressFired = false;
            return;
          }
          handleNodeClicked(id);
        });
      });

      // Respec button
      if (dom.respecBtn) {
        dom.respecBtn.addEventListener('click', () => {
          tryRespec();
        });
      }

      // Close skill info
      if (dom.infoClose) {
        dom.infoClose.addEventListener('click', () => {
          hideSkillInfo();
        });
      }

      updateDom();
    }

    function getNodeStatus(id) {
      const def = defsById[id];
      if (!def) return 'locked';

      if (state.nodes[id] === 'active') return 'active';

      // Lock if prereq not active
      if (def.prereq && state.nodes[def.prereq] !== 'active') {
        return 'locked';
      }

      // Available if prereqs met; UI may still block if no points/rolls.
      return 'available';
    }

    function updateDom() {
      const currentRolls =
        typeof config.getRolls === 'function' ? config.getRolls() : 0;

      // points label
      if (dom.pointsEl) {
        dom.pointsEl.textContent = String(state.unspentPoints);
      }

      // node visual + interactivity state
      dom.nodeButtons.forEach((btn, id) => {
        const def = defsById[id];
        const isParagon = def && def.isParagon;
        const rank = isParagon ? (state.paragonRanks[id] || 0) : 0;
        const status = getNodeStatus(id);

        // clear all state classes first
        btn.classList.remove(
          'skill-node--active',
          'skill-node--locked',
          'skill-node--cant-afford'
        );

        const baseTitle = btn.dataset.baseTitle || '';
        let tooltip = baseTitle;

        if (status === 'locked') {
          // prereq not met – visually locked, but still previewable
          btn.classList.add('skill-node--locked');
          btn.title = tooltip;

        } else {
          // active or available: can at least be previewed
          const isActive = state.nodes[id] === 'active';
          if (isActive) {
            btn.classList.add('skill-node--active');
          }

          const hasPoint = state.unspentPoints > 0;
          const hasRolls =
            !config.getRolls || currentRolls >= NODE_ROLL_COST;

          if (!hasPoint || !hasRolls) {
            // Can't afford, but still allow long-press preview
            btn.classList.add('skill-node--cant-afford');

            const reasons = [];
            if (!hasPoint) reasons.push('No skill points');
            if (!hasRolls) reasons.push(`Need ${NODE_ROLL_COST} rolls`);

            const costLine = reasons.join(' · ');
            tooltip = baseTitle ? `${baseTitle}\n\n${costLine}` : costLine;
          }

          // Paragon extra line
          if (isParagon && rank > 0) {
            const rankLine = `Current rank: ${rank}`;
            tooltip = tooltip ? `${tooltip}\n\n${rankLine}` : rankLine;
          }

          btn.title = tooltip;
        }

        // Rank pill text (only for paragon nodes)
        const rankEl = btn.querySelector('.skill-node-rank');
        if (rankEl) {
          rankEl.textContent = isParagon && rank > 0 ? `R${rank}` : '';
        }
      });

      // respec button remains gated by rolls
      if (dom.respecBtn) {
        const canRespec =
          state.spentPoints > 0 && currentRolls >= RESPEC_ROLL_COST;
        dom.respecBtn.disabled = !canRespec;
      }
    }


    // Wrap the original updateDom so effect text is always kept in sync
    const _updateDom = updateDom;
    updateDom = function () {
      _updateDom();
      augmentSkillTooltipsWithEffects();
    };

    // ------------------------------------
    // CORE LOGIC
    // ------------------------------------
    function emitChange() {
      updateDom();
      if (typeof config.onChange === 'function') {
        config.onChange(getState());
      }
    }

    function syncRankDepth() {
      if (typeof config.getRankDepth !== 'function') return;

      const depthRaw = config.getRankDepth();
      const depth = Number.isFinite(depthRaw) ? depthRaw : 0;

      if (depth <= state.lastDepthSeen) return;

      const gained = depth - state.lastDepthSeen;
      state.lastDepthSeen = depth;
      state.totalPointsEarned += gained;
      state.unspentPoints += gained;

      emitChange();
    }

    function canAffordNode() {
      if (state.unspentPoints <= 0) return { ok: false, reason: 'no-points' };
      if (typeof config.getRolls !== 'function') return { ok: true };
      const rolls = config.getRolls();
      if (rolls < NODE_ROLL_COST) return { ok: false, reason: 'no-rolls' };
      return { ok: true };
    }

    function tryPurchaseNode(id) {
      const def = defsById[id];
      if (!def) return { ok: false, reason: 'invalid' };

      // free roots are always active; cannot purchase
      if (def.freeRoot) {
        return { ok: false, reason: 'root' };
      }

      // already active
      if (state.nodes[id] === 'active' && !def.isParagon) {
        // Normal nodes can only be bought once
        return { ok: false, reason: 'already' };
      }

      // prereq check
      if (def.prereq && state.nodes[def.prereq] !== 'active') {
        return { ok: false, reason: 'prereq' };
      }

      const afford = canAffordNode();
      if (!afford.ok) return afford;

      // spend rolls
      if (typeof config.modifyRolls === 'function') {
        config.modifyRolls(-NODE_ROLL_COST);
      }

      // spend a point
      state.unspentPoints = Math.max(0, state.unspentPoints - 1);
      state.spentPoints += 1;

      // activate node
      state.nodes[id] = 'active';

      // increment paragon rank if applicable
      if (def.isParagon) {
        const current = state.paragonRanks[id] || 0;
        state.paragonRanks[id] = current + 1;
      }


      emitChange();
      return { ok: true };
    }

    function handleNodeClicked(id) {
      const status = getNodeStatus(id);

      if (status === 'locked') {
        // Locked: do nothing (tooltip explains why)
        return;
      }

      const result = tryPurchaseNode(id);
      if (!result.ok) {
        // hook up toast here later if you want
        // console.log('Skill purchase failed:', id, result.reason);
      }
    }

    function tryRespec() {
      if (state.spentPoints <= 0) return { ok: false, reason: 'no-spent' };

      if (
        typeof config.getRolls === 'function' &&
        typeof config.modifyRolls === 'function'
      ) {
        const rolls = config.getRolls();
        if (rolls < RESPEC_ROLL_COST) {
          return { ok: false, reason: 'no-rolls' };
          }
        config.modifyRolls(-RESPEC_ROLL_COST);
      }

      // Reset all non-root nodes
      state.nodes = {};
      freeRootIds.forEach(id => {
        state.nodes[id] = 'active';
      });
      state.paragonRanks = {};

      // All earned points become unspent again
      state.spentPoints = 0;
      state.unspentPoints = state.totalPointsEarned;

      emitChange();
      return { ok: true };
    }

    // ------------------------------------
    // EFFECTS VIEW (new)
    // ------------------------------------
    // Returns a flat map of effectKey -> value for all active nodes.
    // Normal nodes set effectKey -> true.
    // Paragon nodes set effectKey -> rank (number).
    function computeActiveEffects() {
      const effects = {};
      BRANCH_DEFS.forEach(def => {
        if (!def.effectKey) return;
        if (state.nodes[def.id] !== 'active') return;

        if (def.isParagon) {
          const rank = state.paragonRanks[def.id] || 0;
          if (rank > 0) {
            effects[def.effectKey] = rank;
          }
        } else {
          effects[def.effectKey] = true;
        }
      });
      return effects;
    }


    function getState() {
      const activeEffects = computeActiveEffects();

      return {
        lastDepthSeen: state.lastDepthSeen,
        totalPointsEarned: state.totalPointsEarned,
        spentPoints: state.spentPoints,
        unspentPoints: state.unspentPoints,
        nodes: { ...state.nodes },
        activeEffects
      };
    }

    // ------------------------------------
    // PUBLIC API
    // ------------------------------------
  // ------------------------------------
    // PUBLIC API
    // ------------------------------------
    // ------------------------------------
// SAVE / LOAD (Echo/Orbs-style)
// ------------------------------------
// ------------------------------------
// SAVE / LOAD (Echo/Orbs-style)
// ------------------------------------
function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

// Canonical save export
// NOTE: We intentionally embed paragon ranks inside `nodes`
// so gameCore can persist them without needing new keys.
function toSave() {
  const nodesOut = { ...(state.nodes || {}) };

  // Embed paragon rank into node entries (safe smuggle)
  BRANCH_DEFS.forEach(def => {
    if (!def.isParagon) return;

    const rank = state.paragonRanks?.[def.id] || 0;
    const isActive = state.nodes?.[def.id] === 'active';

    if (isActive && rank > 0) {
      nodesOut[def.id] = { status: 'active', rank };
    }
  });

  return {
    // these may be stripped by gameCore, but harmless to include
    lastDepthSeen: state.lastDepthSeen,
    totalPointsEarned: state.totalPointsEarned,
    spentPoints: state.spentPoints,
    unspentPoints: state.unspentPoints,

    nodes: nodesOut,
    paragonRanks: { ...(state.paragonRanks || {}) }
  };
}

// Accept BOTH shapes:
// A) our internal toSave() output
// B) your gameCore normalized shape
function fromSave(data) {
  if (!data || typeof data !== 'object') return;

  const totalPointsEarned =
    Number.isFinite(data.totalPointsEarned) ? data.totalPointsEarned : 0;

  const spentPoints =
    Number.isFinite(data.spentPoints) ? data.spentPoints : 0;

  const unspentPoints =
    Number.isFinite(data.unspentPoints)
      ? data.unspentPoints
      : Math.max(0, totalPointsEarned - spentPoints);

  // ✅ critical anti-double-award fix
  const lastDepthSeen =
    Number.isFinite(data.lastDepthSeen)
      ? data.lastDepthSeen
      : totalPointsEarned;

  const nodesIn = isPlainObject(data.nodes) ? data.nodes : {};

  // Reset before applying
  state.lastDepthSeen = lastDepthSeen;
  state.totalPointsEarned = totalPointsEarned;
  state.spentPoints = spentPoints;
  state.unspentPoints = unspentPoints;

  state.nodes = {};
  state.paragonRanks = {};

  // Decode nodes:
  // - string "active"
  // - or object {status:"active", rank:n}
  Object.keys(nodesIn).forEach(id => {
    const v = nodesIn[id];

    if (v === 'active') {
      state.nodes[id] = 'active';
      return;
    }

    if (isPlainObject(v)) {
      const status = v.status || (v.active ? 'active' : null);
      if (status === 'active') state.nodes[id] = 'active';

      const rankRaw = v.rank ?? v.r;
      const rank = Number.isFinite(rankRaw) ? rankRaw : Number(rankRaw);
      if (Number.isFinite(rank) && rank > 0) {
        state.paragonRanks[id] = rank;
      }
    }
  });

  // Always enforce free roots
  freeRootIds.forEach(id => {
    state.nodes[id] = 'active';
  });

  emitChange();
}

// Aliases so your gameCore load chain works no matter what it calls
function applyState(data) { fromSave(data); }
function restore(data) { fromSave(data); }





const api = {
  init(options) {
    config = Object.assign({}, config, options || {});
    initDom();
    emitChange();
  },
  syncRankDepth,

  // ✅ Save/Load
  toSave,
  fromSave,
  applyState,
  restore,

  tryPurchaseNode,
  tryRespec,
  getState
};

    api.onRollsChanged = function () {
      updateDom();
    };

    function hardResetSkilltree() {
    // Reset all state to fresh-run defaults
    state.lastDepthSeen = 0;
    state.totalPointsEarned = 0;
    state.spentPoints = 0;
    state.unspentPoints = 0;

    // Reset nodes
    state.nodes = {};
    freeRootIds.forEach(id => {
      state.nodes[id] = 'active';
    });

    // Reset paragon ranks
    state.paragonRanks = {};
  }


    RFNS.skilltree = api;
    api.hardReset = hardResetSkilltree;

  })(window);
