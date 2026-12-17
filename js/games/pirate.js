// 해적 술통: 돌아가며 술통 구멍에 칼을 꽂다가, 해적이 튀어나오는 순간 칼을 꽂은 사람이 당첨.
// 당첨자와 "몇 번째 칼에서 튀어나올지"는 시작 순간 crypto 로 정한다 (turns.js planTurns).
// 앵무새·파도·대포·문어 같은 이벤트는 모두 연출일 뿐 결과를 바꾸지 않는다.
import { unlockAudio, tick, thud, boom, beep, splash, fanfare } from '../fx.js';
import {
  createRuntime, setupCanvas, loop, gameShell, Particles, ease, lerp, clamp, rnd, rr,
  TAU, NEON, rrect, fitText, rays,
} from './kit.js';
import { planTurns, tensionAt, createTurnHud, colorOf, heartbeat } from './turns.js';

const COLS = 8;
const ROW_V = [0.215, 0.5, 0.785];
const HOOP_V = [0.075, 0.36, 0.64, 0.925];
const STAVES = 18;
const E = 0.26; // 원근 (위에서 내려다보는 정도)

const SCENE_EVENTS = [
  { id: 'bounce', emoji: '⚔️', text: '쨍! 칼이 쇠테에 맞고 튕겨 나갔다!' },
  { id: 'peek', emoji: '👀', text: '해적이 몰래 밖을 엿본다… 흘끔흘끔' },
  { id: 'parrot', emoji: '🦜', text: '앵무새 출현! 꽂힌 칼을 노린다' },
  { id: 'wave', emoji: '🌊', text: '거대한 파도! 배가 크게 흔들린다' },
  { id: 'treasure', emoji: '💰', text: '갑판 밑에서 보물 상자 등장!' },
  { id: 'cannon', emoji: '💥', text: '쾅! 멀리서 대포 소리가 울린다' },
  { id: 'storm', emoji: '⛈️', text: '먹구름이 몰려온다… 천둥 번개!' },
  { id: 'kraken', emoji: '🐙', text: '바다에서 촉수가 올라왔다?!' },
  { id: 'map', emoji: '🗺️', text: '보물지도 발견! X 표시가 된 구멍이…?' },
  { id: 'hiccup', emoji: '🍺', text: '술통 속 해적이 딸꾹질을 한다! 딸꾹!' },
];
const TURN_EMOJI = { reverse: '🔄', skip: '⏭️', double: '✌️', angel: '😇' };
const TURN_NAME = { reverse: '순서 역회전', skip: '건너뛰기', double: '더블 턴', angel: '수호천사 패스' };

