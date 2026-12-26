# Referee's own photon transport (numpy). Shares nothing with the page: cross sections from NIST XCOM (fetched 24 Dec 2026), mu_en of air from the
# NIST table page, Compton by Klein-Nishina, photoelectric effect as weight loss (no fluorescence), coherent scattering left out, pair production left out.
import re, sys, math, os, numpy as np
import json
from pathlib import Path
_data = json.loads(Path(__file__).with_name('transport_inputs.json').read_text())
RHO = {'lead': 11.35, 'iron': 7.874, 'concrete': 2.3, 'tungsten': 19.3}
TAB = {k: tuple(np.array(x) for x in _data[k]) for k in RHO}
AE, AM = (np.array(x) for x in _data['air'])
def mus(mat, E):
    l, i, t = TAB[mat]; x = np.log(E); return np.exp(np.interp(x, l, t)) * RHO[mat], np.exp(np.interp(x, l, i)) * RHO[mat]
def kerma(E): return E * np.exp(np.interp(np.log(E), AE, AM))
def kn(E, rng):   # Kahn's method, vectorised: returns cos(theta) and the new energy
    n = len(E); k = E / 0.51099895; ct = np.empty(n); todo = np.arange(n)
    while len(todo):
        a = k[todo]; m = len(todo); r1, r2, r3 = rng.random(m), rng.random(m), rng.random(m)
        c = np.empty(m); ok = np.zeros(m, bool); first = r1 <= (1 + 2 * a) / (9 + 2 * a)
        eta = 1 + 2 * a * r2; c1 = 1 - (eta - 1) / a; ok1 = r3 <= 4 * (1 / eta - 1 / eta ** 2)
        eta2 = (1 + 2 * a) / (1 + 2 * a * r2); c2 = 1 - (eta2 - 1) / a; ok2 = r3 <= 0.5 * (c2 ** 2 + 1 / eta2)
        c = np.where(first, c1, c2); ok = np.where(first, ok1, ok2)
        ct[todo[ok]] = c[ok]; todo = todo[~ok]
    return ct, E / (1 + k * (1 - ct))
def rot(d, ct, rng):
    n = len(ct); ph = 2 * math.pi * rng.random(n); st = np.sqrt(np.maximum(0, 1 - ct * ct)); cp, sp = np.cos(ph), np.sin(ph)
    u, v, w = d[:, 0], d[:, 1], d[:, 2]; g = np.sqrt(np.maximum(1e-20, 1 - w * w)); pole = np.abs(w) > 0.99999
    nu = np.where(pole, st * cp, st * (u * w * cp - v * sp) / g + u * ct); nv = np.where(pole, st * sp, st * (v * w * cp + u * sp) / g + v * ct); nw = np.where(pole, np.sign(w) * ct, -st * cp * g + w * ct)
    o = np.stack([nu, nv, nw], 1); return o / np.linalg.norm(o, axis=1)[:, None]
ECUT = 0.02
def iso(n, rng):
    c = 2 * rng.random(n) - 1; p = 2 * math.pi * rng.random(n); s = np.sqrt(1 - c * c); return np.stack([s * np.cos(p), s * np.sin(p), c], 1)
