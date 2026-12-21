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
  var headerEl = document.querySelector('.site-header');
  function closeNav() {
    if (!nav || !nav.classList.contains('open')) return;
    nav.classList.remove('open');
    nt && nt.setAttribute('aria-expanded', 'false');
  }
  nt && nt.addEventListener('click', function () {
    var open = nav.classList.toggle('open');
    nt.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', function (e) {
    if (nav && nav.classList.contains('open') && headerEl && !headerEl.contains(e.target)) closeNav();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeNav();
  });

  // Spam protection: the email is written as "name [at] domain" in the HTML and turned
  // into a real mailto: link here, so simple address-harvesting bots don't see it.
  Array.prototype.forEach.call(document.querySelectorAll('.js-email'), function (a) {
    var u = (a.getAttribute('data-u') || '').trim();
    var dom = (a.getAttribute('data-d') || '').trim();
    if (!u || !dom) return;
    var addr = u + '@' + dom;
    a.href = 'mailto:' + addr;
    a.textContent = addr;
  });
})();

// ───────── Motion effects ─────────
// Lightweight, dependency-free editorial motion: photo banners with gentle parallax,
// a header that turns solid after the banner, snappy scroll-reveal without stuck opacity,
// a reading-progress bar and a back-to-top button. Disabled under prefers-reduced-motion.
(function () {
  var d = document.documentElement;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) {
    Array.prototype.forEach.call(document.querySelectorAll('[data-ambient-video]'), function (v) {
      if (v.pause) v.pause();
      v.hidden = true;
    });
  }
  if (reduce || !('IntersectionObserver' in window)) { d.classList.remove('js'); return; }
  d.classList.add('fx');
  var header = document.querySelector('.site-header');

  // 1. Snappy scroll reveal: items already in the viewport show immediately so nothing feels stuck.
  var items = document.querySelectorAll([
    'main .card', 'main .atlas-banner', 'main .post-card', 'main .post-row',
    'main .section-head', 'main .hero', 'main .life > p',
    '.page > :not(.en):not(.zh)', '.page > div > *', '.post-body > :not(.en):not(.zh)', '.post-body > .en > *', '.post-body > .zh > *', '.post-header', '.back',
    'main > .muted', '.pubs > li', '.contact-list > li'
  ].join(','));

  var revealList = [];
  var io = new IntersectionObserver(function (entries) {
    var n = 0;
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      var el = e.target;
      el.style.transitionDelay = Math.min(n++, 3) * 50 + 'ms';
      el.classList.add('in');
      io.unobserve(el);
      setTimeout(function () { el.style.transitionDelay = ''; el.classList.add('done'); }, 750);
    });
  }, { rootMargin: '0px 0px 48px 0px', threshold: 0.01 });

  var vhInit = window.innerHeight || 800;
  Array.prototype.forEach.call(items, function (el) {
    if (el.classList.contains('reveal') || el.closest('.intro') || el.tagName === 'SCRIPT') return;
    var r = el.getBoundingClientRect();
    // Elements already visible (or hidden inside inactive language branch) skip opacity gating.
    if (r.width === 0 && r.height === 0) return;
    if (r.top < vhInit * 0.95) {
      el.classList.add('reveal', 'in', 'done');
      return;
    }
    el.classList.add('reveal');
    revealList.push(el);
    io.observe(el);
  });

  // Also ensure elements revealed when switching language become visible immediately.
  new MutationObserver(function () {
    var vh = window.innerHeight || 800;
    revealList.forEach(function (el) {
      if (el.classList.contains('in')) return;
      var r = el.getBoundingClientRect();
      if (r.height > 0 && r.top < vh * 1.02) {
        el.classList.add('in', 'done');
        io.unobserve(el);
      }
    });
  }).observe(d, { attributes: true, attributeFilter: ['data-lang'] });

  // 2. Scroll-driven bits: banner parallax, header state, reading progress, back-to-top.
  var intro = document.getElementById('intro');
  var bg = intro && intro.querySelector('.intro-bg'), inner = intro && intro.querySelector('.intro-inner');
  var down = intro && intro.querySelector('.intro-down');
  var post = document.querySelector('.post-body');
  var bar = null, topBtn = null;
  if (post) {
    bar = document.createElement('div');
    bar.className = 'progress';
    bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bar);
  }
  if (!document.querySelector('.map-shell')) {
    topBtn = document.createElement('button');
    topBtn.className = 'to-top';
    topBtn.type = 'button';
    topBtn.setAttribute('aria-label', 'Back to top / 回到顶部');
    topBtn.textContent = '↑';
    topBtn.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
    document.body.appendChild(topBtn);
  }
  if (intro) {
    d.classList.add('has-intro');
    if (bg) {
      if (bg.complete && bg.naturalWidth) intro.classList.add('loaded');
      else {
        bg.addEventListener('load', function () { intro.classList.add('loaded'); });
        bg.addEventListener('error', function () { intro.classList.add('loaded'); });
      }
    }
  }
  var ticking = false;
  function update() {
    ticking = false;
    var y = window.pageYOffset, vh = window.innerHeight;
    if (intro) {
      var h = intro.offsetHeight;
      if (header) header.classList.toggle('solid', y > h - 72);
      if (y <= h) {
        if (bg) bg.style.transform = 'translate3d(0,' + (y * 0.38).toFixed(1) + 'px,0)';
        if (inner) {
          inner.style.opacity = Math.max(0, 1 - y / (h * 0.62)).toFixed(3);
          inner.style.transform = 'translate3d(0,' + (y * 0.18).toFixed(1) + 'px,0)';
        }
        if (down) down.style.opacity = Math.max(0, 1 - y / (h * 0.28)).toFixed(3);
      }
    }
    if (bar) {
      var r = post.getBoundingClientRect(), total = r.height - vh * 0.6;
      bar.style.transform = 'scaleX(' + Math.min(1, Math.max(0, (-r.top + vh * 0.2) / Math.max(total, 1))).toFixed(4) + ')';
    }
    if (topBtn) topBtn.classList.toggle('show', y > vh * 1.1);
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

  // 3. Ambient video banner: smooth fade-in, pause when scrolled offscreen, manual toggle.
  var ambVid = intro && intro.querySelector('[data-ambient-video]');
  var ambBtn = intro && intro.querySelector('[data-video-toggle]');
  if (ambVid) {
    var userPaused = false;
    var showVideo = function () { ambVid.classList.add('playing'); };
    ambVid.addEventListener('playing', showVideo);
    ambVid.addEventListener('canplay', showVideo);
    ambVid.addEventListener('error', function () {
      ambVid.hidden = true;
      if (ambBtn) ambBtn.hidden = true;
    });
    if (ambVid.readyState >= 3) showVideo();

    var syncBtn = function () {
      if (!ambBtn) return;
      var ico = ambBtn.querySelector('.vt-ico');
      ambBtn.setAttribute('aria-pressed', userPaused ? 'true' : 'false');
      if (ico) ico.textContent = userPaused ? '▶' : '⏸';
    };
    if (ambBtn) {
      ambBtn.addEventListener('click', function () {
        userPaused = !userPaused;
        if (userPaused) ambVid.pause();
        else { var pr = ambVid.play(); if (pr && pr.catch) pr.catch(function () {}); }
        syncBtn();
      });
    }
    var vio = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          if (!userPaused) { var pr = ambVid.play(); if (pr && pr.catch) pr.catch(function () {}); }
        } else {
          ambVid.pause();
        }
      });
    }, { threshold: 0.05 });
    vio.observe(ambVid);
  }
})();

