import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { makeFresnelCascade, makeFresnelOperator } from "../public/fresnel-cascade.js";
import {
  FRESNEL_BASE_DEFAULT,
  modeDispersion,
  screenedKernelK,
  spectralDimStats,
  matchedStiffnessScale,
  analyzeClouds,
  metaMapsForCloud,
  relaxVortexRing,
  dualityViability,
  runReplicationLab,
  scalePresetForGrid,
  nativeAffineTransform,
  buildIfsTerrain,
  cavityMapsForPreset,
  catmullRomWeight,
  sampleFieldCatmullRom,
  computeRayleighQuotient,
  applyCavityCoupleStep,
  rescalePotForStiffness,
  VN_GENOME_PRESETS,
  buildGenomePlate,
  readGenomePlate,
  ablateFieldRegion,
  runVonNeumannLab,
  ALG_PRESETS,
  D4_MUL,
  D4_INV,
  d4PermK,
  buildD4Operator,
  applyD4Operator,
  composeD4Operators,
  measureD4Commutator,
  buildBdgKernel,
  bdgConvolveField,
  composeBdgKernels,
  measureBdgCommutator,
  measureBdgSpectralFlatness,
  extractKernelSpots,
  analyzeDivisor,
  ablateFieldDisk,
  quineSelfAppStep,
  applyMetaplecticFrft,
  evalMetaplecticBdg,
  runAlgCalcLab,
  quoteDivisorToKernel,
  quoteSkyscraperToKernel,
  applyIfGateKernel,
  runHomoiconicIfLab,
  runWaveCounterMachine,
  COH_PRESETS,
  buildJacobiTheta,
  buildSkyscraperField,
  buildCohNoiseField,
  applyMagLaplacian,
  coolMagneticDolbeault,
  applyMukaiS,
  applyMukaiT,
  mukaiChernStep,
  analyzeMagneticBundle,
  measureWeilInvariants,
  buildSkyscraperCoker,
  buildRankTheta,
  applyRankMagLaplacian,
  coolRankDolbeault,
  applyRankTensorO1,
  applyRankMukaiS,
  analyzeRankBundle,
  chi2TensorProduct,
  analyzeChi2Product,
  applyGaugeShift,
  applyRankGaugeShift,
  runPic0BerryLoop,
  runPic0Monodromy,
  stepProperClockPacer,
  computeRedshiftTelemetry,
  stepRelativisticArrowField,
  runRelativisticCrossClockLab,
  goiApplySigma,
  goiExecuteCutExact,
  goiCutFeedbackStep,
  runGoiCyclicFeedbackLab,
  cuntzEncode,
  cuntzDecode,
  cuntzContract,
  cuntzWeaken,
  cuntzPromote,
  verifyCuntzAxioms,
  runGoiCuntzLab,
  optBeamSuperpose,
  kerrCrossPhaseStep,
  phaseConjugateRefocus,
  gravimeterPlan,
  gravimeterReadFringes,
  tilePlaceSubpixel,
  sheafBraidAngle,
  sheafBraidCoefs,
  sheafBraidSection,
  sheafBraidCalibrate,
} from "../public/topo-rep.js";

test("spectralDimStats tracks spectral dimension d_s and dispersion exponent β across α", () => {
  const G = 128;
  const stats = [0, 0.03, 0.12].map((alpha) => {
    const c = makeFresnelCascade({ G, base: FRESNEL_BASE_DEFAULT, alpha });
    const op = makeFresnelOperator(c, G).at(0);
    return { alpha, ...spectralDimStats(op.lam.re, G) };
  });
  // Classical 2D lattice at α = 0: d_s ≈ 2.0, β ≈ 2.0
  assert.ok(stats[0].dsPeak >= 1.95 && stats[0].dsPeak <= 2.2, `expected d_s≈2 at α=0, got ${stats[0].dsPeak}`);
  assert.ok(stats[0].betaMid >= 1.85 && stats[0].betaMid <= 2.05, `expected β≈2 at α=0, got ${stats[0].betaMid}`);
  // Default IFS medium at α = 0.03: elevated d_s (~3.2–3.7) and softened β (< 1.5)
  assert.ok(stats[1].dsPeak > 3.1 && stats[1].dsPeak < 3.9, `expected d_s≈3.5 at α=0.03, got ${stats[1].dsPeak}`);
  assert.ok(stats[1].betaMid < 1.5, `expected β<1.5 at α=0.03, got ${stats[1].betaMid}`);
  // High α = 0.12: d_s > 4.5 and β < 0.9
  assert.ok(stats[2].dsPeak > 4.5, `expected d_s>4.5 at α=0.12, got ${stats[2].dsPeak}`);
  assert.ok(stats[2].betaMid < 0.9, `expected β<0.9 at α=0.12, got ${stats[2].betaMid}`);
  // Strict monotonicity
  assert.ok(stats[0].dsPeak < stats[1].dsPeak && stats[1].dsPeak < stats[2].dsPeak);
  assert.ok(stats[0].betaMid > stats[1].betaMid && stats[1].betaMid > stats[2].betaMid);
});

test("dualityViability: higher d_s lowers kinetic contraction exponent β_eff and survival threshold r_min at matched long-wave stiffness", () => {
  const G = 128, Ul = 0.15, Unl = 0.65, sigma = 12, N0 = 900;
  const c0 = makeFresnelCascade({ G, base: FRESNEL_BASE_DEFAULT, alpha: 0 });
  const refE1 = modeDispersion(makeFresnelOperator(c0, G).at(0).lam, G, 0.1)[1];

  const results = [0, 0.03, 0.12].map((alpha) => {
    const casc = makeFresnelCascade({ G, base: FRESNEL_BASE_DEFAULT, alpha });
    const epsRaw = modeDispersion(makeFresnelOperator(casc, G).at(0).lam, G, 0.1);
    const scale = refE1 / epsRaw[1];
    const dtau = Math.min(0.4, 0.4 * scale);
    const ring = relaxVortexRing({ G, alpha, Ul: Ul / scale, Unl: Unl / scale, sigma, N0, ell: 1, dtau, maxIter: 350 });
    const v68 = dualityViability(ring.re, ring.im, G, ring.eps, ring.K, { Ul: Ul / scale, Unl: Unl / scale, r: 0.68, sigma });
    return { alpha, ds: ring.dim.dsPeak, ring, v68 };
  });

  // All three are valid bound ℓ=+1 rings with UV safety
  for (const r of results) {
    assert.equal(r.ring.collapsed, false);
    assert.equal(r.ring.cloud?.w, 1);
    assert.equal(r.v68.uvSafe, true);
    assert.ok(r.v68.parentE.tot < 0);
  }
  // Effective kinetic exponent β_eff and minimum survival scale r_min strictly decrease as d_s increases
  assert.ok(results[0].v68.betaEff > results[1].v68.betaEff && results[1].v68.betaEff > results[2].v68.betaEff);
  assert.ok(results[0].v68.rMin > results[1].v68.rMin && results[1].v68.rMin > results[2].v68.rMin);
  // Direct A/B separation at r = 0.68: classical d_s≈2.1 is UNBOUND, fractal d_s≈3.5 & 5.1 are SELF-BOUND
  assert.equal(results[0].v68.bound, false, "α=0 (d_s≈2.1) should be unbound at r=0.68");
  assert.equal(results[1].v68.bound, true, "α=0.03 (d_s≈3.5) should be self-bound at r=0.68");
  assert.equal(results[2].v68.bound, true, "α=0.12 (d_s≈5.1) should be self-bound at r=0.68");

  // UV collapse guard catches Ul <= Unl * Kmin
  const K = screenedKernelK(results[1].ring.op.lam.re, G, 2);
  const vBad = dualityViability(results[1].ring.re, results[1].ring.im, G, results[1].ring.eps, K, { Ul: 0.001, Unl: 10.0, r: 0.7, sigma: 2 });
  assert.equal(vBad.uvSafe, false);
  assert.equal(vBad.viable, false);
});

test("analyzeClouds & metaMapsForCloud recover inertia axis, winding, chirality det signs, and contact-inhibition clearance", () => {
  const G = 64, c0 = 32, thTrue = Math.PI / 6; // 30°
  const cs = Math.cos(thTrue), sn = Math.sin(thTrue);
  const re = new Float64Array(G * G), im = new Float64Array(G * G);
  for (let y = 0; y < G; y++) {
    for (let x = 0; x < G; x++) {
      const dx = x - c0, dy = y - c0;
      const u = dx * cs + dy * sn, v = -dx * sn + dy * cs;
      // Elliptical hollow ℓ=+1 ring stretched along thTrue (major axis a=9, minor b=5)
      const rho = Math.hypot(u / 9, v / 5);
      const A = rho * Math.exp(-0.5 * rho * rho);
      const ph = Math.atan2(dy, dx);
      const q = y * G + x;
      re[q] = A * Math.cos(ph);
      im[q] = A * Math.sin(ph);
    }
  }
  const info = analyzeClouds(re, im, G);
  assert.equal(info.clouds.length, 1);
  const cl = info.clouds[0];
  assert.equal(cl.w, 1, "hollow elliptical ring should report winding +1");
  assert.ok(cl.ecc > 0.6, `expected strong eccentricity, got ${cl.ecc}`);
  // Principal axis matches thTrue modulo π
  const angDiff = Math.abs(Math.sin(cl.angle - thTrue));
  assert.ok(angDiff < 0.05, `expected axis≈${thTrue.toFixed(3)}, got ${cl.angle.toFixed(3)}`);

  // Clone chirality: both maps have det > 0
  const mClone = metaMapsForCloud(cl, G, { mode: "meta-part", nBind: cl.m * 0.49, rMin: 0.5, rMax: 0.75, chirality: "clone" });
  assert.equal(mClone.length, 2);
  assert.ok(mClone[0].det > 0 && mClone[1].det > 0);
  assert.ok(Math.abs(mClone[0].r - 0.7) < 0.02);

  // Dipole chirality: one det > 0, one det < 0 (reflection across division axis)
  const mDip = metaMapsForCloud(cl, G, { mode: "meta-part", nBind: cl.m * 0.49, rMin: 0.5, rMax: 0.75, chirality: "dipole" });
  assert.ok(mDip[0].det > 0 && mDip[1].det < 0);

  // Neighbor contact inhibition: two clouds along x-axis should choose y-axis (orthogonal)
  const clA = { id: 0, cx: 16, cy: 32, R: 6, m: 100, ecc: 0.2, angle: 0, w: 1 };
  const clB = { id: 1, cx: 48, cy: 32, R: 6, m: 100, ecc: 0.2, angle: 0, w: 1 };
  const mOrtho = metaMapsForCloud(clA, G, { mode: "meta-part", sepMin: 32, neighbors: [clA, clB] });
  assert.ok(Math.abs(Math.cos(mOrtho[0].angle)) < 0.05, `expected orthogonal spindle (~±π/2), got ${mOrtho[0].angle}`);
});

test("runReplicationLab executes live 1 -> 2 -> 4 meta-circular topological replication for both clone (+1) and dipole (+1,-1) heredity", () => {
  const cfg = { G: 128, alpha: 0.03, Ul: 0.15, Unl: 0.70, sigma: 12, N0: 3200, ell: 1 };
  const seed = relaxVortexRing({ ...cfg, maxIter: 220 });
  const st0 = analyzeClouds(seed.re, seed.im, 128);
  const nb = st0.peak * 1.08;
  const g = 0.08 / nb;
  const kp = 0.004;

  // 1) Faithful cloning: (+1) -> (+1, +1) -> (+1, +1, +1, +1)
  const resClone = runReplicationLab({
    ...cfg,
    seedRing: seed,
    gain: [g, nb, kp],
    nCap: 20000,
    gammaK: 0,
    dt: 0.12,
    T: 140,
    everyT: 40,
    rep: {
      everyT: 20,
      nDiv: 2150,
      meta: { mode: "meta-part", nBind: 1400, rMin: 0.707, rMax: 0.72, sepFactor: 5, sepMin: 64, chirality: "clone" },
      maxClouds: 32,
    },
  });
  assert.equal(resClone.totalDivisions, 3, "expected 1 + 2 = 3 divisions for 1->2->4");
  assert.equal(resClone.finalState.clouds.length, 4, "expected 4 surviving grandchild rings");
  assert.deepEqual(resClone.finalState.clouds.map((c) => c.w), [1, 1, 1, 1], "all 4 clones must preserve winding +1");
  assert.ok(resClone.finalState.totalAtoms > 5500, "grandchild population must regrow via stimulated gain");
  const divEvs = resClone.timeline.filter((e) => e.event === "divide");
  assert.ok(divEvs.every((e) => e.kPeakToMean > 10), "Fourier-plane interference fringes must appear right after division");

  // 2) Mirror / dipole heredity: (+1) -> (+1, -1) -> (+1, -1, -1, +1)
  const resDipole = runReplicationLab({
    ...cfg,
    seedRing: seed,
    gain: [g, nb, kp],
    nCap: 20000,
    gammaK: 0,
    dt: 0.12,
    T: 140,
    everyT: 40,
    rep: {
      everyT: 20,
      nDiv: 2150,
      meta: { mode: "meta-part", nBind: 1400, rMin: 0.707, rMax: 0.72, sepFactor: 5, sepMin: 64, chirality: "dipole" },
      maxClouds: 32,
    },
  });
  assert.equal(resDipole.totalDivisions, 3);
  assert.equal(resDipole.finalState.clouds.length, 4);
  const wDip = resDipole.finalState.clouds.map((c) => c.w).sort((a, b) => a - b);
  assert.deepEqual(wDip, [-1, -1, 1, 1], "mirror heredity must breed exact (+1,+1,-1,-1) topological balance");

  // 3) Carrying capacity bounds population growth honestly (no artificial cloud cap)
  const resCap = runReplicationLab({
    ...cfg,
    seedRing: seed,
    gain: [g, nb, kp],
    nCap: 4500,
    gammaK: 0,
    dt: 0.12,
    T: 140,
    everyT: 70,
    rep: {
      everyT: 20,
      nDiv: 2150,
      meta: { mode: "meta-part", nBind: 1400, rMin: 0.707, rMax: 0.72, sepFactor: 5, sepMin: 64, chirality: "clone" },
      maxClouds: 32,
    },
  });
  assert.ok(resCap.finalState.totalAtoms < resClone.finalState.totalAtoms, "nCap must bound total population");
  assert.ok(resCap.totalDivisions < resClone.totalDivisions, "nCap must halt runaway division once reservoir depletes");
});

test("live blob-scale preset (nCap=6800, maxClouds=32 — no artificial cap) holds 4 intact ℓ=+1 rings at exact 2-torsion equilibrium through T=700", () => {
  const cfg = { G: 128, alpha: 0.03, Ul: 0.12, Unl: 0.68, sigma: 12, N0: 1309, ell: 1 };
  const seed = relaxVortexRing({ ...cfg, maxIter: 220 });
  const res = runReplicationLab({
    ...cfg,
    seedRing: seed,
    gain: [0.018, 6.0, 0.004],
    nCap: 6800,
    gammaK: 0,
    dt: 0.15,
    T: 700,
    everyT: 200,
    rep: {
      everyT: 18,
      nDiv: 1680,
      maxClouds: 32,
      meta: { mode: "meta-part", nBind: 1250, rMin: 0.707, rMax: 0.72, sepFactor: 5, sepMin: 64, chirality: "clone" },
    },
  });
  assert.equal(res.totalDivisions, 3, "expected exact 1 -> 2 -> 4 divisions halted solely by finite-reservoir depletion");
  assert.equal(res.finalState.clouds.length, 4, "all 4 grandchild rings must survive to T=700 without breakup or merging");
  assert.deepEqual(res.finalState.clouds.map((c) => c.w), [1, 1, 1, 1], "all 4 rings must preserve winding +1 through T=700");
  assert.equal(res.finalState.vortices.minus, 0, "4-ring 2-torsion crystal must have zero stray antivortices");
  for (const c of res.finalState.clouds) {
    assert.ok(c.m > 1100 && c.m < 1680, `expected homeostatic ring mass below n_div=1680, got ${c.m.toFixed(0)}`);
  }

  // Ecological carrying capacity preset halts 2nd generation naturally (no cloud cap)
  const resEco = runReplicationLab({
    ...cfg,
    seedRing: seed,
    gain: [0.018, 6.0, 0.004],
    nCap: 3700,
    gammaK: 0,
    dt: 0.15,
    T: 420,
    everyT: 210,
    rep: {
      everyT: 18,
      nDiv: 1500,
      maxClouds: 32,
      meta: { mode: "meta-part", nBind: 1250, rMin: 0.707, rMax: 0.72, sepFactor: 5, sepMin: 64, chirality: "clone" },
    },
  });
  assert.equal(resEco.totalDivisions, 1, "ecological n_cap=3700 must arrest naturally after 1 division (1 -> 2)");
  assert.equal(resEco.finalState.clouds.length, 2, "ecological arrest must hold 2 clouds without 2nd-generation division");
  assert.ok(resEco.finalState.totalAtoms < res.finalState.totalAtoms * 0.65, "ecological n_cap=3700 must cap total biomass well below n_cap=6800");
});

test("scalePresetForGrid & meta-genome parting ⇆ (GEN_X[12]) scale invariantly across G=128 and G=256 with maxClouds=32", () => {
  const p128 = scalePresetForGrid(128);
  const p256 = scalePresetForGrid(256);
  // Lengths scale as s = G/128, 2D atom counts scale as s², intensive quantities stay constant, bcDs=0 (auto G/2), bcDg=12 (parting ⇆)
  assert.equal(p128.bcNs, 12);
  assert.equal(p256.bcNs, 24);
  assert.equal(p256.bcDn, p128.bcDn * 4);
  assert.equal(p256.bcDb, p128.bcDb * 4);
  assert.equal(p256.bcGn, p128.bcGn * 4);
  assert.equal(p128.bcDs, 0);
  assert.equal(p256.bcDs, 0);
  assert.equal(p128.bcDg, 12);
  assert.equal(p256.bcDg, 12);
  assert.equal(p128.bcU, p256.bcU);
  assert.equal(p128.bcNl, p256.bcNl);

  // GEN_X[12] ("parting ⇆") lifted through meta-genome mode: two contractions by 1/√2 along x, lifted to cloud axis + orthogonal spindle
  const pPart = scalePresetForGrid(128, { bcDm: 3, bcDg: 12, bcGb: 6.6, nDiv128: 1780, nBind128: 1250, nCap128: 7600 });
  const partingMaps = [
    { A: [0.7071, 0, 0, 0.7071], o: [-28.8, 0] },
    { A: [0.7071, 0, 0, 0.7071], o: [28.8, 0] },
  ];
  const seed128 = relaxVortexRing({ G: 128, alpha: 0.03, Ul: pPart.bcU, Unl: pPart.bcNl, sigma: pPart.bcNs, N0: 1309, ell: 1, maxIter: 220 });
  const resMetaParting = runReplicationLab({
    G: 128,
    alpha: 0.03,
    Ul: pPart.bcU,
    Unl: pPart.bcNl,
    sigma: pPart.bcNs,
    N0: 1309,
    ell: 1,
    seedRing: seed128,
    gain: [pPart.bcGg, pPart.bcGb, pPart.bcGk],
    nCap: pPart.bcGn,
    gammaK: 0,
    dt: 0.15,
    T: 500,
    everyT: 250,
    rep: {
      everyT: 18,
      nDiv: pPart.bcDn,
      maps: partingMaps,
      maxClouds: 32,
      meta: { mode: "meta-genome", nBind: pPart.bcDb, sepFactor: 5, sepMin: 64 },
    },
  });
  assert.equal(resMetaParting.totalDivisions, 3, "meta-genome parting ⇆ must execute 1 -> 2 -> 4 divisions");
  assert.equal(resMetaParting.finalState.clouds.length, 4, "meta-genome parting ⇆ must hold 4 non-colliding rings");
  assert.deepEqual(resMetaParting.finalState.clouds.map((c) => c.w), [1, 1, 1, 1], "all 4 meta-genome parting ⇆ rings must keep ℓ=+1");
  assert.equal(resMetaParting.finalState.vortices.minus, 0, "meta-genome parting ⇆ crystal must have zero stray antivortices");

  // G=256 scaled preset viability + clean 1 -> 2 -> 4 antipodal crystal through T=480 with maxClouds=32 (no artificial cap)
  const seed256 = relaxVortexRing({ G: 256, alpha: 0.03, Ul: p256.bcU, Unl: p256.bcNl, sigma: p256.bcNs, N0: 5235, ell: 1, maxIter: 220 });
  const v256 = dualityViability(seed256.re, seed256.im, 256, seed256.eps, seed256.K, { Ul: p256.bcU, Unl: p256.bcNl, r: 0.7071, sigma: p256.bcNs });
  assert.equal(v256.viable, true, `G=256 scaled preset must be duality-viable at r=0.7071 (got E(0.71)=${v256.childE.tot.toFixed(4)})`);
  // Boundary-straddling Z2×Z2 4-ring crystal at (128,128), (0,128), (128,0), (0,0) must also report VIABLE with periodic per-ring isolation
  const reZ2 = new Float64Array(256 * 256), imZ2 = new Float64Array(256 * 256);
  for (const [ox, oy] of [[0, 0], [128, 0], [0, 128], [128, 128]]) {
    for (let y = 0; y < 256; y++) {
      const dy = (y + oy) & 255;
      for (let x = 0; x < 256; x++) {
        const dx = (x + ox) & 255;
        reZ2[dy * 256 + dx] += seed256.re[y * 256 + x];
        imZ2[dy * 256 + dx] += seed256.im[y * 256 + x];
      }
    }
  }
  const cZ2 = analyzeClouds(reZ2, imZ2, 256).clouds;
  const vZ2 = dualityViability(reZ2, imZ2, 256, seed256.eps, seed256.K, { Ul: p256.bcU, Unl: p256.bcNl, r: 0.7071, sigma: p256.bcNs, bisectSteps: 4, fast: true, clouds: cZ2 });
  assert.equal(vZ2.viable, true, `G=256 boundary-straddling Z2×Z2 crystal must read VIABLE (got E(0.71)=${vZ2.childE.tot.toFixed(4)}, rMin=${vZ2.rMin})`);
  assert.ok(vZ2.rMin != null && vZ2.rMin < 0.71, `G=256 Z2×Z2 rMin must be < 0.71, got ${vZ2.rMin}`);
  assert.ok(vZ2.betaEff < 1.8, `G=256 Z2×Z2 β_eff must reflect true fractal dispersion (<1.8), got ${vZ2.betaEff}`);
  const res256 = runReplicationLab({
    G: 256,
    alpha: 0.03,
    Ul: p256.bcU,
    Unl: p256.bcNl,
    sigma: p256.bcNs,
    N0: 5235,
    ell: 1,
    seedRing: seed256,
    gain: [p256.bcGg, p256.bcGb, p256.bcGk],
    nCap: p256.bcGn,
    gammaK: 0,
    dt: 0.15,
    T: 480,
    everyT: 240,
    rep: {
      everyT: 18,
      nDiv: p256.bcDn,
      maxClouds: 32,
      meta: { mode: "meta-part", nBind: p256.bcDb, rMin: 0.707, rMax: 0.72, sepFactor: 5, sepMin: 128, chirality: "clone" },
    },
  });
  assert.equal(res256.totalDivisions, 3, "G=256 must execute exact 1 -> 2 -> 4 divisions without late re-trigger");
  assert.equal(res256.finalState.clouds.length, 4, "G=256 must hold 4 surviving antipodal rings through T=480");
  assert.deepEqual(res256.finalState.clouds.map((c) => c.w), [1, 1, 1, 1], "all 4 G=256 rings must keep ℓ=+1");
  for (const c of res256.finalState.clouds) {
    assert.ok(c.m > 4200 && c.m < p256.bcDn, `G=256 ring mass must equilibrate below n_div=${p256.bcDn}, got ${c.m.toFixed(0)}`);
    const dx = Math.min(Math.abs(c.cx - 64), Math.abs(c.cx - 192));
    const dy = Math.min(Math.abs(c.cy - 64), Math.abs(c.cy - 192));
    assert.ok(dx < 2 && dy < 2, `G=256 ring must remain on 2-torsion crystal site, got (${c.cx.toFixed(1)}, ${c.cy.toFixed(1)})`);
  }
});

test("native wave-optics transforms (Dirichlet zoom, 3-shear rotation, reflection) and Fractal IFS Terrain hold 4-ring crystal with zero Voronoi seams", () => {
  const G = 128;
  const cfg = { G, alpha: 0.03, Ul: 0.12, Unl: 0.68, sigma: 12, N0: 1309, ell: 1 };
  const seed = relaxVortexRing({ ...cfg, maxIter: 220 });
  const r = Math.SQRT1_2;

  // 1) Pure contraction via 1D Dirichlet zoom preserves winding +1, ringness, and N_child/N_parent ≈ r² = 0.5
  const zClone = nativeAffineTransform(seed.re, seed.im, G, [r, 0, 0, r]);
  const stClone = analyzeClouds(zClone.re, zClone.im, G);
  assert.equal(stClone.clouds.length, 1);
  assert.equal(stClone.clouds[0].w, 1, "Dirichlet zoom must preserve ℓ=+1");
  assert.ok(stClone.clouds[0].ringness > 0.9, `Dirichlet zoom must keep hollow ring core, got ${stClone.clouds[0].ringness}`);
  const ratio = stClone.totalAtoms / seed.E.norm;
  assert.ok(Math.abs(ratio - 0.5) < 0.04, `expected N_child/N_parent ≈ 0.50, got ${ratio.toFixed(4)}`);

  // 2) Reflection flips winding to −1 via exact cell flip + Dirichlet zoom
  const zFlip = nativeAffineTransform(seed.re, seed.im, G, [-r, 0, 0, r]);
  const stFlip = analyzeClouds(zFlip.re, zFlip.im, G);
  assert.equal(stFlip.clouds.length, 1);
  assert.equal(stFlip.clouds[0].w, -1, "native reflection must flip winding to ℓ=−1");

  // 3) Oblique 30° rotation exercises 3-shear Dirichlet rotation and preserves ℓ=+1 and hollow ringness
  const th = Math.PI / 6, cs = Math.cos(th), sn = Math.sin(th);
  const zRot = nativeAffineTransform(seed.re, seed.im, G, [r * cs, -r * sn, r * sn, r * cs]);
  const stRot = analyzeClouds(zRot.re, zRot.im, G);
  assert.equal(stRot.clouds.length, 1);
  assert.equal(stRot.clouds[0].w, 1, "3-shear Dirichlet rotation must preserve ℓ=+1");
  assert.ok(stRot.clouds[0].ringness > 0.9, `3-shear rotation must preserve hollow ringness, got ${stRot.clouds[0].ringness}`);

  // 4) buildIfsTerrain produces zero-mean, peak-normalized fields for lattice niches and Markov IFS measures
  const muPart = buildIfsTerrain(G, { mode: "parting4" });
  const muIfs = buildIfsTerrain(G, {
    mode: "ifs",
    maps: [
      { A: [0.5, 0, 0, 0.5], o: [-24, -24], p: 0.25 },
      { A: [0.5, 0, 0, 0.5], o: [24, -24], p: 0.25 },
      { A: [0.5, 0, 0, 0.5], o: [-24, 24], p: 0.25 },
      { A: [0.5, 0, 0, 0.5], o: [24, 24], p: 0.25 },
    ],
  });
  for (const [label, arr] of [["parting4", muPart], ["ifs", muIfs]]) {
    let sum = 0, mx = 0;
    for (let q = 0; q < arr.length; q++) { sum += arr[q]; mx = Math.max(mx, Math.abs(arr[q])); }
    assert.ok(Math.abs(sum / arr.length) < 1e-6, `${label} terrain must be zero-mean`);
    assert.ok(Math.abs(mx - 1) < 1e-6, `${label} terrain must be peak-normalized to 1`);
  }

  // 5) Full 1 → 2 → 4 native wave-optics replication anchored in Fractal IFS Terrain (V_ifs = 0.06)
  const resTerr = runReplicationLab({
    ...cfg,
    seedRing: seed,
    gain: [0.018, 6.0, 0.004],
    nCap: 6800,
    dt: 0.15,
    T: 540,
    everyT: 180,
    terrain: { mu: muPart, V: 0.06 },
    rep: {
      everyT: 18,
      nDiv: 1680,
      maxClouds: 32,
      meta: { mode: "meta-part", nBind: 1250, rMin: 0.707, rMax: 0.72, sepFactor: 5, sepMin: 64, chirality: "clone" },
    },
  });
  assert.equal(resTerr.totalDivisions, 3, "expected 1 -> 2 -> 4 divisions in IFS terrain");
  assert.equal(resTerr.finalState.clouds.length, 4, "all 4 rings must remain anchored in IFS terrain niches");
  assert.deepEqual(resTerr.finalState.clouds.map((c) => c.w), [1, 1, 1, 1], "all 4 rings must keep ℓ=+1");
  assert.equal(resTerr.finalState.vortices.minus, 0, "IFS terrain crystal must have zero stray antivortices");
});

