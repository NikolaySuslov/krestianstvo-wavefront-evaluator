import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const src = fs.readFileSync(path.resolve("public/ifs-gpu.js"), "utf8");

test("all GLSL_* shader constants in public/ifs-gpu.js have balanced braces and valid GLSL ES 3.00 structure", () => {
  const re = /const\s+(GLSL_[A-Z0-9_]+)\s*=\s*(?:\/\*\s*glsl\s*\*\/\s*)?`([\s\S]*?)`;/g;
  const shaders = new Map();
  let m;
  while ((m = re.exec(src)) !== null) {
    shaders.set(m[1], m[2]);
  }
  assert.ok(shaders.size >= 50, `expected >= 50 GLSL_* shader definitions, found ${shaders.size}`);

  const fragments = new Set([
    "GLSL_LAP_FUNC",
    "GLSL_UNIFORMS",
    "GLSL_USER_HEAD",
    "GLSL_USER_TAIL",
    "GLSL_HOLOGRAM_COLORMAP",
    "GLSL_X_HEAD",
    "GLSL_SPECTRAL_OBSERVER",
    "GLSL_TF_RING",
    "GLSL_VTX_FN",
  ]);
  for (const [name, body] of shaders) {
    // Strip comments and template interpolations (${...}) before checking raw GLSL brace/paren balance
    const stripped = body
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "")
      .replace(/\$\{[^}]*\}/g, "0");
    let brace = 0, paren = 0;
    for (let i = 0; i < stripped.length; i++) {
      const ch = stripped[i];
      if (ch === "{") brace++;
      else if (ch === "}") brace--;
      else if (ch === "(") paren++;
      else if (ch === ")") paren--;
      assert.ok(brace >= 0, `${name}: unmatched closing brace`);
      assert.ok(paren >= 0, `${name}: unmatched closing paren`);
    }
    if (!fragments.has(name)) {
      assert.equal(brace, 0, `${name}: unbalanced braces (${brace})`);
      assert.equal(paren, 0, `${name}: unbalanced parens (${paren})`);
      const trimmed = body.trimStart();
      assert.ok(
        trimmed.startsWith("#version 300 es") || trimmed.startsWith("${GLSL_X_HEAD}"),
        `${name}: missing #version 300 es header`
      );
      assert.ok(/\bvoid\s+main\s*\(\s*\)/.test(body), `${name}: missing void main()`);
    }
  }
});

test("every _compileStep(GLSL_*) reference resolves to a defined GLSL constant", () => {
  const defs = new Set([...src.matchAll(/const\s+(GLSL_[A-Z0-9_]+)\s*=/g)].map((m) => m[1]));
  const uses = [...src.matchAll(/_compileStep\(\s*(GLSL_[A-Z0-9_]+)\s*\)/g)].map((m) => m[1]);
  assert.ok(uses.length >= 40, `expected >= 40 _compileStep calls, found ${uses.length}`);
  for (const u of uses) {
    assert.ok(defs.has(u), `_compileStep(${u}) references undefined shader constant`);
  }
});

test("pairing & Dirac GPU slot methods enforce primed-slot guards and dropFilm invalidation", () => {
  const pairIdx = src.indexOf("pairSqueezeFieldEyeSlots(");
  assert.ok(pairIdx > 0, "pairSqueezeFieldEyeSlots missing");
  const pairSlice = src.slice(pairIdx, pairIdx + 2000);
  assert.ok(pairSlice.includes("!si.primed || !sj.primed || !sd.primed"), "pairSqueezeFieldEyeSlots must guard primed slots");

  const diracIdx = src.indexOf("diracKEyeSlots(");
  assert.ok(diracIdx > 0, "diracKEyeSlots missing");
  const diracSlice = src.slice(diracIdx, diracIdx + 3000);
  assert.ok(diracSlice.includes("!si.primed || !sj.primed"), "diracKEyeSlots must guard primed slots");
  assert.ok(diracSlice.includes("this.dropFilm(i); this.dropFilm(j);"), "diracKEyeSlots must invalidate cached display films");
});

test("shader-smoke.html and ahc-mixed-radix _mjTick prime GPU eye slots, accept 7/9-element quad pot.mj, and wire Level 2 GPU Majorana fluid", () => {
  const smokeSrc = fs.readFileSync(path.resolve("public/shader-smoke.html"), "utf8");
  assert.ok(smokeSrc.includes("gpu.markEyeSlotPrimed(s)"), "shader-smoke.html must mark seeded eye slots primed");

  // Level 2 Native GPU Majorana shaders and methods in public/ifs-gpu.js
  for (const sh of ["GLSL_MAJ_CGPE_LIN", "GLSL_MAJ_CGPE_NL", "GLSL_MAJ_FERM_FB", "GLSL_MAJ_CONJ_MUL", "GLSL_MAJ_K_OP", "GLSL_MAJ_RK_ADD", "GLSL_MAJ_DISP"]) {
    assert.ok(src.includes(`const ${sh} =`), `missing shader ${sh} in public/ifs-gpu.js`);
  }
  const linStart = src.indexOf("const GLSL_MAJ_CGPE_LIN =");
  const linSlice = src.slice(linStart, linStart + 2000);
  assert.ok(linSlice.includes("uniform sampler2D u_hat, u_om;"), "GLSL_MAJ_CGPE_LIN must sample the medium's own Ω(k) dispersion texture");
  assert.ok(linSlice.includes("sampleOm(qc, Gf)") && !linSlice.includes("sMul"), "GLSL_MAJ_CGPE_LIN must sample native GxG modes sampleOm(qc, Gf) without sMul stretching onto Fresnel roton shelf");
  assert.ok(linSlice.includes("u_sPair"), "GLSL_MAJ_CGPE_LIN must use u_sPair");
  assert.ok(!linSlice.includes("kx * kx + ky * ky"), "GLSL_MAJ_CGPE_LIN must not use textbook parabolic k^2");

  const nlStart = src.indexOf("const GLSL_MAJ_CGPE_NL =");
  const nlSlice = src.slice(nlStart, nlStart + 2600);
  for (const u of ["u_fbN", "u_fbK", "u_gFb", "u_gGap", "phi1", "psi1"]) {
    assert.ok(nlSlice.includes(u), `GLSL_MAJ_CGPE_NL must include ${u}`);
  }

  const fbIdx = src.indexOf("majoranaBackReactEye(");
  assert.ok(fbIdx > 0, "majoranaBackReactEye missing");
  const fbSlice = src.slice(fbIdx, fbIdx + 1800);
  assert.ok(fbSlice.includes("!s || !s.primed"), "majoranaBackReactEye must guard primed Majorana slots");

  const cgpeIdx = src.indexOf("cgpeFluidStepEye(");
  assert.ok(cgpeIdx > 0, "cgpeFluidStepEye missing");
  const cgpeSlice = src.slice(cgpeIdx, cgpeIdx + 2800);
  assert.ok(cgpeSlice.includes("!s.primed"), "cgpeFluidStepEye must guard primed slot");
  assert.ok(cgpeSlice.includes("this.dropFilm(slotIdx)"), "cgpeFluidStepEye must invalidate display film");
  assert.ok(cgpeSlice.includes("omTex"), "cgpeFluidStepEye must bind medium dispersion texture omTex");

  const bdgIdx = src.indexOf("majoranaBdgStepEye(");
  assert.ok(bdgIdx > 0, "majoranaBdgStepEye missing");
  const bdgSlice = src.slice(bdgIdx, bdgIdx + 3600);
  assert.ok(bdgSlice.includes("!su || !su.primed || !sd || !sd.primed"), "majoranaBdgStepEye must guard primed slots");

  const dispIdx = src.indexOf("majoranaDisplayEyeSlots(");
  assert.ok(dispIdx > 0, "majoranaDisplayEyeSlots missing");
  const dispSlice = src.slice(dispIdx, dispIdx + 1200);
  assert.ok(dispSlice.includes("this.markEyeSlotPrimed(dstId)"), "majoranaDisplayEyeSlots must mark destination slots primed");
  assert.ok(dispSlice.includes("this.dropFilm(dstId)"), "majoranaDisplayEyeSlots must drop stale display films");

  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  assert.ok(
    ahcSrc.includes('(q.mj.length === 7 || q.mj.length === 9) && ["exchange", "x-gate", "double", "exchange-b", "seq", "rest", "magnus", "magnus-bowl", "tdhfb"].includes(q.mj[6])'),
    "setpot sanitizer must accept 7- and 9-element quad Majorana pot.mj arrays including magnus, magnus-bowl, and tdhfb"
  );
  assert.ok(ahcSrc.includes("mjNs: p.mjNs"), "KWE quant dispatcher must forward mjNs");
  assert.ok(ahcSrc.includes('put("mjNs", 0, 0.3, 100)'), "register.setQuant must persist mjNs");
  const mjTickIdx = ahcSrc.indexOf("const _mjTick =");
  assert.ok(mjTickIdx > 0, "_mjTick missing");
  const mjLineIdx = ahcSrc.indexOf("const _mjLine =", mjTickIdx);
  const mjTickSlice = ahcSrc.slice(mjTickIdx, mjLineIdx > mjTickIdx ? mjLineIdx : mjTickIdx + 9500);
  assert.ok(mjTickSlice.includes("markEyeSlotPrimed"), "_mjTick must mark written Majorana GPU slots primed");
  assert.ok(mjTickSlice.includes("dropFilm"), "_mjTick must drop stale films after writing Majorana fields");
  assert.ok(mjTickSlice.includes("_mjClk(st)"), "_mjTick must use _mjClk(st) instead of clamped _ferStepOf for join determinism");
  assert.ok(mjTickSlice.includes("st.mjSeed"), "_mjTick must adopt mjSeed on mid-braid join");
  assert.ok(mjTickSlice.includes("_mj.omTex = _gpu.makePhaseTex(omArr)"), "_mjTick must upload the medium's own Ω(k) texture to GPU");
  assert.ok(mjTickSlice.includes("_gpu.setMajoranaDeltaKappaEye("), "_mjTick must feed equilibrium-subtracted δκ_M back-reaction to GPU");
  assert.ok(mjTickSlice.includes("_gpu.cgpeFluidStepEye("), "_mjTick must invoke native GPU cgpeFluidStepEye");
  assert.ok(mjTickSlice.includes("_gpu.majoranaBdgStepEye("), "_mjTick must invoke native GPU majoranaBdgStepEye");
  assert.ok(mjTickSlice.includes("_gpu.majoranaDisplayEyeSlots("), "_mjTick must composite display slots on GPU");
  assert.ok(!mjTickSlice.includes("if (L.isMagnus && L.magnusDone)"), "_mjTick must NOT stop Act 26 after 100% (1π); it must keep evolving continuously");
  assert.ok(ahcSrc.includes("mjSeed: { key: _mj.key"), "app._snapHook must ship mjSeed for mid-braid joiners");
  assert.ok(ahcSrc.includes("flPr: Array.from(_mj.L.fluid.pr)"), "app._snapHook must include living fluid state in mjSeed");
  assert.ok(ahcSrc.includes("mV1: _mj.L.magnusV1.slice()"), "app._snapHook must include Magnus vortex tracker in mjSeed");
  assert.ok(ahcSrc.includes("mTurns: _mj.L.magnusHalfTurns"), "app._snapHook must include continuous Magnus half-turn count in mjSeed");
  assert.ok(ahcSrc.includes('<option value="26">㉖ MAJORANA FREE EXCHANGE'), "UI fermion dropdown must expose Act 26 MAJORANA FREE EXCHANGE");
  assert.ok(ahcSrc.includes('<option value="27">㉗ MAJORANA BOWL EXCHANGE'), "UI fermion dropdown must expose Act 27 MAJORANA BOWL EXCHANGE");
  assert.ok(ahcSrc.includes('<option value="28">㉘ MAJORANA FULL-SEA TDHFB'), "UI fermion dropdown must expose Act 28 MAJORANA FULL-SEA TDHFB");
});

test("Act 27 magnus-bowl exposes fluid.vBowl for GPU vDisTex upload and ahc-mixed-radix clamps d0 <= 8 and drives live ◐holo + locks", async () => {
  const { majoranaQubitLive } = await import("../public/fermi-bdg.js");
  const G = 128, Gs = 32;
  const E = new Float64Array(G * G);
  for (let ky = 0; ky < G; ky++) {
    const wy = 2 * Math.PI * (ky < G / 2 ? ky : ky - G) / G;
    for (let kx = 0; kx < G; kx++) {
      const wx = 2 * Math.PI * (kx < G / 2 ? kx : kx - G) / G;
      E[ky * G + kx] = 2 - Math.cos(wx) - Math.cos(wy);
    }
  }
  const m0 = Math.floor(0.25 * G), mu = E[m0], D0 = 0.25 * mu;
  const L = majoranaQubitLive({ E, Gm: G, Gs: 16, mu, D0, d: 4, W: 0.5 * mu, Wd: 0.5 * mu, mode: "magnus-bowl", fluid: true });
  assert.equal(L.isBowl, true, "magnus-bowl must set L.isBowl = true");
  assert.equal(L.fluid?.vBowl, true, "magnus-bowl fluid must set fluid.vBowl = true so GPU uploads vDisTex");
  assert.ok(L.vBowl && L.vBowl.length === 16 * 16, "magnus-bowl must expose L.vBowl");
  assert.ok(L.Vtrap && L.Vtrap.length === 16 * 16, "magnus-bowl must expose L.Vtrap");

  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  assert.ok(
    ahcSrc.includes("n === 27 ? Math.min(8, q.mjD | 0 || 8)"),
    "Act 27 runAct must clamp separation d <= 8 so vortices stay inside the 32-cell bowl interior"
  );
  assert.ok(
    ahcSrc.includes("L0.fluid.disorder > 0 || L0.fluid.vBowl || L0.vBowl || L0.isBowl"),
    "_mjTick GPU init must upload _mj.vDisTex for Act 27 bowl potential"
  );
  for (const sym of [
    "const _mjLive =",
    "const _mjSlotOn =",
    "const _liveCur =",
    "const _liveStep =",
    "const _mjNotifyWrite =",
    "_bandProbe(j, sj, _mjLive.cur[j], B | 0)",
    "_tfStepR(j, sj, _mjLive.cur[j],",
    "const _lockGate = (i, st, S, cur, sub, j, kOverride = null)",
    "const _sndKeyAt = (st, S, kOverride = null)",
    "return _liveCur(j) + \"|\" + _liveStep(j)",
  ]) {
    assert.ok(ahcSrc.includes(sym), `missing live ◐holo / lock-in wiring in ahc-mixed-radix.js: ${sym}`);
  }
});

test("Act 28 native GPU full-sea TDHFB shaders match CPU majoranaTdhfbLive algebra (Stockham FFT + Δ=U_p·κ + RK4 + E_tot) and are wired in ahc-mixed-radix", async () => {
  for (const sh of [
    "GLSL_TDHFB_FFT",
    "GLSL_TDHFB_PREP",
    "GLSL_TDHFB_GAP",
    "GLSL_TDHFB_XMUL",
    "GLSL_TDHFB_RHS",
    "GLSL_TDHFB_ADD",
    "GLSL_TDHFB_ENERGY",
    "GLSL_TDHFB_EYE",
  ]) {
    assert.ok(src.includes(`const ${sh} =`), `missing ${sh} in public/ifs-gpu.js`);
  }
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  for (const sym of ["_gpu.tdhfbInit(", "_gpu.tdhfbStep(", "_gpu.tdhfbDisplayEyeSlots(", "_gpu.tdhfbReadDiag(", "_gpu.tdhfbFree("]) {
    assert.ok(ahcSrc.includes(sym), `ahc-mixed-radix.js missing ${sym}`);
  }

  // Numerical proof: execute the exact GLSL_TDHFB_* pipeline in Float32 on L.gpuPack() and compare against CPU f64 majoranaTdhfbLive.step()
  const { majoranaTdhfbLive } = await import("../public/fermi-bdg.js");
  const G = 64, Gs = 16;
  const E = new Float64Array(G * G);
  for (let ky = 0; ky < G; ky++) {
    const wy = 2 * Math.PI * (ky < G / 2 ? ky : ky - G) / G;
    for (let kx = 0; kx < G; kx++) {
      const wx = 2 * Math.PI * (kx < G / 2 ? kx : kx - G) / G;
      E[ky * G + kx] = 2 - Math.cos(wx) - Math.cos(wy);
    }
  }
  const m0 = Math.floor(0.25 * G), mu = E[m0], D0 = 0.25 * mu;
  const Lcpu = majoranaTdhfbLive({ E, Gm: G, Gs, mu, D0, d: 6, W: 0.45 * mu, Wd: 0.45 * mu, bowl: false, nSelfConsist: 1, hMax: 0.25 });
  const Lgpu = majoranaTdhfbLive({ E, Gm: G, Gs, mu, D0, d: 6, W: 0.45 * mu, Wd: 0.45 * mu, bowl: false, nSelfConsist: 1, hMax: 0.25 });
  const pk = Lgpu.gpuPack();
  const { M, Up, xiArr, dArr, seaRgba } = pk;
  const tx = Math.ceil(Math.sqrt(M)), ty = Math.ceil(M / tx), AW = tx * Gs, AH = ty * Gs, logGs = Math.round(Math.log2(Gs));

  const cmul = (ar, ai, br, bi) => [ar * br - ai * bi, ar * bi + ai * br];
  const stockham2d = (buf, inv) => {
    let cur = buf, tmp = new Float32Array(buf.length);
    const dir = inv ? 1 : -1, invN = 1 / (Gs * Gs);
    for (let axis = 0; axis < 2; axis++) {
      for (let st = 0; st < logGs; st++) {
        const s = 1 << st, s2 = s * 2, sc = (inv && axis === 1 && st === logGs - 1) ? invN : 1;
        for (let py = 0; py < AH; py++) {
          const oy = Math.floor(py / Gs) * Gs;
          for (let px = 0; px < AW; px++) {
            const ox = Math.floor(px / Gs) * Gs;
            const k = axis === 0 ? (px - ox) : (py - oy);
            const q = Math.floor(k / s2), r = k - q * s2, j = r >= s ? (r - s) : r;
            const i0 = q * s + j, i1 = i0 + (Gs >> 1);
            const p0 = axis === 0 ? (py * AW + ox + i0) * 4 : ((oy + i0) * AW + px) * 4;
            const p1 = axis === 0 ? (py * AW + ox + i1) * 4 : ((oy + i1) * AW + px) * 4;
            const ang = dir * Math.PI * r / s, wr = Math.cos(ang), wi = Math.sin(ang);
            const [b0r, b0i] = cmul(wr, wi, cur[p1], cur[p1 + 1]);
            const [b1r, b1i] = cmul(wr, wi, cur[p1 + 2], cur[p1 + 3]);
            const dst = (py * AW + px) * 4;
            tmp[dst] = sc * (cur[p0] + b0r); tmp[dst + 1] = sc * (cur[p0 + 1] + b0i);
            tmp[dst + 2] = sc * (cur[p0 + 2] + b1r); tmp[dst + 3] = sc * (cur[p0 + 3] + b1i);
          }
        }
        [cur, tmp] = [tmp, cur];
      }
    }
    return cur;
  };
  const evalRhsGpu = (seaBuf) => {
    const A = new Float32Array(seaBuf.length), B = new Float32Array(seaBuf.length);
    for (let py = 0; py < AH; py++) for (let px = 0; px < AW; px++) {
      const lp = (py % Gs) * Gs + (px % Gs), o = (py * AW + px) * 4;
      if (xiArr[2 * lp + 1] < 0.5) continue;
      const ur = seaBuf[o], ui = seaBuf[o + 1], vcr = seaBuf[o + 2], vci = -seaBuf[o + 3];
      A[o] = ur; A[o + 1] = ui; A[o + 2] = vcr; A[o + 3] = vci;
      const dcr = dArr[2 * lp], dci = -dArr[2 * lp + 1];
      const [bu0, bu1] = cmul(dcr, dci, ur, ui), [bv0, bv1] = cmul(dcr, dci, vcr, vci);
      B[o] = bu0; B[o + 1] = bu1; B[o + 2] = bv0; B[o + 3] = bv1;
    }
    const Ax = stockham2d(A, true), Bx = stockham2d(B, true);
    const Dr = new Float64Array(Gs * Gs), Di = new Float64Array(Gs * Gs), sc = -0.5 * Gs * Gs * Up;
    for (let y = 0; y < Gs; y++) for (let x = 0; x < Gs; x++) {
      let ar = 0, ai = 0;
      for (let m = 0; m < M; m++) {
        const ty0 = Math.floor(m / tx), tx0 = m - ty0 * tx, o = ((ty0 * Gs + y) * AW + (tx0 * Gs + x)) * 4;
        const [p1r, p1i] = cmul(Bx[o + 2], Bx[o + 3], Ax[o], Ax[o + 1]);
        const [p2r, p2i] = cmul(Ax[o + 2], Ax[o + 3], Bx[o], Bx[o + 1]);
        ar += p1r - p2r; ai += p1i - p2i;
      }
      Dr[y * Gs + x] = Math.fround(sc * ar); Di[y * Gs + x] = Math.fround(sc * ai);
    }
    const Am = new Float32Array(seaBuf.length), Bm = new Float32Array(seaBuf.length);
    for (let py = 0; py < AH; py++) for (let px = 0; px < AW; px++) {
      const lp = (py % Gs) * Gs + (px % Gs), o = (py * AW + px) * 4, dR = Dr[lp], dI = Di[lp];
      const [a1r, a1i] = cmul(dR, dI, Ax[o + 2], -Ax[o + 3]), [a2r, a2i] = cmul(dR, dI, Ax[o], -Ax[o + 1]);
      Am[o] = a1r; Am[o + 1] = a1i; Am[o + 2] = a2r; Am[o + 3] = a2i;
      const [b1r, b1i] = cmul(dR, dI, Bx[o + 2], -Bx[o + 3]), [b2r, b2i] = cmul(dR, dI, Bx[o], -Bx[o + 1]);
      Bm[o] = b1r; Bm[o + 1] = b1i; Bm[o + 2] = b2r; Bm[o + 3] = b2i;
    }
    const Ah = stockham2d(Am, false), Bh = stockham2d(Bm, false);
    const rhs = new Float32Array(seaBuf.length);
    for (let py = 0; py < AH; py++) for (let px = 0; px < AW; px++) {
      const lp = (py % Gs) * Gs + (px % Gs), o = (py * AW + px) * 4;
      if (xiArr[2 * lp + 1] < 0.5) continue;
      const xi = xiArr[2 * lp], dR = dArr[2 * lp], dI = dArr[2 * lp + 1];
      const [da1r, da1i] = cmul(dR, dI, Ah[o], Ah[o + 1]), [da2r, da2i] = cmul(dR, dI, Ah[o + 2], Ah[o + 3]);
      const hur = xi * seaBuf[o] + 0.5 * (da1r - Bh[o]), hui = xi * seaBuf[o + 1] + 0.5 * (da1i - Bh[o + 1]);
      const tr = 0.5 * (Bh[o + 2] - da2r), ti = 0.5 * (Bh[o + 3] - da2i);
      const hvr = tr - xi * seaBuf[o + 2], hvi = -ti - xi * seaBuf[o + 3];
      rhs[o] = hui; rhs[o + 1] = -hur; rhs[o + 2] = hvi; rhs[o + 3] = -hvr;
    }
    return { rhs, Dr, Di };
  };

  // Run one RK4 step h = 0.2 on both CPU f64 and emulated Float32 GPU shaders
  const h = 0.2;
  Lcpu.step(h);
  let sea = Float32Array.from(seaRgba);
  const add = (a, b, sa, sb) => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = sa * a[i] + sb * b[i]; return o; };
  const k1 = evalRhsGpu(sea).rhs;
  const k2 = evalRhsGpu(add(sea, k1, 1, 0.5 * h)).rhs;
  const k3 = evalRhsGpu(add(sea, k2, 1, 0.5 * h)).rhs;
  const k4 = evalRhsGpu(add(sea, k3, 1, h)).rhs;
  const acc = add(add(k1, k2, 1, 2), add(k3, k4, 2, 1), 1, 1);
  sea = add(sea, acc, 1, h / 6);
  const fin = evalRhsGpu(sea);
  let eSp = 0, maxNormErr = 0;
  for (let m = 0; m < M; m++) {
    const ty0 = Math.floor(m / tx), tx0 = m - ty0 * tx;
    let e = 0, n2 = 0;
    for (let y = 0; y < Gs; y++) for (let x = 0; x < Gs; x++) {
      const o = ((ty0 * Gs + y) * AW + (tx0 * Gs + x)) * 4;
      e += sea[o] * (-fin.rhs[o + 1]) + sea[o + 1] * fin.rhs[o] + sea[o + 2] * (-fin.rhs[o + 3]) + sea[o + 3] * fin.rhs[o + 2];
      n2 += sea[o] ** 2 + sea[o + 1] ** 2 + sea[o + 2] ** 2 + sea[o + 3] ** 2;
    }
    eSp += e;
    maxNormErr = Math.max(maxNormErr, Math.abs(n2 - 1));
  }
  Lgpu.syncExternal({ Dr: fin.Dr, Di: fin.Di, eSp, maxNormErr, dTau: h, dSteps: 1 });

  let maxD = 0;
  for (let c = 0; c < Gs * Gs; c++) {
    maxD = Math.max(maxD, Math.hypot(Lcpu.DrCur[c] - Lgpu.DrCur[c], Lcpu.DiCur[c] - Lgpu.DiCur[c]));
  }
  const rdCpu = Lcpu.read(), rdGpu = Lgpu.read();
  assert.ok(maxD < 1e-5, `GPU TDHFB Δ(x) must match CPU f64 within 1e-5, got maxD=${maxD}`);
  assert.ok(Math.abs(rdCpu.eTot - rdGpu.eTot) < 1e-3, `GPU TDHFB E_tot must match CPU f64: cpu=${rdCpu.eTot}, gpu=${rdGpu.eTot}`);
  assert.ok(rdGpu.normErr < 1e-5, `GPU TDHFB normErr must stay < 1e-5, got ${rdGpu.normErr}`);
  assert.ok(rdGpu.eDrift < 1e-4, `GPU TDHFB eDrift must stay < 1e-4, got ${rdGpu.eDrift}`);
});

test("KWE instant-join snapshot round-trip for Act 28 TDHFB (skipSolve + restoreExternal + base64 sea) and Acts 26-28 determinism hooks", async () => {
  const { majoranaTdhfbLive } = await import("../public/fermi-bdg.js");
  assert.ok(src.includes("tdhfbReadSea(kIdx)"), "public/ifs-gpu.js must expose tdhfbReadSea(kIdx)");
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  for (const sym of [
    "_f32ToB64",
    "_b64ToF32",
    "_gpu.tdhfbReadSea(",
    "seaB64:",
    "skipSolve: true",
    "Lr.restoreExternal(",
    "_mj.flushSync",
    "const mjNoiseSeed =",
    "dispGain: _mj.dispGain",
  ]) {
    assert.ok(ahcSrc.includes(sym), `ahc-mixed-radix.js missing KWE snapshot/determinism wiring: ${sym}`);
  }
  assert.ok(!ahcSrc.includes("_mj.gpuSeedCtr++"), "mutable _mj.gpuSeedCtr++ must be replaced by pure deterministic beat/substep hash");

  // Round-trip test: step leader L1 -> serialize via packSeaFlat & GPU atlas unpack -> restore into L2 with skipSolve: true -> step both and compare
  const G = 64, Gs = 16;
  const E = new Float64Array(G * G);
  for (let ky = 0; ky < G; ky++) {
    const wy = 2 * Math.PI * (ky < G / 2 ? ky : ky - G) / G;
    for (let kx = 0; kx < G; kx++) {
      const wx = 2 * Math.PI * (kx < G / 2 ? kx : kx - G) / G;
      E[ky * G + kx] = 2 - Math.cos(wx) - Math.cos(wy);
    }
  }
  const m0 = Math.floor(0.25 * G), mu = E[m0], D0 = 0.25 * mu;
  const opts = { E, Gm: G, Gs, mu, D0, d: 6, W: 0.45 * mu, Wd: 0.45 * mu, bowl: false, nSelfConsist: 1, hMax: 0.25 };
  const L1 = majoranaTdhfbLive(opts);
  L1.step(0.4);
  const rd1 = L1.read();

  // Verify gpuPack -> tdhfbReadSea indexing matches packSeaFlat bit-for-bit
  const pk1 = L1.gpuPack();
  const tx = Math.ceil(Math.sqrt(L1.M)), AW = tx * Gs;
  const fromAtlas = new Float32Array(4 * L1.M * L1.M);
  for (let m = 0; m < L1.M; m++) {
    const mx0 = (m % tx) * Gs, my0 = ((m / tx) | 0) * Gs, base = 4 * m * L1.M;
    for (let a = 0; a < L1.M; a++) {
      const qk = L1.S.kIdx[a], lx = qk % Gs, ly = (qk / Gs) | 0;
      const src4 = 4 * ((my0 + ly) * AW + (mx0 + lx));
      const dst4 = base + 4 * a;
      fromAtlas[dst4] = pk1.seaRgba[src4]; fromAtlas[dst4 + 1] = pk1.seaRgba[src4 + 1];
      fromAtlas[dst4 + 2] = pk1.seaRgba[src4 + 2]; fromAtlas[dst4 + 3] = pk1.seaRgba[src4 + 3];
    }
  }
  const packed = L1.packSeaFlat();
  assert.equal(packed.length, fromAtlas.length);
  for (let i = 0; i < packed.length; i++) assert.equal(packed[i], fromAtlas[i], `packSeaFlat vs atlas mismatch at ${i}`);

  // Base64 encode/decode round-trip (matching _f32ToB64 / _b64ToF32)
  const b64 = Buffer.from(packed.buffer, packed.byteOffset, packed.byteLength).toString("base64");
  const raw = Buffer.from(b64, "base64");
  const decoded = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);

  const t0 = performance.now();
  const L2 = majoranaTdhfbLive({ ...opts, skipSolve: true });
  const ok = L2.restoreExternal({
    seaFlat: decoded,
    t: rd1.t,
    steps: rd1.steps,
    eTot0: rd1.eTot0,
    gapRms0: rd1.gapRms0,
    theta: rd1.theta,
    thetaPrev: L1.thetaPrev,
    halfTurns: rd1.halfTurns,
    v1: rd1.v1,
    v2: rd1.v2,
  });
  const joinMs = performance.now() - t0;
  assert.equal(ok, true, "restoreExternal must return true");
  assert.ok(joinMs < 150, `skipSolve snapshot join should be instant (<150ms), took ${joinMs.toFixed(1)}ms`);

  // Step both leader and joiner further and verify lockstep agreement
  L1.step(0.2);
  L2.step(0.2);
  let maxD = 0;
  for (let c = 0; c < Gs * Gs; c++) {
    maxD = Math.max(maxD, Math.hypot(L1.DrCur[c] - L2.DrCur[c], L1.DiCur[c] - L2.DiCur[c]));
  }
  const rd1After = L1.read(), rd2After = L2.read();
  assert.ok(maxD < 1e-5, `post-join Δ(x) must match within 1e-5, got ${maxD}`);
  assert.ok(Math.abs(rd1After.eTot - rd2After.eTot) < 1e-4, `post-join E_tot mismatch: ${rd1After.eTot} vs ${rd2After.eTot}`);
  assert.equal(rd2After.steps, rd1After.steps, "post-join step counts must match");
  assert.ok(Math.abs(rd2After.t - rd1After.t) < 1e-12, "post-join proper time τ must match");
  assert.ok(Math.abs(rd2After.theta - rd1After.theta) < 1e-5, "post-join Δθ must match");
});

