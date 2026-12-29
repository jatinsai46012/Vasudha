// Motion on/off and the lighter mode for slow phones.

'use strict';

// Reduced motion / perf
var TE = true,
  userPerf = false;
var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
var RM = mq.matches,
  PERF = false;
function autoPerf() {
  var cores = navigator.hardwareConcurrency || 8,
    mem = navigator.deviceMemory || 8;
  var small = Math.min(window.innerWidth, window.innerHeight) < 720;
  var touch = window.matchMedia('(hover:none)').matches;
  return cores <= 2 || mem <= 2 || (touch && small);
}
PERF = autoPerf();
function applyModes() {
  document.body.classList.toggle('perf', PERF);
  document.body.classList.toggle('rm', RM);
  var b = $('#btnPerf');
  b.textContent = PERF ? 'Lite' : 'Cinematic';
  b.setAttribute('aria-pressed', PERF ? 'true' : 'false');
  var m = $('#btnMotion');
  m.textContent = RM ? 'Motion Off' : 'Motion On';
  m.setAttribute('aria-pressed', RM ? 'true' : 'false');
}
