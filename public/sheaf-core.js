/*
The MIT License (MIT)
Copyright (c) 2026 Nikolay Suslov and the Krestianstvo.org project contributors
*/
// ═══════════════════════════════════════════════════════════════════════════
// sheaf-core.js — Pure cellular sheaf algebra on pairing slots (headless)
//
// Extracted from public/apps/ahc-mixed-radix.js so the graph, body, holonomy,
// cohomology, operator-plan, Givens-mesh, and qsheaf/dqsheaf algebra can be
// verified independently with node:test without DOM, WebGL, or reflector.
// ═══════════════════════════════════════════════════════════════════════════

export const SYNC_KL = 2.5;
export const CG_OP_KEYS = ["mx", "my", "lens", "tau", "frft", "xtau", "taui"];

// Self-contained arrow fn (also safe for `.toString()` serialization into templated Renkon worlds)
export const cgRaw = (reg) => (reg && reg.cgraph && Array.isArray(reg.cgraph.e)) ? reg.cgraph.e : [];
export const cgDir = (reg) => (reg && reg.cgraph && Array.isArray(reg.cgraph.d)) ? reg.cgraph.d : [];
export const cgForm = (reg) => reg?.cgraph?.form === "hop" ? "hop" : "lap";
export const cgStep = (reg) => reg?.cgraph?.step === "exp" ? "exp" : "leap";

// ── Operator domains & edge classification ──────────────────────────────────
export const cgOpDom = (o) => !o ? [] : [
  ...((+o.mx || +o.my || +o.lens || +o.xtau) ? ["x"] : []),
  ...((+o.tau || +o.taui) ? ["k"] : []),
  ...(+o.frft ? ["hg"] : []),
];

// Non-linear / antilinear / hyperbolic / Dirac / light-driven / density-density edges
// (the single source of truth shared by _grpOf execution and ahc.cgraph() diagnostics)
export const cgIsPairingEdge = (e) => !!(e && e.op && (
  +e.op.pc || +e.op.pip || +e.op.rb || +e.op.ds || +e.op.sq || +e.op.xk || +e.op.dr || +e.op.hb
));

export const cgPartitionEdges = (E, ids = null) => {
  const inIds = ids ? (e) => ids.includes(e.a) && ids.includes(e.b) : () => true;
  const pc = [], cp = [];
  for (const e of E) {
    if (!inIds(e)) continue;
    if (cgIsPairingEdge(e)) pc.push(e);
    else cp.push(e);
  }
  return { cp, pc };
};

export const cgPairingKind = (e) => {
  const o = e?.op;
  if (!o) return null;
  if (+o.dr) return +o.dr === 2 ? "dirac-native" : "dirac";
  if (+o.hb) return "andreev-bose-su11";
  if (+o.pip) return "andreev-chiral-pip";
  if (+o.pc) return "andreev-fermi-su2";
  if (+o.xk) return "cross-kerr";
  if (+o.sq) return "squeeze";
  if (+o.ds) return "dispersive";
  if (+o.rb) return +o.ba ? "three-wave" : "rabi";
  return null;
};

// ── Nested groups & ⊕ sheaf bodies ──────────────────────────────────────────
export const cgFlat = (G, name, seen = new Set()) => {
  if (typeof name === "number") return [name];
  if (seen.has(name) || !G || !Array.isArray(G[name])) return [];
  seen.add(name);
  const out = new Set();
  for (const m of G[name]) for (const v of cgFlat(G, m, seen)) out.add(v);
  seen.delete(name);
  return [...out].sort((x, y) => x - y);
};

// First ⊕ multi-component sheaf body containing slot `i`
export const cgBodyOf = (reg, i) => {
  const g = reg && reg.cgraph && reg.cgraph.g;
  if (!g) return null;
  for (const nm of Object.keys(g)) {
    if (nm[0] === "⊕") {
      const m = cgFlat(g, nm);
      if (m.length >= 2 && m.includes(i)) return m;
    }
  }
  return null;
};

