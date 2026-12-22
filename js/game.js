// 玩法：坐标是水平面上的 (x, y)，横向 0..400，y 越小越靠前。画面全部交给 FX，声音交给 Snd。
const VW = 400, TAU = Math.PI * 2, SPEED = 345, KEY = 'comet-hop-best', COMBO_T = 3.4, NOVA = 40;
const $ = i => document.getElementById(i);
const rnd = (a, b) => a + Math.random() * (b - a), irnd = n => Math.floor(Math.random() * n), clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const pan = x => clamp((x - 200) / 260, -1, 1);
let S, best = 0, last = 0, hs = 0, slow = 1, slowT = 0, shown = -1, bump = 0, overWait = 0;
try { best = +localStorage.getItem(KEY) || 0 } catch (e) {}

// ---------- 关卡生成 ----------
function addPlanet(x, y, r, n) {
  const R = r + 26, mx = n > 7 && Math.random() < Math.min(.15 + n * .02, .55) ? rnd(25, 60) : 0;
  const bx = clamp(x, R + mx + 8, VW - R - mx - 8), l = S.planets[n - 1];
  let c = irnd(6); if (l && l.c === c) c = (c + 1) % 6;
  S.planets.push({ x: bx, bx, y, r, R, w: (1.7 + Math.min(n * .045, 1.5)) * (Math.random() < .5 ? -1 : 1), c, k: irnd(4), seed: 1 + irnd(1e6), mx, ph: rnd(0, TAU), dead: 0 });
}
function gen() {
  const n = S.planets.length, l = S.planets[n - 1], r = rnd(22, 38), y = l.y - rnd(180, 235) - Math.min(n * 1.5, 40);
  addPlanet(rnd(r + 40, VW - r - 40), y, r, n);
  const q = S.planets[n], near = [l, q];
  const free = (x, y, r) => near.every(p => Math.hypot(Math.max(0, Math.abs(x - p.bx) - p.mx), y - p.y) > p.R + r + 13) && S.rocks.every(o => Math.abs(o.y - y) > 60 || Math.hypot(o.x - x, o.y - y) > o.r + r + 3);
  const put = (k, x, y, r, hp) => { if (x < 6 || x > VW - 6 || !free(x, y, r)) return 0; S.rocks.push({ x, y, r, hp, k, c: irnd(6), a: rnd(0, 6), w: rnd(-1.6, 1.6), f: 0 }); return 1 };
  let bombs = 1 + irnd(2) + (n > 6 ? 1 : 0);
  for (let t = 0; t < 40 && bombs; t++) bombs -= put(2, rnd(20, VW - 20), rnd(q.y, l.y), 12, 1);
  let want = 13 + Math.min(n, 13);                       // 成团生成，方便连锁
  for (let t = 0; t < 26 && want > 0; t++) {
    const cx = rnd(10, VW - 10), cy = rnd(q.y - 30, l.y + 10), crystal = Math.random() < .34;
    for (let i = 0; i < 5 && want > 0; i++) want -= put(crystal ? 1 : 0, cx + rnd(-46, 46), cy + rnd(-40, 40), crystal ? rnd(7, 10) : rnd(8, 15), crystal ? 1 : 1 + irnd(Math.min(3, 1 + n / 5)));
  }
  for (let i = 0, k = 1 + irnd(3); i < k; i++) { const t = rnd(.32, .68); S.dusts.push({ x: clamp(l.bx + (q.bx - l.bx) * t + rnd(-40, 40), 20, VW - 20), y: l.y + (q.y - l.y) * t + rnd(-20, 20), got: 0 }) }
}
function fill() { while (S.planets[S.planets.length - 1].y > S.cam - 1300) gen() }
function fresh() {
  S = { v: 2, mode: 'ready', score: 0, hi: 0, t: 0, fly: 0, orbitT: 0, overAt: 0, combo: 0, comboT: 0, maxCombo: 0, novaAt: NOVA, cam: 0, planets: [], dusts: [], rocks: [], met: [], q: [], dir: [1, 0], p: { on: 0, a: -Math.PI / 2, x: VW / 2, y: 0, vx: 0, vy: 0, left: -1 } };
  addPlanet(VW / 2, 0, 36, 0); Object.assign(S.planets[0], { w: 1.6, k: 0, c: 0 });
  hs = slowT = 0; slow = 1; FX.reset(); fill();
}

