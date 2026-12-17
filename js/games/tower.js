// 블록 타워: 돌아가며 나무 블록을 빼서 맨 위에 올리다가 탑을 무너뜨린 사람이 당첨.
// 당첨자와 "몇 번째 빼기에서 무너질지(T)"는 시작 순간 crypto 로 정한다 (turn3d.planTurns).
// 뺄 블록 순서는 그럴듯하게 계획: T-1 번째까지는 모든 층이 안정(가운데만 남거나 양옆이 남음)을 유지하고,
// T 번째에 한쪽 블록만 남는 층이 생겨 그쪽으로 탑이 기울어 무너진다.
// 이벤트(바람, 지진, 고양이, 재채기...)는 연출일 뿐 결과를 바꾸지 않는다.
import { unlockAudio, fanfare, thud, boom, beep } from '../fx.js';
import {
  createRuntime, setupCanvas, loop, gameShell, Particles, ease, lerp, clamp, rnd, rr, TAU, emojiAt,
} from './kit.js';
import {
  makeCam, camPrep, proj, boxFaces, polyPath, faceAt, M3, planTurns, createTurnHud, createOverlay,
  runTurnTag, sfx, outlinedText, lightDir,
} from './turn3d.js';

const LH = 0.6; // 층 높이
const BL = 1.5; // 블록 반길이
const BW = 0.485; // 블록 반폭
const START_LAYERS = 13;
const STABLE = new Set(['012', '1', '02', '01', '12']);
const setKey = (s) => [...s].sort().join('');

/** 뺄 순서 계획 (연출용 무작위). 반환 [{L, s, place:{L,s}}] + final */
function planTower(T) {
  for (let attempt = 0; attempt < 300; attempt++) {
    const layers = Array.from({ length: START_LAYERS }, () => new Set([0, 1, 2]));
    const steps = [];
    let ok = true;
    for (let a = 0; a < T; a++) {
      const last = a === T - 1;
      // 맨 위 완성층과 그 위 미완성층은 손대지 않는다
      const topIdx = layers.length - 1;
      const topFull = layers[topIdx].size === 3 ? topIdx : topIdx - 1;
      const cands = [];
      for (let L = 0; L < topFull; L++) {
        for (const s of layers[L]) {
          const nx = new Set(layers[L]); nx.delete(s);
          const stable = nx.size > 0 && STABLE.has(setKey(nx));
          if (last ? !stable && nx.size > 0 : stable) {
            const w = last ? 1 + (topFull - L) * 0.25 : layers[L].size === 3 ? 2.2 : 1;
            cands.push([L, s, w]);
          }
        }
      }
      if (!cands.length) { ok = false; break; }
      let r = rnd() * cands.reduce((x, c) => x + c[2], 0);
      let pickC = cands[0];
      for (const c of cands) { r -= c[2]; if (r <= 0) { pickC = c; break; } }
      const [L, s] = pickC;
      layers[L].delete(s);
      if (last) {
        steps.push({ L, s, final: true, remain: [...layers[L]][0] });
        break;
      }
      // 맨 위에 올리기
      let top = layers[layers.length - 1];
      if (top.size === 3) { top = new Set(); layers.push(top); }
      const free = [0, 1, 2].filter((x) => !top.has(x));
      const ps = free.length === 3 && rnd() < 0.6 ? (rnd() < 0.5 ? 0 : 2) : free[Math.floor(rnd() * free.length)];
      top.add(ps);
      steps.push({ L, s, place: { L: layers.length - 1, s: ps } });
    }
    if (ok) return steps;
  }
  return null;
}

const EVENTS = ['wind', 'quake', 'cat', 'sneeze', 'fly', 'spotlight', 'lean', 'stuck', 'shaky', 'slowmo', 'mug'];

