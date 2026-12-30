// Kisan Bot's welcome, before the story page.
// He arrives from space, stops in front of the visitor, says namaste, writes VASUDHA
// in the sky with his flame and offers to show the site.
(function () {
  'use strict';

  var html = document.documentElement;
  var stage = document.getElementById('welcome');
  if (!stage) return;
  if (!html.classList.contains('greeting') || !window.StoryBot) {
    if (html.classList.contains('greeting')) {
      html.classList.remove('greeting');
      window.dispatchEvent(new CustomEvent('bh:welcomed', { detail: { tour: false } }));
    }
    stage.remove();
    return;
  }

  var bot = window.StoryBot,
    S = bot.state;
  var sky = window.WelcomeSky(document.getElementById('welcomeSky'));
  var line = document.getElementById('welcomeLine');
  var word = document.getElementById('welcomeWord');
  var ask = document.getElementById('welcomeAsk');
  var letters = [];
  var timers = [];
  var over = false;
  var layerHome = bot.layer.style.zIndex;

  function vw() {
    return window.innerWidth;
  }
  function vh() {
    return window.innerHeight;
  }
  function phone() {
    return vw() < 720;
  }
  function at(ms, fn) {
    timers.push(
      setTimeout(function () {
        if (!over) fn();
      }, ms)
    );
  }

  function speak(big, small, telugu) {
    line.className = 'welcome-line';
    line.textContent = '';
    if (telugu) line.appendChild(piece('span', 'te', telugu, false));
    line.appendChild(piece('b', '', big, true));
    if (small) line.appendChild(piece('span', 'small', small, false));
    void line.offsetWidth;
    line.classList.add('in');
  }
  function piece(tag, name, text, cut) {
    var node = document.createElement(tag);
    if (name) node.className = name;
    if (name === 'te') node.lang = 'te';
    if (!cut) {
      node.textContent = text;
      return node;
    }
    text.split('').forEach(function (c, i) {
      var l = document.createElement('i');
      l.textContent = c === ' ' ? '\u00a0' : c;
      l.style.setProperty('--n', i);
      node.appendChild(l);
    });
    return node;
  }
  function hushLine() {
    line.classList.add('out');
  }

  /* ---------- the scenes ---------- */

  function arrive() {
    bot.layer.style.zIndex = 8400;
    bot.start(vw() * 0.12, vh() * 0.12, 0.05);
    bot.emo('happy');
    bot.boost(3);
    bot.flyTo(vw() * 0.8, vh() * 0.3, { ms: 1250, z: 0.22, arc: 0.5, force: true }, function () {
      bot.flyTo(vw() * 0.5, vh() * 0.5, { ms: 720, z: phone() ? 3 : 4.2, arc: 0.35, force: true }, impact);
    });
  }

  function impact() {
    sky.shake = 26;
    sky.speed = 0.12;
    stage.classList.add('flash');
    bot.spin(1);
    bot.shock(vw() / 2, vh() * 0.5, 3);
    bot.burst(vw() / 2, vh() * 0.5, 70);
    bot.seeds(vw() / 2, vh() * 0.5, 30);
    bot.emo('wow');
    bot.flyTo(vw() * 0.5, vh() * 0.31, { ms: 760, z: phone() ? 1.6 : 1.75, arc: 0, force: true });
    at(900, function () {
      bot.emo('curious');
    });
    at(1500, sayHello);
  }

  function sayHello() {
    bot.emo('wel');
    bot.quick('wave', 2600);
    if (bot.face) {
      try {
        bot.face.say(1500);
      } catch (e) {
        /* older face */
      }
    }
    speak('Namaste!', '', 'నమస్తే');
    at(2100, hushLine);
    at(2450, function () {
      bot.emo('proud');
      bot.quick('jump', 700);
      speak('I am Kisan Bot', 'your flying guide to the fields of Andhra Pradesh');
    });
    at(5000, hushLine);
    at(5200, writeName);
  }

  function writeName() {
    sky.speed = 0.3;
    sky.dawn = 0.55;
    word.classList.add('in');
    var box = word.getBoundingClientRect(),
      high = Math.max(S.h * 0.62, box.top - S.h * 0.16);
    bot.emo('smirk');
    bot.boost(2.4);
    bot.flyTo(box.left - S.w * 0.5, high, { ms: 620, z: 1.05, arc: 0.3, force: true }, function () {
      bot.emo('happy');
      bot.flyTo(
        box.right + S.w * 0.25,
        high,
        { ms: phone() ? 1500 : 2000, z: 1.05, arc: 0.08, force: true },
        named
      );
      (function follow() {
        if (over) return;
        letters.forEach(function (l) {
          if (l.lit) return;
          var r = l.node.getBoundingClientRect();
          if (S.x > r.left + r.width * 0.4) {
            l.lit = true;
            l.node.classList.add('lit');
            sky.ember(r.left + r.width / 2, r.top + r.height * 0.6, 26);
          }
        });
        sky.ember(S.x, S.y + S.h * 0.6, 3);
        if (
          letters.some(function (l) {
            return !l.lit;
          })
        )
          requestAnimationFrame(follow);
      })();
    });
  }

  function named() {
    letters.forEach(function (l) {
      l.lit = true;
      l.node.classList.add('lit');
    });
    sky.dawn = 1;
    sky.speed = 0;
    stage.classList.add('sunrise');
    at(1000, function () {
      if (window.VFX) window.VFX.gust(word, 1500);
    });
    bot.spin(2);
    bot.shock(S.x, S.y, 1.6);
    bot.hearts(3);
    at(500, function () {
      bot.emo('star');
    });
    at(1100, offer);
  }

  function offer() {
    ask.classList.add('in');
    ask.querySelector('button').focus({ preventScroll: true });
    var box = ask.getBoundingClientRect();
    bot.emo('wel');
    bot.flyTo(
      phone() ? vw() * 0.5 : Math.min(vw() - S.w * 0.7, box.right + S.w * 0.55),
      phone() ? Math.max(S.h * 0.7, vh() * 0.2) : box.top + box.height * 0.35,
      { ms: 900, z: phone() ? 1 : 1.25, arc: 0.3, force: true },
      function () {
        bot.quick('wave', 1800);
      }
    );
    at(16000, function () {
      finish(false);
    });
  }

  /* ---------- into the story ---------- */

  function finish(tour) {
    if (over) return;
    over = true;
    timers.forEach(clearTimeout);
    window.removeEventListener('keydown', onKey);
    bot.hush();
    bot.emo('happy');
    bot.boost(3);
    stage.classList.add('leave');
    if (window.Cine) window.Cine.warp(vw() / 2, vh() * 0.5, 1100, true, 8380);
    bot.flyTo(vw() * 0.5, vh() * 0.48, { ms: 520, z: 2.6, arc: 0.2, force: true }, function () {
      bot.spin(1);
      bot.layer.style.zIndex = layerHome;
    });
    html.classList.remove('greeting');
    window.dispatchEvent(new CustomEvent('bh:welcomed', { detail: { tour: tour } }));
    setTimeout(function () {
      sky.stop();
      stage.remove();
    }, 1250);
  }
  function onKey(e) {
    if (e.key === 'Escape') finish(false);
  }

  document.getElementById('welcomeTour').addEventListener('click', function () {
    finish(true);
  });
  document.getElementById('welcomeSkip').addEventListener('click', function () {
    finish(false);
  });
  document.getElementById('welcomeAlone').addEventListener('click', function () {
    finish(false);
  });
  window.addEventListener('keydown', onKey);
  // a device that cannot keep up, or the Light button, goes straight to the story
  document.getElementById('welcomeLight').addEventListener('click', function () {
    window.Speed.set('light');
  });
  window.addEventListener('speed:change', function () {
    if (window.Speed.level === 'light') finish(false);
  });

  letters = Array.prototype.map.call(word.querySelectorAll('.ch'), function (node) {
    return { node: node, lit: false };
  });
  sky.start();
  at(250, arrive);
})();