// All distinct ⊕ bodies declared in `reg.cgraph.g` (canonical order by name)
export const cgAllBodies = (reg) => {
  const g = reg && reg.cgraph && reg.cgraph.g;
  if (!g) return [];
  const out = [];
  const seen = new Set();
  for (const nm of Object.keys(g).sort()) {
    if (nm[0] !== "⊕") continue;
    const m = cgFlat(g, nm);
    if (m.length < 2) continue;
    const k = m.join(",");
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(m);
  }
  return out;
};

// All distinct ⊕ bodies that intersect `ids` (for multi-body components such as dqsheaf)
export const cgBodiesIn = (reg, ids) => {
  const idSet = new Set(ids);
  return cgAllBodies(reg).filter((m) => m.some((v) => idSet.has(v)));
};

// ── Super-edge pullback & operator keys ─────────────────────────────────────
export const cgOpKey = (o) => o
  ? Object.keys(o).filter((q) => +o[q]).sort().map((q) => q + ":" + (+o[q])).join(",")
  : "";

export const cgOpInv = (o) => o
  ? Object.fromEntries(
      Object.entries(o)
        .filter(([, v]) => +v)
        .map(([q, v]) => [q, q === "mx" || q === "my" ? -Math.round(+v) : -Math.round(1e6 * +v) / 1e6])
    )
  : null;

export const cgEdges = (reg) => {
  const R = cgRaw(reg), Gs = reg?.cgraph?.g || null, Su = reg?.cgraph?.s || [];
  if (!Su.length) return R;
  const acc = new Map();
  const key = (a, b, o) => a + ":" + b + "|" + cgOpKey(o);
  for (const e of R) {
    const k0 = key(e.a, e.b, e.op);
    acc.set(k0, {
      a: e.a, b: e.b,
      re: (+e.k || 0) * Math.cos(+e.ph || 0),
      im: (+e.k || 0) * Math.sin(+e.ph || 0),
      op: e.op || null,
    });
  }
  for (const se of Su) {
    const A = cgFlat(Gs, se.A), B = cgFlat(Gs, se.B);
    if (!A.length || !B.length) continue;
    const w = (+se.k || 0) / Math.sqrt(A.length * B.length), ph = +se.ph || 0;
    for (const x of A) {
      for (const y of B) {
        if (x === y) continue;
        const a = Math.min(x, y), b = Math.max(x, y), sg = x < y ? 1 : -1;
        const op = se.op ? (sg > 0 ? se.op : cgOpInv(se.op)) : null;
        const k0 = key(a, b, op);
        const o = acc.get(k0) || { a, b, re: 0, im: 0, op };
        o.re += w * Math.cos(ph);
        o.im += sg * w * Math.sin(ph);
        acc.set(k0, o);
      }
    }
  }
  return [...acc.values()]
    .filter((o) => Math.hypot(o.re, o.im) > 1e-12)
    .map((o) => ({
      a: o.a, b: o.b,
      k: Math.round(1e9 * Math.hypot(o.re, o.im)) / 1e9,
      ph: Math.round(1e9 * ((Math.atan2(o.im, o.re) + 2 * Math.PI) % (2 * Math.PI))) / 1e9,
      ...(o.op && cgOpKey(o.op) ? { op: o.op } : {}),
    }))
    .sort((x, y) => x.a - y.a || x.b - y.b || (cgOpKey(x.op) < cgOpKey(y.op) ? -1 : cgOpKey(x.op) > cgOpKey(y.op) ? 1 : 0));
};

// ── Connected components (including third-slot lenses: op.hb, op.pc, op.rb, op.rb2) ──
// `lensOk(slotIdx, kind)` optionally filters which third-slot lenses join lockstep
// (e.g. a paused/frozen pair-field slot on `op.pc` can be excluded from lockstep
// while a live pair-field slot is pulled in at the same sub-step).
export const cgLensSlots = (e, lensOk = null) => {
  const o = e?.op;
  if (!o) return [];
  const out = [];
  const push = (idx, kind) => {
    if (idx >= 0 && (!lensOk || lensOk(idx, kind, e))) out.push(idx);
  };
  if (+o.hb) push((+o.hb | 0) - 1, "hb");
  if (+o.pip) push((+o.pip | 0) - 1, "pip");
  if (+o.pc) push((+o.pc | 0) - 1, "pc");
  if (+o.rb) push(Math.abs(+o.rb | 0) - 1, "rb");
  if (+o.rb2) push(Math.abs(+o.rb2 | 0) - 1, "rb2");
  return out;
};

