// 게임 공용 키트: 취소/배속 지원 타이머, 캔버스 세팅, 파티클, 공용 화면 틀(자막·배너·기록).
export const TAU = Math.PI * 2;
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const rnd = Math.random; // 연출용 (당첨 결정에는 쓰지 않는다)
export const rr = (a, b) => a + rnd() * (b - a);

export const ease = {
  linear: (t) => t,
  inQuad: (t) => t * t,
  outQuad: (t) => t * (2 - t),
  inCubic: (t) => t * t * t,
  outCubic: (t) => 1 - (1 - t) ** 3,
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outBack: (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
  outElastic: (t) => (t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1),
  outBounce: (t) => {
    const n = 7.5625;
    const d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  },
};

export const CANCEL = Symbol('cancel');

/** 게임 하나의 수명 관리: 화면을 떠나면 모든 대기·애니메이션이 멈춘다. */
export function createRuntime() {
  const rt = {
    alive: true,
    speed: 1,
    timers: new Set(),
    cleanups: [],
    guard() { if (!rt.alive) throw CANCEL; },
    sleep(ms) {
      return new Promise((resolve) => {
        const id = setTimeout(() => { rt.timers.delete(id); resolve(); }, ms / rt.speed);
        rt.timers.add(id);
      }).then(rt.guard);
    },
    tween(ms, fn, ez = ease.linear) {
      return new Promise((resolve) => {
        let elapsed = 0;
        let prev = performance.now();
        const step = (now) => {
          if (!rt.alive) return;
          elapsed += Math.max(0, now - prev) * rt.speed;
          prev = now;
          const k = Math.min(1, elapsed / ms);
          fn(ez(k), k);
          if (k < 1) requestAnimationFrame(step); else resolve();
        };
        requestAnimationFrame(step);
      }).then(rt.guard);
    },
    /** 조건이 참이 될 때까지 대기 */
    until(cond, poll = 50) {
      return new Promise((resolve) => {
        const check = () => {
          if (!rt.alive) return;
          if (cond()) resolve();
          else { const id = setTimeout(check, poll); rt.timers.add(id); }
        };
        check();
      }).then(rt.guard);
    },
    run(fn) {
      fn().catch((err) => { if (err !== CANCEL) console.error(err); });
    },
    onCleanup(fn) { rt.cleanups.push(fn); },
    destroy() {
      rt.alive = false;
      for (const id of rt.timers) clearTimeout(id);
      rt.timers.clear();
      for (const fn of rt.cleanups) { try { fn(); } catch { /* ignore */ } }
    },
  };
  return rt;
}

/** 캔버스를 부모 크기에 맞추고 DPR 처리. onResize(w,h) */
export function setupCanvas(rt, holder, canvas, onResize) {
  const ctx = canvas.getContext('2d');
  const view = { w: 0, h: 0, dpr: 1, ctx };
  const resize = () => {
    const r = holder.getBoundingClientRect();
    view.w = r.width;
    view.h = r.height;
    view.dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(view.w * view.dpr);
    canvas.height = Math.round(view.h * view.dpr);
    onResize?.(view.w, view.h);
  };
  const ro = new ResizeObserver(resize);
  ro.observe(holder);
  rt.onCleanup(() => ro.disconnect());
  resize();
  return view;
}

/** rAF 루프. fn(dt[배속 적용 초], t[누적]) */
export function loop(rt, fn) {
  let last = performance.now();
  let t = 0;
  let raf = 0;
  const frame = (now) => {
    if (!rt.alive) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)) * rt.speed;
    last = now;
    t += dt;
    fn(dt, t);
  };
  raf = requestAnimationFrame(frame);
  rt.onCleanup(() => cancelAnimationFrame(raf));
}

/* ---------- 파티클 ---------- */
export class Particles {
  constructor() { this.list = []; }

  emit(o) {
    this.list.push({ vx: 0, vy: 0, g: 0, drag: 0.98, grow: 0, age: 0, rot: 0, vr: 0, kind: 'dot', alpha: 1, ...o });
  }

  burst(x, y, { count = 24, speed = 220, colors = ['#fff'], kind = 'spark', size = 3, life = 0.9, g = 300, spread = TAU, angle = 0 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = angle + (rnd() - 0.5) * spread;
      const sp = speed * (0.35 + rnd() * 0.65);
      this.emit({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g, kind, life: life * (0.6 + rnd() * 0.6),
        size: size * (0.6 + rnd() * 0.8), color: colors[i % colors.length], rot: rnd() * TAU, vr: (rnd() - 0.5) * 12,
      });
    }
  }

