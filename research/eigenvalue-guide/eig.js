// Numerical core of the eigenvalue guide: QR iteration for small real matrices and a finite
// difference eigenvalue problem. No DOM access, so it also runs in Node for testing.
(function (root) {
  'use strict';

  // ───────── Small dense matrices (arrays of rows) ─────────
  function clone(A) { return A.map(function (r) { return r.slice(); }); }
  function identity(n) {
    var I = [];
    for (var i = 0; i < n; i++) { I.push([]); for (var j = 0; j < n; j++) I[i].push(i === j ? 1 : 0); }
    return I;
  }
  function multiply(A, B) {
    var n = A.length, C = identity(n);
    for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) {
      var s = 0;
      for (var k = 0; k < n; k++) s += A[i][k] * B[k][j];
      C[i][j] = s;
    }
    return C;
  }
  function transpose(A) { return A.map(function (_, j) { return A.map(function (r) { return r[j]; }); }); }
  function addToDiagonal(A, c) { return A.map(function (r, i) { r = r.slice(); r[i] += c; return r; }); }
  function norm(A) {
    var s = 0;
    A.forEach(function (r) { r.forEach(function (x) { s += x * x; }); });
    return Math.sqrt(s);
  }
  function isSymmetric(A) {
    var tol = 1e-13 * (norm(A) || 1);
    return A.every(function (r, i) { return r.every(function (x, j) { return Math.abs(x - A[j][i]) <= tol; }); });
  }

  // A = QR by Givens rotations, with the diagonal of R made non-negative so that Q is unique
  // for an invertible A.
  function qr(A) {
    var n = A.length, R = clone(A), Q = identity(n), tiny = 1e-100 * norm(A);
    for (var j = 0; j < n - 1; j++) for (var i = n - 1; i > j; i--) {
      // Entries this small lose precision near the underflow limit and would spoil the rotation
      if (Math.abs(R[i][j]) <= tiny) { R[i][j] = 0; continue; }
      var h = Math.hypot(R[i - 1][j], R[i][j]), c = R[i - 1][j] / h, s = R[i][j] / h;
      for (var k = 0; k < n; k++) {
        var a = R[i - 1][k], b = R[i][k];
        R[i - 1][k] = c * a + s * b;
        R[i][k] = c * b - s * a;
        a = Q[k][i - 1]; b = Q[k][i];
        Q[k][i - 1] = c * a + s * b;
        Q[k][i] = c * b - s * a;
      }
      R[i][j] = 0;
    }
    for (var d = 0; d < n; d++) if (R[d][d] < 0) {
      for (var m = 0; m < n; m++) { R[d][m] = -R[d][m]; Q[m][d] = -Q[m][d]; }
    }
    return { Q: Q, R: R };
  }

  // Householder reduction to Hessenberg form (tridiagonal when A is symmetric).
  function hessenberg(A) {
    var n = A.length, H = clone(A), symmetric = isSymmetric(A);
    for (var k = 0; k < n - 2; k++) {
      var below = 0, i, j, s;
      for (i = k + 2; i < n; i++) below = Math.max(below, Math.abs(H[i][k]));
      if (below === 0) continue;
      var v = [], alpha = 0;
      for (i = 0; i < n; i++) { v.push(i > k ? H[i][k] : 0); alpha += v[i] * v[i]; }
      alpha = Math.sqrt(alpha);
      v[k + 1] += v[k + 1] >= 0 ? alpha : -alpha;
      var vv = v.reduce(function (t, x) { return t + x * x; }, 0);
      for (j = 0; j < n; j++) {
        s = 0;
        for (i = k + 1; i < n; i++) s += v[i] * H[i][j];
        for (i = k + 1; i < n; i++) H[i][j] -= 2 * s / vv * v[i];
      }
      for (i = 0; i < n; i++) {
        s = 0;
        for (j = k + 1; j < n; j++) s += H[i][j] * v[j];
        for (j = k + 1; j < n; j++) H[i][j] -= 2 * s / vv * v[j];
      }
      for (i = k + 2; i < n; i++) { H[i][k] = 0; if (symmetric) H[k][i] = 0; }
    }
    return H;
  }

  // Eigenvalues of [[a, b], [c, d]] as { re, im } pairs; im > 0 comes first.
  function eig2(a, b, c, d) {
    var mean = (a + d) / 2, half = (a - d) / 2, disc = half * half + b * c;
    var scale = Math.max(Math.abs(half), Math.abs(b), Math.abs(c));
    if (disc < -1e-14 * scale * scale) {
      var im = Math.sqrt(-disc);
      return [{ re: mean, im: im }, { re: mean, im: -im }];
    }
    var root = Math.sqrt(Math.max(0, disc));
    return [{ re: mean + root, im: 0 }, { re: mean - root, im: 0 }];
  }
  function pairIsComplex(A, i) { return eig2(A[i][i], A[i][i + 1], A[i + 1][i], A[i + 1][i + 1])[0].im > 0; }

  // Largest entry in rows >= k and columns < k. When it is zero the matrix splits at k.
  function corner(A, k, size) {
    var m = 0;
    for (var i = k; i < (size || A.length); i++) for (var j = 0; j < k; j++) m = Math.max(m, Math.abs(A[i][j]));
    return m;
  }

  // Split the diagonal into 1x1 blocks and 2x2 blocks that hold a complex pair, bottom up.
  function readOff(A) {
    var blocks = [];
    for (var i = A.length - 1; i >= 0;) {
      if (i > 0 && pairIsComplex(A, i - 1)) {
        blocks.unshift({ at: i - 1, size: 2, values: eig2(A[i - 1][i - 1], A[i - 1][i], A[i][i - 1], A[i][i]) });
        i -= 2;
      } else { blocks.unshift({ at: i, size: 1, values: [{ re: A[i][i], im: 0 }] }); i--; }
    }
    return blocks;
  }

  function finished(A, tol) {
    return readOff(A).every(function (b) { return b.at === 0 || corner(A, b.at) <= tol; });
  }

  /* QR iteration.
     shift: 'none'       A = QR, next A = RQ, no deflation
            'rayleigh'   shift by the last diagonal entry of the active block
            'wilkinson'  shift by the eigenvalue of the trailing 2x2 block closest to that entry;
                         a double step with both values when they are a complex pair
     Returns every iterate: steps[k] = { A, active, mu, kind, Q, R, work }, where the last five
     describe the step that led to A, and active is the size of the block still being worked on. */
  function qrIteration(A0, options) {
    var shift = options.shift, max = options.max || 2000;
    var n = A0.length, A = options.hessenberg ? hessenberg(A0) : clone(A0);
    var scale = norm(A) || 1, tol = (options.tol || 1e-12) * scale;
    var m = n, sinceDeflation = 0, unchanged = 0, work = 0;
    var steps = [];

    function deflate() {
      if (shift === 'none') { if (finished(A, tol)) m = 0; return; }
      for (;;) {
        var size = 0;
        if (m === 1 || (m > 1 && corner(A, m - 1, m) <= tol)) size = 1;
        else if (m >= 2 && (m === 2 || corner(A, m - 2, m) <= tol) && pairIsComplex(A, m - 2)) size = 2;
        if (!size) return;
        for (var i = m - size; i < m; i++) for (var j = 0; j < m - size; j++) A[i][j] = 0;
        m -= size;
        sinceDeflation = 0;
        if (m === 0) return;
      }
    }

    deflate();
    steps.push({ A: clone(A), active: m, kind: 'start', work: 0 });
    while (m > 0 && work < max) {
      // The step acts on the leading m x m block. The coupling to the finished part is updated too,
      // so that every iterate stays similar to A0.
      var before = clone(A), last = A[m - 1][m - 1], mu = 0, kind = 'single', pair = null;
      var B = A.slice(0, m).map(function (r) { return r.slice(0, m); });
      if (shift === 'rayleigh') mu = last;
      if (shift === 'wilkinson' && m > 1) {
        pair = eig2(A[m - 2][m - 2], A[m - 2][m - 1], A[m - 1][m - 2], last);
        if (sinceDeflation > 0 && sinceDeflation % 10 === 0) {
          // Standard rescue for the rare matrices on which the usual shift goes round in circles
          mu = last + Math.abs(A[m - 1][m - 2]) + (m > 2 ? Math.abs(A[m - 2][m - 3]) : 0);
          kind = 'exceptional';
        } else if (pair[0].im > 0) kind = 'double';
        else mu = Math.abs(pair[0].re - last) <= Math.abs(pair[1].re - last) ? pair[0].re : pair[1].re;
      }
      var f, next;
      if (kind === 'double') {
        // (B - mu)(B - conj mu) = B^2 - 2 Re(mu) B + |mu|^2 is real
        var re = pair[0].re, im = pair[0].im, B2 = multiply(B, B);
        f = qr(addToDiagonal(B2.map(function (r, i) {
          return r.map(function (x, j) { return x - 2 * re * B[i][j]; });
        }), re * re + im * im));
        next = multiply(transpose(f.Q), multiply(B, f.Q));
      } else {
        f = qr(addToDiagonal(B, -mu));
        next = addToDiagonal(multiply(f.R, f.Q), mu);
      }
      for (var i = 0; i < m; i++) {
        for (var j = 0; j < m; j++) A[i][j] = options.hessenberg && i > j + 1 ? 0 : next[i][j];
        for (var c = m; c < n; c++) {
          A[i][c] = 0;
          for (var k = 0; k < m; k++) A[i][c] += f.Q[k][i] * before[k][c];
        }
      }
      work += kind === 'double' ? 2 : 1;
      sinceDeflation++;
      var step = { kind: kind, mu: mu, pair: kind === 'double' ? pair : null, Q: f.Q, R: f.R, size: m, work: work };
      deflate();
      step.A = clone(A);
      step.active = m;
      steps.push(step);
      var change = 0;
      for (var p = 0; p < n; p++) for (var q = 0; q < n; q++) change = Math.max(change, Math.abs(A[p][q] - before[p][q]));
      unchanged = change <= 1e-15 * scale ? unchanged + 1 : 0;
      if (shift !== 'wilkinson' && m > 0 && unchanged >= 10) break;
    }
    return {
      steps: steps, tol: tol, work: work,
      status: m === 0 ? 'converged' : unchanged >= 10 ? 'stuck' : 'limit'
    };
  }

  // Reference eigenvalues, largest modulus first; the members of a complex pair stay together.
  function eigenvalues(A) {
    var run = qrIteration(A, { shift: 'wilkinson', hessenberg: true, tol: 1e-15, max: 600 });
    if (run.status !== 'converged') run = qrIteration(A, { shift: 'wilkinson', hessenberg: true, tol: 1e-12, max: 2000 });
    var blocks = readOff(run.steps[run.steps.length - 1].A);
    blocks.sort(function (a, b) { return modulus(b.values[0]) - modulus(a.values[0]); });
    return blocks.reduce(function (list, b) { return list.concat(b.values); }, []);
  }
  function modulus(z) { return Math.hypot(z.re, z.im); }

  // ───────── -u'' - a(x) u = lambda u on [0, 1], u(0) = u(1) = 0 ─────────
  // a(x) = inner for 1/4 < x < 3/4 and outer elsewhere, so the solutions are even or odd about 1/2.

  // u and u' after a distance x along which a(x) = a is constant
  function propagate(u, du, energy, x) {
    var w = Math.sqrt(Math.abs(energy)), c, s;
    if (w * x < 1e-6) { c = 1 - energy * x * x / 2; s = x; }
    else if (energy > 0) { c = Math.cos(w * x); s = Math.sin(w * x) / w; }
    else { c = Math.cosh(w * x); s = Math.sinh(w * x) / w; }
    return [u * c + du * s, du * c - energy * u * s];
  }
  function exactSolution(lambda, outer, inner, x) {
    if (x <= 0.25) return propagate(0, 1, lambda + outer, x);
    var s = propagate(0, 1, lambda + outer, 0.25);
    return propagate(s[0], s[1], lambda + inner, x - 0.25);
  }
  // k = 1, 2, 3, ... The k-th value lies between k^2 pi^2 - max(a) and k^2 pi^2 - min(a).
  function exactEigenvalue(k, outer, inner) {
    var base = k * k * Math.PI * Math.PI, part = k % 2 ? 1 : 0;
    var lo = base - Math.max(outer, inner) - 1e-9, hi = base - Math.min(outer, inner) + 1e-9;
    var f = function (l) { return exactSolution(l, outer, inner, 0.5)[part]; };
    var sign = f(lo) > 0;
    for (var i = 0; i < 100; i++) {
      var mid = (lo + hi) / 2;
      if ((f(mid) > 0) === sign) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  // Finite differences on n equal intervals; n is a multiple of 4, so x = 1/4 and 3/4 are grid points.
  // Returns the diagonal of the matrix; the off-diagonal entries are all -n^2.
  function gridDiagonal(n, outer, inner, atJump) {
    var d = [];
    for (var i = 1; i < n; i++) {
      var a = 4 * i === n || 4 * i === 3 * n ? atJump : 4 * i > n && 4 * i < 3 * n ? inner : outer;
      d.push(2 * n * n - a);
    }
    return d;
  }
  // k-th smallest eigenvalue by bisection on the number of eigenvalues below x (Sturm sequence)
  function gridEigenvalue(d, n, k) {
    var e2 = Math.pow(n, 4), lo = Math.min.apply(null, d) - 2 * n * n, hi = Math.max.apply(null, d) + 2 * n * n;
    for (var it = 0; it < 200 && hi - lo > 1e-15 * Math.max(1, Math.abs(lo), Math.abs(hi)); it++) {
      var x = (lo + hi) / 2, q = 1, count = 0;
      if (x <= lo || x >= hi) break;
      for (var i = 0; i < d.length; i++) {
        q = d[i] - x - (i ? e2 / q : 0);
        if (q === 0) q = 1e-300;
        if (q < 0) count++;
      }
      if (count >= k) hi = x; else lo = x;
    }
    return (lo + hi) / 2;
  }
  // Matching eigenvector including the zero end points: recurrence up to the middle, then symmetry
  function gridEigenvector(d, n, k, lambda) {
    var u = new Array(n + 1), e = n * n, half = n / 2;
    u[0] = 0; u[1] = 1;
    for (var i = 1; i < half; i++) u[i + 1] = ((d[i - 1] - lambda) * u[i]) / e - u[i - 1];
    if (k % 2 === 0) u[half] = 0;
    for (var j = 0; j < half; j++) u[n - j] = k % 2 ? u[j] : -u[j];
    var top = u.reduce(function (t, x) { return Math.max(t, Math.abs(x)); }, 0);
    return u.map(function (x) { return x / top; });
  }

  var api = {
    qr: qr, multiply: multiply, hessenberg: hessenberg, isSymmetric: isSymmetric, norm: norm, corner: corner,
    eig2: eig2, readOff: readOff, qrIteration: qrIteration, eigenvalues: eigenvalues, modulus: modulus,
    exactEigenvalue: exactEigenvalue, exactSolution: exactSolution,
    gridDiagonal: gridDiagonal, gridEigenvalue: gridEigenvalue, gridEigenvector: gridEigenvector
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Eig = api;
})(this);
