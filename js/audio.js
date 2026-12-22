// 声音引擎：所有音效和音乐都用 WebAudio 实时合成，没有音频文件。
// Snd.wake() 必须在用户手势里调用；Snd.intensity(0..1) 决定音乐叠加几层。
const Snd = (() => {
  let ac, master, music, sfx, rev, noise, crunch;
  let on = true, step = 0, nextT = 0, want = 0, inten = 0, kickAt = -9, lastBoom = 0, lastHit = 0;
  try { on = localStorage.getItem('comet-hop-sound') !== 'off' } catch (e) {}

  const MUS = 1.05, BPM = 134, S16 = 60 / BPM / 4;
  const PENTA = [0, 3, 5, 7, 10];
  const ROOTS = [45, 41, 48, 43];                       // Am F C G
  const CHORD = [[0, 3, 7, 12], [0, 4, 7, 12], [0, 4, 7, 12], [0, 4, 7, 11]];
  const hz = m => 440 * 2 ** ((m - 69) / 12);

  function build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 7; comp.attack.value = .002; comp.release.value = .16;
    master = ac.createGain(); master.gain.value = on ? .74 : 0;
    master.connect(comp); comp.connect(ac.destination);
    music = ac.createGain(); music.gain.value = MUS; music.connect(master);
    sfx = ac.createGain(); sfx.gain.value = .9; sfx.connect(master);

    const n = ac.sampleRate * 2;
    noise = ac.createBuffer(1, n, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;

    const ir = ac.createBuffer(2, ac.sampleRate * 1.9, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const b = ir.getChannelData(c);
      for (let i = 0; i < b.length; i++) b[i] = (Math.random() * 2 - 1) * (1 - i / b.length) ** 3.2;
    }
    rev = ac.createConvolver(); rev.buffer = ir;
    const wet = ac.createGain(); wet.gain.value = .3;
    rev.connect(wet); wet.connect(master);

    crunch = ac.createWaveShaper();
    const cv = new Float32Array(513);
    for (let i = 0; i < 513; i++) cv[i] = Math.tanh((i / 256 - 1) * 4);
    crunch.curve = cv; crunch.connect(sfx);

    nextT = ac.currentTime + .08;
    setInterval(schedule, 40);
  }
  function wake() {
    if (!ac) build();
    if (ac && ac.state !== 'running') ac.resume().catch(() => {});
  }
  const ready = () => ac && ac.state === 'running' && on;

  function env(t, g, dur, attack = .004) {
    const a = ac.createGain();
    a.gain.setValueAtTime(.0001, t);
    a.gain.exponentialRampToValueAtTime(Math.max(g, .0002), t + attack);
    a.gain.exponentialRampToValueAtTime(.0001, t + dur);
    return a;
  }
  function out(node, bus, pan, wet) {
    let o = node;
    if (pan && ac.createStereoPanner) { o = ac.createStereoPanner(); o.pan.value = Math.max(-1, Math.min(1, pan)); node.connect(o) }
    o.connect(bus);
    if (wet) { const w = ac.createGain(); w.gain.value = wet; o.connect(w); w.connect(rev) }
  }
  function tone(type, f0, f1, t, dur, g, bus = sfx, { pan = 0, wet = 0, lp = 0, det = 0 } = {}) {
    const o = ac.createOscillator(), a = env(t, g, dur);
    o.type = type; o.detune.value = det;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 10), t + dur * .8);
    if (lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(lp, t); f.frequency.exponentialRampToValueAtTime(lp * .3, t + dur); o.connect(f); f.connect(a) }
    else o.connect(a);
    out(a, bus, pan, wet);
    o.start(t); o.stop(t + dur + .03);
  }
  function hiss(type, f0, f1, q, t, dur, g, bus = sfx, { pan = 0, wet = 0, attack = .003 } = {}) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), a = env(t, g, dur, attack);
    s.buffer = noise; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    s.connect(f); f.connect(a); out(a, bus, pan, wet);
    s.start(t, Math.random()); s.stop(t + dur + .03);
  }
  function duck(depth, time) {
    const g = music.gain, t = ac.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(MUS * (1 - depth), t); g.linearRampToValueAtTime(MUS, t + time);
  }

  // ---- 音效 ----
  function boom(size, pan = 0) {             // size 0..1
    if (!ready()) return;
    const t = ac.currentTime;
    if (t - lastBoom < (size > .7 ? 0 : .05)) return;
    lastBoom = t;
    const k = .35 + size * .65;
    tone('sine', 130 + 60 * size, 30, t, .3 + .65 * size, .95 * k, crunch, { pan });
    hiss('lowpass', 5200 * k, 90, .6, t, .28 + .8 * size, .75 * k, crunch, { pan, wet: .5 * size });
    hiss('highpass', 3200, 6500, .5, t, .06, .4 * k, sfx, { pan });
    if (size > .6) {
      hiss('bandpass', 900, 160, 1.1, t + .06, 1.3, .38, sfx, { wet: .7 });
      for (let i = 0; i < 6; i++) hiss('bandpass', 1500 + Math.random() * 3500, 700, 4, t + .1 + Math.random() * .6, .07, .16, sfx, { pan: Math.random() * 2 - 1, wet: .4 });
      duck(.75, .5);
    }
  }
  function hit(combo, pan = 0) {             // 连爆越高，音越高
    if (!ready()) return;
    const t = ac.currentTime;
    if (t - lastHit < .035) return;
    lastHit = t;
    const n = combo % 20, m = 57 + PENTA[n % 5] + 12 * Math.floor(n / 5);
    tone('triangle', hz(m), hz(m), t, .22, .3, sfx, { pan, wet: .25 });
    tone('square', hz(m + 12), hz(m + 12), t, .07, .07, sfx, { pan });
    hiss('bandpass', 2600, 900, 1.5, t, .06, .22, sfx, { pan });
  }
  function launch() {
    if (!ready()) return;
    const t = ac.currentTime;
    hiss('bandpass', 500, 4200, 1.4, t, .4, .42, sfx, { wet: .4, attack: .03 });
    tone('sawtooth', 110, 620, t, .28, .15, sfx, { lp: 2600 });
  }
  function capture(level) {
    if (!ready()) return;
    const t = ac.currentTime, r = 57 + PENTA[level % 5];
    [0, 7, 12, 19].forEach((s, i) => tone('triangle', hz(r + s), hz(r + s), t + i * .045, .42, .2, sfx, { wet: .5, pan: i * .3 - .45 }));
    tone('sine', 170, 55, t, .18, .55);
  }
  function dust() {
    if (!ready()) return;
    const t = ac.currentTime;
    tone('sine', 1318, 1318, t, .3, .16, sfx, { wet: .6 }); tone('sine', 1975, 1975, t + .06, .4, .14, sfx, { wet: .6 });
  }
  function nova() {
    if (!ready()) return;
    lastBoom = 0; boom(1);
    const t = ac.currentTime;
    tone('sine', 85, 22, t, 1.9, .95, crunch);
    [45, 52, 57, 60, 64, 69].forEach((m, i) => tone('sawtooth', hz(m), hz(m), t + .04, 1.9, .1, sfx, { wet: .8, lp: 4200, pan: i / 2.5 - 1, det: i * 5 - 12 }));
    hiss('highpass', 1200, 9000, .4, t, 1.5, .22, sfx, { wet: .8 });
    duck(.9, 1.5);
  }
  function die() {
    if (!ready()) return;
    lastBoom = 0; boom(1);
    const t = ac.currentTime;
    tone('sawtooth', 420, 32, t, 1.5, .28, sfx, { lp: 2200, wet: .6 });
    [57, 53, 50, 45].forEach((m, i) => tone('triangle', hz(m), hz(m), t + .35 + i * .17, .6, .2, sfx, { wet: .7 }));
  }

  // ---- 音乐：随连爆逐层叠加 ----
  function schedule() {
    if (!ready()) { if (ac) nextT = Math.max(nextT, ac.currentTime + .05); return }
    inten += (want - inten) * .05;
    if (nextT < ac.currentTime) nextT = ac.currentTime + .03;
    while (nextT < ac.currentTime + .13) { tick(step, nextT); step = (step + 1) % 64; nextT += S16 }
  }
  function tick(s, t) {
    const bar = s >> 4, b = s & 15, root = ROOTS[bar], ch = CHORD[bar], v = inten;
    if (b === 0) for (const k of [0, 2]) tone('sawtooth', hz(root + 12 + ch[k]), hz(root + 12 + ch[k]), t, S16 * 17, .055, music, { lp: 500 + 1700 * v, wet: .5, det: k * 6 - 6, pan: k - 1 });
    if (v > .12 && b % 4 === 0) { tone('sine', 165, 42, t, .24, .95, music); hiss('highpass', 2500, 5000, .5, t, .02, .2, music); kickAt = t }
    if (v > .12 && b % 4 === 2) tone('sawtooth', hz(root - 12), hz(root - 12), t, .19, .36, music, { lp: 420 + 1500 * v });
    if (v > .3) hiss('highpass', 8000, 9000, .7, t, b % 4 === 2 ? .1 : .03, b % 4 === 2 ? .16 : .07, music);
    if (v > .3 && (b === 4 || b === 12)) hiss('bandpass', 1900, 1300, .8, t, .16, .42, music, { wet: .4 });
    if (v > .48) { const n = root + 24 + ch[(b * 3 + bar) % 4]; tone('square', hz(n), hz(n), t, .11, .07, music, { lp: 3200, wet: .35, pan: b % 2 ? .5 : -.5 }) }
    if (v > .72 && [0, 3, 6, 10, 12, 14].includes(b)) { const n = root + 36 + ch[(b + bar) % 4]; for (const d of [-9, 9]) tone('sawtooth', hz(n), hz(n), t, .24, .06, music, { lp: 5200, wet: .5, det: d }) }
  }

  return {
    wake, boom, hit, launch, capture, dust, nova, die,
    intensity: v => { want = v },
    beat: () => ac && on ? Math.exp(-Math.max(0, ac.currentTime - kickAt) * 7) * (ac.currentTime >= kickAt ? 1 : 0) : 0,
    get on() { return on },
    toggle() {
      on = !on;
      try { localStorage.setItem('comet-hop-sound', on ? 'on' : 'off') } catch (e) {}
      if (ac) master.gain.setTargetAtTime(on ? .74 : 0, ac.currentTime, .03);
      return on;
    },
    pause(p) { if (ac) (p ? ac.suspend() : ac.resume()).catch(() => {}) }
  };
})();
