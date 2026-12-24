"""Compare research/cluster-counts/model.js with the same calculation in colossus.

Needs node, and: pip install colossus numpy scipy
Usage: python3 scripts/check-cluster-counts.py
"""
import json
import subprocess
from pathlib import Path

import numpy as np
from colossus.cosmology import cosmology
from colossus.lss import mass_function
from scipy import integrate, special

MODEL = Path(__file__).resolve().parent.parent / "research/cluster-counts/model.js"
BINS = 20

# corners and centre of the slider ranges, the reference model, and random points in between
rng = np.random.default_rng(1)
POINTS = [(70, 0.3, 0.8), (67.4, 0.315, 0.811)]
POINTS += [(h, m, s) for h in (60, 80) for m in (0.2, 0.4) for s in (0.6, 1.0)]
POINTS += [tuple(p) for p in rng.uniform((60, 0.2, 0.6), (80, 0.4, 1.0), size=(30, 3))]


def reference(h0, om0, sigma8):
    """dN/dz on a fine grid, as in src/cluster_number_counts.py but with D and c/H both in Mpc/h."""
    cosmo = cosmology.setCosmology("check", {
        "flat": True, "H0": h0, "Om0": om0, "Ob0": 0.05, "sigma8": sigma8, "ns": 0.96, "persistence": ""})
    redshifts = np.linspace(0, 2, BINS * 16 + 1)
    masses = 10 ** np.linspace(12.5, 16.3, 700)
    result = np.zeros_like(redshifts)
    for i, z in enumerate(redshifts[1:], start=1):
        dn_dlnm = mass_function.massFunction(masses, z, model="watson13", mdef="500c", q_in="M", q_out="dndlnM")
        scatter = 0.25 + 0.075 * z
        selection = 0.5 * special.erfc(np.log(10**14.8 / masses) / (scatter * np.sqrt(2)))
        volume = 4 * np.pi * 299792.458 / (100 * cosmo.Ez(z)) * cosmo.comovingDistance(z_max=z) ** 2
        result[i] = volume * integrate.trapezoid(dn_dlnm * selection, np.log(masses))
    bins = [integrate.simpson(result[b * 16:(b + 1) * 16 + 1], x=redshifts[b * 16:(b + 1) * 16 + 1])
            for b in range(BINS)]
    return result[::16], np.array(bins)


def javascript(points):
    code = MODEL.read_text() + """
    const out = JSON.parse(process.argv[1]).map(([H0, Om0, sigma8]) => [120, 80].map(intervals => {
      const r = ClusterModel.compute({H0, Om0, sigma8}, {intervals});
      return {bins: [...ClusterModel.binCounts(r, 20)], dndz: [...r.dNdz].filter((_, i) => i % (intervals / 20) === 0)};
    }));
    console.log(JSON.stringify(out));"""
    return json.loads(subprocess.run(["node", "-e", code, json.dumps(points)],
                                     capture_output=True, text=True, check=True).stdout)


def main():
    worst = {"total": 0, "bin": 0, "dndz": 0, "sigma": 0}
    print("   H0    Om0  sigma8    colossus  JavaScript  difference")
    for point, (page, fit) in zip(POINTS, javascript(POINTS)):
        dndz, bins = reference(*point)
        total = bins.sum()
        print("{:5.1f}  {:5.3f}  {:5.3f}  {:10.2f}  {:10.2f}  {:+.4%}".format(
            *point, total, sum(page["bins"]), sum(page["bins"]) / total - 1))
        for run in (page, fit):
            model = np.array(run["bins"])
            seen = bins > 0.5  # bins that hold at least half a cluster on average
            if not seen.any():
                continue
            worst["total"] = max(worst["total"], abs(model.sum() / total - 1))
            worst["bin"] = max(worst["bin"], np.max(np.abs(model / bins - 1)[seen]))
            worst["sigma"] = max(worst["sigma"], np.max(np.abs(model - bins) / np.sqrt(bins)))
            shape = np.array(run["dndz"])
            keep = dndz > 0.01 * dndz.max()
            worst["dndz"] = max(worst["dndz"], np.max(np.abs(shape / np.where(keep, dndz, 1) - 1)[keep]))
    print("\nLargest difference over all points:")
    print(f"  total number          {worst['total']:.4%}")
    print(f"  number per bin        {worst['bin']:.4%}  (bins with more than 0.5 clusters)")
    print(f"  number per bin        {worst['sigma']:.4f} Poisson standard deviations")
    print(f"  dN/dz                 {worst['dndz']:.4%}  (above 1% of its peak)")


if __name__ == "__main__":
    main()
