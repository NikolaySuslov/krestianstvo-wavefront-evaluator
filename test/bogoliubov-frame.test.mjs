import test from "node:test";
import assert from "node:assert/strict";
import {
  qfPartnerTable,
  qfStep,
  qfId,
  qfComp,
  qfPow,
  qfInv,
  qfFwd,
  qfCommuteErr,
} from "../public/bogoliubov-frame.js";

test("qfPartnerTable is an involution mapping (kx, ky) to (-kx, -ky) mod G", () => {
  const G = 8;
  const P = qfPartnerTable(G);
  assert.equal(P.length, G * G);
  for (let k = 0; k < P.length; k++) {
    assert.equal(P[P[k]], k, "partner map must be an involution");
  }
  assert.equal(P[0], 0, "DC mode is self-partnered");
  assert.equal(P[4 * G + 4], 4 * G + 4, "Nyquist mode is self-partnered");
  assert.equal(P[1 * G + 2], 7 * G + 6);
});

test("qfStep is strictly symplectic (|alpha|^2 - |mu|^2 = 1) for real symmetric dispersion", () => {
  const G = 8, N = G * G;
  const re = new Float64Array(N);
  for (let ky = 0; ky < G; ky++) {
    const py = (2 * Math.PI * (ky < G / 2 ? ky : ky - G)) / G;
    for (let kx = 0; kx < G; kx++) {
      const px = (2 * Math.PI * (kx < G / 2 ? kx : kx - G)) / G;
      re[ky * G + kx] = -(2 - Math.cos(px) - Math.cos(py));
    }
  }
  const U = qfStep({ re }, 0.35, N);
  for (let k = 0; k < N; k++) {
    const det = (U.ar[k] ** 2 + U.ai[k] ** 2) - (U.mr[k] ** 2 + U.mi[k] ** 2);
    assert.ok(Math.abs(det - 1) < 1e-13, `symplectic det error at k=${k}: ${det}`);
  }
});

test("qfComp, qfPow, qfFwd, and qfInv satisfy group laws and exact inversion", () => {
  const G = 8, N = G * G;
  const P = qfPartnerTable(G);
  const makeLam = (scale) => {
    const re = new Float64Array(N);
    for (let ky = 0; ky < G; ky++) {
      const py = (2 * Math.PI * (ky < G / 2 ? ky : ky - G)) / G;
      for (let kx = 0; kx < G; kx++) {
        const px = (2 * Math.PI * (kx < G / 2 ? kx : kx - G)) / G;
        re[ky * G + kx] = scale * (2 - Math.cos(px) - Math.cos(py));
      }
    }
    return { re };
  };

  const A = qfStep(makeLam(-1.0), 0.25, N);
  const B = qfStep(makeLam(-1.4), 0.18, N);
  const C = qfStep(makeLam(-0.7), 0.30, N);

  // Associativity: (C ∘ B) ∘ A == C ∘ (B ∘ A)
  const L = qfComp(qfComp(C, B, P), A, P);
  const R = qfComp(C, qfComp(B, A, P), P);
  for (let k = 0; k < N; k++) {
    assert.ok(Math.abs(L.ar[k] - R.ar[k]) < 1e-13);
    assert.ok(Math.abs(L.ai[k] - R.ai[k]) < 1e-13);
    assert.ok(Math.abs(L.mr[k] - R.mr[k]) < 1e-13);
    assert.ok(Math.abs(L.mi[k] - R.mi[k]) < 1e-13);
  }

  // Binary power matches repeated composition
  const P5 = qfPow(A, 5, P);
  let seq = qfId(N);
  for (let i = 0; i < 5; i++) seq = qfComp(A, seq, P);
  for (let k = 0; k < N; k++) {
    assert.ok(Math.abs(P5.ar[k] - seq.ar[k]) < 1e-13);
    assert.ok(Math.abs(P5.ai[k] - seq.ai[k]) < 1e-13);
    assert.ok(Math.abs(P5.mr[k] - seq.mr[k]) < 1e-13);
    assert.ok(Math.abs(P5.mi[k] - seq.mi[k]) < 1e-13);
  }

  // Exact inversion: qfFwd(U, ...qfInv(U, F)) == F and qfInv(U, ...qfFwd(U, L)) == L
  const Fr = Float64Array.from({ length: N }, (_, k) => Math.cos(0.37 * k + 0.1));
  const Fi = Float64Array.from({ length: N }, (_, k) => Math.sin(0.53 * k - 0.2));
  const [Lr, Li] = qfInv(P5, Fr, Fi, P);
  const [Fr2, Fi2] = qfFwd(P5, Lr, Li, P);
  for (let k = 0; k < N; k++) {
    assert.ok(Math.abs(Fr2[k] - Fr[k]) < 1e-12, `Fr mismatch at ${k}`);
    assert.ok(Math.abs(Fi2[k] - Fi[k]) < 1e-12, `Fi mismatch at ${k}`);
  }
});

test("qfCommuteErr vanishes for real ±1 symmetric masks and flags complex phase masks", () => {
  const G = 8, N = G * G;
  const P = qfPartnerTable(G);
  const re = new Float64Array(N);
  for (let ky = 0; ky < G; ky++) {
    const py = (2 * Math.PI * (ky < G / 2 ? ky : ky - G)) / G;
    for (let kx = 0; kx < G; kx++) {
      const px = (2 * Math.PI * (kx < G / 2 ? kx : kx - G)) / G;
      re[ky * G + kx] = -(2 - Math.cos(px) - Math.cos(py));
    }
  }
  const U = qfPow(qfStep({ re }, 0.4, N), 4, P);

  // Even real ±1 mask (D_k = D_{-k} ∈ {+1, -1}): commutes exactly with Bogoliubov pair map
  const DrEven = new Float64Array(N), DiEven = new Float64Array(N);
  for (let k = 0; k < N; k++) DrEven[k] = (k % 2 === 0 && P[k] % 2 === 0) ? 1 : -1;
  assert.equal(qfCommuteErr(U, DrEven, DiEven, P), 0);

  // Uniform S-gate phase mask (D_k = i): D_k != D_{-k}^* = -i, so does NOT commute when mu != 0
  const DrS = new Float64Array(N), DiS = new Float64Array(N).fill(1);
  assert.ok(qfCommuteErr(U, DrS, DiS, P) > 1e-4);
});