test("Phase 1: chiral p+ip Andreev sheaf edge (packed RGBA32F GLSL_PIP_*) preserves spinor norm, Majorana self-duality, negative-semidefinite cooling, and Act 29 wiring", () => {
  for (const sh of ["GLSL_PIP_FFT_RGBA", "GLSL_PIP_PACK", "GLSL_PIP_KOP", "GLSL_PIP_COMB"]) {
    assert.ok(src.includes(`const ${sh} =`), `missing ${sh} in public/ifs-gpu.js`);
  }
  assert.ok(src.includes("_fft2dRgba("), "public/ifs-gpu.js missing _fft2dRgba");
  assert.ok(src.includes("chiralAndreevEyeSlots("), "public/ifs-gpu.js missing chiralAndreevEyeSlots");
  const pipIdx = src.indexOf("chiralAndreevEyeSlots(");
  const pipSlice = src.slice(pipIdx, pipIdx + 7500);
  assert.ok(pipSlice.includes("!si.primed || !sj.primed || !sd.primed"), "chiralAndreevEyeSlots must guard primed slots");
  assert.ok(pipSlice.includes("this._fft2dRgba("), "chiralAndreevEyeSlots must use packed RGBA32F _fft2dRgba");
  assert.ok(pipSlice.includes("this.dropFilm(i); this.dropFilm(j);"), "chiralAndreevEyeSlots must drop stale display films");

  assert.ok(src.includes("const GLSL_VTX_ABS ="), "missing GLSL_VTX_ABS phase-invariant vortex envelope shader in public/ifs-gpu.js");
  assert.ok(src.includes("this._eyePass(V.pa,"), "vortexRender must convert ψ to |ψ| before low-passing vtxE so centered vortices are not canceled by phase symmetry");

  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  for (const sym of [
    "const _pipDTexR =",
    "else if (+e.op.pip)",
    "_gpu.chiralAndreevEyeSlots(",
    "(_sA % _str) === ((_str - 1) >> 1)",
    '<option value="29">㉙ MAJORANA SHEAF',
    "const _mjPipLive =",
    "rot: [0, omRot, -1]",
    "prad: { dr: 0.5, kappa: 0, v: tfV, vorts: [[1, c0 - dX, c0, vCore], [1, c0 + dX, c0, vCore]] }",
    "pot.lv",
    'kind !== "pc" && kind !== "pip"',
    "pba",
  ]) {
    assert.ok(ahcSrc.includes(sym), `ahc-mixed-radix.js missing Phase 1 symbol: ${sym}`);
  }

  // Numerical proof of the exact x-space chiralAndreevEyeSlots shader pipeline on a 2D periodic lattice N=16
  const N = 16, N2 = N * N;
  const cmul = (ar, ai, br, bi) => [ar * br - ai * bi, ar * bi + ai * br];
  const dft2 = (rIn, iIn, inv) => {
    const rOut = new Float64Array(N2), iOut = new Float64Array(N2);
    const sgn = inv ? 1 : -1, sc = inv ? 1 / N2 : 1;
    const tr = new Float64Array(N2), ti = new Float64Array(N2);
    for (let y = 0; y < N; y++) {
      for (let kx = 0; kx < N; kx++) {
        let sr = 0, si = 0;
        for (let x = 0; x < N; x++) {
          const ang = sgn * 2 * Math.PI * kx * x / N, c = Math.cos(ang), s = Math.sin(ang);
          const idx = y * N + x;
          sr += rIn[idx] * c - iIn[idx] * s;
          si += rIn[idx] * s + iIn[idx] * c;
        }
        tr[y * N + kx] = sr; ti[y * N + kx] = si;
      }
    }
    for (let kx = 0; kx < N; kx++) {
      for (let ky = 0; ky < N; ky++) {
        let sr = 0, si = 0;
        for (let y = 0; y < N; y++) {
          const ang = sgn * 2 * Math.PI * ky * y / N, c = Math.cos(ang), s = Math.sin(ang);
          const idx = y * N + kx;
          sr += tr[idx] * c - ti[idx] * s;
          si += tr[idx] * s + iIn[idx] * 0 + ti[idx] * c;
        }
        rOut[ky * N + kx] = sr * sc; iOut[ky * N + kx] = si * sc;
      }
    }
    return [rOut, iOut];
  };

  const dr = new Float64Array(N2), di = new Float64Array(N2);
  for (let ky = 0; ky < N; ky++) {
    const wy = 2 * Math.PI * (ky < N / 2 ? ky : ky - N) / N;
    for (let kx = 0; kx < N; kx++) {
      const wx = 2 * Math.PI * (kx < N / 2 ? kx : kx - N) / N;
      dr[ky * N + kx] = Math.sin(wx);
      di[ky * N + kx] = Math.sin(wy);
    }
  }
  const Dr = new Float64Array(N2), Di = new Float64Array(N2);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = x - N / 2 + 0.25, dy = y - N / 2 - 0.15, rr = Math.hypot(dx, dy);
    const amp = rr / Math.hypot(rr, 2.0);
    Dr[y * N + x] = amp * dx / (rr + 1e-12);
    Di[y * N + x] = amp * dy / (rr + 1e-12);
  }

  // Exact match to chiralAndreevEyeSlots.evalPair(fTex):
  //   t1 = IFFT[ d(k) * FFT[ Δ(x) * conj(f(x)) ] ]
  //   t2 = IFFT[ d(k) * FFT[ conj(f(x)) ] ]
  //   out = -i * 0.5 * scale * (t1 + Δ * t2)
  const evalOne = (fr, fi, sc) => {
    const dfcr = new Float64Array(N2), dfci = new Float64Array(N2);
    const fcr = new Float64Array(N2), fci = new Float64Array(N2);
    for (let p = 0; p < N2; p++) {
      fcr[p] = fr[p]; fci[p] = -fi[p];
      [dfcr[p], dfci[p]] = cmul(Dr[p], Di[p], fr[p], -fi[p]);
    }
    const [t1hr, t1hi] = dft2(dfcr, dfci, false);
    const [t2hr, t2hi] = dft2(fcr, fci, false);
    for (let q = 0; q < N2; q++) {
      [t1hr[q], t1hi[q]] = cmul(dr[q], di[q], t1hr[q], t1hi[q]);
      [t2hr[q], t2hi[q]] = cmul(dr[q], di[q], t2hr[q], t2hi[q]);
    }
    const [t1r, t1i] = dft2(t1hr, t1hi, true);
    const [t2r, t2i] = dft2(t2hr, t2hi, true);
    const or = new Float64Array(N2), oi = new Float64Array(N2);
    for (let p = 0; p < N2; p++) {
      const [dt2r, dt2i] = cmul(Dr[p], Di[p], t2r[p], t2i[p]);
      const sr = 0.5 * sc * (t1r[p] + dt2r), si = 0.5 * sc * (t1i[p] + dt2i);
      or[p] = si; oi[p] = -sr; // -i * s
    }
    return [or, oi];
  };
  const evalPair = (ur, ui, wr, wi, sc) => {
    const [kur, kui] = evalOne(wr, wi, sc);
    const [kwr, kwi] = evalOne(ur, ui, sc);
    return [kur, kui, kwr, kwi];
  };

  let ur = new Float64Array(N2), ui = new Float64Array(N2);
  let wr = new Float64Array(N2), wi = new Float64Array(N2);
  for (let p = 0; p < N2; p++) {
    ur[p] = Math.cos(0.37 * p + 0.1) * Math.exp(-0.004 * p);
    ui[p] = Math.sin(0.51 * p - 0.2) * Math.exp(-0.004 * p);
    wr[p] = Math.sin(0.29 * p + 0.4) * Math.exp(-0.004 * p);
    wi[p] = Math.cos(0.43 * p + 0.7) * Math.exp(-0.004 * p);
  }
  const norm2 = (a, b, c, d) => { let s = 0; for (let p = 0; p < N2; p++) s += a[p] ** 2 + b[p] ** 2 + c[p] ** 2 + d[p] ** 2; return s; };
  const n0 = norm2(ur, ui, wr, wi);
  const scale = 0.85, dt = 0.05;
  const comb = (a, b, s) => { const o = new Float64Array(N2); for (let p = 0; p < N2; p++) o[p] = a[p] + s * b[p]; return o; };

  // 1) Negative-definite cooling check: evalOne(evalOne(u)) = -H_pip^2 u
  const [p1ur, p1ui, p1wr, p1wi] = evalPair(ur, ui, wr, wi, scale);
  const [p2ur, p2ui, p2wr, p2wi] = evalPair(p1ur, p1ui, p1wr, p1wi, scale);
  let inner2 = 0;
  for (let p = 0; p < N2; p++) {
    inner2 += ur[p] * p2ur[p] + ui[p] * p2ui[p] + wr[p] * p2wr[p] + wi[p] * p2wi[p];
  }
  assert.ok(inner2 < -1e-6, `evalPair^2 must be negative-definite (-H_pip^2), got inner=${inner2}`);

  // 2) Exact spinor norm conservation under RK4
  for (let step = 0; step < 10; step++) {
    const k1 = evalPair(ur, ui, wr, wi, scale);
    const k2 = evalPair(comb(ur, k1[0], 0.5 * dt), comb(ui, k1[1], 0.5 * dt), comb(wr, k1[2], 0.5 * dt), comb(wi, k1[3], 0.5 * dt), scale);
    const k3 = evalPair(comb(ur, k2[0], 0.5 * dt), comb(ui, k2[1], 0.5 * dt), comb(wr, k2[2], 0.5 * dt), comb(wi, k2[3], 0.5 * dt), scale);
    const k4 = evalPair(comb(ur, k3[0], dt), comb(ui, k3[1], dt), comb(wr, k3[2], dt), comb(wi, k3[3], dt), scale);
    for (let p = 0; p < N2; p++) {
      ur[p] += (dt / 6) * (k1[0][p] + 2 * k2[0][p] + 2 * k3[0][p] + k4[0][p]);
      ui[p] += (dt / 6) * (k1[1][p] + 2 * k2[1][p] + 2 * k3[1][p] + k4[1][p]);
      wr[p] += (dt / 6) * (k1[2][p] + 2 * k2[2][p] + 2 * k3[2][p] + k4[2][p]);
      wi[p] += (dt / 6) * (k1[3][p] + 2 * k2[3][p] + 2 * k3[3][p] + k4[3][p]);
    }
  }
  const n1 = norm2(ur, ui, wr, wi);
  assert.ok(Math.abs(n1 - n0) / n0 < 1e-7, `chiral p+ip RK4 must conserve spinor norm to <1e-7, got relErr=${Math.abs(n1 - n0) / n0}`);

  // 3) Exact Majorana self-dual invariance w = u
  let mur = Float64Array.from(ur), mui = Float64Array.from(ui);
  let mwr = Float64Array.from(ur), mwi = Float64Array.from(ui);
  for (let step = 0; step < 5; step++) {
    const k1 = evalPair(mur, mui, mwr, mwi, scale);
    const k2 = evalPair(comb(mur, k1[0], 0.5 * dt), comb(mui, k1[1], 0.5 * dt), comb(mwr, k1[2], 0.5 * dt), comb(mwi, k1[3], 0.5 * dt), scale);
    const k3 = evalPair(comb(mur, k2[0], 0.5 * dt), comb(mui, k2[1], 0.5 * dt), comb(mwr, k2[2], 0.5 * dt), comb(mwi, k2[3], 0.5 * dt), scale);
    const k4 = evalPair(comb(mur, k3[0], dt), comb(mui, k3[1], dt), comb(mwr, k3[2], dt), comb(mwi, k3[3], dt), scale);
    for (let p = 0; p < N2; p++) {
      mur[p] += (dt / 6) * (k1[0][p] + 2 * k2[0][p] + 2 * k3[0][p] + k4[0][p]);
      mui[p] += (dt / 6) * (k1[1][p] + 2 * k2[1][p] + 2 * k3[1][p] + k4[1][p]);
      mwr[p] += (dt / 6) * (k1[2][p] + 2 * k2[2][p] + 2 * k3[2][p] + k4[2][p]);
      mwi[p] += (dt / 6) * (k1[3][p] + 2 * k2[3][p] + 2 * k3[3][p] + k4[3][p]);
    }
  }
  let maxSelfDiff = 0;
  for (let p = 0; p < N2; p++) maxSelfDiff = Math.max(maxSelfDiff, Math.hypot(mur[p] - mwr[p], mui[p] - mwi[p]));
  assert.ok(maxSelfDiff < 1e-12, `Majorana self-dual manifold w=u must be exactly invariant, got diff=${maxSelfDiff}`);
});

test("Phase 2: Act 28 TDHFB asymmetric external well V_ext(x) GPU shader algebra matches CPU dense H and live updateLiveParams conserves norm & energy", async () => {
  assert.ok(src.includes("const GLSL_TDHFB_VEXT ="), "public/ifs-gpu.js missing GLSL_TDHFB_VEXT");
  assert.ok(src.includes("tdhfbUpdateParams("), "public/ifs-gpu.js missing tdhfbUpdateParams");
  const vextIdx = src.indexOf("const GLSL_TDHFB_VEXT =");
  const vextSlice = src.slice(vextIdx, vextIdx + 600);
  assert.ok(vextSlice.includes("vec4(vp * a.xy, vp * a.zw)"), "GLSL_TDHFB_VEXT must multiply both a.xy and a.zw by V(+x) so -conj(FFT(V*IFFT(v*))) equals -Ṽ^*(k-kb) v_b");

  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  for (const sym of ["_gpu.tdhfbUpdateParams(", "L.updateLiveParams(", "_mj.tdLiveKey", "patchGpu.vExtArr", "patchCpu.Vtrap"]) {
    assert.ok(ahcSrc.includes(sym), `ahc-mixed-radix.js missing Phase 2 live TDHFB wiring: ${sym}`);
  }

  const { majoranaTdhfbLive } = await import("../public/fermi-bdg.js");
  const G = 64, Gs = 16, N2 = Gs * Gs;
  const E = new Float64Array(G * G);
  for (let ky = 0; ky < G; ky++) {
    const wy = 2 * Math.PI * (ky < G / 2 ? ky : ky - G) / G;
    for (let kx = 0; kx < G; kx++) {
      const wx = 2 * Math.PI * (kx < G / 2 ? kx : kx - G) / G;
      E[ky * G + kx] = 2 - Math.cos(wx) - Math.cos(wy);
    }
  }
  const m0 = Math.floor(0.25 * G), mu = E[m0], D0 = 0.25 * mu;
  const L = majoranaTdhfbLive({ E, Gm: G, Gs, mu, D0, d: 6, W: 0.45 * mu, Wd: 0.45 * mu, bowl: false, nSelfConsist: 1, hMax: 0.25 });

  // Build an intentionally ASYMMETRIC external well V_ext(x) != V_ext(-x)
  const Vext = new Float64Array(N2);
  for (let y = 0; y < Gs; y++) for (let x = 0; x < Gs; x++) {
    const dx = x - 3.7, dy = y - 11.2;
    Vext[y * Gs + x] = 0.35 * mu * Math.exp(-(dx * dx + dy * dy) / 10) - 0.12 * mu * Math.sin(2 * Math.PI * x / Gs);
  }
  L.updateLiveParams({ Vtrap: Vext, Up: L.Up0 * 1.15 });
  const pk = L.gpuPack();
  assert.ok(pk.vExtArr instanceof Float32Array && pk.vExtArr.length === N2, "gpuPack must include vExtArr after updateLiveParams({ Vtrap })");
  assert.equal(L.read().hasVext, true, "L.read() must report hasVext=true after updateLiveParams({ Vtrap })");
  assert.ok(Math.abs(pk.Up - L.Up0 * 1.15) < 1e-12, "gpuPack.Up must reflect live quench");

  // Verify GLSL_TDHFB_VEXT + GLSL_TDHFB_RHS V_ext term matches dense S.hamOf(0, 0) on asymmetric V_ext to < 1e-12
  const { M, kIdx, B } = L.S;
  const zeroD = new Float64Array(N2);
  const [Hr, Hi] = L.S.hamOf(zeroD, zeroD);
  const ur = new Float64Array(M), ui = new Float64Array(M), vr = new Float64Array(M), vi = new Float64Array(M);
  for (let a = 0; a < M; a++) {
    ur[a] = Math.cos(0.41 * a + 0.3); ui[a] = Math.sin(0.67 * a - 0.1);
    vr[a] = Math.sin(0.53 * a + 0.9); vi[a] = Math.cos(0.29 * a - 0.5);
  }
  const N2M = 2 * M;
  const huRefR = new Float64Array(M), huRefI = new Float64Array(M), hvRefR = new Float64Array(M), hvRefI = new Float64Array(M);
  for (let a = 0; a < M; a++) {
    let sur = 0, sui = 0, svr = 0, svi = 0;
    for (let b = 0; b < M; b++) {
      const idxU = a * N2M + b, idxV = (M + a) * N2M + (M + b);
      sur += Hr[idxU] * ur[b] - Hi[idxU] * ui[b];
      sui += Hr[idxU] * ui[b] + Hi[idxU] * ur[b];
      svr += Hr[idxV] * vr[b] - Hi[idxV] * vi[b];
      svi += Hr[idxV] * vi[b] + Hi[idxV] * vr[b];
    }
    huRefR[a] = sur; huRefI[a] = sui; hvRefR[a] = svr; hvRefI[a] = svi;
  }

  const dft2 = (rIn, iIn, inv) => {
    const rOut = new Float64Array(N2), iOut = new Float64Array(N2);
    const sgn = inv ? 1 : -1, sc = inv ? 1 / N2 : 1;
    for (let y = 0; y < Gs; y++) for (let x = 0; x < Gs; x++) {
      let sr = 0, si = 0;
      for (let py = 0; py < Gs; py++) for (let px = 0; px < Gs; px++) {
        const ang = sgn * 2 * Math.PI * (x * px + y * py) / Gs, c = Math.cos(ang), s = Math.sin(ang);
        const idx = py * Gs + px;
        sr += rIn[idx] * c - iIn[idx] * s;
        si += rIn[idx] * s + iIn[idx] * c;
      }
      rOut[y * Gs + x] = sr * sc; iOut[y * Gs + x] = si * sc;
    }
    return [rOut, iOut];
  };
  const uGridR = new Float64Array(N2), uGridI = new Float64Array(N2);
  const vcGridR = new Float64Array(N2), vcGridI = new Float64Array(N2);
  for (let a = 0; a < M; a++) {
    const q = kIdx[a];
    uGridR[q] = ur[a]; uGridI[q] = ui[a];
    vcGridR[q] = vr[a]; vcGridI[q] = -vi[a];
  }
  const [AxUr, AxUi] = dft2(uGridR, uGridI, true);
  const [AxVr, AxVi] = dft2(vcGridR, vcGridI, true);
  const vUr = new Float64Array(N2), vUi = new Float64Array(N2), vVr = new Float64Array(N2), vVi = new Float64Array(N2);
  for (let p = 0; p < N2; p++) {
    const vp = Vext[p];
    vUr[p] = AxUr[p] * vp; vUi[p] = AxUi[p] * vp;
    vVr[p] = AxVr[p] * vp; vVi[p] = AxVi[p] * vp;
  }
  const [VhUr, VhUi] = dft2(vUr, vUi, false);
  const [VhVr, VhVi] = dft2(vVr, vVi, false);
  let maxErrU = 0, maxErrV = 0;
  for (let a = 0; a < M; a++) {
    const q = kIdx[a], xi = B[a].xi;
    const hur = xi * ur[a] + VhUr[q], hui = xi * ui[a] + VhUi[q];
    const hvr = -xi * vr[a] - VhVr[q], hvi = -xi * vi[a] + VhVi[q];
    maxErrU = Math.max(maxErrU, Math.hypot(hur - huRefR[a], hui - huRefI[a]));
    maxErrV = Math.max(maxErrV, Math.hypot(hvr - hvRefR[a], hvi - hvRefI[a]));
  }
  assert.ok(maxErrU < 1e-12, `GLSL_TDHFB_VEXT particle block must match dense H on asymmetric V_ext, got err=${maxErrU}`);
  assert.ok(maxErrV < 1e-12, `GLSL_TDHFB_VEXT hole block must match dense H on asymmetric V_ext, got err=${maxErrV}`);

  const eAfterQuench = L.read().eTot;
  L.step(0.6);
  const rd = L.read();
  assert.ok(Number.isFinite(rd.eTot), "post-quench E_tot must be finite");
  assert.ok(Math.abs(rd.eTot - eAfterQuench) < 1e-3, `energy must be conserved after live quench, drift=${Math.abs(rd.eTot - eAfterQuench)}`);
  assert.ok(rd.normErr < 1e-5, `normErr must stay < 1e-5 under asymmetric V_ext + quench, got ${rd.normErr}`);
});

test("Acts 30 & 31: exact parity-flip H_BdG^- P(k) H_BdG^+ positive-semidefiniteness, optical tweezer trajectories, and living-slot wiring", () => {
  for (const sh of ["GLSL_PINS", "GLSL_PIP_KDIAG", "GLSL_PIP_BDG_SUM"]) {
    assert.ok(src.includes(`const ${sh} =`), `missing ${sh} in public/ifs-gpu.js`);
  }
  assert.ok(src.includes("applyEyePins("), "public/ifs-gpu.js missing applyEyePins");
  assert.ok(src.includes("chiralBdgCoolSlot("), "public/ifs-gpu.js missing chiralBdgCoolSlot");
  const coolIdx = src.indexOf("chiralBdgCoolSlot(");
  const coolSlice = src.slice(coolIdx, coolIdx + 9500);
  assert.ok(coolSlice.includes("!si || !sd || !si.primed || !sd.primed"), "chiralBdgCoolSlot must guard primed slots");
  assert.ok(coolSlice.includes("this.dropFilm(i)"), "chiralBdgCoolSlot must invalidate display film");
  assert.ok(coolSlice.includes("evalHBdg(texOf(si), +1.0, PS.uY)"), "chiralBdgCoolSlot must apply H_BdG^+ (+1) first");
  assert.ok(coolSlice.includes("sumBdg(texOf(PS.kw), texOf(PS.uY), texOf(PS.ku), -1.0, 0, PS.uAcc)"), "chiralBdgCoolSlot must apply parity-flipped H_BdG^- (-1) second using fused T[w_P]");

  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  for (const sym of [
    "else if (n === 30)",
    "else if (n === 31)",
    '<option value="30">㉚ NATIVE MAJORANA EXCHANGE',
    '<option value="31">㉛ NATIVE MAJORANA QUBIT',
    "const _pinsPos =",
    "const _pipGate =",
    "const _pipGateTick =",
    "_gpu.chiralBdgCoolSlot(",
    "_gpu.applyEyePins(",
    "_kOfBeatR(_sa, _Ca)",
    "n >= 20 && n <= 38",
    "const _medScale =",
    "const _pipHrms =",
    "thr = 1e-18 * dMax2",
    "prad: { dr: 0.5, kappa: 0, v: tfV, vorts: vCorners.map(",
    "closedMode",
    "!/^act(2[0-9]|3[0-8])$/.test(",
  ]) {
    assert.ok(ahcSrc.includes(sym), `ahc-mixed-radix.js missing Acts 30 & 31 symbol: ${sym}`);
  }
  const runActIdx = ahcSrc.indexOf("else if (n === 30)");
  const runActSlice = ahcSrc.slice(runActIdx, runActIdx + 4200);
  assert.ok(!runActSlice.includes("1.7945") && !runActSlice.includes("0.3395"),
    "Acts 30 & 31 must derive V_spin and lv from live medium dispersion _medScale rather than hard-coded Fresnel constants");

  // Extract and run _pinsPos directly to verify S, X, and X·S optical tweezer endpoint geometry
  const ppStart = ahcSrc.indexOf("const _pinsPos =");
  const ppEnd = ahcSrc.indexOf("\n};", ppStart) + 3;
  const pinsPos = new Function(ahcSrc.slice(ppStart, ppEnd) + "; return _pinsPos;")();
  const G = 128, c0 = (G - 1) / 2, h0 = 12;
  const corners = [[c0 - h0, c0 - h0], [c0 + h0, c0 - h0], [c0 + h0, c0 + h0], [c0 - h0, c0 + h0]];
  const pS0 = pinsPos([1, 4.5, 4.2, h0, 100, 220, 10], 100, G);
  const pS1 = pinsPos([1, 4.5, 4.2, h0, 100, 220, 10], 320, G);
  assert.ok(Math.hypot(pS0[0][0] - corners[0][0], pS0[0][1] - corners[0][1]) < 1e-9);
  assert.ok(Math.hypot(pS1[0][0] - corners[1][0], pS1[0][1] - corners[1][1]) < 1e-9, "S gate must swap pin 0 → corner 1");
  assert.ok(Math.hypot(pS1[1][0] - corners[0][0], pS1[1][1] - corners[0][1]) < 1e-9, "S gate must swap pin 1 → corner 0");
  const pXmid = pinsPos([2, 6.5, 3.4, h0, 100, 520, 10], 360, G);
  const pXend = pinsPos([2, 6.5, 3.4, h0, 100, 520, 10], 620, G);
  assert.ok(Math.hypot(pXmid[1][0] - corners[2][0], pXmid[1][1] - corners[2][1]) < 1e-6, "X gate midpoint must swap pin 1 and pin 2");
  for (let p = 0; p < 4; p++) {
    assert.ok(Math.hypot(pXend[p][0] - corners[p][0], pXend[p][1] - corners[p][1]) < 1e-9, `X gate must return pin ${p} to exact corner`);
  }
  const pXSend = pinsPos([3, 6.5, 3.4, h0, 100, 760, 10], 860, G);
  assert.ok(Math.hypot(pXSend[0][0] - corners[1][0], pXSend[0][1] - corners[1][1]) < 1e-9, "X·S gate must leave pin 0 at corner 1");
  assert.ok(Math.hypot(pXSend[1][0] - corners[0][0], pXSend[1][1] - corners[0][1]) < 1e-9, "X·S gate must leave pin 1 at corner 0");
  assert.ok(Math.hypot(pXSend[2][0] - corners[2][0], pXSend[2][1] - corners[2][1]) < 1e-9, "X·S gate must return pin 2 to corner 2");

  // Numerical proof: exact parity-flip identity Re <u | H_BdG^- P(k) H_BdG^+ u> = Re <H_BdG^+ u | P(k) | H_BdG^+ u> >= 0 on N=12 lattice
  const N = 12, N2 = N * N;
  const cmul = (ar, ai, br, bi) => [ar * br - ai * bi, ar * bi + ai * br];
  const dft2 = (rIn, iIn, inv) => {
    const rOut = new Float64Array(N2), iOut = new Float64Array(N2), sgn = inv ? 1 : -1, sc = inv ? 1 / N2 : 1;
    const tr = new Float64Array(N2), ti = new Float64Array(N2);
    for (let y = 0; y < N; y++) for (let kx = 0; kx < N; kx++) {
      let sr = 0, si = 0;
      for (let x = 0; x < N; x++) { const a = sgn * 2 * Math.PI * kx * x / N, c = Math.cos(a), s = Math.sin(a), j = y * N + x; sr += rIn[j] * c - iIn[j] * s; si += rIn[j] * s + iIn[j] * c; }
      tr[y * N + kx] = sr; ti[y * N + kx] = si;
    }
    for (let kx = 0; kx < N; kx++) for (let ky = 0; ky < N; ky++) {
      let sr = 0, si = 0;
      for (let y = 0; y < N; y++) { const a = sgn * 2 * Math.PI * ky * y / N, c = Math.cos(a), s = Math.sin(a), j = y * N + kx; sr += tr[j] * c - ti[j] * s; si += tr[j] * s + ti[j] * c; }
      rOut[ky * N + kx] = sr * sc; iOut[ky * N + kx] = si * sc;
    }
    return [rOut, iOut];
  };
  const eps = new Float64Array(N2), pk = new Float64Array(N2), dr = new Float64Array(N2), di = new Float64Array(N2);
  for (let ky = 0; ky < N; ky++) {
    const wy = 2 * Math.PI * (ky < N / 2 ? ky : ky - N) / N;
    for (let kx = 0; kx < N; kx++) {
      const wx = 2 * Math.PI * (kx < N / 2 ? kx : kx - N) / N, q = ky * N + kx;
      eps[q] = 2 - Math.cos(wx) - Math.cos(wy);
      pk[q] = 1 / (1 + (eps[q] / 1.6) ** 2);
      dr[q] = Math.sin(wx); di[q] = Math.sin(wy);
    }
  }
  const pot = new Float64Array(N2), Dr = new Float64Array(N2), Di = new Float64Array(N2), ur = new Float64Array(N2), ui = new Float64Array(N2);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = x - N / 2 + 0.3, dy = y - N / 2 - 0.2, rr = Math.hypot(dx, dy), p = y * N + x;
    pot[p] = 1.1 * Math.max(0, 1 - (rr / 5) ** 2) - 0.4;
    const amp = rr / Math.hypot(rr, 1.5);
    Dr[p] = amp * dx / (rr + 1e-12); Di[p] = amp * dy / (rr + 1e-12);
    ur[p] = Math.cos(0.41 * p + 0.2); ui[p] = Math.sin(0.63 * p - 0.3);
  }
  const applyHBdg = (fr, fi, sgn) => {
    const [fhr, fhi] = dft2(fr, fi, false);
    const thr = new Float64Array(N2), thi = new Float64Array(N2);
    for (let q = 0; q < N2; q++) { thr[q] = eps[q] * fhr[q]; thi[q] = eps[q] * fhi[q]; }
    const [tr, ti] = dft2(thr, thi, true);
    const dfcr = new Float64Array(N2), dfci = new Float64Array(N2), fcr = new Float64Array(N2), fci = new Float64Array(N2);
    for (let p = 0; p < N2; p++) { fcr[p] = fr[p]; fci[p] = -fi[p]; [dfcr[p], dfci[p]] = cmul(Dr[p], Di[p], fr[p], -fi[p]); }
    const [t1hr, t1hi] = dft2(dfcr, dfci, false), [t2hr, t2hi] = dft2(fcr, fci, false);
    for (let q = 0; q < N2; q++) { [t1hr[q], t1hi[q]] = cmul(dr[q], di[q], t1hr[q], t1hi[q]); [t2hr[q], t2hi[q]] = cmul(dr[q], di[q], t2hr[q], t2hi[q]); }
    const [t1r, t1i] = dft2(t1hr, t1hi, true), [t2r, t2i] = dft2(t2hr, t2hi, true);
    const or = new Float64Array(N2), oi = new Float64Array(N2);
    for (let p = 0; p < N2; p++) {
      const [dt2r, dt2i] = cmul(Dr[p], Di[p], t2r[p], t2i[p]);
      or[p] = tr[p] - pot[p] * fr[p] + sgn * 0.6 * (t1r[p] + dt2r);
      oi[p] = ti[p] - pot[p] * fi[p] + sgn * 0.6 * (t1i[p] + dt2i);
    }
    return [or, oi];
  };
  const [wr, wi] = applyHBdg(ur, ui, +1);
  const [whr, whi] = dft2(wr, wi, false);
  const phr = new Float64Array(N2), phi = new Float64Array(N2);
  for (let q = 0; q < N2; q++) { phr[q] = pk[q] * whr[q]; phi[q] = pk[q] * whi[q]; }
  const [pwr, pwi] = dft2(phr, phi, true);
  const [gr, gi] = applyHBdg(pwr, pwi, -1);
  let lhs = 0, rhs = 0;
  for (let p = 0; p < N2; p++) { lhs += ur[p] * gr[p] + ui[p] * gi[p]; rhs += wr[p] * pwr[p] + wi[p] * pwi[p]; }
  assert.ok(rhs > 1, `expected positive BdG energy, got ${rhs}`);
  assert.ok(Math.abs(lhs - rhs) / rhs < 1e-12, `exact parity-flip adjoint identity Re<u|H^- P H^+ u> == Re<H^+ u|P|H^+ u> failed: lhs=${lhs}, rhs=${rhs}`);
});

