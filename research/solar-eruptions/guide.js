// Page code for the guide to solar eruptions. The calculations are in model.js.
(function () {
  'use strict';

  var M = window.SolarModel;
  var html = document.documentElement;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function $(id) { return document.getElementById(id); }
  function all(selector) { return Array.prototype.slice.call(document.querySelectorAll(selector)); }
  function t(en, zh) { return html.getAttribute('data-lang') === 'zh' ? zh : en; }
  function clamp(x, low, high) { return Math.max(low, Math.min(high, x)); }
  function percent(x, digits) { return (x * 100).toFixed(digits === undefined ? 0 : digits) + '%'; }

  var ink = {};
  function readColours() {
    var css = getComputedStyle(document.body);
    ['text', 'muted', 'line', 'surface', 'bg', 'accent', 'se-plus', 'se-minus', 'se-current'].forEach(function (name) {
      ink[name] = css.getPropertyValue('--' + name).trim();
    });
    ink.font = css.fontFamily;
  }
  function rgb(hex) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h.replace(/./g, '$&$&');
    return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); });
  }

  // ───────── Canvas helpers ─────────
  function prepare(canvas) {
    var ratio = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    var g = canvas.getContext('2d');
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    return { g: g, w: w, h: h, ratio: ratio };
  }
  function write(g, text, x, y, options) {
    var o = options || {};
    g.font = (o.weight || 400) + ' ' + (o.size || 12) + 'px ' + ink.font;
    g.fillStyle = o.colour || ink.muted;
    g.textAlign = o.align || 'left';
    g.textBaseline = 'middle';
    g.fillText(text, x, y);
  }
  function line(g, x1, y1, x2, y2, colour, width) {
    g.strokeStyle = colour;
    g.lineWidth = width || 1;
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
  }

  // ───────── State ─────────
  var ui = {
    tab: 'look',
    channel: '171', flare: false,
    preset: 'pair', twist: 60, ghost: true, turn: -0.5, tilt: 0.5,
    patch: true, lundquist: 1000, arrows: true, playing: false, frame: 0, kept: null
  };

  // ───────── 1. The Sun in one channel ─────────
  // Typical temperatures, as log10 of kelvin. Only the flare parts come and go.
  var PARTS = [
    { id: 'surface', logT: 3.76, en: 'surface', zh: '表面' },
    { id: 'prominence', logT: 4.7, en: 'prominence and chromosphere', zh: '日珥和色球' },
    { id: 'quiet', logT: 5.85, en: 'large quiet loops', zh: '宁静的大冕环' },
    { id: 'corona', logT: 6.15, en: 'diffuse corona', zh: '弥散的日冕' },
    { id: 'active', logT: 6.35, en: 'loops of the active region', zh: '活动区的冕环' },
    { id: 'flareloop', logT: 6.95, en: 'flare loops', zh: '耀斑环', flare: true },
    { id: 'flaretop', logT: 7.3, en: 'hottest flare plasma', zh: '耀斑最热的部分', flare: true }
  ];
  var TINT = {
    '4500': '#ffe9b0', '1600': '#cfd06a', '304': '#ff6a3c', '171': '#ffc93c', '193': '#d79a5b',
    '211': '#d183e0', '335': '#6f8dff', '94': '#62d67c', '131': '#45d0d0'
  };
  function channel() { return M.CHANNELS.filter(function (c) { return c.id === ui.channel; })[0]; }
  function kelvin(logT) {
    var T = Math.pow(10, logT);
    if (T >= 1e6) {
      var m = T / 1e6;
      return t((m < 10 ? m.toFixed(1) : m.toFixed(0)) + ' million K', '约 ' + (T / 1e4).toPrecision(2) * 1 + ' 万 K');
    }
    if (T >= 1e5) return t(Math.round(T / 1e4) * 10 + ',000 K', '约 ' + Math.round(T / 1e4) + ' 万 K');
    if (T >= 1e4) return t(Math.round(T / 1e4) * 10 + ',000 K', '约 ' + Math.round(T / 1e4) + ' 万 K');
    var n = Math.round(T / 100) * 100;
    return t(String(n).replace(/(\d)(\d{3})$/, '$1,$2') + ' K', '约 ' + n + ' K');
  }

  function drawScene() {
    var c = prepare($('scene')), g = c.g, w = c.w, h = c.h, ch = channel(), tint = TINT[ch.id];
    var glow = {};
    PARTS.forEach(function (p) { glow[p.id] = p.flare && !ui.flare ? 0 : M.brightness(ch, p.logT); });
    var unit = Math.min(w / 2, h), R = 2.1 * unit, cx = w * 0.5, ground = h * 0.77, cy = ground + R;
    function surfaceY(x) { return cy - Math.sqrt(R * R - (x - cx) * (x - cx)); }
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';

    // Diffuse corona: fades with height
    if (glow.corona > 0.02) {
      var halo = g.createRadialGradient(cx, cy, R, cx, cy, R + unit * 0.75);
      halo.addColorStop(0, tint); halo.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 0.42 * glow.corona;
      g.fillStyle = halo;
      g.fillRect(0, 0, w, h);
    }
    // The disc. In channels that see only hot plasma it stays dark.
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = '#05070b';
    g.beginPath(); g.arc(cx, cy, R, 0, 2 * Math.PI); g.fill();
    g.fillStyle = tint;
    g.globalAlpha = 0.05 + 0.8 * glow.surface + 0.42 * glow.prominence + 0.12 * Math.max(glow.quiet, glow.corona);
    g.beginPath(); g.arc(cx, cy, R, 0, 2 * Math.PI); g.fill();
    // Two sunspots below the active region, darker than the surface
    var spots = [cx - unit * 0.17, cx + unit * 0.17];
    if (glow.surface > 0.1) spots.forEach(function (x, i) {
      var y = surfaceY(x) + unit * 0.055;
      g.globalAlpha = 0.55 * glow.surface; g.fillStyle = '#1b1206';
      g.beginPath(); g.ellipse(x, y, unit * (0.075 - i * 0.012), unit * 0.02, 0, 0, 2 * Math.PI); g.fill();
      g.globalAlpha = 0.85 * glow.surface;
      g.beginPath(); g.ellipse(x, y, unit * (0.04 - i * 0.006), unit * 0.011, 0, 0, 2 * Math.PI); g.fill();
    });

    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = tint;
    function loop(x, half, height, width, alpha, lean) {
      if (alpha < 0.012) return;
      var y1 = surfaceY(x - half) + 3, y2 = surfaceY(x + half) + 3, top = Math.min(y1, y2) - height * 4 / 3, d = lean || 0;
      [[3.2, 0.22], [1, 0.9]].forEach(function (pass) {      // a soft glow, then the loop itself
        g.lineWidth = width * pass[0]; g.globalAlpha = Math.min(1, alpha * pass[1]);
        g.beginPath(); g.moveTo(x - half, y1);
        g.bezierCurveTo(x - half * 1.15 + d, top, x + half * 1.15 + d, top, x + half, y2);
        g.stroke();
      });
    }
    // Chromosphere: a thin bright rim, and a prominence hanging above it
    g.globalAlpha = 0.9 * glow.prominence; g.lineWidth = unit * 0.014;
    g.beginPath(); g.arc(cx, cy, R, 0, 2 * Math.PI); g.stroke();
    var px = cx - unit * 0.66;
    for (var i = 0; i < 9; i++) {
      var s = i / 8, x = px + (s - 0.5) * unit * 0.3, base = surfaceY(x);
      g.globalAlpha = 0.6 * glow.prominence; g.lineWidth = unit * 0.02;
      g.beginPath(); g.moveTo(x, base - unit * (0.19 + 0.07 * Math.sin(Math.PI * s)));
      g.quadraticCurveTo(x + unit * 0.02, base - unit * 0.12, x + unit * 0.01 * Math.sin(i * 2.4), base - unit * (0.045 + 0.05 * (i % 2)));
      g.stroke();
    }
    loop(px, unit * 0.17, unit * 0.2, unit * 0.022, 0.7 * glow.prominence);

    for (i = 0; i < 6; i++) loop(cx + unit * 0.02, unit * (0.27 + 0.055 * i), unit * (0.3 + 0.062 * i), unit * 0.008, (0.75 - 0.07 * i) * glow.quiet);
    for (i = 0; i < 4; i++) loop(cx + unit * (0.72 + 0.02 * i), unit * (0.07 + 0.035 * i), unit * (0.1 + 0.06 * i), unit * 0.007, 0.5 * glow.quiet, unit * 0.03);
    for (i = 0; i < 7; i++) loop(cx, unit * (0.12 + 0.022 * i), unit * (0.11 + 0.032 * i), unit * 0.013, 0.42 * glow.active);
    for (i = 0; i < 5; i++) loop(cx + unit * (i - 2) * 0.03, unit * 0.09, unit * (0.095 + 0.008 * (i % 2)), unit * 0.02, 0.6 * glow.flareloop);
    if (glow.flaretop > 0.02) {
      var ty = surfaceY(cx) - unit * 0.165;
      var hot = g.createRadialGradient(cx, ty, 0, cx, ty, unit * 0.13);
      hot.addColorStop(0, tint); hot.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 0.95 * glow.flaretop; g.fillStyle = hot;
      g.beginPath(); g.ellipse(cx, ty, unit * 0.13, unit * 0.075, 0, 0, 2 * Math.PI); g.fill();
    }
    g.restore();
    write(g, ch.id + ' Å · ' + (ch.ion === 'continuum' ? t('visible light', '可见光') : ch.ion.replace('continuum', t('continuum', '连续谱'))),
      14, 20, { size: 13, weight: 600, colour: '#fff' });

    var seen = PARTS.filter(function (p) { return glow[p.id] > 0.35; });
    var names = seen.map(function (p) { return t(p.en, p.zh) + ' (' + kelvin(p.logT) + ')'; });
    $('scene-say').textContent = seen.length
      ? t('Bright in this channel: ', '这个通道里亮的部分：') + names.join(t(', ', '、')) + t('.', '。')
      : t('Nothing here is hot enough to show in this channel. Start a flare.', '这里没有足够热的等离子体，这个通道几乎是黑的。打开耀斑试试。');
  }

  function drawResponse() {
    var c = prepare($('response')), g = c.g, ch = channel(), low = 3.4, high = 7.7;
    var rows = c.w < 560 ? 3 : 2;
    var f = { left: 12, right: c.w - 12, top: 10 + 16 * rows, bottom: c.h - 40 };
    function x(logT) { return f.left + (f.right - f.left) * (logT - low) / (high - low); }
    function y(b) { return f.bottom - (f.bottom - f.top) * b; }
    g.fillStyle = ink.accent; g.globalAlpha = 0.2;
    g.beginPath(); g.moveTo(f.left, f.bottom);
    for (var p = f.left; p <= f.right; p++) g.lineTo(p, y(M.brightness(ch, low + (high - low) * (p - f.left) / (f.right - f.left))));
    g.lineTo(f.right, f.bottom); g.closePath(); g.fill();
    g.globalAlpha = 1; g.strokeStyle = ink.accent; g.lineWidth = 2;
    g.beginPath();
    for (p = f.left; p <= f.right; p++) g.lineTo(p, y(M.brightness(ch, low + (high - low) * (p - f.left) / (f.right - f.left))));
    g.stroke();
    line(g, f.left, f.bottom, f.right, f.bottom, ink.line);
    [[4, t('10,000 K', '1 万 K')], [5, t('100,000', '10 万')], [6, t('1 million', '100 万')], [7, t('10 million K', '1000 万 K')]].forEach(function (tick) {
      line(g, x(tick[0]), f.bottom, x(tick[0]), f.bottom + 5, ink.muted);
      write(g, tick[1], x(tick[0]), f.bottom + 16, { align: 'center', size: 11 });
    });
    write(g, t('Temperature', '温度'), (f.left + f.right) / 2, c.h - 8, { align: 'center' });
    // Marks for the parts. Short names, on two or three rows so that they stay apart.
    var short = { surface: ['surface', '表面'], prominence: ['prominence', '日珥'], quiet: ['quiet loops', '宁静冕环'],
      corona: ['corona', '日冕'], active: ['active region', '活动区'], flareloop: ['flare loops', '耀斑环'], flaretop: ['flare top', '耀斑顶'] };
    var row = 0;
    PARTS.forEach(function (part) {
      if (part.flare && !ui.flare) return;
      var b = M.brightness(ch, part.logT), at = x(part.logT), up = 10 + 16 * (row++ % rows), name = short[part.id];
      line(g, at, up + 8, at, f.bottom, b > 0.35 ? ink.text : ink.line, b > 0.35 ? 1.5 : 1);
      g.font = '600 11px ' + ink.font;
      var half = g.measureText(t(name[0], name[1])).width / 2;
      write(g, t(name[0], name[1]), clamp(at, half + 2, c.w - half - 2), up,
        { align: 'center', size: 11, weight: 600, colour: b > 0.35 ? ink.text : ink.muted });
    });
  }

  // ───────── 2. The field above sunspots ─────────
  var PRESETS = {
    pair: [{ x: 0.36, y: 0.5, flux: 1, size: 0.05 }, { x: 0.64, y: 0.5, flux: -1, size: 0.05 }],
    uneven: [{ x: 0.36, y: 0.47, flux: 1.6, size: 0.04 }, { x: 0.64, y: 0.55, flux: -0.5, size: 0.0716 }],
    four: [{ x: 0.28, y: 0.6, flux: 1, size: 0.045 }, { x: 0.46, y: 0.42, flux: -1, size: 0.045 },
           { x: 0.56, y: 0.6, flux: 1, size: 0.045 }, { x: 0.74, y: 0.42, flux: -1, size: 0.045 }]
  };
  var spots, field, plain, lines = [], plainLines = [], mapImage = document.createElement('canvas'), surface;
  mapImage.width = mapImage.height = M.MAP;

  function alpha() { return ui.twist / 100 * M.ALPHA_LIMIT; }
  function trace(of) {
    var out = [];
    spots.forEach(function (s) {
      if (s.flux < 0) return;
      [[0.35, 6], [0.9, 10], [1.45, 12]].forEach(function (ring) {
        for (var i = 0; i < ring[1]; i++) {
          var a = 2 * Math.PI * (i + ring[0]) / ring[1];
          out.push(M.fieldLine(of, s.x + ring[0] * s.size * Math.cos(a), s.y + ring[0] * s.size * Math.sin(a)));
        }
      });
    });
    return out;
  }
  function solveField(sameSpots) {
    if (!sameSpots) {
      surface = M.surfaceField(spots);
      plain = M.forceFree(surface, 0);
      plainLines = trace(plain);
    }
    field = ui.twist ? M.forceFree(surface, alpha()) : plain;
    lines = ui.twist ? trace(field) : plainLines;
  }

  function drawMap() {
    var g = mapImage.getContext('2d'), picture = g.createImageData(M.MAP, M.MAP);
    var base = rgb(ink.surface), up = rgb(ink['se-plus']), down = rgb(ink['se-minus']);
    var peak = surface.reduce(function (m, b) { return Math.max(m, Math.abs(b)); }, 0);
    for (var j = 0; j < M.MAP; j++) for (var i = 0; i < M.MAP; i++) {
      var b = surface[j * M.MAP + i] / peak, mix = Math.pow(Math.abs(b), 0.7), to = b > 0 ? up : down;
      var at = 4 * ((M.MAP - 1 - j) * M.MAP + i);           // y points up on the map
      for (var k = 0; k < 3; k++) picture.data[at + k] = base[k] + (to[k] - base[k]) * mix;
      picture.data[at + 3] = 255;
    }
    g.putImageData(picture, 0, 0);
    var c = prepare($('map'));
    c.g.imageSmoothingQuality = 'high';
    c.g.drawImage(mapImage, 0, 0, c.w, c.h);
  }

  function drawView() {
    var c = prepare($('view')), g = c.g, scale = Math.min(c.w / 1.3, c.h / 0.98);
    var cosA = Math.cos(ui.turn), sinA = Math.sin(ui.turn), cosE = Math.cos(ui.tilt), sinE = Math.sin(ui.tilt);
    var ox = c.w / 2, oy = c.h * (0.5 + 0.2 * cosE);
    function project(p) {
      var dx = p[0] - 0.5, dy = p[1] - 0.5, across = dx * cosA + dy * sinA, away = -dx * sinA + dy * cosA;
      return [ox + scale * across, oy - scale * (away * sinE + p[2] * cosE)];
    }
    // The projection is parallel, so the map is only stretched and turned.
    var corner = project([0, 1, 0]), east = project([1, 1, 0]), south = project([0, 0, 0]);
    g.save();
    g.globalAlpha = 0.85;
    g.transform((east[0] - corner[0]) / M.MAP, (east[1] - corner[1]) / M.MAP,
      (south[0] - corner[0]) / M.MAP, (south[1] - corner[1]) / M.MAP, corner[0], corner[1]);
    g.drawImage(mapImage, 0, 0);
    g.restore();
    g.strokeStyle = ink.line; g.lineWidth = 1.2;
    g.beginPath();
    [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]].forEach(function (p) { var q = project(p); g.lineTo(q[0], q[1]); });
    g.closePath(); g.stroke();

    function strokeLine(l) {
      g.beginPath();
      l.points.forEach(function (p) { var q = project(p); g.lineTo(q[0], q[1]); });
      g.stroke();
    }
    if (ui.ghost && ui.twist) {
      g.strokeStyle = ink.muted; g.globalAlpha = 0.45; g.lineWidth = 1; g.setLineDash([4, 4]);
      plainLines.forEach(strokeLine);
      g.setLineDash([]);
    }
    g.strokeStyle = ink.text; g.globalAlpha = 0.8; g.lineWidth = 1.4;
    lines.forEach(strokeLine);
    g.globalAlpha = 1;
  }

  function drawFieldNumbers() {
    var extra = field.energy / field.lowest - 1;
    $('stored').textContent = '+' + percent(extra, extra < 0.1 ? 1 : 0);
    $('twist-out').textContent = (ui.twist > 0 ? '+' : ui.twist < 0 ? '−' : '') + Math.abs(ui.twist) + '%';
  }
  function placeSpots() {
    all('.se-spot').forEach(function (b, i) {
      b.style.left = spots[i].x * 100 + '%';
      b.style.top = (1 - spots[i].y) * 100 + '%';
      b.setAttribute('aria-label', (spots[i].flux > 0 ? t('Spot, field up', '黑子，磁场向上') : t('Spot, field down', '黑子，磁场向下')) +
        t('. Drag or use the arrow keys.', '。拖动或用方向键移动。'));
    });
  }
  function drawStore() { drawMap(); drawView(); drawFieldNumbers(); placeSpots(); }

  function moveSpot(i, x, y) {
    spots[i].x = clamp(x, 0.2, 0.8);
    spots[i].y = clamp(y, 0.2, 0.8);
    later('field', function () { solveField(); drawStore(); });
  }
  function usePreset(name) {
    ui.preset = name;
    spots = PRESETS[name].map(function (s) { return { x: s.x, y: s.y, flux: s.flux, size: s.size }; });
    all('.se-spot').forEach(function (b) { b.remove(); });
    spots.forEach(function (s, i) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'se-spot'; b.textContent = s.flux > 0 ? '+' : '−';
      b.addEventListener('pointerdown', function (e) { b.setPointerCapture(e.pointerId); });
      b.addEventListener('pointermove', function (e) {
        if (!b.hasPointerCapture(e.pointerId)) return;
        var box = $('map-box').getBoundingClientRect();
        moveSpot(i, (e.clientX - box.left) / box.width, 1 - (e.clientY - box.top) / box.height);
      });
      b.addEventListener('keydown', function (e) {
        var step = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, 0.02], ArrowDown: [0, -0.02] }[e.key];
        if (!step) return;
        e.preventDefault();
        moveSpot(i, spots[i].x + step[0], spots[i].y + step[1]);
      });
      $('map-box').appendChild(b);
    });
    solveField();
  }
  // At most one update of each kind per drawn frame.
  var waiting = {};
  function later(name, task) {
    if (!waiting[name]) requestAnimationFrame(function () { var f = waiting[name]; waiting[name] = null; f(); });
    waiting[name] = task;
  }

  // ───────── 3. Reconnection ─────────
  var FRAMES = 128, FRAME_TIME = 0.0625, FRAMES_PER_SECOND = 14;
  var sim, frames = [], sheetImage = document.createElement('canvas');

  function restart() {
    sim = M.reconnection({ eta: 1 / ui.lundquist, patch: ui.patch });
    sheetImage.width = sim.nx; sheetImage.height = sim.ny + 1;
    frames = [];
    record();
    ui.frame = 0;
  }
  function record() {
    var m = sim.measure();
    m.psi = Float32Array.from(sim.psi); m.phi = Float32Array.from(sim.phi); m.J = Float32Array.from(sim.J);
    frames.push(m);
  }
  // Work out the run a little at a time, so that the page stays responsive.
  function advance(milliseconds) {
    var stop = performance.now() + milliseconds;
    while (frames.length <= FRAMES && performance.now() < stop) {
      sim.step();
      if (sim.time >= frames.length * FRAME_TIME) record();
    }
  }
  function released(m) { return (m.heat + m.kinetic) / frames[0].magnetic; }
  function now() { return frames[Math.min(Math.floor(ui.frame), frames.length - 1)]; }

  // Straight pieces of the line psi = level, cell by cell (marching squares).
  function contour(g, psi, level, px, py) {
    var nx = sim.nx, ny = sim.ny;
    g.beginPath();
    for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
      var r = j * nx, e = (i + 1) % nx;
      var a = psi[r + i] - level, b = psi[r + e] - level, c = psi[r + nx + e] - level, d = psi[r + nx + i] - level;
      var n = (a > 0) + (b > 0) + (c > 0) + (d > 0);
      if (n === 0 || n === 4) continue;
      var cut = [];
      if (a > 0 !== b > 0) cut.push([i + a / (a - b), j]);
      if (b > 0 !== c > 0) cut.push([i + 1, j + b / (b - c)]);
      if (d > 0 !== c > 0) cut.push([i + d / (d - c), j + 1]);
      if (a > 0 !== d > 0) cut.push([i, j + a / (a - d)]);
      if (cut.length === 4 && (a + b + c + d > 0) === (a > 0)) cut.push(cut.shift());   // saddle cell
      for (var k = 0; k + 1 < cut.length; k += 2) {
        g.moveTo(px(cut[k][0]), py(cut[k][1]));
        g.lineTo(px(cut[k + 1][0]), py(cut[k + 1][1]));
      }
    }
    g.stroke();
  }

  function drawSheet() {
    var c = prepare($('sheet')), g = c.g, m = now(), nx = sim.nx, ny = sim.ny;
    // Narrow screens show the middle of the box at the same scale in both directions.
    var scale = c.h / 2, left = c.w / 2 - 2 * scale;
    function px(i) { return left + i * sim.dx * scale; }
    function py(j) { return c.h - j * sim.dy * scale; }

    var pg = sheetImage.getContext('2d'), picture = pg.createImageData(nx, ny + 1), colour = rgb(ink['se-current']);
    for (var j = 0; j <= ny; j++) for (var i = 0; i < nx; i++) {
      var at = 4 * ((ny - j) * nx + i);
      for (var k = 0; k < 3; k++) picture.data[at + k] = colour[k];
      picture.data[at + 3] = 255 * Math.min(1, Math.sqrt(Math.abs(m.J[j * nx + i]) / 14));
    }
    pg.putImageData(picture, 0, 0);
    g.imageSmoothingQuality = 'high';
    // Each value sits in the middle of its pixel. The second copy fills the edge, where the box repeats.
    [0, nx].forEach(function (shift) {
      g.drawImage(sheetImage, px(shift - 0.5), -sim.dy * scale / 2, nx * sim.dx * scale, (ny + 1) * sim.dy * scale);
    });

    // Lines with psi below its value at the crossing point in the middle have reconnected.
    var middle = (ny / 2) * nx, cross = m.psi[middle + nx / 2], lowest = m.psi[middle];
    g.lineCap = 'round';
    for (var level = Math.ceil(lowest / 0.045) * 0.045; level < 0.93; level += 0.045) {
      g.strokeStyle = level < cross ? ink['se-plus'] : ink['se-minus'];
      g.lineWidth = level < cross ? 2 : 1.4;
      contour(g, m.psi, level, px, py);
    }
    if (ui.arrows) {
      g.strokeStyle = g.fillStyle = ink.text;
      g.lineWidth = 1.5;
      for (var y = 8; y < ny; y += 8) for (var x = 4; x < nx; x += 8) {
        var o = y * nx + x, vx = (m.phi[o + nx] - m.phi[o - nx]) / (2 * sim.dy), vy = -(m.phi[o + 1] - m.phi[o - 1]) / (2 * sim.dx);
        var v = Math.hypot(vx, vy);
        if (v < 0.02) continue;
        var length = scale * 0.32 * Math.sqrt(v), ux = vx / v, uy = -vy / v, x1 = px(x) + ux * length, y1 = py(y) + uy * length;
        g.globalAlpha = clamp(0.3 + 2 * v, 0, 0.9);
        line(g, px(x), py(y), x1, y1, ink.text, 1.5);
        g.beginPath(); g.moveTo(x1 + ux * 5, y1 + uy * 5);
        g.lineTo(x1 - uy * 3.4, y1 + ux * 3.4); g.lineTo(x1 + uy * 3.4, y1 - ux * 3.4); g.fill();
      }
      g.globalAlpha = 1;
    }
  }

  function drawCurves(id, series, top, unit) {
    var c = prepare($(id)), g = c.g, f = { left: 44, right: c.w - 10, top: 26, bottom: c.h - 40 };
    var last = FRAMES * FRAME_TIME;
    function x(time) { return f.left + (f.right - f.left) * time / last; }
    function y(v) { return f.bottom - (f.bottom - f.top) * v / top; }
    for (var i = 0; i <= 4; i++) {
      line(g, f.left, y(top * i / 4), f.right, y(top * i / 4), ink.line);
      write(g, unit(top * i / 4), f.left - 7, y(top * i / 4), { align: 'right', size: 11 });
    }
    for (var s = 0; s <= last; s += 2) write(g, String(s), x(s), f.bottom + 13, { align: 'center', size: 11 });
    write(g, t('Time (L / v_A)', '时间（L / v_A）').replace('v_A', 'vᴀ'), (f.left + f.right) / 2, c.h - 8, { align: 'center' });
    g.lineJoin = 'round';
    var at = f.left;
    series.forEach(function (q) {
      g.strokeStyle = q.colour; g.lineWidth = q.kept ? 1.75 : 2.5; g.setLineDash(q.kept ? [6, 4] : []);
      g.beginPath();
      q.data.forEach(function (v, k) { g.lineTo(x(k * FRAME_TIME), y(v)); });
      g.stroke();
      if (q.name) {
        line(g, at, 9, at + 16, 9, q.colour, q.kept ? 1.75 : 2.5);
        write(g, q.name, at + 21, 9, { size: 11.5, colour: ink.text });
        at += 37 + g.measureText(q.name).width;
      }
    });
    g.setLineDash([]);
    line(g, x(now().time), f.top, x(now().time), f.bottom, ink.muted, 1);
  }
  function drawCharts() {
    var first = frames[0].magnetic, kept = ui.kept;
    function pick(key) { return frames.map(function (m) { return m[key]; }); }
    var flux = [{ data: pick('flux').map(function (v) { return v - frames[0].flux; }), colour: ink['se-plus'], name: t('this run', '这次') }];
    var energy = [
      { data: pick('heat').map(function (v) { return v / first; }), colour: ink['se-plus'], name: t('heat', '热能') },
      { data: pick('kinetic').map(function (v) { return v / first; }), colour: ink['se-minus'], name: t('motion', '动能') }];
    if (kept) {
      flux.push({ data: kept.flux, colour: ink['se-plus'], kept: true, name: t('kept', '保留的') });
      energy.push({ data: kept.heat, colour: ink['se-plus'], kept: true, name: t('kept', '保留的') },
                  { data: kept.kinetic, colour: ink['se-minus'], kept: true });
    }
    function reach(list, steps) {
      var most = Math.max.apply(null, list.map(function (q) { return Math.max.apply(null, q.data); }));
      return steps.filter(function (s) { return s >= most * 1.02; })[0] || most * 1.05;
    }
    drawCurves('chart-flux', flux, reach(flux, [0.2, 0.4, 0.6]), function (v) { return v.toFixed(2); });
    drawCurves('chart-energy', energy, reach(energy, [0.12, 0.2, 0.4]), function (v) { return percent(v); });
  }
  function keepRun() {
    var first = frames[0];
    function relative(key) { return frames.map(function (m) { return m[key] / first.magnetic; }); }
    return { flux: frames.map(function (m) { return m.flux - first.flux; }), heat: relative('heat'), kinetic: relative('kinetic') };
  }
  function drawRelease() {
    var m = now();
    drawSheet(); drawCharts();
    $('time').value = Math.floor(ui.frame);
    $('time-out').textContent = m.time.toFixed(1) + ' L / vᴀ';
    $('tile-flux').textContent = Math.max(0, m.flux - frames[0].flux).toFixed(2) + ' B₀L';
    $('tile-jet').textContent = percent(m.jet);
    $('tile-energy').textContent = percent(released(m), 1);
    $('lundquist-out').textContent = 'S = ' + String(ui.lundquist).replace(/(\d)(\d{3})$/, '$1,$2');
    $('keep').textContent = ui.kept ? t('Forget the kept run', '清除保留的结果') : t('Keep this run', '保留这次结果');
    $('keep').disabled = !ui.kept && frames.length <= FRAMES;
    $('play').textContent = ui.playing ? t('Pause', '暂停') : ui.frame >= FRAMES ? t('Replay', '重播') : t('Play', '播放');
  }

  var last = 0, looping = false;
  function tick(time) {
    if (ui.tab !== 'release') { looping = false; return; }
    var working = frames.length <= FRAMES;
    if (working) advance(16);
    if (ui.playing) {
      ui.frame = Math.min(ui.frame + Math.min((time - last) / 1000, 0.1) * FRAMES_PER_SECOND, frames.length - 1);
      if (ui.frame >= FRAMES) ui.playing = false;
    }
    last = time;
    drawRelease();
    if (ui.playing || working) requestAnimationFrame(tick); else looping = false;
  }
  function run() {
    if (looping) return;
    looping = true;
    requestAnimationFrame(function (time) { last = time; tick(time); });
  }
  function newRun() { restart(); ui.playing = !reduceMotion; run(); }

  // ───────── Everything together ─────────
  function drawAll() {
    all('[data-preset]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-preset') === ui.preset); });
    all('[data-patch]').forEach(function (b) { b.setAttribute('aria-pressed', (b.getAttribute('data-patch') === '1') === ui.patch); });
    all('#channels button').forEach(function (b) { b.setAttribute('aria-pressed', b.textContent === ui.channel); });
    $('flare').textContent = ui.flare ? t('Stop the flare', '关闭耀斑') : t('Start a flare', '打开耀斑');
    $('flare').setAttribute('aria-pressed', ui.flare);
    if (ui.tab === 'look') { drawScene(); drawResponse(); }
    if (ui.tab === 'store') drawStore();
    if (ui.tab === 'release') drawRelease();
  }
  function openTab(name, focus) {
    ui.tab = name;
    all('.se-tabs button').forEach(function (b) {
      var on = b.id === 'tab-' + name;
      b.setAttribute('aria-selected', on);
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    all('.se-panel').forEach(function (p) { p.hidden = p.id !== 'panel-' + name; });
    if (name === 'store' && !field) usePreset(ui.preset);
    if (name === 'release') { if (!sim) { restart(); ui.playing = !reduceMotion; } run(); }
    drawAll();
  }

  M.CHANNELS.forEach(function (ch) {
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = ch.id;
    b.addEventListener('click', function () { ui.channel = ch.id; drawAll(); });
    $('channels').appendChild(b);
  });
  var tabs = all('.se-tabs button');
  tabs.forEach(function (b, i) {
    b.addEventListener('click', function () { openTab(b.id.slice(4)); });
    b.addEventListener('keydown', function (e) {
      var move = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (move) { e.preventDefault(); openTab(tabs[(i + move + tabs.length) % tabs.length].id.slice(4), true); }
    });
  });
  $('flare').addEventListener('click', function () { ui.flare = !ui.flare; drawAll(); });

  all('[data-preset]').forEach(function (b) {
    b.addEventListener('click', function () { usePreset(b.getAttribute('data-preset')); drawAll(); });
  });
  $('twist').addEventListener('input', function () {
    ui.twist = +this.value;
    later('field', function () { solveField(true); drawStore(); });
  });
  $('ghost').addEventListener('change', function () { ui.ghost = this.checked; drawView(); });
  function turnView(across, up) {
    ui.turn += across;
    ui.tilt = clamp(ui.tilt + up, 0.08, Math.PI / 2);
    later('view', drawView);
  }
  $('view').addEventListener('pointerdown', function (e) { this.setPointerCapture(e.pointerId); });
  $('view').addEventListener('pointermove', function (e) {
    if (this.hasPointerCapture(e.pointerId)) turnView(e.movementX * 0.008, e.movementY * 0.008);
  });
  $('view').addEventListener('keydown', function (e) {
    var step = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
    if (step) { e.preventDefault(); turnView(step[0], step[1]); }
  });

  all('[data-patch]').forEach(function (b) {
    b.addEventListener('click', function () { ui.patch = b.getAttribute('data-patch') === '1'; newRun(); drawAll(); });
  });
  $('lundquist').addEventListener('input', function () { ui.lundquist = +this.value; newRun(); });
  $('arrows').addEventListener('change', function () { ui.arrows = this.checked; drawRelease(); });
  $('play').addEventListener('click', function () {
    if (!ui.playing && ui.frame >= FRAMES) ui.frame = 0;
    ui.playing = !ui.playing;
    run(); drawRelease();
  });
  $('time').addEventListener('input', function () {
    ui.playing = false;
    ui.frame = Math.min(+this.value, frames.length - 1);
    drawRelease();
  });
  $('keep').addEventListener('click', function () { ui.kept = ui.kept ? null : keepRun(); drawRelease(); });

  window.addEventListener('resize', drawAll);
  new MutationObserver(function () { readColours(); drawAll(); })
    .observe(html, { attributes: true, attributeFilter: ['data-theme', 'data-lang'] });

  readColours();
  drawAll();
})();
