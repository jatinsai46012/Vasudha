// Keeps every page smooth without changing any animation.
//
//   Pace.level          0 = full detail ... 3 = lightest. Follows the real frame rate, so
//                       a computer that keeps up always gets the full picture.
//   Pace.lens(canvas)   shrinks an effects canvas to the part of the screen in use
//
// Endless animations are paused while they are off the screen and go on from the same
// place when they come back.
(function () {
  'use strict';
  if (window.Pace) return;

  var body = document.body;
  var STEP = [0, 32, 48, 64]; // milliseconds between two repaints of a drawing, by level
  var CARD = /^(transform|opacity|translate|rotate|scale|transformOrigin|offset|computedOffset|easing|composite)$/;
  var Pace = (window.Pace = { level: 0 });

  // ------------------------------------------------------------ off the screen
  // element -> { seen, moves }: moves are animations that make the browser repaint
  var groups = new Map();
  var eye =
    'IntersectionObserver' in window
      ? new IntersectionObserver(
          function (list) {
            list.forEach(function (entry) {
              var group = groups.get(entry.target);
              if (!group || group.seen === entry.isIntersecting) return;
              group.seen = entry.isIntersecting;
              entry.target.toggleAttribute('data-asleep', !group.seen);
            });
          },
          { rootMargin: '-2px' }
        )
      : null;

  function groupFor(el) {
    var group = groups.get(el);
    if (!group) {
      group = { seen: true, moves: new Set() };
      groups.set(el, group);
      if (eye) eye.observe(el);
    }
    return group;
  }

  // Balanced leaves out the endless decorations (drifting clouds, twinkles, glows): together
  // they cost more than everything else on the page. Kisan Bot and signs of work keep moving.
  var KEEP = '.kb-layer,#welcome,#gate,#seq,#kisan,.guide,.wp-loading,[aria-busy="true"],[role="status"]';
  var extras = [],
    quiet = false;
  function hush(on) {
    if (quiet === on) return;
    quiet = on;
    extras = extras.filter(function (move) {
      return move.effect && move.effect.target && move.effect.target.isConnected;
    });
    extras.forEach(function (move) {
      if (on) move.cancel();
      else move.play();
    });
  }

  function adopt(move) {
    var effect = move.effect,
      el = effect && effect.target;
    if (!el || !(window.CSSAnimation && move instanceof CSSAnimation) || move.__paced) return;
    if (effect.getTiming().iterations !== Infinity) return;
    move.__paced = true;
    if (!el.closest(KEEP)) {
      extras.push(move);
      if (quiet) return move.cancel();
    }
    var drawing = el.ownerSVGElement;
    while (drawing && drawing.ownerSVGElement) drawing = drawing.ownerSVGElement;
    var group = groupFor(drawing || el);
    var cheap = effect.getKeyframes().every(function (frame) {
      return Object.keys(frame).every(function (name) {
        return CARD.test(name);
      });
    });
    if (cheap) return;
    group.moves.add(move);
    if (Pace.level) hold(move);
  }

  // New animations are collected a few times a second, between other work.
  var fresh = true;
  document.addEventListener(
    'animationstart',
    function () {
      fresh = true;
    },
    { capture: true, passive: true }
  );

  // ------------------------------------------------------------ slower computers
  // Glows and running lines repaint their drawing. When the computer falls behind they
  // move in fewer, larger steps; they still cover the same path in the same time.
  function hold(move) {
    move.__at = move.currentTime || 0;
    move.pause();
  }

  function setLevel(level) {
    if (level < Pace.level) lowest = level; // go back up once only, never to and fro
    var was = Pace.level;
    Pace.level = level;
    counted = -40;
    good = 0;
    usual = 16;
    body.setAttribute('data-pace', level);
    groups.forEach(function (group) {
      group.moves.forEach(function (move) {
        if (move.playState === 'idle') return;
        if (level && !was) hold(move);
        else if (!level) move.play();
      });
    });
    window.dispatchEvent(new CustomEvent('pace:level', { detail: level }));
  }

  // ------------------------------------------------------------ the clock
  var last = 0,
    stepped = 0,
    swept = 0,
    usual = 16,
    counted = 0,
    good = 0,
    lowest = 0;

  function measure(gap) {
    if (gap > 250 || document.hidden) return;
    usual += (gap - usual) * 0.05;
    if (++counted < 50) return;
    if (usual > 25 && Pace.level < 3) setLevel(Pace.level + 1);
    else if (usual < 17.6 && Pace.level > lowest) {
      if (++good > 900) setLevel(Pace.level - 1);
    } else good = 0;
  }

  function sweep() {
    groups.forEach(function (group, el) {
      if (!el.isConnected) {
        if (eye) eye.unobserve(el);
        groups.delete(el);
        return;
      }
      group.moves.forEach(function (move) {
        if (move.playState === 'idle') return group.moves.delete(move);
        if (Pace.level && group.seen)
          move.__stop =
            getComputedStyle(move.effect.target, move.effect.pseudoElement).animationPlayState === 'paused';
      });
    });
  }

  var clock = 0;
  function beat(now) {
    clock = requestAnimationFrame(beat);
    if (last) measure(now - last);
    last = now;
    if (now - swept > 700 && now > 1500) {
      swept = now;
      if (fresh) document.getAnimations().forEach(adopt);
      fresh = false;
      sweep();
    }
    var gap = now - stepped;
    if (!Pace.level || gap < STEP[Pace.level] - 4) return;
    stepped = now;
    if (gap > 250) gap = 33;
    groups.forEach(function (group) {
      if (!group.seen) return;
      group.moves.forEach(function (move) {
        if (!move.__stop) move.currentTime = move.__at += gap;
      });
    });
  }

  // ------------------------------------------------------------ small canvases
  // An effects canvas used to cover the whole window for a few sparks. A lens is a
  // canvas just big enough for what was drawn last time, moved to the right spot.
  Pace.lens = function (canvas) {
    var GRID = 256,
      wide = 0,
      high = 0,
      spare = 0,
      shown = true;
    canvas.style.right = canvas.style.bottom = 'auto';
    canvas.style.left = canvas.style.top = '0';
    return {
      x: 0,
      y: 0,
      hide: function () {
        if (shown) canvas.style.display = 'none';
        shown = false;
      },
      // box = [left, top, right, bottom] in page pixels
      aim: function (box, vw, vh, ratio) {
        var pad = 110,
          x0 = Math.max(0, box[0] - pad),
          y0 = Math.max(0, box[1] - pad),
          x1 = Math.min(vw, box[2] + pad),
          y1 = Math.min(vh, box[3] + pad);
        var w = Math.min(vw, Math.ceil(Math.max(64, x1 - x0) / GRID) * GRID),
          h = Math.min(vh, Math.ceil(Math.max(64, y1 - y0) / GRID) * GRID);
        spare = w < wide || h < high ? spare + 1 : 0;
        if (w > wide || h > high || wide > vw || high > vh || spare > 90 || canvas.__ratio !== ratio) {
          wide = spare > 90 ? w : Math.min(vw, Math.max(w, wide));
          high = spare > 90 ? h : Math.min(vh, Math.max(h, high));
          spare = 0;
          canvas.__ratio = ratio;
          canvas.width = Math.round(wide * ratio);
          canvas.height = Math.round(high * ratio);
          canvas.style.width = wide + 'px';
          canvas.style.height = high + 'px';
        }
        this.x = Math.round(Math.max(0, Math.min(vw - wide, (x0 + x1) / 2 - wide / 2)));
        this.y = Math.round(Math.max(0, Math.min(vh - high, (y0 + y1) / 2 - high / 2)));
        canvas.style.transform = 'translate(' + this.x + 'px,' + this.y + 'px)';
        if (!shown) canvas.style.display = '';
        shown = true;
      }
    };
  };

  // ------------------------------------------------------------ the Speed option
  // Balanced never draws finer than level 2. In Light nothing moves, so the clock stops.
  function follow() {
    var mode = window.Speed ? window.Speed.level : 'full';
    if (mode !== 'full' && Pace.level < 2) setLevel(2);
    else if (mode === 'full' && Pace.level) setLevel(0);
    lowest = mode === 'full' ? 0 : 2;
    hush(mode === 'balanced');
    cancelAnimationFrame(clock);
    clock = 0;
    last = 0;
    if (mode !== 'light') clock = requestAnimationFrame(beat);
  }
  window.addEventListener('speed:change', follow);
  follow();
})();
