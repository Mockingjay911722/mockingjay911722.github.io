// ---------- THEME ----------
function getTheme() {
  const cs = getComputedStyle(document.documentElement);
  const get = (v, fb) => (cs.getPropertyValue(v) || '').trim() || fb;
  const isLight = !window.matchMedia('(prefers-color-scheme: dark)').matches;
  return {
    isLight,
    bg: get('--background', isLight ? '#ffffff' : '#111318'),
    card: get('--card', isLight ? '#f8fafc' : '#1a1d24'),
    border: get('--border', isLight ? '#d8dee9' : '#2e3440'),
    fg: get('--foreground', isLight ? '#111827' : '#f3f4f6'),
    muted: get('--muted-foreground', isLight ? '#64748b' : '#9ca3af'),
    primary: get('--primary', '#2563eb'),
    c1: get('--chart-1', '#2a78d6'),
    c2: get('--chart-2', '#eb6834'),
    c3: get('--chart-3', '#1baf7a'),
    c4: get('--chart-4', '#a855f7'),
    c5: get('--chart-5', '#eab308'),
    warn: get('--warning', '#f59e0b'),
    err: get('--error', '#ef4444'),
  };
}

function fitCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(10, Math.round(rect.width));
  const h = Math.max(10, Math.round(rect.height));
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

// Illustrative scales and amplitudes for the drawings (made-up amplitudes, not data)
const SCALES = {
  pix: [1, 2, 4, 8, 16, 32, 64, 128],
  arcmin: ['0.42′', '0.84′', '1.69′', '3.38′', '6.75′', '13.5′', '27.0′', '54.0′'],
  toyS1: [1.0, 1.4, 1.7, 1.8, 1.7, 1.4, 1.1, 0.8],
};

let activeTab = 4;

function onTabActivated(tab) {
  if (tab === 4) { recomputeWLSignal(); drawWLAll(); }
  if (tab === 0) drawPatchZoom();
  if (tab === 1) { recomputeConv(); drawConvAll(); }
  if (tab === 2) drawPipeline();
  if (tab === 3) { if (!mcState.samples.length) runMC(); else drawMCAll(); }
  if (tab === 7) { recomputeS2Demo(); drawS2DemoAll(); }
  if (tab === 10) { drawSN1(); drawSN2(); }
  if (tab === 17) { drawCovCurve(); drawCovLive(); startCovCurve(); }
}

// ---------- SPHERE TILING ----------
const sphereState = {
  sky: 'full',
  tiling: 'fib',
  showGaps: false,
  spinning: true,
  rotY: 0.4,
  rotX: 0.28,
  dragging: false,
  dragMoved: 0,
  lastX: 0,
  lastY: 0,
  patches: [],
  lastDrawn: [],
  highlightIdx: 0,
  hoverU: 0.5,
  hoverV: 0.5,
};

function patchRaDec(p) {
  const dec = Math.asin(Math.max(-1, Math.min(1, p.y))) * 180 / Math.PI;
  let ra = Math.atan2(p.z, p.x) * 180 / Math.PI;
  if (ra < 0) ra += 360;
  return { ra, dec };
}

function pointInQuad(px, py, corners) {
  let inside = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    const xi = corners[i].sx, yi = corners[i].sy;
    const xj = corners[j].sx, yj = corners[j].sy;
    const intersect = ((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi + 1e-9) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function buildSpherePatches() {
  // Visual subset scaled proportionally so squares are clearly visible on screen
  // We use ~280 visual tiles representing the exact geometry & show exact 3183/3160/3186 math
  const pts = [];
  const isHalf = sphereState.sky === 'half';
  if (sphereState.tiling === 'fib') {
    const Nvis = 240;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < Nvis; i++) {
      const z = 1 - 2 * (i + 0.5) / Nvis;
      if (isHalf && z < 0) continue;
      const r = Math.sqrt(Math.max(0, 1 - z * z));
      const phi = i * golden;
      pts.push({ x: r * Math.cos(phi), y: z, z: r * Math.sin(phi), idx: i });
    }
  } else {
    const nRings = 14;
    const dLat = Math.PI / nRings;
    let idx = 0;
    for (let k = 0; k < nRings; k++) {
      const lat = -Math.PI / 2 + (k + 0.5) * dLat;
      if (isHalf && lat < 0) continue;
      const rawN = 28 * Math.cos(lat);
      const nLon = Math.max(1, sphereState.tiling === 'ring_floor' ? Math.floor(rawN) : Math.round(rawN));
      for (let m = 0; m < nLon; m++) {
        const lon = (m / nLon) * Math.PI * 2;
        pts.push({
          x: Math.cos(lat) * Math.cos(lon),
          y: Math.sin(lat),
          z: Math.cos(lat) * Math.sin(lon),
          idx: idx++
        });
      }
    }
  }
  sphereState.patches = pts;
  sphereState.highlightIdx = Math.floor(pts.length * 0.35);

  // Update exact numbers
  let exactN = 3183;
  let sub = '⌊10,000 / π⌋ (full sky)';
  if (sphereState.tiling === 'ring_floor') {
    exactN = isHalf ? 1580 : 3160;
    sub = '∑ floor(100 cos φ)';
  } else if (sphereState.tiling === 'ring_round') {
    exactN = isHalf ? 1593 : 3186;
    sub = '∑ round(100 cos φ)';
  } else {
    exactN = isHalf ? 1592 : 3183;
    sub = isHalf ? '⌊5,000 / π⌋ (half sky)' : '⌊10,000 / π⌋ (full sky)';
  }
  document.getElementById('metric-patches').textContent = exactN.toLocaleString();
  document.getElementById('metric-patches-sub').textContent = sub;
  document.getElementById('metric-area').textContent = isHalf ? '20,626 deg²' : '41,253 deg²';
  document.getElementById('metric-area-sub').textContent = isHalf ? 'Half sphere (2π sr)' : 'Full sphere (4π sr)';
  document.getElementById('metric-resampled').textContent = ((exactN * 512 * 512) / 1e6).toFixed(1) + ' M';
  document.getElementById('sphere-formula').textContent = isHalf
    ? '20,626.48 / 3.6² = 5,000/π = 1,591.55 (Half Sky)'
    : '41,252.96 / 3.6² = 10,000/π = 3,183.10 (Full Sky)';
}

function rotPoint(p, rx, ry) {
  // Rotate around Y then X
  const x1 = p.x * Math.cos(ry) + p.z * Math.sin(ry);
  const z1 = -p.x * Math.sin(ry) + p.z * Math.cos(ry);
  const y2 = p.y * Math.cos(rx) - z1 * Math.sin(rx);
  const z2 = p.y * Math.sin(rx) + z1 * Math.cos(rx);
  return { x: x1, y: y2, z: z2 };
}

function drawSphere() {
  const canvas = document.getElementById('canvas-sphere');
  const { ctx, w, h } = fitCanvas(canvas);
  const T = getTheme();
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.5, cy = h * 0.52;
  const R = Math.min(w, h) * 0.39;

  // Sphere base glow
  const grad = ctx.createRadialGradient(cx - R * 0.25, cy - R * 0.25, R * 0.08, cx, cy, R);
  grad.addColorStop(0, T.isLight ? 'rgba(42,120,214,0.16)' : 'rgba(42,120,214,0.22)');
  grad.addColorStop(1, T.isLight ? 'rgba(15,23,42,0.06)' : 'rgba(0,0,0,0.45)');
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = T.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Draw equator & meridians lightly
  ctx.save();
  ctx.strokeStyle = T.isLight ? 'rgba(100,116,139,0.25)' : 'rgba(148,163,184,0.22)';
  ctx.lineWidth = 1;
  for (const lat of [-Math.PI/3, 0, Math.PI/3]) {
    ctx.beginPath();
    let started = false;
    for (let a = 0; a <= 64; a++) {
      const lon = (a / 64) * Math.PI * 2;
      const pr = rotPoint({ x: Math.cos(lat)*Math.cos(lon), y: Math.sin(lat), z: Math.cos(lat)*Math.sin(lon) }, sphereState.rotX, sphereState.rotY);
      if (pr.z >= 0) {
        const sx = cx + pr.x * R, sy = cy - pr.y * R;
        if (!started) { ctx.moveTo(sx, sy); started = true; } else ctx.lineTo(sx, sy);
      } else { started = false; }
    }
    ctx.stroke();
  }
  ctx.restore();

  // Project & sort square patches by depth
  const halfAngle = sphereState.showGaps ? 0.132 : 0.115; // larger in gaps/overlaps mode to expose corner overlaps & gaps
  const drawn = [];
  for (let i = 0; i < sphereState.patches.length; i++) {
    const p = sphereState.patches[i];
    const rc = rotPoint(p, sphereState.rotX, sphereState.rotY);
    if (rc.z < -0.05) continue;

    // Tangent basis vectors on sphere at p
    let ux = -p.z, uy = 0, uz = p.x;
    let ulen = Math.hypot(ux, uy, uz);
    if (ulen < 1e-4) { ux = 1; uy = 0; uz = 0; ulen = 1; }
    ux /= ulen; uy /= ulen; uz /= ulen;
    // v = p x u
    const vx = p.y * uz - p.z * uy;
    const vy = p.z * ux - p.x * uz;
    const vz = p.x * uy - p.y * ux;

    const isHi = (i === sphereState.highlightIdx);
    const pop = isHi ? 1.13 : 1.0;
    const corners = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([su, sv]) => {
      let qx = p.x + su * halfAngle * ux + sv * halfAngle * vx;
      let qy = p.y + su * halfAngle * uy + sv * halfAngle * vy;
      let qz = p.z + su * halfAngle * uz + sv * halfAngle * vz;
      const qn = Math.hypot(qx, qy, qz);
      qx = (qx / qn) * pop; qy = (qy / qn) * pop; qz = (qz / qn) * pop;
      const rq = rotPoint({ x: qx, y: qy, z: qz }, sphereState.rotX, sphereState.rotY);
      return { sx: cx + rq.x * R, sy: cy - rq.y * R };
    });
    drawn.push({ i, z: rc.z, lat: p.y, corners, isHi });
  }
  drawn.sort((a, b) => a.z - b.z);
  sphereState.lastDrawn = drawn;

  for (const d of drawn) {
    ctx.beginPath();
    ctx.moveTo(d.corners[0].sx, d.corners[0].sy);
    for (let k = 1; k < 4; k++) ctx.lineTo(d.corners[k].sx, d.corners[k].sy);
    ctx.closePath();

    if (d.isHi) {
      ctx.fillStyle = T.c2;
      ctx.strokeStyle = T.fg;
      ctx.lineWidth = 2.2;
    } else if (sphereState.showGaps) {
      // Semi-transparent squares with bright edges so overlaps darken & gaps show the empty sphere underneath!
      ctx.fillStyle = `rgba(42, 120, 214, ${(0.14 + 0.22 * Math.max(0, d.z)).toFixed(2)})`;
      ctx.strokeStyle = `rgba(239, 68, 68, ${(0.35 + 0.50 * Math.max(0, d.z)).toFixed(2)})`;
      ctx.lineWidth = 1.25;
    } else {
      const alpha = 0.12 + 0.34 * Math.max(0, d.z);
      // Color subtly by latitude (pole vs equator)
      const polar = Math.abs(d.lat);
      ctx.fillStyle = polar > 0.67
        ? `rgba(235, 104, 52, ${(alpha * 0.75).toFixed(2)})`
        : `rgba(42, 120, 214, ${alpha.toFixed(2)})`;
      ctx.strokeStyle = T.isLight ? `rgba(30,41,59,${(0.25 + 0.35*d.z).toFixed(2)})` : `rgba(226,232,240,${(0.2 + 0.35*d.z).toFixed(2)})`;
      ctx.lineWidth = 0.85;
    }
    ctx.fill();
    ctx.stroke();
  }

  // Legend overlay
  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillStyle = T.muted;
  ctx.fillText('North Pole (+90°)', 12, 20);
  ctx.fillText(sphereState.sky === 'half' ? 'Equator (0°) — Half Sky stops here' : 'South Pole (−90°)', 12, h - 12);
  ctx.fillStyle = T.c2;
  ctx.fillRect(w - 168, 12, 10, 10);
  ctx.fillStyle = T.fg;
  ctx.fillText('Clicked 3.6° patch', w - 153, 21);
  if (sphereState.showGaps) {
    ctx.fillStyle = T.err;
    ctx.fillText('Red edges = corner overlaps · empty spots = gaps', 12, 38);
  }
}

function evalPatchKappa(u, v, seed) {
  // Deterministic unique cosmic web per clicked patch!
  const s1 = ((seed * 1.37 + 0.21) % 0.62) + 0.19;
  const t1 = ((seed * 2.13 + 0.43) % 0.62) + 0.19;
  const s2 = ((seed * 0.73 + 0.58) % 0.62) + 0.19;
  const t2 = ((seed * 1.91 + 0.17) % 0.62) + 0.19;
  const s3 = ((seed * 3.11 + 0.31) % 0.66) + 0.17;
  const t3 = ((seed * 0.89 + 0.67) % 0.66) + 0.17;
  const c1 = Math.exp(-((u-s1)**2 + (v-t1)**2)/0.008) * (0.95 + 0.35*Math.sin(seed));
  const c2 = Math.exp(-((u-s2)**2 + (v-t2)**2)/0.011) * (0.85 + 0.30*Math.cos(seed*1.7));
  const c3 = Math.exp(-((u-s3)**2 + (v-t3)**2)/0.006) * 0.72;
  const ang = (seed % 8) * Math.PI / 8;
  const proj = (u - 0.5)*Math.sin(ang) - (v - 0.5)*Math.cos(ang);
  const fil = 0.38 * Math.exp(-(proj*proj)/0.0025);
  const voidSpot = -0.32 * Math.exp(-((u-(1-s1))**2 + (v-(1-t2))**2)/0.022);
  const bg = 0.10 * Math.sin(u*18 + seed)*Math.cos(v*16 - seed*0.7);
  return c1 + c2 + c3 + fil + voidSpot + bg;
}

function drawPatchZoom() {
  const c = document.getElementById('canvas-patch-zoom');
  const ctx = c.getContext('2d');
  const W = c.width, H = c.height;
  const seed = sphereState.highlightIdx + 1;
  const p = sphereState.patches[sphereState.highlightIdx] || { x: 1, y: 0, z: 0, idx: 0 };
  const { ra, dec } = patchRaDec(p);
  const approxFullIdx = Math.round((sphereState.highlightIdx / Math.max(1, sphereState.patches.length - 1)) * (sphereState.sky === 'half' ? 1591 : 3182)) + 1;

  document.getElementById('patch-title').textContent = `Selected Patch #${approxFullIdx.toLocaleString()} (Tangent Plane)`;
  document.getElementById('patch-center-badge').textContent = `RA ${ra.toFixed(1)}°, Dec ${dec >= 0 ? '+' : ''}${dec.toFixed(1)}°`;

  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H;
      const raw = evalPatchKappa(u, v, seed);
      const val = Math.max(0, Math.min(1, 0.22 + raw * 0.65));
      const r = Math.min(255, Math.floor(20 + 235 * Math.pow(val, 0.8)));
      const g = Math.min(255, Math.floor(18 + 185 * Math.pow(val, 1.35)));
      const b = Math.min(255, Math.floor(55 + 140 * Math.sin(val * Math.PI * 0.85)));
      const idx = (y * W + x) * 4;
      img.data[idx] = r; img.data[idx+1] = g; img.data[idx+2] = b; img.data[idx+3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Center axes (+-1.8 deg / +-256 px)
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 0.8;
  for (let g = 1; g < 8; g++) {
    const pos = (g / 8) * W;
    ctx.beginPath(); ctx.moveTo(pos, 0); ctx.lineTo(pos, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, pos); ctx.lineTo(W, pos); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.setLineDash([3, 3]);
  ctx.beginPath(); ctx.moveTo(W/2, 0); ctx.lineTo(W/2, H); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, H/2); ctx.lineTo(W, H/2); ctx.stroke();
  ctx.setLineDash([]);

  // Edge labels: -1.8° to +1.8°
  ctx.font = 'bold 11px ui-monospace, monospace';
  ctx.fillStyle = 'rgba(0,0,0,0.58)';
  ctx.fillRect(3, H - 17, 46, 14);
  ctx.fillRect(W - 51, H - 17, 48, 14);
  ctx.fillRect(3, 3, 46, 14);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('-1.8°', 6, H - 6);
  ctx.fillText('+1.8°', W - 48, H - 6);
  ctx.fillText('+1.8°', 6, 14);

  // Hover crosshair
  const hx = sphereState.hoverU * W, hy = sphereState.hoverV * H;
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(hx, 0); ctx.lineTo(hx, H); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, hy); ctx.lineTo(W, hy); ctx.stroke();
  ctx.beginPath(); ctx.arc(hx, hy, 4, 0, Math.PI * 2); ctx.stroke();

  // Update live pixel -> sky readout!
  const px = Math.min(511, Math.max(0, Math.round(sphereState.hoverU * 511)));
  const py = Math.min(511, Math.max(0, Math.round((1 - sphereState.hoverV) * 511)));
  const dxPx = px - 256, dyPx = py - 256;
  const dThetaX = (px - 255.5) * (3.6 / 512);
  const dThetaY = (py - 255.5) * (3.6 / 512);
  const cosDec = Math.max(0.15, Math.cos(dec * Math.PI / 180));
  const skyRa = (ra + dThetaX / cosDec + 360) % 360;
  const skyDec = Math.max(-90, Math.min(90, dec + dThetaY));
  const kappaVal = (evalPatchKappa(sphereState.hoverU, sphereState.hoverV, seed) - 0.18) * 0.045;

  document.getElementById('pz-pixel').textContent = `Pixel: (${px}, ${py}) [${dxPx>=0?'+':''}${dxPx}, ${dyPx>=0?'+':''}${dyPx} px]`;
  document.getElementById('pz-offset').textContent = `Offset: Δθx=${dThetaX>=0?'+':''}${dThetaX.toFixed(2)}°, Δθy=${dThetaY>=0?'+':''}${dThetaY.toFixed(2)}°`;
  document.getElementById('pz-radec').textContent = `Sky: RA ${skyRa.toFixed(2)}°, Dec ${skyDec>=0?'+':''}${skyDec.toFixed(2)}°`;
  document.getElementById('pz-kappa').textContent = `Value: κ(x, y) = ${kappaVal>=0?'+':''}${kappaVal.toFixed(4)}`;

  drawPatchS1Mini(seed);
}

