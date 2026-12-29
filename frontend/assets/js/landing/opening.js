// Opening curtain.

'use strict';

// Preloader to hero reveal
var pre = $('#pre'),
  body = document.body,
  readyDone = false;
requestAnimationFrame(function () {
  body.classList.add('anim');
});
if (reduce) {
  body.classList.add('ready');
}
function goReady() {
  if (readyDone) return;
  readyDone = true;
  body.classList.add('anim', 'ready');
  pendingHero.forEach(function (el, i) {
    el.style.setProperty('--d', (reduce ? 0 : 280 + i * 120) + 'ms');
    el.classList.add('in');
  });
  setTimeout(
    function () {
      if (pre && pre.parentNode) pre.parentNode.removeChild(pre);
    },
    reduce ? 80 : 1250
  );
}
if (document.documentElement.classList.contains('greeting')) window.addEventListener('bh:welcomed', goReady);
else setTimeout(goReady, reduce ? 260 : window.Voyage && window.Voyage.arriving ? 500 : 2350);
