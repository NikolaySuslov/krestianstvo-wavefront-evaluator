import test from "node:test";
import assert from "node:assert/strict";
import {
  SYNC_KL,
  CG_OP_KEYS,
  cgRaw,
  cgDir,
  cgForm,
  cgStep,
  cgOpDom,
  cgIsPairingEdge,
  cgPartitionEdges,
  cgPairingKind,
  cgFlat,
  cgBodyOf,
  cgAllBodies,
  cgBodiesIn,
  cgOpKey,
  cgOpInv,
  cgEdges,
  cgLensSlots,
  cgComp,
  cgDiag,
  cgLeapSub,
  symEigVals,
  hermEigFast,
  hermEigJacobi,
  hermEig,
  triEig,
  cgLapAt,
  cgExpOps,
  cgPlan,
  cgGauge,
  cgHol,
  qsheafParams,
  dqsheafParams,
} from "../public/sheaf-core.js";

test("cgRaw is self-contained and safe for Renkon template .toString() serialization", () => {
  const fn = new Function("return " + cgRaw.toString())();
  assert.deepEqual(fn(null), []);
  assert.deepEqual(fn({ cgraph: { e: [{ a: 0, b: 1, k: 0.5, ph: 0 }] } }), [{ a: 0, b: 1, k: 0.5, ph: 0 }]);
  assert.equal(SYNC_KL, 2.5);
  assert.equal(cgForm({}), "lap");
  assert.equal(cgForm({ cgraph: { form: "hop" } }), "hop");
  assert.equal(cgStep({}), "leap");
  assert.equal(cgStep({ cgraph: { step: "exp" } }), "exp");
});

test("cgFlat, cgBodyOf, cgAllBodies, cgBodiesIn extract multi-body dqsheaf cleanly", () => {
  const reg = {
    cgraph: {
      g: {
        "⊕01": [0, 1],
        "⊕23": [2, 3],
        "pair": ["⊕01", "⊕23"],
        "cycA": ["cycB", 4],
        "cycB": ["cycA", 5],
      },
    },
  };
  assert.deepEqual(cgFlat(reg.cgraph.g, "pair"), [0, 1, 2, 3]);
  assert.deepEqual(cgFlat(reg.cgraph.g, "cycA"), [4, 5]);
  assert.deepEqual(cgBodyOf(reg, 0), [0, 1]);
  assert.deepEqual(cgBodyOf(reg, 3), [2, 3]);
  assert.deepEqual(cgAllBodies(reg), [[0, 1], [2, 3]]);
  assert.deepEqual(cgBodiesIn(reg, [0, 1, 2, 3]), [[0, 1], [2, 3]]);
  assert.deepEqual(cgBodiesIn(reg, [2, 3]), [[2, 3]]);
  assert.deepEqual(cgBodiesIn(reg, [5]), []);
});

test("cgEdges pulls back super-edges with 1/sqrt(|A||B|) weight and preserves parallel operator edges", () => {
  const reg = {
    cgraph: {
      g: { A: [0, 1], B: [2, 3] },
      e: [
        { a: 0, b: 2, k: 0.25, ph: 0 },
        { a: 0, b: 2, k: 0.4, ph: 0.5, op: { tau: 2 } },
      ],
      s: [
        { A: "A", B: "B", k: 1.0, ph: 0 },
      ],
    },
  };
  const E = cgEdges(reg);
  // 4 member pairs from A×B (each weight 1/2 = 0.5); (0,2) plain adds 0.25 + 0.5 = 0.75; (0,2) with tau=2 stays parallel
  assert.equal(E.length, 5);
  const e02Plain = E.find((e) => e.a === 0 && e.b === 2 && !e.op);
  const e02Tau = E.find((e) => e.a === 0 && e.b === 2 && e.op?.tau === 2);
  const e13Plain = E.find((e) => e.a === 1 && e.b === 3 && !e.op);
  assert.ok(Math.abs(e02Plain.k - 0.75) < 1e-8);
  assert.ok(Math.abs(e02Tau.k - 0.4) < 1e-8);
  assert.ok(Math.abs(e13Plain.k - 0.5) < 1e-8);
  assert.deepEqual(cgOpInv({ mx: 3, tau: 1.5 }), { mx: -3, tau: -1.5 });
  assert.equal(cgOpKey({ tau: 2, mx: 1 }), "mx:1,tau:2");
});

