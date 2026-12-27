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
  +e.op.pc || +e.op.pip || +e.op.rb || +e.op.ds || +e.op.sq || +e.op.xk || +e.op.xb || +e.op.dr || +e.op.hb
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
  if (+o.xk || +o.xb) return "cross-kerr";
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

// ── Phase 4: Relativistic Cross-Clock Directed Sheaf Arrows (a ⇀ b) ─────────
// Pure cellular-sheaf eligibility & source-proper-time flux scaling under
// heterogeneous clock dilation (homog: false / per-slot slottempo / frozen source).
//
// Theorem (Source-Clocked Causal Arrow Transport):
//   A one-way directed arrow a ⇀ b integrates on its causal source's proper time
//   dτ_a (and emits 0 flux when source a is paused / on a causal horizon).
//   Inside a target pass with reference step dt_ref > 0, scaling each arrow's
//   coupling by κ_eff = κ · (dτ_a / dt_ref) preserves the exact dimensionless
//   action κ_eff · dt_ref = κ · dτ_a on GPU cplExactSlots with zero shader changes.
export const cgSupportsDilatedSheaf = (cp, pc, cd, bodies) => {
  if (Array.isArray(bodies) && bodies.length > 0) return false;
  if (Array.isArray(cp) && cp.length > 0) return false;
  const pcArr = Array.isArray(pc) ? pc : [];
  const cdArr = Array.isArray(cd) ? cd : [];
  if (pcArr.length === 0 && cdArr.length === 0) return false;
  return pcArr.every((e) => +e.op?.pip > 0 || +e.op?.xk || +e.op?.xb || +e.op?.rb);
};

export const cgRelativisticArrowEdges = (arrows, subIds, dtBySlot, refDt, form = "lap", dom = "x") => {
  const safeRef = (Number.isFinite(+refDt) && +refDt > 0) ? +refDt : 1;
  const xTau = (o) => dom === "k" ? (o?.tau || 0) : dom === "hg" ? (o?.frft || 0) : dom === "x" ? (o?.xtau || 0) : 0;
  const edges = [];
  const scaledRaw = [];
  const telemetry = [];
  for (const d of (arrows || [])) {
    const dtSrcRaw = dtBySlot instanceof Map ? dtBySlot.get(d.from) : dtBySlot?.[d.from];
    const dtDstRaw = dtBySlot instanceof Map ? dtBySlot.get(d.to) : dtBySlot?.[d.to];
    const dtSrc = (Number.isFinite(+dtSrcRaw) && +dtSrcRaw > 0) ? +dtSrcRaw : 0;
    const dtDst = (Number.isFinite(+dtDstRaw) && +dtDstRaw > 0) ? +dtDstRaw : safeRef;
    const scale = dtSrc / safeRef;
    const kEff = (+d.k || 0) * scale;
    const z = dtDst > 1e-15 ? dtSrc / dtDst : (dtSrc > 0 ? Infinity : 0);
    const gamma = dtSrc > 1e-15 ? dtDst / dtSrc : (dtDst > 0 ? Infinity : 1);
    const regime = dtSrc <= 1e-15 ? "horizon-frozen"
      : Math.abs(z - 1) < 1e-3 ? "sync"
      : z < 1 ? "redshifted" : "blueshifted";
    telemetry.push({
      from: d.from,
      to: d.to,
      kBase: +d.k || 0,
      kEff,
      dtSrc,
      dtDst,
      redshift: Number.isFinite(z) ? +z.toFixed(6) : z,
      dilation: Number.isFinite(gamma) ? +gamma.toFixed(6) : gamma,
      regime,
    });
    if (kEff === 0) continue;
    edges.push({
      a: subIds.indexOf(d.from),
      b: subIds.indexOf(d.to),
      k: kEff,
      ph: +d.ph || 0,
      mx: d.op?.mx,
      my: d.op?.my,
      lens: d.op?.lens,
      tau: xTau(d.op),
      taui: dom === "k" ? (d.op?.taui || 0) : 0,
      dir: 1,
    });
    scaledRaw.push({ ...d, k: kEff });
  }
  const diag = cgDiag(subIds, [], scaledRaw, form);
  return { edges, diag, dtRef: safeRef, telemetry };
};

