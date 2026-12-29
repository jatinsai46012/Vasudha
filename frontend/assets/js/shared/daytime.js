// What to say at this hour, by the clock of the visitor's own computer or phone.
(function () {
  'use strict';

  var PARTS = {
    morning: {
      hello: 'Good morning',
      helloTe: 'శుభోదయం',
      line: 'The fields are waking up.',
      lineTe: 'పొలాలు మేల్కొంటున్నాయి.',
      bye: 'Have a good day',
      byeTe: 'మీ రోజు శుభంగా సాగాలి'
    },
    afternoon: {
      hello: 'Good afternoon',
      helloTe: 'శుభ మధ్యాహ్నం',
      line: 'The sun is high. A good hour to plan.',
      lineTe: 'ప్రణాళిక వేసుకోవడానికి మంచి సమయం.',
      bye: 'Enjoy your afternoon',
      byeTe: 'శుభ మధ్యాహ్నం'
    },
    evening: {
      hello: 'Good evening',
      helloTe: 'శుభ సాయంత్రం',
      line: 'The day is cooling over your fields.',
      lineTe: 'మీ పొలాలపై సాయంత్రం దిగుతోంది.',
      bye: 'Enjoy your evening',
      byeTe: 'శుభ సాయంత్రం'
    },
    night: {
      hello: 'Good evening',
      helloTe: 'శుభ సాయంత్రం',
      line: 'The stars are out over your fields.',
      lineTe: 'మీ పొలాలపై నక్షత్రాలు మెరుస్తున్నాయి.',
      bye: 'Good night',
      byeTe: 'శుభ రాత్రి'
    }
  };

  function key(date) {
    var hour = date.getHours();
    if (hour >= 4 && hour < 12) return 'morning';
    if (hour >= 12 && hour < 16) return 'afternoon';
    if (hour >= 16 && hour < 20) return 'evening';
    return 'night';
  }

  function read(name, maxAge) {
    try {
      var note = JSON.parse(sessionStorage.getItem(name) || 'null');
      sessionStorage.removeItem(name);
      return note && Date.now() - note.at < maxAge ? note : null;
    } catch (e) {
      return null;
    }
  }

  window.Daytime = {
    now: function (date) {
      var part = key(date || new Date());
      return Object.assign({ key: part }, PARTS[part]);
    },
    // "Sravan Annapareddy" -> "Sravan"; initials such as "K. Rao" stay whole
    firstName: function (name) {
      var full = String(name || '').trim(),
        first = full.split(/\s+/)[0];
      return first.replace('.', '').length > 2 ? first : full;
    },
    // a short note from one page to the next
    leave: function (name, text) {
      try {
        sessionStorage.setItem(name, JSON.stringify({ name: text, at: Date.now() }));
      } catch (e) {
        /* storage can be blocked */
      }
    },
    take: read,
    telugu: function () {
      try {
        return localStorage.getItem('bh_lang') === 'te';
      } catch (e) {
        return false;
      }
    }
  };
})();