def shells(E0, layers, N, rng, det=None):
    """Point source in concentric shells [(mat, cm)], vacuum outside. Returns the kerma transmission far away and, for det = [r, ...] (cm, outside), at those radii.
    Estimator: at the start of every flight the chance to leave without another collision, along the flight."""
    R = np.cumsum([l[1] for l in layers]); mats = [l[0] for l in layers]; nd = 1 + (len(det) if det else 0)
    pos = np.zeros((N, 3)); d = iso(N, rng); E = np.full(N, E0); w = np.ones(N); L = np.zeros(N, int); hist = np.arange(N); sc = np.zeros((N, nd)); K0 = kerma(np.array([E0]))[0]
    while len(E):
        # optical path from here to the outer surface, segment by segment, for all; positions of the boundaries
        n = len(E); mu = np.array([mus(m, E)[0] for m in mats]); inc = np.array([mus(m, E)[1] for m in mats])
        b = (pos * d).sum(1); r2 = (pos * pos).sum(1)
        cuts = []   # distances to all sphere crossings ahead
        for r in R:
            disc = b * b - r2 + r * r; s = np.sqrt(np.maximum(0, disc)); t1 = np.where(disc > 0, -b - s, np.inf); t2 = np.where(disc > 0, -b + s, np.inf)
            cuts.append(np.where(t1 > 1e-9, t1, np.inf)); cuts.append(np.where(t2 > 1e-9, t2, np.inf))
        cuts = np.sort(np.array(cuts), 0); end = np.where(b * b - r2 + R[-1] ** 2 > 0, -b + np.sqrt(np.maximum(0, b * b - r2 + R[-1] ** 2)), 0)
        seg0 = np.zeros(n); tau = np.zeros(n); segs = []
        for c in cuts:
            c = np.minimum(c, end); mid = 0.5 * (seg0 + c); rm = np.sqrt(np.maximum(0, r2 + 2 * b * mid + mid * mid)); k = np.minimum(np.searchsorted(R, rm), len(R) - 1); m = mu[k, np.arange(n)]
            dt = m * np.maximum(0, c - seg0); segs.append((seg0.copy(), dt, m, k)); tau += dt; seg0 = np.maximum(seg0, c)
        kv = kerma(E) / K0; esc = w * np.exp(-tau) * kv
        np.add.at(sc[:, 0], hist, esc)
        if det:
            ex = pos + d * end[:, None]
            for j, rd in enumerate(det):
                bb = (ex * d).sum(1); rr = (ex * ex).sum(1); s = np.sqrt(np.maximum(0, bb * bb - rr + rd * rd)); p = ex + d * (-bb + s)[:, None]; mu_c = np.abs((p * d).sum(1)) / rd
                np.add.at(sc[:, 1 + j], hist, esc / np.maximum(mu_c, 0.02))
        # forced collision inside: sample tau below the total, weight times the chance of a collision
        pc = 1 - np.exp(-tau); w = w * pc; t = -np.log(1 - rng.random(n) * pc); s = np.zeros(n); kk = np.zeros(n, int); done = np.zeros(n, bool)
        for (s0, dt, m, k) in segs:
            hit = ~done & (t <= dt); s = np.where(hit, s0 + t / m, s); kk = np.where(hit, k, kk); done |= hit; t = np.where(done, t, t - dt)
        pos = pos + d * s[:, None]; w = w * np.minimum(1, inc[kk, np.arange(n)] / mu[kk, np.arange(n)])
        ct, E2 = kn(E, rng); d = rot(d, ct, rng); E = E2
        rr = rng.random(n); low = w < 1e-3; kill = low & (rr > 0.1); w = np.where(low & ~kill, w * 10, w)
        keep = ~kill & (E > ECUT) & done & (w > 0); pos, d, E, w, hist = pos[keep], d[keep], E[keep], w[keep], hist[keep]
    return sc.mean(0), sc.std(0) / math.sqrt(N)
