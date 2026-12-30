// The small app window: bars, typing and tilt.

'use strict';

// Device mockup: bars, percentages, typing, tilt
var dev = $('#dev'),
  devOn = false,
  typed = $('#typed');
if (dev) {
  $$('.m u', dev).forEach(function (u, i) {
    u.style.setProperty('--bd', (0.2 + i * 0.13).toFixed(2) + 's');
  });
  new IntersectionObserver(
    function (es) {
      es.forEach(function (e) {
        devOn = e.isIntersecting;
        dev.classList.toggle('in', devOn);
        if (devOn) $$('.pc', dev).forEach(countPct);
      });
    },
    { threshold: 0.22 }
  ).observe(dev);
}
var PLACES = [
  'Guntur',
  'Kurnool',
  'Anantapur',
  'Nellore',
  'Tirupati',
  'Vijayawada',
  'Rajahmundry',
  'Visakhapatnam'
];
var pIdx = 0,
  cIdx = 0,
  deleting = false;
function typeTick() {
  if (!typed) return;
  if (document.hidden) return setTimeout(typeTick, 400);
  if (!devOn) return setTimeout(typeTick, 350);
  var word = PLACES[pIdx];
  if (!deleting) {
    cIdx++;
    typed.textContent = word.slice(0, cIdx);
    if (cIdx >= word.length) {
      deleting = true;
      return setTimeout(typeTick, 1500);
    }
    return setTimeout(typeTick, 85 + Math.random() * 70);
  }
  cIdx--;
  typed.textContent = word.slice(0, Math.max(0, cIdx));
  if (cIdx <= 0) {
    deleting = false;
    pIdx = (pIdx + 1) % PLACES.length;
    return setTimeout(typeTick, 420);
  }
  return setTimeout(typeTick, 42);
}
if (typed) {
  if (reduce) {
    typed.textContent = PLACES[0];
  } else {
    typed.textContent = '';
    setTimeout(typeTick, 600);
  }
}
if (dev && !reduce) {
  on(
    document,
    'pointermove',
    function (e) {
      if (!devOn) return;
      var x = e.clientX / window.innerWidth - 0.5,
        y = e.clientY / window.innerHeight - 0.5;
      dev.style.setProperty('--rx', (x * 14).toFixed(2) + 'deg');
      dev.style.setProperty('--ry', (-y * 10).toFixed(2) + 'deg');
    },
    { passive: true }
  );
}
