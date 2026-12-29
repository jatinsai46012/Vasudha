// Kisan Bot in the main app: flies around the page and opens the chat in a new tab
(function () {
  'use strict';
  var W = window,
    D = document,
    B = D.body;
  function still() {
    return (
      B.classList.contains('rm') ||
      !!(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches)
    );
  }
  var bot = null,
    opening = false;

  /* ------------------------------------------------ opening the new tab */
  var kx = D.createElement('div');
  kx.className = 'kx';
  kx.setAttribute('aria-hidden', 'true');
  kx.innerHTML = '<div class="kx-iris"></div><div class="kx-rays"></div><div class="kx-t">Kisan Bot</div>';
  B.appendChild(kx);
  function urlFor(what) {
    return (
      'kisan-bot.html' + (what && what !== 'chat' ? '#' + (what === 'scan' ? 'scan' : 'ask=' + what) : '')
    );
  }
  function blocked(url, label) {
    var old = D.querySelector('.kx-blocked');
    if (old) old.remove();
    var n = D.createElement('div');
    n.className = 'kx-blocked';
    n.setAttribute('role', 'alert');
    n.appendChild(D.createTextNode('Your browser blocked the new tab.'));
    var a = D.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = label || 'Open Kisan Bot';
    a.addEventListener('click', function () {
      n.remove();
    });
    n.appendChild(a);
    B.appendChild(n);
    a.focus();
    setTimeout(function () {
      n.remove();
    }, 14000);
  }
  function openTab(url, label) {
    var t = null;
    try {
      t = W.open(url, '_blank');
    } catch (e) {}
    if (t) {
      try {
        t.opener = null;
      } catch (e) {}
    } else blocked(url, label);
  }
  W.BHOpenTab = openTab;
  function launch(what, x, y) {
    if (opening) return;
    opening = true;
    var url = urlFor(what);
    try {
      localStorage.setItem('bh_motion', still() ? 'off' : 'on');
    } catch (e) {}
    /* renew the sign-in quietly, so the new tab never lands on the login page */
    if (W.bhFetch) W.bhFetch('/api/auth/me').catch(function () {});
    if (still()) {
      openTab(url);
      setTimeout(function () {
        opening = false;
      }, 400);
      return;
    }
    kx.style.setProperty('--kx', x + 'px');
    kx.style.setProperty('--ky', y + 'px');
    kx.classList.remove('off');
    kx.classList.add('on');
    if (bot) {
      bot.layer.style.zIndex = 141;
      bot.hush();
      bot.emo('happy');
      bot.boost(2.4);
      bot.flyTo(W.innerWidth / 2, W.innerHeight * 0.36, { ms: 560, z: 2.1, arc: 0.1, force: true });
      bot.shock(bot.state.x, bot.state.y, 1.6);
      setTimeout(function () {
        bot.spin(2);
      }, 260);
    }
    /* open inside the click's time window, while the curtain is closed */
    setTimeout(function () {
      openTab(url);
      setTimeout(function () {
        kx.classList.add('off');
        setTimeout(function () {
          kx.classList.remove('on', 'off');
          opening = false;
          if (bot) {
            bot.layer.style.zIndex = 64;
            bot.emo('idle');
            settle();
          }
        }, 480);
      }, 260);
    }, 760);
  }
  W.BHOpenKisan = launch;
  D.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-kisan-open]');
    if (!a) return;
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button)
      return; /* the browser's own new-tab keys still work */
    e.preventDefault();
    var r = a.getBoundingClientRect();
    launch(
      a.getAttribute('data-kisan-open'),
      e.clientX || r.left + r.width / 2,
      e.clientY || r.top + r.height / 2
    );
  });

  /* ------------------------------------------------ the flying bot */
  if (!W.BHBot) return;
  var last = 0,
    typedAt = 0,
    timer = 0,
    turn = 0,
    docked = false,
    cur = '',
    S;
  var pad = D.getElementById('klDock'),
    hero = D.querySelector('.kl-hero');
  function busyPage() {
    return (
      !!D.querySelector('.bh-modal.on') ||
      (D.getElementById('seq') &&
        getComputedStyle(D.getElementById('seq')).display !== 'none' &&
        D.getElementById('seq').classList.contains('on'))
    );
  }
  function padSeen() {
    if (!hero) return false;
    var r = hero.getBoundingClientRect();
    return r.top < innerHeight * 0.62 && r.bottom > innerHeight * 0.42;
  }
  function padAt() {
    var r = pad.getBoundingClientRect();
    return {
      x: r.left,
      y: r.top,
      z: Math.min(1.7, Math.min(hero.offsetWidth * 0.34, hero.offsetHeight * 0.32) / S.w)
    };
  }
  function docks() {
    var a = bot.area(),
      H = innerHeight,
      l = [
        { x: a.r, y: H * 0.36 },
        { x: a.r, y: H * 0.6 },
        { x: a.r, y: a.b - S.h * 0.95 },
        { x: innerWidth * 0.55, y: a.t + 10 }
      ];
    if (innerWidth > 1100) l.push({ x: innerWidth * 0.5, y: a.b - S.h * 0.4 });
    else l.push({ x: a.l, y: H * 0.62 });
    return l;
  }
  function dock() {
    var l = docks(),
      i = turn++ % 3;
    return bot.bestDock(l.slice(i).concat(l.slice(0, i)));
  }
  function arm(ms) {
    clearTimeout(timer);
    timer = setTimeout(brain, ms);
  }
  function settle(cb) {
    if (padSeen()) {
      docked = true;
      bot.flyTo(padAt, { arc: 0.3 }, function () {
        bot.shock(S.x, S.y + S.h * 0.7, 1.3);
        if (cb) cb();
        arm(4200);
      });
      return;
    }
    docked = false;
    var p = dock();
    bot.flyTo(p.x, p.y, {}, function () {
      if (cb) cb();
      arm(3000);
    });
  }
  var TIPS = {
    hero: [
      'wel',
      'Namaste! I am <b>Kisan Bot</b>. Tap me any time to chat.<br><span class="te">నమస్తే! నన్ను అడగండి.</span>'
    ],
    chapters: ['watch', 'This is the story of how VASUDHA reads a field.'],
    work: ['curious', 'Fill in your field here. I will wait on the side.'],
    out: ['happy', 'Your results are in. Want me to explain them? Tap me.'],
    wplan: ['watch', 'Rain, heat and your sowing date, all in one plan.'],
    kisan: ['happy', 'This is my launch pad. Tap to take off!']
  };
  function page(key) {
    if (key === cur || opening || D.body.classList.contains('guided') || greeted()) return;
    cur = key;
    var t = TIPS[key];
    if (!t) return;
    clearTimeout(timer);
    last = Date.now();
    settle(function () {
      bot.seeds(S.x, S.y, 8);
      if (key === 'out') bot.loop(settle);
      else if (key === 'hero') bot.quick('wave', 1600);
    });
    bot.say(t[1], t[0], 4200);
    setTimeout(function () {
      if (!opening && !bot.busy()) bot.emo('idle');
    }, 4400);
  }
  /* the greeting scene has him for a moment */
  function greeted() {
    return D.body.classList.contains('guided-hello');
  }
  W.AppBotRest = function () {
    if (bot && !bot.still()) settle();
  };
  function brain() {
    if (
      opening ||
      greeted() ||
      D.hidden ||
      bot.still() ||
      bot.busy() ||
      busyPage() ||
      D.querySelector('.guided, .guide-ask')
    )
      return arm(1600);
    if (Date.now() - typedAt < 5000) return arm(2200); /* keep quiet while someone types */
    if (docked !== padSeen()) return settle();
    var acts = docked
        ? ['spin', 'wave', 'dance', 'lap', 'eight']
        : ['lap', 'lap', 'lap', 'loop', 'eight', 'spin', 'wave', 'scan'],
      a = acts[Math.floor(Math.random() * acts.length)];
    bot.emo('happy');
    if (a === 'lap')
      return bot.lap({ speed: 500, near: 1.08, far: 0.62 }, function () {
        bot.emo('idle');
        settle();
      });
    if (a === 'loop')
      return bot.loop(function () {
        bot.emo('idle');
        settle();
      });
    if (a === 'eight')
      return bot.eight(function () {
        bot.emo('idle');
        settle();
      });
    if (a === 'spin') {
      bot.spin(2);
      bot.shock(S.x, S.y, 0.8);
    }
    if (a === 'wave') bot.quick('wave', 1700);
    if (a === 'dance') bot.quick('dance', 1900);
    if (a === 'scan') {
      var c = Array.prototype.filter.call(
        D.querySelectorAll('.panel,.crop,.card-lt,.kpis,.bh-panel'),
        function (n) {
          var r = n.getBoundingClientRect();
          return r.width && r.top > 0 && r.bottom < innerHeight;
        }
      );
      if (c.length) {
        bot.emo('curious');
        bot.beam(c[Math.floor(Math.random() * c.length)], 2400);
      }
    }
    setTimeout(function () {
      if (!bot.busy() && !opening) bot.emo('idle');
    }, 2500);
    arm(5200);
  }
  D.addEventListener(
    'input',
    function () {
      typedAt = Date.now();
    },
    true
  );
  D.addEventListener('focusin', function (e) {
    if (e.target.matches && e.target.matches('input,select,textarea')) typedAt = Date.now();
  });

  function boot() {
    bot = W.BHBot.create({
      front: 64,
      sayTop: 10,
      size: function () {
        return Math.max(78, Math.min(128, innerWidth * 0.085));
      },
      area: function (s) {
        return { l: s.w * 0.55, r: innerWidth - s.w * 0.55, t: s.h * 0.62, b: innerHeight - s.h * 0.5 };
      },
      onTap: function () {
        launch('chat', S.x, S.y);
      }
    });
    S = bot.state;
    W.AppBot = bot;
    bot.layer.classList.add('app');
    var y0 = W.pageYOffset || 0;
    W.addEventListener(
      'scroll',
      function () {
        var y = W.pageYOffset || 0,
          d = y - y0;
        y0 = y;
        if (!docked) bot.push(0, -Math.max(-150, Math.min(150, d * 1.5)));
        if (docked && !padSeen() && !bot.busy()) settle();
      },
      { passive: true }
    );
    if (W.MutationObserver) {
      var nav = D.getElementById('bhNav'),
        seen = function () {
          var t = nav && nav.querySelector('.bh-tab.on');
          if (t) page(t.getAttribute('data-go'));
        };
      if (nav)
        new MutationObserver(function () {
          clearTimeout(seen.t);
          seen.t = setTimeout(seen, 260);
        }).observe(nav, { attributes: true, subtree: true, attributeFilter: ['class'] });
    }
    var a = bot.area();
    if (bot.still()) {
      var p = docks()[0];
      bot.start(p.x, p.y);
      return;
    }
    bot.start(-160, innerHeight * 0.7, 0.7);
    bot.emo('happy');
    bot.boost(2);
    bot.lap({ dir: 1, speed: 620 }, function () {
      cur = '';
      var t = D.querySelector('#bhNav .bh-tab.on');
      page(t ? t.getAttribute('data-go') : 'hero');
    });
  }
  /* wait for the opening curtain of the app */
  var tries = 0;
  (function wait() {
    var g = D.getElementById('gate');
    if (g && !g.classList.contains('off') && getComputedStyle(g).display !== 'none' && ++tries < 60)
      return setTimeout(wait, 200);
    setTimeout(boot, 700);
  })();
})();
