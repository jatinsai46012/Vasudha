// Step by step help for a problem in the field.

'use strict';

// Problem solver
function wsum(D, crop) {
  var F = D && D.F;
  if (!F) return null;
  var t = F.iToday,
    cp = CP[crop.n],
    o = {},
    i;
  var g = function (a, k) {
    return a && a[k] != null ? a[k] : 0;
  };
  function sumR(a, b) {
    var s = 0;
    for (var k = a; k <= b; k++) if (k >= 0 && k < F.n) s += g(F.r, k);
    return s;
  }
  o.rp3 = sumR(t - 3, t - 1);
  o.rp7 = sumR(t - 7, t - 1);
  o.rp14 = sumR(t - 14, t - 1);
  o.rn3 = sumR(t, t + 2);
  o.rn7 = sumR(t, t + 6);
  o.rn16 = sumR(t, F.n - 1);
  o.wetPast7 = 0;
  o.hotPast7 = 0;
  o.coldPast5 = 0;
  o.txPast7 = 0;
  o.dryRun = 0;
  o.hotNext7 = 0;
  o.coldNext5 = 0;
  for (i = t - 7; i < t; i++) {
    if (i < 0) continue;
    if (g(F.r, i) >= 2.5) o.wetPast7++;
    if (g(F.tx, i) >= cp.hot) o.hotPast7++;
    o.txPast7 += g(F.tx, i) / 7;
  }
  for (i = t - 5; i < t; i++) if (i >= 0 && g(F.tn, i) <= cp.cold + 3) o.coldPast5++;
  for (i = t; i <= t + 6 && i < F.n; i++) if (g(F.tx, i) >= cp.hot) o.hotNext7++;
  for (i = t; i <= t + 4 && i < F.n; i++) if (g(F.tn, i) <= cp.cold + 3) o.coldNext5++;
  for (i = t - 1; i >= 0 && g(F.r, i) < 2.5; i--) o.dryRun++;
  var rh = [];
  for (i = t - 7; i < t; i++) if (i >= 0 && F.rh[i] != null) rh.push(F.rh[i]);
  o.rh7 = rh.length ? mean(rh) : null;
  o.gust3 = 0;
  o.pop3 = 0;
  for (i = t; i <= t + 2 && i < F.n; i++) {
    o.gust3 = Math.max(o.gust3, g(F.gust, i));
    o.pop3 = Math.max(o.pop3, g(F.pop, i));
  }
  o.spray = -1;
  for (i = t; i < F.n; i++)
    if (sprayOK(F, i)) {
      o.spray = i;
      break;
    }
  o.sprayTxt =
    o.spray < 0
      ? 'no good spray window in the next 16 days'
      : o.spray === t
        ? 'today'
        : dow(F.t0 + o.spray * DAY) + ' ' + fD(F.t0 + o.spray * DAY);
  o.F = F;
  return o;
}
var DRAIN =
  'Open drainage furrows and outlets now so water leaves the field; do not walk or cultivate it while it is wet.';
