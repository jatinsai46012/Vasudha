/* VASUDHA cinema
   The film language shared by every page: wide-screen bars, title cards,
   light streaks, a warp tunnel, light shafts, and the "best crop" reveal.
   Cine.bars(on)  Cine.title(top, main, ms)  Cine.streak(y, warm)
   Cine.warp(x, y, ms, bright)  Cine.punch(px)  Cine.reveal(data)
   Everything is decoration: no clicks are blocked except on the reveal,
   and any key, click or scroll skips that. Off for reduced motion and Motion Off. */
(function (w, d) {
  'use strict';
  if (w.Cine) return;
  var B = d.body,
    mq = w.matchMedia ? w.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false },
    TAU = Math.PI * 2;
  function still() {
    return !!(mq.matches || B.classList.contains('rm'));
  }
  function lite() {
    return B.classList.contains('perf') || (navigator.hardwareConcurrency || 8) <= 2;
  }
  function el(c, p, t) {
    var e = d.createElement('div');
    e.className = c;
    e.setAttribute('aria-hidden', 'true');
    if (t != null) e.textContent = t;
    (p || B).appendChild(e);
    return e;
  }
  function rnd(a, b) {
    return a + Math.random() * (b - a);
  }
  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }

  /* ------------------------------------------------ wide-screen bars + title card */
  var box = null,
    barT = 0,
    V = !!(w.Voyage && w.Voyage.arriving); /* arriving on a voyage: no second opening */
  function frameBox() {
    if (box) return box;
    box = el('cine-bars');
    box.top = el('cb t', box);
    box.bot = el('cb b', box);
    box.cap = el('cine-cap', box.bot);
    return box;
  }
  function bars(on, h) {
    if (still() && on) return;
    var b = frameBox();
    if (h) b.style.setProperty('--bh', h);
    clearTimeout(barT);
    if (on) void b.offsetWidth;
    b.classList.toggle('on', !!on);
  }
  function title(top, main, ms, h) {
    if (still()) return;
    var b = frameBox();
    bars(true, h || 'clamp(44px,8.5vh,76px)');
    b.cap.textContent = '';
    var k = d.createElement('i'),
      m = d.createElement('b'),
      l = d.createElement('u');
    k.textContent = top;
    b.cap.appendChild(k);
    b.cap.appendChild(l);
    main.split('').forEach(function (c, i) {
      var s = d.createElement('span');
      s.textContent = c === ' ' ? '\u00a0' : c;
      s.style.setProperty('--i', i);
      m.appendChild(s);
    });
    b.cap.appendChild(m);
    b.cap.classList.remove('go');
    void b.cap.offsetWidth;
    b.cap.classList.add('go');
    clearTimeout(barT);
    barT = setTimeout(function () {
      bars(false);
    }, ms || 1900);
  }

  /* ------------------------------------------------ anamorphic light streak */
  function streak(y, warm) {
    if (still()) return;
    var s = el('cine-streak' + (warm === false ? ' cool' : ''));
    s.style.top = Math.round(y) + 'px';
    el('', s);
    setTimeout(function () {
      s.remove();
    }, 1500);
  }
  function punch(px) {
    if (still()) return;
    var m = d.querySelector('main') || B;
    m.style.setProperty('--pk', (px || 8) + 'px');
    m.classList.remove('cine-punch');
    void m.offsetWidth;
    m.classList.add('cine-punch');
    setTimeout(function () {
      m.classList.remove('cine-punch');
    }, 520);
  }

  /* ------------------------------------------------ warp tunnel: light rushes past the camera */
  function warp(x, y, ms, bright, z) {
    if (still()) return;
    var c = d.createElement('canvas'),
      q = Math.min(w.devicePixelRatio || 1, lite() ? 0.75 : 1.25),
      W = w.innerWidth,
      H = w.innerHeight,
      g = c.getContext('2d'),
      n = lite() ? 110 : 240,
      S = [],
      t0 = 0,
      R = Math.sqrt(W * W + H * H);
    c.className = 'cine-cv';
    c.width = W * q;
    c.height = H * q;
    if (z) c.style.zIndex = z;
    c.setAttribute('aria-hidden', 'true');
    B.appendChild(c);
    g.scale(q, q);
    var col = bright
      ? ['#ffffff', '#fff3c4', '#d7f2a0', '#ffd98a']
      : ['#ffffff', '#ffe2a8', '#ffb04d', '#8fe3ff', '#b5d27a'];
    for (var i = 0; i < n; i++)
      S.push({ a: rnd(0, TAU), z: rnd(0.05, 1), s: rnd(0.6, 2.6), c: col[i % col.length] });
    function f(now) {
      if (!t0) t0 = now;
      var t = (now - t0) / ms;
      if (t >= 1) {
        c.remove();
        return;
      }
      var v = Math.pow(t, 1.7) * 2.6 + 0.12,
        op = Math.min(1, t * 5) * Math.min(1, (1 - t) * 4);
      g.clearRect(0, 0, W, H);
      g.lineCap = 'round';
      for (var i = 0; i < n; i++) {
        var p = S[i],
          z0 = p.z;
        p.z -= v * 0.016;
        if (p.z <= 0.02) {
          p.z = 1;
          p.a = rnd(0, TAU);
          z0 = 1;
        }
        var r1 = (18 / z0) * 1.6 - 26,
          r2 = (18 / Math.max(0.018, p.z - v * 0.022)) * 1.6 - 26;
        if (r1 < 0) r1 = 0;
        if (r1 > R) continue;
        r2 = Math.min(r2, R * 1.1);
        g.globalAlpha = op * clamp(1.15 - p.z, 0, 1);
        g.strokeStyle = p.c;
        g.lineWidth = p.s * (1.5 - p.z) * (1 + t);
        g.beginPath();
        g.moveTo(x + Math.cos(p.a) * r1, y + Math.sin(p.a) * r1);
        g.lineTo(x + Math.cos(p.a) * r2, y + Math.sin(p.a) * r2);
        g.stroke();
      }
      w.requestAnimationFrame(f);
    }
    w.requestAnimationFrame(f);
  }

  /* ------------------------------------------------ film grain: one small tile that jumps about */
  function grain() {
    if (lite() || still()) return;
    var c = d.createElement('canvas');
    c.width = c.height = 128;
    var g = c.getContext('2d'),
      im = g.createImageData(128, 128);
    for (var i = 0; i < im.data.length; i += 4) {
      var v = (Math.random() * 255) | 0;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
      im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    el('cine-grain').style.backgroundImage = 'url(' + c.toDataURL('image/png') + ')';
  }

  /* ------------------------------------------------ the reveal: which crop won */
  function reveal(o) {
    if (still()) return;
    var old = d.querySelector('.cine-reveal');
    if (old) old.remove();
    var r = el('cine-reveal'),
      st = el('cr-stage', r);
    el('cr-rays', r);
    el('cr-floor', r);
    var ped = el('cr-ped', st);
    if (o.art) {
      var a = o.art.cloneNode(true);
      a.removeAttribute('id');
      ped.appendChild(a);
    }
    el('cr-ring', ped);
    el('cr-ring two', ped);
    el('cr-top', st, o.top);
    var nm = el('cr-name', st);
    o.name.split(' ').forEach(function (wd, wi) {
      var s = d.createElement('span');
      s.className = 'cr-w';
      wd.split('').forEach(function (c, i) {
        var l = d.createElement('span');
        l.textContent = c;
        l.style.setProperty('--i', i + wi * 4);
        s.appendChild(l);
      });
      nm.appendChild(s);
    });
    if (o.te) {
      var te = el('cr-te2', st, o.te);
      te.setAttribute('lang', 'te');
    }
    var sc = el('cr-score', st),
      sv = d.createElement('b');
    sv.textContent = '0';
    sc.appendChild(sv);
    var su = d.createElement('i');
    su.textContent = '/ 100 fit score';
    sc.appendChild(su);
    var skip = el('cr-skip', r, 'Tap to skip'),
      done = false,
      H = w.innerHeight,
      W = w.innerWidth;
    bars(true, 'clamp(40px,9vh,86px)');
    void r.offsetWidth;
    r.classList.add('on');
    warp(W / 2, H * 0.44, 900, false, 8210);
    if (w.VFX)
      setTimeout(function () {
        if (!done) {
          w.VFX.burst(W / 2, H * 0.4, 46);
          streak(H * 0.52);
          punch(10);
        }
      }, 780);
    var t0 = 0;
    (function cnt(now) {
      if (done) return;
      if (!t0) t0 = now || 1;
      var k = clamp(((now || 1) - t0 - 1150) / 900, 0, 1);
      sv.textContent = Math.round(o.score * (1 - Math.pow(1 - k, 3)));
      if (k < 1) w.requestAnimationFrame(cnt);
    })();
    function end() {
      if (done) return;
      done = true;
      sv.textContent = o.score;
      clearTimeout(tm);
      ['pointerdown', 'keydown', 'wheel', 'touchmove'].forEach(function (e) {
        w.removeEventListener(e, end, true);
      });
      r.classList.add('out');
      bars(false);
      setTimeout(function () {
        r.remove();
      }, 900);
      w.dispatchEvent(new CustomEvent('cine:revealed'));
      if (o.then) o.then();
    }
    var tm = setTimeout(end, 3300);
    setTimeout(function () {
      if (!done)
        ['pointerdown', 'keydown', 'wheel', 'touchmove'].forEach(function (e) {
          w.addEventListener(e, end, { capture: true, passive: true });
        });
    }, 260);
  }

  w.Cine = {
    bars: bars,
    title: title,
    streak: streak,
    warp: warp,
    punch: punch,
    reveal: reveal,
    still: still
  };

  /* ================================================ page: landing story */
  function landing() {
    B.classList.add('cine-on');
    grain();
    var open = false,
      seen = {},
      cur = '',
      t = 0;
    /* first shot: the bars open like a cinema screen */
    (function wait() {
      if (!B.classList.contains('ready')) return setTimeout(wait, 60);
      bars(true, '17vh');
      setTimeout(function () {
        streak(w.innerHeight * 0.62);
      }, 620);
      setTimeout(function () {
        bars(false);
        open = true;
      }, 1500);
    })();
    var secs = Array.prototype.slice.call(d.querySelectorAll('main>section[data-c]'));
    function settle() {
      if (!open || B.classList.contains('guided') || d.querySelector('#portal.o')) return;
      var m = w.innerHeight * 0.5,
        c = null;
      secs.forEach(function (s) {
        var r = s.getBoundingClientRect();
        if (r.top <= m && r.bottom >= m) c = s;
      });
      if (!c) {
        cur = '';
        return;
      }
      if (c.id === cur) return;
      cur = c.id;
      if (seen[cur]) {
        streak(c.querySelector('.hd').getBoundingClientRect().bottom);
        return;
      }
      seen[cur] = 1;
      title('Chapter ' + +c.getAttribute('data-c'), c.getAttribute('data-label'), 1900);
      var h = c.querySelector('.hd');
      if (h)
        streak(
          clamp(h.getBoundingClientRect().bottom + 4, 90, w.innerHeight - 120),
          +c.getAttribute('data-c') % 2 === 1
        );
    }
    w.addEventListener(
      'scroll',
      function () {
        clearTimeout(t);
        t = setTimeout(settle, 130);
      },
      { passive: true }
    );
  }

  /* ================================================ page: the app */
  function num(t) {
    var m = String(t).match(/^([^\d-]*)(-?[\d,]*\.?\d+)(.*)$/);
    return m ? { a: m[1], v: +m[2].replace(/,/g, ''), f: (m[2].split('.')[1] || '').length, z: m[3] } : null;
  }
  function roll(box) {
    Array.prototype.forEach.call(box.querySelectorAll('.kpi .v'), function (v, i) {
      var tn = v.firstChild;
      if (!tn || tn.nodeType !== 3) return;
      var full = tn.nodeValue,
        n = num(full);
      v.parentNode.style.setProperty('--i', i);
      v.parentNode.classList.remove('cine-kpi');
      void v.offsetWidth;
      v.parentNode.classList.add('cine-kpi');
      if (!n) return;
      var t0 = 0;
      (function step(now) {
        if (!t0) t0 = now || w.performance.now();
        var k = clamp(((now || t0) - t0 - i * 90) / 1200, 0, 1),
          e = 1 - Math.pow(1 - k, 4);
        tn.nodeValue = k >= 1 ? full : n.a + (n.v * e).toFixed(n.f) + n.z;
        if (k < 1) w.requestAnimationFrame(step);
      })();
    });
  }
  function once(e, f, th) {
    if (!e || !('IntersectionObserver' in w)) return;
    var io = new IntersectionObserver(
      function (es) {
        es.forEach(function (x) {
          if (x.isIntersecting) {
            io.disconnect();
            f();
          }
        });
      },
      { threshold: th || 0.2 }
    );
    io.observe(e);
  }
  function deal(cards) {
    var c = Array.prototype.slice.call(cards.querySelectorAll('.crop')),
      R = cards.getBoundingClientRect(),
      ox = R.width / 2,
      oy = Math.min(R.height, w.innerHeight * 0.8) * 0.5;
    c.forEach(function (k, i) {
      k.style.setProperty(
        '--dx',
        (ox - k.offsetLeft + cards.offsetLeft * 0 - k.offsetWidth / 2).toFixed(0) + 'px'
      );
      k.style.setProperty(
        '--dy',
        clamp(oy - k.offsetTop + cards.offsetTop - k.offsetHeight / 2, -900, 500).toFixed(0) + 'px'
      );
      k.style.setProperty('--i', i);
      k.style.setProperty('--dr', (i % 2 ? 1 : -1) * (8 + i * 2) + 'deg');
      k.classList.remove('cine-deal');
      void k.offsetWidth;
      k.classList.add('cine-deal');
    });
    setTimeout(
      function () {
        c.forEach(function (k) {
          k.classList.remove('cine-deal');
        });
        if (c[0]) {
          c[0].classList.add('cine-win');
          var r = c[0].getBoundingClientRect();
          if (w.VFX && r.top < w.innerHeight && r.bottom > 0)
            w.VFX.burst(r.left + r.width / 2, r.top + 30, 26);
        }
        w.dispatchEvent(new CustomEvent('cine:dealt'));
      },
      900 + c.length * 95
    );
  }
  function appPage() {
    B.classList.add('cine-on');
    if (!V) {
      bars(true, '13vh');
      setTimeout(function () {
        streak(w.innerHeight * 0.5);
        bars(false);
      }, 720);
    }
    w.addEventListener('bh:analysis', function (e) {
      if (still()) return;
      var cards = d.getElementById('cards'),
        one = cards && cards.querySelector('.crop');
      if (!one) return;
      Array.prototype.forEach.call(cards.children, function (c) {
        c.classList.add('cine-wait');
      });
      var art = one.querySelector('.crop-icon svg'),
        te = one.querySelector('.crop-te'),
        sc = one.querySelector('.fv');
      reveal({
        name: e.detail.topCrop,
        te: te ? te.textContent : '',
        score: Math.min(98, +(sc ? sc.textContent : 0)),
        art: art,
        top: 'Best fit for ' + e.detail.placeName
      });
      once(
        d.getElementById('kpis'),
        function () {
          var k = d.getElementById('kpis');
          if (d.querySelector('.cine-reveal:not(.out)'))
            w.addEventListener('cine:revealed', function f() {
              w.removeEventListener('cine:revealed', f);
              roll(k);
            });
          else roll(k);
        },
        0.3
      );
      once(
        cards,
        function () {
          Array.prototype.forEach.call(cards.children, function (c) {
            c.classList.remove('cine-wait');
          });
          deal(cards);
        },
        0.05
      );
      setTimeout(function () {
        Array.prototype.forEach.call(cards.children, function (c) {
          if (!c.classList.contains('cine-deal')) return;
        });
      }, 0);
    });
  }

  /* ================================================ page: sign in / sign up */
  function auth() {
    B.classList.add('cine-on');
    el('cine-shafts', d.querySelector('.bg') || B);
    if (!V) {
      bars(true, '12vh');
      setTimeout(function () {
        bars(false);
      }, 780);
    }
    var card = d.querySelector('.card-auth'),
      t = 0;
    if (!card) return;
    /* the lens focuses on the form while you type */
    card.addEventListener('focusin', function (e) {
      clearTimeout(t);
      if (e.target.matches('input,select,textarea') && !still()) B.classList.add('cine-focus');
    });
    card.addEventListener('focusout', function () {
      clearTimeout(t);
      t = setTimeout(function () {
        B.classList.remove('cine-focus');
      }, 160);
    });
  }

  /* ================================================ page: Kisan Bot */
  function kisan() {
    bars(true, '15vh');
    setTimeout(function () {
      streak(w.innerHeight * 0.5);
    }, 520);
    setTimeout(function () {
      bars(false);
    }, 1250);
  }

  var W0 = false;
  function go() {
    if (W0) return;
    W0 = true;
    if (still()) return;
    if (d.getElementById('portal') && d.getElementById('s0')) landing();
    else if (d.querySelector('.card-auth')) auth();
    else if (d.getElementById('sky') && d.querySelector('.kp-main')) kisan();
    else if (d.getElementById('cards')) appPage();
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', go);
  else go();
})(window, document);
