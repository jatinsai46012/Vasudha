// Complete Telugu layer.
// Translates any English DOM text or attribute that has a Telugu entry.
// Works together with the .en/.te spans used by the app pages.

(function () {
  'use strict';

  var DICT = {};
  (window.BH_TE_ENTRIES || []).forEach(function (pair) {
    if (pair && pair[0] && pair[1]) DICT[pair[0]] = pair[1];
  });

  // Pattern rules for strings that carry numbers or names.
  var RULES = [
    [/^(\d+) matches?$/, '$1 సరిపోలికలు'],
    [/^Top (\d+) of (\d+) · fit score out of 100$/, 'మొదటి $1 / $2 · 100లో అనుకూలత స్కోరు'],
    [/^Cached archive · (\d+) villages?$/, 'కాష్ ఆర్కైవ్ · $1 గ్రామాలు'],
    [/^(\d+) saved$/, '$1 సేవ్ చేయబడ్డాయి'],
    [/^(\d+) report$/, '$1 నివేదిక'],
    [/^(\d+) reports$/, '$1 నివేదికలు'],
    [/^(\d+) task$/, '$1 పని'],
    [/^(\d+) tasks$/, '$1 పనులు'],
    [/^(\d+)% rain$/, '$1% వర్షం'],
    [/^Next report: (.+)$/, 'తదుపరి నివేదిక: $1'],
    [/^Alert email sent to (\d+) addresses?\.$/, 'అలర్ట్ ఇమెయిల్ $1 చిరునామాలకు పంపబడింది.'],
    [/^Alert email sent to (\d+) addresses?\. (\d+) failed\.$/, 'అలర్ట్ ఇమెయిల్ $1 చిరునామాలకు పంపబడింది. $2 విఫలమయ్యాయి.'],
    [/^Some emails failed: (.+)$/, 'కొన్ని ఇమెయిల్లు విఫలమయ్యాయి: $1'],
    [/^Enter a valid email address: (.+)$/, 'సరైన ఇమెయిల్ చిరునామా ఇవ్వండి: $1'],
    [/^Report email could not be sent\. (.+)$/, 'నివేదిక ఇమెయిల్ పంపలేకపోయాం. $1'],
    [/^Alert email could not be sent\. (.+)$/, 'అలర్ట్ ఇమెయిల్ పంపలేకపోయాం. $1'],
    [/^Storm ahead · (.+)$/, 'తుఫాను ముందుంది · $1'],
    [/^Storm signal · (.+)$/, 'తుఫాను హెచ్చరిక · $1'],
    [/^Heavy rain · (.+)$/, 'భారీ వర్షం · $1'],
    [/^Strong wind · (.+)$/, 'బలమైన గాలి · $1'],
    [/^Heat stress · (.+)$/, 'వేడి ఒత్తిడి · $1'],
    [/^— (\d+) mm over the week\. Delay sowing or top-dressing, and open field drains before the next spell\.$/, '— వారంలో $1 mm. విత్తడం లేదా పైన ఎరువు వేయడం వాయిదా వేయండి; తదుపరి వర్షానికి ముందు కాలువలు తెరవండి.'],
    [/^this week \((\d+) mm forecast\)\. Time any fertiliser or spray application for a dry window\.$/, 'ఈ వారం ($1 mm సూచన). ఎరువు లేదా పిచికారీకి పొడి సమయం చూసుకోండి.'],
    [/^— under 5 mm forecast\. If the field is rain-fed, irrigation or moisture conservation will matter more than usual\.$/, '— 5 mm కంటే తక్కువ సూచన. పొలం వర్షాధారమైతే నీటిపారుదల లేదా తేమ నిల్వ ఎక్కువ ప్రాముఖ్యత పొందుతాయి.'],
    [/^Conditions look moderate — (\d+) mm forecast over the week\. Normal field operations should be fine\.$/, 'పరిస్థితులు మధ్యస్థంగా ఉన్నాయి — వారంలో $1 mm సూచన. సాధారణ పొల పనులు జరుగుతాయి.'],
    [/^Goodbye, (.+)$/, 'వీడ్కోలు, $1'],
    [/^Weather plan saved as a task for (.+)\.$/, 'వాతావరణ ప్రణాళిక $1 తేదీకి పనిగా సేవ్ అయింది.'],
    [/^Wait (\d+)s$/, '$1సె వేచి ఉండండి'],
    [/^(\d+) villages, by typing or voice$/, '$1 గ్రామాలు, టైప్ లేదా వాయిస్‌తో'],
    [/^(\d+(?:\.\d+)?) acres · (.+) \((.+)\) · (.+) · (.+) soil\. Ranked for (.+)\.$/, function (m, a, s, w, wd, soil, goal) {
      return a + ' ఎకరాలు · ' + part(s) + ' (' + part(wd) + ') · ' + part(w) + ' · ' + part(soil) + ' నేల. ' + part(goal) + ' కోసం ర్యాంకింగ్.';
    }]
  ];

  function part(s) {
    return translate(s) || s;
  }

  var SKIP = 'script,style,noscript,code,pre,textarea,.te,.en,[data-i18n],[data-no-tr],svg';
  var ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
  var textOrig = new Map();
  var attrOrig = [];
  var observer = null;
  var busy = false;

  function norm(s) {
    return String(s || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function translate(s) {
    var key = norm(s);
    if (!key || /[\u0c00-\u0c7f]/.test(key)) return null;
    if (Object.prototype.hasOwnProperty.call(DICT, key)) return DICT[key];
    for (var i = 0; i < RULES.length; i++) {
      if (RULES[i][0].test(key)) return key.replace(RULES[i][0], RULES[i][1]);
    }
    // "Guntur · Coastal" and "· Guntur" style pieces.
    if (key.indexOf(' · ') > 0) {
      var parts = key.split(' · ');
      var out = parts.map(function (p) {
        return part(p);
      });
      var joined = out.join(' · ');
      if (joined !== key) return joined;
    }
    if (/^· /.test(key)) {
      var inner = key.slice(2);
      var t2 = part(inner);
      if (t2 !== inner) return '· ' + t2;
    }
    return null;
  }

  function skipped(node) {
    var el = node.nodeType === 3 ? node.parentElement : node;
    if (!el || !el.closest) return true;
    return !!el.closest(SKIP);
  }

  function doText(node) {
    if (!node || node.nodeType !== 3 || textOrig.has(node) || skipped(node)) return;
    var raw = node.nodeValue;
    var te = translate(raw);
    if (!te) return;
    var m = raw.match(/^(\s*)[\s\S]*?(\s*)$/);
    textOrig.set(node, raw);
    node.nodeValue = (m[1] || '') + te + (m[2] || '');
  }

  function doAttrs(el) {
    if (!el || el.nodeType !== 1 || skipped(el)) return;
    ATTRS.forEach(function (a) {
      var v = el.getAttribute(a);
      if (!v) return;
      var te = translate(v);
      if (!te) return;
      var already = attrOrig.some(function (x) {
        return x.el === el && x.attr === a;
      });
      if (already) return;
      attrOrig.push({ el: el, attr: a, orig: v });
      el.setAttribute(a, te);
    });
  }

  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) {
      doText(root);
      return;
    }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) {
      if (skipped(root)) return;
      doAttrs(root);
    }
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, null);
    var n;
    while ((n = walker.nextNode())) {
      if (n.nodeType === 3) doText(n);
      else doAttrs(n);
    }
  }

  function applyAll() {
    if (busy) return;
    busy = true;
    try {
      walk(document.body);
    } finally {
      busy = false;
    }
    if (!observer) startObserver();
  }

  function revertAll() {
    if (busy) return;
    busy = true;
    try {
      textOrig.forEach(function (orig, node) {
        try {
          node.nodeValue = orig;
        } catch (_) {}
      });
      textOrig.clear();
      attrOrig.forEach(function (x) {
        try {
          x.el.setAttribute(x.attr, x.orig);
        } catch (_) {}
      });
      attrOrig = [];
    } finally {
      busy = false;
    }
    stopObserver();
  }

  function isTe() {
    return document.body && document.body.classList.contains('lang-te');
  }

  function sync() {
    if (isTe()) applyAll();
    else revertAll();
  }

  var pending = null;
  function scheduleSync() {
    if (pending) return;
    pending = setTimeout(function () {
      pending = null;
      sync();
    }, 0);
  }

  function startObserver() {
    if (observer || !window.MutationObserver || !document.body) return;
    observer = new MutationObserver(function (muts) {
      if (busy || !isTe()) return;
      busy = true;
      try {
        muts.forEach(function (m) {
          if (m.type === 'childList') {
            Array.prototype.forEach.call(m.addedNodes, function (n) {
              walk(n);
            });
          } else if (m.type === 'characterData') {
            doText(m.target);
          } else if (m.type === 'attributes' && m.attributeName === 'placeholder') {
            doAttrs(m.target);
          }
        });
      } finally {
        busy = false;
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['placeholder', 'title', 'aria-label']
    });
  }

  function stopObserver() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  function setLang(code) {
    code = code === 'te' ? 'te' : 'en';
    var b = document.body;
    if (!b) return;
    b.classList.remove('lang-en', 'lang-te');
    b.classList.add('lang-' + code);
    document.documentElement.setAttribute('lang', code);
    try {
      localStorage.setItem('bh_lang', code);
    } catch (_) {}
    document.querySelectorAll('#bhLangPill button, .np-lang button, .kp-lang button').forEach(function (btn) {
      btn.classList.toggle('on', btn.getAttribute('data-lang') === code);
    });
    sync();
  }

  function bind() {
    document.querySelectorAll('#bhLangPill button, .np-lang button, .kp-lang button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setLang(btn.getAttribute('data-lang'));
      });
    });
  }

  function init() {
    if (!document.body) return;
    var b = document.body;
    if (!b.classList.contains('lang-en') && !b.classList.contains('lang-te')) {
      var stored = 'en';
      try {
        stored = localStorage.getItem('bh_lang') || 'en';
      } catch (_) {}
      b.classList.add('lang-' + (stored === 'te' ? 'te' : 'en'));
      document.documentElement.setAttribute('lang', stored === 'te' ? 'te' : 'en');
      document.querySelectorAll('#bhLangPill button').forEach(function (btn) {
        btn.classList.toggle('on', btn.getAttribute('data-lang') === stored);
      });
    }
    // React when any page script switches the body class.
    if (window.MutationObserver) {
      new MutationObserver(function () {
        scheduleSync();
      }).observe(b, { attributes: true, attributeFilter: ['class'] });
    }
    bind();
    sync();
  }

  window.BHTelugu = { translate: translate, setLang: setLang, sync: sync };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
