// 차례 돌리기 게임 공용 도우미 (풍선 펌프 · 악어 이빨)
// - 차례 계획: "돌아가며 하다가 터뜨린 사람이 당첨" 구조를 공정하게 만든다.
//   당첨자는 crypto(randomInt)로 먼저 정하고, 몇 번째 차례에서 터질지(T)도 randomInt 로 정한다.
//   차례 순서(더블 턴·역회전·수호천사 패스 포함)를 '자리 번호'로 먼저 시뮬레이션한 뒤,
//   T번째 차례의 자리에 당첨자를, 나머지 자리에는 섞은 다른 사람들을 앉힌다.
// - 공용 효과음(WebAudio 합성), 캐릭터(말랑 블롭), 차례 HUD, 공용 이벤트 오버레이.
import { randomInt, shuffle } from '../random.js';
import { TAU, clamp, lerp, ease, emojiAt, rrect, fitText, star } from './kit.js';

/* ============================ 차례 계획 ============================ */
/**
 * n명, 총 T번의 행동. 반환: { acts:[{slot, pre:'angel'|'reverse'|null, skipped, double, second}], finalSlot }
 */
export function planTurns(n, T) {
  const acts = [];
  let p = 0;
  let d = 1;
  let angels = 0;
  let revs = 0;
  let dbls = 0;
  const adv = () => { p = (p + d + n) % n; };
  while (acts.length < T) {
    const left = T - acts.length;
    const a = { slot: p, pre: null };
    const r = randomInt(100);
    if (acts.length >= 2 && n >= 3 && r < 9 && angels < 2) {
      a.pre = 'angel';
      a.skipped = p;
      adv();
      a.slot = p;
      angels++;
    } else if (acts.length >= 2 && n >= 3 && r < 18 && revs < 2) {
      a.pre = 'reverse';
      d = -d;
      p = (acts[acts.length - 1].slot + d + n) % n;
      a.slot = p;
      revs++;
    }
    if (left >= 2 && acts.length >= 1 && randomInt(100) < 12 && dbls < 2) {
      a.double = true;
      acts.push(a);
      acts.push({ slot: p, pre: null, second: true, dir: d });
      dbls++;
    } else {
      acts.push(a);
    }
    a.dir = d;
    adv();
  }
  acts.length = T;
  return { acts, finalSlot: acts[T - 1].slot };
}

/** 자리 → 사람. 당첨자는 마지막 차례 자리에 앉는다. */
export function seatPlayers(participants, winner, finalSlot) {
  const others = shuffle(participants.filter((p) => p.id !== winner.id));
  const seats = new Array(participants.length);
  seats[finalSlot] = winner;
  let k = 0;
  for (let i = 0; i < seats.length; i++) if (i !== finalSlot) seats[i] = others[k++];
  return seats;
}

/* ============================ 캐릭터 ============================ */
export const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
export function makeAvatar(p, i) {
  const m = String(p.name).match(/^\d+/);
  const short = m ? m[0] : [...String(p.name)][0] || '?';
  const hue = Math.round((i * 137.508 + 12) % 360);
  return { id: p.id, name: p.name, short, hue, v: i % 6, col: hsl(hue, 78, 58) };
}

/**
 * 말랑 블롭 캐릭터. (x, y)=발 바닥 중앙, r=몸 반지름.
 * o: { mood, look:{x,y}, squash, hands:'side'|'up'|'ears'|'pray'|'cheer'|'none', handY, messy, soot, blind, tilt, alpha, sweat, sweatT, blink, noShadow }
 */
export function drawBlob(ctx, x, y, r, av, o = {}) {
  const sq = o.squash || 0;
  const sx = 1 + sq * 0.22;
  const sy = 1 - sq * 0.22;
  const h = av.hue;
  ctx.save();
  if (o.alpha != null) ctx.globalAlpha *= o.alpha;
  if (!o.noShadow) {
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.05 * sx, r * 0.22, 0, 0, TAU);
    ctx.fill();
  }
  ctx.translate(x, y);
  ctx.rotate(o.tilt || 0);
  ctx.scale(sx, sy);
  const cy = -r;
  const g = ctx.createRadialGradient(-r * 0.35, cy - r * 0.45, r * 0.1, 0, cy, r * 1.08);
  g.addColorStop(0, hsl(h, 90, 80));
  g.addColorStop(0.45, hsl(h, 78, 60));
  g.addColorStop(1, hsl(h, 72, 36));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-r, cy);
  ctx.bezierCurveTo(-r, cy - r * 1.36, r, cy - r * 1.36, r, cy);
  ctx.bezierCurveTo(r, cy + r * 0.82, r * 0.7, 0, 0, 0);
  ctx.bezierCurveTo(-r * 0.7, 0, -r, cy + r * 0.82, -r, cy);
  ctx.fill();
  ctx.strokeStyle = hsl(h, 100, 88, 0.55);
  ctx.lineWidth = r * 0.07;
  ctx.beginPath();
  ctx.arc(0, cy, r * 0.93, -0.6, 0.6);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.42, cy - r * 0.55, r * 0.22, r * 0.12, -0.7, 0, TAU);
  ctx.fill();
  drawTopper(ctx, r, cy, av, o);
  if (o.soot) {
    ctx.fillStyle = 'rgba(40,25,30,.42)';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(Math.sin(i * 2.1) * r * 0.55, cy + Math.cos(i * 1.7) * r * 0.45, r * 0.16, 0, TAU);
      ctx.fill();
    }
  }
  const lx = clamp(o.look?.x || 0, -1, 1) * r * 0.12;
  const ly = clamp(o.look?.y || 0, -1, 1) * r * 0.1;
  drawFace(ctx, lx, cy - r * 0.05 + ly, r, o);
  const hand = (hx, hy) => {
    const hg = ctx.createRadialGradient(hx - r * 0.06, hy - r * 0.06, 1, hx, hy, r * 0.22);
    hg.addColorStop(0, hsl(h, 90, 78));
    hg.addColorStop(1, hsl(h, 70, 42));
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.arc(hx, hy, r * 0.21, 0, TAU);
    ctx.fill();
  };
  const hm = o.hands || 'side';
  if (hm === 'side') { hand(-r * 1.02, cy + r * 0.45); hand(r * 1.02, cy + r * 0.45); }
  if (hm === 'up') { const hy = o.handY ?? cy - r * 1.25; hand(-r * 0.32, hy); hand(r * 0.32, hy); }
  if (hm === 'ears') { hand(-r * 0.95, cy - r * 0.15); hand(r * 0.95, cy - r * 0.15); }
  if (hm === 'pray') { hand(-r * 0.12, cy + r * 0.55); hand(r * 0.12, cy + r * 0.55); }
  if (hm === 'cheer') { hand(-r * 1.15, cy - r * 0.9); hand(r * 1.15, cy - r * 0.9); }
  ctx.restore();
}

