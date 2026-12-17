// 배틀로얄 전장 지도 절차적 생성.
// 언덕(등고선) · 들판 · 강 · 도로망 · 마을(주택가/도심/군사기지/공업단지/농장) · 숲.
// 지도 모양은 연출용 시드 PRNG를 쓴다 (추첨과 무관).
import { mulberry32 } from '../island/terrain.js';

export const WORLD = 1000;
const RES = 1600;      // 지형 텍스처 해상도(px)
const BASE = 640;      // 노이즈 바탕 해상도
const G = 200;         // 점유 격자 (칸 = 5 월드 단위)
const CELL = WORLD / G;

export const FREE = 0;
export const WATER = 1;
export const BUILDING = 2;
export const ROAD = 3;
export const FIELD = 4;

const POI_NAMES = {
  city: ['야근 타워', '결재 시티', '월요일 도심', '회의실 빌딩가'],
  town: ['칼퇴 마을', '주말 빌라촌', '반차 마을', '낮잠 주택가'],
  military: ['탕비실 기지', '보안팀 기지', '감사실 요새'],
  industrial: ['월급 창고', '커피 공장', '복사기 공단'],
  farm: ['보너스 농장', '점심 목장', '연차 농원'],
};

function makeNoise(rand) {
  const N = 256;
  const g = new Float32Array(N * N);
  for (let i = 0; i < g.length; i++) g[i] = rand();
  return (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const x0 = xi & 255;
    const x1 = (xi + 1) & 255;
    const y0 = (yi & 255) * N;
    const y1 = ((yi + 1) & 255) * N;
    const a = g[y0 + x0];
    const b = g[y0 + x1];
    const c = g[y1 + x0];
    const d = g[y1 + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
function fbm(noise, x, y, oct) {
  let s = 0;
  let a = 0.5;
  let f = 1;
  let n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise(x * f, y * f); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const mix = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = clamp01(((px - ax) * dx + (py - ay) * dy) / l2);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}
function polyDist(px, py, pts) {
  let m = Infinity;
  for (let i = 1; i < pts.length; i++) m = Math.min(m, segDist(px, py, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y));
  return m;
}
/** 2차 베지어를 점 배열로 */
function quadPts(a, c, b, steps = 24) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push({ x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y });
  }
  return out;
}

const C = {
  grass1: [112, 140, 72],
  grass2: [88, 120, 58],
  grass3: [134, 152, 84],
  dry: [158, 150, 96],
  dirt: [142, 118, 82],
  rock: [120, 116, 104],
  rockHi: [168, 162, 148],
};

export function generateMap(seed) {
  const rand = mulberry32(seed);
  const nH = makeNoise(rand);
  const nB = makeNoise(rand);
  const nD = makeNoise(rand);
  const nF = makeNoise(rand);
  const ox = rand() * 100;
  const oy = rand() * 100;

  const grid = new Uint8Array(G * G);
  const cellAt = (x, y) => {
    const gx = Math.floor(x / CELL);
    const gy = Math.floor(y / CELL);
    if (gx < 0 || gy < 0 || gx >= G || gy >= G) return WATER;
    return grid[gy * G + gx];
  };
  const markCircle = (x, y, r, v, onlyFree = false) => {
    const g0x = Math.max(0, Math.floor((x - r) / CELL));
    const g1x = Math.min(G - 1, Math.floor((x + r) / CELL));
    const g0y = Math.max(0, Math.floor((y - r) / CELL));
    const g1y = Math.min(G - 1, Math.floor((y + r) / CELL));
    for (let gy = g0y; gy <= g1y; gy++) {
      for (let gx = g0x; gx <= g1x; gx++) {
        if (Math.hypot((gx + 0.5) * CELL - x, (gy + 0.5) * CELL - y) > r) continue;
        const i = gy * G + gx;
        if (onlyFree && grid[i] !== FREE) continue;
        grid[i] = v;
      }
    }
  };

  /* ----- 강: 한쪽 가장자리에서 반대편까지 구불구불 ----- */
  const vertical = rand() < 0.5;
  const river = [];
  {
    const a0 = 220 + rand() * 560;
    const a1 = 220 + rand() * 560;
    let x = vertical ? a0 : -40;
    let y = vertical ? -40 : a0;
    const tx = vertical ? a1 : WORLD + 40;
    const ty = vertical ? WORLD + 40 : a1;
    let ang = Math.atan2(ty - y, tx - x);
    for (let i = 0; i < 200; i++) {
      river.push({ x, y, w: 16 + fbm(nD, i * 0.07, 3.3, 2) * 18 });
      if (Math.hypot(tx - x, ty - y) < 20) break;
      const want = Math.atan2(ty - y, tx - x);
      ang += (rand() - 0.5) * 0.9;
      let da = want - ang;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      ang += da * 0.28;
      x += Math.cos(ang) * 16;
      y += Math.sin(ang) * 16;
    }
    river.push({ x: tx, y: ty, w: 22 });
  }
  const riverDist = (x, y) => polyDist(x, y, river);
  for (let gy = 0; gy < G; gy++) {
    for (let gx = 0; gx < G; gx++) {
      const x = (gx + 0.5) * CELL;
      const y = (gy + 0.5) * CELL;
      if (riverDist(x, y) < 13) grid[gy * G + gx] = WATER;
    }
  }
  // 호수 하나
  const lakes = [];
  for (let tries = 0; tries < 60 && !lakes.length; tries++) {
    const x = 120 + rand() * 760;
    const y = 120 + rand() * 760;
    if (riverDist(x, y) < 140) continue;
    const r = 28 + rand() * 22;
    lakes.push({ x, y, r, pts: Array.from({ length: 18 }, (_, k) => r * (0.75 + rand() * 0.35)) });
    markCircle(x, y, r * 0.92, WATER);
  }

  /* ----- 거점 배치 ----- */
  const types = ['city', 'town', 'military', 'industrial', 'farm', 'town', 'industrial', 'city'];
  const used = {};
  const pois = [];
  for (let tries = 0; tries < 3000 && pois.length < 8; tries++) {
    const x = 110 + rand() * 780;
    const y = 110 + rand() * 780;
    if (riverDist(x, y) < 75) continue;
    if (lakes.some((l) => Math.hypot(l.x - x, l.y - y) < l.r + 70)) continue;
    if (pois.some((p) => Math.hypot(p.x - x, p.y - y) < 215)) continue;
    const type = types[pois.length];
    const list = POI_NAMES[type];
    used[type] = (used[type] ?? Math.floor(rand() * list.length)) + 1;
    pois.push({ x, y, type, name: list[used[type] % list.length], ang: (rand() - 0.5) * 0.9 });
  }

  /* ----- 높이 (언덕) ----- */
  const hAt = (x, y) => {
    const nx = x / WORLD;
    const ny = y / WORLD;
    let h = fbm(nH, nx * 3 + ox, ny * 3 + oy, 5);
    // 거점과 강 주변은 평지로
    for (const p of pois) h -= Math.max(0, 1 - Math.hypot(p.x - x, p.y - y) / 150) * 0.25;
    return h;
  };

  /* ----- 바탕 텍스처 (노이즈 → 색, 음영, 등고선) ----- */
  const base = document.createElement('canvas');
  base.width = base.height = BASE;
  const bg = base.getContext('2d');
  const img = bg.createImageData(BASE, BASE);
  const H = new Float32Array(BASE * BASE);
  const k = WORLD / BASE;
  for (let y = 0; y < BASE; y++) for (let x = 0; x < BASE; x++) H[y * BASE + x] = hAt(x * k, y * k);
  const at = (x, y) => H[Math.min(BASE - 1, Math.max(0, y)) * BASE + Math.min(BASE - 1, Math.max(0, x))];
  for (let y = 0; y < BASE; y++) {
    for (let x = 0; x < BASE; x++) {
      const i = y * BASE + x;
      const h = H[i];
      const dx = at(x + 1, y) - at(x - 1, y);
      const dy = at(x, y + 1) - at(x, y - 1);
      const shade = Math.max(-1, Math.min(1, (-dx - dy) * 30));
      const wx = x * k;
      const wy = y * k;
      const b = fbm(nB, wx * 0.006 + oy, wy * 0.006 + ox, 4);
      const d = fbm(nD, wx * 0.02, wy * 0.02, 3);
      let col = mix(C.grass2, C.grass1, clamp01((b - 0.35) * 3));
      if (b > 0.6) col = mix(col, C.grass3, clamp01((b - 0.6) * 6));
      if (b < 0.38) col = mix(col, C.dry, clamp01((0.38 - b) * 6));
      if (d > 0.62) col = mix(col, C.dirt, clamp01((d - 0.62) * 5) * 0.8);
      if (h > 0.6) {
        col = mix(col, C.rock, clamp01((h - 0.6) * 9));
        if (h > 0.7) col = mix(col, C.rockHi, clamp01((h - 0.7) * 8));
      }
      // 등고선
      const q = Math.floor(h * 22);
      const edge = q !== Math.floor(at(x + 1, y) * 22) || q !== Math.floor(at(x, y + 1) * 22);
      const grain = (nD(x * 0.8, y * 0.8) - 0.5) * 0.09;
      const bright = 1 + shade * 0.3 + grain - (edge && h > 0.48 ? 0.1 : 0);
      img.data[i * 4] = col[0] * bright;
      img.data[i * 4 + 1] = col[1] * bright;
      img.data[i * 4 + 2] = col[2] * bright;
      img.data[i * 4 + 3] = 255;
    }
  }
  bg.putImageData(img, 0, 0);

  const terrain = document.createElement('canvas');
  terrain.width = terrain.height = RES;
  const tg = terrain.getContext('2d');
  tg.imageSmoothingEnabled = true;
  tg.drawImage(base, 0, 0, RES, RES);
  const s = RES / WORLD;
  tg.save();
  tg.scale(s, s);
  tg.lineCap = 'round';
  tg.lineJoin = 'round';

  /* ----- 강 / 호수 ----- */
  const riverPath = (g) => {
    g.beginPath();
    g.moveTo(river[0].x, river[0].y);
    for (let i = 1; i < river.length - 1; i++) {
      const mx = (river[i].x + river[i + 1].x) / 2;
      const my = (river[i].y + river[i + 1].y) / 2;
      g.quadraticCurveTo(river[i].x, river[i].y, mx, my);
    }
    g.lineTo(river[river.length - 1].x, river[river.length - 1].y);
  };
  const lakePath = (g, l, grow = 0) => {
    g.beginPath();
    l.pts.forEach((r, i) => {
      const a = (i / l.pts.length) * Math.PI * 2;
      const X = l.x + Math.cos(a) * (r + grow);
      const Y = l.y + Math.sin(a) * (r + grow);
      if (i === 0) g.moveTo(X, Y); else g.lineTo(X, Y);
    });
    g.closePath();
  };
  for (const [w, c] of [[40, 'rgba(196,178,128,.55)'], [33, 'rgba(176,160,112,.9)'], [27, '#2f6f86'], [19, '#2a6a83'], [10, '#3a87a0']]) {
    tg.strokeStyle = c;
    tg.lineWidth = w;
    riverPath(tg);
    tg.stroke();
  }
  for (const l of lakes) {
    tg.fillStyle = 'rgba(176,160,112,.9)';
    lakePath(tg, l, 6);
    tg.fill();
    tg.fillStyle = '#2a6a83';
    lakePath(tg, l, 0);
    tg.fill();
    tg.fillStyle = 'rgba(70,150,170,.6)';
    lakePath(tg, l, -9);
    tg.fill();
  }
  // 물 마스크 (물결 반짝임용)
  const mask = document.createElement('canvas');
  mask.width = mask.height = 500;
  const mg = mask.getContext('2d');
  mg.scale(500 / WORLD, 500 / WORLD);
  mg.strokeStyle = '#fff';
  mg.fillStyle = '#fff';
  mg.lineCap = 'round';
  mg.lineJoin = 'round';
  mg.lineWidth = 22;
  riverPath(mg);
  mg.stroke();
  for (const l of lakes) { lakePath(mg, l, -3); mg.fill(); }

  /* ----- 도로망: 거점 최소신장트리 + 지름길 ----- */
  const roads = [];
  const edges = [];
  {
    const inTree = [0];
    while (inTree.length < pois.length) {
      let best = null;
      for (const i of inTree) {
        for (let j = 0; j < pois.length; j++) {
          if (inTree.includes(j)) continue;
          const d = Math.hypot(pois[i].x - pois[j].x, pois[i].y - pois[j].y);
          if (!best || d < best.d) best = { i, j, d };
        }
      }
      inTree.push(best.j);
      edges.push([best.i, best.j, true]);
    }
    for (let e = 0; e < 3; e++) {
      const i = Math.floor(rand() * pois.length);
      const j = Math.floor(rand() * pois.length);
      if (i === j || edges.some(([a, b]) => (a === i && b === j) || (a === j && b === i))) continue;
      edges.push([i, j, false]);
    }
    // 지도 밖으로 나가는 도로 2개
    for (let e = 0; e < 2; e++) {
      const p = pois[Math.floor(rand() * pois.length)];
      const side = Math.floor(rand() * 4);
      const out = [{ x: p.x, y: -30 }, { x: WORLD + 30, y: p.y }, { x: p.x, y: WORLD + 30 }, { x: -30, y: p.y }][side];
      edges.push([p, out, true]);
    }
  }
  for (const [i, j, main] of edges) {
    const a = typeof i === 'number' ? pois[i] : i;
    const b = typeof j === 'number' ? pois[j] : j;
    const mx = (a.x + b.x) / 2 + (rand() - 0.5) * 140;
    const my = (a.y + b.y) / 2 + (rand() - 0.5) * 140;
    const pts = quadPts(a, { x: mx, y: my }, b, 30);
    roads.push({ pts, main, ctrl: { x: mx, y: my }, a, b });
  }
  // 다리 (강을 건너는 구간)
  const bridges = [];
  for (const r of roads) {
    for (let i = 1; i < r.pts.length; i++) {
      const p = r.pts[i];
      if (riverDist(p.x, p.y) < 14) {
        bridges.push({ x: p.x, y: p.y, ang: Math.atan2(p.y - r.pts[i - 1].y, p.x - r.pts[i - 1].x), main: r.main });
        i += 4;
      }
    }
  }
  for (const r of roads) for (const p of r.pts) markCircle(p.x, p.y, r.main ? 7 : 5, ROAD, true);

  const strokeRoad = (pts, w, c, dash) => {
    tg.strokeStyle = c;
    tg.lineWidth = w;
    tg.setLineDash(dash || []);
    tg.beginPath();
    pts.forEach((p, i) => (i ? tg.lineTo(p.x, p.y) : tg.moveTo(p.x, p.y)));
    tg.stroke();
    tg.setLineDash([]);
  };
  for (const r of roads) strokeRoad(r.pts, r.main ? 15 : 10, r.main ? 'rgba(40,40,36,.35)' : 'rgba(90,70,40,.3)');
  // 다리 난간 + 상판
  for (const b of bridges) {
    tg.save();
    tg.translate(b.x, b.y);
    tg.rotate(b.ang);
    tg.fillStyle = 'rgba(0,0,0,.35)';
    tg.fillRect(-22 + 3, -9 + 4, 44, 18);
    tg.fillStyle = '#8d8a82';
    tg.fillRect(-22, -9, 44, 18);
    tg.fillStyle = '#c9c5ba';
    tg.fillRect(-22, -9, 44, 2.2);
    tg.fillRect(-22, 6.8, 44, 2.2);
    tg.restore();
  }
  for (const r of roads) {
    if (r.main) {
      strokeRoad(r.pts, 11.5, '#5d6066');
      strokeRoad(r.pts, 10, '#45484e');
      strokeRoad(r.pts, 0.9, 'rgba(236,200,80,.85)', [7, 7]);
    } else {
      strokeRoad(r.pts, 7, '#9a7f56');
      strokeRoad(r.pts, 4.5, '#ae9466');
    }
  }

  /* ----- 거점별 건물 ----- */
  const buildings = [];
  const fields = [];
  const props = []; // 컨테이너·사일로·헬기장 등
  const rot = (p, x, y) => ({ x: p.x + x * Math.cos(p.ang) - y * Math.sin(p.ang), y: p.y + x * Math.sin(p.ang) + y * Math.cos(p.ang) });
  const free = (x, y, r) => {
    for (let a = 0; a < 8; a++) {
      const c = cellAt(x + Math.cos(a * 0.785) * r, y + Math.sin(a * 0.785) * r);
      if (c === WATER || c === ROAD || c === BUILDING) return false;
    }
    const c = cellAt(x, y);
    return c !== WATER && c !== ROAD && c !== BUILDING;
  };
  const addB = (p, lx, ly, w, h, style, extra = {}) => {
    const c = rot(p, lx, ly);
    const r = Math.max(w, h) * 0.55;
    if (!free(c.x, c.y, r)) return false;
    const b = { x: c.x, y: c.y, w, h, ang: p.ang + (extra.angJ || 0), style, tone: 0.88 + rand() * 0.24, ...extra };
    buildings.push(b);
    markCircle(c.x, c.y, Math.min(w, h) * 0.5 + 2, BUILDING);
    return true;
  };

  for (const p of pois) {
    // 광장/공터
    tg.save();
    tg.translate(p.x, p.y);
    tg.rotate(p.ang);
    if (p.type === 'military') {
      tg.fillStyle = 'rgba(150,140,110,.55)';
      tg.fillRect(-92, -78, 184, 156);
    } else if (p.type === 'industrial') {
      tg.fillStyle = 'rgba(120,118,110,.6)';
      tg.fillRect(-90, -70, 180, 140);
    } else if (p.type === 'city') {
      tg.fillStyle = 'rgba(110,110,108,.65)';
      tg.fillRect(-95, -85, 190, 170);
      // 도심 격자 도로
      tg.strokeStyle = '#4a4c52';
      tg.lineWidth = 7;
      for (const v of [-30, 30]) {
        tg.beginPath(); tg.moveTo(v, -85); tg.lineTo(v, 85); tg.stroke();
        tg.beginPath(); tg.moveTo(-95, v); tg.lineTo(95, v); tg.stroke();
      }
      tg.strokeStyle = 'rgba(255,255,255,.5)';
      tg.lineWidth = 0.6;
      tg.setLineDash([4, 4]);
      for (const v of [-30, 30]) {
        tg.beginPath(); tg.moveTo(v, -85); tg.lineTo(v, 85); tg.stroke();
        tg.beginPath(); tg.moveTo(-95, v); tg.lineTo(95, v); tg.stroke();
      }
      tg.setLineDash([]);
    }
    tg.restore();
    if (p.type === 'city') {
      for (const v of [-30, 30]) {
        for (let u = -85; u <= 85; u += 5) {
          const a1 = rot(p, v, u);
          const a2 = rot(p, u, v);
          markCircle(a1.x, a1.y, 3.5, ROAD, true);
          markCircle(a2.x, a2.y, 3.5, ROAD, true);
        }
      }
      for (const cx of [-62, 0, 62]) {
        for (const cy of [-60, 0, 60]) {
          if (rand() < 0.12) continue;
          const w = 30 + rand() * 18;
          const h = 30 + rand() * 18;
          addB(p, cx + (rand() - 0.5) * 6, cy + (rand() - 0.5) * 6, w, h, 'flat', { floors: 2 + Math.floor(rand() * 5) });
        }
      }
    } else if (p.type === 'town') {
      for (let i = 0; i < 30; i++) {
        const a = rand() * Math.PI * 2;
        const r = 14 + rand() * 82;
        const w = 16 + rand() * 8;
        addB(p, Math.cos(a) * r, Math.sin(a) * r * 0.85, w, w * (0.7 + rand() * 0.25), 'house', { angJ: Math.round(rand() * 2) * (Math.PI / 2) + (rand() - 0.5) * 0.2, roof: Math.floor(rand() * 5) });
      }
    } else if (p.type === 'military') {
      // 담장
      tg.save();
      tg.translate(p.x, p.y);
      tg.rotate(p.ang);
      tg.strokeStyle = 'rgba(0,0,0,.35)';
      tg.lineWidth = 3.4;
      tg.strokeRect(-90 + 1.5, -76 + 1.5, 180, 152);
      tg.strokeStyle = '#d9d4c4';
      tg.lineWidth = 2.2;
      tg.strokeRect(-90, -76, 180, 152);
      // 헬기장
      tg.fillStyle = '#56585b';
      tg.beginPath(); tg.arc(55, 42, 20, 0, Math.PI * 2); tg.fill();
      tg.strokeStyle = '#f0f0f0';
      tg.lineWidth = 1.6;
      tg.beginPath(); tg.arc(55, 42, 16, 0, Math.PI * 2); tg.stroke();
      tg.fillStyle = '#f0f0f0';
      tg.font = '900 18px Bahnschrift, Arial, sans-serif';
      tg.textAlign = 'center';
      tg.textBaseline = 'middle';
      tg.fillText('H', 55, 43);
      tg.restore();
      markCircle(rot(p, 55, 42).x, rot(p, 55, 42).y, 20, BUILDING);
      addB(p, -45, -40, 70, 34, 'hangar');
      addB(p, 40, -40, 56, 30, 'hangar');
      for (let i = 0; i < 3; i++) addB(p, -60 + i * 26, 20, 18, 44, 'barracks');
      for (const [x, y] of [[-84, -70], [84, -70], [-84, 70], [84, 70]]) addB(p, x, y, 9, 9, 'tower');
    } else if (p.type === 'industrial') {
      addB(p, -40, -30, 76, 46, 'warehouse');
      addB(p, 45, -30, 50, 50, 'warehouse');
      addB(p, -35, 38, 60, 34, 'warehouse');
      // 컨테이너 더미
      const cols = ['#c0392b', '#2e86de', '#27ae60', '#e67e22', '#8e44ad', '#16a085', '#d4ac0d'];
      for (let i = 0; i < 14; i++) {
        const lx = 25 + (i % 4) * 16;
        const ly = 25 + Math.floor(i / 4) * 9;
        const c = rot(p, lx, ly);
        if (!free(c.x, c.y, 4)) continue;
        props.push({ kind: 'container', x: c.x, y: c.y, ang: p.ang, color: cols[Math.floor(rand() * cols.length)] });
        markCircle(c.x, c.y, 5, BUILDING);
      }
    } else if (p.type === 'farm') {
      addB(p, 0, 0, 34, 24, 'barn');
      for (let i = 0; i < 3; i++) {
        const c = rot(p, 30 + i * 13, -22);
        props.push({ kind: 'silo', x: c.x, y: c.y, r: 6 });
        markCircle(c.x, c.y, 7, BUILDING);
      }
      addB(p, -40, 26, 18, 14, 'house', { roof: 0 });
    }
    // 마을 둘레 밭
    const nf = p.type === 'farm' ? 6 : p.type === 'town' ? 2 : 0;
    for (let i = 0; i < nf; i++) {
      const a = rand() * Math.PI * 2;
      const r = p.type === 'farm' ? 60 + rand() * 50 : 110 + rand() * 30;
      const fx = p.x + Math.cos(a) * r;
      const fy = p.y + Math.sin(a) * r;
      const w = 50 + rand() * 40;
      const h = 34 + rand() * 30;
      if (!free(fx, fy, Math.max(w, h) * 0.45)) continue;
      fields.push({ x: fx, y: fy, w, h, ang: p.ang + (rand() - 0.5) * 0.4, kind: Math.floor(rand() * 3) });
    }
  }

  // 밭 그리기
  const FIELD_COLS = [['#b8a356', '#a58f45'], ['#7fa04a', '#6a8b3c'], ['#a47b4c', '#8e6a40']];
  for (const f of fields) {
    tg.save();
    tg.translate(f.x, f.y);
    tg.rotate(f.ang);
    const [c1, c2] = FIELD_COLS[f.kind];
    tg.fillStyle = c1;
    tg.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
    tg.fillStyle = c2;
    for (let x = -f.w / 2; x < f.w / 2; x += 4) tg.fillRect(x, -f.h / 2, 1.6, f.h);
    tg.strokeStyle = 'rgba(70,55,30,.45)';
    tg.lineWidth = 1;
    tg.strokeRect(-f.w / 2, -f.h / 2, f.w, f.h);
    tg.restore();
  }

  /* ----- 숲 ----- */
  const trees = [];
  for (let i = 0; i < 14000; i++) {
    const x = rand() * WORLD;
    const y = rand() * WORLD;
    const c = cellAt(x, y);
    if (c !== FREE) continue;
    if (pois.some((p) => Math.hypot(p.x - x, p.y - y) < 105)) continue;
    if (fields.some((f) => Math.hypot(f.x - x, f.y - y) < Math.max(f.w, f.h) * 0.62)) continue;
    const f = fbm(nF, x * 0.007 + ox, y * 0.007 + oy, 4);
    const h = hAt(x, y);
    const p = h > 0.68 ? 0.02 : f > 0.56 ? 0.6 : f > 0.5 ? 0.1 : 0.008;
    if (rand() < p) trees.push({ x, y, r: 4.5 + rand() * 5.5, pine: h > 0.55 || rand() < 0.3, tone: 0.82 + rand() * 0.32 });
  }
  trees.sort((a, b) => a.y - b.y);
  for (const t of trees) markCircle(t.x, t.y, 1, FIELD, true); // 숲 표시 (걷기 가능)

  /* ----- 그림자 → 건물 → 나무 ----- */
  const SH = { x: 4, y: 5 };
  for (const t of trees) {
    tg.fillStyle = 'rgba(10,25,10,.3)';
    tg.beginPath();
    tg.ellipse(t.x + t.r * 0.5, t.y + t.r * 0.55, t.r, t.r * 0.85, 0, 0, Math.PI * 2);
    tg.fill();
  }
  for (const b of buildings) {
    const fl = b.floors ? b.floors * 1.6 : b.style === 'tower' ? 6 : 1;
    tg.save();
    tg.translate(b.x + SH.x * fl * 0.6, b.y + SH.y * fl * 0.6);
    tg.rotate(b.ang);
    tg.fillStyle = 'rgba(0,0,0,.33)';
    tg.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
    tg.restore();
  }
  for (const p of props) {
    tg.fillStyle = 'rgba(0,0,0,.3)';
    if (p.kind === 'silo') { tg.beginPath(); tg.arc(p.x + 5, p.y + 6, p.r, 0, Math.PI * 2); tg.fill(); }
  }

  const ROOFS = [['#b5452f', '#8d3221'], ['#5e6f86', '#46546a'], ['#6d5a47', '#54443a'], ['#3f7d6e', '#2f6155'], ['#c08a3e', '#9a6c2c']];
  for (const b of buildings) {
    tg.save();
    tg.translate(b.x, b.y);
    tg.rotate(b.ang);
    const w = b.w;
    const h = b.h;
    const tn = b.tone;
    const shade = (r, g, bl) => `rgb(${r * tn | 0},${g * tn | 0},${bl * tn | 0})`;
    if (b.style === 'house') {
      const [c1, c2] = ROOFS[b.roof ?? 0];
      tg.fillStyle = c1;
      tg.fillRect(-w / 2, -h / 2, w, h / 2);
      tg.fillStyle = c2;
      tg.fillRect(-w / 2, 0, w, h / 2);
      tg.strokeStyle = 'rgba(0,0,0,.25)';
      tg.lineWidth = 0.5;
      for (let x = -w / 2 + 2; x < w / 2; x += 2.4) { tg.beginPath(); tg.moveTo(x, -h / 2); tg.lineTo(x, h / 2); tg.stroke(); }
      tg.strokeStyle = 'rgba(255,235,210,.55)';
      tg.lineWidth = 1;
      tg.beginPath(); tg.moveTo(-w / 2, 0); tg.lineTo(w / 2, 0); tg.stroke();
      tg.fillStyle = 'rgba(60,50,45,.9)';
      tg.fillRect(w * 0.2, -h * 0.38, 3, 3);
    } else if (b.style === 'flat') {
      tg.fillStyle = shade(150, 150, 146);
      tg.fillRect(-w / 2, -h / 2, w, h);
      tg.fillStyle = shade(118, 118, 116);
      tg.fillRect(-w / 2 + 2.5, -h / 2 + 2.5, w - 5, h - 5);
      tg.strokeStyle = shade(190, 190, 186);
      tg.lineWidth = 1;
      tg.strokeRect(-w / 2 + 0.5, -h / 2 + 0.5, w - 1, h - 1);
      // 옥상 실외기, 물탱크
      tg.fillStyle = shade(170, 172, 170);
      for (let i = 0; i < 3; i++) tg.fillRect(-w / 2 + 6 + i * 6, h / 2 - 10, 4.5, 4.5);
      tg.fillStyle = shade(90, 120, 150);
      tg.beginPath(); tg.arc(w / 2 - 8, -h / 2 + 8, 3.6, 0, Math.PI * 2); tg.fill();
      tg.fillStyle = 'rgba(40,40,40,.6)';
      tg.fillRect(-4, -4, 8, 8);
    } else if (b.style === 'hangar') {
      const g = tg.createLinearGradient(0, -h / 2, 0, h / 2);
      g.addColorStop(0, shade(120, 128, 100));
      g.addColorStop(0.5, shade(160, 168, 136));
      g.addColorStop(1, shade(90, 98, 76));
      tg.fillStyle = g;
      tg.fillRect(-w / 2, -h / 2, w, h);
      tg.strokeStyle = 'rgba(0,0,0,.22)';
      tg.lineWidth = 0.7;
      for (let x = -w / 2 + 4; x < w / 2; x += 4) { tg.beginPath(); tg.moveTo(x, -h / 2); tg.lineTo(x, h / 2); tg.stroke(); }
    } else if (b.style === 'barracks') {
      tg.fillStyle = shade(98, 110, 84);
      tg.fillRect(-w / 2, -h / 2, w, h);
      tg.fillStyle = shade(124, 136, 106);
      tg.fillRect(-w / 2, -h / 2, w / 2, h);
    } else if (b.style === 'tower') {
      tg.fillStyle = shade(120, 96, 70);
      tg.fillRect(-w / 2, -h / 2, w, h);
      tg.strokeStyle = shade(70, 54, 40);
      tg.lineWidth = 1;
      tg.strokeRect(-w / 2, -h / 2, w, h);
      tg.beginPath(); tg.moveTo(-w / 2, -h / 2); tg.lineTo(w / 2, h / 2); tg.moveTo(w / 2, -h / 2); tg.lineTo(-w / 2, h / 2); tg.stroke();
    } else if (b.style === 'warehouse') {
      tg.fillStyle = shade(150, 156, 162);
      tg.fillRect(-w / 2, -h / 2, w, h);
      tg.strokeStyle = 'rgba(0,0,0,.16)';
      tg.lineWidth = 0.8;
      for (let y = -h / 2 + 3; y < h / 2; y += 3) { tg.beginPath(); tg.moveTo(-w / 2, y); tg.lineTo(w / 2, y); tg.stroke(); }
      tg.fillStyle = 'rgba(180,220,255,.4)';
      for (let x = -w / 2 + 8; x < w / 2 - 6; x += 14) tg.fillRect(x, -h / 2 + 4, 6, h - 8);
    } else if (b.style === 'barn') {
      tg.fillStyle = '#9b3b2c';
      tg.fillRect(-w / 2, -h / 2, w, h / 2);
      tg.fillStyle = '#7e2d21';
      tg.fillRect(-w / 2, 0, w, h / 2);
      tg.strokeStyle = 'rgba(255,255,255,.6)';
      tg.lineWidth = 1;
      tg.strokeRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
    }
    tg.restore();
  }
  for (const p of props) {
    if (p.kind === 'container') {
      tg.save();
      tg.translate(p.x, p.y);
      tg.rotate(p.ang);
      tg.fillStyle = 'rgba(0,0,0,.3)';
      tg.fillRect(-7 + 2, -3.5 + 2.5, 14, 7);
      tg.fillStyle = p.color;
      tg.fillRect(-7, -3.5, 14, 7);
      tg.strokeStyle = 'rgba(0,0,0,.3)';
      tg.lineWidth = 0.4;
      for (let x = -6; x < 7; x += 1.6) { tg.beginPath(); tg.moveTo(x, -3.5); tg.lineTo(x, 3.5); tg.stroke(); }
      tg.restore();
    } else if (p.kind === 'silo') {
      const g = tg.createRadialGradient(p.x - 2, p.y - 2, 1, p.x, p.y, p.r);
      g.addColorStop(0, '#e6e6e2');
      g.addColorStop(1, '#8f908c');
      tg.fillStyle = g;
      tg.beginPath(); tg.arc(p.x, p.y, p.r, 0, Math.PI * 2); tg.fill();
    }
  }
  for (const t of trees) {
    const tn = t.tone;
    if (t.pine) {
      const g = tg.createRadialGradient(t.x - t.r * 0.3, t.y - t.r * 0.3, 0.5, t.x, t.y, t.r);
      g.addColorStop(0, `rgb(${84 * tn | 0},${130 * tn | 0},${70 * tn | 0})`);
      g.addColorStop(1, `rgb(${28 * tn | 0},${62 * tn | 0},${36 * tn | 0})`);
      tg.fillStyle = g;
      tg.beginPath();
      for (let kk = 0; kk <= 16; kk++) {
        const a = (kk / 16) * Math.PI * 2;
        const rr = t.r * (kk % 2 ? 0.62 : 1);
        const X = t.x + Math.cos(a) * rr;
        const Y = t.y + Math.sin(a) * rr;
        if (kk === 0) tg.moveTo(X, Y); else tg.lineTo(X, Y);
      }
      tg.fill();
    } else {
      const g = tg.createRadialGradient(t.x - t.r * 0.35, t.y - t.r * 0.35, t.r * 0.1, t.x, t.y, t.r);
      g.addColorStop(0, `rgb(${128 * tn | 0},${168 * tn | 0},${80 * tn | 0})`);
      g.addColorStop(0.6, `rgb(${62 * tn | 0},${112 * tn | 0},${46 * tn | 0})`);
      g.addColorStop(1, `rgb(${34 * tn | 0},${70 * tn | 0},${30 * tn | 0})`);
      tg.fillStyle = g;
      tg.beginPath();
      for (let kk = 0; kk <= 14; kk++) {
        const a = (kk / 14) * Math.PI * 2;
        const rr = t.r * (kk % 2 ? 0.86 : 1);
        const X = t.x + Math.cos(a) * rr;
        const Y = t.y + Math.sin(a) * rr;
        if (kk === 0) tg.moveTo(X, Y); else tg.lineTo(X, Y);
      }
      tg.fill();
    }
  }
  tg.restore();

  // 군사 지도 느낌의 격자
  tg.strokeStyle = 'rgba(255,255,255,.07)';
  tg.lineWidth = 1;
  for (let i = 1; i < 8; i++) {
    const v = (i / 8) * RES;
    tg.beginPath(); tg.moveTo(v, 0); tg.lineTo(v, RES); tg.stroke();
    tg.beginPath(); tg.moveTo(0, v); tg.lineTo(RES, v); tg.stroke();
  }

  /* ----- 미니맵 ----- */
  const mini = document.createElement('canvas');
  mini.width = mini.height = 220;
  const mn = mini.getContext('2d');
  mn.drawImage(terrain, 0, 0, 220, 220);
  mn.fillStyle = 'rgba(10,20,30,.18)';
  mn.fillRect(0, 0, 220, 220);

  /* ----- 걸을 수 있는 지점 ----- */
  const walk = [];
  for (let i = 0; i < 30000 && walk.length < 3000; i++) {
    const x = 20 + rand() * (WORLD - 40);
    const y = 20 + rand() * (WORLD - 40);
    const c = cellAt(x, y);
    if (c === WATER || c === BUILDING) continue;
    if (hAt(x, y) > 0.74) continue;
    walk.push({ x, y });
  }
  const isWalkable = (x, y) => {
    const c = cellAt(x, y);
    return c !== WATER && c !== BUILDING && x > 10 && y > 10 && x < WORLD - 10 && y < WORLD - 10;
  };
  /** 가장 가까운 물가 (강물 속 지점, 강가 지점) */
  const nearestWater = (x, y) => {
    let best = null;
    for (let i = 0; i < river.length; i++) {
      const d = Math.hypot(river[i].x - x, river[i].y - y);
      if (!best || d < best.d) best = { d, i };
    }
    for (const l of lakes) {
      const d = Math.hypot(l.x - x, l.y - y) - l.r * 0.6;
      if (d < best.d) best = { d, lake: l };
    }
    if (best.lake) {
      const l = best.lake;
      const a = Math.atan2(y - l.y, x - l.x);
      return { water: { x: l.x + Math.cos(a) * l.r * 0.5, y: l.y + Math.sin(a) * l.r * 0.5 }, bank: { x: l.x + Math.cos(a) * (l.r + 10), y: l.y + Math.sin(a) * (l.r + 10) }, d: best.d };
    }
    const r = river[best.i];
    const a = Math.atan2(y - r.y, x - r.x);
    return { water: { x: r.x, y: r.y }, bank: { x: r.x + Math.cos(a) * 20, y: r.y + Math.sin(a) * 20 }, d: best.d };
  };

  return { terrain, mask, mini, pois, roads, walk, isWalkable, nearestWater, cellAt };
}
