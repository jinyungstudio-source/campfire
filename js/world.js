// 장작 물리와 연소 모델 (CPU)
const World = (() => {
  const S = 16, MAX = 14, BED_R = .27;
  const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
  const logs = [], stones = [], pile = [];
  const W = { logs, stones, pile, bed: .0, bedMass: .12, ash: .15, time: 0, flame: 0, ember: 0, wet: 0, state: new Float32Array(S * 16 * 4), on: {} };

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = a => Math.hypot(a[0], a[1], a[2]), mixv = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  // 통나무 종류: 단면 모양은 scene.js 의 KINDS 와 짝을 이룬다. r 은 충돌 반지름
  const KIND_R = [.050, .047, .052, .043, .046, .050, .011, .013];
  function make(kind, a, b, o = {}) {
    const n = S, L = len(sub(b, a));
    return { id: Math.random(), kind, a: [...a], b: [...b], pa: [...a], pb: [...b], L, r0: KIND_R[kind], r: KIND_R[kind], roll: rnd(6.28),
      twig: kind >= 6, q: new Float32Array(n), m: new Float32Array(n).fill(1), c: new Float32Array(n), ash: new Float32Array(n),
      life: kind >= 6 ? rnd(55, 95) : rnd(330, 470), im: kind >= 6 ? 14 : 1, fade: 1, mean: 1, still: 0, held: null, hit: 0, ...o };
  }
  function place(kind, x, z, yaw, y, L = rnd(.50, .60), tilt = 0) {
    const c = Math.cos(yaw) * L / 2, s = Math.sin(yaw) * L / 2, t = Math.sin(tilt) * L / 2;
    return make(kind, [x - c, y - t, z - s], [x + c, y + t, z + s]);
  }

  function setup() {
    logs.length = 0;
    const N = 13;
    for (let i = 0; i < N; i++) {
      const an = i / N * 6.2832 + rnd(-.06, .06), rr = .475 + rnd(-.02, .03), s = rnd(.078, .108);
      stones.push({ p: [Math.cos(an) * rr, s * .52, Math.sin(an) * rr], s: [s * rnd(1, 1.25), s * rnd(.72, .95), s * rnd(.88, 1.1)], r: s * .92, yaw: rnd(6.28), kind: i % 5 });
    }
    // 우물 정(井)자 위에 기대어 쌓기
    const add = (...a) => logs.push(place(...a));
    add(1, .02, .125, .05, .06, .56); add(3, -.01, -.12, -.09, .06, .55);
    for (let i = 0; i < 4; i++) add(6 + i % 2, rnd(-.09, .09), rnd(-.05, .05), rnd(3.1), .04 + i * .03, rnd(.24, .34));
    add(0, -.12, 0, 1.50, .17, .54); add(4, .115, .01, 1.68, .17, .55);
    add(2, 0, .02, .42, .29, .55);
    for (let i = 0; i < 260; i++) physics(1 / 60, true);
    // 옆에 쌓아 둔 장작더미
    const rows = [[-.17, 0], [-.055, 0], [.06, 0], [.175, 0], [-.115, 1], [.0, 1], [.12, 1], [-.055, 2], [.065, 2]];
    rows.forEach(([o, h], i) => {
      const k = [0, 1, 3, 4, 2, 5, 1, 4, 0][i], y = .053 + h * .093, yaw = .32 + rnd(-.05, .05), cx = 1.02 + o * .95 + rnd(-.008, .008), cz = -.52 + o * -.3;
      pile.push(place(k, cx, cz, yaw + 1.35, y, rnd(.44, .5)));
    });
  }

  function closest(p1, q1, p2, q2) {
    const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r), c = dot(d1, r), b = dot(d1, d2), den = a * e - b * b;
    let s = den > 1e-9 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : .5, t = (b * s + f) / e;
    if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); }
    return [s, t];
  }

  // 막대 양끝을 입자로 보는 위치 기반 물리
  function physics(dt, quiet) {
    const n = 4, h = dt / n;
    for (let k = 0; k < n; k++) {
      for (const l of logs) {
        if (l.held) { l.pa = [...l.a]; l.pb = [...l.b]; continue; }
        for (const [x, p] of [[l.a, l.pa], [l.b, l.pb]]) for (let i = 0; i < 3; i++) {
          let v = (x[i] - p[i]) * .9985; p[i] = x[i];
          x[i] += v + (i === 1 ? -9.8 * h * h : 0);
        }
      }
      for (let it = 0; it < 5; it++) {
        for (const l of logs) {
          if (l.held) continue;
          const d = sub(l.b, l.a), m = len(d), e = (m - l.L) / m / 2;
          for (let i = 0; i < 3; i++) { l.a[i] += d[i] * e; l.b[i] -= d[i] * e; }
          for (const [x, p] of [[l.a, l.pa], [l.b, l.pb]]) {
            const g = l.r * .92;
            if (x[1] < g) {
              const vy = (p[1] - x[1]) / h; if (!quiet && vy > .35) impact(l, vy, x);
              x[1] = g; x[0] += (p[0] - x[0]) * .35; x[2] += (p[2] - x[2]) * .35; if (p[1] < g) p[1] = g;
            }
          }
          for (const s of stones) push(l, s.p, s.r);
        }
        for (let i = 0; i < logs.length; i++) for (let j = i + 1; j < logs.length; j++) pair(logs[i], logs[j], h, quiet);
      }
      // 아주 작은 떨림은 정지 마찰로 본다
      for (const l of logs) if (!l.held) {
        const mv = Math.max(len(sub(l.a, l.pa)), len(sub(l.b, l.pb)));
        if (mv < .00045) { l.still++; if (l.still > 6) { l.a = [...l.pa]; l.b = [...l.pb]; } } else l.still = mv > .0009 ? 0 : l.still;
      }
    }
  }
  function apply(l, t, n, d, w) {
    const wa = 1 - t, wb = t, k = d / (wa * wa + wb * wb);
    for (let i = 0; i < 3; i++) { l.a[i] += n[i] * k * wa * w; l.b[i] += n[i] * k * wb * w; }
  }
  function fric(l, t, n, mu) {
    const da = sub(l.a, l.pa), db = sub(l.b, l.pb), v = mixv(da, db, t), vn = dot(v, n);
    for (let i = 0; i < 3; i++) { const f = -(v[i] - n[i] * vn) * mu; l.a[i] += f * (1 - t); l.b[i] += f * t; }
  }
  function push(l, c, r) {
    const d = sub(l.b, l.a), t = Math.min(1, Math.max(0, dot(sub(c, l.a), d) / dot(d, d))), p = mixv(l.a, l.b, t), v = sub(p, c), m = len(v), pen = r + l.r - m;
    if (pen > 0 && m > 1e-5) { const nn = v.map(x => x / m); apply(l, t, nn, pen, 1); fric(l, t, nn, .3); }
  }
  function pair(A, B, h, quiet) {
    if (A.held && B.held) return;
    const [s, t] = closest(A.a, A.b, B.a, B.b), v = sub(mixv(A.a, A.b, s), mixv(B.a, B.b, t)), m = len(v), pen = A.r + B.r - m;
    if (pen <= 0) return;
    const nn = m > 1e-5 ? v.map(x => x / m) : [0, 1, 0];
    let wa = A.held ? 0 : A.im, wb = B.held ? 0 : B.im; const w = wa + wb; wa /= w; wb /= w;
    const sp = pen / h; if (!quiet && sp > .3) impact(A.hit < B.hit ? A : B, sp, mixv(A.a, A.b, s));
    apply(A, s, nn, pen, wa); apply(B, t, nn, -pen, wb);
    if (wa) fric(A, s, nn, .3); if (wb) fric(B, t, nn, .3);
  }
  function impact(l, v, p) { if (W.time - l.hit < .18) return; l.hit = W.time; W.on.impact && W.on.impact(l, Math.min(v, 3), [...p]); }

  const seg = (l, i) => mixv(l.a, l.b, (i + .5) / S);
  // 연소: 열이 옮겨 붙고, 숯이 되고, 재가 된다
  function burn(dt) {
    const pts = logs.map(l => Array.from({ length: S }, (_, i) => seg(l, i)));
    let F = 0, E = 0, add = 0;
    const flameOf = (l, i) => sm(.28, .75, l.q[i]) * sm(.10, .42, l.m[i]) * (l.held ? .3 : 1);
    const src = [];
    logs.forEach((l, a) => { for (let i = 0; i < S; i++) { const f = flameOf(l, i), g = l.q[i] * l.c[i]; const w = (l.twig ? .34 : 1) * (f + g * .35); if (w > .02) src.push([pts[a][i], w, a, i]); F += f * (l.twig ? .3 : 1); E += g * (l.twig ? .2 : 1); } });
    logs.forEach((l, a) => {
      let mean = 0;
      for (let i = 0; i < S; i++) {
        const p = pts[a][i]; let heat = 0;
        for (const [q, w, b, j] of src) {
          if (a === b && Math.abs(i - j) > 2) continue;
          const dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2], ddy = dy > 0 ? dy * .42 : dy * 1.5;
          heat += w * Math.exp(-(dx * dx + ddy * ddy + dz * dz) / .0042) * (a === b ? .5 : 1);
        }
        const br = Math.hypot(p[0], p[2]);
        heat = heat * (.30 + .24 * W.boost) + W.bed * Math.exp(-(br * br) / .05 - Math.max(0, p[1] - .04) * 7) * 1.1;
        heat = Math.min(heat, 1.6) * W.air;
        const rate = l.twig ? .42 : .085;
        const target = Math.min(1, heat * 1.15) * (l.m[i] > .02 ? 1 : 0);
        l.q[i] += (target - l.q[i]) * dt * (target > l.q[i] ? rate : (l.twig ? .10 : .035));
        if (W.wet > 0) l.q[i] *= Math.exp(-dt * 2.6 * W.wet);
        const q = l.q[i];
        l.c[i] = Math.min(1, l.c[i] + dt * sm(.12, .8, q) * (l.twig ? .12 : .028));
        const f = flameOf(l, i), slow = l.m[i] < .3 ? .55 : 1;
        l.m[i] = Math.max(0, l.m[i] - dt * (f * .8 + q * .25) * slow / l.life * W.pace);
        add += dt * (f * .8 + q * .25) * slow / l.life * (l.twig ? .1 : 1) * W.pace / S;
        l.ash[i] = Math.min(1, l.ash[i] + dt * q * (l.m[i] < .75 ? .006 : .0015) * (l.twig ? 5 : 1) * W.pace);
        mean += l.m[i] / S;
      }
      l.r = l.r0 * (.46 + .54 * Math.sqrt(mean)) * l.fade; l.mean = mean;
      if (mean < .05) l.fade -= dt * .10;
    });
    for (let i = logs.length - 1; i >= 0; i--) if (logs[i].fade < .25) logs.splice(i, 1);
    W.bedMass = Math.min(1, Math.max(.08, W.bedMass + add * .55 - dt * W.bed * .0011 * W.pace));
    W.ash = Math.min(1, W.ash + add * .3);
    const tb = Math.min(1, F * .022 + E * .008) * (.35 + .65 * W.bedMass);
    W.bed += (tb - W.bed) * dt * (tb > W.bed ? .05 : .0075);
    if (W.wet > 0) { W.bed *= Math.exp(-dt * 2.2 * W.wet); W.wet = Math.max(0, W.wet - dt * .28); }
    W.boost = Math.max(0, W.boost - dt / 45);
    W.flame += (F - W.flame) * Math.min(1, dt * 3); W.ember += (E - W.ember) * Math.min(1, dt * 3);
  }
  // 성냥불이 닿은 곳 둘레의 잔가지부터 데운다
  function ignite(p, dt) {
    W.boost = 1;
    for (const l of logs) for (let i = 0; i < S; i++) { const d = len(sub(seg(l, i), p)), r = l.twig ? .24 : .13; if (d < r && l.m[i] > .1) l.q[i] = Math.max(l.q[i], Math.min(l.twig ? 1 : .5, l.q[i] + dt * (l.twig ? .5 : .2) * (1.1 - d / r))); }
  }
  const sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

  function upload() {
    const s = W.state;
    logs.forEach((l, i) => { for (let k = 0; k < S; k++) { const o = (i * S + k) * 4; s[o] = l.q[k]; s[o + 1] = l.c[k]; s[o + 2] = l.ash[k]; s[o + 3] = (.46 + .54 * Math.sqrt(l.m[k])) * l.fade; } });
    for (let k = 0; k < S; k++) { const o = (15 * S + k) * 4; s[o] = s[o + 1] = s[o + 2] = 0; s[o + 3] = 1; }
    return s;
  }
  // 타는 정도: 시뮬레이션에 넘길 표면 불꽃 세기
  const flameState = () => { const s = upload().slice(); logs.forEach((l, i) => { for (let k = 0; k < S; k++) { const o = (i * S + k) * 4; s[o] = sm(.28, .75, l.q[k]) * sm(.10, .42, l.m[k]); } }); return s; };

  const big = () => logs.filter(l => !l.twig && l.mean > .22).length;
  const top = (x, z) => { let y = .06; for (const l of logs) for (let i = 0; i < S; i++) { const p = seg(l, i); if (Math.hypot(p[0] - x, p[2] - z) < .16) y = Math.max(y, p[1] + l.r); } return y; };
  Object.assign(W, { S, MAX, BED_R, setup, physics, burn, upload, flameState, place, make, big, top, seg, rnd, closest, sm, air: 1, pace: 1, boost: 0, ignite, len, sub, dot, mixv });
  return W;
})();
