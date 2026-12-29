// Numbers that count up.

'use strict';

// Number counters
function countUp(el) {
  if (el._done) return;
  el._done = true;
  var T = +el.dataset.n || 0;
  if (reduce) {
    el.textContent = T.toLocaleString('en-IN');
    return;
  }
  var t0 = 0,
    dur = 1700;
  requestAnimationFrame(function step(now) {
    if (!t0) t0 = now;
    var k = clamp((now - t0) / dur, 0, 1),
      e = 1 - Math.pow(1 - k, 4);
    el.textContent = Math.round(T * e).toLocaleString('en-IN');
    if (k < 1) requestAnimationFrame(step);
  });
}
function countPct(el) {
  if (el._done) return;
  el._done = true;
  var T = +el.dataset.pc || 0;
  if (reduce) {
    el.textContent = T + '%';
    return;
  }
  var t0 = 0,
    dur = 1400;
  requestAnimationFrame(function step(now) {
    if (!t0) t0 = now;
    var k = clamp((now - t0) / dur, 0, 1),
      e = 1 - Math.pow(1 - k, 3);
    el.textContent = Math.round(T * e) + '%';
    if (k < 1) requestAnimationFrame(step);
  });
}
