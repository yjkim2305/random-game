// 배틀로얄 시뮬레이터 스프라이트 (월드 좌표, 카메라 변환이 적용된 ctx)
import { shade } from '../island/draw.js';

const TAU = Math.PI * 2;

export const SQUAD = ['#e8524a', '#3f8cff', '#2fbf71', '#f5b427', '#a66bff', '#1fc7c1', '#ff7a2f', '#ff5fa8', '#7d8fa3', '#c2d14a', '#d98b5f', '#5c6cff'];
export const SKINS = ['#f1c27d', '#e0ac69', '#c68642', '#ffdbac', '#8d5524'];
const HELMETS = ['#4b5537', '#5f5a4a', '#3d4650', '#6a5d3a'];

function shadow(ctx, x, y, rx, ry, a = 0.32) {
  ctx.fillStyle = `rgba(0,0,0,${a})`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
}

/** 병사 (탑다운). p: {x,y,dir,phase,walking,outfit,skin,helmet,slump,alpha,scale,lift,wobble,aim,flash} */
export function drawSoldier(ctx, p) {
  const sc = (p.scale ?? 1);
  const lift = (p.lift || 0) * 14;
  ctx.save();
  ctx.globalAlpha *= p.alpha ?? 1;
  shadow(ctx, p.x + 2 + lift * 0.5, p.y + 2.5 + lift * 0.5, 7 * sc, 5.4 * sc, 0.34 * (1 - Math.min(0.8, (p.lift || 0) * 0.4)));
  ctx.translate(p.x, p.y - lift);
  ctx.scale(sc * (1 + (p.lift || 0) * 0.3), sc * (1 + (p.lift || 0) * 0.3));
  ctx.rotate(p.dir + (p.wobble || 0));
  const slump = p.slump || 0;
  if (slump > 0) { ctx.rotate(slump * 1.4); ctx.translate(slump * 2.5, 0); }
  const swing = p.walking && !slump ? Math.sin(p.phase) * 2.6 : 0;
  if (p.walking && !slump) {
    ctx.fillStyle = '#2b2f33';
    ctx.beginPath();
    ctx.ellipse(-swing * 0.8, -2.3, 2.3, 1.5, 0, 0, TAU);
    ctx.ellipse(swing * 0.8, 2.3, 2.3, 1.5, 0, 0, TAU);
    ctx.fill();
  }
  // 배낭
  ctx.fillStyle = '#4a4434';
  ctx.beginPath();
  ctx.roundRect(-7, -3.8, 4, 7.6, 1.4);
  ctx.fill();
  // 몸통 (전술 조끼)
  const g = ctx.createLinearGradient(-3, -6, 3, 6);
  g.addColorStop(0, shade(p.outfit, 1.25));
  g.addColorStop(1, shade(p.outfit, 0.7));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, 3.9, 6.3, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(30,34,28,.55)';
  ctx.fillRect(-2.2, -4.6, 3.2, 9.2);
  // 팔 + 소총 (조준 자세)
  if (!slump) {
    ctx.fillStyle = '#1d2024';
    ctx.fillRect(2, 1.2, 10.5 + (p.aim ? 1.5 : 0), 1.7);
    ctx.fillRect(4.5, 0.6, 3, 3.2);
    ctx.fillStyle = p.skin;
    ctx.beginPath();
    ctx.arc(3.4 + swing * 0.2, 3.6, 1.6, 0, TAU);
    ctx.arc(7.5, 2.4, 1.5, 0, TAU);
    ctx.fill();
    if (p.flash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      const fg = ctx.createRadialGradient(14, 2, 0, 14, 2, 7);
      fg.addColorStop(0, `rgba(255,240,180,${p.flash})`);
      fg.addColorStop(1, 'rgba(255,150,40,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(14, 2, 7, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
  } else {
    ctx.fillStyle = p.skin;
    ctx.beginPath();
    ctx.arc(0, -6.2, 1.6, 0, TAU);
    ctx.arc(0, 6.2, 1.6, 0, TAU);
    ctx.fill();
  }
  // 헬멧
  const hg = ctx.createRadialGradient(-0.2, -1.2, 0.4, 0.6, 0, 3.6);
  hg.addColorStop(0, shade(p.helmet, 1.6));
  hg.addColorStop(1, shade(p.helmet, 0.8));
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.arc(0.6, 0, 3.4, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.45)';
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.restore();
}

export function randomLook(i, r) {
  return {
    outfit: SQUAD[i % SQUAD.length],
    skin: SKINS[Math.floor(r() * SKINS.length)],
    helmet: HELMETS[Math.floor(r() * HELMETS.length)],
  };
}

/** 패러포일 낙하산 + 병사. alt 1(높음)→0 */
export function drawChute(ctx, p, alt, color) {
  const sx = p.x + alt * 40;
  const sy = p.y + alt * 40;
  shadow(ctx, sx, sy, 10 + alt * 6, 6 + alt * 3, 0.16 + (1 - alt) * 0.14);
  const k = 1 + alt * 0.55;
  drawSoldier(ctx, { ...p, walking: false, scale: (p.scale ?? 1) * k, dir: Math.PI / 2 * 3 + Math.sin(p.phase) * 0.1 });
  ctx.save();
  ctx.translate(p.x, p.y - (8 + alt * 14) * (p.scale ?? 1));
  ctx.scale((p.scale ?? 1) * k, (p.scale ?? 1) * k);
  ctx.rotate(Math.sin(p.phase * 0.7) * 0.08);
  // 줄
  ctx.strokeStyle = 'rgba(30,30,30,.55)';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(-12, -1); ctx.lineTo(0, 8);
  ctx.moveTo(12, -1); ctx.lineTo(0, 8);
  ctx.moveTo(-5, -2); ctx.lineTo(0, 8);
  ctx.moveTo(5, -2); ctx.lineTo(0, 8);
  ctx.stroke();
  // 날개형 캐노피 (셀)
  ctx.beginPath();
  ctx.moveTo(-15, 0);
  ctx.quadraticCurveTo(0, -11, 15, 0);
  ctx.quadraticCurveTo(0, -4, -15, 0);
  ctx.closePath();
  const cg = ctx.createLinearGradient(0, -8, 0, 0);
  cg.addColorStop(0, shade(color, 1.3));
  cg.addColorStop(1, shade(color, 0.75));
  ctx.fillStyle = cg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.25)';
  ctx.lineWidth = 0.4;
  for (let i = -10; i <= 10; i += 5) {
    ctx.beginPath();
    ctx.moveTo(i, -4.5 - (1 - Math.abs(i) / 15) * 2.5);
    ctx.lineTo(i * 1.02, -1.6 - (1 - Math.abs(i) / 15) * 0.6);
    ctx.stroke();
  }
  ctx.restore();
}

/** 탈락 상자 */
export function drawDeathBox(ctx, m, t) {
  ctx.save();
  ctx.globalAlpha *= m.alpha ?? 1;
  ctx.translate(m.x, m.y);
  ctx.rotate(m.rot || 0);
  const s = m.scale ?? 1;
  ctx.scale(s, s);
  shadow(ctx, 1.5, 2, 5.5, 3.6, 0.3);
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(-4.5, -3.5, 9, 7);
  ctx.fillStyle = '#9b7444';
  ctx.fillRect(-4.5, -3.5, 9, 2.6);
  ctx.strokeStyle = '#3e2c16';
  ctx.lineWidth = 0.6;
  ctx.strokeRect(-4.5, -3.5, 9, 7);
  // 반짝이는 테두리
  const a = 0.35 + 0.25 * Math.sin(t * 3 + m.x);
  ctx.strokeStyle = `rgba(255,214,90,${a})`;
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-5.5, -4.5, 11, 9);
  ctx.restore();
}

