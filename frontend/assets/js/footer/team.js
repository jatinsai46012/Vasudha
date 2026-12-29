// Footer: emblem + credits
(function () {
  var body = document.body;
  function reduced() {
    return (
      body.classList.contains('rm') ||
      (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    );
  }
  var c = document.getElementById('crew');
  if (c) {
    var emb = c.querySelector('.emb'),
      lock = c.querySelector('.cr-lock'),
      crew = c.querySelector('.cr-crew');
    var lockAt = -1;
    function fireLock() {
      if (lockAt >= 0) return;
      lockAt = performance.now();
      lock.classList.add('on');
      emb.classList.add('play');
    }
    function fireCrew() {
      if (crew.classList.contains('on')) return;
      /* the credits follow the emblem: wait out whatever is left of its 2.6 s build */
      var since = lockAt < 0 ? 0 : (performance.now() - lockAt) / 1000;
      fireLock();
      crew.style.setProperty('--tb', Math.max(0.15, 2.6 - since).toFixed(2));
      crew.classList.add('on');
    }
    if (!reduced() && 'IntersectionObserver' in window) {
      c.classList.add('arm');
      new IntersectionObserver(
        function (es) {
          es.forEach(function (e) {
            if (e.isIntersecting) fireLock();
          });
        },
        { threshold: 0.3, rootMargin: '0px 0px -10% 0px' }
      ).observe(lock);
      new IntersectionObserver(
        function (es) {
          es.forEach(function (e) {
            if (e.isIntersecting) fireCrew();
          });
        },
        { threshold: 0.25, rootMargin: '0px 0px -6% 0px' }
      ).observe(crew);
    }
    new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        c.classList.toggle('live', e.isIntersecting);
      });
    }).observe(c);

    /* the emblem replays the whole sequence */
    var mark = document.getElementById('crewMark');
    if (mark)
      mark.addEventListener('click', function () {
        if (reduced()) return;
        c.classList.add('arm');
        lock.classList.remove('on');
        crew.classList.remove('on');
        emb.classList.remove('play');
        void c.offsetWidth;
        lockAt = -1;
        fireLock();
        fireCrew();
      });

    /* tap a name on touch screens: same response as hover */
    Array.prototype.forEach.call(c.querySelectorAll('.cr-team li'), function (li) {
      var t = 0;
      li.addEventListener('click', function () {
        li.classList.add('tap');
        clearTimeout(t);
        t = setTimeout(function () {
          li.classList.remove('tap');
        }, 1600);
      });
    });

    /* if the person switches Motion off, show the finished picture immediately */
    new MutationObserver(function () {
      if (reduced()) c.classList.remove('arm');
    }).observe(body, { attributes: true, attributeFilter: ['class'] });
  }

  /* the page scrolls through a custom scroller, so the skip link scrolls explicitly instead of relying on a bare #hash */
  var skip = document.querySelector('a.skip');
  if (skip)
    skip.addEventListener('click', function (e) {
      var w = document.getElementById('work');
      if (!w) return;
      e.preventDefault();
      window.scrollTo({
        top: w.getBoundingClientRect().top + window.pageYOffset - 6,
        behavior: reduced() ? 'auto' : 'smooth'
      });
      var q = document.getElementById('q');
      if (q)
        setTimeout(function () {
          q.focus({ preventScroll: true });
        }, 400);
    });
})();
