// Cluster number counts in flat ΛCDM: the physics behind the page, with no page code in it.
// Same ingredients as src/cluster_number_counts.py in Mockingjay911722/Cluster-Number-Counts, which
// uses colossus: Eisenstein & Hu (1998) transfer function, Watson et al. (2013) mass function for
// M500c, and a selection function that rises through one half at 10^14.8 Msun/h.
// scripts/check-cluster-counts.py compares this file with colossus.
(function (root) {
  'use strict';

  const C = 299792.458;               // km/s
  const RHO_CRIT = 2.77536627245708e11; // Msun h^2 / Mpc^3
  const FULL_SKY = 4 * Math.PI;
  const FIDUCIAL = { H0: 70, Om0: 0.3, sigma8: 0.8 };
  const OB0 = 0.05, NS = 0.96, TCMB = 2.7255, NEFF = 3.046;
  const LN_THRESHOLD = 14.8 * Math.LN10;
  const Z_MAX = 2;

  // 10-point Gauss-Legendre rule on [0, 1]
  const GX = [], GW = [];
  [[0.1488743389816312, 0.2955242247147529], [0.4333953941292472, 0.2692667193099963],
   [0.6794095682990244, 0.2190863625159820], [0.8650633666889845, 0.1494513491505806],
   [0.9739065285171717, 0.0666713443086881]].forEach(function (p) {
    GX.push(0.5 - 0.5 * p[0], 0.5 + 0.5 * p[0]);
    GW.push(0.5 * p[1], 0.5 * p[1]);
  });

  // Complementary error function, relative error below 1.2e-7 (Numerical Recipes, erfcc)
  function erfc(x) {
    const z = Math.abs(x), t = 1 / (1 + 0.5 * z);
    const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
      t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 +
      t * 0.17087277)))))))));
    return x >= 0 ? r : 2 - r;
  }

  // ---------- Background ----------
  function background(p) {
    const h = p.H0 / 100;
    const Og = 4.4814665013636476e-7 * Math.pow(TCMB, 4) / (h * h);
    const Or = Og * (1 + 0.22710731766 * NEFF);
    const Om = p.Om0, Ode = 1 - Om - Or;
    const E = z => { const a = 1 + z; return Math.sqrt(Om * a * a * a + Ode + Or * a * a * a * a); };
    // Comoving distance in Mpc/h
    const distance = z => {
      let s = 0;
      for (let i = 0; i < 10; i++) s += GW[i] / E(GX[i] * z);
      return C / 100 * s * z;
    };
    // Growth factor integral (Heath 1977), with radiation counted as a constant as colossus does
    const L = Ode + Or;
    const growthRaw = z => {
      const u1 = Math.sqrt(1 / (1 + z));
      let s = 0;
      for (let i = 0; i < 10; i++) {
        const u = GX[i] * u1, u2 = u * u;
        s += GW[i] * 2 * u2 * u2 / Math.pow(Om + L * u2 * u2 * u2, 1.5);
      }
      return Math.sqrt(Om * Math.pow(1 + z, 3) + L) * s * u1;
    };
    const g0 = growthRaw(0);
    return {
      h: h, E: E, distance: distance,
      growth: z => growthRaw(z) / g0,
      omegaM: z => { const e = E(z); return Om * Math.pow(1 + z, 3) / (e * e); }
    };
  }

  // ---------- Transfer function: Eisenstein & Hu (1998), with baryons ----------
  function transfer(k, h, Om0, out) {
    const fb = OB0 / Om0, fc = 1 - fb, h2 = h * h, om = Om0 * h2, ob = OB0 * h2;
    const t2 = Math.pow(TCMB / 2.7, 2), t4 = t2 * t2;
    const zeq = 2.5e4 * om / t4, keq = 7.46e-2 * om / t2;
    const b1d = 0.313 * Math.pow(om, -0.419) * (1 + 0.607 * Math.pow(om, 0.674));
    const b2d = 0.238 * Math.pow(om, 0.223);
    const zd = 1291 * Math.pow(om, 0.251) / (1 + 0.659 * Math.pow(om, 0.828)) * (1 + b1d * Math.pow(ob, b2d));
    const Rd = 31.5 * ob / t4 / (zd / 1e3), Req = 31.5 * ob / t4 / (zeq / 1e3);
    const s = 2 / 3 / keq * Math.sqrt(6 / Req) * Math.log((Math.sqrt(1 + Rd) + Math.sqrt(Rd + Req)) / (1 + Math.sqrt(Req)));
    const ksilk = 1.6 * Math.pow(ob, 0.52) * Math.pow(om, 0.73) * (1 + Math.pow(10.4 * om, -0.95));
    const a1 = Math.pow(46.9 * om, 0.67) * (1 + Math.pow(32.1 * om, -0.532));
    const a2 = Math.pow(12 * om, 0.424) * (1 + Math.pow(45 * om, -0.582));
    const ac = Math.pow(a1, -fb) * Math.pow(a2, -fb * fb * fb);
    const b1 = 0.944 / (1 + Math.pow(458 * om, -0.708)), b2 = Math.pow(0.395 * om, -0.0266);
    const bc = 1 / (1 + b1 * (Math.pow(fc, b2) - 1));
    const y = (1 + zeq) / (1 + zd), sy = Math.sqrt(1 + y);
    const Gy = y * (-6 * sy + (2 + 3 * y) * Math.log((sy + 1) / (sy - 1)));
    const ab = 2.07 * keq * s * Math.pow(1 + Rd, -0.75) * Gy;
    const bb = 0.5 + fb + (3 - 2 * fb) * Math.sqrt(Math.pow(17.2 * om, 2) + 1);
    const bnode = 8.41 * Math.pow(om, 0.435);
    for (let i = 0; i < k.length; i++) {
      const kh = k[i] * h, q = kh / 13.41 / keq, ks = kh * s;
      const c0 = 386 / (1 + 69.9 * Math.pow(q, 1.08));
      const lc = Math.log(Math.E + 1.8 * bc * q), l1 = Math.log(Math.E + 1.8 * q);
      const f = 1 / (1 + Math.pow(ks / 5.4, 4));
      const Tc = f * lc / (lc + (14.2 + c0) * q * q) + (1 - f) * lc / (lc + (14.2 / ac + c0) * q * q);
      const st = ks / Math.cbrt(1 + Math.pow(bnode / ks, 3));
      const Tb = (l1 / (l1 + (14.2 + c0) * q * q) / (1 + Math.pow(ks / 5.2, 2)) +
        ab / (1 + Math.pow(bb / ks, 3)) * Math.exp(-Math.pow(kh / ksilk, 1.4))) * Math.sin(st) / st;
      out[i] = fb * Tb + fc * Tc;
    }
    return out;
  }

  // ---------- Fixed grids ----------
  // The smoothing radius R is on a fixed grid, so the window functions are computed only once.
  const NK = 300, NR = 48;
  const K = new Float64Array(NK), KN = new Float64Array(NK), R = new Float64Array(NR);
  const LK0 = Math.log(1e-4), DLK = (Math.log(20) - LK0) / (NK - 1);
  const LR0 = Math.log(3.2), DLR = (Math.log(39) - LR0) / (NR - 1);
  for (let i = 0; i < NK; i++) { K[i] = Math.exp(LK0 + i * DLK); KN[i] = Math.pow(K[i], NS + 3); }
  for (let j = 0; j < NR; j++) R[j] = Math.exp(LR0 + j * DLR);
  function windowPair(x) { // top-hat window W and dW/dlnx
    const w = x < 1e-2 ? 1 - x * x / 10 : 3 * (Math.sin(x) - x * Math.cos(x)) / (x * x * x);
    const d = x < 1e-2 ? -x * x / 5 : 3 * Math.sin(x) / x - 3 * w;
    return [w, d];
  }
  const W2 = new Float64Array(NR * NK), WD = new Float64Array(NR * NK), W8 = new Float64Array(NK);
  for (let i = 0; i < NK; i++) {
    W8[i] = Math.pow(windowPair(K[i] * 8)[0], 2);
    for (let j = 0; j < NR; j++) {
      const w = windowPair(K[i] * R[j]);
      W2[j * NK + i] = w[0] * w[0];
      WD[j * NK + i] = 2 * w[0] * w[1];
    }
  }
  const Tk = new Float64Array(NK), D2 = new Float64Array(NK);

  // ln(sigma(R)) today and dln(sigma)/dlnR on the R grid
  function variance(p, h) {
    transfer(K, h, p.Om0, Tk);
    let n8 = 0;
    for (let i = 0; i < NK; i++) {
      D2[i] = KN[i] * Tk[i] * Tk[i];
      n8 += D2[i] * W8[i];
    }
    const norm = p.sigma8 * p.sigma8 / n8;
    const lnSigma = new Float64Array(NR), slope = new Float64Array(NR);
    for (let j = 0; j < NR; j++) {
      let s = 0, d = 0;
      for (let i = 0, o = j * NK; i < NK; i++) { s += D2[i] * W2[o + i]; d += D2[i] * WD[o + i]; }
      lnSigma[j] = 0.5 * Math.log(s * norm);
      slope[j] = 0.5 * d / s;
    }
    return { lnSigma: lnSigma, slope: slope };
  }

  // Watson et al. (2013), spherical overdensity, redshift-dependent fit (0 < z < 6).
  // Returns f as a function of ln(sigma).
  function watson(z, OmZ) {
    const D178 = 500 / OmZ / 178, a = 1 + z;
    const A = OmZ * (1.097 * Math.pow(a, -3.216) + 0.074);
    const alpha = OmZ * (5.907 * Math.pow(a, -3.058) + 2.349);
    const lnBeta = Math.log(OmZ * (3.136 * Math.pow(a, -3.599) + 2.344));
    const G0 = A * Math.exp(0.023 * (D178 - 1)) * Math.pow(D178, -0.456 * OmZ - 0.139);
    const G1 = 0.072 * (1 - D178);
    return ls => G0 * (Math.exp(alpha * (lnBeta - ls)) + 1) *
      Math.exp(-1.318 * Math.exp(-2 * ls) + G1 * Math.exp(-2.13 * ls));
  }

  const scatter = z => 0.25 + 0.075 * z;
  const selection = (lnM, z) => 0.5 * erfc((LN_THRESHOLD - lnM) / (scatter(z) * Math.SQRT2));

  /* Everything for one cosmology p = {H0, Om0, sigma8}.
     opts.intervals  redshift intervals between 0 and 2
     opts.scriptUnits  true repeats the unit mix-up of the original script (H0 instead of 100 h)
     opts.table  also return the detected and missed clusters per redshift and ln M */
  function compute(p, opts) {
    opts = opts || {};
    const n = opts.intervals || 120, dz = Z_MAX / n;
    const bg = background(p), v = variance(p, bg.h);
    const rho = RHO_CRIT * p.Om0;
    const lnM = new Float64Array(NR), pre = new Float64Array(NR);
    for (let j = 0; j < NR; j++) {
      const M = 4 / 3 * Math.PI * rho * R[j] * R[j] * R[j];
      lnM[j] = Math.log(M);
      pre[j] = -v.slope[j] / 3 * rho / M;
    }
    const dlnM = 3 * DLR;
    const z = new Float64Array(n + 1), dNdz = new Float64Array(n + 1), dVdz = new Float64Array(n + 1);
    const detected = opts.table ? [] : null, all = opts.table ? [] : null;
    for (let i = 0; i <= n; i++) {
      const zi = i * dz;
      z[i] = zi;
      const D = bg.distance(zi);
      dVdz[i] = FULL_SKY * C / (opts.scriptUnits ? p.H0 : 100) * D * D / bg.E(zi); // (Mpc/h)^3
      const lnG = Math.log(bg.growth(zi)), f = watson(zi, bg.omegaM(zi));
      const width = scatter(zi) * Math.SQRT2;
      const rowD = opts.table && new Float64Array(NR), rowA = opts.table && new Float64Array(NR);
      let sum = 0;
      for (let j = 0; j < NR; j++) {
        const x = (LN_THRESHOLD - lnM[j]) / width;
        if (x > 6 && !rowA) continue; // detection probability below 1e-16
        const nM = pre[j] * f(v.lnSigma[j] + lnG), s = nM * 0.5 * erfc(x);
        sum += (j === 0 || j === NR - 1) ? 0.5 * s : s;
        if (rowA) { rowA[j] = nM; rowD[j] = s; }
      }
      dNdz[i] = dVdz[i] * sum * dlnM;
      if (detected) { detected.push(rowD); all.push(rowA); }
    }
    return { z: z, dNdz: dNdz, dVdz: dVdz, lnM: lnM, dlnM: dlnM, detected: detected, all: all, background: bg };
  }

  // Clusters per redshift bin: Simpson's rule inside each bin (an even number of intervals per bin)
  function binCounts(r, bins) {
    const m = (r.z.length - 1) / bins, dz = r.z[1] - r.z[0], out = new Float64Array(bins);
    for (let b = 0; b < bins; b++) {
      let s = 0;
      for (let i = 0; i <= m; i++) s += (i === 0 || i === m ? 1 : i % 2 ? 4 : 2) * r.dNdz[b * m + i];
      out[b] = s * dz / 3;
    }
    return out;
  }
  const sum = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };
  const total = (p, opts) => sum(binCounts(compute(p, opts), 20));

  // ---------- Random numbers ----------
  function rng(seed) { // mulberry32
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Poisson number by inversion. For a fixed u it only grows when the mean grows.
  function poissonInverse(mean, u) {
    if (!(mean > 0)) return 0;
    if (mean > 500) { // split so that exp(-mean) cannot underflow; still monotonic enough for large means
      return Math.max(0, Math.round(mean + Math.sqrt(mean) * normalInverse(u)));
    }
    let k = 0, p = Math.exp(-mean), c = p;
    while (u > c && k < 5000) { k++; p *= mean / k; c += p; if (p < 1e-300) break; }
    return k;
  }
  function normalInverse(u) { // Acklam's approximation, central part and tails
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
    const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
    const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    u = Math.min(1 - 1e-12, Math.max(1e-12, u));
    if (u < 0.02425 || u > 0.97575) {
      const q = Math.sqrt(-2 * Math.log(u < 0.5 ? u : 1 - u));
      const x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
      return u < 0.5 ? x : -x;
    }
    const q = u - 0.5, r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }

  // ---------- Bayesian fit ----------
  const NAMES = ['H0', 'Om0', 'sigma8'];
  const LOWER = [60, 0.2, 0.6], UPPER = [80, 0.4, 1.0];
  const FIT_BINS = 20, FIT_OPTS = { intervals: 80 };
  const toParams = t => ({ H0: t[0], Om0: t[1], sigma8: t[2] });

  // cfg: {data, sky (fraction), h0Prior: [mean, width] or null}
  function logPosterior(t, cfg) {
    for (let i = 0; i < 3; i++) if (!(t[i] >= LOWER[i] && t[i] <= UPPER[i])) return -Infinity;
    let lp = 0;
    if (cfg.h0Prior) lp -= 0.5 * Math.pow((t[0] - cfg.h0Prior[0]) / cfg.h0Prior[1], 2);
    const mu = binCounts(compute(toParams(t), FIT_OPTS), FIT_BINS);
    for (let b = 0; b < FIT_BINS; b++) { // Poisson ln L without the constant ln(n!)
      const m = Math.max(mu[b] * cfg.sky, 1e-300);
      lp += (cfg.data[b] ? cfg.data[b] * Math.log(m) : 0) - m;
    }
    return lp;
  }

  // Affine-invariant stretch move of Goodman & Weare (2010), the default move of emcee
  function Sampler(cfg, walkers, seed) {
    const rand = rng(seed), nd = 3, A = 2;
    const pos = [], lp = [];
    for (let w = 0; w < walkers; w++) {
      pos.push(LOWER.map((lo, i) => lo + (UPPER[i] - lo) * rand()));
      lp.push(logPosterior(pos[w], cfg));
    }
    this.pos = pos; this.lp = lp; this.steps = 0; this.tried = 0; this.accepted = 0;
    const half = walkers / 2;
    this.moveHalf = function (h) { // the two halves take turns, each uses the other as reference
      for (let w = h * half; w < (h + 1) * half; w++) {
        const other = pos[(1 - h) * half + Math.floor(rand() * half)];
        const s = Math.pow((A - 1) * rand() + 1, 2) / A;
        const q = pos[w].map((x, i) => other[i] + s * (x - other[i]));
        const l = logPosterior(q, cfg);
        this.tried++;
        if (Math.log(rand()) < (nd - 1) * Math.log(s) + l - lp[w]) { pos[w] = q; lp[w] = l; this.accepted++; }
      }
    };
    this.step = function () { this.moveHalf(0); this.moveHalf(1); this.steps++; };
  }

  root.ClusterModel = {
    FIDUCIAL: FIDUCIAL, NAMES: NAMES, LOWER: LOWER, UPPER: UPPER, FIT_BINS: FIT_BINS, Z_MAX: Z_MAX,
    compute: compute, binCounts: binCounts, total: total, sum: sum, selection: selection, scatter: scatter,
    rng: rng, poissonInverse: poissonInverse, logPosterior: logPosterior, Sampler: Sampler, toParams: toParams
  };
})(typeof window !== 'undefined' ? window : globalThis);