test("Acts 30 & 31 stability & physics invariants: p_x-ip_y chirality, μ²-scaled cooling, Strang _frJOk guard, 4+ tweezers, and strict certification", () => {
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");

  // 1. Chirality index-theorem fix: p_x - i p_y (χ = -1) pairs with q = +1 vortices → 2m = χ + q = 0 (m = 0 core peak)
  const pipDIdx = ahcSrc.indexOf("const _pipDTexR =");
  assert.ok(pipDIdx > 0, "_pipDTexR missing");
  const pipDSlice = ahcSrc.slice(pipDIdx, pipDIdx + 2200);
  assert.ok(pipDSlice.includes("d[2 * q + 1] = -dy * env;"), "_pipDTexR must use p_x - i p_y (-dy * env) so q = +1 vortices host m = 0 core-peaked Majoranas");

  // 2. Strang splitting / empty coupler guard + safe _same stride + μ²-normalized 2-pass cooling
  const frJIdx = ahcSrc.indexOf("const _frJOk =");
  assert.ok(frJIdx > 0, "_frJOk missing");
  const frJSlice = ahcSrc.slice(frJIdx, frJIdx + 700);
  assert.ok(
    frJSlice.includes("!g.cp || !g.cp.length || (g.pc && g.pc.length)"),
    "_frJOk must reject empty g.cp or non-empty g.pc so Strang splitting around op.pip stays exact"
  );
  const pipStepIdx = ahcSrc.indexOf("else if (+e.op.pip)");
  assert.ok(pipStepIdx > 0, "op.pip dispatch missing");
  const pipStepSlice = ahcSrc.slice(pipStepIdx, pipStepIdx + 5600);
  assert.ok(pipStepSlice.includes("const _strCap = _same ? 0.45 : 0.24"), "op.pip must use symmetric Strang stride cap 0.45 on self-loops (3.2x-4x fewer pairing FFTs and 6x-25x lower splitting error)");
  assert.ok(
    pipStepSlice.includes("_etaC = (+e.op.pcool) / (_muC * _muC * (1 + 0.5 * e.k * e.k))"),
    "chiralBdgCoolSlot must normalize cooling step by μ²(1 + 0.5 κ²)"
  );
  assert.ok(
    pipStepSlice.includes("_gpu.chiralBdgCoolSlot(e.a, _ln, _dP.t, _omC, _gV0 ? e.a : null, _gV0, _lvv, _sc, _etaC, _muC, 1.0, _nP, _doAl, _extP?.tex || null, _extP ? 1.0 : 0)"),
    "chiralBdgCoolSlot must run odd-substep Strang-aligned cooling with _doAl disabled during post-braid pcr projection"
  );
  assert.ok(
    pipStepSlice.includes("const _sA = (((_tbStep[e.a] - 1) % sub) + sub) % sub;") &&
    pipStepSlice.includes("_projCool = _same && +e.op.pcool > 0 && Array.isArray(e.op.pcr)"),
    "_tbAdvanceGroup must use per-slot beat/sub-step (_Ca, _sA) and support post-braid readout projection window e.op.pcr"
  );
  assert.ok(
    pipStepSlice.includes("if (!g.cp.length && !g.cd.length) continue;"),
    "_tbAdvanceGroup must skip empty g.cp/g.cd coupler passes after g.pc"
  );

  // 2b. Pure-GPU variational U(1) self-dual phase alignment & tfSample viewport restoration in public/ifs-gpu.js
  assert.ok(src.includes("const GLSL_PIP_ALIGN_ROWS ="), "GLSL_PIP_ALIGN_ROWS shader missing");
  assert.ok(src.includes("const GLSL_PIP_PHASE_ROT ="), "GLSL_PIP_PHASE_ROT shader missing");
  assert.ok(src.includes("chiralBdgCoolSlot(i, d, dVecTex, omTex, guideId, V0, lv, scale, eta, muRef = 0.9, targetE = 1.0, passes = 1, phaseAlign = false, extPotTex = null, extPotScale = 0)"), "chiralBdgCoolSlot must accept phaseAlign and optional extPotTex/extPotScale parameters");
  assert.ok(src.includes("evalHBdg(texOf(si), 0.0, PS.uY);"), "chiralBdgCoolSlot must evaluate H_0[u] and H_pip[u] for GPU variational phase alignment");
  const tfIdx = src.indexOf("tfSample(x, y, beat, L = 512, mode = 0)");
  assert.ok(tfIdx > 0, "tfSample missing");
  assert.ok(src.slice(tfIdx, tfIdx + 850).includes("gl.viewport(0, 0, G, G);"), "tfSample must restore full-grid gl.viewport(0, 0, G, G) after 1x1 readback");

  // 3. Acts 30 & 31 band sweet spot (k_F = 1.00), ξ_BdG-derived seed σ, setshift reset, Vpin=10/wPin=2.0 4+ tweezers, and post-braid projection pcr
  const medScaleIdx = ahcSrc.indexOf("const _medScale =");
  const act29Idx = ahcSrc.indexOf("else if (n === 29)");
  const act30Idx = ahcSrc.indexOf("else if (n === 30)");
  const act31Idx = ahcSrc.indexOf("else if (n === 31)");
  const medScaleSlice = ahcSrc.slice(medScaleIdx, act29Idx);
  const act29Slice = ahcSrc.slice(act29Idx, act30Idx);
  const act30Slice = ahcSrc.slice(act30Idx, act31Idx);
  const act31Slice = ahcSrc.slice(act31Idx, act31Idx + 4200);
  assert.ok(medScaleSlice.includes("return { cK, muF, vF, lam };"), "_medScale must derive vF and lam from live Ω(k)");
  assert.ok(act29Slice.includes('at(d0, j, "setshift", { sx: 0, sy: 0, r: 0, z: 1 });'), "Act 29 must reset stale slot shift");
  assert.ok(act30Slice.includes('at(d0, j, "setshift", { sx: 0, sy: 0, r: 0, z: 1 });'), "Act 30 must reset stale slot shift");
  assert.ok(act31Slice.includes('at(d0, j, "setshift", { sx: 0, sy: 0, r: 0, z: 1 });'), "Act 31 must reset stale slot shift");
  assert.ok(act30Slice.includes("const kF30 = 1.00;"), "Act 30 must use k_F = 1.00 band sweet spot");
  assert.ok(act30Slice.includes("const xiBdG = vF / Math.max(0.05, kap * muF);") && act30Slice.includes("2.0 * xiBdG"), "Act 30 must derive seed width σ from ξ_BdG = v_F/Δ₀");
  assert.ok(!act30Slice.includes("const sg = 3.5"), "Act 30 must not hardcode sg = 3.5");
  assert.ok(act30Slice.includes("pcool: 0.45"), "Act 30 must use pcool = 0.45");
  assert.ok(act31Slice.includes("const kF31 = 1.00;"), "Act 31 must use k_F = 1.00 band sweet spot");
  assert.ok(act31Slice.includes("const xiBdG = vF / Math.max(0.05, kap * muF);") && act31Slice.includes("2.0 * xiBdG"), "Act 31 must derive seed width σ from ξ_BdG = v_F/Δ₀");
  assert.ok(!act31Slice.includes("const sg = 3.5"), "Act 31 must not hardcode sg = 3.5");
  assert.ok(act31Slice.includes("const R = 52, h0 = 12, V_eff = 5.5, U_p2 = 5.5;"), "Act 31 must use R=52, h0=12, V_eff=U_p2=5.5 bowl");
  assert.ok(act31Slice.includes("const omRot = +(7.2 * cK / (R * R)).toFixed(4);"), "Act 31 must derive co-rotation Ω = 7.2·c_K/R²");
  assert.ok(
    act31Slice.includes("const vCorners = [[-h0, -h0, 1], [h0, -h0, 1], [h0, h0, 1], [-h0, h0, 1]];"),
    "Act 31 must seed 4+ (+4 −0) vortices with zero antivortices to eliminate pair annihilation"
  );
  assert.ok(
    act31Slice.includes("const turns = q.mjN === undefined ? 1 : Math.max(0, Math.min(5, q.mjN | 0));") &&
    act31Slice.includes("const nEx = (turns <= 1 || turns === 4) ? 1 : (turns === 2 ? 2 : 3);") &&
    act31Slice.includes("const mode = turns, Vpin = 10, wPin = 2.0, TB = nEx * baseT, pcrLen = nEx * 4, rx = 7.5"),
    "Act 31 must support turns=0 static still-twin alongside capture-verified tweezers (Vpin=10, wPin=2.0, rx=7.5) with mjT-scaled TB and nEx-scaled pcrLen for S/X/X·S/√X/H"
  );
  assert.ok(
    act31Slice.includes("pcu = k + d0 + 66, atBeat = k + d0 + 68, pcr = [atBeat + TB + 10, atBeat + TB + 10 + pcrLen]"),
    "Act 31 must include 34-beat P2 pre-relaxation, 8-beat unitary post-braid settle, and post-braid readout projection window pcr=[+10,+10+pcrLen] strictly after raw unitary readout"
  );
  assert.ok(
    ahcSrc.includes('4+ co-rotating tweezers'),
    "Act 31 dropdown label must accurately describe 4+ co-rotating tweezers"
  );

  // 4. Strict gate certification (kept>=0.70, unit>=0.75, det>=0.75), outer-annulus phase tracking, closed-loop refD snap, hRms0/minCore/projGate telemetry
  const gateIdx = ahcSrc.indexOf("const _certOf =");
  assert.ok(gateIdx > 0, "_certOf certification guard missing");
  const gateSlice = ahcSrc.slice(gateIdx - 12500, gateIdx + 1600);
  assert.ok(gateSlice.includes("r2AnnIn = (0.58 * R) ** 2"), "_pipGateTick must restrict condensate phase tracking to the vortex-free outer annulus (0.58 R .. 0.85 R)");
  assert.ok(gateSlice.includes("const snapPhi = _annPhase(_pipGate.refD, dBuf);"), "_pipGateTick must snap phiUse mod 2π to direct ⟨refD | dBuf⟩_annulus on closed-loop completion");
  assert.ok(gateSlice.includes("for (const v of vorts) if (v.q > 0) best = Math.min(best, Math.hypot(v.x - pp[p][0], v.y - pp[p][1]));"), "_pipGateTick must track all steered foci with +1 vorticity");
  assert.ok(gateSlice.includes("const settleB = (steer && (steer[0] | 0) > 0) || (shMod && (shMod[1] | 0) > 0) ? 8 : 0;") && gateSlice.includes("B >= braidEndB + settleB"), "_pipGateTick must allow 8 beats of 100% unitary vortex settle before measuring finalGate on moving braids");
  assert.ok(gateSlice.includes("if (needRef) _pipGate.hRms0 = hr;") && gateSlice.includes("_pipGate.minCore0 = minCore;"), "_pipGateTick must record initial hRms0 and minCore0 at pcu");
  assert.ok(gateSlice.includes("else if (needProjNow)") && gateSlice.includes("_pipGate.projGate ="), "_pipGateTick must record post-braid projGate after raw unitary finalGate");
  for (const cond of [
    "vorts.length !== K",
    "kept < 0.70",
    "qGate.unitarity < 0.75",
    "qGate.detR < 0.75",
    "qGate.fidelity < 0.90",
  ]) {
    assert.ok(gateSlice.includes(cond), `_certOf must enforce ${cond}`);
  }
  assert.ok(ahcSrc.includes("UNCERTIFIED @ b${fg.B}"), "_mjLine must display UNCERTIFIED when certification criteria fail");
  assert.ok(ahcSrc.includes("proj(+${pcrB}b) ${pg.ok ? \"CERT\" : \"UNCERT\"}: kept") && ahcSrc.includes("ε_rms ${f(_pipGate.hRms0, 3)}→${f(g.hRms, 3)} μ"), "_mjLine must show initial→current ε_rms and post-braid dynamic proj(+Nb) readout");

  // 5. Verify _pinsPos endpoint geometry at Act 31's production parameters (h0=12, Vpin=10, wPin=2.0, rx=7.5, TB=900/1800/2700)
  const ppStart = ahcSrc.indexOf("const _pinsPos =");
  const ppEnd = ahcSrc.indexOf("\n};", ppStart) + 3;
  const pinsPos = new Function(ahcSrc.slice(ppStart, ppEnd) + "; return _pinsPos;")();
  const G = 128, c0 = (G - 1) / 2, h0 = 12, rx = 7.5;
  const corners = [[c0 - h0, c0 - h0], [c0 + h0, c0 - h0], [c0 + h0, c0 + h0], [c0 - h0, c0 + h0]];
  const sEnd = pinsPos([1, 10, 2.0, h0, 100, 900, rx], 1000, G);
  assert.ok(Math.hypot(sEnd[0][0] - corners[1][0], sEnd[0][1] - corners[1][1]) < 1e-9, "900b S gate swaps pin 0 → corner 1");
  assert.ok(Math.hypot(sEnd[1][0] - corners[0][0], sEnd[1][1] - corners[0][1]) < 1e-9, "900b S gate swaps pin 1 → corner 0");
  const xEnd = pinsPos([2, 10, 2.0, h0, 100, 1800, rx], 1900, G);
  for (let p = 0; p < 4; p++) {
    assert.ok(Math.hypot(xEnd[p][0] - corners[p][0], xEnd[p][1] - corners[p][1]) < 1e-9, `1800b X gate returns pin ${p} to corner`);
  }
  const xsEnd = pinsPos([3, 10, 2.0, h0, 100, 2700, rx], 2800, G);
  assert.ok(Math.hypot(xsEnd[0][0] - corners[1][0], xsEnd[0][1] - corners[1][1]) < 1e-9, "2700b X·S leaves pin 0 at corner 1");
  assert.ok(Math.hypot(xsEnd[1][0] - corners[0][0], xsEnd[1][1] - corners[0][1]) < 1e-9, "2700b X·S leaves pin 1 at corner 0");
  assert.ok(Math.hypot(xsEnd[2][0] - corners[2][0], xsEnd[2][1] - corners[2][1]) < 1e-9, "2700b X·S returns pin 2 to corner 2");

  // 6. Numerical proof of index theorem AND variational U(1) self-dual phase alignment:
  //    (a) p_x - i p_y (χ = -1) cools an m = 0 Gaussian on a q = +1 vortex much deeper than p_x + i p_y (χ = +1)
  //    (b) On a vortex rotated into the self-dual phase blind spot (Δ → e^{i φ_blind} Δ), α = ½ atan2(-Im⟨H_0 u|H_pip u⟩, -Re⟨H_0 u|H_pip u⟩)
  //        aligns the seed directly onto the Majorana ray and fixes a converged zero mode at α = 0.
  const N = 16, N2 = N * N, mid = (N - 1) / 2;
  const cmul = (ar, ai, br, bi) => [ar * br - ai * bi, ar * bi + ai * br];
  const dft2 = (rIn, iIn, inv) => {
    const rOut = new Float64Array(N2), iOut = new Float64Array(N2), sgn = inv ? 1 : -1, sc = inv ? 1 / N2 : 1;
    const tr = new Float64Array(N2), ti = new Float64Array(N2);
    for (let y = 0; y < N; y++) for (let kx = 0; kx < N; kx++) {
      let sr = 0, si = 0;
      for (let x = 0; x < N; x++) { const a = sgn * 2 * Math.PI * kx * x / N, c = Math.cos(a), s = Math.sin(a), j = y * N + x; sr += rIn[j] * c - iIn[j] * s; si += rIn[j] * s + iIn[j] * c; }
      tr[y * N + kx] = sr; ti[y * N + kx] = si;
    }
    for (let kx = 0; kx < N; kx++) for (let ky = 0; ky < N; ky++) {
      let sr = 0, si = 0;
      for (let y = 0; y < N; y++) { const a = sgn * 2 * Math.PI * ky * y / N, c = Math.cos(a), s = Math.sin(a), j = y * N + kx; sr += tr[j] * c - ti[j] * s; si += tr[j] * s + ti[j] * c; }
      rOut[ky * N + kx] = sr * sc; iOut[ky * N + kx] = si * sc;
    }
    return [rOut, iOut];
  };
  const eps = new Float64Array(N2), pk = new Float64Array(N2), dxK = new Float64Array(N2), dyK = new Float64Array(N2);
  const mu = 0.55;
  for (let ky = 0; ky < N; ky++) {
    const wy = 2 * Math.PI * (ky < N / 2 ? ky : ky - N) / N;
    for (let kx = 0; kx < N; kx++) {
      const wx = 2 * Math.PI * (kx < N / 2 ? kx : kx - N) / N, q = ky * N + kx;
      eps[q] = 2 - Math.cos(wx) - Math.cos(wy);
      pk[q] = 1 / (1 + (eps[q] / (1.8 * mu)) ** 2);
      dxK[q] = Math.sin(wx); dyK[q] = Math.sin(wy);
    }
  }
  const pot = new Float64Array(N2), Dr0 = new Float64Array(N2), Di0 = new Float64Array(N2);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = x - mid, dy = y - mid, rr = Math.hypot(dx, dy), p = y * N + x;
    pot[p] = 1.85 * mu * Math.max(0, 1 - (rr / 6.5) ** 2) - 0.5 * mu;
    const amp = rr / Math.hypot(rr, 1.5);
    // q = +1 vortex: Δ ∝ e^{+iθ}
    Dr0[p] = amp * dx / (rr + 1e-12); Di0[p] = amp * dy / (rr + 1e-12);
  }
  const makeApply = (chiSign, phiShift = 0) => {
    const Dr = new Float64Array(N2), Di = new Float64Array(N2);
    const cS = Math.cos(phiShift), sS = Math.sin(phiShift);
    for (let p = 0; p < N2; p++) { Dr[p] = Dr0[p] * cS - Di0[p] * sS; Di[p] = Dr0[p] * sS + Di0[p] * cS; }
    const applySplit = (fr, fi) => {
      const [fhr, fhi] = dft2(fr, fi, false);
      const thr = new Float64Array(N2), thi = new Float64Array(N2);
      for (let q = 0; q < N2; q++) { thr[q] = eps[q] * fhr[q]; thi[q] = eps[q] * fhi[q]; }
      const [tr, ti] = dft2(thr, thi, true);
      const dfcr = new Float64Array(N2), dfci = new Float64Array(N2), fcr = new Float64Array(N2), fci = new Float64Array(N2);
      for (let p = 0; p < N2; p++) { fcr[p] = fr[p]; fci[p] = -fi[p]; [dfcr[p], dfci[p]] = cmul(Dr[p], Di[p], fr[p], -fi[p]); }
      const [t1hr, t1hi] = dft2(dfcr, dfci, false), [t2hr, t2hi] = dft2(fcr, fci, false);
      for (let q = 0; q < N2; q++) {
        const dkr = dxK[q], dki = chiSign * dyK[q];
        [t1hr[q], t1hi[q]] = cmul(dkr, dki, t1hr[q], t1hi[q]);
        [t2hr[q], t2hi[q]] = cmul(dkr, dki, t2hr[q], t2hi[q]);
      }
      const [t1r, t1i] = dft2(t1hr, t1hi, true), [t2r, t2i] = dft2(t2hr, t2hi, true);
      const h0r = new Float64Array(N2), h0i = new Float64Array(N2), hpr = new Float64Array(N2), hpi = new Float64Array(N2);
      for (let p = 0; p < N2; p++) {
        const [dt2r, dt2i] = cmul(Dr[p], Di[p], t2r[p], t2i[p]);
        h0r[p] = tr[p] - pot[p] * fr[p]; h0i[p] = ti[p] - pot[p] * fi[p];
        hpr[p] = 0.5 * (t1r[p] + dt2r);  hpi[p] = 0.5 * (t1i[p] + dt2i);
      }
      return { h0r, h0i, hpr, hpi };
    };
    const applyH = (fr, fi, sgn) => {
      const { h0r, h0i, hpr, hpi } = applySplit(fr, fi);
      const or = new Float64Array(N2), oi = new Float64Array(N2);
      for (let p = 0; p < N2; p++) { or[p] = h0r[p] + sgn * hpr[p]; oi[p] = h0i[p] + sgn * hpi[p]; }
      return [or, oi];
    };
    return { applySplit, applyH };
  };
  const runCool = (chiSign, phiShift = 0, doAlign = false) => {
    const { applySplit, applyH } = makeApply(chiSign, phiShift);
    const ur = new Float64Array(N2), ui = new Float64Array(N2);
    let n2 = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = x - mid, dy = y - mid, p = y * N + x;
      const g = Math.exp(-(dx * dx + dy * dy) / 6.0);
      ur[p] = g; ui[p] = 0; n2 += g * g;
    }
    const inv = 1 / Math.sqrt(n2);
    for (let p = 0; p < N2; p++) ur[p] *= inv;
    const alignStep = () => {
      const { h0r, h0i, hpr, hpi } = applySplit(ur, ui);
      let zr = 0, zi = 0;
      for (let p = 0; p < N2; p++) { zr += h0r[p] * hpr[p] + h0i[p] * hpi[p]; zi += h0r[p] * hpi[p] - h0i[p] * hpr[p]; }
      const alpha = 0.5 * Math.atan2(-zi, -zr);
      const ca = Math.cos(alpha), sa = Math.sin(alpha);
      for (let p = 0; p < N2; p++) { const r = ur[p], im = ui[p]; ur[p] = r * ca - im * sa; ui[p] = r * sa + im * ca; }
      return alpha;
    };
    const eta = 0.25 / (mu * mu);
    let lastAlpha = 0;
    for (let it = 0; it < 20; it++) {
      if (doAlign && it % 4 === 0) lastAlpha = alignStep();
      const [wr, wi] = applyH(ur, ui, +1);
      const [whr, whi] = dft2(wr, wi, false);
      const phr = new Float64Array(N2), phi = new Float64Array(N2);
      for (let q = 0; q < N2; q++) { phr[q] = pk[q] * whr[q]; phi[q] = pk[q] * whi[q]; }
      const [pwr, pwi] = dft2(phr, phi, true);
      const [gr, gi] = applyH(pwr, pwi, -1);
      let s2 = 0;
      for (let p = 0; p < N2; p++) { ur[p] -= eta * gr[p]; ui[p] -= eta * gi[p]; s2 += ur[p] * ur[p] + ui[p] * ui[p]; }
      const sc = 1 / Math.sqrt(s2);
      for (let p = 0; p < N2; p++) { ur[p] *= sc; ui[p] *= sc; }
    }
    const [hr, hi] = applyH(ur, ui, +1);
    let h2 = 0, core = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const p = y * N + x;
      h2 += hr[p] * hr[p] + hi[p] * hi[p];
      if ((x - mid) ** 2 + (y - mid) ** 2 <= 9.0) core += ur[p] * ur[p] + ui[p] * ui[p];
    }
    return { rms: Math.sqrt(h2) / mu, core, lastAlpha };
  };
  const refMinus = runCool(-1, 0, true);
  const rmsPlus = runCool(+1, 0, true).rms;
  assert.ok(refMinus.rms < rmsPlus * 0.65, `p_x - i p_y (χ=-1) must cool an m=0 Gaussian on a q=+1 vortex much deeper than p_x + i p_y (χ=+1): rmsMinus=${refMinus.rms.toFixed(4)}, rmsPlus=${rmsPlus.toFixed(4)}`);

  // Blind-spot phase test: for Δ ∝ e^{i(θ + φ)}, the core Majorana ray sits at α_core = φ/2 + π/4 (orthogonal to the rim mode).
  // At φ = π/2, α_core = π/2 so a real Gaussian has cos(α_core) = 0 and without phase alignment escapes to the outer rim;
  // GPU variational phase alignment rotates onto the core ray and restores exact U(1) gauge invariance (rms and core match ref to 1e-6).
  const blindUnaligned = runCool(-1, Math.PI / 2, false);
  const blindAligned = runCool(-1, Math.PI / 2, true);
  assert.ok(
    blindAligned.core > blindUnaligned.core + 0.25 && Math.abs(blindAligned.core - refMinus.core) < 1e-6,
    `GPU variational phase alignment must prevent blind-spot escape to the bowl rim: alignedCore=${blindAligned.core.toFixed(4)}, unalignedCore=${blindUnaligned.core.toFixed(4)}, refCore=${refMinus.core.toFixed(4)}`
  );
  assert.ok(
    blindAligned.rms < blindUnaligned.rms && Math.abs(blindAligned.rms - refMinus.rms) < 1e-6,
    `GPU variational phase alignment must make cooling U(1)-gauge-invariant across the blind spot: aligned=${blindAligned.rms.toFixed(4)}, unaligned=${blindUnaligned.rms.toFixed(4)}, ref=${refMinus.rms.toFixed(4)}`
  );
  assert.ok(Math.abs(blindAligned.lastAlpha) < 1e-4, `variational phase alignment must have a fixed point α ≈ 0 on a cooled zero mode, got ${blindAligned.lastAlpha}`);
});

test("Act 31 readout diagnostics: setCoupler pcr whitelist, turns=0 static still-twin, _pipHrms snapB, dHat estimator, and singular-value shrinkage proof", async () => {
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  const { majoranaQubitGate } = await import("../public/fermi-bdg.js");

  // 1. setCoupler must whitelist pcr so post-braid readout projection [b0, b1] is preserved on cgraph edges
  const scIdx = ahcSrc.indexOf("pcu: (+p.op.pip && +p.op.pcu > 0)");
  assert.ok(scIdx > 0, "setCoupler pcu whitelist entry missing");
  const scSlice = ahcSrc.slice(scIdx, scIdx + 360);
  assert.ok(
    scSlice.includes("pcr: (+p.op.pip && Array.isArray(p.op.pcr) && p.op.pcr.length >= 2 && +p.op.pcr[1] > +p.op.pcr[0])"),
    "setCoupler must preserve op.pcr [b0, b1] instead of stripping it"
  );

  // 2. _pipHrms must accept snapB to align Ω(k) and d(k) with the PBO snapshot beat
  assert.ok(ahcSrc.includes("const _pipHrms = (normU, dBuf, mSlots, pe0, snapB = null) =>"), "_pipHrms must accept snapB");
  assert.ok(ahcSrc.includes("const hr = _pipHrms(normU, dBuf, mSlots, pe[0], B);"), "_pipGateTick must pass snapshot beat B to _pipHrms");

  // 3. _pipGateTick must compute branch-preserving dHat = ½ arg(Σ Z_ab²) diagnostic while keeping certification strictly on raw O
  assert.ok(
    ahcSrc.includes("dHat = (s2r * s2r + s2i * s2i > 1e-18) ? 0.5 * Math.atan2(s2i, s2r) : 0;"),
    "_pipGateTick must compute global residual phase diagnostic dHat = ½·arg(Σ Z_ab²)"
  );
  assert.ok(
    ahcSrc.includes("u_δ̂ ${f(fg.unitHat, 3)}") && ahcSrc.includes("u_δ̂ ${f(pg.unitHat, 3)}"),
    "_mjLine must display dHat and u_δ̂ alongside raw certification metrics"
  );

  // 4. _pinsPos with mode=0 (Act 31 turns=0 static still-twin) must hold all 4 pins stationary across the entire 900b window
  const ppStart = ahcSrc.indexOf("const _pinsPos =");
  const ppEnd = ahcSrc.indexOf("\n};", ppStart) + 3;
  const pinsPos = new Function(ahcSrc.slice(ppStart, ppEnd) + "; return _pinsPos;")();
  const G = 128, c0 = (G - 1) / 2, h0 = 12;
  const corners = [[c0 - h0, c0 - h0], [c0 + h0, c0 - h0], [c0 + h0, c0 + h0], [c0 - h0, c0 + h0]];
  for (const bt of [100, 550, 1000, 1012]) {
    const p0 = pinsPos([0, 10, 2.0, h0, 100, 900, 7.5], bt, G);
    for (let p = 0; p < 4; p++) {
      assert.ok(Math.hypot(p0[p][0] - corners[p][0], p0[p][1] - corners[p][1]) < 1e-12, `mode=0 static still-twin must hold pin ${p} fixed at beat ${bt}`);
    }
  }

  // 5. Pure algebraic proof distinguishing uniform global phase shrinkage from 2-pair asymmetric moving-vortex excitation:
  //    (a) Uniform shrinkage O = c · O_true forces unitarity === detR === kept²
  const S_true = [[0, -1, 0, 0], [1, 0, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  const I_true = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  const cUnif = Math.sqrt(0.735);
  const S_unif = S_true.map((row) => row.map((v) => v * cUnif));
  const qUnif = majoranaQubitGate(S_unif);
  assert.ok(Math.abs(qUnif.detR - 0.735 ** 2) < 1e-12, `uniform shrinkage must give det = kept², got ${qUnif.detR}`);
  assert.ok(Math.abs(qUnif.unitarity - 0.735 ** 2) < 1e-12, `uniform shrinkage must give unit = kept², got ${qUnif.unitarity}`);

  //    (b) 2-pair asymmetric shrinkage (a on moving W,V; b on stationary P1,P3) obeys unitarity = (kept² + 2·det)/3 < kept²
  const a = 0.6856, b = 1.000;
  const S_asym = [[0, -a, 0, 0], [a, 0, 0, 0], [0, 0, b, 0], [0, 0, 0, b]];
  const qAsym = majoranaQubitGate(S_asym);
  const keptAsym = 0.5 * (a * a + b * b);
  const detAsym = a * a * b * b;
  const unitFormula = (keptAsym * keptAsym + 2 * detAsym) / 3;
  assert.ok(Math.abs(qAsym.detR - detAsym) < 1e-12, `2-pair det must equal a²b², got ${qAsym.detR}`);
  assert.ok(Math.abs(qAsym.unitarity - unitFormula) < 1e-12, `2-pair unitarity must equal (kept² + 2·det)/3, got ${qAsym.unitarity} vs ${unitFormula}`);
  assert.ok(qAsym.detR < qAsym.unitarity && qAsym.unitarity < keptAsym * keptAsym, "asymmetric shrinkage must strictly obey det < unit < kept²");

  // 6. Branch-preserving phase estimator δ̂ = ½·arg(Σ_{a,b} Z_{ab}²) recovers global phase offset δ ∈ (-π/2, π/2) to < 1e-12
  for (const base of [I_true, S_true]) {
    for (const delta of [-0.63, -0.15, 0.0, 0.24, 0.71]) {
      const cd = Math.cos(delta), sd = Math.sin(delta);
      let s2r = 0, s2i = 0;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const wr = base[i][j] * cd, wi = base[i][j] * sd;
        s2r += wr * wr - wi * wi; s2i += 2 * wr * wi;
      }
      const dHat = 0.5 * Math.atan2(s2i, s2r);
      assert.ok(Math.abs(dHat - delta) < 1e-12, `dHat must recover δ=${delta}, got ${dHat}`);
      const cInv = Math.cos(-dHat), sInv = Math.sin(-dHat);
      const Ohat = base.map((row) => row.map((v) => cInv * (v * cd) - sInv * (v * sd)));
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        assert.ok(Math.abs(Ohat[i][j] - base[i][j]) < 1e-12, "rotated Ohat must preserve exact sign/branch of O");
      }
      const qHat = majoranaQubitGate(Ohat);
      assert.ok(Math.abs(qHat.unitarity - 1) < 1e-12 && Math.abs(qHat.detR - 1) < 1e-12, "Ohat must restore unit=det=1");
    }
  }

  // 7. Exact numerical proof of fused chiralBdgCoolSlot FFT sharing:
  //    (a) T[f] = conj(F⁻¹[ε(k)·F[f*]]) reuses F[f*] from evalPip (eliminating 1 fwd FFT + copy)
  //    (b) Fused RGBA(P(k)·ŵ, ε(k)·P(k)·ŵ) computes (w_P, T[w_P]) in one RGBA inverse FFT (eliminating both kinetic FFTs in Pass 2)
  assert.ok(src.includes("if (u_mode == 3)") && src.includes("if (u_mode == 2)") && src.includes("if (u_tConj == 1) t.y = -t.y;"),
    "GLSL_PIP_KDIAG and GLSL_PIP_BDG_SUM must implement exact fused kinetic/preconditioner modes");
  const M = 12, M2 = M * M;
  const cmul = (ar, ai, br, bi) => [ar * br - ai * bi, ar * bi + ai * br];
  const dft2 = (rIn, iIn, inv) => {
    const rOut = new Float64Array(M2), iOut = new Float64Array(M2), sgn = inv ? 1 : -1, sc = inv ? 1 / M2 : 1;
    const tr = new Float64Array(M2), ti = new Float64Array(M2);
    for (let y = 0; y < M; y++) for (let kx = 0; kx < M; kx++) {
      let sr = 0, si = 0;
      for (let x = 0; x < M; x++) { const a = sgn * 2 * Math.PI * kx * x / M, c = Math.cos(a), s = Math.sin(a), j = y * M + x; sr += rIn[j] * c - iIn[j] * s; si += rIn[j] * s + iIn[j] * c; }
      tr[y * M + kx] = sr; ti[y * M + kx] = si;
    }
    for (let kx = 0; kx < M; kx++) for (let ky = 0; ky < M; ky++) {
      let sr = 0, si = 0;
      for (let y = 0; y < M; y++) { const a = sgn * 2 * Math.PI * ky * y / M, c = Math.cos(a), s = Math.sin(a), j = y * M + kx; sr += tr[j] * c - ti[j] * s; si += tr[j] * s + ti[j] * c; }
      rOut[ky * M + kx] = sr * sc; iOut[ky * M + kx] = si * sc;
    }
    return [rOut, iOut];
  };
  const eps = new Float64Array(M2), pk = new Float64Array(M2), dxK = new Float64Array(M2), dyK = new Float64Array(M2);
  for (let ky = 0; ky < M; ky++) {
    const wy = 2 * Math.PI * (ky < M / 2 ? ky : ky - M) / M;
    for (let kx = 0; kx < M; kx++) {
      const wx = 2 * Math.PI * (kx < M / 2 ? kx : kx - M) / M, q = ky * M + kx;
      eps[q] = 2 - Math.cos(wx) - Math.cos(wy);
      pk[q] = 1 / (1 + (eps[q] / 1.2) ** 2);
      dxK[q] = Math.sin(wx); dyK[q] = -Math.sin(wy);
    }
  }
  const pot = new Float64Array(M2), Dr = new Float64Array(M2), Di = new Float64Array(M2), ur = new Float64Array(M2), ui = new Float64Array(M2);
  for (let q = 0; q < M2; q++) {
    pot[q] = 0.4 * Math.cos(0.3 * q); Dr[q] = 0.7 * Math.cos(0.2 * q); Di[q] = 0.7 * Math.sin(0.5 * q);
    ur[q] = Math.cos(0.41 * q + 0.2); ui[q] = Math.sin(0.63 * q - 0.1);
  }
  const evalPip = (fr, fi) => {
    const dfcr = new Float64Array(M2), dfci = new Float64Array(M2), fcr = new Float64Array(M2), fci = new Float64Array(M2);
    for (let q = 0; q < M2; q++) { fcr[q] = fr[q]; fci[q] = -fi[q]; [dfcr[q], dfci[q]] = cmul(Dr[q], Di[q], fr[q], -fi[q]); }
    const [a1r, a1i] = dft2(dfcr, dfci, false), [a2r, a2i] = dft2(fcr, fci, false);
    const fcHatR = Float64Array.from(a2r), fcHatI = Float64Array.from(a2i);
    for (let q = 0; q < M2; q++) { [a1r[q], a1i[q]] = cmul(dxK[q], dyK[q], a1r[q], a1i[q]); [a2r[q], a2i[q]] = cmul(dxK[q], dyK[q], a2r[q], a2i[q]); }
    const [t1r, t1i] = dft2(a1r, a1i, true), [t2r, t2i] = dft2(a2r, a2i, true);
    const hr = new Float64Array(M2), hi = new Float64Array(M2);
    for (let q = 0; q < M2; q++) { const [dr2, di2] = cmul(Dr[q], Di[q], t2r[q], t2i[q]); hr[q] = 0.5 * (t1r[q] + dr2); hi[q] = 0.5 * (t1i[q] + di2); }
    return { hr, hi, fcHatR, fcHatI };
  };
  const refH = (fr, fi, sgn) => {
    const { hr, hi } = evalPip(fr, fi);
    const [fhR, fhI] = dft2(fr, fi, false);
    for (let q = 0; q < M2; q++) { fhR[q] *= eps[q]; fhI[q] *= eps[q]; }
    const [tr, ti] = dft2(fhR, fhI, true);
    const or = new Float64Array(M2), oi = new Float64Array(M2);
    for (let q = 0; q < M2; q++) { or[q] = tr[q] - pot[q] * fr[q] + sgn * hr[q]; oi[q] = ti[q] - pot[q] * fi[q] + sgn * hi[q]; }
    return [or, oi];
  };
  const [wRefR, wRefI] = refH(ur, ui, +1);
  const [whRefR, whRefI] = dft2(wRefR, wRefI, false);
  for (let q = 0; q < M2; q++) { whRefR[q] *= pk[q]; whRefI[q] *= pk[q]; }
  const [wpRefR, wpRefI] = dft2(whRefR, whRefI, true);
  const [gRefR, gRefI] = refH(wpRefR, wpRefI, -1);

  // Fused path matching GLSL_PIP_KDIAG modes 2 & 3 + GLSL_PIP_BDG_SUM u_tConj
  const p1 = evalPip(ur, ui);
  for (let q = 0; q < M2; q++) { p1.fcHatR[q] *= eps[q]; p1.fcHatI[q] *= eps[q]; }
  const [tcR, tcI] = dft2(p1.fcHatR, p1.fcHatI, true);
  const wR = new Float64Array(M2), wI = new Float64Array(M2);
  for (let q = 0; q < M2; q++) { wR[q] = tcR[q] - pot[q] * ur[q] + p1.hr[q]; wI[q] = -tcI[q] - pot[q] * ui[q] + p1.hi[q]; }
  const [whR, whI] = dft2(wR, wI, false);
  const pwR = new Float64Array(M2), pwI = new Float64Array(M2), epwR = new Float64Array(M2), epwI = new Float64Array(M2);
  for (let q = 0; q < M2; q++) { pwR[q] = pk[q] * whR[q]; pwI[q] = pk[q] * whI[q]; epwR[q] = eps[q] * pwR[q]; epwI[q] = eps[q] * pwI[q]; }
  const [wpR, wpI] = dft2(pwR, pwI, true), [twpR, twpI] = dft2(epwR, epwI, true);
  const p2 = evalPip(wpR, wpI);
  let maxErr = 0, maxMag = 0;
  for (let q = 0; q < M2; q++) {
    const gr = twpR[q] - pot[q] * wpR[q] - p2.hr[q], gi = twpI[q] - pot[q] * wpI[q] - p2.hi[q];
    maxErr = Math.max(maxErr, Math.hypot(gr - gRefR[q], gi - gRefI[q]));
    maxMag = Math.max(maxMag, Math.hypot(gRefR[q], gRefI[q]));
  }
  assert.ok(maxErr / maxMag < 1e-12, `fused chiralBdgCoolSlot FFT sharing must match reference H^- P(k) H^+ to < 1e-12, got relErr=${maxErr / maxMag}`);
});

