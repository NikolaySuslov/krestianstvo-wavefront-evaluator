import test from "node:test";
import assert from "node:assert/strict";
import {
  fromWXYZ,
  toWXYZ,
  qmul,
  qconj,
  qnorm2,
  su2,
  su2ApplyField,
  su2Lock,
  qcorrScore,
  su2PoseFit,
  se3DirectionalEnergy,
} from "../public/quaternion-pair.js";
import {
  dqmul,
  dqconjQ,
  dqnorm2,
  dqScrew,
  dqTranslation,
  dqApplyField,
  dqLock,
  dqcorrScore,
  dqPoseFit,
} from "../public/dual-quaternion.js";

const makeField = (N, seed = 1) => {
  let s = seed >>> 0;
  const rn = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s / 4294967296) - 0.5;
  };
  const mk = () => {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) { re[i] = rn(); im[i] = rn(); }
    return { re, im };
  };
  return { A: mk(), B: mk() };
};

test("quaternion algebra: associativity, non-commutativity, norm multiplicativity", () => {
  const a = fromWXYZ(0.5, -0.3, 0.7, 0.2);
  const b = fromWXYZ(-0.4, 0.6, -0.1, 0.8);
  const c = fromWXYZ(0.2, 0.1, -0.5, -0.4);
  const ab_c = toWXYZ(qmul(qmul(a, b), c));
  const a_bc = toWXYZ(qmul(a, qmul(b, c)));
  for (let k = 0; k < 4; k++) assert.ok(Math.abs(ab_c[k] - a_bc[k]) < 1e-14);

  const ab = toWXYZ(qmul(a, b)), ba = toWXYZ(qmul(b, a));
  const diff = Math.hypot(ab[0] - ba[0], ab[1] - ba[1], ab[2] - ba[2], ab[3] - ba[3]);
  assert.ok(diff > 0.1, "quaternions should not commute");
  assert.ok(Math.abs(qnorm2(qmul(a, b)) - qnorm2(a) * qnorm2(b)) < 1e-14);
});

test("su2 right-action commutes with global left complex phase e^{iφ} and preserves pair norm", () => {
  const N = 32;
  const { A, B } = makeField(N, 7);
  const u = su2(0.3, -0.7, 0.5, 1.1);
  assert.ok(Math.abs(qnorm2(u) - 1) < 1e-14);

  const phi = 0.87;
  const c = Math.cos(phi), s = Math.sin(phi);
  const rotC = (F) => {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      re[i] = c * F.re[i] - s * F.im[i];
      im[i] = c * F.im[i] + s * F.re[i];
    }
    return { re, im };
  };

  // (e^{iφ} ψ) · u  ===  e^{iφ} (ψ · u)
  const lhs = su2ApplyField(u, rotC(A), rotC(B), N);
  const tmp = su2ApplyField(u, A, B, N);
  const rhs = { pA: rotC(tmp.pA), pB: rotC(tmp.pB) };
  for (let i = 0; i < N; i++) {
    assert.ok(Math.abs(lhs.pA.re[i] - rhs.pA.re[i]) < 1e-14);
    assert.ok(Math.abs(lhs.pA.im[i] - rhs.pA.im[i]) < 1e-14);
    assert.ok(Math.abs(lhs.pB.re[i] - rhs.pB.re[i]) < 1e-14);
    assert.ok(Math.abs(lhs.pB.im[i] - rhs.pB.im[i]) < 1e-14);
  }

  // su2PoseFit recovers u exactly and qcorrScore peaks at 1.0 when aligned
  const fit = su2PoseFit(tmp.pA, tmp.pB, A, B, N);
  assert.ok(Math.abs(fit.score - 1) < 1e-12);
  const q1 = toWXYZ(fit.u), q0 = toWXYZ(u);
  const dot = Math.abs(q1[0] * q0[0] + q1[1] * q0[1] + q1[2] * q0[2] + q1[3] * q0[3]);
  assert.ok(Math.abs(dot - 1) < 1e-12);

  const scSame = qcorrScore(tmp.pA, tmp.pB, tmp.pA, tmp.pB, N, 1);
  const scRot = qcorrScore(tmp.pA, tmp.pB, A, B, N, 1);
  assert.ok(Math.abs(scSame.score - 1) < 1e-12);
  assert.ok(scRot.score < scSame.score - 0.1);

  // su2Lock at beta=1 snaps directly to ref·u
  const locked = su2Lock(u, A, B, A, B, 1.0, N);
  for (let i = 0; i < N; i++) {
    assert.ok(Math.abs(locked.A.re[i] - tmp.pA.re[i]) < 1e-14);
    assert.ok(Math.abs(locked.B.im[i] - tmp.pB.im[i]) < 1e-14);
  }
});

