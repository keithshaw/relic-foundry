// helpers/rf-tutorial.js
// Relic Foundry – Tutorial v0 (skeleton)
// - Spotlight overlay + tooltip
// - Step list uses CSS selectors for targets
// - Can advance via Next button OR via tutorial signals you emit from the game
// - Persists "done/skipped" in localStorage (swap to RF.save later if you want)

(function (global) {
  'use strict';

  const RFNS = (global.RF = global.RF || {});
  const d = global.document;

  const LS_KEY = 'rf_tutorial_v0'; // bump when you change steps

  // -----------------------------
  // State
  // -----------------------------
  let state = {
    active: false,
    step: 0,
    done: false,
    skipped: false
  };

  // -----------------------------
  // Steps (edit me)
  // -----------------------------
  // target: CSS selector OR function returning an element
  // text: string (can include \n line breaks)
  // advanceOnSignal: optional { type: 'rolled' } or { type:'view', value:'stash' } etc
const STEPS = [
  {
    id: 'welcome',
    target: '#view-roller, #view-roller .rf-view-inner, body',
    text:
      'Welcome to Relic Foundry.\n\n' +
      'This tutorial is short. You can skip it any time.',
  },
    {
    id: 'welcome2',
    target: '#view-roller, #view-roller .rf-view-inner, body',
    text:
      'This game is a work in progress.',
  },
  {
    id: 'topbar',
    target: '.rf-topbar',
    text:
      'Let me explain the topbar real quick.',
  },
    {
    id: 'topbar1',
    target: '.topbar-chip--depth',
    text:
      'This is your depth, or how deep you have delved.',
  },
  {
    id: 'topbar2',
    target: '.topbar-chip--echo',
    text:
      'This is how much xp toward the next depth you have.',
  },
  {
    id: 'topbar3',
    target: '.topbar-chip--orbs',
    text:
      'These are Orbs, used for powering up items.',
  },
  {
    id: 'topbar4',
    target: '.topbar-chip--charge',
    text:
      'Each time you roll, or scrap an item you get charge. When you fully charge you mint an orb. This shows how many orbs per second you are currently getting.',
  },
  {
    id: 'topbar5',
    target: '.topbar-chip--stats',
    text:
      'Here is the total stats of your full loadout.',
  },
      {
    id: 'topbar6',
    target: '.topbar-chip--rolls',
    text:
      'And finally these are rolls. Spent to generate items ',
  },

  {
    id: 'roll',
    target: '#btn-generate',
    text:
      'Rolling items is at the core of Relic Foundry.\n\n' +
      'Tap the button to start rolling.',
    advanceOnSignal: { type: 'rolled' }
  },

  {
    id: 'autoscrap',
    target: '.roller-card',
    text:
      'Rolling and scrapping is automatic.\n\n' +
      'It will stop when you run out of rolls.',
  },

  {
    id: 'item',
    target: '.item-art',
    text:
      'Each relic has a unique icon and starting stats.',
  },

  {
    id: 'open-stash',
    target: '#tab-stash',
    text:
      'Let’s check out your stash.',
    advanceOnSignal: { type: 'view', value: 'stash' }
  },

  {
    id: 'stash-controls',
    target: '.stash-card',
    text:
      'Here you can filter, sort, and inspect your relics.',
  },
  {
    id: 'loadout',
    target: '#tab-loadout',
    text:
      'Now let’s equip some relics.',
    advanceOnSignal: { type: 'view', value: 'loadout' }
  },

  {
    id: 'gear',
    target: '.loadout-grid',
    text:
      'Here you can equip up to 4 relics, and see how their stats line up.',
  },


  {
    id: 'equip-weapon',
    target: '.loadout-grid',
    text:
      'Go ahead and equip some gear.',
    advanceOnSignal: { type: 'equipped'}
  },
  {
    id: 'stats',
    target: '.loadout-summary',
    text:
      'You can see the stats of your equipped gear.',
  },
  {
    id: 'stats2',
    target: '#metaStats-gear',
    text:
      'As well as your material, and influence bonuses. ',
  },
  {
    id: 'goto-combat',
    target: '#tab-combat',
    text:
      'Make sure to equip some relics and then lets start delving.',
    advanceOnSignal: { type: 'view', value: 'combat' }
  },
    {
    id: 'delve',
    target: '#btn-fight',
    text:
      'Just like rolling combat is performed automatically. Click the button to begin.',
    advanceOnSignal: { type: 'delving' }
  },
      {
    id: 'delve2',
    target: '#combat-summary',
    text:
      'You can see the result of each fight, pause delving, or reinspect some of your critical combat stats here.',
  },
    {
    id: 'forge',
    target: '#tab-orbs',
    text:
      'Okay click on forge, were almost done.',
    advanceOnSignal: { type: 'view', value: 'orbs' }
  },
      {
    id: 'forge2',
    target: 'orb-panel',
    text:
      'Here you can spend orbs to power up your items up to 1000 stats for an increasing cost.',
  },
        {
    id: 'forge3',
    target: '#orb-shop-btn',
    text:
      'You can exchange currencies in the orb shop.',
  },
      {
    id: 'forge5',
    target: '#orb-hellforge-btn',
    text:
      'And you can recombine items for chaotic results in the hellforge.',
  },
      {
    id: 'forge6',
    target: '#tab-skilltree',
    text:
      'Okay finally the skilltree.',
    advanceOnSignal: { type: 'view', value: 'skills' }
  },
  {
    id: 'skills',
    target: '#skilltree-container',
    text:
      'Spend skillpoints on whatever skills you desire. Each skill costs 50 rolls.',
  },
    {
    id: 'skills2',
    target: 'body',
    text:
      'Thats basically it, at depth 25 you unlock the ability to ascend, how you want to play after that is up to you.',
  },
  {
    id: 'done',
    target: 'body',
    text:
      'All done. Enjoy!'
  }
];


  // -----------------------------
  // DOM
  // -----------------------------
  let els = {
    root: null,
    hole: null,
    bubble: null,
    text: null,
    btnNext: null,
    btnSkip: null,
    btnNever: null
  };

  function loadPersisted() {
    try {
      const raw = global.localStorage.getItem(LS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        state.done = !!parsed.done;
        state.skipped = !!parsed.skipped;
      }
    } catch (e) {
      // ignore
    }
  }

  function persist() {
    try {
      global.localStorage.setItem(LS_KEY, JSON.stringify({
        done: !!state.done,
        skipped: !!state.skipped
      }));
    } catch (e) {
      // ignore
    }
  }

  function resolveTarget(step) {
    if (!step) return null;
    if (typeof step.target === 'function') {
      try { return step.target(); } catch (e) { return null; }
    }
    if (typeof step.target === 'string' && step.target.trim()) {
      return d.querySelector(step.target);
    }
    return null;
  }

  function ensureDom() {
    if (els.root) return;

    const root = d.createElement('div');
    root.className = 'rf-tutorial';
    root.innerHTML = `
      <div class="rf-tutorial__overlay" aria-hidden="true"></div>
      <div class="rf-tutorial__hole" aria-hidden="true"></div>

      <div class="rf-tutorial__bubble" role="dialog" aria-live="polite">
        <div class="rf-tutorial__text"></div>
        <div class="rf-tutorial__actions">
          <button class="rf-btn rf-tutorial__skip" type="button">SKIP TUTORIAL</button>
          <div class="rf-tutorial__spacer"></div>
          <button class="rf-btn rf-tutorial__next" type="button">Next</button>
        </div>
        <button class="rf-tutorial__never" type="button" title="Don’t show again">
        </button>
      </div>
    `;

    // Minimal CSS injection (safe even if you move it to styles.css later)
    const style = d.createElement('style');
    style.textContent = `
      .rf-tutorial{position:fixed;inset:0;z-index:10050;pointer-events:none}
      .rf-tutorial__overlay{position:absolute;inset:0;background:rgba(0,0,0,.62)}
      .rf-tutorial__hole{
        position:absolute;
        left:50%;top:50%;
        width:120px;height:80px;
        transform:translate(-50%,-50%);
        border-radius:16px;
        box-shadow:0 0 0 9999px rgba(0,0,0,.62);
        outline:2px solid rgba(255,255,255,.25);
        pointer-events:none;
      }
      .rf-tutorial__bubble{
        position:absolute;
        max-width:min(360px, calc(100vw - 32px));
        background:rgba(12,12,18,.92);
        border:1px solid rgba(255,255,255,.12);
        border-radius:18px;
        padding:12px 12px 10px;
        box-shadow:0 16px 40px rgba(0,0,0,.45);
        color:#fff;
        pointer-events:auto;
        backdrop-filter: blur(6px);
      }
      .rf-tutorial__text{white-space:pre-line;line-height:1.25;font-size:14px;margin-bottom:10px}
      .rf-tutorial__actions{display:flex;gap:10px;align-items:center}
      .rf-tutorial__spacer{flex:1}
      .rf-tutorial__never{
        margin-top:8px;
        background:transparent;
        border:none;
        color:rgba(255,255,255,.7);
        text-decoration:underline;
        cursor:pointer;
        font-size:12px;
      }
    `;
    d.head.appendChild(style);
    d.body.appendChild(root);

    els.root = root;
    els.hole = root.querySelector('.rf-tutorial__hole');
    els.bubble = root.querySelector('.rf-tutorial__bubble');
    els.text = root.querySelector('.rf-tutorial__text');
    els.btnNext = root.querySelector('.rf-tutorial__next');
    els.btnSkip = root.querySelector('.rf-tutorial__skip');
    els.btnNever = root.querySelector('.rf-tutorial__never');

    els.btnNext.addEventListener('click', next);
    els.btnSkip.addEventListener('click', skip);
    els.btnNever.addEventListener('click', never);

    // Reposition on resize/scroll
    global.addEventListener('resize', scheduleLayout, { passive: true });
    global.addEventListener('scroll', scheduleLayout, { passive: true, capture: true });
  }

  let raf = 0;
  function scheduleLayout() {
    if (!state.active) return;
    if (raf) return;
    raf = global.requestAnimationFrame(() => {
      raf = 0;
      layout();
    });
  }

  function layout() {
    if (!state.active) return;

    const step = STEPS[state.step];
    const target = resolveTarget(step);

    // Fallback: center if missing
    const rect = target ? target.getBoundingClientRect() : null;
    const hole = els.hole;
    const bubble = els.bubble;

    let x, y, w, h;
    if (rect && rect.width && rect.height) {
      const pad = 6;
      x = Math.max(8, rect.left - pad);
      y = Math.max(8, rect.top - pad);
      w = Math.min(global.innerWidth - 16, rect.width + pad * 2);
      h = Math.min(global.innerHeight - 16, rect.height + pad * 2);
    } else {
      w = 160; h = 96;
      x = (global.innerWidth - w) / 2;
      y = (global.innerHeight - h) / 2;
    }

    hole.style.left = `${x}px`;
    hole.style.top = `${y}px`;
    hole.style.width = `${w}px`;
    hole.style.height = `${h}px`;
    hole.style.transform = `translate(0,0)`;

    // Place bubble near hole (below if possible, else above)
    const margin = 12;
    const bubbleW = Math.min(360, global.innerWidth - 32);
    bubble.style.width = `${bubbleW}px`;

    const belowY = y + h + margin;
    const aboveY = y - margin;

    let bx = Math.min(global.innerWidth - bubbleW - 16, Math.max(16, x));
    let by;

    // if there is room below, use it; otherwise place above
    if (belowY + bubble.offsetHeight + 16 <= global.innerHeight) {
      by = belowY;
    } else {
      by = Math.max(16, aboveY - bubble.offsetHeight);
    }

    bubble.style.left = `${bx}px`;
    bubble.style.top = `${by}px`;
  }

function render() {
  const step = STEPS[state.step];
  if (!step) return;

  els.text.textContent = step.text || '';

  const isLast = state.step >= STEPS.length - 1;
  const waitsForSignal = !!step.advanceOnSignal;

  // Button label
  els.btnNext.textContent = isLast ? 'Done' : 'Next';

  // Hide Next when this step advances via signal
  els.btnNext.style.display = waitsForSignal ? 'none' : 'inline-block';

  // Always allow skipping
  els.btnSkip.style.display = 'inline-block';

  layout();
}


  // -----------------------------
  // Control
  // -----------------------------
  function start(opts = {}) {
    loadPersisted();
    if (state.done || state.skipped) return;

    ensureDom();
    state.active = true;

    // Allow forcing a starting step
    if (typeof opts.step === 'number' && isFinite(opts.step)) {
      state.step = Math.max(0, Math.min(STEPS.length - 1, Math.floor(opts.step)));
    } else {
      state.step = 0;
    }

    // show
    els.root.style.display = 'block';
    render();
  }

  function stop() {
    state.active = false;
    if (els.root) els.root.style.display = 'none';
  }

  function complete() {
    state.done = true;
    persist();
    stop();
  }

  function skip() {
    state.skipped = true;
    persist();
    stop();
  }

  function never() {
    // same as skip, but you can distinguish later if you want
    state.skipped = true;
    persist();
    stop();
  }

  function next() {
    if (!state.active) return;

    if (state.step >= STEPS.length - 1) {
      complete();
      return;
    }

    state.step++;
    render();
  }

  // -----------------------------
  // Signals (call from game)
  // -----------------------------
  // RF.tutorial.signal('rolled')
  // RF.tutorial.signal('view', 'stash')
  // RF.tutorial.signal('equipped')
  function signal(type, value) {
    if (!state.active) return;

    const step = STEPS[state.step];
    const gate = step && step.advanceOnSignal;

    if (!gate) return;

    const matchType = gate.type === type;
    const matchValue = (gate.value === undefined) || (gate.value === value);

    if (matchType && matchValue) {
      next();
    }
  }

  // Convenience: call this from Begin New Run
  function maybeStartOnNewRun() {
    // You said “they only click once”, so just start if not done/skipped.
    start({ step: 0 });
  }

  // -----------------------------
  // Export
  // -----------------------------
  RFNS.tutorial = RFNS.tutorial || {};
  RFNS.tutorial.start = start;
  RFNS.tutorial.stop = stop;
  RFNS.tutorial.signal = signal;
  RFNS.tutorial.maybeStartOnNewRun = maybeStartOnNewRun;

})(window);
