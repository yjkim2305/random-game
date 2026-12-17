// 폭탄 돌리기: 원형으로 앉은 사람들이 폭탄을 던져 넘기다가, 터지는 순간 들고 있던 사람이 당첨.
// 당첨자와 "몇 번째 패스에서 터질지"는 시작 순간 crypto 로 정한다 (turns.js planTurns).
// 11명 이상이면 crypto 로 섞은 순서에서 10명이 테이블에 앉는다 (당첨자는 이미 정해져 있으므로 확률은 모두 같다).
// 떨어뜨리기·가짜 폭발·얼음물·쌍둥이 폭탄 같은 이벤트는 연출일 뿐 결과를 바꾸지 않는다.
import { unlockAudio, tick, thud, boom, beep, splash, fanfare } from '../fx.js';
import {
  createRuntime, setupCanvas, loop, gameShell, Particles, ease, lerp, clamp, rnd, rr,
  TAU, NEON, rrect, fitText,
} from './kit.js';
import { planTurns, tensionAt, createTurnHud, colorOf, heartbeat } from './turns.js';

const MAX_SEATS = 10;
const TOSS_EVENTS = [
  { id: 'drop', emoji: '😵', text: '앗! 폭탄을 바닥에 떨어뜨렸다! 데굴데굴…' },
  { id: 'twin', emoji: '👯', text: '폭탄이 둘?! 하나는 가짜다!' },
  { id: 'slowmo', emoji: '🐌', text: '슬로모션… 두근… 두근…' },
];
const HOLD_EVENTS = [
  { id: 'hot', emoji: '🔥', text: '앗 뜨거! 받자마자 바로 던진다!' },
  { id: 'fakeboom', emoji: '💨', text: '퍼엉?! …연기만 났다! 가짜 폭발!' },
  { id: 'refuse', emoji: '🧵', text: '도화선이 다시 길어졌다?! 수명 연장!' },
  { id: 'icewater', emoji: '🧊', text: '얼음물 끼얹기! 치이익… 불이 꺼질까?' },
  { id: 'blackout', emoji: '🌑', text: '정전! 도화선 불꽃만 보인다…' },
  { id: 'juggle', emoji: '🤹', text: '너무 떨려서 저글링을 시작했다!' },
  { id: 'spin', emoji: '🌀', text: '폭탄이 손 위에서 팽이처럼 빙글빙글!' },
];
const TURN_EMOJI = { reverse: '🔄', skip: '⏭️', double: '✌️', angel: '😇' };
const TURN_NAME = { reverse: '순서 역회전', skip: '건너뛰기', double: '더블 턴', angel: '수호천사 패스' };

