// 가챠 머신: 동전을 넣고 손잡이를 돌리면 캡슐이 나온다. 앞의 캡슐들은 꽝(웃긴 잡동사니),
// 마지막 캡슐 안에 당첨자의 이름이 들어 있다. 열기 전 흔들림 → 등급 승급(N→R→SR→SSR→UR) → 빵! → 카드 공개.
// 당첨자는 시작 순간 crypto(randomInt)로 모든 참가자 중 균등하게 정한다. 이벤트·연출은 결과에 영향이 없다.
import { randomInt, shuffle } from '../random.js';
import { unlockAudio, tick, fanfare, beep, boom, thud } from '../fx.js';
import {
  createRuntime, setupCanvas, loop, gameShell, Particles, ease, lerp, clamp, rnd, rr,
  TAU, NEON, emojiAt, rrect, fitText, rays, star,
} from './kit.js';

const FONT = 'system-ui, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
const CR = 0.165; // 글로브 반지름 대비 캡슐 반지름
const OUT_R = 0.047; // 배출구 캡슐 반지름 (기계 높이 대비)
const CAPSULE_COLORS = ['#ff4f8b', '#ffb03a', '#ffe04a', '#45e59e', '#38c6ff', '#8f74ff', '#ff7ad9', '#ff6b4d', '#5ef0ff'];

const RAR = {
  N: { key: 'N', label: 'NORMAL', col: '#dfe6f5', deep: '#6b7891', stars: 1 },
  R: { key: 'R', label: 'RARE', col: '#3fa9ff', deep: '#1250b8', stars: 2 },
  SR: { key: 'SR', label: 'SUPER RARE', col: '#c46bff', deep: '#5a1bb5', stars: 3 },
  SSR: { key: 'SSR', label: 'S-SUPER RARE', col: '#ffc53a', deep: '#a85d00', stars: 5 },
  UR: { key: 'UR', label: 'ULTRA RARE', col: '#ff5fd2', deep: '#4a24d8', stars: 6, rainbow: true },
};
const ORDER = ['N', 'R', 'SR', 'SSR', 'UR'];

/* ---------- 꽝 캡슐 내용물 (사람 이름 아님) ---------- */
const JUNK = [
  { e: '💨', name: '빈 캡슐', desc: '공기 100% 함유. 아주 신선합니다', r: 'N' },
  { e: '🍬', name: '사탕 하나', desc: '유통기한은… 묻지 마세요', r: 'N' },
  { e: '📝', name: "'다음 기회에' 쪽지", desc: '정성스러운 손글씨로 쓰여 있다', r: 'N' },
  { e: '🧦', name: '양말 한 짝', desc: '나머지 한 짝은 어디에…', r: 'N' },
  { e: '🧾', name: '누군가의 영수증', desc: '김밥 한 줄 3,500원', r: 'N' },
  { e: '🍌', name: '바나나 껍질', desc: '밟지 않게 조심하세요', r: 'N' },
  { e: '🪨', name: '평범한 돌멩이', desc: '자세히 보면… 그냥 돌이다', r: 'N' },
  { e: '🔘', name: '단추 하나', desc: '어느 옷에서 떨어졌을까', r: 'N' },
  { e: '🔋', name: '방전된 건전지', desc: '0%의 에너지를 드립니다', r: 'N' },
  { e: '🍪', name: '반쯤 먹은 쿠키', desc: '누가 먼저 먹었다', r: 'N' },
  { e: '💧', name: '물 한 방울', desc: '캡슐 안에 결로가 생겼다', r: 'N' },
  { e: '🦆', name: '고무 오리', desc: '꽉 누르면 삑- 소리가 난다', r: 'R' },
  { e: '📎', name: '행운의 클립', desc: '행운은 별도 구매입니다', r: 'R' },
  { e: '🌱', name: '새싹 화분', desc: '물을 주면 언젠가 자랄지도', r: 'R' },
  { e: '🎟️', name: '꽝 쿠폰', desc: '10장 모으면 아무 일도 없습니다', r: 'R' },
  { e: '🔮', name: '플라스틱 수정구', desc: '미래는 보이지 않는다', r: 'SR' },
  { e: '🪅', name: '미니 피냐타', desc: '때리면 안에서 캡슐이 또 나온다', r: 'SR' },
];
const GOLD_JUNK = { e: '🍬', name: '황금 포장 사탕', desc: '포장지만 황금입니다', r: 'R' };

const TALK = [
  '오늘 운세: 대길… 아마도?',
  '손 씻고 오셨나요?',
  '살살 돌려주세요, 저 예민해요',
  '다음 캡슐은 좀 다를지도…',
  '삐빅- 재고 정리 중입니다',
  '저도 뭐가 나올지 몰라요',
];

/* ---------- 이벤트 ---------- */
const EV = {
  rateUp: { e: '📈', name: '확률 UP', text: '확률 UP 이벤트 발동! SSR 확률 2배 (기분상)' },
  blackout: { e: '🔌', name: '정전', text: '앗, 정전!? 아무것도 안 보여…' },
  refill: { e: '📦', name: '캡슐 리필', text: '캡슐 리필 타임! 새 캡슐이 우르르' },
  fever: { e: '🪩', name: '피버 타임', text: '피버 타임! 조명이 미쳐 날뛴다' },
  talk: { e: '💬', name: '말하는 기계', text: '기계가 말을 걸었다?!' },
  quake: { e: '🫨', name: '들썩들썩', text: '기계가 들썩들썩! 캡슐들이 난리 났다' },
  zeroG: { e: '🌌', name: '무중력', text: '무중력 글로브! 캡슐들이 둥실 떠오른다' },
  dance: { e: '🕺', name: '기계 댄스', text: '기계가 신나서 춤을 춘다♪' },
  coinEat: { e: '😋', name: '동전 삼킴', text: '기계가 동전을 꿀꺽 삼켰다! 하나 더…' },
  bonusCoins: { e: '🪙', name: '동전 폭포', text: '잭팟?! 동전이 쏟아진다… 장난감 동전이네' },
  jam: { e: '🔧', name: '기계 걸림', text: '끼익… 손잡이가 안 돌아간다! 기계 걸림!' },
  reverse: { e: '🔄', name: '역회전', text: '드르륵… 손잡이가 반대로 돈다?!' },
  double: { e: '✌️', name: '원 플러스 원', text: '캡슐 두 개가 동시에!? 원 플러스 원!' },
  golden: { e: '✨', name: '황금 캡슐', text: '황금 캡슐 등장!! 번쩍번쩍' },
  rollAway: { e: '🏃', name: '도망친 캡슐', text: '앗! 캡슐이 굴러 떨어졌다!' },
  cat: { e: '🐈', name: '고양이 난입', text: '고양이 난입! 캡슐을 툭툭 건드린다' },
  fakeRare: { e: '🌈', name: '가짜 레어', text: '무지개 빛!? 설마…' },
  promote: { e: '⏫', name: '등급 승급', text: '캡슐 빛깔이 변하고 있다!' },
  stuck: { e: '🔨', name: '안 열리는 캡슐', text: '어라? 캡슐이 안 열린다…' },
};
const PHASE_POOLS = {
  pre: ['rateUp', 'blackout', 'refill', 'fever', 'talk', 'quake', 'zeroG', 'dance'],
  coin: ['coinEat', 'bonusCoins'],
  crank: ['jam', 'reverse'],
  drop: ['double', 'golden', 'rollAway', 'cat'],
  reveal: ['fakeRare', 'promote', 'stuck'],
};