// ── Phase 5: Native Geometry of Interaction (GoI) — C*-Interaction Graph ────
// Promotes `register.cgraph` into a first-class Seiller / Girard C*-Interaction
// Graph over slot Hilbert spaces H_v = L²(T²):
//   - Tarjan SCC + elementary cycle detection (DAG vs. cyclic GoI feedback net)
//   - Spectral radius ρ(σ U_11) & Gershgorin contractivity bound
//   - Exact block-matrix Girard Execution Formula:
//       Ex(U, σ) = U_00 + U_01 (I - σ U_11)^{-1} σ U_10
//     verified directly against the truncated Neumann path sum Σ_{n≥0} U_01 (σ U_11)^n σ U_10
//   - Incremental / Differential Causal Cone R^+(S_dirty) isolating untouched slots
const _cMul = (ar, ai, br, bi) => [ar * br - ai * bi, ar * bi + ai * br];

const _cMatMul = (Ar, Ai, Br, Bi, m, k, n) => {
  const Cr = new Float64Array(m * n), Ci = new Float64Array(m * n);
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) {
      let sr = 0, si = 0;
      for (let p = 0; p < k; p++) {
        const aR = Ar[i * k + p], aI = Ai[i * k + p];
        const bR = Br[p * n + j], bI = Bi[p * n + j];
        sr += aR * bR - aI * bI;
        si += aR * bI + aI * bR;
      }
      Cr[i * n + j] = sr;
      Ci[i * n + j] = si;
    }
  }
  return { re: Cr, im: Ci };
};

