// The air over the fields: leaves, dandelion seeds and pollen by day, fireflies and
// falling stars on the dark pages, with now and then a flock of birds. Everything
// drifts with the scroll and gives way to the cursor.
(function () {
  'use strict';

  var calm = window.Speed.calm;
  var canvas = document.createElement('canvas');
  var g = canvas.getContext('2d');
  var TAU = Math.PI * 2;
  var W = 0,
    H = 0,
    items = [],
    birds = null,
    meteor = null;
  var last = 0,
    lastScroll = window.pageYOffset,
    lift = 0,
    gust = 0,
    day = 0;
  var scrolled = window.pageYOffset,
    looked = -999,
    bright = 0;
  var mouse = { x: -999, y: -999 };
  var LEAVES = ['#8fb056', '#6fa646', '#c98a3a', '#e0a84a', '#a4552f'];

  canvas.className = 'wind';
  canvas.setAttribute('aria-hidden', 'true');

  // one firefly, painted once and stamped wherever it is needed
  var glow = document.createElement('canvas');
  glow.width = glow.height = 48;
  (function () {
    var brush = glow.getContext('2d'),
      fill = brush.createRadialGradient(24, 24, 0, 24, 24, 24);
    fill.addColorStop(0, 'rgba(240,255,170,1)');
    fill.addColorStop(0.22, 'rgba(206,240,100,.4)');
    fill.addColorStop(1, 'rgba(180,220,70,0)');
    brush.fillStyle = fill;
    brush.fillRect(0, 0, 48, 48);
  })();

  function off() {
    return calm.matches || document.body.classList.contains('rm');
  }
  function rnd(a, b) {
    return a + Math.random() * (b - a);
  }

  function resize() {
    if (calm.matches) return;
    var ratio = Math.min(window.devicePixelRatio || 1, [1.25, 1, 0.8, 0.7][Pace.level]);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * ratio;
    canvas.height = H * ratio;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    var few = document.body.classList.contains('perf') || W < 700,
      count = few ? 14 : 34;
    items = [];
    for (var i = 0; i < count; i++) {
      var near = Math.random();
      items.push({
        kind: i % 5 < 2 ? 'leaf' : i % 5 === 2 ? 'seed' : 'dust',
        x: rnd(0, W),
        y: rnd(0, H),
        near: near,
        size: 0.55 + near,
        turn: rnd(0, TAU),
        spin: rnd(-1, 1),
        vx: 0,
        vy: 0,
        colour: LEAVES[i % 5],
        phase: rnd(0, TAU)
      });
    }
  }

  // 1 on a bright page, 0 on a dark one
  function daylight() {
    if (document.querySelector('.card-auth')) return document.body.classList.contains('underground') ? 0 : 1;
    var field = document.getElementById('work');
    if (!field) return 0;
    var r = field.getBoundingClientRect();
    return r.top < H * 0.5 && r.bottom > H * 0.5 ? 1 : 0;
  }

  function leaf(it, t) {
    var s = 7 * it.size;
    g.save();
    g.translate(it.x, it.y);
    g.rotate(it.turn);
    g.scale(1, 0.25 + 0.75 * Math.abs(Math.sin(t * 1.6 + it.phase)));
    g.fillStyle = it.colour;
    g.beginPath();
    g.moveTo(-s, 0);
    g.quadraticCurveTo(0, -s * 0.8, s, 0);
    g.quadraticCurveTo(0, s * 0.8, -s, 0);
    g.fill();
    g.strokeStyle = 'rgba(255,255,230,.45)';
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(-s, 0);
    g.lineTo(s, 0);
    g.stroke();
    g.restore();
  }

  function seed(it, t) {
    var s = 9 * it.size,
      tone = day > 0.5 ? 'rgba(112,96,70,' : 'rgba(255,250,236,';
    g.save();
    g.translate(it.x, it.y);
    g.rotate(Math.sin(t * 0.9 + it.phase) * 0.4);
    g.strokeStyle = tone + '.75)';
    g.lineWidth = 0.9;
    g.beginPath();
    g.moveTo(0, s);
    g.lineTo(0, 0);
    for (var k = -3; k < 4; k++) {
      g.moveTo(0, 0);
      g.lineTo(Math.sin(k * 0.36) * s, -Math.cos(k * 0.36) * s);
    }
    g.stroke();
    g.fillStyle = tone + '.95)';
    g.beginPath();
    g.ellipse(0, s * 1.15, 1.3, 3, 0, 0, TAU);
    g.fill();
    g.restore();
  }

  function dust(it, t) {
    var on = 0.3 + 0.7 * Math.max(0, Math.sin(t * 1.7 + it.phase * 3)),
      r = day > 0.5 ? 2.2 * it.size : 10 * it.size;
    if (day > 0.5) {
      g.fillStyle = 'rgba(214,150,50,' + 0.5 * on + ')';
      g.beginPath();
      g.arc(it.x, it.y, r, 0, TAU);
      g.fill();
      return;
    }
    g.globalAlpha *= on;
    g.drawImage(glow, it.x - r, it.y - r, r * 2, r * 2);
  }

  function flock(dt, t) {
    if (!birds) {
      if (Math.random() < 0.0016)
        birds = { x: -80, y: rnd(H * 0.12, H * 0.4), n: 5 + Math.floor(Math.random() * 5) };
      return;
    }
    birds.x += dt * 92;
    birds.y -= dt * 7;
    g.strokeStyle = day > 0.5 ? 'rgba(74,52,30,.6)' : 'rgba(255,236,206,.55)';
    g.lineWidth = 1.8;
    g.lineCap = 'round';
    for (var i = 0; i < birds.n; i++) {
      var row = Math.ceil(i / 2),
        x = birds.x - row * 24,
        y = birds.y + (i % 2 ? -1 : 1) * row * 13,
        wing = Math.sin(t * 8 + i) * 5;
      g.beginPath();
      g.moveTo(x - 9, y - wing);
      g.quadraticCurveTo(x - 4, y - 2, x, y);
      g.quadraticCurveTo(x + 4, y - 2, x + 9, y - wing);
      g.stroke();
    }
    if (birds.x > W + 260) birds = null;
  }

  function fallingStar(dt) {
    if (day > 0.5) {
      meteor = null;
      return;
    }
    if (!meteor) {
      if (Math.random() < 0.0022) meteor = { x: rnd(W * 0.2, W), y: rnd(0, H * 0.25), a: 1 };
      return;
    }
    meteor.x -= dt * 760;
    meteor.y += dt * 330;
    meteor.a -= dt * 1.1;
    var tail = g.createLinearGradient(meteor.x, meteor.y, meteor.x + 170, meteor.y - 74);
    tail.addColorStop(0, 'rgba(255,248,226,' + Math.max(0, meteor.a) + ')');
    tail.addColorStop(1, 'rgba(255,248,226,0)');
    g.strokeStyle = tail;
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(meteor.x, meteor.y);
    g.lineTo(meteor.x + 170, meteor.y - 74);
    g.stroke();
    if (meteor.a <= 0) meteor = null;
  }

  var flying = 0;
  function frame(now) {
    flying = requestAnimationFrame(frame);
    if (document.hidden || now - last < (window.Speed.level === 'balanced' ? 46 : 30) || document.documentElement.classList.contains('greeting')) return;
    var dt = Math.min(0.05, (now - last) / 1000),
      t = now / 1000;
    last = now;
    g.clearRect(0, 0, W, H);
    if (off()) return;

    var y = scrolled;
    lift += (y - lastScroll) * 0.055;
    lastScroll = y;
    lift *= 0.9;
    gust = 16 + 15 * Math.sin(t * 0.23) + 9 * Math.sin(t * 0.71);
    if (now - looked > 200) {
      looked = now;
      bright = daylight();
    }
    day += (bright - day) * 0.08;

    items.forEach(function (it) {
      var dx = it.x - mouse.x,
        dy = it.y - mouse.y,
        d2 = dx * dx + dy * dy;
      if (d2 < 16000) {
        var push = (1 - d2 / 16000) * 60 * dt;
        it.vx += dx * push * 0.09;
        it.vy += dy * push * 0.09;
      }
      it.vx *= 0.94;
      it.vy *= 0.94;
      var fall = it.kind === 'leaf' ? 17 : it.kind === 'seed' ? 5 : -5;
      it.x += (gust * (0.4 + it.near) + Math.sin(t + it.phase) * 14) * dt + it.vx;
      it.y += (fall * it.size + Math.cos(t * 0.8 + it.phase) * 9) * dt + it.vy - lift * (0.35 + it.near);
      it.turn += it.spin * dt + lift * 0.004;
      if (it.x > W + 30) it.x = -20;
      if (it.x < -40) it.x = W + 20;
      if (it.y > H + 30) it.y = -20;
      if (it.y < -40) it.y = H + 20;
      g.globalAlpha = 0.45 + 0.5 * it.near;
      (it.kind === 'leaf' ? leaf : it.kind === 'seed' ? seed : dust)(it, t);
    });
    g.globalAlpha = 1;
    flock(dt, t);
    fallingStar(dt);
  }

  window.addEventListener(
    'pointermove',
    function (e) {
      if (e.pointerType !== 'touch') {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
      }
    },
    { passive: true }
  );
  window.addEventListener(
    'scroll',
    function () {
      scrolled = window.pageYOffset;
    },
    { passive: true }
  );
  window.addEventListener('resize', resize);
  window.addEventListener('pace:level', resize);
  document.body.appendChild(canvas);
  // in Light the canvas is not needed, so it is taken out and its memory given back
  function follow() {
    var none = calm.matches;
    cancelAnimationFrame(flying);
    canvas.style.display = none ? 'none' : '';
    if (none) canvas.width = canvas.height = 1;
    else {
      resize();
      flying = requestAnimationFrame(frame);
    }
  }
  window.addEventListener('speed:change', follow);
  follow();
})();
