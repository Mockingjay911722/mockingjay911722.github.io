// User interface of the eigenvalue guide. The mathematics is in eig.js.
(function () {
  'use strict';
  var E = window.Eig;
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var KEYS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)'];
  var SUB = '₀₁₂₃₄₅₆₇₈₉', SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';

  // ───────── Text helpers ─────────
  function $(id) { return document.getElementById(id); }
  function bi(en, zh) { return '<span class="en">' + en + '</span><span class="zh">' + zh + '</span>'; }
  function tbi(en, zh) { return '<tspan class="en">' + en + '</tspan><tspan class="zh">' + zh + '</tspan>'; }
  function digits(n, set) { return String(n).replace(/-/g, set === SUP ? '⁻' : '₋').replace(/\d/g, function (d) { return set[d]; }); }
  function minus(s) { return String(s).replace(/-/g, '−'); }
  function sci(x, d) {
    if (x === 0) return '0';
    var p = x.toExponential(d === undefined ? 1 : d).split('e');
    return minus(p[0]) + ' × 10' + digits(Number(p[1]), SUP);
  }
  function fixed(x, d) { var s = x.toFixed(d); return minus(Number(s) === 0 ? s.replace('-', '') : s); }
  function size(x) { return x === 0 ? '0' : x >= 0.01 && x < 1e4 ? fixed(x, 4) : sci(x); }
  function complex(z, d) { return z.im ? fixed(z.re, d) + ' ± ' + fixed(Math.abs(z.im), d) + 'i' : fixed(z.re, d); }
  function cellText(x, scale, d) {
    var a = Math.abs(x);
    if (a <= 1e-14 * scale) return '0';
    if (a >= 1e5) return minus(x.toExponential(1).replace('e+', 'e'));
    if (a < 0.5 * Math.pow(10, -d)) return minus(x.toExponential(0));
    return fixed(x, Math.max(0, d - Math.max(0, Math.floor(Math.log10(a)))));
  }

  // ───────── Controls ─────────
  function pills(host, items, get, set) {
    host.innerHTML = items.map(function (it) { return '<button type="button" data-id="' + it.id + '">' + it.label + '</button>'; }).join('');
    function update() {
      Array.prototype.forEach.call(host.children, function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-id') === String(get()))); });
    }
    host.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (b) { set(b.getAttribute('data-id')); update(); }
    });
    update();
    return update;
  }
  function sliders(host, items) {
    host.innerHTML = items.map(function (it, i) {
      return '<label><span><span>' + it.label + '</span><output></output></span><input type="range" data-i="' + i + '" min="' + it.min + '" max="' + it.max + '" step="' + it.step + '"></label>';
    }).join('');
    function update() {
      items.forEach(function (it, i) {
        var label = host.children[i];
        label.querySelector('input').value = it.get();
        label.querySelector('output').textContent = fixed(it.get(), it.digits);
      });
    }
    host.addEventListener('input', function (e) { items[e.target.getAttribute('data-i')].set(Number(e.target.value)); update(); });
    update();
    return update;
  }

  // One animation runs at a time. A player steps `get()` towards `last()`.
  var playing = null;
  function stop() {
    if (!playing) return;
    clearTimeout(playing.timer);
    var p = playing;
    playing = null;
    p.label();
  }
  function player(button, o) {
    var p = { timer: 0, label: function () {
      button.innerHTML = playing === p ? '❚❚ ' + bi('Pause', '暂停') : '▶ ' + bi('Play', '播放');
    } };
    function tick() {
      var next = o.get() + o.stride();
      if (next >= o.last()) { o.set(o.last()); if (!o.loop) { stop(); return; } }
      else o.set(next);
      p.timer = setTimeout(function () {
        if (o.loop && o.get() >= o.last()) o.set(0);
        tick();
      }, o.loop && o.get() >= o.last() ? 2500 : o.delay());
    }
    p.start = function () {
      stop();
      if (o.get() >= o.last()) o.set(0);
      playing = p;
      p.label();
      p.timer = setTimeout(tick, 250);
    };
    button.addEventListener('click', function () { if (playing === p) stop(); else p.start(); });
    p.label();
    return p;
  }

  // ───────── Matrix view ─────────
  function heat(x, scale) {
    var a = Math.abs(x);
    return a === 0 || !scale ? 0 : Math.round(55 * Math.max(0, Math.min(1, 1 + Math.log10(a / scale) / 8)));
  }
  /* o: scale, digits, small, blank (no numbers), keys (colour the diagonal), done[i], rest(i, j) */
  function matrix(host, M, o) {
    var n = M.length, grid = host.firstElementChild;
    if (!grid || grid.children.length !== n * n || !grid.classList.contains('eg-mat')) {
      host.innerHTML = '<div class="eg-mat n' + n + (o.small ? ' small' : '') + '" style="grid-template-columns:repeat(' + n + ',minmax(0,1fr))">' +
        new Array(n * n + 1).join('<div class="eg-cell"></div>') + '</div>';
      grid = host.firstElementChild;
    }
    for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) {
      var c = grid.children[i * n + j];
      c.className = 'eg-cell' + (i === j && o.keys ? ' diag' : '') + (i === j && o.done && o.done[i] ? ' done' : '') + (o.rest && o.rest(i, j) ? ' rest' : '');
      c.style.setProperty('--heat', heat(M[i][j], o.scale));
      if (i === j && o.keys) c.style.setProperty('--key', KEYS[i]);
      c.textContent = o.blank ? '' : cellText(M[i][j], o.scale, o.digits);
    }
  }

  // ───────── Charts (inline SVG) ─────────
  function ticks(lo, hi, count) {
    var raw = (hi - lo) / count, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = 10 * mag;
    [1, 2, 5].some(function (m) { if (m * mag >= raw) { step = m * mag; return true; } return false; });
    var out = [];
    for (var t = Math.ceil(lo / step - 1e-9) * step; t <= hi + step * 1e-9; t += step) out.push(Math.abs(t) < step * 1e-9 ? 0 : t);
    return out;
  }
  function decades(lo, hi, count) {
    var step = Math.max(1, Math.ceil((hi - lo) / count)), out = [];
    for (var t = Math.floor(hi); t >= lo; t -= step) out.push(t);
    return out;
  }
  function powerLabel(t) { return t === 0 ? '1' : '10' + digits(t, SUP); }
  /* s: height, x: [lo, hi], y: [lo, hi], xticks, yticks, xfmt, yfmt, xlabel, refs: [{ y, label }],
        series: [{ key, pts, dash, dots, line, label }], cursor, right (label margin), tip(x), snap: [x], pick(x) */
  function chart(host, s) {
    var W = Math.max(240, host.clientWidth), H = s.height || 210;
    var L = 46, R = s.right || 14, T = 10, B = s.xlabel ? 36 : 22;
    var X = function (v) { return L + (v - s.x[0]) / ((s.x[1] - s.x[0]) || 1) * (W - L - R); };
    var Y = function (v) { return T + (s.y[1] - v) / ((s.y[1] - s.y[0]) || 1) * (H - T - B); };
    var h = '', r1 = function (v) { return Math.round(v * 10) / 10; };
    var xt = s.xticks || ticks(s.x[0], s.x[1], W < 420 ? 4 : 7), yt = s.yticks || ticks(s.y[0], s.y[1], 5);
    yt.forEach(function (t) {
      h += '<line class="gridline" x1="' + L + '" x2="' + (W - R) + '" y1="' + r1(Y(t)) + '" y2="' + r1(Y(t)) + '"/>' +
        '<text x="' + (L - 6) + '" y="' + r1(Y(t) + 4) + '" text-anchor="end">' + (s.yfmt || minus)(Math.round(t * 1e9) / 1e9) + '</text>';
    });
    xt.forEach(function (t) {
      h += '<text x="' + r1(X(t)) + '" y="' + (H - B + 15) + '" text-anchor="middle">' + (s.xfmt || minus)(Math.round(t * 1e9) / 1e9) + '</text>';
    });
    h += '<line class="axis" x1="' + L + '" x2="' + (W - R) + '" y1="' + (H - B) + '" y2="' + (H - B) + '"/>';
    if (s.xlabel) h += '<text x="' + (L + (W - L - R) / 2) + '" y="' + (H - 4) + '" text-anchor="middle">' + s.xlabel + '</text>';
    var labels = [];
    (s.refs || []).forEach(function (r) {
      h += '<line class="ref" x1="' + L + '" x2="' + (W - R) + '" y1="' + r1(Y(r.y)) + '" y2="' + r1(Y(r.y)) + '"/>';
      if (r.label) labels.push({ y: Y(r.y), text: r.label });
    });
    s.series.forEach(function (q) {
      var pts = q.pts.filter(function (p) { return p[0] >= s.x[0] - 1e-9 && p[0] <= s.x[1] + 1e-9 && isFinite(p[1]); });
      if (!pts.length) return;
      if (q.line !== false) h += '<path class="line" style="stroke:' + q.key + '"' + (q.dash ? ' stroke-dasharray="' + q.dash + '"' : '') + ' d="M' +
        pts.map(function (p) { return r1(X(p[0])) + ' ' + r1(Y(p[1])); }).join('L') + '"/>';
      if (q.dots) h += pts.map(function (p) { return '<circle class="dot" r="4.5" style="fill:' + q.key + '" cx="' + r1(X(p[0])) + '" cy="' + r1(Y(p[1])) + '"/>'; }).join('');
      if (q.label) labels.push({ y: Y(pts[pts.length - 1][1]), text: q.label, ink: true });
    });
    // End labels: keep at least 13 px between neighbours
    labels.sort(function (a, b) { return a.y - b.y; });
    labels.forEach(function (l, i) { l.at = i ? Math.max(l.y, labels[i - 1].at + 13) : Math.max(l.y, T + 4); });
    for (var i = labels.length - 1, floor = H - B; i >= 0; i--) { labels[i].at = Math.min(labels[i].at, floor); floor = labels[i].at - 13; }
    labels.forEach(function (l) {
      if (Math.abs(l.at - l.y) > 5) h += '<path class="axis" fill="none" d="M' + (W - R + 1) + ' ' + r1(l.y) + 'L' + (W - R + 7) + ' ' + r1(l.at) + '"/>';
      h += '<text' + (l.ink ? ' class="ink"' : '') + ' x="' + (W - R + 9) + '" y="' + r1(l.at + 4) + '">' + l.text + '</text>';
    });
    if (s.cursor !== undefined && s.cursor >= s.x[0] && s.cursor <= s.x[1]) {
      h += '<line class="cursor" x1="' + r1(X(s.cursor)) + '" x2="' + r1(X(s.cursor)) + '" y1="' + T + '" y2="' + (H - B) + '"/>';
      s.series.forEach(function (q) {
        q.pts.forEach(function (p) {
          if (p[0] === s.cursor && !q.dots && isFinite(p[1])) h += '<circle class="dot" r="5" style="fill:' + q.key + '" cx="' + r1(X(p[0])) + '" cy="' + r1(Y(p[1])) + '"/>';
        });
      });
    }
    host.classList.add('eg-chart');
    host.classList.toggle('pick', !!s.pick);
    host.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" height="' + H + '" aria-hidden="true">' + h + '<line class="hover" y1="' + T + '" y2="' + (H - B) + '" visibility="hidden"/></svg><div class="eg-tip" hidden></div>';
    var svg = host.firstChild, line = svg.lastChild, tip = host.lastChild;
    function nearest(e) {
      var box = svg.getBoundingClientRect(), v = s.x[0] + ((e.clientX - box.left) * W / box.width - L) / (W - L - R) * (s.x[1] - s.x[0]);
      var best = null;
      s.snap.forEach(function (x) { if (x >= s.x[0] && x <= s.x[1] && (best === null || Math.abs(x - v) < Math.abs(best - v))) best = x; });
      return best;
    }
    if (!s.snap || !s.snap.length) return;
    svg.onpointermove = function (e) {
      var x = nearest(e);
      if (x === null) return;
      line.setAttribute('x1', X(x)); line.setAttribute('x2', X(x)); line.setAttribute('visibility', 'visible');
      tip.hidden = false;
      tip.innerHTML = s.tip(x);
      var px = X(x) / W * svg.getBoundingClientRect().width, w = tip.offsetWidth;
      tip.style.left = Math.max(0, px + 12 + w > host.clientWidth ? px - w - 12 : px + 12) + 'px';
    };
    svg.onpointerleave = function () { tip.hidden = true; line.setAttribute('visibility', 'hidden'); };
    if (s.pick) svg.onclick = function (e) { var x = nearest(e); if (x !== null) s.pick(x); };
  }
  function tipRow(key, name, value) { return '<div><i class="eg-key" style="--k:' + key + '"></i>' + name + ' <b>' + value + '</b></div>'; }
  function legend(host, items) {
    host.innerHTML = items.map(function (i) { return '<span><i class="eg-key ' + (i.kind || '') + '" style="--k:' + i.key + '"></i>' + i.label + '</span>'; }).join('');
  }
  function range(n) { var a = []; for (var i = 0; i < n; i++) a.push(i); return a; }
  function clampLog(x) { return Math.log10(Math.max(x, 1e-16)); }

  // ═════════ 0 · Start ═════════
  var TOEPLITZ = [[2, -1, 0, 0, 0], [-1, 2, -1, 0, 0], [0, -1, 2, -1, 0], [0, 0, -1, 2, -1], [0, 0, 0, -1, 2]];
  var hero = { run: E.qrIteration(TOEPLITZ, { shift: 'none' }), k: 0 };
  function renderHero() {
    var step = hero.run.steps[hero.k];
    matrix($('hero-matrix'), step.A, { scale: 4, digits: 3, keys: true });
    $('hero-cap').innerHTML = bi('Step ' + hero.k + '. The exact eigenvalues are 3.732, 3, 2, 1 and 0.268.', '第 ' + hero.k + ' 步。精确特征值是 3.732、3、2、1 和 0.268。');
  }
  var heroPlayer = player($('hero-play'), {
    get: function () { return hero.k; }, set: function (k) { hero.k = k; renderHero(); },
    last: function () { return 60; }, stride: function () { return hero.k < 24 ? 1 : 3; }, delay: function () { return 380; }, loop: true
  });

  // ═════════ 1 · Eigenvectors ═════════
  var V = { a: 3, b: 0.8, c: 2, angle: 1.75, method: 'power', mu: 1, trail: [], shifts: [] };
  function vecEig() {
    var e = E.eig2(V.a, V.b, V.b, V.c), first = 0.5 * Math.atan2(2 * V.b, V.a - V.c);
    return [{ value: e[0].re, angle: first }, { value: e[1].re, angle: first + Math.PI / 2 }];
  }
  function apply(t) { var x = Math.cos(t), y = Math.sin(t); return [V.a * x + V.b * y, V.b * x + V.c * y]; }
  function quotient(t) { var p = apply(t); return p[0] * Math.cos(t) + p[1] * Math.sin(t); }
  function lineAngle(s, t) { var d = Math.abs(s - t) % Math.PI; return Math.min(d, Math.PI - d); }
  function closest(t) { var e = vecEig(); return lineAngle(t, e[0].angle) <= lineAngle(t, e[1].angle) ? e[0] : e[1]; }
  function vecRestart() { V.trail = [V.angle]; V.shifts = []; }
  function vecStep() {
    var x = Math.cos(V.angle), y = Math.sin(V.angle), p;
    if (V.method === 'power') { p = apply(V.angle); V.shifts.push(0); }
    else {
      var mu = V.method === 'inverse' ? V.mu : quotient(V.angle);
      var a = V.a - mu, c = V.c - mu, det = a * c - V.b * V.b, scale = Math.abs(V.a) + Math.abs(V.b) + Math.abs(V.c) + 1;
      if (Math.abs(det) < 1e-15 * scale * scale) { a += 1e-14 * scale; c += 1e-14 * scale; det = a * c - V.b * V.b || 1e-300; }
      p = [(c * x - V.b * y) / det, (a * y - V.b * x) / det];
      V.shifts.push(mu);
    }
    if (Math.hypot(p[0], p[1]) > 0) V.angle = Math.atan2(p[1], p[0]);
    V.trail.push(V.angle);
  }
  function renderVec() {
    var ev = vecEig(), p = apply(V.angle), x = Math.cos(V.angle), y = Math.sin(V.angle);
    var reach = Math.max(1.3, 1.12 * Math.max(Math.abs(ev[0].value), Math.abs(ev[1].value))), k = 200 / reach;
    var arrow = function (vx, vy, key) {
      var len = Math.hypot(vx, vy) * k, s = '';
      if (len < 2) return '<circle r="4" style="fill:' + key + '"/>';
      var ux = vx * k / len, uy = -vy * k / len, head = Math.min(12, len * 0.5), ex = vx * k, ey = -vy * k;
      s += '<line x2="' + (ex - ux * head) + '" y2="' + (ey - uy * head) + '" style="stroke:' + key + '" stroke-width="3.5"/>';
      return s + '<path style="fill:' + key + '" d="M' + ex + ' ' + ey + 'L' + (ex - ux * head - uy * 6) + ' ' + (ey - uy * head + ux * 6) + 'L' + (ex - ux * head + uy * 6) + ' ' + (ey - uy * head - ux * 6) + 'Z"/>';
    };
    var h = '<line x1="-210" x2="210" stroke="var(--grid)"/><line y1="-210" y2="210" stroke="var(--grid)"/>';
    ev.forEach(function (e) {
      var cx = 208 * Math.cos(e.angle), cy = -208 * Math.sin(e.angle);
      h += '<line x1="' + -cx + '" y1="' + -cy + '" x2="' + cx + '" y2="' + cy + '" style="stroke:var(--s3)" stroke-width="2" stroke-dasharray="7 5"/>';
    });
    h += '<path fill="none" stroke="var(--muted)" stroke-opacity=".55" stroke-width="1.5" d="M' + range(73).map(function (i) {
      var q = apply(i * Math.PI / 36); return (q[0] * k).toFixed(1) + ' ' + (-q[1] * k).toFixed(1);
    }).join('L') + '"/><circle r="' + k + '" fill="none" stroke="var(--muted)" stroke-width="1.5"/>';
    V.trail.slice(-12).forEach(function (t) { h += '<circle r="3.5" style="fill:var(--s1)" fill-opacity=".45" cx="' + k * Math.cos(t) + '" cy="' + -k * Math.sin(t) + '"/>'; });
    h += arrow(p[0], p[1], 'var(--s2)') + arrow(x, y, 'var(--s1)');
    h += '<g role="slider" tabindex="0" aria-label="x angle / x 的角度" aria-valuemin="0" aria-valuemax="360" aria-valuenow="' + Math.round((V.angle * 180 / Math.PI + 360) % 360) +
      '"><circle r="13" cx="' + k * x + '" cy="' + -k * y + '" style="fill:var(--s1)" fill-opacity=".25" stroke="var(--s1)" stroke-width="1.5"/></g>';
    var svg = $('vec-plane').querySelector('svg'), focused = svg.contains(document.activeElement);
    svg.innerHTML = h;
    if (focused) svg.querySelector('[role=slider]').focus();

    var near = closest(V.angle), off = lineAngle(V.angle, near.angle) * 180 / Math.PI, r = quotient(V.angle), n = V.trail.length - 1;
    $('vec-read').innerHTML = bi('Step', '第') + ' ' + n + bi('', ' 步') + (V.method === 'rqi' && n ? ' · μ = ' + fixed(V.shifts[n - 1], 6) : '') +
      '<br>r(x) = ' + fixed(r, 10) + '<br>λ₁ = ' + fixed(ev[0].value, 10) + '<br>λ₂ = ' + fixed(ev[1].value, 10) +
      '<br>' + bi('angle to the closest eigenvector', '与最近特征向量的夹角') + ' = ' + (off < 1e-9 ? '&lt; 10⁻⁹' : off < 0.01 ? sci(off) : fixed(off, 2)) + '°';
    var lo = ev[1].value, hi = ev[0].value, pad = Math.max(0.3, (hi - lo) * 0.12), deg = ((V.angle * 180 / Math.PI) % 180 + 180) % 180;
    var curve = range(91).map(function (i) { return [i * 2, quotient(i * Math.PI / 90)]; });
    chart($('vec-rayleigh'), {
      height: 170, right: 78, x: [0, 180], y: [lo - pad, hi + pad], xticks: [0, 45, 90, 135, 180], xfmt: function (t) { return t + '°'; },
      refs: [{ y: hi, label: 'λ₁ = ' + fixed(hi, 3) }, { y: lo, label: 'λ₂ = ' + fixed(lo, 3) }],
      series: [{ key: 'var(--s1)', pts: curve }, { key: 'var(--s1)', pts: [[deg, r]], line: false, dots: true }],
      snap: curve.map(function (q) { return q[0]; }),
      tip: function (t) { return t + '°: r(x) = <b>' + fixed(quotient(t * Math.PI / 180), 4) + '</b>'; },
      pick: function (t) { V.angle = t * Math.PI / 180; vecRestart(); renderVec(); }
    });
    var ang = V.trail.map(function (t, i) { return [i, clampLog(lineAngle(t, closest(t).angle) * 180 / Math.PI)]; });
    var floor = Math.max(-16, Math.min(-4, Math.floor(Math.min.apply(null, ang.map(function (q) { return q[1]; })))));
    chart($('vec-angle'), {
      height: 170, x: [0, Math.max(10, n)], y: [floor, 2], yticks: decades(floor, 1, 5), yfmt: function (t) { return powerLabel(t) + '°'; },
      xlabel: tbi('steps', '步数'), series: [{ key: 'var(--s1)', pts: ang, dots: ang.length < 30 }], snap: range(n + 1),
      tip: function (i) { return bi('Step ' + i, '第 ' + i + ' 步') + ': <b>' + size(Math.pow(10, ang[i][1])) + '°</b>'; }
    });
    var ratio = Math.min(Math.abs(hi), Math.abs(lo)) / (Math.max(Math.abs(hi), Math.abs(lo)) || 1);
    var dist = [Math.abs(hi - V.mu), Math.abs(lo - V.mu)], inv = Math.min(dist[0], dist[1]) / (Math.max(dist[0], dist[1]) || 1);
    $('vec-explain').innerHTML = {
      power: bi('x ← Ax, then scale back to length 1. Expected shrink factor per step: |λ| ratio = ' + fixed(ratio, 3) + '.', 'x ← Ax，再缩放回长度 1。预计每步的缩小倍数是两个 |λ| 之比 ' + fixed(ratio, 3) + '。'),
      inverse: bi('x ← (A − μI)⁻¹x. Aims at the eigenvalue closest to μ. Expected factor per step: ' + fixed(inv, 3) + '.', 'x ← (A − μI)⁻¹x，瞄准离 μ 最近的特征值。预计每步的倍数是 ' + fixed(inv, 3) + '。'),
      rqi: bi('As inverse iteration, but μ = r(x) is updated every step. Which eigenvector it finds depends on the start.', '和反迭代一样，但每步都把 μ 更新为 r(x)。最后到达哪个特征向量，取决于起点。')
    }[V.method];
  }
  (function () {
    var plane = $('vec-plane');
    plane.innerHTML = '<svg viewBox="-215 -215 430 430"></svg>';
    var svg = plane.firstChild, held = false;
    function drag(e) {
      var b = svg.getBoundingClientRect();
      V.angle = Math.atan2(-(e.clientY - b.top - b.height / 2), e.clientX - b.left - b.width / 2);
      vecRestart(); renderVec();
    }
    svg.addEventListener('pointerdown', function (e) { held = true; svg.setPointerCapture(e.pointerId); drag(e); });
    svg.addEventListener('pointermove', function (e) { if (held) drag(e); });
    ['pointerup', 'pointercancel'].forEach(function (t) { svg.addEventListener(t, function () { held = false; }); });
    svg.addEventListener('keydown', function (e) {
      var d = { ArrowLeft: 1, ArrowUp: 1, ArrowRight: -1, ArrowDown: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      V.angle += d * Math.PI / 90; vecRestart(); renderVec();
    });
    legend($('vec-legend'), [
      { key: 'var(--s1)', label: 'x' }, { key: 'var(--s2)', label: 'Ax' },
      { key: 'var(--s3)', kind: 'dash', label: bi('eigenvector directions', '特征向量方向') },
      { key: 'var(--muted)', label: bi('unit circle and its image under A', '单位圆和它在 A 作用下的像') }
    ]);
    function entry(name, label, lo, hi) {
      return { label: label, min: lo, max: hi, step: 0.1, digits: 1, get: function () { return V[name]; }, set: function (x) { V[name] = x; vecRestart(); renderVec(); } };
    }
    sliders($('vec-sliders'), [entry('a', 'A₁₁', -4, 4), entry('b', 'A₁₂ = A₂₁', -3, 3), entry('c', 'A₂₂', -4, 4)]);
    sliders($('vec-mu'), [entry('mu', bi('Shift μ', '位移 μ'), -5, 5)]);
    $('vec-mu').className = 'eg-sliders';
    $('vec-mu').hidden = true;
    pills($('vec-methods'), [
      { id: 'power', label: bi('Power', '幂迭代') }, { id: 'inverse', label: bi('Inverse', '反迭代') }, { id: 'rqi', label: bi('Rayleigh quotient', 'Rayleigh 商') }
    ], function () { return V.method; }, function (m) { V.method = m; $('vec-mu').hidden = m !== 'inverse'; V.angle = 1.75; vecRestart(); renderVec(); });
    $('vec-step').onclick = function () { vecStep(); renderVec(); };
    $('vec-run').onclick = function () { for (var i = 0; i < 10; i++) vecStep(); renderVec(); };
    $('vec-reset').onclick = function () { V.angle = Math.random() * 2 * Math.PI; vecRestart(); renderVec(); };
    vecRestart();
  })();

  // ═════════ 2 · QR iteration ═════════
  var PRESETS = [
    { id: 'gentle', label: bi('Gentle 3 × 3', '温和的 3 × 3'), A: [[4, 1, 0], [1, 3, 1], [0, 1, 2]], note: bi('Three well separated eigenvalues.', '三个特征值分得很开。') },
    { id: 'close', label: bi('Close pair', '靠近的一对'), A: [[5, 0.2, 0], [0.2, 5, 1], [0, 1, 2]], note: bi('Two eigenvalues are close, so plain QR iteration is slow. Compare the shifts.', '有两个特征值很接近，所以不带位移的 QR 迭代很慢。比较一下加位移的效果。') },
    { id: 'chain', label: '−1, 2, −1', A: TOEPLITZ, note: bi('The matrix of a second derivative on a grid, as in module 4. It can trap the Rayleigh quotient shift.', '网格上二阶导数的矩阵，第 4 部分会用到。它会让 Rayleigh 商位移卡住。') },
    { id: 'full', label: bi('Full 4 × 4', '满的 4 × 4'), A: [[4, 1, -1, 2], [1, 3, 0, 1], [-1, 0, 2, 1], [2, 1, 1, -1]], note: bi('No zeros. Switch the Hessenberg form on and off to see the difference.', '没有零元素。开关 Hessenberg 形式，看看区别。') },
    { id: 'stuck', label: bi('Stuck', '卡住'), A: [[0, 1], [1, 0]], note: bi('The eigenvalues are 1 and −1, equally large. Without a shift nothing ever changes.', '特征值是 1 和 −1，大小相同。没有位移时矩阵永远不变。') },
    { id: 'complex', label: bi('Complex pair', '复数对'), A: [[1, -2, 1], [2, 1, 1], [1, 0, 4]], note: bi('Not symmetric: one real eigenvalue and one complex pair. A 2 × 2 block stays.', '不对称：一个实特征值和一对复特征值，会留下一个 2 × 2 块。') }
  ];
  var Q = { A: null, preset: 'gentle', shift: 'none', hess: true, sym: true, k: 0, speed: 'normal', run: null, ref: null };
  var presetUpdates = [], updateSize, qrPlayer;

  function name(i, j) { return 'a' + digits(i + 1, SUB) + digits(j + 1, SUB); }
  // Which diagonal positions already show a final eigenvalue (alone or in a complex 2x2 block)?
  function settled(A, tol) {
    var done = [];
    E.readOff(A).forEach(function (b) {
      var end = b.at + b.size, ok = (b.at === 0 || E.corner(A, b.at) <= tol) && (end === A.length || E.corner(A, end) <= tol);
      for (var i = b.at; i < end; i++) done[i] = ok;
    });
    return done;
  }
  function compute() {
    stop();
    Q.run = E.qrIteration(Q.A, { shift: Q.shift, hessenberg: Q.hess });
    Q.ref = E.eigenvalues(Q.A);
    Q.k = 0;
    $('qr-k').max = Q.run.steps.length - 1;
  }
  function setMatrix(A, preset) {
    Q.A = A.map(function (r) { return r.slice(); });
    Q.preset = preset || '';
    Q.sym = E.isSymmetric(A);
    $('qr-sym').checked = Q.sym;
    editor();
    changed();
  }
  function changed() {
    presetUpdates.forEach(function (f) { f(); });
    updateSize();
    var p = PRESETS.filter(function (x) { return x.id === Q.preset; })[0];
    $('qr-preset-note').innerHTML = p ? p.note : bi('Your own matrix.', '你自己的矩阵。');
    $('qr-error').hidden = true;
    compute();
    race = null;
    render();
  }
  function editor() {
    var n = Q.A.length;
    $('qr-editor').innerHTML = '<div class="eg-mat n' + n + '" style="grid-template-columns:repeat(' + n + ',minmax(0,1fr))">' + Q.A.map(function (r, i) {
      return r.map(function (x, j) {
        return '<input type="text" autocomplete="off" spellcheck="false" data-i="' + i + '" data-j="' + j + '" aria-label="' + (i + 1) + ', ' + (j + 1) + '" value="' + Number(x.toPrecision(6)) + '">';
      }).join('');
    }).join('') + '</div>';
  }
  function parse(text) {
    var t = text.trim().replace(/[−–]/g, '-').replace(',', '.'), f = t.split('/');
    var number = function (s) { return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s.trim()) ? Number(s) : NaN; };
    var x = f.length === 2 ? number(f[0]) / number(f[1]) : f.length === 1 ? number(t) : NaN;
    return isFinite(x) && Math.abs(x) <= 1e6 ? x : NaN;
  }
  $('qr-editor').addEventListener('input', function (e) {
    var i = Number(e.target.getAttribute('data-i')), j = Number(e.target.getAttribute('data-j')), cells = $('qr-editor').querySelectorAll('input'), n = Q.A.length, bad = false;
    if (Q.sym && i !== j) cells[j * n + i].value = e.target.value;
    var A = Q.A.map(function (r, a) { return r.map(function (_, b) {
      var c = cells[a * n + b], x = parse(c.value);
      c.setAttribute('aria-invalid', String(isNaN(x)));
      if (isNaN(x)) bad = true;
      return x;
    }); });
    if (bad) {
      stop();
      $('qr-error').innerHTML = bi('Please fill every cell with a number up to 10⁶ in size, such as −2, 0.5 or 1/3. The pictures still show the last complete matrix.', '请在每一格填入绝对值不超过 10⁶ 的数，例如 −2、0.5 或 1/3。图中仍是上一个完整的矩阵。');
      $('qr-error').hidden = false;
      return;
    }
    Q.A = A; Q.preset = '';
    changed();
  });
  $('qr-sym').onchange = function () {
    Q.sym = this.checked;
    if (!Q.sym || E.isSymmetric(Q.A)) return;
    setMatrix(Q.A.map(function (r, i) { return r.map(function (x, j) { return i > j ? Q.A[j][i] : x; }); }));
  };
  $('qr-random').onclick = function () {
    var n = Q.A.length, sym = $('qr-sym').checked, A = range(n).map(function () { return range(n).map(function () { return Math.floor(Math.random() * 11) - 5; }); });
    if (sym) A = A.map(function (r, i) { return r.map(function (x, j) { return i > j ? A[j][i] : x; }); });
    setMatrix(A);
    $('qr-sym').checked = Q.sym = sym;
  };
  $('qr-hess').onchange = function () { Q.hess = this.checked; compute(); render(); };

  function setStep(k) { Q.k = Math.max(0, Math.min(Q.run.steps.length - 1, k)); renderQR(); }
  function renderQR() {
    var run = Q.run, last = run.steps.length - 1, k = Q.k, step = run.steps[k], A = step.A, n = A.length, scale = Math.max.apply(null, [].concat.apply([], Q.A).map(Math.abs)) || 1;
    var done = settled(A, run.tol), shifted = Q.shift !== 'none';
    matrix($('qr-matrix'), A, { scale: scale, digits: n > 3 ? 3 : 4, keys: true, done: done });
    $('qr-k').value = k;
    $('qr-title').innerHTML = k ? bi('After step ' + k + ' of ' + last, '第 ' + k + ' 步之后（共 ' + last + ' 步）') : Q.hess && n > 2 ? bi('Start (Hessenberg form)', '起点（Hessenberg 形式）') : bi('Start', '起点');
    $('qr-status').innerHTML = k < last ? done.filter(Boolean).length + ' / ' + n + ' ' + bi('eigenvalues found', '个特征值已求出') :
      { converged: '✓ ' + bi('converged', '已收敛'), stuck: '⚠ ' + bi('stuck', '卡住了'), limit: '⚠ ' + bi('stopped, not converged', '已停止，未收敛') }[run.status];
    $('qr-back').disabled = k === 0;
    $('qr-next').disabled = $('qr-end').disabled = k === last;

    var text;
    if (last === 0) text = bi('Nothing to do: the eigenvalues can already be read off this matrix.', '不用迭代：这个矩阵的特征值已经可以直接读出。');
    else if (k === last && run.status === 'stuck') text = Q.shift === 'none'
      ? bi('The matrix no longer changes, but it is not triangular. Different eigenvalues have the same size |λ|, so plain QR iteration cannot tell them apart. Switch to the Wilkinson shift.', '矩阵不再变化，但它不是三角矩阵。有不同的特征值大小 |λ| 相同，不带位移的 QR 迭代分不开它们。换成 Wilkinson 位移试试。')
      : bi('The matrix no longer changes, but it is not finished: this shift lies exactly halfway between two eigenvalues, or cannot reach a complex pair. Switch to the Wilkinson shift.', '矩阵不再变化，但还没有完成：这个位移正好落在两个特征值中间，或者无法到达复数对。换成 Wilkinson 位移试试。');
    else if (k === last && run.status === 'limit') text = bi('Not finished after ' + run.work + ' steps. Two eigenvalues are nearly the same size, or the last ones are a complex pair that this shift cannot reach.', run.work + ' 步后仍未完成：有两个特征值大小几乎相同，或者剩下的是这种位移无法到达的复数对。');
    else if (k === 0) text = bi('Press play. Colour shows size on a log scale.', '点播放开始。颜色按对数表示大小。');
    else if (step.kind === 'double') text = bi('Double step with the complex conjugate pair μ = ' + complex(step.pair[0], 4) + '.', '双位移步，使用共轭复数对 μ = ' + complex(step.pair[0], 4) + '。');
    else if (step.kind === 'exceptional') text = bi('Rescue step: ten steps without progress, so one unusual shift μ = ' + fixed(step.mu, 4) + ' is used to break the cycle.', '救援步：十步没有进展，所以用一次特殊的位移 μ = ' + fixed(step.mu, 4) + ' 打破循环。');
    else if (shifted) text = bi('Shift μ = ' + fixed(step.mu, 6) + ' on the active ' + step.size + ' × ' + step.size + ' block.', '在当前 ' + step.size + ' × ' + step.size + ' 块上使用位移 μ = ' + fixed(step.mu, 6) + '。');
    else text = bi('Plain step: A = QR, next A = RQ.', '普通步：A = QR，下一个 A = RQ。');
    if (shifted && k && step.active === 0) text += ' <b>' + bi('That was the last eigenvalue.', '最后的特征值也求出了。') + '</b>';
    else if (shifted && k && step.active < run.steps[k - 1].active) {
      text += ' <b>' + bi('An eigenvalue is finished; the active block shrinks to ' + step.active + ' × ' + step.active + '.', '有特征值求出了，当前块缩小为 ' + step.active + ' × ' + step.active + '。') + '</b>';
    }
    $('qr-explain').innerHTML = text;

    micro(step, k ? run.steps[k - 1].A : null, scale);

    // Charts
    var ks = range(last + 1), diag = range(n).map(function (i) { return run.steps.map(function (s, t) { return [t, s.A[i][i]]; }); });
    var all = [].concat.apply([], diag).map(function (p) { return p[1]; }).concat(Q.ref.map(function (z) { return z.re; }));
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all), pad = (hi - lo || 1) * 0.08;
    chart($('qr-diag'), {
      height: 230, right: 42, x: [0, Math.max(1, last)], y: [lo - pad, hi + pad], xlabel: tbi('step', '步数'), cursor: k, snap: ks, pick: function (t) { stop(); setStep(t); },
      refs: Q.ref.filter(function (z) { return z.im >= 0; }).map(function (z) { return { y: z.re }; }),
      series: diag.map(function (p, i) { return { key: KEYS[i], pts: p, label: name(i, i) }; }),
      tip: function (t) { return bi('Step ' + t, '第 ' + t + ' 步') + diag.map(function (p, i) { return tipRow(KEYS[i], name(i, i), fixed(p[t][1], 5)); }).join(''); }
    });
    var sub = range(n - 1).map(function (i) { return run.steps.map(function (s, t) { return [t, clampLog(Math.abs(s.A[i + 1][i]) / scale)]; }); });
    chart($('qr-sub'), {
      height: 230, right: 42, x: [0, Math.max(1, last)], y: [-16.4, 1], yticks: [0, -4, -8, -12, -16], yfmt: powerLabel, xlabel: tbi('step', '步数'), cursor: k, snap: ks, pick: function (t) { stop(); setStep(t); },
      series: sub.map(function (p, i) { return { key: KEYS[i], pts: p, label: name(i + 1, i) }; }),
      tip: function (t) { return bi('Step ' + t, '第 ' + t + ' 步') + sub.map(function (p, i) { return tipRow(KEYS[i], '|' + name(i + 1, i) + '|', size(Math.abs(run.steps[t].A[i + 1][i]))); }).join(''); }
    });

    // Tables
    var left = Q.ref.filter(function (z) { return z.im >= 0; });
    $('qr-values').innerHTML = '<tr><th>' + bi('Position', '位置') + '</th><th>' + bi('Reads', '读数') + '</th><th>' + bi('Eigenvalue', '特征值') + '</th><th>' + bi('Difference', '相差') + '</th></tr>' +
      E.readOff(A).map(function (b) {
        var z = b.values[0], best = null;
        left.forEach(function (r) { if (best === null || Math.hypot(r.re - z.re, r.im - z.im) < Math.hypot(best.re - z.re, best.im - z.im)) best = r; });
        left = left.filter(function (r) { return r !== best; });
        var d = best && Math.hypot(best.re - z.re, best.im - z.im);
        return '<tr><td>' + (b.size === 2 ? bi('block ', '块 ') + (b.at + 1) + '–' + (b.at + 2) : name(b.at, b.at)) + (done[b.at] ? ' ✓' : '') + '</td><td>' + complex(z, 6) + '</td><td>' +
          (best ? complex(best, 6) : '–') + '</td><td>' + (best ? (d <= 1e-13 * scale ? '&lt; ' + sci(1e-13 * scale, 0) : sci(d)) : '–') + '</td></tr>';
      }).join('');
    $('qr-rates').innerHTML = '<tr><th>' + bi('Entry', '元素') + '</th><th>' + bi('Size now', '当前大小') + '</th><th>' + bi('Last step: ×', '上一步：×') + '</th>' + (shifted ? '' : '<th>' + bi('Theory: ×', '理论：×') + '</th>') + '</tr>' +
      range(n - 1).map(function (i) {
        var now = Math.abs(A[i + 1][i]), old = k ? Math.abs(run.steps[k - 1].A[i + 1][i]) : 0, big = E.modulus(Q.ref[i]), small = E.modulus(Q.ref[i + 1]);
        return '<tr><td>|' + name(i + 1, i) + '|</td><td>' + size(now) + '</td><td>' + (old > 1e-15 * scale ? size(now / old) : '–') + '</td>' + (shifted ? '' : '<td>' + (big ? fixed(small / big, 4) : '–') + '</td>') + '</tr>';
      }).join('');
    $('qr-rates-note').innerHTML = shifted
      ? bi('With a shift, the last active entry falls faster and faster: the factor itself gets smaller every step.', '有位移时，当前最后一个元素越缩越快：倍数本身每步都在变小。')
      : bi('Theory: with |λ₁| ≥ |λ₂| ≥ …, entry a₍ᵢ₊₁₎ᵢ shrinks by |λᵢ₊₁ / λᵢ| per step in the long run. A factor of 1 means it never disappears: a complex pair, or two eigenvalues of equal size.', '理论：设 |λ₁| ≥ |λ₂| ≥ …，步数足够多后，a₍ᵢ₊₁₎ᵢ 每步乘以 |λᵢ₊₁ / λᵢ|。倍数为 1 表示它不会消失：复数对，或两个大小相同的特征值。');
  }
  function micro(step, before, scale) {
    var host = $('qr-micro');
    if (!before) {
      host.className = 'eg-micro';
      host.innerHTML = '<p class="eg-cap wide">' + bi('Take a step to see its factors Q and R here.', '走一步，这里就会显示它的因子 Q 和 R。') + '</p>';
      return;
    }
    var m = step.size, mu = step.kind === 'double' ? null : step.mu, d = m > 3 ? 2 : 3;
    var B = before.slice(0, m).map(function (r, i) { return r.slice(0, m).map(function (x, j) { return i === j && mu ? x - mu : x; }); });
    var C = step.A.slice(0, m).map(function (r) { return r.slice(0, m); });
    var parts = step.kind === 'double' ? [
      ['A', bi('before the step', '这一步之前'), B], ['Q', bi('orthogonal, from (A − μI)(A − μ*I) = QR', '正交，来自 (A − μI)(A − μ*I) = QR'), step.Q],
      ['R', bi('upper triangular', '上三角'), step.R], [bi('next A = QᵀAQ', '下一个 A = QᵀAQ'), bi('same eigenvalues', '特征值不变'), C]
    ] : [
      [mu ? 'A − μI' : 'A', bi('before the step', '这一步之前'), B], ['= Q', bi('orthogonal: columns are perpendicular', '正交：各列互相垂直'), step.Q],
      ['× R', bi('upper triangular', '上三角'), step.R], [mu ? bi('next A = RQ + μI', '下一个 A = RQ + μI') : bi('next A = RQ', '下一个 A = RQ'), bi('same eigenvalues', '特征值不变'), C]
    ];
    if (host.children.length !== 4) host.innerHTML = new Array(5).join('<div><b></b><div></div><p class="eg-cap"></p></div>');
    host.className = 'eg-micro n' + m;
    parts.forEach(function (p, i) {
      var c = host.children[i];
      c.children[0].innerHTML = p[0];
      matrix(c.children[1], p[2], { scale: i === 1 ? 1 : i === 2 && step.kind === 'double' ? E.norm(step.R) : scale, digits: d, small: true });
      c.children[2].innerHTML = p[1];
    });
  }
  qrPlayer = player($('qr-play'), {
    get: function () { return Q.k; }, set: setStep, last: function () { return Q.run.steps.length - 1; },
    stride: function () { return Q.speed === 'fast' ? Math.max(1, Math.ceil(Q.run.steps.length / 80)) : 1; },
    delay: function () { return { slow: 1300, normal: 420, fast: 70 }[Q.speed]; }
  });
  $('qr-back').onclick = function () { stop(); setStep(Q.k - 1); };
  $('qr-next').onclick = function () { stop(); setStep(Q.k + 1); };
  $('qr-end').onclick = function () { stop(); setStep(Infinity); };
  $('qr-k').oninput = function () { stop(); setStep(Number(this.value)); };
  pills($('qr-speed'), [{ id: 'slow', label: bi('Slow', '慢') }, { id: 'normal', label: bi('Normal', '中') }, { id: 'fast', label: bi('Fast', '快') }], function () { return Q.speed; }, function (s) { Q.speed = s; });
  pills($('qr-shift'), [{ id: 'none', label: bi('None', '无') }, { id: 'rayleigh', label: bi('Rayleigh quotient', 'Rayleigh 商') }, { id: 'wilkinson', label: 'Wilkinson' }],
    function () { return Q.shift; }, function (s) { Q.shift = s; compute(); render(); });
  updateSize = pills($('qr-size'), [2, 3, 4, 5].map(function (n) { return { id: n, label: n + ' × ' + n }; }), function () { return Q.A ? Q.A.length : 3; }, function (n) {
    n = Number(n);
    var sym = $('qr-sym').checked;
    setMatrix(range(n).map(function (i) { return range(n).map(function (j) { return i < Q.A.length && j < Q.A.length ? Q.A[i][j] : i === j ? i + 2 : Math.abs(i - j) === 1 ? 1 : 0; }); }));
    if (!sym) $('qr-sym').checked = Q.sym = false;
  });
  ['qr-presets', 'race-presets'].forEach(function (id) {
    presetUpdates.push(pills($(id), PRESETS, function () { return Q.preset; }, function (p) {
      setMatrix(PRESETS.filter(function (x) { return x.id === p; })[0].A, p);
    }));
  });

  // ═════════ 3 · Shifts ═════════
  var STRATEGIES = [
    { id: 'none', key: 'var(--s1)', label: bi('No shift', '无位移') },
    { id: 'rayleigh', key: 'var(--s2)', label: bi('Rayleigh quotient shift', 'Rayleigh 商位移') },
    { id: 'wilkinson', key: 'var(--s3)', label: bi('Wilkinson shift', 'Wilkinson 位移') }
  ];
  var race = null, raceState = { k: 0, zoom: 'first' };
  function remaining(A) { return E.readOff(A).reduce(function (m, b) { return b.at ? Math.max(m, E.corner(A, b.at)) : m; }, 0); }
  function raceRuns() {
    if (race) return race;
    race = STRATEGIES.map(function (s) { return E.qrIteration(Q.A, { shift: s.id, hessenberg: true }); });
    raceState.k = 0;
    $('race-k').max = raceLast();
    return race;
  }
  function raceLast() { return Math.max(1, race.reduce(function (m, r) { return Math.max(m, r.work); }, 0)); }
  function at(run, work) {
    var i = run.steps.length - 1;
    while (i > 0 && run.steps[i].work > work) i--;
    return i;
  }
  function renderRace() {
    var runs = raceRuns(), k = raceState.k, last = raceLast(), n = Q.A.length, scale = Math.max.apply(null, [].concat.apply([], Q.A).map(Math.abs)) || 1;
    var lanes = $('race-lanes');
    if (!lanes.children.length) lanes.innerHTML = STRATEGIES.map(function (s) { return '<div><b><i class="eg-key" style="--k:' + s.key + '"></i>' + s.label + '</b><div></div><p class="eg-cap"></p></div>'; }).join('');
    runs.forEach(function (run, i) {
      var j = at(run, k), end = j === run.steps.length - 1, step = run.steps[j], done = settled(step.A, run.tol), c = lanes.children[i];
      matrix(c.children[1], step.A, { scale: scale, digits: 2, small: true, keys: false, done: done });
      c.children[2].innerHTML = end ? run.status === 'converged' ? '✓ ' + bi('all found after ' + run.work + ' steps', run.work + ' 步后全部求出')
        : run.status === 'stuck' ? '⚠ ' + bi('stuck: the matrix no longer changes', '卡住了：矩阵不再变化') : '⚠ ' + bi('not finished after ' + run.work + ' steps', run.work + ' 步后仍未完成')
        : bi('step ' + k + ', ' + done.filter(Boolean).length + ' of ' + n + ' found', '第 ' + k + ' 步，已求出 ' + done.filter(Boolean).length + ' / ' + n);
    });
    $('race-k').value = k;
    $('race-back').disabled = k === 0;
    $('race-next').disabled = k === last;
    $('race-read').innerHTML = bi('step ' + k + ' of ' + last, '第 ' + k + ' / ' + last + ' 步');

    var xmax = raceState.zoom === 'first' ? Math.min(last, 20) : last;
    var pts = runs.map(function (run) { return run.steps.map(function (s) { return [s.work, Math.max(-13, clampLog(remaining(s.A) / scale))]; }); });
    chart($('race-chart'), {
      height: 240, x: [0, xmax], y: [-13.4, 1], yticks: [0, -3, -6, -9, -12], yfmt: powerLabel, xlabel: tbi('steps', '步数'), cursor: Math.min(k, xmax),
      series: pts.map(function (p, i) { return { key: STRATEGIES[i].key, pts: p, dots: raceState.zoom === 'first' && i > 0 }; }),
      snap: range(xmax + 1), pick: function (x) { stop(); setRace(x); },
      tip: function (x) { return bi('Step ' + x, '第 ' + x + ' 步') + runs.map(function (run, i) {
        var v = remaining(run.steps[at(run, x)].A);
        return tipRow(STRATEGIES[i].key, STRATEGIES[i].label, v <= run.tol ? bi('done', '完成') : size(v));
      }).join(''); }
    });
    legend($('race-legend'), STRATEGIES);

    var rows = Math.min(last, 9);
    $('race-digits').innerHTML = '<tr><th>' + bi('Step', '步') + '</th>' + STRATEGIES.map(function (s) { return '<th><i class="eg-key" style="--k:' + s.key + '"></i>' + s.label + '</th>'; }).join('') + '</tr>' +
      range(rows + 1).map(function (w) {
        return '<tr' + (w === k ? ' class="now"' : '') + '><td>' + w + '</td>' + runs.map(function (run) {
          var s = run.steps[at(run, w)], v = Math.abs(s.A[n - 1][n - 2]);
          if (s.work !== w && w > run.work) return '<td>' + (run.status === 'converged' ? '✓' : size(v)) + '</td>';
          if (s.work !== w) return '<td>…</td>';
          return '<td>' + (settled(s.A, run.tol)[n - 1] ? '✓' : size(v)) + '</td>';
        }).join('') + '</tr>';
      }).join('');
  }
  function setRace(k) { raceState.k = Math.max(0, Math.min(raceLast(), k)); renderRace(); }
  player($('race-play'), {
    get: function () { return raceState.k; }, set: setRace, last: function () { return raceLast(); },
    stride: function () { return raceState.k < 14 ? 1 : Math.max(1, Math.ceil(raceLast() / 60)); }, delay: function () { return raceState.k < 14 ? 520 : 110; }
  });
  $('race-back').onclick = function () { stop(); setRace(raceState.k - 1); };
  $('race-next').onclick = function () { stop(); setRace(raceState.k + 1); };
  $('race-k').oninput = function () { stop(); setRace(Number(this.value)); };
  pills($('race-zoom'), [{ id: 'first', label: bi('First 20 steps', '前 20 步') }, { id: 'all', label: bi('All', '全部') }], function () { return raceState.zoom; }, function (z) { raceState.zoom = z; renderRace(); });

  // Symmetric 4x4 matrix with eigenvalues 1, r, r^2, r^3 and a fixed set of eigenvectors
  var FRAME = E.qr([[1, 2, 1, -1], [2, -1, 1, 1], [1, 1, -2, 1], [-1, 1, 1, 3]]).Q;
  function ratioSteps(r) {
    var A = range(4).map(function (i) { return range(4).map(function (j) { return range(4).reduce(function (s, k) { return s + FRAME[Math.max(i, j)][k] * Math.pow(r, k) * FRAME[Math.min(i, j)][k]; }, 0); }); });
    return STRATEGIES.map(function (s) { return E.qrIteration(A, { shift: s.id, hessenberg: true, max: 6000 }).work; });
  }
  var ratio = 0.9, ratioCurve = null;
  function renderRatio() {
    if (!ratioCurve) ratioCurve = range(90).map(function (i) { var r = (i + 10) / 100; return { r: r, steps: ratioSteps(r) }; });
    var now = ratioSteps(ratio);
    chart($('ratio-chart'), {
      height: 230, x: [0.1, 1], y: [0, 3.6], yticks: [0, 1, 2, 3], yfmt: function (t) { return String(Math.pow(10, t)); }, xticks: [0.1, 0.3, 0.5, 0.7, 0.9],
      xlabel: tbi('ratio r of neighbouring eigenvalues', '相邻特征值之比 r'), cursor: ratio,
      series: STRATEGIES.map(function (s, i) { return { key: s.key, pts: ratioCurve.map(function (p) { return [p.r, Math.log10(p.steps[i])]; }) }; }),
      snap: ratioCurve.map(function (p) { return p.r; }), pick: function (r) { ratio = r; updateRatio(); renderRatio(); },
      tip: function (r) { var p = ratioCurve.filter(function (q) { return q.r === r; })[0]; return 'r = ' + r + STRATEGIES.map(function (s, i) { return tipRow(s.key, s.label, p.steps[i]); }).join(''); }
    });
    $('ratio-tiles').innerHTML = STRATEGIES.map(function (s, i) {
      return '<div><i class="eg-key" style="--k:' + s.key + '"></i>' + s.label + '<strong>' + now[i] + ' ' + bi('steps', '步') + '</strong>' +
        (i ? '' : '<small>' + bi('theory: ln 10⁻¹² / ln r ≈ ', '理论：ln 10⁻¹² / ln r ≈ ') + Math.round(Math.log(1e-12) / Math.log(ratio)) + '</small>') + '</div>';
    }).join('');
  }
  var updateRatio = sliders($('ratio-slider'), [{ label: 'r', min: 0.1, max: 0.99, step: 0.01, digits: 2, get: function () { return ratio; }, set: function (r) { ratio = r; renderRatio(); } }]);

  // ═════════ 4 · Finite differences ═════════
  var GRIDS = [4, 8, 16, 32, 64, 100, 200, 400, 800, 1600];
  var G = { i: 1, outer: 20, inner: 10, rule: 'inner', mode: 1, table: null };
  var RULES = [
    { id: 'inner', key: 'var(--s2)', label: bi('inner value', '取内侧的值') },
    { id: 'mean', key: 'var(--s3)', label: bi('mean of both sides', '取两侧平均') }
  ];
  function atJump(rule) { return rule === 'mean' ? (G.outer + G.inner) / 2 : G.inner; }
  function gridTable() {
    if (G.table) return G.table;
    G.table = { exact: [1, 2, 3].map(function (k) { return E.exactEigenvalue(k, G.outer, G.inner); }) };
    RULES.forEach(function (r) {
      G.table[r.id] = GRIDS.map(function (n) {
        var d = E.gridDiagonal(n, G.outer, G.inner, atJump(r.id));
        return [1, 2, 3].map(function (k) { return E.gridEigenvalue(d, n, k); });
      });
    });
    return G.table;
  }
  function renderGrid() {
    var t = gridTable(), n = GRIDS[G.i], m = G.mode - 1, d = E.gridDiagonal(n, G.outer, G.inner, atJump(G.rule));
    var value = t[G.rule][G.i][m], exact = t.exact[m], lam = 'λ' + digits(G.mode, SUB);
    $('grid-n').value = G.i;
    $('grid-back').disabled = G.i === 0;
    $('grid-next').disabled = G.i === GRIDS.length - 1;
    $('grid-read').innerHTML = 'n = ' + n;
    var size1 = n - 1, M = $('grid-matrix');
    if (n <= 8) matrix(M, range(size1).map(function (i) { return range(size1).map(function (j) { return i === j ? d[i] : Math.abs(i - j) === 1 ? -n * n : 0; }); }), { scale: 2 * n * n, digits: n > 4 ? 0 : 1 });
    else M.innerHTML = '<p class="eg-read">h = 1/' + n + '<br>' + bi('matrix size', '矩阵大小') + ' = ' + size1 + ' × ' + size1 + '<br>' + bi('diagonal', '对角元') + ' = 2/h² − a(xᵢ) = ' + 2 * n * n + ' − a(xᵢ)<br>' + bi('next to it', '相邻元素') + ' = −1/h² = −' + n * n + '</p>';

    // Solutions, scaled so that the largest value is 1
    var ex = range(201).map(function (i) { var x = i / 200, v = E.exactSolution(exact, G.outer, G.inner, Math.min(x, 1 - x))[0]; return [x, x > 0.5 && G.mode === 2 ? -v : v]; });
    var top = ex.reduce(function (a, p) { return Math.max(a, Math.abs(p[1])); }, 0);
    ex.forEach(function (p) { p[1] /= top; });
    var u = E.gridEigenvector(d, n, G.mode, value).map(function (y, i) { return [i / n, y]; });
    chart($('grid-u'), {
      height: 220, x: [0, 1], y: [G.mode === 1 ? -0.1 : -1.15, 1.15], xticks: [0, 0.25, 0.5, 0.75, 1], yticks: G.mode === 1 ? [0, 0.5, 1] : [-1, -0.5, 0, 0.5, 1],
      series: [{ key: 'var(--s1)', pts: ex }, { key: 'var(--s2)', pts: u, dots: n <= 64, dash: n <= 64 ? '3 4' : '7 5' }],
      snap: u.map(function (p) { return p[0]; }),
      tip: function (x) { var i = Math.round(x * n), w = E.exactSolution(exact, G.outer, G.inner, Math.min(x, 1 - x))[0] / top * (x > 0.5 && G.mode === 2 ? -1 : 1);
        return 'x = ' + fixed(x, 4) + tipRow('var(--s2)', bi('grid', '网格'), fixed(u[i][1], 5)) + tipRow('var(--s1)', bi('exact', '精确'), fixed(w, 5)); }
    });
    legend($('grid-legend'), [{ key: 'var(--s1)', label: bi('exact', '精确解') }, { key: 'var(--s2)', kind: n <= 64 ? 'dot' : 'dash', label: bi('grid solution', '网格解') }]);
    var hiA = Math.max(G.outer, G.inner, 1);
    chart($('grid-a'), {
      height: 96, x: [0, 1], y: [0, hiA * 1.12], xticks: [0, 0.25, 0.5, 0.75, 1], yticks: G.outer === G.inner ? [0, G.outer] : [0, G.inner, G.outer].filter(function (v, i, a) { return a.indexOf(v) === i && (v === 0 || v > hiA * 0.2); }),
      series: [{ key: 'var(--muted)', pts: [[0, G.outer], [0.25, G.outer], [0.25, G.inner], [0.75, G.inner], [0.75, G.outer], [1, G.outer]] },
        { key: 'var(--s2)', line: false, dots: true, pts: [[0.25, atJump(G.rule)], [0.75, atJump(G.rule)]] }]
    });

    $('grid-tiles').innerHTML = '<div>' + bi('Grid: ', '网格：') + lam + '<strong>' + fixed(value, 6) + '</strong><small>n = ' + n + '</small></div><div>' + bi('Exact: ', '精确：') + lam + '<strong>' + fixed(exact, 6) + '</strong></div><div>' +
      bi('Error', '误差') + '<strong>' + size(Math.abs(value - exact)) + '</strong></div>';

    var err = RULES.map(function (r) { return GRIDS.map(function (g, i) { return [Math.log10(g), Math.log10(Math.max(1e-9, Math.abs(t[r.id][i][m] - exact)))]; }); });
    var ys = [].concat.apply([], err).map(function (p) { return p[1]; }), lo = Math.floor(Math.min.apply(null, ys)), hi = Math.ceil(Math.max.apply(null, ys) + 0.01);
    chart($('grid-error'), {
      height: 250, right: 52, x: [Math.log10(4), Math.log10(1600)], y: [lo, hi], yticks: decades(lo, hi, 7), yfmt: powerLabel,
      xticks: [4, 16, 64, 200, 800].map(Math.log10), xfmt: function (v) { return String(Math.round(Math.pow(10, v))); }, xlabel: tbi('number of intervals n', '区间数 n'),
      cursor: Math.log10(n), snap: GRIDS.map(Math.log10), pick: function (x) { stop(); setGrid(GRIDS.map(Math.log10).indexOf(x)); },
      series: RULES.map(function (r, i) { return { key: r.key, pts: err[i], dots: true, label: G.outer === G.inner ? '' : tbi(i ? 'mean' : 'inner', i ? '平均' : '内侧') }; }),
      tip: function (x) { var i = GRIDS.map(Math.log10).indexOf(x); return 'n = ' + GRIDS[i] + RULES.map(function (r) { return tipRow(r.key, r.label, size(Math.abs(t[r.id][i][m] - exact))); }).join(''); }
    });
    legend($('grid-error-legend'), RULES.map(function (r, i) {
      var e = err[i], a = e[6], b = e[7], p = (a[1] - b[1]) / (b[0] - a[0]);
      return { key: r.key, kind: 'dot', label: r.label + (b[1] > -7 ? bi(': error ∝ h', '：误差 ∝ h') + '<sup>' + fixed(p, 1) + '</sup>' : '') };
    }));
    $('grid-table-title').innerHTML = lam + ' ' + bi('on finer and finer grids', '在越来越密的网格上');
    $('grid-table').innerHTML = '<tr><th>n</th>' + RULES.map(function (r) { return '<th>' + r.label + '</th>'; }).join('') + '</tr>' + GRIDS.map(function (g, i) {
      return '<tr' + (i === G.i ? ' class="now"' : '') + '><td>' + g + '</td>' + RULES.map(function (r) { return '<td>' + fixed(t[r.id][i][m], 6) + '</td>'; }).join('') + '</tr>';
    }).join('') + '<tr><td>' + bi('exact', '精确') + '</td><td>' + fixed(exact, 6) + '</td><td>' + fixed(exact, 6) + '</td></tr>';
  }
  function setGrid(i) { G.i = Math.max(0, Math.min(GRIDS.length - 1, i)); renderGrid(); }
  $('grid-n').max = GRIDS.length - 1;
  player($('grid-play'), { get: function () { return G.i; }, set: setGrid, last: function () { return GRIDS.length - 1; }, stride: function () { return 1; }, delay: function () { return 1100; } });
  $('grid-back').onclick = function () { stop(); setGrid(G.i - 1); };
  $('grid-next').onclick = function () { stop(); setGrid(G.i + 1); };
  $('grid-n').oninput = function () { stop(); setGrid(Number(this.value)); };
  function level(key, label) { return { label: label, min: 0, max: 40, step: 1, digits: 0, get: function () { return G[key]; }, set: function (v) { G[key] = v; G.table = null; renderGrid(); } }; }
  sliders($('grid-sliders'), [level('outer', bi('a near the walls', '两侧的 a')), level('inner', bi('a in the middle', '中间的 a'))]);
  pills($('grid-rule'), RULES, function () { return G.rule; }, function (r) { G.rule = r; renderGrid(); });
  pills($('grid-mode'), [1, 2, 3].map(function (k) { return { id: k, label: 'λ' + digits(k, SUB) }; }), function () { return G.mode; }, function (k) { G.mode = Number(k); renderGrid(); });
  $('grid-send').innerHTML = '<button type="button" class="eg-btn">' + bi('Send the n = 4 matrix to module 2 →', '把 n = 4 的矩阵送到第 2 部分 →') + '</button>';
  $('grid-send').firstChild.onclick = function () {
    var d = E.gridDiagonal(4, G.outer, G.inner, atJump(G.rule));
    setMatrix([[d[0], -16, 0], [-16, d[1], -16], [0, -16, d[2]]]);
    location.hash = '#qr';
  };

  // ═════════ Navigation ═════════
  var MODULES = { start: renderHero, vectors: renderVec, qr: renderQR, shifts: function () { renderRace(); renderRatio(); }, grid: renderGrid };
  var current = 'start';
  function render() { MODULES[current](); }
  function open(id, scroll) {
    stop();
    current = id;
    Object.keys(MODULES).forEach(function (m) { $('panel-' + m).hidden = m !== id; });
    Array.prototype.forEach.call($('modnav').children, function (a) {
      var on = a.getAttribute('data-mod') === id;
      if (on) { a.setAttribute('aria-current', 'true'); $('modnav').scrollLeft = a.offsetLeft - $('modnav').offsetLeft - 20; }
      else a.removeAttribute('aria-current');
    });
    render();
    if (scroll) window.scrollTo({ top: Math.max(0, $('modnav').getBoundingClientRect().top + window.scrollY - 76), behavior: calm ? 'auto' : 'smooth' });
    if (id === 'start' && !calm) heroPlayer.start();
  }
  window.addEventListener('hashchange', function () { var id = location.hash.slice(1); if (MODULES[id]) open(id, true); });
  var wait, width = window.innerWidth;
  window.addEventListener('resize', function () {
    if (window.innerWidth === width) return;
    width = window.innerWidth;
    clearTimeout(wait);
    wait = setTimeout(render, 120);
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); });

  setMatrix(PRESETS[0].A, 'gentle');
  open(MODULES[location.hash.slice(1)] ? location.hash.slice(1) : 'start', false);
})();
