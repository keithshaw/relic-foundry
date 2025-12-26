// helpers/rf-toasts.js
(function (global) {
  'use strict';

  const RFNS = (global.RF = global.RF || {});
  const d = global.document;

  let rootEl;

  // --------------------------------------------------
  // Ensure root + styles
  // --------------------------------------------------
  function ensureRoot() {
    if (rootEl) return rootEl;

    rootEl = d.createElement('div');
    rootEl.id = 'rf-toast-root';
    d.body.appendChild(rootEl);

    injectStyles();
    updateTopbarAnchor();
global.addEventListener('resize', updateTopbarAnchor);
global.addEventListener('scroll', updateTopbarAnchor, { passive: true });

    return rootEl;
  }
function updateTopbarAnchor() {
  const topbar = d.querySelector('header.rf-topbar') || d.querySelector('.rf-topbar');
  const root = d.documentElement;

  if (!topbar || !root) {
    root && root.style.setProperty('--rf-topbar-bottom', '0px');
    return;
  }

  const r = topbar.getBoundingClientRect();
  const bottom = Math.max(0, Math.round(r.bottom));
  root.style.setProperty('--rf-topbar-bottom', bottom + 'px');
}

  function injectStyles() {
    if (d.getElementById('rf-toast-styles')) return;

    const s = d.createElement('style');
    s.id = 'rf-toast-styles';
    s.textContent = `
/* ===============================
   RF Toasts (Scoped)
   =============================== */

#rf-toast-root {
  position: fixed;
  top: calc(var(--rf-topbar-bottom, 0px) + 10px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 99999;
  display: flex;
  flex-direction: column;
  gap: 8px;
  pointer-events: none;
}

.rf-toast .body { white-space: pre-line; }


.rf-toast {
  min-width: 220px;
  max-width: min(92vw, 420px);
  padding: 10px 14px;
  border-radius: 14px;
  background: rgba(6, 11, 30, 0.95);
  border: 1px solid rgba(255,255,255,0.18);
  box-shadow:
    0 8px 32px rgba(0,0,0,0.55),
    0 0 0 1px rgba(255,255,255,0.04) inset;

  color: #eef3ff;
  font-weight: 850;
  letter-spacing: 0.2px;

  display: flex;
  flex-direction: column;
  gap: 4px;

  opacity: 0;
transform: translateY(-8px) scale(0.98);

  animation: toast-in 180ms ease-out forwards;
}

.rf-toast .title {
  font-size: 14px;
}

.rf-toast .body {
  font-size: 12px;
  opacity: 0.85;
}

@keyframes toast-in {
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes toast-out {
  to {
    opacity: 0;
    transform: translateY(6px) scale(0.96);
  }
}

/* Variants */
.rf-toast.info { border-left: 3px solid #29e0ff; }
.rf-toast.good { border-left: 3px solid #35e39b; }
.rf-toast.bad { border-left: 3px solid #ff4f6a; }
.rf-toast.rare { border-left: 3px solid #9d6bff; }
.rf-toast.legendary {
  border-left: 3px solid #ffb347;
  box-shadow:
    0 0 28px rgba(255,179,71,0.35),
    0 8px 32px rgba(0,0,0,0.55);
}
`;
    d.head.appendChild(s);
  }

  // --------------------------------------------------
  // Toast creation
  // --------------------------------------------------
  function showToast(msg, opts) {
    ensureRoot();

    let title, body;
    let type = 'info';
    let duration = 2800;

    if (typeof msg === 'string') {
      title = msg;

      // ✅ allow 2nd arg to provide body/title overrides
      if (opts && typeof opts === 'object') {
        if (typeof opts.title === 'string') title = opts.title;
        if (typeof opts.body === 'string') body = opts.body;
      }
    } else if (msg && typeof msg === 'object') {
      title = msg.title || '';
      body = msg.body || '';
      type = msg.type || type;
      duration = msg.duration || duration;
    }

    if (opts && typeof opts === 'object') {
      type = opts.type || type;
      duration = opts.duration || duration;
    }


    const el = d.createElement('div');
    el.className = `rf-toast ${type}`;

    el.innerHTML = `
      <div class="title">${title}</div>
      ${body ? `<div class="body">${body}</div>` : ''}
    `;
    updateTopbarAnchor();

    rootEl.appendChild(el);

    // auto-dismiss
    global.setTimeout(() => {
      el.style.animation = 'toast-out 160ms ease-in forwards';
      global.setTimeout(() => el.remove(), 180);
    }, duration);
  }

  // --------------------------------------------------
  // Public API
  // --------------------------------------------------
  RFNS.toast = showToast;

})(window);