function drawPatchS1Mini(seed) {
  const canvas = document.getElementById('canvas-patch-s1');
  if (!canvas) return;
  const { ctx, w, h } = fitCanvas(canvas);
  const T = getTheme();
  ctx.clearRect(0, 0, w, h);
  const padB = 16, ph = h - padB - 6;
  const slot = w / 8;
  for (let j = 0; j < 8; j++) {
    const jitter = Math.sin(seed * (j + 1.37) * 2.3) * 0.12;
    const val = Math.max(0.2, SCALES.toyS1[j] * (1 + jitter));
    const bh = Math.min(ph, (val / 2.6) * ph);
    const bx = j * slot + slot * 0.18;
    const bw = slot * 0.64;
    ctx.fillStyle = j >= 6 ? T.c2 : T.c1;
    ctx.fillRect(bx, h - padB - bh, bw, bh);
    ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
    ctx.fillStyle = T.muted; ctx.textAlign = 'center';
    ctx.fillText(`j${j}`, bx + bw/2, h - 3);
  }
  ctx.textAlign = 'left';
}

// Sphere interactions (drag to spin + click any square patch to select!)
const sphereCanvas = document.getElementById('canvas-sphere');
sphereCanvas.addEventListener('pointerdown', e => {
  sphereState.dragging = true;
  sphereState.dragMoved = 0;
  sphereState.lastX = e.clientX;
  sphereState.lastY = e.clientY;
  sphereCanvas.setPointerCapture(e.pointerId);
});
sphereCanvas.addEventListener('pointermove', e => {
  if (!sphereState.dragging) return;
  const dx = e.clientX - sphereState.lastX;
  const dy = e.clientY - sphereState.lastY;
  sphereState.dragMoved += Math.hypot(dx, dy);
  sphereState.rotY += dx * 0.008;
  sphereState.rotX = Math.max(-1.2, Math.min(1.2, sphereState.rotX + dy * 0.008));
  sphereState.lastX = e.clientX;
  sphereState.lastY = e.clientY;
});
sphereCanvas.addEventListener('pointerup', e => {
  const wasClick = sphereState.dragMoved < 6;
  sphereState.dragging = false;
  if (wasClick) {
    const rect = sphereCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    // Hit-test front-to-back
    for (let k = sphereState.lastDrawn.length - 1; k >= 0; k--) {
      const d = sphereState.lastDrawn[k];
      if (pointInQuad(mx, my, d.corners)) {
        sphereState.highlightIdx = d.i;
        drawPatchZoom();
        drawSphere();
        break;
      }
    }
  }
});

// Zoomed patch hover -> live pixel-to-sky readout
const patchZoomEl = document.getElementById('canvas-patch-zoom');
const updatePatchHover = e => {
  const r = patchZoomEl.getBoundingClientRect();
  sphereState.hoverU = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  sphereState.hoverV = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
  drawPatchZoom();
};
patchZoomEl.addEventListener('pointermove', updatePatchHover);
patchZoomEl.addEventListener('pointerdown', updatePatchHover);

document.getElementById('sphere-gaps').addEventListener('click', e => {
  sphereState.showGaps = !sphereState.showGaps;
  e.target.dataset.active = String(sphereState.showGaps);
  document.getElementById('sphere-gap-note').textContent = sphereState.showGaps
    ? 'Notice red corner overlaps & empty gaps: flat squares cannot tile a curved sphere perfectly!'
    : 'Click any patch to inspect its ±1.8° (±256 px) flat tangent grid';
  drawSphere();
});
document.getElementById('sphere-play').addEventListener('click', e => {
  sphereState.spinning = !sphereState.spinning;
  e.target.textContent = sphereState.spinning ? 'Pause Spin' : 'Resume Spin';
});
document.querySelectorAll('[data-sky]').forEach(btn => {
  btn.addEventListener('click', () => {
    sphereState.sky = btn.dataset.sky;
    document.querySelectorAll('[data-sky]').forEach(b => b.dataset.active = (b === btn));
    buildSpherePatches();
    drawPatchZoom();
  });
});
document.querySelectorAll('[data-tiling]').forEach(btn => {
  btn.addEventListener('click', () => {
    sphereState.tiling = btn.dataset.tiling;
    document.querySelectorAll('[data-tiling]').forEach(b => b.dataset.active = (b === btn));
    buildSpherePatches();
    drawPatchZoom();
  });
});

// ---------- 2D CONVOLUTION AND MODULUS ----------
const GRID_N = 64; // crisp 64x64 grid for instant real-time 2D FFT/convolution
const convState = {
  j: 3,
  l: 2,
  playing: true,
  scanPhase: 0,
  cx: 32,
  cy: 32,
  map: new Float32Array(GRID_N * GRID_N),
  re: new Float32Array(GRID_N * GRID_N),
  im: new Float32Array(GRID_N * GRID_N),
  mod: new Float32Array(GRID_N * GRID_N),
};

// Build realistic multi-scale cosmic web map (clusters, filaments, voids)
function initCosmicMap() {
  const N = GRID_N;
  let sum = 0;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N;
      // Clusters (small-scale peaks)
      const c1 = 1.45 * Math.exp(-((u-0.28)**2 + (v-0.30)**2)/0.0028);
      const c2 = 1.30 * Math.exp(-((u-0.72)**2 + (v-0.70)**2)/0.0035);
      const c3 = 1.15 * Math.exp(-((u-0.74)**2 + (v-0.26)**2)/0.0022);
      const c4 = 0.95 * Math.exp(-((u-0.25)**2 + (v-0.76)**2)/0.0030);
      // Filaments (oriented structures at ~45° and ~0°)
      const f1 = 0.62 * Math.exp(-((v - u)**2)/0.0018) * Math.exp(-((u-0.5)**2)/0.16);
      const f2 = 0.50 * Math.exp(-((v - 0.28)**2)/0.0014) * Math.exp(-((u-0.5)**2)/0.12);
      const f3 = 0.45 * Math.exp(-((u - 0.73)**2)/0.0016) * Math.exp(-((v-0.48)**2)/0.10);
      // Large-scale wave & void
      const void1 = -0.55 * Math.exp(-((u-0.48)**2 + (v-0.78)**2)/0.025);
      const large = 0.25 * Math.sin(2*Math.PI*u) * Math.cos(2*Math.PI*v) + 0.14 * Math.cos(4*Math.PI*(u+v));
      const fine = 0.12 * Math.sin(14*Math.PI*u)*Math.sin(12*Math.PI*v);
      const val = c1 + c2 + c3 + c4 + f1 + f2 + f3 + void1 + large + fine;
      convState.map[y * N + x] = val;
      sum += val;
    }
  }
  const mean = sum / (N * N);
  for (let i = 0; i < N * N; i++) convState.map[i] -= mean;
}

// Fast 1D/2D Radix-2 FFT for exact real-time 2D Morlet convolution
function fft1d(re, im, invert) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (2 * Math.PI / len) * (invert ? -1 : 1);
    const wlenRe = Math.cos(ang), wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1, wIm = 0;
      for (let j = 0; j < len / 2; j++) {
        const uRe = re[i+j], uIm = im[i+j];
        const vRe = re[i+j+len/2]*wRe - im[i+j+len/2]*wIm;
        const vIm = re[i+j+len/2]*wIm + im[i+j+len/2]*wRe;
        re[i+j] = uRe + vRe; im[i+j] = uIm + vIm;
        re[i+j+len/2] = uRe - vRe; im[i+j+len/2] = uIm - vIm;
        const nRe = wRe*wlenRe - wIm*wlenIm;
        wIm = wRe*wlenIm + wIm*wlenRe;
        wRe = nRe;
      }
    }
  }
  if (invert) {
    for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
}

function fft2d(re, im, N, invert) {
  const rowRe = new Float64Array(N), rowIm = new Float64Array(N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) { rowRe[x] = re[y*N+x]; rowIm[x] = im[y*N+x]; }
    fft1d(rowRe, rowIm, invert);
    for (let x = 0; x < N; x++) { re[y*N+x] = rowRe[x]; im[y*N+x] = rowIm[x]; }
  }
  for (let x = 0; x < N; x++) {
    for (let y = 0; y < N; y++) { rowRe[y] = re[y*N+x]; rowIm[y] = im[y*N+x]; }
    fft1d(rowRe, rowIm, invert);
    for (let y = 0; y < N; y++) { re[y*N+x] = rowRe[y]; im[y*N+x] = rowIm[y]; }
  }
}

let mapFftRe = null, mapFftIm = null;
function ensureMapFFT() {
  if (mapFftRe) return;
  const N = GRID_N;
  mapFftRe = new Float64Array(N * N);
  mapFftIm = new Float64Array(N * N);
  for (let i = 0; i < N * N; i++) mapFftRe[i] = convState.map[i];
  fft2d(mapFftRe, mapFftIm, N, false);
}

function waveletSigmaGrid(j) {
  // Map j=0..7 onto 64x64 grid visually spanning ~1.2px to ~15px (toy scale, not 2^j)
  return 1.15 * Math.pow(1.44, j);
}

function recomputeConv() {
  ensureMapFFT();
  const N = GRID_N;
  const sigma = waveletSigmaGrid(convState.j);
  const theta = (convState.l * Math.PI) / 8;
  const k0 = 2.6 / sigma; // Morlet carrier frequency ~ 1/sigma
  const kx0 = k0 * Math.cos(theta), ky0 = k0 * Math.sin(theta);

  // Build Morlet wavelet in real space (zero-mean corrected)
  const wRe = new Float64Array(N * N);
  const wIm = new Float64Array(N * N);
  let sumCos = 0, sumEnv = 0;
  for (let y = 0; y < N; y++) {
    const dy = y > N / 2 ? y - N : y;
    for (let x = 0; x < N; x++) {
      const dx = x > N / 2 ? x - N : x;
      const env = Math.exp(-(dx*dx + dy*dy) / (2 * sigma * sigma));
      const ph = dx * kx0 + dy * ky0;
      sumEnv += env;
      sumCos += env * Math.cos(ph);
    }
  }
  const beta = sumCos / sumEnv;
  let norm = 0;
  for (let y = 0; y < N; y++) {
    const dy = y > N / 2 ? y - N : y;
    for (let x = 0; x < N; x++) {
      const dx = x > N / 2 ? x - N : x;
      const env = Math.exp(-(dx*dx + dy*dy) / (2 * sigma * sigma));
      const ph = dx * kx0 + dy * ky0;
      const r = env * (Math.cos(ph) - beta);
      const im = env * Math.sin(ph);
      wRe[y*N+x] = r; wIm[y*N+x] = im;
      norm += Math.hypot(r, im);
    }
  }
  for (let i = 0; i < N * N; i++) { wRe[i] /= norm; wIm[i] /= norm; }

  fft2d(wRe, wIm, N, false);
  const outRe = new Float64Array(N * N);
  const outIm = new Float64Array(N * N);
  for (let i = 0; i < N * N; i++) {
    outRe[i] = mapFftRe[i]*wRe[i] - mapFftIm[i]*wIm[i];
    outIm[i] = mapFftRe[i]*wIm[i] + mapFftIm[i]*wRe[i];
  }
  fft2d(outRe, outIm, N, true);
  for (let i = 0; i < N * N; i++) {
    convState.re[i] = outRe[i];
    convState.im[i] = outIm[i];
    convState.mod[i] = Math.hypot(outRe[i], outIm[i]);
  }

  const jIdx = convState.j;
  const lam = Math.round(8 / 3 * SCALES.pix[jIdx]);
  document.getElementById('readout-j').textContent = `j = ${convState.j} → 2^j = ${SCALES.pix[jIdx]} px (${SCALES.arcmin[jIdx]}) · carrier λ ≈ ${lam} px${lam > 512 ? ' > patch!' : ''}`;
  document.getElementById('readout-l').textContent = `l = ${convState.l} → θ = ${(convState.l * 22.5).toFixed(1)}°`;
  document.getElementById('wavelet-width-badge').textContent = `width ∝ 2^${convState.j} = ${SCALES.pix[jIdx]} px`;
}

function renderFieldToCanvas(canvas, arr, mode) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const N = GRID_N;
  let maxAbs = 1e-9;
  for (let i = 0; i < N * N; i++) maxAbs = Math.max(maxAbs, Math.abs(arr[i]));

  const off = document.createElement('canvas');
  off.width = N; off.height = N;
  const octx = off.getContext('2d');
  const img = octx.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    let r, g, b;
    if (mode === 'div') {
      // Diverging blue (-) -> white/dark (0) -> orange (+)
      const v = Math.max(-1, Math.min(1, arr[i] / maxAbs));
      if (v >= 0) {
        r = Math.round(245 - 10 * (1 - v));
        g = Math.round(245 - 145 * v);
        b = Math.round(245 - 200 * v);
      } else {
        const a = -v;
        r = Math.round(245 - 205 * a);
        g = Math.round(245 - 125 * a);
        b = Math.round(245 - 20 * a);
      }
    } else if (mode === 'mag') {
      // Positive magnitude (dark indigo -> cyan -> bright gold)
      const v = Math.max(0, Math.min(1, arr[i] / maxAbs));
      r = Math.round(16 + 239 * Math.pow(v, 0.85));
      g = Math.round(22 + 205 * Math.pow(v, 1.15));
      b = Math.round(48 + 150 * Math.sin(v * Math.PI * 0.9));
    } else {
      // Convergence map kappa
      const v = Math.max(0, Math.min(1, (arr[i] / maxAbs) * 0.55 + 0.35));
      r = Math.round(18 + 235 * Math.pow(v, 0.9));
      g = Math.round(22 + 190 * Math.pow(v, 1.35));
      b = Math.round(52 + 145 * Math.sin(v * Math.PI * 0.85));
    }
    img.data[i*4] = r; img.data[i*4+1] = g; img.data[i*4+2] = b; img.data[i*4+3] = 255;
  }
  octx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(off, 0, 0, W, H);
}

function drawConvAll() {
  const T = getTheme();
  const cMap = document.getElementById('canvas-map');
  const cRe = document.getElementById('canvas-re');
  const cIm = document.getElementById('canvas-im');
  const cMod = document.getElementById('canvas-mod');

  renderFieldToCanvas(cMap, convState.map, 'kappa');
  renderFieldToCanvas(cRe, convState.re, 'div');
  renderFieldToCanvas(cIm, convState.im, 'div');
  renderFieldToCanvas(cMod, convState.mod, 'mag');

  const W = cMap.width, H = cMap.height;
  const sx = (convState.cx / GRID_N) * W;
  const sy = (convState.cy / GRID_N) * H;
  const sigmaPx = (waveletSigmaGrid(convState.j) / GRID_N) * W;
  const theta = (convState.l * Math.PI) / 8;

  // Draw translucent Morlet stencil on input map!
  const ctx = cMap.getContext('2d');
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(theta);
  // Outer Gaussian envelope circle
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(6, sigmaPx * 2.1), 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fill();
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Stripes inside wavelet showing orientation l and wavelength
  const rEnv = Math.max(5, sigmaPx * 1.9);
  const step = Math.max(3, sigmaPx * 0.85);
  for (let k = -2; k <= 2; k++) {
    const xOff = k * step;
    if (Math.abs(xOff) > rEnv * 0.9) continue;
    const halfH = Math.sqrt(Math.max(0, rEnv*rEnv - xOff*xOff));
    ctx.beginPath();
    ctx.moveTo(xOff, -halfH);
    ctx.lineTo(xOff, halfH);
    ctx.strokeStyle = k % 2 === 0 ? 'rgba(255,255,255,0.9)' : 'rgba(56,189,248,0.85)';
    ctx.lineWidth = Math.max(1.5, step * 0.35);
    ctx.stroke();
  }
  ctx.restore();

  // Crosshairs on all 4 maps at (cx, cy)
  for (const cv of [cRe, cIm, cMod]) {
    const c2 = cv.getContext('2d');
    c2.strokeStyle = 'rgba(250, 204, 21, 0.85)';
    c2.lineWidth = 1.4;
    c2.beginPath();
    c2.moveTo(0, sy); c2.lineTo(W, sy);
    c2.moveTo(sx, 0); c2.lineTo(sx, H);
    c2.stroke();
    c2.beginPath(); c2.arc(sx, sy, 4, 0, Math.PI*2); c2.stroke();
  }

  const idx = Math.max(0, Math.min(GRID_N-1, Math.round(convState.cy))) * GRID_N + Math.max(0, Math.min(GRID_N-1, Math.round(convState.cx)));
  const pX = Math.round((convState.cx / GRID_N) * 511);
  const pY = Math.round((convState.cy / GRID_N) * 511);
  document.getElementById('probe-xy').textContent = `(${pX}, ${pY})`;
  document.getElementById('probe-re').textContent = convState.re[idx].toFixed(3);
  document.getElementById('probe-im').textContent = convState.im[idx].toFixed(3);
  document.getElementById('probe-mod').textContent = convState.mod[idx].toFixed(3);

  draw1DWavelet(T);
  draw1DSlice(T);
}

function draw1DWavelet(T) {
  const { ctx, w, h } = fitCanvas(document.getElementById('canvas-1d-wavelet'));
  ctx.clearRect(0, 0, w, h);
  const midY = h * 0.52;

  // Zero line
  ctx.strokeStyle = T.border; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(8, midY); ctx.lineTo(w - 8, midY); ctx.stroke();

  const sigma = 10 * Math.pow(1.32, convState.j);
  const k0 = 2.6 / sigma;

  // Infinite Fourier wave (faint dashed)
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = T.muted;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let x = 8; x <= w - 8; x += 2) {
    const dx = x - w / 2;
    const y = midY - Math.cos(k0 * dx) * (h * 0.34);
    if (x === 8) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();

  // Gaussian envelope
  ctx.strokeStyle = T.c3;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let x = 8; x <= w - 8; x += 2) {
    const dx = x - w / 2;
    const env = Math.exp(-(dx*dx)/(2*sigma*sigma));
    const y = midY - env * (h * 0.36);
    if (x === 8) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Morlet real wavelet
  ctx.strokeStyle = T.c1;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let x = 8; x <= w - 8; x += 2) {
    const dx = x - w / 2;
    const env = Math.exp(-(dx*dx)/(2*sigma*sigma));
    const y = midY - env * Math.cos(k0 * dx) * (h * 0.36);
    if (x === 8) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Width bracket 2^j
  const bw = Math.min(w * 0.44, sigma * 2);
  const by = h - 16;
  ctx.strokeStyle = T.c2; ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(w/2 - bw, by); ctx.lineTo(w/2 + bw, by);
  ctx.moveTo(w/2 - bw, by - 4); ctx.lineTo(w/2 - bw, by + 4);
  ctx.moveTo(w/2 + bw, by - 4); ctx.lineTo(w/2 + bw, by + 4);
  ctx.stroke();

  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillStyle = T.muted; ctx.fillText('--- Fourier (infinite)', 10, 16);
  ctx.fillStyle = T.c1; ctx.fillText('— Morlet Re', 140, 16);
  ctx.fillStyle = T.c3; ctx.fillText('— Envelope', 230, 16);
}