test("continuous Cavity-Condensate Coupling (One Fractal A = W(A) ∪ C, 0 discrete divisions) nucleates and holds Z2×Z2 4-clone, 4-dipole, and Z3 triangle crystals", () => {
  const G = 128;
  const cfg = { G, alpha: 0.03, Ul: 0.12, Unl: 0.68, sigma: 12, N0: 1309, ell: 1 };
  const seed = relaxVortexRing({ ...cfg, maxIter: 220 });

  // 1) Z2×Z2 4-CLONE: 1 -> 4 identical ℓ=+1 rings with ZERO discrete division beats
  const pClone = cavityMapsForPreset(G, 6);
  const res4Clone = runReplicationLab({
    ...cfg,
    seedRing: seed,
    gain: [0.018, 6.0, 0.004],
    nCap: 6800,
    dt: 0.2,
    T: 400,
    everyT: 200,
    rep: null,
    terrain: { mu: buildIfsTerrain(G, { mode: pClone.terrainMode }), V: 0.08 },
    cavity: { maps: pClone.maps, kappa: 1.5, torus: true },
  });
  assert.equal(res4Clone.totalDivisions, 0, "continuous cavity must execute zero discrete division events");
  assert.equal(res4Clone.finalState.clouds.length, 4, "Z2×Z2 cavity must nucleate 4 clouds from 1 seed ring");
  assert.deepEqual(res4Clone.finalState.clouds.map((c) => c.w), [1, 1, 1, 1], "Z2×Z2 4-clone must preserve ℓ=+1 on all 4 rings");
  assert.equal(res4Clone.finalState.vortices.plus, 4);
  assert.equal(res4Clone.finalState.vortices.minus, 0);
  const mMin4 = Math.min(...res4Clone.finalState.clouds.map((c) => c.m));
  const mMax4 = Math.max(...res4Clone.finalState.clouds.map((c) => c.m));
  assert.ok(mMin4 > 1000 && (mMax4 - mMin4) / mMax4 < 0.05, `expected 4 uniform rings, got ${mMin4.toFixed(0)}..${mMax4.toFixed(0)}`);

  // 2) Z2×Z2 4-DIPOLE: (+1) -> (+1, +1, -1, -1) mirror heredity continuously on GPU PDE
  const pDip = cavityMapsForPreset(G, 7);
  const res4Dip = runReplicationLab({
    ...cfg,
    seedRing: seed,
    gain: [0.018, 6.0, 0.004],
    nCap: 6800,
    dt: 0.2,
    T: 400,
    everyT: 200,
    rep: null,
    terrain: { mu: buildIfsTerrain(G, { mode: pDip.terrainMode }), V: 0.08 },
    cavity: { maps: pDip.maps, kappa: 1.5, torus: true },
  });
  assert.equal(res4Dip.totalDivisions, 0);
  assert.equal(res4Dip.finalState.clouds.length, 4);
  assert.deepEqual(res4Dip.finalState.clouds.map((c) => c.w).sort((a, b) => a - b), [-1, -1, 1, 1], "Z2×Z2 4-dipole must breed exact (+1,+1,-1,-1) chirality");
  assert.equal(res4Dip.finalState.vortices.plus, 2);
  assert.equal(res4Dip.finalState.vortices.minus, 2);

  // 3) Z3 TRIANGLE: 1 -> 3 identical ℓ=+1 rings with zero stray vortices
  const pZ3 = cavityMapsForPreset(G, 8);
  const resZ3 = runReplicationLab({
    ...cfg,
    seedRing: seed,
    gain: [0.018, 6.0, 0.004],
    nCap: 5100,
    dt: 0.2,
    T: 400,
    everyT: 200,
    rep: null,
    terrain: { mu: buildIfsTerrain(G, { mode: pZ3.terrainMode }), V: 0.08 },
    cavity: { maps: pZ3.maps, kappa: 1.2, torus: true },
  });
  assert.equal(resZ3.totalDivisions, 0);
  assert.equal(resZ3.finalState.clouds.length, 3, "Z3 cavity must nucleate 3 clouds from 1 seed ring");
  assert.deepEqual(resZ3.finalState.clouds.map((c) => c.w), [1, 1, 1], "Z3 triangle must preserve ℓ=+1 on all 3 rings");
  assert.equal(resZ3.finalState.vortices.plus, 3);
  assert.equal(resZ3.finalState.vortices.minus, 0);

  // 4) Periodic per-ring dualityViability: corner-shifted ring is strictly translation-invariant and Z2×Z2 crystals avoid boundary-seam tearing
  const N = G * G;
  const cornerRe = new Float64Array(N), cornerIm = new Float64Array(N);
  for (let y = 0; y < G; y++) {
    const dy = (y + G / 2) % G;
    for (let x = 0; x < G; x++) {
      const dx = (x + G / 2) % G;
      cornerRe[dy * G + dx] = seed.re[y * G + x];
      cornerIm[dy * G + dx] = seed.im[y * G + x];
    }
  }
  const vRef = dualityViability(seed.re, seed.im, G, seed.eps, seed.K, { Ul: cfg.Ul, Unl: cfg.Unl, r: 0.7071, sigma: cfg.sigma, fast: true });
  const cCorner = analyzeClouds(cornerRe, cornerIm, G).clouds;
  const vCorner = dualityViability(cornerRe, cornerIm, G, seed.eps, seed.K, { Ul: cfg.Ul, Unl: cfg.Unl, r: 0.7071, sigma: cfg.sigma, fast: true, clouds: cCorner });
  assert.ok(Math.abs(vCorner.parentE.tot - vRef.parentE.tot) < 1e-9, "periodic roll must preserve exact parent energy");
  assert.ok(Math.abs(vCorner.childE.tot - vRef.childE.tot) < 1e-6, "periodic roll must preserve exact child energy");
  assert.equal(vCorner.betaEff, vRef.betaEff, "periodic roll must preserve exact β_eff");
  assert.equal(vCorner.rMin, vRef.rMin, "periodic roll must preserve exact r_min");

  for (const [label, res] of [["CAVITY 4-CLONE", res4Clone], ["CAVITY 4-DIPOLE", res4Dip]]) {
    const vOld = dualityViability(res.re, res.im, G, seed.eps, seed.K, {
      Ul: cfg.Ul, Unl: cfg.Unl, r: 0.7071, sigma: cfg.sigma, bisectSteps: 4, fast: true,
    });
    const vPer = dualityViability(res.re, res.im, G, seed.eps, seed.K, {
      Ul: cfg.Ul, Unl: cfg.Unl, r: 0.7071, sigma: cfg.sigma, bisectSteps: 4, fast: true, clouds: res.finalState.clouds,
    });
    assert.ok(vPer.betaEff < 1.5 && vPer.betaEff < vOld.betaEff - 0.5, `${label} periodic per-ring β_eff (${vPer.betaEff}) must remove boundary-seam spike (${vOld.betaEff})`);
    assert.ok(vPer.childE.tot < vOld.childE.tot - 0.1, `${label} periodic per-ring E(0.71) (${vPer.childE.tot.toFixed(4)}) must remove boundary tearing (${vOld.childE.tot.toFixed(4)})`);
  }
});

test("Proposal #2: Dimension-Gated Morphogenesis & Multiverse Speciation (matched stiffness c_K(α)/c_K(0.03) across d_s 2.1, 3.5, 4.2)", () => {
  const G = 128;

  // 1) matchedStiffnessScale gives exact monotonic stiffness ratios and spectral dimension peaks
  const s0 = matchedStiffnessScale(G, 0);
  const s3 = matchedStiffnessScale(G, 0.03);
  const s6 = matchedStiffnessScale(G, 0.06);
  assert.ok(Math.abs(s3.scale - 1) < 1e-6, `reference α=0.03 must have scale 1, got ${s3.scale}`);
  assert.ok(s0.scale > 0.1 && s0.scale < 0.25, `classical α=0 scale expected ~0.17, got ${s0.scale}`);
  assert.ok(s6.scale > 1.5 && s6.scale < 2.2, `deep fractal α=0.06 scale expected ~1.83, got ${s6.scale}`);
  assert.ok(s0.dim.dsPeak < 2.3 && s3.dim.dsPeak > 3.2 && s6.dim.dsPeak > 3.9,
    `expected strictly increasing d_s peak: ${s0.dim.dsPeak} < ${s3.dim.dsPeak} < ${s6.dim.dsPeak}`);

  // 2) scalePresetForGrid preserves bcMv cleanly across grid sizes
  const pMv1 = scalePresetForGrid(256, { bcDm: 6, nDiv128: 0, nCap128: 6400, bcVt: 0.06, bcKc: 1.5, bcMv: 1 });
  assert.equal(pMv1.bcMv, 1);
  assert.equal(pMv1.bcGn, 25600);

  // 3) Full physical A/B/C speciation at identical matched stiffness:
  //    classical α=0 (d_s 2.1) stays diffuse/unbound (β_eff ~2, large R)
  //    fractal α=0.03 (d_s 3.5) and deep fractal α=0.06 (d_s 4.2) nucleate crisp +4 -0 compact crystals
  const pCav = cavityMapsForPreset(G, 6);
  const muTerr = buildIfsTerrain(G, { mode: pCav.terrainMode });
  const runBranch = (alpha) => {
    const ms = matchedStiffnessScale(G, alpha);
    const sc = ms.scale;
    const Ul = 0.12 * sc, Unl = 0.68 * sc;
    const seed = relaxVortexRing({ G, alpha, Ul, Unl, sigma: 12, N0: 1309, ell: 1, maxIter: 180 });
    const res = runReplicationLab({
      G,
      alpha,
      Ul,
      Unl,
      sigma: 12,
      seedRing: seed,
      gain: [0.018 * sc, 6.0, 0.004 * sc],
      nCap: 6400,
      dt: 0.15,
      T: 210,
      everyT: 210,
      rep: null,
      terrain: { mu: muTerr, V: 0.06 * sc },
      cavity: { maps: pCav.maps, kappa: 1.5 * sc, torus: true },
    });
    const via = dualityViability(res.re, res.im, G, seed.eps, seed.K, {
      Ul,
      Unl,
      r: 0.7071,
      sigma: 12,
      bisectSteps: 4,
      fast: true,
      clouds: res.finalState.clouds,
    });
    const rMean = res.finalState.clouds.length
      ? res.finalState.clouds.reduce((a, c) => a + c.R, 0) / res.finalState.clouds.length
      : Infinity;
    return { alpha, ms, res, via, rMean };
  };

  const b0 = runBranch(0);
  const b3 = runBranch(0.03);
  const b6 = runBranch(0.06);

  // Monotonic drop in kinetic scaling exponent β_eff as d_s increases
  assert.ok(b0.via.betaEff > 1.7, `classical α=0 must have Euclidean β_eff > 1.7, got ${b0.via.betaEff}`);
  assert.ok(b3.via.betaEff < b0.via.betaEff - 0.5, `fractal α=0.03 β_eff (${b3.via.betaEff}) must drop sharply below classical (${b0.via.betaEff})`);
  assert.ok(b6.via.betaEff < b3.via.betaEff, `deep fractal α=0.06 β_eff (${b6.via.betaEff}) must be softer than α=0.03 (${b3.via.betaEff})`);

  // Classical α=0 swells into diffuse, unbound clouds; fractal α=0.03 and α=0.06 nucleate crisp compact +4 -0 crystals
  assert.ok(!b0.via.bound, "classical α=0 must fail sub-quadratic duality binding at r=0.71");
  assert.ok(b0.rMean > b3.rMean + 3, `classical α=0 clouds (R=${b0.rMean.toFixed(1)}) must be substantially more bloated than fractal α=0.03 (R=${b3.rMean.toFixed(1)})`);

  for (const b of [b3, b6]) {
    assert.equal(b.res.finalState.clouds.length, 4, `α=${b.alpha} must nucleate 4 clouds`);
    assert.deepEqual(b.res.finalState.clouds.map((c) => c.w), [1, 1, 1, 1], `α=${b.alpha} must preserve ℓ=+1 on all 4 rings`);
    assert.equal(b.res.finalState.vortices.plus, 4, `α=${b.alpha} must have +4 vortices`);
    assert.equal(b.res.finalState.vortices.minus, 0, `α=${b.alpha} must have 0 stray antivortices`);
    assert.ok(b.rMean < 9.5, `α=${b.alpha} rings must stay compact (R=${b.rMean.toFixed(1)})`);
  }
  assert.ok(b6.rMean <= b3.rMean + 0.2, `deep fractal α=0.06 (R=${b6.rMean.toFixed(2)}) must be at least as compact as α=0.03 (R=${b3.rMean.toFixed(2)})`);
});

test("rescalePotForStiffness preserves exact dimensionless coupling ratios across live α changes", () => {
  const G = 128;
  const c0 = matchedStiffnessScale(G, 0).cK;
  const c3 = matchedStiffnessScale(G, 0.03).cK;
  const c6 = matchedStiffnessScale(G, 0.06).cK;

  const pot0 = {
    nlc: [0.68, 12],
    sg: [0.018, 6.0, 0.004, 6400],
    terr: ["parting4", 0.06],
    cavc: [6, 1.5, 1],
    mko: [0.03, 0.25],
  };
  const gamma0 = 0.12;

  // 1) Forward rescale α=0.03 -> α=0.06 scales all energy-rate couplings by c6/c3 while keeping geometric/intensive params fixed
  const r36 = c6 / c3;
  const step1 = rescalePotForStiffness(pot0, gamma0, c3, c6);
  assert.equal(step1.changed, true);
  assert.ok(Math.abs(step1.ratio - r36) < 1e-9);
  assert.ok(Math.abs(step1.gamma - gamma0 * r36) < 1e-4);
  assert.ok(Math.abs(step1.patch.nlc[0] - pot0.nlc[0] * r36) < 1e-4);
  assert.equal(step1.patch.nlc[1], pot0.nlc[1], "screening radius σ must stay unchanged");
  assert.ok(Math.abs(step1.patch.sg[0] - pot0.sg[0] * r36) < 1e-4);
  assert.equal(step1.patch.sg[1], pot0.sg[1], "saturation density n_b must stay unchanged");
  assert.ok(Math.abs(step1.patch.sg[2] - pot0.sg[2] * r36) < 1e-4);
  assert.equal(step1.patch.sg[3], pot0.sg[3], "carrying capacity n_cap must stay unchanged");
  assert.ok(Math.abs(step1.patch.terr[1] - pot0.terr[1] * r36) < 1e-4);
  assert.ok(Math.abs(step1.patch.cavc[1] - pot0.cavc[1] * r36) < 1e-4);
  // Input pot must not be mutated
  assert.equal(pot0.nlc[0], 0.68);
  assert.equal(pot0.sg[0], 0.018);

  // 2) Full round-trip α=0.03 -> α=0.06 -> α=0 -> α=0.03 recovers original parameters to < 0.05%
  const pot1 = { ...pot0, ...step1.patch };
  const step2 = rescalePotForStiffness(pot1, step1.gamma, c6, c0);
  const pot2 = { ...pot1, ...step2.patch };
  const step3 = rescalePotForStiffness(pot2, step2.gamma, c0, c3);
  const pot3 = { ...pot2, ...step3.patch };
  assert.ok(Math.abs(step3.gamma - gamma0) / gamma0 < 5e-4, `gamma round-trip drift: ${step3.gamma} vs ${gamma0}`);
  assert.ok(Math.abs(pot3.nlc[0] - pot0.nlc[0]) / pot0.nlc[0] < 5e-4);
  assert.ok(Math.abs(pot3.sg[0] - pot0.sg[0]) / pot0.sg[0] < 5e-4);
  assert.ok(Math.abs(pot3.sg[2] - pot0.sg[2]) / pot0.sg[2] < 5e-4);
  assert.ok(Math.abs(pot3.terr[1] - pot0.terr[1]) / pot0.terr[1] < 5e-4);
  assert.ok(Math.abs(pot3.cavc[1] - pot0.cavc[1]) / pot0.cavc[1] < 5e-4);

  // 3) Pure linear damping receiver (sg[0] = 0, sg[2] > 0) scales damping honestly while keeping gain at exact 0
  const rxPot = { sg: [0, 6.0, 0.14] };
  const rxScaled = rescalePotForStiffness(rxPot, 0.12, c3, c0);
  assert.equal(rxScaled.changed, true);
  assert.equal(rxScaled.patch.sg[0], 0);
  assert.ok(Math.abs(rxScaled.patch.sg[2] - 0.14 * (c0 / c3)) < 1e-4);

  // 4) No-op when cOld === cNew or invalid inputs
  const noop = rescalePotForStiffness(pot0, gamma0, c3, c3);
  assert.equal(noop.changed, false);
  assert.equal(noop.ratio, 1);
  assert.equal(noop.gamma, gamma0);
  assert.deepEqual(noop.patch, {});

  const invalid = rescalePotForStiffness(pot0, gamma0, 0, c6);
  assert.equal(invalid.changed, false);
  assert.equal(invalid.ratio, 1);
  assert.equal(invalid.gamma, gamma0);
  assert.deepEqual(invalid.patch, {});
});

test("Act 66 (㊺″) buildGenomePlate & readGenomePlate: translation-invariant Bragg decoding, mirror phases, and watermark tags without Z₃ array-factor nulls", () => {
  const G = 128;

  // 1) All 6 genome presets + all watermark tags decode accurately at center AND off-center daughter sites
  const testTags = [0, 1, -1, 2];
  for (let pi = 0; pi < VN_GENOME_PRESETS.length; pi++) {
    const spec = VN_GENOME_PRESETS[pi];
    const tag = testTags[pi % testTags.length];
    for (const site of [[G / 2, G / 2], [0, G / 2], [G / 2 + G / 3, G / 2 + G / 3]]) {
      const pl = buildGenomePlate(G, { preset: pi, tag, centers: [site], phase0: 0.73 });
      const dec = readGenomePlate(pl.re, pl.im, G);
      assert.equal(dec.plates.length, 1, `${spec.key} at (${site}) should detect 1 micro-plate`);
      assert.equal(dec.tag, tag, `${spec.key} at (${site}) should decode exact watermark tag ${tag}, got ${dec.tag}`);
      assert.equal(dec.peaks.length, spec.peaks.length, `${spec.key} at (${site}) should decode ${spec.peaks.length} Bragg peaks, got ${dec.peaks.length}`);
      for (const want of spec.peaks) {
        const match = dec.peaks.find((pk) =>
          (pk.qx === want.qx && pk.qy === want.qy) || (pk.qx === -want.qx && pk.qy === -want.qy)
        );
        assert.ok(match, `${spec.key} at (${site}) missing Bragg peak (${want.qx},${want.qy}); got ${JSON.stringify(dec.peaks)}`);
        assert.equal(match.mirror, !!want.mirror, `${spec.key} at (${site}) mirror mismatch for (${want.qx},${want.qy})`);
      }
      // Copy maps are ALWAYS pure translations (det = +1, mirror = false), even for dipole presets!
      assert.ok(dec.copyMaps.length >= spec.peaks.length);
      assert.ok(dec.copyMaps.every((m) => m.det === 1 && m.mirror === false), `${spec.key} copyMaps must be blind translations`);
      // Body maps reflect ONLY when mirror = true
      const expectedMirrorCount = spec.peaks.filter((p) => p.mirror).length;
      assert.equal(dec.bodyMaps.filter((m) => m.det < 0).length, expectedMirrorCount);
    }
  }

  // 2) Multi-plate Z₃ triangle (3 coexisting plates) must NOT suffer global FFT array-factor cancellation
  const d = G / 3;
  const z3Sites = [[G / 2, G / 2], [(G / 2 + d) % G, (G / 2 + d) % G], [(G / 2 + 2 * d) % G, (G / 2 + 2 * d) % G]];
  const z3Multi = buildGenomePlate(G, { preset: 4, tag: -1, centers: z3Sites });
  const decZ3 = readGenomePlate(z3Multi.re, z3Multi.im, G);
  assert.equal(decZ3.plates.length, 3, "3 coexisting Z₃ plates must all be detected");
  assert.deepEqual(decZ3.plates.map((p) => p.tag), [-1, -1, -1], "all 3 Z₃ plates must preserve watermark tag -1");
  assert.equal(decZ3.peaks.length, 1, "windowed single-plate FFT must decode Z₃ Bragg peak (8,8) with zero array-factor null");
  assert.equal(decZ3.peaks[0].qx, 8);
  assert.equal(decZ3.peaks[0].qy, 8);
  assert.equal(decZ3.peaks[0].mirror, false);
});

test("Act 66 (㊺″) runVonNeumannLab passes all 4 Von Neumann Quine criteria: genome-driven morphogenesis, blind watermark transcription, parent ablation regeneration, and live P1 mutation", () => {
  const G = 128;
  const cfg = { G, alpha: 0.03, Ul: 0.12, Unl: 0.68, sigma: 12, N0: 1309, ell: 1 };
  const seed = relaxVortexRing({ ...cfg, maxIter: 200 });

  // Criterion #1, #2, #3: 4-DIPOLE (tag = +2) + Parent Ablation at T=150 -> lone surviving daughter regenerates 4 grandchildren (+2 -2) AND 4 plates all carrying tag = +2!
  const resDip = runVonNeumannLab({
    ...cfg,
    seedRing: seed,
    platePreset: 3, // Z2×Z2 4-DIPOLE
    plateTag: 2,
    gain: [0.028, 6.0, 0.004],
    nCap: 6800,
    kappaBody: 1.5,
    kappaPlate: 4.5,
    dt: 0.2,
    T: 340,
    decodeEveryT: 4,
    events: [{ atT: 150, type: "ablate" }],
  });

  assert.equal(resDip.log.length, 1, "ablation event must fire at T=150");
  const ab = resDip.log[0];
  assert.equal(ab.event, "ablate");
  assert.equal(ab.bodyCloudsAfter, 1, "parent ablation must leave exactly 1 surviving daughter ring in P2");
  assert.equal(ab.platesAfter, 1, "parent ablation must leave exactly 1 surviving copied plate in P1");
  // Verify kept site is genuinely a daughter, NOT the original parent at (64, 64)
  let dpX = ab.keptSite[0] - G / 2, dpY = ab.keptSite[1] - G / 2;
  dpX -= G * Math.round(dpX / G); dpY -= G * Math.round(dpY / G);
  assert.ok(Math.hypot(dpX, dpY) > 0.25 * G, `ablation must keep a daughter away from parent (64,64), kept (${ab.keptSite})`);

  // Autonomous regeneration of grandchildren from the lone daughter + its copied plate
  assert.equal(resDip.finalBody.clouds.length, 4, `lone daughter must regenerate 4 grandchild rings, got ${resDip.finalBody.clouds.length}`);
  assert.deepEqual(resDip.finalBody.clouds.map((c) => c.w).sort((a, b) => a - b), [-1, -1, 1, 1], "regenerated 4-dipole grandchildren must preserve exact (+1,+1,-1,-1) mirror chirality");
  assert.equal(resDip.finalBody.vortices.plus, 2);
  assert.equal(resDip.finalBody.vortices.minus, 2);
  assert.equal(resDip.finalGenome.plates.length, 4, `lone copied plate must re-transcribe 4 grandchild plates in P1, got ${resDip.finalGenome.plates.length}`);
  assert.deepEqual(resDip.finalGenome.plates.map((p) => p.tag), [2, 2, 2, 2], "blind transcription must preserve uninterpreted watermark tag +2 across all 4 grandchild plates");

  // Criterion #4a: Z3 TRIANGLE with tag = -1 constructed purely from P1 (zero global maps)
  const resMut = runVonNeumannLab({
    ...cfg,
    seedRing: seed,
    platePreset: 4, // Z3 TRIANGLE
    plateTag: -1,
    gain: [0.028, 6.0, 0.004],
    nCap: 5100,
    kappaBody: 1.4,
    kappaPlate: 4.5,
    dt: 0.2,
    T: 220,
    decodeEveryT: 4,
  });
  assert.equal(resMut.finalBody.clouds.length, 3, `Z₃ genome plate must construct 3 rings in P2 with zero global maps, got ${resMut.finalBody.clouds.length}`);
  assert.deepEqual(resMut.finalBody.clouds.map((c) => c.w), [1, 1, 1], "all 3 Z₃ rings must preserve ℓ=+1");
  assert.equal(resMut.finalBody.vortices.plus, 3);
  assert.equal(resMut.finalBody.vortices.minus, 0);
  assert.equal(resMut.finalGenome.plates.length, 3, "Z₃ blind copier must produce 3 micro-plates in P1");
  assert.deepEqual(resMut.finalGenome.plates.map((p) => p.tag), [-1, -1, -1], "all 3 Z₃ micro-plates must preserve watermark tag -1");

  // Criterion #4b: Mutate ONLY P1 mid-run from Z2 2-DIPOLE (tag=+1) -> Z2×Z2 4-DIPOLE (tag=+2) and confirm P2 expands 2 -> 4 rings (+2 -2) & P1 propagates tag +2
  const resLiveMut = runVonNeumannLab({
    ...cfg,
    seedRing: seed,
    platePreset: 1, // Z2 2-DIPOLE
    plateTag: 1,
    gain: [0.028, 6.0, 0.004],
    nCap: 6800,
    kappaBody: 1.5,
    kappaPlate: 4.5,
    dt: 0.2,
    T: 220,
    decodeEveryT: 4,
    events: [{ atT: 40, type: "mutate", preset: 3, tag: 2 }], // mutate ONLY P1 to 4-DIPOLE tag=+2
  });
  assert.equal(resLiveMut.log.length, 1);
  assert.equal(resLiveMut.finalBody.clouds.length, 4, "mutating ONLY P1 from Z₂ to Z₂×Z₂ must expand P2 from 2 to 4 rings");
  assert.deepEqual(resLiveMut.finalBody.clouds.map((c) => c.w).sort((a, b) => a - b), [-1, -1, 1, 1], "expanded 4-dipole crystal must preserve (+1,+1,-1,-1)");
  assert.equal(resLiveMut.finalGenome.plates.length, 4, "mutated P1 plate must propagate to all 4 sites");
  assert.deepEqual(resLiveMut.finalGenome.plates.map((p) => p.tag), [2, 2, 2, 2], "all 4 plates must inherit mutated watermark tag +2");
});

test("Act 67: Bogoliubov-convolution λ-algebra laws (identity, involution, Z₃, composition, idempotency, associativity)", () => {
  const G = 128;
  const distTorus = (a, b) => {
    let dx = Math.abs(a.fx - b.fx); if (dx > 0.5) dx = 1 - dx;
    let dy = Math.abs(a.fy - b.fy); if (dy > 0.5) dy = 1 - dy;
    return Math.hypot(dx, dy);
  };
  const hasSpot = (spots, fx, fy, tol = 0.03) => spots.some((s) => distTorus(s, { fx, fy }) < tol);
  const relErr = (a, b) => {
    let diff = 0, norm = 0;
    for (let i = 0; i < a.pRe.length; i++) {
      diff += (a.pRe[i] - b.pRe[i]) ** 2 + (a.pIm[i] - b.pIm[i]) ** 2
            + (a.mRe[i] - b.mRe[i]) ** 2 + (a.mIm[i] - b.mIm[i]) ** 2;
      norm += a.pRe[i] ** 2 + a.pIm[i] ** 2 + a.mRe[i] ** 2 + a.mIm[i] ** 2;
    }
    return Math.sqrt(diff / Math.max(1e-18, norm));
  };

  const I = buildBdgKernel(G, { plus: [[0, 0]], minus: [] });
  const NOT = buildBdgKernel(G, { plus: [], minus: [[0, 0]] });
  const Dx = buildBdgKernel(G, { plus: [[0, 0]], minus: [[0.5, 0]] });
  const Dy = buildBdgKernel(G, { plus: [[0, 0]], minus: [[0, 0.5]] });
  const T3 = buildBdgKernel(G, { plus: [[1 / 3, 1 / 3]], minus: [] });

  // 1. Identity: I ∘ Dx = Dx
  const iDx = composeBdgKernels(I, Dx, G, { sharpen: true });
  assert.ok(relErr(iDx, Dx) < 0.02, `I ∘ Dx must equal Dx (relErr=${relErr(iDx, Dx)})`);

  // 2. Phase-conjugation involution: NOT ∘ NOT = I
  const not2 = composeBdgKernels(NOT, NOT, G, { sharpen: true });
  assert.ok(relErr(not2, I) < 0.02, `NOT ∘ NOT must equal I (relErr=${relErr(not2, I)})`);

  // 3. Z₃ generator order: T3^3 = I
  const t3_2 = composeBdgKernels(T3, T3, G, { sharpen: true });
  const t3_3 = composeBdgKernels(t3_2, T3, G, { sharpen: true });
  assert.ok(relErr(t3_3, I) < 0.03, `T3^3 must equal I (relErr=${relErr(t3_3, I)})`);

  // 4. 2D 4-DIPOLE synthesized purely by wave-optical composition: DIPOLE_x ∘ DIPOLE_y
  const d4 = composeBdgKernels(Dx, Dy, G, { sharpen: true });
  const pSpots = extractKernelSpots(d4.pRe, d4.pIm, G);
  const mSpots = extractKernelSpots(d4.mRe, d4.mIm, G);
  assert.equal(pSpots.length, 2, `DIPOLE_x ∘ DIPOLE_y must have 2 φ₊ spots, got ${pSpots.length}`);
  assert.equal(mSpots.length, 2, `DIPOLE_x ∘ DIPOLE_y must have 2 φ₋ spots, got ${mSpots.length}`);
  assert.ok(hasSpot(pSpots, 0, 0) && hasSpot(pSpots, 0.5, 0.5), "φ₊ spots must sit at (0,0) and (½,½)");
  assert.ok(hasSpot(mSpots, 0.5, 0) && hasSpot(mSpots, 0, 0.5), "φ₋ spots must sit at (½,0) and (0,½)");

  // 5. Group-projector idempotency: (4-DIPOLE) ∘ (4-DIPOLE) = 4-DIPOLE
  const d4sq = composeBdgKernels(d4, d4, G, { sharpen: true });
  assert.ok(relErr(d4sq, d4) < 0.03, `4-DIPOLE must be idempotent f∘f=f (relErr=${relErr(d4sq, d4)})`);

  // 6. Associativity (non-trivial mixed plus/minus kernels): (Dx ∘ T3) ∘ Dy = Dx ∘ (T3 ∘ Dy)
  const lhs = composeBdgKernels(composeBdgKernels(Dx, T3, G, { sharpen: true }), Dy, G, { sharpen: true });
  const rhs = composeBdgKernels(Dx, composeBdgKernels(T3, Dy, G, { sharpen: true }), G, { sharpen: true });
  assert.ok(relErr(lhs, rhs) < 0.04, `Bogoliubov composition must be associative (relErr=${relErr(lhs, rhs)})`);

  // 7. Direct Eval homomorphism: Eval(f ∘ g, ψ) ≈ Eval(f, Eval(g, ψ))
  const psiRe = new Float64Array(G * G), psiIm = new Float64Array(G * G);
  for (let y = 0; y < G; y++) {
    let dy = y - G / 2; dy -= G * Math.round(dy / G);
    for (let x = 0; x < G; x++) {
      let dx = x - G / 2; dx -= G * Math.round(dx / G);
      const r = Math.hypot(dx, dy);
      const env = (r / 7) * Math.exp(-0.5 * (r / 7) ** 2);
      const th = Math.atan2(dy, dx);
      psiRe[y * G + x] = env * Math.cos(th);
      psiIm[y * G + x] = env * Math.sin(th);
    }
  }
  const stepG = bdgConvolveField(Dy.pRe, Dy.pIm, Dy.mRe, Dy.mIm, psiRe, psiIm, G);
  const seqFG = bdgConvolveField(Dx.pRe, Dx.pIm, Dx.mRe, Dx.mIm, stepG.re, stepG.im, G);
  const direct = bdgConvolveField(d4.pRe, d4.pIm, d4.mRe, d4.mIm, psiRe, psiIm, G);
  let num = 0, den = 0;
  for (let q = 0; q < G * G; q++) {
    num += (seqFG.re[q] - direct.re[q]) ** 2 + (seqFG.im[q] - direct.im[q]) ** 2;
    den += direct.re[q] ** 2 + direct.im[q] ** 2;
  }
  assert.ok(Math.sqrt(num / den) < 0.08, `Eval(Dx∘Dy, ψ) must match Eval(Dx, Eval(Dy, ψ)) (relErr=${Math.sqrt(num / den)})`);
});

