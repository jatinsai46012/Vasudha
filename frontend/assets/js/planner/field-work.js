// Which days suit spraying, sowing and harvest.

'use strict';

// 16-day field-work planner
function sprayOK(F, i) {
  var g = function (a) {
    return a && a[i] != null ? a[i] : null;
  };
  var r = g(F.r),
    p = g(F.pop),
    w = g(F.wind);
  return r != null && r < 1 && (p == null || p < 40) && (w == null || w < 20);
}
function renderPlanner(host, D, crop) {
  var F = D.F;
  if (!F) {
    host.appendChild(
      el(
        'p',
        'wp-foot',
        'The live 16-day forecast could not be loaded, so day-by-day spray, fertiliser and field-work timing is unavailable. Reconnect and press “Calculate weather outlook” again.'
      )
    );
    return;
  }
  var t = F.iToday,
    days = el('div', 'wp-days'),
    i,
    cols = 0;
  var fr = 0,
    hot = -99,
    normal = 0;
  for (i = t; i < F.n; i++) {
    fr += F.r[i] || 0;
    hot = Math.max(hot, F.tx[i] || 0);
  }
  /* climatological normal for the same dates */
  var C = D.C,
    ny = 0;
  for (var Y = C.y0; Y <= C.y1; Y++) {
    var d0 = new Date(F.t0 + t * DAY),
      i0 = Math.round((utc(Y, d0.getUTCMonth(), d0.getUTCDate()) - C.t0) / DAY);
    if (i0 < 0 || i0 + (F.n - t) > C.n) continue;
    var s = 0;
    for (i = 0; i < F.n - t; i++) s += C.r[i0 + i];
    normal += s;
    ny++;
  }
  normal = ny ? normal / ny : 0;
  host.appendChild(
    el(
      'p',
      'wp-plan-sum',
      'Next ' +
        (F.n - t) +
        ' days: ' +
        r0(fr) +
        ' mm of rain forecast (normal for these dates ≈ ' +
        r0(normal) +
        ' mm), hottest day ' +
        r0(hot) +
        '°C.' +
        (fr > normal * 1.5 + 15
          ? ' Wetter than usual — protect against waterlogging and fungal disease.'
          : fr < normal * 0.5 - 10
            ? ' Drier than usual — watch soil moisture.'
            : '')
    )
  );
  var firstSpray = -1;
  for (i = t; i < F.n; i++) {
    var r = F.r[i] || 0,
      rn = F.r[i + 1] || 0,
      pop = F.pop[i],
      w = F.wind[i],
      tx = F.tx[i],
      tn = F.tn[i];
    var spray = sprayOK(F, i),
      fert = r < 15 && rn < 15 && (pop == null || pop < 65),
      field = r < 2 && (pop == null || pop < 45);
    if (spray && firstSpray < 0) firstSpray = i;
    var d = el('div', 'wp-d');
    d.appendChild(
      el('span', 'd', i === t ? 'Today' : dow(F.t0 + i * DAY) + ' ' + new Date(F.t0 + i * DAY).getUTCDate())
    );
    d.appendChild(el('span', 'ic', wmoIcon(F.code[i])));
    d.appendChild(el('span', 'hi', r0(tx) + '°/' + r0(tn) + '°'));
    d.appendChild(
      el(
        'span',
        'rn',
        (r >= 0.5 ? r.toFixed(r < 10 ? 1 : 0) + ' mm' : 'dry') + (pop != null ? ' · ' + pop + '%' : '')
      )
    );
    d.appendChild(el('span', 'wd', w != null ? r0(w) + ' km/h' : ''));
    [
      ['Spray', spray],
      ['Fertiliser', fert],
      ['Field work', field]
    ].forEach(function (z) {
      d.appendChild(el('span', 'wp-tag ' + (z[1] ? 'y' : 'n'), (z[1] ? '✓ ' : '✕ ') + z[0]));
    });
    days.appendChild(d);
  }
  var sw = el('div', 'wp-daywrap');
  sw.appendChild(days);
  host.appendChild(sw);
  var tips = [];
  tips.push(
    firstSpray >= 0
      ? 'Best first spray window: ' +
          (firstSpray === t ? 'today' : dow(F.t0 + firstSpray * DAY) + ' ' + fD(F.t0 + firstSpray * DAY)) +
          ' (dry, calm, low rain chance).'
      : 'No good spray window in the next 16 days — plan around gaps in the rain.'
  );
  tips.push(
    'Spray ✓ = under 1 mm rain, rain chance below 40%, wind under 20 km/h. Fertiliser ✓ = no heavy rain today or tomorrow, so nutrients are not washed out. Field work ✓ = sowing, weeding, harvest and drying.'
  );
  tips.forEach(function (x) {
    host.appendChild(el('p', 'wp-foot', x));
  });
}