const _cMatInv = (Ar, Ai, n) => {
  if (n === 0) return { re: new Float64Array(0), im: new Float64Array(0), singular: false };
  const Mr = Float64Array.from(Ar), Mi = Float64Array.from(Ai);
  const Ir = new Float64Array(n * n), Ii = new Float64Array(n * n);
  for (let i = 0; i < n; i++) Ir[i * n + i] = 1;
  for (let col = 0; col < n; col++) {
    let piv = col, best = Math.hypot(Mr[col * n + col], Mi[col * n + col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.hypot(Mr[r * n + col], Mi[r * n + col]);
      if (v > best) { best = v; piv = r; }
    }
    if (best < 1e-13) return { re: Ir, im: Ii, singular: true };
    if (piv !== col) {
      for (let j = 0; j < n; j++) {
        let t = Mr[col * n + j]; Mr[col * n + j] = Mr[piv * n + j]; Mr[piv * n + j] = t;
        t = Mi[col * n + j]; Mi[col * n + j] = Mi[piv * n + j]; Mi[piv * n + j] = t;
        t = Ir[col * n + j]; Ir[col * n + j] = Ir[piv * n + j]; Ir[piv * n + j] = t;
        t = Ii[col * n + j]; Ii[col * n + j] = Ii[piv * n + j]; Ii[piv * n + j] = t;
      }
    }
    const pr = Mr[col * n + col], pi = Mi[col * n + col], den = pr * pr + pi * pi;
    const invR = pr / den, invI = -pi / den;
    for (let j = 0; j < n; j++) {
      const [mr, mi] = _cMul(Mr[col * n + j], Mi[col * n + j], invR, invI);
      Mr[col * n + j] = mr; Mi[col * n + j] = mi;
      const [ir, ii] = _cMul(Ir[col * n + j], Ii[col * n + j], invR, invI);
      Ir[col * n + j] = ir; Ii[col * n + j] = ii;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const fr = Mr[r * n + col], fi = Mi[r * n + col];
      if (fr === 0 && fi === 0) continue;
      for (let j = 0; j < n; j++) {
        const [mr, mi] = _cMul(fr, fi, Mr[col * n + j], Mi[col * n + j]);
        Mr[r * n + j] -= mr; Mi[r * n + j] -= mi;
        const [ir, ii] = _cMul(fr, fi, Ir[col * n + j], Ii[col * n + j]);
        Ir[r * n + j] -= ir; Ii[r * n + j] -= ii;
      }
    }
  }
  return { re: Ir, im: Ii, singular: false };
};

const _cSpectralRadius = (Ar, Ai, n) => {
  if (n === 0) return { rho: 0, gershgorin: 0 };
  let gersh = 0;
  for (let i = 0; i < n; i++) {
    let row = 0;
    for (let j = 0; j < n; j++) row += Math.hypot(Ar[i * n + j], Ai[i * n + j]);
    if (row > gersh) gersh = row;
  }
  // Exact 1x1 or 2x2 closed-form spectral radius; general n uses matrix-power norm ‖A^m‖_F^(1/m)
  if (n === 1) return { rho: Math.hypot(Ar[0], Ai[0]), gershgorin: gersh };
  if (n === 2) {
    const trR = Ar[0] + Ar[3], trI = Ai[0] + Ai[3];
    const [adR, adI] = _cMul(Ar[0], Ai[0], Ar[3], Ai[3]);
    const [bcR, bcI] = _cMul(Ar[1], Ai[1], Ar[2], Ai[2]);
    const detR = adR - bcR, detI = adI - bcI;
    const [tr2R, tr2I] = _cMul(trR, trI, trR, trI);
    const dR = tr2R - 4 * detR, dI = tr2I - 4 * detI;
    const dMag = Math.hypot(dR, dI), dAng = 0.5 * Math.atan2(dI, dR);
    const sR = Math.sqrt(dMag) * Math.cos(dAng), sI = Math.sqrt(dMag) * Math.sin(dAng);
    const l1 = 0.5 * Math.hypot(trR + sR, trI + sI);
    const l2 = 0.5 * Math.hypot(trR - sR, trI - sI);
    return { rho: Math.max(l1, l2), gershgorin: gersh };
  }
  // Repeated squaring (Gelfand formula: ρ(A) = lim ||A^{2^k}||_F^{2^{-k}}) with rescaling
  let Pr = Float64Array.from(Ar), Pi = Float64Array.from(Ai);
  let logScale = 0;
  for (let k = 0; k < 7; k++) {
    let frob = 0;
    for (let q = 0; q < n * n; q++) frob += Pr[q] * Pr[q] + Pi[q] * Pi[q];
    frob = Math.sqrt(frob);
    if (frob < 1e-300) return { rho: 0, gershgorin: gersh };
    const inv = 1 / frob;
    for (let q = 0; q < n * n; q++) { Pr[q] *= inv; Pi[q] *= inv; }
    logScale = 2 * logScale + 2 * Math.log(frob);
    const sq = _cMatMul(Pr, Pi, Pr, Pi, n, n, n);
    Pr = sq.re; Pi = sq.im;
  }
  let frob = 0;
  for (let q = 0; q < n * n; q++) frob += Pr[q] * Pr[q] + Pi[q] * Pi[q];
  frob = Math.sqrt(frob);
  const rho = frob > 1e-300 ? Math.exp((logScale + Math.log(frob)) / 128) : 0;
  return { rho: Math.min(gersh, rho), gershgorin: gersh };
};

export const cgInteractionGraph = (reg, opts = {}) => {
  const symEdges = cgEdges(reg);
  const dirArrows = [...cgDir(reg), ...(Array.isArray(opts.extraArrows) ? opts.extraArrows : [])];
  const slotSet = new Set(Array.isArray(opts.slots) ? opts.slots : []);
  for (const e of symEdges) { slotSet.add(e.a); slotSet.add(e.b); }
  for (const d of dirArrows) { slotSet.add(d.from); slotSet.add(d.to); }
  const slots = [...slotSet].sort((a, b) => a - b);
  const n = slots.length;
  const idx = new Map(slots.map((s, k) => [s, k]));

  // Directed causal adjacency list + weighted C* interaction matrix U (col = source, row = target)
  const adj = Array.from({ length: n }, () => new Set());
  const Ur = new Float64Array(n * n), Ui = new Float64Array(n * n);
  const scale = Number.isFinite(+opts.scale) && +opts.scale > 0 ? +opts.scale : 1;
  for (const e of symEdges) {
    const a = idx.get(e.a), b = idx.get(e.b);
    if (a === undefined || b === undefined) continue;
    const k = (+e.k || 0) * scale, ph = +e.ph || 0;
    const c = k * Math.cos(ph), s = k * Math.sin(ph);
    Ur[b * n + a] += c; Ui[b * n + a] += s;
    Ur[a * n + b] += c; Ui[a * n + b] -= s;
    if (Math.abs(k) > 1e-12) { adj[a].add(b); adj[b].add(a); }
  }
  for (const d of dirArrows) {
    const a = idx.get(d.from), b = idx.get(d.to);
    if (a === undefined || b === undefined) continue;
    const k = (+d.k || 0) * scale, ph = +d.ph || 0;
    Ur[b * n + a] += k * Math.cos(ph);
    Ui[b * n + a] += k * Math.sin(ph);
    if (Math.abs(k) > 1e-12) adj[a].add(b);
  }

  // Tarjan SCCs + self-loop detection
  let tIdx = 0;
  const disc = new Int32Array(n).fill(-1), low = new Int32Array(n);
  const onStk = new Uint8Array(n), stk = [];
  const sccs = [];
  const dfs = (v) => {
    disc[v] = low[v] = tIdx++;
    stk.push(v); onStk[v] = 1;
    for (const w of adj[v]) {
      if (disc[w] === -1) { dfs(w); low[v] = Math.min(low[v], low[w]); }
      else if (onStk[w]) low[v] = Math.min(low[v], disc[w]);
    }
    if (low[v] === disc[v]) {
      const comp = [];
      let w;
      do { w = stk.pop(); onStk[w] = 0; comp.push(slots[w]); } while (w !== v);
      comp.sort((x, y) => x - y);
      sccs.push(comp);
    }
  };
  for (let v = 0; v < n; v++) if (disc[v] === -1) dfs(v);

  const cyclicSccs = sccs.filter((c) => {
    if (c.length > 1) return true;
    const v = idx.get(c[0]);
    return adj[v].has(v);
  });

  // Partition into external I/O ports (π₀) vs. internal cut ports (π₁ = σ²)
  let cutSlots;
  if (Array.isArray(opts.cutSlots)) {
    cutSlots = [...new Set(opts.cutSlots.filter((s) => idx.has(s)))].sort((a, b) => a - b);
  } else {
    const cutSet = new Set();
    for (const c of cyclicSccs) {
      if (c.length === 1) cutSet.add(c[0]);
      else for (let q = 1; q < c.length; q++) cutSet.add(c[q]);
    }
    cutSlots = [...cutSet].sort((a, b) => a - b);
  }
  const cutSet = new Set(cutSlots);
  const extSlots = slots.filter((s) => !cutSet.has(s));

  // Cut feedback involution σ on cutSlots: default ρ · diag(e^{i θ_c}) with ρ = opts.rho (or contractive auto-damp)
  const ne = extSlots.length, nc = cutSlots.length;
  const exIdx = extSlots.map((s) => idx.get(s));
  const cuIdx = cutSlots.map((s) => idx.get(s));
  const slice = (rows, cols) => {
    const nr = rows.length, nl = cols.length;
    const re = new Float64Array(nr * nl), im = new Float64Array(nr * nl);
    for (let r = 0; r < nr; r++) {
      for (let c = 0; c < nl; c++) {
        re[r * nl + c] = Ur[rows[r] * n + cols[c]];
        im[r * nl + c] = Ui[rows[r] * n + cols[c]];
      }
    }
    return { re, im };
  };
  const U00 = slice(exIdx, exIdx), U01 = slice(exIdx, cuIdx);
  const U10 = slice(cuIdx, exIdx), U11 = slice(cuIdx, cuIdx);

  const sigmaPh = Array.isArray(opts.sigmaPhases) ? opts.sigmaPhases : cutSlots.map(() => +opts.sigmaPhase || 0);
  const rhoReq = Number.isFinite(+opts.rho) ? +opts.rho : 1.0;
  // Build Σ = ρ · diag(e^{i σ_k}) (generalized contraction-weighted cut symmetry)
  const Sr = new Float64Array(nc * nc), Si = new Float64Array(nc * nc);
  for (let c = 0; c < nc; c++) {
    const ph = +sigmaPh[c] || 0;
    Sr[c * nc + c] = rhoReq * Math.cos(ph);
    Si[c * nc + c] = rhoReq * Math.sin(ph);
  }
  const SU11 = _cMatMul(Sr, Si, U11.re, U11.im, nc, nc, nc);
  const { rho: spectralRadius, gershgorin: gershgorinBound } = _cSpectralRadius(SU11.re, SU11.im, nc);
  const contractive = spectralRadius < 1 - 1e-9;

  // Exact Schur-complement Girard Execution Formula: Ex(U, σ) = U00 + U01 (I - σ U11)^{-1} σ U10
  const IminusSUr = new Float64Array(nc * nc), IminusSUi = new Float64Array(nc * nc);
  for (let r = 0; r < nc; r++) {
    for (let c = 0; c < nc; c++) {
      IminusSUr[r * nc + c] = (r === c ? 1 : 0) - SU11.re[r * nc + c];
      IminusSUi[r * nc + c] = -SU11.im[r * nc + c];
    }
  }
  const invRes = _cMatInv(IminusSUr, IminusSUi, nc);
  const SU10 = _cMatMul(Sr, Si, U10.re, U10.im, nc, nc, ne);
  const mid = _cMatMul(invRes.re, invRes.im, SU10.re, SU10.im, nc, nc, ne);
  const corr = _cMatMul(U01.re, U01.im, mid.re, mid.im, ne, nc, ne);
  const exRe = new Float64Array(ne * ne), exIm = new Float64Array(ne * ne);
  for (let q = 0; q < ne * ne; q++) {
    exRe[q] = U00.re[q] + corr.re[q];
    exIm[q] = U00.im[q] + corr.im[q];
  }

  // Verify against explicit Neumann path sum Σ_{m=0}^{K-1} U01 (σ U11)^m σ U10 when contractive
  const neumannTerms = Math.max(1, Math.min(256, opts.neumannTerms | 0 || 64));
  let neumannErr = null;
  if (contractive && nc > 0 && ne > 0 && !invRes.singular) {
    let Tr = Float64Array.from(SU10.re), Ti = Float64Array.from(SU10.im);
    const sumR = new Float64Array(nc * ne), sumI = new Float64Array(nc * ne);
    for (let m = 0; m < neumannTerms; m++) {
      for (let q = 0; q < nc * ne; q++) { sumR[q] += Tr[q]; sumI[q] += Ti[q]; }
      const nxt = _cMatMul(SU11.re, SU11.im, Tr, Ti, nc, nc, ne);
      Tr = nxt.re; Ti = nxt.im;
    }
    const nCorr = _cMatMul(U01.re, U01.im, sumR, sumI, ne, nc, ne);
    let err2 = 0, ref2 = 0;
    for (let q = 0; q < ne * ne; q++) {
      const dr = (U00.re[q] + nCorr.re[q]) - exRe[q];
      const di = (U00.im[q] + nCorr.im[q]) - exIm[q];
      err2 += dr * dr + di * di;
      ref2 += exRe[q] * exRe[q] + exIm[q] * exIm[q];
    }
    neumannErr = Math.sqrt(err2 / Math.max(1e-30, ref2));
  } else if (nc === 0) {
    neumannErr = 0;
  }

  return {
    slots,
    extSlots,
    cutSlots,
    edgesCount: symEdges.length,
    arrowsCount: dirArrows.length,
    sccs,
    cyclicSccs,
    hasFeedback: cyclicSccs.length > 0,
    rhoCut: rhoReq,
    spectralRadius: +spectralRadius.toFixed(8),
    gershgorinBound: +gershgorinBound.toFixed(8),
    contractive,
    singular: !!invRes.singular,
    neumannTerms,
    neumannErr,
    exMatrix: { size: ne, re: exRe, im: exIm },
  };
};

export const cgIncrementalCone = (reg, dirtySlots, opts = {}) => {
  const symEdges = cgEdges(reg);
  const dirArrows = [...cgDir(reg), ...(Array.isArray(opts.extraArrows) ? opts.extraArrows : [])];
  const allSet = new Set(Array.isArray(opts.allSlots) ? opts.allSlots : []);
  for (const e of symEdges) { allSet.add(e.a); allSet.add(e.b); }
  for (const d of dirArrows) { allSet.add(d.from); allSet.add(d.to); }
  const dirtyArr = Array.isArray(dirtySlots) ? dirtySlots : [dirtySlots];
  const dirty = [...new Set(dirtyArr.filter((v) => Number.isInteger(v) && v >= 0))].sort((a, b) => a - b);
  for (const v of dirty) allSet.add(v);
  const allSlots = [...allSet].sort((a, b) => a - b);

  const outAdj = new Map(allSlots.map((v) => [v, new Set()]));
  for (const e of symEdges) {
    if (Math.abs(+e.k || 0) <= 1e-12) continue;
    outAdj.get(e.a)?.add(e.b);
    outAdj.get(e.b)?.add(e.a);
  }
  for (const d of dirArrows) {
    if (Math.abs(+d.k || 0) <= 1e-12) continue;
    outAdj.get(d.from)?.add(d.to);
  }

  const affectedSet = new Set(dirty);
  const q = [...dirty];
  while (q.length) {
    const v = q.shift();
    for (const w of (outAdj.get(v) || [])) {
      if (!affectedSet.has(w)) {
        affectedSet.add(w);
        q.push(w);
      }
    }
  }
  const affected = [...affectedSet].sort((a, b) => a - b);
  const frozen = allSlots.filter((v) => !affectedSet.has(v));
  const activeArrows = dirArrows.filter((d) => affectedSet.has(d.from));
  const skippedArrows = dirArrows.filter((d) => !affectedSet.has(d.from));
  const workRatio = allSlots.length ? affected.length / allSlots.length : 0;

  return {
    allSlots,
    dirty,
    affected,
    frozen,
    activeArrows,
    skippedArrows,
    workRatio: +workRatio.toFixed(6),
    savings: +(1 - workRatio).toFixed(6),
  };
};


