// The sky of the welcome scene: stars that stream past, the Earth below and a sunrise on its edge.
// WelcomeSky(canvas) returns an object with speed (0..1), dawn (0..1) and start/stop.
(function () {
  'use strict';

  var TAU = Math.PI * 2;

  window.WelcomeSky = function (canvas) {
    var g = canvas.getContext('2d');
    var few = (navigator.hardwareConcurrency || 8) <= 2 || window.innerWidth < 700;
    var W = 0,
      H = 0,
      raf = 0,
      last = 0,
      t = 0,
      stars = [],
      lights = [],
      embers = [];
    var sky = { speed: 1, dawn: 0, shake: 0 };
    var now = { speed: 1, dawn: 0 };

    function rnd(a, b) {
      return a + Math.random() * (b - a);
    }

    function resize() {
      var ratio = Math.min(window.devicePixelRatio || 1, 1.4);
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      canvas.width = W * ratio;
      canvas.height = H * ratio;
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    for (var i = 0; i < (few ? 170 : 420); i++)
      stars.push({ a: rnd(0, TAU), z: rnd(0.05, 1), s: rnd(0.5, 1.9), warm: Math.random() < 0.25 });
    for (var k = 0; k < (few ? 90 : 210); k++)
      lights.push({ a: rnd(-0.5, 0.5), d: Math.pow(Math.random(), 1.4), r: rnd(0.6, 1.9), p: rnd(0, TAU) });

    function space() {
      var fill = g.createLinearGradient(0, 0, 0, H),
        d = now.dawn;
      fill.addColorStop(0, mix([3, 5, 18], [16, 24, 74], d));
      fill.addColorStop(0.55, mix([6, 9, 34], [70, 48, 110], d));
      fill.addColorStop(1, mix([10, 16, 52], [255, 150, 92], d));
      g.fillStyle = fill;
      g.fillRect(0, 0, W, H);
      cloud(W * 0.22, H * 0.3, W * 0.42, '92,70,190', 0.2);
      cloud(W * 0.82, H * 0.2, W * 0.36, '40,130,190', 0.16);
    }
    function mix(a, b, k) {
      return (
        'rgb(' +
        a
          .map(function (v, n) {
            return Math.round(v + (b[n] - v) * k);
          })
          .join(',') +
        ')'
      );
    }
    function cloud(x, y, r, colour, alpha) {
      var fill = g.createRadialGradient(x, y, 0, x, y, r);
      fill.addColorStop(0, 'rgba(' + colour + ',' + alpha + ')');
      fill.addColorStop(1, 'rgba(' + colour + ',0)');
      g.fillStyle = fill;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }

    function streaming(dt) {
      var cx = W / 2,
        cy = H * 0.42,
        reach = Math.max(W, H);
      g.lineCap = 'round';
      stars.forEach(function (s) {
        var before = s.z;
        s.z -= dt * (0.015 + now.speed * now.speed * 1.5) * (0.4 + s.z);
        if (s.z < 0.03) {
          s.z = 1;
          s.a = rnd(0, TAU);
          before = 1;
        }
        var r1 = (0.05 * reach) / s.z,
          r2 = (0.05 * reach) / (before + now.speed * 0.02);
        g.globalAlpha = Math.min(1, (1.1 - s.z) * 1.3) * (1 - now.dawn * 0.75);
        g.strokeStyle = s.warm ? '#ffdca0' : '#ffffff';
        g.lineWidth = s.s * (1.35 - s.z);
        g.beginPath();
        g.moveTo(cx + Math.cos(s.a) * r1, cy + Math.sin(s.a) * r1);
        g.lineTo(cx + Math.cos(s.a) * r2 + 0.6, cy + Math.sin(s.a) * r2);
        g.stroke();
      });
      g.globalAlpha = 1;
    }

    function earth() {
      var R = Math.max(W * 0.95, H * 1.25),
        cx = W / 2,
        cy = H * 0.86 + R - now.dawn * H * 0.05,
        d = now.dawn;
      var air = g.createRadialGradient(cx, cy, R * 0.985, cx, cy, R * 1.13);
      air.addColorStop(0, 'rgba(120,200,255,' + (0.75 + d * 0.2) + ')');
      air.addColorStop(0.22, 'rgba(70,140,255,.34)');
      air.addColorStop(1, 'rgba(40,90,255,0)');
      g.fillStyle = air;
      g.beginPath();
      g.arc(cx, cy, R * 1.13, 0, TAU);
      g.fill();
      if (d > 0.01) {
        var sx = cx,
          sy = cy - R * 1.002,
          size = Math.max(W, H) * (0.2 + d * 0.55),
          sun = g.createRadialGradient(sx, sy, 0, sx, sy, size);
        sun.addColorStop(0, 'rgba(255,252,232,' + d + ')');
        sun.addColorStop(0.08, 'rgba(255,226,150,' + d * 0.95 + ')');
        sun.addColorStop(0.3, 'rgba(255,150,70,' + d * 0.4 + ')');
        sun.addColorStop(1, 'rgba(255,110,60,0)');
        g.fillStyle = sun;
        g.fillRect(sx - size, sy - size, size * 2, size * 2);
        g.save();
        g.translate(sx, sy);
        g.rotate(t * 0.05);
        for (var k = 0; k < 14; k++) {
          g.rotate(TAU / 14);
          g.fillStyle = 'rgba(255,220,150,' + 0.05 * d + ')';
          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(size * 1.5, -size * 0.1);
          g.lineTo(size * 1.5, size * 0.1);
          g.fill();
        }
        g.restore();
      }
      var ground = g.createLinearGradient(0, cy - R, 0, H);
      ground.addColorStop(0, mix([18, 44, 92], [66, 124, 74], d));
      ground.addColorStop(1, mix([4, 9, 30], [20, 50, 40], d));
      g.fillStyle = ground;
      g.beginPath();
      g.arc(cx, cy, R, 0, TAU);
      g.fill();
      // village lights on the night side
      lights.forEach(function (l) {
        var a = -Math.PI / 2 + l.a + t * 0.004,
          r = R * (0.995 - l.d * 0.11),
          x = cx + Math.cos(a) * r,
          y = cy + Math.sin(a) * r;
        g.globalAlpha = (0.45 + 0.5 * Math.sin(t * 2 + l.p)) * (1 - d);
        g.fillStyle = '#ffd98a';
        g.beginPath();
        g.arc(x, y, l.r, 0, TAU);
        g.fill();
      });
      g.globalAlpha = 1;
    }

    // golden embers left by the bot when it writes in the sky
    function drawEmbers(dt) {
      g.globalCompositeOperation = 'lighter';
      embers = embers.filter(function (e) {
        e.a += dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.vy += 26 * dt;
        var k = 1 - e.a / e.life;
        if (k <= 0) return false;
        var r = e.r * (0.6 + k),
          fill = g.createRadialGradient(e.x, e.y, 0, e.x, e.y, r);
        fill.addColorStop(0, 'rgba(255,240,190,' + k + ')');
        fill.addColorStop(0.3, 'rgba(255,180,80,' + k * 0.5 + ')');
        fill.addColorStop(1, 'rgba(255,110,40,0)');
        g.fillStyle = fill;
        g.fillRect(e.x - r, e.y - r, r * 2, r * 2);
        return true;
      });
      g.globalCompositeOperation = 'source-over';
    }

    function frame(stamp) {
      raf = requestAnimationFrame(frame);
      var dt = Math.min(0.05, (stamp - last) / 1000 || 0.016);
      last = stamp;
      t += dt;
      now.speed += (sky.speed - now.speed) * Math.min(1, dt * 2.6);
      now.dawn += (sky.dawn - now.dawn) * Math.min(1, dt * 0.9);
      sky.shake *= 0.9;
      g.save();
      g.translate(rnd(-1, 1) * sky.shake, rnd(-1, 1) * sky.shake);
      space();
      streaming(dt);
      earth();
      drawEmbers(dt);
      g.restore();
    }

    sky.ember = function (x, y, count) {
      for (var n = 0; n < count; n++)
        embers.push({
          x: x + rnd(-14, 14),
          y: y + rnd(-10, 10),
          vx: rnd(-50, 50),
          vy: rnd(-40, 50),
          r: rnd(4, 13),
          a: 0,
          life: rnd(0.6, 1.7)
        });
    };
    sky.start = function () {
      resize();
      window.addEventListener('resize', resize);
      raf = requestAnimationFrame(frame);
    };
    sky.stop = function () {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
    return sky;
  };
})();
