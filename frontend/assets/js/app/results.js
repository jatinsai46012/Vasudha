// Draws the results: key figures, soil, crop cards, plan and warnings.

'use strict';

// Results
function kpi(k, v, u) {
  var d = el('div', 'kpi');
  d.appendChild(el('span', 'k', k));
  var vv = el('span', 'v', v);
  if (u) {
    var sm = el('small', null, u);
    if (/[\u0c00-\u0c7f]/.test(u)) {
      sm.className = 'te';
      sm.setAttribute('lang', 'te');
    }
    vv.appendChild(sm);
  }
  d.appendChild(vv);
  return d;
}
function render(ctx, ranked) {
  var s = SOIL[ctx.soil],
    top = ranked[0];
  $('#oPlace').textContent = ctx.place.n + ', ' + DIST[ctx.place.d];
  $('#oSub').textContent =
    ctx.ac.toFixed(2) +
    ' acres · ' +
    SEASON[ctx.season].n +
    ' (' +
    SEASON[ctx.season].w +
    ') · ' +
    WATER[ctx.water].n +
    ' · ' +
    s.n +
    ' soil. Ranked for ' +
    { income: 'maximum income', safe: 'lowest risk', short: 'short duration', soil: 'soil health' }[
      ctx.goal
    ] +
    '.';

  var k = $('#kpis');
  k.textContent = '';
  k.appendChild(kpi('Best fit', top.c.n, top.c.te));
  k.appendChild(kpi('Fit score', Math.min(98, Math.round(top.s * 100)), '/100'));
  k.appendChild(kpi('Plot', ctx.ac.toFixed(2), 'ac'));
  k.appendChild(kpi('Est. net', '₹' + (net(top.c, ctx.ac) / 1000).toFixed(1) + 'k', '/yr'));
  k.appendChild(
    kpi('Water need', ['', 'Very low', 'Low', 'Moderate', 'High'][Math.round(top.c.w)] || 'Moderate')
  );
  k.appendChild(
    kpi(
      'Duration',
      top.c.dur > 400 ? (top.c.dur / 365).toFixed(1) : top.c.dur,
      top.c.dur > 400 ? 'yrs' : 'days'
    )
  );

  $('#soilName').textContent = '';
  $('#soilName').appendChild(document.createTextNode(s.n + ' '));
  var sn = el('span', 'te', s.te);
  sn.setAttribute('lang', 'te');
  sn.style.fontSize = '.7em';
  sn.style.opacity = '.85';
  $('#soilName').appendChild(sn);
  $('#soilDesc').textContent = s.d;
  var sl = $('#soilSlab');
  sl.textContent = '';
  [
    ['Texture', s.tex],
    ['pH range', s.ph],
    ['Drainage', s.dr],
    ['Water holding', s.whc],
    ['Organic matter', s.om],
    ['Profile depth', s.dep],
    ['Management note', s.care]
  ].forEach(function (r, ri) {
    var d = el('div', ri === 6 ? 'wide' : null);
    d.appendChild(el('span', 'k', r[0]));
    d.appendChild(el('span', 'v', r[1]));
    sl.appendChild(d);
  });

  /* strata tint + roots */
  var tint = {
    0: ['#6b4326', '#4a2c1a', '#2a1a0e'],
    1: ['#c9b489', '#a89468', '#8a7a52'],
    2: ['#3a3630', '#2a2722', '#1b1916'],
    3: ['#9a5a34', '#7d4526', '#5c321a'],
    4: ['#8a4a2a', '#6b381f', '#4a2614'],
    5: ['#a8502a', '#83391c', '#5e2712'],
    6: ['#6b4a30', '#4a3422', '#2e2015']
  }[ctx.soil];
  $('#hzA').setAttribute('fill', tint[0]);
  $('#hzB').setAttribute('fill', tint[1]);
  $('#hzC').setAttribute('fill', tint[2]);
  var rg = $('#stRoots');
  rg.textContent = '';
  var depth = s.dep.indexOf('Shallow') === 0 ? 150 : s.dep.indexOf('Moderate') === 0 ? 200 : 250;
  for (var i = 0; i < 7; i++) {
    var x0 = 200 + (i - 3) * 8,
      dpt = 90 + Math.random() * (depth - 90);
    var p = svgEl('path', {
      d:
        'M200 86C' +
        x0 +
        ' ' +
        (86 + (dpt - 86) * 0.4) +
        ' ' +
        (x0 + (i - 3) * 12) +
        ' ' +
        dpt * 0.8 +
        ' ' +
        (200 + (i - 3) * 26) +
        ' ' +
        dpt.toFixed(0)
    });
    p.setAttribute('class', RM ? '' : 'root');
    p.style.animationDelay = i * 0.1 + 's';
    rg.appendChild(p);
  }
  var pl = $('#stPlant');
  pl.textContent = '';
  var pw = svgEl('g', { transform: 'translate(200 86)' });
  var pg = svgEl('g', {});
  pw.appendChild(pg);
  pg.setAttribute('class', RM ? '' : 'stalk');
  pg.appendChild(
    svgEl('path', { d: 'M0 0V-54', stroke: '#5f9b43', 'stroke-width': '3.4', 'stroke-linecap': 'round' })
  );
  pg.appendChild(svgEl('path', { d: 'M0 -28c-16-3-23-12-23-25 14 0 23 11 23 25Z', fill: '#6aa84f' }));
  pg.appendChild(svgEl('path', { d: 'M0 -38c16-3 22-12 22-24-14 0-22 11-22 24Z', fill: '#8fb056' }));
  pg.appendChild(svgEl('path', { d: 'M0 -54c8-6 10-16 7-25-7 6-9 16-7 25Z', fill: '#e8c46a' }));
  pl.appendChild(pw);

  /* cards */
  var cards = $('#cards');
  cards.textContent = '';
  var show = ranked.slice(0, 9);
  $('#cropMeta').textContent = 'Top ' + show.length + ' of ' + CROPS.length + ' · fit score out of 100';
  show.forEach(function (r, i) {
    var c = r.c,
      pc = Math.round(r.s * 100);
    var card = el('div', 'crop' + (i === 0 ? ' has-badge' : ''));
    card.setAttribute('data-testid', 'crop-card-' + i);
    card.style.transitionDelay = (i * 0.07).toFixed(2) + 's';
    if (i === 0) card.appendChild(el('span', 'badge', 'Best fit'));
    card.appendChild(el('span', 'rank', String(i + 1).padStart(2, '0')));
    var top = el('div', 'crop-top');
    var head = el('div', 'crop-head');
    var icoWrap = el('div', 'crop-icon');
    icoWrap.setAttribute('aria-hidden', 'true');
    icoWrap.appendChild(cropArt(c.n, i * 0.07 + 0.15));
    head.appendChild(icoWrap);
    var tl = el('div', 'crop-txt');
    tl.appendChild(el('h4', null, c.n));
    var tp = el('p', 'te crop-te', c.te);
    tp.setAttribute('lang', 'te');
    tl.appendChild(tp);
    head.appendChild(tl);
    top.appendChild(head);
    var fw = el('div', 'fitwrap');
    var sv = svgEl('svg', { viewBox: '0 0 52 52', width: '52', height: '52', 'aria-hidden': 'true' });
    sv.appendChild(
      svgEl('circle', {
        cx: '26',
        cy: '26',
        r: '22',
        fill: 'none',
        stroke: 'rgba(248,241,228,.14)',
        'stroke-width': '3'
      })
    );
    var ring = svgEl('circle', {
      cx: '26',
      cy: '26',
      r: '22',
      fill: 'none',
      stroke: pc > 72 ? '#8fb056' : pc > 52 ? '#e8c46a' : '#c2512f',
      'stroke-width': '3',
      'stroke-linecap': 'round'
    });
    ring.setAttribute('class', 'fit-ring');
    ring.style.setProperty('--off', (138 - (138 * pc) / 100).toFixed(1));
    sv.appendChild(ring);
    fw.appendChild(sv);
    fw.appendChild(el('span', 'fv', String(pc)));
    top.appendChild(fw);
    card.appendChild(top);
    var ul = el('ul');
    var yl = c.yld[0] + '–' + c.yld[1] + (c.price < 100 ? ' nuts' : ' q') + '/ac';
    [
      ['Expected yield', yl],
      ['Market ref.', '₹' + fmt(c.price) + (c.price < 100 ? '/nut' : '/q')],
      ['Est. cost', '₹' + fmt(Math.round((c.cost * ctx.ac) / 1000)) + 'k total'],
      ['Est. net', '₹' + fmt(Math.round(net(c, ctx.ac) / 1000)) + 'k' + (c.dur > 400 ? '/yr' : '')],
      ['Duration', c.dur > 400 ? (c.dur / 365).toFixed(1) + ' yrs' : c.dur + ' days'],
      ['Soil match', Math.round(r.d.sf * 100) + '%'],
      ['Water match', Math.round(r.d.wf * 100) + '%']
    ].forEach(function (x) {
      var li = el('li');
      li.appendChild(el('span', null, x[0]));
      li.appendChild(el('b', null, x[1]));
      ul.appendChild(li);
    });
    card.appendChild(ul);
    card.appendChild(el('p', 'why', c.note));
    var hn = histNote(c, ctx, r.d);
    if (hn) card.appendChild(el('p', 'why hist', hn));
    cards.appendChild(card);
  });
  requestAnimationFrame(function () {
    cards.querySelectorAll('.crop').forEach(function (n) {
      n.classList.add('in');
    });
  });

  /* plan */
  var c0 = ranked[0].c,
    plan = $('#plan');
  plan.textContent = '';
  var sw = SEASON[ctx.season].w.split(' – ');
  [
    [
      '01',
      'Land preparation',
      (ctx.soil === 2
        ? 'Wait for the first good rain, then one deep ploughing across the slope — never work regur when wet.'
        : 'Two harrowings with 4 tonnes of farmyard manure per acre worked in.') +
        ' Level and mark irrigation blocks.'
    ],
    [
      '02',
      'Sowing / planting',
      'Open the ' + SEASON[ctx.season].n.toLowerCase() + ' window in ' + sw[0] + '. ' + c0.note
    ],
    [
      '03',
      'Nutrition',
      'Apply the basal dose at sowing, then split the nitrogen in ' +
        (ctx.soil === 1 || ctx.soil === 3 ? 'four' : 'two') +
        ' top-dressings. ' +
        s.care +
        (ctx.prevCrop && LEGUMES[ctx.prevCrop] && !LEGUMES[c0.n]
          ? ' Since a pulse grew here last, trim the first nitrogen dose by about 15–20%.'
          : ctx.fert === 'organic'
            ? ' Farmyard manure or compost already in the field lets you trim the chemical basal dose a little.'
            : '')
    ],
    [
      '04',
      'Water',
      'With ' +
        WATER[ctx.water].n.toLowerCase() +
        ', ' +
        (WATER[ctx.water].a >= c0.w
          ? 'you can meet peak demand — irrigate at critical stages rather than on a fixed calendar.'
          : 'plan a protective irrigation at flowering and consider mulching to stretch every drop.')
    ],
    [
      '05',
      'Protection',
      'Scout weekly, use pheromone or yellow sticky traps before chemicals, and keep a 1-metre border row as a trap crop.'
    ],
    [
      '06',
      'Harvest & market',
      'Finish by ' +
        sw[1] +
        '. Grade and dry properly — grading alone usually adds 6–10% to the realised price.'
    ]
  ].forEach(function (st) {
    var d = el('div', 'step');
    d.appendChild(el('span', 's-n', st[0]));
    d.appendChild(el('h4', null, st[1]));
    d.appendChild(el('p', null, st[2]));
    plan.appendChild(d);
  });

  /* warnings */
  var w = [];
  if (ctx.water === 'rain' && c0.w >= 3)
    w.push(
      'Your best-fit crop has a high water requirement but the field is rain-fed. Treat ' +
        ranked[1].c.n +
        ' as the safer primary and keep ' +
        c0.n +
        ' to a small block.'
    );
  if (ctx.soil === 1)
    w.push(
      'Coastal saline soil: test irrigation water for EC before the season. Keep salt-sensitive nurseries away from the shallow water table.'
    );
  if (ctx.soil === 2 && ctx.season === 'kharif')
    w.push(
      'Black cotton soil waterlogs quickly. Cut drainage furrows every 6 rows before the heaviest monsoon weeks.'
    );
  if (ctx.soil === 5)
    w.push(
      'Lateritic soils are acidic and phosphorus-fixing. A liming dose and rock phosphate at planting change the economics completely.'
    );
  if (ctx.season === 'summer' && ctx.water !== 'canal')
    w.push(
      'Summer cropping without canal supply is high risk. Restrict to a short-duration crop on a fraction of the plot.'
    );
  if (ctx.ac < 1)
    w.push(
      'On under an acre, prefer high-value vegetables or seed production over field crops — labour per acre is what limits you, not land.'
    );
  if (ctx.ac > 25)
    w.push(
      'At this scale, split the holding into at least three crop blocks so one market or pest event cannot take the whole season.'
    );
  if (c0.risk > 0.55)
    w.push(c0.n + ' is a high-volatility crop. Fix your marketing channel before you buy the seed.');
  if (ctx.prevCrop === c0.n)
    w.push(
      'You grew ' +
        c0.n +
        ' here last time too. Repeating it raises the risk of carried-over pests and disease — rotate if you can, or treat seed and soil carefully before sowing.'
    );
  else if (ctx.prevCrop && LEGUMES[ctx.prevCrop] && !LEGUMES[c0.n])
    w.push(
      ctx.prevCrop +
        ' before this season leaves residual nitrogen in the soil — cut the first nitrogen top-dressing a little and watch for excess leaf growth.'
    );
  if (ctx.fert === 'chemical')
    w.push(
      'This field has only had chemical fertiliser so far. Working in farmyard manure or compost this season will help it hold water and nutrients better long-term.'
    );
  if (!w.length)
    w.push(
      'No structural risk flags for this combination. Confirm the soil reading against your local soil-health card before large investments.'
    );
  var wb = $('#warns');
  wb.textContent = '';
  var wh = el('h4', null, 'Read this before you sow ');
  var wt = el('span', 'te', '· విత్తే ముందు చదవండి');
  wt.setAttribute('lang', 'te');
  wt.style.fontSize = '.75em';
  wh.appendChild(wt);
  wb.appendChild(wh);
  var ul = el('ul');
  w.forEach(function (t) {
    ul.appendChild(el('li', null, t));
  });
  wb.appendChild(ul);

  $('#out').classList.add('on');
  document.querySelectorAll('#out .rv').forEach(function (n) {
    io.observe(n);
  });
  try {
    window.dispatchEvent(
      new CustomEvent('bh:analysis', {
        detail: {
          placeName: ctx.place.n,
          district: DIST[ctx.place.d],
          latitude: ctx.place.la,
          longitude: ctx.place.lo,
          soilIndex: ctx.soil,
          soilName: SOIL[ctx.soil].n,
          season: ctx.season,
          water: ctx.water,
          goal: ctx.goal,
          prevCrop: ctx.prevCrop || '',
          fert: ctx.fert,
          area: parseFloat($('#fArea').value) || 0,
          unit: $('#fUnit').value || 'ac',
          areaAc: ctx.ac,
          topCrop: (ranked[0] && ranked[0].c && ranked[0].c.n) || ''
        }
      })
    );
  } catch (_) {}
  try {
    WP.onResult(ctx, ranked);
  } catch (e) {
    if (window.console) console.error(e);
  }
  setTimeout(function () {
    var t = $('#out').getBoundingClientRect().top + (SC.on ? SC.cur : window.pageYOffset);
    window.scrollTo({ top: t - 10, behavior: RM ? 'auto' : 'smooth' });
  }, 60);
}