// ---------- 得分与连爆 ----------
const mult = () => Math.min(8, 1 + Math.floor(S.combo / 15));
function gain(base, x, y, size, color) { if (S.mode !== 'play') return; const n = base * mult(); S.score += n; bump = 1; FX.pop(x, y, '+' + n, size, color) }
function chain(x) {
  if (S.mode !== 'play') return;
  S.combo++; S.comboT = COMBO_T; S.maxCombo = Math.max(S.maxCombo, S.combo); Snd.hit(S.combo, pan(x));
  if (S.combo >= S.novaAt && S.mode === 'play') { S.novaAt += NOVA + 20; nova() }
}
function stop(t) { if (!FX.soft) hs = Math.max(hs, t) }
function slowmo(k, t) { slow = k; slowT = t }
function buzz(p) { try { navigator.vibrate && !FX.soft && navigator.vibrate(p) } catch (e) {} }

function hurt(o, dmg) {
  if (o.hp <= 0) return; o.hp -= dmg; o.f = 1;
  if (o.hp > 0) { FX.spark(o.x, o.y, 6, o.c, 200); Snd.hit(S.combo, pan(o.x)); return }
  chain(o.x);
  if (o.k === 2) { S.q.push({ t: S.t + .07, x: o.x, y: o.y, R: 96, s: .5, c: 0 }); gain(25, o.x, o.y, 25, '#ff9a4d') }
  else {
    FX.blast(o.x, o.y, o.k ? .2 : .14, o.c); FX.chunks(o.x, o.y, o.r, o.k ? 5 : 4, o.r * .55, o.c, 150); Snd.boom(.2, pan(o.x));
    gain(o.k ? 15 : 10, o.x, o.y, o.k ? 19 : 16, o.k ? '#8ff0d8' : '#fff0d2');
  }
}
function area(x, y, R, dmg) { for (const o of S.rocks) if (o.hp > 0 && Math.hypot(o.x - x, o.y - y) < R + o.r) hurt(o, dmg) }
function detonate(i) {                                   // 星球引爆
  const q = S.planets[i]; if (q.dead) return; q.dead = 1;
  FX.blast(q.x, q.y, 1, q.c); FX.chunks(q.x, q.y, q.r, 46, 11, q.c, 330); FX.flash(.3); FX.kick(.6, .8); Snd.boom(1, pan(q.x)); buzz(45);
  area(q.x, q.y, 105, 2);
  const n = 10 + Math.min(S.hi, 14), a0 = rnd(0, TAU);
  for (let k = 0; k < n && S.met.length < 80; k++) { const a = a0 + k / n * TAU + rnd(-.12, .12), v = rnd(400, 580); S.met.push({ x: q.x + Math.cos(a) * q.r, y: q.y + Math.sin(a) * q.r, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: rnd(1.5, 2.3), c: q.c }) }
}
function nova() {                                        // 超新星：清空整屏，由近到远炸开
  const { x, y } = S.p; FX.call('超新星', '#ffd166', 1); FX.blast(x, y, 1.6, 0); FX.flash(.42); FX.kick(1, 1); Snd.nova(); slowmo(.3, .75); stop(.09); buzz([60, 40, 120]);
  for (const o of S.rocks) { const d = Math.hypot(o.x - x, o.y - y); if (o.hp > 0 && d < 640) S.q.push({ t: S.t + d / 1500, x: o.x, y: o.y, R: 0, o: 1 }) }
}

