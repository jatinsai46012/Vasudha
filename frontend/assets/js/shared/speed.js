// The Speed option: makes VASUDHA run smoothly on every phone and laptop.
//
//   Speed.choice   'auto' | 'light' | 'full'      what the person picked, saved on this device
//   Speed.level    'light' | 'balanced' | 'full'  what is running now
//   Speed.calm     like matchMedia('(prefers-reduced-motion: reduce)'), and also true in Light
//   Speed.set(choice), Speed.open()
//
// Light      no moving backgrounds, no blur, no video. Every feature still works.
// Balanced   the animations stay, with simpler drawing. Auto uses it for phones and mid-range laptops.
// Full       every animation.
//
// Auto starts from what the browser tells about the device, then watches the real frame
// rate and steps down when the device cannot keep up. 'speed:change' is sent on window
// after every change. A link that ends in ?speed=light opens the site in Light.
//
// This file runs first in <body>, before anything is painted. Keep it small.
(function () {
  'use strict';
  if (window.Speed) return;

  var KEY = 'vasudha-speed',
    LEARNED = 'vasudha-speed-auto',
    REMEMBER = 7 * 24 * 60 * 60 * 1000; // Auto tries the better level again after a week
  var RANK = { light: 0, balanced: 1, full: 2 };
  var NAMES = { auto: 'Auto', light: 'Light', balanced: 'Balanced', full: 'Full' };
  var root = document.documentElement,
    body = document.body;
  var system = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };

  function read(key) {
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null; /* storage can be blocked */
    }
  }
  function write(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch (e) {
      /* storage can be blocked */
    }
  }

  // ------------------------------------------------------------ what can this device do?
  function guess() {
    var nav = window.navigator,
      net = nav.connection || {},
      cores = nav.hardwareConcurrency || 8,
      memory = nav.deviceMemory || 8;
    if (net.saveData || /2g$/.test(net.effectiveType || '') || cores <= 2 || memory <= 2) return 'light';
    var touch = window.matchMedia && window.matchMedia('(hover: none)').matches;
    var phone = touch && Math.min(window.screen.width, window.screen.height) < 720;
    return phone || cores <= 4 || memory <= 4 ? 'balanced' : 'full';
  }
  function automatic() {
    var level = guess(),
      seen = null;
    try {
      seen = JSON.parse(read(LEARNED) || 'null');
    } catch (e) {
      seen = null;
    }
    if (seen && seen.until > Date.now() && RANK[seen.level] < RANK[level]) return seen.level;
    return level;
  }

  // ------------------------------------------------------------ state
  var watchers = [];
  var Speed = (window.Speed = {
    choice: 'auto',
    level: 'full',
    calm: {
      get matches() {
        return Speed.level === 'light' || system.matches;
      },
      addEventListener: function (name, fn) {
        if (name === 'change') watchers.push(fn);
      },
      addListener: function (fn) {
        watchers.push(fn);
      }
    }
  });

  var asked = /[?&]speed=(auto|light|full)\b/.exec(window.location.search);
  if (asked) {
    write(KEY, asked[1]);
    if (window.history.replaceState) {
      var rest = window.location.search
        .slice(1)
        .split('&')
        .filter(function (part) {
          return part.indexOf('speed=') !== 0;
        })
        .join('&');
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + (rest ? '?' + rest : '') + window.location.hash
      );
    }
  }
  var saved = asked ? asked[1] : read(KEY);
  if (saved === 'light' || saved === 'full') Speed.choice = saved;
  Speed.level = Speed.choice === 'auto' ? automatic() : Speed.choice;

  // The stylesheets already hold a calm version of every page, written for the system
  // setting "reduce motion". Light switches those same rules on.
  var rules = null;
  function collect(list) {
    for (var i = 0; i < list.length; i++) {
      var rule = list[i];
      if (rule.media && /prefers-reduced-motion/.test(rule.media.mediaText))
        rules.push({ media: rule.media, text: rule.media.mediaText });
      if (rule.cssRules && !rule.selectorText) collect(rule.cssRules);
    }
  }
  function calmStyles(on) {
    if (!on && !rules) return;
    if (!rules) {
      rules = [];
      Array.prototype.forEach.call(document.styleSheets, function (sheet) {
        try {
          collect(sheet.cssRules);
        } catch (e) {
          /* a stylesheet from another site cannot be read */
        }
      });
    }
    rules.forEach(function (rule) {
      rule.media.mediaText = on
        ? rule.text
            .replace(/\(prefers-reduced-motion:\s*reduce\)/g, '(min-width: 0px)')
            .replace(/\(prefers-reduced-motion:\s*no-preference\)/g, '(max-width: 0px)')
        : rule.text;
    });
  }

  function apply(was) {
    var light = Speed.level === 'light';
    root.setAttribute('data-speed', Speed.level);
    body.classList.toggle('perf', Speed.level !== 'full');
    if (light) body.classList.add('rm');
    else if (was === 'light') body.classList.remove('rm');
    calmStyles(light);
  }
  function label() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-speed-open]'), function (button) {
      var text = button.querySelector('[data-speed-name]');
      if (text) text.textContent = NAMES[Speed.choice];
    });
  }
  function change(level) {
    var was = Speed.level;
    Speed.level = level;
    if (was !== level) apply(was);
    label();
    paint();
    if (was === level) return;
    watchers.forEach(function (fn) {
      fn({ matches: Speed.calm.matches });
    });
    window.dispatchEvent(new CustomEvent('speed:change', { detail: { level: level, was: was } }));
  }

  Speed.set = function (choice) {
    if (choice !== 'light' && choice !== 'full') choice = 'auto';
    Speed.choice = choice;
    write(KEY, choice);
    if (choice === 'auto') {
      write(LEARNED, null); // look at the device again from the start
      watch();
    }
    change(choice === 'auto' ? automatic() : choice);
  };

  apply();
  if (system.addEventListener)
    system.addEventListener('change', function () {
      watchers.forEach(function (fn) {
        fn({ matches: Speed.calm.matches });
      });
      window.dispatchEvent(
        new CustomEvent('speed:change', { detail: { level: Speed.level, was: Speed.level } })
      );
    });

  // ------------------------------------------------------------ Auto: the real frame rate
  // Counts frames in windows of 0.8 s. One slow window can be anything; several in a row
  // mean that the device cannot keep up.
  var timing = 0;
  function watch() {
    if (timing || Speed.choice !== 'auto') return;
    var start = 0,
      frames = 0,
      slow = 0;
    function count(now) {
      timing = 0;
      if (Speed.choice !== 'auto' || Speed.level === 'light' || system.matches) return;
      timing = requestAnimationFrame(count);
      if (document.hidden || !start) {
        start = document.hidden ? 0 : now;
        frames = 0;
        return;
      }
      frames++;
      var passed = now - start;
      if (passed < 800) return;
      var rate = (frames * 1000) / passed;
      start = now;
      frames = 0;
      if (passed > 3000) return; // the computer was asleep
      if (rate < 20) slow += 2;
      else if (rate < (Speed.level === 'full' ? 45 : 27)) slow += 1;
      else slow = 0;
      if (slow < 3) return;
      slow = 0;
      start = 0;
      lower(rate < 20 ? 'light' : Speed.level === 'full' ? 'balanced' : 'light');
    }
    timing = requestAnimationFrame(count);
  }
  function lower(level) {
    write(LEARNED, JSON.stringify({ level: level, until: Date.now() + REMEMBER }));
    change(level);
    if (level === 'light') note();
  }
  window.addEventListener('load', function () {
    setTimeout(watch, 1000); // the first second is always busy
  });

  // ------------------------------------------------------------ the window
  function make(tag, name, text) {
    var el = document.createElement(tag);
    if (name) el.className = name;
    if (text) el.textContent = text;
    return el;
  }
  var OPTIONS = [
    ['auto', 'Auto', 'Checks this device and picks the smoothest setting.'],
    ['light', 'Light', 'For basic phones and old laptops. No moving backgrounds; every feature works.'],
    ['full', 'Full', 'Every animation. For strong phones and laptops.']
  ];
  var box = null,
    now = null,
    more = null,
    started = Speed.level;

  function build() {
    box = make('dialog', 'speed-box');
    box.setAttribute('aria-labelledby', 'speedTitle');
    var form = make('form');
    form.method = 'dialog';
    var title = make('h2', '', 'Speed');
    title.id = 'speedTitle';
    form.appendChild(title);
    form.appendChild(make('p', 'speed-lead', 'Choose how VASUDHA runs on this device.'));
    OPTIONS.forEach(function (option) {
      var row = make('label', 'speed-row'),
        input = make('input'),
        words = make('span');
      input.type = 'radio';
      input.name = 'speed';
      input.value = option[0];
      input.addEventListener('change', function () {
        Speed.set(option[0]);
      });
      words.appendChild(make('b', '', option[1]));
      words.appendChild(make('small', '', option[2]));
      row.appendChild(input);
      row.appendChild(words);
      form.appendChild(row);
    });
    now = make('p', 'speed-now');
    now.setAttribute('role', 'status');
    form.appendChild(now);
    var foot = make('div', 'speed-foot');
    more = make('button', 'speed-again', 'Reload page');
    more.type = 'button';
    more.addEventListener('click', function () {
      window.location.reload();
    });
    foot.appendChild(more);
    var done = make('button', 'speed-done', 'Done');
    done.type = 'submit';
    if (!box.showModal)
      done.addEventListener('click', function (e) {
        e.preventDefault();
        box.removeAttribute('open');
      });
    foot.appendChild(done);
    form.appendChild(foot);
    box.appendChild(form);
    box.addEventListener('click', function (e) {
      if (e.target === box && box.close) box.close(); // a click beside the window
    });
    document.body.appendChild(box);
  }
  function paint() {
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll('input'), function (input) {
      input.checked = input.value === Speed.choice;
    });
    now.textContent = '';
    now.appendChild(make('span', '', 'Running now:'));
    now.appendChild(document.createTextNode(' '));
    now.appendChild(make('b', '', NAMES[Speed.level]));
    // a page that opened in Light left its effects out; a reload brings all of them back
    var again = started === 'light' && Speed.level !== 'light';
    more.hidden = !again;
    if (again) {
      now.appendChild(document.createTextNode(' '));
      now.appendChild(make('span', '', 'Reload the page to bring back every animation.'));
    }
  }
  Speed.open = function () {
    if (!box) build();
    paint();
    if (box.open) return;
    if (box.showModal) box.showModal();
    else box.setAttribute('open', '');
    var chosen = box.querySelector('input:checked');
    if (chosen) chosen.focus();
  };

  function note() {
    var bar = make('div', 'speed-note');
    bar.setAttribute('role', 'status');
    bar.appendChild(make('span', '', 'Switched to Light so the page stays smooth.'));
    var button = make('button', '', 'Change');
    button.type = 'button';
    button.addEventListener('click', function () {
      bar.remove();
      Speed.open();
    });
    bar.appendChild(button);
    document.body.appendChild(bar);
    setTimeout(function () {
      bar.remove();
    }, 7000);
  }

  document.addEventListener('click', function (e) {
    var button = e.target.closest && e.target.closest('[data-speed-open]');
    if (button) Speed.open();
  });
  document.addEventListener('DOMContentLoaded', label);
})();
