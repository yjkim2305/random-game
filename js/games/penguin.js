// 펭귄 얼음깨기: 돌아가며 얼음 블록을 깨다가 펭귄을 떨어뜨린 사람이 당첨.
// 당첨자와 "몇 번째 망치질에서 떨어질지(T)"는 시작 순간 crypto 로 정한다 (turn3d.planTurns).
// 깰 블록 순서는 구조적으로 그럴듯하게 미리 계획: T-1 번째까지는 펭귄 블록이 틀(테두리)과 이어져 있고,
// T 번째 망치질에서 마지막 연결이 끊기거나 펭귄 발밑 블록이 깨진다.
// 이벤트(오로라, 눈보라, 물개, 물고기 점프...)는 연출일 뿐 결과를 바꾸지 않는다.
import { unlockAudio, fanfare, thud, boom, splash, beep } from '../fx.js';
import {
  createRuntime, setupCanvas, loop, gameShell, Particles, ease, lerp, clamp, rnd, rr, TAU, emojiAt,
} from './kit.js';
import {
  makeCam, camPrep, proj, boxFaces, polyPath, faceAt, M3, planTurns, createTurnHud, createOverlay,
  runTurnTag, sfx, outlinedText,
} from './turn3d.js';

const N = 5;
const PITCH = 1.05;
const CENTER = 12; // (2,2)
const WATER = -2.5;
const BH = 0.28; // 블록 반높이
const key = (i, j) => j * N + i;
const ij = (k) => [k % N, Math.floor(k / N)];
const cx3 = (i) => (i - 2) * PITCH;
const onEdge = (k) => { const [i, j] = ij(k); return i === 0 || j === 0 || i === N - 1 || j === N - 1; };
const nbrs = (k) => {
  const [i, j] = ij(k);
  const r = [];
  if (i > 0) r.push(k - 1);
  if (i < N - 1) r.push(k + 1);
  if (j > 0) r.push(k - N);
  if (j < N - 1) r.push(k + N);
  return r;
};

/** 틀과 이어진(고정된) 블록 집합 */
function anchored(alive) {
  const seen = new Set();
  const st = [...alive].filter(onEdge);
  st.forEach((k) => seen.add(k));
  while (st.length) {
    const k = st.pop();
    for (const n of nbrs(k)) if (alive.has(n) && !seen.has(n)) { seen.add(n); st.push(n); }
  }
  return seen;
}

/**
 * 깰 순서 계획 (연출용 무작위). actsCrack: 금만 가는 망치질 index 집합.
 * 반환 [{cell, crackOnly?, cascade:[], final?, collapse:[]}]
 */
function planIce(T, crackSet) {
  for (let attempt = 0; attempt < 400; attempt++) {
    const alive = new Set(Array.from({ length: N * N }, (_, k) => k));
    const steps = [];
    let ok = true;
    for (let a = 0; a < T; a++) {
      const last = a === T - 1;
      const prog = a / T;
      if (!last && crackSet.has(a)) {
        const c = [...alive].filter((k) => k !== CENTER);
        steps.push({ cell: c[Math.floor(rnd() * c.length)], crackOnly: true, cascade: [] });
        continue;
      }
      if (!last) {
        const cands = [];
        for (const k of alive) {
          if (k === CENTER) continue;
          const nx = new Set(alive); nx.delete(k);
          if (!anchored(nx).has(CENTER)) continue;
          const [i, j] = ij(k);
          const d = Math.abs(i - 2) + Math.abs(j - 2);
          const w = prog < 0.4 ? 1 + d * 0.4 : 1 + (4 - d) * prog * 1.2;
          cands.push([k, w]);
        }
        if (!cands.length) { ok = false; break; }
        let s = rnd() * cands.reduce((x, c) => x + c[1], 0);
        let pickK = cands[0][0];
        for (const [k, w] of cands) { s -= w; if (s <= 0) { pickK = k; break; } }
        alive.delete(pickK);
        const anc = anchored(alive);
        const cascade = [...alive].filter((k) => !anc.has(k));
        cascade.forEach((k) => alive.delete(k));
        steps.push({ cell: pickK, cascade });
      } else {
        const cands = [];
        for (const k of alive) {
          if (k === CENTER) continue;
          const nx = new Set(alive); nx.delete(k);
          if (!anchored(nx).has(CENTER)) cands.push(k);
        }
        const cell = cands.length ? cands[Math.floor(rnd() * cands.length)] : CENTER;
        alive.delete(cell);
        const anc = anchored(alive);
        const collapse = [...alive].filter((k) => !anc.has(k));
        steps.push({ cell, final: true, collapse, cascade: [] });
      }
    }
    if (ok) return steps;
  }
  // 이론상 도달하지 않음: 마지막에 발밑 블록
  return Array.from({ length: T }, (_, a) => (a === T - 1 ? { cell: CENTER, final: true, collapse: [], cascade: [] } : { cell: a % 24 >= 12 ? (a % 24) + 1 : a % 24, crackOnly: true, cascade: [] }));
}

function makeCracks(n) {
  const out = [];
  for (let c = 0; c < n; c++) {
    const pts = [[rr(0.3, 0.7), rr(0.3, 0.7)]];
    const a0 = rr(0, TAU);
    let [x, y] = pts[0];
    for (let s = 0; s < 4; s++) {
      const a = a0 + rr(-0.6, 0.6);
      x = clamp(x + Math.cos(a) * rr(0.1, 0.2), 0.03, 0.97);
      y = clamp(y + Math.sin(a) * rr(0.1, 0.2), 0.03, 0.97);
      pts.push([x, y]);
    }
    out.push(pts);
  }
  return out;
}

const EVENTS = ['aurora', 'blizzard', 'seal', 'slip', 'fish', 'dance', 'melt', 'friend', 'bear', 'gem', 'gull'];

