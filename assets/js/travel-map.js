(function () {
  var places = JSON.parse(document.getElementById('places-data').textContent || '[]');
  var base = document.getElementById('map').getAttribute('data-baseurl') || '';
  var url = function (u) { return /^https?:\/\//.test(u) ? u : base + u; };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  // Popups show a small copy from /assets/img/travel/thumb/ (falls back to the full photo).
  var thumb = function (u) {
    return /^\/assets\/img\/travel\/[^/]+\.jpe?g$/i.test(u) ? u.replace('/travel/', '/travel/thumb/') : u;
  };
  var lang = function () { return document.documentElement.getAttribute('data-lang') || 'en'; };
  var dark = function () { return document.documentElement.getAttribute('data-theme') === 'dark'; };

  var map = L.map('map', { worldCopyJump: true, zoomControl: true, zoomSnap: 0.5, wheelPxPerZoomLevel: 90 }).setView([35, 40], 2);
  // OpenStreetMap standard tiles: free, no API key. Dark mode inverts them with a CSS filter (see main.scss).
  var tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map);

  function youtubeId(u) {
    var m = String(u).match(/(?:youtu\.be\/|v=|embed\/)([\w-]{11})/);
    return m && m[1];
  }
  function media(p) {
    if (p.video) {
      var yt = youtubeId(p.video);
      if (yt) return '<div class="pop-media video"><iframe src="https://www.youtube-nocookie.com/embed/' + yt + '" allowfullscreen loading="lazy" title="' + esc(p.name) + '"></iframe></div>';
      return '<div class="pop-media"><video src="' + esc(url(p.video)) + '" controls playsinline preload="metadata"' + (p.photo ? ' poster="' + esc(url(p.photo)) + '"' : '') + '></video></div>';
    }
    if (p.photo) return '<a class="pop-media" href="' + esc(url(p.photo)) + '" target="_blank" rel="noopener">' +
      '<img src="' + esc(url(thumb(p.photo))) + '" data-full="' + esc(url(p.photo)) + '" alt="' + esc(p.name) + '" decoding="async"></a>';
    return '';
  }
  function popupHtml(p) {
    var zh = lang() === 'zh';
    var name = zh && p.name_zh ? p.name_zh : p.name;
    var alt = zh ? p.name : p.name_zh;
    var note = zh && p.note_zh ? p.note_zh : p.note;
    return media(p) +
      '<div class="pop-body">' +
      '<h3>' + esc(name) + (alt ? ' <span class="muted">' + esc(alt) + '</span>' : '') + (p.sample ? ' <span class="badge">' + (zh ? '示例' : 'sample') + '</span>' : '') + '</h3>' +
      '<p class="meta">' + esc(p.date) + '</p>' +
      (note ? '<p>' + esc(note) + '</p>' : '') +
      (p.post ? '<p><a href="' + esc(url(p.post)) + '">' + (zh ? '阅读游记 →' : 'Read the story →') + '</a></p>' : '') +
      (p.credit ? '<p class="credit">' + esc(p.credit) + '</p>' : '') +
      '</div>';
  }
  function icon(p) {
    return L.divIcon({ className: 'pin ' + (p.category === 'home' ? 'home' : 'trip'), iconSize: [18, 18], iconAnchor: [9, 9], popupAnchor: [0, -10] });
  }

  var list = document.getElementById('place-list');
  // Hide the media box if a photo fails to load (inline onerror is blocked by the CSP).
  map.on('popupopen', function (e) {
    var img = e.popup.getElement().querySelector('.pop-media img');
    if (!img) return;
    var loaded = function () { img.classList.add('loaded'); };
    if (img.complete && img.naturalWidth) loaded(); else img.addEventListener('load', loaded);
    img.addEventListener('error', function () {
      if (img.dataset.full && img.src.indexOf('/thumb/') > -1) { img.src = img.dataset.full; return; }
      img.parentNode.classList.add('broken');
    });
  });

  // Group nearby markers so dense regions (e.g. eastern China) stay readable and fast.
  var group = L.markerClusterGroup ? L.markerClusterGroup({
    showCoverageOnHover: false, maxClusterRadius: 40, spiderfyOnMaxZoom: true,
    chunkedLoading: true, removeOutsideVisibleBounds: true,
    iconCreateFunction: function (c) {
      var n = c.getChildCount();
      return L.divIcon({ html: '<span>' + n + '</span>', className: 'cluster', iconSize: [32, 32] });
    }
  }) : L.featureGroup();
  var prefetched = {};
  var prefetch = function (p) {
    if (!p.photo || p.video || prefetched[p.photo]) return;
    prefetched[p.photo] = true; new Image().src = url(thumb(p.photo));
  };

  var frag = document.createDocumentFragment();
  var markers = places.map(function (p, i) {
    var m = L.marker([p.lat, p.lng], { icon: icon(p), title: p.name });
    group.addLayer(m);
    m.on('mouseover', function () { prefetch(p); });
    m.bindPopup(function () { return popupHtml(p); }, { maxWidth: 320, minWidth: 260, className: 'place-popup' });
    var li = document.createElement('li');
    li.innerHTML = '<button><span class="dot ' + (p.category === 'home' ? 'home' : 'trip') + '"></span>' +
      '<span class="en">' + esc(p.name) + '</span><span class="zh">' + esc(p.name_zh || p.name) + '</span>' +
      '<span class="meta">' + esc(p.date) + '</span></button>';
    var btn = li.querySelector('button');
    btn.addEventListener('mouseenter', function () { prefetch(p); });
    btn.addEventListener('click', function () {
      prefetch(p);
      if (group.zoomToShowLayer) group.zoomToShowLayer(m, function () { m.openPopup(); });
      else { map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 6), { duration: 0.8 }); setTimeout(function () { m.openPopup(); }, 850); }
    });
    frag.appendChild(li);
    return m;
  });
  list.appendChild(frag);
  map.addLayer(group);
  if (markers.length) map.fitBounds(L.featureGroup(markers).getBounds().pad(0.1), { maxZoom: 4 });

  // Refresh popup language when the user toggles theme or language.
  new MutationObserver(function () {
    markers.forEach(function (m) { if (m.isPopupOpen()) m.getPopup().update(); });
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-lang'] });

  // Open a place from the URL hash, e.g. /travel/#kyoto
  var h = decodeURIComponent(location.hash.slice(1)).toLowerCase();
  places.forEach(function (p, i) {
    if (h && p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') === h) {
      if (group.zoomToShowLayer) group.zoomToShowLayer(markers[i], function () { markers[i].openPopup(); });
      else { map.setView([p.lat, p.lng], 6); markers[i].openPopup(); }
    }
  });
})();
