// The stellar evolution model: mass moves between gas, three groups of stars and
// their remnants. No page code here, so it can also be run and checked in Node.
(function (root) {
  'use strict';

  var MASS_LIMITS = [0.08, 8, 15, 125];   // edges of the three groups [solar masses]
  var DEATH_RATES = [0.01, 0.03, 0.05];   // fraction of each group that dies per step
  var RETURNED = 0.5;                     // part of the dying mass that goes back to the gas
  var LOW_MASS_BREAK = 0.5;               // where the Kroupa slope changes [solar masses]
  var STEPS = 3000;

  // Number of stars per unit mass, as power laws joined without a jump.
  // Each piece is [lowest mass, highest mass, slope].
  function salpeter() {                   // Salpeter (1955)
    return [[MASS_LIMITS[0], MASS_LIMITS[3], -2.35]];
  }
  function kroupa(highSlope) {            // Kroupa (2001, eq. 2) when highSlope is -2.3
    return [[MASS_LIMITS[0], LOW_MASS_BREAK, -1.3],
            [LOW_MASS_BREAK, MASS_LIMITS[3], highSlope === undefined ? -2.3 : highSlope]];
  }

  // Factors that make neighbouring pieces meet at their shared mass.
  function factors(imf) {
    var out = [1];
    for (var i = 1; i < imf.length; i++) {
      out.push(out[i - 1] * Math.pow(imf[i][0], imf[i - 1][2] - imf[i][2]));
    }
    return out;
  }

  function density(imf, mass) {
    var k = factors(imf);
    for (var i = 0; i < imf.length; i++) {
      if (mass >= imf[i][0] && mass <= imf[i][1]) return k[i] * Math.pow(mass, imf[i][2]);
    }
    return 0;
  }

  function powerIntegral(low, high, power) {
    var p = power + 1;
    return Math.abs(p) < 1e-9 ? Math.log(high / low) : (Math.pow(high, p) - Math.pow(low, p)) / p;
  }

  // Integral of mass^moment times the IMF: moment 0 counts stars, moment 1 adds up their mass.
  function integrate(imf, low, high, moment) {
    var k = factors(imf), sum = 0;
    imf.forEach(function (piece, i) {
      var a = Math.max(low, piece[0]), b = Math.min(high, piece[1]);
      if (b > a) sum += k[i] * powerIntegral(a, b, piece[2] + moment);
    });
    return sum;
  }

  // Share of the three groups in the number (moment 0) or the mass (moment 1) of new stars.
  function shares(imf, moment) {
    var parts = [0, 1, 2].map(function (j) {
      return integrate(imf, MASS_LIMITS[j], MASS_LIMITS[j + 1], moment);
    });
    var total = parts[0] + parts[1] + parts[2];
    return parts.map(function (x) { return x / total; });
  }

  // Mass of one random star; u is a random number between 0 and 1.
  function sampleMass(imf, u) {
    var k = factors(imf);
    var counts = imf.map(function (p, i) { return k[i] * powerIntegral(p[0], p[1], p[2]); });
    var left = u * counts.reduce(function (a, b) { return a + b; }, 0);
    for (var i = 0; i < imf.length; i++) {
      if (left <= counts[i] || i === imf.length - 1) {
        var p = imf[i][2] + 1, low = imf[i][0], amount = Math.min(left, counts[i]) / k[i];
        return Math.abs(p) < 1e-9 ? low * Math.exp(amount)
          : Math.pow(Math.pow(low, p) + p * amount, 1 / p);
      }
      left -= counts[i];
    }
  }

  // Mass that moves during one step, starting from the given state.
  function flows(state, formationRate, massShares) {
    return [0, 1, 2].map(function (j) {
      var died = state.stars[j] * DEATH_RATES[j];
      return {
        born: state.gas * formationRate * massShares[j],
        died: died,
        returned: died * RETURNED,
        remnant: died * (1 - RETURNED)
      };
    });
  }

  // Runs the model from one unit of gas. Index t of each array is the state after t steps.
  function evolve(formationRate, massShares, steps) {
    var n = (steps || STEPS) + 1;
    var run = { gas: new Float64Array(n), stars: [], remnants: [] };
    for (var j = 0; j < 3; j++) {
      run.stars.push(new Float64Array(n));
      run.remnants.push(new Float64Array(n));
    }
    run.gas[0] = 1;
    for (var t = 1; t < n; t++) {
      var before = stateAt(run, t - 1);
      var moved = flows(before, formationRate, massShares);
      var gas = before.gas * (1 - formationRate);
      for (j = 0; j < 3; j++) {
        gas += moved[j].returned;
        run.stars[j][t] = before.stars[j] + moved[j].born - moved[j].died;
        run.remnants[j][t] = before.remnants[j] + moved[j].remnant;
      }
      run.gas[t] = gas;
    }
    return run;
  }

  function stateAt(run, t) {
    return {
      gas: run.gas[t],
      stars: run.stars.map(function (x) { return x[t]; }),
      remnants: run.remnants.map(function (x) { return x[t]; })
    };
  }

  // First step from which the mass stays below the limit, or null if that never happens.
  // Looking from the end avoids counting the start, when the stars are still building up.
  function staysBelow(series, limit) {
    var t = series.length;
    while (t > 0 && series[t - 1] < limit) t--;
    return t === series.length ? null : t;
  }

  var api = {
    MASS_LIMITS: MASS_LIMITS, DEATH_RATES: DEATH_RATES, RETURNED: RETURNED, STEPS: STEPS,
    LOW_MASS_BREAK: LOW_MASS_BREAK, salpeter: salpeter, kroupa: kroupa, density: density,
    integrate: integrate, shares: shares, sampleMass: sampleMass, flows: flows,
    evolve: evolve, stateAt: stateAt, staysBelow: staysBelow
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StellarModel = api;
})(typeof window !== 'undefined' ? window : this);
