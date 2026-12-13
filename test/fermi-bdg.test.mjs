import test from "node:test";
import assert from "node:assert/strict";
import {
  symEig,
  hermEigGen,
  couplingFromEb,
  homogeneousEOS,
  ldaBdg,
  majoranaDipole,
  majoranaLive,
  majoranaQubitGate,
  majoranaQubitLive,
  majoranaExchange,
  majoranaDeriveFluid,
  majoranaTdhfbLive,
  makeTdhfb,
} from "../public/fermi-bdg.js";
import { makeFresnelCascade, makeFresnelOperator } from "../public/fresnel-cascade.js";

const runGen = (gen) => {
  for (;;) {
    const s = gen.next();
    if (s.done) return s.value;
  }
};

const makeLatticeDispersion = (G) => {
  const E = new Float64Array(G * G);
  for (let ky = 0; ky < G; ky++) {
    const ay = ky < G / 2 ? ky : ky - G;
    const py = (2 * Math.PI * ay) / G;
    for (let kx = 0; kx < G; kx++) {
      const ax = kx < G / 2 ? kx : kx - G;
      const px = (2 * Math.PI * ax) / G;
      // Clean tight-binding lattice dispersion: 2 - cos(px) - cos(py) >= 0, even in k
      E[ky * G + kx] = 2 - Math.cos(px) - Math.cos(py);
    }
  }
  return E;
};

test("symEig and hermEigGen satisfy A·v = λ·v and orthonormality to < 1e-12", () => {
  const n = 5;
  const A = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = i; j < n; j++) {
      const v = i === j ? (i + 1) * 0.7 : Math.sin(3 * i + 5 * j) * 0.4;
      A[i * n + j] = v;
      A[j * n + i] = v;
    }
  }
  const { d, V } = symEig(Float64Array.from(A), n);
  for (let k = 0; k < n; k++) {
    let norm2 = 0, maxRes = 0;
    for (let i = 0; i < n; i++) {
      norm2 += V[i * n + k] ** 2;
      let av = 0;
      for (let j = 0; j < n; j++) av += A[i * n + j] * V[j * n + k];
      maxRes = Math.max(maxRes, Math.abs(av - d[k] * V[i * n + k]));
    }
    assert.ok(Math.abs(norm2 - 1) < 1e-12);
    assert.ok(maxRes < 1e-12);
  }

  // Complex Hermitian 4x4 via hermEigGen
  const m = 4;
  const Hr = new Float64Array([
    1.2, 0.3, -0.1, 0.2,
    0.3, 2.0, 0.4, -0.2,
    -0.1, 0.4, 0.8, 0.5,
    0.2, -0.2, 0.5, 1.7,
  ]);
  const Hi = new Float64Array([
    0, 0.25, -0.35, 0.1,
    -0.25, 0, 0.15, 0.4,
    0.35, -0.15, 0, -0.3,
    -0.1, -0.4, 0.3, 0,
  ]);
  const r = runGen(hermEigGen(Float64Array.from(Hr), Float64Array.from(Hi), m));
  for (let k = 0; k < m; k++) {
    let n2 = 0, maxRes = 0;
    for (let i = 0; i < m; i++) {
      const vr = r.Vr[i * m + k], vi = r.Vi[i * m + k];
      n2 += vr * vr + vi * vi;
      let ar = 0, ai = 0;
      for (let j = 0; j < m; j++) {
        const x = Hr[i * m + j], y = Hi[i * m + j];
        const ur = r.Vr[j * m + k], ui = r.Vi[j * m + k];
        ar += x * ur - y * ui;
        ai += x * ui + y * ur;
      }
      maxRes = Math.max(maxRes, Math.hypot(ar - r.d[k] * vr, ai - r.d[k] * vi));
    }
    assert.ok(Math.abs(n2 - 1) < 1e-12);
    assert.ok(maxRes < 1e-12);
  }
});

test("homogeneousEOS and ldaBdg produce monotone density and positive pairing gap", () => {
  const epsFn = (k) => 0.5 * k * k;
  const kc = Math.PI;
  const Eb = 0.2;
  const g = couplingFromEb(epsFn, Eb, kc);
  assert.ok(g > 0 && Number.isFinite(g));

  const eos = homogeneousEOS({ eps: epsFn, kc, g, mus: [0.1, 0.4, 0.8], nk: 400 });
  assert.ok(eos.n[0] < eos.n[1] && eos.n[1] < eos.n[2], "density must increase with mu");
  assert.ok(eos.D.every((v) => v > 0), "pairing gap must be positive at T=0");

  // LDA BdG on a small 2D lattice with harmonic-like radial trap Vp
  const G = 16;
  const epsTab = makeLatticeDispersion(G);
  const Vp = new Float64Array(20);
  for (let i = 0; i < 20; i++) Vp[i] = 0.05 * i;
  const lda = ldaBdg({ eps: epsTab, Ec: 2.5, Eb: 0.25, T: 0, Vp, Nsp: 4, nb: 120, nv: 30, fast: true });
  assert.ok(Math.abs(lda.N - 8) < 1e-3, `total particle number should match 2*Nsp=8, got ${lda.N}`);
  assert.ok(lda.D[0] > 0, "central pairing gap should be positive");
  assert.ok(lda.n[0] >= lda.n[19], "density should be higher at trap center than edge");
});