test("se3DirectionalEnergy uses the same (x,y,z) -> (j,k,i) axis convention as su2()", () => {
  // With u0 = su2(0,0,1,-pi/2) (as [w,x,y,z]), u1 = identity, k0 = [0,1], k1 = [1,0]:
  //   ri = R(u0)^T k1 = R_z(+pi/2)([1,0,0]) = [0,1,0] -> ri · unit(k0) = +1
  //   rj = R(u1)^T k0 = [0,1,0] -> rj · unit(k1) = 0
  // For a single pair (i < j) with kappa = 1, kt = 1: directional term = -1 * (1 + 0) = -1.
  const u0 = toWXYZ(su2(0, 0, 1, -Math.PI / 2));
  const u1 = toWXYZ(su2(0, 0, 1, 0));
  const edge = [[0, 1], [1, 0]];

  const eAligned = se3DirectionalEnergy([u0, u1], [[0, 1], [1, 0]], edge, 1.0);
  const eAnti = se3DirectionalEnergy([u0, u1], [[0, -1], [1, 0]], edge, 1.0);
  const eSpinOnly = se3DirectionalEnergy([u0, u1], [[0, 1], [1, 0]], edge, 0.0);

  assert.ok(Math.abs((eAligned - eSpinOnly) - (-1)) < 1e-12, `expected -1, got ${eAligned - eSpinOnly}`);
  assert.ok(Math.abs((eAnti - eSpinOnly) - (+1)) < 1e-12, `expected +1, got ${eAnti - eSpinOnly}`);

  // Rotation about x-axis by 90° must leave x-momentum [1,0,0] invariant:
  //   ri = R_x(-pi/2)([1,0,0]) = [1,0,0] -> ri·[1,0,0] = +1; rj·[1,0,0] = +1 -> total = -2
  const ux = toWXYZ(su2(1, 0, 0, Math.PI / 2));
  const exAligned = se3DirectionalEnergy([ux, u1], [[1, 0], [1, 0]], edge, 1.0);
  const exSpinOnly = se3DirectionalEnergy([ux, u1], [[1, 0], [1, 0]], edge, 0.0);
  assert.ok(Math.abs((exAligned - exSpinOnly) - (-2)) < 1e-12, "rotation about x-axis must leave x-momentum invariant");
});

test("dual-quaternion Chasles screw axis alignment, additive displacement, and pose recovery", () => {
  // Single screw vs composed screw along x-axis: translation must accumulate linearly (Chasles)
  const s1 = dqScrew(1, 0, 0, 0.5, 0.3);
  const [nr, nd] = dqnorm2(s1);
  assert.ok(Math.abs(nr - 1) < 1e-14);
  assert.ok(Math.abs(nd) < 1e-14);

  // s1 · s1 must equal dqScrew(1, 0, 0, 1.0, 0.3) — only true when rotation & translation share the SAME quaternion axis!
  const s2mul = dqmul(s1, s1);
  const s2ref = dqScrew(1, 0, 0, 1.0, 0.3);
  for (let k = 0; k < 4; k++) {
    assert.ok(Math.abs(toWXYZ(s2mul.r)[k] - toWXYZ(s2ref.r)[k]) < 1e-14);
    assert.ok(Math.abs(toWXYZ(s2mul.d)[k] - toWXYZ(s2ref.d)[k]) < 1e-14);
  }
  const t1 = dqTranslation(s1), t2 = dqTranslation(s2mul);
  assert.ok(Math.abs(Math.hypot(...t2) - 2 * Math.hypot(...t1)) < 1e-14);

  // Multiplicative inverse of a unit dual quaternion is the quaternion conjugate dqconjQ: s1 · dqconjQ(s1) == 1 + 0ε
  const id = dqmul(s1, dqconjQ(s1));
  assert.ok(Math.abs(toWXYZ(id.r)[0] - 1) < 1e-14);
  assert.ok(Math.hypot(...toWXYZ(id.d)) < 1e-14);

  // Field action, dqLock, dqcorrScore, and closed-form dqPoseFit recovery
  const N = 24;
  const fR = makeField(N, 11), fD = makeField(N, 29);
  const ref = { rA: fR.A, rB: fR.B, dA: fD.A, dB: fD.B };
  const screw = dqScrew(0.4, -0.5, 0.7, 0.65, 0.35);
  const moved = dqApplyField(screw, ref, N);

  const fit = dqPoseFit(moved, ref, N);
  assert.ok(Math.abs(fit.score - 1) < 1e-12);
  assert.ok(Math.abs(fit.scale - 1) < 1e-12);
  for (let k = 0; k < 4; k++) {
    assert.ok(Math.abs(toWXYZ(fit.U.r)[k] - toWXYZ(screw.r)[k]) < 1e-11);
    assert.ok(Math.abs(toWXYZ(fit.U.d)[k] - toWXYZ(screw.d)[k]) < 1e-11);
  }

  const scSelf = dqcorrScore(moved, moved, N, 1, 1);
  const scDiff = dqcorrScore(moved, ref, N, 1, 1);
  assert.ok(Math.abs(scSelf.w - 1) < 1e-12);
  assert.ok(scDiff.score < scSelf.score - 0.1);

  const locked = dqLock(screw, ref, ref, 1.0, N);
  for (let i = 0; i < N; i++) {
    assert.ok(Math.abs(locked.rA.re[i] - moved.rA.re[i]) < 1e-14);
    assert.ok(Math.abs(locked.dB.im[i] - moved.dB.im[i]) < 1e-14);
  }
});
