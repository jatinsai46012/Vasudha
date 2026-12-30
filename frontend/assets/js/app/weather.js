// Current weather and the 7-day panel.

'use strict';

// Weather (Open-Meteo, no key required)
var WX = { cache: {}, reqId: 0 };
var WMO = {
  0: ['☀️', 'Clear sky'],
  1: ['🌤️', 'Mainly clear'],
  2: ['⛅', 'Partly cloudy'],
  3: ['☁️', 'Overcast'],
  45: ['🌫️', 'Fog'],
  48: ['🌫️', 'Rime fog'],
  51: ['🌦️', 'Light drizzle'],
  53: ['🌦️', 'Drizzle'],
  55: ['🌧️', 'Dense drizzle'],
  56: ['🌧️', 'Freezing drizzle'],
  57: ['🌧️', 'Freezing drizzle'],
  61: ['🌦️', 'Light rain'],
  63: ['🌧️', 'Rain'],
  65: ['🌧️', 'Heavy rain'],
  66: ['🌧️', 'Freezing rain'],
  67: ['🌧️', 'Freezing rain'],
  71: ['🌨️', 'Light snow'],
  73: ['🌨️', 'Snow'],
  75: ['❄️', 'Heavy snow'],
  77: ['❄️', 'Snow grains'],
  80: ['🌦️', 'Light showers'],
  81: ['🌧️', 'Showers'],
  82: ['⛈️', 'Violent showers'],
  85: ['🌨️', 'Snow showers'],
  86: ['❄️', 'Heavy snow showers'],
  95: ['⛈️', 'Thunderstorm'],
  96: ['⛈️', 'Thunderstorm, hail'],
  99: ['⛈️', 'Severe thunderstorm, hail']
};
function wmoIcon(c) {
  return (WMO[c] || ['🌡️', 'Weather'])[0];
}
function wmoLabel(c) {
  return (WMO[c] || ['🌡️', 'Weather'])[1];
}
function dayName(iso, i) {
  if (i === 0) return 'Today';
  var d = new Date(iso + 'T00:00:00');
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
}
function loadWeather(p) {
  var key = p.la.toFixed(3) + ',' + p.lo.toFixed(3);
  var mini = $('#wxMini'),
    out = $('#wxOut');
  mini.style.display = 'flex';
  mini.classList.add('on');
  mini.textContent = '';
  mini.appendChild(el('span', 'wx-loading', 'Fetching live weather for ' + p.n + '…'));
  out.style.display = 'block';
  out.classList.add('on');
  out.classList.add('in');
  out.textContent = '';
  out.appendChild(el('span', 'wx-loading', 'Loading forecast…'));
  var myReq = ++WX.reqId;
  if (WX.cache[key]) {
    renderWeather(p, WX.cache[key], myReq);
    return;
  }
  var url =
    'https://api.open-meteo.com/v1/forecast?latitude=' +
    p.la.toFixed(4) +
    '&longitude=' +
    p.lo.toFixed(4) +
    '&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max' +
    '&timezone=auto&forecast_days=7';
  fetch(url)
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (data) {
      WX.cache[key] = data;
      renderWeather(p, data, myReq);
    })
    .catch(function (err) {
      if (myReq !== WX.reqId) return;
      mini.textContent = '';
      mini.appendChild(el('span', 'wx-err', 'Live weather unavailable — check your internet connection.'));
      out.textContent = '';
      out.appendChild(
        el('span', 'wx-fail', "Couldn't reach the weather service. Check your connection and try again.")
      );
      out.classList.add('on');
    });
}
function renderWeather(p, data, myReq) {
  if (myReq !== WX.reqId) return;
  var mini = $('#wxMini'),
    out = $('#wxOut');
  var cur = data.current,
    daily = data.daily;

  // Mini strip (hero panel)
  mini.textContent = '';
  mini.appendChild(el('span', 'wx-ic', wmoIcon(cur.weather_code)));
  var now = el('span', 'wx-now', Math.round(cur.temperature_2m) + '°C');
  now.appendChild(el('small', null, wmoLabel(cur.weather_code)));
  mini.appendChild(now);
  var meta = el('span', 'wx-meta');
  meta.appendChild(el('span', null, 'Humidity ' + Math.round(cur.relative_humidity_2m) + '%'));
  meta.appendChild(el('span', null, 'Wind ' + Math.round(cur.wind_speed_10m) + ' km/h'));
  if (daily.precipitation_probability_max && daily.precipitation_probability_max[0] != null)
    meta.appendChild(el('span', null, 'Rain chance today ' + daily.precipitation_probability_max[0] + '%'));
  mini.appendChild(meta);
  mini.classList.add('on');

  // Full 7-day panel (results section)
  out.textContent = '';
  var head = el('div', 'wx-panel-head');
  var h4 = el('h4', null, p.n + ' · next ' + daily.time.length + ' days');
  head.appendChild(h4);
  head.appendChild(el('span', null, 'Live · Open-Meteo'));
  out.appendChild(head);
  var grid = el('div', 'wx-days');
  var totalRain = 0,
    maxPop = 0,
    heavyDays = 0;
  for (var i = 0; i < daily.time.length; i++) {
    var pop = daily.precipitation_probability_max ? daily.precipitation_probability_max[i] : null;
    var rain = daily.precipitation_sum ? daily.precipitation_sum[i] : 0;
    totalRain += rain || 0;
    if (pop != null) maxPop = Math.max(maxPop, pop);
    if ((rain || 0) >= 20) heavyDays++;
    var day = el('div', 'wx-day');
    day.appendChild(el('span', 'd', dayName(daily.time[i], i)));
    day.appendChild(el('span', 'ic', wmoIcon(daily.weather_code[i])));
    var hi = el('span', 'hi', Math.round(daily.temperature_2m_max[i]) + '°');
    hi.appendChild(el('span', 'lo', Math.round(daily.temperature_2m_min[i]) + '°'));
    day.appendChild(document.createElement('br'));
    day.appendChild(hi);
    if (pop != null) day.appendChild(el('span', 'pp', pop + '% rain'));
    grid.appendChild(day);
  }
  out.appendChild(grid);
  /* advisory line tied to the forecast */
  var adv;
  if (heavyDays >= 2 || totalRain > 60)
    adv =
      '<b>Heavy rain expected</b> — ' +
      Math.round(totalRain) +
      ' mm over the week. Delay sowing or top-dressing, and open field drains before the next spell.';
  else if (maxPop >= 60 && totalRain > 15)
    adv =
      '<b>Rain likely</b> this week (' +
      Math.round(totalRain) +
      ' mm forecast). Time any fertiliser or spray application for a dry window.';
  else if (totalRain < 5 && maxPop < 25)
    adv =
      '<b>Dry week ahead</b> — under 5 mm forecast. If the field is rain-fed, irrigation or moisture conservation will matter more than usual.';
  else
    adv =
      'Conditions look moderate — ' +
      Math.round(totalRain) +
      ' mm forecast over the week. Normal field operations should be fine.';
  var advBox = el('div', 'wx-advisory');
  advBox.innerHTML = adv;
  out.appendChild(advBox);
  var risks = [];
  if ([95, 96, 99].indexOf(cur.weather_code) >= 0)
    risks.push({
      k: 'storm_now',
      title: 'Thunderstorm risk now',
      text: 'Move indoors and avoid trees, poles, open fields and water.',
      level: 'severe'
    });
  for (var ri = 0; ri < daily.time.length; ri++) {
    var gust = daily.wind_gusts_10m_max ? daily.wind_gusts_10m_max[ri] : 0;
    if ([95, 96, 99].indexOf(daily.weather_code[ri]) >= 0)
      risks.push({
        k: 'storm',
        title: 'Storm signal · ' + dayName(daily.time[ri], ri),
        text: 'Plan field work around the storm. Keep people and livestock sheltered.',
        level: 'severe'
      });
    if ((daily.precipitation_sum[ri] || 0) >= 50)
      risks.push({
        k: 'rain',
        title: 'Heavy rain · ' + dayName(daily.time[ri], ri),
        text: 'Clear drainage, avoid floodwater and postpone spraying or fertiliser.',
        level: 'warning'
      });
    if (gust >= 50)
      risks.push({
        k: 'wind',
        title: 'Strong wind · ' + dayName(daily.time[ri], ri),
        text: 'Secure loose sheets, pumps and nursery supports; avoid exposed work.',
        level: 'warning'
      });
    if ((daily.temperature_2m_max[ri] || 0) >= 40)
      risks.push({
        k: 'heat',
        title: 'Heat stress · ' + dayName(daily.time[ri], ri),
        text: 'Irrigate early, provide shade and protect outdoor workers from midday heat.',
        level: 'warning'
      });
  }
  if (cur.temperature_2m >= 40)
    risks.unshift({
      title: 'Heat stress now',
      text: 'Drink water, avoid midday exposure and check children, older adults and workers.',
      level: 'warning'
    });
  var alert = el('div', 'wx-alerts');
  alert.setAttribute('data-testid', 'climate-alert-banner');
  if (risks.length) {
    var ah = el('div', 'wx-alert-head');
    var head = el('strong', '', 'Sudden climate change signals');
    head.setAttribute('data-i18n', 'alerts.head');
    ah.appendChild(head);
    var actions = el('div', 'wx-alert-actions');
    var btnV = el('button', 'wx-icon-btn', '🔊 Telugu voice');
    btnV.type = 'button';
    btnV.setAttribute('data-testid', 'voice-alerts-btn');
    btnV.setAttribute('data-lang', 'te');
    btnV.setAttribute('data-i18n', 'alerts.voice.te');
    actions.appendChild(btnV);
    var btnV2 = el('button', 'wx-icon-btn', '🔊 English');
    btnV2.type = 'button';
    btnV2.setAttribute('data-testid', 'voice-alerts-btn-en');
    btnV2.setAttribute('data-lang', 'en');
    btnV2.setAttribute('data-i18n', 'alerts.voice.en');
    actions.appendChild(btnV2);
    var btnS = el('button', 'wx-icon-btn', '✉️ Email alerts');
    btnS.type = 'button';
    btnS.setAttribute('data-testid', 'email-alert-btn');
    btnS.setAttribute('data-i18n', 'alerts.email');
    actions.appendChild(btnS);
    var btnStop = el('button', 'wx-icon-btn wx-icon-stop', '⏹ Stop');
    btnStop.type = 'button';
    btnStop.setAttribute('data-testid', 'voice-stop-btn');
    btnStop.setAttribute('data-i18n', 'alerts.stop');
    actions.appendChild(btnStop);
    ah.appendChild(actions);
    var src = el('span', 'wx-alert-src', 'Live model signal · Open-Meteo');
    src.setAttribute('data-i18n', 'alerts.src');
    ah.appendChild(src);
    alert.appendChild(ah);
    risks.slice(0, 4).forEach(function (r) {
      var card = el('div', 'wx-precaution ' + r.level);
      card.setAttribute('data-testid', 'precaution-card');
      var b = el('b', '', r.title);
      b.setAttribute('data-i18n', 'risk.title.' + r.k);
      card.appendChild(b);
      var pp = el('p', '', r.text);
      pp.setAttribute('data-i18n', 'risk.text.' + r.k);
      card.appendChild(pp);
      alert.appendChild(card);
    });
    var note = el(
      'small',
      'wx-alert-note',
      'Model-derived guidance, not an official warning. Check IMD alerts for authoritative notices.'
    );
    note.setAttribute('data-testid', 'alert-source-note');
    note.setAttribute('data-i18n', 'alerts.note');
    alert.appendChild(note);
    // Expose payload for voice / email alert features
    var payload = {
      village: p.n,
      district: window.BH_LAST_DISTRICT || '',
      risks: risks.slice(0, 4).map(function (r) {
        return { title: r.title, text: r.text, level: r.level, k: r.k };
      })
    };
    alert.setAttribute('data-alert-payload', JSON.stringify(payload));
    // AUTO-ACTION ROW (auto-voice + email alert)
    var hasSevere = risks.some(function (r) {
      return r.level === 'severe';
    });
    var autoRow = el('div', 'wx-auto-row');
    autoRow.setAttribute('data-testid', 'alert-auto-row');
    var muteKey = 'bh_voice_mute';
    var isMuted = false;
    try {
      isMuted = localStorage.getItem(muteKey) === '1';
    } catch (_) {}
    var muteBtn = el(
      'button',
      'wx-icon-btn' + (isMuted ? '' : ' on'),
      isMuted ? '🔇 Muted' : '🔔 Auto-voice on'
    );
    muteBtn.type = 'button';
    muteBtn.setAttribute('data-testid', 'auto-voice-toggle');
    muteBtn.setAttribute('data-i18n', isMuted ? 'alerts.muted' : 'alerts.autovoice');
    muteBtn.addEventListener('click', function () {
      var cur = false;
      try {
        cur = localStorage.getItem(muteKey) === '1';
        localStorage.setItem(muteKey, cur ? '0' : '1');
      } catch (_) {}
      var nowMuted = !cur;
      muteBtn.textContent = nowMuted ? '🔇 Muted' : '🔔 Auto-voice on';
      muteBtn.setAttribute('data-i18n', nowMuted ? 'alerts.muted' : 'alerts.autovoice');
      muteBtn.classList.toggle('on', !nowMuted);
      if (nowMuted && window.speechSynthesis) window.speechSynthesis.cancel();
      try {
        window.dispatchEvent(new CustomEvent('bh:i18n-refresh'));
      } catch (_) {}
    });
    autoRow.appendChild(muteBtn);
    // Email alert link with the saved addresses (up to 3)
    var mailTo = (window.BH_ALERT_EMAILS || []).filter(Boolean).slice(0, 3);
    if (hasSevere && mailTo.length) {
      var msgLines = ['VASUDHA alert for ' + p.n + ':'];
      risks.slice(0, 3).forEach(function (r) {
        msgLines.push('- ' + r.title + ': ' + r.text);
      });
      var msg = msgLines.join('\n').slice(0, 320);
      var mailA = document.createElement('button');
      mailA.type = 'button';
      mailA.className = 'wx-icon-btn wx-auto-mail';
      mailA.textContent = '✉️ Send alert to ' + mailTo.length + ' address' + (mailTo.length > 1 ? 'es' : '');
      mailA.setAttribute('data-testid', 'auto-email-link');
      mailA.addEventListener('click', function () {
        try {
          window.dispatchEvent(
            new CustomEvent('bh:send-alert', {
              detail: {
                alert_type: 'weather',
                subject: 'VASUDHA weather warning for ' + p.n,
                message: msg,
                village: p.n
              }
            })
          );
        } catch (_) {}
      });
      autoRow.appendChild(mailA);
    } else if (hasSevere) {
      var hint = el('span', 'wx-auto-hint', 'Open Send Alert to email this warning to up to 3 addresses.');
      hint.setAttribute('data-i18n', 'alerts.autohint');
      autoRow.appendChild(hint);
    }
    alert.appendChild(autoRow);
    // AUTO-PLAY VOICE if severe and not muted
    if (hasSevere && !isMuted) {
      setTimeout(function () {
        try {
          var curLang = document.body.classList.contains('lang-te') ? 'te' : 'en';
          if (window.__speakAlertsAuto) window.__speakAlertsAuto(curLang);
        } catch (_) {}
      }, 900);
    }
  } else {
    var clear = el('div', 'wx-all-clear', 'No sudden climate signal detected in the current 7-day forecast.');
    clear.setAttribute('data-i18n', 'alerts.clear');
    alert.appendChild(clear);
  }
  out.appendChild(alert);
  out.classList.add('on');
  out.classList.add('in');
  // Notify feature module
  try {
    window.dispatchEvent(new CustomEvent('bh:alerts-rendered', { detail: { village: p.n } }));
  } catch (_) {}
}