test("majoranaDipole and majoranaLive exhibit topological Chern |C|=1 and C-symmetric zero modes", () => {
  const Gm = 16;
  const E = makeLatticeDispersion(Gm);
  const dip = majoranaDipole({ E, Gm, Gs: 16, mu: 0.8, D0: 0.35, W: 0.9, d: 6 });
  assert.equal(Math.abs(dip.chern), 1, `expected topological weak-pairing |C|=1, got ${dip.chern}`);
  assert.ok(dip.levels[0] >= 0 && dip.levels[0] < dip.minigap);
  assert.ok(dip.gammaA.core1 > dip.gammaA.core2, "gammaA should localize on core 1");

  // Strong pairing (mu < 0 below band bottom) must be topologically trivial C = 0
  const triv = majoranaDipole({ E, Gm, Gs: 16, mu: -0.5, D0: 0.35, W: 1.0, d: 0 });
  assert.equal(triv.chern, 0);

  // Live stepping preserves norm and keeps overlap matrix near orthogonal
  const live = majoranaLive({ E, Gm, Gs: 16, mu: 0.8, D0: 0.35, W: 0.9, d: 6, hMax: 0.4 });
  live.step(0.05, 0.5);
  live.step(0.10, 0.5);
  const rd = live.read();
  assert.ok(rd.kept > 0.99 && rd.kept <= 1.0001, `expected near-unit kept weight, got ${rd.kept}`);
  assert.ok(live.weights().length === 2);
});

test("majoranaQubitGate maps exact SO(4) Majorana braids to non-commuting SU(2) Clifford gates", () => {
  // Identity
  const gI = majoranaQubitGate([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]);
  assert.equal(gI.gate, "I");
  assert.ok(Math.abs(gI.fidelity - 1) < 1e-12);
  assert.ok(Math.abs(gI.pFlip) < 1e-12);

  // Half-exchange B12: γ₁ → γ₂, γ₂ → −γ₁ (S = Rz(+π/2) phase gate on even-parity qubit)
  const R_B12 = [[0, -1, 0, 0], [1, 0, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  const gS = majoranaQubitGate(R_B12);
  assert.equal(gS.gate, "S (Rz +π/2)");
  assert.ok(Math.abs(gS.fidelity - 1) < 1e-12);
  assert.ok(Math.abs(gS.angle - Math.PI / 2) < 1e-12);
  assert.ok(Math.abs(gS.fromPlus[1] - 1) < 1e-12, "S rotates |+⟩ to |+i⟩");
  assert.ok(Math.abs(gS.pFlip) < 1e-12);

  // Double exchange B12^2: γ₁ → −γ₁, γ₂ → −γ₂ (Pauli-Z)
  const R_Z = [[-1, 0, 0, 0], [0, -1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  const gZ = majoranaQubitGate(R_Z);
  assert.equal(gZ.gate, "Z (Rz π)");
  assert.ok(Math.abs(gZ.fidelity - 1) < 1e-12);

  // Cross-dipole loop (v₂ around a₁): γ₂ → −γ₂, γ₃ → −γ₃ (Pauli-X bit flip)
  const R_X = [[1, 0, 0, 0], [0, -1, 0, 0], [0, 0, -1, 0], [0, 0, 0, 1]];
  const gX = majoranaQubitGate(R_X);
  assert.equal(gX.gate, "X (bit-flip)");
  assert.ok(Math.abs(gX.fidelity - 1) < 1e-12);
  assert.ok(Math.abs(gX.pFlip - 1) < 1e-12, "X flips |0⟩_L to |1⟩_L");

  // Second-pair half-exchange B34 gives the SAME S gate on the even-parity qubit
  const R_B34 = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, -1], [0, 0, 1, 0]];
  const gS2 = majoranaQubitGate(R_B34);
  assert.equal(gS2.gate, "S (Rz +π/2)");
  assert.ok(Math.abs(gS2.fidelity - 1) < 1e-12);

  // Non-commutativity & full 24-element Clifford classification (with exact θ = π tilted axes):
  const mul4 = (A, B) => Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (_, j) => {
    let s = 0; for (let k = 0; k < 4; k++) s += A[i][k] * B[k][j]; return s;
  }));
  const gXS = majoranaQubitGate(mul4(R_X, R_B12));
  const gSX = majoranaQubitGate(mul4(R_B12, R_X));
  assert.equal(gXS.gate, "X·S");
  assert.ok(Math.abs(gXS.fidelity - 1) < 1e-12, `expected exact X·S fidelity 1, got ${gXS.fidelity}`);
  assert.ok(Math.abs(gXS.axis[0] - Math.SQRT1_2) < 1e-12 && Math.abs(gXS.axis[1] + Math.SQRT1_2) < 1e-12, `X·S axis must be [1/√2, -1/√2, 0], got ${gXS.axis}`);
  assert.equal(gSX.gate, "S·X");
  assert.ok(Math.abs(gSX.fidelity - 1) < 1e-12, `expected exact S·X fidelity 1, got ${gSX.fidelity}`);
  assert.ok(Math.abs(gSX.axis[0] - Math.SQRT1_2) < 1e-12 && Math.abs(gSX.axis[1] - Math.SQRT1_2) < 1e-12, `S·X axis must be [1/√2, +1/√2, 0], got ${gSX.axis}`);
  const diff = Math.hypot(
    gXS.fromPlus[0] - gSX.fromPlus[0],
    gXS.fromPlus[1] - gSX.fromPlus[1],
    gXS.fromPlus[2] - gSX.fromPlus[2],
  );
  assert.ok(diff > 1.9, `S and X must not commute on |+⟩_L, Bloch diff=${diff}`);

  // Polar re-orthogonalization removes shrinkage bias on angle while reporting raw unitarity & isClifford honestly
  const sLeak = Math.sqrt(0.5);
  const gLeak = majoranaQubitGate([[sLeak, 0, 0, 0], [0, sLeak, 0, 0], [0, 0, sLeak, 0], [0, 0, 0, sLeak]]);
  assert.ok(Math.abs(gLeak.angle) < 1e-12, `polar-projected scaled I must have angle 0, got ${gLeak.angle}`);
  assert.ok(Math.abs(gLeak.unitarity - 0.25) < 1e-12, `raw unitarity must drop as kept² (0.25), got ${gLeak.unitarity}`);
  assert.equal(gLeak.isClifford, false, "leaked R must not pass isClifford gate");
});

