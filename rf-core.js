// rf-core.js
// Core helpers & shared utilities for Relic Foundry

(function (global) {
  const RF = global.RF || (global.RF = {});

  // ------------------------------------
  // RNG HELPERS (per-item seeded)
  // ------------------------------------
  function mulberry32(a) {
    return function () {
      let t = (a += 0x6D2B79F5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeSeedFromString(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
      h = (h * 31 + str.charCodeAt(i)) | 0;
    }
    return (h >>> 0) || Math.floor(Math.random() * 0xffffffff);
  }

  // per-item deterministic RNG based on id/name/stats
function getItemIconRng(item) {
  if (!item) return mulberry32(0);

  // ✅ if we have a persisted seed, use it and do NOT overwrite it
  const persisted = item.iconSeed ?? item._iconSeed;
  if (persisted != null) {
    item._iconSeed = (persisted >>> 0);
    return mulberry32(item._iconSeed);
  }

  if (!item._iconSeed) {
    const base = item.id || item.name || JSON.stringify(item.stats || {}) || 'relic';
    item._iconSeed = makeSeedFromString(base);
  }
  return mulberry32(item._iconSeed);
}


  // ------------------------------------
  // GENERIC UTILS
  // ------------------------------------
  function randChoice(arr) {
    if (!arr || !arr.length) return null;
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  // ------------------------------------
  // COLOR HELPERS
  // ------------------------------------
  function shadeHexColor(hex, percent) {
    // percent: -1..1
    let safeHex = typeof hex === 'string' ? hex : '#000000';
    let c = safeHex.replace('#', '');
    if (c.length === 3) {
      c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    }
    const num = parseInt(c, 16);
    if (Number.isNaN(num)) return '#000000';

    let r = (num >> 16) & 255;
    let g = (num >> 8) & 255;
    let b = num & 255;
    const p = Number.isFinite(percent) ? percent : 0;
    const amt = Math.round(255 * clamp(p, -1, 1));

    r = clamp(r + amt, 0, 255);
    g = clamp(g + amt, 0, 255);
    b = clamp(b + amt, 0, 255);

    return (
      '#' +
      ((1 << 24) + (r << 16) + (g << 8) + b)
        .toString(16)
        .slice(1)
    );
  }

  // deterministic tint using RNG
  function tintHexColor(hex, variance, rng) {
    let c = typeof hex === 'string' ? hex : '#ffffff';
    c = c.replace('#', '');
    if (c.length === 3) {
      c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    }
    const num = parseInt(c, 16);
    if (Number.isNaN(num)) return '#ffffff';

    let r = (num >> 16) & 255;
    let g = (num >> 8) & 255;
    let b = num & 255;

    const v = Number.isFinite(variance) ? variance : 0;
    const factor = 1 + (rng() * 2 - 1) * clamp(v, 0, 0.9);

    r = clamp(Math.round(r * factor), 0, 255);
    g = clamp(Math.round(g * factor), 0, 255);
    b = clamp(b * factor, 0, 255);

    return (
      '#' +
      ((1 << 24) + (r << 16) + (g << 8) + b)
        .toString(16)
        .slice(1)
    );
  }

  function safeShade(hex, percent) {
    try {
      return shadeHexColor(hex, percent);
    } catch (e) {
      console.warn('shade fail', hex, percent, e);
      return '#000000';
    }
  }

  // ------------------------------------
  // EXPORTS (RF namespace)
  // ------------------------------------
  RF.mulberry32 = mulberry32;
  RF.makeSeedFromString = makeSeedFromString;
  RF.getItemIconRng = getItemIconRng;

  RF.randChoice = randChoice;
  RF.randInt = randInt;
  RF.clamp = clamp;

  RF.shadeHexColor = shadeHexColor;
  RF.tintHexColor = tintHexColor;
  RF.safeShade = safeShade;

  // ------------------------------------
  // GLOBAL ALIASES (for legacy / direct-use scripts)
  // rf-game.js currently calls randInt/clamp directly.
  // ------------------------------------
  if (typeof global.randInt !== 'function') {
    global.randInt = randInt;
  }
  if (typeof global.clamp !== 'function') {
    global.clamp = clamp;
  }
  if (typeof global.shadeHexColor !== 'function') {
    global.shadeHexColor = shadeHexColor;
  }
  if (typeof global.tintHexColor !== 'function') {
    global.tintHexColor = tintHexColor;
  }
  if (typeof global.safeShade !== 'function') {
    global.safeShade = safeShade;
  }
})(window);