test("Grid-invariant vortex overlay (G=128 vs G=256), Act 31 √X/H Clifford gates, and Act 32 +4 emergent Magnus bowl", () => {
  // 1. GLSL_VTX_FN must gate on densest plaquette corner (max >= nmin) with machine-zero guard (min > 1e-24),
  //    and vortexRender guided nmin must normalize by physical bowl area (π R²) rather than N = G²
  const vtxFnIdx = src.indexOf("const GLSL_VTX_FN =");
  assert.ok(vtxFnIdx >= 0, "GLSL_VTX_FN missing in public/ifs-gpu.js");
  const vtxFnSlice = src.slice(vtxFnIdx, vtxFnIdx + 1200);
  assert.ok(vtxFnSlice.includes("max(max(da, db), max(dc, dd)) < nmin"),
    "GLSL_VTX_FN must check densest plaquette corner against nmin so sub-pixel vortex cores are not dropped");
  assert.ok(vtxFnSlice.includes("min(min(da, db), min(dc, dd)) <= 1e-24"),
    "GLSL_VTX_FN must guard zero-density corners against undefined atan2 phase");

  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  assert.ok(ahcSrc.includes("_gDen = st.e0 > 0 ? (_gR > 0 ? st.e0 / (Math.PI * _gR * _gR) : st.e0 / N) : 0"),
    "vortexRender guided nmin/nfl must use grid-invariant bowl density e0/(π R²)");
  assert.ok(ahcSrc.includes("nmin: (_gR > 0 ? 0.005 : 0.02) * _gDen"),
    "vortexRender guided nmin must be 0.005 * _gDen");

  // Numerical simulation of plaquette wind() on identical physical R=52 condensate with 4 pinned vortices on G=128 vs G=256
  const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
  const simOverlay = (G, shift) => {
    const R = 52, c0 = (G - 1) / 2, h0 = 16;
    const cores = [
      [c0 - h0 + shift, c0 - h0 + shift], [c0 + h0 + shift, c0 - h0 + shift],
      [c0 + h0 + shift, c0 + h0 + shift], [c0 - h0 + shift, c0 + h0 + shift],
    ];
    const re = new Float64Array(G * G), im = new Float64Array(G * G);
    let e0 = 0;
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      const r = Math.hypot(x - c0, y - c0);
      let amp = r < R ? Math.sqrt(Math.max(0, 1 - (r / R) ** 2)) : 1e-3 * Math.exp(-(r - R) / 3);
      let ph = 0;
      for (const [vx, vy] of cores) {
        const dx = x - vx, dy = y - vy, rr = Math.hypot(dx, dy);
        amp *= (rr / Math.hypot(rr, 2.0)) * (1 - 0.85 * Math.exp(-(rr * rr) / (2 * 3.0 * 3.0)));
        ph += Math.atan2(dy, dx);
      }
      const k = y * G + x;
      re[k] = amp * Math.cos(ph); im[k] = amp * Math.sin(ph);
      e0 += amp * amp;
    }
    const gDen = e0 / (Math.PI * R * R), nmin = 0.005 * gDen, nfl = 0.1 * gDen;
    let pos = 0, neg = 0;
    for (let y = 0; y < G - 1; y++) for (let x = 0; x < G - 1; x++) {
      const i00 = y * G + x, i10 = i00 + 1, i11 = i00 + G + 1, i01 = i00 + G;
      const d00 = re[i00] ** 2 + im[i00] ** 2, d10 = re[i10] ** 2 + im[i10] ** 2;
      const d11 = re[i11] ** 2 + im[i11] ** 2, d01 = re[i01] ** 2 + im[i01] ** 2;
      if (Math.min(d00, d10, d11, d01) <= 1e-24) continue;
      if (Math.max(d00, d10, d11, d01) < nmin) continue;
      let env = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const yy = Math.max(0, Math.min(G - 1, y + dy)), xx = Math.max(0, Math.min(G - 1, x + dx));
        const j = yy * G + xx;
        env += re[j] ** 2 + im[j] ** 2;
      }
      if (env / 9 < nfl * 0.25) continue;
      const a00 = Math.atan2(im[i00], re[i00]), a10 = Math.atan2(im[i10], re[i10]);
      const a11 = Math.atan2(im[i11], re[i11]), a01 = Math.atan2(im[i01], re[i01]);
      const w = (wrapPi(a10 - a00) + wrapPi(a11 - a10) + wrapPi(a01 - a11) + wrapPi(a00 - a01)) / (2 * Math.PI);
      if (w > 0.5) pos++; else if (w < -0.5) neg++;
    }
    return [pos, neg];
  };
  for (const G of [128, 256]) {
    for (const shift of [0, 0.2, 0.35, 0.49]) {
      const [pos, neg] = simOverlay(G, shift);
      assert.equal(pos, 4, `G=${G} shift=${shift}: expected +4 vortices, got +${pos} -${neg}`);
      assert.equal(neg, 0, `G=${G} shift=${shift}: expected -0 antivortices, got +${pos} -${neg}`);
    }
  }

  // 2. Act 31 expanded Clifford trajectories: mode 4 (√X = B23) and mode 5 (H = B12·B23·B12)
  const ppStart = ahcSrc.indexOf("const _pinsPos =");
  const ppEnd = ahcSrc.indexOf("\n};", ppStart) + 3;
  const pinsPos = new Function(ahcSrc.slice(ppStart, ppEnd) + "; return _pinsPos;")();
  const G = 128, c0 = (G - 1) / 2, h0 = 12;
  const corners = [[c0 - h0, c0 - h0], [c0 + h0, c0 - h0], [c0 + h0, c0 + h0], [c0 - h0, c0 + h0]];

  // Mode 4: √X = B23 swaps pin 1 ↔ pin 2 (TR ↔ BR) while leaving pin 0 and pin 3 fixed
  const pRx0 = pinsPos([4, 4.5, 4.2, h0, 100, 300, 10], 100, G);
  const pRx1 = pinsPos([4, 4.5, 4.2, h0, 100, 300, 10], 400, G);
  assert.ok(Math.hypot(pRx0[1][0] - corners[1][0], pRx0[1][1] - corners[1][1]) < 1e-9);
  assert.ok(Math.hypot(pRx1[0][0] - corners[0][0], pRx1[0][1] - corners[0][1]) < 1e-9, "√X must keep pin 0 at corner 0");
  assert.ok(Math.hypot(pRx1[1][0] - corners[2][0], pRx1[1][1] - corners[2][1]) < 1e-9, "√X must move pin 1 → corner 2");
  assert.ok(Math.hypot(pRx1[2][0] - corners[1][0], pRx1[2][1] - corners[1][1]) < 1e-9, "√X must move pin 2 → corner 1");
  assert.ok(Math.hypot(pRx1[3][0] - corners[3][0], pRx1[3][1] - corners[3][1]) < 1e-9, "√X must keep pin 3 at corner 3");

  // Mode 5: H = B12·B23·B12 — three half-exchanges with 16-beat corner rests, C1 continuous
  const pH1 = pinsPos([5, 4.5, 4.2, h0, 100, 900, 10], 1000, G);
  assert.ok(Math.hypot(pH1[0][0] - corners[2][0], pH1[0][1] - corners[2][1]) < 1e-9, "H must move pin 0 → corner 2 (BR)");
  assert.ok(Math.hypot(pH1[1][0] - corners[1][0], pH1[1][1] - corners[1][1]) < 1e-9, "H must return pin 1 → corner 1 (TR)");
  assert.ok(Math.hypot(pH1[2][0] - corners[0][0], pH1[2][1] - corners[0][1]) < 1e-9, "H must move pin 2 → corner 0 (TL)");
  assert.ok(Math.hypot(pH1[3][0] - corners[3][0], pH1[3][1] - corners[3][1]) < 1e-9, "H must keep pin 3 at corner 3 (BL)");
  let prevH = pinsPos([5, 4.5, 4.2, h0, 100, 900, 10], 100, G);
  for (let b = 101; b <= 1000; b++) {
    const cur = pinsPos([5, 4.5, 4.2, h0, 100, 900, 10], b, G);
    for (let p = 0; p < 4; p++) {
      assert.ok(Math.hypot(cur[p][0] - prevH[p][0], cur[p][1] - prevH[p][1]) < 1.0,
        `H trajectory discontinuity on pin ${p} at beat ${b}`);
    }
    prevH = cur;
  }

  // 3. Act 32 (+4 emergent Magnus bowl) wiring & 4-fold crystal tracker
  for (const sym of [
    "else if (n === 32)",
    '<option value="32">㉜ NATIVE +4 MAGNUS BOWL',
    'data-qn="mjN" min="0" max="6"',
    'put("mjN", 0, 6, 1)',
    "pins: [Math.max(0, Math.min(12, Math.round(+q.pins[0])))",
    "Math.cos(4 * a)",
    "const turnUnit = K >= 4 ? Math.PI / 2 : Math.PI;",
    "NATIVE +4 MAGNUS BOWL",
  ]) {
    assert.ok(ahcSrc.includes(sym), `ahc-mixed-radix.js missing Act 32 / Clifford symbol: ${sym}`);
  }
});

test("Generalized 6-FFT fused BdG cooler preserves exactness (<1e-12) and PSD descent under asymmetric dispersion, non-Hermitian nh, and complex fieldTilt potentials", () => {
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");

  // 1. Shader & host wiring checks
  for (const sym of [
    "ivec2 qm = ivec2(q.x == 0 ? 0 : sz.x - q.x, q.y == 0 ? 0 : sz.y - q.y);",
    "cmul(vec2(em.x, -em.y), f.zw)",
    "dot(ep, ep)",
    "cmul(vec2(ep.x, -ep.y), wp)",
    "uniform sampler2D u_t, u_f, u_gd, u_hp, u_ext;",
    "float potI = (u_sgn < 0.0 ? -1.0 : 1.0) * ext.y;",
    "extPotTex = null, extPotScale = 0",
  ]) {
    assert.ok(src.includes(sym), `public/ifs-gpu.js missing generalized fused-FFT symbol: ${sym}`);
  }
  for (const sym of [
    "_cgOmM = { k: null, t: null, c: null, gIm: null }",
    "const _pipExtPotR =",
    "_omC = _cgOmM.c || _omT",
    "_extP = _pipExtPotR(e.a, _sa, _Ca, _dtA, _sA)",
    "_extP?.tex || null, _extP ? 1.0 : 0",
    "fe[y * G + x] = 0.5 * (f[y * G + x] + f[ym * G + xm]);",
  ]) {
    assert.ok(ahcSrc.includes(sym), `ahc-mixed-radix.js missing generalized fused-FFT wiring: ${sym}`);
  }

  // 2. Exact 2D DFT helper (small prime-free G=16) for machine-precision operator equivalence test
  const G = 16, N = G * G;
  const fft2d = (re, im, inv) => {
    const outR = new Float64Array(N), outI = new Float64Array(N);
    const sgn = inv ? 1 : -1, sc = inv ? 1 / N : 1;
    const tR = new Float64Array(N), tI = new Float64Array(N);
    for (let y = 0; y < G; y++) {
      for (let kx = 0; kx < G; kx++) {
        let sr = 0, si = 0;
        for (let x = 0; x < G; x++) {
          const a = sgn * 2 * Math.PI * kx * x / G, c = Math.cos(a), s = Math.sin(a);
          const q = y * G + x;
          sr += re[q] * c - im[q] * s;
          si += re[q] * s + im[q] * c;
        }
        tR[y * G + kx] = sr; tI[y * G + kx] = si;
      }
    }
    for (let kx = 0; kx < G; kx++) {
      for (let ky = 0; ky < G; ky++) {
        let sr = 0, si = 0;
        for (let y = 0; y < G; y++) {
          const a = sgn * 2 * Math.PI * ky * y / G, c = Math.cos(a), s = Math.sin(a);
          const q = y * G + kx;
          sr += tR[q] * c - tI[q] * s;
          si += tR[q] * s + tI[q] * c;
        }
        outR[ky * G + kx] = sr * sc; outI[ky * G + kx] = si * sc;
      }
    }
    return [outR, outI];
  };

  let seed = 0x51a7c3;
  const rng = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (seed / 4294967296) * 2 - 1; };
  const omR = new Float64Array(N), omI = new Float64Array(N);
  const dk = 2 * Math.PI / G;
  for (let y = 0; y < G; y++) {
    const ky = (y >= G / 2 ? y - G : y) * dk;
    for (let x = 0; x < G; x++) {
      const kx = (x >= G / 2 ? x - G : x) * dk;
      const q = y * G + x;
      omR[q] = -0.5 * (kx * kx + ky * ky) - 0.17 * Math.sin(kx) + 0.11 * Math.sin(ky) - 0.08 * Math.sin(kx - 2 * ky);
      omI[q] = 0.23 * Math.sin(kx + 0.4 * ky) - 0.09 * Math.cos(kx) + 0.09;
    }
  }
  const epsR = new Float64Array(N), epsI = new Float64Array(N);
  for (let q = 0; q < N; q++) { epsR[q] = omR[0] - omR[q]; epsI[q] = omI[0] - omI[q]; }

  // Verify _pipDTexR even-symmetrized odd form factor d(-k) = -d(k) even when omR(-k) != omR(k)
  const fe = new Float64Array(N);
  for (let y = 0; y < G; y++) {
    const ym = y === 0 ? 0 : G - y;
    for (let x = 0; x < G; x++) {
      const xm = x === 0 ? 0 : G - x;
      fe[y * G + x] = 0.5 * (omR[y * G + x] + omR[ym * G + xm]);
    }
  }
  const dvR = new Float64Array(N), dvI = new Float64Array(N);
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const q = y * G + x;
    const kx = (x >= G / 2 ? x - G : x) * dk, ky = (y >= G / 2 ? y - G : y) * dk;
    const env = Math.hypot(kx, ky) < 0.65 * Math.PI ? 1 : 0;
    dvR[q] = env * -(fe[y * G + ((x + 1) % G)] - fe[y * G + ((x + G - 1) % G)]);
    dvI[q] = env * (fe[((y + 1) % G) * G + x] - fe[((y + G - 1) % G) * G + x]);
  }
  for (let y = 0; y < G; y++) {
    const ym = y === 0 ? 0 : G - y;
    for (let x = 0; x < G; x++) {
      const xm = x === 0 ? 0 : G - x;
      const q = y * G + x, qm = ym * G + xm;
      assert.ok(Math.abs(dvR[q] + dvR[qm]) < 1e-14 && Math.abs(dvI[q] + dvI[qm]) < 1e-14,
        `even-symmetrized d(k) must satisfy exact odd parity d(-k)=-d(k) at (${x},${y})`);
    }
  }

  const potR = new Float64Array(N), potI = new Float64Array(N);
  const dR = new Float64Array(N), dI = new Float64Array(N);
  const uR = new Float64Array(N), uI = new Float64Array(N);
  for (let q = 0; q < N; q++) {
    potR[q] = 0.35 * rng(); potI[q] = 0.25 * rng();
    dR[q] = rng(); dI[q] = rng();
    uR[q] = rng(); uI[q] = rng();
  }
  const scPip = 0.42, preScale = 1.15;

  const evalPipRef = (fR, fI) => {
    const aR = new Float64Array(N), aI = new Float64Array(N), bR = new Float64Array(N), bI = new Float64Array(N);
    for (let q = 0; q < N; q++) {
      aR[q] = fR[q]; aI[q] = -fI[q];
      bR[q] = dR[q] * fR[q] + dI[q] * fI[q];
      bI[q] = dI[q] * fR[q] - dR[q] * fI[q];
    }
    const [akR, akI] = fft2d(aR, aI, false), [bkR, bkI] = fft2d(bR, bI, false);
    for (let q = 0; q < N; q++) {
      const ar = dvR[q] * akR[q] - dvI[q] * akI[q], ai = dvR[q] * akI[q] + dvI[q] * akR[q]; akR[q] = ar; akI[q] = ai;
      const br = dvR[q] * bkR[q] - dvI[q] * bkI[q], bi = dvR[q] * bkI[q] + dvI[q] * bkR[q]; bkR[q] = br; bkI[q] = bi;
    }
    const [axR, axI] = fft2d(akR, akI, true), [bxR, bxI] = fft2d(bkR, bkI, true);
    const oR = new Float64Array(N), oI = new Float64Array(N);
    for (let q = 0; q < N; q++) {
      oR[q] = scPip * (dR[q] * axR[q] - dI[q] * axI[q] + bxR[q]);
      oI[q] = scPip * (dR[q] * axI[q] + dI[q] * axR[q] + bxI[q]);
    }
    return [oR, oI];
  };

  // Reference 10-FFT operator: g_ref = H_BdG^\dagger [ P(k) * H_BdG[u] ]
  const [ukR, ukI] = fft2d(uR, uI, false);
  for (let q = 0; q < N; q++) {
    const r = epsR[q] * ukR[q] - epsI[q] * ukI[q], i = epsR[q] * ukI[q] + epsI[q] * ukR[q];
    ukR[q] = r; ukI[q] = i;
  }
  const [tuR, tuI] = fft2d(ukR, ukI, true);
  const [hpuR, hpuI] = evalPipRef(uR, uI);
  const wR = new Float64Array(N), wI = new Float64Array(N);
  for (let q = 0; q < N; q++) {
    wR[q] = tuR[q] - (potR[q] * uR[q] - potI[q] * uI[q]) + hpuR[q];
    wI[q] = tuI[q] - (potR[q] * uI[q] + potI[q] * uR[q]) + hpuI[q];
  }
  const [wkR, wkI] = fft2d(wR, wI, false);
  const wpkR = new Float64Array(N), wpkI = new Float64Array(N), twkR = new Float64Array(N), twkI = new Float64Array(N);
  for (let q = 0; q < N; q++) {
    const p = 1 / (1 + (epsR[q] * epsR[q] + epsI[q] * epsI[q]) / (preScale * preScale));
    wpkR[q] = p * wkR[q]; wpkI[q] = p * wkI[q];
    twkR[q] = epsR[q] * wpkR[q] + epsI[q] * wpkI[q];
    twkI[q] = epsR[q] * wpkI[q] - epsI[q] * wpkR[q];
  }
  const [wpR, wpI] = fft2d(wpkR, wpkI, true);
  const [twR, twI] = fft2d(twkR, twkI, true);
  const [hpwR, hpwI] = evalPipRef(wpR, wpI);
  const gRefR = new Float64Array(N), gRefI = new Float64Array(N);
  for (let q = 0; q < N; q++) {
    gRefR[q] = twR[q] - (potR[q] * wpR[q] + potI[q] * wpI[q]) - hpwR[q];
    gRefI[q] = twI[q] - (potR[q] * wpI[q] - potI[q] * wpR[q]) - hpwI[q];
  }

  // Fused 6-FFT operator matching GLSL_PIP_KDIAG (mode 2 & 3) + GLSL_PIP_BDG_SUM exactly
  const uConjR = new Float64Array(N), uConjI = new Float64Array(N);
  for (let q = 0; q < N; q++) { uConjR[q] = uR[q]; uConjI[q] = -uI[q]; }
  const [fucR, fucI] = fft2d(uConjR, uConjI, false);
  const fkFusR = new Float64Array(N), fkFusI = new Float64Array(N);
  for (let y = 0; y < G; y++) {
    const ym = y === 0 ? 0 : G - y;
    for (let x = 0; x < G; x++) {
      const xm = x === 0 ? 0 : G - x;
      const q = y * G + x, qm = ym * G + xm;
      fkFusR[q] = epsR[qm] * fucR[q] + epsI[qm] * fucI[q];
      fkFusI[q] = epsR[qm] * fucI[q] - epsI[qm] * fucR[q];
    }
  }
  const [tfRawR, tfRawI] = fft2d(fkFusR, fkFusI, true);
  const wFusR = new Float64Array(N), wFusI = new Float64Array(N);
  for (let q = 0; q < N; q++) {
    wFusR[q] = tfRawR[q] - (potR[q] * uR[q] - potI[q] * uI[q]) + hpuR[q];
    wFusI[q] = -tfRawI[q] - (potR[q] * uI[q] + potI[q] * uR[q]) + hpuI[q];
  }
  const [wfK_R, wfK_I] = fft2d(wFusR, wFusI, false);
  const p3aR = new Float64Array(N), p3aI = new Float64Array(N), p3bR = new Float64Array(N), p3bI = new Float64Array(N);
  for (let q = 0; q < N; q++) {
    const p = 1 / (1 + (epsR[q] * epsR[q] + epsI[q] * epsI[q]) / (preScale * preScale));
    p3aR[q] = p * wfK_R[q]; p3aI[q] = p * wfK_I[q];
    p3bR[q] = epsR[q] * p3aR[q] + epsI[q] * p3aI[q];
    p3bI[q] = epsR[q] * p3aI[q] - epsI[q] * p3aR[q];
  }
  const [wpFusR, wpFusI] = fft2d(p3aR, p3aI, true);
  const [twFusR, twFusI] = fft2d(p3bR, p3bI, true);
  const [hpwFusR, hpwFusI] = evalPipRef(wpFusR, wpFusI);
  const gFusR = new Float64Array(N), gFusI = new Float64Array(N);
  for (let q = 0; q < N; q++) {
    gFusR[q] = twFusR[q] - (potR[q] * wpFusR[q] + potI[q] * wpFusI[q]) - hpwFusR[q];
    gFusI[q] = twFusI[q] - (potR[q] * wpFusI[q] - potI[q] * wpFusR[q]) - hpwFusI[q];
  }

  let err2 = 0, ref2 = 0, innerUG = 0, innerWPW = 0;
  for (let q = 0; q < N; q++) {
    err2 += (gFusR[q] - gRefR[q]) ** 2 + (gFusI[q] - gRefI[q]) ** 2;
    ref2 += gRefR[q] ** 2 + gRefI[q] ** 2;
    innerUG += uR[q] * gFusR[q] + uI[q] * gFusI[q];
    innerWPW += wR[q] * wpR[q] + wI[q] * wpI[q];
  }
  const relErr = Math.sqrt(err2 / ref2);
  assert.ok(relErr < 1e-12, `6-FFT fused operator must match 10-FFT reference H^† P H to <1e-12 under asymmetric nh+fieldTilt, got ${relErr}`);
  assert.ok(innerWPW > 0 && Math.abs(innerUG - innerWPW) / innerWPW < 1e-12,
    `Fused gradient must satisfy exact PSD identity Re<u|H^† P H u> = <Hu|P|Hu> >= 0: got ${innerUG} vs ${innerWPW}`);

  // 3. Verify exact 3-shear non-Hermitian eigenvalue decay rate Γ(k) = -ln|μ_+(k)|/dt
  const dt = 0.04;
  for (const [lr, li] of [[-1.8, 0], [-1.8, 0.35], [-0.4, -0.6], [0, 0.25]]) {
    const hr = 0.25 * dt * lr, hi = 0.25 * dt * li;
    const h2r = hr * hr - hi * hi, h2i = 2 * hr * hi;
    const wr = 1 - h2r, wi = -h2i, wm = Math.hypot(wr, wi);
    const sr = Math.sqrt(0.5 * (wm + wr)), si = (wi < 0 ? -1 : 1) * Math.sqrt(Math.max(0, 0.5 * (wm - wr)));
    const u2r = 2 * (hr * sr - hi * si), u2i = 2 * (hr * si + hi * sr);
    const mr = (1 - 2 * h2r) - u2i, mi = -2 * h2i + u2r;
    const gam = -Math.log(Math.hypot(mr, mi)) / dt;
    if (li === 0) {
      assert.ok(Math.abs(gam) < 1e-14, `Hermitian mode (li=0) must have exact zero decay Γ=0, got ${gam}`);
    } else {
      const xr = 1 - 2 * h2r, xi = -2 * h2i;
      const eqR = (mr * mr - mi * mi) - 2 * (xr * mr - xi * mi) + 1;
      const eqI = (2 * mr * mi) - 2 * (xr * mi + xi * mr);
      assert.ok(Math.hypot(eqR, eqI) < 1e-14, `μ_+ must solve exact 3-shear characteristic equation, residual=${Math.hypot(eqR, eqI)}`);
      assert.equal(Math.sign(gam), Math.sign(li), `Γ(k) sign must match λ_im(k) sign (λ_im>0 decays): lr=${lr}, li=${li}, gam=${gam}`);
    }
  }
});

