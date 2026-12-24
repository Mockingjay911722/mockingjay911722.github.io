// Page code for the cluster-count guide. The physics is in model.js.
(function () {
  'use strict';
  const M = window.ClusterModel, LN10 = Math.LN10, BINS = 20, DZ = M.Z_MAX / BINS;
  const $ = id => document.getElementById(id);
  const all = sel => Array.prototype.slice.call(document.querySelectorAll(sel));
  const root = document.documentElement;
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const t = (en, zh) => root.getAttribute('data-lang') === 'zh' ? zh : en;

  // ---------- Numbers ----------
  const group = x => Math.round(x).toString().replace(/\B(?=(\d{3})+$)/g, ',');
  function count(x) { // expected numbers can be below one
    if (x >= 1e4) return group(Math.round(x / 10) * 10);
    if (x >= 10) return group(x);
    if (x >= 0.1) return x.toFixed(1);
    return x < 0.005 ? '0' : x.toFixed(2);
  }
  const signed = (x, d) => (x < 0 ? '−' : '+') + Math.abs(x).toFixed(d);
  const DIGITS = [1, 3, 3];
  const PLAIN = ['H₀', 'Ωₘ', 'σ₈'];

  // ---------- Theme ----------
  let C = {};
  function readTheme() {
    const cs = getComputedStyle(root), g = v => cs.getPropertyValue(v).trim();
    C = { bg: g('--background'), card: g('--card'), border: g('--border'), grid: g('--grid'), fg: g('--foreground'),
      muted: g('--muted-foreground'), c1: g('--chart-1'), c2: g('--chart-2'), dark: root.getAttribute('data-theme') === 'dark' };
  }
  const FONT = '-apple-system, BlinkMacSystemFont, system-ui, "PingFang SC", "Noto Sans SC", sans-serif';

  // ---------- Canvas helpers ----------
  function fit(cv) {
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    const x = cv.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, w, h);
    x.lineJoin = 'round'; x.lineCap = 'butt';
    return { x: x, w: w, h: h };
  }
  function text(x, s, px, py, o) {
    o = o || {};
    x.font = (o.weight || 400) + ' ' + (o.size || 12) + 'px ' + FONT;
    x.fillStyle = o.color || C.muted;
    x.textAlign = o.align || 'left';
    x.textBaseline = o.base || 'alphabetic';
    if (o.halo) { x.strokeStyle = o.halo; x.lineWidth = 4; x.strokeText(s, px, py); }
    x.fillText(s, px, py);
  }
  function line(x, pts, color, width, dash) {
    x.beginPath();
    let pen = false;
    pts.forEach(p => {
      if (!isFinite(p[1])) { pen = false; return; }
      if (pen) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]);
      pen = true;
    });
    x.strokeStyle = color; x.lineWidth = width || 2; x.setLineDash(dash || []); x.stroke(); x.setLineDash([]);
  }
  const seg = (x, x0, y0, x1, y1, color, width, dash) => line(x, [[x0, y0], [x1, y1]], color, width, dash);
  function dot(x, px, py, r, color, ring) {
    x.beginPath(); x.arc(px, py, r + (ring ? 2 : 0), 0, 7); x.fillStyle = ring || color; x.fill();
    if (ring) { x.beginPath(); x.arc(px, py, r, 0, 7); x.fillStyle = color; x.fill(); }
  }
  function bar(x, px, y, w, y0, color) { // rounded at the data end, square at the baseline
    const h = y0 - y;
    if (h <= 0.3 || w <= 0) return; // nothing to draw, or the page has no width yet
    const r = Math.min(4, h, w / 2);
    x.beginPath(); x.moveTo(px, y0); x.lineTo(px, y + r); x.arcTo(px, y, px + r, y, r);
    x.lineTo(px + w - r, y); x.arcTo(px + w, y, px + w, y + r, r); x.lineTo(px + w, y0); x.closePath();
    x.fillStyle = color; x.fill();
  }
  function niceTicks(max, n) {
    const raw = max / n, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    const step = (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p, out = [];
    for (let v = 0; v <= max * 1.0001; v += step) out.push(v);
    return out;
  }
  const tick = v => v >= 1e4 ? (v / 1e3) + 'K' : v >= 1 || v === 0 ? group(v) : String(+v.toPrecision(2));

  /* A plot frame with one x and one y scale.
     o: {x:[min,max], y:[min,max], logY, xt, yt (ticks), xf, yf (formats), xl, yl (labels), m (margins)} */
  function frame(id, o) {
    const f = fit($(id)), x = f.x, m = Object.assign({ l: 48, r: 12, t: 24, b: 36 }, o.m);
    const X0 = m.l, X1 = f.w - m.r, Y0 = f.h - m.b, Y1 = m.t;
    const lg = Math.log10, ty = o.logY ? lg : v => v;
    f.X = v => X0 + (v - o.x[0]) / (o.x[1] - o.x[0]) * (X1 - X0);
    f.Y = v => Y0 - (ty(v) - ty(o.y[0])) / (ty(o.y[1]) - ty(o.y[0])) * (Y0 - Y1);
    f.invX = p => o.x[0] + (p - X0) / (X1 - X0) * (o.x[1] - o.x[0]);
    f.x0 = X0; f.x1 = X1; f.y0 = Y0; f.y1 = Y1;
    (o.yt || []).forEach(v => {
      seg(x, X0, f.Y(v), X1, f.Y(v), C.grid, 1);
      text(x, (o.yf || tick)(v), X0 - 6, f.Y(v), { align: 'right', base: 'middle' });
    });
    seg(x, X0, Y0, X1, Y0, C.border, 1);
    o.xt.forEach(v => text(x, (o.xf || String)(v), f.X(v), Y0 + 15, { align: 'center' }));
    if (o.xl) text(x, o.xl, X1, f.h - 4, { align: 'right' });
    if (o.yl) text(x, o.yl, 2, 12);
    f.clip = fn => { x.save(); x.beginPath(); x.rect(X0, Y1 - 2, X1 - X0, Y0 - Y1 + 2); x.clip(); fn(); x.restore(); };
    return f;
  }
  const Z_TICKS = [0, 0.5, 1, 1.5, 2], zf = v => v.toFixed(1);
  const zLabel = () => t('redshift z', '红移 z');

  // ---------- Tooltip ----------
  const tip = $('tip');
  let tipOwner = null;
  function showTip(e, id, title, rows) {
    tipOwner = id;
    tip.textContent = '';
    const b = document.createElement('b'); b.textContent = title; tip.appendChild(b);
    rows.forEach(r => { const d = document.createElement('div'); d.textContent = r; tip.appendChild(d); });
    tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = clamp(e.clientX + 14, 6, window.innerWidth - w - 6) + 'px';
    tip.style.top = (e.clientY - h - 12 < 6 ? e.clientY + 18 : e.clientY - h - 12) + 'px';
  }
  const hover = {};
  // read(px, py) returns {key, title, rows} or null
  function hoverable(id, draw, read) {
    const cv = $(id);
    const off = () => { if (tipOwner === id) { tip.hidden = true; tipOwner = null; } if (hover[id] != null) { hover[id] = null; draw(); } };
    const on = e => {
      const r = cv.getBoundingClientRect(), hit = read(e.clientX - r.left, e.clientY - r.top);
      if (!hit) { off(); return; }
      if (hover[id] !== hit.key) { hover[id] = hit.key; draw(); }
      showTip(e, id, hit.title, hit.rows);
    };
    cv.addEventListener('pointermove', on);
    cv.addEventListener('pointerdown', on);
    cv.addEventListener('pointerleave', off);
    cv.addEventListener('pointercancel', off);
  }
  window.addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });

  // ---------- Shared state ----------
  const p = Object.assign({}, M.FIDUCIAL);
  const refModel = M.compute(M.FIDUCIAL), refBins = M.binCounts(refModel, BINS), refTotal = M.sum(refBins);
  let cur = refModel, curBins = refBins, curTotal = refTotal;
  let active = 'survey';
  const binName = b => 'z = ' + (b * DZ).toFixed(1) + '–' + ((b + 1) * DZ).toFixed(1);
  const zToBin = z => clamp(Math.floor(z / DZ), 0, BINS - 1);

  function recompute() {
    cur = M.compute(p); curBins = M.binCounts(cur, BINS); curTotal = M.sum(curBins);
  }
  function showSliders() {
    M.NAMES.forEach((k, i) => { $(k).value = p[k]; $(k + '-out').textContent = p[k].toFixed(DIGITS[i]); });
  }

  // ---------- 1. Survey ----------
  const sv = { front: 0, playing: false, seed: 5, found: [], missed: [], share: 1, showMissed: false, last: 0 };
  const CONE_M = { l: 40, r: 12 };
  function hash(a, b, c) { // independent random numbers for each seed, redshift cell and mass cell
    let h = Math.imul(a + 1, 73856093) ^ Math.imul(b + 1, 19349663) ^ Math.imul(c + 1, 83492791);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    return M.rng((h ^ (h >>> 16)) >>> 0);
  }
  function makeSky() {
    // Each small cell of redshift and mass keeps its own random numbers, so a moving slider adds or
    // removes clusters instead of reshuffling the whole sky.
    const n = 80, r = M.compute(p, { intervals: n, table: true }), dz = M.Z_MAX / n;
    sv.share = curTotal > 4000 ? 10 : 1;
    sv.found = []; sv.missed = [];
    for (let i = 1; i < n; i++) {
      for (let j = 0; j < r.lnM.length; j++) {
        const vol = r.dVdz[i] * dz * r.dlnM / sv.share;
        [[r.detected[i][j], sv.found, 0], [r.lnM[j] < 14.5 * LN10 ? 0 : r.all[i][j] - r.detected[i][j], sv.missed, 1]].forEach(s => {
          const mean = s[0] * vol;
          if (mean < 1e-7) return;
          const rand = hash(sv.seed, i * 2 + s[2], j), k = M.poissonInverse(mean, rand());
          for (let q = 0; q < k; q++) {
            const c = { z: (i - 0.5 + rand()) * dz, m: (r.lnM[j] + (rand() - 0.5) * r.dlnM) / LN10, y: 2 * rand() - 1 };
            if (s[2] === 0 || c.m > 14.6) s[1].push(c);
          }
        });
      }
    }
    const dMax = cur.background.distance(M.Z_MAX);
    sv.half = z => cur.background.distance(z) / dMax;
  }
  function lookback(z) { // Gyr
    let s = 0;
    const n = 40, E = cur.background.E;
    for (let i = 0; i <= n; i++) { const a = z * i / n; s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) / ((1 + a) * E(a)); }
    return 977.8 / p.H0 * s * z / n / 3;
  }
  function drawSurvey() {
    const f = fit($('cv-cone')), x = f.x, mid = f.h / 2, H = f.h / 2 - 14;
    const X = z => CONE_M.l + z / M.Z_MAX * (f.w - CONE_M.l - CONE_M.r);
    const wedge = to => {
      x.beginPath(); x.moveTo(X(0), mid);
      for (let i = 0; i <= 40; i++) { const z = to * i / 40; x.lineTo(X(z), mid - H * sv.half(z)); }
      for (let i = 40; i >= 0; i--) { const z = to * i / 40; x.lineTo(X(z), mid + H * sv.half(z)); }
      x.closePath();
    };
    wedge(M.Z_MAX); x.fillStyle = C.card; x.fill(); x.strokeStyle = C.border; x.lineWidth = 1; x.stroke();
    if (sv.front > 0) { wedge(sv.front); x.globalAlpha = 0.08; x.fillStyle = C.c1; x.fill(); x.globalAlpha = 1; }
    const place = c => [X(c.z), mid + c.y * (H - 5) * sv.half(c.z)];
    if (sv.showMissed) {
      x.strokeStyle = C.muted; x.lineWidth = 1; x.globalAlpha = 0.55;
      sv.missed.forEach(c => { if (c.z < sv.front) { const q = place(c); x.beginPath(); x.arc(q[0], q[1], 2.2, 0, 7); x.stroke(); } });
      x.globalAlpha = 1;
    }
    let found = 0;
    const scale = clamp(f.w / 800, 0.6, 1);
    const bins = new Float64Array(BINS);
    sv.found.forEach(c => {
      if (c.z >= sv.front) return;
      found++; bins[zToBin(c.z)]++;
      const q = place(c), fresh = sv.playing ? clamp(1 - (sv.front - c.z) / 0.06, 0, 1) : 0;
      x.globalAlpha = 0.85;
      dot(x, q[0], q[1], (clamp(1.6 + 4.5 * (c.m - 14.6), 1.4, 5) + 1.5 * fresh) * scale, C.c1);
    });
    x.globalAlpha = 1;
    if (sv.front > 0 && sv.front < M.Z_MAX) {
      const h = H * sv.half(sv.front);
      seg(x, X(sv.front), mid - h, X(sv.front), mid + h, C.fg, 1.5);
    }
    dot(x, X(0), mid, 4, C.fg);
    text(x, t('you', '你'), X(0) - 9, mid + 4, { align: 'right', color: C.fg, weight: 600 });

    // histogram on the same redshift axis
    const top = Math.max(M.sum(curBins) ? Math.max.apply(null, curBins) : 1, Math.max.apply(null, bins) * sv.share, 1) * 1.15;
    const g = frame('cv-found', { x: [0, M.Z_MAX], y: [0, top], yt: niceTicks(top, 3), xt: Z_TICKS, xf: zf, xl: zLabel(),
      yl: t('clusters per bin of 0.1 in redshift', '每 0.1 红移区间里的星系团个数'), m: { l: CONE_M.l, r: CONE_M.r } });
    const bw = Math.min(24, g.X(DZ) - g.X(0) - 2);
    for (let b = 0; b < BINS; b++) {
      const c = g.X((b + 0.5) * DZ);
      bar(g.x, c - bw / 2, g.Y(bins[b] * sv.share), bw, g.y0, C.c1);
      const e = g.Y(curBins[b]);
      seg(g.x, g.X(b * DZ), e, g.X((b + 1) * DZ), e, C.muted, 1.5, [4, 3]);
    }
    sv.bins = bins; sv.frame = g;

    $('sv-found').textContent = (sv.share > 1 ? '≈ ' : '') + group(found * sv.share);
    $('sv-expected').textContent = count(curTotal);
    $('sv-z').textContent = 'z = ' + sv.front.toFixed(2);
    $('sv-age').textContent = t(lookback(sv.front).toFixed(1) + ' Gyr ago', (lookback(sv.front) * 10).toFixed(0) + ' 亿年前');
    $('sv-share').textContent = sv.share > 1 ? t('found; each dot stands for 10 clusters', '已找到；每个点代表 10 个星系团') : t('found; one dot, one cluster', '已找到；一个点就是一个星系团');
    $('sv-missed-key').hidden = !sv.showMissed;
    $('cv-cone').setAttribute('aria-label', t('Simulated clusters in the survey cone', '巡天锥里的模拟星系团'));
    $('cv-found').setAttribute('aria-label', t('Histogram of found clusters per redshift bin', '每个红移区间找到的星系团个数直方图'));
    $('sv-play').textContent = sv.playing ? t('Pause', '暂停') : sv.front >= M.Z_MAX ? t('Survey again', '重新巡天') : sv.front > 0 ? t('Continue', '继续') : t('Start survey', '开始巡天');
  }
  function surveyTick(now) {
    if (!sv.playing || active !== 'survey') { sv.last = 0; return; }
    if (sv.last) sv.front = Math.min(M.Z_MAX, sv.front + Math.min(now - sv.last, 60) / 1000 * (sv.front < 1 ? 0.13 : 0.3));
    sv.last = now;
    if (sv.front >= M.Z_MAX) sv.playing = false;
    drawSurvey();
    requestAnimationFrame(surveyTick);
  }
  function startSurvey() { if (sv.front >= M.Z_MAX) sv.front = 0; sv.playing = true; sv.last = 0; requestAnimationFrame(surveyTick); }
  $('sv-play').addEventListener('click', () => { if (sv.playing) { sv.playing = false; drawSurvey(); } else startSurvey(); });
  $('sv-new').addEventListener('click', () => { sv.seed++; makeSky(); if (sv.playing) return; sv.front = calm ? M.Z_MAX : 0; if (calm) drawSurvey(); else startSurvey(); });
  $('sv-missed').addEventListener('change', e => { sv.showMissed = e.target.checked; drawSurvey(); });
  hoverable('cv-found', drawSurvey, (px) => {
    const z = sv.frame.invX(px);
    if (z < 0 || z > M.Z_MAX) return null;
    const b = zToBin(z);
    return { key: b, title: binName(b), rows: [t('found: ', '已找到：') + group(sv.bins[b] * sv.share), t('expected: ', '平均应有：') + count(curBins[b])] };
  });

  // ---------- 2. Ingredients ----------
  const ing = { z: 0.35, playing: false, dir: 1, last: 0 };
  let ingTable = null, ingFrames = {};
  function drawIngredients() {
    const n = 200;
    if (!ingTable || ingTable.of !== cur) ingTable = { of: cur, r: M.compute(p, { intervals: n, table: true }) };
    const r = ingTable.r, i = Math.round(ing.z / M.Z_MAX * n), z = r.z[i], zs = Array.from(r.z);
    const V = r.dVdz[i] / 1e9, N = r.dNdz[i];
    $('ing-z').value = ing.z;
    $('ing-z-out').textContent = 'z = ' + z.toFixed(2);
    $('ing-v').textContent = V.toFixed(V < 10 ? 1 : 0);
    $('ing-n').textContent = count(N / V);
    $('ing-p').textContent = count(N);
    $('ing-play').textContent = ing.playing ? t('Pause', '暂停') : t('Play', '播放');
    const mark = (f, v, label) => {
      seg(f.x, f.X(z), f.y0, f.X(z), f.Y(v), C.muted, 1);
      dot(f.x, f.X(z), f.Y(v), 5, C.c1, C.bg);
      const right = z < 1.2;
      text(f.x, label, f.X(z) + (right ? 10 : -10), Math.max(f.Y(v) - 8, f.y1 + 8), { align: right ? 'left' : 'right', color: C.fg, weight: 600, halo: C.bg });
    };
    const topV = r.dVdz[n] / 1e9 * 1.1;
    let f = frame('cv-vol', { x: [0, 2], y: [0, topV], yt: niceTicks(topV, 4), xt: Z_TICKS, xf: zf, xl: zLabel(), yl: t('(Gpc/h)³ per unit redshift', '(Gpc/h)³ / 单位红移') });
    line(f.x, zs.map((a, k) => [f.X(a), f.Y(r.dVdz[k] / 1e9)]), C.c1);
    mark(f, V, V.toFixed(V < 10 ? 1 : 0));
    ingFrames.vol = f;

    const lm = Array.from(r.lnM).map(v => v / LN10), unit = 1e9 * LN10, xm = [13.6, 15.6];
    f = frame('cv-mf', { x: xm, y: [0.1, 1e6], logY: true, yt: [0.1, 10, 1e3, 1e5], yf: v => ({ 0.1: '0.1', 10: '10', 1000: '1,000', 100000: '100K' })[v],
      xt: [14, 14.5, 15, 15.5], xl: 'log₁₀ M [M☉/h]', yl: t('per (Gpc/h)³ and per factor 10 in mass', '每 (Gpc/h)³、每 10 倍质量区间') });
    f.clip(() => {
      const curve = row => lm.map((m, k) => [f.X(m), f.Y(Math.max(row[k] * unit, 1e-9))]);
      const det = curve(r.detected[i]);
      f.x.beginPath(); det.forEach((q, k) => k ? f.x.lineTo(q[0], q[1]) : f.x.moveTo(q[0], q[1]));
      f.x.lineTo(det[det.length - 1][0], f.y0 + 1e4); f.x.lineTo(det[0][0], f.y0 + 1e4); f.x.closePath();
      f.x.globalAlpha = 0.12; f.x.fillStyle = C.c2; f.x.fill(); f.x.globalAlpha = 1;
      line(f.x, curve(r.all[2]), C.muted, 1.5, [6, 4]);
      line(f.x, curve(r.all[i]), C.c1);
      line(f.x, det, C.c2);
    });
    ingFrames.mf = { f: f, lm: lm, i: i, unit: unit };

    f = frame('cv-sel', { x: xm, y: [0, 1], yt: [0, 0.5, 1], yf: v => v * 100 + '%', xt: [14, 14.5, 15, 15.5], xl: 'log₁₀ M [M☉/h]', yl: t('chance of detection', '探测概率') });
    seg(f.x, f.X(14.8), f.y0, f.X(14.8), f.Y(0.5), C.muted, 1.5, [6, 4]);
    const sel = [];
    for (let m = xm[0]; m <= xm[1] + 1e-9; m += 0.02) sel.push([f.X(m), f.Y(M.selection(m * LN10, z))]);
    line(f.x, sel, C.c1);
    dot(f.x, f.X(14.8), f.Y(0.5), 5, C.c1, C.bg);
    text(f.x, t('one half at 14.8', '14.8 处为一半'), f.X(14.8) + 12, f.Y(0.5) + 14, { color: C.fg, weight: 600, halo: C.bg });
    ingFrames.sel = f;

    const topN = Math.max(Math.max.apply(null, r.dNdz) * 1.2, 1);
    f = frame('cv-dndz', { x: [0, 2], y: [0, topN], yt: niceTicks(topN, 4), xt: Z_TICKS, xf: zf, xl: zLabel(), yl: t('clusters per unit redshift, whole sky', '个 / 单位红移，全天') });
    line(f.x, zs.map((a, k) => [f.X(a), f.Y(r.dNdz[k])]), C.c1);
    mark(f, N, count(N));
    ingFrames.dndz = f;
    [['vol', t('Volume per unit redshift against redshift', '单位红移体积随红移的变化')], ['mf', t('Mass function at this redshift', '该红移处的质量函数')],
      ['sel', t('Detection probability against mass', '探测概率随质量的变化')], ['dndz', t('dN/dz against redshift', 'dN/dz 随红移的变化')]]
      .forEach(a => $('cv-' + a[0]).setAttribute('aria-label', a[1]));
  }
  const atZ = (name, value) => px => {
    const z = ingFrames[name].invX(px);
    if (z < 0 || z > 2) return null;
    const k = Math.round(z * 100);
    return { key: null, title: value(ingTable.r, k), rows: ['z = ' + ingTable.r.z[k].toFixed(2)] };
  };
  const still = () => {};
  hoverable('cv-vol', still, atZ('vol', (r, k) => (r.dVdz[k] / 1e9).toFixed(1) + ' (Gpc/h)³'));
  hoverable('cv-dndz', still, atZ('dndz', (r, k) => count(r.dNdz[k]) + t(' per unit redshift', ' 个 / 单位红移')));
  hoverable('cv-sel', still, px => {
    const m = ingFrames.sel.invX(px);
    return m < 13.6 || m > 15.6 ? null : { key: null, title: (100 * M.selection(m * LN10, ing.z)).toFixed(1) + '%', rows: ['log₁₀ M = ' + m.toFixed(2)] };
  });
  hoverable('cv-mf', still, px => {
    const q = ingFrames.mf, m = q.f.invX(px);
    if (m < 13.6 || m > 15.6) return null;
    let k = 0;
    q.lm.forEach((v, j) => { if (Math.abs(v - m) < Math.abs(q.lm[k] - m)) k = j; });
    return { key: null, title: 'log₁₀ M = ' + q.lm[k].toFixed(2), rows: [t('all: ', '全部：') + count(ingTable.r.all[q.i][k] * q.unit), t('detected: ', '能探测到：') + count(ingTable.r.detected[q.i][k] * q.unit)] };
  });
  function ingTick(now) {
    if (!ing.playing || active !== 'ingredients') { ing.last = 0; return; }
    if (ing.last) {
      ing.z += ing.dir * Math.min(now - ing.last, 60) / 1000 * 0.22;
      if (ing.z > 1.6) { ing.z = 1.6; ing.dir = -1; }
      if (ing.z < 0.02) { ing.z = 0.02; ing.dir = 1; }
    }
    ing.last = now;
    drawIngredients();
    requestAnimationFrame(ingTick);
  }
  $('ing-play').addEventListener('click', () => { ing.playing = !ing.playing; if (ing.playing) requestAnimationFrame(ingTick); else drawIngredients(); });
  $('ing-z').addEventListener('input', e => { ing.playing = false; ing.z = +e.target.value; drawIngredients(); });

  // ---------- 3. Knobs ----------
  const kn = { mode: 'N' };
  function drawKnobs() {
    const N = kn.mode === 'N', shown = b => N ? b : null;
    const peak = N ? Math.max(Math.max.apply(null, curBins), Math.max.apply(null, refBins)) : Math.max(Math.max.apply(null, cur.dNdz), Math.max.apply(null, refModel.dNdz));
    const top = peak * 1.12;
    $('kn-title').textContent = N ? t('Clusters in each redshift bin, whole sky', '每个红移区间里的星系团个数，全天') : t('dN/dz: clusters per unit redshift, whole sky', 'dN/dz：每单位红移的星系团个数，全天');
    const f = frame('cv-knobs', { x: [0, 2], y: [0, top], yt: niceTicks(top, 5), xt: Z_TICKS, xf: zf, xl: zLabel(),
      yl: N ? t('number of clusters (bins of 0.1)', '星系团个数（区间宽 0.1）') : t('dN/dz (a rate, not a number)', 'dN/dz（是密度，不是个数）') });
    kn.frame = f;
    if (N) {
      const bw = Math.min(24, f.X(DZ) - f.X(0) - 2), steps = [];
      for (let b = 0; b < BINS; b++) {
        f.x.globalAlpha = hover['cv-knobs'] == null || hover['cv-knobs'] === b ? 1 : 0.55;
        bar(f.x, f.X((b + 0.5) * DZ) - bw / 2, f.Y(shown(curBins[b])), bw, f.y0, C.c1);
        steps.push([f.X(b * DZ), f.Y(refBins[b])], [f.X((b + 1) * DZ), f.Y(refBins[b])]);
      }
      f.x.globalAlpha = 1;
      line(f.x, steps, C.muted, 1.5, [6, 4]);
    } else {
      const curve = r => Array.from(r.z).map((z, i) => [f.X(z), f.Y(r.dNdz[i])]);
      const pts = curve(cur);
      f.x.beginPath(); pts.forEach((q, i) => i ? f.x.lineTo(q[0], q[1]) : f.x.moveTo(q[0], q[1])); f.x.closePath();
      f.x.globalAlpha = 0.1; f.x.fillStyle = C.c1; f.x.fill(); f.x.globalAlpha = 1;
      line(f.x, pts, C.c1);
      line(f.x, curve(refModel), C.muted, 1.5, [6, 4]);
      const h = hover['cv-knobs'];
      if (h != null) { seg(f.x, f.X(cur.z[h]), f.y0, f.X(cur.z[h]), f.y1, C.muted, 1); dot(f.x, f.X(cur.z[h]), f.Y(cur.dNdz[h]), 4, C.c1, C.bg); }
    }
    $('cv-knobs').setAttribute('aria-label', t('Chart: ' + count(curTotal) + ' clusters in total, reference ' + count(refTotal), '图：总数 ' + count(curTotal) + '，参考值 ' + count(refTotal)));

    const ratio = curTotal / refTotal, cum = [];
    let s = 0, med = 0;
    for (let b = 0; b < BINS; b++) { cum.push(s); s += curBins[b]; }
    for (let b = 0; b < BINS; b++) if (cum[b] <= s / 2 && cum[b] + curBins[b] >= s / 2) med = (b + (s / 2 - cum[b]) / curBins[b]) * DZ;
    $('kn-total').textContent = count(curTotal);
    $('kn-ratio').textContent = Math.abs(ratio - 1) < 0.0005 ? t('same', '相同') : ratio >= 2 ? '× ' + ratio.toFixed(1) : ratio <= 0.1 ? '÷ ' + group(1 / ratio) : signed((ratio - 1) * 100, 0) + '%';
    $('kn-median').textContent = med.toFixed(2);
    $('kn-far').textContent = count(M.sum(curBins.slice(10)));

    const tb = $('kn-table');
    tb.textContent = '';
    const row = (cells, tag) => { const tr = tb.insertRow(); cells.forEach((c, i) => { const d = document.createElement(tag); d.textContent = c; if (i) d.className = 'num'; tr.appendChild(d); }); };
    row([t('Redshift', '红移'), t('Your universe', '你设的宇宙'), t('Reference', '参考值')], 'th');
    for (let b = 0; b < BINS; b++) row([(b * DZ).toFixed(1) + '–' + ((b + 1) * DZ).toFixed(1), count(curBins[b]), count(refBins[b])], 'td');
    row([t('Total', '总数'), count(curTotal), count(refTotal)], 'td');
    drawSens(); drawMap();
  }
  hoverable('cv-knobs', () => { if (active === 'knobs') drawKnobs(); }, px => {
    const z = kn.frame.invX(px);
    if (z < 0 || z > 2) return null;
    if (kn.mode === 'N') { const b = zToBin(z); return { key: b, title: binName(b), rows: [t('your universe: ', '你设的宇宙：') + count(curBins[b]), t('reference: ', '参考值：') + count(refBins[b])] }; }
    const k = Math.round(z / 2 * (cur.z.length - 1));
    return { key: k, title: 'z = ' + cur.z[k].toFixed(2), rows: [t('your universe: ', '你设的宇宙：') + count(cur.dNdz[k]), t('reference: ', '参考值：') + count(refModel.dNdz[k])] };
  });
  function drawSens() {
    const f = fit($('cv-sens')), x = f.x;
    const gain = M.NAMES.map(k => { const q = Object.assign({}, p); q[k] *= 1.01; return 100 * (M.total(q) / curTotal - 1); });
    const left = 44, right = 58, lo = Math.min(0, Math.min.apply(null, gain)), hi = Math.max.apply(null, gain);
    const pad = lo < 0 ? 46 : 0, X = v => left + pad + (v - lo) / (hi - lo) * (f.w - left - right - pad), rh = f.h / 3;
    gain.forEach((g, i) => {
      const y = rh * (i + 0.5), a = X(0), b = X(g), r = Math.min(4, Math.abs(b - a));
      text(x, PLAIN[i], 4, y, { base: 'middle', color: C.fg, weight: 600, size: 14 });
      x.beginPath(); // bar rounded at its data end only
      if (g >= 0) x.roundRect(a, y - 11, b - a, 22, [0, r, r, 0]); else x.roundRect(b, y - 11, a - b, 22, [r, 0, 0, r]);
      x.fillStyle = C.c1; x.fill();
      text(x, signed(g, 1) + '%', g >= 0 ? b + 6 : b - 6, y, { base: 'middle', align: g >= 0 ? 'left' : 'right', color: C.fg, weight: 600 });
    });
    seg(x, X(0), 4, X(0), f.h - 4, C.border, 1);
    $('cv-sens').setAttribute('aria-label', gain.map((g, i) => PLAIN[i] + ' ' + signed(g, 1) + '%').join(', '));
  }

  // The map of totals is filled a few rows per frame, so the sliders stay smooth
  const NG = 29, map = { h: null, v: new Float64Array(NG * NG), next: NG, ticking: false };
  const gridOm = i => 0.2 + 0.2 * i / (NG - 1), gridS8 = j => 0.6 + 0.4 * j / (NG - 1);
  function fillMap() {
    map.ticking = false;
    if (active !== 'knobs') return;
    const end = performance.now() + 10;
    while (map.next < NG && performance.now() < end) {
      const om = gridOm(map.next);
      // the shape in sigma8 is smooth, so every column is computed directly
      for (let j = 0; j < NG; j++) map.v[j * NG + map.next] = Math.log10(M.total({ H0: map.h, Om0: om, sigma8: gridS8(j) }, { intervals: 40 }));
      map.next++;
    }
    drawMap();
  }
  function contour(v, nx, ny, level, X, Y, x) { // marching squares, straight segments
    const cut = (a, b) => (level - a) / (b - a);
    x.beginPath();
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = v[j * nx + i], b = v[j * nx + i + 1], c = v[(j + 1) * nx + i + 1], d = v[(j + 1) * nx + i], q = [];
      if ((a < level) !== (b < level)) q.push([i + cut(a, b), j]);
      if ((b < level) !== (c < level)) q.push([i + 1, j + cut(b, c)]);
      if ((d < level) !== (c < level)) q.push([i + cut(d, c), j + 1]);
      if ((a < level) !== (d < level)) q.push([i, j + cut(a, d)]);
      for (let k = 0; k + 1 < q.length; k += 2) { x.moveTo(X(q[k][0]), Y(q[k][1])); x.lineTo(X(q[k + 1][0]), Y(q[k + 1][1])); }
    }
    x.stroke();
  }
  const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const mix = (a, b, f) => a.map((v, i) => Math.round(v + (b[i] - v) * f));
  function drawMap() {
    const h = Math.round(p.H0);
    if (map.h !== h) { map.h = h; map.next = 0; }
    if (map.next < NG && !map.ticking) { map.ticking = true; requestAnimationFrame(fillMap); }
    const f = frame('cv-map', { x: [0.2, 0.4], y: [0.6, 1], yt: [0.6, 0.7, 0.8, 0.9, 1], yf: zf, xt: [0.2, 0.25, 0.3, 0.35, 0.4], xf: v => v.toFixed(2), xl: 'Ωₘ', yl: 'σ₈', m: { l: 34, t: 28, r: 18 } });
    map.frame = f;
    const x = f.x, w = f.x1 - f.x0, hh = f.y0 - f.y1;
    if (map.next >= NG) {
      const off = document.createElement('canvas'); off.width = off.height = NG;
      const o = off.getContext('2d'), im = o.createImageData(NG, NG), lo = hex(C.bg), hi = hex(C.c1);
      for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) {
        const c = mix(lo, hi, clamp(map.v[j * NG + i] / 5, 0, 1)), q = ((NG - 1 - j) * NG + i) * 4;
        im.data[q] = c[0]; im.data[q + 1] = c[1]; im.data[q + 2] = c[2]; im.data[q + 3] = 255;
      }
      o.putImageData(im, 0, 0);
      x.save(); x.beginPath(); x.rect(f.x0, f.y1, w, hh); x.clip();
      x.imageSmoothingEnabled = true;
      const s = NG / (NG - 1); // pixel centres sit on the grid points
      x.drawImage(off, f.x0 - w * (s - 1) / 2, f.y1 - hh * (s - 1) / 2, w * s, hh * s);
      const X = i => f.x0 + i / (NG - 1) * w, Y = j => f.y0 - j / (NG - 1) * hh;
      x.strokeStyle = C.fg; x.lineWidth = 1; x.globalAlpha = 0.55;
      [1, 2, 3, 4].forEach(l => contour(map.v, NG, NG, l, X, Y, x));
      x.globalAlpha = 1; x.strokeStyle = C.c2; x.lineWidth = 2.5;
      contour(map.v, NG, NG, Math.log10(refTotal), X, Y, x);
      x.restore();
      [1, 2, 3, 4].forEach(l => { // label each line where it crosses a fixed column
        const i = [8, 13, 20, 24][l - 1];
        for (let j = 0; j < NG - 1; j++) {
          const a = map.v[j * NG + i], b = map.v[(j + 1) * NG + i];
          if (a < l && b >= l) text(x, group(Math.pow(10, l)), X(i), Y(j + (l - a) / (b - a)) - 3, { align: 'center', color: C.fg, weight: 600, halo: C.dark ? 'rgba(15,18,24,.55)' : 'rgba(248,250,252,.7)' });
        }
      });
    } else text(x, t('computing…', '计算中…'), (f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2, { align: 'center' });
    dot(x, f.X(p.Om0), f.Y(p.sigma8), 6, C.fg, C.card);
    $('cv-map').setAttribute('aria-label', t('Map of the total number against Ωm and σ8', '总数随 Ωm 和 σ8 变化的图'));
  }
  (function () {
    const cv = $('cv-map');
    let down = false;
    const move = e => {
      const r = cv.getBoundingClientRect(), f = map.frame;
      p.Om0 = clamp(Math.round(1000 * f.invX(e.clientX - r.left)) / 1000, 0.2, 0.4);
      p.sigma8 = clamp(Math.round(1000 * (0.6 + (f.y0 - (e.clientY - r.top)) / (f.y0 - f.y1) * 0.4)) / 1000, 0.6, 1);
      changed();
    };
    cv.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { down = true; cv.setPointerCapture(e.pointerId); move(e); } });
    cv.addEventListener('pointermove', e => { if (down) move(e); });
    cv.addEventListener('pointerup', () => { down = false; });
    cv.addEventListener('click', e => { if (e.pointerType !== 'mouse') move(e); }); // a tap; swipes still scroll
  })();

  // ---------- 4. Fit ----------
  const WALKERS = 24, BURN = 200, STEPS = 2000;
  const ft = { sky: 1, prior: 'gauss', seed: 7, trace: 1, sampler: null, running: false, frames: 0, drawn: 0, range: null };
  const LO = M.LOWER, HI = M.UPPER;
  function resetFit() {
    const rand = M.rng(ft.seed * 7919);
    ft.truth = [p.H0, p.Om0, p.sigma8];
    ft.data = Array.from(curBins).map(m => M.poissonInverse(m * ft.sky, rand()));
    ft.sampler = new M.Sampler({ data: ft.data, sky: ft.sky, h0Prior: ft.prior === 'gauss' ? [70, 1] : null }, WALKERS, ft.seed * 104729 + 11);
    ft.history = [[], [], []]; ft.range = null; ft.running = false; ft.stats = null;
    record();
  }
  function record() { ft.sampler.pos.forEach(q => { for (let k = 0; k < 3; k++) ft.history[k].push(q[k]); }); }
  function summarise() { // percentiles and correlations from the steps after the burn-in
    const from = BURN * WALKERS;
    if (ft.sampler.steps < BURN + 60) { ft.stats = null; return; }
    ft.stats = ft.history.map(h => {
      const a = Float64Array.from(h.slice(from)).sort(), q = f => a[Math.min(a.length - 1, Math.floor(f * a.length))];
      return { lo: q(0.16), mid: q(0.5), hi: q(0.84) };
    });
    const target = ft.stats.map((s, k) => {
      const w = Math.max(s.hi - s.lo, 1e-4) / 2;
      return [Math.max(LO[k], Math.min(s.mid - 4 * w, ft.truth[k] - w)), Math.min(HI[k], Math.max(s.mid + 4 * w, ft.truth[k] + w))];
    });
    if (!ft.range) ft.range = LO.map((l, k) => [l, HI[k]]);
    const pull = ft.running && !calm ? 0.25 : 1; // glide from the full range to the posterior
    ft.range = ft.range.map((r, k) => [r[0] + (target[k][0] - r[0]) * pull, r[1] + (target[k][1] - r[1]) * pull]);
  }
  function fitTick() {
    if (!ft.running || active !== 'fit') return;
    ft.frames++;
    const s = ft.sampler;
    if (s.steps < 60) { if (ft.frames % 4 === 0) { s.step(); record(); } } // slow start, so the search can be seen
    else {
      const end = performance.now() + 12;
      do { s.step(); record(); } while (performance.now() < end && s.steps < STEPS);
    }
    if (s.steps >= STEPS) ft.running = false;
    const now = performance.now();
    if (s.steps < 60 || now - ft.drawn > 160 || !ft.running) { ft.drawn = now; drawFit(); }
    requestAnimationFrame(fitTick);
  }
  function blur(a, n) {
    const out = new Float64Array(n * n), w = [0.25, 0.5, 0.25];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let s = 0;
      for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) s += w[u + 1] * w[v + 1] * a[clamp(j + u, 0, n - 1) * n + clamp(i + v, 0, n - 1)];
      out[j * n + i] = s;
    }
    return out;
  }
  function drawCorner() {
    const cv = $('cv-corner');
    cv.style.height = Math.round(Math.min(cv.clientWidth, 520)) + 'px';
    const f = fit(cv), x = f.x, L = 44, B = 40, T = 20, gap = 8;
    const sw = (f.w - L - 6 - 2 * gap) / 3, sh = (f.h - B - T - 2 * gap) / 3;
    const st = ft.stats, H = ft.history, from = st ? BURN * WALKERS : 0, n = H[0].length;
    const R = st ? ft.range : LO.map((l, k) => [l, HI[k]]);
    const pos = ft.sampler.pos, G = 30, small = sw < 110;
    for (let r = 0; r < 3; r++) for (let c = 0; c <= r; c++) {
      const x0 = L + c * (sw + gap), y1 = T + r * (sh + gap), y0 = y1 + sh;
      const X = v => x0 + (v - R[c][0]) / (R[c][1] - R[c][0]) * sw, Y = v => y0 - (v - R[r][0]) / (R[r][1] - R[r][0]) * sh;
      x.fillStyle = C.card; x.fillRect(x0, y1, sw, sh);
      x.save(); x.beginPath(); x.rect(x0, y1, sw, sh); x.clip();
      if (r === c) {
        seg(x, X(ft.truth[c]), y0, X(ft.truth[c]), y1, C.c2, 2);
        if (st) {
          const h = new Float64Array(G);
          for (let i = from; i < n; i++) { const b = Math.floor((H[c][i] - R[c][0]) / (R[c][1] - R[c][0]) * G); if (b >= 0 && b < G) h[b]++; }
          const top = Math.max.apply(null, h) * 1.15, pts = [];
          for (let b = 0; b < G; b++) pts.push([x0 + b / G * sw, y0 - h[b] / top * sh], [x0 + (b + 1) / G * sw, y0 - h[b] / top * sh]);
          x.beginPath(); x.moveTo(x0, y0); pts.forEach(q => x.lineTo(q[0], q[1])); x.lineTo(x0 + sw, y0); x.closePath();
          x.globalAlpha = 0.15; x.fillStyle = C.c1; x.fill(); x.globalAlpha = 1;
          line(x, pts, C.c1, 1.5);
          if (c === 0) {
            const flat = ft.prior === 'flat', area = (n - from) * (R[0][1] - R[0][0]) / G, curve = [];
            for (let i = 0; i <= 60; i++) {
              const v = R[0][0] + (R[0][1] - R[0][0]) * i / 60, d = flat ? 1 / 20 : Math.exp(-0.5 * (v - 70) * (v - 70)) / 2.5066;
              curve.push([X(v), y0 - d * area / top * sh]);
            }
            line(x, curve, C.muted, 1.5, [5, 4]);
          }
        } else pos.forEach(q => seg(x, X(q[c]), y0, X(q[c]), y0 - 12, C.c1, 1.5));
      } else {
        seg(x, X(ft.truth[c]), y0, X(ft.truth[c]), y1, C.c2, 1);
        seg(x, x0, Y(ft.truth[r]), x0 + sw, Y(ft.truth[r]), C.c2, 1);
        if (st) {
          let g = new Float64Array(G * G);
          for (let i = from; i < n; i++) {
            const a = Math.floor((H[c][i] - R[c][0]) / (R[c][1] - R[c][0]) * G), b = Math.floor((H[r][i] - R[r][0]) / (R[r][1] - R[r][0]) * G);
            if (a >= 0 && a < G && b >= 0 && b < G) g[b * G + a]++;
          }
          g = blur(blur(g, G), G);
          const sorted = Float64Array.from(g).sort().reverse(), tot = M.sum(g);
          let s = 0, l68 = 0, l95 = 0;
          for (let i = 0; i < sorted.length; i++) { s += sorted[i]; if (!l68 && s >= 0.68 * tot) l68 = sorted[i]; if (!l95 && s >= 0.95 * tot) { l95 = sorted[i]; break; } }
          x.fillStyle = C.c1;
          for (let b = 0; b < G; b++) for (let a = 0; a < G; a++) {
            const v = g[b * G + a];
            if (v < l95) continue;
            const xa = Math.round(x0 + a / G * sw), xb = Math.round(x0 + (a + 1) / G * sw);
            const ya = Math.round(y0 - (b + 1) / G * sh), yb = Math.round(y0 - b / G * sh);
            x.globalAlpha = v >= l68 ? 0.3 : 0.13; x.fillRect(xa, ya, xb - xa, yb - ya);
          }
          x.globalAlpha = 1; x.strokeStyle = C.c1; x.lineWidth = 1.5;
          const cx = i => x0 + (i + 0.5) / G * sw, cy = j => y0 - (j + 0.5) / G * sh;
          contour(g, G, G, l68, cx, cy, x); contour(g, G, G, l95, cx, cy, x);
        } else { // the last few positions, as a tail
          x.globalAlpha = 0.35;
          const back = Math.min(8, ft.sampler.steps);
          for (let w = 0; w < WALKERS; w++) {
            const tail = [];
            for (let q = back; q >= 0; q--) { const i = n - WALKERS * (q + 1) + w; tail.push([X(H[c][i]), Y(H[r][i])]); }
            line(x, tail, C.c1, 1);
          }
          x.globalAlpha = 1;
        }
        pos.forEach(q => dot(x, X(q[c]), Y(q[r]), small ? 2 : 3, C.c1, C.card));
      }
      x.restore();
      x.strokeStyle = C.border; x.lineWidth = 1; x.strokeRect(x0 + 0.5, y1 + 0.5, sw - 1, sh - 1);
      const span = R[c][1] - R[c][0], digits = c === 0 ? (span < 4 ? 1 : 0) : span < 0.05 ? 3 : 2;
      if (r === 2) {
        [0.2, 0.8].forEach(q => text(x, (R[c][0] + q * span).toFixed(digits), x0 + q * sw, y0 + 14, { align: 'center', size: 11 }));
        text(x, PLAIN[c], x0 + sw / 2, y0 + 32, { align: 'center', color: C.fg, weight: 600, size: 13 });
      }
      if (c === 0 && r > 0) {
        const sp = R[r][1] - R[r][0], d = sp < 0.05 ? 3 : 2;
        [0.2, 0.8].forEach(q => text(x, (R[r][0] + q * sp).toFixed(d), x0 - 5, y0 - q * sh, { align: 'right', base: 'middle', size: 11 }));
        text(x, PLAIN[r], x0 - 8, y0 - sh / 2, { align: 'right', base: 'middle', color: C.fg, weight: 600, size: 13 });
      }
    }
    cv.setAttribute('aria-label', t('Corner plot of H0, Ωm and σ8', 'H0、Ωm、σ8 的三角图'));
  }
  function drawFit() {
    summarise();
    drawCorner();
    const s = ft.sampler, n = s.steps;
    // data against predictions
    const top = Math.max(Math.max.apply(null, ft.data.map(d => d + Math.sqrt(d))), 2) * 1.2;
    let f = frame('cv-data', { x: [0, 2], y: [0, top], yt: niceTicks(top, 4), xt: Z_TICKS, xf: zf, xl: zLabel(), yl: t('clusters per bin', '每个区间的星系团个数') });
    f.clip(() => {
      f.x.globalAlpha = 0.4;
      s.pos.forEach(q => {
        const b = M.binCounts(M.compute(M.toParams(q), { intervals: 80 }), BINS);
        line(f.x, Array.from(b).map((v, i) => [f.X((i + 0.5) * DZ), f.Y(v * ft.sky)]), C.c1, 1.2);
      });
      f.x.globalAlpha = 1;
    });
    ft.data.forEach((d, i) => {
      const a = f.X((i + 0.5) * DZ), e = Math.sqrt(d);
      if (d) seg(f.x, a, f.Y(d - e), a, f.Y(d + e), C.c2, 1.5);
      dot(f.x, a, f.Y(d), 3.5, C.c2, C.bg);
    });
    ft.dataFrame = f;
    $('cv-data').setAttribute('aria-label', t('Simulated counts and the predictions of the walkers', '模拟的个数和行走者的预测'));
    // paths
    const k = ft.trace, xmax = Math.max(400, n), dg = k === 0 ? 0 : 2, step = Math.max(1, Math.ceil(n / 400)), h = ft.history[k];
    f = frame('cv-trace', { x: [0, xmax], y: [LO[k], HI[k]], yt: [LO[k], (LO[k] + HI[k]) / 2, HI[k]], yf: v => v.toFixed(dg),
      xt: xmax > 1000 ? [0, 500, 1000, 1500, 2000].filter(v => v <= xmax) : xmax > 400 ? [0, 200, 400, 600, 800, 1000].filter(v => v <= xmax) : [0, 100, 200, 300, 400], xl: t('step', '步数'), yl: PLAIN[k], m: { r: 20 } });
    f.x.fillStyle = C.grid; f.x.globalAlpha = 0.7; f.x.fillRect(f.x0, f.y1, f.X(BURN) - f.x0, f.y0 - f.y1); f.x.globalAlpha = 1;
    f.x.globalAlpha = 0.35;
    for (let w = 0; w < WALKERS; w++) {
      const pts = [];
      for (let i = 0; i <= n; i += step) pts.push([f.X(i), f.Y(h[i * WALKERS + w])]);
      line(f.x, pts, C.c1, 1);
    }
    f.x.globalAlpha = 1;
    seg(f.x, f.x0, f.Y(ft.truth[k]), f.x1, f.Y(ft.truth[k]), C.c2, 1.5);
    if (f.X(BURN) - f.x0 > 60) text(f.x, t('thrown away', '舍弃'), (f.x0 + f.X(BURN)) / 2, f.y1 + 12, { align: 'center', color: C.fg, halo: C.bg });
    $('cv-trace').setAttribute('aria-label', t('Walker positions against step', '行走者位置随步数的变化'));

    // words and numbers
    $('ft-run').textContent = ft.running ? t('Pause', '暂停') : n >= STEPS ? t('Run again', '再跑一次') : n ? t('Continue', '继续') : t('Release the walkers', '放出行走者');
    const seen = group(M.sum(ft.data));
    $('ft-status').textContent =
      n === 0 ? t('This sky has ' + seen + ' clusters. The walkers stand at random places.', '这片天空里有 ' + seen + ' 个星系团。行走者站在随机的位置。')
      : n < BURN ? t('Step ' + n + ': the walkers are still finding the right region. The first ' + BURN + ' steps are thrown away.', '第 ' + n + ' 步：行走者还在寻找合适的区域。前 ' + BURN + ' 步会舍弃。')
      : !ft.stats ? t('Step ' + n + ': collecting the first samples.', '第 ' + n + ' 步：开始收集样本。')
      : n < STEPS ? t('Step ' + n + ' of ' + STEPS + ': the cloud of positions is the answer taking shape.', '第 ' + n + ' 步，共 ' + STEPS + ' 步：位置的分布正在形成答案。')
      : t('Finished: ' + group((n - BURN) * WALKERS) + ' samples from a sky with ' + seen + ' clusters.', '完成：由有 ' + seen + ' 个星系团的天空得到 ' + group((n - BURN) * WALKERS) + ' 个样本。');
    const tb = $('ft-table');
    tb.textContent = '';
    const row = (cells, tag) => { const tr = tb.insertRow(); cells.forEach((c, i) => { const d = document.createElement(tag); d.textContent = c; if (i) d.className = 'num'; tr.appendChild(d); }); };
    row(['', t('True', '真实值'), t('Recovered, with 68% range', '反推值和 68% 范围')], 'th');
    ft.truth.forEach((v, i) => {
      const q = ft.stats && ft.stats[i], d = i === 0 ? 1 : 3;
      row([PLAIN[i], v.toFixed(DIGITS[i]), q ? q.mid.toFixed(d) + '  (+' + (q.hi - q.mid).toFixed(d) + ' −' + (q.mid - q.lo).toFixed(d) + ')' : '—'], 'td');
    });
    let note = '';
    if (ft.stats) {
      const w = (ft.stats[0].hi - ft.stats[0].lo) / 2;
      note = ft.prior === 'gauss'
        ? t('H₀ comes back as wide as the ±1 it was given' + (Math.abs(w - 1) > 0.2 ? ' or nearly so' : '') + ': the counts add little about it. Try “only 60 to 80”.', 'H₀ 的误差和事先给的 ±1 ' + (Math.abs(w - 1) > 0.2 ? '相近' : '几乎一样') + '：个数几乎没有增加对它的了解。试试“只知道 60 到 80”。')
        : t('With no outside help, H₀ is known only to about ±' + w.toFixed(1) + ' km/s/Mpc. The counts mostly measure Ωₘ and σ₈.', '没有外部信息时，H₀ 只能定到约 ±' + w.toFixed(1) + ' km/s/Mpc。个数主要测量的是 Ωₘ 和 σ₈。');
    }
    $('ft-note').textContent = note;
  }
  hoverable('cv-data', still, px => {
    const z = ft.dataFrame.invX(px);
    return z < 0 || z > 2 ? null : { key: null, title: binName(zToBin(z)), rows: [t('counted: ', '数到：') + ft.data[zToBin(z)]] };
  });
  function runFit() { ft.running = true; ft.frames = 0; requestAnimationFrame(fitTick); }
  $('ft-run').addEventListener('click', () => {
    if (ft.running) { ft.running = false; drawFit(); return; }
    if (ft.sampler.steps >= STEPS) { resetFit(); }
    runFit();
  });
  $('ft-new').addEventListener('click', () => { ft.seed++; resetFit(); runFit(); });

  // ---------- Controls ----------
  function pills(id, get, set) {
    const btns = all('#' + id + ' button');
    const show = () => btns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === String(get()))));
    btns.forEach(b => b.addEventListener('click', () => { set(b.dataset.v); show(); }));
    show();
  }
  pills('kn-mode', () => kn.mode, v => { kn.mode = v; hover['cv-knobs'] = null; drawKnobs(); });
  const restart = () => { const go = ft.running || ft.sampler.steps > 0; resetFit(); if (go) runFit(); else drawFit(); };
  pills('ft-sky', () => ft.sky, v => { ft.sky = +v; restart(); });
  pills('ft-prior', () => ft.prior, v => { ft.prior = v; restart(); });
  pills('ft-trace', () => ft.trace, v => { ft.trace = +v; drawFit(); });

  function draw() {
    if (active === 'survey') { makeSky(); drawSurvey(); }
    if (active === 'ingredients') drawIngredients();
    if (active === 'knobs') drawKnobs();
    if (active === 'fit') {
      const same = ft.sampler && ft.truth[0] === p.H0 && ft.truth[1] === p.Om0 && ft.truth[2] === p.sigma8;
      if (!same) resetFit();
      drawFit();
    }
  }
  let queued = false;
  function changed() { // at most one update per frame
    showSliders();
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; recompute(); draw(); });
  }
  M.NAMES.forEach(k => $(k).addEventListener('input', e => { p[k] = +e.target.value; changed(); }));
  all('[data-preset]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.preset === 'reference') Object.assign(p, M.FIDUCIAL);
    if (b.dataset.preset === 'planck') Object.assign(p, { H0: 67.4, Om0: 0.315, sigma8: 0.811 });
    if (b.dataset.preset === 'twin') { // find the sigma8 that gives the reference total for less matter
      let lo = 0.6, hi = 1;
      for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (M.total({ H0: 70, Om0: 0.25, sigma8: mid }) < refTotal) lo = mid; else hi = mid; }
      Object.assign(p, { H0: 70, Om0: 0.25, sigma8: Math.round(lo * 1000) / 1000 });
    }
    changed();
  }));

  const TABS = ['survey', 'ingredients', 'knobs', 'fit', 'checks'];
  function open(tab, push) {
    active = TABS.indexOf(tab) < 0 ? 'survey' : tab;
    TABS.forEach(k => { $('tab-' + k).hidden = k !== active; });
    all('#tabs [data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === active)));
    $('params').hidden = active === 'checks';
    const on = document.querySelector('#tabs [data-tab="' + active + '"]'), bar = $('tabs');
    bar.scrollLeft += on.getBoundingClientRect().left - bar.getBoundingClientRect().left - 24; // phones: keep it in view
    tip.hidden = true;
    if (push) history.replaceState(null, '', '#' + active);
    draw();
    if (active === 'survey' && sv.playing) requestAnimationFrame(surveyTick);
    if (active === 'ingredients' && ing.playing) requestAnimationFrame(ingTick);
    if (active === 'fit' && ft.running) requestAnimationFrame(fitTick);
  }
  all('#tabs [data-tab]').forEach(b => b.addEventListener('click', () => open(b.dataset.tab, true)));
  $('tabs').addEventListener('keydown', e => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    const next = TABS[(TABS.indexOf(active) + d + TABS.length) % TABS.length];
    open(next, true);
    document.querySelector('#tabs [data-tab="' + next + '"]').focus();
  });
  window.addEventListener('hashchange', () => open(location.hash.slice(1)));

  // ---------- Language and theme, shared with the rest of the site ----------
  function labels() {
    const zh = root.getAttribute('data-lang') === 'zh';
    $('lang').textContent = zh ? 'EN' : '中';
    $('theme').textContent = C.dark ? '☀' : '☾';
    root.setAttribute('lang', zh ? 'zh-CN' : 'en');
    document.title = t('Counting Galaxy Clusters · Siquan Chen', '数星系团 · 陈思全');
  }
  function flip(attr, key, a, b) {
    const v = root.getAttribute(attr) === a ? b : a;
    root.setAttribute(attr, v);
    try { localStorage.setItem(key, v); } catch (e) { /* private mode */ }
    readTheme(); labels(); draw();
  }
  $('lang').addEventListener('click', () => flip('data-lang', 'lang', 'zh', 'en'));
  $('theme').addEventListener('click', () => flip('data-theme', 'theme', 'dark', 'light'));

  let width = 0;
  new ResizeObserver(e => { // redraw when the page gets its width or changes it
    const w = Math.round(e[0].contentRect.width);
    if (w && w !== width) { width = w; draw(); }
  }).observe(document.querySelector('.wrap'));

  readTheme(); labels(); showSliders();
  sv.front = calm ? M.Z_MAX : 0; sv.playing = !calm;
  open(location.hash.slice(1));
})();