test("Act 67: zero-CPU FFT Bogoliubov PDE evaluator (4-DIPOLE, Z₃, live composeY, Divisor Fusion Gate)", () => {
  const G = 128;
  const cfg = { G, alpha: 0.03, Ul: 0.12, Unl: 0.68, sigma: 12, N0: 1500, ell: 1 };
  const seed = relaxVortexRing({ ...cfg, maxIter: 200 });

  // 1. 4-DIPOLE via pure FFT Bogoliubov convolution (φ₊ = 0, φ₋ = δ(½,0) + δ(0,½))
  const rDip = runAlgCalcLab({ ...cfg, seedRing: seed, preset: 1, T: 120 });
  assert.equal(rDip.divisor.points.length, 4, `4-DIPOLE must produce 4 rings via FFT conv, got ${rDip.divisor.points.length}`);
  assert.equal(rDip.divisor.deg, 0, `4-DIPOLE must have exact deg D = 0, got ${rDip.divisor.deg}`);
  assert.equal(rDip.divisor.plus, 2);
  assert.equal(rDip.divisor.minus, 2);

  // 2. Z₃ group algebra via pure FFT convolution (φ₊ = δ(⅓,⅓) + δ(⅔,⅔))
  const rZ3 = runAlgCalcLab({ ...cfg, seedRing: seed, preset: 2, nCap: 5100, T: 120 });
  assert.equal(rZ3.divisor.points.length, 3, `Z₃ must produce 3 rings, got ${rZ3.divisor.points.length}`);
  assert.equal(rZ3.divisor.deg, 3, `Z₃ must have deg D = +3, got ${rZ3.divisor.deg}`);

  // 3. Live wave-optical composition: start with 1D DIPOLE_x → mid-run composeY → 4-DIPOLE (+2 −2)
  const rComp = runAlgCalcLab({
    ...cfg,
    seedRing: seed,
    preset: 3, // COMPOSE: DIPOLE_x
    T: 160,
    events: [{ atT: 60, type: "composeY" }],
  });
  assert.equal(rComp.log.length, 1);
  assert.equal(rComp.plusSpots.length, 2, "composed kernel must have 2 φ₊ spots");
  assert.equal(rComp.minusSpots.length, 2, "composed kernel must have 2 φ₋ spots");
  assert.equal(rComp.divisor.points.length, 4, `live composeY must expand 2→4 rings, got ${rComp.divisor.points.length}`);
  assert.equal(rComp.divisor.deg, 0, `live composeY must yield chiral dipole deg 0, got ${rComp.divisor.deg}`);
  assert.equal(rComp.divisor.plus, 2);
  assert.equal(rComp.divisor.minus, 2);

  // 4. Divisor Fusion Gate: (+1, +1) -> constructive ℓ=+1 at center port C vs (+1, -1) -> annihilated ℓ=0 at C
  const rAdd = runAlgCalcLab({ ...cfg, seedRing: seed, preset: 4, portB: +1, T: 120 });
  const rXor = runAlgCalcLab({ ...cfg, seedRing: seed, preset: 4, portB: -1, T: 120 });
  assert.equal(rAdd.divisor.port.winding, 1, `Fusion (+1,+1) must construct ℓ=+1 at port C, got ${rAdd.divisor.port.winding}`);
  assert.ok(rAdd.divisor.deg >= 3, `Fusion (+1,+1) must have deg D >= 3, got ${rAdd.divisor.deg}`);
  assert.equal(rXor.divisor.port.winding, 0, `Fusion (+1,-1) must annihilate winding at port C (ℓ=0), got ${rXor.divisor.port.winding}`);
  assert.equal(rXor.divisor.deg, 0, `Fusion (+1,-1) must conserve total topological charge deg D = 0, got ${rXor.divisor.deg}`);
});

test("analyzeClouds & analyzeDivisor periodic-seam and concentric-halo merge prevents corner double-counting", () => {
  const G = 128, N = G * G;
  const cx0 = G - 1, cy0 = 0; // exact periodic torus corner (127, 0), analogous to (255, 0) at G=256

  // 1) Ring at (G-1, 0) with a detached concentric diffraction halo above the 10% density threshold
  const hRe = new Float64Array(N), hIm = new Float64Array(N);
  for (let y = 0; y < G; y++) {
    let dy = y - cy0; dy -= G * Math.round(dy / G);
    for (let x = 0; x < G; x++) {
      let dx = x - cx0; dx -= G * Math.round(dx / G);
      const r = Math.hypot(dx, dy);
      const core = Math.exp(-0.5 * ((r - 8) / 2.2) ** 2);
      const halo = 0.42 * Math.exp(-0.5 * ((r - 19) / 1.4) ** 2); // disconnected outer ripple (> sqrt(0.1) amp)
      const amp = core + halo;
      const th = Math.atan2(dy, dx);
      hRe[y * G + x] = amp * Math.cos(th);
      hIm[y * G + x] = amp * Math.sin(th);
    }
  }
  const unmergedHalo = analyzeClouds(hRe, hIm, G, { mergePeriodic: false });
  assert.equal(unmergedHalo.clouds.length, 2, "unmerged control must see core + concentric halo as 2 components");
  const mergedHalo = analyzeDivisor(hRe, hIm, G);
  assert.equal(mergedHalo.terms.length, 1, `concentric halo around (${cx0},0) must merge into 1 ring, got ${mergedHalo.terms.length}`);
  assert.equal(mergedHalo.deg, 1, `merged ring must preserve deg D = +1, got ${mergedHalo.deg}`);
  assert.ok(mergedHalo.totalMass > 0, "analyzeDivisor.totalMass must reflect non-zero totalAtoms");

  // 2) Ring straddling the (G-1, 0) seam pinched azimuthally into two disconnected semicircular arcs
  const sRe = new Float64Array(N), sIm = new Float64Array(N);
  for (let y = 0; y < G; y++) {
    let dy = y - cy0; dy -= G * Math.round(dy / G);
    for (let x = 0; x < G; x++) {
      let dx = x - cx0; dx -= G * Math.round(dx / G);
      const r = Math.hypot(dx, dy);
      const th = Math.atan2(dy, dx);
      // Pinch below the 10% density threshold along horizontal seam (|sin th| < 0.25 -> d=0.0625 < 0.1) creating 2 disconnected arcs across y=0
      const pinch = Math.abs(Math.sin(th)) < 0.25 ? 0.25 : 1;
      const amp = pinch * Math.exp(-0.5 * ((r - 8) / 2.2) ** 2);
      sRe[y * G + x] = amp * Math.cos(th);
      sIm[y * G + x] = amp * Math.sin(th);
    }
  }
  const unmergedPinch = analyzeClouds(sRe, sIm, G, { mergePeriodic: false });
  assert.equal(unmergedPinch.clouds.length, 2, "unmerged control must see pinched seam ring as 2 arcs");
  const mergedPinch = analyzeDivisor(sRe, sIm, G);
  assert.equal(mergedPinch.terms.length, 1, `seam-pinched ring must merge into 1 unified ring, got ${mergedPinch.terms.length}`);
  assert.equal(mergedPinch.deg, 1, `merged seam-pinched ring must recover ℓ = +1, got ${mergedPinch.deg}`);
  let errX = mergedPinch.terms[0].x - cx0; errX -= G * Math.round(errX / G);
  let errY = mergedPinch.terms[0].y - cy0; errY -= G * Math.round(errY / G);
  assert.ok(Math.hypot(errX, errY) <= 1.5, `merged centroid must return to (${cx0},0), got (${mergedPinch.terms[0].x},${mergedPinch.terms[0].y})`);

  // 3) 4-ring Z2×Z2 crystal (with a concentric ripple on the (G-1,0) corner ring) stays 4 distinct rings
  const qRe = new Float64Array(N), qIm = new Float64Array(N);
  const sites = [[cx0, cy0], [(cx0 + G / 2) % G, cy0], [cx0, (cy0 + G / 2) % G], [(cx0 + G / 2) % G, (cy0 + G / 2) % G]];
  for (let si = 0; si < sites.length; si++) {
    const [sx, sy] = sites[si];
    for (let y = 0; y < G; y++) {
      let dy = y - sy; dy -= G * Math.round(dy / G);
      for (let x = 0; x < G; x++) {
        let dx = x - sx; dx -= G * Math.round(dx / G);
        const r = Math.hypot(dx, dy);
        const core = Math.exp(-0.5 * ((r - 8) / 2.2) ** 2);
        const halo = si === 0 ? 0.42 * Math.exp(-0.5 * ((r - 19) / 1.4) ** 2) : 0;
        const amp = core + halo;
        if (amp < 1e-6) continue;
        const th = Math.atan2(dy, dx);
        qRe[y * G + x] += amp * Math.cos(th);
        qIm[y * G + x] += amp * Math.sin(th);
      }
    }
  }
  const qDiv = analyzeDivisor(qRe, qIm, G);
  assert.equal(qDiv.terms.length, 4, `Z2×Z2 crystal with corner halo must report exactly 4 rings, got ${qDiv.terms.length}`);
  assert.equal(qDiv.deg, 4, `Z2×Z2 crystal must report deg D = +4, got ${qDiv.deg}`);
});

test("Act 68: Landau-gauge magnetic Dolbeault Riemann–Roch, Serre duality, Kodaira vanishing & skyscraper cokernel", () => {
  const G = 64, N = G * G;
  assert.equal(COH_PRESETS.length, 8, "COH_PRESETS must expose 8 presets (4 line-bundle + 2 rank-r vector-bundle + 2 χ⁽²⁾ tensor-product)");

  // 1) Analytic Jacobi theta basis for d = +3: dim H^0(E, O(3)) = 3 pairwise orthogonal holomorphic sections
  const basis = [0, 1, 2].map((j) => buildJacobiTheta(G, 3, j));
  for (let i = 0; i < 3; i++) {
    const info = analyzeMagneticBundle(basis[i].re, basis[i].im, G, 3);
    assert.equal(info.deg, 3, `Jacobi theta θ_3,${i} must have exact gauge-covariant degree +3, got ${info.deg}`);
    assert.equal(info.nPlus, 3, `θ_3,${i} must have 3 zeros (nPlus=3), got ${info.nPlus}`);
    assert.equal(info.nMinus, 0, `θ_3,${i} must have 0 antivortices, got ${info.nMinus}`);
    assert.ok(info.h0Err < 0.05, `θ_3,${i} must satisfy Dolbeault H⁰ kernel (h0Err=${info.h0Err})`);
    for (let j = i + 1; j < 3; j++) {
      let re = 0, im = 0;
      for (let q = 0; q < N; q++) {
        re += basis[i].re[q] * basis[j].re[q] + basis[i].im[q] * basis[j].im[q];
        im += basis[i].re[q] * basis[j].im[q] - basis[i].im[q] * basis[j].re[q];
      }
      assert.ok(Math.hypot(re, im) < 1e-6, `θ_3,${i} ⊥ θ_3,${j} must be orthogonal (|<i|j>|=${Math.hypot(re, im)})`);
    }
  }

  // 2) Generic unstructured band-limited noise cooled under H⁰ (sector=0) for d = +3 -> exact holomorphic section + 3 skyscraper zeros
  const noise = buildCohNoiseField(G, 137, { maxK: 8, targetNorm: 1 });
  const h0Pos = coolMagneticDolbeault(noise.re, noise.im, G, 3, { sector: 0, rounds: 60, stages: 16, targetNorm: 1 });
  const aH0Pos = analyzeMagneticBundle(h0Pos.re, h0Pos.im, G, 3);
  assert.ok(aH0Pos.norm > 0.9, `H⁰(E, O(+3)) must survive cooling at targetNorm≈1 (norm=${aH0Pos.norm})`);
  assert.equal(aH0Pos.deg, 3, `Cooled H⁰(E, O(+3)) must lock exact Chern degree +3, got ${aH0Pos.deg}`);
  assert.equal(aH0Pos.nPlus, 3, `Cooled H⁰(E, O(+3)) must have 3 simple zeros, got ${aH0Pos.nPlus}`);
  assert.equal(aH0Pos.nMinus, 0, `Cooled H⁰(E, O(+3)) must have 0 antivortices, got ${aH0Pos.nMinus}`);
  assert.ok(aH0Pos.h0Err < 0.02, `Cooled H⁰(E, O(+3)) must sit in magnetic Dolbeault kernel (h0Err=${aH0Pos.h0Err})`);

  const coker = buildSkyscraperCoker(h0Pos.re, h0Pos.im, G, 3, 28);
  const cokerSpots = extractKernelSpots(coker.re, coker.im, G);
  assert.equal(cokerSpots.length, 3, `Skyscraper cokernel O_D = coker(·s) must pin exactly 3 spots at zeros of s, got ${cokerSpots.length}`);

  // 3) Kodaira vanishing: H¹(E, O(+3)) (sector=1) must decay cleanly to 0
  const h1Pos = coolMagneticDolbeault(noise.re, noise.im, G, 3, { sector: 1, rounds: 60, stages: 16, targetNorm: 1 });
  const aH1Pos = analyzeMagneticBundle(h1Pos.re, h1Pos.im, G, 3);
  assert.ok(aH1Pos.norm < 0.01, `Kodaira vanishing: H¹(E, O(+3)) must vanish (norm=${aH1Pos.norm})`);

  // 4) Serre duality flip d = -3: H⁰(E, O(-3)) vanishes while H¹(E, O(-3)) survives with exact deg -3 (0 +1, 3 -1)
  const h0Neg = coolMagneticDolbeault(noise.re, noise.im, G, -3, { sector: 0, rounds: 60, stages: 16, targetNorm: 1 });
  const aH0Neg = analyzeMagneticBundle(h0Neg.re, h0Neg.im, G, -3);
  assert.ok(aH0Neg.norm < 0.01, `Kodaira vanishing: H⁰(E, O(-3)) must vanish (norm=${aH0Neg.norm})`);

  const h1Neg = coolMagneticDolbeault(noise.re, noise.im, G, -3, { sector: 1, rounds: 60, stages: 16, targetNorm: 1 });
  const aH1Neg = analyzeMagneticBundle(h1Neg.re, h1Neg.im, G, -3);
  assert.ok(aH1Neg.norm > 0.9, `Serre dual H¹(E, O(-3)) must survive cooling (norm=${aH1Neg.norm})`);
  assert.equal(aH1Neg.deg, -3, `Cooled H¹(E, O(-3)) must lock exact Chern degree -3, got ${aH1Neg.deg}`);
  assert.equal(aH1Neg.nPlus, 0, `Cooled H¹(E, O(-3)) must have 0 +1 vortices, got ${aH1Neg.nPlus}`);
  assert.equal(aH1Neg.nMinus, 3, `Cooled H¹(E, O(-3)) must have 3 -1 antivortices, got ${aH1Neg.nMinus}`);
  assert.ok(aH1Neg.h1Err < 0.02, `Cooled H¹(E, O(-3)) must sit in H¹ kernel (h1Err=${aH1Neg.h1Err})`);

  // 5) Flat bundle d = 0: both H⁰ and H¹ survive as uniform constant sections (χ = 1 - 1 = 0), cokernel vanishes
  const h0Zero = coolMagneticDolbeault(noise.re, noise.im, G, 0, { sector: 0, rounds: 60, stages: 16, targetNorm: 1 });
  const h1Zero = coolMagneticDolbeault(noise.re, noise.im, G, 0, { sector: 1, rounds: 60, stages: 16, targetNorm: 1 });
  const aH0Z = analyzeMagneticBundle(h0Zero.re, h0Zero.im, G, 0);
  const aH1Z = analyzeMagneticBundle(h1Zero.re, h1Zero.im, G, 0);
  assert.ok(aH0Z.norm > 0.9 && aH1Z.norm > 0.9, `At d=0 both H⁰ (${aH0Z.norm}) and H¹ (${aH1Z.norm}) must survive`);
  assert.equal(aH0Z.deg, 0);
  assert.equal(aH0Z.nPlus, 0);
  assert.equal(aH0Z.nMinus, 0);
  const cokerZero = buildSkyscraperCoker(h0Zero.re, h0Zero.im, G, 0, 28);
  let cokerZeroNorm = 0;
  for (let q = 0; q < N; q++) cokerZeroNorm += cokerZero.re[q] ** 2 + cokerZero.im[q] ** 2;
  assert.equal(cokerZeroNorm, 0, "Skyscraper cokernel at d=0 must be identically zero");
});

test("Act 68: exact discrete SL(2,Z) Fourier–Mukai algebra S⁴ = I, T·T⁻¹ = I, (ST)³ = i·P_inv", () => {
  const G = 32, N = G * G;
  // Asymmetric test field: skyscraper O_p at (7, 11) + small generic perturbation so P_inv != I
  const sky = buildSkyscraperField(G, 7, 11, 0);
  const pert = buildCohNoiseField(G, 42, { maxK: 6, targetNorm: 0.35 });
  const psiRe = new Float64Array(N), psiIm = new Float64Array(N);
  let norm0Sq = 0;
  for (let q = 0; q < N; q++) {
    psiRe[q] = sky.re[q] + pert.re[q];
    psiIm[q] = sky.im[q] + pert.im[q];
    norm0Sq += psiRe[q] ** 2 + psiIm[q] ** 2;
  }
  const relDiff = (a, b) => {
    let d = 0, n = 0;
    for (let q = 0; q < N; q++) {
      d += (a.re[q] - b.re[q]) ** 2 + (a.im[q] - b.im[q]) ** 2;
      n += b.re[q] ** 2 + b.im[q] ** 2;
    }
    return Math.sqrt(d / Math.max(1e-30, n));
  };

  // 1) Unitarity and order-4 relation S^4 = I
  const s1 = applyMukaiS(psiRe, psiIm, G);
  let norm1Sq = 0;
  for (let q = 0; q < N; q++) norm1Sq += s1.re[q] ** 2 + s1.im[q] ** 2;
  assert.ok(Math.abs(Math.sqrt(norm1Sq) - Math.sqrt(norm0Sq)) < 1e-12, "Mukai S must preserve L² norm to machine precision");
  const s2 = applyMukaiS(s1.re, s1.im, G);
  const s3 = applyMukaiS(s2.re, s2.im, G);
  const s4 = applyMukaiS(s3.re, s3.im, G);
  assert.ok(relDiff(s4, { re: psiRe, im: psiIm }) < 1e-12, `S⁴ must equal I (err=${relDiff(s4, { re: psiRe, im: psiIm })})`);

  // 2) T · T⁻¹ = I
  const t1 = applyMukaiT(psiRe, psiIm, G, +1);
  const t0 = applyMukaiT(t1.re, t1.im, G, -1);
  assert.ok(relDiff(t0, { re: psiRe, im: psiIm }) < 1e-12, `T⁻¹·T must equal I (err=${relDiff(t0, { re: psiRe, im: psiIm })})`);

  // 3) Exact discrete modular relation: (S·T)³ ψ(x, y) = i · ψ((-x) mod G, (-y) mod G)
  let cur = { re: psiRe, im: psiIm };
  for (let k = 0; k < 3; k++) {
    const t = applyMukaiT(cur.re, cur.im, G, +1);
    cur = applyMukaiS(t.re, t.im, G);
  }
  const expected = { re: new Float64Array(N), im: new Float64Array(N) };
  for (let y = 0; y < G; y++) {
    const iy = (G - y) % G;
    for (let x = 0; x < G; x++) {
      const ix = (G - x) % G;
      const src = iy * G + ix;
      // i * (re + i im) = (-im) + i (re)
      expected.re[y * G + x] = -psiIm[src];
      expected.im[y * G + x] = psiRe[src];
    }
  }
  const st3Err = relDiff(cur, expected);
  assert.ok(st3Err < 1e-12, `Discrete modular identity (ST)³ = i·P_inv must hold to machine precision (err=${st3Err})`);

  // 4) Exact Chern-vector SL(2,Z) orbits
  let v = { r: 0, d: 1 };
  v = mukaiChernStep(v.r, v.d, "opS"); assert.deepEqual(v, { r: 1, d: 0 });
  v = mukaiChernStep(v.r, v.d, "opS"); assert.deepEqual(v, { r: 0, d: -1 });
  v = mukaiChernStep(v.r, v.d, "opS"); assert.deepEqual(v, { r: -1, d: 0 });
  v = mukaiChernStep(v.r, v.d, "opS"); assert.deepEqual(v, { r: 0, d: 1 });
  assert.deepEqual(mukaiChernStep(1, 0, "opT"), { r: 1, d: 1 });
  assert.deepEqual(mukaiChernStep(2, -3, "opST3"), { r: -2, d: 3 });
});

test("Act 67 hardening: genuinely non-abelian D₃ ≅ S₃ = Z₃ ⋊ Z₂ algebra, live commutator & 6-ring chiral PDE", () => {
  const G = 128;
  const r = buildBdgKernel(G, { plus: [[1 / 3, 0]], minus: [] });
  const s = buildBdgKernel(G, { plus: [], minus: [[0, 0.5]] });
  const r2 = composeBdgKernels(r, r, G);
  const r3 = composeBdgKernels(r2, r, G);
  const s2 = composeBdgKernels(s, s, G);
  const rs = composeBdgKernels(r, s, G);
  const sr = composeBdgKernels(s, r, G);
  const srs = composeBdgKernels(s, rs, G);

  const l2Diff = (a, b) => {
    let d = 0, n = 0;
    for (let q = 0; q < G * G; q++) {
      d += (a.pRe[q] - b.pRe[q]) ** 2 + (a.pIm[q] - b.pIm[q]) ** 2 + (a.mRe[q] - b.mRe[q]) ** 2 + (a.mIm[q] - b.mIm[q]) ** 2;
      n += b.pRe[q] ** 2 + b.pIm[q] ** 2 + b.mRe[q] ** 2 + b.mIm[q] ** 2;
    }
    return Math.sqrt(d / Math.max(1e-30, n));
  };
  const I = buildBdgKernel(G, { plus: [[0, 0]], minus: [] });

  // Exact D₃ presentation: r³ = I, s² = I, s·r·s = r² = r⁻¹, and r·s ≠ s·r!
  assert.ok(l2Diff(r3, I) < 0.05, `r³ must equal I (err=${l2Diff(r3, I)})`);
  assert.ok(l2Diff(s2, I) < 0.05, `s² must equal I (err=${l2Diff(s2, I)})`);
  assert.ok(l2Diff(srs, r2) < 0.05, `Dihedral relation s·r·s = r² must hold (err=${l2Diff(srs, r2)})`);
  const commErr = l2Diff(rs, sr);
  assert.ok(commErr > 1.3 && commErr < 1.5, `r∘s and s∘r must be orthogonal non-commuting operators (||rs-sr||/||sr||≈√2, got ${commErr})`);

  // Field-measured commutator norm: abelian DIPOLE_x/y -> 0 vs non-abelian D₃ -> √2 ≈ 1.414
  const d3Kern = buildBdgKernel(G, { preset: 5 });
  const cmD3 = measureBdgCommutator(d3Kern.pRe, d3Kern.pIm, d3Kern.mRe, d3Kern.mIm, G);
  assert.equal(cmD3.active, true);
  assert.equal(cmD3.nonAbelian, true);
  assert.ok(Math.abs(cmD3.norm - Math.SQRT2) < 0.05, `D₃ commutator norm must be ≈√2 (1.414), got ${cmD3.norm}`);

  const dipX = buildBdgKernel(G, { preset: 3 });
  const cmAb = measureBdgCommutator(dipX.pRe, dipX.pIm, dipX.mRe, dipX.mIm, G);
  assert.equal(cmAb.nonAbelian, false, `Abelian DIPOLE_x must report nonAbelian=false (norm=${cmAb.norm})`);
  assert.ok(cmAb.norm < 1e-6, `Abelian DIPOLE_x commutator norm must vanish, got ${cmAb.norm}`);

  // Full PDE relaxation of Preset 5 (D₃ ≅ S₃) at live grid scale G=256 (85.3-cell ring spacing > 7σ):
  // 1 seed ring -> 6-ring chiral dihedral crystal (+3 −3, deg 0)
  const G256 = 256;
  const seed = relaxVortexRing({ G: G256, alpha: 0.03, Ul: 0.12, Unl: 0.68, sigma: 12, N0: 1500, ell: 1, maxIter: 180 });
  const rD3 = runAlgCalcLab({ G: G256, preset: 5, seedRing: seed, sigma: 12, N0: 1500, nCap: 9800, T: 140 });
  assert.equal(rD3.divisor.terms.length, 6, `D₃ ≅ S₃ preset must crystallize 6 rings, got ${rD3.divisor.terms.length}`);
  assert.equal(rD3.divisor.plus, 3, `D₃ must have 3 holomorphic +1 rings, got ${rD3.divisor.plus}`);
  assert.equal(rD3.divisor.minus, 3, `D₃ must have 3 mirror -1 rings, got ${rD3.divisor.minus}`);
  assert.equal(rD3.divisor.deg, 0, `D₃ chiral crystal must have total deg D = 0, got ${rD3.divisor.deg}`);
});

test("Act 68 hardening: multi-seed Abel–Jacobi zero-sum theorem & field-measured discrete Weil invariants", () => {
  const G = 64;

  // 1) Abel–Jacobi theorem: across independent random seeds, the zeros move freely across E = T²
  //    but their weighted sum Σ w_k z_k mod G stays rigidly locked to (d/2, d/2)·G!
  const seeds = [137, 521, 997];
  const zeroCoords = [];
  for (const sd of seeds) {
    const ns = buildCohNoiseField(G, sd, { maxK: 8, targetNorm: 1 });
    const h0 = coolMagneticDolbeault(ns.re, ns.im, G, 3, { sector: 0, rounds: 60, stages: 16, targetNorm: 1 });
    const an = analyzeMagneticBundle(h0.re, h0.im, G, 3);
    assert.equal(an.deg, 3, `seed ${sd}: must cool to deg +3`);
    assert.ok(an.abelJacobi, `seed ${sd}: must report abelJacobi invariant`);
    assert.equal(an.abelJacobi.targetX, G / 2);
    assert.equal(an.abelJacobi.targetY, G / 2);
    assert.ok(an.abelJacobi.err < 0.25, `seed ${sd} (d=+3): Abel–Jacobi zero-sum must lock to (${G / 2},${G / 2}) within 0.25 cells, got [${an.abelJacobi.x},${an.abelJacobi.y}] (err=${an.abelJacobi.err})`);
    zeroCoords.push(an.zeros.map((z) => `${z.x},${z.y}`).join("|"));
  }
  assert.notEqual(zeroCoords[0], zeroCoords[1], "Independent seeds must produce distinct zero configurations");

  // Also check Serre dual d = -3 (target (G/2, G/2)) and even degree d = +2 (target (0, 0))
  const nsB = buildCohNoiseField(G, 313, { maxK: 8, targetNorm: 1 });
  const h1Neg = coolMagneticDolbeault(nsB.re, nsB.im, G, -3, { sector: 1, rounds: 60, stages: 16, targetNorm: 1 });
  const anNeg = analyzeMagneticBundle(h1Neg.re, h1Neg.im, G, -3);
  assert.equal(anNeg.deg, -3);
  assert.ok(anNeg.abelJacobi && anNeg.abelJacobi.err < 0.25, `d=-3 Serre dual Abel–Jacobi err=${anNeg.abelJacobi?.err}`);

  const h0Even = coolMagneticDolbeault(nsB.re, nsB.im, G, 2, { sector: 0, rounds: 60, stages: 16, targetNorm: 1 });
  const anEven = analyzeMagneticBundle(h0Even.re, h0Even.im, G, 2);
  assert.equal(anEven.deg, 2);
  assert.equal(anEven.abelJacobi.targetX, 0);
  assert.equal(anEven.abelJacobi.targetY, 0);
  assert.ok(anEven.abelJacobi.err < 0.25, `d=+2 even-degree Abel–Jacobi must lock to (0,0), got [${anEven.abelJacobi.x},${anEven.abelJacobi.y}] (err=${anEven.abelJacobi.err})`);

  // 2) Field-measured discrete Weil invariants (zero tracked label bookkeeping):
  //    - Smooth Gaussian skyscraper O_p has locK >> locX (Heisenberg dual ratio locK/locX > 10)
  //    - Exact Kronecker delta O_p (sigma=0) has locX = 1/G² and locK = 1.000 exactly
  //    - S swaps locX <-> locK identically and produces flat character P_p with Weil chirp q ≈ 0
  //    - T^k shifts the measured Weil chirp exponent q by exactly +k (coh > 0.98)
  const sky = buildSkyscraperField(G, 5, 7, 1.5);
  const wSky = measureWeilInvariants(sky.re, sky.im, G);
  assert.ok(wSky.locX < 0.02 && wSky.locK > 10 * wSky.locX, `Skyscraper O_p must satisfy locK >> locX (locX=${wSky.locX}, locK=${wSky.locK})`);
  assert.equal(wSky.kind, "skyscraper O_p (r≈0)");

  const deltaSky = buildSkyscraperField(G, 5, 7, 0);
  const wDelta = measureWeilInvariants(deltaSky.re, deltaSky.im, G);
  assert.ok(Math.abs(wDelta.locK - 1) < 1e-3 && wDelta.locX < 0.001, `Exact delta skyscraper must have locK=1, locX=1/G² (got locX=${wDelta.locX}, locK=${wDelta.locK})`);
  const deltaFlat = applyMukaiS(deltaSky.re, deltaSky.im, G);
  const wDeltaFlat = measureWeilInvariants(deltaFlat.re, deltaFlat.im, G);
  assert.ok(Math.abs(wDeltaFlat.locX - 1) < 1e-3 && wDeltaFlat.chirpCoh > 0.999 && Math.abs(wDeltaFlat.chirpQ) < 1e-3, `S(δ_p) must be exact flat character P_p (locX=${wDeltaFlat.locX}, q=${wDeltaFlat.chirpQ}, coh=${wDeltaFlat.chirpCoh})`);

  const flat = applyMukaiS(sky.re, sky.im, G);
  const wFlat = measureWeilInvariants(flat.re, flat.im, G);
  assert.ok(Math.abs(wFlat.locX - wSky.locK) < 1e-3, `Mukai S must swap locX <-> locK (locX=${wFlat.locX} vs prev locK=${wSky.locK})`);
  assert.ok(Math.abs(wFlat.locK - wSky.locX) < 1e-3, `Mukai S must swap locK <-> locX (locK=${wFlat.locK} vs prev locX=${wSky.locX})`);
  assert.ok(wFlat.chirpCoh > 0.99 && Math.abs(wFlat.chirpQ) < 0.05, `Flat bundle P_p must measure chirpQ≈0 (q=${wFlat.chirpQ}, coh=${wFlat.chirpCoh})`);
  assert.equal(wFlat.kind, "flat bundle P_p (q≈0)");

  const t1 = applyMukaiT(flat.re, flat.im, G, 1);
  const wT1 = measureWeilInvariants(t1.re, t1.im, G);
  assert.ok(wT1.chirpCoh > 0.98 && Math.abs(wT1.chirpQ - 1) < 0.05, `T(P_p) must measure Weil chirp q=+1.00 (got q=${wT1.chirpQ}, coh=${wT1.chirpCoh})`);

  const t2 = applyMukaiT(t1.re, t1.im, G, 1);
  const wT2 = measureWeilInvariants(t2.re, t2.im, G);
  assert.ok(wT2.chirpCoh > 0.98 && Math.abs(wT2.chirpQ - 2) < 0.05, `T²(P_p) must measure Weil chirp q=+2.00 (got q=${wT2.chirpQ}, coh=${wT2.chirpCoh})`);

  const tBack = applyMukaiT(t2.re, t2.im, G, -1);
  const wBack = measureWeilInvariants(tBack.re, tBack.im, G);
  assert.ok(Math.abs(wBack.chirpQ - 1) < 0.05, `T⁻¹·T²(P_p) must return measured chirp q=+1.00 (got q=${wBack.chirpQ})`);
});