function draw1DSlice(T) {
  const { ctx, w, h } = fitCanvas(document.getElementById('canvas-1d-slice'));
  ctx.clearRect(0, 0, w, h);
  const row = Math.max(0, Math.min(GRID_N-1, Math.round(convState.cy)));
  const midY = h * 0.56;

  let maxV = 1e-6, sumRe = 0, sumMod = 0;
  for (let x = 0; x < GRID_N; x++) {
    const i = row * GRID_N + x;
    maxV = Math.max(maxV, convState.mod[i]);
    sumRe += convState.re[i];
    sumMod += convState.mod[i];
  }
  document.getElementById('slice-means').textContent =
    `mean(Re)=${(sumRe/GRID_N).toFixed(3)} | mean(|·|)=${(sumMod/GRID_N).toFixed(3)}`;

  ctx.strokeStyle = T.border; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(8, midY); ctx.lineTo(w - 8, midY); ctx.stroke();

  const scaleY = h * 0.38 / maxV;
  const drawCurve = (arr, color, lw, dash=[]) => {
    ctx.save();
    ctx.setLineDash(dash);
    ctx.strokeStyle = color; ctx.lineWidth = lw;
    ctx.beginPath();
    for (let x = 0; x < GRID_N; x++) {
      const px = 8 + (x / (GRID_N - 1)) * (w - 16);
      const py = midY - arr[row * GRID_N + x] * scaleY;
      if (x === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  };

  drawCurve(convState.re, T.c1, 1.5);
  drawCurve(convState.im, T.c4, 1.3, [3, 3]);
  drawCurve(convState.mod, T.c2, 2.5);

  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillStyle = T.c1; ctx.fillText('— Re (±)', 10, 16);
  ctx.fillStyle = T.c4; ctx.fillText('--- Im (±)', 82, 16);
  ctx.fillStyle = T.c2; ctx.fillText('— |I*ψ| ≥ 0 (envelope)', 155, 16);
}

// Convolution controls
document.getElementById('slider-j').addEventListener('input', e => {
  convState.j = Number(e.target.value);
  recomputeConv();
  drawConvAll();
});
document.getElementById('slider-l').addEventListener('input', e => {
  convState.l = Number(e.target.value);
  recomputeConv();
  drawConvAll();
});
document.getElementById('conv-play').addEventListener('click', e => {
  convState.playing = !convState.playing;
  e.target.textContent = convState.playing ? 'Pause Scan' : 'Play Scan';
});
const mapCanvasEl = document.getElementById('canvas-map');
const setProbe = e => {
  const r = mapCanvasEl.getBoundingClientRect();
  convState.cx = Math.max(0, Math.min(GRID_N-1, ((e.clientX - r.left) / r.width) * GRID_N));
  convState.cy = Math.max(0, Math.min(GRID_N-1, ((e.clientY - r.top) / r.height) * GRID_N));
  convState.playing = false;
  document.getElementById('conv-play').textContent = 'Play Scan';
  drawConvAll();
};
mapCanvasEl.addEventListener('pointerdown', setProbe);
mapCanvasEl.addEventListener('pointermove', e => { if (e.buttons) setProbe(e); });

// ---------- PIXELS -> 8 NUMBERS ----------
const pipeState = {
  stage: 0,
  autoPlay: false,
  timer: 0,
  animT: 0,
};

const STAGE_INFO = [
  {
    xy: 'KEPT — 512 × 512 = 262,144 pixels',
    l: 'Not separated yet',
    form: '2D Sky Map I(x, y)',
    desc: 'Stage 0: You start with one flat 3.6° × 3.6° convergence map κ(x, y). Every pixel stores the lensing-weighted line-of-sight projection of the matter overdensity at that sky position.'
  },
  {
    xy: 'KEPT — 64 maps of 512 × 512',
    l: '8 scales (j) × 8 angles (l)',
    form: '64 Complex Maps (I * ψ_{j,l})(x, y)',
    desc: 'Stage 1: Convolving with 8 scales × 8 orientations creates 64 complex filtered images. No compression has happened yet — every cluster is still at its exact (x, y) pixel!'
  },
  {
    xy: 'STILL KEPT! (Only wave phase removed)',
    l: '8 scales (j) × 8 angles (l)',
    form: '64 Real Positive Envelope Maps |I * ψ|',
    desc: 'Stage 2: Taking the complex modulus √(Re² + Im²) removes fast ± oscillation phase, NOT sky position! A cluster in the top-left corner still glows in the top-left corner.'
  },
  {
    xy: 'ERASED HERE! 262,144 pixels → 1 mean',
    l: 'KEPT — 8 orientations per scale',
    form: '64-number matrix S1 (8 × 8)',
    desc: 'Stage 3 (THE BIG COMPRESSION): Averaging over all 512 × 512 pixels collapses each 2D map into 1 number S1(j, l). This is the exact step where (x, y) sky location disappears!'
  },
  {
    xy: 'ERASED (spatially invariant)',
    l: 'ERASED (rotationally invariant)',
    form: '8-number Data Vector S1_iso (8,)',
    desc: 'Stage 4: Because the universe is statistically isotropic, averaging across the 8 angles collapses (8 × 8) → 8 numbers — the S1_iso vector! The same pipeline with |·|² instead of |·| gives P00_iso, the L2 "power spectrum" version; a second wavelet + modulus on |I*ψ_j1| gives S2_iso(j1, j2, Δl) for j2 ≥ j1 (the cross-scale information is in j2 > j1).'
  }
];

function setPipeStage(s) {
  pipeState.stage = s;
  pipeState.animT = 0;
  document.querySelectorAll('[data-stage]').forEach(b => b.dataset.active = (Number(b.dataset.stage) === s));
  const info = STAGE_INFO[s];
  document.getElementById('status-xy').textContent = info.xy;
  document.getElementById('status-l').textContent = info.l;
  document.getElementById('status-form').textContent = info.form;
  document.getElementById('stage-explain').textContent = info.desc;
}

document.querySelectorAll('[data-stage]').forEach(btn => {
  btn.addEventListener('click', () => {
    pipeState.autoPlay = false;
    document.getElementById('pipe-play').textContent = 'Auto-Play Steps';
    setPipeStage(Number(btn.dataset.stage));
  });
});
document.getElementById('pipe-play').addEventListener('click', e => {
  pipeState.autoPlay = !pipeState.autoPlay;
  pipeState.timer = 0;
  e.target.textContent = pipeState.autoPlay ? 'Stop Auto-Play' : 'Auto-Play Steps';
});

function drawPipeline() {
  const { ctx, w, h } = fitCanvas(document.getElementById('canvas-pipeline'));
  const T = getTheme();
  ctx.clearRect(0, 0, w, h);

  const s = pipeState.stage;
  const t = Math.min(1, pipeState.animT);
  const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.004);

  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';

  if (s === 0) {
    // Single 512x512 map
    const box = Math.min(w * 0.48, h * 0.68);
    const x0 = w/2 - box/2, y0 = h/2 - box/2 - 6;
    ctx.fillStyle = T.isLight ? '#1e293b' : '#0f172a';
    ctx.fillRect(x0, y0, box, box);
    // Synthetic glowing clusters
    const spots = [[0.28,0.3,18],[0.72,0.68,22],[0.7,0.26,13],[0.26,0.74,15]];
    for (const [fx, fy, rad] of spots) {
      const g = ctx.createRadialGradient(x0+fx*box, y0+fy*box, 1, x0+fx*box, y0+fy*box, rad*(box/180));
      g.addColorStop(0, '#fde047'); g.addColorStop(0.5, '#f97316'); g.addColorStop(1, 'rgba(249,115,22,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x0+fx*box, y0+fy*box, rad*(box/180), 0, Math.PI*2); ctx.fill();
    }
    ctx.strokeStyle = T.c1; ctx.lineWidth = 2; ctx.strokeRect(x0, y0, box, box);
    ctx.fillStyle = T.fg; ctx.textAlign = 'center';
    ctx.fillText('1 Convergence Map I(x, y): 512 × 512 = 262,144 pixels', w/2, y0 + box + 22);
    ctx.fillStyle = T.c3;
    ctx.fillText('● Location (x, y) is 100% present', w/2, y0 - 10);
    ctx.textAlign = 'left';
  } else if (s === 1 || s === 2) {
    // 8x8 grid of mini-maps showing (8, 8, 512, 512)
    const gridW = Math.min(w - 110, h - 70);
    const cell = gridW / 8;
    const x0 = w/2 - gridW/2 + 20, y0 = 32;
    for (let j = 0; j < 8; j++) {
      ctx.fillStyle = T.muted;
      ctx.fillText(`j=${j}`, x0 - 30, y0 + j*cell + cell*0.62);
      for (let l = 0; l < 8; l++) {
        const cx = x0 + l*cell, cy = y0 + j*cell;
        const pad = 2;
        const bw = cell - pad*2;
        ctx.fillStyle = s === 1
          ? (T.isLight ? '#e2e8f0' : '#1e293b')
          : (T.isLight ? '#1e1b4b' : '#0f172a');
        ctx.fillRect(cx+pad, cy+pad, bw, bw);

        if (s === 1) {
          // Oscillating blue/orange stripes (complex Re/Im)
          ctx.save();
          ctx.beginPath(); ctx.rect(cx+pad, cy+pad, bw, bw); ctx.clip();
          ctx.translate(cx+cell/2, cy+cell/2);
          ctx.rotate((l * Math.PI)/8);
          const sp = Math.max(3, 2.2 + j * 1.1);
          for (let k = -bw; k <= bw; k += sp) {
            ctx.fillStyle = (Math.round(k/sp) % 2 === 0) ? 'rgba(42,120,214,0.65)' : 'rgba(235,104,52,0.65)';
            ctx.fillRect(k, -bw, sp*0.5, bw*2);
          }
          ctx.restore();
        } else {
          // Smooth positive envelope blobs at SAME (x,y) locations!
          const rad = Math.max(3, (2 + j*0.9) * (bw/26));
          const spots = [[0.3,0.32],[0.72,0.68]];
          for (const [fx, fy] of spots) {
            const g = ctx.createRadialGradient(cx+pad+fx*bw, cy+pad+fy*bw, 0.5, cx+pad+fx*bw, cy+pad+fy*bw, rad);
            g.addColorStop(0, '#fde047'); g.addColorStop(1, 'rgba(235,104,52,0)');
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(cx+pad+fx*bw, cy+pad+fy*bw, rad, 0, Math.PI*2); ctx.fill();
          }
        }
        ctx.strokeStyle = T.border; ctx.lineWidth = 0.8;
        ctx.strokeRect(cx+pad, cy+pad, bw, bw);
      }
    }
    ctx.fillStyle = T.muted; ctx.textAlign = 'center';
    for (let l = 0; l < 8; l++) ctx.fillText(`l=${l}`, x0 + l*cell + cell/2, 22);
    ctx.fillStyle = T.c3;
    ctx.fillText(s === 1
      ? '64 complex maps (8 × 8 × 512 × 512) — location (x,y) STILL KEPT'
      : '64 positive envelope maps |I*ψ| — location (x,y) STILL KEPT (only ± ripple removed!)', w/2, y0 + gridW + 22);
    ctx.textAlign = 'left';
  } else if (s === 3) {
    // Animated collapse of 2D maps -> 8x8 scalar matrix S1
    const leftBox = Math.min(w * 0.28, h * 0.56);
    const lx = w * 0.08, ly = h/2 - leftBox/2;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(lx, ly, leftBox, leftBox);
    // Animated shrinking pixels flying into the matrix!
    const g = ctx.createRadialGradient(lx+leftBox*0.35, ly+leftBox*0.35, 2, lx+leftBox*0.35, ly+leftBox*0.35, leftBox*0.4);
    g.addColorStop(0, '#fde047'); g.addColorStop(1, 'rgba(235,104,52,0)');
    ctx.fillStyle = g; ctx.fillRect(lx, ly, leftBox, leftBox);
    ctx.strokeStyle = T.c2; ctx.lineWidth = 2; ctx.strokeRect(lx, ly, leftBox, leftBox);
    ctx.fillStyle = T.fg; ctx.textAlign = 'center';
    ctx.fillText('Each (512×512) map', lx + leftBox/2, ly + leftBox + 18);

    // Funnel arrow + animated dots
    const ax1 = lx + leftBox + 12, ax2 = w * 0.52;
    ctx.strokeStyle = T.c2; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(ax1, h/2); ctx.lineTo(ax2 - 8, h/2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ax2, h/2); ctx.lineTo(ax2-10, h/2-6); ctx.lineTo(ax2-10, h/2+6); ctx.closePath();
    ctx.fillStyle = T.c2; ctx.fill();
    ctx.fillStyle = T.c2;
    ctx.fillText('1/512² ∑_{x,y}', (ax1+ax2)/2, h/2 - 14);
    ctx.fillStyle = T.err;
    ctx.fillText('(x, y) ERASED!', (ax1+ax2)/2, h/2 + 22);

    // Animated dots moving along arrow
    for (let k = 0; k < 5; k++) {
      const frac = ((performance.now() * 0.0008 + k * 0.2) % 1);
      const dx = ax1 + frac * (ax2 - ax1 - 12);
      const dy = h/2 + Math.sin(frac * Math.PI * 2 + k) * (1 - frac) * 28;
      ctx.beginPath(); ctx.arc(dx, dy, 3, 0, Math.PI*2);
      ctx.fillStyle = '#fbbf24'; ctx.fill();
    }

    // Right: 8x8 scalar heatmap S1(j, l)
    const mSize = Math.min(w * 0.36, h * 0.68);
    const mx = w * 0.56, my = h/2 - mSize/2;
    const cell = mSize / 8;
    for (let j = 0; j < 8; j++) {
      for (let l = 0; l < 8; l++) {
        const val = SCALES.toyS1[j] / 2.2 * (0.94 + 0.12 * Math.sin(j*1.7 + l*0.9));
        ctx.fillStyle = `rgba(235, 104, 52, ${(0.18 + 0.78 * val).toFixed(2)})`;
        ctx.fillRect(mx + l*cell + 1, my + j*cell + 1, cell - 2, cell - 2);
      }
    }
    ctx.strokeStyle = T.border; ctx.lineWidth = 1.5; ctx.strokeRect(mx, my, mSize, mSize);
    ctx.fillStyle = T.fg;
    ctx.fillText('S1 matrix: 8 × 8 = 64 numbers', mx + mSize/2, my + mSize + 18);
    ctx.textAlign = 'left';
  } else {
    // Stage 4: 8x8 collapses across l -> 8 S1_iso bars
    const padL = 54, padR = 24, padT = 34, padB = 46;
    const plotW = w - padL - padR, plotH = h - padT - padB;
    const maxV = 2.4;

    // Horizontal grid lines
    ctx.strokeStyle = T.border; ctx.lineWidth = 1;
    for (let tick = 0; tick <= 2.0; tick += 0.5) {
      const y = padT + plotH * (1 - tick / maxV);
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
      ctx.fillStyle = T.muted; ctx.textAlign = 'right';
      ctx.fillText(tick.toFixed(1), padL - 8, y + 4);
    }

    const barSlot = plotW / 8;
    for (let j = 0; j < 8; j++) {
      const val = SCALES.toyS1[j] * (0.2 + 0.8 * Math.min(1, pipeState.animT * 2.5));
      const bh = (val / maxV) * plotH;
      const bx = padL + j * barSlot + barSlot * 0.16;
      const bw = barSlot * 0.68;
      const by = padT + plotH - bh;

      ctx.fillStyle = j >= 6 ? T.c2 : T.c1;
      ctx.fillRect(bx, by, bw, bh);

      ctx.fillStyle = T.fg; ctx.textAlign = 'center';
      ctx.fillText(SCALES.toyS1[j].toFixed(2), bx + bw/2, by - 6);
      ctx.fillText(`j=${j}`, bx + bw/2, padT + plotH + 16);
      ctx.fillStyle = T.muted;
      ctx.fillText(SCALES.arcmin[j], bx + bw/2, padT + plotH + 32);
    }
    ctx.fillStyle = T.fg; ctx.textAlign = 'center';
    ctx.fillText('Data vector S1_iso: 8 numbers per patch (illustrative values)', w/2, 18);
    ctx.textAlign = 'left';
  }
}

// ---------- FEW-MODE SIMULATION ----------
const mcState = {
  j: 7,
  field: 'gauss',     // 'gauss' | 'nonlin' (toy shifted log-normal) | 'left' (mirror of the toy)
  patchMult: 1,       // 1 (3.6 deg), 2 (7.2 deg), 4 (14.4 deg)
  crop: true,         // true: patch cut from a 2x bigger sky (non-periodic edges)
  seed: 1,
  samples: [],
  target: 3183,
  running: false,
  cfg: null,
  pixVals: [],
  startMs: 0,
};

function randn() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// ---- seeded RNG (so the mirrored sky uses exactly the same random numbers) ----
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gaussRng(seed) {
  const u = mulberry32(seed);
  let spare = null;
  return () => {
    if (spare !== null) { const s = spare; spare = null; return s; }
    let a; do { a = u(); } while (a <= 1e-12);
    const b = u(), r = Math.sqrt(-2 * Math.log(a));
    spare = r * Math.sin(2 * Math.PI * b);
    return r * Math.cos(2 * Math.PI * b);
  };
}

// ---- radix-2 FFT with cached twiddles (unnormalised; normalisation cancels in skewness and CV) ----
const fftPlans = {};
function fftPlan(n) {
  if (fftPlans[n]) return fftPlans[n];
  const lg = Math.round(Math.log2(n));
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) { let r = 0, x = i; for (let b = 0; b < lg; b++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
  const cs = new Float64Array(n / 2), sn = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cs[i] = Math.cos(2 * Math.PI * i / n); sn[i] = Math.sin(2 * Math.PI * i / n); }
  return (fftPlans[n] = { rev, cs, sn, tr: new Float64Array(n), ti: new Float64Array(n) });
}
function fftLine(re, im, off, stride, n, inv, P) {
  const { rev, cs, sn, tr, ti } = P;
  for (let i = 0; i < n; i++) { const s = off + rev[i] * stride; tr[i] = re[s]; ti[i] = im[s]; }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = n / size;
    for (let i = 0; i < n; i += size) {
      for (let k = 0; k < half; k++) {
        const c = cs[k * step], s = inv ? sn[k * step] : -sn[k * step];
        const a = i + k, b = a + half;
        const xr = tr[b] * c - ti[b] * s, xi = tr[b] * s + ti[b] * c;
        tr[b] = tr[a] - xr; ti[b] = ti[a] - xi; tr[a] += xr; ti[a] += xi;
      }
    }
  }
  for (let i = 0; i < n; i++) { const d = off + i * stride; re[d] = tr[i]; im[d] = ti[i]; }
}
function fft2(re, im, n, inv) {
  const P = fftPlan(n);
  for (let y = 0; y < n; y++) fftLine(re, im, y * n, 1, n, inv, P);
  for (let x = 0; x < n; x++) fftLine(re, im, x, n, n, inv, P);
}

// ---- simulation set-up for one (j, patch size, edge) choice ----
const LN_S = 0.45;          // log-normal toy: pixel skewness ~ 1.5
function buildSimConfig(j, mult, crop) {
  // Simulate on a smaller grid that still contains every Fourier mode the scale-j filter hears.
  const jsTarget = j >= 6 ? 3 : (j >= 3 ? 2 : 1);
  let d = Math.max(0, j - jsTarget);
  let N = (512 * mult) / Math.pow(2, d);
  while (N > 512) { d++; N /= 2; }
  const jEff = j - d;                       // scale index on the small grid
  const G = crop ? 2 * N : N;               // grid the sky is generated on
  const L = 8, sig = 0.8 * Math.pow(2, jEff), xi = 0.75 * Math.PI / Math.pow(2, jEff), sl = 4 / L, k = 2 * Math.PI / N;
  const filt = [];
  const w = new Float64Array(N * N);        // orientation-averaged |psi_hat|^2
  for (let l = 0; l < L; l++) {
    const th = Math.PI * l / L, c = Math.cos(th), s = Math.sin(th);
    const f = new Float64Array(N * N);
    const beta = Math.exp(-sig * sig * xi * xi / 2);
    for (let a = 0; a < N; a++) {
      const na = a < N / 2 ? a : a - N;
      for (let b = 0; b < N; b++) {
        const nb = b < N / 2 ? b : b - N;
        const u = (c * na + s * nb) * k, v = (-s * na + c * nb) * k;
        const val = Math.exp(-sig * sig * ((u - xi) ** 2 + (v / sl) ** 2) / 2)
                  - beta * Math.exp(-sig * sig * (u * u + (v / sl) ** 2) / 2);
        f[a * N + b] = val;
        w[a * N + b] += val * val / L;
      }
    }
    filt.push(f);
  }
  // N_eff: spectrum-weighted, Hermitian pairs k, -k counted once:
  // N_eff = (sum w P)^2 / (sum_pairs (wP_k + wP_-k)^2 / 2), P ~ |n|^-1.2 (cycles per patch, as the sky below)
  let sw = 0, sw2 = 0;
  for (let a = 0; a < N; a++) {
    const na = a < N / 2 ? a : a - N;
    for (let b = 0; b < N; b++) {
      const nb = b < N / 2 ? b : b - N;
      const r = Math.hypot(na, nb) / mult;
      const wp = r === 0 ? 0 : w[a * N + b] * Math.pow(r, -1.2);
      const ia = (N - a) % N, ib = (N - b) % N;
      const rr = r === 0 ? 0 : w[ia * N + ib] * Math.pow(r, -1.2);
      sw += wp; sw2 += (wp + rr) * (wp + rr) / 2;
    }
  }
  const Meff = sw * sw / sw2;
  const amp = new Float64Array(G * G);
  let psum = 0;
  for (let a = 0; a < G; a++) {
    const na = a < G / 2 ? a : a - G;
    for (let b = 0; b < G; b++) {
      const nb = b < G / 2 ? b : b - G;
      const r = Math.hypot(na, nb);
      const P = r === 0 ? 0 : Math.pow(r, -1.2);
      amp[a * G + b] = Math.sqrt(P); psum += P;
    }
  }
  return {
    j, mult, crop, N, G, d, jEff, filt, w, Meff, amp,
    sigmaG: G * Math.sqrt(psum),           // std of the unnormalised inverse FFT of FFT(white)*amp
    ringN: (3 / 8) * 512 * mult / Math.pow(2, j),   // ring centre, in cycles per patch
    ringW: N / (2 * Math.PI * sig),                 // ring half-width, in cycles per patch
    gRe: new Float64Array(G * G), gIm: new Float64Array(G * G),
    kRe: new Float64Array(N * N), kIm: new Float64Array(N * N),
    wRe: new Float64Array(N * N), wIm: new Float64Array(N * N),
  };
}

// ---- one patch: sky -> FFT -> 8 filters -> |.| -> spatial mean -> mean over l ----
function simulatePatch(cfg, rng, field, keepPixels) {
  const { N, G, amp, gRe, gIm, kRe, kIm, wRe, wIm, filt } = cfg;
  for (let i = 0; i < G * G; i++) { gRe[i] = rng(); gIm[i] = 0; }
  fft2(gRe, gIm, G, false);
  for (let i = 0; i < G * G; i++) { gRe[i] *= amp[i]; gIm[i] *= amp[i]; }
  fft2(gRe, gIm, G, true);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const z = gRe[y * G + x] / cfg.sigmaG;
      let v = field === 'gauss' ? z : (Math.exp(LN_S * z - LN_S * LN_S / 2) - 1);
      if (field === 'left') v = -v;
      kRe[y * N + x] = v; kIm[y * N + x] = 0;
      if (keepPixels && mcState.pixVals.length < 40000) mcState.pixVals.push(v);
    }
  }
  fft2(kRe, kIm, N, false);
  let tot = 0;
  for (let l = 0; l < filt.length; l++) {
    const f = filt[l];
    for (let i = 0; i < N * N; i++) { wRe[i] = kRe[i] * f[i]; wIm[i] = kIm[i] * f[i]; }
    fft2(wRe, wIm, N, true);
    let s = 0;
    for (let i = 0; i < N * N; i++) s += Math.hypot(wRe[i], wIm[i]);
    tot += s / (N * N);
  }
  return tot / filt.length;
}

