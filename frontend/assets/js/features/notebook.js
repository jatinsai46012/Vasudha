// Field notebook: saved records, reports and planner tasks.

'use strict';

// Workspace: field records, reports, planner tasks
var lastAnalysis = null,
  lastPlanner = null,
  recordsCache = [],
  reportsCache = [],
  tasksCache = [];
function wsEl(tag, cls, text) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function wsFetchJson(url, opts) {
  return bhFetch(url, opts)
    .then(function (r) {
      return r
        .json()
        .then(function (j) {
          return { ok: r.ok, status: r.status, body: j };
        })
        .catch(function () {
          return { ok: r.ok, status: r.status, body: null };
        });
    })
    .catch(function () {
      return { ok: false, status: 0, body: null };
    });
}
function wsErrText(res, fallback) {
  var b = res && res.body;
  if (b && b.errors) {
    for (var k in b.errors) {
      if (b.errors[k]) return String(b.errors[k]);
    }
  }
  if (b && (b.error || b.message)) return String(b.error || b.message);
  if (res && res.status === 401) return 'Please sign in again to use this feature.';
  if (res && res.status === 403) return 'Please verify your email address first.';
  return fallback;
}
function wsMsg(errId, okId, err, ok) {
  var e = document.getElementById(errId),
    o = document.getElementById(okId);
  if (e) e.textContent = err || '';
  if (o) o.textContent = ok || '';
}
function cleanPlace(v) {
  return String(v == null ? '' : v)
    .replace(/[^\w\u0C00-\u0C7F .'\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
var WS_WATER = { canal: 'canal', bore: 'borewell', tank: 'tank', rain: 'rain' };
var WS_FERT = { none: 'none', organic: 'organic', chemical: 'chemical', both: 'both' };
function buildRecordPayload(a) {
  if (!a) return { error: 'Run the field reading first, then save it.' };
  var village = cleanPlace(a.placeName),
    district = cleanPlace(a.district),
    soil = String(a.soilName || '').trim();
  if (village.length < 2) return { error: 'Pick a village in the search box first.' };
  if (district.length < 2) return { error: 'District is missing for this place.' };
  if (soil.length < 2) return { error: 'Soil type is missing.' };
  var ci = {};
  var crop = String(a.topCrop || '')
    .trim()
    .slice(0, 80);
  if (crop) ci.crop_name = crop;
  if (a.season) ci.season = String(a.season).toLowerCase();
  if (WS_WATER[a.water]) ci.irrigation_source = WS_WATER[a.water];
  var prev = String(a.prevCrop || '').trim();
  if (prev) ci.previous_crop = prev.slice(0, 80);
  if (WS_FERT[a.fert]) ci.fertilizer_use = WS_FERT[a.fert];
  var notes =
    'Workbench reading: plot ' +
    a.area +
    ' ' +
    a.unit +
    ' (' +
    Number(a.areaAc || 0).toFixed(2) +
    ' ac), priority ' +
    a.goal +
    (a.topCrop ? ', top crop ' + a.topCrop : '') +
    '.';
  ci.notes = notes.slice(0, 300);
  var payload = {
    field_name: (village + ' field').slice(0, 80),
    soil_type: soil,
    village: village,
    district: district,
    crop_information: ci
  };
  if (
    typeof a.latitude === 'number' &&
    isFinite(a.latitude) &&
    typeof a.longitude === 'number' &&
    isFinite(a.longitude)
  ) {
    payload.latitude = a.latitude;
    payload.longitude = a.longitude;
  }
  return { payload: payload };
}
function saveRecord(recordId, btn) {
  var built = buildRecordPayload(lastAnalysis);
  if (built.error) {
    wsMsg('bhRecordsErr', 'bhRecordsOk', built.error, '');
    return;
  }
  if (btn) btn.disabled = true;
  wsMsg('bhRecordsErr', 'bhRecordsOk', '', '');
  var url = API + '/agriculture/records' + (recordId ? '/' + encodeURIComponent(recordId) : '');
  wsFetchJson(url, {
    method: recordId ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(built.payload)
  }).then(function (res) {
    if (btn) btn.disabled = false;
    if (!res.ok) {
      wsMsg('bhRecordsErr', 'bhRecordsOk', wsErrText(res, 'Could not save the field record.'), '');
      return;
    }
    wsMsg(
      'bhRecordsErr',
      'bhRecordsOk',
      '',
      recordId ? 'Field record updated with the latest reading.' : 'Field record saved to your account.'
    );
    loadRecords();
  });
}
function loadRecords() {
  var list = document.getElementById('bhRecordsList');
  if (!list) return;
  wsFetchJson(API + '/agriculture/records?per_page=50').then(function (res) {
    if (!res.ok) {
      wsMsg('bhRecordsErr', 'bhRecordsOk', wsErrText(res, 'Could not load saved field records.'), '');
      recordsCache = [];
      renderRecords();
      return;
    }
    var data = (res.body && res.body.data) || {};
    recordsCache = data.records || [];
    var total =
      data.pagination && data.pagination.total != null ? data.pagination.total : recordsCache.length;
    var meta = document.getElementById('bhRecordsMeta');
    if (meta) meta.textContent = total + ' saved';
    renderRecords();
  });
}
function renderRecords() {
  var list = document.getElementById('bhRecordsList');
  if (!list) return;
  list.textContent = '';
  if (!recordsCache.length) {
    list.appendChild(
      wsEl(
        'p',
        'bh-empty',
        'No saved field records yet. Run the field reading above and press “Save field record”.'
      )
    );
    syncReportRecords();
    return;
  }
  recordsCache.forEach(function (r) {
    var row = wsEl('div', 'bh-record');
    var head = wsEl('div', 'bh-record-head');
    head.appendChild(wsEl('b', 'bh-record-title', r.record_name || r.field_name || 'Field record'));
    head.appendChild(wsEl('span', 'bh-badge ok', 'Saved'));
    row.appendChild(head);
    var ci = r.crop_information || {},
      parts = [];
    if (r.village) parts.push(r.village);
    if (r.district) parts.push(r.district);
    if (r.soil_type) parts.push(r.soil_type);
    if (ci.crop_name) parts.push('Crop: ' + ci.crop_name);
    if (ci.season) parts.push('Season: ' + ci.season);
    if (ci.irrigation_source) parts.push('Water: ' + ci.irrigation_source);
    if (r.updated_at) parts.push('Updated ' + new Date(r.updated_at).toLocaleString());
    row.appendChild(wsEl('p', 'bh-record-meta', parts.join(' · ')));
    if (ci.notes) row.appendChild(wsEl('p', 'bh-record-notes', ci.notes));
    var acts = wsEl('div', 'bh-record-actions');
    var upd = wsEl('button', 'bh-btn-sm', 'Update with latest reading');
    upd.type = 'button';
    upd.setAttribute('data-record-update', r.id);
    upd.disabled = !lastAnalysis;
    upd.title = lastAnalysis
      ? 'Replace this record with the current workbench reading'
      : 'Run the field reading first';
    acts.appendChild(upd);
    var rep = wsEl('button', 'bh-btn-sm', 'New field report');
    rep.type = 'button';
    rep.setAttribute('data-record-report', r.id);
    acts.appendChild(rep);
    var del = wsEl('button', 'bh-btn-sm danger', 'Delete');
    del.type = 'button';
    del.setAttribute('data-record-delete', r.id);
    acts.appendChild(del);
    row.appendChild(acts);
    list.appendChild(row);
  });
  syncReportRecords();
}
window.addEventListener('bh:analysis', function (e) {
  lastAnalysis = e.detail || null;
  var btn = document.getElementById('bhSaveRecord');
  if (btn) btn.disabled = !lastAnalysis;
  var note = document.getElementById('bhSaveNote');
  if (note)
    note.textContent = lastAnalysis
      ? 'Reading ready — save it to your account.'
      : 'Run the reading above to save this field to your account.';
  document.querySelectorAll('[data-record-update]').forEach(function (b) {
    b.disabled = !lastAnalysis;
    b.title = lastAnalysis
      ? 'Replace this record with the current workbench reading'
      : 'Run the field reading first';
  });
});
function syncReportRecords() {
  var sel = document.getElementById('bhReportRecord');
  if (!sel) return;
  var cur = sel.value;
  sel.textContent = '';
  var o = wsEl('option', null, 'Choose a saved field record…');
  o.value = '';
  sel.appendChild(o);
  recordsCache.forEach(function (r) {
    var op = wsEl(
      'option',
      null,
      (r.record_name || r.field_name || 'Field record') + ' · ' + (r.village || '')
    );
    op.value = r.id;
    sel.appendChild(op);
  });
  if (
    cur &&
    recordsCache.some(function (r) {
      return r.id === cur;
    })
  )
    sel.value = cur;
}
function reportLabel(t) {
  return t === 'field_summary'
    ? 'Field summary'
    : t === 'soil_weather'
      ? 'Soil & weather'
      : t === 'account_overview'
        ? 'Account overview'
        : String(t || 'Report');
}
function loadReports() {
  var list = document.getElementById('bhReportsList');
  if (!list) return;
  wsFetchJson(API + '/reports?per_page=20').then(function (res) {
    if (!res.ok) {
      wsMsg('bhReportsErr', 'bhReportsOk', wsErrText(res, 'Could not load reports.'), '');
      reportsCache = [];
      renderReports();
      return;
    }
    reportsCache = ((res.body && res.body.data) || {}).reports || [];
    var meta = document.getElementById('bhReportsMeta');
    if (meta) meta.textContent = reportsCache.length + ' report' + (reportsCache.length === 1 ? '' : 's');
    renderReports();
  });
}
function reportAnalysisList(title, items, testid) {
  if (!items || !items.length) return null;
  var wrap = wsEl('div', 'bh-report-ai-list');
  wrap.setAttribute('data-testid', testid);
  wrap.appendChild(wsEl('p', 'bh-report-ai-label', title));
  var ul = wsEl('ul', 'bh-report-ai-items');
  items.forEach(function (item) {
    if (item) ul.appendChild(wsEl('li', '', String(item)));
  });
  wrap.appendChild(ul);
  return wrap;
}
function reportAnalysisBlock(ai) {
  if (!ai || !ai.available) return null;
  var hasSummary = !!ai.summary;
  var actions = Array.isArray(ai.actions) ? ai.actions.filter(Boolean) : [];
  var watch = Array.isArray(ai.watch) ? ai.watch.filter(Boolean) : [];
  if (!hasSummary && !actions.length && !watch.length) return null;
  var box = wsEl('div', 'bh-report-ai');
  box.setAttribute('data-testid', 'report-analysis');
  box.appendChild(wsEl('p', 'bh-report-ai-title', 'AI analysis'));
  if (hasSummary) box.appendChild(wsEl('p', 'bh-report-ai-summary', ai.summary));
  var actBlock = reportAnalysisList('Action steps', actions, 'report-analysis-actions');
  if (actBlock) box.appendChild(actBlock);
  var watchBlock = reportAnalysisList('Watch points', watch, 'report-analysis-watch');
  if (watchBlock) box.appendChild(watchBlock);
  return box;
}
function renderReports() {
  var list = document.getElementById('bhReportsList');
  if (!list) return;
  list.textContent = '';
  if (!reportsCache.length) {
    list.appendChild(
      wsEl(
        'p',
        'bh-empty',
        'No reports yet. Generate a PDF from your saved field records or an account overview.'
      )
    );
    return;
  }
  reportsCache.forEach(function (r) {
    var row = wsEl('div', 'bh-record');
    var head = wsEl('div', 'bh-record-head');
    head.appendChild(wsEl('b', 'bh-record-title', reportLabel(r.report_type)));
    head.appendChild(wsEl('span', 'bh-badge ok', String(r.status || 'completed')));
    row.appendChild(head);
    if (r.generated_at)
      row.appendChild(wsEl('p', 'bh-record-meta', 'Generated ' + new Date(r.generated_at).toLocaleString()));
    var aiBlock = reportAnalysisBlock(r.analysis);
    if (aiBlock) row.appendChild(aiBlock);
    if (r.has_file && r.download_url) {
      var a = wsEl('a', 'bh-btn-sm', 'Download PDF');
      a.href = r.download_url;
      a.target = '_blank';
      a.rel = 'noopener';
      a.setAttribute('data-testid', 'report-download');
      row.appendChild(a);
    }
    list.appendChild(row);
  });
}
function generateReport(type, recordId, btn) {
  wsMsg('bhReportsErr', 'bhReportsOk', '', '');
  if (type !== 'account_overview' && !recordId) {
    wsMsg('bhReportsErr', 'bhReportsOk', 'Choose or save a field record first.', '');
    return;
  }
  var body = { report_type: type };
  if (recordId) body.record_id = recordId;
  if (btn) btn.disabled = true;
  wsFetchJson(API + '/reports/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }).then(function (res) {
    if (btn) btn.disabled = false;
    if (!res.ok) {
      wsMsg('bhReportsErr', 'bhReportsOk', wsErrText(res, 'Could not generate the report.'), '');
      return;
    }
    wsMsg('bhReportsErr', 'bhReportsOk', '', 'Report generated. Download it below.');
    loadReports();
  });
}
window.addEventListener('bh:planner-result', function (e) {
  lastPlanner = e.detail || null;
});
function loadTasks() {
  var list = document.getElementById('bhTasksList');
  if (!list) return;
  wsFetchJson(API + '/planner/tasks?per_page=100').then(function (res) {
    if (!res.ok) {
      wsMsg('bhTasksErr', 'bhTasksOk', wsErrText(res, 'Could not load saved tasks.'), '');
      tasksCache = [];
      renderTasks();
      return;
    }
    tasksCache = ((res.body && res.body.data) || {}).tasks || [];
    var meta = document.getElementById('bhTasksMeta');
    if (meta) meta.textContent = tasksCache.length + ' task' + (tasksCache.length === 1 ? '' : 's');
    renderTasks();
  });
}
function renderTasks() {
  var list = document.getElementById('bhTasksList');
  if (!list) return;
  list.textContent = '';
  if (!tasksCache.length) {
    list.appendChild(
      wsEl(
        'p',
        'bh-empty',
        'No saved tasks yet. Pick a crop and sowing date above, then save the weather plan as a task.'
      )
    );
    return;
  }
  tasksCache.forEach(function (t) {
    var row = wsEl(
      'div',
      'bh-record' + (t.status === 'done' ? ' done' : t.status === 'cancelled' ? ' cancelled' : '')
    );
    var head = wsEl('div', 'bh-record-head');
    head.appendChild(wsEl('b', 'bh-record-title', t.title || 'Task'));
    head.appendChild(
      wsEl('span', 'bh-badge' + (t.status === 'done' ? ' ok' : ''), String(t.status || 'planned'))
    );
    row.appendChild(head);
    var meta = [t.task_date, t.crop_name].filter(Boolean).join(' · ');
    if (meta) row.appendChild(wsEl('p', 'bh-record-meta', meta));
    if (t.notes) row.appendChild(wsEl('p', 'bh-record-notes', t.notes));
    var acts = wsEl('div', 'bh-record-actions');
    if (t.status !== 'done') {
      var bd = wsEl('button', 'bh-btn-sm', 'Mark done');
      bd.type = 'button';
      bd.setAttribute('data-task-status', 'done');
      bd.setAttribute('data-task-id', t.id);
      acts.appendChild(bd);
    }
    if (t.status !== 'planned') {
      var bp = wsEl('button', 'bh-btn-sm', 'Reopen');
      bp.type = 'button';
      bp.setAttribute('data-task-status', 'planned');
      bp.setAttribute('data-task-id', t.id);
      acts.appendChild(bp);
    }
    if (t.status !== 'cancelled') {
      var bc = wsEl('button', 'bh-btn-sm', 'Cancel');
      bc.type = 'button';
      bc.setAttribute('data-task-status', 'cancelled');
      bc.setAttribute('data-task-id', t.id);
      acts.appendChild(bc);
    }
    var bdel = wsEl('button', 'bh-btn-sm danger', 'Delete');
    bdel.type = 'button';
    bdel.setAttribute('data-task-delete', t.id);
    acts.appendChild(bdel);
    row.appendChild(acts);
    list.appendChild(row);
  });
}
function showAlertsBanner() {
  try {
    if (!window.URLSearchParams) return;
    var q = new URLSearchParams(window.location.search || '');
    var st = q.get('alerts');
    if (!st) return;
    var msg =
      st === 'unsubscribed'
        ? 'You have been unsubscribed from weather alerts for that address.'
        : 'That alert link is invalid or has expired.';
    var old = document.getElementById('bhAlertsBanner');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var box = wsEl('div', 'bh-alert-banner' + (st === 'invalid' ? ' bad' : ''), msg);
    box.id = 'bhAlertsBanner';
    box.setAttribute('role', 'status');
    box.setAttribute('data-testid', 'alert-banner');
    var x = wsEl('button', 'bh-alert-banner-x', '×');
    x.type = 'button';
    x.setAttribute('aria-label', 'Dismiss');
    x.addEventListener('click', function () {
      if (box.parentNode) box.parentNode.removeChild(box);
    });
    box.appendChild(x);
    document.body.appendChild(box);
    q.delete('alerts');
    if (window.history && history.replaceState) {
      var qs = q.toString();
      history.replaceState(null, '', window.location.pathname + (qs ? '?' + qs : '') + window.location.hash);
    }
  } catch (e) {}
}
document.addEventListener('click', function (e) {
  var upd = e.target.closest('[data-record-update]');
  if (upd) {
    e.preventDefault();
    saveRecord(upd.getAttribute('data-record-update'), upd);
    return;
  }
  var rep = e.target.closest('[data-record-report]');
  if (rep) {
    e.preventDefault();
    generateReport('field_summary', rep.getAttribute('data-record-report'), rep);
    return;
  }
  var del = e.target.closest('[data-record-delete]');
  if (del) {
    e.preventDefault();
    if (del.disabled) return;
    del.disabled = true;
    wsMsg('bhRecordsErr', 'bhRecordsOk', '', '');
    wsFetchJson(API + '/agriculture/records/' + encodeURIComponent(del.getAttribute('data-record-delete')), {
      method: 'DELETE'
    }).then(function (res) {
      if (!res.ok) {
        del.disabled = false;
        wsMsg('bhRecordsErr', 'bhRecordsOk', wsErrText(res, 'Could not delete the record.'), '');
        return;
      }
      wsMsg('bhRecordsErr', 'bhRecordsOk', '', 'Field record deleted.');
      loadRecords();
    });
    return;
  }
  var st = e.target.closest('[data-task-status]');
  if (st) {
    e.preventDefault();
    var id = st.getAttribute('data-task-id');
    st.disabled = true;
    wsMsg('bhTasksErr', 'bhTasksOk', '', '');
    wsFetchJson(API + '/planner/tasks/' + encodeURIComponent(id), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: st.getAttribute('data-task-status') })
    }).then(function (res) {
      if (!res.ok) {
        st.disabled = false;
        wsMsg('bhTasksErr', 'bhTasksOk', wsErrText(res, 'Could not update the task.'), '');
        return;
      }
      wsMsg('bhTasksErr', 'bhTasksOk', '', 'Task updated.');
      loadTasks();
    });
    return;
  }
  var td = e.target.closest('[data-task-delete]');
  if (td) {
    e.preventDefault();
    td.disabled = true;
    wsMsg('bhTasksErr', 'bhTasksOk', '', '');
    wsFetchJson(API + '/planner/tasks/' + encodeURIComponent(td.getAttribute('data-task-delete')), {
      method: 'DELETE'
    }).then(function (res) {
      if (!res.ok) {
        td.disabled = false;
        wsMsg('bhTasksErr', 'bhTasksOk', wsErrText(res, 'Could not delete the task.'), '');
        return;
      }
      wsMsg('bhTasksErr', 'bhTasksOk', '', 'Task deleted.');
      loadTasks();
    });
    return;
  }
});
var saveRecBtn = document.getElementById('bhSaveRecord');
if (saveRecBtn)
  saveRecBtn.addEventListener('click', function () {
    saveRecord('', saveRecBtn);
  });