test("Act 68 Step 4: multi-slot U(r) vector bundles E(r,d), bundle tensoring T=⊗O(1), rank-changing Mukai S & closed 6-step (ST)³ orbits", () => {
  const G = 64, N = G * G;

  // 1) Presets 4 & 5 expose Mode 3 multi-slot vector bundles E(2,+1) and E(3,-1)
  assert.equal(COH_PRESETS[4].key, "vb_e21");
  assert.equal(COH_PRESETS[4].mode, 3);
  assert.equal(COH_PRESETS[4].r, 2);
  assert.equal(COH_PRESETS[4].d, 1);
  assert.equal(COH_PRESETS[5].key, "vb_e3m1");
  assert.equal(COH_PRESETS[5].mode, 3);
  assert.equal(COH_PRESETS[5].r, 3);
  assert.equal(COH_PRESETS[5].d, -1);

  const makeNoiseSlots = (r, seedBase) => {
    const slots = [];
    for (let a = 0; a < r; a++) {
      slots.push(buildCohNoiseField(G, seedBase + 97 * a, { maxK: 4, targetNorm: 1 / Math.sqrt(r) }));
    }
    return slots;
  };
  const projOverlap = (A, B) => {
    assert.equal(A.length, B.length);
    let rRe = 0, rIm = 0, nA = 0, nB = 0;
    for (let a = 0; a < A.length; a++) {
      const aR = A[a].re, aI = A[a].im, bR = B[a].re, bI = B[a].im;
      for (let q = 0; q < N; q++) {
        rRe += aR[q] * bR[q] + aI[q] * bI[q];
        rIm += aR[q] * bI[q] - aI[q] * bR[q];
        nA += aR[q] * aR[q] + aI[q] * aI[q];
        nB += bR[q] * bR[q] + bI[q] * bI[q];
      }
    }
    return Math.hypot(rRe, rIm) / Math.sqrt(Math.max(1e-30, nA * nB));
  };

  // 2) Exact U(r) 't Hooft Dolbeault cooling from pure random noise across E(2,+1), E(2,-1), E(3,+1), E(3,-1), E(3,+2)
  const cases = [
    { r: 2, d: 1, seed: 101 },
    { r: 2, d: -1, seed: 211 },
    { r: 3, d: 1, seed: 307 },
    { r: 3, d: -1, seed: 409 },
    { r: 3, d: 2, seed: 503 },
  ];
  const cooledMap = new Map();
  for (const { r, d, seed } of cases) {
    const ns = makeNoiseSlots(r, seed);
    const liveSec = d >= 0 ? 0 : 1;
    const deadSec = 1 - liveSec;
    const rds = (r === 3 && Math.abs(d) === 1) ? 130 : 90;
    const cooled = coolRankDolbeault(ns, G, r, d, { sector: liveSec, rounds: rds, stages: 24, targetNorm: 1.0 });
    const an = analyzeRankBundle(cooled, G, r, d);
    assert.ok(an.norm > 0.9, `E(${r},${d}) live sector must survive cooling (norm=${an.norm})`);
    assert.equal(an.activeSlots, r, `E(${r},${d}) must occupy all ${r} fiber slots, got ${an.activeSlots}`);
    const minEffRank = r === 2 ? 1.85 : 1.35;
    assert.ok(an.effRank > minEffRank, `E(${r},${d}) must span multi-slot rank-${r} fiber (effRank=${an.effRank}, min=${minEffRank})`);
    assert.equal(an.deg, d, `E(${r},${d}) gauge-covariant Chern–Weil degree must equal ${d}, got ${an.deg}`);
    const err = d > 0 ? an.h0Err : an.h1Err;
    assert.ok(err < 0.01, `E(${r},${d}) Dolbeault residual must be < 0.01, got ${err}`);

    // Kodaira vanishing in the opposite cohomology sector
    const vanished = coolRankDolbeault(ns, G, r, d, { sector: deadSec, rounds: rds, stages: 24, targetNorm: 1.0 });
    const anDead = analyzeRankBundle(vanished, G, r, d);
    assert.ok(anDead.norm < 0.01, `Kodaira vanishing for E(${r},${d}) opposite sector must decay to 0 (norm=${anDead.norm})`);

    // When |d| = 1, dim H = 1 so noise-cooled section must match analytic buildRankTheta up to global phase
    if (Math.abs(d) === 1) {
      const th = buildRankTheta(G, r, d, 0);
      const ov = projOverlap(cooled, th);
      assert.ok(ov > 0.999, `1D cohomology E(${r},${d}) from noise must match analytic theta basis (|<Ψ|θ>|=${ov})`);
    }
    cooledMap.set(`${r},${d}`, cooled);
  }

  // 3) Exact bundle tensoring T = ⊗ O_E(+1) on noise-cooled E(2,+1) -> E(2,+3) WITHOUT any cooling!
  const e21 = cooledMap.get("2,1");
  const e23Raw = applyRankTensorO1(e21, G, +1, 1.0);
  const an23Raw = analyzeRankBundle(e23Raw, G, 2, 3);
  assert.equal(an23Raw.deg, 3, `T(E(2,+1)) must immediately measure deg=+3 without cooling, got ${an23Raw.deg}`);
  assert.equal(an23Raw.activeSlots, 2, `T(E(2,+1)) must preserve rank r=2, got ${an23Raw.activeSlots}`);
  assert.ok(an23Raw.effRank > 1.85, `T(E(2,+1)) must preserve balanced fiber rank (effRank=${an23Raw.effRank})`);
  assert.ok(an23Raw.h0Err < 0.01, `T(E(2,+1)) must be immediately holomorphic (h0Err=${an23Raw.h0Err})`);

  // T⁻¹ followed by Dolbeault projection returns E(2,+1) with exact deg +1 and overlap > 0.999
  const e21BackRaw = applyRankTensorO1(e23Raw, G, -1, 1.0);
  const e21Back = coolRankDolbeault(e21BackRaw, G, 2, 1, { sector: 0, rounds: 12, stages: 16, targetNorm: 1.0 });
  const an21Back = analyzeRankBundle(e21Back, G, 2, 1);
  assert.equal(an21Back.deg, 1, `T⁻¹·T(E(2,+1)) must return deg=+1, got ${an21Back.deg}`);
  assert.ok(projOverlap(e21, e21Back) > 0.999, `T⁻¹·T(E(2,+1)) must recover original section (ov=${projOverlap(e21, e21Back)})`);

  // 4) Exact rank-changing Fourier–Mukai duality S: E(r,d) -> E(|d|, -sgn(d)·r) on noise-cooled fields
  const e13 = coolRankDolbeault(makeNoiseSlots(1, 701), G, 1, 3, { sector: 0, rounds: 80, stages: 16, targetNorm: 1.0 });
  const mukaiPairs = [
    { name: "E(1,+3) -> E(3,-1)", src: e13, r: 1, d: 3, expR: 3, expD: -1 },
    { name: "E(2,+1) -> E(1,-2)", src: e21, r: 2, d: 1, expR: 1, expD: -2 },
    { name: "E(2,+3) -> E(3,-2)", src: e23Raw, r: 2, d: 3, expR: 3, expD: -2 },
    { name: "E(3,-1) -> E(1,+3)", src: cooledMap.get("3,-1"), r: 3, d: -1, expR: 1, expD: 3 },
  ];
  for (const mp of mukaiPairs) {
    const out = applyRankMukaiS(mp.src, G, mp.r, mp.d, { targetNorm: 1.0 });
    assert.equal(out.r, mp.expR, `${mp.name}: expected rank ${mp.expR}, got ${out.r}`);
    assert.equal(out.d, mp.expD, `${mp.name}: expected deg ${mp.expD}, got ${out.d}`);
    const anRaw = analyzeRankBundle(out.slots, G, out.r, out.d);
    assert.equal(anRaw.deg, mp.expD, `${mp.name}: immediate measured deg must be ${mp.expD}, got ${anRaw.deg}`);
    assert.equal(anRaw.activeSlots, mp.expR, `${mp.name}: activeSlots must be ${mp.expR}, got ${anRaw.activeSlots}`);
    // Measure raw (un-cooled) projective fidelity into the exact analytic target cohomology subspace H(E(expR, expD))
    let subProj2 = 0;
    const dimTgt = Math.abs(mp.expD);
    for (let m = 0; m < dimTgt; m++) {
      const bm = buildRankTheta(G, mp.expR, mp.expD, m);
      const ovM = projOverlap(out.slots, bm);
      subProj2 += ovM * ovM;
    }
    const rawFid = Math.sqrt(Math.min(1, subProj2));
    assert.ok(rawFid > 0.999, `${mp.name}: raw un-cooled Mukai S must land inside exact target cohomology subspace (fid=${rawFid})`);
    const polished = coolRankDolbeault(out.slots, G, out.r, out.d, { sector: mp.expD >= 0 ? 0 : 1, rounds: 8, stages: 24, targetNorm: 1.0 });
    const anPol = analyzeRankBundle(polished, G, out.r, out.d);
    const polErr = mp.expD > 0 ? anPol.h0Err : anPol.h1Err;
    assert.ok(polErr < 0.01, `${mp.name}: polished residual must drop < 0.01, got ${polErr}`);
  }

  // 5) Full closed 6-step (S·T)³ modular orbits from random-noise-cooled E(2,+1) AND E(3,-1)
  const orbits = [
    {
      name: "Orbit A: E(2,+1)",
      init: e21,
      r0: 2,
      d0: 1,
      expected: [
        [2, 3], [3, -2], [3, 1], [1, -3], [1, -2], [2, 1],
      ],
    },
    {
      name: "Orbit B: E(3,-1)",
      init: cooledMap.get("3,-1"),
      r0: 3,
      d0: -1,
      expected: [
        [3, 2], [2, -3], [2, -1], [1, 2], [1, 3], [3, -1],
      ],
    },
  ];
  for (const orb of orbits) {
    let cur = orb.init.map((s) => ({ re: Float64Array.from(s.re), im: Float64Array.from(s.im) }));
    let r = orb.r0, d = orb.d0;
    for (let step = 0; step < 6; step++) {
      const prevD = d;
      if (step % 2 === 0) {
        // T: (r, d) -> (r, d + r)
        cur = applyRankTensorO1(cur, G, +1, 1.0);
        d = d + r;
      } else {
        // S: (r, d) -> (|d|, -sgn(d)*r)
        const sRes = applyRankMukaiS(cur, G, r, d, { targetNorm: 1.0 });
        cur = sRes.slots;
        r = sRes.r;
        d = sRes.d;
      }
      // When T = ⊗O(+1) acts on an anti-holomorphic H¹ section (prevD < 0), project out excited Landau levels
      const mixed = (step % 2 === 0) && (prevD < 0);
      cur = coolRankDolbeault(cur, G, r, d, { sector: d >= 0 ? 0 : 1, rounds: mixed ? 60 : 8, stages: 24, targetNorm: 1.0 });
      const [er, ed] = orb.expected[step];
      assert.equal(r, er, `${orb.name} step ${step + 1}: rank mismatch (${r} vs ${er})`);
      assert.equal(d, ed, `${orb.name} step ${step + 1}: degree mismatch (${d} vs ${ed})`);
      const an = analyzeRankBundle(cur, G, r, d);
      assert.equal(an.activeSlots, er, `${orb.name} step ${step + 1}: measured activeSlots must be ${er}, got ${an.activeSlots}`);
      assert.equal(an.deg, ed, `${orb.name} step ${step + 1}: measured deg must be ${ed}, got ${an.deg}`);
      const resErr = ed > 0 ? an.h0Err : an.h1Err;
      assert.ok(resErr < 0.02, `${orb.name} step ${step + 1}: Dolbeault residual too high (${resErr})`);
    }
    const fid = projOverlap(orb.init, cur);
    assert.ok(fid > 0.99, `${orb.name}: closed 6-step (ST)³ projective fidelity |<Ψ₀|Ψ₆>| must exceed 0.99, got ${fid}`);
  }
});

test("Act 68 Step 1 (Pic⁰(E) Haldane–Rezayi twist): Hermiticity, exact twisted Abel–Jacobi zero-sum law, H⁰(P_θ)=0 vanishing, and rank-2 twisted bundle", () => {
  const G = 64, N = G * G;

  // 1) Twisted Landau-gauge magnetic Laplacian H_mag(d; θx, θy) must be Hermitian to machine precision
  const fA = buildCohNoiseField(G, 123, { maxK: 6, targetNorm: 1.0 });
  const fB = buildCohNoiseField(G, 456, { maxK: 6, targetNorm: 1.0 });
  for (const [d, tx, ty] of [[2, Math.PI / 3, 1.25 * Math.PI], [-3, 0.75 * Math.PI, 0.5 * Math.PI], [0, Math.PI / 2, Math.PI / 4]]) {
    const hA = applyMagLaplacian(fA.re, fA.im, G, d, tx, ty);
    const hB = applyMagLaplacian(fB.re, fB.im, G, d, tx, ty);
    let lRe = 0, lIm = 0, rRe = 0, rIm = 0;
    for (let q = 0; q < N; q++) {
      lRe += fB.re[q] * hA.re[q] + fB.im[q] * hA.im[q];
      lIm += fB.re[q] * hA.im[q] - fB.im[q] * hA.re[q];
      rRe += hB.re[q] * fA.re[q] + hB.im[q] * fA.im[q];
      rIm += hB.re[q] * fA.im[q] - hB.im[q] * fA.re[q];
    }
    const hermErr = Math.hypot(lRe - rRe, lIm - rIm);
    assert.ok(hermErr < 1e-11, `H_mag(d=${d}, tx=${tx}, ty=${ty}) must be Hermitian (err=${hermErr})`);
  }

  // 2) Exact Haldane–Rezayi twisted Abel–Jacobi law across d ∈ {+1, +2, +3, -2} and multiple (θx, θy) twists
  const twistCases = [
    { d: 1, tx: Math.PI / 2, ty: Math.PI / 4, seed: 31 },
    { d: 2, tx: 0.75 * Math.PI, ty: 1.25 * Math.PI, seed: 53 },
    { d: 3, tx: Math.PI / 4, ty: 1.5 * Math.PI, seed: 79 },
    { d: -2, tx: 0.5 * Math.PI, ty: 0.75 * Math.PI, seed: 97 },
  ];
  for (const { d, tx, ty, seed } of twistCases) {
    const ns = buildCohNoiseField(G, seed, { maxK: 8, targetNorm: 1.0 });
    const sec = d < 0 ? 1 : 0;
    const cooled = coolMagneticDolbeault(ns.re, ns.im, G, d, { sector: sec, rounds: 75, stages: 20, targetNorm: 1.0, tx, ty });
    const an = analyzeMagneticBundle(cooled.re, cooled.im, G, d, tx, ty);
    assert.equal(an.deg, d, `Twisted O(${d}; θ) must converge to exact Chern degree ${d}, got ${an.deg}`);
    const dolbErr = d > 0 ? an.h0Err : an.h1Err;
    assert.ok(dolbErr < 0.01, `Twisted O(${d}; θ) Dolbeault residual must be < 0.01, got ${dolbErr}`);
    assert.ok(an.nLL < 0.01, `Twisted O(${d}; θ) must sit cleanly in LLL (nLL=${an.nLL})`);
    assert.ok(an.abelJacobi, `Twisted O(${d}; θ) must report Abel–Jacobi zero sum`);
    assert.ok(an.abelJacobi.err < 0.05, `Haldane–Rezayi zero-sum law for d=${d}, θ=(${tx},${ty}) must hold to < 0.05 cells, got ${an.abelJacobi.err}`);
  }

  // 3) Honest degree-0 twisted flat bundle vanishing: H⁰(E, P_θ) = 0 for θ ≢ (0, 0) (mod 2π)
  const ns0 = buildCohNoiseField(G, 199, { maxK: 8, targetNorm: 1.0 });
  const flatUntwisted = coolMagneticDolbeault(ns0.re, ns0.im, G, 0, { sector: 0, rounds: 60, stages: 16, targetNorm: 1.0, tx: 0, ty: 0 });
  const anFlat0 = analyzeMagneticBundle(flatUntwisted.re, flatUntwisted.im, G, 0, 0, 0);
  assert.ok(anFlat0.norm > 0.9, `Untwisted O_E (d=0, θ=0) must retain constant section (norm=${anFlat0.norm})`);
  const flatTwisted = coolMagneticDolbeault(ns0.re, ns0.im, G, 0, { sector: 0, rounds: 90, stages: 20, targetNorm: 1.0, tx: Math.PI / 2, ty: 0 });
  const anFlatTw = analyzeMagneticBundle(flatTwisted.re, flatTwisted.im, G, 0, Math.PI / 2, 0);
  assert.ok(anFlatTw.norm < 0.02, `Twisted flat bundle P_θ (d=0, θx=π/2) must vanish honestly (norm=${anFlatTw.norm})`);

  // 4) Rank-2 twisted U(2) vector bundle E(2, +1; θx, θy) cooling
  const rSlots = [
    buildCohNoiseField(G, 311, { maxK: 4, targetNorm: 1 / Math.SQRT2 }),
    buildCohNoiseField(G, 317, { maxK: 4, targetNorm: 1 / Math.SQRT2 }),
  ];
  const rTw = coolRankDolbeault(rSlots, G, 2, 1, { sector: 0, rounds: 100, stages: 24, targetNorm: 1.0, tx: Math.PI / 4, ty: Math.PI / 2 });
  const anRTw = analyzeRankBundle(rTw, G, 2, 1, Math.PI / 4, Math.PI / 2);
  assert.equal(anRTw.deg, 1, `Twisted U(2) bundle E(2,+1;θ) must measure deg=+1, got ${anRTw.deg}`);
  assert.equal(anRTw.activeSlots, 2, `Twisted U(2) bundle must occupy both fiber slots`);
  assert.ok(anRTw.h0Err < 0.05, `Twisted U(2) bundle Dolbeault residual must be < 0.05, got ${anRTw.h0Err}`);
});

test("Act 68 Step 2 (Native χ⁽²⁾ tensor product & Π_LLL projection): holomorphic LLL closure, conjugate LL excitation/annihilation, and GPU/UI wiring", () => {
  const G = 64;

  // 1) Presets 6 & 7 expose Mode 4 χ⁽²⁾ holomorphic and conjugate tensor products
  assert.equal(COH_PRESETS[6].key, "chi2_tensor");
  assert.equal(COH_PRESETS[6].mode, 4);
  assert.equal(COH_PRESETS[6].d, 2);
  assert.equal(COH_PRESETS[6].d2, 1);
  assert.equal(COH_PRESETS[6].conj, 0);
  assert.equal(COH_PRESETS[7].key, "chi2_conj");
  assert.equal(COH_PRESETS[7].mode, 4);
  assert.equal(COH_PRESETS[7].conj, 1);

  // Prepare generic cooled sections ψ₁ ∈ H⁰(O(+2; θ)) and ψ₂ ∈ H⁰(O(+1; 0))
  const tx1 = Math.PI / 2, ty1 = Math.PI / 4;
  const s1Raw = buildCohNoiseField(G, 601, { maxK: 8, targetNorm: 1.0 });
  const s2Raw = buildCohNoiseField(G, 607, { maxK: 8, targetNorm: 1.0 });
  const psi1 = coolMagneticDolbeault(s1Raw.re, s1Raw.im, G, 2, { sector: 0, rounds: 75, stages: 20, targetNorm: 1.0, tx: tx1, ty: ty1 });
  const psi2 = coolMagneticDolbeault(s2Raw.re, s2Raw.im, G, 1, { sector: 0, rounds: 75, stages: 20, targetNorm: 1.0, tx: 0, ty: 0 });

  // 2) Holomorphic χ⁽²⁾ product ψ₁ · ψ₂ ∈ H⁰(O(+3; θ)) is IMMEDIATELY in LLL with ZERO cooling!
  const holo = chi2TensorProduct(psi1.re, psi1.im, psi2.re, psi2.im, G, { conj: false, targetNorm: 1.0 });
  const anHolo = analyzeChi2Product(psi1.re, psi1.im, psi2.re, psi2.im, holo.re, holo.im, G, 2, 1, { conj: false, tx1, ty1, tx2: 0, ty2: 0 });
  assert.equal(anHolo.out.deg, 3, `Holomorphic χ⁽²⁾ O(+2)⊗O(+1) must have exact deg=+3, got ${anHolo.out.deg}`);
  assert.equal(anHolo.out.nPlus, 3);
  assert.equal(anHolo.out.nMinus, 0);
  assert.ok(anHolo.out.nLL < 0.01, `Holomorphic χ⁽²⁾ product must sit in LLL with zero cooling (nLL=${anHolo.out.nLL})`);
  assert.ok(anHolo.out.h0Err < 0.02, `Holomorphic χ⁽²⁾ product must satisfy ∂̄_A(ψ₁ψ₂)=0 (h0Err=${anHolo.out.h0Err})`);
  assert.ok(anHolo.ajAddErr !== null && anHolo.ajAddErr < 0.05, `Holomorphic χ⁽²⁾ Abel–Jacobi additivity Σz(ψ₁ψ₂) ≡ Σz(ψ₁)+Σz(ψ₂) must hold (err=${anHolo.ajAddErr})`);

  // 3) Conjugate χ⁽²⁾ product ψ₁ · ψ̄₂ lies in O(+1; θ) with excited higher Landau levels (d₁ vortices + d₂ antivortices)
  const conjRaw = chi2TensorProduct(psi1.re, psi1.im, psi2.re, psi2.im, G, { conj: true, targetNorm: 1.0 });
  const anConjRaw = analyzeChi2Product(psi1.re, psi1.im, psi2.re, psi2.im, conjRaw.re, conjRaw.im, G, 2, 1, { conj: true, tx1, ty1, tx2: 0, ty2: 0 });
  assert.equal(anConjRaw.out.deg, 1, `Raw conjugate χ⁽²⁾ O(+2)⊗O(-1) must have net deg=+1, got ${anConjRaw.out.deg}`);
  assert.equal(anConjRaw.out.nPlus, 2, `Raw ψ₁·ψ̄₂ must carry d₁=2 vortices before Π_LLL, got ${anConjRaw.out.nPlus}`);
  assert.equal(anConjRaw.out.nMinus, 1, `Raw ψ₁·ψ̄₂ must carry d₂=1 antivortex before Π_LLL, got ${anConjRaw.out.nMinus}`);
  assert.ok(anConjRaw.out.nLL > 0.25, `Raw ψ₁·ψ̄₂ must excite higher Landau levels (nLL=${anConjRaw.out.nLL})`);
  assert.ok(anConjRaw.out.h0Err > 0.3, `Raw ψ₁·ψ̄₂ must be non-holomorphic before Π_LLL (h0Err=${anConjRaw.out.h0Err})`);

  // 4) Dolbeault LLL projection Π_LLL(ψ₁ · ψ̄₂) annihilates vortex–antivortex pair and restores exact LLL + twisted AJ law
  const conjProj = coolMagneticDolbeault(conjRaw.re, conjRaw.im, G, 1, { sector: 0, rounds: 70, stages: 20, targetNorm: 1.0, tx: tx1, ty: ty1 });
  const anConjProj = analyzeChi2Product(psi1.re, psi1.im, psi2.re, psi2.im, conjProj.re, conjProj.im, G, 2, 1, { conj: true, tx1, ty1, tx2: 0, ty2: 0 });
  assert.equal(anConjProj.out.deg, 1, `Π_LLL(ψ₁·ψ̄₂) must preserve net deg=+1, got ${anConjProj.out.deg}`);
  assert.equal(anConjProj.out.nPlus, 1, `Π_LLL must annihilate vortex–antivortex pair leaving nPlus=1, got ${anConjProj.out.nPlus}`);
  assert.equal(anConjProj.out.nMinus, 0, `Π_LLL must eliminate all antivortices (nMinus=${anConjProj.out.nMinus})`);
  assert.ok(anConjProj.out.nLL < 0.01, `Π_LLL must drive Landau-level excitation n_LL → 0 (nLL=${anConjProj.out.nLL})`);
  assert.ok(anConjProj.out.h0Err < 0.01, `Π_LLL must drive ∂̄-residual → 0 (h0Err=${anConjProj.out.h0Err})`);
  assert.ok(anConjProj.out.abelJacobi.err < 0.05, `Π_LLL(ψ₁·ψ̄₂) must obey twisted Haldane–Rezayi law (err=${anConjProj.out.abelJacobi.err})`);

  // 5) Static parity check confirming GPU shaders and UI controls are wired in ifs-gpu.js and ahc-mixed-radix.js
  const gpuSrc = fs.readFileSync(new URL("../public/ifs-gpu.js", import.meta.url), "utf8");
  assert.ok(gpuSrc.includes("GLSL_COH_CHI2_PROD"), "ifs-gpu.js must define GLSL_COH_CHI2_PROD shader");
  assert.ok(gpuSrc.includes("applyEyeCohChi2Prod"), "ifs-gpu.js must expose applyEyeCohChi2Prod");
  assert.ok(gpuSrc.includes("copyEyeFromSlot("), "ifs-gpu.js must expose copyEyeFromSlot");
  assert.ok(gpuSrc.includes("uniform float u_eta, u_shift, u_tx, u_ty;"), "ifs-gpu.js Dolbeault shaders must accept u_tx and u_ty twist uniforms");
  const appSrc = fs.readFileSync(new URL("../public/apps/ahc-mixed-radix.js", import.meta.url), "utf8");
  for (const token of ['data-shact="txPlus"', 'data-shact="tyPlus"', 'data-shact="tZero"', 'data-shact="chi2Toggle"', 'data-shact="projLLL"', "applyEyeCohChi2Prod", "copyEyeFromSlot", "fmtC(c2?.b1)", "fmtC(c2?.b2)"]) {
    assert.ok(appSrc.includes(token), `ahc-mixed-radix.js must wire ${token}`);
  }
  assert.ok(!appSrc.includes("c2?.in1") && !appSrc.includes("c2.in1"), "Mode 4 HUD must use c2.b1/c2.b2 matching analyzeChi2Product return shape");
});

