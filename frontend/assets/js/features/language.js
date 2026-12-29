// English and Telugu.

'use strict';

// Language toggle (en <-> te)
var I18N = {
  'cl.title': { en: 'Watch the weather move across Andhra Pradesh', te: 'ఆంధ్రప్రదేశ్ మీద వాతావరణ కదలికను చూడండి' },
  'cl.lede': {
    en: 'Wind, rain, clouds and radar in real time. Tap a tab to switch layers — no login, no keys, refreshed every few minutes.',
    te: 'గాలి, వర్షం, మేఘాలు మరియు రాడార్ ప్రత్యక్షంగా. లేయర్ మార్చడానికి టాబ్ నొక్కండి — లాగిన్ అవసరం లేదు, కొన్ని నిమిషాలకు రీఫ్రెష్ అవుతుంది.'
  },
  'cl.tab.wind': { en: 'Wind & storm', te: 'గాలి & తుఫాను' },
  'cl.tab.rain': { en: 'Rain & clouds', te: 'వర్షం & మేఘాలు' },
  'cl.tab.radar': { en: 'Live radar', te: 'ప్రత్యక్ష రాడార్' },
  'cl.tab.temp': { en: 'Temperature', te: 'ఉష్ణోగ్రత' },
  'cl.legend.wind': {
    en: 'Wind and storm systems · deeper red = higher gust speed',
    te: 'గాలి మరియు తుఫాను · ముదురు ఎరుపు = ఎక్కువ వేగం'
  },
  'cl.legend.rain': {
    en: 'Rain and cloud cover · blue = precipitation, white = clouds',
    te: 'వర్షం మరియు మేఘాలు · నీలం = వర్షం, తెలుపు = మేఘాలు'
  },
  'cl.legend.radar': {
    en: 'Live weather radar · storms, past 2 hours, updates every 10 min',
    te: 'ప్రత్యక్ష రాడార్ · గత 2 గంటల తుఫానులు, ప్రతి 10 నిమిషాలకు అప్‌డేట్'
  },
  'cl.legend.temp': {
    en: 'Surface temperature · red > 38°C, orange 30–38, green < 30',
    te: 'భూతల ఉష్ణోగ్రత · ఎరుపు > 38°C, నారింజ 30–38, ఆకుపచ్చ < 30'
  },
  'cl.pinsToggle': { en: '📍 Storm pins', te: '📍 తుఫాను గుర్తులు' },
  'cl.pinsHint': { en: 'Live storm-pin overlay · 28 district markers', te: 'ప్రత్యక్ష గుర్తులు · 28 జిల్లాలు' },
  'alert.title': { en: 'Send Alert', te: 'అలర్ట్ పంపండి' },
  'alert.lede': {
    en: 'Send alert messages as warnings of weather and other alerts in this tab. Add up to 3 email addresses to send the alert email from TeamVasudha.',
    te: 'ఈ ట్యాబ్‌లో వాతావరణ హెచ్చరికలు మరియు ఇతర అలర్ట్ సందేశాలు పంపండి. TeamVasudha నుండి 3 ఇమెయిల్ చిరునామాల వరకు పంపవచ్చు.'
  },
  'alert.submit': { en: 'Send alert email', te: 'అలర్ట్ ఇమెయిల్ పంపండి' },
  'alert.type': { en: 'Alert type', te: 'అలర్ట్ రకం' },
  'alert.subject': { en: 'Subject (optional)', te: 'విషయము (ఐచ్ఛికం)' },
  'alert.message': { en: 'Alert message', te: 'అలర్ట్ సందేశం' },
  'alert.email1': { en: 'Email address 1', te: 'ఇమెయిల్ చిట్కా 1' },
  'alert.email2': { en: 'Email address 2 (optional)', te: 'ఇమెయిల్ చిట్కా 2 (ఐచ్ఛికం)' },
  'alert.email3': { en: 'Email address 3 (optional)', te: 'ఇమెయిల్ చిట్కా 3 (ఐచ్ఛికం)' },
  'alert.village': { en: 'Village (optional)', te: 'గ్రామం (ఐచ్ఛికం)' },
  'report.title': { en: 'Report', te: 'నివేదిక' },
  'report.lede': {
    en: 'Write a report message about a problem in VASUDHA. VASUDHA sends it to the TeamVasudha team.',
    te: 'VASUDHA లోని సమస్య గురించి నివేదిక రాయండి. VASUDHA ఇది TeamVasudha బృందానికి పంపుతుంది.'
  },
  'report.to': { en: 'To', te: 'కు' },
  'report.subject': { en: 'Subject (optional)', te: 'విషయము (ఐచ్ఛికం)' },
  'report.message': { en: 'Report message', te: 'నివేదిక సందేశం' },
  'report.submit': { en: 'Send report to TeamVasudha', te: 'TeamVasudha కు నివేదిక పంపండి' },
  'report.schedTitle': { en: 'Automatic report email', te: 'ఆటోమేటిక్ నివేదిక ఇమెయిల్' },
  'report.schedFreq': { en: 'Send me a report', te: 'నాకు నివేదిక పంపండి' },
  'report.schedDay': { en: 'Day of the week', te: 'వారంలో రోజు' },
  'report.schedSave': { en: 'Save schedule', te: 'షెడ్యూల్ సేవ్ చేయండి' },

  // ALERT BANNER
  'alerts.head': { en: 'Sudden climate change signals', te: 'అకస్మాత్తు వాతావరణ మార్పు సంకేతాలు' },
  'alerts.voice.te': { en: '🔊 Telugu voice', te: '🔊 తెలుగు వాయిస్' },
  'alerts.voice.en': { en: '🔊 English', te: '🔊 ఇంగ్లీష్' },
  'alerts.email': { en: '✉️ Send Alert', te: '✉️ అలర్ట్ పంపండి' },
  'alerts.stop': { en: '⏹ Stop', te: '⏹ ఆపు' },
  'alerts.src': { en: 'Live model signal · Open-Meteo', te: 'ప్రత్యక్ష మోడల్ · Open-Meteo' },
  'alerts.note': {
    en: 'Model-derived guidance, not an official warning. Check IMD alerts for authoritative notices.',
    te: 'మోడల్ ఆధారిత మార్గదర్శకం, అధికారిక హెచ్చరిక కాదు. అధికారిక సమాచారం కోసం IMD హెచ్చరికలు చూడండి.'
  },
  'alerts.clear': {
    en: 'No sudden climate signal detected in the current 7-day forecast.',
    te: 'వచ్చే 7 రోజుల సూచనలో అకస్మాత్తు వాతావరణ మార్పు కనిపించలేదు.'
  },
  'alerts.muted': { en: '🔇 Muted', te: '🔇 మ్యూట్' },
  'alerts.autovoice': { en: '🔔 Auto-voice on', te: '🔔 స్వయంచాలక వాయిస్ ఆన్' },
  'alerts.autohint': {
    en: 'Open Send Alert to email this warning to up to 3 addresses.',
    te: 'ఈ హెచ్చరికను 3 చిరునామాల వరకు ఇమెయిలు పంపడానికి అలర్ట్ పంపండి ట్యాబ్ తెరవండి.'
  },
  // RISK TITLES / TEXTS
  'risk.title.storm_now': { en: 'Thunderstorm risk now', te: 'ఇప్పుడు ఉరుములతో కూడిన వర్షం' },
  'risk.text.storm_now': {
    en: 'Move indoors and avoid trees, poles, open fields and water.',
    te: 'లోపలికి వెళ్లండి. చెట్లు, స్తంభాలు, బహిరంగ మైదానం, నీటికి దూరంగా ఉండండి.'
  },
  'risk.title.storm': { en: 'Storm signal', te: 'తుఫాను హెచ్చరిక' },
  'risk.text.storm': {
    en: 'Plan field work around the storm. Keep people and livestock sheltered.',
    te: 'తుఫాను చుట్టూ పొల పనులు ప్రణాళిక చేయండి. ప్రజలను, పశువులను రక్షణలో ఉంచండి.'
  },
  'risk.title.rain': { en: 'Heavy rain', te: 'అధిక వర్షం' },
  'risk.text.rain': {
    en: 'Clear drainage, avoid floodwater and postpone spraying or fertiliser.',
    te: 'కాలువలు శుభ్రం చేయండి. వరద నీటిని నివారించి, పిచికారీ లేదా ఎరువును వాయిదా వేయండి.'
  },
  'risk.title.wind': { en: 'Strong wind', te: 'బలమైన గాలి' },
  'risk.text.wind': {
    en: 'Secure loose sheets, pumps and nursery supports; avoid exposed work.',
    te: 'షీట్లు, పంపులు, నర్సరీ నిర్మాణాలు గట్టి చేయండి; బహిరంగ పని నివారించండి.'
  },
  'risk.title.heat': { en: 'Heat stress', te: 'వేడి ఒత్తిడి' },
  'risk.text.heat': {
    en: 'Irrigate early, provide shade and protect outdoor workers from midday heat.',
    te: 'త్వరగా నీరుపెట్టండి, నీడ ఏర్పాటు చేయండి; మధ్యాహ్న వేడి నుంచి కూలీలను రక్షించండి.'
  },
  // FORECAST + PLANNER + HEATMAP + CACHE + FOOTER
  'wx.next7': { en: 'next 7 days', te: 'రాబోయే 7 రోజులు' },
  'wx.liveSrc': { en: 'LIVE · OPEN-METEO', te: 'ప్రత్యక్ష · OPEN-METEO' },
  'heat.legend.severe': { en: 'Severe · storm/heat', te: 'తీవ్రం · తుఫాను/వేడి' },
  'heat.legend.warning': { en: 'Warning · rain/wind', te: 'హెచ్చరిక · వర్షం/గాలి' },
  'heat.legend.calm': { en: 'Calm', te: 'సాధారణ' },
  'heat.legend.none': { en: 'No data', te: 'సమాచారం లేదు' },
  'heat.btn': { en: '🌡 Show state climate alerts', te: '🌡 రాష్ట్ర హెచ్చరికలు' },
  'cache.pill': { en: 'Cached archive', te: 'కాష్ ఆర్కైవ్' },
  'cache.clear': { en: 'Clear', te: 'క్లియర్' },
  'kpi.bestfit': { en: 'Best fit', te: 'ఉత్తమ పంట' },
  'kpi.fitscore': { en: 'Fit score', te: 'అనుకూలత' },
  'kpi.plot': { en: 'Plot', te: 'పొలం' },
  'kpi.net': { en: 'Est. net', te: 'అంచనా ఆదాయం' },
  'kpi.water': { en: 'Water need', te: 'నీటి అవసరం' },
  'kpi.duration': { en: 'Duration', te: 'కాలం' },
  'kpi.data': { en: 'Data', te: 'సమాచారం' },
  'voice.listen': { en: 'Listening… speak the village name', te: 'వింటున్నాను… ఊరు పేరు చెప్పండి' },
  'voice.heard': { en: 'Heard:', te: 'విన్నాను:' },
  'voice.notfound': { en: 'Sorry, no match. Try again.', te: 'క్షమించండి, సరిపోలేదు. మళ్లీ ప్రయత్నించండి.' },
  'voice.unsupported': {
    en: 'Voice search not supported in this browser.',
    te: 'ఈ బ్రౌజర్‌లో వాయిస్ శోధన మద్దతు లేదు.'
  },
  'voice.denied': { en: 'Microphone permission denied.', te: 'మైక్రోఫోన్ అనుమతి తిరస్కరించబడింది.' }
};
function applyI18n(l) {
  document.body.classList.remove('lang-en', 'lang-te');
  document.body.classList.add('lang-' + l);
  document.documentElement.setAttribute('lang', l === 'te' ? 'te' : 'en');
  Object.keys(I18N).forEach(function (k) {
    var v = I18N[k] && I18N[k][l];
    if (!v) return;
    document.querySelectorAll("[data-i18n='" + k + "']").forEach(function (n) {
      if (!n.dataset.i18nEn) {
        n.dataset.i18nEn = n.textContent;
      }
      n.textContent = v;
    });
  });
  try {
    localStorage.setItem('bh_lang', l);
  } catch (_) {}
  document.querySelectorAll('#bhLangPill button').forEach(function (b) {
    b.classList.toggle('on', b.getAttribute('data-lang') === l);
  });
  // Update climate legend if visible
  if (window.__CL_ACTIVE__) {
    setClimateLayer(window.__CL_ACTIVE__, true);
  }
  // Refresh dynamic pill text
  try {
    refreshCacheInfo();
  } catch (_) {}
  // Refresh heat map list captions if painted
  if (typeof heatCache !== 'undefined' && heatCache && heatCache.items) {
    renderHeatList(heatCache.items);
  }
  // Refresh legend labels inside heat panel
  var hp = document.querySelector('.bh-heat-legend');
  if (hp) {
    var lbls = hp.querySelectorAll('span');
    var keys = ['heat.legend.severe', 'heat.legend.warning', 'heat.legend.calm', 'heat.legend.none'];
    keys.forEach(function (k, i) {
      var s = lbls[i];
      if (!s) return;
      var v = I18N[k] && I18N[k][l];
      if (v) {
        var ic = s.querySelector('i');
        s.textContent = '';
        if (ic) s.appendChild(ic);
        s.appendChild(document.createTextNode(v));
      }
    });
  }
  // Update send alert + notification modal texts
  var q = function (id) {
    return document.getElementById(id);
  };
  var t = I18N;
  var setTxt = function (el, val) {
    if (el && val) el.textContent = val;
  };
  var setLabels = function (formSel, keys) {
    var form = document.querySelector(formSel);
    if (!form) return;
    var labels = form.querySelectorAll('.bh-form-row > label');
    keys.forEach(function (k, i) {
      if (labels[i]) labels[i].textContent = t[k][l];
    });
  };
  setTxt(q('bhAlertTitle'), t['alert.title'][l]);
  var alede = document.querySelector('#bhAlertModal .lede');
  setTxt(alede, t['alert.lede'][l]);
  setLabels('#bhAlertForm', [
    'alert.type',
    'alert.subject',
    'alert.message',
    'alert.email1',
    'alert.email2',
    'alert.email3',
    'alert.village'
  ]);
  var asub = document.querySelector("#bhAlertForm [data-testid='alert-submit-btn']");
  setTxt(asub, t['alert.submit'][l]);
  setTxt(q('bhReportModalTitle'), t['report.title'][l]);
  var rlede = document.querySelector('#bhReportModal .lede');
  setTxt(rlede, t['report.lede'][l]);
  setLabels('#bhReportForm', ['report.to', 'report.subject', 'report.message']);
  var rsub = document.querySelector("#bhReportForm [data-testid='report-submit-btn']");
  setTxt(rsub, t['report.submit'][l]);
  setTxt(q('bhReportSchedTitle'), t['report.schedTitle'][l]);
  setLabels('#bhReportSchedForm', ['report.schedFreq', 'report.schedDay']);
  var rsched = document.querySelector("#bhReportSchedForm [data-testid='report-sched-save']");
  setTxt(rsched, t['report.schedSave'][l]);
}
document.querySelectorAll('#bhLangPill button').forEach(function (b) {
  b.addEventListener('click', function () {
    applyI18n(b.getAttribute('data-lang'));
  });
});
var storedLang = 'en';
try {
  storedLang = localStorage.getItem('bh_lang') || 'en';
} catch (_) {}
// Hide the English text that sits before a Telugu ".te" span/text in Telugu mode.
// Marks the inline elements and headings too, so "Paddy వరి" becomes only "వరి".
var BH_WRAP_TAGS = { SPAN: 1, EM: 1, I: 1, B: 1, STRONG: 1, SMALL: 1, SUP: 1, SUB: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1 };
function bhWrapBefore(te) {
  var parent = te.parentNode;
  if (!parent) return;
  var prev = te.previousSibling;
  var texts = [];
  while (prev) {
    if (prev.nodeType === 3) {
      if (!prev.nodeValue.trim()) {
        prev = prev.previousSibling;
        continue;
      }
      texts.unshift(prev);
      prev = prev.previousSibling;
      continue;
    }
    if (prev.nodeType === 1) {
      var tag = prev.tagName;
      var cls = prev.classList;
      if (cls.contains('en') || cls.contains('te') || prev.querySelector('.te')) break;
      if (prev.querySelector('svg,img,video,canvas,input,select,textarea,button')) {
        prev = prev.previousSibling;
        continue;
      }
      if (!BH_WRAP_TAGS[tag]) break;
      if (!cls.contains('en')) cls.add('en');
      prev = prev.previousSibling;
      continue;
    }
    break;
  }
  if (texts.length) {
    var wrap = document.createElement('span');
    wrap.className = 'en';
    parent.insertBefore(wrap, texts[0]);
    texts.forEach(function (n) {
      wrap.appendChild(n);
    });
  }
}
function bhWrapAllTe(root) {
  if (!root) return;
  if (root.nodeType === 1 && root.classList && root.classList.contains('te')) bhWrapBefore(root);
  if (root.querySelectorAll) {
    Array.prototype.forEach.call(root.querySelectorAll('.te'), bhWrapBefore);
  }
}
bhWrapAllTe(document);
// New Telugu spans can arrive from JS (crop cards, planner). Wrap them as they appear.
if (window.MutationObserver && document.body) {
  new MutationObserver(function (muts) {
    muts.forEach(function (m) {
      Array.prototype.forEach.call(m.addedNodes || [], function (n) {
        if (n.nodeType === 1) bhWrapAllTe(n);
      });
    });
  }).observe(document.body, { childList: true, subtree: true });
}
applyI18n(storedLang);