export const cgComp = (E, i, lensOk = null) => {
  const seen = new Set([i]), q = [i];
  while (q.length) {
    const v = q.shift();
    for (const e of E) {
      const nb = e.a === v ? [e.b] : e.b === v ? [e.a] : [];
      const Ls = cgLensSlots(e, lensOk);
      for (const L of Ls) {
        if (e.a === v || e.b === v) nb.push(L);
        if (L === v) nb.push(e.a, e.b);
      }
      for (const w of nb) {
        if (w >= 0 && !seen.has(w)) { seen.add(w); q.push(w); }
      }
    }
  }
  return [...seen].sort((x, y) => x - y);
};

// ── Diagonal degree term & leapfrog substep bound ───────────────────────────
export const cgDiag = (ids, E, D = [], form = "lap") => {
  const d = ids.map(() => 0);
  if (form === "hop") return d;
  const ix = new Map(ids.map((v, k) => [v, k]));
  for (const e of E) {
    const a = ix.get(e.a), b = ix.get(e.b);
    if (a === undefined || b === undefined) continue;
    d[a] -= +e.k || 0;
    d[b] -= +e.k || 0;
  }
  for (const x of D) {
    const b = ix.get(x.to);
    if (b !== undefined && ix.get(x.from) !== undefined) d[b] -= +x.k || 0;
  }
  return d;
};

export const cgLeapSub = (n, E, dg, dt) => {
  const r = new Array(n).fill(0);
  for (let i = 0; i < n; i++) r[i] = Math.abs(dg[i] || 0);
  for (const e of E) {
    r[e.a] += Math.abs(+e.k || 0);
    r[e.b] += Math.abs(+e.k || 0);
  }
  return Math.max(1, Math.ceil(2 * dt * Math.max(...r)));
};

// ── Eigensolvers for sheaf Laplacian cohomology ─────────────────────────────
export const symEigVals = (A, n) => {
  const a = Float64Array.from(A), d = new Float64Array(n), e = new Float64Array(n);
  for (let i = n - 1; i > 0; i--) {
    const l = i - 1;
    let h = 0, sc = 0;
    if (l > 0) {
      for (let k = 0; k <= l; k++) sc += Math.abs(a[i * n + k]);
      if (sc === 0) e[i] = a[i * n + l];
      else {
        for (let k = 0; k <= l; k++) { a[i * n + k] /= sc; h += a[i * n + k] * a[i * n + k]; }
        let f = a[i * n + l];
        const g = f >= 0 ? -Math.sqrt(h) : Math.sqrt(h);
        e[i] = sc * g;
        h -= f * g;
        a[i * n + l] = f - g;
        f = 0;
        for (let j = 0; j <= l; j++) {
          let gg = 0;
          for (let k = 0; k <= j; k++) gg += a[j * n + k] * a[i * n + k];
          for (let k = j + 1; k <= l; k++) gg += a[k * n + j] * a[i * n + k];
          e[j] = gg / h;
          f += e[j] * a[i * n + j];
        }
        const hh = f / (h + h);
        for (let j = 0; j <= l; j++) {
          f = a[i * n + j];
          const gg = e[j] - hh * f;
          e[j] = gg;
          for (let k = 0; k <= j; k++) a[j * n + k] -= f * e[k] + gg * a[i * n + k];
        }
      }
    } else e[i] = a[i * n + l];
    d[i] = h;
  }
  for (let i = 0; i < n; i++) d[i] = a[i * n + i];
  for (let i = 1; i < n; i++) e[i - 1] = e[i];
  e[n - 1] = 0;
  for (let l = 0; l < n; l++) {
    let it = 0, m;
    do {
      for (m = l; m < n - 1; m++) {
        const dd = Math.abs(d[m]) + Math.abs(d[m + 1]);
        if (Math.abs(e[m]) <= 1e-16 * dd) break;
      }
      if (m !== l) {
        if (it++ === 80) break;
        let g = (d[l + 1] - d[l]) / (2 * e[l]), r = Math.hypot(g, 1);
        g = d[m] - d[l] + e[l] / (g + (g >= 0 ? r : -r));
        let s = 1, c = 1, p = 0, i, und = false;
        for (i = m - 1; i >= l; i--) {
          const f = s * e[i], b = c * e[i];
          e[i + 1] = r = Math.hypot(f, g);
          if (r === 0) { d[i + 1] -= p; e[m] = 0; und = true; break; }
          s = f / r; c = g / r; g = d[i + 1] - p;
          r = (d[i] - g) * s + 2 * c * b;
          p = s * r; d[i + 1] = g + p; g = c * r - b;
        }
        if (und) continue;
        d[l] -= p; e[l] = g; e[m] = 0;
      }
    } while (m !== l);
  }
  return Array.from(d).sort((x, y) => x - y);
};

