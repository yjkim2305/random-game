// 악어 이빨: 돌아가며 이빨을 하나씩 누르다가 콱! 물린 사람이 당첨.
// 당첨자와 "몇 번째 이빨에서 물릴지"는 시작 순간 crypto(randomInt)로 정한다 (turnkit.planTurns / seatPlayers).
// 어떤 이빨을 고르는지, 하품·재채기 같은 이벤트는 연출일 뿐 결과를 바꾸지 않는다.
import { randomInt } from '../random.js';
import { unlockAudio, fanfare } from '../fx.js';
import { createRuntime, setupCanvas, loop, gameShell, Particles, ease, lerp, clamp, rnd, rr, TAU, NEON, emojiAt, rrect, star } from './kit.js';
import {
  planTurns, seatPlayers, makeAvatar, drawBlob, nameTag, comicBurst, speech, createSfx,
  TurnHUD, TurnFX, TURN_EVENTS, COSMETIC_TURN, naiveQueue, hsl,
} from './turnkit.js';

const CROC_EVENTS = [
  { id: 'yawn', emoji: '🥱', text: '악어가 쩌어억 하품을 한다… 입이 더 커졌다!' },
  { id: 'sneeze', emoji: '🤧', text: '에… 에… 에취!! 악어 재채기 폭발' },
  { id: 'wink', emoji: '😉', text: '악어가 윙크를 날렸다. 무슨 뜻이지…?' },
  { id: 'tears', emoji: '😢', text: '악어의 눈물… 절대 믿으면 안 돼요' },
  { id: 'sparkle', emoji: '✨', text: '이빨 하나가 반짝! 저게 수상한데…?' },
  { id: 'drool', emoji: '🤤', text: '주르륵… 악어가 침을 흘린다. 배고픈가 봐' },
  { id: 'fake', emoji: '😈', text: '콱?! …속았지? 악어의 깜짝 물기 시늉!' },
  { id: 'dentist', emoji: '🦷', text: '치과 의사 선생님 등장! 정기 검진 시간입니다' },
  { id: 'sleepy', emoji: '😴', text: '악어가 꾸벅꾸벅 졸기 시작했다… 입이 내려온다?!' },
  { id: 'fly', emoji: '🪰', text: '파리 한 마리가 윙~ 악어 눈이 따라간다' },
  { id: 'growl', emoji: '🫃', text: '꼬르르륵… 악어 배에서 천둥소리가 난다' },
  { id: 'blush', emoji: '☺️', text: '악어가 수줍게 볼을 붉혔다. 귀여운 척 금지!' },
];
const LATE = new Set(['fake', 'sleepy']);
const SKIN = '#ffd2b0';