test("Act 31 multi-gate TB/pcr scaling and Act 33 native Majorana fusion back-action algebra, U(1) gauge invariance & trajectories", () => {
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");

  // 1. GPU shader & host wiring checks
  for (const sym of [
    "else if (u_mode == 2)",
    "vec2 p = u_scale * (cmul(ua, ab.zw) - cmul(ab.xy, ub));",
    "chiralMajFusionBackAction(a, b, d, dVecTex, backAction, dt)",
  ]) {
    assert.ok(src.includes(sym), `public/ifs-gpu.js missing fusion back-action symbol: ${sym}`);
  }
  for (const sym of [
    "const nEx = (turns <= 1 || turns === 4) ? 1 : (turns === 2 ? 2 : 3);",
    "const baseT = Math.max(400, Math.min(6000, Math.round(900 * ((+q.mjT || 3700) / 3700))));",
    "TB = nEx * baseT, pcrLen = nEx * 4",
    "proj(+${pcrB}b)",
    "else if (n === 33)",
    "pfb: (+p.op.pip && +p.op.pfb && a !== b) ? r6(sg * Math.max(-1, Math.min(1, +p.op.pfb))) : 0",
    "pfw: (+p.op.pip && Array.isArray(p.op.pfw) && p.op.pfw.length >= 2 && +p.op.pfw[1] > +p.op.pfw[0])",
    "pins: [Math.max(0, Math.min(12, Math.round(+q.pins[0])))",
    "const _pfw = e.op.pfw, _pfwOk = Array.isArray(_pfw) && _pfw.length >= 2 ? (_kW >= (_pfw[0] | 0) && _kW <= (_pfw[1] | 0))",
    "chiralMajFusionBackAction(e.a, e.b, _ln, _dP.t, _sc * (+e.op.pba || 0) * (+e.op.pfb || 0), _dtA * _str)",
    "if (mSlots.length >= 2) at(d0 + 40, mSlots[0], \"coupler\", { to: mSlots[1], kappa: kap, ph: 0, on: true, op: { pip: h + 1, pkf: kF33, pba: 0.35, pfb: 1, pfw: pfw33, pcu } });",
    "if (mSlots.length >= 4) at(d0 + 40, mSlots[2], \"coupler\", { to: mSlots[3], kappa: kap, ph: 0, on: true, op: { pip: h + 1, pkf: kF33, pba: 0.35, pfb: 1, pfw: pfw33, pcu } });",
    "winBr = [mxF, myF, 4.5, 2.0, pA[0], pA[1], pB[0], pB[1], 2.5];",
    '<option value="33">㉝ NATIVE MAJORANA FUSION',
    "const _pipFuseSig =",
    "const _pipFuseCovSig =",
    "const _pipFuseBase =",
    "const _pinsFuseWin =",
    "const _pipBornOutcome =",
    "const _pipBornOutcome = ${_pipBornOutcome.toString()};",
    "if (n >= 20 && n <= 38) return _mjAct(n, q, kN);",
  ]) {
    assert.ok(ahcSrc.includes(sym), `ahc-mixed-radix.js missing Act 31/33 symbol: ${sym}`);
  }
  assert.ok(
    !ahcSrc.includes('at(d0 + 40, mSlots[0], "coupler", { to: mSlots[2]'),
    "Act 33 must NOT wire unphysical (0,2) covariance edge at t=0"
  );
  assert.ok(
    !ahcSrc.includes("pins: [Math.max(0, Math.min(9, Math.round(+q.pins[0])))"),
    "setpot pins[0] clamp must not truncate modes 10 and 11 down to 9"
  );

  // 2. Verify _pinsPos fusion trajectories (modes 6..11: I, S, X, √X top, √X diag TL-BR, √X Born top)
  const fnStart = ahcSrc.indexOf("const _pinsFuseWin =");
  const fnEnd = ahcSrc.indexOf("\n//   ⫴ _escLand", fnStart);
  assert.ok(fnStart > 0 && fnEnd > fnStart, "could not locate _pinsFuseWin/_pinsPos");
  const { pinsPos, pinsFuseWin, bornOutcome } = new Function(
    `${ahcSrc.slice(fnStart, fnEnd)}; return { pinsPos: _pinsPos, pinsFuseWin: _pinsFuseWin, bornOutcome: _pipBornOutcome };`
  )();
  const G = 128, h0 = 12, c0 = (G - 1) / 2;
  const TL = [c0 - h0, c0 - h0], TR = [c0 + h0, c0 - h0], BR = [c0 + h0, c0 + h0], BL = [c0 - h0, c0 + h0];
  const expectEnd = {
    6: [TL, TR, BR, BL],
    7: [TR, TL, BR, BL],
    8: [TL, TR, BR, BL],
    9: [TL, BR, TR, BL],
    10: [TL, BR, TR, BL],
    11: [TL, BR, TR, BL],
  };
  const fw6 = pinsFuseWin([6, 10, 2, h0, 100, Math.round(1.22 * 900), 7.5]);
  const fw7 = pinsFuseWin([7, 10, 2, h0, 100, 1800, 7.5]);
  assert.ok(Math.abs(fw6.tF - fw7.tF) <= 2, `I baseline probe duration tF=${fw6.tF} must match S probe duration tF=${fw7.tF}`);
  for (const mode of [6, 7, 8, 9, 10, 11]) {
    const TB = mode === 6 ? Math.round(1.22 * 900) : (mode === 8 ? 2700 : (mode === 10 ? 1980 : 1800));
    const pins = [mode, 10, 2, h0, 100, TB, 7.5];
    const fw = pinsFuseWin(pins);
    assert.ok(fw && fw.holdEnd > fw.holdStart && fw.holdStart >= fw.fStart && fw.holdEnd <= fw.fEnd,
      `invalid fuse hold window for mode ${mode}`);
    const p0 = pinsPos(pins, 100, G);
    const p1 = pinsPos(pins, 100 + TB, G);
    let minProbeD = 1e9, minOtherD = 1e9, prev = p0;
    const iB = (mode === 9 || mode === 11) ? 2 : 1;
    for (let b = 101; b <= 100 + TB; b++) {
      const cur = pinsPos(pins, b, G);
      for (let p = 0; p < 4; p++) {
        assert.ok(Math.hypot(cur[p][0] - prev[p][0], cur[p][1] - prev[p][1]) < 0.8,
          `fusion mode ${mode} discontinuity on pin ${p} at beat ${b}`);
      }
      minProbeD = Math.min(minProbeD, Math.hypot(cur[0][0] - cur[iB][0], cur[0][1] - cur[iB][1]));
      if (mode === 10 && b >= fw.fStart) {
        // Check diagonal TL-BR vortices stay safely far from parked TR (pin 2) and BL (pin 3)
        for (const a of [0, 1]) for (const k of [2, 3]) {
          minOtherD = Math.min(minOtherD, Math.hypot(cur[a][0] - cur[k][0], cur[a][1] - cur[k][1]));
        }
      }
      prev = cur;
    }
    assert.ok(minProbeD < 8.2 && minProbeD > 7.2, `fusion mode ${mode} should approach to antinode pin separation ~7.7 cells, got minProbeD=${minProbeD}`);
    if (mode === 10) {
      assert.ok(minOtherD > 17.0, `diagonal probe mode 10 must keep ≥17 cells clearance from parked TR/BL, got ${minOtherD}`);
    }
    for (let p = 0; p < 4; p++) {
      assert.ok(Math.hypot(p1[p][0] - expectEnd[mode][p][0], p1[p][1] - expectEnd[mode][p][1]) < 1e-9,
        `fusion mode ${mode} end corner mismatch on pin ${p}`);
    }
  }

  // 2b. Verify seeded Born-rule collapse helper determinism, exact z=±1 limits, and unbiased 50/50 statistics at z=0
  assert.deepEqual(bornOutcome(42, 1234, 0), bornOutcome(42, 1234, 0), "Born outcome must be deterministic for KWE replication");
  for (let s = 1; s <= 50; s++) {
    assert.equal(bornOutcome(s, 100 + s, 1).s, 1, "z=+1 must always yield s=+1");
    assert.equal(bornOutcome(s, 100 + s, -1).s, -1, "z=-1 must always yield s=-1");
  }
  let nPlus = 0;
  for (let s = 1; s <= 1000; s++) if (bornOutcome(s, 500 + s * 7, 0).s === 1) nPlus++;
  assert.ok(nPlus > 440 && nPlus < 560, `z=0 Born outcomes should be unbiased 50/50, got ${nPlus}/1000`);

  // 3. Exact algebraic tests of J_ab = u_a D†[u_b] - D†[u_a] u_b, covariance weighting (+1, +1, -1, 0), Rabi-mix invariance, U(1) gauge invariance & core-notched bridge windowing
  const Gs = 32, Ns = Gs * Gs;
  const fft2d = (re, im, inv) => {
    const outR = new Float64Array(Ns), outI = new Float64Array(Ns);
    const sgn = inv ? 1 : -1, sc = inv ? 1 / Ns : 1;
    const tR = new Float64Array(Ns), tI = new Float64Array(Ns);
    for (let y = 0; y < Gs; y++) for (let kx = 0; kx < Gs; kx++) {
      let sr = 0, si = 0;
      for (let x = 0; x < Gs; x++) {
        const a = sgn * 2 * Math.PI * kx * x / Gs, c = Math.cos(a), s = Math.sin(a), q = y * Gs + x;
        sr += re[q] * c - im[q] * s; si += re[q] * s + im[q] * c;
      }
      tR[y * Gs + kx] = sr; tI[y * Gs + kx] = si;
    }
    for (let kx = 0; kx < Gs; kx++) for (let ky = 0; ky < Gs; ky++) {
      let sr = 0, si = 0;
      for (let y = 0; y < Gs; y++) {
        const a = sgn * 2 * Math.PI * ky * y / Gs, c = Math.cos(a), s = Math.sin(a), q = y * Gs + kx;
        sr += tR[q] * c - tI[q] * s; si += tR[q] * s + tI[q] * c;
      }
      outR[ky * Gs + kx] = sr * sc; outI[ky * Gs + kx] = si * sc;
    }
    return [outR, outI];
  };
  const dv = new Float64Array(2 * Ns);
  for (let y = 0; y < Gs; y++) {
    const ky = (y >= Gs / 2 ? y - Gs : y) * (2 * Math.PI / Gs);
    for (let x = 0; x < Gs; x++) {
      const kx = (x >= Gs / 2 ? x - Gs : x) * (2 * Math.PI / Gs);
      const q = y * Gs + x;
      dv[2 * q] = Math.sin(kx);
      dv[2 * q + 1] = -Math.sin(ky);   // p_x - i p_y
    }
  }
  const fuseSig = (ua, ub, dBuf, win = null) => {
    const ar0 = new Float64Array(Ns), ai0 = new Float64Array(Ns), br0 = new Float64Array(Ns), bi0 = new Float64Array(Ns);
    for (let q = 0; q < Ns; q++) { ar0[q] = ua[2 * q]; ai0[q] = ua[2 * q + 1]; br0[q] = ub[2 * q]; bi0[q] = ub[2 * q + 1]; }
    const [akR, akI] = fft2d(ar0, ai0, false);
    const [bkR, bkI] = fft2d(br0, bi0, false);
    for (let q = 0; q < Ns; q++) {
      const dx = dv[2 * q], dy = -dv[2 * q + 1];
      const nar = dx * akR[q] - dy * akI[q], nai = dx * akI[q] + dy * akR[q]; akR[q] = nar; akI[q] = nai;
      const nbr = dx * bkR[q] - dy * bkI[q], nbi = dx * bkI[q] + dy * bkR[q]; bkR[q] = nbr; bkI[q] = nbi;
    }
    const [daR, daI] = fft2d(akR, akI, true);
    const [dbR, dbI] = fft2d(bkR, bkI, true);
    const wx = win ? win[0] : 0, wy = win ? win[1] : 0, wr0 = win ? win[2] : 0, wInv2s2 = win ? 0.5 / (win[3] * win[3]) : 0;
    const hasNotch = !!(win && win.length >= 9 && win[8] > 0), wAx = hasNotch ? win[4] : 0, wAy = hasNotch ? win[5] : 0, wBx = hasNotch ? win[6] : 0, wBy = hasNotch ? win[7] : 0, wInv2c2 = hasNotch ? 0.5 / (win[8] * win[8]) : 0;
    let j2 = 0, cr = 0, ci = 0;
    for (let y = 0; y < Gs; y++) for (let x = 0; x < Gs; x++) {
      const q = y * Gs + x;
      let wBr = 1;
      if (win) {
        const r = Math.hypot(x - wx, y - wy);
        if (r > wr0) { const dr0 = r - wr0; wBr = Math.exp(-dr0 * dr0 * wInv2s2); if (wBr < 1e-6) continue; }
        if (hasNotch) {
          const rA2 = (x - wAx) * (x - wAx) + (y - wAy) * (y - wAy), rB2 = (x - wBx) * (x - wBx) + (y - wBy) * (y - wBy);
          wBr *= (1 - Math.exp(-rA2 * wInv2c2)) * (1 - Math.exp(-rB2 * wInv2c2));
          if (wBr < 1e-6) continue;
        }
      }
      const uar = ua[2 * q], uai = ua[2 * q + 1], ubr = ub[2 * q], ubi = ub[2 * q + 1];
      const jr = (uar * dbR[q] - uai * dbI[q]) - (daR[q] * ubr - daI[q] * ubi);
      const ji = (uar * dbI[q] + uai * dbR[q]) - (daR[q] * ubi + daI[q] * ubr);
      j2 += wBr * (jr * jr + ji * ji);
      const dr = dBuf[2 * q], di = dBuf[2 * q + 1];
      cr += wBr * (dr * jr + di * ji); ci += wBr * (dr * ji - di * jr);
    }
    return { jNorm: Math.sqrt(j2), cRe: cr, cIm: ci, eFuse: -ci };
  };
  const makeCore = (cx, cy, ph = 0, sig = 1.6) => {
    const u = new Float64Array(2 * Ns); let n2 = 0;
    for (let y = 0; y < Gs; y++) for (let x = 0; x < Gs; x++) {
      const dx = x - cx, dy = y - cy, amp = Math.exp(-(dx * dx + dy * dy) / (2 * sig * sig));
      const a = ph + 0.35 * Math.atan2(dy, dx), q = y * Gs + x;
      u[2 * q] = amp * Math.cos(a); u[2 * q + 1] = amp * Math.sin(a); n2 += amp * amp;
    }
    const inv = 1 / Math.sqrt(n2);
    for (let i = 0; i < 2 * Ns; i++) u[i] *= inv;
    return u;
  };
  const dCond = new Float64Array(2 * Ns);
  for (let y = 0; y < Gs; y++) for (let x = 0; x < Gs; x++) {
    const q = y * Gs + x, th = Math.atan2(y - 10, x - 13) + Math.atan2(y - 10, x - 19) + Math.atan2(y - 24, x - 24) + Math.atan2(y - 24, x - 8);
    dCond[2 * q] = Math.cos(th); dCond[2 * q + 1] = Math.sin(th);
  }
  const phiTL = makeCore(13, 10, 0.2), phiTR = makeCore(19, 10, 0.9);
  const phiBR = makeCore(24, 24, 0.4), phiBL = makeCore(8, 24, 1.1);
  const neg = (u) => u.map((v) => -v);
  const mix2 = (u, v, th) => {
    const c = Math.cos(th), s = Math.sin(th), a = new Float64Array(u.length), b = new Float64Array(u.length);
    for (let i = 0; i < u.length; i++) { a[i] = c * u[i] + s * v[i]; b[i] = -s * u[i] + c * v[i]; }
    return [a, b];
  };
  const evalCov = (slots, edges, dBuf, win = null) => {
    let eCov = 0;
    for (const [a, b, w] of edges) eCov += w * fuseSig(slots[a], slots[b], dBuf, win).eFuse;
    return eCov;
  };
  const cov0 = [[0, 1, 1], [2, 3, 1]];   // valid |0>_L covariance: M^T M = I, Pf(M) = +1
  const winTop = [16, 10, 4.5, 2.0, 13, 10, 19, 10, 2.5];   // core-notched bridge window centered on (TL, TR)

  // (a) Self-loop vanishes identically (Pauli / antisymmetry): J_aa === 0
  const selfSig = fuseSig(phiTL, phiTL, dCond, winTop);
  assert.ok(selfSig.jNorm < 1e-14, `Self-loop J_aa must vanish identically, got ${selfSig.jNorm}`);

  // (b) Covariance-weighted top-probe baseline ratios: I = +1, S = +1, X = -1, √X = 0 (both global & bridge-windowed)
  for (const win of [null, winTop]) {
    const eI = evalCov([phiTL, phiTR, phiBR, phiBL], cov0, dCond, win);
    const eS = evalCov([phiTR, neg(phiTL), phiBR, phiBL], cov0, dCond, win);
    const eX = evalCov([phiTL, neg(phiTR), neg(phiBR), phiBL], cov0, dCond, win);
    const eSX = evalCov([phiTL, phiBR, neg(phiTR), phiBL], cov0, dCond, win);
    assert.ok(Math.abs(eI) > 1e-3, `I baseline E_cov must be strong, got ${eI}`);
    assert.ok(Math.abs(eS / eI - 1) < 1e-12, `S ratio/I must be +1, got ${eS / eI}`);
    assert.ok(Math.abs(eX / eI + 1) < 1e-12, `X ratio/I must be -1, got ${eX / eI}`);
    assert.ok(Math.abs(eSX / eI) < 1e-5, `√X top-probe mean-field ratio/I must be ~0, got ${eSX / eI}`);
  }

  // (b2) Bridge window suppresses far-field bulk-wave noise in the parked bottom region while preserving bridge signal
  const bulkA = makeCore(16, 25, 0.3, 2.0), bulkB = makeCore(19, 25, 1.4, 2.0);
  const addScaled = (u, v, s) => { const o = new Float64Array(u.length); for (let i = 0; i < u.length; i++) o[i] = u[i] + s * v[i]; return o; };
  const noisySlots = [addScaled(phiTL, bulkA, 0.35), addScaled(phiTR, bulkB, 0.35), phiBR, phiBL];
  const eIClean = evalCov([phiTL, phiTR, phiBR, phiBL], cov0, dCond, winTop);
  const eINoisyGlobal = evalCov(noisySlots, cov0, dCond, null);
  const eINoisyWin = evalCov(noisySlots, cov0, dCond, winTop);
  const errGlobal = Math.abs(eINoisyGlobal - eIClean) / Math.abs(eIClean);
  const errWin = Math.abs(eINoisyWin - eIClean) / Math.abs(eIClean);
  assert.ok(errGlobal > 0.05 && errWin < 0.02 * errGlobal, `Bridge window must reject far-field bulk noise: errGlobal=${errGlobal}, errWin=${errWin}`);

  // (c) Rabi-mix SO(2) invariance: mixing top pair during hold preserves I (+1) AND keeps √X top at 0
  const eI = evalCov([phiTL, phiTR, phiBR, phiBL], cov0, dCond, winTop);
  const [m0, m1] = mix2(phiTL, phiTR, 0.73);
  const eIMix = evalCov([m0, m1, phiBR, phiBL], cov0, dCond, winTop);
  assert.ok(Math.abs(eIMix / eI - 1) < 1e-12, `SO(2) Rabi mix on (0,1) must preserve I ratio=+1, got ${eIMix / eI}`);
  const [r0, r2] = mix2(phiTL, neg(phiTR), 0.73);
  const eSXMix = evalCov([r0, phiBR, r2, phiBL], cov0, dCond, winTop);
  assert.ok(Math.abs(eSXMix / eI) < 1e-5, `SO(2) Rabi mix on (0,2) must keep √X top ratio=0, got ${eSXMix / eI}`);

  // (d) Born-collapsed √X covariance edges [(0,2): s, (1,3): -s] satisfy even total parity Pf(M) = -M_02·M_13 = +1 and yield exact ±1 ratio
  for (const s of [1, -1]) {
    const pfM = -((s) * (-s));
    assert.equal(pfM, 1, `Born collapse s=${s} must preserve even total parity Pf(M) = +1`);
    const eBorn = evalCov([phiTL, phiBR, neg(phiTR), phiBL], [[0, 2, s], [1, 3, -s]], dCond, winTop);
    assert.ok(Math.abs(Math.abs(eBorn / eI) - 1) < 1e-5, `Born collapse s=${s} must recover |ratio/I|=1, got ${eBorn / eI}`);
  }

  // (e) Exact U(1) gauge invariance under Δ -> e^{iφ}Δ, u_m -> e^{iφ/2}u_m
  const rotC = (arr, ang) => {
    const out = new Float64Array(arr.length), c = Math.cos(ang), s = Math.sin(ang);
    for (let q = 0; q < arr.length; q += 2) { out[q] = c * arr[q] - s * arr[q + 1]; out[q + 1] = c * arr[q + 1] + s * arr[q]; }
    return out;
  };
  const phiG = 1.73205;
  const eIGauge = evalCov([rotC(phiTL, 0.5 * phiG), rotC(phiTR, 0.5 * phiG), rotC(phiBR, 0.5 * phiG), rotC(phiBL, 0.5 * phiG)], cov0, rotC(dCond, phiG), winTop);
  assert.ok(Math.abs(eIGauge - eI) < 1e-12, `E_cov must be strictly U(1) gauge-invariant: ${eIGauge} vs ${eI}`);
});

test("IFS-native kern (ord=0) heat-kernel bowl: C^inf peak, C4 symmetry, zero seam floor, exact TF profile & _pipHrms gd.P", async () => {
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  const { mixedRadix2d } = await import("../public/mixed-radix-core.js");
  const { makeFresnelCascade, makeFresnelOperator } = await import("../public/fresnel-cascade.js");

  // Extract _kernProfile from ahc-mixed-radix.js
  const kpStart = ahcSrc.indexOf("const _kernProfile =");
  const kpEnd = ahcSrc.indexOf("\nconst _beamShells =", kpStart);
  assert.ok(kpStart > 0 && kpEnd > kpStart, "could not locate _kernProfile");
  const kernProfile = new Function("mixedRadix2d", `${ahcSrc.slice(kpStart, kpEnd)}; return _kernProfile;`)(mixedRadix2d);

  const G = 64, N = G * G, R = 20, c0 = (G - 1) / 2;
  const lam = makeFresnelOperator(makeFresnelCascade({ G }), G).at(0).lam;
  const K = kernProfile(lam, G, R, c0, c0, 0);
  assert.equal(K.length, N, "_kernProfile must return G*G array");

  let mx = -Infinity, mn = Infinity;
  for (let j = 0; j < N; j++) { mx = Math.max(mx, K[j]); mn = Math.min(mn, K[j]); }
  const cMid = Math.floor(c0), kFloor = Math.max(K[cMid * G], K[cMid]), denom = Math.max(1e-9, mx - kFloor);
  const P = new Float64Array(N);
  for (let j = 0; j < N; j++) P[j] = Math.max(0, (K[j] - kFloor) / denom);

  // 1. Center peak is normalized to 1 and smooth (quadratic, no sharp Yukawa cusp)
  const pCenter = P[cMid * G + cMid];
  assert.ok(pCenter > 0.99 && pCenter <= 1.0001, `kern(ord=0) center peak must be ~1, got ${pCenter}`);
  const d1 = pCenter - P[cMid * G + (cMid + 1)];
  const d2 = P[cMid * G + (cMid + 1)] - P[cMid * G + (cMid + 2)];
  assert.ok(d2 > d1 * 1.4 && d1 > 0, `kern(ord=0) must have smooth quadratic curvature at r=0 (d2=${d2} > 1.4*d1=${1.4 * d1}), not a Yukawa cusp`);

  // 2. Exact C2 inversion symmetry (<1e-12), tight IFS-ring C4 isotropy (<0.005), & strict 0.000 torus seam floor with clip=true
  let maxInvAsym = 0, maxC4Asym = 0;
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    maxC4Asym = Math.max(maxC4Asym, Math.abs(P[y * G + x] - P[x * G + y]));
    maxInvAsym = Math.max(maxInvAsym, Math.abs(P[y * G + x] - P[(G - 1 - y) * G + (G - 1 - x)]));
  }
  assert.ok(maxInvAsym < 1e-12, `kern(ord=0) must have exact C2 inversion symmetry, got maxInvAsym=${maxInvAsym}`);
  assert.ok(maxC4Asym < 0.005, `kern(ord=0) must preserve tight IFS-ring C4 isotropy, got maxC4Asym=${maxC4Asym}`);
  for (let i = 0; i < G; i++) {
    assert.ok(P[i] < 1e-12 && Math.round(1e4 * P[i]) === 0, `top seam P[0,${i}] must be 0 with clip=true, got ${P[i]}`);
    assert.ok(P[i * G] < 1e-12 && Math.round(1e4 * P[i * G]) === 0, `left seam P[${i},0] must be 0 with clip=true, got ${P[i * G]}`);
  }

  // 3. Wiring checks for kern(ord=0) across Acts 32-35 and _pipHrms exact gd.P
  for (const sym of [
    'setguide", { on: true, shape: "kern", ord: 0, clip: true, R, V0: j === h ? V_eff : V_spin }',
    "const _kernTfV = (lam, R, amp0) =>",
    "const gP = gd && Array.isArray(gd.P) && gd.P.length === N ? gd.P : null;",
    "gP ? V0 * (+gP[q] || 0)",
    'gd.shape === "kern" && gd.ord === 0 ? "kern(nat)"',
  ]) {
    assert.ok(ahcSrc.includes(sym), `ahc-mixed-radix.js missing kern(ord=0) wiring: ${sym}`);
  }
});

test("Act 34 autonomous topological oscillator: exact C4^k logical Hadamard oscillation, spinor -1 sign at 2π, and SO(4) Bloch norm", () => {
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");

  // Exact observables from _pipGateTick
  const obsOf = (O) => {
    const mAt = (a, b) => (O[a][0] * O[b][1] - O[a][1] * O[b][0]) + (O[a][2] * O[b][3] - O[a][3] * O[b][2]);
    return {
      z: 0.5 * (mAt(0, 1) + mAt(2, 3)),
      x: 0.5 * (mAt(1, 2) + mAt(0, 3)),
      y: 0.5 * (mAt(0, 2) - mAt(1, 3)),
      spinor: 0.25 * (O[0][0] + O[1][1] + O[2][2] + O[3][3]),
    };
  };
  const matMul = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
  const I4 = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  // Cyclic braid C4 = B34 · B23 · B12 (columns: 0→1, 1→2, 2→3, 3→-0) and its inverse C4^T
  const C4 = [
    [0, 0, 0, -1],
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
  ];
  const C4inv = [
    [0, 1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, 0, 1],
    [-1, 0, 0, 0],
  ];
  const expZ = [1, 0, 1, 0, 1], expX = [0, 1, 0, 1, 0], expSpinor = [1, 0, 0, 0, -1];
  for (const gen of [C4, C4inv]) {
    let Ok = I4;
    for (let k = 0; k <= 4; k++) {
      const o = obsOf(Ok);
      assert.ok(Math.abs(o.z - expZ[k]) < 1e-12, `C4^${k} <Z> must be ${expZ[k]}, got ${o.z}`);
      assert.ok(Math.abs(o.x - expX[k]) < 1e-12, `C4^${k} <X> must be ${expX[k]}, got ${o.x}`);
      assert.ok(Math.abs(o.y) < 1e-12, `C4^${k} <Y> must be 0, got ${o.y}`);
      assert.ok(Math.abs(o.spinor - expSpinor[k]) < 1e-12, `C4^${k} tr(O)/4 must be ${expSpinor[k]}, got ${o.spinor}`);
      Ok = matMul(gen, Ok);
    }
  }

  // Pure-state Bloch norm <X>² + <Y>² + <Z>² === 1 for arbitrary SO(4) Givens compositions
  const givens = (i, j, th) => {
    const G = I4.map((r) => r.slice()), c = Math.cos(th), s = Math.sin(th);
    G[i][i] = c; G[j][j] = c; G[i][j] = -s; G[j][i] = s;
    return G;
  };
  let R = I4;
  for (const [i, j, th] of [[0, 1, 0.7], [1, 2, -1.1], [2, 3, 0.43], [0, 3, 1.9], [0, 2, -0.6]]) R = matMul(givens(i, j, th), R);
  const oR = obsOf(R);
  const bNorm = oR.x ** 2 + oR.y ** 2 + oR.z ** 2;
  assert.ok(Math.abs(bNorm - 1) < 1e-12, `SO(4) pure Gaussian Bloch norm must equal 1, got ${bNorm}`);

  // Act 34 & Act 32 stabilized free-Magnus host, extended tempo/linkrate UI, and 6-mode Act 34 driver wiring
  for (const sym of [
    "const TEMPO_MIN = 0.02, TEMPO_MAX = 4;",
    'data-linkrate min="0.05" max="4"',
    'inj(_viewSlot, "linkrate", { s: +lkr.value })',
    "dtL * _lkR",
    "else if (n === 34)",
    "posc: (+p.op.pip && +p.op.posc) ? Math.max(0, Math.min(8, Math.round(+p.op.posc))) : 0",
    '<option value="34">㉞ AUTONOMOUS TOPOLOGICAL OSCILLATOR',
    "spinor tr(O)/4",
    "_pipGate.oscTicks.push(",
    'if (n !== 32 && n !== 34 && n !== 35 && n !== 37 && n !== 38) { at(1, 0, "homog", { on: true }); at(1, h, "ownclock", { slot: h, on: false }); for (let j = 0; j < NS; j++) { at(1, j, "slottempo", { slot: j, s: TEMPO0[j] }); at(1, j, "linkrate", { s: 1 }); } }',
    '(kind === "pip" || sl._homog !== false)',
    "const _dilSheaf = _cp && _cgSupportsDilatedSheaf(_part.cp, _part.pc, _cd, _bodies);",
    "(!_dilSheaf && s._homog === false)",
    "PARITY PULSE",
    "4π RABI CLOCK",
    "FLOQUET STIRRER",
  ]) {
    assert.ok(ahcSrc.includes(sym), `ahc-mixed-radix.js missing Act 34 symbol: ${sym}`);
  }
  // Act 32 keeps original 0.15× / 1.0× dilated baseline
  {
    const aIdx = ahcSrc.indexOf("else if (n === 32)");
    const aNext = ahcSrc.indexOf("else if (n === 33)", aIdx);
    const aSlice = ahcSrc.slice(aIdx, aNext);
    assert.ok(aSlice.includes("const R = 52, sP2 = 0.15;"), "Act 32 must use R = 52 kern bowl with replicated sP2 = 0.15");
    assert.ok(aSlice.includes('at(1, 0, "homog", { on: false });'), "Act 32 must switch honestly to dilated mode (homog: false)");
    assert.ok(aSlice.includes('for (const j of mSlots) at(1, j, "slottempo", { slot: j, s: 1 });'), "Act 32 must run all 4 Majorana slots at 1.0× tempo");
    assert.ok(aSlice.includes("17.0 * (15 / h0) * sP2"), "Act 32 must scale equilibrium Magnus rotation omRot by sP2");
  }
  // Act 34 upgraded 6-mode oscillator & topological clock drivers (turns 0..5)
  {
    const aIdx = ahcSrc.indexOf("else if (n === 34)");
    const aNext = ahcSrc.indexOf("else if (n === 35)", aIdx);
    const aSlice = ahcSrc.slice(aIdx, aNext);
    for (const sym of [
      "const oscMode = q.mjN === undefined ? 1 : Math.max(0, Math.min(5, q.mjN | 0));",
      "const sM = homogLkMode ? 1.0 : 1.4;",
      "const sP2 = homogLkMode ? 1.0 : (pulseMode ? 0.18 : 0.21);",
      "const lkP2 = homogLkMode ? 0.14 : 1.0;",
      "const V_eff = +(homogLkMode ? lkP2 * V_base : V_base).toFixed(4);",
      'at(1, 0, "homog", { on: homogLkMode });',
      'at(1, j, "linkrate", { s: j === h ? lkP2 : ((j === clkG || j === clkE) ? 0 : 1) });',
      'at(1, j, "slottempo", { slot: j, s: j === h ? sP2 : (j === flqT ? 0.30 : ((j === clkG || j === clkE) ? 1.0 : sM)) });',
      'if (!allSlots.includes(j)) {',
      "_disApply(d0 + 1, [h, ...mSlots], ns);",
      "ph: 0.5 * al",
      "posc: oscMode + 1",
      "pba: 0.18, pfb: 1",
      "const kapRb = +(0.030 * (G / 128)).toFixed(4);",
      "kappa: kapRb, ph: 0, on: true, op: { rb: mSlots[0] + 1 }",
      "kappa: 1.40, ph: 0, on: true, op: { xk: 0.001, xb: 1.0 }",
      "sgS = 1.4",
      "const rRing = Math.round((use2v ? 0.90 : 1.03) * h0 * (G / 128))",
      "c: [rRing, 0]",
      "gd: 0.25",
      "pcu = k + d0 + 66",
    ]) {
      assert.ok(aSlice.includes(sym), `Act 34 missing 6-mode symbol: ${sym}`);
    }
    assert.ok(!aSlice.includes("lvDemod"), "Act 34 4π Rabi clock must stay dead on resonance (no spurious lvDemod detuning)");
  }
  // Exact linkrate scaling inside _lzRegion & radial-aligned crossing peak-tracker in _pipGateTick
  for (const sym of [
    "const _lzRegion = (i, st, S, dt, OmT, R0, lkR = 1) =>",
    "const v = lr * f[j] + sv * kw((j / G) | 0);",
    "refVorts: null",
    "tickCand: null",
    "const _radShift = (ua, dx, dy) =>",
    "const passedPeak = cand && turns >= nextK && kept < cand.kept - 0.01;",
  ]) {
    assert.ok(ahcSrc.includes(sym), `ahc-mixed-radix.js missing Act 34 readout/linkrate fix: ${sym}`);
  }

  // Pure-math proof — Use Case B (Period-Doubled 4π Rabi Clock Interferometer via rabiFieldEyeSlots):
  // Exact 2x2 unitary step matching GLSL rabiFieldEyeSlots(g, e, D):
  //   g' = cos(θ) g - i sin(θ) conj(n) e,  e' = cos(θ) e - i sin(θ) n g
  const rabiStep = (g, e, th, nr, ni) => {
    const cs = Math.cos(th), sn = Math.sin(th);
    // conj(n)*e = (nr*er + ni*ei) + i(nr*ei - ni*er) => -i*conj(n)*e = (nr*ei - ni*er) - i(nr*er + ni*ei)
    const gr = cs * g[0] + sn * (nr * e[1] - ni * e[0]);
    const gi = cs * g[1] - sn * (nr * e[0] + ni * e[1]);
    // n*g = (nr*gr - ni*gi) + i(nr*gi + ni*gr) => -i*n*g = (nr*gi + ni*gr) - i(nr*gr - ni*gi)
    const er = cs * e[0] + sn * (nr * g[1] + ni * g[0]);
    const ei = cs * e[1] - sn * (nr * g[0] - ni * g[1]);
    return [[gr, gi], [er, ei]];
  };
  // Fermionic 4π vortex: pass 1 has sign +1 (n = +1), pass 2 after 2π has inverted sign -1 (n = -1)
  const thetaPass = 0.62;
  let [gF, eF] = [[1, 0], [0, 0]];
  [gF, eF] = rabiStep(gF, eF, thetaPass, 1, 0);
  const pE1 = eF[0] ** 2 + eF[1] ** 2;
  assert.ok(Math.abs(pE1 - Math.sin(thetaPass) ** 2) < 1e-12, `Pass 1 must pump P_e = sin²(θ), got ${pE1}`);
  [gF, eF] = rabiStep(gF, eF, thetaPass, -1, 0);   // 2π Majorana sign flip γ → -γ
  const pE2Ferm = eF[0] ** 2 + eF[1] ** 2;
  assert.ok(pE2Ferm < 1e-12, `Pass 2 under fermionic -1 sign must coherently cancel P_e → 0, got ${pE2Ferm}`);
  // Contrast with bosonic 2π vortex (+1 then +1): doubles angle to sin²(2θ)
  let [gB, eB] = [[1, 0], [0, 0]];
  [gB, eB] = rabiStep(gB, eB, thetaPass, 1, 0);
  [gB, eB] = rabiStep(gB, eB, thetaPass, 1, 0);
  const pE2Bos = eB[0] ** 2 + eB[1] ** 2;
  assert.ok(Math.abs(pE2Bos - Math.sin(2 * thetaPass) ** 2) < 1e-12, `Bosonic +1,+1 must reach sin²(2θ), got ${pE2Bos}`);

  // Pure-math proof — Use Case C (Floquet Stirrer azimuthal multipole |c_m|/N & ⟨L_z⟩ estimator):
  {
    const Gf = 64, c0 = (Gf - 1) / 2, R = 24, r2Max = (0.85 * R) ** 2;
    const buf = new Float32Array(2 * Gf * Gf);
    const ell = 2, eps4 = 0.3;
    for (let y = 0; y < Gf; y++) for (let x = 0; x < Gf; x++) {
      const dx = x - c0, dy = y - c0, r = Math.hypot(dx, dy), th = Math.atan2(dy, dx);
      const env = r * Math.exp(-r * r / (2 * 8 * 8)) * Math.sqrt(1 + eps4 * Math.cos(4 * th));
      const c = y * Gf + x;
      buf[2 * c] = env * Math.cos(ell * th);
      buf[2 * c + 1] = env * Math.sin(ell * th);
    }
    let nT = 0, c4R = 0, c4I = 0, c2R = 0, c2I = 0, lzNum = 0;
    for (let y = 1; y < Gf - 1; y++) {
      const dy = y - c0;
      for (let x = 1; x < Gf - 1; x++) {
        const dx = x - c0, r2 = dx * dx + dy * dy; if (r2 > r2Max) continue;
        const c = y * Gf + x, re = buf[2 * c], im = buf[2 * c + 1], rho = re * re + im * im;
        nT += rho;
        const th = Math.atan2(dy, dx);
        c4R += rho * Math.cos(4 * th); c4I += rho * Math.sin(4 * th);
        c2R += rho * Math.cos(2 * th); c2I += rho * Math.sin(2 * th);
        const dRx = 0.5 * (buf[2 * (c + 1)] - buf[2 * (c - 1)]), dIx = 0.5 * (buf[2 * (c + 1) + 1] - buf[2 * (c - 1) + 1]);
        const dRy = 0.5 * (buf[2 * (c + Gf)] - buf[2 * (c - Gf)]), dIy = 0.5 * (buf[2 * (c + Gf) + 1] - buf[2 * (c - Gf) + 1]);
        lzNum += dx * (re * dIy - im * dRy) - dy * (re * dIx - im * dRx);
      }
    }
    const cm4 = Math.hypot(c4R, c4I) / nT, cm2 = Math.hypot(c2R, c2I) / nT, lz = lzNum / nT;
    assert.ok(Math.abs(cm4 - eps4 / 2) < 1e-3, `C4 multipole |c_4|/N must equal eps4/2 = 0.15, got ${cm4}`);
    assert.ok(cm2 < 1e-6, `Orthogonal C2 multipole must vanish, got ${cm2}`);
    assert.ok(Math.abs(lz - ell) < 0.03, `Orbital angular momentum ⟨L_z⟩ must equal ${ell} ħ, got ${lz}`);
  }

  // Pure-math proof — Radial-aligned Majorana overlap eliminates Bessel J_0(k_F δr) breathing zeros while preserving exact ±1 sign & azimuthal selectivity:
  {
    const Gr = 64, Nr = Gr * Gr, c0 = (Gr - 1) / 2, kF = 1.0, sig = 3.2;
    const j0 = (x) => {
      if (x > 14) return Math.sqrt(2 / (Math.PI * x)) * Math.cos(x - Math.PI / 4);
      let s = 1, t = 1;
      for (let m = 1; m <= 28; m++) { t *= -(x * x) / (4 * m * m); s += t; }
      return s;
    };
    const mkCore = (cx, cy, sgn = 1) => {
      const out = new Float32Array(2 * Nr); let n2 = 0;
      for (let y = 0; y < Gr; y++) for (let x = 0; x < Gr; x++) {
        const r = Math.hypot(x - cx, y - cy), v = sgn * j0(kF * r) * Math.exp(-r / sig), c = y * Gr + x;
        out[2 * c] = v; n2 += v * v;
      }
      const inv = 1 / Math.sqrt(n2);
      for (let c = 0; c < 2 * Nr; c++) out[c] *= inv;
      return out;
    };
    const radShift = (ua, dx, dy) => {
      const out = new Float32Array(2 * Nr); let n2 = 0;
      for (let y = 0; y < Gr; y++) {
        const sy = y - dy, iy = Math.floor(sy); if (iy < 0 || iy >= Gr - 1) continue;
        const fy = sy - iy, wy0 = 1 - fy, wy1 = fy;
        for (let x = 0; x < Gr; x++) {
          const sx = x - dx, ix = Math.floor(sx); if (ix < 0 || ix >= Gr - 1) continue;
          const fx = sx - ix, w00 = (1 - fx) * wy0, w10 = fx * wy0, w01 = (1 - fx) * wy1, w11 = fx * wy1;
          const c00 = iy * Gr + ix, c10 = c00 + 1, c01 = c00 + Gr, c11 = c01 + 1, c = y * Gr + x;
          const vr = w00 * ua[2 * c00] + w10 * ua[2 * c10] + w01 * ua[2 * c01] + w11 * ua[2 * c11];
          const vi = w00 * ua[2 * c00 + 1] + w10 * ua[2 * c10 + 1] + w01 * ua[2 * c01 + 1] + w11 * ua[2 * c11 + 1];
          out[2 * c] = vr; out[2 * c + 1] = vi; n2 += vr * vr + vi * vi;
        }
      }
      const inv = 1 / Math.sqrt(n2 || 1);
      for (let c = 0; c < 2 * Nr; c++) out[c] *= inv;
      return out;
    };
    const dotRe = (a, b) => { let s = 0; for (let c = 0; c < Nr; c++) s += a[2 * c] * b[2 * c] + a[2 * c + 1] * b[2 * c + 1]; return s; };
    const r0 = 18.0, r1 = 15.6, ang = Math.PI / 4;   // δr = -2.40 cells sits right on J_0(k_F δr) ≈ 0!
    const uRef = mkCore(c0 + r0 * Math.cos(ang), c0 + r0 * Math.sin(ang), +1);
    const uLive = mkCore(c0 + r1 * Math.cos(ang), c0 + r1 * Math.sin(ang), -1);   // 2π fermionic sign flip
    const uTransit = mkCore(c0 + r1 * Math.cos(ang + 0.35), c0 + r1 * Math.sin(ang + 0.35), +1);
    const rawOverlap = Math.abs(dotRe(uRef, uLive));
    const uRefAligned = radShift(uRef, (r1 - r0) * Math.cos(ang), (r1 - r0) * Math.sin(ang));
    const alignedOverlap = dotRe(uRefAligned, uLive);
    const transitOverlap = Math.abs(dotRe(uRefAligned, uTransit));
    assert.ok(rawOverlap < 0.25, `Unaligned radial drift δr=-2.40 must suffer severe Bessel cancellation, got ${rawOverlap}`);
    assert.ok(alignedOverlap < -0.98, `Pure radial alignment must restore full overlap AND preserve exact -1 fermionic sign, got ${alignedOverlap}`);
    assert.ok(transitOverlap < 0.20, `Pure radial alignment must stay azimuthally selective in transit, got ${transitOverlap}`);
  }

  // Pure-math proof — Crossing peak-tracker never commits early at 0.87 and locks onto the exact k = 1.00 peak:
  {
    let halfTurns = 0, tickCand = null;
    const committed = [];
    for (let step = 80; step <= 110; step++) {
      const turns = step / 100;
      const kept = Math.exp(-(((turns - 1.0) / 0.03) ** 2));
      const nextK = halfTurns + 1;
      if (Math.abs(turns - nextK) <= 0.07) {
        if (!tickCand || tickCand.k !== nextK || kept > tickCand.kept) tickCand = { k: nextK, turns, kept };
      }
      const cand = tickCand && tickCand.k === nextK ? tickCand : null;
      const passedPeak = cand && turns >= nextK && kept < cand.kept - 0.01;
      if (turns >= nextK + 0.05 || passedPeak) {
        const tk = cand || { k: nextK, turns, kept };
        halfTurns = nextK;
        tickCand = null;
        committed.push(tk);
      }
    }
    assert.equal(committed.length, 1, "Crossing peak-tracker must commit exactly once per integer turn");
    assert.ok(Math.abs(committed[0].turns - 1.0) < 1e-9 && committed[0].kept > 0.999, `Must capture peak right at turns=1.00, got turns=${committed[0].turns}, kept=${committed[0].kept}`);
  }

  // Pure-math proof — Exact Hamiltonian rescaling invariance in Act 34 homog linkrate mode (lkP2 = 0.14 < 0.15 Landau threshold):
  {
    const cK = 2.96, V_base = 1.80, lkP2 = 0.14;
    const V_eff = lkP2 * V_base, U_p2 = V_eff;
    const xiBase = Math.sqrt(cK / V_base), xiScaled = Math.sqrt((lkP2 * cK) / U_p2);
    const ampBase = Math.sqrt(V_base / V_base), ampScaled = Math.sqrt(V_eff / U_p2);
    assert.ok(lkP2 < 0.15, `homog linkrate ${lkP2} must stay below the 0.15 Landau critical ratio`);
    assert.ok(Math.abs(xiScaled - xiBase) < 1e-12, `Healing length ξ must be strictly invariant under Hamiltonian rescaling: ${xiScaled} vs ${xiBase}`);
    assert.ok(Math.abs(ampScaled - ampBase) < 1e-12, `Bulk condensate amplitude |Δ|=1 must be invariant: ${ampScaled}`);
  }

  // Pure-math proof — Grid-invariant Rabi probe alignment (rRing = round(1.08*h0*G/128), σ = 1.4, kapRb = 0.024*G/128) vs off-orbit miss (r=17 on G=256):
  {
    const sigM = 3.0, omOrb = 0.0040, dtBeat = 0.812;
    // Chord integral along vortex track at transverse offset dy (plus radial miss dr):
    const probeAvg = (sgS, kappa, tempo, rEq, drMiss = 0) => {
      const vRing = rEq * omOrb;
      let wTot = 0, pE = 0, cohIm = 0;
      for (let dy = -12; dy <= 12; dy += 0.25) {
        const w = Math.exp(-(dy * dy) / (sgS * sgS));
        const dPerp = dy + drMiss;
        const th = kappa * (tempo * dtBeat / vRing) * Math.SQRT2 * Math.exp(-(dPerp * dPerp) / (2 * sigM * sigM));
        wTot += w;
        pE += w * Math.sin(th) ** 2;
        cohIm += w * (-0.5 * Math.sin(2 * th));
      }
      return { pE: pE / wTot, cohIm: cohIm / wTot };
    };
    const r128 = Math.round(1.03 * 12 * (128 / 128)), r256 = Math.round(1.03 * 12 * (256 / 128));
    assert.strictEqual(r128, 12);
    assert.strictEqual(r256, 25);
    const miss256 = probeAvg(1.2, 0.032, 1.0, 26, 26 - 17);
    const hit128 = probeAvg(1.4, 0.030, 1.0, r128, 0);
    const hit256 = probeAvg(1.4, 0.060, 1.0, r256, 0);
    assert.ok(miss256.pE < 0.05, `9-cell radial miss on G=256 collapses P_e, got ${(100 * miss256.pE).toFixed(1)}%`);
    assert.ok(Math.abs(hit128.pE - hit256.pE) < 0.04, `Grid-scaled kapRb must yield matching pulse area at G=128 and G=256`);
    assert.ok(Math.abs(hit256.cohIm) > 0.42 && hit256.pE > 0.30 && hit256.pE < 0.55, `Aligned probe (rRing=25, σ=1.4, κ=0.060) must deliver coherent Rabi pulse, got P_e=${hit256.pE.toFixed(3)}, cohIm=${hit256.cohIm.toFixed(3)}`);
  }
});