export const hermEigFast = (Hr, Hi, n) => {
  if (!Hi || Hi.every((v) => !v)) return symEigVals(Hr, n);
  const m = 2 * n, A = new Float64Array(m * m);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const r = Hr[i * n + j], q = Hi[i * n + j];
      A[i * m + j] = r;
      A[(i + n) * m + j + n] = r;
      A[(i + n) * m + j] = q;
      A[i * m + j + n] = -q;
    }
  }
  return symEigVals(A, m).filter((_, i) => i % 2 === 0);
};

export const hermEigJacobi = (Hr, Hi, n) => {
  const m = 2 * n, A = new Float64Array(m * m);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const r = Hr[i * n + j], q = Hi[i * n + j];
      A[i * m + j] = r;
      A[(i + n) * m + j + n] = r;
      A[(i + n) * m + j] = q;
      A[i * m + j + n] = -q;
    }
  }
  for (let sw = 0; sw < 60; sw++) {
    let off = 0, nn = 0;
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < m; j++) {
        const v = A[i * m + j] * A[i * m + j];
        nn += v;
        if (i !== j) off += v;
      }
    }
    if (off <= 1e-26 * (nn || 1)) break;
    for (let p = 0; p < m - 1; p++) {
      for (let q = p + 1; q < m; q++) {
        const apq = A[p * m + q];
        if (Math.abs(apq) < 1e-300) continue;
        const th = (A[q * m + q] - A[p * m + p]) / (2 * apq);
        const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < m; k++) {
          const akp = A[k * m + p], akq = A[k * m + q];
          A[k * m + p] = c * akp - s * akq;
          A[k * m + q] = s * akp + c * akq;
        }
        for (let k = 0; k < m; k++) {
          const apk = A[p * m + k], aqk = A[q * m + k];
          A[p * m + k] = c * apk - s * aqk;
          A[q * m + k] = s * apk + c * aqk;
        }
      }
    }
  }
  const ev = Array.from({ length: m }, (_, i) => A[i * m + i]).sort((x, y) => x - y);
  return ev.filter((_, i) => i % 2 === 0);
};

export const hermEig = (Hr, Hi, n) => hermEigFast(Hr, Hi, n);

export const triEig = (d0, e0, vec = false) => {
  const n = d0.length, d = Float64Array.from(d0, (v) => +v || 0), e = new Float64Array(n);
  const V = vec ? new Float64Array(n * n) : null;
  for (let j = 0; j < n - 1; j++) e[j] = +e0[j] || 0;
  if (V) for (let j = 0; j < n; j++) V[j * n + j] = 1;
  for (let l = 0; l < n; l++) {
    let it = 0, m;
    do {
      for (m = l; m < n - 1; m++) {
        const dd = Math.abs(d[m]) + Math.abs(d[m + 1]);
        if (Math.abs(e[m]) <= 1e-16 * dd) break;
      }
      if (m !== l) {
        if (it++ === 80) break;
        let g = (d[l + 1] - d[l]) / (2 * e[l]), r = Math.hypot(g, 1);
        g = d[m] - d[l] + e[l] / (g + (g >= 0 ? r : -r));
        let s = 1, c = 1, p = 0, i, und = false;
        for (i = m - 1; i >= l; i--) {
          const f = s * e[i], b = c * e[i];
          e[i + 1] = r = Math.hypot(f, g);
          if (r === 0) { d[i + 1] -= p; e[m] = 0; und = true; break; }
          s = f / r; c = g / r; g = d[i + 1] - p;
          r = (d[i] - g) * s + 2 * c * b;
          p = s * r; d[i + 1] = g + p; g = c * r - b;
          if (V) {
            for (let k = 0; k < n; k++) {
              const fz = V[k * n + i + 1];
              V[k * n + i + 1] = s * V[k * n + i] + c * fz;
              V[k * n + i] = c * V[k * n + i] - s * fz;
            }
          }
        }
        if (und) continue;
        d[l] -= p; e[l] = g; e[m] = 0;
      }
    } while (m !== l);
  }
  return { ev: Array.from(d), V };
};

