// In the app: the bell leaves the menu, grows, rings the whole screen gold and
// opens the notifications in a tab of their own.
(function () {
  'use strict';

  var busy = false;
  var curtain = document.createElement('div');
  curtain.className = 'nx';
  curtain.setAttribute('aria-hidden', 'true');
  curtain.innerHTML =
    '<div class="nx-dark"></div><i class="nx-ring"></i><i class="nx-ring"></i><i class="nx-ring"></i><i class="nx-ring"></i>' +
    '<div class="nx-bell"><svg viewBox="0 0 24 24"><path d="M12 2.2a1.6 1.6 0 0 1 1.6 1.6v.5a6.2 6.2 0 0 1 4.6 6V15l1.9 2.6H3.9L5.8 15v-4.7a6.2 6.2 0 0 1 4.6-6v-.5A1.6 1.6 0 0 1 12 2.2Z"/><circle class="nx-tongue" cx="12" cy="19.6" r="2.1"/></svg></div>' +
    '<div class="nx-word"></div><div class="nx-flash"></div>';
  document.body.appendChild(curtain);

  function still() {
    return (
      document.body.classList.contains('rm') || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  window.BHOpenNotices = function (x, y) {
    if (busy) return;
    busy = true;
    var url = 'notifications.html',
      telugu = document.body.classList.contains('lang-te'),
      label = telugu ? 'సూచనలు' : 'Notifications';
    try {
      localStorage.setItem('bh_motion', still() ? 'off' : 'on');
    } catch (e) {
      /* storage can be blocked */
    }
    // renew the sign-in quietly, so the new tab never lands on the login page
    if (window.bhFetch) window.bhFetch('/api/auth/me').catch(function () {});
    function tab() {
      window.BHOpenTab(url, 'Open notifications');
    }
    if (still()) {
      tab();
      setTimeout(function () {
        busy = false;
      }, 400);
      return;
    }
    curtain.querySelector('.nx-word').textContent = label;
    curtain.style.setProperty('--bx', x + 'px');
    curtain.style.setProperty('--by', y + 'px');
    curtain.style.setProperty('--dx', window.innerWidth / 2 - x + 'px');
    curtain.style.setProperty('--dy', window.innerHeight * 0.42 - y + 'px');
    curtain.className = 'nx on';
    if (window.AppBot && !window.AppBot.busy()) window.AppBot.emo('wow');
    // the tab opens inside the click's time window, behind the flash
    setTimeout(function () {
      tab();
      setTimeout(function () {
        curtain.classList.add('off');
        setTimeout(function () {
          curtain.className = 'nx';
          busy = false;
          if (window.AppBot) window.AppBot.emo('idle');
        }, 480);
      }, 280);
    }, 1080);
  };
  window.addEventListener('bh:open-notifications', function () {
    window.BHOpenNotices(window.innerWidth / 2, 60);
  });
})();
