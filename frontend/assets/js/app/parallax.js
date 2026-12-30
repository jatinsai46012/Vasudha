// Scroll parallax, card tilt, reveals, toast and the crop ribbon.

'use strict';

// Momentum scroll + parallax
var SC = { cur: 0, tgt: 0, raf: 0, on: false };
var scroller = $('#scroller');
var nodes = [];
function cacheLayers() {
  nodes = [];
  document.querySelectorAll('#scene .ly').forEach(function (n) {
    nodes.push([n, parseFloat(n.getAttribute('data-p')) || 0]);
  });
}
var heroVis = true,
  pointer = { x: 0, y: 0, tx: 0, ty: 0 };

function setHeights() {
  document.body.style.height = '';
}
function tick() {
  SC.raf = 0;
  var y = window.pageYOffset || document.documentElement.scrollTop;
  SC.cur += (y - SC.cur) * (RM ? 1 : 0.11);
  if (Math.abs(y - SC.cur) < 0.4) SC.cur = y;
  if (SC.on) scroller.style.transform = 'translate3d(0,' + (-SC.cur).toFixed(2) + 'px,0)';
  pointer.x += (pointer.tx - pointer.x) * 0.07;
  pointer.y += (pointer.ty - pointer.y) * 0.07;
  if (heroVis && !RM) {
    var p = SC.cur;
    for (var i = 0; i < nodes.length; i++) {
      var d = nodes[i][1];
      nodes[i][0].style.transform =
        'translate3d(' +
        (pointer.x * d * 22).toFixed(2) +
        'px,' +
        (-p * d * 0.42 + pointer.y * d * 14).toFixed(2) +
        'px,0)';
    }
  }
  var need =
    Math.abs(y - SC.cur) > 0.4 ||
    Math.abs(pointer.tx - pointer.x) > 0.002 ||
    Math.abs(pointer.ty - pointer.y) > 0.002;
  if (need) SC.raf = requestAnimationFrame(tick);
}
function kick() {
  if (!SC.raf) SC.raf = requestAnimationFrame(tick);
}

function initScroll() {
  cacheLayers();
  SC.on = false; /* native scroll: zero layout risk; camera lag comes from the lerped parallax */
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener(
    'resize',
    function () {
      cacheLayers();
      kick();
    },
    { passive: true }
  );
  kick();
}
function teardownScroll() {
  scroller.style.transform = '';
  SC.on = false;
}

/* pointer tilt */
function initTilt() {
  if (window.matchMedia('(hover:none)').matches) return;
  window.addEventListener(
    'pointermove',
    function (e) {
      if (RM || PERF || !heroVis) return;
      pointer.tx = clamp((e.clientX / window.innerWidth - 0.5) * 2, -1, 1);
      pointer.ty = clamp((e.clientY / window.innerHeight - 0.5) * 2, -1, 1);
      kick();
    },
    { passive: true }
  );
  var pn = $('.panel');
  pn.addEventListener(
    'pointermove',
    function (e) {
      if (RM || PERF) return;
      var r = pn.getBoundingClientRect();
      var rx = ((e.clientY - r.top) / r.height - 0.5) * -4,
        ry = ((e.clientX - r.left) / r.width - 0.5) * 5;
      pn.style.transform =
        'perspective(900px) rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg)';
    },
    { passive: true }
  );
  pn.addEventListener(
    'pointerleave',
    function () {
      pn.style.transform = '';
    },
    { passive: true }
  );
}

// Reveals
var io;
function initReveal() {
  io = new IntersectionObserver(
    function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add('in');
          io.unobserve(e.target);
        }
      });
    },
    { rootMargin: '-8% 0px -12% 0px', threshold: 0.05 }
  );
  document.querySelectorAll('.rv,.rv-mask').forEach(function (n) {
    io.observe(n);
  });
  new IntersectionObserver(
    function (es) {
      heroVis = es[0].isIntersecting;
      document.body.classList.toggle('hero-off', !heroVis);
      if (heroVis) kick();
    },
    { threshold: 0, rootMargin: '-2px' }
  ).observe($('#hero'));
}

// Toast
var tT = 0;
function toast(m) {
  var t = $('#toast');
  t.textContent = m;
  t.classList.add('on');
  clearTimeout(tT);
  tT = setTimeout(function () {
    t.classList.remove('on');
  }, 2600);
}

// Marquee
function initMarq() {
  var g = $('#marq'),
    i,
    frag = document.createDocumentFragment();
  g.textContent = '';
  var words = [
    'Paddy · వరి',
    'Cotton · ప్రత్తి',
    'Groundnut · వేరుశనగ',
    'Chilli · మిరప',
    'Turmeric · పసుపు',
    'Red gram · కంది',
    'Mango · మామిడి',
    'Cashew · జీడి',
    'Bajra · సజ్జ',
    'Ragi · రాగి'
  ];
  for (var pass = 0; pass < 2; pass++) {
    var s = el('span');
    for (i = 0; i < words.length; i++) {
      var w = words[i].split(' · ');
      s.appendChild(el('em', null, w[0]));
      var te = el('span', 'te', w[1]);
      te.setAttribute('lang', 'te');
      s.appendChild(te);
      if (i < words.length - 1) s.appendChild(el('b', null, '◆'));
    }
    frag.appendChild(s);
  }
  g.appendChild(frag);
}