export default {
  id: 'tower',
  name: '블록 타워',
  icon: '🧱',
  description: '돌아가며 나무 블록을 쏙! 탑을 와르르 무너뜨린 사람이 당첨',
  minPlayers: 2,

  mount(el, { participants, finish }) {
    const rt = createRuntime();
    const ui = gameShell(rt, el, {
      cls: 'gm-tower',
      controls: '<button class="btn neon big" id="tw-start">🧱 블록 빼기 시작!</button>',
      logEmpty: '🧱 블록 타워 기록이 여기에 쌓입니다',
    });
    const startBtn = ui.q('#tw-start');
    const hud = createTurnHud(ui, rt);
    const ov = createOverlay();
    const fx = new Particles();
    const view = setupCanvas(rt, ui.scene, ui.canvas);
    const cam = makeCam({ yaw: 0.7, pitch: 0.34, dist: 24, tz: 4 });
    let t = 0;
    let shake = 0;
    let zoom = 1; let zoomT = 1;
    let camZ = 4.2; let camZT = 4.2;
    let dim = 0; let dimT = 0;
    let slow = 1;
    let focusZ = null;
    let tension = 0;

    /* ---------- 블록 ---------- */
    const blocks = [];
    const tone = () => rr(-1, 1);
    function addBlock(L, s) {
      const b = { L, s, mode: 'stand', out: 0, jx: 0, jy: 0, tone: tone(), seed: rnd() * 100, grains: Array.from({ length: 4 }, () => rr(0.12, 0.88)), x: 0, y: 0, z: 0, R: null, yaw: 0, glow: 0, dropY: 0 };
      blocks.push(b);
      return b;
    }
    for (let L = 0; L < START_LAYERS; L++) for (let s = 0; s < 3; s++) addBlock(L, s);
    const odd = (L) => L % 2 === 1;
    function basePos(L, s) {
      return odd(L) ? [(s - 1) * 1.0, 0, LH / 2 + L * LH] : [0, (s - 1) * 1.0, LH / 2 + L * LH];
    }
    const towerTop = () => Math.max(...blocks.filter((b) => b.mode === 'stand').map((b) => b.L)) + 1;

    // 흔들림 (스프링)
    const sway = { x: 0, y: 0, vx: 0, vy: 0 };
    function kick(mag, ang = rnd() * TAU) { sway.vx += Math.cos(ang) * mag; sway.vy += Math.sin(ang) * mag; }
    let quake = 0;
    let topple = null; // {axis, pivot, phi, minL}
    const free = []; // 물리 블록
    const dust = [];
    let rod = null; // {x,y,z,yaw,len}
    let cat = null;
    let fly = null;
    let mug = { x: 2.3, y: -3.1, rattle: 0, spill: 0 };
    let sneezeT = 0;
    let windT = 0;
    const leaves = [];
    const bokeh = Array.from({ length: 18 }, () => ({ x: rnd(), y: rr(0.05, 0.5), r: rr(10, 46), a: rr(0.05, 0.16), ph: rr(0, TAU), c: rnd() < 0.7 ? '255,190,110' : '120,180,255' }));

    function tiltM() {
      // 작은 각도 기울기: x 방향 θx (y축 회전), y 방향 θy (x축 회전)
      return M3.mul(M3.axis(0, 1, 0, sway.x), M3.axis(1, 0, 0, -sway.y));
    }

    function standBox(b, Rt) {
      const [bx, by, bz] = basePos(b.L, b.s);
      let x = bx; let y = by;
      if (odd(b.L)) y += b.out; else x += b.out;
      x += b.jx; y += b.jy;
      let z = bz;
      let R = Rt;
      if (topple && b.L > topple.minL) {
        const P = topple.pivot;
        const Rp = M3.axis(topple.axis[0], topple.axis[1], topple.axis[2], topple.phi);
        const v = M3.apply(Rp, x - P[0], y - P[1], z - P[2]);
        x = P[0] + v[0]; y = P[1] + v[1]; z = P[2] + v[2];
        R = Rp;
      } else if (Rt) {
        [x, y, z] = M3.apply(Rt, x, y, z);
      }
      if (quake > 0.01) { x += (rnd() - 0.5) * quake * 0.05; y += (rnd() - 0.5) * quake * 0.05; }
      return { x, y, z, hx: odd(b.L) ? BW : BL, hy: odd(b.L) ? BL : BW, hz: LH / 2 - 0.004, R };
    }
    function moveBox(b) {
      return { x: b.x, y: b.y, z: b.z, hx: BL, hy: BW, hz: LH / 2 - 0.004, R: b.R || M3.rz(b.yaw) };
    }

    /* ---------- 레이아웃 ---------- */
    function fitCam() {
      const { w, h } = view;
      const mobile = w < 600;
      const H = Math.max(towerTop(), START_LAYERS) * LH;
      cam.cx = w / 2;
      cam.cy = h * (mobile ? 0.62 : 0.6);
      cam.ppu = Math.min(w / (mobile ? 9.5 : 14), h / (H + (mobile ? 8 : 6))) * zoom;
      const mid = H * 0.5 - 0.2;
      camZT = focusZ == null ? mid : lerp(mid, focusZ, 0.45);
      cam.tz = camZ;
    }

    /* ---------- 그리기 ---------- */
    function drawRoom(ctx, hy) {
      const { w, h } = view;
      const g = ctx.createLinearGradient(0, 0, 0, h);
      const hk = clamp(hy / h, 0.05, 0.95);
      g.addColorStop(0, '#120c1c');
      g.addColorStop(hk * 0.6, '#2a1a2a');
      g.addColorStop(hk, '#4a2e2a');
      g.addColorStop(1, '#140a08');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const b of bokeh) {
        const x = b.x * w + Math.sin(t * 0.2 + b.ph) * 8 - cam.yaw * 120;
        const xx = ((x % w) + w) % w;
        const y = b.y * hy;
        const rg = ctx.createRadialGradient(xx, y, 0, xx, y, b.r);
        rg.addColorStop(0, `rgba(${b.c},${b.a * (1 - dim * 0.8)})`);
        rg.addColorStop(0.7, `rgba(${b.c},${b.a * 0.6 * (1 - dim * 0.8)})`);
        rg.addColorStop(1, `rgba(${b.c},0)`);
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.arc(xx, y, b.r, 0, TAU); ctx.fill();
      }
      // 위에서 내려오는 조명
      const lx = w / 2;
      const lg = ctx.createRadialGradient(lx, -h * 0.2, 0, lx, -h * 0.2, h * 1.1);
      lg.addColorStop(0, `rgba(255,215,160,${0.22 + dim * 0.2})`);
      lg.addColorStop(1, 'rgba(255,200,140,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(lx - w * 0.06, 0);
      ctx.lineTo(lx + w * 0.06, 0);
      ctx.lineTo(lx + w * 0.36, h);
      ctx.lineTo(lx - w * 0.36, h);
      ctx.fill();
      ctx.restore();
    }

    function drawTable(ctx) {
      const R = 9.5;
      const pts = [];
      for (let i = 0; i < 64; i++) { const a = (i / 64) * TAU; pts.push(proj(cam, Math.cos(a) * R, Math.sin(a) * R, 0)); }
      const side = pts.map((p) => [p[0], p[1] + p[3] * 0.5]);
      // 테이블 옆면
      ctx.fillStyle = '#2a160c';
      polyPath(ctx, side); ctx.fill();
      polyPath(ctx, pts);
      const c = proj(cam, 0, 0, 0);
      const g = ctx.createRadialGradient(c[0], c[1], 0, c[0], c[1], c[3] * R * 1.1);
      g.addColorStop(0, '#9a5a32');
      g.addColorStop(0.5, '#6e3b1f');
      g.addColorStop(1, '#3a1d0e');
      ctx.fillStyle = g;
      ctx.fill();
      // 판자 결
      ctx.save();
      polyPath(ctx, pts); ctx.clip();
      ctx.strokeStyle = 'rgba(30,12,4,.25)';
      ctx.lineWidth = 1.2;
      for (let k = -9; k <= 9; k += 1.6) {
        const a = proj(cam, k, -R, 0); const b = proj(cam, k, R, 0);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,220,180,.05)';
      for (let k = -9; k <= 9; k += 0.53) {
        ctx.beginPath();
        for (let j = -R; j <= R; j += 1.5) {
          const p = proj(cam, k + Math.sin(j * 0.7 + k * 3) * 0.08, j, 0);
          if (j === -R) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
        }
        ctx.stroke();
      }
      // 조명 웅덩이
      ctx.globalCompositeOperation = 'lighter';
      const lg = ctx.createRadialGradient(c[0], c[1], 0, c[0], c[1], c[3] * 5.5);
      lg.addColorStop(0, `rgba(255,200,140,${0.28 + dim * 0.25})`);
      lg.addColorStop(1, 'rgba(255,180,120,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(c[0] - c[3] * 6, c[1] - c[3] * 4, c[3] * 12, c[3] * 8);
      ctx.restore();
      // 테두리 하이라이트
      polyPath(ctx, pts);
      ctx.strokeStyle = 'rgba(255,200,150,.18)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    function drawTowerShadow(ctx) {
      const stand = blocks.filter((b) => b.mode === 'stand');
      if (!stand.length) return;
      const H = towerTop() * LH * (topple ? Math.cos(topple.phi) : 1);
      const sx = -lightDir[0] / lightDir[2] * 0.55; const sy = -lightDir[1] / lightDir[2] * 0.55;
      const foot = [[-1.55, -1.55], [1.55, -1.55], [1.55, 1.55], [-1.55, 1.55]];
      const hull = [];
      for (const [x, y] of foot) hull.push([x, y], [x + sx * H + sway.x * H * H * 0.5, y + sy * H]);
      // 간단한 볼록 껍질
      const P = hull.map(([x, y]) => proj(cam, x, y, 0.002));
      P.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const lower = []; const upper = [];
      for (const p of P) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
      for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
      const poly = lower.slice(0, -1).concat(upper.slice(0, -1));
      ctx.save();
      ctx.filter = 'blur(6px)';
      polyPath(ctx, poly);
      ctx.fillStyle = 'rgba(15,5,0,.38)';
      ctx.fill();
      ctx.filter = 'none';
      const c = proj(cam, 0, 0, 0);
      const ag = ctx.createRadialGradient(c[0], c[1], 0, c[0], c[1], c[3] * 2.6);
      ag.addColorStop(0, 'rgba(10,3,0,.55)');
      ag.addColorStop(1, 'rgba(10,3,0,0)');
      ctx.fillStyle = ag;
      ctx.beginPath(); ctx.ellipse(c[0], c[1], c[3] * 2.6, c[3] * 1.2, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }

    function woodFace(ctx, f, b) {
      const lit = clamp(0.5 + f.shade * 0.6, 0.28, 1.12) * (1 - dim * 0.35);
      const tn = b.tone;
      const br = 226 + tn * 14; const bg = 176 + tn * 16; const bb = 116 + tn * 14;
      const P = f.pts;
      const du = Math.hypot(f.world[1][0] - f.world[0][0], f.world[1][1] - f.world[0][1], f.world[1][2] - f.world[0][2]);
      const dv = Math.hypot(f.world[3][0] - f.world[0][0], f.world[3][1] - f.world[0][1], f.world[3][2] - f.world[0][2]);
      const isEnd = du < 1.2 && dv < 1.2;
      const glow = b.glow || 0;
      polyPath(ctx, P);
      if (f.id === 'top' || f.id === 'bottom') {
        const g = ctx.createLinearGradient(P[0][0], P[0][1], P[2][0], P[2][1]);
        g.addColorStop(0, `rgb(${br * lit * 1.06},${bg * lit * 1.06},${bb * lit * 1.04})`);
        g.addColorStop(1, `rgb(${br * lit * 0.92},${bg * lit * 0.9},${bb * lit * 0.88})`);
        ctx.fillStyle = g;
      } else {
        const top = faceAt(f, 0.5, 1); const bot = faceAt(f, 0.5, 0);
        const g = ctx.createLinearGradient(top[0], top[1], bot[0], bot[1]);
        const e = isEnd ? 0.92 : 1;
        g.addColorStop(0, `rgb(${br * lit * e},${bg * lit * e},${bb * lit * e})`);
        g.addColorStop(0.75, `rgb(${br * lit * e * 0.93},${bg * lit * e * 0.9},${bb * lit * e * 0.86})`);
        g.addColorStop(1, `rgb(${br * lit * e * 0.62},${bg * lit * e * 0.56},${bb * lit * e * 0.5})`);
        ctx.fillStyle = g;
      }
      ctx.fill();
      ctx.save();
      polyPath(ctx, P);
      ctx.clip();
      if (isEnd) {
        // 나이테
        ctx.strokeStyle = `rgba(110,60,25,${0.32 * lit})`;
        ctx.lineWidth = 1;
        const uc = 0.25 + (b.seed % 1) * 0.5; const vc = -0.25 - (b.seed % 0.3);
        for (let r = 0.25; r < 1.5; r += 0.22) {
          ctx.beginPath();
          for (let i = 0; i <= 24; i++) {
            const a = (i / 24) * TAU;
            const p = faceAt(f, uc + Math.cos(a) * r * 0.9, vc + Math.sin(a) * r * 1.4);
            if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]);
          }
          ctx.stroke();
        }
      } else {
        // 나뭇결
        const alongU = du > dv;
        ctx.lineWidth = 1;
        b.grains.forEach((g0, gi) => {
          ctx.strokeStyle = `rgba(120,64,24,${(gi % 2 ? 0.16 : 0.26) * lit})`;
          ctx.beginPath();
          for (let i = 0; i <= 12; i++) {
            const k = i / 12;
            const off = g0 + Math.sin(k * 6 + b.seed + gi) * 0.05 + Math.sin(k * 17 + gi * 3) * 0.012;
            const p = alongU ? faceAt(f, k, off) : faceAt(f, off, k);
            if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]);
          }
          ctx.stroke();
        });
        // 옹이
        if ((b.seed | 0) % 3 === 0 && f.id !== 'bottom') {
          const k = (b.seed % 1);
          const p = alongU ? faceAt(f, 0.2 + k * 0.6, 0.5) : faceAt(f, 0.5, 0.2 + k * 0.6);
          ctx.fillStyle = `rgba(110,55,20,${0.28 * lit})`;
          ctx.beginPath(); ctx.ellipse(p[0], p[1], 3, 1.6, 0, 0, TAU); ctx.fill();
        }
      }
      if (f.id !== 'top' && f.id !== 'bottom') {
        // 아래 모서리 앰비언트 오클루전
        const a0 = faceAt(f, 0.5, 0); const a1 = faceAt(f, 0.5, 0.35);
        const ao = ctx.createLinearGradient(a0[0], a0[1], a1[0], a1[1]);
        ao.addColorStop(0, 'rgba(25,10,2,.45)');
        ao.addColorStop(1, 'rgba(25,10,2,0)');
        ctx.fillStyle = ao;
        ctx.fillRect(-1e4, -1e4, 2e4, 2e4);
      }
      if (glow > 0.01) {
        ctx.fillStyle = `rgba(255,230,150,${glow * 0.45})`;
        ctx.fillRect(-1e4, -1e4, 2e4, 2e4);
      }
      ctx.restore();
      // 베벨 하이라이트
      ctx.lineWidth = 1;
      ctx.strokeStyle = `rgba(255,236,200,${f.id === 'top' ? 0.55 : 0.3})`;
      if (f.id === 'top') { polyPath(ctx, P); ctx.stroke(); } else {
        const a = faceAt(f, 0, 1); const c = faceAt(f, 1, 1);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.stroke();
      }
      polyPath(ctx, P);
      ctx.strokeStyle = 'rgba(50,22,6,.35)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    function drawBox(ctx, box, b) {
      for (const f of boxFaces(cam, box)) woodFace(ctx, f, b);
    }

    function drawRod(ctx) {
      if (!rod) return;
      const box = { x: rod.x, y: rod.y, z: rod.z, hx: rod.len / 2, hy: 0.07, hz: 0.07, R: M3.rz(rod.yaw) };
      for (const f of boxFaces(cam, box)) {
        polyPath(ctx, f.pts);
        const lit = clamp(0.5 + f.shade * 0.6, 0.3, 1.1);
        ctx.fillStyle = `rgb(${230 * lit},${70 * lit},${80 * lit})`;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.25)';
        ctx.stroke();
      }
      // 손 떨림 표시
      const tip = proj(cam, rod.x - Math.cos(rod.yaw) * rod.len / 2, rod.y - Math.sin(rod.yaw) * rod.len / 2, rod.z);
      if (rod.shaky) emojiAt(ctx, '〰️', tip[0], tip[1] - 16, 16, 0.8);
    }

    function drawMug(ctx) {
      const p = proj(cam, mug.x, mug.y, 0);
      const s = p[3];
      const rx = (rnd() - 0.5) * mug.rattle * 4;
      const x = p[0] + rx; const y = p[1];
      const W = s * 0.55; const H = s * 0.9;
      ctx.save();
      ctx.fillStyle = 'rgba(10,3,0,.4)';
      ctx.beginPath(); ctx.ellipse(x + W * 0.3, y + 2, W * 1.2, W * 0.4, 0, 0, TAU); ctx.fill();
      const g = ctx.createLinearGradient(x - W, 0, x + W, 0);
      g.addColorStop(0, '#2f8f8a');
      g.addColorStop(0.35, '#7fe0d6');
      g.addColorStop(1, '#1f5f5c');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - W, y - H);
      ctx.lineTo(x - W, y);
      ctx.ellipse(x, y, W, W * 0.35, 0, Math.PI, 0, true);
      ctx.lineTo(x + W, y - H);
      ctx.fill();
      ctx.strokeStyle = '#2f8f8a';
      ctx.lineWidth = s * 0.12;
      ctx.beginPath(); ctx.ellipse(x + W * 1.1, y - H * 0.5, W * 0.4, H * 0.25, 0, -1.4, 1.4); ctx.stroke();
      ctx.fillStyle = '#7fe0d6';
      ctx.beginPath(); ctx.ellipse(x, y - H, W, W * 0.35, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#4a2410';
      ctx.beginPath(); ctx.ellipse(x, y - H + 1, W * 0.85, W * 0.27, 0, 0, TAU); ctx.fill();
      // 김
      ctx.strokeStyle = 'rgba(255,255,255,.18)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        for (let k = 0; k <= 10; k++) {
          const yy = y - H - k * s * 0.12;
          const xx = x + (i - 0.5) * W * 0.6 + Math.sin(k * 0.8 + t * 2 + i * 2) * W * 0.25;
          if (k) ctx.lineTo(xx, yy); else ctx.moveTo(xx, yy);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawCat(ctx) {
      if (!cat) return;
      const p = proj(cam, cat.x, cat.y, cat.z);
      const s = p[3] * 1.45;
      ctx.save();
      ctx.translate(p[0], p[1]);
      if (cat.flip) ctx.scale(-1, 1);
      ctx.fillStyle = 'rgba(10,3,0,.35)';
      if (cat.z < 0.1) { ctx.beginPath(); ctx.ellipse(0, 0, s * 0.8, s * 0.22, 0, 0, TAU); ctx.fill(); }
      ctx.rotate(cat.rot || 0);
      const orange = ctx.createLinearGradient(-s, -s * 2, s, 0);
      orange.addColorStop(0, '#ffc27a');
      orange.addColorStop(1, '#e07b2c');
      // 꼬리
      ctx.strokeStyle = '#e8873a';
      ctx.lineWidth = s * 0.16;
      ctx.lineCap = 'round';
      const sw = Math.sin(t * 4) * 0.5;
      ctx.beginPath();
      ctx.moveTo(-s * 0.4, -s * 0.15);
      ctx.bezierCurveTo(-s * 1.1, -s * 0.1, -s * (0.9 + sw * 0.3), -s * 0.9, -s * (0.6 + sw * 0.4), -s * 1.2);
      ctx.stroke();
      // 몸
      ctx.fillStyle = orange;
      ctx.beginPath(); ctx.ellipse(0, -s * 0.5, s * 0.5, s * 0.55, 0, 0, TAU); ctx.fill();
      // 줄무늬
      ctx.strokeStyle = 'rgba(170,70,10,.55)';
      ctx.lineWidth = s * 0.07;
      for (const k of [-0.25, 0, 0.25]) { ctx.beginPath(); ctx.arc(s * k * 0.5 - s * 0.1, -s * 0.5, s * 0.42, Math.PI * 1.15 + k, Math.PI * 1.4 + k); ctx.stroke(); }
      // 배
      ctx.fillStyle = '#fff1dc';
      ctx.beginPath(); ctx.ellipse(s * 0.18, -s * 0.38, s * 0.22, s * 0.32, 0, 0, TAU); ctx.fill();
      // 앞발 (휘두르기)
      const paw = cat.paw || 0;
      ctx.fillStyle = '#ffd4a0';
      ctx.beginPath(); ctx.ellipse(s * (0.25 + paw * 0.5), -s * (0.05 + paw * 0.5), s * 0.12, s * 0.09, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(s * 0.05, -s * 0.04, s * 0.12, s * 0.08, 0, 0, TAU); ctx.fill();
      // 머리
      ctx.fillStyle = orange;
      ctx.beginPath(); ctx.arc(s * 0.15, -s * 1.15, s * 0.36, 0, TAU); ctx.fill();
      for (const sd of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * (0.15 + sd * 0.32), -s * 1.22);
        ctx.lineTo(s * (0.15 + sd * 0.28), -s * 1.62);
        ctx.lineTo(s * (0.15 + sd * 0.06), -s * 1.42);
        ctx.fill();
        ctx.fillStyle = '#ffb0a0';
        ctx.beginPath();
        ctx.moveTo(s * (0.15 + sd * 0.27), -s * 1.3);
        ctx.lineTo(s * (0.15 + sd * 0.25), -s * 1.52);
        ctx.lineTo(s * (0.15 + sd * 0.12), -s * 1.4);
        ctx.fill();
        ctx.fillStyle = orange;
      }
      // 눈
      for (const sd of [-1, 1]) {
        ctx.fillStyle = '#c8ff6a';
        ctx.beginPath(); ctx.ellipse(s * (0.15 + sd * 0.14), -s * 1.18, s * 0.08, s * 0.1, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#111';
        ctx.beginPath(); ctx.ellipse(s * (0.15 + sd * 0.14 + 0.02), -s * 1.18, s * 0.025, s * (cat.wide ? 0.08 : 0.06), 0, 0, TAU); ctx.fill();
      }
      ctx.fillStyle = '#ff7a8a';
      ctx.beginPath(); ctx.moveTo(s * 0.11, -s * 1.06); ctx.lineTo(s * 0.19, -s * 1.06); ctx.lineTo(s * 0.15, -s * 1.01); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.8)';
      ctx.lineWidth = 1;
      for (const sd of [-1, 1]) for (const k of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(s * (0.15 + sd * 0.08), -s * 1.03); ctx.lineTo(s * (0.15 + sd * 0.42), -s * (1.03 + k * 0.05)); ctx.stroke();
      }
      ctx.restore();
    }

    function drawFly(ctx) {
      if (!fly) return;
      const p = proj(cam, fly.x, fly.y, fly.z);
      ctx.save();
      ctx.translate(p[0], p[1]);
      ctx.fillStyle = 'rgba(220,240,255,.7)';
      const fl = Math.sin(t * 80) * 0.5 + 0.5;
      ctx.beginPath(); ctx.ellipse(-3, -3, 4, 2 + fl * 2, -0.5, 0, TAU); ctx.ellipse(3, -3, 4, 2 + fl * 2, 0.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#1a1a22';
      ctx.beginPath(); ctx.ellipse(0, 0, 3.5, 2.6, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#c0302a';
      ctx.beginPath(); ctx.arc(2.5, -0.5, 1.3, 0, TAU); ctx.fill();
      ctx.restore();
    }

    function drawDust(ctx) {
      for (const d of dust) {
        const p = proj(cam, d.x, d.y, d.z);
        const k = d.age / d.life;
        const r = p[3] * d.r * (0.4 + k * 1.2);
        const g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r);
        g.addColorStop(0, `rgba(230,200,160,${0.35 * (1 - k)})`);
        g.addColorStop(1, 'rgba(230,200,160,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU); ctx.fill();
      }
    }

    /* ---------- 물리 ---------- */
    let lastThud = 0;
    function stepFree(dt) {
      const lowTop = topple ? (topple.minL + 1) * LH : 0;
      // 블록끼리 대충 밀어내기 (겹침 완화)
      for (let i = 0; i < free.length; i++) {
        for (let j = i + 1; j < free.length; j++) {
          const a = free[i]; const b = free[j];
          const dx = b.x - a.x; const dy = b.y - a.y; const dz = b.z - a.z;
          const d = Math.hypot(dx, dy);
          if (d < 0.9 && d > 1e-4 && Math.abs(dz) < 0.7) {
            const push = (0.9 - d) * 0.5 * Math.min(1, dt * 12);
            const nx = dx / d; const ny = dy / d;
            if (!a.sleep) { a.x -= nx * push; a.y -= ny * push; }
            if (!b.sleep) { b.x += nx * push; b.y += ny * push; }
          }
        }
      }
      for (const f of free) {
        if (f.sleep) continue;
        f.vz -= 16 * dt;
        f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
        const wl = Math.hypot(f.w[0], f.w[1], f.w[2]);
        if (wl > 1e-4) f.R = M3.mul(M3.axis(f.w[0], f.w[1], f.w[2], wl * dt), f.R);
        // 남은 아래 탑과 겹치면 위로 밀어낸다
        if (Math.abs(f.x) < 1.6 && Math.abs(f.y) < 1.6 && f.z < lowTop + 0.25 && f.z > lowTop - 1.2) {
          f.z = lowTop + 0.25;
          if (f.vz < 0) f.vz = -f.vz * 0.2;
          const ax = Math.abs(f.x) > Math.abs(f.y) ? 0 : 1;
          if (ax === 0) f.vx += Math.sign(f.x || 1) * 3 * dt * 10; else f.vy += Math.sign(f.y || 1) * 3 * dt * 10;
        }
        // 바닥 충돌
        let minz = Infinity; let mc = null;
        for (const [a, b, c] of [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]) {
          const v = M3.apply(f.R, a * f.hx, b * f.hy, c * f.hz);
          if (f.z + v[2] < minz) { minz = f.z + v[2]; mc = v; }
        }
        if (minz < 0) {
          f.z -= minz;
          const imp = -f.vz;
          if (f.vz < 0) f.vz = -f.vz * 0.28;
          f.vx *= 0.82; f.vy *= 0.82;
          f.w = f.w.map((x) => x * 0.8);
          if (imp > 2.2) {
            if (t - lastThud > 0.05) { lastThud = t; sfx.wood(clamp(imp * 0.04, 0.08, 0.35)); }
            dust.push({ x: f.x + mc[0], y: f.y + mc[1], z: 0.1, r: rr(0.5, 0.9), age: 0, life: rr(0.8, 1.4) });
          }
          // 평평하게 눕기
          // 긴 축으로 서 있지 않도록: 짧은 두 축 중 하나가 아래를 향하게 눕힌다
          const longAx = f.hx > f.hy ? 0 : 1;
          let best = 2; let bz = f.R[8] || 1e-6;
          for (let i = 0; i < 3; i++) { if (i === longAx) continue; const az = f.R[6 + i]; if (Math.abs(az) > Math.abs(bz)) { bz = az; best = i; } }
          const axv = [f.R[best], f.R[3 + best], f.R[6 + best]].map((x) => x * Math.sign(bz));
          const cx = -axv[1]; const cy = axv[0];
          const sn = Math.hypot(cx, cy);
          if (sn > 1e-3) f.R = M3.mul(M3.axis(-cx, -cy, 0, Math.asin(Math.min(1, sn)) * Math.min(1, dt * 7)), f.R);
          if (Math.hypot(f.vx, f.vy, f.vz) < 0.25 && sn < 0.02) { f.sleep = true; }
        }
        const rad = Math.hypot(f.x, f.y);
        if (rad > 8.6) { f.vx *= -0.3; f.vy *= -0.3; f.x *= 8.6 / rad; f.y *= 8.6 / rad; }
      }
    }

    /* ---------- 루프 ---------- */
    loop(rt, (dt) => {
      t += dt;
      const ctx = view.ctx;
      const { w, h } = view;
      fx.update(dt);
      ov.update(dt);
      const k = 1 - Math.exp(-dt * 3);
      zoom += (zoomT - zoom) * k;
      camZ += (camZT - camZ) * k;
      dim += (dimT - dim) * k;
      shake *= Math.exp(-dt * 6);
      quake *= Math.exp(-dt * 1.5);
      mug.rattle = Math.max(mug.rattle * Math.exp(-dt * 3), quake);
      // 흔들림 스프링 + 잔진동
      const amp = 0.0015 + tension * 0.006 + windT * 0.01;
      const tx = Math.sin(t * 1.3) * amp + Math.sin(t * 2.9 + 1) * amp * 0.4 + windT * 0.012;
      const ty = Math.cos(t * 1.1) * amp * 0.8;
      sway.vx += ((tx - sway.x) * 30 - sway.vx * 2.2) * dt;
      sway.vy += ((ty - sway.y) * 30 - sway.vy * 2.2) * dt;
      sway.x += sway.vx * dt; sway.y += sway.vy * dt;
      sway.x = clamp(sway.x, -0.06, 0.06); sway.y = clamp(sway.y, -0.06, 0.06);
      for (const b of blocks) b.glow = (b.glow || 0) * Math.exp(-dt * 3);
      for (let i = dust.length - 1; i >= 0; i--) { dust[i].age += dt; dust[i].z += dt * 0.3; if (dust[i].age > dust[i].life) dust.splice(i, 1); }
      stepFree(dt);
      if (windT > 0.01 && rnd() < dt * 12) leaves.push({ x: -20, y: rr(0.1, 0.9) * h, vx: rr(260, 420), vy: rr(-30, 30), r: rr(0, TAU), vr: rr(-6, 6), s: rr(16, 26) });
      for (let i = leaves.length - 1; i >= 0; i--) { const l = leaves[i]; l.x += l.vx * dt; l.y += l.vy * dt + Math.sin(t * 4 + i) * 0.6; l.r += l.vr * dt; if (l.x > w + 30) leaves.splice(i, 1); }
      if (fly) fly.tick?.(dt);

      cam.yaw = 0.72 + Math.sin(t * 0.11) * 0.32;
      fitCam();
      camPrep(cam);
      ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      ctx.save();
      ctx.translate((rnd() - 0.5) * shake, (rnd() - 0.5) * shake);
      const far = proj(cam, cam.tx + cam.syw * 9.5, cam.ty + cam.cyw * 9.5, 0);
      drawRoom(ctx, far[1]);
      drawTable(ctx);
      drawTowerShadow(ctx);
      // 물리 블록 그림자
      for (const f of free) {
        const p = proj(cam, f.x, f.y, 0);
        const a = clamp(0.35 - f.z * 0.04, 0.05, 0.35);
        ctx.fillStyle = `rgba(10,3,0,${a})`;
        ctx.beginPath(); ctx.ellipse(p[0], p[1], p[3] * 1.3, p[3] * 0.5, 0, 0, TAU); ctx.fill();
      }
      const Rt = topple ? null : tiltM();
      const towerD = proj(cam, 0, 0, camZ)[2];
      const items = [];
      const behind = []; const front = [];
      for (const f of free) { const d = proj(cam, f.x, f.y, f.z)[2]; (d > towerD + 1.2 ? behind : front).push({ d, box: f, b: f.b }); }
      behind.sort((a, b) => b.d - a.d);
      front.sort((a, b) => b.d - a.d);
      drawCatIf(ctx, 'behind', towerD);
      for (const it of behind) drawBox(ctx, it.box, it.b);
      if (rod && rod.behind) drawRod(ctx);
      // 서 있는 탑: 층 순서대로, 층 안에서는 먼 것부터
      const stand = blocks.filter((b) => b.mode === 'stand');
      const byL = new Map();
      for (const b of stand) { const box = standBox(b, Rt); const d = proj(cam, box.x, box.y, box.z)[2]; if (!byL.has(b.L)) byL.set(b.L, []); byL.get(b.L).push({ d, box, b }); }
      for (const L of [...byL.keys()].sort((a, b) => a - b)) {
        const arr = byL.get(L).sort((a, b) => b.d - a.d);
        for (const it of arr) items.push(it);
      }
      for (const it of items) drawBox(ctx, it.box, it.b);
      for (const b of blocks) if (b.mode === 'move') drawBox(ctx, moveBox(b), b);
      if (rod && !rod.behind) drawRod(ctx);
      for (const it of front) drawBox(ctx, it.box, it.b);
      drawMug(ctx);
      drawCatIf(ctx, 'front', towerD);
      drawFly(ctx);
      drawDust(ctx);
      fx.draw(ctx);
      ctx.restore();

      // 화면 효과
      for (const l of leaves) emojiAt(ctx, '🍃', l.x, l.y, l.s, 0.9, l.r);
      if (windT > 0.01) {
        ctx.strokeStyle = `rgba(255,255,255,${0.12 * windT})`;
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 14; i++) {
          const y = ((i * 97 + t * 40) % h);
          const x = ((t * 900 + i * 211) % (w + 300)) - 150;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + 60, y - 6, x + 140, y); ctx.stroke();
        }
      }
      if (sneezeT > 0) {
        sneezeT -= dt;
        const k2 = 1 - sneezeT / 1.2;
        ctx.save();
        ctx.globalAlpha = Math.min(1, sneezeT * 2);
        outlinedText(ctx, '에취!!', w * 0.22 + k2 * 30, h * 0.35, Math.min(w, h) * (0.12 + k2 * 0.03), '#fff6c8', 'rgba(120,40,0,.8)');
        ctx.restore();
      }
      if (dim > 0.01) {
        const c = proj(cam, 0, 0, camZ);
        const vg = ctx.createRadialGradient(c[0], c[1], c[3] * 3.5, c[0], c[1], Math.max(w, h) * 0.7);
        vg.addColorStop(0, 'rgba(0,0,0,0)');
        vg.addColorStop(1, `rgba(0,0,0,${0.7 * dim})`);
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, w, h);
      }
      if (slow < 1) {
        const vg = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, h * 0.8);
        vg.addColorStop(0, 'rgba(0,0,0,0)');
        vg.addColorStop(1, 'rgba(40,0,10,.55)');
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, w, h);
      }
      ov.draw(ctx, w, h, t);
      const vg = ctx.createRadialGradient(w / 2, h * 0.55, Math.min(w, h) * 0.4, w / 2, h * 0.55, Math.max(w, h) * 0.8);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, `rgba(0,0,0,${0.42 + tension * 0.18})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, h);
    });

    function drawCatIf(ctx, where, towerD) {
      if (!cat) return;
      const d = proj(cam, cat.x, cat.y, cat.z)[2];
      if ((d > towerD) === (where === 'behind')) drawCat(ctx);
    }

    /* ---------- 도우미 ---------- */
    function say(e, txt, log = true) { ui.say(e, txt); if (log) ui.log(e, txt); }
    const S = (ms) => rt.sleep(ms / slow);
    const TW = (ms, fn, ez) => rt.tween(ms / slow, fn, ez);
    function findBlock(L, s) { return blocks.find((b) => b.mode === 'stand' && b.L === L && b.s === s); }
    function camSide(L) {
      // 블록이 카메라 쪽으로 나오도록 방향 결정
      camPrep(cam);
      return odd(L) ? Math.sign(cam.pos[1]) || 1 : Math.sign(cam.pos[0]) || 1;
    }

    /* ---------- 이벤트 ---------- */
    const pending = { stuck: false, shaky: false, slowmo: false };
    async function runEvent(id) {
      switch (id) {
        case 'wind':
          say('🌬️', '창문 틈으로 돌풍이! 탑이 바람에 휘청인다');
          sfx.wind(0.16, 2.6);
          await rt.tween(2600, (k) => { windT = Math.sin(k * Math.PI); });
          windT = 0;
          break;
        case 'quake':
          say('🫨', '지진?! 테이블이 미세하게 떨린다…');
          sfx.rumble(0.35, 1.8);
          quake = 1;
          shake = 4;
          for (let i = 0; i < 5; i++) { kick(0.03); await rt.sleep(320); }
          say('😮‍💨', '…지나갔다. 탑은 아직 서 있다!', false);
          await rt.sleep(400);
          break;
        case 'cat': {
          camPrep(cam);
          const rx = Math.cos(cam.yaw); const ry = -Math.sin(cam.yaw);
          const nx = -Math.sin(cam.yaw); const ny = -Math.cos(cam.yaw);
          const side = rnd() < 0.5 ? -1 : 1;
          const tx = rx * 3.1 * side + nx * 0.6; const ty = ry * 3.1 * side + ny * 0.6;
          cat = { x: rx * 12 * side, y: ry * 12 * side, z: 3, flip: side > 0, paw: 0, wide: false, rot: 0 };
          say('🐈', '고양이가 테이블 위로 폴짝! 탑을 흥미롭게 쳐다본다…');
          sfx.meow();
          const sx = cat.x; const sy = cat.y;
          await rt.tween(800, (k) => { cat.x = lerp(sx, tx, k); cat.y = lerp(sy, ty, k); cat.z = Math.sin(k * Math.PI) * 2.5 * (1 - k) + (1 - k) * 0.5; }, ease.outQuad);
          cat.z = 0;
          thud(0.25);
          await rt.sleep(600);
          cat.wide = true;
          say('😱', '고양이 앞발이 탑을 향한다…! 안 돼애!', false);
          sfx.heart(0.3);
          await rt.tween(500, (k) => { cat.paw = Math.sin(k * Math.PI); });
          kick(0.12, Math.atan2(-ty, -tx));
          sfx.creak(0.14, 0.9);
          await rt.sleep(700);
          sfx.meow();
          say('🐈', '고양이는 흥미를 잃고 떠났다. 휴…', false);
          const fx2 = cat.x; const fy2 = cat.y;
          await rt.tween(700, (k) => { cat.x = lerp(fx2, rx * 12 * side, k); cat.y = lerp(fy2, ry * 12 * side, k); cat.z = Math.sin(k * Math.PI) * 2; });
          cat = null;
          break;
        }
        case 'sneeze':
          say('🤧', '누군가 참지 못하고… 에… 에… 에취!!');
          await rt.sleep(600);
          sfx.sneeze();
          sneezeT = 1.2;
          kick(0.1, 0);
          for (let i = 0; i < 20; i++) fx.emit({ x: view.w * 0.05, y: view.h * 0.38, vx: rr(200, 500), vy: rr(-80, 80), g: 60, life: 0.8, size: rr(1.5, 3), color: 'rgba(220,240,255,.8)', kind: 'dot' });
          await rt.sleep(1300);
          break;
        case 'fly': {
          say('🪰', '파리 한 마리가 탑 꼭대기에 앉았다… 무게 +0.01g');
          const top = towerTop() * LH;
          fly = { x: 4, y: -2, z: top + 2, age: 0 };
          sfx.squeak();
          await rt.tween(1600, (k) => { fly.x = lerp(4, 0.3, k) + Math.sin(k * 20) * 0.6 * (1 - k); fly.y = lerp(-2, 0.2, k) + Math.cos(k * 17) * 0.6 * (1 - k); fly.z = lerp(top + 2, top + 0.05, ease.outCubic(k)); });
          kick(0.015);
          await rt.sleep(700);
          say('🪰', '…파리가 날아갔다. 별일 없었다', false);
          await rt.tween(700, (k) => { fly.x += 0.15; fly.z += 0.1; });
          fly = null;
          break;
        }
        case 'spotlight':
          say('🔦', '조명이 꺼지고 스포트라이트가 탑을 비춘다… 두구두구');
          dimT = 1;
          for (let i = 0; i < 10; i++) { beep(110 + (i % 2) * 20, 0.06, 0.08); await rt.sleep(90); }
          await rt.sleep(500);
          break;
        case 'lean': {
          const ang = rnd() * TAU;
          say('😱', '탑이 한쪽으로 기우뚱…! 무너진다?!');
          sfx.creak(0.16, 1.4);
          sfx.heart(0.4);
          zoomT = 1.12;
          await rt.tween(1100, (k) => { sway.x = Math.cos(ang) * 0.045 * ease.outCubic(k); sway.y = Math.sin(ang) * 0.045 * ease.outCubic(k); sway.vx = 0; sway.vy = 0; });
          sfx.heart(0.45);
          await rt.sleep(500);
          await rt.tween(900, (k) => { sway.x = Math.cos(ang) * 0.045 * (1 - ease.inOutCubic(k)); sway.y = Math.sin(ang) * 0.045 * (1 - ease.inOutCubic(k)); });
          kick(0.04, ang + Math.PI);
          zoomT = 1;
          say('😮‍💨', '…제자리로 돌아왔다! 심장이 멎는 줄', false);
          await rt.sleep(400);
          break;
        }
        case 'stuck': pending.stuck = true; break;
        case 'shaky': pending.shaky = true; break;
        case 'slowmo': pending.slowmo = true; break;
        case 'mug':
          say('☕', '옆 사람이 커피잔을 탁! 내려놓는다… 진동 주의');
          mug.rattle = 1;
          sfx.wood(0.25);
          kick(0.035);
          await rt.sleep(1200);
          break;
        default:
      }
    }

    /* ---------- 블록 빼기 ---------- */
    async function pullBlock(step, turn) {
      const b = findBlock(step.L, step.s);
      const nm = turn.player.name;
      const sideSign = camSide(step.L);
      // 고르기: 몇 개 톡톡 건드려 보기
      const cands = blocks.filter((x) => x.mode === 'stand' && x.L < towerTop() - 2);
      {
        const c = cands[Math.floor(rnd() * cands.length)];
        if (c) { c.glow = 0.8; sfx.knock(0.1); await S(240); }
      }
      b.glow = 1;
      ui.say('👉', `${nm}: ${step.L + 1}층 블록을 노린다…`);
      zoomT = 1.05;
      focusZ = b.L * LH + 0.6;
      const yaw = odd(b.L) ? Math.PI / 2 : 0;
      const [bx, by, bz] = basePos(b.L, b.s);
      const shaky = pending.shaky; pending.shaky = false;
      const stuck = pending.stuck; pending.stuck = false;
      if (pending.slowmo) { pending.slowmo = false; slow = 0.55; ui.say('🐢', '슬로우 모션… 모두가 숨을 죽인다'); hud.toast('🐢', '슬로우 모션'); sfx.heart(0.35); }
      if (shaky) { hud.toast('🫨', '손 떨림'); ui.say('🫨', `${nm}의 손이 덜덜덜… 괜찮을까?`); }
      // 막대 등장 (반대편에서 민다)
      const rodLen = 1.6;
      const placeRod = (o) => {
        const along = -sideSign * (BL + rodLen / 2 + 0.05 - o);
        rod.x = odd(b.L) ? bx : along;
        rod.y = odd(b.L) ? along : by;
        if (shaky) { rod.x += (rnd() - 0.5) * 0.06; rod.y += (rnd() - 0.5) * 0.06; rod.z = bz + (rnd() - 0.5) * 0.05; }
      };
      rod = { x: 0, y: 0, z: bz, yaw, len: rodLen, behind: true, shaky };
      if (odd(b.L)) rod.yaw = Math.PI / 2;
      await TW(300, (k) => placeRod(-1.2 * (1 - k)), ease.outCubic);
      // 톡톡
      const taps = stuck ? 5 : 2 + Math.floor(rnd() * 2);
      let out = 0;
      for (let i = 0; i < taps; i++) {
        const target = stuck && i < 3 ? out + 0.02 : out + 0.22;
        await TW(110, (k) => placeRod(out + 0.1 * k));
        sfx.knock(0.2);
        b.out = sideSign * target;
        out = target;
        kick(0.004 + tension * 0.01);
        if (stuck && i < 3) {
          sfx.squeak();
          b.jx = (rnd() - 0.5) * 0.02;
          ui.say('😬', i === 0 ? '어라? 블록이 꽉 끼어서 안 나온다!' : '끼익… 끼익… 조금만 더…', true);
          if (i === 0) { hud.toast('🧱', '블록이 걸림'); ui.log('😬', `${nm}: 블록이 걸렸다`); }
          kick(0.012);
          sfx.creak(0.08, 0.4);
        }
        await TW(120, (k) => placeRod(out + 0.1 * (1 - k)));
        await S(stuck ? 220 : 120);
      }
      b.jx = 0;
      if (step.final) return b;
      // 쭉 밀기
      sfx.whoosh(0.08);
      const o0 = out;
      await TW(560, (k) => { out = lerp(o0, 1.9, ease.inOutCubic(k)); b.out = sideSign * out; placeRod(out); });
      // 손으로 집어서 빼기
      await TW(240, (k) => { rod.z = bz; placeRod(out - k * 1.5); });
      rod = null;
      await TW(320, (k) => { b.out = sideSign * lerp(1.9, 3.4, ease.inOutCubic(k)); });
      slow = 1;
      // 들어올려 맨 위로
      b.mode = 'move';
      const [ox, oy] = odd(b.L) ? [bx, by + sideSign * 3.4] : [bx + sideSign * 3.4, by];
      const pl = step.place;
      const [px, py, pz] = basePos(pl.L, pl.s);
      const yaw1 = odd(pl.L) ? Math.PI / 2 : 0;
      b.x = ox; b.y = oy; b.z = bz; b.yaw = yaw;
      focusZ = pz - 1;
      sfx.whoosh(0.1);
      await TW(720, (k) => {
        const e = ease.inOutCubic(k);
        b.x = lerp(ox, px, e); b.y = lerp(oy, py, e);
        b.z = lerp(bz, pz + 0.9, e) + Math.sin(k * Math.PI) * 0.8;
        b.yaw = lerp(yaw, yaw1 + (yaw1 === yaw ? Math.PI : 0), e);
      });
      await TW(260, (k) => { b.z = lerp(pz + 0.9, pz, ease.inCubic(k)); });
      b.mode = 'stand';
      b.L = pl.L; b.s = pl.s; b.out = 0;
      sfx.wood(0.3);
      kick(0.02 + tension * 0.02);
      const pp = proj(cam, px, py, pz - LH / 2);
      fx.burst(pp[0], pp[1], { count: 10, speed: 80, colors: ['rgba(240,210,170,.8)'], kind: 'dot', g: -20, life: 0.7, size: 2.5 });
      if (rnd() < 0.22) { hud.toast('✨', 'PERFECT!'); sfx.chime(); fx.burst(pp[0], pp[1] - 10, { count: 18, speed: 160, colors: ['#ffe14d', '#fff'], kind: 'star', g: 120, size: 4, life: 0.9 }); }
      zoomT = 1;
      slow = 1;
      focusZ = null;
      return b;
    }

    async function collapseTower(step, turn, b) {
      const nm = turn.player.name;
      const sideSign = camSide(step.L);
      const [bx, by, bz] = basePos(step.L, step.s);
      ui.say('😨', '…어? 탑이 이상하다…');
      sfx.creak(0.18, 1.5);
      sfx.heart(0.45);
      hud.setTension(1);
      tension = 1;
      // 남은 한쪽 블록 방향으로 기운다 (지지 없는 쪽으로)
      const remS = step.remain;
      const perp = (remS - 1); // -1 또는 1 (가운데면 0이지만 여기선 항상 양옆)
      const dir = odd(step.L) ? [-perp || 1, 0, 0] : [0, -perp || 1, 0];
      const axis = [-dir[1], dir[0], 0];
      const pivotPerp = perp * 1.0 - perp * 0.5;
      const pivot = odd(step.L) ? [pivotPerp, 0, (step.L + 1) * LH] : [0, pivotPerp, (step.L + 1) * LH];
      // 블록을 마저 빼내면서 기울기 시작
      rod = null;
      zoomT = 0.92;
      focusZ = (step.L + 1) * LH * 0.5 + 1.5;
      await rt.tween(700, (k) => { b.out = sideSign * lerp(0.6, 2.4, ease.inCubic(k)); sway.x *= 0.9; sway.y *= 0.9; });
      b.mode = 'free';
      b.x = odd(step.L) ? bx : bx + b.out; b.y = odd(step.L) ? by + b.out : by; b.z = bz;
      free.push(Object.assign(b, { hx: odd(step.L) ? BW : BL, hy: odd(step.L) ? BL : BW, hz: LH / 2, R: M3.I(), vx: odd(step.L) ? 0 : sideSign * 2, vy: odd(step.L) ? sideSign * 2 : 0, vz: 0, w: [rr(-1, 1), rr(-1, 1), 0], b }));
      topple = { axis, pivot, phi: 0, minL: step.L };
      sway.x = 0; sway.y = 0;
      ui.say('💥', '기우뚱… 와르르르르!!');
      let om = 0.15;
      let lastT = t;
      await rt.until(() => {
        const dt = t - lastT; lastT = t;
        om += 5.5 * Math.sin(topple.phi + 0.1) * dt;
        topple.phi += om * dt;
        if (rnd() < 0.1) sfx.creak(0.05, 0.2);
        return topple.phi > 0.38;
      }, 16);
      // 분해: 위쪽 블록 전부 자유 낙하
      boom(0.55);
      shake = 18;
      const Rp = M3.axis(axis[0], axis[1], axis[2], topple.phi);
      const upper = blocks.filter((x) => x.mode === 'stand' && x.L > step.L);
      for (const u of upper) {
        const box = standBox(u, null);
        const rv = [box.x - pivot[0], box.y - pivot[1], box.z - pivot[2]];
        const wv = axis.map((a) => a * om);
        const vel = [wv[1] * rv[2] - wv[2] * rv[1], wv[2] * rv[0] - wv[0] * rv[2], wv[0] * rv[1] - wv[1] * rv[0]];
        u.mode = 'free';
        free.push(Object.assign(u, {
          x: box.x, y: box.y, z: box.z, hx: box.hx, hy: box.hy, hz: box.hz, R: Rp,
          vx: vel[0] * rr(0.8, 1.3) + rr(-1, 1), vy: vel[1] * rr(0.8, 1.3) + rr(-1, 1), vz: vel[2] + rr(-0.5, 1.5),
          w: [wv[0] * rr(0.5, 1.5) + rr(-3, 3), wv[1] * rr(0.5, 1.5) + rr(-3, 3), rr(-2, 2)], b: u,
        }));
      }
      // 남은 층의 한쪽 블록도 튕겨나간다
      const rem = findBlock(step.L, remS);
      if (rem) {
        const box = standBox(rem, null);
        rem.mode = 'free';
        free.push(Object.assign(rem, { x: box.x, y: box.y, z: box.z, hx: box.hx, hy: box.hy, hz: box.hz, R: M3.I(), vx: dir[0] * 2.5, vy: dir[1] * 2.5, vz: 2, w: [axis[0] * 5, axis[1] * 5, rr(-1, 1)], b: rem }));
      }
      for (const x of blocks) if (x.mode === 'stand') x.glow = 0;
      hud.hideQueue();
      focusZ = 0.5;
      zoomT = 0.88;
      ui.say('💥', '와르르르! 탑이 무너졌다!');
      // 착지 대기
      await rt.sleep(1300);
      shake = 6;
      for (let i = 0; i < 8; i++) dust.push({ x: rr(-4, 4), y: rr(-4, 4), z: 0.2, r: rr(1, 1.8), age: 0, life: rr(1.4, 2.2) });
      await rt.sleep(700);
      fanfare();
      const c = proj(cam, 0, 0, 2);
      fx.burst(c[0], c[1] - 40, { count: 80, speed: 460, colors: ['#ffe14d', '#ff6b4d', '#3dffa8', '#29d3ff', '#ff3d8b', '#fff'], kind: 'confetti', size: 4, g: 500, life: 1.8, angle: -Math.PI / 2, spread: Math.PI * 0.9 });
      say('🏆', `${nm}이(가) 탑을 무너뜨렸다! 당첨!`, false);
      ui.log('🏆', nm, { win: true, text: '당첨' });
      await ui.banner('💥 와르르!', 1500, 'gold');
      await rt.sleep(400);
    }

    /* ---------- 진행 ---------- */
    const run = async () => {
      startBtn.hidden = true;
      ui.speedBtn.hidden = false;
      const { winner, T, turns } = planTurns(participants, { minT: 5, maxT: 9 });
      const steps = planTower(T);
      const evPool = EVENTS.slice().sort(() => rnd() - 0.5);
      const evAt = new Map();
      for (let a = 0; a < T - 1 && evPool.length; a++) if (rnd() < 0.35) evAt.set(a, evPool.pop());
      if (evAt.size < 2) for (let a = 0; a < T - 1 && evAt.size < 2 && evPool.length; a += 2) if (!evAt.has(a)) evAt.set(a, evPool.pop());

      await ui.banner('🧱 블록 타워!', 1300);
      ui.say('🧱', '블록을 하나씩 빼서 맨 위에 올려요. 무너뜨린 사람이 당첨!');
      let act = 0;
      for (let ti = 0; ti < turns.length; ti++) {
        const turn = turns[ti];
        hud.setTurn(ti + 1, turns, ti);
        tension = clamp(0.06 + 0.82 * (act / T) ** 0.85 + rr(-0.03, 0.03), 0, 0.92);
        hud.setTension(tension);
        if (tension > 0.65 && rnd() < 0.5) sfx.heart(0.25);
        await rt.sleep(350);
        if (turn.pass) {
          await runTurnTag('pass', { ui, rt, hud, ov, view, turn });
          continue;
        }
        const undo = [];
        for (const tg of turn.tags) undo.push(await runTurnTag(tg, { ui, rt, hud, ov, view, turn }));
        const step = steps[act];
        const b = await pullBlock(step, turn);
        undo.forEach((f) => f());
        if (step.final) {
          await collapseTower(step, turn, b);
          finish({ id: winner.id, name: winner.name });
          return;
        }
        ui.log('🧱', `${turn.player.name}: ${step.L + 1}층 블록 성공`);
        dimT = 0;
        act++;
        const ev = evAt.get(act - 1);
        if (ev) { await rt.sleep(200); await runEvent(ev); }
        if (act > T * 0.5 && rnd() < 0.15) await runEvent('lean');
        await rt.sleep(200);
      }
    };

    // 준비 화면
    hud.setTension(0.05);
    ui.say('🧱', `${participants.length}명이 돌아가며 블록을 뺍니다. 탑을 무너뜨린 사람이 당첨!`);
    startBtn.addEventListener('click', () => {
      unlockAudio();
      sfx.unlock();
      rt.run(run);
    });
    return () => rt.destroy();
  },
};
