// Cards for the growth stages and the likely problems.

'use strict';

// Stage cards
function chip(sev, text) {
  return el('span', 'wp-chip wp-' + (['', 'watch', 'risk', 'severe'][sev] || 'ok'), text);
}
function renderStages(host, A, issues) {
  var S_ = A.S_,
    g = el('div', 'wp-stages'),
    ac = ST.ctx.ac;
  S_.st.forEach(function (s, i) {
    var q = function (fn) {
      return A.runs.map(fn);
    };
    var rain = q(function (x) {
        return x.R.st[i].rain;
      }),
      n = Math.max(1, s.b - s.a);
    var tx = med(
        q(function (x) {
          var t = x.R.st[i];
          return t.n ? t.tx / t.n : 0;
        })
      ),
      tn = med(
        q(function (x) {
          var t = x.R.st[i];
          return t.n ? t.tn / t.n : 0;
        })
      );
    var etc = med(
        q(function (x) {
          return x.R.st[i].etc;
        })
      ),
      irr = med(
        q(function (x) {
          return x.Ri.st[i].irr;
        })
      );
    var rmed = med(rain),
      cover = etc > 0 ? clamp(rmed / etc, 0, 1) : 1;
    var card = el('div', 'wp-stage');
    card.appendChild(el('span', 's-n', String(i + 1).padStart(2, '0')));
    card.appendChild(el('h4', null, s.n));
    card.appendChild(te(s.te, 'wp-ste'));
    card.appendChild(
      el('p', 'wp-dates', fD(A.sow + s.a * DAY) + ' → ' + fD(A.sow + (s.b - 1) * DAY) + ' · ' + n + ' days')
    );
    var ul = el('ul');
    [
      ['Rain', r0(rmed) + ' mm  (' + r0(pct(rain, 0.2)) + '–' + r0(pct(rain, 0.8)) + ')'],
      ['Temp', r0(tx) + '° / ' + r0(tn) + '°'],
      ['Water need', r0(etc) + ' mm'],
      ['Rain covers', r0(cover * 100) + '%'],
      ['Irrigate', irr >= 1 ? '≈ ' + r0(irr) + ' mm' : 'not usually']
    ].forEach(function (r) {
      var li = el('li');
      li.appendChild(el('span', null, r[0]));
      li.appendChild(el('b', null, r[1]));
      ul.appendChild(li);
    });
    card.appendChild(ul);
    var mine = issues.filter(function (x) {
        return x.stage === i;
      }),
      worst = 0;
    mine.forEach(function (x) {
      if (x.sev > worst) worst = x.sev;
    });
    var foot = el('div', 'wp-sfoot');
    foot.appendChild(chip(worst, worst ? ['', 'Watch', 'Risk', 'High risk'][worst] : 'Looks fine'));
    if (mine.length)
      foot.appendChild(
        el(
          'span',
          'wp-sl',
          mine
            .slice(0, 2)
            .map(function (x) {
              return x.en;
            })
            .join(' · ')
        )
      );
    card.appendChild(foot);
    g.appendChild(card);
  });
  host.appendChild(g);
  if (S_.per)
    host.appendChild(
      el(
        'p',
        'wp-foot',
        'Perennial crop: this shows the first 365 days after planting. Repeat the weather check each year; flowering months (Dec–Feb for mango and cashew) are especially sensitive to fog and unseasonal rain.'
      )
    );
}

// Issue cards
function renderIssues(host, A, issues) {
  if (!issues.length) {
    var ok = el('div', 'wp-good');
    ok.appendChild(el('b', null, 'No significant weather risk found. '));
    ok.appendChild(
      document.createTextNode(
        'In none of the ' +
          A.n +
          ' replayed years did a major heat, dry-spell, waterlogging or disease-weather trigger repeat often enough to flag. Keep the routine scouting and use the 16-day planner for spray and irrigation timing.'
      )
    );
    host.appendChild(ok);
    return;
  }
  var g = el('div', 'wp-issues');
  issues.forEach(function (x) {
    var c = el('article', 'wp-issue wp-b' + x.sev);
    var top = el('div', 'wp-itop'),
      h = el('div');
    h.appendChild(el('h4', null, x.en));
    if (x.sub) h.appendChild(el('p', 'wp-isub', x.sub));
    h.appendChild(te(x.te, 'wp-ite'));
    top.appendChild(h);
    var pr = el('div', 'wp-prob');
    pr.appendChild(chip(x.sev, ['', 'Watch', 'Risk', 'High risk'][x.sev]));
    pr.appendChild(el('span', 'wp-odds', x.static ? 'calendar risk' : x.k + ' of ' + x.N + ' years'));
    top.appendChild(pr);
    c.appendChild(top);
    var when = x.stage >= 0 ? A.S_.st[x.stage] : null;
    if (when)
      c.appendChild(
        el(
          'p',
          'wp-when',
          'Most likely at: ' +
            when.n +
            ' · ' +
            fD(A.sow + when.a * DAY) +
            ' – ' +
            fD(A.sow + (when.b - 1) * DAY)
        )
      );
    c.appendChild(el('p', 'wp-why', x.why));
    var ul = el('ul', 'wp-fix');
    x.fix.forEach(function (t) {
      ul.appendChild(el('li', null, t));
    });
    c.appendChild(el('p', 'wp-fixh', 'What to do'));
    c.appendChild(ul);
    var tf = el('p', 'te wp-tf', x.tf);
    tf.setAttribute('lang', 'te');
    c.appendChild(tf);
    g.appendChild(c);
  });
  host.appendChild(g);
}