test("majoranaExchange executes true same-sign half-exchange (γ₁ → γ₂, γ₂ → −γ₁) and cross-dipole X gate on 4-core torus", () => {
  const G = 24;
  const E = makeLatticeDispersion(G);
  const mu = 0.45, D0 = 0.50, W = 0.95;

  // Same-sign half-exchange of the two +1 vortices (v1 <-> v2) while a1, a2 stay fixed
  const ex = majoranaExchange({ E, Gm: G, Gs: 24, mu, D0, W, Wd: W, d: 12, mode: "exchange", T: 300, dt: 0.6 });
  assert.ok(ex.eps0 < 0.05 * ex.minigap && ex.eps1 < 0.05 * ex.minigap, "4 zero modes must sit well below minigap");
  assert.ok(ex.Oim < 1e-12, `C-reality violated: Oim=${ex.Oim}`);
  assert.equal(ex.detW, 1, "Pfaffian basis orientation det(W) must be locked to +1");
  assert.ok(ex.kept > 0.90 && ex.keptInst > 0.90, `expected adiabatic kept > 0.90, got kept=${ex.kept}, keptInst=${ex.keptInst}`);
  // Ivanov half-exchange signature: diagonal near 0, opposite-sign off-diagonals near ±1, cores 3 & 4 invariant
  assert.ok(Math.abs(ex.R[0][0]) < 0.2 && Math.abs(ex.R[1][1]) < 0.2, "swapped Majoranas should leave diagonal");
  assert.ok(ex.R[1][0] > 0.85 && ex.R[0][1] < -0.85, `expected γ₁ → +γ₂ and γ₂ → −γ₁, got R10=${ex.R[1][0]}, R01=${ex.R[0][1]}`);
  assert.ok(ex.R[2][2] > 0.85 && ex.R[3][3] > 0.85, "stationary antivortex Majoranas should stay invariant");
  assert.equal(ex.qubit.gate, "S (Rz +π/2)");
  assert.ok(ex.qubit.fidelity > 0.98, `expected S-gate fidelity > 0.98, got ${ex.qubit.fidelity}`);
  assert.equal(ex.qubitGeo.gate, "S (Rz +π/2)", "pure Wilczek–Zee geometric holonomy must also identify S");
  assert.ok(ex.qubitGeo.fidelity > 0.99, `expected geometric holonomy S fidelity > 0.99, got ${ex.qubitGeo.fidelity}`);

  // Cross-dipole loop (v2 around a1) acts as Pauli-X bit flip on the same 4-Majorana qubit
  const xg = majoranaExchange({ E, Gm: G, Gs: 24, mu, D0, W, Wd: W, d: 12, mode: "x-gate", T: 420, dt: 0.6 });
  assert.ok(xg.Oim < 1e-12, `C-reality violated: Oim=${xg.Oim}`);
  assert.equal(xg.qubit.gate, "X (bit-flip)");
  assert.ok(xg.qubit.pFlip > 0.90, `expected bit-flip pFlip > 0.90, got ${xg.qubit.pFlip}`);
  assert.equal(xg.qubitGeo.gate, "X (bit-flip)");
  assert.ok(xg.qubitGeo.fidelity > 0.99, `expected geometric holonomy X fidelity > 0.99, got ${xg.qubitGeo.fidelity}`);

  // Composite sequence (S then X) geometric holonomy lands cleanly on X·S in the 24-element Clifford group
  const seqL = majoranaQubitLive({ E, Gm: G, Gs: 24, mu, D0, W, Wd: W, d: 12, mode: "seq", gates: ["exchange", "x-gate"] });
  seqL.step(1, 0);
  const seqRd = seqL.read();
  assert.equal(seqRd.qubitGeo.gate, "X·S", `expected composite geometric holonomy X·S, got ${seqRd.qubitGeo.gate}`);
  assert.ok(seqRd.qubitGeo.fidelity > 0.99, `expected X·S geometric fidelity > 0.99, got ${seqRd.qubitGeo.fidelity}`);

  // Live stepper API: rest evolution Udyn matches exact RK4 static Os to machine precision, and spectra/weights/pair work
  const liveRest = majoranaQubitLive({ E, Gm: G, Gs: 24, mu, D0, W, Wd: W, d: 12, mode: "rest", hMax: 0.6 });
  for (let s = 0; s < 50; s++) liveRest.step(0, 0.6);
  const rdRest = liveRest.read();
  let maxUerr = 0;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) maxUerr = Math.max(maxUerr, Math.abs(rdRest.Os[i][j] - rdRest.Udyn[i][j]));
  assert.ok(maxUerr < 1e-10, `static Udyn must match Os, got maxErr=${maxUerr}`);
  assert.equal(liveRest.spectra().length, 4);
  assert.equal(liveRest.weights().length, 4);
  assert.equal(liveRest.cores().length, 4);
  assert.ok(rdRest.keptInst > 0.999);
  const pf = liveRest.pair(24);
  assert.equal(pf.length, 2 * 24 * 24);
});

