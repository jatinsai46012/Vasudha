// Loads 25 years of weather, the 16-day forecast and the seasonal outlook.

'use strict';

// Live data
function getJSON(url, ms) {
  return new Promise(function (res, rej) {
    var done = false,
      t = setTimeout(function () {
        if (!done) {
          done = true;
          rej(new Error('timeout'));
        }
      }, ms || 15000);
    try {
      fetch(url)
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(function (j) {
          if (!done) {
            done = true;
            clearTimeout(t);
            res(j);
          }
        })
        .catch(function (e) {
          if (!done) {
            done = true;
            clearTimeout(t);
            rej(e);
          }
        });
    } catch (e) {
      if (!done) {
        done = true;
        clearTimeout(t);
        rej(e);
      }
    }
  });
}
function ll(p) {
  return 'latitude=' + p.la.toFixed(3) + '&longitude=' + p.lo.toFixed(3);
}
function parseArchive(j, p) {
  var d = j && j.daily;
  if (!d || !d.time || d.time.length < 2500 || !d.precipitation_sum) throw new Error('archive short');
  var n = d.time.length,
    t0 = fromIso(d.time[0]);
  if (fromIso(d.time[n - 1]) - t0 !== (n - 1) * DAY) throw new Error('archive gaps');
  var lat = (p.la * Math.PI) / 180,
    C = { t0: t0, n: n, r: [], tx: [], tn: [], et: [], live: true },
    i,
    x,
    ntn,
    e,
    ptx = 32,
    ptn = 22;
  for (i = 0; i < n; i++) {
    x = d.temperature_2m_max[i];
    if (x == null || !isFinite(x)) x = ptx;
    ntn = d.temperature_2m_min[i];
    if (ntn == null || !isFinite(ntn)) ntn = ptn;
    ptx = x;
    ptn = ntn;
    e = d.et0_fao_evapotranspiration ? d.et0_fao_evapotranspiration[i] : null;
    if (e == null || !isFinite(e)) e = hargreaves(lat, t0 + i * DAY, x, ntn);
    C.r.push(d.precipitation_sum[i] == null ? 0 : Math.max(0, d.precipitation_sum[i]));
    C.tx.push(x);
    C.tn.push(ntn);
    C.et.push(e);
  }
  C.y0 = new Date(t0).getUTCFullYear();
  C.y1 = new Date(t0 + (n - 1) * DAY).getUTCFullYear();
  if (new Date(t0 + (n - 1) * DAY).getUTCMonth() < 11) C.y1--; /* only whole years */
  return C;
}
function parseForecast(j) {
  var d = j && j.daily;
  if (!d || !d.time || d.time.length < 10 || !d.precipitation_sum) throw new Error('forecast short');
  var n = d.time.length,
    F = {
      t0: fromIso(d.time[0]),
      n: n,
      r: d.precipitation_sum,
      tx: d.temperature_2m_max,
      tn: d.temperature_2m_min,
      et: d.et0_fao_evapotranspiration || [],
      pop: d.precipitation_probability_max || [],
      wind: d.wind_speed_10m_max || [],
      gust: d.wind_gusts_10m_max || [],
      code: d.weather_code || [],
      rh: []
    },
    i;
  var h = j.hourly;
  if (h && h.time && h.relative_humidity_2m) {
    var acc = {},
      cnt = {};
    for (i = 0; i < h.time.length; i++) {
      var k = h.time[i].slice(0, 10),
        v = h.relative_humidity_2m[i];
      if (v == null) continue;
      acc[k] = (acc[k] || 0) + v;
      cnt[k] = (cnt[k] || 0) + 1;
    }
    for (i = 0; i < n; i++) {
      var kk = d.time[i];
      F.rh.push(cnt[kk] ? acc[kk] / cnt[kk] : null);
    }
  }
  F.iToday = n >= 30 ? 14 : 0;
  return F;
}
function avgKeys(mo, base) {
  var ks = Object.keys(mo).filter(function (k) {
    return k === base || k.indexOf(base + '_member') === 0;
  });
  if (!ks.length) return null;
  var n = mo.time.length,
    out = [],
    i;
  for (i = 0; i < n; i++) {
    var s = 0,
      c = 0;
    ks.forEach(function (k) {
      var v = mo[k] && mo[k][i];
      if (v != null && isFinite(v)) {
        s += v;
        c++;
      }
    });
    out.push(c ? s / c : null);
  }
  return out;
}
function parseSeas(j) {
  var mo = j && j.monthly;
  if (!mo || !mo.time || !mo.time.length) throw new Error('seasonal empty');
  var pm = avgKeys(mo, 'precipitation_mean'),
    pa = avgKeys(mo, 'precipitation_anomaly'),
    ta = avgKeys(mo, 'temperature_2m_anomaly');
  if (!pa && !ta) throw new Error('seasonal no anomalies');
  var S = { m: {}, lean: [] },
    i;
  for (i = 0; i < mo.time.length; i++) {
    var key = String(mo.time[i]).slice(0, 7),
      rf = 1,
      dT = 0;
    if (pm && pa && pm[i] != null && pa[i] != null) {
      var base = pm[i] - pa[i];
      if (base > 0.05) rf = clamp(pm[i] / base, 0.5, 1.6);
    }
    if (ta && ta[i] != null) dT = clamp(ta[i], -3, 3);
    /* seasonal skill is modest and the data are not bias-corrected: use half the signal */
    S.m[key] = { rf: 1 + 0.5 * (rf - 1), dT: 0.5 * dT, rawRf: rf, rawT: dT };
  }
  return S;
}
function fetchSeasonal(p) {
  var u =
    'https://seasonal-api.open-meteo.com/v1/seasonal?' +
    ll(p) +
    '&monthly=temperature_2m_mean,temperature_2m_anomaly,precipitation_mean,precipitation_anomaly&timezone=auto';
  return getJSON(u + '&models=ecmwf_seas5_ensemble_mean', 15000)
    .then(parseSeas)
    .catch(function () {
      return getJSON(u, 20000).then(parseSeas);
    });
}
function loadAll(p, say, force) {
  var key = p.la.toFixed(3) + ',' + p.lo.toFixed(3);
  if (!force && ST.data[key]) return Promise.resolve(ST.data[key]);
  var y = new Date().getFullYear();
  say('Reading 25 years of local rain and temperature, the 16-day forecast and the seasonal outlook…');
  var ckey = 'bh_arch25:' + p.la.toFixed(3) + ',' + p.lo.toFixed(3) + ':' + (y - 25) + '-' + (y - 1);
  var cached = null;
  try {
    var raw = localStorage.getItem(ckey);
    if (raw) {
      cached = JSON.parse(raw);
    }
  } catch (_) {}
  var pC;
  if (cached) {
    say('Using cached 25-year archive for ' + p.n + '.');
    pC = Promise.resolve(cached)
      .then(function (j) {
        return parseArchive(j, p);
      })
      .catch(function () {
        return null;
      });
  } else {
    pC = getJSON(
      'https://archive-api.open-meteo.com/v1/archive?' +
        ll(p) +
        '&start_date=' +
        (y - 25) +
        '-01-01&end_date=' +
        (y - 1) +
        '-12-31&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration&timezone=auto',
      25000
    )
      .then(function (j) {
        try {
          localStorage.setItem(ckey, JSON.stringify(j));
        } catch (_) {
          /* quota */
        }
        return parseArchive(j, p);
      })
      .catch(function () {
        return null;
      });
  }
  var pF = getJSON(
    'https://api.open-meteo.com/v1/forecast?' +
      ll(p) +
      '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,et0_fao_evapotranspiration,wind_speed_10m_max,wind_gusts_10m_max,weather_code&hourly=relative_humidity_2m&past_days=14&forecast_days=16&timezone=auto',
    15000
  )
    .then(parseForecast)
    .catch(function () {
      return null;
    });
  var pS = fetchSeasonal(p).catch(function () {
    return null;
  });
  return Promise.all([pC, pF, pS]).then(function (a) {
    var D = { p: p, C: a[0] || synth(p), F: a[1], S: a[2], hist: !!a[0] };
    ST.data[key] = D;
    return D;
  });
}
