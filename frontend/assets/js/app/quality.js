// Measures the frame rate and switches to the lighter mode when needed.

'use strict';

// Adaptive quality probe
function probe() {
  if (PERF || RM || userPerf || document.hidden) return;
  var frames = 0,
    start = 0,
    last = 0,
    worst = 0;
  function f(t) {
    if (!start) {
      start = t;
      last = t;
      requestAnimationFrame(f);
      return;
    }
    frames++;
    var dt = t - last;
    last = t;
    if (dt > worst) worst = dt;
    if (t - start < 2200) {
      requestAnimationFrame(f);
      return;
    }
    if (t - start > 4000 || document.hidden) return;
    var fps = frames / ((t - start) / 1000);
    if (fps < 42 && !userPerf && !PERF) {
      PERF = true;
      applyModes();
      populate();
      toast('Lite mode on · smoother motion for this device');
    }
  }
  requestAnimationFrame(f);
}
