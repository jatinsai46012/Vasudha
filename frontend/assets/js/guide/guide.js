// Guided tour. Kisan Bot flies to each part of the page, lights it up and explains it.
//   Guide.start(steps, { bot, onEnd })
//   step: { target, title, text, mood, act, next }
// It moves on by itself; hovering, focusing or scrolling holds the current step.
(function () {
  'use strict';

  var ui = null,
    steps = [],
    opts = {},
    index = -1,
    bot = null;
  var spot = { x: 0, y: 0, w: 0, h: 0 },
    target = null,
    loop = 0;
  var left = 0,
    total = 0,
    held = false,
    last = 0,
    glide = 0,
    layerHome = '';

  function calm() {
    return (
      document.body.classList.contains('rm') || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }
  function phone() {
    return window.innerWidth < 760;
  }

  function build() {
    ui = document.createElement('div');
    ui.className = 'guide';
    ui.innerHTML =
      '<div class="guide-spot" aria-hidden="true"><i></i><i></i><i></i><i></i></div>' +
      '<div class="guide-card" role="dialog" aria-label="Guided tour">' +
      '<div class="guide-text" aria-live="polite"><h2></h2><p></p></div>' +
      '<div class="guide-bar"><ol></ol><button type="button" class="guide-end">End tour</button>' +
      '<button type="button" class="guide-back">Back</button><button type="button" class="guide-next"><span></span></button></div></div>';
    document.body.appendChild(ui);
    ui.spot = ui.querySelector('.guide-spot');
    ui.card = ui.querySelector('.guide-card');
    ui.heading = ui.querySelector('h2');
    ui.text = ui.querySelector('p');
    ui.dots = ui.querySelector('ol');
    ui.next = ui.querySelector('.guide-next');
    ui.back = ui.querySelector('.guide-back');
    ui.next.addEventListener('click', forward);
    ui.back.addEventListener('click', function () {
      go(index - 1);
    });
    ui.querySelector('.guide-end').addEventListener('click', function () {
      stop(false);
    });
    ['pointerenter', 'focusin'].forEach(function (e) {
      ui.card.addEventListener(e, function () {
        held = true;
      });
    });
    ['pointerleave', 'focusout'].forEach(function (e) {
      ui.card.addEventListener(e, function () {
        held = false;
      });
    });
    steps.forEach(function (s, i) {
      var dot = document.createElement('li'),
        b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', 'Step ' + (i + 1) + ': ' + s.title);
      b.addEventListener('click', function () {
        go(i);
      });
      dot.appendChild(b);
      ui.dots.appendChild(dot);
    });
  }

  // words drop in one after the other
  function write(node, text) {
    node.textContent = '';
    text.split(' ').forEach(function (word, i) {
      var s = document.createElement('span');
      s.textContent = word;
      s.style.setProperty('--n', i);
      node.appendChild(s);
      node.appendChild(document.createTextNode(' '));
    });
  }

  function scrollTo(y, done) {
    cancelAnimationFrame(glide);
    var from = window.pageYOffset,
      limit = document.documentElement.scrollHeight - window.innerHeight,
      to = Math.max(0, Math.min(limit, y)),
      start = 0;
    if (calm() || Math.abs(to - from) < 4) {
      window.scrollTo(0, to);
      done();
      return;
    }
    var ms = Math.min(2100, 750 + Math.abs(to - from) * 0.42);
    glide = requestAnimationFrame(function step(now) {
      if (!start) start = now;
      var k = Math.min(1, (now - start) / ms),
        e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      window.scrollTo({ top: from + (to - from) * e, behavior: 'instant' });
      if (k < 1) glide = requestAnimationFrame(step);
      else done();
    });
  }

  function go(i) {
    if (i < 0) return;
    index = i;
    var step = steps[i];
    target = document.querySelector(step.target);
    total = left = 3600 + step.text.length * 62;
    ui.card.classList.remove('in');
    void ui.card.offsetWidth;
    write(ui.heading, step.title);
    write(ui.text, step.text);
    ui.card.classList.add('in');
    ui.back.disabled = i === 0;
    ui.next.firstChild.textContent = step.next || 'Next';
    Array.prototype.forEach.call(ui.dots.children, function (d, n) {
      d.classList.toggle('on', n === i);
      d.classList.toggle('done', n < i);
    });

    var fixed = getComputedStyle(target).position === 'fixed' || target.closest('.bh-nav');
    ui.card.classList.remove('top');
    ui.classList.add('moving');
    if (bot && !calm()) {
      bot.hush();
      bot.boost(1.6);
      lead();
    }
    if (fixed) arrived(step);
    else travel(step, 0);
  }

  // parts of the page still move while they scroll in, so the aim is checked again on arrival
  function travel(step, tries) {
    var room = window.innerHeight - ui.card.offsetHeight - 50,
      r = target.getBoundingClientRect();
    var y = window.pageYOffset + r.top - Math.max(92, (room - r.height) / 2),
      before = window.pageYOffset;
    scrollTo(y, function () {
      if (!ui || steps[index] !== step) return;
      if (tries < 2 && Math.abs(window.pageYOffset - before) > 40) travel(step, tries + 1);
      else arrived(step);
    });
  }

  // while the page glides, the bot flies ahead of it
  function lead() {
    var side = index % 2 ? 0.2 : 0.8;
    bot.emo('happy');
    bot.flyTo(window.innerWidth * side, window.innerHeight * 0.34, {
      ms: 800,
      arc: 0.5,
      z: 1.1,
      force: true
    });
  }

  function arrived(step) {
    if (!ui) return;
    ui.classList.remove('moving');
    var r = target.getBoundingClientRect(),
      edge = ui.card.getBoundingClientRect().top;
    ui.card.classList.toggle('top', r.top > edge - 90 || (r.height < 160 && r.bottom > edge));
    if (!bot) return;
    var S = bot.state,
      box = frame();
    if (window.VFX && !calm()) {
      window.VFX.burst(box.x, box.y, 12);
      window.VFX.burst(box.x + box.w, box.y + box.h, 12);
    }
    if (window.Cine) window.Cine.streak(box.y + box.h / 2, index % 2 === 0);
    bot.emo(step.mood || 'happy');
    if (calm()) {
      bot.start(beside().x, beside().y);
      return;
    }
    // once round the lit part, then beside the card to talk
    bot.flyTo(
      Math.min(window.innerWidth - S.w * 0.6, box.x + box.w - S.w * 0.2),
      Math.max(S.h * 0.6, box.y + S.h * 0.2),
      { ms: 620, arc: 0.4, z: 1, force: true },
      function () {
        if (!ui) return;
        if (step.act === 'scan') bot.beam(target, 1900);
        else if (step.act) bot.quick(step.act, 1500);
        bot.shock(S.x, S.y, 0.9);
        setTimeout(
          function () {
            if (ui)
              bot.flyTo(
                function () {
                  return beside();
                },
                { arc: 0.3, force: true },
                function () {
                  bot.emo(step.mood || 'talk');
                }
              );
          },
          step.act === 'scan' ? 1700 : 900
        );
      }
    );
  }

  function beside() {
    var S = bot.state;
    if (!ui) return { x: S.x, y: S.y };
    var r = ui.card.getBoundingClientRect();
    if (phone())
      return {
        x: r.right - S.w * 0.55,
        y: ui.card.classList.contains('top') ? r.bottom + S.h * 0.55 : r.top - S.h * 0.42
      };
    return {
      x: Math.max(S.w * 0.6, r.left - S.w * 0.62),
      y: Math.min(window.innerHeight - S.h * 0.62, r.top + r.height * 0.3)
    };
  }

  // the lit rectangle: the target, kept on screen and clear of the card
  function frame() {
    var r = target.getBoundingClientRect(),
      pad = phone() ? 6 : 14,
      high = ui.card.classList.contains('top');
    var floor = high ? window.innerHeight - 8 : ui.card.getBoundingClientRect().top - 14;
    var x = Math.max(8, r.left - pad),
      y = Math.max(8, r.top - pad),
      right = Math.min(window.innerWidth - 8, r.right + pad),
      bottom = Math.min(r.top > floor ? window.innerHeight - 8 : Math.max(y + 60, floor), r.bottom + pad);
    return { x: x, y: y, w: Math.max(40, right - x), h: Math.max(40, bottom - y) };
  }

  function follow(now) {
    if (!ui) return;
    loop = requestAnimationFrame(follow);
    var dt = Math.min(60, now - last || 16),
      box = frame(),
      k = calm() ? 1 : 1 - Math.pow(0.86, dt / 16);
    last = now;
    ['x', 'y', 'w', 'h'].forEach(function (key) {
      spot[key] += (box[key] - spot[key]) * k;
    });
    ui.spot.style.transform = 'translate(' + spot.x.toFixed(1) + 'px,' + spot.y.toFixed(1) + 'px)';
    ui.spot.style.width = spot.w.toFixed(1) + 'px';
    ui.spot.style.height = spot.h.toFixed(1) + 'px';
    if (!held && !document.hidden && !ui.classList.contains('moving') && !steps[index].next) left -= dt;
    ui.next.style.setProperty('--left', Math.max(0, left / total).toFixed(3));
    if (left <= 0) {
      left = total;
      forward();
    }
  }

  function forward() {
    if (index + 1 < steps.length) go(index + 1);
    else stop(true);
  }

  function start(list, options) {
    if (ui) return;
    steps = list.filter(function (s) {
      var e = document.querySelector(s.target);
      return e && e.getClientRects().length;
    });
    if (!steps.length) return;
    opts = options || {};
    bot = opts.bot || null;
    document.body.classList.add('guided');
    build();
    spot = { x: window.innerWidth / 2, y: window.innerHeight / 2, w: 1, h: 1 };
    if (bot) {
      layerHome = bot.layer.style.zIndex;
      bot.layer.style.zIndex = 8450;
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('wheel', hold, { passive: true });
    window.addEventListener('touchmove', hold, { passive: true });
    requestAnimationFrame(function () {
      ui.classList.add('on');
    });
    go(0);
    ui.next.focus({ preventScroll: true });
    held = false;
    loop = requestAnimationFrame(follow);
  }
  function hold() {
    cancelAnimationFrame(glide);
    if (ui) {
      ui.classList.remove('moving');
      left = Math.max(left, total);
    }
  }

  function stop(done) {
    if (!ui) return;
    cancelAnimationFrame(loop);
    cancelAnimationFrame(glide);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('wheel', hold);
    window.removeEventListener('touchmove', hold);
    var old = ui;
    ui = null;
    old.classList.remove('on');
    setTimeout(function () {
      old.remove();
    }, 500);
    document.body.classList.remove('guided');
    if (bot) {
      bot.layer.style.zIndex = layerHome;
      bot.emo('happy');
      if (!calm()) {
        bot.shock(bot.state.x, bot.state.y, 1.4);
        bot.quick('wave', 1500);
      }
    }
    if (opts.onEnd) opts.onEnd(done);
  }

  function onKey(e) {
    if (e.key === 'Escape') stop(false);
    if (e.key === 'ArrowRight') forward();
    if (e.key === 'ArrowLeft') go(index - 1);
  }

  window.Guide = {
    start: start,
    stop: stop,
    running: function () {
      return !!ui;
    }
  };
})();
