// Shows and clears the weather kept on this device.

'use strict';

// Offline cache control
function refreshCacheInfo() {
  var info = document.getElementById('bhCacheInfo');
  if (!info) return;
  var n = 0;
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf('bh_arch25:') === 0) n++;
    }
  } catch (_) {}
  var l = document.body.classList.contains('lang-te') ? 'te' : 'en';
  var label = l === 'te' ? 'కాష్ ఆర్కైవ్' : 'Cached archive';
  var vwd = l === 'te' ? ' గ్రామాలు' : n === 1 ? ' village' : ' villages';
  info.textContent = label + ' · ' + n + vwd;
}
var clearBtn = document.getElementById('bhCacheClear');
if (clearBtn)
  clearBtn.addEventListener('click', function () {
    try {
      var keys = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf('bh_arch25:') === 0) keys.push(k);
      }
      keys.forEach(function (k) {
        localStorage.removeItem(k);
      });
    } catch (_) {}
    refreshCacheInfo();
    var pill = document.querySelector("[data-testid='cache-pill']");
    if (pill) {
      pill.style.transition = 'background .3s';
      pill.style.background = 'rgba(140,180,90,.2)';
      setTimeout(function () {
        pill.style.background = '';
      }, 900);
    }
  });
refreshCacheInfo();
// Refresh cache count after each place pick (archive lands in background)
window.addEventListener('bh:alerts-rendered', function () {
  setTimeout(refreshCacheInfo, 3500);
});