/** 지프 */
export function drawJeep(ctx, x, y, dir, color = '#55613f', s = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(dir);
  ctx.scale(s, s);
  shadow(ctx, 2.5, 3, 15, 8.5, 0.35);
  ctx.fillStyle = '#16181a';
  for (const [wx, wy] of [[8, -7], [8, 7], [-8, -7], [-8, 7]]) {
    ctx.beginPath();
    ctx.roundRect(wx - 3.2, wy - 1.8, 6.4, 3.6, 1);
    ctx.fill();
  }
  const g = ctx.createLinearGradient(0, -7, 0, 7);
  g.addColorStop(0, shade(color, 1.35));
  g.addColorStop(0.5, color);
  g.addColorStop(1, shade(color, 0.7));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(-13, -6.5, 26, 13, 3);
  ctx.fill();
  ctx.fillStyle = shade(color, 0.6);
  ctx.fillRect(6, -6, 6, 12);
  ctx.fillStyle = '#9fd3e8';
  ctx.beginPath();
  ctx.roundRect(2, -5.4, 3.4, 10.8, 1);
  ctx.fill();
  ctx.fillStyle = shade(color, 0.85);
  ctx.fillRect(-11, -5, 11, 10);
  ctx.strokeStyle = 'rgba(0,0,0,.4)';
  ctx.lineWidth = 0.6;
  ctx.strokeRect(-11, -5, 11, 10);
  // 헤드라이트
  ctx.globalCompositeOperation = 'lighter';
  for (const yy of [-4, 4]) {
    const hg = ctx.createRadialGradient(13, yy, 0, 20, yy, 12);
    hg.addColorStop(0, 'rgba(255,250,200,.55)');
    hg.addColorStop(1, 'rgba(255,250,200,0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.moveTo(13, yy);
    ctx.lineTo(30, yy - 7);
    ctx.lineTo(30, yy + 7);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** 보급 상자. h>0 이면 낙하산 매달고 공중 */
export function drawCrate(ctx, x, y, h, t, scale = 1) {
  const k = 1 + h / 300;
  ctx.save();
  shadow(ctx, x + 2, y + 3, 8 * scale * (1 - Math.min(0.6, h / 500)), 5 * scale * (1 - Math.min(0.6, h / 500)), 0.35 * (1 - Math.min(0.8, h / 500)));
  ctx.translate(x - h * 0.1, y - h * 0.3);
  ctx.scale(k * scale, k * scale);
  if (h > 4) {
    ctx.save();
    ctx.rotate(Math.sin(t * 2) * 0.1);
    ctx.strokeStyle = 'rgba(40,40,40,.6)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(-6, -5); ctx.lineTo(-13, -20);
    ctx.moveTo(6, -5); ctx.lineTo(13, -20);
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? '#f2f2f2' : '#e0382d';
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.arc(0, -18, 16, Math.PI + (i / 6) * Math.PI, Math.PI + ((i + 1) / 6) * Math.PI);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.fillStyle = '#c0392b';
  ctx.beginPath();
  ctx.roundRect(-7, -6, 14, 12, 1.5);
  ctx.fill();
  ctx.fillStyle = '#e74c3c';
  ctx.fillRect(-7, -6, 14, 4);
  ctx.fillStyle = '#f5d142';
  ctx.fillRect(-1.2, -6, 2.4, 12);
  ctx.fillRect(-7, -1, 14, 2);
  ctx.strokeStyle = 'rgba(0,0,0,.4)';
  ctx.lineWidth = 0.7;
  ctx.strokeRect(-7, -6, 14, 12);
  ctx.restore();
}

/** 폭격기 (델타익 제트) */
export function drawJet(ctx, x, y, dir, alt = 1) {
  const body = (fill, detail) => {
    ctx.rotate(dir);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(26, 0);
    ctx.lineTo(4, -4);
    ctx.lineTo(-10, -26);
    ctx.lineTo(-16, -26);
    ctx.lineTo(-10, -4);
    ctx.lineTo(-20, -4);
    ctx.lineTo(-26, -12);
    ctx.lineTo(-29, -12);
    ctx.lineTo(-27, 0);
    ctx.lineTo(-29, 12);
    ctx.lineTo(-26, 12);
    ctx.lineTo(-20, 4);
    ctx.lineTo(-10, 4);
    ctx.lineTo(-16, 26);
    ctx.lineTo(-10, 26);
    ctx.lineTo(4, 4);
    ctx.closePath();
    ctx.fill();
    if (detail) {
      ctx.fillStyle = '#1d2a36';
      ctx.beginPath();
      ctx.ellipse(12, 0, 6, 1.8, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.25)';
      ctx.fillRect(-18, -1, 34, 0.8);
      ctx.globalCompositeOperation = 'lighter';
      const fg = ctx.createRadialGradient(-30, 0, 0, -30, 0, 9);
      fg.addColorStop(0, 'rgba(255,200,120,.9)');
      fg.addColorStop(1, 'rgba(255,90,20,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(-30, 0, 9, 0, TAU);
      ctx.fill();
    }
  };
  ctx.save();
  ctx.translate(x + alt * 70, y + alt * 70);
  ctx.globalAlpha *= 0.2;
  body('#000');
  ctx.restore();
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1.4, 1.4);
  body('#6f7a83', true);
  ctx.restore();
}

export function drawItem(ctx, emoji, x, y, size, h = 0, rot = 0, alpha = 1) {
  ctx.save();
  if (h > 0) {
    const f = 1 - Math.min(0.7, h / 400);
    shadow(ctx, x, y, size * 0.4 * f, size * 0.3 * f, 0.35 * f);
  }
  ctx.globalAlpha *= alpha;
  ctx.translate(x - h * 0.12, y - h * 0.3);
  ctx.rotate(rot);
  ctx.font = `${size * (1 + h / 260)}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, 0, 0);
  ctx.restore();
}
