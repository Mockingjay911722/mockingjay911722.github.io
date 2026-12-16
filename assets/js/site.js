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
// Lightweight, dependency-free take on the "Massively"-style intro: a full-screen photo
// with slow parallax, a fading title, a header that turns solid after the intro, and
// content that fades up as it scrolls into view. Everything is skipped for visitors who
// ask their system for reduced motion.
(function () {
  var d = document.documentElement;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !('IntersectionObserver' in window)) { d.classList.remove('js'); return; }
  d.classList.add('fx');

  // 1. Scroll reveal, with a small stagger for items that share a parent (cards in a grid).
  var items = document.querySelectorAll('main .card, main .post-card, main .post-row, main .cv-item, main .section-head, main .hero, main .life > p, .page > h2, .page > p, .page > ul, .page > ol, .page > .cv-download, .post-body > *');
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      var el = e.target;
      el.classList.add('in');
      io.unobserve(el);
      // Once revealed, drop the stagger delay so hover effects respond immediately.
      setTimeout(function () { el.style.transitionDelay = ''; el.classList.add('done'); }, 1300);
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
  Array.prototype.forEach.call(items, function (el) {
    var i = Array.prototype.indexOf.call(el.parentNode.children, el);
    if (el.parentNode.classList.contains('grid')) el.style.transitionDelay = Math.min(i, 5) * 80 + 'ms';
    el.classList.add('reveal');
    io.observe(el);
  });

  // 2. Home intro: parallax photo, fading title, transparent header until the intro is passed.
  var intro = document.getElementById('intro');
  var header = document.querySelector('.site-header');
  if (!intro) return;
  var bg = intro.querySelector('.intro-bg'), inner = intro.querySelector('.intro-inner');
  d.classList.add('has-intro');
  var ticking = false;
  function update() {
    ticking = false;
    var y = window.scrollY || window.pageYOffset, h = intro.offsetHeight;
    if (header) header.classList.toggle('solid', y > h - 70);
    if (y > h) return;
    if (bg) bg.style.transform = 'translate3d(0,' + (y * 0.45).toFixed(1) + 'px,0) scale(1.05)';
    if (inner) {
      inner.style.opacity = Math.max(0, 1 - y / (h * 0.55)).toFixed(3);
      inner.style.transform = 'translate3d(0,' + (y * 0.2).toFixed(1) + 'px,0)';
    }
  }
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  window.addEventListener('resize', update);
  update();
  if (bg) { if (bg.complete) intro.classList.add('loaded'); else bg.addEventListener('load', function () { intro.classList.add('loaded'); }); }

  // Smooth scroll for the "continue" arrow.
  var down = intro.querySelector('.intro-down'), target = document.getElementById('about');
  down && target && down.addEventListener('click', function (e) {
    e.preventDefault();
    var top = target.getBoundingClientRect().top + window.pageYOffset - (header ? header.offsetHeight : 0) + 1;
    window.scrollTo({ top: top, behavior: 'smooth' });
  });
})();