test("4-FFT BdG operator matches dense applyOf to < 1e-13 and living cGPE/TDGL superfluid executes S, X, and noisy topological protection", () => {
  const G = 32;
  const E = makeLatticeDispersion(G);
  const mu = 0.45, D0 = 0.42, W = 0.90;

  // 1. Exact equivalence between O(N log N) 4-FFT applyFftOf and O(M^2) dense applyOf on arbitrary complex Delta
  const Lref = majoranaQubitLive({ E, Gm: G, Gs: 32, mu, D0, W, Wd: W, d: 16, mode: "exchange", fluid: true, disorder: 0.15, noise: 0.0, seed: 42 });
  const { S } = Lref;
  const [Dr, Di] = Lref.fluid.delta();
  const Hdense = S.applyOf(Dr, Di);
  const HfftC = S.applyFftOf(Dr, Di, true);
  const HfftG = S.applyFftOf(Dr, Di, false);
  const or1 = new Float64Array(S.n), oi1 = new Float64Array(S.n), or2 = new Float64Array(S.n), oi2 = new Float64Array(S.n);
  // Test on C-real vector (cSign = +1), C-anti-real H*v (cSign = -1), and general non-C-real vector
  Hdense(Lref.G0[0][0], Lref.G0[0][1], or1, oi1);
  HfftC(Lref.G0[0][0], Lref.G0[0][1], or2, oi2, 1);
  let errPlus = 0;
  for (let j = 0; j < S.n; j++) errPlus = Math.max(errPlus, Math.hypot(or1[j] - or2[j], oi1[j] - oi2[j]));
  assert.ok(errPlus < 1e-13, `C-real 4-FFT operator mismatch: ${errPlus}`);

  const h2r1 = new Float64Array(S.n), h2i1 = new Float64Array(S.n), h2r2 = new Float64Array(S.n), h2i2 = new Float64Array(S.n);
  Hdense(or1, oi1, h2r1, h2i1);
  HfftC(or2, oi2, h2r2, h2i2, -1);
  let errMinus = 0;
  for (let j = 0; j < S.n; j++) errMinus = Math.max(errMinus, Math.hypot(h2r1[j] - h2r2[j], h2i1[j] - h2i2[j]));
  assert.ok(errMinus < 1e-13, `C-anti-real H^2 4-FFT operator mismatch: ${errMinus}`);

  const gr = Float64Array.from({ length: S.n }, (_, j) => Math.sin(j * 0.37 + 0.1));
  const gi = Float64Array.from({ length: S.n }, (_, j) => Math.cos(j * 0.53 - 0.2));
  Hdense(gr, gi, or1, oi1);
  HfftG(gr, gi, or2, oi2);
  let errGen = 0;
  for (let j = 0; j < S.n; j++) errGen = Math.max(errGen, Math.hypot(or1[j] - or2[j], oi1[j] - oi2[j]));
  assert.ok(errGen < 1e-13, `General 4-FFT operator mismatch: ${errGen}`);

  // 2. Level 1 medium-native living superfluid S-gate exchange (shared IFS dispersion Ω(k) + derived static-BdG constants + fluidScale=1 + projected δκ_M)
  const exF = majoranaExchange({ E, Gm: G, Gs: 32, mu, D0, W, Wd: W, d: 16, mode: "exchange", T: 1100, dt: 0.6, fluid: true, seed: 7 });
  assert.equal(exF.fluid, true);
  assert.equal(exF.backReact, true, "Two-way fermion -> P2 back-reaction must be enabled by default");
  assert.equal(exF.fluidScale, 1.0, "One law, one clock: fluidScale must be 1.0 by construction");
  assert.equal(exF.gFb, 0, "Ad-hoc density back-reaction must be dropped (gFb === 0)");
  assert.ok(Math.abs(exF.xiHeal - exF.xi / Math.SQRT2) < 0.05, `Expected derived xiHeal ≈ xi/sqrt(2), got xiHeal=${exF.xiHeal}, xi=${exF.xi}`);
  assert.ok(Math.abs(exF.gGap - exF.gNL * exF.Up / D0) < 1e-12, "gGap must equal exact gap-equation coupling gNL * Up / D0");
  assert.ok(exF.Oim < 1e-12, `Living fluid C-reality violated: Oim=${exF.Oim}`);
  assert.equal(exF.fluidVortices, 4, `Expected 4 emergent superfluid vortices, got ${exF.fluidVortices}`);
  assert.ok(exF.fluidLagMax > 0.05, `Expected real non-zero optical-tweezer vortex lag, got ${exF.fluidLagMax}`);
  assert.ok(Number.isFinite(exF.fluidPhi), `Expected finite tracked superfluid global phase, got ${exF.fluidPhi}`);
  assert.ok(exF.kept > 0.70 && exF.keptInst > 0.98, `Expected adiabatic kept > 0.70 & inst > 0.98, got kept=${exF.kept}, inst=${exF.keptInst}`);
  assert.equal(exF.qubit.gate, "S (Rz +π/2)", `Living fluid exchange should yield S gate, got ${exF.qubit.gate}`);
  assert.ok(exF.qubit.fidelity > 0.98, `Living fluid S-gate fidelity > 0.98, got ${exF.qubit.fidelity}`);
  assert.equal(exF.qubitGeo.gate, "S (Rz +π/2)");
  assert.ok(exF.qubitGeo.fidelity > 0.97, `Living fluid geometric holonomy S fidelity > 0.97, got ${exF.qubitGeo.fidelity}`);

  // 3. Level 1 living superfluid X-gate bit flip
  const xgF = majoranaExchange({ E, Gm: G, Gs: 32, mu, D0, W, Wd: W, d: 16, mode: "x-gate", T: 1120, dt: 0.6, fluid: true, seed: 11 });
  assert.equal(xgF.fluidVortices, 4);
  assert.equal(xgF.qubit.gate, "X (bit-flip)", `Living fluid x-gate should yield X, got ${xgF.qubit.gate}`);
  assert.ok(xgF.qubit.fidelity > 0.97, `Living fluid X fidelity > 0.97, got ${xgF.qubit.fidelity}`);
  assert.ok(xgF.qubit.pFlip > 0.95, `Living fluid X pFlip > 0.95, got ${xgF.qubit.pFlip}`);

  // 4. Topological protection: static disorder (10% RMS) + deterministic thermal noise in living superfluid
  const exN = majoranaExchange({ E, Gm: G, Gs: 32, mu, D0, W, Wd: W, d: 16, mode: "exchange", T: 1300, dt: 0.6, fluid: true, disorder: 0.10, noise: 0.015, seed: 99 });
  assert.equal(exN.fluidVortices, 4, `Vortices must survive disorder+noise, got ${exN.fluidVortices}`);
  assert.equal(exN.qubit.gate, "S (Rz +π/2)", `Topological S gate must survive disorder+noise, got ${exN.qubit.gate}`);
  assert.ok(exN.qubit.fidelity > 0.95, `Noisy S fidelity must stay > 0.95, got ${exN.qubit.fidelity}`);

  // 5. Unpinned C4-symmetric Free-Magnus exchange (Act 26: 0 pins, fluidScale=1, gamma=0, derived stiffness)
  const mag = majoranaExchange({ E, Gm: G, Gs: 32, mu, D0, W, Wd: W, d: 10, mode: "magnus", T: 600, dt: 0.6, seed: 1 });
  assert.equal(mag.isMagnus, true);
  assert.equal(mag.nPins, 0, "Act 26 must have ZERO pins (fully unpinned C4 torus)");
  assert.equal(mag.fluidScale, 1.0, "Act 26 must run on exact medium proper time (fluidScale === 1.0)");
  assert.equal(mag.gamma, 0, "Act 26 must run purely Hamiltonian (gamma === 0)");
  assert.equal(mag.magnusDone, true, `Free-Magnus half-exchange must reach |Δθ| >= π, got ${mag.magnusTheta}`);
  assert.ok(mag.magnusTheta >= Math.PI - 0.03, `Expected positive CCW Δθ >= π, got ${mag.magnusTheta}`);
  assert.equal(mag.fluidVortices, 4, `Free-Magnus must preserve 4 vortices, got ${mag.fluidVortices}`);
  assert.ok(mag.antivortexDriftMax < 0.5, `Unpinned antivortex drift must stay < 0.5 cells, got ${mag.antivortexDriftMax}`);
  assert.ok(mag.kept > 0.85 && mag.keptInst > 0.88 && mag.qubit.unitarity > 0.75, `Free-Magnus adiabaticity/unitarity too low: kept=${mag.kept}, inst=${mag.keptInst}, unit=${mag.qubit.unitarity}`);
  const isPhaseGate = (g) => g === "S (Rz +π/2)" || g === "S† (Rz −π/2)";
  assert.ok(isPhaseGate(mag.qubit.gate), `Unscripted Free-Magnus exchange must yield ±π/2 Ivanov phase gate (S/S†), got ${mag.qubit.gate}`);
  assert.ok(mag.qubit.fidelity > 0.98, `Free-Magnus S/S† fidelity > 0.98, got ${mag.qubit.fidelity}`);
  assert.equal(mag.qubitGeo.gate, mag.qubit.gate, `Free-Magnus geometric holonomy must match full evolution (${mag.qubit.gate}), got ${mag.qubitGeo.gate}`);
  assert.ok(mag.qubitGeo.fidelity > 0.98, `Free-Magnus geometric holonomy fidelity > 0.98, got ${mag.qubitGeo.fidelity}`);

  // 6. Level 2 syncExternal hook: global U(1) phase rotation of Delta & u -> e^{iPhi/2} u stays gauge-invariant
  const phi = 0.7, cs = Math.cos(phi), sn = Math.sin(phi), c2 = Math.cos(0.5 * phi), s2 = Math.sin(0.5 * phi);
  const DrRot = new Float64Array(S.N), DiRot = new Float64Array(S.N);
  for (let c = 0; c < S.N; c++) { DrRot[c] = cs * Dr[c] - sn * Di[c]; DiRot[c] = sn * Dr[c] + cs * Di[c]; }
  const Vrot = Lref.G0.map(([vr, vi]) => {
    const nr = new Float64Array(S.n), ni = new Float64Array(S.n);
    for (let a = 0; a < S.M; a++) {
      const ur = c2 * vr[a] - s2 * vi[a], ui = s2 * vr[a] + c2 * vi[a];
      nr[a] = ur; ni[a] = ui; nr[S.M + a] = ur; ni[S.M + a] = -ui;
    }
    return [nr, ni];
  });
  Lref.syncExternal({ Dr: DrRot, Di: DiRot, V: Vrot, u1: 0, dTau: 0, doHolonomy: true });
  const rdSync = Lref.read();
  assert.ok(Math.abs(rdSync.fluidPhi - phi) < 1e-12, `syncExternal must track fluidPhi=${phi}, got ${rdSync.fluidPhi}`);
  assert.equal(rdSync.qubit.gate, "I", `Gauge-rotated identity must read I, got ${rdSync.qubit.gate}`);
  assert.ok(rdSync.qubit.fidelity > 0.999999 && rdSync.qubitGeo.fidelity > 0.999999);
});

