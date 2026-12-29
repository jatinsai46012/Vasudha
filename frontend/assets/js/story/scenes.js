// The four pictures of the Story page: ground, sky, water and plot.
// Each painter gets (g, w, h, p, t): canvas context, size, scroll progress 0..1 and seconds.
(function () {
  'use strict';

  var TAU = Math.PI * 2;

  function clamp(v, a, b) {
    return Math.max(a, Math.min(b, v));
  }
  function part(p, from, to) {
    return clamp((p - from) / (to - from), 0, 1);
  }
  function ease(k) {
    return 1 - Math.pow(1 - k, 3);
  }
  function mix(a, b, k) {
    return a + (b - a) * k;
  }
  function tint(a, b, k) {
    return (
      'rgb(' +
      a
        .map(function (v, i) {
          return Math.round(mix(v, b[i], k));
        })
        .join(',') +
      ')'
    );
  }
  // repeatable "random" numbers, so stones and drops stay where they are between frames
  function rand(n) {
    var s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  }

  function vertical(g, y0, y1, stops) {
    var fill = g.createLinearGradient(0, y0, 0, y1);
    stops.forEach(function (s) {
      fill.addColorStop(s[0], s[1]);
    });
    return fill;
  }

  function leaf(g, x, y, angle, size, colour) {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.fillStyle = colour;
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(size * 0.25, -size * 0.42, size * 0.75, -size * 0.38, size, 0);
    g.bezierCurveTo(size * 0.7, size * 0.2, size * 0.25, size * 0.2, 0, 0);
    g.fill();
    g.strokeStyle = 'rgba(255,255,220,.35)';
    g.lineWidth = Math.max(1, size * 0.03);
    g.beginPath();
    g.moveTo(size * 0.06, 0);
    g.quadraticCurveTo(size * 0.5, -size * 0.1, size * 0.92, 0);
    g.stroke();
    g.restore();
  }

  function plant(g, x, y, height, t, seed) {
    if (height < 2) return;
    var sway = Math.sin(t * 1.7 + seed) * height * 0.06,
      topX = x + sway;
    g.strokeStyle = '#6fa646';
    g.lineCap = 'round';
    g.lineWidth = Math.max(1.4, height * 0.05);
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x, y - height * 0.6, topX, y - height);
    g.stroke();
    [
      [0.35, -1],
      [0.5, 1],
      [0.68, -1],
      [0.8, 1]
    ].forEach(function (l, i) {
      var side = l[1],
        at = y - height * l[0];
      leaf(
        g,
        mix(x, topX, l[0]),
        at,
        side > 0 ? -0.55 : Math.PI + 0.55,
        height * (0.42 - i * 0.05),
        i % 2 ? '#93c855' : '#5f9b43'
      );
    });
    leaf(g, topX, y - height, -Math.PI / 2 + sway * 0.01, height * 0.24, '#c4e07a');
  }

  /* ---------- 1. the ground ---------- */

  function rootLine(g, x, y, angle, length, width, grow, seed, depth) {
    var steps = 14,
      drawn = Math.floor(steps * grow),
      px = x,
      py = y;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(px, py);
    for (var i = 0; i < drawn; i++) {
      angle = clamp(angle + (rand(seed + i) - 0.5) * 0.7, 0.14, Math.PI - 0.14);
      px += (Math.cos(angle) * length) / steps;
      py += (Math.sin(angle) * length) / steps;
      g.lineTo(px, py);
      if (depth < 2 && i % 4 === 2) {
        g.stroke();
        rootLine(
          g,
          px,
          py,
          angle + (rand(seed + i * 3) > 0.5 ? 0.8 : -0.8),
          length * 0.42,
          width * 0.55,
          clamp(grow * steps - i, 0, 8) / 8,
          seed + i * 17,
          depth + 1
        );
        g.lineWidth = width;
        g.beginPath();
        g.moveTo(px, py);
      }
    }
    g.stroke();
  }

  function ground(g, w, h, p, t) {
    var top = h * 0.36,
      depth = h - top;
    g.fillStyle = vertical(g, 0, top, [
      [0, '#26306b'],
      [0.6, '#b56a63'],
      [1, '#ffc27a']
    ]);
    g.fillRect(0, 0, w, top + 4);
    var sun = g.createRadialGradient(w * 0.76, top * 0.92, 0, w * 0.76, top * 0.92, w * 0.42);
    sun.addColorStop(0, '#fff2cf');
    sun.addColorStop(0.12, 'rgba(255,214,140,.95)');
    sun.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = sun;
    g.fillRect(0, 0, w, top + 4);

    var bands = [
      ['#5b3a22', '#472b18'],
      ['#8a4a2a', '#6d3820'],
      ['#a9693a', '#8a522b'],
      ['#4c4038', '#332a25']
    ];
    bands.forEach(function (band, n) {
      var open = ease(part(p, 0.04 + n * 0.1, 0.4 + n * 0.12));
      var y0 = top + (depth * n) / 4,
        slide = (1 - open) * w * (n % 2 ? 1 : -1);
      g.save();
      g.translate(slide, 0);
      g.fillStyle = vertical(g, y0, y0 + depth / 4, [
        [0, band[0]],
        [1, band[1]]
      ]);
      g.beginPath();
      g.moveTo(-20, h + 10);
      for (var x = -20; x <= w + 20; x += 24) g.lineTo(x, y0 + Math.sin(x * 0.018 + n * 2) * (n ? 9 : 3));
      g.lineTo(w + 20, h + 10);
      g.fill();
      for (var s = 0; s < 26; s++) {
        var sx = rand(s + n * 40) * w,
          sy = y0 + 14 + ((rand(s * 3 + n) * depth) / 4) * 0.8,
          r = 1.5 + rand(s * 7 + n) * (n === 3 ? 13 : 5);
        g.fillStyle = s % 3 ? 'rgba(255,225,180,.16)' : 'rgba(20,8,2,.28)';
        g.beginPath();
        g.ellipse(sx, sy, r * 1.4, r, rand(s) * 3, 0, TAU);
        g.fill();
      }
      g.restore();
    });

    var grow = ease(part(p, 0.3, 0.92)),
      x0 = w * 0.42;
    g.lineCap = 'round';
    g.strokeStyle = '#f0d9ac';
    for (var k = 0; k < 7; k++) {
      rootLine(
        g,
        x0,
        top,
        0.35 + k * 0.4,
        h * (0.3 + rand(k) * 0.28),
        3.4 - Math.abs(k - 3) * 0.35,
        grow,
        k * 31 + 5,
        0
      );
    }
    // water and minerals travel up the roots
    for (var m = 0; m < 16 * grow; m++) {
      var up = (t * 0.22 + rand(m)) % 1,
        mx = mix(x0 + (rand(m * 5) - 0.5) * w * 0.7, x0, up),
        my = mix(top + depth * (0.35 + rand(m * 9) * 0.6), top, up);
      g.fillStyle = m % 3 ? 'rgba(130,214,255,.9)' : 'rgba(255,214,110,.95)';
      g.beginPath();
      g.arc(mx + Math.sin(up * 9 + m) * 7, my, 2.4, 0, TAU);
      g.fill();
    }
    plant(g, x0, top + 2, h * 0.3 * grow, t, 1);
    for (var q = 0; q < 9; q++)
      plant(
        g,
        w * (0.05 + q * 0.115),
        top + 2,
        h * 0.075 * ease(part(p, 0.4 + q * 0.03, 0.75 + q * 0.03)),
        t,
        q
      );

    // an earthworm works its way through the red soil
    var wx = ((t * 14) % (w + 120)) - 60,
      wy = top + depth * 0.36;
    g.strokeStyle = '#e59a86';
    g.lineWidth = 6;
    g.beginPath();
    for (var j = 0; j < 9; j++) g.lineTo(wx - j * 7, wy + Math.sin(t * 5 + j * 0.9) * 4);
    g.stroke();
  }

  /* ---------- 2. the sky ---------- */

  function cloud(g, x, y, size, shade) {
    var fill = g.createLinearGradient(0, y - size * 0.6, 0, y + size * 0.4);
    fill.addColorStop(0, shade[0]);
    fill.addColorStop(1, shade[1]);
    g.fillStyle = fill;
    g.beginPath();
    [
      [0, 0, 0.5],
      [-0.62, 0.12, 0.36],
      [0.6, 0.1, 0.4],
      [-0.28, -0.24, 0.4],
      [0.28, -0.2, 0.44],
      [-1, 0.24, 0.2],
      [1, 0.22, 0.22]
    ].forEach(function (c) {
      g.moveTo(x + (c[0] + c[2]) * size, y + c[1] * size);
      g.arc(x + c[0] * size, y + c[1] * size, c[2] * size, 0, TAU);
    });
    g.fill();
  }

  function sky(g, w, h, p, t) {
    var day = part(p, 0.05, 0.45),
      storm = part(p, 0.48, 0.78);
    var flash = storm > 0.6 && Math.sin(t * 1.9) + Math.sin(t * 7.3) > 1.72 ? 1 : 0;
    g.fillStyle = vertical(g, 0, h, [
      [0, tint(day < 1 ? [24, 28, 82] : [58, 134, 206], storm ? [24, 32, 58] : [58, 134, 206], storm || day)],
      [0.65, tint([214, 112, 92], storm ? [66, 84, 116] : [164, 214, 240], storm || day)],
      [1, tint([255, 190, 112], storm ? [120, 134, 150] : [255, 236, 190], storm || day)]
    ]);
    g.fillRect(0, 0, w, h);

    // the sun climbs along its arc as you scroll
    var a = Math.PI * (1.04 - part(p, 0.02, 0.8) * 0.82),
      sx = w * 0.5 + Math.cos(a) * w * 0.42,
      sy = h * 0.8 - Math.sin(a) * h * 0.6;
    g.strokeStyle = 'rgba(255,255,255,.3)';
    g.setLineDash([3, 9]);
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(w * 0.5, h * 0.8, w * 0.42, h * 0.6, 0, Math.PI, TAU);
    g.stroke();
    g.setLineDash([]);
    var glow = g.createRadialGradient(sx, sy, 0, sx, sy, h * 0.5);
    glow.addColorStop(0, 'rgba(255,244,206,' + (1 - storm * 0.7) + ')');
    glow.addColorStop(0.1, 'rgba(255,214,120,' + (0.9 - storm * 0.7) + ')');
    glow.addColorStop(1, 'rgba(255,190,100,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, w, h);

    for (var c = 0; c < 7; c++) {
      var speed = 6 + c * 3,
        size = h * (0.1 + rand(c) * 0.1) * (1 + storm * 0.55),
        cx = ((rand(c * 7) * w * 1.4 + t * speed) % (w * 1.5)) - w * 0.25;
      var light = [
        Math.round(mix(255, 126, storm)),
        Math.round(mix(250, 136, storm)),
        Math.round(mix(240, 160, storm))
      ];
      cloud(g, cx, h * (0.12 + rand(c * 3) * 0.26), size, [
        'rgba(' + light + ',.96)',
        'rgba(' +
          light.map(function (v) {
            return Math.round(v * 0.72);
          }) +
          ',.9)'
      ]);
    }

    if (storm > 0) {
      g.strokeStyle = 'rgba(200,230,255,' + 0.55 * storm + ')';
      g.lineWidth = 1.5;
      g.beginPath();
      for (var d = 0; d < 130 * storm; d++) {
        var ry = ((rand(d * 11) + t * (1.1 + rand(d) * 0.5)) % 1) * h,
          rx = rand(d * 3) * (w + 80) - ry * 0.12;
        g.moveTo(rx, ry);
        g.lineTo(rx - 3, ry + 17);
      }
      g.stroke();
    }
    if (flash) {
      g.fillStyle = 'rgba(230,240,255,.35)';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#fff';
      g.lineWidth = 3;
      g.beginPath();
      var lx = w * (0.3 + rand(Math.floor(t)) * 0.4),
        ly = h * 0.24;
      g.moveTo(lx, ly);
      for (var z = 1; z < 8; z++) g.lineTo(lx + (rand(z + Math.floor(t)) - 0.5) * 54, ly + z * h * 0.075);
      g.stroke();
    }

    // egrets leave the field before the rain
    g.strokeStyle = 'rgba(255,255,255,' + (0.95 - storm * 0.5) + ')';
    g.lineWidth = 2.4;
    for (var b = 0; b < 7; b++) {
      var bx = w * (1.1 - p * 1.5) + b * 26 + Math.abs(b - 3) * 12,
        by = h * (0.5 - p * 0.18) + Math.abs(b - 3) * 11,
        flap = Math.sin(t * 8 + b) * 6;
      g.beginPath();
      g.moveTo(bx - 11, by - flap);
      g.quadraticCurveTo(bx - 4, by - 3, bx, by);
      g.quadraticCurveTo(bx + 4, by - 3, bx + 11, by - flap);
      g.stroke();
    }

    g.fillStyle = tint([54, 84, 46], [30, 48, 40], storm);
    g.beginPath();
    g.moveTo(0, h);
    for (var hx = 0; hx <= w; hx += 20) g.lineTo(hx, h * 0.84 + Math.sin(hx * 0.012) * 10);
    g.lineTo(w, h);
    g.fill();
    for (var r = 0; r < 26; r++)
      plant(
        g,
        (w * (r + 0.5)) / 26,
        h * 0.99,
        h * (0.08 + storm * 0.05 + rand(r) * 0.03),
        t * (1 + storm * 1.6),
        r
      );
  }

  /* ---------- 3. the water ---------- */

  function water(g, w, h, p, t) {
    var level = mix(h * 0.94, h * 0.44, ease(part(p, 0.08, 0.86)));
    g.fillStyle = vertical(g, 0, h, [
      [0, '#13224f'],
      [0.5, '#2f6f96'],
      [1, '#7cc3c9']
    ]);
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,240,200,.9)';
    g.beginPath();
    g.arc(w * 0.2, h * 0.2, h * 0.07, 0, TAU);
    g.fill();

    // bunds and paddy behind the water
    g.fillStyle = '#3f2a1c';
    g.beginPath();
    g.moveTo(0, h);
    g.lineTo(0, h * 0.62);
    g.quadraticCurveTo(w * 0.24, h * 0.52, w * 0.4, h * 0.72);
    g.lineTo(w, h * 0.8);
    g.lineTo(w, h);
    g.fill();
    for (var r = 0; r < 17; r++) {
      var x = w * (0.34 + r * 0.04),
        wet = part(p, 0.2 + r * 0.02, 0.62 + r * 0.02);
      plant(g, x, h * (0.71 + r * 0.004), h * (0.06 + 0.2 * ease(wet)), t, r);
    }

    // the borewell pipe fills the field
    g.fillStyle = '#8b97a8';
    g.fillRect(0, h * 0.32, w * 0.17, h * 0.05);
    g.fillStyle = '#cfd8e4';
    g.fillRect(0, h * 0.325, w * 0.17, h * 0.012);
    g.fillStyle = '#5f6a7a';
    g.fillRect(w * 0.16, h * 0.308, w * 0.018, h * 0.074);
    var flow = part(p, 0.05, 0.2);
    if (flow > 0) {
      var jet = g.createLinearGradient(w * 0.17, 0, w * 0.32, 0);
      jet.addColorStop(0, 'rgba(210,244,255,.95)');
      jet.addColorStop(1, 'rgba(120,205,245,.75)');
      g.strokeStyle = jet;
      g.lineCap = 'round';
      for (var j = 0; j < 4; j++) {
        g.lineWidth = h * 0.016 * flow;
        g.beginPath();
        g.moveTo(w * 0.175, h * (0.33 + j * 0.011));
        g.quadraticCurveTo(
          w * (0.27 + j * 0.012),
          h * 0.34,
          w * (0.3 + j * 0.012) + Math.sin(t * 9 + j) * 2,
          level + 4
        );
        g.stroke();
      }
    }

    for (var n = 0; n < 3; n++) {
      g.fillStyle = ['rgba(58,150,196,.55)', 'rgba(38,120,176,.62)', 'rgba(18,84,142,.74)'][n];
      g.beginPath();
      g.moveTo(0, h);
      for (var i = 0; i <= w; i += 10) {
        g.lineTo(
          i,
          level +
            n * h * 0.045 +
            Math.sin(i * 0.016 + t * (1.5 - n * 0.3) + n * 2) * (7 - n) +
            Math.sin(i * 0.041 - t * 1.1) * 3
        );
      }
      g.lineTo(w, h);
      g.fill();
    }
    g.strokeStyle = 'rgba(255,255,255,.34)';
    g.lineWidth = 1.6;
    for (var c = 0; c < 22; c++) {
      var lx = (rand(c) * w + t * (8 + rand(c * 3) * 12)) % w,
        ly = level + 18 + rand(c * 7) * (h - level),
        len = 16 + rand(c * 2) * 40;
      g.beginPath();
      g.moveTo(lx, ly);
      g.quadraticCurveTo(lx + len / 2, ly - 5 + Math.sin(t * 2 + c) * 4, lx + len, ly);
      g.stroke();
    }
    for (var s = 0; s < 4; s++) {
      var age = (t * 0.6 + s * 0.25) % 1;
      g.strokeStyle = 'rgba(230,250,255,' + (1 - age) * 0.8 * flow + ')';
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(w * 0.325, level + 7, 8 + age * w * 0.16, 2 + age * h * 0.03, 0, 0, TAU);
      g.stroke();
    }
    // two fish
    for (var f = 0; f < 2; f++) {
      var dir = f ? -1 : 1,
        fx = f ? w - ((t * 32) % (w + 80)) + 40 : ((t * 40) % (w + 80)) - 40,
        fy = level + h * (0.16 + f * 0.14) + Math.sin(t * 2 + f) * 7;
      if (fy > h - 8) continue;
      g.fillStyle = f ? '#ffc46b' : '#ff8a5c';
      g.beginPath();
      g.ellipse(fx, fy, 17, 7, 0, 0, TAU);
      g.moveTo(fx - dir * 14, fy);
      g.lineTo(fx - dir * 27, fy - 8 + Math.sin(t * 12) * 3);
      g.lineTo(fx - dir * 27, fy + 8 + Math.sin(t * 12) * 3);
      g.fill();
    }
  }

  /* ---------- 4. the plot ---------- */

  function plot(g, w, h, p, t) {
    g.fillStyle = vertical(g, 0, h, [
      [0, '#141b45'],
      [0.55, '#5a3f6e'],
      [1, '#e08a5c']
    ]);
    g.fillRect(0, 0, w, h);
    var cols = 6,
      rows = 5,
      tw = Math.min(w / 7.4, h / 4.4),
      th = tw * 0.5,
      ox = w * 0.5 - (cols - rows) * tw * 0.25,
      oy = h * 0.3;
    var turn = Math.sin(t * 0.35) * 4;

    function at(c, r, z) {
      return [ox + (c - r) * tw * 0.5 + turn * (c - r) * 0.1, oy + (c + r) * th * 0.5 - z];
    }

    for (var sum = 0; sum < cols + rows - 1; sum++) {
      for (var c = 0; c < cols; c++) {
        var r = sum - c;
        if (r < 0 || r >= rows) continue;
        var k = c + r * cols,
          up = ease(part(p, 0.05 + sum * 0.045, 0.34 + sum * 0.045)),
          drop = (1 - up) * h * 0.7;
        var thick = th * 0.5,
          a = at(c, r, -drop),
          b = at(c + 1, r, -drop),
          d = at(c + 1, r + 1, -drop),
          e = at(c, r + 1, -drop);
        g.globalAlpha = up;
        face(g, [e, d, [d[0], d[1] + thick], [e[0], e[1] + thick]], '#5d3420');
        face(g, [b, d, [d[0], d[1] + thick], [b[0], b[1] + thick]], '#7a472a');
        var kind = k % 4;
        face(g, [a, b, d, e], ['#7fae4b', '#c99a45', '#97643a', '#4f8f58'][kind]);
        g.strokeStyle = 'rgba(255,240,200,.35)';
        g.lineWidth = 1.2;
        g.stroke();
        var ripe = ease(part(p, 0.4 + sum * 0.03, 0.75 + sum * 0.03));
        if (kind !== 2) {
          for (var s = 0; s < 6; s++) {
            var u = 0.2 + (s % 3) * 0.3,
              v = s < 3 ? 0.3 : 0.7,
              q = at(c + u, r + v, -drop);
            plant(g, q[0], q[1], th * (kind === 1 ? 0.5 : 0.66) * ripe, t, k + s);
          }
        } else {
          g.strokeStyle = 'rgba(60,28,12,.55)';
          for (var f = 1; f < 6; f++) {
            var from = at(c + f / 6, r + 0.06, -drop),
              to = at(c + f / 6, r + 0.94, -drop);
            g.beginPath();
            g.moveTo(from[0], from[1]);
            g.lineTo(to[0], to[1]);
            g.stroke();
          }
        }
        g.globalAlpha = 1;
      }
    }

    // the measuring line runs round the field
    var done = ease(part(p, 0.62, 0.95)),
      corners = [at(0, 0, 8), at(cols, 0, 8), at(cols, rows, 8), at(0, rows, 8), at(0, 0, 8)];
    if (done > 0) {
      g.strokeStyle = '#ffe08a';
      g.lineWidth = 3;
      g.setLineDash([10, 8]);
      g.lineDashOffset = -t * 18;
      g.beginPath();
      g.moveTo(corners[0][0], corners[0][1]);
      var left = done * 4;
      for (var i = 1; i < 5 && left > 0; i++, left--) {
        var n = Math.min(1, left);
        g.lineTo(mix(corners[i - 1][0], corners[i][0], n), mix(corners[i - 1][1], corners[i][1], n));
      }
      g.stroke();
      g.setLineDash([]);
      corners.slice(0, 4).forEach(function (q, i) {
        var pop = ease(part(p, 0.62 + i * 0.08, 0.72 + i * 0.08));
        g.fillStyle = '#ff7a4c';
        g.beginPath();
        g.moveTo(q[0], q[1]);
        g.lineTo(q[0], q[1] - 34 * pop);
        g.lineTo(q[0] + 21 * pop, q[1] - 26 * pop + Math.sin(t * 5 + i) * 2);
        g.lineTo(q[0], q[1] - 17 * pop);
        g.fill();
        g.strokeStyle = '#fff4d8';
        g.lineWidth = 2.4;
        g.beginPath();
        g.moveTo(q[0], q[1] + 4);
        g.lineTo(q[0], q[1] - 34 * pop);
        g.stroke();
      });
    }
  }

  function face(g, points, colour) {
    g.fillStyle = colour;
    g.beginPath();
    points.forEach(function (q, i) {
      if (i) g.lineTo(q[0], q[1]);
      else g.moveTo(q[0], q[1]);
    });
    g.closePath();
    g.fill();
  }

  window.StoryScenes = {
    ground: ground,
    sky: sky,
    water: water,
    plot: plot,
    plant: plant,
    leaf: leaf,
    rand: rand
  };
})();
