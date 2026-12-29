// Where the bot flies: beside the form, down in the soil and into the next page.

'use strict';

// Flying kisan bot: hovers on its stage, laps the card, reacts to the form
var sceneEl = $('.scene');
var ROAM = { timer: 0, last: Date.now(), inited: false };
var WAKE_MS = 32000;
var QUIET_MS = 5200;
var IDLE_LINES = [
  'Engines warm. Take your time with the form.',
  'I will keep an eye on the sky for you.',
  'Good soil, good season, good plan. That is VASUDHA.',
  'One quick lap around the field!'
];
function mobileView() {
  return window.innerWidth <= 960;
}
function quick(c, ms) {
  if (FLY) FLY.quick(c, ms);
}
/* the hover point is read every frame, so the bot follows its stage while the page scrolls */
function stagePoint(fx, fy) {
  return function () {
    var r = sceneEl.getBoundingClientRect(),
      s = FLY.state,
      w = s.w * 0.5,
      bh = bubble ? bubble.offsetHeight : 44;
    var top = r.top + bh + s.h * 0.5 + 12,
      low = r.bottom - s.h * (mobileView() ? 0.62 : 0.74);
    if (low < top) low = top;
    return {
      x: Math.min(r.right - w * 0.8, Math.max(r.left + w * 0.8, r.left + r.width * fx)),
      y: top + (low - top) * fy
    };
  };
}
function home(cb) {
  if (under >= 0) return;
  FLY.flyTo(stagePoint(0.5, 0.62), {}, function () {
    ROAM.last = Math.max(ROAM.last, Date.now() - WAKE_MS + 9000);
    if (cb) cb();
  });
}
function shiftBubble() {
  if (FLY) placeBubble(FLY.state);
}
function placeBubble(s) {
  if (!sceneEl || !bubble || !s.on) return;
  var bw = bubble.offsetWidth,
    bh = bubble.offsetHeight,
    vw = window.innerWidth || 360,
    sr = sceneEl.getBoundingClientRect();
  var away =
    s.back ||
    s.z < 0.8 ||
    s.x < sr.left - 40 ||
    s.x > sr.right + 40 ||
    s.y < sr.top - 30 ||
    s.y > sr.bottom + 60;
  bubble.style.opacity = away && !success ? '0' : '';
  var cx = s.x - sr.left,
    minC = 8 - sr.left + bw / 2,
    maxC = vw - 8 - sr.left - bw / 2;
  var want = maxC < minC ? (minC + maxC) / 2 : Math.min(maxC, Math.max(minC, cx)),
    bx = want - bw / 2;
  var by = Math.max(-2, s.y - sr.top - s.h * s.z * 0.5 - bh - (mobileView() ? 2 : 8));
  bubble.style.translate = bx.toFixed(1) + 'px ' + by.toFixed(1) + 'px';
  bubble.style.setProperty('--ar', (cx - bx).toFixed(1) + 'px');
}
function armBrain(ms) {
  clearTimeout(ROAM.timer);
  ROAM.timer = setTimeout(brain, ms == null ? 3000 : ms);
}
function approach(el) {
  if (!FLY || !el || reduce || success || going) return;
  if (mobileView()) {
    FLY.boost(0.8);
    return;
  }
  /* fly down to the field that is being filled in */
  FLY.flyTo(
    function () {
      var r = el.getBoundingClientRect(),
        sr = sceneEl.getBoundingClientRect(),
        s = FLY.state;
      return {
        x: sr.right - s.w * 0.42,
        y: Math.min(window.innerHeight - s.h * 0.72, Math.max(s.h * 0.55 + 74, r.top + r.height / 2))
      };
    },
    { speed: 760 }
  );
}
function noteInput() {
  ROAM.last = Date.now();
  if (buddy && buddy.getAttribute('data-emo') === 'sleep') wake();
}
function wake() {
  if (!buddy || success || going) return;
  if (buddy.getAttribute('data-emo') === 'sleep') {
    quick('jump', 750);
    if (FLY) FLY.boost(1.4);
    setEmo('watch', 'Oh! I am awake. Go on...', '');
  }
}
function readyCheer() {
  ROAM.last = Date.now();
  quick('dance', 1700);
  if (FLY && !reduce) {
    FLY.shock(FLY.state.x, FLY.state.y, 1.2);
    FLY.seeds(FLY.state.x, FLY.state.y, 18);
  }
  setEmo(
    'strong',
    mode === 'login'
      ? 'All set! Press <b>Sign in</b> and off we go!'
      : 'All five ready! Press <b>Create account</b> and off we go!',
    'listen'
  );
  armBrain(4200);
}
function runAct(a) {
  if (a === 'lap') {
    setEmo('happy', IDLE_LINES[Math.floor(Math.random() * IDLE_LINES.length)], '');
    FLY.lap({ speed: 560, near: 0.92, far: 0.55 }, function () {
      setEmo('idle', null, '');
      home(function () {
        armBrain(4200);
      });
    });
    return;
  }
  if (a === 'loop') {
    setEmo('happy', 'Watch this!', 'listen');
    FLY.loop(function () {
      home(function () {
        armBrain(4200);
      });
    });
    return;
  }
  if (a === 'eight') {
    setEmo('watch', 'Testing the side engines...', '');
    FLY.eight(function () {
      home(function () {
        armBrain(4000);
      });
    });
    return;
  }
  if (a === 'spin') {
    setEmo('happy', 'Wheee!', 'listen');
    FLY.spin(2);
    FLY.shock(FLY.state.x, FLY.state.y, 0.9);
  }
  if (a === 'wave') {
    quick('wave', 1700);
    setEmo('happy', 'Hello! I am right here if you need me.', 'listen');
  }
  if (a === 'dance') {
    quick('dance', 1900);
    setEmo('happy', 'A tiny harvest dance, just for luck.', 'listen');
  }
  if (a === 'scan') {
    setEmo('curious', 'Scanning the form... all safe and sound.', '');
    FLY.beam(card, 2400);
  }
  armBrain(4800);
}
var under = -1; // soil layer being read below the form, -1 = at the form
function brain() {
  if (!FLY || !sceneEl || success || going || under >= 0) return;
  if (document.hidden || reduce || FLY.busy()) {
    armBrain(2500);
    return;
  }
  var t = Date.now();
  // While someone is typing (or just after), the robot only reacts. No random acts.
  if (active || t - ROAM.last < QUIET_MS) {
    armBrain(1600);
    return;
  }
  if (buddy.getAttribute('data-emo') === 'sleep') {
    armBrain(2500);
    return;
  }
  if (t - ROAM.last > WAKE_MS) {
    setEmo('sleep', 'Zzz... move the mouse and I will wake up.', '');
    armBrain(3000);
    return;
  }
  var acts = mobileView()
    ? ['loop', 'spin', 'wave', 'scan', 'dance', 'eight']
    : ['lap', 'lap', 'lap', 'loop', 'eight', 'wave', 'scan', 'spin', 'dance'];
  runAct(acts[Math.floor(Math.random() * acts.length)]);
}
function botTap() {
  ROAM.last = Date.now();
  if (success || going) return;
  if (buddy.getAttribute('data-emo') === 'sleep') {
    wake();
    return;
  }
  if (active === fPass) {
    quick('dance', 800);
    setEmo('peek', 'Hehe, that tickles! I am still not peeking at your password.', 'secret');
    return;
  }
  FLY.shock(FLY.state.x, FLY.state.y, 1.3);
  FLY.seeds(FLY.state.x, FLY.state.y, 18);
  quick('wave', 1300);
  setEmo('happy', 'High five! Beep boop!', 'listen');
  setTimeout(function () {
    FLY.loop(function () {
      home();
    });
  }, 420);
}
/* below the form the bot digs along: it hovers beside the card being read */
var DIG_LINES = [
  'Down we go! Mind the worms.',
  'So many roots. Your reports live here.',
  'It is dark here. Hold the light!',
  'Water! Every seed needs this.'
];
window.addEventListener('bh:below', function (e) {
  under = e.detail.layer;
  if (!FLY || reduce || success || going) return;
  clearTimeout(ROAM.timer);
  if (under < 0) {
    FLY.hush();
    home(function () {
      armBrain(3000);
    });
    return;
  }
  if (bubble) bubble.style.opacity = '0';
  var stop = e.detail.stop,
    wide = stop.firstElementChild.offsetWidth,
    layer = under;
  FLY.flyTo(
    function () {
      var r = stop.getBoundingClientRect(),
        s = FLY.state,
        W = window.innerWidth,
        H = window.innerHeight,
        edge = W * 0.06 + wide + s.w * 0.85;
      if (W < 860) return { x: W - s.w * 0.6, y: s.h * 0.9 + 60 };
      var x = layer === 3 ? W / 2 + wide / 2 + s.w * 0.8 : layer === 1 ? W - edge : edge;
      return {
        x: Math.min(W - s.w * 0.6, x),
        y: Math.max(s.h * 0.75, Math.min(H - s.h * 0.75, r.top + r.height * 0.5))
      };
    },
    { arc: 0.3, force: true }
  );
  FLY.emo(['happy', 'curious', 'wow', 'star'][under]);
  FLY.say(DIG_LINES[under], ['happy', 'curious', 'wow', 'star'][under], 2600);
});
/* the bot in the page films: it flies above the film layer */
function leadTheWay(x, y) {
  if (!FLY || reduce) return;
  clearTimeout(ROAM.timer);
  FLY.hush();
  FLY.layer.style.zIndex = 100001;
  FLY.emo('happy');
  FLY.boost(3);
  FLY.shock(FLY.state.x, FLY.state.y, 1.8);
  FLY.flyTo(x, y - 50, { ms: 460, z: 1.6, arc: 0.4, force: true }, function () {
    FLY.spin(1);
    FLY.flyTo(x, y, { ms: 420, z: 0.06, arc: 0, force: true });
  });
}
function watchSeed() {
  if (!FLY || reduce) return;
  var W = window.innerWidth,
    H = window.innerHeight,
    side = Math.max(104, Math.min(W * 0.21, 300));
  clearTimeout(ROAM.timer);
  FLY.layer.style.zIndex = 100001;
  FLY.boost(3);
  FLY.shock(FLY.state.x, FLY.state.y, 2);
  FLY.flyTo(W / 2 - side, H * 0.3, { ms: 900, arc: 0.4, z: 1, force: true }, function () {
    FLY.emo('wow');
  });
  setTimeout(function () {
    FLY.hush();
    FLY.emo('star');
  }, 1500);
  setTimeout(function () {
    FLY.emo('happy');
    FLY.quick('jump', 700);
    FLY.flyTo(W / 2, H * 0.5, { ms: 560, arc: 0.2, z: 1.9, force: true }, function () {
      FLY.spin(1);
      FLY.flyTo(W / 2, -FLY.state.h * 2, { ms: 420, arc: 0, z: 2.3, force: true });
    });
  }, 2250);
}
/* signed in: engines to full, a loop, then straight up */
function blastOff() {
  if (!FLY || reduce) return;
  clearTimeout(ROAM.timer);
  FLY.layer.style.zIndex = 160;
  FLY.boost(3);
  FLY.shock(FLY.state.x, FLY.state.y, 2);
  FLY.seeds(FLY.state.x, FLY.state.y, 30);
  FLY.flyTo(
    window.innerWidth / 2,
    window.innerHeight * 0.62,
    { ms: 520, z: 1.25, arc: 0.5, force: true },
    function () {
      FLY.spin(1);
      FLY.flyTo(window.innerWidth / 2, -FLY.state.h, { ms: 620, arc: 0 });
    }
  );
}
[fName, fPlace, fEmail, fPhone, fPass].forEach(function (el) {
  on(el, 'focus', function () {
    approach(el);
  });
});
[fName, fPlace, fEmail, fPhone, fPass].forEach(function (el) {
  on(el, 'blur', function () {
    setTimeout(function () {
      if (FLY && !active && !success && !going) home();
    }, 260);
  });
});
['pointerdown', 'pointermove'].forEach(function (ev) {
  on(
    document,
    ev,
    function () {
      if (ev === 'pointerdown') ROAM.last = Date.now();
      if (buddy && buddy.getAttribute('data-emo') === 'sleep') {
        ROAM.last = Date.now();
        wake();
      }
    },
    { passive: true }
  );
});
function roamHome() {
  if (!FLY || !sceneEl) return;
  ROAM.inited = true;
  ROAM.last = Date.now();
  var p = stagePoint(0.5, 0.62)();
  if (reduce) {
    FLY.start(p.x, p.y);
    FLY.hover(stagePoint(0.5, 0.62));
    return;
  }
  FLY.start(p.x, window.innerHeight + 260, 1);
  FLY.boost(2.4);
  FLY.flyTo(stagePoint(0.5, 0.62), { ms: 1100, arc: 0 }, function () {
    FLY.shock(FLY.state.x, FLY.state.y + FLY.state.h * 0.6, 1.4);
    FLY.seeds(FLY.state.x, FLY.state.y, 14);
    quick('wave', 1600);
    armBrain(4200);
  });
}
setTimeout(function () {
  if (!ROAM.inited) roamHome();
}, 350);
