// Replays one season day by day, with the soil water it leaves.

'use strict';

// Window of daily weather for one analog year (+ live forecast + seasonal lean)
var MK = {};
function monthKeys(sow, len) {
  var k = sow + '|' + len;
  if (MK[k]) return MK[k];
  var a = new Array(len),
    j;
  for (j = 0; j < len; j++) a[j] = iso(sow + (j - SPIN) * DAY).slice(0, 7);
  MK[k] = a;
  return a;
}
function windowFor(D, Y, sow, H) {
  var sd = new Date(sow),
    m = sd.getUTCMonth(),
    dd = sd.getUTCDate();
  if (m === 1 && dd === 29) dd = 28;
  var C = D.C,
    F = D.F,
    S = D.S,
    i0 = Math.round((utc(Y, m, dd) - C.t0) / DAY),
    len = SPIN + H;
  if (i0 - SPIN < 0 || i0 + H > C.n) return null;
  var r = new Array(len),
    tx = new Array(len),
    tn = new Array(len),
    et = new Array(len),
    j,
    ix,
    fi,
    fi0 = F ? Math.round((sow - SPIN * DAY - F.t0) / DAY) : 0,
    mk = S ? monthKeys(sow, len) : null;
  for (j = 0; j < len; j++) {
    ix = i0 - SPIN + j;
    fi = fi0 + j;
    if (F && fi >= 0 && fi < F.n && F.r[fi] != null && F.tx[fi] != null && F.tn[fi] != null) {
      r[j] = F.r[fi];
      tx[j] = F.tx[fi];
      tn[j] = F.tn[fi];
      et[j] = F.et[fi] != null ? F.et[fi] : C.et[ix];
      continue;
    }
    r[j] = C.r[ix];
    tx[j] = C.tx[ix];
    tn[j] = C.tn[ix];
    et[j] = C.et[ix];
    if (mk) {
      var s = S.m[mk[j]];
      if (s) {
        r[j] *= s.rf;
        tx[j] += s.dT;
        tn[j] += s.dT;
        et[j] *= 1 + 0.03 * s.dT;
      }
    }
  }
  return { r: r, tx: tx, tn: tn, et: et };
}

// Daily soil-water bucket over one crop cycle
function sim(W, S_, cp, soil, irrig) {
  var H = S_.H,
    len = SPIN + H,
    taw = TAW[soil],
    drn = DRN[soil],
    ex = cp.ex || 0,
    hotX = Math.min(cp.hot + 4, 42);
  var SW = 0.4 * taw * 0.35,
    P = 0,
    stats = [],
    i,
    j;
  for (i = 0; i < S_.st.length; i++) stats.push(stat0());
  var events = [],
    runW = 0,
    runD = 0,
    rain10 = 0,
    rain5 = 0,
    rain15 = 0,
    sw0 = 0,
    d1 = 0,
    d2 = 0;
  for (j = 0; j < len; j++) {
    var rel = j - SPIN,
      rain = W.r[j],
      cap,
      kc,
      st = null,
      si = -1;
    if (rel < 0) {
      cap = taw * 0.35;
      kc = 0.3;
    } else {
      si = S_.idx[rel];
      st = stats[si];
      var rf = cp.per
        ? Math.min(1, 0.4 + (0.6 * rel) / H)
        : Math.min(1, 0.3 + 0.7 * Math.min(1, rel / (0.45 * H)));
      cap = taw * rf;
      kc = S_.st[si].kc;
    }
    var ro = rain > 25 ? (rain - 25) * 0.35 : 0;
    SW += rain - ro;
    var exc = 0;
    if (SW > cap) {
      exc = SW - cap;
      SW = cap;
    }
    P = Math.max(0, P + exc - drn);
    var etc = kc * W.et[j] + (rel >= 0 && ex && rel < 0.8 * H ? ex : 0);
    var frac = cap > 0 ? SW / cap : 0,
      ks = Math.min(1, frac / 0.5);
    if (irrig && rel >= 0 && frac < (ex ? 0.8 : 0.45)) {
      var app = (ex ? 1 : 0.9) * cap - SW;
      SW += app;
      st.irr += app;
      st.irrN++;
      events.push({ rel: rel, mm: app });
      ks = 1;
    }
    var eta = ks * etc;
    SW = Math.max(0, SW - eta);
    if (rain >= 1) runW++;
    else runW = 0;
    if (rain < 2.5) runD++;
    else runD = 0;
    d2 = d1;
    d1 = rain;
    if (st) {
      st.n++;
      st.rain += rain;
      st.tx += W.tx[j];
      st.tn += W.tn[j];
      st.etc += etc;
      st.eta += eta;
      if (ks < 0.7) st.stress++;
      if (W.tx[j] >= cp.hot) st.hot++;
      if (W.tx[j] >= hotX) st.hotX++;
      if (W.tn[j] <= cp.cold) st.cold++;
      if (rain >= 2.5) st.wet++;
      if (runW > st.wetRun) st.wetRun = runW;
      if (runD > st.dryRun) st.dryRun = runD;
      var r3 = rain + (j > 0 ? W.r[j - 1] : 0) + (j > 1 ? W.r[j - 2] : 0);
      if (r3 > st.r3) st.r3 = r3;
      if (P >= 25) st.wl++;
      if (rel < 10) rain10 += rain;
      if (rel < 5) rain5 += rain;
      if (rel >= H - 15) rain15 += rain;
      if (rel === 0) sw0 = cap > 0 ? SW / cap : 0;
    }
  }
  var tot = 0,
    n = 0;
  stats.forEach(function (s) {
    tot += s.irr;
    n += s.irrN;
  });
  return {
    st: stats,
    irr: { tot: tot, n: n, ev: events },
    rain10: rain10,
    rain5: rain5,
    rain15: rain15,
    sw0: sw0
  };
}
