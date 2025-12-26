// // helpers/rf-title-log.js
// // Relic Foundry – title screen changelog glitch decorator

// (function (global) {
//   'use strict';

//   const d = global.document;
//   const RFNS = (global.RF = global.RF || {});

//   function randInt(min, max) {
//     return Math.floor(Math.random() * (max - min + 1)) + min;
//   }

//   function decorateTitleLog() {
//     const footer = d.querySelector('#view-title .rf-title-footer');
//     if (!footer || footer.dataset.rfLogDecorated === '1') return;

//     footer.dataset.rfLogDecorated = '1';

//     const lines = footer.querySelectorAll('.rf-title-footnote:not(h2)');

//     lines.forEach((line) => {
//       const text = line.textContent;
//       if (!text || text.trim().length < 8) return;

//       const chars = text.split('');
//       const len = chars.length;

//       // how many fragments to glitch on this line
//       const fragCount = Math.min(4, Math.max(1, Math.floor(len / 10)));
//       const used = new Set();

//       for (let f = 0; f < fragCount; f++) {
//         let idx = -1;
//         let attempts = 0;

//         // pick a letter/number index that we haven't used yet
//         while (attempts < 20) {
//           const candidate = randInt(0, len - 1);
//           const ch = chars[candidate];
//           if (/[A-Za-z0-9]/.test(ch) && !used.has(candidate)) {
//             idx = candidate;
//             used.add(candidate);
//             break;
//           }
//           attempts++;
//         }
//         if (idx === -1) continue;

//         const fragLen = randInt(1, 3);
//         const end = Math.min(len, idx + fragLen);
//         const frag = chars.slice(idx, end).join('');

//         // replace that slice with a span
//         chars.splice(
//           idx,
//           fragLen,
//           `<span class="rf-log-frag">${frag}</span>`
//         );
//       }

//       line.innerHTML = chars.join('');
//     });
//   }

//   // Expose for the boot sequence
//   RFNS.initTitleLog = decorateTitleLog;
// })(window);
