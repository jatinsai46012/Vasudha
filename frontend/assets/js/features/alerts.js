// Send alert window. What was sent is listed in the notifications tab.

'use strict';

var alertModal = document.getElementById('bhAlertModal');
window.BH_ALERT_EMAILS = [];
function alertEmailInputs(prefix) {
  return [
    document.getElementById(prefix + 'Email1'),
    document.getElementById(prefix + 'Email2'),
    document.getElementById(prefix + 'Email3')
  ];
}
function readEmails(prefix) {
  var out = [];
  alertEmailInputs(prefix).forEach(function (i) {
    var v = ((i && i.value) || '').trim();
    if (v && out.indexOf(v) < 0) out.push(v);
  });
  return out;
}
function fillEmails(prefix, emails) {
  var ins = alertEmailInputs(prefix);
  (emails || []).slice(0, 3).forEach(function (e, i) {
    if (ins[i]) ins[i].value = e;
  });
}
function validEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}
function bhCsrf() {
  try {
    var m = document.cookie.match(/(?:^|; )bhoomi_csrf=([^;]*)/);
    return m ? decodeURIComponent(m[1]) : '';
  } catch (e) {
    return '';
  }
}
function bhFetch(url, opts, retried) {
  opts = opts || {};
  var h = {};
  var src = opts.headers || {};
  for (var k in src) h[k] = src[k];
  var t = bhCsrf();
  if (t && !h['X-CSRF-Token']) h['X-CSRF-Token'] = t;
  if (!h['Accept']) h['Accept'] = 'application/json';
  opts.headers = h;
  if (!opts.credentials) opts.credentials = 'same-origin';
  return fetch(url, opts).then(function (r) {
    if (r.status === 401 && !retried && url.indexOf('/api/auth/refresh') === -1) {
      return fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': bhCsrf() },
        credentials: 'same-origin',
        body: '{}'
      })
        .then(function (rr) {
          if (rr.ok) return bhFetch(url, opts, true);
          return r;
        })
        .catch(function () {
          return r;
        });
    }
    return r;
  });
}
window.bhFetch = bhFetch;
function loadAlertState(cb) {
  bhFetch(API + '/notifications/preferences', { headers: { Accept: 'application/json' } })
    .then(function (r) {
      return r.ok ? r.json() : null;
    })
    .catch(function () {
      return null;
    })
    .then(function (j) {
      var p = j && j.data && j.data.preferences;
      if (p) {
        window.BH_ALERT_EMAILS = (p.emails || []).slice(0, 3);
        window.BH_ALERT_PREFS = p;
        if (cb) cb(p);
      } else if (cb) cb(null);
    });
}
function openSendAlert(preset) {
  if (!alertModal) return;
  var err = document.getElementById('bhAlertErr'),
    ok = document.getElementById('bhAlertOk');
  if (err) err.textContent = '';
  if (ok) ok.textContent = '';
  if (preset) {
    var t = document.getElementById('bhAlertType');
    if (t && preset.alert_type) t.value = preset.alert_type;
    var subj = document.getElementById('bhAlertSubject');
    if (subj && preset.subject) subj.value = preset.subject;
    var msg = document.getElementById('bhAlertMessage');
    if (msg && preset.message) msg.value = preset.message;
  }
  var vil = document.getElementById('bhAlertVillage');
  if (vil && !vil.value && window.BH_LAST_PLACE && window.BH_LAST_PLACE.n) vil.value = window.BH_LAST_PLACE.n;
  alertModal.classList.add('on');
  loadAlertState(function (p) {
    if (!p) return;
    fillEmails('bhAlert', p.emails);
    if (vil && !vil.value && p.village) vil.value = p.village;
  });
  setTimeout(function () {
    var f = document.getElementById('bhAlertEmail1');
    if (f && !f.value) f.focus();
    else {
      var m = document.getElementById('bhAlertMessage');
      if (m && !m.value) m.focus();
    }
  }, 60);
}
function closeAlertModal() {
  if (alertModal) alertModal.classList.remove('on');
}
window.__openSendAlert = openSendAlert;
window.addEventListener('bh:open-alerts', function () {
  openSendAlert();
});
window.addEventListener('bh:send-alert', function (e) {
  openSendAlert((e && e.detail) || null);
});
document.addEventListener('click', function (e) {
  if (e.target.closest("[data-testid='email-alert-btn']")) {
    e.preventDefault();
    openSendAlert();
    return;
  }
  if (e.target.closest("[data-testid='email-alert-modal-close']")) {
    e.preventDefault();
    closeAlertModal();
    return;
  }
  if (e.target === alertModal) {
    closeAlertModal();
  }
});
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') {
    closeAlertModal();
  }
});
var alertForm = document.getElementById('bhAlertForm');
if (alertForm)
  alertForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var err = document.getElementById('bhAlertErr'),
      ok = document.getElementById('bhAlertOk');
    if (err) err.textContent = '';
    if (ok) ok.textContent = '';
    var emails = readEmails('bhAlert');
    var typeEl = document.getElementById('bhAlertType'),
      subjEl = document.getElementById('bhAlertSubject'),
      msgEl = document.getElementById('bhAlertMessage'),
      vilEl = document.getElementById('bhAlertVillage');
    var alertType = typeEl ? typeEl.value : 'weather';
    var subject = ((subjEl && subjEl.value) || '').trim();
    var message = ((msgEl && msgEl.value) || '').trim();
    var village = ((vilEl && vilEl.value) || '').trim();
    if (!emails.length) {
      if (err) err.textContent = 'Add at least one email address.';
      return;
    }
    for (var i = 0; i < emails.length; i++) {
      if (!validEmail(emails[i])) {
        if (err) err.textContent = 'Enter a valid email address: ' + emails[i];
        return;
      }
    }
    if (emails.length > 3) {
      if (err) err.textContent = 'You can add up to 3 email addresses.';
      return;
    }
    if (message.length < 5) {
      if (err) err.textContent = 'Write an alert message first.';
      if (msgEl) msgEl.focus();
      return;
    }
    var payload = { emails: emails, alert_type: alertType, message: message };
    if (subject) payload.subject = subject;
    if (village) payload.village = village;
    var btn = alertForm.querySelector("[data-testid='alert-submit-btn']");
    if (btn) btn.disabled = true;
    bhFetch(API + '/alerts/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
      .then(function (r) {
        return r
          .json()
          .then(function (j) {
            return { ok: r.ok, body: j };
          })
          .catch(function () {
            return { ok: false, body: null };
          });
      })
      .catch(function () {
        return { ok: false, body: null };
      })
      .then(function (res) {
        if (btn) btn.disabled = false;
        var body = res.body || {},
          data = body.data || {};
        if (body.ok) {
          if (ok) ok.textContent = body.message || 'Alert email sent.';
          if (msgEl) msgEl.value = '';
          if (subjEl) subjEl.value = '';
          window.BH_ALERT_EMAILS = emails.slice(0, 3);
          var failedList = (data.results || []).filter(function (x) {
            return !x.ok;
          });
          if (failedList.length && err)
            err.textContent =
              'Some emails failed: ' +
              failedList
                .map(function (x) {
                  return x.recipient + (x.detail ? ' (' + x.detail + ')' : '');
                })
                .join(', ');
        } else {
          if (err) err.textContent = body.message || body.error || 'Could not send the alert email.';
        }
      });
  });
loadAlertState(function (p) {
  if (p) window.BH_ALERT_EMAILS = (p.emails || []).slice(0, 3);
});