const makeFresnelBand = (G = 128) => {
  const casc = makeFresnelCascade({ G });
  const op = makeFresnelOperator(casc, G);
  const dt0 = 0.08, lam = op.at(0).lam, re = lam.re, im = lam.im;
  const modePhase = (lr, li, dt) => {
    const hr = (dt / 4) * lr, hi = (dt / 4) * li, fr = (dt / 2) * lr, fi = (dt / 2) * li;
    const hfr = hr * fr - hi * fi, hfi = hr * fi + hi * fr;
    const xr = 1 - hfr, xi = -hfi, t2r = 2 - hfr, t2i = -hfi;
    const m12r = -(hr * t2r - hi * t2i), m12i = -(hr * t2i + hi * t2r);
    return Math.atan2(xi + (fr - m12r) / 2, xr - (fi - m12i) / 2);
  };
  const p0 = modePhase(re[0], im ? (+im[0] || 0) : 0, dt0);
  const E = new Float64Array(G * G);
  for (let j = 0; j < G * G; j++) {
    const d = modePhase(re[j], im ? (+im[j] || 0) : 0, dt0) - p0;
    E[j] = -Math.atan2(Math.sin(d), Math.cos(d)) / dt0;
  }
  const kF0 = 0.8, mF = kF0 * G / (2 * Math.PI), m0 = Math.floor(mF), tt = mF - m0;
  const mu = E[m0] * (1 - tt) + E[m0 + 1] * tt;
  return { E, mu };
};