export const cgLapAt = (n, E) => {
  const Hr = new Float64Array(n * n), Hi = new Float64Array(n * n);
  for (const e of E) {
    const w = Math.abs(+e.k || 0), c = Math.cos(e.p), s = Math.sin(e.p), a = e.a, b = e.b;
    Hr[a * n + a] += w;
    Hr[b * n + b] += w;
    Hr[a * n + b] -= w * c;
    Hi[a * n + b] -= w * s;
    Hr[b * n + a] -= w * c;
    Hi[b * n + a] += w * s;
  }
  return hermEig(Hr, Hi, n);
};

// ── Exact exp(-iH·dt) Givens-mesh decomposition ─────────────────────────────
export const cgExpOps = (ids, E, dt, form = "lap") => {
  const n = ids.length, ix = new Map(ids.map((v, k) => [v, k]));
  const Z = () => Array.from({ length: n }, () => Array.from({ length: n }, () => [0, 0]));
  const mul = (A, B) => {
    const C = Z();
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        let r = 0, m = 0;
        for (let k = 0; k < n; k++) {
          const a = A[i][k], b = B[k][j];
          r += a[0] * b[0] - a[1] * b[1];
          m += a[0] * b[1] + a[1] * b[0];
        }
        C[i][j] = [r, m];
      }
    }
    return C;
  };
  const A = Z();
  let nrm = 0;
  for (const e of E) {
    const a = ix.get(e.a), b = ix.get(e.b);
    if (a === undefined || b === undefined) continue;
    const k = +e.k || 0, ph = +e.ph || 0, hr = k * Math.cos(ph) * dt, hi = k * Math.sin(ph) * dt;
    A[a][b] = [A[a][b][0] + hi, A[a][b][1] - hr];
    A[b][a] = [A[b][a][0] - hi, A[b][a][1] - hr];
    nrm += Math.abs(k * dt);
  }
  const dg = cgDiag(ids, E, [], form), c = dg.reduce((s, x) => s + x, 0) / n;
  for (let i = 0; i < n; i++) {
    A[i][i] = [A[i][i][0], A[i][i][1] - (dg[i] - c) * dt];
    nrm += Math.abs((dg[i] - c) * dt);
  }
  const sq = Math.max(0, Math.ceil(Math.log2(Math.max(1e-30, nrm))) + 2), f = Math.pow(2, -sq);
  for (const r of A) for (const cell of r) { cell[0] *= f; cell[1] *= f; }
  let U = Z(), T = Z();
  for (let i = 0; i < n; i++) { U[i][i] = [1, 0]; T[i][i] = [1, 0]; }
  for (let t = 1; t <= 20; t++) {
    T = mul(T, A);
    for (const r of T) for (const cell of r) { cell[0] /= t; cell[1] /= t; }
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        U[i][j][0] += T[i][j][0];
        U[i][j][1] += T[i][j][1];
      }
    }
  }
  for (let q = 0; q < sq; q++) U = mul(U, U);
  const G = [];
  for (let col = 0; col < n - 1; col++) {
    for (let r = n - 1; r > col; r--) {
      const x = U[r - 1][col], y = U[r][col], nu = Math.hypot(x[0], x[1], y[0], y[1]);
      if (!(nu > 1e-300) || Math.hypot(y[0], y[1]) < 1e-15) continue;
      const al = [x[0] / nu, -x[1] / nu], be = [-y[0] / nu, -y[1] / nu];
      for (let j = 0; j < n; j++) {
        const p = U[r - 1][j], q = U[r][j];
        U[r - 1][j] = [
          al[0] * p[0] - al[1] * p[1] - (be[0] * q[0] + be[1] * q[1]),
          al[0] * p[1] + al[1] * p[0] - (be[0] * q[1] - be[1] * q[0]),
        ];
        U[r][j] = [
          be[0] * p[0] - be[1] * p[1] + al[0] * q[0] + al[1] * q[1],
          be[0] * p[1] + be[1] * p[0] + al[0] * q[1] - al[1] * q[0],
        ];
      }
      G.push({ a: r - 1, b: r, al, be });
    }
  }
  const dl = Array.from({ length: n }, (_, k) => Math.atan2(U[k][k][1], U[k][k][0]));
  const ops = [];
  let th = 0;
  for (let k = 0; k < n - 1; k++) {
    th += dl[k];
    if (th) ops.push({ a: ids[k], b: ids[k + 1], u0: [Math.cos(th), Math.sin(th)], u1: [0, 0] });
  }
  for (let q = G.length - 1; q >= 0; q--) {
    const g = G[q];
    ops.push({ a: ids[g.a], b: ids[g.b], u0: [g.al[0], -g.al[1]], u1: [-g.be[0], -g.be[1]] });
  }
  ops.gph = -c * dt;
  return ops;
};

