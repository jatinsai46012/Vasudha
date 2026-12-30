// Reads weather alerts aloud in Telugu or English.

'use strict';

// Telugu / English voice alerts
var voiceState = { active: false, btn: null };
function speakAlerts(lang, btn) {
  if (!window.speechSynthesis) {
    alert('Voice is not supported in this browser');
    return;
  }
  window.speechSynthesis.cancel();
  var banner = document.querySelector("[data-testid='climate-alert-banner']");
  if (!banner) return;
  var raw = banner.getAttribute('data-alert-payload');
  if (!raw) {
    return;
  }
  var data;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    return;
  }
  var texts;
  if (lang === 'te') {
    texts = ['వసుధ హెచ్చరిక. ' + (data.village || 'మీ ఊరు') + ' లో వాతావరణ మార్పు సూచనలు.'];
    data.risks.forEach(function (r) {
      var tt = (I18N['risk.title.' + r.k] && I18N['risk.title.' + r.k].te) || r.title;
      var tx = (I18N['risk.text.' + r.k] && I18N['risk.text.' + r.k].te) || r.text;
      texts.push(tt + '. ' + tx);
    });
  } else {
    texts = ['VASUDHA climate alert for ' + (data.village || 'your village') + '.'];
    data.risks.forEach(function (r) {
      texts.push(r.title + '. ' + r.text);
    });
  }
  voiceState.active = true;
  voiceState.btn = btn;
  if (btn) btn.classList.add('on');
  var i = 0;
  function next() {
    if (!voiceState.active || i >= texts.length) {
      voiceState.active = false;
      if (btn) btn.classList.remove('on');
      return;
    }
    var u = new SpeechSynthesisUtterance(texts[i++]);
    u.lang = lang === 'te' ? 'te-IN' : 'en-IN';
    u.rate = 0.95;
    u.pitch = 1;
    u.onend = next;
    u.onerror = next;
    window.speechSynthesis.speak(u);
  }
  next();
}
window.__speakAlertsAuto = function (lang) {
  speakAlerts(lang, null);
};
function stopVoice() {
  voiceState.active = false;
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  document.querySelectorAll('.wx-icon-btn.on').forEach(function (b) {
    b.classList.remove('on');
  });
}

document.addEventListener('click', function (e) {
  var t = e.target.closest("[data-testid='voice-alerts-btn'],[data-testid='voice-alerts-btn-en']");
  if (t) {
    e.preventDefault();
    stopVoice();
    var lang = t.getAttribute('data-lang') || 'te';
    speakAlerts(lang, t);
    return;
  }
  if (e.target.closest("[data-testid='voice-stop-btn']")) {
    e.preventDefault();
    stopVoice();
    return;
  }
});
