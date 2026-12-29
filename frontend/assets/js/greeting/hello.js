// After signing in, a window opens on the sky of this very hour and greets the farmer by name.
// It then folds itself into the profile badge in the menu.
(function () {
  'use strict';

  var note = window.Daytime && window.Daytime.take('bh_hello', 120000);
  if (!note) return;
  var greeting = (window.BHGreeting = { pending: true });
  var day = window.Daytime.now();
  var name = window.Daytime.firstName(note.name);
  var calm =
    document.body.classList.contains('rm') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var closed = false;

  function make(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }
  function letters(tag, className, text, from) {
    var el = make(tag, className);
    el.setAttribute('aria-label', text);
    Array.from(text).forEach(function (c, i) {
      var l = make('i', '', c === ' ' ? '\u00a0' : c);
      l.setAttribute('aria-hidden', 'true');
      l.style.setProperty('--n', from + i);
      el.appendChild(l);
    });
    return el;
  }

  var box = make('div', 'hello hello-' + day.key);
  box.setAttribute('role', 'status');
  var pane = make('div', 'hello-window'),
    canvas = make('canvas'),
    words = make('div', 'hello-words');
  canvas.setAttribute('aria-hidden', 'true');
  var telugu = make('p', 'hello-te', day.helloTe);
  telugu.lang = 'te';
  words.appendChild(telugu);
  words.appendChild(letters('b', 'hello-big', day.hello + ',', 0));
  words.appendChild(letters('b', 'hello-name', name || 'farmer', 8));
  var te = window.Daytime.telugu();
  var today = new Date().toLocaleDateString(te ? 'te-IN' : 'en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long'
  });
  var line = make('p', 'hello-line', (te ? day.lineTe : day.line) + ' ' + today + '.');
  if (te) line.lang = 'te';
  words.appendChild(line);
  pane.appendChild(canvas);
  pane.appendChild(words);
  box.appendChild(pane);

  function finished() {
    box.remove();
    document.body.classList.remove('guided-hello');
    greeting.pending = false;
    window.dispatchEvent(new CustomEvent('bh:greeted'));
    if (window.AppBotRest) window.AppBotRest();
  }

  function close() {
    if (closed) return;
    closed = true;
    window.removeEventListener('keydown', close);
    var badge = document.getElementById('bhAva'),
      to = badge && badge.getBoundingClientRect(),
      from = pane.getBoundingClientRect();
    if (to && to.width && !calm) {
      pane.style.setProperty('--gx', to.left + to.width / 2 - from.left - from.width / 2 + 'px');
      pane.style.setProperty('--gy', to.top + to.height / 2 - from.top - from.height / 2 + 'px');
      setTimeout(function () {
        badge.classList.add('greeted');
        setTimeout(function () {
          badge.classList.remove('greeted');
        }, 1400);
      }, 560);
    }
    box.classList.add('leave');
    setTimeout(
      function () {
        if (sky) sky.stop();
        finished();
      },
      calm ? 200 : 780
    );
  }

  var sky = null;
  function open() {
    document.body.classList.add('guided-hello');
    document.body.appendChild(box);
    if (calm) box.classList.add('calm');
    sky = calm ? null : window.DaySky(canvas, day.key);
    if (sky) sky.start();
    void box.offsetWidth;
    box.classList.add('on');
    box.addEventListener('click', close);
    window.addEventListener('keydown', close);
    setTimeout(close, 5000);
    if (!calm) greetWithBot(0);
  }

  // Kisan Bot flies to the window and waves; he may still be on his first lap
  function greetWithBot(tries) {
    var bot = window.AppBot;
    if (closed) return;
    if (!bot) {
      if (tries < 12)
        setTimeout(function () {
          greetWithBot(tries + 1);
        }, 250);
      return;
    }
    // the finished place of the window, not where its opening animation has it now
    var wide = window.innerWidth > 1040,
      right = (window.innerWidth + pane.offsetWidth) / 2,
      bottom = (window.innerHeight + pane.offsetHeight) / 2;
    bot.layer.style.zIndex = 8500;
    bot.hush();
    bot.emo('wel');
    bot.flyTo(
      wide ? right + 14 : window.innerWidth / 2,
      wide
        ? bottom - bot.state.h * 0.7
        : Math.min(window.innerHeight - bot.state.h * 0.62, bottom + bot.state.h * 0.6),
      { ms: 900, z: wide ? 1.7 : 1.2, arc: 0.4, force: true },
      function () {
        bot.quick('wave', 2200);
        bot.seeds(bot.state.x, bot.state.y, 22);
      }
    );
    window.addEventListener(
      'bh:greeted',
      function () {
        bot.layer.style.zIndex = 64;
        bot.emo('idle');
      },
      { once: true }
    );
  }

  if (window.Voyage && window.Voyage.arriving)
    window.addEventListener('bh:arrived', function () {
      setTimeout(open, 250);
    });
  else
    window.addEventListener('load', function () {
      setTimeout(open, calm ? 500 : 3200);
    });
})();
