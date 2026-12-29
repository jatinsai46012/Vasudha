// The sign-in page straight after signing out: the dark of the goodbye scene lifts,
// and Kisan Bot confirms that the visitor is signed out.
(function () {
  'use strict';

  var note = window.Daytime.take('bh_bye', 20000);
  if (!note) return;
  document.documentElement.classList.add('from-bye');
  window.addEventListener('load', function () {
    setTimeout(function () {
      var name = window.Daytime.firstName(note.name);
      if (typeof setMsg === 'function') setMsg('You are signed out.', 'ok');
      if (typeof setEmo === 'function')
        setEmo(
          'wel',
          'You are signed out' + (name ? ', <b>' + esc(name) + '</b>' : '') + '. Come back soon!',
          ''
        );
      document.documentElement.classList.remove('from-bye');
    }, 1500);
  });
})();
