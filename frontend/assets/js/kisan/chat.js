// VASUDHA Kisan Bot: soil report scan, soil photo, chat
(function () {
  'use strict';

  var root = document.getElementById('kisan');
  if (!root) return;

  var API = (window.__BH_API__ || '') + '/api';
  var AI_ON = false;
  var SCANS = [];
  var ACTIVE = null;
  var RECORDS = [];
  var BUSY = false;

  var READ_KEYS = [
    'ph',
    'ec',
    'organic_carbon',
    'nitrogen',
    'phosphorus',
    'potassium',
    'zinc',
    'iron',
    'moisture',
    'temperature'
  ];
  var READ_LABELS = {
    ph: 'pH',
    ec: 'EC',
    organic_carbon: 'Organic carbon',
    nitrogen: 'Nitrogen (N)',
    phosphorus: 'Phosphorus (P)',
    potassium: 'Potassium (K)',
    zinc: 'Zinc',
    iron: 'Iron',
    moisture: 'Moisture',
    temperature: 'Soil temperature'
  };
  var READ_UNITS = {
    ph: '',
    ec: 'dS/m',
    organic_carbon: '%',
    nitrogen: 'kg/ha',
    phosphorus: 'kg/ha',
    potassium: 'kg/ha',
    zinc: 'ppm',
    iron: 'ppm',
    moisture: '%',
    temperature: '°C'
  };
  var SOIL_TYPES = [
    'Deltaic Alluvial',
    'Coastal Sandy Saline',
    'Black Cotton (Regur)',
    'Red Sandy Loam',
    'Red Loamy',
    'Lateritic Red',
    'Mixed Red & Black (Dubba)'
  ];

  function $(id) {
    return document.getElementById(id);
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function parseJson(r) {
    return r
      .json()
      .then(function (j) {
        return { ok: r.ok, status: r.status, body: j };
      })
      .catch(function () {
        return { ok: r.ok, status: r.status, body: null };
      });
  }
  function fetchJson(url, opts) {
    opts = opts || {};
    var fn =
      window.bhFetch ||
      function (u, o) {
        o.credentials = o.credentials || 'same-origin';
        return fetch(u, o);
      };
    return fn(url, opts)
      .then(parseJson)
      .catch(function () {
        return { ok: false, status: 0, body: null };
      });
  }
  function errText(res, fallback) {
    var b = res && res.body;
    if (b && b.errors) {
      for (var k in b.errors) {
        if (b.errors[k]) return String(b.errors[k]);
      }
    }
    if (b && (b.error || b.message)) return String(b.error || b.message);
    if (res && res.status === 401) return 'Please sign in again to use this feature.';
    if (res && res.status === 403) return 'Please verify your email address first.';
    if (res && res.status === 413) return 'Image is too large. Maximum size is 5 MB.';
    if (res && res.status === 429) return 'Too many requests. Wait a minute and try again.';
    return fallback;
  }
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function kindLabel(kind) {
    return kind === 'report' ? 'Soil report' : 'Soil photo';
  }
  function scanSummary(scan) {
    if (scan.kind === 'report') {
      var r = scan.readings || {},
        parts = [];
      ['ph', 'nitrogen', 'phosphorus', 'potassium', 'organic_carbon'].forEach(function (k) {
        if (r[k] != null)
          parts.push((k === 'ph' ? 'pH ' : k.charAt(0).toUpperCase() + k.slice(1, 4) + ' ') + r[k]);
      });
      return parts.join(' · ') || 'Soil report';
    }
    return scan.soil_type || 'Soil photo';
  }

  /* tells the page (bot, sky, status line) what the chat is doing */
  function signal(type, data) {
    var d = data || {};
    d.type = type;
    try {
      window.dispatchEvent(new CustomEvent('kisan', { detail: d }));
    } catch (e) {}
  }
  function calm() {
    return (
      document.body.classList.contains('rm') ||
      !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    );
  }

  function showScanErr(msg) {
    var e = $('kScanErr'),
      o = $('kScanOk');
    if (e) e.textContent = msg || '';
    if (o) o.textContent = '';
  }
  function showScanOk(msg) {
    var e = $('kScanErr'),
      o = $('kScanOk');
    if (e) e.textContent = '';
    if (o) o.textContent = msg || '';
  }
  function showChatErr(msg) {
    var e = $('kChatErr');
    if (e) e.textContent = msg || '';
  }

  /* ------------------------------------------------------------ mode / hint */
  function applyMode() {
    var badge = $('kChatMode');
    if (badge) {
      badge.textContent = AI_ON ? 'AI model on' : 'Basic mode';
      badge.classList.toggle('on', AI_ON);
    }
    var off = $('kScanOff');
    if (off) off.hidden = AI_ON;
    var reportBtn = $('kReportBtn'),
      soilBtn = $('kSoilBtn');
    if (reportBtn) reportBtn.classList.toggle('disabled', !AI_ON);
    if (soilBtn) soilBtn.classList.toggle('disabled', !AI_ON);
    var hint = $('kChatHint');
    if (hint) {
      hint.textContent = AI_ON
        ? 'Ask about your soil, crops, fertiliser, water or field work. Kisan Bot uses your latest soil scan and field record. Answers are guidance, not a lab report.'
        : 'Basic mode: Kisan Bot answers from your saved soil data with built-in rules. Add GROQ_API_KEY (or GOOGLE_API_KEY) in bhoomi-backend/.env to turn on the AI model and soil report scanning.';
    }
  }

  /* ---------------------------------------------------------- scan history */
  function loadScans() {
    return fetchJson(API + '/soil/scans').then(function (res) {
      if (!res.ok) return;
      var d = (res.body && res.body.data) || {};
      AI_ON = !!d.ai_configured;
      SCANS = d.scans || [];
      if (d.soil_types && d.soil_types.length) SOIL_TYPES = d.soil_types;
      applyMode();
      renderContextHint();
      renderScans();
    });
  }

  function renderScans() {
    var box = $('kScanList');
    if (!box) return;
    box.textContent = '';
    if (!SCANS.length) {
      box.appendChild(el('p', 'bh-empty', 'No soil scans yet.'));
      return;
    }
    SCANS.forEach(function (scan) {
      var row = el('div', 'kisan-scan-item');
      var img = document.createElement('img');
      img.className = 'kisan-thumb';
      img.alt = kindLabel(scan.kind) + ' image';
      img.loading = 'lazy';
      img.src = scan.image_url;
      row.appendChild(img);
      var info = el('div', 'kisan-scan-info');
      info.appendChild(el('b', null, kindLabel(scan.kind) + ' · ' + fmtDate(scan.created_at)));
      info.appendChild(el('small', null, scanSummary(scan)));
      row.appendChild(info);
      var btns = el('div', 'kisan-scan-btns');
      var open = el('button', 'bh-btn-sm', 'Open');
      open.type = 'button';
      open.setAttribute('data-scan-open', scan.id);
      btns.appendChild(open);
      var del = el('button', 'bh-btn-sm danger', 'Delete');
      del.type = 'button';
      del.setAttribute('data-scan-delete', scan.id);
      btns.appendChild(del);
      row.appendChild(btns);
      box.appendChild(row);
    });
  }

  /* --------------------------------------------------------- upload + scan */
  function uploadScan(kind, input) {
    var file = input && input.files && input.files[0];
    if (!file) return;
    showScanErr('');
    if (!AI_ON) {
      input.value = '';
      showScanErr('Soil scanning is off. Add GROQ_API_KEY (or GOOGLE_API_KEY) to bhoomi-backend/.env and restart the server.');
      return;
    }
    if (!/^image\/(png|jpeg|webp)$/i.test(file.type || '')) {
      input.value = '';
      showScanErr('Use a PNG, JPEG or WEBP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      input.value = '';
      showScanErr('Image is too large. Maximum size is 5 MB.');
      return;
    }
    var progress = $('kScanProgress');
    if (progress) {
      progress.hidden = false;
      progress.textContent =
        kind === 'report'
          ? 'Reading your soil report… this can take 10–30 seconds.'
          : 'Looking at your soil photo… this can take 10–30 seconds.';
    }
    signal('scan-start');
    var fd = new FormData();
    fd.append('kind', kind);
    fd.append('file', file);
    fetchJson(API + '/soil/scans', { method: 'POST', body: fd }).then(function (res) {
      input.value = '';
      if (progress) progress.hidden = true;
      signal(res.ok ? 'scan-done' : 'error');
      if (!res.ok) {
        showScanErr(
          errText(
            res,
            kind === 'report' ? 'Could not read this soil report.' : 'Could not read this soil photo.'
          )
        );
        return;
      }
      var data = (res.body && res.body.data) || {};
      ACTIVE = data.scan || null;
      showScanOk((res.body && res.body.message) || 'Scan saved.');
      loadScans().then(function () {
        if (ACTIVE) {
          var fresh = SCANS.filter(function (s) {
            return s.id === ACTIVE.id;
          })[0];
          if (fresh) ACTIVE = fresh;
          renderResult(ACTIVE);
        }
        loadChatHistory(false);
      });
    });
  }

  function soilTypeSelect(scan) {
    var wrap = el('div', 'kisan-field-row');
    var lab = el('label', null, 'Soil type');
    var id = 'kScanSoilType';
    lab.setAttribute('for', id);
    wrap.appendChild(lab);
    var sel = document.createElement('select');
    sel.id = id;
    var ph = el('option', null, 'Choose soil type…');
    ph.value = '';
    sel.appendChild(ph);
    var current = scan.soil_type || '';
    var types = SOIL_TYPES.slice();
    if (current && types.indexOf(current) === -1) types.push(current);
    types.forEach(function (t) {
      var op = el('option', null, t);
      op.value = t;
      if (t === current) op.selected = true;
      sel.appendChild(op);
    });
    wrap.appendChild(sel);
    return wrap;
  }

  function renderResult(scan) {
    var box = $('kScanResult');
    if (!box || !scan) return;
    box.hidden = false;
    box.textContent = '';

    var head = el('div', 'kisan-result-head');
    head.appendChild(el('b', null, kindLabel(scan.kind) + ' · ' + fmtDate(scan.created_at)));
    head.appendChild(el('span', 'bh-badge', 'Read ' + (scan.confidence || 'medium') + ' confidence'));
    box.appendChild(head);

    var img = document.createElement('img');
    img.className = 'kisan-preview';
    img.alt = kindLabel(scan.kind) + ' you uploaded';
    img.src = scan.image_url;
    box.appendChild(img);

    if (scan.summary) box.appendChild(el('p', 'kisan-summary', scan.summary));

    if (scan.kind === 'report') {
      box.appendChild(
        el(
          'p',
          'hint',
          'Values read from your report. Correct any mistake or fill a missing value, then save. Leave a box blank if the report does not show it.'
        )
      );
      var grid = el('div', 'kisan-readings');
      READ_KEYS.forEach(function (key) {
        var cell = el('div', 'kisan-reading');
        var lab = el('label', null, READ_LABELS[key] + (READ_UNITS[key] ? ' (' + READ_UNITS[key] + ')' : ''));
        lab.setAttribute('for', 'kScanReading_' + key);
        cell.appendChild(lab);
        var inp = document.createElement('input');
        inp.type = 'number';
        inp.step = 'any';
        inp.id = 'kScanReading_' + key;
        inp.setAttribute('data-reading-key', key);
        inp.placeholder = 'Not found';
        var v = (scan.readings || {})[key];
        if (v != null) inp.value = v;
        cell.appendChild(inp);
        grid.appendChild(cell);
      });
      box.appendChild(grid);
    } else {
      var d = scan.details || {};
      var ul = el('ul', 'kisan-details');
      [
        ['colour', 'Colour'],
        ['texture', 'Texture'],
        ['moisture_appearance', 'Moisture'],
        ['organic_matter_appearance', 'Organic matter']
      ].forEach(function (pair) {
        if (d[pair[0]]) {
          var li = el('li');
          li.appendChild(el('b', null, pair[1]));
          li.appendChild(document.createTextNode(d[pair[0]]));
          ul.appendChild(li);
        }
      });
      (d.observations || []).forEach(function (ob) {
        var li = el('li');
        li.appendChild(el('b', null, 'Seen'));
        li.appendChild(document.createTextNode(ob));
        ul.appendChild(li);
      });
      if (ul.childNodes.length) box.appendChild(ul);
    }

    box.appendChild(soilTypeSelect(scan));

    if (scan.kind === 'soil') {
      box.appendChild(
        el(
          'p',
          'hint',
          'A soil photo cannot measure pH, N, P, K or other lab values. This is a visual estimate only. For exact values, upload a soil report or send a sample to a Soil Health lab.'
        )
      );
    }

    var actions = el('div', 'kisan-result-actions');
    var saveBtn = el('button', 'bh-btn-sm', 'Save changes');
    saveBtn.type = 'button';
    saveBtn.id = 'kScanSave';
    actions.appendChild(saveBtn);
    var sel = document.createElement('select');
    sel.id = 'kApplyRecord';
    sel.setAttribute('aria-label', 'Field record for saving this scan');
    actions.appendChild(sel);
    var applyBtn = el('button', 'bh-btn-sm', 'Save to field record');
    applyBtn.type = 'button';
    applyBtn.id = 'kScanApply';
    actions.appendChild(applyBtn);
    box.appendChild(actions);
    box.appendChild(el('p', 'bh-form-err', '')).id = 'kScanResErr';
    box.appendChild(el('p', 'bh-form-ok', '')).id = 'kScanResOk';

    fillRecordSelect(scan.record_id || '');

    saveBtn.addEventListener('click', function () {
      saveEdits(scan, saveBtn).then(function (fresh) {
        if (fresh) {
          ACTIVE = fresh;
          setResMsg('Scan values saved.', '');
          loadScans().then(function () {
            renderResult(fresh);
          });
        }
      });
    });
    applyBtn.addEventListener('click', function () {
      applyBtn.disabled = true;
      saveEdits(scan, null).then(function (fresh) {
        if (!fresh) {
          applyBtn.disabled = false;
          return;
        }
        var recordId = sel.value || null;
        var body = recordId ? { record_id: recordId } : {};
        fetchJson(API + '/soil/scans/' + encodeURIComponent(fresh.id) + '/apply', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }).then(function (res) {
          applyBtn.disabled = false;
          if (!res.ok) {
            setResMsg('', errText(res, 'Could not save to the field record.'));
            return;
          }
          var data = (res.body && res.body.data) || {};
          ACTIVE = data.scan || fresh;
          setResMsg((res.body && res.body.message) || 'Saved to field record.', '');
          loadRecords();
          loadScans().then(function () {
            renderResult(ACTIVE);
            setResMsg((res.body && res.body.message) || 'Saved to field record.', '');
          });
        });
      });
    });
  }

  function setResMsg(ok, err) {
    var o = $('kScanResOk'),
      e = $('kScanResErr');
    if (o) o.textContent = ok || '';
    if (e) e.textContent = err || '';
  }

  function collectEdits(scan) {
    var soilSel = $('kScanSoilType');
    var soilType = soilSel ? soilSel.value : '';
    if (!soilType) return { error: 'Choose a soil type first.' };
    var payload = { soil_type: soilType };
    if (scan.kind === 'report') {
      var readings = {};
      var inputs = root.querySelectorAll('[data-reading-key]');
      for (var i = 0; i < inputs.length; i++) {
        var key = inputs[i].getAttribute('data-reading-key');
        var raw = String(inputs[i].value || '').trim();
        if (raw === '') continue;
        var num = Number(raw);
        if (!isFinite(num)) return { error: 'Enter a number for ' + READ_LABELS[key] + '.' };
        readings[key] = num;
      }
      payload.readings = readings;
    }
    return { payload: payload };
  }

  function saveEdits(scan, btn) {
    setResMsg('', '');
    var built = collectEdits(scan);
    if (built.error) {
      setResMsg('', built.error);
      return Promise.resolve(null);
    }
    if (btn) btn.disabled = true;
    return fetchJson(API + '/soil/scans/' + encodeURIComponent(scan.id), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(built.payload)
    }).then(function (res) {
      if (btn) btn.disabled = false;
      if (!res.ok) {
        setResMsg('', errText(res, 'Could not save the scan changes.'));
        return null;
      }
      var data = (res.body && res.body.data) || {};
      return data.scan || null;
    });
  }

  /* -------------------------------------------------------- field records */
  function loadRecords() {
    return fetchJson(API + '/agriculture/records?per_page=50').then(function (res) {
      if (!res.ok) {
        RECORDS = [];
        return;
      }
      RECORDS = ((res.body && res.body.data) || {}).records || [];
      fillRecordSelect();
    });
  }
  function fillRecordSelect(keep) {
    var sel = $('kApplyRecord');
    if (!sel) return;
    var current = keep != null ? keep : sel.value;
    sel.textContent = '';
    var o = el('option', null, 'Create a new field record');
    o.value = '';
    sel.appendChild(o);
    RECORDS.forEach(function (r) {
      var op = el(
        'option',
        null,
        'Add to: ' + (r.record_name || r.field_name || 'Field record') + (r.village ? ' · ' + r.village : '')
      );
      op.value = r.id;
      sel.appendChild(op);
    });
    if (
      current &&
      RECORDS.some(function (r) {
        return r.id === current;
      })
    )
      sel.value = current;
  }

  /* ------------------------------------------------------------- chat UI */
  var CHAT = [];
  var SENDING = false;
  var CONVS = [];
  var CONV_ID = null;
  var HISTORY_OPEN = false;

  function storageGet(key) {
    try {
      return localStorage.getItem(key) || '';
    } catch (e) {
      return '';
    }
  }
  function storageSet(key, value) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch (e) {}
  }
  function fmtTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var today = new Date();
    var t = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    return d.toDateString() === today.toDateString() ? t : fmtDate(iso) + ', ' + t;
  }
  function fmtWhen(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var today = new Date();
    if (d.toDateString() === today.toDateString())
      return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    return fmtDate(iso);
  }
  function copyText(text, btn) {
    function done() {
      if (!btn) return;
      btn.textContent = 'Copied';
      btn.classList.add('done');
      setTimeout(function () {
        btn.textContent = 'Copy';
        btn.classList.remove('done');
      }, 1400);
    }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        if (document.execCommand('copy')) done();
      } catch (e) {}
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
  }

  function renderContextHint() {
    var hint = $('kChatContext');
    if (!hint) return;
    if (SCANS.length) {
      var s = SCANS[0];
      hint.textContent =
        'Using your latest ' +
        kindLabel(s.kind).toLowerCase() +
        ' · ' +
        fmtDate(s.created_at) +
        '. A new scan becomes the latest.';
    } else {
      hint.textContent = 'No soil scan yet. Open Soil scan to add a soil report or a soil photo.';
    }
  }

  function addActions(div, text, canRegenerate) {
    var actions = el('div', 'kisan-msg-actions');
    var copy = el('button', 'kisan-msg-btn', 'Copy');
    copy.type = 'button';
    copy.setAttribute('aria-label', 'Copy this answer');
    copy.addEventListener('click', function () {
      copyText(text, copy);
    });
    actions.appendChild(copy);
    if (canRegenerate) {
      var regen = el('button', 'kisan-msg-btn', 'Regenerate');
      regen.type = 'button';
      regen.setAttribute('aria-label', 'Get a new answer');
      regen.addEventListener('click', function () {
        regenerateChat(regen);
      });
      actions.appendChild(regen);
    }
    div.appendChild(actions);
  }

  function bubble(role, text, opts) {
    opts = opts || {};
    var div = el('div', 'kisan-msg ' + (role === 'user' ? 'user' : 'bot') + (opts.pending ? ' pending' : ''));
    var head = el('div', 'kisan-msg-head');
    head.appendChild(el('small', null, role === 'user' ? 'You' : 'Kisan Bot'));
    if (opts.time) head.appendChild(el('span', 'kisan-msg-meta', fmtTime(opts.time)));
    div.appendChild(head);
    div.appendChild(document.createTextNode(text));
    if (role !== 'user' && !opts.pending) addActions(div, text, !!opts.regenerate);
    return div;
  }

  /* a new reply grows word by word; the full text is in the page at once for screen readers */
  function liveBubble(text, time) {
    var div = el('div', 'kisan-msg bot fresh'),
      parts = String(text).split(/(\s+)/),
      n = parts.filter(function (t) {
        return t.trim();
      }).length;
    var step = Math.min(42, 3200 / Math.max(1, n)),
      i = 0;
    var head = el('div', 'kisan-msg-head');
    head.appendChild(el('small', null, 'Kisan Bot'));
    if (time) head.appendChild(el('span', 'kisan-msg-meta', fmtTime(time)));
    div.appendChild(head);
    parts.forEach(function (t) {
      if (!t) return;
      if (!t.trim()) {
        div.appendChild(document.createTextNode(t));
        return;
      }
      var w = el('span', 'w', t);
      w.style.animationDelay = Math.round(180 + step * i++) + 'ms';
      div.appendChild(w);
    });
    addActions(div, text, true);
    div._ms = Math.round(500 + step * n);
    return div;
  }
  function thinkingBubble() {
    var div = el('div', 'kisan-msg bot thinking');
    div.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < 3; i++) {
      var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      s.setAttribute('viewBox', '0 0 24 28');
      s.innerHTML =
        '<path class="st" d="M12 26V12"/><path class="l1" d="M12 17C6 16 4 12 4 7c6 0 8 4 8 10Z"/><path class="l2" d="M12 14c5-1 7-4 7-9-5 0-7 4-7 9Z"/>';
      div.appendChild(s);
    }
    return div;
  }

  function renderChat() {
    var log = $('kChatLog');
    if (!log) return;
    log.textContent = '';
    if (!CHAT.length) {
      log.appendChild(
        bubble(
          'model',
          'Namaste! I am Kisan Bot, your farm helper. Upload a soil report photo and I will read the values. If you do not have a report, add a photo of your soil instead. Then ask me anything about your soil, crops, fertiliser or water.'
        )
      );
    } else {
      var lastModel = -1;
      for (var i = CHAT.length - 1; i >= 0; i--) {
        if (CHAT[i].role !== 'user') {
          lastModel = i;
          break;
        }
      }
      CHAT.forEach(function (m, index) {
        log.appendChild(
          bubble(m.role, m.text, { time: m.created_at, regenerate: index === lastModel })
        );
      });
    }
    log.scrollTop = log.scrollHeight;
  }

  /* -------------------------------------------------------- chat history */
  function setHistoryOpen(open) {
    HISTORY_OPEN = !!open;
    var box = $('kChatHistory');
    var btn = $('kChatHistoryBtn');
    if (box) box.hidden = !HISTORY_OPEN;
    if (btn) {
      btn.setAttribute('aria-expanded', HISTORY_OPEN ? 'true' : 'false');
      btn.classList.toggle('on', HISTORY_OPEN);
    }
    if (HISTORY_OPEN) renderHistory();
  }

  function loadConversations() {
    return fetchJson(API + '/kisan/conversations').then(function (res) {
      if (!res.ok) {
        renderHistory();
        return;
      }
      var d = (res.body && res.body.data) || {};
      CONVS = d.conversations || [];
      AI_ON = !!d.ai_configured;
      applyMode();
      renderHistory();
    });
  }

  function renderHistory() {
    var box = $('kChatHistoryList');
    if (!box) return;
    box.textContent = '';
    var search = $('kChatHistorySearch');
    var q = String(search ? search.value : '')
      .trim()
      .toLowerCase();
    var list = CONVS.filter(function (c) {
      if (!q) return true;
      return ((c.title || '') + ' ' + (c.last_message || '')).toLowerCase().indexOf(q) !== -1;
    });
    if (!list.length) {
      box.appendChild(
        el(
          'p',
          'bh-empty',
          CONVS.length ? 'No chats match your search.' : 'No saved chats yet. Send a message to start one.'
        )
      );
      return;
    }
    list.forEach(function (c) {
      var row = el('div', 'kisan-hist-item' + (c.id === CONV_ID ? ' on' : ''));
      row.setAttribute('role', 'listitem');
      row.setAttribute('data-hist-id', c.id);
      var open = el('button', 'kisan-hist-open');
      open.type = 'button';
      open.appendChild(el('b', null, c.title || 'New chat'));
      open.appendChild(el('small', null, (c.last_message || 'Empty chat').slice(0, 90)));
      open.appendChild(el('span', 'kisan-hist-time', fmtWhen(c.updated_at)));
      open.addEventListener('click', function () {
        openConversation(c.id);
      });
      row.appendChild(open);
      var tools = el('div', 'kisan-hist-tools');
      var rename = el('button', 'kisan-msg-btn', 'Rename');
      rename.type = 'button';
      rename.setAttribute('aria-label', 'Rename chat ' + (c.title || ''));
      rename.addEventListener('click', function () {
        renameConversation(c);
      });
      tools.appendChild(rename);
      var del = el('button', 'kisan-msg-btn danger', 'Delete');
      del.type = 'button';
      del.setAttribute('aria-label', 'Delete chat ' + (c.title || ''));
      del.addEventListener('click', function () {
        deleteConversation(c);
      });
      tools.appendChild(del);
      row.appendChild(tools);
      box.appendChild(row);
    });
  }

  function openConversation(id, opts) {
    opts = opts || {};
    return fetchJson(API + '/kisan/conversations/' + encodeURIComponent(id)).then(function (res) {
      if (!res.ok) {
        if (res.status === 404 && CONV_ID === id) {
          CONV_ID = null;
          CHAT = [];
          storageSet('bh_kisan_conv', '');
        }
        if (opts.render !== false) renderChat();
        return false;
      }
      var d = (res.body && res.body.data) || {};
      CONV_ID = (d.conversation && d.conversation.id) || id;
      storageSet('bh_kisan_conv', CONV_ID);
      CHAT = (d.messages || []).map(function (m) {
        return {
          id: m.id,
          role: m.role === 'user' ? 'user' : 'model',
          text: m.text || '',
          created_at: m.created_at || ''
        };
      });
      AI_ON = !!d.ai_configured;
      applyMode();
      renderHistory();
      if (opts.render !== false) renderChat();
      return true;
    });
  }

  function loadChatHistory(render) {
    if (CONV_ID) return openConversation(CONV_ID, { render: render !== false });
    return Promise.resolve();
  }

  function startNewChat() {
    if (SENDING) return;
    showChatErr('');
    CONV_ID = null;
    storageSet('bh_kisan_conv', '');
    CHAT = [];
    renderChat();
    renderHistory();
    setHistoryOpen(false);
    var input = $('kChatInput');
    if (input) input.focus();
  }

  function renameConversation(conv) {
    var title = window.prompt('Rename chat', conv.title || 'New chat');
    if (title == null) return;
    title = title.trim();
    if (!title) {
      showChatErr('Type a name for this chat.');
      return;
    }
    fetchJson(API + '/kisan/conversations/' + encodeURIComponent(conv.id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: title })
    }).then(function (res) {
      if (!res.ok) {
        showChatErr(errText(res, 'Could not rename the chat.'));
        return;
      }
      showChatErr('');
      loadConversations();
    });
  }

  function deleteConversation(conv) {
    if (!window.confirm('Delete this chat? This cannot be undone.')) return;
    fetchJson(API + '/kisan/conversations/' + encodeURIComponent(conv.id), { method: 'DELETE' }).then(function (res) {
      if (!res.ok) {
        showChatErr(errText(res, 'Could not delete the chat.'));
        return;
      }
      showChatErr('');
      if (CONV_ID === conv.id) {
        CONV_ID = null;
        CHAT = [];
        storageSet('bh_kisan_conv', '');
        renderChat();
      }
      loadConversations();
    });
  }

  function clearAllHistory() {
    if (!window.confirm('Delete all chats? This cannot be undone.')) return;
    fetchJson(API + '/kisan/conversations', { method: 'DELETE' }).then(function (res) {
      if (!res.ok) {
        showChatErr(errText(res, 'Could not clear chat history.'));
        return;
      }
      showChatErr('');
      CONV_ID = null;
      CHAT = [];
      storageSet('bh_kisan_conv', '');
      renderChat();
      loadConversations();
    });
  }

  function regenerateChat(btn) {
    if (SENDING || !CONV_ID) return;
    var idx = -1;
    for (var i = CHAT.length - 1; i >= 0; i--) {
      if (CHAT[i].role === 'user') {
        idx = i;
        break;
      }
    }
    if (idx === -1) return;
    showChatErr('');
    SENDING = true;
    var sendBtn = $('kChatSend');
    if (sendBtn) sendBtn.disabled = true;
    if (btn) btn.disabled = true;
    var log = $('kChatLog');
    var wait = thinkingBubble();
    if (log) {
      log.appendChild(wait);
      log.scrollTop = log.scrollHeight;
    }
    var started = Date.now();
    signal('send', { text: CHAT[idx].text });
    fetchJson(API + '/kisan/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversation_id: CONV_ID, regenerate: true })
    })
      .then(function (res) {
        var left = calm() || !res.ok ? 0 : Math.max(0, 1200 - (Date.now() - started));
        return new Promise(function (done) {
          setTimeout(function () {
            done(res);
          }, left);
        });
      })
      .then(function (res) {
        SENDING = false;
        if (sendBtn) sendBtn.disabled = false;
        if (wait && wait.parentNode) wait.parentNode.removeChild(wait);
        if (!res.ok) {
          showChatErr(errText(res, 'Kisan Bot could not answer again right now. Try again.'));
          renderChat();
          signal('error');
          return;
        }
        var d = (res.body && res.body.data) || {};
        CHAT = CHAT.slice(0, idx + 1);
        CHAT.push({
          id: d.reply_id || '',
          role: 'model',
          text: d.reply || '',
          created_at: d.reply_at || ''
        });
        AI_ON = !!d.ai;
        applyMode();
        renderChat();
        loadConversations();
        signal('reply', { ms: 0 });
      });
  }

  function sendChat(text) {
    text = String(text || '').trim();
    if (!text || SENDING) return;
    showChatErr('');
    if (!CONV_ID) {
      SENDING = true;
      var openBtn = $('kChatSend');
      if (openBtn) openBtn.disabled = true;
      fetchJson(API + '/kisan/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
      }).then(function (res) {
        SENDING = false;
        if (openBtn) openBtn.disabled = false;
        if (!res.ok) {
          showChatErr(errText(res, 'Could not start a new chat. Try again.'));
          return;
        }
        var d = (res.body && res.body.data) || {};
        CONV_ID = (d.conversation && d.conversation.id) || null;
        storageSet('bh_kisan_conv', CONV_ID);
        loadConversations();
        sendChat(text);
      });
      return;
    }
    var log = $('kChatLog');
    var input = $('kChatInput');
    var nowIso = new Date().toISOString();
    if (log) {
      if (!CHAT.length && log.childNodes.length) log.textContent = '';
      var pendingBubble = bubble('user', text, { pending: true, time: nowIso });
      pendingBubble.classList.add('sent');
      log.appendChild(pendingBubble);
      var wait = thinkingBubble();
      log.appendChild(wait);
      log.scrollTop = log.scrollHeight;
    }
    if (input) input.value = '';
    SENDING = true;
    var started = Date.now();
    signal('send', { text: text });
    var sendBtn = $('kChatSend');
    if (sendBtn) sendBtn.disabled = true;
    fetchJson(API + '/kisan/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text, conversation_id: CONV_ID })
    })
      .then(function (res) {
        /* a very fast answer still leaves time for the bot to fly one short lap */
        var left = calm() || !res.ok ? 0 : Math.max(0, 1500 - (Date.now() - started));
        return new Promise(function (done) {
          setTimeout(function () {
            done(res);
          }, left);
        });
      })
      .then(function (res) {
        SENDING = false;
        if (sendBtn) sendBtn.disabled = false;
        if (wait && wait.parentNode) wait.parentNode.removeChild(wait);
        if (!res.ok) {
          if (pendingBubble && pendingBubble.parentNode) pendingBubble.parentNode.removeChild(pendingBubble);
          showChatErr(errText(res, 'Kisan Bot could not answer right now. Try again.'));
          if (input && !input.value) input.value = text;
          renderChat();
          signal('error');
          return;
        }
        var d = (res.body && res.body.data) || {};
        if (d.conversation_id) {
          CONV_ID = d.conversation_id;
          storageSet('bh_kisan_conv', CONV_ID);
        }
        CHAT.push({ role: 'user', text: text, created_at: nowIso });
        CHAT.push({
          id: d.reply_id || '',
          role: 'model',
          text: d.reply || '',
          created_at: d.reply_at || ''
        });
        AI_ON = !!d.ai;
        applyMode();
        var ms = 0;
        if (log && !calm()) {
          if (pendingBubble) pendingBubble.classList.remove('pending', 'sent');
          var live = liveBubble(d.reply || '', d.reply_at || '');
          log.appendChild(live);
          ms = live._ms;
          log.scrollTo({
            top: Math.max(0, Math.min(log.scrollHeight, live.offsetTop - log.offsetTop - 60)),
            behavior: 'smooth'
          });
        } else renderChat();
        loadConversations();
        signal('reply', { ms: ms });
        if (!$('kChatInput')) return;
        /* on a phone, focusing would push the keyboard over the answer */
        try {
          if (!window.matchMedia('(pointer: coarse)').matches) $('kChatInput').focus();
        } catch (e) {}
      });
  }

  /* ------------------------------------------------------------- events */
  var historyBtn = $('kChatHistoryBtn');
  if (historyBtn)
    historyBtn.addEventListener('click', function () {
      setHistoryOpen(!HISTORY_OPEN);
    });
  var newChatBtn = $('kChatNew');
  if (newChatBtn) newChatBtn.addEventListener('click', startNewChat);
  var historySearch = $('kChatHistorySearch');
  if (historySearch) historySearch.addEventListener('input', renderHistory);
  var clearAllBtn = $('kChatClearAll');
  if (clearAllBtn) clearAllBtn.addEventListener('click', clearAllHistory);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && HISTORY_OPEN) setHistoryOpen(false);
  });
  var reportInput = $('kScanReportFile');
  if (reportInput)
    reportInput.addEventListener('change', function () {
      uploadScan('report', reportInput);
    });
  var soilInput = $('kScanSoilFile');
  if (soilInput)
    soilInput.addEventListener('change', function () {
      uploadScan('soil', soilInput);
    });

  root.addEventListener('click', function (e) {
    var open = e.target.closest('[data-scan-open]');
    if (open) {
      e.preventDefault();
      var id = open.getAttribute('data-scan-open');
      var scan = SCANS.filter(function (s) {
        return s.id === id;
      })[0];
      if (scan) {
        ACTIVE = scan;
        showScanErr('');
        renderResult(scan);
        var r = $('kScanResult');
        if (r && r.scrollIntoView) r.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      return;
    }
    var del = e.target.closest('[data-scan-delete]');
    if (del) {
      e.preventDefault();
      var sid = del.getAttribute('data-scan-delete');
      if (!window.confirm('Delete this soil scan? This cannot be undone.')) return;
      del.disabled = true;
      fetchJson(API + '/soil/scans/' + encodeURIComponent(sid), { method: 'DELETE' }).then(function (res) {
        if (!res.ok) {
          del.disabled = false;
          showScanErr(errText(res, 'Could not delete the scan.'));
          return;
        }
        if (ACTIVE && ACTIVE.id === sid) {
          ACTIVE = null;
          var box = $('kScanResult');
          if (box) {
            box.hidden = true;
            box.textContent = '';
          }
        }
        showScanOk('Soil scan deleted.');
        loadScans();
        loadChatHistory(false);
      });
      return;
    }
    var chip = e.target.closest('[data-kisan-q]');
    if (chip) {
      e.preventDefault();
      sendChat(chip.getAttribute('data-kisan-q'));
    }
  });

  var chatForm = $('kChatForm');
  if (chatForm)
    chatForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var input = $('kChatInput');
      sendChat(input ? input.value : '');
    });

  /* ------------------------------------------------------------- start */
  applyMode();
  loadScans();
  loadRecords();
  loadConversations().then(function () {
    var stored = storageGet('bh_kisan_conv');
    var hasStored = !!stored && CONVS.some(function (c) {
      return c.id === stored;
    });
    var target = hasStored ? stored : CONVS[0] && CONVS[0].id;
    if (!target) {
      renderChat();
      signal('ready');
      return;
    }
    openConversation(target).then(function (opened) {
      if (opened) {
        signal('ready');
        return;
      }
      if (target === stored) storageSet('bh_kisan_conv', '');
      var next = CONVS.filter(function (c) {
        return c.id !== target;
      })[0];
      if (next)
        return openConversation(next.id).then(function () {
          signal('ready');
        });
      renderChat();
      signal('ready');
    });
  });
})();