// ── Operator plan, tree gauge & loop holonomy ───────────────────────────────
export const cgPlan = (ids, E, D = [], pw8 = false) => {
  const NP = pw8 ? 8 : 4, NE = pw8 ? 16 : 8;
  if (D.length) {
    const dd = new Set([...E, ...D].flatMap((e) => cgOpDom(e.op)));
    if (dd.size <= 1 && ids.length <= NP && E.length + D.length <= NE) {
      return { kind: "pointwise", dom: dd.size ? [...dd][0] : "x", directed: D.length };
    }
    const base = cgPlan(ids, E, [], pw8);
    return { ...base, split: D.length };
  }
  const doms = new Set(E.flatMap((e) => cgOpDom(e.op)));
  if (!doms.size) {
    return (pw8 && ids.length <= NP && E.length <= NE) ? { kind: "pointwise", dom: "x" } : { kind: "mesh" };
  }
  if (pw8 && doms.size === 1 && ids.length <= NP && E.length <= NE) {
    return { kind: "pointwise", dom: [...doms][0] };
  }
  const seq = new Map([[ids[0], []]]);
  const acc = new Map([[ids[0], Object.fromEntries(CG_OP_KEYS.map((k) => [k, 0]))]]);
  const used = new Set();
  let grown = true;
  const inv = (o) => o ? Object.fromEntries(CG_OP_KEYS.map((k) => [k, -(+o[k] || 0)])) : null;
  while (grown) {
    grown = false;
    E.forEach((e, k) => {
      if (used.has(k)) return;
      const sa = seq.get(e.a), sb = seq.get(e.b), o = e.op || null;
      if (sa && !sb) {
        seq.set(e.b, o ? [...sa, inv(o)] : sa);
        acc.set(e.b, Object.fromEntries(CG_OP_KEYS.map((q) => [q, acc.get(e.a)[q] - (+o?.[q] || 0)])));
        used.add(k);
        grown = true;
      } else if (sb && !sa) {
        seq.set(e.a, o ? [...sb, o] : sb);
        acc.set(e.a, Object.fromEntries(CG_OP_KEYS.map((q) => [q, acc.get(e.b)[q] + (+o?.[q] || 0)])));
        used.add(k);
        grown = true;
      }
    });
  }
  const loops = E.filter((_, k) => !used.has(k));
  const bad = loops.filter((e) => CG_OP_KEYS.some((q) => Math.abs((acc.get(e.a)?.[q] ?? 0) - (acc.get(e.b)?.[q] ?? 0) - (+e.op?.[q] || 0)) > 1e-9));
  if (!bad.length && (doms.size === 1 || !loops.some((e) => e.op))) {
    return { kind: "gauge", seq, acc, single: doms.size === 1 ? [...doms][0] : null };
  }
  if (doms.size === 1 && ids.length <= 4 && E.length <= 8) {
    return { kind: "pointwise", dom: [...doms][0], acc, bad: bad.map((e) => e.a + "-" + e.b) };
  }
  return { kind: "gauge", seq, acc, single: null, nonCommuting: (bad.length ? bad : loops).map((e) => e.a + "-" + e.b) };
};

