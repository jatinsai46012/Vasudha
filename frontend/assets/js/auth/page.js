// Shortcuts, background and top bar of the sign-in pages.

'use strict';

var reduce = window.Speed.calm.matches;
window.addEventListener('speed:change', function () {
  reduce = window.Speed.calm.matches;
});
function $(s, c) {
  return (c || document).querySelector(s);
}
function $$(s, c) {
  return Array.prototype.slice.call((c || document).querySelectorAll(s));
}
function on(el, ev, fn, opt) {
  if (el) el.addEventListener(ev, fn, opt || false);
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

// Background: stars, fireflies
var stars = $('#stars');
if (stars) {
  for (var i = 0; i < 46; i++) {
    var s = document.createElement('i');
    var sz = (1 + Math.random() * 1.8).toFixed(1);
    s.style.left = (Math.random() * 100).toFixed(1) + '%';
    s.style.top = (Math.random() * 52).toFixed(1) + '%';
    s.style.width = s.style.height = sz + 'px';
    s.style.animationDelay = (-Math.random() * 4).toFixed(2) + 's';
    s.style.animationDuration = (2.6 + Math.random() * 3).toFixed(2) + 's';
    stars.appendChild(s);
  }
}
$$('.bg .fl').forEach(function (f, i) {
  f.style.animationDelay = -i * 1.1 + 's';
  f.style.animationDuration = 4.5 + i * 0.7 + 's';
});

// Top bar shrink
var topBar = $('#top');
on(
  window,
  'scroll',
  function () {
    if (topBar) topBar.classList.toggle('scrolled', (window.pageYOffset || 0) > 30);
  },
  { passive: true }
);
