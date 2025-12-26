// rf-icons.js
// Icon rendering for Relic Foundry
// Uses RF namespace from rf-core.js

(function (global) {
  'use strict';

  const RF = global.RF || (global.RF = {});

  const {
    clamp = (v, min, max) => (v < min ? min : v > max ? max : v),
    safeShade = (hex, percent) => {
      try {
        return RF.shadeHexColor
          ? RF.shadeHexColor(hex, percent)
          : hex;
      } catch (e) {
        console.warn('shade fail', hex, percent, e);
        return '#000000';
      }
    },
    tintHexColor = (hex, variance, rng) =>
      RF.tintHexColor
        ? RF.tintHexColor(hex, variance, rng)
        : hex,
    getItemIconRng = RF.getItemIconRng || function () {
      // fallback RNG
      let s = 1234567;
      return function () {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 0xffffffff;
      };
    }
  } = RF;

  // ------------------------------------
  // ICON DIALS – tweakable
  // ------------------------------------
  const ICON_DIALS = {
    BASE_SIZE: 8,
    SCALE: 8,
    BACKDROP_RADIUS: 4,
    BACKDROP_ALPHA: 0.8,
    GLOW_ALPHA: 0.5,
    INNER_GLOW_STRENGTH: 0.45,
    BORDER_THICKNESS: 1,
    PATCH_BORDER_THICKNESS: 1,
    PATCH_COUNT_MIN: 0,
    PATCH_COUNT_MAX: 30,
    PATCH_SPREAD_CHANCE: 0,
    PATCH_CONTRAST: 0.19,
    NOISE_CHANCE: 0.1,
    NOISE_SIZE_FRAC: 0.5,
    BACK_PATCH_COUNT_MIN: 0,
    BACK_PATCH_COUNT_MAX: 6,
    BACK_PATCH_ALPHA: 0.1,
    BACK_PATCH_CONTRAST: 0.85,
    BACK_PATCH_MIN_SIZE: 0.18,
    BACK_PATCH_MAX_SIZE: 0.59,
    MATERIAL_TINT_VARIANCE: 0.5
  };

  // ------------------------------------
  // PATTERNS
  // ------------------------------------
  const ICON_PATTERNS = {
    // WEAPONS
    sword: [
      '...XX...',
      '...XX...',
      '...XX...',
      '...XX...',
      '...XX...',
      '..XXXX..',
      '...XX...',
      '...XX...'
    ],
    axe: [
      '..XXXX..',
      '.XXXXX..',
      '.XXXXX..',
      '..XXXX..',
      '..X.XX..',
      '..X..X..',
      '..X.....',
      '..X.....'
    ],
    bow: [
      '.XX.....',
      '..XXX...',
      '...XXX..',
      '...XX...',
      '...XX...',
      '...XXX..',
      '..XXX...',
      '.XX.....'
    ],
    staff: [
      '..XXX...',
      '.X...X..',
      '..X.X...',
      '...X....',
      '...X....',
      '...X....',
      '...X....',
      '...X....'
    ],
    dagger: [
      '...X....',
      '...XX..',
      '...XX...',
      '...XX...',
      '...XX...',
      '..XXXX..',
      '...XX...',
      '...XX...'
    ],
    greatsword: [
      '...XX...',
      '..XXXX..',
      '..XXXX..',
      '..XXXX..',
      '..XXXX..',
      '.XXXXXX.',
      '...XX...',
      '...XX...'
    ],
    hammer: [
      '.XXXXXX.',
      'XXXXXXXX',
      'XXXXXXXX',
      '.XXXXXX.',
      '...XX...',
      '...XX...',
      '...XX...',
      '...XX...'
    ],

    // ARMOR
    helm: [
      '.XXXXXX.',
      'XXXXXXXX',
      'XX....XX',
      'XXXXXXXX',
      'XXXXXXXX',
      'XXX..XXX',
      '.XXXXXX.',
      '...XX...'
    ],
    mail: [
      '..XXXX..',
      'XXXXXXXX',
      'XXXXXXXX',
      'XXXXXXXX',
      'XXXXXXXX',
      'XXXXXXXX',
      'X.XXXX.X',
      'X.XXXX.X'
    ],
    plate: [
      '..XXXX..',
      'XXXXXXXX',
      'XXXXXXXX',
      'XXXXXXXX',
      'XXXXXXXX',
      'XXXXXXXX',
      'XXXXXXXX',
      'X.XXXX.X'
    ],
    boots: [
      'XXXXX...',
      'XXXXX...',
      '.XXX....',
      '.XXX....',
      '.XXX....',
      '.XXXXXX.',
      '.XXXXXXX',
      '.XXXXXXX'
    ],
    cloak: [
      '...XX...',
      '..XXXX..',
      '.XXXXXX.',
      '.XXXXXX.',
      '.XXXXXX.',
      '.XXXXXX.',
      '.XXXXXX.',
      '.XXXXXX.'
    ],
    shield: [
      '..XXXX..',
      '.XXXXXX.',
      '.XXXXXX.',
      '.XXXXXX.',
      '.XXXXXX.',
      '.XXXXXX.',
      '.XXXXXX.',
      '..XXXX..'
    ],
    crown: [
      'X...X..X',
      'X..XX..X',
      'XXXXXX.X',
      'XXXXXXXX',
      'XXXXXXXX',
      'XXXXXXXX',
      'XXXXXXXX',
      '........'
    ],

    // TRINKETS
    ring: [
      '..XXXX..',
      '.XX..XX.',
      'XX....XX',
      'XX....XX',
      'XX....XX',
      'XX....XX',
      '.XX..XX.',
      '..XXXX..'
    ],
    token: [
      '........',
      '.XXXXXX.',
      '.XXXXXX.',
      '.XX..XX.',
      '.XX..XX.',
      '.XXXXXX.',
      '.XXXXXX.',
      '.........'
    ],
    sigil: [
      '..XXXX..',
      '.X.XX.X.',
      'X.X..X.X',
      'X..XX..X',
      'X..XX..X',
      'X.X..X.X',
      '.X.XX.X.',
      '..XXXX..'
    ],
    charm: [
      '........',
      '.XX..XX.',
      '..XXXX..',
      '...XX...',
      '...XX...',
      '..XXXX..',
      '.XX..XX.',
      '........'
    ],
    amulet: [
      'X......X',
      '.X....X.',
      '..XXXX..',
      '.XX..XX.',
      'XX.XX.XX',
      'XX.XX.XX',
      '.XX..XX.',
      '..XXXX..'
      
    ],
    brooch: [
      '...XX...',
      '..XXXX..',
      '.XX..XX.',
      '.XXXXXX.',
      '.XX..XX.',
      '..XXXX..',
      '...XX...',
      '........'
    ],
    idol: [
      '..XXXX..',
      '.XXXXXX.',
      '.X.XX.X.',
      '.XXXXXX.',
      '.XX..XX.',
      '.XXXXXX.',
      '..XXXX..',
      '..XXXX..'
    ],
    orb: [
      '........',
      '........',
      '..XXXX..',
      '.XXXXXX.',
      '.XXXXXX.',
      '.XXXXXX.',
      '..XXXX..',
      '........'
    ]
  };

  const DEFAULT_PATTERN_KEY = 'token';

  const RARITY_COLORS = {
    common: '#9CA3AF',
    rare: '#38BDF8',
    legendary: '#FBBF24'
  };

  const ELEMENT_COLORS = {
    Ash: '#F97373',
    Stone: '#A3A3A3',
    Frost: '#7DD3FC',
    Gale: '#4ADE80',
    Storm: '#C4B5FD',
    Sun: '#FACC15',
    Night: '#F472B6',
    Iron: '#93C5FD'
  };
  // ------------------------------------
  // HELLFORGE MARK PALETTES (optional)
  // ------------------------------------
// ------------------------------------
// HELLFORGE MARK PALETTES + DIALS
// ------------------------------------
const FORGE_MARKS = {
  dials: {
    luckyTint: 0.28,
    luckyRing: 0.16,

    scorchedWash: 0.26,
    emberSpecks: 16,
    emberAlpha: 0.42,
    burnRing: 0.18,

    // ✅ new
    fractureAlpha: 0.55,
    fractureGlow: 0.22,

    resonantAlpha: 0.30,
    resonantRings: 3,

    polarizedAlpha: 0.22,
    polarizedSplitHard: 0.14
  },

  lucky: { a: '#FFD08A', b: '#FF9A2E', c: '#7A2B12' },

  scorched: { soot0: '#0A0506', soot1: '#1A0B08', soot2: '#3A1410', ember: '#FF4A2A' },

  // ✅ new palettes
  fractured: { crack: '#D7B8FF', glow: '#7DF0FF', dark: '#16071F' },
  resonant:  { a: '#7DF0FF', b: '#9D6BFF', c: '#0B1226' },
  polarized: { pos: '#7DF0FF', neg: '#FF4F6A', mid: '#0B1226' }
};

function getForgeFlags(item) {
  const top = item || {};
  const fl  = item?.flags || {};

  const has = (k) => !!(top[k] || fl[k]);

  return {
    lucky:      has('hfLucky'),
    scorched:   has('hfScorched'),
    fractured:  has('hfFractured'),
    resonant:   has('hfResonant'),
    polarized:  has('hfPolarized')
  };
}




  function getPatternKeyForItem(item) {
    if (!item) return DEFAULT_PATTERN_KEY;
    if (item.slot === 'weapon') {
      return ICON_PATTERNS[item.subtype] ? item.subtype : 'sword';
    }
    if (item.slot === 'armor') {
      return ICON_PATTERNS[item.subtype] ? item.subtype : 'plate';
    }
    if (item.slot === 'trinket') {
      return ICON_PATTERNS[item.subtype] ? item.subtype : 'token';
    }
    return DEFAULT_PATTERN_KEY;
  }

  function getIconColorsForItem(item, rng) {
    const rarityKey = (item && item.rarity) || 'common';
    const elementKey = item && item.element;

    const rarityColor = RARITY_COLORS[rarityKey] || RARITY_COLORS.common;
    const elementColor =
      (elementKey && ELEMENT_COLORS[elementKey]) || '#60A5FA';

    const materialCore = tintHexColor(
      elementColor,
      ICON_DIALS.MATERIAL_TINT_VARIANCE,
      rng
    );

    const outline = safeShade(materialCore, -0.35);
    const patch = safeShade(materialCore, ICON_DIALS.PATCH_CONTRAST);

    const bgBase = safeShade(rarityColor, -0.35);
    const bgAccent = safeShade(rarityColor, 0.2);

    return {
      outline,
      core: materialCore,
      patch,
      bgBase,
      bgAccent
    };
  }

  function computePatchCells(filledCells, rng) {
    const {
      PATCH_COUNT_MIN,
      PATCH_COUNT_MAX,
      PATCH_SPREAD_CHANCE,
      BASE_SIZE
    } = ICON_DIALS;

    const patches = new Set();
    if (!filledCells || !filledCells.length) return patches;

    const count =
      Math.floor(
        rng() * (PATCH_COUNT_MAX - PATCH_COUNT_MIN + 1)
      ) + PATCH_COUNT_MIN;

    const key = (x, y) => `${x},${y}`;

    for (let i = 0; i < count; i++) {
      const seed =
        filledCells[Math.floor(rng() * filledCells.length)];
      if (!seed) continue;

      patches.add(key(seed.x, seed.y));

      const neighbors = [
        { x: seed.x + 1, y: seed.y },
        { x: seed.x - 1, y: seed.y },
        { x: seed.x, y: seed.y + 1 },
        { x: seed.x, y: seed.y - 1 }
      ];
      neighbors.forEach(n => {
        if (
          n.x >= 0 &&
          n.x < BASE_SIZE &&
          n.y >= 0 &&
          n.y < BASE_SIZE
        ) {
          if (rng() < PATCH_SPREAD_CHANCE) {
            patches.add(key(n.x, n.y));
          }
        }
      });
    }

    return patches;
  }

  function drawBackground(ctx, size, colors) {
    const {
      BACKDROP_RADIUS,
      BACKDROP_ALPHA,
      GLOW_ALPHA,
      INNER_GLOW_STRENGTH
    } = ICON_DIALS;

    if (!ctx) return;

    const r = clamp(BACKDROP_RADIUS, 0, size / 2);

    ctx.save();
    ctx.fillStyle = `rgba(15,23,42,${BACKDROP_ALPHA})`;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(size - r, 0);
    ctx.quadraticCurveTo(size, 0, size, r);
    ctx.lineTo(size, size - r);
    ctx.quadraticCurveTo(size, size, size - r, size);
    ctx.lineTo(r, size);
    ctx.quadraticCurveTo(0, size, 0, size - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    if (ctx.createRadialGradient) {
      const innerRadius =
        (size / 2) *
        (1 -
          clamp(INNER_GLOW_STRENGTH, 0, 0.99));
      const glow = ctx.createRadialGradient(
        size / 2,
        size / 2,
        innerRadius,
        size / 2,
        size / 2,
        size
      );
      glow.addColorStop(0, colors.bgAccent);
      glow.addColorStop(1, 'rgba(15,23,42,0)');

      ctx.save();
      ctx.globalAlpha = ICON_DIALS.GLOW_ALPHA;
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, size, size);
      ctx.restore();
    }
  }

  function drawBackgroundPatches(ctx, size, colors, rng) {
    const {
      BACK_PATCH_COUNT_MIN,
      BACK_PATCH_COUNT_MAX,
      BACK_PATCH_ALPHA,
      BACK_PATCH_CONTRAST,
      BACK_PATCH_MIN_SIZE,
      BACK_PATCH_MAX_SIZE
    } = ICON_DIALS;

    if (!ctx) return;

    const count =
      Math.floor(
        rng() *
          (BACK_PATCH_MAX_SIZE -
            BACK_PATCH_MIN_SIZE +
            1)
      ) + BACK_PATCH_COUNT_MIN;
    if (!count) return;

    ctx.save();
    ctx.globalAlpha = BACK_PATCH_ALPHA;

    for (let i = 0; i < count; i++) {
      const color =
        rng() < 0.5
          ? safeShade(colors.bgAccent, BACK_PATCH_CONTRAST)
          : safeShade(colors.bgBase, BACK_PATCH_CONTRAST);

      ctx.fillStyle = color;

      const fracW =
        rng() *
          (BACK_PATCH_MAX_SIZE -
            BACK_PATCH_MIN_SIZE) +
        BACK_PATCH_MIN_SIZE;
      const fracH =
        rng() *
          (BACK_PATCH_MAX_SIZE -
            BACK_PATCH_MIN_SIZE) +
        BACK_PATCH_MIN_SIZE;

      const w = size * fracW;
      const h = size * fracH;

      const x = rng() * (size - w);
      const y = rng() * (size - h);

      if (rng() < 0.4) {
        if (rng() < 0.5) {
          ctx.fillRect(x, 0, w, size);
        } else {
          ctx.fillRect(0, y, size, h);
        }
      } else {
        ctx.fillRect(x, y, w, h);
      }
    }

    ctx.restore();
  }
function drawForgeOverlay(ctx, size, colors, item, rng) {
  if (!ctx || !item) return;

  const f = getForgeFlags(item);
  if (!f.lucky && !f.scorched && !f.fractured && !f.resonant && !f.polarized) return;

  const d = FORGE_MARKS.dials;

  // small pixel helper
  const px = (x, y, w, h, col, a) => {
    ctx.save();
    if (a != null) ctx.globalAlpha = a;
    ctx.fillStyle = col;
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
    ctx.restore();
  };

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // =========================
  // POLARIZED — split tint + tiny chevrons
  // =========================
  if (f.polarized) {
    const p = FORGE_MARKS.polarized;
    const vertical = rng() < 0.5;

    ctx.save();
    ctx.globalAlpha = d.polarizedAlpha;

    if (vertical) {
      ctx.fillStyle = p.pos; ctx.fillRect(0, 0, size * 0.52, size);
      ctx.fillStyle = p.neg; ctx.fillRect(size * 0.48, 0, size, size);
      // hard-ish split line
      ctx.globalAlpha = d.polarizedSplitHard;
      ctx.fillStyle = p.mid; ctx.fillRect(size * 0.49, 0, 2, size);
    } else {
      ctx.fillStyle = p.pos; ctx.fillRect(0, 0, size, size * 0.52);
      ctx.fillStyle = p.neg; ctx.fillRect(0, size * 0.48, size, size);
      ctx.globalAlpha = d.polarizedSplitHard;
      ctx.fillStyle = p.mid; ctx.fillRect(0, size * 0.49, size, 2);
    }

    // chevrons
    ctx.globalAlpha = 0.35;
    for (let i = 0; i < 8; i++) {
      const x = Math.floor(rng() * (size - 6)) + 3;
      const y = Math.floor(rng() * (size - 6)) + 3;
      const up = rng() < 0.5;
      const col = up ? p.pos : p.neg;
      px(x, y, 1, 1, col, 1);
      px(x + 1, y + (up ? -1 : 1), 1, 1, col, 1);
      px(x + 2, y + (up ? -2 : 2), 1, 1, col, 1);
    }

    ctx.restore();
  }

  // =========================
  // RESONANT — concentric rings + wave shimmer
  // =========================
  if (f.resonant && ctx.createRadialGradient) {
    const p = FORGE_MARKS.resonant;

    ctx.save();
    ctx.globalAlpha = d.resonantAlpha;

    const cx = size * (0.45 + (rng() * 0.10 - 0.05));
    const cy = size * (0.48 + (rng() * 0.10 - 0.05));
    const rings = Math.max(1, d.resonantRings | 0);

    for (let i = 0; i < rings; i++) {
      const r0 = size * (0.10 + i * 0.10);
      const r1 = r0 + size * 0.18;

      const g = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
      g.addColorStop(0.0, p.a);
      g.addColorStop(0.6, p.b);
      g.addColorStop(1.0, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }

    // little wave pixels (keeps “resonant” readable at 50px)
    ctx.globalAlpha = 0.22;
    for (let k = 0; k < 18; k++) {
      const x = Math.floor(rng() * size);
      const y = Math.floor(rng() * size);
      const col = rng() < 0.5 ? p.a : p.b;
      px(x, y, 1, 1, col, 1);
    }

    ctx.restore();
  }

  // =========================
  // FRACTURED — crack path + glow
  // =========================
  if (f.fractured) {
    const p = FORGE_MARKS.fractured;

    // faint darken so crack reads
    ctx.save();
    ctx.globalAlpha = 0.10;
    ctx.fillStyle = p.dark;
    ctx.fillRect(0, 0, size, size);
    ctx.restore();

    // jagged crack
    const steps = 10;
    let x = Math.floor(size * (0.15 + rng() * 0.20));
    let y = Math.floor(size * (0.10 + rng() * 0.20));

    ctx.save();
    ctx.globalAlpha = d.fractureAlpha;
    ctx.strokeStyle = p.crack;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);

    for (let i = 0; i < steps; i++) {
      x += Math.floor(size * (0.05 + rng() * 0.08));
      y += Math.floor(size * (0.05 + rng() * 0.08));
      // jitter
      x += (rng() < 0.5 ? -1 : 1) * Math.floor(rng() * 3);
      y += (rng() < 0.5 ? -1 : 1) * Math.floor(rng() * 3);
      x = Math.max(1, Math.min(size - 2, x));
      y = Math.max(1, Math.min(size - 2, y));
      ctx.lineTo(x, y);
    }
    ctx.stroke();

    // glow highlights along the crack
    ctx.globalAlpha = d.fractureGlow;
    for (let i = 0; i < 18; i++) {
      const gx = Math.floor(rng() * size);
      const gy = Math.floor(rng() * size);
      if (rng() < 0.55) continue;
      px(gx, gy, 1, 1, p.glow, 1);
    }
    ctx.restore();
  }

  // =========================
  // LUCKY / MYTHIC (your existing)
  // =========================
  if (f.lucky && ctx.createRadialGradient) {
    const p = FORGE_MARKS.lucky;

    const g = ctx.createRadialGradient(
      size * 0.5, size * 0.45, size * 0.10,
      size * 0.5, size * 0.52, size * 0.78
    );
    g.addColorStop(0.00, p.a);
    g.addColorStop(0.35, p.b);
    g.addColorStop(1.00, 'rgba(0,0,0,0)');

    ctx.save();
    ctx.globalAlpha = d.luckyTint;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);

    ctx.globalAlpha = d.luckyRing;
    ctx.lineWidth = 2;
    ctx.strokeStyle = p.b;
    ctx.strokeRect(1, 1, size - 2, size - 2);

    ctx.globalAlpha = 0.22;
    ctx.fillStyle = p.a;
    for (let i = 0; i < 8; i++) {
      if (rng() < 0.55) continue;
      const x = Math.floor(rng() * (size - 2)) + 1;
      const y = Math.floor(rng() * (size - 2)) + 1;
      ctx.fillRect(x, y, 1, 1);
    }
    ctx.restore();
  }

  // =========================
  // SCORCHED (your existing)
  // =========================
  if (f.scorched) {
    const p = FORGE_MARKS.scorched;

    ctx.save();
    ctx.globalAlpha = d.scorchedWash;
    ctx.fillStyle = p.soot1;
    ctx.fillRect(0, 0, size, size);

    ctx.globalAlpha = d.emberAlpha;
    for (let i = 0; i < d.emberSpecks; i++) {
      const x = Math.floor(rng() * size);
      const y = Math.floor(rng() * size);
      const s = rng() < 0.75 ? 1 : 2;
      ctx.fillStyle = rng() < 0.60 ? p.ember : p.soot2;
      ctx.fillRect(x, y, s, s);
    }

    ctx.globalAlpha = d.burnRing;
    ctx.lineWidth = 2;
    ctx.strokeStyle = p.ember;
    ctx.strokeRect(1, 1, size - 2, size - 2);
    ctx.restore();
  }

  ctx.restore();
}



  function drawItemIconInto(container, item) {
    if (!container || !item) return;
    // console.log(container);

    container.innerHTML = '';

    const size = ICON_DIALS.BASE_SIZE * ICON_DIALS.SCALE;
    const canvas = global.document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    canvas.className = 'item-icon-canvas';

    if (container.classList.contains('stash-icon-shell') || container.classList.contains('slot-icon-shell')) {
      canvas.style.width = 50 + 'px';
      canvas.style.height = 50 + 'px';
    } else {
      canvas.style.width = 160 + 'px';
      canvas.style.height = 160 + 'px';
  }

    container.appendChild(canvas);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rng = getItemIconRng(item);
const colors = getIconColorsForItem(item, rng);
const f = getForgeFlags(item);

// Background palette shift, but keep "materialCore" identity
if (f.lucky) {
  const p = FORGE_MARKS.lucky;
  colors.bgAccent = safeShade(p.b, 0.10);
  colors.bgBase   = safeShade(p.c, -0.05);

  // make glyph pop slightly against warmer bg
  colors.outline = safeShade(colors.outline, -0.08);
  colors.patch   = safeShade(colors.patch, 0.06);
}

if (f.scorched) {
  const p = FORGE_MARKS.scorched;
  colors.bgAccent = safeShade(p.ember, -0.12);
  colors.bgBase   = safeShade(p.soot0, 0.00);

  // char the glyph, but don't crush it
  colors.core   = safeShade(colors.core, -0.10);
  colors.patch  = safeShade(colors.patch, -0.08);
  colors.outline= safeShade(colors.outline, -0.12);
}


    drawBackground(ctx, size, colors);
    drawBackgroundPatches(ctx, size, colors, rng);
    // ✅ Hellforge overlays (lucky/scorched) — global
    drawForgeOverlay(ctx, size, colors, item, rng);

    const patternKey = getPatternKeyForItem(item);
    const pattern =
      ICON_PATTERNS[patternKey] ||
      ICON_PATTERNS[DEFAULT_PATTERN_KEY];

    const filledCells = [];
    const baseSize = ICON_DIALS.BASE_SIZE;
    const scale = ICON_DIALS.SCALE;

    if (Array.isArray(pattern)) {
      for (let y = 0; y < Math.min(baseSize, pattern.length); y++) {
        const row = pattern[y] || '';
        for (let x = 0; x < baseSize; x++) {
          if (row[x] === 'X') {
            filledCells.push({ x, y });
          }
        }
      }
    }

    const patches = computePatchCells(filledCells, rng);
    const hasNoise = ICON_DIALS.NOISE_CHANCE > 0;

    const centerOffsetX = (size - baseSize * scale) / 2;
    const centerOffsetY = (size - baseSize * scale) / 2;

    const border = clamp(
      ICON_DIALS.BORDER_THICKNESS,
      0,
      Math.floor(scale / 2)
    );
    const patchBorder = clamp(
      ICON_DIALS.PATCH_BORDER_THICKNESS,
      0,
      Math.floor(scale / 2)
    );
    const noiseSize =
      clamp(
        ICON_DIALS.NOISE_SIZE_FRAC,
        0.1,
        1
      ) * scale;

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    // glyph squares
    filledCells.forEach(cell => {
      const px = centerOffsetX + cell.x * scale;
      const py = centerOffsetY + cell.y * scale;

      if (border > 0) {
        ctx.fillStyle = colors.outline;
        ctx.fillRect(px, py, scale, scale);
      }

      const innerSize = scale - border * 2;
      if (innerSize > 0) {
        ctx.fillStyle = colors.core;
        ctx.fillRect(
          px + border,
          py + border,
          innerSize,
          innerSize
        );
      }
    });

    // patches
    patches.forEach(coord => {
      const [sx, sy] = coord.split(',').map(Number);
      const px = centerOffsetX + sx * scale;
      const py = centerOffsetY + sy * scale;

      if (patchBorder > 0) {
        ctx.fillStyle = colors.outline;
        ctx.fillRect(px, py, scale, scale);
      }

      const innerSize = scale - patchBorder * 2;
      if (innerSize > 0) {
        ctx.fillStyle = colors.patch;
        ctx.fillRect(
          px + patchBorder,
          py + patchBorder,
          innerSize,
          innerSize
        );
      }
    });

    // spark noise
    if (hasNoise) {
      filledCells.forEach(cell => {
        if (rng() < ICON_DIALS.NOISE_CHANCE) {
          const px = centerOffsetX + cell.x * scale;
          const py = centerOffsetY + cell.y * scale;
          ctx.fillStyle = safeShade(colors.patch, 0.3);
          const ns = noiseSize;
          const offset = (scale - ns) / 2;
          ctx.fillRect(
            px + offset,
            py + offset,
            ns,
            ns
          );
        }
      });
    }

    ctx.restore();
  }

  // export
  RF.drawItemIconInto = drawItemIconInto;

  // Legacy/global alias so existing code calling drawItemIconInto(...) still works
  if (!global.drawItemIconInto) {
    global.drawItemIconInto = drawItemIconInto;
  }
})(window);