export default {
  id: 'penguin',
  name: '펭귄 얼음깨기',
  icon: '🐧',
  description: '돌아가며 얼음을 깨요. 펭귄을 바다에 빠뜨린 사람이 당첨!',
  minPlayers: 2,

  mount(el, { participants, finish }) {
    const rt = createRuntime();
    const ui = gameShell(rt, el, {
      cls: 'gm-penguin',
      controls: '<button class="btn neon big" id="pg-start">🔨 얼음깨기 시작!</button>',
      logEmpty: '🐧 얼음깨기 기록이 여기에 쌓입니다',
    });
    const startBtn = ui.q('#pg-start');
    const hud = createTurnHud(ui, rt);
    const ov = createOverlay();
    const fx = new Particles();
    const view = setupCanvas(rt, ui.scene, ui.canvas);
    const cam = makeCam({ yaw: 0.62, pitch: 0.5, dist: 17, tz: -0.7 });
    let t = 0;
    let shake = 0;
    let camZoom = 1; let camZoomT = 1;
    let focus = { x: 0, y: 0 }; let focusT = { x: 0, y: 0 };

    /* ---------- 상태 ---------- */
    const cells = Array.from({ length: N * N }, (_, k) => {
      const [i, j] = ij(k);
      return { k, i, j, alive: true, cracks: [], crack: 0, wob: 0, wax: rr(-1, 1), way: rr(-1, 1), tint: rr(-0.04, 0.04), jitter: 0, glow: 0, melt: 0 };
    });
    const fallers = [];
    const shards = []; // 3D 조각·물방울
    const rings = []; // 물결
    const snow = Array.from({ length: 70 }, () => ({ x: rnd(), y: rnd(), s: rr(0.6, 2.2), v: rr(0.03, 0.09), ph: rr(0, TAU) }));
    const stars = Array.from({ length: 80 }, () => ({ x: rnd(), y: rnd() * 0.5, r: rr(0.4, 1.4), ph: rr(0, TAU) }));
    const floes = Array.from({ length: 7 }, (_, i) => ({ a: (i / 7) * TAU + rr(-0.3, 0.3), d: rr(7, 12), r: rr(0.7, 1.6), sp: rr(0.004, 0.012) }));
    const env = { aurora: 0.3, auroraT: 0.3, blizzard: 0, blizzT: 0, sun: 0, sunT: 0, seal: null, fish: null, bear: 0, bearT: 0, gull: null, gem: null };
    const peng = { x: 0, y: 0, z: 0, tilt: 0, squash: 1, flap: 0, flapSpd: 0, mood: 'idle', sweat: 0, look: 0, hop: 0, bubble: null, inWater: false, falling: false, rot: 0, dance: 0, holdHat: 0, eat: 0 };
    let friend = null; // 작은 펭귄 친구
    let mallet = null;
    let tension = 0;

    /* ---------- 레이아웃 ---------- */
    function fitCam() {
      const { w, h } = view;
      const mobile = w < 600;
      cam.cx = w / 2 + focus.x;
      cam.cy = h * (mobile ? 0.64 : 0.64) + focus.y;
      cam.ppu = Math.min(w / (mobile ? 9.4 : 13), h / 10.5) * camZoom;
    }

    /* ---------- 그리기: 배경 ---------- */
    function horizonY() {
      const far = 300;
      const p = proj(cam, cam.tx + cam.syw * far, cam.ty + cam.cyw * far, WATER);
      return Math.max(p[1], view.h * (view.w < 600 ? 0.3 : 0.3));
    }

    function drawSky(ctx, hy) {
      const { w, h } = view;
      const g = ctx.createLinearGradient(0, 0, 0, hy);
      g.addColorStop(0, '#060b24');
      g.addColorStop(0.55, '#14275a');
      g.addColorStop(1, '#3a6fa8');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, hy + 2);
      // 별
      for (const s of stars) {
        const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2 + s.ph));
        ctx.fillStyle = `rgba(255,255,255,${a * (1 - env.sun) * 0.9})`;
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * hy, s.r, 0, TAU);
        ctx.fill();
      }
      // 달
      const mx = w * 0.82; const my = hy * 0.28;
      const mg = ctx.createRadialGradient(mx, my, 0, mx, my, 70);
      mg.addColorStop(0, 'rgba(230,240,255,.45)');
      mg.addColorStop(1, 'rgba(230,240,255,0)');
      ctx.fillStyle = mg;
      ctx.beginPath(); ctx.arc(mx, my, 70, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f2f6ff';
      ctx.beginPath(); ctx.arc(mx, my, 16, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(180,195,230,.5)';
      ctx.beginPath(); ctx.arc(mx - 5, my - 3, 3.5, 0, TAU); ctx.arc(mx + 5, my + 5, 2.5, 0, TAU); ctx.fill();
      // 오로라
      if (env.aurora > 0.01) drawAurora(ctx, hy);
      // 해 (녹는 얼음 이벤트)
      if (env.sun > 0.01) {
        const sx = w * 0.2; const sy = hy * 0.35;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, h * 0.7);
        sg.addColorStop(0, `rgba(255,220,140,${0.75 * env.sun})`);
        sg.addColorStop(0.15, `rgba(255,170,80,${0.35 * env.sun})`);
        sg.addColorStop(1, 'rgba(255,120,40,0)');
        ctx.fillStyle = sg;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
        ctx.fillStyle = `rgba(255,245,200,${env.sun})`;
        ctx.beginPath(); ctx.arc(sx, sy, 22, 0, TAU); ctx.fill();
      }
      // 먼 빙산 실루엣
      ctx.fillStyle = '#9cc4e4';
      const base = hy;
      const hills = [[0.02, 0.06, 0.16], [0.12, 0.11, 0.3], [0.33, 0.05, 0.42], [0.55, 0.09, 0.7], [0.74, 0.04, 0.82], [0.86, 0.08, 1.02]];
      for (const [a, hh, b] of hills) {
        const x0 = a * w; const x1 = b * w;
        const g2 = ctx.createLinearGradient(0, base - hh * h, 0, base);
        g2.addColorStop(0, '#e6f4ff');
        g2.addColorStop(1, '#6f9cc8');
        ctx.fillStyle = g2;
        ctx.beginPath();
        ctx.moveTo(x0, base);
        ctx.lineTo(x0 + (x1 - x0) * 0.3, base - hh * h * 0.8);
        ctx.lineTo(x0 + (x1 - x0) * 0.45, base - hh * h);
        ctx.lineTo(x0 + (x1 - x0) * 0.7, base - hh * h * 0.6);
        ctx.lineTo(x1, base);
        ctx.fill();
      }
      // 북극곰 (멀리)
      if (env.bear > 0.01) {
        const bx = w * 0.3; const by = base - h * 0.085 * env.bear + h * 0.02;
        ctx.save();
        ctx.beginPath(); ctx.rect(0, 0, w, base - h * 0.035); ctx.clip();
        ctx.translate(bx, by); ctx.scale(1.6, 1.6); ctx.translate(-bx, -by);
        ctx.fillStyle = '#f4f8ff';
        ctx.beginPath(); ctx.ellipse(bx, by, 16, 13, 0, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(bx - 11, by - 10, 5, 0, TAU); ctx.arc(bx + 11, by - 10, 5, 0, TAU); ctx.fill();
        ctx.fillStyle = '#1b2233';
        ctx.beginPath(); ctx.arc(bx - 5, by - 2, 1.8, 0, TAU); ctx.arc(bx + 5, by - 2, 1.8, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.ellipse(bx, by + 4, 3.5, 2.5, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }

    function drawAurora(ctx, hy) {
      const { w } = view;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const bands = [['80,255,190', 0.18, 0], ['140,120,255', 0.3, 2], ['60,220,255', 0.12, 4]];
      for (const [col, yy, ph] of bands) {
        for (let x = 0; x < w; x += 6) {
          const y = hy * (yy + 0.08 * Math.sin(x * 0.006 + t * 0.6 + ph) + 0.04 * Math.sin(x * 0.017 - t * 0.9));
          const hgt = hy * (0.18 + 0.1 * Math.sin(x * 0.01 + t + ph));
          const a = env.aurora * (0.18 + 0.12 * Math.sin(x * 0.02 + t * 2 + ph));
          const g = ctx.createLinearGradient(0, y, 0, y + hgt);
          g.addColorStop(0, `rgba(${col},0)`);
          g.addColorStop(0.7, `rgba(${col},${a})`);
          g.addColorStop(1, `rgba(${col},0)`);
          ctx.fillStyle = g;
          ctx.fillRect(x, y, 7, hgt);
        }
      }
      ctx.restore();
    }

    function drawWater(ctx, hy) {
      const { w, h } = view;
      const g = ctx.createLinearGradient(0, hy, 0, h);
      g.addColorStop(0, '#2a5f8f');
      g.addColorStop(0.25, '#123a63');
      g.addColorStop(1, '#061a33');
      ctx.fillStyle = g;
      ctx.fillRect(0, hy, w, h - hy);
      if (env.aurora > 0.05) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const ag = ctx.createLinearGradient(0, hy, 0, hy + (h - hy) * 0.5);
        ag.addColorStop(0, `rgba(80,255,190,${0.22 * env.aurora})`);
        ag.addColorStop(1, 'rgba(80,255,190,0)');
        ctx.fillStyle = ag;
        ctx.fillRect(0, hy, w, (h - hy) * 0.5);
        ctx.restore();
      }
      // 달빛 반사
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 26; i++) {
        const yy = hy + (h - hy) * ((i + 0.5) / 26) ** 1.6;
        const ww = (8 + i * 4) * (0.6 + 0.4 * Math.sin(t * 2 + i * 1.7));
        const xx = w * 0.82 + Math.sin(t * 1.3 + i) * (4 + i);
        ctx.fillStyle = `rgba(200,225,255,${0.16 - i * 0.004})`;
        ctx.fillRect(xx - ww / 2, yy, ww, 1.5 + i * 0.08);
      }
      // 일렁이는 물결 하이라이트
      ctx.strokeStyle = 'rgba(150,200,255,.07)';
      ctx.lineWidth = 1;
      for (let k = 0; k < 14; k++) {
        const yy = hy + (h - hy) * ((k + (t * 0.05) % 1) / 14) ** 1.5;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 20) {
          const y = yy + Math.sin(x * 0.03 + t * 1.5 + k) * (1 + k * 0.3);
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();
      // 떠다니는 얼음 조각
      for (const f of floes) {
        const a = f.a + t * f.sp;
        const fxw = Math.cos(a) * f.d; const fyw = Math.sin(a) * f.d;
        const pts = [];
        for (let i = 0; i < 9; i++) {
          const an = (i / 9) * TAU;
          const rr2 = f.r * (0.8 + 0.2 * Math.sin(i * 2.3 + f.a * 5));
          pts.push(proj(cam, fxw + Math.cos(an) * rr2, fyw + Math.sin(an) * rr2, WATER + 0.05 + Math.sin(t + f.a) * 0.03));
        }
        if (pts.some((p) => p[2] < 2)) continue;
        polyPath(ctx, pts.map((p) => [p[0], p[1] + 3]));
        ctx.fillStyle = 'rgba(10,40,70,.5)';
        ctx.fill();
        polyPath(ctx, pts);
        const gg = ctx.createLinearGradient(0, pts[0][1] - 10, 0, pts[0][1] + 10);
        gg.addColorStop(0, '#f2fbff');
        gg.addColorStop(1, '#a9d4f0');
        ctx.fillStyle = gg;
        ctx.fill();
      }
      // 판 그림자
      const sh = [[-3.3, -3.3], [3.3, -3.3], [3.3, 3.3], [-3.3, 3.3]].map(([x, y]) => proj(cam, x + 0.9, y + 1.2, WATER));
      polyPath(ctx, sh);
      ctx.fillStyle = 'rgba(0,10,30,.35)';
      ctx.fill();
      // 물결 링
      for (const r of rings) {
        const k = r.age / r.life;
        const rad = r.r0 + (r.r1 - r.r0) * ease.outCubic(k);
        ctx.strokeStyle = `rgba(220,240,255,${(1 - k) * 0.7})`;
        ctx.lineWidth = 2 * (1 - k) + 0.5;
        ctx.beginPath();
        for (let i = 0; i <= 20; i++) {
          const an = (i / 20) * TAU;
          const p = proj(cam, r.x + Math.cos(an) * rad, r.y + Math.sin(an) * rad, WATER);
          if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
        }
        ctx.stroke();
      }
    }

    /* ---------- 그리기: 얼음/틀 ---------- */
    function iceFace(ctx, f, c, alpha = 1) {
      const lit = clamp(0.55 + f.shade * 0.5, 0.25, 1.1);
      if (f.id === 'top') {
        polyPath(ctx, f.pts);
        const g = ctx.createLinearGradient(f.pts[0][0], f.pts[0][1], f.pts[2][0], f.pts[2][1]);
        const melt = c?.melt || 0;
        g.addColorStop(0, `rgba(${236 - melt * 30},${250},255,${0.95 * alpha})`);
        g.addColorStop(0.55, `rgba(${190 + (c?.tint || 0) * 300},233,252,${0.9 * alpha})`);
        g.addColorStop(1, `rgba(140,205,240,${0.88 * alpha})`);
        ctx.fillStyle = g;
        ctx.fill();
        // 굴절 하이라이트 띠
        const band = [faceAt(f, 0.18, 0), faceAt(f, 0.42, 0), faceAt(f, 0.05, 1), faceAt(f, -0.19 + 0.2, 1)];
        ctx.save();
        polyPath(ctx, f.pts); ctx.clip();
        polyPath(ctx, band);
        ctx.fillStyle = `rgba(255,255,255,${0.28 * alpha})`;
        ctx.fill();
        const b2 = [faceAt(f, 0.55, 0), faceAt(f, 0.62, 0), faceAt(f, 0.4, 1), faceAt(f, 0.33, 1)];
        polyPath(ctx, b2);
        ctx.fillStyle = `rgba(255,255,255,${0.16 * alpha})`;
        ctx.fill();
        ctx.restore();
        // 서리 테두리
        polyPath(ctx, [faceAt(f, 0.07, 0.07), faceAt(f, 0.93, 0.07), faceAt(f, 0.93, 0.93), faceAt(f, 0.07, 0.93)]);
        ctx.strokeStyle = `rgba(255,255,255,${0.45 * alpha})`;
        ctx.lineWidth = 1;
        ctx.stroke();
        polyPath(ctx, f.pts);
        ctx.strokeStyle = `rgba(255,255,255,${0.85 * alpha})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        // 금
        if (c && c.cracks.length) {
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          for (const cr of c.cracks) {
            ctx.beginPath();
            cr.forEach(([u, v], i) => { const p = faceAt(f, u, v); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
            ctx.strokeStyle = `rgba(40,110,170,${0.55 * alpha})`;
            ctx.lineWidth = 2.6;
            ctx.stroke();
            ctx.strokeStyle = `rgba(255,255,255,${0.95 * alpha})`;
            ctx.lineWidth = 1.1;
            ctx.stroke();
          }
          ctx.restore();
        }
        if (c && c.glow > 0.01) {
          polyPath(ctx, f.pts);
          ctx.fillStyle = `rgba(255,255,255,${c.glow * 0.6})`;
          ctx.fill();
        }
      } else {
        polyPath(ctx, f.pts);
        const top = faceAt(f, 0.5, 1); const bot = faceAt(f, 0.5, 0);
        const g = ctx.createLinearGradient(top[0], top[1], bot[0], bot[1]);
        g.addColorStop(0, `rgba(${170 * lit},${230 * lit},255,${0.88 * alpha})`);
        g.addColorStop(0.35, `rgba(${80 * lit},${170 * lit},${230 * lit},${0.8 * alpha})`);
        g.addColorStop(1, `rgba(${30 * lit},${90 * lit},${160 * lit},${0.85 * alpha})`);
        ctx.fillStyle = g;
        ctx.fill();
        // 위 테두리 반사광
        const a = faceAt(f, 0.03, 0.9); const b = faceAt(f, 0.97, 0.9);
        ctx.strokeStyle = `rgba(255,255,255,${0.55 * alpha})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        // 내부 기포
        ctx.fillStyle = `rgba(255,255,255,${0.35 * alpha})`;
        const p1 = faceAt(f, 0.3, 0.45); const p2 = faceAt(f, 0.7, 0.3);
        ctx.beginPath(); ctx.arc(p1[0], p1[1], 1.3, 0, TAU); ctx.arc(p2[0], p2[1], 0.9, 0, TAU); ctx.fill();
        polyPath(ctx, f.pts);
        ctx.strokeStyle = `rgba(220,245,255,${0.35 * alpha})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    function frameFace(ctx, f) {
      const lit = clamp(0.5 + f.shade * 0.55, 0.2, 1.1);
      polyPath(ctx, f.pts);
      if (f.id === 'top') {
        // 눈 덮인 윗면
        const g = ctx.createLinearGradient(f.pts[0][0], f.pts[0][1], f.pts[2][0], f.pts[2][1]);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(1, '#d7e8f7');
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(160,190,220,.6)';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        // 나무 옆면 (진한 남색 페인트 + 나뭇결)
        const top = faceAt(f, 0.5, 1); const bot = faceAt(f, 0.5, 0);
        const g = ctx.createLinearGradient(top[0], top[1], bot[0], bot[1]);
        g.addColorStop(0, `rgb(${70 * lit},${110 * lit},${170 * lit})`);
        g.addColorStop(1, `rgb(${30 * lit},${50 * lit},${95 * lit})`);
        ctx.fillStyle = g;
        ctx.fill();
        // 눈 처마
        const a = faceAt(f, 0, 1); const b = faceAt(f, 1, 1);
        const a2 = faceAt(f, 0, 0.78); const b2 = faceAt(f, 1, 0.78);
        ctx.fillStyle = '#f4f9ff';
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
        ctx.lineTo(b2[0], b2[1]);
        for (let i = 6; i >= 0; i--) {
          const p = faceAt(f, i / 6, 0.78 - (i % 2) * 0.12);
          ctx.lineTo(p[0], p[1]);
        }
        ctx.lineTo(a2[0], a2[1]);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.12)';
        ctx.lineWidth = 1;
        for (const v of [0.3, 0.5]) {
          const p = faceAt(f, 0, v); const q = faceAt(f, 1, v);
          ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
        }
      }
    }

    // 틀: 칸 단위 조각으로 나눠 정렬 오류를 줄인다
    const RAIL_W = 0.55;
    const RAIL_IN = 2.5 * PITCH + 0.02;
    const frameBoxes = [];
    (() => {
      const zc = -0.24; const hz = 0.36;
      const mid = RAIL_IN + RAIL_W / 2;
      for (let i = -1; i <= N; i++) {
        const along = i === -1 ? -(RAIL_IN + RAIL_W / 2) : i === N ? RAIL_IN + RAIL_W / 2 : cx3(i);
        const half = i === -1 || i === N ? RAIL_W / 2 : PITCH / 2;
        frameBoxes.push({ x: along, y: -mid, z: zc, hx: half, hy: RAIL_W / 2, hz });
        frameBoxes.push({ x: along, y: mid, z: zc, hx: half, hy: RAIL_W / 2, hz });
        if (i >= 0 && i < N) {
          frameBoxes.push({ x: -mid, y: along, z: zc, hx: RAIL_W / 2, hy: half, hz });
          frameBoxes.push({ x: mid, y: along, z: zc, hx: RAIL_W / 2, hy: half, hz });
        }
      }
    })();
    const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ({ x: a * (RAIL_IN + RAIL_W / 2), y: b * (RAIL_IN + RAIL_W / 2), z: (WATER - 0.6) / 2 - 0.1, hx: 0.22, hy: 0.22, hz: (-0.6 - WATER) / 2 + 0.2 }));

    function cellBox(c) {
      const b = { x: cx3(c.i), y: cx3(c.j), z: -BH, hx: 0.5, hy: 0.5, hz: BH };
      const wobA = c.wob > 0.002 ? Math.sin(t * 34 + c.k) * c.wob * 0.08 : 0;
      const jit = c.jitter > 0.002 ? (rnd() - 0.5) * c.jitter * 0.06 : 0;
      if (wobA || jit) {
        b.R = M3.axis(c.wax, c.way, 0, wobA + jit);
        b.z += jit * 0.5;
      }
      return b;
    }

    /* ---------- 펭귄 ---------- */
    function drawPenguin(ctx, sx, sy, H, p, small = false) {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(p.tilt + (p.rot || 0));
      const sq = p.squash;
      ctx.scale(1 / Math.sqrt(sq), sq);
      const fl = p.flap;
      // 그림자
      if (!p.inWater && !p.falling) {
        ctx.fillStyle = 'rgba(20,60,110,.28)';
        ctx.beginPath(); ctx.ellipse(0, 0, H * 0.36, H * 0.1, 0, 0, TAU); ctx.fill();
      }
      const lift = -p.hop * H * 0.25;
      ctx.translate(0, lift);
      // 발
      ctx.fillStyle = '#ff9a1f';
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.ellipse(s * H * 0.13, -H * 0.02, H * 0.12, H * 0.055, s * 0.15, 0, TAU); ctx.fill();
      }
      // 날개 (뒤)
      const body = (cx, cy, rx, ry) => { ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU); };
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.translate(s * H * 0.27, -H * 0.55);
        ctx.rotate(s * (0.25 + fl));
        const wg = ctx.createLinearGradient(0, 0, s * H * 0.1, H * 0.35);
        wg.addColorStop(0, '#2a3553');
        wg.addColorStop(1, '#0d1220');
        ctx.fillStyle = wg;
        ctx.beginPath(); ctx.ellipse(s * H * 0.03, H * 0.17, H * 0.07, H * 0.2, s * -0.15, 0, TAU); ctx.fill();
        ctx.restore();
      }
      // 몸통
      const bg = ctx.createRadialGradient(-H * 0.12, -H * 0.7, H * 0.05, 0, -H * 0.45, H * 0.55);
      bg.addColorStop(0, '#4a5a80');
      bg.addColorStop(0.45, '#1a2238');
      bg.addColorStop(1, '#070a14');
      ctx.fillStyle = bg;
      body(0, -H * 0.45, H * 0.31, H * 0.45);
      ctx.fill();
      // 림 라이트
      ctx.save();
      body(0, -H * 0.45, H * 0.31, H * 0.45);
      ctx.clip();
      ctx.strokeStyle = 'rgba(140,210,255,.55)';
      ctx.lineWidth = H * 0.04;
      ctx.beginPath(); ctx.ellipse(-H * 0.02, -H * 0.45, H * 0.31, H * 0.45, 0, -1.2, 0.9); ctx.stroke();
      ctx.restore();
      // 배
      const bel = ctx.createLinearGradient(0, -H * 0.7, 0, -H * 0.02);
      bel.addColorStop(0, '#ffffff');
      bel.addColorStop(1, '#cfdeef');
      ctx.fillStyle = bel;
      body(0, -H * 0.33, H * 0.22, H * 0.31);
      ctx.fill();
      // 얼굴 흰 부분
      ctx.beginPath();
      ctx.ellipse(-H * 0.085, -H * 0.66, H * 0.12, H * 0.13, 0, 0, TAU);
      ctx.ellipse(H * 0.085, -H * 0.66, H * 0.12, H * 0.13, 0, 0, TAU);
      ctx.fill();
      // 목도리
      const scarfY = -H * 0.5;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#ff4d63';
      ctx.lineWidth = H * 0.09;
      ctx.beginPath(); ctx.ellipse(0, scarfY, H * 0.27, H * 0.07, 0, 0.15, Math.PI - 0.15); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.85)';
      ctx.lineWidth = H * 0.02;
      for (const a of [0.6, 1.3, 2.0, 2.7]) {
        const x = Math.cos(a) * H * 0.27; const y = scarfY + Math.sin(a) * H * 0.07;
        ctx.beginPath(); ctx.moveTo(x - H * 0.01, y - H * 0.035); ctx.lineTo(x + H * 0.01, y + H * 0.035); ctx.stroke();
      }
      // 목도리 꼬리 (펄럭)
      const wv = Math.sin(t * 9) * 0.2 + env.blizzard * 0.6;
      ctx.fillStyle = '#ff4d63';
      ctx.beginPath();
      ctx.moveTo(H * 0.16, scarfY + H * 0.03);
      ctx.quadraticCurveTo(H * (0.3 + wv * 0.3), scarfY + H * 0.15, H * (0.24 + wv * 0.5), scarfY + H * 0.27);
      ctx.lineTo(H * (0.15 + wv * 0.45), scarfY + H * 0.25);
      ctx.quadraticCurveTo(H * 0.17, scarfY + H * 0.14, H * 0.08, scarfY + H * 0.05);
      ctx.fill();
      ctx.restore();
      // 눈
      const mood = p.mood;
      const ex = H * 0.085; const ey = -H * 0.68 + (p.look ? 0 : 0);
      const lookX = p.look * H * 0.02;
      if (mood === 'dizzy') {
        ctx.strokeStyle = '#141826';
        ctx.lineWidth = H * 0.022;
        for (const s of [-1, 1]) {
          ctx.beginPath();
          for (let a = 0; a < 9; a += 0.3) {
            const r = a * H * 0.0055;
            const x = s * ex + Math.cos(a + t * 8) * r; const y = ey + Math.sin(a + t * 8) * r;
            if (a === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      } else if (mood === 'happy') {
        ctx.strokeStyle = '#141826';
        ctx.lineWidth = H * 0.028;
        ctx.lineCap = 'round';
        for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * ex, ey + H * 0.015, H * 0.035, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
      } else if (mood === 'shock' || mood === 'fall') {
        for (const s of [-1, 1]) {
          ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.arc(s * ex, ey, H * 0.06, 0, TAU); ctx.fill();
          ctx.strokeStyle = '#141826'; ctx.lineWidth = H * 0.01; ctx.stroke();
          ctx.fillStyle = '#141826';
          ctx.beginPath(); ctx.arc(s * ex + lookX, ey + H * 0.01, H * 0.018, 0, TAU); ctx.fill();
        }
      } else if (mood === 'squint') {
        ctx.strokeStyle = '#141826';
        ctx.lineWidth = H * 0.026;
        ctx.lineCap = 'round';
        for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * ex - H * 0.035, ey - s * 0.0); ctx.lineTo(s * ex + H * 0.035, ey + H * 0.012); ctx.stroke(); }
      } else {
        const blink = (t % 3.3) < 0.12;
        for (const s of [-1, 1]) {
          ctx.fillStyle = '#141826';
          ctx.beginPath(); ctx.ellipse(s * ex + lookX, ey, H * 0.04, blink ? H * 0.006 : H * (mood === 'worried' ? 0.045 : 0.05), 0, 0, TAU); ctx.fill();
          if (!blink) {
            ctx.fillStyle = '#fff';
            ctx.beginPath(); ctx.arc(s * ex + lookX - H * 0.012, ey - H * 0.018, H * 0.014, 0, TAU); ctx.fill();
          }
        }
        if (mood === 'worried') {
          ctx.strokeStyle = '#141826';
          ctx.lineWidth = H * 0.016;
          for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * ex - s * H * 0.04, ey - H * 0.09); ctx.lineTo(s * ex + s * H * 0.03, ey - H * 0.065); ctx.stroke(); }
        }
      }
      // 볼터치
      ctx.fillStyle = 'rgba(255,120,150,.5)';
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * H * 0.15, -H * 0.6, H * 0.04, H * 0.022, 0, 0, TAU); ctx.fill(); }
      // 부리
      const open = mood === 'shock' || mood === 'fall' || p.eat > 0 ? 1 : 0;
      const bk = ctx.createLinearGradient(0, -H * 0.66, 0, -H * 0.56);
      bk.addColorStop(0, '#ffc23d');
      bk.addColorStop(1, '#ff8a1a');
      ctx.fillStyle = bk;
      ctx.beginPath();
      ctx.moveTo(-H * 0.05, -H * 0.635);
      ctx.quadraticCurveTo(0, -H * 0.665, H * 0.05, -H * 0.635);
      ctx.quadraticCurveTo(H * 0.01, -H * (0.59 - open * 0.0), 0, -H * 0.585);
      ctx.quadraticCurveTo(-H * 0.01, -H * 0.59, -H * 0.05, -H * 0.635);
      ctx.fill();
      if (open) {
        ctx.fillStyle = '#ff8a1a';
        ctx.beginPath(); ctx.ellipse(0, -H * 0.56, H * 0.035, H * 0.02, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#7a1a1a';
        ctx.beginPath(); ctx.ellipse(0, -H * 0.575, H * 0.025, H * 0.012, 0, 0, TAU); ctx.fill();
      }
      // 털모자
      if (!small) {
        const hatT = p.holdHat;
        ctx.save();
        ctx.translate(0, -H * 0.84 - hatT * H * 0.05);
        ctx.rotate(Math.sin(t * 2) * 0.05 + env.blizzard * 0.25);
        const hg = ctx.createLinearGradient(0, -H * 0.15, 0, H * 0.05);
        hg.addColorStop(0, '#5fe0d0');
        hg.addColorStop(1, '#1f9e9a');
        ctx.fillStyle = hg;
        ctx.beginPath(); ctx.ellipse(0, 0, H * 0.2, H * 0.14, 0, Math.PI, 0); ctx.fill();
        ctx.fillStyle = '#e9fffb';
        ctx.beginPath(); ctx.roundRect(-H * 0.21, -H * 0.02, H * 0.42, H * 0.06, H * 0.03); ctx.fill();
        ctx.beginPath(); ctx.arc(0, -H * 0.15, H * 0.055, 0, TAU); ctx.fill();
        ctx.restore();
      } else {
        // 친구: 빨간 귀마개
        ctx.fillStyle = '#ff6b8a';
        for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * H * 0.27, -H * 0.7, H * 0.06, 0, TAU); ctx.fill(); }
        ctx.strokeStyle = '#ff6b8a'; ctx.lineWidth = H * 0.025;
        ctx.beginPath(); ctx.arc(0, -H * 0.72, H * 0.27, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      }
      // 땀
      if (p.sweat > 0.05) {
        const n = p.sweat > 0.6 ? 3 : p.sweat > 0.3 ? 2 : 1;
        for (let i = 0; i < n; i++) {
          const ph = (t * 1.3 + i * 0.37) % 1;
          const x = (i % 2 ? -1 : 1) * H * (0.3 + i * 0.03);
          const y = -H * 0.8 + ph * H * 0.25;
          ctx.globalAlpha = (1 - ph) * Math.min(1, p.sweat * 2);
          ctx.fillStyle = '#9fe2ff';
          ctx.beginPath();
          ctx.moveTo(x, y - H * 0.06);
          ctx.quadraticCurveTo(x + H * 0.035, y, x, y + H * 0.02);
          ctx.quadraticCurveTo(x - H * 0.035, y, x, y - H * 0.06);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
      ctx.restore();
      if (p.bubble && !small) {
        const b = p.bubble;
        const a = Math.min(1, b.age * 5, (b.life - b.age) * 4);
        if (a > 0) {
          const bx = sx + H * 0.45; const by = sy - H * 1.25 - Math.sin(t * 4) * 2;
          ctx.save();
          ctx.globalAlpha = a;
          ctx.fillStyle = 'rgba(255,255,255,.95)';
          ctx.beginPath(); ctx.roundRect(bx - H * 0.2, by - H * 0.18, H * 0.4, H * 0.32, H * 0.12); ctx.fill();
          ctx.beginPath(); ctx.moveTo(bx - H * 0.12, by + H * 0.12); ctx.lineTo(bx - H * 0.2, by + H * 0.24); ctx.lineTo(bx - H * 0.02, by + H * 0.13); ctx.fill();
          ctx.restore();
          emojiAt(ctx, b.text, bx, by - H * 0.02, H * 0.22, a);
        }
      }
    }

    function drawSeal(ctx) {
      const s = env.seal;
      if (!s) return;
      const p = proj(cam, s.x, s.y, WATER);
      const H = p[3] * 1.7;
      const up = s.up;
      if (up <= 0.01) return;
      ctx.save();
      ctx.beginPath(); ctx.rect(p[0] - H * 2, p[1] - H * 3, H * 4, H * 3 + H * 0.05); ctx.clip();
      ctx.translate(p[0], p[1] + (1 - up) * H * 1.2);
      const g = ctx.createRadialGradient(-H * 0.15, -H * 0.8, H * 0.05, 0, -H * 0.5, H * 0.8);
      g.addColorStop(0, '#c8d2de');
      g.addColorStop(1, '#5d6b7d');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(0, -H * 0.35, H * 0.32, H * 0.55, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(0, -H * 0.85, H * 0.27, 0, TAU); ctx.fill();
      // 박수 지느러미
      const clap = Math.abs(Math.sin(t * 12)) * s.clap;
      ctx.fillStyle = '#56637a';
      for (const sd of [-1, 1]) {
        ctx.save();
        ctx.translate(sd * H * 0.26, -H * 0.45);
        ctx.rotate(sd * (0.9 - clap * 0.8));
        ctx.beginPath(); ctx.ellipse(0, -H * 0.15, H * 0.07, H * 0.2, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#10141c';
      ctx.beginPath(); ctx.arc(-H * 0.1, -H * 0.9, H * 0.045, 0, TAU); ctx.arc(H * 0.1, -H * 0.9, H * 0.045, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(-H * 0.11, -H * 0.92, H * 0.015, 0, TAU); ctx.arc(H * 0.09, -H * 0.92, H * 0.015, 0, TAU); ctx.fill();
      ctx.fillStyle = '#2a2f3a';
      ctx.beginPath(); ctx.ellipse(0, -H * 0.8, H * 0.05, H * 0.035, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(30,30,40,.6)'; ctx.lineWidth = 1;
      for (const sd of [-1, 1]) for (const k of [-1, 0, 1]) {
        ctx.beginPath(); ctx.moveTo(sd * H * 0.07, -H * 0.78); ctx.lineTo(sd * H * 0.25, -H * 0.8 + k * H * 0.05); ctx.stroke();
      }
      ctx.restore();
    }

    function drawFish(ctx, f) {
      const p = proj(cam, f.x, f.y, f.z);
      const L = p[3] * 0.35;
      ctx.save();
      ctx.translate(p[0], p[1]);
      ctx.rotate(f.ang);
      const g = ctx.createLinearGradient(0, -L * 0.4, 0, L * 0.4);
      g.addColorStop(0, '#9ad7ff');
      g.addColorStop(0.5, '#e8f6ff');
      g.addColorStop(1, '#5aa6e0');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(0, 0, L, L * 0.38, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffb02e';
      ctx.beginPath(); ctx.moveTo(-L * 0.85, 0); ctx.lineTo(-L * 1.45, -L * 0.42); ctx.lineTo(-L * 1.45, L * 0.42); ctx.fill();
      ctx.fillStyle = '#10141c';
      ctx.beginPath(); ctx.arc(L * 0.55, -L * 0.08, L * 0.09, 0, TAU); ctx.fill();
      ctx.restore();
    }

    function drawGull(ctx) {
      const g = env.gull;
      if (!g) return;
      const { w, h } = view;
      const x = lerp(-60, w + 60, g.k);
      const y = h * 0.2 + Math.sin(g.k * 8) * 10;
      const fl = Math.sin(t * 14) * 0.6;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1.8, 1.8);
      ctx.strokeStyle = '#f4f7fb';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-22, -fl * 10);
      ctx.quadraticCurveTo(-10, -12 - fl * 6, 0, 0);
      ctx.quadraticCurveTo(10, -12 - fl * 6, 22, -fl * 10);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.ellipse(0, 1, 7, 4, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffb02e';
      ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(12, 1); ctx.lineTo(6, 3); ctx.fill();
      ctx.restore();
    }

    function drawMallet(ctx) {
      if (!mallet) return;
      const p = proj(cam, mallet.x, mallet.y, mallet.z);
      const s = p[3];
      const pivot = [p[0] + s * 1.35, p[1] - s * 1.9];
      const vx = p[0] - pivot[0]; const vy = p[1] - pivot[1];
      const ang = mallet.ang;
      const ca = Math.cos(ang); const sa = Math.sin(ang);
      const hx = pivot[0] + vx * ca - vy * sa; const hy = pivot[1] + vx * sa + vy * ca;
      const dir = Math.atan2(hy - pivot[1], hx - pivot[0]);
      ctx.save();
      ctx.globalAlpha = mallet.alpha;
      // 손잡이
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#5a3418';
      ctx.lineWidth = s * 0.16;
      ctx.beginPath(); ctx.moveTo(pivot[0], pivot[1]); ctx.lineTo(hx, hy); ctx.stroke();
      ctx.strokeStyle = '#c98a4b';
      ctx.lineWidth = s * 0.1;
      ctx.beginPath(); ctx.moveTo(pivot[0], pivot[1]); ctx.lineTo(hx, hy); ctx.stroke();
      // 손잡이 그립
      ctx.strokeStyle = '#ff4d63';
      ctx.lineWidth = s * 0.19;
      ctx.beginPath(); ctx.moveTo(pivot[0], pivot[1]); ctx.lineTo(lerp(pivot[0], hx, 0.25), lerp(pivot[1], hy, 0.25)); ctx.stroke();
      // 머리
      ctx.translate(hx, hy);
      ctx.rotate(dir + Math.PI / 2);
      const W = s * 0.95; const Hh = s * 0.5;
      const g = ctx.createLinearGradient(-W / 2, 0, W / 2, 0);
      g.addColorStop(0, '#2b7fd0');
      g.addColorStop(0.35, '#8fd3ff');
      g.addColorStop(0.6, '#4aa6ec');
      g.addColorStop(1, '#1d5ea8');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.roundRect(-W / 2, -Hh / 2, W, Hh, Hh * 0.35); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-W * 0.18, -Hh / 2, W * 0.08, Hh);
      ctx.fillRect(W * 0.1, -Hh / 2, W * 0.08, Hh);
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.beginPath(); ctx.roundRect(-W * 0.45, -Hh * 0.38, W * 0.9, Hh * 0.18, Hh * 0.09); ctx.fill();
      ctx.strokeStyle = 'rgba(10,40,90,.6)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(-W / 2, -Hh / 2, W, Hh, Hh * 0.35); ctx.stroke();
      ctx.restore();
      // 휘두름 궤적
      if (mallet.trail > 0.05) {
        ctx.save();
        ctx.globalAlpha = mallet.trail * 0.5;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = s * 0.25;
        ctx.lineCap = 'round';
        const L = Math.hypot(vx, vy);
        const a0 = Math.atan2(vy, vx);
        ctx.beginPath(); ctx.arc(pivot[0], pivot[1], L, a0 + ang - 0.5, a0 + ang); ctx.stroke();
        ctx.restore();
      }
    }

    function drawShards(ctx) {
      for (const s of shards) {
        const p = proj(cam, s.x, s.y, s.z);
        const a = Math.min(1, (s.life - s.age) * 3);
        const sz = s.size * p[3];
        if (s.kind === 'drop') {
          ctx.fillStyle = `rgba(210,240,255,${0.85 * a})`;
          ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(0.8, sz), 0, TAU); ctx.fill();
          continue;
        }
        if (s.kind === 'snow') {
          ctx.fillStyle = `rgba(255,255,255,${0.9 * a})`;
          ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(1, sz), 0, TAU); ctx.fill();
          continue;
        }
        ctx.save();
        ctx.translate(p[0], p[1]);
        ctx.rotate(s.rot);
        ctx.scale(1, 0.5 + 0.5 * Math.abs(Math.cos(s.rot * 1.3)));
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.moveTo(s.shape[0] * sz, s.shape[1] * sz);
        ctx.lineTo(s.shape[2] * sz, s.shape[3] * sz);
        ctx.lineTo(s.shape[4] * sz, s.shape[5] * sz);
        ctx.closePath();
        const g = ctx.createLinearGradient(-sz, -sz, sz, sz);
        g.addColorStop(0, 'rgba(255,255,255,.95)');
        g.addColorStop(1, 'rgba(120,200,245,.8)');
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.9)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.restore();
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
      env.aurora += (env.auroraT - env.aurora) * k * 0.5;
      env.blizzard += (env.blizzT - env.blizzard) * k;
      env.sun += (env.sunT - env.sun) * k * 0.7;
      env.bear += (env.bearT - env.bear) * k;
      camZoom += (camZoomT - camZoom) * k;
      focus.x += (focusT.x - focus.x) * k;
      focus.y += (focusT.y - focus.y) * k;
      shake *= Math.exp(-dt * 6);
      for (const c of cells) {
        c.wob *= Math.exp(-dt * 2.2);
        c.glow *= Math.exp(-dt * 5);
      }
      peng.flap += ((Math.sin(t * (peng.flapSpd || 0.0001) * 1) * (peng.flapSpd ? 0.8 : 0)) - peng.flap) * Math.min(1, dt * 12);
      if (peng.bubble) { peng.bubble.age += dt; if (peng.bubble.age > peng.bubble.life) peng.bubble = null; }
      if (peng.eat > 0) peng.eat -= dt;
      // 낙하물
      for (let i = fallers.length - 1; i >= 0; i--) {
        const f = fallers[i];
        if (f.delay > 0) { f.delay -= dt; continue; }
        f.age += dt;
        if (!f.inWater) {
          f.vz -= 14 * dt;
          f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
          const wl = Math.hypot(...f.w);
          if (wl > 0) f.R = M3.mul(M3.axis(f.w[0], f.w[1], f.w[2], wl * dt), f.R);
          if (f.z < WATER + 0.15) {
            f.inWater = true;
            f.wt = 0;
            splashAt(f.x, f.y, f.big ? 1.6 : 1);
          }
        } else {
          f.wt += dt;
          f.z = WATER - 0.05 + Math.sin(f.wt * 3 + i) * 0.04 - Math.min(0.15, f.wt * 0.05);
          f.x += f.vx * dt * 0.15; f.y += f.vy * dt * 0.15;
          f.alpha = Math.max(0, 1 - Math.max(0, f.wt - 2.5) / 2);
          if (f.alpha <= 0) fallers.splice(i, 1);
        }
      }
      for (let i = shards.length - 1; i >= 0; i--) {
        const s = shards[i];
        s.age += dt;
        s.vz -= (s.g ?? 14) * dt;
        s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
        s.rot += s.vr * dt;
        if (s.z < WATER) {
          if (s.kind === 'shard' && rnd() < 0.35) rings.push({ x: s.x, y: s.y, r0: 0.05, r1: 0.4, age: 0, life: 0.8 });
          shards.splice(i, 1);
          continue;
        }
        if (s.age > s.life) shards.splice(i, 1);
      }
      for (let i = rings.length - 1; i >= 0; i--) { rings[i].age += dt; if (rings[i].age > rings[i].life) rings.splice(i, 1); }
      if (env.seal) env.seal.t += dt;
      if (env.fish) env.fish.t += dt;
      if (env.gull) { env.gull.k += dt * 0.28; if (env.gull.k > 1) env.gull = null; }
      // 주변 물결 (다리)
      if (rnd() < dt * 1.5) { const l = legs[Math.floor(rnd() * 4)]; rings.push({ x: l.x, y: l.y, r0: 0.25, r1: 0.9, age: 0, life: 2 }); }

      // 카메라
      cam.yaw = 0.62 + Math.sin(t * 0.13) * 0.1;
      fitCam();
      camPrep(cam);
      ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      const sx0 = (rnd() - 0.5) * shake; const sy0 = (rnd() - 0.5) * shake;
      ctx.save();
      ctx.translate(sx0, sy0);
      const hy = horizonY();
      drawSky(ctx, hy);
      drawWater(ctx, hy);
      drawGull(ctx);

      // 판 아래 물체 (다리, 물속 조각, 아래로 떨어진 낙하물)
      const below = [];
      const above = [];
      for (const l of legs) below.push({ b: l, kind: 'leg' });
      for (const f of fallers) {
        if (f.delay > 0) continue;
        (f.z + f.hz < -0.65 ? below : above).push({ b: f, kind: 'fall', f });
      }
      for (const fb of frameBoxes) above.push({ b: fb, kind: 'frame' });
      for (const c of cells) if (c.alive) above.push({ b: cellBox(c), kind: 'cell', c });
      const sortDraw = (list) => {
        for (const it of list) it.d = proj(cam, it.b.x, it.b.y, it.b.z)[2];
        list.sort((a, b) => b.d - a.d);
        for (const it of list) {
          const faces = boxFaces(cam, it.b);
          for (const f of faces) {
            if (it.kind === 'frame' || it.kind === 'leg') frameFace(ctx, f);
            else iceFace(ctx, f, it.c || it.f, it.f ? (it.f.alpha ?? 1) : 1);
          }
        }
      };
      sortDraw(below);
      if (peng.falling && peng.z < -0.3) drawPengAt(ctx);
      if (env.fish && env.fish.z < -0.6) drawFish(ctx, env.fish);
      sortDraw(above);
      if (friend) {
        const p = proj(cam, friend.x, friend.y, 0.12);
        drawPenguin(ctx, p[0], p[1], p[3] * 0.85, friend, true);
      }
      drawSeal(ctx);
      if (!(peng.falling && peng.z < -0.3) && !peng.hidden) drawPengAt(ctx);
      if (env.fish && env.fish.z >= -0.6) drawFish(ctx, env.fish);
      drawShards(ctx);
      if (env.gem) {
        const p = proj(cam, env.gem.x, env.gem.y, env.gem.z);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], p[3] * 0.9);
        g.addColorStop(0, 'rgba(255,120,220,.8)');
        g.addColorStop(1, 'rgba(255,120,220,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p[0], p[1], p[3] * 0.9, 0, TAU); ctx.fill();
        ctx.restore();
        emojiAt(ctx, '💎', p[0], p[1], p[3] * 0.55, env.gem.a, Math.sin(t * 3) * 0.2);
      }
      drawMallet(ctx);
      fx.draw(ctx);
      ctx.restore();

      // 화면 효과: 눈
      const sn = 0.35 + env.blizzard * 2.2;
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      for (const s of snow) {
        s.y += s.v * dt * (1 + env.blizzard * 4);
        s.x += (Math.sin(t + s.ph) * 0.01 + env.blizzard * 0.25) * dt * (1 + s.s);
        if (s.y > 1) { s.y = -0.02; s.x = rnd(); }
        if (s.x > 1) s.x -= 1;
        const x = s.x * w; const y = s.y * h;
        ctx.globalAlpha = Math.min(1, sn) * 0.7;
        if (env.blizzard > 0.2) {
          ctx.strokeStyle = 'rgba(255,255,255,.7)';
          ctx.lineWidth = s.s * 0.8;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 18 * env.blizzard, y - 5 * env.blizzard); ctx.stroke();
        } else {
          ctx.beginPath(); ctx.arc(x, y, s.s, 0, TAU); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      if (env.blizzard > 0.01) {
        ctx.fillStyle = `rgba(220,235,255,${env.blizzard * 0.25})`;
        ctx.fillRect(0, 0, w, h);
      }
      ov.draw(ctx, w, h, t);
      // 비네트
      const vg = ctx.createRadialGradient(w / 2, h * 0.55, Math.min(w, h) * 0.35, w / 2, h * 0.55, Math.max(w, h) * 0.8);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, `rgba(0,5,20,${0.45 + tension * 0.2})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, w, h);
    });

    function pengWorld() {
      if (peng.attach) {
        const f = peng.attach;
        return [f.x + peng.x, f.y + peng.y, f.z + f.hz];
      }
      return [peng.x, peng.y, peng.z];
    }
    function drawPengAt(ctx) {
      const [x, y, z] = pengWorld();
      const p = proj(cam, x, y, z);
      if (peng.inWater) {
        const wl = proj(cam, x, y, WATER)[1];
        ctx.save();
        ctx.beginPath(); ctx.rect(0, 0, view.w, wl + p[3] * 0.05); ctx.clip();
        drawPenguin(ctx, p[0], p[1], p[3] * 1.55, peng);
        ctx.restore();
        // 튜브
        ctx.save();
        ctx.translate(p[0], wl);
        ctx.lineWidth = p[3] * 0.18;
        ctx.strokeStyle = '#ff5a6e';
        ctx.beginPath(); ctx.ellipse(0, 0, p[3] * 0.5, p[3] * 0.16, 0, 0, Math.PI); ctx.stroke();
        ctx.strokeStyle = '#fff';
        ctx.setLineDash([p[3] * 0.25, p[3] * 0.25]);
        ctx.beginPath(); ctx.ellipse(0, 0, p[3] * 0.5, p[3] * 0.16, 0, 0, Math.PI); ctx.stroke();
        ctx.restore();
        return;
      }
      drawPenguin(ctx, p[0], p[1], p[3] * 1.55, peng);
    }

    /* ---------- 효과 ---------- */
    function splashAt(x, y, big = 1) {
      splash(0.25 * big);
      for (let i = 0; i < 14 * big; i++) {
        const a = rnd() * TAU; const sp = rr(0.5, 2.2) * big;
        shards.push({ kind: 'drop', x, y, z: WATER + 0.05, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rr(3, 7) * Math.sqrt(big), size: rr(0.03, 0.07), age: 0, life: 1.5, rot: 0, vr: 0 });
      }
      rings.push({ x, y, r0: 0.2, r1: 1.4 * big, age: 0, life: 1.4 });
      rings.push({ x, y, r0: 0.1, r1: 0.8 * big, age: 0, life: 1 });
    }

    function shatterCell(c, power = 1) {
      c.alive = false;
      const x = cx3(c.i); const y = cx3(c.j);
      sfx.shatter(0.3);
      for (let i = 0; i < 16 * power; i++) {
        const a = rnd() * TAU;
        const sp = rr(0.3, 2) * power;
        shards.push({
          kind: 'shard', x: x + rr(-0.4, 0.4), y: y + rr(-0.4, 0.4), z: rr(-0.5, 0),
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: rr(0.5, 4), size: rr(0.1, 0.24), age: 0, life: 3,
          rot: rr(0, TAU), vr: rr(-10, 10), shape: [rr(-1, 0), rr(-1, -0.3), rr(0.3, 1), rr(-0.6, 0.2), rr(-0.4, 0.4), rr(0.5, 1)],
        });
      }
      for (let i = 0; i < 10; i++) {
        const a = rnd() * TAU;
        shards.push({ kind: 'snow', x, y, z: 0.05, vx: Math.cos(a) * rr(0.5, 1.5), vy: Math.sin(a) * rr(0.5, 1.5), vz: rr(0.5, 2), g: 2, size: rr(0.03, 0.06), age: 0, life: 1.2, rot: 0, vr: 0 });
      }
      // 큰 덩어리 두 개도 떨어진다
      for (let q = 0; q < 2; q++) {
        fallers.push({ x: x + rr(-0.2, 0.2), y: y + rr(-0.2, 0.2), z: -BH, hx: rr(0.18, 0.26), hy: rr(0.18, 0.28), hz: BH * 0.8, vx: rr(-0.5, 0.5), vy: rr(-0.5, 0.5), vz: rr(-1, 0.5), R: M3.axis(rnd(), rnd(), rnd(), rr(0, 1)), w: [rr(-4, 4), rr(-4, 4), rr(-2, 2)], cracks: [], age: 0, delay: 0, alpha: 1 });
      }
      // 이웃 흔들림
      for (const n of nbrs(c.k)) { cells[n].wob = Math.max(cells[n].wob, 1); }
    }

    function dropCell(c, delay = 0, big = false) {
      c.alive = false;
      const f = { x: cx3(c.i), y: cx3(c.j), z: -BH, hx: 0.5, hy: 0.5, hz: BH, vx: rr(-0.3, 0.3), vy: rr(-0.3, 0.3), vz: 0, R: M3.I(), w: [rr(-2.5, 2.5), rr(-2.5, 2.5), rr(-0.5, 0.5)], cracks: c.cracks, age: 0, delay, alpha: 1, big };
      fallers.push(f);
      return f;
    }

    function nearAngle() { return Math.atan2(-Math.cos(cam.yaw), -Math.sin(cam.yaw)); }
    function say(e, txt, log = true) { ui.say(e, txt); if (log) ui.log(e, txt); }
    function bubble(text, life = 1.4) { peng.bubble = { text, age: 0, life }; }

    async function penguinReact(level) {
      // level 0..1: 흔들림 정도
      peng.mood = level > 0.55 ? 'shock' : level > 0.25 ? 'worried' : peng.mood === 'happy' ? 'happy' : 'idle';
      peng.sweat = Math.max(peng.sweat, level);
      if (level > 0.3) { peng.flapSpd = 30; bubble(level > 0.6 ? '‼️' : '💦'); }
      const side = rnd() < 0.5 ? -1 : 1;
      await rt.tween(900 + level * 700, (k) => {
        peng.tilt = Math.sin(k * Math.PI * (3 + level * 3)) * (0.08 + level * 0.35) * (1 - k) * side;
        peng.squash = 1 - Math.sin(k * Math.PI * 4) * 0.04 * (1 - k);
      });
      peng.tilt = 0;
      peng.flapSpd = 0;
      peng.mood = tension > 0.6 ? 'worried' : 'idle';
    }

    /* ---------- 이벤트 ---------- */
    async function runEvent(id) {
      switch (id) {
        case 'aurora':
          say('🌌', '밤하늘에 오로라가 춤춘다! 펭귄이 넋을 잃고 바라본다');
          env.auroraT = 1;
          sfx.chime();
          peng.mood = 'happy';
          bubble('✨', 1.8);
          await rt.sleep(2200);
          env.auroraT = 0.45;
          peng.mood = 'idle';
          break;
        case 'blizzard':
          say('🌨️', '눈보라가 몰아친다! 펭귄이 모자를 꼭 붙잡는다');
          env.blizzT = 1;
          sfx.wind(0.14, 2.6);
          peng.mood = 'squint';
          peng.holdHat = 1;
          await rt.tween(2400, (k) => { peng.tilt = -0.12 * Math.sin(k * Math.PI) + Math.sin(k * 40) * 0.02; for (const c of cells) if (c.alive) c.wob = Math.max(c.wob, 0.15); });
          env.blizzT = 0;
          peng.tilt = 0;
          peng.holdHat = 0;
          peng.mood = 'idle';
          break;
        case 'seal': {
          const a = nearAngle() + (rnd() < 0.5 ? -1 : 1) * rr(0.5, 1.1);
          env.seal = { x: Math.cos(a) * 4.7, y: Math.sin(a) * 4.7, up: 0, clap: 0, t: 0 };
          splashAt(env.seal.x, env.seal.y, 0.8);
          say('🦭', '물개가 불쑥 등장! 박수 치며 응원한다 (누구 편이지?)');
          await rt.tween(500, (k) => { env.seal.up = ease.outBack(k); });
          env.seal.clap = 1;
          sfx.seal();
          await rt.sleep(1400);
          env.seal.clap = 0;
          await rt.tween(400, (k) => { env.seal.up = 1 - k; });
          splashAt(env.seal.x, env.seal.y, 0.6);
          env.seal = null;
          break;
        }
        case 'slip': {
          say('🧊', '앗! 펭귄이 미끄러진다… 가장자리까지 쭈욱—');
          peng.mood = 'shock';
          peng.flapSpd = 36;
          bubble('😱', 1.6);
          const dx = rnd() < 0.5 ? -1 : 1;
          sfx.squeak();
          await rt.tween(700, (k) => { peng.x = dx * 0.32 * ease.outCubic(k); peng.tilt = dx * 0.5 * k; });
          sfx.heart();
          await rt.tween(900, (k) => { peng.tilt = dx * (0.5 + Math.sin(k * 30) * 0.08); });
          await rt.tween(600, (k) => { peng.x = dx * 0.32 * (1 - k); peng.tilt = dx * 0.5 * (1 - k); peng.hop = Math.sin(k * Math.PI); });
          peng.flapSpd = 0;
          peng.hop = 0;
          peng.mood = 'idle';
          peng.sweat = Math.max(peng.sweat, 0.6);
          say('😮‍💨', '휴… 간신히 버텼다!', false);
          await rt.sleep(400);
          break;
        }
        case 'fish': {
          const a = nearAngle() + rr(-1, 1);
          const sx = Math.cos(a) * 4.5; const sy = Math.sin(a) * 4.5;
          env.fish = { x: sx, y: sy, z: WATER, ang: 0, t: 0 };
          splashAt(sx, sy, 0.7);
          say('🐟', '물고기가 점프! 펭귄이 날름 받아먹는다');
          peng.mood = 'shock';
          await rt.tween(1100, (k) => {
            const f = env.fish;
            const px = lerp(sx, peng.x, k); const py = lerp(sy, peng.y, k);
            const pz = lerp(WATER, 0.9, k) + Math.sin(k * Math.PI) * 2.6;
            f.ang = Math.atan2(-(pz - f.z), (proj(cam, px, py, pz)[0] - proj(cam, f.x, f.y, f.z)[0]) || 0.01);
            f.x = px; f.y = py; f.z = pz;
          });
          env.fish = null;
          peng.eat = 0.8;
          peng.mood = 'happy';
          sfx.pop(0.2);
          bubble('😋', 1.4);
          await rt.tween(800, (k) => { peng.squash = 1 + Math.sin(k * Math.PI * 4) * 0.06; });
          peng.squash = 1;
          peng.mood = 'idle';
          break;
        }
        case 'dance':
          say('🕺', '긴장을 풀자! 펭귄의 깜짝 댄스 타임');
          sfx.music();
          peng.mood = 'happy';
          peng.flapSpd = 22;
          await rt.tween(2000, (k) => {
            peng.hop = Math.abs(Math.sin(k * Math.PI * 6)) * 0.6;
            peng.tilt = Math.sin(k * Math.PI * 6) * 0.25;
            if (rnd() < 0.05) ov.pop(rnd() < 0.5 ? '🎵' : '🎶', view.w / 2 + rr(-60, 60), view.h * 0.5, { vy: rr(-200, -120), g: 0.2, size: 24 });
            for (const c of cells) if (c.alive) c.wob = Math.max(c.wob, 0.25);
          });
          peng.hop = 0; peng.tilt = 0; peng.mood = 'idle'; peng.flapSpd = 0;
          break;
        case 'melt':
          say('☀️', '갑자기 햇살이…! 얼음이 녹기 시작한다');
          env.sunT = 1;
          peng.sweat = 1;
          peng.mood = 'worried';
          for (let i = 0; i < 10; i++) {
            const alive = cells.filter((c) => c.alive);
            const c = alive[Math.floor(rnd() * alive.length)];
            c.melt = 1;
            shards.push({ kind: 'drop', x: cx3(c.i) + rr(-0.4, 0.4), y: cx3(c.j) + rr(-0.4, 0.4), z: -BH * 2, vx: 0, vy: 0, vz: 0, g: 6, size: 0.05, age: 0, life: 2, rot: 0, vr: 0 });
            if (i % 3 === 0) sfx.drip();
            await rt.sleep(180);
          }
          say('☁️', '구름이 해를 가렸다. 다행히 조금만 녹았다', false);
          env.sunT = 0;
          await rt.sleep(500);
          peng.mood = 'idle';
          break;
        case 'friend': {
          const spots = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [a * (RAIL_IN + RAIL_W / 2), b * (RAIL_IN + RAIL_W / 2)]);
          spots.sort((a, b) => proj(cam, b[0], b[1], 0)[2] - proj(cam, a[0], a[1], 0)[2]);
          const ok = spots.slice(1, 3).filter(([x, y]) => { const q = proj(cam, x, y, 0); return q[0] > view.w * 0.12 && q[0] < view.w * 0.88; });
          const [fxp, fyp] = (ok.length ? ok : spots.slice(1, 3).concat(spots[0]))[Math.floor(rnd() * (ok.length || 1))];
          friend = { x: fxp, y: fyp, tilt: 0, squash: 1, flap: 0, mood: 'happy', sweat: 0, look: 0, hop: 0, holdHat: 0, eat: 0 };
          say('🐧', '펭귄 친구 합류! 틀 위에서 열심히 응원한다');
          sfx.pop(0.2);
          await rt.tween(600, (k) => { friend.hop = Math.sin(k * Math.PI) * 2; });
          friend.hop = 0;
          await rt.tween(1200, (k) => { friend.flap = Math.sin(k * 30) * 0.9; friend.tilt = Math.sin(k * 15) * 0.1; });
          friend.flap = 0; friend.tilt = 0; friend.mood = 'idle';
          break;
        }
        case 'bear':
          say('🐻‍❄️', '저 멀리 빙산 뒤에서 북극곰이 빼꼼… 구경 중');
          env.bearT = 1;
          await rt.sleep(2200);
          env.bearT = 0;
          break;
        case 'gem': {
          const alive = cells.filter((c) => c.alive && c.k !== CENTER);
          const c = alive[Math.floor(rnd() * alive.length)];
          env.gem = { x: cx3(c.i), y: cx3(c.j), z: 0.25, a: 0 };
          c.glow = 1;
          say('💎', '얼음 속에서 반짝이는 보석 발견! …하지만 지금은 그럴 때가 아니다');
          sfx.chime();
          await rt.tween(1600, (k) => { env.gem.a = Math.sin(k * Math.PI); env.gem.z = 0.25 + k * 0.6; c.glow = Math.max(c.glow, 0.5 * (1 - k)); });
          env.gem = null;
          break;
        }
        case 'gull':
          say('🕊️', '갈매기가 휙! 펭귄 모자를 노렸지만 실패');
          env.gull = { k: 0 };
          peng.mood = 'shock';
          peng.holdHat = 1;
          sfx.whoosh();
          await rt.sleep(1800);
          peng.holdHat = 0;
          peng.mood = 'idle';
          break;
        default:
      }
    }

    /* ---------- 망치질 ---------- */
    async function swing(c) {
      const x = cx3(c.i); const y = cx3(c.j);
      focusT = { x: 0, y: 0 };
      mallet = { x, y, z: 0, ang: -1.3, alpha: 0, trail: 0 };
      await rt.tween(320, (k) => { mallet.alpha = k; mallet.ang = -1.3 - k * 0.3; }, ease.outCubic);
      await rt.sleep(160);
      await rt.tween(150, (k) => { mallet.ang = -1.6 + k * 1.6; mallet.trail = k; }, ease.inCubic);
      sfx.knock(0.3);
      sfx.crack(0.35);
      thud(0.35);
      shake = 9;
      c.glow = 1;
      fx.ring(...proj(cam, x, y, 0).slice(0, 2), 'rgba(255,255,255,.9)', 6, 200, 0.4, 3);
      for (let i = 0; i < 8; i++) {
        const a = rnd() * TAU;
        shards.push({ kind: 'snow', x, y, z: 0.05, vx: Math.cos(a) * rr(0.8, 2), vy: Math.sin(a) * rr(0.8, 2), vz: rr(1, 3), g: 5, size: rr(0.03, 0.06), age: 0, life: 0.9, rot: 0, vr: 0 });
      }
    }
    async function malletAway() {
      if (!mallet) return;
      await rt.tween(260, (k) => { mallet.ang = -k * 0.9; mallet.alpha = 1 - k; mallet.trail = 0; });
      mallet = null;
    }

    async function doAct(step, turn, actNo, T) {
      const c = cells[step.cell];
      const nm = turn.player.name;
      ui.say('🔨', `${nm}의 망치질!`);
      // 조준: 망설이는 듯한 블록 고르기 연출
      const alive = cells.filter((x) => x.alive && x.k !== CENTER);
      for (let i = 0; i < 2; i++) {
        const d = alive[Math.floor(rnd() * alive.length)];
        if (d) { d.glow = 0.6; beep(520, 0.04, 0.04); await rt.sleep(170); }
      }
      c.glow = 0.9;
      await swing(c);
      if (step.crackOnly) {
        c.cracks.push(...makeCracks(2));
        c.wob = 1;
        await malletAway();
        say('🧊', `쩌적… ${nm}의 망치질에 금만 갔다! 블록은 버틴다`);
        hud.toast('🧊', '금만 감!');
        await penguinReact(0.25);
        return;
      }
      if (step.final) {
        c.cracks.push(...makeCracks(3));
        await rt.sleep(120);
        shatterCell(c, 1.2);
        await malletAway();
        return;
      }
      c.cracks.push(...makeCracks(2));
      await rt.sleep(90);
      sfx.crack(0.3);
      c.cracks.push(...makeCracks(2));
      await rt.sleep(110);
      shatterCell(c);
      await malletAway();
      const nearCenter = nbrs(CENTER).includes(c.k);
      ui.log('🔨', `${nm}: 블록 깨기 성공`);
      if (step.cascade.length) {
        await rt.sleep(250);
        sfx.creak(0.12, 0.8);
        say('😱', `우르르! 고립된 얼음 ${step.cascade.length}개가 한꺼번에 떨어진다!`);
        hud.toast('💥', '연쇄 붕괴!');
        for (const k of step.cascade) { cells[k].jitter = 1; }
        await rt.sleep(500);
        step.cascade.forEach((k, i) => { cells[k].jitter = 0; dropCell(cells[k], i * 0.08); });
        shake = 10;
        await penguinReact(0.7);
      } else {
        const lvl = clamp((nearCenter ? 0.45 : 0.1) + tension * 0.4 + rr(-0.05, 0.1), 0, 0.9);
        await penguinReact(lvl);
      }
    }

    async function collapse(step, turn) {
      const nm = turn.player.name;
      // 결정적 순간
      const group = step.collapse.map((k) => cells[k]).filter((c) => c.alive);
      sfx.creak(0.16, 1.2);
      peng.mood = 'shock';
      peng.look = 0;
      bubble('❗', 1.5);
      focusT = { x: 0, y: view.h * 0.06 };
      camZoomT = 1.35;
      for (const c of group) c.jitter = 1;
      ui.say('😨', '…쩌저적… 펭귄 발밑에서 불길한 소리가…');
      hud.setTension(1);
      tension = 1;
      sfx.heart(0.4);
      await rt.tween(1300, (k) => {
        peng.tilt = Math.sin(k * 50) * 0.05 * k;
        for (const c of group) { if (rnd() < 0.04) c.cracks.push(...makeCracks(1)); c.jitter = 0.5 + k; }
      });
      sfx.heart(0.45);
      for (const c of group) c.jitter = 0;
      // 와르르
      boom(0.5);
      sfx.crack(0.4);
      shake = 16;
      const cf = cells[CENTER];
      let centerF = null;
      if (!cf.alive) {
        // 발밑 블록이 직접 깨졌다
        centerF = { x: 0, y: 0, z: -BH, hz: 0 };
      }
      group.sort((a, b) => (a.k === CENTER ? -1 : b.k === CENTER ? 1 : 0));
      group.forEach((c, i) => {
        const f = dropCell(c, c.k === CENTER ? 0 : 0.05 + i * 0.06, c.k === CENTER);
        if (c.k === CENTER) centerF = f;
      });
      ui.say('💦', '와르르르! 펭귄이 바다로 떨어진다!');
      peng.mood = 'fall';
      peng.flapSpd = 45;
      peng.falling = true;
      // 펭귄 낙하
      const z0 = 0;
      let vz = 1.5;
      let z = z0;
      const spin = rnd() < 0.5 ? -1 : 1;
      await rt.until(() => !centerF || centerF.age > 0 || centerF.hz === 0);
      let lastT = t;
      await rt.until(() => {
        const dt = t - lastT; lastT = t;
        vz -= 11 * dt;
        z += vz * dt;
        peng.z = z;
        peng.rot += spin * dt * 4;
        return z < WATER + 0.3;
      }, 16);
      sfx.splashBig(0.45);
      splashAt(peng.x, peng.y, 2.4);
      shake = 14;
      peng.falling = false;
      peng.inWater = true;
      peng.rot = 0;
      peng.tilt = 0;
      peng.flapSpd = 0;
      peng.mood = 'dizzy';
      camZoomT = 1.1;
      focusT = { x: 0, y: 0 };
      // 물속으로 사라졌다가 판 앞쪽에서 뿅
      peng.hidden = true;
      ui.say('🫧', '…보글보글… 펭귄은 어디에?');
      for (let i = 0; i < 5; i++) { rings.push({ x: rr(-0.4, 0.4), y: rr(-0.4, 0.4), r0: 0.05, r1: 0.5, age: 0, life: 0.9 }); sfx.plop(0.08); await rt.sleep(220); }
      let best = null;
      for (const da of [1.15, -1.15, 1.35, -1.35, 0.9, -0.9]) {
        const na = nearAngle() + da;
        const px = Math.cos(na) * 4.4; const py = Math.sin(na) * 4.4;
        const sp = proj(cam, px, py, WATER);
        if (sp[0] > view.w * 0.12 && sp[0] < view.w * 0.88 && sp[1] < view.h * 0.9) { best = [px, py]; break; }
      }
      best ??= [Math.cos(nearAngle() + 1.2) * 4.4, Math.sin(nearAngle() + 1.2) * 4.4];
      [peng.x, peng.y] = best;
      {
        const sp = proj(cam, peng.x, peng.y, WATER);
        camZoomT = 1.3;
        focusT = { x: (view.w / 2 - sp[0]) * 1.1, y: (view.h * 0.6 - sp[1]) * 1.1 };
      }
      peng.z = WATER - 1.8;
      peng.hidden = false;
      splashAt(peng.x, peng.y, 1.4);
      sfx.pop(0.25);
      await rt.tween(800, (k) => { peng.z = WATER - 1.8 + ease.outBack(k) * 1.35; });
      rings.push({ x: peng.x, y: peng.y, r0: 0.3, r1: 1.5, age: 0, life: 1.5 });
      bubble('😵', 2.2);
      if (friend) { friend.mood = 'shock'; friend.flap = 0.8; }
      fanfare();
      const pp = proj(cam, peng.x, peng.y, WATER);
      fx.burst(pp[0], pp[1] - 40, { count: 70, speed: 420, colors: ['#ffffff', '#9fe8ff', '#ffd23f', '#ff6b8a', '#3dffa8'], kind: 'confetti', size: 4, g: 500, life: 1.8, angle: -Math.PI / 2, spread: Math.PI * 0.9 });
      say('🏆', `${nm}이(가) 펭귄을 빠뜨렸다! 당첨!`, false);
      ui.log('🏆', nm, { win: true, text: '당첨' });
      // 둥실둥실
      let bob = true;
      rt.run(async () => { while (bob) { await rt.tween(900, (k) => { peng.z = WATER - 0.45 + Math.sin(k * TAU) * 0.06; }); } });
      await ui.banner('🐧 풍덩!', 1500, 'gold');
      await rt.sleep(500);
      bob = false;
    }

    /* ---------- 진행 ---------- */
    const run = async () => {
      startBtn.hidden = true;
      ui.speedBtn.hidden = false;
      const { winner, T, turns } = planTurns(participants, { minT: 6, maxT: 10 });
      const crackSet = new Set();
      for (let a = 1; a < T - 1; a++) if (rnd() < 0.12 && crackSet.size < 2) crackSet.add(a);
      const steps = planIce(T, crackSet);
      // 이벤트 배치 (연출)
      const evPool = EVENTS.slice().sort(() => rnd() - 0.5);
      const evAt = new Map();
      for (let a = 0; a < T - 1 && evPool.length; a++) if (rnd() < 0.42) evAt.set(a, evPool.pop());
      if (evAt.size < 3) for (let a = 1; a < T - 1 && evAt.size < 3 && evPool.length; a += 2) if (!evAt.has(a)) evAt.set(a, evPool.pop());

      await ui.banner('🐧 얼음깨기 시작!', 1300);
      ui.say('🐧', '펭귄이 서 있는 얼음을 떨어뜨리면 당첨! 조심조심~');
      let act = 0;
      for (let ti = 0; ti < turns.length; ti++) {
        const turn = turns[ti];
        hud.setTurn(ti + 1, turns, ti);
        tension = clamp(0.06 + 0.82 * (act / T) ** 0.85 + rr(-0.03, 0.03), 0, 0.92);
        hud.setTension(tension);
        if (tension > 0.65 && rnd() < 0.5) sfx.heart(0.25);
        peng.look = rnd() < 0.5 ? -1 : 1;
        await rt.sleep(500);
        if (turn.pass) {
          await runTurnTag('pass', { ui, rt, hud, ov, view, turn });
          continue;
        }
        const undo = [];
        for (const tg of turn.tags) undo.push(await runTurnTag(tg, { ui, rt, hud, ov, view, turn }));
        const step = steps[act];
        if (step.final) {
          // 마지막: 큰 휘청 페이크 없이 바로 결정타
          await doAct(step, turn, act, T);
          undo.forEach((f) => f());
          await collapse(step, turn);
          finish({ id: winner.id, name: winner.name });
          return;
        }
        await doAct(step, turn, act, T);
        undo.forEach((f) => f());
        act++;
        const ev = evAt.get(act - 1);
        if (ev) { await rt.sleep(200); await runEvent(ev); }
        // 니어미스 페이크
        if (act > T * 0.5 && rnd() < 0.18) {
          say('😵', '펭귄이 크게 휘청…! 버틸 수 있을까?!');
          sfx.creak(0.12);
          for (const n of nbrs(CENTER)) if (cells[n].alive) cells[n].wob = 1;
          await penguinReact(0.95);
          say('😅', '…버텼다! 아직은 괜찮아!', false);
        }
        await rt.sleep(250);
      }
    };

    // 준비 화면
    hud.setTension(0.05);
    ui.say('🐧', `${participants.length}명이 돌아가며 얼음을 깹니다. 펭귄을 빠뜨린 사람이 당첨!`);
    startBtn.addEventListener('click', () => {
      unlockAudio();
      sfx.unlock();
      rt.run(run);
    });
    return () => rt.destroy();
  },
};
