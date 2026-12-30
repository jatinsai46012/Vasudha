// Village search by voice.

'use strict';

(function () {
  // Village voice search (en + te)
  var mic = document.getElementById('qMic');
  var qInput = document.getElementById('q');
  var qHint = document.getElementById('qHint');
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!mic || !qInput) return; // safety
  if (!SR) {
    mic.disabled = true;
    mic.title = 'Voice search not supported';
    return;
  }

  var toast = document.createElement('div');
  toast.className = 'q-toast';
  toast.setAttribute('data-testid', 'voice-toast');
  qInput.parentNode.appendChild(toast);
  function showToast(msg, isErr) {
    toast.textContent = msg;
    toast.classList.toggle('err', !!isErr);
    toast.classList.add('on');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () {
      toast.classList.remove('on');
    }, 3400);
  }

  var teMap = {};
  // Build Telugu → English hints from any element with .te sibling that maps directly.
  // Also common variant mapping (Telugu spelled English)
  var COMMON_MAP = {
    vishakapatnam: 'visakhapatnam',
    vizag: 'visakhapatnam',
    hyderabad: 'hyderabad',
    puttaparthi: 'puttaparthi',
    tirupathi: 'tirupati',
    tirupati: 'tirupati',
    vijayawada: 'vijayawada',
    guntur: 'guntur',
    nellore: 'nellore',
    kadapa: 'kadapa',
    kurnool: 'kurnool',
    anantapur: 'ananthapuramu',
    ananthapur: 'ananthapuramu',
    rajahmundry: 'rajahmundry',
    rajamahendravaram: 'rajahmundry',
    kakinada: 'kakinada',
    eluru: 'eluru',
    ongole: 'ongole',
    chittoor: 'chittoor',
    srikakulam: 'srikakulam',
    vizianagaram: 'vizianagaram',
    bhimavaram: 'bhimavaram',
    tadepalligudem: 'tadepalligudem',
    amaravati: 'amaravati',
    machilipatnam: 'machilipatnam',
    kuchipudi: 'kuchipudi',
    ponnur: 'ponnur',
    tadipatri: 'tadipatri',
    proddatur: 'proddatur'
  };

  // Common Telugu → English transliteration for known towns
  var TE_MAP = {
    విశాఖపట్నం: 'Visakhapatnam',
    విజయవాడ: 'Vijayawada',
    గుంటూరు: 'Guntur',
    తిరుపతి: 'Tirupati',
    నెల్లూరు: 'Nellore',
    కడప: 'Kadapa',
    కర్నూలు: 'Kurnool',
    అనంతపురం: 'Ananthapuramu',
    శ్రీకాకుళం: 'Srikakulam',
    విజయనగరం: 'Vizianagaram',
    కాకినాడ: 'Kakinada',
    రాజమండ్రి: 'Rajahmundry',
    ఏలూరు: 'Eluru',
    ఒంగోలు: 'Ongole',
    చిత్తూరు: 'Chittoor',
    మచిలీపట్నం: 'Machilipatnam',
    భీమవరం: 'Bhimavaram',
    పుత్తపర్తి: 'Puttaparthi',
    అమరావతి: 'Amaravati',
    వైజాగ్: 'Visakhapatnam'
  };

  function normalise(t) {
    if (!t) return '';
    t = t.trim().toLowerCase();
    // Strip trailing punctuation
    t = t.replace(/[.,!?;:'"]+$/, '');
    // Handle "in andhra pradesh" suffix
    t = t.replace(/\s+in\s+andhra\s+pradesh$/, '').replace(/\s+andhra\s+pradesh$/, '');
    // Map common variants
    if (COMMON_MAP[t]) return COMMON_MAP[t];
    return t;
  }

  function launchSearch(text) {
    // Try direct Telugu match first
    var teClean = text.trim();
    if (TE_MAP[teClean]) {
      text = TE_MAP[teClean];
    }
    // Also try partial Telugu — check each key
    else {
      var partial = Object.keys(TE_MAP).find(function (k) {
        return teClean.indexOf(k) >= 0;
      });
      if (partial) text = TE_MAP[partial];
    }
    var q = normalise(text);
    if (!q) {
      showToast(I18N['voice.notfound'][curLang()], true);
      return;
    }
    qInput.value = q;
    qInput.focus();
    // Trigger the app's own input listener
    qInput.dispatchEvent(new Event('input', { bubbles: true }));
    // If the AC list has ≥1 result after debounce, click the top one
    setTimeout(function () {
      var top = document.querySelector("[data-testid='village-suggestions'] li");
      if (top) {
        top.click();
      } else {
        showToast(I18N['voice.notfound'][curLang()], true);
      }
    }, 380);
  }

  function curLang() {
    return document.body.classList.contains('lang-te') ? 'te' : 'en';
  }
  var recognising = false,
    recognition = null;

  function startVoice() {
    if (recognising) {
      try {
        recognition.stop();
      } catch (_) {}
      return;
    }
    try {
      recognition = new SR();
      recognition.lang = curLang() === 'te' ? 'te-IN' : 'en-IN';
      recognition.interimResults = false;
      recognition.maxAlternatives = 3;
      recognition.continuous = false;
    } catch (err) {
      showToast(I18N['voice.unsupported'][curLang()], true);
      return;
    }

    recognition.onstart = function () {
      recognising = true;
      mic.classList.add('listening');
      showToast(I18N['voice.listen'][curLang()]);
    };
    recognition.onerror = function (ev) {
      recognising = false;
      mic.classList.remove('listening');
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        showToast(I18N['voice.denied'][curLang()], true);
      } else if (ev.error === 'no-speech') {
        showToast(I18N['voice.notfound'][curLang()], true);
      } else {
        showToast('Voice error: ' + ev.error, true);
      }
    };
    recognition.onend = function () {
      recognising = false;
      mic.classList.remove('listening');
    };
    recognition.onresult = function (ev) {
      var res = ev.results[0];
      var alts = [];
      for (var i = 0; i < res.length; i++) alts.push(res[i].transcript);
      var picked = alts[0];
      showToast(I18N['voice.heard'][curLang()] + ' ' + picked);
      // Try each alternative until one matches
      var tried = 0;
      function tryNext() {
        if (tried >= alts.length) return;
        var q = normalise(alts[tried++]);
        qInput.value = q;
        qInput.dispatchEvent(new Event('input', { bubbles: true }));
        setTimeout(function () {
          var top = document.querySelector("[data-testid='village-suggestions'] li");
          if (top) {
            top.click();
          } else if (tried < alts.length) {
            tryNext();
          } else {
            launchSearch(picked);
          }
        }, 340);
      }
      tryNext();
    };
    try {
      recognition.start();
    } catch (err) {
      showToast(I18N['voice.unsupported'][curLang()], true);
    }
  }
  mic.addEventListener('click', function (e) {
    e.preventDefault();
    startVoice();
  });
})();
