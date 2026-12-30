/* VASUDHA motion layer
   The cursor is the sun and the wind over a field of letters.
   Every heading is a little film, chosen word by word:
     On every main line, 3D flowers bloom on the strokes of the letters themselves:
     a vine runs along each letter, buds open on it, some flowers are thrown in from the
     cursor and land, butterflies visit, and the petals fly off when the cursor leaves.
     field  (most words)          letters stand up in 3D under a mixed bouquet
     storm  sky, rain, weather    clouds gather, it rains, lightning strikes, a rainbow follows
     gold   VASUDHA, Andhra ...   letters turn like coins of molten gold, sparks circle them
     fire   Kisan, Bot, ask       letters burn like the robot's rocket
     night  village, every ...    fireflies gather and light the letters
     pulse  charts, search ...    letters beat like a graph
     dark   blind                 the word goes dark and the cursor is a torch
   Click a heading and it bursts apart, then grows back together.
   Also here: warm lead paragraphs, magnetic buttons, sparks, tilting cards, pollen.
   Runs only while something moves. Off for reduced motion and Motion Off. */
(function (w, d) {
  'use strict';
  if (w.VFX) return;
  var TAU = Math.PI * 2,
    mq = w.Speed.calm;
  var fine = !!(w.matchMedia && w.matchMedia('(hover:hover) and (pointer:fine)').matches);
  var light = !!d.querySelector('.card-auth'); /* the sign-in pages are bright */
  function still() {
    // the flowers and storms over the headings belong to Full
    return !!(mq.matches || d.body.classList.contains('rm') || w.Speed.level !== 'full');
  }
  function lite() {
    return d.body.classList.contains('perf') || (navigator.hardwareConcurrency || 8) <= 2;
  }
  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }
  function mix(a, b, k) {
    return a + (b - a) * k;
  }
  function mix3(a, b, k) {
    return [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
  }
  function css(c, a) {
    return (
      (a == null ? 'rgb(' : 'rgba(') +
      (c[0] | 0) +
      ',' +
      (c[1] | 0) +
      ',' +
      (c[2] | 0) +
      (a == null ? ')' : ',' + a.toFixed(2) + ')')
    );
  }
  function rnd(a, b) {
    return a + Math.random() * (b - a);
  }
  function pick(a) {
    return a[(Math.random() * a.length) | 0];
  }

  /* ---------------------------------------------------- overlay canvas */
  var cv = d.createElement('canvas'),
    ctx = cv.getContext('2d'),
    DPR = 1,
    vw = 0,
    vh = 0,
    dirty = null,
    GLASS = null;
  cv.className = 'fx-canvas';
  cv.setAttribute('aria-hidden', 'true');
  var lens = w.Pace.lens(cv);
  lens.hide();
  function size() {
    vw = w.innerWidth;
    vh = w.innerHeight;
    DPR = Math.min(w.devicePixelRatio || 1, w.Pace.level > 1 ? 1 : 1.5);
    dirty = null;
    live.forEach(function (h) {
      h.stale = true;
    });
  }
  function puff(r, g, b, mid) {
    var c = d.createElement('canvas');
    c.width = c.height = 64;
    var x = c.getContext('2d'),
      q = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    q.addColorStop(0, 'rgba(' + r + ',' + g + ',' + b + ',1)');
    q.addColorStop(mid || 0.35, 'rgba(' + r + ',' + g + ',' + b + ',.55)');
    q.addColorStop(1, 'rgba(' + r + ',' + g + ',' + b + ',0)');
    x.fillStyle = q;
    x.fillRect(0, 0, 64, 64);
    return c;
  }
  var SPR = null;
  function sprites() {
    if (SPR) return;
    SPR = {
      cloud: puff(196, 206, 232, 0.4),
      dark: puff(70, 82, 120, 0.4),
      glow: puff(255, 196, 92, 0.2),
      fly: puff(222, 255, 120, 0.16),
      bolt: puff(196, 232, 255, 0.2),
      f0: puff(255, 250, 220),
      f1: puff(255, 206, 90),
      f2: puff(255, 128, 36),
      f3: puff(200, 48, 20)
    };
  }
  function spr(s, x, y, r, a) {
    ctx.globalAlpha = a;
    ctx.drawImage(s, x - r, y - r, r * 2, r * 2);
  }

  var P = [],
    FL = [],
    VN = [],
    rings = [],
    flies = [],
    moths = [],
    bolts = [],
    bows = [];
  function add(k, x, y, vx, vy, life, s, c) {
    if (P.length < 640)
      P.push({
        k: k,
        x: x,
        y: y,
        vx: vx,
        vy: vy,
        a: 0,
        l: life,
        s: s,
        c: c,
        r: Math.random() * TAU,
        q: rnd(-5, 5)
      });
  }
  var GOLD = ['#ffd98a', '#ffc46b', '#ff9d5c', '#fff0c8'],
    LEAF = ['#b5d27a', '#8fb056', '#6f9a45'],
    DEEP = ['#5a9a3c', '#2c6e31', '#e0954a', '#c4862c'];
  function burst(x, y, n, col) {
    if (still()) return;
    for (var i = 0; i < n; i++) {
      var a = rnd(0, TAU),
        v = rnd(70, 330);
      add(
        i % 3 ? 's' : 'l',
        x,
        y,
        Math.cos(a) * v,
        Math.sin(a) * v - 70,
        rnd(0.4, 1),
        i % 3 ? rnd(1, 2.4) : rnd(3, 6),
        pick(col || (light ? DEEP : GOLD.concat(LEAF)))
      );
    }
    rings.push({ x: x, y: y, a: 0, l: 0.55, c: light ? '#5a9a3c' : '#ffc46b' });
    kick();
  }

  /* ---------------------------------------------------- which text, which film */
  var HEAD =
      'h1,h2,.hd,.stage-copy h3,.sec-head h3,footer h3,.fx-h,.cr-word .cr-wm,.kl-t,.big-n,[data-field]',
    MINI =
      '.card h3,.crop h4,.kl-opt b,.chart h3,.step h4,.kpi .v,.stat b,.stats b,.hero-facts b,.fx-t b,.f-grid h3',
    LEAD = '.lead,.lede,p.te,.hero-te,.card p,.kl-s,.cr-tag,.cr-te';
  var FILMS = [
    [
      'storm',
      /^(sky|skies|rain|rains|rainfall|weather|water|wind|cloud|clouds|season|seasons|cycle|monsoon|climate|storm|ఆకాశం|నీరు|వాతావరణం|వాన)$/i
    ],
    ['fire', /^(kisan|bot|ask|open|ready|కిసాన్|బాట్)$/i],
    ['gold', /^(vasudha|andhra|pradesh|bhoomi|welcome|account|best|వసుధ|ఆంధ్రప్రదేశ్)$/i],
    ['night', /^(village|villages|every|farmers?|everything|all|built|complete|ఊరు|గ్రామం)$/i],
    [
      'pulse',
      /^(charts?|search|alerts?|readings?|detail|layer|work|works|score|results?|scan|numbers?|report)$/i
    ],
    ['dark', /^(blind)$/i]
  ];
  var TEL = /[\u0C00-\u0C7F]/;
  function film(word) {
    var t = word.replace(/[^\wఀ-౿]/g, '');
    for (var i = 0; i < FILMS.length; i++) if (FILMS[i][1].test(t)) return FILMS[i][0];
    return 'field';
  }
  var TONE = {
    /* [warm, peak] on dark pages, then on bright pages */
    field: [
      [255, 190, 92],
      [255, 246, 210],
      [47, 125, 50],
      [214, 120, 30]
    ],
    storm: [
      [130, 206, 255],
      [236, 251, 255],
      [24, 110, 178],
      [70, 168, 232]
    ],
    gold: [
      [255, 184, 62],
      [255, 240, 176],
      [178, 116, 18],
      [236, 166, 40]
    ],
    fire: [
      [255, 122, 40],
      [255, 238, 170],
      [206, 72, 20],
      [255, 150, 40]
    ],
    night: [
      [206, 236, 104],
      [246, 255, 200],
      [84, 128, 28],
      [196, 160, 24]
    ],
    pulse: [
      [127, 233, 255],
      [236, 254, 255],
      [16, 122, 142],
      [40, 176, 190]
    ],
    dark: [
      [255, 214, 130],
      [255, 250, 226],
      [120, 84, 20],
      [200, 140, 40]
    ]
  };
  var live = [],
    cur = null,
    px = -999,
    py = -999,
    pvx = 0,
    pvy = 0,
    lpx = 0,
    lpy = 0,
    sun = 0,
    sunR = 90,
    tm = 0,
    stormy = 0,
    flash = 0;

  /* letters still sliding into place cannot be measured yet */
  function sliding(el) {
    if (!el.getAnimations) return false;
    return el.getAnimations({ subtree: true }).some(function (a) {
      return (
        a.transitionProperty === 'transform' &&
        a.playState === 'running' &&
        !(a.effect && a.effect.target && a.effect.target.classList.contains('fxc'))
      );
    });
  }
  /* wrap raw text in letter spans (words for Telugu, whose letters must stay joined) */
  function split(node, wordsOnly) {
    Array.prototype.slice.call(node.childNodes).forEach(function (k) {
      if (k.nodeType === 3) {
        if (!k.nodeValue.trim()) return;
        var f = d.createDocumentFragment();
        k.nodeValue.split(/(\s+)/).forEach(function (t) {
          if (!t) return;
          if (!t.trim()) {
            f.appendChild(d.createTextNode(t));
            return;
          }
          var word = d.createElement('span');
          word.className = 'fxw';
          if (wordsOnly || TEL.test(t)) {
            word.className = 'fxw fxc';
            word.textContent = t;
          } else
            for (var i = 0; i < t.length; i++) {
              var c = d.createElement('span');
              c.className = 'fxc';
              c.textContent = t.charAt(i);
              word.appendChild(c);
            }
          f.appendChild(word);
        });
        node.replaceChild(f, k);
      } else if (
        k.nodeType === 1 &&
        !/^(BR|SVG|INPUT|SELECT|BUTTON|A|SMALL)$/i.test(k.tagName) &&
        !k.classList.contains('fxw') &&
        !k.classList.contains('fxc') &&
        !k.classList.contains('ch')
      )
        split(k, wordsOnly);
    });
  }
  function rgb(s) {
    var m = String(s).match(/[\d.]+/g);
    return m ? [+m[0], +m[1], +m[2], m[3] == null ? 1 : +m[3]] : [255, 255, 255, 1];
  }
  function lum(c) {
    return 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  }
  function kind(el) {
    return el.matches(HEAD) ? 2 : el.matches(MINI) ? 1 : 0;
  }
  function near(t) {
    return t && t.closest ? t.closest(HEAD) || t.closest(MINI) || t.closest(LEAD) : null;
  }

  function wakeHead(el) {
    for (var i = 0; i < live.length; i++)
      if (live[i].el === el) {
        if (el.textContent !== live[i].txt) live[i].stale = true;
        live[i].dead = false;
        return live[i];
      }
    var h = {
      el: el,
      big: kind(el),
      L: [],
      stale: true,
      txt: '',
      E: 0,
      held: 0,
      moth: 0,
      bolt: 1.2,
      rain: 0
    };
    live.push(h);
    return h;
  }
  function measure(h) {
    var el = h.el,
      i;
    split(el, !h.big);
    el.classList.add('fx-live');
    var line = el.querySelectorAll('.h-line,.rv-mask,.cr-wm');
    for (i = 0; i < line.length; i++) line[i].classList.add('fx-open');
    if (el.matches('.cr-wm')) el.classList.add('fx-open');
    var list = el.querySelectorAll('.ch,.fxc,.cr-wm i');
    if (el.matches('.cr-wm')) list = el.querySelectorAll('i');
    var base = rgb(getComputedStyle(el).color),
      R = el.getBoundingClientRect(),
      old = h.L;
    h.L = [];
    h.rows = [];
    for (i = 0; i < list.length; i++) {
      var e = list[i],
        o = old[i] && old[i].e === e ? old[i] : null;
      if (!e.offsetWidth) continue;
      if (o) e.style.transform = 'none';
      var r = e.getBoundingClientRect(),
        cs = getComputedStyle(e),
        c = o ? o.c : rgb(cs.color),
        word = e.closest('.fxw,.sp') || e,
        clear = c[3] < 0.1;
      if (el.matches('.cr-wm') || (word === e && !e.classList.contains('fxw'))) word = el;
      if (clear) c = lum(base) > 130 ? [255, 196, 107, 1] : [90, 154, 60, 1];
      var L = {
        e: e,
        i: i,
        fl: o ? o.fl : 0,
        T: null,
        x: r.left - R.left + r.width / 2,
        y: r.top - R.top + r.height / 2,
        h: r.height,
        w: r.width,
        f: o ? o.f : 0,
        v: o ? o.v : 0,
        ln: 0,
        c: c,
        dark: clear ? lum(base) < 130 : lum(c) < 118,
        mode: film((word.textContent || '').trim()),
        ch: e.textContent,
        font: (cs.fontStyle === 'italic' ? 'italic ' : '') + cs.fontWeight + ' %s ' + cs.fontFamily,
        fs: parseFloat(cs.fontSize) || 16,
        flip: 0,
        fv: 0,
        bx: 0,
        by: 0,
        br: 0,
        vx: 0,
        vy: 0,
        vr: 0
      };
      h.L.push(L);
      var row = null;
      h.rows.forEach(function (q) {
        if (Math.abs(q.y - L.y) < L.fs * 0.4) row = q;
      });
      if (!row) {
        row = { y: L.y, x0: 1e9, x1: -1e9, fs: L.fs };
        h.rows.push(row);
      }
      row.x0 = Math.min(row.x0, L.x - L.w / 2);
      row.x1 = Math.max(row.x1, L.x + L.w / 2);
    }
    h.fs = h.L.length ? h.L[0].fs : 20;
    h.w = R.width;
    h.hh = R.height;
    h.txt = el.textContent;
    h.stale = false;
    h.re = sliding(el) ? tm + 0.3 : 0;
    h.dark = h.L.length ? h.L[0].dark : false;
    FL.forEach(function (q) {
      if (q.h === h) {
        var m = h.L.filter(function (L) {
          return L.e === q.L.e;
        })[0];
        if (m) q.L = m;
        else q.off = 1;
      }
    });
    VN.forEach(function (q) {
      if (q.h === h) {
        var m = h.L.filter(function (L) {
          return L.e === q.L.e;
        })[0];
        if (m) q.L = m;
        else q.off = 1;
      }
    });
  }
  /* a gust of wind that crosses a heading once, for entrances and touch screens */
  function gust(el, ms) {
    if (still() || !el) return;
    var h = wakeHead(el);
    h.gust = { a: 0, l: (ms || 1200) / 1000 };
    kick();
  }

  /* ---------------------------------------------------- flowers on the letters */
  var BQ = {
      gold: ['marigold', 'sunflower', 'chamanthi', 'marigold'],
      storm: ['kaluva', 'jasmine', 'billa', 'kaluva'],
      fire: ['hibiscus', 'kanakam', 'marigold', 'rose'],
      night: ['jasmine', 'plumeria', 'cotton', 'billa'],
      pulse: ['billa', 'kaluva', 'chamanthi', 'plumeria'],
      dark: ['jasmine', 'rose', 'plumeria', 'jasmine']
    },
    MIXED = [
      ['hibiscus', 'jasmine', 'marigold', 'kaluva', 'rose'],
      ['lotus', 'sunflower', 'billa', 'plumeria', 'kanakam'],
      ['chamanthi', 'cotton', 'rose', 'marigold', 'kaluva'],
      ['plumeria', 'hibiscus', 'kaluva', 'sunflower', 'lotus'],
      ['rose', 'jasmine', 'kanakam', 'billa', 'chamanthi'],
      ['sunflower', 'lotus', 'hibiscus', 'cotton', 'billa']
    ],
    bqN = 0;
  function bloom(h, L) {
    var F = w.BHFlowers;
    if (!F || L.fl || !L.ch.trim() || FL.length > (lite() ? 90 : 420)) return;
    L.fl = 1;
    if (h.bq == null) h.bq = bqN++;
    var fs = L.fs,
      gap = Math.max(fs < 44 ? 0.4 : 0.255, 11 / fs),
      pts = F.spots(L.ch, L.font, fs, L.w, gap),
      kinds = BQ[L.mode] || MIXED[h.bq % MIXED.length],
      base = L.mode === 'field' ? L.i : L.i + h.bq,
      big = 0,
      i;
    if (!pts.length) return;
    for (i = 1; i < pts.length; i++) if (pts[i].t > pts[big].t) big = i;
    var R = h.el.getBoundingClientRect();
    /* a vine joins the flowers of the letter, nearest neighbour first */
    var left = pts.slice(),
      at = left.splice(0, 1)[0],
      path = [at];
    while (left.length) {
      var bi = 0,
        bd = 9;
      left.forEach(function (q, n) {
        var ds = Math.pow(q.x - at.x, 2) + Math.pow(q.y - at.y, 2);
        if (ds < bd) {
          bd = ds;
          bi = n;
        }
      });
      at = left.splice(bi, 1)[0];
      path.push(at);
    }
    if (fs > 24) VN.push({ h: h, L: L, p: path, a: 0, o: 1 });
    path.forEach(function (q, n) {
      var isBig = q === pts[big],
        rad = clamp(q.t * (isBig ? 1.5 : rnd(0.86, 1.12)), isBig ? 0.12 : 0.066, isBig ? 0.17 : 0.112) * fs;
      rad = Math.max(rad, fs < 40 ? 5 : 6.5);
      FL.push({
        h: h,
        L: L,
        x: q.x * fs,
        y: q.y * fs,
        r: rad,
        k: kinds[(base + (isBig ? 0 : 1 + ((n + L.i) % 3))) % kinds.length],
        g: 0,
        v: 0,
        t: -n * 0.055 - (isBig ? 0.1 : 0),
        a: rnd(0, TAU),
        z:
          isBig && fs > 30
            ? cur === h.el
              ? { x: px, y: py, s: rnd(-1, 1), k: 0 }
              : { x: R.left + L.x + rnd(-190, 190), y: R.top - rnd(120, 260), s: rnd(-1, 1), k: 0 }
            : null,
        q: rnd(0, 9),
        big: isBig
      });
    });
  }
  function shed(h, x) {
    FL.forEach(function (q) {
      if (q.h === h && !q.off)
        q.off = 0.001 + Math.min(0.7, Math.abs(q.L.x - x) / 900) + Math.random() * 0.16;
    });
    VN.forEach(function (q) {
      if (q.h === h) q.o = 0;
    });
    h.L.forEach(function (L) {
      L.fl = 0;
    });
  }
  /* a point on a letter, wherever the letter is flying right now */
  function onLetter(L, R, x, y) {
    var T = L.T,
      cx = R.left + L.x,
      cy = R.top + L.y;
    if (!T) return { x: cx + x, y: cy + y, s: 1, r: 0 };
    var oy = L.h * 0.36,
      a = x * T.sx * T.cy,
      b = (y - oy) * T.sy,
      c = Math.cos(T.r),
      q = Math.sin(T.r);
    return { x: cx + T.x + a * c - b * q, y: cy + T.y + oy + a * q + b * c, s: (T.sx + T.sy) / 2, r: T.r };
  }

  function shatter(h, x, y) {
    h.boom = { a: 0 };
    var R = h.el.getBoundingClientRect();
    h.L.forEach(function (L) {
      var dx = R.left + L.x - x,
        dy = R.top + L.y - y,
        m = Math.sqrt(dx * dx + dy * dy) || 1,
        p = clamp(1.5 - m / 520, 0.16, 1.3) * (300 + L.fs * 5.5);
      L.vx = (dx / m) * p + rnd(-90, 90);
      L.vy = (dy / m) * p * 0.8 - rnd(120, 330);
      L.vr = rnd(-620, 620);
      L.fv += rnd(3, 9);
      L.v += 7;
    });
  }

  /* where a heading is on the screen: read once per frame, before any letter moves */
  var turn = 0,
    PLACES = new WeakMap();
  function where(el) {
    var known = PLACES.get(el);
    if (!known || known.turn !== turn) {
      known = { turn: turn, box: el.getBoundingClientRect() };
      PLACES.set(el, known);
    }
    return known.box;
  }

  function field(h, dt) {
    if (h.re && tm > h.re) h.stale = true;
    if (h.stale) measure(h);
    var R = where(h.el),
      i,
      L,
      any = 0,
      gx = -1e4,
      gy = 0;
    if (!h.el.isConnected || R.bottom < -90 || R.top > vh + 90) {
      rest(h);
      return false;
    }
    if (h.gust) {
      h.gust.a += dt;
      var k = h.gust.a / h.gust.l;
      if (k >= 1) h.gust = null;
      else {
        gx = R.left - 80 + (h.w + 160) * k;
        gy = R.top + h.hh * (0.5 + 0.3 * Math.sin(k * 6));
      }
    }
    var over = cur === h.el,
      close = 0,
      big = h.big,
      s = big === 2 ? Math.max(46, h.fs * 1.08) : big ? 60 : 64,
      s2 = 2 * s * s;
    h.storm = 0;
    h.fire = 0;
    if (h.boom && (h.boom.a += dt) > 2.6) h.boom = null;
    var f_on = over || !!h.gust;
    for (i = 0; i < h.L.length; i++) {
      L = h.L[i];
      var lx = R.left + L.x,
        ly = R.top + L.y,
        t = 0,
        dx = 0,
        dy = 0,
        wind = 0;
      if (over) {
        dx = lx - px;
        dy = (ly - py) * 0.8;
        t = Math.exp(-(dx * dx + dy * dy) / s2);
        wind = clamp(pvx * 0.018, -16, 16);
        if (t > close) close = t;
      }
      if (gx > -9999) {
        var ex = lx - gx,
          ey = (ly - gy) * 0.35,
          g = Math.exp(-(ex * ex + ey * ey) / (s2 * 1.6)) * 0.9;
        if (g > t) {
          t = g;
          dx = ex;
          wind = 9;
        }
      }
      L.v += ((t - L.f) * 230 - L.v * 15) * dt;
      L.f += L.v * dt;
      /* pieces fly out, fall, and are called home */
      if (h.boom) {
        var home = h.boom.a < 0.42 ? 0 : clamp((h.boom.a - 0.42) * 1.6, 0, 1),
          st = home * 130;
        L.vy += (h.boom.a < 0.42 ? 760 : 0) * dt - (L.by * st + L.vy * home * 15) * dt;
        L.vx -= (L.bx * st + L.vx * home * 15) * dt;
        L.vr -= (L.br * st + L.vr * home * 15) * dt;
        L.bx += L.vx * dt;
        L.by += L.vy * dt;
        L.br += L.vr * dt;
      } else if (L.bx || L.by || L.br) {
        L.bx = L.by = L.br = 0;
      }
      if (L.flip || L.fv) {
        L.fv += (-L.flip * 0 - L.fv * 1.1) * dt;
        L.flip += L.fv * dt * 60 * 2.4;
        if (L.flip >= 360) {
          L.flip = 0;
          L.fv = 0;
        }
        if (Math.abs(L.fv) < 0.6 && L.flip) L.fv = 0.9;
      }
      var moving = h.boom || L.flip,
        dk = L.mode === 'dark' && big === 2 && h.E > 0.02;
      if (big === 2 && f_on && !L.fl && L.f > 0.4) bloom(h, L);
      if (!moving && !dk && Math.abs(L.f) < 0.004 && Math.abs(L.v) < 0.02 && t < 0.004) {
        if (L.live) clean(L);
        continue;
      }
      any = 1;
      L.live = true;
      var f = clamp(L.f, -0.35, 1.5),
        lean = clamp(dx / s, -1, 1) * 13 * f + wind * f;
      L.ln += (lean - L.ln) * Math.min(1, dt * 12);
      if (!big) {
        var z = clamp(f, 0, 1),
          W = L.dark ? [178, 88, 24] : [255, 208, 128];
        L.e.style.transform =
          'translate3d(0,' + (-f * 5).toFixed(1) + 'px,0) scale(' + (1 + f * 0.07).toFixed(3) + ')';
        L.e.style.color = css(mix3(L.c, W, z));
        L.e.style.textShadow =
          z > 0.15 ? '0 ' + (z * 4).toFixed(0) + 'px ' + (z * 14).toFixed(0) + 'px ' + css(W, z * 0.5) : '';
        if (f > 0.75 && !L.was) {
          L.was = 1;
          if (Math.random() < 0.3)
            add(
              'l',
              lx,
              ly - 8,
              rnd(-20, 20),
              rnd(-50, -20),
              rnd(0.7, 1.2),
              rnd(1.6, 2.6),
              pick(L.dark ? DEEP : GOLD.concat(LEAF))
            );
        }
        if (f < 0.2) L.was = 0;
        continue;
      }
      var c = clamp(f, 0, 1),
        M = L.mode,
        T = TONE[M],
        hot = L.dark ? T[2] : T[0],
        top = L.dark ? T[3] : T[1],
        up = f * 0.17,
        sx = 1 + f * 0.07,
        sy = 1 + f * 0.3,
        rot = L.ln,
        ry = clamp(dx / s, -1, 1) * -26 * c,
        rx = clamp(dy / s, -1, 1) * 20 * c,
        col,
        op = 1;
      if (M === 'storm') {
        up += Math.sin(tm * 7 + L.i * 0.8) * 0.06 * c;
        rot += Math.sin(tm * 6 + L.i) * 4 * c;
        sy = 1 + f * 0.16;
        h.storm = Math.max(h.storm, c);
      } else if (M === 'gold') {
        sy = 1 + f * 0.16;
        up = f * 0.12;
        if (c > 0.55 && !L.was) L.fv = 7.6;
      } else if (M === 'fire') {
        up += Math.random() * 0.035 * c;
        rot += rnd(-1.6, 1.6) * c;
        sy = 1 + f * 0.24 + Math.random() * 0.05 * c;
        h.fire = Math.max(h.fire, c);
      } else if (M === 'pulse') {
        sy = 1 + c * (0.12 + 0.5 * Math.abs(Math.sin(tm * 7.5 + L.i * 1.25)));
        up = 0.02 * c;
        rot *= 0.3;
      } else if (M === 'night') {
        up += Math.sin(tm * 3 + L.i) * 0.03 * c;
      } else if (M === 'dark') {
        op = 1 - h.E * 0.86 * (1 - c);
        sy = 1 + f * 0.1;
        up = f * 0.05;
      }
      col = c < 0.62 ? mix3(L.c, hot, c / 0.62) : mix3(hot, top, (c - 0.62) / 0.38);
      if (M === 'storm' && flash > 0.05) col = mix3(col, [255, 255, 255], clamp(flash * c * 1.4, 0, 1));
      L.e.style.transform =
        'translate3d(' +
        L.bx.toFixed(1) +
        'px,' +
        (-up * L.fs + L.by).toFixed(1) +
        'px,0) perspective(620px) rotate(' +
        (rot + L.br).toFixed(1) +
        'deg) rotateX(' +
        rx.toFixed(1) +
        'deg) rotateY(' +
        (ry + L.flip).toFixed(1) +
        'deg) scale(' +
        sx.toFixed(3) +
        ',' +
        sy.toFixed(3) +
        ')';
      L.T = {
        x: L.bx,
        y: -up * L.fs + L.by,
        r: (rot + L.br) * 0.01745,
        sx: sx,
        sy: sy,
        cy: Math.cos((ry + L.flip) * 0.01745)
      };
      L.e.style.color = css(col);
      L.e.style.opacity = op < 0.995 ? op.toFixed(2) : '';
      /* solid 3D letters: the sides face away from the light, and the light is the cursor */
      var dep = (big === 2 ? clamp(L.fs * 0.012, 0.35, 1.5) : 0.4) * c,
        sdx = clamp(dx / s, -1, 1),
        sdy = clamp(0.5 + (dy / s) * 0.5, 0.15, 1),
        side = mix3(hot, [18, 10, 24], L.dark ? 0.35 : 0.62),
        sh = [],
        n = big === 2 ? 6 : 3;
      if (c > 0.05) {
        for (var q = 1; q <= n; q++)
          sh.push(
            (sdx * dep * q).toFixed(1) +
              'px ' +
              (sdy * dep * q).toFixed(1) +
              'px 0 ' +
              css(mix3(side, [0, 0, 0], (q / n) * 0.35), Math.min(1, c * 1.6))
          );
        sh.push(
          '0 0 ' + (c * (M === 'fire' ? 44 : 32)).toFixed(0) + 'px ' + css(hot, c * (L.dark ? 0.35 : 0.8))
        );
        if (!L.dark)
          sh.push(
            (sdx * L.fs * 0.3).toFixed(0) +
              'px ' +
              (sdy * L.fs * 0.34).toFixed(0) +
              'px ' +
              (L.fs * 0.14).toFixed(0) +
              'px rgba(0,0,10,' +
              (c * 0.5).toFixed(2) +
              ')'
          );
        L.e.style.textShadow = sh.join(',');
      } else L.e.style.textShadow = '';
      /* what each letter gives off */
      if (M === 'fire' && c > 0.3 && Math.random() < dt * 34 * c)
        add(
          'f',
          lx + rnd(-L.w, L.w) * 0.42,
          ly - L.fs * rnd(0.05, 0.34),
          pvx * 0.03 + rnd(-14, 14),
          -rnd(60, 150) * (0.6 + L.fs / 110),
          rnd(0.35, 0.7),
          L.fs * rnd(0.1, 0.22),
          ''
        );
      if (f > 0.5 && !L.was && L.w > 4) {
        L.was = true;
        if (M === 'field' || M === 'night') {
          if (Math.random() < 0.5)
            add(
              'l',
              lx,
              ly - L.h * 0.3,
              pvx * 0.12 + rnd(-40, 40),
              rnd(-90, -30),
              rnd(0.9, 1.7),
              rnd(2.4, 4.6),
              pick(L.dark ? DEEP : GOLD.concat(LEAF))
            );
        } else if (M === 'gold' || M === 'pulse')
          for (var n2 = 0; n2 < 3; n2++)
            add(
              's',
              lx,
              ly - L.h * 0.2,
              rnd(-130, 130),
              rnd(-230, -60),
              rnd(0.4, 0.9),
              rnd(1, 2),
              M === 'gold' ? pick(GOLD) : '#8ff3ff'
            );
      }
      if (f < 0.16) L.was = false;
    }
    h.near = close;
    h.E += ((over ? clamp(close * 2, 0, 1) : 0) - h.E) * Math.min(1, dt * 4.5);
    if (h.E < 0.01 && !over) h.E = 0;
    h.held = over && close > 0.1 ? h.held + dt : 0;
    /* the bouquet stays while you are on the line, then the wind takes the petals */
    var alive = false;
    for (i = 0; i < FL.length; i++)
      if (FL[i].h === h) {
        alive = true;
        if (FL[i].off) continue;
      }
    if (f_on) h.hold = over ? 0.45 : 1.5;
    else if (alive && h.hold > 0 && (h.hold -= dt) <= 0)
      shed(h, over ? px - R.left : px > -900 && Math.abs(py - R.top) < 400 ? px - R.left : 0);
    /* visitors come to a heading that is enjoyed for a while */
    if (big === 2 && h.held > 0.7 && !lite()) {
      if ((h.moth -= dt) <= 0 && moths.length < 4) {
        h.moth = rnd(0.5, 1.1);
        var sd = Math.random() < 0.5 ? -1 : 1;
        moths.push({
          h: h,
          x: px + sd * rnd(220, 420),
          y: py - rnd(60, 220),
          vx: 0,
          vy: 0,
          t: rnd(0, 9),
          c: pick([
            ['#ff9d5c', '#5a2410'],
            ['#ffd34d', '#6a4a08'],
            ['#7fc8ff', '#123a66'],
            ['#f7f1ff', '#6b5a9a']
          ]),
          sit: 0,
          z: rnd(0.8, 1.2),
          a: 0,
          tg: null
        });
      }
    }
    if (big === 2 && h.storm > 0.35) {
      h.rain += dt;
      stormy = Math.min(1, stormy + dt * 2.4);
      storm(h, R, dt);
    } else if (h.rain > 1.1 && !over) {
      rainbow(h, R);
      h.rain = 0;
    } else if (!over) h.rain = 0;
    if (!any && !over && !h.gust && !h.boom && !alive && h.E < 0.02) {
      rest(h);
      return false;
    }
    return true;
  }
  function clean(L) {
    L.live = false;
    L.was = false;
    L.f = L.v = L.ln = L.flip = L.fv = L.bx = L.by = L.br = 0;
    var s = L.e.style;
    s.transform = s.color = s.textShadow = s.opacity = '';
    L.T = null;
  }
  function rest(h) {
    for (var i = 0; i < h.L.length; i++) clean(h.L[i]);
    h.el.classList.remove('fx-live');
    h.dead = true;
    h.E = 0;
    FL = FL.filter(function (q) {
      return q.h !== h;
    });
    VN = VN.filter(function (q) {
      return q.h !== h;
    });
    h.L.forEach(function (L) {
      L.fl = 0;
    });
  }

  /* rain from a cloud over the word, and lightning into its letters */
  function stormBox(h) {
    var a = 1e9,
      b = -1e9,
      y = 1e9,
      fs = 40;
    h.L.forEach(function (L) {
      if (L.mode === 'storm') {
        a = Math.min(a, L.x - L.w / 2);
        b = Math.max(b, L.x + L.w / 2);
        y = Math.min(y, L.y);
        fs = L.fs;
      }
    });
    return { a: a, b: b, y: y, fs: fs };
  }
  function storm(h, R, dt) {
    var B = stormBox(h),
      n = dt * 46 * h.storm;
    while (Math.random() < n--)
      add(
        'd',
        R.left + rnd(B.a - B.fs * 0.3, B.b + B.fs * 0.3),
        R.top + B.y - B.fs * rnd(0.8, 1.05),
        pvx * 0.05 + 26,
        rnd(150, 280),
        rnd(0.55, 0.85),
        rnd(1.2, 2.1),
        h.dark ? '#2a86c8' : '#a8e2ff'
      );
    if ((h.bolt -= dt) <= 0) {
      h.bolt = rnd(0.9, 2.1);
      var c = h.L.filter(function (L) {
        return L.mode === 'storm' && L.f > 0.3;
      });
      if (!c.length) return;
      var L = pick(c),
        x = R.left + L.x,
        y = R.top + L.y - L.fs * 0.35,
        x0 = x + rnd(-60, 60),
        y0 = y - L.fs * 0.9,
        pts = [[x0, y0]],
        m = 9;
      for (var i = 1; i < m; i++) pts.push([mix(x0, x, i / m) + rnd(-15, 15), mix(y0, y, i / m)]);
      pts.push([x, y]);
      bolts.push({ p: pts, a: 0, x: x, y: y, s: L.fs });
      flash = 1;
      L.v += 13;
      for (i = 0; i < 8; i++)
        add('s', x, y, rnd(-200, 200), rnd(-220, 40), rnd(0.3, 0.7), rnd(1, 2), '#dff4ff');
    }
  }
  function rainbow(h, R) {
    if (lite()) return;
    var B = stormBox(h);
    bows.push({
      x: R.left + (B.a + B.b) / 2,
      y: R.top + B.y + B.fs * 0.42,
      r: Math.max(90, (B.b - B.a) * 0.72),
      a: 0,
      sy: w.pageYOffset || 0
    });
  }

  /* ---------------------------------------------------- drawing */
  function leafAt(x, y, a, s, open, col) {
    var c = Math.cos(a),
      q = Math.sin(a),
      n = s * open;
    if (n < 0.4) return;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + c * n * 0.45 - q * n * 0.42,
      y + q * n * 0.45 + c * n * 0.42,
      x + c * n,
      y + q * n
    );
    ctx.quadraticCurveTo(x + c * n * 0.45 + q * n * 0.3, y + q * n * 0.45 - c * n * 0.3, x, y);
    ctx.fill();
  }
  function draw(dt) {
    var x0 = 1e9,
      y0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      i,
      p,
      t,
      j;
    function grow(x, y, r) {
      if (x - r < x0) x0 = x - r;
      if (y - r < y0) y0 = y - r;
      if (x + r > x1) x1 = x + r;
      if (y + r > y1) y1 = y + r;
    }
    lens.aim(dirty || [px - 160, py - 160, px + 160, py + 160], vw, vh, DPR);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(DPR, 0, 0, DPR, -lens.x * DPR, -lens.y * DPR);
    var hc = null;
    live.forEach(function (h) {
      if (h.el === cur) hc = h;
    });
    var dk = !!(hc && hc.dark);
    var tb = (FL.length || live.length) && d.querySelector('#top'),
      bar = tb ? where(tb).bottom : 0;
    /* rainbow after the rain */
    for (i = bows.length - 1; i >= 0; i--) {
      p = bows[i];
      p.a += dt;
      if (p.a > 2.8) {
        bows.splice(i, 1);
        continue;
      }
      var op = Math.min(1, p.a * 2) * Math.min(1, (2.8 - p.a) * 1.1),
        by = p.y - ((w.pageYOffset || 0) - p.sy),
        sw = Math.min(1, p.a * 1.5);
      ['#ff6b6b', '#ffa94d', '#ffe066', '#8ce99a', '#74c0fc', '#b197fc'].forEach(function (col, n) {
        ctx.globalAlpha = op * 0.5;
        ctx.strokeStyle = col;
        ctx.lineWidth = p.r * 0.036;
        ctx.beginPath();
        ctx.arc(p.x, by, p.r * (1 - n * 0.036), Math.PI, Math.PI + Math.PI * sw);
        ctx.stroke();
      });
      grow(p.x, by - p.r / 2, p.r * 1.1);
    }
    /* storm clouds over the word */
    live.forEach(function (h) {
      if (h.big !== 2 || h.storm < 0.05) return;
      var R = where(h.el),
        B = stormBox(h),
        cx = R.left + (B.a + B.b) / 2,
        cy = R.top + B.y - B.fs * 0.98,
        W = (B.b - B.a) * 0.62 + B.fs * 0.5;
      ctx.globalCompositeOperation = 'source-over';
      for (var n = 0; n < 9; n++) {
        var u = n / 8 - 0.5,
          r = B.fs * (0.5 + 0.24 * Math.sin(n * 2.3)) * (0.6 + stormy * 0.5);
        spr(
          n % 3 ? SPR.cloud : SPR.dark,
          cx + u * W * 2 + Math.sin(tm * 0.9 + n) * 7,
          cy + Math.sin(n * 1.7) * B.fs * 0.12,
          r,
          (h.dark ? 0.42 : 0.5) * h.storm
        );
        grow(cx + u * W * 2, cy, r + 8);
      }
      if (flash > 0.02) {
        spr(SPR.bolt, cx, cy + B.fs * 0.5, W * 1.5, flash * 0.55);
        grow(cx, cy, W * 1.6);
      }
    });
    /* the sun: a warm disc of light with slow rays, only over text */
    if (sun > 0.01) {
      var r0 = sunR * (0.75 + sun * 0.3),
        g = ctx.createRadialGradient(px, py, 0, px, py, r0),
        fire = hc && hc.fire > 0.3;
      ctx.globalCompositeOperation = dk || light ? 'source-over' : 'lighter';
      g.addColorStop(0, 'rgba(255,214,130,' + 0.36 * sun + ')');
      g.addColorStop(0.35, 'rgba(255,160,80,' + 0.14 * sun + ')');
      g.addColorStop(1, 'rgba(255,140,60,0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r0, 0, TAU);
      ctx.fill();
      if (!dk && !light) {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(tm * 0.16);
        ctx.globalAlpha = sun;
        var rg = ctx.createRadialGradient(0, 0, 0, 0, 0, r0 * 1.45);
        rg.addColorStop(0, fire ? 'rgba(255,157,92,.2)' : 'rgba(255,226,168,.17)');
        rg.addColorStop(0.5, 'rgba(255,200,130,.07)');
        rg.addColorStop(1, 'rgba(255,190,120,0)');
        ctx.fillStyle = rg;
        for (i = 0; i < 9; i++) {
          ctx.rotate(TAU / 9);
          var rl = r0 * (1.15 + 0.3 * Math.sin(tm * 1.6 + i * 2));
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(rl, -rl * 0.055);
          ctx.lineTo(rl, rl * 0.055);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.strokeStyle = dk || light ? '#e0954a' : '#ffe2a8';
      ctx.lineCap = 'round';
      for (i = 0; i < 12; i++) {
        var an = (i / 12) * TAU + tm * 0.5,
          l0 = 17 + (i % 2) * 2,
          l1 = l0 + (i % 2 ? 6 : 11) * sun * (0.8 + 0.2 * Math.sin(tm * 5 + i));
        ctx.globalAlpha = 0.8 * sun;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(px + Math.cos(an) * l0, py + Math.sin(an) * l0);
        ctx.lineTo(px + Math.cos(an) * l1, py + Math.sin(an) * l1);
        ctx.stroke();
      }
      grow(px, py, r0 * 1.5);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    /* vines run along the strokes, then buds open on them */
    ctx.lineCap = ctx.lineJoin = 'round';
    for (i = VN.length - 1; i >= 0; i--) {
      p = VN[i];
      p.a = clamp(p.a + (p.o ? dt * 1.9 : -dt * 2.6), 0, 1);
      if (p.off || (!p.o && p.a <= 0)) {
        VN.splice(i, 1);
        continue;
      }
      var VR = where(p.h.el),
        vf = p.L.fs,
        vn = p.a * (p.p.length - 1),
        pr0 = null,
        lw = clamp(vf * 0.022, 1, 2.6);
      if (bar && VR.top + p.L.y < bar) continue;
      for (j = 0; j < p.p.length && j <= Math.ceil(vn); j++) {
        var q1 = p.p[j],
          v1 = onLetter(p.L, VR, q1.x * vf, q1.y * vf);
        if (pr0) {
          var part = Math.min(1, vn - j + 1),
            ln = Math.sqrt(Math.pow(v1.x - pr0.x, 2) + Math.pow(v1.y - pr0.y, 2));
          if (ln < vf * 0.46 && part > 0) {
            var ex2 = mix(pr0.x, v1.x, part),
              ey2 = mix(pr0.y, v1.y, part),
              bnd = (j % 2 ? 1 : -1) * 0.28,
              mx = (pr0.x + ex2) / 2 - (ey2 - pr0.y) * bnd,
              my = (pr0.y + ey2) / 2 + (ex2 - pr0.x) * bnd;
            ctx.globalAlpha = 0.95;
            ctx.strokeStyle = 'rgba(12,40,14,.55)';
            ctx.lineWidth = lw * 1.9;
            ctx.beginPath();
            ctx.moveTo(pr0.x, pr0.y);
            ctx.quadraticCurveTo(mx, my, ex2, ey2);
            ctx.stroke();
            ctx.strokeStyle = p.L.dark ? '#4d8a35' : '#8cc152';
            ctx.lineWidth = lw;
            ctx.stroke();
            if (part >= 1 && vf > 26) {
              var la =
                Math.atan2(ey2 - pr0.y, ex2 - pr0.x) + (j % 2 ? 1 : -1) * 1.1 + Math.sin(tm * 2.4 + j) * 0.12;
              leafAt(mx, my, la, vf * 0.13, p.a, '#2f6a2a');
              leafAt(mx, my, la + 0.06, vf * 0.115, p.a, j % 2 ? '#7fb84a' : '#a4d468');
            }
          }
        }
        pr0 = v1;
      }
      grow(VR.left + p.L.x, VR.top + p.L.y, vf + 30);
    }
    /* the flowers: each one unfolds in 3D, nods after the cursor, and sheds its petals */
    var BF = w.BHFlowers,
      baked = 0;
    for (i = 0; i < FL.length; i++) {
      p = FL[i];
      if (p.off) {
        p.off -= dt;
        if (p.off <= 0 || p.L.stale) {
          p.gone = 1;
          if (p.g > 0.4 && p.x1 && P.length < 560) {
            var fc = BF.kinds[p.k].c,
              np = p.big ? 6 : 3;
            for (j = 0; j < np; j++) {
              add(
                'q',
                p.x1 + rnd(-4, 4),
                p.y1 + rnd(-4, 4),
                rnd(-60, 150) + clamp(pvx * 0.05, -80, 80),
                rnd(-150, 20),
                rnd(0.9, 1.9),
                p.r * rnd(0.42, 0.66),
                fc[1 + (j % 2)]
              );
            }
          }
          continue;
        }
      }
      p.t += dt;
      if (p.t < 0) continue;
      var B1 = BF.get(p.k);
      if (!B1) {
        if (baked++) continue;
        B1 = BF.bake(p.k);
      }
      if (!B1) continue;
      var FR2 = where(p.h.el),
        at = onLetter(p.L, FR2, p.x, p.y),
        Rr = p.r * at.s,
        fx = at.x,
        fy = at.y,
        fa = p.a + at.r,
        fg,
        sc = 1;
      if (bar && fy < bar) {
        p.x1 = 0;
        continue;
      }
      if (p.z && p.z.k < 1) {
        /* thrown in by the cursor: a tumbling arc that lands on the letter */
        p.z.k = Math.min(1, p.z.k + dt / 0.62);
        var zk = p.z.k,
          ze = zk * zk * (3 - 2 * zk);
        fx = mix(p.z.x, at.x, ze) + Math.sin(zk * Math.PI) * 90 * p.z.s;
        fy = mix(p.z.y, at.y, ze) - Math.sin(zk * Math.PI) * (90 + p.L.fs);
        sc = 1 + 1.7 * Math.sin(Math.PI * Math.pow(zk, 0.7)) * (1 - zk * 0.5);
        fa += (1 - ze) * 7 * (p.z.s > 0 ? 1 : -1);
        p.g = Math.min(1, zk * 1.25);
        if (Math.random() < dt * 40)
          add('s', fx, fy, rnd(-30, 30), rnd(-20, 60), 0.4, rnd(0.8, 1.6), pick(GOLD));
        if (zk >= 1) {
          p.L.v += 5;
          rings.push({ x: at.x, y: at.y, a: 0, l: 0.5, c: BF.kinds[p.k].c[2], m: p.L.fs * 0.55 });
          for (j = 0; j < 7; j++)
            add(
              's',
              at.x,
              at.y,
              rnd(-170, 170),
              rnd(-190, 40),
              rnd(0.35, 0.75),
              rnd(1, 2),
              pick([BF.kinds[p.k].c[2], '#ffe9a8'])
            );
          p.v = 4;
        }
      } else {
        var g0 = p.g;
        p.v += ((1 - p.g) * 95 - p.v * 10.5) * dt;
        p.g += p.v * dt;
        if (g0 < 0.75 && p.g >= 0.75) {
          p.L.v += 0.7;
          for (j = 0; j < 2; j++)
            add('p', at.x, at.y, rnd(-26, 26), rnd(-46, -8), rnd(0.8, 1.5), rnd(0.9, 1.7), '#ffe27a');
        }
        sc = p.g < 1 ? 0.35 + 0.65 * p.g : p.g + Math.sin(tm * 2.6 + p.q) * 0.035;
      }
      if (p.g < 0.985) fg = Math.min(B1.open - 1, Math.max(0, (p.g * B1.open) | 0));
      else {
        var fdx = px - fx,
          fdy = py - fy,
          nd = p.h.el === cur && fdx * fdx + fdy * fdy < 90000 ? Math.atan2(fdy, fdx) : tm * 0.9 + p.q;
        nd -= fa;
        fg = B1.open + (((Math.round((nd / TAU) * B1.dirs) % B1.dirs) + B1.dirs) % B1.dirs);
      }
      if (p.off && p.off < 0.12) sc *= p.off / 0.12;
      var D1 = (Rr * sc * B1.s) / B1.r;
      ctx.globalAlpha = Math.min(1, p.g * 5 + (p.z ? 0.3 : 0));
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(fa);
      ctx.drawImage(B1.img, fg * B1.s, 0, B1.s, B1.s, -D1 / 2, -D1 / 2, D1, D1);
      ctx.restore();
      p.x1 = fx;
      p.y1 = fy;
      var gd =
        p.h.el === cur
          ? Math.exp(-(Math.pow(px - fx, 2) + Math.pow(py - fy, 2)) / (p.L.fs * p.L.fs * 0.9))
          : 0;
      if (gd > 0.2 && !p.L.dark) {
        ctx.globalCompositeOperation = 'lighter';
        spr(SPR.glow, fx, fy, D1 * 0.6, gd * 0.22);
        ctx.globalCompositeOperation = 'source-over';
      }
      grow(fx, fy, D1 * 0.75 + 4);
    }
    FL = FL.filter(function (q) {
      return !q.gone;
    });
    /* nothing grows over the glass menu */
    if (GLASS && (hc || FL.length))
      GLASS.forEach(function (group) {
        for (var n = 0; n < group.length; n++) {
          var gl = group[n].getBoundingClientRect();
          if (gl.width && gl.bottom > 0) ctx.clearRect(gl.left, gl.top, gl.width, gl.height);
        }
      });
    /* fireflies for the night words */
    var night =
      hc && hc.big === 2
        ? hc.L.filter(function (L) {
            return L.mode === 'night';
          })
        : [];
    while (night.length && hc.E > 0.3 && flies.length < (lite() ? 8 : 20))
      flies.push({
        x: px + rnd(-190, 190),
        y: py + rnd(-120, 120),
        t: rnd(0, 9),
        L: pick(night),
        h: hc,
        a: 0
      });
    for (i = flies.length - 1; i >= 0; i--) {
      p = flies[i];
      p.t += dt;
      var on = p.h === hc && hc && hc.E > 0.2 ? 1 : 0;
      p.a += (on - p.a) * Math.min(1, dt * 2.4);
      if (!on && p.a < 0.03) {
        flies.splice(i, 1);
        continue;
      }
      var FR = where(p.h.el),
        qx = FR.left + p.L.x + Math.cos(p.t * 1.3 + i) * p.L.fs * 0.8,
        qy = FR.top + p.L.y + Math.sin(p.t * 1.9 + i * 2) * p.L.fs * 0.62;
      p.x += (qx - p.x) * Math.min(1, dt * 2.2);
      p.y += (qy - p.y) * Math.min(1, dt * 2.2);
      var bl = 0.45 + 0.55 * Math.sin(p.t * 4 + i * 1.7);
      ctx.globalCompositeOperation = dk || light ? 'source-over' : 'lighter';
      spr(SPR.fly, p.x, p.y, 13, p.a * bl * 0.8);
      spr(SPR.f0, p.x, p.y, 3.4, p.a);
      grow(p.x, p.y, 15);
      if (Math.random() < dt * 0.5) p.L = night.length ? pick(night) : p.L;
    }
    ctx.globalCompositeOperation = 'source-over';
    /* butterflies visit the flowers */
    for (i = moths.length - 1; i >= 0; i--) {
      p = moths[i];
      p.t += dt;
      var here = p.h.el === cur && p.h.E > 0.1;
      p.a = clamp(p.a + (here ? dt * 2 : -dt * 0.7), 0, 1);
      if (!here && (p.a <= 0 || p.y < -40)) {
        moths.splice(i, 1);
        continue;
      }
      var opn = FL.filter(function (s) {
        return s.big && s.g > 0.9 && s.x1 && !s.off && s.h === p.h;
      });
      if (!p.tg || FL.indexOf(p.tg) < 0 || Math.random() < dt * 0.35) {
        p.tg = opn.length ? pick(opn) : null;
        p.sit = 0;
      }
      var ax = here ? (p.tg ? p.tg.x1 : px + Math.cos(p.t * 1.2 + i * 2) * 120) : p.x + 200,
        ay = here ? (p.tg ? p.tg.y1 - 3 : py - 80 + Math.sin(p.t * 1.7 + i) * 50) : -120,
        ds = Math.sqrt(Math.pow(ax - p.x, 2) + Math.pow(ay - p.y, 2));
      if (here && p.tg && ds < 9) {
        p.sit = 1;
        p.x = ax;
        p.y = ay;
        p.vx = p.vy = 0;
      } else {
        p.sit = 0;
        p.vx += ((ax - p.x) * 5.5 - p.vx * 3 + Math.sin(p.t * 9 + i) * 340) * dt;
        p.vy += ((ay - p.y) * 5.5 - p.vy * 3 + Math.cos(p.t * 11 + i) * 420) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      var fl = Math.abs(Math.cos(p.t * (p.sit ? 3.2 : 17))) * 0.86 + 0.14,
        sz = 11 * p.z;
      ctx.save();
      ctx.globalAlpha = p.a;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.sit ? 0.2 : clamp(p.vx / 400, -0.7, 0.7));
      for (j = -1; j < 2; j += 2) {
        ctx.save();
        ctx.scale(j * fl, 1);
        ctx.fillStyle = p.c[1];
        ctx.beginPath();
        ctx.ellipse(sz * 0.62, -sz * 0.42, sz * 0.8, sz * 0.6, -0.5, 0, TAU);
        ctx.ellipse(sz * 0.5, sz * 0.4, sz * 0.56, sz * 0.46, 0.5, 0, TAU);
        ctx.fill();
        ctx.fillStyle = p.c[0];
        ctx.beginPath();
        ctx.ellipse(sz * 0.6, -sz * 0.42, sz * 0.62, sz * 0.44, -0.5, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(sz * 0.48, sz * 0.4, sz * 0.4, sz * 0.32, 0.5, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#2a1a10';
      ctx.beginPath();
      ctx.ellipse(0, 0, sz * 0.12, sz * 0.62, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      grow(p.x, p.y, sz * 2);
    }
    /* sparks circling the golden words */
    if (hc && hc.big === 2 && hc.E > 0.1)
      hc.L.forEach(function (L) {
        if (L.mode !== 'gold' || L.f < 0.35) return;
        var GR = where(hc.el);
        for (j = 0; j < 2; j++) {
          var ga = tm * 3.4 + L.i * 0.9 + j * Math.PI,
            gx = GR.left + L.x + Math.cos(ga) * L.fs * 0.55,
            gy2 = GR.top + L.y - L.fs * 0.1 + Math.sin(ga) * L.fs * 0.2;
          ctx.globalCompositeOperation = dk || light ? 'source-over' : 'lighter';
          spr(SPR.glow, gx, gy2, 8, L.f * 0.9);
          spr(SPR.f0, gx, gy2, 2.6, L.f);
          grow(gx, gy2, 10);
        }
      });
    ctx.globalCompositeOperation = 'source-over';
    /* loose particles */
    for (i = P.length - 1; i >= 0; i--) {
      p = P[i];
      p.a += dt;
      t = p.a / p.l;
      if (t >= 1) {
        P[i] = P[P.length - 1];
        P.pop();
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.k === 's') {
        p.vy += 480 * dt;
        p.vx *= 1 - 1.5 * dt;
        ctx.globalAlpha = 1 - t;
        ctx.strokeStyle = p.c;
        ctx.lineWidth = p.s;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
        ctx.stroke();
      } else if (p.k === 'f') {
        p.vx += Math.sin(p.r + p.a * 12) * 60 * dt;
        ctx.globalCompositeOperation = light || dk ? 'source-over' : 'lighter';
        spr(
          t < 0.18 ? SPR.f0 : t < 0.42 ? SPR.f1 : t < 0.72 ? SPR.f2 : SPR.f3,
          p.x,
          p.y,
          p.s * (1.25 - t * 0.8),
          (1 - t) * 0.72
        );
        ctx.globalCompositeOperation = 'source-over';
      } else if (p.k === 'd') {
        p.vy += 620 * dt;
        ctx.globalAlpha = (1 - t) * 0.95;
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - p.s * 4.6);
        ctx.quadraticCurveTo(p.x + p.s * 1.4, p.y, p.x, p.y + p.s * 1.1);
        ctx.quadraticCurveTo(p.x - p.s * 1.4, p.y, p.x, p.y - p.s * 4.6);
        ctx.fill();
        if (t > 0.92 && !p.z) {
          p.z = 1;
          rings.push({ x: p.x, y: p.y, a: 0, l: 0.4, c: p.c, m: 9 });
        }
      } else if (p.k === 'q') {
        p.vy += (62 - p.vy) * 1.5 * dt;
        p.vx += (Math.sin(p.a * 3.4 + p.r) * 90 + 26 - p.vx * 0.9) * dt;
        p.r += p.q * 0.6 * dt;
        var tu = Math.cos(p.a * 5.2 + p.r * 2);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.scale(1, 0.18 + 0.82 * Math.abs(tu));
        ctx.globalAlpha = Math.min(1, (1 - t) * 2);
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.moveTo(-p.s, 0);
        ctx.bezierCurveTo(-p.s * 0.5, -p.s * 0.85, p.s * 0.75, -p.s * 0.75, p.s, 0);
        ctx.bezierCurveTo(p.s * 0.75, p.s * 0.75, -p.s * 0.5, p.s * 0.85, -p.s, 0);
        ctx.fill();
        ctx.fillStyle = tu > 0 ? 'rgba(255,255,255,.22)' : 'rgba(30,0,20,.24)';
        ctx.fill();
        ctx.restore();
      } else if (p.k === 'p') {
        p.vy += (-14 - p.vy) * dt;
        p.vx += Math.sin(p.r + p.a * 3) * 30 * dt;
        ctx.globalAlpha = Math.sin(Math.PI * t) * 0.8;
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.s, 0, TAU);
        ctx.fill();
      } else {
        p.vy += 120 * dt;
        p.vy *= 1 - 1.3 * dt;
        p.vx = p.vx * (1 - 1.2 * dt) + Math.sin(p.r) * 30 * dt;
        p.r += p.q * dt;
        ctx.globalAlpha = 1 - t * t;
        leafAt(p.x, p.y, p.r, p.s * 1.8, 1, p.c);
      }
      grow(p.x, p.y, 20);
    }
    for (i = bolts.length - 1; i >= 0; i--) {
      p = bolts[i];
      p.a += dt;
      if (p.a > 0.3) {
        bolts.splice(i, 1);
        continue;
      }
      var fk = p.a < 0.06 || (p.a > 0.11 && p.a < 0.2) ? 1 : 0.28;
      ctx.lineJoin = 'round';
      [
        [9, '#7cc8ff', 0.3],
        [4, '#cfeaff', 0.7],
        [1.8, '#ffffff', 1]
      ].forEach(function (s) {
        ctx.globalAlpha = s[2] * fk;
        ctx.strokeStyle = s[1];
        ctx.lineWidth = s[0];
        ctx.beginPath();
        p.p.forEach(function (q, n) {
          if (n) ctx.lineTo(q[0], q[1]);
          else ctx.moveTo(q[0], q[1]);
        });
        ctx.stroke();
      });
      spr(SPR.bolt, p.x, p.y, p.s * 0.8, fk * 0.8);
      p.p.forEach(function (q) {
        grow(q[0], q[1], p.s * 0.85);
      });
    }
    for (i = rings.length - 1; i >= 0; i--) {
      p = rings[i];
      p.a += dt;
      t = p.a / p.l;
      if (t >= 1) {
        rings.splice(i, 1);
        continue;
      }
      var rr = (p.m || 46) * (1 - Math.pow(1 - t, 3));
      ctx.globalAlpha = (1 - t) * 0.8;
      ctx.strokeStyle = p.c;
      ctx.lineWidth = 2.4 * (1 - t) + 0.4;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rr, p.m && p.m < 20 ? rr * 0.35 : rr, 0, 0, TAU);
      ctx.stroke();
      grow(p.x, p.y, rr + 4);
    }
    ctx.globalAlpha = 1;
    flash = Math.max(0, flash - dt * 4.2);
    stormy = Math.max(0, stormy - dt * 0.9);
    dirty = x1 > x0 ? [x0, y0, x1, y1] : null;
  }

  /* ---------------------------------------------------- magnets */
  var mags = [];
  function magnet(el) {
    for (var i = 0; i < mags.length; i++) if (mags[i].el === el) return mags[i];
    var m = { el: el, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, on: true };
    mags.push(m);
    return m;
  }
  function pull(dt) {
    for (var i = mags.length - 1; i >= 0; i--) {
      var m = mags[i];
      m.vx += ((m.tx - m.x) * 260 - m.vx * 17) * dt;
      m.vy += ((m.ty - m.y) * 260 - m.vy * 17) * dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (!m.on && Math.abs(m.x) + Math.abs(m.y) < 0.1 && Math.abs(m.vx) + Math.abs(m.vy) < 1) {
        m.el.style.translate = '';
        mags.splice(i, 1);
      } else m.el.style.translate = m.x.toFixed(1) + 'px ' + m.y.toFixed(1) + 'px';
    }
  }

  /* ---------------------------------------------------- loop */
  var raf = 0,
    last = 0;
  function kick() {
    if (!raf && !still()) {
      sprites();
      last = 0;
      raf = w.requestAnimationFrame(frame);
    }
  }
  function wipe() {
    lens.hide();
    dirty = null;
  }
  function frame(now) {
    raf = 0;
    // the greeting window covers the headings: hold them still until it folds away
    if (!still() && d.body.classList.contains('guided-hello')) {
      last = now;
      raf = w.requestAnimationFrame(frame);
      return;
    }
    var dt = last ? Math.min(0.033, (now - last) / 1000) : 0.016;
    last = now;
    tm += dt;
    if (still()) {
      live.forEach(rest);
      live = [];
      mags.forEach(function (m) {
        m.el.style.translate = '';
      });
      mags = [];
      P.length =
        FL.length =
        VN.length =
        rings.length =
        flies.length =
        moths.length =
        bolts.length =
        bows.length =
          0;
      sun = 0;
      wipe();
      return;
    }
    pvx += ((px - lpx) / dt - pvx) * 0.3;
    pvy += ((py - lpy) / dt - pvy) * 0.3;
    lpx = px;
    lpy = py;
    turn++;
    var topBar = d.querySelector('#top');
    if (topBar) where(topBar);
    live.forEach(function (h) {
      where(h.el);
    });
    for (var i = live.length - 1; i >= 0; i--) {
      field(live[i], dt);
      if (live[i].dead) live.splice(i, 1);
    }
    var nr = 0;
    live.forEach(function (h) {
      if (h.el === cur && h.big) nr = h.near || 0;
    });
    sun += (clamp(nr * 1.8, 0, 1) - sun) * Math.min(1, dt * 7);
    pull(dt);
    draw(dt);
    if (
      live.length ||
      mags.length ||
      P.length ||
      FL.length ||
      VN.length ||
      rings.length ||
      flies.length ||
      moths.length ||
      bolts.length ||
      bows.length ||
      sun > 0.01
    )
      raf = w.requestAnimationFrame(frame);
    else wipe();
  }

  /* ---------------------------------------------------- input */
  var MAG = '.btn,.bh-btn-primary,.kl-hero,.kp-send',
    TILT = '.crop,.kl-opt,.step,.card-lt',
    trail = 0,
    tl = null;
  if (fine)
    d.addEventListener(
      'pointermove',
      function (e) {
        if (e.pointerType === 'touch' || still()) return;
        var t = e.target;
        if (px < -900) {
          lpx = e.clientX;
          lpy = e.clientY;
        }
        trail += Math.abs(e.clientX - px) + Math.abs(e.clientY - py);
        px = e.clientX;
        py = e.clientY;
        var busy = d.body.classList.contains('kb-holding'),
          el = busy ? null : near(t);
        if (el && el.closest('.fx-off')) el = null;
        cur = el;
        if (el) {
          var h = wakeHead(el);
          sunR = clamp(h.fs ? h.fs * 2.1 : 90, 60, 230);
          kick();
        }
        if (trail > 34 && !lite()) {
          trail = 0;
          add(
            'p',
            px + rnd(-5, 5),
            py + rnd(-5, 5),
            pvx * 0.03,
            pvy * 0.03 - 8,
            rnd(0.6, 1.3),
            rnd(0.8, 1.9),
            pick(light ? DEEP : GOLD.concat(LEAF))
          );
          kick();
        }
        var b = t.closest && !busy ? t.closest(MAG) : null;
        mags.forEach(function (m) {
          if (m.el !== b) {
            m.on = false;
            m.tx = m.ty = 0;
          }
        });
        if (b && !b.disabled) {
          var r = b.getBoundingClientRect(),
            m = magnet(b),
            k = Math.min(1, 160 / r.width);
          m.on = true;
          m.tx = clamp((px - r.left - r.width / 2 + m.x) * 0.2 * k, -14, 14);
          m.ty = clamp((py - r.top - r.height / 2 + m.y) * 0.3, -9, 9);
          kick();
        }
        var c = t.closest && !busy ? t.closest(TILT) : null;
        if (tl && tl !== c) {
          tl.style.rotate = '';
          tl = null;
        }
        if (c) {
          tl = c;
          var q = c.getBoundingClientRect(),
            nx = clamp((px - q.left) / q.width - 0.5, -0.5, 0.5),
            ny = clamp((py - q.top) / q.height - 0.5, -0.5, 0.5),
            mag = Math.sqrt(nx * nx + ny * ny);
          c.style.setProperty('--gx', ((nx + 0.5) * 100).toFixed(0) + '%');
          c.style.setProperty('--gy', ((ny + 0.5) * 100).toFixed(0) + '%');
          c.style.rotate =
            (-ny / (mag || 1)).toFixed(3) +
            ' ' +
            (nx / (mag || 1)).toFixed(3) +
            ' 0 ' +
            (mag * 13).toFixed(1) +
            'deg';
        }
      },
      { passive: true }
    );
  d.documentElement.addEventListener('mouseleave', function () {
    cur = null;
    mags.forEach(function (m) {
      m.on = false;
      m.tx = m.ty = 0;
    });
    if (tl) {
      tl.style.rotate = '';
      tl = null;
    }
  });
  d.addEventListener(
    'pointerdown',
    function (e) {
      if (still() || !e.target.closest || e.target.closest('.kb-body')) return;
      var b = e.target.closest('button,.btn,label.bh-btn-sm,[role="button"],a.kl-hero,a.kl-opt,a.nav-l');
      if (b && !b.disabled) burst(e.clientX, e.clientY, lite() ? 8 : 16);
      var h = e.target.closest(HEAD);
      if (h && !b) {
        sprites();
        var q = wakeHead(h);
        if (q.stale) measure(q);
        shatter(q, e.clientX, e.clientY);
        burst(e.clientX, e.clientY, 22);
        rings.push({ x: e.clientX, y: e.clientY, a: 0, l: 0.9, c: light ? '#e0954a' : '#7fe9ff', m: 170 });
        if (e.pointerType === 'touch') gust(h, 1500);
        kick();
      }
    },
    { passive: true }
  );
  w.addEventListener(
    'scroll',
    function () {
      if (live.length) kick();
    },
    { passive: true }
  );
  w.addEventListener('resize', size);

  /* ---------------------------------------------------- entrances */
  function counter(el) {
    var full = el.textContent.trim(),
      n = +full.replace(/,/g, '');
    if (!n || el._fxn || still()) return;
    el._fxn = 1;
    var t0 = performance.now(),
      T = 1500;
    (function step(now) {
      var k = clamp((now - t0) / T, 0, 1),
        e = 1 - Math.pow(1 - k, 4);
      if (k >= 1) {
        el.textContent = full;
        return;
      }
      el.textContent = Math.round(n * e).toLocaleString('en-IN');
      requestAnimationFrame(step);
    })(t0);
  }
  function start() {
    GLASS = [
      d.querySelectorAll('.bh-nav,.bh-tabs,.bh-brand,.bh-tools'),
      d.getElementsByClassName('guide-card'),
      d.getElementsByClassName('guide-ask')
    ];
    d.body.appendChild(cv);
    size();
    // the footer garden uses the same flowers in every setting with motion
    if (w.BHFlowers && !mq.matches && !d.body.classList.contains('rm')) w.BHFlowers.start();
    if (!('IntersectionObserver' in w)) return;
    var io = new IntersectionObserver(
      function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          io.unobserve(e.target);
          if (e.target.matches('.hero-strip')) {
            Array.prototype.forEach.call(e.target.querySelectorAll('b'), counter);
            return;
          }
          setTimeout(
            function wait(n) {
              if (!d.contains(e.target)) return;
              n = +n || 0;
              /* not while the welcome scene covers the page; its own word blooms when it is written */
              if (e.target.closest('#welcome')) return;
              if (d.documentElement.classList.contains('greeting')) return setTimeout(wait, 400);

              if (
                n < 24 &&
                ((e.target.matches('.hd,.rv') && !e.target.classList.contains('in')) || sliding(e.target))
              )
                return setTimeout(wait, 260, n + 1);
              gust(e.target, 1700);
            },
            w.Voyage && w.Voyage.arriving && (w.pageYOffset || 0) < 40 ? 3600 : 1500
          );
        });
      },
      { threshold: 0.6 }
    );
    Array.prototype.forEach.call(d.querySelectorAll(HEAD + ',.hero-strip'), function (e) {
      if (!e.closest('.bh-modal')) io.observe(e);
    });
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start);
  else start();
  w.VFX = { burst: burst, gust: gust, still: still };
})(window, document);