function drawTopper(ctx, r, cy, av, o) {
  const h = av.hue;
  const top = cy - r * 1.02;
  ctx.save();
  if (o.messy) {
    ctx.strokeStyle = hsl(h, 40, 20);
    ctx.lineWidth = r * 0.08;
    ctx.lineCap = 'round';
    for (let i = 0; i < 11; i++) {
      const a = -Math.PI / 2 + (i - 5) * 0.24;
      const L = r * (0.3 + ((i * 37) % 5) * 0.07);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.92);
      ctx.lineTo(Math.cos(a) * (r * 0.8 + L) + Math.sin(i * 3) * r * 0.12, cy + Math.sin(a) * (r * 0.92 + L));
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  switch (av.v) {
    case 0: {
      ctx.strokeStyle = '#3c9a3c';
      ctx.lineWidth = r * 0.06;
      ctx.beginPath();
      ctx.moveTo(0, top + r * 0.04);
      ctx.quadraticCurveTo(r * 0.04, top - r * 0.2, 0, top - r * 0.3);
      ctx.stroke();
      ctx.fillStyle = '#5fd35f';
      ctx.beginPath();
      ctx.ellipse(r * 0.15, top - r * 0.32, r * 0.18, r * 0.08, -0.4, 0, TAU);
      ctx.ellipse(-r * 0.14, top - r * 0.28, r * 0.15, r * 0.07, 0.5, 0, TAU);
      ctx.fill();
      break;
    }
    case 1: {
      ctx.fillStyle = hsl(h, 72, 48);
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * r * 0.75, cy - r * 0.6);
        ctx.lineTo(s * r * 0.62, cy - r * 1.28);
        ctx.lineTo(s * r * 0.2, cy - r * 0.95);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,170,200,.8)';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * r * 0.64, cy - r * 0.72);
        ctx.lineTo(s * r * 0.58, cy - r * 1.1);
        ctx.lineTo(s * r * 0.34, cy - r * 0.92);
        ctx.fill();
      }
      break;
    }
    case 2: {
      ctx.fillStyle = '#ff4d8d';
      ctx.beginPath();
      ctx.moveTo(r * 0.35, top + r * 0.12);
      ctx.lineTo(r * 0.05, top - r * 0.12);
      ctx.lineTo(r * 0.05, top + r * 0.3);
      ctx.closePath();
      ctx.moveTo(r * 0.35, top + r * 0.12);
      ctx.lineTo(r * 0.68, top - r * 0.08);
      ctx.lineTo(r * 0.62, top + r * 0.36);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd0e2';
      ctx.beginPath();
      ctx.arc(r * 0.35, top + r * 0.12, r * 0.08, 0, TAU);
      ctx.fill();
      break;
    }
    case 3: {
      ctx.strokeStyle = hsl(h, 60, 30);
      ctx.lineWidth = r * 0.08;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-r * 0.05, top - r * 0.05, r * 0.14, Math.PI * 0.2, Math.PI * 1.7);
      ctx.stroke();
      break;
    }
    case 4: {
      ctx.fillStyle = '#26304f';
      ctx.beginPath();
      ctx.ellipse(0, cy - r * 0.78, r * 0.95, r * 0.18, 0, Math.PI, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(0, cy - r * 0.8, r * 0.68, r * 0.55, 0, Math.PI, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffcf3d';
      ctx.fillRect(-r * 0.68, cy - r * 0.92, r * 1.36, r * 0.1);
      break;
    }
    case 5: {
      ctx.fillStyle = '#ffe58a';
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * r * 0.5, cy - r * 0.82);
        ctx.quadraticCurveTo(s * r * 0.62, cy - r * 1.3, s * r * 0.4, cy - r * 1.3);
        ctx.quadraticCurveTo(s * r * 0.4, cy - r * 1.0, s * r * 0.22, cy - r * 0.92);
        ctx.fill();
      }
      break;
    }
    default:
  }
  ctx.restore();
}

