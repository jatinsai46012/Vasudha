/* VASUDHA voyages: film cuts that carry you from page to page
   The first page plays the first half of a film and ends on a wall of golden light.
   The next page starts inside that same light and plays the second half, so the
   page load in the middle is never seen.
     story  -> sign in    dive into the sun, through the clouds, out into a morning field
     sign in -> VASUDHA   the form turns into a golden seed, night falls, the seed is sown;
                          it grows into the VASUDHA emblem and the camera flies through the ring
     any other page       the short cloud flight, at dusk or in the morning
   Voyage.go(open, { x, y, film: 'dive' | 'seed', mood: 'day' | 'dusk', name, card })
   Canvas 2D, no library. A click, a key or a scroll skips ahead. Reduced motion: plain links. */
(function (w, d) {
  'use strict';
  if (w.Voyage) return;
  var H = d.documentElement,
    KEY = 'bh_voyage',
    TAU = Math.PI * 2,
    GOLD = '#fff1c9';
  var mq = w.matchMedia ? w.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  function off() {
    var s = null;
    try {
      s = localStorage.getItem('bh_motion');
    } catch (e) {}
    return !!(mq.matches || s === 'off' || (d.body && d.body.classList.contains('rm')));
  }
  function lite() {
    return (navigator.hardwareConcurrency || 8) <= 2 || (d.body && d.body.classList.contains('perf'));
  }
  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }
  function seg(t, a, b) {
    return clamp((t - a) / (b - a), 0, 1);
  }
  function smooth(k) {
    return k * k * (3 - 2 * k);
  }
  function out(k) {
    return 1 - Math.pow(1 - k, 3);
  }
  function back(k) {
    var c = 1.9;
    return k <= 0 ? 0 : k >= 1 ? 1 : 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2);
  }
  function mix(a, b, k) {
    return a + (b - a) * k;
  }
  function rnd(a, b) {
    return a + Math.random() * (b - a);
  }
  function rgb(a, b, k, o) {
    return (
      'rgba(' +
      (mix(a[0], b[0], k) | 0) +
      ',' +
      (mix(a[1], b[1], k) | 0) +
      ',' +
      (mix(a[2], b[2], k) | 0) +
      ',' +
      (o == null ? 1 : o) +
      ')'
    );
  }
  var seedN = 7;
  function rs() {
    seedN = (seedN * 16807) % 2147483647;
    return seedN / 2147483647;
  } /* same picture on both pages */

  /* ------------------------------------------------ stage */
  var cv = null,
    g = null,
    W = 0,
    Hh = 0,
    raf = 0;
  function stage() {
    W = w.innerWidth;
    Hh = w.innerHeight;
    if (!cv) {
      cv = d.createElement('canvas');
      cv.className = 'vy-cv';
      cv.setAttribute('aria-hidden', 'true');
      (d.body || H).appendChild(cv);
    }
    var q = Math.min(w.devicePixelRatio || 1, lite() ? 0.8 : 1.3);
    cv.width = Math.round(W * q);
    cv.height = Math.round(Hh * q);
    g = cv.getContext('2d');
    g.setTransform(q, 0, 0, q, 0, 0);
    return g;
  }
  function strike() {
    cancelAnimationFrame(raf);
    raf = 0;
    if (cv) {
      cv.remove();
      cv = null;
    }
  }

  /* ------------------------------------------------ clouds: lit puffs baked once from noise */
  var PUFF = null;
  var baking = null;
  function puffs() {
    if (!PUFF && !baking) baking = cloudBaker();
    while (!PUFF) baking();
    return PUFF;
  }
  /* returns a function that finishes one row of work each time it is called */
  function cloudBaker() {
    var T = [],
      i;
    for (i = 0; i < 4096; i++) T.push(rs());
    function n2(x, y) {
      var a = Math.floor(x),
        b = Math.floor(y),
        u = x - a,
        v = y - b;
      u = u * u * (3 - 2 * u);
      v = v * v * (3 - 2 * v);
      function h(p, q) {
        return T[((p & 63) + (q & 63) * 64) & 4095];
      }
      return mix(mix(h(a, b), h(a + 1, b), u), mix(h(a, b + 1), h(a + 1, b + 1), u), v);
    }
    function fb(x, y) {
      return (
        n2(x, y) * 0.52 +
        n2(x * 2.1 + 9, y * 2.1) * 0.27 +
        n2(x * 4.3, y * 4.3 + 5) * 0.14 +
        n2(x * 9, y * 9) * 0.07
      );
    }
    var w0 = 176,
      h0 = 128,
      PAL = [
        [
          [78, 46, 92],
          [255, 186, 118]
        ],
        [
          [176, 206, 224],
          [255, 252, 236]
        ]
      ],
      res = [[], []];
    var s = 0,
      row = 0,
      D = null;
    return function () {
      var x, y;
      if (!row) D = new Float32Array(w0 * h0);
      for (y = row; y < Math.min(h0, row + 16); y++)
        for (x = 0; x < w0; x++) {
          var ex = (x / w0 - 0.5) * 2,
            ey = (y / h0 - 0.5) * 2,
            r = Math.sqrt(ex * ex * 1.05 + ey * ey * 1.2),
            v = fb(x / 25 + s * 17, y / 25 + s * 11) * 1.25 + (1 - r) * 1.02 - 0.86;
          D[y * w0 + x] = smooth(clamp(v * 1.75, 0, 1)) * smooth(clamp((1.02 - r) * 4, 0, 1));
        }
      row += 16;
      if (row < h0) return;
      row = 0;
      for (var p = 0; p < 2; p++) {
        var c = d.createElement('canvas');
        c.width = w0;
        c.height = h0;
        var cx = c.getContext('2d'),
          im = cx.createImageData(w0, h0),
          A = PAL[p][0],
          Bb = PAL[p][1];
        for (y = 0; y < h0; y++)
          for (x = 0; x < w0; x++) {
            i = y * w0 + x;
            var up = 0,
              k;
            for (k = 1; k < 6; k++) up += D[Math.min(h0 - 1, y + k * 5) * w0 + x];
            var li = clamp(1.12 - up * 0.24 + (y / h0 - 0.5) * 0.5, 0, 1);
            im.data[i * 4] = mix(A[0], Bb[0], li);
            im.data[i * 4 + 1] = mix(A[1], Bb[1], li);
            im.data[i * 4 + 2] = mix(A[2], Bb[2], li);
            im.data[i * 4 + 3] = D[i] * 255;
          }
        cx.putImageData(im, 0, 0);
        res[p].push(c);
      }
      if (++s === 3) PUFF = res;
    };
  }
  function glow(x, y, r, stops, a, op) {
    var q = g.createRadialGradient(x, y, 0, x, y, r);
    stops.forEach(function (s) {
      q.addColorStop(s[0], s[1]);
    });
    g.globalAlpha = a;
    g.globalCompositeOperation = op || 'source-over';
    g.fillStyle = q;
    g.fillRect(x - r, y - r, r * 2, r * 2);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }
  function rays(x, y, r, rot, a, n, col) {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.globalCompositeOperation = 'lighter';
    var q = g.createRadialGradient(0, 0, 0, 0, 0, r);
    q.addColorStop(0, 'rgba(' + col + ',.55)');
    q.addColorStop(0.5, 'rgba(' + col + ',.16)');
    q.addColorStop(1, 'rgba(' + col + ',0)');
    g.fillStyle = q;
    g.globalAlpha = a;
    for (var i = 0; i < n; i++) {
      g.rotate(TAU / n);
      var wd = 0.07 + 0.1 * Math.abs(Math.sin(i * 2.7 + rot * 3));
      for (var j = 1; j < 6; j++) {
        g.globalAlpha = a * 0.3;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(r, (-r * wd * j) / 5);
        g.lineTo(r, (r * wd * j) / 5);
        g.closePath();
        g.fill();
      }
    }
    g.restore();
  }
  function streaks(L, x, y, v, a, cols) {
    g.lineCap = 'round';
    var R = Math.sqrt(W * W + Hh * Hh);
    L.forEach(function (p, i) {
      p.z -= v;
      if (p.z <= 0.03) {
        p.z = 1;
        p.a = rnd(0, TAU);
      }
      var r1 = 30 / p.z - 30,
        r2 = 30 / Math.max(0.025, p.z - v * 1.7) - 30;
      if (r1 > R) return;
      g.globalAlpha = a * clamp(1.2 - p.z, 0, 1);
      g.strokeStyle = cols[i % cols.length];
      g.lineWidth = p.s * (1.7 - p.z);
      g.beginPath();
      g.moveTo(x + Math.cos(p.a) * r1, y + Math.sin(p.a) * r1);
      g.lineTo(x + Math.cos(p.a) * r2, y + Math.sin(p.a) * r2);
      g.stroke();
    });
    g.globalAlpha = 1;
  }
  function lines(n) {
    var L = [];
    for (var i = 0; i < n; i++) L.push({ a: rnd(0, TAU), z: rnd(0.1, 1), s: rnd(0.7, 2.3) });
    return L;
  }
  function gold(a) {
    if (a <= 0) return;
    g.globalAlpha = Math.min(1, a);
    g.fillStyle = GOLD;
    g.fillRect(0, 0, W, Hh);
    g.globalAlpha = 1;
  }
  /* solid 3D words, each letter on its own */
  function words(txt, x, y, px, f, o) {
    g.save();
    g.font = (o.w || 800) + ' ' + px + 'px "' + (o.font || 'Vasudha Display') + '",sans-serif';
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    var L = o.whole ? [txt] : txt.split(''),
      ws = L.map(function (c) {
        return g.measureText(c).width * (o.track || 1);
      }),
      tot = ws.reduce(function (a, b) {
        return a + b;
      }, 0),
      m = Math.min(1, (W * 0.92) / tot),
      cx = x - (tot * m) / 2;
    L.forEach(function (c, i) {
      var s = f(i, L.length),
        lx = cx + (ws[i] * m) / 2;
      cx += ws[i] * m;
      if (!s || s.a <= 0.01 || c === ' ') return;
      g.save();
      g.globalAlpha = Math.min(1, s.a);
      g.translate(lx + (s.x || 0), y + (s.y || 0));
      g.rotate(s.r || 0);
      g.scale(m * s.s * (s.sx == null ? 1 : s.sx), m * s.s);
      var dep = Math.max(2, px * 0.055),
        q;
      if (o.deep !== false)
        for (q = Math.ceil(dep); q > 0; q--) {
          g.fillStyle = rgb([214, 140, 54], [92, 44, 20], q / dep);
          g.fillText(c, 0, q);
        }
      var gr = g.createLinearGradient(0, -px * 0.42, 0, px * 0.42);
      (
        o.fill || [
          [0, '#fffbe8'],
          [0.45, '#ffe19a'],
          [0.52, '#ffc355'],
          [1, '#ffdf9c']
        ]
      ).forEach(function (z) {
        gr.addColorStop(z[0], z[1]);
      });
      g.fillStyle = gr;
      g.fillText(c, 0, 0);
      g.restore();
    });
    g.restore();
  }

  /* ================================================ film 1: through the clouds */
  function Clouds(mood) {
    var P = puffs(),
      N = lite() ? 26 : 46,
      C = [],
      S = lines(lite() ? 50 : 120),
      tm = 0,
      i;
    for (i = 0; i < N; i++)
      C.push({
        a: rnd(0, TAU),
        z: Math.pow((i + 0.5) / N, 0.8),
        r: rnd(0.16, 0.62),
        s: rnd(0.32, 0.7),
        k: i % 3,
        q: rnd(-0.5, 0.5)
      });
    /* k: 0 dusk .. 1 morning;  v: speed;  sky, cl, sun: strength */
    this.draw = function (dt, k, v, sky, cl, sun, x, y) {
      tm += dt;
      if (mood === 'dusk') k = 1 - k;
      var i,
        M = Math.max(W, Hh);
      if (sky > 0.004) {
        g.globalAlpha = sky;
        var q = g.createLinearGradient(0, 0, 0, Hh);
        q.addColorStop(0, rgb([10, 16, 50], [74, 160, 216], k));
        q.addColorStop(0.42, rgb([88, 52, 104], [166, 216, 236], k));
        q.addColorStop(0.72, rgb([240, 128, 82], [240, 247, 226], k));
        q.addColorStop(1, rgb([255, 184, 104], [255, 240, 190], k));
        g.fillStyle = q;
        g.fillRect(0, 0, W, Hh);
        g.globalAlpha = 1;
      }
      if (sun > 0.01) {
        glow(
          x,
          y,
          M * 0.62,
          [
            [0, 'rgba(255,246,214,.95)'],
            [0.09, 'rgba(255,226,150,.8)'],
            [0.3, rgb([255, 140, 70], [255, 222, 140], k, 0.34)],
            [1, 'rgba(255,180,90,0)']
          ],
          sun,
          'lighter'
        );
        rays(x, y, M * 0.95, tm * 0.22, sun * 0.6, 13, '255,226,160');
      }
      C.sort(function (a, b) {
        return b.z - a.z;
      });
      for (i = 0; i < C.length; i++) {
        var c = C[i];
        c.z -= v * dt * (0.35 + c.z);
        if (c.z < 0.045) {
          if (cl < 0.5) {
            c.z = 9;
          } else {
            c.z = 1;
            c.a = rnd(0, TAU);
            c.r = rnd(0.16, 0.62);
          }
        }
        if (c.z > 1.01) continue;
        var pr = 0.36 / c.z,
          px = x + Math.cos(c.a) * c.r * M * pr,
          py = y + Math.sin(c.a) * c.r * M * pr * 0.86,
          sz = c.s * M * pr,
          al = Math.min(1, (1 - c.z) * 3.4) * clamp((c.z - 0.045) * 9, 0, 1) * Math.min(1, cl);
        if (al < 0.01 || px < -sz || px > W + sz || py < -sz || py > Hh + sz) continue;
        g.save();
        g.translate(px, py);
        g.rotate(c.a - Math.PI / 2 + Math.PI + c.q);
        if (k < 0.98) {
          g.globalAlpha = al * (1 - k);
          g.drawImage(P[0][c.k], -sz * 0.6, -sz * 0.43, sz * 1.2, sz * 0.86);
        }
        if (k > 0.02) {
          g.globalAlpha = al * k;
          g.drawImage(P[1][c.k], -sz * 0.6, -sz * 0.43, sz * 1.2, sz * 0.86);
        }
        g.restore();
      }
      if (v > 0.25)
        streaks(S, x, y, v * dt * 0.55, Math.min(0.8, v * 0.4) * Math.max(sky, 0.25), [
          '#ffffff',
          '#ffe9b8',
          '#ffd08a'
        ]);
    };
  }
  /* a flock of field egrets crossing the morning */
  function flock(t, a) {
    if (a <= 0) return;
    g.strokeStyle = '#ffffff';
    g.fillStyle = '#ffffff';
    g.lineCap = 'round';
    for (var i = 0; i < 9; i++) {
      var row = Math.ceil(i / 2),
        sd = i % 2 ? -1 : 1,
        s = Math.max(9, W * 0.012) * (1 + t * 1.4),
        x = W * (-0.1 + t * 1.25) - row * s * 2.6,
        y = Hh * (0.42 - t * 0.2) + sd * row * s * 1.25 + Math.sin(t * 9 + i) * 4,
        f = Math.sin(t * 34 + i * 0.7);
      g.globalAlpha = a;
      g.lineWidth = s * 0.2;
      g.beginPath();
      g.moveTo(x - s * 1.1, y - f * s * 0.95);
      g.quadraticCurveTo(x - s * 0.45, y - f * s * 0.4 - s * 0.2, x, y);
      g.quadraticCurveTo(x + s * 0.45, y - f * s * 0.4 - s * 0.2, x + s * 1.1, y - f * s * 0.95);
      g.stroke();
      g.beginPath();
      g.ellipse(x, y, s * 0.2, s * 0.13, 0, 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  function dive(o, done) {
    var C = new Clouds(o.mood),
      t0 = 0,
      last = 0,
      T = 2150,
      x = o.x,
      y = o.y,
      hx = W / 2,
      hy = Hh * 0.46,
      R = Math.sqrt(W * W + Hh * Hh),
      P = puffs(),
      sp = lines(60),
      hit = false;
    pageOut(x, y);
    return play(
      T,
      function (t, dt) {
        g.clearRect(0, 0, W, Hh);
        var op = Math.pow(seg(t, 0.16, 0.6), 2.1),
          r = op * R * 1.05,
          k = smooth(seg(t, 0.45, 0.95)),
          m = smooth(seg(t, 0.2, 0.7)),
          sx = mix(x, hx, m),
          sy = mix(y, hy, m);
        if (r > 1) {
          C.draw(dt, k, 0.35 + seg(t, 0.25, 0.9) * 1.7, 1, 1, 0.6 + seg(t, 0.3, 1) * 0.6, sx, sy);
          if (r < R) {
            g.globalCompositeOperation = 'destination-in';
            var q = g.createRadialGradient(x, y, 0, x, y, r);
            q.addColorStop(0, '#000');
            q.addColorStop(0.82, '#000');
            q.addColorStop(1, 'rgba(0,0,0,0)');
            g.fillStyle = q;
            g.fillRect(0, 0, W, Hh);
            g.globalCompositeOperation = 'source-over';
          }
          /* the mouth of the portal is boiling cloud, with a burning rim */
          if (r < R * 0.98) {
            var n = 26,
              z = Math.min(r * 0.62, Math.max(W, Hh) * 0.36);
            for (var i = 0; i < n; i++) {
              var a = (i / n) * TAU + t * (i % 2 ? 1.6 : -1.2),
                rr = r * (0.94 + 0.07 * Math.sin(i * 2.3 + t * 22));
              g.save();
              g.translate(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
              g.rotate(a + Math.PI / 2 + Math.PI);
              g.globalAlpha = 0.92;
              var c = P[o.mood === 'dusk' ? 1 : 0][i % 3];
              g.drawImage(c, -z * 0.6, -z * 0.42, z * 1.2, z * 0.84);
              g.restore();
            }
            g.globalAlpha = 1;
            g.globalCompositeOperation = 'lighter';
            g.strokeStyle = '#ffd98a';
            g.lineWidth = Math.max(2, r * 0.02);
            g.globalAlpha = 0.5 * (1 - op);
            g.beginPath();
            g.arc(x, y, r * 0.86, 0, TAU);
            g.stroke();
            g.globalCompositeOperation = 'source-over';
          }
        }
        /* light is pulled out of the page into the point before it opens */
        if (t < 0.34) {
          var u = seg(t, 0, 0.3),
            b = 1 - u;
          g.lineCap = 'round';
          sp.forEach(function (p, i) {
            var ds = (0.15 + p.z * 0.85) * R * 0.55 * Math.pow(b, 1.4) + 6,
              tw = p.a + u * 2.6;
            g.globalAlpha = Math.min(1, u * 4) * 0.85;
            g.strokeStyle = i % 3 ? '#ffc46b' : '#b5d27a';
            g.lineWidth = p.s * 1.4;
            g.beginPath();
            g.moveTo(x + Math.cos(tw) * ds, y + Math.sin(tw) * ds);
            g.lineTo(x + Math.cos(tw - 0.16) * (ds * 1.2 + 8), y + Math.sin(tw - 0.16) * (ds * 1.2 + 8));
            g.stroke();
          });
          g.globalAlpha = 1;
          glow(
            x,
            y,
            30 + u * 130,
            [
              [0, '#fffbe6'],
              [0.25, 'rgba(255,214,120,.8)'],
              [1, 'rgba(255,150,60,0)']
            ],
            Math.min(1, u * 1.6),
            'lighter'
          );
        }
        if (o.title) {
          var ta = seg(t, 0.46, 0.6),
            te = seg(t, 0.82, 0.96),
            sz = Math.min(W * 0.11, Hh * 0.16);
          words(
            o.title,
            W / 2,
            Hh * 0.45,
            sz,
            function (i, n) {
              var k2 = back(seg(t, 0.44 + i * 0.012, 0.6 + i * 0.012));
              return {
                a: ta * (1 - te),
                s: mix(2.6, 1, k2) + te * te * 2.4,
                x: (i - n / 2) * te * te * sz * 1.6,
                r: (1 - k2) * (i % 2 ? 0.4 : -0.4)
              };
            },
            {}
          );
          words(
            o.sub,
            W / 2,
            Hh * 0.45 + sz * 0.95,
            sz * 0.42,
            function () {
              return { a: smooth(seg(t, 0.55, 0.66)) * (1 - te), s: 1 + te * 1.6 };
            },
            {
              font: 'Vasudha Telugu',
              w: 700,
              whole: true,
              fill: [
                [0, '#ffffff'],
                [1, '#ffe9a8']
              ]
            }
          );
        }
        gold(smooth(seg(t, 0.84, 1)));
        if (!hit && t > 0.17) {
          hit = true;
          if (w.Cine) {
            w.Cine.punch(12);
          }
        }
      },
      done
    );
  }
  function morning(o, done) {
    var C = new Clouds('day'),
      k0 = o.mood === 'dusk' ? 0 : 1;
    return play(
      2100,
      function (t, dt) {
        g.clearRect(0, 0, W, Hh);
        var cl = 1 - smooth(seg(t, 0.42, 0.95));
        C.draw(
          dt,
          k0,
          mix(1.9, 0.28, out(seg(t, 0, 0.8))),
          1 - smooth(seg(t, 0.1, 0.5)),
          cl,
          1 - smooth(seg(t, 0.25, 0.9)),
          W / 2,
          Hh * 0.46
        );
        if (k0) flock(seg(t, 0.3, 1), smooth(seg(t, 0.3, 0.42)) * (1 - smooth(seg(t, 0.85, 1))));
        gold(1 - smooth(seg(t, 0, 0.3)));
      },
      done
    );
  }

  /* ================================================ film 2: the seed */
  function Field() {
    var st = [],
      pl = [],
      rt = [],
      i,
      k;
    seedN = 4242;
    for (i = 0; i < 170; i++) st.push([rs(), rs() * 0.62, 0.5 + rs() * 1.5, rs() * 6]);
    for (k = 0; k < (lite() ? 6 : 9); k++) {
      var dp = 1 / (0.24 + k * 0.17),
        n = Math.round(9 + 11 / Math.sqrt(dp));
      for (i = 0; i < n; i++)
        pl.push({ u: ((i + 0.5 + (rs() - 0.5) * 0.4) / n) * 2 - 1, d: dp, r: rs(), k: k });
    }
    pl.sort(function (a, b) {
      return a.d - b.d;
    });
    function root(x, y, a, len, wd, gen) {
      var pts = [[x, y]],
        n = 9,
        j;
      for (j = 0; j < n; j++) {
        a += (rs() - 0.5) * 0.55;
        x += (Math.cos(a) * len) / n;
        y += (Math.sin(a) * len) / n;
        pts.push([x, y]);
        if (gen < 2 && j > 1 && rs() < 0.34)
          root(x, y, a + (rs() < 0.5 ? -1 : 1) * (0.5 + rs() * 0.5), len * 0.5, wd * 0.6, gen + 1);
      }
      rt.push({ p: pts, w: wd, g: gen });
    }
    for (i = 0; i < 9; i++) root(0, 0, 0.16 * Math.PI + (i / 8) * 0.68 * Math.PI, 0.17 + rs() * 0.12, 1, 0);
    this.gy = function () {
      return Hh * 0.72;
    };
    this.rad = function () {
      return Math.min(Hh * 0.255, W * 0.33);
    };
    /* a: how far night has come;  lift: how far the ground has risen */
    this.night = function (a, lift, tm, li) {
      var gy = this.gy(),
        hz = mix(Hh * 1.25, gy - Hh * 0.1, lift),
        i;
      if (a > 0) {
        var q = g.createLinearGradient(0, 0, 0, Hh);
        q.addColorStop(0, 'rgba(5,9,30,' + Math.min(1, a * 1.5) + ')');
        q.addColorStop(0.5, 'rgba(27,24,72,' + a + ')');
        q.addColorStop(0.8, 'rgba(126,62,82,' + a * a + ')');
        q.addColorStop(1, 'rgba(255,150,90,' + a * a + ')');
        g.fillStyle = q;
        g.fillRect(0, 0, W, Hh);
        g.fillStyle = '#fff';
        st.forEach(function (s) {
          g.globalAlpha = a * a * (0.45 + 0.45 * Math.sin(tm * 2.4 + s[3]));
          g.fillRect(s[0] * W, s[1] * Hh, s[2], s[2]);
        });
        g.globalAlpha = 1;
      }
      if (lift > 0) {
        if (li > 0)
          glow(
            W / 2,
            hz,
            Math.max(W, Hh) * 0.55,
            [
              [0, 'rgba(255,190,96,.75)'],
              [0.4, 'rgba(255,120,70,.25)'],
              [1, 'rgba(255,100,60,0)']
            ],
            li,
            'lighter'
          );
        var s = g.createLinearGradient(0, hz, 0, Hh);
        s.addColorStop(0, '#5a3322');
        s.addColorStop(0.22, '#3a2016');
        s.addColorStop(1, '#140a08');
        g.fillStyle = s;
        g.beginPath();
        g.moveTo(-5, Hh + 5);
        g.lineTo(-5, hz + 6);
        for (i = 0; i <= 20; i++) g.lineTo((W * i) / 20, hz + Math.sin(i * 0.9) * 3);
        g.lineTo(W + 5, Hh + 5);
        g.fill();
        g.strokeStyle = 'rgba(255,190,120,.16)';
        for (i = -16; i <= 16; i++) {
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(W / 2 + i * W * 0.034, hz + 4);
          g.lineTo(W / 2 + i * W * 0.24, Hh + 10);
          g.stroke();
        }
      }
    };
    this.roots = function (t, tm) {
      var gy = this.gy(),
        M = Math.min(Hh, W) * 1.15;
      g.lineCap = g.lineJoin = 'round';
      rt.forEach(function (r) {
        var k = seg(t, r.g * 0.22, 0.5 + r.g * 0.25) * r.p.length;
        if (k <= 0) return;
        [
          [5, 'rgba(255,170,70,.2)'],
          [1.7, '#ffd98a']
        ].forEach(function (z) {
          g.strokeStyle = z[1];
          g.lineWidth = z[0] * (0.5 + r.w * 0.8);
          g.beginPath();
          for (var i = 0; i < Math.min(r.p.length, Math.ceil(k)); i++) {
            var p = r.p[i];
            if (i) g.lineTo(W / 2 + p[0] * M, gy + p[1] * M);
            else g.moveTo(W / 2 + p[0] * M, gy + p[1] * M);
          }
          g.stroke();
        });
      });
    };
    this.crops = function (t, tm) {
      var gy = this.gy(),
        hz = gy - Hh * 0.1;
      g.lineCap = 'round';
      pl.forEach(function (p) {
        var pr = 1 / p.d,
          y = hz + (Hh * 0.98 - hz) * Math.min(1.1, 0.06 + pr * 0.62),
          x = W / 2 + p.u * W * (0.42 + pr * 0.62);
        if (Math.abs(x - W / 2) < W * 0.05 * (1 + pr) || y > Hh * 1.06) return;
        var k = back(seg(t, Math.abs(p.u) * 0.55 + p.r * 0.1, Math.abs(p.u) * 0.55 + 0.4 + p.r * 0.1)),
          h = Hh * (0.035 + 0.09 * pr) * k * (0.8 + p.r * 0.4);
        if (h < 1) return;
        var b = Math.sin(tm * 2.2 + p.u * 5 + p.r * 3) * h * 0.13;
        for (var j = -1; j < 2; j++) {
          g.strokeStyle = j
            ? rgb([46, 92, 40], [118, 168, 66], pr / 1.5)
            : rgb([70, 112, 44], [168, 200, 88], pr / 1.5);
          g.lineWidth = Math.max(1, h * 0.05);
          g.beginPath();
          g.moveTo(x, y);
          g.quadraticCurveTo(x + j * h * 0.12, y - h * 0.6, x + j * h * 0.4 + b, y - h * (j ? 0.72 : 1));
          g.stroke();
        }
        g.fillStyle = '#ffc857';
        for (j = 0; j < 4; j++) {
          g.beginPath();
          g.ellipse(
            x + b * (1 - j * 0.12) + (j % 2 ? 1 : -1) * h * 0.035,
            y - h * (1.02 - j * 0.075),
            h * 0.03,
            h * 0.055,
            0,
            0,
            TAU
          );
          g.fill();
        }
      });
    };
    /* the emblem: a sprout inside a ring of light */
    this.emblem = function (gr, ring, tm, a) {
      var gy = this.gy(),
        R = this.rad(),
        cx = W / 2,
        cy = gy - R,
        s = R / 24,
        top = mix(gy, cy - 3 * s, out(gr));
      g.save();
      g.globalAlpha = a;
      g.lineCap = 'round';
      if (gr > 0) {
        g.shadowColor = 'rgba(255,196,107,.8)';
        g.shadowBlur = lite() ? 0 : 18;
        g.strokeStyle = '#e8c46a';
        g.lineWidth = 2.6 * s * 0.8;
        g.beginPath();
        g.moveTo(cx, gy);
        g.quadraticCurveTo(cx + Math.sin(tm * 2) * s, mix(gy, top, 0.5), cx, top);
        g.stroke();
        g.shadowBlur = 0;
        if (gr > 0.1) {
          g.fillStyle = '#d7ec9a';
          g.beginPath();
          g.ellipse(cx, top - 1.4 * s, 1.5 * s, 3.4 * s, Math.sin(tm * 2) * 0.1, 0, TAU);
          g.fill();
        }
        [
          [-1, 0.42, 0.42, '#5f9b43', '#2f6a2a'],
          [1, 0.5, 0.58, '#8fc052', '#4d8a35'],
          [-1, 0.72, 0.8, '#a9d468', '#5f9b43'],
          [1, 0.78, 0.9, '#c4e58a', '#7fb04c']
        ].forEach(function (l, i) {
          var o2 = back(seg(gr, l[1], l[1] + 0.3));
          if (o2 <= 0) return;
          var y0 = mix(gy, top, l[2]),
            z = (i < 2 ? 11.5 : 8.5) * s * o2,
            q = g.createLinearGradient(cx, y0, cx + l[0] * z, y0 - z);
          q.addColorStop(0, l[4]);
          q.addColorStop(1, l[3]);
          g.fillStyle = q;
          g.save();
          g.translate(cx, y0);
          g.rotate(l[0] * (Math.sin(tm * 2.3 + i) * 0.05 + (1 - o2) * 0.9));
          g.beginPath();
          g.moveTo(0, 0);
          g.bezierCurveTo(l[0] * z * 0.1, -z * 0.62, l[0] * z * 0.52, -z * 0.98, l[0] * z, -z * 0.95);
          g.bezierCurveTo(l[0] * z * 1.02, -z * 0.4, l[0] * z * 0.62, z * 0.02, 0, 0);
          g.fill();
          g.strokeStyle = 'rgba(255,255,230,.5)';
          g.lineWidth = Math.max(1, s * 0.22);
          g.beginPath();
          g.moveTo(0, 0);
          g.quadraticCurveTo(l[0] * z * 0.5, -z * 0.35, l[0] * z * 0.88, -z * 0.84);
          g.stroke();
          g.restore();
        });
        if (gr > 0.85)
          glow(
            cx,
            top - s,
            9 * s,
            [
              [0, '#fff8dc'],
              [0.3, 'rgba(255,214,120,.75)'],
              [1, 'rgba(255,180,80,0)']
            ],
            a * seg(gr, 0.85, 1) * (0.8 + 0.2 * Math.sin(tm * 9)),
            'lighter'
          );
      }
      if (ring > 0) {
        var a0 = Math.PI / 2,
          a1 = a0 + TAU * smooth(ring);
        [
          [9, 'rgba(255,170,70,.18)'],
          [4.6, 'rgba(255,190,96,.45)'],
          [2.3, '#ffc46b'],
          [0.8, '#fff6d8']
        ].forEach(function (z) {
          g.strokeStyle = z[1];
          g.globalAlpha = a;
          g.lineWidth = z[0] * s;
          g.beginPath();
          g.arc(cx, cy, R, a0, a1);
          g.stroke();
        });
        if (ring < 1)
          glow(
            cx + Math.cos(a1) * R,
            cy + Math.sin(a1) * R,
            14 * s,
            [
              [0, '#ffffff'],
              [0.2, 'rgba(255,226,150,.9)'],
              [1, 'rgba(255,150,60,0)']
            ],
            a,
            'lighter'
          );
      }
      g.restore();
    };
  }
  function seedAt(x, y, r, tm, a) {
    rays(x, y, r * 9, tm * 0.6, 0.75 * a, 11, '255,206,120');
    glow(
      x,
      y,
      r * 5.5,
      [
        [0, 'rgba(255,244,200,.95)'],
        [0.25, 'rgba(255,200,100,.55)'],
        [1, 'rgba(255,150,60,0)']
      ],
      a,
      'lighter'
    );
    g.save();
    g.globalAlpha = a;
    g.translate(x, y);
    g.rotate(Math.sin(tm * 3) * 0.18);
    for (var i = 0; i < 2; i++) {
      g.save();
      g.rotate(i ? 0.7 : -0.5);
      g.strokeStyle = i ? 'rgba(181,226,122,.9)' : 'rgba(255,226,150,.9)';
      g.lineWidth = Math.max(1, r * 0.05);
      g.beginPath();
      g.ellipse(0, 0, r * 2.5, r * (0.6 + 0.25 * Math.sin(tm * 4 + i * 2)), 0, 0, TAU);
      g.stroke();
      g.restore();
    }
    var q = g.createRadialGradient(-r * 0.3, -r * 0.4, 0, 0, 0, r * 1.5);
    q.addColorStop(0, '#fffbe6');
    q.addColorStop(0.35, '#ffd46e');
    q.addColorStop(0.75, '#e08a2a');
    q.addColorStop(1, '#8a4312');
    g.fillStyle = q;
    g.beginPath();
    g.moveTo(0, -r * 1.45);
    g.bezierCurveTo(r * 1.15, -r * 0.5, r * 1.05, r * 1.1, 0, r * 1.1);
    g.bezierCurveTo(-r * 1.05, r * 1.1, -r * 1.15, -r * 0.5, 0, -r * 1.45);
    g.fill();
    var tw = Math.cos(tm * 5);
    g.strokeStyle = 'rgba(120,58,14,.55)';
    g.lineWidth = Math.max(1, r * 0.07);
    g.beginPath();
    g.moveTo(0, -r * 1.3);
    g.quadraticCurveTo(r * 0.62 * tw, 0, 0, r * 1.05);
    g.stroke();
    g.restore();
  }
  function sow(o, done) {
    var F = new Field(),
      card = o.card,
      r = card
        ? card.getBoundingClientRect()
        : { left: W * 0.3, top: Hh * 0.3, width: W * 0.4, height: Hh * 0.4 },
      D = [],
      n = lite() ? 150 : 340,
      i,
      tm = 0,
      qx = W / 2,
      qy = Hh * 0.34,
      gy = F.gy(),
      Z = Math.min(W, Hh) * 0.055,
      boom = false,
      T = 3000;
    for (i = 0; i < n; i++)
      D.push({
        x: r.left + Math.random() * r.width,
        y: r.top + Math.random() * r.height,
        d: Math.random() * 0.16,
        s: rnd(2, 6.5),
        c: ['#ffd98a', '#ffc46b', '#fff6dc', '#9ccc5e', '#5f9b43'][i % 5],
        a: rnd(0.8, 2.6) * (i % 2 ? 1 : -1),
        r: rnd(0, 6)
      });
    if (card) {
      card.classList.add('vy-fold');
      card.style.setProperty('--fx', (qx - r.left - r.width / 2).toFixed(0) + 'px');
      card.style.setProperty('--fy', (qy - r.top - r.height / 2).toFixed(0) + 'px');
    }
    d.body.classList.add('vy-sow');
    return play(
      T,
      function (t, dt) {
        tm += dt;
        g.clearRect(0, 0, W, Hh);
        F.night(smooth(seg(t, 0.12, 0.46)), out(seg(t, 0.24, 0.56)), tm, seg(t, 0.4, 0.8) * 0.7);
        /* the form breaks into grain and light, and spirals into one seed */
        D.forEach(function (p) {
          var k = seg(t, 0.05 + p.d, 0.34 + p.d);
          if (k <= 0 || k >= 1) return;
          var e = k * k * (3 - 2 * k),
            dx = p.x - qx,
            dy = p.y - qy,
            ds = Math.sqrt(dx * dx + dy * dy) * (1 - e) * (1 + 0.5 * Math.sin(Math.PI * k)),
            an = Math.atan2(dy, dx) + p.a * e * 1.7,
            x = qx + Math.cos(an) * ds,
            y = qy + Math.sin(an) * ds;
          g.globalAlpha = Math.min(1, k * 7) * 0.95;
          g.fillStyle = p.c;
          g.save();
          g.translate(x, y);
          g.rotate(p.r + k * 9);
          g.beginPath();
          g.ellipse(0, 0, p.s * (1 - e * 0.4), p.s * 0.46, 0, 0, TAU);
          g.fill();
          g.restore();
        });
        g.globalAlpha = 1;
        var b = back(seg(t, 0.2, 0.42)),
          dr = seg(t, 0.68, 0.82),
          y = mix(qy, gy - Z * 0.4, dr * dr * dr) - Math.sin(seg(t, 0.62, 0.7) * Math.PI) * 26;
        if (b > 0 && t < 0.83) {
          if (dr > 0) {
            var q = g.createLinearGradient(0, qy, 0, y);
            q.addColorStop(0, 'rgba(255,200,100,0)');
            q.addColorStop(1, 'rgba(255,226,150,.85)');
            g.fillStyle = q;
            g.beginPath();
            g.moveTo(qx, mix(qy, y, 0.05));
            g.lineTo(qx - Z * 0.7, y);
            g.lineTo(qx + Z * 0.7, y);
            g.fill();
          }
          seedAt(qx, y, Z * b * (1 - dr * 0.25), tm, 1);
        }
        if (o.name) {
          var te = seg(t, 0.66, 0.78),
            sz = Math.min(W * 0.078, Hh * 0.105);
          words(
            (o.hello || 'Welcome') + ', ' + o.name,
            W / 2,
            Hh * 0.69,
            sz,
            function (i) {
              var k2 = back(seg(t, 0.34 + i * 0.009, 0.48 + i * 0.009));
              return {
                a: Math.min(1, k2) * (1 - te),
                s: mix(0.2, 1, k2),
                y: (1 - k2) * -Hh * 0.2 + te * te * 90 * (1 + (i % 3) * 0.5),
                r: (1 - k2) * 1.2 + te * (i % 2 ? 0.7 : -0.7)
              };
            },
            { track: 1.01 }
          );
        }
        if (t > 0.82) {
          if (!boom) {
            boom = true;
            if (w.Cine) w.Cine.punch(16);
          }
          var u = seg(t, 0.82, 1),
            j;
          g.lineCap = 'round';
          for (j = 0; j < 3; j++) {
            var rr = out(seg(u, j * 0.1, 0.8 + j * 0.1)) * W * 0.62;
            g.globalAlpha = (1 - u) * 0.9;
            g.strokeStyle = ['#fff6d8', '#ffc46b', '#b5e27a'][j];
            g.lineWidth = 7 * (1 - u) + 1;
            g.beginPath();
            g.ellipse(qx, gy, rr, rr * 0.24, 0, 0, TAU);
            g.stroke();
          }
          g.globalAlpha = 1;
          var wd = Z * (0.6 + u * u * 26),
            v = g.createLinearGradient(qx - wd, 0, qx + wd, 0);
          v.addColorStop(0, 'rgba(255,220,140,0)');
          v.addColorStop(0.5, 'rgba(255,250,226,.98)');
          v.addColorStop(1, 'rgba(255,220,140,0)');
          g.fillStyle = v;
          g.globalAlpha = Math.min(1, u * 2.6);
          g.fillRect(qx - wd, -10, wd * 2, gy + 14);
          g.globalAlpha = 1;
          glow(
            qx,
            gy,
            Z * 4 + u * W * 0.9,
            [
              [0, '#fffdf0'],
              [0.35, 'rgba(255,232,170,.85)'],
              [1, 'rgba(255,190,90,0)']
            ],
            Math.min(1, u * 3),
            'lighter'
          );
          gold(smooth(seg(t, 0.9, 1)));
        }
      },
      done
    );
  }
  function grow(o, done) {
    var F = new Field(),
      tm = 0,
      S = lines(lite() ? 60 : 150),
      L = [],
      i,
      T = 4000,
      land = false;
    for (i = 0; i < 46; i++)
      L.push({
        a: rnd(0, TAU),
        z: rnd(0.2, 1),
        s: rnd(6, 15),
        r: rnd(0, 6),
        c: ['#8fb056', '#b5d27a', '#ffc46b', '#5f9b43'][i % 4]
      });
    var api = play(
      T,
      function (t, dt) {
        tm += dt;
        var R = F.rad(),
          cx = W / 2,
          cy = F.gy() - R,
          k = seg(t, 0.66, 1),
          Zm = Math.exp(k * k * (3 - k * 1.2) * 1.55 * Math.log(Math.sqrt(W * W + Hh * Hh) / R) * 0.62),
          sh = Math.sin(tm * 60) * 3 * (1 - seg(t, 0, 0.12));
        g.clearRect(0, 0, W, Hh);
        g.fillStyle = '#05091e';
        g.fillRect(0, 0, W, Hh);
        g.save();
        g.translate(cx, cy + sh);
        g.scale(Zm, Zm);
        g.translate(-cx, -cy);
        F.night(1, 1, tm, 0.75 + 0.25 * Math.sin(tm * 2));
        F.roots(seg(t, 0.03, 0.3), tm);
        var gr = seg(t, 0.09, 0.42),
          rg = seg(t, 0.3, 0.52);
        rays(cx, cy, R * 3.4, tm * 0.3, 0.5 * rg, 15, '255,206,120');
        F.crops(seg(t, 0.14, 0.5) * 1.2, tm);
        var fade = 1 - smooth(seg(k, 0.12, 0.5));
        if (fade > 0) F.emblem(gr, 0, tm, fade);
        if (t > 0.34) {
          var sz = Math.min(W * 0.135, Hh * 0.15),
            te = seg(k, 0, 0.5);
          glow(
            cx,
            Hh * 0.87,
            sz * 2.9,
            [
              [0, 'rgba(10,4,6,.85)'],
              [0.5, 'rgba(10,4,6,.5)'],
              [1, 'rgba(10,4,6,0)']
            ],
            seg(t, 0.34, 0.44)
          );
          words(
            'VASUDHA',
            cx,
            Hh * 0.835,
            sz,
            function (i, n) {
              var a = 0.34 + Math.abs(i - 3) * 0.014,
                k2 = back(seg(t, a, a + 0.13));
              return {
                a: Math.min(1, seg(t, a, a + 0.05)),
                s: mix(3.4, 1, k2),
                y: (1 - k2) * -Hh * 0.16,
                x: (i - 3) * (1 - k2) * sz * 0.9,
                r: (1 - k2) * (i - 3) * 0.24
              };
            },
            { track: 1.07 }
          );
          words(
            'వసుధ',
            cx,
            Hh * 0.935,
            sz * 0.44,
            function () {
              return { a: smooth(seg(t, 0.46, 0.56)), s: 1 };
            },
            {
              font: 'Vasudha Telugu',
              w: 700,
              whole: true,
              deep: false,
              fill: [
                [0, '#e4f7b8'],
                [1, '#a9d468']
              ]
            }
          );
          var gl = seg(t, 0.5, 0.64);
          if (gl > 0 && gl < 1)
            glow(
              mix(-W * 0.1, W * 1.1, gl),
              Hh * 0.835,
              sz * 1.5,
              [
                [0, 'rgba(255,255,255,.75)'],
                [1, 'rgba(255,220,150,0)']
              ],
              Math.sin(gl * Math.PI),
              'lighter'
            );
        }
        g.restore();
        /* the camera goes through the ring: inside it is the real page */
        if (k > 0) {
          if (!land) {
            land = true;
            H.classList.add('vy-land');
            w.dispatchEvent(new CustomEvent('bh:landed'));
          }
          g.globalCompositeOperation = 'destination-out';
          g.globalAlpha = smooth(seg(k, 0.04, 0.34));
          g.beginPath();
          g.arc(cx, cy, R * Zm, 0, TAU);
          g.fill();
          g.globalAlpha = 1;
          g.globalCompositeOperation = 'source-over';
          var ed = 1 - seg(k, 0.88, 1);
          streaks(S, cx, cy, (0.4 + k * 2) * dt * 0.6, Math.sin(Math.min(1, k * 1.1) * Math.PI) * 0.9, [
            '#ffffff',
            '#ffd98a',
            '#b5e27a'
          ]);
          L.forEach(function (p) {
            p.z -= dt * (0.25 + k * 1.1);
            if (p.z < 0.05) {
              p.z = 1;
              p.a = rnd(0, TAU);
            }
            var q = (0.17 / p.z) * R * 2.2,
              x = cx + Math.cos(p.a + tm * 0.4) * q,
              y = cy + Math.sin(p.a + tm * 0.4) * q,
              s = (p.s * 0.5) / p.z;
            g.globalAlpha = clamp((1 - p.z) * 3, 0, 1) * ed;
            g.fillStyle = p.c;
            g.save();
            g.translate(x, y);
            g.rotate(p.r + tm * 3);
            g.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(tm * 4 + p.r)));
            g.beginPath();
            g.moveTo(-s, 0);
            g.quadraticCurveTo(0, -s * 0.8, s, 0);
            g.quadraticCurveTo(0, s * 0.8, -s, 0);
            g.fill();
            g.restore();
          });
          g.globalAlpha = 1;
        }
        if (rg > 0) {
          g.save();
          g.translate(cx, cy);
          g.scale(Zm, Zm);
          g.translate(-cx, -cy);
          F.emblem(0, rg, tm, 1 - seg(k, 0.9, 1));
          g.restore();
        }
        var pu = seg(t, 0.5, 0.6);
        if (pu > 0 && pu < 1) {
          g.globalAlpha = 1 - pu;
          g.strokeStyle = '#fff6d8';
          g.lineWidth = 6 * (1 - pu);
          g.beginPath();
          g.arc(cx, cy, R * (1 + out(pu) * 2.2), 0, TAU);
          g.stroke();
          g.globalAlpha = 1;
        }
        if (t > 0.12 && t < 0.66) {
          g.globalAlpha = 0.55 * Math.min(1, (t - 0.12) * 8) * (1 - seg(t, 0.6, 0.66));
          g.fillStyle = '#fff';
          g.font = '500 13px "Vasudha Text",sans-serif';
          g.textAlign = 'center';
          g.fillText('Tap to skip', cx, Hh - 12);
          g.globalAlpha = 1;
        }
        gold(1 - smooth(seg(t, 0, 0.15)));
      },
      done
    );
    api.skipTo = 0.66;
    return api;
  }

  /* ------------------------------------------------ player */
  function play(T, fn, done) {
    var t = 0,
      last = 0,
      ended = false,
      api = {
        skipTo: 0.9,
        skip: function () {
          if (t < api.skipTo) t = api.skipTo;
        },
        stop: function () {
          ended = true;
        }
      };
    function f(now) {
      if (ended) return;
      var dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      t += (dt * 1000) / T;
      if (t >= 1) {
        ended = true;
        fn(1, dt);
        done();
        return;
      }
      fn(t, dt);
      raf = w.requestAnimationFrame(f);
    }
    raf = w.requestAnimationFrame(f);
    return api;
  }
  /* the part of the page on screen rushes past the camera */
  function pageOut(x, y) {
    Array.prototype.forEach.call(
      d.querySelectorAll('main>section,main.cred>*,#top,#scene,#scroller>section'),
      function (e) {
        var r = e.getBoundingClientRect();
        if (r.bottom < 0 || r.top > Hh || !r.width) return;
        e.style.transformOrigin = (x - r.left).toFixed(0) + 'px ' + (y - r.top).toFixed(0) + 'px';
        e.classList.add(e.id === 'scene' ? 'vy-sky' : 'vy-rush');
      }
    );
  }

  /* ------------------------------------------------ leaving */
  var busy = false;
  function go(open, o) {
    o = o || {};
    var nav =
      typeof open === 'function'
        ? open
        : function () {
            w.location.href = open;
          };
    if (busy) return true;
    if (off() || !w.requestAnimationFrame) return false;
    busy = true;
    o.x = o.x || w.innerWidth / 2;
    o.y = o.y || w.innerHeight / 2;
    stage();
    H.classList.add('vy-out');
    var end = function () {
      gold(1);
      try {
        sessionStorage.setItem(
          KEY,
          JSON.stringify({ t: Date.now(), mood: o.mood || 'day', film: o.film || 'dive' })
        );
      } catch (e) {}
      H.classList.add('vy-cover');
      nav();
      setTimeout(function () {
        if (busy) reset();
      }, 9000);
    };
    var p = (o.film === 'seed' ? sow : dive)(o, end),
      guard = setTimeout(function () {
        if (busy && !H.classList.contains('vy-cover')) {
          p.stop();
          end();
        }
      }, 6500);
    setTimeout(function () {
      ['pointerdown', 'keydown'].forEach(function (e) {
        w.addEventListener(
          e,
          function s() {
            w.removeEventListener(e, s, true);
            clearTimeout(guard);
            p.skip();
          },
          true
        );
      });
    }, 350);
    return true;
  }
  function reset() {
    busy = false;
    strike();
    H.classList.remove('vy-out', 'vy-cover', 'vy-in', 'vy-go', 'vy-land', 'vy-came');
    if (d.body) d.body.classList.remove('vy-sow');
    Array.prototype.forEach.call(d.querySelectorAll('.vy-rush,.vy-sky,.vy-fold'), function (e) {
      e.classList.remove('vy-rush', 'vy-sky', 'vy-fold');
      e.style.transformOrigin = '';
    });
  }
  w.addEventListener('pageshow', function (e) {
    if (e.persisted) reset();
  });

  /* ------------------------------------------------ arriving */
  var inn = null;
  try {
    inn = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    sessionStorage.removeItem(KEY);
  } catch (e) {}
  if (inn && (Date.now() - inn.t > 15000 || off())) inn = null;
  var arrived = false;
  function arrive() {
    if (arrived || !inn) return;
    arrived = true;
    if (off()) return reset();
    var app = d.getElementById('cards') && d.getElementById('hero'),
      kis = d.querySelector('.kp-main'),
      story = d.getElementById('s0');
    stage();
    gold(1);
    function fin() {
      strike();
      H.classList.add('vy-came');
      H.classList.remove('vy-in', 'vy-go');
      w.dispatchEvent(new CustomEvent('bh:arrived'));
    }
    function roll() {
      stage();
      gold(1);
      H.classList.add('vy-go');
      if (kis)
        return play(
          650,
          function (t) {
            g.clearRect(0, 0, W, Hh);
            gold(1 - smooth(t));
          },
          fin
        );
      var p = app ? grow({}, fin) : morning({ mood: story ? 'dusk' : 'day' }, fin);
      if (!app) return;
      setTimeout(function () {
        ['pointerdown', 'keydown', 'wheel', 'touchmove'].forEach(function (e) {
          w.addEventListener(
            e,
            function s() {
              w.removeEventListener(e, s, { capture: true });
              p.skip();
            },
            { capture: true, passive: true }
          );
        });
      }, 300);
    }
    puffs();
    var fonts =
        d.fonts && d.fonts.load
          ? Promise.all([
              d.fonts.load('800 60px "Vasudha Display"', 'VASUDHA'),
              d.fonts.load('700 40px "Vasudha Telugu"', 'వసుధ')
            ])
          : Promise.resolve(),
      go2 = false;
    function ready() {
      if (go2) return;
      go2 = true;
      w.requestAnimationFrame(function () {
        w.requestAnimationFrame(roll);
      });
    }
    fonts.then(function () {
      if (d.readyState === 'complete') ready();
      else w.addEventListener('load', ready);
    }, ready);
    setTimeout(ready, 2600);
  }
  if (inn) {
    H.classList.add('vy-in');
    if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', arrive);
    else arrive();
  }

  /* every ordinary link between the pages gets a short flight */
  d.addEventListener('click', function (e) {
    if (
      e.defaultPrevented ||
      e.button ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      !e.target.closest
    )
      return;
    var a = e.target.closest('a[href]');
    if (!a || a.target || a.hasAttribute('download') || a.hasAttribute('data-back')) return;
    var m = a.getAttribute('href').match(/^\/?(landing|login|signup|bhoomi)\.html(?:[?#].*)?$/);
    if (!m) return;
    if (go(a.href, opts(m[1], e.clientX, e.clientY))) {
      e.preventDefault();
      w.dispatchEvent(
        new CustomEvent('bh:portal', {
          detail: { x: e.clientX || w.innerWidth / 2, y: e.clientY || w.innerHeight / 2 }
        })
      );
    }
  });
  function opts(to, x, y) {
    var day = w.Daytime ? w.Daytime.now() : { hello: 'Good morning', helloTe: 'శుభోదయం' };
    return to === 'landing'
      ? { x: x, y: y, mood: 'dusk' }
      : { x: x, y: y, mood: 'day', title: day.hello, sub: day.helloTe };
  }
  /* bake the clouds while nothing else is happening, so the first click is instant */
  if (!inn)
    w.addEventListener('load', function () {
      (function some() {
        (w.requestIdleCallback || setTimeout)(
          function () {
            if (off() || PUFF) return;
            if (!baking) baking = cloudBaker();
            var until = w.performance.now() + 5;
            while (!PUFF && w.performance.now() < until) baking();
            if (!PUFF) some();
          },
          { timeout: 4000 }
        );
      })();
    });
  w.Voyage = { go: go, opts: opts, arriving: !!inn, reset: reset };
})(window, document);