test("Act 68 #1 (Adiabatic Pic⁰(E) Chern–Berry Holonomy & Z_r Sheet Monodromy)", () => {
  const G = 32;
  const coolSection = (r, d, seed, rounds = 55) => {
    const sector = d >= 0 ? 0 : 1;
    if (r === 1) {
      const raw = buildCohNoiseField(G, seed, { maxK: 6, targetNorm: 1.0 });
      return coolMagneticDolbeault(raw.re, raw.im, G, d, { sector, rounds, stages: 16, targetNorm: 1.0 });
    }
    const rawSlots = Array.from({ length: r }, (_, s) =>
      buildCohNoiseField(G, seed + s * 37, { maxK: 6, targetNorm: 1 / Math.sqrt(r) }),
    );
    return coolRankDolbeault(rawSlots, G, r, d, { sector, rounds, stages: 16, targetNorm: 1.0 });
  };

  // 1) Uniform-gauge shift is unitary and exactly preserves L2 norm
  const psiRef = coolSection(1, 1, 777, 45);
  const shifted = applyGaugeShift(psiRef.re, psiRef.im, G, 1, Math.PI / 3, -Math.PI / 5, 0.42);
  let n0 = 0, n1 = 0;
  for (let i = 0; i < G * G; i++) {
    n0 += psiRef.re[i] * psiRef.re[i] + psiRef.im[i] * psiRef.im[i];
    n1 += shifted.re[i] * shifted.re[i] + shifted.im[i] * shifted.im[i];
  }
  assert.ok(Math.abs(n1 - n0) < 1e-12, `applyGaugeShift must be strictly unitary (|Δ‖ψ‖²|=${Math.abs(n1 - n0)})`);

  // 2) Rank-r gauge shift handles multi-sheet arrays and optional sheet phase factors
  const b21 = coolSection(2, 1, 101, 50);
  const b21s = applyRankGaugeShift(b21, G, 2, Math.PI / 4, 0, [0, Math.PI]);
  assert.equal(b21s.length, 2);
  let bn0 = 0, bn1 = 0;
  for (let s = 0; s < 2; s++) {
    for (let i = 0; i < G * G; i++) {
      bn0 += b21[s].re[i] ** 2 + b21[s].im[i] ** 2;
      bn1 += b21s[s].re[i] ** 2 + b21s[s].im[i] ** 2;
    }
  }
  assert.ok(Math.abs(bn1 - bn0) < 1e-12, `applyRankGaugeShift must preserve total norm across sheets`);

  // 3) Flat bundle (d=0) guard returns structured non-throwing flat response
  const flatB = runPic0BerryLoop(psiRef, G, 1, 0);
  assert.equal(flatB.flat, true, "runPic0BerryLoop must flag flat d=0 bundle");
  const flatM = runPic0Monodromy(psiRef, G, 1, 0);
  assert.equal(flatM.flat, true, "runPic0Monodromy must flag flat d=0 bundle");

  // 4) Closed [0, π]² Pancharatnam–Berry holonomy recovers exact d_Berry and Mukai-dual slope C_Pic = r/d
  const cases = [
    { r: 1, d: 1, seed: 11, expDeg: 90, expCPic: 1 },
    { r: 1, d: 3, seed: 22, expDeg: 30, expCPic: 1 / 3 },
    { r: 1, d: -3, seed: 33, expDeg: -30, expCPic: -1 / 3 },
    { r: 2, d: 1, seed: 44, expDeg: 90, expCPic: 2 },
    { r: 3, d: -1, seed: 55, expDeg: -90, expCPic: -3 },
    { r: 2, d: 3, seed: 66, expDeg: 30, expCPic: 2 / 3 },
  ];
  for (const c of cases) {
    const init = coolSection(c.r, c.d, c.seed, c.r === 1 ? 50 : 60);
    const res = runPic0BerryLoop(init, G, c.r, c.d, {
      nSide: 4,
      rounds: 45,
      stages: 16,
      dTh: Math.PI,
    });
    assert.equal(res.flat, false, `Berry loop E(${c.r},${c.d}) must be non-flat`);
    assert.ok(Math.abs(res.gammaDeg - c.expDeg) < 0.25, `E(${c.r},${c.d}) γ_Berry expected ${c.expDeg}°, got ${res.gammaDeg.toFixed(3)}°`);
    assert.ok(Math.abs(res.dMeas - c.d) < 0.02, `E(${c.r},${c.d}) d_Berry expected ${c.d}, got ${res.dMeas.toFixed(4)}`);
    assert.ok(Math.abs(res.cPic - c.expCPic) < 0.02, `E(${c.r},${c.d}) C_Pic expected ${c.expCPic.toFixed(4)}, got ${res.cPic.toFixed(4)}`);
    assert.ok(res.closeOv > 0.999, `E(${c.r},${c.d}) closed-loop overlap must be ~1, got ${res.closeOv.toFixed(5)}`);
  }

  // 5) θ_x: 0 → 2π monodromy reproduces exact Z_r clock sheet phases for |d|=1
  const monoCases = [
    { r: 1, d: 1, seed: 111, exp: [0] },
    { r: 2, d: 1, seed: 222, exp: [0, 180] },
    { r: 3, d: -1, seed: 333, exp: [0, 240, 120] },
  ];
  for (const mc of monoCases) {
    const init = coolSection(mc.r, mc.d, mc.seed, mc.r === 1 ? 50 : 60);
    const mr = runPic0Monodromy(init, G, mc.r, mc.d, {
      steps: 8,
      rounds: 50,
      stages: 16,
    });
    assert.equal(mr.flat, false, `Monodromy E(${mc.r},${mc.d}) must be non-flat`);
    assert.ok(mr.clockOv > 0.999, `E(${mc.r},${mc.d}) clock-restored overlap must be ~1, got ${mr.clockOv.toFixed(5)}`);
    assert.ok(mr.maxPhaseErrDeg < 0.5, `E(${mc.r},${mc.d}) sheet phase error must be <0.5°, got ${mr.maxPhaseErrDeg.toFixed(3)}°`);
    const anRest = analyzeRankBundle(mr.restoredSlots, G, mc.r, mc.d);
    const restErr = mc.d > 0 ? anRest.h0Err : anRest.h1Err;
    assert.ok(restErr < 0.02, `E(${mc.r},${mc.d}) W_x† Ψ_end must sit in cohomology (err=${restErr.toFixed(4)})`);
    if (mc.r >= 2) {
      const maxRaw = mc.r === 2 ? 0.15 : 0.6;
      assert.ok(mr.rawOv < maxRaw && (mr.clockOv - mr.rawOv) > 0.4, `E(${mc.r},${mc.d}) raw overlap without Z_r clock cancellation must drop sharply (raw=${mr.rawOv.toFixed(4)}, clk=${mr.clockOv.toFixed(4)})`);
    }
  }

  // 6) Non-abelian Wilczek–Zee U(|d|) holonomy for |d|>1 preserves exact ground subspace H⁰(E_{2,3})
  const b23 = coolSection(2, 3, 444, 60);
  const wz = runPic0Monodromy(b23, G, 2, 3, { steps: 8, rounds: 50, stages: 16 });
  assert.equal(wz.flat, false);
  const anWz = analyzeRankBundle(wz.restoredSlots, G, 2, 3);
  assert.ok(anWz.h0Err < 0.02, `Wilczek–Zee E(2,+3) W_x† Ψ_end must remain in H⁰(E(2,+3)) (err=${anWz.h0Err.toFixed(4)})`);

  // 7) Static parity check confirming GPU shaders and UI wiring for #1 in ifs-gpu.js and ahc-mixed-radix.js
  const gpuSrc = fs.readFileSync(new URL("../public/ifs-gpu.js", import.meta.url), "utf8");
  for (const tok of [
    "GLSL_COH_GAUGE_SHIFT",
    "GLSL_COH_CDOT_ROWS",
    "GLSL_COH_CDOT_FIN",
    "cohBerrySaveSlots",
    "applyEyeCohGaugeShift",
    "cohBerryDot",
    "cohBerryEnergies",
  ]) {
    assert.ok(gpuSrc.includes(tok), `ifs-gpu.js must expose ${tok}`);
  }
  const appSrc = fs.readFileSync(new URL("../public/apps/ahc-mixed-radix.js", import.meta.url), "utf8");
  for (const tok of [
    'data-shact="berryLoop"',
    'data-shact="monodromy"',
    '"berryLoop", "monodromy", "sweepStop"',
    "applyEyeCohGaugeShift",
    "cohBerrySaveSlots",
    "cohBerryDot",
    "fmtBerry(",
  ]) {
    assert.ok(appSrc.includes(tok), `ahc-mixed-radix.js must wire ${tok}`);
  }
});

test("Act 67 #4 (Pure Fourier Phase-Ramp Kernel Mode + Bochner Optical-Relay PSF: exact Z₃/D₃ closure & UV-clean PDE)", () => {
  const G = 64;
  const maxDiff = (a, b) => {
    let m = 0;
    for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
    return m;
  };
  const norm2 = (re, im) => {
    let s = 0;
    for (let i = 0; i < re.length; i++) s += re[i] * re[i] + im[i] * im[i];
    return Math.sqrt(s);
  };

  // 1) Pure exact Fourier phase-ramp kernels (full interior BZ |kx|,|ky| < G/2, Nyquist zeroed)
  //    are strictly real (real-phase spots), have zero Nyquist energy, and flat high-k spectrum
  //    (hiKRatio ≈ 1.00 vs Gaussian roll-off < 0.05)
  for (let preset = 0; preset < ALG_PRESETS.length; preset++) {
    const kg = buildBdgKernel(G, { preset, kernel: "gauss" });
    const kr = buildBdgKernel(G, { preset, kernel: "ramp" });
    const fg = measureBdgSpectralFlatness(kg.pRe, kg.pIm, kg.mRe, kg.mIm, G);
    const fr = measureBdgSpectralFlatness(kr.pRe, kr.pIm, kr.mRe, kr.mIm, G);
    assert.ok(fg.hiKRatio < 0.05 && !fg.isFlat, `Preset ${preset} Gaussian hiKRatio must roll off (< 0.05), got ${fg.hiKRatio.toFixed(4)}`);
    assert.ok(fr.hiKRatio > 0.90 && fr.hiKRatio < 1.08 && fr.isFlat, `Preset ${preset} ramp hiKRatio must be flat (~1.0), got ${fr.hiKRatio.toFixed(4)}`);
    assert.equal(fr.nyqFrac, 0, `Preset ${preset} ramp Nyquist energy must be 0, got ${fr.nyqFrac}`);
    let maxIm = 0;
    for (let i = 0; i < G * G; i++) maxIm = Math.max(maxIm, Math.abs(kr.pIm[i]), Math.abs(kr.mIm[i]));
    assert.ok(maxIm < 1e-12, `Preset ${preset} real-phase ramp kernel must be strictly real in x-space (max|im|=${maxIm})`);
  }

  // 2) Exact unsharpened algebraic closure for non-lattice G/3 shifts:
  //    r³ = I and s·r·s = r⁻¹ to machine precision (< 1e-12) without any nonlinear sharpening
  const rOp = buildBdgKernel(G, { kernel: "ramp", plus: [[1 / 3, 0]], minus: [] });
  const rInv = buildBdgKernel(G, { kernel: "ramp", plus: [[2 / 3, 0]], minus: [] });
  const sOp = buildBdgKernel(G, { kernel: "ramp", plus: [], minus: [[0, 0.5]] });
  const idOp = buildBdgKernel(G, { kernel: "ramp", plus: [[0, 0]], minus: [] });

  assert.ok(norm2(rOp.pRe, rOp.pIm) > 0.5, "rOp must be non-empty");
  const r2 = composeBdgKernels(rOp, rOp, G, { kernel: "ramp", sharpen: false });
  const r3 = composeBdgKernels(r2, rOp, G, { kernel: "ramp", sharpen: false });
  const errR3 = Math.max(maxDiff(r3.pRe, idOp.pRe), maxDiff(r3.pIm, idOp.pIm), maxDiff(r3.mRe, idOp.mRe), maxDiff(r3.mIm, idOp.mIm));
  assert.ok(errR3 < 1e-12, `Unsharpened ramp r³ must equal I to machine precision (err=${errR3.toExponential(2)})`);

  const sr = composeBdgKernels(sOp, rOp, G, { kernel: "ramp", sharpen: false });
  const srs = composeBdgKernels(sr, sOp, G, { kernel: "ramp", sharpen: false });
  const errSRS = Math.max(maxDiff(srs.pRe, rInv.pRe), maxDiff(srs.pIm, rInv.pIm), maxDiff(srs.mRe, rInv.mRe), maxDiff(srs.mIm, rInv.mIm));
  assert.ok(errSRS < 1e-12, `Unsharpened ramp s·r·s must equal r⁻¹ to machine precision (err=${errSRS.toExponential(2)})`);

  // 3) Linear crossed-product composition DIPOLE_x ∘ DIPOLE_y = 4-DIPOLE projector & e_H² = e_H (no sharpening!)
  const dx = buildBdgKernel(G, { preset: 3, kernel: "ramp" });
  const dy = buildBdgKernel(G, { kernel: "ramp", plus: [[0, 0]], minus: [[0, 0.5]] });
  const d4Proj = buildBdgKernel(G, { kernel: "ramp", plus: [[0, 0], [0.5, 0.5]], minus: [[0.5, 0], [0, 0.5]] });
  const dxy = composeBdgKernels(dx, dy, G, { kernel: "ramp", sharpen: false });
  const errDxy = Math.max(maxDiff(dxy.pRe, d4Proj.pRe), maxDiff(dxy.pIm, d4Proj.pIm), maxDiff(dxy.mRe, d4Proj.mRe), maxDiff(dxy.mIm, d4Proj.mIm));
  assert.ok(errDxy < 1e-12, `Unsharpened ramp DIPOLE_x ∘ DIPOLE_y must equal 4-DIPOLE projector (err=${errDxy.toExponential(2)})`);

  const groupProjectors = [
    { name: "Z₂×Z₂ clone", plus: [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]], minus: [] },
    { name: "Z₂×Z₂ dipole", plus: [[0, 0], [0.5, 0.5]], minus: [[0.5, 0], [0, 0.5]] },
    { name: "Z₃ diagonal", plus: [[0, 0], [1 / 3, 1 / 3], [2 / 3, 2 / 3]], minus: [] },
    { name: "D₃ ≅ S₃", plus: [[0, 0], [1 / 3, 0], [2 / 3, 0]], minus: [[0, 0.5], [1 / 3, 0.5], [2 / 3, 0.5]] },
  ];
  for (const gp of groupProjectors) {
    const eH = buildBdgKernel(G, { kernel: "ramp", plus: gp.plus, minus: gp.minus });
    const eH2 = composeBdgKernels(eH, eH, G, { kernel: "ramp", sharpen: false, normalizePeak: true });
    const errIdem = Math.max(maxDiff(eH2.pRe, eH.pRe), maxDiff(eH2.pIm, eH.pIm), maxDiff(eH2.mRe, eH.mRe), maxDiff(eH2.mIm, eH.mIm));
    assert.ok(errIdem < 1e-12, `Linear ramp projector ${gp.name} must satisfy e_H² = e_H without sharpening (err=${errIdem.toExponential(2)})`);
  }

  // 4) Unitary L2 norm preservation on a smooth vortex ring under non-lattice G/3 ramp shift vs Gaussian attenuation
  const vRe = new Float64Array(G * G);
  const vIm = new Float64Array(G * G);
  const c0 = G / 2;
  for (let y = 0; y < G; y++) {
    for (let x = 0; x < G; x++) {
      const dx0 = x - c0, dy0 = y - c0, r2p = dx0 * dx0 + dy0 * dy0;
      const env = Math.exp(-r2p / (2 * 6 * 6));
      vRe[y * G + x] = env * dx0;
      vIm[y * G + x] = env * dy0;
    }
  }
  const nIn = norm2(vRe, vIm);
  const outRamp = bdgConvolveField(rOp.pRe, rOp.pIm, rOp.mRe, rOp.mIm, vRe, vIm, G);
  const rOpG = buildBdgKernel(G, { kernel: "gauss", plus: [[1 / 3, 0]], minus: [] });
  const outGauss = bdgConvolveField(rOpG.pRe, rOpG.pIm, rOpG.mRe, rOpG.mIm, vRe, vIm, G);
  const ratioRamp = norm2(outRamp.re, outRamp.im) / nIn;
  const ratioGauss = norm2(outGauss.re, outGauss.im) / nIn;
  assert.ok(Math.abs(ratioRamp - 1) < 1e-6, `Full-BZ ramp shift must preserve vortex ring L2 norm unitarily (ratio=${ratioRamp.toFixed(6)})`);
  assert.ok(ratioRamp > ratioGauss + 0.01, `Ramp must preserve more norm than Gaussian roll-off (ramp=${ratioRamp.toFixed(6)}, gauss=${ratioGauss.toFixed(6)})`);

  // 5) Non-abelian commutator discriminator holds in ramp mode: D₃ ≈ √2, abelian 2-channel 4-dipole = 0
  const d3R = buildBdgKernel(G, { preset: 5, kernel: "ramp" });
  const cD3 = measureBdgCommutator(d3R.pRe, d3R.pIm, d3R.mRe, d3R.mIm, G);
  const cD4 = measureBdgCommutator(d4Proj.pRe, d4Proj.pIm, d4Proj.mRe, d4Proj.mIm, G);
  assert.ok(cD3.active && cD3.nonAbelian && Math.abs(cD3.norm - Math.SQRT2) < 0.03, `D₃ ramp commutator must match √2 (got ${cD3.norm.toFixed(4)})`);
  assert.ok(cD4.active && !cD4.nonAbelian && cD4.norm < 1e-12, `Abelian 2-channel 4-dipole ramp commutator must vanish (got ${cD4.norm})`);

  // 6) Live PDE twin (runAlgCalcLab with kernel: "ramp" + Bochner positive-definite Gaussian relay PSF)
  //    stays UV-clean & Gibbs-free across Z₃, 4-DIPOLE, and Fusion (+1/+1 and +1/-1)
  const Gpde = 128;
  const pCfg = { G: Gpde, alpha: 0.03, Ul: 0.12, Unl: 0.68, sigma: 12, N0: 1500, ell: 1 };
  const pSeed = relaxVortexRing({ ...pCfg, maxIter: 200 });
  const rZ3Ramp = runAlgCalcLab({ ...pCfg, seedRing: pSeed, preset: 2, nCap: 5100, T: 120, kernel: "ramp" });
  assert.equal(rZ3Ramp.divisor.points.length, 3, `Ramp+PSF Z₃ PDE must form 3 clean rings, got ${rZ3Ramp.divisor.points.length}`);
  assert.equal(rZ3Ramp.divisor.deg, 3, `Ramp+PSF Z₃ PDE must hold deg +3, got ${rZ3Ramp.divisor.deg}`);
  const rDipRamp = runAlgCalcLab({ ...pCfg, seedRing: pSeed, preset: 1, T: 120, kernel: "ramp" });
  assert.equal(rDipRamp.divisor.points.length, 4, `Ramp+PSF 4-DIPOLE PDE must form 4 clean rings, got ${rDipRamp.divisor.points.length}`);
  assert.equal(rDipRamp.divisor.deg, 0, `Ramp+PSF 4-DIPOLE PDE must hold deg 0, got ${rDipRamp.divisor.deg}`);
  assert.equal(rDipRamp.divisor.plus, 2);
  assert.equal(rDipRamp.divisor.minus, 2);
  const rFusPlus = runAlgCalcLab({ ...pCfg, seedRing: pSeed, preset: 4, portB: +1, T: 120, kernel: "ramp" });
  assert.equal(rFusPlus.divisor.port.winding, 1, `Ramp+PSF Fusion (+1,+1) must construct ℓ=+1 at port C, got ${rFusPlus.divisor.port.winding}`);
  const rFusMinus = runAlgCalcLab({ ...pCfg, seedRing: pSeed, preset: 4, portB: -1, T: 120, kernel: "ramp" });
  assert.equal(rFusMinus.divisor.port.winding, 0, `Ramp+PSF Fusion (+1,-1) must annihilate winding at port C, got ${rFusMinus.divisor.port.winding}`);

  // 7) Static wiring check for Act 67 #4 (GPU u_psf relay + UI toggle) & smooth Act 68 Berry sweep
  const appSrc = fs.readFileSync(new URL("../public/apps/ahc-mixed-radix.js", import.meta.url), "utf8");
  const gpuSrc = fs.readFileSync(new URL("../public/ifs-gpu.js", import.meta.url), "utf8");
  for (const tok of [
    'put("bcAgK", 0, 1, 1)',
    'data-algact="toggleKernel"',
    "measureBdgSpectralFlatness as _topoBdgFlat",
    "algRelayPsfCoeff as _topoAlgPsf",
    'op === "toggleKernel"',
    "coolBeats: 1",
  ]) {
    assert.ok(appSrc.includes(tok), `ahc-mixed-radix.js must wire ${tok}`);
  }
  assert.ok(gpuSrc.includes("uniform float u_psf;") && gpuSrc.includes("w *= exp(-u_psf * (sx * sx + sy * sy));"), "GLSL_BDG_CONV_K must apply Bochner Gaussian optical-relay PSF u_psf");
});