test("Pillar 1 & 2: Static-BdG derived fluid constants and fixed equilibrium-subtracted projected back-reaction", () => {
  const { E, mu } = makeFresnelBand(128);
  const D0 = 0.90 * mu, W = 3 * D0;
  const dInfo = majoranaDeriveFluid({ E, Gm: 128, Gs: 32, mu, D0, W, Wd: W });
  assert.ok(dInfo.Up > 0 && dInfo.Js > 0 && dInfo.cPair > 0 && dInfo.gNL > 0, "Derived fluid constants must be positive");
  assert.ok(Math.abs(dInfo.Js - dInfo.JsFinite) / dInfo.Js < 0.02, `Phase-twist Js (${dInfo.Js}) must match finite-diff JsFinite (${dInfo.JsFinite}) within 2%`);
  assert.ok(Math.abs(dInfo.xiGL - dInfo.xiBdG / Math.SQRT2) < 1e-12, "xiGL must equal xiBdG / sqrt(2)");

  // Verify zero double-counting at t = 0 and projection invariance against continuum leakage
  const L = majoranaQubitLive({ E, Gm: 128, Gs: 32, mu, D0, W, Wd: W, d: 10, mode: "magnus", seed: 1 });
  assert.equal(L.fluid.gFb, 0, "Density back-reaction gFb must be 0");
  assert.ok(L.fluid.fbGapNorm < 1e-12, `Equilibrium-subtracted deltaKappaM at t=0 must be zero, got ${L.fluid.fbGapNorm}`);

  // Perturb V with a pure continuum component orthogonal to Gframe — projected deltaKappaM must remain zero!
  const { S } = L;
  const leakR = new Float64Array(S.n), leakI = new Float64Array(S.n);
  for (let a = 0; a < S.M; a++) {
    const ur = Math.cos(a * 1.13), ui = Math.sin(a * 0.77);
    leakR[a] = ur; leakI[a] = ui; leakR[S.M + a] = ur; leakI[S.M + a] = -ui;
  }
  for (let m = 0; m < L.K; m++) {
    let dot = 0;
    for (let j = 0; j < S.n; j++) dot += L.Gframe[m][0][j] * leakR[j] + L.Gframe[m][1][j] * leakI[j];
    for (let j = 0; j < S.n; j++) { leakR[j] -= dot * L.Gframe[m][0][j]; leakI[j] -= dot * L.Gframe[m][1][j]; }
  }
  const Vleak = L.Gframe.map(([gr, gi], idx) => {
    const vr = Float64Array.from(gr), vi = Float64Array.from(gi);
    if (idx === 0) for (let j = 0; j < S.n; j++) { vr[j] += 0.4 * leakR[j]; vi[j] += 0.4 * leakI[j]; }
    return [vr, vi];
  });
  L.fluid.setBackReaction(Vleak, L.Gframe);
  assert.ok(L.fluid.fbGapNorm < 1e-11, `Continuum leakage orthogonal to Gframe must not feed back into deltaKappaM, got ${L.fluid.fbGapNorm}`);
});

