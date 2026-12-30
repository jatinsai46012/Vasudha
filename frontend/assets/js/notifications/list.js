// The alerts themselves: loading, grouping by day, filters and long messages.
(function () {
  'use strict';

  var PER_PAGE = 50;
  var list = document.getElementById('npList'),
    lede = document.getElementById('npLede'),
    more = document.getElementById('npMore'),
    filters = document.getElementById('npFilters');
  var items = [],
    total = 0,
    page = 1,
    show = 'all',
    state = 'loading';

  var ICONS = {
    weather:
      '<path d="M7 17.5h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.5-1A4.6 4.6 0 0 0 7 17.5Z"/><path d="m12.5 12-2.4 4h3.4l-2 4.4"/>',
    other:
      '<path d="M4 10v4h3l7 4.5v-13L7 10z"/><path d="M17.5 9.2a4 4 0 0 1 0 5.6"/><path d="M20 6.8a7.4 7.4 0 0 1 0 10.4"/>'
  };

  function telugu() {
    return document.body.classList.contains('lang-te');
  }
  function say(en, te) {
    return telugu() ? te : en;
  }
  function make(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }
  function locale() {
    return telugu() ? 'te-IN' : 'en-IN';
  }
  function dayOf(date) {
    var today = new Date(),
      yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return say('Today', 'ఈ రోజు');
    if (date.toDateString() === yesterday.toDateString()) return say('Yesterday', 'నిన్న');
    return date.toLocaleDateString(locale(), {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  }
  function kindOf(item) {
    return item.alert_type === 'weather' ? 'weather' : 'other';
  }
  function fits(item) {
    if (show === 'all') return true;
    if (show === 'failed') return item.status === 'failed';
    return kindOf(item) === show;
  }

  function card(item, order) {
    var failed = item.status === 'failed',
      el = make('article', 'np-card' + (failed ? ' failed' : ''));
    el.style.setProperty('--n', Math.min(order, 9));
    var icon = make('span', 'np-icon');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      ICONS[kindOf(item)] +
      '</svg>';
    el.appendChild(icon);

    var body = make('div', 'np-body'),
      head = make('div', 'np-head');
    head.appendChild(
      make(
        'h3',
        '',
        item.title ||
          item.subject ||
          (kindOf(item) === 'weather'
            ? say('Weather alert', 'వాతావరణ హెచ్చరిక')
            : say('Alert message', 'అలర్ట్ సందేశం'))
      )
    );
    var status = { sent: say('Sent', 'పంపబడింది'), failed: say('Not delivered', 'చేరలేదు') }[item.status];
    head.appendChild(make('span', 'np-badge', status || say('Sending', 'పంపుతోంది')));
    body.appendChild(head);

    var message = String(item.message || '').trim();
    if (message) {
      var text = make('p', 'np-text', message);
      body.appendChild(text);
      if (message.length > 220 || message.split('\n').length > 4) {
        text.classList.add('short');
        var toggle = make('button', 'np-toggle', say('Show all', 'పూర్తిగా చూపండి'));
        toggle.type = 'button';
        toggle.setAttribute('aria-expanded', 'false');
        toggle.addEventListener('click', function () {
          var open = text.classList.toggle('short') === false;
          toggle.setAttribute('aria-expanded', String(open));
          toggle.textContent = open ? say('Show less', 'తక్కువ చూపండి') : say('Show all', 'పూర్తిగా చూపండి');
        });
        body.appendChild(toggle);
      }
    }
    if (failed && item.failure_reason) body.appendChild(make('p', 'np-reason', item.failure_reason));

    var date = new Date(item.created_at),
      facts = [];
    if (!isNaN(date)) facts.push(date.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' }));
    if (item.recipient) facts.push(say('To ', 'గ్రహీత: ') + item.recipient);
    if (item.village) facts.push(item.village);
    var foot = make('p', 'np-facts');
    facts.forEach(function (fact) {
      foot.appendChild(make('span', '', fact));
    });
    body.appendChild(foot);
    el.appendChild(body);

    el.addEventListener('pointerenter', function () {
      window.Lanterns.light(item.id);
    });
    el.addEventListener('pointerleave', function () {
      window.Lanterns.light(null);
    });
    return el;
  }

  function empty(title, text) {
    var el = make('div', 'np-empty');
    el.appendChild(make('h2', '', title));
    el.appendChild(make('p', '', text));
    return el;
  }

  function summary() {
    if (state === 'loading') return say('Looking for your alerts…', 'మీ అలర్ట్‌ల కోసం చూస్తోంది…');
    if (state !== 'ready' || !total) return '';
    var lost = items.filter(function (item) {
      return item.status === 'failed';
    }).length;
    var text = say(
      total === 1
        ? 'One alert has gone out from your account.'
        : total + ' alerts have gone out from your account.',
      'మీ ఖాతా నుండి ' + total + ' అలర్ట్‌లు వెళ్లాయి.'
    );
    if (lost)
      text += say(' ' + lost + (lost === 1 ? ' was' : ' were') + ' not delivered.', ' ' + lost + ' చేరలేదు.');
    return text;
  }

  function render() {
    list.textContent = '';
    lede.textContent = summary();
    filters.hidden = state !== 'ready' || !items.length;
    Array.prototype.forEach.call(filters.children, function (button) {
      var name = button.getAttribute('data-show');
      button.setAttribute('aria-pressed', String(name === show));
      button.querySelector('b').textContent = items.filter(function (item) {
        return name === 'all' || (name === 'failed' ? item.status === 'failed' : kindOf(item) === name);
      }).length;
    });
    more.hidden = state !== 'ready' || items.length >= total;
    if (state === 'loading') return;
    if (state === 'signin')
      return list.appendChild(
        empty(
          say('Please sign in again', 'దయచేసి మళ్ళీ సైన్ ఇన్ చేయండి'),
          say(
            'Your session has ended. Open VASUDHA and sign in to see your alerts.',
            'మీ సెషన్ ముగిసింది. వసుధలో సైన్ ఇన్ చేయండి.'
          )
        )
      );
    if (state === 'error')
      return list.appendChild(
        empty(
          say('Your alerts could not be loaded', 'మీ అలర్ట్‌లు తెరవలేకపోయాం'),
          say(
            'Check that the VASUDHA window is still running, then tap the bell.',
            'వసుధ నడుస్తోందో చూసి, గంటను తాకండి.'
          )
        )
      );
    if (!items.length)
      return list.appendChild(
        empty(
          say('No alerts yet', 'ఇంకా అలర్ట్‌లు లేవు'),
          say(
            'When an alert email goes out from Send Alert, it appears here with its day and time.',
            'అలర్ట్ ఇమెయిల్ పంపినప్పుడు, అది రోజు, సమయంతో ఇక్కడ కనిపిస్తుంది.'
          )
        )
      );
    var chosen = items.filter(fits),
      day = null,
      group = null;
    if (!chosen.length)
      return list.appendChild(
        empty(
          say('Nothing here', 'ఇక్కడ ఏమీ లేదు'),
          say('Choose another filter above.', 'పైన వేరే ఎంపికను ఎంచుకోండి.')
        )
      );
    chosen.forEach(function (item, i) {
      var name = dayOf(new Date(item.created_at));
      if (name !== day) {
        day = name;
        group = make('section', 'np-day');
        group.appendChild(make('h2', '', name));
        list.appendChild(group);
      }
      group.appendChild(card(item, i));
    });
  }

  function load(next) {
    var wanted = next || 1;
    return window
      .bhFetch('/api/notifications?per_page=' + PER_PAGE + '&page=' + wanted)
      .then(function (answer) {
        if (answer.status === 401) throw 'signin';
        if (!answer.ok) throw 'error';
        return answer.json();
      })
      .then(function (json) {
        var fresh = json.data.notifications,
          known = {};
        items.forEach(function (item) {
          known[item.id] = 1;
        });
        var added = fresh.filter(function (item) {
          return !known[item.id];
        });
        // nothing changed: leave the page, and any message the reader has opened, alone
        if (
          wanted === 1 &&
          state === 'ready' &&
          json.data.pagination.total === total &&
          JSON.stringify(fresh) === JSON.stringify(items.slice(0, fresh.length))
        )
          return 0;
        // page 1 brings the newest state of old alerts too; later pages are added below
        if (wanted === 1) {
          page = 1;
          items = fresh;
        } else {
          page = wanted;
          items = items.concat(added);
        }
        total = json.data.pagination.total;
        state = 'ready';
        window.Lanterns.set(items);
        render();
        return wanted === 1 ? added.length : 0;
      })
      .catch(function (reason) {
        state = reason === 'signin' ? 'signin' : 'error';
        items = [];
        window.Lanterns.set(items);
        render();
        return 0;
      });
  }

  filters.addEventListener('click', function (event) {
    var button = event.target.closest('button');
    if (!button) return;
    show = button.getAttribute('data-show');
    render();
  });
  more.addEventListener('click', function () {
    load(page + 1);
  });

  window.Notices = {
    load: load,
    render: render,
    total: function () {
      return total;
    },
    ready: function () {
      return state === 'ready';
    }
  };
  render();
})();
