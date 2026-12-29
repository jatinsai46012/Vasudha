// Decides, before anything is painted, whether Kisan Bot greets this visit.
// Coming back from another page of the site, or with motion switched off, goes straight to the story.
(function () {
  'use strict';

  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  try {
    calm = calm || localStorage.getItem('bh_motion') === 'off';
  } catch (e) {
    /* storage can be blocked */
  }
  var entry = performance.getEntriesByType ? performance.getEntriesByType('navigation')[0] : null;
  var returning = (window.Voyage && window.Voyage.arriving) || (entry && entry.type === 'back_forward');
  var jumped = location.hash.length > 1;
  if (!calm && !returning && !jumped) document.documentElement.classList.add('greeting');
})();
