// ⚛F fermi-bdg.js — A SPIN-½ FERMI GAS IN A ROUND TRAP, PAIRED (Bogoliubov–de Gennes), on the medium's own dispersion (2026-11-09).
//
//   Pauli cannot live in one c-field, so the fermions here are ORBITALS: the single-particle problem h = ε(|k|) + V(r) — ε the medium's own
//   kinetic (its Ω(k), angle-averaged: the medium is round to 0.3–1 % at these k — a declared approximation), V the ◠ bowl — is solved per
//   angular momentum ℓ in a FOURIER–BESSEL basis on a disc of radius Rb (Dirichlet): J_ℓ(α_ℓj r/Rb), on which ANY isotropic ε(k) is exactly
//   diagonal (ε(α_ℓj/Rb)) — the medium's non-k² kinetic enters with no approximation beyond the disc. Pairing: a contact attraction between
//   ↑ and ↓, regularised by the medium's own two-body bound state E_b (in 2-D every attraction binds): 1/g = (1/2π)∫₀^{k_c} k dk / (2ε(k) + E_b),
//   the same k_c as the basis. BdG, self-consistent in Δ(r) and μ (N fixed), at temperature T; a vortex Δ(r)·e^{iκθ} couples ℓ↑ with (ℓ−κ)↓ —
//   its core's Andreev (Caroli–de Gennes–Matricon) states come out of the same blocks. Pure and deterministic (same inputs → same numbers on
//   every peer); the work is split into UNITS (one ℓ block each) so the caller can pace it on beats.
//
//   Conventions: ħ = 1, energies per unit (proper) time, lengths in cells; u(r,θ) = u_r(r)·e^{iℓθ}/√(2π), ∫(u_r² + v_r²) r dr = 1.
//   Δ(r) = g/(2π)·Σ_{E>0} u_r v_r (1 − 2f(E));  n_σ(r) = 1/(2π)·Σ_{E>0} [u_r² f(E) + v_r² (1 − f(E))].

//   J_0..J_N(x) by Miller's backward recurrence, normalised by J0 + 2ΣJ_2m = 1
export function besselJAll(x, N) {
  const J = new Float64Array(N + 1); if (x === 0) { J[0] = 1; return J; }
  const big = Math.max(N, x), M = 2 * Math.floor((big + 30 + Math.sqrt(60 * big)) / 2);
  let jp1 = 0, j = 1e-30, sum = 0;
  for (let k = M; k >= 1; k--) { const jm1 = (2 * k / x) * j - jp1; jp1 = j; j = jm1;   // j = J_{k−1}
    if (Math.abs(j) > 1e200) { j *= 1e-200; jp1 *= 1e-200; sum *= 1e-200; for (let q = k - 1; q <= N; q++) J[q] *= 1e-200; }
    if (k - 1 <= N) J[k - 1] = j; if (k - 1 > 0 && (k - 1) % 2 === 0) sum += 2 * j; }
  sum += j; const s = 1 / sum; for (let q = 0; q <= N; q++) J[q] *= s; return J;
}
const besselJ = (n, x) => besselJAll(x, n)[n];

//   real symmetric eigen (JAMA tred2 + tql2): A n×n row-major (destroyed) → { d ascending, V columns (V[i*n + k] = component i of vector k) }
export function symEig(A, n) {
  const V = A, d = new Float64Array(n), e = new Float64Array(n);
  for (let j = 0; j < n; j++) d[j] = V[(n - 1) * n + j];
  for (let i = n - 1; i > 0; i--) { let scale = 0, h = 0; for (let k = 0; k < i; k++) scale += Math.abs(d[k]);
    if (scale === 0) { e[i] = d[i - 1]; for (let j = 0; j < i; j++) { d[j] = V[(i - 1) * n + j]; V[i * n + j] = 0; V[j * n + i] = 0; } }
    else { for (let k = 0; k < i; k++) { d[k] /= scale; h += d[k] * d[k]; }
      let f = d[i - 1], g = Math.sqrt(h); if (f > 0) g = -g; e[i] = scale * g; h -= f * g; d[i - 1] = f - g; for (let j = 0; j < i; j++) e[j] = 0;
      for (let j = 0; j < i; j++) { f = d[j]; V[j * n + i] = f; g = e[j] + V[j * n + j] * f; for (let k = j + 1; k <= i - 1; k++) { g += V[k * n + j] * d[k]; e[k] += V[k * n + j] * f; } e[j] = g; }
      f = 0; for (let j = 0; j < i; j++) { e[j] /= h; f += e[j] * d[j]; } const hh = f / (h + h); for (let j = 0; j < i; j++) e[j] -= hh * d[j];
      for (let j = 0; j < i; j++) { f = d[j]; g = e[j]; for (let k = j; k <= i - 1; k++) V[k * n + j] -= (f * e[k] + g * d[k]); d[j] = V[(i - 1) * n + j]; V[i * n + j] = 0; } }
    d[i] = h; }
  for (let i = 0; i < n - 1; i++) { V[(n - 1) * n + i] = V[i * n + i]; V[i * n + i] = 1; const h = d[i + 1];
    if (h !== 0) { for (let k = 0; k <= i; k++) d[k] = V[k * n + i + 1] / h; for (let j = 0; j <= i; j++) { let g = 0; for (let k = 0; k <= i; k++) g += V[k * n + i + 1] * V[k * n + j]; for (let k = 0; k <= i; k++) V[k * n + j] -= g * d[k]; } }
    for (let k = 0; k <= i; k++) V[k * n + i + 1] = 0; }
  for (let j = 0; j < n; j++) { d[j] = V[(n - 1) * n + j]; V[(n - 1) * n + j] = 0; } V[(n - 1) * n + n - 1] = 1; e[0] = 0;
  for (let i = 1; i < n; i++) e[i - 1] = e[i]; e[n - 1] = 0;
  let f = 0, tst1 = 0; const eps = Math.pow(2, -52);
  for (let l = 0; l < n; l++) { tst1 = Math.max(tst1, Math.abs(d[l]) + Math.abs(e[l])); let m = l; while (m < n) { if (Math.abs(e[m]) <= eps * tst1) break; m++; }
    if (m > l) { let it = 0; do { if (++it > 60) break; let g = d[l], p = (d[l + 1] - g) / (2 * e[l]), r = Math.sqrt(p * p + 1); if (p < 0) r = -r;
        d[l] = e[l] / (p + r); d[l + 1] = e[l] * (p + r); const dl1 = d[l + 1]; let h = g - d[l]; for (let i = l + 2; i < n; i++) d[i] -= h; f += h;
        p = d[m]; let c = 1, c2 = c, c3 = c; const el1 = e[l + 1]; let s = 0, s2 = 0;
        for (let i = m - 1; i >= l; i--) { c3 = c2; c2 = c; s2 = s; g = c * e[i]; h = c * p; r = Math.sqrt(p * p + e[i] * e[i]); e[i + 1] = s * r; s = e[i] / r; c = p / r; p = c * d[i] - s * g; d[i + 1] = h + s * (c * g + s * d[i]);
          for (let k = 0; k < n; k++) { h = V[k * n + i + 1]; V[k * n + i + 1] = s * V[k * n + i] + c * h; V[k * n + i] = c * V[k * n + i] - s * h; } }
        p = -s * s2 * c3 * el1 * e[l] / dl1; e[l] = s * p; d[l] = c * p; } while (Math.abs(e[l]) > eps * tst1); }
    d[l] += f; e[l] = 0; }
  const ord = Array.from({ length: n }, (_, k) => k).sort((a, b) => d[a] - d[b] || a - b), d2 = new Float64Array(n), V2 = new Float64Array(n * n);
  for (let k = 0; k < n; k++) { d2[k] = d[ord[k]]; for (let i = 0; i < n; i++) V2[i * n + k] = V[i * n + ord[k]]; } return { d: d2, V: V2 };
}
//   ⚛F THE COMPLEX HERMITIAN EIGENPROBLEM, RESUMABLE (2026-11-10, user: "complex Hermitian eigensolver — if physically honest, no degradation"): exact algebra —
//   Householder to a REAL tridiagonal (EISPACK htridi: the phases carried in τ), the tridiagonal QL (as symEigGen), the back-transform (htribk). The same spectrum and
//   eigenvectors as the real embedding [[Re, −Im], [Im, Re]] — which doubles every level and the size (2n): here n, each level once, ~2× less work.
//   Ar, Ai: the full Hermitian matrix (row-major, overwritten). Returns { d (ascending), Vr, Vi } — column k the k-th eigenvector
export function* hermEigGen(Ar, Ai, n) { const ar = Ar, ai = Ai, d = new Float64Array(n), e = new Float64Array(n), tr = new Float64Array(n), ti = new Float64Array(n);
  tr[n - 1] = 1; ti[n - 1] = 0; for (let i = 0; i < n; i++) d[i] = ar[i * n + i];
  for (let i = n - 1; i >= 0; i--) { const l = i - 1, ri = i * n; let h = 0, scale = 0, si = 0;
    if (l >= 0) { for (let k = 0; k <= l; k++) scale += Math.abs(ar[ri + k]) + Math.abs(ai[ri + k]); }
    if (l < 0 || scale === 0) { if (l >= 0) { tr[l] = 1; ti[l] = 0; } e[i] = 0; }
    else { for (let k = 0; k <= l; k++) { ar[ri + k] /= scale; ai[ri + k] /= scale; h += ar[ri + k] * ar[ri + k] + ai[ri + k] * ai[ri + k]; }
      let g = Math.sqrt(h); e[i] = scale * g; let f = Math.hypot(ar[ri + l], ai[ri + l]), skip = false;
      if (f !== 0) { tr[l] = (ai[ri + l] * ti[i] - ar[ri + l] * tr[i]) / f; si = (ar[ri + l] * ti[i] + ai[ri + l] * tr[i]) / f; h += f * g; g = 1 + g / f; ar[ri + l] *= g; ai[ri + l] *= g; if (l === 0) skip = true; }
      else { tr[l] = -tr[i]; si = ti[i]; ar[ri + l] = g; }
      if (!skip) { f = 0;
        for (let j = 0; j <= l; j++) { let gg = 0, gi = 0; const rj = j * n; for (let k = 0; k <= j; k++) { gg += ar[rj + k] * ar[ri + k] + ai[rj + k] * ai[ri + k]; gi += -ar[rj + k] * ai[ri + k] + ai[rj + k] * ar[ri + k]; }
          for (let k = j + 1; k <= l; k++) { const rk = k * n; gg += ar[rk + j] * ar[ri + k] - ai[rk + j] * ai[ri + k]; gi += -ar[rk + j] * ai[ri + k] - ai[rk + j] * ar[ri + k]; }
          e[j] = gg / h; ti[j] = gi / h; f += e[j] * ar[ri + j] - ti[j] * ai[ri + j]; }
        const hh = f / (h + h);
        for (let j = 0; j <= l; j++) { const ff = ar[ri + j], gg = e[j] - hh * ff, fi = -ai[ri + j], gi = ti[j] - hh * fi; e[j] = gg; ti[j] = -gi; const rj = j * n;
          for (let k = 0; k <= j; k++) { ar[rj + k] = ar[rj + k] - ff * e[k] - gg * ar[ri + k] + fi * ti[k] + gi * ai[ri + k]; ai[rj + k] = ai[rj + k] - ff * ti[k] - gg * ai[ri + k] - fi * e[k] - gi * ar[ri + k]; } } }
      for (let k = 0; k <= l; k++) { ar[ri + k] *= scale; ai[ri + k] *= scale; } ti[l] = -si; }
    const hh = d[i]; d[i] = ar[ri + i]; ar[ri + i] = hh; ai[ri + i] = scale * Math.sqrt(h); yield 8 * (i + 1) * (i + 1); }
  //   the tridiagonal (d, e — e[i] between i − 1 and i) by QL, its vectors Z from I
  const V = new Float64Array(n * n); for (let i = 0; i < n; i++) V[i * n + i] = 1; for (let i = 1; i < n; i++) e[i - 1] = e[i]; e[n - 1] = 0;
  let f = 0, tst1 = 0; const eps = Math.pow(2, -52);
  for (let l = 0; l < n; l++) { tst1 = Math.max(tst1, Math.abs(d[l]) + Math.abs(e[l])); let m = l; while (m < n) { if (Math.abs(e[m]) <= eps * tst1) break; m++; }
    if (m > l) { let it = 0; do { if (++it > 60) break; let g = d[l], p = (d[l + 1] - g) / (2 * e[l]), r = Math.sqrt(p * p + 1); if (p < 0) r = -r;
        d[l] = e[l] / (p + r); d[l + 1] = e[l] * (p + r); const dl1 = d[l + 1]; let h = g - d[l]; for (let i = l + 2; i < n; i++) d[i] -= h; f += h;
        p = d[m]; let c = 1, c2 = c, c3 = c; const el1 = e[l + 1]; let s = 0, s2 = 0;
        for (let i = m - 1; i >= l; i--) { c3 = c2; c2 = c; s2 = s; g = c * e[i]; h = c * p; r = Math.sqrt(p * p + e[i] * e[i]); e[i + 1] = s * r; s = e[i] / r; c = p / r; p = c * d[i] - s * g; d[i + 1] = h + s * (c * g + s * d[i]);
          for (let k = 0; k < n; k++) { h = V[k * n + i + 1]; V[k * n + i + 1] = s * V[k * n + i] + c * h; V[k * n + i] = c * V[k * n + i] - s * h; } }
        p = -s * s2 * c3 * el1 * e[l] / dl1; e[l] = s * p; d[l] = c * p; } while (Math.abs(e[l]) > eps * tst1); }
    d[l] += f; e[l] = 0; yield 6 * n * n; }
  //   back to the Hermitian matrix's own basis (htribk): Z ← diag(τ)·Z, then the Householder reflections
  const zr = V, zi = new Float64Array(n * n); for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) { const q = k * n + j; zi[q] = -zr[q] * ti[k]; zr[q] = zr[q] * tr[k]; }
  for (let i = 1; i < n; i++) { const l = i - 1, ri = i * n, h = ai[ri + i]; if (h === 0) continue;
    for (let j = 0; j < n; j++) { let sr = 0, sm = 0; for (let k = 0; k <= l; k++) { sr += ar[ri + k] * zr[k * n + j] - ai[ri + k] * zi[k * n + j]; sm += ar[ri + k] * zi[k * n + j] + ai[ri + k] * zr[k * n + j]; }
      sr = sr / h / h; sm = sm / h / h; for (let k = 0; k <= l; k++) { zr[k * n + j] -= sr * ar[ri + k] + sm * ai[ri + k]; zi[k * n + j] -= sm * ar[ri + k] - sr * ai[ri + k]; } } yield 8 * n * i; }
  const ord = Array.from({ length: n }, (_, k) => k).sort((a, b) => d[a] - d[b] || a - b), d2 = new Float64Array(n), Vr = new Float64Array(n * n), Vi = new Float64Array(n * n);
  for (let k = 0; k < n; k++) { d2[k] = d[ord[k]]; for (let i = 0; i < n; i++) { Vr[i * n + k] = zr[i * n + ord[k]]; Vi[i * n + k] = zi[i * n + ord[k]]; } } yield 0; return { d: d2, Vr, Vi }; }

export function* symEigGen(A, n) {   // the same, RESUMABLE: a work estimate (flops) handed out between steps — a caller paces it on beats
  const V = A, d = new Float64Array(n), e = new Float64Array(n);
  for (let j = 0; j < n; j++) d[j] = V[(n - 1) * n + j];
  for (let i = n - 1; i > 0; i--) { let scale = 0, h = 0; for (let k = 0; k < i; k++) scale += Math.abs(d[k]);
    if (scale === 0) { e[i] = d[i - 1]; for (let j = 0; j < i; j++) { d[j] = V[(i - 1) * n + j]; V[i * n + j] = 0; V[j * n + i] = 0; } }
    else { for (let k = 0; k < i; k++) { d[k] /= scale; h += d[k] * d[k]; }
      let f = d[i - 1], g = Math.sqrt(h); if (f > 0) g = -g; e[i] = scale * g; h -= f * g; d[i - 1] = f - g; for (let j = 0; j < i; j++) e[j] = 0;
      for (let j = 0; j < i; j++) { f = d[j]; V[j * n + i] = f; g = e[j] + V[j * n + j] * f; for (let k = j + 1; k <= i - 1; k++) { g += V[k * n + j] * d[k]; e[k] += V[k * n + j] * f; } e[j] = g; }
      f = 0; for (let j = 0; j < i; j++) { e[j] /= h; f += e[j] * d[j]; } const hh = f / (h + h); for (let j = 0; j < i; j++) e[j] -= hh * d[j];
      for (let j = 0; j < i; j++) { f = d[j]; g = e[j]; for (let k = j; k <= i - 1; k++) V[k * n + j] -= (f * e[k] + g * d[k]); d[j] = V[(i - 1) * n + j]; V[i * n + j] = 0; } }
    d[i] = h; yield 4 * i * i; }
  for (let i = 0; i < n - 1; i++) { V[(n - 1) * n + i] = V[i * n + i]; V[i * n + i] = 1; const h = d[i + 1];
    if (h !== 0) { for (let k = 0; k <= i; k++) d[k] = V[k * n + i + 1] / h; for (let j = 0; j <= i; j++) { let g = 0; for (let k = 0; k <= i; k++) g += V[k * n + i + 1] * V[k * n + j]; for (let k = 0; k <= i; k++) V[k * n + j] -= g * d[k]; } }
    for (let k = 0; k <= i; k++) V[k * n + i + 1] = 0; yield 2 * (i + 1) * (i + 1); }
  for (let j = 0; j < n; j++) { d[j] = V[(n - 1) * n + j]; V[(n - 1) * n + j] = 0; } V[(n - 1) * n + n - 1] = 1; e[0] = 0;
  for (let i = 1; i < n; i++) e[i - 1] = e[i]; e[n - 1] = 0;
  let f = 0, tst1 = 0; const eps = Math.pow(2, -52);
  for (let l = 0; l < n; l++) { tst1 = Math.max(tst1, Math.abs(d[l]) + Math.abs(e[l])); let m = l; while (m < n) { if (Math.abs(e[m]) <= eps * tst1) break; m++; }
    if (m > l) { let it = 0; do { if (++it > 60) break; let g = d[l], p = (d[l + 1] - g) / (2 * e[l]), r = Math.sqrt(p * p + 1); if (p < 0) r = -r;
        d[l] = e[l] / (p + r); d[l + 1] = e[l] * (p + r); const dl1 = d[l + 1]; let h = g - d[l]; for (let i = l + 2; i < n; i++) d[i] -= h; f += h;
        p = d[m]; let c = 1, c2 = c, c3 = c; const el1 = e[l + 1]; let s = 0, s2 = 0;
        for (let i = m - 1; i >= l; i--) { c3 = c2; c2 = c; s2 = s; g = c * e[i]; h = c * p; r = Math.sqrt(p * p + e[i] * e[i]); e[i + 1] = s * r; s = e[i] / r; c = p / r; p = c * d[i] - s * g; d[i + 1] = h + s * (c * g + s * d[i]);
          for (let k = 0; k < n; k++) { h = V[k * n + i + 1]; V[k * n + i + 1] = s * V[k * n + i] + c * h; V[k * n + i] = c * V[k * n + i] - s * h; } }
        p = -s * s2 * c3 * el1 * e[l] / dl1; e[l] = s * p; d[l] = c * p; } while (Math.abs(e[l]) > eps * tst1); }
    d[l] += f; e[l] = 0; yield 6 * n * n; }
  const ord = Array.from({ length: n }, (_, k) => k).sort((a, b) => d[a] - d[b] || a - b), d2 = new Float64Array(n), V2 = new Float64Array(n * n);
  for (let k = 0; k < n; k++) { d2[k] = d[ord[k]]; for (let i = 0; i < n; i++) V2[i * n + k] = V[i * n + ord[k]]; } yield 0; return { d: d2, V: V2 };
}

const fermi = (E, T) => T > 0 ? (E / T > 60 ? 0 : E / T < -60 ? 1 : 1 / (Math.exp(E / T) + 1)) : (E < 0 ? 1 : E > 0 ? 0 : 0.5);

//   the medium's ε(k) as a table on k = 0, dk, 2dk, … (angle-averaged by the caller) → a monotone linear interpolant
export function epsFromTable(tab, dk) { const n = tab.length; return (k) => { const x = k / dk, i = Math.floor(x); if (i >= n - 1) return tab[n - 1]; if (i < 0) return tab[0]; const t = x - i; return tab[i] * (1 - t) + tab[i + 1] * t; }; }

//   THE SOLVER. o: { eps(k), epsMax, R (bowl radius), V0 (its depth), Rb (the disc), Nsp (atoms per spin), ebF (E_b / E_F), tF (T / E_F),
//   kappa (the vortex winding, 0 = none), ecF (the cutoff above μ in E_F, + 2 E_b), Nq (radial points), maxIt, tol }
export function makeFermiSolver(o) {
  const rCore = o.rCore || 4, eps = o.eps, R = o.R, V0 = o.V0, Rb = o.Rb || R + 6, Nsp = o.Nsp, kappa = o.kappa | 0, Nq = o.Nq || 480, maxIt = o.maxIt || 120, tol = o.tol || 2e-4;
  const Vr = (r) => V0 * Math.min(1, (r * r) / (R * R)), rq = new Float64Array(Nq), wq = new Float64Array(Nq), Vq = new Float64Array(Nq);
  for (let q = 0; q < Nq; q++) { rq[q] = (q + 0.5) * Rb / Nq; wq[q] = rq[q] * Rb / Nq; Vq[q] = Vr(rq[q]); }
  const S = { phase: "basisA", L: [], ell: 0, kc: 0, EF: null, mu: null, g: 0, Eb: 0, T: 0, Ec: 0, it: 0, blk: 0, delta: null, dens: null, acc: null, hist: [], spec: [], nk: null, done: false, err: null };
  //   one |ℓ| channel of the basis: Bessel zeros α < kc·Rb, H = diag ε(α/Rb) + V, its eigenstates on the radial grid
  const channel = (l, kc) => { const xmax = kc * Rb; if (l + 1 > xmax) return null; const al = []; let xa = Math.max(1e-6, l * 0.9 + 1e-3), ja = besselJ(l, xa), dx = 0.05;
    for (let x = xa + dx; x <= xmax + dx && al.length < 400; x += dx) { const jb = besselJ(l, x); if (ja * jb < 0) { let a = x - dx, b = x, fa = ja; for (let t = 0; t < 50; t++) { const m = 0.5 * (a + b), fm = besselJ(l, m); if (fa * fm <= 0) b = m; else { a = m; fa = fm; } } const z = 0.5 * (a + b); if (z <= xmax) al.push(z); } ja = jb; }
    const nb = al.length; if (!nb) return null; const Phi = new Float64Array(nb * Nq), k = new Float64Array(nb);
    for (let j = 0; j < nb; j++) { k[j] = al[j] / Rb; const nrm = Math.SQRT2 / (Rb * Math.abs(besselJ(l + 1, al[j]))); for (let q = 0; q < Nq; q++) Phi[j * Nq + q] = nrm * besselJ(l, al[j] * rq[q] / Rb); }
    const H = new Float64Array(nb * nb); for (let i = 0; i < nb; i++) for (let j = i; j < nb; j++) { let s = 0; for (let q = 0; q < Nq; q++) s += Phi[i * Nq + q] * Vq[q] * Phi[j * Nq + q] * wq[q]; if (i === j) s += eps(k[i]); H[i * nb + j] = s; H[j * nb + i] = s; }
    const { d, V } = symEig(H, nb), psi = new Float64Array(nb * Nq); for (let n = 0; n < nb; n++) for (let q = 0; q < Nq; q++) { let s = 0; for (let j = 0; j < nb; j++) s += V[j * nb + n] * Phi[j * Nq + q]; psi[n * Nq + q] = s; }
    return { l, nb, e: d, Z: V, psi, k }; };
  //   the ideal sea: μ from N per spin (levels ℓ and −ℓ both)
  const idealMu = (T) => { const lv = []; for (const c of S.L) for (let n = 0; n < c.nb; n++) lv.push([c.e[n], c.l ? 2 : 1]); lv.sort((a, b) => a[0] - b[0]);
    let cnt = 0, eF = lv[0][0], nxt = null; for (const [e, m] of lv) { if (cnt < Nsp) { cnt += m; eF = e; } else { nxt = e; break; } }
    if (!(T > 0)) return { EF: eF, mu: nxt != null ? 0.5 * (eF + nxt) : eF, top: nxt };
    let a = lv[0][0] - 20 * T, b = lv[lv.length - 1][0]; for (let t = 0; t < 100; t++) { const m = 0.5 * (a + b); let s = 0; for (const [e, mm] of lv) s += mm * fermi(e - m, T); if (s < Nsp) a = m; else b = m; } return { EF: eF, mu: 0.5 * (a + b), top: nxt }; };
  const gFrom = (Eb, kc) => { let s = 0; const n = 4000, h = kc / n; for (let i = 0; i <= n; i++) { const k = i * h, w = i === 0 || i === n ? 1 : (i % 2 ? 4 : 2); s += w * k / (2 * eps(k) + Eb); } return 1 / ((h / 3) * s / (2 * Math.PI)); };
  const blocks = () => { const Lm = S.L.length - 1, out = []; if (!kappa) { for (let l = 0; l <= Lm; l++) out.push([l, l, l ? 2 : 1]); } else { for (let l = kappa - Lm; l <= Lm; l++) if (Math.abs(l) <= Lm && Math.abs(l - kappa) <= Lm) out.push([Math.abs(l), Math.abs(l - kappa), 1, l]); } return out; };
  //   one BdG block: u in channel a, v in channel b (κ: b = |ℓ − κ|)
  const bdgBlock = (ca, cb, w, lsigned) => { const na = ca.nb, nbb = cb.nb, n = na + nbb, mu = S.mu, T = S.T, D = S.delta, M = new Float64Array(n * n), tmp = new Float64Array(Nq);
    for (let a = 0; a < na; a++) { for (let q = 0; q < Nq; q++) tmp[q] = ca.psi[a * Nq + q] * D[q] * wq[q]; for (let b = 0; b < nbb; b++) { let s = 0; for (let q = 0; q < Nq; q++) s += tmp[q] * cb.psi[b * Nq + q]; M[a * n + na + b] = s; M[(na + b) * n + a] = s; } M[a * n + a] = ca.e[a] - mu; }
    for (let b = 0; b < nbb; b++) M[(na + b) * n + na + b] = -(cb.e[b] - mu);
    const { d, V } = symEig(M, n), u = new Float64Array(Nq), v = new Float64Array(Nq); if (S.acc.cnt) { S.acc.cnt[ca.l] += w / 2; S.acc.cnt[cb.l] += w / 2; }   /* (the signed channels each block covers: ½ through u, ½ through v) */
    for (let m = 0; m < n; m++) { const E = d[m]; if (E <= 0) continue; const f = fermi(E, T); u.fill(0); v.fill(0); let U2 = 0, V2 = 0;
      for (let a = 0; a < na; a++) { const c = V[a * n + m]; if (!c) continue; U2 += c * c; for (let q = 0; q < Nq; q++) u[q] += c * ca.psi[a * Nq + q]; }
      for (let b = 0; b < nbb; b++) { const c = V[(na + b) * n + m]; if (!c) continue; V2 += c * c; for (let q = 0; q < Nq; q++) v[q] += c * cb.psi[b * Nq + q]; }
      for (let q = 0; q < Nq; q++) { S.acc.D[q] += w * u[q] * v[q] * (1 - 2 * f); S.acc.n[q] += w * (u[q] * u[q] * f + v[q] * v[q] * (1 - f)); }
      S.acc.N += w * (U2 * f + V2 * (1 - f));
      if (S.acc.occ) { const oa = S.acc.occ[ca.l], ob = S.acc.occ[cb.l];   /* n_σ(k): each Bessel mode's occupation — u's in channel ℓ (× f), v's in ℓ − κ (× (1 − f)) */
        for (let j = 0; j < ca.nb; j++) { let cu = 0; for (let a = 0; a < na; a++) cu += ca.Z[j * na + a] * V[a * n + m]; oa[j] += w * cu * cu * f; }
        for (let j = 0; j < cb.nb; j++) { let cv = 0; for (let b = 0; b < nbb; b++) cv += cb.Z[j * nbb + b] * V[(na + b) * n + m]; ob[j] += w * cv * cv * (1 - f); } }
      if (S.acc.ld) { const L = S.acc.ld, nR = L.nR, nE = L.nE, ib = (x) => Math.floor((x / L.Emax + 1) / 2 * nE), bp = ib(E), bm = ib(-E);   /* N(r, ω) = Σ u²·δ(ω − E) + v²·δ(ω + E) (spin ↑; per area — the radial bins' 2πr dr divided out at the end) */
        for (let q = 0; q < Nq; q++) { const rb = Math.min(nR - 1, Math.floor(rq[q] / Rb * nR)); if (bp >= 0 && bp < nE) L.a[rb * nE + bp] += w * u[q] * u[q] * wq[q]; if (bm >= 0 && bm < nE) L.a[rb * nE + bm] += w * v[q] * v[q] * wq[q]; } }
      if (S.acc.spec) { let wc = 0; for (let q = 0; q < Nq && rq[q] < rCore; q++) wc += (u[q] * u[q] + v[q] * v[q]) * wq[q]; S.acc.spec.push([lsigned ?? ca.l, E, wc]); } } };   /* (+ its weight inside the core, r < rCore: the vortex's bound states vs the cloud's edge states) */
  const startIter = (last) => { S.acc = { D: new Float64Array(Nq), n: new Float64Array(Nq), N: 0, occ: last ? S.L.map((c) => new Float64Array(c.nb)) : null, ld: last ? (() => { let dm = 0; for (const v of S.delta) dm = Math.max(dm, Math.abs(v)); return { nR: 48, nE: 96, Emax: Math.max(1.8 * dm, 0.5 * S.EF), a: new Float64Array(48 * 96) }; })() : null, cnt: last ? new Float64Array(S.L.length) : null, spec: last ? [] : null }; S.blk = 0; };
  //   after the ideal sea: the scales in E_F, the cut, the second basis (or a previous solver's, when it is the same: o.reuse)
  const afterA = (EF, mu0) => { S.EF = EF; S.Eb = (o.ebF || 0) * S.EF; S.T = (o.tF || 0) * S.EF; S.Ec = Math.min(0.999 * o.epsMax, o.ecAbsF > 0 ? o.ecAbsF * S.EF + 2 * S.Eb : mu0 + (o.ecF || 3) * S.EF + 2 * S.Eb);   /* (ecAbsF: E_c = ecAbsF·E_F + 2E_b — the live BdG's cutoff, for a like-for-like reference) */
    let a = 0, b = o.kMax; for (let t = 0; t < 60; t++) { const m = 0.5 * (a + b); if (eps(m) < S.Ec) a = m; else b = m; } S.kc = a; S.ell = 0;
    if (o.reuse && o.reuse.kc === S.kc && o.reuse.Lb) { S.L = o.reuse.Lb; S.phase = "basisB"; S.ell = 1e9; } else { S.L = []; S.phase = "basisB"; } };
  //   step(units): advance the work by ≤ units (one channel or one block each); returns true when done
  S.step = (units = 1) => { try { while (units-- > 0 && !S.done) {
      if (S.phase === "basisA" || S.phase === "basisB") { const kc = S.phase === "basisA" ? S.kcA : S.kc; const c = S.ell >= 1e9 ? null : channel(S.ell, kc); if (c) { S.L.push(c); S.ell++; continue; }
        if (S.phase === "basisA") { const id = idealMu(0); afterA(id.EF, id.mu); continue; }
        S.Lb = S.L; const id = idealMu(S.T); S.mu0 = id.mu; S.mu = id.mu; S.g = S.Eb > 0 ? gFrom(S.Eb, S.kc) : 0;
        const d0 = S.Eb > 0 ? Math.sqrt(2 * S.EF * S.Eb) : 0; S.delta = new Float64Array(Nq); for (let q = 0; q < Nq; q++) S.delta[q] = 0.6 * d0 * Math.sqrt(Math.max(0, 1 - Vq[q] / Math.max(1e-12, S.EF))) * (kappa ? rq[q] / Math.sqrt(rq[q] * rq[q] + 9) : 1);
        S.blist = blocks(); S.phase = "bdg"; S.it = 0; startIter(false); continue; }
      if (S.phase === "bdg") { if (S.blk < S.blist.length) { const [la, lb, w, ls] = S.blist[S.blk++]; bdgBlock(S.L[la], S.L[lb], w, ls); continue; }
        const Dn = new Float64Array(Nq), den = new Float64Array(Nq); let dmax = 0, dd = 0; for (let q = 0; q < Nq; q++) { Dn[q] = S.g / (2 * Math.PI) * S.acc.D[q]; den[q] = 2 * S.acc.n[q] / (2 * Math.PI); dmax = Math.max(dmax, Math.abs(Dn[q])); dd = Math.max(dd, Math.abs(Dn[q] - S.delta[q])); }
        const Nn = 2 * S.acc.N, last = !!S.acc.occ; S.dens = den; S.Ntot = Nn;
        if (last) { S.nk = []; S.L.forEach((c, l) => { const cn = S.acc.cnt[l]; if (cn > 0) for (let j = 0; j < c.nb; j++) S.nk.push([c.k[j], S.acc.occ[l][j] / cn]); }); S.nk.sort((a, b) => a[0] - b[0]);
          { const L = S.acc.ld; for (let rb = 0; rb < L.nR; rb++) { const r0 = rb * Rb / L.nR, r1 = (rb + 1) * Rb / L.nR, ar = Math.PI * (r1 * r1 - r0 * r0) * (2 * L.Emax / L.nE); for (let e = 0; e < L.nE; e++) L.a[rb * L.nE + e] /= ar; } S.ldos = L; }   /* (states per area per energy, spin ↑) */
          let gap = Infinity; for (const [, E] of S.acc.spec) gap = Math.min(gap, E); S.gap = gap; S.spec = S.acc.spec; S.delta = Dn; S.done = true; S.phase = "done"; break; }
        const errN = Nn / (2 * Nsp) - 1; S.hist.push([S.it, +(dmax / S.EF).toFixed(5), +(S.mu / S.EF).toFixed(5), +errN.toExponential(2)]);
        //   μ: N fixed (a damped step on the ideal sea's density of states, 2N/E_F per spin in a 2-D trap); Δ: linear mixing
        S.mu -= 0.5 * errN * S.EF / 2; for (let q = 0; q < Nq; q++) S.delta[q] = 0.5 * S.delta[q] + 0.5 * Dn[q];
        S.it++; const conv = (S.Eb > 0 ? dd < tol * S.EF : true) && Math.abs(errN) < 5e-4; startIter(conv || S.it >= maxIt); S.conv = conv; continue; } } } catch (e) { S.err = String(e && e.stack || e); S.done = true; } return S.done; };
  //   phase A's cut: all states the ideal sea could need — ε(k) up to V0 + E_F's scale (the bowl's lip); found by bisection on ε
  { let a = 0, b = o.kMax, tgt = Math.min(0.999 * o.epsMax, V0 * 1.2); for (let t = 0; t < 60; t++) { const m = 0.5 * (a + b); if (eps(m) < tgt) a = m; else b = m; } S.kcA = a; }
  S.rq = rq; S.wq = wq; S.Vq = Vq; S.R = R; S.Rb = Rb; S.Nsp = Nsp; S.kappa = kappa;
  if (o.reuse && o.reuse.EF != null && o.reuse.Nsp === Nsp && o.reuse.R === R && o.reuse.Rb === Rb && o.reuse.Vq && o.reuse.Vq[0] === Vq[0] && o.reuse.rq.length === Nq) afterA(o.reuse.EF, o.reuse.mu0 ?? o.reuse.EF);   /* (the same sea: skip phase A) */
  return S;
}

//   THE HOMOGENEOUS GAS on the medium's ε (T = 0, the same contact g and band as the trap's BdG): for each μ the gap Δ (1/g = ∫ k dk/2π · 1/(2E)), the density
//   n = 2∫ k dk/2π · v², and the PHASE STIFFNESS of the pair field J (E = (J/2)(∇φ)², φ the pair's phase): J = (1/8)∫ k dk/2π · (Δ²/E³)·ε′² — the diamagnetic
//   ¼Σ_σ⟨n_k ∂²ε/∂k_x²⟩ integrated by parts (ε′ only; k²: J = n/4m — the pair field's n/(2·2m)). Pure.
export function homogeneousEOS({ eps, kc, g, mus, nk = 3000 }) {
  const h = kc / nk, K = new Float64Array(nk + 1), Ek = new Float64Array(nk + 1), W = new Float64Array(nk + 1), E1 = new Float64Array(nk + 1), d = Math.min(0.02, kc / 200);
  for (let i = 0; i <= nk; i++) { const k = i * h; K[i] = k; Ek[i] = eps(k); W[i] = (h / 3) * (i === 0 || i === nk ? 1 : i % 2 ? 4 : 2) * k / (2 * Math.PI); E1[i] = (eps(Math.min(kc, k + d)) - eps(Math.max(0, k - d))) / (Math.min(kc, k + d) - Math.max(0, k - d)); }
  const ig = 1 / g, out = { mu: [], n: [], D: [], J: [] };
  for (const mu of mus) { const F = (D) => { let s = 0; for (let i = 0; i <= nk; i++) { const x = Ek[i] - mu; s += W[i] / (2 * Math.sqrt(x * x + D * D)); } return s - ig; };
    let D = 0; if (F(1e-12) > 0) { let a = 1e-12, b = 1; while (F(b) > 0 && b < 1e6) b *= 2; for (let t = 0; t < 100; t++) { const m = 0.5 * (a + b); if (F(m) > 0) a = m; else b = m; } D = 0.5 * (a + b); }
    let n = 0, J = 0; for (let i = 0; i <= nk; i++) { const x = Ek[i] - mu, E = Math.sqrt(x * x + D * D); if (E > 0) { n += 2 * W[i] * 0.5 * (1 - x / E); J += W[i] * (D * D / (E * E * E)) * E1[i] * E1[i] / 8; } else if (x < 0) n += 2 * W[i]; }
    out.mu.push(mu); out.n.push(n); out.D.push(D); out.J.push(J); }
  return out;
}
//   THE STIFFNESS AT TEMPERATURE (2026-11-09, ⚛F BKT step A): the homogeneous gas at FIXED density n and temperature T on the medium's ε — μ(T), Δ(T) from the
//   finite-T gap and number equations (1/g = ∫ tanh(E/2T)/(2E), n = ∫ 2v²-thermal = Σ W(1 − (ξ/E)·tanh(E/2T))), and the superfluid stiffness of the pair field
//   J(T) = (1/8)∫ k dk/2π · ε′²·(Δ²/E²)·[tanh(E/2T)/E − sech²(E/2T)/(2T)] — the diamagnetic ¼⟨n_k ∂²ε⟩ by parts minus the paramagnetic (thermal quasi-particle)
//   current (the Landau term); T → 0 gives homogeneousEOS's J; Δ → 0 gives 0. k²: J(0) = n/4m. Pure.
export function homogeneousT({ eps, kc, g, n, Ts, nk = 600 }) {
  const h = kc / nk, Ek = new Float64Array(nk + 1), W = new Float64Array(nk + 1), E1 = new Float64Array(nk + 1), d = Math.min(0.02, kc / 200);
  for (let i = 0; i <= nk; i++) { const k = i * h; Ek[i] = eps(k); W[i] = (h / 3) * (i === 0 || i === nk ? 1 : i % 2 ? 4 : 2) * k / (2 * Math.PI); E1[i] = (eps(Math.min(kc, k + d)) - eps(Math.max(0, k - d))) / (Math.min(kc, k + d) - Math.max(0, k - d)); }
  const ig = 1 / g, th = (E, T) => T > 0 ? Math.tanh(E / (2 * T)) : 1, sech2 = (E, T) => { if (!(T > 0)) return 0; const c = Math.cosh(Math.min(350, E / (2 * T))); return 1 / (c * c); };
  const gapAt = (mu, T) => { const F = (D) => { let s = 0; for (let i = 0; i <= nk; i++) { const x = Ek[i] - mu, E = Math.sqrt(x * x + D * D); s += E > 0 ? W[i] * th(E, T) / (2 * E) : W[i] / (4 * Math.max(T, 1e-300)); } return s - ig; };
    if (!(F(1e-10) > 0)) return 0; let a = 1e-10, b = 1; while (F(b) > 0 && b < 1e6) b *= 2; for (let t = 0; t < 70; t++) { const m = 0.5 * (a + b); if (F(m) > 0) a = m; else b = m; } return 0.5 * (a + b); };
  const nAt = (mu, D, T) => { let s = 0; for (let i = 0; i <= nk; i++) { const x = Ek[i] - mu, E = Math.sqrt(x * x + D * D); s += W[i] * (1 - (E > 0 ? (x / E) * th(E, T) : 0)); } return s; };
  const out = []; let lo0 = -1 / ig;
  for (const T of Ts) { let a = Math.min(-10, lo0) - 10 * T, b = 1; for (let t = 0; t < 40 && nAt(b, gapAt(b, T), T) < n; t++) b *= 2;
    for (let t = 0; t < 48; t++) { const m = 0.5 * (a + b); if (nAt(m, gapAt(m, T), T) < n) a = m; else b = m; } const mu = 0.5 * (a + b), D = gapAt(mu, T);
    let J = 0; if (D > 0) for (let i = 0; i <= nk; i++) { const x = Ek[i] - mu, E = Math.sqrt(x * x + D * D); J += W[i] * E1[i] * E1[i] * (D * D / (E * E)) * (th(E, T) / E - sech2(E, T) / (2 * Math.max(T, 1e-300)) * (T > 0 ? 1 : 0)) / 8; }
    out.push({ T, mu, D, J: Math.max(0, J) }); }
  return out;
}
//   THE PAIR'S OWN DISPERSION in the medium: the two-body bound state at centre-of-mass momentum K — 1/g = ∫ d²q/(2π)² · 1/(ε(|K/2 + q|) + ε(|K/2 − q|) + E_b(K))
//   (the same g and band); the pair's kinetic E_b(0) − E_b(K) (k²: K²/4m — a pair of mass 2m; the medium's ε gives its own). Past the continuum's edge (the pair
//   unbinds at large K) the edge itself. Pure.
export function pairDispersion({ eps, kc, g, Ks, nq = 300, nt = 48 }) {
  const ig = 1 / g, out = []; const qs = [], ws = []; for (let i = 0; i < nq; i++) { const q = (i + 0.5) * kc / nq; qs.push(q); ws.push(q * (kc / nq) * (Math.PI / nt) * 2 / (4 * Math.PI * Math.PI)); }
  const ct = []; for (let j = 0; j < nt; j++) ct.push(Math.cos((j + 0.5) * Math.PI / nt));
  for (const Kv of Ks) { const h = Kv / 2, A = new Float64Array(nq * nt); let emin = Infinity;
    for (let i = 0; i < nq; i++) for (let j = 0; j < nt; j++) { const q = qs[i], c = ct[j], a = Math.sqrt(Math.max(0, h * h + q * q + 2 * h * q * c)), b = Math.sqrt(Math.max(0, h * h + q * q - 2 * h * q * c)), e = eps(Math.min(kc, a)) + eps(Math.min(kc, b)); A[i * nt + j] = e; if (e < emin) emin = e; }
    const F = (Eb) => { let s = 0; for (let i = 0; i < nq; i++) { let t = 0; for (let j = 0; j < nt; j++) t += 1 / (A[i * nt + j] + Eb); s += ws[i] * t; } return s - ig; };
    let lo = -emin + 1e-9, hi = 1; if (F(lo) < 0) { out.push({ K: Kv, Eb: -emin, free: true }); continue; } while (F(hi) > 0 && hi < 1e6) hi *= 2; for (let t = 0; t < 70; t++) { const m = 0.5 * (lo + hi); if (F(m) > 0) lo = m; else hi = m; } out.push({ K: Kv, Eb: 0.5 * (lo + hi), free: false }); }
  return out;
}

//   the contact coupling from the two-body bound state E_b, over the band k < kc (the same formula the solver uses)
export function couplingFromEb(eps, Eb, kc) { let s = 0; const n = 4000, h = kc / n; for (let i = 0; i <= n; i++) { const k = i * h, w = i === 0 || i === n ? 1 : (i % 2 ? 4 : 2); s += w * k / (2 * eps(k) + Eb); } return 1 / ((h / 3) * s / (2 * Math.PI)); }

//   ⚛F THE LIVE BdG (2026-11-09, user: "the live BdG is most priority for the medium"): the orbitals live ON THE MEDIUM's LATTICE (G × G, the disc r < Rs), relaxed
//   by the medium's own imaginary-time step — e^{−τV/2}·F⁻¹ e^{−τε(k)} F·e^{−τV/2}, ε(k) = −(Ω(k) − Ω(0)) read from the LIVE medium (o.omega(beat): its per-mode phase
//   rate at that beat — every lattice mode, its anisotropy included: no angle average, no frozen eigenbasis), Pauli kept by Rayleigh–Ritz (S = ΦᵀΦ, H = Φᵀ hΦ,
//   Cholesky, the M × M eigenproblem, Φ ← ΦC); BdG in their span: the Ritz energies e_a < E_c, D_ab = Σ φ_a φ_b Δ, the 2M_c dense problem (resumable), the normal
//   and anomalous densities ρ, κ → n(x), Δ(x) = g·Σ φ_a κ_ab φ_b, Δ mixed, μ held at N; g from E_b over the live medium's modes ε < E_c (1/g = (1/G²)Σ 1/(2ε + E_b)).
//   Every few iterations a relaxation sweep re-reads the medium AT ITS BEAT: change the medium and the orbitals and Δ follow. A generator handing out work
//   estimates — the caller paces it on beats (step(budget, beat)); deterministic: the same beats, the same numbers.
//   the lattice's four-fold anisotropy of a field f on the live disc: f ≈ fit(r)·(1 + a₄ cos 4θ), the radial part fitted (r < r1), a₄ read over r0..r1. Pure.
export function aniso4Of(PX, PY, P, f, r0, r1) { const K = 6, A = new Float64Array(K * K), bb = new Float64Array(K); for (let p = 0; p < P; p++) { const r2 = (PX[p] * PX[p] + PY[p] * PY[p]) / (r1 * r1); if (r2 > 1) continue; const ph = []; let t = 1; for (let k = 0; k < K; k++) { ph.push(t); t *= r2; } for (let i = 0; i < K; i++) { bb[i] += ph[i] * f[p]; for (let j = 0; j < K; j++) A[i * K + j] += ph[i] * ph[j]; } }
    for (let i = 0; i < K; i++) { let mx = i; for (let r = i + 1; r < K; r++) if (Math.abs(A[r * K + i]) > Math.abs(A[mx * K + i])) mx = r; for (let j = 0; j < K; j++) { const t = A[i * K + j]; A[i * K + j] = A[mx * K + j]; A[mx * K + j] = t; } { const t = bb[i]; bb[i] = bb[mx]; bb[mx] = t; } for (let r = i + 1; r < K; r++) { const fct = A[r * K + i] / A[i * K + i]; for (let j = i; j < K; j++) A[r * K + j] -= fct * A[i * K + j]; bb[r] -= fct * bb[i]; } }
    const cf = new Float64Array(K); for (let i = K - 1; i >= 0; i--) { let t = bb[i]; for (let j = i + 1; j < K; j++) t -= A[i * K + j] * cf[j]; cf[i] = t / A[i * K + i]; }
    let c4 = 0, c0 = 0, w4 = 0, nr = 0; for (let p = 0; p < P; p++) { const r = Math.sqrt(PX[p] * PX[p] + PY[p] * PY[p]); if (r < r0 || r > r1) continue; const r2 = r * r / (r1 * r1); let fit = 0, t = 1; for (let k = 0; k < K; k++) { fit += cf[k] * t; t *= r2; } const c = Math.cos(4 * Math.atan2(PY[p], PX[p])); c4 += (f[p] - fit) * c; w4 += c * c; c0 += fit; nr++; }
    return w4 > 0 && c0 !== 0 ? (c4 / w4) / (c0 / nr) : 0; }   /* (f ≈ fit·(1 + a₄ cos 4θ): a₄) */

export function makeLiveBdg(o) {
  const G = o.G, N = G * G, fft2 = o.fft2, c0 = (G - 1) / 2, Rs = o.Rs; let Ec = o.Ec || 1, Nsp = o.Nsp, Eb = o.Eb || 0, T = o.T || 0, tau = o.tau || 1 / (o.Ec || 1); const _ = 0, trackEvery = o.trackEvery || 4, tol = o.tol || 2e-4;
  const pid = [], PX = [], PY = []; for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { const X = x - c0, Y = y - c0; if (X * X + Y * Y < Rs * Rs) { pid.push(y * G + x); PX.push(X); PY.push(Y); } }
  const P = pid.length; let Vp = new Float64Array(P); for (let p = 0; p < P; p++) Vp[p] = o.V(PX[p], PY[p]);
  const re = new Float64Array(N), im = new Float64Array(N), FFTW = 4e6;
  const S = { P, pid, PX, PY, M: o.M, it: 0, sweeps: 0, beat: 0, mediumBeats: [], conv: false, hist: [], err: null, eps: null, g: 0, mu: null, delta: null, dens: null, e: null, spec: null, gap: null, Ntot: null, phase: "seed", form: !!o.form };
  S.Vp = Vp;
  const gOf = () => { if (!S.eps) return 0; let s = 0; for (let c = 0; c < N; c++) if (S.eps[c] < Ec) s += 1 / (2 * S.eps[c] + Eb); return Eb > 0 ? N / s : 0; };
  //   LIVE PARAMETERS (2026-11-09, user: the fermion sliders live): N, E_b, T change the RUNNING solution — no restart: g from the new E_b over the same live modes, the Fermi
  //   function at the new T, μ chasing the new N (the secant) — the orbitals and Δ keep relaxing from where they are
  //   + (2026-11-09, ⑬'s knobs live): V — a new trap (a new Vp array: the GPU's V table follows its identity); ebF — the formation's E_b/E_F (E_b, E_c, τ, g from the live
  //   E_F once the sea has formed); t1 — the formation's final T/E_F: a 300-beat ramp from the T now (S.ramp — a function of the beats)
  S.setParams = (p) => { if (p.Nsp > 0) Nsp = p.Nsp | 0; if (p.Eb > 0) { Eb = +p.Eb; S.g = gOf(); } if (p.T >= 0) T = +p.T;
    if (typeof p.V === "function") { const v = new Float64Array(P); for (let q = 0; q < P; q++) v[q] = p.V(PX[q], PY[q]); Vp = v; S.Vp = Vp; }
    if (o.form && p.ebF > 0) { o.form.ebF = +p.ebF; if (S.EF > 0 && S.coolStart != null) { Eb = o.form.ebF * S.EF; Ec = (o.form.ecF || 2) * S.EF + 2 * Eb; tau = 1 / Ec; S.Ec = Ec; S.Eb = Eb; S.g = gOf(); } }
    if (o.form && p.t1 >= 0) { if (o.form.cool) o.form.cool.t1 = +p.t1; if (S.EF > 0 && S.coolStart != null) { const Q0 = (o.form.cool && o.form.cool.Q) || 1500, left = S.ramp ? S.ramp.Q - (S.beat - S.ramp.b0) : Q0 - (S.beat - S.coolStart); S.ramp = { b0: S.beat, T0: S.Tnow ?? T, T1: +p.t1 * S.EF, Q: Math.max(300, left | 0) }; } }   /* (before the sea has formed: the first ramp's target; after: a new ramp from the T now — over what was left of the cooling, at least 300 beats: the cooling's pace kept) */
    S.params = { Nsp, Eb, T }; S._muPrev = null; S.conv = false; };
  S.params = { Nsp, Eb, T };
  const setMedium = (B) => { const Om = o.omega(B); if (!Om) return false; const eps = new Float64Array(N), o0 = Om[0]; for (let c = 0; c < N; c++) eps[c] = -(Om[c] - o0); S.eps = eps; S.g = gOf(); S.mediumBeats.push(B); if (S.mediumBeats.length > 64) S.mediumBeats.shift(); return true; };
  const toGrid = (v) => { re.fill(0); im.fill(0); for (let p = 0; p < P; p++) re[pid[p]] = v[p]; };
  const hApply = (v, out) => { toGrid(v); fft2(re, im, G, false); const e = S.eps; for (let c = 0; c < N; c++) { re[c] *= e[c]; im[c] *= e[c]; } fft2(re, im, G, true); for (let p = 0; p < P; p++) out[p] = re[pid[p]] + Vp[p] * v[p]; };
  const filt = (v) => { const a = new Float64Array(P); for (let p = 0; p < P; p++) a[p] = v[p] * Math.exp(-0.5 * tau * Vp[p]); toGrid(a); fft2(re, im, G, false); const e = S.eps; for (let c = 0; c < N; c++) { const f = Math.exp(-tau * e[c]); re[c] *= f; im[c] *= f; } fft2(re, im, G, true); for (let p = 0; p < P; p++) v[p] = re[pid[p]] * Math.exp(-0.5 * tau * Vp[p]); };
  const fermi = (E) => T > 0 ? (E / T > 60 ? 0 : E / T < -60 ? 1 : 1 / (Math.exp(E / T) + 1)) : (E < 0 ? 1 : E > 0 ? 0 : 0.5);
  let Phi = null; const M = o.M;
  //   THE ORBITAL STEPS ON THE GPU (2026-11-09, user: "moving the orbital steps to the GPU is right"): o.gpu = { begin, issue, ready, finish } — the medium's own
  //   imaginary-time step e^{−τV/2}·F⁻¹ e^{τΩ(k)} F·e^{−τV/2} applied on the GPU to TWO real orbitals per field (re, im), twice in a row, both read back (fenced):
  //   G₁ = FΦ, G₂ = F²Φ; Rayleigh–Ritz in span(G₁) — S = G₁ᵀG₁, A = G₁ᵀG₂ (the filter's own matrix: no CPU FFT), λ → e = Ω(0) − ln λ / τ (Strang, O(τ²)); while the reads
  //   are in flight the generator hands out a WAIT (−1) and the caller does not consume the next beat until they land (the stop in the stepping: the work stays the beats').
  //   Rayleigh–Ritz in span(G1) from S = G1ᵀG1 and A = G1ᵀG2 (the filter's own matrix): Cholesky S = LLᵀ, L⁻¹AL⁻ᵀ diagonalized, the coefficients C (largest λ first)
  function* ritzOf(Sm, Am) {
    const L = new Float64Array(M * M); for (let i = 0; i < M; i++) { for (let j = 0; j <= i; j++) { let sv = Sm[i * M + j]; for (let k = 0; k < j; k++) sv -= L[i * M + k] * L[j * M + k]; if (i === j) { if (!(sv > 1e-24)) throw new Error("the orbitals collapsed (S not positive)"); L[i * M + i] = Math.sqrt(sv); } else L[i * M + j] = sv / L[j * M + j]; } }
    const X = new Float64Array(M * M); for (let c = 0; c < M; c++) for (let i = 0; i < M; i++) { let sv = Am[i * M + c]; for (let k = 0; k < i; k++) sv -= L[i * M + k] * X[k * M + c]; X[i * M + c] = sv / L[i * M + i]; }
    const A = new Float64Array(M * M); for (let r = 0; r < M; r++) for (let j = 0; j < M; j++) { let sv = X[r * M + j]; for (let k = 0; k < j; k++) sv -= A[r * M + k] * L[j * M + k]; A[r * M + j] = sv / L[j * M + j]; }
    for (let i = 0; i < M; i++) for (let j = 0; j < i; j++) { const v = 0.5 * (A[i * M + j] + A[j * M + i]); A[i * M + j] = A[j * M + i] = v; }
    yield 2 * M * M * M; const gen = symEigGen(A, M); let r; for (;;) { const x = gen.next(); if (x.done) { r = x.value; break; } yield x.value; }
    const ord = Array.from({ length: M }, (_, k) => k).sort((a, b) => r.d[b] - r.d[a]);   /* (the largest λ = the lowest levels first) */
    const C = new Float64Array(M * M); for (let cc = 0; cc < M; cc++) { const c = ord[cc]; for (let i = M - 1; i >= 0; i--) { let sv = r.V[i * M + c]; for (let k = i + 1; k < M; k++) sv -= L[k * M + i] * C[k * M + cc]; C[i * M + cc] = sv / L[i * M + i]; } }
    return { C, r, ord }; }
  function* relaxGpu() { S.phase = "relax"; const g = o.gpu, h = g.begin(Phi, M, P, pid, tau, S.beat, Vp); S._gh = h; const K = Math.ceil(M / 2);
    for (let k = 0; k < K; k++) { g.issue(h, k); yield FFTW; }
    while (!g.ready(h)) { S.waiting = true; yield -1; } S.waiting = false; const { G1, G2, om0 } = g.finish(h); S._gh = null;
    const Sm = new Float64Array(M * M), Am = new Float64Array(M * M);
    for (let i = 0; i < M; i++) { const a = i * P; for (let j = 0; j <= i; j++) { const b = j * P; let s1 = 0, s2 = 0, s3 = 0; for (let p = 0; p < P; p++) { s1 += G1[a + p] * G1[b + p]; s2 += G1[a + p] * G2[b + p]; s3 += G2[a + p] * G1[b + p]; } Sm[i * M + j] = Sm[j * M + i] = s1; Am[i * M + j] = Am[j * M + i] = 0.5 * (s2 + s3); } yield 6 * (i + 1) * P; }
    const { C, r, ord } = yield* ritzOf(Sm, Am);
    const NP = new Float64Array(M * P); for (let k = 0; k < M; k++) { const o2 = k * P; for (let i = 0; i < M; i++) { const c = C[i * M + k]; if (!c) continue; const a = i * P; for (let p = 0; p < P; p++) NP[o2 + p] += c * G1[a + p]; } yield 2 * M * P; }
    Phi = NP; S.Phi = Phi; S.e = Float64Array.from(ord, (c) => om0 - Math.log(Math.max(1e-300, r.d[c])) / tau); S.sweeps++; S.gpuSweeps = (S.gpuSweeps | 0) + 1; }
  S.gpuReady = () => (S._wait ? S._wait() : true) && (!S._gh || !o.gpu || o.gpu.ready(S._gh));
  //   THE RELAXATION KEPT ON THE GPU (2026-11-10; MEASURED at 30 a spin: the CPU Gram + rotation 1.0 s of 15 and ~20 MB read back a sweep): Φ lives in the GPU's
  //   matrix texture; each pair scattered into an eye, filtered twice by the medium's own imaginary-time step, gathered back as rows of G1, G2; S, A computed there
  //   (M × M read back), the small Ritz problem here, Φ ← Cᵀ·G1 written there and read back once (the CPU's copy, for the views and the publication)
  function* relaxGpuL() { S.phase = "relax"; const l = o.lin, h = l.relaxBegin(M, P, pid, tau, S.beat, Vp), K = Math.ceil(M / 2); for (let k = 0; k < K; k++) { l.relaxPass(h, k, M, P); yield FFTW / 8; }
    const fg = yield* linWait(l.gram(M, P)), Sm = new Float64Array(M * M), Am = new Float64Array(M * M);
    for (let a = 0; a < M; a++) for (let b = 0; b < M; b++) { Sm[a * M + b] = 0.5 * (fg[2 * (a * M + b)] + fg[2 * (b * M + a)]); Am[a * M + b] = 0.5 * (fg[2 * (a * M + b) + 1] + fg[2 * (b * M + a) + 1]); } yield 2 * M * M;
    const { C, r, ord } = yield* ritzOf(Sm, Am); const fp = yield* linWait(l.rotate(Float32Array.from(C), M, P)), NP = new Float64Array(M * P); for (let i = 0; i < M * P; i++) NP[i] = fp[2 * i]; yield 2 * M * P;
    Phi = NP; S._linRef = Phi; S.Phi = Phi; S.e = Float64Array.from(ord, (c) => h.om0 - Math.log(Math.max(1e-300, r.d[c])) / tau); S.sweeps++; S.gpuSweeps = (S.gpuSweeps | 0) + 1; S.linRelax = (S.linRelax | 0) + 1; }
  function* relax() { if (o.gpu && o.lin && o.lin.relaxBegin && linOn()) { yield* relaxGpuL(); return; } if (o.gpu) { yield* relaxGpu(); return; } S.phase = "relax"; const HP = new Float64Array(M * P), tmp = new Float64Array(P);
    for (let m = 0; m < M; m++) { const v = Phi.subarray(m * P, (m + 1) * P); filt(v); yield FFTW; }
    for (let m = 0; m < M; m++) { hApply(Phi.subarray(m * P, (m + 1) * P), tmp); HP.set(tmp, m * P); yield FFTW; }
    const Sm = new Float64Array(M * M), Hm = new Float64Array(M * M);
    for (let i = 0; i < M; i++) { const a = i * P; for (let j = 0; j <= i; j++) { const b = j * P; let s = 0, h = 0, h2 = 0; for (let p = 0; p < P; p++) { s += Phi[a + p] * Phi[b + p]; h += Phi[a + p] * HP[b + p]; h2 += HP[a + p] * Phi[b + p]; } Sm[i * M + j] = Sm[j * M + i] = s; Hm[i * M + j] = Hm[j * M + i] = 0.5 * (h + h2); } yield 6 * (i + 1) * P; }
    const L = new Float64Array(M * M); for (let i = 0; i < M; i++) { for (let j = 0; j <= i; j++) { let s = Sm[i * M + j]; for (let k = 0; k < j; k++) s -= L[i * M + k] * L[j * M + k]; if (i === j) { if (!(s > 1e-14)) throw new Error("the orbitals collapsed (S not positive)"); L[i * M + i] = Math.sqrt(s); } else L[i * M + j] = s / L[j * M + j]; } }
    const X = new Float64Array(M * M); for (let c = 0; c < M; c++) for (let i = 0; i < M; i++) { let s = Hm[i * M + c]; for (let k = 0; k < i; k++) s -= L[i * M + k] * X[k * M + c]; X[i * M + c] = s / L[i * M + i]; }   /* X = L⁻¹ H */
    const A = new Float64Array(M * M); for (let r = 0; r < M; r++) for (let j = 0; j < M; j++) { let s = X[r * M + j]; for (let k = 0; k < j; k++) s -= A[r * M + k] * L[j * M + k]; A[r * M + j] = s / L[j * M + j]; }   /* A = X L⁻ᵀ */
    for (let i = 0; i < M; i++) for (let j = 0; j < i; j++) { const v = 0.5 * (A[i * M + j] + A[j * M + i]); A[i * M + j] = A[j * M + i] = v; }
    yield 2 * M * M * M; const gen = symEigGen(A, M); let r; for (;;) { const x = gen.next(); if (x.done) { r = x.value; break; } yield x.value; }
    const C = new Float64Array(M * M); for (let c = 0; c < M; c++) for (let i = M - 1; i >= 0; i--) { let s = r.V[i * M + c]; for (let k = i + 1; k < M; k++) s -= L[k * M + i] * C[k * M + c]; C[i * M + c] = s / L[i * M + i]; }   /* C = L⁻ᵀ Q */
    const NP = new Float64Array(M * P); for (let k = 0; k < M; k++) { const o2 = k * P; for (let i = 0; i < M; i++) { const c = C[i * M + k]; if (!c) continue; const a = i * P; for (let p = 0; p < P; p++) NP[o2 + p] += c * Phi[a + p]; } yield 2 * M * P; }
    Phi = NP; S.Phi = Phi; S.e = r.d; S.sweeps++; }
  const idealMu = () => { const e = S.e, Mc = e.length; if (!(T > 0)) { const k = Math.min(Mc - 1, Nsp); return Nsp < Mc ? 0.5 * (e[Nsp - 1] + e[Nsp]) : e[Mc - 1]; } let a = e[0] - 20 * T, b = e[Mc - 1]; for (let t = 0; t < 100; t++) { const m = 0.5 * (a + b); let s = 0; for (let i = 0; i < Mc; i++) s += fermi(e[i] - m); if (s < Nsp) a = m; else b = m; } return 0.5 * (a + b); };
  //   THE VORTEX (κ ≠ 0, 2026-11-09): Δ(x) complex — the orbitals stay real (h is), D_ab = Σ φ_a φ_b Δ complex symmetric, H = [[e − μ, D], [D*, −(e − μ)]] Hermitian:
  //   its real embedding [[Re H, −Im H], [Im H, Re H]] (each level twice); ρ_ab = Σ_{E>0} U_a Ū_b f + V̄_a V_b (1 − f), κ_ab = Σ_{E>0} U_a V̄_b (1 − 2f), summed over EVERY
  //   embedding vector with E > 0 and halved — exact, a degenerate pair needs no picking; Δ = g Σ φ_a κ_ab φ_b (u v̄ ∝ Δ: the phase carried); the core weight of the low states
  //   (2026-11-10: the complex Hermitian solver — hermEigGen, exact, each level once, ~2–6× less than the real embedding; o.noHerm keeps the embedding as the reference)
  function* bdgIterC() { S.phase = "bdg"; let Mc = 0; while (Mc < M && S.e[Mc] < Ec) Mc++; const n = 2 * Mc, n2 = 2 * n, herm = !o.noHerm, H = herm ? null : new Float64Array(n2 * n2), Hr = herm ? new Float64Array(n * n) : null, Hi = herm ? new Float64Array(n * n) : null, mu = S.mu, Dr = S.delta, Di = S.dIm;
    const set = herm ? (i, j, re, imv) => { Hr[i * n + j] = re; Hi[i * n + j] = imv; } : (i, j, re, imv) => { H[i * n2 + j] = re; H[(i + n) * n2 + j + n] = re; H[(i + n) * n2 + j] = imv; H[i * n2 + j + n] = -imv; };   /* (one complex entry — or its real embedding) */
    const hr = linOn() ? o.lin.proj(Dr, Mc, P) : null; let fr = null, fi = null; if (hr) { fr = yield* linWait(hr); const hi = o.lin.proj(Di, Mc, P); fi = hi ? yield* linWait(hi) : null; }   /* (the GPU: Re and Im of D, two projections) */
    if (fr && fi) { for (let a = 0; a < Mc; a++) { for (let b = 0; b <= a; b++) { const q1 = 2 * (a * Mc + b), q2 = 2 * (b * Mc + a), sr = 0.5 * (fr[q1] + fr[q2]), si = 0.5 * (fi[q1] + fi[q2]); set(a, Mc + b, sr, si); set(b, Mc + a, sr, si); set(Mc + b, a, sr, -si); set(Mc + a, b, sr, -si); } set(a, a, S.e[a] - mu, 0); set(Mc + a, Mc + a, -(S.e[a] - mu), 0); } yield 4 * Mc * Mc; S.linN = (S.linN | 0) + 1; }
    else for (let a = 0; a < Mc; a++) { const pa = a * P; for (let b = 0; b <= a; b++) { const pb = b * P; let sr = 0, si = 0; for (let p = 0; p < P; p++) { const w = Phi[pa + p] * Phi[pb + p]; sr += w * Dr[p]; si += w * Di[p]; }
        set(a, Mc + b, sr, si); set(b, Mc + a, sr, si); set(Mc + b, a, sr, -si); set(Mc + a, b, sr, -si); } set(a, a, S.e[a] - mu, 0); set(Mc + a, Mc + a, -(S.e[a] - mu), 0); yield 4 * (a + 1) * P; }
    const gen = herm ? hermEigGen(Hr, Hi, n) : symEigGen(H, n2); let r; for (;;) { const x = gen.next(); if (x.done) { r = x.value; break; } yield x.value; }
    const rr = new Float64Array(Mc * Mc), ri = new Float64Array(Mc * Mc), kr = new Float64Array(Mc * Mc), ki = new Float64Array(Mc * Mc), spec = [], low = []; let Ns = 0; const nE = herm ? n : n2, wt = herm ? 1 : 0.5; S.hermN = (S.hermN | 0) + (herm ? 1 : 0);
    const cid = []; for (let p = 0; p < P; p++) if (PX[p] * PX[p] + PY[p] * PY[p] < (o.rCore || 4) ** 2) cid.push(p);
    for (let m = 0; m < nE; m++) { const E = r.d[m]; if (E <= 0) continue; const f = fermi(E), Ur = new Float64Array(Mc), Ui = new Float64Array(Mc), Vr = new Float64Array(Mc), Vi = new Float64Array(Mc);
      if (herm) for (let a = 0; a < Mc; a++) { Ur[a] = r.Vr[a * n + m]; Ui[a] = r.Vi[a * n + m]; Vr[a] = r.Vr[(Mc + a) * n + m]; Vi[a] = r.Vi[(Mc + a) * n + m]; }
      else for (let a = 0; a < Mc; a++) { Ur[a] = r.V[a * n2 + m]; Vr[a] = r.V[(Mc + a) * n2 + m]; Ui[a] = r.V[(n + a) * n2 + m]; Vi[a] = r.V[(n + Mc + a) * n2 + m]; }
      for (let a = 0; a < Mc; a++) for (let b = 0; b < Mc; b++) { const q = a * Mc + b;   /* U_a Ū_b · f + V̄_a V_b · (1 − f) ; U_a V̄_b · (1 − 2f) — the embedding halved (each level twice), the Hermitian once */
        rr[q] += wt * ((Ur[a] * Ur[b] + Ui[a] * Ui[b]) * f + (Vr[a] * Vr[b] + Vi[a] * Vi[b]) * (1 - f)); ri[q] += wt * ((Ui[a] * Ur[b] - Ur[a] * Ui[b]) * f + (Vr[a] * Vi[b] - Vi[a] * Vr[b]) * (1 - f));
        kr[q] += wt * (Ur[a] * Vr[b] + Ui[a] * Vi[b]) * (1 - 2 * f); ki[q] += wt * (Ui[a] * Vr[b] - Ur[a] * Vi[b]) * (1 - 2 * f); }
      spec.push(E); if (E < 1.2 * (S.EF || o.EF || 1)) { let wc = 0; for (const p of cid) { let ur = 0, ui = 0, vr = 0, vi = 0; for (let a = 0; a < Mc; a++) { const ph = Phi[a * P + p]; ur += Ur[a] * ph; ui += Ui[a] * ph; vr += Vr[a] * ph; vi += Vi[a] * ph; } wc += ur * ur + ui * ui + vr * vr + vi * vi; } low.push([E, wc]); }
      yield 8 * Mc * Mc; }   /* (paced per eigenvector — one chunk was ~100 ms) */
    yield 1; for (let a = 0; a < Mc; a++) Ns += rr[a * Mc + a];
    const dn = new Float64Array(P), dkr = new Float64Array(P), dki = new Float64Array(P), w1 = new Float64Array(P), w2 = new Float64Array(P), w3 = new Float64Array(P);
    let gpuB = false; if (linOn()) { const ks = new Float64Array(Mc * Mc), kis = new Float64Array(Mc * Mc); for (let a = 0; a < Mc; a++) for (let b = 0; b < Mc; b++) { ks[a * Mc + b] = 0.5 * (kr[a * Mc + b] + kr[b * Mc + a]); kis[a * Mc + b] = 0.5 * (ki[a * Mc + b] + ki[b * Mc + a]); }
      const h1 = o.lin.back(rr, ks, Mc, P); if (h1) { const f1 = yield* linWait(h1); const h2 = o.lin.back(kis, new Float64Array(Mc * Mc), Mc, P); if (h2) { const f2 = yield* linWait(h2); for (let p = 0; p < P; p++) { dn[p] = f1[2 * p]; dkr[p] = f1[2 * p + 1]; dki[p] = f2[2 * p]; } gpuB = true; yield 3 * P; } } }   /* (the GPU: n and Re κ, then Im κ) */
    if (!gpuB) for (let a = 0; a < Mc; a++) { w1.fill(0); w2.fill(0); w3.fill(0); for (let b = 0; b < Mc; b++) { const q = a * Mc + b, x1 = rr[q], x2 = 0.5 * (kr[q] + kr[b * Mc + a]), x3 = 0.5 * (ki[q] + ki[b * Mc + a]), pb = b * P; if (x1) for (let p = 0; p < P; p++) w1[p] += x1 * Phi[pb + p]; if (x2) for (let p = 0; p < P; p++) w2[p] += x2 * Phi[pb + p]; if (x3) for (let p = 0; p < P; p++) w3[p] += x3 * Phi[pb + p]; }
      const pa = a * P; for (let p = 0; p < P; p++) { const ph = Phi[pa + p]; dn[p] += ph * w1[p]; dkr[p] += ph * w2[p]; dki[p] += ph * w3[p]; } yield 6 * Mc * P; }
    let dd = 0, dmax = 0; const Nr = new Float64Array(P), Ni = new Float64Array(P); for (let p = 0; p < P; p++) { Nr[p] = S.g * dkr[p]; Ni[p] = S.g * dki[p]; dd = Math.max(dd, Math.hypot(Nr[p] - Dr[p], Ni[p] - Di[p])); dmax = Math.max(dmax, Math.hypot(Nr[p], Ni[p])); }
    spec.sort((x, y) => x - y); const sp1 = spec.filter((_, j) => j % 2 === 0); low.sort((x, y) => x[0] - y[0]); S.low = low.filter((_, j) => j % 2 === 0).slice(0, 12);
    const errN = Ns / Nsp - 1; S.dens = dn.map((v) => 2 * v); S.Ntot = 2 * Ns; S.spec = sp1; S.gap = sp1.length ? sp1[0] : null; S.dmax = dmax; S.rho = rr; S.rhoI = ri; S.kap = kr; S.kapI = ki; S.Phi = Phi; S.McR = Mc;
    S.hist.push([S.it, S.beat, +dmax.toPrecision(5), +S.mu.toPrecision(5), +errN.toExponential(2), +dd.toExponential(2)]); if (S.hist.length > 400) S.hist.shift();
    S.conv = dd < tol * (S.EF || o.EF || 1) && Math.abs(errN) < 5e-4; S.Mc = Mc; muStep(errN); for (let p = 0; p < P; p++) { Dr[p] = 0.5 * Dr[p] + 0.5 * Nr[p]; Di[p] = 0.5 * Di[p] + 0.5 * Ni[p]; } }
  //   THE PROJECTIONS ON THE GPU (2026-11-09, user: "the GPU turbo way"; MEASURED at 30 a spin: these M_c²·P loops were 3.2 s of 15): o.lin = { phi, proj, back, ready,
  //   finish } — Φ uploaded once per sweep, D_ab = Σ_p φ_a φ_b Δ and (n, κ)(p) = Σ_ab φ_a (ρ, κ)_ab φ_b computed there (float32), read back fenced (the WAIT: the beat's
  //   work ends while in flight — the beats stay the beats'); the work counted is the CPU's own (the fill), so an iteration costs the beats it really costs
  const linWait = function* (h) { S._wait = () => o.lin.ready(h); while (!o.lin.ready(h)) { S.waiting = true; yield -1; } S.waiting = false; S._wait = null; return o.lin.finish(h); };
  const linOn = () => { if (!o.lin) return false; if (S._linRef === Phi) return true; if (!o.lin.phi(Phi, M, P)) return false; S._linRef = Phi; return true; };
  //   ⚛F THE MEDIUM's OWN SYMMETRY SPLITS THE BdG (2026-11-10, user: "spectral harmonic analysis… native medium"): the lattice disc and the round bowl are invariant
  //   under 180° (always: k → −k, a real medium) and under 90° when the medium's own ε(k) is (its two axes equal — TESTED on its table, not assumed). When Δ carries
  //   that symmetry too (tested every iteration: its 90° / 180° asymmetry ≤ 1e-3 of its max), each orbital is an irrep — read off its characters ⟨φ|Rφ⟩, ⟨φ|R²φ⟩:
  //   C4 → A (+1), B (−1), E (R² = −1); C2 → even / odd — and D_ab = Σ φ_a Δ φ_b vanishes between irreps: the 2M_c BdG falls into blocks (C4 ≈ 6×, C2 ≈ 4× less
  //   work). Any doubt — an orbital without a clean character, an asymmetric Δ (an off-centre vortex), a complex Δ — the full problem, as before
  const rotMaps = (() => { let r1 = null, r2 = null; return () => { if (r1) return [r1, r2]; const inv = new Int32Array(N).fill(-1); for (let p = 0; p < P; p++) inv[pid[p]] = p; r1 = new Int32Array(P); r2 = new Int32Array(P);
    for (let p = 0; p < P; p++) { const x = pid[p] % G, y = (pid[p] / G) | 0; r1[p] = inv[x * G + (G - 1 - y)]; r2[p] = inv[(G - 1 - y) * G + (G - 1 - x)]; } return [r1, r2]; }; })();
  const epsC4 = () => { if (S._epsC4K === S.eps) return S._epsC4; let mx = 0, dv = 0; const e = S.eps; for (let ky = 0; ky < G; ky++) for (let kx = 0; kx < G; kx++) { const c = ky * G + kx, c2 = kx * G + ((G - ky) % G); mx = Math.max(mx, Math.abs(e[c])); dv = Math.max(dv, Math.abs(e[c] - e[c2])); }
    S._epsC4K = S.eps; S._epsC4 = dv <= 1e-9 * Math.max(mx, 1e-30); S.epsC4dev = mx > 0 ? dv / mx : 0; return S._epsC4; };
  const sectorsOf = (Mc, D) => { if (S.kappaW || S.extV || o.noSym) return null; const [r1, r2] = rotMaps(); if (r1.some((v) => v < 0) || r2.some((v) => v < 0)) return null;
    let dm = 0, a1 = 0, a2 = 0; for (let p = 0; p < P; p++) { dm = Math.max(dm, Math.abs(D[p])); a1 = Math.max(a1, Math.abs(D[p] - D[r1[p]])); a2 = Math.max(a2, Math.abs(D[p] - D[r2[p]])); }
    const tol = 1e-3 * dm + 1e-12, use4 = epsC4() && a1 <= tol; if (!use4 && a2 > tol) return null;
    const lab = new Array(Mc); for (let a = 0; a < Mc; a++) { const o0 = a * P; let c1 = 0, c2 = 0; for (let p = 0; p < P; p++) { const v = Phi[o0 + p]; c1 += v * Phi[o0 + r1[p]]; c2 += v * Phi[o0 + r2[p]]; }
      if (use4) lab[a] = c1 > 0.9 ? 0 : c1 < -0.9 ? 1 : (c2 < -0.9 && Math.abs(c1) < 0.1) ? 2 : -1; else lab[a] = c2 > 0.9 ? 0 : c2 < -0.9 ? 1 : -1; if (lab[a] < 0) return null; }
    const g = [[], [], []]; for (let a = 0; a < Mc; a++) g[lab[a]].push(a); S.symKind = use4 ? "C4" : "C2"; return g.filter((x) => x.length); };
  function* bdgIter() { S.phase = "bdg"; let Mc = 0; while (Mc < M && S.e[Mc] < Ec) Mc++; const n = 2 * Mc, H = new Float64Array(n * n), mu = S.mu, D = S.delta;
    const hp = linOn() ? o.lin.proj(D, Mc, P) : null;
    if (hp) { const f = yield* linWait(hp); for (let a = 0; a < Mc; a++) { for (let b = 0; b <= a; b++) { const s = 0.5 * (f[2 * (a * Mc + b)] + f[2 * (b * Mc + a)]); H[a * n + Mc + b] = H[(Mc + b) * n + a] = s; H[b * n + Mc + a] = H[(Mc + a) * n + b] = s; } H[a * n + a] = S.e[a] - mu; H[(Mc + a) * n + Mc + a] = -(S.e[a] - mu); } yield 2 * Mc * Mc; S.linN = (S.linN | 0) + 1; }
    else for (let a = 0; a < Mc; a++) { const pa = a * P; for (let b = 0; b <= a; b++) { const pb = b * P; let s = 0; for (let p = 0; p < P; p++) s += Phi[pa + p] * Phi[pb + p] * D[p]; H[a * n + Mc + b] = H[(Mc + b) * n + a] = s; H[b * n + Mc + a] = H[(Mc + a) * n + b] = s; } H[a * n + a] = S.e[a] - mu; H[(Mc + a) * n + Mc + a] = -(S.e[a] - mu); yield 2 * (a + 1) * P; }
    const rho = new Float64Array(Mc * Mc), kap = new Float64Array(Mc * Mc), spec = []; let Ns = 0; const secs = sectorsOf(Mc, D);
    if (secs) { for (const ix of secs) { const m = ix.length, n2 = 2 * m, Hs = new Float64Array(n2 * n2); for (let i = 0; i < m; i++) { const a = ix[i]; Hs[i * n2 + i] = H[a * n + a]; Hs[(m + i) * n2 + m + i] = H[(Mc + a) * n + Mc + a]; for (let j = 0; j < m; j++) { const v = H[a * n + Mc + ix[j]]; Hs[i * n2 + m + j] = v; Hs[(m + j) * n2 + i] = v; } }
        const gs = symEigGen(Hs, n2); let r; for (;;) { const x = gs.next(); if (x.done) { r = x.value; break; } yield x.value; }
        for (let k = 0; k < n2; k++) { const E = r.d[k]; if (E <= 0) continue; const f = fermi(E); spec.push(E); for (let i = 0; i < m; i++) { const Ua = r.V[i * n2 + k], Va = r.V[(m + i) * n2 + k], a = ix[i]; for (let j = 0; j < m; j++) { const Ub = r.V[j * n2 + k], Vb = r.V[(m + j) * n2 + k], b = ix[j]; rho[a * Mc + b] += Ua * Ub * f + Va * Vb * (1 - f); kap[a * Mc + b] += 0.5 * (Ua * Vb + Va * Ub) * (1 - 2 * f); } } } yield 4 * m * m; }
      S.symN = (S.symN | 0) + 1; S.symSizes = secs.map((x) => x.length); }
    else { S.symKind = "full"; const gen = symEigGen(H, n); let r; for (;;) { const x = gen.next(); if (x.done) { r = x.value; break; } yield x.value; }
    for (let m = 0; m < n; m++) { const E = r.d[m]; if (E <= 0) continue; const f = fermi(E); spec.push(E); for (let a = 0; a < Mc; a++) { const Ua = r.V[a * n + m], Va = r.V[(Mc + a) * n + m]; for (let b = 0; b < Mc; b++) { const Ub = r.V[b * n + m], Vb = r.V[(Mc + b) * n + m]; rho[a * Mc + b] += Ua * Ub * f + Va * Vb * (1 - f); kap[a * Mc + b] += 0.5 * (Ua * Vb + Va * Ub) * (1 - 2 * f); } } yield 4 * Mc * Mc; } }
    yield 1; for (let a = 0; a < Mc; a++) Ns += rho[a * Mc + a]; S.rho = rho; S.kap = kap; S.Phi = Phi; S.McR = Mc;   /* (exposed: the one-body ρ and the pairs' κ in the orbital basis — a phase-space view reads them) */
    const dn = new Float64Array(P), dk = new Float64Array(P), w1 = new Float64Array(P), w2 = new Float64Array(P), hb = linOn() ? o.lin.back(rho, kap, Mc, P) : null;
    if (hb) { const f = yield* linWait(hb); for (let p = 0; p < P; p++) { dn[p] = f[2 * p]; dk[p] = f[2 * p + 1]; } yield 2 * P; }
    else for (let a = 0; a < Mc; a++) { w1.fill(0); w2.fill(0); for (let b = 0; b < Mc; b++) { const r1 = rho[a * Mc + b], k1 = kap[a * Mc + b], pb = b * P; if (r1) for (let p = 0; p < P; p++) w1[p] += r1 * Phi[pb + p]; if (k1) for (let p = 0; p < P; p++) w2[p] += k1 * Phi[pb + p]; } const pa = a * P; for (let p = 0; p < P; p++) { dn[p] += Phi[pa + p] * w1[p]; dk[p] += Phi[pa + p] * w2[p]; } yield 4 * Mc * P; }
    const Dn = new Float64Array(P); let dd = 0, dmax = 0; for (let p = 0; p < P; p++) { Dn[p] = S.g * dk[p]; dd = Math.max(dd, Math.abs(Dn[p] - D[p])); dmax = Math.max(dmax, Math.abs(Dn[p])); }
    const errN = Ns / Nsp - 1; S.dens = dn.map((v) => 2 * v); S.Ntot = 2 * Ns; S.spec = spec; S.gap = spec.length ? Math.min(...spec) : null; S.dmax = dmax; S.hist.push([S.it, S.beat, +dmax.toPrecision(5), +S.mu.toPrecision(5), +errN.toExponential(2), +dd.toExponential(2)]); if (S.hist.length > 400) S.hist.shift();
    S.conv = (Eb > 0 ? dd < tol * (S.EF || o.EF || 1) : true) && Math.abs(errN) < 5e-4; S.Mc = Mc;
    muStep(errN); for (let p = 0; p < P; p++) D[p] = 0.5 * D[p] + 0.5 * Dn[p]; }
  //   μ: a SECANT step on N(μ) from the last two iterations (bounded; the damped density-of-states step when the secant is ill-posed)
  function muStep(errN) { const pv = S._muPrev, step0 = 0.5 * errN * (S.EF || o.EF || 1) / 2; let nm = S.mu - step0; if (pv && Math.abs(errN - pv.err) > 1e-9 && Math.abs(S.mu - pv.mu) > 1e-12) { const sl = (errN - pv.err) / (S.mu - pv.mu); if (sl > 0) nm = S.mu - errN / sl; }
    const cap = 0.1 * (S.EF || o.EF || 1); nm = Math.max(S.mu - cap, Math.min(S.mu + cap, nm)); S._muPrev = { mu: S.mu, err: errN }; S.mu = nm; }
  //   the anisotropy of a field f on the disc: a smooth radial fit (least squares in r², degree 5, over r < r1) removed, the residual's cos 4θ part over r0 < r < r1,
  //   relative to the fit there (a thin lattice ring's radii correlate with θ — without the fit a steep radial profile reads as a false cos 4θ)
  S.aniso4 = (f, r0, r1) => aniso4Of(PX, PY, P, f, r0, r1);
  //   THE PUBLICATION for the real-time pair field (layer A, 2026-11-09): (i) the trap's SUPERFLUID WEIGHT J = ¼·Σ_σ Σ_k n_σ(k)·∂²ε/∂k_x² — n_σ(k) from the natural
  //   orbitals of Re ρ (each one FFT on the lattice, paced), ∂²ε the lattice second difference of the LIVE ε along x (the diamagnetic part — T = 0, gapped);
  //   the pair field's mass M_eff = N_p / J; (ii) the equation of state μ(n) by LOCAL-DENSITY INVERSION of its own profile (the trap scans the density:
  //   μ_loc(r) = μ − V(r) against n(r), ring-averaged) — what experiments read off a trapped gas. Pure; the caller publishes it (a replicated verb).
  function* publishPrep() { const Mc = S.McR, A = new Float64Array(Mc * Mc); for (let i = 0; i < Mc * Mc; i++) A[i] = S.rho[i]; for (let a = 0; a < Mc; a++) for (let b = 0; b < a; b++) { const v = 0.5 * (A[a * Mc + b] + A[b * Mc + a]); A[a * Mc + b] = A[b * Mc + a] = v; }
    const gen = symEigGen(A, Mc); let r; for (;;) { const x = gen.next(); if (x.done) { r = x.value; break; } yield x.value; }
    const nk = new Float64Array(N), e = S.eps, k1 = 2 * Math.PI / G; for (let m = 0; m < Mc; m++) { const lam = r.d[m]; if (!(lam > 1e-7)) continue; re.fill(0); im.fill(0); for (let p = 0; p < P; p++) { let v = 0; for (let a = 0; a < Mc; a++) v += r.V[a * Mc + m] * Phi[a * P + pid[p]]; re[pid[p]] = v; } fft2(re, im, G, false); for (let c = 0; c < N; c++) nk[c] += lam * (re[c] * re[c] + im[c] * im[c]) / N; yield FFTW + 2 * Mc * P; }
    let J = 0, Ns = 0; for (let ky = 0; ky < G; ky++) for (let kx = 0; kx < G; kx++) { const c = ky * G + kx, cp = ky * G + ((kx + 1) % G), cm = ky * G + ((kx + G - 1) % G), exx = (e[cp] - 2 * e[c] + e[cm]) / (k1 * k1); J += 0.25 * 2 * nk[c] * exx; Ns += nk[c]; }
    const cK = e[1] / (k1 * k1);   /* the live ε's small-k curvature along x (ε ≈ c·k²): a bare pair 2ε(K/2) has mass 1/c */
    const nb = 40, rm = Math.sqrt(Math.max(...PX.map((x, p) => x * x + PY[p] * PY[p]))), sn = new Float64Array(nb), sv = new Float64Array(nb), cn = new Float64Array(nb); for (let p = 0; p < P; p++) { const b = Math.min(nb - 1, Math.floor(Math.sqrt(PX[p] * PX[p] + PY[p] * PY[p]) / rm * nb)); sn[b] += S.dens[p]; sv[b] += Vp[p]; cn[b]++; }
    const eos = []; let nmx = 0; for (let b = 0; b < nb; b++) if (cn[b]) nmx = Math.max(nmx, sn[b] / cn[b]); for (let b = 0; b < nb; b++) if (cn[b] && sn[b] / cn[b] > 0.02 * nmx) eos.push([sn[b] / cn[b], S.mu - sv[b] / cn[b]]); eos.sort((x, y) => x[0] - y[0]);
    S.pub = { it: S.it, beat: S.beat, J, Np: Ns, cK, M: J > 0 ? Ns / J : null, s: J > 0 && cK > 0 ? (J / Ns) / cK : 1, eos, mu: S.mu, nmax: nmx }; S.pubIt = S.it; yield 1; }
  function* run() { S.phase = "seed"; Phi = new Float64Array(M * P); for (let m = 0; m < M; m++) { const v = o.seed(m, PX, PY); Phi.set(v, m * P); yield 20 * P; }
    while (!setMedium(S.beat)) yield (o.wait ? -1 : 1e6); for (let k = 0; k < (o.relax0 || 2); k++) yield* relax();
    S.mu = idealMu(); S.delta = new Float64Array(P); S.dIm = new Float64Array(P); for (let p = 0; p < P; p++) { const d = o.delta0 ? o.delta0(PX[p], PY[p]) : 0; if (Array.isArray(d)) { S.delta[p] = d[0]; S.dIm[p] = d[1]; } else S.delta[p] = d; }
    S.kappaW = o.kappa | 0; for (;;) { yield* (S.kappaW ? bdgIterC() : bdgIter()); S.it++; if (S.conv && S.it - (S.pubIt ?? -99) >= 8) { S.phase = "publish"; yield* publishPrep(); } if (S.it % trackEvery === 0) { while (!setMedium(S.beat)) yield (o.wait ? -1 : 1e6); yield* relax(); } } }
  //   ⚛F THE LIVE FORMATION (2026-11-09, user: "like the Bose condensate — no black screen computing offline; we observe the process"): o.form — nothing precomputed.
  //   (1) NOISE: the M orbitals random (a seeded generator: every peer the same); (2) THE SEA FILLS: the medium's own imaginary-time step sweeps them (its Ω read at each
  //   sweep's beat), Rayleigh–Ritz keeps them orthogonal (Pauli) — they settle into the lowest levels, shell by shell; E_F read live from the forming levels; (3) COOLING:
  //   from the beat the sea has formed, T ramps t0·E_F → t1·E_F over Q beats (beat-named); Δ starts as a tiny seeded noise — it decays above T_c and GROWS below it,
  //   its phase picked by the noise (as the condensate's); E_b, E_c and g from the live E_F. Then it stays live (the medium, the knobs).
  function* runForm() { const f = o.form; let st = (f.seed >>> 0) || 1; const rnd = () => { st = (st + 0x6D2B79F5) >>> 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    S.phase = "noise"; Phi = new Float64Array(M * P); for (let m = 0; m < M; m++) { for (let p = 0; p < P; p++) Phi[m * P + p] = (rnd() - 0.5) * Math.exp(-Vp[p]); yield 20 * P; }
    while (!setMedium(S.beat)) yield (o.wait ? -1 : 1e6); S.phase = "fill"; S.fill = 0; let prev = null;
    for (let k = 0; k < (f.fillMax || 90); k++) { if (S.EF > 0) tau = 1.5 / S.EF; else tau = 1.5 / Math.max(1e-3, o.V ? 1 : 1); yield* relax(); S.phase = "fill"; S.fill = k + 1; S.EF = S.e[Math.min(M - 1, Nsp - 1)];
      { const d = new Float64Array(P); for (let a = 0; a < Math.min(M, Nsp); a++) for (let p = 0; p < P; p++) d[p] += 2 * Phi[a * P + p] * Phi[a * P + p]; S.dens = d; S.Ntot = 2 * Math.min(M, Nsp); }
      const top = Math.min(M, Nsp + 12); let ch = 0; if (prev) for (let a = 0; a < top; a++) ch = Math.max(ch, Math.abs(S.e[a] - prev[a])); S.fillChange = prev ? ch / Math.max(1e-9, S.EF) : null; prev = S.e.slice(0, top);
      if (k % 4 === 3) while (!setMedium(S.beat)) yield (o.wait ? -1 : 1e6); if (S.fillChange != null && S.fillChange < 3e-4 && k > 6) break; }
    Eb = (f.ebF || 0) * S.EF; Ec = (f.ecF || 2) * S.EF + 2 * Eb; tau = 1 / Ec; S.g = gOf(); S.Ec = Ec; S.Eb = Eb; S.coolStart = S.beat; S.params = { Nsp, Eb, T };
    const Tof = () => { if (S.ramp) { const r = S.ramp, u = Math.max(0, Math.min(1, (S.beat - r.b0) / Math.max(1, r.Q))); return r.T0 + (r.T1 - r.T0) * u; } const c = f.cool || { t0: 0.6, t1: 0, Q: 1500 }, u = Math.max(0, Math.min(1, (S.beat - S.coolStart) / Math.max(1, c.Q))); return S.EF * (c.t0 + (c.t1 - c.t0) * u); };
    T = Tof(); S.mu = idealMu(); S.delta = new Float64Array(P); S.dIm = new Float64Array(P); for (let p = 0; p < P; p++) S.delta[p] = 1e-3 * S.EF * (rnd() - 0.5) * Math.exp(-Vp[p] / Math.max(1e-6, S.EF));   /* (the seed: a tiny noise — the instability decides) */
    //   THE LOOP CLOSED (2026-11-09, user: "meta-circular in fermion forming"): o.ext(beat) → the living pair field's (P2's) fluid vortices [[x, y, s], …] in force at this
    //   beat (published, beat-stamped, by the acting peer). The fermions' Δ takes the PHASE they imply, θ(x) = Σ s_v·atan2(y − y_v, x − x_v); its AMPLITUDE stays their
    //   own (self-consistent: the cores empty themselves, the core states appear) — the complex BdG while a vortex is there, the real one when none. One order parameter
    //   split by scale: the field carries the phase (flows, vortices), the fermions the gap and the quasi-particles; and they feed the field its stiffness and pressure
    const phaseIn = () => { const vx = o.ext ? o.ext(S.beat) : null; const D = S.delta, Di = S.dIm;
      if (!vx || !vx.length) { if (S.extV) { for (let p = 0; p < P; p++) { D[p] = Math.hypot(D[p], Di[p]); Di[p] = 0; } S.extV = null; S.kappaW = 0; } return false; }
      let net = 0; for (const v of vx) net += v[2]; for (let p = 0; p < P; p++) { let th = 0; for (const v of vx) th += v[2] * Math.atan2(PY[p] - v[1], PX[p] - v[0]); const a = Math.hypot(D[p], Di[p]); D[p] = a * Math.cos(th); Di[p] = a * Math.sin(th); }
      S.extV = vx; S.kappaW = net; return true; };
    S.kappaW = 0; for (;;) { T = Tof(); S.Tnow = T; S.phase = "cool"; if (phaseIn()) yield* bdgIterC(); else yield* bdgIter(); S.it++; if (S.conv && S.beat - S.coolStart >= ((f.cool && f.cool.Q) || 1500) && S.it - (S.pubIt ?? -99) >= 8) { S.phase = "publish"; yield* publishPrep(); } if (S.it % trackEvery === 0) { while (!setMedium(S.beat)) yield (o.wait ? -1 : 1e6); yield* relax(); } } }   /* (once the ramp is over and converged it PUBLISHES as ⑧ does — μ(n), the stiffness: the caller hands the pairs over to the living pair field) */
  const R = o.form ? runForm() : run(); let carry = 0;
  //   step(budget, beat): run until `budget` work units have been handed out (the remainder carried, so the work done by a beat is a function of the beats alone)
  S.step = (budget, beat) => { S.beat = beat; let w = carry; try { while (w < budget) { const x = R.next(); if (x.done) break; if (x.value === -1) { w = budget; carry = 0; return S; } w += x.value || 0; } } catch (e) { S.err = String(e && e.stack || e); } carry = w - budget; return S; };   /* (−1: WAIT — the GPU's reads in flight: this beat's work ends here; the caller holds the next beat until S.gpuReady()) */
  return S;
}

//   ⚛F THE PAIRS' TWO CUTS (2026-11-09; the app's P2 / P1 — moved here, pure, so a worker computes them too): the anomalous density κ(x, y) = Σ_ab φ_a(x) κ_ab φ_b(y)
//   IS the pairs' condensate (Yang's ODLRO, N₀ = Σ_ab |κ_ab|²). vc: the CENTRE OF MASS ψ(R) ∝ |Δ(R)| (= g·κ(R, R)) ring-averaged about (G−1)/2, normed on the G×G grid
//   to N₀; vr: ONE PAIR's INSIDE φ(r) = κ(c, c + r), c the site G/2 (the phase at r = 0 removed, the sign kept), normed to the condensed fraction N₀/(N/2); xi its size.
//   Samples every dr; L a live BdG state (delta, dIm, kap, kapI, Phi, McR, P, PX, PY, Ntot).
export function pairCuts(L, G, dr = 0.5) { if (!L || !L.delta || !L.kap || !L.Phi || !(L.McR > 0)) return null;
  const P = L.P, Mc = L.McR, kr = L.kap, ki = L.kapI, Phi = L.Phi; let N0 = 0; for (let j = 0; j < Mc * Mc; j++) N0 += kr[j] * kr[j] + (ki ? ki[j] * ki[j] : 0);
  const radial = (val, ox, oy, signed) => { let rm = 0; const rr = new Float64Array(P); for (let p = 0; p < P; p++) { rr[p] = Math.hypot(L.PX[p] - ox, L.PY[p] - oy); rm = Math.max(rm, rr[p]); } const nb = Math.ceil(rm / dr) + 2, sm = new Float64Array(nb), cn = new Float64Array(nb);
    for (let p = 0; p < P; p++) { const b = Math.round(rr[p] / dr); sm[b] += signed ? val[p] : Math.abs(val[p]); cn[b]++; } const v = new Array(nb).fill(0); let last = -1; for (let b = 0; b < nb; b++) if (cn[b]) { v[b] = sm[b] / cn[b]; for (let q = last + 1; q < b; q++) v[q] = last < 0 ? v[b] : v[last] + (v[b] - v[last]) * (q - last) / (b - last); last = b; } v[nb - 1] = 0; return v; };
  const gridNorm = (v, c0) => { let t = 0; for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { const r = Math.hypot(x - c0, y - c0) / dr, j = Math.floor(r); const a = j >= v.length - 1 ? 0 : v[j] * (1 - (r - j)) + v[j + 1] * (r - j); t += a * a; } return t; };
  const Dm = new Float64Array(P); for (let p = 0; p < P; p++) Dm[p] = Math.hypot(L.delta[p], L.dIm ? L.dIm[p] : 0);
  let vc = radial(Dm, 0, 0, false); const sc = gridNorm(vc, (G - 1) / 2); vc = vc.map((a) => sc > 0 ? a * Math.sqrt(N0 / sc) : 0);
  let pc = 0, bd = Infinity; for (let p = 0; p < P; p++) { const d = (L.PX[p] - 0.5) ** 2 + (L.PY[p] - 0.5) ** 2; if (d < bd) { bd = d; pc = p; } }
  const wr = new Float64Array(Mc), wi = new Float64Array(Mc); for (let a = 0; a < Mc; a++) { const f = Phi[a * P + pc]; if (!f) continue; for (let b = 0; b < Mc; b++) { wr[b] += f * kr[a * Mc + b]; if (ki) wi[b] += f * ki[a * Mc + b]; } }
  const fr = new Float64Array(P), fi = new Float64Array(P); for (let b = 0; b < Mc; b++) { const x = wr[b], y = wi[b]; if (!x && !y) continue; const o = b * P; for (let p = 0; p < P; p++) { fr[p] += x * Phi[o + p]; fi[p] += y * Phi[o + p]; } }
  const t0 = Math.atan2(fi[pc], fr[pc]), c = Math.cos(t0), sn = Math.sin(t0), fs = new Float64Array(P); let m2 = 0, r2 = 0; for (let p = 0; p < P; p++) { fs[p] = fr[p] * c + fi[p] * sn; const w = fr[p] * fr[p] + fi[p] * fi[p]; m2 += w; r2 += w * ((L.PX[p] - 0.5) ** 2 + (L.PY[p] - 0.5) ** 2); }
  const fc = Math.min(1, N0 / Math.max(1e-9, (L.Ntot || 0) / 2)); let vr = radial(fs, 0.5, 0.5, true); const sr = gridNorm(vr, G / 2); vr = vr.map((a) => sr > 0 ? a * Math.sqrt(fc / sr) : 0);
  return { it: L.it, N0, xi: m2 > 0 ? Math.sqrt(r2 / m2) : 0, vc, vr, kappaW: L.kappaW | 0, dr }; }

//   ⚛F PER-MODE FERMIONS (2026-11-10, user: "the native one with scale, without matrices" — step 1 of the dual ladder): the LOCAL-DENSITY BdG. Where V and Δ vary
//   slowly the fermions are locally the uniform gas, whose BdG is DIAGONAL in k — every mode its own BCS factors (u_k, v_k), no matrix: the fermionic twin of the
//   medium's per-mode phase. At each site, μ_loc = μ − V(x): the gap 1/g = (1/N)Σ_k tanh(E/2T)/(2E) over the modes ε_k + V < E_c (the reference's cutoff), n = (1/N)
//   Σ_k [1 − (ξ/E)·tanh(E/2T)] (both spins; unpaired modes beyond the cutoff: 1 − tanh(ξ/2T)), ξ = ε_k + V − μ; the global μ so that Σ n = 2N. eps: the medium's OWN
//   per-mode ε table (anisotropy and all — binned into a density of states); g, E_c, T, N, V(x): the reference's. Pure; the cost is independent of N and of any matrix
export function ldaBdg({ eps, Ec, Eb, g, T = 0, Vp, Nsp, nb = 1500, nv = 160, fast = false }) {
  const N = eps.length; let emax = 0; for (let c = 0; c < N; c++) emax = Math.max(emax, eps[c]); const h = emax / nb || 1, cnt = new Float64Array(nb), eb = new Float64Array(nb);
  for (let c = 0; c < N; c++) { const b = Math.min(nb - 1, Math.max(0, Math.floor(eps[c] / h))); cnt[b]++; eb[b] += eps[c]; } for (let b = 0; b < nb; b++) eb[b] = cnt[b] ? eb[b] / cnt[b] : (b + 0.5) * h;
  let s0 = 0; for (let b = 0; b < nb; b++) if (eb[b] < Ec) s0 += cnt[b] / (2 * eb[b] + Eb); const ig = g > 0 ? 1 / g : s0 / N;
  const th = (x) => (T > 0 ? Math.tanh(x / (2 * T)) : x > 0 ? 1 : x < 0 ? -1 : 0);
  const gapAt = (ml, ecl) => { const F = (D) => { let s = 0; for (let b = 0; b < nb; b++) { if (!cnt[b] || eb[b] >= ecl) continue; const x = eb[b] - ml, E = Math.sqrt(x * x + D * D); s += cnt[b] * (E > 0 ? th(E) / (2 * E) : 1 / (4 * Math.max(T, 1e-300))); } return s / N - ig; };
    if (!(F(1e-10) > 0)) return 0; let a = 1e-10, bb = 1; while (F(bb) > 0 && bb < 1e6) bb *= 2; for (let t = 0; t < 46; t++) { const m = 0.5 * (a + bb); if (F(m) > 0) a = m; else bb = m; } return 0.5 * (a + bb); };
  const nAt = (ml, ecl, D) => { let s = 0; for (let b = 0; b < nb; b++) { if (!cnt[b]) continue; const x = eb[b] - ml; if (eb[b] < ecl) { const E = Math.sqrt(x * x + D * D); s += cnt[b] * (1 - (E > 0 ? (x / E) * th(E) : 0)); } else s += cnt[b] * (1 - th(x)); } return s / N; };
  let vmax = 0; for (let p = 0; p < Vp.length; p++) vmax = Math.max(vmax, Vp[p]); const vs = Array.from({ length: nv + 1 }, (_, j) => vmax * j / nv);
  const solve = (mu) => { const Dv = vs.map((V) => gapAt(mu - V, Ec - V)), nV = vs.map((V, j) => nAt(mu - V, Ec - V, Dv[j])), at = (arr, V) => { const x = vmax > 0 ? V / vmax * nv : 0, j = Math.min(nv - 1, Math.floor(x)), t = x - j; return arr[j] * (1 - t) + arr[j + 1] * t; };
    const D = new Float64Array(Vp.length), n = new Float64Array(Vp.length); let Nt = 0; for (let p = 0; p < Vp.length; p++) { D[p] = at(Dv, Vp[p]); n[p] = at(nV, Vp[p]); Nt += n[p]; } return { D, n, Nt }; };
  let lo = -Eb - 20 * (T + 1e-3) - 1, hi = Math.max(1, Ec); for (let t = 0; t < 12 && solve(hi).Nt < 2 * Nsp; t++) hi *= 2;
  //   (fast: the same root by regula falsi, Illinois — N(μ) is monotone: ~8 evaluations for the bisection's 32, the root the same to 1e-8·N; the live field's knobs)
  if (fast) { let flo = solve(lo).Nt - 2 * Nsp, fhi = solve(hi).Nt - 2 * Nsp, side = 0; for (let t = 0; t < 60 && fhi > flo && hi - lo > 1e-10 * (Math.abs(lo) + Math.abs(hi) + 1); t++) { const m = (lo * fhi - hi * flo) / (fhi - flo), fm = solve(m).Nt - 2 * Nsp; if (Math.abs(fm) < 1e-8 * 2 * Nsp) { lo = hi = m; break; }
      if (fm < 0) { lo = m; flo = fm; if (side < 0) fhi *= 0.5; side = -1; } else { hi = m; fhi = fm; if (side > 0) flo *= 0.5; side = 1; } } }
  else for (let t = 0; t < 32; t++) { const m = 0.5 * (lo + hi); if (solve(m).Nt < 2 * Nsp) lo = m; else hi = m; }
  const mu = 0.5 * (lo + hi), r = solve(mu); return { mu, D: r.D, n: r.n, N: r.Nt, g: 1 / ig }; }

//   ⚛F THE DUAL LADDER, RUNG 2 — THE FIELD (2026-11-10): Δ(x) the Ginzburg–Landau field whose every coefficient is the per-mode BdG's — the Euler–Lagrange equation of
//   Ω[Δ] = ∫ f_loc(|Δ|; μ − V, T) + K|∇Δ|²:   Δ·[1/g − χ(|Δ|)] − ∇·(K∇Δ) = 0,  χ = (1/N)Σ_k tanh(E/2T)/(2E) over the modes ε_k + V < E_c (rung 1's local gap equation),
//   K = J/(2|Δ|²) from the per-mode PHASE stiffness J = (1/8)(1/N)Σ_k |∇_kε|²(Δ²/E²)[tanh(E/2T)/E − sech²(E/2T)/(2T)] (a twist of Δ = |Δ|e^{iφ} costs K|Δ|²(∇φ)² = (J/2)(∇φ)²;
//   the amplitude's stiffness taken equal — exact in GL, an approximation at T = 0, declared); at T = 0 K ∝ 1/Δ² — the coherence length growing toward a normal edge: the
//   HEALING and the proximity tail rung 1 lacks. −∇² the medium's own pair kinetic L(k) = 4ε(k/2)/c (c its small-k curvature). Solved by imaginary-time gradient flow,
//   semi-implicit in k (the mean K implicit); χ, n, J tabulated over (V, |Δ|) from the medium's per-mode ε (its DOS and |∇ε|² per bin); μ held at N (secant). Pure.
//   (+ vortices [[x, y, s], …] in disc coordinates: Δ = A·e^{iθ}, θ = Σ s·atan2 — the amplitude A then feels the CENTRIFUGAL term K·A·|∇θ|², the core where it empties; muFixed: μ held)
export function glBdg({ eps, Ec, Eb, g, T = 0, Vp, pid, G, fft2, Nsp, D0 = null, mu0 = null, nb = 1200, nv = 100, nd = 72, iters = 300, outer = 5, vortices = null, muFixed = false }) {
  const N = G * G, P = Vp.length; let emax = 0; for (let c = 0; c < N; c++) emax = Math.max(emax, eps[c]); const h = emax / nb || 1, cnt = new Float64Array(nb), eb = new Float64Array(nb), gv = new Float64Array(nb), dk = 2 * Math.PI / G;
  for (let ky = 0; ky < G; ky++) for (let kx = 0; kx < G; kx++) { const c = ky * G + kx, e = eps[c], b = Math.min(nb - 1, Math.max(0, Math.floor(e / h))), ex = (eps[ky * G + (kx + 1) % G] - eps[ky * G + (kx + G - 1) % G]) / (2 * dk), ey = (eps[((ky + 1) % G) * G + kx] - eps[((ky + G - 1) % G) * G + kx]) / (2 * dk);
    cnt[b]++; eb[b] += e; gv[b] += ex * ex + ey * ey; } for (let b = 0; b < nb; b++) { if (cnt[b]) { eb[b] /= cnt[b]; gv[b] /= cnt[b]; } else eb[b] = (b + 0.5) * h; }
  const ig = 1 / g, th = (x) => (T > 0 ? Math.tanh(x / (2 * T)) : x > 0 ? 1 : x < 0 ? -1 : 0), sech2 = (x) => { if (!(T > 0)) return 0; const c = Math.cosh(Math.min(350, x / (2 * T))); return 1 / (c * c); };
  const local = (ml, ecl, D) => { let chi = 0, n = 0, J = 0; for (let b = 0; b < nb; b++) { if (!cnt[b]) continue; const x = eb[b] - ml; if (eb[b] < ecl) { const E = Math.sqrt(x * x + D * D) || 1e-300, t = th(E); chi += cnt[b] * t / (2 * E); n += cnt[b] * (1 - (x / E) * t); J += cnt[b] * gv[b] * (D * D / (E * E)) * (t / E - (T > 0 ? sech2(E) / (2 * T) : 0)) / 8; } else n += cnt[b] * (1 - th(x)); } return [chi / N, n / N, Math.max(0, J / N)]; };
  let vmax = 0; for (let p = 0; p < P; p++) vmax = Math.max(vmax, Vp[p]);
  //   the medium's own −∇² for the pair: L(k) = 2ε_pair-curvature-normed — 4ε(k/2)/c, ε at half momenta bilinear between the lattice's modes
  const c1 = eps[1] / (dk * dk), Lk = new Float64Array(N), Ei = (x, y) => { const x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0, at = (a, b) => eps[(((b % G) + G) % G) * G + (((a % G) + G) % G)]; return (1 - tx) * (1 - ty) * at(x0, y0) + tx * (1 - ty) * at(x0 + 1, y0) + (1 - tx) * ty * at(x0, y0 + 1) + tx * ty * at(x0 + 1, y0 + 1); };
  for (let ky = 0; ky < G; ky++) for (let kx = 0; kx < G; kx++) { const a = kx < G / 2 ? kx : kx - G, b = ky < G / 2 ? ky : ky - G; Lk[ky * G + kx] = c1 > 0 ? 4 * Ei(a / 2, b / 2) / c1 : 0; }
  const re = new Float64Array(N), im = new Float64Array(N), Lap = (f) => { re.set(f); im.fill(0); fft2(re, im, G, false); for (let c = 0; c < N; c++) { re[c] *= Lk[c]; im[c] *= Lk[c]; } fft2(re, im, G, true); return Float64Array.from(re); };
  const Vg = new Float64Array(N).fill(-1); for (let p = 0; p < P; p++) Vg[pid[p]] = Vp[p];
  const c0g = (G - 1) / 2, th2 = new Float64Array(N), thG = new Float64Array(N), pin0 = new Uint8Array(N);   /* (a vortex ON a site: there Δ = 0 — a 90° turn multiplies it by i) */ if (vortices && vortices.length) for (let c = 0; c < N; c++) { const X = (c % G) - c0g, Y = ((c / G) | 0) - c0g; let gx = 0, gy = 0, t = 0; for (const v of vortices) { const dx = X - v[0], dy = Y - v[1], r2 = dx * dx + dy * dy + 0.25; gx += -v[2] * dy / r2; gy += v[2] * dx / r2; t += v[2] * Math.atan2(dy, dx); } th2[c] = gx * gx + gy * gy; thG[c] = t; for (const v of vortices) if (Math.hypot(X - v[0], Y - v[1]) < 0.5) pin0[c] = 1; }   /* (|∇θ|² of the imposed winding — the centrifugal cost; regularized at the cell's scale, r² + ¼: a core ON a site is the lattice's) */
  //   the tables at μ: χ, n, J over (V, |Δ|)
  let Dtop = 0; if (D0) for (let p = 0; p < P; p++) Dtop = Math.max(Dtop, Math.abs(D0[p])); Dtop = Math.max(Dtop * 1.5, 1e-3);
  const tabs = (mu) => { const t = { chi: new Float64Array((nv + 1) * (nd + 1)), n: new Float64Array((nv + 1) * (nd + 1)), J: new Float64Array((nv + 1) * (nd + 1)) }; for (let i = 0; i <= nv; i++) { const V = vmax * i / nv; for (let j = 0; j <= nd; j++) { const [a, b, c] = local(mu - V, Ec - V, Dtop * j / nd); t.chi[i * (nd + 1) + j] = a; t.n[i * (nd + 1) + j] = b; t.J[i * (nd + 1) + j] = c; } } return t; };
  const look = (tab, V, D) => { const x = Math.min(nv, Math.max(0, V / (vmax || 1) * nv)), y = Math.min(nd, Math.max(0, Math.abs(D) / Dtop * nd)), i = Math.min(nv - 1, Math.floor(x)), j = Math.min(nd - 1, Math.floor(y)), u = x - i, w = y - j, k = (a, b) => tab[a * (nd + 1) + b];
    return (1 - u) * (1 - w) * k(i, j) + u * (1 - w) * k(i + 1, j) + (1 - u) * w * k(i, j + 1) + u * w * k(i + 1, j + 1); };
  const Dfl = 0.03 * Dtop;
  const relax = (mu, Dg) => { const t = tabs(mu); let res = 0, it = 0; const Kg = new Float64Array(N);
    for (it = 0; it < iters; it++) { let Kbar = 0, nK = 0; for (let c = 0; c < N; c++) { if (Vg[c] < 0) { Kg[c] = 0; Dg[c] = 0; continue; } const d = Math.max(Dfl, Math.abs(Dg[c]), Dk[c]);   /* (K of the LOCAL uniform state — the surrounding fluid's coherence length, not the depressed core's: a vortex's core would blow K = J/2Δ² up ~1000×) */ Kg[c] = look(t.J, Vg[c], d) / (2 * d * d); Kbar += Kg[c]; nK++; } Kbar /= Math.max(1, nK);
      const LD = Lap(Dg), KD = new Float64Array(N); for (let c = 0; c < N; c++) KD[c] = Kg[c] * Dg[c]; const LKD = Lap(KD), LK = Lap(Kg), A = new Float64Array(N); let dsMax = 0;
      res = 0; for (let c = 0; c < N; c++) { if (Vg[c] < 0) continue; const R = Dg[c] * (ig - look(t.chi, Vg[c], Dg[c])) + 0.5 * (Kg[c] * LD[c] + LKD[c] - Dg[c] * LK[c]); res = Math.max(res, Math.abs(R)); A[c] = R - Kbar * LD[c]; }
      const ds = 0.4 * g; re.set(Dg); for (let c = 0; c < N; c++) re[c] -= ds * A[c]; im.fill(0); fft2(re, im, G, false); for (let c = 0; c < N; c++) { const f = 1 / (1 + ds * Kbar * Lk[c]); re[c] *= f; im[c] *= f; } fft2(re, im, G, true);
      let dd = 0; for (let c = 0; c < N; c++) { const v = Vg[c] < 0 || pin0[c] ? 0 : Math.max(0, re[c]) / (1 + ds * Kg[c] * th2[c]);   /* (the centrifugal K·A·|∇θ|² implicit, site by site: stiff at the core) */ dd = Math.max(dd, Math.abs(v - Dg[c])); Dg[c] = v; } if (dd < 1e-7 * Dtop && it > 20) break; }
    let Nt = 0; const n = new Float64Array(P); for (let p = 0; p < P; p++) { n[p] = look(t.n, Vp[p], Dg[pid[p]]); Nt += n[p]; } return { Nt, n, res, it }; };
  const Dg = new Float64Array(N), Dk = new Float64Array(N); if (D0) for (let p = 0; p < P; p++) { Dg[pid[p]] = Math.abs(D0[p]); Dk[pid[p]] = Math.abs(D0[p]); }
  let mu = mu0 ?? 0, r = relax(mu, Dg), m0 = mu, e0 = r.Nt - 2 * Nsp, m1 = mu + 0.02 * (Math.abs(mu) + 0.1), r1;
  for (let k = 0; k < (muFixed ? 0 : outer); k++) { r1 = relax(m1, Dg); const e1 = r1.Nt - 2 * Nsp; if (Math.abs(e1) < 1e-4 * 2 * Nsp) { mu = m1; r = r1; break; } const m2 = Math.abs(e1 - e0) > 1e-12 ? m1 - e1 * (m1 - m0) / (e1 - e0) : m1; m0 = m1; e0 = e1; m1 = m2; mu = m1; r = r1; }
  r = relax(mu, Dg); const D = new Float64Array(P), Di = new Float64Array(P); for (let p = 0; p < P; p++) { const a = Dg[pid[p]], t = thG[pid[p]]; D[p] = vortices && vortices.length ? a * Math.cos(t) : a; Di[p] = vortices && vortices.length ? a * Math.sin(t) : 0; } return { mu, D, Di, A: Float64Array.from(pid, (c) => Dg[c]), n: r.n, N: r.Nt, res: r.res, it: r.it }; }

//   ⚛F THE DUAL LADDER, RUNG 4 — A SHEAF CELL (2026-11-10): where the field (rung 2) fails — a vortex's core, whose bound states no field can hold — an EXACT BdG on a small
//   disc of the lattice's sites around it: the medium's OWN real-space kinetic (its per-mode ε transformed back: the kernel t(x − y) with the IFS rings, not a nearest-neighbour
//   hop) + V − μ; Δ self-consistent in the CORE (r < Rc), PINNED to the field's Δ in the BUFFER (Rc ≤ r < Rb) — the overlap where the local section agrees with the global one
//   (the gluing); g from the same E_b over the whole band; the complex Hermitian eigensolver (hermEigGen), resumable — the caller paces it. Returns the core's Δ, the spectrum, the
//   low states' core weights (r < rw about the cell's centre). The cell's own walls box the extended states (their levels are the cell's); the core states are bound — the honest part
export function* cellBdgGen({ eps, G, fft2, Vg, Dr, Di, cx, cy, Rc = 4, Rb = 10, rw = 4, mu, Eb, Ec, gRef, T = 0, iters = 8, mix = 0.6 }) {
  //   (like the reference, locally — MEASURED 2026-11-10: pairing the whole band with a full-band g gave Δ ≈ 0.8 against the live 0.5; the reference's E_c ≈ 2.4 E_F is close
  //   enough to μ that the gap depends on it: so the cell's own levels of h below the SAME E_c, the SAME g, the BdG in their span)
  const N = G * G, c0 = (G - 1) / 2, kr = Float64Array.from(eps), ki = new Float64Array(N); let mean = 0; for (let c = 0; c < N; c++) mean += eps[c]; mean /= N; fft2(kr, ki, G, true); const sc = Math.abs(kr[0]) > 1e-300 ? mean / kr[0] : 1; for (let c = 0; c < N; c++) kr[c] *= sc;   /* (the kernel t(d) = (1/N)Σ_k ε_k e^{ik·d}) */
  const sx = [], sy = [], sc0 = [], core = [], wcore = [];
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { const X = x - c0 - cx, Y = y - c0 - cy, r = Math.hypot(X, Y), c = y * G + x; if (r < Rb && Vg[c] >= 0) { sx.push(x); sy.push(y); sc0.push(c); core.push(r < Rc); wcore.push(r < rw); } }
  const Pc = sx.length, h = new Float64Array(Pc * Pc); for (let i = 0; i < Pc; i++) for (let j = 0; j < Pc; j++) { const d = ((((sy[i] - sy[j]) % G) + G) % G) * G + ((((sx[i] - sx[j]) % G) + G) % G); h[i * Pc + j] = kr[d] + (i === j ? Vg[sc0[i]] : 0); } yield 2 * Pc * Pc;
  const gh = symEigGen(h, Pc); let rh; for (;;) { const x = gh.next(); if (x.done) { rh = x.value; break; } yield x.value; }
  let Mc = 0; while (Mc < Pc && rh.d[Mc] < Ec) Mc++; const phi = new Float64Array(Mc * Pc); for (let a = 0; a < Mc; a++) for (let i = 0; i < Pc; i++) phi[a * Pc + i] = rh.V[i * Pc + a];   /* (the cell's levels below E_c) */
  const g = gRef, dr = Float64Array.from(sc0, (c) => Dr[c]), di = Float64Array.from(sc0, (c) => Di ? Di[c] : 0), th = (E) => (T > 0 ? Math.tanh(E / (2 * T)) : 1), out = { Pc, Mc, g, hist: [] }, n = 2 * Mc;
  for (let it = 0; it < iters; it++) { const Hr = new Float64Array(n * n), Hi = new Float64Array(n * n);
    for (let a = 0; a < Mc; a++) { for (let b = 0; b <= a; b++) { let sr = 0, si = 0; for (let i = 0; i < Pc; i++) { const w = phi[a * Pc + i] * phi[b * Pc + i]; sr += w * dr[i]; si += w * di[i]; } Hr[a * n + Mc + b] = sr; Hi[a * n + Mc + b] = si; Hr[b * n + Mc + a] = sr; Hi[b * n + Mc + a] = si; Hr[(Mc + b) * n + a] = sr; Hi[(Mc + b) * n + a] = -si; Hr[(Mc + a) * n + b] = sr; Hi[(Mc + a) * n + b] = -si; }
      Hr[a * n + a] = rh.d[a] - mu; Hr[(Mc + a) * n + Mc + a] = -(rh.d[a] - mu); } yield 2 * Mc * Mc * Pc / 8;
    const ge = hermEigGen(Hr, Hi, n); let r; for (;;) { const x = ge.next(); if (x.done) { r = x.value; break; } yield x.value; }
    const kR = new Float64Array(Pc), kI = new Float64Array(Pc), low = [], spec = [], ur = new Float64Array(Pc), ui = new Float64Array(Pc), vr = new Float64Array(Pc), vi = new Float64Array(Pc);
    for (let m = 0; m < n; m++) { const E = r.d[m]; if (E <= 0) continue; const t = th(E); spec.push(E); ur.fill(0); ui.fill(0); vr.fill(0); vi.fill(0);
      for (let a = 0; a < Mc; a++) { const Ua = r.Vr[a * n + m], Ub = r.Vi[a * n + m], Va = r.Vr[(Mc + a) * n + m], Vb = r.Vi[(Mc + a) * n + m], o2 = a * Pc; if (!Ua && !Ub && !Va && !Vb) continue; for (let i = 0; i < Pc; i++) { const f = phi[o2 + i]; ur[i] += Ua * f; ui[i] += Ub * f; vr[i] += Va * f; vi[i] += Vb * f; } }
      let wc = 0; for (let i = 0; i < Pc; i++) { kR[i] += t * (ur[i] * vr[i] + ui[i] * vi[i]); kI[i] += t * (ui[i] * vr[i] - ur[i] * vi[i]); if (wcore[i]) wc += ur[i] * ur[i] + ui[i] * ui[i] + vr[i] * vr[i] + vi[i] * vi[i]; }
      low.push([E, wc]); yield 4 * Mc * Pc; }
    let dd = 0; for (let i = 0; i < Pc; i++) if (core[i]) { const nr = g * kR[i], ni = g * kI[i]; dd = Math.max(dd, Math.hypot(nr - dr[i], ni - di[i])); dr[i] = mix * nr + (1 - mix) * dr[i]; di[i] = mix * ni + (1 - mix) * di[i]; }
    low.sort((a, b) => a[0] - b[0]); out.hist.push(dd); out.low = low.slice(0, 12); out.spec = spec.sort((a, b) => a - b); }
  out.sites = { x: sx, y: sy, core }; out.dr = dr; out.di = di; return out; }

//   ⚛F THE DUAL LADDER, RUNG 3 — RAYS (2026-11-10): the vortex core's bound states SEMICLASSICALLY — quasi-particles on straight trajectories through the core at impact
//   parameter b (angular momentum L = k_F·b), Andreev-reflected by the phase jump: E(L) = −(L/k_F)·∫₀^∞ (Δ(r)/r) e^{−2K(r)} dr / ∫₀^∞ e^{−2K(r)} dr, K(r) = (1/v_F)∫₀^r Δ — the
//   Kramer–Pesch / CdGM ray formula; the lowest state at |L| = 1/2. k_F and v_F the MEDIUM's own at μ (its angle-averaged ε(k): ε(k_F) = μ, v_F = ε′(k_F)); Δ(r) the field's (rung 2).
//   Valid for k_F·ξ ≫ 1 (returned, to judge). Pure
export function rayCore({ epsR, kMax, mu, Dr }) { const nk = 2000; let kF = null; for (let i = 1; i <= nk; i++) { const k = kMax * i / nk; if (epsR(k) >= mu) { kF = k; break; } } if (!kF) return null;
  const d = kMax / nk, vF = (epsR(Math.min(kMax, kF + d)) - epsR(Math.max(0, kF - d))) / (2 * d); if (!(vF > 0)) return null; const nr = Dr.length, dr = Dr.dr || 0.5;
  let K = 0, num = 0, den = 0; for (let j = 0; j < nr - 1; j++) { const r = (j + 0.5) * dr, D = 0.5 * (Dr[j] + Dr[j + 1]); K += D * dr / vF; const w = Math.exp(-2 * K); num += (D / r) * w * dr; den += w * dr; }
  const slope = den > 0 ? num / den : 0, E0 = slope / (2 * kF); let Dinf = 0; for (const v of Dr) Dinf = Math.max(Dinf, v); return { kF, vF, E0, slope, xi: Dinf > 0 ? vF / Dinf : null, kFxi: Dinf > 0 ? kF * vF / Dinf : null }; }

//   ⚛F THE PER-MODE TABLES (2026-11-10 — the rungs' shared ground, pure): from the medium's OWN per-mode ε (binned: its DOS and its |∇_kε|² per bin) at μ, T, the
//   cutoff E_c (ε + V < E_c), g: over (V, |Δ|) the pair susceptibility χ, the density n (both spins), the phase stiffness J. look(tab, V, D) bilinear
export function perModeTables({ eps, G, Ec, g, T = 0, mu, vmax, Dtop, nb = 800, nv = 80, nd = 64 }) {
  const N = G * G; let emax = 0; for (let c = 0; c < N; c++) emax = Math.max(emax, eps[c]); const h = emax / nb || 1, cnt = new Float64Array(nb), eb = new Float64Array(nb), gv = new Float64Array(nb), dk = 2 * Math.PI / G;
  for (let ky = 0; ky < G; ky++) for (let kx = 0; kx < G; kx++) { const c = ky * G + kx, e = eps[c], b = Math.min(nb - 1, Math.max(0, Math.floor(e / h))), ex = (eps[ky * G + (kx + 1) % G] - eps[ky * G + (kx + G - 1) % G]) / (2 * dk), ey = (eps[((ky + 1) % G) * G + kx] - eps[((ky + G - 1) % G) * G + kx]) / (2 * dk); cnt[b]++; eb[b] += e; gv[b] += ex * ex + ey * ey; }
  for (let b = 0; b < nb; b++) { if (cnt[b]) { eb[b] /= cnt[b]; gv[b] /= cnt[b]; } else eb[b] = (b + 0.5) * h; }
  const th = (x) => (T > 0 ? Math.tanh(x / (2 * T)) : x > 0 ? 1 : x < 0 ? -1 : 0), sech2 = (x) => { if (!(T > 0)) return 0; const c = Math.cosh(Math.min(350, x / (2 * T))); return 1 / (c * c); };
  const local = (ml, ecl, D) => { let chi = 0, n = 0, J = 0; for (let b = 0; b < nb; b++) { if (!cnt[b]) continue; const x = eb[b] - ml; if (eb[b] < ecl) { const E = Math.sqrt(x * x + D * D) || 1e-300, t = th(E); chi += cnt[b] * t / (2 * E); n += cnt[b] * (1 - (x / E) * t); J += cnt[b] * gv[b] * (D * D / (E * E)) * (t / E - (T > 0 ? sech2(E) / (2 * T) : 0)) / 8; } else n += cnt[b] * (1 - th(x)); } return [chi / N, n / N, Math.max(0, J / N)]; };
  const chi = new Float64Array((nv + 1) * (nd + 1)), n = new Float64Array((nv + 1) * (nd + 1)), J = new Float64Array((nv + 1) * (nd + 1));
  for (let i = 0; i <= nv; i++) { const V = vmax * i / nv; for (let j = 0; j <= nd; j++) { const [a, b, c] = local(mu - V, Ec - V, Dtop * j / nd); chi[i * (nd + 1) + j] = a; n[i * (nd + 1) + j] = b; J[i * (nd + 1) + j] = c; } }
  const look = (tab, V, D) => { const x = Math.min(nv, Math.max(0, V / (vmax || 1) * nv)), y = Math.min(nd, Math.max(0, Math.abs(D) / Dtop * nd)), i = Math.min(nv - 1, Math.floor(x)), j = Math.min(nd - 1, Math.floor(y)), u = x - i, w = y - j, k = (a, b) => tab[a * (nd + 1) + b];
    return (1 - u) * (1 - w) * k(i, j) + u * (1 - w) * k(i + 1, j) + (1 - u) * w * k(i, j + 1) + u * w * k(i + 1, j + 1); };
  //   the local uniform gap at V (rung 1's): the root of 1/g = χ(V, Δ) on the table
  const gapAt = (V) => { const ig = 1 / g; if (!(look(chi, V, 1e-9 * Dtop) > ig)) return 0; let a = 0, b = Dtop; for (let t = 0; t < 40; t++) { const m = 0.5 * (a + b); if (look(chi, V, m) > ig) a = m; else b = m; } return 0.5 * (a + b); };
  return { chi, n, J, look, gapAt, vmax, Dtop, nv, nd, mu, T }; }

//   ⚛F RUNG 2 ON THE MEDIUM's GPU — the field's tables (2026-11-10, pure): the GL of rung 2 rewritten for φ = √K·Δ — K|∇Δ|² = |∇φ|² + U_K φ², U_K = |∇ln K|²/4 + ½∇²ln K
//   (exact for smooth K; |φ|² = KΔ² = J/2, half the local superfluid stiffness) — so the kinetic is the medium's OWN pair operator L(k) = 4ε(k/2)/c with ONE coefficient, the rest
//   LOCAL: w(r, |φ|) = U_K(r) + (1/K(r))·(1/g − χ(|φ|/√K(r); V(r))) — the fixed point of e^{−γL} · e^{−γw} is rung 2's equation (−∇² + w)φ = 0. K(r) of the LOCAL uniform
//   state (rung 1's gap at V(r)); the bowl round: everything a function of r. Returns Lk (G×G), the LUT w (nr × nd), the r-index of every cell, φmax, and Δ(φ, r)
export function glField({ eps, G, Ec, g, T = 0, mu, V0, R, Rs, nr = 96, nd = 64, Dref = 0 }) {
  const N = G * G, c0 = (G - 1) / 2, dk = 2 * Math.PI / G, vmax = V0, Vr = (r) => V0 * Math.min(1, (r * r) / (R * R));
  //   the medium's pair kinetic
  const c1 = eps[1] / (dk * dk), Lk = new Float32Array(N), Ei = (x, y) => { const x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0, at = (a, b) => eps[(((b % G) + G) % G) * G + (((a % G) + G) % G)]; return (1 - tx) * (1 - ty) * at(x0, y0) + tx * (1 - ty) * at(x0 + 1, y0) + (1 - tx) * ty * at(x0, y0 + 1) + tx * ty * at(x0 + 1, y0 + 1); };
  for (let ky = 0; ky < G; ky++) for (let kx = 0; kx < G; kx++) { const a = kx < G / 2 ? kx : kx - G, b = ky < G / 2 ? ky : ky - G; Lk[ky * G + kx] = c1 > 0 ? 4 * Ei(a / 2, b / 2) / c1 : 0; }
  //   Dtop from the centre's uniform gap
  //   (T > 0 — 2026-11-10, the field LIVE in T: as T → T_c the local gap → 0 and K = J/(2Δ²) would be read at Δ → 0, below the table's resolution — MEASURED: above T_c K came
  //   out ~1e3, φmax 1e-15. K is the fluid's stiffness per Δ², finite at T_c (the GL limit): read at Δ* = max(Δ_loc, 0.2·Δ_ref), Δ_ref the T = 0 gap at the centre (the caller's
  //   — the scale that does not vanish); the table and φmax span it. At T = 0 nothing changes: Δ_ref is not used)
  const dref = T > 0 ? Math.max(0, +Dref || 0) : 0;
  const pre = perModeTables({ eps, G, Ec, g, T, mu, vmax, Dtop: 4 * Math.max(1e-3, Math.abs(mu), dref) + 1, nv: 8, nd: 64 }), D0c = pre.gapAt(0), Dtop = Math.max(1e-3, 1.6 * D0c, 0.4 * dref);
  const t = perModeTables({ eps, G, Ec, g, T, mu, vmax, Dtop }), dr = Rs / (nr - 1), rr = Array.from({ length: nr }, (_, i) => i * dr);
  const Dk = rr.map((r) => t.gapAt(Vr(r))), Dfl = 0.2 * Math.max(...Dk, 1e-9, dref), Kr = rr.map((r, i) => { const d = Math.max(Dfl, Dk[i]), J = t.look(t.J, Vr(r), d); return J / (2 * d * d); });   /* (K of the fluid THERE: near the edge the healing tail, not the vanishing uniform gap — Δ* = max(Δ_loc, 0.2·Δ_max); MEASURED 2026-11-10: with 0.03 K jumped orders over a few sites, U_K spiked, the relaxation ran away) */
  const Kmax = Math.max(...Kr, 1e-30), Kf = Kr.map((k) => Math.max(k, 1e-3 * Kmax)), lnK0 = Kf.map(Math.log), sg = Math.max(1, 1 / dr), lnK = lnK0.map((_, i) => { let a = 0, w = 0; for (let j = Math.max(0, i - 3 * Math.ceil(sg)); j <= Math.min(nr - 1, i + 3 * Math.ceil(sg)); j++) { const q = Math.exp(-0.5 * ((j - i) / sg) ** 2); a += q * lnK0[j]; w += q; } return a / w; }),   /* (ln K smoothed over ~a site: the transform is exact for SMOOTH K — MEASURED 2026-11-10: unsmoothed, U_K reached −50 near the edge, rows never saturated, the field ran away) */ UK = rr.map((r, i) => { const i0 = Math.max(1, Math.min(nr - 2, i)), d1 = (lnK[i0 + 1] - lnK[i0 - 1]) / (2 * dr), d2 = (lnK[i0 + 1] - 2 * lnK[i0] + lnK[i0 - 1]) / (dr * dr); return 0.25 * d1 * d1 + 0.5 * (d2 + (r > 0 ? d1 / r : d2)); });
  const phiMax = 1.5 * Math.sqrt(Math.max(...Kr.map((k, i) => k * Dk[i] * Dk[i]), Kr[0] * (0.1 * dref) ** 2, 1e-30)), lut = new Float32Array(nr * nd), ig = 1 / g, wCap = 50;
  let ramped = 0; for (let i = 0; i < nr; i++) { const V = Vr(rr[i]), K = Kf[i], sK = Math.sqrt(K); for (let j = 0; j < nd; j++) { const ph = phiMax * j / (nd - 1), D = ph / sK; let w = UK[i] + (ig - t.look(t.chi, V, D)) / K; if (!(Kr[i] > 1e-6 * Kmax)) w = wCap; lut[i * nd + j] = Math.max(-wCap, Math.min(wCap, w)); }
    if (!(lut[i * nd + nd - 1] > 0)) { ramped++; const w0 = lut[i * nd + nd - 1]; for (let j = Math.floor(0.75 * nd); j < nd; j++) { const u = (j - 0.75 * nd) / (0.25 * nd); lut[i * nd + j] = Math.max(lut[i * nd + j], w0 + u * u * (Math.abs(w0) + 1)); } } }   /* (a row that would not saturate by φmax gets a ramp past 3/4 of it — beyond the physical range; counted) */
  const idx = new Float32Array(N); for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { const r = Math.hypot(x - c0, y - c0); idx[y * G + x] = r >= Rs ? nr - 1 : r / dr; }
  const kAt = (r) => { const i = Math.min(nr - 1, Math.max(0, r / dr)), i0 = Math.min(nr - 2, Math.floor(i)), u = i - i0; return Kf[i0] * (1 - u) + Kf[i0 + 1] * u; };
  return { Lk, lut, idx, nr, nd, phiMax, dr, ramped, UKmin: Math.min(...UK), UKmax: Math.max(...UK), Kr: Float64Array.from(Kf), Dk: Float64Array.from(Dk), D0c, Dtop, tables: t, c1, kAt, Vr, Rs,
    deltaOf: (phi, r) => { const i = Math.min(nr - 1, Math.max(0, r / dr)), i0 = Math.min(nr - 2, Math.floor(i)), u = i - i0, K = Kf[i0] * (1 - u) + Kf[i0 + 1] * u; return phi / Math.sqrt(K); } }; }

//   ⚛F THE NATIVE FIELD's INPUTS (2026-11-10 — pure: every peer computes them from the medium's per-mode ε and the knobs' entry, nothing sent): the bowl's disc (r < R_s = R + 4),
//   E_F by the medium's own state count (the level under which N states per spin fit: Σ_sites #{ε_k < E − V(x)}/G²), E_b = (E_b/E_F)·E_F, E_c = lec·E_F + 2E_b, g from E_b over
//   the modes below E_c, T = (T/E_F)·E_F, μ from the per-mode solution (rung 1, ldaBdg — the fast root) at T. ref: a previous result at the SAME N, E_b, R, V₀ (its T = 0 part
//   reused: E_F, E_b, E_c, g, the T = 0 gap at the centre Δ_ref — the field's scale that does not vanish at T_c)
export function nativeInputs({ eps, G, Nsp, ebF, tF = 0, R, V0, lec = 2, sorted = null, ref = null }) {
  const N = G * G, c0 = (G - 1) / 2, Rs = Math.min(G / 2 - 2, R + 4), vp = []; for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { const X = x - c0, Y = y - c0; if (X * X + Y * Y < Rs * Rs) vp.push(V0 * Math.min(1, (X * X + Y * Y) / (R * R))); }
  const Vp = Float64Array.from(vp); let z = ref;
  if (!z) { const ep = sorted || Float64Array.from(eps).sort(), below = (E) => { let lo = 0, hi = N; while (lo < hi) { const m = (lo + hi) >> 1; if (ep[m] < E) lo = m + 1; else hi = m; } return lo; }, count = (E) => { let t = 0; for (let p = 0; p < Vp.length; p++) if (E > Vp[p]) t += below(E - Vp[p]); return t / N; };
    let a = 0, b = ep[N - 1] + V0; for (let t = 0; t < 50; t++) { const m = 0.5 * (a + b); if (count(m) < Nsp) a = m; else b = m; } const EF = 0.5 * (a + b), Eb = ebF * EF, Ec = lec * EF + 2 * Eb; let s0 = 0; for (let c = 0; c < N; c++) if (eps[c] < Ec) s0 += 1 / (2 * eps[c] + Eb);
    const g = N / s0, l0 = ldaBdg({ eps, Ec, Eb, g, T: 0, Vp, Nsp, fast: true }); let Dref = 0; for (let p = 0; p < l0.D.length; p++) Dref = Math.max(Dref, l0.D[p]); z = { EF, Eb, Ec, g, mu0: l0.mu, Dref }; }
  const T = Math.max(0, +tF || 0) * z.EF, mu = T > 0 ? ldaBdg({ eps, Ec: z.Ec, Eb: z.Eb, g: z.g, T, Vp, Nsp, fast: true }).mu : z.mu0;
  return { EF: z.EF, Eb: z.Eb, Ec: z.Ec, g: z.g, mu0: z.mu0, Dref: z.Dref, T, mu, R, V0, Rs, Nsp, ebF, tF: Math.max(0, +tF || 0) }; }

//   ⚛F THE FERMIONS IN PHASE SPACE, PER MODE (2026-11-10 — the dual ladder's instrument; pure): where the fermions are locally the uniform gas, their Wigner functions are
//   FORMULAS — at a site with V, |Δ|: per spin n_k = ½(1 − (ξ/E)·tanh(E/2T)), the pairs' κ_k = (|Δ|/2E)·tanh(E/2T), ξ = ε_k + V − μ, E = √(ξ² + |Δ|²) (modes with ε + V ≥ E_c
//   unpaired: n = ½(1 − tanh(ξ/2T)), κ = 0) — on the medium's OWN ε(k_x, k_y) (its anisotropy and rings, no angle average). perModeWigner: along sites j (Vx[j], Dx[j]) the
//   k_y-MARGINALS W_ρ(x, k_x) = (1/G)Σ_{k_y} n, W_κ(x, k_x) = (1/G)Σ_{k_y} κ at the lattice's own k_x = 2πa/G, a = −ka … ka (what a row's lag transform of ρ(x + s, x − s)
//   measures — the orbital picture's F view, like for like), + the k_y = 0 SLICE (sl: the sharp Fermi surface no row transform can show). No orbitals, no matrix: any N
export function perModeWigner({ eps, G, Ec, mu, T = 0, Vx, Dx, ka }) {
  const nx = Vx.length, nk = 2 * ka + 1, n = new Float64Array(nx * nk), kap = new Float64Array(nx * nk), sl = new Float64Array(nx * nk), th = (x) => (T > 0 ? Math.tanh(x / (2 * T)) : x > 0 ? 1 : x < 0 ? -1 : 0);
  for (let j = 0; j < nx; j++) { const V = Vx[j], D = Math.abs(Dx[j]), D2 = D * D; for (let a = -ka; a <= ka; a++) { const kx = ((a % G) + G) % G; let sn = 0, sk = 0;
      for (let b = 0; b < G; b++) { const e = eps[b * G + kx], x = e + V - mu; let nn, kk = 0; if (e + V < Ec) { const E = Math.sqrt(x * x + D2); if (E > 0) { const t = th(E); nn = 0.5 * (1 - (x / E) * t); kk = D * t / (2 * E); } else nn = 0.5; } else nn = 0.5 * (1 - th(x)); sn += nn; sk += kk; if (b === 0) sl[j * nk + a + ka] = nn; }
      n[j * nk + a + ka] = sn / G; kap[j * nk + a + ka] = sk / G; } }
  return { n, kap, sl, nx, nk, ka }; }
//   perModeCond: the CONDENSED pairs per site n₀ = (1/N)Σ_k κ_k², κ_k = (|Δ|/2E)·tanh(E/2T) (Yang's order — the macroscopic eigenvalue of the two-body density matrix, per
//   mode: no κ matrix), and the pairs' density n/2 beside it; over sites j (Vx[j], Dx[j]); the medium's ε binned
export function perModeCond({ eps, Ec, mu, T = 0, Vx, Dx, nb = 1200 }) {
  const N = eps.length; let emax = 0; for (let c = 0; c < N; c++) emax = Math.max(emax, eps[c]); const h = emax / nb || 1, cnt = new Float64Array(nb), eb = new Float64Array(nb);
  for (let c = 0; c < N; c++) { const b = Math.min(nb - 1, Math.max(0, Math.floor(eps[c] / h))); cnt[b]++; eb[b] += eps[c]; } for (let b = 0; b < nb; b++) eb[b] = cnt[b] ? eb[b] / cnt[b] : (b + 0.5) * h;
  const th = (x) => (T > 0 ? Math.tanh(x / (2 * T)) : 1), n0 = new Float64Array(Vx.length);
  for (let j = 0; j < Vx.length; j++) { const V = Vx[j], D = Math.abs(Dx[j]); if (!(D > 0)) continue; let s0 = 0; for (let b = 0; b < nb; b++) { if (!cnt[b] || eb[b] + V >= Ec) continue; const x = eb[b] + V - mu, E = Math.sqrt(x * x + D * D), k = D * th(E) / (2 * E); s0 += cnt[b] * k * k; } n0[j] = s0 / N; }
  return n0; }
//   perModeLdos: the LOCAL spectrum N(x, E) = (1/N)Σ_k [u_k²·δ(E − E_k) + v_k²·δ(E + E_k)] per spin (u² = ½(1 + ξ/E), v² = ½(1 − ξ/E); unpaired modes: δ(E − ξ)), E from μ, binned
//   over [−Emax, Emax] in nE bins (×nE/2Emax: a density) — what a tunnelling tip or RF reads at x: the gap 2|Δ(x)| open at μ, closing toward the edge. The medium's ε binned (its DOS)
export function perModeLdos({ eps, Ec, mu, Vx, Dx, Emax, nE = 96, nb = 1200 }) {
  const N = eps.length; let emax = 0; for (let c = 0; c < N; c++) emax = Math.max(emax, eps[c]); const h = emax / nb || 1, cnt = new Float64Array(nb), eb = new Float64Array(nb);
  for (let c = 0; c < N; c++) { const b = Math.min(nb - 1, Math.max(0, Math.floor(eps[c] / h))); cnt[b]++; eb[b] += eps[c]; } for (let b = 0; b < nb; b++) eb[b] = cnt[b] ? eb[b] / cnt[b] : (b + 0.5) * h;
  const nx = Vx.length, a = new Float64Array(nx * nE), w = nE / (2 * Emax), put = (j, E, v) => { const q = (E + Emax) * w - 0.5, q0 = Math.floor(q), u = q - q0; if (q0 >= 0 && q0 < nE) a[j * nE + q0] += v * (1 - u); if (q0 + 1 >= 0 && q0 + 1 < nE) a[j * nE + q0 + 1] += v * u; };
  for (let j = 0; j < nx; j++) { const V = Vx[j], D = Math.abs(Dx[j]); for (let b = 0; b < nb; b++) { if (!cnt[b]) continue; const x = eb[b] + V - mu, c = cnt[b] / N * w; if (eb[b] + V < Ec && D > 0) { const E = Math.sqrt(x * x + D * D); put(j, E, c * 0.5 * (1 + x / E)); put(j, -E, c * 0.5 * (1 - x / E)); } else put(j, x, c); } }
  return { a, nx, nE, Emax }; }

//   THE WORK A BEAT (the app's pacing rule — one place, deterministic: a function of the solver's own state): forming 3e7 until its first publication (the ramp over,
//   converged), then 5e6; the live BdG 2e7 (complex 3e7) until converged, then 5e6
export function liveBudget(L) { return L.form ? (L.pubIt != null ? 5e6 : 3e7) : L.conv ? 5e6 : (L.kappaW ? 3e7 : 2e7); }

//   ⚛F LAYER B — REAL-TIME QUASI-PARTICLES (2026-11-09, user: "is there any chance to bring it to realtime like all in medium?"): time-dependent BdG (TDHFB) in a WINDOW
//   of the live orbitals — the Mw nearest μ — on the medium's clock: the generalized density matrix R (2Mw × 2Mw, complex Hermitian) evolves as i dR/dt = [H(R), R],
//   H = [[e − μ, D], [D†, −(e − μ)]], D_ab(t) = Σ_x φ_a φ_b Δ(x, t), Δ(x, t) = g′·(κ_deep(x) + Σ_ab φ_a φ_b κ_ab(t)), κ_ab = −R₁₂[b, a]; the deep sea (outside the
//   window) held at the live BdG's equilibrium (κ_deep chosen so Δ(t = 0) is the live Δ exactly — no quench: stationary). Crank–Nicolson (exactly unitary): one or more
//   steps per beat of the beat's proper time. A quench g → g′ (E_b → E_b′) at t = 0 rings Δ — the Higgs (amplitude) mode at ≈ 2Δ. Pure, deterministic.
export function makeTdhfb(o) {
  const L = o.live, Phi = L.Phi, P = L.P, e = L.e, mu = o.mu ?? L.mu, McA = L.McR, g0 = L.g, g1 = o.g1 ?? g0, dtS = o.dt, nSub = o.nSub || 2;
  const idx = Array.from({ length: McA }, (_, a) => a).sort((a, b) => Math.abs(e[a] - mu) - Math.abs(e[b] - mu)).slice(0, Math.min(o.Mw || 44, McA)).sort((a, b) => a - b), Mw = idx.length, n = 2 * Mw;
  const ph = new Float64Array(Mw * P); for (let a = 0; a < Mw; a++) for (let p = 0; p < P; p++) ph[a * P + p] = Phi[idx[a] * P + p];
  const Dr0 = Float64Array.from(L.delta), Di0 = L.dIm ? Float64Array.from(L.dIm) : new Float64Array(P);
  //   complex helpers on n × n row-major (re, im)
  const cmat = () => ({ r: new Float64Array(n * n), i: new Float64Array(n * n) });
  const buildH = (Dr, Di) => { const H = cmat(); for (let a = 0; a < Mw; a++) { H.r[a * n + a] = e[idx[a]] - mu; H.r[(Mw + a) * n + Mw + a] = -(e[idx[a]] - mu); const pa = a * P;
      for (let b = 0; b <= a; b++) { const pb = b * P; let sr = 0, si = 0; for (let p = 0; p < P; p++) { const w = ph[pa + p] * ph[pb + p]; sr += w * Dr[p]; si += w * Di[p]; }
        for (const [x, y] of [[a, b], [b, a]]) { H.r[x * n + Mw + y] = sr; H.i[x * n + Mw + y] = si; H.r[(Mw + y) * n + x] = sr; H.i[(Mw + y) * n + x] = -si; } } } return H; };
  //   R₀: the projector on H's negative-energy vectors (the window's ground state at the live Δ) — via the real embedding (each level twice → halve)
  const H0 = buildH(Dr0, Di0), n2 = 2 * n, E = new Float64Array(n2 * n2); for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) { const r = H0.r[x * n + y], im = H0.i[x * n + y]; E[x * n2 + y] = r; E[(x + n) * n2 + y + n] = r; E[(x + n) * n2 + y] = im; E[x * n2 + y + n] = -im; }
  const ev = symEig(E, n2), R = cmat(); for (let m = 0; m < n2; m++) { if (ev.d[m] >= 0) continue; for (let x = 0; x < n; x++) { const xr = ev.V[x * n2 + m], xi = ev.V[(x + n) * n2 + m]; for (let y = 0; y < n; y++) { const yr = ev.V[y * n2 + m], yi = ev.V[(y + n) * n2 + m]; R.r[x * n + y] += 0.5 * (xr * yr + xi * yi); R.i[x * n + y] += 0.5 * (xi * yr - xr * yi); } } }
  const kapW = (Rm) => { const kr = new Float64Array(P), ki = new Float64Array(P); for (let a = 0; a < Mw; a++) { const pa = a * P; for (let b = 0; b < Mw; b++) { const q = b * n + Mw + a, cr = -Rm.r[q], ci = -Rm.i[q], pb = b * P; for (let p = 0; p < P; p++) { const w = ph[pa + p] * ph[pb + p]; kr[p] += w * cr; ki[p] += w * ci; } } } return [kr, ki]; };
  const [k0r, k0i] = kapW(R), kdr = new Float64Array(P), kdi = new Float64Array(P); for (let p = 0; p < P; p++) { kdr[p] = Dr0[p] / g0 - k0r[p]; kdi[p] = Di0[p] / g0 - k0i[p]; }   /* κ_deep: Δ(0) = the live Δ exactly */
  const S = { Mw, idx, t: 0, steps: 0, R, ser: [], g0, g1, delta: Dr0, dIm: Di0, P, PX: L.PX, PY: L.PY };
  const deltaOf = (Rm) => { const [kr, ki] = kapW(Rm), Dr = new Float64Array(P), Di = new Float64Array(P); for (let p = 0; p < P; p++) { Dr[p] = g1 * (kdr[p] + kr[p]); Di[p] = g1 * (kdi[p] + ki[p]); } return [Dr, Di]; };
  //   complex dense: C = A·B ; X = A⁻¹·B (Gaussian elimination with partial pivoting)
  const mul = (A, B, conjB = false, transB = false) => { const C = cmat(); for (let x = 0; x < n; x++) for (let k = 0; k < n; k++) { const ar = A.r[x * n + k], ai = A.i[x * n + k]; if (!ar && !ai) continue; for (let y = 0; y < n; y++) { const q = transB ? y * n + k : k * n + y, br = B.r[q], bi = conjB ? -B.i[q] : B.i[q]; C.r[x * n + y] += ar * br - ai * bi; C.i[x * n + y] += ar * bi + ai * br; } } return C; };
  const solve = (A, B) => { const a = { r: Float64Array.from(A.r), i: Float64Array.from(A.i) }, b = { r: Float64Array.from(B.r), i: Float64Array.from(B.i) };
    for (let c = 0; c < n; c++) { let pv = c, best = -1; for (let r = c; r < n; r++) { const m = a.r[r * n + c] ** 2 + a.i[r * n + c] ** 2; if (m > best) { best = m; pv = r; } } if (pv !== c) for (const M of [a, b]) for (const f of ["r", "i"]) for (let y = 0; y < n; y++) { const t = M[f][c * n + y]; M[f][c * n + y] = M[f][pv * n + y]; M[f][pv * n + y] = t; }
      const dr = a.r[c * n + c], di = a.i[c * n + c], dd = dr * dr + di * di; for (let r = c + 1; r < n; r++) { const xr = a.r[r * n + c], xi = a.i[r * n + c]; if (!xr && !xi) continue; const fr = (xr * dr + xi * di) / dd, fi = (xi * dr - xr * di) / dd;
        for (let y = c; y < n; y++) { const ur = a.r[c * n + y], ui = a.i[c * n + y]; a.r[r * n + y] -= fr * ur - fi * ui; a.i[r * n + y] -= fr * ui + fi * ur; } for (let y = 0; y < n; y++) { const ur = b.r[c * n + y], ui = b.i[c * n + y]; b.r[r * n + y] -= fr * ur - fi * ui; b.i[r * n + y] -= fr * ui + fi * ur; } } }
    for (let c = n - 1; c >= 0; c--) { const dr = a.r[c * n + c], di = a.i[c * n + c], dd = dr * dr + di * di; for (let y = 0; y < n; y++) { let sr = b.r[c * n + y], si = b.i[c * n + y]; for (let k = c + 1; k < n; k++) { const ar = a.r[c * n + k], ai = a.i[c * n + k], xr = b.r[k * n + y], xi = b.i[k * n + y]; sr -= ar * xr - ai * xi; si -= ar * xi + ai * xr; } b.r[c * n + y] = (sr * dr + si * di) / dd; b.i[c * n + y] = (si * dr - sr * di) / dd; } } return b; };
  //   one Crank–Nicolson step: U = (1 + iH dt/2)⁻¹ (1 − iH dt/2), R ← U R U† (H from the midpoint estimate: a predictor with R(t), a corrector with ½(R(t) + R̃))
  const cnU = (H, dt) => { const Ap = cmat(), Am = cmat(); for (let q = 0; q < n * n; q++) { Ap.r[q] = -H.i[q] * dt / 2; Ap.i[q] = H.r[q] * dt / 2; Am.r[q] = H.i[q] * dt / 2; Am.i[q] = -H.r[q] * dt / 2; } for (let x = 0; x < n; x++) { Ap.r[x * n + x] += 1; Am.r[x * n + x] += 1; } return solve(Ap, Am); };
  const evolve = (Rm, U) => mul(mul(U, Rm), U, true, true);
  S.step = () => { const dt = dtS / nSub; for (let k = 0; k < nSub; k++) { const [Dr, Di] = deltaOf(S.R), U1 = cnU(buildH(Dr, Di), dt), Rp = evolve(S.R, U1), Rm = cmat(); for (let q = 0; q < n * n; q++) { Rm.r[q] = 0.5 * (S.R.r[q] + Rp.r[q]); Rm.i[q] = 0.5 * (S.R.i[q] + Rp.i[q]); }
      const [Dr2, Di2] = deltaOf(Rm); S.R = evolve(S.R, cnU(buildH(Dr2, Di2), dt)); S.t += dt; S.steps++; }
    const [Dr, Di] = deltaOf(S.R); S.delta = Dr; S.dIm = Di; let dc = 0, nc = 0, dm = 0; for (let p = 0; p < P; p++) { const m = Math.hypot(Dr[p], Di[p]); dm = Math.max(dm, m); if (L.PX[p] ** 2 + L.PY[p] ** 2 < 1) { dc += m; nc++; } }
    let tr = 0; for (let x = 0; x < n; x++) tr += S.R.r[x * n + x]; S.ser.push([S.t, dc / Math.max(1, nc), dm, tr]); if (S.ser.length > 4000) S.ser.shift(); return S; };
  return S;
}

//   ⚛F MAJORANA ZERO MODES IN A SEEDED VORTEX–ANTIVORTEX DIPOLE (2026-11-21, pure): SPINLESS fermions on the medium's OWN band, paired in the ODD channel the band
//   itself defines — Δ(k) = Δ₀·d(k), d(k) = (v_x + i·v_y)/v_F with v = ∇_k ε the medium's group velocity (its anisotropy, its IFS-ring shape; d odd because ε is even):
//   a p+ip gap with no textbook (k_x + i k_y)/k_F. The pair field Δ(x) = Δ₀·tanh(r₁/x_c)·tanh(r₂/x_c)·e^{iθ}, θ the dipole's phase made PERIODIC on the torus by the
//   Jacobi theta ratio ϑ₁(w − w₁)/ϑ₁(w − w₂) (τ = i) and the uniform counter-flow exp(−2i(w₁ − w₂)·Im w/π) — winding +1 at core 1, −1 at core 2, single-valued.
//   The basis: the plane waves of a Gs-cell torus of the SAME lattice (k on the medium's own grid when Gs divides it: ε sampled exactly) below μ + W (Wd: and above μ − Wd — a Fermi shell). In it
//   D_ab = ½·Δ̃(k_a + k_b)·(d(k_a) − d(k_b)) (antisymmetric: Pauli), Δ̃ the pair field's Fourier coefficient; H = [[ξ, D], [D†, −ξ]] on (c_k, c_k†), so C = τ_x·K maps E → −E.
//   The two lowest levels ±ε₀ are ONE fermion made of two Majoranas: γ_θ = e^{iθ}ψ + e^{−iθ}Cψ is its own conjugate for every θ; θ chosen to put γ_a on core 1, γ_b = θ + π/2.
//   wave 's' — the reference: spin-singlet on (c_k↑, c_k↓†), D_ab = Δ̃(k_a + k_b): the vortex cores' CdGM levels, no zero mode. Also the uniform gap's CHERN number over the
//   medium's whole zone (Fukui–Hatsugai links): μ above the band's bottom ε(0) = 0 → |C| = 1 (weak pairing, a Majorana per odd vortex), below → 0 (strong, trivial)
//   Pure-JS in-place 2D FFT (fast radix-2 Cooley-Tukey for power-of-2 Gs; exact separable DFT fallback otherwise).
//   Convention: inv=false -> sum_x f(x) exp(-2*pi*i*k*x/Gs); inv=true -> (1/Gs^2) sum_k F(k) exp(+2*pi*i*k*x/Gs).
const _dftCache = new Map();
const _fft2d = (re, im, Gs, inv = false) => {
  const isPow2 = Gs > 0 && (Gs & (Gs - 1)) === 0;
  const sgn = inv ? 1 : -1;
  if (isPow2) {
    const fft1d = (r, i, off, stride) => {
      for (let a = 1, b = 0; a < Gs; a++) {
        let bit = Gs >> 1;
        for (; b & bit; bit >>= 1) b ^= bit;
        b ^= bit;
        if (a < b) {
          const ia = off + a * stride, ib = off + b * stride;
          let t = r[ia]; r[ia] = r[ib]; r[ib] = t;
          t = i[ia]; i[ia] = i[ib]; i[ib] = t;
        }
      }
      for (let len = 2; len <= Gs; len <<= 1) {
        const ang = sgn * 2 * Math.PI / len, wr0 = Math.cos(ang), wi0 = Math.sin(ang), half = len >> 1;
        for (let a = 0; a < Gs; a += len) {
          let wr = 1, wi = 0;
          for (let j = 0; j < half; j++) {
            const p = off + (a + j) * stride, q = off + (a + j + half) * stride;
            const vr = r[q] * wr - i[q] * wi, vi = r[q] * wi + i[q] * wr;
            r[q] = r[p] - vr; i[q] = i[p] - vi;
            r[p] += vr; i[p] += vi;
            const nw = wr * wr0 - wi * wi0; wi = wr * wi0 + wi * wr0; wr = nw;
          }
        }
      }
    };
    for (let y = 0; y < Gs; y++) fft1d(re, im, y * Gs, 1);
    for (let x = 0; x < Gs; x++) fft1d(re, im, x, Gs);
  } else {
    let tab = _dftCache.get(Gs);
    if (!tab) {
      const TP = 2 * Math.PI;
      tab = {
        cs: Float64Array.from({ length: Gs }, (_, j) => Math.cos(TP * j / Gs)),
        sn: Float64Array.from({ length: Gs }, (_, j) => Math.sin(TP * j / Gs)),
        tr: new Float64Array(Gs * Gs),
        ti: new Float64Array(Gs * Gs),
      };
      _dftCache.set(Gs, tab);
    }
    const { cs, sn, tr, ti } = tab;
    for (let y = 0; y < Gs; y++) for (let m = 0; m < Gs; m++) {
      let sr = 0, si = 0;
      for (let x = 0; x < Gs; x++) { const j = (m * x) % Gs, a = re[y * Gs + x], b = im[y * Gs + x], s = sgn * sn[j]; sr += a * cs[j] - b * s; si += a * s + b * cs[j]; }
      tr[y * Gs + m] = sr; ti[y * Gs + m] = si;
    }
    for (let m = 0; m < Gs; m++) for (let n = 0; n < Gs; n++) {
      let sr = 0, si = 0;
      for (let y = 0; y < Gs; y++) { const j = (n * y) % Gs, a = tr[y * Gs + m], b = ti[y * Gs + m], s = sgn * sn[j]; sr += a * cs[j] - b * s; si += a * s + b * cs[j]; }
      re[n * Gs + m] = sr; im[n * Gs + m] = si;
    }
  }
  if (inv) { const sc = 1 / (Gs * Gs); for (let c = 0; c < Gs * Gs; c++) { re[c] *= sc; im[c] *= sc; } }
};

const _majSetup = ({ E, Gm, Gs = null, mu = 0.5, D0 = 0.15, xc = null, W = null, Wd = null, wave = "p", rw = null, dTab = null, d = 12, Vtrap = null }) => {
  if (!Gs) { Gs = Gm; while (Gs > 40 && Gs % 2 === 0) Gs >>= 1; } const sMul = Gm / Gs, N = Gs * Gs, TP = 2 * Math.PI, sgn = (m, n) => ((m % n) + n) % n;
  const Em = (mx, my) => E[sgn(my, Gm) * Gm + sgn(mx, Gm)], hk = TP / Gm;
  const vel = (mx, my) => [(Em(mx + 1, my) - Em(mx - 1, my)) / (2 * hk), (Em(mx, my + 1) - Em(mx, my - 1)) / (2 * hk)];   /* (the band's own slope, one table spacing) */
  let vs = 0, ks = 0, ws = 0; const sh = Math.max(0.02 * Math.abs(mu), 1e-3); for (let my = -Gm / 2; my < Gm / 2; my++) for (let mx = -Gm / 2; mx < Gm / 2; mx++) { const e = Em(mx, my); if (Math.abs(e - mu) > sh) continue; const [vx, vy] = vel(mx, my); vs += Math.hypot(vx, vy); ks += hk * Math.hypot(mx, my); ws++; }
  const vF = ws ? vs / ws : (() => { let best = Infinity, b = null; for (let mx = 0; mx < Gm / 2; mx++) { const e = Em(mx, 0); if (Math.abs(e - Math.abs(mu)) < best) { best = Math.abs(e - Math.abs(mu)); b = mx; } } return Math.hypot(...vel(b, 0)); })(), kF = ws ? ks / ws : null;
  const dOf = (mx, my) => { if (wave === "s") return [1, 0]; if (dTab) return dTab(mx * hk, my * hk); const [vx, vy] = vel(mx, my); return [vx / vF, vy / vF]; };
  const xi = vF / D0; xc = xc ?? xi; rw = rw ?? Math.max(2, xi); W = W ?? Math.max(Math.abs(mu), 6 * D0);
  const c0 = Gs / 2, cx = c0 + 0.5, cy = c0 + 0.5, mi = (a) => a - Gs * Math.round(a / Gs), q = Math.exp(-Math.PI);
  const th1 = (wr, wi) => { let sr = 0, si = 0; for (let n = 0; n < 8; n++) { const a = (2 * n + 1) * wr, b = (2 * n + 1) * wi, c = (n % 2 ? -2 : 2) * Math.pow(q, (n + 0.5) ** 2); sr += c * Math.sin(a) * Math.cosh(b); si += c * Math.cos(a) * Math.sinh(b); } return [sr, si]; };
  const pos = (dd, phi) => [[cx - (dd / 2) * Math.cos(phi), cy - (dd / 2) * Math.sin(phi)], [cx + (dd / 2) * Math.cos(phi), cy + (dd / 2) * Math.sin(phi)]];
  const pairField = (dd, phi) => { const Dr = new Float64Array(N), Di = new Float64Array(N); if (!(dd > 0)) { Dr.fill(D0); return [Dr, Di]; } const [[x1, y1], [x2, y2]] = pos(dd, phi), w1r = Math.PI * (x1 - cx) / Gs, w1i = Math.PI * (y1 - cy) / Gs, w2r = Math.PI * (x2 - cx) / Gs, w2i = Math.PI * (y2 - cy) / Gs;
    for (let y = 0; y < Gs; y++) for (let x = 0; x < Gs; x++) { const c = y * Gs + x, r1 = Math.hypot(mi(x - x1), mi(y - y1)), r2 = Math.hypot(mi(x - x2), mi(y - y2)), A = D0 * Math.tanh(r1 / xc) * Math.tanh(r2 / xc), wr = Math.PI * mi(x - cx) / Gs, wi = Math.PI * mi(y - cy) / Gs;
      const [ar, ai] = th1(wr - w1r, wi - w1i), [br, bi] = th1(wr - w2r, wi - w2i), ph = Math.atan2(ai * br - ar * bi, ar * br + ai * bi) - 2 * (w1r - w2r) * wi / Math.PI; Dr[c] = A * Math.cos(ph); Di[c] = A * Math.sin(ph); } return [Dr, Di]; };
  const pairFine = (dd, phi, Gf) => { const sc = Gs / Gf, out = new Float32Array(2 * Gf * Gf); const [[x1, y1], [x2, y2]] = pos(dd, phi), w1r = Math.PI * (x1 - cx) / Gs, w1i = Math.PI * (y1 - cy) / Gs, w2r = Math.PI * (x2 - cx) / Gs, w2i = Math.PI * (y2 - cy) / Gs;
    for (let y = 0; y < Gf; y++) for (let x = 0; x < Gf; x++) { const X = x * sc, Y = y * sc, c = y * Gf + x; if (!(dd > 0)) { out[2 * c] = D0; continue; } const r1 = Math.hypot(mi(X - x1), mi(Y - y1)), r2 = Math.hypot(mi(X - x2), mi(Y - y2)), A = D0 * Math.tanh(r1 / xc) * Math.tanh(r2 / xc), wr = Math.PI * mi(X - cx) / Gs, wi = Math.PI * mi(Y - cy) / Gs;
      const [ar, ai] = th1(wr - w1r, wi - w1i), [br, bi] = th1(wr - w2r, wi - w2i), ph = Math.atan2(ai * br - ar * bi, ar * br + ai * bi) - 2 * (w1r - w2r) * wi / Math.PI; out[2 * c] = A * Math.cos(ph); out[2 * c + 1] = A * Math.sin(ph); } return out; };
  const pairFieldCores = (cores) => { const Dr = new Float64Array(N), Di = new Float64Array(N); if (!cores || !cores.length) { Dr.fill(D0); return [Dr, Di]; }
    const nc = cores.length, xs = new Float64Array(nc), ys = new Float64Array(nc), wrs = new Float64Array(nc), wis = new Float64Array(nc), ss = new Int8Array(nc); let swr = 0;
    for (let a = 0; a < nc; a++) { xs[a] = cores[a][0]; ys[a] = cores[a][1]; ss[a] = cores[a][2] >= 0 ? 1 : -1; wrs[a] = Math.PI * (xs[a] - cx) / Gs; wis[a] = Math.PI * (ys[a] - cy) / Gs; swr += ss[a] * wrs[a]; }
    for (let y = 0; y < Gs; y++) for (let x = 0; x < Gs; x++) { const c = y * Gs + x, wr = Math.PI * mi(x - cx) / Gs, wi = Math.PI * mi(y - cy) / Gs; let A = D0, pr = 1, pi = 0, mr = 1, mi2 = 0;
      for (let a = 0; a < nc; a++) { A *= Math.tanh(Math.hypot(mi(x - xs[a]), mi(y - ys[a])) / xc); const [tr, ti] = th1(wr - wrs[a], wi - wis[a]);
        if (ss[a] > 0) { const nr = pr * tr - pi * ti; pi = pr * ti + pi * tr; pr = nr; } else { const nr = mr * tr - mi2 * ti; mi2 = mr * ti + mi2 * tr; mr = nr; } }
      const ph = Math.atan2(pi * mr - pr * mi2, pr * mr + pi * mi2) - 2 * swr * wi / Math.PI; Dr[c] = A * Math.cos(ph); Di[c] = A * Math.sin(ph); } return [Dr, Di]; };
  const pairFieldBowl = (cores, Rtf) => {
    //   Flat-bottom bowl-confined same-sign vortices (no antivortices, no torus branch cut inside condensate):
    //   Exact Thomas-Fermi envelope sqrt(max(0, 1 - v_bowl(r))) matching the shared medium bowl potential v_bowl(r)
    const Dr = new Float64Array(N), Di = new Float64Array(N), ww = Math.max(0.9, 0.0375 * Gs), vCap = 3.0;
    for (let y = 0; y < Gs; y++) for (let x = 0; x < Gs; x++) {
      const c = y * Gs + x, r = Math.hypot(mi(x - cx), mi(y - cy));
      const vb = 0.5 * vCap * (1 + Math.tanh((r - Rtf) / ww));
      const env = Math.sqrt(Math.max(0, 1 - vb));
      if (env <= 0) continue;
      let A = D0 * env, ph = 0;
      for (let a = 0; a < cores.length; a++) {
        const dx = mi(x - cores[a][0]), dy = mi(y - cores[a][1]), s = cores[a][2] >= 0 ? 1 : -1;
        A *= Math.tanh(Math.hypot(dx, dy) / xc);
        ph += s * Math.atan2(dy, dx);
      }
      Dr[c] = A * Math.cos(ph); Di[c] = A * Math.sin(ph);
    }
    return [Dr, Di];
  };
  const pairFineCores = (cores, Gf) => { const sc = Gs / Gf, out = new Float32Array(2 * Gf * Gf); if (!cores || !cores.length) { for (let c = 0; c < Gf * Gf; c++) out[2 * c] = D0; return out; }
    const nc = cores.length, xs = new Float64Array(nc), ys = new Float64Array(nc), wrs = new Float64Array(nc), wis = new Float64Array(nc), ss = new Int8Array(nc); let swr = 0;
    for (let a = 0; a < nc; a++) { xs[a] = cores[a][0]; ys[a] = cores[a][1]; ss[a] = cores[a][2] >= 0 ? 1 : -1; wrs[a] = Math.PI * (xs[a] - cx) / Gs; wis[a] = Math.PI * (ys[a] - cy) / Gs; swr += ss[a] * wrs[a]; }
    for (let y = 0; y < Gf; y++) for (let x = 0; x < Gf; x++) { const X = x * sc, Y = y * sc, c = y * Gf + x, wr = Math.PI * mi(X - cx) / Gs, wi = Math.PI * mi(Y - cy) / Gs; let A = D0, pr = 1, pi = 0, mr = 1, mi2 = 0;
      for (let a = 0; a < nc; a++) { A *= Math.tanh(Math.hypot(mi(X - xs[a]), mi(Y - ys[a])) / xc); const [tr, ti] = th1(wr - wrs[a], wi - wis[a]);
        if (ss[a] > 0) { const nr = pr * tr - pi * ti; pi = pr * ti + pi * tr; pr = nr; } else { const nr = mr * tr - mi2 * ti; mi2 = mr * ti + mi2 * tr; mr = nr; } }
      const ph = Math.atan2(pi * mr - pr * mi2, pr * mr + pi * mi2) - 2 * swr * wi / Math.PI; out[2 * c] = A * Math.cos(ph); out[2 * c + 1] = A * Math.sin(ph); } return out; };
  const cs = Float64Array.from({ length: Gs }, (_, j) => Math.cos(TP * j / Gs)), sn = Float64Array.from({ length: Gs }, (_, j) => Math.sin(TP * j / Gs)), Tr = new Float64Array(N), Ti = new Float64Array(N);
  const fourier = (Dr, Di) => { const Fr = new Float64Array(N), Fi = new Float64Array(N);
    for (let y = 0; y < Gs; y++) for (let m = 0; m < Gs; m++) { let sr = 0, si = 0; for (let x = 0; x < Gs; x++) { const j = (m * x) % Gs, a = Dr[y * Gs + x], b = Di[y * Gs + x]; sr += a * cs[j] + b * sn[j]; si += b * cs[j] - a * sn[j]; } Tr[y * Gs + m] = sr; Ti[y * Gs + m] = si; }
    for (let m = 0; m < Gs; m++) for (let n = 0; n < Gs; n++) { let sr = 0, si = 0; for (let y = 0; y < Gs; y++) { const j = (n * y) % Gs, a = Tr[y * Gs + m], b = Ti[y * Gs + m]; sr += a * cs[j] + b * sn[j]; si += b * cs[j] - a * sn[j]; } Fr[n * Gs + m] = sr / N; Fi[n * Gs + m] = si / N; } return [Fr, Fi]; };
  const B = []; for (let my = -Gs / 2; my < Gs / 2; my++) for (let mx = -Gs / 2; mx < Gs / 2; mx++) { const e = Em(mx * sMul, my * sMul); if (e - mu < W && (Wd == null || e - mu > -Wd)) B.push({ mx, my, xi: e - mu, d: dOf(mx * sMul, my * sMul) }); }
  const M = B.length, n = 2 * M, Qi = new Int32Array(M * M), P = new Float64Array(2 * M * M); for (let a = 0; a < M; a++) for (let b = 0; b < M; b++) { Qi[a * M + b] = sgn(B[a].my + B[b].my, Gs) * Gs + sgn(B[a].mx + B[b].mx, Gs); P[2 * (a * M + b)] = wave === "s" ? 1 : 0.5 * (B[a].d[0] - B[b].d[0]); P[2 * (a * M + b) + 1] = wave === "s" ? 0 : 0.5 * (B[a].d[1] - B[b].d[1]); }
  let vTrap = Vtrap && Vtrap.length === N ? Float64Array.from(Vtrap) : null;
  let vTrapFr = null, vTrapFi = null, Qdiff = null;
  const _syncVtrap = () => {
    if (vTrap) {
      const [vr, vi] = fourier(vTrap, new Float64Array(N));
      vTrapFr = vr; vTrapFi = vi;
      if (!Qdiff) {
        Qdiff = new Int32Array(M * M);
        for (let a = 0; a < M; a++) for (let b = 0; b < M; b++) Qdiff[a * M + b] = sgn(B[a].my - B[b].my, Gs) * Gs + sgn(B[a].mx - B[b].mx, Gs);
      }
    } else {
      vTrapFr = null; vTrapFi = null;
    }
  };
  _syncVtrap();
  const Dmat = (Dr, Di) => { const [Fr, Fi] = fourier(Dr, Di), Dr2 = new Float64Array(M * M), Di2 = new Float64Array(M * M); for (let ab = 0; ab < M * M; ab++) { const Q = Qi[ab], fr = Fr[Q], fi = Fi[Q], pr = P[2 * ab], pi = P[2 * ab + 1]; Dr2[ab] = fr * pr - fi * pi; Di2[ab] = fr * pi + fi * pr; } return [Dr2, Di2]; };
  const hamOf = (Dr, Di) => { const [Pr, Pi] = Dmat(Dr, Di), Hr = new Float64Array(n * n), Hi = new Float64Array(n * n); for (let a = 0; a < M; a++) { Hr[a * n + a] = B[a].xi; Hr[(M + a) * n + M + a] = -B[a].xi; for (let b = 0; b < M; b++) { const gr = Pr[a * M + b], gi = Pi[a * M + b]; Hr[a * n + M + b] = gr; Hi[a * n + M + b] = gi; Hr[(M + b) * n + a] = gr; Hi[(M + b) * n + a] = -gi; if (vTrapFr) { const qd = Qdiff[a * M + b], vr = vTrapFr[qd], vi = vTrapFi[qd]; Hr[a * n + b] += vr; Hi[a * n + b] += vi; Hr[(M + a) * n + M + b] -= vr; Hi[(M + a) * n + M + b] += vi; } } } return [Hr, Hi]; };
  const applyOf = (Dr, Di) => { const [Pr, Pi] = Dmat(Dr, Di); return (vr, vi, or, oi) => { for (let a = 0; a < M; a++) { let sr = B[a].xi * vr[a], si = B[a].xi * vi[a], tr = -B[a].xi * vr[M + a], ti = -B[a].xi * vi[M + a]; const ra = a * M;
      for (let b = 0; b < M; b++) { const gr = Pr[ra + b], gi = Pi[ra + b], xr = vr[M + b], xi2 = vi[M + b]; sr += gr * xr - gi * xi2; si += gr * xi2 + gi * xr; const hr = Pr[b * M + a], hi = -Pi[b * M + a], yr = vr[b], yi = vi[b]; tr += hr * yr - hi * yi; ti += hr * yi + hi * yr;
        if (vTrapFr) { const qd = Qdiff[ra + b], vtr = vTrapFr[qd], vti = vTrapFi[qd]; sr += vtr * yr - vti * yi; si += vtr * yi + vti * yr; tr += -vtr * xr - vti * xi2; ti += -vtr * xi2 + vti * xr; } } or[a] = sr; oi[a] = si; or[M + a] = tr; oi[M + a] = ti; } }; };
  const kIdx = new Int32Array(M), dGridR = new Float64Array(N), dGridI = new Float64Array(N), maskGrid = new Uint8Array(N);
  for (let a = 0; a < M; a++) {
    const qk = sgn(B[a].my, Gs) * Gs + sgn(B[a].mx, Gs);
    kIdx[a] = qk; maskGrid[qk] = 1; dGridR[qk] = B[a].d[0]; dGridI[qk] = B[a].d[1];
  }
  const _fbA = new Float64Array(N), _fbB = new Float64Array(N), _fbC = new Float64Array(N), _fbD = new Float64Array(N), _fbE = new Float64Array(N), _fbF = new Float64Array(N);
  const isPow2Gs = Gs > 0 && (Gs & (Gs - 1)) === 0;
  const applyFftOf = (Dr, Di, cReal = false) => {
    if (!isPow2Gs) return applyOf(Dr, Di);
    const drC = Float64Array.from(Dr), diC = Float64Array.from(Di), invN = 1 / N;
    return (vr, vi, or, oi, cSign = 1) => {
      if (cReal && wave !== "s") {
        _fbA.fill(0); _fbB.fill(0);
        for (let a = 0; a < M; a++) { const qk = kIdx[a]; _fbA[qk] = vr[a]; _fbB[qk] = vi[a]; }
        _fft2d(_fbA, _fbB, Gs, true);   /* u(x) = IFFT(u_k) */
        if (vTrap) {
          for (let c = 0; c < N; c++) { _fbE[c] = vTrap[c] * _fbA[c]; _fbF[c] = vTrap[c] * _fbB[c]; }
          _fft2d(_fbE, _fbF, Gs, false);   /* FFT[Vtrap * u] */
        }
        for (let c = 0; c < N; c++) {
          const ur = _fbA[c], ui = -_fbB[c];
          _fbC[c] = drC[c] * ur - diC[c] * ui; _fbD[c] = drC[c] * ui + diC[c] * ur;
          _fbB[c] = ui;
        }
        _fft2d(_fbC, _fbD, Gs, false);
        _fft2d(_fbA, _fbB, Gs, false);
        for (let c = 0; c < N; c++) {
          if (!maskGrid[c]) { _fbA[c] = 0; _fbB[c] = 0; continue; }
          const ar = _fbA[c], ai = _fbB[c], dr = dGridR[c], di = dGridI[c];
          _fbA[c] = dr * ar - di * ai; _fbB[c] = dr * ai + di * ar;
        }
        _fft2d(_fbA, _fbB, Gs, true);
        for (let c = 0; c < N; c++) {
          const ar = _fbA[c], ai = _fbB[c];
          _fbA[c] = drC[c] * ar - diC[c] * ai; _fbB[c] = drC[c] * ai + diC[c] * ar;
        }
        _fft2d(_fbA, _fbB, Gs, false);
        const halfS = cSign < 0 ? -0.5 : 0.5, outS = cSign < 0 ? 1 : -1;
        for (let a = 0; a < M; a++) {
          const qk = kIdx[a], dr = B[a].d[0], di = B[a].d[1], t2r = _fbC[qk], t2i = _fbD[qk];
          let rr = B[a].xi * vr[a] + halfS * (dr * t2r - di * t2i + _fbA[qk]);
          let ri = B[a].xi * vi[a] + halfS * (dr * t2i + di * t2r + _fbB[qk]);
          if (vTrap) { rr += _fbE[qk]; ri += _fbF[qk]; }
          or[a] = rr; oi[a] = ri; or[M + a] = outS * rr; oi[M + a] = -outS * ri;
        }
        return;
      }
      _fbA.fill(0); _fbB.fill(0); _fbC.fill(0); _fbD.fill(0);
      for (let a = 0; a < M; a++) {
        const qk = kIdx[a], vvr = vr[M + a], vvi = vi[M + a];
        _fbA[qk] = vvr; _fbB[qk] = vvi;
        if (wave !== "s") { const dr = B[a].d[0], di = B[a].d[1]; _fbC[qk] = dr * vvr - di * vvi; _fbD[qk] = dr * vvi + di * vvr; }
      }
      _fft2d(_fbA, _fbB, Gs, false);
      for (let c = 0; c < N; c++) { const ar = _fbA[c], ai = _fbB[c]; _fbA[c] = drC[c] * ar - diC[c] * ai; _fbB[c] = drC[c] * ai + diC[c] * ar; }
      _fft2d(_fbA, _fbB, Gs, false);
      if (wave !== "s") {
        _fft2d(_fbC, _fbD, Gs, false);
        for (let c = 0; c < N; c++) { const ar = _fbC[c], ai = _fbD[c]; _fbC[c] = drC[c] * ar - diC[c] * ai; _fbD[c] = drC[c] * ai + diC[c] * ar; }
        _fft2d(_fbC, _fbD, Gs, false);
      }
      if (vTrap) {
        _fbE.fill(0); _fbF.fill(0);
        for (let a = 0; a < M; a++) { const qk = kIdx[a]; _fbE[qk] = vr[a]; _fbF[qk] = vi[a]; }
        _fft2d(_fbE, _fbF, Gs, true);
        for (let c = 0; c < N; c++) { _fbE[c] *= vTrap[c]; _fbF[c] *= vTrap[c]; }
        _fft2d(_fbE, _fbF, Gs, false);
      }
      for (let a = 0; a < M; a++) {
        const qk = kIdx[a];
        if (wave === "s") { or[a] = B[a].xi * vr[a] + _fbA[qk] * invN; oi[a] = B[a].xi * vi[a] + _fbB[qk] * invN; }
        else {
          const dr = B[a].d[0], di = B[a].d[1], ar = _fbA[qk] * invN, ai = _fbB[qk] * invN;
          or[a] = B[a].xi * vr[a] + 0.5 * (dr * ar - di * ai - _fbC[qk] * invN);
          oi[a] = B[a].xi * vi[a] + 0.5 * (dr * ai + di * ar - _fbD[qk] * invN);
        }
        if (vTrap) { or[a] += _fbE[qk]; oi[a] += _fbF[qk]; }
      }
      _fbA.fill(0); _fbB.fill(0); _fbC.fill(0); _fbD.fill(0);
      for (let a = 0; a < M; a++) {
        const qk = kIdx[a], ur = vr[a], ui = -vi[a];
        _fbA[qk] = ur; _fbB[qk] = ui;
        if (wave !== "s") { const dr = B[a].d[0], di = B[a].d[1]; _fbC[qk] = dr * ur - di * ui; _fbD[qk] = dr * ui + di * ur; }
      }
      _fft2d(_fbA, _fbB, Gs, false);
      for (let c = 0; c < N; c++) { const ar = _fbA[c], ai = _fbB[c]; _fbA[c] = drC[c] * ar - diC[c] * ai; _fbB[c] = drC[c] * ai + diC[c] * ar; }
      _fft2d(_fbA, _fbB, Gs, false);
      if (wave !== "s") {
        _fft2d(_fbC, _fbD, Gs, false);
        for (let c = 0; c < N; c++) { const ar = _fbC[c], ai = _fbD[c]; _fbC[c] = drC[c] * ar - diC[c] * ai; _fbD[c] = drC[c] * ai + diC[c] * ar; }
        _fft2d(_fbC, _fbD, Gs, false);
      }
      if (vTrap) {
        _fbE.fill(0); _fbF.fill(0);
        for (let a = 0; a < M; a++) { const qk = kIdx[a]; _fbE[qk] = vr[M + a]; _fbF[qk] = -vi[M + a]; }
        _fft2d(_fbE, _fbF, Gs, true);
        for (let c = 0; c < N; c++) { _fbE[c] *= vTrap[c]; _fbF[c] *= vTrap[c]; }
        _fft2d(_fbE, _fbF, Gs, false);
      }
      for (let a = 0; a < M; a++) {
        const qk = kIdx[a];
        if (wave === "s") { or[M + a] = _fbA[qk] * invN - B[a].xi * vr[M + a]; oi[M + a] = -_fbB[qk] * invN - B[a].xi * vi[M + a]; }
        else {
          const dr = B[a].d[0], di = B[a].d[1], ar = _fbA[qk] * invN, ai = _fbB[qk] * invN;
          const tr = 0.5 * (_fbC[qk] * invN - (dr * ar - di * ai)), ti = 0.5 * (_fbD[qk] * invN - (dr * ai + di * ar));
          or[M + a] = tr - B[a].xi * vr[M + a]; oi[M + a] = -ti - B[a].xi * vi[M + a];
        }
        if (vTrap) { or[M + a] -= _fbE[qk]; oi[M + a] += _fbF[qk]; }
      }
    };
  };
  const fieldOf = (cr, ci) => { const fr = new Float64Array(N), fi = new Float64Array(N); for (let a = 0; a < M; a++) { const ur = cr[a], ui = ci[a]; if (!ur && !ui) continue; for (let y = 0; y < Gs; y++) for (let x = 0; x < Gs; x++) { const j = sgn(B[a].mx * x + B[a].my * y, Gs), c = y * Gs + x, er = cs[j], ei = sn[j]; fr[c] += ur * er - ui * ei; fi[c] += ur * ei + ui * er; } } const s = 1 / Math.sqrt(N); for (let c = 0; c < N; c++) { fr[c] *= s; fi[c] *= s; } return [fr, fi]; };
  const Sret = { Gs, Gm, sMul, N, M, n, mu, D0, wave, vF, kF, xi, xc, W, rw, cx, cy, B, kIdx, dGridR, dGridI, maskGrid, Vtrap: vTrap, Em, dOf, mi, pos, pairField, pairFine, pairFieldCores, pairFieldBowl, pairFineCores, fourier, hamOf, applyOf, applyFftOf, fieldOf, TP };
  Sret.setVtrap = (arr) => {
    vTrap = arr && arr.length === N ? Float64Array.from(arr) : null;
    Sret.Vtrap = vTrap;
    _syncVtrap();
  };
  return Sret;
};
//   the Majoranas of the lowest BdG pair: γ_θ = e^{iθ}ψ + e^{−iθ}Cψ (Cψ = (v*, u*)), θ putting γ_a on core 1 — as Nambu vectors (normalised) and their weights on the cores
const _majGammas = (S, r, m0, dd, phi) => { const { M, n, N, Gs, fieldOf, mi, pos, rw } = S, ur = new Float64Array(M), ui = new Float64Array(M), vr = new Float64Array(M), vi = new Float64Array(M);
  for (let a = 0; a < M; a++) { ur[a] = r.Vr[a * n + m0]; ui[a] = r.Vi[a * n + m0]; vr[a] = r.Vr[(M + a) * n + m0]; vi[a] = -r.Vi[(M + a) * n + m0]; }   /* (v* — the C-partner's particle part) */
  const [Ar, Ai] = fieldOf(ur, ui), [Br, Bi] = fieldOf(vr, vi), [[x1, y1], [x2, y2]] = pos(dd, phi), near = (c, xa, ya) => { const x = c % Gs, y = (c / Gs) | 0; return Math.hypot(mi(x - xa), mi(y - ya)) < rw; };
  let sr = 0, si = 0; for (let c = 0; c < N; c++) if (near(c, x1, y1)) { sr += Ar[c] * Br[c] + Ai[c] * Bi[c]; si += Ai[c] * Br[c] - Ar[c] * Bi[c]; } const th = -0.5 * Math.atan2(si, sr);   /* (maximise Σ_core1 |e^{iθ}A + e^{−iθ}B|²: the cross term 2Re(e^{2iθ}·A·B̄)) */
  const wOf = (t) => { const ca = Math.cos(t), sa = Math.sin(t); let w1 = 0, w2 = 0, tot = 0; for (let c = 0; c < N; c++) { const pr = ca * (Ar[c] + Br[c]) - sa * (Ai[c] - Bi[c]), pi = sa * (Ar[c] - Br[c]) + ca * (Ai[c] + Bi[c]), w = pr * pr + pi * pi; tot += w; if (near(c, x1, y1)) w1 += w; if (near(c, x2, y2)) w2 += w; } return [w1 / tot, w2 / tot]; };
  const vec = (t) => { const gr = new Float64Array(n), gi = new Float64Array(n), ca = Math.cos(t), sa = Math.sin(t), s = Math.SQRT1_2; for (let a = 0; a < M; a++) { const uR = r.Vr[a * n + m0], uI = r.Vi[a * n + m0], vR = r.Vr[(M + a) * n + m0], vI = r.Vi[(M + a) * n + m0];
      gr[a] = s * (ca * uR - sa * uI + ca * vR - sa * vI); gi[a] = s * (sa * uR + ca * uI - sa * vR - ca * vI); gr[M + a] = s * (ca * vR - sa * vI + ca * uR - sa * uI); gi[M + a] = s * (sa * vR + ca * vI - sa * uR - ca * uI); } return [gr, gi]; };   /* (e^{iθ}(u, v) + e^{−iθ}(v*, u*), /√2) */
  let w1 = 0, w2 = 0, tot = 0; for (let c = 0; c < N; c++) { const w = Ar[c] ** 2 + Ai[c] ** 2 + Br[c] ** 2 + Bi[c] ** 2; tot += w; if (near(c, x1, y1)) w1 += w; if (near(c, x2, y2)) w2 += w; }
  const dens = (t) => { const ca = Math.cos(t), sa = Math.sin(t), d = new Float32Array(N); for (let c = 0; c < N; c++) { const pr = ca * (Ar[c] + Br[c]) - sa * (Ai[c] - Bi[c]), pi = sa * (Ar[c] - Br[c]) + ca * (Ai[c] + Bi[c]); d[c] = pr * pr + pi * pi; } return d; };
  const [a1, a2] = wOf(th), [b1, b2] = wOf(th + Math.PI / 2); return { dens, th, gammaA: { core1: a1, core2: a2 }, gammaB: { core1: b1, core2: b2 }, fermion: { core1: w1 / tot, core2: w2 / tot }, ga: vec(th), gb: vec(th + Math.PI / 2) }; };
const _eigAll = (Hr, Hi, n) => { const g = hermEigGen(Hr, Hi, n); for (;;) { const s = g.next(); if (s.done) return s.value; } };
export function majoranaDipole(o) { const S = _majSetup(o), { M, n, mu, D0, Gs, Gm, vF, kF, xi, xc, W, wave } = S, d = o.d ?? 12;
  const [Dr, Di] = S.pairField(d, 0), [Hr, Hi] = S.hamOf(Dr, Di), r = _eigAll(Hr, Hi, n);
  const pos = []; for (let m = 0; m < n; m++) if (r.d[m] > -1e-12) pos.push(m); pos.sort((a, b) => r.d[a] - r.d[b]); const levels = pos.slice(0, 8).map((m) => r.d[m]);
  const out = { wave, Gs, Gm, M, n, mu, D0, d, vF, kF, xi, xc, W, levels, minigap: levels[1] ?? null };
  if (d > 0) { const g = _majGammas(S, r, pos[0], d, 0); out.gammaA = g.gammaA; out.gammaB = g.gammaB; out.fermion = g.fermion; if (o.img) out.img = { w: Gs, h: Gs, a: g.dens(g.th), b: g.dens(g.th + Math.PI / 2), cores: S.pos(d, 0) }; }
  //   the uniform gap's Chern number on the medium's whole zone
  if (o.chern !== false && wave !== "s") { const { Em, dOf, TP } = S, low = (mx, my) => { const x = Em(mx, my) - mu, dd = dOf(mx, my), hr = D0 * dd[0], hi = D0 * dd[1], e = Math.sqrt(x * x + hr * hr + hi * hi); let a0r = hr, a0i = hi, a1 = -x - e; const nn = Math.sqrt(a0r * a0r + a0i * a0i + a1 * a1); if (nn < 1e-14) return [1, 0, 0, 0];   /* (h = 0 below μ: the lower state is the particle's own) */ return [a0r / nn, a0i / nn, a1 / nn, 0]; };
    const ln = (p, s) => { const re = p[0] * s[0] + p[1] * s[1] + p[2] * s[2] + p[3] * s[3], im = p[0] * s[1] - p[1] * s[0] + p[2] * s[3] - p[3] * s[2]; return [re, im]; }, mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], cj = (a) => [a[0], -a[1]];
    const U = new Array(Gm * Gm); for (let my = 0; my < Gm; my++) for (let mx = 0; mx < Gm; mx++) U[my * Gm + mx] = low(mx, my); let F = 0;
    for (let my = 0; my < Gm; my++) for (let mx = 0; mx < Gm; mx++) { const a = U[my * Gm + mx], b = U[my * Gm + (mx + 1) % Gm], c = U[((my + 1) % Gm) * Gm + (mx + 1) % Gm], e = U[((my + 1) % Gm) * Gm + mx]; const z = mul(mul(ln(a, b), ln(b, c)), mul(cj(ln(e, c)), cj(ln(a, e)))); F += Math.atan2(z[1], z[0]); }
    out.chern = Math.round(F / TP); out.chernRaw = F / TP; }
  return out; }

//   ⚛F BRAIDING THE DIPOLE (2026-11-21, pure): the time-dependent BdG, i∂_tΨ = H(t)Ψ in the same basis, with the pair field's cores CARRIED — the dipole turned about its
//   centre by φ(t) = 2π·turns·s(t/T) (s = u − sin(2πu)/2π: at rest at both ends), the separation kept. Each core's Majorana sees the other's phase wind once a turn: the
//   monodromy γ → −γ (the half-angle e^{iθ/2} of the u's); two turns → +γ. Measured against the SAME evolution with the dipole held still (the pair's hybridisation ε₀
//   turns γ_a into γ_b at 2ε₀ — common to both): R = O_turn·O_stillᵀ, O_ij = ⟨γ_i|U|γ_j⟩ — real (U commutes with C, the γ's are C-real); R → −1 per turn, the leak
//   out of the zero-mode pair 1 − Σ|O|²/2 (adiabaticity against the cores' minigap). RK4 on the vectors, H·v straight from D
export function majoranaBraid(o) { const S = _majSetup(o), { M, n } = S, d = o.d ?? 12, T = o.T ?? 600, dt = o.dt ?? 0.25, turns = o.turns ?? 1;
  const [Dr0, Di0] = S.pairField(d, 0), [Hr, Hi] = S.hamOf(Dr0, Di0), r = _eigAll(Hr, Hi, n); const pos = []; for (let m = 0; m < n; m++) if (r.d[m] > -1e-12) pos.push(m); pos.sort((a, b) => r.d[a] - r.d[b]);
  const g = _majGammas(S, r, pos[0], d, 0), eps0 = r.d[pos[0]], gap = r.d[pos[1]], nst = Math.round(T / dt);
  const run = (tw) => { const V = [g.ga, g.gb].map(([a, b]) => [Float64Array.from(a), Float64Array.from(b)]), k = Array.from({ length: 4 }, () => [new Float64Array(n), new Float64Array(n)]), tmp = [new Float64Array(n), new Float64Array(n)];
    const phiAt = (t) => { const u = t / T; return 2 * Math.PI * tw * (u - Math.sin(2 * Math.PI * u) / (2 * Math.PI)); }, cache = new Map(), Hat = (t) => { const key = t.toFixed(6); let f = cache.get(key); if (!f) { const [a, b] = S.pairField(d, phiAt(t)); f = S.applyOf(a, b); cache.clear(); cache.set(key, f); } return f; };
    for (let s2 = 0; s2 < nst; s2++) { const t = s2 * dt, H1 = Hat(t), H2 = tw ? Hat(t + dt / 2) : H1, H3 = tw ? Hat(t + dt) : H1;
      for (const [vr, vi] of V) { const f = (Hf, ar, ai, out) => { Hf(ar, ai, tmp[0], tmp[1]); for (let j = 0; j < n; j++) { out[0][j] = tmp[1][j]; out[1][j] = -tmp[0][j]; } };   /* (dΨ/dt = −iHΨ) */
        f(H1, vr, vi, k[0]); const y = [new Float64Array(n), new Float64Array(n)]; for (let j = 0; j < n; j++) { y[0][j] = vr[j] + dt / 2 * k[0][0][j]; y[1][j] = vi[j] + dt / 2 * k[0][1][j]; } f(H2, y[0], y[1], k[1]);
        for (let j = 0; j < n; j++) { y[0][j] = vr[j] + dt / 2 * k[1][0][j]; y[1][j] = vi[j] + dt / 2 * k[1][1][j]; } f(H2, y[0], y[1], k[2]); for (let j = 0; j < n; j++) { y[0][j] = vr[j] + dt * k[2][0][j]; y[1][j] = vi[j] + dt * k[2][1][j]; } f(H3, y[0], y[1], k[3]);
        for (let j = 0; j < n; j++) { vr[j] += dt / 6 * (k[0][0][j] + 2 * k[1][0][j] + 2 * k[2][0][j] + k[3][0][j]); vi[j] += dt / 6 * (k[0][1][j] + 2 * k[1][1][j] + 2 * k[2][1][j] + k[3][1][j]); } } }
    const dot = ([ar, ai], [br, bi]) => { let re = 0, im = 0; for (let j = 0; j < n; j++) { re += ar[j] * br[j] + ai[j] * bi[j]; im += ar[j] * bi[j] - ai[j] * br[j]; } return [re, im]; };
    const G0 = [g.ga, g.gb], O = G0.map((gi) => V.map((v) => dot(gi, v))); let w = 0; for (const row of O) for (const [a, b] of row) w += a * a + b * b; return { O: O.map((row) => row.map(([a]) => a)), Oim: Math.max(...O.flat().map(([, b]) => Math.abs(b))), kept: w / 2, norm: dot(V[0], V[0])[0] }; };
  //   the dynamical part: ε₀ depends on the dipole's orientation (the band's anisotropy, the torus's images) — ε₀(φ) by the static BdG at nA angles, integrated along the
  //   path: the turned pair's extra angle −∫(ε₀(φ(t)) − ε₀(0))dt (the still pair turns at −ε₀(0)t); what is left of R's angle is the topological part (π a turn)
  const nA = o.nA ?? 16, eA = Array.from({ length: nA }, (_, k) => { if (!k) return eps0; const [a, b] = S.pairField(d, 2 * Math.PI * k / nA), [hr, hi] = S.hamOf(a, b), rr = _eigAll(hr, hi, n); let mn = Infinity; for (let m = 0; m < n; m++) if (rr.d[m] > -1e-12) mn = Math.min(mn, rr.d[m]); return mn; });
  const eOf = (ph) => { const u = (((ph / (2 * Math.PI)) % 1) + 1) % 1 * nA, k0 = Math.floor(u), t = u - k0; return eA[k0 % nA] * (1 - t) + eA[(k0 + 1) % nA] * t; }; let dyn = 0; { const ns = 4000; for (let k = 0; k < ns; k++) { const u = (k + 0.5) / ns; dyn += (eOf(2 * Math.PI * turns * (u - Math.sin(2 * Math.PI * u) / (2 * Math.PI))) - eps0) * T / ns; } }
  const still = run(0), turn = run(turns), A = turn.O, Bm = still.O, R = [[A[0][0] * Bm[0][0] + A[0][1] * Bm[0][1], A[0][0] * Bm[1][0] + A[0][1] * Bm[1][1]], [A[1][0] * Bm[0][0] + A[1][1] * Bm[0][1], A[1][0] * Bm[1][0] + A[1][1] * Bm[1][1]]];
  const wrap = (x) => x - 2 * Math.PI * Math.round(x / (2 * Math.PI)), alphaR = Math.atan2(R[1][0], R[0][0]);
  return { d, T, dt, turns, M, n, eps0, minigap: gap, rate: 2 * Math.PI * turns / T, gammaA: g.gammaA, gammaB: g.gammaB, still, turn, R, trace: R[0][0] + R[1][1], eA, alphaR, dyn, alphaTopo: wrap(alphaR + dyn) }; }

//   ⚛F THE MAJORANAS, LIVE (2026-11-22, user: "the Majorana experiment in the live medium"): the same setup and BdG, stepped by the caller — one call a beat, the
//   dipole at the angle the beat names (φ), the beat's own proper time τ. The pair γ_a, γ_b of the start evolves under H(φ(t)) (RK4, sub-steps ≤ hMax), a twin under the
//   start's H held still; overlaps O = ⟨γ_i(0)|U|γ_j⟩ of both, R = O_turn·O_stillᵀ and its angle (π a full turn: the monodromy). The display: the pair field Δ(x) and
//   the Majoranas' particle amplitudes U_a, U_b as spectra for the caller's FFT (mode (mx, my) of the Gs torus at the display grid's (mx·Gf/Gs, my·Gf/Gs) — the Gs-cell
//   torus drawn Gf/Gs× enlarged: exact band-limited interpolation). Pure; deterministic in f64 — every peer that steps the same beats holds the same numbers
export function majoranaLive(o) { const S = _majSetup(o), { M, n, B } = S, d = o.d ?? 12, phi0 = o.phi0 ?? 0, hMax = o.hMax ?? 0.8;
  const [Dr0, Di0] = S.pairField(d, phi0), [Hr, Hi] = S.hamOf(Dr0, Di0), r = _eigAll(Hr, Hi, n); const pos = []; for (let m = 0; m < n; m++) if (r.d[m] > -1e-12) pos.push(m); pos.sort((a, b) => r.d[a] - r.d[b]);
  const g = _majGammas(S, r, pos[0], d, phi0), eps0 = r.d[pos[0]], gap = r.d[pos[1]], cp = ([a, b]) => [Float64Array.from(a), Float64Array.from(b)];
  const L = { S, d, D0: S.D0, eps0, minigap: gap, gammaA: g.gammaA, gammaB: g.gammaB, phi: phi0, t: 0, steps: 0, V: [cp(g.ga), cp(g.gb)], Wv: [cp(g.ga), cp(g.gb)], G0: [g.ga, g.gb], Hs: S.applyOf(Dr0, Di0), Hc: null, phC: phi0 };
  const tmp = [new Float64Array(n), new Float64Array(n)], k = Array.from({ length: 4 }, () => [new Float64Array(n), new Float64Array(n)]), y = [new Float64Array(n), new Float64Array(n)];
  const Hof = (ph) => { if (L.Hc && Math.abs(L.phC - ph) < 1e-12) return L.Hc; const [a, b] = S.pairField(d, ph); L.Hc = S.applyOf(a, b); L.phC = ph; return L.Hc; };
  const rk = (H1, H2, H3, [vr, vi], h) => { const f = (Hf, ar, ai, out) => { Hf(ar, ai, tmp[0], tmp[1]); for (let j = 0; j < n; j++) { out[0][j] = tmp[1][j]; out[1][j] = -tmp[0][j]; } };
    f(H1, vr, vi, k[0]); for (let j = 0; j < n; j++) { y[0][j] = vr[j] + h / 2 * k[0][0][j]; y[1][j] = vi[j] + h / 2 * k[0][1][j]; } f(H2, y[0], y[1], k[1]); for (let j = 0; j < n; j++) { y[0][j] = vr[j] + h / 2 * k[1][0][j]; y[1][j] = vi[j] + h / 2 * k[1][1][j]; } f(H2, y[0], y[1], k[2]);
    for (let j = 0; j < n; j++) { y[0][j] = vr[j] + h * k[2][0][j]; y[1][j] = vi[j] + h * k[2][1][j]; } f(H3, y[0], y[1], k[3]); for (let j = 0; j < n; j++) { vr[j] += h / 6 * (k[0][0][j] + 2 * k[1][0][j] + 2 * k[2][0][j] + k[3][0][j]); vi[j] += h / 6 * (k[0][1][j] + 2 * k[1][1][j] + 2 * k[2][1][j] + k[3][1][j]); } };
  L.step = (phi1, tau) => { if (!(tau > 0)) { L.phi = phi1; return; } const ns = Math.max(1, Math.ceil(tau / hMax)), h = tau / ns, p0 = L.phi; for (let q = 0; q < ns; q++) { const a = p0 + (phi1 - p0) * q / ns, b = p0 + (phi1 - p0) * (q + 0.5) / ns, c = p0 + (phi1 - p0) * (q + 1) / ns, still = Math.abs(phi1 - p0) < 1e-15;
      const H1 = still ? Hof(a) : Hof(a), H2 = still ? H1 : (() => { const [x1, x2] = S.pairField(d, b); return S.applyOf(x1, x2); })(), H3 = still ? H1 : Hof(c); for (const v of L.V) rk(H1, H2, H3, v, h); for (const v of L.Wv) rk(L.Hs, L.Hs, L.Hs, v, h); L.steps++; } L.phi = phi1; L.t += tau; };
  const dot = ([ar, ai], [br, bi]) => { let re = 0, im = 0; for (let j = 0; j < n; j++) { re += ar[j] * br[j] + ai[j] * bi[j]; im += ar[j] * bi[j] - ai[j] * br[j]; } return [re, im]; };
  L.read = () => { const Ot = L.G0.map((gi) => L.V.map((v) => dot(gi, v)[0])), Os = L.G0.map((gi) => L.Wv.map((v) => dot(gi, v)[0])); let kept = 0; for (const row of Ot) for (const x of row) kept += x * x;
    const R = [[Ot[0][0] * Os[0][0] + Ot[0][1] * Os[0][1], Ot[0][0] * Os[1][0] + Ot[0][1] * Os[1][1]], [Ot[1][0] * Os[0][0] + Ot[1][1] * Os[0][1], Ot[1][0] * Os[1][0] + Ot[1][1] * Os[1][1]]]; return { Ot, Os, kept: kept / 2, R, angle: Math.atan2(R[1][0], R[0][0]) }; };
  L.spectra = () => L.V.map(([vr, vi]) => { const out = []; for (let a = 0; a < M; a++) { const ur = vr[a], ui = vi[a]; if (ur * ur + ui * ui < 1e-16) continue; out.push([B[a].mx, B[a].my, ur, ui]); } return out; });   /* (γ's particle part: U(x) = Σ_a u_a·e^{ik_a·x}/√N — its own conjugate carries the hole) */
  L.weights = () => { const [[x1, y1], [x2, y2]] = S.pos(d, L.phi), rw = S.rw; return L.V.map(([vr, vi]) => { const [fr, fi] = S.fieldOf(vr.subarray(0, M), vi.subarray(0, M)); let w1 = 0, w2 = 0, t = 0; for (let c = 0; c < S.N; c++) { const x = c % S.Gs, yy = (c / S.Gs) | 0, w = fr[c] * fr[c] + fi[c] * fi[c]; t += w; if (Math.hypot(S.mi(x - x1), S.mi(yy - y1)) < rw) w1 += w; if (Math.hypot(S.mi(x - x2), S.mi(yy - y2)) < rw) w2 += w; } return [w1 / (t || 1), w2 / (t || 1)]; }); };   /* (where γ_a(t), γ_b(t) sit NOW: at rest the splitting ε₀ turns one into the other — γ_a(t) = cos ε₀t·γ_a + sin ε₀t·γ_b) */
  L.cores = () => S.pos(d, L.phi); L.pair = (Gf) => S.pairFine(d, L.phi, Gf); return L; }

//   ⚛F FOUR MAJORANAS (TWO DIPOLES), TRUE SAME-SIGN EXCHANGE & TOPOLOGICAL QUBIT GATE (pure, f64):
//   Two +1 vortices (v₁, v₂ → γ₁, γ₂) and two −1 antivortices (a₁, a₂ → γ₃, γ₄) at the corners of a d × d square on the Gs torus (Σs = 0).
//   • "exchange": swaps v₁ ↔ v₂ by a half-turn π around their midpoint (same sign → Δ(x, T) ≡ Δ(x, 0) identically, constant counter-flow):
//     the true Ivanov non-Abelian exchange γ₁ → ±γ₂, γ₂ → ∓γ₁ (S / S† phase gate Rz(±π/2) on the even-parity qubit {|00⟩, |11⟩}).
//   • "x-gate": turns v₂ (+1) around a₁ (−1) by a full loop 2π: γ₂ → −γ₂, γ₃ → −γ₃ (Pauli-X bit-flip |0⟩_L ↔ |1⟩_L; non-commuting with S).
//   • "double": two exchanges of v₁, v₂ (full 2π): γ₁ → −γ₁, γ₂ → −γ₂ (Pauli-Z gate).
//   • "exchange-b": swaps a₁ ↔ a₂ by a half-turn π (same S gate in even parity, confirming Z = −iγ₁γ₂ = −iγ₃γ₄).
//   • "seq": runs an ordered list of gates (default ["exchange", "x-gate"]) continuously on the same evolving Majoranas.
//   Sign of determinant of a real n×n matrix via Gaussian elimination with partial pivoting (+1, -1, or 0 if singular)
const _detSign = (A, n) => {
  const M = Float64Array.from(A);
  let sgn = 1;
  for (let i = 0; i < n; i++) {
    let piv = i, best = Math.abs(M[i * n + i]);
    for (let r = i + 1; r < n; r++) { const v = Math.abs(M[r * n + i]); if (v > best) { best = v; piv = r; } }
    if (best < 1e-12) return 0;
    if (piv !== i) {
      sgn = -sgn;
      for (let c = i; c < n; c++) { const t = M[i * n + c]; M[i * n + c] = M[piv * n + c]; M[piv * n + c] = t; }
    }
    const diag = M[i * n + i];
    if (diag < 0) sgn = -sgn;
    for (let r = i + 1; r < n; r++) {
      const f = M[r * n + i] / diag;
      if (!f) continue;
      for (let c = i + 1; c < n; c++) M[r * n + c] -= f * M[i * n + c];
    }
  }
  return sgn;
};

//   4×4 matrix helpers: multiply, determinant, polar projection onto O(4), and SO(4) exponential step
const _mat4Mul = (A, B) => Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (_, j) => {
  let s = 0; for (let k = 0; k < 4; k++) s += A[i][k] * B[k][j]; return s;
}));
const _det4 = (R) => {
  const m3 = (r0, r1, r2, c0, c1, c2) => R[r0][c0] * (R[r1][c1] * R[r2][c2] - R[r1][c2] * R[r2][c1])
    - R[r0][c1] * (R[r1][c0] * R[r2][c2] - R[r1][c2] * R[r2][c0])
    + R[r0][c2] * (R[r1][c0] * R[r2][c1] - R[r1][c1] * R[r2][c0]);
  return R[0][0] * m3(1, 2, 3, 1, 2, 3) - R[0][1] * m3(1, 2, 3, 0, 2, 3) + R[0][2] * m3(1, 2, 3, 0, 1, 3) - R[0][3] * m3(1, 2, 3, 0, 1, 2);
};
const _polar4 = (A) => {
  const G = new Float64Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += A[k][i] * A[k][j]; G[i * 4 + j] = s; }
  let err2 = 0;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const d = G[i * 4 + j] - (i === j ? 1 : 0); err2 += d * d; }
  const ev = symEig(G, 4);
  const sv = Array.from(ev.d, (v) => Math.sqrt(Math.max(0, v)));
  const minSv = Math.min(...sv), maxSv = Math.max(...sv);
  if (minSv <= 1e-9) return { U: A.map((row) => row.slice()), minSv, maxSv, orthErr: Math.sqrt(err2) / 2, detOrth: _det4(A) };
  const invS = sv.map((s) => 1 / s);
  const H = Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (_, j) => {
    let s = 0; for (let p = 0; p < 4; p++) s += ev.V[i * 4 + p] * invS[p] * ev.V[j * 4 + p]; return s;
  }));
  const U = _mat4Mul(A, H);
  return { U, minSv, maxSv, orthErr: Math.sqrt(err2) / 2, detOrth: _det4(U) };
};
//   Advance U ← exp(A·tau)·U for skew-symmetric 4×4 A ∈ so(4) (exact Taylor + polar projection onto SO(4))
const _stepSO4 = (U, A, tau) => {
  if (!(tau > 0)) return U;
  let normA = 0; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) normA += A[i][j] * A[i][j];
  const nSub = Math.max(1, Math.ceil(Math.sqrt(normA) * tau / 0.25)), h = tau / nSub;
  const expStep = (M) => {
    // 6-term Taylor series for exp(h·A): accuracy < (0.25)^7 / 7! ≈ 1e-8 per sub-step, polar-reorthogonalized
    let E = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
    let P = E;
    for (let k = 1; k <= 6; k++) {
      P = _mat4Mul(P, M);
      const sc = h / k;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { P[i][j] *= sc; E[i][j] += P[i][j]; }
    }
    return _polar4(E).U;
  };
  const E1 = expStep(A);
  let cur = U;
  for (let s = 0; s < nSub; s++) cur = _mat4Mul(E1, cur);
  return _polar4(cur).U;
};
//   Projected 4×4 skew-symmetric BdG generator A[i][j] = ⟨G_i | (−i H) | G_j⟩ ∈ so(4)
const _projSkew4 = (applyH, G4, n) => {
  const hr = new Float64Array(n), hi = new Float64Array(n);
  const A = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  for (let j = 0; j < 4; j++) {
    applyH(G4[j][0], G4[j][1], hr, hi);
    for (let i = 0; i < 4; i++) {
      let s = 0;
      for (let c = 0; c < n; c++) s += G4[i][0][c] * hi[c] - G4[i][1][c] * hr[c];
      A[i][j] = s;
    }
  }
  // Enforce exact skew-symmetry
  for (let i = 0; i < 4; i++) { A[i][i] = 0; for (let j = i + 1; j < 4; j++) { const v = 0.5 * (A[i][j] - A[j][i]); A[i][j] = v; A[j][i] = -v; } }
  return A;
};
//   Diagonally preconditioned Block-4 LOBPCG on H² restricted to C-real Nambu vectors (deterministic in f64):
//   H² commutes with C, so C-real vectors form a real invariant subspace whose 4 lowest eigenvalues are ε₀², ε₀², ε₁², ε₁².
const _lobpcg4H2 = (S, applyH, X0, maxIter = 24, tol = 2e-5) => {
  const { M, n, B, D0 } = S;
  const invD = new Float64Array(n);
  for (let a = 0; a < M; a++) { const w = 1 / (B[a].xi * B[a].xi + D0 * D0); invD[a] = w; invD[M + a] = w; }
  const dot = (a, b) => { let s = 0; for (let j = 0; j < n; j++) s += a[0][j] * b[0][j] + a[1][j] * b[1][j]; return s; };
  const tmp1 = [new Float64Array(n), new Float64Array(n)];
  const applyH2 = (v) => {
    const out = [new Float64Array(n), new Float64Array(n)];
    applyH(v[0], v[1], tmp1[0], tmp1[1], 1);
    applyH(tmp1[0], tmp1[1], out[0], out[1], -1);
    return out;
  };
  const orthoPair = (vecs, Avecs) => {
    const out = [], Aout = [];
    for (let idx = 0; idx < vecs.length; idx++) {
      const r = Float64Array.from(vecs[idx][0]), im = Float64Array.from(vecs[idx][1]);
      const ar = Float64Array.from(Avecs[idx][0]), ai = Float64Array.from(Avecs[idx][1]);
      for (let pass = 0; pass < 2; pass++) {
        for (let k = 0; k < out.length; k++) {
          const e = out[k], Ae = Aout[k];
          let c = 0; for (let j = 0; j < n; j++) c += e[0][j] * r[j] + e[1][j] * im[j];
          for (let j = 0; j < n; j++) { r[j] -= c * e[0][j]; im[j] -= c * e[1][j]; ar[j] -= c * Ae[0][j]; ai[j] -= c * Ae[1][j]; }
        }
      }
      let n2 = 0; for (let j = 0; j < n; j++) n2 += r[j] * r[j] + im[j] * im[j];
      const nrm = Math.sqrt(n2);
      if (nrm > 1e-10) {
        for (let j = 0; j < n; j++) { r[j] /= nrm; im[j] /= nrm; ar[j] /= nrm; ai[j] /= nrm; }
        out.push([r, im]); Aout.push([ar, ai]);
      }
    }
    return [out, Aout];
  };
  let [X, AX] = orthoPair(X0, X0.map(applyH2));
  let P = [], AP = [], eigs = [0, 0, 0, 0];
  for (let it = 0; it < maxIter; it++) {
    const S4 = new Float64Array(16);
    for (let i = 0; i < 4; i++) for (let j = i; j < 4; j++) { const v = dot(X[i], AX[j]); S4[i * 4 + j] = v; S4[j * 4 + i] = v; }
    const ev4 = symEig(S4, 4);
    eigs = Array.from(ev4.d);
    const Xn = [], AXn = [];
    for (let c = 0; c < 4; c++) {
      const xr = new Float64Array(n), xi = new Float64Array(n), ar = new Float64Array(n), ai = new Float64Array(n);
      for (let r = 0; r < 4; r++) {
        const w = ev4.V[r * 4 + c];
        for (let j = 0; j < n; j++) { xr[j] += w * X[r][0][j]; xi[j] += w * X[r][1][j]; ar[j] += w * AX[r][0][j]; ai[j] += w * AX[r][1][j]; }
      }
      Xn.push([xr, xi]); AXn.push([ar, ai]);
    }
    X = Xn; AX = AXn;
    const W = [], AW = [];
    let maxRes = 0;
    for (let c = 0; c < 4; c++) {
      const rr = new Float64Array(n), ri = new Float64Array(n), lam = eigs[c];
      let n2 = 0;
      for (let j = 0; j < n; j++) {
        const a = AX[c][0][j] - lam * X[c][0][j], b = AX[c][1][j] - lam * X[c][1][j];
        n2 += a * a + b * b;
        rr[j] = a * invD[j]; ri[j] = b * invD[j];
      }
      const rn = Math.sqrt(n2);
      if (rn > maxRes) maxRes = rn;
      if (rn > tol * 0.25) { W.push([rr, ri]); AW.push(applyH2([rr, ri])); }
    }
    if (maxRes < tol || !W.length) break;
    const [basis, Abasis] = orthoPair([...X, ...W, ...P], [...AX, ...AW, ...AP]);
    const k = basis.length;
    const Sk = new Float64Array(k * k);
    for (let i = 0; i < k; i++) for (let j = i; j < k; j++) { const v = dot(basis[i], Abasis[j]); Sk[i * k + j] = v; Sk[j * k + i] = v; }
    const evk = symEig(Sk, k);
    const Xnew = [], AXnew = [], Pnew = [], APnew = [];
    for (let c = 0; c < 4; c++) {
      const xr = new Float64Array(n), xi = new Float64Array(n), ar = new Float64Array(n), ai = new Float64Array(n);
      const pr = new Float64Array(n), pi = new Float64Array(n), apr = new Float64Array(n), api = new Float64Array(n);
      for (let r = 0; r < k; r++) {
        const w = evk.V[r * k + c];
        for (let j = 0; j < n; j++) { xr[j] += w * basis[r][0][j]; xi[j] += w * basis[r][1][j]; ar[j] += w * Abasis[r][0][j]; ai[j] += w * Abasis[r][1][j]; }
        if (r >= 4) for (let j = 0; j < n; j++) { pr[j] += w * basis[r][0][j]; pi[j] += w * basis[r][1][j]; apr[j] += w * Abasis[r][0][j]; api[j] += w * Abasis[r][1][j]; }
      }
      Xnew.push([xr, xi]); AXnew.push([ar, ai]); Pnew.push([pr, pi]); APnew.push([apr, api]);
    }
    X = Xnew; AX = (it % 10 === 9) ? Xnew.map(applyH2) : AXnew; P = Pnew; AP = APnew;
  }
  const eps = eigs.map((v) => Math.sqrt(Math.max(0, v))).sort((a, b) => a - b);
  return { B4: X, eps0: 0.5 * (eps[0] + eps[1]), eps1: 0.5 * (eps[2] + eps[3]) };
};

const _majGammasN = (S, r, cores, pos = null, apply0 = null) => {
  const { M, n, N, Gs, fieldOf, mi, rw } = S, K = cores.length;
  const order = Array.from({ length: n }, (_, m) => m).sort((a, b) => Math.abs(r.d[a]) - Math.abs(r.d[b]));
  const dotR = (a, b) => { let s = 0; for (let j = 0; j < n; j++) s += a[0][j] * b[0][j] + a[1][j] * b[1][j]; return s; };
  //   Build an orthonormal K-vector C-real basis (Cψ = (v*, u*)) of the K lowest-energy BdG modes (immune to exact ε = 0 degeneracy)
  const E = [];
  for (let idx = 0; idx < Math.min(n, 2 * K) && E.length < K; idx++) {
    const m = order[idx];
    for (let kind = 0; kind < 2 && E.length < K; kind++) {
      const gr = new Float64Array(n), gi = new Float64Array(n);
      for (let a = 0; a < M; a++) {
        const uR = r.Vr[a * n + m], uI = r.Vi[a * n + m], vR = r.Vr[(M + a) * n + m], vI = r.Vi[(M + a) * n + m];
        if (kind === 0) {
          gr[a] = uR + vR; gi[a] = uI - vI; gr[M + a] = vR + uR; gi[M + a] = vI - uI;
        } else {
          gr[a] = -uI - vI; gi[a] = uR - vR; gr[M + a] = -vI - uI; gi[M + a] = vR - uR;
        }
      }
      const v = [gr, gi];
      for (const e of E) { const c = dotR(e, v); for (let j = 0; j < n; j++) { gr[j] -= c * e[0][j]; gi[j] -= c * e[1][j]; } }
      const nrm = Math.sqrt(dotR(v, v));
      if (nrm > 1e-7) { for (let j = 0; j < n; j++) { gr[j] /= nrm; gi[j] /= nrm; } E.push(v); }
    }
  }
  if (E.length < K) throw new Error(`majorana: only found ${E.length} of ${K} C-real zero modes`);
  //   Localise one Majorana onto each core via the K×K core-disc projector + Löwdin symmetric orthogonalisation
  const F = E.map(([gr, gi]) => fieldOf(gr.subarray(0, M), gi.subarray(0, M)));
  const Qraw = new Float64Array(K * K);
  for (let a = 0; a < K; a++) {
    const [xa, ya] = cores[a], W = new Float64Array(K * K);
    for (let c = 0; c < N; c++) {
      const x = c % Gs, y = (c / Gs) | 0;
      if (Math.hypot(mi(x - xa), mi(y - ya)) >= rw) continue;
      for (let b = 0; b < K; b++) {
        const br = F[b][0][c], bi = F[b][1][c];
        for (let d2 = b; d2 < K; d2++) { const v = 2 * (br * F[d2][0][c] + bi * F[d2][1][c]); W[b * K + d2] += v; if (d2 !== b) W[d2 * K + b] += v; }
      }
    }
    const ev = symEig(W, K);   /* largest eigenvalue is at index K - 1 */
    for (let b = 0; b < K; b++) Qraw[b * K + a] = ev.V[b * K + (K - 1)];
  }
  const Gram = new Float64Array(K * K);
  for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) { let s = 0; for (let k = 0; k < K; k++) s += Qraw[k * K + a] * Qraw[k * K + b]; Gram[a * K + b] = s; }
  const gev = symEig(Gram, K), Q = new Float64Array(K * K);
  for (let r2 = 0; r2 < K; r2++) for (let c2 = 0; c2 < K; c2++) {
    let s = 0;
    for (let p = 0; p < K; p++) {
      const invS = 1 / Math.sqrt(Math.max(1e-14, gev.d[p]));
      let t = 0; for (let q = 0; q < K; q++) t += Qraw[r2 * K + q] * gev.V[q * K + p];
      s += t * invS * gev.V[c2 * K + p];
    }
    Q[r2 * K + c2] = s;
  }
  const gammas = Array.from({ length: K }, (_, a) => {
    const gr = new Float64Array(n), gi = new Float64Array(n);
    for (let b = 0; b < K; b++) { const c = Q[b * K + a]; for (let j = 0; j < n; j++) { gr[j] += c * E[b][0][j]; gi[j] += c * E[b][1][j]; } }
    return [gr, gi];
  });
  //   Canonical deterministic sign per Majorana: peak real-space particle amplitude at its own core has positive real part (or positive imag if |Re| < 1e-6)
  const coreWeights = [];
  for (let a = 0; a < K; a++) {
    const [fr, fi] = fieldOf(gammas[a][0].subarray(0, M), gammas[a][1].subarray(0, M));
    const [xa, ya] = cores[a]; let best = -1, br = 1, bi = 0;
    for (let c = 0; c < N; c++) {
      const x = c % Gs, y = (c / Gs) | 0;
      if (Math.hypot(mi(x - xa), mi(y - ya)) >= rw) continue;
      const w = fr[c] * fr[c] + fi[c] * fi[c];
      if (w > best) { best = w; br = fr[c]; bi = fi[c]; }
    }
    if (br < -1e-6 || (Math.abs(br) <= 1e-6 && bi < 0)) {
      for (let j = 0; j < n; j++) { gammas[a][0][j] = -gammas[a][0][j]; gammas[a][1][j] = -gammas[a][1][j]; }
    }
    const ws = new Array(K).fill(0); let tot = 0;
    for (let c = 0; c < N; c++) {
      const x = c % Gs, y = (c / Gs) | 0, w = fr[c] * fr[c] + fi[c] * fi[c]; tot += w;
      for (let b = 0; b < K; b++) if (Math.hypot(mi(x - cores[b][0]), mi(y - cores[b][1])) < rw) ws[b] += w;
    }
    coreWeights.push(ws.map((w) => w / (tot || 1)));
  }
  //   Pfaffian / total-parity orientation lock (K = 4 or K = 2): build W = [γ₁,…,γ_K, f_{K/2+1},e_{K/2+1}, …, f_M,e_M] ∈ O(2M)
  //   in the interleaved real Majorana basis. Flipping γ_K when det(W) < 0 guarantees det(W) = +1 so physical even total fermion
  //   parity P_tot = +1 matches the canonical qubit convention (fixing S vs S† independently of arbitrary local peak signs).
  let detW = 1, gsParity = 0, pfZero = 0;
  if ((K === 4 || K === 2) && pos && pos.length >= M) {
    const s2 = Math.SQRT2, W = new Float64Array(n * n), kHalf = K >> 1;
    for (let j = 0; j < K; j++) {
      const gr = gammas[j][0], gi = gammas[j][1];
      for (let a = 0; a < M; a++) { W[(2 * a) * n + j] = s2 * gr[a]; W[(2 * a + 1) * n + j] = s2 * gi[a]; }
    }
    for (let k = kHalf; k < M; k++) {
      const m = pos[k], cF = K + 2 * (k - kHalf), cE = cF + 1;
      for (let a = 0; a < M; a++) {
        const uR = r.Vr[a * n + m], uI = r.Vi[a * n + m], vR = r.Vr[(M + a) * n + m], vI = r.Vi[(M + a) * n + m];
        W[(2 * a) * n + cF] = uI + vI; W[(2 * a + 1) * n + cF] = -uR + vR;
        W[(2 * a) * n + cE] = uR + vR; W[(2 * a + 1) * n + cE] = uI - vI;
      }
    }
    detW = _detSign(W, n);
    if (detW < 0) {
      for (let j = 0; j < n; j++) { gammas[K - 1][0][j] = -gammas[K - 1][0][j]; gammas[K - 1][1][j] = -gammas[K - 1][1][j]; }
      detW = 1;
    }
    if (apply0) {
      if (K === 4) {
        const Az = _projSkew4(apply0, gammas, n);
        pfZero = Az[0][1] * Az[2][3] - Az[0][2] * Az[1][3] + Az[0][3] * Az[1][2];
      } else {
        const hr = new Float64Array(n), hi = new Float64Array(n);
        apply0(gammas[1][0], gammas[1][1], hr, hi);
        let s = 0; for (let c = 0; c < n; c++) s += gammas[0][0][c] * hi[c] - gammas[0][1][c] * hr[c];
        pfZero = s;
      }
      gsParity = Math.abs(pfZero) > 1e-14 ? (pfZero > 0 ? 1 : -1) : 0;
    }
  }
  return { gammas, coreWeights, detW, gsParity, pfZero };
};

//   Exact SO(4) → SO(3)_Bloch → SU(2) map on the even-parity topological qubit {|00⟩, |11⟩} of 4 Majoranas (γ₁, γ₂, γ₃, γ₄):
//   X = −iγ₂γ₃ = −iγ₁γ₄,  Y = −iγ₃γ₁ = −iγ₂γ₄,  Z = −iγ₁γ₂ = −iγ₃γ₄  (self-dual 't Hooft 2-forms J_X, J_Y, J_Z).
//   For R with U γ_j U† = Σ_i R_{ij} γ_i, the Bloch rotation is M_{αβ} = −¼ Tr(J_α R J_β Rᵀ) ∈ SO(3), and U = cos(θ/2)I − i sin(θ/2)(n̂·σ) ∈ SU(2).
const _HOOFTS = [
  [[0, 0, 0, 1], [0, 0, 1, 0], [0, -1, 0, 0], [-1, 0, 0, 0]],   /* J_X: (1,2)=+1, (0,3)=+1 */
  [[0, 0, -1, 0], [0, 0, 0, 1], [1, 0, 0, 0], [0, -1, 0, 0]],   /* J_Y: (2,0)=+1, (1,3)=+1 */
  [[0, 1, 0, 0], [-1, 0, 0, 0], [0, 0, 0, 1], [0, 0, -1, 0]],   /* J_Z: (0,1)=+1, (2,3)=+1 */
];
//   Full 24-element single-qubit Clifford group C₁ / U(1) ≅ S₄ (1 identity, 3 Paulis, 6 π/2 turns, 6 face-diagonal π turns, 8 body-diagonal 2π/3 turns)
const _CLIFFORD24 = (() => {
  const mul2 = (A, B) => [0, 1].map((i) => [0, 1].map((j) => {
    let re = 0, im = 0;
    for (let k = 0; k < 2; k++) { re += A[i][k][0] * B[k][j][0] - A[i][k][1] * B[k][j][1]; im += A[i][k][0] * B[k][j][1] + A[i][k][1] * B[k][j][0]; }
    return [re, im];
  }));
  const rot = ([nx, ny, nz], a) => {
    const nn = Math.hypot(nx, ny, nz); nx /= nn; ny /= nn; nz /= nn;
    const c = Math.cos(a / 2), sn = Math.sin(a / 2);
    return [[[c, -sn * nz], [-sn * ny, -sn * nx]], [[sn * ny, -sn * nx], [c, sn * nz]]];
  };
  const I = rot([0, 0, 1], 0), X = rot([1, 0, 0], Math.PI), Y = rot([0, 1, 0], Math.PI), Z = rot([0, 0, 1], Math.PI);
  const S = rot([0, 0, 1], Math.PI / 2), Sd = rot([0, 0, 1], -Math.PI / 2);
  const SX = rot([1, 0, 0], Math.PI / 2), SXd = rot([1, 0, 0], -Math.PI / 2);
  const SY = rot([0, 1, 0], Math.PI / 2), SYd = rot([0, 1, 0], -Math.PI / 2);
  const H = rot([1, 0, 1], Math.PI);
  return [
    ["I", I],
    ["S (Rz +π/2)", S], ["S† (Rz −π/2)", Sd],
    ["Z (Rz π)", Z], ["X (bit-flip)", X], ["Y (Ry π)", Y],
    ["√X (Rx +π/2)", SX], ["√X† (Rx −π/2)", SXd],
    ["√Y (Ry +π/2)", SY], ["√Y† (Ry −π/2)", SYd],
    ["H", H], ["X·S", mul2(X, S)], ["S·X", mul2(S, X)],
    ["Z·H·Z", mul2(Z, mul2(H, Z))], ["S·H·S†", mul2(S, mul2(H, Sd))], ["S†·H·S", mul2(Sd, mul2(H, S))],
    ["H·S", mul2(H, S)], ["S·H", mul2(S, H)], ["H·S†", mul2(H, Sd)], ["S†·H", mul2(Sd, H)],
    ["Y·H·S", mul2(Y, mul2(H, S))], ["Y·S·H", mul2(Y, mul2(S, H))],
    ["Z·H·S", mul2(Z, mul2(H, S))], ["X·S·H", mul2(X, mul2(S, H))],
  ];
})();
export function majoranaQubitGate(R) {
  const blochOf = (A) => {
    const AT = Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (_, j) => A[j][i]));
    const AJAT = _HOOFTS.map((J) => _mat4Mul(_mat4Mul(A, J), AT));
    return Array.from({ length: 3 }, (_, a) => Array.from({ length: 3 }, (_, b) => {
      let tr = 0; for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) tr += _HOOFTS[a][i][k] * AJAT[b][k][i];
      return -0.25 * tr;
    }));
  };
  const detR = _det4(R);
  //   Raw Bloch map gives honest unitarity (drops as kept² under leakage); polar-projected R_orth ∈ O(4) removes shrinkage bias before angle/SU(2) extraction
  const Mraw = blochOf(R);
  let frob2Raw = 0; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) frob2Raw += Mraw[a][b] * Mraw[a][b];
  const unitarity = frob2Raw / 3;
  const pol = _polar4(R), Rorth = pol.U;
  const M = pol.minSv > 1e-9 ? blochOf(Rorth) : Mraw;
  const trM = M[0][0] + M[1][1] + M[2][2], cosT = Math.max(-1, Math.min(1, 0.5 * (trM - 1))), angle = Math.acos(cosT);
  let axis = [0, 0, 1];
  if (angle > 1e-6) {
    if (Math.PI - angle > 1e-3) {
      const d = 2 * Math.sin(angle); axis = [(M[2][1] - M[1][2]) / d, (M[0][2] - M[2][0]) / d, (M[1][0] - M[0][1]) / d];
      const nrm = Math.hypot(...axis); if (nrm > 1e-12) axis = axis.map((v) => v / nrm);
    } else {
      //   Near θ = π: symmetrised (M + Mᵀ + 2I)/4 = n̂ n̂ᵀ — off-diagonals carry factor 1/4 (not 1/2)
      const S = [
        [0.5 * (M[0][0] + 1), 0.25 * (M[0][1] + M[1][0]), 0.25 * (M[0][2] + M[2][0])],
        [0.25 * (M[1][0] + M[0][1]), 0.5 * (M[1][1] + 1), 0.25 * (M[1][2] + M[2][1])],
        [0.25 * (M[2][0] + M[0][2]), 0.25 * (M[2][1] + M[1][2]), 0.5 * (M[2][2] + 1)],
      ];
      const best = S[0][0] >= S[1][1] && S[0][0] >= S[2][2] ? 0 : (S[1][1] >= S[2][2] ? 1 : 2);
      const v = [S[0][best], S[1][best], S[2][best]], nrm = Math.hypot(...v);
      if (nrm > 1e-12) axis = v.map((x) => x / nrm);
      if (axis[0] < -1e-6 || (Math.abs(axis[0]) <= 1e-6 && (axis[1] < -1e-6 || (Math.abs(axis[1]) <= 1e-6 && axis[2] < 0)))) axis = axis.map((x) => -x);
    }
  }
  const c2 = Math.cos(angle / 2), s2 = Math.sin(angle / 2);
  //   U = [[c2 - i s2 nz,  -s2 ny - i s2 nx], [s2 ny - i s2 nx,  c2 + i s2 nz]]
  const U = [[[c2, -s2 * axis[2]], [-s2 * axis[1], -s2 * axis[0]]], [[s2 * axis[1], -s2 * axis[0]], [c2, s2 * axis[2]]]];
  const applyBloch = (v) => [M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2], M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2], M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]];
  const from0 = applyBloch([0, 0, 1]), fromPlus = applyBloch([1, 0, 0]), pFlip = 0.5 * (1 - from0[2]);
  //   Identify closest single-qubit Clifford gate across the full 24-element Clifford group by SU(2) trace fidelity |Tr(V†U)| / 2
  let gate = "R", fidelity = 0;
  for (const [nm, V] of _CLIFFORD24) {
    let trR = 0, trI = 0;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { trR += V[j][i][0] * U[j][i][0] + V[j][i][1] * U[j][i][1]; trI += V[j][i][0] * U[j][i][1] - V[j][i][1] * U[j][i][0]; }
    const f = 0.5 * Math.hypot(trR, trI);
    if (f > fidelity) { fidelity = f; gate = nm; }
  }
  const isClifford = fidelity >= 0.95 && unitarity >= 0.75 && detR > 0.5 && pol.detOrth > 0 && pol.minSv >= 0.65;
  return { M, Mraw, U, angle, axis, from0, fromPlus, pFlip, gate, fidelity, unitarity, detR, detOrth: pol.detOrth, minSv: pol.minSv, orthErr: pol.orthErr, Rorth, isClifford };
}

const _majQuadPath = (S, d, mode = "exchange", nEx = 1, gates = null, ryFrac = 0.68) => {
  const { cx, cy, Gs } = S, h = d / 2, ry = ryFrac * h, bx = 0.82 * h, smooth = (u) => { const c = Math.max(0, Math.min(1, u)); return c - Math.sin(2 * Math.PI * c) / (2 * Math.PI); };
  const base = [[cx - h, cy - h, 1], [cx + h, cy - h, 1], [cx + h, cy + h, -1], [cx - h, cy + h, -1]];
  if (mode === "magnus") {
    //   Unpinned C4-symmetric torus constellation: 2 +1 vortices at (cx ± d/2, cy), 2 -1 antivortices at (cx - Gs/2, cy) and (cx, cy - Gs/2) (force-free C4 saddles, ZERO pins, NO clamp on d).
    const baseM = [[cx + h, cy, 1], [cx - h, cy, 1], [cx - Gs / 2, cy, -1], [cx, cy - Gs / 2, -1]];
    return (u) => {
      const ph = Math.PI * u, ca = Math.cos(ph), sa = Math.sin(ph);
      return [[cx + h * ca, cy + h * sa, 1], [cx - h * ca, cy - h * sa, 1], baseM[2], baseM[3]];
    };
  }
  if (mode === "magnus-bowl") {
    //   Medium bowl-trap orbit: 2 same-sign +1 vortices inside the harmonic bowl V_bowl(r) = (r/R_tf)^2 (ZERO antivortices, ZERO pins, ZERO torus flux).
    return (u) => {
      const ph = Math.PI * u, ca = Math.cos(ph), sa = Math.sin(ph);
      return [[cx + h * ca, cy + h * sa, 1], [cx - h * ca, cy - h * sa, 1]];
    };
  }
  const one = (md, u, mult) => {
    if (md === "rest") return base;
    const s = smooth(u);
    if (md === "exchange" || md === "double") {
      const ph = Math.PI * (md === "double" ? 2 * mult : mult) * s, ca = Math.cos(ph), sa = Math.sin(ph);
      return [[cx - h * ca, cy - h - ry * sa, 1], [cx + h * ca, cy - h + ry * sa, 1], base[2], base[3]];
    }
    if (md === "exchange-b") {
      const ph = Math.PI * mult * s, ca = Math.cos(ph), sa = Math.sin(ph);
      return [base[0], base[1], [cx + h * ca, cy + h + ry * sa, -1], [cx - h * ca, cy + h - ry * sa, -1]];
    }
    if (md === "x-gate" || md === "flip") {
      const ph = 2 * Math.PI * mult * s, ca = Math.cos(ph), sa = Math.sin(ph);
      return [base[0], [cx + h + bx * sa, cy - h * ca, 1], [cx + h - bx * sa, cy + h * ca, -1], base[3]];
    }
    return base;
  };
  if (mode === "seq" || Array.isArray(gates)) {
    const seq = Array.isArray(gates) && gates.length ? gates : ["exchange", "x-gate"];
    return (u) => { const c = Math.max(0, Math.min(1, u)), k = Math.min(seq.length - 1, Math.floor(c * seq.length)), ul = c * seq.length - k; return one(seq[k], ul, 1); };
  }
  return (u) => one(mode, u, nEx);
};

//   Derive ALL superfluid & gap-equation parameters directly from the medium's static BdG Hamiltonian (ZERO free constants):
//   - Contact chiral p+ip attraction U_p from uniform BdG gap equation 1/U_p = (1/2N) Σ_k |d_k|^2 / E_k
//   - Superfluid phase-twist stiffness J_s from BCS phase-twist energy (cross-checked via finite twist JsFinite)
//   - Cooper-pair stiffness c_pair = J_s / (4 n_f), medium dispersion calibration s_weight = c_pair / c_bare
//   - Vortex healing length xi_GL = xi_BdG / sqrt(2), nonlinearity g_nl = c_pair / xi_GL^2, exact gap coupling g_gap = g_nl * (U_p / D0)
const _majDeriveMediumFluid = (S) => {
  const { Gs, Gm, sMul, N, M, B, D0, Em } = S, hk = 2 * Math.PI / Gm;
  let invUp = 0, nf = 0, jsSum = 0, e0Twist = 0, e1Twist = 0;
  for (let a = 0; a < M; a++) {
    const xi = B[a].xi, d2 = B[a].d[0] * B[a].d[0] + B[a].d[1] * B[a].d[1];
    const Ek = Math.hypot(xi, D0 * Math.sqrt(d2));
    invUp += 0.5 * d2 / Math.max(1e-12, Ek);
    const nk = 0.5 * (1 - xi / Math.max(1e-12, Ek));
    nf += nk;
    const gx = B[a].mx * sMul, gy = B[a].my * sMul;
    const d2x = (Em(gx + 1, gy) + Em(gx - 1, gy) - 2 * Em(gx, gy)) / (hk * hk);
    const d2y = (Em(gx, gy + 1) + Em(gx, gy - 1) - 2 * Em(gx, gy)) / (hk * hk);
    jsSum += nk * 0.5 * (d2x + d2y);
    e0Twist += xi - Ek;
    const ep = Em(gx + 1, gy) - S.mu, em = Em(gx - 1, gy) - S.mu;
    const xAvg = 0.5 * (ep + em);
    e1Twist += xAvg - Math.hypot(xAvg, D0 * Math.sqrt(d2));
  }
  const Up = invUp > 1e-12 ? N / invUp : 1;
  const nfDens = Math.max(1e-6, nf / N);
  const Js = Math.max(1e-6, jsSum / N);
  const JsFinite = Math.max(0, (e1Twist - e0Twist) / (N * hk * hk));
  const cPair = Js / (4 * nfDens);
  const e0m = Em(0, 0), q1 = 2 * Math.PI / Gs;
  const cBare = Math.max(1e-6, 0.5 * ((Em(1, 0) - e0m) + (Em(0, 1) - e0m)) / (q1 * q1));
  const sWeight = cPair / cBare;
  const xiGL = S.xi / Math.SQRT2;
  const gNL = cPair / Math.max(1e-6, xiGL * xiGL);
  const gGapDerived = D0 > 0 ? gNL * (Up / D0) : gNL;
  return { Up, nfDens, Js, JsFinite, cPair, cBare, sWeight, xiGL, gNL, gGapDerived };
};

//   Exact variational chiral p+ip gap equation from a set of occupied quasiparticle spinors (E_m > 0):
//   kappa(x) = -(N/2) Σ_{E_m > 0} [ (d* v_m*)(x) u_m(x) - v_m*(x) (d* u_m)(x) ],  Delta(x) = U_p * kappa(x)
//   (using FFT-normalised u(x) = IFFT(u_k) which carries 1/N so N * u * (d* v*) has exact 1/N bulk scaling).
const _majGapFromSea = (S, states, Up, DrOut, DiOut, bufs = null) => {
  const { Gs, N, M, B, kIdx } = S;
  const ur = bufs ? bufs[0] : new Float64Array(N), ui = bufs ? bufs[1] : new Float64Array(N);
  const dur = bufs ? bufs[2] : new Float64Array(N), dui = bufs ? bufs[3] : new Float64Array(N);
  const vr = bufs ? bufs[4] : new Float64Array(N), vi = bufs ? bufs[5] : new Float64Array(N);
  const dvr = bufs ? bufs[6] : new Float64Array(N), dvi = bufs ? bufs[7] : new Float64Array(N);
  DrOut.fill(0); DiOut.fill(0);
  const sc = -0.5 * N * Up;
  for (let m = 0; m < states.length; m++) {
    const stR = states[m][0], stI = states[m][1];
    ur.fill(0); ui.fill(0); dur.fill(0); dui.fill(0);
    vr.fill(0); vi.fill(0); dvr.fill(0); dvi.fill(0);
    for (let a = 0; a < M; a++) {
      const qk = kIdx[a], d0 = B[a].d[0], d1 = -B[a].d[1];   /* conj(d_a) */
      const uR = stR[a], uI = stI[a], vR = stR[M + a], vI = -stI[M + a];   /* conj(v_a) */
      ur[qk] = uR; ui[qk] = uI;
      dur[qk] = d0 * uR - d1 * uI; dui[qk] = d0 * uI + d1 * uR;
      vr[qk] = vR; vi[qk] = vI;
      dvr[qk] = d0 * vR - d1 * vI; dvi[qk] = d0 * vI + d1 * vR;
    }
    _fft2d(ur, ui, Gs, true); _fft2d(dur, dui, Gs, true);
    _fft2d(vr, vi, Gs, true); _fft2d(dvr, dvi, Gs, true);
    for (let c = 0; c < N; c++) {
      const ar = dvr[c] * ur[c] - dvi[c] * ui[c] - (vr[c] * dur[c] - vi[c] * dui[c]);
      const ai = dvr[c] * ui[c] + dvi[c] * ur[c] - (vr[c] * dui[c] + vi[c] * dur[c]);
      DrOut[c] += sc * ar; DiOut[c] += sc * ai;
    }
  }
};

//   Measure the static-BdG emergent vortex core healing length xi_h from one self-consistent chiral p+ip gap pass:
//   fits |Delta_sc(r)| / Delta_bulk = tanh(r / xi_core) around core 0 (should sit near xi_BdG / sqrt(2)).
const _majStaticBdGCore = (S, rEig, pos, cores, Up) => {
  const { Gs, N, M, n, mi } = S;
  const sea = [];
  for (let k = 0; k < pos.length; k++) {
    const m = pos[k], sr = new Float64Array(n), si = new Float64Array(n);
    for (let j = 0; j < n; j++) { sr[j] = rEig.Vr[j * n + m]; si[j] = rEig.Vi[j * n + m]; }
    sea.push([sr, si]);
  }
  const DrSc = new Float64Array(N), DiSc = new Float64Array(N);
  _majGapFromSea(S, sea, Up, DrSc, DiSc);
  const [x0, y0] = cores[0];
  let bulkSum = 0, bulkCnt = 0;
  for (let y = 0; y < Gs; y++) for (let x = 0; x < Gs; x++) {
    let minR = Infinity;
    for (let a = 0; a < cores.length; a++) { const rr = Math.hypot(mi(x - cores[a][0]), mi(y - cores[a][1])); if (rr < minR) minR = rr; }
    if (minR > 3.5) { bulkSum += Math.hypot(DrSc[y * Gs + x], DiSc[y * Gs + x]); bulkCnt++; }
  }
  const dBulk = bulkCnt ? bulkSum / bulkCnt : S.D0;
  //   Estimate core slope via points in 0.4 <= r <= 3.0 around core 0 where 0.15 < |Delta|/dBulk < 0.85
  let xiSum = 0, xiCnt = 0;
  for (let y = 0; y < Gs; y++) for (let x = 0; x < Gs; x++) {
    const rr = Math.hypot(mi(x - x0), mi(y - y0));
    if (rr < 0.4 || rr > 3.0) continue;
    const amp = Math.hypot(DrSc[y * Gs + x], DiSc[y * Gs + x]) / Math.max(1e-12, dBulk);
    if (amp > 0.15 && amp < 0.85) { xiSum += rr / Math.atanh(amp); xiCnt++; }
  }
  const xiCoreBdG = xiCnt ? xiSum / xiCnt : S.xi / Math.SQRT2;
  return { DrSc, DiSc, dBulk, dBulkRatio: dBulk / Math.max(1e-12, S.D0), xiCoreBdG };
};

//   AHC Medium-Native Pair-Field Superfluid (shared medium IFS dispersion E_pair(k - A) = s_weight * eps_med(k - A), exact medium proper time fluidScale = 1):
//   (gamma + i*alpha) d_tau psi = -E_pair(k - A) psi + g_nl * (1 - |psi|^2 - V_bowl - V_pin - V_dis) psi + g_gap * delta_kappa_M(x,tau) + eta(x,tau).
const _majFluxA = (S, pins) => {
  const { Gs, cx, cy } = S;
  let sx = 0, sy = 0;
  for (let a = 0; a < pins.length; a++) {
    const s = pins[a][2] >= 0 ? 1 : -1;
    sx += s * (pins[a][1] - cy);
    sy -= s * (pins[a][0] - cx);
  }
  const f = 2 * Math.PI / (Gs * Gs);
  return [f * sx, f * sy];
};
const _majDetectVortices = (S, pr, pi, pins, maxR = Infinity) => {
  const { Gs, cx, cy, mi } = S, found = [];
  const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a <= -Math.PI) a += 2 * Math.PI; return a; };
  for (let y = 0; y < Gs; y++) for (let x = 0; x < Gs; x++) {
    if (maxR < Infinity && Math.hypot(mi(x + 0.5 - cx), mi(y + 0.5 - cy)) > maxR) continue;
    const y1 = (y + 1) % Gs, x1 = (x + 1) % Gs;
    const c00 = y * Gs + x, c10 = y * Gs + x1, c11 = y1 * Gs + x1, c01 = y1 * Gs + x;
    const p00 = Math.atan2(pi[c00], pr[c00]);
    const p10 = Math.atan2(pi[c10], pr[c10]);
    const p11 = Math.atan2(pi[c11], pr[c11]);
    const p01 = Math.atan2(pi[c01], pr[c01]);
    const w = wrap(p10 - p00) + wrap(p11 - p10) + wrap(p01 - p11) + wrap(p00 - p01);
    const q = Math.round(w / (2 * Math.PI));
    if (q !== 0) {
      const mr = 0.25 * (pr[c00] + pr[c10] + pr[c11] + pr[c01]), mi0 = 0.25 * (pi[c00] + pi[c10] + pi[c11] + pi[c01]);
      const axr = 0.5 * ((pr[c10] - pr[c00]) + (pr[c11] - pr[c01])), axi = 0.5 * ((pi[c10] - pi[c00]) + (pi[c11] - pi[c01]));
      const ayr = 0.5 * ((pr[c01] - pr[c00]) + (pr[c11] - pr[c10])), ayi = 0.5 * ((pi[c01] - pi[c00]) + (pi[c11] - pi[c10]));
      const det = axr * ayi - axi * ayr;
      let du = 0, dv = 0;
      if (Math.abs(det) > 1e-12) {
        du = Math.max(-0.5, Math.min(0.5, -(ayi * mr - ayr * mi0) / det));
        dv = Math.max(-0.5, Math.min(0.5, -(-axi * mr + axr * mi0) / det));
      }
      found.push([((x + 0.5 + du) % Gs + Gs) % Gs, ((y + 0.5 + dv) % Gs + Gs) % Gs, q]);
    }
  }
  let lagSum = 0, lagMax = 0, matched = 0;
  const cores = (pins || []).map(([px, py, ps]) => {
    let bestD = Infinity, best = null;
    for (const [vx, vy, vq] of found) {
      if ((vq > 0 ? 1 : -1) !== (ps >= 0 ? 1 : -1)) continue;
      const d = Math.hypot(mi(vx - px), mi(vy - py));
      if (d < bestD) { bestD = d; best = [vx, vy, vq]; }
    }
    if (best) { lagSum += bestD; if (bestD > lagMax) lagMax = bestD; matched++; return best; }
    return [px, py, ps];
  });
  return { vortices: found, nVortices: found.length, cores, lagMean: matched ? lagSum / matched : 0, lagMax, matched };
};
const _majFluidCreate = (S, cores0, opts = {}) => {
  const { Gs, N, M, n, D0, mi, B, kIdx } = S;
  const derived = opts.derived || _majDeriveMediumFluid(S);
  let gamma = opts.gamma ?? 0.78, alpha = opts.alpha ?? -Math.sqrt(1 - 0.78 * 0.78);
  let cDen = gamma * gamma + alpha * alpha, cr = gamma / cDen, ci = -alpha / cDen;
  //   Shared medium IFS dispersion band eps_med(k) = max(0, E(k) - E(0)) sampled at native Gm x Gm modes (ZERO textbook k^2, matching living P2 slot directly!)
  const e0 = S.Em(0, 0), epsGrid = new Float64Array(N), halfGs = Gs >> 1;
  for (let my = 0; my < Gs; my++) {
    const sy = my >= halfGs ? my - Gs : my;
    for (let mx = 0; mx < Gs; mx++) {
      const sx = mx >= halfGs ? mx - Gs : mx;
      epsGrid[my * Gs + mx] = Math.max(0, S.Em(sx, sy) - e0);
    }
  }
  const xiBdG = S.xi;
  //   Derived directly from static BdG (ZERO hand-tuned sPair, ZERO 0.14*d cap): xi_h = xi_BdG / sqrt(2), g_nl = c_pair / xi_h^2, sPair = c_pair / c_bare
  const xiHeal = opts.xiF ?? derived.xiGL;
  const sPair = derived.sWeight;
  const gNL = opts.gNL ?? (derived.cPair / Math.max(1e-6, xiHeal * xiHeal));
  const V0 = opts.V0 ?? 3.5, wp = opts.wp ?? 1.7, inv2w2 = 1 / (2 * wp * wp);
  const backReact = opts.backReact !== false;
  //   Pure chiral p+ip gap equation produces zero ad-hoc density term (gFb = 0) and exact gap coupling g_gap = g_nl * (U_p / D0)
  const gFb = backReact ? (opts.gFb ?? 0.0) : 0;
  const gGap = backReact ? (opts.gGap ?? (D0 > 0 ? gNL * (derived.Up / D0) : gNL)) : 0;
  const disorder = Math.max(0, +opts.disorder || 0), noise = Math.max(0, +opts.noise || 0);
  let rng = ((opts.seed | 0) || 1) >>> 0;
  const nextRand = () => { rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0; return (rng + 0.5) / 4294967296; };
  const nextGauss = () => { const u1 = Math.max(1e-12, nextRand()), u2 = nextRand(); return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2); };
  const vDis = new Float64Array(N);
  if (opts.vBowl && opts.vBowl.length === N) {
    for (let c = 0; c < N; c++) vDis[c] = opts.vBowl[c];
  }
  if (disorder > 0) {
    const dr = new Float64Array(N), di = new Float64Array(N), kCut = Math.min(6, (Gs >> 1) - 1);
    for (let my = -kCut; my <= kCut; my++) for (let mx = -kCut; mx <= kCut; mx++) {
      if (!mx && !my) continue;
      if (mx * mx + my * my > kCut * kCut) continue;
      const qk = ((my % Gs) + Gs) % Gs * Gs + ((mx % Gs) + Gs) % Gs;
      const w = 1 / (1 + 0.25 * (mx * mx + my * my));
      dr[qk] = w * nextGauss(); di[qk] = w * nextGauss();
    }
    _fft2d(dr, di, Gs, true);
    let mean = 0; for (let c = 0; c < N; c++) mean += dr[c]; mean /= N;
    let var2 = 0; for (let c = 0; c < N; c++) { const v = dr[c] - mean; var2 += v * v; }
    const sc = var2 > 0 ? disorder / Math.sqrt(var2 / N) : 0;
    for (let c = 0; c < N; c++) vDis[c] += (dr[c] - mean) * sc;
  }
  const [DrInit, DiInit] = opts.bowlRtf ? S.pairFieldBowl(cores0, opts.bowlRtf) : S.pairFieldCores(cores0);
  const pr = new Float64Array(N), pi = new Float64Array(N);
  const invD0 = D0 > 0 ? 1 / D0 : 1;
  for (let c = 0; c < N; c++) { pr[c] = DrInit[c] * invD0; pi[c] = DiInit[c] * invD0; }
  const DrBuf = new Float64Array(N), DiBuf = new Float64Array(N), prevR = new Float64Array(N), prevI = new Float64Array(N);
  //   Equilibrium-subtracted, manifold-projected chiral p+ip zero-mode back-reaction: delta_kappa_M = kappa_M[V_proj] - kappa_M[Gframe]
  const fbN = new Float64Array(N), fbKr = new Float64Array(N), fbKi = new Float64Array(N);
  const _uR = Array.from({ length: 4 }, () => new Float64Array(N)), _uI = Array.from({ length: 4 }, () => new Float64Array(N));
  const _dR = Array.from({ length: 4 }, () => new Float64Array(N)), _dI = Array.from({ length: 4 }, () => new Float64Array(N));
  const computeKappaM = (vecs, outR, outI) => {
    outR.fill(0); outI.fill(0);
    const K = vecs.length;
    if (K < 2) return;
    for (let m = 0; m < K; m++) {
      const ur = _uR[m], ui = _uI[m], dr = _dR[m], di = _dI[m];
      ur.fill(0); ui.fill(0); dr.fill(0); di.fill(0);
      const vr = vecs[m][0], vi = vecs[m][1];
      for (let a = 0; a < M; a++) {
        const qk = kIdx[a], r = vr[a], im = vi[a], d0 = B[a].d[0], d1 = -B[a].d[1];   /* conj(d_a) */
        ur[qk] = r; ui[qk] = im;
        dr[qk] = d0 * r - d1 * im; di[qk] = d0 * im + d1 * r;
      }
      _fft2d(ur, ui, Gs, true);
      _fft2d(dr, di, Gs, true);
    }
    //   Exact 1/2 occupation-weighted Majorana cross-pairing: kappa_M(x) = +(i N / 2) Σ_p [ u_{2p}(d* u_{2p+1}) - u_{2p+1}(d* u_{2p}) ]
    const sc = 0.5 * N;
    for (let p = 0; p + 1 < K; p += 2) {
      const u0r = _uR[p], u0i = _uI[p], d0r = _dR[p], d0i = _dI[p];
      const u1r = _uR[p + 1], u1i = _uI[p + 1], d1r = _dR[p + 1], d1i = _dI[p + 1];
      for (let c = 0; c < N; c++) {
        const tr = (u0r[c] * d1r[c] - u0i[c] * d1i[c]) - (u1r[c] * d0r[c] - u1i[c] * d0i[c]);
        const ti = (u0r[c] * d1i[c] + u0i[c] * d1r[c]) - (u1r[c] * d0i[c] + u1i[c] * d0r[c]);
        //   Multiply by +i * sc: (+i)*(tr + i*ti) = -ti + i*tr
        outR[c] += -sc * ti;
        outI[c] += sc * tr;
      }
    }
  };
  const _kProjR = new Float64Array(N), _kProjI = new Float64Array(N), _kEqR = new Float64Array(N), _kEqI = new Float64Array(N);
  const sampleEps = (fx, fy) => {
    const gx = ((fx % Gs) + Gs) % Gs, gy = ((fy % Gs) + Gs) % Gs;
    const x0 = Math.floor(gx), y0 = Math.floor(gy), x1 = (x0 + 1) % Gs, y1 = (y0 + 1) % Gs;
    const tx = gx - x0, ty = gy - y0;
    return (1 - tx) * (1 - ty) * epsGrid[y0 * Gs + x0] + tx * (1 - ty) * epsGrid[y0 * Gs + x1] + (1 - tx) * ty * epsGrid[y1 * Gs + x0] + tx * ty * epsGrid[y1 * Gs + x1];
  };
  const nlHalf = (pins, h, withNoise) => {
    const np = pins ? pins.length : 0, nSig = withNoise && noise > 0 ? noise * Math.sqrt(h) : 0;
    for (let y = 0; y < Gs; y++) for (let x = 0; x < Gs; x++) {
      const c = y * Gs + x;
      let V = vDis[c] + (gFb > 0 ? gFb * fbN[c] : 0);
      for (let a = 0; a < np; a++) {
        const dx = mi(x - pins[a][0]), dy = mi(y - pins[a][1]);
        V += V0 * Math.exp(-(dx * dx + dy * dy) * inv2w2);
      }
      const g = gNL * (1 - V), r = pr[c], im = pi[c], I0 = r * r + im * im;
      //   Exact cancellation-free analytic integral of d psi/dt = (cr + i*ci)*(g - g_nl*|psi|^2)*psi for all g and cr >= 0
      const xg = Math.max(-40, Math.min(40, 2 * cr * g * h));
      const phi1 = Math.abs(xg) < 1e-4 ? (1 + xg * (0.5 + xg * (1 / 6 + xg / 24))) : Math.expm1(xg) / xg;
      const u = Math.max(0, 2 * cr * gNL * h * I0 * phi1);
      const psi1 = u < 1e-4 ? (1 - u * (0.5 - u * (1 / 3 - 0.25 * u))) : Math.log1p(u) / u;
      const s = Math.exp(0.5 * xg) / Math.sqrt(1 + u);
      const dph = ci * h * (g - gNL * I0 * phi1 * psi1), cs = Math.cos(dph), sn = Math.sin(dph);
      let nr = s * (cs * r - sn * im), ni = s * (sn * r + cs * im);
      if (gGap > 0) {
        //   Variational equilibrium-subtracted gap feedback: +(cr + i*ci) * gGap * delta_kappa_M
        const kr = fbKr[c], ki = fbKi[c];
        nr += gGap * h * (cr * kr - ci * ki);
        ni += gGap * h * (cr * ki + ci * kr);
      }
      if (nSig > 0) { nr += nSig * nextGauss(); ni += nSig * nextGauss(); }
      pr[c] = nr; pi[c] = ni;
    }
  };
  const linStep = (ax, ay, dt) => {
    const shX = ax * Gs / (2 * Math.PI), shY = ay * Gs / (2 * Math.PI);
    _fft2d(pr, pi, Gs, false);
    for (let my = 0; my < Gs; my++) {
      for (let mx = 0; mx < Gs; mx++) {
        const c = my * Gs + mx;
        const ep = sPair * sampleEps(mx - shX, my - shY);
        const em = Math.exp(-Math.min(40, cr * ep * dt));
        const ang = -ci * ep * dt, cs = Math.cos(ang), sn = Math.sin(ang);
        const ar = pr[c], ai = pi[c];
        pr[c] = em * (cs * ar - sn * ai); pi[c] = em * (sn * ar + cs * ai);
      }
    }
    _fft2d(pr, pi, Gs, true);
  };
  const fl = {
    Gs, N, D0, gamma, alpha, xiF: xiHeal, xiHeal, xiBdG,
    Up: derived.Up, nfDens: derived.nfDens, Js: derived.Js, JsFinite: derived.JsFinite,
    cPair: derived.cPair, cBare: derived.cBare, sWeight: derived.sWeight, sPair, gNL, epsGrid,
    V0, wp, inv2w2, cr, ci, backReact, gFb, gGap, disorder, noise, vDis, vBowl: !!(opts.vBowl && opts.vBowl.length === N),
    pr, pi, fbN, fbKr, fbKi, fbCoreDep: 0, fbGapNorm: 0, phiGlobal: 0, pins: cores0,
    getRng: () => rng,
    setRng: (v) => { rng = v >>> 0; },
    setDamping: (gNew, aNew) => {
      gamma = gNew; alpha = aNew;
      cDen = gamma * gamma + alpha * alpha; cr = gamma / cDen; ci = -alpha / cDen;
      fl.gamma = gamma; fl.alpha = alpha; fl.cr = cr; fl.ci = ci;
    },
    setBackReaction: (V, Gframe = null, Udyn = null) => {
      fbN.fill(0); fbKr.fill(0); fbKi.fill(0); fl.fbCoreDep = 0; fl.fbGapNorm = 0;
      if (!V || V.length < 2) return;
      const K = V.length;
      if (Gframe && Gframe.length === K && (K === 2 || K === 4)) {
        //   Polar-project V onto the normalized instantaneous zero-mode manifold Gframe so leaked continuum components
        //   (and their norm loss) CANNOT feed back, and subtract the smooth adiabatic equilibrium pairing
        //   J_eq = U_dyn · J_0 · U_dyn^T so dynamical phase commutes out with zero branch-cut jumps.
        const J0 = K === 4
          ? [[0, 1, 0, 0], [-1, 0, 0, 0], [0, 0, 0, 1], [0, 0, -1, 0]]
          : [[0, 1], [-1, 0]];
        const O = Array.from({ length: K }, (_, i) => Array.from({ length: K }, (_, j) => {
          let d2 = 0;
          const gr = Gframe[i][0], gi = Gframe[i][1], vr = V[j][0], vi = V[j][1];
          for (let q = 0; q < n; q++) d2 += gr[q] * vr[q] + gi[q] * vi[q];
          return d2;
        }));
        const Q = K === 4 ? _polar4(O).U : _polar2(O);
        const U = (Udyn && Udyn.length === K) ? Udyn : Array.from({ length: K }, (_, i) => Array.from({ length: K }, (_, j) => (i === j ? 1 : 0)));
        //   Evolved pairing matrix Jcur = Q J0 Q^T minus smooth adiabatic equilibrium Jeq = U J0 U^T
        const dJ = Array.from({ length: K }, () => new Array(K).fill(0));
        let maxDJ = 0;
        for (let a = 0; a < K; a++) for (let b = a + 1; b < K; b++) {
          let jc = 0, je = 0;
          for (let p = 0; p < K; p++) for (let q = 0; q < K; q++) {
            const jpq = J0[p][q];
            if (!jpq) continue;
            jc += Q[a][p] * jpq * Q[b][q];
            je += U[a][p] * jpq * U[b][q];
          }
          const dv = jc - je;
          dJ[a][b] = dv; dJ[b][a] = -dv;
          if (Math.abs(dv) > maxDJ) maxDJ = Math.abs(dv);
        }
        if (maxDJ < 1e-12) return;
        for (let m = 0; m < K; m++) {
          const ur = _uR[m], ui = _uI[m], dr = _dR[m], di = _dI[m];
          ur.fill(0); ui.fill(0); dr.fill(0); di.fill(0);
          const vr = Gframe[m][0], vi = Gframe[m][1];
          for (let a = 0; a < M; a++) {
            const qk = kIdx[a], r = vr[a], im = vi[a], d0 = B[a].d[0], d1 = -B[a].d[1];
            ur[qk] = r; ui[qk] = im;
            dr[qk] = d0 * r - d1 * im; di[qk] = d0 * im + d1 * r;
          }
          _fft2d(ur, ui, Gs, true);
          _fft2d(dr, di, Gs, true);
        }
        const sc = 0.5 * N;
        for (let a = 0; a < K; a++) for (let b = a + 1; b < K; b++) {
          const w = dJ[a][b];
          if (Math.abs(w) < 1e-12) continue;
          const u0r = _uR[a], u0i = _uI[a], d0r = _dR[a], d0i = _dI[a];
          const u1r = _uR[b], u1i = _uI[b], d1r = _dR[b], d1i = _dI[b];
          const sw = sc * w;
          for (let c = 0; c < N; c++) {
            const tr = (u0r[c] * d1r[c] - u0i[c] * d1i[c]) - (u1r[c] * d0r[c] - u1i[c] * d0i[c]);
            const ti = (u0r[c] * d1i[c] + u0i[c] * d1r[c]) - (u1r[c] * d0i[c] + u1i[c] * d0r[c]);
            fbKr[c] += -sw * ti;
            fbKi[c] += sw * tr;
          }
        }
        let kSum2 = 0;
        for (let c = 0; c < N; c++) kSum2 += fbKr[c] * fbKr[c] + fbKi[c] * fbKi[c];
        fl.fbGapNorm = gGap * Math.sqrt(kSum2 / N);
      } else {
        computeKappaM(V, fbKr, fbKi);
        let kSum2 = 0;
        for (let c = 0; c < N; c++) kSum2 += fbKr[c] * fbKr[c] + fbKi[c] * fbKi[c];
        fl.fbGapNorm = gGap * Math.sqrt(kSum2 / N);
      }
    },
    delta: () => { for (let c = 0; c < N; c++) { DrBuf[c] = D0 * pr[c]; DiBuf[c] = D0 * pi[c]; } return [DrBuf, DiBuf]; },
    step: (pins, dtTotal, withNoise = true, fluxOverride = null) => {
      fl.pins = pins;
      if (!(dtTotal > 0)) return;
      const [ax, ay] = fluxOverride || _majFluxA(S, pins);
      const dtMax = Math.min(0.4, 0.25 / Math.max(0.1, gNL));
      const ns = Math.max(1, Math.ceil(dtTotal / dtMax)), dt = dtTotal / ns;
      for (let s = 0; s < ns; s++) {
        prevR.set(pr); prevI.set(pi);
        nlHalf(pins, 0.5 * dt, withNoise);
        linStep(ax, ay, dt);
        nlHalf(pins, 0.5 * dt, withNoise);
        let re = 0, im = 0;
        for (let c = 0; c < N; c++) { re += prevR[c] * pr[c] + prevI[c] * pi[c]; im += prevR[c] * pi[c] - prevI[c] * pr[c]; }
        if (re * re + im * im > 1e-24) fl.phiGlobal += Math.atan2(im, re);
      }
    },
    detect: (pins = fl.pins, maxR = Infinity) => _majDetectVortices(S, pr, pi, pins, maxR),
    pairFine: (Gf) => {
      const fr = Float64Array.from(pr), fi = Float64Array.from(pi);
      _fft2d(fr, fi, Gs, false);
      const ur = new Float64Array(Gf * Gf), ui = new Float64Array(Gf * Gf), half = Gs >> 1, sc = (Gf * Gf) / N;
      for (let my = -half; my < half; my++) for (let mx = -half; mx < half; mx++) {
        const src = ((my + Gs) % Gs) * Gs + ((mx + Gs) % Gs);
        const dst = ((my + Gf) % Gf) * Gf + ((mx + Gf) % Gf);
        ur[dst] = fr[src] * sc; ui[dst] = fi[src] * sc;
      }
      _fft2d(ur, ui, Gf, true);
      const out = new Float32Array(2 * Gf * Gf);
      for (let c = 0; c < Gf * Gf; c++) { out[2 * c] = D0 * ur[c]; out[2 * c + 1] = D0 * ui[c]; }
      return out;
    },
  };
  if (opts.unpinnedRelax) {
    //   Zero-pin phase-locked amplitude relaxation: heals core profiles to exact medium dispersion without radial drift or pinning potentials,
    //   followed by 5 brief unlocked steps so the phase & amplitude settle freely with ZERO pins.
    const gSave = gamma, aSave = alpha;
    fl.setDamping(1.0, 0.0);
    const ph0 = new Float64Array(N);
    for (let c = 0; c < N; c++) ph0[c] = Math.atan2(pi[c], pr[c]);
    const rFlux = opts.relaxFlux || [0, 0];
    const tRel = opts.relaxTime ?? (6.0 / Math.max(1e-4, gNL));
    const nRel = Math.max(12, Math.ceil(tRel / 0.5)), hRel = tRel / nRel;
    for (let s = 0; s < nRel; s++) {
      nlHalf([], 0.5 * hRel, false);
      linStep(rFlux[0], rFlux[1], hRel);
      nlHalf([], 0.5 * hRel, false);
      for (let c = 0; c < N; c++) {
        const amp = Math.hypot(pr[c], pi[c]);
        pr[c] = amp * Math.cos(ph0[c]); pi[c] = amp * Math.sin(ph0[c]);
      }
    }
    const hFree = 0.03 / Math.max(1e-4, gNL);
    for (let s = 0; s < 5; s++) fl.step([], hFree, false, rFlux);
    fl.setDamping(gSave, aSave);
    fl.phiGlobal = 0;
  } else {
    const relaxSteps = opts.relaxSteps ?? 60;
    if (relaxSteps > 0) {
      const gSave = gamma, aSave = alpha;
      fl.setDamping(1.0, 0.0);
      const rPins = opts.relaxPins || cores0, rFlux = opts.relaxFlux || _majFluxA(S, cores0);
      fl.step(rPins, Math.max(relaxSteps * 0.10, 4.0 / Math.max(0.05, gNL)), false, rFlux);
      fl.setDamping(gSave, aSave);
      fl.phiGlobal = 0;
    }
  }
  return fl;
};

//   Block-2 LOBPCG on H² for bowl-confined 2-vortex Majorana pairs (K = 2, C-real subspace)
const _lobpcg2H2 = (S, applyH, X0, maxIter = 24, tol = 2e-5) => {
  const { M, n, B, D0 } = S;
  const invD = new Float64Array(n);
  for (let a = 0; a < M; a++) { const w = 1 / (B[a].xi * B[a].xi + D0 * D0); invD[a] = w; invD[M + a] = w; }
  const dot = (a, b) => { let s = 0; for (let j = 0; j < n; j++) s += a[0][j] * b[0][j] + a[1][j] * b[1][j]; return s; };
  const tmp1 = [new Float64Array(n), new Float64Array(n)];
  const applyH2 = (v) => {
    const out = [new Float64Array(n), new Float64Array(n)];
    applyH(v[0], v[1], tmp1[0], tmp1[1], 1);
    applyH(tmp1[0], tmp1[1], out[0], out[1], -1);
    return out;
  };
  const orthoPair = (vecs, Avecs) => {
    const out = [], Aout = [];
    for (let idx = 0; idx < vecs.length; idx++) {
      const r = Float64Array.from(vecs[idx][0]), im = Float64Array.from(vecs[idx][1]);
      const ar = Float64Array.from(Avecs[idx][0]), ai = Float64Array.from(Avecs[idx][1]);
      for (let pass = 0; pass < 2; pass++) for (let k = 0; k < out.length; k++) {
        let c = 0; for (let j = 0; j < n; j++) c += out[k][0][j] * r[j] + out[k][1][j] * im[j];
        for (let j = 0; j < n; j++) { r[j] -= c * out[k][0][j]; im[j] -= c * out[k][1][j]; ar[j] -= c * Aout[k][0][j]; ai[j] -= c * Aout[k][1][j]; }
      }
      let n2 = 0; for (let j = 0; j < n; j++) n2 += r[j] * r[j] + im[j] * im[j];
      const nrm = Math.sqrt(n2);
      if (nrm > 1e-10) { for (let j = 0; j < n; j++) { r[j] /= nrm; im[j] /= nrm; ar[j] /= nrm; ai[j] /= nrm; } out.push([r, im]); Aout.push([ar, ai]); }
    }
    return [out, Aout];
  };
  let [X, AX] = orthoPair(X0, X0.map(applyH2)), P = [], AP = [], eigs = [0, 0];
  for (let it = 0; it < maxIter; it++) {
    const S2 = new Float64Array(4);
    for (let i = 0; i < 2; i++) for (let j = i; j < 2; j++) { const v = dot(X[i], AX[j]); S2[i * 2 + j] = v; S2[j * 2 + i] = v; }
    const ev2 = symEig(S2, 2); eigs = Array.from(ev2.d);
    const Xn = [], AXn = [];
    for (let c = 0; c < 2; c++) {
      const xr = new Float64Array(n), xi = new Float64Array(n), ar = new Float64Array(n), ai = new Float64Array(n);
      for (let r = 0; r < 2; r++) { const w = ev2.V[r * 2 + c]; for (let j = 0; j < n; j++) { xr[j] += w * X[r][0][j]; xi[j] += w * X[r][1][j]; ar[j] += w * AX[r][0][j]; ai[j] += w * AX[r][1][j]; } }
      Xn.push([xr, xi]); AXn.push([ar, ai]);
    }
    X = Xn; AX = AXn;
    const W = [], AW = []; let maxRes = 0;
    for (let c = 0; c < 2; c++) {
      const rr = new Float64Array(n), ri = new Float64Array(n), lam = eigs[c]; let n2 = 0;
      for (let j = 0; j < n; j++) { const a = AX[c][0][j] - lam * X[c][0][j], b = AX[c][1][j] - lam * X[c][1][j]; n2 += a * a + b * b; rr[j] = a * invD[j]; ri[j] = b * invD[j]; }
      const rn = Math.sqrt(n2); if (rn > maxRes) maxRes = rn;
      if (rn > tol * 0.25) { W.push([rr, ri]); AW.push(applyH2([rr, ri])); }
    }
    if (maxRes < tol || !W.length) break;
    const [basis, Abasis] = orthoPair([...X, ...W, ...P], [...AX, ...AW, ...AP]), k = basis.length;
    const Sk = new Float64Array(k * k);
    for (let i = 0; i < k; i++) for (let j = i; j < k; j++) { const v = dot(basis[i], Abasis[j]); Sk[i * k + j] = v; Sk[j * k + i] = v; }
    const evk = symEig(Sk, k);
    const Xnew = [], AXnew = [], Pnew = [], APnew = [];
    for (let c = 0; c < 2; c++) {
      const xr = new Float64Array(n), xi = new Float64Array(n), ar = new Float64Array(n), ai = new Float64Array(n);
      const pr = new Float64Array(n), pi = new Float64Array(n), apr = new Float64Array(n), api = new Float64Array(n);
      for (let r = 0; r < k; r++) {
        const w = evk.V[r * k + c];
        for (let j = 0; j < n; j++) { xr[j] += w * basis[r][0][j]; xi[j] += w * basis[r][1][j]; ar[j] += w * Abasis[r][0][j]; ai[j] += w * Abasis[r][1][j]; }
        if (r >= 2) for (let j = 0; j < n; j++) { pr[j] += w * basis[r][0][j]; pi[j] += w * basis[r][1][j]; apr[j] += w * Abasis[r][0][j]; api[j] += w * Abasis[r][1][j]; }
      }
      Xnew.push([xr, xi]); AXnew.push([ar, ai]); Pnew.push([pr, pi]); APnew.push([apr, api]);
    }
    X = Xnew; AX = (it % 10 === 9) ? Xnew.map(applyH2) : AXnew; P = Pnew; AP = APnew;
  }
  const eps = eigs.map((v) => Math.sqrt(Math.max(0, v))).sort((a, b) => a - b);
  return { B2: X, eps0: 0.5 * (eps[0] + eps[1]) };
};

const _polar2 = (A) => {
  //   Exact 2x2 polar factor U in O(2) of A = [[a,b],[c,d]]: closest orthogonal matrix maximizing Tr(U^T A)
  const a = A[0][0], b = A[0][1], c = A[1][0], d = A[1][1], det = a * d - b * c;
  if (det >= 0) {
    const x = a + d, y = c - b, nrm = Math.hypot(x, y) || 1, ca = x / nrm, sa = y / nrm;
    return [[ca, -sa], [sa, ca]];
  }
  const x = a - d, y = b + c, nrm = Math.hypot(x, y) || 1, ca = x / nrm, sa = y / nrm;
  return [[ca, sa], [sa, -ca]];
};

export function majoranaDeriveFluid(o) {
  const S = _majSetup({ ...o, Gs: o.Gs ?? (o.Gm >= 32 && o.Gm % 32 === 0 ? 32 : null) });
  return { ..._majDeriveMediumFluid(S), xiBdG: S.xi, vF: S.vF, kF: S.kF, Gs: S.Gs, M: S.M };
}

export function majoranaQubitLive(o) {
  const mode = o.mode ?? "exchange", isMagnus = mode === "magnus", isBowl = mode === "magnus-bowl", isFree = isMagnus || isBowl;
  const GsPref = o.Gs ?? (o.Gm >= 32 && o.Gm % 32 === 0 ? 32 : null);
  const GsEff = GsPref || (() => { let g = o.Gm; while (g > 40 && g % 2 === 0) g >>= 1; return g; })();
  const bowlRtf = isBowl ? (o.bowlRtf ?? 0.375 * GsEff) : null;
  let vBowl = null, Vtrap = o.Vtrap ?? null;
  if (isBowl) {
    const N = GsEff * GsEff, c0 = GsEff / 2 + 0.5, ww = Math.max(0.9, 0.0375 * GsEff), vCap = 3.0, mu0 = o.mu ?? 0.5;
    vBowl = new Float64Array(N);
    if (!Vtrap) Vtrap = new Float64Array(N);
    const mi0 = (a) => a - GsEff * Math.round(a / GsEff);
    for (let y = 0; y < GsEff; y++) for (let x = 0; x < GsEff; x++) {
      const c = y * GsEff + x, r = Math.hypot(mi0(x - c0), mi0(y - c0));
      const vb = 0.5 * vCap * (1 + Math.tanh((r - bowlRtf) / ww));
      vBowl[c] = vb;
      if (!o.Vtrap) Vtrap[c] = mu0 * vb;
    }
  }
  const S = _majSetup({ ...o, Gs: GsEff, Vtrap }), { M, n, B } = S;
  const K = isBowl ? 2 : 4;
  //   NO clamp on d — d is honored directly as a physical separation parameter
  const d = o.d ?? (isBowl ? 8 : (isMagnus ? 10 : Math.min(16, S.Gs >> 1)));
  const nEx = o.nEx ?? 1, gates = o.gates ?? null, hMax = o.hMax ?? 0.8, ryFrac = o.ryFrac ?? 0.68;
  const seqLen = (mode === "seq" || Array.isArray(gates)) ? (Array.isArray(gates) && gates.length ? gates.length : 2) : 1;
  const nHol = o.nHol ?? (mode === "rest" ? 0 : 48 * seqLen);
  const useFluid = isFree || !!o.fluid;
  //   ONE LAW, ONE CLOCK: fluidScale = 1.0 by construction across all modes!
  const fluidScale = o.fluidScale ?? 1.0;
  const derived = _majDeriveMediumFluid(S);
  const coresAt = _majQuadPath(S, d, mode, nEx, gates, ryFrac), cores0 = coresAt(0);
  //   ZERO pins in unpinned C4 magnus and medium bowl-trap orbits!
  const staticPins = isFree ? [] : null;
  const fluxMagnus = isBowl ? [0, 0] : (isMagnus ? _majFluxA(S, cores0) : null);
  const fluid = useFluid ? _majFluidCreate(S, cores0, {
    derived,
    gamma: isFree ? (o.gamma ?? 0.0) : (o.gamma ?? 0.78),
    alpha: isFree ? (o.alpha ?? -1.0) : (o.alpha ?? -Math.sqrt(1 - 0.78 * 0.78)),
    xiF: o.xiF, V0: o.V0, wp: o.wp, backReact: o.backReact, gFb: o.gFb, gGap: o.gGap,
    disorder: o.disorder ?? 0, noise: o.noise ?? 0, seed: o.seed ?? 1,
    vBowl, bowlRtf,
    unpinnedRelax: isFree,
    relaxTime: o.relaxTime,
    relaxSteps: o.relaxSteps ?? 60,
    relaxPins: isFree ? [] : cores0,
    relaxFlux: isFree ? fluxMagnus : null,
  }) : null;
  const [DrRef0, DiRef0] = isBowl ? S.pairFieldBowl(cores0, bowlRtf) : S.pairFieldCores(cores0);
  const [Dr0, Di0] = fluid ? fluid.delta().map((a) => Float64Array.from(a)) : [DrRef0, DiRef0];
  const _relPhase = (ar, ai, br, bi) => {
    let re = 0, im = 0;
    for (let c = 0; c < S.N; c++) { re += ar[c] * br[c] + ai[c] * bi[c]; im += ar[c] * bi[c] - ai[c] * br[c]; }
    return (re * re + im * im > 1e-24) ? Math.atan2(im, re) : null;
  };
  let _phiRefPrev = _relPhase(DrRef0, DiRef0, Dr0, Di0) ?? 0;
  const _updateFluidPhi = (dr, di, uu) => {
    const uRef = isFree ? (L.magnusTheta / Math.PI) : uu;
    const [rr, ri] = (Math.abs(uRef) <= 1e-12 || Math.abs(uRef - Math.round(uRef)) <= 1e-12)
      ? [DrRef0, DiRef0]
      : (isBowl ? S.pairFieldBowl(coresAt(uRef), bowlRtf) : S.pairFieldCores(coresAt(uRef)));
    const ph = _relPhase(rr, ri, dr, di);
    if (ph === null) return;
    let dph = ph - _phiRefPrev;
    dph -= 2 * Math.PI * Math.round(dph / (2 * Math.PI));
    _phiRefPrev = ph;
    L.fluidPhi += dph;
    if (fluid) fluid.phiGlobal = L.fluidPhi;
  };
  const [Hr, Hi] = S.hamOf(Dr0, Di0), r = _eigAll(Hr, Hi, n);
  const pos = []; for (let m = 0; m < n; m++) if (r.d[m] > -1e-12) pos.push(m); pos.sort((a, b) => r.d[a] - r.d[b]);
  const Hs = S.applyFftOf(Dr0, Di0, true);
  const detectMaxR = isBowl ? 0.85 * bowlRtf : Infinity;
  const detInit0 = isFree ? _majDetectVortices(S, Dr0, Di0, cores0, detectMaxR) : null;
  const initCores = (detInit0 && detInit0.matched === K) ? detInit0.cores : cores0;
  const g = _majGammasN(S, r, initCores, pos, Hs);
  const eps0 = r.d[pos[0]], eps1 = isBowl ? 0 : r.d[pos[1]], gap = isBowl ? r.d[pos[1]] : r.d[pos[2]];
  const staticCore = o.measureCore ? _majStaticBdGCore(S, r, pos, initCores, derived.Up) : null;
  const cp = ([a, b]) => [Float64Array.from(a), Float64Array.from(b)];
  const Gframe0 = g.gammas.map(cp);
  const projSkewK = (applyH, G) => {
    if (K === 4) return _projSkew4(applyH, G, n);
    const hr = new Float64Array(n), hi = new Float64Array(n);
    applyH(G[1][0], G[1][1], hr, hi);
    let s = 0; for (let c = 0; c < n; c++) s += G[0][0][c] * hi[c] - G[0][1][c] * hr[c];
    return [[0, s], [-s, 0]];
  };
  const stepSOK = (U, A, h) => {
    if (K === 4) return _stepSO4(U, A, h);
    const th = A[0][1] * h, ca = Math.cos(th), sa = Math.sin(th);
    return [[ca * U[0][0] + sa * U[1][0], ca * U[0][1] + sa * U[1][1]], [-sa * U[0][0] + ca * U[1][0], -sa * U[0][1] + ca * U[1][1]]];
  };
  const Aframe0 = projSkewK(Hs, Gframe0);
  const IK = Array.from({ length: K }, (_, i) => Array.from({ length: K }, (_, j) => (i === j ? 1 : 0)));
  if (fluid && fluid.backReact) fluid.setBackReaction(g.gammas, Gframe0, IK);
  const th0M = Math.atan2(S.mi(initCores[1][1] - initCores[0][1]), S.mi(initCores[1][0] - initCores[0][0]));
  const initA1 = isMagnus ? [initCores[2][0], initCores[2][1]] : null;
  const initA2 = isMagnus ? [initCores[3][0], initCores[3][1]] : null;
  const L = {
    S, K, d, D0: S.D0, mode, isMagnus, isBowl, isFree, bowlRtf, vBowl, Vtrap,
    nEx, gates, ryFrac, seqLen, nHol, fluid, fluidScale, derived,
    staticPins, nPins: staticPins ? staticPins.length : (useFluid ? 4 : 0), fluxMagnus,
    xiCoreBdG: staticCore ? staticCore.xiCoreBdG : null, dBulkRatio: staticCore ? staticCore.dBulkRatio : null,
    eps0, eps1, minigap: gap, coreWeights0: g.coreWeights, gsParity: g.gsParity, pfZero: g.pfZero, detW: g.detW,
    u: 0, t: 0, steps: 0,
    V: g.gammas.map(cp), Wv: g.gammas.map(cp), G0: g.gammas,
    Gframe: Gframe0, Aframe: Aframe0, Udyn: IK.map((row) => row.slice()), uFrame: 0, holNext: 1,
    dynInt0: 0, dynInt1: 0, eps0Cur: eps0, eps1Cur: eps1, maxEps1: eps1,
    Dr0, Di0, DrCur: Float64Array.from(Dr0), DiCur: Float64Array.from(Di0),
    fluidPhi: 0, fluidLag: 0, fluidLagMax: 0, fluidVortices: K, fluidCores: initCores,
    magnusV1: [initCores[0][0], initCores[0][1]], magnusV2: [initCores[1][0], initCores[1][1]],
    magnusA1: initA1 ? initA1.slice() : null, magnusA2: initA2 ? initA2.slice() : null,
    antivortexDrift: 0, antivortexDriftMax: 0,
    magnusThetaPrev: th0M, magnusTheta: 0, magnusDone: false, magnusHalfTurns: 0, magnusLastGate: null,
    Hs, Hc: null, uC: 0,
    coresAt, fluxAt: (uu) => (isFree ? fluxMagnus : _majFluxA(S, coresAt(uu))),
  };
  const _updateMagnusTrack = (dr, di) => {
    const det = _majDetectVortices(S, dr, di, cores0, detectMaxR);
    L.fluidVortices = det.nVortices;
    const plus = det.vortices.filter((v) => v[2] > 0);
    if (plus.length === 2) {
      const d00 = Math.hypot(S.mi(plus[0][0] - L.magnusV1[0]), S.mi(plus[0][1] - L.magnusV1[1]));
      const d10 = Math.hypot(S.mi(plus[1][0] - L.magnusV1[0]), S.mi(plus[1][1] - L.magnusV1[1]));
      if (d00 <= d10) { L.magnusV1 = [plus[0][0], plus[0][1]]; L.magnusV2 = [plus[1][0], plus[1][1]]; }
      else { L.magnusV1 = [plus[1][0], plus[1][1]]; L.magnusV2 = [plus[0][0], plus[0][1]]; }
      const th = Math.atan2(S.mi(L.magnusV2[1] - L.magnusV1[1]), S.mi(L.magnusV2[0] - L.magnusV1[0]));
      let dth = th - L.magnusThetaPrev;
      dth -= 2 * Math.PI * Math.round(dth / (2 * Math.PI));
      L.magnusTheta += dth;
      L.magnusThetaPrev = th;
      if (Math.abs(L.magnusTheta) >= Math.PI - 0.015) L.magnusDone = true;
    }
    if (isMagnus) {
      const minus = det.vortices.filter((v) => v[2] < 0);
      if (minus.length === 2 && L.magnusA1 && L.magnusA2) {
        const d00 = Math.hypot(S.mi(minus[0][0] - L.magnusA1[0]), S.mi(minus[0][1] - L.magnusA1[1]));
        const d10 = Math.hypot(S.mi(minus[1][0] - L.magnusA1[0]), S.mi(minus[1][1] - L.magnusA1[1]));
        if (d00 <= d10) { L.magnusA1 = [minus[0][0], minus[0][1]]; L.magnusA2 = [minus[1][0], minus[1][1]]; }
        else { L.magnusA1 = [minus[1][0], minus[1][1]]; L.magnusA2 = [minus[0][0], minus[0][1]]; }
        const dr1 = Math.hypot(S.mi(L.magnusA1[0] - initA1[0]), S.mi(L.magnusA1[1] - initA1[1]));
        const dr2 = Math.hypot(S.mi(L.magnusA2[0] - initA2[0]), S.mi(L.magnusA2[1] - initA2[1]));
        L.antivortexDrift = Math.max(dr1, dr2);
        if (L.antivortexDrift > L.antivortexDriftMax) L.antivortexDriftMax = L.antivortexDrift;
      }
      L.fluidCores = [
        [L.magnusV1[0], L.magnusV1[1], 1],
        [L.magnusV2[0], L.magnusV2[1], 1],
        [L.magnusA1[0], L.magnusA1[1], -1],
        [L.magnusA2[0], L.magnusA2[1], -1],
      ];
    } else {
      L.fluidCores = [[L.magnusV1[0], L.magnusV1[1], 1], [L.magnusV2[0], L.magnusV2[1], 1]];
    }
    L.fluidLag = 0;
    return Math.abs(L.magnusTheta) / Math.PI;
  };
  const _recordMagnusTurn = () => {
    if (!isFree) return;
    const turnsNow = Math.floor((Math.abs(L.magnusTheta) + 0.015) / Math.PI);
    if (turnsNow > L.magnusHalfTurns) {
      L.magnusHalfTurns = turnsNow;
      const rd = L.read();
      L.magnusLastGate = { halfTurns: turnsNow, theta: L.magnusTheta, t: L.t, kept: rd.kept, keptInst: rd.keptInst, qubit: rd.qubit, qubitGeo: rd.qubitGeo };
    }
  };
  const tmp = [new Float64Array(n), new Float64Array(n)], k = Array.from({ length: 4 }, () => [new Float64Array(n), new Float64Array(n)]), y = [new Float64Array(n), new Float64Array(n)];
  const Hof = (uu) => { if (L.Hc && Math.abs(L.uC - uu) < 1e-12) return L.Hc; const [a, b] = isBowl ? S.pairFieldBowl(coresAt(uu), bowlRtf) : S.pairFieldCores(coresAt(uu)); L.Hc = S.applyFftOf(a, b, true); L.uC = uu; return L.Hc; };
  const dot = ([ar, ai], [br, bi]) => { let re = 0, im = 0; for (let j = 0; j < n; j++) { re += ar[j] * br[j] + ai[j] * bi[j]; im += ar[j] * bi[j] - ai[j] * br[j]; } return [re, im]; };
  const rk = (H1, H2, H3, [vr, vi], h) => { const f = (Hf, ar, ai, out) => { Hf(ar, ai, tmp[0], tmp[1]); for (let j = 0; j < n; j++) { out[0][j] = tmp[1][j]; out[1][j] = -tmp[0][j]; } };
    f(H1, vr, vi, k[0]); for (let j = 0; j < n; j++) { y[0][j] = vr[j] + h / 2 * k[0][0][j]; y[1][j] = vi[j] + h / 2 * k[0][1][j]; } f(H2, y[0], y[1], k[1]); for (let j = 0; j < n; j++) { y[0][j] = vr[j] + h / 2 * k[1][0][j]; y[1][j] = vi[j] + h / 2 * k[1][1][j]; } f(H2, y[0], y[1], k[2]);
    for (let j = 0; j < n; j++) { y[0][j] = vr[j] + h * k[2][0][j]; y[1][j] = vi[j] + h * k[2][1][j]; } f(H3, y[0], y[1], k[3]); for (let j = 0; j < n; j++) { vr[j] += h / 6 * (k[0][0][j] + 2 * k[1][0][j] + 2 * k[2][0][j] + k[3][0][j]); vi[j] += h / 6 * (k[0][1][j] + 2 * k[1][1][j] + 2 * k[2][1][j] + k[3][1][j]); } };
  const advanceFrameH = (Huc, uc) => {
    if (K === 2) {
      const { B2, eps0: e0c } = _lobpcg2H2(S, Huc, L.Gframe, 40, 1e-5);
      const ov = Array.from({ length: 2 }, (_, a) => Array.from({ length: 2 }, (_, b) => dot(B2[a], L.Gframe[b])[0]));
      const Q = _polar2(ov);
      L.Gframe = Array.from({ length: 2 }, (_, b) => {
        const gr = new Float64Array(n), gi = new Float64Array(n);
        for (let a = 0; a < 2; a++) { const c = Q[a][b]; for (let j = 0; j < n; j++) { gr[j] += c * B2[a][0][j]; gi[j] += c * B2[a][1][j]; } }
        return [gr, gi];
      });
      L.Aframe = projSkewK(Huc, L.Gframe);
      L.uFrame = uc; L.eps0Cur = e0c; L.eps1Cur = 0;
      return;
    }
    const { B4, eps0: e0c, eps1: e1c } = _lobpcg4H2(S, Huc, L.Gframe, 24, 2e-5);
    const ov = Array.from({ length: 4 }, (_, a) => Array.from({ length: 4 }, (_, b) => dot(B4[a], L.Gframe[b])[0]));
    const Q = _polar4(ov).U;
    L.Gframe = Array.from({ length: 4 }, (_, b) => {
      const gr = new Float64Array(n), gi = new Float64Array(n);
      for (let a = 0; a < 4; a++) { const c = Q[a][b]; for (let j = 0; j < n; j++) { gr[j] += c * B4[a][0][j]; gi[j] += c * B4[a][1][j]; } }
      return [gr, gi];
    });
    L.Aframe = _projSkew4(Huc, L.Gframe, n);
    L.uFrame = uc; L.eps0Cur = e0c; L.eps1Cur = e1c;
    if (e1c > L.maxEps1) L.maxEps1 = e1c;
  };
  const advanceFrame = (uc) => advanceFrameH(Hof(uc), uc);
  L.step = (u1, tau) => {
    const u0 = L.u;
    if (!(tau > 0)) {
      if (!fluid) while (L.nHol > 0 && L.holNext <= L.nHol && u1 >= L.holNext / L.nHol - 1e-12) { advanceFrame(L.holNext / L.nHol); L.holNext++; }
      if (!isFree) L.u = u1;
      return;
    }
    const ns = Math.max(1, Math.ceil(tau / hMax)), h = tau / ns, still = !isFree && (mode === "rest" || Math.abs(u1 - u0) < 1e-15);
    if (fluid) {
      for (let q = 0; q < ns; q++) {
        if (fluid.backReact) fluid.setBackReaction(L.V, L.Gframe, L.Udyn);
        const b = u0 + (u1 - u0) * (q + 0.5) / ns, c = u0 + (u1 - u0) * (q + 1) / ns;
        const [d1r, d1i] = fluid.delta();
        const H1 = S.applyFftOf(d1r, d1i, true);
        if (isFree) fluid.step(staticPins, 0.5 * h * fluidScale, true, fluxMagnus);
        else fluid.step(coresAt(b), 0.5 * h * fluidScale, true);
        const [d2r, d2i] = fluid.delta();
        const H2 = S.applyFftOf(d2r, d2i, true);
        if (isFree) fluid.step(staticPins, 0.5 * h * fluidScale, true, fluxMagnus);
        else fluid.step(coresAt(c), 0.5 * h * fluidScale, true);
        const [d3r, d3i] = fluid.delta();
        const H3 = S.applyFftOf(d3r, d3i, true);
        for (const v of L.V) rk(H1, H2, H3, v, h);
        for (const v of L.Wv) rk(L.Hs, L.Hs, L.Hs, v, h);
        L.DrCur.set(d3r); L.DiCur.set(d3i);
        const uCur = isFree ? _updateMagnusTrack(d3r, d3i) : c;
        const hitTurn = isFree && Math.floor((Math.abs(L.magnusTheta) + 0.015) / Math.PI) > L.magnusHalfTurns;
        const hitHol = !still && L.nHol > 0 && (((isFree || L.holNext <= L.nHol) && uCur >= L.holNext / L.nHol - 1e-12) || hitTurn);
        if (hitHol) {
          L.Udyn = stepSOK(L.Udyn, L.Aframe, 0.5 * h);
          advanceFrameH(H3, uCur);
          while ((isFree || L.holNext <= L.nHol) && uCur >= L.holNext / L.nHol - 1e-12) L.holNext++;
          L.Udyn = stepSOK(L.Udyn, L.Aframe, 0.5 * h);
        } else {
          L.Udyn = stepSOK(L.Udyn, L.Aframe, h);
        }
        L.dynInt0 += L.eps0Cur * h; L.dynInt1 += L.eps1Cur * h;
        L.steps++; L.t += h;
        if (isFree) {
          L.u = uCur;
          if (hitTurn) { _updateFluidPhi(d3r, d3i, uCur); _recordMagnusTurn(); }
        }
      }
      if (isFree) {
        _updateFluidPhi(L.DrCur, L.DiCur, L.u);
      } else {
        _updateFluidPhi(L.DrCur, L.DiCur, u1);
        const det = fluid.detect(coresAt(u1));
        L.fluidLag = det.lagMean; if (det.lagMax > L.fluidLagMax) L.fluidLagMax = det.lagMax;
        L.fluidVortices = det.nVortices; L.fluidCores = det.cores;
        L.u = u1;
      }
      return;
    }
    for (let q = 0; q < ns; q++) {
      const a = u0 + (u1 - u0) * q / ns, b = u0 + (u1 - u0) * (q + 0.5) / ns, c = u0 + (u1 - u0) * (q + 1) / ns;
      const H1 = Hof(a), H2 = still ? H1 : (() => { const [x1, x2] = S.pairFieldCores(coresAt(b)); return S.applyFftOf(x1, x2, true); })(), H3 = still ? H1 : Hof(c);
      for (const v of L.V) rk(H1, H2, H3, v, h);
      for (const v of L.Wv) rk(L.Hs, L.Hs, L.Hs, v, h);
      if (!still && L.nHol > 0 && L.holNext <= L.nHol && c >= L.holNext / L.nHol - 1e-12) {
        L.Udyn = stepSOK(L.Udyn, L.Aframe, 0.5 * h);
        while (L.holNext <= L.nHol && c >= L.holNext / L.nHol - 1e-12) { advanceFrame(L.holNext / L.nHol); L.holNext++; }
        L.Udyn = stepSOK(L.Udyn, L.Aframe, 0.5 * h);
      } else {
        L.Udyn = stepSOK(L.Udyn, L.Aframe, h);
      }
      L.dynInt0 += L.eps0Cur * h; L.dynInt1 += L.eps1Cur * h;
      L.steps++;
    }
    L.u = u1; L.t += tau;
  };
  L.syncExternal = ({ Dr, Di, V, u1, dTau = 0, doHolonomy = false }) => {
    const N2 = S.N, invD0 = S.D0 > 0 ? 1 / S.D0 : 1;
    let uEff = u1;
    if (Dr && Di) {
      L.DrCur.set(Dr); L.DiCur.set(Di);
      if (fluid) { for (let c = 0; c < N2; c++) { fluid.pr[c] = Dr[c] * invD0; fluid.pi[c] = Di[c] * invD0; } }
      if (isFree) {
        uEff = _updateMagnusTrack(Dr, Di);
        _updateFluidPhi(Dr, Di, uEff);
      } else {
        _updateFluidPhi(Dr, Di, u1);
        const det = _majDetectVortices(S, Dr, Di, coresAt(u1));
        L.fluidLag = det.lagMean; if (det.lagMax > L.fluidLagMax) L.fluidLagMax = det.lagMax;
        L.fluidVortices = det.nVortices; L.fluidCores = det.cores;
      }
    }
    if (V && V.length === K) {
      L.V = V;
      if (fluid && fluid.backReact) fluid.setBackReaction(V, L.Gframe, L.Udyn);
    }
    const hitTurn = isFree && Math.floor((Math.abs(L.magnusTheta) + 0.015) / Math.PI) > L.magnusHalfTurns;
    const needHol = doHolonomy || (isFree && L.nHol > 0 && (uEff >= L.holNext / L.nHol - 1e-12 || hitTurn));
    if (dTau > 0) {
      if (needHol && Dr && Di) {
        L.Udyn = stepSOK(L.Udyn, L.Aframe, 0.5 * dTau);
        advanceFrameH(S.applyFftOf(Dr, Di, true), uEff);
        while (L.nHol > 0 && (isFree || L.holNext <= L.nHol) && uEff >= L.holNext / L.nHol - 1e-12) L.holNext++;
        L.Udyn = stepSOK(L.Udyn, L.Aframe, 0.5 * dTau);
      } else {
        L.Udyn = stepSOK(L.Udyn, L.Aframe, dTau);
      }
      L.dynInt0 += L.eps0Cur * dTau; L.dynInt1 += L.eps1Cur * dTau;
      L.t += dTau; L.steps++;
    } else if (needHol && Dr && Di) {
      advanceFrameH(S.applyFftOf(Dr, Di, true), uEff);
      while (L.nHol > 0 && (isFree || L.holNext <= L.nHol) && uEff >= L.holNext / L.nHol - 1e-12) L.holNext++;
    }
    L.u = uEff;
    if (hitTurn) _recordMagnusTurn();
  };
  L.restoreFluid = ({ pr: prIn, pi: piIn, phi = 0, rng = null, u = L.u, mV1 = null, mV2 = null, mTh = null, mThP = null, mDone = null, mTurns = null }) => {
    if (!fluid || !prIn || !piIn) return;
    fluid.pr.set(prIn); fluid.pi.set(piIn);
    if (rng != null) fluid.setRng(rng >>> 0);
    if (isFree) {
      if (Array.isArray(mV1) && mV1.length >= 2) L.magnusV1 = [+mV1[0], +mV1[1]];
      if (Array.isArray(mV2) && mV2.length >= 2) L.magnusV2 = [+mV2[0], +mV2[1]];
      if (mTh != null) L.magnusTheta = +mTh || 0;
      if (mThP != null) L.magnusThetaPrev = +mThP || 0;
      if (mDone != null) L.magnusDone = !!mDone;
      if (mTurns != null) L.magnusHalfTurns = mTurns | 0;
    }
    const [dR, dI] = fluid.delta(); L.DrCur.set(dR); L.DiCur.set(dI);
    const uRef = isFree ? (L.magnusTheta / Math.PI) : u;
    const [rr, ri] = (Math.abs(uRef) <= 1e-12 || Math.abs(uRef - Math.round(uRef)) <= 1e-12)
      ? [DrRef0, DiRef0]
      : (isBowl ? S.pairFieldBowl(coresAt(uRef), bowlRtf) : S.pairFieldCores(coresAt(uRef)));
    const ph = _relPhase(rr, ri, dR, dI);
    if (ph !== null) _phiRefPrev = ph;
    L.fluidPhi = +phi || 0; fluid.phiGlobal = L.fluidPhi;
    if (fluid.backReact) fluid.setBackReaction(L.V, L.Gframe, L.Udyn);
  };
  const gaugeG0 = () => {
    const phi = L.fluidPhi;
    if (!fluid || Math.abs(phi) < 1e-12) return L.G0;
    const cs = Math.cos(0.5 * phi), sn = Math.sin(0.5 * phi);
    return L.G0.map(([gr, gi]) => {
      const nr = new Float64Array(n), ni = new Float64Array(n);
      for (let a = 0; a < M; a++) {
        const ur = cs * gr[a] - sn * gi[a], ui = sn * gr[a] + cs * gi[a];
        nr[a] = ur; ni[a] = ui; nr[M + a] = ur; ni[M + a] = -ui;
      }
      return [nr, ni];
    });
  };
  const embed4 = (A) => (K === 4 ? A : [[A[0][0], A[0][1], 0, 0], [A[1][0], A[1][1], 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]);
  L.read = () => {
    const Gref = gaugeG0();
    const Ot = Gref.map((gi) => L.V.map((v) => dot(gi, v)[0])), Os = L.G0.map((gi) => L.Wv.map((v) => dot(gi, v)[0]));
    let kept = 0, keptInst = 0, Oim = 0;
    for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) {
      const [, im] = dot(Gref[i], L.V[j]); Oim = Math.max(Oim, Math.abs(im));
      kept += Ot[i][j] * Ot[i][j];
      const om = dot(L.Gframe[i], L.V[j])[0]; keptInst += om * om;
    }
    const R = Array.from({ length: K }, (_, i) => Array.from({ length: K }, (_, j) => { let s = 0; for (let k2 = 0; k2 < K; k2++) s += Ot[i][k2] * L.Udyn[j][k2]; return s; }));
    const Rstill = Array.from({ length: K }, (_, i) => Array.from({ length: K }, (_, j) => { let s = 0; for (let k2 = 0; k2 < K; k2++) s += Ot[i][k2] * Os[j][k2]; return s; }));
    const Whol = Gref.map((gi) => L.Gframe.map((gf) => dot(gi, gf)[0]));
    const qubit = majoranaQubitGate(embed4(R)), qubitGeo = majoranaQubitGate(embed4(Whol));
    const qubitStill = majoranaQubitGate(embed4(Rstill)), qubitRaw = majoranaQubitGate(embed4(Ot));
    return {
      K, Ot, Os, Udyn: L.Udyn.map((row) => row.slice()), Oim, kept: kept / K, keptInst: keptInst / K,
      R, Rstill, Whol, qubit, qubitGeo, qubitStill, qubitRaw,
      exchangeAngle2: K === 2 ? Math.atan2(R[1][0], R[0][0]) : null,
      dynInt0: L.dynInt0, dynInt1: L.dynInt1, eps0Cur: L.eps0Cur, eps1Cur: L.eps1Cur, maxEps1: L.maxEps1,
      gsParity: L.gsParity, detW: L.detW,
      fluid: !!fluid, isMagnus, isBowl, isFree, fluidScale, nPins: L.nPins,
      magnusTheta: L.magnusTheta, magnusDone: L.magnusDone, magnusHalfTurns: L.magnusHalfTurns, magnusLastGate: L.magnusLastGate,
      antivortexDrift: L.antivortexDrift, antivortexDriftMax: L.antivortexDriftMax,
      xiHeal: fluid ? fluid.xiHeal : S.xi, xiCoreBdG: L.xiCoreBdG, dBulkRatio: L.dBulkRatio,
      sPair: fluid ? fluid.sPair : 0, gNL: fluid ? fluid.gNL : derived.gNL,
      cPair: derived.cPair, Js: derived.Js, JsFinite: derived.JsFinite, Up: derived.Up,
      gamma: fluid ? fluid.gamma : 0, alpha: fluid ? fluid.alpha : 0,
      backReact: fluid ? fluid.backReact : false, gFb: fluid ? fluid.gFb : 0, gGap: fluid ? fluid.gGap : 0,
      fbCoreDep: fluid ? fluid.fbCoreDep : 0, fbGapNorm: fluid ? fluid.fbGapNorm : 0,
      fluidPhi: L.fluidPhi, fluidLag: L.fluidLag, fluidLagMax: L.fluidLagMax, fluidVortices: L.fluidVortices,
      disorder: fluid ? fluid.disorder : 0, noise: fluid ? fluid.noise : 0,
    };
  };
  L.spectra = () => L.V.map(([vr, vi]) => { const out = []; for (let a = 0; a < M; a++) { const ur = vr[a], ui = vi[a]; if (ur * ur + ui * ui < 1e-16) continue; out.push([B[a].mx, B[a].my, ur, ui]); } return out; });
  L.weights = () => {
    const cs = fluid ? L.fluidCores : coresAt(L.u), rw = S.rw;
    return L.V.map(([vr, vi]) => {
      const [fr, fi] = S.fieldOf(vr.subarray(0, M), vi.subarray(0, M)), ws = new Array(K).fill(0); let tot = 0;
      for (let c = 0; c < S.N; c++) {
        const x = c % S.Gs, yy = (c / S.Gs) | 0, w = fr[c] * fr[c] + fi[c] * fi[c]; tot += w;
        for (let b = 0; b < K; b++) if (Math.hypot(S.mi(x - cs[b][0]), S.mi(yy - cs[b][1])) < rw) ws[b] += w;
      }
      return ws.map((w) => w / (tot || 1));
    });
  };
  L.cores = () => (fluid ? L.fluidCores : coresAt(L.u));
  L.pair = (Gf) => (fluid ? fluid.pairFine(Gf) : S.pairFineCores(coresAt(L.u), Gf));
  return L;
}

export function majoranaExchange(o) {
  const isFree = o.mode === "magnus" || o.mode === "magnus-bowl";
  const T = o.T ?? (isFree ? 700 : 320), dt = o.dt ?? 0.5, nst = Math.max(1, Math.round(T / dt));
  const targetPi = isFree ? Math.max(1, o.nEx ?? 1) * Math.PI - 0.015 : Infinity;
  const stopAtExchange = o.stopAtExchange !== false;
  const L = majoranaQubitLive({ ...o, hMax: dt });
  for (let s = 1; s <= nst; s++) {
    L.step(s / nst, dt);
    if (isFree && stopAtExchange && Math.abs(L.magnusTheta) >= targetPi) break;
  }
  const rd = L.read();
  return { mode: L.mode, nEx: L.nEx, Gs: L.S.Gs, d: L.d, T: L.t, dt, M: L.S.M, n: L.S.n, xi: L.S.xi, eps0: L.eps0, eps1: L.eps1, minigap: L.minigap, coreWeights0: L.coreWeights0, weightsEnd: L.weights(), ...rd };
}

//   ⚛F FULL-SEA CHIRAL p+ip TDHFB (Pillar 4 — Δ(x,t) = U_p·κ(x,t) strictly from the occupied fermionic sea, ZERO cGPE, ZERO pins):
//   Evolves ALL M positive-energy quasiparticle spinors (u_m, v_m) under i∂_τ Ψ_m = H[Δ(τ)] Ψ_m with Δ(x,τ) = U_p κ[{Ψ_m}] recomputed at every RK stage.
//   Conserves quasiparticle norm ‖Ψ_m‖² = 1 and variational total energy E_tot = −½ Σ_m ⟨Ψ_m|H[Δ]|Ψ_m⟩ + (1/2U_p) Σ_x |Δ(x)|²,
//   driving vortex dynamics purely via the true fermionic Magnus force from the occupied sea.
export function majoranaTdhfbLive(o) {
  const isBowl = !!o.bowl;
  const GsEff = o.Gs ?? 16;
  const bowlRtf = isBowl ? (o.bowlRtf ?? 0.375 * GsEff) : null;
  let Vtrap = o.Vtrap ?? null;
  if (isBowl && !Vtrap) {
    const N = GsEff * GsEff, c0 = GsEff / 2 + 0.5, ww = Math.max(0.9, 0.0375 * GsEff), vCap = 3.0, mu0 = o.mu ?? 0.5;
    Vtrap = new Float64Array(N);
    const mi0 = (a) => a - GsEff * Math.round(a / GsEff);
    for (let y = 0; y < GsEff; y++) for (let x = 0; x < GsEff; x++) {
      const r = Math.hypot(mi0(x - c0), mi0(y - c0));
      Vtrap[y * GsEff + x] = mu0 * 0.5 * vCap * (1 + Math.tanh((r - bowlRtf) / ww));
    }
  }
  const D0 = o.D0 ?? 0.45;
  const W = o.W ?? Math.max(Math.abs(o.mu ?? 0.5), 3.0 * D0);
  const S = _majSetup({ ...o, D0, W, Gs: GsEff, Vtrap }), { Gs, N, M, n, B } = S;
  const derived = _majDeriveMediumFluid(S);
  const Up0 = o.Up ?? derived.Up;
  let UpCur = Up0;
  const d = o.d ?? Math.max(4, Math.round(0.375 * Gs));
  const coresAt = _majQuadPath(S, d, isBowl ? "magnus-bowl" : "magnus");
  const cores0 = coresAt(0);
  const detectMaxR = isBowl ? 0.85 * bowlRtf : Infinity;
  let [DrCur, DiCur] = isBowl ? S.pairFieldBowl(cores0, bowlRtf) : S.pairFieldCores(cores0);
  //   Self-consistent static-BdG ground state: converge |Δ(x)| from Δ = U_p κ[eig(H(Δ))] with vortex phase preserved during static prep
  //   (preventing unphysical static-relaxation vortex-antivortex annihilation), then take the exact unconstrained Δ(0) = U_p κ[sea(0)]
  const nSC = o.nSelfConsist ?? 3;
  const bufs = Array.from({ length: 8 }, () => new Float64Array(N));
  const DrNew = new Float64Array(N), DiNew = new Float64Array(N);
  const phInitR = new Float64Array(N), phInitI = new Float64Array(N);
  for (let c = 0; c < N; c++) {
    const am = Math.hypot(DrCur[c], DiCur[c]);
    phInitR[c] = am > 1e-12 ? DrCur[c] / am : 1;
    phInitI[c] = am > 1e-12 ? DiCur[c] / am : 0;
  }
  let sea = [], levels = [], rLast = null, posLast = null;
  let e0Info, det0, initCores, g0, th0;
  const tmpHr = new Float64Array(n), tmpHi = new Float64Array(n);
  const evalEnergy = (states, dr, di) => {
    const applyH = S.applyFftOf(dr, di, false);
    let eSp = 0, d2 = 0, dMax = 0, maxNormErr = 0;
    for (let m = 0; m < states.length; m++) {
      const sr = states[m][0], si = states[m][1];
      applyH(sr, si, tmpHr, tmpHi);
      let re = 0, n2 = 0;
      for (let j = 0; j < n; j++) { re += sr[j] * tmpHr[j] + si[j] * tmpHi[j]; n2 += sr[j] * sr[j] + si[j] * si[j]; }
      eSp += re;
      const ne = Math.abs(n2 - 1); if (ne > maxNormErr) maxNormErr = ne;
    }
    for (let c = 0; c < N; c++) {
      const a2 = dr[c] * dr[c] + di[c] * di[c];
      d2 += a2;
      if (a2 > dMax) dMax = a2;
    }
    //   Exact variational TDHFB energy: E_tot = -1/2 Σ_m <Ψ_m|H[Δ]|Ψ_m> + (1 / 2U_p) Σ_x |Δ(x)|^2
    return { eTot: -0.5 * eSp + 0.5 * d2 / UpCur, gapRms: Math.sqrt(d2 / N), dMax: Math.sqrt(dMax), maxNormErr };
  };
  if (o.skipSolve) {
    sea = Array.from({ length: M }, () => [new Float64Array(n), new Float64Array(n)]);
    e0Info = { eTot: 0, gapRms: 0, dMax: 0, maxNormErr: 0 };
    det0 = { vortices: [], nVortices: 0, cores: cores0, matched: 0 };
    initCores = cores0;
    g0 = { coreWeights: null };
    th0 = Math.atan2(S.mi(initCores[1][1] - initCores[0][1]), S.mi(initCores[1][0] - initCores[0][0]));
  } else {
    for (let it = 0; it <= nSC; it++) {
      const [Hr, Hi] = S.hamOf(DrCur, DiCur), r = _eigAll(Hr, Hi, n);
      const pos = []; for (let m = 0; m < n; m++) if (r.d[m] > -1e-12) pos.push(m); pos.sort((a, b) => r.d[a] - r.d[b]);
      sea = pos.slice(0, M).map((m) => {
        const sr = new Float64Array(n), si = new Float64Array(n);
        for (let j = 0; j < n; j++) { sr[j] = r.Vr[j * n + m]; si[j] = r.Vi[j * n + m]; }
        return [sr, si];
      });
      levels = pos.slice(0, 6).map((m) => r.d[m]);
      rLast = r; posLast = pos;
      _majGapFromSea(S, sea, UpCur, DrNew, DiNew, bufs);
      if (it < nSC) {
        const mix = 0.65;
        for (let c = 0; c < N; c++) {
          const amOld = Math.hypot(DrCur[c], DiCur[c]);
          const amNew = Math.hypot(DrNew[c], DiNew[c]);
          const am = (1 - mix) * amOld + mix * amNew;
          DrCur[c] = am * phInitR[c];
          DiCur[c] = am * phInitI[c];
        }
      } else {
        DrCur.set(DrNew); DiCur.set(DiNew);
      }
    }
    e0Info = evalEnergy(sea, DrCur, DiCur);
    det0 = _majDetectVortices(S, DrCur, DiCur, cores0, detectMaxR);
    initCores = det0.matched === cores0.length ? det0.cores : cores0;
    g0 = _majGammasN(S, rLast, initCores, posLast, S.applyFftOf(DrCur, DiCur, true));
    th0 = Math.atan2(S.mi(initCores[1][1] - initCores[0][1]), S.mi(initCores[1][0] - initCores[0][0]));
  }
  const stgSea = sea.map(() => [new Float64Array(n), new Float64Array(n)]);
  const rk1 = sea.map(() => [new Float64Array(n), new Float64Array(n)]);
  const rk2 = sea.map(() => [new Float64Array(n), new Float64Array(n)]);
  const rk3 = sea.map(() => [new Float64Array(n), new Float64Array(n)]);
  const rk4 = sea.map(() => [new Float64Array(n), new Float64Array(n)]);
  const DrStg = new Float64Array(N), DiStg = new Float64Array(N);
  const hMax = o.hMax ?? 0.2;
  const evalRhs = (states, outK) => {
    _majGapFromSea(S, states, UpCur, DrStg, DiStg, bufs);
    const Hst = S.applyFftOf(DrStg, DiStg, false);
    for (let m = 0; m < M; m++) {
      const sr = states[m][0], si = states[m][1], kr = outK[m][0], ki = outK[m][1];
      Hst(sr, si, tmpHr, tmpHi);
      for (let j = 0; j < n; j++) { kr[j] = tmpHi[j]; ki[j] = -tmpHr[j]; }
    }
  };
  const T = {
    S, M, n, Gs, D0, Up0, Up: UpCur, d, isBowl, bowlRtf, derived,
    nSelfConsist: nSC, levels, eps0: levels[0] ?? 0, minigap: levels[isBowl ? 1 : 2] ?? levels[1] ?? 0,
    sea, DrCur, DiCur, t: 0, steps: 0,
    eTot0: e0Info.eTot, eTot: e0Info.eTot, eDrift: 0, normErr: e0Info.maxNormErr,
    gapRms0: e0Info.gapRms, gapRms: e0Info.gapRms, dMax: e0Info.dMax,
    vortices: det0.vortices, nVortices: det0.nVortices, cores: initCores,
    v1: [initCores[0][0], initCores[0][1]], v2: [initCores[1][0], initCores[1][1]],
    thetaPrev: th0, theta: 0, halfTurns: 0,
    coreWeights0: g0.coreWeights,
    step: (tau) => {
      if (!(tau > 0)) return;
      const ns = Math.max(1, Math.ceil(tau / hMax)), h = tau / ns, h2 = 0.5 * h, h6 = h / 6;
      for (let st = 0; st < ns; st++) {
        //   Self-consistent 4th-order RK4 on ALL M occupied sea spinors: Δ(τ) = U_p κ[sea(τ)] recomputed at EVERY stage!
        evalRhs(sea, rk1);
        for (let m = 0; m < M; m++) {
          const sr = sea[m][0], si = sea[m][1], yr = stgSea[m][0], yi = stgSea[m][1], k1r = rk1[m][0], k1i = rk1[m][1];
          for (let j = 0; j < n; j++) { yr[j] = sr[j] + h2 * k1r[j]; yi[j] = si[j] + h2 * k1i[j]; }
        }
        evalRhs(stgSea, rk2);
        for (let m = 0; m < M; m++) {
          const sr = sea[m][0], si = sea[m][1], yr = stgSea[m][0], yi = stgSea[m][1], k2r = rk2[m][0], k2i = rk2[m][1];
          for (let j = 0; j < n; j++) { yr[j] = sr[j] + h2 * k2r[j]; yi[j] = si[j] + h2 * k2i[j]; }
        }
        evalRhs(stgSea, rk3);
        for (let m = 0; m < M; m++) {
          const sr = sea[m][0], si = sea[m][1], yr = stgSea[m][0], yi = stgSea[m][1], k3r = rk3[m][0], k3i = rk3[m][1];
          for (let j = 0; j < n; j++) { yr[j] = sr[j] + h * k3r[j]; yi[j] = si[j] + h * k3i[j]; }
        }
        evalRhs(stgSea, rk4);
        for (let m = 0; m < M; m++) {
          const sr = sea[m][0], si = sea[m][1];
          const k1r = rk1[m][0], k1i = rk1[m][1], k2r = rk2[m][0], k2i = rk2[m][1], k3r = rk3[m][0], k3i = rk3[m][1], k4r = rk4[m][0], k4i = rk4[m][1];
          for (let j = 0; j < n; j++) {
            sr[j] += h6 * (k1r[j] + 2 * k2r[j] + 2 * k3r[j] + k4r[j]);
            si[j] += h6 * (k1i[j] + 2 * k2i[j] + 2 * k3i[j] + k4i[j]);
          }
        }
        T.t += h; T.steps++;
      }
      _majGapFromSea(S, sea, UpCur, DrCur, DiCur, bufs);
      const info = evalEnergy(sea, DrCur, DiCur);
      T.eTot = info.eTot;
      T.eDrift = Math.abs(T.eTot - T.eTot0) / Math.max(1e-6, Math.abs(T.eTot0));
      T.gapRms = info.gapRms;
      T.dMax = info.dMax;
      T.normErr = info.maxNormErr;
      const det = _majDetectVortices(S, DrCur, DiCur, cores0, detectMaxR);
      T.vortices = det.vortices; T.nVortices = det.nVortices;
      const plus = det.vortices.filter((v) => v[2] > 0);
      if (plus.length === 2) {
        const d00 = Math.hypot(S.mi(plus[0][0] - T.v1[0]), S.mi(plus[0][1] - T.v1[1]));
        const d10 = Math.hypot(S.mi(plus[1][0] - T.v1[0]), S.mi(plus[1][1] - T.v1[1]));
        if (d00 <= d10) { T.v1 = [plus[0][0], plus[0][1]]; T.v2 = [plus[1][0], plus[1][1]]; }
        else { T.v1 = [plus[1][0], plus[1][1]]; T.v2 = [plus[0][0], plus[0][1]]; }
        const th = Math.atan2(S.mi(T.v2[1] - T.v1[1]), S.mi(T.v2[0] - T.v1[0]));
        let dth = th - T.thetaPrev; dth -= 2 * Math.PI * Math.round(dth / (2 * Math.PI));
        T.theta += dth; T.thetaPrev = th;
        T.halfTurns = Math.floor((Math.abs(T.theta) + 0.015) / Math.PI);
      }
      T.cores = det.cores;
    },
    syncExternal: ({ Dr, Di, eSp, maxNormErr, dTau = 0, dSteps = 0 }) => {
      if (Dr && Di) { DrCur.set(Dr); DiCur.set(Di); }
      T.t += +dTau || 0;
      T.steps += dSteps | 0;
      let d2 = 0, dMax2 = 0;
      for (let c = 0; c < N; c++) {
        const a2 = DrCur[c] * DrCur[c] + DiCur[c] * DiCur[c];
        d2 += a2;
        if (a2 > dMax2) dMax2 = a2;
      }
      if (Number.isFinite(eSp)) {
        T.eTot = -0.5 * eSp + 0.5 * d2 / UpCur;
        T.eDrift = Math.abs(T.eTot - T.eTot0) / Math.max(1e-6, Math.abs(T.eTot0));
      }
      if (Number.isFinite(maxNormErr)) T.normErr = maxNormErr;
      T.gapRms = Math.sqrt(d2 / N);
      T.dMax = Math.sqrt(dMax2);
      const det = _majDetectVortices(S, DrCur, DiCur, cores0, detectMaxR);
      T.vortices = det.vortices; T.nVortices = det.nVortices;
      const plus = det.vortices.filter((v) => v[2] > 0);
      if (plus.length === 2) {
        const d00 = Math.hypot(S.mi(plus[0][0] - T.v1[0]), S.mi(plus[0][1] - T.v1[1]));
        const d10 = Math.hypot(S.mi(plus[1][0] - T.v1[0]), S.mi(plus[1][1] - T.v1[1]));
        if (d00 <= d10) { T.v1 = [plus[0][0], plus[0][1]]; T.v2 = [plus[1][0], plus[1][1]]; }
        else { T.v1 = [plus[1][0], plus[1][1]]; T.v2 = [plus[0][0], plus[0][1]]; }
        const th = Math.atan2(S.mi(T.v2[1] - T.v1[1]), S.mi(T.v2[0] - T.v1[0]));
        let dth = th - T.thetaPrev; dth -= 2 * Math.PI * Math.round(dth / (2 * Math.PI));
        T.theta += dth; T.thetaPrev = th;
        T.halfTurns = Math.floor((Math.abs(T.theta) + 0.015) / Math.PI);
      }
      T.cores = det.cores;
    },
    packSeaFlat: () => {
      const out = new Float32Array(4 * M * M);
      for (let m = 0; m < M; m++) {
        const sr = sea[m][0], si = sea[m][1], base = 4 * m * M;
        for (let a = 0; a < M; a++) {
          const o4 = base + 4 * a;
          out[o4] = sr[a]; out[o4 + 1] = si[a];
          out[o4 + 2] = sr[M + a]; out[o4 + 3] = si[M + a];
        }
      }
      return out;
    },
    restoreExternal: ({ seaFlat, t = 0, steps = 0, eTot0 = null, gapRms0 = null, theta = 0, thetaPrev = null, halfTurns = 0, v1 = null, v2 = null }) => {
      if (!seaFlat || seaFlat.length !== 4 * M * M) return false;
      for (let m = 0; m < M; m++) {
        const sr = sea[m][0], si = sea[m][1], base = 4 * m * M;
        for (let a = 0; a < M; a++) {
          const o4 = base + 4 * a;
          sr[a] = seaFlat[o4]; si[a] = seaFlat[o4 + 1];
          sr[M + a] = seaFlat[o4 + 2]; si[M + a] = seaFlat[o4 + 3];
        }
      }
      _majGapFromSea(S, sea, UpCur, DrCur, DiCur, bufs);
      const info = evalEnergy(sea, DrCur, DiCur);
      T.t = +t || 0;
      T.steps = steps | 0;
      T.eTot0 = Number.isFinite(eTot0) ? +eTot0 : info.eTot;
      T.eTot = info.eTot;
      T.eDrift = Math.abs(T.eTot - T.eTot0) / Math.max(1e-6, Math.abs(T.eTot0));
      T.gapRms0 = Number.isFinite(gapRms0) ? +gapRms0 : info.gapRms;
      T.gapRms = info.gapRms;
      T.dMax = info.dMax;
      T.normErr = info.maxNormErr;
      const det = _majDetectVortices(S, DrCur, DiCur, cores0, detectMaxR);
      T.vortices = det.vortices; T.nVortices = det.nVortices; T.cores = det.cores;
      if (Array.isArray(v1) && v1.length >= 2) T.v1 = [+v1[0], +v1[1]];
      if (Array.isArray(v2) && v2.length >= 2) T.v2 = [+v2[0], +v2[1]];
      if (Number.isFinite(theta)) T.theta = +theta;
      if (Number.isFinite(thetaPrev)) T.thetaPrev = +thetaPrev;
      if (Number.isFinite(halfTurns)) T.halfTurns = halfTurns | 0;
      return true;
    },
    gpuPack: () => {
      const tx = Math.ceil(Math.sqrt(M)), ty = Math.ceil(M / tx);
      const AW = tx * Gs, AH = ty * Gs;
      const xiArr = new Float32Array(2 * N), dArr = new Float32Array(2 * N);
      for (let a = 0; a < M; a++) {
        const qk = S.kIdx[a];
        xiArr[2 * qk] = B[a].xi; xiArr[2 * qk + 1] = 1.0;
        dArr[2 * qk] = B[a].d[0]; dArr[2 * qk + 1] = B[a].d[1];
      }
      const seaRgba = new Float32Array(4 * AW * AH);
      for (let m = 0; m < M; m++) {
        const sr = sea[m][0], si = sea[m][1];
        const mx0 = (m % tx) * Gs, my0 = ((m / tx) | 0) * Gs;
        for (let a = 0; a < M; a++) {
          const qk = S.kIdx[a], lx = qk % Gs, ly = (qk / Gs) | 0;
          const o4 = 4 * ((my0 + ly) * AW + (mx0 + lx));
          seaRgba[o4] = sr[a]; seaRgba[o4 + 1] = si[a];
          seaRgba[o4 + 2] = sr[M + a]; seaRgba[o4 + 3] = si[M + a];
        }
      }
      //   Match CPU initial display peak gain so V/P1/W brightness equals CPU f64
      const g1r = new Float64Array(N), g1i = new Float64Array(N);
      const sr0 = sea[0][0], si0 = sea[0][1];
      for (let a = 0; a < M; a++) {
        const qk = S.kIdx[a];
        g1r[qk] = Math.SQRT1_2 * (sr0[a] + sr0[M + a]) * Gs;
        g1i[qk] = Math.SQRT1_2 * (si0[a] - si0[M + a]) * Gs;
      }
      _fft2d(g1r, g1i, Gs, true);
      let peak2 = 0;
      for (let c = 0; c < N; c++) { const a2 = g1r[c] * g1r[c] + g1i[c] * g1i[c]; if (a2 > peak2) peak2 = a2; }
      const dispGain = peak2 > 0 ? 1 / Math.sqrt(peak2) : 1.0;
      const vExtArr = S.Vtrap ? Float32Array.from(S.Vtrap) : null;
      return { Gs, M, Up: UpCur, xiArr, dArr, seaRgba, dispGain, vExtArr };
    },
    updateLiveParams: ({ Up: nextUp, Vtrap: nextVtrap, xiArr, dArr } = {}) => {
      let changed = false;
      if (Number.isFinite(nextUp) && nextUp > 0 && Math.abs(nextUp - UpCur) > 1e-12) {
        UpCur = nextUp; T.Up = UpCur; changed = true;
      }
      if (nextVtrap !== undefined) {
        S.setVtrap(nextVtrap); changed = true;
      }
      if (xiArr && xiArr.length >= 2 * N) {
        for (let a = 0; a < M; a++) {
          const qk = S.kIdx[a];
          B[a].xi = xiArr[2 * qk];
        }
        changed = true;
      }
      if (dArr && dArr.length >= 2 * N) {
        for (let a = 0; a < M; a++) {
          const qk = S.kIdx[a];
          B[a].d[0] = dArr[2 * qk]; B[a].d[1] = dArr[2 * qk + 1];
          S.dGridR[qk] = B[a].d[0]; S.dGridI[qk] = B[a].d[1];
        }
        changed = true;
      }
      if (changed && !o.skipSolve && sea.length === M && sea[0][0].some((x) => x !== 0)) {
        _majGapFromSea(S, sea, UpCur, DrCur, DiCur, bufs);
        const info = evalEnergy(sea, DrCur, DiCur);
        T.eTot0 = info.eTot; T.eTot = info.eTot; T.eDrift = 0;
        T.gapRms = info.gapRms; T.dMax = info.dMax;
      }
      return changed;
    },
    read: () => ({
      t: T.t, steps: T.steps, M, nSea: M, Gs, Up: UpCur, Up0, D0, isBowl, hasVext: !!S.Vtrap,
      eTot0: T.eTot0, eTot: T.eTot, eDrift: T.eDrift, normErr: T.normErr,
      gapRms0: T.gapRms0, gapRms: T.gapRms, dMax: T.dMax,
      nVortices: T.nVortices, vortices: T.nVortices, theta: T.theta, halfTurns: T.halfTurns,
      v1: T.v1, v2: T.v2, cores: T.cores,
    }),
    spectra: () => {
      //   Project lowest 2 complex BdG modes (sea[0], sea[1]) into 4 C-real Majorana display channels
      const out = [];
      for (let p = 0; p < 2; p++) {
        const sr = sea[p] ? sea[p][0] : sea[0][0], si = sea[p] ? sea[p][1] : sea[0][1];
        const a1 = [], a2 = [];
        for (let a = 0; a < M; a++) {
          const uR = sr[a], uI = si[a], vR = sr[M + a], vI = si[M + a];
          const g1r = Math.SQRT1_2 * (uR + vR), g1i = Math.SQRT1_2 * (uI - vI);
          const g2r = Math.SQRT1_2 * (-uI - vI), g2i = Math.SQRT1_2 * (uR - vR);
          if (g1r * g1r + g1i * g1i > 1e-16) a1.push([B[a].mx, B[a].my, g1r, g1i]);
          if (g2r * g2r + g2i * g2i > 1e-16) a2.push([B[a].mx, B[a].my, g2r, g2i]);
        }
        out.push(a1, a2);
      }
      return out;
    },
    pair: (Gf) => {
      const fr = Float64Array.from(DrCur), fi = Float64Array.from(DiCur);
      _fft2d(fr, fi, Gs, false);
      const ur = new Float64Array(Gf * Gf), ui = new Float64Array(Gf * Gf), half = Gs >> 1, sc = (Gf * Gf) / N;
      for (let my = -half; my < half; my++) for (let mx = -half; mx < half; mx++) {
        const src = ((my + Gs) % Gs) * Gs + ((mx + Gs) % Gs);
        const dst = ((my + Gf) % Gf) * Gf + ((mx + Gf) % Gf);
        ur[dst] = fr[src] * sc; ui[dst] = fi[src] * sc;
      }
      _fft2d(ur, ui, Gf, true);
      const out = new Float32Array(2 * Gf * Gf);
      for (let c = 0; c < Gf * Gf; c++) { out[2 * c] = ur[c]; out[2 * c + 1] = ui[c]; }
      return out;
    },
  };
  return T;
}



