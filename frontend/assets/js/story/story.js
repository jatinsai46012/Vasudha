// Story page: paints each chapter's picture from the scroll position and grows
// the vine that joins the four chapters.
(function () {
  'use strict';

  var scenes = window.StoryScenes;
  var rows = Array.prototype.slice.call(document.querySelectorAll('#chapters .ch'));
  if (!scenes || !rows.length) return;

  var vine = document.getElementById('storyVine');
  var panels = rows.map(function (row) {
    var canvas = row.querySelector('canvas');
    return {
      row: row,
      canvas: canvas,
      g: canvas.getContext('2d'),
      name: canvas.dataset.scene,
      seen: false,
      p: 0
    };
  });
  var running = 0,
    last = 0;

  function still() {
    return (
      document.body.classList.contains('rm') || window.Speed.calm.matches
    );
  }

  function fit(panel) {
    var ratio = Math.min(window.devicePixelRatio || 1, document.body.classList.contains('perf') ? 1 : 1.5);
    var w = panel.canvas.clientWidth,
      h = panel.canvas.clientHeight;
    if (panel.canvas.width !== Math.round(w * ratio)) {
      panel.canvas.width = Math.round(w * ratio);
      panel.canvas.height = Math.round(h * ratio);
    }
    panel.g.setTransform(ratio, 0, 0, ratio, 0, 0);
    return [w, h];
  }

  function progress(row) {
    var r = row.getBoundingClientRect(),
      view = window.innerHeight;
    return Math.max(0, Math.min(1, (view * 0.98 - r.top) / (view * 0.62 + r.height * 0.42)));
  }

  function paint(panel, seconds) {
    var size = fit(panel),
      target = still() ? 1 : progress(panel.row);
    panel.p += (target - panel.p) * (still() ? 1 : 0.12);
    scenes[panel.name](panel.g, size[0], size[1], panel.p, seconds);
    panel.row.style.setProperty('--p', panel.p.toFixed(3));
  }

  function growVine() {
    var box = vine.parentNode.getBoundingClientRect(),
      view = window.innerHeight;
    var k = still() ? 1 : Math.max(0, Math.min(1, (view * 0.72 - box.top) / box.height));
    vine.style.setProperty('--grown', k.toFixed(4));
  }

  function frame(now) {
    running = 0;
    if (now - last > 30) {
      last = now;
      panels.forEach(function (panel) {
        if (panel.seen) paint(panel, now / 1000);
      });
      growVine();
    }
    if (
      !still() &&
      !document.hidden &&
      panels.some(function (panel) {
        return panel.seen;
      })
    )
      running = requestAnimationFrame(frame);
  }
  function start() {
    if (!running) running = requestAnimationFrame(frame);
  }

  var watch = new IntersectionObserver(
    function (entries) {
      entries.forEach(function (entry) {
        panels.forEach(function (panel) {
          if (panel.row === entry.target) panel.seen = entry.isIntersecting;
        });
      });
      start();
    },
    { rootMargin: '15% 0px' }
  );
  rows.forEach(function (row) {
    watch.observe(row);
  });
  document.addEventListener('visibilitychange', start);
  window.addEventListener('resize', start);
  // paint again when motion is switched on or off, not for every other change of the class
  var wasStill = still();
  new MutationObserver(function () {
    if (still() === wasStill) return;
    wasStill = still();
    start();
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
})();
