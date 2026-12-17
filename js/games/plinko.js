// 플링코: 공이 핀에 튕기며 떨어져 이름 칸에 들어간다.
// 칸이 12개를 넘으면 조별로 나눠 여러 단계로 진행 (100명 → 조 추첨 → 조 안에서 이름 추첨).
// 당첨자는 시작 순간 crypto 로 정하고, 공의 경로는 그 칸으로 가는 무작위 경로를 매 단계 새로 만든다.
// 이벤트(번개, 웜홀, 멀티볼, 되감기...)는 실제로 공의 위치를 바꾸지만 항상 도착 가능한 범위 안에서만 바꾼다.
import { randomInt, shuffle } from '../random.js';
import { unlockAudio, tick, fanfare, beep, boom, thud } from '../fx.js';
import {
  createRuntime, setupCanvas, loop, gameShell, Particles, ease, lerp, clamp, rnd, rr,
  TAU, NEON, emojiAt, rrect, fitText, rays, star,
} from './kit.js';

const MAX_SLOTS = 12;
const ROWS = 12; // 짝수여야 함

/* ---------- 이벤트 ---------- */
const EVENTS = [
  { id: 'lightning', emoji: '⚡', name: '번개 핀', text: '번개 핀 직격! 공이 순간이동!' },
  { id: 'wormhole', emoji: '🌀', name: '웜홀', text: '웜홀 발견! 공이 다른 차원으로 빨려 들어간다' },
  { id: 'bomb', emoji: '💣', name: '폭탄 핀', text: '폭탄 핀 쾅! 공이 하늘로 튀어 오른다' },
  { id: 'freeze', emoji: '❄️', name: '빙결 핀', text: '빙결 핀! 공이 얼음 속에 갇혔다' },
  { id: 'shatter', emoji: '💥', name: '핀 파괴', text: '핀이 산산조각! 공의 위력이 대단하다' },
  { id: 'jackpot', emoji: '🎰', name: '잭팟 핀', text: '잭팟 핀! 코인이 쏟아진다' },
  { id: 'fire', emoji: '🔥', name: '파이어볼', text: '공에 불이 붙었다! 파이어볼 모드' },
  { id: 'rainbow', emoji: '🌈', name: '무지개 공', text: '무지개 공 각성! 행운의 기운이 느껴진다' },
  { id: 'bubble', emoji: '🫧', name: '비눗방울', text: '비눗방울에 갇혀 둥실 떠오른다' },
  { id: 'rocket', emoji: '🚀', name: '로켓 낙하', text: '로켓 부스터 점화! 초고속 낙하' },
  { id: 'ghost', emoji: '👻', name: '투명화', text: '공이 사라졌다?! 투명화 상태' },
  { id: 'rewind', emoji: '⏪', name: '되감기', text: '시간 되감기! 공이 거꾸로 올라간다' },
  { id: 'multiball', emoji: '🎱', name: '멀티볼', text: '멀티볼! 공이 3개로 분열… 진짜는 하나뿐' },
  { id: 'shuffle', emoji: '🔀', name: '칸 셔플', text: '칸 셔플 발동! 이름 위치가 뒤섞인다' },
  { id: 'magnet', emoji: '🧲', name: '자석', text: '자석 등장! 공을 끌어당긴다… 과연?' },
  { id: 'disco', emoji: '🪩', name: '디스코 타임', text: '디스코 타임! 핀들이 춤을 춘다' },
  { id: 'giant', emoji: '🍄', name: '거대화', text: '공이 거대해졌다! 핀이 흔들린다' },
  { id: 'gravity', emoji: '🌙', name: '저중력', text: '저중력 구역! 공이 붕- 떠오른다' },
];
const LATE_EVENTS = ['shuffle', 'magnet'];
const ENDINGS = [
  { id: 'fakebounce', emoji: '🏀', text: '들어갔다… 가 튕겨 나왔다?! 옆 칸으로!' },
  { id: 'slowmo', emoji: '🐌', text: '슬로우 모션… 두근… 두근…' },
  { id: 'wobble', emoji: '😱', text: '칸막이 위에서 아슬아슬하게 흔들린다!' },
];

function splitGroups(list) {
  if (list.length <= MAX_SLOTS) return null;
  const g = Math.min(MAX_SLOTS, Math.ceil(list.length / MAX_SLOTS));
  const groups = Array.from({ length: g }, () => []);
  list.forEach((p, i) => groups[i % g].push(p));
  return groups;
}

