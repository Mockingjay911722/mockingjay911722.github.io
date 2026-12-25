// Calculations for the solar eruptions guide: which temperatures each telescope channel sees,
// the magnetic field above a map of sunspots, and magnetic reconnection in two dimensions.
// There is no drawing code here, so the file also runs in Node.
(function (root) {
  'use strict';

  // ───────── Fast Fourier transform (length must be a power of two) ─────────
  function fourier(n) {
    var cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), swap = new Uint32Array(n);
    for (var i = 0; i < n / 2; i++) {
      cos[i] = Math.cos(2 * Math.PI * i / n);
      sin[i] = Math.sin(2 * Math.PI * i / n);
    }
    for (i = 1; i < n; i++) swap[i] = (swap[i >> 1] >> 1) | (i & 1 ? n >> 1 : 0);

    // In place, without a scale factor. sign = −1 goes to wave numbers, +1 comes back.
    // The values start at offset and are stride apart.
    return function transform(re, im, sign, offset, stride) {
      var o = offset || 0, d = stride || 1, i, j, x;
      for (i = 0; i < n; i++) {
        j = swap[i];
        if (j > i) {
          x = re[o + i * d]; re[o + i * d] = re[o + j * d]; re[o + j * d] = x;
          x = im[o + i * d]; im[o + i * d] = im[o + j * d]; im[o + j * d] = x;
        }
      }
      for (var half = 1; half < n; half *= 2) {
        var step = n / (2 * half);
        for (var k = 0; k < half; k++) {
          var c = cos[k * step], s = sign * sin[k * step];
          for (i = k; i < n; i += 2 * half) {
            var a = o + i * d, b = a + half * d;
            var xr = re[b] * c - im[b] * s, xi = re[b] * s + im[b] * c;
            re[b] = re[a] - xr; im[b] = im[a] - xi;
            re[a] += xr; im[a] += xi;
          }
        }
      }
    };
  }

  // ───────── 1. Telescope channels ─────────
  // Main emitters and characteristic temperatures (log10 of kelvin) of the channels of AIA,
  // the telescope on the Solar Dynamics Observatory: Lemen et al. (2012), table 1.
  var CHANNELS = [
    { id: '4500', ion: 'continuum', logT: [3.7] },
    { id: '1600', ion: 'C IV + continuum', logT: [3.7, 5.0] },
    { id: '304', ion: 'He II', logT: [4.7] },
    { id: '171', ion: 'Fe IX', logT: [5.8] },
    { id: '193', ion: 'Fe XII, XXIV', logT: [6.2, 7.3] },
    { id: '211', ion: 'Fe XIV', logT: [6.3] },
    { id: '335', ion: 'Fe XVI', logT: [6.4] },
    { id: '94', ion: 'Fe XVIII', logT: [6.8] },
    { id: '131', ion: 'Fe VIII, XXI', logT: [5.6, 7.0] }
  ];
  var CHANNEL_WIDTH = 0.16;   // illustrative width in log10 T; the real responses are more complicated

  // How brightly plasma of temperature 10^logT shows in a channel, from 0 to 1.
  function brightness(channel, logT) {
    return channel.logT.reduce(function (best, peak) {
      return Math.max(best, Math.exp(-0.5 * Math.pow((logT - peak) / CHANNEL_WIDTH, 2)));
    }, 0);
  }

  // ───────── 2. Magnetic field above sunspots ─────────
  // Linear force-free field, curl B = alpha B, from the vertical field at the surface
  // (Alissandrakis 1981). Lengths are in units of the side of the square map, which repeats
  // in x and y. alpha = 0 is the potential field, the state of lowest energy.
  var MAP = 64, LEVELS = 40, TOP = 1;
  var ALPHA_LIMIT = 2 * Math.PI;                    // |alpha| must stay below this value
  var mapFourier = fourier(MAP);

  function waveNumber(i) { return 2 * Math.PI * (i <= MAP / 2 ? i : i - MAP); }
  function plane(re, im, sign) {
    for (var j = 0; j < MAP; j++) mapFourier(re, im, sign, j * MAP, 1);
    for (var i = 0; i < MAP; i++) mapFourier(re, im, sign, i, MAP);
  }

  // spots: [{ x, y, flux, size }]. Positions run from 0 to 1.
  function surfaceField(spots) {
    var map = new Float64Array(MAP * MAP), mean = 0;
    for (var j = 0; j < MAP; j++) for (var i = 0; i < MAP; i++) {
      var sum = 0;
      spots.forEach(function (s) {
        var dx = i / MAP - s.x, dy = j / MAP - s.y;
        dx -= Math.round(dx); dy -= Math.round(dy);
        sum += s.flux * Math.exp(-(dx * dx + dy * dy) / (2 * s.size * s.size));
      });
      map[j * MAP + i] = sum;
      mean += sum / (MAP * MAP);
    }
    // As much field must enter the surface as leaves it.
    return map.map(function (b) { return b - mean; });
  }

  function forceFree(map, alpha) {
    var N = MAP * MAP, re = Float64Array.from(map, function (b) { return b / N; }), im = new Float64Array(N);
    plane(re, im, -1);
    var energy = 0, lowest = 0, i, j, at;
    var decay = new Float64Array(N), square = new Float64Array(N);
    for (j = 0; j < MAP; j++) for (i = 0; i < MAP; i++) {
      at = j * MAP + i;
      // The highest wave number has no partner of opposite sign, so it is left out.
      if (!at || i === MAP / 2 || j === MAP / 2) { re[at] = im[at] = 0; continue; }
      square[at] = Math.pow(waveNumber(i), 2) + Math.pow(waveNumber(j), 2);
      decay[at] = Math.sqrt(square[at] - alpha * alpha);
      var power = re[at] * re[at] + im[at] * im[at];
      energy += power / (2 * decay[at]);             // B²/2, added up over all heights
      lowest += power / (2 * Math.sqrt(square[at]));
    }

    var bx = new Float32Array(N * LEVELS), by = new Float32Array(N * LEVELS), bz = new Float32Array(N * LEVELS);
    var pr = new Float64Array(N), pi = new Float64Array(N), qr = new Float64Array(N), qi = new Float64Array(N);
    for (var level = 0; level < LEVELS; level++) {
      var z = height(level);
      qr.fill(0); qi.fill(0); pr.fill(0); pi.fill(0);
      for (j = 0; j < MAP; j++) for (i = 0; i < MAP; i++) {
        at = j * MAP + i;
        if (!square[at]) continue;
        var kx = waveNumber(i), ky = waveNumber(j), l = decay[at], damp = Math.exp(-l * z);
        var br = re[at] * damp, bi = im[at] * damp;
        var u = (kx * l - ky * alpha) / square[at], v = (ky * l + kx * alpha) / square[at];
        // bx = −i u b and by = −i v b. Two real fields share one transform: bx + i by.
        pr[at] = u * bi + v * br;
        pi[at] = -u * br + v * bi;
        qr[at] = br; qi[at] = bi;
      }
      plane(pr, pi, 1);
      plane(qr, qi, 1);
      for (at = 0; at < N; at++) {
        bx[level * N + at] = pr[at];
        by[level * N + at] = pi[at];
        bz[level * N + at] = qr[at];
      }
    }
    return { bx: bx, by: by, bz: bz, energy: energy, lowest: lowest };
  }
  // Heights are packed more closely near the surface, where the field changes fastest.
  function height(level) { return TOP * Math.pow(level / (LEVELS - 1), 2); }

  function fieldAt(field, x, y, z, out) {
    var N = MAP * MAP, u = (x - Math.floor(x)) * MAP, v = (y - Math.floor(y)) * MAP;
    var w = Math.sqrt(Math.max(z, 0) / TOP) * (LEVELS - 1);
    var i = Math.floor(u), j = Math.floor(v), k = Math.min(Math.floor(w), LEVELS - 2);
    var low = height(k), c = (z - low) / (height(k + 1) - low), a = u - i, b = v - j;
    i %= MAP; j %= MAP;
    var i1 = (i + 1) % MAP, j1 = (j + 1) % MAP;
    var p = [j * MAP + i, j * MAP + i1, j1 * MAP + i, j1 * MAP + i1];
    var f = [(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b];
    out[0] = out[1] = out[2] = 0;
    for (var q = 0; q < 4; q++) {
      var s = k * N + p[q], t = s + N, down = f[q] * (1 - c), up = f[q] * c;
      out[0] += field.bx[s] * down + field.bx[t] * up;
      out[1] += field.by[s] * down + field.by[t] * up;
      out[2] += field.bz[s] * down + field.bz[t] * up;
    }
    return out;
  }

  // Follow the field from a point on the surface until it comes back down or leaves the box.
  function fieldLine(field, x, y) {
    var points = [[x, y, 0]], step = 0.008, b = [0, 0, 0];
    var direction = fieldAt(field, x, y, 0, b)[2] >= 0 ? 1 : -1;
    var p = [x, y, 0], k1 = [0, 0, 0], k2 = [0, 0, 0];
    function slope(at, out) {
      fieldAt(field, at[0], at[1], at[2], b);
      var size = Math.hypot(b[0], b[1], b[2]) || 1;
      for (var i = 0; i < 3; i++) out[i] = direction * b[i] / size;
      return out;
    }
    for (var n = 0; n < 700; n++) {
      slope(p, k1);
      slope([p[0] + k1[0] * step / 2, p[1] + k1[1] * step / 2, p[2] + k1[2] * step / 2], k2);
      var next = [p[0] + k2[0] * step, p[1] + k2[1] * step, p[2] + k2[2] * step];
      if (next[2] <= 0) {
        var part = p[2] / (p[2] - next[2]);
        points.push([p[0] + (next[0] - p[0]) * part, p[1] + (next[1] - p[1]) * part, 0]);
        return { points: points, closed: n > 0 };
      }
      points.push(next);
      p = next;
      if (p[2] >= TOP || p[0] < 0 || p[0] > 1 || p[1] < 0 || p[1] > 1) break;
    }
    return { points: points, closed: false };
  }

  // ───────── 3. Magnetic reconnection ─────────
  // Resistive MHD in two dimensions for a plasma of constant density. psi is the flux function of
  // the magnetic field, B = (d psi/dy, −d psi/dx), and phi the stream function of the flow,
  // v = (d phi/dy, −d phi/dx). With J = −∇²psi and w = −∇²phi:
  //   d psi/dt = {phi, psi} + eta ∇²psi
  //   d w/dt   = {phi, w} + {J, psi} + nu ∇²w
  // Lengths are in units of the distance L from the sheet to the wall, speeds in units of the Alfvén
  // speed v_A far from the sheet and times in units of L / v_A. The box repeats in x and has walls at y = ±1.
  function reconnection(settings) {
    var nx = settings.nx || 128, ny = settings.ny || 128;     // ny intervals, ny + 1 rows
    var LX = 4, LY = 2, SHEET = 0.1, PUSH = 0.02;
    var dx = LX / nx, dy = LY / ny, N = nx * (ny + 1), cell = dx * dy;
    var eta = settings.eta, nu = settings.eta;
    var patch = settings.patch ? 0.01 : 0, PATCH_SIZE = 0.12;
    // Short enough for the Alfvén speed and for diffusion across one cell
    var dt = Math.min(0.32 * dx, 0.4 * dy * dy / (eta + patch));
    var fft = fourier(nx);

    var psi = new Float64Array(N), w = new Float64Array(N), phi = new Float64Array(N), J = new Float64Array(N);
    var resist = new Float64Array(N);
    var psi0 = new Float64Array(N), w0 = new Float64Array(N), dpsi = new Float64Array(N), dw = new Float64Array(N);
    var i, j, x, y;
    for (j = 0; j <= ny; j++) for (i = 0; i < nx; i++) {
      x = (i - nx / 2) * dx; y = j * dy - 1;
      psi[j * nx + i] = SHEET * Math.log(Math.cosh(y / SHEET)) +
        PUSH * Math.cos(2 * Math.PI * x / LX) * Math.cos(Math.PI * y / LY);
      resist[j * nx + i] = eta + patch * Math.exp(-(x * x + y * y) / (PATCH_SIZE * PATCH_SIZE));
    }

    // ∇²phi = −w with phi = 0 on both walls: Fourier modes in x, one tridiagonal system in y for each.
    var pivot = new Float64Array(nx * ny), re = new Float64Array(N), im = new Float64Array(N);
    var off = 1 / (dy * dy), eigen = new Float64Array(nx);
    for (i = 0; i < nx; i++) {
      eigen[i] = -2 * off - Math.pow(2 * Math.sin(Math.PI * i / nx) / dx, 2);
      pivot[nx + i] = 1 / eigen[i];
      for (j = 2; j < ny; j++) pivot[j * nx + i] = 1 / (eigen[i] - off * off * pivot[(j - 1) * nx + i]);
    }
    function solveFlow() {
      var i, j, at;
      for (at = 0; at < N; at++) { re[at] = -w[at] / nx; im[at] = 0; }
      // The rows are real, so two of them go through each transform.
      for (j = 1; j + 1 < ny; j += 2) {
        for (i = 0; i < nx; i++) im[j * nx + i] = re[(j + 1) * nx + i];
        pair(j, -1);
      }
      if (j < ny) fft(re, im, -1, j * nx, 1);
      for (j = 2; j < ny; j++) for (i = 0; i < nx; i++) {
        at = j * nx + i;
        var m = off * pivot[at - nx];
        re[at] -= m * re[at - nx]; im[at] -= m * im[at - nx];
      }
      for (i = 0; i < nx; i++) { at = (ny - 1) * nx + i; re[at] *= pivot[at]; im[at] *= pivot[at]; }
      for (j = ny - 2; j > 0; j--) for (i = 0; i < nx; i++) {
        at = j * nx + i;
        re[at] = (re[at] - off * re[at + nx]) * pivot[at];
        im[at] = (im[at] - off * im[at + nx]) * pivot[at];
      }
      for (j = 1; j + 1 < ny; j += 2) pair(j, 1);
      if (j < ny) fft(re, im, 1, j * nx, 1);
      for (at = nx; at < N - nx; at++) phi[at] = re[at];
    }
    // sign −1: row j holds a + i b; split its transform into the transforms of a and b (rows j, j + 1).
    // sign +1: put the two together again and transform back.
    var ta = new Float64Array(nx), tb = new Float64Array(nx);
    function pair(j, sign) {
      var a = j * nx, b = a + nx, i, m;
      if (sign < 0) {
        fft(re, im, -1, a, 1);
        for (i = 0; i < nx; i++) { ta[i] = re[a + i]; tb[i] = im[a + i]; }
        for (i = 0; i < nx; i++) {
          m = (nx - i) % nx;
          re[a + i] = (ta[i] + ta[m]) / 2; im[a + i] = (tb[i] - tb[m]) / 2;
          re[b + i] = (tb[i] + tb[m]) / 2; im[b + i] = (ta[m] - ta[i]) / 2;
        }
      } else {
        for (i = 0; i < nx; i++) {
          ta[i] = re[a + i] - im[b + i]; tb[i] = im[a + i] + re[b + i];
        }
        for (i = 0; i < nx; i++) { re[a + i] = ta[i]; im[a + i] = tb[i]; }
        fft(re, im, 1, a, 1);
        for (i = 0; i < nx; i++) re[b + i] = im[a + i];
      }
    }

    function current() {
      var ax = 1 / (dx * dx), ay = 1 / (dy * dy);
      for (var j = 1; j < ny; j++) for (var i = 0, r = j * nx; i < nx; i++) {
        var at = r + i, east = i + 1 < nx ? at + 1 : r, west = i ? at - 1 : r + nx - 1;
        J[at] = -(ax * (psi[east] - 2 * psi[at] + psi[west]) + ay * (psi[at + nx] - 2 * psi[at] + psi[at - nx]));
      }
    }

    // Arakawa's form of the brackets, which on its own neither makes nor loses energy.
    function rates() {
      solveFlow();
      current();
      var c = 1 / (12 * dx * dy), ax = 1 / (dx * dx), ay = 1 / (dy * dy);
      for (var j = 1; j < ny; j++) for (var i = 0, r = j * nx; i < nx; i++) {
        var o = r + i, e = i + 1 < nx ? o + 1 : r, l = i ? o - 1 : r + nx - 1;
        var n = o + nx, s = o - nx, ne = e + nx, se = e - nx, nw = l + nx, sw = l - nx;
        var pe = phi[e], pw = phi[l], pn = phi[n], ps = phi[s];
        var pne = phi[ne], pse = phi[se], pnw = phi[nw], psw = phi[sw];
        // Weights of the eight neighbours of the second function in {phi, ·}
        var we = ps - pn + pse - pne, ww = pn - ps + pnw - psw, wn = pe - pw + pne - pnw, ws = pw - pe + psw - pse;
        var wne = pe - pn, wse = ps - pe, wnw = pn - pw, wsw = pw - ps;
        var flowPsi = we * psi[e] + ww * psi[l] + wn * psi[n] + ws * psi[s] +
          wne * psi[ne] + wse * psi[se] + wnw * psi[nw] + wsw * psi[sw];
        var flowW = we * w[e] + ww * w[l] + wn * w[n] + ws * w[s] +
          wne * w[ne] + wse * w[se] + wnw * w[nw] + wsw * w[sw];
        var je = J[e], jw = J[l], jn = J[n], js = J[s];
        var force = (js - jn + J[se] - J[ne]) * psi[e] + (jn - js + J[nw] - J[sw]) * psi[l] +
          (je - jw + J[ne] - J[nw]) * psi[n] + (jw - je + J[sw] - J[se]) * psi[s] +
          (je - jn) * psi[ne] + (js - je) * psi[se] + (jn - jw) * psi[nw] + (jw - js) * psi[sw];
        dpsi[o] = c * flowPsi - resist[o] * J[o];
        dw[o] = c * (flowW + force) +
          nu * (ax * (w[e] - 2 * w[o] + w[l]) + ay * (w[n] - 2 * w[o] + w[s]));
      }
    }

    var sim = { nx: nx, ny: ny, dx: dx, dy: dy, dt: dt, time: 0, psi: psi, phi: phi, J: J, w: w, resist: resist, heat: 0 };

    function dissipation() {
      var sum = 0;
      for (var at = nx; at < N - nx; at++) sum += resist[at] * J[at] * J[at] + nu * w[at] * w[at];
      return sum * cell;
    }
    // Third-order Runge–Kutta step (Shu & Osher).
    sim.step = function () {
      psi0.set(psi); w0.set(w);
      var weights = [[0, 1], [3 / 4, 1 / 4], [1 / 3, 2 / 3]], heat = [], at;
      for (var stage = 0; stage < 3; stage++) {
        rates();
        heat.push(dissipation());
        var a = weights[stage][0], b = weights[stage][1];
        for (at = nx; at < N - nx; at++) {
          psi[at] = a * psi0[at] + b * (psi[at] + dt * dpsi[at]);
          w[at] = a * w0[at] + b * (w[at] + dt * dw[at]);
        }
      }
      sim.heat += dt * (heat[0] + heat[1] + 4 * heat[2]) / 6;
      sim.time += dt;
    };
    // Energies in the box, the flux reconnected so far and the fastest flow along the sheet.
    sim.measure = function () {
      solveFlow(); current();
      var magnetic = 0, kinetic = 0, jet = 0, i, j, at;
      for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
        at = j * nx + i;
        var e = i + 1 < nx ? at + 1 : j * nx, half = j ? 1 : 0;   // nothing moves along the wall rows
        magnetic += half * Math.pow((psi[e] - psi[at]) / dx, 2) + Math.pow((psi[at + nx] - psi[at]) / dy, 2);
        kinetic += half * Math.pow((phi[e] - phi[at]) / dx, 2) + Math.pow((phi[at + nx] - phi[at]) / dy, 2);
        jet = Math.max(jet, Math.abs(phi[at + nx] - phi[at]) / dy);
      }
      var middle = (ny / 2) * nx, x = middle + nx / 2;
      return {
        time: sim.time, magnetic: magnetic * cell / 2, kinetic: kinetic * cell / 2, heat: sim.heat, jet: jet,
        flux: psi[x] - psi[middle], rate: -resist[x] * J[x]
      };
    };
    return sim;
  }

  root.SolarModel = {
    CHANNELS: CHANNELS, CHANNEL_WIDTH: CHANNEL_WIDTH, brightness: brightness,
    MAP: MAP, LEVELS: LEVELS, TOP: TOP, ALPHA_LIMIT: ALPHA_LIMIT, height: height,
    surfaceField: surfaceField, forceFree: forceFree, fieldAt: fieldAt, fieldLine: fieldLine,
    reconnection: reconnection
  };
})(typeof window === 'undefined' ? globalThis : window);