// ---------- 彗星 ----------
function launch() {
  const p = S.p, i = p.on, s = Math.sign(S.planets[i].w);
  p.vx = -Math.sin(p.a) * s * SPEED; p.vy = Math.cos(p.a) * s * SPEED; p.left = i; p.on = -1; S.fly = 0;
  Snd.launch(); detonate(i); stop(.045);
}
function capture(i) {
  const p = S.p, q = S.planets[i]; p.a = Math.atan2(p.y - q.y, p.x - q.x);
  q.w = Math.abs(q.w) * (Math.sign(-Math.sin(p.a) * p.vx + Math.cos(p.a) * p.vy) || 1); p.on = i; p.left = -1; S.fly = 0; S.orbitT = 0;
  FX.spark(p.x, p.y, 26, q.c, 330); FX.ring(q.x, q.y, q.R + 46, .4, new THREE.Color(1.4, .7, .3)); FX.shake(.22); FX.kick(.22, .3); Snd.capture(i); buzz(15);
  if (i > S.hi) {
    const d = i - S.hi; for (let k = S.hi + 1; k < i; k++) detonate(k); S.hi = i; S.comboT = Math.max(S.comboT, COMBO_T);
    gain(100 * d, p.x, p.y, 32, '#ffd166'); if (d > 1) FX.call('飞越 ' + d + ' 星', '#8ff0d8');
  }
}
function over(why) {
  const p = S.p; S.mode = 'over'; S.overAt = S.t; overWait = 1.15; $('why').textContent = why;
  const x = clamp(p.x, -30, 430), y = clamp(p.y, S.cam - 560, S.cam + 230);
  FX.blast(x, y, 1.15, 0); FX.chunks(x, y, 12, 26, 7, 1, 300); FX.flash(.36); FX.kick(1, 1); FX.shake(1); Snd.die(); slowmo(.28, .9); stop(.1); buzz([80, 50, 160]);
  const nb = S.score > best; if (nb) { best = S.score; try { localStorage.setItem(KEY, best) } catch (e) {} }
  $('newbest').hidden = !nb; show();
}

// 弹道预测：按真实速度逐步推演，连移动中的星球也算进去，所以画出来的就是实际会飞的路线
function predict() {
  const p = S.p; if (S.mode !== 'play') return null;
  const [dx, dy] = S.dir, skip = p.on >= 0 ? p.on : p.left, h = 1 / 120; let x = p.x, y = p.y;
  const cand = S.planets.filter((q, i) => i !== skip && !q.dead && Math.abs(q.y - p.y) < 1000);
  for (let t = p.on < 0 ? S.fly : 0, k = 1; t < 2.6; t += h, k++) {
    x += dx * SPEED * h; y += dy * SPEED * h;
    for (const q of cand) { const qx = q.mx ? q.bx + Math.sin((S.t + k * h) * .9 + q.ph) * q.mx : q.x; if ((x - qx) ** 2 + (y - q.y) ** 2 < (q.R + 12) ** 2) return { x, y, hit: q, hx: qx } }
    if (x < -34 || x > VW + 34 || y > S.cam + 300 || y < S.cam - 820) break;
  }
  return { x, y, hit: null };
}

