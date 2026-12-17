// 풍선 펌프: 돌아가며 펌프를 누르다 풍선을 터뜨린 사람이 당첨.
// 당첨자와 "몇 번째 차례에서 터질지"는 시작 순간 crypto(randomInt)로 정한다 (turnkit.planTurns / seatPlayers).
// 펌프 횟수·이벤트·풍선 크기 같은 연출은 결과를 바꾸지 않는다.
import { randomInt } from '../random.js';
import { unlockAudio, fanfare } from '../fx.js';
import { createRuntime, setupCanvas, loop, gameShell, Particles, ease, lerp, clamp, rnd, rr, TAU, NEON, emojiAt, rrect } from './kit.js';
import {
  planTurns, seatPlayers, makeAvatar, drawBlob, nameTag, comicBurst, speech, createSfx,
  TurnHUD, TurnFX, TURN_EVENTS, COSMETIC_TURN, naiveQueue, hsl,
} from './turnkit.js';

const BAL_EVENTS = [
  { id: 'deflate', emoji: '💨', text: '피시식… 바람이 조금 빠졌다! 살았다?!' },
  { id: 'helium', emoji: '🎈', text: '헬륨이 섞였나?! 풍선이 둥실 떠오른다' },
  { id: 'cat', emoji: '🐱', text: '바늘 든 고양이 등장!! 다들 얼어붙었다' },
  { id: 'face', emoji: '🖊️', text: '누군가 풍선에 얼굴을 그렸다 ㅋㅋ' },
  { id: 'breath', emoji: '😤', text: '모두 숨 참아!! 아무도 숨 쉬지 마!' },
  { id: 'ears', emoji: '🙉', text: '관객들 일제히 귀 막기 돌입!' },
  { id: 'squeak', emoji: '😱', text: '삐이이익~! 풍선이 비명을 지른다' },
  { id: 'rainbow', emoji: '🌈', text: '반짝! 무지개 풍선으로 변신!' },
  { id: 'static', emoji: '⚡', text: '풍선을 문질렀더니 정전기 폭발! 머리가 쭈뼛' },
  { id: 'popper', emoji: '🎉', text: '펑?!… 관객이 폭죽을 터뜨렸다. 심장 떨어질 뻔' },
  { id: 'fan', emoji: '🌬️', text: '어디선가 돌풍이! 풍선이 마구 흔들린다' },
  { id: 'shine', emoji: '✨', text: '풍선이 반들반들 광택 모드! 터질 듯 탱탱하다' },
];
const LATE = new Set(['squeak', 'popper', 'breath', 'ears']);
const ONCE = new Set(['face', 'rainbow', 'shine']);
const HUES = [352, 205, 22, 165, 48, 190];

