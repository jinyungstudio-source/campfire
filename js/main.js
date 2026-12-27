{
  const $ = id => document.getElementById(id), W = World, R = W.rnd, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sm = W.sm;
  const cv = $('c'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('campfire.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('campfire.' + k, JSON.stringify(v)); } catch { } } };
  const TIERS = [
    { n: [48, 64, 48], iters: 10, steps: 60, px: .9e6, vs: .5 },
    { n: [64, 88, 64], iters: 12, steps: 78, px: 1.5e6, vs: .5 },
    { n: [112, 144, 112], iters: 14, steps: 120, px: 1.65e6, vs: .7 },
  ];
  let gl, tier, quality = 1, noise, time = 0, simAcc = 0, burnAcc = 0;

  // ---------- 카메라 ----------
  const cam = { yaw: .12, pitch: .215, dist: 2.25, ty: .33, tyaw: .12, tpitch: .215, tdist: 2.25, pos: [0, 0, 0] };
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
  function updateCam(dt) {
    const e = 1 - Math.exp(-dt * 5); cam.yaw += (cam.tyaw - cam.yaw) * e; cam.pitch += (cam.tpitch - cam.pitch) * e; cam.dist += (cam.tdist - cam.dist) * e;
    const sw = calm ? 0 : 1, yaw = cam.yaw + sw * .006 * Math.sin(time * .31), pit = cam.pitch + sw * .004 * Math.sin(time * .43 + 1), asp = cv.width / cv.height;
    const fov = 36 * Math.PI / 180, d = cam.dist * (asp < 1 ? 1 + (1 - asp) * .62 : 1), tg = [asp > 1.2 ? .06 : 0, cam.ty, 0];
    const p = [tg[0] + Math.sin(yaw) * Math.cos(pit) * d, tg[1] + Math.sin(pit) * d, tg[2] + Math.cos(yaw) * Math.cos(pit) * d];
    const f = W.sub(tg, p), l = W.len(f), F = f.map(x => x / l), rl = Math.hypot(F[0], F[2]), r = [-F[2] / rl, 0, F[0] / rl], u = [r[1] * F[2] - r[2] * F[1], r[2] * F[0] - r[0] * F[2], r[0] * F[1] - r[1] * F[0]];
    const V = [r[0], u[0], -F[0], 0, r[1], u[1], -F[1], 0, r[2], u[2], -F[2], 0, -W.dot(r, p), -W.dot(u, p), W.dot(F, p), 1];
    const g = 1 / Math.tan(fov / 2), n = .1, fr = 40, Pm = [g / asp, 0, 0, 0, 0, g, 0, 0, 0, 0, (fr + n) / (n - fr), -1, 0, 0, 2 * fr * n / (n - fr), 0];
    cam.vp = mul(Pm, V);
    // 역행렬: 투영과 회전을 따로 되돌린다
    const iP = [asp / g, 0, 0, 0, 0, 1 / g, 0, 0, 0, 0, 0, (n - fr) / (2 * fr * n), 0, 0, -1, (fr + n) / (2 * fr * n)], iV = [...r, 0, ...u, 0, -F[0], -F[1], -F[2], 0, ...p, 1];
    cam.ivp = mul(iV, iP); cam.pos = p; cam.right = r; cam.F = F; cam.u = u; cam.g = g; cam.asp = asp;
  }
  const ray = (x, y) => { const b = cv.getBoundingClientRect(), a = ((x - b.left) / b.width * 2 - 1) * cam.asp / cam.g, c = (1 - (y - b.top) / b.height * 2) / cam.g, d = [0, 1, 2].map(i => cam.F[i] + cam.right[i] * a + cam.u[i] * c), l = W.len(d); return d.map(v => v / l); };
  const project = p => { const m = cam.vp, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w * .5 + .5, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w * .5 + .5, w]; };
  // 카메라를 마주 보고 불 한가운데를 지나는 면 위의 점
  function onPlane(x, y) { const d = ray(x, y), n = [Math.sin(cam.yaw), 0, Math.cos(cam.yaw)], t = -W.dot(cam.pos, n) / W.dot(d, n); return cam.pos.map((v, i) => v + d[i] * t); }

  // ---------- 불티 ----------
  const MAXS = 420, sp = [], sbuf = new Float32Array(MAXS * 8);
  function spark(p, v, size = 1, life = R(.7, 2.2)) { if (sp.length < MAXS) sp.push({ p: [...p], v, life, t: 0, s: R(.0007, .0017) * size, k: R(1.3, 3.2), ph: R(9) }); }
  function burst(p, n, pow) { for (let i = 0; i < n; i++) { const a = R(6.283), h = R(.2, 1) * pow; spark([p[0] + R(-.05, .05), p[1] + R(0, .04), p[2] + R(-.05, .05)], [Math.cos(a) * h * .55, R(.5, 1.7) * pow, Math.sin(a) * h * .55], 1, R(.5, 2.4)); } }
  function sparks(dt) {
    const lv = clamp(W.flame / 45, 0, 1), rate = (lv * 7 + W.bed * 1.5) * (1 + gust * 7); if (Math.random() < rate * dt) spark([R(-.14, .14), R(.1, .32), R(-.14, .14)], [R(-.2, .2), R(.5, 1.3), R(-.2, .2)]);
    let n = 0;
    for (let i = sp.length - 1; i >= 0; i--) {
      const s = sp[i]; s.t += dt; if (s.t > s.life || s.p[1] < 0) { sp.splice(i, 1); continue; }
      const r = Math.hypot(s.p[0], s.p[2]), up = 2.0 * lv * Math.exp(-r * r * 9) * Math.exp(-s.p[1] * .32), w = 5 + s.ph, sw = .5 + s.p[1] * .5;
      const f = [Math.sin(s.p[1] * w + time * 2.3 + s.ph) * sw - s.p[0] * .5 * lv + wind[0], up, Math.cos(s.p[1] * w * .8 + time * 1.9 + s.ph * 2) * sw - s.p[2] * .5 * lv + wind[2]];
      for (let k = 0; k < 3; k++) { s.v[k] += (f[k] - s.v[k]) * Math.min(1, s.k * dt); if (k === 1) s.v[1] -= .9 * dt; s.p[k] += s.v[k] * dt; }
    }
    for (const s of sp) { const u = 1 - s.t / s.life, o = n++ * 8; sbuf[o] = s.p[0]; sbuf[o + 1] = s.p[1]; sbuf[o + 2] = s.p[2]; sbuf[o + 3] = 2.6 * Math.pow(u, .8) * (.75 + .25 * Math.sin(time * 40 + s.ph * 7)); for (let k = 0; k < 3; k++) sbuf[o + 4 + k] = s.p[k] - s.v[k] * .014; sbuf[o + 7] = s.s; }
    return n;
  }

  // ---------- 동작 ----------
  let gust = 0, gustT = 0, steam = 0, matchS = null, held = null, lit = false, sayT = 0; const wind = [0, 0, 0];
  function say(t, s = 5) { $('say').textContent = t; $('say').style.opacity = 1; sayT = s; }
  const level = () => clamp(W.flame / 45, 0, 1.2);

  function strike() {
    if (matchS) return; Sound.start();
    if (W.logs.filter(l => l.mean > .3).length < 3 && W.big() < 2) { say('먼저 장작을 조금 더 넣어 주세요.'); if (!W.big()) { addLog(); setTimeout(addLog, 900); setTimeout(strike, 2600); return; } }
    if (W.logs.filter(l => l.twig && l.mean > .3).length < 2) for (let i = 0; i < 3 && W.logs.length < W.MAX; i++) W.logs.push(W.place(6 + i % 2, R(-.08, .08), R(-.02, .1), R(3.1), W.top(0, .05) + .06 + i * .05, R(.24, .32)));
    W.wet = 0; steam = 0;
    // 잔가지가 있는 곳에 불을 댄다
    const t = W.logs.filter(l => l.twig).sort((a, b) => a.a[1] - b.a[1])[0] || W.logs[0], q = t ? W.mixv(t.a, t.b, .5) : [0, .05, .05];
    matchS = { t: 0, to: q, from: [cam.pos[0] * .30 + cam.right[0] * .20, .34, cam.pos[2] * .30 + cam.right[2] * .20], lit: false };
    Sound.fx.match(); $('light').disabled = true; say('성냥을 그었어요. 잔가지에 불이 옮겨붙는 중이에요.', 7);
  }
  function stepMatch(dt) {
    const m = matchS; if (!m) return [0, 0, 0, 0];
    m.t += dt; const k = sm(.7, 2.3, m.t), p = W.mixv(m.from, m.to, k); p[1] += Math.sin(k * Math.PI) * .05 + .012; m.p = p;
    const I = sm(.16, .32, m.t) * (1 + 1.6 * Math.exp(-Math.pow((m.t - .36) / .1, 2))) * (1 - sm(5, 6, m.t));
    if (m.t > 2.1 && !m.lit) { m.lit = true; }
    if (m.t > 2.1) W.ignite(m.to, dt);
    if (m.t > 3.6 && !m.w) { m.w = 1; Sound.fx.catch(); }
    if (m.t > 6) { matchS = null; lit = true; }
    return [...p, I * .020 * (1 + .12 * Math.sin(time * 31) + .1 * Math.sin(time * 17))];
  }
  let flip = 0;
  function newLog(from) {
    const k = from ? from.kind : Math.floor(R(6)), y = cam.yaw + (flip++ % 2 ? R(.7, 1.15) : -R(.6, 1.1)), L = R(.48, .57);
    const l = W.make(k, [0, 0, 0], [L, 0, 0]); l.dir = [Math.cos(y), R(-.05, .05), -Math.sin(y)]; l.roll = R(6.28); return l;
  }
  const setLog = (l, c) => { for (let i = 0; i < 3; i++) { l.a[i] = l.pa[i] = c[i] - l.dir[i] * l.L / 2; l.b[i] = l.pb[i] = c[i] + l.dir[i] * l.L / 2; } l.c0 = c; };
  function room() {
    if (W.big() >= 9) { say('장작이 충분해요. 조금 타고 나면 더 넣어 주세요.'); return false; }
    if (W.logs.length >= W.MAX) { const t = W.logs.filter(l => l.twig || l.mean < .3).sort((a, b) => a.mean - b.mean)[0]; if (!t) { say('장작이 충분해요. 조금 타고 나면 더 넣어 주세요.'); return false; } W.logs.splice(W.logs.indexOf(t), 1); W.bedMass = Math.min(1, W.bedMass + .03); }
    return true;
  }
  function addLog(quiet) {
    if (held || !room()) return; const l = newLog(); l.held = 'auto'; l.t = 0;
    const x = R(-.07, .07), z = R(-.07, .07); l.to = [x, W.top(x, z) + l.r + .07, z]; l.from = [cam.right[0] * 1.15 + cam.pos[0] * .2, .75, cam.right[2] * 1.15 + cam.pos[2] * .2];
    setLog(l, l.from); W.logs.push(l); if (quiet !== true) say(lit || W.bed > .05 ? '장작을 얹었어요. 곧 불이 옮겨붙어요.' : '장작을 얹었어요.');
  }
  function stepHeld(dt) { for (const l of W.logs) if (l.held === 'auto') { l.t += dt / 1.25 * (l.quick || 1); const k = sm(0, 1, l.t), p = W.mixv(l.from, l.to, k); p[1] += Math.sin(k * Math.PI) * .16; setLog(l, p); if (l.t >= 1) { l.held = null; for (const x of [l.pa, l.pb]) x[1] += .0012; } } else if (l.held === 'hand') { const p = W.mixv(l.c0, l.to, 1 - Math.exp(-dt * 14)); setLog(l, p); } }
  function poke(p) {
    if (!p) p = [R(-.1, .1), .12, R(-.05, .12)]; const hot = W.bed + level(); Sound.start(); Sound.fx.crunch(.3 + .35 * Math.min(1, hot + .3), p[0]);
    for (const l of W.logs) { const c = W.mixv(l.a, l.b, .5), d = Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]); if (d < .24) { const f = (.24 - d) * .010; l.still = 0; const s = R(-1, 1); l.pa[1] -= f * (1 + s * .6); l.pb[1] -= f * (1 - s * .6); l.pa[0] += R(-f, f) * .7; l.pb[2] += R(-f, f) * .7; for (let i = 0; i < W.S; i++) if (l.q[i] > .1) l.q[i] = Math.min(1, l.q[i] + .10); l.ash = l.ash.map(a => a * .72); } }
    if (hot > .04) { burst([p[0], Math.max(.08, p[1]), p[2]], Math.round(clamp(25 + hot * 90, 20, 130)), 1.15); W.bed = Math.min(1, W.bed + .08 * hot); gust = Math.max(gust, .5); } else say('아직 불씨가 없어요.');
  }
  function blow() { Sound.start(); Sound.fx.blow(1.9); gustT = 1.7; if (W.bed + level() < .03) say('바람만 스쳐 갔어요. 먼저 불을 붙여 주세요.'); }
  function water() {
    if (W.bed + level() < .03) { say('이미 꺼져 있어요.'); return; }
    Sound.start(); Sound.fx.water(); W.wet = 1; steam = 1; lit = false; matchS = null; say('치익, 불이 꺼졌어요. 다시 붙일 수 있어요.', 7);
  }
  W.on.impact = (l, v, p) => { Sound.fx.impact(v, l.twig, p[0]); if (v > .5 && !l.twig && W.bed + level() > .12) { burst(p, Math.round(10 + v * 28 * Math.min(1, level() + W.bed)), .8 + v * .22); if (v > .9) Sound.fx.crunch(.16, p[0]); } };

  // ---------- 포인터 ----------
  const ptr = new Map(); let pinch = 0, moved = 0;
  function pickPile(x, y) { const d = ray(x, y); let best = null, bt = 9; for (const l of W.pile) { if (l.gone) continue; const e = cam.pos.map((v, i) => v + d[i] * 6), [s, t] = W.closest(cam.pos, e, l.a, l.b), g = W.len(W.sub(W.mixv(cam.pos, e, s), W.mixv(l.a, l.b, t))); if (g < l.r * 1.15 && s < bt) { bt = s; best = l; } } return best; }
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; panels();
    const l = ptr.size === 1 && pickPile(e.clientX, e.clientY);
    if (l && room()) { Sound.start(); const n = newLog(l); n.held = 'hand'; const c = W.mixv(l.a, l.b, .5); setLog(n, c); n.to = [c[0], c[1] + .1, c[2]]; n.src = l; l.gone = true; W.logs.push(n); held = n; Sound.fx.impact(.5, false, .6); say('불 위로 끌고 가서 놓으세요.'); }
    cv.classList.add('hold');
  });
  cv.addEventListener('pointermove', e => {
    if (!ptr.has(e.pointerId)) { cv.classList.toggle('log', !!pickPile(e.clientX, e.clientY)); return; }
    const o = ptr.get(e.pointerId), dx = e.clientX - o[0], dy = e.clientY - o[1]; ptr.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
    if (held) { const p = onPlane(e.clientX, e.clientY); held.to = [clamp(p[0], -1.1, 1.1), clamp(p[1], .10, .95), clamp(p[2], -1.1, 1.1)]; const r = Math.hypot(p[0], p[2]); if (r < .3) held.to[1] = Math.max(held.to[1], W.logs.length > 1 ? topOthers(held, held.to) + held.r + .02 : .1); return; }
    if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) cam.tdist = clamp(cam.tdist * pinch / d, 1.35, 3.6); pinch = d; return; }
    cam.tyaw -= dx * .0045; cam.tpitch = clamp(cam.tpitch + dy * .003, .05, .95);
  });
  const topOthers = (h, p) => { const i = W.logs.indexOf(h); W.logs.splice(i, 1); const y = W.top(p[0], p[2]); W.logs.splice(i, 0, h); return y; };
  function up(e) {
    if (!ptr.has(e.pointerId)) return; ptr.delete(e.pointerId); pinch = 0; cv.classList.remove('hold');
    if (held) {
      const l = held, r = Math.hypot(l.to[0], l.to[2]); held = null;
      const back = l.src; setTimeout(() => { back.gone = false; }, 1500);
      const far = r > .34 || moved < 12, x = far ? R(-.07, .07) : l.to[0] * .7, z = far ? R(-.07, .07) : l.to[2] * .7;
      // 손을 놓은 자리에서 불 위까지 이어서 내려놓는다
      l.held = 'auto'; l.t = 0; l.from = l.c0; l.to = [x, topOthers(l, [x, 0, z]) + l.r + .07, z]; if (!far) { l.quick = 2.6; say(lit || W.bed > .05 ? '장작을 얹었어요. 곧 불이 옮겨붙어요.' : '장작을 얹었어요.'); }
      return;
    }
    if (moved < 8 && e.type === 'pointerup') { const p = onPlane(e.clientX, e.clientY); if (Math.hypot(p[0], p[2]) < .42 && p[1] < .95 && p[1] > -.1) { if (W.bed + level() < .03 && !matchS) strike(); else poke([p[0] * .7, clamp(p[1], .05, .35), p[2] * .7]); } }
  }
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); cam.tdist = clamp(cam.tdist * Math.exp(e.deltaY * .0008), 1.35, 3.6); }, { passive: false });

  // ---------- 화면 조작 ----------
  function panels(id) { for (const [b, p] of [['snd', 'psnd'], ['med', 'pmed']]) { const on = id === p && !$(p).classList.contains('on'); $(p).classList.toggle('on', on); $(b).setAttribute('aria-expanded', on); } }
  $('light').onclick = strike; $('add').onclick = () => { Sound.start(); addLog(); }; $('poke').onclick = () => poke(); $('blow').onclick = blow; $('water').onclick = water;
  $('snd').onclick = () => { Sound.start(); panels('psnd'); }; $('med').onclick = () => med ? endMed(false) : panels('pmed');
  $('fs').onclick = () => { const d = document; (d.fullscreenElement ? d.exitFullscreen() : d.documentElement.requestFullscreen?.() || Promise.reject()).catch(() => say('이 화면에서는 전체 화면을 쓸 수 없어요.')); };
  document.addEventListener('fullscreenchange', () => { $('fs').textContent = document.fullscreenElement ? '창으로 보기' : '전체 화면'; });
  for (const k of ['fire', 'night', 'wind']) { const el = $('v-' + k); el.value = store.get('v.' + k, Sound.vol[k]); Sound.setVol(k, +el.value); el.oninput = () => { Sound.setVol(k, +el.value); store.set('v.' + k, +el.value); }; }
  addEventListener('keydown', e => { idle = 0; if (e.target.closest('input')) return; if (e.key === 'Escape') { panels(); if (med) endMed(false); } if (e.ctrlKey || e.metaKey || e.altKey) return; const f = { l: strike, a: () => { Sound.start(); addLog(); }, p: () => poke(), b: blow }[e.key.toLowerCase()]; if (f) f(); });

  // ---------- 명상 ----------
  let mins = store.get('mins', 10), med = null, idle = 0;
  function drawMins() { $('mins').replaceChildren(...[5, 10, 20, 30].map(m => { const b = document.createElement('button'); b.textContent = m + '분'; b.setAttribute('aria-pressed', m === mins); b.onclick = () => { mins = m; store.set('mins', m); drawMins(); }; return b; })); }
  drawMins(); $('o-breath').checked = store.get('breath', true); $('o-breath').onchange = e => store.set('breath', e.target.checked);
  $('go').onclick = () => { Sound.start(); panels(); med = { end: performance.now() + mins * 6e4, t: 0, breath: $('o-breath').checked, keep: $('o-keep').checked, add: 0 }; $('med').textContent = '명상 끝내기'; Sound.fx.bowl(); if (W.bed + level() < .05) strike(); else say('편안히 앉아 불을 바라보세요.'); idle = 2; };
  function endMed(done) { med = null; $('med').textContent = '명상'; $('left').textContent = ''; $('breath').style.opacity = 0; if (done) { Sound.fx.bowl(); setTimeout(() => Sound.fx.bowl(.16), 4200); idle = 0; say('명상이 끝났어요. 천천히 돌아오세요.', 12); } }
  function stepMed(dt) {
    if (!med) return; med.t += dt; const s = Math.max(0, Math.ceil((med.end - performance.now()) / 1000)); $('left').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (!s) return endMed(true);
    med.add -= dt; if (med.keep && med.add < 0 && lit && level() < .55) { addLog(true); med.add = 40; }
    if (med.breath && med.t > 6) { const c = (med.t - 6) % 11, w = c < 4.5 ? '들이쉬고' : '내쉬고', el = $('breath'); if (el.textContent !== w && (c < .3 || (c > 4.5 && c < 4.8) || !el.textContent)) el.textContent = w; el.style.opacity = (c < 3 || (c > 4.6 && c < 9.4)) ? .8 : 0; }
  }
  for (const ev of ['pointermove', 'pointerdown', 'focusin']) addEventListener(ev, () => { idle = 0; });

  // ---------- 매 프레임 ----------
  let last = 0, ft = 16, slow = 0, warm = 0, exposure = 1, bedC = [0, 0, 0], frames = 0;
  function size() {
    const d = Math.min(devicePixelRatio || 1, 2), w = innerWidth * d, h = innerHeight * d, k = Math.min(1, Math.sqrt(tier.px * quality / (w * h)));
    const a = Math.max(2, Math.round(w * k)), b = Math.max(2, Math.round(h * k)); if (cv.width !== a || cv.height !== b) { cv.width = a; cv.height = b; } Scene.resize(a, b, tier.vs);
  }
  function simulate(dt) {
    time += dt; stepHeld(dt); W.physics(dt);
    gustT = Math.max(0, gustT - dt); gust += ((gustT > 0 ? 1 : 0) - gust) * Math.min(1, dt * (gustT > 0 ? 4 : 1.6)); W.air = 1 + gust * .35;
    const d = .10 * Math.sin(time * .23) + .07 * Math.sin(time * .61 + 2); wind[0] = d - Math.sin(cam.yaw) * gust * .34; wind[2] = .07 * Math.sin(time * .37 + 1) - Math.cos(cam.yaw) * gust * .34;
    steam = Math.max(0, steam - dt * .22);
    burnAcc += dt; if (burnAcc > .1) { W.burn(burnAcc); burnAcc = 0; }
    const m = stepMatch(dt), n = W.logs.length, A = new Float32Array(56), B = new Float32Array(56);
    W.logs.forEach((l, i) => { A.set([...l.a, l.r0], i * 4); B.set([...l.b, W.wet > 0 ? .4 * W.wet : 0], i * 4); });
    gl.bindTexture(gl.TEXTURE_2D, W.ftex.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 16, 16, gl.RGBA, gl.FLOAT, W.flameState());
    Sim.step(dt, time, { A, B, count: n, state: W.ftex, bed: [0, 0, 0, sm(.12, .7, W.bed) * .9], match: matchS && matchS.t > 2.2 ? [...matchS.to, .7 * (1 - sm(4.5, 6, matchS.t))] : [0, 0, 0, 0], air: (1 - Math.min(1, W.wet * 1.4)) * Math.min(1, Math.pow(42 / Math.max(1, W.flame), .55)), wind: wind.map(v => v * 5.5), burn: 2.9 - .3 * clamp(level(), 0, 1) + gust * .4, steam, iters: tier.iters });
    frameState.match = m; frameState.sparkN = sparks(dt);
  }
  const frameState = { match: [0, 0, 0, 0], sparkN: 0, sparks: sbuf };
  function frame(now) {
    requestAnimationFrame(frame); const raw = now - last; if (raw < 14 && last) return; last = now; const dt = Math.min(raw / 1000, .05);
    size(); updateCam(dt); simAcc = Math.min(simAcc + dt, .05); let k = 0; while (simAcc >= 1 / 62 && k < 2) { const s = Math.min(simAcc, 1 / 40); simulate(s); simAcc -= s; k++; }
    if (!k) return;
    draw(dt);
    Sound.update(dt, level(), W.bed, gust, steam * .9, (a, pan) => burst([pan * .3, R(.08, .25), R(-.05, .1)], Math.round(4 + a * 9), .9 + a * .2));
    stepMed(dt); idle += dt; if (!matchS && $('light').disabled) $('light').disabled = false; const off = W.bed + level() < .05 && !matchS; if ($('light').hidden === off) $('light').hidden = !off;
    if (off && lit && W.wet <= 0 && W.boost < .3) { lit = false; say('불이 사그라졌어요. 장작을 넣고 다시 붙여 보세요.', 8); }
    if (sayT > 0 && (sayT -= dt) <= 0) $('say').style.opacity = 0;
    document.body.classList.toggle('idle', idle > (med ? 3.5 : 6) && !off && !$('psnd').classList.contains('on') && !$('pmed').classList.contains('on'));
    adapt(raw);
  }
  // 화면 주사율이 잠시 느려진 것인지, 그래픽이 정말 버거운 것인지 직접 재서 가린다
  function gpuCost() {
    const px = new Uint8Array(4), sync = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }; let b = 99;
    for (let i = 0; i < 2; i++) { sync(); const t = performance.now(); draw(.001); sync(); b = Math.min(b, performance.now() - t); } return b + 3;
  }
  // 느린 기기에서는 해상도와 격자를 낮춰 부드러움을 지킨다
  function adapt(raw) {
    if (++frames < 60 || raw > 120) return; ft += (raw - ft) * .04; if (ft > 24) slow++; else slow = Math.max(0, slow - 2);
    if (slow > 70) { slow = 0; ft = 16; frames = 0; if (gpuCost() < 19) return; if (quality > .6) quality *= .72; else { const i = TIERS.indexOf(tier); if (i > 0) { tier = TIERS[i - 1]; quality = 1; Sim.alloc(tier.n); } } }
  }
  function draw(dt) {
    Sim.light(.55); const lv = level(), fl = .9 + .1 * Math.sin(time * 1.7) * Math.sin(time * .9);
    const b = W.bed * W.bed * (.6 + .4 * W.bedMass) * fl * .17 * (1 + gust * .6); bedC = [b, b * .24, b * .035];
    // 눈이 어둠에 익듯 노출이 천천히 따라간다
    const te = 1.15 + 3.2 * Math.exp(-(lv * 7 + W.bed * 2.2 + (frameState.match[3] * 26))); exposure += (te - exposure) * Math.min(1, dt * .9);
    const c = project([0, .55, 0]), o = project([0, .95, 0]), sc = Math.abs(o[1] - c[1]) / .4;
    const m = matchS && matchS.p, md = m && [cam.right.map((v, i) => v * .72 - cam.F[i] * .45 + (i === 1 ? .42 : 0))][0], ml = md && W.len(md), X = md && md.map(v => v / ml), Z = X && [X[1] * 0 - X[2], 0, X[0]], zl = Z && W.len(Z), z = Z && Z.map(v => v / zl), y = z && [z[1] * X[2] - z[2] * X[1], z[2] * X[0] - z[0] * X[2], z[0] * X[1] - z[1] * X[0]];
    warm = Math.min(1, warm + dt * .5); const dk = .14 + .86 * clamp((exposure - 1) / 3.2, 0, 1);
    Scene.render({ ...frameState, cam, time, fireK: 210, gust, moonDir: [-.42, .76, .50], moon: [.20, .27, .40].map(v => v * dk), amb: [.012, .016, .024].map(v => v * dk), bedC, matchR: m && matchS.t < 6 ? [...X, ...y, ...z] : null, exposure, steps: tier.steps, haze: Math.min(1, lv * 1.1 + W.bed * .3), hazeC: [c[0], c[1], .24 * sc, .5 * sc], fade: warm });
  }

  async function boot() {
    try { gl = GLX.init(cv); } catch { $('msg').textContent = '이 브라우저나 기기에서는 3D 그래픽(WebGL2)을 쓸 수 없어요. 최신 크롬이나 사파리에서 열어 주세요.'; return; }
    await new Promise(r => setTimeout(r, 60));
    const mob = /Android|iPhone|iPad/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && innerWidth < 900);
    const ext = gl.getExtension('WEBGL_debug_renderer_info'), name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
    tier = TIERS[mob ? 0 : /Intel|UHD|Iris|SwiftShader|llvmpipe|Basic Render/i.test(name) ? 1 : 2];
    noise = Materials.noise3D(); W.setup(); Sim.init(tier.n, noise); // 사진 재질을 기다리되, 4초가 넘으면 먼저 시작하고 도착했을 때 바꿔 끼운다
    let started = false; const load = Materials.photos(p => { if (!started) $('msg').textContent = `장작을 쌓고 있어요 ${Math.round(p * 100)}%`; });
    const ph = await Promise.race([load, new Promise(r => setTimeout(r, 4000))]); started = true; Scene.init(noise, Materials.bake(1024, ph || {}));
    $('msg').textContent = '밤을 준비하고 있어요'; await new Promise(r => setTimeout(r, 30));
    size(); updateCam(.016); simulate(1 / 60); draw(.016);
    // 이 기기가 한 프레임에 얼마나 걸리는지 재서 화질을 고른다
    const px = new Uint8Array(4), probe = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    let best = 99, tries = 0;
    for (let k = 0; k < 4; k++) { probe(); const t = performance.now(); for (let i = 0; i < 3; i++) { simulate(1 / 60); draw(.016); } probe(); best = Math.min(best, (performance.now() - t) / 3); if (best < 24) break; if (++tries < 4) { k--; continue; } best = 99; tries = 0; const i = TIERS.indexOf(tier); if (i > 0) { tier = TIERS[i - 1]; Sim.alloc(tier.n); } else quality = Math.max(.35, quality * .7); size(); }
    warm = 0;
    say('불 붙이기를 누르거나 가운데 장작을 누르세요.', 1e9); $('load').classList.add('off'); requestAnimationFrame(frame);
    if (!ph) load.then(p => { if (Object.keys(p).length) Scene.swap(Materials.bake(1024, p)); });
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); location.reload(); });
  }
  boot().catch(e => { console.error(e); $('msg').textContent = '화면을 만들지 못했어요. 새로고침하거나 다른 브라우저에서 열어 주세요.'; });
  window.campfire = { W, cam, get tier() { return tier; }, get ft() { return ft; }, get quality() { return quality; }, strike, addLog, poke, blow, water, simulate, draw, set exposure(v) { exposure = v; warm = 1; } };
}
