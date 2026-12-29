// Kisan Bot on the landing page: a flying guide that laps the story
(function () {
  'use strict';
  if (!window.BHBot) return;
  var W = window,
    D = document;
  var bot = BHBot.create({ front: 26, back: 3, sayTop: 70, onTap: tap });
  var S = bot.state,
    timer = 0,
    last = Date.now(),
    cur = '',
    tipUntil = 0,
    ready = false,
    turn = 0;
  var WAKE = 30000;
  W.StoryBot = bot;

  function guided() {
    return D.body.classList.contains('guided') || D.documentElement.classList.contains('greeting');
  }

  function vw() {
    return W.innerWidth;
  }
  function vh() {
    return W.innerHeight;
  }
  /* places to hover, best first: right side, then the corners */
  function docks() {
    var a = bot.area(),
      r = a.r - 34;
    if (vw() < 720)
      return [
        { x: a.r, y: a.b },
        { x: a.l, y: a.b },
        { x: a.r, y: vh() * 0.62 }
      ];
    return [
      { x: r, y: a.b - 6 },
      { x: r, y: vh() * 0.6 },
      { x: r, y: vh() * 0.34 },
      { x: vw() * 0.62, y: a.b - 4 },
      { x: a.l + 6, y: a.b - 4 },
      { x: vw() * 0.5, y: a.t + 18 }
    ];
  }
  function dock() {
    var l = docks(),
      i = turn++ % Math.min(3, l.length);
    return bot.bestDock(l.slice(i).concat(l.slice(0, i)));
  }
  function arm(ms) {
    clearTimeout(timer);
    timer = setTimeout(brain, ms);
  }

  /* what the bot says in each chapter, and the trick it does there */
  var TIPS = {
    s0: [
      'wel',
      'Namaste! I am <b>Kisan Bot</b>, your flying field guide. Scroll and I will show you around.<br><span class="te">నమస్తే! నేను కిసాన్ బాట్.</span>',
      5600,
      'wave'
    ],
    s1: ['sad', 'Farmers decide blind today. That is the problem VASUDHA wants to fix.', 4400],
    s2: ['curious', 'Four readings: soil, sky, water and plot. Watch me scan them all.', 4600, 'scan'],
    s3: ['happy', 'One app, every village, and it speaks Telugu too. My favourite part!', 4400, 'loop'],
    s4: ['watch', 'Look inside the app: ranked crops, calendars and a weather planner.', 4400, 'scan'],
    s5: ['happy', 'Voice search, Telugu and email alerts. I love the alert bell!', 4400, 'dance'],
    s6: ['curious', 'Step by step, this is how VASUDHA thinks.', 4200, 'spin'],
    s7: ['wel', '31,629 villages can use this. One lap is not enough!', 4400, 'eight'],
    sch: ['watch', 'Charts! Numbers make my antenna light up.', 4200, 'scan'],
    s8: ['happy', 'Journey complete! Ready for take-off?', 4600, 'loop']
  };
  var LINES = [
    'Engines warm. Take your time reading.',
    'I will keep an eye on the sky for you.',
    'One seed, one season. Let us plan it well.',
    'One more lap around the field!'
  ];
  function pick(a) {
    return a[Math.floor(Math.random() * a.length)];
  }
  function scanCard() {
    var c = Array.prototype.slice
      .call(D.querySelectorAll('main .card, main .dev, main .fx-stage'))
      .filter(function (e) {
        var r = e.getBoundingClientRect();
        return r.top > 40 && r.bottom < vh() + 60 && r.width;
      });
    if (c.length) {
      bot.emo('curious');
      bot.beam(pick(c), 2400);
    }
  }
  function trick(a) {
    if (a === 'wave') bot.quick('wave', 1700);
    else if (a === 'dance') bot.quick('dance', 1900);
    else if (a === 'spin') {
      bot.spin(2);
      bot.shock(S.x, S.y, 0.8);
    } else if (a === 'scan') scanCard();
    else if (a === 'loop') bot.loop(settle);
    else if (a === 'eight') bot.eight(settle);
  }
  function settle() {
    var p = dock();
    bot.flyTo(p.x, p.y, {}, function () {
      arm(3200);
    });
  }

  var secs = Array.prototype.slice.call(D.querySelectorAll('main > section'));
  function chapter(id) {
    if (id === cur || guided()) return;
    cur = id;
    var t = TIPS[id];
    if (!t) return;
    last = Date.now();
    tipUntil = last + t[2] + 500;
    clearTimeout(timer);
    var p = dock();
    bot.flyTo(p.x, p.y, { arc: 0.34 }, function () {
      if (cur !== id) return;
      bot.seeds(S.x, S.y, 8);
      trick(t[3]);
      arm(t[2]);
    });
    bot.say(t[1], t[0], t[2]);
  }
  var tick = false,
    py = W.pageYOffset || 0;
  function detect() {
    tick = false;
    if (!ready) return;
    var m = vh() * 0.55,
      c = secs[0];
    for (var i = 0; i < secs.length; i++) {
      var r = secs[i].getBoundingClientRect();
      if (r.top <= m && r.bottom >= m) {
        c = secs[i];
        break;
      }
    }
    if (c && c.id) chapter(c.id);
  }
  W.addEventListener(
    'scroll',
    function () {
      var y = W.pageYOffset || 0,
        d = y - py;
      py = y;
      wake();
      if (ready) bot.push(0, -Math.max(-160, Math.min(160, d * 1.6))); /* the scroll wind pushes the bot */
      if (!tick) {
        tick = true;
        requestAnimationFrame(detect);
      }
    },
    { passive: true }
  );

  function lap(line) {
    if (line) bot.say(line, 'happy', 2600);
    else bot.emo('happy');
    bot.lap({ speed: 520 }, function () {
      bot.emo('idle');
      settle();
    });
  }
  function brain() {
    if (!ready || guided()) return arm(1500);
    if (D.hidden || bot.still()) return arm(2500);
    if (Date.now() < tipUntil || bot.busy()) return arm(900);
    if (bot.svg.getAttribute('data-emo') === 'sleep') return arm(2400);
    if (Date.now() - last > WAKE) {
      bot.emo('sleep');
      bot.say('Zzz... move your mouse or scroll and I will take off again.', '', 3000);
      return arm(3000);
    }
    var a = pick(['lap', 'lap', 'lap', 'lap', 'loop', 'eight', 'spin', 'scan', 'wave', 'dance']);
    if (a === 'lap') return lap(Math.random() < 0.55 ? pick(LINES) : '');
    bot.emo(a === 'scan' ? 'curious' : 'happy');
    trick(a);
    if (a !== 'loop' && a !== 'eight')
      setTimeout(function () {
        if (!bot.busy()) bot.emo('idle');
      }, 2400);
    arm(4200);
  }
  function wake() {
    last = Date.now();
    if (ready && bot.svg.getAttribute('data-emo') === 'sleep') {
      bot.quick('jump', 750);
      bot.boost(1.4);
      bot.say('Oh! I am awake. Engines on!', 'watch', 2200);
      arm(2600);
    }
  }
  function tap() {
    last = Date.now();
    if (bot.svg.getAttribute('data-emo') === 'sleep') return wake();
    bot.shock(S.x, S.y, 1.2);
    bot.seeds(S.x, S.y, 16);
    bot.quick('wave', 1300);
    bot.say(pick(['High five! Beep boop!', 'Hold on tight!', 'Watch this one!']), 'happy', 2400);
    setTimeout(function () {
      bot.loop(function () {
        bot.spin(1);
        settle();
      });
    }, 450);
  }
  /* "Open the app": the bot leads the way into the portal */
  W.addEventListener('bh:portal', function (e) {
    if (bot.still() || !ready) return;
    clearTimeout(timer);
    ready = false;
    bot.hush();
    bot.emo('happy');
    bot.boost(3);
    bot.shock(S.x, S.y, 1.8);
    bot.say('Follow me!', 'happy', 900);
    bot.layer.style.zIndex = 100001;
    bot.flyTo(e.detail.x, e.detail.y - 60, { ms: 460, z: 1.7, arc: 0.4, force: true }, function () {
      bot.spin(1);
      bot.burst(S.x, S.y, 30);
      bot.flyTo(e.detail.x, e.detail.y, { ms: 420, z: 0.06, arc: 0, force: true });
    });
  });
  W.addEventListener('pointermove', wake, { passive: true });
  W.addEventListener('pointerdown', wake, { passive: true });
  W.addEventListener('keydown', wake);

  /* take-off: up from below the page, one full lap, then the greeting */
  function takeOff() {
    var a = bot.area(),
      p = docks()[0];
    if (bot.still()) {
      bot.start(p.x, p.y);
      ready = true;
      bot.say(TIPS.s0[1], 'wel', TIPS.s0[2]);
      return;
    }
    bot.start(a.r, vh() + 220, 1.3);
    bot.emo('happy');
    bot.boost(2);
    bot.flyTo(a.r, vh() * 0.52, { ms: 900, arc: 0, z: 1.1 }, function () {
      bot.shock(S.x, S.y + S.h * 0.5, 1.4);
      bot.lap({ dir: -1, speed: 640, quiet: true }, function () {
        ready = true;
        cur = '';
        detect();
        if (!cur) settle();
      });
    });
    setTimeout(function () {
      ready = true;
    }, 9000);
  }
  /* after the welcome scene the bot is already in the air: it only has to find its place */
  if (D.documentElement.classList.contains('greeting'))
    W.addEventListener('bh:welcomed', function (e) {
      setTimeout(function () {
        ready = true;
        cur = '';
        if (!e.detail.tour) detect();
      }, 900);
    });
  else setTimeout(takeOff, bot.still() ? 900 : 2900);
})();