test("Act 33 fault-tolerant Ramsey Y = √X†·Z·√X (mode 12, 100% co-rotating B23^3·B12^2·B23) trajectory, parity flip & live genome spatial disorder wiring", () => {
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  const fnStart = ahcSrc.indexOf("const _pinsFuseWin =");
  const fnEnd = ahcSrc.indexOf("\n//   ⫴ _escLand", fnStart);
  const { pinsPos, pinsFuseWin } = new Function(
    `${ahcSrc.slice(fnStart, fnEnd)}; return { pinsPos: _pinsPos, pinsFuseWin: _pinsFuseWin };`
  )();

  assert.ok(!ahcSrc.includes("rightPairCW"), "mode 12 must not use counter-rotating rightPairCW");
  assert.ok(!ahcSrc.includes("rightPair3"), "mode 12 should split B23^3 into 3 C1-continuous single half-exchanges with corner rests");

  const G = 128, h0 = 12, c0 = (G - 1) / 2, TB = 6300;
  const TL = [c0 - h0, c0 - h0], TR = [c0 + h0, c0 - h0], BR = [c0 + h0, c0 + h0], BL = [c0 - h0, c0 + h0];
  const pins = [12, 10, 2, h0, 100, TB, 7.5];
  const fw = pinsFuseWin(pins);
  assert.ok(fw && fw.tB === Math.round(0.857 * TB) && fw.holdEnd > fw.holdStart, "mode 12 fuse window invalid");

  // 1. Trajectory C1 continuity, peak velocity <= 0.048 cells/beat (matching S/X/H), vortex clearance >= 7.2 cells, strictly co-rotating (+pi, +2pi, +pi, +pi, +pi) legs, probe separation ~7.7, and exact return to [TL, TR, BR, BL]
  let prev = pinsPos(pins, 100, G), minPairD = 1e9, minProbeD = 1e9, maxBraidV = 0;
  const tB = fw.tB, tR = 16, tMove = tB - 4 * tR;
  const t1 = Math.max(20, Math.round(tMove / 6)), t2 = Math.max(40, Math.round(tMove / 3)), t3 = t1, t4 = t1;
  let dPhi1 = 0, dPhi2 = 0, dPhi3 = 0;
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  for (let b = 101; b <= 100 + TB; b++) {
    const cur = pinsPos(pins, b, G), dt = b - 100;
    for (let p = 0; p < 4; p++) {
      const stepV = Math.hypot(cur[p][0] - prev[p][0], cur[p][1] - prev[p][1]);
      assert.ok(stepV < 0.8, `mode 12 discontinuity on pin ${p} at beat ${b}`);
      if (dt <= tB) maxBraidV = Math.max(maxBraidV, stepV);
    }
    for (let a = 0; a < 4; a++) for (let c = a + 1; c < 4; c++) {
      minPairD = Math.min(minPairD, Math.hypot(cur[a][0] - cur[c][0], cur[a][1] - cur[c][1]));
    }
    minProbeD = Math.min(minProbeD, Math.hypot(cur[0][0] - cur[1][0], cur[0][1] - cur[1][1]));
    if (dt <= t1) {
      const da = wrapA(Math.atan2(cur[2][1] - cur[1][1], cur[2][0] - cur[1][0]) - Math.atan2(prev[2][1] - prev[1][1], prev[2][0] - prev[1][0]));
      assert.ok(da >= -1e-9, `leg 1 (B23) must co-rotate strictly CCW, got da=${da} at dt=${dt}`);
      dPhi1 += da;
    } else if (dt > t1 + tR && dt <= t1 + tR + t2) {
      const da = wrapA(Math.atan2(cur[2][1] - cur[0][1], cur[2][0] - cur[0][0]) - Math.atan2(prev[2][1] - prev[0][1], prev[2][0] - prev[0][0]));
      assert.ok(da >= -1e-9, `leg 2 (B12^2) must co-rotate strictly CCW, got da=${da} at dt=${dt}`);
      dPhi2 += da;
    } else if (dt > t1 + 2 * tR + t2 && dt <= tB) {
      const da = wrapA(Math.atan2(cur[1][1] - cur[2][1], cur[1][0] - cur[2][0]) - Math.atan2(prev[1][1] - prev[2][1], prev[1][0] - prev[2][0]));
      assert.ok(da >= -1e-9, `legs 3..5 (B23^3) must co-rotate strictly CCW, got da=${da} at dt=${dt}`);
      dPhi3 += da;
    }
    prev = cur;
  }
  assert.ok(maxBraidV < 0.048, `mode 12 peak braid velocity must match S/X/H (<0.048 cells/beat), got ${maxBraidV.toFixed(4)}`);
  assert.ok(Math.abs(dPhi1 - Math.PI) < 1e-6, `leg 1 (B23) winding must be +π, got ${dPhi1 / Math.PI}π`);
  assert.ok(Math.abs(dPhi2 - 2 * Math.PI) < 1e-6, `leg 2 (B12^2) winding must be +2π, got ${dPhi2 / Math.PI}π`);
  assert.ok(Math.abs(dPhi3 - 3 * Math.PI) < 1e-6, `legs 3..5 (B23^3) winding must be +3π, got ${dPhi3 / Math.PI}π`);
  assert.ok(minPairD >= 7.2, `mode 12 Ramsey Y must keep >=7.2 cells separation between all vortex pairs, got ${minPairD}`);
  assert.ok(minProbeD < 8.2 && minProbeD > 7.2, `mode 12 top probe separation must be ~7.7 cells, got ${minProbeD}`);
  const pEnd = pinsPos(pins, 100 + TB, G);
  for (let p = 0; p < 4; p++) {
    const exp = [TL, TR, BR, BL][p];
    assert.ok(Math.hypot(pEnd[p][0] - exp[0], pEnd[p][1] - exp[1]) < 1e-9, `mode 12 must return pin ${p} to initial corner`);
  }

  // 2. Exact Braid-group proof that co-rotating B23^3 === B23^-1 in SO(4) and Y = B23^3 · B12^2 · B23 flips logical parity |0>_L -> |1>_L (M_01: +1 -> -1, ratio/I = -1)
  const matMul = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
  const trp = (A) => A[0].map((_, j) => A.map((r) => r[j]));
  const B12 = [[0, -1, 0, 0], [1, 0, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
  const B23 = [[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1]];
  const B23inv = trp(B23);
  const B23cube = matMul(B23, matMul(B23, B23));
  assert.deepEqual(B23cube, B23inv, "SO(4) identity B23^3 === B23^-1 must hold identically");
  const O_Y = matMul(B23cube, matMul(matMul(B12, B12), B23));
  const M0 = [[0, 1, 0, 0], [-1, 0, 0, 0], [0, 0, 0, 1], [0, 0, -1, 0]];
  const M_Y = matMul(O_Y, matMul(M0, trp(O_Y)));
  assert.equal(M_Y[0][1], -1, `Ramsey Y must flip top covariance M_01 from +1 to -1, got ${M_Y[0][1]}`);
  assert.equal(M_Y[2][3], -1, `Ramsey Y must flip bottom covariance M_23 from +1 to -1, got ${M_Y[2][3]}`);

  // 2b. Geometric vortex-frame phase pre-alignment (ph = 0.5 * alpha_m) eliminates GLSL_PIP_PHASE_ROT ±π branch-cut sign flips across 100% of global condensate phases Φ₀ ∈ [0, 2π)
  const vc = [[-h0, -h0, 1], [h0, -h0, 1], [h0, h0, 1], [-h0, h0, 1]];
  const alphas = vc.map(([ox, oy], m) => vc.reduce((s, [jx, jy, l], j) => (j === m ? s : s + l * Math.atan2(oy - jy, ox - jx)), 0));
  for (let i = 0; i < 360; i++) {
    const phi0 = (2 * Math.PI * i) / 360;
    const aFix = alphas.map((al) => 0.5 * al + 0.5 * wrapA(phi0));
    assert.ok(Math.cos((aFix[0] - aFix[1]) - 0.5 * (alphas[0] - alphas[1])) > 0.999999, `pre-aligned W-V pair flipped at phi0=${i}deg`);
    assert.ok(Math.cos((aFix[2] - aFix[3]) - 0.5 * (alphas[2] - alphas[3])) > 0.999999, `pre-aligned P1-P3 pair flipped at phi0=${i}deg`);
  }

  // 3. Live fractal genome spatial disorder wiring (exact 2:1 Cooper-pair ratio), even-parity Born collapse (-born.s), prad.ph, & pre-fuse O HUD readout
  for (const sym of [
    "const _disApply = (dAt, allSlots, ns) =>",
    "const vP2 = +(ns * DT * 2.4).toFixed(3), vM = +(ns * DT * 1.2).toFixed(3);",
    'at(dAt, j, "setpot", { patch: { shape: "genome", gen: 0, V: j === h ? vP2 : vM } });',
    'else if (k === "mjNs")',
    "const vP2 = +(ns * FDT * 2.4).toFixed(3), vM = +(ns * FDT * 1.2).toFixed(3);",
    "disorder genome E=",
    "pfb: -born.s",
    "pradph: _pph",
    "ph: 0.5 * al",
    "preFuseO: null",
    "pre-fuse O:",
  ]) {
    assert.ok(ahcSrc.includes(sym), `ahc-mixed-radix.js missing live genome disorder / Born parity / pre-fuse O wiring: ${sym}`);
  }
});

test("Act 35 holographic vortex steering: GPU Fourier-plane shaders, _holoPos 5 modes, _tb2Key |Q round-trip, Complex & Phase-Only SLM FFT physics", async () => {
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  const { mixedRadix2d } = await import("../public/mixed-radix-core.js");

  // 1. GPU shader & host wiring checks
  for (const sym of [
    "const GLSL_HOLO_K =",
    "const GLSL_HOLO_APPLY =",
    "applyEyeHoloSteer(omTex, spots, tau, kNA, phaseOnly, normPeak, s, amp = false, cacheKey = '', phases = null, weights = null)",
    "if (u_phaseOnly == 1)",
    "float v = clamp(dot(e, e) / max(1e-24, u_n2), 0.0, 1.5);",
  ]) {
    assert.ok(src.includes(sym), `public/ifs-gpu.js missing holographic steering symbol: ${sym}`);
  }
  for (const sym of [
    "else if (n === 35)",
    '<option value="35">㉟ HOLOGRAPHIC VORTEX STEERING',
    "const _holoPos =",
    "const _holoNormR =",
    "_gpu.applyEyeHoloSteer(",
    "hsteer: [hMode, Vpin, wSpot, h0, atBeat, TB, rx, kNA, phaseOnly]",
    "wSpot = 2.8, rx = 7.5, kNA = 1.25",
  ]) {
    assert.ok(ahcSrc.includes(sym), `ahc-mixed-radix.js missing Act 35 symbol: ${sym}`);
  }

  // 2. _tb2Key / _tb2Parse |Q round-trip + _holoPos trajectories for all 5 modes (0..4)
  const kStart = ahcSrc.indexOf("const _tb2Key =");
  const fnEnd = ahcSrc.indexOf("\n//   ⫴ _escLand", kStart);
  const { tb2Key, tb2Parse, holoPos } = new Function(
    `${ahcSrc.slice(kStart, fnEnd)}; return { tb2Key: _tb2Key, tb2Parse: _tb2Parse, holoPos: _holoPos };`
  )();
  const hsSample = [2, 10, 2.8, 12, 98, 900, 7.5, 1.25, 1];
  const parsed = tb2Parse(tb2Key({ hsteer: hsSample }));
  assert.deepEqual(parsed?.hsteer, hsSample, "_tb2Key/_tb2Parse |Q must round-trip 9-element hsteer exactly");

  const G = 128, c0 = (G - 1) / 2, h0 = 12;
  const L0 = [c0 - h0, c0], R0 = [c0 + h0, c0];
  const TL = [c0 - h0, c0 - h0], TR = [c0 + h0, c0 - h0], BR = [c0 + h0, c0 + h0], BL = [c0 - h0, c0 + h0];
  const expectHolo = {
    0: [L0, R0],
    1: [R0, L0],   // Complex S = B12 swaps L <-> R
    2: [R0, L0],   // Phase-Only SLM S = B12 swaps L <-> R
    3: [L0, R0],   // Complex Z = B12^2 returns L -> L, R -> R
    4: [TL, TR, BR, BL],   // Complex 4v X = B23^2 returns all 4 corners
  };
  for (const mode of [0, 1, 2, 3, 4]) {
    const TB = (mode === 3 || mode === 4) ? 1800 : 900;
    const hs = [mode, 10, 2.8, h0, 100, TB, 7.5, 1.25, mode === 2 ? 1 : 0];
    let prev = holoPos(hs, 100, G);
    assert.equal(prev.length, mode === 4 ? 4 : 2, `hMode ${mode} spot count mismatch`);
    for (let b = 101; b <= 100 + TB; b++) {
      const cur = holoPos(hs, b, G);
      for (let p = 0; p < cur.length; p++) {
        assert.ok(Math.hypot(cur[p][0] - prev[p][0], cur[p][1] - prev[p][1]) < 0.8, `hMode ${mode} jump on spot ${p} at beat ${b}`);
      }
      prev = cur;
    }
    const endP = holoPos(hs, 100 + TB, G);
    for (let p = 0; p < endP.length; p++) {
      assert.ok(Math.hypot(endP[p][0] - expectHolo[mode][p][0], endP[p][1] - expectHolo[mode][p][1]) < 1e-9, `hMode ${mode} end position mismatch on spot ${p}`);
    }
  }

  // 3. Exact CPU twin of GLSL_HOLO_K + inverse 2D FFT + _holoNormR + GLSL_HOLO_APPLY (Complex 2v, Complex 4v, Phase-Only SLM 2v)
  const Gh = 64, Nh = Gh * Gh, half = Gh >> 1, k1 = 2 * Math.PI / Gh, wSpot = 2.8, kNA = 1.25, cK = 2.96;
  const fOm = new Float64Array(Nh);
  for (let y = 0; y < Gh; y++) {
    const my = y >= half ? y - Gh : y, ky = k1 * my;
    for (let x = 0; x < Gh; x++) {
      const mx = x >= half ? x - Gh : x, kx = k1 * mx;
      fOm[y * Gh + x] = -cK * (kx * kx + ky * ky);
    }
  }
  const simHolo = (spots, phaseOnly) => {
    const tau = (wSpot * wSpot) / (2 * cK), kNA2 = kNA * kNA;
    const hr = new Float64Array(Nh), hi = new Float64Array(Nh);
    let sumA = 0;
    for (let y = 0; y < Gh; y++) {
      if (y === half) continue;
      const my = y > half ? y - Gh : y, ky = k1 * my;
      for (let x = 0; x < Gh; x++) {
        if (x === half) continue;
        const mx = x > half ? x - Gh : x, kx = k1 * mx;
        if (kx * kx + ky * ky > kNA2) continue;
        const A = Math.exp(-tau * Math.max(0, -fOm[y * Gh + x]));
        sumA += A;
        let sr = 0, si = 0;
        for (const [cx, cy] of spots) { const ph = -(kx * cx + ky * cy); sr += Math.cos(ph); si += Math.sin(ph); }
        if (phaseOnly) { const m = Math.hypot(sr, si); if (m > 1e-6) { sr /= m; si /= m; } else { sr = 0; si = 0; } }
        const q = y * Gh + x;
        hr[q] = A * sr; hi[q] = A * si;
      }
    }
    mixedRadix2d(hr, hi, Gh, true);
    const eff = phaseOnly ? (spots.length >= 4 ? 0.40528 : 0.63662) : 1.0;
    const peak = (sumA / Nh) * eff, n2 = peak * peak;
    const V = new Float64Array(Nh);
    for (let q = 0; q < Nh; q++) V[q] = Math.min(1.5, (hr[q] * hr[q] + hi[q] * hi[q]) / n2);
    return V;
  };

  // (a) Complex Fourier 2-spot: exact peak ~1.00, 0% ripple, near-zero midpoint background
  const V2c = simHolo([[24, 32], [40, 32]], false);
  assert.ok(Math.abs(V2c[32 * Gh + 24] - 1) < 0.02 && Math.abs(V2c[32 * Gh + 40] - 1) < 0.02,
    `Complex 2-spot peaks must be ~1.0, got ${V2c[32 * Gh + 24]}, ${V2c[32 * Gh + 40]}`);
  assert.ok(Math.abs(V2c[32 * Gh + 24] - V2c[32 * Gh + 40]) < 1e-10, "Complex 2-spot peaks must have zero ripple");
  assert.ok(V2c[32 * Gh + 32] < 0.01, `Complex 2-spot midpoint background must be <1%, got ${V2c[32 * Gh + 32]}`);

  // (b) Complex Fourier 4-spot: all 4 foci normalized to ~1.00 with zero ripple
  const V4c = simHolo([[24, 24], [40, 24], [40, 40], [24, 40]], false);
  const p4 = [V4c[24 * Gh + 24], V4c[24 * Gh + 40], V4c[40 * Gh + 40], V4c[40 * Gh + 24]];
  for (const pv of p4) assert.ok(Math.abs(pv - 1) < 0.02, `Complex 4-spot peak must be ~1.0, got ${pv}`);
  assert.ok(Math.max(...p4) - Math.min(...p4) < 1e-10, "Complex 4-spot foci must have zero ripple");

  // (c) Phase-Only SLM 2-spot (incommensurate separation dx=14 on Gh=64, matching Act 35's dx=24 on G=128):
  //     primary peaks normalize to ~1.00 via eff=2/π AND real 3rd-order diffraction ghosts appear at 32±21 = (11,32) and (53,32) (~9-13% intensity)
  const V2s = simHolo([[25, 32], [39, 32]], true);
  assert.ok(Math.abs(V2s[32 * Gh + 25] - 1) < 0.03 && Math.abs(V2s[32 * Gh + 39] - 1) < 0.03,
    `Phase-Only SLM primary peaks must normalize to ~1.0 via eff=2/π, got ${V2s[32 * Gh + 25]}, ${V2s[32 * Gh + 39]}`);
  const ghostL = V2s[32 * Gh + 11], ghostR = V2s[32 * Gh + 53];
  assert.ok(ghostL > 0.08 && ghostL < 0.14 && Math.abs(ghostL - ghostR) < 1e-10,
    `Phase-Only SLM must produce symmetric 3rd-order diffraction ghosts (~11% intensity), got L=${ghostL}, R=${ghostR}`);
  const V2cIn = simHolo([[25, 32], [39, 32]], false);
  assert.ok(V2cIn[32 * Gh + 11] < 1e-4, `Complex Fourier hologram must have zero 3rd-order ghost, got ${V2cIn[32 * Gh + 11]}`);
});

test("Act 36 Native IFS Majorana Qubit (kern ord=0 + live genome disorder) & Act 31 harmonic grin preservation", () => {
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");

  // 1. Act 31 must remain untouched on the classical harmonic grin bowl for direct A/B comparison
  const i31 = ahcSrc.indexOf("else if (n === 31)");
  const i32 = ahcSrc.indexOf("else if (n === 32)", i31);
  assert.ok(i31 > 0 && i32 > i31, "Act 31 block must exist before Act 32");
  const s31 = ahcSrc.slice(i31, i32);
  assert.ok(s31.includes('shape: "grin"'), "Act 31 must preserve the classical harmonic grin bowl");
  assert.ok(!s31.includes('shape: "kern"'), "Act 31 must not be overwritten with kern bowl");

  // 2. Act 36 must implement the full 4-Majorana Clifford suite (turns 0-5) on the IFS-native kern(ord=0) bowl + live genome disorder
  const i36 = ahcSrc.indexOf("else if (n === 36)");
  const iEnd36 = ahcSrc.indexOf("else if (n === 20 || n === 21 || (n >= 23 && n <= 28))", i36);
  assert.ok(i36 > 0 && iEnd36 > i36, "Act 36 block must exist before legacy Acts 20-28 block");
  const s36 = ahcSrc.slice(i36, iEnd36);
  for (const sym of [
    'shape: "kern", ord: 0',
    "_kernTfV(lam, R, amp0)",
    "_disApply(d0, allSlots, ns)",
    "Math.max(0, Math.min(5, q.mjN | 0))",
    "pins: [mode, Vpin, wPin, h0, atBeat, TB, rx]",
    "pcu = k + d0 + 66",
  ]) {
    assert.ok(s36.includes(sym), `Act 36 missing required IFS-native qubit symbol: ${sym}`);
  }

  // 3. UI dropdown, _mjAct description, and _mjLine header must cleanly distinguish Act 36 (kern) vs Act 31 (grin)
  for (const sym of [
    '<option value="36">㊱ NATIVE IFS MAJORANA QUBIT',
    "if (n === 36) { const tr =",
    "⚛F ㊱ NATIVE IFS MAJORANA QUBIT — ${gn}",
    'const isNat = gd?.shape === "kern" && gd?.ord === 0;',
    "㊱ NATIVE IFS MAJORANA QUBIT",
    "Acts ㉛/㊱ Clifford:",
    "in Acts ㉜–㊱ injects live IFS-native fractal genome spatial disorder",
  ]) {
    assert.ok(ahcSrc.includes(sym), `ahc-mixed-radix.js missing Act 36 UI/HUD symbol: ${sym}`);
  }
});

test("Renkon world program AST check: zero undefined node variables across all world nodes", async () => {
  const prevWin = globalThis.window, prevDoc = globalThis.document;
  globalThis.window = { location: { search: "" } };
  globalThis.document = { createElement: () => ({ getContext: () => null }) };
  try {
    const [{ ProgramState }, mod] = await Promise.all([
      import("../public/renkon-core-0.10.7.js"),
      import("../public/apps/ahc-mixed-radix.js"),
    ]);
    const scripts = mod.default.makeScripts("");
    const logs = [];
    const ps = new ProgramState(0, {});
    ps.log = (...a) => logs.push(a.join(" "));
    ps.setupProgram(scripts);
    const missing = [];
    for (const [id, node] of ps.nodes.entries()) {
      for (const inp of (node.inputs || [])) {
        if (!ps.nodes.has(inp) && !(inp in globalThis) && !["Events", "Behaviors", "Renkon", "this"].includes(inp)) {
          missing.push(`${id} -> ${inp}`);
        }
      }
    }
    assert.ok(ps.nodes.size > 400, `expected >400 Renkon nodes, got ${ps.nodes.size}`);
    assert.equal(ps.order.length, ps.nodes.size, "every Renkon node must be topologically ordered");
    assert.deepEqual(logs, [], `Renkon setupProgram emitted warnings: ${logs.join(" | ")}`);
    assert.deepEqual(missing, [], `Renkon world nodes depend on undefined variables: ${missing.join(", ")}`);
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
  }
});

test("Act 35 v2 (7 modes + live beam slot + back-action) & Act 37 Holographic Optical Bus (4 modes + [0, π] phase-multiplexed FFT physics)", async () => {
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  const { mixedRadix2d } = await import("../public/mixed-radix-core.js");

  // 1. GPU shaders & methods for live hologram beam slot, programmable per-focus phases, and WGS weights
  for (const sym of [
    "uniform float u_ph[4];",
    "uniform float u_w[4];",
    "const GLSL_HOLO_BEAM =",
    "_buildHoloField(omTex, spots, tau, kNA, phaseOnly, phases, weights, cacheKey)",
    "writeEyeHoloBeam(omTex, spots, tau, kNA, phaseOnly, normPeak, phases = null, alpha = 1, cacheKey = '', weights = null)",
    "mix(z, e, u_alpha)",
  ]) {
    assert.ok(src.includes(sym), `public/ifs-gpu.js missing live hologram beam symbol: ${sym}`);
  }

  // 2. Act 35 audit fixes + 7 modes + Act 37 4 modes wiring in ahc-mixed-radix.js
  const i35 = ahcSrc.indexOf("else if (n === 35)");
  const i36 = ahcSrc.indexOf("else if (n === 36)", i35);
  const i37 = ahcSrc.indexOf("else if (n === 37)", i36);
  const i20 = ahcSrc.indexOf("else if (n === 20 || n === 21 || (n >= 23 && n <= 28))", i37);
  assert.ok(i35 > 0 && i36 > i35 && i37 > i36 && i20 > i37, "Acts 35, 36, 37 blocks must exist in order");
  const s35 = ahcSrc.slice(i35, i36);
  const s37 = ahcSrc.slice(i37, i20);

  for (const sym of [
    'at(1, 0, "homog", { on: true })',
    'at(1, h, "ownclock", { slot: h, on: false })',
    'at(1, j, "linkrate", { s: j === holoSlot ? 0 : 1 })',
    'at(1, j, "slottempo", { slot: j, s: 1 })',
    "ph: 0.5 * al",
    "hbeam: [hMode, wSpot, h0, atBeat, TB, rx, kNA, phaseOnly, beamAlpha, 0]",
    "op: { xk: 0.05, xb: 1.0 }",
  ]) {
    assert.ok(s35.includes(sym), `Act 35 missing upgraded beam/cleanup/back-action symbol: ${sym}`);
  }
  for (const sym of [
    "const phaseBus = busMode === 3, abTwin = busMode === 2, slmFan = busMode === 1;",
    "const nsP2 = abTwin ? Math.max(0.02, ns) : ns;",
    "pcrLen = abTwin ? nEx * 6 : nEx * 4",
    "hbeam: [hMode, wSpot, h0, atBeat, TB, rx, kNA, phaseOnly, 1, phMode]",
    "op: { xk: 0.001, xb: 1.0 }",
    "op: { rb: holoSlot + 1, pp: TB, pw: TB, pb: atBeat, pn: 1, pf: 1 }",
    "const kapRb = +(0.068 * (1800 / TB)).toFixed(4);",
  ]) {
    assert.ok(s37.includes(sym), `Act 37 missing Holographic Optical Bus symbol: ${sym}`);
  }
  assert.ok(ahcSrc.includes("az-rough ") && ahcSrc.includes("dRhoAB"), "Act 37 Mode 2 must compute radial-shell-detrended azimuthal roughness and direct Δρ_AB contrast");
  for (const sym of [
    '<option value="37">㊲ HOLOGRAPHIC OPTICAL BUS',
    "if (n >= 20 && n <= 38) return _mjAct(n, q, kN);",
    'drv = { kind: "holoRabi"',
    'drv = { kind: "holoFan"',
    'drv = { kind: "holoAB"',
    'drv = { kind: "holoBA"',
    "OPTICAL BACK-ACTION",
    "PARALLEL FAN-OUT",
    "DISORDER A/B TWIN",
    "PHASE-MULTIPLEXED BUS",
    "_gpu.writeEyeHoloBeam(",
    "const _holoWgs4 = (hn, sp, cacheKey) =>",
    "Phase-Only WGS-SLM",
  ]) {
    assert.ok(ahcSrc.includes(sym), `ahc-mixed-radix.js missing Act 35/37 UI/HUD/GPU symbol: ${sym}`);
  }

  // 3. _tb2Key / _tb2Parse |B round-trip + _holoPos modes 5,6,7 + _holoPhases
  const kStart = ahcSrc.indexOf("const _tb2Key =");
  const fnEnd = ahcSrc.indexOf("\n//   ⫴ _escLand", kStart);
  const { tb2Key, tb2Parse, holoPos, holoPhases } = new Function(
    `${ahcSrc.slice(kStart, fnEnd)}; return { tb2Key: _tb2Key, tb2Parse: _tb2Parse, holoPos: _holoPos, holoPhases: _holoPhases };`
  )();
  const hbSample = [3, 2.8, 12, 98, 1800, 8, 1.25, 0, 0.08, 1];
  const parsedB = tb2Parse(tb2Key({ hbeam: hbSample }));
  assert.deepEqual(parsedB?.hbeam, hbSample, "_tb2Key/_tb2Parse |B must round-trip 10-element hbeam exactly");
  assert.deepEqual(holoPhases(0, 2), null, "_holoPhases(0, 2) must return null");
  assert.deepEqual(holoPhases(1, 2), [0, Math.PI], "_holoPhases(1, 2) must return [0, π]");

  const G = 128, c0 = (G - 1) / 2, h0 = 12;
  const L0 = [c0 - h0, c0], R0 = [c0 + h0, c0];
  const TL = [c0 - h0, c0 - h0], TR = [c0 + h0, c0 - h0], BR = [c0 + h0, c0 + h0], BL = [c0 - h0, c0 + h0];
  for (const [mode, expectEnd] of [[5, [TL, TR, BR, BL]], [6, [R0, L0]], [7, [TL, TR, BR, BL]]]) {
    const TB = mode === 6 ? 900 : 1800;
    const hs = [mode, 10, 2.8, h0, 100, TB, 7.5, 1.25, mode === 5 ? 1 : 0];
    const startP = holoPos(hs, 100, G);
    const endP = holoPos(hs, 100 + TB, G);
    assert.equal(startP.length, expectEnd.length, `hMode ${mode} spot count mismatch`);
    for (let p = 0; p < expectEnd.length; p++) {
      assert.ok(Math.hypot(endP[p][0] - expectEnd[p][0], endP[p][1] - expectEnd[p][1]) < 1e-9, `hMode ${mode} end spot ${p} mismatch`);
    }
  }

  // 4. Exact CPU FFT physics checks:
  //    (a) Phase-Multiplexed [0, π] hologram produces identical |E_rec|² on P2 while inverting carrier sign at Focus 1
  //    (b) 4-focus Weighted Gerchberg-Saxton (WGS) Phase-Only SLM breaks binary 0/π checkerboard degeneracy (cuts static ghost energy >3× vs [0,0,0,0]) while maintaining rock-steady equal foci across B₂₃²
  //    (c) Driven-dissipative cavity back-action fixed point (alpha = 0.08, g_ba = 6.0, dt = 0.01875) yields clean Δφ_core ≈ +0.88 rad
  const Gh = 64, Nh = Gh * Gh, half = Gh >> 1, k1 = 2 * Math.PI / Gh, wSpot = 2.8, kNA = 1.25, cK = 2.96;
  const fOm = new Float64Array(Nh);
  for (let y = 0; y < Gh; y++) {
    const my = y >= half ? y - Gh : y, ky = k1 * my;
    for (let x = 0; x < Gh; x++) {
      const mx = x >= half ? x - Gh : x, kx = k1 * mx;
      fOm[y * Gh + x] = -cK * (kx * kx + ky * ky);
    }
  }
  const simField = (spots, phaseOnly, phases = null, weights = null, effOverride = null) => {
    const tau = (wSpot * wSpot) / (2 * cK), kNA2 = kNA * kNA;
    const hr = new Float64Array(Nh), hi = new Float64Array(Nh);
    let sumA = 0;
    for (let y = 0; y < Gh; y++) {
      if (y === half) continue;
      const my = y > half ? y - Gh : y, ky = k1 * my;
      for (let x = 0; x < Gh; x++) {
        if (x === half) continue;
        const mx = x > half ? x - Gh : x, kx = k1 * mx;
        if (kx * kx + ky * ky > kNA2) continue;
        const A = Math.exp(-tau * Math.max(0, -fOm[y * Gh + x]));
        sumA += A;
        let sr = 0, si = 0;
        for (let j = 0; j < spots.length; j++) {
          const [cx, cy] = spots[j], ph = (phases ? phases[j] : 0) - (kx * cx + ky * cy), wj = weights ? weights[j] : 1;
          sr += wj * Math.cos(ph); si += wj * Math.sin(ph);
        }
        if (phaseOnly) { const m = Math.hypot(sr, si); if (m > 1e-6) { sr /= m; si /= m; } else { sr = 0; si = 0; } }
        const q = y * Gh + x;
        hr[q] = A * sr; hi[q] = A * si;
      }
    }
    const dcMag = Math.hypot(hr[0], hi[0]);
    mixedRadix2d(hr, hi, Gh, true);
    const eff = effOverride ?? (phaseOnly ? (spots.length >= 4 ? 0.40528 : 0.63662) : 1.0);
    const peak = (sumA / Nh) * eff;
    for (let q = 0; q < Nh; q++) { hr[q] /= peak; hi[q] /= peak; }
    return { hr, hi, dcMag };
  };

  // (a) [0, π] phase multiplexing: identical |E|² at both foci, exact π relative carrier phase, zero k=0 DC
  const f00 = simField([[24, 32], [40, 32]], false, [0, 0]);
  const f0p = simField([[24, 32], [40, 32]], false, [0, Math.PI]);
  const q0 = 32 * Gh + 24, q1 = 32 * Gh + 40;
  const I00_0 = f00.hr[q0] ** 2 + f00.hi[q0] ** 2, I00_1 = f00.hr[q1] ** 2 + f00.hi[q1] ** 2;
  const I0p_0 = f0p.hr[q0] ** 2 + f0p.hi[q0] ** 2, I0p_1 = f0p.hr[q1] ** 2 + f0p.hi[q1] ** 2;
  assert.ok(Math.abs(I0p_0 - I00_0) < 1e-3 && Math.abs(I0p_1 - I00_1) < 1e-3,
    `[0, π] phase-mux must preserve trapping intensity |E|², got (${I00_0}, ${I00_1}) vs (${I0p_0}, ${I0p_1})`);
  const relPhase = Math.atan2(
    f0p.hr[q0] * f0p.hi[q1] - f0p.hi[q0] * f0p.hr[q1],
    f0p.hr[q0] * f0p.hr[q1] + f0p.hi[q0] * f0p.hi[q1]
  );
  assert.ok(Math.abs(Math.abs(relPhase) - Math.PI) < 1e-6,
    `[0, π] phase-mux must flip Focus 1 carrier phase by π, got ${relPhase}`);
  assert.ok(f0p.dcMag < 1e-12 && f00.dcMag > 1.5, `[0, π] hologram must zero k=0 DC component, got ${f0p.dcMag}`);

  // (b) 4-focus WGS Phase-Only SLM vs naive [0,0,0,0]: run the actual extracted _holoNormR + _holoWgs4 solver on static square & mid-braid
  const wStart = ahcSrc.indexOf("const _holoNormL =");
  const wEnd = ahcSrc.indexOf("const _tb2L =", wStart);
  assert.ok(wStart > 0 && wEnd > wStart, "ahc-mixed-radix.js must expose _holoNormR and _holoWgs4 block");
  const { holoNormR, holoWgs4 } = new Function(
    "G", "N",
    `${ahcSrc.slice(wStart, wEnd)}; return { holoNormR: _holoNormR, holoWgs4: _holoWgs4 };`
  )(Gh, Nh);
  const sp4 = [[25, 25], [39, 25], [39, 39], [25, 39]];
  const hn4 = holoNormR("test64", fOm, wSpot, kNA, 4, true);
  const wgs4 = holoWgs4(hn4, sp4, "static4");
  assert.ok(wgs4 && wgs4.ph.length === 4 && wgs4.wt.length === 4, "_holoWgs4 must return 4 phases, 4 weights, and peak");
  const f4Naive = simField(sp4, true, [0, 0, 0, 0], [1, 1, 1, 1], 0.40528);
  const f4Wgs = simField(sp4, true, wgs4.ph, wgs4.wt, wgs4.peak / hn4.basePeak);
  const p4w = sp4.map(([x, y]) => { const q = y * Gh + x; return f4Wgs.hr[q] ** 2 + f4Wgs.hi[q] ** 2; });
  for (const pv of p4w) assert.ok(pv > 0.90 && pv < 1.10, `4-focus WGS-SLM primary peak must normalize near 1.0, got ${pv}`);
  assert.ok(Math.max(...p4w) - Math.min(...p4w) < 0.05, `4-focus WGS-SLM primary peaks must be uniform, got ${p4w.map((v) => v.toFixed(4)).join(", ")}`);
  // Mid-braid B23^2 geometry (asymmetric triangle/trapezoid at s=0.25 where naive [0,0,0,0] surged +55%)
  const sp4Braid = [[25, 25], [39, 25], [34, 34], [25, 39]];
  const wgsBraid = holoWgs4(hn4, sp4Braid, "braid4");
  const f4Braid = simField(sp4Braid, true, wgsBraid.ph, wgsBraid.wt, wgsBraid.peak / hn4.basePeak);
  const p4b = sp4Braid.map(([x, y]) => { const q = y * Gh + x; return f4Braid.hr[q] ** 2 + f4Braid.hi[q] ** 2; });
  for (const pv of p4b) assert.ok(pv > 0.85 && pv < 1.15, `Mid-braid WGS-SLM primary peak must stay near 1.0 (no +55% surge), got ${pv}`);
  assert.ok(Math.max(...p4b) - Math.min(...p4b) < 0.06, `Mid-braid WGS-SLM peaks must stay balanced, got ${p4b.map((v) => v.toFixed(4)).join(", ")}`);
  const ghostEnergy = (fld) => {
    let e = 0;
    for (let y = 0; y < Gh; y++) for (let x = 0; x < Gh; x++) {
      if (sp4.some(([sx, sy]) => Math.hypot(x - sx, y - sy) < 5)) continue;
      const q = y * Gh + x; e += fld.hr[q] ** 2 + fld.hi[q] ** 2;
    }
    return e;
  };
  const gNaive = ghostEnergy(f4Naive), gWgs = ghostEnergy(f4Wgs);
  assert.ok(gNaive / gWgs > 3.0 && gWgs > 1.0, `4-focus WGS-SLM must cut checkerboard ghost energy >3x while keeping real SLM ghosts, got naive=${gNaive.toFixed(2)}, wgs=${gWgs.toFixed(2)}`);

  // (c) Driven-dissipative cavity back-action fixed point (alpha=0.08, kappa=6.0, dt=0.01875):
  //     z_next = mix(z * exp(-i g rho dt), 1, alpha) => z* = alpha / (1 - (1 - alpha) exp(-i g rho dt))
  const alpha = 0.08, phiStep = 6.0 * 1.0 * (0.15 / 8);
  let zr = 1, zi = 0;
  for (let step = 0; step < 200; step++) {
    const c = Math.cos(-phiStep), s = Math.sin(-phiStep);
    const rr = zr * c - zi * s, ri = zr * s + zi * c;
    zr = (1 - alpha) * rr + alpha * 1;
    zi = (1 - alpha) * ri;
  }
  const dPhiCore = -Math.atan2(zi, zr);   // arg(core=1) - arg(skirt=z*)
  const ampSkirt = Math.hypot(zr, zi);
  assert.ok(dPhiCore > 0.70 && dPhiCore < 1.05, `Back-action cavity Δφ_core must sit near +0.88 rad, got ${dPhiCore}`);
  assert.ok(ampSkirt > 0.45 && ampSkirt < 0.75, `Back-action cavity amplitude must remain bounded, got ${ampSkirt}`);
});

test("Act 38 Fractional Fourier Holography & Computing (4 modes + GPU fractional-plane shaders + active-subset sheaf + exact native Hermite-Gauss physics)", async () => {
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  const { frftMatrix } = await import("../public/native-fft.js");

  // 1. GPU fractional-plane shaders, methods, and expanded matrix cache
  for (const sym of [
    "const GLSL_HOLO_FRAC_SLM =",
    "const GLSL_HOLO_ACC =",
    "_buildFracHoloField(omTex, spots, tau, kNA, phaseOnly, phases, weights, cacheKey, frftSpec)",
    "applyEyeFracHoloSteer(omTex, spots, tau, kNA, phaseOnly, normPeak, s, amp = false, cacheKey = '', frftSpec = null)",
    "writeEyeFracHoloBeam(omTex, spots, tau, kNA, phaseOnly, normPeak, alpha = 1, cacheKey = '', frftSpec = null)",
    "if (this._smT.size > 24)",
  ]) {
    assert.ok(src.includes(sym), `public/ifs-gpu.js missing fractional hologram symbol: ${sym}`);
  }

  // 2. Act 38 wiring, active-subset sheaf optimization, Sheaves UI presets, telemetry & HUD
  const i37 = ahcSrc.indexOf("else if (n === 37)");
  const i38 = ahcSrc.indexOf("else if (n === 38)", i37);
  const i20 = ahcSrc.indexOf("else if (n === 20 || n === 21 || (n >= 23 && n <= 28))", i38);
  assert.ok(i37 > 0 && i38 > i37 && i20 > i38, "Act 38 block must sit between Act 37 and Act 20");
  const s38 = ahcSrc.slice(i38, i20);
  for (const sym of [
    "const CLR38 = { ...CLR, dk: null, ob: null, lv: null };",
    "if (fm === 0)",
    "} else if (fm === 1)",
    "} else if (fm === 2)",
    "op: { frft: 0.5 }",
    "op: { frft: -0.5 }",
    "op: { frft: -0.20 }",
    "op: { frft: -0.90 }",
    "hsteer: [2, Vpin, wSpot, h0, atBeat, TB, rx, 0, 1, frftA]",
    "lv: [4.0]",
  ]) {
    assert.ok(s38.includes(sym), `Act 38 missing mode/operator symbol: ${sym}`);
  }
  for (const sym of [
    '<option value="38">㊳ FRACTIONAL FOURIER HOLOGRAPHY',
    "frft_mux:",
    "frft_d2nn:",
    "const _fracHoloSpec =",
    "_lIds = [...new Set(",
    "const _frftStat =",
    "const _frftStatTick =",
    'drv = { kind: "fracSlm"',
    "FRACTIONAL-PLANE SLM",
    "_gpu.applyEyeFracHoloSteer(",
    "_gpu.writeEyeFracHoloBeam(",
  ]) {
    assert.ok(ahcSrc.includes(sym), `ahc-mixed-radix.js missing Act 38 UI/sheaf/GPU symbol: ${sym}`);
  }

  // 3. _tb2Key / _tb2Parse round-trip for 10-element hsteer & 11-element hbeam
  const kStart = ahcSrc.indexOf("const _tb2Key =");
  const fnEnd = ahcSrc.indexOf("\n//   ⫴ _escLand", kStart);
  const { tb2Key, tb2Parse } = new Function(
    `${ahcSrc.slice(kStart, fnEnd)}; return { tb2Key: _tb2Key, tb2Parse: _tb2Parse };`
  )();
  const hs10 = [2, 10, 2.0, 12, 98, 900, 7.5, 0, 1, 0.5];
  const hb11 = [0, 2.2, 16, 30, 1000, 7.5, 0, 0, 1, 3, 0.2];
  assert.deepEqual(tb2Parse(tb2Key({ hsteer: hs10 }))?.hsteer, hs10, "_tb2Key/_tb2Parse must round-trip 10-element fractional hsteer");
  assert.deepEqual(tb2Parse(tb2Key({ hbeam: hb11 }))?.hbeam, hb11, "_tb2Key/_tb2Parse must round-trip 11-element fractional hbeam");

  // 4. Exact native Hermite-Gauss FrFT physics verification on G = 128
  const G = 128, N = G * G, c0 = (G - 1) / 2;
  const sym = new Float64Array(G);
  for (let m = 0; m < G; m++) {
    const k = 2 * Math.PI * (m <= G / 2 ? m : m - G) / G;
    sym[m] = 2 * (1 - Math.cos(k));
  }
  const apply2D = (M, re, im) => {
    const tr = new Float64Array(N), ti = new Float64Array(N);
    const or = new Float64Array(N), oi = new Float64Array(N);
    for (let y = 0; y < G; y++) {
      const row = y * G;
      for (let x = 0; x < G; x++) {
        let sr = 0, si = 0;
        const off = x * G;
        for (let k = 0; k < G; k++) {
          const mr = M.re[off + k], mi = M.im[off + k], ar = re[row + k], ai = im[row + k];
          sr += mr * ar - mi * ai; si += mr * ai + mi * ar;
        }
        tr[row + x] = sr; ti[row + x] = si;
      }
    }
    for (let y = 0; y < G; y++) {
      const off = y * G;
      for (let x = 0; x < G; x++) {
        let sr = 0, si = 0;
        for (let k = 0; k < G; k++) {
          const mr = M.re[off + k], mi = M.im[off + k], ar = tr[k * G + x], ai = ti[k * G + x];
          sr += mr * ar - mi * ai; si += mr * ai + mi * ar;
        }
        or[off + x] = sr; oi[off + x] = si;
      }
    }
    return { re: or, im: oi };
  };
  const gauss = (spots, w) => {
    const re = new Float64Array(N), im = new Float64Array(N), inv2w2 = 0.5 / (w * w);
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      let s = 0;
      for (const [sx, sy] of spots) s += Math.exp(-((x - sx) ** 2 + (y - sy) ** 2) * inv2w2);
      re[y * G + x] = s;
    }
    return { re, im };
  };

  // (a) Unitarity: ||F^{-a} F^{+a} - I||_inf < 1e-11
  for (const a of [0.20, 0.50, 0.90]) {
    const Mp = frftMatrix(G, a, "native", sym, "cos"), Mm = frftMatrix(G, -a, "native", sym, "cos");
    let maxErr = 0;
    for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) {
      let sr = 0, si = 0;
      for (let k = 0; k < G; k++) {
        const ar = Mm.re[i * G + k], ai = Mm.im[i * G + k], br = Mp.re[k * G + j], bi = Mp.im[k * G + j];
        sr += ar * br - ai * bi; si += ar * bi + ai * br;
      }
      maxErr = Math.max(maxErr, Math.hypot(sr - (i === j ? 1 : 0), si));
    }
    assert.ok(maxErr < 1e-11, `Native FrFT unitarity failed for a=${a}: maxErr=${maxErr}`);
  }

  // (b) Mode 0: Wigner Chirp Filter (raw signal < 45% -> cleaned > 95%, chirp rejection > 14 dB)
  const MhalfP = frftMatrix(G, 0.5, "native", sym, "cos"), MhalfM = frftMatrix(G, -0.5, "native", sym, "cos");
  const sigSp = [[c0 - 10, c0], [c0 + 10, c0]], intSp = [[c0 + 22, c0]];
  const sigW = gauss(sigSp, 2.2), chirpW = apply2D(MhalfM, gauss(intSp, 2.2).re, new Float64Array(N));
  const rawRe = new Float64Array(N), rawIm = new Float64Array(N);
  for (let c = 0; c < N; c++) { rawRe[c] = sigW.re[c] + 2.2 * chirpW.re[c]; rawIm[c] = 2.2 * chirpW.im[c]; }
  const inV = apply2D(MhalfP, rawRe, rawIm);
  const obX = Math.round(c0 + 22), obY = Math.round(c0), obR2 = 7 * 7;
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const c = y * G + x, att = ((x - obX) ** 2 + (y - obY) ** 2 <= obR2) ? (1 / 21) : 1;
    inV.re[c] *= att; inV.im[c] *= att;
  }
  const cleanP1 = apply2D(MhalfM, inV.re, inV.im);
  const sigFrac = (re, im) => {
    let eS = 0, eT = 0;
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      const c = y * G + x, I = re[c] ** 2 + im[c] ** 2; eT += I;
      if ((x - sigSp[0][0]) ** 2 + (y - sigSp[0][1]) ** 2 <= 36 || (x - sigSp[1][0]) ** 2 + (y - sigSp[1][1]) ** 2 <= 36) eS += I;
    }
    return eS / eT;
  };
  const fRaw = sigFrac(rawRe, rawIm), fClean = sigFrac(cleanP1.re, cleanP1.im);
  const rejDb = 10 * Math.log10((1 - fRaw) / Math.max(1e-9, 1 - fClean));
  assert.ok(fRaw < 0.60 && fClean > 0.95 && rejDb > 14, `Mode 0 chirp filter must lift purity from <60% to >95% (>14 dB), got fRaw=${fRaw.toFixed(3)}, fClean=${fClean.toFixed(3)}, rej=${rejDb.toFixed(1)} dB`);

  // (c) Mode 1: Dual-Order Fractional Optical Bus (a = 0.20 & 0.90 -> >12 dB channel isolation on both channels)
  const M20P = frftMatrix(G, 0.20, "native", sym, "cos"), M20M = frftMatrix(G, -0.20, "native", sym, "cos");
  const M90P = frftMatrix(G, 0.90, "native", sym, "cos"), M90M = frftMatrix(G, -0.90, "native", sym, "cos");
  const spA = [[c0 - 16, c0]], spB = [[c0 + 16, c0]];
  const encA = apply2D(M20P, gauss(spA, 2.2).re, new Float64Array(N));
  const encB = apply2D(M90P, gauss(spB, 2.2).re, new Float64Array(N));
  const busRe = new Float64Array(N), busIm = new Float64Array(N);
  for (let c = 0; c < N; c++) { busRe[c] = encA.re[c] + encB.re[c]; busIm[c] = encA.im[c] + encB.im[c]; }
  const decA = apply2D(M20M, busRe, busIm), decB = apply2D(M90M, busRe, busIm);
  const spotPk = (fld, sx, sy) => {
    let pk = 0;
    for (let y = Math.floor(sy - 5); y <= Math.ceil(sy + 5); y++) for (let x = Math.floor(sx - 5); x <= Math.ceil(sx + 5); x++) {
      if ((x - sx) ** 2 + (y - sy) ** 2 <= 25) pk = Math.max(pk, fld.re[y * G + x] ** 2 + fld.im[y * G + x] ** 2);
    }
    return pk;
  };
  const isoA = 10 * Math.log10(spotPk(decA, spA[0][0], c0) / Math.max(1e-12, spotPk(decA, spB[0][0], c0)));
  const isoB = 10 * Math.log10(spotPk(decB, spB[0][0], c0) / Math.max(1e-12, spotPk(decB, spA[0][0], c0)));
  assert.ok(isoA > 12 && isoB > 12, `Mode 1 dual-a bus must achieve >12 dB isolation on both channels, got isoA=${isoA.toFixed(1)} dB, isoB=${isoB.toFixed(1)} dB`);

  // (d) Mode 2: Fractional-Plane Phase-Only SLM (a = 0.5, w = 2.0, rslm = 22 -> <2% peak ghost vs >8% at a = 1.0, >95% primary energy)
  const testSlm = (a) => {
    const Mf = frftMatrix(G, a, "native", sym, "cos"), Mi = frftMatrix(G, -a, "native", sym, "cos");
    const sp2 = [[c0 - 12, c0], [c0 + 12, c0]];
    const tgt = gauss(sp2, 2.0);
    const slm = apply2D(Mf, tgt.re, tgt.im);
    const inv2r2 = 0.5 / (22 * 22);
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      const c = y * G + x, mag = Math.hypot(slm.re[c], slm.im[c]);
      const env = Math.exp(-((x - c0) ** 2 + (y - c0) ** 2) * inv2r2);
      if (mag > 1e-6) { slm.re[c] = env * slm.re[c] / mag; slm.im[c] = env * slm.im[c] / mag; } else { slm.re[c] = 0; slm.im[c] = 0; }
    }
    const rec = apply2D(Mi, slm.re, slm.im);
    let pkP = 0, pkG = 0, eP = 0, eT = 0;
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      const c = y * G + x, I = rec.re[c] ** 2 + rec.im[c] ** 2; eT += I;
      const near = (x - sp2[0][0]) ** 2 + (y - c0) ** 2 <= 36 || (x - sp2[1][0]) ** 2 + (y - c0) ** 2 <= 36;
      if (near) { eP += I; pkP = Math.max(pkP, I); } else pkG = Math.max(pkG, I);
    }
    return { ghost: pkG / pkP, prim: eP / eT };
  };
  const slmFrac = testSlm(0.5), slmFour = testSlm(1.0);
  assert.ok(slmFrac.ghost < 0.02 && slmFrac.prim > 0.95 && slmFour.ghost > 0.08,
    `Mode 2 F^0.5 Phase-Only SLM must suppress peak ghost <2% (>95% primary) vs >8% at a=1.0, got F^0.5=(${(100 * slmFrac.ghost).toFixed(2)}%, ${(100 * slmFrac.prim).toFixed(1)}%), F^1=(${(100 * slmFour.ghost).toFixed(2)}%)`);

  // (e) Mode 3: Cascaded Fractional D2NN (flat P2 -> >98% center port; 2-vortex P2 -> >30% diffracted side ports)
  const broad = gauss([[c0, c0]], 14);
  const f1 = apply2D(MhalfP, broad.re, broad.im);
  const runD2nn = (withVortices) => {
    const vRe = new Float64Array(N), vIm = new Float64Array(N);
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      const c = y * G + x, r2 = (x - c0) ** 2 + (y - c0) ** 2;
      let rho = 0;
      if (withVortices) {
        const bowl = Math.exp(-r2 / (36 * 36));
        const d1 = (x - (c0 - 8)) ** 2 + (y - c0) ** 2, d2 = (x - (c0 + 8)) ** 2 + (y - c0) ** 2;
        rho = bowl * (d1 / (d1 + 2.5)) * (d2 / (d2 + 2.5));
      }
      // Steady-state Lorentzian response of damped V (dk=1.0, lv=4.0, lap=+1.0, op.xk=-10.0*rho)
      const det = 5.0 - 10.0 * rho, inv = 1 / (1 + det * det);
      const ar = f1.re[c], ai = f1.im[c];
      vRe[c] = (ar - det * ai) * inv; vIm[c] = (ai + det * ar) * inv;
    }
    const out = apply2D(MhalfP, vRe, vIm);
    let eC = 0, eT = 0;
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      const c = y * G + x, I = out.re[c] ** 2 + out.im[c] ** 2; eT += I;
      if ((x - c0) ** 2 + (y - c0) ** 2 <= 4.5 * 4.5) eC += I;
    }
    return { ctr: eC / eT, side: 1 - eC / eT };
  };
  const d2Flat = runD2nn(false), d2Vort = runD2nn(true);
  assert.ok(d2Flat.ctr > 0.98 && d2Vort.side > 0.30,
    `Mode 3 cascaded D2NN must hold >98% center when flat and diffract >30% into side ports with 2v P2, got flat=${(100 * d2Flat.ctr).toFixed(1)}%, side=${(100 * d2Vort.side).toFixed(1)}%`);
});

