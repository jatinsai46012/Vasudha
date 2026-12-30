// Built-in climate normals, used when the weather service cannot be reached.

'use strict';

// Built-in regional climate (offline fallback; indicative IMD-style normals)
var CLIM = {
  N: {
    nm: 'North coastal Andhra',
    r: [10, 15, 15, 30, 60, 120, 180, 180, 200, 240, 80, 10],
    tx: [29, 31, 33, 35, 36, 34, 32, 32, 32, 31, 29, 28],
    tn: [18, 20, 23, 26, 27, 27, 26, 26, 26, 24, 21, 18]
  },
  C: {
    nm: 'Krishna–Godavari delta belt',
    r: [8, 8, 12, 20, 50, 110, 160, 165, 170, 210, 100, 25],
    tx: [30, 33, 36, 38, 40, 37, 34, 33, 33, 32, 30, 29],
    tn: [20, 21, 24, 27, 29, 28, 26, 26, 26, 25, 22, 19]
  },
  S: {
    nm: 'South coastal Andhra',
    r: [15, 8, 8, 15, 45, 55, 90, 115, 130, 240, 270, 110],
    tx: [30, 32, 34, 36, 39, 38, 35, 34, 34, 32, 30, 29],
    tn: [20, 21, 23, 26, 28, 28, 26, 26, 25, 24, 22, 20]
  },
  R: {
    nm: 'Rayalaseema (dry interior)',
    r: [4, 4, 8, 22, 50, 75, 85, 105, 140, 125, 40, 8],
    tx: [31, 34, 37, 39, 40, 35, 32, 32, 32, 31, 30, 29],
    tn: [18, 20, 23, 26, 27, 25, 24, 24, 23, 22, 19, 17]
  },
  RS: {
    nm: 'South Rayalaseema (NE-monsoon belt)',
    r: [15, 8, 10, 25, 60, 55, 75, 95, 120, 180, 190, 80],
    tx: [29, 31, 34, 36, 37, 35, 33, 33, 32, 30, 28, 27],
    tn: [17, 18, 21, 24, 26, 25, 24, 24, 23, 22, 20, 17]
  }
};
function regionOf(p) {
  if (RAYALA[DIST[p.d]]) return p.la < 14.0 ? 'RS' : 'R';
  return p.la >= 17.2 ? 'N' : p.la >= 15.6 ? 'C' : 'S';
}
function mInterp(arr, ms) {
  var d = new Date(ms),
    m = d.getUTCMonth(),
    n = dim(d.getUTCFullYear(), m),
    f = (d.getUTCDate() - 15) / n,
    a,
    b,
    t;
  if (f >= 0) {
    a = arr[m];
    b = arr[(m + 1) % 12];
    t = f;
  } else {
    a = arr[(m + 11) % 12];
    b = arr[m];
    t = 1 + f;
  }
  return a + (b - a) * t;
}
function raMJ(lat, dn) {
  var dr = 1 + 0.033 * Math.cos((2 * Math.PI * dn) / 365),
    dec = 0.409 * Math.sin((2 * Math.PI * dn) / 365 - 1.39);
  var x = clamp(-Math.tan(lat) * Math.tan(dec), -1, 1),
    ws = Math.acos(x);
  return 37.586 * dr * (ws * Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.sin(ws));
}
function hargreaves(lat, ms, tx, tn) {
  var dn = Math.round((ms - utc(new Date(ms).getUTCFullYear(), 0, 0)) / DAY);
  var e = 0.0023 * 0.408 * raMJ(lat, dn) * ((tx + tn) / 2 + 17.8) * Math.sqrt(Math.max(tx - tn, 2));
  return clamp(e, 0.6, 9);
}
/* Seeded weather generator: statistically plausible 25-year daily series from monthly normals.
   Two-state (wet/dry) Markov chain keeps realistic dry spells; yearly + monthly anomalies give
   dry/wet years. Deterministic per place so results are repeatable offline. */
function synth(p) {
  var reg = CLIM[regionOf(p)],
    y1 = new Date().getFullYear(),
    y0 = y1 - 25,
    t0 = utc(y0, 0, 1),
    n = Math.round((utc(y1, 0, 1) - t0) / DAY);
  var rnd = rng(Math.floor(Math.abs(p.la * 1000) + Math.abs(p.lo * 77)) * 7 + 13),
    lat = (p.la * Math.PI) / 180;
  var cv = [0.9, 0.9, 0.9, 0.8, 0.6, 0.35, 0.3, 0.3, 0.3, 0.4, 0.6, 0.8],
    ev = [9, 9, 10, 11, 13, 13, 13, 13, 14, 20, 20, 14];
  var r = new Array(n),
    tx = new Array(n),
    tn = new Array(n),
    et = new Array(n),
    i = 0,
    y,
    m,
    d,
    wet = false;
  for (y = y0; y < y1; y++) {
    var zy = gauss(rnd),
      dTy = gauss(rnd) * 0.5;
    for (m = 0; m < 12; m++) {
      var nd = dim(y, m),
        mult = Math.exp(cv[m] * (0.6 * zy + 0.8 * gauss(rnd)) - cv[m] * cv[m] * 0.5),
        tot = reg.r[m] * mult;
      var nr = clamp(tot / ev[m], 0.25, nd * 0.85),
        lam = nr / nd,
        amt = tot / nr,
        rho = 0.35;
      var pww = lam + rho * (1 - lam),
        pdw = lam * (1 - rho);
      for (d = 1; d <= nd; d++) {
        var ms = t0 + i * DAY;
        wet = rnd() < (wet ? pww : pdw);
        var rain = wet ? clamp(-amt * Math.log(1 - rnd()) + 0.3, 0.3, 190) : 0;
        var hi = mInterp(reg.tx, ms) + dTy + gauss(rnd) * 1.3 - (wet ? 2.4 : 0);
        var lo = mInterp(reg.tn, ms) + dTy * 0.6 + gauss(rnd) * (m >= 11 || m <= 1 ? 2 : 1) + (wet ? 0.5 : 0);
        if (hi < lo + 3) hi = lo + 3;
        r[i] = +rain.toFixed(1);
        tx[i] = +hi.toFixed(1);
        tn[i] = +lo.toFixed(1);
        et[i] = +(hargreaves(lat, ms, hi, lo) * (wet ? 0.7 : 1)).toFixed(2);
        i++;
      }
    }
  }
  return { t0: t0, n: n, r: r, tx: tx, tn: tn, et: et, live: false, y0: y0, y1: y1 - 1, reg: reg.nm };
}
