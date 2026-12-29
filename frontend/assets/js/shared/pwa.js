// Registers the service worker so the app can open again without a network.

'use strict';

(function () {
  window.bhClearOffline = function () {
    try {
      if (window.caches && caches.keys) {
        caches
          .keys()
          .then(function (keys) {
            keys.forEach(function (key) {
              caches.delete(key);
            });
          })
          .catch(function () {});
      }
    } catch (e) {}
  };
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/sw.js').catch(function () {});
  });
})();