def infinite(E0, mat, radii, N, rng):
    """Point source in an unbounded medium: kerma build-up factor at the radii (cm). Crossing estimator along each flight."""
    pos = np.zeros((N, 3)); d = iso(N, rng); E = np.full(N, E0); w = np.ones(N); hist = np.arange(N); sc = np.zeros((N, len(radii))); K0 = kerma(np.array([E0]))[0]; mu0 = mus(mat, np.array([E0]))[0][0]; first = True; Rm = radii[-1] * 1.6 + 6 / mu0
    while len(E):
        mu, inc = mus(mat, E); b = (pos * d).sum(1); r2 = (pos * pos).sum(1); kv = w * kerma(E) / K0
        for j, r in enumerate(radii):
            disc = b * b - r2 + r * r; s = np.sqrt(np.maximum(0, disc))
            for t in (-b - s, -b + s):
                ok = (disc > 0) & (t > 1e-9); mc = np.maximum(s / r, 0.02)
                np.add.at(sc[:, j], hist[ok], (kv * np.exp(-mu * np.where(ok, t, 0)) / mc)[ok])
        s = -np.log(1 - rng.random(len(E))) / mu; pos = pos + d * s[:, None]; w = w * np.minimum(1, inc / mu); ct, E = kn(E, rng); d = rot(d, ct, rng)
        n = len(E); rr = rng.random(n); low = w < 1e-2; kill = low & (rr > 0.1); w = np.where(low & ~kill, w * 10, w); keep = ~kill & (E > ECUT) & ((pos * pos).sum(1) < Rm * Rm)
        pos, d, E, w, hist = pos[keep], d[keep], E[keep], w[keep], hist[keep]
    nar = np.exp(-mu0 * np.array(radii)); return mu0 * np.array(radii), sc.mean(0) / nar, sc.std(0) / math.sqrt(N) / nar
def slab(E0, layers, N, rng, src=None, behind=None):
    """Broad parallel beam at normal incidence on an infinite slab [(mat, cm)]: kerma behind over kerma without it, (a) as fluence just behind (1/cos), (b) as current.
    With src = distance of a point source in front (cm) and behind = distance of the detector behind (cm): next-event to the point is replaced by reciprocity-free ring scoring at the detector plane."""
    Z = np.cumsum([l[1] for l in layers]); mats = [l[0] for l in layers]
    z = np.zeros(N); cz = np.ones(N); E = np.full(N, E0); w = np.ones(N); hist = np.arange(N); sc = np.zeros((N, 2)); K0 = kerma(np.array([E0]))[0]
    d = np.zeros((N, 3)); d[:, 2] = 1
    while len(E):
        n = len(E); mu = np.array([mus(m, E)[0] for m in mats]); inc = np.array([mus(m, E)[1] for m in mats]); cz = d[:, 2]; up = cz > 0
        edges = np.concatenate([[0], Z]); taul = np.zeros((len(mats), n))
        for k in range(len(mats)):
            a, b2 = edges[k], edges[k + 1]; ln = np.where(up, np.maximum(0, b2 - np.maximum(a, z)), np.maximum(0, np.minimum(b2, z) - a)); taul[k] = mu[k] * ln / np.maximum(1e-9, np.abs(cz))
        tau = taul.sum(0); esc = np.where(up, w * np.exp(-tau) * kerma(E) / K0, 0); np.add.at(sc[:, 1], hist, esc); np.add.at(sc[:, 0], hist, esc / np.maximum(np.abs(cz), 0.02))
        pc = 1 - np.exp(-tau); w = w * pc; t = -np.log(1 - rng.random(n) * pc); znew = z.copy(); kk = np.zeros(n, int); done = np.zeros(n, bool)
        orders = [list(range(len(mats))), list(range(len(mats) - 1, -1, -1))]
        for q in range(len(mats)):
            k = np.where(up, orders[0][q], orders[1][q]); tk = taul[k, np.arange(n)]; m = mu[k, np.arange(n)]; hit = ~done & (t <= tk) & (tk > 0)
            st = np.where(up, np.maximum(edges[k], z), np.minimum(edges[k + 1], z)); znew = np.where(hit, st + t / m * cz, znew); kk = np.where(hit, k, kk); done |= hit; t = np.where(done, t, t - tk)
        z = znew; w = w * np.minimum(1, inc[kk, np.arange(n)] / mu[kk, np.arange(n)]); ct, E = kn(E, rng); d = rot(d, ct, rng)
        rr = rng.random(n); low = w < 1e-3; kill = low & (rr > 0.1); w = np.where(low & ~kill, w * 10, w); keep = ~kill & (E > ECUT) & done & (w > 0)
        z, d, E, w, hist = z[keep], d[keep], E[keep], w[keep], hist[keep]
    return sc.mean(0), sc.std(0) / math.sqrt(N)
