// Signing out: the sun goes down over the fields, Kisan Bot waves and flies home,
// the lamp is blown out, and the sign-in page opens out of the dark.
(function () {
  'use strict';

  var LENGTH = 4300;

  function make(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }

  window.Goodbye = {
    // calls done() once, when the scene is over or has been skipped
    play: function (fullName, done) {
      var day = window.Daytime.now(),
        name = window.Daytime.firstName(fullName),
        calm =
          document.body.classList.contains('rm') ||
          window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        over = false,
        bot = window.AppBot;
      var stage = make('div', 'bye' + (calm ? ' calm' : '')),
        canvas = make('canvas'),
        words = make('div', 'bye-words'),
        big = make('b', 'bye-big'),
        text = name ? 'Goodbye, ' + name : 'Goodbye';
      stage.setAttribute('role', 'status');
      canvas.setAttribute('aria-hidden', 'true');
      big.setAttribute('aria-label', text);
      Array.from(text).forEach(function (c, i, all) {
        var l = make('i', '', c === ' ' ? '\u00a0' : c);
        l.setAttribute('aria-hidden', 'true');
        l.style.setProperty('--n', i);
        l.style.setProperty('--out', all.length - i);
        big.appendChild(l);
      });
      var telugu = make('p', 'bye-te', 'మళ్ళీ కలుద్దాం. ' + day.byeTe + '.');
      telugu.lang = 'te';
      words.appendChild(big);
      words.appendChild(telugu);
      var te = window.Daytime.telugu();
      var line = make(
        'p',
        'bye-line',
        te ? 'మీ పొలాల వివరాలు భద్రంగా ఉన్నాయి.' : day.bye + '. Your fields are saved. See you soon.'
      );
      if (te) line.lang = 'te';
      words.appendChild(line);
      stage.appendChild(canvas);
      stage.appendChild(words);
      stage.appendChild(make('div', 'bye-iris'));
      document.body.appendChild(stage);
      var sky = calm ? null : window.DaySky(canvas, day.key, { leaving: true });
      if (sky) sky.start();
      void stage.offsetWidth;
      stage.classList.add('on');

      if (bot && !calm) {
        var W = window.innerWidth,
          H = window.innerHeight;
        bot.layer.style.zIndex = 9100;
        bot.hush();
        bot.emo('sad');
        bot.flyTo(
          W * 0.5,
          H * 0.235,
          { ms: 800, z: W < 720 ? 1.4 : 1.6, arc: 0.35, force: true },
          function () {
            bot.emo('wel');
            bot.quick('wave', 1700);
          }
        );
        setTimeout(function () {
          if (over) return;
          bot.boost(3);
          bot.flyTo(W * 0.8, H * 0.2, { ms: 1500, z: 0.05, arc: 0.6, force: true });
        }, 2750);
      }

      function end() {
        if (over) return;
        over = true;
        clearTimeout(timer);
        window.removeEventListener('keydown', end);
        stage.classList.add('dark');
        setTimeout(
          function () {
            if (sky) sky.stop();
            done();
          },
          calm ? 60 : 420
        );
      }
      var timer = setTimeout(end, calm ? 1300 : LENGTH);
      setTimeout(function () {
        if (over) return;
        stage.addEventListener('pointerdown', end);
        window.addEventListener('keydown', end);
      }, 600);
    }
  };
})();
