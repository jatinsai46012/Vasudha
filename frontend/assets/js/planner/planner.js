// Puts the planner together and connects its controls.

'use strict';

// Assemble
function renderAll(A, D) {
  var body = $('#wpBody');
  body.textContent = '';
  var crop = A.crop,
    issues = issuesFor(A, ST.ctx);
  A.issues = issues;
  renderKpis(body, A, D);
  var s1 = sec('Month by month', 'నెల వారీగా', 'Rain and heat across the crop cycle');
  body.appendChild(s1);
  drawChart(body, A, D);
  var s2 = sec('Growth stages', 'పెరుగుదల దశలు', 'What each stage will face');
  body.appendChild(s2);
  renderStages(body, A, issues);
  var s3 = sec(
    'What could go wrong — and what to do',
    'ఏం జరగవచ్చు — ఏం చేయాలి',
    'Weather problems ranked by how often they hit'
  );
  body.appendChild(s3);
  renderIssues(body, A, issues);
  var s4 = sec('Best sowing window', 'ఉత్తమ విత్తన సమయం', 'Which start date the weather favours');
  body.appendChild(s4);
  var win = el('div', 'wp-win-host');
  win.id = 'wpWin';
  body.appendChild(win);
  var s5 = sec('The next 16 days in the field', 'రాబోయే 16 రోజులు', 'Spray, fertiliser and field-work timing');
  body.appendChild(s5);
  renderPlanner(body, D, crop);
  var s6 = sec('Something wrong in the field now?', 'పొలంలో సమస్య ఉందా?', 'Match a symptom to the weather');
  body.appendChild(s6);
  renderSolver(body, D, crop);
  var src =
    D.hist && D.F
      ? 'Live data: 25-year history + 16-day forecast' +
        (D.S ? ' + ECMWF seasonal outlook' : '') +
        ' · Open-Meteo'
      : D.hist
        ? '25-year history is live; the 16-day forecast could not be loaded'
        : 'Built-in climate estimate · ' + D.C.reg;
  say(src, D.hist ? 'wp-live' : 'wp-off');
  if (!D.hist) {
    var rb = el('button', 'wp-retry', 'Try live data again');
    rb.type = 'button';
    rb.addEventListener('click', function () {
      calc({ force: true });
    });
    $('#wpStatus').appendChild(rb);
  }
}
function calc(opts) {
  opts = opts || {};
  if (!ST.place || !ST.ctx) return;
  var tok = ++ST.token,
    crop = cropByName($('#wpCrop').value),
    v = $('#wpDate').value;
  if (!v) {
    errMsg('Pick a sowing date.');
    return;
  }
  errMsg('');
  var sow = fromIso(v);
  $('#wpRun').setAttribute('disabled', '');
  var body = $('#wpBody');
  body.textContent = '';
  body.appendChild(el('p', 'wp-loading', 'Replaying past seasons for ' + crop.n + ' at ' + ST.place.n + '…'));
  loadAll(ST.place, say, opts.force).then(function (D) {
    if (tok !== ST.token) return;
    setTimeout(function () {
      if (tok !== ST.token) return;
      try {
        ST.D = D;
        var A = analyze(D, crop, ST.ctx, sow, true);
        if (!A) {
          body.textContent = '';
          body.appendChild(el('p', 'wp-foot', 'Not enough weather history to evaluate this date.'));
          return;
        }
        ST.A = A;
        renderAll(A, D);
        try {
          window.dispatchEvent(
            new CustomEvent('bh:planner-result', {
              detail: {
                crop: crop.n,
                cropTe: crop.te || '',
                sowDate: iso(sow),
                place: ST.place.n,
                district: DIST[ST.place.d] || '',
                fit: A && A.med != null ? Math.round(A.med) : null,
                badRisk: A && A.bad != null ? Math.round(A.bad * 100) : null
              }
            })
          );
        } catch (_) {}
        runScan();
      } catch (e) {
        body.textContent = '';
        body.appendChild(el('p', 'wp-foot', 'Something went wrong while calculating. Try another date.'));
        if (window.console) console.error(e);
      } finally {
        $('#wpRun').removeAttribute('disabled');
      }
    }, 30);
  });
}
function defaultSow(season, now) {
  var W = { kharif: [5, 15, 7, 15], rabi: [9, 20, 11, 10], summer: [0, 20, 1, 28] }[season],
    y = new Date(now).getUTCFullYear(),
    k;
  for (k = 0; k < 3; k++) {
    var s = utc(y + k, W[0], W[1]),
      e = utc(y + k, W[2], W[3]);
    if (now <= e) return now >= s ? now + 2 * DAY : s;
  }
  return now + DAY;
}
function fillControls() {
  var sel = $('#wpCrop');
  sel.textContent = '';
  ST.ranked.forEach(function (r, i) {
    var o = el(
      'option',
      null,
      r.c.n + ' · ' + r.c.te + ' — fit ' + Math.min(98, r.s > 0 ? r0(r.s * 100) : 0)
    );
    o.value = r.c.n;
    sel.appendChild(o);
  });
  sel.value = ST.ranked[0].c.n;
  var now = nowOf(ST.D || ST.data[ST.place.la.toFixed(3) + ',' + ST.place.lo.toFixed(3)]);
  var d = defaultSow(ST.ctx.season, now);
  $('#wpDate').value = iso(d);
  var note = $('#wpNote');
  note.textContent = '';
  if (d - now > 100 * DAY)
    note.textContent =
      'The ' +
      SEASON[ST.ctx.season].n +
      ' sowing window for this year has passed, so the next one (' +
      fD(d) +
      ') is pre-filled. Use “Sow today” to test now, or “Find best sowing window”.';
}
function bind() {
  $('#wpRun').addEventListener('click', function () {
    calc({});
  });
  $('#wpScan').addEventListener('click', function () {
    if (ST.A) {
      var s = $('#wpWin');
      if (s) {
        var t = s.getBoundingClientRect().top + (SC.on ? SC.cur : window.pageYOffset) - 90;
        window.scrollTo({ top: t, behavior: RM ? 'auto' : 'smooth' });
      }
      runScan();
    } else calc({});
  });
  $('#wpToday').addEventListener('click', function () {
    $('#wpDate').value = iso(nowOf(ST.D));
    calc({});
  });
  $('#wpCrop').addEventListener('change', function () {
    calc({});
  });
  $('#wpDate').addEventListener('change', function () {
    calc({});
  });
  var j = $('#wpJump');
  if (j)
    j.addEventListener('click', function () {
      var t = $('#wplan').getBoundingClientRect().top + (SC.on ? SC.cur : window.pageYOffset) - 6;
      window.scrollTo({ top: t, behavior: RM ? 'auto' : 'smooth' });
    });
}
var bound = false;
var WP = {
  onPlace: function (p) {
    ST.place = p;
    ST.token++;
    ST.A = null;
    ST.scanRes = null;
    var wp = $('#wplan');
    wp.classList.remove('on');
    $('#wpBody').textContent = '';
    say('');
    loadAll(p, function () {}, false); /* warm the cache while the user fills the form */
  },
  onResult: function (ctx, ranked) {
    ST.ctx = ctx;
    ST.ranked = ranked;
    ST.place = ctx.place;
    if (!bound) {
      bind();
      bound = true;
    }
    $('#wplan').classList.add('on');
    var jr = $('#wpJumpRow');
    if (jr) jr.style.display = 'block';
    fillControls();
    calc({});
  }
};