var SYM = [
  {
    id: 'yellow',
    en: 'Leaves turning yellow / pale, growth stalled',
    te: 'ఆకులు పసుపు రంగు / ఎదుగుదల ఆగింది',
    fn: function (o, c, x) {
      var w = [],
        a = [],
        lv = 1;
      if (o && (o.rp7 >= 60 || o.rp3 >= 45 || o.wetPast7 >= 4)) {
        lv = 3;
        w.push(
          'Heavy rain in the past week (' +
            r0(o.rp7) +
            ' mm, ' +
            o.wetPast7 +
            ' wet days) — waterlogged roots cannot take up nitrogen, and what is in the soil leaches away.'
        );
        a = [
          DRAIN,
          'When the topsoil dries, break the crust, weed, and give nitrogen in two small splits (not one heavy dose).',
          'A foliar nutrient spray (urea/micronutrient as per local recommendation) can bridge the gap while roots recover.'
        ];
      } else if (o && o.dryRun >= 8) {
        lv = 2;
        w.push(
          'No effective rain for ' +
            o.dryRun +
            ' days, with highs near ' +
            r0(o.txPast7) +
            '°C — moisture stress first shows as pale, stalled leaves.'
        );
        a = [
          'Irrigate if you can — light and frequent beats one heavy watering.',
          'Mulch and weed to stop competition for the little moisture left.'
        ];
      } else {
        w.push(
          o
            ? 'Recent weather (rain ' + r0(o.rp7) + ' mm this week) does not explain it.'
            : 'Live weather is unavailable, so the weather link cannot be checked.'
        );
        a = [
          'Look at roots and lower leaves: uniform pale = nitrogen; yellow between veins on young leaves = iron/zinc; patchy = pests or root disease.',
          'Take a soil sample to the Soil Health lab / RBK before adding fertiliser.'
        ];
      }
      return { lv: lv, w: w, a: a };
    }
  },
  {
    id: 'wilt',
    en: 'Wilting / drooping, drying from the tips',
    te: 'వడలిపోవడం / ఆకుల చివర్లు ఎండటం',
    fn: function (o, c, x) {
      var w = [],
        a = [],
        lv = 1;
      if (o && o.dryRun >= 7 && o.txPast7 >= 32) {
        lv = 3;
        w.push(
          o.dryRun +
            ' days without effective rain and highs around ' +
            r0(o.txPast7) +
            '°C — this is drought wilt.'
        );
        a = [
          'Irrigate at once, ideally evening or early morning; wet the whole root zone, not just the surface.',
          'Mulch the rows; remove weeds; postpone fertiliser until it recovers.',
          o && o.rn7 >= 20
            ? 'Rain of about ' +
              r0(o.rn7) +
              ' mm is forecast in the next 7 days — if you cannot irrigate, hold on for it.'
            : 'No meaningful rain is forecast in the next 7 days — arrange irrigation.'
        ];
      } else if (o && (o.rp7 >= 60 || o.rp3 >= 45)) {
        lv = 2;
        w.push(
          'Heavy rain recently (' +
            r0(o.rp7) +
            ' mm) — plants that wilt in wet soil usually have waterlogged or rotting roots, not thirst.'
        );
        a = [
          DRAIN,
          'Do not irrigate. Dig one wilted plant: brown, soft roots or a rotten collar means root rot/wilt disease.',
          'Drench affected patches with the fungicide recommended by your KVK and remove dead plants.'
        ];
      } else {
        w.push(
          o
            ? 'Weather is not clearly the cause (dry run ' +
                o.dryRun +
                ' days, rain this week ' +
                r0(o.rp7) +
                ' mm).'
            : 'Live weather is unavailable, so the weather link cannot be checked.'
        );
        a = [
          'Check the stem base and roots for rot, borers or nematode knots.',
          'If only some plants wilt in a line or patch, suspect wilt disease or stem borers.'
        ];
      }
      return { lv: lv, w: w, a: a };
    }
  },
  {
    id: 'spots',
    en: 'Leaf spots, mould, blight or rotting',
    te: 'ఆకు మచ్చలు / బూజు / కుళ్లు',
    fn: function (o, c, x) {
      var w = [],
        a = [],
        lv = 1;
      if (o && (o.wetPast7 >= 3 || (o.rh7 != null && o.rh7 >= 85) || o.rp7 >= 40)) {
        lv = 3;
        w.push(
          'Wet, humid week: ' +
            o.wetPast7 +
            ' rainy days, ' +
            r0(o.rp7) +
            ' mm' +
            (o.rh7 != null ? ', average humidity ' + r0(o.rh7) + '%' : '') +
            ' — ideal for fungal and bacterial disease.'
        );
        a = [
          'Scout now and again in 3 days; note which leaves (old or young) are affected.',
          'Remove and destroy badly infected leaves; keep the canopy open.',
          'If a fungicide is needed, use the one recommended for ' +
            c.n.toLowerCase() +
            ' by your Agriculture Officer/KVK — apply ' +
            o.sprayTxt +
            ' so rain does not wash it off.',
          'Avoid evening irrigation; keep nitrogen moderate.'
        ];
      } else if (o && o.dryRun >= 8) {
        lv = 1;
        w.push(
          'It has been dry for ' + o.dryRun + ' days, so a weather-driven fungal outbreak is less likely.'
        );
        a = [
          'Check for pests (mites, thrips) or nutrient burn, which can look similar.',
          'Take a fresh leaf sample to your KVK if spots keep spreading.'
        ];
      } else {
        lv = 2;
        w.push(
          o
            ? 'Moderate humidity and rain — disease is possible but not weather-driven at this moment.'
            : 'Live weather is unavailable, so the weather link cannot be checked.'
        );
        a = [
          'Scout twice a week and act at the first spots.',
          'Improve airflow: spacing, weeding, no dense stubble.'
        ];
      }
      return { lv: lv, w: w, a: a };
    }
  },
  {
    id: 'drop',
    en: 'Flowers / young fruits dropping, poor pod or grain set',
    te: 'పూత / కాయలు రాలడం, కాయ కట్టకపోవడం',
    fn: function (o, c, x) {
      var cp = CP[c.n],
        w = [],
        a = [],
        lv = 1;
      if (o && (o.hotPast7 >= 2 || o.hotNext7 >= 3)) {
        lv = 3;
        w.push(
          o.hotPast7 +
            ' hot days (≥ ' +
            cp.hot +
            '°C) in the past week and ' +
            o.hotNext7 +
            ' more forecast — above this ' +
            c.n.toLowerCase() +
            ' sheds flowers and pollen turns sterile.'
        );
        a = [
          'Irrigate in the evening to cool the canopy and soil.',
          'Mulch; avoid nitrogen top-dressing and heavy pruning during the heat.',
          'A foliar spray of potassium/micronutrients as per local recommendation can help retention; do not spray in midday heat.'
        ];
      } else if (o && o.rp3 >= 40) {
        lv = 2;
        w.push('Heavy rain in the last 3 days (' + r0(o.rp3) + ' mm) knocks flowers and blocks pollination.');
        a = [
          'Nothing to fix in the field — retention improves once dry weather returns.',
          'Drain the field and avoid disturbing the crop; watch for fungal disease after the rain.'
        ];
      } else {
        w.push(
          o
            ? 'Temperatures (' +
                r0(o.txPast7) +
                "°C average high) and rain are within the crop's comfort range."
            : 'Live weather is unavailable, so the weather link cannot be checked.'
        );
        a = [
          'Look for pests (thrips, borers), nutrient imbalance (excess nitrogen) or water stress at flowering.'
        ];
      }
      return { lv: lv, w: w, a: a };
    }
  },
  {
    id: 'pest',
    en: 'Sudden pest attack (thrips, whitefly, mites, caterpillars)',
    te: 'అకస్మాత్తుగా పురుగుల దాడి',
    fn: function (o, c, x) {
      var w = [],
        a = [],
        lv = 1;
      if (o && o.dryRun >= 8 && o.txPast7 >= 32) {
        lv = 3;
        w.push(
          'A hot dry stretch (' +
            o.dryRun +
            ' dry days, highs ' +
            r0(o.txPast7) +
            '°C) is the classic trigger for thrips, mites, whitefly and jassids.'
        );
        a = [
          'Check the underside of leaves; put up yellow sticky traps.',
          'Start with neem-based spray in the evening; conserve natural enemies.',
          'Keep the crop out of water stress; use recommended chemicals only above the local threshold.'
        ];
      } else if (o && (o.wetPast7 >= 3 || o.rp7 >= 40)) {
        lv = 2;
        w.push(
          'After a wet spell (' +
            r0(o.rp7) +
            ' mm) caterpillars, borers and sap-feeders flush out on soft new growth.'
        );
        a = [
          'Scout twice a week; look for eggs and young larvae.',
          'Use pheromone traps and hand-pick where possible; spray ' +
            o.sprayTxt +
            ' if the threshold is crossed.'
        ];
      } else {
        w.push(
          o
            ? 'Weather is not obviously driving this outbreak.'
            : 'Live weather is unavailable, so the weather link cannot be checked.'
        );
        a = ['Identify the pest first — carry a specimen or photo to your RBK / KVK.'];
      }
      return { lv: lv, w: w, a: a };
    }
  },
  {
    id: 'flood',
    en: 'Field flooded / water standing',
    te: 'పొలంలో నీరు నిలిచింది',
    fn: function (o, c, x) {
      var w = [],
        a = [],
        lv = 1;
      if (o && (o.rp3 >= 50 || o.rn3 >= 40 || o.rp7 >= 90)) {
        lv = 3;
        w.push(
          'Last 3 days: ' +
            r0(o.rp3) +
            ' mm; next 3 days: ' +
            r0(o.rn3) +
            ' mm forecast' +
            (o.rn3 >= 40 ? ' — more water is coming.' : '.')
        );
        a = [
          DRAIN,
          'Do not wait: waterlogged roots start suffocating within 2–3 days for most crops (paddy tolerates it far longer).',
          'After the water is gone, scratch the crust, weed, and give a light nitrogen split; watch for rot and fungal disease.',
          'Photograph and record the damage for crop-insurance (PMFBY) and local-calamity reporting, and inform the RBK.'
        ];
      } else {
        w.push(
          o
            ? 'Rain has been moderate (' +
                r0(o.rp3) +
                ' mm in 3 days), so standing water is likely local drainage or irrigation, not a weather event.'
            : 'Live weather is unavailable.'
        );
        a = ['Clear blocked field channels and check canal or tank outlets.', DRAIN];
      }
      return { lv: lv, w: w, a: a };
    }
  },
  {
    id: 'nosow',
    en: 'Rain is late — cannot sow, or seeds not germinating',
    te: 'వర్షం ఆలస్యం — విత్తలేకపోతున్నా / మొలకెత్తడం లేదు',
    fn: function (o, c, x) {
      var w = [],
        a = [],
        lv = 1;
      if (!o) {
        w.push('Live forecast is unavailable, so the next-week rain cannot be checked.');
        a = [
          'Sow only after at least 25–30 mm has fallen in a week or the soil is wet to about 10 cm.',
          'If you have irrigation, give a pre-sowing irrigation and sow on moist soil.'
        ];
        return { lv: 2, w: w, a: a };
      }
      if (o.rn7 >= 30) {
        lv = 3;
        w.push(
          'The forecast gives ' +
            r0(o.rn7) +
            ' mm in the next 7 days (' +
            r0(o.rn16) +
            ' mm over 16 days) — sowing rain is on the way.'
        );
        a = [
          'Prepare the seedbed and treat seed now; sow when the field is workable after the first good rain (not into water).',
          'Keep seed reserve for gap-filling.'
        ];
      } else if (o.rn16 >= 30) {
        lv = 2;
        w.push('Little rain in the next week (' + r0(o.rn7) + ' mm) but ' + r0(o.rn16) + ' mm over 16 days.');
        a = [
          'Hold off sowing; do not sow dry hoping for rain.',
          'Prepare land and inputs so you can sow within a day of the rain.',
          'Consider a short-duration variety if the window slips.'
        ];
      } else {
        lv = 3;
        w.push(
          'Only ' +
            r0(o.rn16) +
            ' mm is forecast over 16 days, with ' +
            r0(o.rp14) +
            ' mm in the past 2 weeks — a real delay.'
        );
        a = [
          'Do not sow dry: seed lost to a dry spell is a double loss.',
          'If you have a bore/canal, give a pre-sowing irrigation and sow on moist soil.',
          "If rain fails by the crop's cut-off date, switch to a shorter-duration, drought-hardy crop (see the ranked list)."
        ];
      }
      return { lv: lv, w: w, a: a };
    }
  },
  {
    id: 'storm',
    en: 'Wind or storm damage, lodging, fallen plants',
    te: 'గాలి / తుఫాను నష్టం, పంట పడిపోవడం',
    fn: function (o, c, x) {
      var w = [],
        a = [],
        lv = 1;
      if (o && o.gust3 >= 45) {
        lv = 3;
        w.push('Wind gusts up to ' + r0(o.gust3) + ' km/h are forecast in the next 3 days.');
        a = [
          'Prop banana, papaya and tall crops now; harvest mature produce ahead of the wind.',
          'Clear field drains before rain arrives with the wind.',
          'Keep the IMD cyclone bulletin and district alerts in view.'
        ];
      } else {
        w.push(
          o
            ? 'No damaging wind is forecast (max gust ' + r0(o.gust3) + ' km/h in 3 days).'
            : 'Live forecast unavailable.'
        );
        a = [
          'If plants have already lodged: do not cut them; lift and tie small groups; keep the field drained to avoid rot.',
          'Photograph damage for crop-insurance claims.'
        ];
      }
      return { lv: lv, w: w, a: a };
    }
  },
  {
    id: 'salt',
    en: 'White crust on soil, leaf-tip burn (salinity)',
    te: 'నేలపై తెల్లని పొర, ఆకు చివర్లు కాలడం',
    fn: function (o, c, x) {
      var w = [],
        a = [],
        lv = 1;
      var saline = x && x.soil === 1;
      if (saline && o && o.dryRun >= 6) {
        lv = 3;
        w.push('Saline sandy soil and ' + o.dryRun + ' dry days — evaporation pulls salts to the surface.');
      } else if (saline) {
        lv = 2;
        w.push('Your soil is coastal sandy-saline; salts rise in every dry spell.');
      } else {
        w.push('Your soil group is not the saline type, so check irrigation-water quality first.');
      }
      a = [
        'Test irrigation-water EC; use the best-quality water at germination and flowering.',
        'Mulch heavily; irrigate lightly and often rather than heavily and rarely.',
        'Leach salts below the root zone with good-quality water after harvest; grow tolerant crops (coconut, cashew, sesame, bajra).'
      ];
      return { lv: lv, w: w, a: a };
    }
  },
  {
    id: 'cold',
    en: 'Stunted, purple or scorched leaves on cold nights',
    te: 'చలి వల్ల ఎదుగుదల ఆగడం / ఆకులు ఊదా రంగు',
    fn: function (o, c, x) {
      var cp = CP[c.n],
        w = [],
        a = [],
        lv = 1;
      if (o && (o.coldPast5 >= 2 || o.coldNext5 >= 2)) {
        lv = 3;
        w.push(
          'Nights close to or below ' +
            (cp.cold + 3) +
            '°C on ' +
            o.coldPast5 +
            ' of the last 5 nights, with ' +
            o.coldNext5 +
            ' more forecast.'
        );
        a = [
          'Give a light irrigation in the evening before a cold night.',
          'Cover nursery beds with straw or a plastic tunnel overnight.',
          'Avoid fertiliser and spraying during the cold spell; growth resumes when nights warm.'
        ];
      } else {
        w.push(
          o
            ? 'Nights are not cold for ' + c.n.toLowerCase() + ' right now (threshold ' + cp.cold + '°C).'
            : 'Live forecast unavailable.'
        );
        a = [
          'Purple leaves without a cold spell usually mean phosphorus deficiency or root damage — check the soil.'
        ];
      }
      return { lv: lv, w: w, a: a };
    }
  },
  {
    id: 'emerge',
    en: 'Seedlings not emerging / hard crust after rain',
    te: 'మొలకలు రాలేదు / వర్షం తర్వాత నేల పెచ్చు కట్టింది',
    fn: function (o, c, x) {
      var w = [],
        a = [],
        lv = 1;
      if (o && o.rp7 >= 50) {
        lv = 3;
        w.push(r0(o.rp7) + ' mm fell in the past week — beating rain seals the surface and can rot seed.');
        a = [
          'Break the crust gently with a light rake or hoe once the surface is just moist.',
          'Re-sow gaps promptly — do not wait beyond a week for weak stands.',
          'Drain standing water; sow on ridges next time.'
        ];
      } else if (o && o.dryRun >= 8) {
        lv = 3;
        w.push(o.dryRun + ' dry days since the last real rain — seed is sitting in dry soil.');
        a = [
          'Irrigate lightly if possible to trigger germination; otherwise wait for rain before re-sowing.',
          'Use treated seed and sow slightly deeper on light soils.'
        ];
      } else {
        lv = 2;
        w.push(
          o
            ? 'Weather looks normal; also check seed viability, sowing depth and seed-borne disease.'
            : 'Live weather is unavailable.'
        );
        a = ['Dig up a few seeds: rotten = disease/waterlogging; shrivelled = dry soil or old seed.'];
      }
      return { lv: lv, w: w, a: a };
    }
  },
  {
    id: 'harvest',
    en: 'Crop is ready but rain is forecast',
    te: 'పంట కోతకు వచ్చింది కానీ వర్షం సూచన ఉంది',
    fn: function (o, c, x) {
      var w = [],
        a = [],
        lv = 1;
      if (!o) {
        return {
          lv: 2,
          w: ['Live forecast is unavailable.'],
          a: ['Harvest the mature portion first and keep a tarpaulin ready.']
        };
      }
      if (o.rn3 >= 10 || o.pop3 >= 60) {
        lv = 3;
        w.push(r0(o.rn3) + ' mm forecast in the next 3 days, rain chance up to ' + o.pop3 + '%.');
        a = [
          'Harvest the fully mature part now; do not wait for the last patch to ripen.',
          'Stack on raised ground under a tarpaulin — never leave produce on open ground.',
          'Spread and dry as soon as the sky clears; wet grain and pods sprout or go mouldy within days.'
        ];
      } else {
        lv = 1;
        w.push('The next 3 days look dry (' + r0(o.rn3) + ' mm).');
        a = ['Use the dry window: harvest, thresh and dry now.'];
      }
      w.push('Best dry-work day: ' + o.sprayTxt + '.');
      return { lv: lv, w: w, a: a };
    }
  }
];
function renderSolver(host, D, crop) {
  var box = el('div', 'wp-solve'),
    f = el('div', 'wp-solve-f');
  var fld = el('div', 'field');
  var lb = el('label', null, 'What are you seeing? ');
  lb.setAttribute('for', 'wpSym');
  lb.appendChild(te('· మీకు ఏం కనిపిస్తోంది?'));
  fld.appendChild(lb);
  var sel = el('select', 'ctl');
  sel.id = 'wpSym';
  var o0 = el('option', null, 'Choose a problem…');
  o0.value = '';
  sel.appendChild(o0);
  SYM.forEach(function (s) {
    var o = el('option', null, s.en + ' · ' + s.te);
    o.value = s.id;
    sel.appendChild(o);
  });
  sel.value = ST.sym || '';
  fld.appendChild(sel);
  f.appendChild(fld);
  var b = el('button', 'btn btn-primary wp-go');
  b.type = 'button';
  b.appendChild(el('span', null, 'Diagnose with weather'));
  b.appendChild(document.createTextNode(' '));
  b.appendChild(te('· వాతావరణంతో పరిశీలించు'));
  f.appendChild(b);
  box.appendChild(f);
  var out = el('div', 'wp-solve-out');
  out.id = 'wpSolveOut';
  box.appendChild(out);
  host.appendChild(box);
  function go() {
    ST.sym = sel.value;
    out.textContent = '';
    if (!sel.value) {
      out.appendChild(el('p', 'wp-foot', 'Choose a symptom first.'));
      return;
    }
    var s = SYM.filter(function (z) {
        return z.id === sel.value;
      })[0],
      o = wsum(D, crop),
      r = s.fn(o, crop, ST.ctx);
    var c = el('article', 'wp-issue wp-b' + r.lv);
    var top = el('div', 'wp-itop'),
      h = el('div');
    h.appendChild(el('h4', null, s.en));
    h.appendChild(te(s.te, 'wp-ite'));
    top.appendChild(h);
    var pr = el('div', 'wp-prob');
    pr.appendChild(
      chip(
        r.lv === 3 ? 3 : r.lv === 2 ? 2 : 1,
        r.lv === 3 ? 'Strong weather link' : r.lv === 2 ? 'Possible link' : 'Unlikely weather cause'
      )
    );
    top.appendChild(pr);
    c.appendChild(top);
    c.appendChild(el('p', 'wp-fixh', 'What the weather says'));
    var u1 = el('ul', 'wp-fix');
    r.w.forEach(function (t) {
      u1.appendChild(el('li', null, t));
    });
    c.appendChild(u1);
    c.appendChild(el('p', 'wp-fixh', 'Do this now'));
    var u2 = el('ul', 'wp-fix');
    r.a.forEach(function (t) {
      u2.appendChild(el('li', null, t));
    });
    c.appendChild(u2);
    if (o)
      c.appendChild(
        el(
          'p',
          'wp-when',
          'Next 7 days: ' +
            r0(o.rn7) +
            ' mm rain forecast · ' +
            o.hotNext7 +
            ' hot day(s) · best spray window: ' +
            o.sprayTxt +
            '.'
        )
      );
    c.appendChild(
      el(
        'p',
        'wp-foot',
        'Not sure what it is? Take a photo or a sample to your Rythu Bharosa Kendra / KVK, or call the Kisan Call Centre on 1800-180-1551. This tool reads the weather, not the plant.'
      )
    );
    out.appendChild(c);
  }
  b.addEventListener('click', go);
  sel.addEventListener('change', go);
  if (ST.sym) go();
}