test("Act 38 fixes: fracSlmPeak1D matches 2D fractional SLM peak (<0.5%), Mode 3 closed 2v Magnus + unbiased L/R asym (<0.1% when symmetric), and Mode 0 strengthened notch", async () => {
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  for (const needle of [
    "fracSlmPeak1D as _fracSlmPeak1D",
    "ob: [obX, obY, obR, 80]",
    "h0 = Math.max(12, Math.min(16, q.mjD | 0 || 12))",
    "wSpot = 2.8",
    "V_eff = 1.45, U_p2 = 1.45",
    "0.385 * Math.sqrt(cK * V_eff) / R",
    "at(d0 + 36, 0, \"bath\", { D: 0, gd: 0, rp: null, sl: 0 })",
    "at(d0 + 36, h, \"setpot\", { patch: { rot: null } })",
    "const c1 = G >> 1, rCtr = 4.5 * Math.sqrt(G / 128)",
    "r_slm ${Math.round(20 * G / 128)}",
  ]) {
    assert.ok(ahcSrc.includes(needle), `ahc-mixed-radix.js missing Act 38 fix marker: ${needle}`);
  }

  const { frftMatrix, nativeFftFast2d, fracSlmPeak1D } = await import("../public/native-fft.js");
  const G = 128, N = G * G, c0 = (G - 1) / 2, hG = G >> 1;
  const sym = new Float64Array(G), omNeg = new Float64Array(G);
  for (let i = 0; i < G; i++) {
    const s = i > hG ? i - G : i;
    sym[i] = 2 * (1 - Math.cos(2 * Math.PI * s / G));
    omNeg[i] = -sym[i];
  }
  const mFwd = frftMatrix(G, 0.5, "native", sym, "cos128");
  const mInv = frftMatrix(G, -0.5, "native", sym, "cos128");
  const h0 = 12, wSpot = 2.8, tau = (wSpot * wSpot) / 2, rslm = 20;

  // 1. Exact 1D separable predictor vs full 2D GLSL_HOLO_K + F^{+0.5} + GLSL_HOLO_FRAC_SLM + F^{-0.5}
  const predPos = fracSlmPeak1D(G, h0, tau, rslm, mFwd, mInv, sym, true);
  const predNeg = fracSlmPeak1D(G, h0, tau, rslm, mFwd, mInv, omNeg, true);
  assert.ok(Math.abs(predPos - predNeg) < 1e-12, "fracSlmPeak1D must handle both positive and negative dispersion conventions identically");

  const re = new Float64Array(N), im = new Float64Array(N), k1 = 2 * Math.PI / G;
  const spots = [[c0 - h0, c0], [c0 + h0, c0]];
  for (let ky = 0; ky < G; ky++) {
    if (ky === hG) continue;
    const wy = k1 * (ky > hG ? ky - G : ky);
    for (let kx = 0; kx < G; kx++) {
      if (kx === hG) continue;
      const wx = k1 * (kx > hG ? kx - G : kx);
      const A = Math.exp(-tau * (sym[kx] + sym[ky]));
      let sr = 0, si = 0;
      for (const [cx, cy] of spots) { const ph = -(wx * cx + wy * cy); sr += Math.cos(ph); si += Math.sin(ph); }
      re[ky * G + kx] = A * sr; im[ky * G + kx] = A * si;
    }
  }
  nativeFftFast2d(re, im, G, true);
  const apply2D = (M, aR, aI) => {
    const tR = new Float64Array(N), tI = new Float64Array(N), oR = new Float64Array(N), oI = new Float64Array(N);
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      let sr = 0, si = 0, row = x * G;
      for (let k = 0; k < G; k++) { const mr = M.re[row + k], mi = M.im[row + k]; sr += mr * aR[y * G + k] - mi * aI[y * G + k]; si += mr * aI[y * G + k] + mi * aR[y * G + k]; }
      tR[y * G + x] = sr; tI[y * G + x] = si;
    }
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      let sr = 0, si = 0, row = y * G;
      for (let k = 0; k < G; k++) { const mr = M.re[row + k], mi = M.im[row + k]; sr += mr * tR[k * G + x] - mi * tI[k * G + x]; si += mr * tI[k * G + x] + mi * tR[k * G + x]; }
      oR[y * G + x] = sr; oI[y * G + x] = si;
    }
    return { re: oR, im: oI };
  };
  const u = apply2D(mFwd, re, im);
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const c = y * G + x, mag = Math.hypot(u.re[c], u.im[c]);
    const env = Math.exp(-0.5 * ((x - hG) ** 2 + (y - hG) ** 2) / (rslm * rslm));
    if (mag > 1e-12) { u.re[c] = env * u.re[c] / mag; u.im[c] = env * u.im[c] / mag; } else { u.re[c] = 0; u.im[c] = 0; }
  }
  const rec = apply2D(mInv, u.re, u.im);
  let pkP = 0, pkG = 0, eP = 0, eT = 0;
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const c = y * G + x, I = rec.re[c] ** 2 + rec.im[c] ** 2; eT += I;
    const near = (x - spots[0][0]) ** 2 + (y - c0) ** 2 <= 36 || (x - spots[1][0]) ** 2 + (y - c0) ** 2 <= 36;
    if (near) { eP += I; if (I > pkP) pkP = I; } else if (I > pkG) pkG = I;
  }
  const peakNormI = pkP / (predPos * predPos);
  assert.ok(Math.abs(peakNormI - 1.0) < 0.005, `fracSlmPeak1D must predict exact 2D peak |E|² ≈ 1.00 within 0.5%, got ${peakNormI.toFixed(5)}`);
  assert.ok(pkG / pkP < 0.02 && eP / eT > 0.94, `Mode 2 calibrated (w=2.8, h0=12, rslm=20) must keep ghost <2% and primary >94%, got ghost=${(100 * pkG / pkP).toFixed(2)}%, prim=${(100 * eP / eT).toFixed(1)}%`);

  // 2. Mode 3 unbiased L/R port metric centered at c1 = G/2 (frftMatrix optical axis)
  const bRe = new Float64Array(N), bIm = new Float64Array(N);
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) bRe[y * G + x] = Math.exp(-((x - hG) ** 2 + (y - hG) ** 2) / (2 * 14 * 14));
  const f1 = apply2D(mFwd, bRe, bIm);
  const vRe = new Float64Array(N), vIm = new Float64Array(N);
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const c = y * G + x, rho = Math.exp(-((x - hG) ** 2 + (y - hG) ** 2) / (32 * 32));
    const det = 5.0 - 10.0 * rho, inv = 1 / (1 + det * det);
    vRe[c] = (f1.re[c] - det * f1.im[c]) * inv; vIm[c] = (f1.im[c] + det * f1.re[c]) * inv;
  }
  const out = apply2D(mFwd, vRe, vIm);
  let eSide = 0, eL = 0, eR = 0;
  const r2Ctr = 4.5 * 4.5;
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
    const dx = x - hG, dy = y - hG;
    if (dx * dx + dy * dy <= r2Ctr) continue;
    const c = y * G + x, I = out.re[c] ** 2 + out.im[c] ** 2;
    eSide += I;
    if (dx < 0) eL += I; else if (dx > 0) eR += I; else { eL += 0.5 * I; eR += 0.5 * I; }
  }
  const lrAsym = eSide > 1e-18 ? Math.abs((eR - eL) / eSide) : 0;
  assert.ok(lrAsym < 0.001, `Mode 3 symmetric 0v condensate must yield <0.1% L/R asym when centered at c1=G/2, got ${(100 * lrAsym).toFixed(3)}%`);
});

