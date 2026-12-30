// Sends search words to the server so the village list can be improved.

'use strict';

// Search log: sends what people search to YOUR server (bhoomi_server.py)
var BH_SERVER = /^https?:$/.test(location.protocol) ? location.origin : 'http://127.0.0.1:8787';
window.__BH_API__ = BH_SERVER;
var LOG_URL = BH_SERVER; /* search log goes to bhoomi_server.py. Set "" to turn logging off */
var LOGQ = [],
  logBusy = false,
  logT = 0;
var logSid = (function () {
  var r = Math.random().toString(36).slice(2) + Date.now().toString(36);
  try {
    var k = localStorage.getItem('bhoomi_sid');
    if (!k) {
      k = r;
      localStorage.setItem('bhoomi_sid', k);
    }
    return k;
  } catch (e) {
    return r;
  }
})();
function flushLog() {
  if (!LOG_URL || logBusy || !LOGQ.length || typeof fetch !== 'function') return;
  logBusy = true;
  var n = LOGQ.length,
    batch = LOGQ.slice(0, n);
  fetch(LOG_URL.replace(/\/+$/, '') + '/log', {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify(batch),
    keepalive: true
  })
    .then(function (r) {
      if (r.ok) LOGQ.splice(0, n);
      logBusy = false;
    })
    .catch(function () {
      logBusy = false;
    });
}
function logEv(type, d) {
  if (!LOG_URL) return;
  d.type = type;
  d.sid = logSid;
  d.ts = new Date().toISOString();
  LOGQ.push(d);
  if (LOGQ.length > 200) LOGQ.shift();
  flushLog();
}
function logSearch(v, n) {
  clearTimeout(logT);
  logT = setTimeout(function () {
    var f = $('#dFilter').value;
    logEv('search', { q: v.trim().slice(0, 80), n: n, f: f === '' ? '' : DIST[+f] });
  }, 1500);
}
window.addEventListener('online', flushLog);
