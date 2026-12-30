// How the notifications tab opens: the bell drops out of the dark, swings and strikes,
// the title is shaken awake, the lanterns rise and Kisan Bot flies in with the news.
(function () {
  'use strict';

  var body = document.body;
  var bell = document.getElementById('npBell'),
    hang = document.querySelector('.np-hang'),
    clapper = document.querySelector('.np-clapper'),
    motion = document.getElementById('npMotion');
  var bot = null,
    checking = false;

  function still() {
    return body.classList.contains('rm') || window.Speed.calm.matches;
  }
  function telugu() {
    return body.classList.contains('lang-te');
  }
  function wait(ms, fn) {
    setTimeout(fn, ms);
  }

  // ------------------------------------------------ settings shared with the app
  try {
    if (localStorage.getItem('bh_motion') === 'off') body.classList.add('rm');
  } catch (e) {
    /* storage can be blocked */
  }
  function language(code) {
    body.classList.toggle('lang-te', code === 'te');
    body.classList.toggle('lang-en', code !== 'te');
    document.documentElement.lang = code;
    document.querySelectorAll('.np-lang button').forEach(function (button) {
      var on = button.getAttribute('data-lang') === code;
      button.classList.toggle('on', on);
      button.setAttribute('aria-pressed', String(on));
    });
    try {
      localStorage.setItem('bh_lang', code);
    } catch (e) {
      /* storage can be blocked */
    }
    window.Notices.render();
  }
  var saved = 'en';
  try {
    saved = localStorage.getItem('bh_lang') || 'en';
  } catch (e) {
    /* storage can be blocked */
  }
  language(saved);
  document.querySelectorAll('.np-lang button').forEach(function (button) {
    button.addEventListener('click', function () {
      language(button.getAttribute('data-lang'));
    });
  });
  function labelMotion() {
    var off = body.classList.contains('rm');
    motion.textContent = off ? 'Motion off' : 'Motion on';
    motion.setAttribute('aria-pressed', String(off));
  }
  motion.addEventListener('click', function () {
    var off = body.classList.toggle('rm');
    try {
      localStorage.setItem('bh_motion', off ? 'off' : 'on');
    } catch (e) {
      /* storage can be blocked */
    }
    labelMotion();
    if (off) hang.style.transform = '';
    window.Lanterns.restart();
  });
  labelMotion();
  window.addEventListener('speed:change', function () {
    if (window.Speed.level !== 'light') {
      var saved = null;
      try {
        saved = localStorage.getItem('bh_motion');
      } catch (e) {
        /* storage can be blocked */
      }
      body.classList.toggle('rm', saved === 'off');
    }
    labelMotion();
    if (still()) hang.style.transform = '';
    else window.Lanterns.restart();
  });

  // ------------------------------------------------ the bell hangs on a real pendulum
  var swing = { a: 0, v: 0, c: 0, cv: 0, on: false, last: 0 };
  function sway(now) {
    var dt = Math.min(0.033, (now - swing.last) / 1000 || 0.016);
    swing.last = now;
    swing.v += (-swing.a * 30 - swing.v * 0.95) * dt;
    swing.a += swing.v * dt;
    swing.cv += (-(swing.c + swing.a * 1.3) * 46 - swing.cv * 1.1) * dt;
    swing.c += swing.cv * dt;
    hang.style.transform = 'rotate(' + swing.a.toFixed(2) + 'deg)';
    clapper.setAttribute('transform', 'rotate(' + swing.c.toFixed(1) + ' 120 150)');
    if (Math.abs(swing.v) + Math.abs(swing.a) + Math.abs(swing.cv) < 0.25) {
      swing.on = false;
      hang.style.transform = '';
      return;
    }
    requestAnimationFrame(sway);
  }
  function push(power) {
    if (still()) return;
    swing.v += power;
    if (swing.on) return;
    swing.on = true;
    swing.last = performance.now();
    requestAnimationFrame(sway);
  }
  function middle() {
    var r = bell.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height * 0.6 };
  }
  function strike(power) {
    var at = middle();
    push(power);
    window.Lanterns.ring(at.x, at.y);
    body.classList.remove('struck');
    void body.offsetWidth;
    body.classList.add('struck');
  }
  bell.addEventListener('pointermove', function (event) {
    if (event.pointerType !== 'touch') push(Math.max(-9, Math.min(9, event.movementX * 0.5)));
  });

  // ------------------------------------------------ ringing it asks the server again
  function tell(text, te, mood) {
    if (bot) bot.say(telugu() ? '<span class="te">' + te + '</span>' : text, mood, 3600);
  }
  bell.addEventListener('click', function () {
    strike(150);
    if (bot && !still()) {
      bot.emo('wow');
      bot.spin(1);
    }
    if (checking) return;
    checking = true;
    window.Notices.load().then(function (fresh) {
      checking = false;
      if (!window.Notices.ready()) return tell('I could not reach VASUDHA.', 'వసుధను చేరలేకపోయాను.', 'sad');
      if (fresh)
        tell(fresh === 1 ? 'One new alert!' : fresh + ' new alerts!', fresh + ' కొత్త అలర్ట్‌లు!', 'happy');
      else tell('Nothing new. All quiet over the fields.', 'కొత్తవి ఏమీ లేవు. అంతా ప్రశాంతంగా ఉంది.', 'watch');
    });
  });
  // coming back to this tab shows what was sent in the meantime
  document.addEventListener('visibilitychange', function () {
    if (document.hidden || !window.Notices.ready() || checking) return;
    window.Notices.load().then(function (fresh) {
      if (fresh) strike(110);
    });
  });

  // ------------------------------------------------ back to the app
  document.querySelectorAll('[data-back]').forEach(function (link) {
    link.addEventListener('click', function (event) {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.button) return;
      event.preventDefault();
      if (!still()) {
        body.classList.add('leave');
        window.Lanterns.rise();
        if (bot) {
          bot.boost(3);
          bot.flyTo(window.innerWidth * 0.8, -160, { ms: 460, z: 0.3, arc: 0.2, force: true });
        }
      }
      wait(still() ? 0 : 430, function () {
        window.close();
        // a tab that was opened by hand may not close itself
        wait(140, function () {
          window.location.href = 'bhoomi.html';
        });
      });
    });
  });

  // ------------------------------------------------ the opening
  function meetBot() {
    if (!window.BHBot) return;
    bot = window.BHBot.create({
      front: 40,
      sayTop: 74,
      size: function () {
        return Math.max(78, Math.min(132, window.innerWidth * 0.088));
      },
      area: function (s) {
        return {
          l: s.w * 0.55,
          r: window.innerWidth - s.w * 0.55,
          t: s.h * 0.7,
          b: window.innerHeight - s.h * 0.5
        };
      },
      onTap: function () {
        bell.click();
      }
    });
  }
  function rest() {
    var stage = document.querySelector('.np-stage').getBoundingClientRect(),
      small = window.innerWidth < 900;
    return small
      ? { x: window.innerWidth - bot.state.w * 0.62, y: window.innerHeight * 0.205 }
      : { x: stage.right - bot.state.w * 0.45, y: window.innerHeight * 0.74 };
  }
  function news() {
    var day = window.Daytime.now(),
      count = window.Notices.total();
    if (!window.Notices.ready()) return;
    tell(
      day.hello +
        '! ' +
        (count
          ? 'Here ' + (count === 1 ? 'is your alert.' : 'are your ' + count + ' alerts.')
          : 'No alerts yet.'),
      day.helloTe + '! ' + (count ? 'ఇవి మీ ' + count + ' అలర్ట్‌లు.' : 'ఇంకా అలర్ట్‌లు లేవు.'),
      'happy'
    );
  }

  function open() {
    var loaded = window.Notices.load();
    meetBot();
    if (still()) {
      body.classList.add('opened', 'show-list');
      if (bot) {
        var place = rest();
        bot.start(place.x, place.y);
      }
      return;
    }
    body.classList.add('opening');
    window.Lanterns.rise();
    // the bell lands at 620 ms and strikes three times
    wait(620, function () {
      strike(170);
      body.classList.add('opened');
    });
    wait(1180, function () {
      strike(-90);
    });
    wait(1000, function () {
      loaded.then(function () {
        body.classList.add('show-list');
      });
    });
    if (bot) {
      bot.start(-160, window.innerHeight * 0.2, 0.4);
      bot.emo('happy');
      bot.boost(2.4);
      wait(900, function () {
        bot.lap({ speed: 760, near: 1.15, far: 0.5, quiet: true }, function () {
          var place = rest();
          bot.flyTo(place.x, place.y, { arc: 0.3 }, function () {
            bot.shock(bot.state.x, bot.state.y, 1.4);
            bot.quick('wave', 1800);
            loaded.then(news);
          });
        });
      });
    }
    wait(2600, function () {
      body.classList.remove('opening');
    });
  }

  window.addEventListener('resize', function () {
    if (!bot || bot.busy()) return;
    var place = rest();
    bot.flyTo(place.x, place.y, {});
  });

  if (window.Daytime.take) window.Daytime.take('bh_hello', 1);
  if (document.fonts && document.fonts.ready)
    Promise.race([
      document.fonts.ready,
      new Promise(function (ok) {
        wait(900, ok);
      })
    ]).then(open);
  else open();
})();