export default {
  id: 'gacha',
  name: '가챠 머신',
  icon: '🎁',
  description: '손잡이를 돌려 캡슐 뽑기! 흔들흔들… 빵! SSR·UR 등급 연출과 황당 이벤트',
  minPlayers: 2,

  mount(el, { participants, finish }) {
    const rt = createRuntime();
    const ui = gameShell(rt, el, {
      cls: 'gm-gacha',
      controls: '<button class="btn neon big" id="gc-start">🎁 가챠 돌리기!</button>',
      logEmpty: '🎁 가챠 기록이 여기에 쌓입니다',
    });
    const startBtn = ui.q('#gc-start');
    const fx = new Particles(); // 무대 위
    const ofx = new Particles(); // 공개 연출(오버레이) 위
    const later = (ms, fn) => {
      const id = setTimeout(() => { rt.timers.delete(id); if (rt.alive) fn(); }, ms / rt.speed);
      rt.timers.add(id);
    };
    const tw = (ms, fn, ez) => rt.tween(ms, fn, ez);
    const sleep = (ms) => rt.sleep(ms);

    /* ---------- 상태 ---------- */
    let t = 0;
    let geo = null;
    const view = setupCanvas(rt, ui.scene, ui.canvas, () => { geo = null; });
    const S = {
      crank: 0, capLift: 0, flap: 0, sq: 0, sqv: 0, mShake: 0, shake: 0,
      lights: 1, fever: 0, rateUp: false, grav: 4.5, zeroG: 0, ledBlink: 0, ticker: null,
      flash: 0, flashCol: '255,255,255', dim: 0, dance: 0, eyes: 0, beacon: 0,
    };
    const caps = []; // 글로브 속 캡슐 (글로브 단위 좌표)
    const outs = []; // 배출된 캡슐 (기계 단위 좌표)
    const props = []; // 동전·이모지 소품 (기계 단위 좌표)
    const pops = []; // 떠오르는 글자 (화면 좌표)
    const debris = []; // 깨진 캡슐 조각
    const overlayDraws = new Set();
    let bubble = null;
    let ribbon = null;
    let rv = null; // 공개 연출 상태
    let card = null;
    let pullNo = 0;
    let totalPulls = 0;
    const tickerNames = shuffle(participants).map((p) => p.name).join('  ★  ');
    const bokeh = Array.from({ length: 22 }, () => ({ x: rnd(), y: rnd() * 0.75, r: rr(12, 60), s: rr(0.004, 0.018), ph: rnd() * TAU, c: ['#ff4f8b', '#8f74ff', '#38c6ff', '#ffb03a'][Math.floor(rnd() * 4)] }));
    const motes = Array.from({ length: 30 }, () => ({ x: rnd(), y: rnd(), s: rr(0.01, 0.04), r: rr(0.6, 1.8) }));

    function layout() {
      const { w, h } = view;
      const portrait = h > w * 0.95;
      const bottom = h * 0.93;
      const MH = Math.min(h * 0.84, (w * (portrait ? 0.86 : 0.62)) / 0.62);
      const cx = w / 2;
      geo = { w, h, portrait, MH, cx, bottom, top: bottom - MH, R: 0.25 * MH };
      geo.side = (w - MH * 0.62) / 2;
      return geo;
    }
    const G = () => geo || layout();
    const X = (u) => G().cx + u * G().MH;
    const Y = (v) => G().top + v * G().MH;
    const globe = () => ({ x: G().cx, y: Y(0.32), R: G().R });
    const revealPos = () => ({ x: view.w / 2, y: view.h * 0.45, r: Math.min(view.w, view.h) * 0.12 });
    const cardW = () => Math.min(view.w * (G().portrait ? 0.6 : 0.36), (view.h * 0.66) / 1.4);

    /* ---------- 글로브 물리 ---------- */
    function makeCap(x, y) {
      return { x, y, vx: 0, vy: 0, rot: rnd() * TAU, col: CAPSULE_COLORS[Math.floor(rnd() * CAPSULE_COLORS.length)], s: 1 };
    }
    function fillGlobe(n) {
      for (let i = 0; i < n; i++) {
        const a = rnd() * TAU;
        const d = Math.sqrt(rnd()) * 0.6;
        caps.push(makeCap(Math.cos(a) * d, 0.25 + Math.sin(a) * d * 0.6));
      }
      for (let i = 0; i < 240; i++) stepPhys(1 / 60);
    }
    function stepPhys(dt) {
      const sub = 3;
      const hh = dt / sub;
      const lim = 1 - CR - 0.03;
      for (let s = 0; s < sub; s++) {
        for (const c of caps) {
          if (c.exit) continue;
          c.vy += S.grav * hh;
          if (S.zeroG > 0) { c.vx += Math.sin(t * 1.3 + c.rot) * 0.6 * hh; c.vy += Math.cos(t * 1.1 + c.rot * 2) * 0.6 * hh; }
          c.vx *= 0.997;
          c.vy *= 0.997;
          c.x += c.vx * hh;
          c.y += c.vy * hh;
          c.rot += (c.vx * hh) / CR * 0.5;
        }
        for (let it = 0; it < 2; it++) {
          for (let i = 0; i < caps.length; i++) {
            const a = caps[i];
            if (a.exit) continue;
            for (let j = i + 1; j < caps.length; j++) {
              const b = caps[j];
              if (b.exit) continue;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const d2 = dx * dx + dy * dy;
              const m = CR * 2;
              if (d2 < m * m && d2 > 1e-9) {
                const d = Math.sqrt(d2);
                const nx = dx / d;
                const ny = dy / d;
                const ov = (m - d) / 2;
                a.x -= nx * ov; a.y -= ny * ov;
                b.x += nx * ov; b.y += ny * ov;
                const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
                if (rel < 0) {
                  const jj = (-1.3 * rel) / 2;
                  a.vx -= jj * nx; a.vy -= jj * ny;
                  b.vx += jj * nx; b.vy += jj * ny;
                }
              }
            }
            const d = Math.hypot(a.x, a.y);
            if (d > lim) {
              const nx = a.x / d;
              const ny = a.y / d;
              a.x = nx * lim;
              a.y = ny * lim;
              const vn = a.vx * nx + a.vy * ny;
              if (vn > 0) { a.vx -= 1.35 * vn * nx; a.vy -= 1.35 * vn * ny; a.vx *= 0.97; a.vy *= 0.97; }
            }
          }
        }
      }
    }
    function stir(p = 1) {
      for (const c of caps) {
        if (c.exit) continue;
        c.vx += rr(-1.3, 1.3) * p - c.x * 0.5 * p;
        c.vy -= rr(0.6, 2.4) * p * (0.5 + Math.max(0, c.y));
      }
    }

    const aura = (a) => (rv?.rainbow ? `hsla(${(t * 200) % 360},100%,66%,${a})` : hexA(rv?.col || '#ffffff', a));

    /* ---------- 그리기: 배경 ---------- */
    function drawBackground(ctx) {
      const { w, h } = view;
      const g = G();
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#1c0c40');
      bg.addColorStop(0.6, '#0f0729');
      bg.addColorStop(1, '#070410');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,.025)';
      const pw = Math.max(40, w / 14);
      for (let x = (t * 4) % (pw * 2) - pw * 2; x < w; x += pw * 2) ctx.fillRect(x, 0, pw, g.bottom);
      const bl = ctx.createRadialGradient(g.cx, Y(0.38), 0, g.cx, Y(0.38), g.MH * 0.95);
      bl.addColorStop(0, S.fever > 0 ? `hsla(${(t * 160) % 360},100%,60%,.32)` : 'rgba(255,60,140,.26)');
      bl.addColorStop(0.5, 'rgba(120,80,255,.10)');
      bl.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bl;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      for (const b of bokeh) {
        const x = ((b.x + t * b.s) % 1.1 - 0.05) * w;
        const y = b.y * h + Math.sin(t * 0.5 + b.ph) * 8;
        const a = 0.09 + 0.05 * Math.sin(t * 1.2 + b.ph);
        const rg = ctx.createRadialGradient(x, y, 0, x, y, b.r);
        rg.addColorStop(0, hexA(b.c, a));
        rg.addColorStop(0.7, hexA(b.c, a * 0.6));
        rg.addColorStop(1, hexA(b.c, 0));
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(x, y, b.r, 0, TAU);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
      const fy = g.bottom - g.MH * 0.01;
      const fg = ctx.createLinearGradient(0, fy, 0, h);
      fg.addColorStop(0, '#24124a');
      fg.addColorStop(1, '#090512');
      ctx.fillStyle = fg;
      ctx.fillRect(0, fy, w, h - fy);
      ctx.strokeStyle = 'rgba(255,79,139,.5)';
      ctx.lineWidth = 1.5;
      ctx.shadowColor = '#ff4f8b';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(0, fy);
      ctx.lineTo(w, fy);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(143,116,255,.12)';
      ctx.lineWidth = 1;
      for (let i = -14; i <= 14; i++) {
        ctx.beginPath();
        ctx.moveTo(g.cx + i * 24, fy);
        ctx.lineTo(g.cx + i * w * 0.14, h);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'lighter';
      ctx.save();
      ctx.translate(g.cx, fy + 4);
      ctx.scale(1, 0.16);
      const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, g.MH * 0.6);
      pool.addColorStop(0, 'rgba(255,200,240,.38)');
      pool.addColorStop(1, 'rgba(255,200,240,0)');
      ctx.fillStyle = pool;
      ctx.beginPath();
      ctx.arc(0, 0, g.MH * 0.6, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
      if (g.side > 120 && !g.portrait) { drawSign(ctx); drawPoster(ctx); }
    }

    function drawSign(ctx) {
      const g = G();
      const x = g.side * 0.5;
      const y = view.h * 0.3;
      const fs = clamp(g.side * 0.22, 22, 54);
      const on = S.lights > 0.5 && !(Math.sin(t * 23) > 0.97 && Math.sin(t * 3.1) > 0.6);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `italic 900 ${fs}px ${FONT}`;
      ctx.lineJoin = 'round';
      const col = S.fever > 0 ? `hsl(${(t * 200) % 360},100%,65%)` : '#ff5fa0';
      ctx.strokeStyle = on ? col : 'rgba(255,95,160,.25)';
      ctx.lineWidth = fs * 0.09;
      if (on) { ctx.shadowColor = col; ctx.shadowBlur = fs * 0.6; }
      ctx.strokeText('GACHA', x, y);
      ctx.shadowBlur = on ? fs * 0.3 : 0;
      ctx.strokeStyle = on ? '#fff' : 'rgba(255,255,255,.1)';
      ctx.lineWidth = fs * 0.025;
      ctx.strokeText('GACHA', x, y);
      ctx.font = `800 ${fs * 0.34}px ${FONT}`;
      ctx.fillStyle = on ? '#9fe8ff' : 'rgba(159,232,255,.2)';
      ctx.shadowColor = '#29d3ff';
      ctx.shadowBlur = on ? 14 : 0;
      ctx.fillText('★ 캡슐 뽑기 ★', x, y + fs * 0.85);
      ctx.restore();
    }

    function drawPoster(ctx) {
      const g = G();
      const pw = clamp(g.side * 0.62, 100, 190);
      const ph = pw * 1.18;
      const x = view.w - g.side * 0.5 - pw / 2;
      const y = view.h * 0.16;
      ctx.save();
      ctx.translate(x + pw / 2, y + ph / 2);
      ctx.rotate(0.035);
      ctx.translate(-pw / 2, -ph / 2);
      rrect(ctx, 0, 0, pw, ph, 12);
      const pg = ctx.createLinearGradient(0, 0, 0, ph);
      pg.addColorStop(0, 'rgba(40,20,80,.92)');
      pg.addColorStop(1, 'rgba(18,8,40,.92)');
      ctx.fillStyle = pg;
      ctx.shadowColor = 'rgba(0,0,0,.5)';
      ctx.shadowBlur = 20;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,197,58,.65)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${pw * 0.12}px ${FONT}`;
      const tg = ctx.createLinearGradient(0, 0, pw, 0);
      tg.addColorStop(0, '#ffe58a');
      tg.addColorStop(1, '#ff9f3a');
      ctx.fillStyle = tg;
      ctx.textAlign = 'center';
      ctx.fillText(S.rateUp ? '★ 확률 UP ★' : 'PICK UP', pw / 2, ph * 0.12);
      const rates = S.rateUp ? { UR: '2%', SSR: '6%', SR: '12%', R: '30%', N: '50%' } : { UR: '1%', SSR: '3%', SR: '12%', R: '34%', N: '50%' };
      ['UR', 'SSR', 'SR', 'R', 'N'].forEach((k, i) => {
        const ry = ph * (0.27 + i * 0.15);
        const rc = RAR[k];
        const bw = pw * 0.34;
        rrect(ctx, pw * 0.1, ry - ph * 0.05, bw, ph * 0.1, 6);
        if (rc.rainbow) {
          const rg = ctx.createLinearGradient(pw * 0.1, 0, pw * 0.1 + bw, 0);
          NEON.forEach((c, j) => rg.addColorStop(j / (NEON.length - 1), c));
          ctx.fillStyle = rg;
        } else ctx.fillStyle = rc.col;
        ctx.fill();
        ctx.fillStyle = '#1a0b30';
        ctx.font = `900 ${pw * 0.085}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(k, pw * 0.1 + bw / 2, ry + 1);
        ctx.textAlign = 'right';
        ctx.fillStyle = S.rateUp && (k === 'SSR' || k === 'UR') ? '#ffe14d' : '#fff';
        ctx.font = `800 ${pw * 0.1}px ${FONT}`;
        ctx.fillText(rates[k], pw * 0.9, ry + 1);
      });
      ctx.restore();
    }

    function drawSpot(ctx) {
      const g = G();
      if (S.lights < 0.05) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = S.lights;
      const fy = g.bottom;
      if (S.fever > 0) {
        for (let i = 0; i < 3; i++) {
          const ang = Math.sin(t * 1.6 + i * 2.1) * 0.5;
          ctx.save();
          ctx.translate(view.w * (0.2 + i * 0.3), -10);
          ctx.rotate(ang);
          const cg = ctx.createLinearGradient(0, 0, 0, view.h);
          const hue = (t * 120 + i * 120) % 360;
          cg.addColorStop(0, `hsla(${hue},100%,65%,.35)`);
          cg.addColorStop(1, `hsla(${hue},100%,65%,0)`);
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.moveTo(-8, 0);
          ctx.lineTo(8, 0);
          ctx.lineTo(view.h * 0.22, view.h * 1.1);
          ctx.lineTo(-view.h * 0.22, view.h * 1.1);
          ctx.fill();
          ctx.restore();
        }
      }
      const cg = ctx.createLinearGradient(0, 0, 0, fy);
      cg.addColorStop(0, 'rgba(255,235,250,.16)');
      cg.addColorStop(1, 'rgba(255,235,250,.02)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(g.cx - g.MH * 0.08, 0);
      ctx.lineTo(g.cx + g.MH * 0.08, 0);
      ctx.lineTo(g.cx + g.MH * 0.5, fy);
      ctx.lineTo(g.cx - g.MH * 0.5, fy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,240,255,.5)';
      for (const m of motes) {
        const yy = ((m.y + t * m.s) % 1) * fy;
        const spread = lerp(0.08, 0.5, yy / fy) * g.MH;
        const xx = g.cx + Math.sin(m.x * 40 + t * 0.4) * spread * 0.9;
        ctx.globalAlpha = S.lights * (0.3 + 0.4 * Math.sin(t * 2 + m.x * 9) ** 2);
        ctx.beginPath();
        ctx.arc(xx, yy, m.r, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    /* ---------- 그리기: 캡슐 ---------- */
    function halfPath(ctx, r, top) {
      ctx.beginPath();
      if (top) ctx.arc(0, 0, r, Math.PI, TAU);
      else ctx.arc(0, 0, r, 0, Math.PI);
      ctx.closePath();
    }
    function capsuleFill(ctx, r, c, top) {
      if (top) {
        if (c.gold) {
          const g = ctx.createLinearGradient(-r, -r, r * 0.6, 0);
          g.addColorStop(0, '#fff8cf');
          g.addColorStop(0.3, '#ffd84d');
          g.addColorStop(0.65, '#e39a00');
          g.addColorStop(1, '#8a5200');
          return g;
        }
        const g = ctx.createRadialGradient(-r * 0.35, -r * 0.6, r * 0.05, 0, -r * 0.1, r * 1.15);
        g.addColorStop(0, mix(c.col, '#ffffff', 0.6));
        g.addColorStop(0.45, c.col);
        g.addColorStop(1, mix(c.col, '#000000', 0.45));
        return g;
      }
      const g = ctx.createRadialGradient(-r * 0.3, r * 0.15, r * 0.05, 0, r * 0.2, r * 1.1);
      if (c.gold) {
        g.addColorStop(0, '#fffbe6');
        g.addColorStop(0.6, '#ffe9a0');
        g.addColorStop(1, '#b98a20');
      } else {
        g.addColorStop(0, 'rgba(255,255,255,.98)');
        g.addColorStop(0.6, mix(c.col || '#ffffff', '#f2f4fb', 0.85));
        g.addColorStop(1, 'rgba(150,160,195,.98)');
      }
      return g;
    }
    function drawHalf(ctx, r, c, top) {
      halfPath(ctx, r, top);
      ctx.fillStyle = capsuleFill(ctx, r, c, top);
      ctx.fill();
      ctx.save();
      halfPath(ctx, r, top);
      ctx.clip();
      ctx.fillStyle = top ? (c.gold ? '#9a6000' : mix(c.col, '#000000', 0.35)) : 'rgba(140,150,185,.9)';
      ctx.fillRect(-r, top ? -r * 0.1 : 0, r * 2, r * 0.1);
      ctx.restore();
      if (r > 6) {
        ctx.strokeStyle = 'rgba(0,0,0,.28)';
        ctx.lineWidth = 1;
        halfPath(ctx, r, top);
        ctx.stroke();
      }
    }
    function drawGloss(ctx, r) {
      ctx.fillStyle = 'rgba(255,255,255,.72)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.38, -r * 0.5, r * 0.3, r * 0.14, -0.6, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.beginPath();
      ctx.arc(-r * 0.05, -r * 0.74, r * 0.07, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = Math.max(1, r * 0.07);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, 0.45, 1.25);
      ctx.stroke();
    }
    function drawCapsule(ctx, x, y, r, rot, c, o = {}) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      drawHalf(ctx, r, c, false);
      drawHalf(ctx, r, c, true);
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = Math.max(1, r * 0.035);
      ctx.beginPath();
      ctx.moveTo(-r * 0.97, -r * 0.1);
      ctx.lineTo(r * 0.97, -r * 0.1);
      ctx.stroke();
      if (o.sticker) {
        ctx.fillStyle = 'rgba(255,255,255,.95)';
        ctx.beginPath();
        ctx.arc(r * 0.15, r * 0.5, r * 0.24, 0, TAU);
        ctx.fill();
        ctx.fillStyle = c.gold ? '#b37400' : mix(c.col, '#000000', 0.2);
        ctx.font = `900 ${r * 0.34}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('?', r * 0.15, r * 0.52);
      }
      drawGloss(ctx, r);
      if (o.cracks && o.crack > 0) drawCracks(ctx, r, o.cracks, o.crack);
      ctx.restore();
    }
    function drawCracks(ctx, r, cracks, k) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      for (const pass of [0, 1]) {
        ctx.strokeStyle = pass ? 'rgba(255,255,255,.95)' : aura(0.95);
        ctx.lineWidth = pass ? Math.max(1, r * 0.025) : r * 0.08;
        ctx.shadowColor = pass ? 'transparent' : aura(1);
        ctx.shadowBlur = pass ? 0 : r * 0.4;
        for (const cr of cracks) {
          const n = Math.min(cr.length, Math.ceil(cr.length * clamp((k - cr.delay) / (1 - cr.delay), 0, 1)));
          if (n < 2) continue;
          ctx.beginPath();
          for (let i = 0; i < n; i++) {
            const p = cr[i];
            if (i) ctx.lineTo(p.x * r, p.y * r); else ctx.moveTo(p.x * r, p.y * r);
          }
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    function makeCracks() {
      const out = [];
      const n = 4;
      for (let i = 0; i < n; i++) {
        const sx = rr(-0.8, 0.8);
        const dir = i % 2 ? 1 : -1;
        const pts = [{ x: sx, y: -0.1 }];
        let x = sx;
        let y = -0.1;
        for (let k = 0; k < 5; k++) {
          x += rr(-0.18, 0.18);
          y += dir * rr(0.1, 0.18);
          if (x * x + y * y > 0.85) break;
          pts.push({ x, y });
        }
        pts.delay = (i / n) * 0.6;
        out.push(pts);
      }
      return out;
    }

    /* ---------- 그리기: 기계 ---------- */
    function chromeH(ctx, x0, x1) {
      const g = ctx.createLinearGradient(x0, 0, x1, 0);
      g.addColorStop(0, '#5b5870');
      g.addColorStop(0.18, '#e9e8f5');
      g.addColorStop(0.35, '#9d9ab3');
      g.addColorStop(0.55, '#ffffff');
      g.addColorStop(0.78, '#8c88a6');
      g.addColorStop(1, '#45425a');
      return g;
    }
    function candyH(ctx, x0, x1) {
      const g = ctx.createLinearGradient(x0, 0, x1, 0);
      g.addColorStop(0, '#5e0425');
      g.addColorStop(0.1, '#a80c42');
      g.addColorStop(0.3, '#ff3f7a');
      g.addColorStop(0.45, '#ff7aa6');
      g.addColorStop(0.6, '#f02566');
      g.addColorStop(0.85, '#a80c42');
      g.addColorStop(1, '#4e031f');
      return g;
    }
    const neonCol = (speed = 200) => (S.fever > 0 ? `hsl(${(t * speed) % 360},100%,65%)` : '#ff4f8b');

    function drawMachine(ctx) {
      const g = G();
      const { cx, MH } = g;
      ctx.save();
      ctx.translate(cx, g.bottom);
      ctx.scale(1, 0.12);
      const sh = ctx.createRadialGradient(0, 0, 0, 0, 0, MH * 0.36);
      sh.addColorStop(0, 'rgba(0,0,0,.65)');
      sh.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sh;
      ctx.beginPath();
      ctx.arc(0, 0, MH * 0.36, 0, TAU);
      ctx.fill();
      ctx.restore();
      const rf = ctx.createLinearGradient(0, g.bottom, 0, g.bottom + MH * 0.12);
      rf.addColorStop(0, 'rgba(255,60,120,.22)');
      rf.addColorStop(1, 'rgba(255,60,120,0)');
      ctx.fillStyle = rf;
      ctx.fillRect(cx - MH * 0.26, g.bottom, MH * 0.52, MH * 0.12);

      ctx.save();
      const dsx = S.dance > 0 ? Math.sin(t * 14) * 0.04 * S.dance : 0;
      const shx = S.mShake ? (rnd() - 0.5) * S.mShake : 0;
      ctx.translate(cx + shx, g.bottom);
      ctx.rotate(dsx * 0.6);
      ctx.scale(1 - S.sq * 0.6, 1 + S.sq);
      ctx.translate(-cx, -g.bottom);

      // 받침대
      const by = Y(0.945);
      rrect(ctx, cx - MH * 0.3, by, MH * 0.6, MH * 0.055, MH * 0.018);
      const bg = ctx.createLinearGradient(0, by, 0, by + MH * 0.055);
      bg.addColorStop(0, '#5a4a70');
      bg.addColorStop(0.25, '#2a1f3c');
      bg.addColorStop(1, '#0d0816');
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.25)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - MH * 0.285, by + 1);
      ctx.lineTo(cx + MH * 0.285, by + 1);
      ctx.stroke();
      const nc = neonCol();
      ctx.strokeStyle = nc;
      ctx.shadowColor = nc;
      ctx.shadowBlur = 12 * S.lights;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - MH * 0.27, by + MH * 0.03);
      ctx.lineTo(cx + MH * 0.27, by + MH * 0.03);
      ctx.stroke();
      ctx.shadowBlur = 0;

      // 몸체
      const t0 = Y(0.555);
      const b0 = Y(0.95);
      const tw = 0.245 * MH;
      const bw = 0.275 * MH;
      const cr = 0.045 * MH;
      ctx.beginPath();
      ctx.moveTo(cx - tw + cr, t0);
      ctx.lineTo(cx + tw - cr, t0);
      ctx.quadraticCurveTo(cx + tw, t0, cx + tw + 2, t0 + cr);
      ctx.lineTo(cx + bw, b0 - cr);
      ctx.quadraticCurveTo(cx + bw, b0, cx + bw - cr, b0);
      ctx.lineTo(cx - bw + cr, b0);
      ctx.quadraticCurveTo(cx - bw, b0, cx - bw, b0 - cr);
      ctx.lineTo(cx - tw - 2, t0 + cr);
      ctx.quadraticCurveTo(cx - tw, t0, cx - tw + cr, t0);
      ctx.closePath();
      ctx.fillStyle = candyH(ctx, cx - bw, cx + bw);
      ctx.fill();
      ctx.save();
      ctx.clip();
      const vg = ctx.createLinearGradient(0, t0, 0, b0);
      vg.addColorStop(0, 'rgba(255,255,255,.22)');
      vg.addColorStop(0.2, 'rgba(255,255,255,0)');
      vg.addColorStop(1, 'rgba(0,0,0,.35)');
      ctx.fillStyle = vg;
      ctx.fillRect(cx - bw, t0, bw * 2, b0 - t0);
      ctx.fillStyle = 'rgba(255,255,255,.22)';
      ctx.fillRect(cx - bw * 0.62, t0, bw * 0.09, b0 - t0);
      ctx.fillStyle = 'rgba(255,255,255,.1)';
      ctx.fillRect(cx - bw * 0.48, t0, bw * 0.04, b0 - t0);
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,190,215,.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // 전면 패널
      const px = cx - MH * 0.195;
      const py = Y(0.595);
      const pw = MH * 0.39;
      const ph = Y(0.93) - py;
      rrect(ctx, px, py, pw, ph, MH * 0.03);
      const pg = ctx.createLinearGradient(0, py, 0, py + ph);
      pg.addColorStop(0, '#2b1036');
      pg.addColorStop(1, '#0c0414');
      ctx.fillStyle = pg;
      ctx.fill();
      ctx.save();
      const pc = S.fever > 0 ? `hsl(${(t * 220) % 360},100%,70%)` : '#ff7ab0';
      ctx.strokeStyle = pc;
      ctx.shadowColor = pc;
      ctx.shadowBlur = 10 * S.lights;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();
      ctx.save();
      rrect(ctx, px, py, pw, ph, MH * 0.03);
      ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,.05)';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + pw * 0.45, py);
      ctx.lineTo(px + pw * 0.15, py + ph);
      ctx.lineTo(px, py + ph);
      ctx.fill();
      ctx.restore();

      drawCrank(ctx);
      drawCoinSlot(ctx);
      drawSticker(ctx);
      drawTicker(ctx);
      drawChute(ctx);
      drawBulbs(ctx, cx, tw, bw, t0, b0);

      // 목 링
      const ry = Y(0.528);
      rrect(ctx, cx - MH * 0.175, ry, MH * 0.35, MH * 0.042, MH * 0.02);
      ctx.fillStyle = chromeH(ctx, cx - MH * 0.175, cx + MH * 0.175);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.25)';
      ctx.fillRect(cx - MH * 0.17, ry + MH * 0.03, MH * 0.34, MH * 0.008);

      drawGlobe(ctx);
      drawCap(ctx);
      ctx.restore();
    }

    function drawGlobe(ctx) {
      const { x: gx, y: gy, R } = globe();
      ctx.save();
      ctx.beginPath();
      ctx.arc(gx, gy, R, 0, TAU);
      const ig = ctx.createRadialGradient(gx - R * 0.2, gy - R * 0.3, R * 0.1, gx, gy, R);
      ig.addColorStop(0, 'rgba(60,40,120,.28)');
      ig.addColorStop(1, 'rgba(150,120,255,.3)');
      ctx.fillStyle = ig;
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = 'rgba(10,0,20,.85)';
      ctx.beginPath();
      ctx.ellipse(gx, gy + R * 0.95, R * 0.25, R * 0.09, 0, 0, TAU);
      ctx.fill();
      const r = CR * R;
      const sorted = caps.slice().sort((a, b) => a.y - b.y);
      for (const c of sorted) {
        const sc = c.s ?? 1;
        if (sc <= 0.01) continue;
        const cxp = gx + c.x * R;
        const cyp = gy + c.y * R;
        if (c.glow) {
          ctx.globalCompositeOperation = 'lighter';
          const gg = ctx.createRadialGradient(cxp, cyp, 0, cxp, cyp, r * 2.4);
          gg.addColorStop(0, c.gold ? 'rgba(255,220,120,.8)' : `rgba(255,220,120,${0.35 + 0.25 * Math.sin(t * 6 + c.rot)})`);
          gg.addColorStop(1, 'rgba(255,220,120,0)');
          ctx.fillStyle = gg;
          ctx.beginPath();
          ctx.arc(cxp, cyp, r * 2.4, 0, TAU);
          ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
        }
        drawCapsule(ctx, cxp, cyp, r * sc, c.rot, c);
      }
      if (S.zeroG > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(140,90,255,${0.25 * S.zeroG})`;
        ctx.fillRect(gx - R, gy - R, R * 2, R * 2);
        ctx.globalCompositeOperation = 'source-over';
      }
      if (S.rateUp) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(255,200,80,${0.08 + 0.06 * Math.sin(t * 4)})`;
        ctx.fillRect(gx - R, gy - R, R * 2, R * 2);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.restore();
      // 앞 유리
      const fr = ctx.createRadialGradient(gx, gy, R * 0.72, gx, gy, R);
      fr.addColorStop(0, 'rgba(255,255,255,0)');
      fr.addColorStop(1, 'rgba(210,225,255,.32)');
      ctx.fillStyle = fr;
      ctx.beginPath();
      ctx.arc(gx, gy, R, 0, TAU);
      ctx.fill();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = R * 0.07;
      ctx.beginPath();
      ctx.arc(gx, gy, R * 0.86, Math.PI * 1.08, Math.PI * 1.42);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.22)';
      ctx.lineWidth = R * 0.035;
      ctx.beginPath();
      ctx.arc(gx, gy, R * 0.86, Math.PI * 1.47, Math.PI * 1.53);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.2)';
      ctx.lineWidth = R * 0.05;
      ctx.beginPath();
      ctx.arc(gx, gy, R * 0.9, -0.55, -0.12);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,90,150,.28)';
      ctx.lineWidth = R * 0.05;
      ctx.beginPath();
      ctx.arc(gx, gy, R * 0.92, 0.35, Math.PI - 0.35);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.beginPath();
      ctx.ellipse(gx - R * 0.44, gy - R * 0.5, R * 0.08, R * 0.045, -0.75, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.4)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(gx, gy, R, 0, TAU);
      ctx.stroke();
    }

    function drawEyes(ctx) {
      const { x: gx, y: gy, R } = globe();
      const blink = Math.sin(t * 3) > 0.95 ? 0.15 : 1;
      for (const s of [-1, 1]) {
        ctx.fillStyle = '#fff';
        ctx.shadowColor = '#fff';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.ellipse(gx + s * R * 0.2, gy, R * 0.1, R * 0.13 * blink, 0, 0, TAU);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.arc(gx + s * R * 0.2 + Math.sin(t * 1.5) * R * 0.04, gy + R * 0.02, R * 0.05 * blink, 0, TAU);
        ctx.fill();
      }
    }

    function drawCap(ctx) {
      const { cx, MH } = G();
      const lift = S.capLift * MH * 0.07;
      ctx.save();
      ctx.translate(cx, Y(0.07) - lift);
      ctx.rotate(-S.capLift * 0.25);
      rrect(ctx, -MH * 0.12, MH * 0.005, MH * 0.24, MH * 0.022, MH * 0.01);
      ctx.fillStyle = chromeH(ctx, -MH * 0.12, MH * 0.12);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-MH * 0.11, MH * 0.008);
      ctx.bezierCurveTo(-MH * 0.11, -MH * 0.05, MH * 0.11, -MH * 0.05, MH * 0.11, MH * 0.008);
      ctx.closePath();
      ctx.fillStyle = candyH(ctx, -MH * 0.11, MH * 0.11);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.beginPath();
      ctx.ellipse(-MH * 0.04, -MH * 0.022, MH * 0.03, MH * 0.008, -0.2, 0, TAU);
      ctx.fill();
      const on = 0.5 + 0.5 * Math.sin(t * (S.fever > 0 ? 14 : 4));
      const bcol = S.lights < 0.5 ? '255,60,60' : S.fever > 0 ? hexRgb(NEON[Math.floor(t * 6) % NEON.length]) : '255,190,70';
      ctx.globalCompositeOperation = 'lighter';
      const lg = ctx.createRadialGradient(0, -MH * 0.045, 0, 0, -MH * 0.045, MH * 0.09);
      lg.addColorStop(0, `rgba(${bcol},${Math.min(1, 0.5 * on + 0.2 + S.beacon)})`);
      lg.addColorStop(1, `rgba(${bcol},0)`);
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(0, -MH * 0.045, MH * 0.09, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      const dg = ctx.createRadialGradient(-MH * 0.008, -MH * 0.055, 0, 0, -MH * 0.045, MH * 0.025);
      dg.addColorStop(0, '#fff');
      dg.addColorStop(0.5, `rgb(${bcol})`);
      dg.addColorStop(1, `rgba(${bcol},.6)`);
      ctx.fillStyle = dg;
      ctx.beginPath();
      ctx.arc(0, -MH * 0.04, MH * 0.024, Math.PI, TAU);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function drawCrank(ctx) {
      const { cx, MH } = G();
      const x = cx;
      const y = Y(0.675);
      const r = MH * 0.068;
      ctx.fillStyle = 'rgba(0,0,0,.45)';
      ctx.beginPath();
      ctx.arc(x + 2, y + 4, r * 1.18, 0, TAU);
      ctx.fill();
      const bz = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
      bz.addColorStop(0, '#ffffff');
      bz.addColorStop(0.5, '#8d89a8');
      bz.addColorStop(1, '#3d3a52');
      ctx.fillStyle = bz;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.18, 0, TAU);
      ctx.fill();
      const dg = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r);
      dg.addColorStop(0, '#fff3b8');
      dg.addColorStop(0.5, '#ffc21f');
      dg.addColorStop(1, '#a86a00');
      ctx.fillStyle = dg;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,70,0,.5)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + S.crank;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82);
        ctx.lineTo(x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95);
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(S.crank);
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      rrect(ctx, -r * 1.05 + 2, -r * 0.26 + 4, r * 2.1, r * 0.52, r * 0.26);
      ctx.fill();
      const hg = ctx.createLinearGradient(0, -r * 0.26, 0, r * 0.26);
      hg.addColorStop(0, '#ffffff');
      hg.addColorStop(0.45, '#d9d7e8');
      hg.addColorStop(0.55, '#8f8aab');
      hg.addColorStop(1, '#4b4762');
      ctx.fillStyle = hg;
      rrect(ctx, -r * 1.05, -r * 0.26, r * 2.1, r * 0.52, r * 0.26);
      ctx.fill();
      ctx.fillStyle = '#ff4f8b';
      ctx.beginPath();
      ctx.arc(r * 0.78, 0, r * 0.13, 0, TAU);
      ctx.fill();
      ctx.restore();
      const hub = ctx.createRadialGradient(x - r * 0.1, y - r * 0.1, 0, x, y, r * 0.28);
      hub.addColorStop(0, '#fff');
      hub.addColorStop(1, '#77738f');
      ctx.fillStyle = hub;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.24, 0, TAU);
      ctx.fill();
    }

    function drawCoinSlot(ctx) {
      const { cx, MH } = G();
      const x = cx + MH * 0.138;
      const y = Y(0.672);
      const w = MH * 0.058;
      const h = MH * 0.1;
      rrect(ctx, x - w / 2, y - h / 2, w, h, MH * 0.012);
      ctx.fillStyle = chromeH(ctx, x - w / 2, x + w / 2);
      ctx.fill();
      rrect(ctx, x - w * 0.1, y - h * 0.36, w * 0.2, h * 0.46, w * 0.1);
      ctx.fillStyle = '#05020a';
      ctx.fill();
      const on = S.ledBlink > 0 ? (Math.sin(t * 30) > 0 ? 1 : 0.3) : 0.35;
      ctx.fillStyle = `rgba(80,255,160,${on})`;
      ctx.shadowColor = '#3dffa8';
      ctx.shadowBlur = S.ledBlink > 0 ? 12 : 4;
      ctx.beginPath();
      ctx.arc(x, y + h * 0.3, w * 0.12, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    function drawSticker(ctx) {
      const { cx, MH } = G();
      const r = MH * 0.036;
      ctx.save();
      ctx.translate(cx - MH * 0.138, Y(0.672));
      ctx.rotate(-0.2);
      const sg = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 0, 0, 0, r);
      sg.addColorStop(0, '#fff6a8');
      sg.addColorStop(1, '#ffb300');
      ctx.fillStyle = sg;
      star(ctx, 0, 0, r * 1.2, r * 0.95, 12, t * 0.3);
      ctx.fill();
      ctx.fillStyle = '#7a2a00';
      ctx.font = `900 ${r * 0.62}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('1회', 0, -r * 0.12);
      ctx.font = `800 ${r * 0.38}px ${FONT}`;
      ctx.fillText('PULL', 0, r * 0.4);
      ctx.restore();
    }

    function drawTicker(ctx) {
      const { cx, MH } = G();
      const x = cx - MH * 0.165;
      const y = Y(0.748);
      const w = MH * 0.33;
      const h = MH * 0.042;
      rrect(ctx, x, y, w, h, 5);
      ctx.fillStyle = '#050208';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.15)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.save();
      rrect(ctx, x + 2, y + 2, w - 4, h - 4, 4);
      ctx.clip();
      ctx.font = `800 ${h * 0.62}px ${FONT}`;
      ctx.textBaseline = 'middle';
      const dark = S.lights < 0.5;
      const msg = dark ? 'ERROR' : S.ticker || `참가자 ${participants.length}명  ★  ${tickerNames}  ★  `;
      const col = dark ? '#ff4040' : S.ticker ? '#ffe14d' : '#ffb347';
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 8;
      if (S.ticker || dark) {
        ctx.textAlign = 'center';
        if (Math.sin(t * 10) > -0.3) ctx.fillText(msg, x + w / 2, y + h / 2 + 1);
      } else {
        const tw2 = ctx.measureText(msg).width;
        const off = (t * MH * 0.12) % tw2;
        ctx.textAlign = 'left';
        ctx.fillText(msg, x + 4 - off, y + h / 2 + 1);
        ctx.fillText(msg, x + 4 - off + tw2, y + h / 2 + 1);
      }
      ctx.restore();
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      for (let yy = y + 2; yy < y + h - 1; yy += 2.5) ctx.fillRect(x + 2, yy, w - 4, 0.8);
    }

    function drawChute(ctx) {
      const { cx, MH } = G();
      const x = cx - MH * 0.105;
      const y = Y(0.802);
      const w = MH * 0.21;
      const h = MH * 0.1;
      rrect(ctx, x - 3, y - 3, w + 6, h + 6, MH * 0.034);
      ctx.fillStyle = chromeH(ctx, x, x + w);
      ctx.fill();
      rrect(ctx, x, y, w, h, MH * 0.03);
      const ig = ctx.createLinearGradient(0, y, 0, y + h);
      ig.addColorStop(0, '#000000');
      ig.addColorStop(1, '#2a0f34');
      ctx.fillStyle = ig;
      ctx.fill();
      ctx.save();
      rrect(ctx, x - 4, y - MH * 0.2, w + 8, h + MH * 0.2, MH * 0.03);
      ctx.clip();
      for (const o of outs) if (o.inTray && !o.lifted) drawOut(ctx, o);
      ctx.restore();
      ctx.save();
      ctx.translate(x + w / 2, y + 2);
      ctx.scale(1, Math.max(0.08, Math.cos(S.flap * 1.3)));
      rrect(ctx, -w / 2 + 4, 0, w - 8, h * 0.55, 6);
      ctx.fillStyle = 'rgba(255,200,230,.14)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.3)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.22)';
      ctx.fillRect(-w / 2 + 10, 4, w * 0.25, 2);
      ctx.restore();
      const ly = y + h - MH * 0.018;
      rrect(ctx, x - MH * 0.012, ly, w + MH * 0.024, MH * 0.034, MH * 0.012);
      const lg = ctx.createLinearGradient(0, ly, 0, ly + MH * 0.034);
      lg.addColorStop(0, '#ffffff');
      lg.addColorStop(0.4, '#b9b5cf');
      lg.addColorStop(1, '#4a4660');
      ctx.fillStyle = lg;
      ctx.fill();
    }

    function drawBulbs(ctx, cx, tw, bw, t0, b0) {
      const n = 7;
      const MH = G().MH;
      const step = Math.floor(t * (S.fever > 0 ? 18 : 5));
      for (const side of [-1, 1]) {
        for (let i = 0; i < n; i++) {
          const k = (i + 0.5) / n;
          const x = cx + side * (lerp(tw, bw, k) - MH * 0.022);
          const y = lerp(t0 + MH * 0.04, b0 - MH * 0.03, k);
          const on = (i + step + (side > 0 ? 1 : 0)) % 3 === 0;
          const col = S.fever > 0 ? NEON[(i + step) % NEON.length] : '#ffe9a8';
          const a = (on ? 1 : 0.28) * (0.25 + 0.75 * S.lights);
          ctx.globalCompositeOperation = 'lighter';
          const gg = ctx.createRadialGradient(x, y, 0, x, y, MH * 0.03);
          gg.addColorStop(0, hexA(col, 0.8 * a));
          gg.addColorStop(1, hexA(col, 0));
          ctx.fillStyle = gg;
          ctx.beginPath();
          ctx.arc(x, y, MH * 0.03, 0, TAU);
          ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
          ctx.fillStyle = on ? '#fff' : hexA(col, 0.5);
          ctx.beginPath();
          ctx.arc(x, y, MH * 0.0075, 0, TAU);
          ctx.fill();
        }
      }
    }

    function drawOut(ctx, o) {
      const r = OUT_R * G().MH * (o.s ?? 1);
      const x = X(o.u);
      const y = Y(o.v);
      if (o.c.gold) {
        ctx.globalCompositeOperation = 'lighter';
        const gg = ctx.createRadialGradient(x, y, 0, x, y, r * 2.6);
        gg.addColorStop(0, `rgba(255,210,90,${0.5 + 0.2 * Math.sin(t * 6)})`);
        gg.addColorStop(1, 'rgba(255,210,90,0)');
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(x, y, r * 2.6, 0, TAU);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        if (rnd() < 0.15) fx.emit({ x: x + rr(-r, r), y: y + rr(-r, r), vy: -30, g: 0, size: rr(2, 4), life: 0.6, color: '#fff2a8', kind: 'star', vr: 3 });
      }
      if (!o.inTray) {
        ctx.fillStyle = 'rgba(0,0,0,.35)';
        ctx.beginPath();
        ctx.ellipse(x, y + r * 0.95, r * 0.9, r * 0.22, 0, 0, TAU);
        ctx.fill();
      }
      drawCapsule(ctx, x, y, r, o.rot, o.c);
    }

    function drawCoin(ctx, x, y, r, spin) {
      const sx = Math.abs(Math.cos(spin)) * 0.85 + 0.15;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sx, 1);
      ctx.fillStyle = '#9a5c00';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, 0, 0, 0, r);
      g.addColorStop(0, '#fff6c0');
      g.addColorStop(0.5, '#ffcf33');
      g.addColorStop(1, '#c07d00');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.86, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(150,90,0,.6)';
      ctx.lineWidth = Math.max(1, r * 0.08);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.66, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = '#a86400';
      star(ctx, 0, 0, r * 0.45, r * 0.2, 5, 0);
      ctx.fill();
      ctx.restore();
    }

    function drawProps(ctx) {
      for (const p of props) {
        if (p.type === 'coin') drawCoin(ctx, X(p.u), Y(p.v), G().MH * 0.03 * (p.s ?? 1), p.spin);
        else emojiAt(ctx, p.e, X(p.u), Y(p.v), G().MH * p.size, p.alpha ?? 1, p.rot ?? 0);
      }
    }

    function drawBubble(ctx) {
      if (!bubble) return;
      const g = G();
      const k = clamp(bubble.k, 0, 1);
      if (k <= 0) return;
      const fs = clamp(g.MH * 0.038, 12, 20);
      ctx.font = `800 ${fs}px ${FONT}`;
      const tw2 = ctx.measureText(bubble.text).width;
      const bw = tw2 + fs * 1.6;
      const bh = fs * 2.2;
      const x = clamp(X(0.17), bw * 0.15 + 6, view.w - bw * 0.85 - 6);
      const y = Math.max(bh + 8, Y(0.06));
      ctx.save();
      ctx.translate(x, y);
      const s = ease.outBack(k);
      ctx.scale(s, s);
      ctx.fillStyle = 'rgba(0,0,0,.3)';
      rrect(ctx, -bw * 0.15 + 3, -bh + 4, bw, bh, bh / 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      rrect(ctx, -bw * 0.15, -bh, bw, bh, bh / 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-bw * 0.02, -2);
      ctx.lineTo(-bw * 0.12, fs * 0.9);
      ctx.lineTo(bw * 0.1, -2);
      ctx.fill();
      ctx.fillStyle = '#2a1040';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bubble.text, -bw * 0.15 + bw / 2, -bh / 2);
      ctx.restore();
    }

    /* ---------- 그리기: 공개 연출 ---------- */
    function drawReveal(ctx) {
      const { w, h } = view;
      if (S.dim > 0) {
        ctx.fillStyle = `rgba(6,3,16,${0.74 * S.dim})`;
        ctx.fillRect(-20, -20, w + 40, h + 40);
      }
      if (!rv) return;
      const rp = revealPos();
      const fromR = OUT_R * G().MH;
      const k = rv.lift;
      const x = lerp(X(rv.fromU), rp.x, k);
      const y = lerp(Y(rv.fromV), rp.y, k) - Math.sin(k * Math.PI) * h * 0.12;
      const r = lerp(fromR, rp.r, k) * (rv.scale ?? 1);
      rv.px = x; rv.py = y; rv.pr = r;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (rv.pillar > 0) {
        const pw = rp.r * 1.7 * rv.pillar;
        const pg = ctx.createLinearGradient(x - pw, 0, x + pw, 0);
        pg.addColorStop(0, 'rgba(0,0,0,0)');
        pg.addColorStop(0.5, aura(0.55 * rv.pillar));
        pg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = pg;
        ctx.fillRect(x - pw, 0, pw * 2, h);
        const cg = ctx.createLinearGradient(x - pw * 0.2, 0, x + pw * 0.2, 0);
        cg.addColorStop(0, 'rgba(255,255,255,0)');
        cg.addColorStop(0.5, `rgba(255,255,255,${0.5 * rv.pillar})`);
        cg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = cg;
        ctx.fillRect(x - pw * 0.2, 0, pw * 0.4, h);
      }
      if (rv.rays > 0) {
        rays(ctx, x, y, Math.max(w, h) * 0.7, 16, t * 0.6, aura(0.5), rv.rays);
        rays(ctx, x, y, Math.max(w, h) * 0.5, 10, -t * 0.9, 'rgba(255,255,255,.35)', rv.rays * 0.6);
      }
      if (rv.aura > 0) {
        const ar = r * (2.4 + rv.aura * 1.6 + Math.sin(t * 8) * 0.12);
        const ag = ctx.createRadialGradient(x, y, r * 0.5, x, y, ar);
        ag.addColorStop(0, aura(0.85 * rv.aura));
        ag.addColorStop(0.4, aura(0.35 * rv.aura));
        ag.addColorStop(1, aura(0));
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.arc(x, y, ar, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      if (!rv.hidden) {
        const wob = rv.wob || 0;
        const ox = Math.sin(t * 38) * wob * r * 0.12;
        const rot = Math.sin(t * 31) * wob * 0.35 + (rv.rot || 0);
        const hop = Math.abs(Math.sin(t * 19)) * wob * r * 0.18;
        drawCapsule(ctx, x + ox, y - hop, r, rot, rv.c, { sticker: k > 0.5, cracks: rv.cracks, crack: rv.crack });
      }
    }

    function drawDebris(ctx) {
      for (let i = debris.length - 1; i >= 0; i--) {
        const d = debris[i];
        const a = 1 - d.age / d.life;
        if (a <= 0) { debris.splice(i, 1); continue; }
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(d.x, d.y);
        ctx.rotate(d.rot);
        drawHalf(ctx, d.r, d.c, d.top);
        if (d.top) drawGloss(ctx, d.r);
        ctx.restore();
      }
    }

    function drawCard(ctx) {
      if (!card) return;
      const { w, h } = view;
      const cw = cardW();
      const ch = cw * 1.4;
      const x = w / 2;
      const y = h * 0.47 + (card.dy || 0) * h;
      const face = card.flip >= 0.5;
      const sx = Math.abs(Math.cos(card.flip * Math.PI));
      const rc = RAR[card.rar];
      const hue = (t * 200) % 360;
      const col = rc.rainbow ? `hsl(${hue},100%,62%)` : rc.col;
      ctx.save();
      ctx.globalAlpha = card.alpha;
      ctx.translate(x, y);
      ctx.rotate(card.rot || 0);
      ctx.scale(Math.max(0.02, sx) * card.scale, card.scale);
      if (!face) {
        drawCardBack(ctx, cw, ch);
        ctx.restore();
        return;
      }
      let frame;
      if (rc.rainbow) {
        frame = ctx.createConicGradient(t * 1.5, 0, 0);
        NEON.forEach((c, i) => frame.addColorStop(i / NEON.length, c));
        frame.addColorStop(1, NEON[0]);
      } else {
        frame = ctx.createLinearGradient(-cw / 2, -ch / 2, cw / 2, ch / 2);
        frame.addColorStop(0, rc.deep);
        frame.addColorStop(0.3, rc.col);
        frame.addColorStop(0.5, mix(rc.col, '#ffffff', 0.7));
        frame.addColorStop(0.7, rc.col);
        frame.addColorStop(1, rc.deep);
      }
      ctx.shadowColor = col;
      ctx.shadowBlur = card.rar === 'N' ? 16 : 40;
      rrect(ctx, -cw / 2, -ch / 2, cw, ch, cw * 0.07);
      ctx.fillStyle = frame;
      ctx.fill();
      ctx.shadowBlur = 0;
      const ins = cw * 0.045;
      const iw = cw - ins * 2;
      const ih = ch - ins * 2;
      ctx.save();
      rrect(ctx, -iw / 2, -ih / 2, iw, ih, cw * 0.05);
      ctx.clip();
      const ig = ctx.createLinearGradient(0, -ih / 2, 0, ih / 2);
      ig.addColorStop(0, mix(rc.deep, '#0a0618', 0.45));
      ig.addColorStop(1, '#0a0618');
      ctx.fillStyle = ig;
      ctx.fillRect(-iw / 2, -ih / 2, iw, ih);
      ctx.globalCompositeOperation = 'lighter';
      rays(ctx, 0, -ch * 0.08, ch * 0.7, 14, t * 0.4, rc.rainbow ? `hsla(${hue},100%,62%,.35)` : hexA(rc.col, card.rar === 'N' ? 0.1 : 0.24), 1);
      const rg = ctx.createRadialGradient(0, -ch * 0.08, 0, 0, -ch * 0.08, cw * 0.55);
      rg.addColorStop(0, rc.rainbow ? `hsla(${hue},100%,62%,.55)` : hexA(rc.col, card.rar === 'N' ? 0.22 : 0.45));
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(-iw / 2, -ih / 2, iw, ih);
      if (card.rar !== 'N') {
        for (let i = 0; i < 14; i++) {
          const sx2 = ((i * 97.3) % 100) / 100 - 0.5;
          const sy2 = ((i * 53.7) % 100) / 100 - 0.5;
          const tw3 = 0.5 + 0.5 * Math.sin(t * 4 + i * 1.7);
          ctx.fillStyle = `rgba(255,255,255,${0.7 * tw3})`;
          star(ctx, sx2 * iw * 0.9, sy2 * ih * 0.9, cw * 0.022 * tw3 + 1, cw * 0.005, 4, 0);
          ctx.fill();
        }
      }
      ctx.globalCompositeOperation = 'source-over';
      // 등급 배지
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const bfs = cw * 0.17;
      ctx.font = `italic 900 ${bfs}px ${FONT}`;
      const bx = -iw / 2 + cw * 0.06;
      const byy = -ih / 2 + cw * 0.12;
      ctx.lineJoin = 'round';
      ctx.lineWidth = bfs * 0.18;
      ctx.strokeStyle = 'rgba(10,5,25,.9)';
      ctx.strokeText(card.rar, bx, byy);
      const bg2 = ctx.createLinearGradient(0, byy - bfs / 2, 0, byy + bfs / 2);
      bg2.addColorStop(0, '#ffffff');
      bg2.addColorStop(0.55, col);
      bg2.addColorStop(1, rc.rainbow ? `hsl(${(hue + 120) % 360},100%,50%)` : rc.deep);
      ctx.fillStyle = bg2;
      ctx.fillText(card.rar, bx, byy);
      ctx.font = `800 ${cw * 0.05}px ${FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,.7)';
      ctx.textAlign = 'right';
      ctx.fillText(rc.label, iw / 2 - cw * 0.06, byy);
      ctx.textAlign = 'center';
      if (card.winner) {
        emojiAt(ctx, '👑', 0, -ch * 0.19 + Math.sin(t * 3) * 3, ch * 0.15);
        ctx.font = `900 ${cw * 0.07}px ${FONT}`;
        ctx.fillStyle = '#ffe58a';
        ctx.fillText('★ WINNER ★', 0, -ch * 0.07);
        let fs = cw * 0.2;
        ctx.font = `900 ${fs}px ${FONT}`;
        const nm = card.name;
        while (fs > 12 && ctx.measureText(nm).width > iw * 0.88) { fs -= 1; ctx.font = `900 ${fs}px ${FONT}`; }
        const shown = fitText(ctx, nm, iw * 0.9);
        ctx.save();
        ctx.translate(0, ch * 0.055 + (card.nameDy || 0) * fs);
        ctx.lineWidth = fs * 0.14;
        ctx.strokeStyle = 'rgba(10,5,25,.9)';
        ctx.strokeText(shown, 0, 0);
        const ng = ctx.createLinearGradient(0, -fs / 2, 0, fs / 2);
        ng.addColorStop(0, '#ffffff');
        ng.addColorStop(1, card.locked ? '#ffd23f' : '#d9d0ff');
        ctx.fillStyle = ng;
        if (card.locked) { ctx.shadowColor = col; ctx.shadowBlur = 20; }
        ctx.fillText(shown, 0, 0);
        ctx.restore();
      } else {
        emojiAt(ctx, card.item.e, 0, -ch * 0.08 + Math.sin(t * 2.5) * 3, ch * 0.24);
      }
      const ry = ch * 0.19;
      const rh = ch * 0.1;
      rrect(ctx, -iw / 2 + cw * 0.05, ry - rh / 2, iw - cw * 0.1, rh, rh / 2);
      ctx.fillStyle = 'rgba(0,0,0,.45)';
      ctx.fill();
      ctx.strokeStyle = rc.rainbow ? col : hexA(rc.col, 0.8);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.font = `900 ${cw * 0.075}px ${FONT}`;
      ctx.fillStyle = '#fff';
      ctx.fillText(fitText(ctx, card.winner ? '당첨!' : card.item.name, iw - cw * 0.16), 0, ry + 1);
      ctx.font = `700 ${cw * 0.05}px ${FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,.72)';
      ctx.fillText(fitText(ctx, card.winner ? '오늘의 주인공! 축하합니다' : card.item.desc, iw - cw * 0.1), 0, ch * 0.285);
      const ns = rc.stars;
      const ssz = Math.min(cw * 0.055, (iw * 0.8) / ns / 2.3);
      for (let i = 0; i < ns; i++) {
        const on = (card.stars ?? ns) > i;
        const sx3 = (i - (ns - 1) / 2) * ssz * 2.3;
        const sc = on ? 1 : 0.6;
        ctx.fillStyle = on ? (rc.rainbow ? `hsl(${(hue + i * 50) % 360},100%,65%)` : '#ffd23f') : 'rgba(255,255,255,.15)';
        ctx.shadowColor = on ? '#ffd23f' : 'transparent';
        ctx.shadowBlur = on ? 10 : 0;
        star(ctx, sx3, ch * 0.38, ssz * sc, ssz * 0.45 * sc, 5, 0);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
      if (card.stamp) {
        ctx.save();
        ctx.translate(iw * 0.24, -ch * 0.0);
        ctx.rotate(-0.35);
        const s = card.stamp;
        const sc = lerp(2.2, 1, ease.outCubic(s));
        ctx.scale(sc, sc);
        ctx.globalAlpha *= Math.min(1, s * 2);
        ctx.strokeStyle = '#ff3d5a';
        ctx.lineWidth = cw * 0.025;
        rrect(ctx, -cw * 0.17, -cw * 0.1, cw * 0.34, cw * 0.2, cw * 0.04);
        ctx.stroke();
        ctx.fillStyle = '#ff3d5a';
        ctx.font = `900 ${cw * 0.13}px ${FONT}`;
        ctx.fillText('꽝', 0, cw * 0.01);
        ctx.restore();
      }
      if (card.shine > 0 && card.shine < 1) {
        const sxp = lerp(-cw * 1.2, cw * 1.2, card.shine);
        const sg = ctx.createLinearGradient(sxp - cw * 0.3, 0, sxp + cw * 0.3, 0);
        sg.addColorStop(0, 'rgba(255,255,255,0)');
        sg.addColorStop(0.5, 'rgba(255,255,255,.45)');
        sg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.save();
        ctx.rotate(0.35);
        ctx.fillStyle = sg;
        ctx.fillRect(-cw * 1.5, -ch, cw * 3, ch * 2);
        ctx.restore();
      }
      ctx.restore();
      ctx.restore();
    }

    function drawCardBack(ctx, cw, ch) {
      rrect(ctx, -cw / 2, -ch / 2, cw, ch, cw * 0.07);
      const g = ctx.createLinearGradient(-cw / 2, -ch / 2, cw / 2, ch / 2);
      g.addColorStop(0, '#ffe58a');
      g.addColorStop(0.5, '#c08000');
      g.addColorStop(1, '#ffe58a');
      ctx.fillStyle = g;
      ctx.shadowColor = '#ffb02e';
      ctx.shadowBlur = 30;
      ctx.fill();
      ctx.shadowBlur = 0;
      const ins = cw * 0.05;
      rrect(ctx, -cw / 2 + ins, -ch / 2 + ins, cw - ins * 2, ch - ins * 2, cw * 0.05);
      const bg = ctx.createRadialGradient(0, 0, 0, 0, 0, ch * 0.6);
      bg.addColorStop(0, '#5a2bb0');
      bg.addColorStop(1, '#16063a');
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,229,138,.5)';
      ctx.lineWidth = 2;
      for (let i = 1; i <= 3; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, cw * 0.12 * i, 0, TAU);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffe58a';
      star(ctx, 0, 0, cw * 0.2, cw * 0.09, 8, t);
      ctx.fill();
      ctx.fillStyle = '#2a0c5a';
      ctx.font = `900 ${cw * 0.18}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, cw * 0.01);
    }

    function drawRibbon(ctx) {
      if (!ribbon) return;
      const { w, h } = view;
      const k = ribbon.k;
      ctx.save();
      ctx.translate(w / 2, h * 0.3);
      ctx.rotate(-0.07);
      ctx.globalAlpha = ribbon.alpha ?? 1;
      const bw = w * 1.3 * clamp(k * 1.5, 0, 1);
      const bh = Math.max(46, h * 0.13);
      const g = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0);
      g.addColorStop(0, 'rgba(255,61,139,0)');
      g.addColorStop(0.15, 'rgba(255,61,139,.95)');
      g.addColorStop(0.5, 'rgba(255,176,46,.98)');
      g.addColorStop(0.85, 'rgba(143,116,255,.95)');
      g.addColorStop(1, 'rgba(143,116,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.fillRect(-bw / 2, -bh / 2, bw, 2);
      ctx.fillRect(-bw / 2, bh / 2 - 2, bw, 2);
      const ts = clamp((k - 0.3) / 0.4, 0, 1);
      if (ts > 0) {
        const sc = ease.outBack(ts);
        ctx.scale(sc, sc);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `italic 900 ${bh * 0.42}px ${FONT}`;
        ctx.lineWidth = bh * 0.08;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(60,10,40,.8)';
        ctx.strokeText(ribbon.text, 0, -bh * 0.1);
        ctx.fillStyle = '#fff';
        ctx.fillText(ribbon.text, 0, -bh * 0.1);
        ctx.font = `800 ${bh * 0.2}px ${FONT}`;
        ctx.fillStyle = '#fff6d0';
        ctx.fillText(ribbon.sub, 0, bh * 0.28);
      }
      ctx.restore();
    }

    function drawPops(ctx) {
      for (let i = pops.length - 1; i >= 0; i--) {
        const p = pops[i];
        const k = p.age / p.life;
        if (k >= 1) { pops.splice(i, 1); continue; }
        const s = k < 0.15 ? ease.outBack(k / 0.15) : 1;
        const a = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(p.x, p.y - ease.outCubic(k) * p.rise);
        ctx.rotate(p.rot || 0);
        ctx.scale(s, s);
        ctx.font = `italic 900 ${p.size}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = p.size * 0.18;
        ctx.strokeStyle = 'rgba(20,5,40,.9)';
        ctx.strokeText(p.text, 0, 0);
        const g = ctx.createLinearGradient(0, -p.size / 2, 0, p.size / 2);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(1, p.col === 'rainbow' ? `hsl(${(t * 300) % 360},100%,60%)` : p.col);
        ctx.fillStyle = g;
        ctx.fillText(p.text, 0, 0);
        ctx.restore();
      }
    }
    function pop(text, x, y, col = '#ffd23f', size = 28, rise = 40, life = 1.2, rot = 0) {
      pops.push({ text, x, y, col, size, rise, life, age: 0, rot });
    }
    const popAt = (text, u, v, col, size, rise, life, rot) => pop(text, X(u), Y(v), col, size ?? clamp(G().MH * 0.065, 18, 40), rise, life, rot);

    /* ---------- 루프 ---------- */
    let idleT = 0;
    loop(rt, (dt) => {
      t += dt;
      const ctx = view.ctx;
      stepPhys(dt);
      fx.update(dt);
      ofx.update(dt);
      for (const p of pops) p.age += dt;
      for (const d of debris) { d.age += dt; d.vy += 900 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.rot += d.vr * dt; }
      S.sqv += (-260 * S.sq - 11 * S.sqv) * dt;
      S.sq += S.sqv * dt;
      S.mShake *= Math.exp(-dt * 7);
      if (S.mShake < 0.2) S.mShake = 0;
      S.shake *= Math.exp(-dt * 6);
      S.flash = Math.max(0, S.flash - dt * 2.4);
      S.fever = Math.max(0, S.fever - dt);
      S.ledBlink = Math.max(0, S.ledBlink - dt);
      S.beacon = Math.max(0, S.beacon - dt);
      S.dance = Math.max(0, S.dance - dt * 0.6);
      idleT += dt;
      if (idleT > 2.6) {
        idleT = 0;
        const c = caps[Math.floor(rnd() * caps.length)];
        if (c && !c.exit) { c.vy -= rr(0.8, 1.6); c.vx += rr(-0.6, 0.6); }
      }
      if (card && card.flip >= 0.5 && card.alpha > 0.5 && card.rar !== 'N' && rnd() < (card.winner ? 0.7 : 0.3)) {
        const cw = cardW();
        ofx.emit({ x: view.w / 2 + rr(-cw * 0.7, cw * 0.7), y: view.h * 0.47 + rr(-cw, cw), vy: -40, g: 0, size: rr(2, 5), life: 0.9, color: card.rar === 'UR' ? NEON[Math.floor(rnd() * NEON.length)] : RAR[card.rar].col, kind: 'star', vr: 4 });
      }

      ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      ctx.save();
      if (S.shake > 0.3) ctx.translate((rnd() - 0.5) * S.shake, (rnd() - 0.5) * S.shake);
      drawBackground(ctx);
      drawMachine(ctx);
      for (const o of outs) if (!o.inTray && !o.lifted) drawOut(ctx, o);
      drawProps(ctx);
      drawSpot(ctx);
      drawBubble(ctx);
      fx.draw(ctx);
      if (S.lights < 1) {
        ctx.fillStyle = `rgba(0,0,4,${(1 - S.lights) * 0.9})`;
        ctx.fillRect(-20, -20, view.w + 40, view.h + 40);
      }
      if (S.eyes > 0) {
        ctx.save();
        ctx.globalAlpha = S.eyes;
        drawEyes(ctx);
        ctx.restore();
      }
      drawReveal(ctx);
      drawDebris(ctx);
      drawCard(ctx);
      ofx.draw(ctx);
      for (const d of overlayDraws) d(ctx);
      drawRibbon(ctx);
      drawPops(ctx);
      ctx.restore();
      if (S.flash > 0) {
        ctx.fillStyle = `rgba(${S.flashCol},${Math.min(1, S.flash)})`;
        ctx.fillRect(0, 0, view.w, view.h);
      }
    });

    /* ---------- 소리 ---------- */
    const arp = (notes, gap = 70, dur = 0.09, vol = 0.1) => notes.forEach((f, i) => later(i * gap, () => beep(f, dur, vol)));
    const clink = () => { beep(1900, 0.05, 0.07); later(60, () => beep(2500, 0.09, 0.05)); };
    const sadTrombone = () => arp([392, 370, 349, 262], 260, 0.3, 0.09);
    const kick = (a) => { S.sqv += a * 30; };

    /* ---------- 동전 ---------- */
    async function flyCoin() {
      const MH = G().MH;
      const startU = ((view.w - G().cx) / MH) * 0.85;
      const coin = { type: 'coin', u: startU, v: 0.25, spin: 0, s: 1.1 };
      props.push(coin);
      const tu = 0.138;
      const tv = 0.655;
      await tw(650, (k) => {
        coin.u = lerp(startU, tu, ease.outCubic(k));
        coin.v = lerp(0.25, tv, k) - Math.sin(k * Math.PI) * 0.14;
        coin.spin += 0.4;
      });
      coin.spin = 0;
      await tw(180, (k) => { coin.s = 1.1 * (1 - k); coin.v = tv + k * 0.02; });
      props.splice(props.indexOf(coin), 1);
      clink();
      S.ledBlink = 0.8;
      fx.burst(X(tu), Y(tv), { count: 10, speed: 120, colors: ['#fff2a8', '#ffd23f'], kind: 'spark', life: 0.4, g: 200 });
    }

    async function insertCoin(evId) {
      await flyCoin();
      if (evId === 'coinEat') {
        logEv(evId);
        await sleep(250);
        kick(0.05);
        thud(0.3);
        popAt('꿀꺽!', 0.2, 0.6, '#ff9ccc');
        bubble = { text: '냠냠… 맛있다 😋', k: 0 };
        await tw(250, (k) => { bubble.k = k; });
        await sleep(900);
        bubble = null;
        ui.say('🪙', '어쩔 수 없지… 동전 하나 더 투입!');
        await flyCoin();
      } else if (evId === 'bonusCoins') {
        logEv(evId);
        kick(0.06);
        S.flap = 1;
        beep(1200, 0.06, 0.08);
        const coins = [];
        for (let i = 0; i < 16; i++) {
          const c = { type: 'coin', u: rr(-0.05, 0.05), v: 0.86, vu: rr(-0.9, 0.9), vv: rr(-1.4, -0.6), spin: rnd() * 6, s: 0.8, floor: 0.99 + rr(0, 0.03) };
          props.push(c);
          coins.push(c);
        }
        let prev = 0;
        await tw(1400, (k, raw) => {
          const dt = (raw - prev) * 1.4 * 1.4;
          prev = raw;
          for (const c of coins) {
            c.vv += 4.5 * dt;
            c.u += c.vu * dt;
            c.v += c.vv * dt;
            c.spin += 0.3;
            if (c.v > c.floor) {
              c.v = c.floor;
              c.vv *= -0.4;
              c.vu *= 0.7;
              if (Math.abs(c.vv) > 0.2 && rnd() < 0.3) beep(2000 + rnd() * 800, 0.03, 0.03);
            }
          }
        });
        S.flap = 0;
        popAt('장난감 동전…', 0, 0.78, '#ffd23f', null, 40, 1.4);
        await tw(400, (k) => { for (const c of coins) c.s = 0.8 * (1 - k); });
        for (const c of coins) props.splice(props.indexOf(c), 1);
      }
    }

    /* ---------- 손잡이 ---------- */
    async function clickCrank(dir = 1, ms = 300) {
      const a0 = S.crank;
      await tw(ms, (k) => { S.crank = a0 + dir * (Math.PI / 2) * k; }, ease.outBack);
      tick(0.4);
      beep(dir > 0 ? 210 : 150, 0.035, 0.07);
      stir(0.8);
      kick(0.012);
      await sleep(60);
    }

    async function turnCrank(evId) {
      if (evId === 'jam') {
        await clickCrank();
        await clickCrank();
        logEv(evId);
        const a = S.crank;
        popAt('!', 0.1, 0.6, '#ff4040', null, 30, 1);
        await tw(900, (k) => { S.crank = a + Math.sin(k * 70) * 0.05; });
        S.crank = a;
        popAt('끼익…', -0.05, 0.58, '#ffb347', null, 30, 1.2);
        await sleep(300);
        const fist = { e: '👊', u: -0.8, v: 0.62, size: 0.12, rot: 0 };
        props.push(fist);
        await tw(350, (k) => { fist.u = lerp(-0.8, -0.32, ease.inCubic(k)); });
        thud(0.7);
        S.shake = 10;
        S.mShake = 8;
        kick(0.08);
        stir(2.5);
        fx.burst(X(-0.27), Y(0.62), { count: 22, speed: 260, colors: ['#ffe14d', '#fff', '#ff9ccc'], kind: 'star', size: 5, life: 0.7, g: 200 });
        fx.ring(X(-0.27), Y(0.62), 'rgba(255,255,255,.9)', 6, 200, 0.4, 3);
        popAt('툭!', -0.32, 0.53, '#ffe14d', null, 30, 1, -0.2);
        ui.say('👊', '툭! 한 대 쳤더니 해결 ✌️');
        await tw(300, (k) => { fist.u = lerp(-0.32, -0.85, k); fist.alpha = 1 - k; });
        props.splice(props.indexOf(fist), 1);
        await clickCrank(1, 250);
        await clickCrank(1, 250);
      } else if (evId === 'reverse') {
        logEv(evId);
        await clickCrank(-1, 380);
        await clickCrank(-1, 380);
        popAt('?', 0.1, 0.6, '#9fe8ff', null, 30, 1);
        await sleep(400);
        ui.say('🔄', '아 이쪽이 아니구나… 다시 정방향으로!');
        for (let i = 0; i < 4; i++) await clickCrank(1, 200);
      } else {
        for (let i = 0; i < 4; i++) await clickCrank(1, i === 3 ? 340 : 250);
      }
    }

    /* ---------- 배출 ---------- */
    const lowest = () => caps.filter((x) => !x.exit).reduce((m, x) => (x.y > m.y ? x : m));
    async function exitGlobe(prefGold = false) {
      let c = prefGold ? caps.find((x) => x.gold && !x.exit) : null;
      if (!c) c = lowest();
      c.exit = true;
      const x0 = c.x;
      const y0 = c.y;
      await tw(380, (k) => { c.x = lerp(x0, 0, k); c.y = lerp(y0, 0.9, k); c.s = 1 - k * 0.6; c.rot += 0.2; });
      caps.splice(caps.indexOf(c), 1);
      return c;
    }

    async function rollOut(o, targetU = 0) {
      o.inTray = true;
      o.u = 0;
      o.v = 0.83;
      o.s = 0.7;
      thud(0.45);
      kick(-0.03);
      S.flap = 1;
      await tw(600, (k) => {
        o.v = lerp(0.83, 0.857, ease.outBounce(k));
        o.u = lerp(0, targetU, ease.outCubic(k));
        o.s = lerp(0.7, 1, Math.min(1, k * 2));
        o.rot += 0.18 * (1 - k);
      });
      S.flap = 0;
      tick(0.25);
    }

    async function dropCapsules(evId) {
      const list = [];
      if (evId === 'golden') {
        logEv(evId);
        const c = lowest();
        c.gold = true;
        c.glow = true;
        const { x: gx, y: gy, R } = globe();
        fx.burst(gx + c.x * R, gy + c.y * R, { count: 30, speed: 200, colors: ['#fff6c0', '#ffd23f', '#ffb02e'], kind: 'star', size: 4, life: 0.9, g: 0 });
        arp([1046, 1318, 1568, 2093], 80, 0.1, 0.08);
        S.flash = 0.35;
        S.flashCol = '255,220,120';
        await sleep(900);
        const gc = await exitGlobe(true);
        const o = { c: { col: gc.col, gold: true }, rot: 0 };
        outs.push(o);
        await rollOut(o);
        list.push(o);
        return list;
      }
      const c1 = await exitGlobe();
      const o1 = { c: { col: c1.col }, rot: c1.rot };
      outs.push(o1);
      if (evId === 'double') {
        logEv(evId);
        const p1 = rollOut(o1, -0.045);
        await sleep(200);
        const c2 = await exitGlobe();
        await p1;
        const o2 = { c: { col: c2.col }, rot: c2.rot };
        outs.push(o2);
        await rollOut(o2, 0.045);
        popAt('1+1!', 0, 0.76, '#3dffa8');
        list.push(o1, o2);
      } else {
        await rollOut(o1);
        list.push(o1);
      }
      if (evId === 'rollAway') {
        logEv(evId);
        const o = o1;
        o.inTray = false;
        const edge = -((view.w / 2) / G().MH) * 0.82;
        const fv = 1.0 - OUT_R * 0.6;
        await tw(500, (k) => { o.u = lerp(0, 0.06, k); o.v = lerp(0.857, fv, ease.outBounce(k)); o.rot += 0.2; });
        thud(0.4);
        popAt('앗!', 0.08, 0.86, '#ff9ccc');
        await tw(1100, (k) => { o.u = lerp(0.06, edge, ease.outQuad(k)); o.rot -= 0.22 * (1 - k * 0.6); });
        thud(0.3);
        S.shake = 4;
        popAt('쿵', edge + 0.05, 0.9, '#fff', null, 25, 0.8);
        await sleep(350);
        ui.say('😮‍💨', '데굴데굴… 다행히 다시 굴러 돌아왔다');
        await tw(1000, (k) => { o.u = lerp(edge, -0.02, ease.inOutCubic(k)); o.rot += 0.2 * Math.sin(k * Math.PI); });
      } else if (evId === 'cat') {
        logEv(evId);
        const o = list[0];
        const startU = ((view.w / 2) / G().MH) * 0.95;
        const cat = { e: '🐈', u: startU, v: 0.955, size: 0.13, rot: 0 };
        props.push(cat);
        await tw(900, (k) => { cat.u = lerp(startU, 0.2, ease.outCubic(k)); cat.rot = Math.sin(k * 20) * 0.08; });
        const bu = o.u;
        for (let i = 0; i < 3; i++) {
          popAt(i < 2 ? '툭' : '툭툭!', 0.14, 0.8 - i * 0.03, '#ffe14d', null, 20, 0.7);
          tick(0.3);
          await tw(220, (k) => { o.rot += 0.35; o.u = bu + Math.sin(k * Math.PI) * 0.012; });
        }
        popAt('냥~', 0.22, 0.86, '#ff9ccc');
        beep(880, 0.08, 0.06);
        later(100, () => beep(660, 0.12, 0.06));
        await tw(800, (k) => { cat.u = lerp(0.2, startU, ease.inCubic(k)); });
        props.splice(props.indexOf(cat), 1);
      }
      return list;
    }

    /* ---------- 뽑기 전 이벤트 ---------- */
    async function preEvent(id) {
      logEv(id);
      switch (id) {
        case 'rateUp': {
          S.rateUp = true;
          S.ticker = '확률 UP!';
          hud();
          ribbon = { text: '★ 확률 UP ★', sub: 'SSR 확률 2배! (기분상)', k: 0, alpha: 1 };
          arp([523, 659, 784, 1046, 1318], 70, 0.12, 0.09);
          await tw(800, (k) => { ribbon.k = k; });
          for (const c of caps) c.glow = rnd() < 0.3;
          await sleep(900);
          await tw(300, (k) => { ribbon.alpha = 1 - k; });
          ribbon = null;
          for (const c of caps) if (!c.gold) c.glow = false;
          S.ticker = null;
          break;
        }
        case 'blackout': {
          thud(0.5);
          beep(80, 0.3, 0.12);
          S.lights = 0;
          await sleep(500);
          await tw(400, (k) => { S.eyes = k; });
          ui.say('👀', '…어둠 속에서 뭔가가 쳐다보고 있다');
          await sleep(1000);
          await tw(200, (k) => { S.eyes = 1 - k; });
          for (const v of [0.6, 0, 0.8, 0.1, 1]) { S.lights = v; tick(0.2); await sleep(110); }
          S.lights = 1;
          ui.say('💡', '전기 복구! 휴~');
          await sleep(300);
          break;
        }
        case 'refill': {
          S.ticker = '리필 중…';
          await tw(400, (k) => { S.capLift = ease.outBack(k); });
          const n = 7;
          for (let i = 0; i < n; i++) {
            const c = makeCap(rr(-0.25, 0.25), -0.7);
            c.vy = 1.5;
            caps.push(c);
            tick(0.2);
            await sleep(140);
          }
          await sleep(300);
          await tw(300, (k) => { S.capLift = 1 - k; });
          thud(0.25);
          popAt(`+${n} 캡슐`, 0, 0.0, '#3dffa8');
          S.ticker = null;
          break;
        }
        case 'fever': {
          S.fever = 6;
          S.ticker = 'FEVER!!';
          arp([523, 659, 784, 659, 784, 1046, 784, 1046], 110, 0.09, 0.07);
          for (let i = 0; i < 3; i++) { stir(0.7); kick(0.02); await sleep(330); }
          await sleep(500);
          S.ticker = null;
          break;
        }
        case 'talk': {
          const line = TALK[Math.floor(rnd() * TALK.length)];
          bubble = { text: line, k: 0 };
          await tw(250, (k) => { bubble.k = k; });
          for (let i = 0; i < 4; i++) { kick(0.02); beep(500 + rnd() * 400, 0.05, 0.05); await sleep(170); }
          ui.say('💬', `기계: "${line}"`);
          await sleep(900);
          await tw(200, (k) => { bubble.k = 1 - k; });
          bubble = null;
          break;
        }
        case 'quake': {
          for (let i = 0; i < 6; i++) {
            S.mShake = 10;
            S.shake = 6;
            kick(0.05);
            stir(1.8);
            thud(0.25);
            await sleep(220);
          }
          await sleep(300);
          break;
        }
        case 'zeroG': {
          arp([392, 523, 659, 880], 120, 0.2, 0.06);
          S.grav = -0.6;
          await tw(500, (k) => { S.zeroG = k; });
          await sleep(1200);
          S.grav = 4.5;
          await tw(300, (k) => { S.zeroG = 1 - k; });
          for (let i = 0; i < 5; i++) later(i * 70, () => tick(0.2));
          popAt('우르르', 0.0, 0.35, '#c9b8ff', null, 30, 1);
          await sleep(500);
          break;
        }
        case 'dance': {
          S.dance = 1.4;
          const notes = ['♪', '♫', '♬'];
          for (let i = 0; i < 6; i++) {
            fx.emit({ x: X(rr(-0.3, 0.3)), y: Y(rr(0.1, 0.4)), vy: -50, vx: rr(-20, 20), g: 0, drag: 0.98, life: 1.2, size: 26, kind: 'emoji', text: notes[i % 3] });
            beep([523, 659, 784, 659, 880, 784][i], 0.1, 0.06);
            kick(0.03);
            await sleep(240);
          }
          await sleep(300);
          break;
        }
        default: break;
      }
    }

    /* ---------- 공개 연출 ---------- */
    async function shakeBurst(amp, ms = 420, crackTo = null) {
      const c0 = rv.crack;
      tick(0.3);
      await tw(ms, (k) => {
        rv.wob = amp * Math.sin(k * Math.PI);
        if (crackTo != null) rv.crack = lerp(c0, crackTo, k);
      });
      rv.wob = 0;
      thud(0.15 + amp * 0.1);
    }

    async function promote(to) {
      const rc = RAR[to];
      const prev = rv.rar;
      rv.rar = to;
      rv.col = rc.col;
      rv.rainbow = !!rc.rainbow;
      const idx = ORDER.indexOf(to);
      rv.aura = Math.min(1, 0.35 + idx * 0.18);
      S.flash = 0.25 + idx * 0.1;
      S.flashCol = rc.rainbow ? '255,230,255' : hexRgb(rc.col);
      S.shake = 4 + idx * 3;
      ofx.ring(rv.px, rv.py, rc.rainbow ? 'rgba(255,255,255,1)' : rc.col, rv.pr, 500, 0.7, 6);
      ofx.burst(rv.px, rv.py, { count: 30 + idx * 12, speed: 320 + idx * 60, colors: rc.rainbow ? NEON : [rc.col, '#ffffff'], kind: 'star', size: 4, life: 0.9, g: 120 });
      arp([392, 523, 659, 784, 1046, 1318].slice(0, 2 + idx), 60, 0.1, 0.09);
      if (prev !== to) pop(`${prev} ▶ ${to}!`, rv.px, rv.py - rv.pr * 1.6, rc.rainbow ? 'rainbow' : rc.col, clamp(view.h * 0.07, 22, 46), 30, 1.3);
      if (idx >= 2) await tw(300, (k) => { rv.pillar = Math.max(rv.pillar, k * (idx >= 3 ? 1 : 0.55)); });
      if (idx >= 3) await tw(300, (k) => { rv.rays = Math.max(rv.rays, k * (idx >= 4 ? 1 : 0.7)); });
    }

    async function liftCapsule(o) {
      o.lifted = true;
      rv = { fromU: o.u, fromV: o.v, lift: 0, c: o.c, scale: 1, wob: 0, crack: 0, cracks: makeCracks(), aura: 0, col: '#ffffff', rainbow: false, pillar: 0, rays: 0, rar: 'N', rot: o.rot, px: 0, py: 0, pr: 1 };
      tick(0.3);
      beep(330, 0.12, 0.05);
      later(80, () => beep(440, 0.12, 0.05));
      const r0 = o.rot;
      await tw(650, (k) => { rv.lift = k; S.dim = k; rv.rot = r0 * (1 - k); }, ease.inOutCubic);
      outs.splice(outs.indexOf(o), 1);
      ofx.ring(rv.px, rv.py, 'rgba(255,255,255,.7)', rv.pr, 200, 0.5, 2);
    }

    function bang(open) {
      rv.hidden = true;
      S.flash = 1;
      S.flashCol = '255,255,255';
      S.shake = 16;
      boom(0.7);
      beep(1568, 0.15, 0.08);
      const { px, py, pr } = rv;
      debris.push({ top: true, c: rv.c, r: pr, x: px, y: py, vx: rr(-260, -120), vy: -620, rot: 0, vr: -6, age: 0, life: 1.4 });
      debris.push({ top: false, c: rv.c, r: pr, x: px, y: py, vx: rr(120, 260), vy: -380, rot: 0, vr: 5, age: 0, life: 1.4 });
      const cols = rv.rainbow ? NEON : [rv.col, '#ffffff', mix(rv.col, '#ffffff', 0.5)];
      ofx.burst(px, py, { count: open ? 90 : 40, speed: open ? 620 : 380, colors: cols, kind: 'spark', size: 4, life: 1, g: 200 });
      ofx.burst(px, py, { count: open ? 50 : 20, speed: 420, colors: cols, kind: 'confetti', size: 5, life: 1.6, g: 500 });
      ofx.ring(px, py, 'rgba(255,255,255,1)', pr, 900, 0.6, 8);
      ofx.emit({ x: px, y: py, size: pr * 3, grow: pr * 8, life: 0.5, color: 'rgba(255,255,255,.9)', kind: 'glow' });
    }

    async function showCard(cd) {
      card = { flip: 0, scale: 0, alpha: 1, stars: 0, shine: 0, ...cd };
      await tw(380, (k) => { card.scale = ease.outBack(k); });
      tick(0.3);
      await tw(520, (k) => { card.flip = k; }, ease.inOutCubic);
      beep(880, 0.06, 0.07);
      S.flash = Math.max(S.flash, 0.3);
      const ns = RAR[card.rar].stars;
      for (let i = 0; i < ns; i++) {
        card.stars = i + 1;
        beep(880 + i * 140, 0.07, 0.07);
        await sleep(card.rar === 'N' ? 90 : 120);
      }
      const c = card;
      rt.run(() => tw(700, (k) => { c.shine = k; }));
    }

    async function hideCard() {
      const c = card;
      const r = rv;
      const p0 = r ? r.pillar : 0;
      const ry0 = r ? r.rays : 0;
      const a0 = r ? r.aura : 0;
      await tw(360, (k) => {
        c.scale = 1 - k * 0.6;
        c.alpha = 1 - k;
        c.dy = -k * 0.15;
        c.rot = k * 0.2;
        S.dim = 1 - k;
        if (r) { r.pillar = p0 * (1 - k); r.rays = ry0 * (1 - k); r.aura = a0 * (1 - k); }
      }, ease.inCubic);
      card = null;
      rv = null;
    }

    async function revealJunk(o, revEv, item, quick) {
      await liftCapsule(o);
      ui.say('🤔', quick ? '남은 캡슐도 열어보자!' : '두근두근… 열어볼까?', false);
      let rar = item.r;
      if (revEv === 'fakeRare') {
        logEv(revEv);
        await shakeBurst(0.6, 380, 0.15);
        for (const step of ['R', 'SR', 'SSR', 'UR']) {
          await promote(step);
          await shakeBurst(0.6 + ORDER.indexOf(step) * 0.15, 330, rv.crack + 0.15);
        }
        ui.say('🌈', '무지개!? 설마 벌써 당첨…?!');
        await shakeBurst(1.2, 500, 0.9);
        await sleep(200);
        thud(0.5);
        S.flash = 0.6;
        S.flashCol = '120,120,140';
        rv.rainbow = false;
        rv.col = '#8a8fa0';
        pop('…어라?', rv.px, rv.py - rv.pr * 1.6, '#aab', 40, 20, 0.9);
        const p0 = rv.pillar;
        const ry0 = rv.rays;
        const a0 = rv.aura;
        await tw(500, (k) => { rv.pillar = p0 * (1 - k); rv.rays = ry0 * (1 - k); rv.aura = lerp(a0, 0.2, k); });
        bang(false);
        rar = 'N';
        await showCard({ item, rar, stamp: 0 });
        sadTrombone();
        pop('가짜 레어였다…', view.w / 2, view.h * 0.12, '#c9d3e6', clamp(view.h * 0.06, 18, 36), 10, 1.8);
        await tw(300, (k) => { card.stamp = k; });
        thud(0.4);
        ui.say('😭', `가짜 레어! 결과는… ${item.name}`);
        await sleep(1500);
      } else if (revEv === 'promote' && rar !== 'N') {
        logEv(revEv);
        rv.aura = 0.3;
        await shakeBurst(0.5, 380, 0.2);
        for (const step of ORDER.slice(1, ORDER.indexOf(rar) + 1)) {
          await promote(step);
          await shakeBurst(0.7, 380, rv.crack + 0.25);
        }
        await shakeBurst(1, 400, 1);
        bang(true);
        await showCard({ item, rar });
        ui.say(item.e, `${rar} 등급! …인데 ${item.name}? ${item.desc}`);
        await sleep(1500);
      } else {
        if (rar !== 'N') { rv.rar = 'N'; await promote(rar); } else rv.aura = 0.3;
        if (revEv === 'stuck') await stuckOpen();
        else {
          const n = quick ? 1 : 2;
          for (let i = 0; i < n; i++) await shakeBurst(0.5 + i * 0.3, 380, (i + 1) / n);
        }
        bang(rar !== 'N');
        await showCard({ item, rar, stamp: 0 });
        if (rar === 'N') {
          sadTrombone();
          await tw(260, (k) => { card.stamp = k; });
          thud(0.35);
        }
        ui.say(item.e, `${item.name}! ${item.desc}`);
        await sleep(quick ? 1000 : 1300);
      }
      ui.log(item.e, `PULL ${pullNo}: ${item.name}`, { win: false, text: rar === 'N' ? '꽝' : `${rar} 꽝` });
      await hideCard();
    }

    async function stuckOpen() {
      logEv('stuck');
      for (let i = 0; i < 3; i++) {
        await shakeBurst(0.4, 300, Math.min(rv.crack, 0.3) + 0.05);
        pop(['끄응…', '으으…', '안 열려!'][i], rv.px + rr(-40, 40), rv.py - rv.pr * 1.5, '#ffb347', 24, 20, 0.8);
      }
      const rp = revealPos();
      const ham = { x: rp.x + rp.r * 3, rot: 0.8 };
      const draw = (ctx) => emojiAt(ctx, '🔨', ham.x, rp.y - rp.r * 1.6, rp.r * 1.4, 1, ham.rot);
      overlayDraws.add(draw);
      ui.say('🔨', '안 열리면… 망치다!');
      try {
        await tw(300, (k) => { ham.rot = lerp(0.8, -0.6, k); });
        await tw(140, (k) => { ham.rot = lerp(-0.6, 1.1, ease.inCubic(k)); ham.x = lerp(rp.x + rp.r * 3, rp.x + rp.r * 1.5, k); });
        thud(0.8);
        S.shake = 14;
        rv.crack = 1;
        pop('쾅!', rp.x + rp.r * 1.2, rp.y - rp.r * 1.2, '#ffe14d', 40, 30, 0.8, 0.2);
        ofx.burst(rp.x + rp.r * 0.8, rp.y - rp.r * 0.5, { count: 20, speed: 260, colors: ['#ffe14d', '#fff'], kind: 'star', size: 5, life: 0.6, g: 200 });
        await sleep(250);
      } finally {
        overlayDraws.delete(draw);
      }
    }

    async function revealWinner(o, winner, revEv) {
      const target = rnd() < 0.45 ? 'UR' : 'SSR';
      await liftCapsule(o);
      rv.aura = 0.25;
      ui.say('😐', '회색빛… 이번에도 꽝인가…?');
      await shakeBurst(0.35, 380, 0.08);
      await sleep(150);
      await shakeBurst(0.45, 420, 0.15);
      const lines = { R: ['💙', '오? 파란빛이 새어 나온다!'], SR: ['💜', '보랏빛!? SR 승급!'], SSR: ['💛', '금빛이다!!! SSR!!!'], UR: ['🌈', '무지개!!!!! UR 확정!!!'] };
      for (const step of ORDER.slice(1, ORDER.indexOf(target) + 1)) {
        await promote(step);
        ui.say(lines[step][0], lines[step][1]);
        const idx = ORDER.indexOf(step);
        await shakeBurst(0.55 + idx * 0.15, 420, Math.min(0.9, rv.crack + 0.2));
        await sleep(120);
      }
      if (revEv === 'stuck') await stuckOpen();
      else {
        ui.say('💥', '열린다…!');
        for (let i = 0; i < 3; i++) await shakeBurst(1 + i * 0.2, 260, 1);
      }
      bang(true);
      ui.log(RAR[target].rainbow ? '🌈' : '🌟', `PULL ${pullNo}: ${target} 캡슐 개봉!`);
      const names = participants.map((p) => p.name);
      const rndName = () => names[Math.floor(rnd() * names.length)];
      await showCard({ winner: true, rar: target, name: rndName(), locked: false });
      ui.say('🎰', '이름이 돌아간다…!');
      let delay = 55;
      let last = '';
      while (delay < 280) {
        let nm = rndName();
        for (let g = 0; g < 5 && nm === last && names.length > 1; g++) nm = rndName();
        last = nm;
        card.name = nm;
        await tw(Math.min(delay, 90), (k) => { card.nameDy = (1 - k) * -0.6; });
        tick(0.25);
        if (delay > 90) await sleep(delay - 90);
        delay *= 1.16;
      }
      await sleep(250);
      card.name = winner.name;
      card.locked = true;
      card.nameDy = 0;
      S.flash = 0.9;
      S.flashCol = '255,240,200';
      S.shake = 12;
      boom(0.5);
      fanfare();
      const c = card;
      c.shine = 0;
      rt.run(() => tw(900, (k) => { c.shine = k; }));
      const cols = RAR[target].rainbow ? NEON : ['#ffd23f', '#fff6c0', '#ffb02e', '#ffffff'];
      for (let i = 0; i < 3; i++) {
        ofx.burst(view.w * (0.2 + i * 0.3), view.h * 0.02, { count: 50, speed: 380, colors: cols, kind: 'confetti', size: 5, life: 2.4, g: 380, angle: Math.PI / 2, spread: Math.PI * 0.8 });
      }
      ofx.burst(view.w / 2, view.h * 0.47, { count: 70, speed: 560, colors: cols, kind: 'star', size: 6, life: 1.4, g: 150 });
      ofx.ring(view.w / 2, view.h * 0.47, 'rgba(255,255,255,1)', 20, 700, 0.8, 6);
      ui.say('🏆', `${winner.name} 당첨! ${target} 등급 대박!`);
      ui.log('🏆', `${winner.name}`, { win: true, text: '당첨' });
      rt.run(() => tw(450, (k) => { c.dy = 0.07 * k; c.scale = 1 - 0.08 * k; }, ease.inOutCubic));
      await ui.banner('🏆 WINNER', 1700, RAR[target].rainbow ? 'rainbow' : 'gold');
      await sleep(400);
    }

    /* ---------- 진행 ---------- */
    let junkDeck = [];
    function nextJunk(nonN = false) {
      if (!junkDeck.length) junkDeck = JUNK.slice().sort(() => rnd() - 0.5);
      if (nonN) {
        const i = junkDeck.findIndex((j) => j.r !== 'N');
        if (i >= 0) return junkDeck.splice(i, 1)[0];
        const pool = JUNK.filter((j) => j.r !== 'N');
        return pool[Math.floor(rnd() * pool.length)];
      }
      return junkDeck.pop();
    }
    function nextNJunk() {
      if (!junkDeck.length) junkDeck = JUNK.slice().sort(() => rnd() - 0.5);
      const i = junkDeck.findIndex((j) => j.r === 'N');
      if (i >= 0) return junkDeck.splice(i, 1)[0];
      return JUNK[0];
    }

    const used = new Set();
    function pickEv(phase, prob) {
      if (rnd() > prob) return null;
      const pool = PHASE_POOLS[phase];
      const fresh = pool.filter((id) => !used.has(id));
      const from = fresh.length ? fresh : pool;
      const id = from[Math.floor(rnd() * from.length)];
      used.add(id);
      return id;
    }
    function logEv(id) {
      const e = EV[id];
      ui.say(e.e, e.text);
      ui.log(e.e, `${e.name} — ${e.text}`);
    }

    function hud() {
      ui.setHud(`
        <span class="gm-chip" style="left:12px;top:10px">🎁 ${pullNo ? `PULL ${pullNo} / ${totalPulls}` : 'READY'}</span>
        <span class="gm-chip" style="right:12px;top:10px">👥 ${participants.length}명</span>
        ${S.rateUp ? '<span class="gm-chip" style="left:12px;top:46px;color:#ffe14d">📈 확률 UP</span>' : ''}`);
    }

    let finished = false;
    const run = async () => {
      startBtn.hidden = true;
      ui.speedBtn.hidden = false;
      const winner = participants[randomInt(participants.length)];
      const jokes = 2;
      totalPulls = jokes + 1;
      await ui.banner('GACHA TIME!', 1000);
      ui.say('🎁', `캡슐 ${totalPulls}번 뽑기! 마지막 캡슐 안에 당첨자의 이름이 들어 있어요`);
      await sleep(500);
      for (let i = 0; i < totalPulls; i++) {
        pullNo = i + 1;
        hud();
        const final = i === totalPulls - 1;
        if (final) {
          await ui.banner('LAST PULL', 1150, 'gold');
          ui.say('🌟', '마지막 캡슐! 이번엔 진짜 이름이 들어 있다…');
        } else {
          await ui.banner(`PULL ${pullNo}`, 800);
          ui.say('🪙', `${pullNo}번째 뽑기! 동전 투입~`);
        }
        const pre = pickEv('pre', final ? 0.5 : jokes === 3 ? 0.45 : 0.7);
        if (pre) await preEvent(pre);
        await insertCoin(pickEv('coin', jokes === 3 ? 0.25 : 0.35));
        ui.say('🔄', '손잡이를 드르륵 돌린다!', false);
        await turnCrank(pickEv('crank', 0.45));
        const capsules = await dropCapsules(pickEv('drop', 0.6));
        if (final) {
          let real = capsules[0];
          if (capsules.length > 1) {
            await revealJunk(capsules[0], null, nextNJunk(), true);
            ui.say('😏', '하나는 꽝… 그럼 남은 하나가 진짜다!');
            real = capsules[1];
            await sleep(400);
          }
          await revealWinner(real, winner, rnd() < 0.35 ? 'stuck' : null);
          if (!finished) {
            finished = true;
            finish({ id: winner.id, name: winner.name });
          }
          return;
        }
        for (let k = 0; k < capsules.length; k++) {
          const o = capsules[k];
          const revEv = k === 0 ? pickEv('reveal', 0.6) : null;
          let item;
          if (o.c.gold) item = GOLD_JUNK;
          else if (revEv === 'promote') item = nextJunk(true);
          else if (revEv === 'fakeRare') item = nextNJunk();
          else item = nextJunk();
          await revealJunk(o, revEv, item, k > 0);
        }
        if (S.rateUp) { S.rateUp = false; hud(); }
        await sleep(300);
      }
    };

    // 준비 화면
    fillGlobe(22);
    hud();
    ui.say('🎁', `${participants.length}명의 이름이 담긴 가챠 머신! 버튼을 눌러 뽑아보세요`);
    startBtn.addEventListener('click', () => {
      unlockAudio();
      rt.run(run);
    });
    return () => rt.destroy();
  },
};

function rgbOf(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function hexA(hex, a) {
  const [r, g, b] = rgbOf(hex);
  return `rgba(${r},${g},${b},${a})`;
}
function hexRgb(hex) {
  return rgbOf(hex).join(',');
}
function mix(a, b, k) {
  const A = rgbOf(a);
  const B = rgbOf(b);
  return `rgb(${Math.round(A[0] + (B[0] - A[0]) * k)},${Math.round(A[1] + (B[1] - A[1]) * k)},${Math.round(A[2] + (B[2] - A[2]) * k)})`;
}
