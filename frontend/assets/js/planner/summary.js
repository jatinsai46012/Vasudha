// Key figures and the verdict.

'use strict';

// KPIs + verdict
function renderKpis(host, A, D) {
  var runs = A.runs,
    ac = ST.ctx.ac,
    H = A.S_.H;
  var rain = med(
    runs.map(function (x) {
      var s = 0;
      x.R.st.forEach(function (t) {
        s += t.rain;
      });
      return s;
    })
  );
  var irr = med(
    runs.map(function (x) {
      return x.Ri.irr.tot;
    })
  );
  var lakh = (irr * 4047 * ac) / 0.7 / 1e5;
  var k = el('div', 'kpis wp-kpis');
  k.appendChild(kpi('Weather fit', String(r0(A.med)), '/100'));
  k.appendChild(kpi('Bad-year risk', r0(A.bad * 100) + '%', 'of past years'));
  k.appendChild(kpi('Rain in the cycle', r0(rain) + ' mm', 'typical'));
  k.appendChild(
    kpi('Irrigation need', r0(irr) + ' mm', '≈ ' + (lakh < 1 ? lakh.toFixed(2) : lakh.toFixed(1)) + ' lakh L')
  );
  k.appendChild(
    kpi(A.S_.per ? 'Review at' : 'Harvest', fD(A.sow + H * DAY), new Date(A.sow + H * DAY).getUTCFullYear())
  );
  k.appendChild(kpi('Data', D.hist ? 'Live' : 'Estimated', D.hist ? '25-yr history' : 'built-in climate'));
  host.appendChild(k);
  var v = verdict(A.med),
    box = el('div', 'wp-verdict wp-' + v[1]);
  box.appendChild(el('span', 'dot'));
  var t = el('p');
  t.appendChild(el('b', null, v[0] + '. '));
  t.appendChild(
    document.createTextNode(
      'Across ' +
        A.n +
        ' replayed years the typical weather-fit is ' +
        r0(A.med) +
        ' (dry-year end ' +
        r0(A.p20) +
        ', good-year end ' +
        r0(A.p80) +
        '); ' +
        r0(A.bad * 100) +
        '% of years score below 55.' +
        (A.lim ? ' Biggest limiter: ' + LIM[A.lim] + '.' : '')
    )
  );
  box.appendChild(t);
  host.appendChild(box);
}
