// The creators' names. A vine grows from badge to badge, a different flower opens around
// each one, and a bee carries the light from name to name. Point at a name and the bee
// comes; tap it and the petals fly.
(function () {
  'use strict';

  var crew = document.querySelector('.cr-crew'),
    canvas = crew && crew.querySelector('.cr-garden');
  if (!canvas) return;
  var g = canvas.getContext('2d'),
    TAU = Math.PI * 2;
  var people = Array.prototype.slice.call(crew.querySelectorAll('.cr-team li'));
  var KINDS = ['marigold', 'lotus', 'hibiscus', 'sunflower', 'chamanthi', 'kaluva'];
  var STAY = 2.5;

  var W, H, ratio;
  var spots = [],
    vine = [],
    leaves = [],
    petals = [],
    trail = [];
  var bee = { x: -60, y: 40, z: 0, at: 0, stay: 0, to: 0, k: 1, fx: 0, fy: 0, called: false };
  var began = 0,
    grown = 0,
    raf = 0,
    last = 0,
    t = 0,
    seen = false;

  function still() {
    return (
      document.body.classList.contains('rm') || window.Speed.calm.matches
    );
  }
  function rnd(a, b) {
    return a + Math.random() * (b - a);
  }
  function smooth(k) {
    k = Math.max(0, Math.min(1, k));
    return k * k * (3 - 2 * k);
  }

  // every letter can move by itself; screen readers still get the whole name
  people.forEach(function (li) {
    var name = li.querySelector('.nm'),
      count = 0;
    var whole = document.createElement('span');
    whole.className = 'sr';
    whole.textContent = name.textContent.replace(/\s+/g, ' ').trim();
    Array.prototype.forEach.call(name.querySelectorAll('.wd i'), function (word) {
      var text = word.textContent;
      word.textContent = '';
      Array.from(text).forEach(function (c) {
        var letter = document.createElement('span');
        letter.className = 'cl';
        letter.style.setProperty('--c', count++);
        letter.textContent = c;
        word.appendChild(letter);
      });
    });
    name.setAttribute('aria-hidden', 'true');
    li.insertBefore(whole, name);
  });

  // ------------------------------------------------ where everything is
  function measure() {
    var box = crew.getBoundingClientRect();
    ratio = Math.min(window.devicePixelRatio || 1, window.Pace && window.Pace.level ? 1 : 1.5);
    W = box.width;
    H = box.height;
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    spots = people.map(function (li, i) {
      var badge = li.querySelector('.mono'),
        x = badge.offsetWidth / 2,
        y = badge.offsetHeight / 2;
      for (var el = badge; el && el !== crew; el = el.offsetParent) {
        x += el.offsetLeft;
        y += el.offsetTop;
      }
      return {
        x: x,
        y: y,
        r: badge.offsetWidth / 2,
        kind: KINDS[i % KINDS.length],
        open: 0,
        spin: rnd(0, TAU),
        turn: 0.16
      };
    });
    // the vine dips under one badge and climbs over the next
    vine = [];
    leaves = [];
    var stops = [];
    spots.forEach(function (s, i) {
      var before = spots[i - 1];
      if (!before || Math.abs(before.y - s.y) > 20) stops.push([[s.x - Math.min(150, s.x + 10), s.y + 6]]);
      stops[stops.length - 1].push([s.x, s.y + (i % 2 ? -1 : 1) * (s.r + 13)]);
      var after = spots[i + 1];
      if (!after || Math.abs(after.y - s.y) > 20)
        stops[stops.length - 1].push([s.x + Math.min(150, W - s.x + 10), s.y + 6]);
    });
    stops.forEach(function (row) {
      for (var n = 0; n < row.length - 1; n++) {
        var a = row[n],
          b = row[n + 1],
          steps = Math.max(6, Math.round((b[0] - a[0]) / 5));
        for (var q = 0; q < steps; q++) {
          var k = q / steps;
          vine.push([
            a[0] + (b[0] - a[0]) * k,
            a[1] + (b[1] - a[1]) * smooth(k) + Math.sin(k * TAU * 1.5) * 4,
            n === 0 && q === 0
          ]);
        }
      }
    });
    vine.forEach(function (p, i) {
      if (i % 5 || !i) return;
      leaves.push({
        i: i,
        x: p[0],
        y: p[1],
        side: leaves.length % 2 ? 1 : -1,
        s: rnd(9, 15),
        a: rnd(0.5, 1),
        tone: leaves.length % 3
      });
    });
    spots.forEach(function (s) {
      var best = 1e9;
      vine.forEach(function (p, i) {
        var d = Math.abs(p[0] - s.x) + Math.abs(p[1] - s.y) * 0.5;
        if (d < best) {
          best = d;
          s.reach = i;
        }
      });
    });
  }

  // ------------------------------------------------ drawing
  function drawVine() {
    var end = Math.floor(vine.length * grown);
    if (end < 2) return;
    g.lineCap = 'round';
    [
      ['rgba(24,44,20,.55)', 5.5, 2],
      ['#6f9c45', 3, 0],
      ['rgba(214,240,150,.75)', 1, -1]
    ].forEach(function (coat) {
      g.strokeStyle = coat[0];
      g.lineWidth = coat[1];
      g.beginPath();
      for (var i = 0; i < end; i++) {
        var p = vine[i];
        if (p[2]) g.moveTo(p[0], p[1] + coat[2]);
        else g.lineTo(p[0], p[1] + coat[2]);
      }
      g.stroke();
    });
    leaves.forEach(function (leaf) {
      var size = smooth((end - leaf.i) / 12) * leaf.s;
      if (size < 0.5) return;
      g.save();
      g.translate(leaf.x, leaf.y);
      g.rotate(
        leaf.side * (leaf.a + 0.5) + Math.sin(t * 1.7 + leaf.i) * 0.12 + (leaf.side < 0 ? 0 : Math.PI * 0.08)
      );
      g.scale(1, leaf.side);
      g.fillStyle = ['#5f9b43', '#8fb056', '#79a84a'][leaf.tone];
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(size * 0.5, -size * 0.62, size * 1.35, 0);
      g.quadraticCurveTo(size * 0.5, size * 0.62, 0, 0);
      g.fill();
      g.strokeStyle = 'rgba(20,40,18,.4)';
      g.lineWidth = 0.8;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(size * 1.1, 0);
      g.stroke();
      g.restore();
    });
  }

  function drawWreath(s, dt, chosen) {
    var F = window.BHFlowers,
      pic = F && F.get(s.kind);
    if (vine.length * grown > s.reach) s.open = Math.min(1, s.open + dt * 0.95);
    s.turn += ((chosen ? 1.5 : 0.16) - s.turn) * Math.min(1, dt * 3);
    s.spin += s.turn * dt;
    s.big = (s.big || 1) + ((chosen ? 1.42 : 1) - (s.big || 1)) * Math.min(1, dt * 6);
    if (!pic || !s.open) return;
    for (var i = 0; i < 7; i++) {
      var o = smooth(s.open * 2.2 - i * 0.17);
      if (o <= 0) continue;
      var a = s.spin + (i / 7) * TAU,
        reach = s.r + 9 + (s.big - 1) * 13,
        size = (i % 2 ? 17 : 23) * s.big * o,
        wide = (size * pic.s) / (pic.r * 2),
        step =
          o < 1
            ? Math.min(pic.open - 1, Math.floor(o * pic.open))
            : pic.open + ((Math.floor(((a % TAU) / TAU) * pic.dirs) + pic.dirs) % pic.dirs);
      g.drawImage(
        pic.img,
        step * pic.s,
        0,
        pic.s,
        pic.s,
        s.x + Math.cos(a) * reach - wide / 2,
        s.y + Math.sin(a) * reach - wide / 2,
        wide,
        wide
      );
    }
  }

  // soft light from above, painted once
  var beam = document.createElement('canvas');
  beam.width = 220;
  beam.height = 280;
  (function () {
    var p = beam.getContext('2d'),
      fall = p.createLinearGradient(0, 0, 0, 280);
    fall.addColorStop(0, 'rgba(255,226,150,0)');
    fall.addColorStop(0.62, 'rgba(255,226,150,.5)');
    fall.addColorStop(1, 'rgba(255,226,150,0)');
    p.filter = 'blur(9px)';
    p.fillStyle = fall;
    p.beginPath();
    p.moveTo(98, 0);
    p.lineTo(122, 0);
    p.lineTo(196, 280);
    p.lineTo(24, 280);
    p.fill();
  })();
  function drawLight(s, k) {
    g.globalAlpha = 0.62 * k;
    g.drawImage(beam, s.x - 110, s.y - 186);
    g.globalAlpha = 1;
  }

  function drawBee(dt) {
    trail.push([bee.x, bee.y]);
    if (trail.length > 46) trail.shift();
    g.fillStyle = '#ffd98a';
    for (var i = 0; i < trail.length; i += 4) {
      g.globalAlpha = (i / trail.length) * 0.75;
      g.beginPath();
      g.arc(trail[i][0], trail[i][1], 1.5, 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
    g.save();
    g.translate(bee.x, bee.y);
    var before = trail[Math.max(0, trail.length - 4)];
    g.scale(bee.x < before[0] - 0.3 ? -1 : 1, 1);
    g.rotate(Math.max(-0.6, Math.min(0.6, (bee.y - before[1]) * 0.06)));
    var beat = 0.35 + Math.abs(Math.sin(t * 46)) * 0.9;
    g.fillStyle = 'rgba(255,255,255,.72)';
    [-0.5, 0.35].forEach(function (lean) {
      g.save();
      g.translate(-1, -5);
      g.rotate(lean - 0.4);
      g.scale(1, beat);
      g.beginPath();
      g.ellipse(0, -7, 4.2, 8, 0, 0, TAU);
      g.fill();
      g.restore();
    });
    g.fillStyle = '#ffc12e';
    g.beginPath();
    g.ellipse(0, 0, 10, 6.6, 0, 0, TAU);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = '#2b1708';
    g.fillRect(-5.5, -8, 3, 16);
    g.fillRect(0, -8, 3, 16);
    g.restore();
    g.fillStyle = '#2b1708';
    g.beginPath();
    g.arc(9.5, -0.8, 4.4, 0, TAU);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(11, -1.9, 1.3, 0, TAU);
    g.fill();
    g.restore();
  }

  function burst(s, count) {
    var F = window.BHFlowers,
      colors = F && F.kinds[s.kind] ? F.kinds[s.kind].c : ['#ffc46b', '#ff9d5c', '#ffd98a'];
    for (var i = 0; i < count; i++) {
      var a = rnd(0, TAU),
        v = rnd(50, 210);
      petals.push({
        x: s.x + Math.cos(a) * s.r,
        y: s.y + Math.sin(a) * s.r,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 70,
        a: a,
        spin: rnd(-6, 6),
        s: rnd(4, 8.5),
        life: rnd(1.1, 2.3),
        color: colors[1 + (i % 2)] || colors[0]
      });
    }
  }
  function drawPetals(dt) {
    petals = petals.filter(function (p) {
      p.life -= dt;
      if (p.life <= 0) return false;
      p.vx *= 1 - dt * 1.5;
      p.vy += (78 - p.vy * 1.1) * dt;
      p.x += p.vx * dt + Math.sin(t * 3 + p.a) * 0.5;
      p.y += p.vy * dt;
      p.a += p.spin * dt;
      g.save();
      g.globalAlpha = Math.min(1, p.life * 1.6);
      g.translate(p.x, p.y);
      g.rotate(p.a);
      g.scale(1, 0.3 + 0.7 * Math.abs(Math.sin(t * 4 + p.spin)));
      g.fillStyle = p.color;
      g.beginPath();
      g.moveTo(-p.s, 0);
      g.quadraticCurveTo(0, -p.s, p.s, 0);
      g.quadraticCurveTo(0, p.s, -p.s, 0);
      g.fill();
      g.restore();
      return true;
    });
  }

  // ------------------------------------------------ the bee's round
  function shine(index) {
    people.forEach(function (li, i) {
      li.classList.toggle('lit', i === index);
    });
    if (index >= 0) burst(spots[index], 9);
  }
  function send(index, called) {
    bee.fx = bee.x;
    bee.fy = bee.y;
    bee.to = index;
    bee.k = 0;
    bee.called = !!called;
    bee.landed = false;
    bee.time = Math.max(0.55, Math.min(1.5, Math.abs(spots[index].x - bee.x) / 260)) * (called ? 0.6 : 1);
  }
  function fly(dt) {
    var s = spots[bee.to];
    if (bee.k < 1) {
      bee.k = Math.min(1, bee.k + dt / bee.time);
      var k = smooth(bee.k),
        lift = Math.sin(k * Math.PI);
      bee.x = bee.fx + (s.x + s.r * 0.72 - bee.fx) * k + Math.sin(k * TAU * 2) * 16 * lift;
      bee.y = bee.fy + (s.y - s.r * 0.9 - bee.fy) * k - lift * 58 + Math.cos(k * TAU * 2) * 13 * lift;
      return;
    }
    if (!bee.landed) {
      bee.landed = true;
      bee.stay = 0;
      shine(bee.to);
    }
    bee.stay += dt;
    bee.x = s.x + s.r * 0.72 + Math.sin(t * 2.6) * 5;
    bee.y = s.y - s.r * 0.9 + Math.sin(t * 5.2) * 3;
    if (bee.stay > STAY && !bee.called) send((bee.to + 1) % spots.length);
  }

  function paint(dt) {
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, W, H);
    var arrived = bee.landed ? smooth(bee.stay * 3) : 0;
    if (arrived) drawLight(spots[bee.to], arrived);
    drawVine();
    spots.forEach(function (s, i) {
      drawWreath(s, dt, bee.landed && i === bee.to);
    });
    drawPetals(dt);
  }
  function frame(now) {
    raf = 0;
    if (!seen || document.hidden || still()) return;
    raf = requestAnimationFrame(frame);
    var gap = now - last;
    if (window.Pace && window.Pace.level && gap < 28) return;
    last = now;
    var dt = Math.min(0.05, gap / 1000);
    t += dt;
    if (now < began) return;
    grown = Math.min(1, grown + dt / 2.8);
    if (grown > 0.35) fly(dt);
    paint(dt);
    if (grown > 0.35) drawBee(dt);
  }
  function start() {
    if (still()) return finished();
    if (raf || !seen || !crew.classList.contains('on')) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  // motion switched off: the garden in full bloom, standing still
  function finished() {
    grown = 1;
    petals = [];
    bee.landed = false;
    shine(-1);
    spots.forEach(function (s) {
      s.open = 1;
      if (window.BHFlowers) window.BHFlowers.bake(s.kind);
    });
    paint(0);
  }
  function replay() {
    grown = 0;
    petals = [];
    trail = [];
    shine(-1);
    measure();
    bee.x = -50;
    bee.y = 60;
    bee.landed = false;
    began = performance.now() + (parseFloat(crew.style.getPropertyValue('--tb')) || 0.2) * 1000 + 700;
    send(0);
    start();
  }

  people.forEach(function (li, i) {
    li.addEventListener('pointerenter', function (event) {
      if (event.pointerType !== 'touch' && grown > 0.35 && (bee.to !== i || !bee.landed)) send(i, true);
      bee.called = true;
    });
    li.addEventListener('pointerleave', function () {
      bee.called = false;
    });
    li.addEventListener('click', function () {
      if (still() || !spots[i]) return;
      burst(spots[i], 46);
      if (bee.to !== i) send(i);
      li.classList.remove('jump');
      void li.offsetWidth;
      li.classList.add('jump');
    });
  });

  measure();
  new IntersectionObserver(
    function (entries) {
      seen = entries[0].isIntersecting;
      start();
    },
    { rootMargin: '-2px' }
  ).observe(crew);
  // the credits are switched on by team.js, and again when the emblem is pressed
  var wasOn = crew.classList.contains('on');
  new MutationObserver(function () {
    var on = crew.classList.contains('on');
    if (on && !wasOn) replay();
    wasOn = on;
  }).observe(crew, { attributes: true, attributeFilter: ['class'] });
  // paint again when motion is switched on or off, not for every other change of the class
  var wasStill = still();
  new MutationObserver(function () {
    if (still() === wasStill) return;
    wasStill = still();
    start();
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', start);
  var wide = 0;
  new ResizeObserver(function () {
    if (Math.abs(crew.offsetWidth - wide) < 2) return;
    wide = crew.offsetWidth;
    var open = spots.map(function (s) {
      return s.open;
    });
    measure();
    spots.forEach(function (s, i) {
      s.open = open[i];
    });
    if (still()) finished();
  }).observe(crew);
})();