let mcRng = null;
function runMC() {
  const c = mcState.cfg;
  if (!c || c.j !== mcState.j || c.mult !== mcState.patchMult || c.crop !== mcState.crop) {
    mcState.cfg = buildSimConfig(mcState.j, mcState.patchMult, mcState.crop);
  }
  mcRng = gaussRng(mcState.seed * 7919 + 13);
  mcState.samples = [];
  mcState.pixVals = [];
  mcState.running = true;
  mcState.target = 3183;
  mcState.adapted = false;
  mcState.startMs = performance.now();
  const cfg = mcState.cfg;
  const deg = (3.6 * mcState.patchMult).toFixed(1);
  document.getElementById('mc-j-readout').textContent =
    `j = ${mcState.j} · 2^j = ${Math.pow(2, mcState.j)} px · ${deg}° patch`;
  drawMCAll();
}

function stepMC(budgetMs) {
  if (!mcState.running) return false;
  const t0 = performance.now();
  const cfg = mcState.cfg;
  while (mcState.samples.length < mcState.target && performance.now() - t0 < budgetMs) {
    mcState.samples.push(simulatePatch(cfg, mcRng, mcState.field, mcState.samples.length < 60));
  }
  // Heavy settings (small j, wide patches): cap the run at ~45 s of compute, never below 200 patches.
  if (!mcState.adapted && mcState.samples.length >= 4) {
    const perPatch = (performance.now() - mcState.startMs) / mcState.samples.length;
    mcState.target = Math.max(200, Math.min(3183, Math.floor(45000 / perPatch)));
    mcState.adapted = true;
  }
  if (mcState.samples.length >= mcState.target) mcState.running = false;
  return true;
}

function computeSkew(arr, n) {
  let sum = 0;
  for (let i = 0; i < n; i++) sum += arr[i];
  const mu = sum / n;
  let m2 = 0, m3 = 0;
  for (let i = 0; i < n; i++) { const d = arr[i] - mu; m2 += d*d; m3 += d*d*d; }
  const v = m2 / n;
  return { mu, sd: Math.sqrt(v), skew: (m3 / n) / Math.pow(v + 1e-30, 1.5) };
}

function drawMCAll() {
  const T = getTheme();
  drawMCGrid(T);
  drawMCSingle(T);
  drawMCHist(T);
}

