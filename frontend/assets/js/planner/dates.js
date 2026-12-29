// Dates, averages and other small sums for the weather planner.

'use strict';

var DAY = 86400000,
  MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var WDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function p2(n) {
  return n < 10 ? '0' + n : '' + n;
}
function utc(y, m, d) {
  return Date.UTC(y, m, d);
}
function todayMs() {
  var n = new Date();
  return utc(n.getFullYear(), n.getMonth(), n.getDate());
}
function iso(ms) {
  var d = new Date(ms);
  return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate());
}
function fromIso(s) {
  var a = String(s).slice(0, 10).split('-');
  return utc(+a[0], +a[1] - 1, +a[2]);
}
function fD(ms) {
  var d = new Date(ms);
  return d.getUTCDate() + ' ' + MON[d.getUTCMonth()];
}
function fDY(ms) {
  var d = new Date(ms);
  return d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
}
function dow(ms) {
  return WDAY[new Date(ms).getUTCDay()];
}
function dim(y, m) {
  return new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
}
function pct(a, q) {
  if (!a.length) return 0;
  var s = a.slice().sort(function (x, y) {
      return x - y;
    }),
    i = (s.length - 1) * q,
    lo = Math.floor(i),
    hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}
function mean(a) {
  var s = 0,
    i;
  for (i = 0; i < a.length; i++) s += a[i];
  return a.length ? s / a.length : 0;
}
function r0(x) {
  return Math.round(x);
}
function te(t, cls) {
  var s = el('span', 'te' + (cls ? ' ' + cls : ''), t);
  s.setAttribute('lang', 'te');
  return s;
}
function rng(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(rnd) {
  var u = 1 - rnd(),
    v = rnd();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