export default {
  id: 'pirate',
  name: '해적 술통',
  icon: '🏴‍☠️',
  description: '돌아가며 술통에 칼을 꽂아라! 해적이 튀어나오는 순간 꽂은 사람이 당첨',
  minPlayers: 2,

  mount(el, { participants, finish }) {
    const rt = createRuntime();
    const ui = gameShell(rt, el, {
      cls: 'gm-pirate',
      controls: '<button class="btn neon big" id="pr-start">🗡️ 칼 꽂기 시작!</button>',
      logEmpty: '🏴‍☠️ 해적 술통 기록이 여기에 쌓입니다',
    });
    const startBtn = ui.q('#pr-start');
    const hud = createTurnHud(rt, ui, { meterLabel: '위험도', meterIcon: '☠️' });
    const fx = new Particles();
    const fxBack = new Particles();
    const view = setupCanvas(rt, ui.scene, ui.canvas);

    /* ---------- 상태 ---------- */
    let t = 0;
    let shake = 0;
    let flash = 0;
    let flashCol = '255,255,255';
    let tension = 0.05;
    const cam = { x: 0, y: 0, z: 1, tx: 0, ty: 0, tz: 1, init: false };
    const world = { roll: 0, rollAmp: 0, wave: 0.3, dark: 0, rain: 0, bolt: 0 };
    const barrel = { rot: 0.3, sq: 0, sqv: 0, rattle: 0, slide: 0, spin: 0 };
    const slots = [];
    for (let r = 0; r < ROW_V.length; r++) {
      for (let c = 0; c < COLS; c++) slots.push({ v: ROW_V[r], a: ((c + (r % 2) * 0.5) / COLS) * TAU, sword: null, mark: 0, fade: false, tilt: (rnd() < 0.5 ? -1 : 1) * rr(0.25, 0.5) });
    }
    const swords = [];
    let active = null;
    const flyers = [];
    const pir = { pop: 0.36, look: 0, expr: 'calm', blink: 0, out: false, x: 0, y: 0, rot: 0, scale: 1, hat: true, sweat: 0 };
    let hat = null;
    let parrot = null;
    let chest = null;
    let ship = null;
    let ball = null;
    let tentacle = null;
    let winnerTag = null;
    const clouds = Array.from({ length: 7 }, () => ({ x: rnd(), y: rr(0.05, 0.28), s: rr(0.6, 1.4), v: rr(0.004, 0.012) }));
    const stars = Array.from({ length: 40 }, () => ({ x: rnd(), y: rnd() * 0.45, p: rnd() * TAU }));
    const rainDrops = Array.from({ length: 90 }, () => ({ x: rnd(), y: rnd(), l: rr(0.6, 1.2) }));

    /* ---------- 배치 ---------- */
    function geo() {
      const { w, h } = view;
      const horizon = h * 0.4;
      const deck = h * 0.6;
      const BH = Math.min(h * 0.44, w * 0.46);
      const R = BH * 0.41;
      const bottom = h * 0.9;
      const top = bottom - BH;
      const bx = w / 2 + barrel.slide;
      return { w, h, horizon, deck, BH, R, bottom, top, bx, L: R * 1.12 };
    }
    const rOf = (g, v) => g.R * (0.86 + 0.14 * Math.sin(Math.PI * v));
    const ang = (a) => { let x = (a + barrel.rot) % TAU; if (x > Math.PI) x -= TAU; if (x < -Math.PI) x += TAU; return x; };
    function pt(g, a, v, grow = 1) {
      const r = rOf(g, v) * grow;
      return { x: g.bx + r * Math.sin(a), y: g.top + v * g.BH + r * E * Math.cos(a) };
    }
    /** 칼 방향 (화면 투영): 바깥쪽 + 위쪽 + 옆으로 기울임 */
    function swordDir(a, tilt = 0.42) {
      const nx = Math.sin(a), nz = Math.cos(a);
      const tx = Math.cos(a), tz = -Math.sin(a);
      const dx = nx * 0.62 + tx * tilt;
      const dz = nz * 0.62 + tz * tilt;
      return { x: dx, y: -0.5 + dz * E, z: dz };
    }

    /* ---------- 배경 ---------- */
    function drawSky(ctx, g) {
      const { w, h } = g;
      const pad = w * 0.4;
      const sk = ctx.createLinearGradient(0, -h * 0.2, 0, g.horizon);
      sk.addColorStop(0, '#1b1446');
      sk.addColorStop(0.45, '#5a2a6e');
      sk.addColorStop(0.8, '#e0626a');
      sk.addColorStop(1, '#ffb46b');
      ctx.fillStyle = sk;
      ctx.fillRect(-pad, -h * 0.4, w + pad * 2, g.horizon + h * 0.4 + 2);
      for (const s of stars) {
        const a = 0.3 + 0.5 * Math.sin(t * 2 + s.p);
        ctx.fillStyle = `rgba(255,240,220,${a * 0.7})`;
        ctx.fillRect(s.x * w, s.y * g.horizon, 1.6, 1.6);
      }
      const sx = w * 0.72;
      const sy = g.horizon - h * 0.005;
      const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, h * 0.42);
      sg.addColorStop(0, 'rgba(255,230,160,.95)');
      sg.addColorStop(0.08, 'rgba(255,200,120,.8)');
      sg.addColorStop(0.25, 'rgba(255,140,90,.22)');
      sg.addColorStop(1, 'rgba(255,120,90,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(-pad, -h * 0.4, w + pad * 2, g.horizon + h * 0.4);
      ctx.fillStyle = '#fff1c8';
      ctx.beginPath();
      ctx.arc(sx, sy, h * 0.05, Math.PI, TAU);
      ctx.fill();
      for (const c of clouds) {
        const x = ((c.x + t * c.v) % 1.3 - 0.15) * w;
        const y = c.y * h;
        const s = c.s * h * 0.06;
        const cg = ctx.createLinearGradient(0, y - s, 0, y + s * 0.5);
        cg.addColorStop(0, world.dark > 0.3 ? 'rgba(60,56,80,.95)' : 'rgba(255,190,180,.45)');
        cg.addColorStop(1, world.dark > 0.3 ? 'rgba(30,28,45,.95)' : 'rgba(190,90,140,.35)');
        ctx.fillStyle = cg;
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.ellipse(x + (i - 1.5) * s * 0.9, y + Math.sin(i * 2.1) * s * 0.18, s * (0.7 + (i % 2) * 0.3), s * 0.42, 0, 0, TAU);
          ctx.fill();
        }
      }
      if (ship) drawShip(ctx, g);
      const sea = ctx.createLinearGradient(0, g.horizon, 0, g.deck);
      sea.addColorStop(0, '#f08a6a');
      sea.addColorStop(0.1, '#7a4f9a');
      sea.addColorStop(1, '#1a2a6a');
      ctx.fillStyle = sea;
      ctx.fillRect(-pad, g.horizon, w + pad * 2, g.deck - g.horizon + 4);
      for (let i = 0; i < 14; i++) {
        const y = g.horizon + (i / 14) ** 1.5 * (g.deck - g.horizon);
        const ww = (8 + i * 6) * (0.6 + 0.4 * Math.sin(t * 3 + i));
        ctx.fillStyle = `rgba(255,210,150,${0.5 - i * 0.03})`;
        ctx.fillRect(sx - ww / 2 + Math.sin(t * 2 + i) * 6, y, ww, 2);
      }
      ctx.strokeStyle = 'rgba(180,200,255,.25)';
      ctx.lineWidth = 1.5;
      for (let k = 0; k < 7; k++) {
        const y0 = g.horizon + ((k + 1) / 8) ** 1.4 * (g.deck - g.horizon);
        const amp = (2 + k * 1.2) * (0.5 + world.wave);
        ctx.beginPath();
        for (let x = -pad; x <= w + pad; x += 14) {
          const y = y0 + Math.sin(x * 0.02 + t * (1.2 + k * 0.2) + k) * amp;
          if (x === -pad) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }

    function drawShip(ctx, g) {
      const x = ship.x * g.w;
      const y = g.horizon + 2 + Math.sin(t * 2) * 1.5;
      const s = g.h * 0.05;
      ctx.fillStyle = '#2a1830';
      ctx.beginPath();
      ctx.moveTo(x - s * 1.4, y - s * 0.3);
      ctx.lineTo(x + s * 1.4, y - s * 0.3);
      ctx.lineTo(x + s, y + s * 0.05);
      ctx.lineTo(x - s, y + s * 0.05);
      ctx.fill();
      ctx.fillRect(x - 1.5, y - s * 1.9, 3, s * 1.6);
      ctx.beginPath();
      ctx.moveTo(x + 2, y - s * 1.8);
      ctx.quadraticCurveTo(x + s * 1.1, y - s * 1.2, x + 2, y - s * 0.45);
      ctx.fill();
      if (ship.flash > 0) {
        const fxp = ship.x < 0.5 ? x + s * 1.4 : x - s * 1.4;
        const fg = ctx.createRadialGradient(fxp, y - s * 0.3, 0, fxp, y - s * 0.3, s * 2.5 * ship.flash);
        fg.addColorStop(0, 'rgba(255,240,180,1)');
        fg.addColorStop(1, 'rgba(255,140,60,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(fxp, y - s * 0.3, s * 2.5 * ship.flash, 0, TAU);
        ctx.fill();
      }
    }

    function drawDeck(ctx, g) {
      const { w, h } = g;
      const pad = w * 0.4;
      const railTop = g.deck - h * 0.075;
      for (let i = -8; i <= 28; i++) {
        const x = (i / 20) * w;
        const pg = ctx.createLinearGradient(x - 5, 0, x + 5, 0);
        pg.addColorStop(0, '#4a2a1a');
        pg.addColorStop(0.5, '#8a5634');
        pg.addColorStop(1, '#3a1f12');
        ctx.fillStyle = pg;
        rrect(ctx, x - 4, railTop, 8, g.deck - railTop, 3);
        ctx.fill();
      }
      const rg = ctx.createLinearGradient(0, railTop - 8, 0, railTop + 6);
      rg.addColorStop(0, '#d08a58');
      rg.addColorStop(0.4, '#8a5232');
      rg.addColorStop(1, '#4a2614');
      ctx.fillStyle = rg;
      ctx.fillRect(-pad, railTop - 8, w + pad * 2, 12);
      const dg = ctx.createLinearGradient(0, g.deck, 0, h);
      dg.addColorStop(0, '#5a321c');
      dg.addColorStop(1, '#a8693c');
      ctx.fillStyle = dg;
      ctx.fillRect(-pad, g.deck, w + pad * 2, h - g.deck + h * 0.3);
      ctx.strokeStyle = 'rgba(40,18,8,.55)';
      ctx.lineWidth = 1.5;
      const vx = w / 2;
      for (let i = -14; i <= 14; i++) {
        ctx.beginPath();
        ctx.moveTo(vx + i * w * 0.035, g.deck);
        ctx.lineTo(vx + i * w * 0.16, h * 1.2);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(40,18,8,.25)';
      for (let k = 1; k < 7; k++) {
        const y = g.deck + (h - g.deck) * (k / 7) ** 1.6;
        ctx.beginPath();
        ctx.moveTo(-pad, y);
        ctx.lineTo(w + pad, y);
        ctx.stroke();
      }
      // 따뜻한 조명 웅덩이
      const lp = ctx.createRadialGradient(g.bx, g.bottom, 0, g.bx, g.bottom, g.R * 3.2);
      lp.addColorStop(0, 'rgba(255,190,110,.28)');
      lp.addColorStop(1, 'rgba(255,190,110,0)');
      ctx.fillStyle = lp;
      ctx.fillRect(-pad, g.deck, w + pad * 2, h);
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.fillRect(-pad, g.deck, w + pad * 2, 4);
      drawLantern(ctx, w * 0.1, railTop - h * 0.09, h * 0.05);
      drawLantern(ctx, w * 0.9, railTop - h * 0.09, h * 0.05);
    }

    function drawLantern(ctx, x, y, s) {
      const fl = 0.85 + 0.15 * Math.sin(t * 9 + x);
      const lg = ctx.createRadialGradient(x, y, 0, x, y, s * 3);
      lg.addColorStop(0, `rgba(255,200,100,${0.5 * fl})`);
      lg.addColorStop(1, 'rgba(255,160,60,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(x, y, s * 3, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#2a1a10';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y - s * 0.7);
      ctx.lineTo(x, y + s * 1.6);
      ctx.stroke();
      ctx.fillStyle = `rgb(255,${200 + 40 * fl},140)`;
      rrect(ctx, x - s * 0.35, y - s * 0.45, s * 0.7, s * 0.9, s * 0.2);
      ctx.fill();
      ctx.strokeStyle = '#3a2516';
      ctx.stroke();
      ctx.fillStyle = '#3a2516';
      ctx.fillRect(x - s * 0.45, y - s * 0.6, s * 0.9, s * 0.18);
      ctx.fillRect(x - s * 0.45, y + s * 0.42, s * 0.9, s * 0.15);
    }

    /* ---------- 술통 ---------- */
    function silhouette(ctx, g) {
      ctx.beginPath();
      for (let i = 0; i <= 20; i++) { const p = pt(g, -Math.PI / 2 + (i / 20) * Math.PI, 0); if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); }
      for (let i = 0; i <= 16; i++) { const p = pt(g, Math.PI / 2, i / 16); ctx.lineTo(p.x, p.y); }
      for (let i = 0; i <= 20; i++) { const p = pt(g, Math.PI / 2 - (i / 20) * Math.PI, 1); ctx.lineTo(p.x, p.y); }
      for (let i = 0; i <= 16; i++) { const p = pt(g, -Math.PI / 2, 1 - i / 16); ctx.lineTo(p.x, p.y); }
      ctx.closePath();
    }

    function arcLine(ctx, g, v, grow, from, to, move = true) {
      for (let i = 0; i <= 24; i++) {
        const p = pt(g, lerp(from, to, i / 24), v, grow);
        if (i === 0 && move) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
    }

    function drawBarrelTop(ctx, g) {
      const r0 = rOf(g, 0);
      const r1 = rOf(g, 1);
      const sh = ctx.createRadialGradient(g.bx, g.bottom + r1 * E * 0.6, 0, g.bx, g.bottom + r1 * E * 0.6, g.R * 1.6);
      sh.addColorStop(0, 'rgba(0,0,0,.6)');
      sh.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sh;
      ctx.beginPath();
      ctx.ellipse(g.bx, g.bottom + r1 * E * 0.6, g.R * 1.6, g.R * 0.5, 0, 0, TAU);
      ctx.fill();
      const tg = ctx.createLinearGradient(g.bx - r0, 0, g.bx + r0, 0);
      tg.addColorStop(0, '#5a3018');
      tg.addColorStop(0.4, '#c78550');
      tg.addColorStop(1, '#4a2812');
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.ellipse(g.bx, g.top, r0, r0 * E, 0, 0, TAU);
      ctx.fill();
      const ig = ctx.createRadialGradient(g.bx, g.top - r0 * E * 0.4, 0, g.bx, g.top, r0);
      ig.addColorStop(0, '#080302');
      ig.addColorStop(1, '#3a1c0e');
      ctx.fillStyle = ig;
      ctx.beginPath();
      ctx.ellipse(g.bx, g.top + 1, r0 * 0.86, r0 * E * 0.8, 0, 0, TAU);
      ctx.fill();
    }

    function drawBarrelRimFront(ctx, g) {
      const r0 = rOf(g, 0);
      const tg = ctx.createLinearGradient(g.bx - r0, 0, g.bx + r0, 0);
      tg.addColorStop(0, '#5a3018');
      tg.addColorStop(0.4, '#e0a068');
      tg.addColorStop(1, '#4a2812');
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.ellipse(g.bx, g.top, r0, r0 * E, 0, 0, Math.PI);
      ctx.ellipse(g.bx, g.top + 1, r0 * 0.86, r0 * E * 0.8, 0, Math.PI, 0, true);
      ctx.closePath();
      ctx.fill();
    }

    function drawBarrelBody(ctx, g) {
      const dA = TAU / STAVES;
      for (let j = 0; j < STAVES; j++) {
        const ac = ang(j * dA);
        const lo = Math.max(ac - dA / 2, -Math.PI / 2);
        const hi = Math.min(ac + dA / 2, Math.PI / 2);
        if (lo >= hi) continue;
        const hue = 24 + ((j * 7) % 5) * 2;
        const lit = 31 + ((j * 13) % 7) * 1.7;
        ctx.fillStyle = `hsl(${hue},58%,${lit}%)`;
        ctx.beginPath();
        for (let i = 0; i <= 12; i++) { const p = pt(g, lo, i / 12); if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); }
        for (let i = 0; i <= 4; i++) { const p = pt(g, lerp(lo, hi, i / 4), 1); ctx.lineTo(p.x, p.y); }
        for (let i = 12; i >= 0; i--) { const p = pt(g, hi, i / 12); ctx.lineTo(p.x, p.y); }
        for (let i = 4; i >= 0; i--) { const p = pt(g, lerp(lo, hi, i / 4), 0); ctx.lineTo(p.x, p.y); }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = `hsla(${hue},60%,${lit - 13}%,.6)`;
        ctx.lineWidth = 1;
        for (let k = 0; k < 3; k++) {
          const f = (k + 0.5) / 3 + Math.sin(j * 3.1 + k) * 0.12;
          const a0 = ac - dA / 2 + dA * f;
          ctx.beginPath();
          let started = false;
          for (let i = 0; i <= 14; i++) {
            const v = i / 14;
            const a = a0 + Math.sin(v * 7 + j + k * 2) * dA * 0.07;
            if (a < -Math.PI / 2 || a > Math.PI / 2) { started = false; continue; }
            const p = pt(g, a, v);
            if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
          }
          ctx.stroke();
        }
        if (j % 5 === 2) {
          const ka = ac + dA * 0.1;
          if (Math.cos(ka) > 0.2) {
            const p = pt(g, ka, 0.42 + (j % 3) * 0.1);
            ctx.fillStyle = `hsla(${hue},55%,${lit - 15}%,.85)`;
            ctx.beginPath();
            ctx.ellipse(p.x, p.y, g.R * 0.035 * Math.cos(ka), g.R * 0.055, 0, 0, TAU);
            ctx.fill();
          }
        }
        if (ac - dA / 2 > -Math.PI / 2) {
          ctx.strokeStyle = 'rgba(30,12,4,.8)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          for (let i = 0; i <= 12; i++) { const p = pt(g, ac - dA / 2, i / 12); if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); }
          ctx.stroke();
        }
      }
      // 원통 음영
      ctx.save();
      silhouette(ctx, g);
      ctx.clip();
      const box = [g.bx - g.R * 1.2, g.top - g.R, g.R * 2.4, g.BH + g.R * 2];
      const sg = ctx.createLinearGradient(g.bx - g.R, 0, g.bx + g.R, 0);
      sg.addColorStop(0, 'rgba(10,2,0,.75)');
      sg.addColorStop(0.18, 'rgba(10,2,0,.15)');
      sg.addColorStop(0.34, 'rgba(255,220,170,.24)');
      sg.addColorStop(0.46, 'rgba(255,220,170,.04)');
      sg.addColorStop(0.75, 'rgba(10,2,0,.28)');
      sg.addColorStop(1, 'rgba(10,2,0,.82)');
      ctx.fillStyle = sg;
      ctx.fillRect(...box);
      const vg = ctx.createLinearGradient(0, g.top, 0, g.bottom + g.R * E);
      vg.addColorStop(0, 'rgba(0,0,0,.4)');
      vg.addColorStop(0.15, 'rgba(0,0,0,0)');
      vg.addColorStop(0.85, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,.5)');
      ctx.fillStyle = vg;
      ctx.fillRect(...box);
      ctx.restore();
      // 쇠테
      for (const hv of HOOP_V) {
        const tv = 0.046;
        ctx.beginPath();
        arcLine(ctx, g, hv - tv / 2, 1.025, -Math.PI / 2, Math.PI / 2);
        arcLine(ctx, g, hv + tv / 2, 1.025, Math.PI / 2, -Math.PI / 2, false);
        ctx.closePath();
        const mg = ctx.createLinearGradient(g.bx - g.R, 0, g.bx + g.R, 0);
        mg.addColorStop(0, '#15161c');
        mg.addColorStop(0.28, '#6b707e');
        mg.addColorStop(0.36, '#dfe3ec');
        mg.addColorStop(0.44, '#5d6270');
        mg.addColorStop(1, '#111217');
        ctx.fillStyle = mg;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.3)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        arcLine(ctx, g, hv - tv / 2, 1.025, -Math.PI / 2, Math.PI / 2);
        ctx.stroke();
        for (let k = 0; k < 7; k++) {
          const a = ang((k / 7) * TAU + hv * 3);
          if (Math.cos(a) < 0.15) continue;
          const p = pt(g, a, hv, 1.03);
          const r = g.R * 0.03 * (0.5 + 0.5 * Math.cos(a));
          const rgd = ctx.createRadialGradient(p.x - r * 0.4, p.y - r * 0.4, 0, p.x, p.y, r * 1.3);
          rgd.addColorStop(0, '#f0f2f8');
          rgd.addColorStop(1, '#3a3c46');
          ctx.fillStyle = rgd;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r + 0.8, 0, TAU);
          ctx.fill();
        }
      }
      // 해골 낙인
      const ea = ang(Math.PI * 0.07);
      if (Math.cos(ea) > 0.25) {
        const p = pt(g, ea, 0.5);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(Math.cos(ea), 1);
        ctx.globalAlpha = 0.3;
        drawSkullMark(ctx, g.R * 0.13);
        ctx.restore();
      }
      // 구멍
      for (const s of slots) {
        const a = ang(s.a);
        const c = Math.cos(a);
        if (c < 0.05) continue;
        const p = pt(g, a, s.v);
        const sw = g.R * 0.16 * c;
        const shh = g.R * 0.1;
        ctx.save();
        ctx.translate(p.x, p.y);
        rrect(ctx, -sw / 2 - 1.5, -shh / 2 - 1, sw + 3, shh + 3, 3);
        ctx.fillStyle = 'rgba(255,200,150,.2)';
        ctx.fill();
        rrect(ctx, -sw / 2, -shh / 2, sw, shh, 2.5);
        const hg = ctx.createLinearGradient(0, -shh / 2, 0, shh / 2);
        hg.addColorStop(0, '#050201');
        hg.addColorStop(1, '#2a140a');
        ctx.fillStyle = hg;
        ctx.fill();
        if (s.mark > 0) {
          ctx.strokeStyle = `rgba(255,60,60,${s.mark * (0.6 + 0.4 * Math.sin(t * 10))})`;
          ctx.lineWidth = 3.5;
          ctx.lineCap = 'round';
          ctx.shadowColor = '#ff3030';
          ctx.shadowBlur = 12;
          const m = g.R * 0.13;
          ctx.beginPath();
          ctx.moveTo(-m, -m); ctx.lineTo(m, m);
          ctx.moveTo(m, -m); ctx.lineTo(-m, m);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    function drawSkullMark(ctx, s) {
      ctx.fillStyle = '#1a0a04';
      ctx.strokeStyle = '#1a0a04';
      ctx.beginPath();
      ctx.arc(0, -s * 0.2, s, 0, TAU);
      ctx.fill();
      ctx.fillRect(-s * 0.55, s * 0.4, s * 1.1, s * 0.6);
      ctx.lineWidth = s * 0.35;
      ctx.beginPath();
      ctx.moveTo(-s * 1.6, s * 0.6); ctx.lineTo(s * 1.6, s * 1.9);
      ctx.moveTo(s * 1.6, s * 0.6); ctx.lineTo(-s * 1.6, s * 1.9);
      ctx.stroke();
    }

    /* ---------- 칼 ---------- */
    function drawSwordAt(ctx, g, a, v, sv, color, opts = {}) {
      const base = pt(g, a, v);
      const d = swordDir(a, opts.tilt);
      const L = g.L;
      const depth = 0.8 + 0.2 * Math.max(0, d.z);
      const wob = opts.wob || 0;
      const nx = -d.y, ny = d.x;
      const jx = opts.jx || 0, jy = opts.jy || 0;
      const ax = (u) => base.x + d.x * L * u + nx * wob * u * L * 0.08 + jx;
      const ay = (u) => base.y + d.y * L * u + ny * wob * u * L * 0.08 + jy;
      const tipU = sv - 0.75;
      const guardU = sv + 0.32;
      const gripEnd = sv + 0.78;
      const bw = L * 0.075 * depth;
      const u0 = Math.max(0, tipU);
      if (guardU > u0) {
        const bx0 = ax(u0), by0 = ay(u0), bx1 = ax(guardU), by1 = ay(guardU);
        const bg = ctx.createLinearGradient(bx0 + nx * bw, by0 + ny * bw, bx0 - nx * bw, by0 - ny * bw);
        bg.addColorStop(0, '#f7fbff');
        bg.addColorStop(0.5, '#aab4c4');
        bg.addColorStop(1, '#5d6676');
        ctx.fillStyle = bg;
        ctx.beginPath();
        if (tipU >= 0) {
          ctx.moveTo(bx0, by0);
          const kx = ax(tipU + 0.12), ky = ay(tipU + 0.12);
          ctx.lineTo(kx + nx * bw, ky + ny * bw);
          ctx.lineTo(bx1 + nx * bw, by1 + ny * bw);
          ctx.lineTo(bx1 - nx * bw, by1 - ny * bw);
          ctx.lineTo(kx - nx * bw, ky - ny * bw);
        } else {
          ctx.moveTo(bx0 + nx * bw, by0 + ny * bw);
          ctx.lineTo(bx1 + nx * bw, by1 + ny * bw);
          ctx.lineTo(bx1 - nx * bw, by1 - ny * bw);
          ctx.lineTo(bx0 - nx * bw, by0 - ny * bw);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.85)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(bx0 + nx * bw * 0.3, by0 + ny * bw * 0.3);
        ctx.lineTo(bx1 + nx * bw * 0.3, by1 + ny * bw * 0.3);
        ctx.stroke();
        if (u0 === 0) {
          ctx.fillStyle = 'rgba(0,0,0,.5)';
          ctx.beginPath();
          ctx.ellipse(base.x, base.y, bw * 1.7, bw * 0.9, Math.atan2(d.y, d.x) + Math.PI / 2, 0, TAU);
          ctx.fill();
        }
      }
      ctx.lineCap = 'round';
      const gx0 = ax(guardU), gy0 = ay(guardU), gx1 = ax(gripEnd), gy1 = ay(gripEnd);
      ctx.strokeStyle = shade(color, -0.4);
      ctx.lineWidth = bw * 2.4;
      ctx.beginPath(); ctx.moveTo(gx0, gy0); ctx.lineTo(gx1, gy1); ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = bw * 1.8;
      ctx.beginPath(); ctx.moveTo(gx0, gy0); ctx.lineTo(gx1, gy1); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,.3)';
      ctx.lineWidth = bw * 0.4;
      for (let k = 1; k < 5; k++) {
        const u = lerp(guardU, gripEnd, k / 5);
        ctx.beginPath();
        ctx.moveTo(ax(u) + nx * bw * 0.85, ay(u) + ny * bw * 0.85);
        ctx.lineTo(ax(u + 0.04) - nx * bw * 0.85, ay(u + 0.04) - ny * bw * 0.85);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,255,255,.5)';
      ctx.lineWidth = bw * 0.45;
      ctx.beginPath(); ctx.moveTo(gx0 + nx * bw * 0.45, gy0 + ny * bw * 0.45); ctx.lineTo(gx1 + nx * bw * 0.45, gy1 + ny * bw * 0.45); ctx.stroke();
      const gw = bw * 3.4;
      const gg = ctx.createLinearGradient(gx0 - nx * gw, gy0 - ny * gw, gx0 + nx * gw, gy0 + ny * gw);
      gg.addColorStop(0, '#8a5a10');
      gg.addColorStop(0.5, '#ffe28a');
      gg.addColorStop(1, '#a8701a');
      ctx.strokeStyle = gg;
      ctx.lineWidth = bw * 1.3;
      ctx.beginPath();
      ctx.moveTo(gx0 - nx * gw - d.x * bw, gy0 - ny * gw - d.y * bw);
      ctx.quadraticCurveTo(gx0, gy0, gx0 + nx * gw - d.x * bw, gy0 + ny * gw - d.y * bw);
      ctx.stroke();
      const px = ax(gripEnd + 0.05), py = ay(gripEnd + 0.05);
      const pg = ctx.createRadialGradient(px - bw * 0.5, py - bw * 0.5, 0, px, py, bw * 1.5);
      pg.addColorStop(0, '#fff6c8');
      pg.addColorStop(0.5, '#f2b93a');
      pg.addColorStop(1, '#8a5a10');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(px, py, bw * 1.4, 0, TAU);
      ctx.fill();
      ctx.lineCap = 'butt';
      return { gx: lerp(gx0, gx1, 0.5), gy: lerp(gy0, gy1, 0.5), ang: Math.atan2(d.y, d.x), bw, px, py };
    }

    function drawGlove(ctx, x, y, angle, s, color) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      const cg = ctx.createLinearGradient(0, -s, 0, s);
      cg.addColorStop(0, shade(color, 0.3));
      cg.addColorStop(1, shade(color, -0.4));
      ctx.fillStyle = cg;
      rrect(ctx, s * 0.7, -s * 0.72, s * 3, s * 1.44, s * 0.35);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.92)';
      rrect(ctx, s * 0.55, -s * 0.82, s * 0.45, s * 1.64, s * 0.2);
      ctx.fill();
      const fg = ctx.createRadialGradient(-s * 0.3, -s * 0.4, s * 0.1, 0, 0, s * 1.1);
      fg.addColorStop(0, '#ffffff');
      fg.addColorStop(1, '#c9cee4');
      ctx.fillStyle = fg;
      ctx.strokeStyle = '#2a2440';
      ctx.lineWidth = Math.max(1.5, s * 0.12);
      rrect(ctx, -s * 0.75, -s * 0.8, s * 1.5, s * 1.6, s * 0.55);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      for (let k = -1; k <= 1; k++) {
        ctx.moveTo(-s * 0.75, k * s * 0.4);
        ctx.lineTo(-s * 0.15, k * s * 0.4);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(s * 0.05, -s * 0.85, s * 0.42, s * 0.28, -0.3, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    /* ---------- 해적 ---------- */
    function drawPirate(ctx, x, y, hr, rot, o) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      if (o.full) {
        const bw = hr * 1.25;
        const fl = Math.sin(t * 22) * 0.6;
        for (const sd of [-1, 1]) {
          ctx.save();
          ctx.translate(sd * bw * 0.22, hr * 2.1);
          ctx.rotate(sd * 0.25 + Math.sin(t * 18 + sd) * 0.4);
          ctx.fillStyle = '#2a3a6a';
          rrect(ctx, -hr * 0.16, 0, hr * 0.32, hr * 0.7, hr * 0.1);
          ctx.fill();
          ctx.fillStyle = '#1a1010';
          rrect(ctx, -hr * 0.22, hr * 0.6, hr * 0.5, hr * 0.26, hr * 0.12);
          ctx.fill();
          ctx.restore();
        }
        for (const sd of [-1, 1]) {
          ctx.save();
          ctx.translate(sd * bw * 0.48, hr * 0.95);
          ctx.rotate(sd * (-2.2 + fl * sd));
          ctx.fillStyle = '#f4f1ea';
          rrect(ctx, -hr * 0.14, 0, hr * 0.28, hr * 0.85, hr * 0.14);
          ctx.fill();
          ctx.fillStyle = '#ffcf9e';
          ctx.beginPath();
          ctx.arc(0, hr * 0.92, hr * 0.17, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
        ctx.save();
        rrect(ctx, -bw / 2, hr * 0.7, bw, hr * 1.5, hr * 0.45);
        ctx.clip();
        ctx.fillStyle = '#f4f1ea';
        ctx.fillRect(-bw, hr * 0.6, bw * 2, hr * 2);
        ctx.fillStyle = '#d6303f';
        for (let k = 0; k < 5; k++) ctx.fillRect(-bw, hr * 0.8 + k * hr * 0.3, bw * 2, hr * 0.15);
        ctx.fillStyle = 'rgba(0,0,0,.22)';
        ctx.fillRect(bw * 0.15, hr * 0.6, bw, hr * 2);
        ctx.restore();
        ctx.fillStyle = '#3a2214';
        ctx.fillRect(-bw / 2, hr * 1.75, bw, hr * 0.2);
        ctx.fillStyle = '#ffd34d';
        ctx.fillRect(-hr * 0.12, hr * 1.72, hr * 0.24, hr * 0.26);
      }
      const fg = ctx.createRadialGradient(-hr * 0.3, -hr * 0.35, hr * 0.1, 0, 0, hr * 1.05);
      fg.addColorStop(0, '#ffe2bf');
      fg.addColorStop(0.7, '#ffc48e');
      fg.addColorStop(1, '#e09a64');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(-hr * 0.98, hr * 0.05, hr * 0.2, 0, TAU);
      ctx.arc(hr * 0.98, hr * 0.05, hr * 0.2, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, hr, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffd34d';
      ctx.beginPath();
      ctx.arc(hr * 1.02, hr * 0.28, hr * 0.08, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,90,90,.35)';
      ctx.beginPath();
      ctx.ellipse(-hr * 0.55, hr * 0.3, hr * 0.2, hr * 0.12, 0, 0, TAU);
      ctx.ellipse(hr * 0.55, hr * 0.3, hr * 0.2, hr * 0.12, 0, 0, TAU);
      ctx.fill();
      const lx = o.look * hr * 0.1;
      const expr = o.expr;
      ctx.strokeStyle = '#1a1018';
      ctx.lineWidth = hr * 0.08;
      ctx.beginPath();
      ctx.moveTo(-hr * 0.95, -hr * 0.45);
      ctx.lineTo(hr * 0.9, hr * 0.05);
      ctx.stroke();
      ctx.fillStyle = '#16101a';
      ctx.beginPath();
      ctx.ellipse(hr * 0.38, -hr * 0.12, hr * 0.26, hr * 0.22, 0.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.18)';
      ctx.beginPath();
      ctx.ellipse(hr * 0.3, -hr * 0.2, hr * 0.08, hr * 0.05, 0.2, 0, TAU);
      ctx.fill();
      const ex = -hr * 0.35, ey = -hr * 0.12;
      ctx.lineCap = 'round';
      if (expr === 'dizzy') {
        ctx.strokeStyle = '#1a1018';
        ctx.lineWidth = hr * 0.06;
        ctx.beginPath();
        for (let i = 0; i < 20; i++) {
          const a = i * 0.7 + t * 10;
          const r = i * hr * 0.012;
          if (i === 0) ctx.moveTo(ex + Math.cos(a) * r, ey + Math.sin(a) * r); else ctx.lineTo(ex + Math.cos(a) * r, ey + Math.sin(a) * r);
        }
        ctx.stroke();
      } else if (o.blink > 0.5 && expr === 'calm') {
        ctx.strokeStyle = '#1a1018';
        ctx.lineWidth = hr * 0.07;
        ctx.beginPath();
        ctx.moveTo(ex - hr * 0.18, ey);
        ctx.quadraticCurveTo(ex, ey + hr * 0.08, ex + hr * 0.18, ey);
        ctx.stroke();
      } else {
        const big = expr === 'shock' ? 1.35 : expr === 'scared' ? 1.15 : 1;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.ellipse(ex, ey, hr * 0.22 * big, hr * 0.26 * big, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(60,30,20,.4)';
        ctx.lineWidth = 1;
        ctx.stroke();
        const ps = expr === 'shock' ? 0.07 : 0.12;
        ctx.fillStyle = '#1a1018';
        ctx.beginPath();
        ctx.arc(ex + lx, ey + hr * 0.03, hr * ps, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(ex + lx - hr * 0.04, ey - hr * 0.02, hr * 0.04, 0, TAU);
        ctx.fill();
      }
      ctx.strokeStyle = '#4a2a18';
      ctx.lineWidth = hr * 0.09;
      const br = expr === 'scared' || expr === 'shock' ? -0.2 : expr === 'happy' ? -0.08 : 0.06;
      ctx.beginPath();
      ctx.moveTo(ex - hr * 0.2, ey - hr * 0.36 + br * hr * 0.5);
      ctx.lineTo(ex + hr * 0.2, ey - hr * 0.36 - br * hr * 0.8);
      ctx.stroke();
      const ng = ctx.createRadialGradient(-hr * 0.05, hr * 0.12, 0, 0, hr * 0.15, hr * 0.2);
      ng.addColorStop(0, '#ffb08a');
      ng.addColorStop(1, '#e0725a');
      ctx.fillStyle = ng;
      ctx.beginPath();
      ctx.arc(0, hr * 0.17, hr * 0.17, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#5a2e16';
      for (const sd of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0, hr * 0.32);
        ctx.bezierCurveTo(sd * hr * 0.3, hr * 0.22, sd * hr * 0.55, hr * 0.42, sd * hr * 0.66, hr * 0.24);
        ctx.bezierCurveTo(sd * hr * 0.72, hr * 0.12, sd * hr * 0.6, hr * 0.12, sd * hr * 0.58, hr * 0.2);
        ctx.bezierCurveTo(sd * hr * 0.5, hr * 0.32, sd * hr * 0.25, hr * 0.42, 0, hr * 0.42);
        ctx.fill();
      }
      ctx.fillStyle = '#7a1e22';
      ctx.beginPath();
      if (expr === 'shock' || expr === 'scared') ctx.ellipse(0, hr * 0.6, hr * 0.13, hr * (expr === 'shock' ? 0.17 : 0.1), 0, 0, TAU);
      else if (expr === 'happy' || expr === 'dizzy') ctx.arc(0, hr * 0.5, hr * 0.2, 0.1, Math.PI - 0.1);
      else ctx.ellipse(0, hr * 0.56, hr * 0.12, hr * 0.05, 0, 0, TAU);
      ctx.fill();
      if (o.sweat > 0) {
        ctx.globalAlpha = o.sweat;
        ctx.fillStyle = '#9fe0ff';
        const sy = -hr * 0.5 + ((t * 1.5) % 1) * hr * 0.6;
        ctx.beginPath();
        ctx.moveTo(-hr * 0.85, sy - hr * 0.15);
        ctx.quadraticCurveTo(-hr * 0.72, sy, -hr * 0.85, sy + hr * 0.07);
        ctx.quadraticCurveTo(-hr * 0.98, sy, -hr * 0.85, sy - hr * 0.15);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.lineCap = 'butt';
      if (o.hat) drawHat(ctx, 0, -hr * 0.62, hr);
      ctx.restore();
    }

    function drawHat(ctx, x, y, hr) {
      ctx.save();
      ctx.translate(x, y);
      const hg = ctx.createLinearGradient(0, -hr * 0.9, 0, hr * 0.2);
      hg.addColorStop(0, '#463a6a');
      hg.addColorStop(1, '#14101e');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.moveTo(-hr * 1.35, hr * 0.12);
      ctx.quadraticCurveTo(-hr * 1.2, -hr * 0.4, -hr * 0.6, -hr * 0.55);
      ctx.quadraticCurveTo(0, -hr * 1.05, hr * 0.6, -hr * 0.55);
      ctx.quadraticCurveTo(hr * 1.2, -hr * 0.4, hr * 1.35, hr * 0.12);
      ctx.quadraticCurveTo(0, -hr * 0.12, -hr * 1.35, hr * 0.12);
      ctx.fill();
      ctx.strokeStyle = '#ffcf4d';
      ctx.lineWidth = hr * 0.07;
      ctx.beginPath();
      ctx.moveTo(-hr * 1.3, hr * 0.08);
      ctx.quadraticCurveTo(0, -hr * 0.16, hr * 1.3, hr * 0.08);
      ctx.stroke();
      ctx.fillStyle = '#f6f2e8';
      ctx.beginPath();
      ctx.arc(0, -hr * 0.45, hr * 0.17, 0, TAU);
      ctx.fill();
      ctx.fillRect(-hr * 0.09, -hr * 0.34, hr * 0.18, hr * 0.1);
      ctx.fillStyle = '#14101e';
      ctx.beginPath();
      ctx.arc(-hr * 0.06, -hr * 0.46, hr * 0.045, 0, TAU);
      ctx.arc(hr * 0.06, -hr * 0.46, hr * 0.045, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#f6f2e8';
      ctx.lineWidth = hr * 0.05;
      ctx.beginPath();
      ctx.moveTo(-hr * 0.28, -hr * 0.18); ctx.lineTo(hr * 0.28, -hr * 0.36);
      ctx.moveTo(hr * 0.28, -hr * 0.18); ctx.lineTo(-hr * 0.28, -hr * 0.36);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.14)';
      ctx.beginPath();
      ctx.ellipse(-hr * 0.4, -hr * 0.6, hr * 0.3, hr * 0.08, -0.4, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    function drawParrot(ctx, p) {
      const s = p.s;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(p.dir, 1);
      ctx.rotate(p.tilt || 0);
      const fl = Math.sin(t * 28);
      ctx.fillStyle = '#2a6aff';
      ctx.beginPath();
      ctx.moveTo(s * 0.5, s * 0.1);
      ctx.lineTo(s * 1.6, s * 0.55);
      ctx.lineTo(s * 1.4, s * 0.75);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffcf2e';
      ctx.beginPath();
      ctx.moveTo(s * 0.5, s * 0.2);
      ctx.lineTo(s * 1.4, s * 0.8);
      ctx.lineTo(s * 1.15, s * 0.85);
      ctx.closePath();
      ctx.fill();
      const bg = ctx.createRadialGradient(-s * 0.2, -s * 0.2, s * 0.1, 0, 0, s * 0.8);
      bg.addColorStop(0, '#7dff8a');
      bg.addColorStop(1, '#13a83a');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.7, s * 0.48, -0.25, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-s * 0.62, -s * 0.32, s * 0.36, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ff4d4d';
      ctx.beginPath();
      ctx.arc(-s * 0.68, -s * 0.6, s * 0.14, 0, TAU);
      ctx.arc(-s * 0.52, -s * 0.66, s * 0.12, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffb42e';
      ctx.beginPath();
      ctx.moveTo(-s * 0.9, -s * 0.42);
      ctx.quadraticCurveTo(-s * 1.32, -s * 0.38, -s * 1.12, -s * 0.06);
      ctx.lineTo(-s * 0.88, -s * 0.18);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(-s * 0.7, -s * 0.38, s * 0.1, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.arc(-s * 0.73, -s * 0.38, s * 0.055, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#e8384a';
      ctx.beginPath();
      ctx.moveTo(-s * 0.1, -s * 0.1);
      ctx.quadraticCurveTo(s * 0.4, -s * (0.2 + fl * 0.9), s * 0.9, -s * (0.1 + fl * 1.1));
      ctx.quadraticCurveTo(s * 0.5, s * 0.1, -s * 0.1, s * 0.12);
      ctx.fill();
      ctx.fillStyle = '#2a6aff';
      ctx.beginPath();
      ctx.moveTo(s * 0.3, -s * 0.05);
      ctx.quadraticCurveTo(s * 0.6, -s * (0.1 + fl * 0.7), s * 0.9, -s * (0.1 + fl * 1.1));
      ctx.quadraticCurveTo(s * 0.6, s * 0.05, s * 0.3, s * 0.08);
      ctx.fill();
      ctx.restore();
    }

    function drawChest(ctx, c) {
      const s = c.s * c.sc;
      if (s <= 0.5) return;
      ctx.save();
      ctx.translate(c.x, c.y);
      if (c.lid > 0.3) rays(ctx, 0, -s * 0.5, s * 3.2, 14, t * 0.8, 'rgba(255,220,120,.6)', c.lid);
      const wg = ctx.createLinearGradient(0, -s * 0.5, 0, s * 0.5);
      wg.addColorStop(0, '#a8642e');
      wg.addColorStop(1, '#5a2e12');
      ctx.fillStyle = wg;
      rrect(ctx, -s, -s * 0.4, s * 2, s * 0.9, s * 0.12);
      ctx.fill();
      ctx.fillStyle = '#ffcf4d';
      ctx.fillRect(-s, -s * 0.4, s * 2, s * 0.1);
      ctx.fillRect(-s * 0.7, -s * 0.4, s * 0.14, s * 0.9);
      ctx.fillRect(s * 0.56, -s * 0.4, s * 0.14, s * 0.9);
      if (c.lid > 0.1) {
        const cg = ctx.createRadialGradient(0, -s * 0.45, 0, 0, -s * 0.45, s);
        cg.addColorStop(0, '#fff6b0');
        cg.addColorStop(1, '#e0a020');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.ellipse(0, -s * 0.42, s * 0.92, s * 0.25, 0, Math.PI, TAU);
        ctx.fill();
      }
      ctx.save();
      ctx.translate(0, -s * 0.4);
      ctx.scale(1, Math.cos(Math.min(1, c.lid) * 2.2));
      const lg = ctx.createLinearGradient(0, -s * 0.5, 0, 0);
      lg.addColorStop(0, '#c0783a');
      lg.addColorStop(1, '#6a3414');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(-s, 0);
      ctx.quadraticCurveTo(-s, -s * 0.55, 0, -s * 0.55);
      ctx.quadraticCurveTo(s, -s * 0.55, s, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffcf4d';
      ctx.fillRect(-s * 0.7, -s * 0.5, s * 0.14, s * 0.5);
      ctx.fillRect(s * 0.56, -s * 0.5, s * 0.14, s * 0.5);
      ctx.restore();
      ctx.fillStyle = '#ffe48a';
      rrect(ctx, -s * 0.13, -s * 0.45, s * 0.26, s * 0.3, s * 0.05);
      ctx.fill();
      ctx.restore();
    }

    function drawTentacle(ctx, g, tc) {
      const bx = g.w / 2 + tc.side * g.w * 0.36;
      const by = g.deck;
      const len = g.h * 0.42 * tc.k;
      const tipX = bx - tc.side * len * 0.55 + Math.sin(t * 3) * 10 * tc.k;
      const tipY = by - len * 0.85;
      const c1x = bx + tc.side * len * 0.25, c1y = by - len * 0.7;
      const segs = 22;
      for (let i = segs; i >= 0; i--) {
        const u = i / segs;
        const x = (1 - u) ** 2 * bx + 2 * (1 - u) * u * c1x + u * u * tipX;
        const y = (1 - u) ** 2 * by + 2 * (1 - u) * u * c1y + u * u * tipY;
        const r = g.h * 0.05 * (1 - u * 0.78) * Math.max(0.2, tc.k);
        const cg = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
        cg.addColorStop(0, '#e0a0ff');
        cg.addColorStop(1, '#5a1a98');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
        if (i % 2 === 0 && i < segs) {
          ctx.fillStyle = '#ffd0ee';
          ctx.beginPath();
          ctx.arc(x + tc.side * r * 0.5, y + r * 0.2, r * 0.3, 0, TAU);
          ctx.fill();
        }
      }
    }

    function drawWinnerTag(ctx, g) {
      if (!winnerTag) return;
      const k = Math.min(1, winnerTag.k);
      const sc = ease.outBack(k);
      ctx.save();
      ctx.translate(g.w / 2, Math.max(g.h * 0.2, 105));
      ctx.scale(sc, sc);
      rays(ctx, 0, 0, g.w * 0.6, 18, t * 0.5, 'rgba(255,220,120,.35)', 1);
      ctx.font = `900 ${clamp(g.w * 0.07, 22, 44)}px system-ui, "Malgun Gothic", sans-serif`;
      const name = fitText(ctx, winnerTag.name, g.w * 0.6);
      const tw = ctx.measureText(name).width + 70;
      const th = clamp(g.w * 0.11, 44, 70);
      ctx.fillStyle = '#8a1424';
      for (const sd of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(sd * tw / 2, -th * 0.3);
        ctx.lineTo(sd * (tw / 2 + th * 0.7), -th * 0.3);
        ctx.lineTo(sd * (tw / 2 + th * 0.45), th * 0.15);
        ctx.lineTo(sd * (tw / 2 + th * 0.7), th * 0.6);
        ctx.lineTo(sd * tw / 2, th * 0.6);
        ctx.fill();
      }
      const rg = ctx.createLinearGradient(0, -th / 2, 0, th / 2);
      rg.addColorStop(0, '#ff5a6a');
      rg.addColorStop(0.5, '#e01e3c');
      rg.addColorStop(1, '#a8102a');
      ctx.fillStyle = rg;
      ctx.shadowColor = 'rgba(0,0,0,.5)';
      ctx.shadowBlur = 20;
      rrect(ctx, -tw / 2, -th / 2, tw, th, 10);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ffd34d';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,.5)';
      ctx.shadowBlur = 6;
      ctx.fillText(name, 0, 2);
      ctx.font = `900 ${clamp(g.w * 0.03, 11, 16)}px system-ui, "Malgun Gothic", sans-serif`;
      ctx.fillStyle = '#ffe48a';
      ctx.fillText('☠ 오늘의 당첨 ☠', 0, -th / 2 - 14);
      ctx.restore();
    }

    function drawFlyingSword(ctx, g, f) {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      const L = g.L;
      const bw = L * 0.075;
      const bg = ctx.createLinearGradient(0, -bw, 0, bw);
      bg.addColorStop(0, '#f7fbff');
      bg.addColorStop(1, '#5d6676');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(-L * 0.75, 0);
      ctx.lineTo(-L * 0.6, -bw);
      ctx.lineTo(L * 0.32, -bw);
      ctx.lineTo(L * 0.32, bw);
      ctx.lineTo(-L * 0.6, bw);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e8b030';
      ctx.fillRect(L * 0.3, -bw * 3.2, bw * 1.3, bw * 6.4);
      ctx.fillStyle = f.color;
      rrect(ctx, L * 0.36, -bw * 0.9, L * 0.46, bw * 1.8, bw * 0.8);
      ctx.fill();
      ctx.fillStyle = '#f2b93a';
      ctx.beginPath();
      ctx.arc(L * 0.86, 0, bw * 1.4, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    function drawCannonball(ctx) {
      const { x, y, r } = ball;
      const bg = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
      bg.addColorStop(0, '#999');
      bg.addColorStop(1, '#111');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      if (rnd() < 0.8) fxBack.emit({ x, y, vx: rr(-10, 10), vy: rr(-10, 10), size: r * 0.9, grow: r * 2, life: 0.6, color: 'rgba(220,220,230,.5)', kind: 'glow', drag: 0.9 });
    }

    /* ---------- 루프 ---------- */
    loop(rt, (dt) => {
      t += dt;
      const ctx = view.ctx;
      const g = geo();
      if (!cam.init) { cam.x = cam.tx = g.w / 2; cam.y = cam.ty = g.h / 2; cam.init = true; }
      fx.update(dt);
      fxBack.update(dt);
      shake *= Math.exp(-dt * 7);
      flash = Math.max(0, flash - dt * 3);
      world.bolt = Math.max(0, world.bolt - dt * 2.5);
      const kc = 1 - Math.exp(-dt * 5);
      cam.z += (cam.tz - cam.z) * kc;
      cam.x += (cam.tx - cam.x) * kc;
      cam.y += (cam.ty - cam.y) * kc;
      world.roll = Math.sin(t * 0.9) * 0.012 + Math.sin(t * 2.2) * world.rollAmp;
      barrel.sqv += (-barrel.sq * 260 - barrel.sqv * 12) * dt;
      barrel.sq += barrel.sqv * dt;
      barrel.sq = clamp(barrel.sq, -0.4, 0.4);
      barrel.rot += barrel.spin * dt;
      pir.blink = (t % 3.4) < 0.12 ? 1 : 0;
      for (const s of swords) s.wob *= Math.exp(-dt * 5);
      if (ship && ship.flash > 0) ship.flash = Math.max(0, ship.flash - dt * 2);
      for (const s of slots) if (s.mark > 0 && s.fade) s.mark = Math.max(0, s.mark - dt * 0.7);

      ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      ctx.fillStyle = '#120c26';
      ctx.fillRect(0, 0, g.w, g.h);
      ctx.save();
      ctx.translate(g.w / 2 + (rnd() - 0.5) * shake, g.h / 2 + (rnd() - 0.5) * shake);
      ctx.rotate(world.roll);
      ctx.scale(cam.z, cam.z);
      ctx.translate(-cam.x, -cam.y);

      drawSky(ctx, g);
      if (ball) drawCannonball(ctx);
      if (tentacle) drawTentacle(ctx, g, tentacle);
      drawDeck(ctx, g);
      fxBack.draw(ctx);
      if (chest) drawChest(ctx, chest);

      ctx.save();
      const rat = barrel.rattle;
      ctx.translate(g.bx + (rnd() - 0.5) * rat * 6, g.bottom);
      ctx.rotate((rnd() - 0.5) * rat * 0.05);
      ctx.scale(1 + barrel.sq * 0.6, 1 - barrel.sq);
      ctx.translate(-g.bx, -g.bottom);
      const front = [];
      for (const s of swords) {
        const a = ang(s.slot.a);
        if (Math.cos(a) < 0) drawSwordAt(ctx, g, a, s.slot.v, 0, s.color, { wob: s.wob * Math.sin(t * 50), tilt: s.slot.tilt });
        else front.push(s);
      }
      drawBarrelTop(ctx, g);
      if (!pir.out) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(g.bx - g.R * 3, g.top - g.h, g.R * 6, g.h);
        ctx.ellipse(g.bx, g.top + 1, rOf(g, 0) * 0.86, rOf(g, 0) * E * 0.8, 0, 0, TAU);
        ctx.clip();
        const hr = g.R * 0.46;
        const py = g.top + hr * (1.05 - 1.6 * pir.pop) + Math.sin(t * 2) * 1.5;
        drawPirate(ctx, g.bx, py, hr, Math.sin(t * 1.3) * 0.05, { ...pir, full: false });
        ctx.restore();
      }
      drawBarrelRimFront(ctx, g);
      drawBarrelBody(ctx, g);
      front.sort((a, b) => Math.cos(ang(a.slot.a)) - Math.cos(ang(b.slot.a)));
      for (const s of front) drawSwordAt(ctx, g, ang(s.slot.a), s.slot.v, 0, s.color, { wob: s.wob * Math.sin(t * 50), tilt: s.slot.tilt });
      ctx.restore();

      if (active) {
        const a = ang(active.slot.a);
        const jx = active.jitter ? Math.sin(t * 13) * active.jitter : 0;
        const jy = active.jitter ? Math.cos(t * 11) * active.jitter : 0;
        const hh = drawSwordAt(ctx, g, a, active.slot.v, active.s, active.color, { jx, jy, tilt: active.slot.tilt });
        if (active.hand > 0) {
          ctx.save();
          ctx.globalAlpha = active.hand;
          drawGlove(ctx, hh.gx, hh.gy, hh.ang, hh.bw * 2.6, active.color);
          ctx.font = `900 ${clamp(g.w * 0.028, 11, 15)}px system-ui, "Malgun Gothic", sans-serif`;
          const label = fitText(ctx, active.name, 120);
          const lw = ctx.measureText(label).width + 20;
          const lx = clamp(hh.px + Math.cos(hh.ang) * 36, lw / 2 + 4, g.w - lw / 2 - 4);
          const ly = clamp(hh.py + Math.sin(hh.ang) * 36 - 16, 14, g.h - 14);
          ctx.fillStyle = 'rgba(15,10,30,.8)';
          rrect(ctx, lx - lw / 2, ly - 12, lw, 24, 12);
          ctx.fill();
          ctx.strokeStyle = active.color;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.fillStyle = '#fff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, lx, ly + 1);
          ctx.restore();
        }
      }
      for (const f of flyers) drawFlyingSword(ctx, g, f);
      if (parrot) drawParrot(ctx, parrot);
      if (pir.out) drawPirate(ctx, pir.x, pir.y, g.R * 0.46 * pir.scale, pir.rot, { ...pir, full: true });
      if (hat) { ctx.save(); ctx.translate(hat.x, hat.y); ctx.rotate(hat.rot); drawHat(ctx, 0, 0, g.R * 0.46); ctx.restore(); }
      fx.draw(ctx);
      ctx.restore();

      if (world.dark > 0) {
        ctx.fillStyle = `rgba(10,10,30,${world.dark * 0.45})`;
        ctx.fillRect(0, 0, g.w, g.h);
      }
      if (world.rain > 0) {
        ctx.strokeStyle = `rgba(190,210,255,${0.45 * world.rain})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (const d of rainDrops) {
          const x = ((d.x + t * 0.25) % 1) * g.w;
          const y = ((d.y + t * 1.8 * d.l) % 1) * g.h;
          ctx.moveTo(x, y);
          ctx.lineTo(x - 6, y + 16 * d.l);
        }
        ctx.stroke();
      }
      if (world.bolt > 0) {
        ctx.fillStyle = `rgba(220,230,255,${world.bolt * 0.6})`;
        ctx.fillRect(0, 0, g.w, g.h);
      }
      drawWinnerTag(ctx, g);
      if (flash > 0) {
        ctx.fillStyle = `rgba(${flashCol},${flash})`;
        ctx.fillRect(0, 0, g.w, g.h);
      }
      const vg = ctx.createRadialGradient(g.w / 2, g.h / 2, g.h * 0.3, g.w / 2, g.h / 2, g.h * 0.9);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, `rgba(${Math.round(30 + tension * 130)},0,12,${0.3 + tension * 0.3 * (0.7 + 0.3 * Math.sin(t * (3 + tension * 6)))})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, g.w, g.h);
    });

    /* ---------- 소리 ---------- */
    const clang = () => { beep(1760, 0.09, 0.1); beep(2637, 0.14, 0.06); tick(0.5); };
    const stabSnd = () => { thud(0.55); tick(0.45); };
    const rattleSnd = () => { tick(0.3); setTimeout(() => tick(0.2), 40); };

    /* ---------- 동작 ---------- */
    const setTension = (v) => { tension = v; hud.setTension(v); };
    const freeSlots = () => slots.filter((s) => !s.sword);
    function pickSlot() {
      const fs = freeSlots();
      fs.sort((a, b) => Math.cos(ang(b.a)) - Math.cos(ang(a.a)));
      return fs[Math.floor(rnd() * Math.min(fs.length, 9))];
    }

    async function rotateTo(slot, offset = rr(-0.55, 0.55)) {
      const target = -slot.a + offset;
      const from = barrel.rot;
      let diff = ((target - from) % TAU + TAU) % TAU;
      if (diff > Math.PI) diff -= TAU;
      if (Math.abs(diff) < 0.05) return;
      tick(0.15);
      await rt.tween(450 + Math.abs(diff) * 240, (k) => { barrel.rot = from + diff * k; }, ease.inOutCubic);
    }

    function focusSlot(slot, z = 1.3) {
      const g = geo();
      const p = pt(g, ang(slot.a), slot.v);
      cam.tz = z;
      cam.tx = lerp(g.w / 2, p.x, 0.6);
      cam.ty = lerp(g.h / 2, p.y - g.R * 0.3, 0.6);
    }
    function camReset() { const g = geo(); cam.tz = 1; cam.tx = g.w / 2; cam.ty = g.h / 2; }

    function chips(x, y, n = 18, power = 1) {
      fx.burst(x, y, { count: n, speed: 260 * power, colors: ['#c78550', '#8a5232', '#e8b888', '#5a3018'], kind: 'confetti', size: 3, g: 700, life: 1.1 });
      fx.burst(x, y, { count: 8, speed: 120 * power, colors: ['rgba(230,200,160,.6)'], kind: 'glow', size: 10, g: -20, life: 0.6 });
    }
    function emojiPop(e, x, y, size = 26) {
      fx.emit({ x, y, vy: -70, g: 0, drag: 0.95, life: 1.1, size, kind: 'emoji', text: e });
    }

    async function stab(person, { bounce = false, blind = false } = {}) {
      const slot = pickSlot();
      const color = colorOf(person);
      await rotateTo(slot);
      focusSlot(slot);
      active = { slot, color, name: person.name, s: 4.2, hand: 0, jitter: blind ? 7 : 0 };
      await rt.tween(440, (k) => { active.s = lerp(4.2, 1.5, k); active.hand = k; }, ease.outCubic);
      for (let i = 0; i < 2; i++) await rt.tween(130, (k) => { active.s = 1.5 + Math.sin(k * Math.PI) * 0.18; });
      await rt.tween(220, (k) => { active.s = lerp(1.5, 1.85, k); }, ease.outQuad);
      await rt.sleep(blind ? 380 : 120);
      const g = geo();
      const p = pt(g, ang(slot.a), slot.v);
      if (bounce) {
        await rt.tween(90, (k) => { active.s = lerp(1.85, 0.3, k); }, ease.inQuad);
        clang();
        shake = 9;
        fx.burst(p.x, p.y, { count: 28, speed: 340, colors: ['#ffffff', '#ffe28a', '#ffb02e'], kind: 'spark', life: 0.5 });
        fx.ring(p.x, p.y, 'rgba(255,240,200,.9)', 6, 260, 0.35, 3);
        barrel.sqv += 3;
        const d = swordDir(ang(slot.a), slot.tilt);
        const x0 = p.x + d.x * g.L * 0.6, y0 = p.y + d.y * g.L * 0.6;
        const vx = (d.x >= 0 ? 1 : -1) * rr(260, 380), vy = -rr(420, 560);
        const f = { x: x0, y: y0, rot: Math.atan2(d.y, d.x), color };
        const r0 = f.rot, vr = rr(14, 22) * Math.sign(vx);
        active = null;
        flyers.push(f);
        emojiPop('💢', p.x, p.y - 20, 30);
        await rt.tween(1000, (k) => {
          const s = k * 1.0;
          f.x = x0 + vx * s;
          f.y = y0 + vy * s + 0.5 * 1300 * s * s;
          f.rot = r0 + vr * s;
        });
        flyers.splice(flyers.indexOf(f), 1);
        return null;
      }
      await rt.tween(85, (k) => { active.s = lerp(1.85, 0, k); }, ease.inQuad);
      stabSnd();
      shake = 6;
      barrel.sqv += 4.5;
      chips(p.x, p.y, 16);
      fx.ring(p.x, p.y, 'rgba(255,230,190,.8)', 4, 160, 0.3, 2);
      const sw = { slot, color, wob: 1 };
      slot.sword = sw;
      slot.mark = 0;
      swords.push(sw);
      await rt.tween(260, (k) => { active.hand = 1 - k; });
      active = null;
      return sw;
    }

    async function rattle(ms, amp = 1, popTo = null) {
      const p0 = pir.pop;
      let last = 0;
      await rt.tween(ms, (k, raw) => {
        barrel.rattle = amp * Math.sin(raw * Math.PI);
        if (popTo != null) pir.pop = lerp(p0, popTo, Math.sin(raw * Math.PI));
        if (raw - last > 0.07) { last = raw; rattleSnd(); }
      });
      barrel.rattle = 0;
      pir.pop = p0;
    }

    /* ---------- 장면 이벤트 ---------- */
    async function sceneEvent(ev, person) {
      const g = geo();
      ui.say(ev.emoji, ev.text);
      ui.log(ev.emoji, ev.text);
      switch (ev.id) {
        case 'peek': {
          cam.tz = 1.4; cam.tx = g.bx; cam.ty = g.top;
          pir.expr = 'scared';
          await rt.tween(900, (k) => { pir.pop = lerp(0.36, 0.66, ease.outCubic(k)); });
          for (const lk of [-1, 1, -1, 1]) {
            await rt.tween(240, (k) => { pir.look = lerp(-lk, lk, ease.inOutCubic(k)); });
            await rt.sleep(150);
          }
          emojiPop('👀', g.bx + g.R * 0.7, g.top - g.R * 0.5, 30);
          pir.sweat = 1;
          await rt.sleep(400);
          tick(0.4);
          await rt.tween(180, (k) => { pir.pop = lerp(0.66, 0.22, k); });
          pir.look = 0; pir.expr = 'calm'; pir.sweat = 0;
          await rt.tween(220, (k) => { pir.pop = lerp(0.22, 0.36, k); });
          camReset();
          return;
        }
        case 'parrot': {
          const target = swords[Math.floor(rnd() * swords.length)];
          if (!target) return;
          await rotateTo(target.slot, rr(-0.4, 0.4));
          const a = ang(target.slot.a);
          const base = pt(g, a, target.slot.v);
          const d = swordDir(a, target.slot.tilt);
          const pomX = base.x + d.x * g.L * 0.83;
          const pomY = base.y + d.y * g.L * 0.83;
          const fromRight = rnd() < 0.5;
          parrot = { x: fromRight ? g.w + 60 : -60, y: g.h * 0.15, s: g.R * 0.34, dir: fromRight ? 1 : -1, tilt: 0 };
          const x0 = parrot.x, y0 = parrot.y;
          beep(1400, 0.06, 0.08); setTimeout(() => beep(1700, 0.08, 0.08), 90);
          ui.say('🦜', '"꽥! 반짝이는 칼이다! 꽥꽥!"');
          await rt.tween(1300, (k) => {
            parrot.x = lerp(x0, pomX + parrot.dir * parrot.s * 0.9, ease.outCubic(k));
            parrot.y = lerp(y0, pomY - parrot.s * 0.3, ease.inOutCubic(k)) - Math.sin(k * Math.PI) * g.h * 0.08;
          });
          tick(0.5);
          target.slot.sword = null;
          swords.splice(swords.indexOf(target), 1);
          const f = { x: pomX - d.x * g.L * 0.55, y: pomY - d.y * g.L * 0.55, rot: Math.atan2(d.y, d.x), color: target.color };
          flyers.push(f);
          chips(base.x, base.y, 8, 0.6);
          const fx0 = f.x, fy0 = f.y, px0 = parrot.x, py0 = parrot.y;
          await rt.tween(350, (k) => { const m = g.L * 0.9 * ease.outCubic(k); f.x = fx0 + d.x * m; f.y = fy0 + d.y * m; parrot.x = px0 + d.x * m; parrot.y = py0 + d.y * m; });
          const px1 = parrot.x, py1 = parrot.y, offx = f.x - px1, offy = f.y - py1, r0 = f.rot;
          beep(1500, 0.06, 0.08); setTimeout(() => beep(1900, 0.1, 0.08), 90);
          await rt.tween(1400, (k) => {
            const tx = parrot.dir > 0 ? g.w + 160 : -160;
            parrot.x = lerp(px1, tx, ease.inCubic(k));
            parrot.y = lerp(py1, -g.h * 0.15, ease.inQuad(k));
            parrot.tilt = -0.3 * k;
            f.x = parrot.x + offx * (1 - k * 0.5);
            f.y = parrot.y + offy * (1 - k * 0.5) + parrot.s * 0.4 * k;
            f.rot = lerp(r0, Math.PI * (parrot.dir > 0 ? 0 : 1), k);
          });
          flyers.splice(flyers.indexOf(f), 1);
          parrot = null;
          ui.say('🦜', '칼을 빼앗겼다! 구멍 하나가 다시 비었다');
          return;
        }
        case 'wave': {
          splash(0.5);
          world.wave = 1.4;
          for (let i = 0; i < 46; i++) fxBack.emit({ x: rr(0, g.w), y: g.deck - g.h * 0.08, vx: rr(-60, 60), vy: -rr(150, 420), g: 700, size: rr(2, 5), life: 1.2, color: 'rgba(200,230,255,.9)', kind: 'dot' });
          pir.expr = 'scared';
          await rt.tween(2400, (k, raw) => {
            world.rollAmp = 0.11 * Math.sin(raw * Math.PI);
            barrel.slide = Math.sin(raw * Math.PI * 2) * g.R * 0.35 * Math.sin(raw * Math.PI);
            barrel.rattle = 0.4 * Math.sin(raw * Math.PI);
            pir.pop = 0.36 + Math.sin(raw * Math.PI * 4) * 0.06;
          });
          world.rollAmp = 0; barrel.slide = 0; barrel.rattle = 0; world.wave = 0.3; pir.expr = 'calm'; pir.pop = 0.36;
          return;
        }
        case 'treasure': {
          chest = { x: g.bx + (rnd() < 0.5 ? -1 : 1) * g.R * 1.9, y: g.bottom - g.h * 0.02, s: g.R * 0.5, sc: 0, lid: 0 };
          thud(0.4);
          await rt.tween(500, (k) => { chest.sc = ease.outBack(k); });
          await rt.sleep(250);
          beep(988, 0.1, 0.1); setTimeout(() => beep(1318, 0.2, 0.1), 110);
          await rt.tween(600, (k) => { chest.lid = ease.outBack(k); });
          fx.burst(chest.x, chest.y - chest.s * 0.5, { count: 46, speed: 420, colors: ['#ffe14d', '#ffcf2e', '#fff6b0'], kind: 'star', size: 5, g: 600, life: 1.4, angle: -Math.PI / 2, spread: 1.6 });
          for (let i = 0; i < 6; i++) emojiPop(['💰', '💎', '🪙'][i % 3], chest.x + rr(-30, 30), chest.y - chest.s, 22);
          ui.say('💰', `${person.name}, 행운의 금화를 주웠다! (하지만 위험은 그대로…)`);
          await rt.sleep(1300);
          await rt.tween(400, (k) => { chest.sc = 1 - k; });
          chest = null;
          return;
        }
        case 'cannon': {
          ship = { x: rnd() < 0.5 ? 0.2 : 0.8, flash: 0 };
          await rt.sleep(600);
          ship.flash = 1;
          boom(0.6);
          shake = 6;
          await rt.sleep(250);
          const sxp = ship.x * g.w, syp = g.horizon - g.h * 0.02;
          const ex = ship.x < 0.5 ? g.w * 0.85 : g.w * 0.15;
          ball = { x: sxp, y: syp, r: 3 };
          await rt.tween(1200, (k) => {
            ball.x = lerp(sxp, ex, k);
            ball.y = lerp(syp, g.deck - g.h * 0.04, k) - Math.sin(k * Math.PI) * g.h * 0.35;
            ball.r = lerp(3, g.R * 0.14, k);
          });
          splash(0.6);
          shake = 12;
          for (let i = 0; i < 50; i++) fxBack.emit({ x: ball.x + rr(-10, 10), y: ball.y, vx: rr(-80, 80), vy: -rr(200, 600), g: 900, size: rr(2, 6), life: 1.4, color: 'rgba(210,235,255,.95)', kind: 'dot' });
          ball = null;
          pir.expr = 'shock';
          await rt.tween(260, (k) => { pir.pop = lerp(0.36, 0.55, ease.outBack(k)); });
          emojiPop('❗', g.bx + g.R * 0.5, g.top - g.R * 0.5, 34);
          await rt.sleep(500);
          await rt.tween(260, (k) => { pir.pop = lerp(0.55, 0.36, k); });
          pir.expr = 'calm';
          ship = null;
          return;
        }
        case 'storm': {
          await rt.tween(700, (k) => { world.dark = k; world.rain = k; });
          for (let i = 0; i < 2; i++) {
            world.bolt = 1;
            boom(0.5);
            shake = 8;
            pir.expr = 'scared';
            await rt.sleep(700);
          }
          await rt.tween(800, (k) => { world.dark = 1 - k; world.rain = 1 - k; });
          pir.expr = 'calm';
          return;
        }
        case 'kraken': {
          tentacle = { side: rnd() < 0.5 ? -1 : 1, k: 0 };
          splash(0.4);
          await rt.tween(700, (k) => { tentacle.k = ease.outBack(k); });
          ui.say('🐙', '촉수가 술통을 휘감아 빙글빙글~ 어지러워!');
          barrel.spin = 9;
          pir.expr = 'dizzy';
          for (let i = 0; i < 8; i++) { tick(0.2); await rt.sleep(150); }
          barrel.spin = 0;
          await rt.tween(500, (k) => { tentacle.k = 1 - k; });
          tentacle = null;
          await rt.sleep(400);
          pir.expr = 'calm';
          return;
        }
        case 'map': {
          const fs = freeSlots().filter((s) => Math.cos(ang(s.a)) > 0.15);
          const picks = fs.sort(() => rnd() - 0.5).slice(0, 3);
          for (const s of picks) { s.mark = 1; s.fade = false; }
          tick(0.3);
          await hud.card('🗺️', '보물지도 발견!', 'X 표시가 된 구멍이 위험하다는데… 믿어도 될까?', 1900, 'rgba(255,200,120,.6)');
          for (const s of picks) s.fade = true;
          return;
        }
        case 'hiccup': {
          cam.tz = 1.3; cam.tx = g.bx; cam.ty = g.top;
          for (let i = 0; i < 3; i++) {
            pir.expr = 'shock';
            beep(520 + i * 60, 0.08, 0.1);
            barrel.sqv += 2;
            await rt.tween(160, (k) => { pir.pop = lerp(0.36, 0.52, ease.outQuad(k)); });
            emojiPop('🫧', g.bx + rr(-20, 20), g.top - g.R * 0.6, 22);
            await rt.tween(220, (k) => { pir.pop = lerp(0.52, 0.36, ease.inQuad(k)); });
            pir.expr = 'calm';
            await rt.sleep(300);
          }
          ui.say('🍺', '딸꾹… 깜짝이야! 아직은 괜찮다');
          camReset();
          return;
        }
        default:
      }
    }

    async function nearMiss() {
      const g = geo();
      ui.say('😱', '덜컹덜컹! 튀어나온다…?!');
      heartbeat(0.3);
      pir.expr = 'shock';
      cam.tz = 1.25; cam.tx = g.bx; cam.ty = g.top + g.BH * 0.2;
      await rattle(1300, 1.6, 0.5);
      shake = 4;
      pir.expr = 'calm';
      ui.say('😮‍💨', '…휴, 아니었다!');
      camReset();
      await rt.sleep(400);
    }

    async function launch(person) {
      const g = geo();
      ui.say('💀', '…응? 술통에서 이상한 소리가…');
      await rt.sleep(500);
      cam.tz = 1.35; cam.tx = g.bx; cam.ty = g.top + g.BH * 0.25;
      pir.expr = 'shock';
      for (let i = 0; i < 3; i++) { heartbeat(0.35); await rattle(320 + i * 60, 1 + i * 0.6, 0.35 + i * 0.08); await rt.sleep(160); }
      barrel.sq = 0.3; barrel.sqv = 0;
      await rt.sleep(150);
      boom(0.95);
      thud(0.8);
      flash = 0.9; flashCol = '255,245,220';
      shake = 26;
      camReset();
      barrel.sqv = -9;
      pir.out = true;
      pir.hat = false;
      const hr = g.R * 0.46;
      pir.x = g.bx; pir.y = g.top; pir.rot = 0; pir.scale = 1;
      hat = { x: g.bx, y: g.top - hr * 0.6, rot: 0 };
      fx.ring(g.bx, g.top, 'rgba(255,240,200,1)', 10, 700, 0.6, 6);
      fx.ring(g.bx, g.top, 'rgba(255,180,90,.9)', 10, 420, 0.8, 4);
      chips(g.bx, g.top, 50, 1.8);
      fx.burst(g.bx, g.top, { count: 130, speed: 650, colors: NEON, kind: 'confetti', size: 5, g: 600, life: 2.4, angle: -Math.PI / 2, spread: Math.PI * 0.9 });
      fx.burst(g.bx, g.top, { count: 18, speed: 160, colors: ['rgba(240,230,220,.7)'], kind: 'glow', size: 30, g: -30, life: 1.4 });
      for (const s of swords) s.wob = 3;
      ui.say('🏴‍☠️', `펑!!! 해적이 튀어나왔다! ${person.name} 당첨!`);
      ui.log('🏴‍☠️', `${person.name}의 칼에 해적 발사!`, { win: true, text: '당첨' });
      const hx = (rnd() < 0.5 ? -1 : 1) * g.w * rr(0.18, 0.3);
      await rt.tween(1100, (k) => {
        pir.y = lerp(g.top, g.h * 0.42, ease.outCubic(k));
        pir.x = g.bx + Math.sin(k * 3) * g.R * 0.3;
        pir.rot = k * TAU * 2.2;
        pir.scale = 1 + k * 0.3;
        hat.x = g.bx + hx * k;
        hat.y = lerp(g.top - hr * 0.6, g.h * 0.08, ease.outCubic(k));
        hat.rot = -k * TAU * 3;
      });
      pir.expr = 'dizzy';
      fanfare();
      winnerTag = { name: person.name, k: 0 };
      rt.tween(600, (k) => { winnerTag.k = k; }).catch(() => {});
      fx.burst(pir.x, pir.y, { count: 40, speed: 300, colors: ['#ffe14d', '#fff', '#ffb02e'], kind: 'star', size: 5, g: 200, life: 1.5 });
      const r1 = pir.rot;
      await rt.tween(900, (k) => { pir.rot = r1 + 0.6 * ease.outCubic(k); hat.y += 0.4; hat.rot += 0.04; });
      const y1 = pir.y, x1 = pir.x, hy1 = hat.y, hx1 = hat.x, rr1 = pir.rot % TAU;
      await rt.tween(800, (k) => {
        const e = ease.inQuad(k);
        pir.y = lerp(y1, g.top + hr * 1.1, e);
        pir.x = lerp(x1, g.bx, e);
        pir.rot = lerp(rr1, Math.PI * 3, k);
        pir.scale = lerp(1.3, 1, k);
        hat.y = lerp(hy1, g.bottom - hr * 0.2, e);
        hat.x = lerp(hx1, g.bx + g.R * 1.5 * Math.sign(hx), e);
      });
      thud(0.6);
      shake = 10;
      barrel.sqv += 5;
      chips(g.bx, g.top, 20, 1);
      emojiPop('💫', g.bx, g.top - g.R * 0.3, 34);
      await ui.banner('☠️ 당첨!', 1500, 'gold');
      await rt.sleep(300);
    }

    /* ---------- 진행 ---------- */
    let finished = false;
    const run = async () => {
      startBtn.hidden = true;
      ui.speedBtn.hidden = false;
      const n = participants.length;
      const plan = planTurns(participants, { minT: 5, maxT: n > 2 ? 11 : 9 });
      hud.show();
      setTension(0.05);
      const pool = [];
      const refill = () => { for (const e of SCENE_EVENTS.slice().sort(() => rnd() - 0.5)) pool.push(e); };
      refill();
      ui.say('🏴‍☠️', `${n}명의 선원! 차례대로 술통에 칼을 꽂는다`);
      await ui.banner('⚔️ 칼을 꽂아라!', 1300, 'gold');
      let lastEvTurn = -2;
      for (let k = 0; k < plan.T; k++) {
        const tr = plan.turns[k];
        const person = tr.person;
        if (tr.ev && (tr.ev.type === 'angel' || tr.ev.type === 'skip')) {
          hud.setTurn(k, tr.ev.otherPerson, [], '다음 차례…?');
          await rt.sleep(500);
        }
        if (tr.ev) {
          ui.log(TURN_EMOJI[tr.ev.type], `${TURN_NAME[tr.ev.type]} → ${person.name}`);
          await hud.turnEvent(tr.ev, person);
        }
        hud.setTurn(k, person, plan.queue(k));
        setTension(tensionAt(k));
        ui.say('🗡️', `${person.name}의 차례! 어느 구멍에 꽂을까…`);
        await rt.sleep(250);
        let undoBlind = null;
        if (tr.flair) {
          ui.log(['😰', '🙏', '🙈', '📣'][['hesitate', 'pray', 'blind', 'cheer'].indexOf(tr.flair)], `${person.name}: ${{ hesitate: '망설임 카운트다운', pray: '간절한 기도', blind: '눈 감고 찌르기', cheer: '응원단 등장' }[tr.flair]}`);
          undoBlind = await hud.flair(tr.flair, person);
          if (undoBlind) ui.say('🙈', `${person.name}, 눈을 감고 찌른다!`);
        }
        let bounce = false;
        if (k > 0 && k - lastEvTurn > 1 && rnd() < 0.45) {
          if (!pool.length) refill();
          let ev = pool.shift();
          if (ev.id === 'parrot' && swords.length < 2) { pool.push(ev); ev = pool.shift(); }
          lastEvTurn = k;
          if (ev.id === 'bounce') { bounce = true; ui.say(ev.emoji, ev.text); ui.log(ev.emoji, `${person.name}: ${ev.text}`); }
          else await sceneEvent(ev, person);
        }
        if (bounce) {
          await stab(person, { bounce: true, blind: !!undoBlind });
          ui.say('😅', `${person.name}, 다시 한 번!`);
          await rt.sleep(300);
        }
        await stab(person, { blind: !!undoBlind });
        if (undoBlind) await undoBlind();
        hud.bump();
        if (k === plan.T - 1) {
          setTension(1);
          await launch(person);
          if (!finished) { finished = true; finish({ id: plan.winner.id, name: plan.winner.name }); }
          return;
        }
        ui.log('🗡️', `${person.name} 무사 통과 (칼 ${swords.length}개)`);
        const late = k / Math.max(1, plan.T - 1);
        if (k >= 2 && rnd() < 0.12 + late * 0.28) await nearMiss();
        else {
          const g = geo();
          emojiPop(['😮‍💨', '😅', '👍', '🍀'][Math.floor(rnd() * 4)], g.bx + rr(-g.R, g.R), g.top - g.R * 0.2, 26);
          ui.say('😮‍💨', `${person.name} 휴~ 살았다!`);
          await rt.sleep(350);
        }
        camReset();
      }
    };

    ui.say('🏴‍☠️', '차례대로 술통에 칼을 꽂습니다. 해적을 튀어나오게 한 사람이 당첨!');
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
