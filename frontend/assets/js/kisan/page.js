// Kisan Bot page: arrival, tabs, language, and how the bot acts while you chat
(function () {
  'use strict';
  var W = window,
    D = document,
    B = D.body,
    Sky = W.KisanSky || {};
  function $(id) {
    return D.getElementById(id);
  }
  try {
    if (localStorage.getItem('bh_motion') === 'off') B.classList.add('rm');
  } catch (e) {}
  function still() {
    return (
      B.classList.contains('rm') ||
      W.Speed.calm.matches
    );
  }
  function pick(a) {
    return a[Math.floor(Math.random() * a.length)];
  }

  /* ---------------------------------------------------- name in letters */
  var name = $('kisanTitle'),
    n = 0;
  ['Kisan', 'Bot'].forEach(function (t) {
    var s = D.createElement('span');
    s.className = 'fxw';
    s.setAttribute('aria-hidden', 'true');
    t.split('').forEach(function (c) {
      var l = D.createElement('span');
      l.className = 'fxc';
      l.textContent = c;
      l.style.setProperty('--n', n++);
      s.appendChild(l);
    });
    name.appendChild(s);
    name.appendChild(D.createTextNode(' '));
  });

  /* ---------------------------------------------------- status line */
  var WORDS = {
    ready: ['Ready to fly', 'సిద్ధంగా ఉంది'],
    listen: ['Listening', 'వింటోంది'],
    think: ['Thinking', 'ఆలోచిస్తోంది'],
    talk: ['Answering', 'సమాధానం ఇస్తోంది'],
    scan: ['Scanning your soil', 'మీ నేలను స్కాన్ చేస్తోంది'],
    error: ['Something went wrong', 'ఏదో తప్పు జరిగింది'],
    start: ['Starting engines', 'ఇంజిన్లు మొదలవుతున్నాయి']
  };
  var now = 'start';
  function state(s) {
    now = s;
    B.setAttribute('data-s', s);
    var t = $('kpStateT'),
      te = B.classList.contains('lang-te');
    t.textContent = WORDS[s][te ? 1 : 0];
    if (te) t.setAttribute('lang', 'te');
    else t.removeAttribute('lang');
    t.classList.remove('sw');
    void t.offsetWidth;
    t.classList.add('sw');
  }

  /* ---------------------------------------------------- views, language, motion */
  var main = $('kisan'),
    tabs = { chat: $('tabChat'), scan: $('tabScan') },
    panels = { chat: $('kisanChatPanel'), scan: $('kisanScanPanel') },
    view = 'chat';
  function show(v, focus) {
    if (v === view || !panels[v]) return;
    view = v;
    B.setAttribute('data-view', v);
    main.setAttribute('data-view', v);
    B.classList.remove('arrive');
    ['chat', 'scan'].forEach(function (k) {
      var on = k === v;
      tabs[k].setAttribute('aria-selected', on ? 'true' : 'false');
      tabs[k].tabIndex = on ? 0 : -1;
      panels[k].hidden = !on;
      panels[k].classList.toggle('on', on);
      panels[k].classList.remove('flip');
    });
    var p = panels[v];
    p.style.setProperty('--fd', v === 'scan' ? '72deg' : '-72deg');
    void p.offsetWidth;
    p.classList.add('flip');
    if (focus) tabs[v].focus();
    if (v === 'chat') {
      var lg = $('kChatLog');
      lg.scrollTop = lg.scrollHeight;
    }
    if (bot && ready && !still()) {
      bot.emo(v === 'scan' ? 'curious' : 'happy');
      bot.spin(1);
      if (v === 'scan')
        setTimeout(function () {
          if (view === 'scan') bot.beam(D.querySelector('.kp-drop'), 2600);
        }, 650);
      setTimeout(calm, 3200);
    }
  }
  Object.keys(tabs).forEach(function (k) {
    tabs[k].addEventListener('click', function () {
      show(k);
    });
    tabs[k].addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        show(k === 'chat' ? 'scan' : 'chat', true);
      }
    });
  });
  function lang(l) {
    B.classList.toggle('lang-te', l === 'te');
    B.classList.toggle('lang-en', l !== 'te');
    D.documentElement.lang = l;
    Array.prototype.forEach.call(D.querySelectorAll('.kp-lang button'), function (b) {
      var on = b.getAttribute('data-lang') === l;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    try {
      localStorage.setItem('bh_lang', l);
    } catch (e) {}
    if (now !== 'start') state(now);
  }
  Array.prototype.forEach.call(D.querySelectorAll('.kp-lang button'), function (b) {
    b.addEventListener('click', function () {
      lang(b.getAttribute('data-lang'));
    });
  });
  var l0 = 'en';
  try {
    l0 = localStorage.getItem('bh_lang') || 'en';
  } catch (e) {}
  lang(l0 === 'te' ? 'te' : 'en');
  var mo = $('kpMotion');
  function motionLabel() {
    var off = B.classList.contains('rm');
    mo.textContent = off ? 'Motion off' : 'Motion on';
    mo.setAttribute('aria-pressed', off ? 'true' : 'false');
  }
  mo.addEventListener('click', function () {
    var off = B.classList.toggle('rm');
    try {
      localStorage.setItem('bh_motion', off ? 'off' : 'on');
    } catch (e) {}
    motionLabel();
    if (Sky.still) Sky.still(still());
    if (!still()) {
      calm();
    }
  });
  motionLabel();
  W.addEventListener('speed:change', function () {
    if (W.Speed.level !== 'light') {
      var saved = null;
      try {
        saved = localStorage.getItem('bh_motion');
      } catch (e) {}
      B.classList.toggle('rm', saved === 'off');
    }
    motionLabel();
    if (Sky.still) Sky.still(still());
  });

  /* back to the app: this tab was opened by the app, so close it; otherwise go there */
  Array.prototype.forEach.call(D.querySelectorAll('[data-back]'), function (a) {
    a.addEventListener('click', function (e) {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
      e.preventDefault();
      if (!still()) {
        B.classList.add('leave');
        if (Sky.speed) Sky.speed(1);
        if (bot) {
          bot.boost(3);
          bot.flyTo(innerWidth * 0.56, innerHeight * 0.46, { ms: 460, z: 0.1, arc: 0, force: true });
        }
      }
      setTimeout(
        function () {
          W.close();
          setTimeout(function () {
            W.location.href = 'bhoomi.html';
          }, 160);
        },
        still() ? 0 : 500
      );
    });
  });

  /* ---------------------------------------------------- the bot */
  var bot = null,
    S = null,
    ready = false,
    timer = 0,
    typed = 0,
    padEl = $('kpPad'),
    con = D.querySelector('.kp-console'),
    queue = null;
  function phone() {
    return innerWidth <= 900;
  }
  function home() {
    var r = padEl.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height * 0.46 - S.h * 0.72, z: 1 };
  }
  function arm(ms) {
    clearTimeout(timer);
    timer = setTimeout(idle, ms);
  }
  function calm() {
    if (!bot || now === 'think' || now === 'talk' || now === 'scan') return;
    var l = D.activeElement === $('kChatInput') && $('kChatInput').value;
    state(l ? 'listen' : 'ready');
    bot.emo(l ? 'listen' : 'idle');
  }
  function goHome(cb) {
    bot.flyTo(home, { speed: 900 }, function () {
      bot.shock(S.x, S.y + S.h * 0.72, 1.1);
      if (cb) cb();
      arm(6500);
    });
  }
  function ring() {
    var r = con.getBoundingClientRect(),
      m = S.w * 0.18;
    return phone()
      ? { l: S.w * 0.4, r: innerWidth - S.w * 0.4, t: S.h * 0.6, b: innerHeight - S.h * 0.4 }
      : {
          l: r.left - m,
          r: Math.min(innerWidth - S.w * 0.35, r.right + m),
          t: r.top + S.h * 0.1,
          b: r.bottom - S.h * 0.18
        };
  }
  function idle() {
    if (!ready || still() || D.hidden || now !== 'ready' || bot.busy()) return arm(2500);
    if (Date.now() - typed < 6000) return arm(3000);
    var a = pick(['lap', 'lap', 'loop', 'eight', 'spin', 'wave', 'dance', 'scan']);
    bot.emo('happy');
    if (a === 'lap') {
      if (Sky.speed) Sky.speed(0.35);
      return bot.lap({ speed: 620, near: 0.82, far: 0.44 }, function () {
        if (Sky.speed) Sky.speed(0);
        calm();
        goHome();
      });
    }
    if (a === 'loop')
      return bot.loop(function () {
        calm();
        goHome();
      });
    if (a === 'eight')
      return bot.eight(function () {
        calm();
        goHome();
      });
    if (a === 'spin') {
      bot.spin(2);
      bot.shock(S.x, S.y, 0.9);
    }
    if (a === 'wave') {
      bot.quick('wave', 1800);
      bot.say('Ask me anything about your field.', 'happy', 2600);
    }
    if (a === 'dance') bot.quick('dance', 2000);
    if (a === 'scan') {
      bot.emo('curious');
      bot.beam(panels[view], 2600);
    }
    setTimeout(calm, 2700);
    arm(9000);
  }
  /* laps the console until the answer is back */
  function thinkLap() {
    if (now !== 'think' && now !== 'scan') return;
    bot.lap({ force: true, area: ring(), speed: 1150, near: 0.74, far: 0.4, quiet: true, dir: 1 }, thinkLap);
  }

  W.addEventListener('kisan', function (e) {
    var t = e.detail.type;
    if (t === 'send') {
      typed = Date.now();
      state('think');
      if (view !== 'chat') show('chat');
      var b = $('kChatSend');
      b.classList.remove('go');
      void b.offsetWidth;
      b.classList.add('go');
      if (W.VFX) {
        var r = b.getBoundingClientRect();
        W.VFX.burst(r.left + r.width / 2, r.top, 14);
      }
    }
    if (t === 'scan-start') state('scan');
    if (t === 'reply') state('talk');
    if (t === 'error') state('error');
    if (t === 'scan-done') state('ready');
    if (!bot || !ready) {
      if (t === 'reply')
        setTimeout(function () {
          state('ready');
        }, e.detail.ms || 0);
      return;
    }
    if (Sky.mood && !still())
      Sky.mood(
        t === 'send' || t === 'scan-start' ? 'night' : t === 'reply' || t === 'scan-done' ? 'dawn' : ''
      );
    if (W.Cine && t === 'reply') W.Cine.streak(innerHeight * 0.5);
    clearTimeout(timer);
    bot.hush();
    if (t === 'send') {
      if (Sky.speed) Sky.speed(1);
      bot.emo('think');
      bot.shock(S.x, S.y + S.h * 0.5, 1.4);
      if (still()) return;
      bot.boost(2);
      thinkLap();
    }
    if (t === 'scan-start') {
      bot.emo('curious');
      bot.beam(D.querySelector('.kp-drop'), 9000);
      if (Sky.speed) Sky.speed(0.4);
    }
    if (t === 'reply') {
      if (Sky.speed) Sky.speed(0);
      var ms = Math.max(900, e.detail.ms || 0);
      bot.emo('talk');
      bot.flyTo(home, { speed: 1300, force: true }, function () {
        bot.shock(S.x, S.y + S.h * 0.72, 1.5);
        bot.seeds(S.x, S.y, 12);
      });
      setTimeout(function () {
        if (now !== 'talk') return;
        state('ready');
        bot.emo('happy');
        setTimeout(calm, 1300);
        arm(8000);
      }, ms + 500);
    }
    if (t === 'scan-done') {
      if (Sky.speed) Sky.speed(0);
      bot.emo('wel');
      bot.seeds(S.x, S.y, 26);
      bot.say('Scan done. Check each value before you save.', 'wel', 4200);
      if (!still())
        bot.loop(function () {
          goHome();
        });
      setTimeout(calm, 4600);
    }
    if (t === 'error') {
      if (Sky.speed) Sky.speed(0);
      bot.emo('sad');
      goHome(function () {
        bot.quick('shake', 600);
      });
      setTimeout(function () {
        if (now === 'error') {
          state('ready');
          calm();
        }
      }, 4200);
    }
  });
  /* scrolling the chat speeds up the flight and nudges the bot */
  var chatLog = $('kChatLog'),
    lastTop = 0,
    slow = 0;
  function onChatScroll(el) {
    var d = el.scrollTop - lastTop;
    lastTop = el.scrollTop;
    if (still() || now === 'think' || Math.abs(d) < 2) return;
    if (Sky.speed) {
      Sky.speed(Math.min(0.55, Math.abs(d) / 60));
      clearTimeout(slow);
      slow = setTimeout(function () {
        if (now !== 'think' && now !== 'scan') Sky.speed(0);
      }, 180);
    }
    if (bot && ready) bot.push(0, -Math.max(-110, Math.min(110, d * 1.4)));
  }
  chatLog.addEventListener(
    'scroll',
    function () {
      onChatScroll(chatLog);
    },
    { passive: true }
  );
  Array.prototype.forEach.call(D.querySelectorAll('.kp-scroll'), function (el) {
    el.addEventListener(
      'scroll',
      function () {
        onChatScroll(el);
      },
      { passive: true }
    );
  });
  var inp = $('kChatInput');
  inp.addEventListener('input', function () {
    typed = Date.now();
    if (now === 'ready' || now === 'listen') {
      state(inp.value ? 'listen' : 'ready');
      if (bot) {
        bot.emo(inp.value ? 'listen' : 'idle');
        if (S && !still()) {
          var r = inp.getBoundingClientRect();
          S.lookX = r.left + Math.min(r.width - 20, 20 + inp.value.length * 8);
          S.lookY = r.top;
          bot.svg.classList.remove('typing');
          void bot.svg.getBoundingClientRect();
          bot.svg.classList.add('typing');
        }
      }
    }
  });
  inp.addEventListener('blur', function () {
    if (now === 'listen') {
      state('ready');
      if (bot) bot.emo('idle');
    }
  });

  /* a question or view picked in the app: #ask=ph or #scan */
  var hash = W.location.hash || '';
  if (hash === '#scan') queue = { view: 'scan' };
  else if (/^#ask=[a-z]+$/.test(hash)) queue = { ask: hash.slice(5) };
  if (hash && W.history.replaceState) W.history.replaceState(null, '', W.location.pathname);
  var chatReady = false;
  W.addEventListener('kisan', function (e) {
    if (e.detail.type === 'ready') {
      chatReady = true;
      run();
    }
  });
  function run() {
    if (!queue || !chatReady || !ready) return;
    var q = queue;
    queue = null;
    if (q.view) return show(q.view);
    var c = D.querySelector('[data-ask="' + q.ask + '"]');
    if (c) c.click();
  }

  function land() {
    ready = true;
    state('ready');
    if (!phone() && !queue && D.activeElement === B) inp.focus({ preventScroll: true });
    run();
  }
  function step(ms, f) {
    setTimeout(f, ms);
  }

  /* straight after signing in he greets by the clock, otherwise with namaste */
  var hello = 'Namaste!',
    note = W.Daytime && W.Daytime.take('bh_hello', 120000);
  if (note) {
    var safe = D.createElement('b');
    safe.textContent = W.Daytime.firstName(note.name);
    hello = W.Daytime.now().hello + ', ' + safe.outerHTML + '!';
  }

  function arrive() {
    if (W.BHBot) {
      bot = W.BHBot.create({
        front: 20,
        back: 3,
        sayTop: 74,
        size: function () {
          var r = padEl.offsetWidth || 300;
          return phone()
            ? Math.min(100, innerWidth * 0.245, D.querySelector('.kp-bay').offsetHeight * 0.58)
            : Math.max(150, Math.min(250, r * 0.56, innerHeight * 0.29));
        },
        area: function (s) {
          return { l: s.w * 0.36, r: innerWidth - s.w * 0.36, t: s.h * 0.42, b: innerHeight - s.h * 0.4 };
        },
        catchable: function () {
          return now !== 'think' && now !== 'scan' && ready;
        },
        mute: function () {
          return now === 'think' || now === 'talk' || now === 'scan';
        },
        onFrame: function (s) {
          if (Sky.bank) Sky.bank(-s.roll * 0.85);
        },
        onTap: function () {
          if (now === 'think' || now === 'scan') return;
          bot.shock(S.x, S.y, 1.4);
          bot.seeds(S.x, S.y, 18);
          bot.say(pick(['High five! Beep boop!', 'Engines full!', 'Hold on tight!']), 'happy', 2200);
          bot.loop(function () {
            bot.spin(1);
            goHome();
            calm();
          });
        }
      });
      S = bot.state;
    }
    if (!bot || still()) {
      B.classList.add('in-top', 'in-bay', 'in-console');
      if (Sky.still && still()) Sky.still(true);
      if (bot) {
        var h = home();
        bot.start(h.x, h.y);
        bot.hover(home);
      }
      land();
      return;
    }
    /* out of the sun, straight at the camera, one lap round the page, then down on the pad */
    B.classList.add('arrive');
    if (Sky.jump) {
      Sky.jump(1);
      Sky.flash(0.9);
    }
    bot.start(innerWidth * 0.62, innerHeight * 0.46, 0.05);
    bot.emo('happy');
    bot.boost(3);
    var top = phone() ? 1.7 : 2.0;
    bot.flyTo(innerWidth * 0.5, innerHeight * 0.52, { ms: 720, z: top, arc: 0 }, null);
    step(420, function () {
      B.classList.add('in-top');
    });
    step(640, function () {
      bot.spin(2);
      bot.shock(S.x, S.y, 2.2);
      bot.seeds(S.x, S.y, 34);
      bot.burst(S.x, S.y, 40);
      B.classList.add('quake');
      setTimeout(function () {
        B.classList.remove('quake');
      }, 520);
    });
    step(700, function () {
      B.classList.add('in-console');
    });
    step(900, function () {
      B.classList.add('in-bay');
      bot.lap({ speed: 1050, near: 0.95, far: 0.42, quiet: true }, function () {
        if (Sky.speed) Sky.speed(0);
        bot.flyTo(home, { speed: 900 }, function () {
          bot.shock(S.x, S.y + S.h * 0.72, 2);
          bot.seeds(S.x, S.y + S.h * 0.5, 20);
          bot.quick('wave', 1900);
          bot.say(
            B.classList.contains('lang-te')
              ? '<span class="te">నమస్తే! ఏం తెలుసుకోవాలి?</span>'
              : hello + ' What shall we grow?',
            'happy',
            3000
          );
          land();
          setTimeout(calm, 3000);
          arm(9000);
        });
      });
    });
    step(1700, function () {
      if (!ready && !phone() && D.activeElement === B) inp.focus({ preventScroll: true });
    });
    step(2600, function () {
      B.classList.remove('arrive');
    });
    step(9000, function () {
      if (!ready) land();
    });
  }
  B.setAttribute('data-view', 'chat');
  state('start');
  if (D.fonts && D.fonts.ready)
    Promise.race([
      D.fonts.ready,
      new Promise(function (r) {
        setTimeout(r, 500);
      })
    ]).then(arrive);
  else arrive();
})();
