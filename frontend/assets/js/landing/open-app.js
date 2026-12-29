// Countdown at the end and the way into the app.

'use strict';

// Countdown + portal transition
var portal = $('#portal'),
  fin = $('#s8'),
  ring = $('#ring'),
  cd = $('#cd'),
  stay = $('#stay'),
  finNote = $('#finNote');
var going = false,
  off = false,
  tm = null,
  iv = null;
function openApp(e) {
  if (e && e.preventDefault) e.preventDefault();
  if (going) return;
  going = true;
  var cx = e && e.clientX ? e.clientX : window.innerWidth / 2;
  var cy = e && e.clientY ? e.clientY : window.innerHeight / 2;
  /* the film: the bot dives into the light and the camera follows it through the clouds */
  var V = window.Voyage;
  if (
    V &&
    V.go(
      function () {
        if (!(window.bhGoto && window.bhGoto('login'))) window.location.href = 'bhoomi.html';
      },
      V.opts('bhoomi', cx, cy)
    )
  ) {
    window.dispatchEvent(new CustomEvent('bh:portal', { detail: { x: cx, y: cy } }));
    return;
  }
  if (portal) {
    portal.style.setProperty('--px', cx + 'px');
    portal.style.setProperty('--py', cy + 'px');
    portal.classList.add('o');
  }
  setTimeout(
    function () {
      if (!(window.bhGoto && window.bhGoto('login'))) window.location.href = 'bhoomi.html';
    },
    reduce ? 200 : 1050
  );
}
$$('a[href="bhoomi.html"]').forEach(function (a) {
  on(a, 'click', openApp);
});
function beat() {
  if (!cd) return;
  cd.classList.remove('beat');
  void cd.offsetWidth;
  cd.classList.add('beat');
}
function stopCd() {
  clearTimeout(tm);
  clearInterval(iv);
  tm = iv = null;
  if (ring) ring.classList.remove('run');
  if (cd) {
    cd.textContent = '5';
    cd.classList.remove('beat');
  }
}
function startCd() {
  if (off || going || reduce) return;
  stopCd();
  var n = 5;
  if (cd) cd.textContent = n;
  if (ring) {
    void ring.offsetWidth;
    ring.classList.add('run');
  }
  beat();
  iv = setInterval(function () {
    n--;
    if (cd) cd.textContent = Math.max(n, 0);
    beat();
    if (n <= 0) clearInterval(iv);
  }, 1000);
  tm = setTimeout(function () {
    openApp();
  }, 5000);
}
if (fin) {
  new IntersectionObserver(
    function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting) startCd();
        else stopCd();
      });
    },
    { threshold: 0.6 }
  ).observe(fin);
}
on(stay, 'click', function () {
  off = true;
  stopCd();
  if (cd) cd.textContent = '∞';
  if (finNote) finNote.textContent = 'Auto-open is off. Use "Open VASUDHA now" when you are ready.';
});
window.addEventListener('pageshow', function (e) {
  if (!e.persisted) return;
  going = false;
  off = false;
  if (portal) portal.classList.remove('o');
  if (pre && pre.parentNode) pre.parentNode.removeChild(pre);
  body.classList.add('ready', 'anim');
  stopCd();
  pendingHero.forEach(function (el) {
    el.classList.add('in');
  });
  if (dev) dev.classList.remove('in');
});