export default {
  id: 'plinko',
  name: '플링코',
  icon: '🔮',
  description: '네온 핀 사이로 튕기며 떨어지는 공. 번개, 웜홀, 멀티볼까지!',
  minPlayers: 2,

  mount(el, { participants, finish }) {
    const rt = createRuntime();
    const ui = gameShell(rt, el, {
      cls: 'gm-plinko',
      controls: '<button class="btn neon big" id="pl-start">🔮 공 떨어뜨리기!</button>',
      logEmpty: '🔮 플링코 기록이 여기에 쌓입니다',
    });
    const startBtn = ui.q('#pl-start');
    const fx = new Particles();
    const bgOrbs = Array.from({ length: 26 }, () => ({ x: rnd(), y: rnd(), r: rr(20, 90), s: rr(0.01, 0.04), c: NEON[Math.floor(rnd() * NEON.length)] }));

    /* ---------- 상태 ---------- */
    let slots = [];          // [{label, sub, members:[participants], color}]
    let S = 2;
    let stageNo = 1;
    let stageTotal = 1;
    let geo = null;
    const pegHit = new Map(); // "r,q" -> 시각
    const pegSpecial = new Map(); // "r,q" -> {emoji, color}
    const broken = new Set();
    let disco = 0;
    let slotGlow = -1;
    let slotGlowT = 0;
    let slowmo = 0;
    let shakeAmp = 0;
    let t = 0;
    const cam = { x: 0, y: 0, z: 1, tz: 1, tx: 0, ty: 0 };
    let launcherX = null;
    let magnet = null;
    let portals = [];
    let bolt = null;
    const balls = []; // {x,y,r,rot,alpha,scale,fire,rainbow,trail:[],decoy,ice,bubble}
    let labelAnim = null; // 칸 셔플 애니메이션

    const view = setupCanvas(rt, ui.scene, ui.canvas, () => { geo = null; });

    function layout() {
      const { w, h } = view;
      const launch = h * 0.11;
      const slotH = Math.max(54, h * 0.17);
      const top = launch + h * 0.06;
      const bottom = h - slotH - 10;
      const rowH = (bottom - top) / ROWS;
      const dx = Math.min((w * 0.9) / S, rowH * 2.2, 150);
      const left = w / 2 - ((S - 1) * dx) / 2;
      const pegR = clamp(dx * 0.07, 3, 7);
      const ballR = clamp(dx * 0.17, 6, 15);
      geo = { w, h, launch, slotH, top, bottom, rowH, dx, left, pegR, ballR, slotTop: bottom + 6 };
      cam.x = cam.tx = w / 2;
      cam.y = cam.ty = h / 2;
      return geo;
    }
    const G = () => geo || layout();
    const pegX = (q) => G().left + (q * G().dx) / 2;
    const pegY = (r) => G().top + r * G().rowH + G().rowH * 0.5;
    const contactY = (r) => pegY(r) - G().pegR - G().ballR * 0.9;
    const slotX = (i) => G().left + i * G().dx;
    const lo = (r) => (r % 2 === 0 ? 0 : 1);
    const hi = (r) => (r % 2 === 0 ? 2 * (S - 1) : 2 * (S - 1) - 1);

    /** (r,p)에서 출발해 row ROWS 에서 end 에 도착하는 무작위 경로 */
    function planPath(r0, p0, end) {
      const path = [];
      path[r0] = p0;
      let p = p0;
      for (let r = r0; r < ROWS; r++) {
        const remain = ROWS - (r + 1);
        const opts = [p - 1, p + 1].filter((np) => np >= lo(r + 1) && np <= hi(r + 1) && Math.abs(np - end) <= remain);
        p = opts.length === 2 ? opts[randomInt(2)] : opts[0];
        path[r + 1] = p;
      }
      return path;
    }
    const reachable = (r, p, end) => p >= lo(r) && p <= hi(r) && (p - r) % 2 === 0 && Math.abs(p - end) <= ROWS - r;

    /* ---------- 그리기 ---------- */
    function drawBackground(ctx) {
      const { w, h } = view;
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#1a0f45');
      g.addColorStop(0.55, '#0c0726');
      g.addColorStop(1, '#05030f');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // 흐르는 빛 구슬
      ctx.globalCompositeOperation = 'lighter';
      for (const o of bgOrbs) {
        const x = ((o.x + t * o.s) % 1.2 - 0.1) * w;
        const y = (o.y + Math.sin(t * 0.3 + o.r) * 0.03) * h;
        const rg = ctx.createRadialGradient(x, y, 0, x, y, o.r);
        rg.addColorStop(0, `${o.c}22`);
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(x, y, o.r, 0, TAU);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      // 원근 격자 바닥
      ctx.strokeStyle = 'rgba(123,107,255,.10)';
      ctx.lineWidth = 1;
      const hy = h * 0.62;
      for (let i = -12; i <= 12; i++) {
        ctx.beginPath();
        ctx.moveTo(w / 2 + i * 18, hy);
        ctx.lineTo(w / 2 + i * w * 0.12, h);
        ctx.stroke();
      }
      for (let k = 0; k < 8; k++) {
        const y = hy + (h - hy) * ((k + (t * 0.4) % 1) / 8) ** 2;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    }

    function drawBoard(ctx) {
      const g = G();
      const bx = g.left - g.dx * 0.62;
      const bw = (S - 1) * g.dx + g.dx * 1.24;
      const by = g.top - g.rowH * 0.4;
      const bh = g.h - by - 4;
      // 유리판
      ctx.save();
      rrect(ctx, bx, by, bw, bh, 22);
      const gl = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
      gl.addColorStop(0, 'rgba(255,255,255,.07)');
      gl.addColorStop(0.5, 'rgba(255,255,255,.02)');
      gl.addColorStop(1, 'rgba(255,255,255,.06)');
      ctx.fillStyle = gl;
      ctx.fill();
      const edge = ctx.createLinearGradient(bx, by, bx + bw, by);
      edge.addColorStop(0, '#ff3d8b');
      edge.addColorStop(0.5, '#7b6bff');
      edge.addColorStop(1, '#29d3ff');
      ctx.strokeStyle = edge;
      ctx.lineWidth = 2.5;
      ctx.shadowColor = '#7b6bff';
      ctx.shadowBlur = 18;
      ctx.stroke();
      ctx.restore();
      // 유리 반사광
      ctx.save();
      rrect(ctx, bx, by, bw, bh, 22);
      ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,.04)';
      ctx.beginPath();
      ctx.moveTo(bx + bw * 0.1, by);
      ctx.lineTo(bx + bw * 0.32, by);
      ctx.lineTo(bx + bw * 0.12, by + bh);
      ctx.lineTo(bx - bw * 0.1, by + bh);
      ctx.fill();
      ctx.restore();

      // 핀
      for (let r = 0; r < ROWS; r++) {
        for (let q = lo(r); q <= hi(r); q += 2) {
          const key = `${r},${q}`;
          if (broken.has(key)) continue;
          const x = pegX(q);
          const y = pegY(r);
          const hitAge = t - (pegHit.get(key) ?? -9);
          const glow = Math.max(0, 1 - hitAge * 2.2);
          const sp = pegSpecial.get(key);
          let col = '#9fe8ff';
          if (disco > 0) col = NEON[(r + q + Math.floor(t * 8)) % NEON.length];
          if (sp) col = sp.color;
          const wave = 0.5 + 0.5 * Math.sin(t * 2 + r * 0.5 + q * 0.3);
          const halo = g.pegR * (2.6 + glow * 4 + wave * 0.6);
          const rg = ctx.createRadialGradient(x, y, 0, x, y, halo);
          rg.addColorStop(0, hexA(col, 0.55 + glow * 0.4));
          rg.addColorStop(1, hexA(col, 0));
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(x, y, halo, 0, TAU);
          ctx.fill();
          ctx.fillStyle = glow > 0.05 ? '#fff' : col;
          ctx.beginPath();
          ctx.arc(x, y, g.pegR * (1 + glow * 0.5), 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,.85)';
          ctx.beginPath();
          ctx.arc(x - g.pegR * 0.3, y - g.pegR * 0.3, g.pegR * 0.35, 0, TAU);
          ctx.fill();
          if (sp) emojiAt(ctx, sp.emoji, x, y - g.pegR - 10 - Math.sin(t * 5) * 2, 16);
        }
      }
    }

    function drawSlots(ctx) {
      const g = G();
      const w = g.dx;
      for (let i = 0; i < S; i++) {
        const s = slots[i];
        let x = slotX(i);
        if (labelAnim) {
          const from = labelAnim.from.get(s);
          x = lerp(slotX(from), slotX(i), labelAnim.k) + Math.sin(labelAnim.k * Math.PI) * (i % 2 ? -1 : 1) * 0;
        }
        const top = g.slotTop;
        const hh = g.slotH - 14;
        const lit = slotGlow === i ? Math.max(0, 1 - (t - slotGlowT) * 0.2) : 0;
        const col = s.color;
        // 칸
        const sg = ctx.createLinearGradient(0, top, 0, top + hh);
        sg.addColorStop(0, hexA(col, 0.18 + lit * 0.6));
        sg.addColorStop(1, hexA(col, 0.55 + lit * 0.4));
        ctx.fillStyle = sg;
        rrect(ctx, x - w / 2 + 3, top, w - 6, hh, 10);
        ctx.fill();
        ctx.strokeStyle = hexA(col, 0.9);
        ctx.lineWidth = 1.5;
        ctx.shadowColor = col;
        ctx.shadowBlur = 10 + lit * 30;
        ctx.stroke();
        ctx.shadowBlur = 0;
        // 칸막이 핀
        ctx.fillStyle = 'rgba(255,255,255,.75)';
        ctx.fillRect(x - w / 2 - 1, top - 10, 2, 14);
        // 글자
        ctx.save();
        ctx.fillStyle = '#fff';
        ctx.shadowColor = 'rgba(0,0,0,.6)';
        ctx.shadowBlur = 4;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const fs = clamp(w * 0.2, 10, 17);
        ctx.font = `800 ${fs}px system-ui, "Malgun Gothic", sans-serif`;
        const fits = ctx.measureText(s.label).width < w - 10;
        if (fits || !s.sub) {
          if (fits) {
            ctx.fillText(s.label, x, top + hh * (s.sub ? 0.4 : 0.5));
          } else {
            ctx.translate(x, top + hh / 2);
            ctx.rotate(-Math.PI / 2);
            ctx.fillText(fitText(ctx, s.label, hh - 8), 0, 0);
            ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
            applyCam(ctx);
          }
        } else {
          ctx.fillText(fitText(ctx, s.label, w - 8), x, top + hh * 0.4);
        }
        if (s.sub) {
          ctx.font = `700 ${clamp(w * 0.14, 9, 12)}px system-ui, "Malgun Gothic", sans-serif`;
          ctx.fillStyle = 'rgba(255,255,255,.75)';
          ctx.fillText(s.sub, x, top + hh * 0.72);
        }
        ctx.restore();
        // 당첨 빔
        if (lit > 0) {
          const bg = ctx.createLinearGradient(0, top, 0, 0);
          bg.addColorStop(0, hexA(col, 0.55 * lit));
          bg.addColorStop(1, hexA(col, 0));
          ctx.fillStyle = bg;
          ctx.fillRect(x - w / 2 + 4, 0, w - 8, top);
        }
      }
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.fillRect(slotX(S - 1) + w / 2 - 1, g.slotTop - 10, 2, 14);
    }

    function drawLauncher(ctx) {
      const g = G();
      const x = launcherX ?? view.w / 2;
      const y = g.launch;
      ctx.save();
      // 레일
      ctx.strokeStyle = 'rgba(255,255,255,.12)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pegX(0), y - 18);
      ctx.lineTo(pegX(2 * (S - 1)), y - 18);
      ctx.stroke();
      // 노즐
      const ng = ctx.createLinearGradient(x - 20, 0, x + 20, 0);
      ng.addColorStop(0, '#5a4bd6');
      ng.addColorStop(0.5, '#b7aaff');
      ng.addColorStop(1, '#5a4bd6');
      ctx.fillStyle = ng;
      ctx.shadowColor = '#7b6bff';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(x - 22, y - 30);
      ctx.lineTo(x + 22, y - 30);
      ctx.lineTo(x + 12, y - 4);
      ctx.lineTo(x - 12, y - 4);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ff3d8b';
      ctx.beginPath();
      ctx.arc(x, y - 22, 3 + Math.sin(t * 6) * 1, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    function drawBall(ctx, b) {
      if (b.hidden) return;
      const R = G().ballR * (b.scale ?? 1);
      // 잔상
      for (let i = 0; i < b.trail.length; i++) {
        const p = b.trail[i];
        const a = (i / b.trail.length) * 0.45 * (b.alpha ?? 1);
        let col = b.decoy ? '200,200,255' : '255,120,190';
        if (b.fire) col = '255,140,40';
        if (b.rainbow) col = hexRgb(NEON[(i + Math.floor(t * 20)) % NEON.length]);
        ctx.fillStyle = `rgba(${col},${a})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, R * (0.35 + (i / b.trail.length) * 0.6), 0, TAU);
        ctx.fill();
      }
      ctx.save();
      ctx.globalAlpha = b.alpha ?? 1;
      // 그림자 광
      ctx.shadowColor = b.fire ? '#ff7a00' : b.rainbow ? NEON[Math.floor(t * 10) % NEON.length] : '#ff3d8b';
      ctx.shadowBlur = 24;
      const g = ctx.createRadialGradient(b.x - R * 0.35, b.y - R * 0.4, R * 0.1, b.x, b.y, R);
      if (b.decoy) {
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.5, '#c7c2ff');
        g.addColorStop(1, '#5c55b0');
      } else if (b.fire) {
        g.addColorStop(0, '#fff6c0');
        g.addColorStop(0.5, '#ffae3d');
        g.addColorStop(1, '#d83a00');
      } else {
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.45, '#ff9ccc');
        g.addColorStop(1, '#c4126a');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, R, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;
      // 회전 줄무늬
      ctx.strokeStyle = 'rgba(255,255,255,.45)';
      ctx.lineWidth = R * 0.18;
      ctx.beginPath();
      ctx.arc(b.x, b.y, R * 0.62, b.rot, b.rot + 1.2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.beginPath();
      ctx.ellipse(b.x - R * 0.35, b.y - R * 0.42, R * 0.28, R * 0.18, -0.6, 0, TAU);
      ctx.fill();
      if (b.ice) {
        ctx.fillStyle = 'rgba(170,230,255,.5)';
        ctx.strokeStyle = 'rgba(230,250,255,.9)';
        ctx.lineWidth = 1.5;
        rrect(ctx, b.x - R * 1.6, b.y - R * 1.6, R * 3.2, R * 3.2, R * 0.5);
        ctx.fill();
        ctx.stroke();
      }
      if (b.bubble) {
        ctx.strokeStyle = 'rgba(200,240,255,.9)';
        ctx.fillStyle = 'rgba(180,220,255,.15)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(b.x, b.y, R * 2.3, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
      if (b.fire && rnd() < 0.7) fx.emit({ x: b.x + rr(-R, R) * 0.5, y: b.y + rr(-R, R) * 0.5, vy: -40, size: R * 0.9, grow: -R, life: 0.35, color: 'rgba(255,140,40,.9)', kind: 'glow' });
    }

    function drawPortals(ctx) {
      for (const p of portals) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(p.s, p.s);
        for (let i = 0; i < 4; i++) {
          ctx.rotate(t * 3 * (p.dir || 1));
          ctx.strokeStyle = i % 2 ? 'rgba(123,107,255,.85)' : 'rgba(41,211,255,.85)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(0, 0, 22 - i * 4, 14 - i * 3, 0, 0, Math.PI * 1.6);
          ctx.stroke();
        }
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 20);
        g.addColorStop(0, 'rgba(10,0,40,.95)');
        g.addColorStop(1, 'rgba(123,107,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }

    function drawBolt(ctx) {
      if (!bolt) return;
      const a = 1 - (t - bolt.t0) / 0.45;
      if (a <= 0) { bolt = null; return; }
      ctx.save();
      ctx.strokeStyle = `rgba(200,240,255,${a})`;
      ctx.shadowColor = '#29d3ff';
      ctx.shadowBlur = 24;
      for (const width of [6, 2]) {
        ctx.lineWidth = width;
        ctx.beginPath();
        bolt.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.stroke();
        ctx.strokeStyle = `rgba(255,255,255,${a})`;
      }
      ctx.restore();
      ctx.fillStyle = `rgba(200,240,255,${a * 0.25})`;
      ctx.fillRect(0, 0, view.w, view.h);
    }

    function drawMagnet(ctx) {
      if (!magnet) return;
      const x = slotX(magnet.slot);
      const y = G().slotTop + 14;
      emojiAt(ctx, '🧲', x, y - 6 + Math.sin(t * 10) * 2, 30, 1, Math.PI);
      ctx.strokeStyle = `rgba(255,80,80,${0.4 + 0.3 * Math.sin(t * 12)})`;
      ctx.lineWidth = 2;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.arc(x, y, 30 + ((t * 80 + k * 30) % 90), Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      }
    }

    function applyCam(ctx) {
      const sx = (rnd() - 0.5) * shakeAmp;
      const sy = (rnd() - 0.5) * shakeAmp;
      ctx.translate(view.w / 2 + sx, view.h / 2 + sy);
      ctx.scale(cam.z, cam.z);
      ctx.translate(-cam.x, -cam.y);
    }

    loop(rt, (dt) => {
      t += dt;
      const ctx = view.ctx;
      fx.update(dt);
      disco = Math.max(0, disco - dt);
      shakeAmp *= Math.exp(-dt * 6);
      const k = 1 - Math.exp(-dt * 4);
      cam.z += (cam.tz - cam.z) * k;
      cam.x += (cam.tx - cam.x) * k;
      cam.y += (cam.ty - cam.y) * k;
      for (const b of balls) {
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 14) b.trail.shift();
      }
      ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      drawBackground(ctx);
      ctx.save();
      applyCam(ctx);
      drawBoard(ctx);
      drawSlots(ctx);
      drawLauncher(ctx);
      drawPortals(ctx);
      drawMagnet(ctx);
      for (const b of balls) drawBall(ctx, b);
      fx.draw(ctx);
      ctx.restore();
      drawBolt(ctx);
      if (slowmo > 0) {
        const vg = ctx.createRadialGradient(view.w / 2, view.h / 2, view.h * 0.2, view.w / 2, view.h / 2, view.h * 0.8);
        vg.addColorStop(0, 'rgba(0,0,0,0)');
        vg.addColorStop(1, `rgba(0,0,0,${0.6 * slowmo})`);
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, view.w, view.h);
      }
    });

    /* ---------- 공 움직임 ---------- */
    function newBall(extra = {}) {
      const b = { x: launcherX ?? view.w / 2, y: G().launch - 6, rot: 0, alpha: 1, scale: 1, trail: [], ...extra };
      balls.push(b);
      return b;
    }

    function hitPeg(r, q, b, loud = true) {
      const key = `${r},${q}`;
      pegHit.set(key, t);
      fx.ring(pegX(q), pegY(r), 'rgba(160,240,255,.9)', G().pegR, 90, 0.4, 2);
      if (loud) beep(392 + ((r * 7 + q * 3) % 12) * 40, 0.05, 0.05);
      if (b.fire) fx.burst(pegX(q), pegY(r), { count: 6, speed: 120, colors: ['#ffae3d', '#ff5a00'], kind: 'spark', life: 0.4 });
    }

    /** 핀 → 다음 핀 (포물선 튕김) */
    async function hop(b, r0, q0, r1, q1, dur) {
      const x0 = pegX(q0);
      const y0 = contactY(r0);
      const x1 = pegX(q1);
      const y1 = r1 >= ROWS ? G().slotTop + G().slotH * 0.42 : contactY(r1);
      const lift = G().rowH * rr(0.35, 0.6) * (b.lowG ? 2.2 : 1);
      const dir = Math.sign(q1 - q0) || 1;
      await rt.tween(dur * (slowmo > 0 ? 3 : 1), (k) => {
        b.x = lerp(x0, x1, k);
        b.y = lerp(y0, y1, k * k) - lift * 4 * k * (1 - k) * (1 - k * 0.6);
        b.rot += 0.25 * dir;
      });
    }

    function hopDur(b) {
      return (b.rocket > 0 ? 0.12 : rr(0.27, 0.34)) * 1000;
    }

    async function zapTo(b, r, p) {
      const x = pegX(p);
      const y = contactY(r);
      const pts = [];
      let cx = b.x;
      let cy = 0;
      const steps = 9;
      for (let i = 0; i <= steps; i++) {
        pts.push({ x: lerp(cx, x, i / steps) + (i && i < steps ? rr(-26, 26) : 0), y: lerp(cy, y, i / steps) });
      }
      bolt = { pts, t0: t };
      boom(0.35);
      shakeAmp = 10;
      fx.burst(b.x, b.y, { count: 30, speed: 300, colors: ['#ffffff', '#9fe8ff', '#29d3ff'], kind: 'spark' });
      b.x = x;
      b.y = y;
      b.trail.length = 0;
      fx.burst(x, y, { count: 30, speed: 260, colors: ['#ffffff', '#9fe8ff'], kind: 'spark' });
      await rt.sleep(450);
    }

    /** 가짜 공: 아무 칸으로나 굴러간다 */
    async function runDecoy(b, r, p) {
      let q = p;
      for (let rr2 = r; rr2 < ROWS; rr2++) {
        const opts = [q - 1, q + 1].filter((np) => np >= lo(rr2 + 1) && np <= hi(rr2 + 1));
        const nq = opts[Math.floor(rnd() * opts.length)];
        hitPeg(rr2, q, b, false);
        await hop(b, rr2, q, rr2 + 1, nq, rr(0.2, 0.28) * 1000);
        q = nq;
      }
      await rt.tween(260, (k) => { b.y += (1 - k) * 2; });
      fx.burst(b.x, b.y, { count: 18, speed: 160, colors: ['#c7c2ff', '#ffffff'], kind: 'dot', g: 0, life: 0.6 });
      emojiPop('💨', b.x, b.y - 20);
      ui.say('🎱', '가짜 공이었다! 펑!', false);
      await rt.tween(300, (k) => { b.alpha = 1 - k; b.scale = 1 + k; });
      balls.splice(balls.indexOf(b), 1);
    }

    function emojiPop(e, x, y, size = 26) {
      fx.emit({ x, y, vy: -60, g: 0, drag: 0.95, life: 1.1, size, kind: 'emoji', text: e });
    }

    /* ---------- 한 단계 ---------- */
    async function dropStage(target, isLast) {
      const end = 2 * target;
      // 이벤트 고르기
      const k = isLast ? 3 + randomInt(3) : 2 + randomInt(2);
      const pool = shuffle(EVENTS);
      const chosen = [];
      const usedRows = new Set();
      for (const ev of pool) {
        if (chosen.length >= k) break;
        if (ev.id === 'shuffle' && S < 3) continue;
        let row;
        if (LATE_EVENTS.includes(ev.id)) row = ROWS - 4;
        else row = 2 + randomInt(ROWS - 6);
        if ([...usedRows].some((u) => Math.abs(u - row) < 2)) continue;
        usedRows.add(row);
        chosen.push({ ...ev, row });
      }
      const ending = isLast || rnd() < 0.5 ? ENDINGS[randomInt(ENDINGS.length)] : null;
      let finalEnd = end;
      if (ending?.id === 'fakebounce') {
        const nb = [end - 2, end + 2].filter((v) => v >= 0 && v <= 2 * (S - 1));
        finalEnd = nb[randomInt(nb.length)];
      }
      const evAt = new Map(chosen.map((e) => [e.row, e]));
      // 시작 위치 (도착 가능한 짝수 칸)
      const starts = [];
      for (let p = 0; p <= 2 * (S - 1); p += 2) if (Math.abs(p - finalEnd) <= ROWS) starts.push(p);
      const p0 = starts[randomInt(starts.length)];
      let path = planPath(0, p0, finalEnd);

      // 특수 핀 예고 (번개/폭탄/빙결/파괴/잭팟 은 핀 위에 아이콘)
      for (const e of chosen) {
        if (['lightning', 'bomb', 'freeze', 'shatter', 'jackpot'].includes(e.id)) {
          pegSpecial.set(`${e.row},${path[e.row]}`, { emoji: e.emoji, color: e.id === 'jackpot' ? '#ffd23f' : e.id === 'freeze' ? '#bff3ff' : '#ff6b4d' });
        }
      }

      // 발사대 조준
      const sx = launcherX ?? view.w / 2;
      await rt.tween(900, (kk) => { launcherX = lerp(sx, pegX(p0), kk); }, ease.inOutCubic);
      await rt.sleep(250);
      const b = newBall();
      b.x = pegX(p0);
      tick(0.25);
      // 첫 핀까지 낙하
      const y0 = b.y;
      await rt.tween(380, (kk) => { b.y = lerp(y0, contactY(0), kk * kk); });

      let r = 0;
      const decoys = [];
      while (r < ROWS) {
        let p = path[r];
        hitPeg(r, p, b);
        if (b.rocket > 0) b.rocket--;
        if (b.ghostRows > 0 && --b.ghostRows === 0) await rt.tween(200, (kk) => { b.alpha = lerp(0.12, 1, kk); });
        if (b.fireRows > 0 && --b.fireRows === 0) b.fire = false;
        if (b.lowGRows > 0 && --b.lowGRows === 0) b.lowG = false;
        const ev = evAt.get(r);
        if (ev) {
          evAt.delete(r);
          pegSpecial.delete(`${r},${p}`);
          ui.say(ev.emoji, ev.text);
          ui.log(ev.emoji, ev.text);
          const res = await runEvent(ev, b, r, p, finalEnd, decoys);
          if (res) {
            r = res.r;
            p = res.p;
            path = planPath(r, p, finalEnd);
            if (res.skipHit) { /* 웜홀 출구 등 */ }
            continue;
          }
        }
        // 마지막 3줄: 슬로우 모션 연출
        if (ending?.id === 'slowmo' && r === ROWS - 3 && !slowmo) {
          slowmo = 1;
          ui.say(ending.emoji, ending.text);
          cam.tz = 1.6;
          cam.tx = b.x;
          cam.ty = b.y + G().rowH * 2;
          beep(110, 0.25, 0.2);
        }
        await hop(b, r, p, r + 1, path[r + 1], hopDur(b));
        if (slowmo) { cam.tx = b.x; beep(110, 0.2, 0.15); }
        r++;
      }

      // 칸 도착
      await landBounce(b);
      if (ending?.id === 'fakebounce') {
        const from = finalEnd / 2;
        ui.say(ending.emoji, ending.text);
        ui.log(ending.emoji, ending.text);
        slotGlow = from;
        slotGlowT = t;
        await rt.sleep(350);
        const x0 = b.x;
        const yb = b.y;
        thud(0.4);
        fx.burst(b.x, b.y, { count: 20, speed: 200, colors: ['#fff', '#ff9ccc'], kind: 'spark' });
        await rt.tween(900, (kk) => {
          b.x = lerp(x0, slotX(target), ease.inOutCubic(kk));
          b.y = yb - Math.sin(kk * Math.PI) * G().rowH * 2.2;
          b.rot += 0.3;
        });
        await landBounce(b);
      } else if (ending?.id === 'wobble') {
        ui.say(ending.emoji, ending.text);
        const x0 = b.x;
        const side = rnd() < 0.5 ? -1 : 1;
        await rt.tween(1500, (kk) => {
          b.x = x0 + Math.sin(kk * Math.PI * 6) * G().dx * 0.28 * (1 - kk) * side;
        });
      }
      slowmo = 0;
      cam.tz = 1;
      cam.tx = view.w / 2;
      cam.ty = view.h / 2;
      // 당첨 칸
      slotGlow = target;
      slotGlowT = t;
      shakeAmp = 8;
      boom(0.4);
      const sx2 = slotX(target);
      fx.burst(sx2, G().slotTop, { count: 70, speed: 420, colors: NEON, kind: 'confetti', size: 4, g: 500, life: 1.6, angle: -Math.PI / 2, spread: Math.PI * 0.9 });
      fx.ring(sx2, G().slotTop + 20, 'rgba(255,255,255,.9)', 10, 400, 0.7, 4);
      await Promise.all(decoys);
      await rt.sleep(500);
      balls.splice(balls.indexOf(b), 1);
    }

    async function landBounce(b) {
      const y1 = G().slotTop + G().slotH * 0.55;
      const y0 = b.y;
      thud(0.35);
      await rt.tween(500, (kk) => { b.y = lerp(y0, y1, ease.outBounce(kk)); });
    }

    async function runEvent(ev, b, r, p, end, decoys) {
      switch (ev.id) {
        case 'lightning': {
          const opts = [];
          for (let q = lo(r); q <= hi(r); q += 2) if (Math.abs(q - p) >= 2 && reachable(r, q, end)) opts.push(q);
          if (!opts.length) return null;
          const q = opts[randomInt(opts.length)];
          await zapTo(b, r, q);
          return { r, p: q };
        }
        case 'wormhole': {
          const opts = [];
          for (let r2 = r + 2; r2 <= Math.min(ROWS - 2, r + 5); r2++) {
            for (let q = lo(r2); q <= hi(r2); q += 2) if (reachable(r2, q, end)) opts.push([r2, q]);
          }
          if (!opts.length) return null;
          const [r2, q2] = opts[randomInt(opts.length)];
          const a = { x: b.x, y: b.y, s: 0, dir: 1 };
          const c = { x: pegX(q2), y: contactY(r2), s: 0, dir: -1 };
          portals = [a, c];
          await rt.tween(400, (kk) => { a.s = ease.outBack(kk); c.s = ease.outBack(kk); });
          tick(0.3);
          await rt.tween(500, (kk) => { b.scale = 1 - kk; b.rot += 0.6; });
          b.hidden = true;
          await rt.sleep(350);
          b.x = c.x;
          b.y = c.y;
          b.trail.length = 0;
          b.hidden = false;
          await rt.tween(450, (kk) => { b.scale = kk; b.rot -= 0.6; });
          fx.burst(c.x, c.y, { count: 24, speed: 200, colors: ['#7b6bff', '#29d3ff', '#fff'], kind: 'spark' });
          await rt.tween(300, (kk) => { a.s = 1 - kk; c.s = 1 - kk; });
          portals = [];
          return { r: r2, p: q2 };
        }
        case 'bomb': {
          boom(0.7);
          shakeAmp = 16;
          fx.burst(b.x, b.y, { count: 50, speed: 380, colors: ['#ffe14d', '#ff6b4d', '#ff3d8b', '#fff'], kind: 'spark', life: 0.8 });
          fx.burst(b.x, b.y, { count: 14, speed: 120, colors: ['rgba(90,90,90,.8)'], kind: 'glow', size: 22, g: -40, life: 1.2 });
          fx.ring(b.x, b.y, 'rgba(255,200,120,1)', 6, 500, 0.5, 5);
          const x0 = b.x;
          const y0 = b.y;
          await rt.tween(1100, (kk) => {
            b.y = y0 - Math.sin(kk * Math.PI) * G().rowH * 4;
            b.x = x0 + Math.sin(kk * Math.PI * 2) * 10;
            b.rot += 0.5;
          });
          return null;
        }
        case 'freeze': {
          b.ice = true;
          tick(0.4);
          fx.burst(b.x, b.y, { count: 16, speed: 90, colors: ['#e6faff', '#9fe8ff'], kind: 'star', size: 4, g: 0, life: 0.9 });
          await rt.sleep(1300);
          for (let i = 0; i < 3; i++) { shakeAmp = 3; tick(0.2); await rt.sleep(150); }
          b.ice = false;
          fx.burst(b.x, b.y, { count: 26, speed: 220, colors: ['#e6faff', '#bff3ff', '#fff'], kind: 'confetti', size: 3, g: 400, life: 0.9 });
          return null;
        }
        case 'shatter': {
          broken.add(`${r},${p}`);
          thud(0.5);
          shakeAmp = 6;
          fx.burst(pegX(p), pegY(r), { count: 22, speed: 240, colors: ['#9fe8ff', '#ffffff'], kind: 'confetti', size: 3, g: 600, life: 1 });
          return null;
        }
        case 'jackpot': {
          fanfareMini();
          fx.burst(b.x, b.y, { count: 40, speed: 320, colors: ['#ffd23f', '#ffb02e', '#fff2a8'], kind: 'star', size: 5, g: 500, life: 1.4, angle: -Math.PI / 2, spread: Math.PI * 1.2 });
          emojiPop('💰', b.x, b.y - 30, 32);
          await rt.sleep(600);
          return null;
        }
        case 'fire': b.fire = true; b.fireRows = 5; fx.burst(b.x, b.y, { count: 20, speed: 160, colors: ['#ffae3d', '#ff5a00'], kind: 'glow', size: 10, g: -60 }); return null;
        case 'rainbow': b.rainbow = true; fx.burst(b.x, b.y, { count: 30, speed: 200, colors: NEON, kind: 'star', size: 4, g: 0 }); return null;
        case 'rocket': b.rocket = 4; fx.burst(b.x, b.y, { count: 20, speed: 150, colors: ['#ffae3d', '#fff'], kind: 'spark', angle: -Math.PI / 2, spread: 1 }); return null;
        case 'ghost': await rt.tween(300, (kk) => { b.alpha = 1 - kk * 0.88; }); b.ghostRows = 3; return null;
        case 'giant': await rt.tween(400, (kk) => { b.scale = 1 + ease.outElastic(kk) * 0.7; }); shakeAmp = 5; b.giant = true; return null;
        case 'gravity': b.lowG = true; b.lowGRows = 3; return null;
        case 'disco': disco = 4; beep(660, 0.08); beep(880, 0.08); return null;
        case 'bubble': {
          b.bubble = true;
          const y0 = b.y;
          await rt.tween(1200, (kk) => { b.y = y0 - Math.sin(kk * Math.PI) * G().rowH * 1.6; b.x += Math.sin(kk * 12) * 0.6; });
          b.bubble = false;
          tick(0.3);
          fx.burst(b.x, b.y, { count: 18, speed: 150, colors: ['#e6f6ff', '#bfe6ff'], kind: 'dot', g: 0, life: 0.5, size: 2 });
          return null;
        }
        case 'rewind': {
          if (r < 2) return null;
          const back = Math.min(3, r);
          const hist = [];
          let q = p;
          // 되돌아갈 위치 (도착 가능해야 함)
          for (let i = 1; i <= back; i++) {
            const opts = [q - 1, q + 1].filter((v) => v >= lo(r - i) && v <= hi(r - i));
            q = opts[Math.floor(rnd() * opts.length)];
            hist.push(q);
          }
          if (!reachable(r - back, q, end)) return null;
          let cr = r;
          let cq = p;
          for (const hq of hist) {
            await hop(b, cr, cq, cr - 1, hq, 180);
            pegHit.set(`${cr - 1},${hq}`, t);
            cr--;
            cq = hq;
          }
          beep(300, 0.1);
          return { r: cr, p: cq };
        }
        case 'multiball': {
          for (let i = 0; i < 2; i++) {
            const d = newBall({ decoy: true, x: b.x, y: b.y });
            decoys.push(runDecoy(d, r, p));
          }
          fx.burst(b.x, b.y, { count: 30, speed: 220, colors: ['#ffffff', '#c7c2ff', '#ff9ccc'], kind: 'spark' });
          return null;
        }
        case 'shuffle': {
          // 이름을 섞되 당첨 칸(target)의 사람은 그대로 둔다 → 결과는 변하지 않는다
          const targetIdx = end / 2; // (페이크 바운스면 옆 칸이지만 이름만 섞는 연출이므로 무관)
          const keep = new Set([currentTarget]);
          const movable = slots.map((s, i) => i).filter((i) => !keep.has(i));
          const perm = shuffle(movable);
          const next = slots.slice();
          movable.forEach((from, k2) => { next[perm[k2]] = slots[from]; });
          const fromMap = new Map(slots.map((s, i) => [s, i]));
          slots = next;
          labelAnim = { from: fromMap, k: 0 };
          tick(0.3);
          await rt.tween(900, (kk) => { labelAnim.k = ease.inOutCubic(kk); });
          labelAnim = null;
          void targetIdx;
          return null;
        }
        case 'magnet': {
          const opts = slots.map((s, i) => i).filter((i) => i !== currentTarget);
          magnet = { slot: opts[randomInt(opts.length)] };
          const x0 = b.x;
          const pull = Math.sign(slotX(magnet.slot) - x0) * G().dx * 0.35;
          await rt.tween(1100, (kk) => { b.x = x0 + Math.sin(kk * Math.PI) * pull + Math.sin(kk * 40) * 2; });
          fx.burst(slotX(magnet.slot), G().slotTop, { count: 26, speed: 200, colors: ['#ff6b4d', '#ffe14d', '#fff'], kind: 'spark' });
          ui.say('🧲', '자석 고장! 펑!');
          thud(0.4);
          magnet = null;
          await rt.sleep(300);
          return null;
        }
        default:
          return null;
      }
    }

    function fanfareMini() {
      [784, 988, 1175].forEach((f, i) => setTimeout(() => beep(f, 0.08, 0.1), i * 70));
    }

    /* ---------- 진행 ---------- */
    let currentTarget = 0;

    function setSlots(list, groups) {
      if (groups) {
        slots = groups.map((g, i) => ({ label: `${i + 1}조`, sub: `${g.length}명`, members: g, color: NEON[i % NEON.length] }));
      } else {
        slots = list.map((p, i) => ({ label: p.name, sub: '', members: [p], color: NEON[i % NEON.length] }));
      }
      S = slots.length;
      geo = null;
      broken.clear();
      pegSpecial.clear();
      pegHit.clear();
      slotGlow = -1;
      launcherX = null;
    }

    function countStages(list) {
      let k = 1;
      let len = list.length;
      while (len > MAX_SLOTS) { len = Math.ceil(len / Math.min(MAX_SLOTS, Math.ceil(len / MAX_SLOTS))); k++; }
      return k;
    }

    function hud() {
      ui.setHud(`
        <span class="gm-chip" style="left:12px;top:10px">🔮 STAGE ${stageNo} / ${stageTotal}</span>
        <span class="gm-chip" style="right:12px;top:10px">👥 ${slots.reduce((s, x) => s + x.members.length, 0)}명</span>`);
    }

    const run = async () => {
      startBtn.hidden = true;
      ui.speedBtn.hidden = false;
      const winner = participants[randomInt(participants.length)];
      let pool = shuffle(participants);
      stageTotal = countStages(pool);
      stageNo = 1;
      while (true) {
        const groups = splitGroups(pool);
        setSlots(groups ? null : pool, groups);
        hud();
        currentTarget = slots.findIndex((s) => s.members.some((m) => m.id === winner.id));
        const last = !groups;
        await ui.banner(last ? (stageTotal > 1 ? 'FINAL DROP' : 'DROP!') : `STAGE ${stageNo}`, 1100);
        if (last) {
          for (const c of ['3', '2', '1']) { beep(c === '1' ? 880 : 520, 0.12, 0.12); await ui.banner(c, 650); }
        }
        if (groups) ui.say('🔮', `${slots.length}개 조 중 어느 조로 떨어질까?`);
        else ui.say('🔮', `${slots.length}명 중 단 한 명! 공이 떨어진다`);
        await dropStage(currentTarget, last);
        const s = slots[currentTarget];
        if (last) {
          fanfare();
          ui.say('🏆', `${s.label} 당첨!`);
          ui.log('🏆', `${s.label}`, { win: true, text: '당첨' });
          await ui.banner('🏆 WINNER', 1600, 'gold');
          finish({ id: s.members[0].id, name: s.members[0].name });
          return;
        }
        ui.say('🎯', `${s.label} 당첨! ${s.members.length}명이 다음 단계로`);
        ui.log('🎯', `STAGE ${stageNo}: ${s.label} (${s.members.length}명) 진출`);
        await rt.sleep(1300);
        pool = shuffle(s.members);
        stageNo++;
      }
    };

    // 준비 화면
    const firstGroups = splitGroups(participants);
    setSlots(firstGroups ? null : shuffle(participants), firstGroups);
    stageTotal = countStages(participants);
    hud();
    ui.say('🔮', firstGroups ? `${participants.length}명 → ${stageTotal}단계 플링코. 먼저 조를 뽑습니다` : '버튼을 누르면 공이 떨어집니다');
    startBtn.addEventListener('click', () => {
      unlockAudio();
      rt.run(run);
    });
    return () => rt.destroy();
  },
};

function hexA(hex, a) {
  if (hex.startsWith('rgb')) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}
// star, rays 는 다른 게임과 공용 import 일관성을 위해 유지
void star; void rays;
