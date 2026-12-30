// Below the sign-in form: scroll down through the soil to the ground water.
// One sticky canvas shows the cut through the earth; the scroll position is the camera.
(function () {
  'use strict';

  var section = document.getElementById('below');
  var canvas = document.getElementById('belowArt');
  if (!section || !canvas) return;

  var g = canvas.getContext('2d');
  var TAU = Math.PI * 2;
  var stops = Array.prototype.slice.call(section.querySelectorAll('.layer'));
  var W = 0,
    H = 0,
    camera = 0,
    torch = { x: 0.5, y: 0.5 },
    aim = { x: 0.5, y: 0.5 };
  var LIP = 60; // the grass stands this far above the section
  var screenful = 0, // one step of depth, in pixels
    flat = false; // Light: the whole walk is one still picture
  var visible = false,
    running = 0,
    last = 0,
    current = -1;
  var stones = [],
    roots = [];

  function still() {
    return window.Speed.calm.matches;
  }
  function rand(n) {
    var s = Math.sin(n * 91.7 + 47.3) * 43758.5453;
    return s - Math.floor(s);
  }
  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }

  /* ---------- the earth, measured in screens ---------- */

  var LAYERS = [
    { from: 0, top: '#7a5236', bottom: '#5a3823' },
    { from: 0.95, top: '#a4562f', bottom: '#7d3d22' },
    { from: 1.95, top: '#c08a4c', bottom: '#8f6233' },
    { from: 2.95, top: '#57483f', bottom: '#2f2723' }
  ];
  var WATER = 3.62;

  function build() {
    stones = [];
    for (var i = 0; i < 210; i++) {
      var y = 0.12 + rand(i) * 3.5,
        deep = y > 2.9;
      stones.push({
        x: rand(i * 3),
        y: y,
        r: (deep ? 9 : 4) + rand(i * 7) * (deep ? 27 : 15),
        turn: rand(i * 5) * 3,
        light: rand(i * 11)
      });
    }
    roots = [];
    [0.16, 0.5, 0.84].forEach(function (x, n) {
      for (var k = 0; k < 5; k++)
        branch(x, 0.02, 0.75 + k * 0.42, 1.5 + rand(n * 9 + k) * 1.4, 9 - (k % 3) * 2, n * 50 + k * 7, 0);
    });
  }

  // x is a share of the width, y is in screens
  function branch(x, y, angle, length, width, seed, depth) {
    var points = [[x, y]],
      steps = 18;
    for (var i = 0; i < steps; i++) {
      angle = clamp(angle + (rand(seed + i * 1.7) - 0.5) * 0.62, 0.25, Math.PI - 0.25);
      x += ((Math.cos(angle) * length) / steps) * 0.42;
      y += (Math.sin(angle) * length) / steps;
      points.push([x, y]);
      if (depth < 2 && i > 2 && i % 4 === seed % 4)
        branch(x, y, angle + (i % 8 < 4 ? 0.8 : -0.8), length * 0.36, width * 0.5, seed + i * 13, depth + 1);
    }
    roots.push({ points: points, width: width });
  }

  /* ---------- painting ---------- */

  function screenY(world) {
    return LIP + (world - camera) * screenful;
  }

  function soil(t) {
    LAYERS.forEach(function (layer, n) {
      var next = LAYERS[n + 1] ? LAYERS[n + 1].from : 4.4,
        y0 = screenY(layer.from),
        y1 = screenY(next);
      if (y1 < -60 || y0 > H + 60) return;
      var fill = g.createLinearGradient(0, y0, 0, y1);
      fill.addColorStop(0, layer.top);
      fill.addColorStop(1, layer.bottom);
      g.fillStyle = fill;
      g.beginPath();
      g.moveTo(0, y1 + 60);
      for (var x = 0; x <= W + 30; x += 30)
        g.lineTo(x, y0 + Math.sin(x * 0.009 + n * 3) * (n ? 20 : 6) + Math.sin(x * 0.031 + n) * (n ? 7 : 2));
      g.lineTo(W, y1 + 60);
      g.fill();
    });
    stones.forEach(function (s, i) {
      var y = screenY(s.y);
      if (y < -60 || y > H + 60) return;
      g.save();
      g.translate(s.x * W, y);
      g.rotate(s.turn);
      g.fillStyle = 'rgba(18,8,3,.34)';
      ellipse(2, 5, s.r * 1.3, s.r * 0.9);
      g.fillStyle = s.light > 0.5 ? 'rgba(255,226,186,.32)' : 'rgba(120,84,60,.75)';
      ellipse(0, 0, s.r * 1.3, s.r * 0.86);
      g.fillStyle = 'rgba(255,244,220,.18)';
      ellipse(-s.r * 0.3, -s.r * 0.3, s.r * 0.6, s.r * 0.26);
      if (i % 29 === 7) shell(s.r);
      g.restore();
    });
  }

  function ellipse(x, y, rx, ry) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, TAU);
    g.fill();
  }

  // a fossil shell in some of the stones
  function shell(r) {
    g.strokeStyle = 'rgba(255,236,200,.7)';
    g.lineWidth = 2.4;
    g.beginPath();
    for (var a = 0; a < 15; a += 0.3) g.lineTo(Math.cos(a) * a * r * 0.055, Math.sin(a) * a * r * 0.055);
    g.stroke();
  }

  function drawRoots(t) {
    var reach = flat ? 9 : camera + 0.86; // roots grow just ahead of the camera
    g.lineCap = g.lineJoin = 'round';
    roots.forEach(function (root, n) {
      var first = root.points[0][1];
      if (first > reach || root.points[root.points.length - 1][1] < camera - 0.4) return;
      [
        ['rgba(40,18,6,.4)', 1.7, 3],
        ['#e9cf9c', 1, 0],
        ['rgba(255,250,226,.55)', 0.3, -1]
      ].forEach(function (pen) {
        g.strokeStyle = pen[0];
        g.lineWidth = Math.max(0.8, root.width * pen[1]);
        g.beginPath();
        for (var i = 0; i < root.points.length; i++) {
          var p = root.points[i];
          if (p[1] > reach) break;
          var x = p[0] * W + Math.sin(t * 0.8 + p[1] * 5 + n) * 1.6,
            y = screenY(p[1]) + pen[2];
          if (i) g.lineTo(x, y);
          else g.moveTo(x, y);
        }
        g.stroke();
      });
      // food for the plant runs up the thicker roots
      if (root.width > 6) {
        for (var k = 0; k < 3; k++) {
          var at = root.points.length - 1 - ((t * 1.6 + k * 6 + n) % (root.points.length - 1)),
            a = root.points[Math.floor(at)],
            y2 = screenY(a[1]);
          if (a[1] < reach && y2 > 0 && y2 < H) spark(a[0] * W, y2, k % 2 ? '255,214,110' : '140,224,255');
        }
      }
    });
  }

  function spark(x, y, colour) {
    var r = 11,
      fill = g.createRadialGradient(x, y, 0, x, y, r);
    fill.addColorStop(0, 'rgba(' + colour + ',1)');
    fill.addColorStop(0.35, 'rgba(' + colour + ',.5)');
    fill.addColorStop(1, 'rgba(' + colour + ',0)');
    g.fillStyle = fill;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  function life(t) {
    // earthworms
    [
      [0.62, 0.55, 1],
      [1.45, 0.2, -1],
      [2.35, 0.7, 1]
    ].forEach(function (w, n) {
      var y = screenY(w[0]),
        x = ((((w[1] * W + t * 16 * w[2]) % (W + 200)) + W + 200) % (W + 200)) - 100;
      if (y < -40 || y > H + 40) return;
      g.strokeStyle = '#eba592';
      g.lineWidth = 11;
      g.beginPath();
      for (var i = 0; i < 13; i++) g.lineTo(x - i * 9 * w[2], y + Math.sin(t * 4 + i * 0.7 + n) * 8);
      g.stroke();
      g.strokeStyle = 'rgba(180,90,80,.8)';
      g.lineWidth = 12;
      g.beginPath();
      g.moveTo(x - 27 * w[2], y + Math.sin(t * 4 + 2.1 + n) * 8);
      g.lineTo(x - 38 * w[2], y + Math.sin(t * 4 + 2.9 + n) * 8);
      g.stroke();
    });
    // an ant road
    var road = screenY(1.72);
    if (road > -80 && road < H + 80) {
      g.strokeStyle = 'rgba(40,16,6,.6)';
      g.lineWidth = 24;
      g.beginPath();
      for (var x = -20; x <= W + 20; x += 20) g.lineTo(x, road + Math.sin(x * 0.008) * 34);
      g.stroke();
      g.fillStyle = '#1b0c06';
      for (var a = 0; a < 16; a++) {
        var ax = (((a * W) / 16 + t * 34) % (W + 40)) - 20,
          ay = road + Math.sin(ax * 0.008) * 34 + 4;
        ellipse(ax, ay, 5, 3.4);
        ellipse(ax + 6, ay - 1, 3.2, 2.8);
        ellipse(ax - 7, ay, 4.4, 3.6);
        if (a % 3 === 0) {
          g.fillStyle = '#a9d468';
          ellipse(ax + 3, ay - 9, 8, 4);
          g.fillStyle = '#1b0c06';
        }
      }
    }
    // seeds that wake up as you pass
    for (var s = 0; s < 9; s++) {
      var sx = (0.07 + s * 0.11) * W,
        sy = 0.26 + rand(s * 4) * 0.4,
        y3 = screenY(sy),
        open = flat ? 1 : clamp((camera + 0.75 - sy) * 2.4, 0, 1);
      if (y3 < -80 || y3 > H + 60) continue;
      g.strokeStyle = '#b9e07c';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(sx, y3);
      g.quadraticCurveTo(sx + 16 * open, y3 - 26 * open, sx + 4, y3 - 58 * open);
      g.stroke();
      g.fillStyle = '#d9a15a';
      ellipse(sx, y3, 11, 8);
      if (open > 0.5) {
        g.fillStyle = '#a4d468';
        ellipse(sx - 5, y3 - 60 * open, 10 * open, 5);
        ellipse(sx + 13, y3 - 62 * open, 10 * open, 5);
      }
    }
  }

  function groundWater(t) {
    var y = screenY(WATER);
    for (var d = 0; d < 26; d++) {
      var fall = (t * 0.35 + rand(d)) % 1,
        dy = screenY(2.7 + fall * (WATER - 2.7));
      if (dy < -20 || dy > H + 20) continue;
      g.fillStyle = 'rgba(150,222,255,.9)';
      g.beginPath();
      g.moveTo(rand(d * 3) * W, dy - 12);
      g.quadraticCurveTo(rand(d * 3) * W + 6, dy + 2, rand(d * 3) * W, dy + 4);
      g.quadraticCurveTo(rand(d * 3) * W - 6, dy + 2, rand(d * 3) * W, dy - 12);
      g.fill();
    }
    if (y > H + 40) return;
    for (var n = 0; n < 3; n++) {
      g.fillStyle = ['rgba(80,190,226,.6)', 'rgba(34,130,186,.7)', 'rgba(12,70,124,.88)'][n];
      g.beginPath();
      g.moveTo(0, H + 10);
      for (var x = 0; x <= W + 20; x += 20)
        g.lineTo(x, y + n * 34 + Math.sin(x * 0.011 + t * (1.6 - n * 0.3) + n) * 12);
      g.lineTo(W, H + 10);
      g.fill();
    }
    g.strokeStyle = 'rgba(255,255,255,.4)';
    g.lineWidth = 2;
    for (var c = 0; c < 30; c++) {
      var cx = (rand(c) * W + t * 18) % W,
        cy = y + 40 + rand(c * 5) * H * 0.6;
      g.beginPath();
      g.moveTo(cx, cy);
      g.quadraticCurveTo(cx + 26, cy - 8 + Math.sin(t * 2 + c) * 5, cx + 54, cy);
      g.stroke();
    }
  }

  // it gets darker on the way down; the torch follows the cursor
  function darkness() {
    if (flat) {
      var deep = g.createLinearGradient(0, LIP, 0, H);
      deep.addColorStop(0, 'rgba(8,4,6,0)');
      deep.addColorStop(1, 'rgba(8,4,6,.55)');
      g.fillStyle = deep;
      g.fillRect(0, LIP, W, H);
      return;
    }
    var dark = clamp(camera * 0.36, 0, 0.8);
    if (dark < 0.02) return;
    var x = torch.x * W,
      y = torch.y * H,
      r = Math.max(W, H) * 0.62,
      fill = g.createRadialGradient(x, y, 0, x, y, r);
    fill.addColorStop(0, 'rgba(10,5,4,0)');
    fill.addColorStop(0.3, 'rgba(10,5,4,' + dark * 0.25 + ')');
    fill.addColorStop(1, 'rgba(8,4,6,' + dark + ')');
    g.fillStyle = fill;
    g.fillRect(0, 0, W, H);
    var warm = g.createRadialGradient(x, y, 0, x, y, r * 0.55);
    warm.addColorStop(0, 'rgba(255,220,150,' + dark * 0.3 + ')');
    warm.addColorStop(1, 'rgba(255,200,120,0)');
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = warm;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
  }

  function grass(t) {
    var y = screenY(0);
    if (y < -90) return;
    g.lineCap = 'round';
    for (var x = 0; x < W; x += 9) {
      var height = 24 + rand(x) * 34,
        lean = Math.sin(t * 1.8 + x * 0.02) * 9;
      g.strokeStyle = ['#4f8f3a', '#6fae4a', '#8cc757'][x % 3];
      g.lineWidth = 3.4;
      g.beginPath();
      g.moveTo(x, y + 9);
      g.quadraticCurveTo(x, y - height * 0.5, x + lean, y - height);
      g.stroke();
    }
  }

  /* ---------- loop ---------- */

  function resize() {
    flat = still();
    section.classList.toggle('flat', flat);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    screenful = flat ? window.innerHeight : H - LIP;
    var ratio = Math.min(window.devicePixelRatio || 1, 1.4);
    if (flat) ratio = Math.min(ratio, Math.sqrt(2.4e6 / Math.max(1, W * H))); // one tall picture, small in memory
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (flat) {
      camera = 0;
      picture(0);
    }
  }

  function picture(t) {
    g.clearRect(0, 0, W, H);
    soil(t);
    life(t);
    drawRoots(t);
    groundWater(t);
    darkness();
    grass(t);
  }

  function below(top) {
    var on = top < 40;
    if (document.body.classList.contains('underground') !== on) document.body.classList.toggle('underground', on);
  }

  function frame(now) {
    running = 0;
    if (flat !== still()) resize();
    if (flat) {
      below(section.getBoundingClientRect().top);
      tellPage();
      return;
    }
    if (now - last > 28) {
      last = now;
      var t = still() ? 0 : now / 1000;
      var top = section.getBoundingClientRect().top;
      camera = Math.max(0, -top / (H - LIP));
      below(top);
      torch.x += (aim.x - torch.x) * 0.12;
      torch.y += (aim.y - torch.y) * 0.12;
      picture(t);
      tellPage();
    }
    if (visible && !still()) running = requestAnimationFrame(frame);
  }
  function start() {
    if (!running) running = requestAnimationFrame(frame);
  }
  window.addEventListener('speed:change', start);

  // login.js moves Kisan Bot next to the layer being read
  function tellPage() {
    var middle = H * 0.5,
      found = -1;
    stops.forEach(function (stop, i) {
      var r = stop.getBoundingClientRect();
      if (r.top < middle && r.bottom > middle) found = i;
    });
    if (found === current) return;
    current = found;
    window.dispatchEvent(
      new CustomEvent('bh:below', { detail: { layer: found, stop: found < 0 ? null : stops[found] } })
    );
  }

  new IntersectionObserver(
    function (entries) {
      visible = entries[0].isIntersecting;
      if (visible) start();
      else if (current >= 0) {
        current = -1;
        window.dispatchEvent(new CustomEvent('bh:below', { detail: { layer: -1, stop: null } }));
      }
    },
    { rootMargin: '-2px' }
  ).observe(section);
  window.addEventListener(
    'pointermove',
    function (e) {
      aim.x = e.clientX / W;
      aim.y = e.clientY / H;
    },
    { passive: true }
  );
  window.addEventListener(
    'scroll',
    function () {
      if (visible) start();
    },
    { passive: true }
  );
  // phones send "resize" whenever the address bar slides away: the still picture stays
  var wide = window.innerWidth,
    high = window.innerHeight;
  window.addEventListener('resize', function () {
    if (flat && wide === window.innerWidth && Math.abs(high - window.innerHeight) < 140) return;
    wide = window.innerWidth;
    high = window.innerHeight;
    resize();
    start();
  });

  Array.prototype.forEach.call(document.querySelectorAll('[data-dig]'), function (button) {
    button.addEventListener('click', function () {
      var down = button.dataset.dig === 'down';
      window.scrollTo({
        top: down ? section.offsetTop + window.innerHeight * 0.5 : 0,
        behavior: still() ? 'auto' : 'smooth'
      });
    });
  });

  build();
  resize();
})();
