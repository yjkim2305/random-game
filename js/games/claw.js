// 인형뽑기: 집게가 이름 캡슐을 집어 올렸다가 출구 직전에 떨어뜨리는 페이크가 웃음 포인트.
// - 당첨자는 시작 순간 crypto(randomInt)로 전체 참가자 중 균등하게 미리 정한다.
// - 24명 이하: 캡슐마다 이름이 보인다(14개보다 적으면 '꽝' 캡슐로 채움).
//   25명 이상: '?' 미스터리 캡슐 30개. 실패한 캡슐은 집어 올릴 때 (당첨자가 아닌) 이름이 공개되고,
//   마지막에 출구로 들어간 캡슐 속에 미리 정한 당첨자가 들어 있다.
// - 캡슐은 간단한 Verlet 물리로 쌓이고 굴러간다. 실패 연출·이벤트 선택은 연출용 난수(rnd)로 한다.
import { randomInt } from '../random.js';
import { unlockAudio, tick, thud, boom, beep, fanfare, engine, splash } from '../fx.js';
import {
  createRuntime, setupCanvas, loop, gameShell, Particles, ease, lerp, clamp, rnd, rr,
  TAU, NEON, emojiAt, rrect, fitText, rays, star,
} from './kit.js';

const NAMED_MAX = 24;
const MYSTERY_COUNT = 30;
const MIN_CAPS = 18;
const SUB = 1 / 120;
const FONT = 'system-ui, -apple-system, "Malgun Gothic", sans-serif';
const CAP_COLORS = ['#ff3d8b', '#ff8a3d', '#ffd23f', '#2fe0a0', '#29c5ff', '#7b6bff', '#d65bff', '#ff5a5a', '#5dff8f', '#ff6bd5'];
const DEFAULT_MARQ = { text: 'LUCKY CLAW', sub: '★ 행운의 인형뽑기 ★', mode: 'normal' };

/* ---------- 이벤트 ---------- */
const EVENTS = [
  { id: 'breakdown', emoji: '🔧', text: '덜컹! 기계 고장 발생… ERROR!' },
  { id: 'powerup', emoji: '💪', text: '집게 파워업! 황금 집게 등장' },
  { id: 'cat', emoji: '🐱', text: '고양이가 기계를 툭툭 친다!' },
  { id: 'blackout', emoji: '🔌', text: '앗, 정전?! 불이 깜빡깜빡…' },
  { id: 'vibrate', emoji: '📳', text: '진동 모드 ON! 캡슐들이 들썩들썩' },
  { id: 'fever', emoji: '🌈', text: '피버 타임! 무지개 조명이 쏟아진다' },
  { id: 'overheat', emoji: '🔥', text: '크레인 과열! 모락모락 연기가…' },
  { id: 'roll', emoji: '🎳', text: '캡슐 하나가 데굴데굴 굴러간다!' },
  { id: 'boss', emoji: '😎', text: '사장님 등장! "집게 힘 살짝 줄였어~"' },
  { id: 'wind', emoji: '🌪️', text: '송풍기 작동! 캡슐이 바람에 밀린다' },
  { id: 'stir', emoji: '🔄', text: '바닥이 들썩! 캡슐 대셔플' },
  { id: 'jackpot', emoji: '🚨', text: '잭팟 램프 점등! 보너스 크레딧 +2' },
  { id: 'kid', emoji: '👀', text: '꼬마가 유리에 얼굴을 딱 붙였다' },
  { id: 'bird', emoji: '🐦', text: '참새가 기계 안으로 날아 들어왔다?!' },
  { id: 'laser', emoji: '🎯', text: '레이저 조준기 장착! 정밀 모드' },
  { id: 'clean', emoji: '🧽', text: '직원이 유리를 반짝반짝 닦는다' },
  { id: 'dance', emoji: '🕺', text: '집게가 갑자기 춤을 춘다?!' },
];

const FAILS = {
  exitDrop: { emoji: '😱', text: '출구 바로 앞에서… 툭! 떨어졌다' },
  slipTop: { emoji: '🫠', text: '끝까지 올라갔는데 미끄덩!' },
  weak: { emoji: '😮‍💨', text: '집게 힘이 너무 약하다… 스르륵' },
  edge: { emoji: '💢', text: '출구 모서리에 맞고 튕겨 나왔다!' },
  miss: { emoji: '🤏', text: '허공을 움켜쥐었다… 빈손!' },
  swing: { emoji: '🌀', text: '집게가 휘청! 캡슐이 날아갔다' },
  double: { emoji: '✌️', text: '두 개를 한꺼번에?! …결국 둘 다 떨어졌다' },
  hang: { emoji: '🪝', text: '집게 끝에 대롱대롱… 결국 툭' },
  cat: { emoji: '🐱', text: '고양이 냥냥펀치에 캡슐이 떨어졌다!' },
  blackout: { emoji: '🔌', text: '정전! 불이 켜지니 캡슐이 사라졌다?!' },
  jolt: { emoji: '⚠️', text: '기계 오작동! 덜컹하며 놓쳐버렸다' },
  bird: { emoji: '🐦', text: '참새가 캡슐에 앉았다… 무거워서 툭' },
};