export default {
  id: 'balloon',
  name: '풍선 펌프',
  icon: '🎈',
  description: '돌아가며 펌프 꾹! 부풀고 떨리는 풍선을 터뜨린 사람이 당첨',
  minPlayers: 2,

  mount(el, { participants, finish }) {
    const rt = createRuntime();
    const ui = gameShell(rt, el, {
      cls: 'gm-balloon',
      controls: '<button class="btn neon big" id="bl-start">🎈 펌프 시작!</button>',
      logEmpty: '🎈 펌프 기록이 여기에 쌓입니다',
    });
    const startBtn = ui.q('#bl-start');
    const sfx = createSfx(rt);
    const fx = new Particles();
    const tfx = new TurnFX(rt, sfx);
    const hud = new TurnHUD(ui.hud, '풍선 압력');
    let done = false;

    /* ---------- 상태 ---------- */
    let t = 0;
    let shake = 0;
    let flash = 0;
    let redPulse = 0;
    let breath = 0;
    let gust = 0;
    const cam = { z: 1, tz: 1, fx: 0.5, fy: 0.5, tfx: 0.5, tfy: 0.5 };
    const bal = {
      L: 0.1, wob: 0, wobV: 0, tilt: 0, tiltV: 0, lift: 0, hue: HUES[Math.floor(rnd() * HUES.length)],
      rainbow: 0, face: 0, shine: 0, extraTrem: 0, popped: false, helium: 0, airK: 0,
    };
    const player = { av: null, off: 0, hop: 0, squash: 0, mood: 'normal', handle: 1, hands: 'grip', blind: false, messy: false, soot: false, tilt: 0, alpha: 1, blown: 0, look: 0, puff: false };
    let specs = [];      // 관객 [{av, mood}]
    let earsAll = false;
    let cat = null;
    let pen = null;
    let popper = null;
    let burst = null;    // {x,y,k,text}
    let bubble = null;   // {text, who, t0, dur}
    let hoseAir = -1;
    const shreds = [];
    let seatsAv = [];
    let tension = 0;
    let ambientBeat = 0;
    let geo = null;

    const view = setupCanvas(rt, ui.scene, ui.canvas, () => { geo = null; });
    const bokeh = Array.from({ length: 22 }, () => ({ x: rnd(), y: rnd() * 0.7, r: rr(10, 46), s: rr(0.2, 0.8), c: NEON[Math.floor(rnd() * NEON.length)] }));

    function G() {
      if (geo) return geo;
      const { w, h } = view;
      const port = h > w * 1.05;
      const U = port ? Math.min(w / 11, h / 13) : Math.min(w / 16, h / 10);
      const floorY = h * (port ? 0.8 : 0.85);
      const px = w * (port ? 0.3 : 0.33);
      const bx = w * (port ? 0.66 : 0.6);
      const knotY = floorY - 1.55 * U;
      const top = port ? 96 : 84;
      const Rmax = Math.max(40, Math.min((knotY - top) / 2.2, w * (port ? 0.3 : 0.17)));
      const R0 = Math.max(U * 0.75, Rmax * 0.24);
      geo = { w, h, port, U, floorY, px, bx, knotY, Rmax, R0, ax: px - 1.45 * U };
      return geo;
    }
    const radius = () => lerp(G().R0, G().Rmax, bal.L);

    /* ---------- 그리기: 배경 ---------- */
    function drawBg(ctx) {
      const { w, h, floorY } = G();
      const g = ctx.createLinearGradient(0, 0, 0, floorY);
      g.addColorStop(0, '#1a0b3d');
      g.addColorStop(0.6, '#3a1260');
      g.addColorStop(1, '#5a1a6e');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // LED 기둥
      const cols = Math.max(6, Math.round(w / 90));
      for (let i = 0; i < cols; i++) {
        const x = ((i + 0.5) / cols) * w;
        const a = 0.05 + 0.05 * Math.sin(t * 1.5 + i * 0.8) + tension * 0.05;
        const lg = ctx.createLinearGradient(x, 0, x, floorY);
        lg.addColorStop(0, `rgba(255,120,220,${a * 1.6})`);
        lg.addColorStop(1, 'rgba(255,120,220,0)');
        ctx.fillStyle = lg;
        ctx.fillRect(x - w / cols * 0.18, 0, (w / cols) * 0.36, floorY);
      }
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const b of bokeh) {
        const x = ((b.x + t * 0.01 * b.s) % 1.1 - 0.05) * w;
        const y = b.y * floorY + Math.sin(t * b.s + b.r) * 6;
        const rg = ctx.createRadialGradient(x, y, 0, x, y, b.r);
        rg.addColorStop(0, `${b.c}30`);
        rg.addColorStop(1, `${b.c}00`);
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(x, y, b.r, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      // 무대 바닥
      const fg = ctx.createLinearGradient(0, floorY, 0, h);
      fg.addColorStop(0, '#2b1450');
      fg.addColorStop(1, '#0d0620');
      ctx.fillStyle = fg;
      ctx.fillRect(0, floorY, w, h - floorY);
      ctx.strokeStyle = 'rgba(255,140,230,.5)';
      ctx.lineWidth = 2;
      ctx.shadowColor = '#ff5ad0';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(0, floorY);
      ctx.lineTo(w, floorY);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(180,120,255,.10)';
      ctx.lineWidth = 1;
      for (let i = -10; i <= 10; i++) {
        ctx.beginPath();
        ctx.moveTo(w / 2 + i * w * 0.05, floorY);
        ctx.lineTo(w / 2 + i * w * 0.16, h);
        ctx.stroke();
      }
      // 풍선 위 스포트라이트
      const { bx } = G();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const sg = ctx.createLinearGradient(0, 0, 0, floorY);
      sg.addColorStop(0, 'rgba(255,230,255,.0)');
      sg.addColorStop(1, `rgba(255,220,255,${0.13 + tension * 0.05})`);
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.moveTo(bx - w * 0.03, 0);
      ctx.lineTo(bx + w * 0.03, 0);
      ctx.lineTo(bx + G().Rmax * 1.3, floorY);
      ctx.lineTo(bx - G().Rmax * 1.3, floorY);
      ctx.fill();
      const pool = ctx.createRadialGradient(bx, floorY + 6, 0, bx, floorY + 6, G().Rmax * 1.4);
      pool.addColorStop(0, 'rgba(255,200,255,.22)');
      pool.addColorStop(1, 'rgba(255,200,255,0)');
      ctx.fillStyle = pool;
      ctx.beginPath();
      ctx.ellipse(bx, floorY + 6, G().Rmax * 1.4, G().U * 0.7, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    /* ---------- 풍선 ---------- */
    function balloonPath(ctx, rx, ry) {
      const kY = ry * 1.06;
      ctx.beginPath();
      ctx.moveTo(0, kY);
      ctx.bezierCurveTo(rx * 0.36, kY - ry * 0.12, rx, ry * 0.58, rx, -ry * 0.04);
      ctx.bezierCurveTo(rx, -ry * 0.7, rx * 0.56, -ry, 0, -ry);
      ctx.bezierCurveTo(-rx * 0.56, -ry, -rx, -ry * 0.7, -rx, -ry * 0.04);
      ctx.bezierCurveTo(-rx, ry * 0.58, -rx * 0.36, kY - ry * 0.12, 0, kY);
      ctx.closePath();
    }

    function balloonXform() {
      const { bx, knotY, U } = G();
      const R = radius();
      const trem = U * (0.05 * tension ** 2.4 + bal.extraTrem) * 0.9;
      const jx = (rnd() - 0.5) * trem;
      const jy = (rnd() - 0.5) * trem;
      const rx = R * (1 + bal.wob * 0.9);
      const ry = R * (1.16 - bal.L * 0.08) * (1 - bal.wob * 0.7) * (1 + Math.sin(t * 2.2) * 0.008);
      return { x: bx + jx, y: knotY - bal.lift + jy, rot: bal.tilt + Math.sin(t * 1.3) * 0.02 + (rnd() - 0.5) * trem * 0.004, rx, ry, R };
    }

    function drawBalloon(ctx, X, reflect = false) {
      if (bal.popped) return;
      const { rx, ry, R } = X;
      const kY = ry * 1.06;
      ctx.save();
      ctx.translate(X.x, X.y);
      ctx.rotate(X.rot);
      ctx.translate(0, -kY - R * 0.12);
      ctx.globalAlpha *= reflect ? 0.16 : 0.97 - bal.L * 0.1;
      const h = bal.hue;
      const lt = 50 + bal.L * 14;
      // 본체
      balloonPath(ctx, rx, ry);
      if (bal.rainbow > 0) {
        const lg = ctx.createLinearGradient(-rx, -ry, rx, ry);
        for (let i = 0; i <= 6; i++) lg.addColorStop(i / 6, hsl((i * 60 + t * 90) % 360, 90, 62));
        ctx.fillStyle = lg;
        ctx.fill();
      }
      const base = ctx.createRadialGradient(-rx * 0.3, -ry * 0.42, R * 0.05, 0, 0, R * 1.3);
      base.addColorStop(0, hsl(h, 95, Math.min(92, lt + 30), bal.rainbow ? 0.35 : 1));
      base.addColorStop(0.4, hsl(h, 88 - bal.L * 12, lt, bal.rainbow ? 0.25 : 1));
      base.addColorStop(1, hsl(h, 80, Math.max(14, lt - 28), bal.rainbow ? 0.45 : 1));
      ctx.fillStyle = base;
      ctx.fill();
      if (reflect) { ctx.restore(); return; }
      ctx.save();
      balloonPath(ctx, rx, ry);
      ctx.clip();
      // 얇아진 고무로 비치는 빛
      ctx.globalCompositeOperation = 'lighter';
      const sss = ctx.createRadialGradient(rx * 0.25, ry * 0.35, 0, rx * 0.25, ry * 0.35, R * 0.9);
      sss.addColorStop(0, hsl(h, 100, 70, 0.15 + bal.L * 0.3));
      sss.addColorStop(1, hsl(h, 100, 60, 0));
      ctx.fillStyle = sss;
      ctx.fillRect(-rx, -ry, rx * 2, ry * 2.2);
      ctx.globalCompositeOperation = 'source-over';
      // 가장자리 어둡게
      const edge = ctx.createRadialGradient(-rx * 0.1, -ry * 0.1, R * 0.6, 0, 0, R * 1.15);
      edge.addColorStop(0, 'rgba(0,0,0,0)');
      edge.addColorStop(1, 'rgba(20,0,30,.38)');
      ctx.fillStyle = edge;
      ctx.fillRect(-rx * 1.2, -ry * 1.2, rx * 2.4, ry * 2.5);
      // 림라이트 (오른쪽 아래)
      ctx.strokeStyle = 'rgba(255,220,255,.35)';
      ctx.lineWidth = R * 0.06;
      ctx.beginPath();
      ctx.ellipse(-R * 0.04, -R * 0.02, rx * 0.97, ry * 0.97, 0, -0.3, 1.25);
      ctx.stroke();
      // 늘어난 고무 결
      const s = clamp((bal.L - 0.45) * 1.6, 0, 0.8);
      if (s > 0) {
        ctx.strokeStyle = `rgba(255,255,255,${s * 0.32})`;
        ctx.lineWidth = Math.max(1, R * 0.012);
        for (let i = -4; i <= 4; i++) {
          if (!i) continue;
          ctx.beginPath();
          ctx.moveTo(i * rx * 0.03, kY * 0.96);
          ctx.quadraticCurveTo(i * rx * 0.2, ry * 0.55, i * rx * 0.2 + Math.sin(i) * rx * 0.03, ry * 0.05);
          ctx.stroke();
        }
        // 스트레스 라인 (떨림)
        if (tension > 0.6) {
          ctx.strokeStyle = `rgba(255,255,255,${(tension - 0.6) * 1.2})`;
          ctx.lineWidth = 1.2;
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * TAU + Math.floor(t * 12) * 0.7;
            const x0 = Math.cos(a) * rx * 0.55;
            const y0 = Math.sin(a) * ry * 0.5;
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x0 + Math.cos(a + 0.4) * R * 0.1, y0 + Math.sin(a + 0.4) * R * 0.1);
            ctx.stroke();
          }
        }
      }
      if (bal.face > 0) drawFace(ctx, rx, ry, R);
      ctx.restore();
      // 반사광
      const hl = ctx.createRadialGradient(-rx * 0.42, -ry * 0.5, 0, -rx * 0.42, -ry * 0.5, R * 0.36);
      hl.addColorStop(0, `rgba(255,255,255,${0.75 + bal.shine * 0.25})`);
      hl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = hl;
      ctx.beginPath();
      ctx.ellipse(-rx * 0.42, -ry * 0.5, rx * 0.22, ry * 0.32, -0.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.beginPath();
      ctx.ellipse(-rx * 0.47, -ry * 0.56, rx * 0.07, ry * 0.12, -0.5, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(-rx * 0.28, -ry * 0.25, rx * 0.035, ry * 0.035, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.35)';
      ctx.lineWidth = R * 0.03;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 0.84, ry * 0.84, 0, Math.PI * 0.85, Math.PI * 1.05);
      ctx.stroke();
      if (bal.shine > 0) {
        const sx = Math.sin(t * 2) * rx * 0.7;
        ctx.save();
        balloonPath(ctx, rx, ry);
        ctx.clip();
        const sg = ctx.createLinearGradient(sx - R * 0.3, -ry, sx + R * 0.3, ry);
        sg.addColorStop(0, 'rgba(255,255,255,0)');
        sg.addColorStop(0.5, `rgba(255,255,255,${0.35 * bal.shine})`);
        sg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sg;
        ctx.fillRect(-rx, -ry, rx * 2, ry * 2.2);
        ctx.restore();
      }
      // 매듭
      ctx.fillStyle = hsl(h, 80, Math.max(20, lt - 18));
      ctx.beginPath();
      ctx.moveTo(-R * 0.07, kY - R * 0.02);
      ctx.lineTo(R * 0.07, kY - R * 0.02);
      ctx.quadraticCurveTo(R * 0.1, kY + R * 0.1, 0, kY + R * 0.12);
      ctx.quadraticCurveTo(-R * 0.1, kY + R * 0.1, -R * 0.07, kY - R * 0.02);
      ctx.fill();
      ctx.restore();
    }

    function drawFace(ctx, rx, ry, R) {
      const k = bal.face;
      ctx.save();
      ctx.globalAlpha *= 0.85;
      ctx.strokeStyle = '#1a1024';
      ctx.fillStyle = '#1a1024';
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(2, R * 0.04);
      const ey = -ry * 0.1;
      if (k > 0.15) {
        for (const s of [-1, 1]) {
          ctx.beginPath();
          if (tension > 0.75) {
            ctx.ellipse(s * rx * 0.28, ey, R * 0.09, R * 0.12, 0, 0, TAU);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(s * rx * 0.28, ey + R * 0.02, R * 0.03, 0, TAU);
            ctx.fill();
          } else {
            ctx.ellipse(s * rx * 0.28, ey, R * 0.05, R * 0.08, 0, 0, TAU);
            ctx.fill();
          }
        }
      }
      if (k > 0.5) {
        const mk = clamp((k - 0.5) * 2, 0, 1);
        ctx.beginPath();
        if (tension > 0.75) {
          ctx.ellipse(0, ry * 0.3, R * 0.12 * mk, R * 0.15 * mk, 0, 0, TAU);
          ctx.stroke();
        } else if (tension > 0.45) {
          for (let i = 0; i <= 8 * mk; i++) {
            const x = -R * 0.22 + (i / 8) * R * 0.44;
            const y = ry * 0.3 + (i % 2 ? -1 : 1) * R * 0.04;
            if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
          }
          ctx.stroke();
        } else {
          ctx.arc(0, ry * 0.18, R * 0.24, Math.PI * 0.2, Math.PI * (0.2 + 0.6 * mk));
          ctx.stroke();
        }
        if (tension > 0.6) {
          ctx.fillStyle = 'rgba(120,200,255,.8)';
          ctx.beginPath();
          ctx.ellipse(rx * 0.5, -ry * 0.3 + ((t * 0.6) % 1) * R * 0.2, R * 0.04, R * 0.07, 0, 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    /* ---------- 펌프·호스·받침대 ---------- */
    function hosePoint(s) {
      const { px, bx, floorY, U } = G();
      const p0 = { x: px + 0.45 * U, y: floorY - 0.35 * U };
      const p1 = { x: px + 1.8 * U, y: floorY + 0.25 * U };
      const p2 = { x: bx - 1.8 * U, y: floorY + 0.25 * U };
      const p3 = { x: bx - 0.3 * U, y: floorY - 0.35 * U };
      const u = 1 - s;
      return {
        x: u * u * u * p0.x + 3 * u * u * s * p1.x + 3 * u * s * s * p2.x + s * s * s * p3.x,
        y: u * u * u * p0.y + 3 * u * u * s * p1.y + 3 * u * s * s * p2.y + s * s * s * p3.y,
        p0, p1, p2, p3,
      };
    }

    function drawHoseStand(ctx) {
      const { bx, floorY, U, knotY } = G();
      const { p0, p1, p2, p3 } = hosePoint(0);
      ctx.save();
      ctx.lineCap = 'round';
      for (const [wid, col, dy] of [[0.3, '#120c22', 0.04], [0.26, '#2a3f6e', 0], [0.09, 'rgba(160,200,255,.45)', -0.06]]) {
        ctx.strokeStyle = col;
        ctx.lineWidth = wid * U;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y + dy * U);
        ctx.bezierCurveTo(p1.x, p1.y + dy * U, p2.x, p2.y + dy * U, p3.x, p3.y + dy * U);
        ctx.stroke();
      }
      if (hoseAir >= 0 && hoseAir <= 1) {
        const p = hosePoint(hoseAir);
        const rg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, U * 0.5);
        rg.addColorStop(0, 'rgba(200,240,255,.9)');
        rg.addColorStop(1, 'rgba(200,240,255,0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(p.x, p.y, U * 0.5, 0, TAU);
        ctx.fill();
      }
      // 받침대
      const sw = 0.9 * U;
      const sh = 1.0 * U;
      const cg = ctx.createLinearGradient(bx - sw / 2, 0, bx + sw / 2, 0);
      cg.addColorStop(0, '#5b5f78');
      cg.addColorStop(0.35, '#e8ecff');
      cg.addColorStop(0.55, '#9aa0c0');
      cg.addColorStop(1, '#3b3f58');
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.beginPath();
      ctx.ellipse(bx, floorY, sw * 0.9, U * 0.16, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = cg;
      rrect(ctx, bx - sw / 2, floorY - sh, sw, sh, U * 0.12);
      ctx.fill();
      ctx.fillStyle = '#ff4fb0';
      ctx.fillRect(bx - sw / 2, floorY - sh * 0.55, sw, U * 0.1);
      ctx.fillStyle = '#c9cde6';
      ctx.beginPath();
      ctx.ellipse(bx, floorY - sh, sw / 2, U * 0.12, 0, 0, TAU);
      ctx.fill();
      // 노즐
      const ng = ctx.createLinearGradient(bx - U * 0.1, 0, bx + U * 0.1, 0);
      ng.addColorStop(0, '#6a6e88');
      ng.addColorStop(0.4, '#f2f4ff');
      ng.addColorStop(1, '#55597a');
      ctx.fillStyle = ng;
      ctx.fillRect(bx - U * 0.09, knotY + U * 0.05, U * 0.18, floorY - sh - knotY - U * 0.05);
      // 늘어난 풍선 목 (헬륨)
      if (bal.lift > 1 && !bal.popped) {
        ctx.strokeStyle = hsl(bal.hue, 80, 45);
        ctx.lineWidth = U * 0.12;
        ctx.beginPath();
        ctx.moveTo(bx, knotY + U * 0.1);
        ctx.lineTo(bx, knotY - bal.lift + U * 0.1);
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawPump(ctx) {
      const { px, floorY, U } = G();
      const bw = 0.95 * U;
      const bodyTop = floorY - 2.25 * U;
      const handleY = bodyTop - (0.25 + 1.25 * player.handle) * U;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.beginPath();
      ctx.ellipse(px, floorY, 1.4 * U, 0.2 * U, 0, 0, TAU);
      ctx.fill();
      // 발판
      const bg = ctx.createLinearGradient(0, floorY - 0.4 * U, 0, floorY);
      bg.addColorStop(0, '#4a4f6a');
      bg.addColorStop(1, '#1b1d2b');
      ctx.fillStyle = bg;
      rrect(ctx, px - 1.25 * U, floorY - 0.32 * U, 2.5 * U, 0.32 * U, 0.12 * U);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.18)';
      ctx.fillRect(px - 1.15 * U, floorY - 0.3 * U, 2.3 * U, 0.05 * U);
      // 피스톤 봉
      const rg = ctx.createLinearGradient(px - 0.08 * U, 0, px + 0.08 * U, 0);
      rg.addColorStop(0, '#80849e');
      rg.addColorStop(0.45, '#ffffff');
      rg.addColorStop(1, '#5f6380');
      ctx.fillStyle = rg;
      ctx.fillRect(px - 0.08 * U, handleY, 0.16 * U, bodyTop - handleY + 0.1 * U);
      // 몸통
      const g = ctx.createLinearGradient(px - bw / 2, 0, px + bw / 2, 0);
      g.addColorStop(0, '#7a0c2c');
      g.addColorStop(0.25, '#ff3d6b');
      g.addColorStop(0.38, '#ffb3c6');
      g.addColorStop(0.5, '#ff3d6b');
      g.addColorStop(1, '#5a0820');
      ctx.fillStyle = g;
      rrect(ctx, px - bw / 2, bodyTop, bw, floorY - 0.3 * U - bodyTop, 0.18 * U);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.25)';
      for (let i = 0; i < 3; i++) ctx.fillRect(px - bw / 2, bodyTop + (0.95 + i * 0.12) * U, bw, 0.04 * U);
      // 캡
      const capG = ctx.createLinearGradient(px - bw / 2, 0, px + bw / 2, 0);
      capG.addColorStop(0, '#3c3f55');
      capG.addColorStop(0.4, '#d9dcf0');
      capG.addColorStop(1, '#2c2e40');
      ctx.fillStyle = capG;
      rrect(ctx, px - bw * 0.58, bodyTop - 0.12 * U, bw * 1.16, 0.26 * U, 0.08 * U);
      ctx.fill();
      // 압력계
      const gx = px;
      const gy = bodyTop + 0.55 * U;
      const gr = 0.3 * U;
      ctx.fillStyle = '#20222f';
      ctx.beginPath();
      ctx.arc(gx, gy, gr * 1.15, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#f6f7ff';
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#ff3030';
      ctx.lineWidth = gr * 0.22;
      ctx.beginPath();
      ctx.arc(gx, gy, gr * 0.72, -Math.PI * 0.25, Math.PI * 0.15);
      ctx.stroke();
      const na = -Math.PI * 1.2 + (tension * 1.35 + (rnd() - 0.5) * tension * 0.08) * Math.PI;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = gr * 0.12;
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + Math.cos(na) * gr * 0.8, gy + Math.sin(na) * gr * 0.8);
      ctx.stroke();
      // 손잡이
      const hw = 1.9 * U;
      const hg = ctx.createLinearGradient(0, handleY - 0.15 * U, 0, handleY + 0.15 * U);
      hg.addColorStop(0, '#5c6080');
      hg.addColorStop(0.4, '#e6e9ff');
      hg.addColorStop(1, '#35384e');
      ctx.fillStyle = hg;
      rrect(ctx, px - hw / 2, handleY - 0.12 * U, hw, 0.24 * U, 0.12 * U);
      ctx.fill();
      for (const s of [-1, 1]) {
        const gg = ctx.createLinearGradient(0, handleY - 0.17 * U, 0, handleY + 0.17 * U);
        gg.addColorStop(0, '#3a3a48');
        gg.addColorStop(0.35, '#7d7d92');
        gg.addColorStop(1, '#141420');
        ctx.fillStyle = gg;
        rrect(ctx, px + s * hw / 2 - (s > 0 ? 0.6 * U : 0), handleY - 0.17 * U, 0.6 * U, 0.34 * U, 0.15 * U);
        ctx.fill();
      }
      ctx.restore();
      return handleY;
    }

    function drawPlayer(ctx) {
      if (!player.av) return;
      const { ax, floorY, U } = G();
      const r = 1.15 * U;
      const x = ax + player.off - player.blown * 1.1 * U;
      const y = floorY - 0.15 * U - player.hop - player.blown * U * Math.sin(Math.min(1, player.blown) * Math.PI) * 0.8;
      const mood = player.puff ? 'puff' : player.mood;
      drawBlob(ctx, x, y, r, player.av, {
        mood, squash: player.squash, hands: player.hands === 'grip' ? 'none' : player.hands, blind: player.blind,
        messy: player.messy, soot: player.soot, tilt: player.tilt - player.blown * 0.9, alpha: player.alpha,
        look: { x: player.look, y: -0.6 }, sweat: tension > 0.45 && mood !== 'happy', sweatT: t * 1.4, spin: t * 8,
      });
      nameTag(ctx, x, y - r * 2.75, player.av.name, player.av.col, clamp(U * 0.3, 11, 15), U * 3.4);
    }

    function specPos(i, n) {
      const { w, h, port, U, floorY, bx, Rmax } = G();
      if (port) {
        const r = U * 0.7;
        const xs = [0.12, 0.37, 0.63, 0.88];
        return { x: w * xs[i % 4], y: h + r * 0.6, r, front: true };
      }
      const x0 = bx + Rmax + U * 1.1;
      const span = Math.max(U, w - U * 0.8 - x0);
      const back = i % 2 === 1;
      const r = U * (back ? 0.5 : 0.6);
      const cols = Math.ceil(n / 2);
      const col = Math.floor(i / 2);
      const fx = cols > 1 ? col / (cols - 1) : 0.5;
      return { x: x0 + fx * span * 0.8 + (back ? span * 0.2 : 0), y: floorY - U * (back ? 0.55 : 0.05), r, front: false, back };
    }

    function drawSpecs(ctx, front) {
      const order = specs.map((s, i) => i).sort((a, b) => (specPos(b, specs.length).back ? 1 : 0) - (specPos(a, specs.length).back ? 1 : 0));
      order.forEach((i) => {
        const s = specs[i];
        const p = specPos(i, specs.length);
        if (p.front !== front) return;
        const bob = Math.abs(Math.sin(t * (3 + tension * 6) + i)) * p.r * 0.12;
        let mood = tension > 0.75 ? 'scared' : tension > 0.4 ? 'nervous' : 'normal';
        if (s.mood) mood = s.mood;
        if (breath > 0.3) mood = 'puff';
        const hands = earsAll || tension > 0.85 ? 'ears' : 'side';
        const { bx } = G();
        drawBlob(ctx, p.x, p.y - bob, p.r, s.av, { mood, hands, look: { x: clamp((bx - p.x) / 200, -1, 1), y: -0.7 }, squash: Math.sin(t * 5 + i) * 0.05, sweat: tension > 0.5, sweatT: t + i * 0.3 });
        if (!p.front) nameTag(ctx, p.x, p.y - p.r * 2.6 - bob, s.av.name, s.av.col, 10, p.r * 3);
        if (popper && popper.i === i) emojiAt(ctx, '🎉', p.x + p.r * 0.9, p.y - p.r * 1.6 - popper.k * p.r * 0.5, p.r * 0.9, 1, -0.5);
      });
    }

    function drawCat(ctx) {
      if (!cat) return;
      const s = G().U * 1.3;
      const { x, y } = cat;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(cat.dir, 1);
      const step = Math.sin(cat.step * 10);
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.9, s * 0.15, 0, 0, TAU);
      ctx.fill();
      const fur = (x0, y0, r0) => {
        const g = ctx.createRadialGradient(x0 - r0 * 0.3, y0 - r0 * 0.4, r0 * 0.1, x0, y0, r0 * 1.1);
        g.addColorStop(0, '#ffd59a');
        g.addColorStop(0.5, '#f29a3e');
        g.addColorStop(1, '#a65412');
        return g;
      };
      // 꼬리
      ctx.strokeStyle = '#d97a24';
      ctx.lineWidth = s * 0.16;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s * 0.6, -s * 0.55);
      ctx.quadraticCurveTo(s * 1.2, -s * 0.7 + Math.sin(t * 6) * s * 0.2, s * 1.05 + Math.sin(t * 4) * s * 0.15, -s * (cat.scared ? 1.6 : 1.3));
      ctx.stroke();
      // 다리
      ctx.fillStyle = '#c86a1c';
      for (const [lx, ph] of [[-0.45, 1], [-0.2, -1], [0.25, 1], [0.5, -1]]) {
        rrect(ctx, s * lx - s * 0.08, -s * 0.35 + (step * ph > 0 ? -s * 0.06 : 0), s * 0.16, s * 0.35, s * 0.08);
        ctx.fill();
      }
      // 몸
      ctx.fillStyle = fur(0, -s * 0.6, s * 0.7);
      ctx.beginPath();
      ctx.ellipse(0, -s * 0.6, s * 0.72, s * 0.42, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(150,70,10,.5)';
      ctx.lineWidth = s * 0.07;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(s * (0.05 + i * 0.18), -s * 0.98);
        ctx.quadraticCurveTo(s * (0.0 + i * 0.18), -s * 0.75, s * (0.08 + i * 0.18), -s * 0.6);
        ctx.stroke();
      }
      // 머리
      const hx = -s * 0.6;
      const hy = -s * 1.1;
      ctx.fillStyle = fur(hx, hy, s * 0.46);
      for (const e of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(hx + e * s * 0.38, hy - s * 0.15);
        ctx.lineTo(hx + e * s * 0.32, hy - s * (cat.scared ? 0.75 : 0.62));
        ctx.lineTo(hx + e * s * 0.06, hy - s * 0.36);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(hx, hy, s * 0.44, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#1b1020';
      for (const e of [-1, 1]) {
        ctx.beginPath();
        if (cat.scared) ctx.arc(hx + e * s * 0.17, hy - s * 0.02, s * 0.11, 0, TAU);
        else ctx.ellipse(hx + e * s * 0.17, hy - s * 0.02, s * 0.07, s * 0.11, 0, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#fff';
      for (const e of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(hx + e * s * 0.17 - s * 0.03, hy - s * 0.06, s * 0.035, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#ff7f9e';
      ctx.beginPath();
      ctx.moveTo(hx - s * 0.05, hy + s * 0.1);
      ctx.lineTo(hx + s * 0.05, hy + s * 0.1);
      ctx.lineTo(hx, hy + s * 0.16);
      ctx.fill();
      ctx.strokeStyle = 'rgba(40,20,20,.7)';
      ctx.lineWidth = 1;
      for (const e of [-1, 1]) {
        for (const k of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(hx + e * s * 0.15, hy + s * 0.15);
          ctx.lineTo(hx + e * s * 0.55, hy + s * (0.1 + k * 0.08));
          ctx.stroke();
        }
      }
      // 바늘 든 앞발
      const pa = cat.needle;
      const pxp = hx - s * 0.1;
      const pyp = hy + s * 0.4 - pa * s * 0.7;
      ctx.strokeStyle = '#e0e6f5';
      ctx.lineWidth = s * 0.06;
      ctx.shadowColor = '#bff3ff';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(pxp, pyp);
      ctx.lineTo(pxp - s * 0.3, pyp - s * 1.1);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(pxp - s * 0.3, pyp - s * 1.1, s * 0.035, 0, TAU);
      ctx.fill();
      ctx.fillStyle = fur(pxp, pyp, s * 0.14);
      ctx.beginPath();
      ctx.arc(pxp, pyp, s * 0.13, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    function drawShreds(ctx, dt) {
      for (let i = shreds.length - 1; i >= 0; i--) {
        const s = shreds[i];
        s.age += dt;
        s.vy += 900 * dt;
        s.vx *= 0.985;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rot += s.vr * dt;
        if (s.y > G().floorY + 4) { s.y = G().floorY + 4; s.vy *= -0.25; s.vx *= 0.6; s.vr *= 0.5; }
        if (s.age > 6) { shreds.splice(i, 1); continue; }
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        ctx.scale(1, Math.cos(s.rot * 1.3) * 0.6 + 0.4);
        ctx.fillStyle = s.col;
        ctx.beginPath();
        ctx.moveTo(-s.size, 0);
        ctx.quadraticCurveTo(-s.size * 0.4, -s.size * 0.9, s.size * 0.3, -s.size * 0.5);
        ctx.quadraticCurveTo(s.size, -s.size * 0.2, s.size * 0.8, s.size * 0.4);
        ctx.quadraticCurveTo(0, s.size * 0.2 + s.bend, -s.size, 0);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.35)';
        ctx.beginPath();
        ctx.ellipse(-s.size * 0.2, -s.size * 0.35, s.size * 0.3, s.size * 0.1, -0.4, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }

    /* ---------- 메인 루프 ---------- */
    loop(rt, (dt) => {
      t += dt;
      const ctx = view.ctx;
      const g = G();
      fx.update(dt);
      shake *= Math.exp(-dt * 5);
      flash = Math.max(0, flash - dt * 2.2);
      // 스프링
      bal.wobV += (-bal.wob * 160 - bal.wobV * 7) * dt;
      bal.wob += bal.wobV * dt;
      bal.tiltV += (-bal.tilt * 40 - bal.tiltV * 3 + gust * Math.sin(t * 9) * 12) * dt;
      bal.tilt += bal.tiltV * dt;
      tension = clamp((bal.L - 0.1) / 0.85, 0, 1);
      if (!done && player.av && tension > 0.55 && !bal.popped) {
        ambientBeat -= dt;
        if (ambientBeat <= 0) { sfx.heartbeat(0.12 + tension * 0.2); ambientBeat = lerp(1.3, 0.55, tension); redPulse = 1; }
      }
      redPulse = Math.max(0, redPulse - dt * 2);
      if (!bal.popped && tension > 0.35 && rnd() < dt * tension * 3) sfx.creak(tension * 0.5);
      const kz = 1 - Math.exp(-dt * 3);
      cam.z += (cam.tz - cam.z) * kz;
      cam.fx += (cam.tfx - cam.fx) * kz;
      cam.fy += (cam.tfy - cam.fy) * kz;

      ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      ctx.save();
      const fxp = cam.fx * g.w;
      const fyp = cam.fy * g.h;
      ctx.translate(fxp + (rnd() - 0.5) * shake, fyp + (rnd() - 0.5) * shake);
      ctx.scale(cam.z, cam.z);
      ctx.translate(-fxp, -fyp);
      drawBg(ctx);
      drawSpecs(ctx, false);
      // 바닥 반사
      const X = balloonXform();
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, g.floorY, g.w, g.h - g.floorY);
      ctx.clip();
      ctx.translate(0, g.floorY * 2);
      ctx.scale(1, -1);
      drawBalloon(ctx, X, true);
      ctx.restore();
      // 풍선 그림자
      if (!bal.popped) {
        ctx.fillStyle = `rgba(0,0,0,${0.3 - bal.lift / 800})`;
        ctx.beginPath();
        ctx.ellipse(g.bx, g.floorY + 2, X.R * 0.8, g.U * 0.18, 0, 0, TAU);
        ctx.fill();
      }
      drawHoseStand(ctx);
      drawPumpPre();
      drawPlayer(ctx);
      drawPumpPost(ctx);
      drawBalloon(ctx, X);
      drawCat(ctx);
      drawShreds(ctx, dt);
      fx.draw(ctx);
      if (pen) emojiAt(ctx, '🖊️', pen.x, pen.y, g.U * 0.9, 1, -0.6);
      if (bubble) {
        const age = t - bubble.t0;
        const a = clamp(Math.min(age * 6, (bubble.dur - age) * 4), 0, 1);
        if (age > bubble.dur) bubble = null;
        else speech(ctx, bubble.x, bubble.y, bubble.text, clamp(g.U * 0.32, 11, 16), a, g.w);
      }
      if (burst) comicBurst(ctx, burst.x, burst.y, burst.r, burst.text, burst.k);
      drawSpecs(ctx, true);
      ctx.restore();
      // 긴장 비네트
      const vg = ctx.createRadialGradient(g.w / 2, g.h / 2, Math.min(g.w, g.h) * 0.3, g.w / 2, g.h / 2, Math.max(g.w, g.h) * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, `rgba(${Math.round(60 + 140 * tension)},0,${Math.round(40 - 30 * tension)},${0.35 + tension * 0.25 + redPulse * tension * 0.25})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, g.w, g.h);
      if (breath > 0) {
        ctx.fillStyle = `rgba(30,60,140,${breath * 0.35})`;
        ctx.fillRect(0, 0, g.w, g.h);
      }
      tfx.draw(ctx, g.w, g.h, t);
      if (flash > 0) {
        ctx.fillStyle = `rgba(255,255,255,${flash})`;
        ctx.fillRect(0, 0, g.w, g.h);
      }
    });

    // 펌프를 플레이어 앞/뒤로 나누어 그린다 (손이 손잡이를 잡도록)
    let pumpHandleY = 0;
    function drawPumpPre() { pumpHandleY = G().floorY - (2.5 + 1.25 * player.handle) * G().U; return pumpHandleY; }
    function drawPumpPost(ctx) { drawPump(ctx); if (player.hands === 'grip' && player.av && player.blown < 0.05) drawGripHands(ctx); }
    function drawGripHands(ctx) {
      const { px, U } = G();
      const r = U;
      const hy = pumpHandleY;
      for (const hx of [px - 0.72 * U + player.off, px - 0.3 * U + player.off]) {
        const hg = ctx.createRadialGradient(hx - r * 0.06, hy - r * 0.06, 1, hx, hy, r * 0.24);
        hg.addColorStop(0, hsl(player.av.hue, 90, 78));
        hg.addColorStop(1, hsl(player.av.hue, 70, 42));
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(hx, hy, r * 0.23, 0, TAU);
        ctx.fill();
      }
    }

    /* ---------- 동작 ---------- */
    const say = (e, s) => ui.say(e, s);
    const talk = (text, who = 'player', dur = 1.6) => {
      const g = G();
      let x = g.ax;
      let y = g.floorY - 3.1 * g.U;
      if (who === 'balloon') { x = g.bx; y = g.knotY - radius() * 2.4 - 6; }
      bubble = { text, x, y, t0: t, dur };
    };

    async function pumpOnce(targetL, final = false) {
      await rt.tween(final ? 420 : 210, (k) => { player.handle = 1 - k; player.squash = k * 0.5; }, ease.inQuad);
      sfx.pump();
      shake = Math.max(shake, 3);
      const { px, floorY, U } = G();
      fx.burst(px, floorY - 0.3 * U, { count: 6, speed: 90, colors: ['rgba(255,255,255,.6)'], kind: 'glow', size: U * 0.3, g: -30, life: 0.5 });
      // 호스로 공기 이동
      const from = bal.L;
      rt.tween(300, (k) => { hoseAir = k; }).then(() => { hoseAir = -1; }).catch(() => {});
      await rt.sleep(170);
      if (final) return;
      bal.wobV += 2.2 + tension * 2;
      bal.tiltV += (rnd() - 0.5) * 1.2;
      const p = hosePoint(1);
      fx.burst(p.x, p.y - U * 0.2, { count: 5, speed: 60, colors: ['rgba(220,240,255,.7)'], kind: 'glow', size: U * 0.2, g: -20, life: 0.4 });
      if (tension > 0.3) sfx.creak(tension);
      const up = rt.tween(260, (k) => { bal.L = lerp(from, targetL, k); }, ease.outBack);
      await rt.tween(260, (k) => { player.handle = k; player.squash = 0.5 - k * 0.6; }, ease.outCubic);
      await up;
      player.squash = 0;
      await rt.sleep(110);
    }

    async function switchPlayer(av) {
      if (player.av) {
        await rt.tween(260, (k) => { player.off = -k * 3 * G().U; player.hop = Math.sin(k * Math.PI) * G().U * 0.6; player.alpha = 1 - k; });
      }
      Object.assign(player, { av, mood: 'normal', hands: 'grip', blind: false, messy: false, soot: false, tilt: 0, blown: 0, puff: false });
      sfx.boing();
      await rt.tween(380, (k) => {
        player.off = -(1 - k) * 3 * G().U;
        player.hop = Math.sin(k * Math.PI) * G().U * 0.9;
        player.alpha = k;
        player.squash = k > 0.85 ? (1 - k) * 3 : -0.2;
      });
      player.squash = 0.4;
      await rt.tween(220, (k) => { player.squash = 0.4 * (1 - ease.outElastic(k)); });
      player.squash = 0;
    }

    function updateSpecs(slot, dir, n) {
      const cnt = G().port ? 4 : (G().w < 700 ? 3 : 4);
      specs = naiveQueue(seatsAv, slot, dir, Math.min(cnt, n - 1)).map((av) => ({ av, mood: null }));
      hud.setQueue(naiveQueue(seatsAv, slot, dir, 3));
    }

    /* ---------- 공용 차례 이벤트 ---------- */
    async function turnEvent(id, av) {
      const e = TURN_EVENTS[id];
      say(e.emoji, e.text(av.name));
      ui.log(e.emoji, e.text(av.name));
      const g = G();
      switch (id) {
        case 'hesitate':
          player.mood = 'nervous';
          talk('어… 어떡하지…', 'player', 1.5);
          await tfx.countdown();
          player.mood = 'normal';
          break;
        case 'pray':
          player.mood = 'pray';
          player.hands = 'pray';
          tfx.pray = { x: g.ax, y: g.floorY - g.U * 1.2, k: 0 };
          sfx.angel();
          await rt.tween(500, (k) => { tfx.pray.k = k; });
          await rt.sleep(1100);
          await rt.tween(300, (k) => { tfx.pray.k = 1 - k; });
          tfx.pray = null;
          player.hands = 'grip';
          player.mood = 'closed';
          break;
        case 'blind':
          player.blind = true;
          sfx.whoosh();
          tfx.blindAt = { x: g.ax, y: g.floorY - g.U * 1.4 };
          await rt.tween(400, (k) => { tfx.blind = k * 0.85; });
          await rt.sleep(700);
          break;
        case 'cheer':
          tfx.cheerName = av.name;
          sfx.crowd(1.2);
          await rt.tween(500, (k) => { tfx.cheer = k; }, ease.outBack);
          player.mood = 'happy';
          await rt.sleep(1300);
          await rt.tween(400, (k) => { tfx.cheer = 1 - k; });
          tfx.cheer = 0;
          player.mood = 'normal';
          break;
        case 'spot':
          tfx.spot = { x: g.ax, y: g.floorY - g.U * 1.2, k: 0 };
          sfx.clack();
          await rt.tween(400, (k) => { tfx.spot.k = k; });
          player.mood = 'nervous';
          await rt.sleep(1200);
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

    /* ---------- 풍선 이벤트 ---------- */
    let deck = [];
    const used = new Set();
    function drawEvent() {
      for (let tries = 0; tries < 30; tries++) {
        if (!deck.length) deck = BAL_EVENTS.map((e) => e.id).sort(() => rnd() - 0.5);
        const id = deck.pop();
        if (ONCE.has(id) && used.has(id)) continue;
        if (LATE.has(id) && tension < 0.35) continue;
        if (id === 'deflate' && bal.L < 0.25) continue;
        used.add(id);
        return BAL_EVENTS.find((e) => e.id === id);
      }
      return BAL_EVENTS[0];
    }

    async function balloonEvent(ev) {
      say(ev.emoji, ev.text);
      ui.log(ev.emoji, ev.text);
      const g = G();
      switch (ev.id) {
        case 'deflate': {
          sfx.hiss(1.2);
          const from = bal.L;
          const to = Math.max(0.12, from - rr(0.04, 0.07));
          await rt.tween(1200, (k) => {
            bal.L = lerp(from, to, k);
            bal.tilt = Math.sin(k * 30) * 0.12;
            if (rnd() < 0.5) fx.emit({ x: g.bx + rr(-4, 4), y: g.knotY - bal.lift, vx: rr(-80, 80), vy: rr(20, 90), size: g.U * 0.25, grow: g.U * 0.5, life: 0.5, color: 'rgba(230,240,255,.35)', kind: 'glow' });
          });
          talk('휴우~', 'balloon', 1.2);
          specs.forEach((s) => { s.mood = 'happy'; });
          await rt.sleep(700);
          specs.forEach((s) => { s.mood = null; });
          return;
        }
        case 'helium': {
          sfx.sparkle();
          sfx.tone({ f0: 500, f1: 1200, dur: 0.8, vol: 0.06, vib: 40, vibF: 12 });
          await rt.tween(1400, (k) => { bal.lift = Math.sin(k * Math.PI * 0.5) * g.U * 1.6; bal.tilt = Math.sin(k * 7) * 0.12; }, ease.outCubic);
          talk('히힛 둥실~', 'balloon', 1.3);
          fx.burst(g.bx, g.knotY - radius() * 1.2 - bal.lift, { count: 18, speed: 120, colors: ['#fff', '#bff3ff', '#ffe14d'], kind: 'star', size: 4, g: -20, life: 1 });
          await rt.sleep(900);
          await rt.tween(700, (k) => { bal.lift = g.U * 1.6 * (1 - ease.outBounce(k)); });
          bal.lift = 0;
          return;
        }
        case 'cat': {
          cat = { x: g.w + g.U * 2, y: g.floorY, dir: 1, step: 0, needle: 0, scared: false };
          sfx.meow();
          const stopX = g.bx + radius() * 0.45 + g.U * 0.6;
          await rt.tween(1500, (k) => { cat.x = lerp(g.w + g.U * 2, stopX, k); cat.step = k * 3; }, ease.outQuad);
          specs.forEach((s) => { s.mood = 'scared'; });
          player.mood = 'scared';
          sfx.gasp();
          await rt.tween(800, (k) => { cat.needle = k; bal.extraTrem = k * 0.4; });
          sfx.drumroll(0.8);
          await rt.sleep(800);
          sfx.squeal();
          bal.wobV += 4;
          cat.scared = true;
          talk('삐익!!', 'balloon', 1);
          fx.burst(cat.x - g.U * 0.6, cat.y - g.U * 1.6, { count: 8, speed: 120, colors: ['#ffe14d'], kind: 'star', size: 4, g: 200 });
          await rt.sleep(300);
          cat.dir = -1;
          bal.extraTrem = 0;
          sfx.meow();
          await rt.tween(800, (k) => { cat.x = lerp(stopX, g.w + g.U * 3, k); cat.step += 0.08; cat.needle = 1 - k; cat.y = g.floorY - Math.abs(Math.sin(k * 10)) * g.U * 0.4; }, ease.inQuad);
          cat = null;
          specs.forEach((s) => { s.mood = null; });
          player.mood = 'normal';
          say('😮‍💨', '고양이가 놀라서 도망갔다! 휴~');
          await rt.sleep(500);
          return;
        }
        case 'face': {
          const R = radius();
          const cx = g.bx;
          const cy = g.knotY - R * 1.25;
          pen = { x: cx, y: cy };
          sfx.tone({ type: 'sawtooth', f0: 1800, f1: 2400, dur: 1.2, vol: 0.012, vib: 300, vibF: 30 });
          await rt.tween(1400, (k) => {
            bal.face = k;
            pen.x = cx + Math.cos(k * TAU * 1.5) * R * 0.35;
            pen.y = cy + Math.sin(k * TAU * 1.5) * R * 0.25;
          });
          pen = null;
          talk('안녕? 나 터지기 싫어…', 'balloon', 1.6);
          await rt.sleep(1100);
          return;
        }
        case 'breath': {
          sfx.gasp();
          player.puff = true;
          await rt.tween(500, (k) => { breath = k; });
          for (let i = 0; i < 3; i++) { sfx.heartbeat(0.35); await rt.sleep(560); }
          sfx.noise({ dur: 0.6, type: 'bandpass', f0: 600, f1: 300, q: 0.6, vol: 0.12, attack: 0.05 });
          await rt.tween(400, (k) => { breath = 1 - k; });
          breath = 0;
          player.puff = false;
          return;
        }
        case 'ears': {
          earsAll = true;
          sfx.whoosh();
          player.mood = 'closed';
          await rt.sleep(1300);
          player.mood = 'nervous';
          return;
        }
        case 'squeak': {
          sfx.squeal();
          bal.extraTrem = 0.6;
          specs.forEach((s) => { s.mood = 'scared'; });
          player.mood = 'scared';
          await rt.tween(900, (k) => { bal.tilt = Math.sin(k * 40) * 0.06; bal.wob = Math.sin(k * 25) * 0.05; });
          bal.extraTrem = 0;
          talk('끼이익…', 'balloon', 1.1);
          await rt.sleep(800);
          specs.forEach((s) => { s.mood = null; });
          player.mood = 'normal';
          return;
        }
        case 'rainbow': {
          sfx.sparkle();
          await rt.sleep(150);
          sfx.sparkle();
          flash = 0.5;
          bal.rainbow = 1;
          fx.burst(g.bx, g.knotY - radius() * 1.2, { count: 40, speed: 260, colors: NEON, kind: 'star', size: 5, g: 60, life: 1.2 });
          await rt.sleep(1300);
          return;
        }
        case 'static': {
          player.messy = true;
          player.hands = 'side';
          for (let i = 0; i < 6; i++) {
            sfx.click();
            const R = radius();
            fx.burst(g.bx + rr(-R, R) * 0.8, g.knotY - R * rr(0.4, 2), { count: 5, speed: 160, colors: ['#bff3ff', '#fff', '#29d3ff'], kind: 'spark', life: 0.3 });
            fx.burst(g.ax + rr(-1, 1) * g.U, g.floorY - g.U * 2.2, { count: 3, speed: 100, colors: ['#bff3ff', '#fff'], kind: 'spark', life: 0.3 });
            await rt.sleep(170);
          }
          player.mood = 'dizzy';
          talk('찌릿찌릿…', 'player', 1.2);
          await rt.sleep(900);
          player.mood = 'normal';
          player.hands = 'grip';
          return;
        }
        case 'popper': {
          const i = Math.floor(rnd() * Math.max(1, specs.length));
          popper = { i, k: 0 };
          await rt.tween(500, (k) => { popper.k = k; });
          sfx.noise({ dur: 0.25, type: 'highpass', f0: 1200, q: 0.5, vol: 0.6 });
          shake = 14;
          flash = 0.35;
          const p = specs.length ? specPos(i, specs.length) : { x: g.w * 0.85, y: g.floorY, r: g.U * 0.6 };
          fx.burst(p.x + p.r, p.y - p.r * 2, { count: 40, speed: 320, colors: NEON, kind: 'confetti', size: 4, g: 300, life: 1.6, angle: -Math.PI / 2, spread: 1.6 });
          player.mood = 'shock';
          player.hop = G().U * 0.6;
          await rt.tween(400, (k) => { player.hop = G().U * 0.6 * (1 - ease.outBounce(k)); });
          talk('깜짝이야!!!', 'player', 1.3);
          await rt.sleep(900);
          popper = null;
          player.mood = 'nervous';
          return;
        }
        case 'fan': {
          gust = 1;
          sfx.noise({ dur: 1.6, type: 'lowpass', f0: 500, f1: 300, q: 0.4, vol: 0.18, attack: 0.3 });
          for (let i = 0; i < 20; i++) fx.emit({ x: -10, y: rr(0.2, 0.8) * g.floorY, vx: rr(500, 800), vy: rr(-20, 20), size: rr(2, 4), life: 1.4, color: 'rgba(255,255,255,.5)', kind: 'spark', drag: 1 });
          await rt.sleep(1600);
          gust = 0;
          return;
        }
        case 'shine': {
          sfx.sparkle();
          await rt.tween(600, (k) => { bal.shine = k; });
          fx.burst(g.bx - radius() * 0.4, g.knotY - radius() * 1.7, { count: 12, speed: 80, colors: ['#fff'], kind: 'star', size: 5, g: 0, life: 0.9 });
          await rt.sleep(900);
          return;
        }
        default:
      }
    }

    /* ---------- 펑! ---------- */
    async function popBalloon(av) {
      const g = G();
      const X = balloonXform();
      const R = X.R;
      const cx = X.x;
      const cy = X.y - X.ry * 1.06;
      bal.popped = true;
      sfx.pop();
      flash = 1;
      shake = 34;
      const col = bal.rainbow ? null : hsl(bal.hue, 85, 55);
      for (let i = 0; i < 26; i++) {
        const a = rnd() * TAU;
        const sp = rr(250, 900);
        shreds.push({ x: cx + Math.cos(a) * R * 0.6, y: cy + Math.sin(a) * R * 0.6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 200, rot: rnd() * TAU, vr: rr(-14, 14), size: rr(0.1, 0.22) * R, bend: rr(-6, 6), col: col || hsl((i * 47) % 360, 90, 60), age: 0 });
      }
      fx.ring(cx, cy, 'rgba(255,255,255,1)', R * 0.5, R * 6, 0.6, 10);
      fx.ring(cx, cy, hsl(bal.hue, 100, 70), R * 0.3, R * 4, 0.8, 6);
      fx.burst(cx, cy, { count: 60, speed: 700, colors: ['#fff', '#ffe14d', '#ff3d8b', '#29d3ff'], kind: 'spark', life: 0.7, g: 200 });
      fx.burst(cx, cy, { count: 70, speed: 480, colors: NEON, kind: 'confetti', size: 5, g: 380, life: 2.6 });
      fx.burst(cx, cy, { count: 10, speed: 150, colors: ['rgba(255,255,255,.4)'], kind: 'glow', size: R * 0.5, g: -20, life: 1 });
      burst = { x: cx, y: cy, r: Math.min(g.w, g.h) * 0.17, text: '펑!!', k: 0 };
      rt.tween(350, (k) => { burst.k = k; }).catch(() => {});
      // 플레이어 날아감
      player.mood = 'shock';
      player.messy = true;
      player.soot = true;
      player.hands = 'cheer';
      specs.forEach((s) => { s.mood = 'shock'; });
      await rt.tween(500, (k) => { player.blown = ease.outCubic(k) * 0.55; player.handle = 0.2; });
      await rt.tween(500, (k) => { player.blown = 0.55 - ease.outBounce(k) * 0.25; });
      player.mood = 'dizzy';
      player.hands = 'side';
      cam.tz = 1.25;
      cam.tfx = (g.ax + g.px) / 2 / g.w;
      cam.tfy = (g.floorY - g.U * 1.8) / g.h;
      await rt.sleep(700);
      burst = null;
      specs.forEach((s) => { s.mood = 'happy'; });
      talk('…나야?!', 'player', 2.4);
      say('💥', `펑!!! ${av.name}님이 풍선을 터뜨렸다!`);
    }

    /* ---------- 진행 ---------- */
    const run = async () => {
      startBtn.hidden = true;
      ui.speedBtn.hidden = false;
      const n = participants.length;
      const winner = participants[randomInt(n)];
      const T = 7 + randomInt(5); // 7~11번째 차례에서 펑
      const plan = planTurns(n, T);
      const seats = seatPlayers(participants, winner, plan.finalSlot);
      seatsAv = seats.map((p, i) => makeAvatar(p, i));
      const popL = rr(0.8, 0.98); // 터지는 크기 (연출)
      const L0 = 0.1;
      const endL = (i) => (i >= T - 1 ? popL : L0 + (popL - L0) * ((i + 1) / T) ** 0.95 * rr(0.93, 1.02));

      hud.setPlayer('순서 추첨 중', null);
      await ui.banner('🎲 순서 추첨', 1000);
      const preview = seatsAv.slice(0, Math.min(n, 8)).map((a) => a.name).join(' → ');
      ui.log('🎲', `차례 순서: ${preview}${n > 8 ? ' → …' : ''}`);
      say('🎲', n > 12 ? `${n}명 순서 추첨 완료! 앞 순서부터 펌프를 누릅니다` : '순서 추첨 완료! 펌프를 눌러 풍선을 키워요');
      updateSpecs(plan.acts[0].slot, 1, n);
      await ui.banner('PUMP!', 900);

      let pumps = 0;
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
          player.mood = 'happy';
          await tfx.angelFly(-40, G().h * 0.15, G().ax, G().floorY - G().U * 3.2);
        }
        const av = seatsAv[act.slot];
        if (player.av !== av) await switchPlayer(av);
        earsAll = false;
        updateSpecs(act.slot, act.dir, n);
        hud.setPlayer(`TURN ${i + 1}`, av, act.second ? '한 번 더' : act.double ? 'DOUBLE' : '');
        hud.setTension(tension);
        if (act.double) {
          const e = TURN_EVENTS.double;
          say(e.emoji, e.text(av.name));
          ui.log(e.emoji, e.text(av.name));
          sfx.fanfareMini();
          await tfx.showBadge('DOUBLE TURN', '#ff3d8b', 1200);
        } else if (act.second) {
          say('✌️', `${av.name}님 두 번째 차례!`);
          await rt.sleep(500);
        }
        // 이벤트 (결과와 무관)
        if (!act.second && rnd() < (last ? 0.55 : 0.32)) await turnEvent(COSMETIC_TURN[Math.floor(rnd() * COSMETIC_TURN.length)], av);
        if (i > 0 && rnd() < 0.42) { await balloonEvent(drawEvent()); hud.setTension(tension); }

        const c = last ? 1 + Math.floor(rnd() * 3) : 1 + Math.floor(rnd() * 3);
        say('🎈', `${av.name}님, 펌프 ${c}번! ${tension > 0.6 ? '조심조심…' : '힘차게!'}`);
        talk(['간다!', '살살…', '제발…', '흐읍!', '할 수 있다!'][Math.floor(rnd() * 5)], 'player', 1.1);
        await rt.sleep(450);
        player.mood = tension > 0.55 ? 'nervous' : 'normal';
        const start = bal.L;
        const target = endL(i);
        for (let k = 0; k < c; k++) {
          const lastPump = last && k === c - 1;
          if (lastPump) {
            // 마지막 한 번: 슬로우, 떨림 최대
            cam.tz = 1.12;
            cam.tfx = G().bx / G().w;
            cam.tfy = (G().knotY - radius()) / G().h;
            bal.extraTrem = 0.5;
            sfx.heartbeat(0.4);
            await rt.sleep(450);
            await pumpOnce(target, true);
            const from = bal.L;
            sfx.squeal();
            await rt.tween(650, (kk) => { bal.L = lerp(from, Math.min(1.05, popL + 0.08), kk); bal.extraTrem = 0.5 + kk; }, ease.inQuad);
            bal.extraTrem = 0;
            pumps++;
            await popBalloon(av);
            break;
          }
          const tgt = Math.max(bal.L + 0.008, lerp(start, target, (k + 1) / c));
          await pumpOnce(tgt);
          pumps++;
          hud.setTension(tension);
        }
        if (last) {
          await endTurnFx();
          done = true;
          fanfare();
          ui.log('💥', `${av.name} — ${pumps}번째 펌프에서 펑!`, { win: true, text: '당첨' });
          await ui.banner('💥 당첨!', 1700, 'gold');
          finish({ id: av.id, name: av.name });
          return;
        }
        // 아슬아슬 페이크
        if (tension > 0.55 && rnd() < 0.4) {
          bal.extraTrem = 0.9;
          sfx.squeal();
          specs.forEach((s) => { s.mood = 'scared'; });
          player.mood = 'scared';
          say('😱', '터…터지나?!');
          await rt.sleep(900);
          bal.extraTrem = 0;
          specs.forEach((s) => { s.mood = null; });
          say('😮‍💨', '…휴, 버텼다!');
        }
        player.mood = 'happy';
        player.blind = false;
        sfx.fanfareMini();
        ui.log('✅', `${av.name} 펌프 ${c}번 — 무사 통과`);
        talk(['살았다!', '휴~', '다음 사람!', '휴우 무사!'][Math.floor(rnd() * 4)], 'player', 1);
        await endTurnFx();
        await rt.sleep(550);
      }
    };

    // 준비 화면
    seatsAv = participants.slice(0, 5).map((p, i) => makeAvatar(p, i));
    specs = seatsAv.slice(0, Math.min(4, seatsAv.length)).map((av) => ({ av, mood: null }));
    hud.setPlayer('READY', null);
    hud.setQueue([]);
    hud.setTension(0);
    ui.say('🎈', `${participants.length}명이 돌아가며 펌프를 눌러요. 풍선을 터뜨린 사람이 당첨!`);
    startBtn.addEventListener('click', () => {
      unlockAudio();
      sfx.unlock();
      rt.run(run);
    });
    return () => rt.destroy();
  },
};