test("Act 67 #2 (Pure-GPU Wave Quine Self-Application & Metaplectic Fractional-Fourier Combinators)", async () => {
  const G = 64, N = G * G;
  const fieldCorr = (a, b) => {
    let dot = 0, na = 0, nb = 0;
    for (let i = 0; i < N; i++) {
      dot += a.pRe[i] * b.pRe[i] + a.pIm[i] * b.pIm[i] + a.mRe[i] * b.mRe[i] + a.mIm[i] * b.mIm[i];
      na += a.pRe[i] ** 2 + a.pIm[i] ** 2 + a.mRe[i] ** 2 + a.mIm[i] ** 2;
      nb += b.pRe[i] ** 2 + b.pIm[i] ** 2 + b.mRe[i] ** 2 + b.mIm[i] ** 2;
    }
    return dot / Math.max(1e-30, Math.sqrt(na * nb));
  };
  const runQuine = (init, kernel, steps = 20) => {
    let cur = init, last = null;
    for (let t = 0; t < steps; t++) {
      last = quineSelfAppStep(cur.pRe, cur.pIm, cur.mRe, cur.mIm, G, { kernel, gamma: 0.5, purify: 0.5, unitPeak: init.unitPeak });
      cur = last;
    }
    return last;
  };

  // 1) Presets 6 & 7 expose Wave Quine D₃ (2-generator bootstrap {r,s}) & Metaplectic F^{1/2}
  assert.equal(ALG_PRESETS[6].key, "quine_d3");
  assert.equal(ALG_PRESETS[6].plus.length, 1);
  assert.equal(ALG_PRESETS[6].minus.length, 1);
  assert.equal(ALG_PRESETS[6].quineDefault, 1);
  assert.equal(ALG_PRESETS[7].key, "meta_frft");
  assert.equal(ALG_PRESETS[7].metaDefault, 0.5);

  // 2) Non-trivial Wave Quine: 2-generator D₃ bootstrap {r, s} -> full 6-element S₃ projector
  //    in BOTH ramp (McWeeny C*-idempotent purification) AND gauss (quadratic S₂ self-focusing)
  const d3Full = { plus: [[0, 0], [1 / 3, 0], [2 / 3, 0]], minus: [[0, 0.5], [1 / 3, 0.5], [2 / 3, 0.5]] };
  for (const kernel of ["ramp", "gauss"]) {
    const gen = buildBdgKernel(G, { preset: 6, kernel });
    const targetD3 = buildBdgKernel(G, { ...d3Full, kernel });
    const boot = runQuine(gen, kernel, 20);
    const corr = fieldCorr(boot, targetD3);
    assert.ok(corr > 0.999, `D₃ 2-generator bootstrap (${kernel}) must converge to full S₃ projector (corr=${corr.toFixed(6)})`);
    assert.ok(Math.abs(boot.hEff - 6) < 0.05, `D₃ bootstrap (${kernel}) effective group order |H|_eff must be 6 (got ${boot.hEff.toFixed(4)})`);
    assert.equal(extractKernelSpots(boot.pRe, boot.pIm, G).length, 3, `D₃ bootstrap (${kernel}) P1 must grow 1 -> 3 spots`);
    assert.equal(extractKernelSpots(boot.mRe, boot.mIm, G).length, 3, `D₃ bootstrap (${kernel}) V must grow 1 -> 3 mirror spots`);
  }

  // 3) Parent Ablation Healing on (P1, V): erasing (0,0) from Z₂×Z₂, 4-DIPOLE, Z₃, and D₃ heals back autonomously
  const ablateCases = [
    { name: "Z₂×Z₂ 4-CLONE", plus: [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]], minus: [], order: 4, minCorrRamp: 0.999, minCorrGauss: 0.999 },
    { name: "Z₂×Z₂ 4-DIPOLE", plus: [[0, 0], [0.5, 0.5]], minus: [[0.5, 0], [0, 0.5]], order: 4, minCorrRamp: 0.999, minCorrGauss: 0.999 },
    { name: "Z₃ TRIANGLE", plus: [[0, 0], [1 / 3, 1 / 3], [2 / 3, 2 / 3]], minus: [], order: 3, minCorrRamp: 0.97, minCorrGauss: 0.999 },
    { name: "D₃ ≅ S₃", plus: d3Full.plus, minus: d3Full.minus, order: 6, minCorrRamp: 0.999, minCorrGauss: 0.999 },
  ];
  for (const ac of ablateCases) {
    for (const kernel of ["ramp", "gauss"]) {
      const target = buildBdgKernel(G, { plus: ac.plus, minus: ac.minus, kernel });
      const damaged = {
        ...target,
        pRe: Float64Array.from(target.pRe),
        pIm: Float64Array.from(target.pIm),
        mRe: Float64Array.from(target.mRe),
        mIm: Float64Array.from(target.mIm),
      };
      const ab = ablateFieldDisk(damaged.pRe, damaged.pIm, G, 0, 0, 0.16 * G);
      damaged.pRe = ab.re;
      damaged.pIm = ab.im;
      assert.ok(Math.hypot(damaged.pRe[0], damaged.pIm[0]) < 1e-6, `${ac.name} (${kernel}): ablation must zero (0,0)`);
      const healed = runQuine(damaged, kernel, 20);
      const corr = fieldCorr(healed, target);
      const minC = kernel === "ramp" ? ac.minCorrRamp : ac.minCorrGauss;
      assert.ok(corr > minC, `${ac.name} (${kernel}) ablated (0,0) must heal autonomously (corr=${corr.toFixed(6)})`);
      assert.ok(Math.abs(healed.hEff - ac.order) < 0.15, `${ac.name} (${kernel}) healed |H|_eff must match ${ac.order} (got ${healed.hEff.toFixed(4)})`);
    }
  }

  // 4) Honest Subgroup Falsification Control: non-generating subgroup Z₂×{0} stays strictly 2 spots (NEVER hallucinates 4!)
  for (const kernel of ["ramp", "gauss"]) {
    const subZ2 = buildBdgKernel(G, { kernel, plus: [[0, 0], [0.5, 0]], minus: [] });
    const after = runQuine(subZ2, kernel, 20);
    const corr = fieldCorr(after, subZ2);
    assert.ok(corr > 0.999, `Subgroup falsification Z₂×{0} (${kernel}) must remain fixed (corr=${corr.toFixed(6)})`);
    assert.ok(Math.abs(after.hEff - 2) < 0.05, `Subgroup Z₂×{0} (${kernel}) must keep |H|_eff ≈ 2 (got ${after.hEff.toFixed(4)})`);
    assert.equal(extractKernelSpots(after.pRe, after.pIm, G).length, 2, `Subgroup Z₂×{0} (${kernel}) must never hallucinate missing generators`);
  }

  // 5) Coupled PDE Atomic (P1+P2) Parent Ablation Regeneration (Z₃ at G=128):
  //    At t=32 erase (0,0) in P1 AND parent ring (G/2,G/2) in P2 simultaneously;
  //    autonomous f ⊛ f heals P1 (2 -> 3 spots) and Eval regenerates the erased parent vortex (winding +1) in P2!
  const Gpde = 128;
  const pCfg = { G: Gpde, alpha: 0.03, Ul: 0.12, Unl: 0.68, sigma: 12, N0: 1500, ell: 1 };
  const pSeed = relaxVortexRing({ ...pCfg, maxIter: 200 });
  const rAbl = runAlgCalcLab({
    ...pCfg,
    seedRing: pSeed,
    preset: 2,
    kernel: "ramp",
    T: 120,
    quineInterval: 40,
    events: [{ atT: 32, type: "ablateParent", radius: 0.16 * Gpde }],
  });
  const evKill = rAbl.log.find((e) => e.event === "ablateParent");
  assert.ok(evKill, "Coupled PDE ablation test must log ablateParent event at t=32");
  assert.equal(evKill.plusSpots.length, 2, `Right after atomic ablation P1 must drop to 2 spots (got ${evKill.plusSpots.length})`);
  assert.equal(evKill.divisor.points.length, 2, `Right after atomic ablation P2 must drop to 2 surviving daughter rings (got ${evKill.divisor.points.length})`);
  assert.equal(evKill.divisor.deg, 2, `Right after atomic ablation P2 divisor deg must drop to +2 (got ${evKill.divisor.deg})`);
  assert.equal(evKill.divisor.port.winding, 0, `Right after atomic ablation parent port (G/2,G/2) must have winding 0 (got ${evKill.divisor.port.winding})`);
  assert.ok(evKill.divisor.port.mass < 20, `Right after atomic ablation parent port mass must be wiped (got ${evKill.divisor.port.mass})`);
  assert.equal(rAbl.plusSpots.length, 3, `Autonomous wave quine must heal P1 back to 3 spots (got ${rAbl.plusSpots.length})`);
  assert.equal(rAbl.divisor.points.length, 3, `Coupled PDE must regenerate all 3 Z₃ rings (got ${rAbl.divisor.points.length})`);
  assert.equal(rAbl.divisor.deg, 3, `Regenerated Z₃ divisor must hold exact deg +3 (got ${rAbl.divisor.deg})`);
  assert.equal(rAbl.divisor.port.winding, 1, `Erased parent vortex at (G/2,G/2) must regenerate with exact winding +1 (got ${rAbl.divisor.port.winding})`);
  assert.ok(rAbl.divisor.port.mass > 700, `Regenerated parent vortex ring must recover substantial condensate mass (got ${rAbl.divisor.port.mass})`);

  // 5b) WAVE QUINE D₃ (preset 6) atomic (P1+P2) parent ablation at live G = 256 (long-horizon post-equilibrium):
  //     Surviving 5 rings swollen by stimulated gain must NOT shut off coupling or lock out vacant-basin healing.
  const Gd3 = 256;
  const rD3Abl = runAlgCalcLab({
    G: Gd3,
    preset: 6,
    kernel: "ramp",
    sigma: 12,
    N0: 1500,
    nCap: 9800,
    T: 260,
    quineInterval: 20,
    events: [{ atT: 140, type: "ablateParent", radius: 0.16 * Gd3 }],
  });
  const evD3Kill = rD3Abl.log.find((e) => e.event === "ablateParent");
  assert.ok(evD3Kill, "D₃ G=256 ablation test must log ablateParent event at t=140");
  assert.equal(evD3Kill.plusSpots.length, 2, `After D₃ atomic ablation P1 must drop to 2 spots (got ${evD3Kill.plusSpots.length})`);
  assert.equal(evD3Kill.divisor.points.length, 5, `After D₃ atomic ablation P2 must drop to 5 surviving rings (got ${evD3Kill.divisor.points.length})`);
  assert.equal(evD3Kill.divisor.port.winding, 0, `After D₃ atomic ablation parent port must have winding 0 (got ${evD3Kill.divisor.port.winding})`);
  assert.ok(evD3Kill.divisor.port.mass < 20, `After D₃ atomic ablation parent port mass must be wiped (got ${evD3Kill.divisor.port.mass})`);
  assert.equal(rD3Abl.plusSpots.length, 3, `D₃ autonomous wave quine must heal P1 back to 3 spots (got ${rD3Abl.plusSpots.length})`);
  assert.equal(rD3Abl.minusSpots.length, 3, `D₃ mirror crystal V must preserve all 3 spots (got ${rD3Abl.minusSpots.length})`);
  assert.equal(rD3Abl.divisor.points.length, 6, `D₃ coupled PDE must regenerate all 6 chiral rings (got ${rD3Abl.divisor.points.length})`);
  assert.equal(rD3Abl.divisor.deg, 0, `Regenerated D₃ chiral divisor must hold exact deg 0 (+3/-3) (got ${rD3Abl.divisor.deg})`);
  assert.equal(rD3Abl.divisor.port.winding, 1, `Regenerated D₃ parent vortex at (128,128) must recover exact winding +1 (got ${rD3Abl.divisor.port.winding})`);
  assert.ok(rD3Abl.divisor.port.mass > 500, `Regenerated D₃ parent vortex must recover substantial mass (got ${rD3Abl.divisor.port.mass})`);

  // 6) Metaplectic Fractional-Fourier Combinators F^a ∈ Mp(2, ℝ):
  //    Unitarity, additivity (F^a F^b = F^{a+b}), period-4 closure (F^2 = P_inv, F^4 = I),
  //    exact non-abelian D₃ functoriality Eval_a(f ∘ g, ψ) = Eval_a(f, Eval_a(g, ψ)), and Pontryagin duality at a=1
  const Gf = 32, Nf = Gf * Gf;
  const psiRe = new Float64Array(Nf), psiIm = new Float64Array(Nf);
  for (let y = 0; y < Gf; y++) {
    for (let x = 0; x < Gf; x++) {
      const dx = x - Gf * 0.42, dy = y - Gf * 0.56, r2 = dx * dx + dy * dy;
      const env = Math.exp(-r2 / (2 * 4.5 * 4.5));
      psiRe[y * Gf + x] = env * (dx + 0.3 * Math.cos(2 * Math.PI * x / Gf));
      psiIm[y * Gf + x] = env * (dy - 0.2 * Math.sin(2 * Math.PI * y / Gf));
    }
  }
  const nPsi = Math.sqrt(psiRe.reduce((s, v, idx) => s + v * v + psiIm[idx] * psiIm[idx], 0));
  const relDiff = (a, b) => {
    let d2 = 0, n2 = 0;
    for (let i = 0; i < Nf; i++) {
      d2 += (a.re[i] - b.re[i]) ** 2 + (a.im[i] - b.im[i]) ** 2;
      n2 += b.re[i] ** 2 + b.im[i] ** 2;
    }
    return Math.sqrt(d2 / Math.max(1e-30, n2));
  };

  // Unitarity across angles
  for (const a of [0.25, 0.5, 1.0, 2.0]) {
    const f = applyMetaplecticFrft(psiRe, psiIm, Gf, a);
    const nf = Math.sqrt(f.re.reduce((s, v, idx) => s + v * v + f.im[idx] * f.im[idx], 0));
    assert.ok(Math.abs(nf - nPsi) / nPsi < 1e-12, `F^${a} must be strictly unitary (rel Δnorm=${Math.abs(nf - nPsi) / nPsi})`);
  }
  // Additivity: F^{0.25} ∘ F^{0.75} = F^{1.0}
  const f075 = applyMetaplecticFrft(psiRe, psiIm, Gf, 0.75);
  const fAdd = applyMetaplecticFrft(f075.re, f075.im, Gf, 0.25);
  const f100 = applyMetaplecticFrft(psiRe, psiIm, Gf, 1.0);
  assert.ok(relDiff(fAdd, f100) < 1e-12, `FRFT must satisfy F^{0.25} F^{0.75} = F^1 (err=${relDiff(fAdd, f100)})`);
  // Period-4 closure: F^4 = I and F^2 = centered parity inversion
  const f2 = applyMetaplecticFrft(psiRe, psiIm, Gf, 2.0);
  const f4 = applyMetaplecticFrft(f2.re, f2.im, Gf, 2.0);
  assert.ok(relDiff(f4, { re: psiRe, im: psiIm }) < 1e-12, `FRFT must satisfy F^4 = I (err=${relDiff(f4, { re: psiRe, im: psiIm })})`);
  const invRe = new Float64Array(Nf), invIm = new Float64Array(Nf);
  for (let y = 0; y < Gf; y++) {
    const iy = (Gf - y) % Gf;
    for (let x = 0; x < Gf; x++) {
      const ix = (Gf - x) % Gf;
      invRe[y * Gf + x] = psiRe[iy * Gf + ix];
      invIm[y * Gf + x] = psiIm[iy * Gf + ix];
    }
  }
  assert.ok(relDiff(f2, { re: invRe, im: invIm }) < 1e-12, `F^2 must equal exact parity inversion P (err=${relDiff(f2, { re: invRe, im: invIm })})`);

  // Exact non-abelian D₃ metaplectic functoriality: Eval_a(f ∘ g, ψ) = Eval_a(f, Eval_a(g, ψ))
  const kf = buildBdgKernel(Gf, { kernel: "ramp", plus: [[1 / 3, 0]], minus: [[0, 0.5]] });
  const kg = buildBdgKernel(Gf, { kernel: "ramp", plus: [[0, 0]], minus: [[1 / 3, 0.5]] });
  const kfg = composeBdgKernels(kf, kg, Gf, { kernel: "ramp", sharpen: false });
  for (const a of [0, 0.25, 0.5, 1.0, 2.0]) {
    const lhs = evalMetaplecticBdg(kfg, psiRe, psiIm, Gf, a);
    const mid = evalMetaplecticBdg(kg, psiRe, psiIm, Gf, a);
    const rhs = evalMetaplecticBdg(kf, mid.re, mid.im, Gf, a);
    const err = relDiff(lhs, rhs);
    assert.ok(err < 1e-12, `Non-abelian D₃ metaplectic functoriality at a=${a} must hold to < 1e-12 (err=${err.toExponential(2)})`);
  }

  // Pontryagin duality at a = 1: shifting in Fourier frame modulates phase in x-space -> |Eval_1(T_s, ψ)(x)| = |ψ(x)|
  // (a) Full-BZ exact shift preserves |ψ| globally to ~10⁻¹⁴; (b) Nyquist-zeroed ramp kernel preserves |ψ| on interior 1<=x,y<G to ~10⁻¹⁴
  const kExact = { pRe: new Float64Array(Nf), pIm: new Float64Array(Nf), mRe: new Float64Array(Nf), mIm: new Float64Array(Nf) };
  kExact.pRe[4 * Gf + 8] = 1;
  const ev1Exact = evalMetaplecticBdg(kExact, psiRe, psiIm, Gf, 1.0);
  let ampErr2 = 0, ampRef2 = 0;
  for (let i = 0; i < Nf; i++) {
    const a1 = Math.hypot(ev1Exact.re[i], ev1Exact.im[i]), a0 = Math.hypot(psiRe[i], psiIm[i]);
    ampErr2 += (a1 - a0) ** 2; ampRef2 += a0 * a0;
  }
  const ampRel = Math.sqrt(ampErr2 / Math.max(1e-30, ampRef2));
  assert.ok(ampRel < 1e-12, `Pontryagin duality at a=1 (full BZ): shift becomes pure phase modulation preserving |ψ| (err=${ampRel.toExponential(2)})`);
  const kShift = buildBdgKernel(Gf, { kernel: "ramp", plus: [[0.25, 0.125]], minus: [] });
  const ev1 = evalMetaplecticBdg(kShift, psiRe, psiIm, Gf, 1.0);
  let intErr2 = 0, intRef2 = 0;
  for (let y = 1; y < Gf; y++) {
    for (let x = 1; x < Gf; x++) {
      const i = y * Gf + x;
      const a1 = Math.hypot(ev1.re[i], ev1.im[i]), a0 = Math.hypot(psiRe[i], psiIm[i]);
      intErr2 += (a1 - a0) ** 2; intRef2 += a0 * a0;
    }
  }
  const intRel = Math.sqrt(intErr2 / Math.max(1e-30, intRef2));
  assert.ok(intRel < 1e-12, `Pontryagin duality at a=1 (ramp interior): shift preserves |ψ| away from Nyquist line (err=${intRel.toExponential(2)})`);

  // 6b) METAPLECTIC F^{½} (preset 7) live PDE condensate survival & UV cleanliness across angle sweeps + direct F^{½}·ψ pulse
  //     Lab-frame Bochner PSF + bright-lobe coherent additive coupling must sustain mass with low UV background speckle.
  const rMeta = runAlgCalcLab({
    G: 128,
    preset: 7,
    kernel: "ramp",
    N0: 600,
    nCap: 6800,
    T: 100,
    metaplecticA: 0.5,
    events: [
      { atT: 25, type: "setMetaA", a: 1.0 },
      { atT: 50, type: "setMetaA", a: 2.0 },
      { atT: 70, type: "metaPulse", a: 0.5 },
      { atT: 85, type: "setMetaA", a: 0 },
    ],
  });
  let metaTot = 0, metaPk = 0, metaBg = 0;
  for (let i = 0; i < rMeta.bRe.length; i++) {
    const d = rMeta.bRe[i] * rMeta.bRe[i] + rMeta.bIm[i] * rMeta.bIm[i];
    metaTot += d;
    if (d > metaPk) metaPk = d;
    if (d < 0.6) metaBg += d;
  }
  assert.ok(metaTot > 2000, `METAPLECTIC F^{½} condensate must sustain mass across a-sweeps & F^{½}·ψ (got tot=${metaTot.toFixed(1)})`);
  assert.ok(metaPk > 2.0, `METAPLECTIC F^{½} condensate must sustain peak density (got pk=${metaPk.toFixed(2)})`);
  assert.ok(metaBg / Math.max(1e-9, metaTot) < 0.22, `METAPLECTIC F^{½} must keep low UV background speckle (got bgFrac=${(metaBg / Math.max(1e-9, metaTot)).toFixed(3)})`);

  // 7) Static GPU & UI wiring parity check for Step #2
  const gpuSrc = fs.readFileSync(new URL("../public/ifs-gpu.js", import.meta.url), "utf8");
  for (const tok of [
    "GLSL_BDG_PSF_K",
    "GLSL_BDG_RAY_ROWS",
    "GLSL_BDG_RAY_COL",
    "GLSL_BDG_SELFAPP_K",
    "GLSL_BDG_QUINE_RAMP_SCALE",
    "GLSL_BDG_MAX2_ROWS",
    "GLSL_BDG_MAX2_COL",
    "GLSL_BDG_QUINE_GAUSS_MIX",
    "GLSL_BDG_PEAK_NORM",
    "GLSL_ABLATE_DISK",
    "applyEyeBdgSelfApp(",
    "ablateEyeDisk(",
    "frftFwd = null, frftInv = null",
    "uniform int u_G, u_meta;",
    "resBulk",
    "resVacMax",
    "wGate",
    "nBasin",
    "nRingDiag",
    "u_wr",
    "u_ray",
    "alPin",
  ]) {
    assert.ok(gpuSrc.includes(tok), `ifs-gpu.js must define ${tok}`);
  }
  const appSrc = fs.readFileSync(new URL("../public/apps/ahc-mixed-radix.js", import.meta.url), "utf8");
  for (const tok of [
    'put("bcAgA", 0, 2, 100)',
    'put("bcAgQ", 0, 1, 1)',
    'data-algact="toggleQuine"',
    'data-algact="ablate"',
    'data-algact="metaStep"',
    'data-algact="metaPulse"',
    "WAVE QUINE D₃",
    "METAPLECTIC F^{½}",
    "applyEyeBdgSelfApp",
    "ablateEyeDisk",
    "seedN0",
    "qTau",
  ]) {
    assert.ok(appSrc.includes(tok), `ahc-mixed-radix.js must wire ${tok}`);
  }
  // Runtime mock-GL execution check (catches block-scope ReferenceErrors inside uniform-binding callbacks)
  const { IFSGpu } = await import("../public/ifs-gpu.js");
  const mockGl = new Proxy({}, { get: () => () => 1 });
  const gpu = Object.create(IFSGpu.prototype);
  Object.assign(gpu, {
    _gl: mockGl, _G: 64, _eyeSrc: "A", _eyeA: "eA", _eyeB: "eB",
    _opDotFbo: "fbo", _opDotTex: "dotTex", _opSclA: "sclA", _opSclB: "sclB", _opSclBFbo: "sclBFbo", _vao: "vao",
    _progFilmCopy: "copy", _progEnergyRows: "erows", _u: { energyRows: { a: 1, G: 2 } },
    _slotEye: { 1: { A: "vA", B: "vB", src: "A" }, 2: { A: "p1A", B: "p1B", src: "A" } },
    _compileStep: () => ({}), _makePsiTex: () => ["tex", "fbo"],
    _nlPass: (_p, _f, _t, bind) => { if (bind) bind(); },
    _eyePass: (_p, _t, bind) => { if (bind) bind(); },
    _fft2dS: () => {}, _sepMatS: () => {}, _rowsVp: () => {}, _opColFinish: () => {},
    opCycleInit: () => {}, _scB: () => {}, _scE: () => {}, dropFilm: () => {},
  });
  gpu.applyEyeBdgConv(2, 1, 1.5, 6.0, 0.2, 9800, 1, 0.001, null, null);
  gpu.applyEyeBdgConv(2, 1, 1.5, 6.0, 0.2, 6800, 2, 0.001, "fwd", "inv");
  gpu.ablateEyeDisk(null, 32, 32, 10);
  gpu.applyEyeBdgSelfApp(2, 1, { isGauss: false, gamma: 0.5, purify: 0.5, unitPeak: 1 });
  gpu.applyEyeBdgSelfApp(2, 1, { isGauss: true, gamma: 0.5, purify: 0.5, unitPeak: 1 });
});

test("Act 67 Phase 2: Homoiconic Poincaré–Lelong Wave Quote, Zero-CPU Optical IF Gate & Autonomous Halting Counter Machine", async () => {
  // 1) Preset 8 metadata
  assert.equal(ALG_PRESETS[8].key, "homoiconic_if");
  assert.equal(ALG_PRESETS[8].homoiconicIf, true);
  assert.equal(ALG_PRESETS[8].ifThen.plus.length, 3);
  assert.equal(ALG_PRESETS[8].ifElse.minus.length, 1);

  // 2) Poincaré–Lelong Fubini–Study Quote chiral selectivity & resolution invariance (G=128 vs G=256)
  const rP128 = relaxVortexRing({ G: 128, alpha: 0.03, Ul: 0.12, Unl: 0.68, sigma: 12, N0: 1500, ell: 1, maxIter: 160 });
  const rM128 = relaxVortexRing({ G: 128, alpha: 0.03, Ul: 0.12, Unl: 0.68, sigma: 12, N0: 1500, ell: -1, maxIter: 160 });
  const rP256 = relaxVortexRing({ G: 256, alpha: 0.03, Ul: 0.12, Unl: 0.68, sigma: 24, N0: 6000, ell: 1, maxIter: 160 });
  const qP128 = quoteDivisorToKernel(rP128.re, rP128.im, 128);
  const qM128 = quoteDivisorToKernel(rM128.re, rM128.im, 128);
  const qP256 = quoteDivisorToKernel(rP256.re, rP256.im, 256);

  assert.equal(qP128.gateVal, 1, `Single +1 vortex ring at G=128 must yield gateVal=1, got ${qP128.gateVal}`);
  assert.equal(qP128.plusSpots.length, 1);
  assert.equal(qP128.minusSpots.length, 0);
  assert.equal(qM128.gateVal, 0, `Single -1 vortex ring must yield gateVal=0, got ${qM128.gateVal}`);
  assert.equal(qM128.plusSpots.length, 0);
  assert.equal(qM128.minusSpots.length, 1);
  assert.equal(qP256.gateVal, 1, `Single +1 vortex ring at G=256 must yield gateVal=1, got ${qP256.gateVal}`);
  assert.equal(qP256.plusSpots.length, 1);
  assert.equal(qP256.minusSpots.length, 0);
  const pkRatio = qP256.peak / Math.max(1e-12, qP128.peak);
  assert.ok(pkRatio > 0.85 && pkRatio < 1.18, `Poincaré–Lelong divisor current peak must stay scale-consistent across G=128/256 (ratio=${pkRatio.toFixed(4)})`);
  const mkAnalytic = (G) => {
    const re = new Float64Array(G * G), im = new Float64Array(G * G), w = 10 * (G / 128);
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      const dx = x - (G >> 1), dy = y - (G >> 1), r = Math.hypot(dx, dy);
      const a = (r / w) * Math.exp(-(r * r) / (2 * w * w)), th = Math.atan2(dy, dx);
      re[y * G + x] = a * Math.cos(th); im[y * G + x] = a * Math.sin(th);
    }
    return { re, im };
  };
  const a128 = mkAnalytic(128), a256 = mkAnalytic(256);
  const qa128 = quoteDivisorToKernel(a128.re, a128.im, 128), qa256 = quoteDivisorToKernel(a256.re, a256.im, 256);
  const aRatio = qa256.peak / Math.max(1e-12, qa128.peak);
  assert.ok(Math.abs(aRatio - 1) < 0.03, `Analytic scaled vortex peak must be strictly resolution-invariant across G=128/256 (ratio=${aRatio.toFixed(4)})`);

  // High-density ℓ=0 Gaussian blob and vacuum must quote to exact zero (no false positives)
  const blobRe = new Float64Array(128 * 128), blobIm = new Float64Array(128 * 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const dx = x - 64, dy = y - 64;
      blobRe[y * 128 + x] = 2.4 * Math.exp(-(dx * dx + dy * dy) / (2 * 10 * 10));
    }
  }
  const qBlob = quoteDivisorToKernel(blobRe, blobIm, 128);
  assert.ok(qBlob.peak < 1e-14, `Non-chiral ℓ=0 blob must yield vanishing peak (<1e-14), got ${qBlob.peak}`);
  assert.equal(qBlob.gateVal, 0);
  const qVac = quoteDivisorToKernel(new Float64Array(128 * 128), new Float64Array(128 * 128), 128);
  assert.equal(qVac.peak, 0);
  assert.equal(qVac.gateVal, 0);

  // 3) D₃ Homoiconic Round-Trip at live G=256 (with artificial Goldstone drift (-3,+1) like live GPU!):
  //    Eval(D₃) -> shift (-3,+1) on +1 / (+3,+1) on -1 -> Quote(P2, impulse=true, recenter=true) -> exact canonical subgroup + Quine f⊛f stability -> 6 chiral rings (+3 -3, deg 0)
  const seedD3 = relaxVortexRing({ G: 256, alpha: 0.03, Ul: 0.12, Unl: 0.68, sigma: 12, N0: 1500, ell: 1, maxIter: 180 });
  const d3Run = runAlgCalcLab({ G: 256, preset: 5, kernel: "ramp", seedRing: seedD3, sigma: 12, N0: 1500, nCap: 9800, T: 140 });
  assert.equal(d3Run.divisor.terms.length, 6);
  // Shift the +1 half (y in [64,192)) by (-3,+1) and -1 half by (+3,+1) to simulate exact C[T^2]⋊Z_2 Goldstone drift!
  const drRe = new Float64Array(256 * 256), drIm = new Float64Array(256 * 256);
  for (let y = 0; y < 256; y++) {
    const isPlusBand = y >= 64 && y < 192;
    const dx = isPlusBand ? -3 : 3, dy = 1;
    const yy = (y + dy + 256) % 256;
    for (let x = 0; x < 256; x++) {
      const xx = (x + dx + 256) % 256;
      drRe[yy * 256 + xx] = d3Run.bRe[y * 256 + x];
      drIm[yy * 256 + xx] = d3Run.bIm[y * 256 + x];
    }
  }
  const qD3 = quoteDivisorToKernel(drRe, drIm, 256, { impulse: true, recenter: true });
  assert.ok(Math.abs(qD3.anchorShift[0] - (-3)) < 0.25 && Math.abs(qD3.anchorShift[1] - 1) < 0.25, `Canonical sub-pixel recentering must recover Goldstone drift [-3, 1], got ${JSON.stringify(qD3.anchorShift)}`);
  assert.equal(qD3.plusSpots.length, 3, `Quote(D₃, impulse+recenter) must extract 3 holomorphic +1 spots, got ${qD3.plusSpots.length}`);
  assert.equal(qD3.minusSpots.length, 3, `Quote(D₃, impulse+recenter) must extract 3 mirror -1 spots, got ${qD3.minusSpots.length}`);
  assert.ok(qD3.pRe[0] > 0.8 * qD3.unitPeak, `Canonical recentered φ₊ must anchor identity at (0,0) (got ${qD3.pRe[0].toFixed(4)})`);
  const qFlat = measureBdgSpectralFlatness(qD3.pRe, qD3.pIm, qD3.mRe, qD3.mIm, 256);
  assert.ok(qFlat.hiKRatio > 0.88 && qFlat.isFlat, `Sub-pixel Lanczos-3 Quote(D₃) must preserve flat k-spectrum (hiKRatio>0.88), got ${qFlat.hiKRatio.toFixed(4)}`);
  // Verify 60 consecutive Quine f⊛f steps stay locked at exact 3+3 spots with hEff ≈ 6 (zero coset explosion!)
  let qpR = Float64Array.from(qD3.pRe), qpI = Float64Array.from(qD3.pIm);
  let qmR = Float64Array.from(qD3.mRe), qmI = Float64Array.from(qD3.mIm);
  let lastQuineH = 0;
  for (let k = 0; k < 60; k++) {
    const qr = quineSelfAppStep(qpR, qpI, qmR, qmI, 256, { kernel: "ramp", gamma: 0.5, purify: 0.5, unitPeak: qD3.unitPeak });
    qpR = qr.pRe; qpI = qr.pIm; qmR = qr.mRe; qmI = qr.mIm; lastQuineH = qr.hEff;
  }
  assert.ok(lastQuineH > 5.5 && lastQuineH < 6.5, `60 Quine f⊛f steps after sub-pixel Quote(D₃) must keep hEff≈6 (got ${lastQuineH.toFixed(3)})`);
  assert.equal(extractKernelSpots(qpR, qpI, 256).length, 3, "60 Quine f⊛f steps after recentered Quote(D₃) must stay locked at 3 φ₊ spots");
  assert.equal(extractKernelSpots(qmR, qmI, 256).length, 3, "60 Quine f⊛f steps after recentered Quote(D₃) must stay locked at 3 φ₋ spots");
  const rtRun = runAlgCalcLab({
    G: 256, preset: 5, kernel: "ramp", seedRing: seedD3, initialKernel: qD3,
    quineInterval: 8, sigma: 12, N0: 1500, nCap: 9800, T: 140,
  });
  assert.equal(rtRun.divisor.terms.length, 6, `Homoiconic round-trip Eval(Quote(D₃)) + Quine f⊛f must regenerate 6 crisp chiral rings, got ${rtRun.divisor.terms.length}`);
  assert.equal(rtRun.divisor.plus, 3);
  assert.equal(rtRun.divisor.minus, 3);
  assert.equal(rtRun.divisor.deg, 0);
  // Also verify compact σ=6 D₃ at G=128 stays +3/-3/0:0 after Quote + 60 Quine steps (zero hEff inflation!)
  const seedD3s = relaxVortexRing({ G: 128, alpha: 0.03, Ul: 0.12, Unl: 0.68, sigma: 6, N0: 375, ell: 1, maxIter: 140 });
  const d3sRun = runAlgCalcLab({ G: 128, preset: 5, kernel: "ramp", seedRing: seedD3s, sigma: 6, N0: 375, nCap: 2450, T: 100 });
  const qD3s = quoteDivisorToKernel(d3sRun.bRe, d3sRun.bIm, 128, { impulse: true, recenter: true });
  let spR = qD3s.pRe, spI = qD3s.pIm, smR = qD3s.mRe, smI = qD3s.mIm, hS = 0;
  for (let k = 0; k < 60; k++) {
    const qr = quineSelfAppStep(spR, spI, smR, smI, 128, { kernel: "ramp", gamma: 0.5, purify: 0.5, unitPeak: qD3s.unitPeak });
    spR = qr.pRe; spI = qr.pIm; smR = qr.mRe; smI = qr.mIm; hS = qr.hEff;
  }
  assert.ok(hS > 5.5 && hS < 6.5, `Compact σ=6 D₃ Quote + 60 Quine steps must keep hEff≈6 (got ${hS.toFixed(3)})`);
  const rtSmall = runAlgCalcLab({
    G: 128, preset: 5, kernel: "ramp", seedRing: seedD3s,
    initialKernel: { pRe: spR, pIm: spI, mRe: smR, mIm: smI },
    quineInterval: 8, sigma: 6, N0: 375, nCap: 2450, T: 140,
  });
  assert.equal(rtSmall.divisor.plus, 3, `Compact σ=6 D₃ after Quote+Quine must stay +3 (got +${rtSmall.divisor.plus}/-${rtSmall.divisor.minus}/0:${rtSmall.divisor.zero})`);
  assert.equal(rtSmall.divisor.minus, 3);
  assert.equal(rtSmall.divisor.zero, 0);

  // 4) Zero-CPU Optical IF Gate (runHomoiconicIfLab): TRUE -> Z₃ (+3 -0, deg +3), FALSE -> DIPOLE_y (+1 -1, deg 0)
  const ifT = runHomoiconicIfLab({ G: 128, portB: 1, kernel: "ramp", T: 140 });
  assert.ok(ifT.gateVal > 0.95, `Homoiconic IF TRUE (portB=+1) must yield gateVal≈1, got ${ifT.gateVal}`);
  assert.equal(ifT.branchTaken, "THEN (Z₃)");
  assert.equal(ifT.p3Divisor.terms.length, 3, `IF TRUE branch must grow Z₃ (3 rings), got ${ifT.p3Divisor.terms.length}`);
  assert.equal(ifT.p3Divisor.plus, 3);
  assert.equal(ifT.p3Divisor.minus, 0);
  assert.equal(ifT.p3Divisor.deg, 3);

  const ifF = runHomoiconicIfLab({ G: 128, portB: -1, kernel: "ramp", T: 140 });
  assert.ok(ifF.gateVal < 0.05, `Homoiconic IF FALSE (portB=-1) must yield gateVal≈0, got ${ifF.gateVal}`);
  assert.equal(ifF.branchTaken, "ELSE (DIPOLE_y)");
  assert.equal(ifF.p3Divisor.terms.length, 2, `IF FALSE branch must grow DIPOLE_y (2 rings), got ${ifF.p3Divisor.terms.length}`);
  assert.equal(ifF.p3Divisor.plus, 1);
  assert.equal(ifF.p3Divisor.minus, 1);
  assert.equal(ifF.p3Divisor.deg, 0);

  // Verify applyIfGateKernel convex mux directly
  const kThen = buildBdgKernel(64, { preset: 2, kernel: "ramp" });
  const kElse = buildBdgKernel(64, { plus: [[0, 0]], minus: [[0, 0.5]], kernel: "ramp" });
  const mux1 = applyIfGateKernel(1.0, kThen, kElse, 64);
  const mux0 = applyIfGateKernel(0.0, kThen, kElse, 64);
  assert.equal(mux1.g, 1);
  assert.equal(mux0.g, 0);
  assert.ok(Math.abs(mux1.pRe[0] - kThen.pRe[0]) < 1e-12 && Math.abs(mux0.mRe[32 * 64] - kElse.mRe[32 * 64]) < 1e-12);

  // 5) Wave-Native Autonomous Halting Counter Machine (n = 0, 1, 2, 3 -> 0 -> HALT with zero CPU if on ring count)
  for (const nInit of [0, 1, 2, 3]) {
    const cm = runWaveCounterMachine({ G: 128, n: nInit, maxCycles: 4 });
    assert.equal(cm.haltedCleanly, true, `Counter machine n=${nInit} must halt cleanly`);
    assert.equal(cm.finalAcc.deg, nInit, `Counter machine n=${nInit} must accumulate exact deg=${nInit}, got ${cm.finalAcc.deg}`);
    assert.equal(cm.finalCounter.deg, 0, `Counter machine n=${nInit} must drain counter to deg=0, got ${cm.finalCounter.deg}`);
    const expGates = Array.from({ length: 4 }, (_, k) => (k < nInit ? 1 : 0));
    assert.deepEqual(cm.trace.map((c) => (c.gateVal >= 0.5 ? 1 : 0)), expGates, `Counter n=${nInit} gate sequence mismatch`);
  }

  // 6) Static GPU & UI wiring parity check for Phase 2
  const gpuSrc = fs.readFileSync(new URL("../public/ifs-gpu.js", import.meta.url), "utf8");
  for (const tok of [
    "GLSL_BDG_QUINE_LOWK_ROWS",
    "GLSL_BDG_QUINE_LOWK_COL",
    "GLSL_BDG_QUOTE_K",
    "GLSL_BDG_QUOTE_CURR",
    "GLSL_BDG_QUOTE_ANC_R",
    "GLSL_BDG_QUOTE_ANC_C",
    "GLSL_BDG_QUOTE_SHARP",
    "GLSL_BDG_QUOTE_SPLAT",
    "GLSL_BDG_IF_SCAN",
    "GLSL_BDG_IF_GATE",
    "applyEyeBdgQuote(",
    "setEyeBdgIfBranches(",
    "applyEyeBdgIfGate(",
    "texPair = null",
  ]) {
    assert.ok(gpuSrc.includes(tok), `ifs-gpu.js must define ${tok}`);
  }
  const appSrc = fs.readFileSync(new URL("../public/apps/ahc-mixed-radix.js", import.meta.url), "utf8");
  for (const tok of [
    'put("bcAg", 0, 14, 1)',
    'data-algact="quote"',
    "HOMOICONIC IF",
    "applyEyeBdgQuote",
    "setEyeBdgIfBranches",
    "applyEyeBdgIfGate",
    "Q₊(P2) optical gate",
    "IF branched target",
    "q.alg.length <= 11",
    "Math.max(-2, Math.min(NS - 1, Math.round(+q.alg[0])))",
    "Math.max(-1, Math.min(NS - 1, Math.round(+q.alg[1])))",
    "Math.max(0, Math.min(14, Math.round(+q.alg[5])))",
    "((q.bcN | 0) === 67 || (q.bcN | 0) === 68) && [1, 2, 3, 4].includes(_viewSlot)",
    "zero / empty field (‖ψ‖ = 0)",
    'impulse: _algK === "ramp", recenter: true',
    "Math.round((agB < 0 ? 2600 : 3900) * Math.pow(sg0 / 12, 2))",
    "Math.round(120 * Math.max(1, G / 128))",
    "Math.min(_topoAlgSigma(G), 0.15 * _aSig)",
    "bcAg: nextP, bcAgB: nextB",
  ]) {
    assert.ok(appSrc.includes(tok), `ahc-mixed-radix.js must wire ${tok}`);
  }
  assert.ok(
    gpuSrc.includes("int rs = max(3, min(u_G / 4, (7 * u_G + 64) / 128));"),
    "GLSL_BDG_MIX must scale rSat linearly with grid resolution G (no hard 7px clamp at G=256)"
  );

  // 7) Runtime mock-GL execution check for Phase 2 GPU methods
  const { IFSGpu } = await import("../public/ifs-gpu.js");
  const mockGl = new Proxy({}, { get: () => () => 1 });
  const gpu = Object.create(IFSGpu.prototype);
  Object.assign(gpu, {
    _gl: mockGl, _G: 64, _eyeSrc: "A", _eyeA: "eA", _eyeB: "eB",
    _opDotFbo: "fbo", _opDotTex: "dotTex", _opSclA: "sclA", _opSclAFbo: "sclAFbo", _opSclB: "sclB", _opSclBFbo: "sclBFbo", _vao: "vao",
    _progFilmCopy: "copy", _progEnergyRows: "erows", _u: { energyRows: { a: 1, G: 2 } },
    _slotEye: {
      1: { A: "vA", B: "vB", fA: "vfA", fB: "vfB", src: "A", primed: true },
      2: { A: "p1A", B: "p1B", fA: "p1fA", fB: "p1fB", src: "A", primed: true },
      3: { A: "p2A", B: "p2B", fA: "p2fA", fB: "p2fB", src: "A", primed: true },
    },
    _compileStep: () => ({}), _makePsiTex: () => ["tex", "fbo"],
    _nlPass: (_p, _f, _t, bind) => { if (bind) bind(); },
    _eyePass: (_p, _t, bind) => { if (bind) bind(); },
    _fft2dS: () => {}, _sepMatS: () => {}, _rowsVp: () => {}, _opColFinish: () => {},
    opCycleInit: () => {}, _scB: () => {}, _scE: () => {}, dropFilm: () => {}, markEyeSlotPrimed: () => {},
  });
  const okQ = gpu.applyEyeBdgQuote(3, 2, 1, { originX: 32, originY: 32, unitPeak: 1 });
  assert.equal(okQ, true);
  const okQImp = gpu.applyEyeBdgQuote(3, 2, 1, { originX: 32, originY: 32, unitPeak: 1, impulse: true, recenter: true });
  assert.equal(okQImp, true);
  const fz = new Float32Array(2 * 64 * 64);
  assert.equal(gpu.setEyeBdgIfBranches(fz, fz, fz, fz), true);
  const mux = gpu.applyEyeBdgIfGate(1, { unitPeak: 1 });
  assert.ok(mux && mux.pTex && mux.mTex && mux.keyTag);
  gpu.applyEyeBdgConv(-1, -1, 1.5, 6.0, 0.2, 4800, 1, 0.001, null, null, mux);
});

