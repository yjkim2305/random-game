// 귀여운 달팽이와 경주 트랙 그리기 (옆에서 본 시점, 오른쪽을 향함)
const TAU = Math.PI * 2;

export const SHELLS = [
  ['#ff9ec7', '#e05597'], ['#8fe3c6', '#2fa784'], ['#b9a4ff', '#7457e0'], ['#ffc48c', '#e9853a'],
  ['#8fd0ff', '#3a8fe0'], ['#ffe27a', '#e0b020'], ['#ff9f9f', '#e04f4f'], ['#c7f08a', '#79b82f'],
  ['#f2b5ff', '#c056e0'], ['#9ff0f0', '#33b5b5'], ['#ffd1a8', '#d9824a'], ['#d6d6ff', '#7a7ae0'],
];
export const BODIES = ['#ffe3bd', '#ffd9c2', '#fff0c9', '#f9e0d0', '#e8f3d2'];
export const ACCESSORIES = ['none', 'bow', 'flower', 'leaf', 'crown', 'cap', 'none', 'star'];

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/**
 * 달팽이. (x, y) = 코끝 바로 아래 바닥. size = 대략 높이(px).
 * s: { shell:[밝은,진한], body, acc, phase, fx, fxT, blink }
 */
export function drawSnail(ctx, x, y, size, s, t) {
  const u = size / 100;
  const fx = s.fx;
  const k = 1 + Math.sin(s.phase) * 0.07;           // 꿈틀꿈틀 늘었다 줄었다
  const hide = fx === 'hide' || fx === 'roll';
  let scale = fx === 'big' ? 1.35 : 1;
  ctx.save();
  ctx.translate(x, y);
  if (fx === 'jitter' || fx === 'cold') ctx.translate((Math.random() - 0.5) * 2.4 * u, 0);
  if (fx === 'bubble') ctx.translate(0, -12 * u - Math.sin(t * 3) * 4 * u);
  if (fx === 'notes') ctx.translate(0, -Math.abs(Math.sin(t * 8)) * 5 * u);
  if (fx === 'lost' || fx === 'dizzy') {
    ctx.translate(-50 * u, 0);
    if (fx === 'lost') ctx.scale(-1, 1);
    ctx.translate(50 * u, 0);
  }
  ctx.scale(scale, scale);

  // 그림자
  ctx.fillStyle = 'rgba(60,40,20,.18)';
  ctx.beginPath();
  ctx.ellipse(-48 * u, 2 * u, 58 * u, 7 * u, 0, 0, TAU);
  ctx.fill();

  // 스케이트보드
  if (fx === 'skate') {
    ctx.fillStyle = '#ff6b6b';
    roundRect(ctx, -95 * u, -6 * u, 100 * u, 7 * u, 3 * u);
    ctx.fill();
    ctx.fillStyle = '#333';
    for (const wx of [-80, -10]) {
      ctx.beginPath();
      ctx.arc(wx * u, 3 * u, 5 * u, 0, TAU);
      ctx.fill();
    }
    ctx.translate(0, -8 * u);
  }

  const outline = 'rgba(120,70,40,.55)';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (!hide) {
    // 몸통
    const tail = -100 * u * k;
    let bodyCol = s.body;
    if (fx === 'cold') bodyCol = '#cfe6ff';
    if (fx === 'sweat') bodyCol = '#fff6e6';
    const g = ctx.createLinearGradient(0, -45 * u, 0, 0);
    g.addColorStop(0, bodyCol);
    g.addColorStop(1, shade(bodyCol, 0.88));
    ctx.fillStyle = g;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.4 * u;
    ctx.beginPath();
    ctx.moveTo(tail, 0);
    ctx.lineTo(-6 * u, 0);
    ctx.quadraticCurveTo(14 * u, 0, 13 * u, -20 * u);           // 턱
    ctx.bezierCurveTo(12 * u, -46 * u, -22 * u, -50 * u, -26 * u, -28 * u); // 머리
    ctx.quadraticCurveTo(-30 * u, -14 * u, -44 * u, -13 * u);   // 목
    ctx.quadraticCurveTo(tail * 0.8, -12 * u, tail, -1 * u);    // 꼬리
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 배 하이라이트
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = 3 * u;
    ctx.beginPath();
    ctx.moveTo(-8 * u, -40 * u);
    ctx.quadraticCurveTo(4 * u, -42 * u, 6 * u, -30 * u);
    ctx.stroke();

    // 더듬이 눈 (뒤쪽 눈 먼저)
    const bob = Math.sin(t * 4 + s.phase * 0.5) * 2.5 * u;
    const eyes = [
      { bx: -14 * u, by: -40 * u, ex: -16 * u + bob * 0.6, ey: -74 * u, r: 9 * u, back: true },
      { bx: -2 * u, by: -40 * u, ex: 6 * u + bob, ey: -70 * u, r: 10.5 * u, back: false },
    ];
    for (const e of eyes) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = 6.5 * u;
      ctx.beginPath();
      ctx.moveTo(e.bx, e.by);
      ctx.quadraticCurveTo(e.bx + 2 * u, (e.by + e.ey) / 2, e.ex, e.ey);
      ctx.stroke();
      ctx.strokeStyle = s.body;
      ctx.lineWidth = 4 * u;
      ctx.stroke();
      // 눈알
      ctx.fillStyle = e.back ? '#f1f1f1' : '#fff';
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2 * u;
      ctx.beginPath();
      ctx.arc(e.ex, e.ey, e.r, 0, TAU);
      ctx.fill();
      ctx.stroke();
      const closed = fx === 'sleep' || (s.blink > 0 && fx !== 'dizzy' && fx !== 'zap');
      if (closed) {
        ctx.strokeStyle = '#3a2a20';
        ctx.lineWidth = 2.2 * u;
        ctx.beginPath();
        ctx.arc(e.ex, e.ey - 1 * u, e.r * 0.55, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      } else if (fx === 'dizzy' || fx === 'stun') {
        ctx.strokeStyle = '#3a2a20';
        ctx.lineWidth = 1.6 * u;
        ctx.beginPath();
        for (let a = 0; a < TAU * 2; a += 0.3) {
          const rr = (a / (TAU * 2)) * e.r * 0.7;
          const px = e.ex + Math.cos(a + t * 8) * rr;
          const py = e.ey + Math.sin(a + t * 8) * rr;
          if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      } else if (fx === 'hearts') {
        drawHeart(ctx, e.ex + 1 * u, e.ey, e.r * 0.75, '#ff4f81');
      } else {
        const big = fx === 'zap' || fx === 'jitter' || fx === 'flame';
        ctx.fillStyle = '#2a1d16';
        ctx.beginPath();
        ctx.arc(e.ex + 2.5 * u, e.ey + 0.5 * u, e.r * (big ? 0.35 : 0.52), 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(e.ex + 4.5 * u, e.ey - 2.5 * u, e.r * 0.2, 0, TAU);
        ctx.arc(e.ex + 1 * u, e.ey + 2.5 * u, e.r * 0.09, 0, TAU);
        ctx.fill();
      }
    }

    // 볼터치 + 입
    ctx.fillStyle = fx === 'cold' ? 'rgba(120,170,255,.5)' : 'rgba(255,120,140,.55)';
    ctx.beginPath();
    ctx.ellipse(2 * u, -20 * u, 5.5 * u, 3.2 * u, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#7a4a30';
    ctx.lineWidth = 1.8 * u;
    ctx.beginPath();
    if (fx === 'eat') {
      const open = Math.abs(Math.sin(t * 14)) * 3 * u;
      ctx.ellipse(9 * u, -13 * u, 2.6 * u, 1 * u + open, 0, 0, TAU);
      ctx.fillStyle = '#c0504d';
      ctx.fill();
    } else if (fx === 'sweat' || fx === 'cold' || fx === 'stun' || fx === 'zap') {
      ctx.moveTo(6 * u, -12 * u);
      for (let i = 1; i <= 4; i++) ctx.lineTo((6 + i * 1.6) * u, (-12 + (i % 2 ? -1.5 : 0)) * u);
      ctx.stroke();
    } else if (fx === 'sleep') {
      ctx.arc(9 * u, -13 * u, 1.8 * u, 0, TAU);
      ctx.stroke();
    } else {
      ctx.arc(7.5 * u, -15 * u, 4 * u, 0.15 * Math.PI, 0.75 * Math.PI);
      ctx.stroke();
    }
  }

  // 껍질
  const roll = fx === 'roll';
  const cx = hide ? -40 * u : -52 * u * (0.5 + k * 0.5);
  const cy = hide ? -30 * u : -40 * u;
  const R = hide ? 30 * u : 33 * u;
  ctx.save();
  ctx.translate(cx, cy);
  if (roll) ctx.rotate(t * 14);
  else if (fx === 'hide') ctx.rotate(Math.sin(t * 20) * 0.08);
  const sg = ctx.createRadialGradient(-R * 0.35, -R * 0.4, R * 0.1, 0, 0, R);
  sg.addColorStop(0, shade(s.shell[0], 1.12));
  sg.addColorStop(0.7, s.shell[0]);
  sg.addColorStop(1, s.shell[1]);
  ctx.fillStyle = fx === 'rainbow' ? rainbowGradient(ctx, R, t) : sg;
  ctx.strokeStyle = shade(s.shell[1], 0.7);
  ctx.lineWidth = 2.6 * u;
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, TAU);
  ctx.fill();
  ctx.stroke();
  // 나선
  ctx.strokeStyle = shade(s.shell[1], 0.85);
  ctx.lineWidth = 4 * u;
  ctx.beginPath();
  const turns = 2.3;
  for (let a = 0; a <= TAU * turns; a += 0.15) {
    const rr = 3 * u + (a / (TAU * turns)) * (R - 7 * u);
    const px = Math.cos(a + 2.2) * rr;
    const py = Math.sin(a + 2.2) * rr;
    if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  // 광택
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  ctx.beginPath();
  ctx.ellipse(-R * 0.42, -R * 0.45, R * 0.22, R * 0.12, -0.6, 0, TAU);
  ctx.fill();
  ctx.restore();

  // 액세서리 (껍질 꼭대기)
  if (!roll) drawAccessory(ctx, s.acc, cx, cy - R, u);

  ctx.restore();
}

function drawAccessory(ctx, acc, x, y, u) {
  ctx.save();
  ctx.translate(x, y);
  switch (acc) {
    case 'bow':
      ctx.fillStyle = '#ff5c8a';
      ctx.beginPath();
      ctx.ellipse(-8 * u, -2 * u, 8 * u, 5 * u, -0.4, 0, TAU);
      ctx.ellipse(8 * u, -2 * u, 8 * u, 5 * u, 0.4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#e0306a';
      ctx.beginPath();
      ctx.arc(0, -2 * u, 3.5 * u, 0, TAU);
      ctx.fill();
      break;
    case 'flower':
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 5 * u, -6 * u + Math.sin(a) * 5 * u, 4 * u, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#ffcf33';
      ctx.beginPath();
      ctx.arc(0, -6 * u, 3.5 * u, 0, TAU);
      ctx.fill();
      break;
    case 'leaf':
      ctx.fillStyle = '#5cbf4a';
      ctx.beginPath();
      ctx.ellipse(4 * u, -7 * u, 10 * u, 4.5 * u, -0.7, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#3d8a30';
      ctx.lineWidth = 1.2 * u;
      ctx.beginPath();
      ctx.moveTo(-3 * u, 0);
      ctx.lineTo(10 * u, -13 * u);
      ctx.stroke();
      break;
    case 'crown':
      ctx.fillStyle = '#ffd23f';
      ctx.strokeStyle = '#c99a00';
      ctx.lineWidth = 1.2 * u;
      ctx.beginPath();
      ctx.moveTo(-10 * u, 1 * u);
      ctx.lineTo(-11 * u, -12 * u);
      ctx.lineTo(-5 * u, -6 * u);
      ctx.lineTo(0, -14 * u);
      ctx.lineTo(5 * u, -6 * u);
      ctx.lineTo(11 * u, -12 * u);
      ctx.lineTo(10 * u, 1 * u);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case 'cap':
      ctx.fillStyle = '#3a8fe0';
      ctx.beginPath();
      ctx.arc(0, 0, 10 * u, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(4 * u, -2 * u, 12 * u, 3 * u);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(0, -9 * u, 2 * u, 0, TAU);
      ctx.fill();
      break;
    case 'star':
      ctx.fillStyle = '#ffd23f';
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = (i % 2 ? 4 : 9) * u;
        const a = (i / 10) * TAU - Math.PI / 2;
        const px = Math.cos(a) * r;
        const py = -8 * u + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      break;
    default:
  }
  ctx.restore();
}

export function drawHeart(ctx, x, y, r, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, r * 0.7);
  ctx.bezierCurveTo(-r * 1.2, -r * 0.1, -r * 0.6, -r * 1.1, 0, -r * 0.4);
  ctx.bezierCurveTo(r * 0.6, -r * 1.1, r * 1.2, -r * 0.1, 0, r * 0.7);
  ctx.fill();
  ctx.restore();
}

function rainbowGradient(ctx, R, t) {
  const g = ctx.createLinearGradient(-R, -R, R, R);
  const cols = ['#ff6b6b', '#ffb36b', '#ffe66b', '#6bff8a', '#6bc6ff', '#a56bff'];
  cols.forEach((c, i) => g.addColorStop(((i / cols.length) + t * 0.3) % 1, c));
  return g;
}

export function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * f);
  const g = Math.min(255, ((n >> 8) & 255) * f);
  const b = Math.min(255, (n & 255) * f);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

/** 트랙 배경 (정적, 캐시해서 쓴다) */
export function drawTrackBg(ctx, r, lanes, startX, finishX, rand, title) {
  const skyH = Math.max(18, r.h * 0.14);
  // 하늘
  const sky = ctx.createLinearGradient(0, r.y, 0, r.y + skyH);
  sky.addColorStop(0, '#9fdcff');
  sky.addColorStop(1, '#d8f3ff');
  ctx.fillStyle = sky;
  ctx.fillRect(r.x, r.y, r.w, skyH);
  // 먼 언덕
  ctx.fillStyle = '#9fd67a';
  ctx.beginPath();
  ctx.moveTo(r.x, r.y + skyH);
  for (let x = 0; x <= r.w; x += 20) ctx.lineTo(r.x + x, r.y + skyH - 6 - Math.sin(x * 0.02 + 1) * 5 - Math.sin(x * 0.007) * 6);
  ctx.lineTo(r.x + r.w, r.y + skyH);
  ctx.fill();
  // 잔디
  ctx.fillStyle = '#7cc95a';
  ctx.fillRect(r.x, r.y + skyH, r.w, r.h - skyH);

  const top = r.y + skyH + 4;
  const laneH = (r.y + r.h - top - 4) / lanes;
  for (let i = 0; i < lanes; i++) {
    const y = top + i * laneH;
    ctx.fillStyle = i % 2 ? '#ecd5a6' : '#e4c995';
    ctx.fillRect(r.x + 2, y + 1, r.w - 4, laneH - 2);
    // 흙 질감
    ctx.fillStyle = 'rgba(150,110,60,.18)';
    for (let k = 0; k < r.w / 30; k++) {
      ctx.beginPath();
      ctx.arc(r.x + rand() * r.w, y + 3 + rand() * (laneH - 6), 0.6 + rand() * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 출발선
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  ctx.fillRect(startX - 1.5, top, 3, laneH * lanes);
  // 결승선 (체크무늬)
  const cs = Math.max(4, Math.min(9, laneH / 3));
  for (let yy = top, row = 0; yy < top + laneH * lanes; yy += cs, row++) {
    for (let c = 0; c < 2; c++) {
      ctx.fillStyle = (row + c) % 2 ? '#222' : '#fff';
      ctx.fillRect(finishX + c * cs, yy, cs, Math.min(cs, top + laneH * lanes - yy));
    }
  }
  // 꽃 장식 (하늘 아래 잔디 띠)
  const deco = ['🌷', '🌼', '🍄', '🌸', '🌿'];
  ctx.font = `${Math.max(10, skyH * 0.45)}px "Segoe UI Emoji","Apple Color Emoji",sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  for (let x = r.x + 20; x < r.x + r.w - 10; x += 40 + rand() * 50) {
    ctx.fillText(deco[Math.floor(rand() * deco.length)], x, r.y + skyH + 6);
  }
  if (title) {
    ctx.font = '800 13px system-ui, "Malgun Gothic", sans-serif';
    const w = ctx.measureText(title).width + 14;
    ctx.fillStyle = 'rgba(40,60,30,.7)';
    roundRect(ctx, r.x + 6, r.y + 5, w, 20, 6);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, r.x + 13, r.y + 15.5);
  }
  return { top, laneH };
}
