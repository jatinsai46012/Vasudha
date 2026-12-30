// Plays the steps of "How it works".

'use strict';

// Working flow player
var fx = $('#fx');
if (fx) {
  var fxSteps = $$('.fx-step', fx),
    fxPanels = $$('.fx-panel', fx),
    fxCount = $('#fxCount', fx);
  var fxIdx = -1,
    fxTimer = null,
    fxOn = false,
    FX_MS = 3200;
  var fxShow = function (i, auto) {
    fxIdx = (i + fxSteps.length) % fxSteps.length;
    fxSteps.forEach(function (b, k) {
      b.classList.toggle('on', k === fxIdx);
      b.classList.toggle('done', k < fxIdx);
      b.setAttribute('aria-pressed', k === fxIdx ? 'true' : 'false');
      if (k === fxIdx) b.style.setProperty('--dur', FX_MS / 1000 + 's');
    });
    fxPanels.forEach(function (pl, k) {
      if (k === fxIdx) {
        pl.classList.remove('on');
        void pl.offsetWidth;
        pl.classList.add('on');
      } else pl.classList.remove('on');
    });
    if (fxCount) fxCount.textContent = '0' + (fxIdx + 1) + ' / 0' + fxSteps.length;
    clearTimeout(fxTimer);
    if (auto && fxOn && !reduce) {
      fxTimer = setTimeout(function () {
        fxShow(fxIdx + 1, true);
      }, FX_MS);
    }
  };
  fxSteps.forEach(function (b, k) {
    on(b, 'click', function () {
      fxShow(k, true);
    });
  });
  new IntersectionObserver(
    function (es) {
      es.forEach(function (e) {
        fxOn = e.isIntersecting;
        if (fxOn) fxShow(fxIdx < 0 ? 0 : fxIdx, true);
        else clearTimeout(fxTimer);
      });
    },
    { threshold: 0.3 }
  ).observe(fx);
  fxShow(0, false);
}