test("cgPartitionEdges and cgPairingKind separate pairing/nonlinear edges from linear couplers", () => {
  const E = [
    { a: 0, b: 1, k: 0.5, ph: 0 },
    { a: 1, b: 2, k: 0.5, ph: 0.4, op: { tau: 1 } },
    { a: 0, b: 1, k: 0.3, ph: 0, op: { pc: 3 } },
    { a: 2, b: 3, k: 0.2, ph: 0, op: { hb: 5 } },
    { a: 0, b: 3, k: 0.1, ph: 0, op: { dr: 2 } },
    { a: 1, b: 3, k: 0.2, ph: 0, op: { rb: 4, ba: 1 } },
    { a: 0, b: 2, k: 0.15, ph: 0, op: { xk: 1 } },
    { a: 1, b: 2, k: 0.1, ph: 0, op: { sq: 1 } },
    { a: 0, b: 1, k: 0.1, ph: 0, op: { ds: 1 } },
  ];
  const { cp, pc } = cgPartitionEdges(E);
  assert.equal(cp.length, 2);
  assert.equal(pc.length, 7);
  assert.equal(cgIsPairingEdge(E[0]), false);
  assert.equal(cgIsPairingEdge(E[1]), false);
  assert.deepEqual(pc.map(cgPairingKind), [
    "andreev-fermi-su2",
    "andreev-bose-su11",
    "dirac-native",
    "three-wave",
    "cross-kerr",
    "squeeze",
    "dispersive",
  ]);
  const sub = cgPartitionEdges(E, [0, 1, 2]);
  assert.equal(sub.cp.length, 2);
  assert.equal(sub.pc.length, 4);
});

test("cgComp includes op.hb, op.pc (when lensOk permits), op.rb, and op.rb2 third-slot lenses", () => {
  const E = [
    { a: 0, b: 1, k: 0.2, ph: 0, op: { pc: 3 } }, // lens slot 2 (1-indexed 3)
    { a: 4, b: 5, k: 0.2, ph: 0, op: { hb: 7 } }, // lens slot 6 (1-indexed 7)
    { a: 8, b: 9, k: 0.2, ph: 0, op: { rb: -11, rb2: 12 } }, // lens slots 10, 11
  ];
  assert.deepEqual(cgLensSlots(E[0]), [2]);
  assert.deepEqual(cgComp(E, 0), [0, 1, 2]);
  assert.deepEqual(cgComp(E, 2), [0, 1, 2]);
  // Frozen pair-field slot 2 excluded when lensOk returns false for pc
  const frozenLensOk = (idx, kind) => !(kind === "pc" && idx === 2);
  assert.deepEqual(cgComp(E, 0, frozenLensOk), [0, 1]);
  assert.deepEqual(cgComp(E, 2, frozenLensOk), [2]);
  assert.deepEqual(cgComp(E, 4), [4, 5, 6]);
  assert.deepEqual(cgComp(E, 8), [8, 9, 10, 11]);

  // Chiral p+ip Andreev sheaf edge (op.pip = lensSlot + 1)
  const ePip = { a: 1, b: 2, k: 0.9, ph: 0, op: { pip: 4, pkf: 0.8, pba: 0.05, pcool: 0.04 } };
  assert.equal(cgIsPairingEdge(ePip), true);
  assert.equal(cgPairingKind(ePip), "andreev-chiral-pip");
  assert.deepEqual(cgLensSlots(ePip), [3]);
  const partPip = cgPartitionEdges([ePip]);
  assert.equal(partPip.cp.length, 0);
  assert.equal(partPip.pc.length, 1);
  assert.deepEqual(cgComp([ePip], 1), [1, 2, 3]);
  assert.deepEqual(cgComp([ePip], 1, (idx, kind) => !(kind === "pip" && idx === 3)), [1, 2]);

  // Self-loop chiral p+ip Andreev sheaf edges (Acts 30 & 31: 4 self-dual Majorana slots W, V, P1, P3 glued to P2 lens)
  const eSelf = [0, 1, 2, 4].map((s) => ({ a: s, b: s, k: 1.35, ph: 0, op: { pip: 4, pkf: 0.58, pcool: 0.25, pcu: 100 } }));
  for (const e of eSelf) {
    assert.equal(cgIsPairingEdge(e), true);
    assert.equal(cgPairingKind(e), "andreev-chiral-pip");
    assert.deepEqual(cgLensSlots(e), [3]);
  }
  assert.deepEqual(cgComp(eSelf, 0), [0, 1, 2, 3, 4]);
  assert.deepEqual(cgComp(eSelf, 3), [0, 1, 2, 3, 4]);
});