export default {
  id: 'bomb',
  name: '폭탄 돌리기',
  icon: '💣',
  description: '째깍째깍 빨라지는 시한폭탄! 터지는 순간 들고 있던 사람이 당첨',
  minPlayers: 2,

  mount(el, { participants, finish }) {
    const rt = createRuntime();
    const ui = gameShell(rt, el, {
      cls: 'gm-bomb',
      controls: '<button class="btn neon big" id="bm-start">💣 폭탄 돌리기 시작!</button>',
      logEmpty: '💣 폭탄 돌리기 기록이 여기에 쌓입니다',
    });
    const startBtn = ui.q('#bm-start');
    const hud = createTurnHud(rt, ui, { meterLabel: '폭발 위험', meterIcon: '💣' });
    const fx = new Particles();
    const fxTop = new Particles();
    const view = setupCanvas(rt, ui.scene, ui.canvas);
    const n = participants.length;
    const m = Math.min(n, MAX_SEATS);

    /* ---------- 상태 ---------- */
    let t = 0;
    let shake = 0;
    let flash = 0;
    let heat = 0.05;
    let lights = 1;
    let slow = 0;
    let gray = 0;
    const cam = { x: 0, y: 0, z: 1, tx: 0, ty: 0, tz: 1, init: false };
    const seats = Array.from({ length: m }, (_, i) => ({
      i, person: null, label: '?', color: '#7b6bff', sq: 0, sqv: 0, lean: 0, leanT: 0, scared: 0, soot: 0, hold: false,
      tremble: 0, arms: 0, pop: 0, win: 0, blinkOff: rnd() * 4, look: { x: 0, y: 0 },
    }));
    const bomb = { x: 0, y: 0, z: 0, rot: 0, vis: false, scale: 1, fuse: 1, lit: false, pulse: 0, held: -1, fake: false, swell: 0 };
    let fakeBomb = null;
    let tickOn = false;
    let tickAcc = 0;
    let tickN = 0;
    let heartAcc = 0;
    let bucket = null;
    let steam = 0;
    const crowd = Array.from({ length: 34 }, (_, i) => ({ x: i / 33, s: rr(0.8, 1.2), p: rnd() * TAU, row: i % 2 }));
    const beams = [0, 1, 2].map((i) => ({ x: 0.2 + i * 0.3, p: i * 2.1 }));

    /* ---------- 배치 ---------- */
    function geo() {
      const { w, h } = view;
      const narrow = w / h < 1;
      const cx = w / 2;
      const cy = h * (narrow ? 0.57 : 0.58);
      const rx = Math.min(w * (narrow ? 0.335 : 0.33), h * 0.62);
      const ry = Math.min(h * (narrow ? 0.25 : 0.26), rx * (narrow ? 0.85 : 0.5));
      const perim = TAU * Math.sqrt((rx * rx + ry * ry) / 2);
      const a = clamp(Math.min(perim / m * 0.32, h * 0.078), 13, 38);
      return { w, h, cx, cy, rx, ry, a, narrow };
    }
    function seatPos(g, i) {
      const th = Math.PI / 2 + (i / m) * TAU;
      const x = g.cx + g.rx * Math.cos(th);
      const y = g.cy + g.ry * Math.sin(th);
      const depth = (y - (g.cy - g.ry)) / (2 * g.ry);
      return { x, y, s: 0.78 + 0.22 * depth, depth };
    }
    const handPos = (g, i) => {
      const p = seatPos(g, i);
      const s = seats[i];
      return { x: p.x, y: p.y - g.a * p.s * (2.95 + s.arms * 0.1), s: p.s };
    };

    /* ---------- 그리기 ---------- */
    function drawRoom(ctx, g) {
      const { w, h } = g;
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#120a2e');
      bg.addColorStop(0.5, '#1e0f3e');
      bg.addColorStop(1, '#0a0618');
      ctx.fillStyle = bg;
      ctx.fillRect(-w, -h, w * 3, h * 3);
      // 무대 뒤 LED 벽
      const wallY = g.cy - g.ry - g.a * 3.2;
      ctx.save();
      for (let i = 0; i < 26; i++) {
        for (let j = 0; j < 6; j++) {
          const x = (i + 0.5) * (w / 26);
          const y = wallY - (j + 1) * h * 0.045;
          if (y < 0) continue;
          const wave = 0.5 + 0.5 * Math.sin(t * 3 + i * 0.5 - j * 0.7);
          const red = heat > 0.6 ? heat : 0;
          ctx.fillStyle = `rgba(${Math.round(120 + red * 135)},${Math.round(80 - red * 60)},${Math.round(255 - red * 200)},${0.08 + wave * 0.12})`;
          ctx.beginPath();
          ctx.arc(x, y, 2.2, 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
      // 관중 실루엣
      for (const c of crowd) {
        const x = c.x * w;
        const y = wallY + (c.row ? h * 0.03 : 0) + Math.abs(Math.sin(t * (2 + heat * 4) + c.p)) * -4 * (0.4 + heat);
        const s = h * 0.03 * c.s;
        ctx.fillStyle = c.row ? '#0c0720' : '#150c30';
        ctx.beginPath();
        ctx.arc(x, y - s * 1.2, s * 0.6, 0, TAU);
        ctx.fill();
        rrect(ctx, x - s * 0.9, y - s * 0.6, s * 1.8, s * 2, s * 0.6);
        ctx.fill();
      }
      // 스포트라이트 빔
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const b of beams) {
        const sx = b.x * w + Math.sin(t * 0.6 + b.p) * w * 0.1;
        const ex = g.cx + Math.sin(t * 0.8 + b.p) * g.rx * 0.8;
        const ey = g.cy + Math.cos(t * 0.7 + b.p) * g.ry * 0.5;
        const grd = ctx.createLinearGradient(sx, 0, ex, ey);
        grd.addColorStop(0, `rgba(180,140,255,${0.16 * lights})`);
        grd.addColorStop(1, 'rgba(180,140,255,0)');
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.moveTo(sx - 8, -10);
        ctx.lineTo(sx + 8, -10);
        ctx.lineTo(ex + g.rx * 0.25, ey);
        ctx.lineTo(ex - g.rx * 0.25, ey);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    function drawArena(ctx, g) {
      const R = g.rx * 1.32, RY = g.ry * 1.42;
      // 받침 측면
      ctx.fillStyle = '#1a0f32';
      ctx.beginPath();
      ctx.ellipse(g.cx, g.cy + g.a * 0.7, R, RY, 0, 0, TAU);
      ctx.fill();
      const side = ctx.createLinearGradient(0, g.cy, 0, g.cy + RY + g.a * 0.7);
      side.addColorStop(0, '#2a1850');
      side.addColorStop(1, '#0e0820');
      ctx.fillStyle = side;
      ctx.fillRect(g.cx - R, g.cy, R * 2, 0);
      // 상판
      const fl = ctx.createRadialGradient(g.cx, g.cy - RY * 0.3, 0, g.cx, g.cy, R);
      fl.addColorStop(0, '#4a3a8a');
      fl.addColorStop(0.6, '#2e2260');
      fl.addColorStop(1, '#1a1240');
      ctx.fillStyle = fl;
      ctx.beginPath();
      ctx.ellipse(g.cx, g.cy, R, RY, 0, 0, TAU);
      ctx.fill();
      // 경고 줄무늬 링
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(g.cx, g.cy, R * 0.97, RY * 0.97, 0, 0, TAU);
      ctx.ellipse(g.cx, g.cy, R * 0.9, RY * 0.9, 0, 0, TAU, true);
      ctx.clip();
      for (let i = 0; i < 60; i++) {
        const a0 = (i / 60) * TAU + t * 0.1;
        ctx.fillStyle = i % 2 ? '#ffcf2e' : '#1a1020';
        ctx.beginPath();
        ctx.moveTo(g.cx, g.cy);
        ctx.lineTo(g.cx + Math.cos(a0) * R * 1.1, g.cy + Math.sin(a0) * RY * 1.1);
        ctx.lineTo(g.cx + Math.cos(a0 + TAU / 60) * R * 1.1, g.cy + Math.sin(a0 + TAU / 60) * RY * 1.1);
        ctx.fill();
      }
      ctx.restore();
      // 네온 테두리
      const pulse = 0.6 + 0.4 * Math.sin(t * (2 + heat * 10));
      const nc = heat > 0.55 ? `rgba(255,${Math.round(80 - heat * 60)},90,${0.9 * lights})` : `rgba(140,110,255,${0.9 * lights})`;
      ctx.save();
      ctx.strokeStyle = nc;
      ctx.lineWidth = 3;
      ctx.shadowColor = nc;
      ctx.shadowBlur = 18 + pulse * 16;
      ctx.beginPath();
      ctx.ellipse(g.cx, g.cy, R, RY, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
      // 중앙 로고
      ctx.save();
      ctx.globalAlpha = 0.16;
      ctx.translate(g.cx, g.cy);
      ctx.scale(1, RY / R);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, R * 0.32, 0, TAU);
      ctx.stroke();
      ctx.font = `900 ${R * 0.22}px system-ui, "Malgun Gothic", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff';
      ctx.fillText('BOMB', 0, 0);
      ctx.restore();
    }

    function drawAvatar(ctx, g, s) {
      const p = seatPos(g, s.i);
      const a = g.a * p.s;
      const shx = s.tremble ? (rnd() - 0.5) * s.tremble * a * 0.25 : 0;
      const x = p.x + shx + s.lean * a * 0.8;
      const y = p.y;
      const sq = s.sq;
      // 바닥 조명 (들고 있는 사람)
      if (s.hold || s.win > 0) {
        const lg = ctx.createRadialGradient(x, y, 0, x, y, a * 2.6);
        const c = s.win > 0 ? '255,210,90' : '255,90,70';
        lg.addColorStop(0, `rgba(${c},${0.55 * (s.win || 0.8)})`);
        lg.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.ellipse(x, y, a * 2.6, a * 1.1, 0, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(0,0,0,.45)';
      ctx.beginPath();
      ctx.ellipse(x, y, a * 0.95, a * 0.32, 0, 0, TAU);
      ctx.fill();
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(s.lean * 0.35);
      ctx.scale(1 + sq * 0.5, 1 - sq);
      const bodyH = a * 2.3;
      const c = s.color;
      // 팔
      const armUp = s.arms;
      for (const sd of [-1, 1]) {
        ctx.save();
        ctx.translate(sd * a * 0.82, -bodyH * 0.5);
        ctx.rotate(sd * lerp(0.5, 2.7, armUp) * -1 + (s.tremble ? Math.sin(t * 40 + sd) * 0.15 : 0));
        ctx.fillStyle = shade(c, -0.15);
        rrect(ctx, -a * 0.17, 0, a * 0.34, a * 0.85, a * 0.17);
        ctx.fill();
        ctx.fillStyle = shade(c, 0.35);
        ctx.beginPath();
        ctx.arc(0, a * 0.88, a * 0.2, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      // 몸
      const bg = ctx.createRadialGradient(-a * 0.35, -bodyH * 0.75, a * 0.1, 0, -bodyH * 0.45, a * 1.4);
      bg.addColorStop(0, shade(c, 0.55));
      bg.addColorStop(0.5, c);
      bg.addColorStop(1, shade(c, -0.45));
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(-a, -a * 0.2);
      ctx.bezierCurveTo(-a * 1.08, -bodyH * 0.8, -a * 0.6, -bodyH * 1.02, 0, -bodyH * 1.02);
      ctx.bezierCurveTo(a * 0.6, -bodyH * 1.02, a * 1.08, -bodyH * 0.8, a, -a * 0.2);
      ctx.quadraticCurveTo(a, a * 0.05, 0, a * 0.05);
      ctx.quadraticCurveTo(-a, a * 0.05, -a, -a * 0.2);
      ctx.fill();
      // 하이라이트
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.beginPath();
      ctx.ellipse(-a * 0.42, -bodyH * 0.82, a * 0.22, a * 0.12, -0.6, 0, TAU);
      ctx.fill();
      // 그을음
      if (s.soot > 0) {
        ctx.globalAlpha = s.soot * 0.85;
        const sg = ctx.createRadialGradient(0, -bodyH * 0.6, 0, 0, -bodyH * 0.5, a * 1.4);
        sg.addColorStop(0, '#2a2420');
        sg.addColorStop(1, '#0a0806');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.moveTo(-a, -a * 0.2);
        ctx.bezierCurveTo(-a * 1.08, -bodyH * 0.8, -a * 0.6, -bodyH * 1.02, 0, -bodyH * 1.02);
        ctx.bezierCurveTo(a * 0.6, -bodyH * 1.02, a * 1.08, -bodyH * 0.8, a, -a * 0.2);
        ctx.quadraticCurveTo(a, a * 0.05, 0, a * 0.05);
        ctx.quadraticCurveTo(-a, a * 0.05, -a, -a * 0.2);
        ctx.fill();
        ctx.globalAlpha = 1;
        // 폭탄 머리
        if (s.soot > 0.7) {
          ctx.strokeStyle = '#1a1410';
          ctx.lineWidth = a * 0.09;
          ctx.lineCap = 'round';
          for (let k = 0; k < 9; k++) {
            const ax = -a * 0.6 + k * a * 0.15;
            const len = a * (0.35 + ((k * 7) % 4) * 0.08);
            ctx.beginPath();
            ctx.moveTo(ax, -bodyH * 0.98);
            ctx.lineTo(ax + (k - 4) * a * 0.08 + Math.sin(t * 6 + k) * a * 0.03, -bodyH * 0.98 - len);
            ctx.stroke();
          }
          ctx.lineCap = 'butt';
        }
      }
      // 눈
      const ey = -bodyH * 0.66;
      const scared = s.scared;
      const blink = ((t + s.blinkOff) % 4) < 0.12 && scared < 0.5;
      for (const sd of [-1, 1]) {
        const ex = sd * a * 0.36;
        if (s.soot > 0.7) {
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.arc(ex, ey, a * 0.2, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#111';
          ctx.beginPath();
          ctx.arc(ex + Math.sin(t * 3) * a * 0.04, ey, a * 0.06, 0, TAU);
          ctx.fill();
          continue;
        }
        if (blink) {
          ctx.strokeStyle = '#1a1030';
          ctx.lineWidth = a * 0.08;
          ctx.beginPath();
          ctx.moveTo(ex - a * 0.16, ey);
          ctx.lineTo(ex + a * 0.16, ey);
          ctx.stroke();
          continue;
        }
        const er = a * (0.21 + scared * 0.07);
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.ellipse(ex, ey, er, er * 1.15, 0, 0, TAU);
        ctx.fill();
        const pr = a * (0.12 - scared * 0.05);
        ctx.fillStyle = '#1a1030';
        ctx.beginPath();
        ctx.arc(ex + s.look.x * a * 0.08, ey + s.look.y * a * 0.08, pr, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(ex + s.look.x * a * 0.08 - pr * 0.35, ey + s.look.y * a * 0.08 - pr * 0.4, pr * 0.38, 0, TAU);
        ctx.fill();
        if (scared > 0.3) {
          ctx.strokeStyle = '#1a1030';
          ctx.lineWidth = a * 0.07;
          ctx.beginPath();
          ctx.moveTo(ex - sd * a * 0.2, ey - er * 1.5 - a * 0.05);
          ctx.lineTo(ex + sd * a * 0.12, ey - er * 1.35);
          ctx.stroke();
        }
      }
      // 볼
      ctx.fillStyle = 'rgba(255,110,140,.45)';
      ctx.beginPath();
      ctx.ellipse(-a * 0.62, ey + a * 0.32, a * 0.14, a * 0.08, 0, 0, TAU);
      ctx.ellipse(a * 0.62, ey + a * 0.32, a * 0.14, a * 0.08, 0, 0, TAU);
      ctx.fill();
      // 입
      const my = ey + a * 0.48;
      ctx.fillStyle = '#3a0a1a';
      ctx.strokeStyle = '#3a0a1a';
      ctx.lineWidth = a * 0.07;
      ctx.lineCap = 'round';
      if (s.soot > 0.7) {
        ctx.beginPath();
        ctx.ellipse(0, my, a * 0.12, a * 0.1, 0, 0, TAU);
        ctx.fill();
      } else if (scared > 0.6) {
        ctx.beginPath();
        for (let k = 0; k <= 6; k++) {
          const xx = -a * 0.22 + k * a * 0.073;
          const yy = my + (k % 2 ? -1 : 1) * a * 0.05;
          if (k === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
        }
        ctx.stroke();
      } else if (scared > 0.25) {
        ctx.beginPath();
        ctx.ellipse(0, my, a * 0.1, a * 0.13, 0, 0, TAU);
        ctx.fill();
      } else if (s.win > 0) {
        ctx.beginPath();
        ctx.arc(0, my - a * 0.04, a * 0.16, 0.1, Math.PI - 0.1);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, my - a * 0.08, a * 0.14, 0.4, Math.PI - 0.4);
        ctx.stroke();
      }
      ctx.lineCap = 'butt';
      // 땀
      if (scared > 0.5 && s.soot < 0.5) {
        ctx.fillStyle = '#9fe0ff';
        const sy = ey - a * 0.3 + ((t * 2 + s.i) % 1) * a * 0.7;
        ctx.beginPath();
        ctx.moveTo(a * 0.78, sy - a * 0.18);
        ctx.quadraticCurveTo(a * 0.92, sy, a * 0.78, sy + a * 0.08);
        ctx.quadraticCurveTo(a * 0.64, sy, a * 0.78, sy - a * 0.18);
        ctx.fill();
      }
      ctx.restore();
      // 이름표
      const fs = clamp(a * 0.55, 10, 15);
      ctx.font = `800 ${fs}px system-ui, "Malgun Gothic", sans-serif`;
      const label = fitText(ctx, s.label, Math.max(46, a * 3.4));
      const tw = ctx.measureText(label).width + 14;
      const ty = y + a * 0.62 + (s.pop > 0 ? -Math.sin(s.pop * Math.PI) * 6 : 0);
      ctx.save();
      ctx.fillStyle = s.win > 0 ? 'rgba(80,50,0,.85)' : 'rgba(12,8,30,.78)';
      rrect(ctx, x - tw / 2, ty - fs * 0.75, tw, fs * 1.5, fs * 0.75);
      ctx.fill();
      ctx.strokeStyle = s.win > 0 ? '#ffd34d' : s.hold ? '#ff5a5a' : shade(c, 0.1);
      ctx.lineWidth = s.hold || s.win > 0 ? 2.5 : 1.5;
      if (s.hold || s.win > 0) { ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 12; }
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x, ty + 1);
      ctx.restore();
    }

    function drawBombAt(ctx, g, b, fake = false) {
      const br = g.a * 0.95 * (b.s || 1) * b.scale * (1 + b.swell * 0.6);
      const x = b.x, y = b.y - b.z;
      // 바닥 그림자
      if (b.shadowY != null) {
        const k = clamp(1 - b.z / (g.h * 0.5), 0.2, 1);
        ctx.fillStyle = `rgba(0,0,0,${0.4 * k})`;
        ctx.beginPath();
        ctx.ellipse(b.x, b.shadowY, br * 1.1 * k, br * 0.35 * k, 0, 0, TAU);
        ctx.fill();
      }
      ctx.save();
      ctx.translate(x, y);
      // 붉은 맥동
      const pr = (b.pulse || 0) * (0.4 + heat) + b.swell;
      if (pr > 0.02 && !fake) {
        ctx.globalCompositeOperation = 'lighter';
        const rg = ctx.createRadialGradient(0, 0, br * 0.6, 0, 0, br * (2.2 + pr));
        rg.addColorStop(0, `rgba(255,60,40,${0.55 * Math.min(1, pr)})`);
        rg.addColorStop(1, 'rgba(255,40,20,0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(0, 0, br * (2.2 + pr), 0, TAU);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.rotate(b.rot);
      // 몸통
      const sg = ctx.createRadialGradient(-br * 0.35, -br * 0.4, br * 0.1, 0, 0, br);
      if (fake) {
        sg.addColorStop(0, '#9a8aff');
        sg.addColorStop(1, '#2a1a6a');
      } else {
        const r = Math.round(30 + ((b.pulse || 0) * heat + b.swell) * 120);
        sg.addColorStop(0, `rgb(${90 + r},${96},${130})`);
        sg.addColorStop(0.45, `rgb(${30 + r},28,48)`);
        sg.addColorStop(1, '#05040a');
      }
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(0, 0, br, 0, TAU);
      ctx.fill();
      // 림 라이트
      ctx.strokeStyle = 'rgba(140,170,255,.45)';
      ctx.lineWidth = br * 0.08;
      ctx.beginPath();
      ctx.arc(0, 0, br * 0.94, 0.2, 1.6);
      ctx.stroke();
      // 하이라이트
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.beginPath();
      ctx.ellipse(-br * 0.38, -br * 0.45, br * 0.22, br * 0.13, -0.7, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.beginPath();
      ctx.arc(-br * 0.12, -br * 0.62, br * 0.06, 0, TAU);
      ctx.fill();
      // 해골 표시
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#e8e4f0';
      ctx.beginPath();
      ctx.arc(br * 0.1, br * 0.08, br * 0.24, 0, TAU);
      ctx.fill();
      ctx.fillRect(br * -0.02, br * 0.24, br * 0.24, br * 0.12);
      ctx.fillStyle = '#05040a';
      ctx.beginPath();
      ctx.arc(br * 0.02, br * 0.06, br * 0.065, 0, TAU);
      ctx.arc(br * 0.18, br * 0.06, br * 0.065, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      // 꼭지
      const cg = ctx.createLinearGradient(-br * 0.3, 0, br * 0.3, 0);
      cg.addColorStop(0, '#5a5e6a');
      cg.addColorStop(0.4, '#e0e4ee');
      cg.addColorStop(1, '#3a3c46');
      ctx.fillStyle = cg;
      rrect(ctx, -br * 0.28, -br * 1.12, br * 0.56, br * 0.32, br * 0.06);
      ctx.fill();
      // 도화선
      const fl = b.fuse;
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const u = (i / 12) * fl;
        pts.push({ x: Math.sin(u * 3.2) * br * 0.55 + u * br * 0.4, y: -br * 1.12 - u * br * 1.1 + Math.sin(u * 5 + 1) * br * 0.08 });
      }
      ctx.strokeStyle = '#c8a878';
      ctx.lineWidth = br * 0.13;
      ctx.lineCap = 'round';
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
      ctx.strokeStyle = 'rgba(90,60,30,.6)';
      ctx.lineWidth = br * 0.04;
      ctx.setLineDash([br * 0.06, br * 0.08]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineCap = 'butt';
      const tip = pts[pts.length - 1];
      ctx.restore();
      // 불꽃 (회전 반영해서 월드 좌표)
      const cr = Math.cos(b.rot), sr = Math.sin(b.rot);
      const wx = x + tip.x * cr - tip.y * sr;
      const wy = y + tip.x * sr + tip.y * cr;
      if (b.lit) {
        const fr = br * (0.55 + 0.2 * Math.sin(t * 40));
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const fg = ctx.createRadialGradient(wx, wy, 0, wx, wy, fr * 2.4);
        fg.addColorStop(0, 'rgba(255,255,220,1)');
        fg.addColorStop(0.25, 'rgba(255,200,80,.9)');
        fg.addColorStop(1, 'rgba(255,80,20,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(wx, wy, fr * 2.4, 0, TAU);
        ctx.fill();
        ctx.restore();
        if (rnd() < 0.9) {
          for (let k = 0; k < 2; k++) {
            const a = rnd() * TAU;
            const sp = rr(60, 200);
            fxTop.emit({ x: wx, y: wy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, g: 300, kind: 'spark', size: rr(1.5, 3), life: rr(0.2, 0.45), color: rnd() < 0.5 ? '#ffe38a' : '#ffffff' });
          }
        }
      }
      if (steam > 0 && rnd() < 0.5) fxTop.emit({ x: wx, y: wy, vx: rr(-20, 20), vy: -rr(40, 90), g: -20, kind: 'glow', size: br * 0.5, grow: br, life: 0.9, color: 'rgba(230,240,255,.45)' });
      return { wx, wy };
    }

    function drawBucket(ctx, g) {
      if (!bucket) return;
      const { x, y, rot } = bucket;
      const s = g.a * 0.9;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      const bg = ctx.createLinearGradient(-s, 0, s, 0);
      bg.addColorStop(0, '#5a7aa8');
      bg.addColorStop(0.4, '#cfe4ff');
      bg.addColorStop(1, '#3a5a88');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(-s, -s * 0.8);
      ctx.lineTo(s, -s * 0.8);
      ctx.lineTo(s * 0.75, s * 0.8);
      ctx.lineTo(-s * 0.75, s * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#7ad0ff';
      ctx.beginPath();
      ctx.ellipse(0, -s * 0.8, s, s * 0.25, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.7)';
      ctx.fillRect(-s * 0.5, -s * 0.85, s * 0.3, s * 0.08);
      ctx.strokeStyle = '#2a3a58';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -s * 0.8, s * 1.05, Math.PI, TAU);
      ctx.stroke();
      ctx.restore();
    }

    /* ---------- 루프 ---------- */
    loop(rt, (rawDt) => {
      const dt = rawDt * (slow > 0 ? 0.3 : 1);
      t += dt;
      const ctx = view.ctx;
      const g = geo();
      if (!cam.init) { cam.x = cam.tx = g.w / 2; cam.y = cam.ty = g.h / 2; cam.init = true; }
      fx.update(dt);
      fxTop.update(dt);
      shake *= Math.exp(-rawDt * 7);
      flash = Math.max(0, flash - rawDt * 2.5);
      const kc = 1 - Math.exp(-rawDt * 5);
      cam.z += (cam.tz - cam.z) * kc;
      cam.x += (cam.tx - cam.x) * kc;
      cam.y += (cam.ty - cam.y) * kc;
      for (const s of seats) {
        s.sqv += (-s.sq * 300 - s.sqv * 14) * dt;
        s.sq += s.sqv * dt;
        s.sq = clamp(s.sq, -0.35, 0.35);
        s.lean += (s.leanT - s.lean) * (1 - Math.exp(-dt * 8));
        s.pop = Math.max(0, s.pop - dt * 2);
        // 폭탄 쪽 바라보기
        if (bomb.vis) {
          const p = seatPos(g, s.i);
          const dx = bomb.x - p.x, dy = bomb.y - bomb.z - (p.y - g.a * 2);
          const d = Math.hypot(dx, dy) || 1;
          s.look.x = dx / d; s.look.y = dy / d;
        }
        const targetScared = s.hold ? 0.55 + heat * 0.45 : heat * 0.35;
        if (s.soot < 0.5) s.scared += (targetScared - s.scared) * (1 - Math.exp(-dt * 4));
      }
      bomb.pulse = Math.max(0, bomb.pulse - dt * 4);
      // 째깍 소리
      if (tickOn) {
        tickAcc += dt;
        const iv = lerp(0.72, 0.12, heat);
        if (tickAcc >= iv) {
          tickAcc = 0;
          tickN++;
          beep(tickN % 2 ? 1250 : 950, 0.03, 0.05 + heat * 0.05);
          tick(0.12);
          bomb.pulse = 1;
          if (bomb.held >= 0) seats[bomb.held].sqv += 0.6 + heat;
        }
        heartAcc += dt;
        if (heat > 0.35 && heartAcc >= lerp(1.1, 0.5, heat)) { heartAcc = 0; heartbeat(0.08 + heat * 0.14); }
      }

      ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      ctx.save();
      ctx.translate(g.w / 2 + (rnd() - 0.5) * shake, g.h / 2 + (rnd() - 0.5) * shake);
      ctx.scale(cam.z, cam.z);
      ctx.translate(-cam.x, -cam.y);
      drawRoom(ctx, g);
      drawArena(ctx, g);
      fx.draw(ctx);
      // 깊이순: 뒤쪽 자리 → 앞쪽 자리. 폭탄은 들고 있는 사람 다음 / 날아가면 맨 위
      const order = seats.slice().sort((a, b) => seatPos(g, a.i).y - seatPos(g, b.i).y);
      let bombDrawn = false;
      for (const s of order) {
        drawAvatar(ctx, g, s);
        if (bomb.vis && bomb.held === s.i) { drawBombAt(ctx, g, bomb); bombDrawn = true; }
      }
      if (fakeBomb) drawBombAt(ctx, g, fakeBomb, fakeBomb.revealed);
      if (bomb.vis && !bombDrawn) drawBombAt(ctx, g, bomb);
      drawBucket(ctx, g);
      fxTop.draw(ctx);
      ctx.restore();

      // 정전
      if (lights < 1) {
        ctx.fillStyle = `rgba(2,0,8,${(1 - lights) * 0.92})`;
        ctx.fillRect(0, 0, g.w, g.h);
        if (bomb.vis && bomb.lit) {
          // 불꽃 주변만 밝게
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const sp = toScreen(g, bomb.x, bomb.y - bomb.z - g.a * 1.6);
          const lg = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, g.a * 3);
          lg.addColorStop(0, `rgba(255,180,90,${0.5 * (1 - lights)})`);
          lg.addColorStop(1, 'rgba(255,120,40,0)');
          ctx.fillStyle = lg;
          ctx.fillRect(0, 0, g.w, g.h);
          ctx.restore();
          ctx.save();
          ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
          ctx.translate(g.w / 2, g.h / 2);
          ctx.scale(cam.z, cam.z);
          ctx.translate(-cam.x, -cam.y);
          ctx.globalAlpha = 1 - lights;
          fxTop.draw(ctx);
          ctx.restore();
        }
      }
      // 슬로모션 흑백 느낌
      if (gray > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'saturation';
        ctx.fillStyle = `rgba(128,128,128,${gray * 0.85})`;
        ctx.fillRect(0, 0, g.w, g.h);
        ctx.restore();
        ctx.strokeStyle = `rgba(255,255,255,${gray * 0.25})`;
        ctx.lineWidth = 1;
        for (let i = 0; i < 10; i++) {
          const yy = ((i * 0.1 + t * 0.05) % 1) * g.h;
          ctx.beginPath();
          ctx.moveTo(0, yy);
          ctx.lineTo(g.w, yy);
          ctx.stroke();
        }
      }
      if (flash > 0) {
        ctx.fillStyle = `rgba(255,250,235,${Math.min(1, flash)})`;
        ctx.fillRect(0, 0, g.w, g.h);
      }
      // 심장박동 비네트
      const beat = Math.max(0, Math.sin(t * TAU * lerp(0.9, 2.2, heat))) ** 6;
      const va = 0.28 + heat * 0.35 + beat * heat * 0.3;
      const vg = ctx.createRadialGradient(g.w / 2, g.h / 2, Math.min(g.w, g.h) * (0.38 - heat * 0.1), g.w / 2, g.h / 2, Math.max(g.w, g.h) * 0.72);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, `rgba(${Math.round(20 + heat * 180)},0,${Math.round(30 - heat * 20)},${va})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, g.w, g.h);
    });

    function toScreen(g, x, y) {
      return { x: (x - cam.x) * cam.z + g.w / 2, y: (y - cam.y) * cam.z + g.h / 2 };
    }

    /* ---------- 동작 ---------- */
    const setHeat = (v) => { heat = v; hud.setTension(v); };
    function emojiPop(e, x, y, size = 26) {
      fxTop.emit({ x, y, vy: -70, g: 0, drag: 0.95, life: 1.1, size, kind: 'emoji', text: e });
    }
    function holdAt(i) {
      const g = geo();
      for (const s of seats) { s.hold = false; s.arms = 0; s.tremble = 0; }
      const s = seats[i];
      s.hold = true;
      s.arms = 1;
      s.tremble = 0.3 + heat * 0.7;
      const hp = handPos(g, i);
      bomb.held = i;
      bomb.x = hp.x; bomb.y = hp.y; bomb.z = 0; bomb.s = hp.s; bomb.shadowY = null;
    }
    function release() {
      if (bomb.held >= 0) {
        const s = seats[bomb.held];
        s.hold = false; s.arms = 0; s.tremble = 0;
      }
      bomb.held = -1;
    }
    function catchFx(i) {
      const s = seats[i];
      s.sqv += 5;
      s.pop = 1;
      thud(0.25);
      const g = geo();
      const hp = handPos(g, i);
      fx.ring(hp.x, hp.y, 'rgba(255,220,180,.8)', 4, 120, 0.3, 2);
    }

    /** 자리 a → b 로 포물선 패스 */
    async function toss(from, to, { dur = rr(560, 720), height = 1, spins = 1.5, target = bomb } = {}) {
      const g = geo();
      const p0 = handPos(g, from);
      const p1 = handPos(g, to);
      if (target === bomb) release();
      seats[from].sqv -= 3;
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const H = (dist * 0.45 + g.a * 2.2) * height;
      const r0 = target.rot;
      tick(0.2);
      target.shadowY = null;
      await rt.tween(dur, (k) => {
        target.x = lerp(p0.x, p1.x, k);
        target.y = lerp(p0.y, p1.y, k);
        target.z = Math.sin(k * Math.PI) * H;
        target.s = lerp(p0.s, p1.s, k) * (1 + Math.sin(k * Math.PI) * 0.25);
        target.rot = r0 + k * TAU * spins;
        target.shadowY = lerp(seatPos(g, from).y, seatPos(g, to).y, k) - g.a * 0.2;
      });
      target.rot = 0;
      target.z = 0;
      target.shadowY = null;
    }

    async function holdShake(ms, amp = 1) {
      const s = seats[bomb.held];
      if (!s) return;
      s.tremble = (0.3 + heat * 0.9) * amp;
      await rt.sleep(ms);
    }

    /* ---------- 이벤트 ---------- */
    async function tossEvent(ev, from, to, others) {
      const g = geo();
      ui.say(ev.emoji, ev.text);
      ui.log(ev.emoji, ev.text);
      if (ev.id === 'drop') {
        // 가운데 바닥으로 떨어져 튕기고 굴러감
        const p0 = handPos(g, from);
        const p1 = handPos(g, to);
        const mid = { x: lerp(p0.x, p1.x, 0.5) + rr(-1, 1) * g.a, y: lerp(seatPos(g, from).y, seatPos(g, to).y, 0.5) - g.a * 0.4 };
        release();
        seats[from].sqv -= 3;
        const r0 = bomb.rot;
        await rt.tween(520, (k) => {
          bomb.x = lerp(p0.x, mid.x, k);
          bomb.y = lerp(p0.y, mid.y, ease.inQuad(k));
          bomb.z = Math.sin(k * Math.PI) * g.a * 1.2;
          bomb.rot = r0 + k * 4;
          bomb.shadowY = mid.y + g.a * 0.3;
        });
        thud(0.6);
        shake = 10;
        bomb.pulse = 1;
        fx.burst(mid.x, mid.y + g.a * 0.3, { count: 16, speed: 160, colors: ['rgba(200,190,230,.6)'], kind: 'glow', size: 10, g: -10, life: 0.6 });
        for (const s of seats) { s.leanT = Math.sign(seatPos(g, s.i).x - mid.x) * 0.5; s.scared = 1; }
        ui.say('😱', '모두 얼음! …안 터졌다?');
        // 튕김
        for (const hgt of [0.7, 0.3]) {
          await rt.tween(260, (k) => { bomb.z = Math.sin(k * Math.PI) * g.a * hgt; bomb.rot += 0.08; });
          tick(0.3);
        }
        await rt.sleep(500);
        // 받는 사람 쪽으로 굴러감
        const sp = seatPos(g, to);
        const fx0 = bomb.x, fy0 = bomb.y;
        await rt.tween(700, (k) => {
          bomb.x = lerp(fx0, sp.x, ease.outCubic(k));
          bomb.y = lerp(fy0, sp.y - g.a * 0.2, ease.outCubic(k));
          bomb.rot += 0.18 * (1 - k);
          bomb.shadowY = bomb.y + g.a * 0.3;
        });
        for (const s of seats) s.leanT = 0;
        seats[to].sq = 0.3;
        await rt.sleep(250);
        const hp = handPos(g, to);
        const x1 = bomb.x, y1 = bomb.y;
        await rt.tween(320, (k) => { bomb.x = lerp(x1, hp.x, k); bomb.y = lerp(y1, hp.y, ease.outQuad(k)); }, ease.outCubic);
        bomb.shadowY = null;
        bomb.rot = 0;
        return true;
      }
      if (ev.id === 'twin') {
        const decoy = others.length ? others[Math.floor(rnd() * others.length)] : null;
        if (decoy == null) return false;
        const hp = handPos(g, from);
        fakeBomb = { x: hp.x, y: hp.y, z: 0, rot: 0, s: hp.s, scale: 1, fuse: bomb.fuse, lit: true, pulse: 0, swell: 0, shadowY: null, revealed: false };
        fx.burst(hp.x, hp.y, { count: 20, speed: 160, colors: ['#ffffff', '#c7c2ff'], kind: 'star', size: 3, g: 0, life: 0.6 });
        beep(880, 0.06, 0.08); beep(1320, 0.08, 0.06);
        await rt.sleep(500);
        await Promise.all([toss(from, to), toss(from, decoy, { target: fakeBomb, dur: 680 })]);
        catchFx(to);
        holdAt(to);
        catchFx(decoy);
        seats[decoy].arms = 1;
        seats[decoy].scared = 1;
        const dp = handPos(g, decoy);
        fakeBomb.x = dp.x; fakeBomb.y = dp.y;
        ui.say('👯', '어느 쪽이 진짜…?');
        await rt.sleep(700);
        fakeBomb.revealed = true;
        await rt.sleep(150);
        tick(0.5);
        beep(660, 0.1, 0.1);
        fx.burst(dp.x, dp.y, { count: 50, speed: 300, colors: NEON, kind: 'confetti', size: 4, g: 500, life: 1.3 });
        emojiPop('🎉', dp.x, dp.y - g.a, 30);
        fakeBomb = null;
        seats[decoy].arms = 0;
        ui.say('🎉', `${seats[decoy].label} 쪽은 가짜였다! 진짜는 ${seats[to].label}에게!`);
        await rt.sleep(500);
        return true;
      }
      if (ev.id === 'slowmo') {
        slow = 1;
        gray = 0;
        rt.tween(300, (k) => { gray = k; }).catch(() => {});
        cam.tz = 1.25;
        const p1 = handPos(g, to);
        cam.tx = lerp(g.w / 2, p1.x, 0.5); cam.ty = lerp(g.h / 2, p1.y, 0.5);
        heartbeat(0.3);
        const hb = setInterval(() => heartbeat(0.25), 700 / rt.speed);
        rt.onCleanup(() => clearInterval(hb));
        try {
          await toss(from, to, { dur: 2600, height: 1.3, spins: 1.2 });
        } finally { clearInterval(hb); }
        slow = 0;
        await rt.tween(300, (k) => { gray = 1 - k; });
        gray = 0;
        cam.tz = 1; cam.tx = g.w / 2; cam.ty = g.h / 2;
        return false;
      }
      return false;
    }

    async function holdEvent(ev, i) {
      const g = geo();
      const s = seats[i];
      ui.say(ev.emoji, ev.id === 'hot' ? `${s.label}: 앗 뜨거! 받자마자 바로 던진다!` : ev.text);
      ui.log(ev.emoji, `${s.label}: ${ev.text}`);
      const hp = handPos(g, i);
      switch (ev.id) {
        case 'hot': {
          for (let k = 0; k < 4; k++) { s.sqv += 4; bomb.z = g.a * 0.6; await rt.sleep(70); bomb.z = 0; await rt.sleep(70); }
          emojiPop('🔥', hp.x, hp.y - g.a, 28);
          fx.burst(hp.x, hp.y, { count: 10, speed: 80, colors: ['rgba(255,255,255,.5)'], kind: 'glow', size: 8, g: -60, life: 0.7 });
          return 'fast';
        }
        case 'fakeboom': {
          await holdShake(400, 1.6);
          flash = 0.55;
          shake = 14;
          boom(0.35);
          fx.burst(hp.x, hp.y, { count: 30, speed: 180, colors: ['rgba(120,120,130,.8)', 'rgba(80,80,90,.8)'], kind: 'glow', size: 22, g: -50, life: 1.5 });
          for (const o of seats) { o.leanT = Math.sign(seatPos(g, o.i).x - hp.x) * 0.6; o.scared = 1; o.sqv += 3; }
          s.soot = 0.45;
          await rt.sleep(1000);
          for (const o of seats) o.leanT = 0;
          ui.say('💨', '콜록… 연기만 났다! 폭탄은 아직 살아 있다');
          emojiPop('😮‍💨', hp.x, hp.y - g.a, 30);
          await rt.tween(700, (k) => { s.soot = 0.45 * (1 - k); });
          s.soot = 0;
          return null;
        }
        case 'refuse': {
          beep(784, 0.1, 0.08); setTimeout(() => beep(1046, 0.15, 0.08), 100);
          const f0 = bomb.fuse;
          const f1 = Math.min(1, f0 + 0.3);
          fx.burst(hp.x, hp.y - g.a, { count: 22, speed: 140, colors: ['#bfffd8', '#ffffff', '#7dffb0'], kind: 'star', size: 4, g: 0, life: 0.9 });
          await rt.tween(900, (k) => { bomb.fuse = lerp(f0, f1, ease.outBack(k)); });
          setHeat(Math.max(0.05, heat - 0.12));
          return null;
        }
        case 'icewater': {
          bucket = { x: hp.x - g.a * 0.6, y: -g.a * 2, rot: 0 };
          const by = hp.y - g.a * 2.4;
          await rt.tween(500, (k) => { bucket.y = lerp(-g.a * 2, by, ease.outBack(k)); });
          await rt.tween(260, (k) => { bucket.rot = k * 2.1; });
          splash(0.6);
          for (let k = 0; k < 60; k++) fxTop.emit({ x: hp.x + rr(-g.a, g.a) * 0.6, y: by + g.a * 0.3, vx: rr(-60, 60), vy: rr(40, 240), g: 900, size: rr(2, 4.5), life: 0.8, color: rnd() < 0.5 ? 'rgba(160,220,255,.95)' : 'rgba(230,250,255,.95)', kind: 'dot' });
          s.sqv += 5;
          s.scared = 1;
          bomb.lit = false;
          tickOn = false;
          steam = 1;
          ui.say('🧊', '치이이익… 불이 꺼졌다?!');
          await rt.tween(400, (k) => { bucket.y = lerp(by, -g.a * 3, k); });
          bucket = null;
          await rt.sleep(1100);
          steam = 0;
          ui.say('🔥', '…다시 치익! 불이 살아났다!');
          bomb.lit = true;
          tickOn = true;
          fx.burst(hp.x, hp.y - g.a, { count: 20, speed: 200, colors: ['#ffe38a', '#ff8a3d'], kind: 'spark', life: 0.5 });
          splash(0.2);
          await rt.sleep(300);
          return null;
        }
        case 'blackout': {
          thud(0.3);
          await rt.tween(250, (k) => { lights = 1 - k; });
          beep(220, 0.2, 0.06);
          await rt.sleep(1500);
          await rt.tween(120, (k) => { lights = k * 0.6; });
          await rt.tween(120, (k) => { lights = 0.6 * (1 - k); });
          await rt.tween(220, (k) => { lights = k; });
          lights = 1;
          ui.say('💡', '불이 들어왔다! 폭탄은 여전히 째깍째깍…');
          return null;
        }
        case 'juggle': {
          for (let k = 0; k < 3; k++) {
            await rt.tween(330, (q) => { bomb.z = Math.sin(q * Math.PI) * g.a * 2; bomb.rot = q * TAU * 0.5 * (k % 2 ? -1 : 1); });
            s.sqv += 3;
            tick(0.25);
          }
          bomb.rot = 0;
          emojiPop('😵', hp.x, hp.y - g.a * 1.5, 26);
          return null;
        }
        case 'spin': {
          await rt.tween(1400, (q) => { bomb.rot = ease.outCubic(q) * TAU * 6; bomb.z = Math.sin(q * Math.PI) * g.a * 0.6; });
          bomb.rot = 0;
          emojiPop('🌀', hp.x, hp.y - g.a * 1.5, 26);
          return null;
        }
        default:
          return null;
      }
    }

    async function nearMiss(i) {
      const g = geo();
      const s = seats[i];
      ui.say('😱', `${s.label}의 손에서 폭탄이 부들부들…!`);
      cam.tz = 1.2;
      const hp = handPos(g, i);
      cam.tx = lerp(g.w / 2, hp.x, 0.5); cam.ty = lerp(g.h / 2, hp.y, 0.5);
      const h0 = heat;
      heat = Math.min(1, h0 + 0.25);
      await rt.tween(900, (k) => { bomb.swell = Math.sin(k * Math.PI) * 0.35; s.tremble = 1.4; });
      heat = h0;
      bomb.swell = 0;
      cam.tz = 1; cam.tx = g.w / 2; cam.ty = g.h / 2;
      ui.say('😮‍💨', '…휴! 아직이다! 빨리 넘겨!');
    }

    async function explode(i) {
      const g = geo();
      const s = seats[i];
      const hp = handPos(g, i);
      ui.say('💣', `${s.label}의 손에서… 째깍째깍째깍!!!`);
      cam.tz = 1.35; cam.tx = lerp(g.w / 2, hp.x, 0.6); cam.ty = lerp(g.h / 2, hp.y, 0.6);
      for (const o of seats) if (o !== s) o.leanT = Math.sign(seatPos(g, o.i).x - hp.x || 1) * 0.55;
      setHeat(1);
      await rt.tween(1800, (k) => { bomb.swell = k * k; s.tremble = 1 + k * 1.5; bomb.fuse = Math.max(0.02, bomb.fuse * (1 - k * 0.05)); });
      tickOn = false;
      await rt.sleep(220);
      // 쾅!
      boom(1);
      thud(0.9);
      setTimeout(() => boom(0.6), 140);
      flash = 1.2;
      shake = 34;
      bomb.vis = false;
      const bx = hp.x, by = hp.y;
      fx.ring(bx, by, 'rgba(255,240,200,1)', 10, 900, 0.7, 8);
      fx.ring(bx, by, 'rgba(255,150,60,.9)', 10, 600, 0.9, 5);
      fxTop.burst(bx, by, { count: 40, speed: 260, colors: ['rgba(255,240,180,.95)', 'rgba(255,170,60,.9)', 'rgba(255,90,30,.85)'], kind: 'glow', size: g.a * 1.6, g: -60, life: 1.0 });
      fxTop.burst(bx, by, { count: 70, speed: 620, colors: ['#ffe38a', '#ffffff', '#ff8a3d', '#ff4d4d'], kind: 'spark', size: 4, g: 400, life: 1.1 });
      fx.burst(bx, by, { count: 30, speed: 120, colors: ['rgba(60,55,70,.85)', 'rgba(90,85,100,.8)'], kind: 'glow', size: g.a * 1.4, g: -70, life: 2.6 });
      fxTop.burst(bx, by, { count: 90, speed: 560, colors: NEON, kind: 'confetti', size: 5, g: 500, life: 2.4, angle: -Math.PI / 2, spread: Math.PI * 1.2 });
      release();
      s.soot = 1;
      s.scared = 0;
      s.sqv += 9;
      for (const o of seats) if (o !== s) { o.leanT = Math.sign(seatPos(g, o.i).x - hp.x || 1) * 1; o.sqv += 6; o.scared = 1; }
      ui.say('💥', `콰아앙!!! ${s.label} 당첨!`);
      ui.log('💥', `${s.label}의 손에서 폭발!`, { win: true, text: '당첨' });
      await rt.sleep(900);
      cam.tz = 1.45;
      for (const o of seats) o.leanT = 0;
      s.win = 1;
      fanfare();
      const smoke = setInterval(() => {
        const p = seatPos(g, i);
        fxTop.emit({ x: p.x + rr(-6, 6), y: p.y - g.a * p.s * 2.4, vx: rr(-10, 10), vy: -rr(30, 60), g: -10, kind: 'glow', size: g.a * 0.35, grow: g.a * 0.6, life: 1.3, color: 'rgba(110,105,120,.55)' });
      }, 120 / rt.speed);
      rt.onCleanup(() => clearInterval(smoke));
      emojiPop('💨', hp.x + g.a, hp.y, 30);
      fxTop.burst(hp.x, hp.y - g.a, { count: 30, speed: 260, colors: ['#ffe14d', '#fff'], kind: 'star', size: 4, g: 200, life: 1.4 });
      await ui.banner('💥 당첨!', 1500, 'gold');
      ui.say('🏆', `${s.label}, 그을음 범벅으로 당첨!`);
      await rt.sleep(500);
      clearInterval(smoke);
    }

    /* ---------- 진행 ---------- */
    let finished = false;
    let plan = null;
    function assignNames(list) {
      list.forEach((p, i) => {
        if (!seats[i]) return;
        seats[i].person = p;
        seats[i].label = p.name;
        seats[i].color = colorOf(p);
      });
    }

    const run = async () => {
      startBtn.hidden = true;
      ui.speedBtn.hidden = false;
      const g = geo();
      plan = planTurns(participants, { minT: 10, maxT: n > 2 ? 17 : 14, seats: MAX_SEATS });
      if (n > m) {
        ui.say('🎲', `${n}명 중 ${m}명이 폭탄 테이블에 앉습니다… 자리 추첨!`);
        const names = participants.map((p) => p);
        for (let r = 0; r < 14; r++) {
          for (const s of seats) { const p = names[Math.floor(rnd() * names.length)]; s.label = p.name; s.color = colorOf(p); s.pop = 1; }
          tick(0.2);
          await rt.sleep(70 + r * 8);
        }
        ui.log('🎲', `자리 추첨: ${plan.cycle.map((p) => p.name).join(', ')}`);
      }
      assignNames(plan.cycle);
      seats.forEach((s) => { s.sqv += 4; s.pop = 1; });
      beep(660, 0.08, 0.08);
      hud.show();
      setHeat(0.05);
      await ui.banner('💣 폭탄 돌리기!', 1300, 'gold');
      // 폭탄 등장
      const first = plan.turns[0];
      const hp = handPos(g, first.seat);
      bomb.vis = true;
      bomb.fuse = 1;
      bomb.x = hp.x; bomb.y = hp.y; bomb.s = hp.s; bomb.rot = 0;
      await rt.tween(700, (k) => { bomb.z = (1 - ease.outBounce(k)) * g.h * 0.7; bomb.shadowY = seatPos(g, first.seat).y - g.a * 0.2; });
      bomb.shadowY = null;
      holdAt(first.seat);
      catchFx(first.seat);
      await rt.sleep(300);
      // 점화
      splash(0.3);
      bomb.lit = true;
      fxTop.burst(hp.x, hp.y - g.a, { count: 30, speed: 220, colors: ['#ffe38a', '#ff8a3d', '#fff'], kind: 'spark', life: 0.6 });
      ui.say('🔥', '치익- 도화선에 불이 붙었다!');
      tickOn = true;
      const tPool = [];
      const hPool = [];
      const refill = (pool, src) => { for (const e of src.slice().sort(() => rnd() - 0.5)) pool.push(e); };
      let lastEv = -2;

      for (let k = 0; k < plan.T; k++) {
        const tr = plan.turns[k];
        const seat = tr.seat;
        const person = tr.person;
        if (k > 0) {
          const prevSeat = plan.turns[k - 1].seat;
          if (tr.ev) {
            if (tr.ev.type === 'angel' || tr.ev.type === 'skip') hud.setTurn(k, tr.ev.otherPerson, [], '다음 차례…?');
            ui.log(TURN_EMOJI[tr.ev.type], `${TURN_NAME[tr.ev.type]} → ${person.name}`);
            await hud.turnEvent(tr.ev, person);
            if (tr.ev.otherPerson) {
              const os = plan.cycle.indexOf(tr.ev.otherPerson);
              if (os >= 0) {
                const op = handPos(geo(), os);
                emojiPop(tr.ev.type === 'angel' ? '😇' : '💨', op.x, op.y - g.a, 30);
              }
            }
          }
          // 패스
          let handled = false;
          if (prevSeat === seat) {
            ui.say('✌️', `${person.name}, 한 번 더 들고 있어야 한다!`);
            await rt.tween(600, (q) => { bomb.z = Math.sin(q * Math.PI) * g.a * 2.5; bomb.rot = q * TAU; });
            bomb.rot = 0;
            handled = true;
          } else if (k - lastEv > 1 && rnd() < 0.3) {
            if (!tPool.length) refill(tPool, TOSS_EVENTS);
            const ev = tPool.shift();
            const others = seats.map((s) => s.i).filter((x) => x !== prevSeat && x !== seat);
            handled = await tossEvent(ev, prevSeat, seat, others);
            if (ev.id === 'slowmo') handled = true;
            lastEv = k;
          }
          if (!handled) await toss(prevSeat, seat, { dur: rr(520, 680) * (1 - heat * 0.25) });
          if (bomb.held !== seat) { holdAt(seat); catchFx(seat); }
        }
        hud.setTurn(k, person, plan.queue(k), '폭탄을 든 사람');
        const h = tensionAt(k);
        setHeat(h);
        bomb.fuse = Math.min(bomb.fuse, 1 - h * 0.9);
        seats[seat].tremble = 0.3 + heat * 0.9;
        if (tr.flair) {
          ui.log({ hesitate: '😰', pray: '🙏', blind: '🙈', cheer: '📣' }[tr.flair], `${person.name}: ${{ hesitate: '망설임 카운트다운', pray: '간절한 기도', blind: '눈 감고 버티기', cheer: '응원단 등장' }[tr.flair]}`);
          const undo = await hud.flair(tr.flair, person);
          if (undo) await undo();
        }
        const isLast = k === plan.T - 1;
        if (isLast) {
          await rt.sleep(400);
          await explode(seat);
          if (!finished) { finished = true; finish({ id: plan.winner.id, name: plan.winner.name }); }
          return;
        }
        // 들고 있기
        let fast = false;
        if (k > 0 && k - lastEv > 1 && rnd() < 0.45) {
          if (!hPool.length) refill(hPool, HOLD_EVENTS);
          const ev = hPool.shift();
          fast = (await holdEvent(ev, seat)) === 'fast';
          lastEv = k;
        } else {
          ui.say('💣', `${person.name}: ${['빨리빨리!', '으악 받았다!', '나한테 오지 마~', '뜨거워 뜨거워!', '누구한테 넘기지…?', '제발 터지지 마!'][Math.floor(rnd() * 6)]}`);
          const late = k / Math.max(1, plan.T - 1);
          if (k >= 3 && rnd() < 0.1 + late * 0.2) await nearMiss(seat);
        }
        if (!fast) await holdShake(rr(380, 820) * (1 - heat * 0.35));
      }
    };

    // 준비 화면
    if (n <= m) assignNames(participants);
    else seats.forEach((s) => { s.label = '?'; });
    ui.say('💣', n > m ? `${n}명 중 ${m}명이 자리 추첨으로 테이블에 앉습니다. 터질 때 들고 있으면 당첨!` : '폭탄을 돌리다 터지는 순간 들고 있던 사람이 당첨!');
    startBtn.addEventListener('click', () => {
      unlockAudio();
      rt.run(run);
    });
    return () => rt.destroy();
  },
};

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (amt >= 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
  else { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
