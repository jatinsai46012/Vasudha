// What the planner is showing now.

'use strict';

// State
var ST = {
  place: null,
  ctx: null,
  ranked: null,
  data: {},
  token: 0,
  A: null,
  D: null,
  scanRes: null,
  sym: '',
  now: todayMs(),
  ready: false
};
function cropByName(n) {
  for (var i = 0; i < CROPS.length; i++) if (CROPS[i].n === n) return CROPS[i];
  return CROPS[0];
}
function nowOf(D) {
  return D && D.F ? D.F.t0 + D.F.iToday * DAY : todayMs();
}
function say(t, cls) {
  var s = $('#wpStatus');
  s.textContent = '';
  if (!t) return;
  var d = el('span', cls || 'wp-say', t);
  s.appendChild(d);
}
function errMsg(t) {
  $('#wpErr').textContent = t || '';
}
function scoreCol(v) {
  /* red → amber → green */
  var a = [194, 81, 47],
    b = [232, 196, 106],
    c = [143, 176, 86],
    t = clamp(v, 0, 100) / 100,
    f,
    g;
  if (t < 0.55) {
    f = a;
    g = b;
    t = t / 0.55;
  } else {
    f = b;
    g = c;
    t = (t - 0.55) / 0.45;
  }
  return (
    'rgb(' +
    r0(f[0] + (g[0] - f[0]) * t) +
    ',' +
    r0(f[1] + (g[1] - f[1]) * t) +
    ',' +
    r0(f[2] + (g[2] - f[2]) * t) +
    ')'
  );
}
function verdict(m) {
  return m >= 80
    ? ['Weather looks favourable', 'ok']
    : m >= 65
      ? ['Workable — manage the flagged risks', 'watch']
      : m >= 50
        ? ['Risky — change the date, crop or water plan', 'risk']
        : ['Weather works against this plan', 'severe'];
}
function sec(en, teT, eb) {
  var d = el('div', 'wp-sec');
  d.appendChild(el('p', 'eyebrow', eb));
  var h = el('h3', null, en + ' ');
  h.appendChild(te('· ' + teT, 'wp-h3te'));
  d.appendChild(h);
  return d;
}
function med(a) {
  return pct(a, 0.5);
}
