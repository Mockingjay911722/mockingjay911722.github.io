// Hypsographic curves and the "bathtub" ocean. No drawing here: demo.js does that.
//
// A curve is a list of nodes (f, h): f is the share of the surface that is higher than h.
// f runs from 0 to 1 and h never increases. Between nodes the curve is a straight line, so the
// integrals below are exact for the curve that is drawn. Heights are in km.
(function (root) {
  'use strict';

  var EARTH_RADIUS = 6371;      // km
  var EARTH_OCEAN = 1.332e9;    // km^3, Charette & Smith (2010)

  // Earth: area-weighted heights in metres relative to today's sea level (ice surface, not bedrock).
  // Made from the ETOPO1 global relief model (NOAA), read from the public Terrain Tiles at zoom 3.
  var EARTH = {
    f: [
      0, 0.0005, 0.001, 0.002, 0.004, 0.007, 0.01, 0.015, 0.02, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08,
      0.09, 0.1, 0.11, 0.12, 0.13, 0.14, 0.15, 0.16, 0.17, 0.18, 0.19, 0.2, 0.21, 0.22, 0.23, 0.24,
      0.25, 0.26, 0.27, 0.28, 0.29, 0.3, 0.31, 0.32, 0.33, 0.34, 0.35, 0.36, 0.37, 0.38, 0.39, 0.4,
      0.41, 0.42, 0.43, 0.44, 0.45, 0.46, 0.47, 0.48, 0.49, 0.5, 0.51, 0.52, 0.53, 0.54, 0.55, 0.56,
      0.57, 0.58, 0.59, 0.6, 0.61, 0.62, 0.63, 0.64, 0.65, 0.66, 0.67, 0.68, 0.69, 0.7, 0.71, 0.72,
      0.73, 0.74, 0.75, 0.76, 0.77, 0.78, 0.79, 0.8, 0.81, 0.82, 0.83, 0.84, 0.85, 0.86, 0.87, 0.88,
      0.89, 0.9, 0.91, 0.92, 0.93, 0.94, 0.95, 0.96, 0.97, 0.98, 0.985, 0.99, 0.995, 0.998, 0.999, 1
    ],
    h: [
      7796, 5289, 5102, 4861, 4348, 3691, 3393, 2977, 2623, 2054, 1641, 1379, 1200, 1064, 936, 813,
      706, 621, 551, 493, 445, 404, 366, 330, 296, 264, 231, 199, 172, 146, 122, 98, 74, 53, 30, 9,
      -10, -33, -60, -102, -181, -323, -539, -875, -1256, -1590, -1881, -2136, -2359, -2551, -2707,
      -2834, -2949, -3050, -3140, -3220, -3295, -3365, -3432, -3494, -3553, -3610, -3665, -3719,
      -3771, -3821, -3872, -3921, -3968, -4016, -4063, -4110, -4155, -4200, -4244, -4287, -4329,
      -4370, -4412, -4452, -4494, -4537, -4580, -4624, -4668, -4714, -4760, -4807, -4853, -4899,
      -4943, -4987, -5030, -5075, -5119, -5165, -5211, -5261, -5314, -5368, -5425, -5489, -5560,
      -5646, -5755, -5825, -5910, -6039, -6292, -6854, -10020
    ],
  };

  function makeCurve(f, h) {
    var n = f.length, tail = new Array(n);   // tail[i] = integral of h from f[i] to 1
    tail[n - 1] = 0;
    for (var i = n - 2; i >= 0; i--) tail[i] = tail[i + 1] + (h[i] + h[i + 1]) / 2 * (f[i + 1] - f[i]);
    return { f: f, h: h, tail: tail, top: h[0], bottom: h[n - 1], mean: tail[0] };
  }

  // Curve from a formula or a set of handles, sampled finely. shape(f) gives the height in km.
  function sample(shape, n) {
    var f = [], h = [];
    for (var i = 0; i <= n; i++) { f.push(i / n); h.push(shape(i / n)); }
    return makeCurve(f, h);
  }

  function scaled(curve, s) {
    return makeCurve(curve.f, curve.h.map(function (x) { return x * s; }));
  }

  function heightAt(curve, f) {
    var a = 0, b = curve.f.length - 1;
    if (f <= 0) return curve.top;
    if (f >= 1) return curve.bottom;
    while (b - a > 1) { var m = (a + b) >> 1; if (curve.f[m] <= f) a = m; else b = m; }
    return curve.h[a] + (curve.h[b] - curve.h[a]) * (f - curve.f[a]) / (curve.f[b] - curve.f[a]);
  }

  // Share of the surface that is higher than a sea level: the land.
  function landAt(curve, sea) {
    if (sea >= curve.top) return 0;
    if (sea <= curve.bottom) return 1;
    var a = 0, b = curve.f.length - 1;       // h[a] > sea >= h[b]
    while (b - a > 1) { var m = (a + b) >> 1; if (curve.h[m] > sea) a = m; else b = m; }
    return curve.f[a] + (curve.h[a] - sea) / (curve.h[a] - curve.h[b]) * (curve.f[b] - curve.f[a]);
  }

  // Water needed to reach a sea level, as a layer spread over the whole planet:
  // V / A = integral of (sea - h) over the flooded part of the curve.
  function layerAt(curve, sea) {
    if (sea <= curve.bottom) return 0;
    if (sea >= curve.top) return sea - curve.mean;
    var land = landAt(curve, sea), a = 0, b = curve.f.length - 1;
    while (b - a > 1) { var m = (a + b) >> 1; if (curve.h[m] > sea) a = m; else b = m; }
    return (sea - curve.h[b]) * (curve.f[b] - land) / 2 + sea * (1 - curve.f[b]) - curve.tail[b];
  }

  // The inverse: sea level for a given layer of water.
  function seaFor(curve, layer) {
    if (layer <= 0) return curve.bottom;
    if (layer >= curve.top - curve.mean) return curve.mean + layer;
    var lo = curve.bottom, hi = curve.top;
    for (var i = 0; i < 60; i++) { var mid = (lo + hi) / 2; if (layerAt(curve, mid) < layer) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }

  // Everything the page shows for one planet. oceans = water volume in units of Earth's ocean,
  // radius in units of Earth's radius.
  function flood(curve, oceans, radius) {
    var area = 4 * Math.PI * Math.pow(EARTH_RADIUS * radius, 2);
    var volume = oceans * EARTH_OCEAN, layer = volume / area;
    var sea = seaFor(curve, layer), land = layer > 0 ? landAt(curve, sea) : 1;
    return {
      area: area, volume: volume, layer: layer, sea: sea, land: land,
      meanDepth: land < 1 ? layer / (1 - land) : 0,
      maxDepth: layer > 0 ? sea - curve.bottom : 0
    };
  }

  // Smooth curve through handles that never rises (monotone cubic, Fritsch & Carlson 1980).
  function throughHandles(fs, hs) {
    var n = fs.length, d = [], m = [], i;
    for (i = 0; i < n - 1; i++) d.push((hs[i + 1] - hs[i]) / (fs[i + 1] - fs[i]));
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (i = 0; i < n - 1; i++) {
      if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
      var a = m[i] / d[i], b = m[i + 1] / d[i], r = a * a + b * b;
      if (r > 9) { var t = 3 / Math.sqrt(r); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
    }
    return function (f) {
      var k = 0;
      while (k < n - 2 && f > fs[k + 1]) k++;
      var w = fs[k + 1] - fs[k], x = (f - fs[k]) / w, y = 1 - x;
      return hs[k] * (1 + 2 * x) * y * y + m[k] * w * x * y * y +
             hs[k + 1] * x * x * (3 - 2 * x) - m[k + 1] * w * x * x * y;
    };
  }

  var RANGE = 12;   // km between the highest and lowest point of the invented terrains
  var LEVELS = { f: [0, .05, .3, .5, .58, .7, 1], h: [12, 9.8, 9.2, 8.6, 3, 1, 0] };
  var terrains = {
    slope: function () { return sample(function (f) { return RANGE * (1 - f); }, 400); },
    peaks: function () { return sample(function (f) { return RANGE * (1 - f) * (1 - f); }, 400); },
    levels: function () { return sample(throughHandles(LEVELS.f, LEVELS.h), 400); },
    earth: function () { return makeCurve(EARTH.f, EARTH.h.map(function (x) { return x / 1000; })); }
  };

  var api = {
    EARTH_RADIUS: EARTH_RADIUS, EARTH_OCEAN: EARTH_OCEAN,
    makeCurve: makeCurve, sample: sample, scaled: scaled, throughHandles: throughHandles,
    heightAt: heightAt, landAt: landAt, layerAt: layerAt, seaFor: seaFor, flood: flood, terrains: terrains
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Hypso = api;
})(this);