test("Phase 1: Medium-Wide Dual-Resolution Rayleigh-Quotient Core & Persistent Crystal Memory", async () => {
  // 1) Hilbert-space Rayleigh quotient invariants: U(1) Procrustes phase alignment + optimal L2 contraction
  const M = 64;
  const wR = new Float64Array(M), wI = new Float64Array(M);
  const zR = new Float64Array(M), zI = new Float64Array(M);
  const theta = 1.2345, amp = 0.72;
  const cs = Math.cos(theta), sn = Math.sin(theta);
  for (let i = 0; i < M; i++) {
    const a = Math.sin(0.31 * i + 0.2), b = Math.cos(0.19 * i - 0.4);
    wR[i] = a; wI[i] = b;
    zR[i] = amp * (cs * a - sn * b);
    zI[i] = amp * (sn * a + cs * b);
  }
  const ray = computeRayleighQuotient(wR, wI, zR, zI);
  assert.ok(Math.abs(ray.lamRe - amp * cs) < 1e-12, `expected lamRe=${amp * cs}, got ${ray.lamRe}`);
  assert.ok(Math.abs(ray.lamIm - amp * sn) < 1e-12, `expected lamIm=${amp * sn}, got ${ray.lamIm}`);
  // Near-orthogonal fields must contract cleanly (‖λ*·w − z‖₂ ≤ ‖z‖₂) with zero blowup
  const oR = new Float64Array(M), oI = new Float64Array(M);
  for (let i = 0; i < M; i++) { oR[i] = Math.cos((2 * Math.PI * 3 * i) / M); oI[i] = Math.sin((2 * Math.PI * 3 * i) / M); }
  const qR = new Float64Array(M), qI = new Float64Array(M);
  for (let i = 0; i < M; i++) { qR[i] = Math.cos((2 * Math.PI * 7 * i) / M); qI[i] = Math.sin((2 * Math.PI * 7 * i) / M); }
  const rayOrth = computeRayleighQuotient(oR, oI, qR, qI);
  assert.ok(Math.hypot(rayOrth.lamRe, rayOrth.lamIm) < 1e-12, "orthogonal fields must yield λ* = 0 (no 1/‖w‖ blowup)");

  // 2) Von Neumann-stable 4×4 Catmull-Rom sampler: partition of unity, integer Dirac identity, global max|H| ≤ 1
  for (let fi = 0; fi <= 20; fi++) {
    const f = fi / 20;
    const sumW = catmullRomWeight(f + 1) + catmullRomWeight(f) + catmullRomWeight(f - 1) + catmullRomWeight(f - 2);
    assert.ok(Math.abs(sumW - 1) < 1e-14, `Catmull-Rom partition of unity broken at f=${f}: ${sumW}`);
  }
  let globalMaxH = 0, ringBandMin = 1;
  for (let fi = 0; fi <= 40; fi++) {
    const f = fi / 40;
    const idx = [-1, 0, 1, 2];
    const w = idx.map((d) => catmullRomWeight(f - d));
    for (let m = 0; m <= 128; m++) {
      const k = (m / 128) * Math.PI;
      let reH = 0, imH = 0;
      for (let j = 0; j < 4; j++) {
        const ph = -k * (idx[j] - f);
        reH += w[j] * Math.cos(ph); imH += w[j] * Math.sin(ph);
      }
      const mag = Math.hypot(reH, imH);
      if (mag > globalMaxH) globalMaxH = mag;
      if (m === 32 && mag < ringBandMin) ringBandMin = mag;
    }
  }
  assert.ok(globalMaxH <= 1 + 1e-12, `Catmull-Rom must be strictly von Neumann stable (max|H| ≤ 1), got ${globalMaxH}`);
  assert.ok(ringBandMin > 0.99, `Catmull-Rom ring passband |H(π/4)| must stay > 0.99, got ${ringBandMin}`);

  // Exact 1-tap Dirac identity at integer coordinates
  const Gsmall = 16;
  const fR = new Float64Array(Gsmall * Gsmall), fI = new Float64Array(Gsmall * Gsmall);
  fR[5 * Gsmall + 9] = 3.25; fI[5 * Gsmall + 9] = -1.75;
  const [sr, si] = sampleFieldCatmullRom(fR, fI, Gsmall, 9.0, 5.0, true);
  assert.equal(sr, 3.25); assert.equal(si, -1.75);

  // 3) Persistent Crystal Memory (V_ifs = 0): both 4-DIPOLE (integer) and Z3 (fractional G/3) hold exact
  //    topological charges, equalized ring masses, and ZERO stray vacuum vortices with ZERO external terrain!
  const G = 128;
  const cfg = { G, alpha: 0.03, Ul: 0.12, Unl: 0.68, sigma: 12, N0: 1309, ell: 1 };
  const seed = relaxVortexRing({ ...cfg, maxIter: 220 });

  // 3a) 4-DIPOLE (V_ifs = 0 for +2000 beats = T 400 after nucleation)
  const pDip = cavityMapsForPreset(G, 7);
  const nucDip = runReplicationLab({
    ...cfg, seedRing: seed, gain: [0.018, 6.0, 0.004], nCap: 6800, dt: 0.2, T: 300, everyT: 300, rep: null,
    terrain: { mu: buildIfsTerrain(G, { mode: pDip.terrainMode }), V: 0.08 },
    cavity: { maps: pDip.maps, kappa: 1.5, torus: true },
  });
  const heldDip = runReplicationLab({
    ...cfg, seedRing: { ...seed, re: nucDip.re, im: nucDip.im }, gain: [0.018, 6.0, 0.004], nCap: 6800, dt: 0.2, T: 400, everyT: 400, rep: null,
    terrain: null, cavity: { maps: pDip.maps, kappa: 1.5, torus: true },
  });
  assert.equal(heldDip.finalState.clouds.length, 4, "4-DIPOLE must retain all 4 rings with V_ifs = 0");
  assert.deepEqual(heldDip.finalState.clouds.map((c) => c.w).sort((a, b) => a - b), [-1, -1, 1, 1], "4-DIPOLE must preserve exact (+1,+1,-1,-1) chirality with V_ifs = 0");
  assert.equal(heldDip.finalState.vortices.plus, 2);
  assert.equal(heldDip.finalState.vortices.minus, 2);
  const dMin = Math.min(...heldDip.finalState.clouds.map((c) => c.m));
  const dMax = Math.max(...heldDip.finalState.clouds.map((c) => c.m));
  assert.ok(dMin > 1100 && (dMax - dMin) / dMax < 0.01, `4-DIPOLE V_ifs=0 masses must stay equalized: ${dMin.toFixed(1)}..${dMax.toFixed(1)}`);

  // 3b) Z3 TRIANGLE (fractional G/3, V_ifs = 0 for +2000 beats = T 400 after nucleation)
  const pZ3 = cavityMapsForPreset(G, 8);
  const nucZ3 = runReplicationLab({
    ...cfg, seedRing: seed, gain: [0.018, 6.0, 0.004], nCap: 5100, dt: 0.2, T: 300, everyT: 300, rep: null,
    terrain: { mu: buildIfsTerrain(G, { mode: pZ3.terrainMode }), V: 0.08 },
    cavity: { maps: pZ3.maps, kappa: 1.2, torus: true },
  });
  const heldZ3 = runReplicationLab({
    ...cfg, seedRing: { ...seed, re: nucZ3.re, im: nucZ3.im }, gain: [0.018, 6.0, 0.004], nCap: 5100, dt: 0.2, T: 400, everyT: 400, rep: null,
    terrain: null, cavity: { maps: pZ3.maps, kappa: 1.2, torus: true },
  });
  assert.equal(heldZ3.finalState.clouds.length, 3, "Z3 must retain all 3 rings with V_ifs = 0");
  assert.deepEqual(heldZ3.finalState.clouds.map((c) => c.w), [1, 1, 1], "Z3 must preserve (+1,+1,+1) chirality with V_ifs = 0");
  assert.equal(heldZ3.finalState.vortices.plus, 3, "Z3 V_ifs=0 must have zero stray positive vortices");
  assert.equal(heldZ3.finalState.vortices.minus, 0, "Z3 V_ifs=0 must have zero stray negative vortices");
  const zMin = Math.min(...heldZ3.finalState.clouds.map((c) => c.m));
  const zMax = Math.max(...heldZ3.finalState.clouds.map((c) => c.m));
  assert.ok(zMin > 1100 && (zMax - zMin) / zMax < 0.01, `Z3 V_ifs=0 masses must stay equalized: ${zMin.toFixed(1)}..${zMax.toFixed(1)}`);

  // 4) Static GPU shader parity + zero-CPU shared helpers + runtime mock-GL verification
  const gpuSrc = fs.readFileSync(new URL("../public/ifs-gpu.js", import.meta.url), "utf8");
  const appSrc = fs.readFileSync(new URL("../public/apps/ahc-mixed-radix.js", import.meta.url), "utf8");
  for (const tok of [
    "_reduceEyeEnergy(",
    "reduceRayleigh(",
    "const GLSL_CAV_RAW",
    "vec2 sampleCR(vec2 y)",
    "abs(y.x - ry.x) < 1e-4 && abs(y.y - ry.y) < 1e-4",
    "float pinGate = pinT * pinT * (3.0 - 2.0 * pinT);",
    "if (lamMag > 1.0) lam /= lamMag;",
    "this.reduceRayleigh(",
    "this._reduceEyeEnergy(",
  ]) {
    assert.ok(gpuSrc.includes(tok), `ifs-gpu.js must include Phase 1 token: ${tok}`);
  }
  assert.ok(appSrc.includes("GPU dual-res Rayleigh"), "ahc-mixed-radix.js must expose Phase 1 dual-res Rayleigh telemetry");

  const { IFSGpu } = await import("../public/ifs-gpu.js");
  const mockGl = new Proxy({}, { get: () => () => 1 });
  const gpu = Object.create(IFSGpu.prototype);
  Object.assign(gpu, {
    _gl: mockGl, _G: 64, _eyeSrc: "A", _eyeA: "eA", _eyeB: "eB",
    _opDotFbo: "fbo", _opDotTex: "dotTex", _opSclA: "sclA", _opSclAFbo: "sclAFbo", _opSclB: "sclB", _opSclBFbo: "sclBFbo", _vao: "vao",
    _progEnergyRows: "erows", _u: { energyRows: { a: 1, G: 2 } },
    _compileStep: () => ({}), _makePsiTex: () => ["tex", "fbo"],
    _nlPass: (_p, _f, _t, bind) => { if (bind) bind(); },
    _eyePass: (_p, _t, bind) => { if (bind) bind(); },
    _rowsVp: () => {}, _opColFinish: () => {}, opCycleInit: () => {}, _scB: () => {}, _scE: () => {},
  });
  assert.equal(gpu._reduceEyeEnergy("eA", "A"), "sclA");
  assert.equal(gpu.reduceRayleigh("wTex", "eA", "B"), "sclB");
  gpu.applyEyeStimGain(0.018, 6.0, 0.004, 0.2, 6800);
  gpu.applyEyeCavityCouple(pDip.maps, 1.5, 6.0, 0.2, 6800, 1, 0);
  gpu.applyEyeCavityCouple(pZ3.maps, 1.2, 6.0, 0.2, 5100, 1, 1);
  // Direct single-step smoke check of CPU applyCavityCoupleStep parity
  const stepInfo = applyCavityCoupleStep(Float64Array.from(heldDip.re), Float64Array.from(heldDip.im), G, {
    maps: pDip.maps, kappa: 1.5, nb: 6.0, dt: 0.2, nCap: 6800, torus: true, onlyGrow: false,
  });
  assert.ok(stepInfo && stepInfo.pinGate > 0.9 && stepInfo.rayleigh && stepInfo.rayleigh.wNorm2 > 1000);
});

test("Phase 3: Higher Non-Abelian & Wallpaper Optical Circuits (C₄/p4, p4g/D₄, & Act 68↔67 Fourier–Mukai Sheaf Circuit)", async () => {
  // 1) Exact 8-channel C[T²] ⋊ D₄ group algebra invariants
  const G32 = 32, N32 = G32 * G32;
  assert.equal(D4_MUL.length, 8);
  assert.equal(D4_INV.length, 8);
  // Group axioms: associativity, inverses, R90^4 = I, Mx * R90 * Mx = R270 (non-abelian)
  for (let a = 0; a < 8; a++) {
    assert.equal(D4_MUL[a][D4_INV[a]], 0, `D4 inverse check failed for g=${a}`);
    for (let b = 0; b < 8; b++) {
      for (let c = 0; c < 8; c++) {
        assert.equal(D4_MUL[D4_MUL[a][b]][c], D4_MUL[a][D4_MUL[b][c]], "D4 multiplication must be associative");
      }
    }
  }
  assert.equal(D4_MUL[4][D4_MUL[1][4]], 3, "M_x · R_90 · M_x must equal R_270");
  // d4PermK inverse consistency: applying g then g⁻¹ returns exact original k-index
  for (let g = 0; g < 8; g++) {
    const q1 = d4PermK(7, 11, G32, g);
    const q2 = d4PermK(q1 % G32, Math.floor(q1 / G32), G32, D4_INV[g]);
    assert.equal(q2, 11 * G32 + 7, `d4PermK(g) ∘ d4PermK(g⁻¹) must be identity for g=${g}`);
  }
  const opR90 = buildD4Operator(G32, { 1: [[0, 0]] });
  const opMx = buildD4Operator(G32, { 4: [[0, 0]] });
  const opId = buildD4Operator(G32, { 0: [[0, 0]] });
  const opR180 = composeD4Operators(opR90, opR90, G32);
  const opR360 = composeD4Operators(opR180, opR180, G32);
  let errR4 = 0;
  for (let c = 0; c < 8; c++) {
    for (let i = 0; i < N32; i++) {
      errR4 = Math.max(errR4, Math.abs(opR360.re[c][i] - opId.re[c][i]), Math.abs(opR360.im[c][i] - opId.im[c][i]));
    }
  }
  assert.ok(errR4 < 1e-12, `R_90^4 must equal identity to machine precision (err=${errR4.toExponential(2)})`);
  const commD4 = measureD4Commutator(opR90, opMx, G32);
  assert.ok(Math.abs(commD4.relComm - Math.SQRT2) < 1e-9, `‖[R_90, M_x]‖_rel must equal √2, got ${commD4.relComm}`);
  // Haar projector P_D4 = (1/8) Σ_g U_g satisfies P_D4^2 = P_D4 and matches applyD4Operator functoriality
  const haarCh = {};
  for (let g = 0; g < 8; g++) haarCh[g] = [[0, 0, 0.125]];
  const opHaar = buildD4Operator(G32, haarCh);
  const opHaar2 = composeD4Operators(opHaar, opHaar, G32);
  let errIdem = 0;
  for (let c = 0; c < 8; c++) {
    for (let i = 0; i < N32; i++) {
      errIdem = Math.max(errIdem, Math.abs(opHaar2.re[c][i] - opHaar.re[c][i]), Math.abs(opHaar2.im[c][i] - opHaar.im[c][i]));
    }
  }
  assert.ok(errIdem < 1e-12, `Haar projector P_D4 must satisfy P² = P (err=${errIdem.toExponential(2)})`);
  const testRe = new Float64Array(N32), testIm = new Float64Array(N32);
  for (let i = 0; i < N32; i++) { testRe[i] = Math.sin(0.17 * i + 0.3); testIm[i] = Math.cos(0.13 * i - 0.5); }
  const a1 = applyD4Operator(composeD4Operators(opMx, opR90, G32), testRe, testIm, G32);
  const a2Mid = applyD4Operator(opR90, testRe, testIm, G32);
  const a2 = applyD4Operator(opMx, a2Mid.re, a2Mid.im, G32);
  let errAct = 0;
  for (let i = 0; i < N32; i++) errAct = Math.max(errAct, Math.abs(a1.re[i] - a2.re[i]), Math.abs(a1.im[i] - a2.im[i]));
  assert.ok(errAct < 1e-11, `C[T²] ⋊ D₄ action must be strictly functorial (err=${errAct.toExponential(2)})`);

  // 2) Presets 9, 10, 11 metadata
  assert.equal(ALG_PRESETS[9].key, "c4_tetrad");
  assert.equal(ALG_PRESETS[9].sym, 1);
  assert.equal(ALG_PRESETS[10].key, "p4g_wallpaper");
  assert.equal(ALG_PRESETS[10].sym, 2);
  assert.equal(ALG_PRESETS[11].key, "fm_sheaf_circuit");
  assert.equal(ALG_PRESETS[11].cohBridge, true);
  assert.equal(ALG_PRESETS[11].cohD, 3);

  // 3) Preset 9 (C₄/p4 spin-1 chiral tetrad) & Preset 10 (p4g/D₄ order-8 wallpaper) rigid crystal lock
  const G = 128;
  const baseCfg = { G, alpha: 0.03, Ul: 0.12, Unl: 0.68, sigma: 12, N0: 1500, ell: 1 };
  const seedRing = relaxVortexRing({ ...baseCfg, maxIter: 200 });

  const rC4 = runAlgCalcLab({
    ...baseCfg, seedRing, preset: 9, sym: 1, kernel: "ramp",
    seedShift: [0.25, 0.25], nCap: 6800, T: 220,
  });
  assert.equal(rC4.divisor.terms.length, 4, `Preset 9 (C₄/p4) must lock 4 rings, got ${rC4.divisor.terms.length}`);
  assert.equal(rC4.divisor.plus, 4, `Preset 9 (C₄/p4) must hold +4 −0 chirality, got +${rC4.divisor.plus} -${rC4.divisor.minus}`);
  assert.equal(rC4.divisor.minus, 0);
  assert.equal(rC4.divisor.deg, 4);
  const c4Masses = rC4.divisor.terms.map((t) => t.m);
  assert.ok((Math.max(...c4Masses) - Math.min(...c4Masses)) / Math.max(...c4Masses) < 0.02, `C₄ tetrad masses must equalize: ${c4Masses}`);

  const rP4g = runAlgCalcLab({
    ...baseCfg, seedRing, preset: 10, sym: 2, kernel: "ramp",
    seedShift: [0.25, 0.25], nCap: 6800, T: 220,
  });
  assert.equal(rP4g.divisor.terms.length, 4, `Preset 10 (p4g/D₄) must lock 4 wallpaper rings, got ${rP4g.divisor.terms.length}`);
  assert.equal(rP4g.divisor.plus, 2, `Preset 10 (p4g/D₄) must hold +2 −2 checkerboard, got +${rP4g.divisor.plus} -${rP4g.divisor.minus}`);
  assert.equal(rP4g.divisor.minus, 2);
  assert.equal(rP4g.divisor.deg, 0);
  const p4gMasses = rP4g.divisor.terms.map((t) => t.m);
  assert.ok((Math.max(...p4gMasses) - Math.min(...p4gMasses)) / Math.max(...p4gMasses) < 0.02, `p4g wallpaper masses must equalize: ${p4gMasses}`);

  // 4) Preset 11 (Act 68 ↔ Act 67 Fourier–Mukai Sheaf Circuit):
  //    5-tap parabolic sub-pixel skyscraper quote + Chern-exact deg D(P2) = c₁(O_E(d; θ)) = d
  const fmSeedP = relaxVortexRing({ G, alpha: 0.03, Ul: 0.12, Unl: 0.68, sigma: 10, N0: 1500, ell: 1, maxIter: 200 });
  const fmSeedM = relaxVortexRing({ G, alpha: 0.03, Ul: 0.12, Unl: 0.68, sigma: 10, N0: 1500, ell: -1, maxIter: 200 });
  const exactZ3Y = buildBdgKernel(G, { kernel: "ramp", plus: [[0, 0], [0, 1 / 3], [0, 2 / 3]], minus: [] });
  for (const tc of [
    { d: 3, nCap: 4500, seed: fmSeedP, expPlus: 3, expMinus: 0 },
    { d: -3, nCap: 4500, seed: fmSeedM, expPlus: 0, expMinus: 3 },
    { d: 2, nCap: 3400, seed: fmSeedP, expPlus: 2, expMinus: 0 },
  ]) {
    const th = buildJacobiTheta(G, tc.d, 0, [0, 0]);
    const sky = buildSkyscraperCoker(th.re, th.im, G);
    const qSky = quoteSkyscraperToKernel(sky.re, sky.im, G, { sign: 1, recenter: true });
    assert.equal(qSky.spots, Math.abs(tc.d), `quoteSkyscraperToKernel(d=${tc.d}) must extract ${Math.abs(tc.d)} exact zero spots, got ${qSky.spots}`);
    assert.equal(qSky.plusSpots.length, Math.abs(tc.d));
    // Verify parabolic sub-pixel + Catmull-Rom kernel matches exact infinite-sinc Fourier-ramp Z₃_y (analytic corr ≈ 0.958)
    // AND satisfies strict Von Neumann spectral contractivity max|φ̂₊(k_y)| / DC ≤ 1.000000 (zero vacuum stripe growth!)
    if (Math.abs(tc.d) === 3) {
      let dot = 0, nA = 0, nB = 0;
      for (let i = 0; i < G * G; i++) {
        dot += qSky.pRe[i] * exactZ3Y.pRe[i];
        nA += qSky.pRe[i] * qSky.pRe[i];
        nB += exactZ3Y.pRe[i] * exactZ3Y.pRe[i];
      }
      const corr = dot / Math.sqrt(Math.max(1e-30, nA * nB));
      assert.ok(corr > 0.95, `Parabolic+Catmull-Rom skyscraper quote for d=${tc.d} must correlate >0.95 with exact Fourier-ramp Z₃_y (got ${corr.toFixed(5)})`);
      let dc = 0, maxMag = 0;
      for (let y = 0; y < G; y++) dc += qSky.pRe[y * G];
      for (let ky = 0; ky < G; ky++) {
        let re = 0, im = 0;
        for (let y = 0; y < G; y++) {
          const ang = (-2 * Math.PI * ky * y) / G;
          re += qSky.pRe[y * G] * Math.cos(ang);
          im += qSky.pRe[y * G] * Math.sin(ang);
        }
        maxMag = Math.max(maxMag, Math.hypot(re, im));
      }
      assert.ok(maxMag / dc <= 1 + 1e-12, `Quoted skyscraper kernel must be strictly Von Neumann contractive (max|φ̂|/DC=${(maxMag / dc).toFixed(8)})`);
    }
    const rFm = runAlgCalcLab({
      G, alpha: 0.03, Ul: 0.12, Unl: 0.68, sigma: 10, N0: 1500, ell: tc.d > 0 ? 1 : -1,
      seedRing: tc.seed, preset: 11, sym: 0, kernel: "ramp",
      initialKernel: qSky, nCap: tc.nCap, T: 220,
    });
    assert.equal(rFm.divisor.deg, tc.d, `FM-Sheaf circuit d=${tc.d} must lock exact deg D(P2) = c₁ = ${tc.d}, got ${rFm.divisor.deg}`);
    assert.equal(rFm.divisor.plus, tc.expPlus);
    assert.equal(rFm.divisor.minus, tc.expMinus);
  }

  // 5) Static GPU & UI wiring parity + Mock-GL runtime verification for Phase 3
  const gpuSrc = fs.readFileSync(new URL("../public/ifs-gpu.js", import.meta.url), "utf8");
  for (const tok of [
    "uniform int u_G, u_sym;",
    "u_sym == 1",
    "u_sym == 2",
    "GLSL_COH_SKY_CURR",
    "applyEyeCohSkyQuote(",
    "u_rCent <= 0",
    "u_nms == 2",
    "float catmullRom(float u)",
  ]) {
    assert.ok(gpuSrc.includes(tok), `ifs-gpu.js must define Phase 3 token: ${tok}`);
  }
  const appSrc = fs.readFileSync(new URL("../public/apps/ahc-mixed-radix.js", import.meta.url), "utf8");
  for (const tok of [
    'put("bcAg", 0, 14, 1)',
    'put("bcAgS", 0, 2, 1)',
    'data-algact="cycleSym"',
    'data-algact="cycleFmD"',
    'data-shact="toAlgCircuit"',
    "C₄ CHIRAL TETRAD",
    "p4g / D₄ WALLPAPER",
    "FM-SHEAF ㊻→㊺‴ CIRCUIT",
    "applyEyeCohSkyQuote",
    "seedFmSheaf",
    "seedShift",
    "p3b.fmSh.nPlus",
    "p3b.fmSh.nMinus",
  ]) {
    assert.ok(appSrc.includes(tok), `ahc-mixed-radix.js must wire Phase 3 token: ${tok}`);
  }

  const { IFSGpu } = await import("../public/ifs-gpu.js");
  const mockGl = new Proxy({}, { get: () => () => 1 });
  const gpu = Object.create(IFSGpu.prototype);
  Object.assign(gpu, {
    _gl: mockGl, _G: 64, _eyeSrc: "A", _eyeA: "eA", _eyeB: "eB",
    _opDotFbo: "fbo", _opDotTex: "dotTex", _opSclA: "sclA", _opSclAFbo: "sclAFbo", _opSclB: "sclB", _opSclBFbo: "sclBFbo", _vao: "vao",
    _progFilmCopy: "copy", _progEnergyRows: "erows", _u: { energyRows: { a: 1, G: 2 } },
    _slotEye: {
      1: { A: "vA", B: "vB", fA: "vfA", fB: "vfB", src: "A", primed: true },
      2: { A: "p1A", B: "p1B", fA: "p1fA", fB: "p1fB", src: "A", primed: true },
      3: { A: "p2A", B: "p2B", fA: "p2fA", fB: "p2fB", src: "A", primed: true },
      4: { A: "p3A", B: "p3B", fA: "p3fA", fB: "p3fB", src: "A", primed: true },
    },
    _compileStep: () => ({}), _makePsiTex: () => ["tex", "fbo"],
    _nlPass: (_p, _f, _t, bind) => { if (bind) bind(); },
    _eyePass: (_p, _t, bind) => { if (bind) bind(); },
    _fft2dS: () => {}, _sepMatS: () => {}, _rowsVp: () => {}, _opColFinish: () => {},
    opCycleInit: () => {}, _scB: () => {}, _scE: () => {}, dropFilm: () => {}, markEyeSlotPrimed: () => {},
  });
  for (const sym of [0, 1, 2]) {
    gpu.applyEyeBdgConv(2, 1, 1.5, 6.0, 0.2, 6800, 1, 0.001, null, null, null, sym);
  }
  assert.equal(gpu.applyEyeCohSkyQuote(4, 2, 1, { sign: 1, originX: 32, originY: 32, unitPeak: 1 }), true);
  assert.equal(gpu.applyEyeCohSkyQuote(4, 2, 1, { sign: -1, originX: 32, originY: 32, unitPeak: 1 }), true);
});