  ring(x, y, color = 'rgba(255,255,255,1)', size = 6, grow = 260, life = 0.6, width = 3) {
    this.emit({ x, y, size, grow, life, color, kind: 'ring', width });
  }

  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.age += dt;
      if (p.age >= p.life) { this.list.splice(i, 1); continue; }
      const d = p.drag ** (dt * 60);
      p.vx *= d;
      p.vy = p.vy * d + p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size += p.grow * dt;
      p.rot += p.vr * dt;
    }
  }

  draw(ctx) {
    for (const p of this.list) {
      const a = (1 - p.age / p.life) * p.alpha;
      ctx.globalAlpha = a;
      switch (p.kind) {
        case 'ring':
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.width * (1 - p.age / p.life) + 0.5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.stroke();
          break;
        case 'glow': {
          ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
          g.addColorStop(0, p.color);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.fill();
          ctx.globalCompositeOperation = 'source-over';
          break;
        }
        case 'spark':
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size * 0.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
          ctx.stroke();
          break;
        case 'confetti':
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(1, Math.cos(p.rot * 1.7));
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size, -p.size * 0.5, p.size * 2, p.size);
          ctx.restore();
          break;
        case 'star':
          ctx.fillStyle = p.color;
          star(ctx, p.x, p.y, p.size, p.size * 0.45, 5, p.rot);
          ctx.fill();
          break;
        case 'emoji':
          emojiAt(ctx, p.text, p.x, p.y, p.size, 1, p.rot);
          break;
        default:
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
}

/* ---------- 그리기 도우미 ---------- */
export function emojiAt(ctx, e, x, y, size, alpha = 1, rot = 0) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.font = `${size}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(e, 0, 0);
  ctx.restore();
}

export function star(ctx, x, y, r1, r2, n = 5, rot = 0) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1;
    const a = rot + (i / (n * 2)) * TAU - Math.PI / 2;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function fitText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
  return `${s}…`;
}

/** 빛줄기 (회전하는 광선) */
export function rays(ctx, x, y, r, count, rot, color, alpha = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha *= alpha;
  for (let i = 0; i < count; i++) {
    ctx.rotate(TAU / count);
    const g = ctx.createLinearGradient(0, 0, r, 0);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(r, -r * 0.09);
    ctx.lineTo(r, r * 0.09);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export const NEON = ['#ff3d8b', '#ffb02e', '#ffe14d', '#3dffa8', '#29d3ff', '#7b6bff', '#d65bff', '#ff6b4d'];

/* ---------- 공용 화면 틀 ---------- */
/**
 * el 안에 [무대(캔버스) / 자막 / 조작부 / 기록] 을 만든다.
 * controls: 조작부에 들어갈 HTML (시작 버튼 등). 배속 버튼은 자동 추가.
 */
export function gameShell(rt, el, { cls = '', controls = '', aspect = '16 / 10', logEmpty = '📜 기록이 여기에 쌓입니다' } = {}) {
  el.innerHTML = `
    <div class="gm ${cls}">
      <div class="gm-scene" style="aspect-ratio:${aspect}">
        <canvas class="gm-canvas"></canvas>
        <div class="gm-hud"></div>
        <div class="gm-banner"></div>
      </div>
      <div class="gm-caption"><span class="gm-cap-icon">✨</span><span class="gm-cap-text"></span></div>
      <div class="gm-controls">
        ${controls}
        <button class="btn small gm-speed" hidden>⏩ 1배속</button>
      </div>
      <ol class="br-log gm-log" data-empty="${logEmpty}"></ol>
    </div>
  `;
  const q = (s) => el.querySelector(s);
  const ui = {
    q,
    scene: q('.gm-scene'),
    canvas: q('.gm-canvas'),
    hud: q('.gm-hud'),
    speedBtn: q('.gm-speed'),
  };
  const bannerEl = q('.gm-banner');
  const capEl = q('.gm-caption');
  const capIcon = q('.gm-cap-icon');
  const capText = q('.gm-cap-text');
  const logEl = q('.gm-log');
  let lastCap = 0;

  ui.say = (emoji, text, force = true) => {
    const now = performance.now();
    if (!force && now - lastCap < 900 / rt.speed) return;
    lastCap = now;
    capIcon.textContent = emoji;
    capText.textContent = text;
    capEl.classList.remove('pop');
    void capEl.offsetWidth;
    capEl.classList.add('pop');
  };
  ui.log = (emoji, text, tag) => {
    const li = document.createElement('li');
    li.append(`${emoji} ${text}`);
    if (tag) {
      const b = document.createElement('b');
      b.className = tag.win ? 'br-win' : 'br-out';
      b.textContent = tag.text;
      li.append(' ', b);
    }
    logEl.prepend(li);
  };
  ui.banner = async (text, ms = 1200, variant = '') => {
    bannerEl.textContent = text;
    bannerEl.className = `gm-banner ${variant}`;
    await bannerEl.animate([
      { opacity: 0, transform: 'translate(-50%,-50%) scale(1.8)', filter: 'blur(8px)' },
      { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', filter: 'blur(0)', offset: 0.22 },
      { opacity: 1, transform: 'translate(-50%,-50%) scale(1.04)', filter: 'blur(0)', offset: 0.8 },
      { opacity: 0, transform: 'translate(-50%,-50%) scale(.92)', filter: 'blur(4px)' },
    ], { duration: ms / rt.speed, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' }).finished;
    rt.guard();
  };
  ui.setHud = (html) => { ui.hud.innerHTML = html; };
  ui.speedBtn.addEventListener('click', () => {
    rt.speed = rt.speed === 1 ? 2 : rt.speed === 2 ? 4 : 1;
    ui.speedBtn.textContent = `⏩ ${rt.speed}배속`;
  });
  return ui;
}
