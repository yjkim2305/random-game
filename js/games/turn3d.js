// 턴제 게임 공용 도우미 (펭귄 얼음깨기 · 블록 타워)
// - 작은 3D 엔진: 원근 카메라, 회전 가능한 상자 그리기(면 컬링·조명)
// - 턴 순서 계획: 당첨자는 crypto 로 먼저 정하고, "발동" 턴이 당첨자에게 오도록 순서를 짠다
// - 턴 HUD(현재 차례·다음 순서·긴장도), 공용 턴 이벤트(수호천사·더블 턴·역회전·카운트다운...)
// - 추가 효과음(삐걱, 똑똑, 심장 박동, 환호...) — 연출 전용
import { randomInt, shuffle } from '../random.js';
import { beep } from '../fx.js';
import { TAU, rnd, rr, clamp, emojiAt, ease } from './kit.js';

/* =========================================================
 * 3D
 * ======================================================= */
export function makeCam(o = {}) {
  return { yaw: 0.6, pitch: 0.5, dist: 14, tx: 0, ty: 0, tz: 0, ppu: 40, cx: 0, cy: 0, ...o };
}

/** 프레임마다 한 번: 삼각함수·카메라 위치 캐시 */
export function camPrep(c) {
  c.cyw = Math.cos(c.yaw); c.syw = Math.sin(c.yaw);
  c.cp = Math.cos(c.pitch); c.sp = Math.sin(c.pitch);
  c.F = c.dist * c.ppu;
  const f = [c.syw * c.cp, c.cyw * c.cp, -c.sp];
  c.pos = [c.tx - f[0] * c.dist, c.ty - f[1] * c.dist, c.tz - f[2] * c.dist];
  return c;
}

/** 월드(x,y,z; z 위) → [sx, sy, depth, scale] */
export function proj(c, x, y, z) {
  const dx = x - c.tx; const dy = y - c.ty; const dz = z - c.tz;
  const rx = dx * c.cyw - dy * c.syw;
  const ry = dx * c.syw + dy * c.cyw;
  const f = ry * c.cp - dz * c.sp;
  const u = ry * c.sp + dz * c.cp;
  const depth = Math.max(0.5, c.dist + f);
  const s = c.F / depth;
  return [c.cx + rx * s, c.cy - u * s, depth, s];
}

