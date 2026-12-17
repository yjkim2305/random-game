// 예시 게임: 룰렛.
// 당첨자는 시작 순간 crypto 난수로 먼저 정해지고, 휠은 그 칸에 멈추도록 물리처럼 감속한다.
// 연출: 관성 감속, 핀을 지날 때마다 포인터가 튕기고 '딱' 소리, 멈춘 칸 하이라이트.
import { randomInt } from '../random.js';
import { unlockAudio, tick as tickSound, fanfare } from '../fx.js';

const COLORS = ['#ff4d6d', '#ff9f1c', '#ffd60a', '#80ed99', '#4cc9f0', '#4361ee', '#b388ff', '#f72585'];
const TAU = Math.PI * 2;
const POINTER_ANGLE = -Math.PI / 2; // 12시 방향

export default {
  id: 'roulette',
  name: '룰렛',
  icon: '🎡',
  description: '룰렛을 돌려 멈춘 칸이 당첨',
  minPlayers: 2,

  mount(el, { participants, finish }) {
    el.innerHTML = `
      <div class="roulette">
        <div class="roulette-wrap">
          <canvas class="roulette-canvas"></canvas>
          <button class="roulette-hub" aria-label="돌리기">SPIN</button>
        </div>
        <p class="roulette-hint muted">가운데 버튼을 누르거나 휠을 쓸어서 돌리세요</p>
      </div>
    `;
    const canvas = el.querySelector('canvas');
    const hub = el.querySelector('.roulette-hub');
    const hint = el.querySelector('.roulette-hint');
    const g = canvas.getContext('2d');
    const n = participants.length;
    const seg = TAU / n;

    let size = 0;
    let rotation = randomInt(3600) / 3600 * TAU; // 휠 회전각
    let pointerKick = 0;   // 포인터 튕김 각도
    let pointerVel = 0;
    let lastSegIndex = segmentAtPointer(rotation);
    let spinning = false;
    let winnerIndex = -1;
    let glow = 0;
    let raf = 0;
    let finishTimer = 0;
    let alive = true;

    function segmentAtPointer(rot) {
      const theta = ((POINTER_ANGLE - rot) % TAU + TAU) % TAU;
      return Math.floor(theta / seg) % n;
    }

    function resize() {
      const wrap = canvas.parentElement;
      size = Math.min(wrap.clientWidth, 520);
      const dpr = window.devicePixelRatio || 1;
      canvas.style.width = canvas.style.height = `${size}px`;
      canvas.width = canvas.height = Math.round(size * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    }

    function draw() {
      const c = size / 2;
      const R = c - 18;
      g.clearRect(0, 0, size, size);

      // 바깥 림 + 그림자
      g.save();
      g.shadowColor = 'rgba(0,0,0,.45)';
      g.shadowBlur = 24;
      g.shadowOffsetY = 8;
      g.beginPath();
      g.arc(c, c, R + 12, 0, TAU);
      g.fillStyle = '#1b1f3b';
      g.fill();
      g.restore();

      // 칸
      g.save();
      g.translate(c, c);
      g.rotate(rotation);
      const fontSize = Math.max(9, Math.min(22, (R * seg) / 2.6, 260 / Math.sqrt(n)));
      for (let i = 0; i < n; i++) {
        const a0 = i * seg;
        g.beginPath();
        g.moveTo(0, 0);
        g.arc(0, 0, R, a0, a0 + seg);
        g.closePath();
        let color = COLORS[i % COLORS.length];
        if (n % COLORS.length === 1 && i === n - 1) color = COLORS[(i + 3) % COLORS.length]; // 첫칸과 같은 색 방지
        g.fillStyle = color;
        g.fill();
        if (i === winnerIndex && glow > 0) {
          g.fillStyle = `rgba(255,255,255,${0.45 * (0.5 + 0.5 * Math.sin(glow))})`;
          g.fill();
        }
        g.strokeStyle = 'rgba(255,255,255,.55)';
        g.lineWidth = n > 60 ? 0.5 : 1.5;
        g.stroke();

        // 이름 (반지름 방향)
        g.save();
        g.rotate(a0 + seg / 2);
        g.textAlign = 'right';
        g.textBaseline = 'middle';
        g.font = `700 ${fontSize}px system-ui, -apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif`;
        g.fillStyle = '#fff';
        g.shadowColor = 'rgba(0,0,0,.35)';
        g.shadowBlur = 3;
        g.fillText(fit(participants[i].name, R * 0.62, g), R - 14, 0);
        g.restore();
      }
      g.restore();

      // 림의 핀(전구)
      for (let i = 0; i < n; i++) {
        const a = rotation + i * seg;
        const x = c + Math.cos(a) * (R + 5);
        const y = c + Math.sin(a) * (R + 5);
        g.beginPath();
        g.arc(x, y, n > 60 ? 1.5 : 3.2, 0, TAU);
        g.fillStyle = '#ffe9a8';
        g.fill();
      }

      // 포인터 (12시, 핀에 걸리면 튕김)
      g.save();
      g.translate(c, 6);
      g.rotate(pointerKick);
      g.beginPath();
      g.moveTo(-14, 0);
      g.lineTo(14, 0);
      g.lineTo(0, 34);
      g.closePath();
      g.fillStyle = '#fff';
      g.shadowColor = 'rgba(0,0,0,.4)';
      g.shadowBlur = 6;
      g.fill();
      g.strokeStyle = '#1b1f3b';
      g.lineWidth = 2;
      g.stroke();
      g.restore();
    }

    function fit(text, maxWidth, ctx2d) {
      if (ctx2d.measureText(text).width <= maxWidth) return text;
      let s = text;
      while (s.length > 1 && ctx2d.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
      return `${s}…`;
    }

    /** 포인터 스프링 + 핀 충돌 처리 (매 프레임) */
    function updatePointer(speed) {
      const idx = segmentAtPointer(rotation);
      if (idx !== lastSegIndex) {
        lastSegIndex = idx;
        pointerVel -= Math.min(0.5, 0.08 + speed * 0.9); // 핀이 포인터를 밀어냄
        tickSound(Math.min(0.35, 0.08 + speed * 1.5));
      }
      pointerVel += -pointerKick * 0.35; // 스프링 복원
      pointerVel *= 0.68;                // 감쇠
      pointerKick = Math.max(-0.6, Math.min(0.2, pointerKick + pointerVel));
    }

    function spin(power = 1) {
      if (spinning || !alive) return;
      unlockAudio();
      spinning = true;
      hub.disabled = true;
      hint.textContent = '두근두근…';
      winnerIndex = randomInt(n);

      // 목표: 포인터 아래에 winnerIndex 칸의 (가장자리 피한) 임의 위치가 오도록
      const inSeg = (0.12 + (randomInt(1000) / 1000) * 0.76) * seg;
      const targetTheta = winnerIndex * seg + inSeg;
      const baseTarget = POINTER_ANGLE - targetTheta;
      const turns = 5 + Math.round(power * 3) + randomInt(3);
      let target = baseTarget;
      while (target < rotation + turns * TAU) target += TAU;

      const start = rotation;
      const dist = target - start;
      const duration = 5200 + power * 1500 + randomInt(1200);
      const t0 = performance.now();
      let prevRot = rotation;

      // 감속 곡선: 처음엔 빠르게, 끝에서 아주 천천히 '끼릭' 하며 멈춤
      const ease = (t) => 1 - (1 - t) ** 4;

      const frame = (now) => {
        if (!alive) return;
        const t = Math.min(1, (now - t0) / duration);
        rotation = start + dist * ease(t);
        const speed = Math.abs(rotation - prevRot);
        prevRot = rotation;
        updatePointer(speed);
        draw();
        if (t < 1) {
          raf = requestAnimationFrame(frame);
        } else {
          settle();
        }
      };
      raf = requestAnimationFrame(frame);
    }

    function settle() {
      fanfare();
      hint.textContent = `🎉 ${participants[winnerIndex].name}`;
      const t0 = performance.now();
      const frame = (now) => {
        if (!alive) return;
        glow = (now - t0) / 90;
        updatePointer(0);
        draw();
        if (now - t0 < 1800) raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      finishTimer = setTimeout(() => finish(participants[winnerIndex]), 1800);
    }

    // 버튼 / 스와이프로 돌리기
    hub.addEventListener('click', () => spin(1));
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => {
      if (spinning) return;
      drag = { x: e.clientX, y: e.clientY, t: performance.now() };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!drag) return;
      const dist = Math.hypot(e.clientX - drag.x, e.clientY - drag.y);
      const dt = Math.max(16, performance.now() - drag.t);
      drag = null;
      if (dist > 30) spin(Math.min(1.5, Math.max(0.3, dist / dt))); // 세게 쓸수록 오래 돈다
    });

    const ro = new ResizeObserver(resize);
    ro.observe(canvas.parentElement);
    resize();

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      clearTimeout(finishTimer);
      ro.disconnect();
    };
  },
};