/* ---------- 색 도우미 ---------- */
function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgba(hex, a) {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
function shade(hex, k) {
  const [r, g, b] = hexRgb(hex);
  const f = (c) => Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
const rndPick = (a) => a[Math.floor(rnd() * a.length)];
const rndShuffle = (arr) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/* ---------- 캡슐 그리기 ---------- */
function drawSticker(ctx, r, cap) {
  if (cap.kind === 'mystery' && !cap.revealed) {
    const R = r * 0.4;
    const g = ctx.createRadialGradient(-R * 0.3, -R * 0.35, 0, 0, 0, R);
    g.addColorStop(0, '#fff8cc');
    g.addColorStop(0.55, '#ffc83d');
    g.addColorStop(1, '#c97800');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(110,50,0,.55)';
    ctx.lineWidth = Math.max(1, r * 0.04);
    ctx.stroke();
    ctx.fillStyle = '#6e3300';
    ctx.font = `900 ${R * 1.35}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, R * 0.08);
    return;
  }
  const fs = Math.max(7, r * 0.5);
  ctx.font = `800 ${fs}px ${FONT}`;
  const t = fitText(ctx, cap.label, r * 1.62);
  const tw = Math.min(r * 1.86, ctx.measureText(t).width + r * 0.34);
  const th = fs * 1.38;
  rrect(ctx, -tw / 2, -th / 2 + r * 0.03, tw, th, th * 0.42);
  const g = ctx.createLinearGradient(0, -th / 2, 0, th / 2);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, '#e4def5');
  ctx.fillStyle = g;
  ctx.shadowColor = 'rgba(0,0,0,.3)';
  ctx.shadowBlur = r * 0.15;
  ctx.shadowOffsetY = r * 0.05;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = shade(cap.color, -0.15);
  ctx.lineWidth = Math.max(1, r * 0.06);
  ctx.stroke();
  ctx.fillStyle = cap.kind === 'blank' ? '#8b8aa3' : '#26133f';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(t, 0, r * 0.05);
}

function drawCapsule(ctx, x, y, r, cap, { split = 0, showLabel = true, crack = 0 } = {}) {
  const col = cap.color;
  ctx.save();
  ctx.translate(x, y);
  const sx = split * r * 1.5;
  const sy = split * r * 1.2;
  const sr = split * 0.9;
  // 아래 반쪽 (우윳빛 플라스틱)
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(sr);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI);
  ctx.closePath();
  let gr = ctx.createRadialGradient(-r * 0.3, -r * 0.1, r * 0.1, 0, 0, r * 1.05);
  gr.addColorStop(0, '#ffffff');
  gr.addColorStop(0.6, '#e9e5f5');
  gr.addColorStop(1, '#8a83a6');
  ctx.fillStyle = gr;
  ctx.fill();
  if (split) {
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.95, r * 0.2, 0, 0, TAU);
    ctx.fillStyle = '#bdb4dc';
    ctx.fill();
  }
  ctx.restore();
  // 위 반쪽 (컬러 광택)
  ctx.save();
  ctx.translate(-sx, -sy);
  ctx.rotate(-sr);
  ctx.beginPath();
  ctx.arc(0, 0, r, Math.PI, TAU);
  ctx.closePath();
  gr = ctx.createRadialGradient(-r * 0.35, -r * 0.55, r * 0.05, 0, -r * 0.1, r * 1.1);
  gr.addColorStop(0, shade(col, 0.75));
  gr.addColorStop(0.35, shade(col, 0.15));
  gr.addColorStop(0.8, col);
  gr.addColorStop(1, shade(col, -0.45));
  ctx.fillStyle = gr;
  ctx.fill();
  if (split) {
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.95, r * 0.2, 0, 0, TAU);
    ctx.fillStyle = shade(col, -0.35);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.36, -r * 0.52, r * 0.34, r * 0.17, -0.55, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  if (!split) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.clip();
    const bg = ctx.createLinearGradient(0, -r * 0.1, 0, r * 0.1);
    bg.addColorStop(0, shade(col, -0.4));
    bg.addColorStop(0.5, shade(col, 0.25));
    bg.addColorStop(1, shade(col, -0.55));
    ctx.fillStyle = bg;
    ctx.fillRect(-r, -r * 0.09, r * 2, r * 0.18);
    const ao = ctx.createRadialGradient(0, -r * 0.25, r * 0.55, 0, 0, r * 1.02);
    ao.addColorStop(0, 'rgba(0,0,0,0)');
    ao.addColorStop(1, 'rgba(20,0,40,.38)');
    ctx.fillStyle = ao;
    ctx.fillRect(-r, -r, 2 * r, 2 * r);
    ctx.restore();
    if (showLabel) drawSticker(ctx, r, cap);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.38, -r * 0.55, r * 0.32, r * 0.15, -0.55, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    ctx.beginPath();
    ctx.arc(r * 0.08, -r * 0.74, r * 0.07, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.4)';
    ctx.lineWidth = r * 0.07;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.86, 0.2, 1.25);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(25,5,45,.5)';
    ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.beginPath();
    ctx.arc(0, 0, r - 0.5, 0, TAU);
    ctx.stroke();
    if (crack > 0) {
      // 이음새를 따라 번지는 금 + 새어 나오는 빛
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.clip();
      const end = -r + r * 2 * crack;
      const lg = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      lg.addColorStop(0, `rgba(255,250,200,${0.5 * crack})`);
      lg.addColorStop(1, 'rgba(255,220,120,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(-r, -r * 0.35, r * 2, r * 0.7);
      ctx.strokeStyle = '#fffbe0';
      ctx.shadowColor = '#ffd23f';
      ctx.shadowBlur = r * 0.35;
      ctx.lineWidth = Math.max(2, r * 0.05);
      ctx.lineJoin = 'miter';
      ctx.beginPath();
      ctx.moveTo(-r, -r * 0.12);
      let i = 0;
      for (let x = -r; x <= end; x += r * 0.16, i++) ctx.lineTo(x, (i % 2 ? 1 : -1) * r * 0.09 - r * 0.12);
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}

/* ---------- 모듈 ---------- */
export default {
  id: 'claw',
  name: '인형뽑기',
  icon: '🕹️',
  description: '이름 캡슐을 집어 출구로! 출구 직전 툭 떨어지는 페이크와 고양이·정전·사장님까지',
  minPlayers: 2,

  mount(el, { participants, finish }) {
    const rt = createRuntime();
    const ui = gameShell(rt, el, {
      cls: 'gm-claw',
      controls: '<button class="btn neon big" id="cl-start">🕹️ 코인 넣고 시작!</button>',
      logEmpty: '🕹️ 인형뽑기 기록이 여기에 쌓입니다',
    });
    const startBtn = ui.q('#cl-start');
    const fx = new Particles();
    const floats = [];
    const bokeh = Array.from({ length: 22 }, () => ({ x: rnd(), y: rnd() * 0.8, r: rr(14, 60), s: rr(0.3, 1), c: NEON[Math.floor(rnd() * NEON.length)] }));

    /* ---------- 캡슐 준비 ---------- */
    const N = participants.length;
    const named = N <= NAMED_MAX;
    const caps = [];
    const order = rndShuffle(participants);
    if (named) {
      order.forEach((p, i) => caps.push({ kind: 'name', person: p, label: p.name, color: CAP_COLORS[i % CAP_COLORS.length] }));
      const BLANK = ['#aab3cc', '#c3b2d6', '#a9cfc6', '#d6c3a9', '#b2c4d9'];
      for (let i = N; i < MIN_CAPS; i++) caps.push({ kind: 'blank', person: null, label: '꽝', color: BLANK[i % BLANK.length] });
    } else {
      for (let i = 0; i < MYSTERY_COUNT; i++) caps.push({ kind: 'mystery', person: null, label: '?', color: CAP_COLORS[i % CAP_COLORS.length] });
    }
    const capsShuffled = rndShuffle(caps);
    caps.length = 0;
    caps.push(...capsShuffled);
    caps.forEach((c) => Object.assign(c, { x: 0, y: 0, px: 0, py: 0, held: false, pin: false, gone: false, allowExit: false, edge: 0, revealed: false, sprite: null, hvx: 0, hvy: 0, noClaw: 0 }));

    /* ---------- 상태 ---------- */
    let geo = null;
    let t = 0;
    let tryNo = 0;
    let credits = 0;
    let winnerCap = null;
    const claw = { x: 0, L: 0, open: 0.85, th: 0, om: 0, vx: 0, prevX: null, dig: false, power: 0, nerf: false, sag: 0 };
    const held = []; // {cap, ox, oy}
    const st = {
      shake: 0, flash: 0, flashCol: '255,255,255', dark: 0, fever: 0, alarm: 0, beacon: 0, beaconCol: '#ffd23f',
      heat: 0, wind: 0, windDir: -1, cat: null, boss: null, kid: null, bird: null, laser: 0, wipe: null,
      slowmo: 0, marq: { ...DEFAULT_MARQ }, pressed: 0, doorOpen: 0, chuteCap: null, prize: null, rev: null,
      dance: 0, glassShine: 0, vib: 0, coin: null, slotGlow: 0, digTarget: null,
    };
    let lastHit = 0;
    let motorStop = null;
    rt.onCleanup(() => motorStop?.());

    let view = null;
    view = setupCanvas(rt, ui.scene, ui.canvas, () => {
      if (!view) return;
      const old = geo;
      geo = null;
      const g = G();
      if (old) {
        // 크기 변경: 캡슐·집게 위치를 비율대로 옮긴다
        const mx = (x) => g.gx + ((x - old.gx) / old.gw) * g.gw;
        const my = (y) => g.gy + ((y - old.gy) / old.gh) * g.gh;
        for (const c of caps) {
          c.x = mx(c.x); c.y = my(c.y); c.px = mx(c.px); c.py = my(c.py);
        }
        claw.x = mx(claw.x);
        claw.prevX = claw.x;
        claw.L = (claw.L / old.gh) * g.gh;
      }
      for (const c of caps) makeSprite(c);
    });

    function layout() {
      const { w, h } = view;
      const narrow = w < h * 1.05;
      const ch = narrow ? Math.min(h * 0.975, h - 40) : h * 0.96;
      const cw = Math.min(w * (narrow ? 0.97 : 0.9), ch * (narrow ? 0.8 : 0.78));
      const x0 = (w - cw) / 2;
      const y0 = narrow ? h - ch - 4 : (h - ch) / 2;
      const mh = ch * 0.13;
      const gy = y0 + mh + ch * 0.012;
      const gh = ch * 0.585;
      const frame = Math.max(8, cw * 0.048);
      const gx = x0 + frame;
      const gw = cw - frame * 2;
      const deckY = gy + gh + ch * 0.012;
      const dh = ch * 0.115;
      const baseY = deckY + dh;
      const bh = y0 + ch - baseY;
      const r = clamp(Math.sqrt((0.1 * gh * gw * 0.76) / caps.length), 8, gw * 0.06);
      const chuteW = Math.max(gw * 0.21, r * 3.2);
      const guardX = gx + chuteW;
      const floorY = gy + gh - Math.max(6, gh * 0.045);
      const guardH = r * 1.7;
      const railY = gy + Math.max(10, gh * 0.055);
      const carH = r * 0.35;
      const doorTop = baseY + bh * 0.16;
      const doorH = bh * 0.6;
      geo = {
        w, h, narrow, x0, y0, cw, ch, mh, gx, gy, gw, gh, frame, deckY, dh, baseY, bh, r, chuteW, guardX, floorY,
        guardH, rim: floorY - guardH, railY, carH, pivotY: railY + carH, homeX: gx + chuteW / 2, minL: gh * 0.09,
        doorTop, doorH, doorCX: gx + chuteW / 2, doorCY: doorTop + doorH * 0.55, U: Math.min(w, h),
      };
      if (claw.prevX === null) {
        claw.x = claw.prevX = geo.homeX;
        claw.L = geo.minL;
      }
      return geo;
    }
    function G() { return geo || layout(); }

    function makeSprite(cap) {
      const r = G().r;
      const d = view.dpr;
      const s = Math.ceil((r * 2 + 4) * d);
      const c = document.createElement('canvas');
      c.width = c.height = s;
      const x = c.getContext('2d');
      x.scale(d, d);
      drawCapsule(x, r + 2, r + 2, r, cap);
      cap.sprite = c;
    }

    // 초기 더미 쌓기
    function spawnPile() {
      const g = G();
      caps.forEach((c, i) => {
        c.x = rr(g.guardX + g.r * 1.1, g.gx + g.gw - g.r * 1.1);
        c.y = g.floorY - g.r - (i * g.r * 0.9) - rr(0, g.r);
        c.px = c.x; c.py = c.y;
      });
      for (let i = 0; i < 700; i++) step(SUB);
      for (const c of caps) { c.px = c.x; c.py = c.y; }
    }

    /* ---------- 집게 좌표 ---------- */
    function clawPose() {
      const g = G();
      const r = g.r;
      const px = claw.x;
      const py = g.pivotY;
      const c = Math.cos(claw.th);
      const s = Math.sin(claw.th);
      const W = (lx, ly) => ({ x: px + lx * c + ly * s, y: py - lx * s + ly * c });
      const a = lerp(0.1, 0.95, claw.open);
      const L = claw.L + claw.sag * r * 0.4;
      const arms = [-1, 1].map((sd) => {
        const hx = sd * 0.55 * r;
        const hy = L + 0.35 * r;
        const kx = hx + sd * Math.sin(a) * 1.25 * r;
        const ky = hy + Math.cos(a) * 1.25 * r;
        const b = a - 1.1;
        const tx = kx + sd * Math.sin(b) * 0.95 * r;
        const ty = ky + Math.cos(b) * 0.95 * r;
        return { sd, hx, hy, kx, ky, tx, ty };
      });
      return { px, py, W, arms, L, c, s };
    }
    function toLocal(x, y) {
      const g = G();
      const dx = x - claw.x;
      const dy = y - g.pivotY;
      const c = Math.cos(claw.th);
      const s = Math.sin(claw.th);
      return { x: dx * c - dy * s, y: dx * s + dy * c };
    }
    function obstacles() {
      const g = G();
      const r = g.r;
      const P = clawPose();
      const o = [{ ...P.W(0, P.L + 0.1 * r), r: 0.62 * r }];
      for (const a of P.arms) {
        o.push({ ...P.W(a.kx, a.ky), r: 0.2 * r });
        o.push({ ...P.W(a.tx, a.ty), r: 0.2 * r });
      }
      return o;
    }

    /* ---------- 물리 ---------- */
    function step(hh) {
      const g = G();
      const r = g.r;
      const grav = g.gh * 3.2;
      for (const c of caps) {
        if (c.gone || c.held || c.pin) continue;
        let fx2 = 0;
        let fy2 = grav;
        if (!c.allowExit && c.x < g.guardX + r * 0.7) fx2 += g.gh * 9;
        if (st.wind > 0) fx2 += st.windDir * g.gh * 0.8 * (0.6 + 0.4 * Math.sin(t * 9 + c.y));
        if (claw.dig && st.digTarget && c !== st.digTarget) {
          const hubX = claw.x;
          const hubY = g.pivotY + claw.L;
          if (Math.abs(c.x - hubX) < r * 1.6 && c.y > hubY - r * 1.2 && c.y < st.digTarget.y + r * 0.5) {
            fx2 += Math.sign(c.x - hubX || (rnd() - 0.5)) * g.gh * 7;
          }
        }
        const vx = (c.x - c.px) * 0.996;
        const vy = (c.y - c.py) * 0.996;
        c.px = c.x;
        c.py = c.y;
        c.x += vx + fx2 * hh * hh;
        c.y += vy + fy2 * hh * hh;
      }
      const obs = obstacles();
      const n = caps.length;
      for (let it = 0; it < 4; it++) {
        for (let i = 0; i < n; i++) {
          const a = caps[i];
          if (a.gone) continue;
          const as = a.held || a.pin;
          for (let j = i + 1; j < n; j++) {
            const b = caps[j];
            if (b.gone) continue;
            const bs = b.held || b.pin;
            if (as && bs) continue;
            let dx = b.x - a.x;
            let dy = b.y - a.y;
            const d2 = dx * dx + dy * dy;
            const md = 2 * r;
            if (d2 >= md * md) continue;
            let d = Math.sqrt(d2);
            if (d < 1e-4) { dx = rnd() - 0.5; dy = -1; d = Math.hypot(dx, dy); }
            const o = (md - d) / d;
            if (as) { b.x += dx * o; b.y += dy * o; b.px += dx * o * 0.85; b.py += dy * o * 0.85; } else if (bs) { a.x -= dx * o; a.y -= dy * o; a.px -= dx * o * 0.85; a.py -= dy * o * 0.85; } else {
              a.x -= dx * o * 0.5; a.y -= dy * o * 0.5; b.x += dx * o * 0.5; b.y += dy * o * 0.5;
            }
          }
        }
        for (const c of caps) {
          if (c.gone || c.held || c.pin) continue;
          if (c.noClaw > t) { bounds(c, hh); continue; }
          for (const o of obs) {
            const dx = c.x - o.x;
            const dy = c.y - o.y;
            const md = r + o.r;
            const d2 = dx * dx + dy * dy;
            if (d2 < md * md && d2 > 1e-6) {
              const d = Math.sqrt(d2);
              const px2 = (dx / d) * (md - d);
              const py2 = (dy / d) * (md - d);
              c.x += px2;
              c.y += py2;
              c.px += px2 * 0.85;
              c.py += py2 * 0.85;
            }
          }
          bounds(c, hh);
        }
      }
    }

    function bounds(c, hh) {
      const g = G();
      const r = g.r;
      // 오른쪽 벽
      const R = g.gx + g.gw - r;
      if (c.x > R) { const vx = c.x - c.px; c.x = R; if (vx > 0) c.px = c.x + vx * 0.35; }
      const Lw = g.gx + r;
      if (c.x < Lw) { const vx = c.x - c.px; c.x = Lw; if (vx < 0) c.px = c.x + vx * 0.35; }
      // 출구 칸막이 (선분 충돌)
      const qy = clamp(c.y, g.rim, g.floorY);
      const dx = c.x - g.guardX;
      const dy = c.y - qy;
      const d2 = dx * dx + dy * dy;
      if (d2 < r * r) {
        const d = Math.sqrt(d2) || 0.001;
        const nx = d2 > 1e-6 ? dx / d : 1;
        const ny = d2 > 1e-6 ? dy / d : 0;
        c.x = g.guardX + nx * r;
        c.y = qy + ny * r;
        if (c.edge) {
          const dir = c.edge;
          c.edge = 0;
          c.px = c.x - dir * g.gh * 0.7 * hh;
          c.py = c.y + g.gh * 1.05 * hh;
          thud(0.4);
          tick(0.4);
          fx.burst(g.guardX, g.rim, { count: 16, speed: 200, colors: ['#ffffff', '#9fe8ff'], kind: 'spark', life: 0.5 });
          fx.ring(g.guardX, g.rim, 'rgba(160,240,255,.9)', 4, 120, 0.4, 2);
        }
      }
      if (!c.allowExit && c.y > g.rim && c.x < g.guardX + r) c.x = g.guardX + r;
      // 바닥
      if (!c.allowExit || c.x > g.guardX) {
        const F = g.floorY - r;
        if (c.y > F) {
          const vy = c.y - c.py;
          c.y = F;
          if (vy > 0) {
            c.py = c.y + vy * 0.3;
            c.px = c.x - (c.x - c.px) * 0.9;
            const sp = vy / hh;
            if (sp > g.gh * 0.7 && t - lastHit > 0.07) { lastHit = t; tick(Math.min(0.3, sp / g.gh * 0.08)); }
          }
        }
      } else if (c.y > g.floorY + r * 0.6) {
        c.gone = true;
      }
    }

    let acc = 0;
    function physics(dt) {
      acc += dt;
      let k = 0;
      while (acc >= SUB && k < 12) { step(SUB); acc -= SUB; k++; }
      if (k >= 12) acc = 0;
    }

    function updateClaw(dt) {
      if (dt <= 0) return;
      const g = G();
      const vx = (claw.x - claw.prevX) / dt;
      claw.prevX = claw.x;
      const ax = (vx - claw.vx) / dt;
      claw.vx = lerp(claw.vx, vx, 0.5);
      const Lp = claw.L + g.r * 1.4;
      const grav = g.gh * 4;
      claw.om += (-(grav / Lp) * Math.sin(claw.th) - (clamp(ax, -g.gh * 30, g.gh * 30) / Lp) * Math.cos(claw.th)) * dt;
      claw.om *= Math.exp(-dt * (claw.dig ? 9 : 1.6));
      claw.th = clamp(claw.th + claw.om * dt, -0.7, 0.7);
      // 잡은 캡슐 따라오기
      const P = clawPose();
      for (const hd of held) {
        const p = P.W(hd.ox + (hd.wob ? Math.sin(t * 7) * hd.wob : 0), P.L + hd.oy);
        hd.cap.hvx = (p.x - hd.cap.x) / dt;
        hd.cap.hvy = (p.y - hd.cap.y) / dt;
        hd.cap.x = p.x;
        hd.cap.y = p.y;
        hd.cap.px = p.x;
        hd.cap.py = p.y;
      }
    }

    function hold(cap) {
      const p = toLocal(cap.x, cap.y);
      const hd = { cap, ox: p.x, oy: p.y - claw.L, wob: 0 };
      cap.held = true;
      cap.pin = false;
      held.push(hd);
      return hd;
    }
    function release(cap) {
      const i = held.findIndex((h2) => h2.cap === cap);
      if (i < 0) return;
      held.splice(i, 1);
      cap.held = false;
      cap.noClaw = t + 0.5;
      cap.px = cap.x - cap.hvx * SUB;
      cap.py = cap.y - cap.hvy * SUB;
    }

    /* ---------- 그리기: 배경 ---------- */
    function drawRoom(ctx) {
      const { w, h } = view;
      const g = G();
      let gr = ctx.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#190b3d');
      gr.addColorStop(0.62, '#0e0628');
      gr.addColorStop(1, '#050210');
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, w, h);
      // 옆 기계 실루엣 (흐릿하게)
      const mw = g.cw * 0.6;
      const spots = [g.x0 - mw * 1.15, g.x0 - mw * 2.35, g.x0 + g.cw + mw * 0.15, g.x0 + g.cw + mw * 1.35];
      spots.forEach((mx, i) => {
        if (mx + mw < 0 || mx > w) return;
        const my = g.y0 + g.ch * 0.16;
        const mh2 = g.ch * 0.82;
        const col = ['#29d3ff', '#ffb02e', '#3dffa8', '#d65bff'][i];
        ctx.save();
        ctx.globalAlpha = i % 2 ? 0.22 : 0.38;
        const bg2 = ctx.createLinearGradient(mx, 0, mx + mw, 0);
        bg2.addColorStop(0, '#0b0618');
        bg2.addColorStop(0.5, '#1d1236');
        bg2.addColorStop(1, '#090514');
        ctx.fillStyle = bg2;
        rrect(ctx, mx, my, mw, mh2, 16);
        ctx.fill();
        // 화면 (은은한 빛)
        const sx = mx + mw * 0.12;
        const sy = my + mh2 * 0.16;
        const sw = mw * 0.76;
        const sh = mh2 * 0.46;
        const sg = ctx.createLinearGradient(0, sy, 0, sy + sh);
        sg.addColorStop(0, rgba(col, 0.28));
        sg.addColorStop(1, rgba(col, 0.06));
        ctx.fillStyle = sg;
        rrect(ctx, sx, sy, sw, sh, 10);
        ctx.fill();
        ctx.strokeStyle = rgba(col, 0.7);
        ctx.lineWidth = 2;
        ctx.shadowColor = col;
        ctx.shadowBlur = 20;
        ctx.stroke();
        // 간판 전구
        for (let k = 0; k < 10; k++) {
          const on = (k + Math.floor(t * 5) + i) % 3 === 0;
          ctx.fillStyle = on ? '#fff3c4' : rgba(col, 0.4);
          ctx.beginPath();
          ctx.arc(mx + mw * (0.1 + k * 0.089), my + mh2 * 0.07, 2.5, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      });
      // 보케
      ctx.globalCompositeOperation = 'lighter';
      for (const o of bokeh) {
        const x = o.x * w + Math.sin(t * 0.2 * o.s + o.r) * 20;
        const y = o.y * h;
        const rg = ctx.createRadialGradient(x, y, 0, x, y, o.r);
        const a = 0.1 + 0.06 * Math.sin(t * o.s + o.r);
        rg.addColorStop(0, rgba(o.c, a));
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(x, y, o.r, 0, TAU);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      // 바닥 반사
      const fy = g.y0 + g.ch * 0.97;
      const fl = ctx.createLinearGradient(0, fy, 0, h);
      fl.addColorStop(0, 'rgba(40,16,80,.9)');
      fl.addColorStop(1, 'rgba(8,3,20,1)');
      ctx.fillStyle = fl;
      ctx.fillRect(0, fy, w, h - fy);
      const rg2 = ctx.createRadialGradient(w / 2, fy, 0, w / 2, fy, g.cw * 0.9);
      rg2.addColorStop(0, `rgba(255,61,139,${0.35 + st.fever * 0.2})`);
      rg2.addColorStop(1, 'rgba(255,61,139,0)');
      ctx.fillStyle = rg2;
      ctx.fillRect(0, fy - g.cw * 0.2, w, h);
    }

    /* ---------- 그리기: 기계 ---------- */
    function feverCol(i) { return NEON[(i + Math.floor(t * 6)) % NEON.length]; }

    function drawCabinetBody(ctx) {
      const g = G();
      const top = g.y0 + g.mh * 0.5;
      const hh = g.y0 + g.ch - top;
      // 그림자
      ctx.fillStyle = 'rgba(0,0,0,.5)';
      ctx.beginPath();
      ctx.ellipse(g.x0 + g.cw / 2, g.y0 + g.ch, g.cw * 0.56, g.ch * 0.025, 0, 0, TAU);
      ctx.fill();
      const gr = ctx.createLinearGradient(g.x0, 0, g.x0 + g.cw, 0);
      gr.addColorStop(0, '#4a0b4f');
      gr.addColorStop(0.06, '#a3157a');
      gr.addColorStop(0.16, '#ff4fa8');
      gr.addColorStop(0.3, '#e02c8c');
      gr.addColorStop(0.7, '#c21d7d');
      gr.addColorStop(0.88, '#e8399a');
      gr.addColorStop(0.95, '#8c1268');
      gr.addColorStop(1, '#3f0843');
      ctx.fillStyle = gr;
      rrect(ctx, g.x0, top, g.cw, hh, g.cw * 0.05);
      ctx.fill();
      // 크롬 테두리
      ctx.strokeStyle = 'rgba(255,220,240,.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // 세로 광택
      ctx.save();
      rrect(ctx, g.x0, top, g.cw, hh, g.cw * 0.05);
      ctx.clip();
      const sh = ctx.createLinearGradient(g.x0, 0, g.x0 + g.cw * 0.25, 0);
      sh.addColorStop(0, 'rgba(255,255,255,0)');
      sh.addColorStop(0.5, 'rgba(255,255,255,.22)');
      sh.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sh;
      ctx.fillRect(g.x0 + g.cw * 0.04, top, g.cw * 0.12, hh);
      // 하단 줄무늬
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.08 - i * 0.02})`;
        ctx.fillRect(g.x0, g.y0 + g.ch - g.bh * (0.12 + i * 0.07), g.cw, g.bh * 0.03);
      }
      ctx.restore();
    }

    function drawMarquee(ctx) {
      const g = G();
      const mx = g.x0 - g.cw * 0.025;
      const mw = g.cw * 1.05;
      const my = g.y0;
      const mh = g.mh;
      // 몸체
      const gr = ctx.createLinearGradient(0, my, 0, my + mh);
      gr.addColorStop(0, '#ff7cc2');
      gr.addColorStop(0.15, '#d92185');
      gr.addColorStop(1, '#7b0f62');
      ctx.fillStyle = gr;
      rrect(ctx, mx, my, mw, mh, mh * 0.3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,230,245,.7)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // 패널
      const ix = mx + mh * 0.2;
      const iy = my + mh * 0.18;
      const iw = mw - mh * 0.4;
      const ih = mh * 0.64;
      const pg = ctx.createLinearGradient(0, iy, 0, iy + ih);
      const err = st.marq.mode === 'error';
      pg.addColorStop(0, err ? '#3a0410' : '#160636');
      pg.addColorStop(1, err ? '#18020a' : '#07021a');
      ctx.fillStyle = pg;
      rrect(ctx, ix, iy, iw, ih, ih * 0.3);
      ctx.fill();
      // 전구
      const per = 2 * (iw + ih);
      const nb = Math.max(16, Math.floor(per / Math.max(9, mh * 0.16)));
      const br = Math.max(1.8, mh * 0.04);
      for (let i = 0; i < nb; i++) {
        let d = (i / nb) * per;
        let x;
        let y;
        if (d < iw) { x = ix + d; y = iy - mh * 0.08; } else if ((d -= iw) < ih) { x = ix + iw + mh * 0.08; y = iy + d; } else if ((d -= ih) < iw) { x = ix + iw - d; y = iy + ih + mh * 0.08; } else { d -= iw; x = ix - mh * 0.08; y = iy + ih - d; }
        const speed = st.fever > 0 ? 18 : st.marq.mode === 'win' ? 14 : 7;
        const on = err ? Math.floor(t * 6) % 2 === 0 : (i + Math.floor(t * speed)) % 3 === 0;
        const col = err ? '#ff2a2a' : st.fever > 0 || st.marq.mode === 'win' ? feverCol(i) : (i % 2 ? '#ffe14d' : '#fff3c4');
        if (on) {
          ctx.fillStyle = rgba(col.startsWith('#') ? col : '#ffffff', 0.35);
          ctx.beginPath();
          ctx.arc(x, y, br * 2.6, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = on ? '#fffbe8' : 'rgba(120,60,90,.8)';
        ctx.beginPath();
        ctx.arc(x, y, br, 0, TAU);
        ctx.fill();
      }
      // 글자
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const cx = ix + iw / 2;
      let fs = ih * 0.5;
      ctx.font = `900 italic ${fs}px ${FONT}`;
      while (ctx.measureText(st.marq.text).width > iw * 0.86 && fs > 8) { fs -= 1; ctx.font = `900 italic ${fs}px ${FONT}`; }
      const tg = ctx.createLinearGradient(0, iy + ih * 0.15, 0, iy + ih * 0.6);
      if (err) { tg.addColorStop(0, '#ffd0d0'); tg.addColorStop(1, '#ff2a2a'); } else if (st.fever > 0 || st.marq.mode === 'win') {
        const c1 = feverCol(0);
        const c2 = feverCol(3);
        tg.addColorStop(0, '#ffffff'); tg.addColorStop(0.4, c1); tg.addColorStop(1, c2);
      } else { tg.addColorStop(0, '#fff7d6'); tg.addColorStop(0.5, '#ffd23f'); tg.addColorStop(1, '#ff7a2e'); }
      ctx.shadowColor = err ? '#ff0000' : '#ff3d8b';
      ctx.shadowBlur = 16 + Math.sin(t * 4) * 4;
      ctx.lineWidth = Math.max(2, fs * 0.12);
      ctx.strokeStyle = 'rgba(60,0,40,.9)';
      const ty = iy + ih * (st.marq.sub ? 0.4 : 0.52);
      ctx.strokeText(st.marq.text, cx, ty);
      ctx.fillStyle = tg;
      ctx.fillText(st.marq.text, cx, ty);
      if (st.marq.sub) {
        ctx.shadowBlur = 8;
        ctx.shadowColor = '#29d3ff';
        ctx.font = `800 ${Math.max(8, ih * 0.2)}px ${FONT}`;
        ctx.fillStyle = '#bff3ff';
        ctx.fillText(st.marq.sub, cx, iy + ih * 0.8);
      }
      ctx.restore();
      // 경광등
      if (st.beacon > 0 || st.alarm > 0) {
        const col = st.alarm > 0 ? '#ff2a2a' : st.beaconCol;
        const bx = mx + mw / 2;
        const by = my + 2;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const ang = t * 5;
        for (const off of [0, Math.PI]) {
          const a = ang + off;
          const len = Math.max(view.w, view.h) * 1.2;
          const gr2 = ctx.createRadialGradient(bx, by, 0, bx, by, len);
          gr2.addColorStop(0, rgba(col, 0.35));
          gr2.addColorStop(1, rgba(col, 0));
          ctx.fillStyle = gr2;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.arc(bx, by, len, a - 0.25, a + 0.25);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
        const dome = ctx.createRadialGradient(bx - 3, by - 4, 1, bx, by, mh * 0.2);
        dome.addColorStop(0, '#ffffff');
        dome.addColorStop(0.4, col);
        dome.addColorStop(1, shade(col, -0.5));
        ctx.fillStyle = dome;
        ctx.beginPath();
        ctx.arc(bx, by, mh * 0.17, Math.PI, TAU);
        ctx.fill();
      }
    }

    function glassPath(ctx) {
      const g = G();
      rrect(ctx, g.gx, g.gy, g.gw, g.gh, Math.max(6, g.gw * 0.025));
    }

    function drawInterior(ctx) {
      const g = G();
      const r = g.r;
      // 뒷벽
      const bg = ctx.createLinearGradient(0, g.gy, 0, g.gy + g.gh);
      bg.addColorStop(0, '#2a1563');
      bg.addColorStop(0.5, '#1b0d44');
      bg.addColorStop(1, '#0f0628');
      ctx.fillStyle = bg;
      ctx.fillRect(g.gx, g.gy, g.gw, g.gh);
      // 별 무늬
      ctx.fillStyle = 'rgba(255,255,255,.05)';
      const step2 = Math.max(18, g.gw / 12);
      for (let yy = g.gy + step2 / 2, row = 0; yy < g.floorY; yy += step2, row++) {
        for (let xx = g.gx + (row % 2 ? step2 / 2 : 0); xx < g.gx + g.gw; xx += step2) {
          star(ctx, xx, yy, step2 * 0.12, step2 * 0.05, 4, 0);
          ctx.fill();
        }
      }
      // 천장 LED 조명
      const top = g.gy;
      const lg = ctx.createLinearGradient(0, top, 0, g.floorY);
      lg.addColorStop(0, 'rgba(255,240,255,.22)');
      lg.addColorStop(0.5, 'rgba(255,200,255,.06)');
      lg.addColorStop(1, 'rgba(255,200,255,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(g.gx + g.gw * 0.1, top);
      ctx.lineTo(g.gx + g.gw * 0.9, top);
      ctx.lineTo(g.gx + g.gw, g.floorY);
      ctx.lineTo(g.gx, g.floorY);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.shadowColor = '#ffd6f5';
      ctx.shadowBlur = 14;
      ctx.fillRect(g.gx + g.gw * 0.08, top + 2, g.gw * 0.84, 3);
      ctx.shadowBlur = 0;
      // 캡슐 더미 뒤 은은한 빛
      const pg2 = ctx.createRadialGradient(g.guardX + (g.gx + g.gw - g.guardX) / 2, g.floorY, 0, g.guardX + (g.gx + g.gw - g.guardX) / 2, g.floorY, g.gw * 0.6);
      pg2.addColorStop(0, 'rgba(255,90,200,.28)');
      pg2.addColorStop(1, 'rgba(255,90,200,0)');
      ctx.fillStyle = pg2;
      ctx.fillRect(g.gx, g.gy, g.gw, g.gh);
      // 출구 칸 뒷벽 + EXIT 표시
      const eg = ctx.createLinearGradient(g.gx, 0, g.guardX, 0);
      eg.addColorStop(0, 'rgba(41,211,255,.10)');
      eg.addColorStop(1, 'rgba(41,211,255,.04)');
      ctx.fillStyle = eg;
      ctx.fillRect(g.gx, g.gy, g.chuteW, g.floorY - g.gy);
      const sy = g.rim - r * 2.4;
      const sw = Math.min(g.chuteW * 0.8, r * 3.2);
      const sh = Math.max(14, r * 0.95);
      ctx.save();
      ctx.shadowColor = '#3dffa8';
      ctx.shadowBlur = 12;
      ctx.strokeStyle = '#3dffa8';
      ctx.lineWidth = 2;
      rrect(ctx, g.homeX - sw / 2, sy - sh / 2, sw, sh, sh * 0.3);
      ctx.stroke();
      ctx.fillStyle = 'rgba(61,255,168,.12)';
      ctx.fill();
      ctx.fillStyle = '#c9ffe6';
      ctx.font = `900 ${sh * 0.62}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('EXIT', g.homeX, sy + 1);
      const ay = sy + sh * 0.9 + Math.abs(Math.sin(t * 4)) * r * 0.4;
      ctx.fillStyle = '#3dffa8';
      ctx.beginPath();
      ctx.moveTo(g.homeX - r * 0.4, ay);
      ctx.lineTo(g.homeX + r * 0.4, ay);
      ctx.lineTo(g.homeX, ay + r * 0.4);
      ctx.fill();
      ctx.restore();
      // 바닥 단
      const fg = ctx.createLinearGradient(0, g.floorY, 0, g.gy + g.gh);
      fg.addColorStop(0, '#5a2a9c');
      fg.addColorStop(1, '#1d0b40');
      ctx.fillStyle = fg;
      ctx.fillRect(g.guardX, g.floorY, g.gx + g.gw - g.guardX, g.gy + g.gh - g.floorY);
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.fillRect(g.guardX, g.floorY, g.gx + g.gw - g.guardX, 1.5);
      // 출구 구멍
      const hg = ctx.createLinearGradient(0, g.floorY - 4, 0, g.gy + g.gh);
      hg.addColorStop(0, '#000');
      hg.addColorStop(1, '#0a1020');
      ctx.fillStyle = hg;
      ctx.fillRect(g.gx, g.floorY, g.chuteW, g.gy + g.gh - g.floorY);
      ctx.strokeStyle = 'rgba(61,255,168,.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(g.gx, g.floorY);
      ctx.lineTo(g.guardX, g.floorY);
      ctx.stroke();
    }

    function drawRail(ctx) {
      const g = G();
      const r = g.r;
      // 뒤 레일
      ctx.fillStyle = 'rgba(150,160,190,.35)';
      ctx.fillRect(g.gx, g.railY - r * 0.55, g.gw, r * 0.12);
      // 앞 레일
      const rg = ctx.createLinearGradient(0, g.railY - r * 0.15, 0, g.railY + r * 0.15);
      rg.addColorStop(0, '#f4f6fb');
      rg.addColorStop(0.5, '#8a93a8');
      rg.addColorStop(1, '#3b4252');
      ctx.fillStyle = rg;
      ctx.fillRect(g.gx, g.railY - r * 0.14, g.gw, r * 0.28);
      // 캐리지
      const cx = claw.x;
      const cw = r * 2.1;
      const cy = g.railY - r * 0.45;
      const chh = r * 0.45 + g.carH;
      const cg = ctx.createLinearGradient(cx - cw / 2, 0, cx + cw / 2, 0);
      const hot = st.heat;
      cg.addColorStop(0, hot > 0.1 ? shade('#ff3b1f', -0.4) : '#3b4252');
      cg.addColorStop(0.35, hot > 0.1 ? '#ffb199' : '#e9eef7');
      cg.addColorStop(0.6, hot > 0.1 ? '#ff5a3a' : '#9aa3b8');
      cg.addColorStop(1, '#2b3040');
      ctx.fillStyle = cg;
      rrect(ctx, cx - cw / 2, cy, cw, chh, r * 0.18);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.4)';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (hot > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const hg = ctx.createRadialGradient(cx, cy + chh / 2, 0, cx, cy + chh / 2, r * 2.5);
        hg.addColorStop(0, `rgba(255,80,20,${0.6 * hot})`);
        hg.addColorStop(1, 'rgba(255,80,20,0)');
        ctx.fillStyle = hg;
        ctx.fillRect(cx - r * 3, cy - r * 2, r * 6, r * 5);
        ctx.restore();
      }
      // LED 줄
      const led = claw.power > 0 ? '#ffd23f' : st.fever > 0 ? feverCol(1) : '#29d3ff';
      ctx.fillStyle = led;
      ctx.shadowColor = led;
      ctx.shadowBlur = 8;
      ctx.fillRect(cx - cw * 0.35, cy + chh * 0.35, cw * 0.7, Math.max(2, r * 0.1));
      ctx.shadowBlur = 0;
    }

    function chrome(ctx, x0, x1) {
      const gr = ctx.createLinearGradient(x0, 0, x1, 0);
      gr.addColorStop(0, '#4a5163');
      gr.addColorStop(0.35, '#f1f4fa');
      gr.addColorStop(0.55, '#a3abbf');
      gr.addColorStop(1, '#353b4a');
      return gr;
    }

    function drawClaw(ctx) {
      const g = G();
      const r = g.r;
      const P = clawPose();
      ctx.save();
      ctx.translate(P.px, P.py);
      ctx.rotate(-claw.th);
      const L = P.L;
      // 케이블
      ctx.strokeStyle = '#cfd5e2';
      ctx.lineWidth = Math.max(1.5, r * 0.09);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, L - r * 0.45);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(60,70,90,.7)';
      ctx.setLineDash([2, 3]);
      ctx.lineDashOffset = -L * 0.5;
      ctx.stroke();
      ctx.setLineDash([]);
      // 파워업 오라
      if (claw.power > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const ag = ctx.createRadialGradient(0, L + r, 0, 0, L + r, r * 3);
        ag.addColorStop(0, `rgba(255,210,63,${0.45 * claw.power})`);
        ag.addColorStop(1, 'rgba(255,210,63,0)');
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.arc(0, L + r, r * 3, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = `rgba(255,240,170,${0.8 * claw.power})`;
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 3; i++) {
          const a0 = t * 7 + i * 2.1;
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = a0 + k * 0.35;
            const rad = r * (1.6 + (k % 2) * 0.5);
            const x = Math.cos(a) * rad;
            const y = L + r + Math.sin(a) * rad;
            if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
      const gold = claw.power > 0;
      const armCol = gold ? '#ffd86b' : '#d9dfeb';
      const armDark = gold ? '#7a4d00' : '#262b38';
      // 뒤 집게발
      const backLen = lerp(1.55, 1.15, claw.open) * r;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = armDark;
      ctx.lineWidth = r * 0.26;
      ctx.beginPath();
      ctx.moveTo(0, L + 0.35 * r);
      ctx.quadraticCurveTo(r * 0.1, L + 0.35 * r + backLen * 0.6, 0, L + 0.35 * r + backLen);
      ctx.stroke();
      ctx.strokeStyle = gold ? '#b88a1d' : '#6f788d';
      ctx.lineWidth = r * 0.16;
      ctx.stroke();
      // 허브
      ctx.fillStyle = chrome(ctx, -r * 0.4, r * 0.4);
      rrect(ctx, -r * 0.36, L - r * 0.5, r * 0.72, r * 0.24, r * 0.06);
      ctx.fill();
      const hubG = gold
        ? (() => { const gr = ctx.createLinearGradient(-r * 0.75, 0, r * 0.75, 0); gr.addColorStop(0, '#7a4d00'); gr.addColorStop(0.35, '#fff1b3'); gr.addColorStop(0.6, '#ffc21f'); gr.addColorStop(1, '#6b4100'); return gr; })()
        : chrome(ctx, -r * 0.75, r * 0.75);
      ctx.fillStyle = hubG;
      rrect(ctx, -r * 0.74, L - r * 0.3, r * 1.48, r * 0.78, r * 0.22);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.45)';
      ctx.lineWidth = 1;
      ctx.stroke();
      const led = claw.nerf ? '#ff4d4d' : gold ? '#fff2a8' : st.fever > 0 ? feverCol(2) : '#29d3ff';
      ctx.fillStyle = led;
      ctx.shadowColor = led;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(0, L + r * 0.08, r * 0.13, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;
      // 앞 집게발 두 개
      for (const a of P.arms) {
        const path = () => {
          ctx.beginPath();
          ctx.moveTo(a.hx, a.hy);
          ctx.lineTo(a.kx, a.ky);
          ctx.lineTo(a.tx, a.ty);
        };
        path();
        ctx.strokeStyle = armDark;
        ctx.lineWidth = r * 0.32;
        ctx.stroke();
        path();
        ctx.strokeStyle = armCol;
        ctx.lineWidth = r * 0.2;
        ctx.stroke();
        path();
        ctx.strokeStyle = 'rgba(255,255,255,.75)';
        ctx.lineWidth = r * 0.05;
        ctx.stroke();
        // 고무 팁
        ctx.fillStyle = '#ff3d8b';
        ctx.beginPath();
        ctx.arc(a.tx, a.ty, r * 0.15, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.6)';
        ctx.beginPath();
        ctx.arc(a.tx - r * 0.04, a.ty - r * 0.05, r * 0.05, 0, TAU);
        ctx.fill();
        // 관절
        ctx.fillStyle = chrome(ctx, a.hx - r * 0.12, a.hx + r * 0.12);
        ctx.beginPath();
        ctx.arc(a.hx, a.hy, r * 0.13, 0, TAU);
        ctx.fill();
        ctx.fillStyle = armDark;
        ctx.beginPath();
        ctx.arc(a.kx, a.ky, r * 0.08, 0, TAU);
        ctx.fill();
      }
      if (claw.nerf) {
        ctx.font = `900 ${r * 0.45}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ff4d4d';
        ctx.fillText('약', r * 1.0, L - r * 0.2);
      }
      ctx.restore();
      // 레이저
      if (st.laser > 0) {
        const tip = P.W(0, L + r * 0.5);
        ctx.save();
        ctx.globalAlpha = st.laser;
        ctx.strokeStyle = 'rgba(255,40,60,.9)';
        ctx.shadowColor = '#ff2040';
        ctx.shadowBlur = 10;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(tip.x, tip.y);
        ctx.lineTo(tip.x, g.floorY);
        ctx.stroke();
        const yy = Math.min(g.floorY, laserHitY(tip.x));
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(tip.x, yy, r * 0.7, t * 3, t * 3 + Math.PI * 1.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(tip.x - r, yy); ctx.lineTo(tip.x + r, yy);
        ctx.moveTo(tip.x, yy - r); ctx.lineTo(tip.x, yy + r);
        ctx.stroke();
        ctx.restore();
      }
    }
    function laserHitY(x) {
      let y = G().floorY;
      for (const c of caps) if (!c.gone && !c.held && Math.abs(c.x - x) < G().r) y = Math.min(y, c.y - Math.sqrt(G().r ** 2 - (c.x - x) ** 2));
      return y;
    }

    function drawCaps(ctx) {
      const r = G().r;
      for (const c of caps) {
        if (c.gone) continue;
        ctx.drawImage(c.sprite, c.x - r - 2, c.y - r - 2, r * 2 + 4, r * 2 + 4);
        if (c.glow) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const gg = ctx.createRadialGradient(c.x, c.y, r * 0.5, c.x, c.y, r * 2);
          gg.addColorStop(0, rgba('#ffe14d', 0.5 * c.glow));
          gg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = gg;
          ctx.beginPath();
          ctx.arc(c.x, c.y, r * 2, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    function drawGuardAndGlass(ctx) {
      const g = G();
      // 출구 칸막이 (아크릴)
      ctx.fillStyle = 'rgba(160,230,255,.16)';
      ctx.fillRect(g.guardX - 3, g.rim, 6, g.floorY - g.rim);
      ctx.strokeStyle = 'rgba(200,245,255,.9)';
      ctx.lineWidth = 2;
      ctx.shadowColor = '#29d3ff';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(g.guardX - 3, g.floorY);
      ctx.lineTo(g.guardX - 3, g.rim);
      ctx.lineTo(g.guardX + 3, g.rim);
      ctx.lineTo(g.guardX + 3, g.floorY);
      ctx.stroke();
      ctx.shadowBlur = 0;
      // 피버 조명
      if (st.fever > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const a = Math.min(1, st.fever);
        for (let i = 0; i < 6; i++) {
          const bx = g.gx + (g.gw * (i + 0.5)) / 6;
          const sw = Math.sin(t * 1.8 + i * 1.3) * g.gw * 0.35;
          const col = feverCol(i);
          const bgr = ctx.createLinearGradient(bx, g.gy, bx + sw, g.floorY);
          bgr.addColorStop(0, rgba(col, 0.5 * a));
          bgr.addColorStop(1, rgba(col, 0));
          ctx.fillStyle = bgr;
          ctx.beginPath();
          ctx.moveTo(bx - 4, g.gy);
          ctx.lineTo(bx + 4, g.gy);
          ctx.lineTo(bx + sw + g.gw * 0.09, g.floorY);
          ctx.lineTo(bx + sw - g.gw * 0.09, g.floorY);
          ctx.fill();
        }
        ctx.restore();
      }
      // 유리 반사
      ctx.save();
      glassPath(ctx);
      ctx.clip();
      ctx.fillStyle = `rgba(255,255,255,${0.06 + st.glassShine * 0.12})`;
      ctx.beginPath();
      ctx.moveTo(g.gx + g.gw * 0.12, g.gy);
      ctx.lineTo(g.gx + g.gw * 0.32, g.gy);
      ctx.lineTo(g.gx + g.gw * 0.08, g.gy + g.gh);
      ctx.lineTo(g.gx - g.gw * 0.12, g.gy + g.gh);
      ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${0.035 + st.glassShine * 0.08})`;
      ctx.beginPath();
      ctx.moveTo(g.gx + g.gw * 0.4, g.gy);
      ctx.lineTo(g.gx + g.gw * 0.46, g.gy);
      ctx.lineTo(g.gx + g.gw * 0.22, g.gy + g.gh);
      ctx.lineTo(g.gx + g.gw * 0.16, g.gy + g.gh);
      ctx.fill();
      const tg = ctx.createLinearGradient(0, g.gy, 0, g.gy + g.gh * 0.25);
      tg.addColorStop(0, 'rgba(255,255,255,.1)');
      tg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = tg;
      ctx.fillRect(g.gx, g.gy, g.gw, g.gh * 0.25);
      if (st.glassShine > 0) {
        const sx = g.gx + ((t * 0.7) % 1.4 - 0.2) * g.gw;
        const sg = ctx.createLinearGradient(sx - 40, 0, sx + 40, 0);
        sg.addColorStop(0, 'rgba(255,255,255,0)');
        sg.addColorStop(0.5, `rgba(255,255,255,${0.35 * st.glassShine})`);
        sg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sg;
        ctx.fillRect(g.gx, g.gy, g.gw, g.gh);
      }
      ctx.restore();
    }

    function drawFrame(ctx) {
      const g = G();
      const rad = Math.max(6, g.gw * 0.025);
      // 크롬 프레임
      ctx.save();
      ctx.lineWidth = Math.max(4, g.frame * 0.35);
      ctx.strokeStyle = chrome(ctx, g.gx - g.frame, g.gx + g.gw + g.frame);
      glassPath(ctx);
      ctx.stroke();
      // 네온 튜브
      const col = st.alarm > 0 && Math.floor(t * 8) % 2 ? '#ff2a2a' : st.fever > 0 ? feverCol(0) : '#29d3ff';
      ctx.shadowColor = col;
      ctx.shadowBlur = 18 + Math.sin(t * 3) * 5;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.5;
      rrect(ctx, g.gx - g.frame * 0.42, g.gy - g.frame * 0.3, g.gw + g.frame * 0.84, g.gh + g.frame * 0.6, rad + 4);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.8)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
      void rad;
    }

    function drawDeck(ctx) {
      const g = G();
      const r = g.r;
      const dy = g.deckY;
      const dh = g.dh;
      // 데크 상판
      const dg = ctx.createLinearGradient(0, dy, 0, dy + dh);
      dg.addColorStop(0, '#ff8ccb');
      dg.addColorStop(0.12, '#c41f84');
      dg.addColorStop(1, '#6d0c57');
      ctx.fillStyle = dg;
      rrect(ctx, g.x0 + 4, dy, g.cw - 8, dh, dh * 0.18);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.fillRect(g.x0 + 10, dy + 1, g.cw - 20, 1.5);
      // 출구 통로(아크릴 기둥)
      const tx = g.gx;
      const tw = g.chuteW;
      const ty = g.gy + g.gh;
      const tb = g.doorTop;
      ctx.fillStyle = 'rgba(10,20,40,.75)';
      ctx.fillRect(tx, ty, tw, tb - ty);
      ctx.fillStyle = 'rgba(120,220,255,.08)';
      ctx.fillRect(tx, ty, tw, tb - ty);
      ctx.strokeStyle = 'rgba(160,235,255,.6)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(tx + 1, ty, tw - 2, tb - ty);
      if (st.chuteCap) {
        const cy = lerp(g.floorY, g.doorCY, st.chuteCap.k);
        drawCapsule(ctx, g.homeX, cy, r, st.chuteCap.cap);
      }
      ctx.fillStyle = 'rgba(255,255,255,.12)';
      ctx.fillRect(tx + tw * 0.15, ty, tw * 0.1, tb - ty);
      // 조이스틱
      const cx0 = g.guardX + (g.x0 + g.cw - g.guardX) * 0.28;
      const jy = dy + dh * 0.62;
      ctx.fillStyle = '#1a0a24';
      ctx.beginPath();
      ctx.ellipse(cx0, jy, r * 1.1, r * 0.38, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.3)';
      ctx.stroke();
      const tilt = clamp(claw.vx / (g.gw * 0.9), -1, 1) + (st.dance > 0 ? Math.sin(t * 20) * 0.6 : 0);
      const len = Math.min(dh * 0.75, r * 2.4);
      const kx = cx0 + tilt * len * 0.5;
      const ky = jy - len * Math.cos(tilt * 0.5);
      ctx.strokeStyle = chrome(ctx, cx0 - 4, cx0 + 4);
      ctx.lineWidth = Math.max(3, r * 0.22);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx0, jy);
      ctx.lineTo(kx, ky);
      ctx.stroke();
      const br = Math.max(6, r * 0.55);
      const bgr = ctx.createRadialGradient(kx - br * 0.35, ky - br * 0.4, br * 0.1, kx, ky, br);
      bgr.addColorStop(0, '#ffd0d0');
      bgr.addColorStop(0.4, '#ff3a3a');
      bgr.addColorStop(1, '#8a0010');
      ctx.fillStyle = bgr;
      ctx.beginPath();
      ctx.arc(kx, ky, br, 0, TAU);
      ctx.fill();
      // 버튼
      const bx = g.guardX + (g.x0 + g.cw - g.guardX) * 0.6;
      const by = dy + dh * 0.55;
      const bR = Math.max(9, Math.min(dh * 0.32, r * 1.0));
      const press = st.pressed;
      ctx.fillStyle = '#3a0a2c';
      ctx.beginPath();
      ctx.ellipse(bx, by + bR * 0.3, bR * 1.2, bR * 0.55, 0, 0, TAU);
      ctx.fill();
      const lit = press > 0 || Math.sin(t * 5) > 0.3;
      const btnCol = lit ? '#3dffa8' : '#1c9a63';
      if (lit) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const lg = ctx.createRadialGradient(bx, by, 0, bx, by, bR * 2.6);
        lg.addColorStop(0, 'rgba(61,255,168,.45)');
        lg.addColorStop(1, 'rgba(61,255,168,0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(bx, by, bR * 2.6, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      const off = press * bR * 0.18;
      const bgr2 = ctx.createRadialGradient(bx - bR * 0.3, by - bR * 0.35 + off, bR * 0.1, bx, by + off, bR);
      bgr2.addColorStop(0, '#ffffff');
      bgr2.addColorStop(0.35, btnCol);
      bgr2.addColorStop(1, shade('#3dffa8', -0.6));
      ctx.fillStyle = bgr2;
      ctx.beginPath();
      ctx.ellipse(bx, by + off, bR, bR * 0.72, 0, 0, TAU);
      ctx.fill();
      // 코인 투입구
      const sx = g.guardX + (g.x0 + g.cw - g.guardX) * 0.86;
      const sy = dy + dh * 0.5;
      const sw = Math.max(14, r * 1.1);
      const shh = Math.max(20, dh * 0.6);
      ctx.fillStyle = chrome(ctx, sx - sw / 2, sx + sw / 2);
      rrect(ctx, sx - sw / 2, sy - shh / 2, sw, shh, 4);
      ctx.fill();
      ctx.fillStyle = st.slotGlow > 0 ? '#ffe14d' : '#ff8a3d';
      ctx.shadowColor = '#ffb02e';
      ctx.shadowBlur = 8 + st.slotGlow * 20;
      ctx.fillRect(sx - 1.5, sy - shh * 0.3, 3, shh * 0.6);
      ctx.shadowBlur = 0;
      g.slot = { x: sx, y: sy };
      g.btn = { x: bx, y: by };
    }

    function drawBase(ctx) {
      const g = G();
      const r = g.r;
      // 상품 문
      const dx = g.gx + 3;
      const dw = g.chuteW - 6;
      ctx.fillStyle = '#05020c';
      rrect(ctx, dx, g.doorTop, dw, g.doorH, 8);
      ctx.fill();
      ctx.strokeStyle = chrome(ctx, dx, dx + dw);
      ctx.lineWidth = 3;
      ctx.stroke();
      // 문 플랩
      const fo = st.doorOpen;
      const fh = g.doorH * (1 - fo * 0.85);
      const fg = ctx.createLinearGradient(0, g.doorTop, 0, g.doorTop + fh);
      fg.addColorStop(0, 'rgba(60,30,90,.95)');
      fg.addColorStop(1, 'rgba(30,10,50,.95)');
      ctx.fillStyle = fg;
      rrect(ctx, dx + 3, g.doorTop + 3, dw - 6, Math.max(4, fh - 6), 6);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.12)';
      ctx.fillRect(dx + 6, g.doorTop + 5, dw - 12, 2);
      if (fh > g.doorH * 0.4) {
        ctx.fillStyle = 'rgba(255,220,240,.85)';
        ctx.font = `900 ${Math.max(8, Math.min(dw * 0.2, g.doorH * 0.2))}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('PUSH', dx + dw / 2, g.doorTop + fh * 0.55);
      }
      ctx.fillStyle = '#ffe14d';
      ctx.font = `900 ${Math.max(8, g.bh * 0.11)}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('▼ PRIZE ▼', dx + dw / 2, g.baseY + g.bh * 0.08);
      if (st.prize && !st.rev) drawCapsule(ctx, st.prize.x, st.prize.y, r, st.prize.cap);
      // 크레딧 LED
      const lx = g.guardX + (g.x0 + g.cw - g.guardX) * 0.15;
      const lw = (g.x0 + g.cw - g.guardX) * 0.5;
      const ly = g.baseY + g.bh * 0.22;
      const lh = Math.max(18, g.bh * 0.3);
      ctx.fillStyle = '#0a0410';
      rrect(ctx, lx, ly, lw, lh, 6);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.2)';
      ctx.stroke();
      ctx.fillStyle = '#ff9f2e';
      ctx.shadowColor = '#ff7a00';
      ctx.shadowBlur = 8;
      ctx.font = `800 ${lh * 0.5}px ui-monospace, Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`CREDIT ${String(credits).padStart(2, '0')}`, lx + lw / 2, ly + lh / 2 + 1);
      ctx.shadowBlur = 0;
      // 스피커 그릴
      const gx2 = lx + lw + (g.x0 + g.cw - lx - lw) * 0.2;
      const gw2 = (g.x0 + g.cw - lx - lw) * 0.6;
      ctx.fillStyle = 'rgba(30,0,30,.55)';
      const dot = Math.max(2, g.bh * 0.04);
      for (let yy = ly; yy < ly + lh * 1.8; yy += dot * 2.4) {
        for (let xx = gx2; xx < gx2 + gw2; xx += dot * 2.4) {
          ctx.beginPath();
          ctx.arc(xx, yy, dot * 0.7, 0, TAU);
          ctx.fill();
        }
      }
      // 하단 네온 라인
      const col = st.fever > 0 ? feverCol(4) : '#29d3ff';
      ctx.strokeStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 12;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(g.x0 + g.cw * 0.06, g.y0 + g.ch - g.bh * 0.12);
      ctx.lineTo(g.x0 + g.cw * 0.94, g.y0 + g.ch - g.bh * 0.12);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    /* ---------- 캐릭터 ---------- */
    function bubble(ctx, x, y, text, size, tail = 'left') {
      ctx.save();
      ctx.font = `800 ${size}px ${FONT}`;
      const tw = ctx.measureText(text).width + size * 1.2;
      const th = size * 2;
      const bx = clamp(x - tw / 2, 4, view.w - tw - 4);
      rrect(ctx, bx, y - th, tw, th, th * 0.45);
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(0,0,0,.4)';
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      const tx = clamp(x + (tail === 'left' ? -tw * 0.2 : tw * 0.2), bx + 12, bx + tw - 12);
      ctx.moveTo(tx - 6, y - 2);
      ctx.lineTo(tx + 6, y - 2);
      ctx.lineTo(tx + (tail === 'left' ? 10 : -10), y + size * 0.7);
      ctx.fill();
      ctx.fillStyle = '#2a1747';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + size * 0.6, y - th / 2 + 1);
      ctx.restore();
    }

    function drawCat(ctx) {
      const c = st.cat;
      if (!c) return;
      const g = G();
      const U = g.U * 0.17;
      const hx = g.x0 + U * 0.15 - (1 - c.k) * U * 2.2;
      const hy = g.gy + g.gh * 0.7;
      ctx.save();
      // 앞발
      const px = hx + U * 0.5 + c.paw * U * 0.75;
      const py = hy + U * 0.2 - c.paw * U * 0.1;
      ctx.fillStyle = '#ff9a3c';
      ctx.beginPath();
      ctx.ellipse((hx + px) / 2, (hy + py) / 2 + U * 0.15, Math.abs(px - hx) / 2 + U * 0.1, U * 0.16, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff1e0';
      ctx.beginPath();
      ctx.arc(px, py + U * 0.1, U * 0.22, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ff8fb1';
      ctx.beginPath();
      ctx.arc(px + U * 0.05, py + U * 0.13, U * 0.08, 0, TAU);
      ctx.fill();
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.arc(px + U * 0.12, py + U * 0.13 + i * U * 0.09, U * 0.035, 0, TAU);
        ctx.fill();
      }
      // 머리
      const hg = ctx.createRadialGradient(hx - U * 0.15, hy - U * 0.2, U * 0.1, hx, hy, U * 0.6);
      hg.addColorStop(0, '#ffc27a');
      hg.addColorStop(1, '#e8731c');
      ctx.fillStyle = hg;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(hx + s * U * 0.45, hy - U * 0.2);
        ctx.lineTo(hx + s * U * 0.42, hy - U * 0.75);
        ctx.lineTo(hx + s * U * 0.08, hy - U * 0.42);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.ellipse(hx, hy, U * 0.55, U * 0.48, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ff9fb8';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(hx + s * U * 0.38, hy - U * 0.3);
        ctx.lineTo(hx + s * U * 0.37, hy - U * 0.6);
        ctx.lineTo(hx + s * U * 0.16, hy - U * 0.4);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(160,60,0,.55)';
      ctx.lineWidth = U * 0.05;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(hx + i * U * 0.13, hy - U * 0.46);
        ctx.lineTo(hx + i * U * 0.1, hy - U * 0.3);
        ctx.stroke();
      }
      // 눈
      for (const s of [-1, 1]) {
        const ex = hx + s * U * 0.2;
        const ey = hy - U * 0.04;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.ellipse(ex, ey, U * 0.13, U * 0.15, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#1e7a3a';
        ctx.beginPath();
        ctx.ellipse(ex + U * 0.03, ey, U * 0.1, U * 0.13, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.ellipse(ex + U * 0.04, ey, U * 0.035, U * 0.11, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(ex, ey - U * 0.06, U * 0.035, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#ff6b9a';
      ctx.beginPath();
      ctx.moveTo(hx - U * 0.05, hy + U * 0.12);
      ctx.lineTo(hx + U * 0.05, hy + U * 0.12);
      ctx.lineTo(hx, hy + U * 0.18);
      ctx.fill();
      ctx.strokeStyle = '#7a3300';
      ctx.lineWidth = U * 0.025;
      ctx.beginPath();
      ctx.arc(hx - U * 0.05, hy + U * 0.19, U * 0.05, 0, Math.PI);
      ctx.arc(hx + U * 0.05, hy + U * 0.19, U * 0.05, 0, Math.PI);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.8)';
      for (const s of [-1, 1]) {
        for (let i = 0; i < 2; i++) {
          ctx.beginPath();
          ctx.moveTo(hx + s * U * 0.2, hy + U * 0.16 + i * U * 0.05);
          ctx.lineTo(hx + s * U * 0.6, hy + U * 0.12 + i * U * 0.1);
          ctx.stroke();
        }
      }
      ctx.restore();
      if (c.say) bubble(ctx, hx + U * 0.4, hy - U * 0.75, c.say, Math.max(12, U * 0.2), 'left');
    }

    function drawBoss(ctx) {
      const b = st.boss;
      if (!b) return;
      const g = G();
      const U = g.U * 0.22;
      const bx = view.w - U * 0.75 + (1 - b.k) * U * 2;
      const by = view.h - U * 0.55;
      ctx.save();
      // 몸
      ctx.fillStyle = '#1f2a4a';
      ctx.beginPath();
      ctx.moveTo(bx - U * 0.85, view.h + 4);
      ctx.quadraticCurveTo(bx - U * 0.8, by + U * 0.2, bx, by + U * 0.18);
      ctx.quadraticCurveTo(bx + U * 0.8, by + U * 0.2, bx + U * 0.85, view.h + 4);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(bx - U * 0.18, by + U * 0.2);
      ctx.lineTo(bx + U * 0.18, by + U * 0.2);
      ctx.lineTo(bx, by + U * 0.6);
      ctx.fill();
      ctx.fillStyle = '#e0243a';
      ctx.beginPath();
      ctx.moveTo(bx - U * 0.05, by + U * 0.22);
      ctx.lineTo(bx + U * 0.05, by + U * 0.22);
      ctx.lineTo(bx + U * 0.07, by + U * 0.55);
      ctx.lineTo(bx, by + U * 0.62);
      ctx.lineTo(bx - U * 0.07, by + U * 0.55);
      ctx.fill();
      // 머리
      const hy = by - U * 0.22;
      const hg = ctx.createRadialGradient(bx - U * 0.12, hy - U * 0.15, U * 0.05, bx, hy, U * 0.45);
      hg.addColorStop(0, '#ffe0c2');
      hg.addColorStop(1, '#e8a573');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.ellipse(bx, hy, U * 0.36, U * 0.42, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#1a1a22';
      ctx.beginPath();
      ctx.ellipse(bx, hy - U * 0.3, U * 0.36, U * 0.18, 0, Math.PI, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(bx + U * 0.06, hy - U * 0.3, U * 0.34, U * 0.1, -0.15, 0, TAU);
      ctx.fill();
      // 선글라스
      ctx.fillStyle = '#0b0b12';
      for (const s of [-1, 1]) {
        rrect(ctx, bx + s * U * 0.17 - U * 0.14, hy - U * 0.08, U * 0.28, U * 0.15, U * 0.05);
        ctx.fill();
      }
      ctx.fillRect(bx - U * 0.05, hy - U * 0.05, U * 0.1, U * 0.03);
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      for (const s of [-1, 1]) ctx.fillRect(bx + s * U * 0.17 - U * 0.1, hy - U * 0.06, U * 0.06, U * 0.025);
      // 콧수염 + 미소
      ctx.fillStyle = '#1a1a22';
      ctx.beginPath();
      ctx.ellipse(bx - U * 0.08, hy + U * 0.14, U * 0.1, U * 0.04, 0.3, 0, TAU);
      ctx.ellipse(bx + U * 0.08, hy + U * 0.14, U * 0.1, U * 0.04, -0.3, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#7a2b1a';
      ctx.lineWidth = U * 0.03;
      ctx.beginPath();
      ctx.arc(bx + U * 0.04, hy + U * 0.19, U * 0.1, 0.2, Math.PI - 0.6);
      ctx.stroke();
      ctx.restore();
      if (b.say) bubble(ctx, bx - U * 0.5, by - U * 0.75, b.say, Math.max(12, U * 0.15), 'right');
    }

    function drawKid(ctx) {
      const k = st.kid;
      if (!k) return;
      const g = G();
      const U = g.U * 0.2;
      const kx = g.gx + g.gw * 0.62;
      const ky = g.gy + g.gh + U * 0.75 - k.k * U * 0.6;
      ctx.save();
      // 입김 김서림
      const fog = ctx.createRadialGradient(kx, ky + U * 0.1, 0, kx, ky + U * 0.1, U * 0.9);
      fog.addColorStop(0, `rgba(230,240,255,${0.35 * k.k})`);
      fog.addColorStop(1, 'rgba(230,240,255,0)');
      ctx.fillStyle = fog;
      ctx.beginPath();
      ctx.arc(kx, ky + U * 0.1, U * 0.9, 0, TAU);
      ctx.fill();
      // 얼굴
      const hg = ctx.createRadialGradient(kx - U * 0.1, ky - U * 0.1, U * 0.05, kx, ky, U * 0.5);
      hg.addColorStop(0, '#ffe6d1');
      hg.addColorStop(1, '#f2b48c');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(kx, ky, U * 0.48, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#4a2a14';
      ctx.beginPath();
      ctx.arc(kx, ky - U * 0.1, U * 0.5, Math.PI * 1.05, Math.PI * 1.95);
      ctx.fill();
      for (const s of [-1, 1]) {
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(kx + s * U * 0.17, ky - U * 0.02, U * 0.12, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#20140c';
        ctx.beginPath();
        ctx.arc(kx + s * U * 0.17, ky - U * 0.05, U * 0.075, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(kx + s * U * 0.15, ky - U * 0.08, U * 0.025, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,120,140,.4)';
        ctx.beginPath();
        ctx.arc(kx + s * U * 0.3, ky + U * 0.14, U * 0.07, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#8a2a2a';
      ctx.beginPath();
      ctx.ellipse(kx, ky + U * 0.22, U * 0.07, U * 0.09, 0, 0, TAU);
      ctx.fill();
      // 손바닥
      for (const s of [-1, 1]) {
        const hx = kx + s * U * 0.7;
        const hy = ky - U * 0.35;
        ctx.fillStyle = 'rgba(255,200,180,.92)';
        ctx.beginPath();
        ctx.ellipse(hx, hy, U * 0.17, U * 0.2, 0, 0, TAU);
        ctx.fill();
        for (let i = 0; i < 4; i++) {
          const a = -Math.PI / 2 + (i - 1.5) * 0.35 * s;
          ctx.beginPath();
          ctx.ellipse(hx + Math.cos(a) * U * 0.24, hy + Math.sin(a) * U * 0.26, U * 0.05, U * 0.1, a + Math.PI / 2, 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
      if (k.say) bubble(ctx, kx + U * 0.2, ky - U * 0.7, k.say, Math.max(12, U * 0.17));
    }

    function drawBird(ctx) {
      const b = st.bird;
      if (!b) return;
      const flap = b.fly ? Math.sin(t * 30) : 0;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(b.dir * (1 + flap * 0.08), 1 - flap * 0.15);
      emojiAt(ctx, '🐦', 0, 0, G().r * 1.8);
      ctx.restore();
    }

    function drawWipe(ctx) {
      const w2 = st.wipe;
      if (!w2) return;
      const g = G();
      const x = g.gx + g.gw * (0.1 + 0.8 * (0.5 + 0.5 * Math.sin(w2.k * Math.PI * 5)));
      const y = g.gy + g.gh * (0.15 + 0.7 * w2.k);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(w2.k * 30) * 0.2);
      const s = g.r * 2.2;
      const cg = ctx.createLinearGradient(-s, -s, s, s);
      cg.addColorStop(0, '#7fd6ff');
      cg.addColorStop(1, '#2b7bd6');
      ctx.fillStyle = cg;
      rrect(ctx, -s * 0.8, -s * 0.5, s * 1.6, s, s * 0.3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.5)';
      ctx.lineWidth = 2;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(i * s * 0.25, -s * 0.4);
        ctx.lineTo(i * s * 0.25, s * 0.4);
        ctx.stroke();
      }
      ctx.restore();
      if (rnd() < 0.5) fx.emit({ x: x + rr(-20, 20), y: y + rr(-20, 20), g: 0, life: 0.6, size: rr(3, 6), color: '#ffffff', kind: 'star', vr: 3 });
    }

    function drawCoin(ctx) {
      const c = st.coin;
      if (!c) return;
      const s = G().r * 0.9;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(Math.cos(t * 14), 1);
      const cg = ctx.createRadialGradient(-s * 0.3, -s * 0.3, s * 0.1, 0, 0, s);
      cg.addColorStop(0, '#fff6c0');
      cg.addColorStop(0.5, '#ffc83d');
      cg.addColorStop(1, '#b36b00');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(0, 0, s, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#8a5200';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.72, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = '#8a5200';
      ctx.font = `900 ${s}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('C', 0, 1);
      ctx.restore();
    }

    function drawFloats(ctx, dt) {
      for (let i = floats.length - 1; i >= 0; i--) {
        const f = floats[i];
        f.age += dt;
        if (f.age > f.life) { floats.splice(i, 1); continue; }
        const k = f.age / f.life;
        const sc = k < 0.15 ? ease.outBack(k / 0.15) : 1;
        ctx.save();
        ctx.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
        ctx.translate(f.x, f.y - k * 40);
        ctx.scale(sc, sc);
        ctx.font = `900 ${f.size}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = f.size * 0.18;
        ctx.strokeStyle = 'rgba(30,0,40,.9)';
        ctx.strokeText(f.text, 0, 0);
        ctx.fillStyle = f.color;
        ctx.shadowColor = f.color;
        ctx.shadowBlur = 12;
        ctx.fillText(f.text, 0, 0);
        ctx.restore();
      }
    }
    function floatText(text, x, y, color = '#ffe14d', size) {
      floats.push({ text, x, y, color, size: size ?? Math.max(14, G().U * 0.055), age: 0, life: 1.4 });
    }

    function drawReveal(ctx) {
      const R = st.rev;
      if (!R) return;
      const { w, h } = view;
      const g = G();
      ctx.fillStyle = `rgba(8,3,24,${0.8 * R.dim})`;
      ctx.fillRect(0, 0, w, h);
      const cx = lerp(R.fx, w / 2, R.move);
      const cy = lerp(R.fy, h * 0.44, R.move);
      const big = Math.min(w, h) * 0.17;
      const rad = lerp(g.r, big, R.move);
      if (R.rays > 0) {
        rays(ctx, cx, cy, Math.max(w, h) * 0.85, 16, t * 0.35, 'rgba(255,214,110,.55)', R.rays);
        rays(ctx, cx, cy, Math.max(w, h) * 0.6, 10, -t * 0.5, 'rgba(255,90,180,.45)', R.rays);
        const gg = ctx.createRadialGradient(cx, cy, 0, cx, cy, big * 2.6);
        gg.addColorStop(0, `rgba(255,240,190,${0.55 * R.rays})`);
        gg.addColorStop(1, 'rgba(255,200,120,0)');
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(cx, cy, big * 2.6, 0, TAU);
        ctx.fill();
      }
      const sx = (rnd() - 0.5) * R.shake * rad * 0.25;
      const sy = (rnd() - 0.5) * R.shake * rad * 0.15;
      const rot = Math.sin(t * 40) * R.shake * 0.12;
      ctx.save();
      ctx.translate(cx + sx, cy + sy);
      ctx.rotate(rot);
      drawCapsule(ctx, 0, 0, rad, R.cap, { split: R.split, showLabel: R.split === 0, crack: R.crack });
      ctx.restore();
      if (R.card > 0) {
        const name = R.name;
        let fs = Math.min(w * 0.11, h * 0.12, 72);
        ctx.font = `900 ${fs}px ${FONT}`;
        while (ctx.measureText(name).width > w * 0.78 && fs > 14) { fs -= 2; ctx.font = `900 ${fs}px ${FONT}`; }
        const tw = Math.max(ctx.measureText(name).width + fs * 1.2, fs * 4);
        const th = fs * 1.6;
        ctx.save();
        ctx.translate(w / 2, h * 0.47);
        ctx.scale(R.card, R.card);
        ctx.shadowColor = '#ffb02e';
        ctx.shadowBlur = 40;
        const cg = ctx.createLinearGradient(0, -th / 2, 0, th / 2);
        cg.addColorStop(0, '#fffbe6');
        cg.addColorStop(0.45, '#ffd86b');
        cg.addColorStop(1, '#ff9a2e');
        ctx.fillStyle = cg;
        rrect(ctx, -tw / 2, -th / 2, tw, th, th * 0.32);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = '#3a1600';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(name, 0, fs * 0.05);
        // 리본
        const rf = Math.max(12, fs * 0.36);
        ctx.font = `900 ${rf}px ${FONT}`;
        const rw = ctx.measureText('🏆 WINNER 🏆').width + rf * 1.4;
        const ry = -th / 2 - rf * 0.6;
        const rg = ctx.createLinearGradient(-rw / 2, 0, rw / 2, 0);
        rg.addColorStop(0, '#ff3d8b');
        rg.addColorStop(1, '#7b6bff');
        ctx.fillStyle = rg;
        rrect(ctx, -rw / 2, ry - rf * 0.75, rw, rf * 1.5, rf * 0.75);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.fillText('🏆 WINNER 🏆', 0, ry + 1);
        ctx.restore();
        for (let i = 0; i < 6; i++) {
          const a = t * 1.5 + (i * TAU) / 6;
          ctx.fillStyle = NEON[i % NEON.length];
          star(ctx, w / 2 + Math.cos(a) * tw * 0.62 * R.card, h * 0.47 + Math.sin(a) * th * 1.1 * R.card, 7, 3, 5, t * 3);
          ctx.fill();
        }
      }
    }

    /* ---------- 루프 ---------- */
    loop(rt, (dt) => {
      t += dt;
      const ctx = view.ctx;
      const g = G();
      // 상태 감쇠
      st.shake *= Math.exp(-dt * 7);
      st.flash = Math.max(0, st.flash - dt * 2.5);
      st.fever = Math.max(0, st.fever - dt);
      st.alarm = Math.max(0, st.alarm - dt);
      st.beacon = Math.max(0, st.beacon - dt);
      st.wind = Math.max(0, st.wind - dt);
      st.dance = Math.max(0, st.dance - dt);
      st.pressed = Math.max(0, st.pressed - dt * 3);
      st.slotGlow = Math.max(0, st.slotGlow - dt * 2);
      st.glassShine = Math.max(0, st.glassShine - dt * 0.4);
      if (st.vib > 0) { st.vib = Math.max(0, st.vib - dt); st.shake = Math.max(st.shake, 4); }
      if (st.heat > 0 && rnd() < st.heat * 0.5) {
        fx.emit({ x: claw.x + rr(-g.r, g.r), y: g.railY, vx: rr(-10, 10), vy: -rr(20, 50), g: -20, life: 1.2, size: g.r * rr(0.6, 1.1), grow: g.r, color: 'rgba(200,200,220,.35)', kind: 'glow' });
      }
      if (st.wind > 0 && rnd() < 0.8) {
        fx.emit({ x: st.windDir < 0 ? g.gx + g.gw : g.gx, y: rr(g.gy + g.gh * 0.3, g.floorY), vx: st.windDir * rr(300, 520), g: 0, drag: 1, life: 0.8, size: 2, color: 'rgba(220,240,255,.7)', kind: 'spark' });
      }
      for (const c of caps) if (c.glow) c.glow = Math.max(0, c.glow - dt * 0.5);
      claw.power = Math.max(0, claw.power - dt * 0.05);
      updateClaw(dt);
      physics(dt);
      fx.update(dt);

      ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      drawRoom(ctx);
      ctx.save();
      if (st.shake > 0.2) ctx.translate((rnd() - 0.5) * st.shake, (rnd() - 0.5) * st.shake);
      drawCabinetBody(ctx);
      drawMarquee(ctx);
      ctx.save();
      glassPath(ctx);
      ctx.clip();
      drawInterior(ctx);
      drawRail(ctx);
      drawCaps(ctx);
      drawClaw(ctx);
      drawBird(ctx);
      ctx.restore();
      drawGuardAndGlass(ctx);
      drawFrame(ctx);
      drawDeck(ctx);
      drawBase(ctx);
      drawCoin(ctx);
      drawWipe(ctx);
      fx.draw(ctx);
      ctx.restore();
      drawCat(ctx);
      drawKid(ctx);
      drawBoss(ctx);
      if (st.alarm > 0) {
        ctx.fillStyle = `rgba(255,0,30,${0.12 + 0.1 * Math.sin(t * 16)})`;
        ctx.fillRect(0, 0, view.w, view.h);
      }
      if (st.dark > 0) {
        ctx.fillStyle = `rgba(2,0,8,${st.dark})`;
        ctx.fillRect(0, 0, view.w, view.h);
        const lp = clawPose().W(0, claw.L);
        const eg = ctx.createRadialGradient(lp.x, lp.y, 0, lp.x, lp.y, g.r * 2);
        eg.addColorStop(0, `rgba(255,60,60,${0.5 * st.dark})`);
        eg.addColorStop(1, 'rgba(255,60,60,0)');
        ctx.fillStyle = eg;
        ctx.fillRect(lp.x - g.r * 2, lp.y - g.r * 2, g.r * 4, g.r * 4);
      }
      if (st.slowmo > 0) {
        const vg = ctx.createRadialGradient(view.w / 2, view.h / 2, view.h * 0.25, view.w / 2, view.h / 2, view.h * 0.85);
        vg.addColorStop(0, 'rgba(0,0,0,0)');
        vg.addColorStop(1, `rgba(0,0,0,${0.6 * st.slowmo})`);
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, view.w, view.h);
      }
      drawReveal(ctx);
      drawFloats(ctx, dt);
      if (st.flash > 0) {
        ctx.fillStyle = `rgba(${st.flashCol},${Math.min(1, st.flash)})`;
        ctx.fillRect(0, 0, view.w, view.h);
      }
    });

    /* ---------- 소리·동작 도우미 ---------- */
    function notes(list, gap = 70, vol = 0.08, dur = 0.09) {
      list.forEach((f, i) => {
        const id = setTimeout(() => { if (rt.alive) beep(f, dur, vol); }, (i * gap) / rt.speed);
        rt.timers.add(id);
      });
    }
    function motorOn() { if (!motorStop) motorStop = engine({ freq: 92, volume: 0.035 }); }
    function motorOff() { motorStop?.(); motorStop = null; }

    async function moveTo(x, ms, ez = ease.inOutCubic) {
      const g = G();
      x = clamp(x, g.homeX, g.gx + g.gw - g.r * 1.5);
      const x0 = claw.x;
      if (Math.abs(x - x0) < 1) return;
      ms = ms ?? 380 + (Math.abs(x - x0) / g.gw) * 1000;
      motorOn();
      try {
        await rt.tween(ms, (k) => { claw.x = lerp(x0, x, k); }, ez);
      } finally { motorOff(); }
    }
    async function cableTo(L1, ms, ez = ease.inOutQuad) {
      const L0 = claw.L;
      let last = 0;
      await rt.tween(ms, (k, raw) => {
        claw.L = lerp(L0, L1, k);
        if (raw - last > 0.08) { last = raw; tick(0.04); }
      }, ez);
    }
    async function setOpen(v, ms, ez = ease.outCubic) {
      const o0 = claw.open;
      await rt.tween(ms, (k) => { claw.open = lerp(o0, v, k); }, ez);
    }
    async function tweenHold(hd, ox, oy, ms) {
      const a = hd.ox;
      const b = hd.oy;
      await rt.tween(ms, (k) => { hd.ox = lerp(a, ox, k); hd.oy = lerp(b, oy, k); }, ease.inOutCubic);
    }
    const maxL = () => G().floorY - G().r * 2.7 - G().pivotY;
    const capL = (c) => clamp(c.y - G().r * 1.7 - G().pivotY, G().minL, maxL());

    function capName(c) {
      if (c.kind === 'blank') return '꽝 캡슐';
      if (c.kind === 'mystery' && !c.revealed) return '? 미스터리 캡슐';
      return `'${c.label}' 캡슐`;
    }

    function exposed(c) {
      const r = G().r;
      return !caps.some((o) => o !== c && !o.gone && !o.held && o.y < c.y - 0.3 * r && Math.abs(o.x - c.x) < 1.5 * r && c.y - o.y < 2.6 * r);
    }
    function pickTarget({ allowWinner = false, unrevealedOnly = false } = {}) {
      const g = G();
      const r = g.r;
      let list = caps.filter((c) => !c.gone && !c.held && c.x > g.guardX + 1.4 * r && c.x < g.gx + g.gw - 1.2 * r);
      if (!allowWinner && winnerCap) list = list.filter((c) => c !== winnerCap);
      if (unrevealedOnly) list = list.filter((c) => !c.revealed);
      const ex = list.filter(exposed);
      if (ex.length) list = ex;
      if (!list.length) list = caps.filter((c) => !c.gone && !c.held && (!unrevealedOnly || !c.revealed));
      return rndPick(list);
    }

    let mysteryNames = [];
    function revealMystery(c, winner) {
      if (c.kind !== 'mystery' || c.revealed) return;
      if (!mysteryNames.length) mysteryNames = rndShuffle(participants.filter((p) => p.id !== winner.id));
      const p = mysteryNames.pop();
      c.revealed = true;
      c.person = p;
      c.label = p.name;
      makeSprite(c);
      const g = G();
      fx.burst(c.x, c.y, { count: 22, speed: 160, colors: ['#ffe14d', '#ffffff', c.color], kind: 'star', size: 3, g: 0, life: 0.7 });
      fx.ring(c.x, c.y, 'rgba(255,240,170,.9)', g.r, 140, 0.5, 3);
      tick(0.3);
      beep(1046, 0.08, 0.08);
      ui.say('🔍', `캡슐 속 이름은… ${p.name}!`);
    }

    function hud() {
      ui.setHud(`
        <span class="gm-chip" style="left:8px;top:8px">🕹️ ${tryNo ? `TRY ${tryNo}` : 'READY'} · 🪙 ${credits}</span>
        <span class="gm-chip" style="right:8px;top:8px">👥 ${N}명</span>`);
    }

    async function pressButton() {
      st.pressed = 1;
      beep(880, 0.07, 0.12);
      await rt.sleep(180);
    }

    async function descendGrab(cap, missOff = 0) {
      const g = G();
      await pressButton();
      const L0 = claw.L;
      const L1 = capL(cap);
      const x0 = claw.x;
      const tx = clamp(cap.x + missOff, g.homeX, g.gx + g.gw - g.r * 1.5);
      if (!missOff) { cap.pin = true; st.digTarget = cap; }
      claw.dig = true;
      let last = 0;
      await setOpen(1, 250);
      await rt.tween(950, (k, raw) => {
        claw.L = lerp(L0, L1, k);
        claw.x = lerp(x0, tx, Math.min(1, raw * 1.6));
        if (raw - last > 0.07) { last = raw; tick(0.04); }
      }, ease.inOutQuad);
      await rt.sleep(160);
      await setOpen(missOff ? 0 : 0.41, 380);
      thud(0.25);
      tick(0.35);
      claw.dig = false;
      st.digTarget = null;
      let hd = null;
      if (!missOff) hd = hold(cap);
      await rt.sleep(220);
      return hd;
    }

    async function goHome() {
      const g = G();
      if (claw.L > g.minL + 2) await cableTo(g.minL, 500);
      await moveTo(g.homeX, 380 + (Math.abs(claw.x - g.homeX) / g.gw) * 700);
      await setOpen(0.85, 200);
    }

    function dropAll() {
      for (const hd of held.slice()) release(hd.cap);
    }

    /* ---------- 이벤트 실행 ---------- */
    async function runEvent(ev) {
      ui.say(ev.emoji, ev.text);
      ui.log(ev.emoji, ev.text);
      const g = G();
      const r = g.r;
      switch (ev.id) {
        case 'breakdown': {
          st.marq = { text: 'ERROR', sub: '!! SYSTEM FAULT !!', mode: 'error' };
          st.alarm = 2.6;
          boom(0.35);
          st.shake = 14;
          for (let i = 0; i < 5; i++) {
            fx.burst(claw.x, g.railY, { count: 14, speed: 260, colors: ['#ffe14d', '#ffffff', '#ff8a3d'], kind: 'spark', life: 0.5, g: 500 });
            claw.om += rr(-2.5, 2.5);
            st.shake = 8;
            beep(180 + i * 20, 0.08, 0.1);
            tick(0.3);
            await rt.sleep(280);
          }
          floatText('쾅!', g.x0 + g.cw * 0.8, g.gy + g.gh * 0.3, '#ff6b4d');
          thud(0.7);
          st.shake = 16;
          await rt.sleep(400);
          ui.say('🔧', '기계를 한 대 쾅! 쳤더니… 다시 작동한다');
          st.marq = { ...DEFAULT_MARQ };
          st.alarm = 0;
          await rt.sleep(700);
          break;
        }
        case 'powerup': {
          notes([523, 659, 784, 1046, 1318], 70, 0.1);
          await rt.tween(700, (k) => { claw.power = k; });
          claw.nerf = false;
          const p = clawPose().W(0, claw.L + r);
          fx.burst(p.x, p.y, { count: 40, speed: 260, colors: ['#ffe14d', '#fff6c0', '#ffb02e'], kind: 'star', size: 4, g: 0, life: 1 });
          fx.ring(p.x, p.y, 'rgba(255,220,100,1)', r, 260, 0.6, 4);
          floatText('POWER UP!', p.x + r * 2, p.y, '#ffe14d');
          await rt.sleep(1300);
          break;
        }
        case 'cat': {
          st.cat = { k: 0, paw: 0, say: '' };
          await rt.tween(600, (k) => { st.cat.k = ease.outBack(k); });
          for (let i = 0; i < 3; i++) {
            await rt.tween(160, (k) => { st.cat.paw = k; }, ease.outQuad);
            thud(0.45);
            st.shake = 9;
            jostle(0.6);
            claw.om += 0.8;
            await rt.tween(200, (k) => { st.cat.paw = 1 - k; });
          }
          st.cat.say = '냥~';
          beep(1200, 0.05, 0.06);
          await rt.sleep(700);
          await rt.tween(500, (k) => { st.cat.k = 1 - k; });
          st.cat = null;
          break;
        }
        case 'blackout': {
          for (const d of [0.9, 0, 0.9, 0.2, 0.95]) { st.dark = d; tick(0.2); await rt.sleep(rr(90, 180)); }
          ui.say('🔌', '……깜깜');
          await rt.sleep(1100);
          st.dark = 0;
          st.flash = 0.7;
          beep(220, 0.2, 0.12);
          ui.say('💡', '휴, 전기가 돌아왔다!');
          await rt.sleep(600);
          break;
        }
        case 'vibrate': {
          st.vib = 1.8;
          for (let i = 0; i < 6; i++) { jostle(0.5); thud(0.2); await rt.sleep(280); }
          await rt.sleep(300);
          break;
        }
        case 'fever': {
          st.fever = 5;
          await ui.banner('FEVER TIME!', 1300, 'rainbow');
          notes([523, 659, 784, 659, 784, 1046, 784, 1046, 1318], 90, 0.07);
          for (const c of caps) c.glow = 1;
          await rt.sleep(700);
          break;
        }
        case 'overheat': {
          st.heat = 0;
          beep(300, 0.3, 0.08);
          await rt.tween(1200, (k) => { st.heat = k; });
          floatText('🌡️ 과열!', claw.x + r * 3, g.railY + r * 2, '#ff6b4d');
          await rt.sleep(600);
          ui.say('🧊', '냉각 스프레이 칙칙! 온도 정상화');
          for (let i = 0; i < 25; i++) fx.emit({ x: claw.x + rr(-r * 2, r * 2), y: g.railY + rr(0, r * 2), vx: rr(-60, 60), vy: rr(-30, 30), g: 0, life: 1, size: r * rr(0.6, 1.2), grow: r, color: 'rgba(150,220,255,.4)', kind: 'glow' });
          splash(0.3);
          await rt.tween(700, (k) => { st.heat = 1 - k; });
          st.heat = 0;
          break;
        }
        case 'roll': {
          const list = caps.filter((c) => !c.gone && !c.held && exposed(c));
          const c = rndPick(list.length ? list : caps.filter((x) => !x.gone && !x.held));
          if (c) {
            const dir = c.x > g.gx + g.gw * 0.6 ? -1 : 1;
            c.px = c.x - dir * g.gh * 1.4 * SUB;
            c.py = c.y + g.gh * 0.8 * SUB;
            c.glow = 1;
            for (let i = 0; i < 8; i++) { tick(0.12); await rt.sleep(110); }
          }
          await rt.sleep(500);
          break;
        }
        case 'boss': {
          st.boss = { k: 0, say: '' };
          await rt.tween(600, (k) => { st.boss.k = ease.outBack(k); });
          st.boss.say = '집게 힘 살짝 줄였어~ 😏';
          notes([392, 330, 262], 120, 0.08);
          claw.nerf = true;
          claw.power = 0;
          await rt.sleep(1500);
          await rt.tween(500, (k) => { st.boss.k = 1 - k; });
          st.boss = null;
          break;
        }
        case 'wind': {
          st.windDir = rnd() < 0.5 ? -1 : 1;
          st.wind = 1.8;
          noiseWhoosh();
          await rt.sleep(2000);
          break;
        }
        case 'stir': {
          await stir(null);
          break;
        }
        case 'jackpot': {
          st.beacon = 3;
          st.beaconCol = '#ffd23f';
          notes([784, 988, 1175, 1568], 90, 0.1);
          for (let i = 0; i < 30; i++) {
            fx.emit({ x: rr(g.gx, g.gx + g.gw), y: g.gy, vx: rr(-40, 40), vy: rr(50, 150), g: 600, life: 1.6, size: r * 0.8, kind: 'emoji', text: '🪙', vr: rr(-5, 5) });
          }
          credits += 2;
          hud();
          floatText('+2 CREDIT', g.x0 + g.cw / 2, g.gy + g.gh * 0.35, '#ffe14d');
          await rt.sleep(1800);
          break;
        }
        case 'kid': {
          st.kid = { k: 0, say: '' };
          await rt.tween(600, (k) => { st.kid.k = ease.outBack(k); });
          thud(0.3);
          st.kid.say = '우와~ 저거 뽑아줘!';
          await rt.sleep(1600);
          await rt.tween(500, (k) => { st.kid.k = 1 - k; });
          st.kid = null;
          st.glassShine = 0.5;
          break;
        }
        case 'bird': {
          const P = clawPose();
          const hub = P.W(0, claw.L - r * 0.6);
          st.bird = { x: g.gx + g.gw + r * 2, y: g.gy + r, dir: -1, fly: true };
          const x0 = st.bird.x;
          const y0 = st.bird.y;
          notes([2093, 2349, 2093], 60, 0.04, 0.05);
          await rt.tween(900, (k) => { st.bird.x = lerp(x0, hub.x, k); st.bird.y = lerp(y0, hub.y, k) - Math.sin(k * Math.PI) * r * 2; });
          st.bird.fly = false;
          claw.om += 0.6;
          await rt.tween(300, (k) => { claw.sag = k; });
          await rt.sleep(900);
          notes([2093, 2349], 60, 0.04, 0.05);
          st.bird.fly = true;
          st.bird.dir = 1;
          const x1 = st.bird.x;
          const y1 = st.bird.y;
          await rt.tween(800, (k) => { st.bird.x = lerp(x1, g.gx + g.gw + r * 3, k); st.bird.y = lerp(y1, g.gy - r * 2, k); });
          st.bird = null;
          claw.sag = 0;
          break;
        }
        case 'laser': {
          await rt.tween(400, (k) => { st.laser = k; });
          beep(1500, 0.15, 0.05);
          await moveTo(rr(g.guardX + r * 2, g.gx + g.gw - r * 2), 700);
          await moveTo(rr(g.guardX + r * 2, g.gx + g.gw - r * 2), 600);
          await rt.sleep(300);
          await rt.tween(300, (k) => { st.laser = 1 - k; });
          st.laser = 0;
          break;
        }
        case 'clean': {
          st.wipe = { k: 0 };
          let last = 0;
          await rt.tween(1800, (k, raw) => { st.wipe.k = k; if (raw - last > 0.12) { last = raw; tick(0.08); } });
          st.wipe = null;
          st.glassShine = 1;
          beep(1760, 0.1, 0.06);
          floatText('반짝✨', g.x0 + g.cw / 2, g.gy + g.gh * 0.4, '#bff3ff');
          await rt.sleep(500);
          break;
        }
        case 'dance': {
          st.dance = 2.4;
          st.fever = Math.max(st.fever, 2.4);
          notes([659, 784, 659, 523, 659, 784, 1046], 110, 0.07);
          for (let i = 0; i < 4; i++) {
            const x = clamp(claw.x + (i % 2 ? -1 : 1) * g.gw * 0.2, g.homeX, g.gx + g.gw - r * 1.5);
            await Promise.all([moveTo(x, 320), setOpen(i % 2 ? 1 : 0.2, 300)]);
          }
          await setOpen(0.85, 200);
          await rt.sleep(200);
          break;
        }
        default: break;
      }
    }

    function jostle(power) {
      const g = G();
      for (const c of caps) {
        if (c.gone || c.held || c.pin) continue;
        c.py = c.y + g.gh * rr(0.2, 0.7) * power * SUB;
        c.px = c.x - g.gh * rr(-0.25, 0.25) * power * SUB;
      }
    }
    function noiseWhoosh() {
      notes([180, 200, 220, 200, 180], 300, 0.03, 0.3);
    }

    async function stir(lift) {
      const g = G();
      st.flash = 0.25;
      st.flashCol = '255,120,220';
      boom(0.35);
      st.shake = 12;
      for (const c of caps) {
        if (c.gone || c.held) continue;
        c.py = c.y + g.gh * rr(0.9, 1.6) * SUB;
        c.px = c.x - g.gh * rr(-0.4, 0.4) * SUB;
      }
      fx.burst(g.gx + g.gw * 0.6, g.floorY, { count: 40, speed: 300, colors: NEON, kind: 'confetti', size: 3, g: 500, life: 1.2, angle: -Math.PI / 2, spread: 1.4 });
      await rt.sleep(260);
      if (lift) {
        // 섞이는 동안 목표 캡슐이 가장 위로 오게
        const top = Math.min(...caps.filter((c) => !c.gone && c !== lift).map((c) => c.y));
        lift.x = rr(g.guardX + g.r * 2.5, g.gx + g.gw - g.r * 2.5);
        lift.y = Math.min(top - g.r * 2.5, g.gy + g.gh * 0.35);
        lift.px = lift.x;
        lift.py = lift.y;
      }
      await rt.sleep(1400);
      st.flashCol = '255,255,255';
    }

    /* ---------- 실패 시도 ---------- */
    async function failAttempt(kind, winner) {
      const g = G();
      const r = g.r;
      const allowWinner = named && rnd() < 0.3 && kind !== 'miss';
      const target = pickTarget({ allowWinner, unrevealedOnly: !named });
      ui.say('🕹️', `${tryNo}번째 도전! 목표는 ${capName(target)}`);
      if (allowWinner && target === winnerCap) target.glow = 1;
      await aim(target.x);
      if (kind === 'miss') {
        const off = (target.x > g.gx + g.gw - r * 3 ? -1 : 1) * r * 1.3;
        await descendGrab(target, off);
        await cableTo(g.minL, 900);
        await rt.sleep(200);
        failMsg(kind, null);
        await goHome();
        return;
      }
      const hd = await descendGrab(target);
      let extra = null;
      if (kind === 'double') {
        extra = caps.filter((c) => c !== target && !c.gone && !c.held && Math.hypot(c.x - target.x, c.y - target.y) < r * 2.6).sort((a, b) => a.y - b.y)[0] || null;
        if (extra) {
          const e = hold(extra);
          const sd = Math.sign(e.ox) || 1;
          tweenHold(e, sd * r * 1.35, r * 2.3, 300);
          ui.say('✌️', '어?! 두 개가 같이 딸려 올라온다!');
        }
      }
      tweenHold(hd, 0, r * 1.7, 300);
      if (kind === 'weak') {
        await cableTo(lerp(claw.L, g.minL, 0.5), 800);
        if (!named) revealMystery(target, winner);
        ui.say('😰', '어… 어… 집게가 벌어진다…');
        notes([400, 380, 360, 340], 200, 0.06, 0.18);
        await Promise.all([setOpen(0.62, 1100, ease.inQuad), tweenHold(hd, 0, r * 2.0, 1100)]);
        release(target);
        await rt.sleep(300);
        failMsg(kind, target);
        await cableTo(g.minL, 700);
        await goHome();
        return;
      }
      if (kind === 'jolt') {
        await cableTo(lerp(claw.L, g.minL, 0.6), 800);
        if (!named) revealMystery(target, winner);
        st.marq = { text: 'ERROR', sub: '!! 오작동 !!', mode: 'error' };
        st.alarm = 1.6;
        boom(0.3);
        for (let i = 0; i < 3; i++) {
          claw.om += i % 2 ? -2 : 2;
          st.shake = 10;
          fx.burst(claw.x, g.railY, { count: 12, speed: 240, colors: ['#ffe14d', '#fff'], kind: 'spark', life: 0.5, g: 500 });
          tick(0.3);
          await rt.sleep(180);
          if (i === 1) { release(target); await setOpen(0.8, 150); }
        }
        await rt.sleep(500);
        st.marq = { ...DEFAULT_MARQ };
        failMsg(kind, target);
        await goHome();
        return;
      }
      if (kind === 'bird') {
        await cableTo(g.minL, 850);
        if (!named) revealMystery(target, winner);
        await moveTo(lerp(claw.x, g.homeX, 0.35), 700);
        st.bird = { x: g.gx + g.gw + r * 2, y: g.gy + r, dir: -1, fly: true };
        ui.say('🐦', '참새 한 마리가 날아 들어온다…?');
        notes([2093, 2349, 2093], 60, 0.04, 0.05);
        const x0 = st.bird.x;
        const y0 = st.bird.y;
        await rt.tween(900, (k) => { st.bird.x = lerp(x0, target.x, k); st.bird.y = lerp(y0, target.y - r * 1.4, k) - Math.sin(k * Math.PI) * r * 2; });
        st.bird.fly = false;
        claw.om += 0.5;
        await rt.sleep(500);
        await Promise.all([setOpen(0.62, 500), tweenHold(hd, 0, r * 2.1, 500)]);
        release(target);
        st.bird.fly = true;
        st.bird.dir = 1;
        const x1 = st.bird.x;
        const y1 = st.bird.y;
        await rt.tween(700, (k) => { st.bird.x = lerp(x1, g.gx + g.gw + r * 3, k); st.bird.y = lerp(y1, g.gy - r * 2, k); });
        st.bird = null;
        failMsg(kind, target);
        await goHome();
        return;
      }
      // 끝까지 들어 올리기
      if (kind === 'hang') {
        await rt.sleep(100);
        await tweenHold(hd, r * 0.85, r * 2.25, 400);
        hd.wob = r * 0.25;
        ui.say('🪝', '집게 끝에 겨우 걸렸다… 대롱대롱');
      }
      if (kind === 'double' && extra) {
        await cableTo(lerp(claw.L, g.minL, 0.55), 700);
        release(extra);
        ui.say('😅', '하나는 바로 떨어지고… 남은 하나는?');
        await cableTo(g.minL, 600);
      } else {
        await cableTo(g.minL, 850);
      }
      if (!named) revealMystery(target, winner);
      await rt.sleep(250);
      if (kind === 'slipTop') {
        ui.say('😬', '끼익… 끼익…');
        await rt.tween(800, (k) => { claw.open = 0.41 + Math.abs(Math.sin(k * 30)) * 0.06 * k; });
        release(target);
        await setOpen(0.7, 200);
        failMsg(kind, target);
        await rt.sleep(600);
        await goHome();
        return;
      }
      if (kind === 'swing') {
        ui.say('🌀', '집게가 갑자기 휘청!');
        beep(160, 0.2, 0.12);
        claw.om += 5.5;
        await rt.sleep(130);
        release(target);
        await setOpen(0.8, 150);
        failMsg(kind, target);
        await rt.sleep(800);
        await goHome();
        return;
      }
      if (kind === 'cat' || kind === 'blackout') {
        await moveTo(lerp(claw.x, g.homeX, 0.45), 900);
        if (kind === 'cat') {
          st.cat = { k: 0, paw: 0, say: '' };
          ui.say('🐱', '어디선가 고양이가…?!');
          await rt.tween(500, (k) => { st.cat.k = ease.outBack(k); });
          for (let i = 0; i < 2; i++) {
            await rt.tween(150, (k) => { st.cat.paw = k; }, ease.outQuad);
            thud(0.5);
            st.shake = 11;
            claw.om += 1.6;
            jostle(0.4);
            if (i === 1) { release(target); setOpen(0.8, 150); }
            await rt.tween(200, (k) => { st.cat.paw = 1 - k; });
          }
          st.cat.say = '냥! 😼';
          await rt.sleep(700);
          await rt.tween(400, (k) => { st.cat.k = 1 - k; });
          st.cat = null;
        } else {
          for (const d of [0.9, 0, 0.95]) { st.dark = d; tick(0.2); await rt.sleep(140); }
          release(target);
          await setOpen(0.8, 150);
          await rt.sleep(900);
          st.dark = 0;
          st.flash = 0.6;
        }
        failMsg(kind, target);
        await goHome();
        return;
      }
      // 출구 쪽으로 운반
      if (kind === 'exitDrop' || kind === 'double' || kind === 'hang') {
        const stopX = g.guardX + r * (kind === 'hang' ? 2.0 : rr(1.15, 1.5));
        await moveTo(stopX, 1250, ease.outCubic);
        ui.say('😮', '거의 다 왔다…!');
        await rt.sleep(kind === 'hang' ? 300 : 120);
        claw.om += 1.2;
        beep(140, 0.15, 0.12);
        hd.wob = 0;
        release(target);
        await setOpen(0.75, 140);
        failMsg(kind, target);
        await ui.banner('아깝다!!', 850);
        await goHome();
        return;
      }
      if (kind === 'edge') {
        await moveTo(g.guardX + r * 0.2, 1250, ease.outCubic);
        await rt.sleep(350);
        ui.say('🤞', '출구 도착! 집게 오픈!');
        target.edge = 1;
        release(target);
        await setOpen(1, 250);
        await rt.sleep(700);
        target.edge = 0;
        failMsg(kind, target);
        await goHome();
      }
    }

    function failMsg(kind, cap) {
      const info = FAILS[kind];
      ui.say(info.emoji, info.text);
      ui.log(info.emoji, `${tryNo}차 시도 실패: ${info.text}`, cap && cap.kind !== 'blank' ? { win: false, text: cap.label } : null);
      thud(0.35);
      const g = G();
      floatText(rndPick(['아깝다!', '으악!', '앗!!', '헉!', '왜?!']), g.x0 + g.cw * 0.5, g.gy + g.gh * 0.3, '#ff7ab8');
    }

    async function aim(x) {
      const g = G();
      ui.say('🕹️', `조이스틱 조작 중…`, false);
      const over = rnd() < 0.45 ? rr(0.7, 1.5) * g.r * (rnd() < 0.5 ? -1 : 1) : 0;
      await moveTo(x + over);
      if (over) { await rt.sleep(150); await moveTo(x, 420); }
      await rt.sleep(220);
    }

    async function insertCoin(n = 1) {
      const g = G();
      for (let i = 0; i < n; i++) {
        const sx = g.slot?.x ?? g.x0 + g.cw * 0.85;
        const sy = g.slot?.y ?? g.deckY;
        st.coin = { x: view.w + 20, y: sy - g.r * 6 };
        const x0 = st.coin.x;
        const y0 = st.coin.y;
        await rt.tween(450, (k) => { st.coin.x = lerp(x0, sx, k); st.coin.y = lerp(y0, sy, k) - Math.sin(k * Math.PI) * g.r * 3; }, ease.inOutQuad);
        st.coin = null;
        st.slotGlow = 1;
        notes([1318, 1760], 70, 0.1);
        fx.burst(sx, sy, { count: 14, speed: 140, colors: ['#ffe14d', '#fff6c0'], kind: 'star', size: 3, g: 0, life: 0.6 });
        credits++;
        hud();
        floatText('+1', sx, sy - 20, '#ffe14d');
        await rt.sleep(120);
      }
    }

    /* ---------- 마지막 시도 ---------- */
    async function finalAttempt(winner) {
      const g = G();
      const r = g.r;
      let target;
      if (named) {
        target = winnerCap;
        if (!exposed(target) || target.x < g.guardX + r * 1.4 || target.x > g.gx + g.gw - r * 1.2) {
          ui.say('🔄', '마지막 판! 기계가 캡슐을 한 번 뒤섞는다');
          await stir(target);
        }
      } else {
        target = pickTarget({ unrevealedOnly: true });
      }
      st.marq = { text: 'LAST CHANCE', sub: '★ 이번엔 진짜다 ★', mode: 'win' };
      st.fever = 999;
      await ui.banner('LAST CHANCE', 1300, 'rainbow');
      ui.say('🔥', named ? `마지막 도전! 노리는 건… ${capName(target)}!` : '마지막 도전! 미스터리 캡슐을 노린다');
      await aim(target.x);
      const hd = await descendGrab(target);
      tweenHold(hd, 0, r * 1.7, 300);
      const flavor = rndPick(['clean', 'wobble', 'double', 'bounceIn', 'slowmo']);
      let extra = null;
      if (flavor === 'double') {
        extra = caps.filter((c) => c !== target && !c.gone && !c.held && Math.hypot(c.x - target.x, c.y - target.y) < r * 2.6).sort((a, b) => a.y - b.y)[0] || null;
        if (extra) {
          const e = hold(extra);
          tweenHold(e, (Math.sign(e.ox) || 1) * r * 1.35, r * 2.3, 300);
          ui.say('✌️', '두 개가 같이 올라온다?!');
        }
      }
      if (extra) {
        await cableTo(lerp(claw.L, g.minL, 0.55), 800);
        release(extra);
        ui.say('😮', '하나는 떨어지고… 진짜는 아직 잡혀 있다!');
        await cableTo(g.minL, 600);
      } else {
        await cableTo(g.minL, 1100);
      }
      ui.say('💓', '들어 올렸다! 이번엔 놓치지 마…!');
      await rt.sleep(300);
      if (flavor === 'slowmo') {
        st.slowmo = 1;
        ui.say('⏳', '슬로우 모션… 두근… 두근…');
        let last = 0;
        motorOn();
        const x0 = claw.x;
        await rt.tween(3200, (k, raw) => {
          claw.x = lerp(x0, g.homeX, k);
          if (raw - last > 0.18) { last = raw; beep(90, 0.12, 0.15); }
        }, ease.inOutQuad);
        motorOff();
        st.slowmo = 0;
      } else if (flavor === 'wobble') {
        await moveTo(g.guardX + r * 1.6, 1300, ease.outCubic);
        ui.say('😱', '어어?! 미끄러진다…?!');
        beep(140, 0.15, 0.12);
        claw.om += 1.4;
        await tweenHold(hd, r * 0.7, r * 2.2, 300);
        hd.wob = r * 0.3;
        await rt.tween(1300, (k) => { claw.open = 0.41 + Math.abs(Math.sin(k * 25)) * 0.07; });
        hd.wob = 0;
        ui.say('😤', '버텼다!!! 끝까지 간다!');
        floatText('버텼다!', g.x0 + g.cw / 2, g.gy + g.gh * 0.3, '#3dffa8');
        await moveTo(g.homeX, 800);
      } else if (flavor === 'bounceIn') {
        await moveTo(g.guardX - r * 0.3, 1250, ease.outCubic);
        await rt.sleep(300);
      } else {
        await moveTo(g.homeX, 1300);
      }
      await rt.sleep(350);
      if (!named) { target.person = winner; target.label = winner.name; }
      target.allowExit = true;
      if (flavor === 'bounceIn') {
        target.edge = -1;
        ui.say('🤞', '출구 모서리에… 맞았다?!');
      } else {
        ui.say('🤞', '집게 오픈…!');
      }
      release(target);
      await setOpen(1, 250);
      // 출구 통과 대기 (만일을 위해 시간 제한)
      let waited = 0;
      await rt.until(() => { waited += 50; return target.gone || waited > 4000; });
      if (!target.gone) target.gone = true;
      if (flavor === 'bounceIn') ui.say('🎉', '튕기더니… 들어갔다!!!');
      st.fever = 4;
      st.marq = { text: 'WINNER!', sub: '★ 축하합니다 ★', mode: 'win' };
      ui.log('🎯', `${tryNo}차 시도: 캡슐이 출구로 쏙!`);
      // 통로 → 상품 문
      st.chuteCap = { cap: target, k: 0 };
      tick(0.4);
      await rt.tween(700, (k) => { st.chuteCap.k = k; }, ease.inQuad);
      thud(0.7);
      st.shake = 8;
      await rt.tween(260, (k) => { st.doorOpen = k; }, ease.outBack);
      st.chuteCap = null;
      st.prize = { cap: target, x: g.doorCX, y: g.doorCY };
      fx.burst(g.doorCX, g.doorCY, { count: 30, speed: 220, colors: ['#ffe14d', '#ffffff', target.color], kind: 'star', size: 4, g: 200, life: 0.9 });
      notes([784, 988, 1175], 80, 0.1);
      rt.run(goHome);
      await reveal(target, winner);
    }

    async function reveal(cap, winner) {
      const g = G();
      st.rev = { cap, fx: st.prize.x, fy: st.prize.y, move: 0, dim: 0, rays: 0, shake: 0, split: 0, crack: 0, card: 0, name: winner.name };
      const R = st.rev;
      ui.say('🎁', '캡슐 개봉 타임! 과연 누구의 이름이…?');
      await rt.tween(900, (k) => { R.move = ease.outBack(k); R.dim = k; R.rays = k * 0.6; }, ease.linear);
      for (let i = 0; i < 3; i++) {
        tick(0.4);
        beep(330 + i * 110, 0.1, 0.1);
        await rt.tween(420, (k) => { R.shake = Math.sin(k * Math.PI) * (0.6 + i * 0.5); R.crack = (i + k) / 3; });
        await rt.sleep(220);
      }
      boom(0.7);
      st.flash = 1;
      st.shake = 20;
      const cx = view.w / 2;
      const cy = view.h * 0.44;
      fx.burst(cx, cy, { count: 120, speed: 620, colors: NEON, kind: 'confetti', size: 5, g: 420, life: 2.2 });
      fx.burst(cx, cy, { count: 50, speed: 420, colors: ['#ffe14d', '#ffffff', '#fff6c0'], kind: 'star', size: 6, g: 120, life: 1.6 });
      fx.ring(cx, cy, 'rgba(255,255,255,1)', 20, 700, 0.8, 6);
      fanfare();
      await rt.tween(500, (k) => { R.split = k; R.rays = 0.6 + k * 0.4; R.shake = 0; }, ease.outCubic);
      ui.say('🏆', `${winner.name} 당첨!`);
      ui.log('🏆', winner.name, { win: true, text: '당첨' });
      await rt.tween(800, (k) => { R.card = k; }, ease.outElastic);
      await rt.sleep(2000);
      void g;
    }

    /* ---------- 진행 ---------- */
    function buildFails(n) {
      const pool = rndShuffle(Object.keys(FAILS).filter((k) => k !== 'exitDrop'));
      const plan = ['exitDrop', ...pool.slice(0, n - 1)];
      if (n >= 5) plan[plan.length - 1] = 'exitDrop';
      const out = rndShuffle(plan);
      // 출구 직전 낙하 두 번이 연달아 나오지 않게
      for (let i = 1; i < out.length; i++) if (out[i] === out[i - 1]) [out[0], out[i]] = [out[i], out[0]];
      return out;
    }

    const run = async () => {
      startBtn.hidden = true;
      ui.speedBtn.hidden = false;
      const winner = participants[randomInt(participants.length)];
      winnerCap = named ? caps.find((c) => c.person?.id === winner.id) : null;
      const fails = rnd() < 0.6 ? 3 : 4;
      const plan = buildFails(fails);
      const evPool = rndShuffle(EVENTS);
      st.marq = { text: 'INSERT COIN', sub: '★ 코인을 넣어주세요 ★', mode: 'normal' };
      await insertCoin(2 + Math.floor(rnd() * 2));
      st.marq = { ...DEFAULT_MARQ };
      await ui.banner('GAME START', 1100);
      ui.log('🕹️', named ? `${N}명의 이름 캡슐로 게임 시작!` : `${N}명 → 미스터리 캡슐 ${MYSTERY_COUNT}개! 이름은 집어 올릴 때 공개`);
      for (let i = 0; i <= fails; i++) {
        const final = i === fails;
        tryNo = i + 1;
        hud();
        if (credits <= 0) {
          ui.say('🪙', '크레딧이 없다! 동전 추가 투입!');
          ui.log('🪙', '동전 추가 투입');
          await insertCoin(1);
        }
        if (!final && i > 0 && evPool.length && rnd() < 0.75) {
          await runEvent(evPool.pop());
          if (evPool.length && rnd() < 0.2) await runEvent(evPool.pop());
        } else if (final && evPool.length && rnd() < 0.35) {
          await runEvent(evPool.pop());
        }
        credits--;
        hud();
        if (final) await finalAttempt(winner);
        else await failAttempt(plan[i], winner);
        st.fever = Math.min(st.fever, 3);
        claw.nerf = false;
        await rt.sleep(350);
      }
      finish({ id: winner.id, name: winner.name });
    };

    // 준비 화면
    layout();
    for (const c of caps) makeSprite(c);
    spawnPile();
    tryNo = 0;
    hud();
    ui.say('🕹️', named ? `${N}명의 이름 캡슐이 들어 있어요. 출구로 들어간 캡슐의 주인이 당첨!` : `${N}명! 미스터리 캡슐 속 이름이 출구로 나오면 당첨`);
    startBtn.addEventListener('click', () => {
      unlockAudio();
      rt.run(run);
    });
    return () => rt.destroy();
  },
};