// Panel 1: the Fourier-mode set A_j (cycles per patch), shaded by the filter weight
function drawMCGrid(T) {
  const canvas = document.getElementById('canvas-mc-grid');
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const cfg = mcState.cfg; if (!cfg) return;
  const { N, w, ringN, ringW, Meff, mult } = cfg;
  const Rn = Math.ceil(ringN + 2.5 * ringW);         // half-range in grid indices (cycles per patch)
  const R = Math.max(3, Rn);
  const cx = W / 2, cy = H / 2;
  const scale = (W / 2 - 14) / (R + 0.5);
  ctx.strokeStyle = T.border; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(cx, 6); ctx.lineTo(cx, H - 6); ctx.moveTo(6, cy); ctx.lineTo(W - 6, cy); ctx.stroke();
  let wmax = 0; for (let i = 0; i < N * N; i++) wmax = Math.max(wmax, w[i]);
  if (R <= 26) {
    for (let a = -R; a <= R; a++) {
      for (let b = -R; b <= R; b++) {
        const ia = (a + N) % N, ib = (b + N) % N;
        const val = w[ia * N + ib] / wmax;
        const px = cx + a * scale, py = cy - b * scale;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.2, scale * 0.36), 0, Math.PI * 2);
        if (val > 0.02) { ctx.fillStyle = `rgba(235,104,52,${(0.15 + 0.85 * val).toFixed(2)})`; ctx.fill(); }
        else { ctx.strokeStyle = T.border; ctx.lineWidth = 0.7; ctx.stroke(); }
      }
    }
  } else {
    ctx.fillStyle = T.muted; ctx.font = '11px ui-sans-serif, system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('ring too large to draw dot-by-dot', cx, H - 10); ctx.textAlign = 'left';
  }
  // ring radius
  ctx.save(); ctx.setLineDash([4, 3]); ctx.strokeStyle = T.c1; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(cx, cy, ringN * scale, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  ctx.fillStyle = T.fg; ctx.beginPath(); ctx.arc(cx, cy, 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.font = '10px ui-monospace, monospace'; ctx.fillStyle = T.muted;
  ctx.fillText('n = 0 (removed: ψ̂(0) = 0)', 8, H - 8);
  const naive = Math.pow(512 * mult / Math.pow(2, mcState.j), 2);
  document.getElementById('mc-grid-caption').innerHTML =
    `Dots = wave numbers n ∈ ℤ² of the patch (one dot = one Fourier coefficient). Orange = what scale j hears. ` +
    `Ring centre |n| ≈ <b>${ringN.toFixed(2)}</b> cycles per patch. ` +
    `Effective independent modes N<sub>eff</sub> ≈ <b>${Meff < 100 ? Meff.toFixed(1) : Math.round(Meff).toLocaleString()}</b> ` +
    `(rule of thumb (512/2^j)²${mult > 1 ? ' × ' + mult * mult : ''} = ${Math.round(naive).toLocaleString()}). ` +
    `The 8 angles (0°–157.5°) only cover the <b>upper half</b> of the ring; the lower half is the complex conjugate, κ̂(−n) = conj κ̂(n), so it adds nothing new — N<sub>eff</sub> counts each ±n pair once and weights it by the sky's power.` +
    (mcState.j === 7 && mult === 1 ? ' At j=7 the ring centre (1.5) sits between |n| = 1 and 2: only the patch’s very largest ripples are heard.' : '');
}

// Panel 2: pixel histogram of the simulated sky (first few patches)
function drawMCSingle(T) {
  const { ctx, w, h } = fitCanvas(document.getElementById('canvas-mc-single'));
  ctx.clearRect(0, 0, w, h);
  const v = mcState.pixVals, n = v.length;
  const padL = 14, padR = 14, padT = 22, padB = 24;
  const pw = w - padL - padR, ph = h - padT - padB, baseY = padT + ph;
  ctx.strokeStyle = T.border; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(padL, baseY); ctx.lineTo(w - padR, baseY); ctx.stroke();
  if (n < 50) return;
  const { mu, sd, skew } = computeSkew(v, n);
  const lo = mu - 4 * sd, hi = mu + 4 * sd, nb = 48, bw = (hi - lo) / nb;
  const cnt = new Float64Array(nb);
  for (let i = 0; i < n; i++) { const b = Math.floor((v[i] - lo) / bw); if (b >= 0 && b < nb) cnt[b]++; }
  let mx = 0; for (let b = 0; b < nb; b++) mx = Math.max(mx, cnt[b]);
  ctx.fillStyle = T.isLight ? 'rgba(42,120,214,0.55)' : 'rgba(79,156,249,0.6)';
  for (let b = 0; b < nb; b++) { const bh = cnt[b] / mx * ph * 0.95; ctx.fillRect(padL + b * pw / nb, baseY - bh, Math.max(1, pw / nb - 1), bh); }
  const zx = padL + (0 - lo) / (hi - lo) * pw;
  if (zx > padL && zx < w - padR) {
    ctx.save(); ctx.setLineDash([3, 3]); ctx.strokeStyle = T.muted; ctx.beginPath(); ctx.moveTo(zx, padT); ctx.lineTo(zx, baseY); ctx.stroke(); ctx.restore();
    ctx.fillStyle = T.muted; ctx.font = '11px ui-sans-serif, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('κ = 0', zx, baseY + 15); ctx.textAlign = 'left';
  }
  document.getElementById('mc-field-skew').textContent = `pixel skew = ${skew >= 0 ? '+' : ''}${skew.toFixed(2)}`;
  const cap = document.getElementById('mc-single-caption');
  cap.innerHTML = mcState.field === 'gauss'
    ? 'A perfectly <b>symmetric</b> sky (pixel skew ≈ 0). Whatever skewness S₁ shows on the right comes from the few-mode effect alone.'
    : mcState.field === 'nonlin'
    ? 'Toy right-skewed sky (shifted log-normal: voids floored, peaks tall). Compare panel 3 with the Gaussian run.'
    : '<b>Mirrored sky −κ</b> (left-skewed pixels). Panel 3 is <b>identical, number for number</b>, to the right-skewed run: |−z| = |z|, so S₁ (and S₂, and the power spectrum) cannot see the sign of κ’s skewness.';
}

// Panel 3: histogram of S1_iso across simulated patches
function drawMCHist(T) {
  const { ctx, w, h } = fitCanvas(document.getElementById('canvas-mc-hist'));
  ctx.clearRect(0, 0, w, h);
  const arr = mcState.samples, n = arr.length;
  const padL = 14, padR = 14, padT = 24, padB = 26;
  const pw = w - padL - padR, ph = h - padT - padB, baseY = padT + ph;
  ctx.strokeStyle = T.border; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(padL, baseY); ctx.lineTo(w - padR, baseY); ctx.stroke();
  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
  if (n < 20) { document.getElementById('mc-skew-readout').textContent = 'simulating…'; return; }
  const { mu, sd, skew } = computeSkew(arr, n);
  const x = Array.from(arr, v => v / mu);         // S1 / <S1>
  const s = sd / mu;
  const lo = 1 - 3.6 * s, hi = 1 + 4.6 * s, nBins = 40, bw = (hi - lo) / nBins;
  const counts = new Float64Array(nBins);
  for (const v of x) { const b = Math.floor((v - lo) / bw); if (b >= 0 && b < nBins) counts[b]++; }
  let maxD = 0;
  for (let b = 0; b < nBins; b++) { counts[b] /= (n * bw); maxD = Math.max(maxD, counts[b]); }
  maxD = Math.max(maxD, 1 / (s * Math.sqrt(2 * Math.PI))) * 1.12;
  const barW = pw / nBins;
  ctx.fillStyle = skew > 0.15 ? 'rgba(235, 104, 52, 0.55)' : 'rgba(27, 175, 122, 0.50)';
  for (let b = 0; b < nBins; b++) { const bh = counts[b] / maxD * ph; ctx.fillRect(padL + b * barW, baseY - bh, Math.max(1, barW - 1), bh); }
  ctx.save(); ctx.setLineDash([5, 4]); ctx.strokeStyle = T.c1; ctx.lineWidth = 2; ctx.beginPath();
  for (let i = 0; i <= 120; i++) {
    const xv = lo + i / 120 * (hi - lo);
    const g = Math.exp(-0.5 * ((xv - 1) / s) ** 2) / (s * Math.sqrt(2 * Math.PI));
    const px = padL + i / 120 * pw, py = baseY - g / maxD * ph;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke(); ctx.restore();
  ctx.fillStyle = T.c1; ctx.fillText('--- Gaussian, same mean & σ', padL + 4, 16);
  ctx.fillStyle = T.muted; ctx.textAlign = 'center';
  ctx.fillText('S₁^iso / mean →', w / 2, baseY + 17); ctx.textAlign = 'left';

  const se = Math.sqrt(6 / n), j = mcState.j, cfg = mcState.cfg;
  document.getElementById('mc-skew-readout').textContent = `γ₁ = ${skew >= 0 ? '+' : ''}${skew.toFixed(2)} ± ${se.toFixed(2)}`;
  const naive = 0.631 / Math.sqrt(Math.max(1, cfg.Meff));
  const secs = ((performance.now() - mcState.startMs) / 1000).toFixed(0);
  document.getElementById('mc-hist-caption').innerHTML =
    `${n.toLocaleString()} / ${mcState.target.toLocaleString()} patches${mcState.target < 3183 ? ' (capped for speed; SE larger)' : ''}${mcState.running ? ' (running…)' : ''} · CV = σ/μ = ${s.toFixed(3)} · γ₁/CV = ${(skew / s).toFixed(2)} · ${secs}s` +
    `<br>Naive “N_eff independent Rayleighs” guess: γ₁ ≈ 0.631/√N_eff = ${naive.toFixed(2)} (ignores filter shape & edges)`;
}

// ---- controls ----
document.getElementById('mc-j').addEventListener('input', e => { mcState.j = Number(e.target.value); runMC(); });
document.getElementById('mc-resample').addEventListener('click', () => { mcState.seed++; runMC(); });
document.getElementById('mc-stop').addEventListener('click', () => { mcState.running = false; drawMCAll(); });
document.querySelectorAll('[data-field]').forEach(btn => {
  btn.addEventListener('click', () => {
    mcState.field = btn.dataset.field;
    document.querySelectorAll('[data-field]').forEach(b => b.dataset.active = (b === btn));
    runMC();
  });
});
document.querySelectorAll('[data-crop]').forEach(btn => {
  btn.addEventListener('click', () => {
    mcState.crop = btn.dataset.crop === '1';
    document.querySelectorAll('[data-crop]').forEach(b => b.dataset.active = (b === btn));
    runMC();
  });
});
document.querySelectorAll('[data-psize]').forEach(btn => {
  btn.addEventListener('click', () => {
    mcState.patchMult = Number(btn.dataset.psize);
    document.querySelectorAll('[data-psize]').forEach(b => b.dataset.active = (b === btn));
    runMC();
  });
});

// ---------- WEAK-LENSING SIGNAL ----------
const wlState = {
  view: 'lightcone', // 'lightcone' | 'raytrace'
  lcId: 0,           // 0 = lc0, 1 = lc1, 2 = lc2
  zShell: 0.50,
  sigma8: 0.81,
  agn: 1,       // 0 = DMO, 1 = Weak AGN, 2 = Strong AGN
  noise: 0,     // 0 = Noiseless, 1 = + Shape noise
  playing: true,
  phase: 0,
  gridN: 72,
  field: new Float32Array(72 * 72),
  noiseGrid: new Float32Array(72 * 72),
};

// Deterministic Gaussian noise grid so toggling noise is reproducible
(function initWLNoise() {
  let s = 1337;
  const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  for (let i = 0; i < wlState.noiseGrid.length; i++) {
    const u = Math.max(1e-6, rnd()), v = rnd();
    wlState.noiseGrid[i] = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
})();

function recomputeWLSignal() {
  const N = wlState.gridN;
  const amp = wlState.sigma8 / 0.81;
  // AGN suppresses compact cluster peaks and puffs their radius slightly!
  const peakSup = [1.22, 1.00, 0.72][wlState.agn];
  const coreSpread = [0.85, 1.00, 1.38][wlState.agn];
  const noiseAmp = wlState.noise ? 0.022 : 0.0;

  const peaks = [
    [0.24, 0.48, 0.135, 0.0016],
    [0.64, 0.50, 0.115, 0.0019],
    [0.44, 0.25, 0.095, 0.0014],
    [0.82, 0.74, 0.105, 0.0017],
    [0.20, 0.80, 0.080, 0.0015],
    [0.76, 0.22, 0.088, 0.0014],
  ];
  let sum = 0;
  for (let y = 0; y < N; y++) {
    const v = y / N;
    for (let x = 0; x < N; x++) {
      const u = x / N;
      let val = 0;
      // Sharp compact dark-matter halos (affected by AGN!)
      for (const [px, py, h, w2] of peaks) {
        const d2 = (u - px)**2 + (v - py)**2;
        val += h * peakSup * Math.exp(-d2 / (w2 * coreSpread));
      }
      // Connecting filaments
      val += 0.028 * Math.exp(-((v - 0.49)**2) / 0.0022) * Math.exp(-((u - 0.44)**2) / 0.08);
      val += 0.022 * Math.exp(-((u - 0.64 - 0.15*(v-0.5))**2) / 0.0020) * Math.exp(-((v - 0.5)**2) / 0.10);
      // Wide shallow cosmic voids (hard lower floor!)
      val -= 0.032 * Math.exp(-((u - 0.46)**2 + (v - 0.74)**2) / 0.032);
      val -= 0.026 * Math.exp(-((u - 0.16)**2 + (v - 0.22)**2) / 0.026);
      // Large-scale linear fluctuations (unaffected by AGN!)
      val += 0.011 * Math.sin(2*Math.PI*u) * Math.cos(2*Math.PI*v);
      val *= amp;
      val += wlState.noiseGrid[y * N + x] * noiseAmp;
      wlState.field[y * N + x] = val;
      sum += val;
    }
  }
  const mean = sum / (N * N);
  for (let i = 0; i < N * N; i++) wlState.field[i] -= mean;

  const s8Tag = Math.abs(wlState.sigma8 - 0.81) < 0.015 ? ' (FLAMINGO)' : '';
  document.getElementById('wl-s8-readout').textContent = `σ₈ = ${wlState.sigma8.toFixed(2)}${s8Tag}`;
}

function drawWLRaytrace(T) {
  const { ctx, w, h } = fitCanvas(document.getElementById('canvas-wl-raytrace'));
  ctx.clearRect(0, 0, w, h);

  const xSrc = w * 0.10;
  const xLens = w * 0.48;
  const xObs = w * 0.86;
  const yTop = h * 0.30; // Cluster halo line of sight
  const yBot = h * 0.74; // Cosmic void line of sight

  // Subtle lightcone wedge background
  ctx.fillStyle = T.isLight ? 'rgba(42,120,214,0.05)' : 'rgba(42,120,214,0.08)';
  ctx.beginPath();
  ctx.moveTo(xObs, h * 0.52);
  ctx.lineTo(xSrc, 16);
  ctx.lineTo(xSrc, h - 16);
  ctx.closePath();
  ctx.fill();

  // Middle: Foreground Cosmic Web (Top = Dense Cluster Halo + AGN Gas; Bottom = Cosmic Void)
  const amp = wlState.sigma8 / 0.81;
  const gasRadius = [22, 30, 44][wlState.agn] * (0.85 + 0.15 * amp);
  const coreBright = [1.0, 0.82, 0.55][wlState.agn];

  // Cluster halo glow (puffs out as AGN increases!)
  const cg = ctx.createRadialGradient(xLens, yTop, 3, xLens, yTop, gasRadius);
  cg.addColorStop(0, `rgba(251, 191, 36, ${(0.95 * coreBright).toFixed(2)})`);
  cg.addColorStop(0.45, `rgba(235, 104, 52, ${(0.55 * coreBright).toFixed(2)})`);
  cg.addColorStop(1, 'rgba(235, 104, 52, 0)');
  ctx.fillStyle = cg;
  ctx.beginPath(); ctx.arc(xLens, yTop, gasRadius, 0, Math.PI * 2); ctx.fill();

  // Void region (dashed underdense circle)
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = T.c1;
  ctx.fillStyle = T.isLight ? 'rgba(42,120,214,0.08)' : 'rgba(15,23,42,0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(xLens, yBot, 26, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();

  // Light rays curving around cluster (converging!) vs straight/diverging through void
  const bend = 16 * amp * [1.15, 1.0, 0.78][wlState.agn];
  const rays = [
    { y0: yTop - 16, ym: yTop - 16 - bend * 0.45, y1: yTop - 8, col: T.c2 },
    { y0: yTop + 16, ym: yTop + 16 + bend * 0.45, y1: yTop + 8, col: T.c2 },
    { y0: yBot - 11, ym: yBot - 14, y1: yBot - 13, col: T.c1 },
    { y0: yBot + 11, ym: yBot + 14, y1: yBot + 13, col: T.c1 },
  ];
  for (const r of rays) {
    ctx.strokeStyle = r.col;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(xSrc + 14, r.y0);
    ctx.quadraticCurveTo(xLens, r.ym, xObs - 18, r.y1);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Animated photon pulse along each ray
    for (let k = 0; k < 2; k++) {
      const t = (wlState.phase * 0.45 + k * 0.5) % 1;
      const bx = (1-t)*(1-t)*(xSrc+14) + 2*(1-t)*t*xLens + t*t*(xObs-18);
      const by = (1-t)*(1-t)*r.y0 + 2*(1-t)*t*r.ym + t*t*r.y1;
      ctx.fillStyle = '#fde047';
      ctx.beginPath(); ctx.arc(bx, by, 3.2, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Left: Unlensed round background source galaxies (z ~ 1.5)
  for (const gy of [yTop, yBot]) {
    ctx.fillStyle = T.c3;
    ctx.beginPath(); ctx.arc(xSrc, gy, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = T.fg; ctx.lineWidth = 1.2; ctx.stroke();
  }

  // Right: Observed lensed galaxy images (Top = magnified & sheared; Bottom = slightly demagnified)
  const mag = 1 + 0.35 * amp * coreBright;
  ctx.save();
  ctx.translate(xObs, yTop);
  ctx.fillStyle = T.c2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 9 * mag * 1.25, 9 * mag * 0.78, 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = T.fg; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(xObs, yBot);
  ctx.fillStyle = T.c1;
  ctx.beginPath(); ctx.arc(0, 0, 7.2, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = T.fg; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.restore();

  // Labels
  ctx.font = 'bold 12px ui-sans-serif, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = T.fg;
  ctx.fillText('Source Galaxies (z ≈ 1.5)', xSrc + 18, 18);
  ctx.fillText('Cosmic Web (Lightcone)', xLens, 18);
  ctx.fillText('Observed Sky (Euclid/LSST)', xObs - 12, 18);

  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillStyle = T.c2;
  ctx.fillText('Cluster Halo (δ > 0)', xLens, yTop + gasRadius + 14);
  ctx.fillText('κ > 0 (Magnified + Sheared)', xObs - 12, yTop + 28);
  ctx.fillStyle = T.c1;
  ctx.fillText('Cosmic Void (δ < 0)', xLens, yBot + 40);
  ctx.fillText('κ < 0 (Demagnified)', xObs - 12, yBot + 26);
  ctx.textAlign = 'left';
}

function drawWLSlice(T) {
  const { ctx, w, h } = fitCanvas(document.getElementById('canvas-wl-slice'));
  ctx.clearRect(0, 0, w, h);

  const N = wlState.gridN;
  const row = Math.floor(N * 0.49); // crosses clusters & voids!
  let minV = Infinity, maxV = -Infinity;
  for (let x = 0; x < N; x++) {
    const val = wlState.field[row * N + x];
    minV = Math.min(minV, val); maxV = Math.max(maxV, val);
  }
  document.getElementById('wl-slice-range').textContent = `κ ∈ [${minV.toFixed(3)}, +${maxV.toFixed(3)}]`;

  const padL = 44, padR = 12, padT = 16, padB = 26;
  const pw = w - padL - padR, ph = h - padT - padB;
  const yMin = -0.075, yMax = 0.175;
  const toY = v => padT + ph * (1 - (Math.max(yMin, Math.min(yMax, v)) - yMin) / (yMax - yMin));
  const y0 = toY(0);

  // Zero mean line
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = T.muted; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(padL, y0); ctx.lineTo(w - padR, y0); ctx.stroke();
  ctx.restore();

  // Fill positive (clusters) orange, negative (voids) blue
  ctx.beginPath();
  ctx.moveTo(padL, y0);
  for (let x = 0; x < N; x++) {
    const px = padL + (x / (N - 1)) * pw;
    const val = wlState.field[row * N + x];
    ctx.lineTo(px, toY(Math.max(0, val)));
  }
  ctx.lineTo(padL + pw, y0);
  ctx.closePath();
  ctx.fillStyle = 'rgba(235, 104, 52, 0.25)';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(padL, y0);
  for (let x = 0; x < N; x++) {
    const px = padL + (x / (N - 1)) * pw;
    const val = wlState.field[row * N + x];
    ctx.lineTo(px, toY(Math.min(0, val)));
  }
  ctx.lineTo(padL + pw, y0);
  ctx.closePath();
  ctx.fillStyle = 'rgba(42, 120, 214, 0.25)';
  ctx.fill();

  // Signal curve
  ctx.strokeStyle = T.fg; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x < N; x++) {
    const px = padL + (x / (N - 1)) * pw;
    const py = toY(wlState.field[row * N + x]);
    if (x === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();

  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillStyle = T.muted; ctx.textAlign = 'right';
  ctx.fillText('+0.15', padL - 5, toY(0.15) + 4);
  ctx.fillText('0.00', padL - 5, y0 + 4);
  ctx.fillText('−0.05', padL - 5, toY(-0.05) + 4);
  ctx.textAlign = 'center';
  ctx.fillText('Sky position x across 1 patch (−1.8° → +1.8°)', padL + pw/2, h - 6);
  ctx.textAlign = 'left';
}

function drawWLMap() {
  const c = document.getElementById('canvas-wl-map');
  const ctx = c.getContext('2d');
  const W = c.width, H = c.height;
  const N = wlState.gridN;
  const off = document.createElement('canvas');
  off.width = N; off.height = N;
  const octx = off.getContext('2d');
  const img = octx.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const v = Math.max(0, Math.min(1, (wlState.field[i] + 0.045) / 0.165));
    img.data[i*4] = Math.min(255, Math.floor(18 + 237 * Math.pow(v, 0.78)));
    img.data[i*4+1] = Math.min(255, Math.floor(20 + 195 * Math.pow(v, 1.32)));
    img.data[i*4+2] = Math.min(255, Math.floor(55 + 145 * Math.sin(v * Math.PI * 0.85)));
    img.data[i*4+3] = 255;
  }
  octx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(off, 0, 0, W, H);
  // Dashed slice indicator line at row 0.49
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
  ctx.setLineDash([4, 3]);
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(0, H * 0.49); ctx.lineTo(W, H * 0.49); ctx.stroke();
  ctx.setLineDash([]);
}

function drawWLHist(T) {
  const { ctx, w, h } = fitCanvas(document.getElementById('canvas-wl-hist'));
  ctx.clearRect(0, 0, w, h);

  const arr = wlState.field;
  const { mu, sd, skew } = computeSkew(arr, arr.length);
  document.getElementById('wl-kappa-skew').textContent = `skew(κ) = ${skew >= 0 ? '+' : ''}${skew.toFixed(2)}`;

  const lo = -0.065, hi = 0.145;
  const nBins = 34;
  const bw = (hi - lo) / nBins;
  const counts = new Float64Array(nBins);
  for (let i = 0; i < arr.length; i++) {
    const b = Math.floor((arr[i] - lo) / bw);
    if (b >= 0 && b < nBins) counts[b]++;
  }
  let maxD = 0;
  for (let b = 0; b < nBins; b++) { counts[b] /= (arr.length * bw); maxD = Math.max(maxD, counts[b]); }
  maxD *= 1.12;

  const padL = 14, padR = 12, padT = 22, padB = 26;
  const pw = w - padL - padR, ph = h - padT - padB;
  const baseY = padT + ph;
  const barW = pw / nBins;

  for (let b = 0; b < nBins; b++) {
    const xMid = lo + (b + 0.5) * bw;
    ctx.fillStyle = xMid >= 0 ? 'rgba(235, 104, 52, 0.62)' : 'rgba(42, 120, 214, 0.58)';
    const bh = (counts[b] / maxD) * ph;
    ctx.fillRect(padL + b * barW, baseY - bh, Math.max(1, barW - 1), bh);
  }
  // Gaussian reference
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = T.muted; ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let i = 0; i <= 90; i++) {
    const x = lo + (i / 90) * (hi - lo);
    const g = Math.exp(-0.5 * ((x - mu) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI));
    const px = padL + (i / 90) * pw;
    const py = baseY - Math.min(1, g / maxD) * ph;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.restore();

  const zeroX = padL + ((0 - lo) / (hi - lo)) * pw;
  ctx.strokeStyle = T.border; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(padL, baseY); ctx.lineTo(w - padR, baseY); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(zeroX, padT); ctx.lineTo(zeroX, baseY); ctx.stroke();

  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillStyle = T.c1; ctx.fillText('Voids (κ<0)', padL + 2, 14);
  ctx.fillStyle = T.c2; ctx.textAlign = 'right'; ctx.fillText('Clusters (κ>0) →', w - padR, 14);
  ctx.fillStyle = T.muted; ctx.textAlign = 'center';
  ctx.fillText('0', zeroX, baseY + 16);
  ctx.textAlign = 'left';
}

function drawWLLightcone(T) {
  const { ctx, w, h } = fitCanvas(document.getElementById('canvas-wl-raytrace'));
  ctx.clearRect(0, 0, w, h);

  const splitX = w * 0.50;
  const zNow = wlState.zShell; // 0 (today) .. 1.5 (source galaxies)
  const zFrac = zNow / 1.5;    // 0 at top apex, 1 at bottom base

  // ---- LEFT HALF: SPACETIME PAST LIGHTCONE (Space vs. Time / z) ----
  const coneCx = splitX * 0.44;
  const topY = 34;
  const botY = h - 26;
  const coneH = botY - topY;
  const maxHalfW = Math.min(splitX * 0.34, coneH * 0.62);

  // Divider
  ctx.strokeStyle = T.border; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(splitX, 8); ctx.lineTo(splitX, h - 8); ctx.stroke();

  // Horizontal "Snapshot" time slices (showing constant-time slices vs diagonal lightcone!)
  const snapZs = [0.0, 0.5, 1.0, 1.5];
  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
  for (const sz of snapZs) {
    const sy = topY + (sz / 1.5) * coneH;
    ctx.save();
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = T.isLight ? 'rgba(100,116,139,0.32)' : 'rgba(148,163,184,0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(14, sy); ctx.lineTo(splitX - 58, sy); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = T.muted;
    ctx.fillText(`z=${sz.toFixed(1)}`, 8, sy - 3);
  }

  // Past lightcone triangle fill (colored subtly by lensing weight W(z)!)
  const coneGrad = ctx.createLinearGradient(0, topY, 0, botY);
  coneGrad.addColorStop(0, 'rgba(42, 120, 214, 0.08)');
  coneGrad.addColorStop(0.36, 'rgba(235, 104, 52, 0.22)'); // Peak lensing kernel around z ~ 0.5!
  coneGrad.addColorStop(1, 'rgba(42, 120, 214, 0.08)');
  ctx.beginPath();
  ctx.moveTo(coneCx, topY);
  ctx.lineTo(coneCx - maxHalfW, botY);
  ctx.lineTo(coneCx + maxHalfW, botY);
  ctx.closePath();
  ctx.fillStyle = coneGrad;
  ctx.fill();

  // Cosmic web clumps inside cone (smoother at bottom z=1.5, sharper/denser near top z=0!)
  for (let k = 0; k < 28; k++) {
    const fz = ((k * 0.37 + 0.09) % 0.92) + 0.05;
    const fx = (Math.sin(k * 4.7 + wlState.lcId * 2.1) * 0.78);
    const px = coneCx + fx * fz * maxHalfW;
    const py = topY + fz * coneH;
    // Younger universe (high fz) = softer/smaller contrast; today (low fz) = sharper collapsed halos
    const sharpness = 1 - 0.65 * fz;
    const rad = 2.0 + 2.6 * sharpness;
    ctx.fillStyle = `rgba(235, 104, 52, ${(0.25 + 0.65 * sharpness).toFixed(2)})`;
    ctx.beginPath(); ctx.arc(px, py, rad, 0, Math.PI * 2); ctx.fill();
  }

  // Cone boundary edges (null rays traveling at speed c)
  ctx.strokeStyle = T.c1; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(coneCx - maxHalfW, botY);
  ctx.lineTo(coneCx, topY);
  ctx.lineTo(coneCx + maxHalfW, botY);
  ctx.stroke();

  // Active redshift shell cut across the lightcone
  const curY = topY + zFrac * coneH;
  const curHalfW = Math.max(4, zFrac * maxHalfW);
  ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(coneCx, curY, curHalfW, Math.max(2.5, curHalfW * 0.16), 0, 0, Math.PI * 2);
  ctx.stroke();

  // Animated photons climbing UP both sides of the lightcone to Observer
  for (let side of [-1, 1]) {
    const pf = 1 - ((wlState.phase * 0.35) % 1); // 1 -> 0 (climbing up to z=0!)
    const px = coneCx + side * pf * maxHalfW;
    const py = topY + pf * coneH;
    ctx.fillStyle = '#fde047';
    ctx.beginPath(); ctx.arc(px, py, 3.8, 0, Math.PI * 2); ctx.fill();
  }

  // Observer dot at apex (z = 0, Today)
  ctx.fillStyle = T.c3;
  ctx.beginPath(); ctx.arc(coneCx, topY, 5.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = T.fg; ctx.lineWidth = 1.4; ctx.stroke();

  // Lensing efficiency kernel W(χ) curve on right margin of left panel
  const kx0 = splitX - 52;
  const kw = 40;
  ctx.strokeStyle = T.c2; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i <= 50; i++) {
    const f = i / 50;
    const wKern = 4 * f * (1 - f) * (1.2 - 0.35 * f); // peaks around z~0.55!
    const x = kx0 + wKern * kw;
    const y = topY + f * coneH;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.fillStyle = T.c2; ctx.textAlign = 'center';
  ctx.fillText('W(χ)', kx0 + kw * 0.55, topY - 8);
  ctx.fillStyle = T.fg;
  ctx.font = 'bold 12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('1. Past Lightcone (Space vs. Time)', coneCx + 8, 16);
  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillStyle = T.c3;
  ctx.fillText('Observer (Today)', coneCx + 58, topY + 4);
  ctx.fillStyle = T.muted;
  ctx.fillText('◄── Comoving Space χ ──►', coneCx, h - 7);

  // ---- RIGHT HALF: PERIODIC BOX (1000 Mpc/h) + CONCENTRIC SHELLS ----
  const rCx = splitX + (w - splitX) * 0.50;
  const rCy = h * 0.54;
  const maxR = Math.min((w - splitX) * 0.38, h * 0.38);

  // Tiled periodic 1000 Mpc/h box grid!
  const tile = maxR * 0.72;
  const obsShifts = [[0, 0], [0.28, -0.22], [-0.24, 0.26]][wlState.lcId];
  const ox = rCx + obsShifts[0] * tile * 0.45;
  const oy = rCy + obsShifts[1] * tile * 0.45;

  ctx.save();
  ctx.beginPath();
  ctx.rect(splitX + 10, 26, w - splitX - 20, h - 38);
  ctx.clip();

  // Draw periodic box boundaries (3x3 repeated cubes)
  ctx.strokeStyle = T.isLight ? 'rgba(100,116,139,0.28)' : 'rgba(148,163,184,0.22)';
  ctx.lineWidth = 1;
  for (let gx = -2; gx <= 2; gx++) {
    const lx = rCx + gx * tile - tile * 0.5;
    ctx.beginPath(); ctx.moveTo(lx, 26); ctx.lineTo(lx, h - 14); ctx.stroke();
  }
  for (let gy = -2; gy <= 2; gy++) {
    const ly = rCy + gy * tile - tile * 0.5;
    ctx.beginPath(); ctx.moveTo(splitX + 10, ly); ctx.lineTo(w - 10, ly); ctx.stroke();
  }

  // Draw repeated cosmic clusters inside periodic boxes (same pattern repeats periodically!)
  const boxClusters = [[0.22,0.30],[0.74,0.28],[0.52,0.72],[0.18,0.78],[0.80,0.68]];
  for (let gx = -2; gx <= 1; gx++) {
    for (let gy = -2; gy <= 1; gy++) {
      const bx0 = rCx + gx * tile - tile * 0.5;
      const by0 = rCy + gy * tile - tile * 0.5;
      for (const [cu, cv] of boxClusters) {
        ctx.fillStyle = 'rgba(235, 104, 52, 0.42)';
        ctx.beginPath(); ctx.arc(bx0 + cu * tile, by0 + cv * tile, 2.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  // Concentric lightcone shells centered at observer (ox, oy)
  for (const sz of [0.35, 0.70, 1.05, 1.50]) {
    const sr = (sz / 1.5) * maxR;
    ctx.strokeStyle = sz === 1.50 ? T.c1 : (T.isLight ? 'rgba(42,120,214,0.35)' : 'rgba(96,165,250,0.32)');
    ctx.lineWidth = sz === 1.50 ? 1.8 : 1;
    ctx.beginPath(); ctx.arc(ox, oy, sr, 0, Math.PI * 2); ctx.stroke();
  }

  // Active shell ring at current redshift zNow!
  const actR = Math.max(4, zFrac * maxR);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(ox, oy, actR, 0, Math.PI * 2); ctx.stroke();

  // One highlighted line of sight (integrating shells -> 1 HEALPix pixel!)
  const losAng = -0.58;
  ctx.strokeStyle = T.c2; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ox + Math.cos(losAng) * maxR, oy + Math.sin(losAng) * maxR);
  ctx.stroke();

  // Observer dot labeled lc0 / lc1 / lc2
  ctx.fillStyle = T.c3;
  ctx.beginPath(); ctx.arc(ox, oy, 5.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = T.fg; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = T.fg;
  ctx.font = 'bold 12px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`lc${wlState.lcId}`, ox + 8, oy + 4);

  ctx.restore();

  // Labels for right panel
  ctx.font = 'bold 12px ui-sans-serif, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = T.fg;
  ctx.fillText('2. Concentric Shells in Periodic Simulation Box (1000 Mpc/h)', rCx, 16);
  ctx.font = '12px ui-sans-serif, system-ui, sans-serif';
  ctx.fillStyle = T.muted;
  ctx.fillText(`Highlighted shell: z = ${zNow.toFixed(2)}  ·  Radial line = ∫ W(χ) δ_m dχ → 1 sky pixel`, rCx, h - 7);
  ctx.textAlign = 'left';
}

function drawWLTopStage(T) {
  if (wlState.view === 'lightcone') drawWLLightcone(T);
  else drawWLRaytrace(T);
}

function drawWLAll() {
  const T = getTheme();
  drawWLTopStage(T);
  drawWLSlice(T);
  drawWLMap();
  drawWLHist(T);
}

document.querySelectorAll('[data-wlview]').forEach(btn => {
  btn.addEventListener('click', () => {
    wlState.view = btn.dataset.wlview;
    document.querySelectorAll('[data-wlview]').forEach(b => b.dataset.active = (b === btn));
    document.getElementById('lc-controls').classList.toggle('hidden', wlState.view !== 'lightcone');
    document.getElementById('lc-caption').innerHTML = wlState.view === 'lightcone'
      ? '<strong class="text-[var(--foreground)]">Snapshot vs. Lightcone:</strong> A simulation <em>snapshot</em> freezes the 1000 Mpc/h box at one time (horizontal line). A <strong>past lightcone</strong> cuts diagonally through time — nearby shells show today\'s collapsed cosmic web (z≈0), while distant shells show the younger, smoother universe (z≈1.5). Stacking concentric shells weighted by <span class="font-mono">W(χ)</span> produces a full-sky κ map! Switch <span class="font-mono">lc0 → lc1 → lc2</span> to move the virtual observer inside the periodic box.'
      : '<strong class="text-[var(--foreground)]">Gravitational Lensing Ray-Tracing:</strong> Photons from background galaxies (z≈1.5) curve around massive foreground clusters (producing convergence κ&gt;0 + tangential shear) and pass straighter through empty cosmic voids (κ&lt;0).';
    drawWLTopStage(getTheme());
  });
});
document.getElementById('lc-z-slider').addEventListener('input', e => {
  wlState.zShell = Number(e.target.value);
  wlState.playing = false;
  document.getElementById('wl-play').textContent = 'Play Animation';
  document.getElementById('lc-z-readout').textContent = `z = ${wlState.zShell.toFixed(2)}`;
  drawWLTopStage(getTheme());
});
document.querySelectorAll('[data-lc]').forEach(btn => {
  btn.addEventListener('click', () => {
    wlState.lcId = Number(btn.dataset.lc);
    document.querySelectorAll('[data-lc]').forEach(b => b.dataset.active = (b === btn));
    drawWLTopStage(getTheme());
  });
});
document.getElementById('wl-s8').addEventListener('input', e => {
  wlState.sigma8 = Number(e.target.value);
  recomputeWLSignal();
  drawWLAll();
});
document.querySelectorAll('[data-agn]').forEach(btn => {
  btn.addEventListener('click', () => {
    wlState.agn = Number(btn.dataset.agn);
    document.querySelectorAll('[data-agn]').forEach(b => b.dataset.active = (b === btn));
    recomputeWLSignal();
    drawWLAll();
  });
});
document.querySelectorAll('[data-noise]').forEach(btn => {
  btn.addEventListener('click', () => {
    wlState.noise = Number(btn.dataset.noise);
    document.querySelectorAll('[data-noise]').forEach(b => b.dataset.active = (b === btn));
    recomputeWLSignal();
    drawWLAll();
  });
});
document.getElementById('wl-play').addEventListener('click', e => {
  wlState.playing = !wlState.playing;
  e.target.textContent = wlState.playing ? 'Pause Animation' : 'Play Animation';
});

// ---------- SECOND-ORDER CASCADE ----------
const S2N = 64;
const s2Demo = {
  mapType: 'filaments', // 'filaments' | 'blobs' | 'gauss'
  j1: 1,
  j2: 3,
  l1: 1,
  dl: 0,
  playing: false,
  timer: 0,
  input: new Float32Array(S2N * S2N),
  u1: new Float32Array(S2N * S2N),
  u2: new Float32Array(S2N * S2N),
  s1Val: 0,
  s2Curve: new Float64Array(8),
};

function buildS2TestMap() {
  const N = S2N;
  let seed = 4242;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const gn = () => Math.sqrt(-2 * Math.log(Math.max(1e-6, rnd()))) * Math.cos(2 * Math.PI * rnd());
  const arr = s2Demo.input;

  if (s2Demo.mapType === 'gauss') {
    // Band-limited smooth Gaussian random field
    const re = new Float64Array(N * N), im = new Float64Array(N * N);
    for (let y = 0; y < N; y++) {
      const ky = y > N / 2 ? y - N : y;
      for (let x = 0; x < N; x++) {
        const kx = x > N / 2 ? x - N : x;
        const k = Math.hypot(kx, ky);
        if (k < 1) continue;
        const amp = Math.pow(k, -0.9) * Math.exp(-k * k / 220);
        re[y * N + x] = gn() * amp;
        im[y * N + x] = gn() * amp;
      }
    }
    fft2d(re, im, N, true);
    for (let i = 0; i < N * N; i++) arr[i] = re[i];
  } else if (s2Demo.mapType === 'blobs') {
    arr.fill(0);
    for (let b = 0; b < 14; b++) {
      const cx = rnd(), cy = rnd(), w2 = 0.0012 + rnd() * 0.0015, amp = 0.7 + rnd() * 0.8;
      for (let y = 0; y < N; y++) {
        let dy = y / N - cy; if (dy > 0.5) dy -= 1; if (dy < -0.5) dy += 1;
        for (let x = 0; x < N; x++) {
          let dx = x / N - cx; if (dx > 0.5) dx -= 1; if (dx < -0.5) dx += 1;
          arr[y * N + x] += amp * Math.exp(-(dx * dx + dy * dy) / w2);
        }
      }
    }
  } else {
    // Cosmic filaments + clusters along aligned ridges
    arr.fill(0);
    const lines = [
      [0.25, 0.25, 0.39, 0.35],
      [0.68, 0.55, 0.39, 0.35],
      [0.45, 0.78, 1.96, 0.28],
      [0.20, 0.72, 0.39, 0.22],
    ];
    for (let y = 0; y < N; y++) {
      const v = y / N;
      for (let x = 0; x < N; x++) {
        const u = x / N;
        let val = 0;
        for (const [cx, cy, ang, len] of lines) {
          let dx = u - cx; if (dx > 0.5) dx -= 1; if (dx < -0.5) dx += 1;
          let dy = v - cy; if (dy > 0.5) dy -= 1; if (dy < -0.5) dy += 1;
          const par = dx * Math.cos(ang) + dy * Math.sin(ang);
          const perp = -dx * Math.sin(ang) + dy * Math.cos(ang);
          val += 1.2 * Math.exp(-(perp * perp) / 0.0009) * Math.exp(-(par * par) / (len * len * 0.35));
        }
        // Fine beads along ridges + gentle voids
        val += 0.25 * Math.sin(u * 20) * Math.cos(v * 20) * Math.max(0, val);
        arr[y * N + x] = val;
      }
    }
  }
  // Standardize to exact zero mean, unit variance so all 3 maps have identical variance!
  let m = 0; for (let i = 0; i < N * N; i++) m += arr[i]; m /= N * N;
  let v2 = 0; for (let i = 0; i < N * N; i++) { arr[i] -= m; v2 += arr[i] * arr[i]; }
  const sd = Math.sqrt(v2 / (N * N)) || 1;
  for (let i = 0; i < N * N; i++) arr[i] /= sd;
}

function convolveMorletMag(fieldArr, j, l) {
  const N = S2N;
  const sigma = 1.15 * Math.pow(1.48, j - 1);
  const theta = (l * Math.PI) / 8;
  const k0 = 2.6 / sigma;
  const kx0 = k0 * Math.cos(theta), ky0 = k0 * Math.sin(theta);

  const fRe = new Float64Array(N * N), fIm = new Float64Array(N * N);
  for (let i = 0; i < N * N; i++) fRe[i] = fieldArr[i];
  fft2d(fRe, fIm, N, false);

  const wRe = new Float64Array(N * N), wIm = new Float64Array(N * N);
  let sCos = 0, sEnv = 0;
  for (let y = 0; y < N; y++) {
    const dy = y > N / 2 ? y - N : y;
    for (let x = 0; x < N; x++) {
      const dx = x > N / 2 ? x - N : x;
      const env = Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma));
      sEnv += env; sCos += env * Math.cos(dx * kx0 + dy * ky0);
    }
  }
  const beta = sCos / sEnv;
  let normL1 = 0;
  for (let y = 0; y < N; y++) {
    const dy = y > N / 2 ? y - N : y;
    for (let x = 0; x < N; x++) {
      const dx = x > N / 2 ? x - N : x;
      const env = Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma));
      const ph = dx * kx0 + dy * ky0;
      const r = env * (Math.cos(ph) - beta), im = env * Math.sin(ph);
      wRe[y * N + x] = r; wIm[y * N + x] = im;
      normL1 += Math.hypot(r, im);
    }
  }
  for (let i = 0; i < N * N; i++) { wRe[i] /= normL1; wIm[i] /= normL1; }
  fft2d(wRe, wIm, N, false);

  const oRe = new Float64Array(N * N), oIm = new Float64Array(N * N);
  for (let i = 0; i < N * N; i++) {
    oRe[i] = fRe[i] * wRe[i] - fIm[i] * wIm[i];
    oIm[i] = fRe[i] * wIm[i] + fIm[i] * wRe[i];
  }
  fft2d(oRe, oIm, N, true);
  const mag = new Float32Array(N * N);
  let mean = 0;
  for (let i = 0; i < N * N; i++) { mag[i] = Math.hypot(oRe[i], oIm[i]); mean += mag[i]; }
  return { mag, mean: mean / (N * N) };
}

function recomputeS2Demo() {
  if (s2Demo.j2 < s2Demo.j1) {
    s2Demo.j2 = s2Demo.j1;
    document.getElementById('s2-j2').value = s2Demo.j2;
  }
  buildS2TestMap();
  // Compute orientation-averaged S2(dl) across 4 l1 angles for clean s21/s22, and display l1=1 maps
  const r1 = convolveMorletMag(s2Demo.input, s2Demo.j1, s2Demo.l1);
  s2Demo.u1 = r1.mag;
  s2Demo.s1Val = r1.mean;

  // Average over l1 = 0, 2, 4, 6 for rotationally stable S2(dl) curve
  const l1List = [0, 1, 2, 3, 4, 5, 6, 7];
  s2Demo.s2Curve.fill(0);
  let s1Iso = 0;
  for (const l1 of l1List) {
    const u1k = (l1 === s2Demo.l1) ? r1 : convolveMorletMag(s2Demo.input, s2Demo.j1, l1);
    s1Iso += u1k.mean / l1List.length;
    for (let dl = 0; dl < 8; dl++) {
      const l2 = (l1 + dl) % 8;
      const r2 = convolveMorletMag(u1k.mag, s2Demo.j2, l2);
      s2Demo.s2Curve[dl] += r2.mean / l1List.length;
      if (l1 === s2Demo.l1 && dl === s2Demo.dl) s2Demo.u2 = r2.mag;
    }
  }
  s2Demo.s1Iso = s1Iso;

  document.getElementById('s2-j1-out').textContent = `j₁ = ${s2Demo.j1}`;
  document.getElementById('s2-j2-out').textContent = `j₂ = ${s2Demo.j2}`;
  const deg = (s2Demo.dl * 22.5).toFixed(1);
  const tag = s2Demo.dl === 0 ? ' (∥ parallel)' : s2Demo.dl === 4 ? ' (⊥ perp)' : '';
  document.getElementById('s2-dl-out').textContent = `Δl = ${s2Demo.dl} (${deg}°${tag})`;
}

function drawS2DemoAll() {
  const T = getTheme();
  renderFieldToCanvas(document.getElementById('canvas-s2-in'), s2Demo.input, 'kappa');
  renderFieldToCanvas(document.getElementById('canvas-s2-u1'), s2Demo.u1, 'mag');
  renderFieldToCanvas(document.getElementById('canvas-s2-u2'), s2Demo.u2, 'mag');

  const s2Mean = Array.from(s2Demo.s2Curve).reduce((a, b) => a + b, 0) / 8;
  const s21Val = s2Mean / Math.max(1e-9, s2Demo.s1Iso);
  const s22Val = s2Demo.s2Curve[0] / Math.max(1e-9, s2Demo.s2Curve[4]);
  document.getElementById('s2-val-s1').textContent = `S1 = ${s2Demo.s1Iso.toFixed(3)}`;
  document.getElementById('s2-val-s2').textContent = `S2(Δl) = ${s2Demo.s2Curve[s2Demo.dl].toFixed(3)}`;
  document.getElementById('s2-val-s21').textContent = s21Val.toFixed(3);
  document.getElementById('s2-val-s22').textContent = s22Val.toFixed(2);
  document.getElementById('s2-explain').textContent = s2Demo.mapType === 'filaments'
    ? 'Filaments align fine structure along long ridges → strong clustering (s21) and directional s22!'
    : s2Demo.mapType === 'blobs'
    ? 'Isolated round clusters have high sparsity s21 (concentrated peaks) but more isotropic shape s22!'
    : 'Gaussian noise has uniform random phases → lowest clustering s21!';

  const canvas = document.getElementById('canvas-s2-curve');
  const { ctx, w, h } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);
  const padL = 10, padR = 10, padT = 14, padB = 22;
  const pw = w - padL - padR, ph = h - padT - padB;
  const mn = Math.min(...s2Demo.s2Curve) * 0.90, mx = Math.max(...s2Demo.s2Curve) * 1.08;
  const toX = l => padL + (l / 7) * pw;
  const toY = v => padT + ph * (1 - (v - mn) / Math.max(1e-9, mx - mn));
  ctx.strokeStyle = T.c2; ctx.lineWidth = 2; ctx.beginPath();
  for (let l = 0; l < 8; l++) { if (l) ctx.lineTo(toX(l), toY(s2Demo.s2Curve[l])); else ctx.moveTo(toX(l), toY(s2Demo.s2Curve[l])); }
  ctx.stroke();
  for (let l = 0; l < 8; l++) {
    ctx.fillStyle = l === s2Demo.dl ? T.primary : T.c2;
    ctx.beginPath(); ctx.arc(toX(l), toY(s2Demo.s2Curve[l]), l === s2Demo.dl ? 5 : 3, 0, Math.PI * 2); ctx.fill();
    ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
    ctx.fillStyle = l === s2Demo.dl ? T.fg : T.muted; ctx.textAlign = 'center';
    ctx.fillText(l === 0 ? '∥' : l === 4 ? '⊥' : String(l), toX(l), h - 6);
  }
  ctx.textAlign = 'left';
}

document.querySelectorAll('[data-s2map]').forEach(btn => {
  btn.addEventListener('click', () => {
    s2Demo.mapType = btn.dataset.s2map;
    document.querySelectorAll('[data-s2map]').forEach(b => b.dataset.active = (b === btn));
    recomputeS2Demo(); drawS2DemoAll();
  });
});
document.getElementById('s2-j1').addEventListener('input', e => {
  s2Demo.j1 = Number(e.target.value);
  recomputeS2Demo(); drawS2DemoAll();
});
document.getElementById('s2-j2').addEventListener('input', e => {
  s2Demo.j2 = Math.max(s2Demo.j1, Number(e.target.value));
  e.target.value = s2Demo.j2;
  recomputeS2Demo(); drawS2DemoAll();
});
document.getElementById('s2-dl').addEventListener('input', e => {
  s2Demo.dl = Number(e.target.value);
  s2Demo.playing = false;
  document.getElementById('s2-play').textContent = 'Auto-Rotate Δl';
  recomputeS2Demo(); drawS2DemoAll();
});
document.getElementById('s2-play').addEventListener('click', e => {
  s2Demo.playing = !s2Demo.playing;
  e.target.textContent = s2Demo.playing ? 'Stop Rotation' : 'Auto-Rotate Δl';
});

// ---------- NAVIGATION ----------
const MODULES = [
  { title: '1 · Data', panels: [[4, 'a · Weak-lensing signal κ'], [0, 'b · Full sky → square patches']] },
  { title: '2 · Scattering transform', panels: [[1, 'a · Wavelet, scale j, ⋆ and |·|'], [2, 'b · 262,144 px → 8 numbers'], [7, 'c · Second-order cascade (S₂, s₂₁)']] },
  { title: '3 · Few-mode effect', panels: [[3, 'Live simulation']] },
  { title: '4 · Statistical tools', panels: [[10, 'a · Skew-Normal explorer'], [17, 'b · Estimated covariance']] },
];
const ALL_PANELS = MODULES.flatMap(m => m.panels.map(p => p[0]));
let activeModule = 0;

function moduleOfPanel(p) { return MODULES.findIndex(m => m.panels.some(q => q[0] === p)); }

function renderNav() {
  const mnav = document.getElementById('modnav');
  mnav.innerHTML = '';
  MODULES.forEach((m, i) => {
    const b = document.createElement('button');
    b.className = 'tab-btn px-3 py-2 rounded-lg border text-xs font-semibold transition cursor-pointer';
    b.dataset.active = String(i === activeModule);
    b.textContent = m.title;
    b.addEventListener('click', () => showPanel(m.panels[0][0]));
    mnav.appendChild(b);
  });
  const snav = document.getElementById('subnav');
  snav.innerHTML = '';
  const mod = MODULES[activeModule];
  if (mod.panels.length > 1) {
    mod.panels.forEach(([p, label]) => {
      const b = document.createElement('button');
      b.className = 'pill-btn px-3 py-1 rounded-full border text-xs font-semibold cursor-pointer';
      b.dataset.active = String(p === activeTab);
      b.textContent = label;
      b.addEventListener('click', () => showPanel(p));
      snav.appendChild(b);
    });
  }
  snav.classList.toggle('hidden', mod.panels.length <= 1);
}

function showPanel(p) {
  activeTab = p;
  activeModule = moduleOfPanel(p);
  ALL_PANELS.forEach(i => document.getElementById('panel-' + i).classList.toggle('hidden', i !== p));
  renderNav();
  try { history.replaceState(null, '', '#p' + p); } catch (e) { /* file:// in some browsers */ }
  onTabActivated(p);
}

// ---------- MATHS HELPERS ----------
const SQ2PI = Math.sqrt(2 * Math.PI), BSN = Math.sqrt(2 / Math.PI);
function erfc(x) {   // Numerical Recipes erfcc, |rel err| < 1.2e-7
  const z = Math.abs(x), t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? r : 2 - r;
}
const Phi = x => 0.5 * erfc(-x / Math.SQRT2);
function logPhi(x) {
  if (x > -5) return Math.log(Phi(x));
  // asymptotic expansion for the far left tail
  const x2 = x * x;
  return -0.5 * x2 - Math.log(-x) - 0.5 * Math.log(2 * Math.PI) + Math.log(1 - 1 / x2 + 3 / (x2 * x2));
}
const phi = x => Math.exp(-0.5 * x * x) / SQ2PI;
function mean(a) { let s = 0; for (const v of a) s += v; return s / a.length; }
function moments(a) {
  const n = a.length, m = mean(a); let m2 = 0, m3 = 0, m4 = 0;
  for (const v of a) { const d = v - m, d2 = d * d; m2 += d2; m3 += d2 * d; m4 += d2 * d2; }
  m2 /= n; m3 /= n; m4 /= n;
  return { n, mean: m, sd: Math.sqrt(m2), sdU: Math.sqrt(m2 * n / (n - 1)), skew: m3 / Math.pow(m2, 1.5), exkurt: m4 / (m2 * m2) - 3,
           min: Math.min(...a), max: Math.max(...a) };
}
function snSkewFromDelta(d) { const u = BSN * d; return 0.5 * (4 - Math.PI) * u * u * u / Math.pow(1 - u * u, 1.5); }
function snPdf1(x, xi, om, a) { const z = (x - xi) / om; return 2 / om * phi(z) * Phi(a * z); }
// dense linear algebra (small d)
function matInv(A) {
  const n = A.length, M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, k) => (k === i ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const v = M[c][c]; for (let k = 0; k < 2 * n; k++) M[c][k] /= v;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f) for (let k = 0; k < 2 * n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map(r => r.slice(n));
}
function logDet(A) {   // via LU (A symmetric positive definite here)
  const n = A.length, M = A.map(r => [...r]); let ld = 0;
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    ld += Math.log(Math.abs(M[c][c]));
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k < n; k++) M[r][k] -= f * M[c][k]; }
  }
  return ld;
}
const matVec = (A, v) => A.map(r => r.reduce((s, a, k) => s + a * v[k], 0));
const dot = (a, b) => a.reduce((s, v, k) => s + v * b[k], 0);
function meanCov(rows, ddof = 1) {
  const n = rows.length, d = rows[0].length, mu = new Array(d).fill(0);
  for (const r of rows) for (let k = 0; k < d; k++) mu[k] += r[k] / n;
  const C = Array.from({ length: d }, () => new Array(d).fill(0));
  for (const r of rows) for (let a = 0; a < d; a++) { const da = r[a] - mu[a]; for (let b = a; b < d; b++) C[a][b] += da * (r[b] - mu[b]); }
  for (let a = 0; a < d; a++) for (let b = a; b < d; b++) { C[a][b] /= (n - ddof); C[b][a] = C[a][b]; }
  return { mu, C };
}
// Skew-Normal in d dimensions: precompute what the log-density needs
function snPrep(xi, Om, al) {
  const d = xi.length, om = Om.map((r, i) => Math.sqrt(r[i]));
  const P = matInv(Om), ld = logDet(Om);
  const Obar = Om.map((r, i) => r.map((v, k) => v / (om[i] * om[k])));
  const Oa = matVec(Obar, al), as2 = dot(al, Oa);
  const delta = Oa.map(v => v / Math.sqrt(1 + as2));
  return { d, xi, Om, al, om, P, ld, delta, w: al.map((a, i) => a / om[i]), c0: Math.log(2) - 0.5 * d * Math.log(2 * Math.PI) - 0.5 * ld };
}
function snLogPdf(S, y) {
  const d = S.d; let q = 0, lin = 0;
  const z = new Array(d);
  for (let k = 0; k < d; k++) { z[k] = y[k] - S.xi[k]; lin += S.w[k] * z[k]; }
  for (let a = 0; a < d; a++) { let s = 0; for (let b = 0; b < d; b++) s += S.P[a][b] * z[b]; q += z[a] * s; }
  return S.c0 - 0.5 * q + logPhi(lin);
}
function gPrep(mu, C) { const P = matInv(C), ld = logDet(C), d = mu.length; return { mu, C, P, d, c0: -0.5 * d * Math.log(2 * Math.PI) - 0.5 * ld }; }
function gLogPdf(G, y) { let q = 0; for (let a = 0; a < G.d; a++) { let s = 0; for (let b = 0; b < G.d; b++) s += G.P[a][b] * (y[b] - G.mu[b]); q += (y[a] - G.mu[a]) * s; } return G.c0 - 0.5 * q; }
// seeded RNG
function rngMul(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function gaussFrom(u) { return () => { let s = 0, v = 0; while (s === 0) s = u(); v = u(); return Math.sqrt(-2 * Math.log(s)) * Math.cos(2 * Math.PI * v); }; }

// ---------- PLOTTING HELPERS ----------
function niceTicks(lo, hi, n = 5) {
  const span = hi - lo; if (!(span > 0)) return [lo];
  const raw = span / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9 * step; v += step) out.push(Math.abs(v) < 1e-12 * step ? 0 : v);
  return out;
}
function fmtTick(v) { const a = Math.abs(v); if (a === 0) return '0'; if (a >= 1e4 || a < 1e-3) return v.toExponential(0); return String(+v.toPrecision(4)); }
// frame(ctx, w, h, {x:[lo,hi], y:[lo,hi], logy, pad, xlabel, ylabel, xticks, yticks, xfmt, yfmt, grid})
function frame(ctx, w, h, o) {
  const T = getTheme(), p = Object.assign({ l: 46, r: 12, t: 12, b: 32 }, o.pad || {});
  const [x0, x1] = o.x, [y0, y1] = o.y;
  const ly = v => Math.log10(v);
  const X = x => p.l + (x - x0) / (x1 - x0) * (w - p.l - p.r);
  const Y = o.logy ? (y => h - p.b - (ly(y) - ly(y0)) / (ly(y1) - ly(y0)) * (h - p.t - p.b))
                   : (y => h - p.b - (y - y0) / (y1 - y0) * (h - p.t - p.b));
  ctx.save();
  ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.strokeStyle = T.border; ctx.fillStyle = T.muted; ctx.lineWidth = 1;
  const xt = o.xticks || niceTicks(x0, x1, o.nx || 6);
  const yt = o.yticks || (o.logy ? (() => { const a = []; for (let e = Math.ceil(ly(y0)); e <= Math.floor(ly(y1)); e++) a.push(Math.pow(10, e)); return a; })() : niceTicks(y0, y1, o.ny || 4));
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (const v of xt) { const xx = X(v); if (xx < p.l - 1 || xx > w - p.r + 1) continue; if (o.grid !== false) { ctx.globalAlpha = 0.45; ctx.beginPath(); ctx.moveTo(xx, p.t); ctx.lineTo(xx, h - p.b); ctx.stroke(); ctx.globalAlpha = 1; } ctx.fillText((o.xfmt || fmtTick)(v), xx, h - p.b + 4); }
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (const v of yt) { const yy = Y(v); if (yy < p.t - 1 || yy > h - p.b + 1) continue; if (o.grid !== false) { ctx.globalAlpha = 0.45; ctx.beginPath(); ctx.moveTo(p.l, yy); ctx.lineTo(w - p.r, yy); ctx.stroke(); ctx.globalAlpha = 1; } ctx.fillText((o.yfmt || fmtTick)(v), p.l - 4, yy); }
  ctx.strokeStyle = T.muted; ctx.beginPath(); ctx.moveTo(p.l, p.t); ctx.lineTo(p.l, h - p.b); ctx.lineTo(w - p.r, h - p.b); ctx.stroke();
  ctx.fillStyle = T.fg; ctx.font = '10.5px -apple-system, system-ui, sans-serif';
  if (o.xlabel) { ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(o.xlabel, (p.l + w - p.r) / 2, h - 1); }
  if (o.ylabel) { ctx.save(); ctx.translate(11, (p.t + h - p.b) / 2); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(o.ylabel, 0, 0); ctx.restore(); }
  ctx.restore();
  return { X, Y, p, L: p.l, R: w - p.r, T: p.t, B: h - p.b };
}
function line(ctx, F, xs, ys, color, width = 1.8, dash = []) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.beginPath();
  let started = false;
  for (let i = 0; i < xs.length; i++) { const y = ys[i]; if (!isFinite(y)) { started = false; continue; } const px = F.X(xs[i]), py = F.Y(y); if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py); }
  ctx.stroke(); ctx.restore();
}
function vline(ctx, F, x, color, dash = [4, 3], width = 1.2) { ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.beginPath(); ctx.moveTo(F.X(x), F.T); ctx.lineTo(F.X(x), F.B); ctx.stroke(); ctx.restore(); }
function hline(ctx, F, y, color, dash = [4, 3], width = 1.2) { ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.beginPath(); ctx.moveTo(F.L, F.Y(y)); ctx.lineTo(F.R, F.Y(y)); ctx.stroke(); ctx.restore(); }
function label(ctx, text, x, y, color, align = 'left', base = 'middle', font = '10.5px -apple-system, system-ui, sans-serif') { ctx.save(); ctx.fillStyle = color; ctx.font = font; ctx.textAlign = align; ctx.textBaseline = base; ctx.fillText(text, x, y); ctx.restore(); }
function marker(ctx, x, y, shape, color, size = 6) {
  ctx.save(); ctx.fillStyle = color; ctx.strokeStyle = getTheme().card; ctx.lineWidth = 1.2; ctx.beginPath();
  if (shape === 'star') { for (let k = 0; k < 10; k++) { const r = k % 2 ? size * 0.45 : size, a = -Math.PI / 2 + k * Math.PI / 5; ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); } ctx.closePath(); ctx.fill(); ctx.stroke(); }
  else if (shape === 'tri') { ctx.moveTo(x, y - size); ctx.lineTo(x + size * 0.9, y + size * 0.6); ctx.lineTo(x - size * 0.9, y + size * 0.6); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  else if (shape === 'x') { ctx.strokeStyle = color; ctx.lineWidth = 2.4; ctx.moveTo(x - size, y - size); ctx.lineTo(x + size, y + size); ctx.moveTo(x + size, y - size); ctx.lineTo(x - size, y + size); ctx.stroke(); }
  else if (shape === 'diamond') { ctx.moveTo(x, y - size); ctx.lineTo(x + size, y); ctx.lineTo(x, y + size); ctx.lineTo(x - size, y); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  else { ctx.arc(x, y, size * 0.6, 0, 2 * Math.PI); ctx.fill(); ctx.stroke(); }
  ctx.restore();
}
function bars(ctx, F, xs, ys, color, width, alpha = 0.85) { ctx.save(); ctx.fillStyle = color; ctx.globalAlpha = alpha; xs.forEach((x, i) => { const y0 = F.Y(Math.max(0, Math.min(ys[i], 0))), y1 = F.Y(Math.max(ys[i], 0)); const yb = F.Y(0); const top = Math.min(F.Y(ys[i]), yb), hh = Math.abs(F.Y(ys[i]) - yb); ctx.fillRect(F.X(x) - width / 2, top, width, hh); }); ctx.restore(); }
function histogram(arr, nb, lo, hi) {
  lo = lo ?? Math.min(...arr); hi = hi ?? Math.max(...arr);
  const h = new Array(nb).fill(0), bw = (hi - lo) / nb;
  for (const v of arr) { let k = Math.floor((v - lo) / bw); if (k === nb) k--; if (k >= 0 && k < nb) h[k]++; }
  return { lo, hi, bw, dens: h.map(c => c / (arr.length * bw)), counts: h };
}
function drawHist(ctx, F, edges, dens, color, alpha = 0.35) {
  ctx.save(); ctx.fillStyle = color; ctx.globalAlpha = alpha;
  for (let k = 0; k < dens.length; k++) { const x0 = F.X(edges[k]), x1 = F.X(edges[k + 1]); ctx.fillRect(x0, F.Y(dens[k]), Math.max(1, x1 - x0 - 0.6), F.B - F.Y(dens[k])); }
  ctx.restore();
}
// marching squares on a regular grid: returns line segments of the level set f = lev
function contourSegs(Z, nx, ny, x0, dx, y0, dy, lev) {
  const segs = [];
  const interp = (xa, ya, va, xb, yb, vb) => { const t = (lev - va) / (vb - va); return [xa + t * (xb - xa), ya + t * (yb - ya)]; };
  for (let iy = 0; iy < ny - 1; iy++) for (let ix = 0; ix < nx - 1; ix++) {
    const a = Z[iy * nx + ix], b = Z[iy * nx + ix + 1], c = Z[(iy + 1) * nx + ix + 1], d = Z[(iy + 1) * nx + ix];
    const xa = x0 + ix * dx, xb = xa + dx, ya = y0 + iy * dy, yb = ya + dy;
    const pts = [];
    if ((a > lev) !== (b > lev)) pts.push(interp(xa, ya, a, xb, ya, b));
    if ((b > lev) !== (c > lev)) pts.push(interp(xb, ya, b, xb, yb, c));
    if ((c > lev) !== (d > lev)) pts.push(interp(xb, yb, c, xa, yb, d));
    if ((d > lev) !== (a > lev)) pts.push(interp(xa, yb, d, xa, ya, a));
    if (pts.length === 2) segs.push(pts);
    else if (pts.length === 4) { segs.push([pts[0], pts[1]]); segs.push([pts[2], pts[3]]); }
  }
  return segs;
}
function hpdLevels(Z, cellArea, masses) {
  const v = Array.from(Z).sort((a, b) => b - a); const tot = v.reduce((s, x) => s + x, 0);
  return masses.map(m => { let acc = 0; for (const x of v) { acc += x; if (acc >= m * tot) return x; } return v[v.length - 1]; });
}
function drawSegs(ctx, F, segs, color, width = 1.6, dash = []) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.beginPath();
  for (const [[xa, ya], [xb, yb]] of segs) { ctx.moveTo(F.X(xa), F.Y(ya)); ctx.lineTo(F.X(xb), F.Y(yb)); }
  ctx.stroke(); ctx.restore();
}
function jButtons(containerId, onPick, current, labels) {
  const el = document.getElementById(containerId); el.innerHTML = '';
  for (let j = 0; j < 8; j++) {
    const b = document.createElement('button');
    b.className = 'pill-btn px-2.5 py-1 rounded border cursor-pointer font-mono';
    b.dataset.active = String(j === current);
    b.textContent = labels ? labels[j] : 'j=' + j;
    b.addEventListener('click', () => onPick(j));
    el.appendChild(b);
  }
}
function setPills(containerSel, attr, value) { document.querySelectorAll(containerSel).forEach(b => b.dataset.active = String(b.dataset[attr] === String(value))); }
const fx = (v, n = 3) => (v >= 0 ? '+' : '') + v.toFixed(n);

// ---------- SKEW-NORMAL EXPLORER ----------
function sn1Stats(a) { const d = a / Math.sqrt(1 + a * a), mu = BSN * d, v = 1 - BSN * BSN * d * d; return { d, mu, sd: Math.sqrt(v), g: snSkewFromDelta(d) }; }
function sn1Mode(a) { let best = 0, bv = -1; for (let x = -3; x <= 3; x += 0.0005) { const f = phi(x) * Phi(a * x); if (f > bv) { bv = f; best = x; } } return best; }
function drawSN1() {
  const T = getTheme(), a = Number(document.getElementById('sn1-alpha').value);
  document.getElementById('sn1-alpha-v').textContent = fx(a, 1);
  const S = sn1Stats(a), m0 = sn1Mode(a);
  { const c = document.getElementById('canvas-sn1'); const { ctx, w, h } = fitCanvas(c); ctx.clearRect(0, 0, w, h);
    const xs = Array.from({ length: 400 }, (_, k) => -3.5 + 7 * k / 399);
    const F = frame(ctx, w, h, { x: [-3.5, 3.5], y: [0, 0.9], xlabel: 'x', ylabel: 'density' });
    line(ctx, F, xs, xs.map(x => phi((x - S.mu) / S.sd) / S.sd), T.muted, 1.5, [6, 4]);
    line(ctx, F, xs, xs.map(x => 2 * phi(x) * Phi(a * x)), T.c2, 2.4);
    vline(ctx, F, 0, T.c3, [2, 3]); vline(ctx, F, m0, T.c5, [2, 3]); vline(ctx, F, S.mu, T.err, [2, 3]);
    marker(ctx, F.X(0), F.B - 8, 'star', T.c3, 7); marker(ctx, F.X(m0), F.B - 8, 'tri', T.c5, 7); marker(ctx, F.X(S.mu), F.B - 8, 'x', T.err, 5);
    label(ctx, '★ ξ = 0   ▲ mode M₀   ✕ mean μ   - - Gaussian with same mean & variance', F.L + 6, F.T + 6, T.muted);
  }
  document.getElementById('sn1-readout').innerHTML = `δ = α/√(1+α²) = ${S.d.toFixed(3)} · mode M₀ = ${m0.toFixed(3)} · mean μ = bδ = ${S.mu.toFixed(3)} · sd = ${S.sd.toFixed(3)} · γ₁ = ${fx(S.g)}`;
  { const c = document.getElementById('canvas-sn1-skew'); const { ctx, w, h } = fitCanvas(c); ctx.clearRect(0, 0, w, h);
    const as = Array.from({ length: 401 }, (_, k) => -10 + 20 * k / 400);
    const F = frame(ctx, w, h, { x: [-10, 10], y: [-1.1, 1.1], xlabel: 'slant α', ylabel: 'γ₁', yticks: [-1, -0.5, 0, 0.5, 1], pad: { b: 30 } });
    hline(ctx, F, 0.9953, T.err, [4, 3]); hline(ctx, F, -0.9953, T.err, [4, 3]);
    line(ctx, F, as, as.map(v => sn1Stats(v).g), T.c2, 2);
    marker(ctx, F.X(a), F.Y(S.g), 'dot', T.c2, 9);
    label(ctx, '±0.9953', F.R - 4, F.Y(0.9953) + 9, T.err, 'right');
  }
}
const sn2Def = { a1: 4, a2: 2, rho: 0.5 };
function drawSN2() {
  const T = getTheme();
  const a1 = Number(document.getElementById('sn2-a1').value), a2 = Number(document.getElementById('sn2-a2').value), rho = Number(document.getElementById('sn2-rho').value);
  const w1 = 1.4, w2 = 1.1;
  const Om = [[w1 * w1, rho * w1 * w2], [rho * w1 * w2, w2 * w2]];
  const S = snPrep([0, 0], Om, [a1, a2]);
  const om = S.om, dl = S.delta, mu = [BSN * om[0] * dl[0], BSN * om[1] * dl[1]];
  // mode: on the line xi + t * omega*delta
  let bt = 0, bv = -Infinity; for (let t = -1; t <= 2; t += 0.0005) { const v = snLogPdf(S, [t * om[0] * dl[0], t * om[1] * dl[1]]); if (v > bv) { bv = v; bt = t; } }
  const M0 = [bt * om[0] * dl[0], bt * om[1] * dl[1]];
  const c = document.getElementById('canvas-sn2'); const { ctx, w, h } = fitCanvas(c); ctx.clearRect(0, 0, w, h);
  const xr = [-4.5, 6], yr = [-4, 5];
  const F = frame(ctx, w, h, { x: xr, y: yr, xlabel: 'Y₁', ylabel: 'Y₂' });
  const nx = 140, ny = 140, dx = (xr[1] - xr[0]) / (nx - 1), dy = (yr[1] - yr[0]) / (ny - 1);
  const Z = new Float64Array(nx * ny);
  for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) Z[iy * nx + ix] = Math.exp(snLogPdf(S, [xr[0] + ix * dx, yr[0] + iy * dy]));
  const levs = hpdLevels(Z, dx * dy, [0.683, 0.954, 0.997]);
  const cols = [T.c2, T.c2, T.c2], widths = [2.2, 1.6, 1.1], dashes = [[], [6, 3], [2, 3]];
  levs.forEach((L, k) => drawSegs(ctx, F, contourSegs(Z, nx, ny, xr[0], dx, yr[0], dy, L), cols[k], widths[k], dashes[k]));
  // omega*delta axis
  ctx.save(); ctx.strokeStyle = T.muted; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(F.X(-2 * om[0] * dl[0]), F.Y(-2 * om[1] * dl[1])); ctx.lineTo(F.X(3 * om[0] * dl[0]), F.Y(3 * om[1] * dl[1])); ctx.stroke(); ctx.restore();
  marker(ctx, F.X(0), F.Y(0), 'star', T.c3, 8); marker(ctx, F.X(M0[0]), F.Y(M0[1]), 'tri', T.c5, 8); marker(ctx, F.X(mu[0]), F.Y(mu[1]), 'x', T.err, 6);
  label(ctx, 'HPD 68.3 / 95.4 / 99.7 %   ★ ξ   ▲ M₀   ✕ μ   ··· axis ωδ', F.L + 6, F.T + 6, T.muted);
  const am = dl.map(d => d / Math.sqrt(1 - d * d)), astar = Math.sqrt(dot([a1, a2], matVec(Om.map((r, i) => r.map((v, k) => v / (om[i] * om[k]))), [a1, a2])));
  document.getElementById('sn2-readout').innerHTML =
    `α* = ${astar.toFixed(2)} · δ = (${dl[0].toFixed(3)}, ${dl[1].toFixed(3)}) · marginal slants α₍₁₎ = ${am[0].toFixed(2)}, α₍₂₎ = ${am[1].toFixed(2)}<br>` +
    `M₀ = (${M0[0].toFixed(2)}, ${M0[1].toFixed(2)}) · μ = (${mu[0].toFixed(2)}, ${mu[1].toFixed(2)}) · marginal skewness γ₁ = (${snSkewFromDelta(dl[0]).toFixed(3)}, ${snSkewFromDelta(dl[1]).toFixed(3)})`;
}

// ---------- ESTIMATED COVARIANCE ----------
function summarisePost(grid, lp) {
  const mx = Math.max(...lp); const p = lp.map(v => Math.exp(v - mx)); const Z = p.reduce((s, v) => s + v, 0);
  let m = 0, m2 = 0; p.forEach((v, k) => { m += v * grid[k]; m2 += v * grid[k] ** 2; }); m /= Z; m2 /= Z;
  let cdf = 0, lo68, hi68, lo95, hi95;
  for (let k = 0; k < p.length; k++) { cdf += p[k] / Z; if (lo95 === undefined && cdf >= 0.02275) lo95 = grid[k]; if (lo68 === undefined && cdf >= 0.15865) lo68 = grid[k]; if (hi68 === undefined && cdf >= 0.84135) hi68 = grid[k]; if (hi95 === undefined && cdf >= 0.97725) hi95 = grid[k]; }
  return { mean: m, sd: Math.sqrt(Math.max(0, m2 - m * m)), lo68, hi68, lo95, hi95, dens: p.map(v => v / Z / (grid[1] - grid[0])) };
}

// Made-up Gaussian problem: y = theta * (1, ..., 1) + noise, d = 7, true theta = 0.
const COV_D = 7, COV_TRIALS = 300, COV_KINDS = ['plain', 'hartlap', 'SH_t'], COV_CURVE_NS = [12, 20, 50, 100, 200];
const covLive = { res: null, curve: [], started: false };
function hartlap(Ns) { return (Ns - COV_D - 2) / (Ns - 1); }
function simulateCoverage(Ns, onProgress, onDone) {
  const g = gaussFrom(rngMul(777 + Ns)), one = new Array(COV_D).fill(1), h = hartlap(Ns);
  const draw = () => Array.from({ length: COV_D }, g);
  const grid = Array.from({ length: 801 }, (_, k) => -6 + 12 * k / 800);
  const res = { Ns, n: 0 }; COV_KINDS.forEach(k => { res[k] = { c68: 0, sd: 0 }; });
  let rep = 0;
  const step = () => {
    const t0 = performance.now();
    while (rep < COV_TRIALS && performance.now() - t0 < 30) {
      const Pi = matInv(meanCov(Array.from({ length: Ns }, draw)).C), P1 = matVec(Pi, one), c11 = dot(one, P1);
      const sdP = 1 / Math.sqrt(c11), sdH = 1 / Math.sqrt(h * c11);
      for (let t = 0; t < 40; t++) {
        const U = draw(), a = dot(U, matVec(Pi, U)), b = dot(U, P1), th = b / c11;
        res.plain.c68 += Math.abs(th) <= sdP; res.plain.sd += sdP;
        res.hartlap.c68 += Math.abs(th) <= sdH; res.hartlap.sd += sdH;
        const st = summarisePost(grid, grid.map(q => -0.5 * Ns * Math.log1p((a - 2 * q * b + q * q * c11) / (Ns - 1))));
        res.SH_t.c68 += (st.lo68 <= 0 && st.hi68 >= 0); res.SH_t.sd += st.sd;
        res.n++;
      }
      rep++;
    }
    onProgress(rep);
    if (rep < COV_TRIALS) { setTimeout(step, 0); return; }
    COV_KINDS.forEach(k => { res[k].c68 /= res.n; res[k].sd /= res.n; });
    onDone(res);
  };
  step();
}
function startCovCurve() {   // panel A: one run per N_s, started the first time the page is opened
  if (covLive.started) return;
  covLive.started = true;
  const next = i => {
    if (i === COV_CURVE_NS.length) return;
    simulateCoverage(COV_CURVE_NS[i], () => {}, r => { covLive.curve.push(r); if (activeTab === 17) drawCovCurve(); next(i + 1); });
  };
  next(0);
}
function drawCovCurve() {
  const T = getTheme(), curve = covLive.curve, xs = curve.map(r => Math.log10(r.Ns));
  const c = document.getElementById('canvas-cov-curve'); const { ctx, w, h } = fitCanvas(c); ctx.clearRect(0, 0, w, h);
  const F = frame(ctx, w, h, { x: [Math.log10(10), Math.log10(300)], y: [0.2, 0.85], xticks: COV_CURVE_NS.map(Math.log10), xfmt: v => 'N_s=' + Math.round(10 ** v), ylabel: 'coverage' });
  hline(ctx, F, 0.6827, T.fg, [3, 3]); label(ctx, 'nominal 0.683', F.R - 4, F.Y(0.6827) - 8, T.fg, 'right');
  [['plain', 'plain Σ̂⁻¹', T.c1, [6, 3]], ['hartlap', 'Hartlap', T.c2, []], ['SH_t', 'Sellentin–Heavens t', T.c3, [2, 2]]].forEach(([k, n, col, ds], m) => {
    const ys = curve.map(r => r[k].c68); line(ctx, F, xs, ys, col, 2.2, ds); xs.forEach((x, q) => marker(ctx, F.X(x), F.Y(ys[q]), 'dot', col, 6)); label(ctx, n, F.L + 6, F.T + 8 + 13 * m, col);
  });
  if (curve.length < COV_CURVE_NS.length) label(ctx, 'simulating…', F.R - 4, F.B - 10, T.muted, 'right');
  if (covLive.res) { const r = covLive.res; [['plain', T.c1], ['hartlap', T.c2], ['SH_t', T.c3]].forEach(([k, col]) => marker(ctx, F.X(Math.log10(r.Ns)), F.Y(r[k].c68), 'diamond', col, 7)); }
}
function runCovLive() {
  const btn = document.getElementById('cov-run'), ns = document.getElementById('cov-ns');
  btn.disabled = ns.disabled = true;
  simulateCoverage(Number(ns.value), rep => { btn.textContent = `Running… ${rep}/${COV_TRIALS}`; }, r => {
    btn.textContent = `Run ${COV_TRIALS} trials`; btn.disabled = ns.disabled = false;
    covLive.res = r; drawCovLive(); drawCovCurve();
  });
}
function drawCovLive() {
  const T = getTheme(), Ns = Number(document.getElementById('cov-ns').value);
  document.getElementById('cov-ns-v').textContent = `${Ns} · h = ${hartlap(Ns).toFixed(3)}`;
  const c = document.getElementById('canvas-cov-live'); const { ctx, w, h } = fitCanvas(c); ctx.clearRect(0, 0, w, h);
  const r = covLive.res;
  const F = frame(ctx, w, h, { x: [-0.6, 2.6], y: [0, 0.85], xticks: [0, 1, 2], xfmt: i => ['plain Σ̂⁻¹', 'Hartlap', 'S–H t'][i], ylabel: 'coverage' });
  hline(ctx, F, 0.6827, T.fg, [3, 3]);
  if (r) [['plain', T.c1], ['hartlap', T.c2], ['SH_t', T.c3]].forEach(([k, col], i) => { ctx.fillStyle = col; ctx.fillRect(F.X(i) - 22, F.Y(r[k].c68), 44, F.B - F.Y(r[k].c68)); label(ctx, r[k].c68.toFixed(3), F.X(i), F.Y(r[k].c68) - 8, T.fg, 'center'); });
  else label(ctx, 'press “Run 300 trials”', (F.L + F.R) / 2, (F.T + F.B) / 2, T.muted, 'center');
  document.getElementById('cov-readout').textContent = r ? `mean width σ_θ: plain ${r.plain.sd.toFixed(3)}, Hartlap ${r.hartlap.sd.toFixed(3)}, t ${r.SH_t.sd.toFixed(3)} (known covariance: ${(1 / Math.sqrt(COV_D)).toFixed(3)})` : '';
}

// ---------- CONTROLS ----------
function initToolPanels() {
  document.getElementById('sn1-alpha').addEventListener('input', drawSN1);
  ['sn2-a1', 'sn2-a2', 'sn2-rho'].forEach(id => document.getElementById(id).addEventListener('input', drawSN2));
  document.getElementById('sn2-reset').addEventListener('click', () => { ['a1', 'a2', 'rho'].forEach(k => { document.getElementById('sn2-' + k).value = sn2Def[k]; }); drawSN2(); });
  document.getElementById('cov-ns').addEventListener('input', () => { covLive.res = null; drawCovLive(); drawCovCurve(); });
  document.getElementById('cov-run').addEventListener('click', runCovLive);
}

// ---------- ANIMATION LOOP ----------
let lastTs = performance.now();
function tick(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;

  if (activeTab === 4) {
    if (wlState.playing) {
      wlState.phase += dt;
      if (wlState.view === 'lightcone') {
        wlState.zShell = 1.5 * (1 - ((wlState.phase * 0.22) % 1));
        document.getElementById('lc-z-slider').value = wlState.zShell.toFixed(2);
        document.getElementById('lc-z-readout').textContent = `z = ${wlState.zShell.toFixed(2)}`;
      }
    }
    drawWLTopStage(getTheme());
  } else if (activeTab === 0) {
    if (sphereState.spinning && !sphereState.dragging) {
      sphereState.rotY += dt * 0.38;
    }
    drawSphere();
  } else if (activeTab === 1) {
    if (convState.playing) {
      convState.scanPhase += dt * 0.65;
      // Smooth Lissajous scan over the cosmic web
      convState.cx = GRID_N * (0.5 + 0.34 * Math.sin(convState.scanPhase));
      convState.cy = GRID_N * (0.5 + 0.32 * Math.sin(convState.scanPhase * 0.63 + 0.9));
      drawConvAll();
    }
  } else if (activeTab === 2) {
    pipeState.animT = Math.min(1, pipeState.animT + dt * 1.4);
    if (pipeState.autoPlay) {
      pipeState.timer += dt;
      if (pipeState.timer > 2.6) {
        pipeState.timer = 0;
        setPipeStage((pipeState.stage + 1) % 5);
      }
    }
    drawPipeline();
  } else if (activeTab === 3) {
    if (stepMC(14)) drawMCAll();
  } else if (activeTab === 7) {
    if (s2Demo.playing) {
      s2Demo.timer += dt;
      if (s2Demo.timer > 0.75) {
        s2Demo.timer = 0;
        s2Demo.dl = (s2Demo.dl + 1) % 8;
        document.getElementById('s2-dl').value = s2Demo.dl;
        recomputeS2Demo();
        drawS2DemoAll();
      }
    }
  }

  requestAnimationFrame(tick);
}

// Init everything
recomputeWLSignal();
drawWLAll();
buildSpherePatches();
drawPatchZoom();
initCosmicMap();
recomputeConv();
setPipeStage(0);
runMC();
initToolPanels();
{
  const h = parseInt((location.hash || '').replace('#p', ''), 10);
  showPanel(ALL_PANELS.includes(h) ? h : 4);
}

window.addEventListener('resize', () => onTabActivated(activeTab));
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => onTabActivated(activeTab));
requestAnimationFrame(tick);

