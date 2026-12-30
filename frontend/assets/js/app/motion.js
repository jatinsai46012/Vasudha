// Motion on/off, and what the Speed option means for the scene.

'use strict';

// Reduced motion / perf
var TE = true;
var mq = window.Speed.calm;
var RM = mq.matches,
  PERF = false;
PERF = window.Speed.level !== 'full'; // see shared/speed.js
function applyModes() {
  document.body.classList.toggle('perf', PERF);
  document.body.classList.toggle('rm', RM);
  var m = $('#btnMotion');
  m.textContent = RM ? 'Motion Off' : 'Motion On';
  m.setAttribute('aria-pressed', RM ? 'true' : 'false');
}
