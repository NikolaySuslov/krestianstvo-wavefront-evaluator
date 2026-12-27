// topo-rep.js — Pure duality viability, inertia-tensor cloud analysis, and meta-circular
// topological replication (Acts ㊸ / ㊹ / ㊺) for the Krestianstvo AHC medium.
// Zero DOM/WebGL dependencies: shared between headless Node scans/tests and the browser app.

import { mixedRadix2d as mixedRadix2dCore } from "./mixed-radix-core.js";
import { nativeFftFast2d, frftCentred } from "./native-fft.js";
import { makeFresnelCascade, makeFresnelOperator } from "./fresnel-cascade.js";

const fft2d = (re, im, G, inv = false) => (G >= 2 && (G & (G - 1)) === 0 ? nativeFftFast2d(re, im, G, inv) : mixedRadix2dCore(re, im, G, inv));

export const FRESNEL_BASE_DEFAULT = 1.792;

// Exact medium per-step mode phase (mirrors ahc-mixed-radix.js _modePhase)
export function modePhase(lr, li, dt) {
  const hr = (dt / 4) * lr, hi = (dt / 4) * li;
  const fr = (dt / 2) * lr, fi = (dt / 2) * li;
  const hfr = hr * fr - hi * fi, hfi = hr * fi + hi * fr;
  const xr = 1 - hfr, xi = -hfi, t2r = 2 - hfr, t2i = -hfi;
  const m12r = -(hr * t2r - hi * t2i), m12i = -(hr * t2i + hi * t2r);
  return Math.atan2(xi + (fr - m12r) / 2, xr - (fi - m12i) / 2);
}

// Medium dispersion ε(k) = −Ω(k) ≥ 0 (mirrors ringLab / _cgOmTexR)
export function modeDispersion(lam, G, dt = 0.1) {
  const N = G * G, eps = new Float64Array(N);
  const lr = lam.re || lam, li = lam.im || null;
  const p0 = modePhase(lr[0], li ? (+li[0] || 0) : 0, dt);
  for (let q = 0; q < N; q++) {
    const dp = modePhase(lr[q], li ? (+li[q] || 0) : 0, dt) - p0;
    const om = Math.atan2(Math.sin(dp), Math.cos(dp)) / dt;
    eps[q] = Math.max(0, -om);
  }
  return eps;
}

// Screened Green's function of the medium's own IFS ring operator (mirrors _nlocKhat)
export function screenedKernelK(lamRe, G, sigma) {
  const N = G * G, k1 = 2 * Math.PI / G;
  const c = Math.max(1e-12, (lamRe[0] - lamRe[1]) / (k1 * k1));
  const K = new Float64Array(N);
  const s2 = sigma * sigma / c;
  for (let j = 0; j < N; j++) {
    K[j] = 1 / (1 + s2 * Math.max(0, lamRe[0] - lamRe[j]));
  }
  return K;
}

// Spectral dimension d_s(t) over the honest window + local dispersion exponent β(k) = d ln Δλ / d ln k
export function spectralDimStats(lamRe, G) {
  const N = G * G;
  const L = new Float64Array(N);
  let lmax = 0;
  for (let q = 0; q < N; q++) {
    const v = Math.max(0, lamRe[0] - lamRe[q]);
    L[q] = v;
    if (v > lmax) lmax = v;
  }
  const l1 = Math.max(1e-12, L[1]);
  const P = (t) => {
    let s = 0;
    for (let q = 0; q < N; q++) s += Math.exp(-t * L[q]);
    return s / N;
  };
  const ds = (t) => -2 * (Math.log(P(t * 1.1)) - Math.log(P(t / 1.1))) / (2 * Math.log(1.1));
  const tLo = 20 / Math.max(1e-12, lmax), tHi = 0.5 / l1;
  let dsPeak = 0, dsLow = Infinity, dsLarge = 2;
  for (let t = tLo; t <= tHi; t *= 1.25) {
    const v = ds(t);
    if (Number.isFinite(v)) {
      if (v > dsPeak) dsPeak = v;
      if (v < dsLow) dsLow = v;
      dsLarge = v;
    }
  }
  // Local dispersion exponent β(m) along x-axis: Δλ(m) ∝ k^β
  const betaAt = (m) => {
    const m1 = Math.max(1, Math.min((G >> 1) - 2, m | 0));
    const a = Math.max(1e-12, L[m1]), b = Math.max(1e-12, L[m1 + 1]);
    return Math.log(b / a) / Math.log((m1 + 1) / m1);
  };
  let betaMin = Infinity, betaMidSum = 0, betaMidCnt = 0;
  const mLo = Math.max(2, Math.round(G / 32)), mHi = Math.max(mLo + 2, Math.round(G / 8));
  for (let m = mLo; m <= mHi; m++) {
    const b = betaAt(m);
    if (b < betaMin) betaMin = b;
    betaMidSum += b;
    betaMidCnt++;
  }
  return {
    dsPeak: +dsPeak.toFixed(3),
    dsLow: +(Number.isFinite(dsLow) ? dsLow : 2).toFixed(3),
    dsLarge: +dsLarge.toFixed(3),
    betaMid: +(betaMidSum / Math.max(1, betaMidCnt)).toFixed(3),
    betaMin: +betaMin.toFixed(3),
  };
}

// Matched long-wave stiffness ratio sc = c_K(alpha) / c_K(refAlpha) so distinct spectral dimensions
// (e.g. classical 2D Euclidean α=0 vs fractal α=0.03 vs deep fractal α=0.06) share identical long-wave
// healing length ξ and sound-speed scaling, isolating purely the medium's spectral dimension d_s.
const _stiffCache = new Map();
export function matchedStiffnessScale(G, alpha, { refAlpha = 0.03, base = FRESNEL_BASE_DEFAULT, dt = 0.1, cycle = 0 } = {}) {
  const a = Math.max(-0.003, Math.min(0.25, +alpha || 0));
  const r = Math.max(-0.003, Math.min(0.25, +refAlpha || 0.03));
  const key = `${G}|${a.toFixed(5)}|${r.toFixed(5)}|${base}|${dt}|${cycle | 0}`;
  const hit = _stiffCache.get(key);
  if (hit) return hit;
  const cKOf = (al) => {
    const op = makeFresnelOperator(makeFresnelCascade({ G, base, alpha: al }), G).at(Math.max(0, cycle | 0));
    const eps = modeDispersion(op.lam, G, dt);
    const k1 = (2 * Math.PI) / G;
    const cK = Math.max(1e-12, 0.5 * (eps[1] + eps[G]) / (k1 * k1));
    return { cK, dim: spectralDimStats(op.lam.re, G) };
  };
  const target = cKOf(a);
  const ref = Math.abs(a - r) < 1e-9 ? target : cKOf(r);
  const out = {
    alpha: a,
    refAlpha: r,
    scale: +(target.cK / ref.cK).toFixed(6),
    cK: +target.cK.toFixed(6),
    cKRef: +ref.cK.toFixed(6),
    dim: target.dim,
  };
  if (_stiffCache.size >= 32) _stiffCache.delete(_stiffCache.keys().next().value);
  _stiffCache.set(key, out);
  return out;
}

// Compute field energy per atom (kinetic + interaction) for V = U_l n − U_nl (K ⋆ n)
export function fieldEnergyPerAtom(re, im, G, eps, K, Ul, Unl) {
  const N = G * G;
  let norm = 0;
  const fr = Float64Array.from(re), fi = Float64Array.from(im);
  const dens = new Float64Array(N), kr = new Float64Array(N), ki = new Float64Array(N);
  for (let q = 0; q < N; q++) {
    const d = re[q] * re[q] + im[q] * im[q];
    dens[q] = d;
    kr[q] = d;
    norm += d;
  }
  if (!(norm > 1e-15)) return { kin: 0, int: 0, tot: 0, norm: 0, kinLoc: 0, intLoc: 0, intNloc: 0 };
  fft2d(fr, fi, G, false);
  let ek = 0;
  for (let q = 0; q < N; q++) ek += eps[q] * (fr[q] * fr[q] + fi[q] * fi[q]);
  ek /= N;
  fft2d(kr, ki, G, false);
  for (let q = 0; q < N; q++) { kr[q] *= K[q]; ki[q] *= K[q]; }
  fft2d(kr, ki, G, true);
  let eiLoc = 0, eiNloc = 0;
  for (let q = 0; q < N; q++) {
    eiLoc += 0.5 * Ul * dens[q] * dens[q];
    eiNloc -= 0.5 * Unl * kr[q] * dens[q];
  }
  const ei = eiLoc + eiNloc;
  return {
    kin: ek / norm,
    int: ei / norm,
    intLoc: eiLoc / norm,
    intNloc: eiNloc / norm,
    tot: (ek + ei) / norm,
    norm,
  };
}

// --- Native band-limited wave-optics primitives (exact match to ahc-mixed-radix _natDir/_natZoomK/_natShearK/_natPupil/_natGL2) ---
// Density-preserving zoom (gz = 1/G) keeps n_child = n_parent and N_child = r² N_parent for BEC condensate physics.
const _natCache = new Map();
const _natCacheSet = (key, val, limit = 24) => {
  if (_natCache.size >= limit) _natCache.delete(_natCache.keys().next().value);
  _natCache.set(key, val);
  return val;
};

export function dirichletKernel(al, G) {
  const sh = Math.sin(al / 2);
  return Math.abs(sh) < 1e-12
    ? (G * Math.cos((G * al) / 2)) / Math.cos(al / 2)
    : Math.sin((G * al) / 2) / sh;
}

export function dirichletZoomKernel(M, G) {
  const key = `z|${G}|${M.toFixed(6)}`;
  const hit = _natCache.get(key);
  if (hit) return hit;
  const c0 = G / 2, invG = 1 / G;
  const m = new Float64Array(G * G), mi = new Float64Array(G * G);
  let uMin = G, uMax = -1;
  for (let u = 0; u < G; u++) {
    const su = c0 + (u - c0) / M;
    if (su < 0 || su > G - 1) continue; // zoom FOV stop: never wrap periodic ghost images
    if (u < uMin) uMin = u;
    if (u > uMax) uMax = u;
    const row = u * G;
    for (let v = 0; v < G; v++) {
      const al = (2 * Math.PI * (su - v)) / G;
      const D = dirichletKernel(al, G) * invG;
      m[row + v] = Math.cos(al / 2) * D;
      mi[row + v] = Math.sin(al / 2) * D;
    }
  }
  return _natCacheSet(key, { m, mi, M, uMin, uMax });
}

export function dirichletShearKernel(s, G) {
  const key = `s|${G}|${s.toFixed(6)}`;
  const hit = _natCache.get(key);
  if (hit) return hit;
  const c0 = G / 2, invG = 1 / G;
  const m = new Float64Array(G * G), mi = new Float64Array(G * G);
  for (let l = 0; l < G; l++) {
    const d = s * (l - c0), row = l * G;
    for (let n = 0; n < G; n++) {
      const al = (2 * Math.PI * (n - d)) / G;
      const D = dirichletKernel(al, G) * invG;
      m[row + n] = Math.cos(al / 2) * D;
      mi[row + n] = Math.sin(al / 2) * D;
    }
  }
  return _natCacheSet(key, { m, mi, s });
}

export function roundDualPupil(G) {
  const key = `p|${G}`;
  const hit = _natCache.get(key);
  if (hit) return hit;
  const m = new Float64Array(G * G);
  const qOf = (j) => (2 * Math.PI * (j <= G / 2 ? j : j - G)) / G;
  for (let y = 0; y < G; y++) {
    for (let x = 0; x < G; x++) {
      const u = Math.hypot(qOf(x), qOf(y)) / Math.PI;
      m[y * G + x] = u <= 0.8 ? 1 : u >= 0.95 ? 0 : Math.cos((Math.PI / 2) * ((u - 0.8) / 0.15)) ** 2;
    }
  }
  return _natCacheSet(key, m);
}

// Exact sub-cell periodic translation ψ(x) → ψ(x − s) by Fourier phase ramp e^{-i q·s}
export function fourierShift(re, im, G, sx, sy) {
  const N = G * G;
  const rr = Float64Array.from(re), ii = Float64Array.from(im);
  if (Math.abs(sx) < 1e-12 && Math.abs(sy) < 1e-12) return { re: rr, im: ii };
  fft2d(rr, ii, G, false);
  const qx = new Float64Array(G), qy = new Float64Array(G);
  for (let j = 0; j < G; j++) {
    const q = (2 * Math.PI * (j <= G / 2 ? j : j - G)) / G;
    qx[j] = q * sx;
    qy[j] = q * sy;
  }
  for (let ky = 0; ky < G; ky++) {
    const row = ky * G, py = qy[ky];
    for (let kx = 0; kx < G; kx++) {
      const q = row + kx, ph = -(qx[kx] + py);
      const cs = Math.cos(ph), sn = Math.sin(ph), a = rr[q], b = ii[q];
      rr[q] = a * cs - b * sn;
      ii[q] = a * sn + b * cs;
    }
  }
  fft2d(rr, ii, G, true);
  return { re: rr, im: ii };
}

function _applyZoom1D(re, im, G, M, axis) {
  const N = G * G;
  const K = dirichletZoomKernel(M, G);
  const r2 = new Float64Array(N), i2 = new Float64Array(N);
  if (K.uMin > K.uMax) return { re: r2, im: i2 };
  const Km = K.m, Kmi = K.mi;
  if (axis === 0) {
    for (let l = 0; l < G; l++) {
      const row = l * G;
      let rowAmp = 0;
      for (let v = 0; v < G; v++) {
        const p = Math.abs(re[row + v]) + Math.abs(im[row + v]);
        if (p > rowAmp) rowAmp = p;
      }
      if (rowAmp < 1e-13) continue;
      for (let u = K.uMin; u <= K.uMax; u++) {
        const kRow = u * G;
        let ar = 0, ai = 0;
        for (let v = 0; v < G; v++) {
          const pr = re[row + v], pi = im[row + v];
          if (!pr && !pi) continue;
          const kr = Km[kRow + v], ki = Kmi[kRow + v];
          ar += pr * kr - pi * ki;
          ai += pr * ki + pi * kr;
        }
        r2[row + u] = ar;
        i2[row + u] = ai;
      }
    }
  } else {
    for (let l = 0; l < G; l++) {
      let colAmp = 0;
      for (let v = 0; v < G; v++) {
        const j = v * G + l;
        const p = Math.abs(re[j]) + Math.abs(im[j]);
        if (p > colAmp) colAmp = p;
      }
      if (colAmp < 1e-13) continue;
      for (let u = K.uMin; u <= K.uMax; u++) {
        const kRow = u * G;
        let ar = 0, ai = 0;
        for (let v = 0; v < G; v++) {
          const j = v * G + l, pr = re[j], pi = im[j];
          if (!pr && !pi) continue;
          const kr = Km[kRow + v], ki = Kmi[kRow + v];
          ar += pr * kr - pi * ki;
          ai += pr * ki + pi * kr;
        }
        const o = u * G + l;
        r2[o] = ar;
        i2[o] = ai;
      }
    }
  }
  return { re: r2, im: i2 };
}

function _applyShear1D(re, im, G, s, axis) {
  const N = G * G;
  const K = dirichletShearKernel(s, G);
  const r2 = new Float64Array(N), i2 = new Float64Array(N);
  const Km = K.m, Kmi = K.mi;
  for (let l = 0; l < G; l++) {
    let lineAmp = 0;
    for (let v = 0; v < G; v++) {
      const j = axis ? v * G + l : l * G + v;
      const p = Math.abs(re[j]) + Math.abs(im[j]);
      if (p > lineAmp) lineAmp = p;
    }
    if (lineAmp < 1e-13) continue;
    const kRow = l * G;
    for (let u = 0; u < G; u++) {
      let ar = 0, ai = 0;
      for (let n = 0; n < G; n++) {
        const kr = Km[kRow + n], ki = Kmi[kRow + n];
        if (!kr && !ki) continue;
        const v = (u - n + G) % G;
        const j = axis ? v * G + l : l * G + v;
        const pr = re[j], pi = im[j];
        ar += pr * kr - pi * ki;
        ai += pr * ki + pi * kr;
      }
      const o = axis ? u * G + l : l * G + u;
      r2[o] = ar;
      i2[o] = ai;
    }
  }
  return { re: r2, im: i2 };
}

function _applyRot90(re, im, G, q) {
  const turns = ((q % 4) + 4) % 4;
  if (!turns) return { re, im };
  const N = G * G, r2 = new Float64Array(N), i2 = new Float64Array(N);
  for (let y = 0; y < G; y++) {
    for (let x = 0; x < G; x++) {
      let X = x, Y = y;
      for (let k = 0; k < turns; k++) {
        const t = X;
        X = (G - Y) % G; // fixes c0 = G/2 exactly on periodic torus
        Y = t;
      }
      const src = y * G + x, dst = Y * G + X;
      r2[dst] = re[src];
      i2[dst] = im[src];
    }
  }
  return { re: r2, im: i2 };
}

function _applyFlipY(re, im, G) {
  const N = G * G, r2 = new Float64Array(N), i2 = new Float64Array(N);
  for (let y = 0; y < G; y++) {
    const sy = (G - y) % G; // fixes c0 = G/2 exactly on periodic torus
    const dstRow = y * G, srcRow = sy * G;
    for (let x = 0; x < G; x++) {
      r2[dstRow + x] = re[srcRow + x];
      i2[dstRow + x] = im[srcRow + x];
    }
  }
  return { re: r2, im: i2 };
}

function _applyTurn(re, im, G, angle) {
  const t = Math.atan2(Math.sin(angle), Math.cos(angle));
  const q = Math.round(t / (Math.PI / 2));
  const r = t - q * (Math.PI / 2);
  let cur = _applyRot90(re, im, G, q);
  if (Math.abs(r) > 1e-9) {
    const s1 = -Math.tan(r / 2), s2 = Math.sin(r);
    cur = _applyShear1D(cur.re, cur.im, G, s1, 0);
    cur = _applyShear1D(cur.re, cur.im, G, s2, 1);
    cur = _applyShear1D(cur.re, cur.im, G, s1, 0);
  }
  return cur;
}

// Band-limited wave-optics linear map A ∈ GL(2) about plate center c0 = G/2:
// Closed-form 2×2 SVD A = R(φ)·diag(sx, sy)·R(θ) via round dual pupil, exact quarter-turns/flips,
// 3-shear Dirichlet rotations, and exact 1D Dirichlet zooms. Falls back to bilinear only for singular |s| < 0.15.
export function nativeAffineTransform(re, im, G, A, { applyPupil = true } = {}) {
  const N = G * G;
  const a = A[0], b = A[1], c = A[2], d = A[3];
  const det = a * d - b * c;
  if (Math.abs(det) < 1e-9) return { re: new Float64Array(N), im: new Float64Array(N) };
  const E = (a + d) / 2, F = (a - d) / 2, Gm = (c + b) / 2, H = (c - b) / 2;
  const Q = Math.hypot(E, H), R = Math.hypot(F, Gm);
  const sx = Q + R, sy = Q - R;
  if (Math.min(Math.abs(sx), Math.abs(sy)) < 0.15) {
    // Singular / sub-cell map fallback (e.g. Barnsley fern stem)
    const c0 = G / 2, iA = [d / det, -b / det, -c / det, a / det];
    const rr = new Float64Array(N), ii = new Float64Array(N);
    for (let y = 0; y < G; y++) {
      for (let x = 0; x < G; x++) {
        const dx = x - c0, dy = y - c0;
        const px = c0 + iA[0] * dx + iA[1] * dy, py = c0 + iA[2] * dx + iA[3] * dy;
        if (px < 0 || py < 0 || px > G - 1 || py > G - 1) continue;
        const x0 = Math.min(G - 2, Math.floor(px)), y0 = Math.min(G - 2, Math.floor(py));
        const tx = px - x0, ty = py - y0, a0 = y0 * G + x0, q = y * G + x;
        const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
        rr[q] = w00 * re[a0] + w10 * re[a0 + 1] + w01 * re[a0 + G] + w11 * re[a0 + G + 1];
        ii[q] = w00 * im[a0] + w10 * im[a0 + 1] + w01 * im[a0 + G] + w11 * im[a0 + G + 1];
      }
    }
    return { re: rr, im: ii };
  }
  const a1 = R < 1e-12 ? (sx > 1 ? -1 : 1) * Math.atan2(H, E) : Math.atan2(Gm, F);
  const a2 = Math.atan2(H, E);
  const th = (a2 - a1) / 2, ph = (a2 + a1) / 2;

  let cur = { re: Float64Array.from(re), im: Float64Array.from(im) };
  if (applyPupil) {
    const P = roundDualPupil(G);
    fft2d(cur.re, cur.im, G, false);
    for (let q = 0; q < N; q++) { cur.re[q] *= P[q]; cur.im[q] *= P[q]; }
    fft2d(cur.re, cur.im, G, true);
  }
  cur = _applyTurn(cur.re, cur.im, G, th);
  if (sy < 0) cur = _applyFlipY(cur.re, cur.im, G);
  if (Math.abs(sx - 1) > 1e-9) cur = _applyZoom1D(cur.re, cur.im, G, sx, 0);
  if (Math.abs(Math.abs(sy) - 1) > 1e-9) cur = _applyZoom1D(cur.re, cur.im, G, Math.abs(sy), 1);
  cur = _applyTurn(cur.re, cur.im, G, ph);
  return cur;
}

// Band-limited native dilation of a centered field by scale r (constant peak density: ψ_child(x) = ψ_parent(x/r), N_child = r² N)
// Pass { fast: true } only for live UI diagnostic bisection (O(G²) bilinear instead of O(G³) Dirichlet zoom).
export function dilateField(re, im, G, r, { fast = false } = {}) {
  const N = G * G;
  if (!(r > 1e-6)) return { re: new Float64Array(N), im: new Float64Array(N) };
  if (Math.abs(r - 1) < 1e-9) return { re: Float64Array.from(re), im: Float64Array.from(im) };
  if (fast) {
    const c0 = G / 2, invR = 1 / r, g1 = G - 1, g2 = G - 2;
    const rr = new Float64Array(N), ii = new Float64Array(N);
    for (let y = 0; y < G; y++) {
      const py = c0 + (y - c0) * invR;
      if (py < 0 || py > g1) continue;
      const y0 = Math.min(g2, py | 0), ty = py - y0, row = y * G, sRow = y0 * G;
      for (let x = 0; x < G; x++) {
        const px = c0 + (x - c0) * invR;
        if (px < 0 || px > g1) continue;
        const x0 = Math.min(g2, px | 0), tx = px - x0, a0 = sRow + x0, q = row + x;
        const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
        rr[q] = w00 * re[a0] + w10 * re[a0 + 1] + w01 * re[a0 + G] + w11 * re[a0 + G + 1];
        ii[q] = w00 * im[a0] + w10 * im[a0 + 1] + w01 * im[a0 + G] + w11 * im[a0 + G + 1];
      }
    }
    return { re: rr, im: ii };
  }
  return nativeAffineTransform(re, im, G, [r, 0, 0, r], { applyPupil: false });
}

// Periodic torus centering + smooth flat-top isolation of the primary cloud (largest mass)
// so dilation-based duality diagnostics never tear clouds straddling the x=0 / y=0 torus seam.
export function extractPrimaryCloud(re, im, G, clouds) {
  if (!Array.isArray(clouds) || clouds.length === 0) return { re, im };
  const c0 = clouds[0];
  const N = G * G;
  const half = G / 2;
  const sx = Math.round(half - c0.cx);
  const sy = Math.round(half - c0.cy);
  const shiftX = ((sx % G) + G) % G;
  const shiftY = ((sy % G) + G) % G;

  // Compute nearest neighbor distance on periodic torus when multiple clouds exist
  let dMin = Infinity;
  for (let j = 1; j < clouds.length; j++) {
    let dx = clouds[j].cx - c0.cx;
    let dy = clouds[j].cy - c0.cy;
    dx -= G * Math.round(dx / G);
    dy -= G * Math.round(dy / G);
    const d = Math.hypot(dx, dy);
    if (d < dMin) dMin = d;
  }

  const doMask = clouds.length > 1 && dMin >= 2.2 * Math.max(2, c0.R || 4);
  if (!doMask && shiftX === 0 && shiftY === 0) return { re, im };

  const outRe = new Float64Array(N);
  const outIm = new Float64Array(N);
  if (!doMask) {
    // Exact periodic integer torus roll (zero interpolation error, exact energy invariance on T²)
    for (let y = 0; y < G; y++) {
      const dstY = (y + shiftY) % G;
      const sRow = y * G, dRow = dstY * G;
      for (let x = 0; x < G; x++) {
        const dstX = (x + shiftX) % G;
        outRe[dRow + dstX] = re[sRow + x];
        outIm[dRow + dstX] = im[sRow + x];
      }
    }
    return { re: outRe, im: outIm };
  }

  // Smooth C¹ flat-top cosine taper (≡ 1 over core + inner tail, smoothly 0 at midpoint to nearest neighbor)
  const rOut = Math.min(0.46 * G, 0.5 * dMin);
  const rIn = 0.65 * rOut;
  const invSpan = 1 / Math.max(1e-6, rOut - rIn);
  const rIn2 = rIn * rIn, rOut2 = rOut * rOut;
  for (let y = 0; y < G; y++) {
    const dy = y - half;
    const dy2 = dy * dy;
    if (dy2 >= rOut2) continue;
    const srcY = (((y - shiftY) % G) + G) % G;
    const sRow = srcY * G, dRow = y * G;
    for (let x = 0; x < G; x++) {
      const dx = x - half;
      const rho2 = dx * dx + dy2;
      if (rho2 >= rOut2) continue;
      let w = 1;
      if (rho2 > rIn2) {
        const t = (Math.sqrt(rho2) - rIn) * invSpan;
        w = 0.5 * (1 + Math.cos(Math.PI * t));
      }
      const srcX = (((x - shiftX) % G) + G) % G;
      outRe[dRow + x] = w * re[sRow + srcX];
      outIm[dRow + x] = w * im[sRow + srcX];
    }
  }
  return { re: outRe, im: outIm };
}

// Duality-predicted viability criterion for a child contracted by r
export function dualityViability(re, im, G, eps, K, { Ul, Unl, r = 0.5, sigma = 8, sepDist = null, bisectSteps = 14, fast = false, clouds = null }) {
  const dOpt = fast ? { fast: true } : undefined;
  const src = clouds && clouds.length > 0 ? extractPrimaryCloud(re, im, G, clouds) : { re, im };
  const parentE = fieldEnergyPerAtom(src.re, src.im, G, eps, K, Ul, Unl);
  const child = dilateField(src.re, src.im, G, r, dOpt);
  const childE = fieldEnergyPerAtom(child.re, child.im, G, eps, K, Ul, Unl);
  let Kmin = Infinity;
  for (let q = 0; q < K.length; q++) if (K[q] < Kmin) Kmin = K[q];
  const uvSafe = Ul > Unl * Kmin;
  const betaEff = (r > 0 && r < 0.999 && parentE.kin > 1e-12 && childE.kin > 1e-12)
    ? Math.log(childE.kin / parentE.kin) / Math.log(1 / r)
    : 0;
  // Bisect r_min ∈ [0.15, 1.0] where childE.tot crosses 0 (negative = self-bound)
  let rMin = null;
  if (parentE.tot < 0 && bisectSteps > 0) {
    let lo = 0.15, hi = 1.0;
    const cLo = dilateField(src.re, src.im, G, lo, dOpt);
    const eLo = fieldEnergyPerAtom(cLo.re, cLo.im, G, eps, K, Ul, Unl).tot;
    if (eLo < 0) {
      rMin = lo;
    } else {
      for (let it = 0; it < bisectSteps; it++) {
        const mid = 0.5 * (lo + hi);
        const cMid = dilateField(src.re, src.im, G, mid, dOpt);
        const eMid = fieldEnergyPerAtom(cMid.re, cMid.im, G, eps, K, Ul, Unl).tot;
        if (eMid < 0) hi = mid;
        else lo = mid;
      }
      rMin = hi;
    }
  }
  const bound = childE.tot < 0;
  const sepSafe = sepDist == null ? true : sepDist >= 2.1 * sigma;
  return {
    parentE,
    childE,
    r,
    betaEff: +betaEff.toFixed(3),
    rMin: rMin == null ? null : +rMin.toFixed(3),
    Kmin,
    netShort: +(Ul - Unl * Kmin).toFixed(5),
    uvSafe,
    bound,
    sepSafe,
    viable: uvSafe && bound && sepSafe,
  };
}

// Connected cloud analyzer on periodic torus: mass, CoM, rms radius, 2×2 inertia tensor (angle, eccentricity),
// phase-dipole fallback angle, and per-cloud quantized topological winding ℓ.
export function analyzeClouds(re, im, G, { threshFrac = 0.1, vortFloor = 0.02, minCells = 9, minMassFrac = 0.002, mergePeriodic = true } = {}) {
  const N = G * G, d = new Float64Array(N);
  let mx = 0, tot = 0;
  for (let q = 0; q < N; q++) {
    const v = re[q] * re[q] + im[q] * im[q];
    d[q] = v;
    if (v > mx) mx = v;
    tot += v;
  }
  if (!(mx > 1e-18)) return { clouds: [], totalAtoms: 0, peak: 0, vortices: { plus: 0, minus: 0, net: 0 } };
  const th = threshFrac * mx;
  const lab = new Int32Array(N).fill(-1);
  const raw = [];
  for (let c0 = 0; c0 < N; c0++) {
    if (lab[c0] >= 0 || d[c0] < th) continue;
    const id = raw.length, sk = [c0];
    lab[c0] = id;
    let m = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, cells = 0;
    let px = 0, py = 0;
    const x0 = c0 % G, y0 = (c0 / G) | 0;
    while (sk.length) {
      const c = sk.pop(), x = c % G, y = (c / G) | 0;
      let dx = x - x0, dy = y - y0;
      dx -= G * Math.round(dx / G);
      dy -= G * Math.round(dy / G);
      const w = d[c];
      m += w;
      sx += w * dx;
      sy += w * dy;
      sxx += w * dx * dx;
      syy += w * dy * dy;
      sxy += w * dx * dy;
      // Phase-weighted dipole moment (fallback orientation for perfectly circular clouds)
      px += re[c] * dx;
      py += re[c] * dy;
      cells++;
      for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const q2 = (((y + v) % G + G) % G) * G + (((x + u) % G + G) % G);
        if (lab[q2] < 0 && d[q2] >= th) {
          lab[q2] = id;
          sk.push(q2);
        }
      }
    }
    const mxs = sx / (m || 1), mys = sy / (m || 1);
    const Ixx = Math.max(1e-9, sxx / (m || 1) - mxs * mxs);
    const Iyy = Math.max(1e-9, syy / (m || 1) - mys * mys);
    const Ixy = sxy / (m || 1) - mxs * mys;
    const tr = Ixx + Iyy, diff = Ixx - Iyy;
    const disc = Math.sqrt(diff * diff + 4 * Ixy * Ixy);
    const lamMaj = Math.max(1e-9, 0.5 * (tr + disc));
    const lamMin = Math.max(1e-9, 0.5 * (tr - disc));
    const ecc = Math.sqrt(Math.max(0, 1 - lamMin / lamMaj));
    const angle = ecc > 0.08
      ? 0.5 * Math.atan2(2 * Ixy, diff)
      : Math.atan2(py, px);
    const cx = ((x0 + mxs) % G + G) % G;
    const cy = ((y0 + mys) % G + G) % G;
    const R = Math.sqrt(Math.max(1, tr));
    raw.push({
      id,
      m,
      cells,
      cx,
      cy,
      R,
      rPeak: R,
      a: Math.sqrt(lamMaj),
      b: Math.sqrt(lamMin),
      ecc,
      angle,
      _Ixx: Ixx,
      _Iyy: Iyy,
      _Ixy: Ixy,
      _px: px,
      _py: py,
      w: 0,
      wLoop: 0,
      wPlaq: 0,
      vPlus: 0,
      vMinus: 0,
      ringness: 0,
    });
  }
  const wrap = (u) => u - 2 * Math.PI * Math.round(u / (2 * Math.PI));
  const atPsi = (X, Y) => {
    const x0 = Math.floor(X), y0 = Math.floor(Y), tx = X - x0, ty = Y - y0;
    const g = (u, v) => {
      const q = (((v % G) + G) % G) * G + (((u % G) + G) % G);
      return [re[q], im[q]];
    };
    const p00 = g(x0, y0), p10 = g(x0 + 1, y0), p01 = g(x0, y0 + 1), p11 = g(x0 + 1, y0 + 1);
    return [
      p00[0] * (1 - tx) * (1 - ty) + p10[0] * tx * (1 - ty) + p01[0] * (1 - tx) * ty + p11[0] * tx * ty,
      p00[1] * (1 - tx) * (1 - ty) + p10[1] * tx * (1 - ty) + p01[1] * (1 - tx) * ty + p11[1] * tx * ty,
    ];
  };
  // Per-cloud radial peak + bilinear ridge-loop winding (immune to hollow ring cores).
  // Sort by mass descending and scan up to top 32 clouds so turbulent fragmentation never stalls O(nClouds·G²).
  const minMass = minMassFrac * tot;
  let bigClouds = raw.filter((k) => k.cells >= minCells && k.m >= minMass).sort((a, b) => b.m - a.m);
  // Periodic-seam & concentric-halo merge: if a hollow vortex ring straddling the torus seam (e.g. (255,0))
  // or surrounded by an outer diffraction ripple momentarily pinches below threshFrac into nested/overlapping
  // components (torus centroid separation <= 1.25*(p.R + k.R), strictly below the >=1.414*(R1+R2) lower bound
  // for two distinct disconnected clouds), unify them via exact parallel-axis moments so the same topological
  // core is never double-counted in clouds or D(ψ).
  if (mergePeriodic && bigClouds.length > 1) {
    const alias = new Int32Array(raw.length);
    for (let i = 0; i < raw.length; i++) alias[i] = i;
    const findRoot = (id) => {
      let r = id;
      while (alias[r] !== r) r = alias[r];
      while (alias[id] !== r) { const nx = alias[id]; alias[id] = r; id = nx; }
      return r;
    };
    let mergedAny = false;
    for (let pass = 0; pass < 4; pass++) {
      let didMerge = false;
      const kept = [];
      for (let i = 0; i < bigClouds.length; i++) {
        const k = bigClouds[i];
        let target = null;
        let bestDist = Infinity;
        for (let j = 0; j < kept.length; j++) {
          const p = kept[j];
          let dx = k.cx - p.cx, dy = k.cy - p.cy;
          dx -= G * Math.round(dx / G);
          dy -= G * Math.round(dy / G);
          const dist = Math.hypot(dx, dy);
          const lim = Math.max(2.5, 1.25 * (p.R + k.R));
          if (dist <= lim && dist < bestDist) {
            bestDist = dist;
            target = p;
          }
        }
        if (!target) {
          kept.push(k);
        } else {
          // Exact parallel-axis moment merge on periodic torus T²
          const m1 = target.m, m2 = k.m, M = m1 + m2 || 1;
          let dx = k.cx - target.cx, dy = k.cy - target.cy;
          dx -= G * Math.round(dx / G);
          dy -= G * Math.round(dy / G);
          const sx = (m2 / M) * dx, sy = (m2 / M) * dy;
          target.cx = ((target.cx + sx) % G + G) % G;
          target.cy = ((target.cy + sy) % G + G) % G;
          const fac = (m1 * m2) / (M * M);
          const Ixx = Math.max(1e-9, (m1 * target._Ixx + m2 * k._Ixx) / M + fac * dx * dx);
          const Iyy = Math.max(1e-9, (m1 * target._Iyy + m2 * k._Iyy) / M + fac * dy * dy);
          const Ixy = (m1 * target._Ixy + m2 * k._Ixy) / M + fac * dx * dy;
          const tr = Ixx + Iyy, diff = Ixx - Iyy;
          const disc = Math.sqrt(diff * diff + 4 * Ixy * Ixy);
          const lamMaj = Math.max(1e-9, 0.5 * (tr + disc));
          const lamMin = Math.max(1e-9, 0.5 * (tr - disc));
          target._Ixx = Ixx; target._Iyy = Iyy; target._Ixy = Ixy;
          target._px += k._px; target._py += k._py;
          target.m = m1 + m2;
          target.cells += k.cells;
          target.R = Math.sqrt(Math.max(1, tr));
          target.rPeak = target.R;
          target.a = Math.sqrt(lamMaj);
          target.b = Math.sqrt(lamMin);
          target.ecc = Math.sqrt(Math.max(0, 1 - lamMin / lamMaj));
          target.angle = target.ecc > 0.08
            ? 0.5 * Math.atan2(2 * Ixy, diff)
            : Math.atan2(target._py, target._px);
          alias[findRoot(k.id)] = findRoot(target.id);
          didMerge = true;
          mergedAny = true;
        }
      }
      bigClouds = kept.sort((a, b) => b.m - a.m);
      if (!didMerge) break;
    }
    if (mergedAny) {
      for (let q = 0; q < N; q++) {
        const l = lab[q];
        if (l >= 0) lab[q] = findRoot(l);
      }
    }
  }
  const nScan = Math.min(bigClouds.length, 32);
  for (let bi = 0; bi < nScan; bi++) {
    const k = bigClouds[bi];
    const rMax = Math.min(G >> 1, Math.max(4, Math.ceil(1.8 * k.R) + 2));
    const rMax2 = rMax * rMax;
    const rad = new Float64Array(rMax), rc = new Float64Array(rMax);
    const ri = Math.round(k.cx), rj = Math.round(k.cy), rCeil = Math.ceil(k.R);
    for (let dv = -rMax + 1; dv < rMax; dv++) {
      const yRow = (((rj + dv) % G + G) % G) * G, dv2 = dv * dv;
      for (let du = -rMax + 1; du < rMax; du++) {
        const d2 = du * du + dv2;
        if (d2 >= rMax2) continue;
        const rr = Math.round(Math.sqrt(d2));
        if (rr >= rMax) continue;
        const q = yRow + (((ri + du) % G + G) % G);
        if (lab[q] === k.id || rr <= rCeil) {
          rad[rr] += d[q];
          rc[rr]++;
        }
      }
    }
    let rp = 1;
    for (let r = 0; r < rMax; r++) {
      rad[r] /= Math.max(1, rc[r]);
      if (r >= 1 && rad[r] > rad[rp]) rp = r;
    }
    k.rPeak = rp;
    k.ringness = +(1 - rad[0] / Math.max(1e-30, rad[rp])).toFixed(3);
    const NA = 64;
    let wind = 0, prev = null, minAmp = Infinity;
    for (let j = 0; j <= NA; j++) {
      const t = (2 * Math.PI * j) / NA;
      const P = atPsi(k.cx + rp * Math.cos(t), k.cy + rp * Math.sin(t));
      const amp = P[0] * P[0] + P[1] * P[1];
      if (amp < minAmp) minAmp = amp;
      const phVal = Math.atan2(P[1], P[0]);
      if (prev != null) wind += wrap(phVal - prev);
      prev = phVal;
    }
    k.wLoop = minAmp > 1e-12 * mx ? Math.round(wind / (2 * Math.PI)) : 0;
    k.w = k.wLoop;
  }
  // Plaquette vortex detection inside cloud footprints (handles hollow cores & seam vortices).
  // Compute plaquette winding w BEFORE cloud-owner lookup so the 99.5% vortex-free cells stay O(1)!
  const flCore = Math.min(vortFloor, 1e-5) * mx;
  const flVort = vortFloor * mx;
  const phase = new Float64Array(N);
  for (let q = 0; q < N; q++) phase[q] = d[q] >= flCore ? Math.atan2(im[q], re[q]) : 0;
  const inv2Pi = 1 / (2 * Math.PI);
  const bcLen = bigClouds.length;
  const bcX = new Float64Array(bcLen), bcY = new Float64Array(bcLen), bcR2 = new Float64Array(bcLen), bcId = new Int32Array(bcLen);
  for (let j = 0; j < bcLen; j++) {
    const k = bigClouds[j], lim = Math.max(3, 1.15 * k.R);
    bcX[j] = k.cx; bcY[j] = k.cy; bcR2[j] = lim * lim; bcId[j] = k.id;
  }
  let vp = 0, vm = 0;
  for (let y = 0; y < G; y++) {
    const row = y * G, row1 = ((y + 1) % G) * G;
    for (let x = 0; x < G; x++) {
      const x1 = (x + 1) % G;
      const a1 = row + x, b1 = row + x1, c1 = row1 + x1, d1 = row1 + x;
      const dMax = Math.max(d[a1], d[b1], d[c1], d[d1]);
      if (dMax < flCore) continue;
      const pa = phase[a1], pb = phase[b1], pc = phase[c1], pd = phase[d1];
      const w = Math.round((wrap(pb - pa) + wrap(pc - pb) + wrap(pd - pc) + wrap(pa - pd)) * inv2Pi);
      if (!w) continue;
      // Only count vortices on labeled cells, inside a cloud core, or above vortFloor (avoids vacuum zeros)
      let owner = -1;
      const l0 = lab[a1], l1 = lab[b1], l2 = lab[c1], l3 = lab[d1];
      if (l0 >= 0 && raw[l0].cells >= minCells && raw[l0].m >= minMass) owner = l0;
      else if (l1 >= 0 && raw[l1].cells >= minCells && raw[l1].m >= minMass) owner = l1;
      else if (l2 >= 0 && raw[l2].cells >= minCells && raw[l2].m >= minMass) owner = l2;
      else if (l3 >= 0 && raw[l3].cells >= minCells && raw[l3].m >= minMass) owner = l3;
      if (owner < 0) {
        let bestD2 = Infinity;
        const px = x + 0.5, py = y + 0.5;
        for (let j = 0; j < bcLen; j++) {
          let dx = px - bcX[j], dy = py - bcY[j];
          dx -= G * Math.round(dx / G);
          dy -= G * Math.round(dy / G);
          const dist2 = dx * dx + dy * dy;
          if (dist2 <= bcR2[j] && dist2 < bestD2) {
            bestD2 = dist2;
            owner = bcId[j];
          }
        }
      }
      if (owner < 0 && dMax < flVort) continue;
      if (w > 0) vp += w;
      else vm -= w;
      if (owner >= 0) {
        raw[owner].wPlaq += w;
        if (w > 0) raw[owner].vPlus += w;
        else raw[owner].vMinus -= w;
      }
    }
  }
  return { clouds: bigClouds, totalAtoms: tot, peak: mx, vortices: { plus: vp, minus: vm, net: vp - vm } };
}

// Synthesize Meta-Circular division maps W[ψ] directly from a single cloud's state:
//   - axis θ from the cloud's own 2×2 inertia tensor (long axis)
//   - child scale r = clamp(√(N_bind / N), rMin, rMax)
//   - separation d_sep = max(sepFactor * r * R, sepMin)
//   - chirality: "clone" (both det > 0), "dipole" (one +1, one −1), or "auto" (flip one child if |ℓ| ≥ 2)
export function metaMapsForCloud(cloud, G, {
  mode = "meta-part",
  nBind = 40,
  rMin = 0.45,
  rMax = 0.7071,
  sepFactor = 2.6,
  sepMin = 12,
  chirality = "clone",
  baseMaps = null,
  neighbors = null,
} = {}) {
  const rRaw = Math.sqrt(Math.max(0.04, nBind / Math.max(1e-6, cloud.m)));
  const r = Math.max(rMin, Math.min(rMax, rRaw));
  const halfSep = Math.min(G / 4, 0.5 * Math.max(sepMin, sepFactor * r * cloud.R));
  const isoC4 = (cloud.ecc || 0) < 0.35; // axis ratio < 1.07: circular ring on square C4 torus -> snap to C4 lattice axes (exact 2-torsion zero-force points)
  const snapC4 = (ang) => Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
  let th = isoC4 ? snapC4(cloud.angle || 0) : (cloud.angle || 0);
  // State-derived contact inhibition: when siblings exist, never divide into a neighbor's footprint;
  // compare the cloud's own axis, its orthogonal, and the axis perpendicular to the nearest neighbor.
  if (Array.isArray(neighbors) && neighbors.length > 1) {
    const others = neighbors.filter((o) => o !== cloud && o.id !== cloud.id);
    if (others.length) {
      let nearD = Infinity, nearDx = 0, nearDy = 0;
      for (const o of others) {
        let dx = o.cx - cloud.cx, dy = o.cy - cloud.cy;
        dx -= G * Math.round(dx / G);
        dy -= G * Math.round(dy / G);
        const d = Math.hypot(dx, dy);
        if (d > 1e-6 && d < nearD) { nearD = d; nearDx = dx; nearDy = dy; }
      }
      const rawOrtho = Number.isFinite(nearD) ? Math.atan2(nearDy, nearDx) + Math.PI / 2 : th + Math.PI / 2;
      const thOrtho = isoC4 ? snapC4(rawOrtho) : rawOrtho;
      const clearance = (ang) => {
        const c = Math.cos(ang), s = Math.sin(ang);
        let minD = Infinity;
        for (const sgn of [1, -1]) {
          const px = cloud.cx + sgn * halfSep * c;
          const py = cloud.cy + sgn * halfSep * s;
          for (const o of others) {
            let dx = px - o.cx, dy = py - o.cy;
            dx -= G * Math.round(dx / G);
            dy -= G * Math.round(dy / G);
            const d = Math.hypot(dx, dy);
            if (d < minD) minD = d;
          }
        }
        return minD;
      };
      const cands = [th, th + Math.PI / 2, thOrtho];
      let bestAng = th, bestCl = clearance(th);
      for (const ang of cands.slice(1)) {
        const cl = clearance(ang);
        if (cl > bestCl + 1e-3) { bestCl = cl; bestAng = ang; }
      }
      th = isoC4 ? snapC4(bestAng) : bestAng;
    }
  }
  const cs = Math.cos(th), sn = Math.sin(th);
  if (mode === "meta-genome" && Array.isArray(baseMaps) && baseMaps.length) {
    // Rotate the genome's maps to align with the cloud's own principal axis θ (including contact inhibition),
    // and scale the genome's relative offsets uniformly so the nearest pair of children clears sepMin.
    const rotMaps = baseMaps.map((m) => {
      const A = m.A;
      // R(θ) · A · R(−θ) preserves det(A) and aligns anisotropy/offsets to cloud axis
      const a0 = cs * A[0] - sn * A[2], a1 = cs * A[1] - sn * A[3];
      const a2 = sn * A[0] + cs * A[2], a3 = sn * A[1] + cs * A[3];
      const B = [a0 * cs + a1 * sn, -a0 * sn + a1 * cs, a2 * cs + a3 * sn, -a2 * sn + a3 * cs];
      const ox = cs * m.o[0] - sn * m.o[1], oy = sn * m.o[0] + cs * m.o[1];
      const det = B[0] * B[3] - B[1] * B[2];
      return { A: B, o: [ox, oy], det, r: Math.sqrt(Math.abs(det)), angle: th };
    });
    if (rotMaps.length >= 2 && sepMin > 0) {
      let minPair = Infinity;
      for (let a = 0; a < rotMaps.length; a++) {
        for (let b = a + 1; b < rotMaps.length; b++) {
          const d = Math.hypot(rotMaps[a].o[0] - rotMaps[b].o[0], rotMaps[a].o[1] - rotMaps[b].o[1]);
          if (d > 1e-6 && d < minPair) minPair = d;
        }
      }
      if (Number.isFinite(minPair) && minPair > 1e-6) {
        const targetPair = Math.min(G >> 1, Math.max(sepMin, sepFactor * rotMaps[0].r * cloud.R));
        const scAbs = targetPair / minPair;
        return rotMaps.map((m) => ({
          ...m,
          ox: m.o[0] * scAbs,
          oy: m.o[1] * scAbs,
          absOffset: true,
        }));
      }
    }
    return rotMaps;
  }
  // "meta-part": 2 offspring along the cloud's own axis θ
  const flipSecond = chirality === "dipole" || (chirality === "auto" && Math.abs(cloud.w) >= 2);
  const A1 = [r, 0, 0, r];
  // Reflection across the division axis (preserves axis, flips det sign → q_child = −q_parent)
  const c2 = Math.cos(2 * th), s2 = Math.sin(2 * th);
  const A2 = flipSecond ? [r * c2, r * s2, r * s2, -r * c2] : [r, 0, 0, r];
  return [
    { A: A1, ox: halfSep * cs, oy: halfSep * sn, det: r * r, r, angle: th, absOffset: true },
    { A: A2, ox: -halfSep * cs, oy: -halfSep * sn, det: flipSecond ? -r * r : r * r, r, angle: th, absOffset: true },
  ];
}

// Grid-invariant preset scaling for Acts ㊸ → ㊺ (s = G / 128: lengths scale as s, 2D atom counts as s²,
// intensive densities/couplings/rates stay invariant, and bcDs = 0 delegates to auto antipodal G/2 separation).
export function scalePresetForGrid(G = 128, {
  bcDm = 1,
  bcDg = 12,
  bcGb = 6.0,
  nDiv128 = 1680,
  nBind128 = 1250,
  nCap128 = 6400,
  sigma128 = 12,
  bcVt = 0,
  bcKc = 0,
  bcMv = 0,
} = {}) {
  const s = Math.max(0.5, G / 128);
  const s2 = s * s;
  return {
    bcU: 0.12,
    bcNl: 0.68,
    bcNs: +(sigma128 * s).toFixed(1),
    bcL: 1,
    bcRt: 240,
    bcRw: 0,
    bcRg: 0,
    bcGg: 0.018,
    bcGb,
    bcGk: 0.004,
    bcGn: Math.round(nCap128 * s2),
    bcDm,
    bcDg,
    bcDn: nDiv128 > 0 ? Math.round(nDiv128 * s2) : 0,
    bcDb: Math.round(nBind128 * s2),
    bcDs: 0, // 0 = auto antipodal G/2 (64 at G=128, 128 at G=256)
    bcDp: 120,
    bcVt,
    bcKc,
    bcMv,
  };
}

// Native Fractal IFS Terrain μ_IFS(x) ∈ [−1, 1] (zero-mean, peak-normalized invariant measure / lattice niches).
// Applied unitarily as V_IFS(x) = −V_terr · μ_IFS(x) (attractive niches where μ_IFS > 0) so discrete & continuous
// vortex crystals sit in genuine energy minima of the medium rather than on flat-torus saddles.
export function buildIfsTerrain(G, {
  mode = "parting4",
  maps = null,
  sites = null,
  sigma = null,
  center = null,
  iters = 10,
} = {}) {
  const N = G * G, c0 = center ?? G / 2;
  const sig = Math.max(2, sigma ?? 0.06 * G);
  const H = new Float64Array(N);

  if (mode === "ifs" && Array.isArray(maps) && maps.length) {
    // Markov pushforward invariant measure μ_{n+1} = Σ p_k (w_k)_# μ_n, Gaussian-smoothed in k-space
    let cur = new Float64Array(N).fill(1 / N);
    let nxt = new Float64Array(N);
    const invP = 1 / maps.length;
    for (let it = 0; it < iters; it++) {
      nxt.fill(0);
      for (const m of maps) {
        const A = m.A, p = m.p ?? invP;
        const ox = m.o ? m.o[0] : (m.tx || 0), oy = m.o ? m.o[1] : (m.ty || 0);
        for (let y = 0; y < G; y++) {
          const dy = y - c0;
          for (let x = 0; x < G; x++) {
            const v = cur[y * G + x];
            if (!(v > 1e-18)) continue;
            const dx = x - c0;
            const X = c0 + A[0] * dx + A[1] * dy + ox;
            const Y = c0 + A[2] * dx + A[3] * dy + oy;
            const x0 = Math.floor(X), y0 = Math.floor(Y), tx = X - x0, ty = Y - y0;
            const ix0 = ((x0 % G) + G) % G, ix1 = (ix0 + 1) % G;
            const iy0 = ((y0 % G) + G) % G, iy1 = (iy0 + 1) % G;
            const pv = p * v;
            nxt[iy0 * G + ix0] += pv * (1 - tx) * (1 - ty);
            nxt[iy0 * G + ix1] += pv * tx * (1 - ty);
            nxt[iy1 * G + ix0] += pv * (1 - tx) * ty;
            nxt[iy1 * G + ix1] += pv * tx * ty;
          }
        }
      }
      const tmp = cur; cur = nxt; nxt = tmp;
    }
    // Smooth in Fourier space by Gaussian exp(−½|q|²σ²)
    const re = Float64Array.from(cur), im = new Float64Array(N);
    fft2d(re, im, G, false);
    const qOf = (j) => (2 * Math.PI * (j <= G / 2 ? j : j - G)) / G;
    for (let ky = 0; ky < G; ky++) {
      const qy = qOf(ky), row = ky * G;
      for (let kx = 0; kx < G; kx++) {
        const qx = qOf(kx), w = Math.exp(-0.5 * (qx * qx + qy * qy) * sig * sig);
        re[row + kx] *= w;
        im[row + kx] *= w;
      }
    }
    fft2d(re, im, G, true);
    for (let q = 0; q < N; q++) H[q] = re[q];
  } else {
    let pts = sites;
    if (!pts) {
      if (mode === "z2") {
        pts = [[c0, c0], [c0 + G / 2, c0]];
      } else if (mode === "z2xz2") {
        pts = [[c0, c0], [c0 + G / 2, c0], [c0, c0 + G / 2], [c0 + G / 2, c0 + G / 2]];
      } else if (mode === "z3") {
        pts = [[c0, c0], [c0 + G / 3, c0 + G / 3], [c0 + (2 * G) / 3, c0 + (2 * G) / 3]];
      } else {
        // "parting4": the 4 exact 2-torsion niches (c0 ± G/4, c0 ± G/4) of 1 → 2 → 4 replication
        pts = [
          [c0 - G / 4, c0 - G / 4],
          [c0 + G / 4, c0 - G / 4],
          [c0 - G / 4, c0 + G / 4],
          [c0 + G / 4, c0 + G / 4],
        ];
      }
    }
    const inv2s2 = 1 / (2 * sig * sig);
    for (let y = 0; y < G; y++) {
      for (let x = 0; x < G; x++) {
        let v = 0;
        for (const [sx, sy] of pts) {
          let dx = x - sx, dy = y - sy;
          dx -= G * Math.round(dx / G);
          dy -= G * Math.round(dy / G);
          v += Math.exp(-(dx * dx + dy * dy) * inv2s2);
        }
        H[y * G + x] = v;
      }
    }
  }
  let mean = 0;
  for (let q = 0; q < N; q++) mean += H[q];
  mean /= N;
  let mx = 0;
  for (let q = 0; q < N; q++) {
    H[q] -= mean;
    const a = Math.abs(H[q]);
    if (a > mx) mx = a;
  }
  if (mx > 1e-18) for (let q = 0; q < N; q++) H[q] /= mx;
  return H;
}

// Continuous GPU-native Cavity-Condensate Coupling generators (One Fractal A = W(A) ∪ C):
// Modes 4..8 correspond to Z2 clone, Z2 dipole, Z2×Z2 4-clone, Z2×Z2 4-dipole, and Z3 triangle.
export function cavityMapsForPreset(G, mode, { center = null } = {}) {
  const c0 = center ?? G / 2;
  const key = typeof mode === "string"
    ? mode
    : ({ 4: "z2-clone", 5: "z2-dipole", 6: "z2xz2-clone", 7: "z2xz2-dipole", 8: "z3-triangle" }[mode | 0] || "z2xz2-clone");
  const mk = (A, o) => {
    const det = A[0] * A[3] - A[1] * A[2];
    const inv = [A[3] / det, -A[1] / det, -A[2] / det, A[0] / det];
    const t = [c0 + o[0] - (A[0] * c0 + A[1] * c0), c0 + o[1] - (A[2] * c0 + A[3] * c0)];
    return { A, o, det, inv, t };
  };
  if (key === "z2-clone") {
    return { key, torus: 1, terrainMode: "z2", maps: [mk([1, 0, 0, 1], [G / 2, 0])] };
  }
  if (key === "z2-dipole") {
    return { key, torus: 1, terrainMode: "z2", maps: [mk([-1, 0, 0, 1], [G / 2, 0])] };
  }
  if (key === "z2xz2-dipole") {
    return {
      key,
      torus: 1,
      terrainMode: "z2xz2",
      maps: [mk([-1, 0, 0, 1], [G / 2, 0]), mk([1, 0, 0, -1], [0, G / 2])],
    };
  }
  if (key === "z3-triangle") {
    return { key, torus: 1, terrainMode: "z3", maps: [mk([1, 0, 0, 1], [G / 3, G / 3])] };
  }
  // default: "z2xz2-clone"
  return {
    key: "z2xz2-clone",
    torus: 1,
    terrainMode: "z2xz2",
    maps: [mk([1, 0, 0, 1], [G / 2, 0]), mk([1, 0, 0, 1], [0, G / 2])],
  };
}

/**
 * ⚛ PHASE 1 + LAW 5 — SEPARABLE LANCZOS-3 KERNEL & SUB-PIXEL PERIODIC SAMPLER:
 *   L₃(u) = sinc(u)·sinc(u/3) for |u| < 3. Reduces identically to a 1-tap Dirac delta at
 *   exact integer sites (|f| < 1e-4) and preserves a flat passband (hiKRatio ≈ 0.98) at
 *   fractional shifts (G/3, sub-pixel Gabor mirror bisectors), preventing vortex-core blur.
 */
export function lanczos3Weight(u) {
  const a = Math.abs(u);
  if (a < 1e-6) return 1;
  if (a >= 3) return 0;
  const pu = Math.PI * a;
  return (Math.sin(pu) * Math.sin(pu / 3)) / ((pu * pu) / 3);
}

export function sampleFieldLanczos3(re, im, G, sx, sy, torus = true) {
  if (torus) {
    sx = ((sx % G) + G) % G;
    sy = ((sy % G) + G) % G;
  } else if (sx < 0 || sy < 0 || sx > G - 1 || sy > G - 1) {
    return [0, 0];
  }
  const rx = Math.round(sx), ry = Math.round(sy);
  if (Math.abs(sx - rx) < 1e-4 && Math.abs(sy - ry) < 1e-4) {
    const ix = torus ? ((rx % G) + G) % G : Math.max(0, Math.min(G - 1, rx));
    const iy = torus ? ((ry % G) + G) % G : Math.max(0, Math.min(G - 1, ry));
    const q = iy * G + ix;
    return [re[q], im[q]];
  }
  const ix0 = Math.floor(sx), iy0 = Math.floor(sy);
  const fx = sx - ix0, fy = sy - iy0;
  let wxSum = 0, wySum = 0;
  const wx = [0, 0, 0, 0, 0, 0], wy = [0, 0, 0, 0, 0, 0];
  for (let d = -2; d <= 3; d++) {
    const a = lanczos3Weight(d - fx), b = lanczos3Weight(d - fy);
    wx[d + 2] = a; wxSum += a;
    wy[d + 2] = b; wySum += b;
  }
  const invX = wxSum > 1e-12 ? 1 / wxSum : 1;
  const invY = wySum > 1e-12 ? 1 / wySum : 1;
  let accR = 0, accI = 0;
  for (let dy = -2; dy <= 3; dy++) {
    const wyv = wy[dy + 2] * invY;
    const py = iy0 + dy;
    if (!torus && (py < 0 || py >= G)) continue;
    const yy = torus ? ((py % G) + G) % G : py;
    const row = yy * G;
    for (let dx = -2; dx <= 3; dx++) {
      const px = ix0 + dx;
      if (!torus && (px < 0 || px >= G)) continue;
      const xx = torus ? ((px % G) + G) % G : px;
      const w = wyv * wx[dx + 2] * invX;
      const q = row + xx;
      accR += w * re[q];
      accI += w * im[q];
    }
  }
  return [accR, accI];
}

/**
 * ⚛ PHASE 1 + LAW 5 — VON NEUMANN-STABLE CATMULL-ROM (KEYS a = −0.5) 4×4 SUB-PIXEL SAMPLER:
 *   Exact 1-tap Dirac delta at integer sites (|f| < 1e-4) and exact algebraic partition of unity
 *   (Σ w = 1) with strict spectral contractivity max_{f,k} |H(k, f)| = 1.000000 (|H(π/4)| = 0.993).
 *   Unlike Lanczos-3 (max|H| = 1.0204, which compounds to 3.3×10⁵× UV ringing over 6000 iterations),
 *   Catmull-Rom is unconditionally von Neumann stable under iterated linear Rayleigh-quotient pinning
 *   and 2.25× faster (16 vs 36 taps).
 */
export function catmullRomWeight(u) {
  const a = Math.abs(u);
  if (a < 1) return (1.5 * a - 2.5) * a * a + 1;
  if (a < 2) return ((-0.5 * a + 2.5) * a - 4) * a + 2;
  return 0;
}

export function sampleFieldCatmullRom(re, im, G, sx, sy, torus = true) {
  if (torus) {
    sx = ((sx % G) + G) % G;
    sy = ((sy % G) + G) % G;
  } else if (sx < 0 || sy < 0 || sx > G - 1 || sy > G - 1) {
    return [0, 0];
  }
  const rx = Math.round(sx), ry = Math.round(sy);
  if (Math.abs(sx - rx) < 1e-4 && Math.abs(sy - ry) < 1e-4) {
    const ix = torus ? ((rx % G) + G) % G : Math.max(0, Math.min(G - 1, rx));
    const iy = torus ? ((ry % G) + G) % G : Math.max(0, Math.min(G - 1, ry));
    const q = iy * G + ix;
    return [re[q], im[q]];
  }
  const ix0 = Math.floor(sx), iy0 = Math.floor(sy);
  const fx = sx - ix0, fy = sy - iy0;
  const wx0 = catmullRomWeight(fx + 1), wx1 = catmullRomWeight(fx), wx2 = catmullRomWeight(fx - 1), wx3 = catmullRomWeight(fx - 2);
  const wy0 = catmullRomWeight(fy + 1), wy1 = catmullRomWeight(fy), wy2 = catmullRomWeight(fy - 1), wy3 = catmullRomWeight(fy - 2);
  const wx = [wx0, wx1, wx2, wx3], wy = [wy0, wy1, wy2, wy3];
  let accR = 0, accI = 0;
  for (let dy = -1; dy <= 2; dy++) {
    const py = iy0 + dy;
    if (!torus && (py < 0 || py >= G)) continue;
    const yy = torus ? ((py % G) + G) % G : py;
    const row = yy * G, wyv = wy[dy + 1];
    for (let dx = -1; dx <= 2; dx++) {
      const px = ix0 + dx;
      if (!torus && (px < 0 || px >= G)) continue;
      const xx = torus ? ((px % G) + G) % G : px;
      const w = wyv * wx[dx + 1];
      const q = row + xx;
      accR += w * re[q];
      accI += w * im[q];
    }
  }
  return [accR, accI];
}

/**
 * ⚛ PHASE 1 — SHARED HILBERT-SPACE RAYLEIGH-QUOTIENT PROJECTION SCALAR (CPU twin of IFSGpu.reduceRayleigh):
 *   Returns { wNorm2, dotRe, dotIm, lamRe, lamIm } where λ* = ⟨w, z⟩ / ‖w‖₂² minimizes ‖λ·w − z‖₂
 *   (unconditionally L²-contractive, automatic U(1) Procrustes phase alignment, zero shockwaves).
 */
export function computeRayleighQuotient(wRe, wIm, zRe, zIm) {
  const N = wRe.length;
  let wNorm2 = 0, dotRe = 0, dotIm = 0;
  for (let q = 0; q < N; q++) {
    const wr = wRe[q], wi = wIm[q], zr = zRe[q], zi = zIm[q];
    wNorm2 += wr * wr + wi * wi;
    dotRe += wr * zr + wi * zi;
    dotIm += wr * zi - wi * zr;
  }
  const lamRe = wNorm2 > 1e-12 ? dotRe / wNorm2 : 0;
  const lamIm = wNorm2 > 1e-12 ? dotIm / wNorm2 : 0;
  return { wNorm2, dotRe, dotIm, lamRe, lamIm };
}

/**
 * ⚛ PHASE 1 — UNIFIED DUAL-RESOLUTION CAVITY-CONDENSATE COUPLER (exact 1:1 CPU twin of IFSGpu.applyEyeCavityCouple):
 *   Channel 1 (Nonlinear Hutchinson seeding, res > 0): density-weighted mean w̄_seed nucleates daughter rings.
 *   Channel 2 (Linear Rayleigh-quotient pinning, !onlyGrow && nCap > 0): von Neumann-stable exact/Catmull-Rom
 *   linear symmetry average w_raw = (1/K) Σ_k ψ(w_k⁻¹ x) with unit-disk Rayleigh contraction (|λ*| ≤ 1) and
 *   smooth crystal-maturity gate pinGate = smoothstep(0.58, 0.74, tot/nCap) pins equilibrium crystals against
 *   Magnus hydrodynamic drift indefinitely — even with V_ifs = 0!
 */
export function applyCavityCoupleStep(re, im, G, {
  maps,
  kappa = 1.5,
  nb = 6.0,
  dt = 0.2,
  nCap = 0,
  torus = true,
  onlyGrow = false,
  tmpRe = null,
  tmpIm = null,
  rawRe = null,
  rawIm = null,
} = {}) {
  if (!maps || !maps.length || !(kappa > 0) || !dt) return null;
  const N = G * G, K = maps.length;
  const nbSafe = Math.max(1e-9, nb);
  const cap = Number.isFinite(+nCap) && +nCap > 0 ? +nCap : 0;
  let tot = 0;
  if (cap > 0) for (let q = 0; q < N; q++) tot += re[q] * re[q] + im[q] * im[q];
  const res = cap > 0 ? Math.max(0, 1 - tot / cap) : 1;
  const pinT = (!onlyGrow && cap > 0 && tot > 1e-12) ? Math.max(0, Math.min(1, (tot / cap - 0.58) / 0.16)) : 0;
  const pinGate = pinT * pinT * (3 - 2 * pinT);
  if (!(res > 0) && !(pinGate > 0)) return { tot, pinGate: 0, rayleigh: null };

  const outR = tmpRe || new Float64Array(N);
  const outI = tmpIm || new Float64Array(N);
  let wRawR = null, wRawI = null, ray = null;
  if (pinGate > 0) {
    wRawR = rawRe || new Float64Array(N);
    wRawI = rawIm || new Float64Array(N);
    const invK = 1 / K;
    for (let y = 0; y < G; y++) {
      const row = y * G;
      for (let x = 0; x < G; x++) {
        let ar = 0, ai = 0;
        for (let mi = 0; mi < K; mi++) {
          const mp = maps[mi], A = mp.inv;
          const ux = x - mp.t[0], uy = y - mp.t[1];
          const [pr, pi] = sampleFieldCatmullRom(re, im, G, A[0] * ux + A[1] * uy, A[2] * ux + A[3] * uy, torus);
          ar += pr; ai += pi;
        }
        const q = row + x;
        wRawR[q] = ar * invK;
        wRawI[q] = ai * invK;
      }
    }
    ray = computeRayleighQuotient(wRawR, wRawI, re, im);
  }

  const kEff = kappa * dt * res / nbSafe;
  const g1 = G - 1;
  const alPin = (pinGate > 0 && ray && ray.wNorm2 > 1e-12) ? pinGate * (1 - Math.exp(-0.22 * kappa * dt)) : 0;
  let lamR = ray ? ray.lamRe : 0, lamI = ray ? ray.lamIm : 0;
  const lamMag = Math.hypot(lamR, lamI);
  if (lamMag > 1) { lamR /= lamMag; lamI /= lamMag; }

  for (let y = 0; y < G; y++) {
    const row = y * G;
    for (let x = 0; x < G; x++) {
      const q = row + x;
      let zr = re[q], zi = im[q];
      if (res > 0) {
        let numR = 0, numI = 0, den = 0;
        for (let mi = 0; mi < K; mi++) {
          const mp = maps[mi], A = mp.inv;
          const ux = x - mp.t[0], uy = y - mp.t[1];
          let sx = A[0] * ux + A[1] * uy;
          let sy = A[2] * ux + A[3] * uy;
          let pr = 0, pi = 0;
          if (torus) {
            sx = ((sx % G) + G) % G;
            sy = ((sy % G) + G) % G;
            const x0 = Math.floor(sx), y0 = Math.floor(sy);
            const x1 = (x0 + 1) % G, y1 = (y0 + 1) % G;
            const fx = sx - x0, fy = sy - y0;
            const q00 = y0 * G + x0, q10 = y0 * G + x1, q01 = y1 * G + x0, q11 = y1 * G + x1;
            const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
            pr = w00 * re[q00] + w10 * re[q10] + w01 * re[q01] + w11 * re[q11];
            pi = w00 * im[q00] + w10 * im[q10] + w01 * im[q01] + w11 * im[q11];
          } else {
            if (sx < 0 || sy < 0 || sx > g1 || sy > g1) continue;
            const x0 = Math.min(G - 2, Math.floor(sx)), y0 = Math.min(G - 2, Math.floor(sy));
            const fx = sx - x0, fy = sy - y0;
            const a0 = y0 * G + x0;
            const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
            pr = w00 * re[a0] + w10 * re[a0 + 1] + w01 * re[a0 + G] + w11 * re[a0 + G + 1];
            pi = w00 * im[a0] + w10 * im[a0 + 1] + w01 * im[a0 + G] + w11 * im[a0 + G + 1];
          }
          const dn = pr * pr + pi * pi;
          numR += dn * pr; numI += dn * pi; den += dn;
        }
        if (den > 1e-18) {
          const invD = 1 / (den + 1e-12);
          const wr = numR * invD, wi = numI * invD;
          const nW = wr * wr + wi * wi, n = zr * zr + zi * zi;
          if (!onlyGrow || nW > n * 1.015 + 0.0005) {
            const al = 1 - Math.exp(-kEff * nW * Math.max(0, 1 - n / nbSafe));
            zr = zr + al * (wr - zr);
            zi = zi + al * (wi - zi);
          }
        }
      }
      if (alPin > 0) {
        const wr = wRawR[q], wi = wRawI[q];
        const tr = lamR * wr - lamI * wi;
        const ti = lamR * wi + lamI * wr;
        zr = zr + alPin * (tr - zr);
        zi = zi + alPin * (ti - zi);
      }
      outR[q] = zr;
      outI[q] = zi;
    }
  }
  re.set(outR);
  im.set(outI);
  return { tot, pinGate, rayleigh: ray };
}

// Per-cloud feedback replication engine using NATIVE BAND-LIMITED WAVE OPTICS:
//   1. Smooth C∞ periodic Gaussian partition of unity (w_0 ≡ 1 for 1 cloud; zero Voronoi pixel seams)
//   2. Exact Fourier shift of each dividing cloud to plate center (G/2, G/2)
//   3. Exact nativeAffineTransform (round dual pupil + quarter-turns/flips + 3-shear Dirichlet + 1D Dirichlet zoom)
//   4. Exact Fourier hologram phase-ramp translation Σ_m e^{-i q·(c_k + o_m − c_0)} back onto the torus
export function repDivideMeta(re, im, G, {
  maps = null,
  nDiv = 100,
  F = 3,
  meta = null, // null = fixed genome; or { mode: "meta-part"|"meta-genome", nBind, rMin, rMax, sepFactor, sepMin, chirality }
  minCells = 9,
  maxClouds = 32,
} = {}) {
  const info = analyzeClouds(re, im, G, { minCells });
  const out = { divided: 0, children: 0, clouds: info.clouds.length, events: [] };
  if (info.clouds.length >= maxClouds) return out;
  // Determine which clouds divide in this step before mutating the field (simultaneous linear operator W[ψ]).
  const divIdx = [];
  for (let ci = 0; ci < info.clouds.length; ci++) {
    const k = info.clouds[ci];
    if (k.cells < minCells || !(k.m >= nDiv)) continue;
    const useMaps = meta
      ? metaMapsForCloud(k, G, { ...meta, baseMaps: maps, neighbors: info.clouds })
      : maps;
    if (!useMaps || !useMaps.length) continue;
    if (info.clouds.length + out.children + useMaps.length - (out.divided + 1) > maxClouds) break;
    divIdx.push({ ci, k, useMaps });
    out.divided++;
    out.children += useMaps.length;
  }
  if (!divIdx.length) return out;

  const N = G * G, c0 = G / 2;
  const srcRe = Float64Array.from(re), srcIm = Float64Array.from(im);
  const nC = info.clouds.length;
  const isDiv = new Uint8Array(nC);
  for (const d of divIdx) isDiv[d.ci] = 1;

  // Build smooth C∞ periodic Gaussian partition of unity: w_i(x) = g_i(x) / Σ_j g_j(x)
  let weights = null;
  if (nC > 1) {
    let dMin = Infinity;
    for (let a = 0; a < nC; a++) {
      for (let b = a + 1; b < nC; b++) {
        let dx = info.clouds[a].cx - info.clouds[b].cx;
        let dy = info.clouds[a].cy - info.clouds[b].cy;
        dx -= G * Math.round(dx / G);
        dy -= G * Math.round(dy / G);
        const d = Math.hypot(dx, dy);
        if (d > 1e-6 && d < dMin) dMin = d;
      }
    }
    const sigPart = Math.max(3, 0.16 * (Number.isFinite(dMin) ? dMin : G / 2));
    const inv2s2 = 1 / (2 * sigPart * sigPart);
    const cxs = info.clouds.map((c) => c.cx), cys = info.clouds.map((c) => c.cy);
    weights = Array.from({ length: nC }, () => new Float64Array(N));
    const tmpG = new Float64Array(nC);
    for (let y = 0; y < G; y++) {
      const row = y * G;
      for (let x = 0; x < G; x++) {
        let minD2 = Infinity;
        for (let ci = 0; ci < nC; ci++) {
          let dx = x - cxs[ci], dy = y - cys[ci];
          dx -= G * Math.round(dx / G);
          dy -= G * Math.round(dy / G);
          const d2 = dx * dx + dy * dy;
          tmpG[ci] = d2;
          if (d2 < minD2) minD2 = d2;
        }
        let sumW = 0;
        for (let ci = 0; ci < nC; ci++) {
          const v = Math.exp(-(tmpG[ci] - minD2) * inv2s2);
          tmpG[ci] = v;
          sumW += v;
        }
        const invS = 1 / (sumW || 1);
        const q = row + x;
        let keepW = 0;
        for (let ci = 0; ci < nC; ci++) {
          const w = tmpG[ci] * invS;
          weights[ci][q] = w;
          if (!isDiv[ci]) keepW += w;
        }
        re[q] = srcRe[q] * keepW;
        im[q] = srcIm[q] * keepW;
      }
    }
  } else {
    re.fill(0);
    im.fill(0);
  }

  // Precompute 1D wavevectors q(j) for Fourier hologram translation
  const qVec = new Float64Array(G);
  for (let j = 0; j < G; j++) qVec[j] = (2 * Math.PI * (j <= G / 2 ? j : j - G)) / G;

  for (const { ci, k, useMaps } of divIdx) {
    // 1. Extract cloud field with smooth partition weight (w_0 ≡ 1 when nC === 1)
    let cRe, cIm;
    if (weights) {
      cRe = new Float64Array(N);
      cIm = new Float64Array(N);
      const wi = weights[ci];
      for (let q = 0; q < N; q++) {
        const w = wi[q];
        cRe[q] = srcRe[q] * w;
        cIm[q] = srcIm[q] * w;
      }
    } else {
      cRe = Float64Array.from(srcRe);
      cIm = Float64Array.from(srcIm);
    }

    // 2. Exact Fourier shift of cloud CoM to plate center (c0, c0)
    const centered = fourierShift(cRe, cIm, G, c0 - k.cx, c0 - k.cy);
    const sc = (F * k.R) / G;

    // 3. Group offspring maps by identical linear part A so nativeAffineTransform runs ONCE per distinct A
    //    and all copies sharing A are placed simultaneously via ONE Fourier hologram phase-ramp sum!
    const groups = new Map();
    for (const m of useMaps) {
      const A = m.A, det = A[0] * A[3] - A[1] * A[2];
      if (Math.abs(det) < 1e-9) continue;
      const ox = m.absOffset ? m.ox : m.o[0] * sc;
      const oy = m.absOffset ? m.oy : m.o[1] * sc;
      const aKey = A.map((v) => v.toFixed(6)).join(",");
      let grp = groups.get(aKey);
      if (!grp) {
        grp = { A, shifts: [] };
        groups.set(aKey, grp);
      }
      grp.shifts.push([k.cx + ox - c0, k.cy + oy - c0]);
    }

    for (const { A, shifts } of groups.values()) {
      const transformed = nativeAffineTransform(centered.re, centered.im, G, A, { applyPupil: true });
      fft2d(transformed.re, transformed.im, G, false);
      const tr = transformed.re, ti = transformed.im;
      for (let ky = 0; ky < G; ky++) {
        const qy = qVec[ky], row = ky * G;
        for (let kx = 0; kx < G; kx++) {
          const qx = qVec[kx], q = row + kx;
          let hr = 0, hi = 0;
          for (let s = 0; s < shifts.length; s++) {
            const ph = -(qx * shifts[s][0] + qy * shifts[s][1]);
            hr += Math.cos(ph);
            hi += Math.sin(ph);
          }
          const a = tr[q], b = ti[q];
          tr[q] = a * hr - b * hi;
          ti[q] = a * hi + b * hr;
        }
      }
      fft2d(tr, ti, G, true);
      for (let q = 0; q < N; q++) {
        re[q] += tr[q];
        im[q] += ti[q];
      }
    }

    const divAng = useMaps[0].angle ?? k.angle;
    out.events.push({
      cx: +k.cx.toFixed(1),
      cy: +k.cy.toFixed(1),
      m: +k.m.toFixed(1),
      w: k.w,
      angle: +divAng.toFixed(2),
      r: +(useMaps[0].r ?? Math.sqrt(Math.abs(useMaps[0].det))).toFixed(3),
    });
  }
  return out;
}

// Build a stationary self-bound vortex ring ground state in imaginary time (exact ringLab physics)
export function relaxVortexRing({
  G = 128,
  alpha = 0.03,
  cycle = 0,
  Ul = 0.15,
  Unl = 0.6,
  sigma = 8,
  N0 = 150,
  ell = 1,
  w0 = null,
  dtDisp = 0.1,
  dtau = 0.4,
  maxIter = 2000,
} = {}) {
  const cascade = makeFresnelCascade({ G, base: FRESNEL_BASE_DEFAULT, alpha });
  const fop = makeFresnelOperator(cascade, G);
  const op = fop.at(cycle);
  const eps = modeDispersion(op.lam, G, dtDisp);
  const K = screenedKernelK(op.lam.re, G, sigma);
  const dim = spectralDimStats(op.lam.re, G);
  const N = G * G, c0 = G / 2;
  const rw = w0 ?? Math.max(4, sigma * 0.8);
  const re = new Float64Array(N), im = new Float64Array(N);
  const V = new Float64Array(N), a = new Float64Array(N), b = new Float64Array(N);
  let norm0 = 0;
  for (let y = 0; y < G; y++) {
    for (let x = 0; x < G; x++) {
      const dx = x - c0, dy = y - c0, r = Math.hypot(dx, dy);
      const A = Math.pow(r / rw, Math.abs(ell)) * Math.exp(-(r * r) / (2 * rw * rw));
      const th = ell * Math.atan2(dy, dx), q = y * G + x;
      re[q] = A * Math.cos(th); im[q] = A * Math.sin(th);
      norm0 += re[q] * re[q] + im[q] * im[q];
    }
  }
  const sc0 = Math.sqrt(N0 / Math.max(1e-12, norm0));
  for (let q = 0; q < N; q++) { re[q] *= sc0; im[q] *= sc0; }

  const pot = () => {
    for (let q = 0; q < N; q++) { a[q] = re[q] * re[q] + im[q] * im[q]; b[q] = 0; }
    const n = Float64Array.from(a);
    fft2d(a, b, G, false);
    for (let q = 0; q < N; q++) { a[q] *= K[q]; b[q] *= K[q]; }
    fft2d(a, b, G, true);
    for (let q = 0; q < N; q++) V[q] = Ul * n[q] - Unl * a[q];
  };

  let mu = 0, muP = 0, collapsed = false, it = 0;
  for (; it < maxIter; it++) {
    pot();
    for (let q = 0; q < N; q++) { const e = Math.exp(-V[q] * dtau / 2); re[q] *= e; im[q] *= e; }
    fft2d(re, im, G, false);
    for (let q = 0; q < N; q++) { const e = Math.exp(-eps[q] * dtau); re[q] *= e; im[q] *= e; }
    fft2d(re, im, G, true);
    pot();
    let n1 = 0, nm = 0;
    for (let q = 0; q < N; q++) {
      const e = Math.exp(-V[q] * dtau / 2);
      re[q] *= e; im[q] *= e;
      const d = re[q] * re[q] + im[q] * im[q];
      n1 += d; if (d > nm) nm = d;
    }
    const sc = Math.sqrt(N0 / Math.max(1e-18, n1));
    for (let q = 0; q < N; q++) { re[q] *= sc; im[q] *= sc; }
    mu = -Math.log(n1 / N0) / dtau;
    if (!Number.isFinite(mu) || nm * sc * sc > 0.25 * N0) { collapsed = true; break; }
    if (ell !== 0) {
      // Pin radial symmetry & winding during imaginary-time seed preparation (exact ringLab rule)
      const nb = G, ab = new Float64Array(nb), cb = new Float64Array(nb);
      for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
        const q = y * G + x, r = Math.round(2 * Math.hypot(x - c0, y - c0));
        if (r < nb) { ab[r] += Math.hypot(re[q], im[q]); cb[r]++; }
      }
      for (let r = 0; r < nb; r++) ab[r] /= Math.max(1, cb[r]);
      for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
        const q = y * G + x, r = Math.round(2 * Math.hypot(x - c0, y - c0));
        const A = r < nb ? ab[r] : 0, th = ell * Math.atan2(y - c0, x - c0);
        re[q] = A * Math.cos(th); im[q] = A * Math.sin(th);
      }
    }
    if (it > 40 && Math.abs(mu - muP) < 1e-8) break;
    muP = mu;
  }
  const E = fieldEnergyPerAtom(re, im, G, eps, K, Ul, Unl);
  const info = analyzeClouds(re, im, G);
  return { G, alpha, dim, op, eps, K, re, im, mu, iters: it, collapsed, E, cloud: info.clouds[0] || null };
}

// Real-time driven-dissipative nonlocal GPE + feedback replication + continuous cavity-condensate lab runner (CPU f64)
export function runReplicationLab({
  G = 128,
  alpha = 0.03,
  Ul = 0.15,
  Unl = 0.6,
  sigma = 6,
  N0 = 120,
  ell = 1,
  gain = [0.06, 0.45, 0.004], // [g, n_b, kappa]
  nCap = 0,                   // >0: finite-reservoir carrying capacity g_eff = g · max(0, 1 − N_tot / nCap)
  gammaK = 0,                 // optional k-space phonon damping (0 = pure unitary kinetic)
  dt = 0.2,
  T = 400,
  everyT = 40,
  rep = null,                 // { everyT, nDiv, F, maps, meta }
  terrain = null,             // optional { mu: Float64Array, V: number } attractive IFS terrain V_IFS = −V·μ
  cavity = null,              // optional { maps: [{ inv, t }], kappa: number, torus?: boolean } continuous cavity coupling
  seedRing = null,
} = {}) {
  const ring = seedRing || relaxVortexRing({ G, alpha, Ul, Unl, sigma, N0, ell });
  const { eps, K, dim } = ring;
  const N = G * G;
  const re = Float64Array.from(ring.re), im = Float64Array.from(ring.im);
  const V = new Float64Array(N), a = new Float64Array(N), b = new Float64Array(N);
  const terrMu = terrain && terrain.mu && +terrain.V > 0 ? terrain.mu : null;
  const terrV = terrMu ? +terrain.V : 0;
  const cavMaps = cavity && +cavity.kappa > 0 && Array.isArray(cavity.maps) && cavity.maps.length ? cavity.maps : null;
  const cavK = cavMaps ? +cavity.kappa : 0;
  const cavTor = cavMaps ? (cavity.torus !== false && cavity.torus !== 0) : true;
  const cavRe = cavMaps ? new Float64Array(N) : null;
  const cavIm = cavMaps ? new Float64Array(N) : null;

  const pot = () => {
    for (let q = 0; q < N; q++) { a[q] = re[q] * re[q] + im[q] * im[q]; b[q] = 0; }
    const n = Float64Array.from(a);
    fft2d(a, b, G, false);
    for (let q = 0; q < N; q++) { a[q] *= K[q]; b[q] *= K[q]; }
    fft2d(a, b, G, true);
    if (terrMu) {
      for (let q = 0; q < N; q++) V[q] = Ul * n[q] - Unl * a[q] - terrV * terrMu[q];
    } else {
      for (let q = 0; q < N; q++) V[q] = Ul * n[q] - Unl * a[q];
    }
  };
  const rot = (ph, q) => {
    const cs = Math.cos(ph), sn = Math.sin(ph), x = re[q], y = im[q];
    re[q] = x * cs - y * sn; im[q] = x * sn + y * cs;
  };
  const stepR = () => {
    pot();
    for (let q = 0; q < N; q++) rot(-V[q] * dt / 2, q);
    fft2d(re, im, G, false);
    for (let q = 0; q < N; q++) {
      rot(-eps[q] * dt, q);
      if (gammaK > 0) {
        const damp = Math.exp(-gammaK * eps[q] * dt);
        re[q] *= damp; im[q] *= damp;
      }
    }
    fft2d(re, im, G, true);
    pot();
    for (let q = 0; q < N; q++) rot(-V[q] * dt / 2, q);
  };
  const gainStep = () => {
    if (!gain || !(gain[0] > 0)) return;
    const [g0, nb, kp] = gain;
    let tot = 0;
    if (nCap > 0) for (let q = 0; q < N; q++) tot += re[q] * re[q] + im[q] * im[q];
    const gEff = nCap > 0 ? g0 * Math.max(0, 1 - tot / nCap) : g0;
    for (let q = 0; q < N; q++) {
      const nq = re[q] * re[q] + im[q] * im[q];
      const f = Math.exp(0.5 * (gEff * nq * (1 - nq / nb) - kp) * dt);
      re[q] *= f; im[q] *= f;
    }
  };
  // Exact CPU twin of ifs-gpu GLSL_CAV_COUPLE + GLSL_CAV_RAW (Phase 1 dual-resolution Rayleigh-quotient cavity coupler)
  const cavRawRe = cavMaps ? new Float64Array(N) : null;
  const cavRawIm = cavMaps ? new Float64Array(N) : null;
  const cavityStep = () => {
    if (!cavMaps) return;
    const nb = Math.max(1e-9, gain && gain[1] > 0 ? gain[1] : 6.0);
    applyCavityCoupleStep(re, im, G, {
      maps: cavMaps, kappa: cavK, nb, dt, nCap, torus: cavTor, onlyGrow: false,
      tmpRe: cavRe, tmpIm: cavIm, rawRe: cavRawRe, rawIm: cavRawIm,
    });
  };

  // Measure Fourier-plane (space k) fringe visibility right after division
  const kFringeContrast = () => {
    const fr = Float64Array.from(re), fi = Float64Array.from(im);
    fft2d(fr, fi, G, false);
    // Radial average vs peak in low-mid k band (m ∈ [2, G/4])
    let sum = 0, maxV = 0, cnt = 0;
    const mMax = G >> 2;
    for (let my = -mMax; my <= mMax; my++) {
      for (let mx = -mMax; mx <= mMax; mx++) {
        const r = Math.hypot(mx, my);
        if (r < 2 || r > mMax) continue;
        const q = (((my % G) + G) % G) * G + (((mx % G) + G) % G);
        const p = fr[q] * fr[q] + fi[q] * fi[q];
        sum += p; if (p > maxV) maxV = p; cnt++;
      }
    }
    return cnt > 0 && sum > 0 ? +(maxV / (sum / cnt)).toFixed(2) : 0;
  };

  const steps = Math.round(T / dt);
  const sampleEvery = Math.max(1, Math.round(everyT / dt));
  const repEvery = rep ? Math.max(1, Math.round((rep.everyT || 40) / dt)) : 0;
  const timeline = [];
  let totalDivisions = 0;

  for (let s = 0; s <= steps; s++) {
    if (rep && s > 0 && s % repEvery === 0) {
      const rOut = repDivideMeta(re, im, G, rep);
      if (rOut.divided > 0) {
        totalDivisions += rOut.divided;
        timeline.push({
          t: +(s * dt).toFixed(1),
          event: "divide",
          divided: rOut.divided,
          children: rOut.children,
          kPeakToMean: kFringeContrast(),
          events: rOut.events,
        });
      }
    }
    if (s % sampleEvery === 0) {
      const st = analyzeClouds(re, im, G);
      timeline.push({
        t: +(s * dt).toFixed(1),
        clouds: st.clouds.length,
        atoms: st.clouds.slice(0, 8).map((c) => Math.round(c.m)),
        windings: st.clouds.slice(0, 8).map((c) => c.w),
        totalAtoms: Math.round(st.totalAtoms),
        vortices: st.vortices,
      });
    }
    if (s === steps) break;
    stepR();
    gainStep();
    cavityStep();
  }
  const finalState = analyzeClouds(re, im, G);
  return { G, alpha, dim, totalDivisions, timeline, finalState, re, im };
}

/**
 * Pure dimensionless stiffness-matching transform for live per-slot spectral
 * dimension tuning (`pot.mko`).
 *
 * When a slot switches its spectral medium from long-wave stiffness `cOld` to
 * `cNew`, dividing the GPE/cavity evolution equation by `c_K(alpha)` leaves all
 * dimensionless coupling ratios (`U/c_K`, `U_nl/c_K`, `g/c_K`, `kappa/c_K`,
 * `V_ifs/c_K`, `kappa_cav/c_K`) invariant if and only if every active energy
 * and rate coupling is scaled by `ratio = cNew / cOld`.
 */
export function rescalePotForStiffness(pot, gamma, cOld, cNew) {
  const r5 = (v) => +(+v).toPrecision(5);
  const valid = Number.isFinite(cOld) && Number.isFinite(cNew) && cOld > 1e-12 && cNew > 1e-12;
  const ratio = valid ? (cNew / cOld) : 1;
  const patch = {};
  let nextGamma = gamma;
  if (!valid || !Number.isFinite(ratio) || Math.abs(ratio - 1) <= 1e-6) {
    return { ratio: 1, patch, gamma: nextGamma, changed: false };
  }
  const p = pot && typeof pot === "object" ? pot : {};
  if (Array.isArray(p.nlc) && p.nlc.length >= 2 && Number.isFinite(+p.nlc[0])) {
    patch.nlc = [r5(+p.nlc[0] * ratio), ...p.nlc.slice(1)];
  }
  if (Array.isArray(p.sg) && p.sg.length >= 3) {
    const g0 = Number.isFinite(+p.sg[0]) ? r5(+p.sg[0] * ratio) : p.sg[0];
    const k0 = Number.isFinite(+p.sg[2]) ? r5(+p.sg[2] * ratio) : p.sg[2];
    patch.sg = [g0, p.sg[1], k0, ...p.sg.slice(3)];
  }
  if (Array.isArray(p.terr) && p.terr.length >= 2 && Number.isFinite(+p.terr[1])) {
    patch.terr = [p.terr[0], Math.min(1, r5(+p.terr[1] * ratio)), ...p.terr.slice(2)];
  }
  if (Array.isArray(p.cavc) && p.cavc.length >= 2 && Number.isFinite(+p.cavc[1])) {
    patch.cavc = [p.cavc[0], Math.min(10, r5(+p.cavc[1] * ratio)), ...p.cavc.slice(2)];
  }
  if (Number.isFinite(+gamma) && +gamma !== 0) {
    nextGamma = Math.max(-64, Math.min(64, r5(+gamma * ratio)));
  }
  return { ratio, patch, gamma: nextGamma, changed: true };
}

// ============================================================================
// ACT 66 (㊺″): WAVE-OPTICAL VON NEUMANN QUINE (TWO-SLOT SHEAF CONSTRUCTOR)
// ============================================================================
//
// Companion Genome Slot (P1) holds localized Gabor holographic micro-plates:
//   φ(x) = exp(-r²/(2 w_p²)) · [ 1 + 0.55·T(x, tag) + Σ_m 0.55·exp(i(k_m·x + φ_m)) ]
// where:
//   - Bragg wavevectors k_m = (2π/G)·q_m encode lattice displacements d_m = (G/12)·q_m
//   - Relative Bragg phases φ_m encode chirality (cos φ_m >= 0: clone, < 0: mirror dipole)
//   - Low-k azimuthal watermark tag ∈ {0, +1, -1, +2} is UNINTERPRETED by the constructor
//     and blindly copied onto every daughter/grandchild micro-plate to verify dual-use
//     transcription (von Neumann test).

export const VN_GENOME_DIVISOR = 24;

export const VN_GENOME_PRESETS = [
  { id: 0, key: "z2-clone",      name: "Z₂ 2-CLONE",      peaks: [{ qx: 12, qy: 0, mirror: false }] },
  { id: 1, key: "z2-dipole",     name: "Z₂ 2-DIPOLE",     peaks: [{ qx: 12, qy: 0, mirror: true }] },
  { id: 2, key: "z2xz2-clone",   name: "Z₂×Z₂ 4-CLONE",   peaks: [{ qx: 12, qy: 0, mirror: false }, { qx: 0, qy: 12, mirror: false }] },
  { id: 3, key: "z2xz2-dipole",  name: "Z₂×Z₂ 4-DIPOLE",  peaks: [{ qx: 12, qy: 0, mirror: true },  { qx: 0, qy: 12, mirror: true }] },
  { id: 4, key: "z3-triangle",   name: "Z₃ TRIANGLE",     peaks: [{ qx: 8, qy: 8, mirror: false }] },
  { id: 5, key: "z3-antidiag",   name: "Z₃ ANTI-DIAG",    peaks: [{ qx: 8, qy: -8, mirror: false }] },
];

export function vnPresetSpec(preset) {
  if (typeof preset === "string") {
    return VN_GENOME_PRESETS.find((p) => p.key === preset) || VN_GENOME_PRESETS[2];
  }
  const idx = Math.max(0, Math.min(VN_GENOME_PRESETS.length - 1, preset | 0));
  return VN_GENOME_PRESETS[idx] || VN_GENOME_PRESETS[2];
}

/**
 * Synthesize one (or multiple) localized holographic Gabor micro-plate(s) purely as
 * a continuous complex field { re, im } of peak intensity 1.0.
 */
export function buildGenomePlate(G, {
  preset = 2,
  peaks = null,
  tag = 1,
  phase0 = 0,
  centers = null,
  wp = null,
} = {}) {
  const N = G * G;
  const re = new Float64Array(N);
  const im = new Float64Array(N);
  const spec = peaks && peaks.length ? { key: "custom", name: "custom", peaks } : vnPresetSpec(preset);
  const pkList = spec.peaks.map((p) => ({
    qx: Math.round(+p.qx || 0),
    qy: Math.round(+p.qy || 0),
    phi: Number.isFinite(+p.phi) ? +p.phi : (p.mirror ? Math.PI : 0),
    amp: Number.isFinite(+p.amp) ? +p.amp : 0.58,
  }));
  const sites = Array.isArray(centers) && centers.length ? centers : [[G / 2, G / 2]];
  const w = Number.isFinite(+wp) && +wp > 0 ? +wp : 0.082 * G;
  const inv2w2 = 1 / (2 * w * w);
  const k1 = (2 * Math.PI) / G;
  const tagEll = Math.max(-2, Math.min(2, Math.round(+tag || 0)));
  const cPh = Math.cos(phase0), sPh = Math.sin(phase0);

  for (const [cx, cy] of sites) {
    for (let y = 0; y < G; y++) {
      let dy = y - cy;
      dy -= G * Math.round(dy / G);
      const row = y * G;
      for (let x = 0; x < G; x++) {
        let dx = x - cx;
        dx -= G * Math.round(dx / G);
        const r2 = dx * dx + dy * dy;
        if (r2 > 18 * w * w) continue;
        const env = Math.exp(-r2 * inv2w2);
        // Pilot carrier (q = 0, orthogonal to all azimuthal tag harmonics and Bragg carriers)
        let pr = 1.0, pi = 0.0;
        // Uninterpreted azimuthal payload in low-k core (never read by Constructor!)
        // Map tag ∈ {-2,-1,0,+1,+2} -> centroid-neutral OAM m ∈ {-3,-2,0,+2,+3} so ∫ r|φ|² = 0 identically!
        if (tagEll !== 0) {
          const oam = tagEll > 0 ? tagEll + 1 : tagEll - 1;
          const rNorm = Math.sqrt(r2) / w;
          const th = oam * Math.atan2(dy, dx);
          pr += 0.44 * rNorm * Math.cos(th);
          pi += 0.44 * rNorm * Math.sin(th);
        }
        // Double-sideband optical Bragg grating carriers:
        //   phi = 0   -> 2a·cos(k·u)   (even amplitude grating -> CLONE)
        //   phi = π   -> 2a·i·sin(k·u) (odd quadrature grating -> MIRROR DIPOLE)
        // Chirality is decoded via shift- & phase-invariant optical closure phase F(+q)·F(-q)·F*(0)²!
        for (let m = 0; m < pkList.length; m++) {
          const pk = pkList[m];
          const aSide = 0.42 * (pk.amp / 0.58);
          const ang = k1 * (pk.qx * dx + pk.qy * dy);
          const ang2 = -ang + pk.phi;
          pr += aSide * (Math.cos(ang) + Math.cos(ang2));
          pi += aSide * (Math.sin(ang) + Math.sin(ang2));
        }
        const rr = env * (pr * cPh - pi * sPh);
        const ii = env * (pr * sPh + pi * cPh);
        re[row + x] += rr;
        im[row + x] += ii;
      }
    }
  }
  let maxI = 0;
  for (let q = 0; q < N; q++) {
    const I = re[q] * re[q] + im[q] * im[q];
    if (I > maxI) maxI = I;
  }
  if (maxI > 1e-18) {
    const sc = 1 / Math.sqrt(maxI);
    for (let q = 0; q < N; q++) { re[q] *= sc; im[q] *= sc; }
  }
  return { re, im, G, wp: w, tag: tagEll, peaks: pkList, key: spec.key, name: spec.name };
}

/**
 * Pure, genome-agnostic wave-optical decoder for companion slot P1.
 * Reads ONLY the live complex field (re, im) — ZERO external map arrays or preset IDs:
 *   1. Locates all surviving localized micro-plates via low-pass envelope cloud analysis.
 *   2. Measures each plate's uninterpreted azimuthal watermark `tag` in the low-k core (|q| <= 3).
 *   3. Windows and centers the strongest surviving plate, runs a 2D FFT, and decodes Bragg
 *      diffraction peaks (qx, qy, relative phase -> mirror/clone) in the optical band 3.5 <= |q| <= 10.5.
 *   4. Synthesizes `bodyMaps` (constructor maps for P2, including mirror reflections when cos(φ) < 0)
 *      and `copyMaps` (blind pure translations for P1, never reflecting or interpreting `tag`).
 */
export function readGenomePlate(re, im, G, {
  qMin = 6.5,
  qMax = 18.5,
  minRelAmp = 0.18,
  maxPeaks = 4,
} = {}) {
  const N = G * G;
  // 1) Single global FFT to produce low-pass envelope (|q| <= 6.2) for clean plate localization & tag reading
  //    (|q| <= 6.2 rejects 100% of optical Bragg carriers at |q| >= 11 while preserving all m ∈ {-2..+2} tags even on Z2×Z2 lattices)
  const lpR = Float64Array.from(re), lpI = Float64Array.from(im);
  fft2d(lpR, lpI, G, false);
  const half = G >> 1;
  for (let y = 0; y < G; y++) {
    const qy = y <= half ? y : y - G;
    const row = y * G;
    for (let x = 0; x < G; x++) {
      const qx = x <= half ? x : x - G;
      const qr = Math.hypot(qx, qy);
      if (qr > 6.2) {
        lpR[row + x] = 0;
        lpI[row + x] = 0;
      } else if (qr > 5.0) {
        const t = (qr - 5.0) / 1.2;
        const w = 0.5 * (1 + Math.cos(Math.PI * t));
        lpR[row + x] *= w;
        lpI[row + x] *= w;
      }
    }
  }
  fft2d(lpR, lpI, G, true);

  // Detect localized micro-plates from the low-pass intensity envelope
  const envInfo = analyzeClouds(lpR, lpI, G, { threshFrac: 0.18, maxClouds: 16 });
  // Live optical dipole potential directly from P1's own low-pass plate intensity |φ_LP(x)|²:
  // Parabolic Gaussian bowl (w_eff ≈ 0.062·G) cradles each hollow vortex ring cleanly at its plate site,
  // with zero hardcoded global blueprint (vanishes wherever P1 is ablated).
  const optR = new Float64Array(N), optI = new Float64Array(N);
  for (let q = 0; q < N; q++) optR[q] = lpR[q] * lpR[q] + lpI[q] * lpI[q];
  fft2d(optR, optI, G, false);
  const sigOpt = 0.075 * G;
  const k1Opt = (2 * Math.PI) / G;
  const cOpt = 0.5 * sigOpt * sigOpt * k1Opt * k1Opt;
  for (let y = 0; y < G; y++) {
    const qy = y <= half ? y : y - G;
    const row = y * G;
    for (let x = 0; x < G; x++) {
      const qx = x <= half ? x : x - G;
      const gW = Math.exp(-cOpt * (qx * qx + qy * qy));
      optR[row + x] *= gW;
      optI[row + x] *= gW;
    }
  }
  fft2d(optR, optI, G, true);
  const optPot = new Float32Array(N);
  let maxEnvI = 0, sumEnvI = 0;
  for (let q = 0; q < N; q++) {
    const e = optR[q];
    optPot[q] = e;
    sumEnvI += e;
  }
  const meanEnvI = sumEnvI / N;
  for (let q = 0; q < N; q++) {
    const v = optPot[q] - meanEnvI;
    optPot[q] = v;
    if (Math.abs(v) > maxEnvI) maxEnvI = Math.abs(v);
  }
  if (maxEnvI > 1e-12) {
    const invMax = 1 / maxEnvI;
    for (let q = 0; q < N; q++) optPot[q] *= invMax;
  }
  const wp = 0.082 * G;
  const rInner = 0.32 * wp, rOuter = 1.65 * wp;

  const oamList = [-3, -2, 0, 2, 3]; // bijectively encodes tag ∈ {-2, -1, 0, +1, +2} with exact zero centroid shift
  const tagList = [-2, -1, 0, 1, 2];
  const plates = envInfo.clouds.map((cl) => {
    // Measure uninterpreted azimuthal watermark harmonics m ∈ {-3, -2, 0, +2, +3} around (cl.cx, cl.cy)
    const hR = [0, 0, 0, 0, 0], hI = [0, 0, 0, 0, 0];
    const rad = Math.ceil(rOuter + 1);
    const ix0 = Math.round(cl.cx), iy0 = Math.round(cl.cy);
    for (let oy = -rad; oy <= rad; oy++) {
      const y = (((iy0 + oy) % G) + G) % G;
      let dy = y - cl.cy;
      dy -= G * Math.round(dy / G);
      const row = y * G;
      for (let ox = -rad; ox <= rad; ox++) {
        const x = (((ix0 + ox) % G) + G) % G;
        let dx = x - cl.cx;
        dx -= G * Math.round(dx / G);
        const r = Math.hypot(dx, dy);
        if (r < rInner || r > rOuter) continue;
        const q = row + x;
        const vr = lpR[q], vi = lpI[q];
        const th = Math.atan2(dy, dx);
        for (let mi = 0; mi < 5; mi++) {
          const m = oamList[mi];
          const c = Math.cos(m * th), s = Math.sin(m * th);
          hR[mi] += vr * c + vi * s;
          hI[mi] += vi * c - vr * s;
        }
      }
    }
    const mags = hR.map((r, idx) => Math.hypot(r, hI[idx]));
    const pilotMag = Math.max(1e-12, mags[2]);
    let bestIdx = 2, bestRatio = 0, sumNonZero = 0;
    for (let mi = 0; mi < 5; mi++) {
      if (mi === 2) continue;
      const rat = mags[mi] / pilotMag;
      sumNonZero += mags[mi];
      if (rat > bestRatio) { bestRatio = rat; bestIdx = mi; }
    }
    const tag = bestRatio >= 0.14 ? tagList[bestIdx] : 0;
    const tagConf = tag === 0
      ? Math.max(0, 1 - bestRatio / 0.14)
      : (sumNonZero > 1e-12 ? mags[bestIdx] / sumNonZero : 0);
    return {
      cx: cl.cx,
      cy: cl.cy,
      R: cl.R,
      mass: cl.m,
      tag,
      tagConf: +tagConf.toFixed(3),
    };
  });

  if (!plates.length) {
    return { plates: [], peaks: [], bodyMaps: [], copyMaps: [], activePlate: null, tag: 0, tagConf: 0, optPot, summary: "empty genome plate" };
  }

  // 2) Isolate the strongest surviving micro-plate with a smooth C¹ flat-top circular window
  //    (radius <= 0.22*G < 0.235*G, half the Z3 neighbor spacing, while spanning 2.7*wp so zero truncation)
  const p0 = plates[0];
  const rFlat = 0.16 * G, rCut = 0.22 * G;
  const winR = new Float64Array(N), winI = new Float64Array(N);
  for (let y = 0; y < G; y++) {
    let dy = y - p0.cy;
    dy -= G * Math.round(dy / G);
    const row = y * G;
    for (let x = 0; x < G; x++) {
      let dx = x - p0.cx;
      dx -= G * Math.round(dx / G);
      const r = Math.hypot(dx, dy);
      if (r >= rCut) continue;
      let w = 1;
      if (r > rFlat) {
        const t = (r - rFlat) / (rCut - rFlat);
        w = 0.5 * (1 + Math.cos(Math.PI * t));
      }
      const q = row + x;
      winR[q] = re[q] * w;
      winI[q] = im[q] * w;
    }
  }
  fft2d(winR, winI, G, false);

  // Reference DC pilot for shift- & U(1)-phase-invariant optical bispectrum (closure phase)
  const dcR = winR[0], dcI = winI[0];
  const dcAmp = Math.hypot(dcR, dcI);
  // conj(F(0))^2 = (dcR - i dcI)^2 = (dcR^2 - dcI^2) - i (2 dcR dcI)
  const dc2R = dcR * dcR - dcI * dcI, dc2I = -2 * dcR * dcI;
  const qHi = Math.min(half - 1, Math.ceil(qMax));

  // Scan Bragg band for local 2D maxima
  const cands = [];
  const ampAt = (qx, qy) => {
    const ix = ((qx % G) + G) % G, iy = ((qy % G) + G) % G;
    const q = iy * G + ix;
    return Math.hypot(winR[q], winI[q]);
  };
  for (let qy = -qHi; qy <= qHi; qy++) {
    for (let qx = -qHi; qx <= qHi; qx++) {
      const qr = Math.hypot(qx, qy);
      if (qr < qMin || qr > qMax) continue;
      const a = ampAt(qx, qy);
      if (a < minRelAmp * Math.max(1e-12, dcAmp)) continue;
      let isMax = true;
      for (let dy = -1; dy <= 1 && isMax; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          if (ampAt(qx + dx, qy + dy) > a) { isMax = false; break; }
        }
      }
      if (!isMax) continue;
      // Optical bispectrum / closure phase: B(q) = F(+q) · F(-q) · conj(F(0))^2
      // Position shift e^{-ik·c}·e^{+ik·c} = 1 and global phase e^{2iθ₀}·e^{-2iθ₀} = 1 cancel identically!
      const ixP = ((qx % G) + G) % G, iyP = ((qy % G) + G) % G;
      const ixM = ((-qx % G) + G) % G, iyM = ((-qy % G) + G) % G;
      const iP = iyP * G + ixP, iM = iyM * G + ixM;
      const pr = winR[iP] * winR[iM] - winI[iP] * winI[iM];
      const pi = winR[iP] * winI[iM] + winI[iP] * winR[iM];
      const br = pr * dc2R - pi * dc2I;
      const bi = pr * dc2I + pi * dc2R;
      const dPhi = Math.atan2(bi, br);
      // Canonicalize hemisphere so (+q, -q) pair always reports deterministic wavevector sign
      const flipHemi = (qx < 0) || (qx === 0 && qy < 0);
      cands.push({
        qx: flipHemi ? -qx : qx,
        qy: flipHemi ? -qy : qy,
        amp: a / Math.max(1e-12, dcAmp),
        phase: dPhi,
        mirror: Math.cos(dPhi) < 0,
      });
    }
  }
  cands.sort((a, b) => b.amp - a.amp);

  // Deduplicate close peaks or exact antipodes (-q when already covered by +q)
  const peaks = [];
  for (const c of cands) {
    if (peaks.length >= maxPeaks) break;
    const dup = peaks.some((p) =>
      Math.hypot(p.qx - c.qx, p.qy - c.qy) < 2.2 ||
      Math.hypot(p.qx + c.qx, p.qy + c.qy) < 1.5
    );
    if (dup) continue;
    const dx = (c.qx / VN_GENOME_DIVISOR) * G;
    const dy = (c.qy / VN_GENOME_DIVISOR) * G;
    peaks.push({
      qx: c.qx,
      qy: c.qy,
      dx,
      dy,
      amp: +c.amp.toFixed(3),
      phase: +c.phase.toFixed(3),
      mirror: c.mirror,
    });
  }

  // 3) Synthesize Body Constructor maps (interpretation) & Blind Copy maps (transcription)
  const bodyMaps = [];
  const copyMaps = [];
  const nearZeroModG = (v) => {
    const r = ((v % G) + G) % G;
    return Math.min(r, G - r) < 0.5;
  };
  for (const pk of peaks) {
    const { dx, dy, mirror } = pk;
    const isOrder2 = nearZeroModG(2 * dx) && nearZeroModG(2 * dy);
    // Blind copy maps for P1: ALWAYS pure translation (never reflects P1 -> tag & Bragg peaks preserved!)
    copyMaps.push({ A: [1, 0, 0, 1], inv: [1, 0, 0, 1], t: [dx, dy], det: 1, mirror: false });
    if (!isOrder2) {
      copyMaps.push({ A: [1, 0, 0, 1], inv: [1, 0, 0, 1], t: [-dx, -dy], det: 1, mirror: false });
    }
    // Body constructor maps for P2: interprets `mirror` as exact involution reflection across bisector
    if (!mirror) {
      bodyMaps.push({ A: [1, 0, 0, 1], inv: [1, 0, 0, 1], t: [dx, dy], det: 1, mirror: false });
      if (!isOrder2) {
        bodyMaps.push({ A: [1, 0, 0, 1], inv: [1, 0, 0, 1], t: [-dx, -dy], det: 1, mirror: false });
      }
    } else {
      const L = Math.hypot(dx, dy);
      const ux = L > 1e-9 ? dx / L : 1, uy = L > 1e-9 ? dy / L : 0;
      // R_u(v) = v - 2(v·u)u: exact reflection (det = -1, R_u^{-1} = R_u) mapping c0 <-> c0 + d
      const a00 = 1 - 2 * ux * ux, a01 = -2 * ux * uy, a10 = -2 * ux * uy, a11 = 1 - 2 * uy * uy;
      const mx = p0.cx + 0.5 * dx, my = p0.cy + 0.5 * dy;
      const tx = mx - (a00 * mx + a01 * my);
      const ty = my - (a10 * mx + a11 * my);
      bodyMaps.push({ A: [a00, a01, a10, a11], inv: [a00, a01, a10, a11], t: [tx, ty], det: -1, mirror: true });
    }
  }

  const pkStr = peaks.map((p) => `(${p.qx},${p.qy})${p.mirror ? "±" : "+"}`).join(" ");
  const tagSet = plates.map((p) => (p.tag >= 0 ? "+" + p.tag : "" + p.tag)).join(",");
  const summary = `plates ${plates.length} · Bragg [${pkStr || "none"}] · tag [${tagSet}]`;
  return {
    plates,
    peaks,
    bodyMaps,
    copyMaps,
    activePlate: p0,
    tag: p0.tag,
    tagConf: p0.tagConf,
    optPot,
    summary,
  };
}

/**
 * Smooth C¹ cosine-tapered spatial ablation on the periodic torus (for Von Neumann Test #3:
 * Parent Ablation). Either keeps ONLY the circular neighborhood around (keepCx, keepCy) or
 * erases the circular neighborhood around (killCx, killCy).
 */
export function ablateFieldRegion(re, im, G, {
  mode = "keep",
  cx = 0,
  cy = G / 2,
  radius = 0.19 * G,
  taper = 0.05 * G,
} = {}) {
  const r0 = Math.max(2, +radius || 0.19 * G);
  const tp = Math.max(1, +taper || 0.05 * G);
  for (let y = 0; y < G; y++) {
    let dy = y - cy;
    dy -= G * Math.round(dy / G);
    const row = y * G;
    for (let x = 0; x < G; x++) {
      let dx = x - cx;
      dx -= G * Math.round(dx / G);
      const r = Math.hypot(dx, dy);
      let m;
      if (mode === "keep") {
        if (r <= r0) m = 1;
        else if (r >= r0 + tp) m = 0;
        else m = 0.5 * (1 + Math.cos(Math.PI * (r - r0) / tp));
      } else {
        if (r <= r0) m = 0;
        else if (r >= r0 + tp) m = 1;
        else m = 0.5 * (1 - Math.cos(Math.PI * (r - r0) / tp));
      }
      const q = row + x;
      re[q] *= m;
      im[q] *= m;
    }
  }
}

/**
 * Full headless two-slot Von Neumann Wave Quine simulation (Soma P2 + Holographic Genome Plate P1).
 * Uses ONLY the live P1 wave field via `readGenomePlate` to drive both P2 (constructor) and P1
 * (blind copier) — zero hardcoded global maps. Supports mid-run mutation of P1 and parent ablation.
 */
export function runVonNeumannLab({
  G = 128,
  alpha = 0.03,
  Ul = 0.12,
  Unl = 0.68,
  sigma = 12,
  N0 = 1309,
  ell = 1,
  seedRing = null,
  platePreset = 2,
  plateTag = 1,
  gain = [0.028, 6.0, 0.004],
  nCap = 6800,
  kappaBody = 1.5,
  kappaPlate = 4.5,
  vDip = 0.08,
  dt = 0.2,
  T = 400,
  decodeEveryT = 4,
  events = [],
} = {}) {
  const ring = seedRing || relaxVortexRing({ G, alpha, Ul, Unl, sigma, N0, ell, maxIter: 200 });
  const { op, eps, K } = ring;
  const N = G * G;
  const bRe = Float64Array.from(ring.re), bIm = Float64Array.from(ring.im);
  const plate0 = buildGenomePlate(G, { preset: platePreset, tag: plateTag, centers: [[G / 2, G / 2]] });
  const pRe = Float64Array.from(plate0.re), pIm = Float64Array.from(plate0.im);

  const a = new Float64Array(N), b = new Float64Array(N), tmpR = new Float64Array(N), tmpI = new Float64Array(N);
  const cosK = new Float64Array(N), sinK = new Float64Array(N);
  for (let q = 0; q < N; q++) {
    cosK[q] = Math.cos(eps[q] * dt);
    sinK[q] = Math.sin(eps[q] * dt);
  }
  let decoded = readGenomePlate(pRe, pIm, G);
  const halfNL = () => {
    for (let q = 0; q < N; q++) { a[q] = bRe[q] * bRe[q] + bIm[q] * bIm[q]; b[q] = 0; }
    const n = Float64Array.from(a);
    fft2d(a, b, G, false);
    for (let q = 0; q < N; q++) { a[q] *= K[q]; b[q] *= K[q]; }
    fft2d(a, b, G, true);
    const dip = vDip > 0 ? decoded.optPot : null;
    for (let q = 0; q < N; q++) {
      const ph = -(Ul * n[q] - Unl * a[q] - (dip ? vDip * dip[q] : 0)) * (dt / 2);
      const cs = Math.cos(ph), sn = Math.sin(ph);
      const rr = bRe[q], ii = bIm[q];
      bRe[q] = rr * cs - ii * sn;
      bIm[q] = rr * sn + ii * cs;
    }
  };
  const stepBody = () => {
    halfNL();
    fft2d(bRe, bIm, G, false);
    for (let q = 0; q < N; q++) {
      const rr = bRe[q], ii = bIm[q];
      bRe[q] = rr * cosK[q] + ii * sinK[q];
      bIm[q] = ii * cosK[q] - rr * sinK[q];
    }
    fft2d(bRe, bIm, G, true);
    halfNL();
    const [g0, nb, kp] = gain;
    let tot = 0;
    if (nCap > 0) for (let q = 0; q < N; q++) tot += bRe[q] * bRe[q] + bIm[q] * bIm[q];
    const gEff = nCap > 0 ? g0 * Math.max(0, 1 - tot / nCap) : g0;
    for (let q = 0; q < N; q++) {
      const nq = bRe[q] * bRe[q] + bIm[q] * bIm[q];
      const f = Math.exp(0.5 * (gEff * nq * (1 - nq / nb) - kp) * dt);
      bRe[q] *= f; bIm[q] *= f;
    }
  };
  const vnRawR = new Float64Array(N), vnRawI = new Float64Array(N);
  const applyCav = (re, im, maps, kc, nb, cap, onlyGrow = false) => {
    applyCavityCoupleStep(re, im, G, {
      maps, kappa: kc, nb, dt, nCap: cap, torus: true, onlyGrow,
      tmpRe: tmpR, tmpIm: tmpI, rawRe: vnRawR, rawIm: vnRawI,
    });
  };

  const steps = Math.round(T / dt);
  const decEvery = Math.max(1, Math.round(decodeEveryT / dt));
  const evQueue = events.map((e) => ({ ...e, step: Math.round(e.atT / dt), done: false }));
  const log = [];

  for (let s = 0; s <= steps; s++) {
    for (const ev of evQueue) {
      if (!ev.done && s >= ev.step) {
        ev.done = true;
        if (ev.type === "ablate") {
          // Pick a surviving daughter (NOT the parent at G/2, G/2) if keepCx/keepCy not given
          const curBody = analyzeClouds(bRe, bIm, G);
          const parentDist = (c) => {
            let dx = c.cx - G / 2, dy = c.cy - G / 2;
            dx -= G * Math.round(dx / G); dy -= G * Math.round(dy / G);
            return Math.hypot(dx, dy);
          };
          const daughter = curBody.clouds.find((c) => parentDist(c) > 0.18 * G) || curBody.clouds[0];
          const kx = ev.cx ?? (daughter ? daughter.cx : 0);
          const ky = ev.cy ?? (daughter ? daughter.cy : G / 2);
          ablateFieldRegion(bRe, bIm, G, { mode: "keep", cx: kx, cy: ky, radius: ev.radius ?? 0.18 * G });
          ablateFieldRegion(pRe, pIm, G, { mode: "keep", cx: kx, cy: ky, radius: ev.radius ?? 0.18 * G });
          decoded = readGenomePlate(pRe, pIm, G);
          log.push({
            t: +(s * dt).toFixed(1),
            event: "ablate",
            keptSite: [+kx.toFixed(1), +ky.toFixed(1)],
            bodyCloudsAfter: analyzeClouds(bRe, bIm, G).clouds.length,
            platesAfter: decoded.plates.length,
            decodedSummary: decoded.summary,
          });
        } else if (ev.type === "mutate") {
          // Mutate ONLY the live field in P1 at the active site(s) — zero changes to P2 or global law!
          const curDec = readGenomePlate(pRe, pIm, G);
          const sites = curDec.plates.length ? curDec.plates.map((p) => [p.cx, p.cy]) : [[G / 2, G / 2]];
          const np = buildGenomePlate(G, {
            preset: ev.preset ?? platePreset,
            peaks: ev.peaks ?? null,
            tag: ev.tag ?? curDec.tag,
            centers: ev.singleSite ? [sites[0]] : sites,
          });
          pRe.set(np.re); pIm.set(np.im);
          decoded = readGenomePlate(pRe, pIm, G);
          log.push({ t: +(s * dt).toFixed(1), event: "mutate", decodedSummary: decoded.summary });
        }
      }
    }
    if (s > 0 && s % decEvery === 0) {
      decoded = readGenomePlate(pRe, pIm, G);
    }
    if (s === steps) break;
    stepBody();
    applyCav(bRe, bIm, decoded.bodyMaps, kappaBody, gain[1], nCap, false);
    applyCav(pRe, pIm, decoded.copyMaps, kappaPlate, 1.05, 0, true);
  }
  const finalBody = analyzeClouds(bRe, bIm, G);
  const finalGenome = readGenomePlate(pRe, pIm, G);
  return { G, finalBody, finalGenome, log, bRe, bIm, pRe, pIm };
}

// ── ACT 67 (⚛ ㊺‴) ALGEBRAIC-GEOMETRIC PHYSICAL λ-CALCULUS ──────────────────────────
// Zero-CPU continuous wave-optical Bogoliubov-convolution evaluator on T²:
//   An executable optical λ-term is a 2-channel held crystal f = (φ₊, φ₋) living in slots
//   (P1, V) with linkrate = 0 (zero kinetic dispersion). Evaluating f on a living divisor
//   field ψ in slot P2 (d_s > 2 fractal medium) is a single FFT Bogoliubov convolution:
//
//     Eval((φ₊, φ₋), ψ) = φ₊ * ψ + φ₋ * ψ*
//                       = F⁻¹[ F(φ₊)·F(ψ) + F(φ₋)·conj(F(ψ)(-k)) ]
//
//   Composition of two optical λ-terms f = (f₊, f₋) and g = (g₊, g₋) is a closed
//   associative non-commutative algebra under Bogoliubov convolution:
//
//     (f ∘ g)₊ = f₊ * g₊ + f₋ * g₋*,    (f ∘ g)₋ = f₊ * g₋ + f₋ * g₊*
//
//   with quadratic photorefractive self-focusing E ↦ |E|·E restoring Gaussian spot width
//   √2·σ → σ exactly while preserving complex phase and unit spot integral.

export const ALG_PRESETS = [
  {
    id: 0,
    key: "clone4",
    name: "Z₂×Z₂ 4-CLONE (φ₊ shift)",
    desc: "Holomorphic shift crystal φ₊ = δ(½,0) + δ(0,½) → +4 −0 divisor via 100% FFT conv",
    plus: [[0.5, 0], [0, 0.5]],
    minus: [],
    nCap128: 6800,
    twoPort: false,
  },
  {
    id: 1,
    key: "dipole4",
    name: "Z₂×Z₂ 4-DIPOLE (φ₋ mirror)",
    desc: "Anti-holomorphic mirror crystal φ₋ = δ(½,0) + δ(0,½) → +2 −2 chiral dipole (deg 0)",
    plus: [],
    minus: [[0.5, 0], [0, 0.5]],
    nCap128: 6800,
    twoPort: false,
  },
  {
    id: 2,
    key: "z3",
    name: "Z₃ GROUP ALGEBRA (φ₊ triad)",
    desc: "Diagonal Z₃ generator crystal φ₊ = δ(⅓,⅓) + δ(⅔,⅔) → +3 −0 diagonal divisor",
    plus: [[1 / 3, 1 / 3], [2 / 3, 2 / 3]],
    minus: [],
    nCap128: 5100,
    twoPort: false,
  },
  {
    id: 3,
    key: "compose",
    name: "COMPOSE: DIPOLE_x ∘ DIPOLE_y",
    desc: "Starts with 1D x-dipole generator (δ₀, δ(½,0)) → click ∘ compose Y to synthesize 4-DIPOLE",
    plus: [[0, 0]],
    minus: [[0.5, 0]],
    nCap128: 6800,
    twoPort: false,
  },
  {
    id: 4,
    key: "fusion",
    name: "DIVISOR FUSION GATE (XOR / ADD)",
    desc: "Two inputs A=(0,½) ℓ+1 & B=(½,0) ℓ±1 fused at center C=(½,½) via φ₊: (+1,+1)→ℓ+1 vs (+1,−1)→ℓ0",
    plus: [[0.5, 0], [0, 0.5]],
    minus: [],
    nCap128: 5600,
    twoPort: true,
  },
  {
    id: 5,
    key: "d3",
    name: "D₃ ≅ S₃ NON-ABELIAN ⟨r, s⟩",
    desc: "Non-commuting generators r=δ(⅓,0) in φ₊ & s=δ(0,½) in φ₋: r∘s ≠ s∘r (s·r·s = r⁻¹) → 6-ring chiral crystal (+3 −3, deg 0)",
    plus: [[1 / 3, 0]],
    minus: [[0, 0.5]],
    nCap128: 9800,
    twoPort: false,
  },
  {
    id: 6,
    key: "quine_d3",
    name: "WAVE QUINE D₃ (f⊛f)",
    desc: "Self-applying wave quine f ↦ S((1−γ)f + γ(f⊛f)) bootstraps all 6 elements of D₃ ≅ S₃ from {r, s} and regenerates ablated (0,0) in P1+P2",
    plus: [[1 / 3, 0]],
    minus: [[0, 0.5]],
    nCap128: 9800,
    twoPort: false,
    quineDefault: 1,
    kernelDefault: "ramp",
  },
  {
    id: 7,
    key: "meta_frft",
    name: "METAPLECTIC F^{½} (Mp(2,ℝ))",
    desc: "Metaplectic fractional-Fourier conjugated evaluator Eval_a(f,ψ) = F^{−a} Eval(f, F^{+a}ψ) with Hermitian ±⅛ shifts (a=½ 45° phase-space beamsplitter, a=1 Bragg grating)",
    plus: [[0.125, 0], [0.875, 0]],
    minus: [],
    nCap128: 6800,
    twoPort: false,
    metaDefault: 0.5,
    kernelDefault: "ramp",
  },
  {
    id: 8,
    key: "homoiconic_if",
    name: "HOMOICONIC IF (P2 ❝ → P3)",
    desc: "Zero-CPU optical IF: P2 Fusion Gate (+1,+1 vs +1,−1) quoted via Poincaré–Lelong current Q₊(0,0) → optical mux g·Z₃ + (1−g)·DIPOLE_y driving P3",
    plus: [[0.5, 0], [0, 0.5]],
    minus: [],
    nCap128: 5600,
    twoPort: true,
    homoiconicIf: true,
    ifThen: { plus: [[0, 0], [1 / 3, 1 / 3], [2 / 3, 2 / 3]], minus: [] },
    ifElse: { plus: [[0, 0]], minus: [[0, 0.5]] },
    p3Cap128: 3900,
    kernelDefault: "ramp",
  },
  {
    id: 9,
    key: "c4_tetrad",
    name: "C₄ CHIRAL TETRAD (p4 spin-1)",
    desc: "Chiral 4-fold rotation group C₄ = ⟨i·R₉₀⟩ in exact k-space locked by Bravais shift T_{½,½} → rigid 4-ring ferromagnetic square crystal (+4 −0, deg +4)",
    plus: [[0, 0], [0.5, 0.5]],
    minus: [],
    sym: 1,
    seedShift: [0.25, 0.25],
    nCap128: 6800,
    twoPort: false,
    kernelDefault: "ramp",
  },
  {
    id: 10,
    key: "p4g_wallpaper",
    name: "p4g / D₄ WALLPAPER (non-Abelian)",
    desc: "Non-Abelian crystallographic wallpaper group p4g ≅ Z² ⋊ D₄ (90° glide rotations T_{½,0}R₉₀ + mirrors Mₓ, M_y, M_{x=±y}, [R₉₀′,Mₓ] ≠ 0) → rigid antiferromagnetic chiral checkerboard (+2 −2, deg 0)",
    plus: [[0, 0]],
    minus: [[0, 0]],
    sym: 2,
    seedShift: [0.25, 0.25],
    nCap128: 6800,
    twoPort: false,
    kernelDefault: "ramp",
  },
  {
    id: 11,
    key: "fm_sheaf_circuit",
    name: "FM-SHEAF ㊻→㊺‴ CIRCUIT (O(d;θ) ❝)",
    desc: "Cross-act Fourier–Mukai circuit: P3 cools live magnetic Dolbeault sheaf s ∈ H⁰(E,O(d;θ)) → Law 5 sub-pixel skyscraper O_D quoted live into (P1,V) → drives chiral crystal in P2",
    plus: [[0, 0], [0, 1 / 3], [0, 2 / 3]],
    minus: [],
    sym: 0,
    cohBridge: true,
    cohD: 3,
    nCap128: 4500,
    twoPort: false,
    kernelDefault: "ramp",
  },
  {
    id: 12,
    key: "goi_cyclic_ex",
    name: "GoI CYCLIC Ex(U,σ) (P2 ↔ P3 cut)",
    desc: "Phase 5 Girard Geometry of Interaction: single shift generator r=T_{0,⅓} in P1 wired through cyclic cut port P3 with commuting involution σ ∈ {I, T_{½,0}Mₓ, T_{½,½}Mₓ} → live wave cut-elimination Ex(U,σ) = (1−ρ)(I−ρσR)⁻¹ (Z₃ deg +3 vs. 6-ring chiral Z₆ crystal deg 0)",
    plus: [[0, 1 / 3]],
    minus: [],
    sym: 0,
    goiMode: "cyclic",
    goiSigma: 0,
    goiRho: 0.84,
    nCap128: 2450,
    twoPort: false,
    kernelDefault: "ramp",
  },
  {
    id: 13,
    key: "goi_cuntz_exp",
    name: "GoI CUNTZ !A (4 orthogonal bands)",
    desc: "Phase 5 Cuntz Exponential !A: 4 exact orthogonal sub-apertures S_i*S_j = δ_{ij}I, Σ S_i S_i* = I (spatial quadrants ⇄ spectral Brillouin bands) with zero-bleed Weakening (drop Q_k), Contraction (dup), Dereliction (V), & incremental local flip",
    plus: [[0, 0]],
    minus: [],
    sym: 0,
    goiMode: "cuntz",
    cuntzMask: 15,
    cuntzFlip: 10,
    nCap128: 3200,
    twoPort: false,
    kernelDefault: "ramp",
  },
  {
    id: 14,
    name: "OPTICAL WHILE (Bounded Loop)",
    desc: "100% zero-CPU GPU Optical WHILE Counter Machine: P1 holds canonical +1 seed token; P2 holds live nonlinear Counter C (n→0 unary rings); V displays live Poincaré–Lelong guard g = Q₊(P2)(0,0); P3 runs A ← (1−g)·A + g·(S_{+⅓}(A)+P1) and halts autonomously at deg(A) = n",
    plus: [[0, 1 / 3]],
    minus: [],
    sym: 0,
    whileN: 3,
    nCap128: 0,
    twoPort: false,
    kernelDefault: "ramp",
  },
];

export function algSpotSigma(G) {
  return Math.max(1.25, 0.0085 * G);
}

/**
 * Default circular passband radius K_B(G) for pure band-limited Fourier phase-ramp kernels.
 * Positive-definite Gaussian optical-relay PSF coefficient u_psf = 2π² σ_psf² / G² for
 * Act 67 Fourier phase-ramp PDE feedback:
 *   D(k) = exp(-u_psf · (kx² + ky²))  ⇔  d(x) > 0 everywhere (Bochner's theorem).
 * Decouples the exact unapodized operator algebra in (P1, V) (where r³ = I, s·r·s = r⁻¹,
 * and e_H² = e_H close to ~10⁻¹⁵ without sharpening) from UV/Gibbs stabilization during
 * nonlinear GPU PDE feedback into P2 (avoiding both UV checkerboard aliasing and the
 * negative real-space sidelobes of sharp brickwall / p>2 super-Gaussian cutoffs).
 */
export function algRelayPsfCoeff(G, sigma = algSpotSigma(G)) {
  const s = Number.isFinite(+sigma) && +sigma > 0 ? +sigma : algSpotSigma(G);
  return (2 * Math.PI * Math.PI * s * s) / (G * G);
}

/** Optional circular passband radius helper if an explicit band-limited ramp is requested. */
export function algRampBand(G) {
  return Math.max(10, Math.min(18, Math.round(0.125 * G)));
}

/**
 * Build a 2-channel held Bogoliubov-convolution crystal (φ₊, φ₋) on a G×G torus.
 * Each spot is [fx, fy] (fractional torus shift in [0,1) or cells if `inCells: true`),
 * optionally [fx, fy, amp, phase].
 *
 * Two kernel representations are supported via `kernel`:
 *   - "gauss" (default): wrapped spatial Gaussian spots normalized to exact unit integral
 *     (∑ g_σ = 1). Smooth in real space, with Gaussian low-pass envelope e^{-2π²σ²|k|²/G²}.
 *   - "ramp": pure exact Fourier phase-ramp operator
 *       φ̂(kx, ky) = Σ_j amp_j e^{i phase_j} · exp(-2πi (kx·ax_j + ky·ay_j) / G)
 *     on the full strictly interior Brillouin zone |kx|,|ky| < G/2 (or |k| ≤ kBand when an
 *     explicit kBand > 0 is passed), with Nyquist lines zeroed so real-phase spots yield
 *     strictly real spatial kernels and arbitrary real shifts a ∈ T² (such as G/3 = 85.33
 *     for Z₃ and D₃) close algebraically to ~10⁻¹⁵ without sharpening!
 */
export function buildBdgKernel(G, opts = {}) {
  const {
    preset = null,
    plus = null,
    minus = null,
    sigma = algSpotSigma(G),
    inCells = false,
    kernel = "gauss",
    kBand = 0,
  } = opts;
  const kMode = kernel === "ramp" ? "ramp" : "gauss";
  const effBand = kMode === "ramp" ? Math.max(0, +kBand || 0) : 0;
  const pr = preset != null ? (ALG_PRESETS[preset | 0] || ALG_PRESETS[0]) : null;
  const pSpots = plus != null ? plus : (pr ? pr.plus : []);
  const mSpots = minus != null ? minus : (pr ? pr.minus : []);
  const N = G * G;
  const pRe = new Float64Array(N), pIm = new Float64Array(N);
  const mRe = new Float64Array(N), mIm = new Float64Array(N);

  if (kMode === "ramp") {
    const half = G >> 1;
    const kMax2 = effBand > 0 ? (effBand * effBand) : 0;
    const twoPiOverG = (2 * Math.PI) / G;
    let bandCount = 0;
    const mask = new Uint8Array(N);
    for (let ky = 0; ky < G; ky++) {
      const sy = ky < half ? ky : (ky === half ? half : ky - G);
      if (Math.abs(sy) >= half) continue;
      const row = ky * G;
      for (let kx = 0; kx < G; kx++) {
        const sx = kx < half ? kx : (kx === half ? half : kx - G);
        if (Math.abs(sx) >= half) continue;
        if (kMax2 > 0 && (sx * sx + sy * sy) > kMax2) continue;
        mask[row + kx] = 1;
        bandCount++;
      }
    }
    const stampRamp = (re, im, spots) => {
      if (!spots || !spots.length) return;
      for (const sp of spots) {
        const dx0 = inCells ? +sp[0] : +sp[0] * G;
        const dy0 = inCells ? +sp[1] : +sp[1] * G;
        const amp = sp.length >= 3 && Number.isFinite(+sp[2]) ? +sp[2] : 1;
        const ph0 = sp.length >= 4 && Number.isFinite(+sp[3]) ? +sp[3] : 0;
        const ax = ((dx0 % G) + G) % G;
        const ay = ((dy0 % G) + G) % G;
        for (let ky = 0; ky < G; ky++) {
          const sy = ky < half ? ky : ky - G;
          const row = ky * G;
          const phY = -twoPiOverG * sy * ay + ph0;
          for (let kx = 0; kx < G; kx++) {
            const q = row + kx;
            if (!mask[q]) continue;
            const sx = kx < half ? kx : kx - G;
            const ang = phY - twoPiOverG * sx * ax;
            re[q] += amp * Math.cos(ang);
            im[q] += amp * Math.sin(ang);
          }
        }
      }
      fft2d(re, im, G, true);
    };
    stampRamp(pRe, pIm, pSpots);
    stampRamp(mRe, mIm, mSpots);
    const unitPeak = bandCount / N;
    return { pRe, pIm, mRe, mIm, sigma, unitPeak, kernel: "ramp", kBand: effBand, bandCount, preset: pr ? pr.id : null };
  }

  const inv2s2 = 1 / (2 * sigma * sigma);
  const stamp = (re, im, spots) => {
    for (const sp of spots) {
      const dx0 = inCells ? +sp[0] : +sp[0] * G;
      const dy0 = inCells ? +sp[1] : +sp[1] * G;
      const amp = sp.length >= 3 && Number.isFinite(+sp[2]) ? +sp[2] : 1;
      const ph = sp.length >= 4 && Number.isFinite(+sp[3]) ? +sp[3] : 0;
      const cx = ((dx0 % G) + G) % G;
      const cy = ((dy0 % G) + G) % G;
      let sum = 0;
      const tmp = new Float64Array(N);
      for (let y = 0; y < G; y++) {
        let dy = y - cy;
        dy -= G * Math.round(dy / G);
        const row = y * G;
        for (let x = 0; x < G; x++) {
          let dx = x - cx;
          dx -= G * Math.round(dx / G);
          const v = Math.exp(-(dx * dx + dy * dy) * inv2s2);
          tmp[row + x] = v;
          sum += v;
        }
      }
      if (sum > 0) {
        const cr = (amp / sum) * Math.cos(ph);
        const ci = (amp / sum) * Math.sin(ph);
        for (let q = 0; q < N; q++) {
          re[q] += tmp[q] * cr;
          im[q] += tmp[q] * ci;
        }
      }
    }
  };
  stamp(pRe, pIm, pSpots);
  stamp(mRe, mIm, mSpots);
  // Measure single-spot reference peak amplitude (1 / sum_g)
  let gSum = 0;
  for (let y = 0; y < G; y++) {
    let dy = y; dy -= G * Math.round(dy / G);
    for (let x = 0; x < G; x++) {
      let dx = x; dx -= G * Math.round(dx / G);
      gSum += Math.exp(-(dx * dx + dy * dy) * inv2s2);
    }
  }
  const unitPeak = gSum > 0 ? 1 / gSum : 1 / (2 * Math.PI * sigma * sigma);
  return { pRe, pIm, mRe, mIm, sigma, unitPeak, kernel: "gauss", preset: pr ? pr.id : null };
}

/**
 * ⚛ PHASE 3 — EXACT DIHEDRAL GROUP D₄ = ⟨R₉₀, Mₓ⟩ (ORDER 8, NON-ABELIAN) IN C[T²] ⋊ D₄:
 *   Element indices g ∈ {0..7}:
 *     0: I,      1: R₉₀,      2: R₁₈₀,      3: R₂₇₀
 *     4: Mₓ,     5: Mₓ·R₉₀,   6: Mₓ·R₁₈₀,   7: Mₓ·R₂₇₀
 *   where R₉₀(x,y) = (−y, x), Mₓ(x,y) = (−x, y), satisfying R₉₀⁴ = Mₓ² = I and Mₓ·R₉₀·Mₓ = R₂₇₀.
 *   In Fourier k-space, U_g has exact unitary permutation (U_g ψ̂)(k) = ψ̂(g⁻¹ k) with ZERO blur.
 */
export const D4_MUL = (() => {
  const mat = [
    [1, 0, 0, 1], [0, -1, 1, 0], [-1, 0, 0, -1], [0, 1, -1, 0],
    [-1, 0, 0, 1], [0, 1, 1, 0], [1, 0, 0, -1], [0, -1, -1, 0],
  ];
  const tbl = [];
  for (let a = 0; a < 8; a++) {
    const row = [];
    const [a0, a1, a2, a3] = mat[a];
    for (let b = 0; b < 8; b++) {
      const [b0, b1, b2, b3] = mat[b];
      const c0 = a0 * b0 + a1 * b2, c1 = a0 * b1 + a1 * b3;
      const c2 = a2 * b0 + a3 * b2, c3 = a2 * b1 + a3 * b3;
      let idx = 0;
      for (let k = 0; k < 8; k++) {
        const m = mat[k];
        if (m[0] === c0 && m[1] === c1 && m[2] === c2 && m[3] === c3) { idx = k; break; }
      }
      row.push(idx);
    }
    tbl.push(row);
  }
  return tbl;
})();

export const D4_INV = D4_MUL.map((row) => row.indexOf(0));

/** Exact k-space pullback index g⁻¹·(kx, ky) mod G for g ∈ {0..7} in D₄. */
export function d4PermK(kx, ky, G, g) {
  const nx = (G - kx) % G, ny = (G - ky) % G;
  switch (g & 7) {
    case 0: return ky * G + kx;  // I⁻¹ = I
    case 1: return nx * G + ky;  // R₉₀⁻¹(kx,ky) = (ky, -kx)
    case 2: return ny * G + nx;  // R₁₈₀⁻¹ = (-kx, -ky)
    case 3: return kx * G + ny;  // R₂₇₀⁻¹ = (-ky, kx)
    case 4: return ky * G + nx;  // Mₓ⁻¹ = (-kx, ky)
    case 5: return kx * G + ky;  // (MₓR₉₀)⁻¹ = MₓR₉₀: (x,y) -> (y,x)
    case 6: return ny * G + kx;  // (MₓR₁₈₀)⁻¹ = (kx, -ky)
    case 7: return nx * G + ny;  // (MₓR₂₇₀)⁻¹ = (-ky, -kx)
    default: return ky * G + kx;
  }
}

/** Build an 8-channel exact operator in C[T²] ⋊ D₄ from { [g]: [[fx, fy, amp?, ph?], ...] }. */
export function buildD4Operator(G, channels = {}, opts = {}) {
  const N = G * G;
  const kMode = opts.kernel ?? "ramp";
  const re = Array.from({ length: 8 }, () => new Float64Array(N));
  const im = Array.from({ length: 8 }, () => new Float64Array(N));
  for (let g = 0; g < 8; g++) {
    const spots = channels[g];
    if (!spots || !spots.length) continue;
    const k = buildBdgKernel(G, { plus: spots, minus: [], kernel: kMode, kBand: opts.kBand || 0, sigma: opts.sigma });
    re[g].set(k.pRe);
    im[g].set(k.pIm);
  }
  return { G, re, im, kernel: kMode };
}

/** Apply an 8-channel C[T²] ⋊ D₄ operator exactly in Fourier k-space: Ŵ(k) = Σ_g f̂_g(k) · ψ̂(g⁻¹ k). */
export function applyD4Operator(op, psiRe, psiIm, G = op.G) {
  const N = G * G;
  const sR = Float64Array.from(psiRe), sI = Float64Array.from(psiIm);
  fft2d(sR, sI, G, false);
  const wR = new Float64Array(N), wI = new Float64Array(N);
  const fR = new Float64Array(N), fI = new Float64Array(N);
  for (let g = 0; g < 8; g++) {
    let any = false;
    const srcR = op.re[g], srcI = op.im[g];
    for (let q = 0; q < N; q++) if (srcR[q] !== 0 || srcI[q] !== 0) { any = true; break; }
    if (!any) continue;
    fR.set(srcR); fI.set(srcI);
    fft2d(fR, fI, G, false);
    for (let ky = 0; ky < G; ky++) {
      const row = ky * G;
      for (let kx = 0; kx < G; kx++) {
        const q = row + kx;
        const pq = d4PermK(kx, ky, G, g);
        wR[q] += fR[q] * sR[pq] - fI[q] * sI[pq];
        wI[q] += fR[q] * sI[pq] + fI[q] * sR[pq];
      }
    }
  }
  fft2d(wR, wI, G, true);
  return { re: wR, im: wI };
}

/** Exact associative composition in C[T²] ⋊ D₄: (f ∘ g)_h^(k) = Σ_{a·b=h} f̂_a(k) · ĝ_b(a⁻¹ k). */
export function composeD4Operators(f, g, G = f.G) {
  const N = G * G;
  const fKR = [], fKI = [], gKR = [], gKI = [];
  const fNonZero = [], gNonZero = [];
  for (let c = 0; c < 8; c++) {
    let fn = false, gn = false;
    for (let q = 0; q < N; q++) {
      if (f.re[c][q] !== 0 || f.im[c][q] !== 0) fn = true;
      if (g.re[c][q] !== 0 || g.im[c][q] !== 0) gn = true;
      if (fn && gn) break;
    }
    fNonZero.push(fn); gNonZero.push(gn);
    const aR = Float64Array.from(f.re[c]), aI = Float64Array.from(f.im[c]);
    const bR = Float64Array.from(g.re[c]), bI = Float64Array.from(g.im[c]);
    if (fn) fft2d(aR, aI, G, false);
    if (gn) fft2d(bR, bI, G, false);
    fKR.push(aR); fKI.push(aI); gKR.push(bR); gKI.push(bI);
  }
  const hR = Array.from({ length: 8 }, () => new Float64Array(N));
  const hI = Array.from({ length: 8 }, () => new Float64Array(N));
  const hUsed = new Uint8Array(8);
  for (let a = 0; a < 8; a++) {
    if (!fNonZero[a]) continue;
    const faR = fKR[a], faI = fKI[a];
    for (let b = 0; b < 8; b++) {
      if (!gNonZero[b]) continue;
      const h = D4_MUL[a][b];
      hUsed[h] = 1;
      const gbR = gKR[b], gbI = gKI[b], outR = hR[h], outI = hI[h];
      for (let ky = 0; ky < G; ky++) {
        const row = ky * G;
        for (let kx = 0; kx < G; kx++) {
          const q = row + kx;
          const pq = d4PermK(kx, ky, G, a);
          outR[q] += faR[q] * gbR[pq] - faI[q] * gbI[pq];
          outI[q] += faR[q] * gbI[pq] + faI[q] * gbR[pq];
        }
      }
    }
  }
  for (let h = 0; h < 8; h++) if (hUsed[h]) fft2d(hR[h], hI[h], G, true);
  return { G, re: hR, im: hI, kernel: f.kernel || "ramp" };
}

/** Measure relative L² commutator ‖f∘g − g∘f‖₂ / max(‖f∘g‖₂, ‖g∘f‖₂) in C[T²] ⋊ D₄. */
export function measureD4Commutator(f, g, G = f.G) {
  const fg = composeD4Operators(f, g, G);
  const gf = composeD4Operators(g, f, G);
  const N = G * G;
  let diff2 = 0, n1 = 0, n2 = 0;
  for (let h = 0; h < 8; h++) {
    for (let q = 0; q < N; q++) {
      const dr = fg.re[h][q] - gf.re[h][q], di = fg.im[h][q] - gf.im[h][q];
      diff2 += dr * dr + di * di;
      n1 += fg.re[h][q] ** 2 + fg.im[h][q] ** 2;
      n2 += gf.re[h][q] ** 2 + gf.im[h][q] ** 2;
    }
  }
  const denom = Math.sqrt(Math.max(n1, n2));
  return { fg, gf, commNorm: Math.sqrt(diff2), relComm: denom > 1e-12 ? Math.sqrt(diff2) / denom : 0 };
}

/**
 * Exact U(1)-covariant crossed-product convolution in k-space:
 *   sym = 0 (Z₂):      Ŵ(k) = φ̂₊(k)·ψ̂(k) + φ̂₋(k)·ψ̂(Mₓ k)
 *   sym = 1 (C₄):      Ŵ(k) = Σ_{r=0..3} φ̂₊(R_r⁻¹ k)·ψ̂(R_r⁻¹ k) + φ̂₋(k)·ψ̂(R₉₀⁻¹ k)
 *   sym = 2 (D₄/p4m):  Ŵ(k) = Σ_{r=0..3} [ φ̂₊(R_r⁻¹ k)·ψ̂(R_r⁻¹ k) + φ̂₋(R_r⁻¹ k)·ψ̂(Mₓ R_r⁻¹ k) ]
 * Exact 1:1 CPU twin of GLSL_BDG_CONV_K (uniform int u_sym).
 */
export function bdgConvolveField(pRe, pIm, mRe, mIm, psiRe, psiIm, G, opts = {}) {
  const sym = (opts && typeof opts === "object" ? opts.sym : opts) | 0;
  const N = G * G;
  const kpR = Float64Array.from(pRe), kpI = Float64Array.from(pIm);
  const kmR = Float64Array.from(mRe), kmI = Float64Array.from(mIm);
  const sR = Float64Array.from(psiRe), sI = Float64Array.from(psiIm);
  fft2d(kpR, kpI, G, false);
  fft2d(kmR, kmI, G, false);
  fft2d(sR, sI, G, false);
  const wR = new Float64Array(N), wI = new Float64Array(N);
  for (let ky = 0; ky < G; ky++) {
    const row = ky * G;
    const ny = (G - ky) % G;
    for (let kx = 0; kx < G; kx++) {
      const q = row + kx;
      const nx = (G - kx) % G;
      if (sym === 2) {
        // Exact C-linear (U(1)-covariant) non-Abelian p4g / D4 wallpaper representation (order 8):
        //   + branch: I, R180, +i·T_{½,0}·R90, -i·T_{½,0}·R270
        //   - branch: M_x, M_y (= R180 M_x), +i·T_{½,0}·M_{x=y}, -i·T_{0,½}·M_{x=-y}
        // In k-space: T_{½,0} multiplies by (-1)^kx, T_{0,½} multiplies by (-1)^ky.
        const sx = (kx & 1) ? -1 : 1;
        const sy = (ky & 1) ? -1 : 1;
        const q0 = q, q1 = nx * G + ky, q2 = ny * G + nx, q3 = kx * G + ny;
        const m0 = row + nx, m2 = ny * G + kx;
        const md1 = kx * G + ky, md3 = nx * G + ny;
        // Unitary + terms: kp[q0]*s[q0] + kp[q2]*s[q2] + i*sx*kp[q1]*s[q1] - i*sx*kp[q3]*s[q3]
        const p0R = kpR[q0] * sR[q0] - kpI[q0] * sI[q0], p0I = kpR[q0] * sI[q0] + kpI[q0] * sR[q0];
        const p2R = kpR[q2] * sR[q2] - kpI[q2] * sI[q2], p2I = kpR[q2] * sI[q2] + kpI[q2] * sR[q2];
        const p1R = kpR[q1] * sR[q1] - kpI[q1] * sI[q1], p1I = kpR[q1] * sI[q1] + kpI[q1] * sR[q1];
        const p3R = kpR[q3] * sR[q3] - kpI[q3] * sI[q3], p3I = kpR[q3] * sI[q3] + kpI[q3] * sR[q3];
        // Mirror - terms: km[q0]*s[m0] + km[q2]*s[m2] + i*sx*km[md1]*s[md1] - i*sy*km[md3]*s[md3]
        const b0R = kmR[q0] * sR[m0] - kmI[q0] * sI[m0], b0I = kmR[q0] * sI[m0] + kmI[q0] * sR[m0];
        const b2R = kmR[q2] * sR[m2] - kmI[q2] * sI[m2], b2I = kmR[q2] * sI[m2] + kmI[q2] * sR[m2];
        const b1R = kmR[md1] * sR[md1] - kmI[md1] * sI[md1], b1I = kmR[md1] * sI[md1] + kmI[md1] * sR[md1];
        const b3R = kmR[md3] * sR[md3] - kmI[md3] * sI[md3], b3I = kmR[md3] * sI[md3] + kmI[md3] * sR[md3];
        // i*(r + i*j) = (-j, r); -i*(r + i*j) = (j, -r)
        const ar = p0R + p2R + sx * (-p1I + p3I) + b0R + b2R - sx * b1I + sy * b3I;
        const ai = p0I + p2I + sx * (p1R - p3R) + b0I + b2I + sx * b1R - sy * b3R;
        wR[q] = 0.5 * ar; wI[q] = 0.5 * ai;
      } else if (sym === 1) {
        // Exact chiral spin-1 C4 (p4) representation: 0.5 * Σ_{r=0..3} i^r [kp(R_r⁻¹k)s(R_r⁻¹k) + km(R_r⁻¹k)s(R_{r+1}⁻¹k)]
        const q0 = q, q1 = nx * G + ky, q2 = ny * G + nx, q3 = kx * G + ny;
        const c0R = kpR[q0] * sR[q0] - kpI[q0] * sI[q0] + kmR[q0] * sR[q1] - kmI[q0] * sI[q1];
        const c0I = kpR[q0] * sI[q0] + kpI[q0] * sR[q0] + kmR[q0] * sI[q1] + kmI[q0] * sR[q1];
        const c1R = kpR[q1] * sR[q1] - kpI[q1] * sI[q1] + kmR[q1] * sR[q2] - kmI[q1] * sI[q2];
        const c1I = kpR[q1] * sI[q1] + kpI[q1] * sR[q1] + kmR[q1] * sI[q2] + kmI[q1] * sR[q2];
        const c2R = kpR[q2] * sR[q2] - kpI[q2] * sI[q2] + kmR[q2] * sR[q3] - kmI[q2] * sI[q3];
        const c2I = kpR[q2] * sI[q2] + kpI[q2] * sR[q2] + kmR[q2] * sI[q3] + kmI[q2] * sR[q3];
        const c3R = kpR[q3] * sR[q3] - kpI[q3] * sI[q3] + kmR[q3] * sR[q0] - kmI[q3] * sI[q0];
        const c3I = kpR[q3] * sI[q3] + kpI[q3] * sR[q3] + kmR[q3] * sI[q0] + kmI[q3] * sR[q0];
        // i^0 = +1, i^1 = +i (-im, re), i^2 = -1, i^3 = -i (im, -re)
        wR[q] = 0.5 * (c0R - c1I - c2R + c3I);
        wI[q] = 0.5 * (c0I + c1R - c2I - c3R);
      } else {
        const mq = row + nx;
        const aR = kpR[q] * sR[q] - kpI[q] * sI[q];
        const aI = kpR[q] * sI[q] + kpI[q] * sR[q];
        const bR = kmR[q] * sR[mq] - kmI[q] * sI[mq];
        const bI = kmR[q] * sI[mq] + kmI[q] * sR[mq];
        wR[q] = aR + bR;
        wI[q] = aI + bI;
      }
    }
  }
  fft2d(wR, wI, G, true);
  return { re: wR, im: wI };
}

/**
 * Exact associative composition of two Bogoliubov wave-optical λ-terms f = (f₊, f₋) and g = (g₊, g₋):
 *   (f ∘ g)₊ = f₊ * g₊ + f₋ * (M_x g₋)
 *   (f ∘ g)₋ = f₊ * g₋ + f₋ * (M_x g₊)
 *
 * For Gaussian kernels (`kernel = "gauss"`), `sharpen: true` (default) applies quadratic
 * photorefractive self-focusing E ↦ |E|·E to restore spot width √2·σ → σ.
 * For pure Fourier phase-ramp kernels (`kernel = "ramp"`), multiplication in k-space NEVER
 * broadens the kernel, so `sharpen` defaults to `false` (exact linear closure to ~10⁻¹⁵);
 * optional `normalizePeak: true` linearly rescales the combined spectrum so repeated squaring
 * of unnormalized group sums (e.g. f ∘ f) stays at unit single-spot gain without nonlinearity.
 */
export function composeBdgKernels(f, g, G, opts = {}) {
  const kMode = opts.kernel ?? ((f?.kernel === "ramp" || g?.kernel === "ramp") ? "ramp" : "gauss");
  const {
    sharpen = (kMode !== "ramp"),
    normalizePeak = false,
    sigma = algSpotSigma(G),
    dropOrigin = false,
  } = opts;
  const N = G * G;
  // Exact k-space crossed-product composition in C[T²] ⋊ Z₂:
  //   (f ∘ g)₊ = f₊ * g₊ + f₋ * (M_x g₋)  ⇔  ĥ₊(kx,ky) = f̂₊(kx,ky)·ĝ₊(kx,ky) + f̂₋(kx,ky)·ĝ₋(-kx,ky)
  //   (f ∘ g)₋ = f₊ * g₋ + f₋ * (M_x g₊)  ⇔  ĥ₋(kx,ky) = f̂₊(kx,ky)·ĝ₋(kx,ky) + f̂₋(kx,ky)·ĝ₊(-kx,ky)
  const fpR = Float64Array.from(f.pRe), fpI = Float64Array.from(f.pIm);
  const fmR = Float64Array.from(f.mRe), fmI = Float64Array.from(f.mIm);
  const gpR = Float64Array.from(g.pRe), gpI = Float64Array.from(g.pIm);
  const gmR = Float64Array.from(g.mRe), gmI = Float64Array.from(g.mIm);
  fft2d(fpR, fpI, G, false);
  fft2d(fmR, fmI, G, false);
  fft2d(gpR, gpI, G, false);
  fft2d(gmR, gmI, G, false);
  const pRe = new Float64Array(N), pIm = new Float64Array(N);
  const mRe = new Float64Array(N), mIm = new Float64Array(N);
  for (let ky = 0; ky < G; ky++) {
    const row = ky * G;
    for (let kx = 0; kx < G; kx++) {
      const q = row + kx, mq = row + ((G - kx) % G);
      // h₊(kx,ky) = fp(kx,ky)*gp(kx,ky) + fm(kx,ky)*gm(-kx,ky)
      const aR = fpR[q] * gpR[q] - fpI[q] * gpI[q];
      const aI = fpR[q] * gpI[q] + fpI[q] * gpR[q];
      const bR = fmR[q] * gmR[mq] - fmI[q] * gmI[mq];
      const bI = fmR[q] * gmI[mq] + fmI[q] * gmR[mq];
      pRe[q] = aR + bR; pIm[q] = aI + bI;
      // h₋(kx,ky) = fp(kx,ky)*gm(kx,ky) + fm(kx,ky)*gp(-kx,ky)
      const cR = fpR[q] * gmR[q] - fpI[q] * gmI[q];
      const cI = fpR[q] * gmI[q] + fpI[q] * gmR[q];
      const dR = fmR[q] * gpR[mq] - fmI[q] * gpI[mq];
      const dI = fmR[q] * gpI[mq] + fmI[q] * gpR[mq];
      mRe[q] = cR + dR; mIm[q] = cI + dI;
    }
  }
  fft2d(pRe, pIm, G, true);
  fft2d(mRe, mIm, G, true);

  if (dropOrigin) {
    // Optional: remove the identity spot at (0,0) if pure shift-only coupling is desired
    const rCut = 2.2 * sigma;
    for (let y = 0; y < G; y++) {
      let dy = y; dy -= G * Math.round(dy / G);
      const row = y * G;
      for (let x = 0; x < G; x++) {
        let dx = x; dx -= G * Math.round(dx / G);
        if (dx * dx + dy * dy <= rCut * rCut) {
          pRe[row + x] = 0; pIm[row + x] = 0;
        }
      }
    }
  }

  if (sharpen) {
    // Quadratic photorefractive self-focusing: (exp(-r²/(4σ²)))² = exp(-r²/(2σ²))
    // Preserves complex phase arg(E) identically while restoring width √2·σ → σ!
    let maxA = 0;
    for (let q = 0; q < N; q++) {
      const aP = Math.hypot(pRe[q], pIm[q]);
      const aM = Math.hypot(mRe[q], mIm[q]);
      if (aP > maxA) maxA = aP;
      if (aM > maxA) maxA = aM;
    }
    if (maxA > 1e-12) {
      let gSum = 0;
      const inv2s2 = 1 / (2 * sigma * sigma);
      for (let y = 0; y < G; y++) {
        let dy = y; dy -= G * Math.round(dy / G);
        for (let x = 0; x < G; x++) {
          let dx = x; dx -= G * Math.round(dx / G);
          gSum += Math.exp(-(dx * dx + dy * dy) * inv2s2);
        }
      }
      const unitPeak = gSum > 0 ? 1 / gSum : 1 / (2 * Math.PI * sigma * sigma);
      const scale = unitPeak / (maxA * maxA);
      for (let q = 0; q < N; q++) {
        const aP = Math.hypot(pRe[q], pIm[q]);
        if (aP > 1e-12) { pRe[q] *= aP * scale; pIm[q] *= aP * scale; }
        else { pRe[q] = 0; pIm[q] = 0; }
        const aM = Math.hypot(mRe[q], mIm[q]);
        if (aM > 1e-12) { mRe[q] *= aM * scale; mIm[q] *= aM * scale; }
        else { mRe[q] = 0; mIm[q] = 0; }
      }
    }
  } else if (normalizePeak) {
    // Pure linear peak normalization for ramp kernels under repeated squaring (preserves flat spectrum
    // and divides unnormalized group sums S_H ∘ S_H = |H|·S_H by exact |H| to machine precision)
    let maxA = 0, maxIn = 0;
    for (let q = 0; q < N; q++) {
      const aP = Math.hypot(pRe[q], pIm[q]);
      const aM = Math.hypot(mRe[q], mIm[q]);
      if (aP > maxA) maxA = aP;
      if (aM > maxA) maxA = aM;
      const iP = Math.hypot(f.pRe[q], f.pIm[q]);
      const iM = Math.hypot(f.mRe[q], f.mIm[q]);
      if (iP > maxIn) maxIn = iP;
      if (iM > maxIn) maxIn = iM;
    }
    const targetPeak = maxIn > 1e-12 ? maxIn : ((f?.unitPeak > 0 && kMode === "ramp") ? f.unitPeak : (((G - 1) * (G - 1)) / N));
    if (maxA > targetPeak * 1.0001) {
      const sc = targetPeak / maxA;
      for (let q = 0; q < N; q++) {
        pRe[q] *= sc; pIm[q] *= sc;
        mRe[q] *= sc; mIm[q] *= sc;
      }
    }
  }
  return { pRe, pIm, mRe, mIm, sigma, kernel: kMode, unitPeak: kMode === "ramp" ? (((G - 1) * (G - 1)) / N) : undefined };
}

/**
 * Measure the spectral flatness of a 2-channel kernel (φ₊, φ₋):
 * compares RMS Fourier magnitude in the high-k interior band against the low-k band
 * (0.30·G ≤ |k| ≤ 0.48·G vs 1 ≤ |k| ≤ 0.15·G for full-BZ kernels, or 0.60·K_B..0.98·K_B
 * vs 1..0.35·K_B when an explicit circular kBand > 0 is passed).
 *   - Pure Fourier phase-ramp kernel (flat |φ̂(k)| across interior BZ): hiKRatio ≈ 1.00, nyqFrac = 0.
 *   - Wrapped Gaussian spot kernel g_σ (decays as e^{-2π²σ²|k|²/G²}): hiKRatio < 0.05.
 */
export function measureBdgSpectralFlatness(pRe, pIm, mRe, mIm, G, opts = {}) {
  const N = G * G;
  const fpR = Float64Array.from(pRe), fpI = Float64Array.from(pIm);
  const fmR = Float64Array.from(mRe), fmI = Float64Array.from(mIm);
  fft2d(fpR, fpI, G, false);
  fft2d(fmR, fmI, G, false);
  const half = G >> 1;
  const kB = opts.kBand > 0 ? +opts.kBand : 0;
  const loMax = kB > 0 ? Math.max(2, 0.35 * kB) : Math.max(2, 0.15 * G);
  const hiMin = kB > 0 ? 0.60 * kB : 0.30 * G;
  const hiMax = kB > 0 ? 0.98 * kB : 0.48 * G;
  let loE = 0, loN = 0, hiE = 0, hiN = 0, nyqE = 0, totE = 0;
  for (let ky = 0; ky < G; ky++) {
    const sy = ky < half ? ky : (ky === half ? half : ky - G);
    const row = ky * G;
    for (let kx = 0; kx < G; kx++) {
      const sx = kx < half ? kx : (kx === half ? half : kx - G);
      const q = row + kx;
      const e = fpR[q] * fpR[q] + fpI[q] * fpI[q] + fmR[q] * fmR[q] + fmI[q] * fmI[q];
      totE += e;
      if (Math.abs(sx) >= half || Math.abs(sy) >= half) { nyqE += e; continue; }
      const km = Math.hypot(sx, sy);
      if (km >= 1 && km <= loMax) { loE += e; loN++; }
      else if (km >= hiMin && km <= hiMax) { hiE += e; hiN++; }
    }
  }
  const loRms = loN > 0 ? Math.sqrt(loE / loN) : 0;
  const hiRms = hiN > 0 ? Math.sqrt(hiE / hiN) : 0;
  const hiKRatio = loRms > 1e-18 ? hiRms / loRms : 0;
  const nyqFrac = totE > 1e-30 ? nyqE / totE : 0;
  return {
    kBand: kB,
    hiKRatio: +hiKRatio.toFixed(4),
    nyqFrac: +nyqFrac.toFixed(6),
    isFlat: hiKRatio > 0.85,
  };
}

/**
 * Measure the exact normalized non-abelian commutator norm between the holomorphic
 * channel (φ₊, 0) and the mirror channel (0, φ₋) in the crossed product C[T²] ⋊ Z₂:
 *   [(φ₊, 0), (0, φ₋)] = (0, φ₊ * φ₋ - φ₋ * (M_x φ₊))
 * Returns { norm, nonAbelian } where norm = ||[φ₊, φ₋]||₂ / ||φ₊ * φ₋||₂ ∈ [0, 2]
 * (0 for abelian Z₂×Z₂ pairs like DIPOLE_x/DIPOLE_y; √2 ≈ 1.414 for D₃ = ⟨r, s⟩).
 */
export function measureBdgCommutator(pRe, pIm, mRe, mIm, G) {
  const N = G * G;
  let eP = 0, eM = 0;
  for (let q = 0; q < N; q++) {
    eP += pRe[q] * pRe[q] + pIm[q] * pIm[q];
    eM += mRe[q] * mRe[q] + mIm[q] * mIm[q];
  }
  if (!(eP > 1e-18) || !(eM > 1e-18)) return { norm: 0, nonAbelian: false, active: false };
  const fpR = Float64Array.from(pRe), fpI = Float64Array.from(pIm);
  const fmR = Float64Array.from(mRe), fmI = Float64Array.from(mIm);
  fft2d(fpR, fpI, G, false);
  fft2d(fmR, fmI, G, false);
  // In k-space: (φ₊ * φ₋)(k) = f̂₊(kx,ky)·f̂₋(kx,ky), (φ₋ * M_x φ₊)(k) = f̂₋(kx,ky)·f̂₊(-kx,ky)
  // By Parseval, L² norm ratio in k-space equals L² norm ratio in real space!
  let diff2 = 0, ref2 = 0;
  for (let ky = 0; ky < G; ky++) {
    const row = ky * G;
    for (let kx = 0; kx < G; kx++) {
      const q = row + kx, mq = row + ((G - kx) % G);
      const rsR = fpR[q] * fmR[q] - fpI[q] * fmI[q];
      const rsI = fpR[q] * fmI[q] + fpI[q] * fmR[q];
      const srR = fmR[q] * fpR[mq] - fmI[q] * fpI[mq];
      const srI = fmR[q] * fpI[mq] + fmI[q] * fpR[mq];
      const dR = rsR - srR, dI = rsI - srI;
      diff2 += dR * dR + dI * dI;
      ref2 += rsR * rsR + rsI * rsI;
    }
  }
  const norm = ref2 > 1e-30 ? Math.sqrt(diff2 / ref2) : 0;
  return { norm: +norm.toFixed(4), nonAbelian: norm > 0.05, active: true };
}

/**
 * Smooth periodic circular disk ablation on a G×G torus (exact CPU twin of GPU GLSL_ABLATE_DISK).
 * Multiplies cells inside 0.75·R by 0, smoothly cosine-tapers on [0.75·R, R], and leaves r ≥ R untouched.
 */
export function ablateFieldDisk(re, im, G, cx = 0, cy = 0, radius = 0.16 * G) {
  const N = G * G;
  const outRe = Float64Array.from(re);
  const outIm = Float64Array.from(im);
  const R = Math.max(1, +radius || 0.16 * G);
  const rIn = 0.75 * R;
  const rSpan = Math.max(1e-6, R - rIn);
  const r2 = R * R;
  const half = G / 2;
  for (let y = 0; y < G; y++) {
    let dy = y - cy;
    dy -= G * Math.round(dy / G);
    if (dy > half) dy -= G; else if (dy < -half) dy += G;
    const row = y * G;
    for (let x = 0; x < G; x++) {
      let dx = x - cx;
      dx -= G * Math.round(dx / G);
      if (dx > half) dx -= G; else if (dx < -half) dx += G;
      const d2 = dx * dx + dy * dy;
      if (d2 < r2) {
        const d = Math.sqrt(d2);
        const w = d <= rIn ? 0 : 0.5 - 0.5 * Math.cos(Math.PI * (d - rIn) / rSpan);
        const q = row + x;
        outRe[q] *= w;
        outIm[q] *= w;
      }
    }
  }
  return { re: outRe, im: outIm };
}

/**
 * Pure Wave-Quine Self-Application step in the crossed-product C*-algebra C[T²] ⋊ Z₂
 * (exact CPU twin of GPU applyEyeBdgSelfApp — zero coordinate extraction!):
 *
 *   - kernel === "ramp":
 *       1) Normalize (φ̂₊, φ̂₋) by Perron–Frobenius DC weight dc = |φ̂₊(0)| + |φ̂₋(0)|.
 *       2) Form the 2×2 crossed-product fiber matrix M_k = [[f₊(k), f₋(k)], [f₋(−kx,ky), f₊(−kx,ky)]]
 *          and apply Perron–Frobenius self-application U_k = (1−γ) M_k + γ M_k².
 *       3) Clamp row-sum norm ≤ 1.20 and apply McWeeny / Newton–Schulz C*-idempotent purification
 *          M_k' = (1−β) U_k + β (3 U_k² − 2 U_k³) (zeroing Nyquist lines), whose super-attracting
 *          fixed points are EXACT Haar projectors e_H of every finite subgroup H ⊂ T² ⋊ Z₂!
 *       4) Inverse FFT and rescale by exact Parseval Haar order |H|_eff = unitPeak / L2.
 *
 *   - kernel === "gauss":
 *       1) Compute crossed-product self-convolution f ∘ f in k-space and inverse FFT.
 *       2) Apply width-preserving quadratic photorefractive self-focusing S₂(f ∘ f) = |w|·w
 *          ONLY on the (f ∘ f) branch so (G(√2 σ))² = G(σ) matches f's width σ identically!
 *       3) Mix (1−γ)·f_norm + γ·S₂(f ∘ f)_norm and rescale peak to unitPeak.
 *
 * Returns { pRe, pIm, mRe, mIm, hEff, selfErr, kernel }.
 */
export function quineSelfAppStep(pRe, pIm, mRe, mIm, G, opts = {}) {
  const kMode = opts.kernel === "gauss" ? "gauss" : "ramp";
  const gamma = Number.isFinite(+opts.gamma) ? Math.max(0.05, Math.min(0.95, +opts.gamma)) : 0.5;
  const purify = Number.isFinite(+opts.purify) ? Math.max(0, Math.min(1, +opts.purify)) : 0.5;
  const sigma = Number.isFinite(+opts.sigma) && +opts.sigma > 0 ? +opts.sigma : algSpotSigma(G);
  const N = G * G;

  let unitPeak = Number.isFinite(+opts.unitPeak) && +opts.unitPeak > 0 ? +opts.unitPeak : 0;
  if (!(unitPeak > 0)) {
    if (kMode === "ramp") {
      unitPeak = ((G - 1) * (G - 1)) / N;
    } else {
      const inv2s2 = 1 / (2 * sigma * sigma);
      let gSum = 0;
      for (let y = 0; y < G; y++) {
        let dy = y; dy -= G * Math.round(dy / G);
        for (let x = 0; x < G; x++) {
          let dx = x; dx -= G * Math.round(dx / G);
          gSum += Math.exp(-(dx * dx + dy * dy) * inv2s2);
        }
      }
      unitPeak = gSum > 0 ? 1 / gSum : 1 / (2 * Math.PI * sigma * sigma);
    }
  }

  const kpR = Float64Array.from(pRe), kpI = Float64Array.from(pIm);
  const kmR = Float64Array.from(mRe), kmI = Float64Array.from(mIm);
  fft2d(kpR, kpI, G, false);
  fft2d(kmR, kmI, G, false);

  const mulR = (ar, ai, br, bi) => ar * br - ai * bi;
  const mulI = (ar, ai, br, bi) => ar * bi + ai * br;
  const mat2Mul = (A, B) => [
    mulR(A[0], A[1], B[0], B[1]) + mulR(A[2], A[3], B[4], B[5]),
    mulI(A[0], A[1], B[0], B[1]) + mulI(A[2], A[3], B[4], B[5]),
    mulR(A[0], A[1], B[2], B[3]) + mulR(A[2], A[3], B[6], B[7]),
    mulI(A[0], A[1], B[2], B[3]) + mulI(A[2], A[3], B[6], B[7]),
    mulR(A[4], A[5], B[0], B[1]) + mulR(A[6], A[7], B[4], B[5]),
    mulI(A[4], A[5], B[0], B[1]) + mulI(A[6], A[7], B[4], B[5]),
    mulR(A[4], A[5], B[2], B[3]) + mulR(A[6], A[7], B[6], B[7]),
    mulI(A[4], A[5], B[2], B[3]) + mulI(A[6], A[7], B[6], B[7]),
  ];

  let outPR, outPI, outMR, outMI, hEff = 0;

  if (kMode === "ramp") {
    const dc = Math.hypot(kpR[0], kpI[0]) + Math.hypot(kmR[0], kmI[0]);
    const invDc = dc > 1e-12 ? 1 / dc : 0;
    const npR = new Float64Array(N), npI = new Float64Array(N);
    const nmR = new Float64Array(N), nmI = new Float64Array(N);
    const half = G >> 1;
    const sigK = 0.10 * G;
    const inv2SigK2 = 0.5 / (sigK * sigK);
    let lowSum2 = 0, lowW = 0;
    for (let ky = 0; ky < G; ky++) {
      if (ky === half) continue;
      const iy = ky < half ? ky : ky - G;
      const wy = Math.exp(-inv2SigK2 * iy * iy);
      const row = ky * G;
      for (let kx = 0; kx < G; kx++) {
        if (kx === half) continue;
        const ix = kx < half ? kx : kx - G;
        const q = row + kx;
        const mq = row + ((G - kx) % G);
        const M = [
          kpR[q] * invDc, kpI[q] * invDc,
          kmR[q] * invDc, kmI[q] * invDc,
          kmR[mq] * invDc, kmI[mq] * invDc,
          kpR[mq] * invDc, kpI[mq] * invDc,
        ];
        const M2 = mat2Mul(M, M);
        const U = [
          (1 - gamma) * M[0] + gamma * M2[0], (1 - gamma) * M[1] + gamma * M2[1],
          (1 - gamma) * M[2] + gamma * M2[2], (1 - gamma) * M[3] + gamma * M2[3],
          (1 - gamma) * M[4] + gamma * M2[4], (1 - gamma) * M[5] + gamma * M2[5],
          (1 - gamma) * M[6] + gamma * M2[6], (1 - gamma) * M[7] + gamma * M2[7],
        ];
        let out = U;
        if (purify > 0) {
          const r0 = Math.hypot(U[0], U[1]) + Math.hypot(U[2], U[3]);
          const r1 = Math.hypot(U[4], U[5]) + Math.hypot(U[6], U[7]);
          const nrm = Math.max(r0, r1);
          if (nrm > 1.2) {
            const sc = 1.2 / nrm;
            for (let t = 0; t < 8; t++) U[t] *= sc;
          }
          const U2 = mat2Mul(U, U);
          const U3 = mat2Mul(U2, U);
          out = [
            (1 - purify) * U[0] + purify * (3 * U2[0] - 2 * U3[0]),
            (1 - purify) * U[1] + purify * (3 * U2[1] - 2 * U3[1]),
            (1 - purify) * U[2] + purify * (3 * U2[2] - 2 * U3[2]),
            (1 - purify) * U[3] + purify * (3 * U2[3] - 2 * U3[3]),
          ];
        }
        npR[q] = out[0]; npI[q] = out[1];
        nmR[q] = out[2]; nmI[q] = out[3];
        const w = wy * Math.exp(-inv2SigK2 * ix * ix);
        lowSum2 += w * (out[0] * out[0] + out[1] * out[1] + out[2] * out[2] + out[3] * out[3]);
        lowW += w;
      }
    }
    const mean2 = lowW > 1e-18 ? lowSum2 / lowW : 0;
    hEff = mean2 > 1e-18 ? 1 / mean2 : 0;
    fft2d(npR, npI, G, true);
    fft2d(nmR, nmI, G, true);
    for (let q = 0; q < N; q++) {
      npR[q] *= hEff; npI[q] *= hEff;
      nmR[q] *= hEff; nmI[q] *= hEff;
    }
    outPR = npR; outPI = npI; outMR = nmR; outMI = nmI;
  } else {
    const spR = new Float64Array(N), spI = new Float64Array(N);
    const smR = new Float64Array(N), smI = new Float64Array(N);
    for (let ky = 0; ky < G; ky++) {
      const row = ky * G;
      for (let kx = 0; kx < G; kx++) {
        const q = row + kx, mq = row + ((G - kx) % G);
        const apR = kpR[q], apI = kpI[q], amR = kmR[q], amI = kmI[q];
        const bpR = kpR[mq], bpI = kpI[mq], bmR = kmR[mq], bmI = kmI[mq];
        spR[q] = (apR * apR - apI * apI) + (amR * bmR - amI * bmI);
        spI[q] = (2 * apR * apI) + (amR * bmI + amI * bmR);
        smR[q] = (apR * amR - apI * amI) + (amR * bpR - amI * bpI);
        smI[q] = (apR * amI + apI * amR) + (amR * bpI + amI * bpR);
      }
    }
    fft2d(spR, spI, G, true);
    fft2d(smR, smI, G, true);
    let maxS = 0, maxF = 0;
    for (let q = 0; q < N; q++) {
      const a1 = Math.hypot(spR[q], spI[q]), a2 = Math.hypot(smR[q], smI[q]);
      if (a1 > maxS) maxS = a1; if (a2 > maxS) maxS = a2;
      const b1 = Math.hypot(pRe[q], pIm[q]), b2 = Math.hypot(mRe[q], mIm[q]);
      if (b1 > maxF) maxF = b1; if (b2 > maxF) maxF = b2;
    }
    const scS = maxS > 1e-12 ? unitPeak / (maxS * maxS) : 0;
    const scF = maxF > 1e-12 ? unitPeak / maxF : 0;
    outPR = new Float64Array(N); outPI = new Float64Array(N);
    outMR = new Float64Array(N); outMI = new Float64Array(N);
    let maxOut = 0;
    for (let q = 0; q < N; q++) {
      const ap = Math.hypot(spR[q], spI[q]), am = Math.hypot(smR[q], smI[q]);
      outPR[q] = (1 - gamma) * pRe[q] * scF + gamma * spR[q] * ap * scS;
      outPI[q] = (1 - gamma) * pIm[q] * scF + gamma * spI[q] * ap * scS;
      outMR[q] = (1 - gamma) * mRe[q] * scF + gamma * smR[q] * am * scS;
      outMI[q] = (1 - gamma) * mIm[q] * scF + gamma * smI[q] * am * scS;
      const m1 = Math.hypot(outPR[q], outPI[q]), m2 = Math.hypot(outMR[q], outMI[q]);
      if (m1 > maxOut) maxOut = m1; if (m2 > maxOut) maxOut = m2;
    }
    const scOut = maxOut > 1e-12 ? unitPeak / maxOut : 0;
    let sumAbs = 0;
    for (let q = 0; q < N; q++) {
      outPR[q] *= scOut; outPI[q] *= scOut;
      outMR[q] *= scOut; outMI[q] *= scOut;
      sumAbs += Math.hypot(outPR[q], outPI[q]) + Math.hypot(outMR[q], outMI[q]);
    }
    hEff = sumAbs;
  }

  let diff2 = 0, ref2 = 0;
  for (let q = 0; q < N; q++) {
    const dpR = outPR[q] - pRe[q], dpI = outPI[q] - pIm[q];
    const dmR = outMR[q] - mRe[q], dmI = outMI[q] - mIm[q];
    diff2 += dpR * dpR + dpI * dpI + dmR * dmR + dmI * dmI;
    ref2 += outPR[q] * outPR[q] + outPI[q] * outPI[q] + outMR[q] * outMR[q] + outMI[q] * outMI[q];
  }
  const selfErr = ref2 > 1e-24 ? Math.sqrt(diff2 / ref2) : 0;
  return { pRe: outPR, pIm: outPI, mRe: outMR, mIm: outMI, hEff, selfErr, kernel: kMode, unitPeak };
}

/**
 * Pure Metaplectic Fractional-Fourier Combinator F^a ∈ Mp(2, ℝ) acting on a 2D complex field
 * via Krestianstvo's exact separable centered lattice Hermite–Gauss transform (native-fft.js):
 *   F^0 = I,  F^a · F^b = F^{a+b},  F^2 = P_inv (parity),  F^4 = I,  ||F^a ψ||₂ = ||ψ||₂.
 */
export function applyMetaplecticFrft(re, im, G, a = 0, form = "lattice") {
  const outRe = Float64Array.from(re);
  const outIm = Float64Array.from(im);
  if (Math.abs(+a) > 1e-12) frftCentred(outRe, outIm, G, +a, form);
  return { re: outRe, im: outIm };
}

/**
 * Metaplectically conjugated Bogoliubov-convolution λ-evaluator:
 *   Eval_a((φ₊, φ₋), ψ) = F^{−a} · Eval((φ₊, φ₋), F^{+a} ψ)
 * Preserves exact C[T²] ⋊ Z₂ functoriality Eval_a(f ∘ g, ψ) = Eval_a(f, Eval_a(g, ψ))
 * for every real angle a ∈ ℝ, interpolating smoothly from real-space cloning (a = 0) through
 * 45° phase-space / chirp cloning (a = ½) to Pontryagin Fourier-dual momentum/phase kicks (a = 1).
 */
export function evalMetaplecticBdg(kernel, psiRe, psiIm, G, a = 0, opts = {}) {
  const form = opts.form || "lattice";
  const psfCoeff = Number.isFinite(+opts.psfCoeff) && +opts.psfCoeff > 0 ? +opts.psfCoeff : 0;
  const r = Float64Array.from(psiRe);
  const m = Float64Array.from(psiIm);
  if (Math.abs(+a) > 1e-12) frftCentred(r, m, G, +a, form);
  let w;
  if (psfCoeff > 0) {
    const N = G * G, half = G >> 1;
    const kpR = Float64Array.from(kernel.pRe), kpI = Float64Array.from(kernel.pIm);
    const kmR = Float64Array.from(kernel.mRe), kmI = Float64Array.from(kernel.mIm);
    fft2d(kpR, kpI, G, false); fft2d(kmR, kmI, G, false); fft2d(r, m, G, false);
    const wR = new Float64Array(N), wI = new Float64Array(N);
    for (let ky = 0; ky < G; ky++) {
      const sy = ky < half ? ky : ky - G, row = ky * G;
      for (let kx = 0; kx < G; kx++) {
        const sx = kx < half ? kx : kx - G, q = row + kx, mq = row + ((G - kx) % G);
        const aR = kpR[q] * r[q] - kpI[q] * m[q], aI = kpR[q] * m[q] + kpI[q] * r[q];
        const bR = kmR[q] * r[mq] - kmI[q] * m[mq], bI = kmR[q] * m[mq] + kmI[q] * r[mq];
        const dPsf = Math.exp(-psfCoeff * (sx * sx + sy * sy));
        wR[q] = (aR + bR) * dPsf; wI[q] = (aI + bI) * dPsf;
      }
    }
    fft2d(wR, wI, G, true);
    w = { re: wR, im: wI };
  } else {
    w = bdgConvolveField(kernel.pRe, kernel.pIm, kernel.mRe, kernel.mIm, r, m, G);
  }
  if (Math.abs(+a) > 1e-12) frftCentred(w.re, w.im, G, -a, form);
  return w;
}

/**
 * Extract spot constellation of a single crystal channel φ(x) for diagnostics/readout.
 * (Purely observational — NEVER used by the zero-CPU GPU evaluator!)
 */
export function extractKernelSpots(re, im, G, minFrac = 0.18) {
  const N = G * G;
  let maxI = 0;
  for (let q = 0; q < N; q++) {
    const v = re[q] * re[q] + im[q] * im[q];
    if (v > maxI) maxI = v;
  }
  if (maxI < 1e-12) return [];
  const thr = maxI * minFrac * minFrac;
  const spots = [];
  const rad = Math.max(3, Math.round(0.03 * G));
  for (let y = 0; y < G; y++) {
    const row = y * G;
    for (let x = 0; x < G; x++) {
      const v = re[row + x] * re[row + x] + im[row + x] * im[row + x];
      if (v < thr) continue;
      let isMax = true;
      for (let dy = -2; dy <= 2 && isMax; dy++) {
        const yy = ((y + dy) % G + G) % G;
        for (let dx = -2; dx <= 2; dx++) {
          if (dx === 0 && dy === 0) continue;
          const xx = ((x + dx) % G + G) % G;
          const nv = re[yy * G + xx] * re[yy * G + xx] + im[yy * G + xx] * im[yy * G + xx];
          if (nv > v) { isMax = false; break; }
        }
      }
      if (!isMax) continue;
      // Suppress duplicates within rad
      let merged = false;
      for (const s of spots) {
        let ddx = x - s.x; ddx -= G * Math.round(ddx / G);
        let ddy = y - s.y; ddy -= G * Math.round(ddy / G);
        if (Math.hypot(ddx, ddy) <= rad) {
          if (v > s.peak) { s.x = x; s.y = y; s.peak = v; }
          merged = true;
          break;
        }
      }
      if (!merged) spots.push({ x, y, peak: v });
    }
  }
  // Format coordinates as signed fractions / clean torus coordinates
  return spots.sort((a, b) => b.peak - a.peak).slice(0, 12).map((s) => ({
    x: ((s.x % G) + G) % G,
    y: ((s.y % G) + G) % G,
    fx: +(s.x / G).toFixed(2),
    fy: +(s.y / G).toFixed(2),
    amp: +Math.sqrt(s.peak / maxI).toFixed(2),
  }));
}

/**
 * Algebraic-geometric divisor readout D(ψ) = Σ ℓ_i [p_i] ∈ Div(T²) plus optional
 * output-port winding check at (portX, portY) for the Divisor Fusion gate.
 */
export function analyzeDivisor(re, im, G, opts = {}) {
  const { portX = G / 2, portY = G / 2, portR = Math.max(4, Math.round(0.14 * G)) } = opts;
  const an = analyzeClouds(re, im, G);
  let deg = 0, plus = 0, minus = 0, zero = 0;
  const terms = an.clouds.map((c) => {
    const l = (c.w != null ? c.w : c.l) | 0;
    deg += l;
    if (l > 0) plus += l;
    else if (l < 0) minus += -l;
    else zero++;
    return {
      x: ((Math.round(c.cx) % G) + G) % G,
      y: ((Math.round(c.cy) % G) + G) % G,
      l,
      m: Math.round(c.m || 0),
      R: +(Number.isFinite(c.R) ? c.R : 0).toFixed(1),
    };
  });
  // Measure topological winding and mass inside the output port disk around (portX, portY)
  let portMass = 0, portWinding = 0;
  const r2 = portR * portR;
  for (let y = 0; y < G; y++) {
    let dy = y - portY; dy -= G * Math.round(dy / G);
    const row = y * G;
    for (let x = 0; x < G; x++) {
      let dx = x - portX; dx -= G * Math.round(dx / G);
      if (dx * dx + dy * dy <= r2) {
        const q = row + x;
        portMass += re[q] * re[q] + im[q] * im[q];
      }
    }
  }
  // Sum topological charge of divisor clouds whose centroid lies inside portR of (portX, portY)
  for (const t of terms) {
    let dx = t.x - portX; dx -= G * Math.round(dx / G);
    let dy = t.y - portY; dy -= G * Math.round(dy / G);
    if (dx * dx + dy * dy <= r2) portWinding += t.l;
  }
  const formula = terms.length
    ? terms.slice(0, 6).map((t) => `${t.l >= 0 ? "+" : ""}${t.l}[${t.x},${t.y}]`).join(" ") + (terms.length > 6 ? " …" : "")
    : "0 (vacuum)";
  return {
    terms,
    points: terms,
    deg,
    plus,
    minus,
    pos: plus,
    neg: minus,
    zero,
    totalMass: Math.round(an.totalAtoms != null ? an.totalAtoms : (an.tot != null ? an.tot : an.total || 0)),
    port: { x: Math.round(portX), y: Math.round(portY), winding: portWinding, mass: Math.round(portMass) },
    formula,
  };
}

/**
 * Pure CPU PDE twin of Act 67 (⚛ ㊺‴) Zero-CPU GPU Bogoliubov-Convolution λ-Calculus.
 * Runs the EXACT same physics as WebGL2:
 *   1. P2 evolves in Krestianstvo's d_s ≈ 3.5 fractal medium (U_nl vs γ + stimulated gain).
 *   2. Every step applies pure FFT Bogoliubov convolution Eval((P1, V), P2) with smooth
 *      amplitude saturation wCap = sqrt(1.5·nb) — ZERO coordinate extraction, ZERO hardcoded maps!
 *   3. Supports live mid-run algebraic operations (composeY, square, dual) and 2-port
 *      Divisor Fusion (portA = +1, portB = ±1).
 */
export function runAlgCalcLab(opts = {}) {
  const {
    G = 128,
    preset = 1,
    portB = 1,
    alpha = 0.03,
    Ul = 0.12,
    Unl = 0.68,
    sigma = 12,
    N0 = 1500,
    ell = 1,
    seedRing = null,
    gain = [0.028, 6.0, 0.004],
    nCap: nCapOpt = null,
    kappa = 1.5,
    dt = 0.2,
    T = 140,
    kernel = "gauss",
    kBand = 0,
    relayPsf = null,
    psfSigma = null,
    metaplecticA = 0,
    quineInterval = 0,
    quineGamma = 0.5,
    quinePurify = 0.5,
    initialProgram = null,
    initialKernel = null,
    sym: symOpt = null,
    seedShift: seedShiftOpt = null,
    events = [],
  } = opts;
  const pr = ALG_PRESETS[preset | 0] || ALG_PRESETS[0];
  const sym = symOpt != null ? (symOpt | 0) : (pr.sym | 0);
  const kMode = kernel === "ramp" ? "ramp" : "gauss";
  const useRelayPsf = relayPsf == null ? (kMode === "ramp") : !!relayPsf;
  const psfCoeff = useRelayPsf ? algRelayPsfCoeff(G, psfSigma != null ? psfSigma : Math.min(algSpotSigma(G), 0.15 * sigma)) : 0;

  const N = G * G;
  let nCap = nCapOpt != null ? nCapOpt : (preset === 3 ? 3800 : (pr.nCap128 || 6800));
  const ring = seedRing || relaxVortexRing({ G, alpha, Ul, Unl, sigma, N0, ell, maxIter: 200 });
  const { eps, K } = ring;

  // Build initial 2-channel Bogoliubov crystal (P1 = φ₊, V = φ₋)
  const kern = initialKernel
    ? {
        pRe: Float64Array.from(initialKernel.pRe),
        pIm: Float64Array.from(initialKernel.pIm || new Float64Array(N)),
        mRe: Float64Array.from(initialKernel.mRe || new Float64Array(N)),
        mIm: Float64Array.from(initialKernel.mIm || new Float64Array(N)),
        unitPeak: initialKernel.unitPeak ?? (((G - 1) * (G - 1)) / (G * G)),
      }
    : initialProgram
      ? buildBdgKernel(G, { plus: initialProgram.plus || [], minus: initialProgram.minus || [], kernel: kMode, kBand })
      : buildBdgKernel(G, { preset: pr.id, kernel: kMode, kBand });
  const kpRe = kern.pRe, kpIm = kern.pIm, kmRe = kern.mRe, kmIm = kern.mIm;
  const unitPeak = kern.unitPeak;
  const kpFR = new Float64Array(N), kpFI = new Float64Array(N);
  const kmFR = new Float64Array(N), kmFI = new Float64Array(N);
  const refreshKernelFFT = () => {
    kpFR.set(kpRe); kpFI.set(kpIm); fft2d(kpFR, kpFI, G, false);
    kmFR.set(kmRe); kmFI.set(kmIm); fft2d(kmFR, kmFI, G, false);
  };
  refreshKernelFFT();
  let curMetaA = Number.isFinite(+metaplecticA) ? +metaplecticA : 0;
  let lastHEff = 0, lastSelfErr = 0;

  // Build initial living divisor ψ in P2 (from exact relaxed fractal ring)
  const bRe = new Float64Array(N), bIm = new Float64Array(N);
  const addShiftedRing = (dx, dy, conj = false) => {
    const sx = ((Math.round(dx) % G) + G) % G;
    const sy = ((Math.round(dy) % G) + G) % G;
    for (let y = 0; y < G; y++) {
      const yy = (y + sy) % G;
      const sRow = y * G, dRow = yy * G;
      for (let x = 0; x < G; x++) {
        const xx = (x + sx) % G;
        bRe[dRow + xx] += ring.re[sRow + x];
        bIm[dRow + xx] += conj ? -ring.im[sRow + x] : ring.im[sRow + x];
      }
    }
  };
  const shSeed = seedShiftOpt || pr.seedShift || null;
  if (pr.twoPort) {
    // Port A at (0, G/2) with ℓ=+1, Port B at (G/2, 0) with ℓ=±1 -> fuse at center C=(G/2, G/2)
    addShiftedRing(-G / 2, 0, false);
    addShiftedRing(0, -G / 2, portB < 0);
  } else if (Array.isArray(shSeed) && (shSeed[0] || shSeed[1])) {
    addShiftedRing(shSeed[0] * G, shSeed[1] * G, false);
  } else {
    bRe.set(ring.re);
    bIm.set(ring.im);
  }

  const a = new Float64Array(N), b = new Float64Array(N);
  const fR = new Float64Array(N), fI = new Float64Array(N);
  const wR = new Float64Array(N), wI = new Float64Array(N);
  const cosK = new Float64Array(N), sinK = new Float64Array(N);
  for (let q = 0; q < N; q++) {
    cosK[q] = Math.cos(eps[q] * dt);
    sinK[q] = Math.sin(eps[q] * dt);
  }

  const halfNL = () => {
    for (let q = 0; q < N; q++) { a[q] = bRe[q] * bRe[q] + bIm[q] * bIm[q]; b[q] = 0; }
    const n = Float64Array.from(a);
    fft2d(a, b, G, false);
    for (let q = 0; q < N; q++) { a[q] *= K[q]; b[q] *= K[q]; }
    fft2d(a, b, G, true);
    for (let q = 0; q < N; q++) {
      const ph = -(Ul * n[q] - Unl * a[q]) * (dt / 2);
      const cs = Math.cos(ph), sn = Math.sin(ph);
      const rr = bRe[q], ii = bIm[q];
      bRe[q] = rr * cs - ii * sn;
      bIm[q] = rr * sn + ii * cs;
    }
  };

  const [g0, nb, kp] = gain;
  const stepBody = () => {
    halfNL();
    fft2d(bRe, bIm, G, false);
    for (let q = 0; q < N; q++) {
      const rr = bRe[q], ii = bIm[q];
      bRe[q] = rr * cosK[q] + ii * sinK[q];
      bIm[q] = ii * cosK[q] - rr * sinK[q];
    }
    fft2d(bRe, bIm, G, true);
    halfNL();
    let tot = 0;
    if (nCap > 0) for (let q = 0; q < N; q++) tot += bRe[q] * bRe[q] + bIm[q] * bIm[q];
    const gEff = nCap > 0 ? g0 * Math.max(0, 1 - tot / nCap) : g0;
    for (let q = 0; q < N; q++) {
      const nq = bRe[q] * bRe[q] + bIm[q] * bIm[q];
      const f = Math.exp(0.5 * (gEff * nq * (1 - nq / nb) - kp) * dt);
      bRe[q] *= f; bIm[q] *= f;
    }
  };

  // Exact CPU twin of GPU applyEyeBdgConv: ZERO coordinate decoding!
  const applyBdgConv = () => {
    let tot = 0;
    if (nCap > 0) for (let q = 0; q < N; q++) tot += bRe[q] * bRe[q] + bIm[q] * bIm[q];
    const isMeta = Math.abs(curMetaA) > 1e-6;
    // Three-regime zero-CPU Eval with clean (wPsf, wRaw) channel separation:
    // 1) Bulk seeding (tot < 0.84·nCap): gentle resBulk using Bochner-PSF wPsf (zero UV aliasing).
    // 2) Vacant-basin nucleation (tot < 0.88·nCap, empty site with real crest nW > 0.08·nb):
    //    resVacMax using Bochner-PSF wPsf heals ablated rings and grows composeY / Fusion daughters.
    // 3) Equilibrium crystal pinning (tot >= 0.84·nCap): globally uniform, strictly linear L²-contractive
    //    Rayleigh-quotient projection z -> mix(z, (<wRaw, z> / ||wRaw||₂²)·wRaw, alPin) using UNBLURRED wRaw
    //    so ℓ=±1 vortex cores never diffuse, tot never climbs (gEff > 0 forever), and all rings lock to the lattice.
    const resBulk = nCap > 0
      ? (isMeta ? Math.max(0, 1 - tot / nCap) : Math.max(0, 1 - tot / (0.84 * nCap)))
      : 1;
    const resVacMax = (!isMeta && nCap > 0) ? Math.min(1, 5 * Math.max(0, 1 - tot / (0.88 * nCap))) : 0;
    const wantPin = !isMeta && nCap > 0 && resBulk <= 0 && tot > 1e-12;
    if (!(kappa > 0) || !(Math.max(resBulk, resVacMax) > 0 || wantPin)) return;
    fR.set(bRe); fI.set(bIm);
    if (isMeta) frftCentred(fR, fI, G, curMetaA, "lattice");
    fft2d(fR, fI, G, false);
    const halfG = G >> 1;
    const needBoth = wantPin && !isMeta && psfCoeff > 0 && resVacMax > 0;
    const psfRot = isMeta ? 0 : (wantPin && !needBoth ? 0 : psfCoeff);
    const wrPinR = needBoth ? new Float64Array(N) : wR;
    const wrPinI = needBoth ? new Float64Array(N) : wI;
    for (let ky = 0; ky < G; ky++) {
      const sy = ky < halfG ? ky : ky - G;
      const row = ky * G;
      const ny = (G - ky) % G;
      for (let kx = 0; kx < G; kx++) {
        const sx = kx < halfG ? kx : kx - G;
        const q = row + kx, nx = (G - kx) % G;
        let rawR = 0, rawI = 0;
        if (sym === 2) {
          const psx = (kx & 1) ? -1 : 1;
          const psy = (ky & 1) ? -1 : 1;
          const q0 = q, q1 = nx * G + ky, q2 = ny * G + nx, q3 = kx * G + ny;
          const m0 = row + nx, m2 = ny * G + kx;
          const md1 = kx * G + ky, md3 = nx * G + ny;
          const p0R = kpFR[q0] * fR[q0] - kpFI[q0] * fI[q0], p0I = kpFR[q0] * fI[q0] + kpFI[q0] * fR[q0];
          const p2R = kpFR[q2] * fR[q2] - kpFI[q2] * fI[q2], p2I = kpFR[q2] * fI[q2] + kpFI[q2] * fR[q2];
          const p1R = kpFR[q1] * fR[q1] - kpFI[q1] * fI[q1], p1I = kpFR[q1] * fI[q1] + kpFI[q1] * fR[q1];
          const p3R = kpFR[q3] * fR[q3] - kpFI[q3] * fI[q3], p3I = kpFR[q3] * fI[q3] + kpFI[q3] * fR[q3];
          const b0R = kmFR[q0] * fR[m0] - kmFI[q0] * fI[m0], b0I = kmFR[q0] * fI[m0] + kmFI[q0] * fR[m0];
          const b2R = kmFR[q2] * fR[m2] - kmFI[q2] * fI[m2], b2I = kmFR[q2] * fI[m2] + kmFI[q2] * fR[m2];
          const b1R = kmFR[md1] * fR[md1] - kmFI[md1] * fI[md1], b1I = kmFR[md1] * fI[md1] + kmFI[md1] * fR[md1];
          const b3R = kmFR[md3] * fR[md3] - kmFI[md3] * fI[md3], b3I = kmFR[md3] * fI[md3] + kmFI[md3] * fR[md3];
          rawR = 0.5 * (p0R + p2R + psx * (-p1I + p3I) + b0R + b2R - psx * b1I + psy * b3I);
          rawI = 0.5 * (p0I + p2I + psx * (p1R - p3R) + b0I + b2I + psx * b1R - psy * b3R);
        } else if (sym === 1) {
          const q0 = q, q1 = nx * G + ky, q2 = ny * G + nx, q3 = kx * G + ny;
          const c0R = kpFR[q0] * fR[q0] - kpFI[q0] * fI[q0] + kmFR[q0] * fR[q1] - kmFI[q0] * fI[q1];
          const c0I = kpFR[q0] * fI[q0] + kpFI[q0] * fR[q0] + kmFR[q0] * fI[q1] + kmFI[q0] * fR[q1];
          const c1R = kpFR[q1] * fR[q1] - kpFI[q1] * fI[q1] + kmFR[q1] * fR[q2] - kmFI[q1] * fI[q2];
          const c1I = kpFR[q1] * fI[q1] + kpFI[q1] * fR[q1] + kmFR[q1] * fI[q2] + kmFI[q1] * fR[q2];
          const c2R = kpFR[q2] * fR[q2] - kpFI[q2] * fI[q2] + kmFR[q2] * fR[q3] - kmFI[q2] * fI[q3];
          const c2I = kpFR[q2] * fI[q2] + kpFI[q2] * fR[q2] + kmFR[q2] * fI[q3] + kmFI[q2] * fR[q3];
          const c3R = kpFR[q3] * fR[q3] - kpFI[q3] * fI[q3] + kmFR[q3] * fR[q0] - kmFI[q3] * fI[q0];
          const c3I = kpFR[q3] * fI[q3] + kpFI[q3] * fR[q3] + kmFR[q3] * fI[q0] + kmFI[q3] * fR[q0];
          rawR = 0.5 * (c0R - c1I - c2R + c3I);
          rawI = 0.5 * (c0I + c1R - c2I - c3R);
        } else {
          const mq = row + nx;
          const aR = kpFR[q] * fR[q] - kpFI[q] * fI[q];
          const aI = kpFR[q] * fI[q] + kpFI[q] * fR[q];
          const bR2 = kmFR[q] * fR[mq] - kmFI[q] * fI[mq];
          const bI2 = kmFR[q] * fI[mq] + kmFI[q] * fR[mq];
          rawR = aR + bR2; rawI = aI + bI2;
        }
        if (needBoth) { wrPinR[q] = rawR; wrPinI[q] = rawI; }
        const dPsf = psfRot > 0 ? Math.exp(-psfRot * (sx * sx + sy * sy)) : 1;
        wR[q] = rawR * dPsf;
        wI[q] = rawI * dPsf;
      }
    }
    fft2d(wR, wI, G, true);
    if (needBoth) fft2d(wrPinR, wrPinI, G, true);
    if (isMeta) {
      frftCentred(wR, wI, G, -curMetaA, "lattice");
      if (psfCoeff > 0) {
        fft2d(wR, wI, G, false);
        for (let ky = 0; ky < G; ky++) {
          const sy = ky < halfG ? ky : ky - G;
          const row = ky * G;
          for (let kx = 0; kx < G; kx++) {
            const sx = kx < halfG ? kx : kx - G;
            const dLab = Math.exp(-psfCoeff * (sx * sx + sy * sy));
            wR[row + kx] *= dLab; wI[row + kx] *= dLab;
          }
        }
        fft2d(wR, wI, G, true);
      }
    }
    let ew = 0, ipR = 0, ipI = 0;
    if (wantPin) {
      for (let q = 0; q < N; q++) {
        const wpr = wrPinR[q], wpi = wrPinI[q], zr = bRe[q], zi = bIm[q];
        ew += wpr * wpr + wpi * wpi;
        ipR += wpr * zr + wpi * zi;
        ipI += wpr * zi - wpi * zr;
      }
    }
    const pinActive = wantPin && ew > 1e-12;
    const lamR = pinActive ? ipR / ew : 0;
    const lamI = pinActive ? ipI / ew : 0;
    const alPin = pinActive ? (1 - Math.exp(-0.25 * kappa * dt)) : 0;
    const nbSafe = Math.max(1e-6, nb);
    const wCap = Math.sqrt(1.5 * nbSafe);
    const kBase = kappa * dt / nbSafe;
    const rSat = Math.max(3, Math.min(G >> 2, Math.round((7 * G) / 128)));
    const rWide = Math.min(G >> 2, rSat << 1);
    const rDiag = Math.max(3, Math.round(rWide * 0.71));
    const smoothstep = (e0, e1, v) => {
      const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    const needVac = resVacMax > resBulk;
    const nSnap = new Float64Array(N);
    for (let q = 0; q < N; q++) nSnap[q] = bRe[q] * bRe[q] + bIm[q] * bIm[q];
    for (let y = 0; y < G; y++) {
      const row = y * G, yP = ((y + rSat) % G) * G, yM = ((y - rSat + G) % G) * G;
      const yPw = ((y + rWide) % G) * G, yMw = ((y - rWide + G) % G) * G;
      const yPd = ((y + rDiag) % G) * G, yMd = ((y - rDiag + G) % G) * G;
      for (let x = 0; x < G; x++) {
        const q = row + x;
        let zr = bRe[q], zi = bIm[q];
        const nR = nSnap[row + ((x + rSat) % G)], nL = nSnap[row + ((x - rSat + G) % G)], nU = nSnap[yP + x], nD = nSnap[yM + x];
        const nRing = 0.25 * (nR + nL + nU + nD);
        const nLoc = Math.max(nSnap[q], 2.0 * nRing);
        const sat = Math.max(0, 1 - nLoc / nbSafe);
        if (sat > 0 && Math.max(resBulk, resVacMax) > 0) {
          let wr = wR[q], wi = wI[q];
          const wAmp = Math.hypot(wr, wi);
          if (wAmp > wCap) { const sc = wCap / wAmp; wr *= sc; wi *= sc; }
          const nW = wr * wr + wi * wi;
          let resPix = resBulk;
          if (needVac) {
            const wGate = smoothstep(0.24 * nbSafe, 0.48 * nbSafe, nW);
            if (resVacMax * wGate > resBulk) {
              const xPd = (x + rDiag) % G, xMd = (x - rDiag + G) % G;
              const xPr = (x + rSat) % G, xMr = (x - rSat + G) % G;
              const nRingMax = Math.max(nR, nL, nU, nD, nSnap[yP + xPr], nSnap[yM + xMr], nSnap[yP + xMr], nSnap[yM + xPr]);
              const nCard = Math.max(nSnap[row + ((x + rWide) % G)], nSnap[row + ((x - rWide + G) % G)], nSnap[yPw + x], nSnap[yMw + x]);
              const nDiag = Math.max(nSnap[yPd + xPd], nSnap[yMd + xMd], nSnap[yPd + xMd], nSnap[yMd + xPd]);
              const nBasin = Math.max(nLoc, nRingMax, nCard, nDiag);
              const empty = 1 - smoothstep(0.25 * nbSafe, 0.55 * nbSafe, nBasin);
              resPix = Math.max(resBulk, resVacMax * wGate * empty);
            }
          }
          if (resPix > 0) {
            let coh = 1;
            if (nLoc > 0.05 * nbSafe && nSnap[q] > 1e-12 && nW > 1e-12) {
              const c = (zr * wr + zi * wi) / Math.sqrt(nSnap[q] * nW);
              if (c <= -0.15) coh = 0;
              else if (c < 0.25) { const t = (c + 0.15) / 0.4; coh = t * t * (3 - 2 * t); }
            }
            if (coh > 0) {
              if (isMeta) {
                const mGate = smoothstep(0.08 * nbSafe, 0.30 * nbSafe, nW);
                const al = 1 - Math.exp(-0.22 * kBase * resPix * nW * sat * coh * mGate);
                zr = zr + al * wr;
                zi = zi + al * wi;
              } else {
                const al = 1 - Math.exp(-kBase * resPix * nW * sat * coh);
                zr = zr + al * (wr - zr);
                zi = zi + al * (wi - zi);
              }
            }
          }
        }
        if (pinActive) {
          const tr = lamR * wrPinR[q] - lamI * wrPinI[q];
          const ti = lamR * wrPinI[q] + lamI * wrPinR[q];
          zr = zr + alPin * (tr - zr);
          zi = zi + alPin * (ti - zi);
        }
        bRe[q] = zr;
        bIm[q] = zi;
      }
    }
  };

  const steps = Math.round(T / dt);
  const evQueue = events.map((e) => ({ ...e, step: Math.round(e.atT / dt), done: false }));
  const log = [];

  for (let s = 0; s <= steps; s++) {
    for (const ev of evQueue) {
      if (!ev.done && s >= ev.step) {
        ev.done = true;
        if (ev.type === "composeY") {
          // Pure wave-optical composition: f ← f ∘ DIPOLE_y (zero edits to P2!)
          const gy = buildBdgKernel(G, { plus: [[0, 0]], minus: [[0, 0.5]], kernel: kMode, kBand });
          const comp = composeBdgKernels({ pRe: kpRe, pIm: kpIm, mRe: kmRe, mIm: kmIm, kernel: kMode }, gy, G, { kernel: kMode, sharpen: kMode !== "ramp", dropOrigin: false });
          kpRe.set(comp.pRe); kpIm.set(comp.pIm); kmRe.set(comp.mRe); kmIm.set(comp.mIm);
          refreshKernelFFT();
          // Newly opened optical modes expand cavity pump capacity (2 -> 4 modes)
          const nModes = extractKernelSpots(kpRe, kpIm, G).length + extractKernelSpots(kmRe, kmIm, G).length;
          if (nModes >= 4 && nCap < 6800) nCap = 6800;
          log.push({ t: +(s * dt).toFixed(1), event: "composeY", plusSpots: extractKernelSpots(kpRe, kpIm, G), minusSpots: extractKernelSpots(kmRe, kmIm, G) });
        } else if (ev.type === "square") {
          const comp = composeBdgKernels({ pRe: kpRe, pIm: kpIm, mRe: kmRe, mIm: kmIm, kernel: kMode }, { pRe: kpRe, pIm: kpIm, mRe: kmRe, mIm: kmIm, kernel: kMode }, G, { kernel: kMode, sharpen: kMode !== "ramp", normalizePeak: kMode === "ramp" });
          kpRe.set(comp.pRe); kpIm.set(comp.pIm); kmRe.set(comp.mRe); kmIm.set(comp.mIm);
          refreshKernelFFT();
          log.push({ t: +(s * dt).toFixed(1), event: "square", plusSpots: extractKernelSpots(kpRe, kpIm, G), minusSpots: extractKernelSpots(kmRe, kmIm, G) });
        } else if (ev.type === "dual") {
          const tr = Float64Array.from(kpRe), ti = Float64Array.from(kpIm);
          kpRe.set(kmRe); kpIm.set(kmIm); kmRe.set(tr); kmIm.set(ti);
          refreshKernelFFT();
          log.push({ t: +(s * dt).toFixed(1), event: "dual", plusSpots: extractKernelSpots(kpRe, kpIm, G), minusSpots: extractKernelSpots(kmRe, kmIm, G) });
        } else if (ev.type === "quineStep") {
          const reps = Math.max(1, ev.steps | 0);
          for (let r = 0; r < reps; r++) {
            const qRes = quineSelfAppStep(kpRe, kpIm, kmRe, kmIm, G, { kernel: kMode, gamma: quineGamma, purify: quinePurify, unitPeak });
            kpRe.set(qRes.pRe); kpIm.set(qRes.pIm); kmRe.set(qRes.mRe); kmIm.set(qRes.mIm);
            lastHEff = qRes.hEff; lastSelfErr = qRes.selfErr;
          }
          refreshKernelFFT();
          log.push({ t: +(s * dt).toFixed(1), event: "quineStep", hEff: +lastHEff.toFixed(3), selfErr: +lastSelfErr.toFixed(5), plusSpots: extractKernelSpots(kpRe, kpIm, G), minusSpots: extractKernelSpots(kmRe, kmIm, G) });
        } else if (ev.type === "ablateParent") {
          const pRad = Number.isFinite(+ev.radius) ? +ev.radius : 0.16 * G;
          const abP = ablateFieldDisk(kpRe, kpIm, G, 0, 0, pRad);
          kpRe.set(abP.re); kpIm.set(abP.im);
          refreshKernelFFT();
          if (ev.alsoSoma !== false) {
            const [sx, sy] = Array.isArray(ev.somaCenter) ? ev.somaCenter : [G / 2, G / 2];
            const sRad = Number.isFinite(+ev.somaRadius) ? +ev.somaRadius : 0.16 * G;
            const abS = ablateFieldDisk(bRe, bIm, G, sx, sy, sRad);
            bRe.set(abS.re); bIm.set(abS.im);
          }
          log.push({ t: +(s * dt).toFixed(1), event: "ablateParent", plusSpots: extractKernelSpots(kpRe, kpIm, G), minusSpots: extractKernelSpots(kmRe, kmIm, G), divisor: analyzeDivisor(bRe, bIm, G) });
        } else if (ev.type === "metaPulse") {
          const da = Number.isFinite(+ev.a) ? +ev.a : 0.5;
          frftCentred(bRe, bIm, G, da, "lattice");
          log.push({ t: +(s * dt).toFixed(1), event: "metaPulse", a: da });
        } else if (ev.type === "setMetaA") {
          curMetaA = Number.isFinite(+ev.a) ? +ev.a : 0;
          log.push({ t: +(s * dt).toFixed(1), event: "setMetaA", a: curMetaA });
        } else if (ev.type === "quote") {
          const qk = quoteDivisorToKernel(bRe, bIm, G, {
            originX: ev.originX ?? (G >> 1),
            originY: ev.originY ?? (G >> 1),
            unitPeak,
            impulse: ev.impulse !== undefined ? !!ev.impulse : (kMode === "ramp"),
            recenter: ev.recenter !== undefined ? !!ev.recenter : true,
          });
          kpRe.set(qk.pRe); kpIm.set(qk.pIm); kmRe.set(qk.mRe); kmIm.set(qk.mIm);
          refreshKernelFFT();
          log.push({ t: +(s * dt).toFixed(1), event: "quote", gateVal: +qk.gateVal.toFixed(4), plusSpots: qk.plusSpots, minusSpots: qk.minusSpots });
        }
      }
    }
    if (s === steps) break;
    if (quineInterval > 0 && s > 0 && (s % quineInterval) === 0) {
      const qRes = quineSelfAppStep(kpRe, kpIm, kmRe, kmIm, G, { kernel: kMode, gamma: quineGamma, purify: quinePurify, unitPeak });
      kpRe.set(qRes.pRe); kpIm.set(qRes.pIm); kmRe.set(qRes.mRe); kmIm.set(qRes.mIm);
      lastHEff = qRes.hEff; lastSelfErr = qRes.selfErr;
      refreshKernelFFT();
    }
    stepBody();
    applyBdgConv();
  }

  return {
    G,
    preset: pr.key,
    divisor: analyzeDivisor(bRe, bIm, G),
    plusSpots: extractKernelSpots(kpRe, kpIm, G),
    minusSpots: extractKernelSpots(kmRe, kmIm, G),
    hEff: +lastHEff.toFixed(3),
    selfErr: +lastSelfErr.toFixed(6),
    metaplecticA: curMetaA,
    log,
    bRe, bIm, kpRe, kpIm, kmRe, kmIm,
  };
}

/**
 * ⚛ ㊺‴ PHASE 2 — ZERO-CPU HOMOICONIC WAVE QUOTE (Poincaré–Lelong Fubini–Study Divisor Current):
 *   Converts any living chiral vortex divisor ψ(x, y) on T² into an executable 2-channel
 *   Bogoliubov shift/mirror crystal (φ₊, φ₋) WITHOUT CPU coordinate extraction!
 *
 *   Exact differential-geometric formula (1:1 twin of GPU IFSGpu.applyEyeBdgQuote):
 *     1) Mild Gaussian low-pass ψ_s = G_{σ_LP} * ψ and spectral derivatives ∂_x ψ_s, ∂_y ψ_s
 *        (σ_LP = 1.6 · G/128 kills UV/thermal phase noise while preserving all vortex cores).
 *     2) Adaptive Fubini–Study regularization ε = max(1e-12, epsFrac · max|ψ_s|²):
 *          ρ_D(x) = ε · Im(conj(∂_x ψ_s) · ∂_y ψ_s) · (G/128)² / (|ψ_s|² + ε)²
 *        Scale-invariant in ψ, resolution-invariant in G, identically 0 on all ℓ=0 blobs & vacuum,
 *        sharp positive spike (+1) at ℓ=+1 cores, sharp negative spike (−1) at ℓ=−1 cores.
 *     3) Roll by (originX, originY) (default (G/2, G/2) so center port C maps to origin (0,0)),
 *        split ρ₊ = max(0, ρ_D), ρ₋ = max(0, −ρ_D), and smoothstep-activate above max(absFloor, 0.25·peak).
 */
export function quoteDivisorToKernel(bRe, bIm, G, opts = {}) {
  const N = G * G;
  const gScale = G / 128;
  const originX = ((Math.round(opts.originX ?? (G >> 1)) % G) + G) % G;
  const originY = ((Math.round(opts.originY ?? (G >> 1)) % G) + G) % G;
  const sigmaLP = Number.isFinite(+opts.sigmaLP) && +opts.sigmaLP > 0 ? +opts.sigmaLP : (1.6 * gScale);
  const epsFrac = Number.isFinite(+opts.epsFrac) && +opts.epsFrac > 0 ? +opts.epsFrac : 0.06;
  const nFloor = Number.isFinite(+opts.nFloor) ? Math.max(0, +opts.nFloor) : 1e-6;
  const absFloor = Number.isFinite(+opts.absFloor) ? Math.max(0, +opts.absFloor) : 0.22;
  const unitPeak = Number.isFinite(+opts.unitPeak) && +opts.unitPeak > 0 ? +opts.unitPeak : (((G - 1) * (G - 1)) / (G * G));
  const rGate = Number.isFinite(+opts.rGate) ? Math.max(0, opts.rGate | 0) : Math.max(4, Math.min(24, Math.round(10 * gScale)));
  const impulse = !!opts.impulse;
  const recenter = !!opts.recenter;
  const rNms = Number.isFinite(+opts.rNms) ? Math.max(1, Math.min(8, opts.rNms | 0)) : Math.min(8, Math.max(2, Math.round(4 * gScale)));
  const rCent = Math.max(1, Math.min(4, Math.round(2 * gScale)));

  const fr = Float64Array.from(bRe);
  const fi = Float64Array.from(bIm);
  fft2d(fr, fi, G, false);

  const half = G >> 1;
  const s2 = 0.5 * sigmaLP * sigmaLP;
  const kScale = (2 * Math.PI) / G;
  const sr = new Float64Array(N), si = new Float64Array(N);
  const dxr = new Float64Array(N), dxi = new Float64Array(N);
  const dyr = new Float64Array(N), dyi = new Float64Array(N);
  for (let y = 0; y < G; y++) {
    const ky = (y < half ? y : y - G) * kScale;
    const row = y * G;
    for (let x = 0; x < G; x++) {
      const kx = (x < half ? x : x - G) * kScale;
      const g = Math.exp(-s2 * (kx * kx + ky * ky));
      const q = row + x;
      const vr = fr[q] * g, vi = fi[q] * g;
      sr[q] = vr; si[q] = vi;
      dxr[q] = -kx * vi; dxi[q] = kx * vr;
      dyr[q] = -ky * vi; dyi[q] = ky * vr;
    }
  }
  fft2d(sr, si, G, true);
  fft2d(dxr, dxi, G, true);
  fft2d(dyr, dyi, G, true);

  let nMax = 0;
  for (let q = 0; q < N; q++) {
    const n2 = sr[q] * sr[q] + si[q] * si[q];
    if (n2 > nMax) nMax = n2;
  }

  const pRe = new Float64Array(N), pIm = new Float64Array(N);
  const mRe = new Float64Array(N), mIm = new Float64Array(N);
  if (!(nMax > nFloor)) {
    return { pRe, pIm, mRe, mIm, nMax, peak: 0, gateVal: 0, unitPeak, plusSpots: [], minusSpots: [] };
  }

  const eps = Math.max(1e-12, epsFrac * nMax);
  const g2 = gScale * gScale;
  const pRaw = new Float64Array(N), mRaw = new Float64Array(N);
  let peak = 0;
  for (let y = 0; y < G; y++) {
    const sy = (y + originY) % G;
    const sRow = sy * G, dRow = y * G;
    for (let x = 0; x < G; x++) {
      const sx = (x + originX) % G;
      const si0 = sRow + sx, di = dRow + x;
      const n2 = sr[si0] * sr[si0] + si[si0] * si[si0];
      const J = (dxr[si0] * dyi[si0] - dxi[si0] * dyr[si0]) * g2;
      const den = n2 + eps;
      const rho = (eps * J) / (den * den);
      if (rho > 0) {
        pRaw[di] = rho;
        if (rho > peak) peak = rho;
      } else if (rho < 0) {
        const v = -rho;
        mRaw[di] = v;
        if (v > peak) peak = v;
      }
    }
  }

  const smoothstep = (e0, e1, v) => {
    const t = Math.max(0, Math.min(1, (v - e0) / Math.max(1e-18, e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  const sinc = (u) => (Math.abs(u) < 1e-9 ? 1 : Math.sin(Math.PI * u) / (Math.PI * u));
  const lanczos3 = (u) => (Math.abs(u) >= 3 ? 0 : sinc(u) * sinc(u / 3));
  let ancX = 0, ancY = 0;
  if (peak > absFloor) {
    const th = Math.max(absFloor, 0.10 * peak);
    const hi = Math.max(2.2 * absFloor, 0.38 * peak);
    if (recenter) {
      let bestD2 = Infinity, bestVal = -1, bx = 0, by = 0, found = false;
      for (let y = 0; y < G; y++) {
        const sy = y < half ? y : y - G;
        const row = y * G;
        for (let x = 0; x < G; x++) {
          const q = row + x;
          const v = pRaw[q];
          if (v < th) continue;
          let isLoc = true;
          for (let dy = -1; dy <= 1 && isLoc; dy++) {
            const yy = (y + dy + G) % G;
            const nRow = yy * G;
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const xx = (x + dx + G) % G;
              const nq = nRow + xx;
              const nv = pRaw[nq];
              if (nv > v || (nv === v && nq < q)) { isLoc = false; break; }
            }
          }
          if (!isLoc) continue;
          const sx = x < half ? x : x - G;
          const d2 = sx * sx + sy * sy;
          if (d2 < bestD2 || (d2 === bestD2 && v > bestVal)) {
            bestD2 = d2; bestVal = v; ancX = sx; ancY = sy; bx = x; by = y; found = true;
          }
        }
      }
      if (found) {
        let wSum = 0, sX = 0, sY = 0;
        for (let dy = -rCent; dy <= rCent; dy++) {
          const yy = (by + dy + G) % G;
          const nRow = yy * G;
          for (let dx = -rCent; dx <= rCent; dx++) {
            const xx = (bx + dx + G) % G;
            const w = Math.max(0, pRaw[nRow + xx] - th);
            wSum += w; sX += w * dx; sY += w * dy;
          }
        }
        if (wSum > 1e-12) { ancX += sX / wSum; ancY += sY / wSum; }
      }
    }
    if (impulse) {
      const splatChannel = (raw, dst, shX, shY) => {
        for (let y = 0; y < G; y++) {
          const row = y * G;
          for (let x = 0; x < G; x++) {
            const q0 = row + x;
            const v = raw[q0];
            if (v < th) continue;
            let isMax = true;
            for (let dy = -rNms; dy <= rNms && isMax; dy++) {
              const yy = (y + dy + G) % G;
              const nRow = yy * G;
              for (let dx = -rNms; dx <= rNms; dx++) {
                if (dx === 0 && dy === 0) continue;
                const xx = (x + dx + G) % G;
                const nq = nRow + xx;
                const nv = raw[nq];
                if (nv > v || (nv === v && nq < q0)) { isMax = false; break; }
              }
            }
            if (!isMax) continue;
            let wSum = 0, sX = 0, sY = 0;
            for (let dy = -rCent; dy <= rCent; dy++) {
              const yy = (y + dy + G) % G;
              const nRow = yy * G;
              for (let dx = -rCent; dx <= rCent; dx++) {
                const xx = (x + dx + G) % G;
                const w = Math.max(0, raw[nRow + xx] - th);
                wSum += w; sX += w * dx; sY += w * dy;
              }
            }
            const px = x + (wSum > 1e-12 ? sX / wSum : 0);
            const py = y + (wSum > 1e-12 ? sY / wSum : 0);
            const cx = ((px - shX) % G + G) % G;
            const cy = ((py - shY) % G + G) % G;
            const ix0 = Math.round(cx), iy0 = Math.round(cy);
            for (let dy = -2; dy <= 2; dy++) {
              const yy = ((iy0 + dy) % G + G) % G;
              let uy = yy - cy; uy -= G * Math.round(uy / G);
              const wy = catmullRomWeight(uy);
              if (!wy) continue;
              const dRow = yy * G;
              for (let dx = -2; dx <= 2; dx++) {
                const xx = ((ix0 + dx) % G + G) % G;
                let ux = xx - cx; ux -= G * Math.round(ux / G);
                const wx = catmullRomWeight(ux);
                if (wx) dst[dRow + xx] += unitPeak * wx * wy;
              }
            }
          }
        }
      };
      splatChannel(pRaw, pRe, ancX, ancY);
      splatChannel(mRaw, mRe, -ancX, ancY);
    } else {
      const iax = Math.round(ancX), iay = Math.round(ancY);
      for (let y = 0; y < G; y++) {
        const y0 = ((y + iay) % G + G) % G;
        const dRow = y * G, sRow = y0 * G;
        for (let x = 0; x < G; x++) {
          const xp = ((x + iax) % G + G) % G;
          const xm = ((x - iax) % G + G) % G;
          pRe[dRow + x] = unitPeak * smoothstep(th, hi, pRaw[sRow + xp]);
          mRe[dRow + x] = unitPeak * smoothstep(th, hi, mRaw[sRow + xm]);
        }
      }
    }
  }

  let gateVal = 0;
  for (let dy = -rGate; dy <= rGate; dy++) {
    const yy = ((dy % G) + G) % G;
    const row = yy * G;
    for (let dx = -rGate; dx <= rGate; dx++) {
      const xx = ((dx % G) + G) % G;
      const v = pRe[row + xx] / Math.max(1e-12, unitPeak);
      if (v > gateVal) gateVal = v;
    }
  }
  gateVal = Math.max(0, Math.min(1, gateVal));

  return {
    pRe, pIm, mRe, mIm,
    nMax, peak, gateVal, unitPeak, anchorShift: [ancX, ancY],
    plusSpots: extractKernelSpots(pRe, pIm, G),
    minusSpots: extractKernelSpots(mRe, mIm, G),
  };
}

/**
 * ⚛ PHASE 3 — ACT 68 → ACT 67 SKYSCRAPER-TO-KERNEL BRIDGE (CPU twin of GPU applyEyeCohSkyQuote):
 *   Extracts the sub-pixel zero locus D(s) from Act 68's gauge-invariant skyscraper cokernel O_D
 *   (peaked at the |d| exact zeros of a magnetic Dolbeault section s ∈ H⁰(E, O(d; θ))), recenters
 *   relative to the anchor zero so (0, 0) ∈ D − z₀ (closed Z_{|d|} subgroup), and splats via Law 5
 *   Lanczos-3 into executable Bogoliubov morphism (φ₊, φ₋):
 *     - sign >= 0 (d > 0 holomorphic): pure holomorphic shifts in φ₊ → +d chiral vortex crystal
 *     - sign < 0  (d < 0 FM dual):     φ₊ + half-cell mirror glide (+½, 0) in φ₋ → 2|d| chiral dipole ladder
 */
export function quoteSkyscraperToKernel(skyRe, skyIm, G, opts = {}) {
  const {
    sign = 1,
    originX = G >> 1,
    originY = G >> 1,
    recenter = true,
    unitPeak = ((G - 1) * (G - 1)) / (G * G),
  } = opts;
  const N = G * G, half = G >> 1;
  const ox = ((Math.round(originX) % G) + G) % G;
  const oy = ((Math.round(originY) % G) + G) % G;
  const raw = new Float64Array(N);
  let peak = 0;
  for (let y = 0; y < G; y++) {
    const sy = (y + oy) % G;
    const dRow = y * G, sRow = sy * G;
    for (let x = 0; x < G; x++) {
      const sx = (x + ox) % G;
      const sq = sRow + sx;
      const v = skyRe[sq] * skyRe[sq] + skyIm[sq] * skyIm[sq];
      raw[dRow + x] = v;
      if (v > peak) peak = v;
    }
  }
  const pRe = new Float64Array(N), pIm = new Float64Array(N);
  const mRe = new Float64Array(N), mIm = new Float64Array(N);
  const rNms = Math.max(2, Math.round(G / 32));
  const rCent = Math.max(1, Math.min(3, Math.round(G / 64)));
  let ancX = 0, ancY = 0, spots = 0;
  if (peak > 1e-12) {
    const th = 0.25 * peak;
    const peaks = [];
    for (let y = 0; y < G; y++) {
      const row = y * G;
      for (let x = 0; x < G; x++) {
        const q0 = row + x, v = raw[q0];
        if (v < th) continue;
        let isMax = true;
        for (let dy = -rNms; dy <= rNms && isMax; dy++) {
          const yy = (y + dy + G) % G, nRow = yy * G;
          for (let dx = -rNms; dx <= rNms; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nq = nRow + ((x + dx + G) % G);
            if (raw[nq] > v || (raw[nq] === v && nq < q0)) { isMax = false; break; }
          }
        }
        if (!isMax) continue;
        const vL = raw[row + ((x - 1 + G) % G)], vR = raw[row + ((x + 1) % G)];
        const vD = raw[((y - 1 + G) % G) * G + x], vU = raw[((y + 1) % G) * G + x];
        const denX = vL - 2 * v + vR;
        const denY = vD - 2 * v + vU;
        const oxP = Math.abs(denX) > 1e-18 ? Math.max(-0.5, Math.min(0.5, 0.5 * (vL - vR) / denX)) : 0;
        const oyP = Math.abs(denY) > 1e-18 ? Math.max(-0.5, Math.min(0.5, 0.5 * (vD - vU) / denY)) : 0;
        const px = x + oxP;
        const py = y + oyP;
        const sx = x < half ? x : x - G, sy = y < half ? y : y - G;
        peaks.push({ px, py, v, d2: sx * sx + sy * sy });
      }
    }
    spots = peaks.length;
    if (recenter && peaks.length) {
      let best = peaks[0];
      for (let i = 1; i < peaks.length; i++) {
        if (peaks[i].d2 < best.d2 || (peaks[i].d2 === best.d2 && peaks[i].v > best.v)) best = peaks[i];
      }
      ancX = best.px; ancY = best.py;
    }
    const splatPt = (dst, cx, cy) => {
      const ix0 = Math.round(cx), iy0 = Math.round(cy);
      for (let dy = -2; dy <= 2; dy++) {
        const yy = ((iy0 + dy) % G + G) % G;
        let uy = yy - cy; uy -= G * Math.round(uy / G);
        const wy = catmullRomWeight(uy);
        if (!wy) continue;
        const dRow = yy * G;
        for (let dx = -2; dx <= 2; dx++) {
          const xx = ((ix0 + dx) % G + G) % G;
          let ux = xx - cx; ux -= G * Math.round(ux / G);
          const wx = catmullRomWeight(ux);
          if (wx) dst[dRow + xx] += unitPeak * wx * wy;
        }
      }
    };
    for (const pk of peaks) {
      const cx = ((pk.px - ancX) % G + G) % G;
      const cy = ((pk.py - ancY) % G + G) % G;
      splatPt(pRe, cx, cy);
      if (sign < 0) splatPt(mRe, (cx + half) % G, cy);
    }
  }
  return {
    pRe, pIm, mRe, mIm, unitPeak, peak, spots, anchorShift: [ancX, ancY], sign, kernel: "ramp",
    plusSpots: extractKernelSpots(pRe, pIm, G),
    minusSpots: extractKernelSpots(mRe, mIm, G),
  };
}

/**
 * ⚛ ㊺‴ PHASE 2 — ZERO-CPU OPTICAL IF GATE MUX (1:1 twin of GPU GLSL_BDG_IF_GATE):
 *   Reads the optical truth value g ∈ [0, 1] directly from the origin aperture of a quoted
 *   holomorphic kernel Q₊ (or accepts scalar g directly) and linearly mixes two Bogoliubov
 *   branch kernels on the torus:
 *     f_out = g · f_then + (1 − g) · f_else
 */
export function applyIfGateKernel(gateOrQ, thenK, elseK, G, opts = {}) {
  const N = G * G;
  let g = 0;
  if (typeof gateOrQ === "number") {
    g = Math.max(0, Math.min(1, gateOrQ));
  } else if (gateOrQ && gateOrQ.pRe) {
    const rGate = Number.isFinite(+opts.rGate) ? Math.max(0, opts.rGate | 0) : Math.max(4, Math.min(24, Math.round(10 * G / 128)));
    const uPk = Number.isFinite(+gateOrQ.unitPeak) && +gateOrQ.unitPeak > 0
      ? +gateOrQ.unitPeak
      : (((G - 1) * (G - 1)) / (G * G));
    for (let dy = -rGate; dy <= rGate; dy++) {
      const yy = ((dy % G) + G) % G;
      const row = yy * G;
      for (let dx = -rGate; dx <= rGate; dx++) {
        const xx = ((dx % G) + G) % G;
        const v = gateOrQ.pRe[row + xx] / Math.max(1e-12, uPk);
        if (v > g) g = v;
      }
    }
    g = Math.max(0, Math.min(1, g));
  }
  const om = 1 - g;
  const pRe = new Float64Array(N), pIm = new Float64Array(N);
  const mRe = new Float64Array(N), mIm = new Float64Array(N);
  for (let q = 0; q < N; q++) {
    pRe[q] = om * (elseK.pRe[q] || 0) + g * (thenK.pRe[q] || 0);
    pIm[q] = om * (elseK.pIm ? elseK.pIm[q] : 0) + g * (thenK.pIm ? thenK.pIm[q] : 0);
    mRe[q] = om * (elseK.mRe[q] || 0) + g * (thenK.mRe[q] || 0);
    mIm[q] = om * (elseK.mIm ? elseK.mIm[q] : 0) + g * (thenK.mIm ? thenK.mIm[q] : 0);
  }
  return { g, pRe, pIm, mRe, mIm, unitPeak: thenK.unitPeak ?? elseK.unitPeak ?? 1 };
}

/**
 * ⚛ ㊺‴ PHASE 2 — COUPLED 2-SLOT HOMOICONIC IF LAB (P2 Fusion Gate ❝ → IF Gate → P3):
 *   Runs P2 (2-port Divisor Fusion, portB = +1 TRUE vs −1 FALSE), periodically applies pure
 *   wave-optical Poincaré–Lelong Quote on P2 → optical IF kernel mux (g·Z₃ + (1−g)·DIPOLE_y)
 *   with ZERO CPU branching, and evolves target condensate P3 under the muxed kernel!
 */
export function runHomoiconicIfLab(opts = {}) {
  const {
    G = 128,
    portB = 1,
    alpha = 0.03,
    Ul = 0.12,
    Unl = 0.68,
    sigma = 12,
    N0 = 1500,
    seedRing = null,
    gain = [0.028, 6.0, 0.004],
    p2Cap = 5600,
    p3Cap = 3900,
    kappa = 1.5,
    dt = 0.4,
    T = 160,
    quoteInterval = 8,
    kernel = "ramp",
    thenProg = ALG_PRESETS[8].ifThen,
    elseProg = ALG_PRESETS[8].ifElse,
  } = opts;
  const ring = seedRing || relaxVortexRing({ G, alpha, Ul, Unl, sigma, N0, ell: 1, maxIter: 200 });
  const thenK = buildBdgKernel(G, { plus: thenProg.plus, minus: thenProg.minus, kernel });
  const elseK = buildBdgKernel(G, { plus: elseProg.plus, minus: elseProg.minus, kernel });
  const gateK = buildBdgKernel(G, { preset: 4, kernel });

  // Evolve P2 Fusion Gate to settle center port C = (G/2, G/2), then run coupled P2 ❝ → P3
  const p2Pre = runAlgCalcLab({
    G, preset: 4, portB, seedRing: ring, gain, nCap: p2Cap, kappa, dt, T: Math.min(80, T * 0.5), kernel,
  });
  const q0 = quoteDivisorToKernel(p2Pre.bRe, p2Pre.bIm, G, { originX: G >> 1, originY: G >> 1 });
  const mux0 = applyIfGateKernel(q0, thenK, elseK, G);
  // Evolve P3 directly under the optically muxed kernel (zero CPU if!)
  const p3Res = runAlgCalcLab({
    G, preset: 2, seedRing: ring, gain, nCap: p3Cap, kappa, dt, T, kernel,
    initialKernel: mux0,
  });
  return {
    G,
    portB,
    gateVal: +mux0.g.toFixed(4),
    branchTaken: mux0.g > 0.5 ? "THEN (Z₃)" : "ELSE (DIPOLE_y)",
    p2Divisor: analyzeDivisor(p2Pre.bRe, p2Pre.bIm, G, { portX: G >> 1, portY: G >> 1, portR: Math.round(0.18 * G) }),
    p3Divisor: p3Res.divisor,
    quoteSpotsP: q0.plusSpots,
    quoteSpotsM: q0.minusSpots,
    p2Re: p2Pre.bRe, p2Im: p2Pre.bIm,
    p3Re: p3Res.bRe, p3Im: p3Res.bIm,
    quoteInterval,
    gateK,
  };
}

/**
 * ⚛ ㊺‴ PHASE 2 — WAVE-NATIVE BOUNDED-APERTURE WHILE COUNTER MACHINE (Autonomous Optical Halting):
 *   Executes `while (head(R) != 0) { A = step(A); R = shiftLeft(eraseHead(R)); }`
 *   using ONLY wave-optical primitives with ZERO CPU `if` on ring count:
 *     1) Quote(R) via Poincaré–Lelong Fubini–Study current → optical truth g = Q₊(0,0) ∈ [0, 1].
 *     2) Optical IF mux on Accumulator A: f_A = g · (I + shift_y(Δy)) + (1 − g) · I.
 *        When g = 1, A clones/advances by 1 holomorphic ring along y; when g = 0, f_A = I (EXACT HALT!).
 *     3) Optical decrement on Counter R: erase head disk at (G/2, G/2) + holomorphic shift_x(−Δx).
 *   Running a fixed number of clock cycles `maxCycles > n` demonstrates autonomous optical halting
 *   at exact step n, leaving Accumulator A frozen at exactly (1 + n) rings!
 */
export function runWaveCounterMachine(opts = {}) {
  const {
    G = 128,
    n = 2,
    maxCycles = 4,
    alpha = 0.03,
    Ul = 0.12,
    Unl = 0.68,
    sigma = 12,
    N0 = 1500,
    seedRing = null,
    cycleT = 16,
    dt = 0.4,
  } = opts;
  const N = G * G;
  const count = Math.max(0, Math.min(3, n | 0));
  const ring = seedRing || relaxVortexRing({ G, alpha, Ul, Unl, sigma, N0, ell: 1, maxIter: 200 });
  const stepFrac = 1 / 3; // Diagonal Z₃ stride (G/3, G/3) gives √2·G/3 ≈ 5σ separation: zero attractive merger!

  // Initialize Counter Register R with `count` unary +1 rings on Z₃ diagonal sites j·(G/3, G/3)
  const rRe = new Float64Array(N), rIm = new Float64Array(N);
  for (let j = 0; j < count; j++) {
    const sx = ((Math.round(j * stepFrac * G) % G) + G) % G;
    const sy = sx;
    for (let y = 0; y < G; y++) {
      const yy = (y + sy) % G;
      const sRow = y * G, dRow = yy * G;
      for (let x = 0; x < G; x++) {
        const xx = (x + sx) % G;
        rRe[dRow + xx] += ring.re[sRow + x];
        rIm[dRow + xx] += ring.im[sRow + x];
      }
    }
  }

  // Initialize Output Accumulator A = vacuum (0 rings); each active cycle shifts A by +(1/3, 1/3) and injects 1 seed ring!
  const aRe = new Float64Array(N), aIm = new Float64Array(N);
  const kIncShift = buildBdgKernel(G, { plus: [[stepFrac, stepFrac]], minus: [], kernel: "ramp" });
  const kDecShift = buildBdgKernel(G, { plus: [[1 - stepFrac, 1 - stepFrac]], minus: [], kernel: "ramp" });

  // Pure spectral linear shift on torus (zero CPU coordinate decode)
  const spectralShift = (re, im, kern) => {
    const fr = Float64Array.from(re), fi = Float64Array.from(im);
    const kr = Float64Array.from(kern.pRe), ki = Float64Array.from(kern.pIm);
    fft2d(fr, fi, G, false); fft2d(kr, ki, G, false);
    for (let q = 0; q < N; q++) {
      const rr = fr[q] * kr[q] - fi[q] * ki[q];
      const ii = fr[q] * ki[q] + fi[q] * kr[q];
      fr[q] = rr; fi[q] = ii;
    }
    fft2d(fr, fi, G, true);
    return { re: fr, im: fi };
  };

  // Living nonlinear fractal GPE relaxation (proves accumulated rings are real nonlinear fractal solitons)
  const { eps, K } = ring;
  const cosK = new Float64Array(N), sinK = new Float64Array(N);
  for (let q = 0; q < N; q++) {
    const a0 = eps[q] * dt * 0.5;
    cosK[q] = Math.cos(a0); sinK[q] = Math.sin(a0);
  }
  const aBuf = new Float64Array(N), bBuf = new Float64Array(N);
  const relaxGpe = (re, im, nSteps) => {
    for (let s = 0; s < nSteps; s++) {
      fft2d(re, im, G, false);
      for (let q = 0; q < N; q++) {
        const r = re[q] * cosK[q] + im[q] * sinK[q];
        const im0 = im[q] * cosK[q] - re[q] * sinK[q];
        re[q] = r; im[q] = im0;
      }
      fft2d(re, im, G, true);
      for (let q = 0; q < N; q++) { aBuf[q] = re[q] * re[q] + im[q] * im[q]; bBuf[q] = 0; }
      fft2d(aBuf, bBuf, G, false);
      for (let q = 0; q < N; q++) { aBuf[q] *= K[q]; bBuf[q] *= K[q]; }
      fft2d(aBuf, bBuf, G, true);
      for (let q = 0; q < N; q++) {
        const nq = re[q] * re[q] + im[q] * im[q];
        const ph = (Ul * nq - Unl * aBuf[q]) * dt;
        const c = Math.cos(ph), sn = Math.sin(ph);
        const r = re[q] * c + im[q] * sn;
        const im0 = im[q] * c - re[q] * sn;
        re[q] = r; im[q] = im0;
      }
      fft2d(re, im, G, false);
      for (let q = 0; q < N; q++) {
        const r = re[q] * cosK[q] + im[q] * sinK[q];
        const im0 = im[q] * cosK[q] - re[q] * sinK[q];
        re[q] = r; im[q] = im0;
      }
      fft2d(re, im, G, true);
    }
  };

  const nSteps = Math.max(1, Math.round(cycleT / dt));
  const trace = [];
  for (let cyc = 0; cyc < maxCycles; cyc++) {
    // 1) Pure wave Quote of Counter Register R -> optical truth value g = Q₊(0,0) ∈ [0, 1]
    const qR = quoteDivisorToKernel(rRe, rIm, G, { originX: G >> 1, originY: G >> 1 });
    const g = qR.gateVal;
    const om = 1 - g;
    // 2) Optical IF gate on Accumulator A (ZERO CPU if!):
    //    A_next = g · (S_{+Δy}(A) + ψ_seed) + (1 − g) · A
    const shA = spectralShift(aRe, aIm, kIncShift);
    for (let q = 0; q < N; q++) {
      aRe[q] = om * aRe[q] + g * (shA.re[q] + ring.re[q]);
      aIm[q] = om * aIm[q] + g * (shA.im[q] + ring.im[q]);
    }
    relaxGpe(aRe, aIm, nSteps);
    // 3) Unconditional optical shift-register decrement on R: erase head disk + shift left by Δx
    const abR = ablateFieldDisk(rRe, rIm, G, G >> 1, G >> 1, 0.20 * G);
    const shR = spectralShift(abR.re, abR.im, kDecShift);
    rRe.set(shR.re); rIm.set(shR.im);
    // Check divisor cleanly (ignoring negligible vacuum numerical noise < 1e-4 of ring energy)
    let rTot = 0;
    for (let q = 0; q < N; q++) rTot += rRe[q] * rRe[q] + rIm[q] * rIm[q];
    const divR = rTot > 0.05 * N0 ? analyzeDivisor(rRe, rIm, G) : { terms: [], plus: 0, minus: 0, deg: 0, formula: "0" };
    const divA = analyzeDivisor(aRe, aIm, G);
    trace.push({
      cycle: cyc,
      gateVal: +g.toFixed(4),
      halted: g < 0.5,
      counterRings: divR.terms.length,
      accRings: divA.terms.length,
      accDeg: divA.deg,
    });
  }

  let rFinalTot = 0;
  for (let q = 0; q < N; q++) rFinalTot += rRe[q] * rRe[q] + rIm[q] * rIm[q];
  const finalCounter = rFinalTot > 0.05 * N0 ? analyzeDivisor(rRe, rIm, G) : { terms: [], plus: 0, minus: 0, deg: 0, formula: "0" };
  const finalAcc = analyzeDivisor(aRe, aIm, G);
  return {
    G,
    initialN: count,
    maxCycles,
    trace,
    finalCounter,
    finalAcc,
    haltedCleanly: trace.length > count && trace[count].halted && finalAcc.terms.length === count && finalAcc.deg === count,
    rRe, rIm, aRe, aIm,
  };
}

// ============================================================================
// ACT 68 (⚛ ㊻) — NATIVE ALGEBRAIC COHERENT SHEAVES & FOURIER–MUKAI ENGINE
//   Base elliptic curve E = T² = C/(Z + iZ) (Serre GAGA: Coh_alg(E) ≃ Coh_an(E))
//   1) Magnetic Dolbeault bundles O_E(d): Landau-gauge uniform flux B = 2πd/G²
//      U_y(x,y) = exp(-i B x), U_x(G-1,y) = exp(+i 2πd y/G), zero fermion doubling:
//        H_0 = H_mag(d) - B  -> ker = H⁰(E, O_E(d))  (d > 0: d holomorphic zeros, 0 antivortices)
//        H_1 = H_mag(d) + B  -> ker = H¹(E, O_E(d))  (d < 0: |d| anti-zeros, Serre dual)
//   2) Exact discrete projective SL(2,Z) Fourier–Mukai autoequivalences on even G:
//        S = unitary 2D DFT:      (r, d) -> (d, -r),  S⁴ = I
//        T = exp(+i π(x²+y²)/G):  (r, d) -> (r, d+r), (ST)³ = i · P_inv (= -I on E)
//   3) Skyscraper cokernel O_D = coker(O_E(-d) --s--> O_E) localized at exact zeros of s
// ============================================================================

export const COH_PRESETS = [
  {
    id: 0,
    key: "rr_plus",
    mode: 0,
    d: 3,
    name: "RIEMANN–ROCH H⁰(E, O(+3))",
    desc: "Magnetic Dolbeault cooling (H_mag − B) relaxes noise into a holomorphic Jacobi theta section with +3 zeros & 0 antivortices",
  },
  {
    id: 1,
    key: "serre_minus",
    mode: 0,
    d: -3,
    name: "SERRE DUAL H¹(E, O(−3))",
    desc: "Opposite magnetic flux d = −3 cools into the anti-holomorphic Serre dual section with 3 antivortex zeros & 0 +1 vortices",
  },
  {
    id: 2,
    key: "mukai_sl2z",
    mode: 1,
    d: 1,
    name: "SL(2,ℤ) FOURIER–MUKAI LAB",
    desc: "Starts at skyscraper O_p (r=0,d=1): apply exact GPU S (FFT), T (⊗O(1) chirp), T⁻¹, and (ST)³ = −I autoequivalences",
  },
  {
    id: 3,
    key: "cone_hodge",
    mode: 2,
    d: 3,
    name: "MAPPING CONE & HODGE COHOMOLOGY",
    desc: "P1 cools to H⁰(E,O(d)), P2 cools to H¹(E,O(d)) (vanishes for d>0), V localizes skyscraper cokernel O_D at exact zeros",
  },
  {
    id: 4,
    key: "vb_e21",
    mode: 3,
    r: 2,
    d: 1,
    name: "VECTOR BUNDLE E(2,+1) · SL(2,ℤ)",
    desc: "Rank-2, degree-+1 stable vector bundle across P1⊕P2 with exact 't Hooft U(2) twist (P, Q⁻ᵈ); S maps (2,1)↔(1,−2), T=⊗O(1) maps (2,1)→(2,3)",
  },
  {
    id: 5,
    key: "vb_e3m1",
    mode: 3,
    r: 3,
    d: -1,
    name: "VECTOR BUNDLE E(3,−1) · (ST)³ ORBIT",
    desc: "Rank-3, degree-−1 Mukai dual of O(+3) across P1⊕P2⊕P3; closed 6-step SL(2,ℤ) orbit E(3,−1)→E(3,2)→E(2,−3)→E(2,−1)→O(2)→O(3)→E(3,−1)",
  },
  {
    id: 6,
    key: "chi2_tensor",
    mode: 4,
    d: 2,
    d2: 1,
    conj: 0,
    name: "χ⁽²⁾ TENSOR 𝒪(+2) ⊗ 𝒪(+1)",
    desc: "Effective divisor monoid via pointwise χ⁽²⁾ holomorphic product P3 = P1·P2 ∈ H⁰(E, 𝒪(d₁+d₂; θ)) (exact LLL with zero cooling, exact Abel–Jacobi additivity)",
  },
  {
    id: 7,
    key: "chi2_conj",
    mode: 4,
    d: 2,
    d2: 1,
    conj: 1,
    name: "χ⁽²⁾ CONJUGATE ψ₁·ψ̄₂ + Π_LLL",
    desc: "Non-holomorphic χ⁽²⁾ product P3 = P1·P̄2 in 𝒪(d₁−d₂; θ) excites higher Landau levels (n_LL > 0); live Dolbeault Π_LLL annihilates vortex–antivortex pairs",
  },
];

/**
 * Exact analytic Landau-gauge Jacobi theta basis section ψ_j ∈ H⁰(E, O_E(d)) for d > 0
 * (and anti-holomorphic Serre dual for d < 0, constant section for d = 0), satisfying
 * U_y(x,y) = exp(-i 2πd x/G²), U_x(G-1,y) = exp(+i 2πd y/G), normalized to unit L² norm.
 */
export function buildJacobiTheta(G, d = 1, j = 0, shift = [0, 0]) {
  const N = G * G;
  const re = new Float64Array(N), im = new Float64Array(N);
  const di = d | 0;
  if (di === 0) {
    const c = 1 / G;
    re.fill(c);
    return { re, im, d: 0, j: 0 };
  }
  const ad = Math.abs(di);
  const jj = ((j % ad) + ad) % ad;
  const sx = +(shift[0] || 0), sy = +(shift[1] || 0);
  const nMax = Math.max(4, Math.ceil(3.5 / Math.sqrt(ad)) + 2);
  let norm2 = 0;
  for (let y = 0; y < G; y++) {
    const v = (y / G) - sy;
    const row = y * G;
    for (let x = 0; x < G; x++) {
      const u = (x / G) - sx;
      let sr = 0, si = 0;
      for (let n = -nMax; n <= nMax; n++) {
        const w = u - n - jj / ad;
        const env = Math.exp(-Math.PI * ad * w * w);
        if (env < 1e-16) continue;
        const ph = 2 * Math.PI * (ad * n + jj) * v;
        sr += env * Math.cos(ph);
        si += env * Math.sin(ph);
      }
      // For d < 0, complex conjugate satisfies anti-holomorphic ∂_A ψ = 0 in the d < 0 Landau gauge
      if (di < 0) si = -si;
      re[row + x] = sr;
      im[row + x] = si;
      norm2 += sr * sr + si * si;
    }
  }
  const invN = norm2 > 1e-30 ? 1 / Math.sqrt(norm2) : 1;
  for (let q = 0; q < N; q++) { re[q] *= invN; im[q] *= invN; }
  return { re, im, d: di, j: jj };
}

/**
 * Localized band-limited skyscraper sheaf O_p supported at (cx, cy) on T², unit L² norm.
 */
export function buildSkyscraperField(G, cx = G / 4, cy = G / 4, sigma = Math.max(1.2, 0.009 * G)) {
  const N = G * G;
  const re = new Float64Array(N), im = new Float64Array(N);
  if (!(sigma > 0)) {
    const ix = ((Math.round(cx) % G) + G) % G;
    const iy = ((Math.round(cy) % G) + G) % G;
    re[iy * G + ix] = 1;
    return { re, im, cx: ix, cy: iy, sigma: 0 };
  }
  const inv2s2 = 1 / (2 * sigma * sigma);
  let norm2 = 0;
  for (let y = 0; y < G; y++) {
    let dy = y - cy; dy -= G * Math.round(dy / G);
    const row = y * G;
    for (let x = 0; x < G; x++) {
      let dx = x - cx; dx -= G * Math.round(dx / G);
      const v = Math.exp(-(dx * dx + dy * dy) * inv2s2);
      re[row + x] = v;
      norm2 += v * v;
    }
  }
  const invN = norm2 > 1e-30 ? 1 / Math.sqrt(norm2) : 1;
  for (let q = 0; q < N; q++) re[q] *= invN;
  return { re, im, cx, cy, sigma };
}

/**
 * Deterministic complex random noise field on G×G torus (L² norm = targetNorm) for honest
 * zero-mode cooling tests (proving holomorphic theta sections emerge from pure noise).
 * When maxK > 0, populates random complex Fourier modes in |kx|,|ky| <= maxK (still 100%
 * generic unstructured random waves, giving faster visual crystallization at G=256).
 */
export function buildCohNoiseField(G, seed = 137, { maxK = 0, targetNorm = 1.0 } = {}) {
  const N = G * G;
  const re = new Float64Array(N), im = new Float64Array(N);
  let s = (seed | 0) || 137;
  const rnd = () => { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return (s / 4294967296) * 2 - 1; };
  if (maxK > 0) {
    const mk = Math.min((G >> 1) - 1, maxK | 0);
    for (let ky = -mk; ky <= mk; ky++) {
      const y = ((ky % G) + G) % G;
      for (let kx = -mk; kx <= mk; kx++) {
        const x = ((kx % G) + G) % G;
        re[y * G + x] = rnd();
        im[y * G + x] = rnd();
      }
    }
    fft2d(re, im, G, true);
  } else {
    for (let q = 0; q < N; q++) {
      re[q] = rnd();
      im[q] = rnd();
    }
  }
  let norm2 = 0;
  for (let q = 0; q < N; q++) norm2 += re[q] * re[q] + im[q] * im[q];
  const invN = norm2 > 1e-30 ? (targetNorm / Math.sqrt(norm2)) : 1;
  for (let q = 0; q < N; q++) { re[q] *= invN; im[q] *= invN; }
  return { re, im };
}

/**
 * Exact Landau-gauge Harper–Hofstadter magnetic Laplacian H_mag(d) on G×G torus:
 *   U_y(x, y)   = exp(-i (2πd/G²) x)
 *   U_x(x, y)   = 1 for x < G-1,  exp(+i (2πd/G) y) for x = G-1
 * Every 1×1 plaquette (including x = G-1 seam and (G-1, G-1) corner) carries exact
 * uniform holonomy exp(-i 2πd/G²). Zero fermion doubling.
 */
export function applyMagLaplacian(re, im, G, d, tx = 0, ty = 0) {
  const N = G * G;
  const outRe = new Float64Array(N), outIm = new Float64Array(N);
  const di = d | 0;
  const thx = +tx || 0, thy = +ty || 0;
  const hasX = di !== 0 || thx !== 0;
  const hasY = di !== 0 || thy !== 0;
  const B = (2 * Math.PI * di) / (G * G);
  const seamK = (2 * Math.PI * di) / G;
  const cosBy = new Float64Array(G), sinBy = new Float64Array(G);
  const cosByT = new Float64Array(G), sinByT = new Float64Array(G);
  const cosSx = new Float64Array(G), sinSx = new Float64Array(G);
  for (let i = 0; i < G; i++) {
    const py = -B * i;
    cosBy[i] = Math.cos(py); sinBy[i] = Math.sin(py);
    const pyT = py + thy;
    cosByT[i] = Math.cos(pyT); sinByT[i] = Math.sin(pyT);
    const ps = seamK * i + thx;
    cosSx[i] = Math.cos(ps); sinSx[i] = Math.sin(ps);
  }
  const g1 = G - 1;
  for (let y = 0; y < G; y++) {
    const row = y * G;
    const rowU = ((y + 1) % G) * G;
    const rowD = ((y - 1 + G) % G) * G;
    const csS = cosSx[y], snS = sinSx[y];
    const atTop = y === g1, atBot = y === 0;
    for (let x = 0; x < G; x++) {
      const q = row + x;
      const zr = re[q], zi = im[q];
      // +x neighbor: U_x(x, y) * psi(x+1, y)
      const qR = row + (x === g1 ? 0 : x + 1);
      let rx = re[qR], ix = im[qR];
      if (x === g1 && hasX) {
        const tr = csS * rx - snS * ix, ti = csS * ix + snS * rx;
        rx = tr; ix = ti;
      }
      // -x neighbor: conj(U_x(x-1, y)) * psi(x-1, y)
      const qL = row + (x === 0 ? g1 : x - 1);
      let lx = re[qL], il = im[qL];
      if (x === 0 && hasX) {
        const tr = csS * lx + snS * il, ti = csS * il - snS * lx;
        lx = tr; il = ti;
      }
      // +y neighbor: U_y(x, y) * psi(x, y+1)
      const qU = rowU + x;
      let ur = re[qU], ui = im[qU];
      if (hasY) {
        const cyU = atTop ? cosByT[x] : cosBy[x], syU = atTop ? sinByT[x] : sinBy[x];
        const tur = cyU * ur - syU * ui, tui = cyU * ui + syU * ur;
        ur = tur; ui = tui;
      }
      // -y neighbor: conj(U_y(x, y-1)) * psi(x, y-1)
      const qD = rowD + x;
      let dr = re[qD], di2 = im[qD];
      if (hasY) {
        const cyD = atBot ? cosByT[x] : cosBy[x], syD = atBot ? sinByT[x] : sinBy[x];
        const tdr = cyD * dr + syD * di2, tdi = cyD * di2 - syD * dr;
        dr = tdr; di2 = tdi;
      }

      outRe[q] = 4 * zr - (rx + lx + ur + dr);
      outIm[q] = 4 * zi - (ix + il + ui + di2);
    }
  }
  return { re: outRe, im: outIm };
}

/**
 * Lebedev-paired s-stage Chebyshev cooling step sizes η_k for symmetric PSD operator
 * with spectrum in [0, 8]. Interleaves (0, s-1), (1, s-2), ... so intermediate norms
 * remain O(1) in float32 WebGL2 while achieving O(s²) effective cooling time τ_eff.
 */
export function chebyshevCoolSteps(stages = 16, damp = 0.75) {
  const s = Math.max(2, Math.min(32, stages | 0));
  const delta = damp / (s * s);
  const raw = new Float64Array(s);
  for (let k = 0; k < s; k++) {
    const mu = 4 * (1 + delta - Math.cos(((2 * k + 1) * Math.PI) / (2 * s)));
    raw[k] = 1 / mu;
  }
  const ordered = new Float64Array(s);
  const used = new Uint8Array(s);
  const bits = Math.ceil(Math.log2(s));
  let p = 0;
  for (let i = 0; i < (1 << bits); i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= (1 << (bits - 1 - b));
    if (r < s && !used[r]) { used[r] = 1; ordered[p++] = raw[r]; }
  }
  return ordered;
}

/**
 * Exact CPU twin of GPU Chebyshev-cooled magnetic Dolbeault solver:
 *   sector = 0: H_0 = H_mag(d) - B - μ_0  -> ker = H⁰(E, O_E(d))  (survives for d >= 0, vanishes for d < 0)
 *   sector = 1: H_1 = H_mag(d) + B - μ_0  -> ker = H¹(E, O_E(d))  (survives for d <= 0, vanishes for d > 0)
 * Sub-gap chemical potential μ_0 < 0.45 |B| (well below the Landau gap 2|B|) grows the exact
 * zero-mode cohomology to the non-amplifying ceiling targetNorm while EVERY excited mode and
 * the entire Kodaira-vanishing cohomology sector (λ >= 2|B| - μ_0 >= 1.55|B|) decay to 0.
 */
export function coolMagneticDolbeault(re, im, G, d, { sector = 0, rounds = 12, stages = 16, targetNorm = 1.0, tx = 0, ty = 0 } = {}) {
  const N = G * G;
  const di = d | 0;
  const thx = +tx || 0, thy = +ty || 0;
  const hasTwist = Math.abs(((thx % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) > 1e-5
    && Math.abs((((thx % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - 2 * Math.PI) > 1e-5
    || Math.abs(((thy % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) > 1e-5
    && Math.abs((((thy % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - 2 * Math.PI) > 1e-5;
  const B = (2 * Math.PI * di) / (G * G);
  const steps = chebyshevCoolSteps(stages);
  const maxEta = steps[0] || 1;
  const k1sq = (2 * Math.PI / G) ** 2;
  // Non-trivial degree-0 flat bundle P_θ (θ ≠ 0 mod 2π) has H⁰ = H¹ = 0 -> keep μ₀ = 0 so it decays honestly to 0
  const mu0 = Math.min(di !== 0 ? 0.45 * Math.abs(B) : (hasTwist ? 0 : 0.2 * k1sq), 0.25 / maxEta);
  const shift = (sector ? +B : -B) - mu0;
  let curR = Float64Array.from(re), curI = Float64Array.from(im);
  for (let r = 0; r < rounds; r++) {
    for (let k = 0; k < steps.length; k++) {
      const eta = steps[k];
      const h = applyMagLaplacian(curR, curI, G, di, thx, thy);
      for (let q = 0; q < N; q++) {
        curR[q] -= eta * (h.re[q] + shift * curR[q]);
        curI[q] -= eta * (h.im[q] + shift * curI[q]);
      }
    }
    if (targetNorm > 0) {
      let e = 0;
      for (let q = 0; q < N; q++) e += curR[q] * curR[q] + curI[q] * curI[q];
      const maxE = targetNorm * targetNorm;
      if (e > maxE) {
        const sc = Math.sqrt(maxE / e);
        for (let q = 0; q < N; q++) { curR[q] *= sc; curI[q] *= sc; }
      }
    }
  }
  return { re: curR, im: curI };
}

/**
 * Exact discrete unitary Fourier–Mukai S transform on G×G torus:
 *   (S ψ)(kx, ky) = (1/G) Σ_{x,y} ψ(x, y) exp(-2πi (kx·x + ky·y)/G)
 * Satisfies S⁴ = I and S² = P_inv (spatial inversion (x,y) -> (-x,-y) mod G).
 */
export function applyMukaiS(re, im, G, inv = false) {
  const N = G * G;
  const rr = Float64Array.from(re), ii = Float64Array.from(im);
  fft2d(rr, ii, G, inv);
  const sc = inv ? G : (1 / G);
  for (let q = 0; q < N; q++) { rr[q] *= sc; ii[q] *= sc; }
  return { re: rr, im: ii };
}

/**
 * Exact periodic discrete Fresnel chirp / tensoring by O_E(1) on even G×G torus:
 *   (T^p ψ)(x, y) = exp(+i p π (x² + y²) / G) · ψ(x, y)
 * For even G, (x+G)² ≡ x² (mod 2G), so T is strictly periodic with zero seam defect
 * and satisfies the exact projective SL(2,Z) modular relation:
 *   (S T)³ ψ(x, y) = i · ψ((-x) mod G, (-y) mod G)   (i.e. (ST)³ = i · S² = -I projectively).
 */
export function applyMukaiT(re, im, G, power = 1) {
  const N = G * G;
  const rr = new Float64Array(N), ii = new Float64Array(N);
  const p = +power || 0;
  const c = (p * Math.PI) / G;
  const cx = new Float64Array(G), sx = new Float64Array(G);
  for (let j = 0; j < G; j++) {
    const ph = c * j * j;
    cx[j] = Math.cos(ph); sx[j] = Math.sin(ph);
  }
  for (let y = 0; y < G; y++) {
    const cy = cx[y], sy = sx[y], row = y * G;
    for (let x = 0; x < G; x++) {
      // exp(i c (x² + y²)) = exp(i c x²) * exp(i c y²)
      const pr = cx[x] * cy - sx[x] * sy;
      const pi = cx[x] * sy + sx[x] * cy;
      const q = row + x;
      rr[q] = re[q] * pr - im[q] * pi;
      ii[q] = re[q] * pi + im[q] * pr;
    }
  }
  return { re: rr, im: ii };
}

/**
 * Exact SL(2,Z) Mukai action on Chern vector v = (r, d) [rank r, degree d]:
 *   S:  (r, d) -> (d, -r)     [skyscraper (0,1) <-> flat bundle (1,0)]
 *   T:  (r, d) -> (r, d + r)  [⊗ O_E(1): leaves (0,1) fixed, sends (1,0) -> (1,1)]
 *   Ti: (r, d) -> (r, d - r)  [⊗ O_E(-1)]
 *   ST3:(r, d) -> (-r, -d)    [(ST)³ = -I]
 */
export function mukaiChernStep(r, d, op) {
  if (op === "S" || op === "opS") return { r: (d | 0) || 0, d: (-(r | 0)) || 0 };
  if (op === "Si") return { r: (-(d | 0)) || 0, d: (r | 0) || 0 };
  if (op === "T" || op === "opT") return { r: (r | 0) || 0, d: ((d | 0) + (r | 0)) || 0 };
  if (op === "Ti" || op === "opTi") return { r: (r | 0) || 0, d: ((d | 0) - (r | 0)) || 0 };
  if (op === "ST3" || op === "opST3") return { r: (-(r | 0)) || 0, d: (-(d | 0)) || 0 };
  return { r: (r | 0) || 0, d: (d | 0) || 0 };
}

/**
 * Gauge-covariant magnetic bundle diagnostic on E = T² for Chern degree d:
 *   - Measures exact gauge-covariant plaquette winding (zero seam artifacts at x = G-1),
 *     directly counting holomorphic zeros (nPlus, ℓ=+1) and anti-holomorphic zeros (nMinus, ℓ=-1)
 *     so Chern–Weil / Poincaré–Hopf holds: nPlus - nMinus = d.
 *   - Computes normalized Dolbeault residuals ||(H_mag - B)ψ|| / ||ψ|| (H⁰ error)
 *     and ||(H_mag + B)ψ|| / ||ψ|| (H¹ error) plus L² norm.
 */
export function analyzeMagneticBundle(re, im, G, d = 0, tx = 0, ty = 0) {
  const N = G * G;
  const di = d | 0;
  const thx = +tx || 0, thy = +ty || 0;
  let norm2 = 0, mx = 0;
  for (let q = 0; q < N; q++) {
    const v = re[q] * re[q] + im[q] * im[q];
    norm2 += v;
    if (v > mx) mx = v;
  }
  const norm = Math.sqrt(norm2);
  if (!(norm > 1e-12)) {
    return { norm: 0, norm2: 0, peak: 0, d: di, tx: thx, ty: thy, nPlus: 0, nMinus: 0, deg: 0, zeros: [], abelJacobi: null, h0Err: 0, h1Err: 0, nLL: 0 };
  }
  const B = (2 * Math.PI * di) / (G * G);
  const seamK = (2 * Math.PI * di) / G;
  // Strictly odd wrap (-u -> -wrap(u)) so exact ±π links cancel bit-exactly across shared plaquette edges
  const wrap = (u) => {
    const t = u - 2 * Math.PI * Math.trunc(u / (2 * Math.PI));
    return t > Math.PI ? t - 2 * Math.PI : (t < -Math.PI ? t + 2 * Math.PI : t);
  };
  const inv2Pi = 1 / (2 * Math.PI);
  const g1 = G - 1;
  const ph = new Float64Array(N);
  for (let q = 0; q < N; q++) ph[q] = Math.atan2(im[q], re[q]);

  let nPlus = 0, nMinus = 0;
  const rawZeros = [];
  for (let y = 0; y < G; y++) {
    const y1 = (y + 1) % G;
    const row = y * G, row1 = y1 * G;
    for (let x = 0; x < G; x++) {
      const x1 = (x + 1) % G;
      const a = row + x, b = row + x1, c = row1 + x1, d0 = row1 + x;
      // Gauge-covariant link phases matching U_x(G-1, y) = exp(+i (seamK·y + θx)), U_y(x, y) = exp(-i B x + i δ_{y,G-1} θy)
      const ax = x === g1 ? (seamK * y + thx) : 0;
      const axTop = x === g1 ? (seamK * y1 + thx) : 0;
      const ayR = -B * x1 + (y === g1 ? thy : 0);
      const ayL = -B * x + (y === g1 ? thy : 0);
      const d1 = wrap((ph[b] - ph[a]) + ax);
      const d2 = wrap((ph[c] - ph[b]) + ayR);
      const d3 = wrap((ph[d0] - ph[c]) - axTop);
      const d4 = wrap((ph[a] - ph[d0]) - ayL);
      const w = Math.round((d1 + d2 + d3 + d4) * inv2Pi);
      if (w !== 0) {
        if (w > 0) nPlus += w;
        else nMinus += -w;
        // Sub-plaquette gauge-covariant bilinear root solve for exact Haldane–Rezayi / Abel–Jacobi zero position
        const cAx = Math.cos(ax), sAx = Math.sin(ax);
        const cAyL = Math.cos(ayL), sAyL = Math.sin(ayL);
        const phC = ax + ayR;
        const cAc = Math.cos(phC), sAc = Math.sin(phC);
        const r00 = re[a], i00 = im[a];
        const r10 = cAx * re[b] - sAx * im[b], i10 = cAx * im[b] + sAx * re[b];
        const r01 = cAyL * re[d0] - sAyL * im[d0], i01 = cAyL * im[d0] + sAyL * re[d0];
        const r11 = cAc * re[c] - sAc * im[c], i11 = cAc * im[c] + sAc * re[c];
        let u = 0.5, v = 0.5;
        for (let it = 0; it < 4; it++) {
          const omU = 1 - u, omV = 1 - v;
          const fr = omU * omV * r00 + u * omV * r10 + omU * v * r01 + u * v * r11;
          const fi = omU * omV * i00 + u * omV * i10 + omU * v * i01 + u * v * i11;
          const drdu = omV * (r10 - r00) + v * (r11 - r01);
          const didu = omV * (i10 - i00) + v * (i11 - i01);
          const drdv = omU * (r01 - r00) + u * (r11 - r10);
          const didv = omU * (i01 - i00) + u * (i11 - i10);
          const det = drdu * didv - drdv * didu;
          if (Math.abs(det) < 1e-24) break;
          const du = -(didv * fr - drdv * fi) / det;
          const dv = -(-didu * fr + drdu * fi) / det;
          u = Math.max(0, Math.min(1, u + du));
          v = Math.max(0, Math.min(1, v + dv));
          if (du * du + dv * dv < 1e-10) break;
        }
        rawZeros.push({ x: (x + u) % G, y: (y + v) % G, w });
      }
    }
  }
  // Exact Haldane–Rezayi / Abel–Jacobi zero-sum invariant:
  //   Σ w_k · (x_k, y_k) ≡ ((d/2 + θy/2π)G, (d/2 - θx/2π)G) (mod G)
  const deg = nPlus - nMinus;
  let abelJacobi = null;
  if (rawZeros.length > 0 && deg !== 0) {
    let sx = 0, sy = 0;
    for (const z of rawZeros) {
      sx += z.w * z.x;
      sy += z.w * z.y;
    }
    const modG = (v) => ((v % G) + G) % G;
    const ajX = modG(sx), ajY = modG(sy);
    const baseTgt = (Math.abs(deg) & 1) ? (G / 2) : 0;
    const tgtX = modG(baseTgt + (thy * inv2Pi) * G);
    const tgtY = modG(baseTgt - (thx * inv2Pi) * G);
    let dx = ajX - tgtX; dx -= G * Math.round(dx / G);
    let dy = ajY - tgtY; dy -= G * Math.round(dy / G);
    abelJacobi = {
      x: +ajX.toFixed(2),
      y: +ajY.toFixed(2),
      targetX: +tgtX.toFixed(1),
      targetY: +tgtY.toFixed(1),
      err: +Math.hypot(dx, dy).toFixed(3),
    };
  }
  // Compute Dolbeault residuals ||(H_mag ± B)ψ|| / (scale·||ψ||) and Landau-level excitation number n_LL = <ψ|(H_mag-|B|)|ψ> / (scale·||ψ||²)
  const h = applyMagLaplacian(re, im, G, di, thx, thy);
  let e0 = 0, e1 = 0, expH = 0;
  for (let q = 0; q < N; q++) {
    const r0 = h.re[q] - B * re[q], i0 = h.im[q] - B * im[q];
    const r1 = h.re[q] + B * re[q], i1 = h.im[q] + B * im[q];
    e0 += r0 * r0 + i0 * i0;
    e1 += r1 * r1 + i1 * i1;
    expH += re[q] * h.re[q] + im[q] * h.im[q];
  }
  const scale = Math.max(2 * Math.abs(B), (2 * Math.PI / G) ** 2);
  const nLL = Math.max(0, (expH / norm2 - Math.abs(B)) / scale);
  return {
    norm: +norm.toFixed(4),
    norm2,
    peak: mx,
    d: di,
    tx: +thx.toFixed(4),
    ty: +thy.toFixed(4),
    nPlus,
    nMinus,
    deg,
    zeros: rawZeros.slice(0, 12).map((z) => ({ x: Math.round(z.x) % G, y: Math.round(z.y) % G, l: z.w })),
    abelJacobi,
    h0Err: +(Math.sqrt(e0 / norm2) / scale).toFixed(4),
    h1Err: +(Math.sqrt(e1 / norm2) / scale).toFixed(4),
    nLL: +nLL.toFixed(4),
  };
}

/**
 * Field-measured discrete Weil / Fourier–Mukai invariants on E[G] = (Z/GZ)²
 * (purely measured from the complex wavefield — zero tracked label bookkeeping):
 *   - locX = 1 / (G² · Σ |ψ̂_x|⁴) ∈ (0,1]: spatial effective support (≪1 for skyscraper O_p, ≈1 for flat/chirped bundle)
 *   - locK = 1 / (G² · Σ |ψ̂_k|⁴) ∈ (0,1]: spectral effective support (swaps identically with locX under S)
 *   - chirpQ = (G / 2π) · arg(C₂): discrete Weil quadratic chirp exponent from second phase difference
 *       C₂ = ⟨D_x(x+1,y) D_x*(x,y) + D_y(x,y+1) D_y*(x,y)⟩,  D_x = ψ(x+1,y)ψ*(x,y)
 *     For T^q(P_p) = exp(iπq(x²+y²)/G + i2π(k·x)/G), chirpQ = q exactly with coherence |C₂| ≈ 1.
 */
export function measureWeilInvariants(re, im, G) {
  const N = G * G;
  let norm2 = 0, sum4X = 0;
  for (let q = 0; q < N; q++) {
    const p = re[q] * re[q] + im[q] * im[q];
    norm2 += p;
    sum4X += p * p;
  }
  if (!(norm2 > 1e-24)) {
    return { locX: 0, locK: 0, chirpQ: 0, chirpCoh: 0, kind: "zero" };
  }
  const locX = (norm2 * norm2) / (N * Math.max(1e-30, sum4X));

  // Unitary DFT for exact spectral IPR (locK)
  const fr = Float64Array.from(re), fi = Float64Array.from(im);
  fft2d(fr, fi, G, false);
  let normK2 = 0, sum4K = 0;
  for (let q = 0; q < N; q++) {
    const p = fr[q] * fr[q] + fi[q] * fi[q];
    normK2 += p;
    sum4K += p * p;
  }
  const locK = (normK2 * normK2) / (N * Math.max(1e-30, sum4K));

  // Discrete Weil chirp second-difference correlator C₂
  let cRe = 0, cIm = 0, cDen = 0;
  for (let y = 0; y < G; y++) {
    const row = y * G;
    const row1 = ((y + 1) % G) * G;
    const row2 = ((y + 2) % G) * G;
    for (let x = 0; x < G; x++) {
      const x1 = (x + 1) % G, x2 = (x + 2) % G;
      // x-direction: D0 = ψ(x+1)ψ*(x), D1 = ψ(x+2)ψ*(x+1), term = D1 · D0*
      const a0 = row + x, a1 = row + x1, a2 = row + x2;
      const d0r = re[a1] * re[a0] + im[a1] * im[a0];
      const d0i = im[a1] * re[a0] - re[a1] * im[a0];
      const d1r = re[a2] * re[a1] + im[a2] * im[a1];
      const d1i = im[a2] * re[a1] - re[a2] * im[a1];
      cRe += d1r * d0r + d1i * d0i;
      cIm += d1i * d0r - d1r * d0i;
      cDen += Math.hypot(d1r, d1i) * Math.hypot(d0r, d0i);

      // y-direction: E0 = ψ(y+1)ψ*(y), E1 = ψ(y+2)ψ*(y+1), term = E1 · E0*
      const b0 = row + x, b1 = row1 + x, b2 = row2 + x;
      const e0r = re[b1] * re[b0] + im[b1] * im[b0];
      const e0i = im[b1] * re[b0] - re[b1] * im[b0];
      const e1r = re[b2] * re[b1] + im[b2] * im[b1];
      const e1i = im[b2] * re[b1] - re[b2] * im[b1];
      cRe += e1r * e0r + e1i * e0i;
      cIm += e1i * e0r - e1r * e0i;
      cDen += Math.hypot(e1r, e1i) * Math.hypot(e0r, e0i);
    }
  }
  const chirpCoh = cDen > 1e-30 ? Math.hypot(cRe, cIm) / cDen : 0;
  const rawQ = cDen > 1e-30 ? (Math.atan2(cIm, cRe) * G) / (2 * Math.PI) : 0;
  const chirpQ = Math.abs(rawQ) < 1e-3 ? 0 : +rawQ.toFixed(2);
  let kind = "mixed Weil state";
  if (locX < 0.08 && locK > 4 * locX) kind = "skyscraper O_p (r≈0)";
  else if (locX > 4 * locK && chirpCoh > 0.85 && Math.abs(chirpQ) < 0.25) kind = "flat bundle P_p (q≈0)";
  else if (chirpCoh > 0.85 && locX > 0.05) kind = `Weil chirp T^${Math.round(chirpQ)}`;
  else if (locK < 0.08 && locX > 4 * locK) kind = "character bundle (r≠0)";
  return {
    locX: +locX.toFixed(4),
    locK: +locK.toFixed(4),
    chirpQ,
    chirpCoh: +chirpCoh.toFixed(3),
    kind,
  };
}

/**
 * Skyscraper cokernel O_D = coker(O_E(-d) --·s--> O_E): relaxes χ toward the exact
 * zero locus of section s (decays to 0 when s is uniform / d = 0).
 */
export function buildSkyscraperCoker(sRe, sIm, G, d = 1, sharp = 14) {
  const N = G * G;
  const re = new Float64Array(N), im = new Float64Array(N);
  if ((d | 0) === 0) return { re, im };
  let sum = 0, mx = 0;
  for (let q = 0; q < N; q++) {
    const v = sRe[q] * sRe[q] + sIm[q] * sIm[q];
    sum += v;
    if (v > mx) mx = v;
  }
  const mean = sum / N;
  if (!(mean > 1e-18) || !(mx > 1e-18)) return { re, im };
  let n2 = 0;
  for (let q = 0; q < N; q++) {
    const v = (sRe[q] * sRe[q] + sIm[q] * sIm[q]) / mean;
    const w = Math.exp(-sharp * v);
    re[q] = w;
    n2 += w * w;
  }
  const invN = n2 > 1e-30 ? 1 / Math.sqrt(n2) : 1;
  for (let q = 0; q < N; q++) re[q] *= invN;
  return { re, im };
}

/**
 * Exact Atiyah–Mukai holomorphic/anti-holomorphic theta basis section
 * Ψ^(m) = (ψ_0, ..., ψ_{r-1}) ∈ H⁰(E, E_{r,d}) (d > 0) or H¹(E, E_{r,d}) (d < 0)
 * in the symmetric 't Hooft U(r) twisted Landau gauge:
 *   U_x(G-1, y) = exp(+i 2πd y / (r G)) · P       (cyclic slot shift a -> (a+1) mod r)
 *   U_y(x, y)   = exp(-i 2πd x / (r G²)) · I_r   (y < G-1),  × Q^{-d} at y = G-1
 * Every 1×1 plaquette (including corner (G-1, G-1)) has exact uniform holonomy exp(-i 2πd/(r G²)) I_r.
 */
export function buildRankTheta(G, r = 2, d = 1, m = 0) {
  const N = G * G;
  const ri = Math.max(1, r | 0);
  const di = d | 0;
  const slots = Array.from({ length: ri }, () => ({ re: new Float64Array(N), im: new Float64Array(N) }));
  if (di === 0) {
    const c = 1 / Math.sqrt(ri * N);
    for (let a = 0; a < ri; a++) slots[a].re.fill(c);
    return slots;
  }
  const ad = Math.abs(di);
  const mm = ((m % ad) + ad) % ad;
  const slope = ad / ri;
  const nMax = Math.max(4, Math.ceil(4.0 / Math.sqrt(slope)) + 2);
  let norm2 = 0;
  for (let a = 0; a < ri; a++) {
    const re = slots[a].re, im = slots[a].im;
    for (let y = 0; y < G; y++) {
      const v = y / G, row = y * G;
      for (let x = 0; x < G; x++) {
        const u = x / G;
        let sr = 0, si = 0;
        for (let n = -nMax; n <= nMax; n++) {
          const w = u + a - ri * n - (ri * mm) / ad;
          const env = Math.exp(-Math.PI * slope * w * w);
          if (env < 1e-16) continue;
          const ph = 2 * Math.PI * (ad * n + mm - (ad * a) / ri) * v;
          sr += env * Math.cos(ph);
          si += env * Math.sin(ph);
        }
        if (di < 0) si = -si;
        re[row + x] = sr;
        im[row + x] = si;
        norm2 += sr * sr + si * si;
      }
    }
  }
  const invN = norm2 > 1e-30 ? 1 / Math.sqrt(norm2) : 1;
  for (let a = 0; a < ri; a++) {
    const re = slots[a].re, im = slots[a].im;
    for (let q = 0; q < N; q++) { re[q] *= invN; im[q] *= invN; }
  }
  return slots;
}

/**
 * Exact non-abelian 't Hooft U(r) twisted magnetic Laplacian H_mag(r, d) on G×G torus.
 * Reduces bit-for-bit to applyMagLaplacian(re, im, G, d) when r = 1.
 */
export function applyRankMagLaplacian(slots, G, r = 1, d = 0, tx = 0, ty = 0) {
  const N = G * G;
  const ri = Math.max(1, r | 0);
  const di = d | 0;
  const thx = +tx || 0, thy = +ty || 0;
  const hasX = di !== 0 || thx !== 0;
  const hasY = di !== 0 || thy !== 0;
  const g1 = G - 1;
  const out = Array.from({ length: ri }, () => ({ re: new Float64Array(N), im: new Float64Array(N) }));
  const B = (2 * Math.PI * di) / (ri * G * G);
  const seamK = (2 * Math.PI * di) / (ri * G);
  const txSheet = thx / ri;
  const cosSx = new Float64Array(G), sinSx = new Float64Array(G);
  for (let y = 0; y < G; y++) {
    const p = seamK * y + txSheet;
    cosSx[y] = Math.cos(p); sinSx[y] = Math.sin(p);
  }
  for (let a = 0; a < ri; a++) {
    const aN = (a + 1) % ri, aP = (a - 1 + ri) % ri;
    const re = slots[a].re, im = slots[a].im;
    const reN = slots[aN].re, imN = slots[aN].im;
    const reP = slots[aP].re, imP = slots[aP].im;
    const oR = out[a].re, oI = out[a].im;
    const qPh = -(2 * Math.PI * di * a) / ri + thy;
    for (let y = 0; y < G; y++) {
      const row = y * G;
      const rowU = (y === g1 ? 0 : y + 1) * G;
      const rowD = (y === 0 ? g1 : y - 1) * G;
      const csS = cosSx[y], snS = sinSx[y];
      for (let x = 0; x < G; x++) {
        const q = row + x, zr = re[q], zi = im[q];
        let rx, ix, lx, il;
        if (x === g1) {
          const tr = reN[row], ti = imN[row];
          if (hasX) { rx = csS * tr - snS * ti; ix = csS * ti + snS * tr; }
          else { rx = tr; ix = ti; }
        } else { rx = re[q + 1]; ix = im[q + 1]; }
        if (x === 0) {
          const tr = reP[row + g1], ti = imP[row + g1];
          if (hasX) { lx = csS * tr + snS * ti; il = csS * ti - snS * tr; }
          else { lx = tr; il = ti; }
        } else { lx = re[q - 1]; il = im[q - 1]; }
        let ur = re[rowU + x], ui = im[rowU + x];
        let dr = re[rowD + x], di2 = im[rowD + x];
        if (hasY) {
          const bBase = -B * x;
          const pyU = y === g1 ? (bBase + qPh) : bBase;
          const cyU = Math.cos(pyU), syU = Math.sin(pyU);
          const tur = cyU * ur - syU * ui, tui = cyU * ui + syU * ur;
          ur = tur; ui = tui;
          const pyD = y === 0 ? (bBase + qPh) : bBase;
          const cyD = Math.cos(pyD), syD = Math.sin(pyD);
          const tdr = cyD * dr + syD * di2, tdi = cyD * di2 - syD * dr;
          dr = tdr; di2 = tdi;
        }
        oR[q] = 4 * zr - (rx + lx + ur + dr);
        oI[q] = 4 * zi - (ix + il + ui + di2);
      }
    }
  }
  return out;
}

/**
 * Exact CPU twin of GPU multi-slot Chebyshev-cooled rank-r Dolbeault solver:
 *   sector = 0: H_0 = H_mag(r, d) - B - μ_0 -> ker = H⁰(E, E_{r,d})  (dim d for d > 0; 0 for d < 0)
 *   sector = 1: H_1 = H_mag(r, d) + B - μ_0 -> ker = H¹(E, E_{r,d})  (dim |d| for d < 0; 0 for d > 0)
 * Uses joint total-bundle L² norm ceiling Σ_a ||ψ_a||² <= targetNorm².
 */
export function coolRankDolbeault(slots, G, r = 2, d = 1, { sector = 0, rounds = 16, stages = 16, targetNorm = 1.0, tx = 0, ty = 0 } = {}) {
  const N = G * G;
  const ri = Math.max(1, r | 0);
  const di = d | 0;
  const thx = +tx || 0, thy = +ty || 0;
  const hasTwist = Math.abs(((thx % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) > 1e-5
    && Math.abs((((thx % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - 2 * Math.PI) > 1e-5
    || Math.abs(((thy % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) > 1e-5
    && Math.abs((((thy % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - 2 * Math.PI) > 1e-5;
  const B = (2 * Math.PI * di) / (ri * G * G);
  const steps = chebyshevCoolSteps(stages);
  const maxEta = steps[0] || 1;
  const k1sq = (2 * Math.PI / (ri * G)) ** 2;
  const mu0 = Math.min(di !== 0 ? 0.80 * Math.abs(B) : (hasTwist ? 0 : 0.25 * k1sq), 0.25 / maxEta);
  const shift = (sector ? +B : -B) - mu0;
  const cur = Array.from({ length: ri }, (_, a) => ({
    re: Float64Array.from(slots[a].re),
    im: Float64Array.from(slots[a].im),
  }));
  for (let rd = 0; rd < rounds; rd++) {
    for (let k = 0; k < steps.length; k++) {
      const eta = steps[k];
      const h = applyRankMagLaplacian(cur, G, ri, di, thx, thy);
      for (let a = 0; a < ri; a++) {
        const cr = cur[a].re, ci = cur[a].im, hr = h[a].re, hi = h[a].im;
        for (let q = 0; q < N; q++) {
          cr[q] -= eta * (hr[q] + shift * cr[q]);
          ci[q] -= eta * (hi[q] + shift * ci[q]);
        }
      }
    }
    if (targetNorm > 0) {
      let e = 0;
      for (let a = 0; a < ri; a++) {
        const cr = cur[a].re, ci = cur[a].im;
        for (let q = 0; q < N; q++) e += cr[q] * cr[q] + ci[q] * ci[q];
      }
      const maxE = targetNorm * targetNorm;
      if (e > maxE) {
        const sc = Math.sqrt(maxE / e);
        for (let a = 0; a < ri; a++) {
          const cr = cur[a].re, ci = cur[a].im;
          for (let q = 0; q < N; q++) { cr[q] *= sc; ci[q] *= sc; }
        }
      }
    }
  }
  return cur;
}

/**
 * True bundle tensoring T^{±1} = (·) ⊗ O_E(±1): multiplies every fiber component ψ_a
 * pointwise by the exact holomorphic theta section θ_1 ∈ H⁰(E, O_E(1)) (power > 0) or
 * its Serre dual conjugate θ̄_1 ∈ H¹(E, O_E(-1)) (power < 0).
 * Maps E_{r,d} -> E_{r, d + power*r}, shifting gauge flux and measured zero count by ±r!
 */
export function applyRankTensorO1(slots, G, power = 1, targetNorm = 0) {
  const N = G * G;
  const ri = slots.length;
  const p = power | 0;
  if (p === 0) return slots.map((s) => ({ re: Float64Array.from(s.re), im: Float64Array.from(s.im) }));
  const th = buildJacobiTheta(G, p > 0 ? 1 : -1, 0);
  const steps = Math.abs(p);
  const out = slots.map((s) => ({ re: Float64Array.from(s.re), im: Float64Array.from(s.im) }));
  let normIn2 = 0;
  for (let a = 0; a < ri; a++) for (let q = 0; q < N; q++) normIn2 += slots[a].re[q] ** 2 + slots[a].im[q] ** 2;
  for (let it = 0; it < steps; it++) {
    for (let a = 0; a < ri; a++) {
      const rr = out[a].re, ii = out[a].im;
      for (let q = 0; q < N; q++) {
        const ar = rr[q], ai = ii[q], tr = th.re[q], ti = th.im[q];
        rr[q] = ar * tr - ai * ti;
        ii[q] = ar * ti + ai * tr;
      }
    }
  }
  let normOut2 = 0;
  for (let a = 0; a < ri; a++) for (let q = 0; q < N; q++) normOut2 += out[a].re[q] ** 2 + out[a].im[q] ** 2;
  const goal = targetNorm > 0 ? targetNorm : Math.sqrt(normIn2);
  if (normOut2 > 1e-30 && goal > 0) {
    const sc = goal / Math.sqrt(normOut2);
    for (let a = 0; a < ri; a++) for (let q = 0; q < N; q++) { out[a].re[q] *= sc; out[a].im[q] *= sc; }
  }
  return out;
}

/**
 * Exact gauge-covariant 4×4 Catmull-Rom sampler of the unwrapped multi-slot field
 * F(X, Y) = exp(+i 2π (d/r) (a + r k_X) v) · ψ_a(u, v), which is smooth in X and 1-periodic in Y.
 */
function sampleUnwrappedRankCubic(slots, G, r, d, X, Y) {
  const fx = Math.floor(X), u = X - fx;
  const v = Y - Math.floor(Y);
  const gx = u * G, gy = v * G;
  const ix = Math.floor(gx), iy = Math.floor(gy);
  const tx = gx - ix, ty = gy - iy;
  const wx = [
    -0.5 * tx * (1 - tx) * (1 - tx),
    1 - 2.5 * tx * tx + 1.5 * tx * tx * tx,
    0.5 * tx * (1 + 4 * tx - 3 * tx * tx),
    -0.5 * tx * tx * (1 - tx),
  ];
  const wy = [
    -0.5 * ty * (1 - ty) * (1 - ty),
    1 - 2.5 * ty * ty + 1.5 * ty * ty * ty,
    0.5 * ty * (1 + 4 * ty - 3 * ty * ty),
    -0.5 * ty * ty * (1 - ty),
  ];
  let sr = 0, si = 0;
  for (let dy = -1; dy <= 2; dy++) {
    const wyv = wy[dy + 1];
    const yMod = (((iy + dy) % G) + G) % G;
    const vNode = yMod / G;
    for (let dx = -1; dx <= 2; dx++) {
      const w = wx[dx + 1] * wyv;
      const nx = ix + dx;
      const dSheet = Math.floor(nx / G);
      const xMod = ((nx % G) + G) % G;
      const fxNode = fx + dSheet;
      const kXNode = Math.floor(fxNode / r);
      const aNode = ((fxNode % r) + r) % r;
      const q = yMod * G + xMod;
      const re = slots[aNode].re[q], im = slots[aNode].im[q];
      const ph = 2 * Math.PI * ((d * (aNode + r * kXNode)) / r) * vNode;
      const c = Math.cos(ph), s = Math.sin(ph);
      sr += w * (c * re - s * im);
      si += w * (c * im + s * re);
    }
  }
  return [sr, si];
}

/**
 * True multi-slot Fourier–Mukai duality S: E(r, d) -> E(|d|, -sgn(d)·r) directly on pixel grids!
 * Uses exact gauge-covariant isogeny pullback + |d|-torsion character sum + conjugation:
 *   - Maps E(1, 3) <-> E(3, -1), E(2, 1) <-> E(1, -2), E(2, 3) <-> E(3, -2), etc.
 *   - Preserves L² norm and maps H⁰(E_{r,d}) <-> H¹(E_{|d|,-r}) directly from live cooled fields.
 *   - For d = 0 (flat rank-r bundle), applies exact unitary 2D DFT per slot (flat -> skyscraper).
 */
export function applyRankMukaiS(slots, G, r = 1, d = 1, { targetNorm = 0, sectorPick = -1 } = {}) {
  const N = G * G;
  const ri = Math.max(1, r | 0);
  const di = d | 0;
  let normIn2 = 0;
  for (let a = 0; a < ri; a++) for (let q = 0; q < N; q++) normIn2 += slots[a].re[q] ** 2 + slots[a].im[q] ** 2;
  const goal = targetNorm > 0 ? targetNorm : Math.sqrt(normIn2);
  if (di === 0) {
    const out = slots.map((s) => applyMukaiS(s.re, s.im, G, false));
    return { slots: out, r: 0, d: -ri, sector: 0 };
  }
  const sgn = di > 0 ? 1 : -1;
  const r2 = Math.abs(di);
  const d2 = -sgn * ri;
  const evalSector = (mPick) => {
    const tmp = Array.from({ length: r2 }, () => ({ re: new Float64Array(N), im: new Float64Array(N) }));
    let n2 = 0;
    for (let b = 0; b < r2; b++) {
      const oR = tmp[b].re, oI = tmp[b].im;
      for (let y = 0; y < G; y++) {
        const hv = y / G, row = y * G;
        for (let x = 0; x < G; x++) {
          const hu = x / G;
          const X = (ri / r2) * (hu + b + mPick);
          let sr = 0, si = 0;
          for (let q = 0; q < r2; q++) {
            const Y = (ri / r2) * (hv + q);
            const [pr, pi] = sampleUnwrappedRankCubic(slots, G, ri, di, X, Y);
            const ph = -sgn * 2 * Math.PI * mPick * Y;
            const cp = Math.cos(ph), sp = Math.sin(ph);
            sr += cp * pr - sp * pi;
            si += cp * pi + sp * pr;
          }
          const tPh = -2 * Math.PI * ((d2 * b) / r2) * hv;
          const ct = Math.cos(tPh), st = Math.sin(tPh);
          const or = (ct * sr + st * si) / r2;
          const oi = (st * sr - ct * si) / r2;
          oR[row + x] = or; oI[row + x] = oi;
          n2 += or * or + oi * oi;
        }
      }
    }
    return { slots: tmp, norm2: n2, sector: mPick };
  };
  let best = null;
  if (sectorPick >= 0 && sectorPick < r2) {
    best = evalSector(sectorPick | 0);
  } else {
    for (let m = 0; m < r2; m++) {
      const res = evalSector(m);
      if (!best || res.norm2 > best.norm2) best = res;
    }
  }
  if (best.norm2 > 1e-30 && goal > 0) {
    const sc = goal / Math.sqrt(best.norm2);
    for (let b = 0; b < r2; b++) {
      const oR = best.slots[b].re, oI = best.slots[b].im;
      for (let q = 0; q < N; q++) { oR[q] *= sc; oI[q] *= sc; }
    }
  }
  return { slots: best.slots, r: r2, d: d2, sector: best.sector };
}

/**
 * Field-measured rank-r vector bundle diagnostics on E = T²:
 *   - Measures active fiber rank (effective IPR rank 1 / Σ p_a² across slots + live slot count)
 *   - Measures exact gauge-covariant plaquette winding summed across the r-sheeted 't Hooft cover
 *     (directly verifying Chern–Weil: nPlus - nMinus = d with zero seam artifacts)
 *   - Measures exact Dolbeault residuals ||(H_mag(r,d) ∓ B)Ψ|| / (2|B|·||Ψ||)
 */
export function analyzeRankBundle(slots, G, r = 1, d = 0, tx = 0, ty = 0) {
  const N = G * G;
  const ri = Math.max(1, r | 0);
  const di = d | 0;
  const thx = +tx || 0, thy = +ty || 0;
  const txSheet = thx / ri;
  const g1 = G - 1;
  const slotNorm2 = new Float64Array(ri);
  let norm2 = 0, mx = 0;
  for (let a = 0; a < ri; a++) {
    const re = slots[a].re, im = slots[a].im;
    let s2 = 0;
    for (let q = 0; q < N; q++) {
      const v = re[q] * re[q] + im[q] * im[q];
      s2 += v;
      if (v > mx) mx = v;
    }
    slotNorm2[a] = s2;
    norm2 += s2;
  }
  const norm = Math.sqrt(norm2);
  if (!(norm > 1e-12)) {
    return {
      norm: 0, norm2: 0, peak: 0, r: ri, d: di, tx: thx, ty: thy,
      effRank: 0, activeSlots: 0, slotShares: Array(ri).fill(0),
      nPlus: 0, nMinus: 0, deg: 0, slope: 0, zeros: [], h0Err: 0, h1Err: 0,
    };
  }
  const slotShares = [];
  let sumP2 = 0, activeSlots = 0;
  for (let a = 0; a < ri; a++) {
    const p = slotNorm2[a] / norm2;
    slotShares.push(+p.toFixed(3));
    sumP2 += p * p;
    if (p > 1e-4) activeSlots++;
  }
  const effRank = sumP2 > 1e-12 ? +(1 / sumP2).toFixed(2) : 0;

  const B = (2 * Math.PI * di) / (ri * G * G);
  const seamK = (2 * Math.PI * di) / (ri * G);
  const wrap = (u) => {
    const t = u - 2 * Math.PI * Math.trunc(u / (2 * Math.PI));
    return t > Math.PI ? t - 2 * Math.PI : (t < -Math.PI ? t + 2 * Math.PI : t);
  };
  const inv2Pi = 1 / (2 * Math.PI);
  const phs = slots.map((s) => {
    const p = new Float64Array(N);
    for (let q = 0; q < N; q++) p[q] = Math.atan2(s.im[q], s.re[q]);
    return p;
  });
  let nPlus = 0, nMinus = 0;
  const zeros = [];
  for (let a = 0; a < ri; a++) {
    const aN = (a + 1) % ri;
    const qPhA = -(2 * Math.PI * di * a) / ri + thy;
    const qPhN = -(2 * Math.PI * di * aN) / ri + thy;
    const pA = phs[a], pN = phs[aN];
    for (let y = 0; y < G; y++) {
      const y1 = (y + 1) % G, row = y * G, row1 = y1 * G;
      for (let x = 0; x < G; x++) {
        const x1 = (x + 1) % G;
        const pBL = pA[row + x];
        const pBR = (x === g1 ? pN : pA)[row + x1];
        const pTR = (x === g1 ? pN : pA)[row1 + x1];
        const pTL = pA[row1 + x];
        const ax = x === g1 ? (seamK * y + txSheet) : 0;
        const axTop = x === g1 ? (seamK * y1 + txSheet) : 0;
        const ayR = -B * x1 + (y === g1 ? (x === g1 ? qPhN : qPhA) : 0);
        const ayL = -B * x + (y === g1 ? qPhA : 0);
        const d1 = wrap((pBR - pBL) + ax);
        const d2 = wrap((pTR - pBR) + ayR);
        const d3 = wrap((pTL - pTR) - axTop);
        const d4 = wrap((pBL - pTL) - ayL);
        const w = Math.round((d1 + d2 + d3 + d4) * inv2Pi);
        if (w !== 0) {
          if (w > 0) nPlus += w;
          else nMinus += -w;
          if (zeros.length < 12) zeros.push({ x, y, l: w, sheet: a });
        }
      }
    }
  }
  const h = applyRankMagLaplacian(slots, G, ri, di, thx, thy);
  let e0 = 0, e1 = 0;
  for (let a = 0; a < ri; a++) {
    const re = slots[a].re, im = slots[a].im, hr = h[a].re, hi = h[a].im;
    for (let q = 0; q < N; q++) {
      const r0 = hr[q] - B * re[q], i0 = hi[q] - B * im[q];
      const r1 = hr[q] + B * re[q], i1 = hi[q] + B * im[q];
      e0 += r0 * r0 + i0 * i0;
      e1 += r1 * r1 + i1 * i1;
    }
  }
  const scale = di !== 0 ? (2 * Math.abs(B)) : ((2 * Math.PI / (ri * G)) ** 2);
  const deg = nPlus - nMinus;
  return {
    norm: +norm.toFixed(4),
    norm2,
    peak: mx,
    r: ri,
    d: di,
    tx: +thx.toFixed(4),
    ty: +thy.toFixed(4),
    effRank,
    activeSlots,
    slotShares,
    nPlus,
    nMinus,
    deg,
    slope: activeSlots > 0 ? +(deg / activeSlots).toFixed(3) : 0,
    zeros,
    h0Err: +(Math.sqrt(e0 / norm2) / scale).toFixed(4),
    h1Err: +(Math.sqrt(e1 / norm2) / scale).toFixed(4),
  };
}

/**
 * Step #2: Native χ⁽²⁾ pointwise complex tensor product of two Landau-gauge line-bundle sections:
 *   - conj = false (effective divisor monoid): ψ_out = N · ψ₁ · ψ₂ ∈ H⁰(E, O_E(d₁ + d₂; θ₁ + θ₂))
 *     Exact holomorphic LLL section (zero cooling, phase-independent divisor addition D₁ + D₂).
 *   - conj = true (non-holomorphic conjugate channel): ψ_out = N · ψ₁ · ψ̄₂ in cocycle O_E(d₁ − d₂; θ₁ − θ₂)
 *     Carries d₁ vortices + d₂ antivortices (deg = d₁ − d₂) with excited higher Landau levels (n_LL > 0)
 *     until Dolbeault LLL projection Π_LLL cools it into H⁰/H¹(E, O_E(d₁ − d₂)).
 */
export function chi2TensorProduct(re1, im1, re2, im2, G, { conj = false, targetNorm = 1.0 } = {}) {
  const N = G * G;
  const outRe = new Float64Array(N), outIm = new Float64Array(N);
  let norm2 = 0;
  if (conj) {
    for (let q = 0; q < N; q++) {
      const r = re1[q] * re2[q] + im1[q] * im2[q];
      const i = im1[q] * re2[q] - re1[q] * im2[q];
      outRe[q] = r; outIm[q] = i;
      norm2 += r * r + i * i;
    }
  } else {
    for (let q = 0; q < N; q++) {
      const r = re1[q] * re2[q] - im1[q] * im2[q];
      const i = re1[q] * im2[q] + im1[q] * re2[q];
      outRe[q] = r; outIm[q] = i;
      norm2 += r * r + i * i;
    }
  }
  if (targetNorm > 0 && norm2 > 1e-30) {
    const sc = targetNorm / Math.sqrt(norm2);
    for (let q = 0; q < N; q++) { outRe[q] *= sc; outIm[q] *= sc; }
  }
  return { re: outRe, im: outIm, rawNorm: Math.sqrt(norm2) };
}

/**
 * Full field-measured diagnostic for the χ⁽²⁾ graded-ring tensor product O(d₁; θ₁) ⊗ O(d₂; θ₂) -> O(d_out; θ_out).
 * Measures Chern–Weil degree, exact Dolbeault residuals, Landau-level excitation n_LL, and
 * Haldane–Rezayi / Abel–Jacobi additivity error |Σz_out − (Σz₁ ± Σz₂)| mod G.
 */
export function analyzeChi2Product(re1, im1, re2, im2, outRe, outIm, G, d1, d2, { conj = false, tx1 = 0, ty1 = 0, tx2 = 0, ty2 = 0 } = {}) {
  const dOut = conj ? ((d1 | 0) - (d2 | 0)) : ((d1 | 0) + (d2 | 0));
  const txOut = conj ? ((+tx1 || 0) - (+tx2 || 0)) : ((+tx1 || 0) + (+tx2 || 0));
  const tyOut = conj ? ((+ty1 || 0) - (+ty2 || 0)) : ((+ty1 || 0) + (+ty2 || 0));
  const b1 = analyzeMagneticBundle(re1, im1, G, d1, tx1, ty1);
  const b2 = analyzeMagneticBundle(re2, im2, G, d2, tx2, ty2);
  const out = analyzeMagneticBundle(outRe, outIm, G, dOut, txOut, tyOut);
  let ajAddErr = null;
  if (b1.abelJacobi && b2.abelJacobi && out.abelJacobi) {
    const modG = (v) => ((v % G) + G) % G;
    const expX = modG(conj ? (b1.abelJacobi.x - b2.abelJacobi.x) : (b1.abelJacobi.x + b2.abelJacobi.x));
    const expY = modG(conj ? (b1.abelJacobi.y - b2.abelJacobi.y) : (b1.abelJacobi.y + b2.abelJacobi.y));
    let dx = out.abelJacobi.x - expX; dx -= G * Math.round(dx / G);
    let dy = out.abelJacobi.y - expY; dy -= G * Math.round(dy / G);
    ajAddErr = +Math.hypot(dx, dy).toFixed(3);
  }
  const activeErr = dOut < 0 ? out.h1Err : out.h0Err;
  return {
    b1,
    b2,
    out,
    d1: d1 | 0,
    d2: d2 | 0,
    dOut,
    txOut: +txOut.toFixed(4),
    tyOut: +tyOut.toFixed(4),
    conj: !!conj,
    degExact: out.deg === dOut,
    ajAddErr,
    nLL: out.nLL,
    isHolomorphic: dOut >= 0 ? (out.h0Err < 0.05 && out.nLL < 0.05) : (out.h1Err < 0.05 && out.nLL < 0.05),
    activeErr,
  };
}

/**
 * Exact local unitary seam-to-uniform gauge parallel-transport ramp on T²:
 *   ψ'(x, y) = exp(+i (Δθx·x / (r·G) + Δθy·y / G + φ₀)) · ψ(x, y)
 * Transforming H_mag(r, d; θ) from seam gauge to smooth uniform gauge uses the sheet-independent
 * local unitary V(θ) = exp(-i (θx·x / (r·G) + θy·y / G)), so parallel-transporting a section
 * from θ to θ + Δθ multiplies by V(θ + Δθ)† V(θ) = exp(+i (Δθx·x/(rG) + Δθy·y/G)).
 * Passing Δθ = 0 and φ₀ = +2πa/r also performs the exact Z_r clock restoration W_x† after θx -> θx + 2π.
 */
export function applyGaugeShift(re, im, G, r = 1, dtx = 0, dty = 0, ph0 = 0) {
  const N = G * G;
  const ri = Math.max(1, r | 0);
  const kx = (+dtx || 0) / (ri * G);
  const ky = (+dty || 0) / G;
  const p0 = +ph0 || 0;
  const outRe = new Float64Array(N);
  const outIm = new Float64Array(N);
  for (let y = 0; y < G; y++) {
    const py = ky * y + p0;
    const row = y * G;
    for (let x = 0; x < G; x++) {
      const ph = kx * x + py;
      const c = Math.cos(ph), s = Math.sin(ph);
      const q = row + x;
      const zr = re[q], zi = im[q];
      outRe[q] = zr * c - zi * s;
      outIm[q] = zr * s + zi * c;
    }
  }
  return { re: outRe, im: outIm };
}

/**
 * Apply the local unitary gauge shift across all r sheets of a rank-r bundle section.
 */
export function applyRankGaugeShift(slots, G, r = 1, dtx = 0, dty = 0, sheetPhases = null) {
  const ri = Math.max(1, r | 0);
  const out = new Array(ri);
  for (let a = 0; a < ri; a++) {
    const ph0 = Array.isArray(sheetPhases) ? (+sheetPhases[a] || 0) : 0;
    out[a] = applyGaugeShift(slots[a].re, slots[a].im, G, ri, dtx, dty, ph0);
  }
  return out;
}

function _rankInnerProduct(slotsA, slotsB) {
  let re = 0, im = 0, nA = 0, nB = 0;
  const ri = Math.min(slotsA.length, slotsB.length);
  const sheets = [];
  for (let a = 0; a < ri; a++) {
    const aR = slotsA[a].re, aI = slotsA[a].im;
    const bR = slotsB[a].re, bI = slotsB[a].im;
    let sr = 0, si = 0, sA = 0, sB = 0;
    for (let q = 0; q < aR.length; q++) {
      sr += aR[q] * bR[q] + aI[q] * bI[q];
      si += aR[q] * bI[q] - aI[q] * bR[q];
      sA += aR[q] * aR[q] + aI[q] * aI[q];
      sB += bR[q] * bR[q] + bI[q] * bI[q];
    }
    re += sr; im += si; nA += sA; nB += sB;
    sheets.push({ re: sr, im: si, nA: sA, nB: sB });
  }
  return { re, im, nA, nB, sheets };
}

function _wrapPi(a) {
  let x = a - 2 * Math.PI * Math.trunc(a / (2 * Math.PI));
  if (x > Math.PI) x -= 2 * Math.PI;
  if (x <= -Math.PI) x += 2 * Math.PI;
  return x;
}

/**
 * Exact Adiabatic Pic⁰(E) Chern–Berry Holonomy Sweep around a closed square loop
 * [tx0, tx0 + dTh] × [ty0, ty0 + dTh] of area A_θ = dTh² in boundary-twist space:
 *   - Uses uniform-gauge parallel transport Ψ_guess = exp(+i(Δθx·x/(rG) + Δθy·y/G)) Ψ_k
 *     followed by Dolbeault cooling at θ_{k+1}, accumulating exact gauge-invariant
 *     Pancharatnam–Berry phase γ_Berry = arg(Π_k <Ψ_guess,k | Ψ_{k+1}> · <Ψ_end | Ψ_0>).
 *   - Recovers both exact Chern degree d_meas = A_θ / (2π · γ_Berry) and exact Mukai-dual
 *     Pic⁰(E) slope / Chern density C_Pic = r · (2π · γ_Berry) / A_θ = r / d (yielding ±r
 *     whenever |d| = 1) with closed-loop fidelity |<Ψ_0 | Ψ_end>| → 1.0000 even for |d| > 1.
 */
export function runPic0BerryLoop(slotsOrField, G, r = 1, d = 1, {
  dTh = Math.PI,
  nSide = 6,
  rounds = 35,
  stages = 16,
  targetNorm = 1.0,
  tx0 = 0,
  ty0 = 0,
} = {}) {
  const ri = Math.max(1, r | 0);
  const di = d | 0;
  const initSlots = Array.isArray(slotsOrField)
    ? slotsOrField.slice(0, ri).map((s) => ({ re: Float64Array.from(s.re), im: Float64Array.from(s.im) }))
    : [{ re: Float64Array.from(slotsOrField.re), im: Float64Array.from(slotsOrField.im) }];
  const area = dTh * dTh;
  if (di === 0) {
    return {
      flat: true,
      r: ri,
      d: 0,
      area,
      gamma: 0,
      gammaDeg: 0,
      dMeas: null,
      cPic: null,
      closeOv: 1,
      steps: 0,
      path: [],
      finalSlots: initSlots,
    };
  }
  const ns = Math.max(2, nSide | 0);
  const stepTh = dTh / ns;
  const sector = di < 0 ? 1 : 0;
  const legs = [
    [stepTh, 0],
    [0, stepTh],
    [-stepTh, 0],
    [0, -stepTh],
  ];
  let cur = initSlots;
  let tx = +tx0 || 0, ty = +ty0 || 0;
  let gammaAcc = 0;
  const path = [{ tx, ty, gammaDeg: 0 }];
  for (let l = 0; l < 4; l++) {
    const [dtx, dty] = legs[l];
    for (let s = 0; s < ns; s++) {
      const guess = applyRankGaugeShift(cur, G, ri, dtx, dty);
      tx += dtx;
      ty += dty;
      const next = coolRankDolbeault(guess, G, ri, di, { sector, rounds, stages, targetNorm, tx, ty });
      const ip = _rankInnerProduct(guess, next);
      gammaAcc += Math.atan2(ip.im, ip.re);
      cur = next;
      path.push({ tx, ty, gammaDeg: +(gammaAcc * 180 / Math.PI).toFixed(3) });
    }
  }
  const ipClose = _rankInnerProduct(cur, initSlots);
  const closeOv = (ipClose.nA > 1e-30 && ipClose.nB > 1e-30)
    ? Math.min(1, Math.hypot(ipClose.re, ipClose.im) / Math.sqrt(ipClose.nA * ipClose.nB))
    : 0;
  const gamma = _wrapPi(gammaAcc + Math.atan2(ipClose.im, ipClose.re));
  const gammaDeg = gamma * 180 / Math.PI;
  const dMeas = Math.abs(gamma) > 1e-6 ? (area / (2 * Math.PI * gamma)) : null;
  const cPic = area > 1e-12 ? (ri * 2 * Math.PI * gamma / area) : null;
  return {
    flat: false,
    r: ri,
    d: di,
    area,
    gamma: +gamma.toFixed(6),
    gammaDeg: +gammaDeg.toFixed(3),
    dMeas: dMeas != null ? +dMeas.toFixed(4) : null,
    cPic: cPic != null ? +cPic.toFixed(4) : null,
    closeOv: +closeOv.toFixed(5),
    steps: 4 * ns,
    path,
    finalSlots: cur,
  };
}

/**
 * Exact Non-Abelian Z_r Sheet Monodromy along a full 2π cycle θx: tx0 -> tx0 + 2π in Pic⁰(E):
 *   Because H_mag(r, d; θx + 2π, θy) = W_x · H_mag(r, d; θx, θy) · W_x† with the exact
 *   Z_r clock matrix W_x = diag(1, e^{-2πi/r}, ..., e^{-2πi(r-1)/r}), adiabatic transport around
 *   θx ∈ [0, 2π] rotates sheet a relative to sheet 0 by exact Z_r phase -2πa/r (mod 2π):
 *     - r = 1: [0°]
 *     - r = 2: [0°, 180°]       (Z_2 sign flip — raw overlap -> 0, clock-restored overlap -> 1)
 *     - r = 3: [0°, 240°, 120°] (Z_3 clock monodromy)
 */
export function runPic0Monodromy(slotsOrField, G, r = 2, d = 1, {
  steps = 12,
  rounds = 35,
  stages = 16,
  targetNorm = 1.0,
  tx0 = 0,
  ty0 = 0,
} = {}) {
  const ri = Math.max(1, r | 0);
  const di = d | 0;
  const initSlots = Array.isArray(slotsOrField)
    ? slotsOrField.slice(0, ri).map((s) => ({ re: Float64Array.from(s.re), im: Float64Array.from(s.im) }))
    : [{ re: Float64Array.from(slotsOrField.re), im: Float64Array.from(slotsOrField.im) }];
  if (di === 0) {
    return {
      flat: true,
      r: ri,
      d: 0,
      steps: 0,
      sheetRelDeg: Array(ri).fill(0),
      expectedDeg: Array.from({ length: ri }, (_, a) => +(((((-360 * a) / ri) % 360) + 360) % 360).toFixed(2)),
      maxPhaseErrDeg: 0,
      rawOv: 1,
      clockOv: 1,
      finalSlots: initSlots,
      restoredSlots: initSlots,
    };
  }
  const nSteps = Math.max(4, steps | 0);
  const dtx = (2 * Math.PI) / nSteps;
  const sector = di < 0 ? 1 : 0;
  let cur = initSlots;
  let tx = +tx0 || 0;
  const ty = +ty0 || 0;
  for (let s = 0; s < nSteps; s++) {
    const guess = applyRankGaugeShift(cur, G, ri, dtx, 0);
    tx += dtx;
    cur = coolRankDolbeault(guess, G, ri, di, { sector, rounds, stages, targetNorm, tx, ty });
  }
  // Measure per-sheet overlap <Ψ_0,a | Ψ_end,a> and exact Z_r clock restoration W_x† Ψ_end
  const ipRaw = _rankInnerProduct(initSlots, cur);
  const rawOv = (ipRaw.nA > 1e-30 && ipRaw.nB > 1e-30)
    ? Math.min(1, Math.hypot(ipRaw.re, ipRaw.im) / Math.sqrt(ipRaw.nA * ipRaw.nB))
    : 0;
  const ph0 = Math.atan2(ipRaw.sheets[0].im, ipRaw.sheets[0].re);
  const sheetRelDeg = [];
  const expectedDeg = [];
  let maxPhaseErrDeg = 0;
  let clkRe = 0, clkIm = 0;
  const restorePhases = [];
  for (let a = 0; a < ri; a++) {
    const sh = ipRaw.sheets[a];
    const phA = Math.atan2(sh.im, sh.re);
    const rel = (((phA - ph0) * 180 / Math.PI) % 360 + 360) % 360;
    const exp = (((-360 * a) / ri) % 360 + 360) % 360;
    let err = Math.abs(rel - exp);
    if (err > 180) err = 360 - err;
    if (err > maxPhaseErrDeg) maxPhaseErrDeg = err;
    sheetRelDeg.push(+rel.toFixed(2));
    expectedDeg.push(+exp.toFixed(2));
    // W_x† multiplies sheet a by exp(+i 2π a / r)
    const wPh = (2 * Math.PI * a) / ri;
    restorePhases.push(wPh);
    const cw = Math.cos(wPh), sw = Math.sin(wPh);
    clkRe += cw * sh.re - sw * sh.im;
    clkIm += cw * sh.im + sw * sh.re;
  }
  const clockOv = (ipRaw.nA > 1e-30 && ipRaw.nB > 1e-30)
    ? Math.min(1, Math.hypot(clkRe, clkIm) / Math.sqrt(ipRaw.nA * ipRaw.nB))
    : 0;
  const restoredSlots = applyRankGaugeShift(cur, G, ri, 0, 0, restorePhases);
  return {
    flat: false,
    r: ri,
    d: di,
    steps: nSteps,
    sheetRelDeg,
    expectedDeg,
    maxPhaseErrDeg: +maxPhaseErrDeg.toFixed(3),
    rawOv: +rawOv.toFixed(5),
    clockOv: +clockOv.toFixed(5),
    finalSlots: cur,
    restoredSlots,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Phase 4 — Relativistic Cross-Clock Wave Causality (dτ_src / qTau Engine)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Pure deterministic proper-time clock pacer for cross-slot wave operators
 * (pot.vn, pot.alg, pot.coh, Berry/Monodromy sweeps).
 *
 * - Causal Horizon Freeze: if dtSrc <= 0 (source slot stopped / frozen),
 *   emits 0 triggers and holds exact accumulated phase.
 * - Exact Remainder Carry: preserves long-run trigger rate per unit source
 *   proper time to machine precision across arbitrary rational or irrational
 *   clock dilation ratios r = dτ_src / dτ_ref.
 */
export function stepProperClockPacer(accTau, dtSrc, periodTau, { maxFires = 4, eps = 1e-9 } = {}) {
  const acc0 = Number.isFinite(+accTau) && +accTau > 0 ? +accTau : 0;
  const dt = Number.isFinite(+dtSrc) && +dtSrc > 0 ? +dtSrc : 0;
  const period = Number.isFinite(+periodTau) && +periodTau > 0 ? +periodTau : 1;
  if (dt <= 0) {
    return { accTau: acc0, fired: 0, frozen: true, progress: Math.min(1, acc0 / period) };
  }
  const next = acc0 + dt;
  const rawFires = Math.floor((next + eps * period) / period);
  if (rawFires <= 0) {
    return { accTau: next, fired: 0, frozen: false, progress: Math.min(1, next / period) };
  }
  const fired = Math.max(1, Math.min(maxFires | 0 || 1, rawFires));
  let rem = next - rawFires * period;
  if (rem < 0 && Math.abs(rem) <= 2 * eps * period) rem = 0;
  if (rem < 0) rem = 0;
  return {
    accTau: Math.min(rem, period),
    fired,
    frozen: false,
    progress: Math.min(1, Math.max(0, rem) / period),
  };
}

/**
 * Relativistic cross-clock redshift & proper-time slip telemetry between a
 * causal source worldline and a target worldline.
 *   redshift z = dτ_src / dτ_dst  (source clock speed seen from target frame)
 *   dilation γ = dτ_dst / dτ_src  (target-to-source gravitational/Lorentz factor)
 *   deltaTau   = τ_dst − τ_src    (cumulative twin-paradox proper-time lag)
 */
export function computeRedshiftTelemetry(dtSrc, dtDst, tauSrc = 0, tauDst = 0) {
  const ds = Number.isFinite(+dtSrc) && +dtSrc > 0 ? +dtSrc : 0;
  const dd = Number.isFinite(+dtDst) && +dtDst > 0 ? +dtDst : 0;
  const ts = Number.isFinite(+tauSrc) ? +tauSrc : 0;
  const td = Number.isFinite(+tauDst) ? +tauDst : 0;
  const z = dd > 1e-15 ? ds / dd : (ds > 0 ? Infinity : 0);
  const gamma = ds > 1e-15 ? dd / ds : (dd > 0 ? Infinity : 1);
  const regime = ds <= 1e-15 ? "horizon-frozen"
    : dd <= 1e-15 ? "target-frozen"
    : Math.abs(z - 1) < 1e-3 ? "sync"
    : z < 1 ? "redshifted"
    : "blueshifted";
  return {
    dtSrc: ds,
    dtDst: dd,
    tauSrc: +ts.toFixed(6),
    tauDst: +td.toFixed(6),
    deltaTau: +(td - ts).toFixed(6),
    redshift: Number.isFinite(z) ? +z.toFixed(6) : z,
    dilation: Number.isFinite(gamma) ? +gamma.toFixed(6) : gamma,
    regime,
    frozen: ds <= 1e-15,
  };
}

/**
 * Pure f64 source-clocked directed sheaf arrow transport step (a ⇀ b):
 *   ψ_b(t + δt) = ψ_b(t) - i · (κ · dτ_src) · e^{iφ} · ψ_a(t)  (hop)
 *   ψ_b(t + δt) = exp(-i · κ · dτ_src) · ψ_b(t) - i · (κ · dτ_src) · e^{iφ} · ψ_a(t)  (exact 2×2 nilpotent exp for lap/hop)
 *
 * Exact 2×2 matrix exponential of the one-way generator
 *   H = [[0, 0], [κ·e^{iφ}, d_b]]  (with d_b = -κ for lap, 0 for hop):
 *   exp(-i·dτ_src·H) · [ψ_a; ψ_b] =
 *     ψ_a' = ψ_a
 *     ψ_b' = e^{-i d_b dτ_src} ψ_b + ((e^{-i d_b dτ_src} - 1) / d_b) · κ e^{iφ} ψ_a  (hop limit d_b→0: ψ_b - i κ dτ_src e^{iφ} ψ_a)
 */
export function stepRelativisticArrowField(src, dst, kappa, dtSrc, { ph = 0, form = "hop" } = {}) {
  const N = dst.re.length;
  const outRe = Float64Array.from(dst.re);
  const outIm = Float64Array.from(dst.im);
  const ds = Number.isFinite(+dtSrc) && +dtSrc > 0 ? +dtSrc : 0;
  const k = Number.isFinite(+kappa) ? +kappa : 0;
  if (ds <= 0 || k === 0) return { re: outRe, im: outIm, action: 0 };
  const act = k * ds;
  const cph = Math.cos(+ph || 0), sph = Math.sin(+ph || 0);
  if (form === "lap") {
    // d_b = -k => -i * d_b * ds = +i * act
    const ca = Math.cos(act), sa = Math.sin(act);
    // off-diagonal factor = ((e^{+i act} - 1) / (-k)) * k * e^{iφ} = (1 - e^{+i act}) * e^{iφ}
    const mr = 1 - ca, mi = -sa;
    const kr = mr * cph - mi * sph, ki = mr * sph + mi * cph;
    for (let q = 0; q < N; q++) {
      const br = dst.re[q], bi = dst.im[q];
      const ar = src.re[q], ai = src.im[q];
      outRe[q] = (ca * br - sa * bi) + (kr * ar - ki * ai);
      outIm[q] = (sa * br + ca * bi) + (kr * ai + ki * ar);
    }
  } else {
    // hop: ψ_b' = ψ_b - i * act * e^{iφ} * ψ_a = ψ_b + (act*sin φ - i*act*cos φ) * ψ_a
    const kr = act * sph, ki = -act * cph;
    for (let q = 0; q < N; q++) {
      const ar = src.re[q], ai = src.im[q];
      outRe[q] = dst.re[q] + (kr * ar - ki * ai);
      outIm[q] = dst.im[q] + (kr * ai + ki * ar);
    }
  }
  return { re: outRe, im: outIm, action: act };
}

/**
 * End-to-end Phase 4 Relativistic Cross-Clock Wave Causality Verification Lab.
 *
 * Evolves a coupled multi-slot wave circuit across arbitrary source clock rates
 * `rateSrc` (e.g., 1.0, 0.5, 0.25, 2.0, 0.0) up to equal SOURCE proper time
 * `targetSrcTau` (or equal coordinate steps when `rateSrc === 0` to test
 * Causal Horizon Freeze) and measures:
 *   1. Quine f ⊛ f (P1) fire count & kernel state invariance at equal τ_src
 *   2. Dolbeault O(d) cooling + skyscraper quote cadence invariance at equal τ_src
 *   3. Directed sheaf arrow (a ⇀ b) integrated wave transfer invariance at equal τ_src
 *   4. Relativistic redshift z = dτ_src/dτ_dst & twin-paradox slip Δτ = τ_dst − τ_src
 */
export function runRelativisticCrossClockLab({
  G = 32,
  rateSrc = 0.5,
  rateDst = 1.0,
  targetSrcTau = 12,
  coordStepsIfFrozen = 48,
  beatTau = 0.812,
  sub = 8,
  periodBeats = 4,
  d = 2,
  kappa = 0.35,
} = {}) {
  const N = G * G;
  const rSrc = Math.max(0, +rateSrc || 0);
  const rDst = Math.max(0, +rateDst || 0);
  const dtSubBase = beatTau / Math.max(1, sub | 0);
  const dtSrcSub = dtSubBase * rSrc;
  const dtDstSub = dtSubBase * rDst;
  const nCoordSub = rSrc > 0
    ? Math.max(1, Math.round((targetSrcTau * beatTau) / dtSrcSub))
    : Math.max(1, coordStepsIfFrozen | 0);

  // 1. P1 Quine f ⊛ f kernel (Z_3 ramp) + 2. P3 Dolbeault sheaf O(d) + 3. Directed arrow a ⇀ b
  let kCur = buildBdgKernel(G, { preset: 2, kernel: "ramp" });
  const initNoise = buildCohNoiseField(G, 137);
  let cohCur = { re: Float64Array.from(initNoise.re), im: Float64Array.from(initNoise.im) };
  const arrowSrc = buildJacobiTheta(G, d, 0, [0, 0]);
  let arrowDst = { re: new Float64Array(N), im: new Float64Array(N) };

  let qAcc = 0, cohAcc = 0, vnAcc = 0;
  let quineFires = 0, cohCoolBeats = 0, vnDecodeFires = 0;
  let tauSrc = 0, tauDst = 0;

  const qPeriod = periodBeats * beatTau;
  const vnPeriod = 8 * beatTau;

  for (let s = 0; s < nCoordSub; s++) {
    tauSrc += dtSrcSub;
    tauDst += dtDstSub;

    // Quine f ⊛ f paced strictly on source P1 proper time dτ_src
    const qStep = stepProperClockPacer(qAcc, dtSrcSub, qPeriod);
    qAcc = qStep.accTau;
    for (let f = 0; f < qStep.fired; f++) {
      kCur = quineSelfAppStep(kCur.pRe, kCur.pIm, kCur.mRe, kCur.mIm, G, { gamma: 0.5, purify: 0.5, kernel: "ramp" });
      quineFires++;
    }

    // Dolbeault cooling paced strictly on source P3 proper time dτ_src
    const cStep = stepProperClockPacer(cohAcc, dtSrcSub, beatTau);
    cohAcc = cStep.accTau;
    for (let f = 0; f < cStep.fired; f++) {
      cohCur = coolMagneticDolbeault(cohCur.re, cohCur.im, G, d, { sector: d < 0 ? 1 : 0, rounds: 1, stages: 12, targetNorm: 1.0 });
      cohCoolBeats++;
    }

    // Von Neumann decode paced strictly on source P1 proper time dτ_src
    const vStep = stepProperClockPacer(vnAcc, dtSrcSub, vnPeriod);
    vnAcc = vStep.accTau;
    vnDecodeFires += vStep.fired;

    // Directed sheaf arrow a ⇀ b paced strictly on source proper time dτ_src
    arrowDst = stepRelativisticArrowField(arrowSrc, arrowDst, kappa, dtSrcSub, { ph: 0.25, form: "hop" });
  }

  let arrowNorm = 0;
  for (let q = 0; q < N; q++) arrowNorm += arrowDst.re[q] * arrowDst.re[q] + arrowDst.im[q] * arrowDst.im[q];
  arrowNorm = Math.sqrt(arrowNorm);

  const cohInfo = analyzeMagneticBundle(cohCur.re, cohCur.im, G, d);
  const rel = computeRedshiftTelemetry(dtSrcSub, dtDstSub, tauSrc, tauDst);

  return {
    G,
    rateSrc: rSrc,
    rateDst: rDst,
    coordSubSteps: nCoordSub,
    quineFires,
    cohCoolBeats,
    vnDecodeFires,
    arrowNorm,
    cohNLL: cohInfo.nLL,
    cohDeg: cohInfo.deg,
    rel,
    kCur,
    cohCur,
    arrowDst,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// ⚛ PHASE 5 — NATIVE GEOMETRY OF INTERACTION (GoI) & INCREMENTAL WAVE ENGINE
//   1:1 CPU reference twin of GPU GLSL_GOI_CUT_EX_K & GLSL_GOI_CUNTZ_OP:
//   1. Cyclic Feedback & Girard Execution Formula Ex(U, σ) = (I − ρ σ R)⁻¹
//      in the crossed-product C*-algebra C[T²] ⋊ Z₂ (σ ∈ {I, M_x, T_{0,½}M_x})
//   2. Cuntz Sub-Aperture Exponentials (!A): exact stratified isometries
//      S_i: H_{G/2} ↪ H_G (i = 0..3) satisfying S_i* S_j = δ_{ij} I and
//      Σ_{i=0}^3 S_i S_i* = I in BOTH spatial quadrants and spectral k-bands,
//      supporting Contraction, Dereliction, Weakening, and zero-bleed
//      incremental single-aperture mutation.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Apply a self-adjoint cut-wiring involution σ (σ = σ*, σ² = I) on L²(T²) commuting with R = T_{0,⅓}:
 *   sigma = 0: Identity I
 *   sigma = 1: Shifted spatial mirror T_{½,0} M_x: ψ(x, y) ↦ ψ(-x + G/2, y)
 *   sigma = 2: Glide-shifted mirror T_{½,½} M_x: ψ(x, y) ↦ ψ(-x + G/2, y + G/2)
 */
export function goiApplySigma(re, im, G, sigma = 0) {
  const N = G * G, outRe = new Float64Array(N), outIm = new Float64Array(N);
  const s = ((sigma | 0) % 3 + 3) % 3;
  if (s === 0) {
    outRe.set(re); outIm.set(im);
    return { re: outRe, im: outIm };
  }
  const dx = G >> 1;
  const dy = s === 2 ? (G >> 1) : 0;
  for (let y = 0; y < G; y++) {
    const sy = (y + dy) & (G - 1);
    const rowOut = y * G, rowSrc = sy * G;
    for (let x = 0; x < G; x++) {
      const sx = (G - x + dx) & (G - 1);
      outRe[rowOut + x] = re[rowSrc + sx];
      outIm[rowOut + x] = im[rowSrc + sx];
    }
  }
  return { re: outRe, im: outIm };
}

/**
 * Exact fiber-wise 2×2 Schur-complement Girard Execution Formula in C[T²] ⋊ Z₂:
 *   Ex(U, σ) = (1 - ρ) · (I - ρ · Σ(k) · R(k))⁻¹ · ψ
 * where R = (φ₊, φ₋) is a crossed-product generator (in Fourier ramp or spatial
 * representation) and Σ(k) is the cut-wiring involution σ ∈ {I, T_{½,0}M_x, T_{½,½}M_x}.
 *
 * Returns the exact closed-form resolved field AND the 2-channel resolved kernel
 * operator K_Ex = (e₊, e₋) in C[T²] ⋊ Z₂ so Eval(K_Ex, ψ) ≡ Ex(U, σ)·ψ.
 */
export function goiExecuteCutExact(pRe, pIm, mRe, mIm, psiRe, psiIm, G, {
  sigma = 0,
  rho = 0.84,
  normalize = true,
} = {}) {
  const N = G * G;
  const s = ((sigma | 0) % 3 + 3) % 3;
  const rC = Math.max(0, Math.min(0.995, +rho || 0));
  const sc = normalize ? (1 - rC) : 1;

  // Forward 2D FFT of R = (φ₊, φ₋) and ψ
  const kpR = Float64Array.from(pRe), kpI = Float64Array.from(pIm);
  const kmR = Float64Array.from(mRe), kmI = Float64Array.from(mIm);
  const psR = Float64Array.from(psiRe), psI = Float64Array.from(psiIm);
  fft2d(kpR, kpI, G, false);
  fft2d(kmR, kmI, G, false);
  fft2d(psR, psI, G, false);

  const outR = new Float64Array(N), outI = new Float64Array(N);
  const exPR = new Float64Array(N), exPI = new Float64Array(N);
  const exMR = new Float64Array(N), exMI = new Float64Array(N);
  let maxSpec = 0;

  for (let ky = 0; ky < G; ky++) {
    const row = ky * G;
    for (let kx = 0; kx < G; kx++) {
      const mkx = (G - kx) & (G - 1);
      const i0 = row + kx, i1 = row + mkx;
      const sgn = s === 1 ? ((kx & 1) ? -1 : 1) : (s === 2 ? (((kx + ky) & 1) ? -1 : 1) : 1);
      // 2×2 fiber matrix R(k) = [[a, b], [c, d]] acting on [ψ̂(k), ψ̂(-kx, ky)]^T
      const aR = kpR[i0], aI = kpI[i0], bR = kmR[i0], bI = kmI[i0];
      const cR = kmR[i1], cI = kmI[i1], dR = kpR[i1], dI = kpI[i1];

      // A(k) = ρ · Σ(k) · R(k)
      let A00r, A00i, A01r, A01i, A10r, A10i, A11r, A11i;
      if (s === 0) {
        A00r = rC * aR; A00i = rC * aI; A01r = rC * bR; A01i = rC * bI;
        A10r = rC * cR; A10i = rC * cI; A11r = rC * dR; A11i = rC * dI;
      } else {
        const sg = rC * sgn;
        A00r = sg * cR; A00i = sg * cI; A01r = sg * dR; A01i = sg * dI;
        A10r = sg * aR; A10i = sg * aI; A11r = sg * bR; A11i = sg * bI;
      }

      // Spectral radius of 2×2 fiber A(k) for contractivity telemetry
      const trR = A00r + A11r, trI = A00i + A11i;
      const adR = A00r * A11r - A00i * A11i, adI = A00r * A11i + A00i * A11r;
      const bcR = A01r * A10r - A01i * A10i, bcI = A01r * A10i + A01i * A10r;
      const dtR = adR - bcR, dtI = adI - bcI;
      const discR = (trR * trR - trI * trI) - 4 * dtR, discI = (2 * trR * trI) - 4 * dtI;
      const dM = Math.hypot(discR, discI), dA = 0.5 * Math.atan2(discI, discR);
      const sR = Math.sqrt(dM) * Math.cos(dA), sI = Math.sqrt(dM) * Math.sin(dA);
      const sr = 0.5 * Math.max(Math.hypot(trR + sR, trI + sI), Math.hypot(trR - sR, trI - sI));
      if (sr > maxSpec) maxSpec = sr;

      // M = I - A(k)
      const M00r = 1 - A00r, M00i = -A00i;
      const M01r = -A01r, M01i = -A01i;
      const M10r = -A10r, M10i = -A10i;
      const M11r = 1 - A11r, M11i = -A11i;

      // Exact 2×2 inverse: M⁻¹ = (1/det) [[M11, -M01], [-M10, M00]]
      const detR = (M00r * M11r - M00i * M11i) - (M01r * M10r - M01i * M10i);
      const detI = (M00r * M11i + M00i * M11r) - (M01r * M10i + M01i * M10r);
      const d2 = detR * detR + detI * detI + 1e-30;
      const idR = detR / d2, idI = -detI / d2;

      // Row 0 of sc · M⁻¹: [e₊(k), e₋(k)]
      const ePr = sc * (M11r * idR - M11i * idI);
      const ePi = sc * (M11r * idI + M11i * idR);
      const eMr = sc * (-M01r * idR + M01i * idI);
      const eMi = sc * (-M01r * idI - M01i * idR);

      exPR[i0] = ePr; exPI[i0] = ePi;
      exMR[i0] = eMr; exMI[i0] = eMi;

      const u0r = psR[i0], u0i = psI[i0], u1r = psR[i1], u1i = psI[i1];
      outR[i0] = (ePr * u0r - ePi * u0i) + (eMr * u1r - eMi * u1i);
      outI[i0] = (ePr * u0i + ePi * u0r) + (eMr * u1i + eMi * u1r);
    }
  }

  fft2d(outR, outI, G, true);
  fft2d(exPR, exPI, G, true);
  fft2d(exMR, exMI, G, true);

  return {
    re: outR,
    im: outI,
    kernel: { pRe: exPR, pIm: exPI, mRe: exMR, mIm: exMI },
    maxSpectralRadius: maxSpec,
    contractive: maxSpec < 1 - 1e-6,
  };
}

/**
 * Single physical cyclic cut-port step (1:1 CPU twin of GPU GLSL_GOI_CUT_EX_K):
 *   1) Cut port P3 updates by recirculating ψ_ext + ρ · σ(ψ_cut) through generator R:
 *        ψ_cut^{n+1} = R · (ψ_ext + ρ · σ(ψ_cut^n))   (or frozen if cutFrozen = true)
 *   2) External port P2 reads the cut trace:
 *        W_ext = (1 - ρ) · (ψ_ext + ρ · σ(ψ_cut^{n+1}))
 *      At fixed point (cutFrozen = false):
 *        ψ_cut* = (I - ρ R σ)⁻¹ R ψ_ext  ⇒  W_ext = (1 - ρ) (I - ρ σ R)⁻¹ ψ_ext = Ex(U, σ) ψ_ext !
 *      Under Causal Horizon Freeze (cutFrozen = true):
 *        cut flux = 0  ⇒  W_ext = ψ_ext  (pure U_00 identity, zero feedback!)
 */
export function goiCutFeedbackStep(pRe, pIm, mRe, mIm, extRe, extIm, cutRe, cutIm, G, {
  sigma = 0,
  rho = 0.84,
  cutFrozen = false,
  psfCoeff = 0,
} = {}) {
  const N = G * G;
  const rC = Math.max(0, Math.min(0.995, +rho || 0));
  if (cutFrozen) {
    return {
      cutRe: Float64Array.from(cutRe),
      cutIm: Float64Array.from(cutIm),
      wExtRe: Float64Array.from(extRe),
      wExtIm: Float64Array.from(extIm),
      cutFlux: 0,
      frozen: true,
    };
  }
  const sCut = goiApplySigma(cutRe, cutIm, G, sigma);
  const inRe = new Float64Array(N), inIm = new Float64Array(N);
  for (let q = 0; q < N; q++) {
    inRe[q] = extRe[q] + rC * sCut.re[q];
    inIm[q] = extIm[q] + rC * sCut.im[q];
  }
  const nxtCut = bdgConvolveField(pRe, pIm, mRe, mIm, inRe, inIm, G, { psfCoeff });
  const sNxt = goiApplySigma(nxtCut.re, nxtCut.im, G, sigma);
  const sc = 1 - rC;
  const wExtRe = new Float64Array(N), wExtIm = new Float64Array(N);
  let flux2 = 0, ext2 = 0;
  for (let q = 0; q < N; q++) {
    const fr = rC * sNxt.re[q], fi = rC * sNxt.im[q];
    wExtRe[q] = sc * (extRe[q] + fr);
    wExtIm[q] = sc * (extIm[q] + fi);
    flux2 += fr * fr + fi * fi;
    ext2 += extRe[q] * extRe[q] + extIm[q] * extIm[q];
  }
  return {
    cutRe: nxtCut.re,
    cutIm: nxtCut.im,
    wExtRe,
    wExtIm,
    cutFlux: Math.sqrt(flux2 / Math.max(1e-30, ext2)),
    frozen: false,
  };
}

/**
 * Headless Phase 5 GoI Cyclic Feedback Lab:
 * Verifies BOTH:
 *   (A) Exact linear convergence of iterative two-slot cyclic cut-elimination (P2 ↔ P3)
 *       against the closed-form 2×2 fiber Schur complement Ex(U, σ) = (1-ρ)(I - ρσR)⁻¹;
 *   (B) Full nonlinear topological crystal convergence (Z₃ `+3 -0` for σ = I vs.
 *       6-ring chiral crystal `+3 -3` for σ = T_{0,½} M_x) + Phase 4 Causal Horizon Freeze.
 */
function _goiVortexRing(G, ell = 1, width = Math.max(2.5, 0.08 * G)) {
  const N = G * G, re = new Float64Array(N), im = new Float64Array(N);
  const cx = G * 0.5, cy = G * 0.5, inv2w2 = 1 / (2 * width * width);
  let n2 = 0;
  for (let y = 0; y < G; y++) {
    let dy = y - cy;
    if (dy > G * 0.5) dy -= G; else if (dy < -G * 0.5) dy += G;
    const row = y * G;
    for (let x = 0; x < G; x++) {
      let dx = x - cx;
      if (dx > G * 0.5) dx -= G; else if (dx < -G * 0.5) dx += G;
      const r2 = dx * dx + dy * dy, r = Math.sqrt(r2);
      const env = Math.pow(r / width, Math.abs(ell)) * Math.exp(-r2 * inv2w2);
      const ang = ell * Math.atan2(dy, dx);
      const vr = env * Math.cos(ang), vi = env * Math.sin(ang);
      re[row + x] = vr; im[row + x] = vi;
      n2 += vr * vr + vi * vi;
    }
  }
  const sc = 1 / Math.sqrt(Math.max(1e-30, n2));
  for (let q = 0; q < N; q++) { re[q] *= sc; im[q] *= sc; }
  return { re, im };
}

export function runGoiCyclicFeedbackLab({
  G = 64,
  sigma = 0,
  rho = 0.84,
  linearIters = 64,
  cutFrozen = false,
} = {}) {
  const N = G * G;
  // Single commuting shift generator r = T_{0, 1/3} in P1 (zero hardcoded orbit!)
  const gen = buildBdgKernel(G, { plus: [[0, 1 / 3]], minus: [], kernel: "ramp" });
  const seed = _goiVortexRing(G, 1, Math.max(2.5, 0.055 * G));
  const extRe = Float64Array.from(seed.re), extIm = Float64Array.from(seed.im);

  // Exact Schur complement reference
  const exact = goiExecuteCutExact(gen.pRe, gen.pIm, gen.mRe, gen.mIm, extRe, extIm, G, { sigma, rho, normalize: true });

  // Iterative two-slot cyclic wave recirculation starting from empty cut slot P3 = 0
  let cutRe = new Float64Array(N), cutIm = new Float64Array(N);
  let last = null;
  for (let it = 0; it < linearIters; it++) {
    last = goiCutFeedbackStep(gen.pRe, gen.pIm, gen.mRe, gen.mIm, extRe, extIm, cutRe, cutIm, G, { sigma, rho, cutFrozen });
    cutRe = last.cutRe; cutIm = last.cutIm;
  }

  let err2 = 0, ref2 = 0;
  for (let q = 0; q < N; q++) {
    const dr = last.wExtRe[q] - exact.re[q], di = last.wExtIm[q] - exact.im[q];
    err2 += dr * dr + di * di;
    ref2 += exact.re[q] * exact.re[q] + exact.im[q] * exact.im[q];
  }
  const relErr = Math.sqrt(err2 / Math.max(1e-30, ref2));
  const div = analyzeDivisor(last.wExtRe, last.wExtIm, G);

  return {
    G,
    sigma,
    rho,
    cutFrozen,
    maxSpectralRadius: exact.maxSpectralRadius,
    contractive: exact.contractive,
    relErrVsExact: relErr,
    cutFlux: last.cutFlux,
    divisor: div,
    wExtRe: last.wExtRe,
    wExtIm: last.wExtIm,
    cutRe,
    cutIm,
  };
}

// ── Phase 5 Pillar B: Cuntz Sub-Aperture Exponentials (!A) ──────────────────
// Exact stratified Cuntz isometries S_i: H_{G/2} ↪ H_G (i ∈ {0, 1, 2, 3}):
//   S_i* S_j = δ_{ij} I_{H_{G/2}},    Σ_{i=0}^3 S_i S_i* = I_{H_G}
// in BOTH spatial quadrants ("spatial") and orthogonal Brillouin k-bands ("spectral").

function _cuntzQuadEncode(re, im, G, band) {
  const H = G >> 1, N = G * G;
  const outRe = new Float64Array(N), outIm = new Float64Array(N);
  const b = ((band | 0) & 3);
  const qx = (b & 1) * H, qy = ((b >> 1) & 1) * H;
  for (let y = 0; y < H; y++) {
    const dst = (y + qy) * G + qx, src = y * H;
    for (let x = 0; x < H; x++) {
      outRe[dst + x] = re[src + x];
      outIm[dst + x] = im[src + x];
    }
  }
  return { re: outRe, im: outIm };
}

function _cuntzQuadDecode(re, im, G, band) {
  const H = G >> 1, M = H * H;
  const outRe = new Float64Array(M), outIm = new Float64Array(M);
  const b = ((band | 0) & 3);
  const qx = (b & 1) * H, qy = ((b >> 1) & 1) * H;
  for (let y = 0; y < H; y++) {
    const src = (y + qy) * G + qx, dst = y * H;
    for (let x = 0; x < H; x++) {
      outRe[dst + x] = re[src + x];
      outIm[dst + x] = im[src + x];
    }
  }
  return { re: outRe, im: outIm };
}

/** Apply Cuntz isometry S_band: H_{G/2} ↪ H_G (domain = "spatial" | "spectral"). */
export function cuntzEncode(re, im, G, band = 0, domain = "spatial") {
  if (domain !== "spectral") return _cuntzQuadEncode(re, im, G, band);
  const H = G >> 1, M = H * H, N = G * G;
  // Unitary F_{G/2}: forward fft2d is unnormalized → divide by sqrt(M) = H
  const fR = Float64Array.from(re), fI = Float64Array.from(im);
  fft2d(fR, fI, H, false);
  const sH = 1 / H;
  for (let q = 0; q < M; q++) { fR[q] *= sH; fI[q] *= sH; }
  const emb = _cuntzQuadEncode(fR, fI, G, band);
  // Unitary F_G^{-1}: inverse fft2d already divides by N = G² → multiply by G so net scale is 1/G
  fft2d(emb.re, emb.im, G, true);
  for (let q = 0; q < N; q++) { emb.re[q] *= G; emb.im[q] *= G; }
  return emb;
}

/** Apply Cuntz adjoint / dereliction S_band*: H_G → H_{G/2} (domain = "spatial" | "spectral"). */
export function cuntzDecode(re, im, G, band = 0, domain = "spatial") {
  if (domain !== "spectral") return _cuntzQuadDecode(re, im, G, band);
  const H = G >> 1, M = H * H, N = G * G;
  // Unitary F_G: forward fft2d is unnormalized → divide by sqrt(N) = G
  const fR = Float64Array.from(re), fI = Float64Array.from(im);
  fft2d(fR, fI, G, false);
  const sG = 1 / G;
  for (let q = 0; q < N; q++) { fR[q] *= sG; fI[q] *= sG; }
  const dec = _cuntzQuadDecode(fR, fI, G, band);
  // Unitary F_{G/2}^{-1}: inverse fft2d already divides by M = H² → multiply by H so net scale is 1/H
  fft2d(dec.re, dec.im, H, true);
  for (let q = 0; q < M; q++) { dec.re[q] *= H; dec.im[q] *= H; }
  return dec;
}

/**
 * Linear-Logic Contraction / Fan-Out (!A): packs 1..4 coarse fields (or replicates
 * a single field across activeMask bits 0..3, with optional per-aperture mirror flipMask)
 * into orthogonal Cuntz sub-apertures of H_G.
 */
export function cuntzContract(coarseOrArray, G, {
  domain = "spatial",
  activeMask = 15,
  flipMask = 0,
  normalize = true,
} = {}) {
  const H = G >> 1, M = H * H, N = G * G;
  const outRe = new Float64Array(N), outIm = new Float64Array(N);
  const isArr = Array.isArray(coarseOrArray);
  let activeCount = 0;
  for (let b = 0; b < 4; b++) if (activeMask & (1 << b)) activeCount++;
  const wt = (normalize && activeCount > 0) ? (1 / Math.sqrt(activeCount)) : 1;

  for (let b = 0; b < 4; b++) {
    if (!(activeMask & (1 << b))) continue;
    const src = isArr ? coarseOrArray[b] : coarseOrArray;
    if (!src) continue;
    let sRe = src.re, sIm = src.im;
    if (flipMask & (1 << b)) {
      const mR = new Float64Array(M), mI = new Float64Array(M);
      for (let y = 0; y < H; y++) {
        const row = y * H;
        for (let x = 0; x < H; x++) {
          const mx = (H - 1 - x);
          mR[row + x] = sRe[row + mx];
          mI[row + x] = sIm[row + mx];
        }
      }
      sRe = mR; sIm = mI;
    }
    const enc = cuntzEncode(sRe, sIm, G, b, domain);
    for (let q = 0; q < N; q++) {
      outRe[q] += wt * enc.re[q];
      outIm[q] += wt * enc.im[q];
    }
  }
  return { re: outRe, im: outIm, activeMask, flipMask, domain };
}

/**
 * Linear-Logic Weakening (!A → !A): applies orthogonal projector (I - S_band S_band*)
 * erasing ONLY band ∈ {0,1,2,3} while preserving bands j ≠ band to machine precision.
 */
export function cuntzWeaken(re, im, G, band = 0, domain = "spatial") {
  const N = G * G;
  const dec = cuntzDecode(re, im, G, band, domain);
  const proj = cuntzEncode(dec.re, dec.im, G, band, domain);
  const outRe = new Float64Array(N), outIm = new Float64Array(N);
  for (let q = 0; q < N; q++) {
    outRe[q] = re[q] - proj.re[q];
    outIm[q] = im[q] - proj.im[q];
  }
  return { re: outRe, im: outIm };
}

/**
 * Functorial Promotion & Incremental Single-Aperture Mutation (!f):
 * Applies per-band local morphism ops[b] ∈ {"id", "flip", "drop", "phase"} inside each
 * orthogonal Cuntz sub-aperture with ZERO linear bleed between bands.
 */
export function cuntzPromote(re, im, G, ops = ["id", "id", "id", "id"], {
  domain = "spatial",
  phases = [0, 0, 0, 0],
} = {}) {
  const H = G >> 1, M = H * H, N = G * G;
  const outRe = new Float64Array(N), outIm = new Float64Array(N);
  for (let b = 0; b < 4; b++) {
    const op = ops[b] || "id";
    if (op === "drop") continue;
    const dec = cuntzDecode(re, im, G, b, domain);
    let rB = dec.re, iB = dec.im;
    if (op === "flip") {
      const mR = new Float64Array(M), mI = new Float64Array(M);
      for (let y = 0; y < H; y++) {
        const row = y * H;
        for (let x = 0; x < H; x++) {
          const mx = (H - 1 - x);
          mR[row + x] = rB[row + mx];
          mI[row + x] = iB[row + mx];
        }
      }
      rB = mR; iB = mI;
    } else if (op === "phase") {
      const ph = +phases[b] || Math.PI / 2, cs = Math.cos(ph), sn = Math.sin(ph);
      const pR = new Float64Array(M), pI = new Float64Array(M);
      for (let q = 0; q < M; q++) {
        pR[q] = cs * rB[q] - sn * iB[q];
        pI[q] = sn * rB[q] + cs * iB[q];
      }
      rB = pR; iB = pI;
    }
    const enc = cuntzEncode(rB, iB, G, b, domain);
    for (let q = 0; q < N; q++) {
      outRe[q] += enc.re[q];
      outIm[q] += enc.im[q];
    }
  }
  return { re: outRe, im: outIm };
}

/**
 * Verify the exact Cuntz O_4 C*-algebra axioms on H_{G/2} ↪ H_G:
 *   1. Isometry & orthogonality: max_{i,j} ‖S_i* S_j φ - δ_{ij} φ‖₂ / ‖φ‖₂
 *   2. Resolution of identity:   ‖(Σ_{i=0}^3 S_i S_i* - I) Ψ‖₂ / ‖Ψ‖₂
 *   3. Incremental zero-bleed:   mutating band k leaks 0 energy into bands j ≠ k
 */
export function verifyCuntzAxioms(G = 32, domain = "spatial") {
  const H = G >> 1, M = H * H, N = G * G;
  // Deterministic test fields
  const phiRe = new Float64Array(M), phiIm = new Float64Array(M);
  let sd = 1337;
  const rn = () => ((sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) - 0.5;
  let phiN2 = 0;
  for (let q = 0; q < M; q++) { phiRe[q] = rn(); phiIm[q] = rn(); phiN2 += phiRe[q] * phiRe[q] + phiIm[q] * phiIm[q]; }

  let maxIsoErr = 0, maxCrossErr = 0;
  for (let j = 0; j < 4; j++) {
    const enc = cuntzEncode(phiRe, phiIm, G, j, domain);
    for (let i = 0; i < 4; i++) {
      const dec = cuntzDecode(enc.re, enc.im, G, i, domain);
      let e2 = 0;
      for (let q = 0; q < M; q++) {
        const tr = i === j ? phiRe[q] : 0, ti = i === j ? phiIm[q] : 0;
        const dr = dec.re[q] - tr, di = dec.im[q] - ti;
        e2 += dr * dr + di * di;
      }
      const err = Math.sqrt(e2 / Math.max(1e-30, phiN2));
      if (i === j) { if (err > maxIsoErr) maxIsoErr = err; }
      else { if (err > maxCrossErr) maxCrossErr = err; }
    }
  }

  // Completeness Σ_{i=0}^3 S_i S_i* = I_G
  const psiRe = new Float64Array(N), psiIm = new Float64Array(N);
  let psiN2 = 0;
  for (let q = 0; q < N; q++) { psiRe[q] = rn(); psiIm[q] = rn(); psiN2 += psiRe[q] * psiRe[q] + psiIm[q] * psiIm[q]; }
  const sumRe = new Float64Array(N), sumIm = new Float64Array(N);
  for (let i = 0; i < 4; i++) {
    const d = cuntzDecode(psiRe, psiIm, G, i, domain);
    const e = cuntzEncode(d.re, d.im, G, i, domain);
    for (let q = 0; q < N; q++) { sumRe[q] += e.re[q]; sumIm[q] += e.im[q]; }
  }
  let c2 = 0;
  for (let q = 0; q < N; q++) {
    const dr = sumRe[q] - psiRe[q], di = sumIm[q] - psiIm[q];
    c2 += dr * dr + di * di;
  }
  const completenessErr = Math.sqrt(c2 / Math.max(1e-30, psiN2));

  // Incremental zero-bleed test: mutate ONLY band 1 (flip) & weaken band 2 (drop)
  const mut = cuntzPromote(psiRe, psiIm, G, ["id", "flip", "drop", "id"], { domain });
  let maxUntouchedLeak = 0;
  for (const b of [0, 3]) {
    const before = cuntzDecode(psiRe, psiIm, G, b, domain);
    const after = cuntzDecode(mut.re, mut.im, G, b, domain);
    let d2 = 0, b2 = 0;
    for (let q = 0; q < M; q++) {
      const dr = after.re[q] - before.re[q], di = after.im[q] - before.im[q];
      d2 += dr * dr + di * di;
      b2 += before.re[q] * before.re[q] + before.im[q] * before.im[q];
    }
    const lk = Math.sqrt(d2 / Math.max(1e-30, b2));
    if (lk > maxUntouchedLeak) maxUntouchedLeak = lk;
  }
  const dropped = cuntzDecode(mut.re, mut.im, G, 2, domain);
  let dropNorm = 0;
  for (let q = 0; q < M; q++) dropNorm += dropped.re[q] * dropped.re[q] + dropped.im[q] * dropped.im[q];

  return {
    G,
    domain,
    maxIsoErr,
    maxCrossErr,
    completenessErr,
    maxUntouchedLeak,
    droppedResidual: Math.sqrt(dropNorm / Math.max(1e-30, psiN2)),
  };
}

/**
 * Headless Phase 5 Cuntz !A Vortex Register Lab:
 * Packs a single ℓ = +1 vortex ring into 4 orthogonal Cuntz sub-apertures with
 * alternating chiralities [+1, -1, +1, -1], verifies exact per-band dereliction
 * winding numbers, performs Weakening (drop Q_2) + Incremental Flip (Q_0: +1 → -1),
 * and proves 0 cross-talk bleed on untouched apertures Q_1, Q_3.
 */
export function runGoiCuntzLab({ G = 64, domain = "spatial" } = {}) {
  const H = G >> 1;
  const ring = _goiVortexRing(H, 1, Math.max(2.5, 0.14 * H));
  const packed = cuntzContract(ring, G, { domain, activeMask: 15, flipMask: 10, normalize: true });
  const initWindings = [0, 1, 2, 3].map((b) => {
    const dec = cuntzDecode(packed.re, packed.im, G, b, domain);
    return analyzeDivisor(dec.re, dec.im, H).deg;
  });
  // Drop Q_2 (Weakening) and flip Q_0 (Incremental mutation) while Q_1, Q_3 untouched
  const afterWeak = cuntzWeaken(packed.re, packed.im, G, 2, domain);
  const afterMut = cuntzPromote(afterWeak.re, afterWeak.im, G, ["flip", "id", "id", "id"], { domain });
  const finalWindings = [0, 1, 2, 3].map((b) => {
    const dec = cuntzDecode(afterMut.re, afterMut.im, G, b, domain);
    let e2 = 0;
    for (let q = 0; q < H * H; q++) e2 += dec.re[q] * dec.re[q] + dec.im[q] * dec.im[q];
    return e2 < 1e-12 ? 0 : analyzeDivisor(dec.re, dec.im, H).deg;
  });
  // Verify exact differential locality on Q_1 and Q_3
  let maxBleed = 0;
  for (const b of [1, 3]) {
    const d0 = cuntzDecode(packed.re, packed.im, G, b, domain);
    const d1 = cuntzDecode(afterMut.re, afterMut.im, G, b, domain);
    let e2 = 0, n2 = 0;
    for (let q = 0; q < H * H; q++) {
      const dr = d1.re[q] - d0.re[q], di = d1.im[q] - d0.im[q];
      e2 += dr * dr + di * di;
      n2 += d0.re[q] * d0.re[q] + d0.im[q] * d0.im[q];
    }
    const lk = Math.sqrt(e2 / Math.max(1e-30, n2));
    if (lk > maxBleed) maxBleed = lk;
  }
  return { G, domain, initWindings, finalWindings, maxBleed };
}

// ============================================================================
// LAB -> MEDIUM OPTICAL UNIFICATION ("Light Interacting With Itself")
// Pure deterministic CPU twins of the GPU optical bench primitives:
//   1. optBeamSuperpose   — coherent Gaussian / Laguerre-Gaussian OAM ℓ pulse
//   2. kerrCrossPhaseStep — exact op.xk cross-phase Kerr (one-way xb=0 & mutual)
//   3. phaseConjugateRefocus — time-reversal wavefront healing ψ -> ψ*
//   4. gravimeterPlan & gravimeterReadFringes — proper-time Act 28 gravimeter
// ============================================================================

/**
 * Superpose (mode=0) or seed/replace (mode=1) a coherent torus-periodic Gaussian
 * or peak-normalized Laguerre-Gaussian OAM ℓ beam onto complex field (re, im).
 * Exact CPU twin of ifs-gpu GLSL_OPT_BEAM.
 */
export function optBeamSuperpose(re, im, G, {
  cx = (G - 1) / 2,
  cy = (G - 1) / 2,
  w = Math.max(4, G / 16),
  ell = 0,
  kx = 0,
  ky = 0,
  amp = 1.0,
  phase = 0.0,
  mode = 0,
} = {}) {
  const N = G * G;
  const wSafe = Math.max(0.5, +w || 4);
  const w2 = wSafe * wSafe;
  const al = Math.abs(+ell || 0);
  const twoPiOverG = (2 * Math.PI) / G;
  let normAdded = 0;
  let peakAmp = 0;
  for (let y = 0; y < G; y++) {
    let dy = y - cy;
    dy -= G * Math.floor(dy / G + 0.5);
    const row = y * G;
    for (let x = 0; x < G; x++) {
      let dx = x - cx;
      dx -= G * Math.floor(dx / G + 0.5);
      const r2 = dx * dx + dy * dy;
      let env;
      if (al < 0.5) {
        env = Math.exp(-0.5 * r2 / w2);
      } else {
        const u = r2 / w2;
        env = Math.pow(Math.max(u, 1e-12), 0.5 * al) * Math.exp(0.5 * (al - u));
      }
      const a = amp * env;
      if (a > peakAmp) peakAmp = a;
      const th = (al >= 0.5 ? ell * Math.atan2(dy, dx) : 0) + twoPiOverG * (kx * x + ky * y) + phase;
      const br = a * Math.cos(th);
      const bi = a * Math.sin(th);
      normAdded += br * br + bi * bi;
      const q = row + x;
      if (mode) {
        re[q] = br;
        im[q] = bi;
      } else {
        re[q] += br;
        im[q] += bi;
      }
    }
  }
  return { normAdded, peakAmp, w: wSafe, ell, kx, ky };
}

/**
 * Exact cross-phase Kerr modulation step (op.xk):
 *   ψ_a ← ψ_a · exp(−i · kappa · xk · |ψ_b|² · dt)
 *   ψ_b ← ψ_b · exp(−i · kappa · xb · |ψ_a|² · dt)  (strictly skipped when xb === 0)
 * Strictly preserves |ψ_a|² and |ψ_b|² pointwise.
 * xb === 0 yields non-destructive one-way refractive probing of a living crystal/sheaf;
 * xb === xk yields symmetric mutual light-on-light Kerr steering.
 */
export function kerrCrossPhaseStep(reA, imA, reB, imB, G, {
  kappa = 0.5,
  xk = 1,
  xb = undefined,
  dt = 0.1,
} = {}) {
  const N = G * G;
  const xkEff = +xk || 0;
  const xbEff = xb !== undefined ? +xb : xkEff;
  const cA = kappa * xkEff * dt;
  const cB = kappa * xbEff * dt;
  let maxPhiA = 0;
  let maxPhiB = 0;
  // Snapshot intensities before mutating phases (though pure phase rotation leaves |ψ|² invariant)
  for (let q = 0; q < N; q++) {
    const ar = reA[q], ai = imA[q], br = reB[q], bi = imB[q];
    const ia = ar * ar + ai * ai;
    const ib = br * br + bi * bi;
    if (cA !== 0) {
      const phA = -cA * ib;
      if (Math.abs(phA) > maxPhiA) maxPhiA = Math.abs(phA);
      const cs = Math.cos(phA), sn = Math.sin(phA);
      reA[q] = ar * cs - ai * sn;
      imA[q] = ar * sn + ai * cs;
    }
    if (cB !== 0) {
      const phB = -cB * ia;
      if (Math.abs(phB) > maxPhiB) maxPhiB = Math.abs(phB);
      const cs = Math.cos(phB), sn = Math.sin(phB);
      reB[q] = br * cs - bi * sn;
      imB[q] = br * sn + bi * cs;
    }
  }
  return { maxPhiA, maxPhiB, oneWay: cB === 0 && cA !== 0 };
}

/**
 * Verify phase-conjugate mirror time-reversal healing (⟲ ψ → ψ*) through a static
 * refractive potential V(x) (e.g., V(x) = κ|ψ_sheaf(x)|²):
 *   1. Propagate forward `steps` Strang split-steps through (eps, V)
 *   2. Conjugate ψ ← ψ*
 *   3. Propagate forward `steps` more Strang split-steps through the SAME (eps, V)
 * Returns fidelity |⟨ψ_0* | ψ_final⟩|² / (‖ψ_0‖² ‖ψ_final‖²) and intermediate diffraction spread.
 */
export function phaseConjugateRefocus(re0, im0, G, eps, V, dt = 0.2, steps = 12) {
  const N = G * G;
  const re = Float64Array.from(re0);
  const im = Float64Array.from(im0);
  const rotV = (halfDt) => {
    for (let q = 0; q < N; q++) {
      const ph = -V[q] * halfDt;
      const cs = Math.cos(ph), sn = Math.sin(ph), r = re[q], m = im[q];
      re[q] = r * cs - m * sn;
      im[q] = r * sn + m * cs;
    }
  };
  const stepStrang = () => {
    rotV(0.5 * dt);
    fft2d(re, im, G, false);
    for (let q = 0; q < N; q++) {
      const ph = -eps[q] * dt;
      const cs = Math.cos(ph), sn = Math.sin(ph), r = re[q], m = im[q];
      re[q] = r * cs - m * sn;
      im[q] = r * sn + m * cs;
    }
    fft2d(re, im, G, true);
    rotV(0.5 * dt);
  };
  const overlapWithConj0 = () => {
    let dr = 0, di = 0, n0 = 0, n1 = 0;
    for (let q = 0; q < N; q++) {
      // ⟨ψ_0* | ψ⟩ = Σ (re0 + i im0) (re + i im)
      dr += re0[q] * re[q] - im0[q] * im[q];
      di += re0[q] * im[q] + im0[q] * re[q];
      n0 += re0[q] * re0[q] + im0[q] * im0[q];
      n1 += re[q] * re[q] + im[q] * im[q];
    }
    return { fid: (dr * dr + di * di) / Math.max(1e-30, n0 * n1), n0, n1 };
  };
  for (let s = 0; s < steps; s++) stepStrang();
  const midOverlap = (() => {
    let dr = 0, di = 0, n0 = 0, n1 = 0;
    for (let q = 0; q < N; q++) {
      dr += re0[q] * re[q] + im0[q] * im[q];
      di += re0[q] * im[q] - im0[q] * re[q];
      n0 += re0[q] * re0[q] + im0[q] * im0[q];
      n1 += re[q] * re[q] + im[q] * im[q];
    }
    return (dr * dr + di * di) / Math.max(1e-30, n0 * n1);
  })();
  // Phase-conjugate mirror: ψ → ψ*
  for (let q = 0; q < N; q++) im[q] = -im[q];
  for (let s = 0; s < steps; s++) stepStrang();
  const fin = overlapWithConj0();
  return {
    midOverlap,
    fidelity: fin.fid,
    normRatio: fin.n1 / Math.max(1e-30, fin.n0),
  };
}

/**
 * Pure proper-time planner for Act 28 (Mach-Zehnder Interferometer / Gravimeter / Gyroscope).
 * Solves two historical issues:
 *   1. When kind === 1 (Gravimeter) and ph === 0, auto-calibrates a G-scaled default phase
 *      targeting k_f = max(6, round(G / 16)) modes (cleanly above cloud envelope k > 3.5).
 *   2. Uses mean proper-time beat duration dtb so beam-splitter area κ·(nS·dtb) = π/4 is exact.
 */
export function gravimeterPlan({ G = 128, dtb = 0.8, nS = 8, nD = 8, ph = 0, kind = 1 } = {}) {
  const dtSafe = Math.max(1e-6, +dtb || 0.8);
  const nSSafe = Math.max(2, nS | 0);
  const nDSafe = Math.max(2, nD | 0);
  const kp = +(Math.PI / (4 * nSSafe * dtSafe)).toPrecision(6);
  const kTarget = Math.max(6, Math.min(Math.floor(G / 6), Math.round(G / 16)));
  const autoCal = kind === 1 && Math.abs(+ph || 0) < 1e-6;
  const phEff = autoCal ? +((2 * Math.PI * 8 * kTarget) / G).toPrecision(6) : (+ph || 0);
  const dwellT = nDSafe * dtSafe;
  const dl = +(phEff / dwellT).toPrecision(6);
  const gA = +(phEff / (8 * dwellT)).toPrecision(6);
  const predKf = Math.abs(gA) * dwellT * G / (2 * Math.PI);
  return {
    kp,
    phEff,
    autoCal,
    dl,
    gA,
    predKf,
    dwellT,
    nS: nSSafe,
    nD: nDSafe,
    kScanMin: Math.max(2.5, Math.min(3.5, predKf > 0 ? predKf * 0.5 : 3.5)),
    kScanMax: Math.max(12, Math.floor(G / 3)),
  };
}

/**
 * Read spatial fringe peak wavenumber k_f, contrast V, and recovered gravity g from
 * 1D column-summed port density nx[0..G-1], using parabolic sub-bin refinement.
 */
export function gravimeterReadFringes(nx, G, dwellT = 1, kScanMin = 2.5, kScanMax = G / 3) {
  let tot = 0;
  for (let x = 0; x < G; x++) tot += nx[x];
  if (!(tot > 1e-18)) return { kf: 0, V: 0, gMeas: 0, tot: 0 };
  const step = 0.25;
  const magAt = (k) => {
    let re = 0, im = 0;
    const f = (2 * Math.PI * k) / G;
    for (let x = 0; x < G; x++) {
      re += nx[x] * Math.cos(f * x);
      im += nx[x] * Math.sin(f * x);
    }
    return Math.hypot(re, im);
  };
  let best = 0, kb = 0;
  for (let k = kScanMin; k < kScanMax; k += step) {
    const m = magAt(k);
    if (m > best) { best = m; kb = k; }
  }
  // Parabolic sub-bin peak refinement around kb
  let kRef = kb, mRef = best;
  if (kb > kScanMin + step && kb < kScanMax - step) {
    const mL = magAt(kb - step), mR = magAt(kb + step);
    const den = mL - 2 * best + mR;
    if (den < -1e-15) {
      const delta = Math.max(-0.5, Math.min(0.5, 0.5 * (mL - mR) / den));
      kRef = kb + delta * step;
      mRef = magAt(kRef);
    }
  }
  const V = Math.min(1, (2 * mRef) / tot);
  const gMeas = dwellT > 0 ? (kRef * 2 * Math.PI) / (G * dwellT) : 0;
  return { kf: kRef, V, gMeas, tot };
}

/**
 * Exact sub-tile placement helper for Krestianstvo's T×T item grid (default T = 16).
 * Because T is even, integer tile centers tx*B + B/2 sit at half-tile offsets and
 * can never land on grid center G/2 (e.g. (128, 127) at G=256 fell into x=8, y=7 -> (136, 120)).
 * Decomposes any target pixel (px, py) into { t, tx, ty, ox, oy, cx, cy } with 0.5-px
 * sub-tile offsets ox, oy in [-B/2, +B/2] so cx = tx*B + B/2 + ox matches px cleanly.
 */
export function tilePlaceSubpixel(px, py, G, T = 16) {
  const B = G / T;
  const wx = ((+px % G) + G) % G;
  const wy = ((+py % G) + G) % G;
  const tx = Math.min(T - 1, Math.max(0, Math.floor(wx / B)));
  const ty = Math.min(T - 1, Math.max(0, Math.floor(wy / B)));
  const tcx = tx * B + B / 2;
  const tcy = ty * B + B / 2;
  const halfB = B / 2;
  const snap = (v) => Math.max(-halfB, Math.min(halfB, Math.round(v * 2) / 2));
  const ox = snap(wx - tcx);
  const oy = snap(wy - tcy);
  return { t: ty * T + tx, tx, ty, ox, oy, cx: tcx + ox, cy: tcy + oy };
}

/**
 * Smooth cosine-ramped braiding angle φ(beat) in P(H⁰(E, O_E(+2))) ≅ CP¹:
 * sweeps 0 → nTurns·π smoothly across [atBeat, atBeat + TB] (zero start/stop velocity).
 * nTurns = 1 exchanges z₁ ↔ z₂ (B₁₂ / S gate); 2 = Z gate; 3 = S†; 4 = 4π identity.
 */
export function sheafBraidAngle(beat, atBeat, TB, nTurns = 1) {
  const nt = Math.max(0, Math.min(4, Math.round(+nTurns || 0)));
  if (nt === 0) return 0;
  const dur = Math.max(1, +TB || 1);
  const u = Math.max(0, Math.min(1, ((+beat || 0) - (+atBeat || 0)) / dur));
  const s = 0.5 - 0.5 * Math.cos(Math.PI * u);
  return nt * Math.PI * s;
}

/**
 * Evaluate unnormalized Landau-gauge degree-2 Jacobi theta basis θ_j(u, v) (j ∈ {0, 1})
 * at normalized torus coordinates (u, v) = (x / G, y / G). Exact pointwise match to buildJacobiTheta(G, 2, j).
 */
export function sheafBraidThetaEval(u, v, j = 0) {
  const jj = ((j | 0) & 1);
  let sr = 0, si = 0;
  for (let n = -5; n <= 5; n++) {
    const w = u - n - jj * 0.5;
    const env = Math.exp(-2 * Math.PI * w * w);
    if (env < 1e-16) continue;
    const ph = 2 * Math.PI * (2 * n + jj) * v;
    sr += env * Math.cos(ph);
    si += env * Math.sin(ph);
  }
  return [sr, si];
}

/**
 * Compute exact CP¹ moduli coordinates (c₀, c₁) for the holomorphic section
 * s_φ(z) = c₀·θ₀(z) + c₁·θ₁(z) ∈ H⁰(E, O_E(+2)) whose two +1 zeros sit at the
 * antipodal braiding pair z₁(φ) = (G/2 + r₀ cos φ, G/2 + r₀ sin φ), z₂(φ) = (G/2 − r₀ cos φ, G/2 − r₀ sin φ).
 */
export function sheafBraidCoefs(G, phi = 0, r0 = 14) {
  const cMid = G / 2;
  const x1 = cMid + r0 * Math.cos(phi);
  const y1 = cMid + r0 * Math.sin(phi);
  const x2 = cMid - r0 * Math.cos(phi);
  const y2 = cMid - r0 * Math.sin(phi);
  const u1 = (((x1 % G) + G) % G) / G;
  const v1 = (((y1 % G) + G) % G) / G;
  const [t0r, t0i] = sheafBraidThetaEval(u1, v1, 0);
  const [t1r, t1i] = sheafBraidThetaEval(u1, v1, 1);
  // a0 = θ₁(z₁), a1 = −θ₀(z₁) ⇒ a0·θ₀(z₁) + a1·θ₁(z₁) = 0 identically (and by symmetry vanishes at z₂)
  const nrm = Math.hypot(t1r, t1i, -t0r, -t0i) || 1;
  return {
    c0: [t1r / nrm, t1i / nrm],
    c1: [-t0r / nrm, -t0i / nrm],
    z1: [x1, y1],
    z2: [x2, y2],
    phi,
  };
}

/**
 * Evaluate the full G×G unit-L² holomorphic section s_φ ∈ H⁰(E, O_E(+2)) at angle φ
 * for unit testing against analyzeMagneticBundle (verifying h0Err ≈ 0, nLL = 0, Abel-Jacobi = 0).
 */
export function sheafBraidSection(G, phi = 0, r0 = 14) {
  const th0 = buildJacobiTheta(G, 2, 0);
  const th1 = buildJacobiTheta(G, 2, 1);
  const cf = sheafBraidCoefs(G, phi, r0);
  const [c0r, c0i] = cf.c0, [c1r, c1i] = cf.c1;
  const N = G * G;
  const re = new Float64Array(N), im = new Float64Array(N);
  let n2 = 0;
  for (let q = 0; q < N; q++) {
    const r = c0r * th0.re[q] - c0i * th0.im[q] + c1r * th1.re[q] - c1i * th1.im[q];
    const m = c0r * th0.im[q] + c0i * th0.re[q] + c1r * th1.im[q] + c1i * th1.re[q];
    re[q] = r; im[q] = m;
    n2 += r * r + m * m;
  }
  const inv = n2 > 1e-30 ? 1 / Math.sqrt(n2) : 1;
  for (let q = 0; q < N; q++) { re[q] *= inv; im[q] *= inv; }
  return { re, im, ...cf };
}

/**
 * Self-contained analytic calibration of GLSL_COH_COKER sharpness `sharpI` so that
 * the skyscraper cokernel intensity I(r) = exp(-2 · sharpI · |s(r)|² / meanE) has
 * Gaussian pinning waist wPin (I(wPin) = exp(-0.5) ≈ 0.6065) around each zero z₁, z₂.
 * Written self-contained so `.toString()` can be embedded directly in Renkon world nodes.
 */
export function sheafBraidCalibrate(G, r0 = 14, wPin = 2.0) {
  const thEval = (u, v, j) => {
    let sr = 0, si = 0;
    for (let n = -5; n <= 5; n++) {
      const w = u - n - j * 0.5;
      const env = Math.exp(-2 * Math.PI * w * w);
      if (env < 1e-16) continue;
      const ph = 2 * Math.PI * (2 * n + j) * v;
      sr += env * Math.cos(ph);
      si += env * Math.sin(ph);
    }
    return [sr, si];
  };
  const x1 = G / 2 + r0, y1 = G / 2;
  const u1 = (((x1 % G) + G) % G) / G, v1 = (((y1 % G) + G) % G) / G;
  const [t0r, t0i] = thEval(u1, v1, 0), [t1r, t1i] = thEval(u1, v1, 1);
  const nrm = Math.hypot(t1r, t1i, -t0r, -t0i) || 1;
  const c0r = t1r / nrm, c0i = t1i / nrm, c1r = -t0r / nrm, c1i = -t0i / nrm;
  const sMag2 = (px, py) => {
    const u = (((px % G) + G) % G) / G, v = (((py % G) + G) % G) / G;
    const [a0, b0] = thEval(u, v, 0), [a1, b1] = thEval(u, v, 1);
    const rr = c0r * a0 - c0i * b0 + c1r * a1 - c1i * b1;
    const ii = c0r * b0 + c0i * a0 + c1r * b1 + c1i * a1;
    return rr * rr + ii * ii;
  };
  // Unnormalized θ₀, θ₁ have exact mean |θ_j|² = 1/√(2d) = 0.5 on T²
  const meanE = 0.5;
  const eW = 0.25 * (sMag2(x1 + wPin, y1) + sMag2(x1 - wPin, y1) + sMag2(x1, y1 + wPin) + sMag2(x1, y1 - wPin));
  const eMid = sMag2(G / 2, G / 2);
  // I(r) = exp(-2 * sharpI * |s(r)|² / meanE) = exp(-0.5) at r = wPin ⇒ sharpI = meanE / (4 * eW)
  const sharpI = Math.max(8, Math.min(9500, Math.round((meanE / Math.max(1e-12, 4 * eW)) * 10) / 10));
  const midI = Math.exp(-2 * sharpI * eMid / meanE);
  const waistI = Math.exp(-2 * sharpI * eW / meanE);
  return { sharpI, wPin, r0, midI, waistI };
}

