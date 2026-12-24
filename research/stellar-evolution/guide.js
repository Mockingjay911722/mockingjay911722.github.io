// Page code for the interactive stellar evolution model. The model itself is in model.js.
(function () {
  'use strict';

  var M = window.StellarModel;
  var html = document.documentElement;
  var STEPS = M.STEPS;
  var SWEEP_SECONDS = 16;                 // time to play the whole time axis at speed 1
  var LOG_FLOOR = 1e-4;                   // lowest mass on the logarithmic axis
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function $(id) { return document.getElementById(id); }
  function all(selector) { return Array.prototype.slice.call(document.querySelectorAll(selector)); }
  function t(en, zh) { return html.getAttribute('data-lang') === 'zh' ? zh : en; }
  function clamp(x, low, high) { return Math.max(low, Math.min(high, x)); }

  // ───────── Names and colours ─────────
  // Stars and the remnants they leave share one colour: solid line = stars, dashed = remnants.
  function starName(j) {
    return [t('Stars below 8 M☉', '8 M☉ 以下的恒星'), t('Stars 8 to 15 M☉', '8 到 15 M☉ 的恒星'),
            t('Stars above 15 M☉', '15 M☉ 以上的恒星')][j];
  }
  function remnantName(j) {
    return [t('White dwarfs', '白矮星'), t('Neutron stars', '中子星'), t('Black holes', '黑洞')][j];
  }
  function groupRange(j) { return ['0.08 – 8 M☉', '8 – 15 M☉', '15 – 125 M☉'][j]; }
  var ink = {};
  function readColours() {
    var css = getComputedStyle(document.body);
    ['text', 'muted', 'line', 'surface', 'bg', 'sg-gas', 'sg-1', 'sg-2', 'sg-3'].forEach(function (name) {
      ink[name] = css.getPropertyValue('--' + name).trim();
    });
    ink.group = [ink['sg-1'], ink['sg-2'], ink['sg-3']];
    ink.font = css.fontFamily;
  }
  // The seven parts of the model, in the order of the tables.
  function partsOf(run) {
    var parts = [{ name: t('Gas', '气体'), colour: ink['sg-gas'], data: run.gas }];
    for (var j = 0; j < 3; j++) parts.push({ name: starName(j), colour: ink.group[j], data: run.stars[j] });
    for (j = 0; j < 3; j++) parts.push({ name: remnantName(j), colour: ink.group[j], data: run.remnants[j], remnant: true });
    return parts;
  }

  // ───────── Number formats ─────────
  function percent(x, digits) {
    var d = digits === undefined ? 1 : digits, least = Math.pow(10, -d);
    if (x > 0 && x * 100 < least / 2) return '<' + least.toFixed(d) + '%';
    return (x * 100).toFixed(d) + '%';
  }
  function whole(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ','); }
  function signed(x) { return String(x.toFixed(2)).replace('-', '−'); }

  // ───────── State ─────────
  var ui = {
    imf: 'kroupa', slope: -2.3, rate: 0.01,
    position: 0,                          // place on the time axis, 0 to 1
    playing: false, speed: 1,
    view: 'lines', xaxis: 'log', yaxis: 'linear', moment: 0,
    kept: null, hover: null, tab: 'flow'
  };
  var model;                              // current IMF, shares and run
  var sample = [];

  function currentImf() { return ui.imf === 'salpeter' ? M.salpeter() : M.kroupa(ui.slope); }

  function compute() {
    var imf = currentImf();
    var massShares = M.shares(imf, 1);
    model = { imf: imf, mass: massShares, number: M.shares(imf, 0), run: M.evolve(ui.rate, massShares) };
    model.peakFlow = 0;
    for (var step = 0; step < STEPS; step++) {
      M.flows(M.stateAt(model.run, step), ui.rate, massShares).forEach(function (f) {
        model.peakFlow = Math.max(model.peakFlow, f.born, f.returned);
      });
    }
  }

  // The logarithmic time axis runs over t + 1, so that the start (t = 0) is on it.
  function stepAt(position) {
    return ui.xaxis === 'log' ? Math.pow(STEPS + 1, position) - 1 : position * STEPS;
  }
  function positionOf(step) {
    return ui.xaxis === 'log' ? Math.log(step + 1) / Math.log(STEPS + 1) : step / STEPS;
  }
  function currentStep() { return clamp(Math.round(stepAt(ui.position)), 0, STEPS); }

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
    return { g: g, w: w, h: h };
  }
  function write(g, text, x, y, options) {
    var o = options || {};
    g.font = (o.weight || 400) + ' ' + (o.size || 12) + 'px ' + ink.font;
    g.fillStyle = o.colour || ink.muted;
    g.textAlign = o.align || 'left';
    g.textBaseline = o.baseline || 'middle';
    g.fillText(text, x, y);
  }
  function line(g, x1, y1, x2, y2, colour, width) {
    g.strokeStyle = colour;
    g.lineWidth = width || 1;
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
  }
  function disc(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.fill(); }

  // ───────── 1a. Flow picture ─────────
  var particles = [], spawn = {};

  function flowLayout(w, h) {
    var narrow = w < 560, top = 30, row = (h - top) / 3;
    var unit = Math.min(row * 0.46, w * 0.13);     // radius of a circle that holds all the mass
    var rows = [0, 1, 2].map(function (j) { return top + row * (j + 0.42); });
    return {
      narrow: narrow, unit: unit, rows: rows,
      gas: { x: narrow ? w * 0.14 : w * 0.13, y: rows[1] },
      starX: narrow ? w * 0.49 : w * 0.48, remnantX: narrow ? w * 0.85 : w * 0.84
    };
  }
  // Curved path between two points; bend > 0 passes above the straight line.
  function curve(a, b, bend) {
    return { a: a, b: b, c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - bend } };
  }
  function along(path, s) {
    var u = 1 - s;
    return { x: u * u * path.a.x + 2 * u * s * path.c.x + s * s * path.b.x,
             y: u * u * path.a.y + 2 * u * s * path.c.y + s * s * path.b.y };
  }
  function flowPaths(L) {
    var paths = {};
    [0, 1, 2].forEach(function (j) {
      var star = { x: L.starX, y: L.rows[j] }, end = { x: L.remnantX, y: L.rows[j] };
      paths['born' + j] = curve(L.gas, star, 26);
      paths['returned' + j] = curve(star, L.gas, -26);
      paths['remnant' + j] = curve(star, end, 0);
    });
    return paths;
  }

  function moveParticles(seconds, flows) {
    flows.forEach(function (f, j) {
      ['born', 'returned', 'remnant'].forEach(function (kind) {
        var key = kind + j;
        spawn[key] = (spawn[key] || 0) + seconds * 60 * f[kind] / model.peakFlow;
        while (spawn[key] >= 1) {
          spawn[key] -= 1;
          particles.push({ key: key, group: j, kind: kind, s: 0, shift: (Math.random() - 0.5) * 9 });
        }
      });
    });
    particles.forEach(function (p) { p.s += seconds * 0.75; });
    particles = particles.filter(function (p) { return p.s < 1; });
  }

  function drawFlow() {
    var c = prepare($('flow')), g = c.g, L = flowLayout(c.w, c.h), paths = flowPaths(L);
    var state = M.stateAt(model.run, currentStep()), small = L.narrow ? 11 : 13;

    ['born', 'returned', 'remnant'].forEach(function (kind) {
      for (var j = 0; j < 3; j++) {
        var p = paths[kind + j];
        g.strokeStyle = ink.line;
        g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(p.a.x, p.a.y); g.quadraticCurveTo(p.c.x, p.c.y, p.b.x, p.b.y); g.stroke();
      }
    });
    particles.forEach(function (p) {
      var at = along(paths[p.key], p.s);
      g.fillStyle = p.kind === 'remnant' ? ink.group[p.group] : ink['sg-gas'];
      disc(g, at.x, at.y + p.shift, 2.2);
    });

    function reservoir(x, y, mass, colour, name, remnant) {
      var r = L.unit * Math.sqrt(mass);
      if (mass > 0) {
        r = Math.max(r, 1.5);
        g.fillStyle = ink.bg;                       // hide the paths behind the circle
        disc(g, x, y, r + 2);
        g.globalAlpha = remnant ? 0.28 : 0.9;
        g.fillStyle = colour;
        disc(g, x, y, r);
        g.globalAlpha = 1;
        if (remnant && r > 2) {
          g.strokeStyle = colour; g.lineWidth = 2.5;
          g.beginPath(); g.arc(x, y, r - 1, 0, 2 * Math.PI); g.stroke();
        }
      }
      var below = y + Math.max(r, L.unit * 0.3) + 12;
      write(g, name, x, below, { size: small, align: 'center', colour: ink.text, weight: 600 });
      write(g, percent(mass), x, below + small + 3, { size: small, align: 'center' });
    }
    reservoir(L.gas.x, L.gas.y, state.gas, ink['sg-gas'], t('Gas', '气体'), false);
    for (var j = 0; j < 3; j++) {
      reservoir(L.starX, L.rows[j], state.stars[j], ink.group[j],
        L.narrow ? ['< 8 M☉', '8–15 M☉', '> 15 M☉'][j] : starName(j), false);
      reservoir(L.remnantX, L.rows[j], state.remnants[j], ink.group[j], remnantName(j), true);
    }
    var head = { size: small, align: 'center' };
    write(g, t('Stars', '恒星'), L.starX, 14, head);
    write(g, t('Remnants', '遗迹'), L.remnantX, 14, head);
  }

  // ───────── 1b. Mass over time ─────────
  function chartFrame(w, h) {
    return { left: 46, right: w - 12, top: 12, bottom: h - 42 };
  }
  function drawChart() {
    var c = prepare($('chart')), g = c.g, f = chartFrame(c.w, c.h);
    var logMass = ui.yaxis === 'log' && ui.view === 'lines';
    var width = f.right - f.left, height = f.bottom - f.top;
    function x(step) { return f.left + width * positionOf(step); }
    function y(mass) {
      var part = logMass ? 1 - Math.log10(Math.max(mass, LOG_FLOOR)) / Math.log10(LOG_FLOOR) : mass;
      return f.bottom - height * part;
    }

    (logMass ? [1, 0.1, 0.01, 0.001, 0.0001] : [0, 0.25, 0.5, 0.75, 1]).forEach(function (mass) {
      line(g, f.left, y(mass), f.right, y(mass), ink.line);
      write(g, String(+(mass * 100).toPrecision(3)) + '%', f.left - 7, y(mass), { align: 'right', size: 11 });
    });
    (ui.xaxis === 'log' ? [0, 1, 10, 100, 1000, 3000] : [0, 500, 1000, 1500, 2000, 2500, 3000]).forEach(function (step) {
      if (ui.xaxis === 'log' && step === 1000 && c.w < 420) return;
      if (ui.xaxis === 'linear' && step % 1000 && c.w < 420) return;
      line(g, x(step), f.bottom, x(step), f.bottom + 4, ink.muted);
      write(g, whole(step), Math.min(x(step), c.w - 15), f.bottom + 14, { align: 'center', size: 11 });
    });
    write(g, t('Time step', '时间步'), (f.left + f.right) / 2, c.h - 9, { align: 'center' });

    // One point per pixel column is enough for a smooth curve.
    var steps = [];
    for (var px = 0; px <= width; px++) {
      var step = clamp(Math.round(stepAt(px / width)), 0, STEPS);
      if (step !== steps[steps.length - 1]) steps.push(step);
    }
    function trace(series) {
      g.beginPath();
      var drawing = false;
      steps.forEach(function (s) {
        if (logMass && series[s] < LOG_FLOOR) { drawing = false; return; }
        if (drawing) g.lineTo(x(s), y(series[s])); else g.moveTo(x(s), y(series[s]));
        drawing = true;
      });
    }
    var parts = partsOf(model.run);

    if (ui.view === 'stack') {
      var order = [4, 5, 6, 1, 2, 3, 0];            // remnants at the bottom, gas on top
      var base = steps.map(function () { return 0; });
      order.forEach(function (i) {
        var top = steps.map(function (s, k) { return base[k] + parts[i].data[s]; });
        g.beginPath();
        steps.forEach(function (s, k) { g.lineTo(x(s), y(top[k])); });
        for (var k = steps.length - 1; k >= 0; k--) g.lineTo(x(steps[k]), y(base[k]));
        g.closePath();
        g.globalAlpha = parts[i].remnant ? 1 : i === 0 ? 0.35 : 0.5;
        g.fillStyle = parts[i].colour;
        g.fill();
        g.globalAlpha = 1;
        g.strokeStyle = ink.surface; g.lineWidth = 1.5;
        g.beginPath();
        steps.forEach(function (s, k) { g.lineTo(x(s), y(top[k])); });
        g.stroke();
        base = top;
      });
    } else {
      g.lineJoin = 'round';
      if (ui.kept) {
        g.globalAlpha = 0.38;
        partsOf(ui.kept).forEach(function (p) {
          g.setLineDash(p.remnant ? [6, 4] : []);
          g.strokeStyle = p.colour; g.lineWidth = 1.5;
          trace(p.data); g.stroke();
        });
        g.globalAlpha = 1;
      }
      parts.forEach(function (p) {
        g.setLineDash(p.remnant ? [7, 4] : []);
        g.strokeStyle = p.colour; g.lineWidth = 2.25;
        trace(p.data); g.stroke();
      });
      g.setLineDash([]);
    }

    var now = currentStep();
    line(g, x(now), f.top, x(now), f.bottom, ink.text, 1.5);
    g.fillStyle = ink.text;
    disc(g, x(now), f.top, 4);
    if (ui.hover !== null && ui.hover !== now) line(g, x(ui.hover), f.top, x(ui.hover), f.bottom, ink.muted, 1);
    drawTip(ui.hover === null ? null : x(ui.hover), c.w);
  }

  function key(part) {
    return ui.view === 'stack'
      ? '<i class="sg-swatch" style="background:' + part.colour + ';opacity:' + (part.remnant ? 1 : 0.5) + '"></i>'
      : '<i class="sg-key' + (part.remnant ? ' dashed' : '') + '" style="border-color:' + part.colour + '"></i>';
  }
  function drawTip(at, width) {
    var tip = $('tip');
    tip.hidden = at === null;
    if (at === null) return;
    tip.innerHTML = '<strong>' + t('Step ', '第 ') + whole(ui.hover) + t('', ' 步') + '</strong>' +
      partsOf(model.run).map(function (p) {
        return '<div><span>' + key(p) + p.name + '</span><b>' + percent(p.data[ui.hover]) + '</b></div>';
      }).join('');
    var w = tip.offsetWidth;
    tip.style.left = clamp(at + 14 + w > width ? at - 14 - w : at + 14, 0, width - w) + 'px';
  }

  function drawLive() {
    var step = currentStep(), kept = ui.kept && partsOf(ui.kept);
    $('live').innerHTML = '<thead><tr><th>' + t('Step ', '第 ') + whole(step) + t('', ' 步') + '</th><th>' +
      t('Mass', '质量') + '</th>' + (kept ? '<th>' + t('Kept run', '保留的') + '</th>' : '') + '</tr></thead><tbody>' +
      partsOf(model.run).map(function (p, i) {
        return '<tr><th>' + key(p) + p.name + '</th><td>' + percent(p.data[step]) + '</td>' +
          (kept ? '<td>' + percent(kept[i].data[step]) + '</td>' : '') + '</tr>';
      }).join('') + '</tbody>';
  }

  function drawTiles() {
    var run = model.run, best = 0, bestStep = 0;
    for (var s = 0; s <= STEPS; s++) {
      var stars = run.stars[0][s] + run.stars[1][s] + run.stars[2][s];
      if (stars > best) { best = stars; bestStep = s; }
    }
    var gone = M.staysBelow(run.gas, 0.01), end = M.stateAt(run, STEPS);
    var tiles = [
      [t('Step ', '第 ') + whole(bestStep) + t('', ' 步'),
        t('Most mass in stars: ', '恒星总质量最大，占 ') + percent(best)],
      [gone === null ? t('Not reached', '没有达到') : t('Step ', '第 ') + whole(gone) + t('', ' 步'),
        t('Less than 1% of the mass is still gas', '气体只剩不到 1%')],
      [percent(end.remnants[0] + end.remnants[1] + end.remnants[2]),
        t('Mass in remnants after 3,000 steps', '3000 步后遗迹所占的质量')]
    ];
    $('tiles').innerHTML = tiles.map(function (x) { return '<div><b>' + x[0] + '</b><span>' + x[1] + '</span></div>'; }).join('');
  }

  // ───────── 2. Initial mass function ─────────
  // Height of the curve per factor of ten in mass, so that equal areas are equal shares.
  function perDecade(imf, mass, total) {
    return M.density(imf, mass) * Math.pow(mass, 1 + ui.moment) * Math.LN10 / total;
  }
  function drawImf() {
    var c = prepare($('imf')), g = c.g, f = chartFrame(c.w, c.h), limits = M.MASS_LIMITS;
    var low = Math.log10(limits[0]), high = Math.log10(limits[3]), points = 400;
    var other = ui.imf === 'salpeter' ? M.kroupa() : M.salpeter();
    function curveOf(imf) {
      var total = M.integrate(imf, limits[0], limits[3], ui.moment), out = [];
      for (var i = 0; i <= points; i++) {
        var mass = clamp(Math.pow(10, low + (high - low) * i / points), limits[0], limits[3]);
        out.push([mass, perDecade(imf, mass, total)]);
      }
      return out;
    }
    var mine = curveOf(model.imf), theirs = curveOf(other);
    var top = 1.08 * mine.concat(theirs).reduce(function (a, p) { return Math.max(a, p[1]); }, 0);
    function x(mass) { return f.left + (f.right - f.left) * (Math.log10(mass) - low) / (high - low); }
    function y(value) { return f.bottom - (f.bottom - f.top) * value / top; }

    for (var j = 0; j < 3; j++) {
      g.beginPath();
      g.moveTo(x(limits[j]), f.bottom);
      mine.forEach(function (p) { if (p[0] >= limits[j] && p[0] <= limits[j + 1]) g.lineTo(x(p[0]), y(p[1])); });
      g.lineTo(x(limits[j + 1]), f.bottom);
      g.closePath();
      g.globalAlpha = 0.45; g.fillStyle = ink.group[j]; g.fill(); g.globalAlpha = 1;
    }
    function trace(points_) { g.beginPath(); points_.forEach(function (p) { g.lineTo(x(p[0]), y(p[1])); }); g.stroke(); }
    g.strokeStyle = ink.muted; g.lineWidth = 1.5; g.setLineDash([5, 4]); trace(theirs);
    g.strokeStyle = ink.text; g.lineWidth = 2; g.setLineDash([]); trace(mine);

    for (j = 0; j < 3; j++) {                       // the groups, also where the curve is too low to see
      g.fillStyle = ink.group[j];
      g.fillRect(x(limits[j]) + 1, f.bottom, x(limits[j + 1]) - x(limits[j]) - 2, 4);
    }
    [0.1, 0.5, 1, 8, 15, 100].forEach(function (mass) {
      write(g, String(mass), x(mass), f.bottom + 15, { align: 'center', size: 11 });
    });
    write(g, t('Mass of the star (M☉, log scale)', '恒星质量（M☉，对数刻度）'), (f.left + f.right) / 2, c.h - 9, { align: 'center' });
    g.save();
    g.translate(18, (f.top + f.bottom) / 2);
    g.rotate(-Math.PI / 2);
    write(g, ui.moment ? t('Mass in stars', '恒星的总质量') : t('Number of stars', '恒星的数目'), 0, 0, { align: 'center' });
    g.restore();
    var label = (ui.imf === 'salpeter' ? 'Kroupa 2001' : 'Salpeter 1955');
    g.setLineDash([5, 4]);
    line(g, f.right - 128, f.top + 8, f.right - 104, f.top + 8, ink.muted, 1.5);
    g.setLineDash([]);
    write(g, label, f.right - 97, f.top + 8);

    $('imf-table').innerHTML = '<thead><tr><th>' + t('Group', '组') + '</th><th>' + t('Share of the stars', '占恒星数目') +
      '</th><th>' + t('Share of the mass', '占恒星质量') + '</th><th>' + t('Dies per step', '每步死亡') + '</th><th>' +
      t('Leaves behind', '留下') + '</th></tr></thead><tbody>' + [0, 1, 2].map(function (k) {
        return '<tr><th><i class="sg-swatch" style="background:' + ink.group[k] + '"></i>' + groupRange(k) + '</th><td>' +
          percent(model.number[k], 2) + '</td><td>' + percent(model.mass[k]) + '</td><td>' + percent(M.DEATH_RATES[k], 0) +
          '</td><td>' + remnantName(k) + '</td></tr>';
      }).join('') + '</tbody>';
  }

  function drawSample() {
    sample = [];
    for (var i = 0; i < 1000; i++) {
      sample.push({ u: Math.random(), x: Math.random(), y: Math.random() });
    }
  }
  function drawStars() {
    var c = prepare($('stars')), g = c.g, count = [0, 0, 0], mass = [0, 0, 0];
    var scale = Math.sqrt(c.w * c.h / 300000) * 2.8;
    sample.map(function (s) { return { m: M.sampleMass(model.imf, s.u), x: s.x, y: s.y }; })
      .sort(function (a, b) { return b.m - a.m; })
      .forEach(function (s) {
        var j = s.m < 8 ? 0 : s.m < 15 ? 1 : 2, r = scale * Math.sqrt(s.m);
        count[j] += 1; mass[j] += s.m;
        g.globalAlpha = 0.85;
        g.fillStyle = ink.group[j];
        disc(g, r + s.x * (c.w - 2 * r), r + s.y * (c.h - 2 * r), r);
      });
    g.globalAlpha = 1;
    var heavy = count[1] + count[2], part = percent((mass[1] + mass[2]) / (mass[0] + mass[1] + mass[2]), 0);
    $('stars-note').textContent = t(
      'In this draw ' + (heavy === 1 ? '1 star is' : heavy + ' stars are') + ' heavier than 8 M☉ (' + count[1] + ' below and ' + count[2] +
        ' above 15 M☉), and together they hold ' + part + ' of the mass. With so few of them, the number changes a lot from draw to draw.',
      '这次抽到 ' + heavy + ' 颗 8 M☉ 以上的恒星（15 M☉ 以下 ' + count[1] + ' 颗，以上 ' + count[2] + ' 颗），共占总质量的 ' + part +
        '。因为数量很少，每次抽取的结果会差很多。');
  }

  // ───────── 3. One step ─────────
  function drawStep() {
    var step = Math.min(currentStep(), STEPS - 1);
    var state = M.stateAt(model.run, step), next = M.stateAt(model.run, step + 1);
    var moved = M.flows(state, ui.rate, model.mass), parts = partsOf(model.run);
    var born = 0, returned = 0;
    moved.forEach(function (f) { born += f.born; returned += f.returned; });
    function row(part, before, plus, minus, after, why) {
      return '<tr><th>' + key(part) + part.name + '</th><td>' + percent(before, 3) + '</td><td>' +
        (plus === null ? '' : '+' + percent(plus, 3)) + '</td><td>' + (minus === null ? '' : '−' + percent(minus, 3)) +
        '</td><td><strong>' + percent(after, 3) + '</strong></td><td>' + why + '</td></tr>';
    }
    $('step-title').textContent = t('From step ' + whole(step) + ' to step ' + whole(step + 1),
      '从第 ' + whole(step) + ' 步到第 ' + whole(step + 1) + ' 步');
    $('step-table').innerHTML = '<thead><tr><th>' + t('Part', '部分') + '</th><th>' + t('Before', '之前') + '</th><th>' +
      t('Comes in', '增加') + '</th><th>' + t('Goes out', '减少') + '</th><th>' + t('After', '之后') + '</th><th>' +
      t('Why', '原因') + '</th></tr></thead><tbody>' +
      row(parts[0], state.gas, returned, born, next.gas,
        t(percent(ui.rate, 2) + ' of the gas forms stars', '气体的 ' + percent(ui.rate, 2) + ' 形成恒星')) +
      moved.map(function (f, j) {
        return row(parts[1 + j], state.stars[j], f.born, f.died, next.stars[j],
          t(percent(model.mass[j]) + ' of new stars; ' + percent(M.DEATH_RATES[j], 0) + ' die',
            '分到新生恒星的 ' + percent(model.mass[j]) + '；死亡 ' + percent(M.DEATH_RATES[j], 0)));
      }).join('') +
      moved.map(function (f, j) {
        return row(parts[4 + j], state.remnants[j], f.remnant, null, next.remnants[j],
          t('half of what those stars lose', '这组恒星所失质量的一半'));
      }).join('') + '</tbody>';
    var total = next.gas + next.stars.concat(next.remnants).reduce(function (a, b) { return a + b; }, 0);
    $('step-sum').textContent = t('All parts together after this step: ' + percent(total, 3) + '. No mass is lost or added.',
      '这一步之后各部分相加：' + percent(total, 3) + '。质量没有增加，也没有丢失。');
  }

  // ───────── Settings and labels ─────────
  function drawSettings() {
    $('rate-out').textContent = percent(ui.rate, 2) + t(' per step', '／步');
    var shown = ui.imf === 'salpeter' ? -2.35 : ui.slope;
    $('slope').value = shown;
    $('slope-out').textContent = signed(shown);
    $('imf-note').textContent = {
      kroupa: t('Slope −1.3 below 0.5 M☉ and −2.3 above.', '0.5 M☉ 以下斜率 −1.3，以上 −2.3。'),
      salpeter: t('One slope of −2.35 for all masses.', '所有质量都用同一个斜率 −2.35。'),
      custom: t('Slope −1.3 below 0.5 M☉; you set the rest.', '0.5 M☉ 以下斜率 −1.3，以上由你设定。')
    }[ui.imf];
    all('#sharebar i').forEach(function (bar, j) {
      bar.style.flexGrow = model.mass[j];
      bar.style.background = ink.group[j];
    });
    $('share-legend').innerHTML = model.mass.map(function (share, j) {
      return '<span><i class="sg-swatch" style="background:' + ink.group[j] + '"></i>' + starName(j) + t(': ', '：') + '<strong>' + percent(share) + '</strong></span>';
    }).join('');
    $('keep').textContent = ui.kept ? t('Remove the kept run', '去掉保留的曲线') : t('Keep this run to compare', '保留这次的曲线来比较');
    [['imf', 'imf'], ['speed', 'speed'], ['view', 'view'], ['xaxis', 'xaxis'], ['yaxis', 'yaxis'], ['moment', 'moment']].forEach(function (pair) {
      all('[data-' + pair[0] + ']').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.getAttribute('data-' + pair[0]) === String(ui[pair[1]])));
      });
    });
    all('[data-yaxis]').forEach(function (b) { b.disabled = ui.view === 'stack'; });
  }

  function drawTime() {
    var step = currentStep();
    $('time').value = Math.round(ui.position * 1000);
    $('time').setAttribute('aria-valuetext', String(step));
    $('time-out').textContent = whole(step) + ' / ' + whole(STEPS);
    $('play').textContent = ui.playing ? t('Pause', '暂停') : ui.position >= 1 ? t('Play again', '重新播放') : t('Play', '播放');
    if (ui.tab === 'flow') { drawFlow(); drawChart(); drawLive(); }
    if (ui.tab === 'step') drawStep();
  }
  function drawAll() {
    drawSettings();
    drawTiles();
    drawTime();
    if (ui.tab === 'imf') { drawImf(); drawStars(); }
  }
  function changeModel() { compute(); drawAll(); }

  // ───────── Playing ─────────
  var last = null;
  function frame(now) {
    if (!ui.playing) { last = null; return; }
    var seconds = last === null ? 0 : Math.min((now - last) / 1000, 0.1);
    last = now;
    ui.position = Math.min(1, ui.position + seconds * ui.speed / SWEEP_SECONDS);
    if (!reduceMotion) moveParticles(seconds, M.flows(M.stateAt(model.run, currentStep()), ui.rate, model.mass));
    if (ui.position >= 1) { ui.playing = false; particles = []; }
    drawTime();
    requestAnimationFrame(frame);
  }
  function play(on) {
    if (on && ui.position >= 1) { ui.position = 0; particles = []; }
    var start = on && !ui.playing;
    ui.playing = on;
    if (start) { last = null; requestAnimationFrame(frame); }
    drawTime();
  }
  function goTo(step) {
    ui.playing = false;
    particles = [];
    ui.position = positionOf(clamp(step, 0, STEPS));
    drawTime();
  }

  // ───────── Events ─────────
  function openTab(name, focus) {
    ui.tab = name;
    if (name !== 'flow') ui.playing = false;
    all('[role="tab"]').forEach(function (tab) {
      var on = tab.id === 'tab-' + name;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      if (on && focus) tab.focus();
      $(tab.getAttribute('aria-controls')).hidden = !on;
    });
    $('controls').hidden = name === 'limits';
    drawAll();
  }
  all('[role="tab"]').forEach(function (tab, i, tabs) {
    tab.addEventListener('click', function () { openTab(tab.id.slice(4)); });
    tab.addEventListener('keydown', function (e) {
      var move = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (move) openTab(tabs[(i + move + tabs.length) % tabs.length].id.slice(4), true);
    });
  });

  $('rate').addEventListener('input', function () { ui.rate = Math.pow(10, +this.value); changeModel(); });
  $('slope').addEventListener('input', function () { ui.slope = +this.value; ui.imf = 'custom'; changeModel(); });
  all('[data-imf]').forEach(function (b) {
    b.addEventListener('click', function () {
      ui.imf = b.getAttribute('data-imf');
      if (ui.imf === 'kroupa') ui.slope = -2.3;
      changeModel();
    });
  });
  all('[data-speed]').forEach(function (b) {
    b.addEventListener('click', function () { ui.speed = +b.getAttribute('data-speed'); drawSettings(); });
  });
  all('[data-moment]').forEach(function (b) {
    b.addEventListener('click', function () { ui.moment = +b.getAttribute('data-moment'); drawAll(); });
  });
  ['view', 'yaxis'].forEach(function (name) {
    all('[data-' + name + ']').forEach(function (b) {
      b.addEventListener('click', function () { ui[name] = b.getAttribute('data-' + name); drawAll(); });
    });
  });
  all('[data-xaxis]').forEach(function (b) {
    b.addEventListener('click', function () {
      var step = currentStep();
      ui.xaxis = b.getAttribute('data-xaxis');
      ui.position = positionOf(step);               // stay at the same step on the new axis
      drawAll();
    });
  });
  all('[data-jump]').forEach(function (b) {
    b.addEventListener('click', function () {
      var jump = b.getAttribute('data-jump');
      goTo(jump === 'reset' ? 0 : Math.min(currentStep() + Number(jump), STEPS - 1));
    });
  });
  $('play').addEventListener('click', function () { play(!ui.playing); });
  $('time').addEventListener('input', function () { goTo(stepAt(+this.value / 1000)); });
  $('keep').addEventListener('click', function () { ui.kept = ui.kept ? null : model.run; drawAll(); });
  $('redraw').addEventListener('click', function () { drawSample(); drawStars(); });

  function stepUnder(e) {
    var box = $('chart').getBoundingClientRect(), f = chartFrame(box.width, box.height);
    return clamp(Math.round(stepAt(clamp((e.clientX - box.left - f.left) / (f.right - f.left), 0, 1))), 0, STEPS);
  }
  var dragging = false;
  $('chart').addEventListener('pointerdown', function (e) {
    dragging = true;
    this.setPointerCapture(e.pointerId);
    goTo(stepUnder(e));
  });
  $('chart').addEventListener('pointermove', function (e) {
    if (dragging) { ui.hover = null; goTo(stepUnder(e)); }
    else if (e.pointerType === 'mouse') { ui.hover = stepUnder(e); drawChart(); }
  });
  ['pointerup', 'pointercancel'].forEach(function (type) {
    $('chart').addEventListener(type, function () { dragging = false; });
  });
  $('chart').addEventListener('pointerleave', function () { ui.hover = null; drawChart(); });

  window.addEventListener('resize', drawAll);
  new MutationObserver(function () { readColours(); drawAll(); })
    .observe(html, { attributes: true, attributeFilter: ['data-theme', 'data-lang'] });

  // ───────── Start ─────────
  readColours();
  compute();
  drawSample();
  drawAll();
  if (reduceMotion) goTo(100); else play(true);
})();