test("Phase 4: Relativistic Cross-Clock Wave Causality (dτ_src pacing, Horizon Freeze, Arrow Invariance, & Live Wiring)", () => {
  // 1) stepProperClockPacer exact remainder carry across rational & irrational clock dilations
  const beatTau = 0.812;
  const period = 4 * beatTau;
  const targetTau = 24 * beatTau; // expects exactly 6 fires independent of source clock rate
  for (const rate of [1.0, 0.5, 0.25, 1 / 3, 1 / Math.SQRT2, 2.0]) {
    const dtSub = (beatTau / 8) * rate;
    const steps = Math.round(targetTau / dtSub);
    let acc = 0, fires = 0;
    for (let s = 0; s < steps; s++) {
      const r = stepProperClockPacer(acc, dtSub, period);
      acc = r.accTau;
      fires += r.fired;
      assert.equal(r.frozen, false);
    }
    const elapsed = steps * dtSub;
    const expectedFires = Math.floor((elapsed + 1e-9 * period) / period);
    assert.equal(fires, expectedFires, `stepProperClockPacer failed exact fire count at rate=${rate} (got ${fires}, exp ${expectedFires})`);
  }

  // Causal Horizon Freeze: dtSrc = 0 emits 0 fires and preserves exact accumulator phase
  const frz = stepProperClockPacer(0.75 * period, 0, period);
  assert.equal(frz.fired, 0);
  assert.equal(frz.frozen, true);
  assert.ok(Math.abs(frz.accTau - 0.75 * period) < 1e-12);

  // 2) computeRedshiftTelemetry exact relativistic ratios & regimes
  const tSync = computeRedshiftTelemetry(0.1, 0.1, 10, 10);
  assert.equal(tSync.regime, "sync");
  assert.equal(tSync.redshift, 1);
  assert.equal(tSync.dilation, 1);
  const tRed = computeRedshiftTelemetry(0.05, 0.1, 5, 10);
  assert.equal(tRed.regime, "redshifted");
  assert.equal(tRed.redshift, 0.5);
  assert.equal(tRed.dilation, 2);
  assert.equal(tRed.deltaTau, 5);
  const tBlue = computeRedshiftTelemetry(0.2, 0.1, 20, 10);
  assert.equal(tBlue.regime, "blueshifted");
  assert.equal(tBlue.redshift, 2);
  assert.equal(tBlue.dilation, 0.5);
  const tFrz = computeRedshiftTelemetry(0, 0.1, 3, 15);
  assert.equal(tFrz.regime, "horizon-frozen");
  assert.equal(tFrz.frozen, true);
  assert.equal(tFrz.redshift, 0);

  // 3) stepRelativisticArrowField proper-time invariance (both "hop" and "lap" forms)
  const G16 = 16, N16 = G16 * G16;
  const srcF = buildJacobiTheta(G16, 2, 0, [0, 0]);
  for (const form of ["hop", "lap"]) {
    const runArrow = (rate) => {
      let dst = { re: new Float64Array(N16), im: new Float64Array(N16) };
      const totalTau = 1.6;
      const dtStep = 0.05 * rate;
      const nSteps = rate > 0 ? Math.round(totalTau / dtStep) : 32;
      for (let s = 0; s < nSteps; s++) {
        dst = stepRelativisticArrowField(srcF, dst, 0.4, dtStep, { ph: 0.3, form });
      }
      return dst;
    };
    const refA = runArrow(1.0);
    const halfA = runArrow(0.5);
    const qtrA = runArrow(0.25);
    const frzA = runArrow(0.0);
    let maxErrHalf = 0, maxErrQtr = 0, frzNorm = 0;
    for (let q = 0; q < N16; q++) {
      maxErrHalf = Math.max(maxErrHalf, Math.hypot(halfA.re[q] - refA.re[q], halfA.im[q] - refA.im[q]));
      maxErrQtr = Math.max(maxErrQtr, Math.hypot(qtrA.re[q] - refA.re[q], qtrA.im[q] - refA.im[q]));
      frzNorm += frzA.re[q] * frzA.re[q] + frzA.im[q] * frzA.im[q];
    }
    assert.ok(maxErrHalf < 1e-12, `Arrow (${form}) at 0.5× must match 1.0× at equal τ_src (err=${maxErrHalf.toExponential(2)})`);
    assert.ok(maxErrQtr < 1e-12, `Arrow (${form}) at 0.25× must match 1.0× at equal τ_src (err=${maxErrQtr.toExponential(2)})`);
    assert.equal(frzNorm, 0, `Arrow (${form}) at 0× must stay identically zero (horizon freeze)`);
  }

  // 4) End-to-end runRelativisticCrossClockLab invariance across heterogeneous clock rates
  const baseLab = runRelativisticCrossClockLab({ G: 32, rateSrc: 1.0, rateDst: 1.0, targetSrcTau: 12, d: 2 });
  assert.equal(baseLab.quineFires, 3);
  assert.equal(baseLab.cohCoolBeats, 12);
  assert.equal(baseLab.vnDecodeFires, 1);
  assert.equal(baseLab.cohDeg, 2);
  assert.ok(baseLab.cohNLL < 0.05, `Dolbeault O(+2) must cool near LLL (n_LL=${baseLab.cohNLL})`);
  assert.equal(baseLab.rel.regime, "sync");

  for (const rate of [0.5, 0.25, 2.0]) {
    const dil = runRelativisticCrossClockLab({ G: 32, rateSrc: rate, rateDst: 1.0, targetSrcTau: 12, d: 2 });
    assert.equal(dil.quineFires, baseLab.quineFires, `Quine fire count must be frame-invariant at rateSrc=${rate}`);
    assert.equal(dil.cohCoolBeats, baseLab.cohCoolBeats, `Dolbeault cool beats must be frame-invariant at rateSrc=${rate}`);
    assert.equal(dil.vnDecodeFires, baseLab.vnDecodeFires, `VN decode fires must be frame-invariant at rateSrc=${rate}`);
    assert.equal(dil.cohDeg, baseLab.cohDeg, `Chern degree must be frame-invariant at rateSrc=${rate}`);
    assert.ok(Math.abs(dil.cohNLL - baseLab.cohNLL) < 1e-12, `n_LL must match identically at equal τ_src (rate=${rate})`);
    assert.ok(Math.abs(dil.arrowNorm - baseLab.arrowNorm) < 1e-12, `Arrow norm must match identically at equal τ_src (rate=${rate})`);
    assert.ok(Math.abs(dil.rel.redshift - rate) < 1e-6, `Redshift z must equal ${rate}, got ${dil.rel.redshift}`);
    assert.equal(dil.rel.regime, rate < 1 ? "redshifted" : "blueshifted");
    // Kernel state itself must be bitwise-close identical at equal source proper time
    let kDiff = 0;
    for (let i = 0; i < 32 * 32; i++) {
      kDiff = Math.max(kDiff, Math.abs(dil.kCur.pRe[i] - baseLab.kCur.pRe[i]), Math.abs(dil.kCur.pIm[i] - baseLab.kCur.pIm[i]));
    }
    assert.ok(kDiff < 1e-12, `Quine kernel state must be invariant at equal τ_src (rate=${rate}, diff=${kDiff.toExponential(2)})`);
  }

  // Causal Horizon Freeze end-to-end: rateSrc = 0 => zero triggers, zero arrow flux, horizon-frozen telemetry
  const frzLab = runRelativisticCrossClockLab({ G: 32, rateSrc: 0.0, rateDst: 1.0, coordStepsIfFrozen: 64, d: 2 });
  assert.equal(frzLab.quineFires, 0);
  assert.equal(frzLab.cohCoolBeats, 0);
  assert.equal(frzLab.vnDecodeFires, 0);
  assert.equal(frzLab.arrowNorm, 0);
  assert.equal(frzLab.rel.regime, "horizon-frozen");
  assert.equal(frzLab.rel.frozen, true);

  // 5) Static GPU & UI wiring check in ahc-mixed-radix.js
  const appSrc = fs.readFileSync(new URL("../public/apps/ahc-mixed-radix.js", import.meta.url), "utf8");
  for (const tok of [
    "_cgSupportsDilatedSheaf",
    "_cgRelArrowEdges",
    "_topoStepClockPacer",
    "_topoRedshift",
    "_slotDtR",
    "relClock:",
    "relRead:",
    'data-vnact="cycleClock"',
    'data-algact="cycleClock"',
    'data-shact="cycleClock"',
    "HORIZON FROZEN",
  ]) {
    assert.ok(appSrc.includes(tok), `ahc-mixed-radix.js must wire Phase 4 token: ${tok}`);
  }
});

test("Phase 5: Native GoI Cyclic Feedback Ex(U, σ), Causal Horizon Freeze, and Cuntz O_4 Exponentials (!A)", () => {
  // 1) Presets 12 & 13 registered in ALG_PRESETS
  assert.equal(ALG_PRESETS[12].key, "goi_cyclic_ex");
  assert.equal(ALG_PRESETS[13].key, "goi_cuntz_exp");

  // 2) GoI Cyclic Feedback: single commuting shift generator r = T_{0,1/3} recirculated via P2 <-> P3
  //    σ = I -> Z₃ 3-ring crystal (deg +3); σ = T_{½,0}M_x and T_{½,½}M_x -> 6-ring chiral Z₆ crystal (+3 -3, deg 0)
  const rId = runGoiCyclicFeedbackLab({ G: 64, sigma: 0, rho: 0.84, linearIters: 96 });
  assert.equal(rId.contractive, true);
  assert.ok(rId.relErrVsExact < 1e-6, `σ=I iterative P2↔P3 cut must match exact Schur complement Ex(U,I) (<1e-6, got ${rId.relErrVsExact})`);
  assert.equal(rId.divisor.terms.length, 3, `σ=I must close Z₃ 3-ring orbit from single generator r, got ${rId.divisor.terms.length}`);
  assert.equal(rId.divisor.deg, 3, `σ=I Z₃ crystal must have deg +3, got ${rId.divisor.deg}`);

  const rMx = runGoiCyclicFeedbackLab({ G: 64, sigma: 1, rho: 0.84, linearIters: 96 });
  assert.equal(rMx.contractive, true);
  assert.ok(rMx.relErrVsExact < 1e-6, `σ=T_{½,0}M_x iterative cut must match exact Schur complement Ex(U,σ) (<1e-6, got ${rMx.relErrVsExact})`);
  assert.equal(rMx.divisor.terms.length, 6, `σ=T_{½,0}M_x must generate 6-ring chiral crystal from single generator r, got ${rMx.divisor.terms.length}`);
  assert.equal(rMx.divisor.plus, 3);
  assert.equal(rMx.divisor.minus, 3);
  assert.equal(rMx.divisor.deg, 0, `σ=T_{½,0}M_x chiral crystal must have deg 0, got ${rMx.divisor.deg}`);

  const rGl = runGoiCyclicFeedbackLab({ G: 64, sigma: 2, rho: 0.84, linearIters: 96 });
  assert.equal(rGl.contractive, true);
  assert.ok(rGl.relErrVsExact < 1e-6, `σ=T_{½,½}M_x iterative cut must match exact Ex(U,σ) (<1e-6, got ${rGl.relErrVsExact})`);
  assert.equal(rGl.divisor.terms.length, 6, `σ=T_{½,½}M_x must generate 6-ring hex chiral crystal, got ${rGl.divisor.terms.length}`);
  assert.equal(rGl.divisor.deg, 0);

  // Causal Horizon Freeze on cut port P3: cutFrozen = true -> 0 cut flux and single un-recirculated ring
  const rFrz = runGoiCyclicFeedbackLab({ G: 64, sigma: 0, rho: 0.84, linearIters: 32, cutFrozen: true });
  assert.equal(rFrz.cutFlux, 0, "frozen P3 cut port must emit 0 causal flux");
  assert.equal(rFrz.divisor.terms.length, 1, "frozen cut port must collapse cyclic Ex(U,σ) back to 1 un-recirculated ring");

  // 3) Cuntz O_4 C*-algebra axioms in BOTH spatial quadrants and spectral Brillouin bands
  for (const domain of ["spatial", "spectral"]) {
    const ax = verifyCuntzAxioms(32, domain);
    assert.ok(ax.maxIsoErr < 1e-13, `${domain} S_i* S_i = I violated: ${ax.maxIsoErr}`);
    assert.ok(ax.maxCrossErr < 1e-13, `${domain} S_i* S_j = 0 (i≠j) violated: ${ax.maxCrossErr}`);
    assert.ok(ax.completenessErr < 1e-13, `${domain} Σ S_i S_i* = I violated: ${ax.completenessErr}`);
    assert.ok(ax.maxUntouchedLeak < 1e-13, `${domain} incremental zero-bleed violated: ${ax.maxUntouchedLeak}`);
    assert.ok(ax.droppedResidual < 1e-13, `${domain} Weakening residual not zero: ${ax.droppedResidual}`);

    // End-to-end vortex register lab: Contraction [+1,-1,+1,-1] -> Weakening(Q2) + Flip(Q0) -> [-1,-1,0,-1]
    const lab = runGoiCuntzLab({ G: 64, domain });
    assert.deepEqual(lab.initWindings, [1, -1, 1, -1], `${domain} initial !A windings mismatch`);
    assert.deepEqual(lab.finalWindings, [-1, -1, 0, -1], `${domain} post-weaken+flip !A windings mismatch`);
    assert.ok(lab.maxBleed < 1e-13, `${domain} cross-aperture bleed must be < 1e-13, got ${lab.maxBleed}`);
  }

  // 4) Static UI & API wiring check in ahc-mixed-radix.js
  const appSrc = fs.readFileSync(new URL("../public/apps/ahc-mixed-radix.js", import.meta.url), "utf8");
  for (const tok of [
    "_cgInteractionGraph",
    "_cgIncrementalCone",
    "_topoCuntzDecode",
    "goiOp:",
    "goiRead:",
    "goiIncremental:",
    'data-algact="goiSigma"',
    'data-algact="goiExCompile"',
    'data-algact="cuntzDom"',
    'data-algact="cuntzFlip"',
    'data-algact="cuntzDrop"',
    'data-algact="cuntzDup"',
    "applyEyeGoiCutStep",
    "applyEyeGoiExCompile",
    "applyEyeGoiCuntzOp",
    'data-algact="whileN"',
    'data-algact="whileReset"',
    'data-algact="whileStep"',
    "applyEyeBdgWhileSeed",
    "applyEyeBdgWhileTick",
  ]) {
    assert.ok(appSrc.includes(tok), `ahc-mixed-radix.js must wire Phase 5 / Optical WHILE token: ${tok}`);
  }
  assert.equal(ALG_PRESETS[14]?.id, 14, "ALG_PRESETS[14] must define Optical WHILE preset");
  assert.ok(ALG_PRESETS[14]?.name.includes("OPTICAL WHILE"), "ALG_PRESETS[14] must be named OPTICAL WHILE");
});

test("Lab -> Medium Optical Unification: optBeamSuperpose (Gaussian & OAM ±1), one-way & mutual Kerr (op.xk), phase-conjugate healing, and proper-time gravimeter", () => {
  const G = 64, N = G * G;

  // 1) optBeamSuperpose: Gaussian carrier, torus wrap, peak-normalized OAM ±1 winding, and additive superposition
  const gRe = new Float64Array(N), gIm = new Float64Array(N);
  const bG = optBeamSuperpose(gRe, gIm, G, { cx: G - 1, cy: 0, w: 6, ell: 0, kx: 6, ky: -2, amp: 1.35, mode: 1 });
  assert.ok(Math.abs(bG.peakAmp - 1.35) < 1e-6, `Gaussian peak amplitude must equal 1.35, got ${bG.peakAmp}`);
  // Corner wrap symmetry: |(0, 0)| == |(G-2, 0)| since cx = G - 1
  const ampRight = Math.hypot(gRe[0], gIm[0]);
  const ampLeft = Math.hypot(gRe[G - 2], gIm[G - 2]);
  assert.ok(Math.abs(ampRight - ampLeft) < 1e-12, `Periodic torus wrap must be exact across boundary (${ampRight} vs ${ampLeft})`);
  // Carrier momentum peak check via Fourier inner product at (6, -2) vs (0, 0)
  const kProj = (kx, ky) => {
    let sr = 0, si = 0;
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      const th = -2 * Math.PI * (kx * x + ky * y) / G, c = Math.cos(th), s = Math.sin(th), q = y * G + x;
      sr += gRe[q] * c - gIm[q] * s; si += gRe[q] * s + gIm[q] * c;
    }
    return Math.hypot(sr, si);
  };
  assert.ok(kProj(6, -2) > 50 * kProj(0, 0), "Gaussian beam must carry exact momentum peak at (kx=6, ky=-2)");

  // Laguerre-Gaussian OAM ell = +1 and ell = -1: peak normalized, core zero, exact topological winding
  for (const ell of [+1, -1]) {
    const oRe = new Float64Array(N), oIm = new Float64Array(N);
    const info = optBeamSuperpose(oRe, oIm, G, { cx: G / 2, cy: G / 2, w: 6, ell, amp: 1.0, mode: 1 });
    assert.ok(Math.abs(info.peakAmp - 1.0) < 0.02, `OAM ℓ=${ell} peak must normalize to ~1.0, got ${info.peakAmp}`);
    const coreIdx = (G / 2) * G + (G / 2);
    assert.ok(Math.hypot(oRe[coreIdx], oIm[coreIdx]) < 1e-5, `OAM ℓ=${ell} vortex core must vanish at center`);
    const div = analyzeDivisor(oRe, oIm, G);
    assert.equal(div.deg, ell, `OAM ℓ=${ell} beam must carry exact winding degree ${ell}, got ${div.deg}`);
  }

  // Additive superposition mode=0 equals pointwise sum of individual beams
  const sRe = Float64Array.from(gRe), sIm = Float64Array.from(gIm);
  const p2Re = new Float64Array(N), p2Im = new Float64Array(N);
  optBeamSuperpose(p2Re, p2Im, G, { cx: 20, cy: 40, w: 5, ell: 1, kx: -3, ky: 2, amp: 0.8, mode: 1 });
  optBeamSuperpose(sRe, sIm, G, { cx: 20, cy: 40, w: 5, ell: 1, kx: -3, ky: 2, amp: 0.8, mode: 0 });
  let maxSupErr = 0;
  for (let q = 0; q < N; q++) {
    maxSupErr = Math.max(maxSupErr, Math.hypot(sRe[q] - (gRe[q] + p2Re[q]), sIm[q] - (gIm[q] + p2Im[q])));
  }
  assert.ok(maxSupErr < 1e-13, `Additive optbeam superposition must be exact (err=${maxSupErr})`);

  // 2) kerrCrossPhaseStep: exact pointwise density conservation, one-way non-destructive probe (xb=0), and mutual Kerr (xb=xk)
  const aRe = Float64Array.from(gRe), aIm = Float64Array.from(gIm);
  const bRe = Float64Array.from(p2Re), bIm = Float64Array.from(p2Im);
  const bReSnap = Float64Array.from(bRe), bImSnap = Float64Array.from(bIm);
  const densA0 = Float64Array.from({ length: N }, (_, q) => aRe[q] ** 2 + aIm[q] ** 2);
  const densB0 = Float64Array.from({ length: N }, (_, q) => bRe[q] ** 2 + bIm[q] ** 2);

  const oneWay = kerrCrossPhaseStep(aRe, aIm, bRe, bIm, G, { kappa: 1.4, xk: 1, xb: 0, dt: 0.25 });
  assert.equal(oneWay.oneWay, true, "xb=0 must activate true one-way non-destructive probe mode");
  assert.ok(oneWay.maxPhiA > 0.1, `One-way probe must phase-modulate field A (maxPhiA=${oneWay.maxPhiA})`);
  assert.equal(oneWay.maxPhiB, 0, "One-way probe xb=0 must impart zero phase kick onto B");
  for (let q = 0; q < N; q++) {
    assert.equal(bRe[q], bReSnap[q], `One-way probe must leave ψ_B.re bit-identical at cell ${q}`);
    assert.equal(bIm[q], bImSnap[q], `One-way probe must leave ψ_B.im bit-identical at cell ${q}`);
    assert.ok(Math.abs((aRe[q] ** 2 + aIm[q] ** 2) - densA0[q]) < 1e-13, "Kerr step must conserve |ψ_A|² pointwise");
  }

  const mut = kerrCrossPhaseStep(aRe, aIm, bRe, bIm, G, { kappa: 0.75, xk: 1, xb: 1, dt: 0.25 });
  assert.equal(mut.oneWay, false, "xb=1 must engage mutual light-on-light Kerr steering");
  assert.ok(mut.maxPhiA > 0.05 && mut.maxPhiB > 0.1, `Mutual Kerr must refract both A (${mut.maxPhiA}) and B (${mut.maxPhiB})`);
  for (let q = 0; q < N; q++) {
    assert.ok(Math.abs((bRe[q] ** 2 + bIm[q] ** 2) - densB0[q]) < 1e-13, "Mutual Kerr must conserve |ψ_B|² pointwise");
  }

  // 3) phaseConjugateRefocus: time-reversal healing (ψ → ψ*) through a living O(+3) holomorphic sheaf refractive potential
  const sheaf = buildJacobiTheta(G, 3, 0);
  const Vsheaf = new Float64Array(N);
  let vMax = 0;
  for (let q = 0; q < N; q++) { Vsheaf[q] = sheaf.re[q] ** 2 + sheaf.im[q] ** 2; if (Vsheaf[q] > vMax) vMax = Vsheaf[q]; }
  for (let q = 0; q < N; q++) Vsheaf[q] = 1.6 * (Vsheaf[q] / Math.max(1e-12, vMax));
  const casc = makeFresnelCascade({ G, base: FRESNEL_BASE_DEFAULT, alpha: 0.03 });
  const eps = modeDispersion(makeFresnelOperator(casc, G).at(0).lam, G, 0.1);
  const prRe = new Float64Array(N), prIm = new Float64Array(N);
  optBeamSuperpose(prRe, prIm, G, { cx: G / 2, cy: G / 2, w: 5, ell: 0, kx: 4, ky: 1, amp: 1.0, mode: 1 });
  const pc = phaseConjugateRefocus(prRe, prIm, G, eps, Vsheaf, 0.6, 40);
  assert.ok(pc.midOverlap < 0.5, `Forward propagation through sheaf microlens must diffract beam strongly (midOverlap=${pc.midOverlap})`);
  assert.ok(pc.fidelity > 0.999999, `Phase-conjugate mirror ψ → ψ* must heal wavefront back to fidelity > 0.999999, got ${pc.fidelity}`);
  assert.ok(Math.abs(pc.normRatio - 1) < 1e-12, `Unitary phase-conjugate round trip must conserve norm (normRatio=${pc.normRatio})`);

  // 4) gravimeterPlan & gravimeterReadFringes: auto-calibration across grid sizes + exact parabolic sub-bin g_meas recovery
  for (const Gg of [64, 128, 256]) {
    const plan = gravimeterPlan({ G: Gg, dtb: 0.78, nS: 8, nD: 10, ph: 0, kind: 1 });
    assert.equal(plan.autoCal, true, `G=${Gg}: kind=1, ph=0 must auto-calibrate non-zero gravity gradient`);
    assert.ok(plan.predKf >= 6, `G=${Gg}: auto-calibrated predKf must sit cleanly above envelope (>=6), got ${plan.predKf}`);
    const area = plan.kp * plan.nS * 0.78;
    assert.ok(Math.abs(area - Math.PI / 4) < 1e-5, `G=${Gg}: beam-splitter area κ·nS·dtb must equal π/4, got ${area}`);

    // Synthetic Mach-Zehnder gravimeter port density at a non-integer fractional wavenumber k_true = plan.predKf + 0.37
    const kTrue = plan.predKf + 0.37;
    const gTrue = (kTrue * 2 * Math.PI) / (Gg * plan.dwellT);
    const nx = new Float64Array(Gg);
    const wEnv = Gg * 0.22;
    for (let x = 0; x < Gg; x++) {
      const dx = x - (Gg - 1) / 2;
      const env = Math.exp(-0.5 * (dx / wEnv) ** 2);
      nx[x] = env * (1 + 0.92 * Math.cos(gTrue * plan.dwellT * x + 0.4));
    }
    const rd = gravimeterReadFringes(nx, Gg, plan.dwellT, plan.kScanMin, plan.kScanMax);
    const relErr = Math.abs(rd.gMeas - gTrue) / gTrue;
    assert.ok(relErr < 0.005, `G=${Gg}: parabolic sub-bin gravimeter must recover g within 0.5% (got relErr=${(100 * relErr).toFixed(3)}%, k_meas=${rd.kf.toFixed(3)} vs ${kTrue.toFixed(3)})`);
    assert.ok(rd.V > 0.6, `G=${Gg}: gravimeter fringe contrast V must exceed 0.6, got ${rd.V}`);
  }

  // Explicit ph preserves user setting without auto-calibration override
  const manual = gravimeterPlan({ G: 128, dtb: 0.8, nS: 8, nD: 8, ph: 4.5, kind: 1 });
  assert.equal(manual.autoCal, false);
  assert.equal(manual.phEff, 4.5);

  // 5) Static wiring & contract check in ahc-mixed-radix.js for native ＋ items & ⇄ sheaf unification + Kerr bug fixes
  const appSrc = fs.readFileSync(new URL("../public/apps/ahc-mixed-radix.js", import.meta.url), "utf8");
  for (const tok of [
    '_hasXk = !!(_xkIn || _xbIn);',
    'else if (+e.op.xk || +e.op.xb)',
    '_xk = +e.op.xk || 0, _xb = e.op.xb !== undefined ? +e.op.xb : _xk;',
    '_refreshPanelHook?.()',
    '["ℓ", -4, 4, 1]',
    'data-emfire',
    'value="oam"',
    'value="packet"',
    'kprobe: { xk: 0, xb: 1 }',
    'kmut: { xk: 1, xb: 1 }',
    'if (o.xk || o.xb) { o.xk = +o.xk || 0; o.xb = +o.xb || 0; }',
    'const cg = _cgEdges(_rgClk); const kEdge = cg.find((e) => +e.op?.xk || +e.op?.xb);',
    '`✺ Kerr: Mutual (${SLOTS[kEdge.a]}⇄${SLOTS[kEdge.b]}) ✓`',
    '`✺ Kerr: Probe (${SLOTS[kEdge.a]}⇀${SLOTS[kEdge.b]}) ✓`',
    '`✺ Kerr: Probe (${SLOTS[kEdge.b]}⇀${SLOTS[kEdge.a]}) ✓`',
  ]) {
    assert.ok(appSrc.includes(tok), `ahc-mixed-radix.js must contain optical unification token: ${tok}`);
  }
});

test("Sub-Tile Item Placement Centering: exact 0.00 px alignment for emitters, OAM & ring wells", () => {
  // Exact regression test for the pre-existing +8 px right / -8 px up shift at G=256, T=16 when centering on (128, 127)
  const pBlob = tilePlaceSubpixel(128, 127, 256, 16);
  assert.equal(pBlob.tx, 8);
  assert.equal(pBlob.ty, 7);
  assert.equal(pBlob.ox, -8);
  assert.equal(pBlob.oy, 7);
  assert.equal(pBlob.cx, 128);
  assert.equal(pBlob.cy, 127);

  const pMid = tilePlaceSubpixel(128, 128, 256, 16);
  assert.equal(pMid.cx, 128);
  assert.equal(pMid.cy, 128);

  // Sweep across G=128 and G=256 verifying bounded sub-tile offsets and sub-0.25 px centering accuracy
  for (const G of [128, 256]) {
    const T = 16, B = G / T;
    for (let py = 0; py < G; py += 7.5) {
      for (let px = 0; px < G; px += 9.5) {
        const r = tilePlaceSubpixel(px, py, G, T);
        assert.ok(r.tx >= 0 && r.tx < T && r.ty >= 0 && r.ty < T, `tile index out of bounds: (${r.tx},${r.ty})`);
        assert.ok(r.ox >= -B / 2 && r.ox <= B / 2 && r.oy >= -B / 2 && r.oy <= B / 2, `sub-tile offset out of [-B/2, B/2]: (${r.ox},${r.oy})`);
        assert.ok(Math.abs(r.cx - px) <= 0.25 + 1e-12, `cx=${r.cx} drifted from px=${px}`);
        assert.ok(Math.abs(r.cy - py) <= 0.25 + 1e-12, `cy=${r.cy} drifted from py=${py}`);
      }
    }
  }
});

test("Sheaf x Majorana Braiding Bridge (Act 39): exact Weierstrass CP1 moduli loop, Dolbeault holomorphicity, zero tracking & skyscraper calibration", () => {
  // 1) Smooth cosine braid schedule: zero end-velocity and exact endpoints
  assert.equal(sheafBraidAngle(50, 100, 900, 1), 0);
  assert.equal(sheafBraidAngle(100, 100, 900, 1), 0);
  assert.ok(Math.abs(sheafBraidAngle(550, 100, 900, 1) - Math.PI / 2) < 1e-12);
  assert.ok(Math.abs(sheafBraidAngle(1000, 100, 900, 1) - Math.PI) < 1e-12);
  assert.ok(Math.abs(sheafBraidAngle(1200, 100, 900, 2) - 2 * Math.PI) < 1e-12);
  assert.equal(sheafBraidAngle(550, 100, 900, 0), 0);

  // 2) Exact holomorphic sections s_φ ∈ H⁰(E, 𝒪_E(+2)) around the braid loop φ ∈ [0, π]
  const G = 64, r0 = 10;
  const s0 = sheafBraidSection(G, 0, r0);
  const sPi = sheafBraidSection(G, Math.PI, r0);

  // Closed projective loop in CP¹ at φ = π: |⟨s_0 | s_π⟩| = 1 while zeros swap z1 ↔ z2
  let ovR = 0, ovI = 0;
  for (let i = 0; i < G * G; i++) {
    ovR += s0.re[i] * sPi.re[i] + s0.im[i] * sPi.im[i];
    ovI += s0.re[i] * sPi.im[i] - s0.im[i] * sPi.re[i];
  }
  assert.ok(Math.hypot(ovR, ovI) > 0.999999, `φ=π must close projective CP¹ loop (|⟨s_0|s_π⟩|=${Math.hypot(ovR, ovI)})`);
  assert.ok(Math.hypot(sPi.z1[0] - s0.z2[0], sPi.z1[1] - s0.z2[1]) < 1e-9, "φ=π must exchange z1 → z2");
  assert.ok(Math.hypot(sPi.z2[0] - s0.z1[0], sPi.z2[1] - s0.z1[1]) < 1e-9, "φ=π must exchange z2 → z1");

  for (const phi of [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4, Math.PI]) {
    const sec = sheafBraidSection(G, phi, r0);
    const an = analyzeMagneticBundle(sec.re, sec.im, G, 2);
    assert.ok(an.h0Err < 5e-4, `φ=${phi}: section must lie in ker(∂̄_A), got h0Err=${an.h0Err}`);
    assert.ok(an.nLL < 1e-3, `φ=${phi}: section must sit in lowest Landau level (nLL=${an.nLL})`);
    assert.ok(an.abelJacobi.err < 1e-3, `φ=${phi}: Abel-Jacobi zero sum must hold (err=${an.abelJacobi.err})`);
    const posZ = an.zeros.filter((z) => z.l > 0);
    const negZ = an.zeros.filter((z) => z.l < 0);
    assert.equal(posZ.length, 2, `φ=${phi}: must have exactly 2 holomorphic +1 zeros`);
    assert.equal(negZ.length, 0, `φ=${phi}: must have 0 antivortices`);
    // Each analytic zero z1, z2 must match a detected vortex zero within < 0.75 px
    for (const zt of [sec.z1, sec.z2]) {
      const dMin = Math.min(...posZ.map((z) => Math.hypot(z.x - zt[0], z.y - zt[1])));
      assert.ok(dMin < 0.75, `φ=${phi}: target zero (${zt[0].toFixed(2)},${zt[1].toFixed(2)}) deviated by ${dMin.toFixed(3)} px`);
    }
  }

  // 3) Analytic skyscraper cokernel calibration for G=128 and G=256
  for (const [Gc, rc, wc] of [[128, 12, 2.2], [256, 15, 2.2], [256, 18, 2.2]]) {
    const cal = sheafBraidCalibrate(Gc, rc, wc);
    assert.ok(Math.abs(cal.waistI - Math.exp(-0.5)) < 1e-3, `G=${Gc}: waistI=${cal.waistI} must equal e^{-1/2}`);
    assert.ok(cal.midI < 0.025, `G=${Gc}: midpoint cokernel floor midI=${cal.midI} must stay < 0.025`);
    assert.ok(cal.sharpI >= 8 && cal.sharpI <= 9500, `G=${Gc}: sharpI=${cal.sharpI} must stay inside sanitizer bounds`);
  }
});














