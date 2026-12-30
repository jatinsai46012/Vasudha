// Follows the Speed option (shared/speed.js): redraws the hero scene with fewer or more
// parts, and stops or starts the camera.

'use strict';

function followSpeed() {
  PERF = window.Speed.level !== 'full';
  RM = window.Speed.calm.matches;
  applyModes();
  populate();
  teardownScroll();
  if (RM) {
    document.querySelectorAll('.rv,.rv-mask,.crop').forEach(function (n) {
      n.classList.add('in');
    });
  } else if (!window.matchMedia('(hover:none)').matches) initScroll();
}