function drawFace(ctx, fx, fy, r, o) {
  const mood = o.mood || 'normal';
  const ex = r * 0.34;
  const er = r * 0.2;
  ctx.save();
  ctx.fillStyle = mood === 'scared' || mood === 'shock' ? 'rgba(120,160,255,.35)' : 'rgba(255,110,140,.45)';
  ctx.beginPath();
  ctx.ellipse(fx - r * 0.58, fy + r * 0.22, r * 0.15, r * 0.09, 0, 0, TAU);
  ctx.ellipse(fx + r * 0.58, fy + r * 0.22, r * 0.15, r * 0.09, 0, 0, TAU);
  ctx.fill();
  const closed = mood === 'closed' || mood === 'pray' || o.blink;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#1c1430';
  ctx.fillStyle = '#1c1430';
  ctx.lineWidth = r * 0.07;
  if (mood === 'dizzy') {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      for (let k = 0; k < 24; k++) {
        const a = k * 0.55 + (o.spin || 0);
        const rr2 = (k / 24) * er;
        const px = fx + s * ex + Math.cos(a) * rr2;
        const py = fy + Math.sin(a) * rr2;
        if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      }
      ctx.stroke();
    }
  } else if (mood === 'happy') {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(fx + s * ex, fy + er * 0.3, er * 0.7, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
  } else if (closed) {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(fx + s * ex, fy - er * 0.2, er * 0.7, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
  } else if (mood === 'shock') {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(fx + s * ex - er * 0.6, fy - er * 0.6);
      ctx.lineTo(fx + s * ex + er * 0.6, fy + er * 0.6);
      ctx.moveTo(fx + s * ex + er * 0.6, fy - er * 0.6);
      ctx.lineTo(fx + s * ex - er * 0.6, fy + er * 0.6);
      ctx.stroke();
    }
  } else {
    const big = mood === 'scared' ? 1.25 : 1;
    const pup = mood === 'scared' ? 0.38 : 0.62;
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(fx + s * ex, fy, er * big, er * 1.18 * big, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#1c1430';
      const lx = clamp(o.look?.x || 0, -1, 1) * er * 0.35;
      const ly = clamp(o.look?.y || 0, -1, 1) * er * 0.35;
      ctx.beginPath();
      ctx.ellipse(fx + s * ex + lx, fy + ly + er * 0.1, er * pup, er * pup * 1.12, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(fx + s * ex + lx - er * 0.22, fy + ly - er * 0.18, er * 0.22, 0, TAU);
      ctx.fill();
      if (mood === 'nervous') {
        ctx.strokeStyle = '#1c1430';
        ctx.beginPath();
        ctx.moveTo(fx + s * ex - er * 0.9 * s, fy - er * 1.5);
        ctx.lineTo(fx + s * ex + er * 0.7 * s, fy - er * 1.75);
        ctx.stroke();
      }
    }
  }
  ctx.fillStyle = '#5a1430';
  ctx.strokeStyle = '#1c1430';
  const my = fy + r * 0.38;
  if (mood === 'scared' || mood === 'shock') {
    ctx.beginPath();
    ctx.ellipse(fx, my + r * 0.04, r * 0.13, r * 0.17, 0, 0, TAU);
    ctx.fill();
  } else if (mood === 'nervous') {
    ctx.lineWidth = r * 0.06;
    ctx.beginPath();
    for (let k = 0; k <= 6; k++) {
      const px = fx - r * 0.2 + (k / 6) * r * 0.4;
      const py = my + (k % 2 ? -1 : 1) * r * 0.035;
      if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.stroke();
  } else if (mood === 'happy') {
    ctx.beginPath();
    ctx.arc(fx, my - r * 0.04, r * 0.16, 0, Math.PI);
    ctx.fill();
  } else if (mood === 'dizzy') {
    ctx.lineWidth = r * 0.06;
    ctx.beginPath();
    ctx.moveTo(fx - r * 0.15, my);
    ctx.quadraticCurveTo(fx, my - r * 0.1, fx + r * 0.15, my + r * 0.02);
    ctx.stroke();
  } else if (mood === 'puff') {
    ctx.fillStyle = 'rgba(255,150,170,.9)';
    ctx.beginPath();
    ctx.ellipse(fx, my, r * 0.09, r * 0.06, 0, 0, TAU);
    ctx.fill();
  } else {
    ctx.lineWidth = r * 0.06;
    ctx.beginPath();
    ctx.arc(fx, my - r * 0.06, r * 0.1, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  }
  if (mood === 'puff') {
    ctx.fillStyle = 'rgba(255,90,120,.5)';
    ctx.beginPath();
    ctx.ellipse(fx - r * 0.5, fy + r * 0.3, r * 0.22, r * 0.17, 0, 0, TAU);
    ctx.ellipse(fx + r * 0.5, fy + r * 0.3, r * 0.22, r * 0.17, 0, 0, TAU);
    ctx.fill();
  }
  if (o.blind) {
    ctx.fillStyle = '#20182e';
    rrect(ctx, fx - r * 0.86, fy - r * 0.2, r * 1.72, r * 0.36, r * 0.1);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.18)';
    ctx.fillRect(fx - r * 0.8, fy - r * 0.16, r * 1.6, r * 0.06);
  }
  if (o.sweat) {
    const sx2 = fx + r * 0.78;
    const sy2 = fy - r * 0.45 + ((o.sweatT || 0) % 1) * r * 0.35;
    ctx.fillStyle = 'rgba(150,215,255,.95)';
    ctx.beginPath();
    ctx.moveTo(sx2, sy2 - r * 0.16);
    ctx.quadraticCurveTo(sx2 + r * 0.11, sy2, sx2, sy2 + r * 0.06);
    ctx.quadraticCurveTo(sx2 - r * 0.11, sy2, sx2, sy2 - r * 0.16);
    ctx.fill();
  }
  ctx.restore();
}

/** 이름표 (반투명 알약) */
export function nameTag(ctx, x, y, text, col, size = 13, maxW = 120) {
  ctx.save();
  ctx.font = `800 ${size}px system-ui, "Malgun Gothic", sans-serif`;
  const s = fitText(ctx, text, maxW);
  const w = ctx.measureText(s).width + size * 1.3;
  const h = size * 1.75;
  ctx.fillStyle = 'rgba(14,10,34,.75)';
  rrect(ctx, x - w / 2, y - h / 2, w, h, h / 2);
  ctx.fill();
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y + 1);
  ctx.restore();
}

/** 만화풍 폭발 말풍선 ("팡!", "콱!") */
export function comicBurst(ctx, x, y, r, text, k, fill = '#ffe14d', stroke = '#ff3d3d') {
  ctx.save();
  ctx.translate(x, y);
  const s = ease.outBack(clamp(k, 0, 1));
  ctx.scale(s, s);
  ctx.rotate(-0.08);
  ctx.shadowColor = 'rgba(0,0,0,.4)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = stroke;
  star(ctx, 0, 0, r * 1.12, r * 0.78, 14, 0.1);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = fill;
  star(ctx, 0, 0, r, r * 0.68, 14, 0.1);
  ctx.fill();
  ctx.font = `900 ${r * 0.62}px system-ui, "Malgun Gothic", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = r * 0.1;
  ctx.strokeStyle = '#2a0b1e';
  ctx.lineJoin = 'round';
  ctx.strokeText(text, 0, r * 0.04);
  ctx.fillStyle = '#fff';
  ctx.fillText(text, 0, r * 0.04);
  ctx.restore();
}

/** 말풍선. viewW 로 화면 밖으로 나가지 않게 한다. */
export function speech(ctx, x, y, text, size = 14, alpha = 1, viewW = 9999) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = `800 ${size}px system-ui, "Malgun Gothic", sans-serif`;
  const w = ctx.measureText(text).width + size * 1.4;
  const h = size * 2;
  const bx = clamp(x - w / 2, 4, viewW - w - 4);
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(0,0,0,.35)';
  ctx.shadowBlur = 8;
  rrect(ctx, bx, y - h, w, h, h / 2.2);
  ctx.fill();
  const tx = clamp(x, bx + 10, bx + w - 10);
  ctx.beginPath();
  ctx.moveTo(tx - 6, y - 2);
  ctx.lineTo(tx + 1, y + 9);
  ctx.lineTo(tx + 7, y - 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#241838';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, bx + w / 2, y - h / 2 + 1);
  ctx.restore();
}

/* ============================ 효과음 ============================ */
export function createSfx(rt) {
  let ac = null;
  let out = null;
  const S = {
    unlock() {
      try {
        if (!ac) {
          ac = new (window.AudioContext || window.webkitAudioContext)();
          out = ac.createGain();
          out.gain.value = 0.8;
          out.connect(ac.destination);
        }
        if (ac.state === 'suspended') ac.resume();
      } catch { ac = null; }
    },
    noise({ dur = 0.3, type = 'bandpass', f0 = 1000, f1 = f0, q = 1, vol = 0.3, attack = 0.005, delay = 0 } = {}) {
      if (!ac || !rt.alive) return;
      const t = ac.currentTime + delay;
      const len = Math.max(1, Math.floor(ac.sampleRate * dur));
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ac.createBufferSource();
      src.buffer = buf;
      const f = ac.createBiquadFilter();
      f.type = type;
      f.Q.value = q;
      f.frequency.setValueAtTime(f0, t);
      f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(g).connect(out);
      src.start(t);
    },
    tone({ type = 'sine', f0 = 440, f1 = f0, dur = 0.2, vol = 0.15, attack = 0.005, delay = 0, vib = 0, vibF = 8 } = {}) {
      if (!ac || !rt.alive) return;
      const t = ac.currentTime + delay;
      const o = ac.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      if (vib) {
        const l = ac.createOscillator();
        const lg = ac.createGain();
        l.frequency.value = vibF;
        lg.gain.value = vib;
        l.connect(lg).connect(o.frequency);
        l.start(t);
        l.stop(t + dur + 0.05);
      }
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + dur + 0.05);
    },
    click() { S.tone({ type: 'square', f0: 2200, f1: 1400, dur: 0.035, vol: 0.08 }); S.noise({ dur: 0.04, f0: 3000, q: 2, vol: 0.15 }); },
    clack() { S.tone({ type: 'triangle', f0: 900, f1: 500, dur: 0.06, vol: 0.18 }); S.noise({ dur: 0.05, f0: 1800, q: 3, vol: 0.2 }); },
    pump() {
      S.noise({ dur: 0.32, type: 'bandpass', f0: 500, f1: 1900, q: 0.9, vol: 0.32, attack: 0.04 });
      S.tone({ type: 'sine', f0: 140, f1: 70, dur: 0.18, vol: 0.18 });
    },
    creak(k = 0.5) {
      const f = 260 + Math.random() * 380;
      S.tone({ type: 'sawtooth', f0: f, f1: f * (0.7 + Math.random() * 0.6), dur: 0.18 + k * 0.25, vol: 0.025 + k * 0.05, vib: 30 + k * 60, vibF: 23 });
    },
    squeal() {
      S.tone({ type: 'sawtooth', f0: 700, f1: 1500, dur: 0.9, vol: 0.07, attack: 0.05, vib: 120, vibF: 17 });
      S.tone({ type: 'sine', f0: 1400, f1: 2600, dur: 0.9, vol: 0.05, attack: 0.05, vib: 200, vibF: 17 });
    },
    hiss(dur = 1) { S.noise({ dur, type: 'highpass', f0: 3500, f1: 2000, q: 0.5, vol: 0.18, attack: 0.05 }); },
    heartbeat(v = 0.3) {
      S.tone({ f0: 70, f1: 40, dur: 0.14, vol: v });
      S.tone({ f0: 65, f1: 38, dur: 0.16, vol: v * 0.8, delay: 0.2 });
    },
    pop() {
      S.noise({ dur: 0.08, type: 'highpass', f0: 1500, f1: 800, q: 0.5, vol: 0.9 });
      S.noise({ dur: 1.1, type: 'lowpass', f0: 900, f1: 60, q: 0.7, vol: 0.9 });
      S.tone({ f0: 120, f1: 30, dur: 0.6, vol: 0.5 });
    },
    whoosh() { S.noise({ dur: 0.4, type: 'bandpass', f0: 300, f1: 2500, q: 1.5, vol: 0.18, attack: 0.15 }); },
    sparkle() { [1568, 2093, 2637, 3136].forEach((f, i) => S.tone({ f0: f, dur: 0.25, vol: 0.06, delay: i * 0.06 })); },
    boing() { S.tone({ f0: 180, f1: 520, dur: 0.35, vol: 0.18, vib: 40, vibF: 14 }); },
    angel() { [523, 659, 784, 1046].forEach((f, i) => S.tone({ type: 'triangle', f0: f, dur: 1.2, vol: 0.05, attack: 0.25, delay: i * 0.08, vib: 4, vibF: 5 })); },
    whistle() { S.tone({ f0: 1800, f1: 900, dur: 0.6, vol: 0.08, vib: 50, vibF: 9 }); },
    meow() { S.tone({ type: 'sawtooth', f0: 600, f1: 950, dur: 0.22, vol: 0.05 }); S.tone({ type: 'sawtooth', f0: 950, f1: 520, dur: 0.3, vol: 0.05, delay: 0.2 }); },
    beep(f = 880, dur = 0.12, vol = 0.12) { S.tone({ type: 'square', f0: f, dur, vol }); },
    drumroll(dur = 1.4) {
      const n = Math.floor(dur / 0.045);
      for (let i = 0; i < n; i++) S.noise({ dur: 0.06, type: 'bandpass', f0: 220, q: 0.8, vol: 0.12 + 0.12 * (i / n), delay: i * 0.045 });
    },
    cymbal(delay = 0) { S.noise({ dur: 1.2, type: 'highpass', f0: 5000, f1: 3000, q: 0.4, vol: 0.25, delay }); },
    crowd(k = 1) {
      for (let i = 0; i < 6; i++) S.noise({ dur: 0.9, type: 'bandpass', f0: 500 + Math.random() * 900, f1: 400 + Math.random() * 600, q: 2, vol: 0.06 * k, attack: 0.1, delay: i * 0.05 });
    },
    gasp() { S.noise({ dur: 0.35, type: 'bandpass', f0: 1400, f1: 2400, q: 1.2, vol: 0.14, attack: 0.08 }); },
    chomp() {
      S.noise({ dur: 0.05, type: 'highpass', f0: 2500, q: 0.6, vol: 0.7 });
      S.noise({ dur: 0.5, type: 'lowpass', f0: 600, f1: 80, q: 1, vol: 0.8 });
      S.tone({ type: 'square', f0: 200, f1: 60, dur: 0.2, vol: 0.2 });
    },
    yawn() { S.tone({ type: 'sawtooth', f0: 220, f1: 110, dur: 1.4, vol: 0.06, attack: 0.3, vib: 6, vibF: 5 }); S.noise({ dur: 1.4, type: 'bandpass', f0: 700, f1: 300, q: 2, vol: 0.05, attack: 0.3 }); },
    sneeze() {
      S.tone({ type: 'sawtooth', f0: 300, f1: 420, dur: 0.25, vol: 0.05 });
      S.noise({ dur: 0.5, type: 'bandpass', f0: 2600, f1: 900, q: 0.7, vol: 0.5, delay: 0.05 });
    },
    snore() { S.tone({ type: 'sawtooth', f0: 70, f1: 90, dur: 0.9, vol: 0.06, attack: 0.3, vib: 10, vibF: 30 }); },
    growl() { S.tone({ type: 'sawtooth', f0: 55, f1: 45, dur: 0.9, vol: 0.12, vib: 8, vibF: 18 }); },
    gurgle() { for (let i = 0; i < 5; i++) S.tone({ f0: 120 + Math.random() * 80, f1: 60, dur: 0.12, vol: 0.12, delay: i * 0.1 }); },
    drip() { S.tone({ f0: 900, f1: 1800, dur: 0.08, vol: 0.08 }); },
    tickTock(i) { S.tone({ type: 'square', f0: i % 2 ? 1200 : 900, dur: 0.03, vol: 0.06 }); },
    fanfareMini() { [784, 988, 1175].forEach((f, i) => S.tone({ type: 'triangle', f0: f, dur: 0.12, vol: 0.08, delay: i * 0.07 })); },
    sad() { S.tone({ type: 'triangle', f0: 400, f1: 300, dur: 0.6, vol: 0.08, vib: 8, vibF: 6 }); },
    buzz(dur = 1.2) { S.tone({ type: 'sawtooth', f0: 210, f1: 230, dur, vol: 0.03, vib: 30, vibF: 40 }); },
  };
  rt.onCleanup(() => { try { ac?.close(); } catch { /* ignore */ } });
  return S;
}

/* ============================ 차례 HUD (DOM) ============================ */
const CSS = `
.tk-top{position:absolute;left:10px;right:10px;top:10px;display:flex;gap:8px;align-items:flex-start;justify-content:space-between;pointer-events:none;font-family:system-ui,'Malgun Gothic',sans-serif;color:#fff;z-index:3}
.tk-glass{background:linear-gradient(135deg,rgba(24,16,56,.8),rgba(70,30,100,.58));border:1px solid rgba(255,255,255,.22);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-shadow:0 8px 22px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.18)}
.tk-left{display:flex;flex-direction:column;gap:6px;min-width:0}
.tk-cur{display:flex;align-items:center;gap:10px;padding:5px 16px 5px 5px;border-radius:999px;max-width:min(60vw,340px)}
.tk-cur.swap{animation:tkSwap .5s cubic-bezier(.2,1.6,.4,1)}
@keyframes tkSwap{0%{transform:scale(.6) translateX(-20px);opacity:0}100%{transform:none;opacity:1}}
.tk-av{flex:none;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;font-weight:900;color:#fff;font-size:17px;text-shadow:0 1px 2px rgba(0,0,0,.5);background:radial-gradient(circle at 32% 28%,rgba(255,255,255,.75) 0,rgba(255,255,255,0) 38%),var(--c);box-shadow:0 0 0 2px #fff,0 0 18px var(--c)}
.tk-txt{min-width:0;display:flex;flex-direction:column;line-height:1.15}
.tk-turn{font-size:10px;letter-spacing:.14em;font-weight:900;color:#ffd75e}
.tk-name{font-size:18px;font-weight:900;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tk-tag{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:99px;font-size:10px;font-weight:900;background:#ff3d8b;vertical-align:middle;letter-spacing:.05em}
.tk-q{display:flex;align-items:center;gap:5px;padding:4px 10px 4px 8px;border-radius:999px;font-size:10px;font-weight:900;letter-spacing:.08em;align-self:flex-start}
.tk-q .tk-mini{width:24px;height:24px;font-size:11px;letter-spacing:0;box-shadow:0 0 0 1.5px rgba(255,255,255,.85)}
.tk-q .tk-arrow{opacity:.6;font-size:9px}
.tk-meter{padding:7px 11px 9px;border-radius:14px;width:160px;flex:none}
.tk-mrow{display:flex;justify-content:space-between;align-items:center;font-size:11px;font-weight:900;letter-spacing:.06em;margin-bottom:5px}
.tk-mface{font-size:18px;line-height:1}
.tk-bar{height:9px;border-radius:9px;background:rgba(255,255,255,.12);overflow:hidden;box-shadow:inset 0 1px 3px rgba(0,0,0,.5)}
.tk-fill{height:100%;width:6%;border-radius:9px;background:linear-gradient(90deg,#3dffa8,#ffe14d 55%,#ff3d3d);transition:width .5s cubic-bezier(.2,.8,.2,1);box-shadow:0 0 10px rgba(255,80,80,.6)}
.tk-meter.hot{animation:tkHot .45s ease-in-out infinite alternate;border-color:rgba(255,80,80,.8)}
@keyframes tkHot{to{box-shadow:0 0 22px rgba(255,50,50,.75),inset 0 1px 0 rgba(255,255,255,.18);transform:scale(1.04)}}
@media (max-width:600px){
 .tk-top{left:7px;right:7px;top:7px}
 .tk-av{width:34px;height:34px;font-size:13px}
 .tk-name{font-size:14px}
 .tk-cur{max-width:58vw;padding-right:12px;gap:8px}
 .tk-meter{width:96px;padding:5px 8px 7px}
 .tk-mrow{font-size:10px}
 .tk-q .tk-mini{width:20px;height:20px;font-size:10px}
}
`;
function injectCss() {
  if (document.getElementById('tk-style')) return;
  const s = document.createElement('style');
  s.id = 'tk-style';
  s.textContent = CSS;
  document.head.append(s);
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class TurnHUD {
  constructor(hud, meterLabel = '긴장도') {
    injectCss();
    this.root = document.createElement('div');
    this.root.className = 'tk-top';
    this.root.innerHTML = `
      <div class="tk-left">
        <div class="tk-cur tk-glass"><div class="tk-av"></div><div class="tk-txt"><span class="tk-turn"></span><span class="tk-name"></span></div></div>
        <div class="tk-q tk-glass"></div>
      </div>
      <div class="tk-meter tk-glass"><div class="tk-mrow"><span>${esc(meterLabel)}</span><span class="tk-mface">😐</span></div><div class="tk-bar"><div class="tk-fill"></div></div></div>`;
    hud.append(this.root);
    this.cur = this.root.querySelector('.tk-cur');
    this.av = this.root.querySelector('.tk-av');
    this.turnEl = this.root.querySelector('.tk-turn');
    this.nameEl = this.root.querySelector('.tk-name');
    this.q = this.root.querySelector('.tk-q');
    this.meter = this.root.querySelector('.tk-meter');
    this.fill = this.root.querySelector('.tk-fill');
    this.face = this.root.querySelector('.tk-mface');
    this.lastKey = null;
  }

  setPlayer(turnText, av, tag = '') {
    this.turnEl.textContent = turnText;
    this.nameEl.innerHTML = `${esc(av ? av.name : '대기 중')}${tag ? `<span class="tk-tag">${esc(tag)}</span>` : ''}`;
    this.av.style.setProperty('--c', av ? av.col : '#7b6bff');
    this.av.textContent = av ? av.short : '?';
    const key = `${av?.id}|${turnText}`;
    if (key !== this.lastKey) {
      this.cur.classList.remove('swap');
      void this.cur.offsetWidth;
      this.cur.classList.add('swap');
      this.lastKey = key;
    }
  }

  setQueue(list) {
    if (!list.length) { this.q.style.display = 'none'; return; }
    this.q.style.display = '';
    this.q.innerHTML = `NEXT ${list.map((a) => `<span class="tk-arrow">▶</span><span class="tk-av tk-mini" style="--c:${a.col}" title="${esc(a.name)}">${esc(a.short)}</span>`).join('')}`;
  }

  setTension(v) {
    const k = clamp(v, 0, 1);
    this.fill.style.width = `${Math.round(6 + k * 94)}%`;
    this.face.textContent = k < 0.25 ? '😐' : k < 0.5 ? '😬' : k < 0.75 ? '😰' : '😱';
    this.meter.classList.toggle('hot', k >= 0.75);
  }
}

/** HUD 에 보여줄 "다음 순서" (실제 계획의 역회전 등은 미리 보이지 않는다) */
export function naiveQueue(seats, slot, dir, count) {
  const n = seats.length;
  const out = [];
  for (let i = 1; i <= Math.min(count, n - 1); i++) out.push(seats[((slot + dir * i) % n + n) % n]);
  return out;
}

/* ============================ 공용 차례 이벤트 오버레이 ============================ */
export const TURN_EVENTS = {
  hesitate: { emoji: '⏳', text: (n) => `${n}님이 망설인다… 3초 안에 해야 해요!` },
  pray: { emoji: '🙏', text: (n) => `${n}님이 두 손 모아 기도 중… 제발…!` },
  blind: { emoji: '🙈', text: (n) => `${n}님, 눈 가리고 도전! 보지도 않고 한다!` },
  cheer: { emoji: '📣', text: (n) => `응원단 등장! "${n}! 할 수 있다!"` },
  spot: { emoji: '🔦', text: (n) => `모든 시선이 ${n}님에게… 스포트라이트!` },
  drum: { emoji: '🥁', text: (n) => `두구두구두구… ${n}님의 운명은?` },
  angel: { emoji: '😇', text: (n) => `수호천사가 ${n}님을 지켜줬다! 이번 차례 패스!` },
  reverse: { emoji: '🔄', text: () => '순서 역회전! 방향이 거꾸로 바뀝니다' },
  double: { emoji: '✌️', text: (n) => `더블 턴! ${n}님이 한 번 더!` },
};
export const COSMETIC_TURN = ['hesitate', 'pray', 'blind', 'cheer', 'spot', 'drum'];

export class TurnFX {
  constructor(rt, sfx) {
    this.rt = rt;
    this.sfx = sfx;
    this.count = null;
    this.cheer = 0;
    this.cheerName = '';
    this.pray = null;
    this.blind = 0;
    this.spot = null;
    this.angel = null;
    this.badge = null;
    this.rev = null;
    this.t = 0;
  }

  async countdown() {
    for (let n = 3; n >= 1; n--) {
      this.count = { n, t0: this.t };
      this.sfx.beep(n === 1 ? 1100 : 760, 0.12, 0.1);
      await this.rt.sleep(620);
    }
    this.count = null;
  }

  async showBadge(text, col = '#ff3d8b', ms = 1300) {
    this.badge = { text, col, t0: this.t, dur: ms / 1000 };
    await this.rt.sleep(ms);
    this.badge = null;
  }

  async reverse() {
    this.rev = { t0: this.t };
    this.sfx.whoosh();
    await this.rt.sleep(1300);
    this.rev = null;
  }

  async angelFly(x0, y0, x1, y1) {
    this.sfx.angel();
    this.angel = { x: x0, y: y0 };
    await this.rt.tween(1000, (k) => {
      this.angel.x = lerp(x0, x1, k);
      this.angel.y = lerp(y0, y1, k) - Math.sin(k * Math.PI) * 40;
    }, ease.outCubic);
    await this.rt.sleep(800);
    const ax = this.angel.x;
    const ay = this.angel.y;
    await this.rt.tween(700, (k) => { this.angel.x = ax + k * 260; this.angel.y = ay - k * 240; }, ease.inCubic);
    this.angel = null;
  }

  draw(ctx, w, h, t) {
    this.t = t;
    const R = Math.min(w, h);
    if (this.spot) {
      const { x, y, k } = this.spot;
      const g = ctx.createRadialGradient(x, y, R * 0.1, x, y, R * 0.45);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, `rgba(0,0,0,${0.72 * k})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const cg = ctx.createLinearGradient(x, 0, x, y);
      cg.addColorStop(0, 'rgba(255,240,190,0)');
      cg.addColorStop(1, `rgba(255,240,190,${0.22 * k})`);
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(x - R * 0.04, 0);
      ctx.lineTo(x + R * 0.04, 0);
      ctx.lineTo(x + R * 0.2, y + R * 0.05);
      ctx.lineTo(x - R * 0.2, y + R * 0.05);
      ctx.fill();
      ctx.restore();
    }
    if (this.blind > 0) {
      const bx = this.blindAt?.x ?? w / 2;
      const by = this.blindAt?.y ?? h / 2;
      const g = ctx.createRadialGradient(bx, by, R * 0.12, bx, by, R * 0.55);
      g.addColorStop(0, 'rgba(6,4,16,0)');
      g.addColorStop(1, `rgba(6,4,16,${0.88 * this.blind})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      emojiAt(ctx, '🙈', bx, by - R * 0.3 + Math.sin(t * 3) * 3, R * 0.08, this.blind);
    }
    if (this.pray) {
      const { x, y, k } = this.pray;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(x, y);
      ctx.rotate(t * 0.4);
      for (let i = 0; i < 14; i++) {
        ctx.rotate(TAU / 14);
        const g = ctx.createLinearGradient(0, 0, R * 0.35, 0);
        g.addColorStop(0, `rgba(255,220,120,${0.35 * k})`);
        g.addColorStop(1, 'rgba(255,220,120,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(R * 0.35, -R * 0.03);
        ctx.lineTo(R * 0.35, R * 0.03);
        ctx.fill();
      }
      ctx.restore();
      emojiAt(ctx, '🙏', x, y - R * 0.17 - Math.sin(t * 4) * 4, R * 0.07, k);
    }
    if (this.cheer > 0) this.drawCheer(ctx, w, h, t);
    if (this.angel) this.drawAngel(ctx, this.angel.x, this.angel.y, R * 0.06, t);
    if (this.rev) {
      const k = (t - this.rev.t0) / 1.3;
      const a = Math.sin(clamp(k, 0, 1) * Math.PI);
      ctx.save();
      ctx.translate(w / 2, h * 0.45);
      ctx.rotate(-k * TAU * 1.2);
      ctx.globalAlpha = a;
      ctx.strokeStyle = '#29d3ff';
      ctx.lineWidth = R * 0.025;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = '#29d3ff';
      ctx.shadowBlur = 20;
      for (let i = 0; i < 2; i++) {
        ctx.rotate(Math.PI);
        ctx.beginPath();
        ctx.arc(0, 0, R * 0.18, 0.25, Math.PI - 0.25);
        ctx.stroke();
        const ex = Math.cos(Math.PI - 0.25) * R * 0.18;
        const ey = Math.sin(Math.PI - 0.25) * R * 0.18;
        ctx.beginPath();
        ctx.moveTo(ex + R * 0.055, ey + R * 0.01);
        ctx.lineTo(ex, ey);
        ctx.lineTo(ex + R * 0.005, ey - R * 0.06);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (this.badge) {
      const k = (t - this.badge.t0) / this.badge.dur;
      const s = k < 0.2 ? ease.outBack(clamp(k / 0.2, 0, 1)) : k > 0.85 ? clamp(1 - (k - 0.85) / 0.15, 0, 1) : 1;
      ctx.save();
      ctx.translate(w / 2, h * 0.38);
      ctx.scale(s, s);
      ctx.rotate(-0.06);
      ctx.font = `900 ${R * 0.11}px system-ui, "Malgun Gothic", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = R * 0.03;
      ctx.strokeStyle = '#1a0b2e';
      ctx.strokeText(this.badge.text, 0, 0);
      ctx.shadowColor = this.badge.col;
      ctx.shadowBlur = 26;
      const g = ctx.createLinearGradient(0, -R * 0.06, 0, R * 0.06);
      g.addColorStop(0, '#fff');
      g.addColorStop(1, this.badge.col);
      ctx.fillStyle = g;
      ctx.fillText(this.badge.text, 0, 0);
      ctx.restore();
    }
    if (this.count) {
      const k = (t - this.count.t0) / 0.62;
      const s = 1.6 - ease.outCubic(clamp(k, 0, 1)) * 0.6;
      ctx.save();
      ctx.translate(w / 2, h * 0.42);
      ctx.scale(s, s);
      ctx.globalAlpha = clamp(1.2 - k, 0, 1);
      ctx.font = `900 ${R * 0.28}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = R * 0.03;
      ctx.strokeStyle = 'rgba(20,5,30,.9)';
      ctx.strokeText(String(this.count.n), 0, 0);
      ctx.fillStyle = this.count.n === 1 ? '#ff4d6d' : '#ffe14d';
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 30;
      ctx.fillText(String(this.count.n), 0, 0);
      ctx.restore();
    }
  }

  drawCheer(ctx, w, h, t) {
    const k = this.cheer;
    const n = Math.max(5, Math.round(w / 75));
    const size = Math.min(w / n, h * 0.12) * 0.4;
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n) * w;
      const jump = Math.abs(Math.sin(t * 7 + i * 0.9)) * size * 0.8;
      const y = h + size * 2.6 * (1 - k) - jump - 2;
      drawBlob(ctx, x, y, size, { hue: (i * 53 + 300) % 360, v: (i + 2) % 6 }, { mood: 'happy', hands: 'cheer', squash: jump < 2 ? 0.4 : -0.1 });
      for (const s of [-1, 1]) {
        const px = x + s * size * 1.15;
        const py = y - size * 1.9;
        ctx.fillStyle = i % 2 ? '#ffe14d' : '#ff3d8b';
        for (let j = 0; j < 7; j++) {
          const a = (j / 7) * TAU + t * 6;
          ctx.beginPath();
          ctx.arc(px + Math.cos(a) * size * 0.22, py + Math.sin(a) * size * 0.22, size * 0.17, 0, TAU);
          ctx.fill();
        }
      }
    }
    if (k > 0.5) {
      ctx.save();
      ctx.globalAlpha = (k - 0.5) * 2;
      ctx.font = `900 ${Math.min(w, h) * 0.06}px system-ui, "Malgun Gothic", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#ff3d8b';
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      const txt = this.cheerName ? `${this.cheerName} 화이팅!` : '화이팅!';
      const yy = h - size * 3.6 + Math.sin(t * 8) * 3;
      ctx.strokeText(txt, w / 2, yy);
      ctx.fillText(txt, w / 2, yy);
      ctx.restore();
    }
  }

  drawAngel(ctx, x, y, s, t) {
    ctx.save();
    ctx.translate(x, y + Math.sin(t * 5) * 3);
    const flap = Math.sin(t * 16) * 0.35;
    for (const d of [-1, 1]) {
      ctx.save();
      ctx.scale(d, 1);
      ctx.translate(0, -s * 0.6);
      ctx.rotate(-0.3 + flap);
      const g = ctx.createLinearGradient(0, 0, s * 1.8, 0);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(1, '#bcdcff');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(s * 0.3, 0);
      ctx.quadraticCurveTo(s * 1.4, -s * 1.1, s * 1.9, -s * 0.5);
      ctx.quadraticCurveTo(s * 1.3, -s * 0.2, s * 1.65, s * 0.1);
      ctx.quadraticCurveTo(s * 1.0, s * 0.1, s * 1.25, s * 0.5);
      ctx.quadraticCurveTo(s * 0.6, s * 0.4, s * 0.3, 0);
      ctx.fill();
      ctx.restore();
    }
    drawBlob(ctx, 0, s * 0.5, s * 0.8, { hue: 48, v: 9 }, { mood: 'happy', hands: 'side', noShadow: true });
    ctx.strokeStyle = '#ffd95e';
    ctx.shadowColor = '#ffd95e';
    ctx.shadowBlur = 14;
    ctx.lineWidth = s * 0.16;
    ctx.beginPath();
    ctx.ellipse(0, -s * 1.55, s * 0.5, s * 0.15, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
}
