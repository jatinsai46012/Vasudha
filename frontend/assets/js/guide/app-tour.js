// The tour inside the app. Kisan Bot offers it on the first visit; the "?" in the menu starts it again.
(function () {
  'use strict';

  var KEY = 'bh_app_guide';
  var STEPS = [
    {
      target: '#bhTabs',
      title: 'Your pages',
      text: 'Home, Story, Field, Results, Planner and me. The bar steps aside while you read and comes back when you scroll up.',
      mood: 'wel',
      act: 'wave'
    },
    {
      target: '#hero .panel',
      title: 'Start with your village',
      text: 'Type its name, or tap the microphone and say it in Telugu or English.',
      mood: 'curious',
      act: 'scan'
    },
    {
      target: '.map-stage .mapbox',
      title: 'Find it on the map',
      text: 'All 28 districts are here. Tap one to fly in, then search the villages inside it.',
      mood: 'wow',
      act: 'scan'
    },
    {
      target: '#fForm',
      title: 'Describe the field',
      text: 'Plot size, season, water and soil. Press "Read the ground and the sky" and I rank the crops for you.',
      mood: 'watch'
    },
    {
      target: '#kisan .kl',
      title: 'Ask me anything',
      text: 'Chat about soil, crops and fertiliser, or show me a photo of your soil report. I open in a new tab.',
      mood: 'love',
      act: 'dance'
    },
    {
      target: '.bh-tools',
      title: 'Alerts and language',
      text: 'Your notifications in their own tab, storm alerts by email, Telugu or English, and sign out.',
      mood: 'happy',
      next: 'Start with my village'
    }
  ];

  function remember() {
    try {
      localStorage.setItem(KEY, '1');
    } catch (e) {
      /* storage can be blocked */
    }
  }
  function seen() {
    try {
      return localStorage.getItem(KEY) === '1';
    } catch (e) {
      return true;
    }
  }

  function start() {
    if (!window.Guide || window.Guide.running()) return;
    remember();
    window.Guide.start(STEPS, {
      bot: window.AppBot,
      onEnd: function (done) {
        if (!done) return;
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setTimeout(function () {
          document.getElementById('q').focus({ preventScroll: true });
        }, 900);
      }
    });
  }

  function offer() {
    if (seen() || document.querySelector('.guide-ask, .bh-modal.on') || window.Guide.running()) return;
    var box = document.createElement('div');
    box.className = 'guide-ask';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Tour offer');
    box.innerHTML =
      '<h2>First time here?</h2><p>I can show you the app in under a minute.</p><div><button type="button" class="guide-next">Show me</button><button type="button" class="guide-end">Not now</button></div>';
    document.body.appendChild(box);
    requestAnimationFrame(function () {
      box.classList.add('on');
    });
    function close(go) {
      remember();
      box.classList.remove('on');
      setTimeout(function () {
        box.remove();
      }, 500);
      if (go) start();
    }
    box.querySelector('.guide-next').addEventListener('click', function () {
      close(true);
    });
    box.querySelector('.guide-end').addEventListener('click', function () {
      close(false);
    });
    if (window.AppBot && window.innerWidth >= 760) {
      var bot = window.AppBot,
        r = box.getBoundingClientRect();
      bot.emo('wel');
      bot.flyTo(
        Math.max(bot.state.w * 0.6, r.left - bot.state.w * 0.6),
        r.top + r.height * 0.3,
        { arc: 0.4, force: true },
        function () {
          bot.quick('wave', 2000);
        }
      );
    }
  }

  var help = document.getElementById('bhHelp');
  if (help) help.addEventListener('click', start);
  function offerAfter(ms) {
    /* the greeting comes first */
    if (window.BHGreeting && window.BHGreeting.pending)
      window.addEventListener(
        'bh:greeted',
        function () {
          setTimeout(offer, 1500);
        },
        { once: true }
      );
    else setTimeout(offer, ms);
  }
  if (window.Voyage && window.Voyage.arriving)
    window.addEventListener('bh:arrived', function () {
      offerAfter(1600);
    });
  else
    window.addEventListener('load', function () {
      offerAfter(5200);
    });
})();
