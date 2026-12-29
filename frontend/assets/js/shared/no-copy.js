// Page text cannot be selected, copied or dragged out. Typing, pasting and copying
// inside the boxes people fill in work as usual.
(function () {
  'use strict';

  function inBox(node) {
    var el = node && node.nodeType === 3 ? node.parentElement : node;
    return !!(el && el.closest && el.closest('input, textarea, select, [contenteditable="true"]'));
  }

  function block(names, allowed) {
    names.forEach(function (name) {
      document.addEventListener(name, function (event) {
        if (!allowed(event)) event.preventDefault();
      });
    });
  }
  block(['selectstart', 'dragstart'], function (event) {
    return inBox(event.target);
  });
  block(['copy', 'cut'], function (event) {
    return inBox(event.target) || inBox(document.activeElement);
  });

  document.addEventListener('keydown', function (event) {
    var all = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a';
    if (all && !inBox(event.target)) event.preventDefault();
  });
})();
