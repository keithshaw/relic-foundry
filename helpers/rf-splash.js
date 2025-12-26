// helpers/rf-splash.js
(function () {
  'use strict';

  const d = document;
  const splash = d.getElementById('title-splash');
  if (!splash) return;

  // Ensure visible + lock scroll
  splash.classList.remove('is-hidden');
  d.body.classList.add('rf-splash-open');

  let armed = false;

  function hide() {
    splash.classList.add('is-hidden');
    d.body.classList.remove('rf-splash-open');
  }

  // Arm dismissal AFTER the browser has had a moment to paint.
  // This prevents "opening tap" / synthetic click from immediately closing it.
  setTimeout(() => { armed = true; }, 250);

  // Close on pointerup (better than pointerdown) and only once
  splash.addEventListener('pointerup', (e) => {
    if (!armed) return;
    e.preventDefault();
    hide();
  }, { passive: false, once: true });

  // Keyboard support
  d.addEventListener('keydown', (e) => {
    if (!armed) return;
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') hide();
  });
})();