export default {
  id: 'croc',
  name: '악어 이빨',
  icon: '🐊',
  description: '이빨을 하나씩 꾹… 숨겨진 이빨을 누르면 콱! 물린 사람이 당첨',
  minPlayers: 2,

  mount(el, { participants, finish }) {
    const rt = createRuntime();
    const ui = gameShell(rt, el, {
      cls: 'gm-croc',
      controls: '<button class="btn neon big" id="cr-start">🐊 이빨 누르기 시작!</button>',
      logEmpty: '🐊 이빨 기록이 여기에 쌓입니다',
    });
    const startBtn = ui.q('#cr-start');
    const sfx = createSfx(rt);
    const fx = new Particles();
    const tfx = new TurnFX(rt, sfx);
    const hud = new TurnHUD(ui.hud, '위험도');

    /* ---------- 상태 ---------- */
    let t = 0;
    let shake = 0;
    let flash = 0;
    let tension = 0;
    let geo = null;
    let K = 12;
    let teeth = [];
    const croc = {
      open: 1, lidL: 0, lidR: 0, sleepy: 0, blinkT: 2, look: { x: 0, y: 0.3 }, lookAt: null, tears: 0, drool: 0, blush: 0,
      tremble: 0, nostril: 0, mood: 'normal', tilt: 0, smile: 0,
    };
    const hand = { x: 0, y: 0, alpha: 0, av: null, hurt: 0, shakeAmp: 0, base: null };
    const face = { av: null, off: 1, mood: 'normal', blind: false, hands: 'none', messy: false };
    let bubble = null;
    let burst = null;
    let dentist = null;
    let fly = null;
    let zzz = 0;
    let stars = 0;
    let seatsAv = [];
    let fatal = -1;
    let ambientBeat = 0;
    const fireflies = Array.from({ length: 26 }, () => ({ x: rnd(), y: rr(0.05, 0.75), p: rnd() * TAU, s: rr(0.4, 1.2) }));
    const leaves = Array.from({ length: 9 }, (_, i) => ({ side: i % 2 ? 1 : -1, y: rr(-0.1, 0.8), a: rr(-0.6, 0.6), s: rr(0.6, 1.2), d: rr(0.4, 1) }));

    const view = setupCanvas(rt, ui.scene, ui.canvas, () => { geo = null; });

    function G() {
      if (geo) return geo;
      const { w, h } = view;
      const port = h > w * 1.05;
      const JL = port ? w * 0.76 : Math.min(w * 0.56, h * 0.98);
      const hx = port ? w * 0.2 : w * 0.5 - JL * 0.42;
      const hy = h * (port ? 0.62 : 0.64);
      const tw = ((JL * 0.77) / K) * 0.8;
      const th = tw * 1.4;
      const fr = Math.min(w, h) * (port ? 0.13 : 0.12);
      // 예전 이름(FW, cx, lipY, gapMax, MW)은 이벤트 연출 위치 계산용 별칭
      geo = {
        w, h, port, JL, hx, hy, tw, th, fr, thMax: 0.5,
        FW: JL * 0.8, MW: JL * 0.77, cx: hx + JL * 0.5, lipY: hy, gapMax: JL * 0.3,
        faceX: w * (port ? 0.15 : 0.1), waterY: hy + JL * (port ? 0.2 : 0.17),
      };
      return geo;
    }
    let ang = 0; // 윗턱 각도 (라디안)
    const angNow = () => G().thMax * croc.open + (rnd() - 0.5) * (croc.tremble * 2 + tension * 0.02) + croc.tilt;
    const sNear = (i) => 0.16 + (i / Math.max(1, K - 1)) * 0.77;
    const tipR = (s) => (s > 0.86 ? Math.sqrt(Math.max(0, 1 - ((s - 0.86) / 0.16) ** 2)) : 1);
    const fl = (s) => G().JL * (0.095 - 0.03 * s) * Math.max(0.2, tipR(s));
    const tl = (s) => G().JL * (0.12 - 0.05 * s) * Math.max(0.45, tipR(s));
    const hu = (s) => G().JL * (0.13 - 0.06 * s) * Math.max(0.5, tipR(s));
    const X = (s) => G().hx + s * G().JL;
    const rimY = (s) => G().hy - G().JL * 0.015 * s;
    const rimU = (s) => -G().JL * 0.015 * s; // 윗턱 로컬 입술선
    function upperPt(lx, ly) {
      const c = Math.cos(-ang);
      const sn = Math.sin(-ang);
      return { x: G().hx + lx * c - ly * sn, y: G().hy + lx * sn + ly * c };
    }
    const toothBase = (i) => ({ x: X(sNear(i)), y: rimY(sNear(i)) + 1 });
    const toothScale = (i) => 0.82 + Math.sin(sNear(i) * Math.PI) * 0.3;
    const toothTop = (i) => toothBase(i).y - G().th * toothScale(i) * (1 - 0.6 * teeth[i].depth);
    const eyeLocal = () => ({ x: G().JL * 0.03, y: -hu(0) - G().JL * 0.005 });
    const eyePos = () => { const e = eyeLocal(); return upperPt(e.x, e.y); };
    const nostrilLocal = () => ({ x: G().JL * 0.9, y: rimU(0.9) - hu(0.9) - G().JL * 0.02 });
    const nostrilPos = () => { const p = nostrilLocal(); return upperPt(p.x, p.y); };
    const headTop = () => eyePos().y - G().JL * 0.09;
    const mouthPt = (s) => { const u = upperPt(s * G().JL, rimU(s)); return { x: (u.x + X(s)) / 2, y: (u.y + rimY(s)) / 2 }; };
    // 이벤트용 별칭 (u: 0..1 → 앞니 줄)
    const uS = (u) => 0.16 + u * 0.77;
    const uX = (u) => X(uS(u));
    const lowerLip = (u) => rimY(uS(u));
    const upperLip = (u) => upperPt(uS(u) * G().JL, rimU(uS(u))).y;
    const toothU = (i) => (sNear(i) - 0.16) / 0.77;

    /* ---------- 배경 ---------- */
    function drawBg(ctx) {
      const { w, h, waterY } = G();
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#071a2e');
      g.addColorStop(0.45, '#0d3a45');
      g.addColorStop(1, '#0a2a2a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // 달빛
      const mx = w * 0.5;
      const my = h * 0.05;
      const mg = ctx.createRadialGradient(mx, my, 0, mx, my, h * 0.7);
      mg.addColorStop(0, 'rgba(160,255,220,.22)');
      mg.addColorStop(1, 'rgba(160,255,220,0)');
      ctx.fillStyle = mg;
      ctx.fillRect(0, 0, w, h);
      // 빛줄기
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const x = w * (0.2 + i * 0.2) + Math.sin(t * 0.3 + i) * 20;
        const lg = ctx.createLinearGradient(x, 0, x + w * 0.1, waterY);
        lg.addColorStop(0, 'rgba(140,255,210,.08)');
        lg.addColorStop(1, 'rgba(140,255,210,0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(x - w * 0.03, 0);
        ctx.lineTo(x + w * 0.03, 0);
        ctx.lineTo(x + w * 0.16, waterY);
        ctx.lineTo(x + w * 0.04, waterY);
        ctx.fill();
      }
      ctx.restore();
      // 정글 잎
      for (const l of leaves) {
        const x = l.side < 0 ? -w * 0.02 : w * 1.02;
        const y = l.y * h;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(l.a + Math.sin(t * 0.8 + l.y * 5) * 0.04 + (l.side < 0 ? 0 : Math.PI));
        const s = Math.min(w, h) * 0.35 * l.s;
        const lg = ctx.createLinearGradient(0, 0, s, 0);
        lg.addColorStop(0, `rgba(10,${60 + l.d * 40},45,.95)`);
        lg.addColorStop(1, `rgba(20,${90 + l.d * 50},60,.9)`);
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(s * 0.5, -s * 0.32, s, 0);
        ctx.quadraticCurveTo(s * 0.5, s * 0.32, 0, 0);
        ctx.fill();
        ctx.strokeStyle = 'rgba(120,220,150,.25)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(s * 0.95, 0);
        ctx.stroke();
        ctx.restore();
      }
      // 반딧불
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const f of fireflies) {
        const x = (f.x + Math.sin(t * 0.2 * f.s + f.p) * 0.03) * w;
        const y = (f.y + Math.cos(t * 0.3 * f.s + f.p) * 0.03) * h;
        const a = 0.4 + 0.6 * Math.max(0, Math.sin(t * 2 * f.s + f.p));
        const rg = ctx.createRadialGradient(x, y, 0, x, y, 9);
        rg.addColorStop(0, `rgba(220,255,140,${a})`);
        rg.addColorStop(1, 'rgba(220,255,140,0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawWater(ctx) {
      const { w, h, waterY, cx, FW } = G();
      ctx.save();
      const wg = ctx.createLinearGradient(0, waterY, 0, h);
      wg.addColorStop(0, 'rgba(40,160,150,.78)');
      wg.addColorStop(1, 'rgba(5,40,50,.95)');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 12) ctx.lineTo(x, waterY + Math.sin(x * 0.03 + t * 2) * 3 + Math.sin(x * 0.011 - t) * 2);
      ctx.lineTo(w, h);
      ctx.fill();
      ctx.strokeStyle = 'rgba(200,255,240,.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 12) {
        const y = waterY + Math.sin(x * 0.03 + t * 2) * 3 + Math.sin(x * 0.011 - t) * 2;
        if (x) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.stroke();
      // 물결 고리
      for (let k = 0; k < 3; k++) {
        const p = (t * 0.4 + k / 3) % 1;
        ctx.strokeStyle = `rgba(200,255,240,${0.35 * (1 - p)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(cx, waterY + 6, FW * (0.45 + p * 0.25), FW * (0.03 + p * 0.02), 0, 0, TAU);
        ctx.stroke();
      }
      // 반짝임
      ctx.fillStyle = 'rgba(220,255,250,.5)';
      for (let i = 0; i < 14; i++) {
        const x = ((i * 0.137 + t * 0.02) % 1) * w;
        const y = waterY + 10 + ((i * 37) % 60) / 60 * (h - waterY - 14);
        ctx.fillRect(x, y, 10 + (i % 3) * 6, 1.5);
      }
      ctx.restore();
    }

    /* ---------- 악어 ---------- */
    const greenG = (ctx, y0, y1) => {
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, '#9be86f');
      g.addColorStop(0.4, '#43b552');
      g.addColorStop(1, '#17663a');
      return g;
    };

    function drawBody(ctx) {
      const { hx, hy, JL } = G();
      ctx.save();
      // 꼬리
      ctx.strokeStyle = '#1f7a3c';
      ctx.lineCap = 'round';
      ctx.lineWidth = JL * 0.12;
      ctx.beginPath();
      ctx.moveTo(hx - JL * 0.45, hy + JL * 0.14);
      ctx.quadraticCurveTo(hx - JL * 0.85, hy + JL * 0.05 + Math.sin(t * 1.2) * JL * 0.03, hx - JL * 1.1, hy - JL * 0.05);
      ctx.stroke();
      const bg = ctx.createRadialGradient(hx - JL * 0.3, hy - JL * 0.02, JL * 0.05, hx - JL * 0.25, hy + JL * 0.15, JL * 0.55);
      bg.addColorStop(0, '#4cc25a');
      bg.addColorStop(1, '#0f4a26');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.ellipse(hx - JL * 0.28, hy + JL * 0.13, JL * 0.42, JL * 0.17, -0.05, 0, TAU);
      ctx.fill();
      // 등 가시
      ctx.fillStyle = '#1a6a34';
      for (let i = 0; i < 7; i++) {
        const x = hx - JL * (0.08 + i * 0.1);
        const y = hy - JL * 0.03 + i * JL * 0.004 + (i === 0 ? JL * 0.02 : 0);
        ctx.beginPath();
        ctx.moveTo(x - JL * 0.03, y + JL * 0.02);
        ctx.lineTo(x, y - JL * 0.035);
        ctx.lineTo(x + JL * 0.03, y + JL * 0.02);
        ctx.fill();
      }
      // 앞발
      const ax = hx + JL * 0.04;
      const ay = hy + JL * 0.17;
      const ag = ctx.createRadialGradient(ax - JL * 0.02, ay - JL * 0.03, 2, ax, ay, JL * 0.1);
      ag.addColorStop(0, '#7fdc68');
      ag.addColorStop(1, '#25803c');
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.ellipse(ax, ay, JL * 0.09, JL * 0.06, 0.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff6d8';
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.ellipse(ax + JL * (0.05 + k * 0.025), ay + JL * (0.035 - k * 0.012), JL * 0.012, JL * 0.02, -0.5, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawMouthBack(ctx) {
      // 입속 어두운 공간 (아래턱 바닥 먼 쪽 ~ 윗턱 입천장 먼 쪽)
      const { JL } = G();
      const pk = clamp(ang / G().thMax, 0, 1.4) * 0.55;
      ctx.save();
      ctx.beginPath();
      for (let k = 0; k <= 24; k++) {
        const s = -0.04 + (k / 24) * 1.04;
        const y = rimY(s) - fl(s);
        if (k) ctx.lineTo(X(s), y); else ctx.moveTo(X(s), y);
      }
      for (let k = 24; k >= 0; k--) {
        const s = -0.04 + (k / 24) * 1.04;
        const p = upperPt(s * JL, rimU(s) + fl(s) * pk);
        ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      const m = mouthPt(0.1);
      const g = ctx.createRadialGradient(m.x, m.y, 2, m.x, m.y, JL * 0.8);
      g.addColorStop(0, '#0a0006');
      g.addColorStop(0.55, '#2a0412');
      g.addColorStop(1, '#4e0b22');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();
    }

    function drawLowerJaw(ctx) {
      const { JL, tw, th } = G();
      ctx.save();
      // 입 바닥 (위에서 본 면)
      ctx.beginPath();
      for (let k = 0; k <= 30; k++) {
        const s = -0.04 + (k / 30) * 1.06;
        if (k) ctx.lineTo(X(s), rimY(s)); else ctx.moveTo(X(s), rimY(s));
      }
      for (let k = 30; k >= 0; k--) {
        const s = -0.04 + (k / 30) * 1.06;
        ctx.lineTo(X(s), rimY(s) - fl(s));
      }
      ctx.closePath();
      const fg = ctx.createLinearGradient(0, rimY(0.5) - fl(0.5), 0, rimY(0.5));
      fg.addColorStop(0, '#7a1430');
      fg.addColorStop(1, '#d24a6a');
      ctx.fillStyle = fg;
      ctx.fill();
      // 혀
      const tx = X(0.36);
      const ty = rimY(0.36) - fl(0.36) * 0.5;
      const tg = ctx.createRadialGradient(tx - JL * 0.05, ty - fl(0.36) * 0.2, 2, tx, ty, JL * 0.28);
      tg.addColorStop(0, '#ffb3c6');
      tg.addColorStop(0.5, '#ff6f91');
      tg.addColorStop(1, '#c0345a');
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.ellipse(tx, ty, JL * 0.27, fl(0.36) * 0.36, -0.015, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(140,20,60,.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx - JL * 0.2, ty);
      ctx.lineTo(tx + JL * 0.18, ty - JL * 0.004);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.4)';
      ctx.beginPath();
      ctx.ellipse(tx - JL * 0.06, ty - fl(0.36) * 0.15, JL * 0.07, fl(0.36) * 0.06, 0, 0, TAU);
      ctx.fill();
      // 먼 쪽 작은 이빨
      for (let k = 0; k < 9; k++) {
        const s = 0.2 + (k / 8) * 0.72;
        const x = X(s);
        const y = rimY(s) - fl(s) + 1;
        toothShape(ctx, x, y, tw * 0.55, th * 0.45);
        ctx.fillStyle = '#d8cfb6';
        ctx.fill();
      }
      // 옆면 (턱)
      ctx.beginPath();
      ctx.moveTo(X(-0.3), rimY(-0.3) + tl(0) * 0.3);
      for (let k = 0; k <= 30; k++) {
        const s = -0.25 + (k / 30) * 1.25;
        ctx.lineTo(X(s), rimY(s));
      }
      ctx.bezierCurveTo(X(1) + JL * 0.05, rimY(1), X(1) + JL * 0.05, rimY(1) + tl(1), X(0.96), rimY(0.96) + tl(0.96));
      for (let k = 30; k >= 0; k--) {
        const s = -0.22 + (k / 30) * 1.18;
        ctx.lineTo(X(s), rimY(s) + tl(s));
      }
      ctx.closePath();
      const g = ctx.createLinearGradient(0, rimY(0.4), 0, rimY(0.4) + tl(0.2));
      g.addColorStop(0, '#5fcf5e');
      g.addColorStop(0.45, '#35a04c');
      g.addColorStop(0.75, '#d8ef8c');
      g.addColorStop(1, '#a5c65c');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(10,60,30,.45)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(150,180,80,.55)';
      ctx.lineWidth = 1.5;
      for (let k = 0; k < 6; k++) {
        const s = 0.05 + k * 0.15;
        ctx.beginPath();
        ctx.moveTo(X(s), rimY(s) + tl(s) * 0.62);
        ctx.lineTo(X(s), rimY(s) + tl(s) * 0.95);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,.2)';
      ctx.beginPath();
      ctx.ellipse(X(0.45), rimY(0.45) + tl(0.45) * 0.25, JL * 0.25, tl(0.45) * 0.1, -0.015, 0, TAU);
      ctx.fill();
      // 잇몸
      ctx.strokeStyle = '#ff7f9e';
      ctx.lineWidth = tw * 0.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(X(0.1), rimY(0.1));
      ctx.lineTo(X(0.97), rimY(0.97));
      ctx.stroke();
      ctx.restore();
    }

    function toothShape(ctx, x, yb, w, h, down = false) {
      const d = down ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(x - w / 2, yb);
      ctx.bezierCurveTo(x - w / 2, yb + d * h * 0.6, x - w * 0.2, yb + d * h, x, yb + d * h);
      ctx.bezierCurveTo(x + w * 0.2, yb + d * h, x + w / 2, yb + d * h * 0.6, x + w / 2, yb);
      ctx.closePath();
    }

    function drawLowerTeeth(ctx) {
      const { tw, th } = G();
      for (let i = 0; i < K; i++) {
        const tt = teeth[i];
        const b = toothBase(i);
        const sc = toothScale(i) * tt.scale;
        const w = tw * sc;
        const hh = th * sc * (1 - 0.6 * tt.depth);
        const x = b.x;
        const yb = b.y;
        toothShape(ctx, x, yb, w, hh);
        const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
        if (i === fatal) {
          g.addColorStop(0, '#b0102a');
          g.addColorStop(0.4, '#ff6b7a');
          g.addColorStop(1, '#8a0a20');
        } else if (tt.pressed) {
          g.addColorStop(0, '#8f8a7e');
          g.addColorStop(0.4, '#cfc8b5');
          g.addColorStop(1, '#726c62');
        } else {
          g.addColorStop(0, '#d9d2bd');
          g.addColorStop(0.35, '#ffffff');
          g.addColorStop(1, '#bdb49c');
        }
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(90,60,40,.4)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,.85)';
        ctx.beginPath();
        ctx.ellipse(x - w * 0.16, yb - hh * 0.58, w * 0.08, hh * 0.18, 0, 0, TAU);
        ctx.fill();
        if (tt.glint > 0) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = `rgba(255,255,220,${tt.glint})`;
          star(ctx, x - w * 0.1, yb - hh * 0.75, w * 0.8, w * 0.14, 4, t * 2);
          ctx.fill();
          ctx.restore();
        }
        if (i === fatal) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const rg = ctx.createRadialGradient(x, yb - hh / 2, 0, x, yb - hh / 2, w * 1.8);
          rg.addColorStop(0, `rgba(255,60,80,${0.5 + 0.3 * Math.sin(t * 8)})`);
          rg.addColorStop(1, 'rgba(255,60,80,0)');
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(x, yb - hh / 2, w * 1.8, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    function drawUpperJaw(ctx) {
      const { hx, hy, JL, tw, th } = G();
      const pk = clamp(ang / G().thMax, 0, 1.4) * 0.55;
      const L = (s) => s * JL;
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(-ang);
      // 입천장 (아래에서 본 면)
      if (pk > 0.02) {
        ctx.beginPath();
        for (let k = 0; k <= 30; k++) {
          const s = -0.04 + (k / 30) * 1.06;
          if (k) ctx.lineTo(L(s), rimU(s)); else ctx.moveTo(L(s), rimU(s));
        }
        for (let k = 30; k >= 0; k--) {
          const s = -0.04 + (k / 30) * 1.06;
          ctx.lineTo(L(s), rimU(s) + fl(s) * pk);
        }
        ctx.closePath();
        const pg = ctx.createLinearGradient(0, 0, 0, fl(0.3) * pk);
        pg.addColorStop(0, '#e05a7a');
        pg.addColorStop(1, '#7a1430');
        ctx.fillStyle = pg;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,160,185,.45)';
        ctx.lineWidth = 1.5;
        for (let k = 0; k < 7; k++) {
          const s = 0.12 + k * 0.11;
          ctx.beginPath();
          ctx.moveTo(L(s) - JL * 0.02, rimU(s) + fl(s) * pk * 0.25);
          ctx.quadraticCurveTo(L(s), rimU(s) + fl(s) * pk * 0.55, L(s) - JL * 0.02, rimU(s) + fl(s) * pk * 0.85);
          ctx.stroke();
        }
        // 먼 쪽 윗니
        for (let k = 0; k < 9; k++) {
          const s = 0.18 + (k / 8) * 0.74;
          toothShape(ctx, L(s), rimU(s) + fl(s) * pk - 1, tw * 0.5, th * 0.42 * Math.min(1, pk), true);
          ctx.fillStyle = '#d8cfb6';
          ctx.fill();
        }
      }
      // 가까운 쪽 윗니 (아래로)
      for (let k = 0; k <= K; k++) {
        const s = sNear(0) - (sNear(1) - sNear(0)) / 2 + k * (sNear(1) - sNear(0));
        if (s > 0.98) continue;
        const sc = 0.72 + Math.sin(s * Math.PI) * 0.25;
        toothShape(ctx, L(s), rimU(s) - 1, tw * sc, th * sc * 0.85, true);
        const g = ctx.createLinearGradient(L(s) - tw / 2, 0, L(s) + tw / 2, 0);
        g.addColorStop(0, '#d2cab3');
        g.addColorStop(0.35, '#ffffff');
        g.addColorStop(1, '#b5ab92');
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(90,60,40,.35)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      // 먼 쪽 눈 (뒤)
      const e = eyeLocal();
      drawEye(ctx, e.x - JL * 0.075, e.y - JL * 0.03, JL * 0.06, true);
      // 머리 옆면
      ctx.beginPath();
      ctx.moveTo(L(-0.2), rimU(0) + JL * 0.03);
      for (let k = 0; k <= 30; k++) {
        const s = -0.12 + (k / 30) * 1.12;
        ctx.lineTo(L(s), rimU(s) - 2);
      }
      ctx.bezierCurveTo(L(1) + JL * 0.045, rimU(1), L(1) + JL * 0.04, rimU(1) - hu(1) - JL * 0.03, L(0.95), rimU(0.95) - hu(0.95) - JL * 0.02);
      for (let k = 30; k >= 0; k--) {
        const s = -0.12 + (k / 30) * 1.07;
        const bump = s > 0.15 && s < 0.82 ? Math.max(0, Math.sin(s * 70)) * JL * 0.008 : 0;
        ctx.lineTo(L(s), rimU(s) - hu(s) - bump);
      }
      ctx.bezierCurveTo(L(-0.22), -hu(0) * 1.05, L(-0.3), -hu(0) * 0.3, L(-0.2), rimU(0) + JL * 0.03);
      ctx.closePath();
      ctx.fillStyle = greenG(ctx, -hu(0) * 1.1, JL * 0.02);
      ctx.fill();
      ctx.strokeStyle = 'rgba(10,60,30,.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // 미소 입술선
      ctx.strokeStyle = '#145a2e';
      ctx.lineWidth = JL * 0.012;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(L(0.92), rimU(0.92) - JL * 0.012);
      for (let k = 0; k <= 20; k++) {
        const s = 0.92 - (k / 20) * 0.98;
        ctx.lineTo(L(s), rimU(s) - JL * 0.012 - Math.sin(s * 40) * JL * 0.003);
      }
      ctx.quadraticCurveTo(L(-0.1), rimU(0) - JL * 0.02, L(-0.11), rimU(0) - JL * 0.055);
      ctx.stroke();
      // 비늘 (판)
      for (let k = 0; k < 8; k++) {
        const s = 0.16 + k * 0.085;
        const y = rimU(s) - hu(s) * 0.62;
        const rg = ctx.createRadialGradient(L(s) - JL * 0.006, y - JL * 0.006, 1, L(s), y, JL * 0.025);
        rg.addColorStop(0, 'rgba(170,240,140,.55)');
        rg.addColorStop(1, 'rgba(20,90,40,.35)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.ellipse(L(s), y, JL * 0.024, hu(s) * 0.16, 0, 0, TAU);
        ctx.fill();
      }
      // 광택
      ctx.fillStyle = 'rgba(255,255,255,.25)';
      ctx.beginPath();
      ctx.ellipse(L(0.45), rimU(0.45) - hu(0.45) * 0.82, JL * 0.28, hu(0.45) * 0.08, -0.015 - 0.06, 0, TAU);
      ctx.fill();
      // 콧구멍 혹
      const n = nostrilLocal();
      const ng = ctx.createRadialGradient(n.x - JL * 0.01, n.y - JL * 0.012, 1, n.x, n.y, JL * 0.04);
      ng.addColorStop(0, '#b6f58c');
      ng.addColorStop(1, '#3aa64e');
      ctx.fillStyle = ng;
      ctx.beginPath();
      ctx.ellipse(n.x, n.y, JL * 0.04, JL * 0.03, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#0d3a1c';
      ctx.beginPath();
      ctx.ellipse(n.x + JL * 0.012, n.y - JL * 0.006, JL * (0.008 + croc.nostril * 0.008), JL * (0.012 + croc.nostril * 0.006), 0.4, 0, TAU);
      ctx.fill();
      // 볼터치
      ctx.fillStyle = `rgba(255,110,150,${0.25 + 0.5 * croc.blush})`;
      ctx.beginPath();
      ctx.ellipse(L(0.1), rimU(0.1) - hu(0.1) * 0.3, JL * 0.045, JL * 0.02, 0, 0, TAU);
      ctx.fill();
      // 가까운 눈
      drawEye(ctx, e.x, e.y, JL * 0.078, false);
      ctx.restore();
    }

    function drawEye(ctx, ex, ey, ER, far) {
      // 눈두덩
      ctx.fillStyle = greenG(ctx, ey - ER * 1.3, ey + ER);
      ctx.beginPath();
      ctx.arc(ex, ey, ER * 1.18, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(10,60,30,.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
      const wg = ctx.createRadialGradient(ex - ER * 0.3, ey - ER * 0.3, 1, ex, ey, ER);
      wg.addColorStop(0, far ? '#e6eee8' : '#ffffff');
      wg.addColorStop(1, far ? '#a9b8b0' : '#d6e4de');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.arc(ex, ey, ER * 0.9, 0, TAU);
      ctx.fill();
      // 시선 (월드 → 로컬 회전)
      let lx = croc.look.x;
      let ly = croc.look.y;
      if (croc.lookAt) {
        const ew = upperPt(ex, ey);
        const dx = croc.lookAt.x - ew.x;
        const dy = croc.lookAt.y - ew.y;
        const d = Math.hypot(dx, dy) || 1;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        lx = (dx * c - dy * s) / d;
        ly = (dx * s + dy * c) / d;
      }
      const px = ex + lx * ER * 0.34;
      const py = ey + ly * ER * 0.34;
      const ig = ctx.createRadialGradient(px, py, 1, px, py, ER * 0.55);
      ig.addColorStop(0, '#ffe58a');
      ig.addColorStop(0.7, '#e39a1c');
      ig.addColorStop(1, '#8a560a');
      ctx.fillStyle = ig;
      ctx.beginPath();
      ctx.arc(px, py, ER * 0.55, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#120a06';
      ctx.beginPath();
      ctx.ellipse(px, py, ER * (croc.mood === 'angry' ? 0.1 : 0.2), ER * 0.42, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(px - ER * 0.2, py - ER * 0.22, ER * 0.16, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px + ER * 0.16, py + ER * 0.18, ER * 0.07, 0, TAU);
      ctx.fill();
      const lid = clamp(Math.max(far ? croc.lidL : croc.lidR, croc.sleepy * 0.65), 0, 1);
      if (lid > 0.01) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(ex, ey, ER * 0.93, 0, TAU);
        ctx.clip();
        ctx.fillStyle = greenG(ctx, ey - ER, ey + ER);
        ctx.fillRect(ex - ER, ey - ER, ER * 2, ER * 2 * lid);
        ctx.strokeStyle = '#0d3a1c';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(ex - ER, ey - ER + ER * 2 * lid);
        ctx.lineTo(ex + ER, ey - ER + ER * 2 * lid);
        ctx.stroke();
        ctx.restore();
      }
      // 눈썹
      ctx.strokeStyle = '#174f2a';
      ctx.lineWidth = ER * 0.17;
      ctx.lineCap = 'round';
      const a = croc.mood === 'angry' ? 0.4 : croc.mood === 'sad' ? -0.35 : 0;
      ctx.beginPath();
      ctx.moveTo(ex - ER * 0.75, ey - ER * 1.3 - a * ER * 0.4);
      ctx.lineTo(ex + ER * 0.75, ey - ER * 1.3 + a * ER * 0.4);
      ctx.stroke();
      if (croc.tears > 0 && !far) {
        ctx.fillStyle = `rgba(140,210,255,${0.85 * croc.tears})`;
        for (let k = 0; k < 3; k++) {
          const p = (t * 0.9 + k / 3) % 1;
          ctx.beginPath();
          ctx.ellipse(ex + ER * 0.5 + p * ER * 0.3, ey + ER * 0.8 + p * G().JL * 0.16, ER * 0.12, ER * 0.18, 0, 0, TAU);
          ctx.fill();
        }
      }
    }

    function drawDrool(ctx) {
      if (croc.drool <= 0) return;
      const { JL } = G();
      const p = upperPt(0.55 * JL, rimU(0.55) + G().th * 0.6);
      const len = croc.drool * JL * 0.16;
      ctx.save();
      const g = ctx.createLinearGradient(p.x, p.y, p.x, p.y + len);
      g.addColorStop(0, 'rgba(200,240,255,.85)');
      g.addColorStop(1, 'rgba(200,240,255,.55)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(p.x - 3, p.y);
      ctx.quadraticCurveTo(p.x - 2, p.y + len * 0.7, p.x - 6, p.y + len);
      ctx.arc(p.x, p.y + len, 6, Math.PI, 0, true);
      ctx.quadraticCurveTo(p.x + 2, p.y + len * 0.7, p.x + 3, p.y);
      ctx.fill();
      ctx.restore();
    }

    /* ---------- 손 · 플레이어 ---------- */
    function handBase() {
      const { h, faceX, fr } = G();
      return { x: faceX + fr * 1.2, y: h + fr * 0.4 };
    }

    function drawHand(ctx) {
      if (!hand.av || hand.alpha <= 0) return;
      const { fr, tw } = G();
      const b = handBase();
      const tx = hand.x + (rnd() - 0.5) * hand.shakeAmp;
      const ty = hand.y + (rnd() - 0.5) * hand.shakeAmp;
      const ang = Math.atan2(ty - b.y, tx - b.x);
      const L = Math.hypot(tx - b.x, ty - b.y);
      const s = Math.max(tw * 1.35, fr * 0.46); // 손 크기
      ctx.save();
      ctx.globalAlpha = hand.alpha;
      ctx.translate(b.x, b.y);
      ctx.rotate(ang);
      // 소매
      const sl = L - s * 2.1;
      const sg = ctx.createLinearGradient(0, -s * 0.7, 0, s * 0.7);
      sg.addColorStop(0, hsl(hand.av.hue, 85, 68));
      sg.addColorStop(0.5, hsl(hand.av.hue, 75, 52));
      sg.addColorStop(1, hsl(hand.av.hue, 70, 34));
      ctx.fillStyle = sg;
      rrect(ctx, -s, -s * 0.62, sl + s, s * 1.24, s * 0.5);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      rrect(ctx, sl - s * 0.35, -s * 0.66, s * 0.4, s * 1.32, s * 0.2);
      ctx.fill();
      // 손바닥
      const px = sl + s * 0.5;
      const pg = ctx.createRadialGradient(px - s * 0.2, -s * 0.25, 2, px, 0, s * 0.8);
      pg.addColorStop(0, '#ffe6d2');
      pg.addColorStop(1, '#e8a882');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.ellipse(px, 0, s * 0.62, s * 0.55, 0, 0, TAU);
      ctx.fill();
      // 접은 손가락
      ctx.fillStyle = '#f2bf9c';
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.ellipse(px + s * 0.45, s * (0.05 + k * 0.2), s * 0.22, s * 0.12, 0, 0, TAU);
        ctx.fill();
      }
      // 엄지
      ctx.beginPath();
      ctx.ellipse(px + s * 0.2, -s * 0.5, s * 0.25, s * 0.12, -0.6, 0, TAU);
      ctx.fill();
      // 검지
      const fl = L - px;
      const fg = ctx.createLinearGradient(0, -s * 0.2, 0, s * 0.2);
      fg.addColorStop(0, '#ffe1cc');
      fg.addColorStop(1, '#e2a07a');
      ctx.fillStyle = fg;
      rrect(ctx, px, -s * 0.38, fl, s * 0.34, s * 0.17);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.7)';
      rrect(ctx, L - s * 0.32, -s * 0.33, s * 0.22, s * 0.12, s * 0.06);
      ctx.fill();
      if (hand.hurt > 0) {
        ctx.fillStyle = `rgba(255,40,60,${0.75 * hand.hurt})`;
        ctx.beginPath();
        ctx.arc(L - s * 0.1, -s * 0.2, s * (0.25 + hand.hurt * 0.15), 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawFacePeek(ctx) {
      if (!face.av) return;
      const { h, faceX, fr } = G();
      const y = h + fr * 0.75 + face.off * fr * 2.6;
      drawBlob(ctx, faceX, y, fr, face.av, {
        mood: face.mood, hands: face.hands, blind: face.blind, messy: face.messy, noShadow: true,
        look: { x: clamp((hand.x - faceX) / 300, -1, 1), y: -1 }, sweat: tension > 0.4, sweatT: t * 1.3, spin: t * 8,
        squash: Math.sin(t * 3) * 0.03,
      });
      if (face.off < 0.5) nameTag(ctx, faceX, y - fr * 2.55, face.av.name, face.av.col, clamp(fr * 0.24, 11, 15), fr * 3);
    }

    function drawDentist(ctx) {
      if (!dentist) return;
      const { fr } = G();
      const r = fr * 0.9;
      drawBlob(ctx, dentist.x, dentist.y, r, { hue: 195, v: 9 }, { mood: dentist.mood, hands: 'side', look: { x: -1, y: -0.3 } });
      // 머리 반사경
      ctx.save();
      ctx.fillStyle = '#e8eef8';
      ctx.strokeStyle = '#8a95a8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(dentist.x, dentist.y - r * 1.95, r * 0.28, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.beginPath();
      ctx.arc(dentist.x - r * 0.08, dentist.y - r * 2.02, r * 0.09, 0, TAU);
      ctx.fill();
      ctx.restore();
      // 흰 가운 칼라
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(dentist.x - r * 0.55, dentist.y - r * 0.4);
      ctx.lineTo(dentist.x, dentist.y - r * 0.05);
      ctx.lineTo(dentist.x + r * 0.55, dentist.y - r * 0.4);
      ctx.lineTo(dentist.x + r * 0.6, dentist.y - r * 0.1);
      ctx.lineTo(dentist.x - r * 0.6, dentist.y - r * 0.1);
      ctx.fill();
      emojiAt(ctx, '🪥', dentist.x - r * 1.1, dentist.y - r * 0.9, r * 0.8, 1, -0.6 + Math.sin(t * 12) * dentist.brush);
      if (dentist.light > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const tx = uX(dentist.lu);
        const ty = lowerLip(dentist.lu) - G().th * 0.5;
        const lg = ctx.createRadialGradient(tx, ty, 0, tx, ty, G().tw * 2.4);
        lg.addColorStop(0, `rgba(255,255,220,${0.55 * dentist.light})`);
        lg.addColorStop(1, 'rgba(255,255,220,0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(tx, ty, G().tw * 2.4, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      if (dentist.say) speech(ctx, dentist.x, dentist.y - r * 2.4, dentist.say, clamp(fr * 0.22, 11, 15), 1, G().w);
    }

    function drawFly(ctx) {
      if (!fly) return;
      ctx.save();
      ctx.translate(fly.x, fly.y);
      const s = G().FW * 0.018;
      ctx.fillStyle = 'rgba(220,240,255,.7)';
      const f = Math.sin(t * 80) * 0.5;
      for (const d of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(d * s * 0.9, -s * 0.6, s * 1.1, s * 0.5, d * (0.6 + f), 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#1a1a22';
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.8, s * 1.1, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#c0182a';
      ctx.beginPath();
      ctx.arc(-s * 0.35, -s * 0.8, s * 0.3, 0, TAU);
      ctx.arc(s * 0.35, -s * 0.8, s * 0.3, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    /* ---------- 루프 ---------- */
    loop(rt, (dt) => {
      t += dt;
      const ctx = view.ctx;
      const g = G();
      fx.update(dt);
      shake *= Math.exp(-dt * 6);
      flash = Math.max(0, flash - dt * 2.5);
      croc.blinkT -= dt;
      if (croc.blinkT <= 0 && !croc.holdLids) {
        croc.lidL = croc.lidR = 1;
        setTimeout(() => { if (!croc.holdLids) croc.lidL = croc.lidR = 0; }, 120);
        croc.blinkT = rr(2, 4.5);
      }
      croc.nostril = Math.max(0, Math.sin(t * 1.6)) * 0.6;
      if (rnd() < dt * 0.6) {
        const np = nostrilPos();
        for (const s of [-1, 1]) fx.emit({ x: np.x + s * 2, y: np.y, vx: rr(5, 25), vy: -rr(20, 40), size: g.FW * 0.012, grow: g.FW * 0.03, life: 0.9, color: 'rgba(220,255,240,.25)', kind: 'glow', drag: 0.97 });
      }
      if (hand.av && tension > 0.5) {
        ambientBeat -= dt;
        if (ambientBeat <= 0) { sfx.heartbeat(0.1 + tension * 0.2); ambientBeat = lerp(1.3, 0.6, tension); }
      }
      ang = Math.max(-0.02, angNow());

      ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      ctx.save();
      ctx.translate((rnd() - 0.5) * shake, (rnd() - 0.5) * shake);
      drawBg(ctx);
      drawBody(ctx);
      drawMouthBack(ctx);
      drawLowerJaw(ctx);
      drawLowerTeeth(ctx);
      drawWater(ctx);
      drawHand(ctx);
      drawUpperJaw(ctx);
      drawDrool(ctx);
      drawFly(ctx);
      drawDentist(ctx);
      if (zzz > 0) {
        for (let k = 0; k < 3; k++) {
          const p = (t * 0.5 + k / 3) % 1;
          ctx.save();
          ctx.globalAlpha = zzz * (1 - p);
          ctx.font = `900 ${g.FW * (0.04 + p * 0.04)}px system-ui, sans-serif`;
          ctx.fillStyle = '#e8f6ff';
          ctx.fillText('Z', eyePos().x + g.JL * (0.06 + p * 0.1), headTop() - g.JL * (0.0 + p * 0.18));
          ctx.restore();
        }
      }
      fx.draw(ctx);
      if (stars > 0) {
        for (let k = 0; k < 5; k++) {
          const a = t * 5 + (k / 5) * TAU;
          const sx = hand.x + Math.cos(a) * g.tw * 2.4;
          const sy = hand.y + g.tw * 0.5 + Math.sin(a) * g.tw * 0.8;
          ctx.globalAlpha = stars;
          ctx.fillStyle = k % 2 ? '#ffe14d' : '#fff';
          star(ctx, sx, sy, g.tw * 0.5, g.tw * 0.22, 5, a);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
      drawFacePeek(ctx);
      if (bubble) {
        const age = t - bubble.t0;
        if (age > bubble.dur) bubble = null;
        else speech(ctx, bubble.x(), bubble.y(), bubble.text, clamp(g.fr * 0.24, 11, 16), clamp(Math.min(age * 6, (bubble.dur - age) * 4), 0, 1), g.w);
      }
      if (burst) comicBurst(ctx, burst.x, burst.y, burst.r, burst.text, burst.k, '#ffe14d', '#ff3d3d');
      ctx.restore();
      // 비네트
      const vg = ctx.createRadialGradient(g.w / 2, g.h / 2, Math.min(g.w, g.h) * 0.3, g.w / 2, g.h / 2, Math.max(g.w, g.h) * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, `rgba(${Math.round(20 + 150 * tension)},0,10,${0.4 + tension * 0.25})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, g.w, g.h);
      tfx.draw(ctx, g.w, g.h, t);
      if (flash > 0) {
        ctx.fillStyle = `rgba(255,255,255,${flash})`;
        ctx.fillRect(0, 0, g.w, g.h);
      }
    });

    /* ---------- 도우미 ---------- */
    const say = (e, s) => ui.say(e, s);
    const talkFace = (text, dur = 1.4) => { bubble = { text, x: () => G().faceX + G().fr * 0.6, y: () => G().h - G().fr * 1.55 + face.off * G().fr * 2.6, t0: t, dur }; };
    const talkCroc = (text, dur = 1.4) => { bubble = { text, x: () => eyePos().x + G().JL * 0.1, y: () => headTop() - 4, t0: t, dur }; };
    const hoverPos = (i) => ({ x: uX(toothU(i)), y: toothTop(i) - G().th * 0.9 });
    const restPos = () => ({ x: G().cx - G().MW * 0.1, y: G().h + G().fr * 0.5 });

    async function moveHand(p, ms, ez = ease.inOutCubic) {
      const x0 = hand.x;
      const y0 = hand.y;
      croc.lookAt = hand;
      await rt.tween(ms, (k) => { hand.x = lerp(x0, p.x, k); hand.y = lerp(y0, p.y, k) - Math.sin(k * Math.PI) * G().th * 0.4; }, ez);
    }

    async function switchPlayer(av) {
      if (face.av) {
        const hx = hand.x;
        const hy = hand.y;
        await rt.tween(280, (k) => { face.off = k; hand.y = lerp(hy, G().h + G().fr * 2, k); hand.x = hx; hand.alpha = 1 - k; });
      }
      Object.assign(face, { av, mood: 'normal', blind: false, hands: 'none', messy: false });
      hand.av = av;
      hand.hurt = 0;
      const r = restPos();
      hand.x = r.x;
      hand.y = G().h + G().fr * 2;
      sfx.boing();
      await rt.tween(420, (k) => { face.off = 1 - k; }, ease.outBack);
      hand.alpha = 1;
      await moveHand({ x: G().cx, y: G().lipY + G().FW * 0.12 }, 380, ease.outCubic);
    }

    function updateQueue(slot, dir, n) {
      hud.setQueue(naiveQueue(seatsAv, slot, dir, 3));
      void n;
    }

    async function closeJaw(to, ms, ez = ease.inCubic) {
      const from = croc.open;
      await rt.tween(ms, (k) => { croc.open = lerp(from, to, k); }, ez);
    }

    /* ---------- 공용 차례 이벤트 ---------- */
    async function turnEvent(id, av) {
      const e = TURN_EVENTS[id];
      say(e.emoji, e.text(av.name));
      ui.log(e.emoji, e.text(av.name));
      const g = G();
      switch (id) {
        case 'hesitate':
          face.mood = 'nervous';
          talkFace('어… 어떡하지…');
          await tfx.countdown();
          break;
        case 'pray':
          face.mood = 'pray';
          face.hands = 'pray';
          tfx.pray = { x: g.faceX, y: g.h - g.fr * 0.9, k: 0 };
          sfx.angel();
          await rt.tween(500, (k) => { tfx.pray.k = k; });
          await rt.sleep(1100);
          await rt.tween(300, (k) => { tfx.pray.k = 1 - k; });
          tfx.pray = null;
          face.hands = 'none';
          face.mood = 'closed';
          break;
        case 'blind':
          face.blind = true;
          sfx.whoosh();
          tfx.blindAt = { x: g.cx, y: g.lipY - g.gapMax * 0.4 };
          await rt.tween(400, (k) => { tfx.blind = k * 0.6; });
          await rt.sleep(600);
          break;
        case 'cheer':
          tfx.cheerName = av.name;
          sfx.crowd(1.2);
          await rt.tween(500, (k) => { tfx.cheer = k; }, ease.outBack);
          face.mood = 'happy';
          await rt.sleep(1300);
          await rt.tween(400, (k) => { tfx.cheer = 1 - k; });
          tfx.cheer = 0;
          face.mood = 'normal';
          break;
        case 'spot':
          tfx.spot = { x: g.cx, y: g.lipY - g.gapMax * 0.3, k: 0 };
          sfx.clack();
          await rt.tween(400, (k) => { tfx.spot.k = k; });
          face.mood = 'nervous';
          await rt.sleep(1100);
          break;
        case 'drum':
          sfx.drumroll(1.5);
          await tfx.showBadge('두구두구…', '#ffb02e', 1500);
          sfx.cymbal();
          break;
        default:
      }
    }

    async function endTurnFx() {
      if (tfx.blind > 0) { const b = tfx.blind; await rt.tween(300, (k) => { tfx.blind = b * (1 - k); }); tfx.blind = 0; }
      if (tfx.spot) { const s = tfx.spot; await rt.tween(300, (k) => { s.k = 1 - k; }); tfx.spot = null; }
    }

    /* ---------- 악어 이벤트 ---------- */
    let deck = [];
    function drawEvent() {
      for (let tries = 0; tries < 30; tries++) {
        if (!deck.length) deck = CROC_EVENTS.map((e) => e.id).sort(() => rnd() - 0.5);
        const id = deck.pop();
        if (LATE.has(id) && tension < 0.3) continue;
        return CROC_EVENTS.find((e) => e.id === id);
      }
      return CROC_EVENTS[0];
    }

    async function crocEvent(ev) {
      say(ev.emoji, ev.text);
      ui.log(ev.emoji, ev.text);
      const g = G();
      switch (ev.id) {
        case 'yawn': {
          croc.holdLids = true;
          sfx.yawn();
          await moveHand({ x: hand.x, y: g.lipY + g.FW * 0.2 }, 300);
          face.mood = 'scared';
          await rt.tween(1100, (k) => { croc.open = 1 + Math.sin(k * Math.PI) * 0.35; croc.lidL = croc.lidR = Math.sin(k * Math.PI); croc.tilt = -Math.sin(k * Math.PI) * 0.05; });
          croc.holdLids = false;
          croc.lidL = croc.lidR = 0;
          croc.tilt = 0;
          talkCroc('하아암~ 졸려…');
          face.mood = 'normal';
          await rt.sleep(700);
          return;
        }
        case 'sneeze': {
          talkCroc('에… 에…', 1.3);
          await rt.tween(1000, (k) => { croc.nostril = k; croc.tilt = -k * 0.06; croc.open = 1 + k * 0.08; });
          sfx.sneeze();
          shake = 18;
          croc.tilt = 0.05;
          const np = nostrilPos();
          for (let i = 0; i < 40; i++) {
            fx.emit({ x: np.x, y: np.y, vx: rr(-60, 420), vy: rr(-120, 320), size: rr(3, 7), life: rr(0.5, 1), color: i % 3 ? 'rgba(210,250,255,.8)' : 'rgba(255,255,255,.9)', kind: 'dot', g: 300 });
          }
          fx.burst(np.x, np.y, { count: 10, speed: 200, colors: ['rgba(230,255,250,.35)'], kind: 'glow', size: g.FW * 0.06, g: 0, life: 0.8 });
          face.mood = 'shock';
          const hy = hand.y;
          await rt.tween(260, (k) => { hand.y = hy + k * g.FW * 0.15; });
          talkCroc('에취!!', 1);
          await rt.tween(400, (k) => { croc.tilt = 0.05 * (1 - k); });
          face.mood = 'dizzy';
          await rt.sleep(700);
          face.mood = 'normal';
          return;
        }
        case 'wink': {
          croc.holdLids = true;
          croc.lidR = 1;
          sfx.tone({ f0: 1200, f1: 1800, dur: 0.15, vol: 0.08 });
          emojiPop('💚', eyePos().x + g.JL * 0.12, headTop());
          emojiPop('✨', eyePos().x, headTop() - g.JL * 0.05);
          talkCroc('찡긋☆');
          face.mood = 'nervous';
          await rt.sleep(1100);
          croc.lidR = 0;
          croc.holdLids = false;
          return;
        }
        case 'tears': {
          croc.mood = 'sad';
          sfx.sad();
          await rt.tween(500, (k) => { croc.tears = k; });
          talkCroc('흑흑… 나 아무도 안 물어…', 1.8);
          await rt.sleep(1600);
          await rt.tween(400, (k) => { croc.tears = 1 - k; });
          croc.tears = 0;
          croc.mood = 'normal';
          return;
        }
        case 'sparkle': {
          const free = teeth.map((tt, i) => i).filter((i) => !teeth[i].pressed);
          const i = free[Math.floor(rnd() * free.length)];
          sfx.sparkle();
          croc.lookAt = hoverPos(i);
          await rt.tween(1400, (k) => { teeth[i].glint = Math.sin(k * Math.PI * 3) ** 2; });
          teeth[i].glint = 0;
          croc.lookAt = hand;
          face.mood = 'nervous';
          talkFace('저거… 피해야 하나?');
          await rt.sleep(800);
          return;
        }
        case 'drool': {
          sfx.drip();
          await rt.tween(1400, (k) => { croc.drool = k; });
          sfx.drip();
          { const dp = upperPt(0.55 * g.JL, rimU(0.55) + g.th * 0.6 + g.JL * 0.16); fx.emit({ x: dp.x, y: dp.y, vy: 160, g: 600, size: 6, life: 0.5, color: 'rgba(200,240,255,.8)', kind: 'dot' }); }
          croc.drool = 0;
          face.mood = 'scared';
          talkFace('으… 침…');
          await rt.sleep(800);
          face.mood = 'normal';
          return;
        }
        case 'fake': {
          sfx.growl();
          croc.mood = 'angry';
          await rt.sleep(400);
          await closeJaw(0.25, 110);
          sfx.clack();
          shake = 14;
          face.mood = 'shock';
          const hy = hand.y;
          await rt.tween(200, (k) => { hand.y = hy + k * g.FW * 0.18; });
          talkFace('으악!!');
          await rt.sleep(350);
          await closeJaw(1, 500, ease.outBack);
          croc.mood = 'normal';
          talkCroc('크크크… 장난이야~');
          await rt.sleep(900);
          face.mood = 'nervous';
          return;
        }
        case 'dentist': {
          dentist = { x: g.w + g.fr * 2, y: g.waterY + g.fr * 0.3, mood: 'happy', light: 0, lu: 0.2, brush: 0, say: '' };
          sfx.whistle();
          await rt.tween(900, (k) => { dentist.x = lerp(g.w + g.fr * 2, g.w - g.fr * 1.4, k); dentist.y = g.waterY + g.fr * 0.3 - Math.abs(Math.sin(k * 8)) * g.fr * 0.15; }, ease.outCubic);
          dentist.say = '자~ 아 하세요!';
          croc.open = 1.1;
          await rt.tween(1300, (k) => { dentist.light = Math.min(1, k * 4); dentist.lu = lerp(0.1, 0.9, k); croc.lookAt = { x: uX(dentist.lu), y: lowerLip(dentist.lu) }; });
          dentist.brush = 0.4;
          sfx.noise({ dur: 0.9, type: 'bandpass', f0: 3000, f1: 2600, q: 2, vol: 0.08 });
          for (let i = 0; i < 4; i++) {
            const tu = toothU(Math.floor(rnd() * K));
            fx.burst(uX(tu), lowerLip(tu) - g.th * 0.6, { count: 6, speed: 70, colors: ['#fff', '#bff3ff'], kind: 'star', size: 3, g: 0, life: 0.6 });
            await rt.sleep(220);
          }
          dentist.brush = 0;
          dentist.light = 0;
          dentist.say = '충치 없음! 아주 튼튼하네요 👍';
          sfx.sparkle();
          await rt.sleep(1100);
          dentist.say = '';
          croc.open = 1;
          croc.lookAt = hand;
          const x0 = dentist.x;
          await rt.tween(600, (k) => { dentist.x = lerp(x0, g.w + g.fr * 2.5, k); }, ease.inCubic);
          dentist = null;
          return;
        }
        case 'sleepy': {
          croc.holdLids = true;
          await rt.tween(900, (k) => { croc.sleepy = k * 1.5; croc.open = 1 - k * 0.35; });
          zzz = 1;
          sfx.snore();
          face.mood = 'scared';
          talkFace('입… 입이 내려온다!!');
          await rt.sleep(900);
          sfx.snore();
          await rt.sleep(600);
          // 화들짝
          sfx.boing();
          shake = 10;
          zzz = 0;
          croc.sleepy = 0;
          croc.holdLids = false;
          croc.mood = 'angry';
          await closeJaw(1, 220, ease.outBack);
          talkCroc('안 잤어! 안 잤다고!');
          await rt.sleep(900);
          croc.mood = 'normal';
          face.mood = 'normal';
          return;
        }
        case 'fly': {
          fly = { x: -20, y: g.h * 0.3 };
          sfx.buzz(2.2);
          croc.lookAt = fly;
          await rt.tween(1900, (k) => {
            fly.x = lerp(-20, g.cx, k) + Math.sin(k * 12) * g.FW * 0.15;
            fly.y = lerp(g.h * 0.3, g.lipY - g.gapMax * 0.5, k) + Math.cos(k * 9) * g.FW * 0.08;
          });
          await closeJaw(0.1, 100);
          sfx.chomp();
          shake = 10;
          face.mood = 'shock';
          await rt.sleep(250);
          await closeJaw(1, 400, ease.outBack);
          fly.y -= g.FW * 0.1;
          const fx0 = fly.x;
          const fy0 = fly.y;
          await rt.tween(800, (k) => { fly.x = fx0 + k * g.w * 0.6; fly.y = fy0 - k * g.h * 0.4 + Math.sin(k * 20) * 10; });
          fly = null;
          croc.lookAt = hand;
          croc.mood = 'sad';
          talkCroc('놓쳤다…');
          await rt.sleep(700);
          croc.mood = 'normal';
          face.mood = 'nervous';
          return;
        }
        case 'growl': {
          sfx.gurgle();
          sfx.growl();
          await rt.tween(1100, (k) => { croc.tremble = 0.02 * Math.sin(k * Math.PI); shake = 4; });
          croc.tremble = 0;
          talkCroc('배고파…', 1.2);
          face.mood = 'scared';
          await rt.sleep(800);
          face.mood = 'normal';
          return;
        }
        case 'blush': {
          sfx.tone({ f0: 900, f1: 1300, dur: 0.3, vol: 0.06 });
          await rt.tween(500, (k) => { croc.blush = k; });
          emojiPop('💕', eyePos().x + g.JL * 0.15, headTop());
          talkCroc('부끄…');
          await rt.sleep(1100);
          await rt.tween(400, (k) => { croc.blush = 1 - k; });
          croc.blush = 0;
          return;
        }
        default:
      }
    }

    function emojiPop(e, x, y) {
      fx.emit({ x, y, vy: -60, g: 0, drag: 0.95, size: G().FW * 0.06, life: 1.2, kind: 'emoji', text: e });
    }

    /* ---------- 콱! ---------- */
    async function snap(i, av) {
      const g = G();
      fatal = i;
      croc.mood = 'angry';
      await closeJaw(0, 90);
      sfx.chomp();
      shake = 30;
      flash = 0.5;
      hand.shakeAmp = g.tw * 0.4;
      stars = 1;
      burst = { x: hand.x, y: hand.y - g.FW * 0.12, r: Math.min(g.w, g.h) * 0.15, text: '콱!!', k: 0 };
      rt.tween(300, (k) => { burst.k = k; }).catch(() => {});
      fx.burst(hand.x, hand.y, { count: 40, speed: 420, colors: ['#ffe14d', '#fff', '#ff3d3d'], kind: 'spark', life: 0.6 });
      fx.burst(hand.x, hand.y, { count: 30, speed: 300, colors: NEON, kind: 'confetti', size: 4, g: 400, life: 1.6 });
      fx.ring(hand.x, hand.y, 'rgba(255,255,255,1)', 10, 600, 0.5, 6);
      face.mood = 'shock';
      face.messy = true;
      await rt.sleep(900);
      burst = null;
      talkFace('아야야야!!!', 1.6);
      croc.mood = 'normal';
      croc.holdLids = true;
      croc.lidL = 0;
      croc.lidR = 1;
      await closeJaw(0.3, 300, ease.outBack);
      hand.shakeAmp = 0;
      hand.hurt = 1;
      const hy = hand.y;
      await rt.tween(350, (k) => { hand.y = hy + k * g.FW * 0.25; });
      stars = 0;
      face.mood = 'dizzy';
      talkCroc('냠! 맛있다~ 😋', 2);
      say('🐊', `콱!!! ${av.name}님이 악어에게 물렸다!`);
      await rt.sleep(900);
      croc.lidR = 0;
      croc.holdLids = false;
      await closeJaw(0.6, 400);
    }

    /* ---------- 진행 ---------- */
    function resetTeeth() {
      teeth = Array.from({ length: K }, () => ({ pressed: false, depth: 0, glint: 0, scale: 1 }));
    }

    const run = async () => {
      started = true;
      startBtn.hidden = true;
      ui.speedBtn.hidden = false;
      const n = participants.length;
      const winner = participants[randomInt(n)];
      const Tmin = Math.max(5, K - 6);
      const T = Tmin + randomInt(K - Tmin + 1); // T번째 누른 이빨에서 콱
      const plan = planTurns(n, T);
      const seats = seatPlayers(participants, winner, plan.finalSlot);
      seatsAv = seats.map((p, i) => makeAvatar(p, i));

      hud.setPlayer('순서 추첨 중', null);
      await ui.banner('🎲 순서 추첨', 1000);
      const preview = seatsAv.slice(0, Math.min(n, 8)).map((a) => a.name).join(' → ');
      ui.log('🎲', `차례 순서: ${preview}${n > 8 ? ' → …' : ''}`);
      say('🐊', `이빨 ${K}개 중 단 하나가 함정! 앞 순서부터 하나씩 눌러요`);
      updateQueue(plan.acts[0].slot, 1, n);
      sfx.growl();
      await ui.banner('READY…', 800);

      for (let i = 0; i < T; i++) {
        const act = plan.acts[i];
        const last = i === T - 1;
        if (act.pre === 'reverse') {
          const e = TURN_EVENTS.reverse;
          say(e.emoji, e.text());
          ui.log(e.emoji, e.text());
          await tfx.reverse();
        }
        if (act.pre === 'angel') {
          const sav = seatsAv[act.skipped];
          const e = TURN_EVENTS.angel;
          await switchPlayer(sav);
          hud.setPlayer(`TURN ${i + 1}`, sav, '패스');
          say(e.emoji, e.text(sav.name));
          ui.log(e.emoji, e.text(sav.name));
          face.mood = 'happy';
          await tfx.angelFly(-40, G().h * 0.15, G().faceX + G().fr, G().h - G().fr * 2.6);
        }
        const av = seatsAv[act.slot];
        if (face.av !== av) await switchPlayer(av);
        updateQueue(act.slot, act.dir, n);
        hud.setPlayer(`TURN ${i + 1}`, av, act.second ? '한 번 더' : act.double ? 'DOUBLE' : '');
        hud.setTension(tension);
        if (act.double) {
          const e = TURN_EVENTS.double;
          say(e.emoji, e.text(av.name));
          ui.log(e.emoji, e.text(av.name));
          sfx.fanfareMini();
          await tfx.showBadge('DOUBLE TURN', '#ff3d8b', 1200);
        } else if (act.second) {
          say('✌️', `${av.name}님 두 번째 이빨!`);
          await rt.sleep(400);
        }
        if (!act.second && rnd() < (last ? 0.5 : 0.22)) await turnEvent(COSMETIC_TURN[Math.floor(rnd() * COSMETIC_TURN.length)], av);
        if (i > 0 && rnd() < Math.min(0.38, 3.6 / T)) await crocEvent(drawEvent());

        // 이빨 고르기 (연출: 어떤 이빨을 고르든 결과는 이미 정해져 있다)
        const free = teeth.map((tt, k) => k).filter((k) => !teeth[k].pressed);
        const choice = free[Math.floor(rnd() * free.length)];
        say('🦷', `${av.name}님, 어느 이빨을 누를까…?`);
        face.mood = tension > 0.45 ? 'nervous' : 'normal';
        const hovers = (rnd() < 0.4 ? 1 : 0) + (last ? 2 : 1);
        for (let k = 0; k < hovers; k++) {
          const alt = free[Math.floor(rnd() * free.length)];
          await moveHand(hoverPos(alt), 380);
          sfx.tickTock(k);
          if (k === 0) talkFace(['이거?', '음…', '여기?', '제발…'][Math.floor(rnd() * 4)], 0.9);
          await rt.sleep(rr(180, 320));
        }
        await moveHand(hoverPos(choice), 360);
        talkFace(last ? '이거다…!' : ['이거다!', '간다!', '에잇!', '살살…'][Math.floor(rnd() * 4)], 0.9);
        await rt.sleep(last ? 650 : 260);
        // 누르기
        const tt = teeth[choice];
        const yTop = toothTop(choice);
        await rt.tween(180, (k) => { hand.y = lerp(yTop - G().th * 0.9, yTop + G().th * 0.15, k); }, ease.inQuad);
        tt.pressed = true;
        sfx.clack();
        await rt.tween(120, (k) => { tt.depth = k; hand.y = toothTop(choice) + G().th * 0.12; });
        pressedCount++;
        tension = clamp(pressedCount / (K - 1), 0, 1);
        hud.setTension(tension);
        if (last) {
          // 정적… 그리고
          croc.tremble = 0.02;
          sfx.heartbeat(0.4);
          await rt.sleep(500);
          croc.tremble = 0;
          await snap(choice, av);
          await endTurnFx();
          fanfare();
          ui.log('🐊', `${av.name} — ${T}번째 이빨에서 콱!`, { win: true, text: '당첨' });
          await ui.banner('🐊 당첨!', 1700, 'gold');
          finish({ id: av.id, name: av.name });
          return;
        }
        // 움찔 페이크
        if (tension > 0.35 && rnd() < 0.42) {
          sfx.growl();
          await closeJaw(0.72, 90);
          shake = 8;
          face.mood = 'scared';
          say('😱', '움찔!! …물린다?!');
          await rt.sleep(450);
          await closeJaw(1, 300, ease.outBack);
          say('😮‍💨', '…휴, 무사하다!');
        }
        face.mood = 'happy';
        croc.mood = rnd() < 0.5 ? 'sad' : 'normal';
        sfx.fanfareMini();
        talkFace(['살았다!', '휴~', '무사 통과!', '다음 사람~'][Math.floor(rnd() * 4)], 1);
        ui.log('✅', `${av.name} — ${pressedCount}번째 이빨 무사 통과`);
        await moveHand({ x: hand.x, y: G().lipY + G().FW * 0.15 }, 300);
        croc.mood = 'normal';
        await endTurnFx();
        await rt.sleep(350);
      }
    };
    let pressedCount = 0;
    let started = false;

    // 준비 화면
    const updateK = () => {
      const port = view.h > view.w * 1.05;
      const k = port ? 10 : 12;
      if (k !== K && !started) { K = k; resetTeeth(); geo = null; }
    };
    resetTeeth();
    updateK();
    const ro = new ResizeObserver(() => updateK());
    ro.observe(ui.scene);
    rt.onCleanup(() => ro.disconnect());
    hud.setPlayer('READY', null);
    hud.setQueue([]);
    hud.setTension(0);
    ui.say('🐊', `${participants.length}명이 돌아가며 이빨을 눌러요. 콱 물린 사람이 당첨!`);
    startBtn.addEventListener('click', () => {
      unlockAudio();
      sfx.unlock();
      rt.run(run);
    });
    return () => rt.destroy();
  },
};
