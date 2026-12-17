// 배틀로얄 시뮬레이터
// 수송기에서 뛰어내린 참가자들이 도시·군사기지·농장이 있는 전장에서 자기장, 보급, 폭격, 차량, 교전으로 탈락한다.
// 탈락 순서(=순위)는 시작 순간 crypto 셔플로 정해지고, 화면 연출은 그 순서를 보여줄 뿐이다.
// 규칙: 최후의 1인 당첨(기본) / 첫 탈락자 당첨.
import { shuffle, randomInt } from '../../random.js';
import { unlockAudio, tick, fanfare, thud, boom, splash, engine, beep } from '../../fx.js';
import { createRuntime, CANCEL } from '../kit.js';
import { drawPlane } from '../island/draw.js';
import { makeCaustics } from '../island/terrain.js';
import { WORLD, generateMap } from './map.js';
import * as D from './draw.js';
import * as L from './lines.js';
import { injectStyle } from './style.js';

const TAU = Math.PI * 2;
const rnd = Math.random; // 연출용 (당첨과 무관)
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const easeOut = (t) => 1 - (1 - t) ** 3;
const easeIn = (t) => t * t;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const pickR = (arr) => arr[Math.floor(rnd() * arr.length)];

function bag(items) {
  let pool = [];
  return () => {
    if (!pool.length) pool = shuffle(items);
    return pool.pop();
  };
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** k명을 b개 묶음으로: 초반엔 크게, 막판엔 1명씩 */
function partition(list, b) {
  const k = list.length;
  if (!b) return [];
  const w = Array.from({ length: b }, (_, i) => (b - i) ** 1.35 + 0.3);
  const sizes = new Array(b).fill(1);
  let rest = k - b;
  const tot = w.reduce((a, x) => a + x, 0);
  const raw = w.map((x) => (x / tot) * rest);
  for (let i = 0; i < b; i++) { const f = Math.floor(raw[i]); sizes[i] += f; rest -= f; }
  const order = raw.map((x, i) => [x - Math.floor(x), i]).sort((a, c) => c[0] - a[0]);
  for (let j = 0; rest > 0; j = (j + 1) % b, rest--) sizes[order[j][1]]++;
  const out = [];
  let i = 0;
  for (const s of sizes) { out.push(list.slice(i, i + s)); i += s; }
  return out;
}

export default {
  id: 'royale',
  name: '배틀로얄 시뮬레이터',
  icon: '🪂',
  description: '낙하산 강하부터 자기장, 보급, 폭격까지! 어이없는 탈락 멘트 속 최후의 1인은?',
  minPlayers: 2,

  mount(el, { participants, finish }) {
    injectStyle();
    const rt = createRuntime();
    const n = participants.length;
    let userSpeed = 1;
    let slow = 1;
    const applySpeed = () => { rt.speed = userSpeed * slow; };
    let finished = false;
    const done = (w) => { if (finished) return; finished = true; finish({ id: w.id, name: w.name }); };

    const compassLabels = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    let strip = '';
    for (let d = -360; d <= 720; d += 15) {
      const m = ((d % 360) + 360) % 360;
      const c = compassLabels[m];
      strip += `<span class="${c ? 'c' : ''}${m === 0 ? ' n' : ''}">${c || m}</span>`;
    }

    el.innerHTML = `
      <div class="ry">
        <div class="ry-scene">
          <canvas class="ry-canvas"></canvas>
          <div class="ry-lbox t"></div><div class="ry-lbox b"></div>
          <div class="ry-hud off">
            <div class="ry-phase">
              <div class="ry-phase-head"><span class="ry-phase-n">대기</span><span class="ry-phase-t">--:--</span></div>
              <div class="ry-phase-sub">출격 준비 중</div>
              <div class="ry-bar"><i></i></div>
              <div class="ry-loc" hidden></div>
            </div>
            <div class="ry-compass"><div class="ry-compass-strip">${strip}</div></div>
            <div class="ry-stats">
              <div class="ry-stat alive"><span>생존</span><b>${n}</b></div>
              <div class="ry-stat kl"><span>킬 리더</span><b>-</b><em></em></div>
            </div>
            <ul class="ry-feed"></ul>
            <div class="ry-spec">
              <div class="ry-spec-top"><span>관전 중</span><em class="ry-spec-k">0 킬</em></div>
              <div class="ry-spec-name">-</div>
              <div class="ry-hp"><i class="lag"></i><i class="cur"></i></div>
              <div class="ry-gear"></div>
            </div>
            <canvas class="ry-mini" width="220" height="220"></canvas>
            <div class="ry-cap"><span class="ry-cap-icon"></span><span class="ry-cap-text"></span></div>
          </div>
          <div class="ry-vs">
            <div class="side l"><b></b><div class="ry-hp"><i class="lag"></i><i class="cur"></i></div></div>
            <div class="mid">VS</div>
            <div class="side r"><b></b><div class="ry-hp"><i class="lag"></i><i class="cur"></i></div></div>
          </div>
          <div class="ry-toast"><span class="rk"></span><span class="nm"><b></b><small></small></span></div>
          <div class="ry-banner"><div class="bar"><small></small><b></b></div></div>
          <div class="ry-lobby">
            <div class="tag">SOLO · ${n} PLAYERS</div>
            <h3>배틀로얄 <span>시뮬레이터</span></h3>
            <div class="chips">
              <span>참가자 <b>${n}</b>명</span>
              <span class="ry-mapname">전장 생성 중…</span>
              <span>솔로 모드</span>
            </div>
            <div class="ready">출격 버튼을 누르면 수송기가 이륙합니다</div>
          </div>
          <div class="ry-win"></div>
          <div class="ry-loading"><div class="spinner"></div><p>전장 지도 생성 중…</p></div>
        </div>
        <div class="ry-controls">
          <div class="seg" id="ry-rule">
            <button class="seg-btn on" data-rule="last">🏆 최후의 1인 당첨</button>
            <button class="seg-btn" data-rule="first">💀 첫 탈락자 당첨</button>
          </div>
          <button class="btn ry-go" id="ry-start" disabled>🪂 출격!</button>
          <button class="btn small" id="ry-speed" hidden>⏩ 1배속</button>
        </div>
        <ol class="ry-log"></ol>
      </div>
    `;

    const q = (s) => el.querySelector(s);
    const scene = q('.ry-scene');
    const canvas = q('.ry-canvas');
    const ctx = canvas.getContext('2d');
    const mini = q('.ry-mini');
    const mctx = mini.getContext('2d');
    const startBtn = q('#ry-start');
    const speedBtn = q('#ry-speed');
    const H = {
      hud: q('.ry-hud'),
      phase: q('.ry-phase'),
      phaseN: q('.ry-phase-n'),
      phaseT: q('.ry-phase-t'),
      phaseSub: q('.ry-phase-sub'),
      bar: q('.ry-bar i'),
      loc: q('.ry-loc'),
      strip: q('.ry-compass-strip'),
      alive: q('.ry-stat.alive'),
      aliveB: q('.ry-stat.alive b'),
      klName: q('.ry-stat.kl b'),
      klNum: q('.ry-stat.kl em'),
      feed: q('.ry-feed'),
      spec: q('.ry-spec'),
      specName: q('.ry-spec-name'),
      specK: q('.ry-spec-k'),
      specHp: q('.ry-spec .ry-hp'),
      specGear: q('.ry-gear'),
      cap: q('.ry-cap'),
      capIcon: q('.ry-cap-icon'),
      capText: q('.ry-cap-text'),
      toast: q('.ry-toast'),
      banner: q('.ry-banner'),
      vs: q('.ry-vs'),
      win: q('.ry-win'),
      lobby: q('.ry-lobby'),
      log: q('.ry-log'),
    };

    /* ---------- 상태 ---------- */
    let rule = 'last';
    let map = null;
    let causticPattern = null;
    let waterFx = null;
    let vw = 0;
    let vh = 0;
    let dpr = 1;
    let fitZ = 1;
    let vignette = null;
    let t = 0;
    let raf = 0;
    const cam = { x: WORLD / 2, y: WORLD / 2, z: 0.5 };
    const camT = { x: WORLD / 2, y: WORLD / 2, z: 0.5, follow: null };
    let shakeAmp = 0;
    let PS = 1;
    const zone = { x: WORLD / 2, y: WORLD / 2, r: 2000 };
    const next = { x: WORLD / 2, y: WORLD / 2, r: 0, show: false };
    let zonePulse = 0;
    let ambient = false;
    let ambientT = 1.5;
    let phaseCount = { left: 0, total: 1, active: false };
    let spec = null;
    let planeRoute = null;
    let showLabels = false;
    const stopSounds = new Set();
    const boxes = [];
    const decals = [];
    const sprites = [];
    const parts = [];
    const tracers = [];
    const floats = [];
    const vehicles = [];
    const strikes = []; // 폭격 구역

    const players = participants.map((p, i) => ({
      id: p.id,
      name: p.name,
      x: 0, y: 0, tx: 0, ty: 0,
      dir: rnd() * TAU,
      phase: rnd() * TAU,
      walking: false,
      wait: 0,
      spd: 17 + rnd() * 9,
      state: 'plane', // plane | chute | ground | car | dead | gone
      alive: true,
      busy: true,
      marked: false,
      alt: 1,
      kills: 0,
      hp: 100,
      flash: 0,
      gear: { helm: 1 + Math.floor(rnd() * 3), vest: 1 + Math.floor(rnd() * 3), gun: pickR(['AR', 'SMG', 'DMR', 'SG', 'SR']) },
      chute: D.SQUAD[(i * 5) % D.SQUAD.length],
      ...D.randomLook(i, rnd),
    }));
    const living = () => players.filter((p) => p.alive);
    const aliveCount = () => players.reduce((a, p) => a + (p.alive ? 1 : 0), 0);
    const onGround = () => players.filter((p) => p.alive && p.state === 'ground');

    /* ---------- 시간 ---------- */
    const sleep = (ms) => rt.sleep(ms);
    const tween = (ms, fn, ez) => rt.tween(ms, fn, ez);
    const bg = (p) => { p.catch?.(() => {}); return p; };
    const addSprite = (layer, draw) => { const s = { layer, draw, dead: false }; sprites.push(s); return s; };

    /* ---------- 파티클 ---------- */
    const softCache = new Map();
    const soft = (color) => {
      let c = softCache.get(color);
      if (!c) {
        c = document.createElement('canvas');
        c.width = c.height = 64;
        const g = c.getContext('2d');
        const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, `rgba(${color},1)`);
        gr.addColorStop(0.45, `rgba(${color},.55)`);
        gr.addColorStop(1, `rgba(${color},0)`);
        g.fillStyle = gr;
        g.fillRect(0, 0, 64, 64);
        softCache.set(color, c);
      }
      return c;
    };
    const emit = (o) => { if (parts.length < 1400) parts.push({ vx: 0, vy: 0, drag: 0.9, grow: 0, age: 0, kind: 'dot', ...o }); };
    const dust = (x, y, count = 12, color = '190,175,140') => {
      for (let i = 0; i < count; i++) {
        const a = rnd() * TAU;
        const sp = 20 + rnd() * 50;
        emit({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, size: 3 + rnd() * 4, grow: 8, life: 0.7 + rnd() * 0.5, color, kind: 'smoke', drag: 0.92 });
      }
    };
    const ring = (x, y, color = '255,255,255', size = 4, grow = 40, life = 0.7, w = 1.4) => emit({ x, y, size, grow, life, color, kind: 'ring', w });
    const sparks = (x, y, count = 6, color = '255,220,140') => {
      for (let i = 0; i < count; i++) {
        const a = rnd() * TAU;
        const sp = 40 + rnd() * 90;
        emit({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, size: 0.9 + rnd(), life: 0.25 + rnd() * 0.2, color, kind: 'spark', drag: 0.86 });
      }
    };
    const fireFx = (x, y, count = 24, power = 1) => {
      for (let i = 0; i < count; i++) {
        const a = rnd() * TAU;
        const sp = (20 + rnd() * 80) * power;
        emit({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, size: 3 + rnd() * 6, grow: 5, life: 0.35 + rnd() * 0.5, color: rnd() < 0.5 ? '255,180,60' : '255,90,20', kind: 'glow', drag: 0.9 });
      }
      for (let i = 0; i < count * 0.4; i++) {
        const a = rnd() * TAU;
        const sp = (10 + rnd() * 30) * power;
        emit({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 8, size: 5 + rnd() * 6, grow: 12, life: 1.6 + rnd() * 1.2, color: rnd() < 0.5 ? '52,48,44' : '78,72,66', kind: 'smoke', drag: 0.95 });
      }
      sparks(x, y, 10, '255,200,120');
    };
    const smoke = (x, y, color) => emit({ x: x + (rnd() - 0.5) * 4, y: y + (rnd() - 0.5) * 4, vx: 14 + rnd() * 12, vy: -8 - rnd() * 10, size: 2.5 + rnd() * 2, grow: 10, life: 2.2 + rnd(), color, kind: 'puff', drag: 0.99 });
    const floatText = (x, y, text, color = '#fff', size = 13, life = 0.9) => floats.push({ x, y, text, color, size, life, age: 0, dx: (rnd() - 0.5) * 16 });
    const tracer = (from, to, color = '255,236,170', miss = 0) => {
      const ang = Math.atan2(to.y - from.y, to.x - from.x);
      const mx = from.x + Math.cos(ang) * 14 * PS;
      const my = from.y + Math.sin(ang) * 14 * PS;
      const ex = to.x + (miss ? Math.cos(ang + (rnd() - 0.5) * 0.6) * miss : (rnd() - 0.5) * 3);
      const ey = to.y + (miss ? Math.sin(ang + (rnd() - 0.5) * 0.6) * miss : (rnd() - 0.5) * 3);
      tracers.push({ x1: mx, y1: my, x2: ex, y2: ey, age: 0, life: 0.1, color });
      if (from.flash !== undefined) from.flash = 1;
      emit({ x: mx, y: my, size: 5 * PS, life: 0.08, color: '255,220,140', kind: 'glow' });
      if (!miss) sparks(ex, ey, 3);
    };
    const crater = (x, y, r) => {
      decals.push((g) => {
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(20,14,10,.8)');
        gr.addColorStop(0.6, 'rgba(45,32,22,.45)');
        gr.addColorStop(1, 'rgba(45,32,22,0)');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(x, y, r, 0, TAU);
        g.fill();
      });
      if (decals.length > 60) decals.shift();
    };
    const explode = (x, y, power = 1) => {
      boom(0.45 + power * 0.3);
      shake(8 + power * 10);
      fireFx(x, y, Math.round(22 * power), 0.8 + power * 0.5);
      ring(x, y, '255,230,170', 5, 140 * power, 0.55, 3);
      crater(x, y, 18 * power * PS);
      let fl = 1;
      const s = addSprite('air', (g) => {
        const r = 52 * power * (1.25 - fl * 0.6) * PS;
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = fl * 0.9;
        g.drawImage(soft('255,214,150'), x - r, y - r, r * 2, r * 2);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
      });
      bg(tween(420, (k) => { fl = 1 - k; }).then(() => { s.dead = true; }));
    };

    /* ---------- 카메라 ---------- */
    const shake = (a) => { shakeAmp = Math.max(shakeAmp, a); };
    const zoomFor = (span) => clamp(Math.min(vw, vh) / Math.max(30, span), fitZ, fitZ * 6);
    const focus = (x, y, span = 160) => { camT.follow = null; camT.x = x; camT.y = y; camT.z = zoomFor(span); };
    const frameTwo = (a, b, pad = 1.7) => {
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      camT.follow = null;
      camT.x = (a.x + b.x) / 2;
      camT.y = (a.y + b.y) / 2;
      camT.z = zoomFor(Math.max(120, d * pad));
    };
    const frameGroup = (list, pad = 1.4, min = 180) => {
      if (!list.length) return overview();
      let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
      for (const p of list) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
      camT.follow = null;
      camT.x = (x0 + x1) / 2;
      camT.y = (y0 + y1) / 2;
      const span = Math.max(min, (x1 - x0) * (vh / vw), y1 - y0) * pad;
      camT.z = zoomFor(span);
    };
    const overview = () => {
      camT.follow = null;
      const r = Math.min(zone.r, 520);
      camT.x = clamp(zone.r > 520 ? WORLD / 2 : zone.x, 0, WORLD);
      camT.y = clamp(zone.r > 520 ? WORLD / 2 : zone.y, 0, WORLD);
      camT.z = zoomFor(r * 2.25);
    };

    function resize() {
      const r = scene.getBoundingClientRect();
      vw = r.width;
      vh = r.height;
      if (!vw || !vh) return;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      fitZ = Math.min(vw, vh) / (WORLD * 1.02);
      vignette = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.38, vw / 2, vh / 2, Math.max(vw, vh) * 0.78);
      vignette.addColorStop(0, 'rgba(0,0,0,0)');
      vignette.addColorStop(1, 'rgba(0,0,0,.55)');
    }

    /* ---------- 이동 ---------- */
    const inZone = (x, y, z = zone, m = 0.88) => Math.hypot(x - z.x, y - z.y) < z.r * m;
    function randomSpot(cond, tries = 60) {
      for (let i = 0; i < tries; i++) {
        const c = map.walk[Math.floor(rnd() * map.walk.length)];
        if (cond(c)) return c;
      }
      return null;
    }
    function pickTarget(p) {
      const c = randomSpot((c) => inZone(c.x, c.y) && Math.hypot(c.x - p.x, c.y - p.y) < 130, 40);
      if (c) { p.tx = c.x; p.ty = c.y; } else { p.tx = lerp(p.x, zone.x, 0.3); p.ty = lerp(p.y, zone.y, 0.3); }
    }
    const walkTo = (p, x, y, ms, ez = (k) => k * (2 - k)) => {
      p.busy = true;
      const sx = p.x;
      const sy = p.y;
      p.dir = Math.atan2(y - sy, x - sx);
      p.walking = true;
      return tween(ms, (k, raw) => {
        p.x = lerp(sx, x, k);
        p.y = lerp(sy, y, k);
        p.phase += 0.4 * rt.speed;
        if (raw >= 1) p.walking = false;
      }, ez);
    };
    const face = (p, o) => { p.dir = Math.atan2(o.y - p.y, o.x - p.x); };
    const release = (...ps) => { for (const p of ps) if (p && p.alive && p.state === 'ground') { p.busy = false; p.aim = false; p.walking = false; p.wait = 0.5 + rnd(); pickTarget(p); } };
    /** o 주변 dist 거리의 걸을 수 있는 지점 */
    function spotNear(o, dist, jitter = 0.3) {
      for (let i = 0; i < 24; i++) {
        const a = rnd() * TAU;
        const d = dist * (1 - jitter / 2 + rnd() * jitter);
        const x = o.x + Math.cos(a) * d;
        const y = o.y + Math.sin(a) * d;
        if (map.isWalkable(x, y)) return { x, y };
      }
      const a = rnd() * TAU;
      return { x: clamp(o.x + Math.cos(a) * dist, 20, WORLD - 20), y: clamp(o.y + Math.sin(a) * dist, 20, WORLD - 20) };
    }
    /** 처치자를 피해자 근처로 데려온다 */
    async function bring(killer, victim, dist) {
      const s = spotNear(victim, dist);
      const d = Math.hypot(killer.x - s.x, killer.y - s.y);
      killer.busy = true;
      if (d > 220) {
        const a = Math.atan2(s.y - victim.y, s.x - victim.x);
        killer.x = s.x + Math.cos(a) * 40;
        killer.y = s.y + Math.sin(a) * 40;
        await walkTo(killer, s.x, s.y, 500);
      } else {
        await walkTo(killer, s.x, s.y, clamp(d * 6, 300, 900));
      }
      face(killer, victim);
    }
    const nearestTo = (o, pool) => {
      let best = null;
      let bd = Infinity;
      for (const p of pool) {
        const d = Math.hypot(p.x - o.x, p.y - o.y);
        if (d < bd) { bd = d; best = p; }
      }
      return best;
    };

    /* ---------- HUD ---------- */
    const killLeader = () => players.reduce((b, p) => (p.kills > (b?.kills ?? 0) ? p : b), null);
    const updateHud = () => {
      const a = aliveCount();
      if (H.aliveB.textContent !== String(a)) {
        H.aliveB.textContent = a;
        H.alive.classList.remove('bump');
        void H.alive.offsetWidth;
        H.alive.classList.add('bump');
      }
      const kl = killLeader();
      H.klName.textContent = kl ? kl.name : '-';
      H.klNum.textContent = kl ? kl.kills : '';
    };
    let specKey = '';
    const updateSpec = () => {
      const kl = killLeader();
      const p = spec || (kl && kl.alive ? kl : null) || living()[0];
      if (!p) return;
      const key = `${p.id}|${Math.round(p.hp)}|${p.kills}|${p.alive}`;
      if (key === specKey) return;
      specKey = key;
      H.specName.textContent = `${p.alive ? '' : '💀 '}${p.name}`;
      H.specK.textContent = `${p.kills} 킬`;
      const hp = p.alive ? p.hp : 0;
      setHp(H.specHp, hp);
      H.specGear.innerHTML = `<span class="${p.gear.helm === 3 ? 'g' : ''}">헬멧 Lv${p.gear.helm}</span><span class="${p.gear.vest === 3 ? 'g' : ''}">조끼 Lv${p.gear.vest}</span><span>${p.gear.gun}</span>`;
    };
    const setHp = (elHp, hp) => {
      elHp.querySelector('.cur').style.width = `${clamp(hp, 0, 100)}%`;
      elHp.querySelector('.lag').style.width = `${clamp(hp, 0, 100)}%`;
      elHp.classList.toggle('low', hp < 30);
    };
    const setPhase = (label, sub, cls = '') => {
      H.phaseN.textContent = label;
      H.phaseSub.textContent = sub;
      H.phase.className = `ry-phase ${cls}`;
    };
    const say = (emoji, text, tone = '') => {
      H.cap.className = 'ry-cap';
      void H.cap.offsetWidth;
      H.capIcon.textContent = emoji;
      H.capText.textContent = text;
      H.cap.className = `ry-cap show ${tone}`;
    };
    const feed = (killer, w, victim, hl = false) => {
      const li = document.createElement('li');
      if (hl) li.className = 'hl';
      if (killer) {
        const k = document.createElement('span');
        k.className = 'k';
        k.textContent = killer.name;
        li.append(k);
      }
      const wi = document.createElement('span');
      wi.className = 'w';
      wi.textContent = w;
      const v = document.createElement('span');
      v.className = 'v';
      v.textContent = victim.name;
      li.append(wi, v);
      H.feed.prepend(li);
      while (H.feed.children.length > 6) H.feed.lastChild.remove();
      const a = setTimeout(() => li.classList.add('out'), 6500);
      const b = setTimeout(() => li.remove(), 7200);
      rt.timers.add(a);
      rt.timers.add(b);
    };
    const log = (tag, text, cls = '') => {
      const li = document.createElement('li');
      const r = document.createElement('span');
      r.className = `rk ${cls}`;
      r.textContent = tag;
      li.append(r, ` ${text}`);
      H.log.prepend(li);
    };
    let toastAnim = null;
    const toast = (rank, name, sub) => {
      H.toast.querySelector('.rk').textContent = `#${rank}`;
      H.toast.querySelector('b').textContent = `${name} 탈락`;
      H.toast.querySelector('small').textContent = sub;
      toastAnim?.cancel();
      toastAnim = H.toast.animate([
        { opacity: 0, transform: 'translate(-50%,-50%) scale(1.25)' },
        { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.12 },
        { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.85 },
        { opacity: 0, transform: 'translate(-50%,-50%) scale(.96)' },
      ], { duration: 2200 / rt.speed, easing: 'ease-out', fill: 'forwards' });
    };
    const banner = async (small, big, ms = 1700, tone = '') => {
      H.banner.className = `ry-banner ${tone}`;
      H.banner.querySelector('small').textContent = small;
      H.banner.querySelector('b').textContent = big;
      await H.banner.animate([
        { opacity: 0, transform: 'scaleY(.2)', filter: 'blur(6px)' },
        { opacity: 1, transform: 'scaleY(1)', filter: 'blur(0)', offset: 0.14 },
        { opacity: 1, transform: 'scaleY(1)', filter: 'blur(0)', offset: 0.84 },
        { opacity: 0, transform: 'scaleY(.6)', filter: 'blur(3px)' },
      ], { duration: ms / rt.speed, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' }).finished;
      rt.guard();
    };
    const locName = (x, y) => {
      let best = null;
      let bd = Infinity;
      for (const p of map.pois) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bd) { bd = d; best = p; }
      }
      return bd < 170 ? best.name : '야외';
    };
    const setLoc = (x, y) => {
      H.loc.hidden = false;
      H.loc.textContent = `📍 ${locName(x, y)}`;
    };

    /* ---------- 갱신 ---------- */
    function updateWorld(sdt) {
      for (const p of players) {
        p.flash = Math.max(0, p.flash - sdt * 9);
        if (p.state !== 'ground' || !p.alive || p.busy) continue;
        if (p.wait > 0) { p.wait -= sdt; p.walking = false; continue; }
        const dx = p.tx - p.x;
        const dy = p.ty - p.y;
        const d = Math.hypot(dx, dy);
        const step = p.spd * sdt;
        if (d <= step) {
          p.x = p.tx;
          p.y = p.ty;
          p.wait = 0.6 + rnd() * 2.5;
          p.walking = false;
          pickTarget(p);
        } else {
          p.x += (dx / d) * step;
          p.y += (dy / d) * step;
          let da = Math.atan2(dy, dx) - p.dir;
          da = Math.atan2(Math.sin(da), Math.cos(da));
          p.dir += da * Math.min(1, sdt * 8);
          p.phase += sdt * 11;
          p.walking = true;
        }
      }
      for (let i = parts.length - 1; i >= 0; i--) {
        const o = parts[i];
        o.age += sdt;
        if (o.age >= o.life) { parts.splice(i, 1); continue; }
        const dr = o.drag ** (sdt * 60);
        o.vx *= dr;
        o.vy *= dr;
        o.x += o.vx * sdt;
        o.y += o.vy * sdt;
        o.size += o.grow * sdt;
      }
      for (let i = tracers.length - 1; i >= 0; i--) { tracers[i].age += sdt; if (tracers[i].age > tracers[i].life) tracers.splice(i, 1); }
      for (let i = floats.length - 1; i >= 0; i--) { floats[i].age += sdt; if (floats[i].age > floats[i].life) floats.splice(i, 1); }
      if (phaseCount.active) {
        phaseCount.left = Math.max(0, phaseCount.left - sdt);
        const s = Math.ceil(phaseCount.left);
        H.phaseT.textContent = s > 0 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '임박!';
        H.bar.style.width = `${(1 - phaseCount.left / phaseCount.total) * 100}%`;
      }
      // 배경 총성
      if (ambient) {
        ambientT -= sdt;
        if (ambientT <= 0) {
          ambientT = 0.5 + rnd() * 1.4;
          const g = onGround().filter((p) => !p.busy);
          if (g.length >= 2) {
            const a = pickR(g);
            const b = nearestTo(a, g.filter((p) => p !== a));
            if (b && Math.hypot(a.x - b.x, a.y - b.y) < 220) {
              face(a, b);
              const burst = 2 + Math.floor(rnd() * 3);
              for (let i = 0; i < burst; i++) {
                const id = setTimeout(() => { if (a.alive && b.alive) tracer(a, b, '255,236,170', 18); }, (i * 90) / rt.speed);
                rt.timers.add(id);
              }
              if (rnd() < 0.5) tick(0.05);
            }
          }
        }
      }
    }

    /* ---------- 그리기 ---------- */
    function drawWater() {
      if (!waterFx) return;
      const wg = waterFx.getContext('2d');
      const S = waterFx.width;
      wg.globalCompositeOperation = 'source-over';
      wg.clearRect(0, 0, S, S);
      wg.fillStyle = causticPattern;
      for (const [sx, sy, a, sc] of [[7, 4, 0.9, 0.5], [-5, 6, 0.55, 0.7]]) {
        wg.save();
        wg.globalAlpha = a;
        wg.scale(sc, sc);
        wg.translate((((t * sx) % 256) + 256) % 256 - 256, (((t * sy) % 256) + 256) % 256 - 256);
        wg.fillRect(0, 0, S / sc + 512, S / sc + 512);
        wg.restore();
      }
      wg.globalCompositeOperation = 'destination-in';
      wg.drawImage(map.mask, 0, 0, S, S);
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.drawImage(waterFx, 0, 0, WORLD, WORLD);
      ctx.restore();
    }

    function drawBackdrop() {
      const x0 = cam.x - vw / 2 / cam.z;
      const x1 = cam.x + vw / 2 / cam.z;
      if (x0 > -2 && x1 < WORLD + 2) return;
      ctx.save();
      ctx.strokeStyle = 'rgba(120,180,150,.07)';
      ctx.lineWidth = 1 / cam.z;
      const step = WORLD / 16;
      ctx.beginPath();
      for (let x = Math.floor(x0 / step) * step; x < x1; x += step) { ctx.moveTo(x, -400); ctx.lineTo(x, WORLD + 400); }
      for (let y = -400; y < WORLD + 400; y += step) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
      ctx.stroke();
      // 좌표 표시
      ctx.fillStyle = 'rgba(200,230,210,.45)';
      ctx.font = `800 ${12 / cam.z}px Bahnschrift, Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < 8; i++) {
        const v = (i + 0.5) * (WORLD / 8);
        ctx.fillText(String(i + 1), -18 / cam.z, v);
        ctx.fillText(String(i + 1), WORLD + 18 / cam.z, v);
      }
      ctx.shadowColor = 'rgba(120,255,190,.25)';
      ctx.shadowBlur = 18;
      ctx.strokeStyle = 'rgba(160,220,190,.35)';
      ctx.lineWidth = 2 / cam.z;
      ctx.strokeRect(-6 / cam.z, -6 / cam.z, WORLD + 12 / cam.z, WORLD + 12 / cam.z);
      ctx.restore();
    }

    function drawZone() {
      if (zone.r > 1400) return;
      const pulse = 0.5 + 0.5 * Math.sin(t * 3);
      ctx.save();
      ctx.beginPath();
      ctx.rect(-3000, -3000, WORLD + 6000, WORLD + 6000);
      ctx.arc(zone.x, zone.y, zone.r, 0, TAU, true);
      ctx.fillStyle = `rgba(40,90,255,${0.2 + pulse * 0.05 + zonePulse * 0.25})`;
      ctx.fill('evenodd');
      // 벽 글로우
      const w = 26 / cam.z;
      const g = ctx.createRadialGradient(zone.x, zone.y, Math.max(0, zone.r - 1), zone.x, zone.y, zone.r + w);
      g.addColorStop(0, 'rgba(90,170,255,.85)');
      g.addColorStop(0.15, 'rgba(60,120,255,.45)');
      g.addColorStop(1, 'rgba(40,90,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(zone.x, zone.y, zone.r + w, 0, TAU);
      ctx.arc(zone.x, zone.y, zone.r, 0, TAU, true);
      ctx.fill('evenodd');
      ctx.strokeStyle = `rgba(150,220,255,${0.75 + pulse * 0.25})`;
      ctx.lineWidth = 2.4 / cam.z;
      ctx.beginPath();
      ctx.arc(zone.x, zone.y, zone.r, 0, TAU);
      ctx.stroke();
      ctx.restore();
      if (next.show) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,.95)';
        ctx.lineWidth = 2 / cam.z;
        ctx.shadowColor = 'rgba(0,0,0,.6)';
        ctx.shadowBlur = 4;
        ctx.beginPath();
        ctx.arc(next.x, next.y, next.r, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
    }

    function drawStrikes() {
      for (const s of strikes) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 8);
        ctx.save();
        ctx.globalAlpha = s.alpha;
        ctx.fillStyle = `rgba(255,40,50,${0.14 + pulse * 0.12})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * s.k, 0, TAU);
        ctx.fill();
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = 'rgba(255,60,60,.28)';
        ctx.lineWidth = 3;
        for (let d = -s.r; d < s.r; d += 12) {
          ctx.beginPath();
          ctx.moveTo(s.x + d - s.r, s.y - s.r);
          ctx.lineTo(s.x + d + s.r, s.y + s.r);
          ctx.stroke();
        }
        ctx.restore();
        ctx.strokeStyle = 'rgba(255,70,70,.95)';
        ctx.lineWidth = 2 / cam.z;
        ctx.setLineDash([10 / cam.z, 6 / cam.z]);
        ctx.lineDashOffset = -t * 40 / cam.z;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * s.k, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
    }

    function drawParts() {
      for (const o of parts) {
        const a = 1 - o.age / o.life;
        if (o.kind === 'ring') {
          ctx.strokeStyle = `rgba(${o.color},${a * 0.85})`;
          ctx.lineWidth = (o.w || 1.4) * a + 0.4;
          ctx.beginPath();
          ctx.arc(o.x, o.y, o.size, 0, TAU);
          ctx.stroke();
        } else if (o.kind === 'glow') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = a;
          ctx.drawImage(soft(o.color), o.x - o.size, o.y - o.size, o.size * 2, o.size * 2);
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
        } else if (o.kind === 'spark') {
          ctx.strokeStyle = `rgba(${o.color},${a})`;
          ctx.lineWidth = o.size;
          ctx.beginPath();
          ctx.moveTo(o.x, o.y);
          ctx.lineTo(o.x - o.vx * 0.04, o.y - o.vy * 0.04);
          ctx.stroke();
        } else if (o.kind === 'puff' || o.kind === 'smoke') {
          ctx.globalAlpha = Math.min(1, o.age * 5) * a * (o.kind === 'puff' ? 0.3 : 0.6);
          const r = o.size * 1.5;
          ctx.drawImage(soft(o.color), o.x - r, o.y - r, r * 2, r * 2);
          ctx.globalAlpha = 1;
        } else if (o.kind === 'confetti') {
          ctx.save();
          ctx.translate(o.x, o.y);
          ctx.rotate(o.age * 8 + o.size);
          ctx.fillStyle = o.color;
          ctx.globalAlpha = a;
          ctx.fillRect(-2, -1, 4, 2);
          ctx.restore();
        } else {
          ctx.fillStyle = `rgba(${o.color},${o.kind === 'smoke' ? a * 0.5 : a})`;
          ctx.beginPath();
          ctx.arc(o.x, o.y, o.size, 0, TAU);
          ctx.fill();
        }
      }
    }

    function drawTracers() {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (const tr of tracers) {
        const a = 1 - tr.age / tr.life;
        const g = ctx.createLinearGradient(tr.x1, tr.y1, tr.x2, tr.y2);
        g.addColorStop(0, `rgba(${tr.color},0)`);
        g.addColorStop(0.7, `rgba(${tr.color},${a * 0.6})`);
        g.addColorStop(1, `rgba(255,255,255,${a})`);
        ctx.strokeStyle = g;
        ctx.lineWidth = (tr.w || 1.6) * PS * 0.8;
        ctx.beginPath();
        ctx.moveTo(tr.x1, tr.y1);
        ctx.lineTo(tr.x2, tr.y2);
        ctx.stroke();
      }
      ctx.restore();
    }

    const w2s = (x, y, sx, sy) => ({ x: (x - cam.x) * cam.z + vw / 2 + sx, y: (y - cam.y) * cam.z + vh / 2 + sy });

    function drawScreenLabels(sx, sy) {
      // 지명
      const poiA = clamp((fitZ * 2.4 - cam.z) / (fitZ * 1.2), 0, 1);
      if (poiA > 0.02) {
        ctx.save();
        ctx.globalAlpha = poiA;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 ${vw < 500 ? 10 : 12}px Bahnschrift, system-ui, "Malgun Gothic", sans-serif`;
        for (const p of map.pois) {
          const s = w2s(p.x, p.y - 70, sx, sy);
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(0,0,0,.65)';
          ctx.strokeText(p.name, s.x, s.y);
          ctx.fillStyle = '#fff';
          ctx.fillText(p.name, s.x, s.y);
        }
        ctx.restore();
      }
      // 이름표
      const zoomed = cam.z > fitZ * 2.6;
      const kl = killLeader();
      ctx.font = `800 ${vw < 500 ? 10 : 11}px system-ui, -apple-system, "Malgun Gothic", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const p of players) {
        if (!p.alive || (p.state !== 'ground' && p.state !== 'chute')) continue;
        const special = p.marked || p === spec || (kl && p === kl && kl.kills > 0);
        if (!(showLabels || special || zoomed)) continue;
        const s = w2s(p.x, p.y + 12 * PS, sx, sy);
        if (s.x < -60 || s.x > vw + 60 || s.y < -20 || s.y > vh + 20) continue;
        const label = `${kl && p === kl && kl.kills > 0 ? '👑 ' : ''}${p.name}`;
        const w = ctx.measureText(label).width + 10;
        ctx.fillStyle = p.marked ? 'rgba(230,40,60,.92)' : p === spec ? 'rgba(255,210,63,.95)' : 'rgba(8,12,18,.66)';
        ctx.beginPath();
        ctx.roundRect(s.x - w / 2, s.y - 8, w, 16, 3);
        ctx.fill();
        ctx.fillStyle = p === spec && !p.marked ? '#1a1205' : '#fff';
        ctx.fillText(label, s.x, s.y + 0.5);
      }
      // 떠오르는 숫자
      for (const f of floats) {
        const k = f.age / f.life;
        const s = w2s(f.x + f.dx * k, f.y, sx, sy);
        const pop = k < 0.15 ? 1 + (1 - k / 0.15) * 0.6 : 1;
        ctx.save();
        ctx.globalAlpha = 1 - Math.max(0, k - 0.6) / 0.4;
        ctx.font = `italic 900 ${f.size * pop}px Bahnschrift, system-ui, "Malgun Gothic", sans-serif`;
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,.7)';
        ctx.strokeText(f.text, s.x, s.y - 26 - k * 22);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, s.x, s.y - 26 - k * 22);
        ctx.restore();
      }
    }

    function drawMini() {
      const S = 220;
      const k = S / WORLD;
      mctx.clearRect(0, 0, S, S);
      mctx.drawImage(map.mini, 0, 0);
      if (zone.r < 1400) {
        mctx.save();
        mctx.beginPath();
        mctx.rect(0, 0, S, S);
        mctx.arc(zone.x * k, zone.y * k, zone.r * k, 0, TAU, true);
        mctx.fillStyle = 'rgba(40,90,255,.35)';
        mctx.fill('evenodd');
        mctx.strokeStyle = '#8fd0ff';
        mctx.lineWidth = 2;
        mctx.beginPath();
        mctx.arc(zone.x * k, zone.y * k, zone.r * k, 0, TAU);
        mctx.stroke();
        mctx.restore();
      }
      if (next.show) {
        mctx.strokeStyle = '#fff';
        mctx.lineWidth = 2;
        mctx.beginPath();
        mctx.arc(next.x * k, next.y * k, next.r * k, 0, TAU);
        mctx.stroke();
      }
      if (planeRoute) {
        mctx.save();
        mctx.strokeStyle = 'rgba(255,255,255,.8)';
        mctx.setLineDash([5, 4]);
        mctx.lineWidth = 1.5;
        mctx.beginPath();
        mctx.moveTo(planeRoute.sx * k, planeRoute.sy * k);
        mctx.lineTo(planeRoute.ex * k, planeRoute.ey * k);
        mctx.stroke();
        mctx.restore();
        if (planeRoute.px !== undefined) {
          mctx.fillStyle = '#fff';
          mctx.beginPath();
          mctx.arc(planeRoute.px * k, planeRoute.py * k, 4, 0, TAU);
          mctx.fill();
        }
      }
      for (const s of strikes) {
        mctx.fillStyle = 'rgba(255,50,60,.5)';
        mctx.beginPath();
        mctx.arc(s.x * k, s.y * k, s.r * s.k * k, 0, TAU);
        mctx.fill();
      }
      mctx.fillStyle = 'rgba(255,214,90,.55)';
      for (const b of boxes) mctx.fillRect(b.x * k - 1, b.y * k - 1, 2, 2);
      for (const p of players) {
        if (!p.alive || p.state === 'plane') continue;
        const big = p.marked || p === spec;
        mctx.fillStyle = p.marked ? '#ff3b4f' : p === spec ? '#ffd23f' : '#f4f7fb';
        mctx.beginPath();
        mctx.arc(p.x * k, p.y * k, big ? 3.6 : 2.1, 0, TAU);
        mctx.fill();
        if (big) { mctx.strokeStyle = '#000'; mctx.lineWidth = 1; mctx.stroke(); }
      }
      mctx.strokeStyle = 'rgba(255,255,255,.75)';
      mctx.lineWidth = 1;
      mctx.strokeRect((cam.x - vw / 2 / cam.z) * k, (cam.y - vh / 2 / cam.z) * k, (vw / cam.z) * k, (vh / cam.z) * k);
    }

    let lastHeading = -1;
    function updateCompass() {
      const p = spec;
      const dir = p ? p.dir : t * 0.05;
      const heading = ((((dir * 180) / Math.PI + 90) % 360) + 360) % 360;
      const h = Math.round(heading * 2) / 2;
      if (h === lastHeading) return;
      lastHeading = h;
      // strip 시작 = -360°, 칸 = 15° = 24px. 현재 방위가 가운데에 오도록
      const px = ((h + 360) / 15) * 24 + 12;
      H.strip.style.transform = `translateX(${-px}px)`;
    }

    let last = performance.now();
    let frames = 0;
    function frame(now) {
      if (!rt.alive) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const sdt = dt * rt.speed;
      t += sdt;
      frames++;
      if (!map || !vw) return;

      if (camT.follow) { camT.x = camT.follow.x; camT.y = camT.follow.y; }
      const ck = 1 - Math.exp(-dt * 3.2);
      cam.x += (camT.x - cam.x) * ck;
      cam.y += (camT.y - cam.y) * ck;
      cam.z *= (camT.z / cam.z) ** ck;
      // 지도 밖이 보이지 않게
      const hw = vw / 2 / cam.z;
      const hh = vh / 2 / cam.z;
      cam.x = hw * 2 < WORLD ? clamp(cam.x, hw, WORLD - hw) : WORLD / 2;
      cam.y = hh * 2 < WORLD ? clamp(cam.y, hh, WORLD - hh) : WORLD / 2;
      shakeAmp *= Math.exp(-dt * 6);
      zonePulse = Math.max(0, zonePulse - dt * 2);
      const sx = (rnd() - 0.5) * shakeAmp;
      const sy = (rnd() - 0.5) * shakeAmp;
      PS = clamp(0.95 / cam.z, 1, 2.3);

      updateWorld(sdt);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#0c1311';
      ctx.fillRect(0, 0, vw, vh);
      ctx.save();
      ctx.translate(vw / 2 + sx, vh / 2 + sy);
      ctx.scale(cam.z, cam.z);
      ctx.translate(-cam.x, -cam.y);
      drawBackdrop();

      ctx.drawImage(map.terrain, 0, 0, WORLD, WORLD);
      drawWater();
      ctx.strokeStyle = 'rgba(0,0,0,.6)';
      ctx.lineWidth = 3 / cam.z;
      ctx.strokeRect(0, 0, WORLD, WORLD);
      for (const d of decals) d(ctx);
      drawStrikes();
      for (const b of boxes) D.drawDeathBox(ctx, { ...b, scale: PS }, t);
      for (const s of sprites) if (!s.dead && s.layer === 'ground') s.draw(ctx);
      for (const v of vehicles) D.drawJeep(ctx, v.x, v.y, v.dir, v.color, PS * 0.85);

      const ground = players.filter((p) => p.state === 'ground' || p.state === 'dead').sort((a, b) => a.y - b.y);
      for (const p of ground) {
        if (p.marked && p.alive) {
          const pulse = (t * 2) % 1;
          ctx.strokeStyle = `rgba(255,50,70,${1 - pulse})`;
          ctx.lineWidth = 1.6 / cam.z * 1.5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, (10 + pulse * 14) * PS, 0, TAU);
          ctx.stroke();
        } else if (p === spec && p.alive) {
          ctx.strokeStyle = 'rgba(255,210,63,.85)';
          ctx.lineWidth = 1.5 / cam.z * 1.5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 10 * PS, 0, TAU);
          ctx.stroke();
        }
        D.drawSoldier(ctx, { ...p, scale: PS * (p.scale ?? 1) });
      }
      drawTracers();
      drawParts();
      drawZone();
      for (const s of sprites) if (!s.dead && s.layer === 'air') s.draw(ctx);
      for (const p of players) if (p.state === 'chute') D.drawChute(ctx, { ...p, scale: PS }, p.alt, p.chute);
      for (const s of sprites) if (!s.dead && s.layer === 'sky') s.draw(ctx);
      ctx.restore();
      for (let i = sprites.length - 1; i >= 0; i--) if (sprites[i].dead) sprites.splice(i, 1);

      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, vw, vh);
      if (slow < 1) {
        ctx.fillStyle = 'rgba(10,20,40,.22)';
        ctx.fillRect(0, 0, vw, vh);
      }
      drawScreenLabels(sx, sy);
      drawMini();
      updateCompass();
      if ((frames & 7) === 0) updateSpec();
    }

    /* ---------- 탈락 처리 ---------- */
    const itemSize = () => 15 * PS;
    const popAbove = (p, emoji, ms = 1400, size = 1) => {
      let sc = 0;
      const s = addSprite('air', (g) => D.drawItem(g, emoji, p.x, p.y - 20 * PS, itemSize() * sc * size));
      bg(tween(300, (k) => { sc = k < 0.7 ? (k / 0.7) * 1.3 : 1.3 - ((k - 0.7) / 0.3) * 0.3; }));
      bg(sleep(ms).then(() => { s.dead = true; }));
      return s;
    };
    const hit = (p, dmg, color = '#fff', crit = false) => {
      p.hp = Math.max(0, p.hp - dmg);
      floatText(p.x, p.y, crit ? `${dmg}!` : String(dmg), color, crit ? 17 : 13);
      p.wobble = (rnd() - 0.5) * 0.5;
      bg(sleep(90).then(() => { p.wobble = 0; }));
    };

    /** 탈락 확정 (순위·킬피드·HUD) */
    function markDead(victim, killer, ev, hl) {
      const rank = aliveCount();
      victim.alive = false;
      victim.marked = false;
      victim.hp = 0;
      victim.rank = rank;
      if (killer) killer.kills++;
      feed(killer, ev.w, victim, hl);
      updateHud();
      return rank;
    }
    /** 쓰러지는 연출 + 탈락 상자 */
    async function fallDown(p, box = true) {
      p.walking = false;
      p.aim = false;
      p.state = 'dead';
      await tween(380, (k) => { p.slump = k; }, easeIn);
      thud(0.22);
      dust(p.x, p.y, 6);
      if (box) {
        const b = { x: p.x, y: p.y, rot: (rnd() - 0.5) * 0.6, alpha: 0 };
        boxes.push(b);
        bg(tween(600, (k) => { b.alpha = k; }));
      }
      bg(sleep(900).then(() => tween(500, (k) => { p.alpha = 1 - k; })).then(() => { p.state = 'gone'; }));
    }
    const vanish = (p) => { p.state = 'gone'; };

    /* ---------- 탈락 연출 (kind) ---------- */
    const KIND = {
      async shot(v, k, ev, quick = false) {
        if (!k) return KIND.zap(v, k, ev, quick);
        if (!quick) await bring(k, v, 55 + rnd() * 40);
        face(k, v);
        k.aim = true;
        v.busy = true;
        const bursts = quick ? 1 + Math.floor(rnd() * 2) : 3;
        for (let b = 0; b < bursts; b++) {
          // 피해자 반격 (빗나감)
          if (!quick && b === 1 && rnd() < 0.7) {
            face(v, k);
            for (let i = 0; i < 3; i++) { tracer(v, k, '255,236,170', 16); tick(0.06); await sleep(70); }
            await sleep(150);
          }
          for (let i = 0; i < 3; i++) {
            tracer(k, v);
            tick(quick ? 0.06 : 0.12);
            if (!quick) hit(v, b === bursts - 1 && i === 2 ? v.hp : Math.min(v.hp - 1, 8 + Math.floor(rnd() * 14)), '#fff');
            await sleep(75);
          }
          if (b < bursts - 1) await sleep(quick ? 120 : 260);
        }
        if (!quick) floatText(v.x, v.y - 8, '처치!', '#ff4655', 15, 1.1);
        const rank = markDead(v, k, ev, !quick);
        await fallDown(v);
        return rank;
      },

      async snipe(v, k, ev, quick = false) {
        if (!k) return KIND.zap(v, k, ev, quick);
        if (!quick) {
          const s = spotNear(v, 190 + rnd() * 60, 0.2);
          const d = Math.hypot(k.x - s.x, k.y - s.y);
          if (d > 140) { k.x = s.x; k.y = s.y; } else await walkTo(k, s.x, s.y, 500);
          frameTwo(k, v, 1.35);
          face(k, v);
          k.aim = true;
          let laser = 0;
          const lz = addSprite('air', (g) => {
            if (!v.alive) return;
            g.save();
            g.strokeStyle = `rgba(255,40,40,${0.25 + laser * 0.45})`;
            g.lineWidth = 1 / cam.z * 1.5;
            g.beginPath();
            g.moveTo(k.x, k.y);
            g.lineTo(v.x, v.y);
            g.stroke();
            g.globalCompositeOperation = 'lighter';
            const gl = 8 * PS * (0.6 + 0.4 * Math.sin(t * 20));
            const gg = g.createRadialGradient(k.x, k.y, 0, k.x, k.y, gl);
            gg.addColorStop(0, 'rgba(255,255,255,.95)');
            gg.addColorStop(1, 'rgba(255,255,255,0)');
            g.fillStyle = gg;
            g.beginPath();
            g.arc(k.x, k.y, gl, 0, TAU);
            g.fill();
            g.restore();
          });
          beep(1200, 0.05, 0.06);
          await tween(1100, (kk) => { laser = kk; });
          lz.dead = true;
        }
        const tr = { ...k };
        tracer(tr, v, '255,250,220');
        tracers[tracers.length - 1].w = 3;
        tracers[tracers.length - 1].life = 0.25;
        k.flash = 1;
        thud(0.5);
        tick(0.3);
        shake(quick ? 2 : 7);
        if (!quick) floatText(v.x, v.y - 4, '헤드샷!', '#ffd23f', 18, 1.2);
        const rank = markDead(v, k, ev, !quick);
        const a = Math.atan2(v.y - k.y, v.x - k.x);
        const x0 = v.x;
        const y0 = v.y;
        bg(tween(260, (kk) => { v.x = x0 + Math.cos(a) * 10 * kk; v.y = y0 + Math.sin(a) * 10 * kk; }, easeOut));
        sparks(v.x, v.y, 10, '255,120,120');
        await fallDown(v);
        return rank;
      },

      async melee(v, k, ev, quick = false) {
        if (!k) return KIND.zap(v, k, ev, quick);
        if (!quick) {
          await bring(k, v, 50);
          face(v, k);
          popAbove(v, '❗', 700);
          await sleep(300);
        }
        // 돌진
        const a = Math.atan2(v.y - k.y, v.x - k.x);
        const tx = v.x - Math.cos(a) * 9;
        const ty = v.y - Math.sin(a) * 9;
        await walkTo(k, tx, ty, quick ? 250 : 380, easeIn);
        let sw = 0;
        const weapon = ev.w;
        const sp = addSprite('air', (g) => D.drawItem(g, weapon, k.x + Math.cos(a - 1.2 + sw * 2.4) * 10 * PS, k.y + Math.sin(a - 1.2 + sw * 2.4) * 10 * PS, itemSize() * 1.1, 0, a + sw * 3));
        await tween(180, (kk) => { sw = kk; }, easeIn);
        thud(0.5);
        tick(0.4);
        shake(6);
        ring(v.x, v.y, '255,255,255', 4, 60, 0.4, 2.5);
        if (!quick) floatText(v.x, v.y, '퍽!', '#fff', 20, 0.9);
        sp.dead = true;
        const rank = markDead(v, k, ev, !quick);
        const x0 = v.x;
        const y0 = v.y;
        v.state = 'dead';
        await tween(360, (kk) => {
          v.x = x0 + Math.cos(a) * 26 * kk;
          v.y = y0 + Math.sin(a) * 26 * kk;
          v.lift = Math.sin(kk * Math.PI) * 0.8;
          v.dir += 0.5;
        }, easeOut);
        v.lift = 0;
        await fallDown(v);
        return rank;
      },

      async boom(v, k, ev, quick = false) {
        const g = { x: 0, y: 0, h: 0, rot: 0 };
        const emoji = ['💥', '✈️'].includes(ev.w) ? '💣' : ev.w;
        const s = addSprite('air', (gg) => D.drawItem(gg, emoji, g.x, g.y, itemSize() * 0.9, g.h, g.rot));
        if (k && !quick) {
          await bring(k, v, 70);
          k.aim = true;
          const x0 = k.x;
          const y0 = k.y;
          await tween(700, (kk) => {
            g.x = lerp(x0, v.x + 4, kk);
            g.y = lerp(y0, v.y + 4, kk);
            g.h = Math.sin(kk * Math.PI) * 60;
            g.rot = kk * 12;
          });
        } else {
          g.x = v.x + 5;
          g.y = v.y + 5;
          if (!quick) popAbove(v, ev.e, 1300);
          await tween(quick ? 200 : 500, (kk) => { g.h = (1 - kk) * 40; });
        }
        if (!quick) {
          face(v, g);
          popAbove(v, '❗', 600);
          for (let i = 0; i < 3; i++) { beep(1400, 0.05, 0.08); await sleep(160 - i * 30); }
        }
        s.dead = true;
        explode(g.x, g.y, quick ? 0.7 : 1);
        const rank = markDead(v, k, ev, !quick);
        const a = Math.atan2(v.y - g.y, v.x - g.x) || rnd() * TAU;
        const x0 = v.x;
        const y0 = v.y;
        v.state = 'dead';
        await tween(500, (kk) => {
          v.x = x0 + Math.cos(a) * 30 * kk;
          v.y = y0 + Math.sin(a) * 30 * kk;
          v.lift = Math.sin(kk * Math.PI) * 1.6;
          v.dir += 0.4;
        }, easeOut);
        v.lift = 0;
        await fallDown(v);
        return rank;
      },

      async slip(v, k, ev) {
        const a = v.dir;
        const tx = v.x + Math.cos(a) * 22;
        const ty = v.y + Math.sin(a) * 22;
        const peel = addSprite('ground', (g) => D.drawItem(g, ev.w, tx, ty, itemSize() * 0.8));
        await sleep(300);
        await walkTo(v, tx, ty, 650, (kk) => kk);
        tick(0.3);
        const x0 = v.x;
        const y0 = v.y;
        v.walking = false;
        const rank = markDead(v, k, ev, true);
        v.state = 'dead';
        await tween(700, (kk) => {
          v.x = x0 + Math.cos(a) * 30 * easeOut(kk);
          v.y = y0 + Math.sin(a) * 30 * easeOut(kk);
          v.dir += 0.45;
          v.lift = Math.sin(kk * Math.PI) * 0.9;
        });
        v.lift = 0;
        floatText(v.x, v.y, '꽈당!', '#ffd23f', 16);
        shake(4);
        await fallDown(v);
        bg(sleep(1500).then(() => { peel.dead = true; }));
        return rank;
      },

      async fall(v, k, ev) {
        if (ev.w === '🪂') {
          // 낙하산 고장: 하늘에서 그대로 떨어진다
          v.state = 'chute';
          v.alt = 1;
          const x0 = v.x;
          let flap = 0;
          await tween(1300, (kk) => {
            v.alt = 1 - easeIn(kk);
            flap += 0.6;
            v.x = x0 + Math.sin(flap) * 3 * (1 - kk);
            v.phase += 0.8;
          });
          v.state = 'ground';
          v.alt = 0;
          thud(0.6);
          shake(8);
          dust(v.x, v.y, 18);
          ring(v.x, v.y, '255,255,255', 4, 60, 0.5, 2);
          floatText(v.x, v.y, '쿵!', '#fff', 20);
        } else {
          const crate = ev.w === '📦';
          const it = { h: 520 };
          const s = addSprite('air', (g) => (crate ? D.drawCrate(g, v.x, v.y, it.h, t, PS * 0.9) : D.drawItem(g, ev.e, v.x, v.y, itemSize(), it.h, it.h * 0.02)));
          popAbove(v, '❓', 700);
          await tween(1000, (kk) => { it.h = 520 * (1 - kk); }, easeIn);
          s.dead = true;
          thud(0.6);
          shake(7);
          dust(v.x, v.y, 16);
          if (crate) boxes.push({ x: v.x + 3, y: v.y + 2, rot: 0.2, alpha: 1 });
          floatText(v.x, v.y, '쿵!', '#fff', 20);
        }
        const rank = markDead(v, k, ev, true);
        await fallDown(v, ev.w !== '📦');
        return rank;
      },

      async zap(v, k, ev, quick = false) {
        if (quick) {
          popAbove(v, ev.e, 900, 0.8);
          await sleep(300);
        } else {
          popAbove(v, ev.e, 1800, 1.3);
          await tween(1100, (kk) => { v.wobble = Math.sin(kk * 26) * 0.35 * (1 - kk * 0.4); });
          v.wobble = 0;
        }
        const rank = markDead(v, k, ev, !quick);
        await fallDown(v);
        return rank;
      },

      async chase(v, k, ev) {
        const c = spotNear(v, 45);
        const mon = { x: c.x, y: c.y };
        const s = addSprite('air', (g) => D.drawItem(g, ev.w, mon.x, mon.y + Math.abs(Math.sin(t * 14)) * -3, itemSize() * 1.1));
        popAbove(v, '😱', 800);
        await sleep(400);
        const cx = v.x;
        const cy = v.y;
        const a0 = Math.atan2(v.y - mon.y, v.x - mon.x);
        v.walking = true;
        await tween(1700, (kk) => {
          const a = a0 + kk * TAU * 1.2;
          const nx = cx + Math.cos(a) * 24 - Math.cos(a0) * 24;
          const ny = cy + Math.sin(a) * 24 - Math.sin(a0) * 24;
          v.dir = Math.atan2(ny - v.y, nx - v.x);
          v.x = nx;
          v.y = ny;
          v.phase += 0.7;
          const tx = cx + Math.cos(a - 0.6) * 24 - Math.cos(a0) * 24;
          const ty = cy + Math.sin(a - 0.6) * 24 - Math.sin(a0) * 24;
          mon.x = lerp(mon.x, tx, 0.25);
          mon.y = lerp(mon.y, ty, 0.25);
          if (rnd() < 0.15) dust(v.x, v.y, 1);
        });
        v.walking = false;
        const rank = markDead(v, k, ev, true);
        await fallDown(v);
        const mx = mon.x;
        const my = mon.y;
        bg(tween(900, (kk) => { mon.x = mx + kk * 80; mon.y = my - kk * 20; }).then(() => { s.dead = true; }));
        return rank;
      },

      async fly(v, k, ev) {
        popAbove(v, ev.e, 1200, 1.2);
        await sleep(500);
        const ufo = ev.w === '🛸';
        let beam = 0;
        const s = ufo ? addSprite('sky', (g) => {
          g.save();
          g.globalAlpha = beam;
          const bgr = g.createLinearGradient(v.x, v.y - 120, v.x, v.y);
          bgr.addColorStop(0, 'rgba(140,255,200,.7)');
          bgr.addColorStop(1, 'rgba(140,255,200,.05)');
          g.fillStyle = bgr;
          g.beginPath();
          g.moveTo(v.x - 6, v.y - 120);
          g.lineTo(v.x + 6, v.y - 120);
          g.lineTo(v.x + 22, v.y + 4);
          g.lineTo(v.x - 22, v.y + 4);
          g.closePath();
          g.fill();
          g.restore();
          D.drawItem(g, '🛸', v.x, v.y - 125, itemSize() * 2.2);
        }) : null;
        if (ufo) await tween(500, (kk) => { beam = kk; });
        const x0 = v.x;
        const y0 = v.y;
        const rank = markDead(v, k, ev, true);
        boxes.push({ x: x0, y: y0, rot: 0.1, alpha: 1 });
        await tween(1300, (kk) => {
          v.lift = kk * 4;
          v.dir += 0.3;
          v.y = y0 - kk * (ufo ? 90 : 40);
          v.x = x0 + (ufo ? 0 : kk * 50);
          v.alpha = 1 - Math.max(0, kk - 0.6) / 0.4;
          if (rnd() < 0.3) emit({ x: v.x, y: v.y, size: 1.5, life: 0.6, color: '255,240,180', kind: 'glow' });
        }, easeIn);
        if (s) { await tween(300, (kk) => { beam = 1 - kk; }); s.dead = true; }
        vanish(v);
        return rank;
      },

      async water(v, k, ev) {
        const w = map.nearestWater(v.x, v.y);
        if (w.d < 260) {
          camT.follow = v;
          await walkTo(v, w.bank.x, w.bank.y, clamp(w.d * 8, 500, 1800));
          popAbove(v, '🏊', 900);
          await walkTo(v, w.water.x, w.water.y, 600);
          camT.follow = null;
        } else {
          popAbove(v, ev.e, 1000);
          await sleep(600);
        }
        splash(0.5);
        for (let i = 0; i < 14; i++) {
          const a = rnd() * TAU;
          emit({ x: v.x, y: v.y, vx: Math.cos(a) * 50, vy: Math.sin(a) * 50, size: 1.4, life: 0.6, color: '230,248,255' });
        }
        ring(v.x, v.y, '255,255,255', 3, 40, 0.9);
        ring(v.x, v.y, '200,240,255', 2, 26, 0.7);
        const rank = markDead(v, k, ev, true);
        v.state = 'dead';
        await tween(600, (kk) => { v.alpha = 1 - kk; v.scale = 1 - kk * 0.5; });
        vanish(v);
        return rank;
      },

      async storm(v, k, ev, quick = false) {
        const n0 = quick ? 3 : 4;
        for (let i = 0; i < n0; i++) {
          zonePulse = 0.6;
          ring(v.x, v.y, '90,170,255', 3, 30, 0.5, 2);
          emit({ x: v.x, y: v.y, size: 10 * PS, life: 0.3, color: '80,150,255', kind: 'glow' });
          hit(v, i === n0 - 1 ? v.hp : Math.min(v.hp - 1, 18 + Math.floor(rnd() * 10)), '#7fc4ff');
          tick(0.08);
          await sleep(quick ? 260 : 380);
        }
        const rank = markDead(v, k, ev, !quick);
        await fallDown(v);
        return rank;
      },

      async car(v, k, ev) {
        // 처치자가 지프를 몰고 돌진
        let start;
        if (k && Math.hypot(k.x - v.x, k.y - v.y) < 320 && Math.hypot(k.x - v.x, k.y - v.y) > 120) start = { x: k.x, y: k.y };
        else start = spotNear(v, 220, 0.2);
        const a = Math.atan2(v.y - start.y, v.x - start.x);
        const end = { x: v.x + Math.cos(a) * 150, y: v.y + Math.sin(a) * 150 };
        const car = { x: start.x, y: start.y, dir: a, color: pickR(['#55613f', '#7a3b2e', '#3c5872', '#8a7a3c']) };
        if (k) { k.state = 'car'; k.busy = true; }
        const cs = addSprite('air', (g) => D.drawJeep(g, car.x, car.y, car.dir, car.color, PS * 0.85));
        const stop = engine({ freq: 58, volume: 0.1 });
        stopSounds.add(stop);
        frameTwo(start, v, 1.4);
        face(v, car);
        await sleep(200);
        popAbove(v, '😨', 800);
        const total = Math.hypot(end.x - start.x, end.y - start.y);
        const hitAt = Math.hypot(v.x - start.x, v.y - start.y) / total;
        let hitDone = false;
        let rank = 0;
        await tween(1500, (kk) => {
          const e = easeIn(kk) * 0.5 + kk * 0.5;
          car.x = lerp(start.x, end.x, e);
          car.y = lerp(start.y, end.y, e);
          if (rnd() < 0.6) emit({ x: car.x - Math.cos(a) * 12, y: car.y - Math.sin(a) * 12, size: 3, grow: 10, life: 0.8, color: '170,150,120', kind: 'smoke' });
          if (!hitDone && e >= hitAt - 0.02) {
            hitDone = true;
            thud(0.7);
            shake(9);
            ring(v.x, v.y, '255,255,255', 4, 60, 0.4, 2.5);
            floatText(v.x, v.y, '쾅!', '#fff', 20);
            rank = markDead(v, k, ev, true);
            v.state = 'dead';
            const x0 = v.x;
            const y0 = v.y;
            const side = rnd() < 0.5 ? -1 : 1;
            bg(tween(600, (q2) => {
              v.x = x0 + Math.cos(a + side * 0.5) * 50 * easeOut(q2);
              v.y = y0 + Math.sin(a + side * 0.5) * 50 * easeOut(q2);
              v.lift = Math.sin(q2 * Math.PI) * 2;
              v.dir += 0.5;
            }).then(() => { v.lift = 0; return fallDown(v); }));
          }
        });
        stop();
        cs.dead = true;
        car.x = end.x;
        car.y = end.y;
        vehicles.push(car);
        if (k) {
          k.state = 'ground';
          k.x = car.x + Math.cos(a + Math.PI / 2) * 12;
          k.y = car.y + Math.sin(a + Math.PI / 2) * 12;
          k.dir = a;
        }
        await sleep(500);
        return rank;
      },
    };

    /* ---------- 이벤트 진행 ---------- */
    const pick = {
      solo: bag(L.SOLO),
      duo: bag(L.DUO),
      duoShot: bag(L.DUO.filter((e) => e.k === 'shot' || e.k === 'snipe')),
      soloQuick: bag(L.SOLO.filter((e) => e.k === 'zap')),
      vehicle: bag(L.VEHICLE),
      supplySolo: bag(L.SUPPLY_SOLO),
      supplyDuo: bag(L.SUPPLY_DUO),
      storm: bag(L.STORM),
      air: bag(L.AIRSTRIKE),
      landing: bag(L.LANDING),
      landingDuo: bag(L.LANDING_DUO),
      final: bag(L.FINAL),
      flavor: bag(L.FLAVOR),
      skirmish: bag(L.SKIRMISH_CAPS),
    };
    const killerFor = (v, exclude = []) => {
      const pool = onGround().filter((p) => p !== v && !exclude.includes(p) && !p.busy);
      const pool2 = pool.length ? pool : onGround().filter((p) => p !== v && !exclude.includes(p));
      if (!pool2.length) return null;
      const kl = killLeader();
      if (kl && kl.kills >= 2 && pool2.includes(kl) && rnd() < 0.3) return kl;
      // 가까운 사람 위주로, 가끔은 멀리서
      return rnd() < 0.8 ? nearestTo(v, pool2) : pickR(pool2);
    };

    /** 한 명 집중 조명 */
    async function spotlight(v, type, opts = {}) {
      let ev;
      let k = null;
      if (type === 'landing') {
        if (randomInt(3) === 0) { k = killerFor(v); ev = k ? pick.landingDuo() : pick.landing(); } else ev = pick.landing();
      } else if (type === 'vehicle') { k = killerFor(v); ev = pick.vehicle(); }
      else if (type === 'storm') ev = pick.storm();
      else if (type === 'final') { k = opts.killer; ev = pick.final(); }
      else if (type === 'duo') { k = killerFor(v); ev = k ? pick.duo() : pick.solo(); }
      else ev = pick.solo();
      if (!k && (type === 'vehicle' || type === 'final')) ev = pick.solo();
      if (ev.k === 'water' && map.nearestWater(v.x, v.y).d > 260) ev = pick.solo();
      if (ev.k === 'water' && map.nearestWater(v.x, v.y).d > 260) ev = { ...ev, k: 'zap' };

      v.busy = true;
      v.walking = false;
      v.marked = true;
      if (k) { k.busy = true; k.walking = false; }
      spec = v;
      setLoc(v.x, v.y);
      if (type !== 'final') {
        if (k && (ev.k === 'shot' || ev.k === 'melee' || ev.k === 'boom')) focus(v.x, v.y, 210);
        else if (ev.k === 'storm') focus(v.x, v.y, 260);
        else focus(v.x, v.y, ev.k === 'fly' ? 230 : 170);
        say('👁️', `관전 중 · ${v.name}${k ? `  ⚔️ ${k.name}` : ''}`, 'red');
        await sleep(650);
      }
      if (k && type !== 'final' && (ev.k === 'shot' || ev.k === 'melee' || ev.k === 'boom')) {
        // 처치자가 다가오는 동안 두 사람을 함께 잡는다
        const sp = spotNear(v, 60);
        frameTwo(v, Math.hypot(k.x - v.x, k.y - v.y) > 220 ? sp : k, 1.6);
      }
      const rank = await KIND[ev.k](v, k, ev);
      const text = L.fill(ev.t, v.name, k?.name);
      say(ev.e, text, 'red');
      log(`#${rank}`, text);
      toast(rank, v.name, `${ev.w} ${k ? `${k.name}의 처치` : '자멸'}`);
      if (k) spec = k;
      await sleep(type === 'final' ? 600 : 1350);
      release(k);
      return rank;
    }

    /** 교전: 여러 명이 빠르게 */
    async function skirmish(victims) {
      ambient = false;
      const cx = victims.reduce((a, p) => a + p.x, 0) / victims.length;
      const cy = victims.reduce((a, p) => a + p.y, 0) / victims.length;
      // 흩어져 있는 피해자들이 교전 지역 근처로 모인다
      const hot = randomSpot((c) => inZone(c.x, c.y, zone, 0.7) && Math.hypot(c.x - cx, c.y - cy) < 260) || { x: cx, y: cy };
      const spread = 50 + Math.min(80, victims.length * 6);
      const moves = [];
      for (const v of victims) {
        v.busy = true;
        if (Math.hypot(v.x - hot.x, v.y - hot.y) > spread * 1.6) {
          const s = spotNear(hot, rnd() * spread, 1);
          v.x = s.x + (rnd() - 0.5) * 30;
          v.y = s.y + (rnd() - 0.5) * 30;
          moves.push(walkTo(v, s.x, s.y, 500));
        }
      }
      // 처치자 몇 명도 근처로
      const kcount = Math.max(1, Math.min(victims.length, Math.ceil(victims.length / 2)));
      const kpool = onGround().filter((p) => !victims.includes(p));
      const kset = [];
      const kl0 = killLeader();
      if (kl0 && kl0.kills >= 2 && kpool.includes(kl0) && rnd() < 0.5) { kpool.splice(kpool.indexOf(kl0), 1); kset.push(kl0); kl0.busy = true; const s0 = spotNear(hot, spread, 0.4); kl0.x = s0.x; kl0.y = s0.y; }
      for (let i = kset.length; i < kcount && kpool.length; i++) {
        const kk = nearestTo(hot, kpool);
        kpool.splice(kpool.indexOf(kk), 1);
        kset.push(kk);
        kk.busy = true;
        if (Math.hypot(kk.x - hot.x, kk.y - hot.y) > spread * 2) {
          const s = spotNear(hot, spread * (0.8 + rnd() * 0.6), 0.4);
          kk.x = s.x;
          kk.y = s.y;
        }
      }
      frameGroup([...victims, ...kset], 1.25, 200);
      setLoc(hot.x, hot.y);
      spec = kset[0] || null;
      const [capIcon, ...capRest] = pick.skirmish().replace('{n}', victims.length).split(' ');
      say(capIcon, capRest.join(' '), 'red');
      await Promise.all(moves);
      await sleep(400);
      const stagger = clamp(1500 / victims.length, 120, 460);
      const jobs = victims.map(async (v, i) => {
        await sleep(i * stagger);
        let k = kset.length ? kset[i % kset.length] : killerFor(v, victims);
        if (k && !k.alive) k = killerFor(v, victims);
        const solo = !k || rnd() < 0.18;
        const ev = solo ? pick.soloQuick() : pick.duoShot();
        let rank;
        if (solo) rank = await KIND.zap(v, null, ev, true);
        else {
          face(k, v);
          k.aim = true;
          rank = await KIND[ev.k](v, k, ev, true);
        }
        log(`#${rank}`, L.fill(ev.t, v.name, k?.name));
      });
      await Promise.all(jobs);
      await sleep(700);
      release(...kset);
      ambient = true;
    }

    /** 폭격 */
    async function airstrike(victims) {
      ambient = false;
      const c = randomSpot((p) => inZone(p.x, p.y, zone, 0.6)) || { x: zone.x, y: zone.y };
      const R = clamp(zone.r * 0.35, 60, 110);
      const strike = { x: c.x, y: c.y, r: R, k: 0, alpha: 1 };
      strikes.push(strike);
      focus(c.x, c.y, R * 3.2);
      setLoc(c.x, c.y);
      bg(banner('⚠ 경보', '폭격 구역 지정!', 1700, 'red'));
      say('✈️', '폭격 구역이 지정되었습니다! 빨간 구역에서 벗어나세요', 'red');
      for (const v of victims) v.busy = true;
      const moves = [];
      // 피해자는 구역 안으로 (못 빠져나감), 나머지는 탈출
      for (const v of victims) {
        const a = rnd() * TAU;
        const d = Math.sqrt(rnd()) * R * 0.75;
        const tx = c.x + Math.cos(a) * d;
        const ty = c.y + Math.sin(a) * d;
        if (Math.hypot(v.x - tx, v.y - ty) > 240) { v.x = tx + Math.cos(a) * 60; v.y = ty + Math.sin(a) * 60; }
        moves.push(walkTo(v, tx, ty, 1200 + rnd() * 300));
      }
      for (const p of onGround()) {
        if (victims.includes(p) || p.busy) continue;
        const d = Math.hypot(p.x - c.x, p.y - c.y);
        if (d < R + 30) {
          const a = Math.atan2(p.y - c.y, p.x - c.x);
          moves.push(walkTo(p, c.x + Math.cos(a) * (R + 50), c.y + Math.sin(a) * (R + 50), 1400).then(() => release(p)));
        }
      }
      const siren = (async () => { for (let i = 0; i < 3; i++) { beep(880, 0.18, 0.08); await sleep(260); beep(620, 0.18, 0.08); await sleep(260); } })();
      await Promise.all([tween(700, (k) => { strike.k = easeOut(k); }), ...moves, siren]);
      // 폭격기 통과
      const ang = rnd() * TAU;
      const jet = { x: c.x - Math.cos(ang) * 700, y: c.y - Math.sin(ang) * 700 };
      const js = addSprite('sky', (g) => D.drawJet(g, jet.x, jet.y, ang, 1));
      const stop = engine({ freq: 90, volume: 0.1 });
      stopSounds.add(stop);
      const bombs = [];
      const nb = 10 + victims.length * 2;
      for (let i = 0; i < nb; i++) {
        const a = rnd() * TAU;
        const d = Math.sqrt(rnd()) * R;
        bombs.push({ x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d, at: 0.3 + rnd() * 0.55, v: null, done: false });
      }
      victims.forEach((v, i) => { bombs[i].v = v; bombs[i].at = 0.35 + (i / victims.length) * 0.45; });
      const logs = [];
      const falls = [];
      await tween(2300, (k) => {
        jet.x = c.x + Math.cos(ang) * lerp(-700, 700, k);
        jet.y = c.y + Math.sin(ang) * lerp(-700, 700, k);
        for (const b of bombs) {
          if (b.done || k < b.at) continue;
          b.done = true;
          const bx = b.v ? b.v.x : b.x;
          const by = b.v ? b.v.y : b.y;
          explode(bx + (rnd() - 0.5) * 6, by + (rnd() - 0.5) * 6, 0.8 + rnd() * 0.3);
          if (b.v && b.v.alive) {
            const v = b.v;
            const ev = pick.air();
            const rank = markDead(v, null, ev, false);
            logs.push([rank, L.fill(ev.t, v.name)]);
            v.state = 'dead';
            const a = rnd() * TAU;
            const x0 = v.x;
            const y0 = v.y;
            falls.push(tween(500, (q2) => {
              v.x = x0 + Math.cos(a) * 26 * q2;
              v.y = y0 + Math.sin(a) * 26 * q2;
              v.lift = Math.sin(q2 * Math.PI) * 1.5;
              v.dir += 0.3;
            }).then(() => { v.lift = 0; return fallDown(v); }));
          }
        }
      });
      stop();
      js.dead = true;
      await Promise.all(falls);
      for (const [rank, text] of logs) log(`#${rank}`, text);
      say('💥', `폭격 종료! ${victims.length}명이 휘말렸습니다`, 'red');
      await tween(500, (k) => { strike.alpha = 1 - k; });
      strikes.splice(strikes.indexOf(strike), 1);
      await sleep(400);
      ambient = true;
    }

    /** 자기장 피해 */
    async function stormBeat(victims) {
      ambient = false;
      if (victims.length === 1) { await spotlight(victims[0], 'storm'); ambient = true; return; }
      frameGroup(victims, 1.3, 260);
      say('🌀', `자기장 피해! ${victims.length}명이 안전지대에 들어오지 못했습니다`, 'blue');
      await sleep(600);
      const st = clamp(1500 / victims.length, 70, 180);
      const jobs = victims.map(async (v, i) => {
        await sleep(i * st);
        const ev = pick.storm();
        const rank = await KIND.storm(v, null, ev, true);
        log(`#${rank}`, L.fill(ev.t, v.name), 'z');
      });
      await Promise.all(jobs);
      await sleep(900);
      ambient = true;
    }

    /** 보급 상자 낙하 (탈락 없음 → 누군가 획득) */
    async function supplyDrop(victim = null) {
      ambient = false;
      const target = victim || pickR(onGround().filter((p) => !p.busy)) || living()[0];
      if (!target) return;
      const c = victim ? { x: victim.x + 2, y: victim.y + 2 } : spotNear(target, 70);
      focus(c.x, c.y, 300);
      setLoc(c.x, c.y);
      say('📦', '보급 상자 투하! 붉은 연막이 피어오른다', '');
      bg(banner('SUPPLY DROP', '보급 상자 투하', 1500));
      // 수송기
      const ang = rnd() * TAU;
      const pl = { x: c.x - Math.cos(ang) * 600, y: c.y - Math.sin(ang) * 600 };
      const ps = addSprite('sky', (g) => drawPlane(g, pl.x, pl.y, ang, 1));
      const stop = engine({ freq: 62, volume: 0.09 });
      stopSounds.add(stop);
      const crate = { h: 0, on: false };
      const cs = addSprite('air', (g) => { if (crate.on) D.drawCrate(g, c.x, c.y, crate.h, t, PS * 0.9); });
      await tween(1100, (k) => { pl.x = c.x + Math.cos(ang) * lerp(-600, 0, k); pl.y = c.y + Math.sin(ang) * lerp(-600, 0, k); });
      crate.on = true;
      crate.h = 400;
      const fly = bg(tween(1400, (k) => { pl.x = c.x + Math.cos(ang) * lerp(0, 600, k); pl.y = c.y + Math.sin(ang) * lerp(0, 600, k); }).then(() => { ps.dead = true; stop(); }));
      if (victim) {
        victim.busy = true;
        spec = victim;
        bg(walkTo(victim, c.x + 1, c.y + 1, 900));
      }
      let smokeT = 0;
      await tween(victim ? 1500 : 1700, (k, raw) => {
        crate.h = 400 * (1 - (victim ? easeIn(k) : k));
        smokeT += 1;
        if (smokeT % 4 === 0) smoke(c.x + 10, c.y + 8, '235,70,60');
      });
      crate.h = 0;
      thud(0.5);
      dust(c.x, c.y, 10);
      await fly;
      if (victim) {
        cs.dead = true;
        boxes.push({ x: c.x, y: c.y, rot: 0.15, alpha: 1 });
        shake(7);
        return true;
      }
      const smokeLoop = { on: true };
      bg((async () => { while (smokeLoop.on) { smoke(c.x + 10, c.y + 8, '235,70,60'); await sleep(130); } })());
      // 누군가 달려와 획득
      const looter = nearestTo(c, onGround().filter((p) => !p.busy)) || target;
      looter.busy = true;
      spec = looter;
      const d = Math.hypot(looter.x - c.x, looter.y - c.y);
      if (d > 200) { const s = spotNear(c, 80); looter.x = s.x; looter.y = s.y; }
      frameTwo(looter, c, 2);
      await walkTo(looter, c.x - 9, c.y, clamp(d * 6, 500, 1100));
      face(looter, c);
      await sleep(300);
      tick(0.3);
      const loot = pickR([['🌟', '금색 전설 장비'], ['🔫', '전설 등급 소총'], ['🛡️', '3레벨 방탄조끼'], ['🍳', '황금 프라이팬'], ['🎯', '15배율 저격총'], ['🧦', '양말 한 켤레']]);
      looter.gear.helm = 3;
      if (loot[0] !== '🧦') { looter.gear.vest = 3; looter.gear.gun = loot[1].includes('저격') ? 'SR★' : 'AR★'; }
      popAbove(looter, loot[0], 1800, 1.3);
      ring(c.x, c.y, '255,214,90', 4, 50, 0.7, 2);
      for (let i = 0; i < 10; i++) emit({ x: c.x, y: c.y, vx: (rnd() - 0.5) * 60, vy: -20 - rnd() * 40, size: 2, life: 0.8, color: '255,220,120', kind: 'glow' });
      cs.dead = true;
      smokeLoop.on = false;
      const text = loot[0] === '🧦' ? L.fill('{a이} 목숨 걸고 연 보급 상자에서… 양말 한 켤레를 얻었습니다', looter.name) : L.fill('{a이} 보급 상자에서 {b을} 획득했습니다!', looter.name, loot[1]);
      say(loot[0], text, 'green');
      log('보급', text, 'f');
      await sleep(1350);
      release(looter);
      ambient = true;
      return false;
    }

    /** 차량 드라이브 (탈락 없음) */
    async function driveBy() {
      const driver = pickR(onGround().filter((p) => !p.busy));
      if (!driver) return;
      ambient = false;
      driver.busy = true;
      spec = driver;
      const a = rnd() * TAU;
      const car = { x: driver.x, y: driver.y, dir: a, color: pickR(['#55613f', '#3c5872', '#8a7a3c']) };
      driver.state = 'car';
      const cs = addSprite('air', (g) => D.drawJeep(g, car.x, car.y, car.dir, car.color, PS * 0.85));
      camT.follow = car;
      camT.z = zoomFor(260);
      const text = L.fill(pickR([
        '{a이} 지프를 발견했습니다! 신나게 질주 중',
        '{a이} 차를 타고 드리프트 묘기를 부립니다',
        '{a이} 라디오를 켜고 전장 한복판을 드라이브 중입니다',
      ]), driver.name);
      say('🚙', text, 'green');
      log('차량', text, 'f');
      const stop = engine({ freq: 58, volume: 0.09 });
      stopSounds.add(stop);
      // 존 안쪽을 크게 도는 경로
      const cx = clamp(zone.x, 80, WORLD - 80);
      const cy = clamp(zone.y, 80, WORLD - 80);
      const rr = clamp(zone.r * 0.5, 60, 200);
      const a0 = Math.atan2(car.y - cy, car.x - cx);
      const sx = car.x;
      const sy = car.y;
      await tween(2300, (k) => {
        const an = a0 + k * 2.4;
        const tx = cx + Math.cos(an) * rr;
        const ty = cy + Math.sin(an) * rr;
        const nx = k < 0.2 ? lerp(sx, tx, k / 0.2) : tx;
        const ny = k < 0.2 ? lerp(sy, ty, k / 0.2) : ty;
        car.dir = Math.atan2(ny - car.y, nx - car.x) || car.dir;
        car.x = nx;
        car.y = ny;
        if (rnd() < 0.7) emit({ x: car.x - Math.cos(car.dir) * 12, y: car.y - Math.sin(car.dir) * 12, size: 3, grow: 10, life: 0.9, color: '170,150,120', kind: 'smoke' });
      });
      stop();
      camT.follow = null;
      cs.dead = true;
      vehicles.push(car);
      driver.state = 'ground';
      driver.x = car.x + Math.cos(car.dir + Math.PI / 2) * 12;
      driver.y = car.y + Math.sin(car.dir + Math.PI / 2) * 12;
      await sleep(700);
      release(driver);
      ambient = true;
    }

    /** 탈락 없는 이벤트 */
    async function flavor() {
      const pool = onGround().filter((p) => !p.busy);
      if (!pool.length) return;
      let ev = pick.flavor();
      for (let i = 0; i < 6 && ev.duo && pool.length < 2; i++) ev = pick.flavor();
      if (ev.duo && pool.length < 2) return;
      ambient = false;
      const a = pickR(pool);
      a.busy = true;
      a.walking = false;
      spec = a;
      let b = null;
      if (ev.duo) {
        b = nearestTo(a, pool.filter((p) => p !== a));
        b.busy = true;
        if (Math.hypot(b.x - a.x, b.y - a.y) > 120) { const s = spotNear(a, 90); b.x = s.x; b.y = s.y; }
        frameTwo(a, b, 2.2);
        const s = spotNear(a, 22, 0.2);
        await walkTo(b, s.x, s.y, 700);
        face(b, a);
        face(a, b);
      } else {
        focus(a.x, a.y, 150);
        await sleep(450);
      }
      setLoc(a.x, a.y);
      const text = L.fill(ev.t, a.name, b?.name);
      if (ev.fx === 'revive') {
        a.hp = 1;
        bg(tween(500, (k) => { a.slump = k * 0.7; }));
        popAbove(a, '💫', 900);
        await sleep(900);
        popAbove(a, ev.e, 1500, 1.3);
        ring(a.x, a.y, '120,255,160', 4, 40, 0.8, 2);
        for (let i = 0; i < 12; i++) emit({ x: a.x + (rnd() - 0.5) * 14, y: a.y + (rnd() - 0.5) * 14, vy: -30, size: 2, life: 0.9, color: '120,255,160', kind: 'glow' });
        await tween(400, (k) => { a.slump = 0.7 * (1 - k); });
        a.slump = 0;
        bg(tween(900, (k) => { a.hp = 1 + k * 74; }));
      } else if (ev.fx === 'heal') {
        a.hp = 35 + Math.floor(rnd() * 20);
        popAbove(a, ev.e, 1800, 1.3);
        for (let i = 0; i < 14; i++) emit({ x: a.x + (rnd() - 0.5) * 16, y: a.y + (rnd() - 0.5) * 12, vy: -25 - rnd() * 15, size: 1.8, life: 1, color: '120,255,160', kind: 'glow' });
        floatText(a.x, a.y, '+50', '#7dff9e', 15);
        bg(tween(1200, (k) => { a.hp = Math.min(100, a.hp + k * 3); }));
      } else if (ev.fx === 'hide') {
        popAbove(a, ev.e, 1600, 1.3);
        await tween(700, (k) => { a.alpha = 1 - k * 0.7; });
        bg(sleep(1500).then(() => tween(500, (k) => { a.alpha = 0.3 + k * 0.7; })));
      } else if (ev.fx === 'loot') {
        popAbove(a, ev.e, 1800, 1.3);
        ring(a.x, a.y, '255,214,90', 4, 40, 0.7, 2);
        a.gear.helm = Math.max(a.gear.helm, 2 + Math.floor(rnd() * 2));
      } else if (ev.fx === 'ally') {
        popAbove(a, ev.e, 1800, 1.3);
        if (b) popAbove(b, '🤝', 1500);
      } else {
        popAbove(a, ev.e, 1800, 1.3);
        bg(tween(900, (k) => { a.lift = Math.abs(Math.sin(k * Math.PI * 3)) * 0.25; a.dir += 0.12; }));
      }
      say(ev.e, text, 'green');
      log('이벤트', text, 'f');
      await sleep(1700);
      a.lift = 0;
      a.alpha = 1;
      release(a, b);
      ambient = true;
    }

    /* ---------- 자기장 ---------- */
    let zones = [];
    function planZones(count) {
      const rs = [];
      const r0 = 430;
      const rf = 48;
      for (let i = 0; i < count; i++) rs.push(count === 1 ? rf : r0 * (rf / r0) ** (i / (count - 1)));
      let prev = { x: WORLD / 2, y: WORLD / 2, r: 760 };
      const out = [];
      for (const r of rs) {
        const maxD = Math.max(0, prev.r - r) * 0.85;
        const c = randomSpot((p) => Math.hypot(p.x - prev.x, p.y - prev.y) <= maxD && p.x > r * 0.5 && p.y > r * 0.5 && p.x < WORLD - r * 0.5 && p.y < WORLD - r * 0.5, 400)
          || randomSpot((p) => Math.hypot(p.x - prev.x, p.y - prev.y) <= maxD, 400)
          || { x: prev.x, y: prev.y };
        const z = { x: c.x, y: c.y, r };
        out.push(z);
        prev = z;
      }
      return out;
    }
    let phaseIdx = 0;
    const showNext = (est) => {
      const z = zones[phaseIdx];
      if (!z) { next.show = false; return; }
      next.x = z.x;
      next.y = z.y;
      next.r = z.r;
      next.show = true;
      phaseCount = { left: est, total: est || 1, active: est > 0 };
      setPhase(`PHASE ${phaseIdx + 1}`, '자기장 축소까지');
    };
    async function shrink(stormVictims = [], est = 12) {
      ambient = false;
      const z = zones[phaseIdx];
      phaseCount.active = false;
      H.phaseT.textContent = '축소 중';
      setPhase(`PHASE ${phaseIdx + 1}`, '자기장이 줄어들고 있습니다', 'shrink');
      bg(banner(`PHASE ${phaseIdx + 1}`, '자기장이 줄어듭니다!', 1600, 'blue'));
      say('🌀', `자기장 축소 시작! 안전지대로 이동하세요 · ${phaseIdx + 1}단계`, 'blue');
      const z0 = { x: zone.x, y: zone.y, r: Math.min(zone.r, 760) };
      zone.r = z0.r;
      camT.follow = null;
      camT.x = lerp(zone.x, z.x, 0.5);
      camT.y = lerp(zone.y, z.y, 0.5);
      camT.z = zoomFor(Math.min(z0.r, 520) * 2.2);
      const moves = [];
      for (const p of stormVictims) {
        if (!p.alive || p.state !== 'ground') continue;
        p.busy = true;
        // 자기장 밖에 남겨진다
        const base = Math.atan2(p.y - z.y, p.x - z.x) || rnd() * TAU;
        let best = null;
        for (let i = 0; i < 16 && !best; i++) {
          const a = base + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.4;
          const d = z.r * (1.18 + rnd() * 0.2) + 12;
          const tx = clamp(z.x + Math.cos(a) * d, 15, WORLD - 15);
          const ty = clamp(z.y + Math.sin(a) * d, 15, WORLD - 15);
          if (Math.hypot(tx - z.x, ty - z.y) > z.r * 1.1) best = { x: tx, y: ty };
        }
        best ??= { x: z.x + z.r * 1.3, y: z.y };
        if (Math.hypot(p.x - best.x, p.y - best.y) > 300) {
          const a = Math.atan2(p.y - best.y, p.x - best.x);
          p.x = best.x + Math.cos(a) * 280;
          p.y = best.y + Math.sin(a) * 280;
        }
        moves.push(walkTo(p, best.x, best.y, 2300));
      }
      for (const p of onGround()) {
        if (p.busy || stormVictims.includes(p)) continue;
        if (Math.hypot(p.x - z.x, p.y - z.y) < z.r * 0.82) continue;
        const c = randomSpot((c) => Math.hypot(c.x - z.x, c.y - z.y) < z.r * 0.75, 80) || { x: z.x + (rnd() - 0.5) * z.r * 0.5, y: z.y + (rnd() - 0.5) * z.r * 0.5 };
        const d = Math.hypot(p.x - c.x, p.y - c.y);
        if (d > 320) { const a = Math.atan2(p.y - c.y, p.x - c.x); p.x = c.x + Math.cos(a) * 300; p.y = c.y + Math.sin(a) * 300; }
        moves.push(walkTo(p, c.x, c.y, 2400).then(() => release(p)));
      }
      await Promise.all([
        tween(2500, (k) => {
          zone.x = lerp(z0.x, z.x, k);
          zone.y = lerp(z0.y, z.y, k);
          zone.r = lerp(z0.r, z.r, k);
          H.bar.style.width = `${k * 100}%`;
        }, easeInOut),
        ...moves,
      ]);
      phaseIdx++;
      showNext(est);
      ambient = true;
      await sleep(300);
    }

    /* ---------- 비행 ---------- */
    async function flight() {
      setPhase('DROP', '낙하 지점을 고르는 중', 'drop');
      H.phaseT.textContent = '강하';
      const ang = rnd() * TAU;
      const off = (rnd() - 0.5) * 300;
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      const mx = WORLD / 2 - dy * off;
      const my = WORLD / 2 + dx * off;
      const Lr = 820;
      const sx = mx - dx * Lr;
      const sy = my - dy * Lr;
      const ex = mx + dx * Lr;
      const ey = my + dy * Lr;
      planeRoute = { sx, sy, ex, ey };
      const plane = { x: sx, y: sy };
      // 착지 지점: 거점 위주 + 흩어짐
      const spots = [];
      for (const p of players) {
        let best = null;
        let bestScore = -Infinity;
        for (let i = 0; i < 14; i++) {
          const c = rnd() < 0.55
            ? (() => { const poi = pickR(map.pois); return spotNear(poi, rnd() * 90, 1); })()
            : map.walk[Math.floor(rnd() * map.walk.length)];
          const dmin = spots.reduce((m, s) => Math.min(m, Math.hypot(s.x - c.x, s.y - c.y)), 400);
          const score = Math.min(dmin, 60) + rnd() * 20;
          if (score > bestScore) { bestScore = score; best = c; }
        }
        spots.push(best);
        p.landX = best.x;
        p.landY = best.y;
        const s = ((best.x - sx) * dx + (best.y - sy) * dy) / (2 * Lr);
        p.jumpAt = clamp(s + (rnd() - 0.5) * 0.08, 0.12, 0.9);
      }
      const planeS = addSprite('sky', (g) => drawPlane(g, plane.x, plane.y, ang, 1));
      const routeS = addSprite('ground', (g) => {
        g.save();
        g.strokeStyle = 'rgba(255,255,255,.5)';
        g.lineWidth = 2 / cam.z;
        g.setLineDash([10 / cam.z, 8 / cam.z]);
        g.beginPath();
        g.moveTo(sx, sy);
        g.lineTo(ex, ey);
        g.stroke();
        g.restore();
      });
      const stop = engine({ freq: 62, volume: 0.13 });
      stopSounds.add(stop);
      camT.follow = null;
      camT.z = fitZ * 1.15;
      const drops = [];
      let jumped = 0;
      await tween(5800, (k) => {
        plane.x = lerp(sx, ex, k);
        plane.y = lerp(sy, ey, k);
        planeRoute.px = plane.x;
        planeRoute.py = plane.y;
        camT.x = lerp(WORLD / 2, plane.x, 0.35);
        camT.y = lerp(WORLD / 2, plane.y, 0.35);
        for (const p of players) {
          if (p.state === 'plane' && k >= p.jumpAt) {
            p.state = 'chute';
            p.alt = 1;
            const jx = plane.x;
            const jy = plane.y;
            p.x = jx;
            p.y = jy;
            jumped++;
            if (jumped % 3 === 1) tick(0.08);
            H.phaseSub.textContent = `강하 인원 ${jumped} / ${n}`;
            drops.push(tween(2600, (kk) => {
              p.alt = 1 - kk;
              p.x = lerp(jx, p.landX, easeOut(kk)) + Math.sin(kk * 9 + p.phase) * 4 * (1 - kk);
              p.y = lerp(jy, p.landY, easeOut(kk));
              p.phase += 0.08;
            }).then(() => {
              p.state = 'ground';
              p.x = p.landX;
              p.y = p.landY;
              p.alt = 0;
              dust(p.x, p.y, 5);
              p.busy = false;
              p.wait = rnd() * 1.2;
              pickTarget(p);
            }));
          }
        }
      });
      stop();
      planeS.dead = true;
      routeS.dead = true;
      planeRoute = null;
      await Promise.all(drops);
    }

    /* ---------- 최후의 결전 ---------- */
    async function showdown(loser, winner) {
      ambient = false;
      const c = { x: zone.x, y: zone.y };
      const a = rnd() * TAU;
      const pa = { x: c.x + Math.cos(a) * 30, y: c.y + Math.sin(a) * 30 };
      const pb = { x: c.x - Math.cos(a) * 30, y: c.y - Math.sin(a) * 30 };
      loser.busy = true;
      winner.busy = true;
      bg(banner('FINAL', `최후의 결전 · ${loser.name} vs ${winner.name}`, 1900));
      await Promise.all([
        walkTo(loser, pa.x, pa.y, 1100),
        walkTo(winner, pb.x, pb.y, 1100),
      ]);
      face(loser, winner);
      face(winner, loser);
      loser.hp = 100;
      winner.hp = 100;
      frameTwo(loser, winner, 2.4);
      spec = winner;
      // 화면 표시 순서는 무작위 (왼쪽=승자 고정이 아니도록)
      const left = rnd() < 0.5 ? winner : loser;
      const right = left === winner ? loser : winner;
      const vsL = H.vs.querySelector('.side.l');
      const vsR = H.vs.querySelector('.side.r');
      vsL.querySelector('b').textContent = left.name;
      vsR.querySelector('b').textContent = right.name;
      const hpEl = (p) => (p === left ? vsL : vsR).querySelector('.ry-hp');
      setHp(hpEl(left), 100);
      setHp(hpEl(right), 100);
      setPhase('FINAL', '최후의 결전', 'shrink');
      H.phaseT.textContent = '1 VS 1';
      phaseCount.active = false;
      await sleep(500);
      H.vs.classList.add('on');
      say('⚔️', '단 두 명만 남았습니다. 최후의 1인은 누구인가!', 'red');
      // 공방
      const rounds = 3;
      for (let r = 0; r < rounds; r++) {
        const shooterWins = rnd() < 0.5;
        const sh = shooterWins ? winner : loser;
        const tg = sh === winner ? loser : winner;
        sh.aim = true;
        const dmg = 8 + Math.floor(rnd() * 12);
        for (let i = 0; i < 3; i++) {
          const land = rnd() < 0.6 && tg.hp - dmg > 12;
          tracer(sh, tg, '255,236,170', land ? 0 : 14);
          tick(0.12);
          if (land) { hit(tg, dmg); setHp(hpEl(tg), tg.hp); }
          await sleep(110);
        }
        // 엄폐 이동
        const s1 = spotNear(sh, 10);
        bg(walkTo(sh, s1.x, s1.y, 300).then(() => face(sh, tg)));
        await sleep(420);
      }
      // 슬로모션 결정타
      const ev = pick.final();
      slow = 0.28;
      applySpeed();
      scene.classList.add('slow');
      frameTwo(loser, winner, 1.7);
      say('⏱️', '…', 'red');
      winner.aim = true;
      face(winner, loser);
      await sleep(260);
      loser.hp = Math.min(loser.hp, 18);
      setHp(hpEl(loser), loser.hp);
      floatText(loser.x, loser.y, '!', '#ff4655', 18);
      await sleep(200);
      if (ev.k === 'melee') {
        bg(sleep(420).then(() => { slow = 1; applySpeed(); }));
        await KIND.melee(loser, winner, ev, true);
      } else {
        tracer(winner, loser, '255,250,220');
        tracers[tracers.length - 1].w = 3;
        tracers[tracers.length - 1].life = 0.5;
        thud(0.6);
        tick(0.4);
        shake(10);
        floatText(loser.x, loser.y - 4, '최후의 한 발!', '#ffd23f', 18, 1.6);
        markDead(loser, winner, ev, true);
        const an = Math.atan2(loser.y - winner.y, loser.x - winner.x);
        const x0 = loser.x;
        const y0 = loser.y;
        sparks(loser.x, loser.y, 14, '255,140,140');
        await tween(400, (k) => { loser.x = x0 + Math.cos(an) * 14 * k; loser.y = y0 + Math.sin(an) * 14 * k; }, easeOut);
        slow = 1;
        applySpeed();
        await fallDown(loser);
      }
      setHp(hpEl(loser), 0);
      slow = 1;
      applySpeed();
      scene.classList.remove('slow');
      const text = L.fill(ev.t, loser.name, winner.name);
      say(ev.e, text, 'red');
      log('#2', text);
      await sleep(900);
      H.vs.classList.remove('on');
    }

    function boardHtml() {
      const top = players.slice().sort((a, b) => b.kills - a.kills || (a.rank ?? 0) - (b.rank ?? 0)).filter((p) => p.kills > 0).slice(0, 3);
      if (!top.length) return '';
      return `<div class="board"><div class="h"><span>킬 랭킹</span><span>킬</span></div>${top.map((p, i) => `<div><span>${['🥇', '🥈', '🥉'][i]} ${esc(p.name)}</span><em>${p.kills}</em></div>`).join('')}</div>`;
    }

    async function celebrate(w) {
      focus(w.x, w.y, 110);
      spec = w;
      w.busy = true;
      w.aim = false;
      setPhase('WINNER', '경기 종료', '');
      H.phaseT.textContent = '#1';
      let rays = 0;
      const glow = addSprite('ground', (g) => {
        g.save();
        g.translate(w.x, w.y);
        g.rotate(t * 0.5);
        for (let i = 0; i < 14; i++) {
          g.rotate(TAU / 14);
          const gr = g.createLinearGradient(0, 0, 70 * PS, 0);
          gr.addColorStop(0, `rgba(255,220,110,${0.5 * rays})`);
          gr.addColorStop(1, 'rgba(255,220,110,0)');
          g.fillStyle = gr;
          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(70 * PS, -7 * PS);
          g.lineTo(70 * PS, 7 * PS);
          g.closePath();
          g.fill();
        }
        g.restore();
      });
      bg(tween(800, (k) => { rays = k; }));
      fanfare();
      const cols = ['#ffd23f', '#ff4655', '#43e0ff', '#7dff9e', '#ffffff', '#ff9a1f'];
      for (let i = 0; i < 90; i++) {
        const a = -Math.PI / 2 + (rnd() - 0.5) * 2.4;
        const sp = 60 + rnd() * 120;
        emit({ x: w.x, y: w.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, size: rnd() * 6, life: 1.6 + rnd(), color: pickR(cols), kind: 'confetti', drag: 0.94 });
      }
      bg(tween(1600, (k) => { w.lift = Math.abs(Math.sin(k * Math.PI * 4)) * 0.3; w.dir += 0.05; }));
      say('🏆', `${L.josa(w.name, '이')} ${n}명 중 최후의 1인이 되었습니다!`, '');
      log('#1', `${w.name} · 최후의 1인 (${w.kills}킬)`, 'w');
      await sleep(1100);
      H.hud.classList.add('off');
      H.win.innerHTML = `
        <div class="t1">🏆 최후의 1인!</div>
        <div class="nm">${esc(w.name)}</div>
        <div class="meta"><span>순위 <b>#1</b> / ${n}</span><span>처치 <b>${w.kills}</b></span><span>남은 체력 <b>${Math.max(1, Math.round(w.hp))}</b></span></div>
        ${boardHtml()}`;
      H.win.classList.add('on');
      await sleep(3300);
      glow.dead = true;
      done(w);
    }

    /* ---------- 전체 흐름 ---------- */
    async function run() {
      const order = shuffle(players); // order[0] 첫 탈락 … order[n-1] 최후의 1인
      startBtn.hidden = true;
      q('#ry-rule').hidden = true;
      speedBtn.hidden = false;
      H.lobby.classList.add('off');
      H.hud.classList.remove('off');
      showLabels = n <= 24;
      updateHud();

      say('✈️', `수송기 이륙! 참가자 ${n}명이 전장으로 향합니다`);
      bg(banner('MATCH START', '출격!', 1500));
      await flight();
      H.phaseT.textContent = '0:00';
      ambient = true;

      if (rule === 'first') {
        zones = planZones(2);
        phaseIdx = 0;
        showNext(14);
        overview();
        say('📢', `${n}명 착지 완료. 첫 번째 탈락자는 누구일까요?`);
        await sleep(1600);
        await supplyDrop();
        if (n > 2) { await driveBy(); await flavor(); }
        const v = order[0];
        const type = pickR(['solo', 'duo', 'duo', 'landing', 'vehicle']);
        const rank = await spotlight(v, type === 'vehicle' && onGround().length < 2 ? 'solo' : type);
        ambient = false;
        H.hud.classList.add('off');
        fanfare();
        H.win.innerHTML = `
          <div class="t1 dead">💀 첫 탈락자!</div>
          <div class="nm">${esc(v.name)}</div>
          <div class="meta"><span>순위 <b>#${rank}</b> / ${n}</span><span>생존 시간 <b>${Math.round(t)}</b>초</span></div>`;
        H.win.classList.add('on');
        await sleep(3400);
        return done(v);
      }

      const winner = order[n - 1];
      const finalLoser = n >= 2 ? order[n - 2] : null;
      const victims = order.slice(0, Math.max(0, n - 2));
      const k = victims.length;
      const B = k <= 6 ? k : Math.min(k, n >= 60 ? 10 : n >= 30 ? 9 : n >= 16 ? 8 : 7);
      const groups = partition(victims, B);
      // 자기장 단계: 일반 축소 Z회 + 결전 직전 최종 축소
      const Z = B >= 9 ? 4 : B >= 5 ? 3 : B >= 2 ? 2 : 1;
      zones = planZones(Z + 1);
      phaseIdx = 0;
      const shrinkBefore = new Set();
      for (let j = 0; j < Z; j++) shrinkBefore.add(Math.min(B - 1, Math.floor(((j + 0.6) * B) / Z)));
      // 비트 종류 결정
      const beats = groups.map((g, i) => ({ g, type: g.length > 1 ? 'skirmish' : 'single' }));
      let airLeft = n >= 12 ? (n >= 50 ? 2 : 1) : 0;
      for (let i = 0; i < beats.length; i++) {
        const b = beats[i];
        if (shrinkBefore.has(i) && i > 0 && randomInt(10) < 6) b.type = 'storm';
        else if (b.g.length >= 3 && airLeft > 0 && i > 0 && randomInt(10) < 4) { b.type = 'air'; airLeft--; }
      }
      if (airLeft > 0) {
        const cand = beats.findIndex((b, i) => i > 0 && b.type === 'skirmish' && b.g.length >= 3);
        if (cand >= 0) beats[cand].type = 'air';
      }
      const singleTypes = bag(['solo', 'duo', 'duo', 'solo', 'duo', 'vehicle', 'supply']);
      // 탈락 없는 이벤트 위치
      const flavorCount = n <= 3 ? 4 : n <= 10 ? 3 : 3;
      const flavorAt = new Map();
      const fTypes = ['supply', 'drive', 'flavor', 'flavor', 'flavor'];
      for (let f = 0; f < flavorCount; f++) {
        const at = B ? Math.min(B, Math.floor(((f + 0.5) * (B + 1)) / flavorCount)) : 0;
        const list = flavorAt.get(at) || [];
        list.push(fTypes[f]);
        flavorAt.set(at, list);
      }
      const est = (i) => {
        let s = 0;
        for (let j = i; j < B && !(j > i && shrinkBefore.has(j)); j++) s += 6 + (j > i ? (flavorAt.get(j)?.length || 0) * 4.5 : 0);
        return clamp(Math.round(s + 2), 8, 70);
      };

      showNext(est(0));
      overview();
      say('📢', `${n}명 착지 완료! 최후의 1인을 가리는 전투가 시작됩니다`);
      await sleep(1500);

      const runFlavors = async (at) => {
        for (const f of flavorAt.get(at) || []) {
          if (f === 'supply') await supplyDrop();
          else if (f === 'drive') await driveBy();
          else await flavor();
        }
      };

      for (let i = 0; i < B; i++) {
        const b = beats[i];
        await runFlavors(i);
        if (shrinkBefore.has(i)) await shrink(b.type === 'storm' ? b.g : [], est(i));
        overview();
        await sleep(250);
        if (b.type === 'storm') await stormBeat(b.g);
        else if (b.type === 'air') await airstrike(b.g);
        else if (b.type === 'skirmish') await skirmish(b.g);
        else {
          const v = b.g[0];
          let type = i === 0 && randomInt(10) < 4 ? 'landing' : singleTypes();
          if (type === 'vehicle' && onGround().length < 3) type = 'duo';
          if (type === 'supply') {
            ambient = false;
            const sdk = randomInt(10) < 4 ? killerFor(v) : null;
            if (sdk) {
              await supplyDrop();
              await spotlight(v, 'duo');
            } else {
              await supplyDrop(v);
              const ev = pick.supplySolo();
              const e2 = ev.k === 'fall' ? ev : { ...ev, k: 'zap' };
              let rank;
              if (e2.k === 'fall') { rank = markDead(v, null, e2, true); await fallDown(v, false); }
              else rank = await KIND.zap(v, null, e2);
              const text = L.fill(e2.t, v.name);
              say(e2.e, text, 'red');
              log(`#${rank}`, text);
              toast(rank, v.name, `${e2.w} 자멸`);
              await sleep(1700);
            }
            ambient = true;
          } else {
            ambient = false;
            await spotlight(v, type);
            ambient = true;
          }
        }
        overview();
        spec = null;
        await sleep(250);
      }
      await runFlavors(B);
      while (phaseIdx < zones.length) await shrink([], phaseIdx === zones.length - 1 ? 0 : 8);
      next.show = false;
      if (finalLoser && finalLoser.alive) await showdown(finalLoser, winner);
      await celebrate(winner);
    }

    /* ---------- 준비 ---------- */
    q('#ry-rule').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rule]');
      if (!btn) return;
      rule = btn.dataset.rule;
      el.querySelectorAll('[data-rule]').forEach((b) => b.classList.toggle('on', b === btn));
    });
    speedBtn.addEventListener('click', () => {
      userSpeed = userSpeed === 1 ? 2 : userSpeed === 2 ? 4 : 1;
      applySpeed();
      speedBtn.textContent = `⏩ ${userSpeed}배속`;
    });
    startBtn.addEventListener('click', () => {
      unlockAudio();
      rt.run(run);
    });

    const ro = new ResizeObserver(() => resize());
    ro.observe(scene);
    rt.onCleanup(() => ro.disconnect());
    raf = requestAnimationFrame(frame);
    rt.onCleanup(() => cancelAnimationFrame(raf));
    rt.onCleanup(() => { for (const s of stopSounds) s(); });

    const genId = setTimeout(() => {
      if (!rt.alive) return;
      const seed = randomInt(2 ** 31);
      map = generateMap(seed);
      causticPattern = ctx.createPattern(makeCaustics(seed), 'repeat');
      waterFx = document.createElement('canvas');
      waterFx.width = waterFx.height = map.mask.width;
      resize();
      camT.x = WORLD / 2;
      camT.y = WORLD / 2;
      camT.z = fitZ;
      cam.x = camT.x;
      cam.y = camT.y;
      cam.z = fitZ * 0.85;
      q('.ry-loading').remove();
      q('.ry-mapname').innerHTML = `거점 <b>${map.pois.length}</b>곳`;
      startBtn.disabled = false;
    }, 60);
    rt.timers.add(genId);

    return () => rt.destroy();
  },
};