// ---------- 模拟 ----------
function update(dt) {
  S.t += dt; const p = S.p;
  for (const q of S.planets) if (q.mx) q.x = q.bx + Math.sin(S.t * .9 + q.ph) * q.mx;
  if (p.on >= 0) {
    const q = S.planets[p.on], s = Math.sign(q.w); S.orbitT += dt; p.a += q.w * dt; p.x = q.x + Math.cos(p.a) * q.R; p.y = q.y + Math.sin(p.a) * q.R; S.dir = [-Math.sin(p.a) * s, Math.cos(p.a) * s];
  } else if (S.mode === 'play') {
    p.x += p.vx * dt; p.y += p.vy * dt; S.fly += dt; const m = Math.hypot(p.vx, p.vy) || 1; S.dir = [p.vx / m, p.vy / m];
    for (let i = 0; i < S.planets.length; i++) { const q = S.planets[i]; if (i !== p.left && !q.dead && (p.x - q.x) ** 2 + (p.y - q.y) ** 2 < (q.R + 12) ** 2) { capture(i); break } }
    if (p.on < 0) { if (p.x < -34 || p.x > VW + 34) over('撞上了陨石带'); else if (p.y > S.cam + 300 || p.y < S.cam - 820 || S.fly > 2.6) over('飞进了深空') }
  }
  if (S.mode === 'play') {
    for (const o of S.rocks) if (o.hp > 0 && Math.hypot(o.x - p.x, o.y - p.y) < o.r + 14) hurt(o, 9);
    for (const d of S.dusts) if (!d.got && Math.hypot(p.x - d.x, p.y - d.y) < 25) { d.got = 1; gain(50, d.x, d.y, 24, '#ffd166'); FX.spark(d.x, d.y, 16, -1); FX.ring(d.x, d.y, 34, .3, new THREE.Color(1.2, .8, .2)); Snd.dust(); S.comboT = Math.max(S.comboT, 2) }
  }
  // 弹射碎片：撞墙、撞星球反弹，打碎陨石
  for (const m of S.met) {
    m.x += m.vx * dt; m.y += m.vy * dt; m.l -= dt;
    if (m.x < -26 && m.vx < 0 || m.x > VW + 26 && m.vx > 0) { m.vx *= -1; FX.spark(m.x, m.y, 5, m.c) }
    const bounce = (o, R) => { const dx = m.x - o.x, dy = m.y - o.y, d = Math.hypot(dx, dy); if (d >= R) return 0; const nx = dx / (d || 1), ny = dy / (d || 1), k = m.vx * nx + m.vy * ny; if (k < 0) { m.vx -= 2 * k * nx; m.vy -= 2 * k * ny } return 1 };
    for (const q of S.planets) if (!q.dead && Math.abs(q.y - m.y) < 60 && bounce(q, q.r + 5)) FX.spark(m.x, m.y, 4, q.c);
    for (const o of S.rocks) if (o.hp > 0 && Math.abs(o.y - m.y) < 26 && bounce(o, o.r + 7)) { hurt(o, 1); break }
  }
  for (let i = 0; i < S.q.length; i++) {
    const e = S.q[i]; if (e.t > S.t) continue; S.q.splice(i--, 1);
    if (e.R) { FX.blast(e.x, e.y, e.s, e.c); FX.chunks(e.x, e.y, 12, 12, 7, e.c, 240); FX.kick(.12, .3); Snd.boom(.55, pan(e.x)) }
    area(e.x, e.y, e.R, 9);
  }
  if (S.comboT > 0 && (S.comboT -= dt) <= 0) { S.combo = 0; S.novaAt = NOVA }
  const lo = S.cam + 520; S.met = S.met.filter(m => m.l > 0 && m.y < lo && m.y > S.cam - 1250); S.rocks = S.rocks.filter(o => o.hp > 0 && o.y < lo); S.dusts = S.dusts.filter(d => !d.got && d.y < lo);
  const ref = S.planets[p.on >= 0 ? p.on : Math.max(p.left, 0)]; S.cam += (ref.y - S.cam) * Math.min(1, dt * 2.8);
  fill();
}