// ───────── Visitor statistics (GoatCounter) ─────────
// Only active when `goatcounter` is set in _config.yml (head.html then emits
// <meta name="goatcounter">). Sends one page view without cookies, then fills in
// the footer counters. Local previews, headless browsers and #no-count are skipped.
(function () {
  var meta = document.querySelector('meta[name="goatcounter"]');
  var code = meta && (meta.getAttribute('content') || '').trim();
  if (!code || !/^[a-z0-9-]+$/i.test(code)) return;
  var base = 'https://' + code + '.goatcounter.com';
  var path = location.pathname || '/';
  var local = location.protocol === 'file:' ||
    /(^localhost$|^127\.|^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^0\.0\.0\.0$)/.test(location.hostname);
  var skip = local || navigator.webdriver || location.hash === '#no-count';

  if (!skip) {
    var q = {
      p: path,
      t: document.title,
      r: document.referrer,
      s: window.screen ? screen.width : '',
      q: location.search,
      rnd: Math.random().toString(36).slice(2, 7)
    };
    var parts = [];
    for (var k in q) if (q[k] !== '' && q[k] != null) parts.push(k + '=' + encodeURIComponent(q[k]));
    var url = base + '/count?' + parts.join('&');
    if (!(navigator.sendBeacon && navigator.sendBeacon(url))) {
      var img = new Image(1, 1);
      img.alt = '';
      img.src = url;
    }
  }

  var box = document.querySelector('[data-visit-stats]');
  if (!box || !window.fetch) return;
  function get(p) {
    return fetch(base + '/counter/' + encodeURIComponent(p) + '.json', { credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }
  Promise.all([get('TOTAL'), get(path)]).then(function (res) {
    var total = res[0], page = res[1];
    if (!total) return; // counter not public yet, or GoatCounter unreachable: keep hidden
    box.querySelector('[data-visit-total]').textContent = total.count;
    box.querySelector('[data-visit-page]').textContent = page ? page.count : '0';
    box.hidden = false;
  });
})();
