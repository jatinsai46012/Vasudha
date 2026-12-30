/* VASUDHA flowers: twelve blooms of Andhra, modelled in 3D
   Every petal is a curved surface: it unfolds from a bud, bends, and is lit by
   one sun. Each flower is baked once into a strip of pictures (14 of it opening
   while it turns towards you, 12 of it nodding in every direction), so hundreds
   can bloom on the letters at once.
   BHFlowers.get(name)  the strip, or null while it is still being made
   BHFlowers.spots(ch, font, w)  points that lie on the strokes of a letter */
(function (w, d) {
  'use strict';
  if (w.BHFlowers) return;
  var TAU = Math.PI * 2,
    S = 104,
    OPEN = 14,
    DIRS = 12,
    R0 = S * 0.36;
  /* petal rings: count, length, width, how far open (radians up from flat), curl, tip (0 round, 1 pointed), turn */
  var KIND = {
    marigold: {
      c: ['#a83204', '#ff7a14', '#ffc24a'],
      p: [
        [13, 1, 0.21, 0.02, -0.2, 0, 0],
        [12, 0.84, 0.2, 0.35, -0.1, 0, 0.25],
        [10, 0.64, 0.19, 0.72, 0, 0, 0.1],
        [8, 0.42, 0.16, 1.08, 0, 0, 0.3]
      ],
      eye: null
    },
    lotus: {
      c: ['#fff4f0', '#ffb0cc', '#ea4f8c'],
      p: [
        [8, 1.06, 0.27, 0.16, 0.2, 1, 0],
        [8, 0.94, 0.26, 0.52, 0.2, 1, 0.39],
        [6, 0.7, 0.22, 0.92, 0.1, 1, 0.2]
      ],
      eye: ['#ffd23f', '#c98a12', 0.2, 12]
    },
    hibiscus: {
      c: ['#5c0414', '#e01436', '#ff5a6c'],
      p: [[5, 1.06, 0.53, 0.14, -0.35, 0, 0]],
      eye: null,
      rod: ['#ffb3b8', '#ffd447']
    },
    jasmine: {
      c: ['#dfeebf', '#ffffff', '#ffffff'],
      p: [
        [8, 0.98, 0.23, 0.08, -0.15, 0.6, 0],
        [5, 0.56, 0.18, 0.6, 0, 0.5, 0.3]
      ],
      eye: ['#f3dc7a', '#c9a93a', 0.1, 5]
    },
    rose: {
      c: ['#6e0a26', '#d41f4c', '#ff86a2'],
      p: [
        [5, 1, 0.5, 0.2, -0.4, 0, 0],
        [5, 0.86, 0.45, 0.56, -0.2, 0, 0.62],
        [5, 0.68, 0.38, 0.9, 0, 0, 0.2],
        [4, 0.5, 0.29, 1.16, 0.1, 0, 0.7],
        [3, 0.33, 0.2, 1.36, 0.1, 0, 0.1]
      ],
      eye: null
    },
    sunflower: {
      c: ['#d97a00', '#ffbd14', '#ffe566'],
      p: [
        [15, 1.08, 0.16, 0.04, -0.1, 1, 0],
        [15, 0.94, 0.15, 0.26, 0, 1, 0.21]
      ],
      eye: ['#7a4413', '#3b1d08', 0.44, 46]
    },
    chamanthi: {
      c: ['#5f1470', '#c24ad4', '#f6b4ff'],
      p: [
        [18, 1.02, 0.1, 0.02, 0.3, 0.3, 0],
        [16, 0.86, 0.1, 0.36, 0.3, 0.3, 0.17],
        [13, 0.66, 0.1, 0.74, 0.3, 0.3, 0.1],
        [9, 0.42, 0.1, 1.1, 0.2, 0.3, 0.2]
      ],
      eye: ['#ffe27a', '#d9a520', 0.09, 6]
    },
    kaluva: {
      c: ['#eaf6ff', '#5fa8ff', '#2450d8'],
      p: [
        [9, 1.06, 0.18, 0.14, 0.1, 1, 0],
        [8, 0.92, 0.17, 0.46, 0.1, 1, 0.35],
        [6, 0.68, 0.15, 0.84, 0, 1, 0.2]
      ],
      eye: ['#ffe14d', '#e09a14', 0.18, 14]
    },
    plumeria: {
      c: ['#ffab00', '#fff0b8', '#ffffff'],
      p: [[5, 1.04, 0.38, 0.16, -0.3, 0.25, 0]],
      eye: null,
      twist: 0.42
    },
    kanakam: {
      c: ['#ff5a1c', '#ff8340', '#ffb079'],
      p: [
        [5, 1, 0.42, 0.1, -0.2, 0, 0],
        [4, 0.6, 0.3, 0.42, 0, 0, 0.5]
      ],
      eye: ['#ffe14d', '#e07a14', 0.12, 5]
    },
    billa: {
      c: ['#ffe9ff', '#8f6dff', '#6a3cf0'],
      p: [[5, 1, 0.44, 0.08, -0.15, 0, 0]],
      eye: ['#ff5aa0', '#ffffff', 0.13, 5]
    },
    cotton: {
      c: ['#a62a48', '#fff0a8', '#fffbe2'],
      p: [
        [5, 1.04, 0.5, 0.3, -0.25, 0, 0],
        [5, 0.72, 0.36, 0.72, 0, 0, 0.6]
      ],
      eye: ['#ffd84a', '#d99a1c', 0.17, 11]
    }
  };
  function hex(h) {
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  }
  function lit(c, k) {
    var q = [];
    for (var i = 0; i < 3; i++)
      q.push(Math.max(0, Math.min(255, k > 1 ? c[i] + (255 - c[i]) * (k - 1) : c[i] * k)) | 0);
    return 'rgb(' + q + ')';
  }

  function draw(g, K, open, tilt, dir, spin) {
    var col = K.c.map(hex),
      Q = [],
      ct = Math.cos(tilt),
      st = Math.sin(tilt),
      cd = Math.cos(dir),
      sd = Math.sin(dir);
    /* lean the whole flower by "tilt" towards "dir", then a soft perspective */
    function pr(x, y, z) {
      var a = x * cd + y * sd,
        b = -x * sd + y * cd,
        a2 = a * ct + z * st,
        z2 = -a * st + z * ct,
        m = 1 / (1 - z2 * 0.2);
      return [(a2 * cd - b * sd) * m * R0, (a2 * sd + b * cd) * m * R0, z2];
    }
    K.p.forEach(function (r, ri) {
      var n = r[0],
        late = Math.max(0, Math.min(1, open * 1.35 - ri * 0.11));
      for (var i = 0; i < n; i++) {
        var a = (i / n) * TAU + r[6] + spin + (K.twist || 0) * (1 - late) * 2,
          wob = Math.sin(i * 7.3 + ri * 3),
          e0 = 1.5 + (r[3] + wob * 0.07 - 1.5) * late,
          ca = Math.cos(a),
          sa = Math.sin(a),
          rr = 0.05,
          z = 0,
          U = 7,
          A = [],
          C = [],
          D = [];
        for (var u = 0; u <= U; u++) {
          var t = u / U,
            e = e0 + r[4] * t * late * (ri ? 1 : 1.3) + (1 - late) * t * 0.5;
          if (u) {
            rr += ((Math.cos(e) * r[1]) / U) * (0.62 + 0.38 * late);
            z += ((Math.sin(e) * r[1]) / U) * (0.62 + 0.38 * late);
          }
          var wd =
              r[2] *
              (0.3 + 0.7 * late) *
              (r[5] > 0.5
                ? Math.pow(Math.sin(Math.PI * Math.pow(t, 0.78)), 0.8)
                : Math.pow(Math.sin(Math.PI * Math.pow(t * 0.93 + 0.02, 1.25)), 0.72)) *
              (1 + 0.05 * Math.sin(i * 3 + t * 9)),
            up = wd * wd * 0.9,
            tw = (K.twist || 0) * t * wd;
          A.push(pr(ca * rr - sa * wd, sa * rr + ca * wd, z + up + tw));
          C.push(pr(ca * rr + sa * wd, sa * rr - ca * wd, z + up - tw));
          D.push(pr(ca * rr, sa * rr, z));
        }
        var m = D[4],
          h = D[1],
          tx = -sa,
          ty = ca,
          dz = Math.sin(e0),
          dr = Math.cos(e0),
          nx = -ca * dz,
          ny = -sa * dz,
          nz = dr,
          a1 = nx * cd + ny * sd,
          N = [
            (a1 * ct + nz * st) * cd - (-nx * sd + ny * cd) * sd,
            (a1 * ct + nz * st) * sd + (-nx * sd + ny * cd) * cd,
            -a1 * st + nz * ct
          ],
          li = N[0] * -0.42 + N[1] * -0.58 + N[2] * 0.7;
        Q.push({
          z: m[2] + ri * 0.35 * late,
          A: A,
          C: C,
          D: D,
          k: 0.74 + 0.4 * Math.max(-0.4, li) + ri * 0.02
        });
      }
    });
    Q.sort(function (a, b) {
      return a.z - b.z;
    });
    Q.forEach(function (q) {
      var b = q.D[0],
        t = q.D[7],
        gr = g.createLinearGradient(b[0], b[1], t[0] + 0.01, t[1] + 0.01);
      gr.addColorStop(0, lit(col[0], q.k * 0.86));
      gr.addColorStop(0.45, lit(col[1], q.k));
      gr.addColorStop(1, lit(col[2], q.k * 1.06));
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(b[0], b[1]);
      var i;
      for (i = 1; i < 8; i++) {
        var m = q.A[i],
          p = q.A[i - 1];
        g.quadraticCurveTo(p[0], p[1], (p[0] + m[0]) / 2, (p[1] + m[1]) / 2);
      }
      g.lineTo(t[0], t[1]);
      for (i = 7; i > 0; i--) {
        var m2 = q.C[i],
          p2 = q.C[i - 1];
        g.quadraticCurveTo(m2[0], m2[1], (p2[0] + m2[0]) / 2, (p2[1] + m2[1]) / 2);
      }
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(40,0,20,.2)';
      g.lineWidth = 0.8;
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.26)';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(q.D[1][0], q.D[1][1]);
      g.quadraticCurveTo(q.D[4][0], q.D[4][1], q.D[6][0], q.D[6][1]);
      g.stroke();
    });
    var k = Math.max(0, Math.min(1, (open - 0.45) * 2.4)),
      i,
      c;
    if (K.eye && k > 0) {
      var E = K.eye,
        n = E[3];
      c = pr(0, 0, 0.12);
      var er = E[2] * R0 * k,
        eg = g.createRadialGradient(c[0] - er * 0.3, c[1] - er * 0.4, 0, c[0], c[1], er * 1.1);
      eg.addColorStop(0, E[0]);
      eg.addColorStop(1, E[1]);
      g.fillStyle = eg;
      g.beginPath();
      g.ellipse(c[0], c[1], er, er * (0.35 + 0.65 * ct), dir + Math.PI / 2, 0, TAU);
      g.fill();
      for (i = 0; i < n; i++) {
        var q = Math.sqrt((i + 0.5) / n) * E[2] * 1.02,
          z = 0.16 + (1 - q / E[2]) * 0.1,
          s = pr(Math.cos(i * 2.4) * q, Math.sin(i * 2.4) * q, z);
        g.fillStyle = i % 2 ? lit(hex(E[0]), 1.3) : lit(hex(E[1]), 1.15);
        g.beginPath();
        g.arc(s[0], s[1], R0 * (n > 30 ? 0.035 : 0.05) * k, 0, TAU);
        g.fill();
      }
    }
    if (K.rod && k > 0) {
      var a0 = pr(0, 0, 0.05),
        a1 = pr(0.12, 0.05, 0.95 * k);
      g.strokeStyle = K.rod[0];
      g.lineWidth = 3;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(a0[0], a0[1]);
      g.lineTo(a1[0], a1[1]);
      g.stroke();
      g.fillStyle = K.rod[1];
      for (i = 0; i < 11; i++) {
        var v = 0.45 + i * 0.05,
          f = pr(0.12 * v + Math.cos(i * 2.4) * 0.12, 0.05 * v + Math.sin(i * 2.4) * 0.12, 0.95 * k * v);
        g.beginPath();
        g.arc(f[0], f[1], 1.7, 0, TAU);
        g.fill();
      }
    }
  }
  var done = {},
    wait = Object.keys(KIND),
    names = wait.slice();
  var jobs = {};
  function open(n) {
    var K = KIND[n];
    var c = d.createElement('canvas'),
      F = OPEN + DIRS;
    c.width = S * F;
    c.height = S;
    var g = c.getContext('2d'),
      t = d.createElement('canvas');
    t.width = t.height = S;
    var x = t.getContext('2d');
    return { name: n, K: K, c: c, g: g, t: t, x: x, i: 0, F: F };
  }
  /* paint until the flower is finished or the time is up */
  function paint(job, until) {
    var K = job.K,
      c = job.c,
      g = job.g,
      t = job.t,
      x = job.x,
      n = job.name;
    for (; job.i < job.F; job.i++) {
      if (until && w.performance.now() > until) return null;
      var i = job.i;
      var o = i < OPEN ? (i + 0.6) / OPEN : 1,
        e = o * o * (3 - 2 * o),
        tilt = i < OPEN ? 1.18 * (1 - e) + 0.3 * e : 0.42,
        dir = i < OPEN ? -1.2 + e * 1.2 : ((i - OPEN) / DIRS) * TAU,
        sp = i < OPEN ? (1 - e) * -1.5 : 0;
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.clearRect(0, 0, S, S);
      x.translate(S / 2, S / 2);
      draw(x, K, e, tilt, dir, sp);
      g.save();
      g.shadowColor = 'rgba(8,4,20,.5)';
      g.shadowBlur = 6;
      g.shadowOffsetX = 2;
      g.shadowOffsetY = 4;
      g.drawImage(t, i * S, 0);
      g.restore();
    }
    wait = wait.filter(function (z) {
      return z !== n;
    });
    delete jobs[n];
    return (done[n] = { img: c, s: S, r: R0, open: OPEN, dirs: DIRS, c: K.c });
  }
  function bake(n) {
    if (done[n]) return done[n];
    if (!KIND[n]) return null;
    return paint(jobs[n] || open(n));
  }
  function idle() {
    if (!wait.length) return;
    (
      w.requestIdleCallback ||
      function (f) {
        return setTimeout(f, 60);
      }
    )(
      function () {
        var n = wait[0];
        if (n) paint(jobs[n] || (jobs[n] = open(n)), w.performance.now() + 5);
        idle();
      },
      { timeout: 1500 }
    );
  }

  /* ---------------------------------------------------- where the ink of a letter is */
  var MEM = {},
    tc = null;
  function spots(ch, font, fs, wide, gap) {
    var key = ch + '|' + font + '|' + ((gap * 100) | 0) + '|' + (((wide / fs) * 20) | 0);
    if (MEM[key]) return MEM[key];
    if (!tc) tc = d.createElement('canvas');
    var P = 46,
      g = tc.getContext('2d', { willReadFrequently: true }),
      f = font.replace('%s', P + 'px');
    g.font = f;
    var m = g.measureText(ch),
      mw = m.width || 1,
      k = ((wide / fs) * P) / mw,
      W = Math.ceil(mw * k) + 8,
      H = 78,
      base = 54;
    tc.width = W;
    tc.height = H;
    g.font = f;
    g.setTransform(k, 0, 0, 1, 4, base);
    g.fillText(ch, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    var im = g.getImageData(0, 0, W, H).data,
      n = W * H,
      D = new Float32Array(n),
      x,
      y,
      i,
      B = 1e4,
      off = ((m.fontBoundingBoxAscent || P * 0.9) - (m.fontBoundingBoxDescent || P * 0.25)) / 2;
    for (i = 0; i < n; i++) D[i] = im[i * 4 + 3] > 110 ? B : 0;
    for (y = 1; y < H - 1; y++)
      for (x = 1; x < W - 1; x++) {
        i = y * W + x;
        if (D[i]) D[i] = Math.min(D[i], D[i - 1] + 1, D[i - W] + 1, D[i - W - 1] + 1.4, D[i - W + 1] + 1.4);
      }
    for (y = H - 2; y > 0; y--)
      for (x = W - 2; x > 0; x--) {
        i = y * W + x;
        if (D[i]) D[i] = Math.min(D[i], D[i + 1] + 1, D[i + W] + 1, D[i + W + 1] + 1.4, D[i + W - 1] + 1.4);
      }
    /* walk the middle of the strokes, always taking the emptiest place next */
    var C = [],
      best = 0;
    for (i = 0; i < n; i++)
      if (D[i] > 1.4 && D[i] < B) {
        var r = i % W,
          up = D[i] >= D[i - 1] && D[i] >= D[i + 1],
          sd = D[i] >= D[i - W] && D[i] >= D[i + W];
        if (up || sd) {
          C.push([r, (i / W) | 0, D[i], 1e9]);
          best = Math.max(best, D[i]);
        }
      }
    C = C.filter(function (c) {
      return c[2] >= best * 0.58;
    });
    var out = [],
      cur = null;
    C.forEach(function (c) {
      if (!cur || c[1] - c[2] * 0.4 > cur[1] - cur[2] * 0.4) cur = c;
    });
    while (cur && out.length < 26) {
      out.push({ x: (cur[0] - 4) / P - wide / fs / 2, y: (cur[1] - base + off) / P, t: cur[2] / P });
      var far = null;
      for (i = 0; i < C.length; i++) {
        var c2 = C[i],
          dx = c2[0] - cur[0],
          dy = c2[1] - cur[1],
          q = Math.sqrt(dx * dx + dy * dy);
        if (q < c2[3]) c2[3] = q;
        if (!far || c2[3] + c2[2] * 0.3 > far[3] + far[2] * 0.3) far = c2;
      }
      cur = far && far[3] > gap * P ? far : null;
    }
    return (MEM[key] = out);
  }
  w.BHFlowers = {
    get: function (n) {
      return done[n] || null;
    },
    bake: bake,
    names: names,
    spots: spots,
    start: idle,
    kinds: KIND
  };
})(window, document);
