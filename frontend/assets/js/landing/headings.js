// Draws the logo and cuts the headings into words and letters.

'use strict';

// Logo mark in every slot
var LOGO =
  '<svg class="lg" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#080d20"/><circle class="rg" cx="32" cy="32" r="24" fill="none" stroke="#ffc46b" stroke-width="2.4"/><path class="st" d="M32 47V29" stroke="#e8c46a" stroke-width="2.6" stroke-linecap="round"/><path class="lf" d="M32 39c-5-1-8-5-8-11 5 0 8 4 8 11Z" fill="#5f9b43"/><path class="lf" d="M32 39c5-1 8-5 8-11-5 0-8 4-8 11Z" fill="#8fb056"/><circle class="sn" cx="32" cy="22.5" r="3.4" fill="#ff9d5c"/></svg>';
$$('.logo-slot').forEach(function (s) {
  s.innerHTML = LOGO;
});

// Split headings into animated words
function splitWords(el) {
  var i = 0,
    ci = 0;
  (function walk(node) {
    Array.prototype.slice.call(node.childNodes).forEach(function (k) {
      if (k.nodeType === 3) {
        var frag = document.createDocumentFragment();
        k.textContent.split(/(\s+)/).forEach(function (w) {
          if (!w) return;
          if (!w.trim()) {
            frag.appendChild(document.createTextNode(w));
            return;
          }
          var s = document.createElement('span');
          s.className = 'sp';
          s.style.setProperty('--i', i++);
          for (var wi = 0; wi < w.length; wi++) {
            var c = document.createElement('span');
            c.className = 'ch';
            c.textContent = w.charAt(wi);
            c.style.setProperty('--ci', ci++);
            c.style.setProperty(
              '--r',
              ((wi % 2 ? 1 : -1) * (1.5 + ((ci * 37) % 5) * 0.6)).toFixed(1) + 'deg'
            );
            s.appendChild(c);
          }
          frag.appendChild(s);
        });
        node.replaceChild(frag, k);
      } else if (k.nodeType === 1 && k.tagName !== 'BR' && !k.classList.contains('sp')) {
        walk(k);
      }
    });
  })(el);
}
$$('.hd').forEach(splitWords);