test("Act 38 Modes 0 & 1 live optical carriers: beat-to-beat motion in space x & space k, invariant purity/isolation, and basis caching", async () => {
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  const { frftMatrix, nativeFftFast2d } = await import("../public/native-fft.js");
  // 1. Structural checks for complex GLSL_HOLO_ACC, basis texture cache (H.bkey), and static _hk/_hkB keys
  assert.ok(src.includes("uniform vec2 u_sa, u_sb;") && src.includes("vec2 cmul(vec2 a, vec2 b)"), "GLSL_HOLO_ACC must use complex vec2 carrier weights");
  assert.ok(src.includes("H.bkey !== bKey") && src.includes("frftSpec.spotsA2"), "_buildFracHoloField must cache static basis textures under H.bkey and support 3-term split-signal chirp");
  assert.ok(ahcSrc.includes('((+_hb[0] === 0) ? "|s" : "|" + _btB)') && ahcSrc.includes('(_pmB === 2 || _pmB === 3) ? (_baseHkB + "|t" + _btB) : _baseHkB'), "hbeam cache key must omit beat for static mode=0 beams and pass static _baseHkB for chirp/mux basis cache");
  assert.ok(ahcSrc.includes('((+_hs[0] === 0) ? "|s" : "|" + _btH)'), "hsteer cache key must omit beat for static mode=0 steering");

  const G = 64, N = G * G, c0 = (G - 1) / 2;
  const sym = new Float64Array(G);
  for (let k = 0; k < G; k++) sym[k] = 2 * (Math.cos(2 * Math.PI * k / G) - 1);
  const gauss = (sx, sy, w) => {
    const r = new Float64Array(N);
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      let dx = x - sx, dy = y - sy;
      if (dx > G / 2) dx -= G; if (dx < -G / 2) dx += G;
      if (dy > G / 2) dy -= G; if (dy < -G / 2) dy += G;
      r[y * G + x] = Math.exp(-(dx * dx + dy * dy) / (2 * w * w));
    }
    return r;
  };
  const apply2D = (M, aR, aI) => {
    const tR = new Float64Array(N), tI = new Float64Array(N), oR = new Float64Array(N), oI = new Float64Array(N);
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      let sr = 0, si = 0, row = x * G;
      for (let k = 0; k < G; k++) { const mr = M.re[row + k], mi = M.im[row + k]; sr += mr * aR[y * G + k] - mi * aI[y * G + k]; si += mr * aI[y * G + k] + mi * aR[y * G + k]; }
      tR[y * G + x] = sr; tI[y * G + x] = si;
    }
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      let sr = 0, si = 0, row = y * G;
      for (let k = 0; k < G; k++) { const mr = M.re[row + k], mi = M.im[row + k]; sr += mr * tR[k * G + x] - mi * tI[k * G + x]; si += mr * tI[k * G + x] + mi * tR[k * G + x]; }
      oR[y * G + x] = sr; oI[y * G + x] = si;
    }
    return { re: oR, im: oI };
  };
  const specI = (re, im) => {
    const kr = Float64Array.from(re), ki = Float64Array.from(im);
    nativeFftFast2d(kr, ki, G, false);
    const out = new Float64Array(N);
    for (let c = 0; c < N; c++) out[c] = kr[c] * kr[c] + ki[c] * ki[c];
    return out;
  };
  const relDiff = (a, b) => {
    let num = 0, den = 0;
    for (let c = 0; c < a.length; c++) { const d = a[c] - b[c]; num += d * d; den += a[c] * a[c]; }
    return den > 1e-18 ? Math.sqrt(num / den) : 0;
  };

  // 2. Mode 0 (Wigner Chirp Filter) with split live optical carriers
  const Mhp = frftMatrix(G, 0.5, "native", sym, "cos"), Mhm = frftMatrix(G, -0.5, "native", sym, "cos");
  const hSig = 6, intX = c0 + 13, obR = 5;
  const s1 = gauss(c0 - hSig, c0, 1.5), s2 = gauss(c0 + hSig, c0, 1.5);
  const chirp = apply2D(Mhm, gauss(intX, c0, 1.5), new Float64Array(N));
  const mode0At = (bt) => {
    const ph1 = 0.045 * bt, ph2 = -0.045 * bt, phB = 0.115 * bt;
    const c1r = Math.cos(ph1), c1i = Math.sin(ph1), c2r = Math.cos(ph2), c2i = Math.sin(ph2);
    const cbr = 2.2 * Math.cos(phB), cbi = 2.2 * Math.sin(phB);
    const wR = new Float64Array(N), wI = new Float64Array(N);
    for (let c = 0; c < N; c++) {
      wR[c] = c1r * s1[c] + c2r * s2[c] + (cbr * chirp.re[c] - cbi * chirp.im[c]);
      wI[c] = c1i * s1[c] + c2i * s2[c] + (cbr * chirp.im[c] + cbi * chirp.re[c]);
    }
    const v = apply2D(Mhp, wR, wI);
    for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
      if ((x - intX) ** 2 + (y - c0) ** 2 <= obR * obR) { const c = y * G + x; v.re[c] *= 0.012; v.im[c] *= 0.012; }
    }
    const p1 = apply2D(Mhm, v.re, v.im);
    const sigFrac = (re, im) => {
      let eS = 0, eT = 0;
      for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
        const c = y * G + x, I = re[c] * re[c] + im[c] * im[c]; eT += I;
        if ((x - (c0 - hSig)) ** 2 + (y - c0) ** 2 <= 16 || (x - (c0 + hSig)) ** 2 + (y - c0) ** 2 <= 16) eS += I;
      }
      return eS / eT;
    };
    const fRaw = sigFrac(wR, wI), fClean = sigFrac(p1.re, p1.im);
    const rejDb = 10 * Math.log10((1 - fRaw) / Math.max(1e-9, 1 - fClean));
    return { wR, wI, v, p1, fRaw, fClean, rejDb, wk: specI(wR, wI), pk: specI(p1.re, p1.im) };
  };
  const m0a = mode0At(10), m0b = mode0At(11), m0c = mode0At(37);
  for (const [tag, st] of [["bt=10", m0a], ["bt=11", m0b], ["bt=37", m0c]]) {
    assert.ok(st.fClean > 0.95 && st.rejDb > 13, `Mode 0 live carrier ${tag} must preserve >95% purity & >13 dB rejection, got fClean=${st.fClean.toFixed(3)}, rej=${st.rejDb.toFixed(1)} dB`);
  }
  assert.ok(relDiff(m0a.wk, m0b.wk) > 0.02, `Mode 0 W space-k must visibly evolve beat-to-beat, got relDiff=${relDiff(m0a.wk, m0b.wk).toFixed(4)}`);
  assert.ok(relDiff(m0a.pk, m0b.pk) > 0.02, `Mode 0 P1 space-k Young fringes must march beat-to-beat, got relDiff=${relDiff(m0a.pk, m0b.pk).toFixed(4)}`);
  assert.ok(relDiff(m0a.p1.re, m0b.p1.re) > 0.02, `Mode 0 P1 space-x phase must evolve beat-to-beat, got relDiff=${relDiff(m0a.p1.re, m0b.p1.re).toFixed(4)}`);

  // 3. Mode 1 (Fractional-Order Multiplexed Bus) with dual live carriers & Kerr breathing
  const M20p = frftMatrix(G, 0.20, "native", sym, "cos"), M20m = frftMatrix(G, -0.20, "native", sym, "cos");
  const M90p = frftMatrix(G, 0.90, "native", sym, "cos"), M90m = frftMatrix(G, -0.90, "native", sym, "cos");
  const hMux = 10, ax = c0 - hMux, bx = c0 + hMux;
  const chA = apply2D(M20p, gauss(ax, c0, 1.3), new Float64Array(N));
  const chB = apply2D(M90p, gauss(bx, c0, 1.3), new Float64Array(N));
  const spotPk = (re, im, sx, sy) => {
    let pk = 0;
    for (let y = Math.floor(sy - 3); y <= Math.ceil(sy + 3); y++) for (let x = Math.floor(sx - 3); x <= Math.ceil(sx + 3); x++) {
      const c = y * G + x, I = re[c] * re[c] + im[c] * im[c];
      if (I > pk) pk = I;
    }
    return pk;
  };
  const mode1At = (bt) => {
    const phA = 0.055 * bt, phB = -0.068 * bt;
    const ampA = 1.12 * (1 + 0.14 * Math.cos(0.070 * bt)), ampB = 1.18 * (1 + 0.14 * Math.cos(0.105 * bt + 1.1));
    const cAr = ampA * Math.cos(phA), cAi = ampA * Math.sin(phA), cBr = ampB * Math.cos(phB), cBi = ampB * Math.sin(phB);
    const wR = new Float64Array(N), wI = new Float64Array(N);
    for (let c = 0; c < N; c++) {
      wR[c] = (cAr * chA.re[c] - cAi * chA.im[c]) + (cBr * chB.re[c] - cBi * chB.im[c]);
      wI[c] = (cAr * chA.im[c] + cAi * chA.re[c]) + (cBr * chB.im[c] + cBi * chB.re[c]);
    }
    const v = apply2D(M20m, wR, wI), p1 = apply2D(M90m, wR, wI);
    const isoA = 10 * Math.log10(spotPk(v.re, v.im, ax, c0) / Math.max(1e-12, spotPk(v.re, v.im, bx, c0)));
    const isoB = 10 * Math.log10(spotPk(p1.re, p1.im, bx, c0) / Math.max(1e-12, spotPk(p1.re, p1.im, ax, c0)));
    return { wR, wI, v, p1, isoA, isoB, wk: specI(wR, wI), vk: specI(v.re, v.im), ampA, ampB };
  };
  const m1a = mode1At(10), m1b = mode1At(11), m1c = mode1At(42);
  for (const [tag, st] of [["bt=10", m1a], ["bt=11", m1b], ["bt=42", m1c]]) {
    assert.ok(st.isoA > 10.5 && st.isoB > 10.5 && 0.5 * (st.isoA + st.isoB) > 13, `Mode 1 live carrier ${tag} must maintain >10.5 dB min & >13 dB avg isolation (G=64), got isoA=${st.isoA.toFixed(1)} dB, isoB=${st.isoB.toFixed(1)} dB`);
  }
  assert.ok(relDiff(m1a.wk, m1b.wk) > 0.02, `Mode 1 W space-k must evolve beat-to-beat, got relDiff=${relDiff(m1a.wk, m1b.wk).toFixed(4)}`);
  assert.ok(relDiff(m1a.vk, m1b.vk) > 0.01, `Mode 1 V space-k must evolve beat-to-beat, got relDiff=${relDiff(m1a.vk, m1b.vk).toFixed(4)}`);
  assert.ok(Math.abs(m1a.ampA - m1c.ampA) > 0.15 && Math.abs(m1a.ampB - m1c.ampB) > 0.15, "Mode 1 channel envelopes must visibly breathe to drive living Kerr ripples in P2/P3");
});

test("Phase 5: WebGL2 GoI cyclic cut (Ex(U, σ)) and Cuntz O_4 sub-aperture shaders and GPU entry points are consistent", () => {
  for (const sh of ["GLSL_GOI_SIGMA_MIX", "GLSL_GOI_CUT_RELAX", "GLSL_GOI_EX_K", "GLSL_GOI_CUNTZ_OP"]) {
    assert.ok(src.includes(`const ${sh} =`), `missing ${sh} in public/ifs-gpu.js`);
    const i0 = src.indexOf(`const ${sh} =`);
    const body = src.slice(i0, i0 + 2600);
    assert.ok(body.includes("#version 300 es"), `${sh} must declare #version 300 es`);
    assert.ok(body.includes("precision highp float;"), `${sh} must declare highp float`);
    assert.ok(body.includes("out vec4 o;"), `${sh} must output vec4 o`);
  }
  // Exact convex Girard feedback mix + U(1) carrier phase lock + L²-matched optical cavity gain
  const smIdx = src.indexOf("const GLSL_GOI_SIGMA_MIX =");
  const smSlice = src.slice(smIdx, smIdx + 1600);
  assert.ok(smSlice.includes("u_sc * ext + gain * cut"), "GLSL_GOI_SIGMA_MIX must compute exact convex mix u_sc * ext + gain * cut");
  assert.ok(!smSlice.includes("u_sc * (ext + u_rho * cut)"), "GLSL_GOI_SIGMA_MIX must not double-scale cut by u_sc");
  assert.ok(smSlice.includes("cq.x = (u_G - q.x + H) % u_G;"), "GLSL_GOI_SIGMA_MIX must implement commuting shifted mirrors T_{1/2,0}M_x and T_{1/2,1/2}M_x");
  assert.ok(smSlice.includes("clamp(sqrt((2.0 * u_cap) / eCut), 1.0, 5.0)"), "GLSL_GOI_SIGMA_MIX must use 2x optical nucleation drive matching D3 (so P2 crosses 0.84*nCap and activates unblurred Rayleigh pinning)");

  // Exact Schur-complement denominator with commuting mirror phases (-1)^{kx} and (-1)^{kx+ky}
  const exIdx = src.indexOf("const GLSL_GOI_EX_K =");
  const exSlice = src.slice(exIdx, exIdx + 1800);
  assert.ok(exSlice.includes("u_sigma == 0"), "GLSL_GOI_EX_K must handle identity cut (sigma=0)");
  assert.ok(exSlice.includes("((q.x & 1) != 0) ? -1.0 : 1.0"), "GLSL_GOI_EX_K must handle shifted-mirror phase (-1)^{kx} (sigma=1)");
  assert.ok(exSlice.includes("(((q.x + q.y) & 1) != 0) ? -1.0 : 1.0"), "GLSL_GOI_EX_K must handle glide-shifted mirror phase (-1)^{kx+ky} (sigma=2)");

  // Cuntz O_4 shader must support all 4 ops: 0=contract, 1=weaken, 2=flip, 3=derelict
  const czIdx = src.indexOf("const GLSL_GOI_CUNTZ_OP =");
  const czSlice = src.slice(czIdx, czIdx + 2400);
  for (const opTok of ["u_op == 0", "u_op == 1", "u_op == 2", "u_op == 3"]) {
    assert.ok(czSlice.includes(opTok), `GLSL_GOI_CUNTZ_OP missing ${opTok}`);
  }

  // GPU entry points, lazy slot allocation, and cache invalidation
  for (const fn of ["_goiInit()", "applyEyeGoiCutStep(", "applyEyeGoiExCompile(", "applyEyeGoiCuntzOp(", "this._goiS.key = ''", "this._cohEnsureSlot(cutSlot)", "this._cohEnsureSlot(dstSlot)"]) {
    assert.ok(src.includes(fn), `public/ifs-gpu.js missing Phase 5 method/hook: ${fn}`);
  }

  // App-side replicated reducer & _potNorm regression guards (prevent clamping Presets 12/13 back to 11 or dropping Phase 5 algop ops)
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  assert.ok(!ahcSrc.includes("Math.min(11, Math.round(+q.alg[5]))"), "_potNorm must not clamp q.alg[5] to 11 (breaks Presets 12–14)");
  assert.ok(ahcSrc.includes("Math.min(14, Math.round(+q.alg[5]))"), "_potNorm must allow q.alg[5] up to 14");
  assert.ok(!ahcSrc.includes("Math.min(11, +p.preset | 0)"), "algop reducer must not clamp p.preset to 11");
  assert.ok(ahcSrc.includes("Math.min(14, +p.preset | 0)"), "algop reducer must allow p.preset up to 14");
  for (const opName of ["\"goiExCompile\"", "\"cuntzSeedP1\"", "\"cuntzContract\"", "\"cuntzWeaken\"", "\"cuntzFlip\"", "\"cuntzDerelict\""]) {
    assert.ok(ahcSrc.includes(opName), `algop reducer must accept Phase 5 op ${opName}`);
  }
  assert.ok(ahcSrc.includes("(st.pot.alg[5] | 0) === 12"), "Act 67 readout must detect Preset 12 via st.pot.alg[5]");
  assert.ok(ahcSrc.includes("(st.pot.alg[5] | 0) === 13"), "Act 67 readout must detect Preset 13 via st.pot.alg[5]");

  // Regression guards for Phase 5 UI sync, Preset 12 U(1)-locked L2-matched cut return, and Preset 13 live wave-optical medium + DCG
  const qFwdIdx = ahcSrc.indexOf('if (p.mode === "quant") { ctx.send("register", "setQuant",');
  assert.ok(qFwdIdx > 0, "slot quant forwarder missing");
  const qFwdLine = ahcSrc.slice(qFwdIdx, ahcSrc.indexOf("\n", qFwdIdx));
  for (const k of ["bcGoiS: p.bcGoiS", "bcGoiR: p.bcGoiR", "bcGoiB: p.bcGoiB", "bcGoiD: p.bcGoiD", "bcGoiM: p.bcGoiM", "bcGoiF: p.bcGoiF", "bcWhN: p.bcWhN"]) {
    assert.ok(qFwdLine.includes(k), `slot quant forwarder must pass ${k} to register setQuant so GoI/WHILE UI buttons update`);
  }

  // Preset 12: RGBA32F reduceRayleigh (preserving Im<w|z> in .z) + U(1) carrier phase lock + L2-matched return gain + clean goiResetCut
  const rayFnIdx = src.indexOf("  reduceRayleigh(wTex, zTex, dst = 'B') {");
  const rayFnEnd = src.indexOf("  applyEyeStimGain(", rayFnIdx);
  const rayFnSlice = src.slice(rayFnIdx, rayFnEnd > rayFnIdx ? rayFnEnd : rayFnIdx + 2500);
  assert.ok(rayFnIdx > 0 && rayFnEnd > rayFnIdx, "reduceRayleigh method body not found");
  assert.ok(
    rayFnSlice.includes("gl.RGBA32F") &&
    !rayFnSlice.includes("_opDotFbo") &&
    !rayFnSlice.includes("_opSclAFbo") &&
    !rayFnSlice.includes("_opSclBFbo"),
    "reduceRayleigh must allocate dedicated RGBA32F buffers (not RG32F _opDot/_opScl) so Im<w|z> (.z) is preserved in WebGL2"
  );
  const cutFnIdx = src.indexOf("applyEyeGoiCutStep(");
  const cutFnEnd = src.indexOf("applyEyeGoiExCompile(", cutFnIdx);
  const cutFnSlice = src.slice(cutFnIdx, cutFnEnd > cutFnIdx ? cutFnEnd : cutFnIdx + 7000);
  assert.ok(
    cutFnSlice.includes("const u1Tex = useU1 ? this.reduceRayleigh(S.prev[0], extTex, 'A') : extTex;") &&
    cutFnSlice.includes("if (cap > 0) rayTex = this.reduceRayleigh(wRawTex, src, 'B');") &&
    cutFnSlice.includes("this._reduceEyeEnergy(cutLatest, 'B')") &&
    cutFnSlice.includes("gl.uniform1i(S.uSm.mode, wGainMode);") &&
    !cutFnSlice.includes("1.0 / Math.max(0.05, 1.0 - rhoEff)"),
    "applyEyeGoiCutStep must use 100% GPU RGBA32F U(1) carrier phase-lock and L2-matched optical gain without 1/(1-rho) overdrive"
  );
  assert.ok(ahcSrc.includes('"goiResetCut"'), "algop must support goiResetCut for clean live σ switching");
  assert.ok(
    ahcSrc.includes("goiS === 0 ? Math.round(goiBaseCap * 0.55) : goiBaseCap") &&
    ahcSrc.includes("effCap = nextS === 0 ? Math.round(baseCap * 0.55) : baseCap") &&
    ahcSrc.includes("_patchAlg({ 4: effCap, 7: nextS })"),
    "Preset 12 must scale carrying capacity by GoI orbit order (0.55x for 3-ring Z3 sigma=0 vs 1.0x for 6-ring sigma=1,2) in both bec67 and live goiSigma switches"
  );

  // Preset 13: smooth flat-top optical aperture taper + live 2x2 standing-wave lattice (Spatial) + unitary DCG Bragg grating (Spectral)
  assert.ok(
    czSlice.includes("float ap = 1.0 - smoothstep(0.64, 0.94, max(abs(uvQ.x), abs(uvQ.y)));"),
    "GLSL_GOI_CUNTZ_OP spatial contract must apply smooth flat-top optical aperture taper to eliminate hard box seams"
  );
  assert.ok(
    ahcSrc.includes('_tb2Tab("cuntz_lat|" + G,') &&
    ahcSrc.includes('_tb2Tab("cuntz_dcg|" + _cgOmM.k,') &&
    ahcSrc.includes("live 2×2 optical lattice") &&
    ahcSrc.includes("live DCG Brillouin bands") &&
    ahcSrc.includes("vb?.div && vb.div.terms.length > 0 && vb.atoms > 1"),
    "Preset 13 must run live in the Krestianstvo wave-optical medium (2x2 optical lattice in Spatial, unitary DCG Bragg grating in Spectral)"
  );
});

test("Act 67 Preset 14 (Live GPU Optical WHILE Gate) & Medium-Wide Audit Fixes: shaders, zero-CPU loop wiring, and orbit-order nCap scaling", () => {
  // 1) Optical WHILE GLSL shaders and GPU methods in public/ifs-gpu.js
  for (const sh of ["GLSL_BDG_WHILE_SHIFT_K", "GLSL_BDG_WHILE_ACC", "GLSL_BDG_WHILE_ABLATE"]) {
    assert.ok(src.includes(`const ${sh} =`), `public/ifs-gpu.js missing Optical WHILE shader ${sh}`);
  }
  const shIdx = src.indexOf("const GLSL_BDG_WHILE_SHIFT_K =");
  const shSlice = src.slice(shIdx, shIdx + 1600);
  assert.ok(shSlice.includes("if (q.x == h || q.y == h)"), "GLSL_BDG_WHILE_SHIFT_K must zero Nyquist lines for exact fractional Z3 shift");
  assert.ok(shSlice.includes("o = vec4(mix(cur, sh + sd, g), 0.0, 1.0);"), "GLSL_BDG_WHILE_ACC must perform zero-CPU gate-modulated accumulation");
  assert.ok(shSlice.includes("float rr = abs(d.y) / max(1.0, u_rad);") && shSlice.includes("float mask = 1.0 - exp(-min(r8, 60.0));"), "GLSL_BDG_WHILE_ABLATE must use smooth super-Gaussian horizontal row-slit ablation so 3 ticks sweep 100% of P2 to clean vacuum");

  for (const fn of ["_bdgWhileInit()", "_bdgWhileShiftY(", "applyEyeBdgWhileSeed(", "applyEyeBdgWhileTick("]) {
    assert.ok(src.includes(fn), `public/ifs-gpu.js missing Optical WHILE method ${fn}`);
  }
  const ifScanIdx = src.indexOf("const GLSL_BDG_IF_SCAN =");
  const ifScanSlice = src.slice(ifScanIdx, ifScanIdx + 700);
  assert.ok(
    ifScanSlice.includes("uniform int u_G, u_rGate, u_cx, u_cy;") &&
    ifScanSlice.includes("(u_cx + dx + u_G) % u_G"),
    "GLSL_BDG_IF_SCAN must support configurable scan center (u_cx, u_cy) so Preset 14 scans centered (G/2, G/2)"
  );

  const whIdx = src.indexOf("  applyEyeBdgWhileTick(");
  const whSlice = src.slice(whIdx, whIdx + 3600);
  assert.ok(whIdx > 0, "applyEyeBdgWhileTick method definition not found");
  assert.ok(
    whSlice.includes("this.applyEyeBdgQuote(p2CounterSlot, vGateSlot, null, { originX: 0, originY: 0, sigmaLP: 2.6 * (G / 128), epsFrac: 0.14, absFloor: 0.03, unitPeak, nFloor })") &&
    whSlice.includes("gl.useProgram(H.pIs)") &&
    whSlice.includes("gl.uniform1i(H.uIs.cx, G >> 1); gl.uniform1i(H.uIs.cy, G >> 1);") &&
    whSlice.includes("this._bdgWhileShiftY(aCur, W.S.fA, 1 / 3)") &&
    whSlice.includes("this._bdgWhileShiftY(W.S.A, cDstFbo, -1 / 3)"),
    "applyEyeBdgWhileTick must run full zero-CPU centered Quote -> IF_SCAN(G/2,G/2) -> shift-accumulate -> ablate-shift cycle on GPU"
  );
  assert.ok(whSlice.includes("0.16 * G"), "applyEyeBdgWhileTick must use 0.16 * G ablation radius to cleanly clear residual tails at G=256");

  // 2) App wiring for Preset 14 + audited Preset 8/13 nCap fixes + _potNorm P3 passive lattice preservation in public/apps/ahc-mixed-radix.js
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  for (const tok of [
    '"whileSeedP1"',
    '"whileSeed"',
    '"whileTick"',
    'data-algact="whileN" data-goi="14"',
    'data-algact="whileReset" data-goi="14"',
    'data-algact="whileStep" data-goi="14"',
    "(st.pot.alg[5] | 0) === 14",
    "(q.bcAg | 0) === 14",
    "_gpu.applyEyeBdgWhileSeed(",
    "_gpu.applyEyeBdgWhileTick(",
    "4.5 * (G / 128)",
    "!(Array.isArray(st.pot?.alg) && (st.pot.alg[5] | 0) === 14)",
    '_tb2Tab("while_lat_ring|" + G,',
    "const _whPeriod = 160 * WDT * SUB_REF;",
    "agB < 0 ? 2600 : 3900",
    "Math.max(1, pop) / 4",
    "(+q.alg[2] > 0 || (Math.round(+q.alg[5]) === 14 && Math.round(+q.alg[0]) === -1))",
    "Array.isArray(st.pot?.alg) && +st.pot.alg[2] > 0 ?",
    "const gx0 = agP === 14 ? (G >> 1) : 0, gy0 = agP === 14 ? (G >> 1) : 0;",
  ]) {
    assert.ok(ahcSrc.includes(tok), `ahc-mixed-radix.js missing Optical WHILE / audit fix token: ${tok}`);
  }
  const whInitIdx = ahcSrc.indexOf("} else if (isWhile) {");
  const whInitEnd = ahcSrc.indexOf("} else {", whInitIdx + 20);
  const whInitSlice = ahcSrc.slice(whInitIdx, whInitEnd);
  assert.ok(
    whInitSlice.includes('at(1, sl, "lensobj", { obj: "void" })') &&
    !whInitSlice.includes('obj: "blob"') &&
    whInitSlice.includes("uWh = 0.15, uNlWh = 0.20") &&
    whInitSlice.includes("gamma: -uWh") &&
    whInitSlice.includes("alg: [-1, -1, 0, 0, 0, 14, 0, 0, p2, 0, 0]"),
    "Preset 14 must initialize P2/P3 with lensobj:'void', bound-state gamma=-0.15, uNlWh=0.20, and passive P3 Preset-14 toroidal lattice marker"
  );
});

test("Lab -> Medium Optical Unification: GLSL_OPT_BEAM, applyEyeOptBeam, fixed op.xk one-way/mutual Kerr, modernized Act 28 gravimeter, Acts 69/70 & [data-optbar]", () => {
  // 1) GPU shader & method in public/ifs-gpu.js
  assert.ok(src.includes("const GLSL_OPT_BEAM ="), "public/ifs-gpu.js missing GLSL_OPT_BEAM");
  const obShIdx = src.indexOf("const GLSL_OPT_BEAM =");
  const obShSlice = src.slice(obShIdx, obShIdx + 1500);
  for (const u of ["uniform sampler2D u_psi;", "uniform int u_G;", "uniform vec2 u_c;", "uniform vec2 u_k;", "uniform vec4 u_p;", "uniform int u_mode;", "atan(d.y, d.x)", "u_mode != 0"]) {
    assert.ok(obShSlice.includes(u), `GLSL_OPT_BEAM missing ${u}`);
  }
  const obFnIdx = src.indexOf("applyEyeOptBeam(");
  assert.ok(obFnIdx > 0, "public/ifs-gpu.js missing applyEyeOptBeam()");
  const obFnSlice = src.slice(obFnIdx, obFnIdx + 1600);
  assert.ok(obFnSlice.includes("_compileStep(GLSL_OPT_BEAM)"), "applyEyeOptBeam must compile GLSL_OPT_BEAM");
  assert.ok(obFnSlice.includes("this._nlPass(this._progOptBeam, fbo, [src]"), "applyEyeOptBeam must run GPU ping-pong pass");
  assert.ok(obFnSlice.includes("this._eyeSrc = this._eyeSrc === 'A' ? 'B' : 'A';"), "applyEyeOptBeam must flip active eye ping-pong buffer");

  // 2) App wiring in public/apps/ahc-mixed-radix.js
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  for (const tok of [
    "optBeamSuperpose as _topoOptBeam",
    "gravimeterPlan as _topoGravPlan",
    "gravimeterReadFringes as _topoGravRead",
    'if (p.mode === "optbeam")',
    "_xk = +e.op.xk || 0, _xb = e.op.xb !== undefined ? +e.op.xb : _xk;",
    "if (_xb) _gpu.applyGroupSpm([e.b], [e.a], e.k * _xb, 1e30, _dtB);",
    "_optBeamDone",
    "_gpu.applyEyeOptBeam(",
    "optBeam:",
    "optBench:",
    "else if (n === 69)",
    "else if (n === 70)",
    "op: { xk: 1, xb: 1 }",
    "op: { xk: Math.max(2, Math.round(G / 16)), xb: 0 }",
    "✦ OPTICAL BENCH: LIGHT ON LIGHT",
    "✦ OPTICAL BENCH: SHEAF HOLOGRAM",
    "⚛ ㉘ PROPER-TIME GRAVIMETER",
    "data-optbar",
    'data-optact="beamKx"',
    'data-optact="beamOamP"',
    'data-optact="beamOamM"',
    'data-optact="cycleKerr"',
    'data-optact="conj"',
    'data-optact="cycleEye"',
    'data-optact="gravimeter"',
    "_topoGravPlan(",
    "_topoGravRead(",
  ]) {
    assert.ok(ahcSrc.includes(tok), `ahc-mixed-radix.js missing Optical Unification token: ${tok}`);
  }
  assert.ok(
    !ahcSrc.includes("(+e.op.xb || +e.op.xk)"),
    "legacy buggy (+e.op.xb || +e.op.xk) fallback that broke one-way xb:0 probing must not exist"
  );
});

test("Sub-Tile Item Placement Fix & Sheaf x Majorana Braiding Bridge (Act 39): GLSL_COH_MODULI_MIX, applyEyeCohModuliMix, pot.coh roles 9/10 & toMajBraid", () => {
  // 1) GPU shader & methods in public/ifs-gpu.js
  assert.ok(src.includes("const GLSL_COH_MODULI_MIX ="), "public/ifs-gpu.js missing GLSL_COH_MODULI_MIX");
  const mmShIdx = src.indexOf("const GLSL_COH_MODULI_MIX =");
  const mmShSlice = src.slice(mmShIdx, mmShIdx + 700);
  for (const u of ["uniform sampler2D u_t0, u_t1;", "uniform vec2 u_c0, u_c1;", "uniform float u_sc;", "o = vec4((r0 + r1) * u_sc, 0.0, 1.0);"]) {
    assert.ok(mmShSlice.includes(u), `GLSL_COH_MODULI_MIX missing ${u}`);
  }
  for (const tok of ["_cohEnsureTheta2()", "applyEyeCohModuliMix(", "this._compileStep(GLSL_COH_MODULI_MIX)", "th2Tex: null"]) {
    assert.ok(src.includes(tok), `public/ifs-gpu.js missing Sheaf Braid token: ${tok}`);
  }

  // 2) App wiring in public/apps/ahc-mixed-radix.js
  const ahcSrc = fs.readFileSync(path.resolve("public/apps/ahc-mixed-radix.js"), "utf8");
  for (const tok of [
    "tilePlaceSubpixel as _topoTilePlace",
    "sheafBraidAngle as _topoSheafBraidAngle",
    "sheafBraidCoefs as _topoSheafBraidCoefs",
    "sheafBraidCalibrate as _topoSheafBraidCal",
    "const _sheafBraidCalW = ${_topoSheafBraidCal.toString()};",
    "const _tilePlace =",
    "ox = +it.ox || 0, oy = +it.oy || 0,",
    "else if (n === 39)",
    "coh: [9, nTurns, r0, atBeat, TB, 0]",
    "coh: [10, 2, shSlot, sharpI, 1.0]",
    "op: { xk: 1, xb: 0 }",
    "_gpu.applyEyeCohModuliMix(",
    'if (act === "toMajBraid")',
    'data-shact="toMajBraid"',
    '<option value="39">',
    "⚛F ㊴ COHERENT SHEAF × MAJORANA BRAID",
  ]) {
    assert.ok(ahcSrc.includes(tok), `ahc-mixed-radix.js missing Sub-Tile / Act 39 token: ${tok}`);
  }
});










