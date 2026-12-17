// 게임 공용 연출: 효과음(WebAudio, 파일 없이 합성) + 컨페티.

let ctx = null;

/** 사용자 클릭 이벤트 안에서 한 번 호출해야 모바일에서 소리가 난다. */
export function unlockAudio() {
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
  } catch { /* 소리 미지원 */ }
}

/** 짧은 '딱' 소리 (이벤트, 충돌) */
export function tick(volume = 0.25) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const len = Math.floor(ctx.sampleRate * 0.03);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 4;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 2200;
  filter.Q.value = 1.2;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, t);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(t);
}

function noiseBurst({ dur = 0.3, type = 'lowpass', freq = 400, q = 0.7, volume = 0.4, decay = 3 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** decay;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.value = volume;
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(t);
}

/** 쿵 (충돌) */
export function thud(volume = 0.6) {
  noiseBurst({ dur: 0.35, type: 'lowpass', freq: 220, volume, decay: 3 });
}

/** 펑 (폭발) */
export function boom(volume = 0.8) {
  noiseBurst({ dur: 1.2, type: 'lowpass', freq: 380, volume, decay: 2 });
}

/** 첨벙 */
export function splash(volume = 0.35) {
  noiseBurst({ dur: 0.6, type: 'bandpass', freq: 1200, q: 0.5, volume, decay: 2.5 });
}

/** 엔진 소리(비행기·헬기). 반환 함수로 멈춤. */
export function engine({ freq = 70, volume = 0.12, wobble = 0 } = {}) {
  if (!ctx) return () => {};
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = freq;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = freq * 4;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.8);
  osc.connect(filter).connect(gain).connect(ctx.destination);
  let lfo;
  if (wobble) {
    lfo = ctx.createOscillator();
    lfo.frequency.value = wobble;
    const lg = ctx.createGain();
    lg.gain.value = volume * 0.8;
    lfo.connect(lg).connect(gain.gain);
    lfo.start(t);
  }
  osc.start(t);
  let stopped = false;
  return () => {
    if (stopped || !ctx) return;
    stopped = true;
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + 0.8);
    osc.stop(now + 0.9);
    lfo?.stop(now + 0.9);
  };
}

/** 삐 (카운트다운) */
export function beep(freq = 660, dur = 0.15, volume = 0.18) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'square';
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

/** 당첨 팡파르 */
export function fanfare() {
  if (!ctx) return;
  const t = ctx.currentTime;
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    const start = t + i * 0.11;
    const dur = i === 3 ? 0.7 : 0.18;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.18, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  });
}

const CONFETTI_COLORS = ['#ff4d6d', '#ffd60a', '#4cc9f0', '#80ed99', '#b388ff', '#ff9f1c'];

/** 화면 전체 컨페티. 반환값을 호출하면 즉시 중지. */
export function confetti({ count = 180, duration = 4000 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'confetti-canvas';
  document.body.appendChild(canvas);
  const g = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const resize = () => {
    canvas.width = innerWidth * dpr;
    canvas.height = innerHeight * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  addEventListener('resize', resize);

  const W = () => innerWidth;
  const parts = Array.from({ length: count }, (_, i) => {
    const fromLeft = i % 2 === 0;
    return {
      x: fromLeft ? -10 : W() + 10,
      y: innerHeight * (0.55 + Math.random() * 0.3),
      vx: (fromLeft ? 1 : -1) * (4 + Math.random() * 9),
      vy: -(10 + Math.random() * 10),
      w: 6 + Math.random() * 6,
      h: 8 + Math.random() * 10,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.4,
      flip: Math.random() * Math.PI,
      vf: 0.1 + Math.random() * 0.2,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    };
  });

  const start = performance.now();
  let raf;
  const frame = (now) => {
    const elapsed = now - start;
    g.clearRect(0, 0, W(), innerHeight);
    g.globalAlpha = Math.max(0, Math.min(1, (duration - elapsed) / 800));
    for (const p of parts) {
      p.vy += 0.35;          // 중력
      p.vx *= 0.985;         // 공기 저항
      p.vy *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      p.flip += p.vf;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      g.scale(1, Math.cos(p.flip)); // 팔랑거림
      g.fillStyle = p.color;
      g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      g.restore();
    }
    if (elapsed < duration) raf = requestAnimationFrame(frame);
    else stop();
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    removeEventListener('resize', resize);
    canvas.remove();
  };
  raf = requestAnimationFrame(frame);
  return stop;
}
