// Small helpers used by every part of the app.

'use strict';

var $ = function (s, r) {
  return (r || document).querySelector(s);
};
var el = function (t, c, x) {
  var n = document.createElement(t);
  if (c) n.className = c;
  if (x != null) n.textContent = x;
  return n;
};
var svgEl = function (t, a) {
  var n = document.createElementNS('http://www.w3.org/2000/svg', t);
  for (var k in a) n.setAttribute(k, a[k]);
  return n;
};
var clamp = function (v, a, b) {
  return v < a ? a : v > b ? b : v;
};
var fmt = function (n) {
  return n.toLocaleString('en-IN');
};
