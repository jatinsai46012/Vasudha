// Starts the background video after the page is ready, so the form shows at once.

'use strict';

(function () {
  var video = document.getElementById('bgVideo');
  if (!video) return;
  function start() {
    try {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      video.load();
      var played = video.play();
      if (played && played.catch) played.catch(function () {});
    } catch (e) {}
  }
  function later() {
    setTimeout(start, 250);
  }
  if (document.readyState === 'complete') later();
  else window.addEventListener('load', later);
})();
