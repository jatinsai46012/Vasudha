// Shows the best sowing windows.

'use strict';

// Best sowing window
function renderWindows(host, res, A) {
  host.textContent = '';
  var ok = res.filter(function (r) {
    return r.med != null;
  });
  if (!ok.length) {
    host.appendChild(el('p', 'wp-foot', 'Not enough history to scan sowing dates for this crop.'));
    return;
  }
  var strip = el('div', 'wp-strip'),
    i;
  var best = ok.reduce(function (a, b) {
    return b.med > a.med ? b : a;
  }, ok[0]);
  var lastM = -1;
  res.forEach(function (r) {
    var c = el(
      'button',
      'wp-cell' + (Math.abs(r.ms - A.sow) <= 3 * DAY ? ' sel' : '') + (r === best ? ' best' : '')
    );
    c.type = 'button';
    var d = new Date(r.ms);
    c.style.background = r.med == null ? 'rgba(248,241,228,.08)' : scoreCol(r.med);
    c.setAttribute('aria-label', 'Sow ' + fDY(r.ms) + ': weather fit ' + (r.med == null ? 'n/a' : r0(r.med)));
    c.title =
      'Sow ' +
      fDY(r.ms) +
      ' · fit ' +
      (r.med == null ? 'n/a' : r0(r.med)) +
      (r.bad != null ? ' · bad-year risk ' + r0(r.bad * 100) + '%' : '');
    if (d.getUTCMonth() !== lastM) {
      lastM = d.getUTCMonth();
      var mm = el(
        'span',
        'wp-mtick',
        MON[lastM] + (lastM === 0 ? ' ’' + String(d.getUTCFullYear()).slice(2) : '')
      );
      c.appendChild(mm);
    }
    c.addEventListener('click', function () {
      $('#wpDate').value = iso(r.ms);
      calc({ noScan: true });
    });
    strip.appendChild(c);
  });
  var sw = el('div', 'wp-stripwrap');
  sw.appendChild(strip);
  host.appendChild(sw);
  host.appendChild(
    el(
      'p',
      'wp-foot',
      'Each cell is one possible sowing week (starting today). Colour = median weather-fit over the replayed years — green is better. Tap a cell to test that date.'
    )
  );
  /* top windows: each pick claims its whole good range so the three never overlap */
  var used = {},
    picks = [];
  var order = ok.slice().sort(function (a, b) {
    return b.med - a.med;
  });
  order.forEach(function (r) {
    if (picks.length >= 3) return;
    var idx = res.indexOf(r);
    if (used[idx]) return;
    var lo = idx,
      hi = idx;
    while (lo > 0 && !used[lo - 1] && res[lo - 1].med != null && res[lo - 1].med >= r.med - 6) lo--;
    while (hi < res.length - 1 && !used[hi + 1] && res[hi + 1].med != null && res[hi + 1].med >= r.med - 6)
      hi++;
    for (var q = lo - 1; q <= hi + 1; q++) used[q] = 1;
    picks.push({ r: r, lo: lo, hi: hi });
  });
  var wrap = el('div', 'wp-wins');
  picks.forEach(function (pk, pi) {
    var r = pk.r,
      lo = pk.lo,
      hi = pk.hi;
    var c = el('div', 'wp-win' + (pi === 0 ? ' first' : ''));
    if (pi === 0) c.appendChild(el('span', 'badge', 'Best window'));
    c.appendChild(el('h4', null, fD(res[lo].ms) + (hi > lo ? ' – ' + fD(res[hi].ms + 6 * DAY) : '')));
    c.appendChild(el('p', 'wp-wsub', 'Sow around ' + fDY(r.ms)));
    var sc = el('div', 'wp-wscore');
    sc.style.color = scoreCol(r.med);
    sc.textContent = r0(r.med);
    var sm = el('small', null, ' /100 fit · ' + r0(r.bad * 100) + '% bad-year risk');
    sc.appendChild(sm);
    c.appendChild(sc);
    c.appendChild(el('p', 'wp-wsub', r.lim ? 'Main limiter: ' + LIM[r.lim] + '.' : 'No dominant limiter.'));
    var b = el('button', 'btn btn-ghost wp-use', 'Test this date');
    b.type = 'button';
    b.addEventListener('click', function () {
      $('#wpDate').value = iso(r.ms);
      calc({ noScan: true });
      toast('Sowing date set to ' + fDY(r.ms));
    });
    c.appendChild(b);
    wrap.appendChild(c);
  });
  host.appendChild(wrap);
  if (best.med - A.med >= 8) {
    host.appendChild(
      el(
        'p',
        'wp-advice',
        'Your chosen date scores ' +
          r0(A.med) +
          '; sowing around ' +
          fDY(best.ms) +
          ' scores ' +
          r0(best.med) +
          ' — a ' +
          r0(best.med - A.med) +
          '-point improvement in weather fit.'
      )
    );
  } else {
    host.appendChild(
      el(
        'p',
        'wp-advice',
        'Your chosen date scores ' +
          r0(A.med) +
          ', within a few points of the best window (' +
          r0(best.med) +
          '). Good timing.'
      )
    );
  }
}
function runScan() {
  var host = $('#wpWin');
  if (!host || !ST.D || !ST.A) return;
  host.textContent = '';
  host.appendChild(el('p', 'wp-loading', 'Scanning 52 possible sowing weeks against the replayed years…'));
  var tok = ST.token,
    D = ST.D,
    A = ST.A;
  setTimeout(function () {
    if (tok !== ST.token) return;
    try {
      var res = scan(D, A.crop, ST.ctx, nowOf(D));
      ST.scanRes = res;
      renderWindows(host, res, A);
    } catch (e) {
      host.textContent = '';
      host.appendChild(el('p', 'wp-foot', 'Could not finish the scan on this device.'));
      if (window.console) console.error(e);
    }
  }, 40);
}
