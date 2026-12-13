//   ⊞ LIVE BOGOLIUBOV REGISTER FRAME (pure, headless, deterministic f64):
//   Per Fourier mode k, one split-step of the medium (GLSL_FFT_BLOCKC: the 2×2 on R̂, Î) is an exact
//   symplectic Bogoliubov pair map  ψ̂'_k = α_k ψ̂_k + μ_k ψ̂*_{−k},  with |α_k|² − |μ_k|² = 1 for real λ_k.
//   Extracted from public/apps/ahc-mixed-radix.js so the frame algebra can be unit-tested in isolation.

export function qfPartnerTable(G) {
  const N = G * G;
  return Int32Array.from({ length: N }, (_, c) => (((G - ((c / G) | 0)) % G) * G + (G - (c % G)) % G));
}

export function qfStep(lam, dt, N) {
  const li = lam.im;
  const ar = new Float64Array(N), ai = new Float64Array(N);
  const mr = new Float64Array(N), mi = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    const lr = +lam.re[k] || 0, lI = li ? (+li[k] || 0) : 0;
    const hr = (dt / 4) * lr, hi = (dt / 4) * lI;
    const fr = (dt / 2) * lr, fi = (dt / 2) * lI;
    const hfr = hr * fr - hi * fi, hfi = hr * fi + hi * fr;
    const xr = 1 - hfr, xi = -hfi;
    const t2r = 2 - hfr, t2i = -hfi;
    const a12r = -(hr * t2r - hi * t2i), a12i = -(hr * t2i + hi * t2r);
    const dr = (fr - a12r) / 2, di = (fi - a12i) / 2;
    const sr = (fr + a12r) / 2, si = (fi + a12i) / 2;
    ar[k] = xr - di;
    ai[k] = xi + dr;
    mr[k] = -si;
    mi[k] = sr;
  }
  return { ar, ai, mr, mi };
}

export function qfId(N) {
  return {
    ar: new Float64Array(N).fill(1),
    ai: new Float64Array(N),
    mr: new Float64Array(N),
    mi: new Float64Array(N),
  };
}

//   Composition C = B ∘ A (A applied first, then B).
export function qfComp(B, A, P) {
  const N = P.length;
  const C = {
    ar: new Float64Array(N),
    ai: new Float64Array(N),
    mr: new Float64Array(N),
    mi: new Float64Array(N),
  };
  for (let k = 0; k < N; k++) {
    const p = P[k];
    const bar = B.ar[k], bai = B.ai[k], bmr = B.mr[k], bmi = B.mi[k];
    const amr = A.mr[p], ami = -A.mi[p], aar = A.ar[p], aai = -A.ai[p];
    C.ar[k] = bar * A.ar[k] - bai * A.ai[k] + bmr * amr - bmi * ami;
    C.ai[k] = bar * A.ai[k] + bai * A.ar[k] + bmr * ami + bmi * amr;
    C.mr[k] = bar * A.mr[k] - bai * A.mi[k] + bmr * aar - bmi * aai;
    C.mi[k] = bar * A.mi[k] + bai * A.mr[k] + bmr * aai + bmi * aar;
  }
  return C;
}

//   Binary exponentiation B^n (n >= 0).
export function qfPow(B, n, P) {
  let R = null, b = B, m = n | 0;
  while (m > 0) {
    if (m & 1) R = R ? qfComp(b, R, P) : b;
    m >>= 1;
    if (m) b = qfComp(b, b, P);
  }
  return R || qfId(P.length);
}

//   Inverse map L = U⁻¹ F solving [F_k; F*_p] = [[α_k, μ_k], [μ*_p, α*_p]]·[L_k; L*_p].
export function qfInv(U, Fr, Fi, P) {
  const N = P.length;
  const Lr = new Float64Array(N), Li = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    const p = P[k];
    const ar = U.ar[k], ai = U.ai[k], mr = U.mr[k], mi = U.mi[k];
    const cpr = U.ar[p], cpi = -U.ai[p], cmr = U.mr[p], cmi = -U.mi[p];
    const dr = ar * cpr - ai * cpi - (mr * cmr - mi * cmi);
    const di = ar * cpi + ai * cpr - (mr * cmi + mi * cmr);
    const d2 = dr * dr + di * di;
    const nr = cpr * Fr[k] - cpi * Fi[k] - (mr * Fr[p] + mi * Fi[p]);
    const ni = cpr * Fi[k] + cpi * Fr[k] - (mi * Fr[p] - mr * Fi[p]);
    Lr[k] = (nr * dr + ni * di) / d2;
    Li[k] = (ni * dr - nr * di) / d2;
  }
  return [Lr, Li];
}

//   Forward map F = U L.
export function qfFwd(U, Lr, Li, P) {
  const N = P.length;
  const Fr = new Float64Array(N), Fi = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    const p = P[k];
    Fr[k] = U.ar[k] * Lr[k] - U.ai[k] * Li[k] + U.mr[k] * Lr[p] + U.mi[k] * Li[p];
    Fi[k] = U.ar[k] * Li[k] + U.ai[k] * Lr[k] + U.mi[k] * Lr[p] - U.mr[k] * Li[p];
  }
  return [Fr, Fi];
}

//   Maximum commutation error of a diagonal k-space mask D with the pair map U:
//   D commutes with U iff D_k = D*_{−k} wherever μ_k ≠ 0 (real ±1 gates: Z, CZ, oracle).
export function qfCommuteErr(U, Dr, Di, P) {
  const N = P.length;
  let err = 0;
  for (let k = 0; k < N; k++) {
    const m = Math.hypot(U.mr[k], U.mi[k]) / Math.max(1e-300, Math.hypot(U.ar[k], U.ai[k]));
    if (m > 0) err = Math.max(err, m * Math.hypot(Dr[k] - Dr[P[k]], Di[k] + Di[P[k]]));
  }
  return err;
}
