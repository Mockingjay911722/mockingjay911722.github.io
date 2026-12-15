(function () {
  var places = JSON.parse(document.getElementById('places-data').textContent || '[]');
  var base = document.getElementById('map').getAttribute('data-baseurl') || '';
  var url = function (u) { return /^https?:\/\//.test(u) ? u : base + u; };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var lang = function () { return document.documentElement.getAttribute('data-lang') || 'en'; };
  var dark = function () { return document.documentElement.getAttribute('data-theme') === 'dark'; };

  var map = L.map('map', { worldCopyJump: true, zoomControl: true }).setView([35, 40], 2);
  var tileUrl = function () {
    return 'https://{s}.basemaps.cartocdn.com/' + (dark() ? 'dark_all' : 'rastertiles/voyager') + '/{z}/{x}/{y}{r}.png';
  };
  var tiles = L.tileLayer(tileUrl(), {
    maxZoom: 18, subdomains: 'abcd',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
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
    if (p.photo) return '<div class="pop-media"><img src="' + esc(url(p.photo)) + '" alt="' + esc(p.name) + '" loading="lazy"></div>';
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
    if (img) img.addEventListener('error', function () { img.parentNode.classList.add('broken'); });
  });

  var markers = places.map(function (p, i) {
    var m = L.marker([p.lat, p.lng], { icon: icon(p), title: p.name }).addTo(map);
    m.bindPopup(function () { return popupHtml(p); }, { maxWidth: 320, minWidth: 260, className: 'place-popup' });
    var li = document.createElement('li');
    li.innerHTML = '<button><span class="dot ' + (p.category === 'home' ? 'home' : 'trip') + '"></span>' +
      '<span class="en">' + esc(p.name) + '</span><span class="zh">' + esc(p.name_zh || p.name) + '</span>' +
      '<span class="meta">' + esc(p.date) + '</span></button>';
    li.querySelector('button').addEventListener('click', function () {
      map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 6), { duration: 0.8 });
      setTimeout(function () { m.openPopup(); }, 850);
    });
    list.appendChild(li);
    return m;
  });
  if (markers.length) map.fitBounds(L.featureGroup(markers).getBounds().pad(0.3), { maxZoom: 4 });

  // Re-skin tiles / refresh popup language when the user toggles theme or language.
  new MutationObserver(function () {
    tiles.setUrl(tileUrl());
    markers.forEach(function (m) { if (m.isPopupOpen()) m.getPopup().update(); });
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-lang'] });

  // Open a place from the URL hash, e.g. /travel/#kyoto
  var h = decodeURIComponent(location.hash.slice(1)).toLowerCase();
  places.forEach(function (p, i) {
    if (h && p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') === h) {
      map.setView([p.lat, p.lng], 6); markers[i].openPopup();
    }
  });
})();