export const cgGauge = (ids, E) => {
  const p = cgPlan(ids, E);
  return { th: p.acc || new Map(), bad: p.nonCommuting || [] };
};

export const cgHol = (E, form = "lap") => {
  const V = [...new Set(E.flatMap((e) => [e.a, e.b]))].sort((x, y) => x - y);
  const pot = new Map(), tree = new Set();
  const fe = (e) => (+e.ph || 0) + (form === "hop" && (+e.k || 0) < 0 ? Math.PI : 0);
  const out = [];
  for (const r of V) {
    if (pot.has(r)) continue;
    pot.set(r, 0);
    const q = [r];
    while (q.length) {
      const v = q.shift();
      E.forEach((e, k) => {
        if (tree.has(k)) return;
        const w = e.a === v ? e.b : e.b === v ? e.a : -1;
        if (w < 0 || pot.has(w)) return;
        tree.add(k);
        pot.set(w, pot.get(v) + (e.a === v ? fe(e) : -fe(e)));
        q.push(w);
      });
    }
  }
  E.forEach((e, k) => {
    if (tree.has(k)) return;
    let h = fe(e) - (pot.get(e.b) - pot.get(e.a));
    h = h - 2 * Math.PI * Math.round(h / (2 * Math.PI));
    out.push({ a: e.a, b: e.b, flux: +h.toFixed(6), frustrated: Math.abs(Math.abs(h) - Math.PI) < 1e-6 });
  });
  return out;
};

// ── ℍ and ℍ⊗𝔻 as sheaf bodies: pure generator builders ──────────────────────
export const qsheafParams = (rate = 0.02, dtb = 0.1, axis = [1, 0, 0], sgn = [1, 1, 1]) => {
  const L = Math.hypot(...axis) || 1;
  const [nx, ny, nz] = axis.map((v) => v / L);
  const w = 2 * Math.PI * (+rate || 0) / dtb;
  const kap = +(0.5 * w * Math.hypot(nx, ny) * sgn[0]).toFixed(8);
  const ph = Math.atan2(-nx * sgn[1], -ny);
  const lz = +(0.5 * w * nz * sgn[2]).toFixed(8);
  return { axis: [nx, ny, nz], w, kap, ph, lz };
};

export const dqsheafParams = (ids = [0, 1, 2, 3], rate = 0.02, dtb = 0.1, axis = [1, 0, 0], pitch = 0.3, cjA = false, tAxis = null, form = "lap") => {
  const [ra, rb, da, db] = ids;
  const base = qsheafParams(rate, dtb, axis);
  const [nx, ny, nz] = base.axis;
  const w = base.w, h = +pitch || 0;
  const TL = tAxis ? Math.hypot(...tAxis) || 1 : 1;
  const [mx, my, mz] = tAxis ? tAxis.map((v) => v / TL) : [nx, ny, nz];
  const H = {
    [rb + ">" + da]: [-my * 0.5 * w * h, -mx * 0.5 * w * h],
    [ra + ">" + db]: [-my * 0.5 * w * h, mx * 0.5 * w * h],
    [ra + ">" + da]: [-mz * 0.5 * w * h, 0],
    [rb + ">" + db]: [mz * 0.5 * w * h, 0],
  };
  const arrowSpecs = [[rb, da], [ra, db], [ra, da], [rb, db]].map(([from, to]) => {
    const [re, im] = H[from + ">" + to], k = Math.hypot(re, im);
    return k > 1e-12
      ? { from, to, kappa: +k.toFixed(8), ph: Math.atan2(cjA ? -im : im, re), on: true }
      : { from, to, kappa: 0, ph: 0, on: false };
  });
  const dualLevels = { [da]: base.lz || 0, [db]: -base.lz || 0 };
  if (form === "lap") {
    const inK = { [da]: 0, [db]: 0 };
    for (const a of arrowSpecs) if (a.on) inK[a.to] += a.kappa;
    dualLevels[da] = +(0.5 * w * nz - inK[da]).toFixed(8) || 0;
    dualLevels[db] = +(-0.5 * w * nz - inK[db]).toFixed(8) || 0;
  }
  return { base, arrows: arrowSpecs, dualLevels, tAxis: [mx, my, mz], pitch: h };
};