var rOverview = document.getElementById('bhGenOverview');
if (rOverview)
  rOverview.addEventListener('click', function () {
    generateReport('account_overview', '', rOverview);
  });
var rField = document.getElementById('bhGenField');
if (rField)
  rField.addEventListener('click', function () {
    var sel = document.getElementById('bhReportRecord');
    generateReport('field_summary', sel ? sel.value : '', rField);
  });
var rSoil = document.getElementById('bhGenSoil');
if (rSoil)
  rSoil.addEventListener('click', function () {
    var sel = document.getElementById('bhReportRecord');
    generateReport('soil_weather', sel ? sel.value : '', rSoil);
  });
var addTaskBtn = document.getElementById('bhAddTask');
if (addTaskBtn)
  addTaskBtn.addEventListener('click', function () {
    wsMsg('bhTasksErr', 'bhTasksOk', '', '');
    if (!lastPlanner) {
      wsMsg(
        'bhTasksErr',
        'bhTasksOk',
        'Calculate the weather outlook above first, then save it as a task.',
        ''
      );
      return;
    }
    var crop = String(lastPlanner.crop || '').trim(),
      date = String(lastPlanner.sowDate || '').trim(),
      place = String(lastPlanner.place || '').trim();
    if (!crop || !date) {
      wsMsg(
        'bhTasksErr',
        'bhTasksOk',
        'The weather plan is not ready yet. Wait for the calculation to finish.',
        ''
      );
      return;
    }
    var title = (crop + ' sowing at ' + place).slice(0, 120);
    if (title.length < 2) title = (crop + ' sowing').slice(0, 120);
    var notes =
      'Weather planner' +
      (lastPlanner.fit != null ? ' · weather fit ' + lastPlanner.fit + '/100' : '') +
      (lastPlanner.badRisk != null ? ' · bad-year risk ' + lastPlanner.badRisk + '%' : '') +
      (lastPlanner.district ? ' · ' + lastPlanner.district + ' district' : '');
    var payload = {
      title: title,
      crop_name: crop.slice(0, 80),
      task_date: date,
      notes: notes.slice(0, 1000),
      status: 'planned'
    };
    addTaskBtn.disabled = true;
    wsFetchJson(API + '/planner/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (res) {
      addTaskBtn.disabled = false;
      if (!res.ok) {
        wsMsg('bhTasksErr', 'bhTasksOk', wsErrText(res, 'Could not save the task.'), '');
        return;
      }
      wsMsg('bhTasksErr', 'bhTasksOk', '', 'Weather plan saved as a task for ' + date + '.');
      loadTasks();
    });
  });
showAlertsBanner();
loadRecords();
loadReports();
loadTasks();