test("cgHol, cgLapAt, and hermEig match analytic K3 trivial and pi-frustrated cohomology", () => {
  const E0 = [
    { a: 0, b: 1, k: 1, ph: 0 },
    { a: 1, b: 2, k: 1, ph: 0 },
    { a: 0, b: 2, k: 1, ph: 0 },
  ];
  const E1 = [
    { a: 0, b: 1, k: 1, ph: 0 },
    { a: 1, b: 2, k: 1, ph: 0 },
    { a: 0, b: 2, k: 1, ph: Math.PI },
  ];
  const hol0 = cgHol(E0, "lap");
  const hol1 = cgHol(E1, "lap");
  assert.equal(hol0.length, 1);
  assert.equal(hol0[0].frustrated, false);
  assert.ok(Math.abs(hol0[0].flux) < 1e-6);
  assert.equal(hol1.length, 1);
  assert.equal(hol1[0].frustrated, true);
  assert.ok(Math.abs(Math.abs(hol1[0].flux) - Math.PI) < 1e-6);

  // Trivial K3 sheaf Laplacian eigenvalues: [0, 3, 3] (dim H0 = 1)
  const ev0 = cgLapAt(3, E0.map((e) => ({ a: e.a, b: e.b, k: e.k, p: e.ph })));
  assert.ok(Math.abs(ev0[0] - 0) < 1e-12);
  assert.ok(Math.abs(ev0[1] - 3) < 1e-12);
  assert.ok(Math.abs(ev0[2] - 3) < 1e-12);

  // Frustrated pi-flux K3 sheaf Laplacian eigenvalues: [1, 1, 4] (dim H0 = 0, frustration gap = 1)
  const ev1 = cgLapAt(3, E1.map((e) => ({ a: e.a, b: e.b, k: e.k, p: e.ph })));
  assert.ok(Math.abs(ev1[0] - 1) < 1e-12);
  assert.ok(Math.abs(ev1[1] - 1) < 1e-12);
  assert.ok(Math.abs(ev1[2] - 4) < 1e-12);

  // Verify Householder+QL matches Jacobi on a complex Hermitian 4x4 matrix
  const n = 4;
  const Hr = new Float64Array([
    2, 0.5, -0.2, 0.1,
    0.5, 3, 0.4, -0.3,
    -0.2, 0.4, 1.5, 0.6,
    0.1, -0.3, 0.6, 2.5,
  ]);
  const Hi = new Float64Array([
    0, 0.3, -0.4, 0.2,
    -0.3, 0, 0.1, 0.5,
    0.4, -0.1, 0, -0.2,
    -0.2, -0.5, 0.2, 0,
  ]);
  const fast = hermEigFast(Hr, Hi, n);
  const jac = hermEigJacobi(Hr, Hi, n);
  const eig = hermEig(Hr, Hi, n);
  for (let i = 0; i < n; i++) {
    assert.ok(Math.abs(fast[i] - jac[i]) < 1e-11);
    assert.ok(Math.abs(eig[i] - jac[i]) < 1e-11);
  }

  // Verify symEigVals and triEig on a 4x4 tridiagonal matrix
  const td = [2, 2, 2, 2], te = [-1, -1, -1];
  const tri = triEig(td, te, true);
  const sortedTri = tri.ev.slice().sort((a, b) => a - b);
  const expected = [1, 2, 3, 4].map((k) => 2 - 2 * Math.cos((k * Math.PI) / 5));
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(sortedTri[i] - expected[i]) < 1e-12);
  const sym = symEigVals([2, -1, 0, 0, -1, 2, -1, 0, 0, -1, 2, -1, 0, 0, -1, 2], 4);
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(sym[i] - expected[i]) < 1e-12);
});

test("cgExpOps reconstructs exact unitary exp(-iH·dt) and preserves lap global sections", () => {
  const ids = [0, 1, 2];
  const E = [
    { a: 0, b: 1, k: 0.7, ph: 0.3 },
    { a: 1, b: 2, k: 0.5, ph: -0.4 },
    { a: 0, b: 2, k: 0.6, ph: -0.1 }, // sum = 0.3 - 0.4 - (-0.1) = 0 (flat loop!)
  ];
  const dt = 0.25;
  const ops = cgExpOps(ids, E, dt, "lap");

  // Apply ops sequentially to a basis vector (matching quatMixEyeSlots right-action convention)
  const applyOps = (vec) => {
    const v = vec.map(([r, i]) => [r, i]);
    for (const o of ops) {
      const a = ids.indexOf(o.a), b = ids.indexOf(o.b);
      const [u0r, u0i] = o.u0, [u1r, u1i] = o.u1;
      const [ar, ai] = v[a], [br, bi] = v[b];
      // [ψ_a', ψ_b'] = [[u0, -conj(u1)], [u1, conj(u0)]] · [ψ_a, ψ_b]
      const na = [
        u0r * ar - u0i * ai - (u1r * br + u1i * bi),
        u0r * ai + u0i * ar - (u1r * bi - u1i * br),
      ];
      const nb = [
        u1r * ar - u1i * ai + (u0r * br + u0i * bi),
        u1r * ai + u1i * ar + (u0r * bi - u0i * br),
      ];
      v[a] = na;
      v[b] = nb;
    }
    const c = Math.cos(ops.gph), s = Math.sin(ops.gph);
    return v.map(([r, i]) => [r * c - i * s, r * s + i * c]);
  };

  // Global section on flat loop: ψ_0 = 1, ψ_1 = e^{-i*0.3}, ψ_2 = e^{-i*(0.3 - 0.4)} = e^{i*0.1}
  const sec = [
    [1, 0],
    [Math.cos(-0.3), Math.sin(-0.3)],
    [Math.cos(0.1), Math.sin(0.1)],
  ];
  const evolved = applyOps(sec);
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.hypot(evolved[i][0] - sec[i][0], evolved[i][1] - sec[i][1]) < 1e-12);
  }

  // Unitarity: norm preserved for arbitrary vector
  const arb = [[0.6, -0.2], [-0.4, 0.5], [0.3, 0.7]];
  const n0 = arb.reduce((s, [r, i]) => s + r * r + i * i, 0);
  const arbOut = applyOps(arb);
  const n1 = arbOut.reduce((s, [r, i]) => s + r * r + i * i, 0);
  assert.ok(Math.abs(n1 - n0) < 1e-12);

  // Diagonal degree & leapfrog substep bound
  const dg = cgDiag(ids, E, [], "lap");
  assert.ok(Math.abs(dg[0] - (-1.3)) < 1e-12);
  assert.ok(cgLeapSub(3, E, dg, dt) >= 2);
});

