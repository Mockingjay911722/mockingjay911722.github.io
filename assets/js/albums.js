(function () {
  var dataEl = document.getElementById('albums-data');
  var shellEl = document.getElementById('albums-shell');
  if (!dataEl || !shellEl) return;

  var albums = [];
  try { albums = JSON.parse(dataEl.textContent || '[]'); } catch (e) { albums = []; }
  if (!Array.isArray(albums) || !albums.length) return;

  var base = shellEl.getAttribute('data-baseurl') || '';
  var doc = document.documentElement;
  var isZh = function () { return doc.getAttribute('data-lang') === 'zh'; };

  function safeUrl(u) {
    if (typeof u !== 'string') return '';
    var s = u.trim();
    if (!s) return '';
    if (/^https:\/\//i.test(s)) return s;
    if (/^\/(?!\/)/.test(s)) return base + s;
    return '';
  }

  function thumbUrl(u) {
    var s = typeof u === 'string' ? u.trim() : '';
    if (!s) return '';
    if (/^\/assets\/img\/travel\/[^/]+\.jpe?g$/i.test(s)) {
      return safeUrl(s.replace('/travel/', '/travel/thumb/'));
    }
    return safeUrl(s);
  }

  function slugify(name) {
    var s = String(name || '');
    if (s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  var shelfEl = document.getElementById('albums-shelf');
  var detailEl = document.getElementById('album-detail');
  var photosEl = document.getElementById('album-photos');
  var adMeta = document.getElementById('ad-meta');
  var adTitle = document.getElementById('ad-title');
  var adSub = document.getElementById('ad-sub');
  var storyLink = document.getElementById('album-story-link');
  var backBtn = document.getElementById('album-back');
  var prevAlbumBtn = document.getElementById('album-prev-btn');
  var nextAlbumBtn = document.getElementById('album-next-btn');

  // Lightbox elements — move to document.body so fixed positioning & z-index escape <main>/<article> stacking contexts.
  var lb = document.getElementById('alb-lightbox');
  if (lb && lb.parentNode !== document.body) {
    document.body.appendChild(lb);
  }
  var lbBackdrop = document.getElementById('alb-lb-backdrop');
  var lbClose = document.getElementById('alb-lb-close');
  var lbPrev = document.getElementById('alb-lb-prev');
  var lbNext = document.getElementById('alb-lb-next');
  var lbMedia = document.getElementById('alb-lb-media');
  var lbTitle = document.getElementById('alb-lb-title');
  var lbSub = document.getElementById('alb-lb-sub');
  var lbCounter = document.getElementById('alb-lb-counter');
  var lbNote = document.getElementById('alb-lb-note');
  var lbMap = document.getElementById('alb-lb-map');
  var lbRaw = document.getElementById('alb-lb-raw');
  var lbStripBar = document.getElementById('alb-lb-strip-bar');
  var lbStripLabel = document.getElementById('alb-lb-strip-label');
  var lbStripCount = document.getElementById('alb-lb-strip-count');
  var lbStrip = document.getElementById('alb-lb-strip');

  var currentAlbumIdx = -1;
  var currentPhotoIdx = 0;
  var touchStartX = 0;

  function findAlbumIndex(slug) {
    for (var i = 0; i < albums.length; i++) {
      if (albums[i].slug === slug) return i;
    }
    return -1;
  }

  function renderAlbumDetail(idx) {
    if (idx < 0 || idx >= albums.length) {
      closeAlbumView(false);
      return;
    }
    currentAlbumIdx = idx;
    var a = albums[idx];
    var zh = isZh();
    var list = Array.isArray(a.photos) ? a.photos : [];

    adMeta.textContent = a.date + ' · ' + (zh ? (list.length + ' 张照片') : (list.length + ' photos'));
    adTitle.textContent = zh ? (a.title_zh || a.title) : a.title;
    adSub.textContent = zh ? (a.subtitle_zh || a.subtitle || '') : (a.subtitle || '');

    var postUrl = safeUrl(a.post || '');
    if (postUrl) {
      storyLink.href = postUrl;
      storyLink.hidden = false;
    } else {
      storyLink.hidden = true;
    }

    // Build photo cards safely via DOM APIs (no innerHTML).
    photosEl.textContent = '';
    list.forEach(function (item, pIdx) {
      var fig = document.createElement('figure');
      fig.className = 'ap-card';

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ap-trigger';
      btn.setAttribute('aria-label', (zh ? '查看大图：' : 'View photo: ') + (zh ? (item.place_zh || item.place || '') : (item.place || '')));

      var img = document.createElement('img');
      img.src = thumbUrl(item.src);
      img.alt = zh ? (item.caption_zh || item.place_zh || item.place || '') : (item.caption || item.place || '');
      img.loading = pIdx < 6 ? 'eager' : 'lazy';
      img.decoding = 'async';
      btn.appendChild(img);
      btn.addEventListener('click', function () { openLightbox(pIdx); });
      fig.appendChild(btn);

      var cap = document.createElement('figcaption');
      cap.className = 'ap-cap';

      var row = document.createElement('div');
      row.className = 'ap-cap-top';

      var placeText = zh ? (item.place_zh || item.place || '') : (item.place || '');
      if (placeText) {
        var placeLink = document.createElement('a');
        placeLink.className = 'ap-place';
        placeLink.href = safeUrl('/travel/?place=' + slugify(item.place));
        placeLink.textContent = placeText;
        row.appendChild(placeLink);
      }

      var idxBadge = document.createElement('span');
      idxBadge.className = 'ap-num';
      idxBadge.textContent = String(pIdx + 1).padStart(2, '0');
      row.appendChild(idxBadge);
      cap.appendChild(row);

      var capText = zh ? (item.caption_zh || item.caption || '') : (item.caption || '');
      if (capText) {
        var p = document.createElement('p');
        p.className = 'ap-note';
        p.textContent = capText;
        cap.appendChild(p);
      }

      fig.appendChild(cap);
      photosEl.appendChild(fig);
    });

    // Prev / Next album buttons
    var prevIdx = (idx - 1 + albums.length) % albums.length;
    var nextIdx = (idx + 1) % albums.length;
    var prevA = albums[prevIdx];
    var nextA = albums[nextIdx];
    prevAlbumBtn.textContent = '← ' + (zh ? (prevA.title_zh || prevA.title) : prevA.title);
    prevAlbumBtn.onclick = function () { openAlbum(prevA.slug, true); };
    nextAlbumBtn.textContent = (zh ? (nextA.title_zh || nextA.title) : nextA.title) + ' →';
    nextAlbumBtn.onclick = function () { openAlbum(nextA.slug, true); };

    shelfEl.hidden = true;
    detailEl.hidden = false;
  }

  function openAlbum(slug, pushState) {
    var idx = findAlbumIndex(slug);
    if (idx === -1) return;
    renderAlbumDetail(idx);
    if (pushState && window.history && window.history.pushState) {
      var url = safeUrl('/albums/?album=' + encodeURIComponent(slug));
      window.history.pushState({ album: slug }, '', url);
    }
    var topY = shellEl.getBoundingClientRect().top + window.scrollY - 80;
    window.scrollTo({ top: Math.max(0, topY), behavior: 'smooth' });
  }

  function closeAlbumView(pushState) {
    currentAlbumIdx = -1;
    detailEl.hidden = true;
    shelfEl.hidden = false;
    if (pushState && window.history && window.history.pushState) {
      window.history.pushState({}, '', safeUrl('/albums/'));
    }
  }

  // Filter buttons on shelf
  var filterBtns = document.querySelectorAll('#albums-filters .chip');
  var cards = document.querySelectorAll('#album-grid .album-card');
  Array.prototype.forEach.call(filterBtns, function (btn) {
    btn.addEventListener('click', function () {
      var era = btn.getAttribute('data-era');
      Array.prototype.forEach.call(filterBtns, function (b) {
        var on = b === btn;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      Array.prototype.forEach.call(cards, function (card) {
        var match = era === 'all' || card.getAttribute('data-era') === era;
        card.hidden = !match;
      });
    });
  });

  // Intercept album cover card clicks for instant smooth opening
  Array.prototype.forEach.call(cards, function (card) {
    card.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      openAlbum(card.getAttribute('data-album'), true);
    });
  });

  if (backBtn) {
    backBtn.addEventListener('click', function () { closeAlbumView(true); });
  }

  // ───────── Lightbox inside album ─────────
  function renderLightbox() {
    if (currentAlbumIdx < 0) return;
    var a = albums[currentAlbumIdx];
    var list = Array.isArray(a.photos) ? a.photos : [];
    if (!list.length) return;
    if (currentPhotoIdx < 0) currentPhotoIdx = list.length - 1;
    if (currentPhotoIdx >= list.length) currentPhotoIdx = 0;

    var item = list[currentPhotoIdx];
    var zh = isZh();

    lbMedia.textContent = '';
    var img = document.createElement('img');
    img.className = 'lb-img';
    img.alt = zh ? (item.caption_zh || item.place_zh || '') : (item.caption || item.place || '');
    img.addEventListener('load', function () { img.classList.add('loaded'); });
    img.addEventListener('error', function () {
      var fb = thumbUrl(item.src);
      if (fb && img.src !== fb) {
        img.src = fb;
      } else {
        img.classList.add('loaded');
      }
    });
    img.src = safeUrl(item.src);
    if (img.complete && img.naturalWidth) img.classList.add('loaded');
    lbMedia.appendChild(img);

    var placeLabel = zh ? (item.place_zh || item.place || '') : (item.place || '');
    lbTitle.textContent = placeLabel || (zh ? a.title_zh : a.title);
    lbSub.textContent = (zh ? (a.title_zh || a.title) : a.title) + ' · ' + a.date;
    lbSub.hidden = false;
    lbCounter.textContent = (currentPhotoIdx + 1) + ' / ' + list.length;
    lbNote.textContent = zh ? (item.caption_zh || item.caption || '') : (item.caption || '');

    if (item.place) {
      lbMap.href = safeUrl('/travel/?place=' + slugify(item.place));
      lbMap.hidden = false;
    } else {
      lbMap.hidden = true;
    }
    lbRaw.href = safeUrl(item.src);

    // Filmstrip thumbnails
    if (list.length > 1) {
      lbStripBar.hidden = false;
      lbStripLabel.textContent = zh ? (a.title_zh || a.title) : a.title;
      lbStripCount.textContent = (currentPhotoIdx + 1) + ' / ' + list.length;
      lbStrip.textContent = '';
      list.forEach(function (it, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'lb-thumb' + (i === currentPhotoIdx ? ' active' : '');
        b.setAttribute('aria-label', String(i + 1));
        var tImg = document.createElement('img');
        tImg.src = thumbUrl(it.src);
        tImg.alt = '';
        tImg.loading = 'lazy';
        b.appendChild(tImg);
        b.addEventListener('click', function () {
          currentPhotoIdx = i;
          renderLightbox();
        });
        lbStrip.appendChild(b);
      });
      var activeThumb = lbStrip.querySelector('.lb-thumb.active');
      if (activeThumb && activeThumb.scrollIntoView) {
        activeThumb.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    } else {
      lbStripBar.hidden = true;
    }
  }

  function openLightbox(pIdx) {
    currentPhotoIdx = pIdx;
    lb.hidden = false;
    document.body.classList.add('lb-open');
    renderLightbox();
    lbClose.focus();
  }

  function closeLightbox() {
    if (lb.hidden) return;
    lb.hidden = true;
    document.body.classList.remove('lb-open');
    lbMedia.textContent = '';
  }

  lbClose.addEventListener('click', closeLightbox);
  lbBackdrop.addEventListener('click', closeLightbox);
  lbPrev.addEventListener('click', function () { currentPhotoIdx--; renderLightbox(); });
  lbNext.addEventListener('click', function () { currentPhotoIdx++; renderLightbox(); });

  document.addEventListener('keydown', function (e) {
    if (lb.hidden) return;
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowLeft') { currentPhotoIdx--; renderLightbox(); }
    else if (e.key === 'ArrowRight') { currentPhotoIdx++; renderLightbox(); }
  });

  lbMedia.addEventListener('touchstart', function (e) {
    if (e.touches && e.touches.length) touchStartX = e.touches[0].clientX;
  }, { passive: true });
  lbMedia.addEventListener('touchend', function (e) {
    if (!e.changedTouches || !e.changedTouches.length) return;
    var dx = e.changedTouches[0].clientX - touchStartX;
    if (Math.abs(dx) > 45) {
      if (dx > 0) currentPhotoIdx--;
      else currentPhotoIdx++;
      renderLightbox();
    }
  }, { passive: true });

  // Re-render current album / lightbox text when 中/EN toggle changes
  var langObs = new MutationObserver(function () {
    if (currentAlbumIdx >= 0) renderAlbumDetail(currentAlbumIdx);
    if (!lb.hidden) renderLightbox();
  });
  langObs.observe(doc, { attributes: true, attributeFilter: ['data-lang'] });

  // Sync with browser Back/Forward & initial ?album=<slug> query param
  function syncFromUrl() {
    var params = new URLSearchParams(window.location.search);
    var slug = params.get('album');
    if (slug && findAlbumIndex(slug) >= 0) {
      renderAlbumDetail(findAlbumIndex(slug));
    } else {
      closeAlbumView(false);
    }
  }
  window.addEventListener('popstate', function () {
    closeLightbox();
    syncFromUrl();
  });
  syncFromUrl();
})();
