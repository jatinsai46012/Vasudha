// Small helpers for the story page.

'use strict';

var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
function $(s, c) {
  return (c || document).querySelector(s);
}
function $$(s, c) {
  return Array.prototype.slice.call((c || document).querySelectorAll(s));
}
function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}
function on(el, ev, fn, opt) {
  if (el) el.addEventListener(ev, fn, opt || false);
}
