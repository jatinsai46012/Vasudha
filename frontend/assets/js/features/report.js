// Report tab: write a report message about the web app and email it to TeamVasudha.
// It also sets an automatic daily or weekly account report email to your own inbox.

'use strict';

(function () {
  var modal = document.getElementById('bhReportModal');
  if (!modal) return;
  var form = document.getElementById('bhReportForm');
  var subjEl = document.getElementById('bhReportSubject');
  var msgEl = document.getElementById('bhReportMessage');
  var errEl = document.getElementById('bhReportErr');
  var okEl = document.getElementById('bhReportOk');
  var btn = form ? form.querySelector("[data-testid='report-submit-btn']") : null;
  var schedForm = document.getElementById('bhReportSchedForm');
  var schedFreq = document.getElementById('bhReportSchedFreq');
  var schedDay = document.getElementById('bhReportSchedDay');
  var schedDayRow = document.getElementById('bhReportSchedDayRow');
  var schedErr = document.getElementById('bhReportSchedErr');
  var schedOk = document.getElementById('bhReportSchedOk');
  var schedBtn = schedForm ? schedForm.querySelector("[data-testid='report-sched-save']") : null;

  function readJson(r) {
    return r
      .json()
      .then(function (j) {
        return { ok: r.ok, body: j };
      })
      .catch(function () {
        return { ok: false, body: null };
      });
  }
  function clearMsg() {
    if (errEl) errEl.textContent = '';
    if (okEl) okEl.textContent = '';
  }
  function clearSchedMsg() {
    if (schedErr) schedErr.textContent = '';
    if (schedOk) schedOk.textContent = '';
  }
  function whenText(value) {
    if (!value) return '';
    var d = new Date(value);
    return isNaN(d.getTime()) ? '' : d.toLocaleString();
  }
  function toggleDay() {
    if (schedDayRow) schedDayRow.hidden = !schedFreq || schedFreq.value !== 'weekly';
  }
  function loadSchedule() {
    if (!schedFreq) return;
    bhFetch(API + '/reports/schedule', { headers: { Accept: 'application/json' } })
      .then(readJson)
      .catch(function () {
        return { ok: false, body: null };
      })
      .then(function (res) {
        var s = res.body && res.body.data && res.body.data.schedule;
        clearSchedMsg();
        if (s && s.is_active) {
          schedFreq.value = s.frequency === 'weekly' ? 'weekly' : 'daily';
          if (schedDay) schedDay.value = String(s.day_of_week == null ? 0 : s.day_of_week);
          var next = whenText(s.next_run_at);
          if (schedOk && next) schedOk.textContent = 'Next report: ' + next;
        } else {
          schedFreq.value = 'off';
        }
        toggleDay();
      });
  }
  function openReport() {
    clearMsg();
    clearSchedMsg();
    loadSchedule();
    modal.classList.add('on');
    setTimeout(function () {
      if (msgEl && !msgEl.value) msgEl.focus();
    }, 60);
  }
  function closeReport() {
    modal.classList.remove('on');
  }
  window.__openReport = openReport;
  window.addEventListener('bh:open-report', function () {
    openReport();
  });
  document.addEventListener('click', function (e) {
    if (e.target.closest("[data-testid='report-email-modal-close']")) {
      e.preventDefault();
      closeReport();
      return;
    }
    if (e.target === modal) closeReport();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeReport();
  });
  if (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      clearMsg();
      var subject = ((subjEl && subjEl.value) || '').trim();
      var message = ((msgEl && msgEl.value) || '').trim();
      if (message.length < 5) {
        if (errEl) errEl.textContent = 'Write a report message first.';
        if (msgEl) msgEl.focus();
        return;
      }
      var payload = { message: message };
      if (subject) payload.subject = subject;
      if (btn) btn.disabled = true;
      bhFetch(API + '/reports/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
        .then(readJson)
        .catch(function () {
          return { ok: false, body: null };
        })
        .then(function (res) {
          if (btn) btn.disabled = false;
          var body = res.body || {};
          if (res.ok && body.ok) {
            if (okEl) okEl.textContent = body.message || 'Report sent to TeamVasudha.';
            if (msgEl) msgEl.value = '';
            if (subjEl) subjEl.value = '';
          } else {
            if (errEl) errEl.textContent = body.message || body.error || 'Could not send the report email.';
          }
        });
    });
  }
  if (schedForm && schedFreq) {
    schedFreq.addEventListener('change', toggleDay);
    schedForm.addEventListener('submit', function (e) {
      e.preventDefault();
      clearSchedMsg();
      var mode = schedFreq.value;
      var request;
      if (mode === 'off') {
        request = bhFetch(API + '/reports/schedule', { method: 'DELETE' });
      } else {
        var payload = { frequency: mode };
        if (mode === 'weekly') payload.day_of_week = parseInt((schedDay && schedDay.value) || '0', 10) || 0;
        request = bhFetch(API + '/reports/schedule', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      }
      if (schedBtn) schedBtn.disabled = true;
      request
        .then(readJson)
        .catch(function () {
          return { ok: false, body: null };
        })
        .then(function (res) {
          if (schedBtn) schedBtn.disabled = false;
          var body = res.body || {},
            data = body.data || {};
          if (res.ok && body.ok) {
            if (schedOk) {
              if (mode === 'off') {
                schedOk.textContent = 'Automatic report emails are off.';
              } else {
                var next = whenText(data.schedule && data.schedule.next_run_at);
                schedOk.textContent =
                  (body.message || 'Report schedule saved.') + (next ? ' Next report: ' + next : '');
              }
            }
          } else if (schedErr) {
            schedErr.textContent = body.message || body.error || 'Could not save the report schedule.';
          }
        });
    });
  }
})();