// ---------- 界面 ----------
const fmt = n => n.toLocaleString('en-US');
function show() {
  $('start').hidden = S.mode !== 'ready'; $('over').hidden = true; $('hud').hidden = S.mode === 'ready';
  $('best').textContent = $('best2').textContent = fmt(best); $('final').textContent = fmt(S.score); $('maxc').textContent = S.maxCombo;
}
function hud(dt) {
  if (shown !== S.score) { shown = S.score; $('score').textContent = fmt(shown) }
  bump *= Math.exp(-dt * 11); $('score').style.transform = `scale(${1 + bump * .16})`;
  const on = S.combo > 2 && S.mode === 'play', c = $('combo'); c.style.opacity = on ? 1 : 0;
  if (on) { $('cn').textContent = S.combo; $('cm').textContent = '×' + mult(); $('cb').style.transform = `scaleX(${clamp(S.comboT / COMBO_T, 0, 1)})` }
}
function play() { S.mode = 'play'; S.orbitT = 0; FX.kick(.5, .4); FX.ring(S.p.x, S.p.y, 150, .6, new THREE.Color(1.4, .7, .3)); show() }
function restart() { fresh(); play() }
function act() {
  if (S.mode === 'ready') play(); else if (S.mode === 'play' && S.p.on >= 0 && S.orbitT > .06) launch(); else if (S.mode === 'over' && !$('over').hidden && overWait < -.35) restart();
}
function loop(t) {
  requestAnimationFrame(loop); const r = Math.min(.05, (t - (last || t)) / 1000); last = t; if (document.hidden) return;
  let g = Math.min(r, .034); if (hs > 0) { hs -= r; g = 0 } else if (slowT > 0) { slowT -= r; g *= slow }
  if (g) { update(g / 2); update(g / 2) }                 // 两个子步，快速碎片不会穿模
  if (S.mode === 'over') { overWait -= r; if (overWait <= 0 && $('over').hidden) $('over').hidden = false }
  const i = S.mode === 'play' ? clamp(.28 + S.combo / 42, 0, 1) : S.mode === 'ready' ? .1 : .05;
  Snd.intensity(i); FX.frame(S, r, g, S.mode === 'play' ? clamp(S.combo / 45, 0, 1) : 0, Snd.beat(), predict()); hud(r);
}

// ---------- 输入 ----------
const fr = $('frame');
fr.addEventListener('pointerdown', e => { Snd.wake(); if (e.target.closest('button')) return; e.preventDefault(); act() });
for (const n of ['pointerup', 'touchend', 'click']) addEventListener(n, () => Snd.wake(), { passive: true });
addEventListener('keydown', e => {
  if (e.key === 'm' || e.key === 'M') return void $('snd').click();
  if (!(e.code === 'Space' || e.key === 'Enter' || e.key === 'ArrowUp') || (e.target.closest && e.target.closest('button'))) return;
  e.preventDefault(); Snd.wake(); if (!e.repeat) act();
});
$('go').addEventListener('click', () => { if (S.mode === 'ready') play(); $('go').blur() });
$('again').addEventListener('click', () => { restart(); $('again').blur() });
const paint = () => { $('snd').setAttribute('aria-pressed', Snd.on); $('snd').title = Snd.on ? '声音：开' : '声音：关'; $('fxb').setAttribute('aria-pressed', !FX.soft); $('fxl').textContent = FX.soft ? '柔和' : '全开' };
$('snd').addEventListener('click', () => { Snd.toggle(); paint(); $('snd').blur() });
$('fxb').addEventListener('click', () => { FX.soft = !FX.soft; try { localStorage.setItem('comet-hop-fx', FX.soft ? 'soft' : 'full') } catch (e) {} paint(); $('fxb').blur() });
document.addEventListener('visibilitychange', () => { last = 0; Snd.pause(document.hidden) });

// ---------- 启动 ----------
const hot = window.claude?.hot;
function start(d) {
  if (!FX.init($('gl'), $('ui'))) { $('nogl').hidden = false; $('start').hidden = true; return }
  let f = null; try { f = localStorage.getItem('comet-hop-fx') } catch (e) {} FX.soft = f ? f === 'soft' : matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fit = () => FX.size(fr.clientWidth, fr.clientHeight), ro = new ResizeObserver(fit); fit(); ro.observe(fr);
  if (d && d.S && d.S.v === 2) { S = d.S; best = Math.max(best, d.best || 0) } else fresh();
  show(); if (S.mode === 'over') overWait = 0; paint(); requestAnimationFrame(loop);
}
hot?.snapshot?.(() => ({ S, best }));
hot?.ready ? hot.ready(start) : start(hot?.data ?? {});
