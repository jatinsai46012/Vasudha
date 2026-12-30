// District map of the Field page.
// Draws the 28 districts from map/districts.js as raised land in a moving sea,
// tours them while nobody is touching the map, and flies to a district when it is
// picked or when a village is chosen in the search box.
(function () {
  'use strict';

  var svg = document.getElementById('apMap');
  var data = window.AP_DISTRICTS;
  if (!svg || !data) return;

  var NS = 'http://www.w3.org/2000/svg';
  var HOME = [-14, -44, 1090, 926.5];
  var REGION = {
    N: { name: 'North coast', tones: ['#86b35c', '#75a452', '#97bf6b'] },
    C: { name: 'Coastal Andhra', tones: ['#e6bd62', '#d9ab4f', '#eecb7c'] },
    R: { name: 'Rayalaseema', tones: ['#d08350', '#c27343', '#dc9563'] }
  };
  var box = svg.closest('.mapbox');
  var card = document.getElementById('apCard');
  var list = document.getElementById('apList');
  var backBtn = document.getElementById('apBack');
  var placeTag = document.getElementById('mapLabel');

  var view = HOME.slice();
  var hot = -1;
  var zoomed = -1;
  var mark = null;
  var lastTouch = 0;
  var tourAt = 0;
  var onScreen = false;

  function calm() {
    return (
      document.body.classList.contains('rm') || window.Speed.calm.matches
    );
  }

  function make(tag, attrs, parent) {
    var node = document.createElementNS(NS, tag);
    for (var key in attrs) node.setAttribute(key, attrs[key]);
    if (parent) parent.appendChild(node);
    return node;
  }

  /* ---------- drawing ---------- */

  function drawSea(root) {
    var sea = make('g', { class: 'ap-sea' }, root);
    make('rect', { x: -1000, y: -850, width: 3000, height: 2550, fill: 'url(#apSea)' }, sea);
    for (var lon = 77; lon <= 84; lon++) line(sea, lon, 12, lon, 20);
    for (var lat = 13; lat <= 19; lat++) line(sea, 76, lat, 85, lat);
    for (var row = 0; row < 9; row++) {
      var y = 470 + row * 44,
        d = 'M520 ' + y;
      for (var x = 0; x < 8; x++) d += 'q20 -9 40 0t40 0';
      make('path', { class: 'ap-wave', d: d, style: '--w:' + row }, sea);
    }
    [54, 34, 16].forEach(function (width, n) {
      make('path', { class: 'ap-shelf s' + n, d: window.AP_LINES.coast, 'stroke-width': width }, sea);
    });
  }

  function line(parent, lon1, lat1, lon2, lat2) {
    make('line', { class: 'ap-grid', x1: gx(lon1), y1: gy(lat1), x2: gx(lon2), y2: gy(lat2) }, parent);
  }
  function gx(lon) {
    return (lon - 76.757) * 124.937;
  }
  function gy(lat) {
    return 850.16 - (lat - 12.6118) * 129.897;
  }

  function drawLand(root) {
    var cliff = make('g', { class: 'ap-cliff' }, root);
    for (var depth = 9; depth > 0; depth--) {
      make('path', { d: window.AP_LINES.coast, style: '--k:' + depth }, cliff);
    }

    var land = make('g', { id: 'mapDistricts' }, root);
    data.forEach(function (district, i) {
      var tones = REGION[district.region].tones;
      var path = make(
        'path',
        {
          d: district.shape,
          'data-d': i,
          fill: tones[i % 3],
          tabindex: 0,
          role: 'button',
          'aria-label': district.name + ', headquarters ' + district.hq,
          style: '--n:' + order(district)
        },
        land
      );
      path.setAttribute('data-f', tones[i % 3]);
      make('title', {}, path).textContent = district.name;
    });

    make('path', { class: 'ap-mandals', d: window.AP_LINES.mandals }, root);
    make('path', { class: 'ap-river bed', d: window.AP_LINES.rivers }, root);
    make('path', { class: 'ap-river flow', d: window.AP_LINES.rivers }, root);
    make('path', { class: 'ap-coast', d: window.AP_LINES.coast, pathLength: 1 }, root);
    make('path', { class: 'ap-shine', d: window.AP_LINES.coast, fill: 'url(#apShine)' }, root);
  }

  // the wave of the entrance runs from Srikakulam down to Chittoor
  function order(district) {
    return Math.round(((1000 - district.centre[0] + district.centre[1]) / 1650) * 27);
  }

  function drawLift(root) {
    var lift = make('g', { id: 'apLift', class: 'ap-lift' }, root);
    for (var depth = 8; depth > 0; depth--) make('path', { class: 'side', style: '--k:' + depth }, lift);
    make('path', { class: 'top' }, lift);
    return lift;
  }

  function drawNames(root) {
    var group = make('g', { id: 'mapLabels', class: 'ap-names' }, root);
    data.forEach(function (district, i) {
      var g = make('g', { 'data-n': i, class: district.side, style: '--n:' + order(district) }, group);
      if (district.side !== 'in') {
        var turn = district.side === 'sea' ? district.at[0] - 14 : district.at[0] + 10;
        make(
          'path',
          {
            class: 'lead',
            d: 'M' + district.hqAt[0] + ' ' + district.hqAt[1] + 'L' + turn + ' ' + (district.at[1] - 5)
          },
          g
        );
      }
      make('circle', { class: 'hq', cx: district.hqAt[0], cy: district.hqAt[1], r: 3.6 }, g);
      var text = make('text', { x: district.at[0], y: district.at[1] }, g);
      text.textContent = district.label;
    });
  }

  function drawCompass(root) {
    var g = make('g', { class: 'ap-compass', transform: 'translate(880 730)' }, root);
    make('circle', { r: 46 }, g);
    make('circle', { r: 38, class: 'tick' }, g);
    var needle = make('g', { class: 'needle' }, g);
    make('path', { d: 'M0 -34L8 0H-8Z', class: 'n' }, needle);
    make('path', { d: 'M0 34L8 0H-8Z', class: 's' }, needle);
    make('text', { y: -54 }, g).textContent = 'N';
    var bar = make('g', { class: 'ap-scale', transform: 'translate(640 780)' }, root);
    make('path', { d: 'M0 -7V0H117V-7M58.5 -5V0' }, bar);
    make('text', { x: 58.5, y: 20 }, bar).textContent = '100 km';
  }

  var root = document.getElementById('apWorld');
  drawSea(root);
  drawLand(root);
  var lift = drawLift(root);
  drawNames(root);
  drawCompass(root);

  /* ---------- camera ---------- */

  function setView(next) {
    view = next;
    svg.setAttribute(
      'viewBox',
      next
        .map(function (n) {
          return n.toFixed(1);
        })
        .join(' ')
    );
    var scale = svg.clientWidth / next[2] || 1;
    var small = svg.clientWidth < 560;
    box.classList.toggle('tiny', small);
    svg.style.setProperty('--px', (1 / scale).toFixed(4));
    var pin = document.getElementById('pinScale');
    if (pin) pin.setAttribute('transform', 'scale(' + ((1 / scale) * 0.72).toFixed(3) + ')');
    if (mark) {
      placeTag.style.left = ((mark.x - next[0]) / next[2]) * 100 + '%';
      placeTag.style.top = ((mark.y - next[1]) / next[3]) * 100 + '%';
    }
  }

  var flight = 0;
  function flyTo(target, ms) {
    cancelAnimationFrame(flight);
    if (calm()) return setView(target);
    var from = view.slice(),
      start = 0;
    flight = requestAnimationFrame(function step(now) {
      if (!start) start = now;
      var t = Math.min(1, (now - start) / ms),
        e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      var rise = Math.sin(Math.PI * t) * 60;
      setView([
        from[0] + (target[0] - from[0]) * e - rise / 2,
        from[1] + (target[1] - from[1]) * e - rise * 0.425,
        from[2] + (target[2] - from[2]) * e + rise,
        from[3] + (target[3] - from[3]) * e + rise * 0.85
      ]);
      if (t < 1) flight = requestAnimationFrame(step);
    });
  }

  function frameOf(district) {
    var b = district.box,
      width = Math.max(b[2] - b[0], (b[3] - b[1]) / 0.85) * 1.9;
    width = Math.max(230, Math.min(620, width));
    return [(b[0] + b[2]) / 2 - width / 2, (b[1] + b[3]) / 2 - width * 0.425, width, width * 0.85];
  }

  /* ---------- showing a district ---------- */

  function villagesIn(i) {
    var places = window.PLACES || [],
      n = 0;
    for (var k = 0; k < places.length; k++) if (places[k].d === i && places[k].k === 'Village') n++;
    return n;
  }

  function show(i) {
    if (i === hot) return;
    hot = i;
    Array.prototype.forEach.call(root.querySelectorAll('.is-hot'), function (n) {
      n.classList.remove('is-hot');
    });
    Array.prototype.forEach.call(list.children, function (n, k) {
      n.classList.toggle('is-hot', k === i);
    });
    lift.classList.remove('up');
    if (i < 0) return;

    var district = data[i];
    var land = root.querySelector('#mapDistricts [data-d="' + i + '"]');
    Array.prototype.forEach.call(lift.children, function (p) {
      p.setAttribute('d', district.shape);
    });
    lift.lastChild.setAttribute('fill', land.getAttribute('fill'));
    void lift.getBoundingClientRect();
    lift.classList.add('up');
    root.querySelector('[data-n="' + i + '"]').classList.add('is-hot');

    card.querySelector('.ap-name').textContent = district.name;
    card.querySelector('.ap-te').textContent = district.te;
    card.querySelector('.ap-hq').textContent = district.hq;
    card.querySelector('.ap-region').textContent = REGION[district.region].name;
    var villages = villagesIn(i);
    card.querySelector('.ap-count').textContent = villages ? villages.toLocaleString('en-IN') : '…';
    card.classList.remove('swap');
    void card.offsetWidth;
    card.classList.add('swap', 'on');
  }

  function centreChip(i) {
    var chip = list.children[i];
    if (chip)
      list.scrollTo({
        left: chip.offsetLeft - list.clientWidth / 2 + chip.offsetWidth / 2,
        behavior: calm() ? 'auto' : 'smooth'
      });
  }

  function pick(i) {
    lastTouch = Date.now();
    show(i);
    centreChip(i);
    zoomed = i;
    box.classList.add('is-near');
    flyTo(frameOf(data[i]), 950);
  }

  function reset() {
    zoomed = -1;
    box.classList.remove('is-near');
    flyTo(HOME, 850);
  }

  /* ---------- input ---------- */

  data.forEach(function (district, i) {
    var item = document.createElement('li');
    var button = document.createElement('button');
    button.type = 'button';
    button.textContent = district.name;
    button.addEventListener('click', function () {
      if (zoomed === i) reset();
      else pick(i);
    });
    item.addEventListener('pointerenter', function (e) {
      if (e.pointerType !== 'touch' && zoomed < 0) {
        lastTouch = Date.now();
        show(i);
      }
    });
    item.appendChild(button);
    list.appendChild(item);
  });

  function districtAt(e) {
    var path = e.target.closest && e.target.closest('#mapDistricts [data-d]');
    return path ? +path.getAttribute('data-d') : -1;
  }
  svg.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    lastTouch = Date.now();
    var r = svg.getBoundingClientRect(),
      x = (e.clientX - r.left) / r.width,
      y = (e.clientY - r.top) / r.height;
    svg.style.setProperty('--ex', ((0.5 - x) * 9).toFixed(1));
    var shine = document.getElementById('apShine');
    shine.setAttribute('cx', (view[0] + x * view[2]).toFixed(0));
    shine.setAttribute('cy', (view[1] + y * view[3]).toFixed(0));
    var i = districtAt(e);
    if (i >= 0 && zoomed < 0) {
      show(i);
    }
  });
  svg.addEventListener('click', function (e) {
    var i = districtAt(e);
    if (i < 0) {
      if (zoomed >= 0) reset();
      return;
    }
    if (i === zoomed) reset();
    else pick(i);
  });
  svg.addEventListener('keydown', function (e) {
    var i = districtAt(e);
    if (i >= 0 && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      pick(i);
    }
    if (e.key === 'Escape' && zoomed >= 0) reset();
  });
  backBtn.addEventListener('click', function () {
    lastTouch = Date.now();
    reset();
  });
  document.getElementById('apFind').addEventListener('click', function () {
    var filter = document.getElementById('dFilter'),
      field = document.getElementById('q');
    if (hot < 0 || !filter) return;
    filter.value = String(hot);
    filter.dispatchEvent(new Event('change', { bubbles: true }));
    window.scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });
    setTimeout(
      function () {
        field.focus({ preventScroll: true });
      },
      calm() ? 0 : 900
    );
  });

  /* ---------- entrance and tour ---------- */

  var touring = 0;
  function tour(now) {
    touring = 0;
    if (
      onScreen &&
      !document.hidden &&
      !calm() &&
      zoomed < 0 &&
      !mark &&
      Date.now() - lastTouch > 5000 &&
      now - tourAt > 2600
    ) {
      tourAt = now;
      var next = (hot + 1) % data.length;
      show(next);
      centreChip(next);
    }
    startTour();
  }
  function startTour() {
    if (onScreen && !touring && !window.Speed.calm.matches) touring = requestAnimationFrame(tour);
  }
  window.addEventListener('speed:change', startTour);
  new IntersectionObserver(
    function (entries) {
      var was = onScreen;
      onScreen = entries[0].isIntersecting;
      if (!onScreen || was) return;
      setView(view);
      if (!box.classList.contains('go')) {
        box.classList.add('go');
        lastTouch = Date.now() - 1200;
        countTo(document.getElementById('apTotal'), data.length);
      }
      startTour();
    },
    { threshold: 0.25 }
  ).observe(box);

  function countTo(node, total) {
    if (calm()) {
      node.textContent = total;
      return;
    }
    var start = 0;
    requestAnimationFrame(function step(now) {
      if (!start) start = now;
      var t = Math.min(1, (now - start) / 2200);
      node.textContent = Math.round(total * (1 - Math.pow(1 - t, 3)));
      if (t < 1) requestAnimationFrame(step);
    });
  }

  window.addEventListener('resize', function () {
    setView(view);
  });
  setView(HOME);
  show(22);

  // used by movePin() when a village is chosen in the search box
  window.APMap = {
    mark: function (x, y, name, district) {
      mark = { x: x, y: y };
      placeTag.textContent = name;
      placeTag.classList.add('on');
      pick(district);
    }
  };
})();
