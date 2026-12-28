// 모닥불 소리 합성: 낮게 우는 불길, 쉭 하는 김, 탁탁 튀는 장작
const Sound = (() => {
  let ac, master, bus = {}, bank = {}, src = {}, ready = false, next = 0, excite = 0, lap = 0, last = 0, seen = 0, now = null;
  const vol = { fire: .85, night: .35, wind: .25 };
  const R = (a, b) => a + Math.random() * (b - a);

  function render(sec, fn, ch = 1) { const n = Math.ceil(sec * ac.sampleRate), b = ac.createBuffer(ch, n, ac.sampleRate); for (let c = 0; c < ch; c++) fn(b.getChannelData(c), ac.sampleRate, c, n); return b; }
  function finish(d, peak = .9) { let m = 1e-6, dc = 0; for (const v of d) dc += v; dc /= d.length; for (let i = 0; i < d.length; i++) { d[i] -= dc; m = Math.max(m, Math.abs(d[i])); } const N = d.length, f = Math.min(N, 200); for (let i = 0; i < N; i++) d[i] *= peak / m * (i > N - f ? (N - i) / f : 1); }

  // 장작이 튀는 소리: 섬유가 터지는 순간의 압력 파열.
  // 음정이 있는 울림을 넣으면 물방울처럼 들리므로, 아주 짧은 잡음 파열만 겹쳐 만든다.
  function burstNoise(d, sr, s, tau, a) {
    const n = Math.min(d.length - s, Math.ceil(tau * sr * 9)), k = 1 / (tau * sr), sg = Math.random() < .5 ? -1 : 1, w = 1 + Math.floor(R(1, 4));
    for (let i = 0; i < n; i++) d[s + i] += ((Math.random() * 2 - 1) * Math.exp(-i * k) + (i < w ? sg * 1.1 : 0)) * a;
  }
  // 완만한 1차 필터만 쓴다 (공진 없음)
  function tilt(d, sr, lo, hi) {
    const a = 1 - Math.exp(-6.2832 * hi / sr), b = 1 - Math.exp(-6.2832 * lo / sr); let l = 0, h = 0;
    for (let i = 0; i < d.length; i++) { l += (d[i] - l) * a; h += (l - h) * b; d[i] = l - h; }
  }
  function crackle(size) {
    return render([.022, .055, .20][size], (d, sr, c, n) => {
      const tau = [R(.00025, .0011), R(.0006, .0026), R(.0014, .0048)][size];
      burstNoise(d, sr, 0, tau, 1);
      // 한 번 터질 때 잔섬유가 불규칙하게 잇따라 끊어진다
      const k = [Math.random() < .4 ? 1 : 0, Math.floor(R(1, 6)), Math.floor(R(7, 24))][size], span = [.004, .013, .038][size];
      for (let i = 0; i < k; i++) { const t = -Math.log(1 - Math.random()) * span * .5, q = Math.floor((t + .0006) * sr); if (q < n - 40) burstNoise(d, sr, q, tau * R(.15, .7), Math.pow(Math.random(), 1.8) * .8 * Math.exp(-t / span * .7)); }
      tilt(d, sr, [1100, 520, 210][size] * R(.7, 1.4), [11000, 8200, 6200][size] * R(.6, 1.35));
      if (size === 2) { // 굵은 장작이 '탁' 하고 갈라질 때의 묵직한 바탕
        let lp = 0, l2 = 0; const e = 1 / (R(.005, .011) * sr); for (let i = 0; i < n; i++) { lp += ((Math.random() * 2 - 1) - lp) * .075; l2 += (lp - l2) * .12; d[i] += l2 * 3.4 * Math.exp(-i * e) * Math.min(1, i / 12); }
      }
      finish(d);
    });
  }
  // 쉬지 않고 자잘하게 바스락거리는 바탕
  function bed(sec, rate) {
    return render(sec, (d, sr, c, n) => {
      for (let t = 0; t < sec - .03; t += -Math.log(1 - Math.random()) / rate) burstNoise(d, sr, Math.floor(t * sr), R(.00012, .0009), Math.min(1, .05 * Math.exp(Math.pow(Math.random(), 1.6) * 3)));
      tilt(d, sr, 1300, 9000); finish(d, .8);
    }, 2);
  }
  // 장작끼리 부딪는 둔탁한 소리: 빨리 죽는 낮은 잡음과 겉면이 긁히는 소리
  function thud() {
    return render(.26, (d, sr, c, n) => {
      const f = R(260, 420), tb = R(.010, .017), ts = R(.003, .007); let a = 0, b = 0, h = 0; const k1 = 1 - Math.exp(-6.2832 * f / sr), k2 = 1 - Math.exp(-6.2832 * f * 1.4 / sr);
      for (let i = 0; i < n; i++) { const t = i / sr, w = Math.random() * 2 - 1; a += (w - a) * k1; b += (a - b) * k2; h += (w - h) * .35; d[i] = (b * 7 * Math.exp(-t / tb) + h * .55 * Math.exp(-t / ts)) * Math.min(1, t * 2500); }
      for (let i = 0; i < 7; i++) burstNoise(d, sr, Math.floor(R(.004, .07) * sr), R(.0004, .002), R(.02, .12)); finish(d);
    });
  }
  // 숯을 뒤적일 때 바스러지는 소리
  function crunch() {
    return render(.8, (d, sr, c, n) => {
      for (let k = 0; k < 210; k++) { const u = Math.pow(Math.random(), 1.4) * .9; burstNoise(d, sr, Math.floor(u * n), R(.0003, .0035), Math.pow(Math.random(), 3.2) * Math.exp(-u * 1.9)); }
      tilt(d, sr, 420, 6500); finish(d);
    });
  }
  function noiseLoop(sec, color) {
    const cut = Math.floor(ac.sampleRate * .5), long = render(sec + .5, (d, sr, c, n) => {
      let b0 = 0, b1 = 0, b2 = 0, br = 0;
      for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (color === 'white') d[i] = w; else if (color === 'pink') { b0 = .99765 * b0 + w * .099046; b1 = .963 * b1 + w * .2965164; b2 = .57 * b2 + w * 1.0526913; d[i] = b0 + b1 + b2 + w * .1848; } else { br = br * .9975 + w * .05; d[i] = br; } }
      // 끝에 남는 0.5초를 앞머리에 겹쳐, 되돌아가는 지점이 이어지게 한다
      const f = cut; for (let i = 0; i < f; i++) { const t = i / f; d[i] = d[i] * Math.sqrt(t) + d[n - f + i] * Math.sqrt(1 - t); }
      let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < n; i++) d[i] *= .9 / m;
    }, 2);
    const out = ac.createBuffer(2, long.length - cut, ac.sampleRate); for (let c = 0; c < 2; c++) out.copyToChannel(long.getChannelData(c).subarray(0, long.length - cut), c); return out;
  }
  // 공터의 짧은 울림
  function space() { return render(1.1, (d, sr, c, n) => { let lp = 0; for (let k = 0; k < 26; k++) d[Math.floor(R(.003, .07) * sr)] += R(-.16, .16); for (let i = 0; i < n; i++) { const t = i / sr; lp += ((Math.random() * 2 - 1) - lp) * (.5 * Math.exp(-t * 3) + .05); d[i] += lp * Math.exp(-t * 7.5) * .10; } }, 2); }

  // 귀뚜라미 한 마리: 울음 간격과 세기가 매번 다르고, 가끔 한참 쉰다
  function cricket(f, pulses, rate, gap) {
    return render(R(19, 27), (d, sr, c, n) => {
      for (let s = R(0, gap); s < n / sr - pulses * rate * 1.3; s += pulses * rate + gap * R(.7, 1.6) + (Math.random() < .12 ? R(1.5, 4) : 0)) {
        const amp = R(.55, 1), ff = f * R(.992, 1.008), w = rate * .8;
        for (let p = 0; p < pulses; p++) for (let i = 0, q = Math.floor((s + p * rate) * sr); i < w * sr && q + i < n; i++) { const t = i / sr, e = Math.pow(Math.sin(Math.PI * t / w), 2); d[q + i] += Math.sin(6.283 * ff * (1 - .012 * t / w) * t) * e * amp * (.55 + .45 * Math.min(1, p / 2)); }
      }
    });
  }

  const node = (t, o = {}) => { const n = ac['create' + t](); for (const k in o) n[k] instanceof AudioParam ? n[k].value = o[k] : n[k] = o[k]; return n; };
  const chain = (...n) => { for (let i = 1; i < n.length; i++) n[i - 1].connect(n[i]); return n[n.length - 1]; };
  const loop = (buf, rate = 1) => { const s = node('BufferSource', { buffer: buf, loop: true, playbackRate: rate }); s.start(0, Math.random() * buf.duration); return s; };

  function start() {
    if (ac) { ac.resume(); return; }
    // 대화용 최소 지연 대신 여유 있는 버퍼를 써서 컴퓨터가 바빠도 끊기지 않게 한다
    ac = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: .05 }); ac.resume();
    master = node('Gain', { gain: .0001 });
    // 큰 소리가 날 때 바탕 소리까지 눌리지 않도록, 봉우리만 그 순간 둥글린다
    const curve = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = i / 1024 - 1, y = Math.abs(x); curve[i] = Math.sign(x) * (y < .5 ? y : .5 + .45 * Math.tanh((y - .5) / .45)); }
    const comp = node('WaveShaper', { curve, oversample: '2x' });
    chain(master, comp, ac.destination); master.gain.setTargetAtTime(.9, ac.currentTime, .5);
    const rev = node('Convolver', { buffer: space() }); chain(rev, node('Gain', { gain: .55 }), master);
    for (const k of ['fire', 'night', 'wind']) { bus[k] = node('Gain', { gain: vol[k] }); bus[k].connect(master); }
    bus.dry = node('Gain'); bus.dry.connect(bus.fire); bus.wet = node('Gain', { gain: .8 }); bus.fireSend = bus.wet; bus.dry.connect(bus.wet); chain(bus.wet, rev);
    bank = { c0: Array.from({ length: 48 }, () => crackle(0)), c1: Array.from({ length: 48 }, () => crackle(1)), c2: Array.from({ length: 32 }, () => crackle(2)), thud: Array.from({ length: 6 }, thud), crunch: Array.from({ length: 3 }, crunch) };
    const brown = noiseLoop(11, 'brown'), pink = noiseLoop(9, 'pink'), white = noiseLoop(7, 'white'); bank.white = white; bank.pink = pink; bank.brown = brown;
    const layer = (b, rate, type, f, q, dst = bus.fire) => { const fl = node('BiquadFilter', { type, frequency: f, Q: q }), g = node('Gain', { gain: 0 }); chain(loop(b, rate), fl, g, dst); return { fl, g }; };
    src.roar = layer(brown, 1, 'lowpass', 190, .5); src.flut = layer(pink, .8, 'bandpass', 330, .7); src.breath = layer(pink, 1, 'bandpass', 950, .5); src.hiss = layer(white, 1, 'highpass', 4200, .4); src.sizz = layer(white, .93, 'bandpass', 6400, 1.2);
    src.bed = layer(bed(13, 85), 1, 'highpass', 500, .3, bus.dry); src.wind1 = layer(pink, .6, 'bandpass', 380, .8, bus.wind); src.wind2 = layer(pink, .83, 'bandpass', 900, 1.1, bus.wind); src.windL = layer(brown, .7, 'lowpass', 140, .3, bus.wind); src.windL.g.gain.value = .35;
    // 거리와 위치가 다른 풀벌레 여러 마리
    [[4350, 3, .042, .52, -.7, .030], [4620, 4, .036, .71, .55, .022], [4180, 3, .046, .93, .15, .012], [4900, 2, .040, .60, -.3, .010], [5250, 26, .017, 1.9, .85, .010], [3900, 3, .050, 1.25, -.95, .012]].forEach(([f, p, r, g, pan, a]) => { const s = loop(cricket(f, p, r, g), R(.98, 1.02)); const pn = node('StereoPanner', { pan }), gn = node('Gain', { gain: a }), lp = node('BiquadFilter', { type: 'lowpass', frequency: 6500 }); chain(s, lp, gn, pn, bus.night); const l = node('Oscillator', { frequency: R(.02, .06) }), lg = node('Gain', { gain: a * .6 }); chain(l, lg, gn.gain); l.start(); pn.connect(rev); });
    ready = true; next = ac.currentTime + .1; last = ac.currentTime; setInterval(tick, 100);
  }
  function shot(b, { gain = 1, pan = 0, rate = 1, at = 0, dst, lp } = {}) {
    if (!ready) return; const s = node('BufferSource', { buffer: b, playbackRate: rate }), g = node('Gain', { gain }), p = node('StereoPanner', { pan: Math.max(-1, Math.min(1, pan)) });
    const c = [s]; if (lp) c.push(node('BiquadFilter', { type: 'lowpass', frequency: lp })); chain(...c, g, p, dst || bus.dry); s.start(Math.max(ac.currentTime, at));
  }
  const pick = a => a[Math.floor(Math.random() * a.length)];

  // 매 프레임에는 불의 상태만 적어 둔다 (level 0..1 불길, ember 0..1 숯불)
  function update(dt, level, ember, gust, wet, onPop) { now = { level, ember, gust, wet, onPop }; if (ready) seen = ac.currentTime; }

  // 소리는 화면과 따로 0.1초마다 앞날을 예약한다. 화면이 밀리거나 탭이 가려져도 비지 않는다
  function tick() {
    if (!ready || !now || ac.state !== 'running') return; const t = ac.currentTime, dt = Math.min(.25, t - last), set = (p, v, k = .15) => p.setTargetAtTime(v, t, k); last = t;
    if (t - seen > .6) { now.wet *= .6; now.gust *= .6; }
    const { level, ember, gust, wet, onPop } = now, ahead = document.hidden ? 1.8 : .5;
    // 불길이 펄럭이는 느린 요동
    lap = lap * Math.exp(-dt * 1.6) + (Math.random() - .5) * Math.sqrt(dt) * 1.1; const w = Math.max(.6, 1 + lap * .4), L = Math.min(1, level);
    set(src.roar.g.gain, .24 * Math.pow(L, .8) * w * (1 + gust)); set(src.roar.fl.frequency, 170 + 170 * L * w + gust * 160);
    set(src.flut.g.gain, .30 * Math.pow(L, .7) * w * (1 + gust * 1.2)); set(src.breath.g.gain, .165 * Math.pow(L, .7) * w + .018 * ember + gust * .09);
    set(src.bed.g.gain, .24 * Math.pow(L, .6) + .14 * ember, .3); set(src.hiss.g.gain, .016 * Math.pow(L, .7) + .006 * ember + gust * .012); set(src.sizz.g.gain, .005 * L + wet * .16, wet > .1 ? .08 : .3);
    const br = .5 + .5 * Math.sin(t * .11) * Math.sin(t * .043 + 1); set(src.wind1.g.gain, .05 + .20 * br * br, .8); set(src.wind1.fl.frequency, 300 + 260 * br, .8); set(src.wind2.g.gain, .05 * br * br * br, .9);
    // 튀는 소리: 한 번 튀면 잠시 더 잘 튄다 (군집을 이루는 불규칙 사건)
    next = Math.max(next, t + .02);
    while (next < t + ahead) {
      const lam = (1.1 + 8.5 * L + 2.6 * ember) * (L + ember > .02 ? 1 : 0) * (.35 + excite); if (lam <= 0) { next = t + ahead; break; }
      const wait = -Math.log(1 - Math.random()) / Math.max(.4, lam); next += wait; excite *= Math.exp(-wait * 2.6); const u = Math.random(), a = Math.exp(R(-1, 1) * 1.15 + (Math.random() + Math.random() - 1) * .9), pan = R(-.45, .45);
      if (L + ember < .03) continue;
      if (u < .70) shot(pick(bank.c0), { gain: .13 * a, pan, rate: R(.7, 1.35), at: next }); else if (u < .955) { shot(pick(bank.c1), { gain: .27 * a, pan, rate: R(.7, 1.3), at: next }); excite += .35; }
      else { shot(pick(bank.c2), { gain: .52 * Math.min(a, 1.9), pan, rate: R(.75, 1.25), at: next }); excite += 1.5; if (onPop) setTimeout(onPop, Math.max(0, (next - t) * 1000), a, pan); }
      excite = Math.min(excite, 3.5);
    }
  }
  function env(b, type, f0, f1, q, g, a, dur, dst) { if (!ready) return; const t = ac.currentTime, s = loop(b), fl = node('BiquadFilter', { type, frequency: f0, Q: q }), gn = node('Gain', { gain: 0 }); chain(s, fl, gn, dst || bus.dry); fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur); gn.gain.linearRampToValueAtTime(g, t + a); gn.gain.exponentialRampToValueAtTime(.0004, t + dur); s.stop(t + dur + .05); }
  const fx = {
    match() { env(bank.white, 'bandpass', 2400, 5200, 1.1, .30, .05, .26); for (let i = 0; i < 26; i++) shot(pick(bank.c0), { gain: R(.02, .10), rate: R(1, 1.8), at: ac.currentTime + R(0, .22) }); setTimeout(() => { env(bank.white, 'bandpass', 5200, 1300, .6, .34, .05, .75); env(bank.pink, 'lowpass', 900, 240, .4, .30, .06, .6); }, 190); },
    impact(v, twig, pan) { shot(pick(bank.thud), { gain: Math.min(1, v * .34) * (twig ? .22 : .8), rate: twig ? R(1.9, 2.6) : R(.85, 1.2), pan, lp: 900 + v * 1500 }); },
    crunch(g = .5, pan = 0) { shot(pick(bank.crunch), { gain: g, rate: R(.8, 1.15), pan }); },
    catch() { env(bank.pink, 'lowpass', 260, 620, .5, .26, .35, 1.7); },
    blow(d = 1.6) { env(bank.pink, 'bandpass', 520, 780, .5, .22, .35, d, bus.fire); },
    water() { env(bank.white, 'highpass', 1500, 3800, .4, .42, .06, 4.2); env(bank.pink, 'bandpass', 700, 1900, .5, .5, .10, 1.5); env(bank.brown, 'lowpass', 500, 120, .4, .5, .05, 1.1); for (let i = 0; i < 90; i++) shot(pick(bank.c0), { gain: R(.02, .10), rate: R(.6, 1.5), at: ac.currentTime + Math.pow(Math.random(), 1.6) * 4, pan: R(-.5, .5) }); },
    // 싱잉볼: 살짝 어긋난 배음이 맥놀이를 만든다
    bowl(g = .22) { if (!ready) return; const t = ac.currentTime; [[1, 1, 9], [1.003, .8, 9], [2.71, .5, 6], [2.718, .4, 6], [5.12, .22, 3.4], [8.21, .09, 1.7]].forEach(([m, a, d]) => { const o = node('Oscillator', { frequency: 196 * m }), gn = node('Gain', { gain: 0 }); chain(o, gn, master); gn.gain.linearRampToValueAtTime(a * g, t + .025); gn.gain.exponentialRampToValueAtTime(.0002, t + d); o.start(t); o.stop(t + d + .1); }); },
  };
  function setVol(k, v) { vol[k] = v; if (ready) bus[k].gain.setTargetAtTime(v, ac.currentTime, .1); }
  function mute(m) { if (ready) master.gain.setTargetAtTime(m ? 0 : .9, ac.currentTime, .15); }
  return { start, update, tick, fx: new Proxy(fx, { get: (o, k) => (...a) => ready && o[k] && o[k](...a) }), setVol, vol, mute, get ready() { return ready; }, get ac() { return ac; }, get _master() { return master; } };
})();
