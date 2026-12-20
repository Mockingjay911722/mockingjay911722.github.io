(function () {
  var dataEl = document.getElementById('places-data');
  var mapEl = document.getElementById('map');
  if (!dataEl || !mapEl || typeof L === 'undefined') return;

  var rawPlaces = [];
  try { rawPlaces = JSON.parse(dataEl.textContent || '[]'); } catch (e) { rawPlaces = []; }
  if (!Array.isArray(rawPlaces)) rawPlaces = [];

  var base = mapEl.getAttribute('data-baseurl') || '';
  var doc = document.documentElement;
  var lang = function () { return doc.getAttribute('data-lang') === 'zh' ? 'zh' : 'en'; };
  var dark = function () { return doc.getAttribute('data-theme') === 'dark'; };

  // Strict URL sanitizer: only allows https:// or single-leading-slash relative paths.
  function safeUrl(u) {
    if (typeof u !== 'string') return '';
    var s = u.trim();
    if (!s) return '';
    if (/^https:\/\//i.test(s)) return s;
    if (/^\/(?!\/)/.test(s)) return base + s;
    return '';
  }

  // Popups and list cards use the lightweight 640px thumbnail (falling back to full photo on error).
  function thumbUrl(u) {
    var safe = safeUrl(u);
    if (!safe) return '';
    if (/^\/assets\/img\/travel\/[^/]+\.jpe?g$/i.test(u.trim())) {
      return safeUrl(u.trim().replace('/travel/', '/travel/thumb/'));
    }
    return safe;
  }

  function youtubeId(u) {
    if (typeof u !== 'string') return null;
    var m = u.match(/(?:youtube\.com\/(?:watch\?.*v=|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&/#]|$)/);
    return m ? m[1] : null;
  }

  function slugify(name) {
    var s = String(name || '');
    if (s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  function parseSortYear(dateStr) {
    var s = String(dateStr || '');
    if (/now|present/i.test(s)) return 9999;
    var matches = s.match(/(\d{4})(?:-(\d{2}))?/g);
    if (!matches || !matches.length) return 0;
    var last = matches[matches.length - 1];
    var parts = last.split('-');
    return parseInt(parts[0], 10) * 100 + (parts[1] ? parseInt(parts[1], 10) : 0);
  }

  function inferRegion(lat, lng) {
    if (lat < -10 && lng > 100) return 'oceania';
    if (lng >= 50 && lng <= 155 && lat >= -10) return 'asia';
    if (lng >= -15 && lng <= 50 && lat >= 34) return 'europe';
    return 'other';
  }

  function formatCoords(lat, lng) {
    var ns = lat >= 0 ? 'N' : 'S';
    var ew = lng >= 0 ? 'E' : 'W';
    return Math.abs(lat).toFixed(2) + '°' + ns + ', ' + Math.abs(lng).toFixed(2) + '°' + ew;
  }

  function normalizeTags(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.map(function (t) { return String(t || '').trim(); }).filter(Boolean).slice(0, 6);
  }

  function normalizeMedia(p) {
    var items = [];
    var seen = {};
    var addItem = function (raw) {
      if (!raw || typeof raw !== 'object') return;
      var photo = safeUrl(raw.photo || '');
      var video = safeUrl(raw.video || '');
      var yt = youtubeId(raw.video || '');
      var poster = safeUrl(raw.poster || raw.photo || '');
      if (!photo && !video && !yt) return;
      var key = yt ? ('yt:' + yt) : (video ? ('v:' + video) : ('p:' + photo));
      if (seen[key]) return;
      seen[key] = true;
      var type = yt ? 'youtube' : (video ? 'video' : 'photo');
      var thumb = photo ? thumbUrl(raw.photo || '') : (poster ? thumbUrl(raw.poster || raw.photo || '') : (yt ? ('https://i.ytimg.com/vi/' + yt + '/hqdefault.jpg') : ''));
      items.push({
        type: type,
        photo: photo,
        video: video,
        yt: yt,
        poster: poster,
        thumb: thumb,
        caption: raw.caption ? String(raw.caption) : '',
        caption_zh: raw.caption_zh ? String(raw.caption_zh) : ''
      });
    };
    addItem({ photo: p.photo, video: p.video, poster: p.photo });
    if (Array.isArray(p.gallery)) {
      p.gallery.forEach(function (entry) {
        if (typeof entry === 'string') addItem({ photo: entry });
        else addItem(entry);
      });
    }
    return items;
  }

  // Normalize and validate places data.
  var places = rawPlaces.reduce(function (acc, p, idx) {
    if (!p || typeof p !== 'object') return acc;
    var lat = Number(p.lat), lng = Number(p.lng);
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return acc;
    var media = normalizeMedia(p);
    var firstPhoto = safeUrl(p.photo || '') || (media[0] && (media[0].photo || media[0].poster)) || '';
    var firstThumb = thumbUrl(p.photo || '') || (media[0] && media[0].thumb) || '';
    acc.push({
      id: idx,
      slug: slugify(p.name || ('place-' + idx)),
      name: String(p.name || ''),
      name_zh: p.name_zh ? String(p.name_zh) : '',
      lat: lat,
      lng: lng,
      date: p.date ? String(p.date) : '',
      sortYear: parseSortYear(p.date),
      category: p.category === 'home' ? 'home' : 'trip',
      region: inferRegion(lat, lng),
      photo: firstPhoto,
      thumb: firstThumb,
      video: safeUrl(p.video || ''),
      yt: youtubeId(p.video || ''),
      media: media,
      tags: normalizeTags(p.tags),
      tags_zh: normalizeTags(p.tags_zh),
      credit: p.credit ? String(p.credit) : '',
      note: p.note ? String(p.note) : '',
      note_zh: p.note_zh ? String(p.note_zh) : '',
      post: safeUrl(p.post || ''),
      sample: Boolean(p.sample)
    });
    return acc;
  }, []);

  // ───────── Map initialization & keyless basemap styles ─────────
  var map = L.map('map', {
    worldCopyJump: true,
    zoomControl: true,
    zoomSnap: 0.5,
    wheelPxPerZoomLevel: 90,
    minZoom: 2,
    maxZoom: 18
  }).setView([38, 52], 2.5);

  var ESRI_ATTR = 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>';
  var ESRI_IMG_ATTR = 'Tiles &copy; Esri &mdash; Source: Esri, Earthstar Geographics, GIS User Community';
  var OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';

  function buildBasemapLayer(style, isDark) {
    if (style === 'terrain') {
      return L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', {
        maxNativeZoom: 18, maxZoom: 18, attribution: ESRI_ATTR
      });
    }
    if (style === 'satellite') {
      return L.layerGroup([
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
          maxNativeZoom: 18, maxZoom: 18, attribution: ESRI_IMG_ATTR
        }),
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
          maxNativeZoom: 18, maxZoom: 18, opacity: 0.85
        })
      ]);
    }
    if (style === 'osm') {
      return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18, attribution: OSM_ATTR
      });
    }
    // Default "atlas": native Light Gray Canvas / Dark Gray Canvas (zero ugly CSS inversion).
    var baseName = isDark ? 'World_Dark_Gray_Base' : 'World_Light_Gray_Base';
    var refName = isDark ? 'World_Dark_Gray_Reference' : 'World_Light_Gray_Reference';
    return L.layerGroup([
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/' + baseName + '/MapServer/tile/{z}/{y}/{x}', {
        maxNativeZoom: 16, maxZoom: 18, attribution: ESRI_ATTR
      }),
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/' + refName + '/MapServer/tile/{z}/{y}/{x}', {
        maxNativeZoom: 16, maxZoom: 18, opacity: isDark ? 0.92 : 0.88
      })
    ]);
  }

  var VALID_STYLES = ['atlas', 'terrain', 'satellite', 'osm'];
  var savedStyle = null;
  try { savedStyle = localStorage.getItem('mapStyle'); } catch (e) {}
  var currentStyle = VALID_STYLES.indexOf(savedStyle) > -1 ? savedStyle : 'atlas';
  var activeTileLayer = null;
  var esriFallbackTriggered = false;

  function applyBasemap(style) {
    if (VALID_STYLES.indexOf(style) === -1) style = 'atlas';
    currentStyle = style;
    mapEl.setAttribute('data-basemap', style);
    try { localStorage.setItem('mapStyle', style); } catch (e) {}
    if (activeTileLayer) map.removeLayer(activeTileLayer);
    activeTileLayer = buildBasemapLayer(style, dark());

    // Automatic fallback to OpenStreetMap if Esri tiles fail to load on a restricted network.
    if (style !== 'osm' && !esriFallbackTriggered) {
      var tileLoads = 0, tileErrors = 0;
      var primary = activeTileLayer.getLayers ? activeTileLayer.getLayers()[0] : activeTileLayer;
      if (primary && primary.on) {
        primary.on('tileload', function () { tileLoads++; });
        primary.on('tileerror', function () {
          tileErrors++;
          if (tileLoads === 0 && tileErrors >= 4 && !esriFallbackTriggered) {
            esriFallbackTriggered = true;
            applyBasemap('osm');
          }
        });
      }
    }

    activeTileLayer.addTo(map);
    var btns = document.querySelectorAll('#map-style-bar .style-btn');
    Array.prototype.forEach.call(btns, function (b) {
      b.classList.toggle('active', b.getAttribute('data-style') === style);
    });
  }

  applyBasemap(currentStyle);

  // ───────── Geodesic-style home journey arcs ─────────
  var homeOrder = ['Kunming', 'Suzhou', 'Liverpool', "Xi'an", 'Leiden'];
  var routeLayer = L.layerGroup();
  var routesVisible = true;

  function makeArcPoints(a, b, steps) {
    var pts = [];
    var midLat = (a[0] + b[0]) / 2;
    var midLng = (a[1] + b[1]) / 2;
    var dLat = b[0] - a[0];
    var dLng = b[1] - a[1];
    var dist = Math.sqrt(dLat * dLat + dLng * dLng);
    // Gentle poleward arch proportional to segment length
    var bend = Math.min(18, dist * 0.16);
    var ctrlLat = Math.min(82, midLat + bend);
    var ctrlLng = midLng;
    for (var i = 0; i <= steps; i++) {
      var t = i / steps;
      var inv = 1 - t;
      var lat = inv * inv * a[0] + 2 * inv * t * ctrlLat + t * t * b[0];
      var lng = inv * inv * a[1] + 2 * inv * t * ctrlLng + t * t * b[1];
      pts.push([lat, lng]);
    }
    return pts;
  }

  function buildHomeArcs() {
    routeLayer.clearLayers();
    var byName = {};
    places.forEach(function (p) { if (p.category === 'home') byName[p.name] = p; });
    var seq = homeOrder.map(function (n) { return byName[n]; }).filter(Boolean);
    var strokeColor = dark() ? '#7ea8eb' : '#264a85';
    for (var i = 0; i < seq.length - 1; i++) {
      var pts = makeArcPoints([seq[i].lat, seq[i].lng], [seq[i + 1].lat, seq[i + 1].lng], 32);
      L.polyline(pts, {
        color: strokeColor,
        weight: 1.8,
        opacity: dark() ? 0.5 : 0.42,
        dashArray: '5 7',
        interactive: false
      }).addTo(routeLayer);
    }
    if (routesVisible) routeLayer.addTo(map);
  }
  buildHomeArcs();

  // ───────── State, icons, clustering, and DOM builders ─────────
  var activeFilter = 'all';
  var sortModes = ['default', 'newest', 'name'];
  var sortIndex = 0;
  var searchQuery = '';
  var activePlaceId = null;
  var visiblePlaces = places.slice();
  var prefetched = {};

  function prefetch(p) {
    if (!p.thumb || p.video || prefetched[p.thumb]) return;
    prefetched[p.thumb] = true;
    var im = new Image();
    im.src = p.thumb;
  }

  function makeIcon(p, isActive) {
    return L.divIcon({
      className: 'pin ' + p.category + (isActive ? ' active' : ''),
      iconSize: [20, 20],
      iconAnchor: [10, 10],
      popupAnchor: [0, -12]
    });
  }

  var clusterGroup = L.markerClusterGroup ? L.markerClusterGroup({
    showCoverageOnHover: false,
    maxClusterRadius: 42,
    spiderfyOnMaxZoom: true,
    chunkedLoading: true,
    removeOutsideVisibleBounds: true,
    iconCreateFunction: function (c) {
      var n = c.getChildCount();
      var children = c.getAllChildMarkers();
      var hasHome = children.some(function (m) { return m._place && m._place.category === 'home'; });
      var allHome = hasHome && children.every(function (m) { return m._place && m._place.category === 'home'; });
      var sizeClass = n >= 15 ? 'cluster-lg' : (n >= 5 ? 'cluster-md' : 'cluster-sm');
      var sz = n >= 15 ? 40 : (n >= 5 ? 36 : 32);
      var tone = allHome ? ' home-only' : (hasHome ? ' has-home' : '');
      return L.divIcon({
        html: '<span>' + n + '</span>',
        className: 'cluster ' + sizeClass + tone,
        iconSize: [sz, sz]
      });
    }
  }) : L.featureGroup();
  map.addLayer(clusterGroup);

  function displayName(p) {
    return lang() === 'zh' && p.name_zh ? p.name_zh : p.name;
  }
  function altName(p) {
    return lang() === 'zh' ? (p.name_zh ? p.name : '') : p.name_zh;
  }
  function displayNote(p) {
    return lang() === 'zh' && p.note_zh ? p.note_zh : p.note;
  }
  function displayTags(p) {
    return lang() === 'zh' && p.tags_zh.length ? p.tags_zh : p.tags;
  }
  function regionLabel(region, zh) {
    var mapLabels = {
      europe: zh ? '欧洲' : 'Europe',
      asia: zh ? '亚洲' : 'Asia',
      oceania: zh ? '大洋洲' : 'Oceania'
    };
    return mapLabels[region] || '';
  }

  // Safe DOM construction for popup card (prevents XSS and eliminates img-load race conditions).
  function buildPopupEl(p) {
    var zh = lang() === 'zh';
    var root = document.createElement('div');
    root.className = 'pop-card';

    var creditEl = null;

    // Media header (video / YouTube / photo)
    if (p.yt) {
      var ytWrap = document.createElement('div');
      ytWrap.className = 'pop-media video';
      var iframe = document.createElement('iframe');
      iframe.src = 'https://www.youtube-nocookie.com/embed/' + p.yt;
      iframe.title = p.name;
      iframe.loading = 'lazy';
      iframe.allowFullscreen = true;
      iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation allow-popups');
      ytWrap.appendChild(iframe);
      root.appendChild(ytWrap);
    } else if (p.video) {
      var vWrap = document.createElement('div');
      vWrap.className = 'pop-media';
      var vid = document.createElement('video');
      vid.src = p.video;
      vid.controls = true;
      vid.playsInline = true;
      vid.preload = 'metadata';
      if (p.photo) vid.poster = p.photo;
      vWrap.appendChild(vid);
      root.appendChild(vWrap);
    } else if (p.photo) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pop-media pop-photo-btn';
      btn.setAttribute('aria-label', (zh ? '放大查看照片：' : 'View full photo: ') + displayName(p));

      var img = document.createElement('img');
      img.alt = displayName(p);
      img.decoding = 'async';

      var triedFull = false;
      var onLoad = function () { img.classList.add('loaded'); btn.classList.add('ready'); };
      var onError = function () {
        if (!triedFull && p.photo && p.photo !== p.thumb) {
          triedFull = true;
          img.src = p.photo;
          return;
        }
        btn.classList.add('broken');
        if (creditEl) creditEl.hidden = true;
      };
      img.addEventListener('load', onLoad);
      img.addEventListener('error', onError);
      img.src = p.thumb || p.photo;
      if (img.complete) {
        if (img.naturalWidth) onLoad();
        else onError();
      }
      btn.appendChild(img);

      var badge = document.createElement('span');
      badge.className = 'pop-cat ' + p.category;
      badge.textContent = p.category === 'home' ? (zh ? '住过' : 'Lived') : (zh ? '旅行' : 'Visited');
      btn.appendChild(badge);

      if (p.media.length > 1) {
        var countPill = document.createElement('span');
        countPill.className = 'pop-media-count';
        countPill.textContent = p.media.length + (zh ? ' 张照片' : ' items');
        btn.appendChild(countPill);
      }

      var zoomHint = document.createElement('span');
      zoomHint.className = 'pop-zoom-hint';
      zoomHint.textContent = p.media.length > 1 ? (zh ? '看全部照片' : 'Open gallery') : (zh ? '查看大图' : 'Expand');
      btn.appendChild(zoomHint);

      btn.addEventListener('click', function () { openLightbox(p, 0); });
      root.appendChild(btn);
    }

    var body = document.createElement('div');
    body.className = 'pop-body';

    var h3 = document.createElement('h3');
    h3.textContent = displayName(p);
    var alt = altName(p);
    if (alt) {
      var altSpan = document.createElement('span');
      altSpan.className = 'pop-alt';
      altSpan.textContent = ' ' + alt;
      h3.appendChild(altSpan);
    }
    if (p.sample) {
      var sb = document.createElement('span');
      sb.className = 'badge';
      sb.textContent = zh ? '示例' : 'sample';
      h3.appendChild(document.createTextNode(' '));
      h3.appendChild(sb);
    }
    body.appendChild(h3);

    var metaRow = document.createElement('p');
    metaRow.className = 'pop-meta';
    var dateSpan = document.createElement('span');
    dateSpan.textContent = p.date;
    var coordSpan = document.createElement('span');
    coordSpan.className = 'pop-coords';
    coordSpan.textContent = formatCoords(p.lat, p.lng);
    metaRow.appendChild(dateSpan);
    metaRow.appendChild(coordSpan);
    body.appendChild(metaRow);

    var note = displayNote(p);
    if (note) {
      var np = document.createElement('p');
      np.className = 'pop-note';
      np.textContent = note;
      body.appendChild(np);
    }

    var tags = displayTags(p);
    if (tags.length) {
      var tagRow = document.createElement('div');
      tagRow.className = 'pop-tags';
      tags.slice(0, 3).forEach(function (t) {
        var sp = document.createElement('span');
        sp.className = 'pop-tag';
        sp.textContent = t;
        tagRow.appendChild(sp);
      });
      body.appendChild(tagRow);
    }

    if (p.post) {
      var postWrap = document.createElement('p');
      postWrap.className = 'pop-story';
      var a = document.createElement('a');
      a.href = p.post;
      a.textContent = zh ? '读这篇游记 →' : 'Read the story →';
      postWrap.appendChild(a);
      body.appendChild(postWrap);
    } else if (p.media.length > 1 && (p.yt || p.video)) {
      var openGal = document.createElement('p');
      openGal.className = 'pop-story';
      var galBtn = document.createElement('button');
      galBtn.type = 'button';
      galBtn.className = 'pop-text-btn';
      galBtn.textContent = zh ? ('查看全部 ' + p.media.length + ' 张照片 →') : ('View all ' + p.media.length + ' items →');
      galBtn.addEventListener('click', function () { openLightbox(p, 0); });
      openGal.appendChild(galBtn);
      body.appendChild(openGal);
    }

    if (p.credit) {
      creditEl = document.createElement('p');
      creditEl.className = 'credit';
      creditEl.textContent = (zh && p.credit === 'Photo by Siquan') ? '自摄' : p.credit;
      body.appendChild(creditEl);
      var mediaBroken = root.querySelector('.pop-media.broken');
      if (mediaBroken) creditEl.hidden = true;
    }

    // Popup navigation footer (Prev / index / Next)
    var idx = visiblePlaces.findIndex(function (x) { return x.id === p.id; });
    if (visiblePlaces.length > 1 && idx > -1) {
      var foot = document.createElement('div');
      foot.className = 'pop-nav';
      var prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.textContent = zh ? '← 上一个' : '← Prev';
      prevBtn.addEventListener('click', function () { stepPlace(-1); });

      var counter = document.createElement('span');
      counter.className = 'pop-counter';
      counter.textContent = (idx + 1) + ' / ' + visiblePlaces.length;

      var nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.textContent = zh ? '下一个 →' : 'Next →';
      nextBtn.addEventListener('click', function () { stepPlace(1); });

      foot.appendChild(prevBtn);
      foot.appendChild(counter);
      foot.appendChild(nextBtn);
      body.appendChild(foot);
    }

    root.appendChild(body);
    return root;
  }

  // Create markers once, keyed by place id.
  var markerById = {};
  var listItemById = {};

  places.forEach(function (p) {
    var m = L.marker([p.lat, p.lng], { icon: makeIcon(p, false), title: p.name });
    m._place = p;
    m.bindTooltip(function () {
      var wrap = document.createElement('span');
      wrap.textContent = displayName(p) + (p.date ? ' · ' + p.date : '');
      return wrap;
    }, { direction: 'top', offset: [0, -10], className: 'pin-tooltip' });

    m.bindPopup(function () { return buildPopupEl(p); }, {
      maxWidth: 340,
      minWidth: 280,
      className: 'place-popup',
      autoPanPaddingTopLeft: L.point(24, 68),
      autoPanPaddingBottomRight: L.point(24, 64)
    });

    m.on('mouseover', function () { prefetch(p); });
    m.on('popupopen', function () { setActivePlace(p, true); });
    m.on('popupclose', function () {
      if (activePlaceId === p.id) clearActivePlace();
    });
    markerById[p.id] = m;
  });

  function setActivePlace(p, scrollList) {
    if (activePlaceId !== null && activePlaceId !== p.id) {
      var prevMarker = markerById[activePlaceId];
      if (prevMarker) prevMarker.setIcon(makeIcon(prevMarker._place, false));
      var prevBtn = listItemById[activePlaceId];
      if (prevBtn) prevBtn.removeAttribute('aria-current');
    }
    activePlaceId = p.id;
    var curMarker = markerById[p.id];
    if (curMarker) curMarker.setIcon(makeIcon(p, true));
    var curBtn = listItemById[p.id];
    if (curBtn) {
      curBtn.setAttribute('aria-current', 'true');
      if (scrollList !== false) {
        try { curBtn.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
      }
    }
    try {
      if (history.replaceState) history.replaceState(null, '', '#' + encodeURIComponent(p.slug));
    } catch (e) {}
  }

  function clearActivePlace() {
    if (activePlaceId === null) return;
    var m = markerById[activePlaceId];
    if (m) m.setIcon(makeIcon(m._place, false));
    var btn = listItemById[activePlaceId];
    if (btn) btn.removeAttribute('aria-current');
    activePlaceId = null;
  }

  function focusPlace(p) {
    prefetch(p);
    setMobileView('map');
    var m = markerById[p.id];
    if (!m) return;
    setActivePlace(p, true);
    if (clusterGroup.zoomToShowLayer && clusterGroup.hasLayer(m)) {
      clusterGroup.zoomToShowLayer(m, function () { m.openPopup(); });
    } else {
      map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 6), { duration: 0.7 });
      setTimeout(function () { m.openPopup(); }, 750);
    }
  }

  function stepPlace(delta) {
    if (!visiblePlaces.length) return;
    var idx = visiblePlaces.findIndex(function (x) { return x.id === activePlaceId; });
    var nextIdx = idx < 0 ? 0 : (idx + delta + visiblePlaces.length) % visiblePlaces.length;
    var target = visiblePlaces[nextIdx];
    focusPlace(target);
    if (!lightboxEl.hidden) openLightbox(target);
  }

  // ───────── Stats, filtering, sorting, and sidebar rendering ─────────
  var statsEl = document.getElementById('map-stats');
  var listEl = document.getElementById('place-list');
  var emptyEl = document.getElementById('place-empty');
  var sortBtn = document.getElementById('place-sort');
  var mobileCountEl = document.getElementById('mobile-count');

  function updateStats() {
    var zh = lang() === 'zh';
    var homes = places.filter(function (p) { return p.category === 'home'; }).length;
    var years = places.map(function (p) {
      var m = p.date.match(/\d{4}/);
      return m ? parseInt(m[0], 10) : null;
    }).filter(Boolean);
    var minY = years.length ? Math.min.apply(null, years) : 2014;
    var maxY = 2026;
    if (statsEl) {
      statsEl.textContent = zh
        ? (visiblePlaces.length === places.length
            ? (places.length + ' 个地方 · 住过 ' + homes + ' 座城 · ' + minY + '–' + maxY)
            : ('已筛选 ' + visiblePlaces.length + ' / ' + places.length + ' 个地方'))
        : (visiblePlaces.length === places.length
            ? (places.length + ' places · ' + homes + ' lived · ' + minY + '–' + maxY)
            : ('Showing ' + visiblePlaces.length + ' of ' + places.length));
    }
    if (mobileCountEl) mobileCountEl.textContent = '(' + visiblePlaces.length + ')';
    if (sortBtn) {
      var mode = sortModes[sortIndex];
      var labels = {
        default: zh ? '默认排序' : 'Sort: Curated',
        newest: zh ? '按时间' : 'Sort: Newest',
        name: zh ? '按名称' : 'Sort: A–Z'
      };
      sortBtn.textContent = labels[mode];
    }
  }

  function computeVisiblePlaces() {
    var q = searchQuery.trim().toLowerCase();
    var filtered = places.filter(function (p) {
      if (activeFilter === 'home' && p.category !== 'home') return false;
      if (activeFilter === 'trip' && p.category !== 'trip') return false;
      if (activeFilter === 'story' && !p.post) return false;
      if (q) {
        var hay = (p.name + ' ' + p.name_zh + ' ' + p.date + ' ' + p.note + ' ' + p.note_zh).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    var mode = sortModes[sortIndex];
    if (mode === 'default') {
      // Group "Lived" bases cleanly at the top, keeping curated order within each group.
      filtered.sort(function (a, b) {
        if (a.category !== b.category) return a.category === 'home' ? -1 : 1;
        return a.id - b.id;
      });
    } else if (mode === 'newest') {
      filtered.sort(function (a, b) { return b.sortYear - a.sortYear || a.id - b.id; });
    } else if (mode === 'name') {
      filtered.sort(function (a, b) { return displayName(a).localeCompare(displayName(b)); });
    }
    return filtered;
  }

  function renderPlaceList(skipClusterReset) {
    visiblePlaces = computeVisiblePlaces();
    if (!skipClusterReset) {
      clusterGroup.clearLayers();
      visiblePlaces.forEach(function (p) { clusterGroup.addLayer(markerById[p.id]); });
    }

    listEl.textContent = '';
    listItemById = {};
    var frag = document.createDocumentFragment();
    var zh = lang() === 'zh';

    visiblePlaces.forEach(function (p, i) {
      var li = document.createElement('li');
      li.style.setProperty('--i', String(Math.min(i, 24)));

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'place-item';
      if (activePlaceId === p.id) btn.setAttribute('aria-current', 'true');

      var thumbWrap = document.createElement('span');
      thumbWrap.className = 'pi-thumb ' + p.category;
      if (p.thumb) {
        var im = document.createElement('img');
        im.src = p.thumb;
        im.alt = '';
        im.width = 52;
        im.height = 38;
        im.loading = 'lazy';
        im.decoding = 'async';
        im.addEventListener('error', function () { im.hidden = true; });
        thumbWrap.appendChild(im);
      }
      btn.appendChild(thumbWrap);

      var info = document.createElement('span');
      info.className = 'pi-info';

      var titleRow = document.createElement('span');
      titleRow.className = 'pi-title';
      var dot = document.createElement('span');
      dot.className = 'dot ' + p.category;
      titleRow.appendChild(dot);
      var nameSpan = document.createElement('span');
      nameSpan.className = 'pi-name';
      nameSpan.textContent = displayName(p);
      titleRow.appendChild(nameSpan);
      if (p.post) {
        var tag = document.createElement('span');
        tag.className = 'pi-story-tag';
        tag.textContent = zh ? '游记' : 'Story';
        titleRow.appendChild(tag);
      }
      info.appendChild(titleRow);

      var sub = document.createElement('span');
      sub.className = 'pi-sub';
      var alt = altName(p);
      sub.textContent = (alt ? alt + ' · ' : '') + p.date;
      info.appendChild(sub);

      btn.appendChild(info);

      btn.addEventListener('mouseenter', function () { prefetch(p); });
      btn.addEventListener('click', function () { focusPlace(p); });

      li.appendChild(btn);
      frag.appendChild(li);
      listItemById[p.id] = btn;
    });

    listEl.appendChild(frag);
    if (emptyEl) emptyEl.hidden = visiblePlaces.length > 0;
    updateStats();
  }

  function fitVisiblePlaces(region) {
    var subset = visiblePlaces;
    if (region && region !== 'world') {
      subset = visiblePlaces.filter(function (p) { return p.region === region; });
      if (!subset.length) subset = places.filter(function (p) { return p.region === region; });
    }
    var ms = subset.map(function (p) { return markerById[p.id]; }).filter(Boolean);
    if (!ms.length) return;
    var bounds = L.featureGroup(ms).getBounds();
    var maxZ = region && region !== 'world' ? 6 : 3.5;
    map.flyToBounds(bounds.pad(0.14), { maxZoom: maxZ, duration: 0.7 });
  }

  renderPlaceList();
  if (places.length) {
    var initBounds = L.featureGroup(places.map(function (p) { return markerById[p.id]; })).getBounds();
    map.fitBounds(initBounds.pad(0.1), { maxZoom: 3.5 });
  }

  // ───────── Controls wiring ─────────
  var shellEl = document.getElementById('map-shell');
  var collapseBtn = document.getElementById('panel-collapse');
  var expandBtn = document.getElementById('panel-expand');
  var searchInput = document.getElementById('place-search');
  var searchClear = document.getElementById('search-clear');
  var filterReset = document.getElementById('filter-reset');
  var routeToggle = document.getElementById('route-toggle');

  function setSidebarCollapsed(collapsed) {
    shellEl.classList.toggle('collapsed', collapsed);
    if (expandBtn) expandBtn.hidden = !collapsed;
    setTimeout(function () { map.invalidateSize(); }, 280);
  }
  collapseBtn && collapseBtn.addEventListener('click', function () { setSidebarCollapsed(true); });
  expandBtn && expandBtn.addEventListener('click', function () { setSidebarCollapsed(false); });

  // Mobile map/list view toggle
  function setMobileView(view) {
    var showList = view === 'list';
    shellEl.classList.toggle('mobile-list', showList);
    Array.prototype.forEach.call(document.querySelectorAll('#map-mobile-bar .mobile-tab'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-view') === view);
    });
    if (!showList) setTimeout(function () { map.invalidateSize(); }, 100);
  }
  Array.prototype.forEach.call(document.querySelectorAll('#map-mobile-bar .mobile-tab'), function (b) {
    b.addEventListener('click', function () { setMobileView(b.getAttribute('data-view')); });
  });

  // Search
  if (searchInput) {
    searchInput.addEventListener('input', function () {
      searchQuery = searchInput.value || '';
      if (searchClear) searchClear.hidden = !searchQuery;
      renderPlaceList();
    });
  }
  if (searchClear) {
    searchClear.addEventListener('click', function () {
      searchInput.value = '';
      searchQuery = '';
      searchClear.hidden = true;
      renderPlaceList();
      searchInput.focus();
    });
  }

  // Filters
  Array.prototype.forEach.call(document.querySelectorAll('#map-filters .chip'), function (btn) {
    btn.addEventListener('click', function () {
      activeFilter = btn.getAttribute('data-filter') || 'all';
      Array.prototype.forEach.call(document.querySelectorAll('#map-filters .chip'), function (b) {
        var on = b === btn;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      renderPlaceList();
      fitVisiblePlaces('world');
    });
  });

  if (filterReset) {
    filterReset.addEventListener('click', function () {
      activeFilter = 'all';
      searchQuery = '';
      if (searchInput) searchInput.value = '';
      if (searchClear) searchClear.hidden = true;
      Array.prototype.forEach.call(document.querySelectorAll('#map-filters .chip'), function (b) {
        var on = b.getAttribute('data-filter') === 'all';
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      renderPlaceList();
      fitVisiblePlaces('world');
    });
  }

  // Sort
  if (sortBtn) {
    sortBtn.addEventListener('click', function () {
      sortIndex = (sortIndex + 1) % sortModes.length;
      renderPlaceList();
    });
  }

  // Basemap style buttons
  Array.prototype.forEach.call(document.querySelectorAll('#map-style-bar .style-btn'), function (b) {
    b.addEventListener('click', function () {
      applyBasemap(b.getAttribute('data-style'));
    });
  });

  // Quick region jump buttons
  Array.prototype.forEach.call(document.querySelectorAll('#map-dock .dock-btn[data-region]'), function (b) {
    b.addEventListener('click', function () {
      fitVisiblePlaces(b.getAttribute('data-region'));
    });
  });

  // Home arc toggle
  if (routeToggle) {
    routeToggle.addEventListener('click', function () {
      routesVisible = !routesVisible;
      routeToggle.classList.toggle('active', routesVisible);
      routeToggle.setAttribute('aria-pressed', routesVisible ? 'true' : 'false');
      if (routesVisible) routeLayer.addTo(map);
      else map.removeLayer(routeLayer);
    });
  }

  // ───────── Full-resolution Glassmorphic Gallery Lightbox ─────────
  var lightboxEl = document.getElementById('lightbox');
  // Portal lightbox directly under <body> so <main>'s animation stacking context never lets the header overlap it.
  if (lightboxEl && lightboxEl.parentNode !== document.body) {
    document.body.appendChild(lightboxEl);
  }
  var lbBackdrop = document.getElementById('lb-backdrop');
  var lbClose = document.getElementById('lb-close');
  var lbPrev = document.getElementById('lb-prev');
  var lbNext = document.getElementById('lb-next');
  var lbMedia = document.getElementById('lb-media');
  var lbTitle = document.getElementById('lb-title');
  var lbSlideCap = document.getElementById('lb-slide-cap');
  var lbCoords = document.getElementById('lb-coords');
  var lbNote = document.getElementById('lb-note');
  var lbTags = document.getElementById('lb-tags');
  var lbCredit = document.getElementById('lb-credit');
  var lbPost = document.getElementById('lb-post');
  var lbRaw = document.getElementById('lb-raw');
  var lbStripBar = document.getElementById('lb-strip-bar');
  var lbStripLabel = document.getElementById('lb-strip-label');
  var lbStripCount = document.getElementById('lb-strip-count');
  var lbStrip = document.getElementById('lb-strip');

  var lbPlace = null;
  var lbSlideIdx = 0;

  function renderLightboxSlide(p, slideIdx) {
    if (!lbMedia || !p || !p.media.length) return;
    var zh = lang() === 'zh';
    var idx = Math.max(0, Math.min(slideIdx || 0, p.media.length - 1));
    lbSlideIdx = idx;
    var item = p.media[idx];

    lbMedia.textContent = '';
    if (item.type === 'youtube' && item.yt) {
      var iframe = document.createElement('iframe');
      iframe.className = 'lb-embed';
      iframe.src = 'https://www.youtube-nocookie.com/embed/' + item.yt;
      iframe.title = displayName(p);
      iframe.allowFullscreen = true;
      iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation allow-popups');
      lbMedia.appendChild(iframe);
      lbRaw.hidden = true;
    } else if (item.type === 'video' && item.video) {
      var vid = document.createElement('video');
      vid.className = 'lb-video';
      vid.src = item.video;
      vid.controls = true;
      vid.playsInline = true;
      vid.loop = true;
      vid.preload = 'metadata';
      if (item.poster) vid.poster = item.poster;
      lbMedia.appendChild(vid);
      lbRaw.href = item.video;
      lbRaw.hidden = false;
    } else if (item.photo) {
      var img = document.createElement('img');
      img.alt = displayName(p);
      img.decoding = 'async';
      var triedThumb = false;
      img.addEventListener('load', function () { img.classList.add('loaded'); });
      img.addEventListener('error', function () {
        if (!triedThumb && item.thumb && item.thumb !== item.photo) {
          triedThumb = true;
          img.src = item.thumb;
        }
      });
      img.src = item.photo;
      if (img.complete && img.naturalWidth) img.classList.add('loaded');
      lbMedia.appendChild(img);
      lbRaw.href = item.photo;
      lbRaw.hidden = false;
    }

    if (lbSlideCap) {
      var cap = zh && item.caption_zh ? item.caption_zh : item.caption;
      lbSlideCap.textContent = cap;
      lbSlideCap.hidden = !cap;
    }

    renderLightboxStrip(p);
  }

  function renderLightboxStrip(p) {
    if (!lbStripBar || !lbStrip) return;
    var zh = lang() === 'zh';
    lbStrip.textContent = '';

    // Mode 1: Multi-photo / video gallery for this specific city.
    if (p.media.length > 1) {
      lbStripBar.hidden = false;
      lbStripLabel.textContent = zh ? (displayName(p) + ' · 全部照片') : (displayName(p) + ' · Gallery');
      lbStripCount.textContent = (lbSlideIdx + 1) + ' / ' + p.media.length;
      p.media.forEach(function (item, idx) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lb-thumb' + (idx === lbSlideIdx ? ' active' : '');
        btn.setAttribute('aria-label', (zh ? '切换第 ' : 'View item ') + (idx + 1));
        if (item.thumb || item.photo) {
          var im = document.createElement('img');
          im.src = item.thumb || item.photo;
          im.alt = '';
          im.loading = 'lazy';
          im.decoding = 'async';
          btn.appendChild(im);
        }
        if (item.type !== 'photo') {
          var play = document.createElement('span');
          play.className = 'lb-thumb-play';
          play.setAttribute('aria-hidden', 'true');
          play.textContent = '▶';
          btn.appendChild(play);
        }
        var label = document.createElement('span');
        label.className = 'lb-thumb-cap';
        label.textContent = (zh && item.caption_zh) ? item.caption_zh : (item.caption || ('#' + (idx + 1)));
        btn.appendChild(label);
        btn.addEventListener('click', function () { renderLightboxSlide(p, idx); });
        lbStrip.appendChild(btn);
      });
      return;
    }

    // Mode 2: Journey neighbor filmstrip across visible places around the current stop.
    if (visiblePlaces.length <= 1) {
      lbStripBar.hidden = true;
      return;
    }
    var curIdx = visiblePlaces.findIndex(function (x) { return x.id === p.id; });
    if (curIdx < 0) {
      lbStripBar.hidden = true;
      return;
    }
    var windowSize = Math.min(7, visiblePlaces.length);
    var half = Math.floor(windowSize / 2);
    var start = Math.max(0, Math.min(curIdx - half, visiblePlaces.length - windowSize));
    var slice = visiblePlaces.slice(start, start + windowSize);

    lbStripBar.hidden = false;
    lbStripLabel.textContent = zh ? '更多地点' : 'Along the journey';
    lbStripCount.textContent = (curIdx + 1) + ' / ' + visiblePlaces.length;

    slice.forEach(function (other) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lb-thumb' + (other.id === p.id ? ' active' : '');
      btn.setAttribute('aria-label', displayName(other));
      if (other.thumb || other.photo) {
        var im = document.createElement('img');
        im.src = other.thumb || other.photo;
        im.alt = '';
        im.loading = 'lazy';
        im.decoding = 'async';
        im.addEventListener('error', function () { im.hidden = true; });
        btn.appendChild(im);
      }
      var cap = document.createElement('span');
      cap.className = 'lb-thumb-cap';
      cap.textContent = displayName(other);
      btn.appendChild(cap);
      btn.addEventListener('click', function () {
        if (other.id === p.id) return;
        focusPlace(other);
        openLightbox(other, 0);
      });
      lbStrip.appendChild(btn);
    });
  }

  function openLightbox(p, slideIdx) {
    if (!lightboxEl || !p || !p.media.length) return;
    var zh = lang() === 'zh';
    lbPlace = p;

    var alt = altName(p);
    lbTitle.textContent = displayName(p) + (alt ? ' · ' + alt : '');
    lbCoords.textContent = (p.date ? p.date + ' · ' : '') + formatCoords(p.lat, p.lng);
    lbNote.textContent = displayNote(p);
    lbNote.hidden = !lbNote.textContent;
    lbCredit.textContent = (zh && p.credit === 'Photo by Siquan') ? '自摄' : (p.credit || '');

    // Frosted highlight tag pills (category + region + custom editorial tags)
    if (lbTags) {
      lbTags.textContent = '';
      var pills = [];
      pills.push({ text: p.category === 'home' ? (zh ? '住过' : 'Lived') : (zh ? '旅行' : 'Visited'), cls: 'lb-tag ' + p.category });
      var reg = regionLabel(p.region, zh);
      if (reg) pills.push({ text: reg, cls: 'lb-tag' });
      displayTags(p).forEach(function (t) { pills.push({ text: t, cls: 'lb-tag' }); });
      pills.forEach(function (item) {
        var sp = document.createElement('span');
        sp.className = item.cls;
        sp.textContent = item.text;
        lbTags.appendChild(sp);
      });
      lbTags.hidden = pills.length === 0;
    }

    if (p.post) {
      lbPost.href = p.post;
      lbPost.textContent = zh ? '读这篇游记 →' : 'Read story →';
      lbPost.hidden = false;
    } else {
      lbPost.hidden = true;
    }

    renderLightboxSlide(p, slideIdx || 0);

    lightboxEl.hidden = false;
    document.body.classList.add('lb-open');
    lbClose && lbClose.focus();
  }

  function closeLightbox() {
    if (!lightboxEl || lightboxEl.hidden) return;
    // Pause any active video cleanly when closing lightbox.
    var vid = lbMedia && lbMedia.querySelector('video');
    if (vid && vid.pause) vid.pause();
    lightboxEl.hidden = true;
    document.body.classList.remove('lb-open');
  }

  function stepLightbox(delta) {
    if (!lbPlace) { stepPlace(delta); return; }
    if (lbPlace.media.length > 1) {
      var nextSlide = lbSlideIdx + delta;
      if (nextSlide >= 0 && nextSlide < lbPlace.media.length) {
        renderLightboxSlide(lbPlace, nextSlide);
        return;
      }
    }
    stepPlace(delta);
  }

  lbBackdrop && lbBackdrop.addEventListener('click', closeLightbox);
  lbClose && lbClose.addEventListener('click', closeLightbox);
  lbPrev && lbPrev.addEventListener('click', function () { stepLightbox(-1); });
  lbNext && lbNext.addEventListener('click', function () { stepLightbox(1); });

  // Keyboard navigation
  document.addEventListener('keydown', function (e) {
    var inInput = document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA');
    if (e.key === '/' && !inInput && lightboxEl.hidden) {
      e.preventDefault();
      if (shellEl.classList.contains('collapsed')) setSidebarCollapsed(false);
      searchInput && searchInput.focus();
      return;
    }
    if (e.key === 'Escape') {
      if (!lightboxEl.hidden) { closeLightbox(); return; }
      if (inInput && searchInput && searchInput.value) {
        searchInput.value = ''; searchQuery = ''; searchClear && (searchClear.hidden = true); renderPlaceList();
        return;
      }
      map.closePopup();
      return;
    }
    if (!inInput && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      if (!lightboxEl.hidden) {
        e.preventDefault();
        stepLightbox(e.key === 'ArrowRight' ? 1 : -1);
      } else if (activePlaceId !== null) {
        e.preventDefault();
        stepPlace(e.key === 'ArrowRight' ? 1 : -1);
      }
    }
  });

  // React to global theme / language toggle.
  var lastTheme = dark();
  var lastLang = lang();
  new MutationObserver(function () {
    var nowTheme = dark();
    var nowLang = lang();
    if (nowTheme !== lastTheme) {
      lastTheme = nowTheme;
      if (currentStyle === 'atlas') applyBasemap('atlas');
      buildHomeArcs();
    }
    if (nowLang !== lastLang) {
      lastLang = nowLang;
      renderPlaceList(true);
      Object.keys(markerById).forEach(function (id) {
        var m = markerById[id];
        if (m.isPopupOpen()) m.setPopupContent(buildPopupEl(m._place));
      });
      if (!lightboxEl.hidden && activePlaceId !== null && markerById[activePlaceId]) {
        openLightbox(markerById[activePlaceId]._place, lbSlideIdx);
      }
    }
  }).observe(doc, { attributes: true, attributeFilter: ['data-theme', 'data-lang'] });

  // Safe deep-linking via ?place=kyoto or #kyoto, guarded against malformed encoding.
  var targetSlug = '';
  try {
    var qs = typeof URLSearchParams !== 'undefined' ? new URLSearchParams(location.search).get('place') : '';
    targetSlug = (qs || decodeURIComponent(location.hash.slice(1))).toLowerCase().trim();
  } catch (e) { targetSlug = ''; }
  if (targetSlug) {
    var match = places.find(function (p) { return p.slug === targetSlug; });
    if (match) setTimeout(function () { focusPlace(match); }, 180);
  }
})();