test("Pillar 3: Act 26 Unpinned C4 Free-Magnus on Fresnel T6 (G=128) has 0 pins, fluidScale=1, <0.5 cell antivortex drift over 3 half-turns, and certifies S", () => {
  const { E, mu } = makeFresnelBand(128);
  const D0 = 0.90 * mu, W = 3 * D0;
  const L = majoranaQubitLive({ E, Gm: 128, Gs: 32, mu, D0, W, Wd: W, d: 10, mode: "magnus", seed: 1 });
  assert.equal(L.staticPins.length, 0, "Act 26 must have zero pins");
  assert.equal(L.fluidScale, 1.0, "Act 26 must run at fluidScale = 1.0");
  assert.equal(L.fluid.gamma, 0, "Act 26 must run at gamma = 0");
  let nVmax = 4, firstGate = null;
  for (let s = 1; s <= 2800; s++) {
    L.step(s / 2800, 0.8);
    if (L.fluidVortices > nVmax) nVmax = L.fluidVortices;
    if (!firstGate && L.magnusLastGate && L.magnusLastGate.halfTurns === 1) firstGate = L.magnusLastGate;
    if (L.magnusHalfTurns >= 3) break;
  }
  assert.equal(nVmax, 4, `Fresnel T6 Act 26 must stay 4v (no roton turbulence), got max ${nVmax}v`);
  assert.ok(L.magnusHalfTurns >= 3, `Act 26 must execute >= 3 continuous half-turns past 100%, got ${L.magnusHalfTurns} (Δθ=${(L.magnusTheta / Math.PI).toFixed(2)}π)`);
  assert.ok(L.antivortexDriftMax < 0.5, `Unpinned C4 antivortex drift over 3 half-turns must be < 0.5 cells, got ${L.antivortexDriftMax}`);
  assert.ok(firstGate, "Act 26 must record completed 1π half-turn gate");
  assert.equal(firstGate.qubit.gate, "S (Rz +π/2)", `Fresnel T6 Act 26 1π gate must be S, got ${firstGate.qubit.gate}`);
  assert.ok(firstGate.qubit.fidelity > 0.97, `Fresnel T6 Act 26 S fidelity > 0.97, got ${firstGate.qubit.fidelity}`);
  assert.equal(firstGate.qubitGeo.gate, "S (Rz +π/2)", `Fresnel T6 Act 26 1π geo holonomy must be S, got ${firstGate.qubitGeo.gate}`);
  assert.ok(firstGate.qubitGeo.fidelity > 0.97, `Fresnel T6 Act 26 geo S fidelity > 0.97, got ${firstGate.qubitGeo.fidelity}`);
  assert.ok(firstGate.kept > 0.80 && firstGate.keptInst > 0.88, `Fresnel T6 Act 26 adiabaticity must stay high: kept=${firstGate.kept}, inst=${firstGate.keptInst}`);
});

test("Pillar 3b: Act 27 Medium Bowl-Trap Free Exchange (0 pins, 0 antivortices, 0 flux) executes spontaneous S exchange on Fresnel T6", () => {
  const { E, mu } = makeFresnelBand(128);
  const D0 = 0.90 * mu, W = 3 * D0;
  const L = majoranaQubitLive({ E, Gm: 128, Gs: 32, mu, D0, W, Wd: W, d: 8, mode: "magnus-bowl", seed: 1 });
  assert.equal(L.isBowl, true);
  assert.equal(L.K, 2, "Bowl mode carries 2 same-sign +1 vortices (0 antivortices)");
  assert.equal(L.staticPins.length, 0, "Bowl mode must have 0 pins");
  assert.equal(L.fluidScale, 1.0, "Bowl mode must run at fluidScale = 1.0");
  assert.deepEqual(L.fluxAt(0.5), [0, 0], "Bowl mode must have zero torus flux");
  let firstGate = null;
  for (let s = 1; s <= 1200; s++) {
    L.step(s / 1200, 0.6);
    if (!firstGate && L.magnusLastGate && L.magnusLastGate.halfTurns === 1) { firstGate = L.magnusLastGate; break; }
  }
  assert.ok(firstGate, `Bowl mode must complete 1π exchange, reached Δθ=${(L.magnusTheta / Math.PI).toFixed(3)}π`);
  const validPhaseGates = ["S (Rz +π/2)", "S† (Rz −π/2)"];
  assert.ok(validPhaseGates.includes(firstGate.qubit.gate), `Bowl 1π exchange must yield ±π/2 Ivanov phase gate, got ${firstGate.qubit.gate}`);
  assert.ok(firstGate.qubit.fidelity > 0.99, `Bowl ±π/2 fidelity > 0.99, got ${firstGate.qubit.fidelity}`);
  assert.equal(firstGate.qubitGeo.gate, firstGate.qubit.gate, `Bowl geometric holonomy must match unitary gate (${firstGate.qubit.gate}), got ${firstGate.qubitGeo.gate}`);
  assert.ok(firstGate.qubitGeo.fidelity > 0.99, `Bowl geometric fidelity > 0.99, got ${firstGate.qubitGeo.fidelity}`);
});

