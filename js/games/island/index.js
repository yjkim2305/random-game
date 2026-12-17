// 무인도 리얼리티 (배틀로얄 스타일)
// 수송기에서 낙하산으로 섬에 내려온 참가자들이 생존 일지 이벤트로 한 명씩 탈락한다.
// 밤이 지날 때마다 밀물(안전지대)이 줄어든다. 최후의 생존자(또는 첫 탈락자)가 당첨.
// 탈락 순서는 시작 순간 crypto 셔플로 정해지고, 화면 연출은 그 순서를 보여줄 뿐이다.
import { shuffle, randomInt } from '../../random.js';
import { unlockAudio, tick, fanfare, thud, boom, splash, engine } from '../../fx.js';
import { WORLD, generateMap, makeCaustics } from './terrain.js';
import * as D from './draw.js';
import { SOLO, DUO, GROUP, FILLER } from './events.js';

const TAU = Math.PI * 2;
const CANCEL = Symbol('cancel');
const rnd = Math.random; // 연출용 (당첨과 무관)
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - (1 - t) ** 3;
const easeIn = (t) => t * t;
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

function bag(items) {
  let pool = [];
  return () => {
    if (!pool.length) pool = shuffle(items);
    return pool.pop();
  };
}

function joinNames(names) {
  return names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} 외 ${names.length - 3}명`;
}

/** 탈락자 목록을 최대 maxSteps 번의 이벤트로 나눈다. 초반에 큰 이벤트, 막판엔 1명씩. */
function partition(list, maxSteps) {
  const steps = Math.min(list.length, maxSteps);
  const base = Math.floor(list.length / steps);
  let extra = list.length % steps;
  const groups = [];
  let i = 0;
  for (let s = 0; s < steps; s++) {
    const size = base + (extra-- > 0 ? 1 : 0);
    groups.push(list.slice(i, i + size));
    i += size;
  }
  return groups;
}

export default {
  id: 'island',
  name: '무인도 리얼리티',
  icon: '🏝️',
  description: '수송기에서 뛰어내린 참가자들의 생존 일지. 최후의 1인은?',
  minPlayers: 2,

  mount(el, { participants, finish }) {
    const n = participants.length;
    const showNames = n <= 30;

    el.innerHTML = `
      <div class="br">
        <div class="br-scene">
          <canvas class="br-canvas"></canvas>
          <div class="br-hud-tl">
            <div class="br-day">DAY 1</div>
            <div class="br-phase">탑승 대기</div>
          </div>
          <div class="br-hud-tr">
            <div class="br-alive"><b>${n}</b><span>생존</span></div>
            <ul class="br-feed"></ul>
          </div>
          <canvas class="br-mini" width="180" height="180"></canvas>
          <div class="br-banner"></div>
          <div class="br-caption"><span class="br-cap-icon"></span><span class="br-cap-text"></span></div>
          <div class="br-loading"><div class="spinner"></div><p>섬 지도 생성 중…</p></div>
        </div>
        <div class="br-controls">
          <div class="seg" id="br-rule">
            <button class="seg-btn on" data-rule="last">🏆 최후의 생존자 당첨</button>
            <button class="seg-btn" data-rule="first">💀 첫 탈락자 당첨</button>
          </div>
          <button class="btn primary big" id="br-start" disabled>🛩️ 출발!</button>
          <button class="btn small" id="br-speed" hidden>⏩ 1배속</button>
        </div>
        <ol class="br-log"></ol>
      </div>
    `;

    const q = (s) => el.querySelector(s);
    const scene = q('.br-scene');
    const canvas = q('.br-canvas');
    const ctx = canvas.getContext('2d');
    const mini = q('.br-mini');
    const mctx = mini.getContext('2d');
    const startBtn = q('#br-start');
    const speedBtn = q('#br-speed');

    let alive = true;
    let speed = 1;
    let rule = 'last';
    let day = 1;
    let raf = 0;
    const timers = new Set();
    const stopSounds = new Set();

    /* ---------- 지도 / 화면 상태 ---------- */
    let map = null;
    let caustics = null;
    let causticPattern = null;
    let waterFx = null;
    let bounds = { minX: 100, maxX: 900, minY: 100, maxY: 900 };
    let vw = 0;
    let vh = 0;
    let dpr = 1;
    let fitZ = 1;
    let PS = 1; // 캐릭터 배율 (작은 화면에서도 보이도록)
    let vignette = null;
    const cam = { x: WORLD / 2, y: WORLD / 2, z: 1 };
    const camT = { x: WORLD / 2, y: WORLD / 2, z: 1, follow: null };
    let shakeAmp = 0;
    let night = 0;
    let t = 0;
    const zone = { x: WORLD / 2, y: WORLD / 2, r: 2000 };

    const markers = [];
    const decals = [];
    const sprites = []; // {layer:'ground'|'air', draw(ctx), dead}
    const particles = [];

    const players = participants.map((p, i) => ({
      id: p.id,
      name: p.name,
      x: 0, y: 0, tx: 0, ty: 0,
      dir: rnd() * TAU,
      phase: rnd() * TAU,
      walking: false,
      wait: 0,
      spd: 16 + rnd() * 10,
      state: 'plane', // plane | chute | ground | gone
      alive: true,
      busy: true,
      marked: false,
      alt: 1,
      outfit: D.OUTFITS[i % D.OUTFITS.length],
      skin: D.SKINS[randomIntSafe(D.SKINS.length)],
      hair: D.HAIR[randomIntSafe(D.HAIR.length)],
      chute: ['#e74c3c', '#f39c12', '#2e86de', '#27ae60', '#8e44ad'][i % 5],
    }));
    function randomIntSafe(k) { return Math.floor(rnd() * k); }

    /* ---------- 시간 유틸 (배속·취소 지원) ---------- */
    const guard = () => { if (!alive) throw CANCEL; };
    const sleep = (ms) => new Promise((resolve) => {
      const id = setTimeout(() => { timers.delete(id); resolve(); }, ms / speed);
      timers.add(id);
    }).then(guard);

    const tween = (ms, fn, ease = (k) => k) => new Promise((resolve) => {
      let elapsed = 0;
      let prev = performance.now();
      const step = (now) => {
        if (!alive) return;
        elapsed += (now - prev) * speed;
        prev = now;
        const k = Math.min(1, elapsed / ms);
        fn(ease(k), k);
        if (k < 1) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    }).then(guard);

    const addSprite = (layer, draw) => {
      const s = { layer, draw, dead: false };
      sprites.push(s);
      return s;
    };

    /* ---------- 파티클 ---------- */
    const emit = (o) => particles.push({ vx: 0, vy: 0, drag: 0.9, grow: 0, age: 0, kind: 'dot', ...o });
    const dust = (x, y, count = 14, color = '200,180,140') => {
      for (let i = 0; i < count; i++) {
        const a = rnd() * TAU;
        const sp = 20 + rnd() * 50;
        emit({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, size: 3 + rnd() * 4, grow: 8, life: 0.8 + rnd() * 0.5, color, kind: 'smoke', drag: 0.92 });
      }
    };
    const ring = (x, y, color = '255,255,255', size = 4, grow = 40, life = 0.8) =>
      emit({ x, y, size, grow, life, color, kind: 'ring' });
    const splashFx = (x, y, count = 18) => {
      for (let i = 0; i < count; i++) {
        const a = rnd() * TAU;
        const sp = 15 + rnd() * 55;
        emit({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, size: 1.2 + rnd() * 1.6, life: 0.5 + rnd() * 0.4, color: '235,250,255', drag: 0.9 });
      }
      ring(x, y, '255,255,255', 3, 35, 0.9);
      ring(x, y, '200,240,255', 2, 22, 0.7);
    };
    const fireFx = (x, y, count = 24, power = 1) => {
      for (let i = 0; i < count; i++) {
        const a = rnd() * TAU;
        const sp = (20 + rnd() * 70) * power;
        emit({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, size: 3 + rnd() * 5, grow: 4, life: 0.4 + rnd() * 0.5, color: rnd() < 0.5 ? '255,170,40' : '255,90,20', kind: 'glow', drag: 0.9 });
      }
      for (let i = 0; i < count / 2; i++) {
        const a = rnd() * TAU;
        const sp = (10 + rnd() * 30) * power;
        emit({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 10, size: 6 + rnd() * 6, grow: 14, life: 1.4 + rnd() * 0.8, color: '70,70,70', kind: 'smoke', drag: 0.95 });
      }
    };

    /* ---------- 카메라 ---------- */
    const overview = () => {
      camT.follow = null;
      const span = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY);
      if (zone.r < span * 0.4) {
        // 안전지대가 좁아지면 지대 위주로 보여준다
        camT.x = zone.x;
        camT.y = zone.y;
        camT.z = Math.min(fitZ * 3, Math.min(vw, vh) / (zone.r * 2.5));
        return;
      }
      camT.x = (bounds.minX + bounds.maxX) / 2;
      camT.y = (bounds.minY + bounds.maxY) / 2;
      camT.z = fitZ;
    };
    const focus = (x, y, mult = 2.4) => {
      camT.follow = null;
      camT.x = x;
      camT.y = y;
      camT.z = fitZ * mult;
    };
    const shake = (amount) => { shakeAmp = Math.max(shakeAmp, amount); };

    function resize() {
      const r = scene.getBoundingClientRect();
      vw = r.width;
      vh = r.height;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      const spanX = bounds.maxX - bounds.minX + 80;
      const spanY = bounds.maxY - bounds.minY + 80;
      fitZ = Math.min(vw / spanX, vh / spanY);
      PS = Math.min(2.2, Math.max(1, 0.95 / fitZ));
      vignette = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.35, vw / 2, vh / 2, Math.max(vw, vh) * 0.75);
      vignette.addColorStop(0, 'rgba(0,0,0,0)');
      vignette.addColorStop(1, 'rgba(0,0,0,.55)');
      if (!camT.follow && camT.z <= fitZ * 1.05) overview();
    }

    /* ---------- 이동 ---------- */
    function pickTarget(p) {
      const lp = map.landPoints;
      for (let i = 0; i < 40; i++) {
        const c = lp[Math.floor(rnd() * lp.length)];
        if (Math.hypot(c.x - zone.x, c.y - zone.y) > zone.r * 0.85) continue;
        if (Math.hypot(c.x - p.x, c.y - p.y) > 160) continue;
        p.tx = c.x;
        p.ty = c.y;
        return;
      }
      p.tx = lerp(p.x, zone.x, 0.3);
      p.ty = lerp(p.y, zone.y, 0.3);
    }

    const walkTo = (p, x, y, ms) => {
      p.busy = true;
      const sx = p.x;
      const sy = p.y;
      p.dir = Math.atan2(y - sy, x - sx);
      p.walking = true;
      return tween(ms, (k, raw) => {
        p.x = lerp(sx, x, k);
        p.y = lerp(sy, y, k);
        p.phase += 0.35 * speed;
        if (raw >= 1) p.walking = false;
      }, (k) => k * (2 - k));
    };

    /** 섬 중심에서 p 방향으로 나가며 해안선(육지 끝, 바다 시작) 찾기 */
    function shoreFrom(x, y) {
      let dx = x - map.center.x;
      let dy = y - map.center.y;
      let len = Math.hypot(dx, dy);
      if (len < 1) { const a = rnd() * TAU; dx = Math.cos(a); dy = Math.sin(a); len = 1; }
      dx /= len;
      dy /= len;
      let lx = x;
      let ly = y;
      for (let d = 0; d < 700; d += 4) {
        const px = x + dx * d;
        const py = y + dy * d;
        const hgt = map.heightAt(px, py);
        if (hgt >= 0) { lx = px; ly = py; }
        if (hgt < -0.03) return { land: { x: lx, y: ly }, sea: { x: px, y: py }, dir: { x: dx, y: dy } };
      }
      return { land: { x: lx, y: ly }, sea: { x: lx + dx * 20, y: ly + dy * 20 }, dir: { x: dx, y: dy } };
    }

    /* ---------- HUD ---------- */
    const hud = {
      day: q('.br-day'),
      phase: q('.br-phase'),
      alive: q('.br-alive b'),
      feed: q('.br-feed'),
      banner: q('.br-banner'),
      cap: q('.br-caption'),
      capIcon: q('.br-cap-icon'),
      capText: q('.br-cap-text'),
      log: q('.br-log'),
    };
    const aliveCount = () => players.filter((p) => p.alive).length;
    const updateHud = () => {
      hud.alive.textContent = aliveCount();
      hud.day.textContent = `DAY ${day}`;
    };
    const setPhase = (text) => { hud.phase.textContent = text; };
    const say = (emoji, text) => {
      hud.cap.classList.remove('show');
      void hud.cap.offsetWidth;
      hud.capIcon.textContent = emoji;
      hud.capText.textContent = text;
      hud.cap.classList.add('show');
    };
    const feed = (emoji, name, reason) => {
      const li = document.createElement('li');
      const nm = document.createElement('b');
      nm.textContent = name;
      li.append(`${emoji} `, nm, ` ${reason}`);
      hud.feed.prepend(li);
      while (hud.feed.children.length > 5) hud.feed.lastChild.remove();
      setTimeout(() => li.classList.add('fade'), 6000);
      setTimeout(() => li.remove(), 6800);
    };
    const log = (emoji, text, out) => {
      const li = document.createElement('li');
      const d = document.createElement('span');
      d.className = 'br-log-day';
      d.textContent = `D${day}`;
      li.append(d, ` ${emoji} ${text}`);
      if (out) {
        const b = document.createElement('b');
        b.className = out === '당첨' ? 'br-win' : 'br-out';
        b.textContent = out;
        li.append(' ', b);
      }
      hud.log.prepend(li);
    };
    const banner = async (text, ms = 1500) => {
      hud.banner.textContent = text;
      await hud.banner.animate([
        { opacity: 0, transform: 'translate(-50%,-50%) scale(1.4)', letterSpacing: '.6em' },
        { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', letterSpacing: '.12em', offset: 0.2 },
        { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', letterSpacing: '.12em', offset: 0.8 },
        { opacity: 0, transform: 'translate(-50%,-50%) scale(.95)', letterSpacing: '.12em' },
      ], { duration: ms / speed, easing: 'ease-out', fill: 'forwards' }).finished;
      guard();
    };

    /* ---------- 렌더링 ---------- */
    function updateWorld(dt) {
      const sdt = dt * speed;
      for (const p of players) {
        if (p.state !== 'ground' || !p.alive || p.busy) continue;
        if (p.wait > 0) {
          p.wait -= sdt;
          p.walking = false;
          continue;
        }
        const dx = p.tx - p.x;
        const dy = p.ty - p.y;
        const d = Math.hypot(dx, dy);
        const step = p.spd * sdt;
        if (d <= step) {
          p.x = p.tx;
          p.y = p.ty;
          p.wait = 0.6 + rnd() * 2.8;
          p.walking = false;
          pickTarget(p);
        } else {
          p.x += (dx / d) * step;
          p.y += (dy / d) * step;
          let da = Math.atan2(dy, dx) - p.dir;
          da = ((da + Math.PI) % TAU + TAU) % TAU - Math.PI;
          p.dir += da * Math.min(1, sdt * 8);
          p.phase += sdt * 11;
          p.walking = true;
        }
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        const o = particles[i];
        o.age += sdt;
        if (o.age >= o.life) { particles.splice(i, 1); continue; }
        const dr = o.drag ** (sdt * 60);
        o.vx *= dr;
        o.vy *= dr;
        o.x += o.vx * sdt;
        o.y += o.vy * sdt;
        o.size += o.grow * sdt;
      }
    }

    function drawWater() {
      if (!waterFx) return;
      const wg = waterFx.getContext('2d');
      const S = waterFx.width;
      wg.globalCompositeOperation = 'source-over';
      wg.clearRect(0, 0, S, S);
      wg.fillStyle = causticPattern;
      // 서로 다른 방향·크기로 흐르는 두 겹 → 일렁이는 잔물결
      for (const [sx, sy, a, sc] of [[7, 4, 0.9, 0.45], [-5, 6, 0.55, 0.62]]) {
        wg.save();
        wg.globalAlpha = a;
        wg.scale(sc, sc);
        const ox = ((t * sx) % 256 + 256) % 256;
        const oy = ((t * sy) % 256 + 256) % 256;
        wg.translate(ox - 256, oy - 256);
        wg.fillRect(0, 0, S / sc + 512, S / sc + 512);
        wg.restore();
      }
      wg.globalCompositeOperation = 'destination-in';
      wg.drawImage(map.mask, 0, 0, S, S);
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.drawImage(waterFx, 0, 0, WORLD, WORLD);
      ctx.globalAlpha = 0.35 + 0.25 * Math.sin(t * 1.4);
      ctx.drawImage(map.foam, 0, 0, WORLD, WORLD);
      ctx.restore();
    }

    function drawZone() {
      if (zone.r > 1500) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(-2000, -2000, WORLD + 4000, WORLD + 4000);
      ctx.arc(zone.x, zone.y, zone.r, 0, TAU, true);
      ctx.fillStyle = 'rgba(30,120,220,.28)';
      ctx.fill('evenodd');
      ctx.lineWidth = 10 / cam.z;
      ctx.strokeStyle = 'rgba(120,210,255,.25)';
      ctx.beginPath();
      ctx.arc(zone.x, zone.y, zone.r, 0, TAU);
      ctx.stroke();
      ctx.lineWidth = 2.2 / cam.z;
      ctx.strokeStyle = 'rgba(255,255,255,.9)';
      ctx.setLineDash([14 / cam.z, 8 / cam.z]);
      ctx.lineDashOffset = (-t * 30) / cam.z;
      ctx.stroke();
      ctx.restore();
    }

    function drawParticles() {
      for (const o of particles) {
        const a = 1 - o.age / o.life;
        if (o.kind === 'ring') {
          ctx.strokeStyle = `rgba(${o.color},${a * 0.8})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(o.x, o.y, o.size, 0, TAU);
          ctx.stroke();
        } else if (o.kind === 'glow') {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.size);
          g.addColorStop(0, `rgba(${o.color},${a})`);
          g.addColorStop(1, `rgba(${o.color},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(o.x, o.y, o.size, 0, TAU);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.fillStyle = `rgba(${o.color},${o.kind === 'smoke' ? a * 0.45 : a})`;
          ctx.beginPath();
          ctx.arc(o.x, o.y, o.size, 0, TAU);
          ctx.fill();
        }
      }
    }

    function worldToScreen(x, y, sx = 0, sy = 0) {
      return { x: (x - cam.x) * cam.z + vw / 2 + sx, y: (y - cam.y) * cam.z + vh / 2 + sy };
    }

    function drawLabels(sx, sy) {
      const zoomed = cam.z > fitZ * 1.7;
      ctx.font = '700 11px system-ui, -apple-system, "Malgun Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const p of players) {
        if (p.state !== 'ground' || !p.alive) continue;
        if (!(showNames || p.marked || zoomed)) continue;
        const s = worldToScreen(p.x, p.y + 11 * PS, sx, sy);
        if (s.x < -50 || s.x > vw + 50 || s.y < -20 || s.y > vh + 20) continue;
        const w = ctx.measureText(p.name).width + 10;
        ctx.fillStyle = p.marked ? 'rgba(230,40,60,.92)' : 'rgba(10,14,20,.62)';
        ctx.beginPath();
        ctx.roundRect(s.x - w / 2, s.y - 8, w, 16, 4);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.fillText(p.name, s.x, s.y + 0.5);
      }
    }

    function drawMini() {
      mctx.clearRect(0, 0, 180, 180);
      mctx.drawImage(map.mini, 0, 0);
      const k = 180 / WORLD;
      if (zone.r < 1500) {
        mctx.strokeStyle = '#fff';
        mctx.lineWidth = 1.5;
        mctx.beginPath();
        mctx.arc(zone.x * k, zone.y * k, zone.r * k, 0, TAU);
        mctx.stroke();
      }
      for (const m of markers) {
        mctx.fillStyle = 'rgba(40,20,10,.6)';
        mctx.fillRect(m.x * k - 1, m.y * k - 1, 2, 2);
      }
      for (const p of players) {
        if (!p.alive || p.state === 'plane') continue;
        mctx.fillStyle = p.marked ? '#ff3b4f' : '#ffd23f';
        mctx.beginPath();
        mctx.arc(p.x * k, p.y * k, p.marked ? 3 : 2, 0, TAU);
        mctx.fill();
      }
      // 현재 보이는 영역
      mctx.strokeStyle = 'rgba(255,255,255,.7)';
      mctx.lineWidth = 1;
      mctx.strokeRect((cam.x - vw / 2 / cam.z) * k, (cam.y - vh / 2 / cam.z) * k, (vw / cam.z) * k, (vh / cam.z) * k);
    }

    let last = performance.now();
    function frame(now) {
      if (!alive) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt * speed;
      raf = requestAnimationFrame(frame);
      if (!map) return;

      if (camT.follow) {
        camT.x = camT.follow.x;
        camT.y = camT.follow.y;
      }
      const k = 1 - Math.exp(-dt * 3);
      cam.x += (camT.x - cam.x) * k;
      cam.y += (camT.y - cam.y) * k;
      cam.z += (camT.z - cam.z) * k;
      shakeAmp *= Math.exp(-dt * 5);
      const sx = (rnd() - 0.5) * shakeAmp;
      const sy = (rnd() - 0.5) * shakeAmp;

      updateWorld(dt);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#083454';
      ctx.fillRect(0, 0, vw, vh);
      ctx.save();
      ctx.translate(vw / 2 + sx, vh / 2 + sy);
      ctx.scale(cam.z, cam.z);
      ctx.translate(-cam.x, -cam.y);

      ctx.drawImage(map.terrain, 0, 0, WORLD, WORLD);
      drawWater();
      for (const d of decals) d(ctx);
      drawZone();
      for (const m of markers) D.drawMarker(ctx, { ...m, alpha: m.alpha });
      for (const s of sprites) if (!s.dead && s.layer === 'ground') s.draw(ctx);

      const ground = players.filter((p) => p.state === 'ground').sort((a, b) => a.y - b.y);
      for (const p of ground) {
        if (p.marked) {
          const pulse = (t * 2) % 1;
          ctx.strokeStyle = `rgba(255,50,70,${1 - pulse})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(p.x, p.y, (9 + pulse * 12) * PS, 0, TAU);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255,50,70,.9)';
          ctx.beginPath();
          ctx.arc(p.x, p.y, 9 * PS, 0, TAU);
          ctx.stroke();
        }
        D.drawPerson(ctx, { ...p, scale: (p.scale ?? 1) * PS });
      }
      drawParticles();
      for (const s of sprites) if (!s.dead && s.layer === 'air') s.draw(ctx);
      for (const p of players) {
        if (p.state === 'chute') D.drawParachute(ctx, p.x, p.y, p.alt, p.chute, { ...p, scale: PS });
      }
      ctx.restore();

      for (let i = sprites.length - 1; i >= 0; i--) if (sprites[i].dead) sprites.splice(i, 1);

      // 화면 공간: 밤, 비네트, 이름표
      if (night > 0) {
        ctx.fillStyle = `rgba(6,10,40,${night * 0.62})`;
        ctx.fillRect(0, 0, vw, vh);
      }
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, vw, vh);
      drawLabels(sx, sy);
      drawMini();
    }

    /* ---------- 연출 ---------- */
    const itemSize = () => 15 * PS;

    const popAbove = (p, emoji, ms = 1400) => {
      let scale = 0;
      const s = addSprite('air', (g) => D.drawItem(g, emoji, p.x, p.y - 18 * PS, itemSize() * scale));
      tween(300, (k) => { scale = k < 0.7 ? (k / 0.7) * 1.3 : 1.3 - ((k - 0.7) / 0.3) * 0.3; }).catch(() => {});
      sleep(ms).then(() => { s.dead = true; }, () => {});
      return s;
    };

    const die = async (p, ev) => {
      p.alive = false;
      p.marked = false;
      updateHud();
      feed(ev.emoji, p.name, ev.feed || '탈락');
      await tween(420, (k) => { p.slump = k; }, easeIn);
      thud(0.25);
      dust(p.x, p.y, 8);
      let gy = 0;
      let ga = 1;
      const ghost = addSprite('air', (g) => D.drawItem(g, '👻', p.x + Math.sin(t * 4) * 3, p.y - 10 - gy, itemSize() * 0.9, 0, 0, ga));
      tween(1500, (k) => { gy = k * 50; ga = k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8; }).then(() => { ghost.dead = true; }, () => {});
      await sleep(400);
      const m = { x: p.x, y: p.y, alpha: 0 };
      markers.push(m);
      await tween(500, (k) => { p.alpha = 1 - k; m.alpha = k; });
      p.state = 'gone';
    };

    const vanish = (p, ev) => {
      p.alive = false;
      p.marked = false;
      p.state = 'gone';
      updateHud();
      feed(ev.emoji, p.name, ev.feed || '탈락');
    };

    const FX = {
      async drop(targets, ev) {
        await Promise.all(targets.map(async (p, i) => {
          await sleep(i * 220);
          const it = { h: 460, rot: 0 };
          const meteor = ev.kind === 'meteor';
          const s = addSprite('air', (g) => {
            if (meteor) {
              const gx = p.x - it.h * 0.12;
              const gy = p.y - it.h * 0.3;
              const r = (10 + it.h / 30) * PS;
              const gr = g.createRadialGradient(gx, gy, 0, gx, gy, r * 2);
              gr.addColorStop(0, 'rgba(255,220,120,.9)');
              gr.addColorStop(1, 'rgba(255,80,0,0)');
              g.fillStyle = gr;
              g.beginPath();
              g.arc(gx, gy, r * 2, 0, TAU);
              g.fill();
            }
            D.drawItem(g, ev.emoji, p.x, p.y, itemSize(), it.h, it.rot);
          });
          await tween(950, (k) => {
            it.h = 460 * (1 - k);
            it.rot = k * (meteor ? 0 : 9);
            if (meteor && rnd() < 0.8) {
              emit({ x: p.x - it.h * 0.12, y: p.y - it.h * 0.3, vx: (rnd() - 0.5) * 10, vy: (rnd() - 0.5) * 10, size: 4 + rnd() * 4, grow: 6, life: 0.5, color: '255,140,30', kind: 'glow' });
              emit({ x: p.x - it.h * 0.12, y: p.y - it.h * 0.3, size: 5, grow: 10, life: 1.2, color: '80,80,80', kind: 'smoke' });
            }
          }, easeIn);
          if (meteor) {
            s.dead = true;
            boom(0.8);
            shake(18);
            fireFx(p.x, p.y, 40, 1.4);
            ring(p.x, p.y, '255,220,150', 5, 120, 0.7);
            const cx = p.x;
            const cy = p.y;
            decals.push((g) => {
              const gr = g.createRadialGradient(cx, cy, 0, cx, cy, 22 * PS);
              gr.addColorStop(0, 'rgba(20,12,8,.85)');
              gr.addColorStop(0.6, 'rgba(50,30,20,.5)');
              gr.addColorStop(1, 'rgba(50,30,20,0)');
              g.fillStyle = gr;
              g.beginPath();
              g.arc(cx, cy, 22 * PS, 0, TAU);
              g.fill();
            });
            let flash = 1;
            const fl = addSprite('air', (g) => {
              g.fillStyle = `rgba(255,240,200,${flash * 0.7})`;
              g.beginPath();
              g.arc(p.x, p.y, 60 * (1.2 - flash) * PS, 0, TAU);
              g.fill();
            });
            tween(500, (k) => { flash = 1 - k; }).then(() => { fl.dead = true; }, () => {});
          } else if (ev.kind === 'splat') {
            s.dead = true;
            tick(0.4);
            const cx = p.x;
            const cy = p.y;
            const blobs = Array.from({ length: 7 }, () => [(rnd() - 0.5) * 14, (rnd() - 0.5) * 14, 2 + rnd() * 3]);
            decals.push((g) => {
              g.fillStyle = 'rgba(245,245,235,.85)';
              for (const [bx, by, br] of blobs) {
                g.beginPath();
                g.arc(cx + bx * PS, cy + by * PS, br * PS, 0, TAU);
                g.fill();
              }
            });
          } else {
            thud(0.55);
            shake(6);
            dust(p.x, p.y, 16);
            const side = rnd() < 0.5 ? -1 : 1;
            const bx = p.x;
            const by = p.y;
            tween(700, (k) => {
              it.h = Math.sin(k * Math.PI) * 60;
              it.rot += side * 0.2;
              s.draw = (g) => D.drawItem(g, ev.emoji, bx + side * k * 30 * PS, by + k * 10, itemSize(), it.h, it.rot, 1 - Math.max(0, k - 0.7) / 0.3);
            }).then(() => { s.dead = true; }, () => {});
          }
          popAbove(p, '💫', 900);
          await tween(700, (k) => { p.wobble = Math.sin(k * 20) * 0.35 * (1 - k); });
          await die(p, ev);
        }));
      },

      async collapse(targets, ev) {
        await Promise.all(targets.map(async (p, i) => {
          await sleep(i * 180);
          popAbove(p, ev.emoji, 1500);
          tick(0.2);
          await tween(900, (k) => { p.wobble = Math.sin(k * 24) * 0.4 * (1 - k * 0.5); });
          p.wobble = 0;
          await die(p, ev);
        }));
      },

      async wave(targets, ev) {
        const fromLeft = rnd() < 0.5;
        const x0 = fromLeft ? bounds.minX - 150 : bounds.maxX + 150;
        const x1 = fromLeft ? bounds.maxX + 250 : bounds.minX - 250;
        const dirS = fromLeft ? 1 : -1;
        const w = { x: x0 };
        const top = bounds.minY - 100;
        const bottom = bounds.maxY + 100;
        const s = addSprite('air', (g) => {
          const back = w.x - dirS * 220;
          const gr = g.createLinearGradient(back, 0, w.x, 0);
          gr.addColorStop(0, 'rgba(20,110,170,0)');
          gr.addColorStop(0.7, 'rgba(30,140,200,.55)');
          gr.addColorStop(1, 'rgba(200,240,255,.85)');
          g.fillStyle = gr;
          g.fillRect(Math.min(back, w.x), top, 220, bottom - top);
          g.strokeStyle = 'rgba(255,255,255,.95)';
          g.lineWidth = 6;
          g.beginPath();
          for (let y = top; y <= bottom; y += 10) {
            const xx = w.x + Math.sin(y * 0.05 + t * 6) * 8 * dirS;
            if (y === top) g.moveTo(xx, y); else g.lineTo(xx, y);
          }
          g.stroke();
        });
        splash(0.6);
        shake(4);
        const carried = new Set();
        await tween(3000, (k) => {
          w.x = lerp(x0, x1, k);
          if (rnd() < 0.9) splashFx(w.x, top + rnd() * (bottom - top), 4);
          for (const p of targets) {
            if (!carried.has(p) && (w.x - p.x) * dirS > -4) {
              carried.add(p);
              p.busy = true;
              p.marked = false;
              vanish(p, ev);
              p.state = 'ground'; // 휩쓸리는 모습은 계속 그린다
              p.carry = true;
            }
            if (p.carry) {
              p.x = w.x - dirS * 12;
              p.dir += 0.3;
              p.alpha = Math.max(0, (p.alpha ?? 1) - 0.012 * speed);
            }
          }
        }, (k) => k);
        s.dead = true;
        for (const p of targets) { p.state = 'gone'; p.carry = false; }
      },

      async tornado(targets, ev) {
        const cx = targets.reduce((a, p) => a + p.x, 0) / targets.length;
        const cy = targets.reduce((a, p) => a + p.y, 0) / targets.length;
        const ang = rnd() * TAU;
        const sx = cx - Math.cos(ang) * 500;
        const sy = cy - Math.sin(ang) * 500;
        const ex = cx + Math.cos(ang) * 500;
        const ey = cy + Math.sin(ang) * 500;
        const tw = { x: sx, y: sy };
        const s = addSprite('air', (g) => {
          for (let i = 0; i < 6; i++) {
            const r = (14 + i * 9) * PS;
            g.strokeStyle = `rgba(200,200,190,${0.55 - i * 0.07})`;
            g.lineWidth = 5 - i * 0.5;
            g.beginPath();
            g.ellipse(tw.x + Math.sin(t * 3 + i) * 4, tw.y - i * 6, r, r * 0.8, t * (4 - i * 0.3), 0, Math.PI * 1.5);
            g.stroke();
          }
        });
        shake(5);
        const stop = engine({ freq: 40, volume: 0.1, wobble: 3 });
        stopSounds.add(stop);
        const caught = new Map();
        await tween(4200, (k) => {
          tw.x = lerp(sx, ex, k);
          tw.y = lerp(sy, ey, k);
          if (rnd() < 0.6) {
            const a = rnd() * TAU;
            emit({ x: tw.x + Math.cos(a) * 30, y: tw.y + Math.sin(a) * 30, vx: -Math.sin(a) * 80, vy: Math.cos(a) * 80, size: 1.5, life: 0.7, color: rnd() < 0.5 ? '90,140,60' : '170,150,110' });
          }
          for (const p of targets) {
            if (!caught.has(p) && Math.hypot(p.x - tw.x, p.y - tw.y) < 45) {
              caught.set(p, { a: Math.atan2(p.y - tw.y, p.x - tw.x), r: Math.hypot(p.x - tw.x, p.y - tw.y), k0: k });
              p.busy = true;
              vanish(p, ev);
              p.state = 'ground';
            }
            const c = caught.get(p);
            if (c) {
              c.a += 0.25 * speed;
              c.r = Math.max(8, c.r * 0.97);
              const life = (k - c.k0) / 0.35;
              p.lift = Math.min(1.8, life * 2);
              p.dir += 0.4;
              p.x = tw.x + Math.cos(c.a) * c.r;
              p.y = tw.y + Math.sin(c.a) * c.r;
              p.alpha = Math.max(0, 1 - Math.max(0, life - 0.6) * 2.5);
            }
          }
        });
        stop();
        s.dead = true;
        for (const p of targets) { p.state = 'gone'; }
      },

      async shore(targets, ev) {
        await Promise.all(targets.map(async (p, i) => {
          await sleep(i * 260);
          const sh = shoreFrom(p.x, p.y);
          const fin = { x: sh.sea.x + sh.dir.x * 30, y: sh.sea.y + sh.dir.y * 30, a: 0, dir: 0, alpha: 1 };
          const s = addSprite('ground', (g) => {
            g.save();
            g.globalAlpha = fin.alpha;
            if (ev.emoji === '🦈') D.drawFin(g, fin.x, fin.y, fin.dir, t);
            else D.drawItem(g, ev.emoji, fin.x, fin.y, itemSize());
            g.restore();
          });
          const circle = (k) => {
            fin.a += 0.05 * speed;
            fin.x = sh.sea.x + sh.dir.x * 30 + Math.cos(fin.a) * 14;
            fin.y = sh.sea.y + sh.dir.y * 30 + Math.sin(fin.a) * 14;
            fin.dir = fin.a + Math.PI / 2;
            if (rnd() < 0.08) ring(fin.x, fin.y, '255,255,255', 2, 14, 0.8);
            return k;
          };
          const swim = tween(400 + 1800, circle);
          await sleep(400);
          await walkTo(p, sh.land.x, sh.land.y, 1800);
          await swim;
          p.dir = Math.atan2(sh.dir.y, sh.dir.x);
          // 물로 들어감 → 지느러미 돌진
          const fx0 = fin.x;
          const fy0 = fin.y;
          await Promise.all([
            walkTo(p, sh.sea.x, sh.sea.y, 600),
            tween(600, (k) => {
              fin.x = lerp(fx0, sh.sea.x, k);
              fin.y = lerp(fy0, sh.sea.y, k);
              fin.dir = Math.atan2(sh.sea.y - fy0, sh.sea.x - fx0);
            }, easeIn),
          ]);
          splash(0.5);
          shake(4);
          splashFx(p.x, p.y, 26);
          vanish(p, ev);
          p.state = 'ground';
          await tween(500, (k) => { p.alpha = 1 - k; p.scale = 1 - k * 0.5; fin.alpha = 1 - k; });
          p.state = 'gone';
          s.dead = true;
        }));
      },

      async leave(targets, ev) {
        const big = ev.emoji === '🚢';
        const cx = targets.reduce((a, p) => a + p.x, 0) / targets.length;
        const cy = targets.reduce((a, p) => a + p.y, 0) / targets.length;
        const sh = shoreFrom(cx, cy);
        const dock = { x: sh.sea.x + sh.dir.x * (big ? 30 : 8), y: sh.sea.y + sh.dir.y * (big ? 30 : 8) };
        const far = { x: dock.x + sh.dir.x * 600, y: dock.y + sh.dir.y * 600 };
        const boat = { x: far.x, y: far.y, dir: Math.atan2(-sh.dir.y, -sh.dir.x) };
        const s = addSprite('ground', (g) => D.drawBoat(g, boat.x, boat.y, boat.dir, big));
        const wake = () => {
          if (rnd() < 0.7) {
            emit({ x: boat.x - Math.cos(boat.dir) * 14, y: boat.y - Math.sin(boat.dir) * 14, size: 2, grow: 10, life: 1.2, color: '255,255,255', kind: 'ring' });
          }
        };
        const stop = engine({ freq: 55, volume: 0.07 });
        stopSounds.add(stop);
        const boatIn = tween(2200, (k) => { boat.x = lerp(far.x, dock.x, k); boat.y = lerp(far.y, dock.y, k); wake(); }, easeOut);
        await Promise.all([boatIn, ...targets.map(async (p, i) => {
          await sleep(i * 120);
          await walkTo(p, sh.land.x + (rnd() - 0.5) * 16, sh.land.y + (rnd() - 0.5) * 16, 2000);
        })]);
        tick(0.2);
        await Promise.all(targets.map(async (p, i) => {
          await sleep(i * 100);
          await walkTo(p, dock.x, dock.y, 500);
          vanish(p, ev);
          p.state = 'ground';
          await tween(250, (k) => { p.alpha = 1 - k; });
          p.state = 'gone';
        }));
        await tween(800, (k) => { boat.dir = Math.atan2(-sh.dir.y, -sh.dir.x) + k * Math.PI; });
        await tween(2200, (k) => { boat.x = lerp(dock.x, far.x, k); boat.y = lerp(dock.y, far.y, k); wake(); }, easeIn);
        stop();
        s.dead = true;
      },

      async lift(targets, ev) {
        const cx = targets.reduce((a, p) => a + p.x, 0) / targets.length;
        const cy = targets.reduce((a, p) => a + p.y, 0) / targets.length;
        await Promise.all(targets.map((p) => walkTo(p, cx + (rnd() - 0.5) * 12, cy + (rnd() - 0.5) * 12, 700)));
        const from = { x: cx - 600, y: cy - 400 };
        const heli = { x: from.x, y: from.y, dir: Math.atan2(cy - from.y, cx - from.x), rotor: 0, alt: 1 };
        let rope = 0;
        const s = addSprite('air', (g) => {
          if (rope > 0) {
            g.strokeStyle = 'rgba(40,30,20,.8)';
            g.lineWidth = 1;
            for (const p of targets) {
              g.beginPath();
              g.moveTo(heli.x, heli.y);
              g.lineTo(lerp(heli.x, p.x, rope), lerp(heli.y, p.y - (p.lift || 0) * 14, rope));
              g.stroke();
            }
          }
          D.drawHeli(g, heli.x, heli.y, heli.dir, heli.rotor, heli.alt);
        });
        const stop = engine({ freq: 45, volume: 0.14, wobble: 14 });
        stopSounds.add(stop);
        const spin = () => { heli.rotor += 0.9 * speed; };
        await tween(2000, (k) => { heli.x = lerp(from.x, cx, k); heli.y = lerp(from.y, cy - 12, k); spin(); }, easeOut);
        await tween(1200, (k) => {
          spin();
          rope = k;
          if (rnd() < 0.35) ring(cx, cy, '220,200,150', 6, 70, 0.8);
        });
        tick(0.2);
        for (const p of targets) { vanish(p, ev); p.state = 'ground'; }
        const offs = targets.map((p) => ({ dx: p.x - heli.x, dy: p.y - heli.y }));
        await tween(900, (k) => {
          spin();
          targets.forEach((p, i) => {
            p.lift = k * 1.2;
            p.x = heli.x + offs[i].dx * (1 - k * 0.7);
            p.y = heli.y + offs[i].dy * (1 - k * 0.7);
          });
        });
        const hx = heli.x;
        const hy = heli.y;
        const to = { x: hx + 700, y: hy - 500 };
        heli.dir = Math.atan2(to.y - hy, to.x - hx);
        await tween(2000, (k) => {
          spin();
          heli.x = lerp(hx, to.x, k);
          heli.y = lerp(hy, to.y, k);
          targets.forEach((p, i) => {
            p.x = heli.x + offs[i].dx * 0.3;
            p.y = heli.y + offs[i].dy * 0.3 + 6;
          });
        }, easeIn);
        stop();
        s.dead = true;
        for (const p of targets) p.state = 'gone';
      },
    };

    /* ---------- 진행 ---------- */
    const pickSolo = bag(SOLO);
    const pickDuo = bag(DUO);
    const pickGroup = bag(GROUP);
    const pickFiller = bag(FILLER);

    const filler = async () => {
      const living = players.filter((p) => p.alive && p.state === 'ground');
      if (!living.length) return;
      const p = living[randomInt(living.length)];
      const ev = pickFiller();
      p.busy = true;
      p.walking = false;
      focus(p.x, p.y, 2.6);
      await sleep(700);
      popAbove(p, ev.emoji, 1800);
      tween(600, (k) => { p.lift = Math.abs(Math.sin(k * Math.PI * 2)) * 0.25; }).catch(() => {});
      const text = ev.text(p.name);
      say(ev.emoji, text);
      log(ev.emoji, text);
      await sleep(1900);
      p.lift = 0;
      p.busy = false;
      overview();
      await sleep(500);
    };

    const eliminate = async (targets) => {
      let ev;
      let text;
      if (targets.length > 1) {
        ev = pickGroup();
        text = ev.text(joinNames(targets.map((p) => p.name)));
      } else {
        const others = players.filter((p) => p.alive && p !== targets[0]);
        if (others.length && randomInt(10) < 3) {
          ev = pickDuo();
          text = ev.text(targets[0].name, others[randomInt(others.length)].name);
        } else {
          ev = pickSolo();
          text = ev.text(targets[0].name);
        }
      }
      for (const p of targets) {
        p.busy = true;
        p.walking = false;
        p.marked = true;
      }
      if (targets.length === 1) {
        focus(targets[0].x, targets[0].y, ev.type === 'shore' || ev.type === 'leave' ? 1.8 : 2.8);
        if (ev.type === 'shore' || ev.type === 'leave' || ev.type === 'lift') camT.follow = targets[0];
      } else {
        overview();
      }
      setPhase('⚠️ 위험 감지');
      say('⚠️', targets.length > 1 ? `${targets.length}명에게 위기가 닥친다…` : `${targets[0].name}에게 위기가 닥친다…`);
      await sleep(1200);
      await FX[ev.type](targets, ev);
      camT.follow = null;
      say(ev.emoji, text);
      log(ev.emoji, text, '탈락');
      setPhase(`생존 중 · ${aliveCount()}명`);
      await sleep(1700);
      overview();
      await sleep(500);
    };

    const nightAndTide = async () => {
      setPhase('🌙 밤');
      say('🌙', '밤이 찾아왔다. 모두 불가에 모여 잠든다…');
      await tween(900, (k) => { night = k; });
      await sleep(800);
      day++;
      updateHud();
      // 밀물: 안전지대 축소
      const r0 = Math.min(zone.r, Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) * 0.62);
      const r1 = Math.max(70, r0 * 0.72);
      let nc = { x: zone.x, y: zone.y };
      for (let i = 0; i < 60; i++) {
        const c = map.landPoints[Math.floor(rnd() * map.landPoints.length)];
        if (Math.hypot(c.x - zone.x, c.y - zone.y) <= r0 - r1) { nc = c; break; }
      }
      const z0 = { x: zone.x, y: zone.y };
      zone.r = r0;
      const bannerP = banner(`DAY ${day}`, 1500);
      await tween(900, (k) => { night = 1 - k; });
      await bannerP;
      setPhase('🌊 밀물 접근');
      say('🌊', '밀물이 차오른다! 안전지대가 줄어듭니다');
      // 바깥에 있는 사람은 안쪽으로 대피
      const evac = players.filter((p) => p.alive && p.state === 'ground').map((p) => {
        const d = Math.hypot(p.x - nc.x, p.y - nc.y);
        if (d < r1 * 0.85) return null;
        let target = null;
        for (let i = 0; i < 40 && !target; i++) {
          const c = map.landPoints[Math.floor(rnd() * map.landPoints.length)];
          if (Math.hypot(c.x - nc.x, c.y - nc.y) < r1 * 0.7) target = c;
        }
        target ??= nc;
        return walkTo(p, target.x, target.y, 2400).then(() => { p.busy = false; pickTarget(p); });
      }).filter(Boolean);
      await Promise.all([
        tween(2600, (k) => {
          zone.x = lerp(z0.x, nc.x, k);
          zone.y = lerp(z0.y, nc.y, k);
          zone.r = lerp(r0, r1, k);
        }, easeInOut),
        ...evac,
      ]);
      setPhase(`생존 중 · ${aliveCount()}명`);
      await sleep(400);
    };

    const flight = async () => {
      setPhase('✈️ 비행 중');
      const c = map.center;
      const ang = rnd() * TAU;
      const off = (rnd() - 0.5) * 160;
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      const mx = c.x - dy * off;
      const my = c.y + dx * off;
      const L = 950;
      const sx = mx - dx * L;
      const sy = my - dy * L;
      const plane = { x: sx, y: sy };
      // 착지 지점: 서로 떨어지게
      const spots = [];
      for (const p of players) {
        let best = null;
        let bestD = -1;
        for (let i = 0; i < 18; i++) {
          const cand = map.landPoints[Math.floor(rnd() * map.landPoints.length)];
          const dmin = spots.reduce((m, s) => Math.min(m, Math.hypot(s.x - cand.x, s.y - cand.y)), Infinity);
          if (dmin > bestD) { bestD = dmin; best = cand; }
        }
        spots.push(best);
        p.landX = best.x;
        p.landY = best.y;
        // 경로 위 수직 발 → 뛰어내릴 시점
        const s = ((best.x - sx) * dx + (best.y - sy) * dy) / (2 * L);
        p.jumpAt = Math.min(0.85, Math.max(0.15, s));
      }
      const route = addSprite('ground', (g) => {
        g.save();
        g.strokeStyle = 'rgba(255,255,255,.55)';
        g.lineWidth = 2 / cam.z;
        g.setLineDash([10 / cam.z, 8 / cam.z]);
        g.beginPath();
        g.moveTo(sx, sy);
        g.lineTo(mx + dx * L, my + dy * L);
        g.stroke();
        g.restore();
      });
      const planeS = addSprite('air', (g) => D.drawPlane(g, plane.x, plane.y, ang, 1));
      const stop = engine({ freq: 62, volume: 0.13 });
      stopSounds.add(stop);
      camT.follow = null;
      camT.z = fitZ * 1.05;
      const drops = [];
      const FLY = 7000;
      await tween(FLY, (k) => {
        plane.x = lerp(sx, mx + dx * L, k);
        plane.y = lerp(sy, my + dy * L, k);
        camT.x = lerp((bounds.minX + bounds.maxX) / 2, plane.x, 0.3);
        camT.y = lerp((bounds.minY + bounds.maxY) / 2, plane.y, 0.3);
        for (const p of players) {
          if (p.state === 'plane' && k >= p.jumpAt) {
            p.state = 'chute';
            p.x = plane.x;
            p.y = plane.y;
            const jx = plane.x;
            const jy = plane.y;
            tick(0.1);
            drops.push(tween(2800, (kk) => {
              p.alt = 1 - kk;
              p.x = lerp(jx, p.landX, easeOut(kk)) + Math.sin(kk * 9 + p.phase) * 4 * (1 - kk);
              p.y = lerp(jy, p.landY, easeOut(kk));
            }).then(() => {
              p.state = 'ground';
              p.x = p.landX;
              p.y = p.landY;
              dust(p.x, p.y, 6);
              p.busy = false;
              p.wait = rnd() * 1.5;
              pickTarget(p);
            }));
          }
        }
      });
      stop();
      planeS.dead = true;
      route.dead = true;
      await Promise.all(drops);
      overview();
    };

    const run = async () => {
      const order = shuffle(players);
      startBtn.hidden = true;
      q('#br-rule').hidden = true;
      speedBtn.hidden = false;
      routePreview.dead = true;

      say('✈️', `수송기 이륙. 참가자 ${n}명이 무인도로 향한다`);
      await flight();
      updateHud();
      await banner('DAY 1', 1500);
      setPhase(`생존 중 · ${n}명`);
      say('📢', `${n}명 무인도 착륙 완료. ${rule === 'last' ? '최후의 생존자는?' : '첫 탈락자는?'}`);
      await sleep(2000);

      if (rule === 'first') {
        for (let i = 0; i < Math.min(2, n); i++) await filler();
        const w = order[0];
        await eliminate([w]);
        focus(w.x, w.y, 2.4);
        say('😱', `첫 탈락자 ${w.name} 당첨!`);
        log('😱', `${w.name}, 첫 탈락자`, '당첨');
        fanfare();
        await sleep(2000);
        return finish({ id: w.id, name: w.name });
      }

      const winner = order[n - 1];
      // 인원이 많을수록 이벤트 수를 늘린다 (100명 → 14번, 한 번에 6~8명)
      const maxSteps = n >= 60 ? 14 : n >= 25 ? 12 : 10;
      const groups = partition(order.slice(0, n - 1), maxSteps);
      const nightEvery = groups.length > 10 ? 3 : 2;
      for (let i = 0; i < groups.length; i++) {
        if (i > 0 && i % nightEvery === 0) await nightAndTide();
        if (randomInt(10) < 4) await filler();
        await eliminate(groups[i]);
      }

      // 최후의 생존자
      winner.busy = true;
      winner.walking = false;
      focus(winner.x, winner.y, 3.2);
      setPhase('🏆 생존 성공');
      await sleep(900);
      let rays = 0;
      const glow = addSprite('ground', (g) => {
        g.save();
        g.translate(winner.x, winner.y);
        g.rotate(t * 0.6);
        for (let i = 0; i < 12; i++) {
          g.rotate(TAU / 12);
          const gr = g.createLinearGradient(0, 0, 60 * PS, 0);
          gr.addColorStop(0, `rgba(255,230,120,${0.5 * rays})`);
          gr.addColorStop(1, 'rgba(255,230,120,0)');
          g.fillStyle = gr;
          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(60 * PS, -7 * PS);
          g.lineTo(60 * PS, 7 * PS);
          g.closePath();
          g.fill();
        }
        g.restore();
      });
      tween(800, (k) => { rays = k; }).catch(() => {});
      popAbove(winner, '🏆', 4000);
      tween(1600, (k) => { winner.lift = Math.abs(Math.sin(k * Math.PI * 4)) * 0.3; }).catch(() => {});
      fanfare();
      banner('최후의 생존자', 2400).catch(() => {});
      say('🏆', `${winner.name}! 무인도의 왕 등극`);
      log('🏆', `${winner.name}, 최후의 생존자`, '당첨');
      await sleep(3000);
      glow.dead = true;
      finish({ id: winner.id, name: winner.name });
    };

    /* ---------- 준비 ---------- */
    let routePreview = { dead: false };

    q('#br-rule').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rule]');
      if (!btn) return;
      rule = btn.dataset.rule;
      el.querySelectorAll('[data-rule]').forEach((b) => b.classList.toggle('on', b === btn));
    });
    speedBtn.addEventListener('click', () => {
      speed = speed === 1 ? 2 : speed === 2 ? 4 : 1;
      speedBtn.textContent = `⏩ ${speed}배속`;
    });
    startBtn.addEventListener('click', () => {
      unlockAudio();
      run().catch((err) => { if (err !== CANCEL) console.error(err); });
    });

    const ro = new ResizeObserver(() => resize());
    ro.observe(scene);
    raf = requestAnimationFrame(frame);

    // 지도 생성 (스피너가 먼저 그려지도록 다음 프레임 이후)
    setTimeout(() => {
      if (!alive) return;
      const seed = randomInt(2 ** 31);
      map = generateMap(seed);
      caustics = makeCaustics(seed);
      causticPattern = ctx.createPattern(caustics, 'repeat');
      waterFx = document.createElement('canvas');
      waterFx.width = waterFx.height = map.mask.width;
      const xs = map.landPoints.map((p) => p.x);
      const ys = map.landPoints.map((p) => p.y);
      bounds = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
      resize();
      overview();
      cam.x = camT.x;
      cam.y = camT.y;
      cam.z = camT.z * 0.85;
      q('.br-loading').remove();
      // 비행 전 대기 화면: 섬 위를 도는 갈매기 그림자 느낌의 미리보기
      routePreview = addSprite('air', (g) => {
        const r = (bounds.maxX - bounds.minX) * 0.3;
        for (let i = 0; i < 3; i++) {
          const a = t * 0.4 + (i * TAU) / 3;
          D.drawItem(g, '🕊️', map.center.x + Math.cos(a) * r, map.center.y + Math.sin(a) * r * 0.7, 12 * PS, 0, a + Math.PI / 2, 0.85);
        }
      });
      say('🏝️', `무인도 발견. 참가자 ${n}명 탑승 대기 중`);
      startBtn.disabled = false;
    }, 60);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      for (const id of timers) clearTimeout(id);
      timers.clear();
      for (const stop of stopSounds) stop();
      ro.disconnect();
    };
  },
};
