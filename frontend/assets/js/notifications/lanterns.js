// The sky behind the notifications. Every alert is one paper lantern: gold when it was
// delivered, red when it was not. Ringing the bell sends a wave of light through them.
(function () {
  'use strict';

  var canvas = document.getElementById('lanterns'),
    g = canvas.getContext('2d'),
    TAU = Math.PI * 2;
  var W,
    H,
    back,
    lamps = [],
    waves = [],
    t = 0,
    last = 0,
    lit = null,
    rush = 0,
    sprites = {};

  function rnd(a, b) {
    return a + Math.random() * (b - a);
  }
  function still() {
    return (
      document.body.classList.contains('rm') || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function lantern(inner, outer, halo) {
    var c = document.createElement('canvas');
    c.width = c.height = 160;
    var p = c.getContext('2d'),
      glow = p.createRadialGradient(80, 84, 6, 80, 84, 80);
    glow.addColorStop(0, 'rgba(' + halo + ',.55)');
    glow.addColorStop(0.45, 'rgba(' + halo + ',.16)');
    glow.addColorStop(1, 'rgba(' + halo + ',0)');
    p.fillStyle = glow;
    p.fillRect(0, 0, 160, 160);
    var paper = p.createRadialGradient(80, 100, 3, 80, 84, 36);
    paper.addColorStop(0, inner);
    paper.addColorStop(1, outer);
    p.fillStyle = paper;
    p.beginPath();
    p.moveTo(63, 108);
    p.bezierCurveTo(46, 84, 54, 54, 80, 53);
    p.bezierCurveTo(106, 54, 114, 84, 97, 108);
    p.closePath();
    p.fill();
    p.strokeStyle = 'rgba(80,20,10,.35)';
    p.lineWidth = 1.2;
    [-14, 0, 14].forEach(function (x) {
      p.beginPath();
      p.moveTo(80 + x * 0.55, 55);
      p.quadraticCurveTo(80 + x * 1.6, 82, 80 + x, 108);
      p.stroke();
    });
    p.fillStyle = '#fff8d8';
    p.beginPath();
    p.ellipse(80, 109, 15, 3.4, 0, 0, TAU);
    p.fill();
    return c;
  }

  function size() {
    var ratio = Math.min(
      window.devicePixelRatio || 1,
      [1.25, 1, 0.8, 0.6][window.Pace ? window.Pace.level : 0]
    );
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    // the parts that never move are painted once
    back = document.createElement('canvas');
    back.width = canvas.width;
    back.height = canvas.height;
    var p = back.getContext('2d');
    p.scale(ratio, ratio);
    var fill = p.createLinearGradient(0, 0, 0, H);
    fill.addColorStop(0, '#060818');
    fill.addColorStop(0.55, '#1a1540');
    fill.addColorStop(0.82, '#4d2446');
    fill.addColorStop(1, '#7c3540');
    p.fillStyle = fill;
    p.fillRect(0, 0, W, H);
    for (var i = 0; i < 150; i++) {
      p.globalAlpha = rnd(0.15, 0.8);
      p.fillStyle = '#fff3dd';
      p.fillRect(rnd(0, W), rnd(0, H * 0.7), rnd(0.6, 1.7), rnd(0.6, 1.7));
    }
    p.globalAlpha = 1;
    [
      ['#1a1230', 0.84, 0.03],
      ['#0a0a1c', 0.91, 0.02]
    ].forEach(function (hill, n) {
      p.fillStyle = hill[0];
      p.beginPath();
      p.moveTo(0, H);
      for (var x = 0; x <= W + 10; x += 10)
        p.lineTo(x, H * hill[1] + Math.sin(x / (W * 0.13) + n * 2) * H * hill[2] + Math.sin(x / 47) * 3);
      p.lineTo(W, H);
      p.fill();
    });
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function draw(now) {
    if (!still()) requestAnimationFrame(draw);
    var gap = now - last;
    if (document.hidden || (gap < (window.Pace && window.Pace.level ? 30 : 14) && !still())) return;
    last = now;
    var dt = Math.min(0.05, gap / 1000);
    t += dt;
    rush *= Math.pow(0.12, dt);
    g.drawImage(back, 0, 0, W, H);
    waves = waves.filter(function (wave) {
      wave.r += dt * 620;
      return wave.r < Math.max(W, H) * 1.3;
    });
    lamps.forEach(function (p) {
      p.y -= dt * p.v * (1 + rush * 16);
      p.push *= Math.pow(0.18, dt);
      var x = p.x * W + Math.sin(t * 0.5 + p.a) * 22 + p.push * p.px,
        y = p.y * H,
        size = p.s,
        light = 0.72 + 0.16 * Math.sin(t * 2.3 + p.a);
      if (p.y < -0.16) {
        p.y = 1.12;
        p.x = rnd(0.02, 0.98);
      }
      waves.forEach(function (wave) {
        var dx = x - wave.x,
          dy = y - wave.y,
          d = Math.sqrt(dx * dx + dy * dy) || 1,
          near = 1 - Math.abs(d - wave.r) / 90;
        if (near <= 0) return;
        light += near * 0.8;
        p.push = Math.max(p.push, near * 34);
        p.px = dx / d;
      });
      if (lit !== null && p.id === lit) {
        light = 1.3;
        size *= 1.5;
      }
      g.globalAlpha = Math.min(1, light * p.deep);
      g.save();
      g.translate(x, y);
      g.rotate(Math.sin(t * 0.8 + p.a) * 0.12);
      g.drawImage(sprites[p.bad ? 'bad' : 'good'], -size, -size, size * 2, size * 2);
      g.restore();
    });
    g.globalAlpha = 1;
    waves.forEach(function (wave) {
      var fade = 1 - wave.r / (Math.max(W, H) * 1.3);
      g.strokeStyle = 'rgba(255,214,130,' + 0.5 * fade * fade + ')';
      g.lineWidth = 2 + fade * 5;
      g.beginPath();
      g.arc(wave.x, wave.y, wave.r, 0, TAU);
      g.stroke();
    });
  }

  sprites.good = lantern('#fffbe0', '#ff9c3a', '255,176,74');
  sprites.bad = lantern('#ffe3cf', '#d8343a', '255,84,74');
  size();
  window.addEventListener('resize', function () {
    size();
    if (still()) draw(performance.now());
  });
  window.addEventListener('pace:level', size);
  requestAnimationFrame(draw);

  window.Lanterns = {
    // one lantern for each alert; a few plain ones keep an empty sky alive
    set: function (items) {
      var list = items.slice(0, 26);
      while (list.length < 5) list.push({ id: 'spare' + list.length, status: 'sent' });
      lamps = list.map(function (item, i) {
        var known = lamps.filter(function (p) {
          return p.id === item.id;
        })[0];
        if (known) return known;
        var deep = rnd(0.45, 1);
        return {
          id: item.id,
          bad: item.status === 'failed',
          x: ((i * 0.618) % 1) * 0.96 + 0.02,
          y: rnd(0.25, 1.15),
          v: 0.012 * deep + 0.004,
          s: 22 + deep * 46,
          deep: deep,
          a: rnd(0, TAU),
          push: 0,
          px: 0
        };
      });
      if (still()) requestAnimationFrame(draw);
    },
    ring: function (x, y) {
      if (still()) return;
      waves.push({ x: x, y: y, r: 20 });
      setTimeout(function () {
        waves.push({ x: x, y: y, r: 20 });
      }, 190);
    },
    rise: function () {
      rush = 1;
    },
    light: function (id) {
      lit = id;
    },
    restart: function () {
      requestAnimationFrame(draw);
    }
  };
})();
