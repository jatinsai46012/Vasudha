// Footer scene: a wheat field at night. The wheat bends to the cursor, fireflies
// gather round the names, a tractor crosses with its lamps on and stars fall now and then.
(function () {
  'use strict';

  var canvas = document.getElementById('nightField');
  if (!canvas) return;
  var footer = canvas.closest('footer');
  var g = canvas.getContext('2d');
  var TAU = Math.PI * 2;
  var W = 0,
    H = 0,
    visible = false,
    running = 0,
    last = 0;
  var stars = [],
    wheat = [],
    flies = [],
    falls = [];
  var mouse = { x: -999, y: -999, vx: 0 };
  var rise = 0;

  function still() {
    return (
      document.body.classList.contains('rm') || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }
  function light() {
    return document.body.classList.contains('perf');
  }
  function rnd(a, b) {
    return a + Math.random() * (b - a);
  }

  function size() {
    var ratio = Math.min(window.devicePixelRatio || 1, light() ? 1 : [1.4, 1, 0.8, 0.7][Pace.level]);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function plant() {
    size();
    stars = [];
    for (var s = 0; s < W / 9; s++)
      stars.push({
        x: Math.random() * W,
        y: Math.pow(Math.random(), 1.6) * H * 0.75,
        r: rnd(0.5, 1.7),
        p: rnd(0, TAU)
      });
    wheat = [];
    [
      [0.62, 46, 10],
      [0.8, 74, 13],
      [1, 112, 17]
    ].forEach(function (row, n) {
      for (var x = -10; x < W + 20; x += row[2] * (light() ? 1.7 : 1))
        wheat.push({
          x: x + rnd(-4, 4),
          row: n,
          tall: row[1] * rnd(0.78, 1.16),
          bend: 0,
          v: 0,
          p: rnd(0, TAU)
        });
    });
    flies = [];
    for (var f = 0; f < (light() ? 14 : 34); f++)
      flies.push({ x: Math.random() * W, y: rnd(H * 0.3, H), p: rnd(0, TAU), home: f });
  }

  function sky(t) {
    var moonX = W * 0.86,
      moonY = 120 - rise * 30,
      glow = g.createRadialGradient(moonX, moonY, 0, moonX, moonY, 250);
    glow.addColorStop(0, 'rgba(255,240,206,.4)');
    glow.addColorStop(1, 'rgba(255,220,160,0)');
    g.fillStyle = glow;
    g.fillRect(moonX - 250, moonY - 250, 500, 500);
    g.fillStyle = '#ffeecb';
    circle(moonX, moonY, 34);
    g.fillStyle = 'rgba(214,184,140,.45)';
    circle(moonX - 9, moonY - 7, 8);
    circle(moonX + 12, moonY + 8, 6);
    circle(moonX + 4, moonY - 15, 4);
    g.fillStyle = '#fff';
    stars.forEach(function (s) {
      g.globalAlpha = 0.35 + 0.5 * Math.abs(Math.sin(t * 0.9 + s.p));
      circle(s.x, s.y, s.r);
    });
    g.globalAlpha = 1;
    if (Math.random() < 0.006 && falls.length < 2)
      falls.push({ x: rnd(W * 0.1, W * 0.8), y: rnd(10, H * 0.2), a: 0 });
    falls = falls.filter(function (f) {
      f.a += 0.03;
      f.x += 13;
      f.y += 6;
      var tail = g.createLinearGradient(f.x, f.y, f.x - 130, f.y - 60);
      tail.addColorStop(0, 'rgba(255,246,220,' + (1 - f.a) + ')');
      tail.addColorStop(1, 'rgba(255,246,220,0)');
      g.strokeStyle = tail;
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(f.x, f.y);
      g.lineTo(f.x - 130, f.y - 60);
      g.stroke();
      return f.a < 1;
    });
  }

  function circle(x, y, r) {
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }

  function tractor(t) {
    var x = ((t * 46) % (W + 700)) - 260,
      y = H - 96 + Math.sin(t * 9) * 1.3;
    if (x > W + 200) return;
    var beam = g.createLinearGradient(x + 60, 0, x + 330, 0);
    beam.addColorStop(0, 'rgba(255,232,170,.5)');
    beam.addColorStop(1, 'rgba(255,232,170,0)');
    g.fillStyle = beam;
    g.beginPath();
    g.moveTo(x + 60, y - 22);
    g.lineTo(x + 330, y - 62);
    g.lineTo(x + 330, y + 46);
    g.fill();
    g.fillStyle = '#a83a22';
    g.fillRect(x, y - 38, 58, 24);
    g.fillRect(x - 30, y - 64, 36, 50);
    g.fillStyle = '#ffdca0';
    g.fillRect(x - 25, y - 59, 24, 20);
    g.fillStyle = '#5a5f74';
    g.fillRect(x + 36, y - 60, 6, 24);
    g.fillStyle = 'rgba(200,205,225,.25)';
    for (var s = 0; s < 4; s++)
      circle(x + 38 - s * 11, y - 68 - s * 11 + Math.sin(t * 3 + s) * 3, 5 + s * 3.4);
    wheel(x - 16, y - 8, 23, t);
    wheel(x + 46, y, 15, t);
  }
  function wheel(x, y, r, t) {
    g.fillStyle = '#15121c';
    circle(x, y, r);
    g.fillStyle = '#d99a3c';
    circle(x, y, r * 0.46);
    g.strokeStyle = '#15121c';
    g.lineWidth = 2;
    for (var k = 0; k < 3; k++) {
      var a = t * 3 + (k * TAU) / 6;
      g.beginPath();
      g.moveTo(x - Math.cos(a) * r * 0.44, y - Math.sin(a) * r * 0.44);
      g.lineTo(x + Math.cos(a) * r * 0.44, y + Math.sin(a) * r * 0.44);
      g.stroke();
    }
  }

  function stalks(t, row) {
    var base = H + 4 - [52, 24, 0][row],
      tone = [
        ['#2b2a45', '#4b4460'],
        ['#4b3a34', '#8a6a3c'],
        ['#6a4c26', '#e0a84a']
      ][row];
    g.lineCap = 'round';
    wheat.forEach(function (s) {
      if (s.row !== row) return;
      var tall = s.tall * rise,
        dx = s.x - mouse.x,
        near = Math.exp((-dx * dx) / 7000) * (mouse.y > base - tall * 1.7 ? 1 : 0);
      var push = near * ((dx > 0 ? 1 : -1) * 0.6 + mouse.vx * 0.035);
      s.v += (push - s.bend) * 0.13 - s.v * 0.17;
      s.bend += s.v;
      var lean = s.bend + Math.sin(t * 1.25 + s.x * 0.012 + s.p * 0.2) * 0.13,
        tx = s.x + Math.sin(lean) * tall,
        ty = base - Math.cos(lean) * tall;
      g.strokeStyle = tone[0];
      g.lineWidth = 1.6 + row * 0.7;
      g.beginPath();
      g.moveTo(s.x, base);
      g.quadraticCurveTo(s.x, base - tall * 0.6, tx, ty);
      g.stroke();
      g.fillStyle = tone[1];
      for (var k = 0; k < 4; k++) {
        g.save();
        g.translate(
          tx + (k % 2 ? 1 : -1) * (1.4 + row * 0.8) - Math.sin(lean) * k * 6,
          ty + k * (4 + row * 1.6)
        );
        g.rotate(lean + (k % 2 ? 0.45 : -0.45));
        g.beginPath();
        g.ellipse(0, 0, 1.8 + row * 0.9, 4 + row * 2, 0, 0, TAU);
        g.fill();
        g.restore();
      }
    });
  }

  function fireflies(t) {
    var marks = footer.querySelectorAll('.cr-team .mono'),
      box = canvas.getBoundingClientRect();
    g.globalCompositeOperation = 'lighter';
    flies.forEach(function (f) {
      var tx = W * (0.5 + 0.46 * Math.sin(t * 0.13 + f.p * 3)),
        ty = H * (0.62 + 0.3 * Math.sin(t * 0.21 + f.p * 5));
      if (marks.length && f.home % 2) {
        var r = marks[f.home % marks.length].getBoundingClientRect(),
          a = t * 1.1 + f.p;
        tx = r.left - box.left + r.width / 2 + Math.cos(a) * 54;
        ty = r.top - box.top + r.height / 2 + Math.sin(a) * 46;
      }
      f.x += (tx - f.x) * 0.02 + Math.sin(t * 2 + f.p) * 0.5;
      f.y += (ty - f.y) * 0.02 + Math.cos(t * 2.4 + f.p) * 0.5;
      var on = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.6 + f.p * 4)),
        fill = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, 15);
      fill.addColorStop(0, 'rgba(236,255,150,' + on + ')');
      fill.addColorStop(0.25, 'rgba(200,240,90,' + on * 0.45 + ')');
      fill.addColorStop(1, 'rgba(170,220,60,0)');
      g.fillStyle = fill;
      g.fillRect(f.x - 15, f.y - 15, 30, 30);
    });
    g.globalCompositeOperation = 'source-over';
  }

  function frame(now) {
    running = 0;
    if (now - last > 28) {
      last = now;
      var t = now / 1000,
        box = footer.getBoundingClientRect();
      var target = still()
        ? 1
        : Math.max(
            0,
            Math.min(1, ((window.innerHeight - box.top) / Math.min(box.height, window.innerHeight)) * 1.1)
          );
      rise += (target - rise) * (still() ? 1 : 0.08);
      /* only the part of the field that is on the screen */
      var top = Math.max(0, -box.top - 4),
        end = Math.min(H, window.innerHeight - box.top + 4);
      g.save();
      g.beginPath();
      g.rect(0, top, W, Math.max(0, end - top));
      g.clip();
      g.clearRect(0, top, W, Math.max(0, end - top));
      sky(t);
      stalks(t, 0);
      tractor(still() ? 9 : t);
      stalks(t, 1);
      stalks(t, 2);
      fireflies(t);
      g.restore();
      mouse.vx *= 0.9;
    }
    if (visible && !still() && !document.hidden) running = requestAnimationFrame(frame);
  }
  function start() {
    if (!running) running = requestAnimationFrame(frame);
  }

  footer.addEventListener(
    'pointermove',
    function (e) {
      var r = canvas.getBoundingClientRect(),
        x = e.clientX - r.left;
      mouse.vx = Math.max(-20, Math.min(20, x - mouse.x));
      mouse.x = x;
      mouse.y = e.clientY - r.top;
    },
    { passive: true }
  );
  footer.addEventListener('pointerleave', function () {
    mouse.x = mouse.y = -999;
  });
  new IntersectionObserver(
    function (entries) {
      visible = entries[0].isIntersecting;
      if (visible) start();
    },
    { rootMargin: '-2px' }
  ).observe(footer);
  new ResizeObserver(function () {
    plant();
    start();
  }).observe(canvas);
  document.addEventListener('visibilitychange', function () {
    if (visible) start();
  });
})();