test("Pillar 4: Act 28 Full-Sea Chiral p+ip TDHFB (Δ = U_p·κ from fermions, 0 cGPE, 0 pins) conserves energy & norm and exhibits spontaneous fermionic Magnus rotation", () => {
  const { E, mu } = makeFresnelBand(128);
  const D0 = 0.90 * mu, W = 1.6 * D0;
  const td = majoranaTdhfbLive({ E, Gm: 128, Gs: 32, mu, D0, W, Wd: W, d: 10, nSelfConsist: 1, hMax: 0.25 });
  const r0 = td.read();
  assert.ok(r0.nSea > 100, `Full occupied sea must contain > 100 spinors, got ${r0.nSea}`);
  assert.ok(r0.Up > 0 && r0.dMax > 0.8 * D0, `Self-consistent Δ = U_p·κ must form nonzero gap, got dMax=${r0.dMax}, D0=${D0}`);
  assert.equal(r0.vortices, 4, `Self-consistent static-BdG ground state must hold 4 vortices, got ${r0.vortices}`);
  for (let s = 0; s < 10; s++) td.step(0.4);
  const r1 = td.read();
  assert.ok(r1.normErr < 1e-5, `Full-sea TDHFB must conserve spinor norms, got normErr=${r1.normErr}`);
  assert.ok(r1.eDrift < 1e-6, `Full-sea TDHFB must conserve total HFB energy, got eDrift=${r1.eDrift}`);
  assert.equal(r1.vortices, 4, `Vortices must survive under self-consistent full-sea evolution, got ${r1.vortices}`);
  assert.ok(r1.theta > 0.01, `Fermionic Magnus force must spontaneously rotate vortices CCW, got Δθ=${r1.theta}`);
});

test("makeTdhfb initializes idempotent Bogoliubov projector R^2 = R and conserves trace under Crank-Nicolson", () => {
  const P = 8, McR = 4;
  // Construct orthonormal real basis orbitals Phi[McR x P] (4 Walsh-like modes on 8 sites)
  const Phi = new Float64Array(McR * P);
  const s = 1 / Math.sqrt(P);
  for (let p = 0; p < P; p++) {
    Phi[0 * P + p] = s;
    Phi[1 * P + p] = (p < 4 ? 1 : -1) * s;
    Phi[2 * P + p] = ((p % 4) < 2 ? 1 : -1) * s;
    Phi[3 * P + p] = ((p % 2) === 0 ? 1 : -1) * s;
  }
  const live = {
    Phi,
    P,
    e: Float64Array.from([-0.4, -0.1, 0.1, 0.4]),
    mu: 0,
    McR,
    g: 1.5,
    delta: Float64Array.from({ length: P }, (_, p) => 0.25 + 0.03 * Math.cos(p)),
    PX: Float64Array.from({ length: P }, (_, p) => p - 3.5),
    PY: new Float64Array(P),
  };

  const td = makeTdhfb({ live, Mw: 4, g1: 1.8, dt: 0.1, nSub: 2 });
  const n = 2 * td.Mw;
  const checkIdempotent = (R) => {
    let maxErr = 0, tr = 0;
    for (let i = 0; i < n; i++) {
      tr += R.r[i * n + i];
      for (let j = 0; j < n; j++) {
        let rr = 0, ri = 0;
        for (let k = 0; k < n; k++) {
          rr += R.r[i * n + k] * R.r[k * n + j] - R.i[i * n + k] * R.i[k * n + j];
          ri += R.r[i * n + k] * R.i[k * n + j] + R.i[i * n + k] * R.r[k * n + j];
        }
        maxErr = Math.max(maxErr, Math.hypot(rr - R.r[i * n + j], ri - R.i[i * n + j]));
      }
    }
    return { maxErr, tr };
  };

  const before = checkIdempotent(td.R);
  assert.ok(before.maxErr < 1e-11, `R^2 = R error at t=0: ${before.maxErr}`);
  assert.ok(Math.abs(before.tr - td.Mw) < 1e-11);

  for (let step = 0; step < 5; step++) td.step();
  const after = checkIdempotent(td.R);
  assert.ok(after.maxErr < 1e-10, `R^2 = R error after CN steps: ${after.maxErr}`);
  assert.ok(Math.abs(after.tr - td.Mw) < 1e-10);
});
