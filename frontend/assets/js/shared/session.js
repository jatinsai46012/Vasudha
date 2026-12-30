/* VASUDHA session fetch: CSRF header + one silent refresh
   Same behaviour as bhFetch in features.js, for pages that do not load it. */
(function () {
  'use strict';
  if (window.bhFetch) return;
  function csrf() {
    try {
      var m = document.cookie.match(/(?:^|; )bhoomi_csrf=([^;]*)/);
      return m ? decodeURIComponent(m[1]) : '';
    } catch (e) {
      return '';
    }
  }
  window.bhFetch = function bhFetch(url, opts, retried) {
    opts = opts || {};
    var h = {},
      src = opts.headers || {};
    for (var k in src) h[k] = src[k];
    var t = csrf();
    if (t) h['X-CSRF-Token'] = t;
    if (!h.Accept) h.Accept = 'application/json';
    opts.headers = h;
    if (!opts.credentials) opts.credentials = 'same-origin';
    return fetch(url, opts).then(function (r) {
      if (r.status !== 401 || retried) return r;
      return fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrf() },
        credentials: 'same-origin',
        body: '{}'
      })
        .then(function (rr) {
          return rr.ok ? bhFetch(url, opts, true) : r;
        })
        .catch(function () {
          return r;
        });
    });
  };
})();
