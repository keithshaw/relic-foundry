// helpers/rf-tuning-ui.js
// Relic Foundry – tuning slider UI
// Depends on:
//  - RF.el from rf-dom.js
//  - RF.tuning from rf-game.js (numeric dials)

(function (global) {
  'use strict';

  const RFNS = (global.RF = global.RF || {});

  function clamp(v, min, max) {
    if (v < min) return min;
    if (v > max) return max;
    return v;
  }

  function initTuningUI() {
    const el = RFNS.el || {};
    const tuning = RFNS.tuning || {};
    if (!el || !tuning) return;

    // Helper: bind an <input> to tuning[key], with optional label span
    const bindDial = (inputEl, key, options) => {
      if (!inputEl || !key) return;
      const opts = options || {};
      const min = typeof opts.min === 'number' ? opts.min : 0;
      const max = typeof opts.max === 'number' ? opts.max : 10;
      const step = typeof opts.step === 'number' ? opts.step : 0.1;
      const decimals =
        typeof opts.decimals === 'number' ? opts.decimals : 2;
      const labelEl = opts.labelEl || null;

      if (inputEl.tagName === 'INPUT') {
        if (!inputEl.hasAttribute('min')) inputEl.min = String(min);
        if (!inputEl.hasAttribute('max')) inputEl.max = String(max);
        if (!inputEl.hasAttribute('step')) inputEl.step = String(step);
      }

      const current = tuning[key];
      if (typeof current === 'number') {
        inputEl.value = String(current);
      }

      const updateLabel = () => {
        if (!labelEl) return;
        const v = tuning[key];
        if (typeof v === 'number') {
          labelEl.textContent = v.toFixed(decimals);
        }
      };

      updateLabel();

      inputEl.addEventListener('input', () => {
        let v = parseFloat(inputEl.value);
        if (Number.isNaN(v)) {
          // Fall back to current tuning value or min
          v =
            typeof tuning[key] === 'number'
              ? tuning[key]
              : min;
        }
        v = clamp(v, min, max);
        tuning[key] = v;
        updateLabel();
      });
    };

    // ---- Bind all your dev dials ----

    bindDial(el.dialLootStatMult, 'lootStatMult', {
      min: 0.25,
      max: 5,
      step: 0.05,
      decimals: 2,
      labelEl: el.dialLootStatMultValue
    });

    bindDial(el.dialOrbChargePerRoll, 'orbChargePerRoll', {
      min: 0,
      max: 1,
      step: 0.01,
      decimals: 2,
      labelEl: el.dialOrbChargePerRollValue
    });

    bindDial(el.dialScrapRollsPerItem, 'scrapRollsPerItem', {
      min: 0,
      max: 10,
      step: 1,
      decimals: 0,
      labelEl: el.dialScrapRollsPerItemValue
    });

    bindDial(el.dialEchoXpCombatMult, 'echoXpFromCombatMult', {
      min: 0,
      max: 10,
      step: 0.25,
      decimals: 2,
      labelEl: el.dialEchoXpCombatMultValue
    });

    bindDial(el.dialEchoXpScrapMult, 'echoXpFromScrapMult', {
      min: 0,
      max: 10,
      step: 0.25,
      decimals: 2,
      labelEl: el.dialEchoXpScrapMultValue
    });

    bindDial(el.dialDuelDifficulty, 'duelDifficulty', {
      min: 0.25,
      max: 5,
      step: 0.25,
      decimals: 2,
      labelEl: el.dialDuelDifficultyValue
    });

    bindDial(el.dialAutoRollDelayMs, 'autoRollDelayMs', {
      min: 40,
      max: 1000,
      step: 20,
      decimals: 0,
      labelEl: el.dialAutoRollDelayMsValue
    });
  }

  RFNS.tuningUI = {
    init: initTuningUI
  };
})(window);