test("cgPlan and cgGauge distinguish pointwise, gauge, and non-commuting mixed-domain loops", () => {
  const ids = [0, 1, 2];
  const Eflat = [
    { a: 0, b: 1, k: 0.5, ph: 0, op: { mx: 2 } },
    { a: 1, b: 2, k: 0.5, ph: 0, op: { mx: 3 } },
    { a: 0, b: 2, k: 0.5, ph: 0, op: { mx: 5 } },
  ];
  assert.equal(cgPlan(ids, Eflat, [], false).kind, "gauge");
  assert.equal(cgPlan(ids, Eflat, [], true).kind, "pointwise");
  assert.equal(cgPlan(ids, Eflat, [], true).dom, "x");

  const Emix = [
    { a: 0, b: 1, k: 0.5, ph: 0, op: { mx: 2 } },
    { a: 1, b: 2, k: 0.5, ph: 0, op: { tau: 1 } },
    { a: 0, b: 2, k: 0.5, ph: 0, op: { frft: 0.5 } },
  ];
  const pm = cgPlan(ids, Emix, [], true);
  assert.equal(pm.kind, "gauge");
  assert.ok(Array.isArray(pm.nonCommuting) && pm.nonCommuting.length === 1);
  assert.equal(cgGauge(ids, Emix).bad.length, 1);
  assert.deepEqual(cgOpDom({ mx: 1, tau: 2, frft: 0.5 }), ["x", "k", "hg"]);
  assert.deepEqual(cgDir({ cgraph: { d: [{ from: 0, to: 1, k: 0.2 }] } }).length, 1);
});

test("qsheafParams and dqsheafParams produce exact generator and lap degree cancellation", () => {
  const q = qsheafParams(0.05, 0.2, [0, 0, 1]);
  assert.equal(q.kap, 0);
  assert.ok(Math.abs(q.lz - 0.5 * q.w) < 1e-7);

  const qx = qsheafParams(0.05, 0.2, [1, 0, 0]);
  assert.ok(Math.abs(qx.kap - 0.5 * qx.w) < 1e-7);
  assert.equal(qx.lz, 0);
  assert.ok(Math.abs(qx.ph - (-Math.PI / 2)) < 1e-12);

  const dqLap = dqsheafParams([0, 1, 2, 3], 0.05, 0.2, [1, 0, 0], 0.3, false, null, "lap");
  const active = dqLap.arrows.filter((a) => a.on);
  assert.equal(active.length, 2); // rb->da and ra->db for x-axis
  // In lap form, dualLevels cancel the incoming arrow degree -inK[j]
  const inDa = active.filter((a) => a.to === 2).reduce((s, a) => s + a.kappa, 0);
  const inDb = active.filter((a) => a.to === 3).reduce((s, a) => s + a.kappa, 0);
  assert.ok(Math.abs(dqLap.dualLevels[2] - (-inDa)) < 1e-7);
  assert.ok(Math.abs(dqLap.dualLevels[3] - (-inDb)) < 1e-7);

  const dqHop = dqsheafParams([0, 1, 2, 3], 0.05, 0.2, [1, 0, 0], 0.3, false, null, "hop");
  assert.equal(dqHop.dualLevels[2], 0);
  assert.equal(dqHop.dualLevels[3], 0);
});
