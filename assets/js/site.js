(function () {
  var d = document.documentElement;
  function set(attr, key, val) { d.setAttribute(attr, val); try { localStorage.setItem(key, val); } catch (e) {} }
  var lb = document.getElementById('lang-toggle');
  var tb = document.getElementById('theme-toggle');
  function label() {
    if (lb) lb.textContent = d.getAttribute('data-lang') === 'zh' ? 'EN' : '中';
    if (tb) tb.textContent = d.getAttribute('data-theme') === 'dark' ? '☀' : '☾';
  }
  label();
  lb && lb.addEventListener('click', function () { set('data-lang', 'lang', d.getAttribute('data-lang') === 'zh' ? 'en' : 'zh'); label(); });
  tb && tb.addEventListener('click', function () { set('data-theme', 'theme', d.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); label(); });
  var nt = document.querySelector('.nav-toggle'), nav = document.querySelector('.site-nav');
  nt && nt.addEventListener('click', function () {
    var open = nav.classList.toggle('open'); nt.setAttribute('aria-expanded', open);
  });

  // Spam protection: the email is written as "name [at] domain" in the HTML and turned
  // into a real mailto: link here, so simple address-harvesting bots don't see it.
  Array.prototype.forEach.call(document.querySelectorAll('.js-email'), function (a) {
    var addr = a.getAttribute('data-u') + '@' + a.getAttribute('data-d');
    a.href = 'mailto:' + addr; a.textContent = addr;
  });
})();

// ───────── Motion effects ─────────
// Lightweight, dependency-free take on the "Massively"-style site: photo banners with slow
// parallax and a fading title, a header that turns solid after the banner, content that
// fades up as it scrolls into view, a reading-progress bar and a back-to-top button.
// Everything is skipped for visitors who ask their system for reduced motion.
(function () {
  var d = document.documentElement;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('IntersectionObserver' in window)) { d.classList.remove('js'); return; }
  d.classList.add('fx');
  var header = document.querySelector('.site-header');

  // 1. Scroll reveal. Elements that enter the viewport together are staggered slightly.
  var items = document.querySelectorAll([
    'main .card', 'main .post-card', 'main .post-row', 'main .section-head', 'main .hero', 'main .life > p',
    '.page > :not(.en):not(.zh)', '.page > div > *', '.post-body > *', '.post-header', '.back',
    'main > .muted', '.pubs > li', '.contact-list > li'
  ].join(','));
  var io = new IntersectionObserver(function (entries) {
    var n = 0;
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      var el = e.target;
      el.style.transitionDelay = Math.min(n++, 6) * 70 + 'ms';
      el.classList.add('in');
      io.unobserve(el);
      // Once revealed, drop the delay so hover effects respond immediately.
      setTimeout(function () { el.style.transitionDelay = ''; el.classList.add('done'); }, 1400);
    });
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });
  Array.prototype.forEach.call(items, function (el) {
    if (el.classList.contains('reveal') || el.closest('.intro') || el.tagName === 'SCRIPT') return;
    el.classList.add('reveal');
    io.observe(el);
  });

  // 2. Travel map list: number entries so CSS can slide them in one after another.
  var list = document.getElementById('place-list');
  if (list) {
    var number = function () { Array.prototype.forEach.call(list.children, function (li, i) { li.style.setProperty('--i', Math.min(i, 40)); }); };
    number(); new MutationObserver(number).observe(list, { childList: true });
  }

  // 3. Scroll-driven bits: banner parallax, header state, reading progress, back-to-top.
  var intro = document.getElementById('intro');
  var bg = intro && intro.querySelector('.intro-bg'), inner = intro && intro.querySelector('.intro-inner');
  var down = intro && intro.querySelector('.intro-down');
  var post = document.querySelector('.post-body');
  var bar = null, top = null;
  if (post) { bar = document.createElement('div'); bar.className = 'progress'; bar.setAttribute('aria-hidden', 'true'); document.body.appendChild(bar); }
  if (!document.querySelector('.map-shell')) {
    top = document.createElement('button');
    top.className = 'to-top'; top.type = 'button'; top.setAttribute('aria-label', 'Back to top / 回到顶部'); top.textContent = '↑';
    top.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
    document.body.appendChild(top);
  }
  if (intro) {
    d.classList.add('has-intro');
    if (bg) { if (bg.complete && bg.naturalWidth) intro.classList.add('loaded'); else { bg.addEventListener('load', function () { intro.classList.add('loaded'); }); bg.addEventListener('error', function () { intro.classList.add('loaded'); }); } }
  }
  var ticking = false;
  function update() {
    ticking = false;
    var y = window.pageYOffset, vh = window.innerHeight;
    if (intro) {
      var h = intro.offsetHeight;
      if (header) header.classList.toggle('solid', y > h - 70);
      if (y <= h) {
        if (bg) bg.style.transform = 'translate3d(0,' + (y * 0.45).toFixed(1) + 'px,0)';
        if (inner) {
          inner.style.opacity = Math.max(0, 1 - y / (h * 0.55)).toFixed(3);
          inner.style.transform = 'translate3d(0,' + (y * 0.22).toFixed(1) + 'px,0)';
        }
        if (down) down.style.opacity = Math.max(0, 1 - y / (h * 0.25)).toFixed(3);
      }
    }
    if (bar) {
      var r = post.getBoundingClientRect(), total = r.height - vh * 0.6;
      bar.style.transform = 'scaleX(' + Math.min(1, Math.max(0, (-r.top + vh * 0.2) / Math.max(total, 1))).toFixed(4) + ')';
    }
    if (top) top.classList.toggle('show', y > vh * 1.2);
  }
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  window.addEventListener('resize', update);
  update();

  // Smooth scroll for the home "continue" arrow.
  var target = document.getElementById('about');
  down && target && down.addEventListener('click', function (e) {
    e.preventDefault();
    var t = target.getBoundingClientRect().top + window.pageYOffset - (header ? header.offsetHeight : 0) + 1;
    window.scrollTo({ top: t, behavior: 'smooth' });
  });
})();