/* 3x3 행렬 (행 우선 9칸) */
export const M3 = {
  I: () => [1, 0, 0, 0, 1, 0, 0, 0, 1],
  mul(a, b) {
    const r = new Array(9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
    return r;
  },
  axis(ax, ay, az, ang) {
    const l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
    const c = Math.cos(ang); const s = Math.sin(ang); const C = 1 - c;
    return [
      c + ax * ax * C, ax * ay * C - az * s, ax * az * C + ay * s,
      ay * ax * C + az * s, c + ay * ay * C, ay * az * C - ax * s,
      az * ax * C - ay * s, az * ay * C + ax * s, c + az * az * C,
    ];
  },
  rz: (a) => M3.axis(0, 0, 1, a),
  apply(m, x, y, z) {
    return [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];
  },
};

const LIGHT = (() => { const v = [-0.45, -0.6, 0.85]; const l = Math.hypot(...v); return v.map((k) => k / l); })();
export const lightDir = LIGHT;

const CORNERS = [
  [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
  [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
];
// 각 면: 꼭짓점 4개. pts[0]→pts[1] 이 u, pts[0]→pts[3] 이 v
const FACES = [
  { id: 'top', idx: [4, 5, 6, 7], n: [0, 0, 1] },
  { id: 'bottom', idx: [3, 2, 1, 0], n: [0, 0, -1] },
  { id: '-y', idx: [0, 1, 5, 4], n: [0, -1, 0] },
  { id: '+y', idx: [2, 3, 7, 6], n: [0, 1, 0] },
  { id: '-x', idx: [3, 0, 4, 7], n: [-1, 0, 0] },
  { id: '+x', idx: [1, 2, 6, 5], n: [1, 0, 0] },
];

/** 상자의 보이는 면들. box: {x,y,z,hx,hy,hz,R?} → [{id, pts, world, shade, n}] */
export function boxFaces(c, b) {
  const R = b.R;
  const wc = CORNERS.map(([a, bb, cc]) => {
    let lx = a * b.hx; let ly = bb * b.hy; let lz = cc * b.hz;
    if (R) [lx, ly, lz] = M3.apply(R, lx, ly, lz);
    return [b.x + lx, b.y + ly, b.z + lz];
  });
  const out = [];
  for (const f of FACES) {
    const n = R ? M3.apply(R, ...f.n) : f.n;
    const w = f.idx.map((i) => wc[i]);
    const mx = (w[0][0] + w[2][0]) / 2; const my = (w[0][1] + w[2][1]) / 2; const mz = (w[0][2] + w[2][2]) / 2;
    const vis = n[0] * (mx - c.pos[0]) + n[1] * (my - c.pos[1]) + n[2] * (mz - c.pos[2]);
    if (vis >= 0) continue;
    const dl = n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2];
    out.push({ id: f.id, n, world: w, pts: w.map((p) => proj(c, p[0], p[1], p[2])), shade: dl });
  }
  return out;
}

export function polyPath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

/** 면 위 (u,v ∈ 0..1) 지점 → 화면 좌표 (쌍선형) */
export function faceAt(face, u, v) {
  const [a, b, cc, d] = face.pts;
  const x = (a[0] * (1 - u) + b[0] * u) * (1 - v) + (d[0] * (1 - u) + cc[0] * u) * v;
  const y = (a[1] * (1 - u) + b[1] * u) * (1 - v) + (d[1] * (1 - u) + cc[1] * u) * v;
  return [x, y];
}

export function rgba(r, g, b, a = 1) { return `rgba(${r | 0},${g | 0},${b | 0},${a})`; }

/* =========================================================
 * 턴 계획
 * ======================================================= */
export const TURN_TAGS = {
  pass: { emoji: '😇', name: '수호천사 패스' },
  double: { emoji: '⚡', name: '더블 턴' },
  reverse: { emoji: '🔄', name: '순서 역회전' },
  hesitate: { emoji: '⏳', name: '망설임 카운트다운' },
  pray: { emoji: '🙏', name: '기도하기' },
  blind: { emoji: '🙈', name: '눈 감고 하기' },
  cheer: { emoji: '📣', name: '응원단 등장' },
  lucky: { emoji: '🍀', name: '행운의 부적' },
  breath: { emoji: '😮‍💨', name: '심호흡' },
};

/**
 * winner 를 crypto 로 뽑고, 정확히 T 번째 "행동"(패스 제외)이 winner 의 차례가 되도록 순서를 만든다.
 * 순서 구조(더블 턴·역회전·패스)는 연출용으로 먼저 짜고, 마지막 행동자 자리와 winner 자리를 바꾼다.
 * 반환 turns: [{player, pass, tags:[]}]
 */
export function planTurns(participants, { minT, maxT }) {
  const n = participants.length;
  const winner = participants[randomInt(n)];
  const T = minT + randomInt(maxT - minT + 1);
  const cycle = shuffle(participants);
  const raw = [];
  let p = 0;
  let dir = 1;
  let acts = 0;
  let passes = 0;
  const step = () => { p = ((p + dir) % n + n) % n; };
  while (acts < T) {
    const last = acts === T - 1;
    const r = rnd();
    if (!last && acts >= 1 && passes < 2 && r < 0.08) {
      raw.push({ pi: p, pass: true, tags: ['pass'] });
      passes++;
      step();
      continue;
    }
    if (last) {
      const f = ['hesitate', 'pray', 'blind', 'breath', 'hesitate', null][Math.floor(rnd() * 6)];
      raw.push({ pi: p, pass: false, tags: f ? [f] : [] });
      acts++;
      break;
    }
    const tags = [];
    if (acts >= 1 && r < 0.38) {
      const pool = ['hesitate', 'pray', 'blind', 'cheer', 'lucky', 'breath', 'double', 'reverse'];
      const tg = pool[Math.floor(rnd() * pool.length)];
      if (tg === 'double') {
        if (acts < T - 2) {
          raw.push({ pi: p, pass: false, tags: [] });
          raw.push({ pi: p, pass: false, tags: ['double'] });
          acts += 2;
          step();
          continue;
        }
      } else if (tg === 'reverse') {
        if (n > 2) { dir = -dir; step(); step(); tags.push('reverse'); }
      } else tags.push(tg);
    }
    raw.push({ pi: p, pass: false, tags });
    acts++;
    step();
  }
  const lastPi = raw[raw.length - 1].pi;
  const wi = cycle.findIndex((x) => x.id === winner.id);
  [cycle[lastPi], cycle[wi]] = [cycle[wi], cycle[lastPi]];
  const turns = raw.map((x) => ({ player: cycle[x.pi], pass: x.pass, tags: x.tags }));
  return { winner, T, turns };
}

/* =========================================================
 * HUD
 * ======================================================= */
const AVA_COLORS = ['#ff4d8d', '#ffb02e', '#2ee6a6', '#29b6ff', '#8b6bff', '#ff6b4d', '#e05bff', '#3dd9d6'];
export const colorOf = (p) => {
  let h = 0;
  for (const ch of String(p.id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVA_COLORS[h % AVA_COLORS.length];
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function injectStyle() {
  if (document.getElementById('tk3d-style')) return;
  const st = document.createElement('style');
  st.id = 'tk3d-style';
  st.textContent = `
.tk-hud{position:absolute;inset:0;pointer-events:none;font-family:system-ui,'Malgun Gothic',sans-serif;color:#fff}
.tk-glass{background:linear-gradient(135deg,rgba(18,26,58,.72),rgba(38,22,70,.62));border:1px solid rgba(255,255,255,.2);
  backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-shadow:0 8px 26px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.22)}
.tk-turn{position:absolute;left:10px;top:10px;padding:6px 11px;border-radius:12px;text-align:center;line-height:1;min-width:46px}
.tk-turn small{display:block;font-size:.56rem;letter-spacing:.18em;opacity:.7;font-weight:800}
.tk-turn b{display:block;font-size:1.25rem;font-weight:900;margin-top:3px;font-variant-numeric:tabular-nums}
.tk-card{position:absolute;left:50%;top:10px;transform:translateX(-50%);display:flex;align-items:center;gap:10px;
  padding:5px 18px 5px 5px;border-radius:99px;max-width:min(50%,330px);opacity:0;transition:opacity .3s}
.tk-card.on{opacity:1}
.tk-card.swap{animation:tkSwap .5s cubic-bezier(.2,.9,.3,1.3)}
.tk-card.hot{border-color:rgba(255,80,90,.8);box-shadow:0 0 0 2px rgba(255,60,80,.35),0 0 30px rgba(255,60,80,.55),inset 0 1px 0 rgba(255,255,255,.22)}
.tk-ava{flex:none;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;font-weight:900;font-size:1.05rem;
  background:radial-gradient(circle at 35% 30%,rgba(255,255,255,.55),transparent 45%),var(--c);
  box-shadow:0 0 0 2px rgba(255,255,255,.85),0 0 18px var(--c);text-shadow:0 1px 2px rgba(0,0,0,.4)}
.tk-name{min-width:0}
.tk-name small{display:block;font-size:.6rem;letter-spacing:.16em;opacity:.8;font-weight:800;color:#bfe6ff}
.tk-name b{display:block;font-size:1.18rem;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 2px 8px rgba(0,0,0,.45)}
.tk-badge{position:absolute;right:-8px;top:-8px;padding:2px 7px;border-radius:99px;font-size:.66rem;font-weight:900;background:#ffcf3d;color:#3a2600;
  box-shadow:0 2px 8px rgba(0,0,0,.35);animation:tkBadge .5s ease-out}
.tk-badge.pass{background:#fff;color:#4b6bff}
.tk-badge.rev{background:#3dffa8;color:#003d27}
.tk-queue{position:absolute;left:50%;top:62px;transform:translateX(-50%);display:flex;gap:5px;align-items:center;white-space:nowrap;font-size:.7rem;font-weight:800}
.tk-queue .lab{opacity:.75;letter-spacing:.1em;margin-right:2px;text-shadow:0 1px 3px rgba(0,0,0,.8)}
.tk-q{display:flex;align-items:center;gap:4px;padding:2px 8px 2px 3px;border-radius:99px;background:rgba(5,10,30,.55);border:1px solid rgba(255,255,255,.16);max-width:96px}
.tk-q i{flex:none;width:14px;height:14px;border-radius:50%;background:var(--c);box-shadow:0 0 6px var(--c)}
.tk-q span{overflow:hidden;text-overflow:ellipsis}
.tk-meter{position:absolute;right:10px;top:10px;width:128px;padding:7px 10px 8px;border-radius:12px}
.tk-meter .row{display:flex;justify-content:space-between;align-items:center;font-size:.62rem;font-weight:900;letter-spacing:.1em}
.tk-meter .row em{font-style:normal;font-size:.9rem;display:inline-block}
.tk-meter.hot .row em{animation:tkBeat .55s infinite}
.tk-bar{margin-top:5px;height:9px;border-radius:99px;background:rgba(255,255,255,.12);overflow:hidden;box-shadow:inset 0 1px 3px rgba(0,0,0,.5)}
.tk-fill{height:100%;width:6%;border-radius:99px;background:linear-gradient(90deg,#3dffa8,#ffe14d 55%,#ff3d5a);background-size:108px 100%;
  transition:width .7s cubic-bezier(.2,.8,.2,1);box-shadow:0 0 10px rgba(255,200,80,.6)}
.tk-meter.hot{border-color:rgba(255,80,90,.7)}
.tk-meter.hot .tk-fill{animation:tkPulse .5s infinite alternate}
.tk-toast{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);display:flex;align-items:center;gap:8px;padding:6px 16px 6px 6px;border-radius:99px;
  font-weight:900;font-size:.9rem;white-space:nowrap;opacity:0}
.tk-toast i{font-style:normal;font-size:1.2rem;width:30px;height:30px;display:grid;place-items:center;border-radius:50%;background:rgba(255,255,255,.15)}
.tk-toast.show{animation:tkToast 2.2s cubic-bezier(.2,.8,.2,1) forwards}
@keyframes tkSwap{0%{transform:translateX(-50%) scale(.6);opacity:0}100%{transform:translateX(-50%) scale(1);opacity:1}}
@keyframes tkBadge{0%{transform:scale(0) rotate(-30deg)}70%{transform:scale(1.3)}100%{transform:scale(1)}}
@keyframes tkBeat{0%,100%{transform:scale(1)}40%{transform:scale(1.35)}}
@keyframes tkPulse{to{filter:brightness(1.5)}}
@keyframes tkToast{0%{opacity:0;transform:translate(-50%,20px) scale(.8)}12%{opacity:1;transform:translate(-50%,0) scale(1.05)}20%{transform:translate(-50%,0) scale(1)}80%{opacity:1}100%{opacity:0;transform:translate(-50%,-10px)}}
@media (max-width:600px){
  .tk-card{top:54px;max-width:80%;padding-right:14px}
  .tk-ava{width:32px;height:32px;font-size:.9rem}
  .tk-name b{font-size:1rem}
  .tk-queue{top:98px;font-size:.62rem}
  .tk-q{max-width:72px}
  .tk-meter{width:104px}
  .tk-turn b{font-size:1.05rem}
  .tk-toast{font-size:.78rem;bottom:8px}
}`;
  document.head.appendChild(st);
}

export function createTurnHud(ui, rt) {
  injectStyle();
  ui.hud.innerHTML = `
    <div class="tk-hud">
      <div class="tk-turn tk-glass"><small>TURN</small><b>-</b></div>
      <div class="tk-card tk-glass"><div class="tk-ava">?</div><div class="tk-name"><small>지금 차례</small><b>-</b></div></div>
      <div class="tk-queue"></div>
      <div class="tk-meter tk-glass"><div class="row"><span>긴장도</span><em>💓</em></div><div class="tk-bar"><div class="tk-fill"></div></div></div>
      <div class="tk-toast tk-glass"><i></i><span></span></div>
    </div>`;
  const q = (s) => ui.hud.querySelector(s);
  const card = q('.tk-card');
  const turnB = q('.tk-turn b');
  const ava = q('.tk-ava');
  const nameB = q('.tk-name b');
  const nameS = q('.tk-name small');
  const queue = q('.tk-queue');
  const meter = q('.tk-meter');
  const fill = q('.tk-fill');
  const toastEl = q('.tk-toast');
  return {
    setTurn(no, turns, idx) {
      const cur = turns[idx];
      turnB.textContent = no;
      card.classList.add('on');
      card.classList.remove('swap');
      void card.offsetWidth;
      card.classList.add('swap');
      ava.style.setProperty('--c', colorOf(cur.player));
      ava.textContent = [...cur.player.name][0] || '?';
      nameB.textContent = cur.player.name;
      nameS.textContent = cur.pass ? '패스 찬스' : '지금 차례';
      card.querySelector('.tk-badge')?.remove();
      const next = [];
      for (let k = idx + 1; k < turns.length && next.length < 3; k++) {
        const pl = turns[k].player;
        if (pl.id !== cur.player.id && !next.some((x) => x.id === pl.id)) next.push(pl);
      }
      queue.innerHTML = next.length
        ? `<span class="lab">다음 ▸</span>${next.map((pl) => `<span class="tk-q" style="--c:${colorOf(pl)}"><i></i><span>${esc(pl.name)}</span></span>`).join('')}`
        : '';
    },
    badge(text, cls = '') {
      card.querySelector('.tk-badge')?.remove();
      const b = document.createElement('span');
      b.className = `tk-badge ${cls}`;
      b.textContent = text;
      card.appendChild(b);
    },
    setTension(v) {
      v = clamp(v, 0, 1);
      fill.style.width = `${6 + v * 94}%`;
      meter.classList.toggle('hot', v > 0.72);
      card.classList.toggle('hot', v > 0.86);
    },
    toast(emoji, text) {
      toastEl.querySelector('i').textContent = emoji;
      toastEl.querySelector('span').textContent = text;
      toastEl.classList.remove('show');
      void toastEl.offsetWidth;
      toastEl.style.animationDuration = `${2.2 / rt.speed}s`;
      toastEl.classList.add('show');
    },
    hideQueue() { queue.innerHTML = ''; },
  };
}

/* =========================================================
 * 공용 턴 이벤트 오버레이 (캔버스, 카메라 밖 화면 좌표)
 * ======================================================= */
export function createOverlay() {
  const o = {
    aura: 0, auraT: 0, blind: 0, blindT: 0, angel: null, count: null, lucky: 0, luckyT: 0, breath: 0, emojis: [],
    update(dt) {
      const k = Math.min(1, dt * 3);
      o.aura += (o.auraT - o.aura) * k;
      o.blind += (o.blindT - o.blind) * k;
      o.lucky += (o.luckyT - o.lucky) * k;
      for (let i = o.emojis.length - 1; i >= 0; i--) {
        const e = o.emojis[i];
        e.age += dt;
        e.vy += 260 * dt * e.g;
        e.x += e.vx * dt; e.y += e.vy * dt; e.rot += e.vr * dt;
        if (e.age > e.life) o.emojis.splice(i, 1);
      }
      if (o.angel) o.angel.age += dt;
      if (o.count) o.count.age += dt;
    },
    draw(ctx, w, h, t) {
      if (o.aura > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(w / 2, h * 0.55, 0, w / 2, h * 0.55, Math.max(w, h) * 0.6);
        g.addColorStop(0, `rgba(255,220,120,${0.3 * o.aura})`);
        g.addColorStop(1, 'rgba(255,200,80,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.translate(w / 2, -h * 0.1);
        for (let i = 0; i < 7; i++) {
          const a = Math.PI / 2 + (i - 3) * 0.16 + Math.sin(t * 0.7 + i) * 0.04;
          const gg = ctx.createLinearGradient(0, 0, Math.cos(a) * h, Math.sin(a) * h);
          gg.addColorStop(0, `rgba(255,240,190,${0.22 * o.aura})`);
          gg.addColorStop(1, 'rgba(255,240,190,0)');
          ctx.fillStyle = gg;
          ctx.beginPath();
          ctx.moveTo(-6, 0);
          ctx.lineTo(Math.cos(a - 0.05) * h * 1.3, Math.sin(a - 0.05) * h * 1.3);
          ctx.lineTo(Math.cos(a + 0.05) * h * 1.3, Math.sin(a + 0.05) * h * 1.3);
          ctx.lineTo(6, 0);
          ctx.fill();
        }
        ctx.restore();
      }
      if (o.lucky > 0.01) {
        ctx.save();
        ctx.globalAlpha = o.lucky;
        for (let i = 0; i < 10; i++) {
          const a = t * 0.8 + (i / 10) * TAU;
          emojiAt(ctx, i % 2 ? '🍀' : '✨', w / 2 + Math.cos(a) * w * 0.36, h * 0.55 + Math.sin(a) * h * 0.3, 18 + (i % 3) * 4);
        }
        ctx.restore();
      }
      if (o.blind > 0.01) {
        ctx.save();
        const lid = h * 0.5 * o.blind * 0.82;
        ctx.fillStyle = 'rgba(6,4,14,.92)';
        ctx.beginPath();
        ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.lineTo(w, lid * 0.7);
        ctx.quadraticCurveTo(w / 2, lid * 1.45, 0, lid * 0.7); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(0, h); ctx.lineTo(w, h); ctx.lineTo(w, h - lid * 0.7);
        ctx.quadraticCurveTo(w / 2, h - lid * 1.45, 0, h - lid * 0.7); ctx.fill();
        ctx.restore();
      }
      if (o.breath > 0.01) {
        const vg = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, h * 0.75);
        vg.addColorStop(0, 'rgba(0,0,0,0)');
        vg.addColorStop(1, `rgba(20,40,80,${0.5 * o.breath})`);
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, w, h);
      }
      for (const e of o.emojis) emojiAt(ctx, e.text, e.x, e.y, e.size, Math.min(1, (e.life - e.age) * 2.5), e.rot);
      if (o.angel) {
        const k = o.angel.age;
        const y = -60 + Math.min(1, k / 0.8) * (h * 0.45) - Math.max(0, k - 1.6) * h * 0.6;
        const x = w / 2 + Math.sin(k * 3) * 30;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(x, y, 0, x, y, 90);
        g.addColorStop(0, 'rgba(255,250,220,.7)');
        g.addColorStop(1, 'rgba(255,250,220,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, 90, 0, TAU); ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.strokeStyle = 'rgba(255,230,120,.95)';
        ctx.lineWidth = 4;
        ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 12;
        ctx.beginPath(); ctx.ellipse(x, y - 36, 20, 6, 0, 0, TAU); ctx.stroke();
        ctx.restore();
        emojiAt(ctx, '😇', x, y, 56);
        if (k > 2.6) o.angel = null;
      }
      if (o.count) {
        const c = o.count;
        const k = c.age;
        const s = 1 + (1 - Math.min(1, k * 3)) * 1.4;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - k * 1.1);
        ctx.translate(w / 2, h * 0.5);
        ctx.scale(s, s);
        ctx.font = `900 ${Math.min(w, h) * 0.32}px system-ui, "Malgun Gothic", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 10;
        ctx.strokeStyle = 'rgba(0,0,0,.45)';
        ctx.strokeText(c.text, 0, 0);
        const g = ctx.createLinearGradient(0, -80, 0, 80);
        g.addColorStop(0, '#fff6c8');
        g.addColorStop(1, '#ffb02e');
        ctx.fillStyle = g;
        ctx.shadowColor = '#ff7a00';
        ctx.shadowBlur = 30;
        ctx.fillText(c.text, 0, 0);
        ctx.restore();
      }
    },
    pop(text, x, y, { vx = rr(-80, 80), vy = rr(-320, -200), size = 30, life = 1.6, g = 1 } = {}) {
      o.emojis.push({ text, x, y, vx, vy, size, life, g, age: 0, rot: rr(-0.4, 0.4), vr: rr(-2, 2) });
    },
  };
  return o;
}

/** 턴 태그 연출. 반환: 행동이 끝난 뒤 되돌릴 함수 */
export async function runTurnTag(tag, { ui, rt, hud, ov, view, turn }) {
  const info = TURN_TAGS[tag];
  if (!info) return () => {};
  const nm = turn.player.name;
  hud.toast(info.emoji, info.name);
  const W = view.w; const H = view.h;
  switch (tag) {
    case 'pass':
      hud.badge('PASS', 'pass');
      ui.say('😇', `${nm}에게 수호천사 강림! 이번 차례는 패스~`);
      ui.log('😇', `${nm}: 수호천사 패스`);
      ov.angel = { age: 0 };
      sfx.chime();
      await rt.sleep(2300);
      return () => {};
    case 'double':
      hud.badge('×2');
      ui.say('⚡', `더블 턴! ${nm}, 한 번 더!`);
      ui.log('⚡', `${nm}: 더블 턴`);
      sfx.zap();
      await rt.sleep(800);
      return () => {};
    case 'reverse':
      hud.badge('🔄', 'rev');
      ui.say('🔄', `순서 역회전! 반대 방향으로 — ${nm} 차례`);
      ui.log('🔄', '순서 역회전');
      sfx.whoosh();
      await rt.sleep(900);
      return () => {};
    case 'hesitate':
      ui.say('⏳', `${nm}, 손이 떨려서 망설인다… 카운트다운!`);
      for (const s of ['3', '2', '1']) {
        ov.count = { text: s, age: 0 };
        beep(s === '1' ? 880 : 660, 0.12, 0.12);
        await rt.sleep(650);
      }
      ov.count = null;
      return () => {};
    case 'pray':
      ui.say('🙏', `${nm}: "제발… 제발 무사하게 해주세요…"`);
      ov.auraT = 1;
      sfx.chime();
      for (let i = 0; i < 8; i++) ov.pop(i % 2 ? '🙏' : '✨', W / 2 + rr(-W * 0.3, W * 0.3), H * 0.95, { vy: rr(-380, -260), size: 24 });
      await rt.sleep(1300);
      return () => { ov.auraT = 0; };
    case 'blind':
      ui.say('🙈', `${nm}: "난 느낌으로 한다!" 눈을 감았다`);
      ov.blindT = 1;
      await rt.sleep(900);
      return () => { ov.blindT = 0; };
    case 'cheer':
      ui.say('📣', `응원단 등장! "${nm}! ${nm}! 할 수 있다!"`);
      sfx.cheer();
      for (let i = 0; i < 18; i++) {
        const left = i % 2 === 0;
        ov.pop(['📣', '🎉', '👏', '🙌', '🎊'][i % 5], left ? -10 : W + 10, H * rr(0.55, 0.95), { vx: (left ? 1 : -1) * rr(120, 260), vy: rr(-380, -200), size: rr(22, 34) });
      }
      await rt.sleep(1200);
      return () => {};
    case 'lucky':
      ui.say('🍀', `${nm}, 행운의 네잎클로버를 꼭 쥐었다`);
      ov.luckyT = 1;
      sfx.chime();
      await rt.sleep(1000);
      return () => { ov.luckyT = 0; };
    case 'breath':
      ui.say('😮‍💨', `${nm}: 후우우… 깊은 심호흡`);
      await rt.tween(1300, (k) => { ov.breath = Math.sin(k * Math.PI); }, ease.inOutCubic);
      ov.breath = 0;
      return () => {};
    default:
      return () => {};
  }
}

/* =========================================================
 * 추가 효과음 (자체 AudioContext — 시작 버튼 클릭에서 unlock)
 * ======================================================= */
let A = null;
function env(g, t, a, peak, dur) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}
function noise(dur, { type = 'bandpass', freq = 1000, q = 1, vol = 0.2, decay = 3, delay = 0 } = {}) {
  if (!A) return;
  const t = A.currentTime + delay;
  const len = Math.max(1, Math.floor(A.sampleRate * dur));
  const buf = A.createBuffer(1, len, A.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** decay;
  const src = A.createBufferSource();
  src.buffer = buf;
  const f = A.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = A.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(A.destination);
  src.start(t);
}
function tone(freq, dur, { type = 'sine', vol = 0.15, delay = 0, slide = 0, attack = 0.005 } = {}) {
  if (!A) return;
  const t = A.currentTime + delay;
  const o = A.createOscillator();
  const g = A.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
  env(g, t, attack, vol, dur);
  o.connect(g).connect(A.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}
export const sfx = {
  unlock() {
    try {
      A ??= new (window.AudioContext || window.webkitAudioContext)();
      if (A.state === 'suspended') A.resume();
    } catch { /* 미지원 */ }
  },
  knock(v = 0.22) { tone(rr(380, 460), 0.09, { type: 'triangle', vol: v, slide: 0.6 }); noise(0.03, { freq: 2500, vol: v * 0.6 }); },
  wood(v = 0.3) { tone(rr(160, 210), 0.18, { type: 'triangle', vol: v, slide: 0.5 }); noise(0.08, { type: 'lowpass', freq: 900, vol: v * 0.8 }); },
  crack(v = 0.3) { noise(0.12, { type: 'highpass', freq: 2600, vol: v, decay: 4 }); noise(0.05, { type: 'bandpass', freq: 5000, vol: v * 0.7, delay: 0.04 }); },
  shatter(v = 0.35) {
    noise(0.5, { type: 'highpass', freq: 3000, vol: v, decay: 2.5 });
    for (let i = 0; i < 6; i++) tone(rr(2200, 4800), 0.12, { vol: v * 0.18, delay: i * rr(0.02, 0.06) });
  },
  creak(v = 0.12, dur = 0.7) {
    if (!A) return;
    const t = A.currentTime;
    const o = A.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(rr(90, 130), t);
    o.frequency.linearRampToValueAtTime(rr(150, 220), t + dur * 0.6);
    o.frequency.linearRampToValueAtTime(rr(80, 110), t + dur);
    const lfo = A.createOscillator();
    lfo.frequency.value = rr(18, 30);
    const lg = A.createGain();
    lg.gain.value = 40;
    lfo.connect(lg).connect(o.frequency);
    const f = A.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 3;
    const g = A.createGain();
    env(g, t, 0.08, v, dur);
    o.connect(f).connect(g).connect(A.destination);
    o.start(t); lfo.start(t);
    o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
  },
  heart(v = 0.35) { tone(60, 0.14, { vol: v, slide: 0.7 }); tone(55, 0.14, { vol: v * 0.8, delay: 0.18, slide: 0.7 }); },
  whoosh(v = 0.18) { noise(0.45, { type: 'bandpass', freq: 700, q: 0.6, vol: v, decay: 1.2 }); },
  chime() { [1318, 1568, 2093].forEach((f, i) => tone(f, 0.5, { vol: 0.06, delay: i * 0.07 })); },
  zap() { tone(880, 0.25, { type: 'square', vol: 0.06, slide: 2 }); },
  cheer() { for (let i = 0; i < 4; i++) noise(0.35, { type: 'bandpass', freq: rr(900, 1600), q: 0.8, vol: 0.09, decay: 1, delay: i * 0.12 }); },
  pop(v = 0.15) { tone(rr(500, 700), 0.08, { vol: v, slide: 2.2 }); },
  splashBig(v = 0.4) { noise(1.2, { type: 'lowpass', freq: 1400, vol: v, decay: 2 }); noise(0.4, { type: 'lowpass', freq: 300, vol: v, decay: 2 }); },
  plop(v = 0.15) { tone(rr(300, 500), 0.15, { vol: v, slide: 2.5 }); noise(0.2, { type: 'bandpass', freq: 1500, vol: v * 0.6, decay: 2 }); },
  drip() { tone(rr(900, 1400), 0.12, { vol: 0.07, slide: 1.8 }); },
  rumble(v = 0.3, dur = 1.2) { noise(dur, { type: 'lowpass', freq: 120, vol: v, decay: 0.8 }); },
  meow() { tone(700, 0.35, { type: 'triangle', vol: 0.08, slide: 0.6, attack: 0.05 }); tone(1050, 0.3, { vol: 0.04, slide: 0.65, attack: 0.05 }); },
  squeak() { tone(rr(1300, 1700), 0.12, { type: 'square', vol: 0.03, slide: 1.3 }); },
  sneeze() { noise(0.12, { type: 'bandpass', freq: 1800, vol: 0.15, decay: 1 }); noise(0.35, { type: 'highpass', freq: 1500, vol: 0.25, decay: 2, delay: 0.25 }); },
  wind(v = 0.12, dur = 2) { noise(dur, { type: 'bandpass', freq: 500, q: 0.4, vol: v, decay: 0.6 }); },
  music() { [523, 659, 784, 659, 523, 784, 1046].forEach((f, i) => tone(f, 0.16, { type: 'triangle', vol: 0.06, delay: i * 0.16 })); },
  seal() { tone(420, 0.18, { type: 'sawtooth', vol: 0.05, slide: 0.7 }); tone(420, 0.18, { type: 'sawtooth', vol: 0.05, slide: 0.7, delay: 0.25 }); },
};

/** 외곽선 텍스트 */
export function outlinedText(ctx, text, x, y, size, color = '#fff', stroke = 'rgba(0,0,0,.6)') {
  ctx.save();
  ctx.font = `900 ${size}px system-ui, "Malgun Gothic", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3, size * 0.18);
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}
