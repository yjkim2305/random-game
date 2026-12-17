// 탑다운 스프라이트 그리기 (월드 좌표, ctx에 카메라 변환이 이미 적용된 상태)
const TAU = Math.PI * 2;

export const OUTFITS = ['#c0392b', '#2e86de', '#27ae60', '#f39c12', '#8e44ad', '#16a085', '#d35400', '#e84393', '#34495e', '#7f8c8d', '#b8860b', '#00a8a8'];
export const SKINS = ['#f1c27d', '#e0ac69', '#c68642', '#ffdbac', '#8d5524'];
export const HAIR = ['#2b1d0e', '#4a3121', '#111', '#6b4423', '#a0522d', '#1c1c1c'];

function shadow(ctx, x, y, rx, ry, alpha = 0.3) {
  ctx.fillStyle = `rgba(0,0,0,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
}

/** 사람 (탑다운). p: {x,y,dir,phase,walking,outfit,skin,hair,slump,alpha,scale,lift,wobble} */
export function drawPerson(ctx, p) {
  const s = (p.scale ?? 1) * (1 + (p.lift || 0) * 0.6);
  const lift = (p.lift || 0) * 14;
  ctx.save();
  ctx.globalAlpha *= p.alpha ?? 1;
  shadow(ctx, p.x + 2 + lift * 0.6, p.y + 2.5 + lift * 0.6, 6.5 * (p.scale ?? 1), 5 * (p.scale ?? 1), 0.32 * (1 - (p.lift || 0) * 0.5));
  ctx.translate(p.x, p.y - lift);
  ctx.scale(s, s);
  ctx.rotate(p.dir + (p.wobble || 0));
  const slump = p.slump || 0;
  if (slump > 0) {
    // 쓰러짐: 옆으로 넘어지며 길게 눕는다
    ctx.rotate(slump * 1.3);
    ctx.translate(slump * 2, 0);
  }
  const swing = p.walking && !slump ? Math.sin(p.phase) * 2.6 : 0;

  // 다리 (걸을 때 앞뒤로)
  if (p.walking && !slump) {
    ctx.fillStyle = '#2d3436';
    ctx.beginPath();
    ctx.ellipse(-swing * 0.8, -2.2, 2.2, 1.4, 0, 0, TAU);
    ctx.ellipse(swing * 0.8, 2.2, 2.2, 1.4, 0, 0, TAU);
    ctx.fill();
  }
  // 팔
  ctx.fillStyle = p.skin;
  ctx.beginPath();
  ctx.arc(swing, -5.9, 1.6, 0, TAU);
  ctx.arc(-swing, 5.9, 1.6, 0, TAU);
  ctx.fill();
  // 배낭
  ctx.fillStyle = '#4b3b2a';
  ctx.beginPath();
  ctx.roundRect(-6.2, -3.4, 3.4, 6.8, 1.2);
  ctx.fill();
  // 몸통
  const g = ctx.createLinearGradient(-3, -6, 3, 6);
  g.addColorStop(0, shade(p.outfit, 1.25));
  g.addColorStop(1, shade(p.outfit, 0.75));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, 3.6, 6, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.35)';
  ctx.lineWidth = 0.6;
  ctx.stroke();
  // 머리 + 머리카락
  ctx.fillStyle = p.skin;
  ctx.beginPath();
  ctx.arc(0.8, 0, 3, 0, TAU);
  ctx.fill();
  ctx.fillStyle = p.hair;
  ctx.beginPath();
  ctx.arc(0.3, 0, 3.05, Math.PI * 0.55, Math.PI * 1.45);
  ctx.fill();
  ctx.restore();
}

/** 탈락 지점 표시 (나무 십자가) */
export function drawMarker(ctx, m) {
  ctx.save();
  ctx.globalAlpha *= m.alpha ?? 1;
  ctx.translate(m.x, m.y);
  shadow(ctx, 2, 2, 5, 3, 0.25);
  ctx.fillStyle = '#7a5230';
  ctx.strokeStyle = '#3d2814';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.rect(-1.2, -6, 2.4, 10);
  ctx.rect(-4, -3.5, 8, 2.2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** 수송기 (탑다운). alt: 그림자 거리 */
export function drawPlane(ctx, x, y, dir, alt = 1) {
  const draw = (fill, dark, glass) => {
    ctx.rotate(dir);
    // 날개
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-8, -40);
    ctx.lineTo(-16, -40);
    ctx.lineTo(-10, 0);
    ctx.lineTo(-16, 40);
    ctx.lineTo(-8, 40);
    ctx.closePath();
    ctx.fill();
    // 꼬리날개
    ctx.beginPath();
    ctx.moveTo(-26, 0);
    ctx.lineTo(-34, -13);
    ctx.lineTo(-38, -13);
    ctx.lineTo(-35, 0);
    ctx.lineTo(-38, 13);
    ctx.lineTo(-34, 13);
    ctx.closePath();
    ctx.fill();
    // 동체
    ctx.beginPath();
    ctx.ellipse(-4, 0, 34, 5.2, 0, 0, TAU);
    ctx.fill();
    if (dark) {
      // 엔진 4개
      ctx.fillStyle = dark;
      for (const yy of [-16, -28, 16, 28]) {
        ctx.beginPath();
        ctx.ellipse(-2 - Math.abs(yy) * 0.3, yy, 5, 2.2, 0, 0, TAU);
        ctx.fill();
      }
      // 조종석 창
      ctx.fillStyle = glass;
      ctx.beginPath();
      ctx.ellipse(24, 0, 4, 3, 0, 0, TAU);
      ctx.fill();
      // 동체 하이라이트
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.beginPath();
      ctx.ellipse(-4, -1.6, 30, 1.4, 0, 0, TAU);
      ctx.fill();
    }
  };
  ctx.save();
  ctx.translate(x + alt * 60, y + alt * 60);
  ctx.globalAlpha *= 0.22;
  draw('#000');
  ctx.restore();
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1.25, 1.25);
  draw('#9aa3a8', '#4a5257', '#1e2a33');
  ctx.restore();
}

/** 낙하산. alt 1(높음) → 0(착지) */
export function drawParachute(ctx, x, y, alt, color, person) {
  const sx = x + alt * 34;
  const sy = y + alt * 34;
  shadow(ctx, sx, sy, 9 + alt * 4, 7 + alt * 3, 0.18 + (1 - alt) * 0.15);
  if (person) drawPerson(ctx, { ...person, x, y, walking: false, scale: (person.scale ?? 1) * (1 + alt * 0.5) });
  const r = 10 + alt * 12;
  ctx.save();
  ctx.translate(x - 2 - alt * 6, y - 4 - alt * 10);
  ctx.globalAlpha *= 0.95;
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? '#f5f5f5' : color;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, (i / 8) * TAU, ((i + 1) / 8) * TAU);
    ctx.closePath();
    ctx.fill();
  }
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
  g.addColorStop(0, 'rgba(255,255,255,.35)');
  g.addColorStop(1, 'rgba(0,0,0,.25)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** 헬기 */
export function drawHeli(ctx, x, y, dir, rotor, alt = 1) {
  const body = (fill, detail) => {
    ctx.rotate(dir);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(2, 0, 13, 7, 0, 0, TAU);
    ctx.fill();
    ctx.fillRect(-26, -1.5, 20, 3);
    ctx.fillRect(-28, -6, 3, 12);
    if (detail) {
      ctx.fillStyle = '#1e2a33';
      ctx.beginPath();
      ctx.ellipse(9, 0, 5, 5, 0, -1.2, 1.2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.25)';
      ctx.beginPath();
      ctx.ellipse(0, -3, 9, 1.6, 0, 0, TAU);
      ctx.fill();
    }
  };
  ctx.save();
  ctx.translate(x + alt * 40, y + alt * 40);
  ctx.globalAlpha *= 0.25;
  body('#000');
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1.4, 1.4);
  body('#4b5d3a', true);
  // 로터
  ctx.rotate(-dir);
  ctx.fillStyle = 'rgba(30,30,30,.18)';
  ctx.beginPath();
  ctx.arc(2, 0, 22, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,20,20,.75)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 4; i++) {
    const a = rotor + (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(2, 0);
    ctx.lineTo(2 + Math.cos(a) * 22, Math.sin(a) * 22);
    ctx.stroke();
  }
  ctx.restore();
}

/** 보트 */
export function drawBoat(ctx, x, y, dir, big = false) {
  const k = big ? 2.2 : 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(dir);
  ctx.scale(k, k);
  shadow(ctx, 2, 2, 16, 6, 0.2);
  ctx.fillStyle = '#f4f4f4';
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.quadraticCurveTo(8, -7, -14, -6);
  ctx.lineTo(-14, 6);
  ctx.quadraticCurveTo(8, 7, 18, 0);
  ctx.fill();
  ctx.strokeStyle = '#c0392b';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = big ? '#2e86de' : '#7f8c8d';
  ctx.fillRect(-8, -3.5, 10, 7);
  ctx.fillStyle = '#1e2a33';
  ctx.fillRect(0, -3, 2, 6);
  ctx.restore();
}

/** 상어 지느러미 */
export function drawFin(ctx, x, y, dir, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(dir);
  // 물살
  ctx.strokeStyle = 'rgba(255,255,255,.6)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-14, -6 - Math.sin(t * 8) * 1.5);
  ctx.moveTo(6, 0);
  ctx.lineTo(-14, 6 + Math.sin(t * 8) * 1.5);
  ctx.stroke();
  ctx.fillStyle = '#4a5560';
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.quadraticCurveTo(-2, -3, -6, -1.2);
  ctx.lineTo(-6, 1.2);
  ctx.quadraticCurveTo(-2, 3, 6, 0);
  ctx.fill();
  ctx.fillStyle = '#7d8a96';
  ctx.beginPath();
  ctx.ellipse(-1, -0.6, 4, 0.8, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** 이모지 아이템. h: 높이(떨어지는 중이면 크고 위쪽) */
export function drawItem(ctx, emoji, x, y, size, h = 0, rot = 0, alpha = 1) {
  ctx.save();
  if (h > 0) shadow(ctx, x, y, size * 0.4 * (1 - Math.min(0.7, h / 400)), size * 0.3 * (1 - Math.min(0.7, h / 400)), 0.35 * (1 - Math.min(0.9, h / 400)));
  ctx.globalAlpha *= alpha;
  ctx.translate(x - h * 0.12, y - h * 0.3);
  ctx.rotate(rot);
  const k = 1 + h / 260;
  ctx.font = `${size * k}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, 0, 0);
  ctx.restore();
}

export function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * f);
  const g = Math.min(255, ((n >> 8) & 255) * f);
  const b = Math.min(255, (n & 255) * f);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
