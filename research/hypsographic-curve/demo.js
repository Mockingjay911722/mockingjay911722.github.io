// Drawing and controls for the hypsographic curve guide. The calculations are in model.js.
(function () {
  'use strict';
  var H = window.Hypso, page = document.getElementById('hyp');
  if (!H || !page) return;

  var html = document.documentElement;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function $(id) { return document.getElementById(id); }
  function L(en, zh) { return html.getAttribute('data-lang') === 'zh' ? zh : en; }
  function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
  function minus(s) { return s.replace('-', '−'); }
  function km(x) { return x.toFixed(2) + ' km'; }
  function pct(x) {
    x *= 100;
    if (x > 0 && x < 0.1) return '<0.1%';
    return (x > 0 && x < 9.95 ? x.toFixed(1) : x.toFixed(0)) + '%';
  }

  // ───────── Plot helpers ─────────
  // Each plot is an SVG redrawn at its real pixel size, so text keeps its size on phones.
  function plot(id) {
    var box = $(id), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    var tip = document.createElement('div');
    tip.className = 'hyp-tip';
    tip.hidden = true;
    svg.setAttribute('role', 'img');
    box.appendChild(svg);
    box.appendChild(tip);
    var p = { box: box, svg: svg, w: 0, h: 0 };
    p.measure = function () {
      p.w = Math.round(box.clientWidth);
      p.h = box.dataset.ratio ? Math.round(p.w * box.dataset.ratio) : +box.dataset.height;
      box.style.height = p.h + 'px';
      svg.setAttribute('viewBox', '0 0 ' + p.w + ' ' + p.h);
    };
    p.tip = function (text, x, y) {
      tip.hidden = !text;
      if (!text) return;
      tip.textContent = text;
      var left = x + 14 + tip.offsetWidth > p.w ? x - 14 - tip.offsetWidth : x + 14;
      tip.style.transform = 'translate(' + clamp(left, 0, Math.max(0, p.w - tip.offsetWidth)) + 'px,' +
        clamp(y - tip.offsetHeight - 10, 0, p.h - tip.offsetHeight) + 'px)';
    };
    p.at = function (e) { var r = svg.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    p.hover = function (move, leave) {
      box.addEventListener('pointermove', move);
      box.addEventListener('pointerdown', move);
      box.addEventListener('pointerleave', leave);
    };
    return p;
  }
  function line(x1, y1, x2, y2, stroke, extra) {
    return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="' + stroke + '" ' + (extra || '') + '/>';
  }
  function text(x, y, s, extra) { return '<text x="' + x + '" y="' + y + '" ' + (extra || '') + '>' + s + '</text>'; }
  function path(pts) {
    return pts.map(function (q, i) { return (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1); }).join('');
  }
  function ticks(lo, hi, about) {
    var raw = (hi - lo) / about, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    var step = [1, 2, 5, 10].map(function (m) { return m * mag; }).filter(function (s) { return s >= raw; })[0], out = [];
    for (var t = Math.ceil(lo / step - 1e-9) * step; t <= hi + 1e-9; t += step) out.push(Math.round(t * 1000) / 1000);
    return out;
  }

  // ───────── Invented terrain: smooth random noise in 3D ─────────
  function hash(x, y, z, seed) {
    var n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647) + Math.imul(seed, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }
  function noise(x, y, z, seed) {
    var i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k, sum = 0;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
    for (var c = 0; c < 8; c++) {
      var a = c & 1, b = (c >> 1) & 1, d = c >> 2;
      sum += hash(i + a, j + b, k + d, seed) * (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w);
    }
    return sum;
  }
  function rough(x, y, z, seed, octaves) {
    var sum = 0, amp = 1;
    for (var o = 0; o < octaves; o++) { sum += amp * noise(x, y, z, seed + o); x *= 2.03; y *= 2.03; z *= 2.03; amp *= 0.52; }
    return sum;
  }

  // ───────── 1. Sorting tiles ─────────
  var COLS = 10, ROWS = 6, N = COLS * ROWS, TOP = 6;
  var tilesPlot = plot('tiles'), barsPlot = plot('bars');
  var sort = { seed: 7, h: [], rank: [], t: 0, goal: 0, level: 3, hot: -1 };

  function newLandscape() {
    var i, h = [], lo = Infinity, hi = -Infinity;
    for (i = 0; i < N; i++) {
      var v = rough((i % COLS) * 0.42, Math.floor(i / COLS) * 0.42, 0.5, sort.seed, 3);
      h.push(v); lo = Math.min(lo, v); hi = Math.max(hi, v);
    }
    sort.h = h.map(function (x) { return 0.3 + 5.4 * (x - lo) / (hi - lo); });
    sort.rank = [];
    sort.h.map(function (x, j) { return j; })
      .sort(function (a, b) { return sort.h[b] - sort.h[a]; })
      .forEach(function (tile, place) { sort.rank[tile] = place; });
  }
  function barX(i) {   // position of bar i, in bar widths
    var e = sort.t * sort.t * (3 - 2 * sort.t);
    return i + (sort.rank[i] - i) * e;
  }
  function drawSort() {
    var p = tilesPlot, out = '', i, cw = p.w / COLS, ch = p.h / ROWS;
    var above = sort.h.filter(function (x) { return x > sort.level; }).length;
    for (i = 0; i < N; i++) {
      var over = sort.h[i] > sort.level;
      out += '<rect x="' + ((i % COLS) * cw + 1).toFixed(1) + '" y="' + (Math.floor(i / COLS) * ch + 1).toFixed(1) +
        '" width="' + (cw - 2).toFixed(1) + '" height="' + (ch - 2).toFixed(1) + '" rx="3" fill="var(--' + (over ? 'land' : 'rock') + ')"' +
        ' fill-opacity="' + (0.45 + 0.55 * sort.h[i] / TOP).toFixed(2) + '"' +
        (i === sort.hot ? ' stroke="var(--text)" stroke-width="2"' : '') + '/>';
    }
    p.svg.innerHTML = out;
    p.svg.setAttribute('aria-label', L('Map of 60 tiles', '60 块小格组成的地图'));

    p = barsPlot;
    var x0 = 30, x1 = p.w - 6, y0 = 10, y1 = p.h - 40, bw = (x1 - x0) / N;
    var y = function (h) { return y1 - (y1 - y0) * h / TOP; };
    out = '';
    [0, 2, 4, 6].forEach(function (t) {
      out += line(x0, y(t), x1, y(t), 'var(--grid)') + text(x0 - 8, y(t) + 4, t, 'text-anchor="end"');
    });
    for (i = 0; i < N; i++) {
      out += '<rect x="' + (x0 + barX(i) * bw + 0.5).toFixed(1) + '" y="' + y(sort.h[i]).toFixed(1) + '" width="' + (bw - 1).toFixed(1) +
        '" height="' + (y1 - y(sort.h[i])).toFixed(1) + '" fill="var(--' + (sort.h[i] > sort.level ? 'land' : 'rock') + ')"' +
        (i === sort.hot ? ' stroke="var(--text)" stroke-width="1.5"' : '') + '/>';
    }
    if (sort.t === 1) {
      var order = sort.h.slice().sort(function (a, b) { return b - a; }), pts = [];
      order.forEach(function (h, j) { pts.push([x0 + j * bw, y(h)], [x0 + (j + 1) * bw, y(h)]); });
      out += '<path d="' + path(pts) + '" fill="none" stroke="var(--text)" stroke-width="2" stroke-linejoin="round"/>';
      [0, 25, 50, 75, 100].forEach(function (t) {
        out += text(x0 + (x1 - x0) * t / 100, y1 + 16, t, 'text-anchor="' + (t === 100 ? 'end' : 'middle') + '"');
      });
      var xs = x0 + above * bw;
      out += line(xs, y(sort.level), xs, y1, 'var(--text)', 'stroke-width="1.5"');
      out += '<circle cx="' + xs + '" cy="' + y(sort.level) + '" r="5" fill="var(--text)" stroke="var(--surface)" stroke-width="2"/>';
    }
    out += line(x0, y(sort.level), x1, y(sort.level), 'var(--text)', 'stroke-width="1.5" stroke-dasharray="5 4"');
    out += text((x0 + x1) / 2, p.h - 5, sort.t === 1
      ? L('share of the area, highest first (%)', '面积占比，从最高处开始（%）')
      : L('tiles in map order', '按地图顺序排列的小格'), 'text-anchor="middle"');
    p.svg.innerHTML = out;
    p.svg.setAttribute('aria-label', L('Heights of the 60 tiles', '60 块小格的高度'));

    $('bars-title').textContent = sort.t === 1 ? L('Sorted: the hypsographic curve (km)', '排好以后：海陆起伏曲线（km）') : L('Height of each tile (km)', '每块小格的高度（km）');
    $('sort-btn').textContent = sort.goal ? L('Back to map order', '恢复地图顺序') : L('Sort by height', '按高度排序');
    $('level-out').textContent = sort.level.toFixed(2) + ' km';
    var share = Math.round(above / N * 100);
    $('sort-say').textContent = L(
      above + ' of 60 tiles (' + share + '%) are higher than the line. ' + (sort.goal
        ? 'Once sorted, you read that share straight off the bottom axis. The sort throws away where the tiles are and keeps how much area lies at each height.'
        : 'Counting them is slow. Sort the bars to make it easy.'),
      '60 块里有 ' + above + ' 块（' + share + '%）高于虚线。' + (sort.goal
        ? '排好以后，这个比例可以直接从横轴读出来。排序丢掉了小格的位置，留下了每个高度各有多少面积。'
        : '一块块数很慢，把柱子排好就容易了。'));
  }
  function hotTile(p, i, e) {
    if (i !== sort.hot) { sort.hot = i; drawSort(); }
    var q = p.at(e);
    p.tip(i < 0 ? '' : sort.h[i].toFixed(1) + ' km', q.x, q.y);
  }
  function coolTile() { sort.hot = -1; tilesPlot.tip(''); barsPlot.tip(''); drawSort(); }
  tilesPlot.hover(function (e) {
    var q = tilesPlot.at(e), c = Math.floor(q.x / tilesPlot.w * COLS), r = Math.floor(q.y / tilesPlot.h * ROWS);
    hotTile(tilesPlot, c >= 0 && c < COLS && r >= 0 && r < ROWS ? r * COLS + c : -1, e);
  }, coolTile);
  barsPlot.hover(function (e) {
    var q = barsPlot.at(e), k = Math.floor((q.x - 30) / ((barsPlot.w - 36) / N)), hit = -1;
    if (sort.t === sort.goal && k >= 0 && k < N) hit = sort.t ? sort.rank.indexOf(k) : k;
    hotTile(barsPlot, hit, e);
  }, coolTile);
  $('sort-btn').addEventListener('click', function () {
    sort.goal = sort.goal ? 0 : 1;
    if (reduce) sort.t = sort.goal;
    drawSort(); wake();
  });
  $('sort-new').addEventListener('click', function () { sort.seed += 10; newLandscape(); drawSort(); });
  $('level').addEventListener('input', function () { sort.level = +this.value; drawSort(); });

  // ───────── 2. Pouring water ─────────
  var OWN_F = [0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1], OWN_TOP = 16, MAX_WATER = 3;
  var state = { terrain: 'earth', oceans: 1, radius: 1, relief: 1, own: [13, 9, 7.5, 6.5, 3, 1.8, 1, 0], pouring: false };
  var base = {}, curve, now, cx = {}, focusHandle = -1;
  Object.keys(H.terrains).forEach(function (k) { base[k] = H.terrains[k](); });
  var curvePlot = plot('curve'), seaPlot = plot('trail-sea'), landPlot = plot('trail-land');

  // The curve plot keeps its handles between redraws, so dragging and keyboard focus survive.
  curvePlot.svg.innerHTML = '<g></g><g></g><g></g>';
  var curveBack = curvePlot.svg.childNodes[0], handleLayer = curvePlot.svg.childNodes[1], curveFront = curvePlot.svg.childNodes[2];
  curvePlot.svg.removeAttribute('role');
  var handles = OWN_F.slice(0, -1).map(function (f, i) {
    var g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.innerHTML = '<circle r="20" fill="transparent"/><circle r="7" fill="var(--surface)" stroke="var(--accent)" stroke-width="3"/>';
    g.setAttribute('class', 'hyp-handle');
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'slider');
    g.setAttribute('aria-valuemin', '0');
    g.setAttribute('aria-valuemax', String(OWN_TOP));
    g.addEventListener('pointerdown', function (e) { focusHandle = i; g.setPointerCapture(e.pointerId); e.stopPropagation(); curvePlot.tip(''); });
    g.addEventListener('pointermove', function (e) {
      if (focusHandle !== i) return;
      e.stopPropagation();
      setHandle(i, cx.height(curvePlot.at(e).y) / state.relief);
    });
    g.addEventListener('pointerup', function () { focusHandle = -1; });
    g.addEventListener('pointercancel', function () { focusHandle = -1; });
    g.addEventListener('keydown', function (e) {
      var d = { ArrowUp: 0.25, ArrowRight: 0.25, ArrowDown: -0.25, ArrowLeft: -0.25 }[e.key];
      if (!d) return;
      e.preventDefault();
      setHandle(i, state.own[i] + d);
    });
    handleLayer.appendChild(g);
    return g;
  });
  function setHandle(i, h) {   // the curve may never rise from left to right
    state.own[i] = clamp(h, state.own[i + 1], i ? state.own[i - 1] : OWN_TOP);
    rebuild();
  }

  function rebuild() {
    var c = state.terrain === 'own' ? H.sample(H.throughHandles(OWN_F, state.own), 400) : base[state.terrain];
    curve = H.scaled(c, state.relief);
    update();
  }
  function seaText(sea) {
    if (state.terrain !== 'earth') return km(sea);
    var m = Math.abs(sea) < 0.9995, v = m ? Math.round(sea * 1000) : +sea.toFixed(2);
    return (v > 0 ? '+' : '') + minus(m ? v + ' m' : v.toFixed(2) + ' km');
  }
  function update() {
    now = H.flood(curve, state.oceans, state.radius);
    drawCurve(); drawTrails(); paintGlobe();
    $('water').value = state.oceans;
    $('radius').value = state.radius;
    $('relief').value = state.relief;
    $('water-out').textContent = state.oceans.toFixed(2) + ' ×';
    $('radius-out').textContent = L(state.radius.toFixed(2) + ' × Earth', '地球的 ' + state.radius.toFixed(2) + ' 倍');
    $('relief-out').textContent = (curve.top - curve.bottom).toFixed(1) + ' km';
    $('s-sea').textContent = state.oceans ? seaText(now.sea) : L('none', '无');
    $('s-sea-sub').textContent = state.terrain === 'earth' ? L('compared with today', '与今天相比') : L('above the lowest point', '从最低点算起');
    $('s-land').textContent = pct(now.land);
    $('s-land-sub').textContent = L((now.land * now.area / 1e6).toFixed(0) + ' million km²', (now.land * now.area / 1e8).toFixed(2) + ' 亿 km²');
    $('s-mean').textContent = km(now.meanDepth);
    $('s-layer').textContent = km(now.layer);
    $('check').textContent = km(now.layer) + ' = ' + ((1 - now.land) * 100).toFixed(1) + '% × ' + km(now.meanDepth);
    $('pour').textContent = state.pouring ? L('Pause', '暂停') : L('Pour water', '倒水');
    Array.prototype.forEach.call($('terrains').children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.terrain === state.terrain)); });
    $('curve-title').textContent = {
      earth: L('Earth’s hypsographic curve: height (km)', '地球的海陆起伏曲线：高度（km）'),
      own: L('Your curve: drag the dots (height in km)', '你的曲线：拖动圆点（高度，km）')
    }[state.terrain] || L('Invented hypsographic curve: height (km)', '示意海陆起伏曲线：高度（km）');
  }

  function drawCurve() {
    var p = curvePlot, own = state.terrain === 'own', wet = state.oceans > 0;
    var lo = curve.bottom, hi = Math.max(own ? OWN_TOP * state.relief : curve.top, now.sea) + (curve.top - lo) * 0.03;
    var x0 = 36, x1 = p.w - 8, y0 = 34, y1 = p.h - 40;
    var x = function (f) { return x0 + (x1 - x0) * f; }, y = function (h) { return y1 - (y1 - y0) * (h - lo) / (hi - lo); };
    cx = {
      x0: x0, x1: x1, y: y,
      share: function (px) { return clamp((px - x0) / (x1 - x0), 0, 1); },
      height: function (py) { return lo + (y1 - py) / (y1 - y0) * (hi - lo); }
    };
    var pts = curve.f.map(function (f, i) { return [x(f), y(curve.h[i])]; });
    var xl = x(now.land), ys = y(now.sea), out = '';
    ticks(lo, hi, 6).forEach(function (t) {
      out += line(x0, y(t), x1, y(t), 'var(--grid)') + text(x0 - 8, y(t) + 4, minus(String(t)), 'text-anchor="end"');
    });
    var shore = [[xl, now.land > 0 ? ys : y(curve.top)]];
    var left = pts.filter(function (q, i) { return curve.f[i] < now.land; }), right = pts.filter(function (q, i) { return curve.f[i] > now.land || now.land === 0; });
    if (left.length) out += '<path d="' + path(left.concat(shore, [[xl, y1], [x0, y1]])) + 'Z" fill="var(--land-fill)"/>';
    if (wet) {
      out += '<path d="' + path(shore.concat(right, [[x1, y1], [xl, y1]])) + 'Z" fill="var(--rock)"/>';
      out += '<path d="' + path([[xl, ys], [x1, ys]].concat(right.slice().reverse(), shore)) + 'Z" fill="var(--sea-fill)"/>';
      out += line(xl, ys, x1, ys, 'var(--sea)', 'stroke-width="2.5" stroke-linecap="round"');
    }
    out += '<path d="' + path(pts) + '" fill="none" stroke="var(--text)" stroke-width="2" stroke-linejoin="round"/>';
    // Land and sea shares as one bar on top.
    if (now.land > 0) out += '<rect x="' + x0 + '" y="20" width="' + Math.max(0, xl - x0 - (wet ? 1 : 0)).toFixed(1) + '" height="6" rx="2" fill="var(--land)"/>';
    if (wet) out += '<rect x="' + (xl + 1).toFixed(1) + '" y="20" width="' + Math.max(0, x1 - xl - 1).toFixed(1) + '" height="6" rx="2" fill="var(--sea)"/>';
    out += text(x0, 13, L('Land ', '陆地 ') + pct(now.land), 'class="strong"');
    if (wet) out += text(x1, 13, L('Sea ', '海洋 ') + pct(1 - now.land), 'class="strong" text-anchor="end"');
    [0, 25, 50, 75, 100].forEach(function (t) { out += text(x(t / 100), y1 + 16, t, 'text-anchor="' + (t === 100 ? 'end' : 'middle') + '"'); });
    out += text((x0 + x1) / 2, p.h - 5, L('share of the surface that is higher (%)', '高于该高度的表面占比（%）'), 'text-anchor="middle"');
    curveBack.innerHTML = out;
    curveFront.innerHTML = wet
      ? text(x1 - 4, ys < y0 + 24 ? ys + 17 : ys - 8, L('sea level ', '海平面 ') + seaText(now.sea), 'class="strong halo" text-anchor="end" pointer-events="none"') +
        (now.land > 0 ? '<circle cx="' + xl.toFixed(1) + '" cy="' + ys.toFixed(1) + '" r="5" fill="var(--sea)" stroke="var(--surface)" stroke-width="2" pointer-events="none"/>' : '')
      : '';
    handleLayer.style.display = own ? '' : 'none';
    if (own) handles.forEach(function (g, i) {
      var h = state.own[i] * state.relief;
      g.setAttribute('transform', 'translate(' + x(OWN_F[i]).toFixed(1) + ' ' + y(h).toFixed(1) + ')');
      g.setAttribute('aria-valuenow', state.own[i].toFixed(2));
      g.setAttribute('aria-valuetext', km(h));
      g.setAttribute('aria-label', L('Height at ' + OWN_F[i] * 100 + '% of the surface', '表面 ' + OWN_F[i] * 100 + '% 处的高度'));
    });
  }
  curvePlot.hover(function (e) {
    if (focusHandle >= 0) return;
    var q = curvePlot.at(e);
    if (q.x < cx.x0 - 4 || q.x > cx.x1 + 4) { curvePlot.tip(''); return; }
    var f = cx.share(q.x), h = H.heightAt(curve, f), deep = now.sea - h, zero = state.terrain === 'earth';
    var s = L(pct(f) + ' of the surface is higher than ' + minus(h.toFixed(2)) + ' km' + (zero ? '' : ' above the lowest point') + '.',
      pct(f) + ' 的表面高于 ' + minus(h.toFixed(2)) + ' km' + (zero ? '' : '（从最低点算起）') + '。');
    if (state.oceans && deep > 0) s += L(' The water here is ' + km(deep) + ' deep.', '这里水深 ' + km(deep) + '。');
    curvePlot.tip(s, q.x, cx.y(h));
  }, function () { curvePlot.tip(''); });

  // Sea level and land share for every amount of water up to the current one.
  function drawTrail(p, value, lo, hi, colour, label) {
    var x0 = 36, x1 = p.w - 8, y0 = 10, y1 = p.h - 40, out = '', pts = [], n = 90;
    var x = function (o) { return x0 + (x1 - x0) * o / MAX_WATER; }, y = function (v) { return y1 - (y1 - y0) * (v - lo) / (hi - lo); };
    ticks(lo, hi, 4).forEach(function (t) {
      out += line(x0, y(t), x1, y(t), 'var(--grid)') + text(x0 - 8, y(t) + 4, minus(String(t)), 'text-anchor="end"');
    });
    [0, 1, 2, 3].forEach(function (t) { out += text(x(t), y1 + 16, t, 'text-anchor="' + (t === 3 ? 'end' : 'middle') + '"'); });
    for (var i = 0; i <= n; i++) { var o = state.oceans * i / n; pts.push([x(o), y(value(H.flood(curve, o, state.radius)))]); }
    out += '<path d="' + path(pts) + '" fill="none" stroke="' + colour + '" stroke-width="2.5" stroke-linejoin="round"/>';
    out += '<circle cx="' + pts[n][0].toFixed(1) + '" cy="' + pts[n][1].toFixed(1) + '" r="5" fill="' + colour + '" stroke="var(--surface)" stroke-width="2"/>';
    out += text((x0 + x1) / 2, p.h - 5, L('water poured in (Earth oceans)', '倒进的水（地球海洋）'), 'text-anchor="middle"');
    p.svg.innerHTML = out;
    p.svg.setAttribute('aria-label', label);
    p.y = y;
  }
  function seaValue(r) { return r.sea; }
  function landValue(r) { return r.land * 100; }
  function drawTrails() {
    drawTrail(seaPlot, seaValue, curve.bottom, H.flood(curve, MAX_WATER, state.radius).sea, 'var(--sea)', L('Sea level against water', '海平面随水量的变化'));
    drawTrail(landPlot, landValue, 0, 100, 'var(--land)', L('Land share against water', '陆地比例随水量的变化'));
  }
  function trailHover(p, value, show) {
    p.hover(function (e) {
      var q = p.at(e), o = (q.x - 36) / (p.w - 44) * MAX_WATER;
      if (o < 0 || o > state.oceans + 0.05) { p.tip(''); return; }
      var r = H.flood(curve, Math.min(o, state.oceans), state.radius);
      p.tip(L(Math.min(o, state.oceans).toFixed(2) + ' oceans: ', Math.min(o, state.oceans).toFixed(2) + ' 个海洋：') + show(r), q.x, p.y(value(r)));
    }, function () { p.tip(''); });
  }
  trailHover(seaPlot, seaValue, function (r) { return L('sea level ', '海平面 ') + seaText(r.sea); });
  trailHover(landPlot, landValue, function (r) { return L('land ', '陆地 ') + pct(r.land); });

  $('terrains').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.terrain === 'own' && state.terrain !== 'own') {   // start from the curve on screen
      state.own = OWN_F.map(function (f) { return Math.min(OWN_TOP, H.heightAt(base[state.terrain], f) - base[state.terrain].bottom); });
    }
    state.terrain = b.dataset.terrain;
    if (state.terrain === 'earth') loadEarth();
    rebuild();
  });
  [['water', 'oceans'], ['radius', 'radius'], ['relief', 'relief']].forEach(function (c) {
    $(c[0]).addEventListener('input', function () {
      state[c[1]] = +this.value;
      if (c[0] === 'water') state.pouring = false;
      if (c[0] === 'relief') rebuild(); else update();
    });
  });
  $('pour').addEventListener('click', function () {
    state.pouring = !state.pouring;
    if (state.pouring && state.oceans >= MAX_WATER) state.oceans = 0;
    update(); wake();
  });

  // ───────── The globe ─────────
  // Each map cell stores its rank: the share of the planet that is higher. The curve turns a rank
  // into a height, so the globe always floods exactly the share that the curve says.
  var MAP_W = 480, MAP_H = 240, canvas = $('globe'), g2 = canvas.getContext('2d');
  var maps = { invented: null, earth: null }, ball = null, colours = new Uint8Array(3 * 1024);
  var globe = { lon: 0.6, tilt: 0.35, spin: !reduce, visible: true, asked: false };

  function inventMap() {
    var v = new Float32Array(MAP_W * MAP_H), rank = new Float32Array(MAP_W * MAP_H), order = [], i, j, k = 0, total = 0, seen = 0;
    var area = function (cell) { return Math.sin((Math.floor(cell / MAP_W) + 0.5) * Math.PI / MAP_H); };
    for (j = 0; j < MAP_H; j++) for (i = 0; i < MAP_W; i++, k++) {
      var th = (j + 0.5) * Math.PI / MAP_H, ph = i / MAP_W * 2 * Math.PI, s = Math.sin(th);
      v[k] = rough(1.7 * s * Math.cos(ph) + 9, 1.7 * Math.cos(th) + 9, 1.7 * s * Math.sin(ph) + 9, 21, 6);
      order.push(k); total += area(k);
    }
    order.sort(function (a, b) { return v[b] - v[a]; });
    order.forEach(function (cell) { var a = area(cell); rank[cell] = (seen + a / 2) / total; seen += a; });
    return rank;
  }
  function loadEarth() {
    if (globe.asked) return;
    globe.asked = true;
    fetch('/research/hypsographic-curve/earth-rank.bin').then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.arrayBuffer();
    }).then(function (buf) {
      var view = new DataView(buf), rank = new Float32Array(MAP_W * MAP_H);
      for (var i = 0; i < rank.length; i++) rank[i] = view.getUint16(2 * i, true) / 65535;
      maps.earth = rank;
      paintGlobe();
    }).catch(function () { globe.asked = false; });
  }
  function shapeBall() {   // map coordinates of every pixel, for the current tilt
    var size = canvas.width, r = size / 2 - 1, ct = Math.cos(globe.tilt), st = Math.sin(globe.tilt), n = size * size;
    if (!ball || ball.size !== size) {
      ball = { size: size, u: new Float32Array(n), v: new Float32Array(n), shade: new Float32Array(n), img: g2.createImageData(size, size) };
    }
    for (var k = 0; k < n; k++) {
      var x = (k % size + 0.5 - size / 2) / r, y = -(Math.floor(k / size) + 0.5 - size / 2) / r, d = x * x + y * y, edge = Math.sqrt(d);
      var a = clamp((1 - edge) * r + 0.5, 0, 1);
      ball.img.data[4 * k + 3] = a * 255;
      if (!a) { ball.shade[k] = 0; continue; }
      if (d > 0.9999) { x *= 0.9999 / edge; y *= 0.9999 / edge; d = 0.9998; }
      var z = Math.sqrt(1 - d), Y = y * ct + z * st, Z = z * ct - y * st;
      ball.u[k] = (Math.atan2(x, Z) / (2 * Math.PI) + 1.5) * MAP_W;
      ball.v[k] = clamp(Math.acos(clamp(Y, -1, 1)) / Math.PI * MAP_H - 0.5, 0, MAP_H - 1.001);
      ball.shade[k] = 0.58 + 0.42 * z;
    }
  }
  function mix(out, i, a, b, t) { for (var c = 0; c < 3; c++) out[i + c] = a[c] + (b[c] - a[c]) * t; }
  function paintGlobe() {
    var earth = state.terrain === 'earth', map = earth ? maps.earth : (maps.invented || (maps.invented = inventMap()));
    $('globe-say').textContent = earth
      ? L('Real map. Drag to turn.', '真实地图，可拖动旋转。') : L('Invented map with this curve. Drag to turn.', '按这条曲线编出的地图，可拖动旋转。');
    $('spin').textContent = globe.spin ? L('Stop turning', '停止旋转') : L('Turn', '旋转');
    if (!map || !ball) return;
    for (var i = 0; i < 1024; i++) {
      var h = H.heightAt(curve, (i + 0.5) / 1024) - now.sea;
      if (h > 0 || !state.oceans) mix(colours, 3 * i, [222, 199, 158], [116, 62, 26], Math.pow(clamp(h / 7, 0, 1), 0.6));
      else mix(colours, 3 * i, [150, 200, 245], [13, 52, 112], Math.pow(clamp(-h / 7, 0, 1), 0.6));
    }
    var px = ball.img.data, n = ball.size * ball.size, shift = globe.lon / (2 * Math.PI) * MAP_W;
    shift = ((shift % MAP_W) + MAP_W) % MAP_W;
    for (var k = 0; k < n; k++) {
      var s = ball.shade[k];
      if (!s) continue;
      var u = ball.u[k] - 0.5 + shift, v = ball.v[k], u0 = Math.floor(u), v0 = Math.floor(v), fu = u - u0, fv = v - v0;
      var a = u0 % MAP_W, b = (a + 1) % MAP_W, row = v0 * MAP_W;
      var rank = (map[row + a] * (1 - fu) + map[row + b] * fu) * (1 - fv) + (map[row + MAP_W + a] * (1 - fu) + map[row + MAP_W + b] * fu) * fv;
      var c = 3 * Math.min(1023, Math.floor(rank * 1024));
      px[4 * k] = colours[c] * s; px[4 * k + 1] = colours[c + 1] * s; px[4 * k + 2] = colours[c + 2] * s;
    }
    g2.putImageData(ball.img, 0, 0);
  }
  $('spin').addEventListener('click', function () { globe.spin = !globe.spin; paintGlobe(); wake(); });
  var drag = null;
  canvas.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var scale = 2 / canvas.clientWidth;
    globe.lon -= (e.clientX - drag.x) * scale;
    globe.tilt = clamp(globe.tilt + (e.clientY - drag.y) * scale, -1.4, 1.4);
    drag = { x: e.clientX, y: e.clientY };
    shapeBall(); paintGlobe();
  });
  ['pointerup', 'pointercancel'].forEach(function (t) { canvas.addEventListener(t, function () { drag = null; }); });

  // ───────── 3. One change at a time ─────────
  var CASES = [
    { name: ['Reference: even slope, one Earth ocean, Earth’s radius', '参照：均匀斜坡、一个地球海洋、地球半径'] },
    { name: ['Half the water', '水量减半'], oceans: 0.5 },
    { name: ['Smaller planet: 0.7 × the radius', '行星变小：半径 0.7 倍'], radius: 0.7 },
    { name: ['Flatter ground: half the height range', '地形变平：高差减半'], relief: 0.5 },
    { name: ['Different shape: two levels', '换一种形状：高低两级'], terrain: 'levels' }
  ].map(function (c) {
    return { name: c.name, terrain: c.terrain || 'slope', oceans: c.oceans || 1, radius: c.radius || 1, relief: c.relief || 1 };
  });
  function drawCases() {
    $('cases').innerHTML = CASES.map(function (c, i) {
      var r = H.flood(H.scaled(base[c.terrain], c.relief), c.oceans, c.radius);
      return '<tr><td>' + L(c.name[0], c.name[1]) + '</td><td><span class="part">' + L('Spread evenly: ', '均匀铺开：') + '</span>' + km(r.layer) +
        '</td><td><span class="part">' + L('Land: ', '陆地：') + '</span>' + pct(r.land) + '</td><td><span class="part">' + L('Mean depth: ', '平均水深：') + '</span>' + km(r.meanDepth) +
        '</td><td><button type="button" class="hyp-btn" data-case="' + i + '">' + L('Show', '查看') + '</button></td></tr>';
    }).join('');
  }
  $('cases').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    var c = CASES[+b.dataset.case];
    state.terrain = c.terrain; state.oceans = c.oceans; state.radius = c.radius; state.relief = c.relief; state.pouring = false;
    rebuild();
    var top = $('h-pour').getBoundingClientRect().top + window.pageYOffset - 84;
    window.scrollTo({ top: top, behavior: reduce ? 'auto' : 'smooth' });
  });

  // ───────── Animation, resizing, language ─────────
  var running = false, last = 0;
  function wake() { if (!running) { running = true; last = 0; requestAnimationFrame(frame); } }
  function frame(t) {
    var dt = last ? Math.min(0.05, (t - last) / 1000) : 0, busy = false;
    last = t;
    if (sort.t !== sort.goal) {
      sort.t = clamp(sort.t + (sort.goal ? dt : -dt) / 1.2, 0, 1);
      drawSort(); busy = true;
    }
    if (globe.spin && !drag && globe.visible) { globe.lon -= dt * 0.16; busy = true; }
    if (state.pouring) {
      state.oceans = Math.min(MAX_WATER, state.oceans + dt * 0.3);
      if (state.oceans === MAX_WATER) state.pouring = false;
      update(); busy = true;
    } else if (globe.spin && globe.visible) paintGlobe();
    if (busy || (drag && globe.spin)) requestAnimationFrame(frame); else running = false;
  }
  function layout() {
    [tilesPlot, barsPlot, curvePlot, seaPlot, landPlot].forEach(function (p) { p.measure(); });
    var size = Math.round(canvas.clientWidth * Math.min(2, window.devicePixelRatio || 1));
    if (canvas.width !== size || !ball) { canvas.width = canvas.height = size; shapeBall(); }
    drawSort(); update();
  }
  function words() {
    drawCases();
    var d = H.flood(base.earth, 1, 1).meanDepth * 1000;
    Array.prototype.forEach.call(page.querySelectorAll('.js-earth-depth'), function (el) {
      el.textContent = L(Math.round(d).toLocaleString('en-US') + ' m', Math.round(d) + ' m');
    });
  }
  new MutationObserver(function () { words(); layout(); }).observe(html, { attributes: true, attributeFilter: ['data-lang'] });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { globe.visible = es[es.length - 1].isIntersecting; if (globe.visible) wake(); }).observe(canvas);
  }
  var width = 0;
  window.addEventListener('resize', function () { if (page.clientWidth !== width) { width = page.clientWidth; layout(); } });

  width = page.clientWidth;
  newLandscape();
  curve = base.earth;
  loadEarth();
  words(); layout(); wake();
})();
