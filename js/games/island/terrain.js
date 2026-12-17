// 섬 지도 절차적 생성: 높이맵(fbm 노이즈) → 색/음영 → 나무·야자수·바위·오두막·오솔길.
// 결과는 정적 캔버스로 만들어 두고 매 프레임 그대로 그린다.
// 지도 모양은 연출용이므로 시드 PRNG(mulberry32)를 쓴다. 추첨에는 쓰지 않는다.

export const WORLD = 1000; // 월드 좌표 크기 (0..WORLD)
const RES = 900;           // 지형 텍스처 해상도(px)

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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

function fbm(noise, x, y, octaves) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x * freq, y * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const mix = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];

const C = {
  deep: [8, 52, 84],
  mid: [16, 104, 140],
  shallow: [44, 170, 184],
  reef: [102, 214, 206],
  wetSand: [196, 172, 116],
  sand: [236, 214, 160],
  grassLight: [138, 176, 78],
  grass: [92, 142, 58],
  grassDark: [62, 112, 46],
  forest: [42, 88, 40],
  rock: [128, 122, 110],
  rockLight: [176, 170, 158],
};

export function generateMap(seed) {
  const rand = mulberry32(seed);
  const nShape = makeNoise(rand);
  const nDetail = makeNoise(rand);
  const nForest = makeNoise(rand);
  const offX = rand() * 100;
  const offY = rand() * 100;

  const h = new Float32Array(RES * RES);
  const forest = new Float32Array(RES * RES);

  for (let y = 0; y < RES; y++) {
    for (let x = 0; x < RES; x++) {
      const nx = (x / RES) * 2 - 1;
      const ny = (y / RES) * 2 - 1;
      const d = Math.hypot(nx, ny);
      const e = fbm(nShape, nx * 2.1 + offX, ny * 2.1 + offY, 5);
      let v = (e - 0.5) * 0.75 + (1 - (d / 0.78) ** 2) * 0.48;
      v += (fbm(nDetail, nx * 9 + offX, ny * 9 + offY, 3) - 0.5) * 0.06;
      if (d > 0.86) v -= (d - 0.86) * 4;
      h[y * RES + x] = v;
      forest[y * RES + x] = fbm(nForest, nx * 4 + offY, ny * 4 + offX, 4);
    }
  }

  const at = (x, y) => h[Math.min(RES - 1, Math.max(0, y)) * RES + Math.min(RES - 1, Math.max(0, x))];

  /* ----- 색 + 음영 ----- */
  const terrain = document.createElement('canvas');
  terrain.width = terrain.height = RES;
  const tg = terrain.getContext('2d');
  const img = tg.createImageData(RES, RES);
  const px = img.data;

  const mask = document.createElement('canvas'); // 물 마스크 (반짝임용)
  mask.width = mask.height = RES / 2;
  const mg = mask.getContext('2d');
  const mImg = mg.createImageData(RES / 2, RES / 2);

  const foam = document.createElement('canvas'); // 해안 거품
  foam.width = foam.height = RES / 2;
  const fg = foam.getContext('2d');
  const fImg = fg.createImageData(RES / 2, RES / 2);

  for (let y = 0; y < RES; y++) {
    for (let x = 0; x < RES; x++) {
      const i = y * RES + x;
      const v = h[i];
      // 북서쪽 광원 기준 음영
      const dx = at(x + 1, y) - at(x - 1, y);
      const dy = at(x, y + 1) - at(x, y - 1);
      const shade = Math.max(-1, Math.min(1, (-dx - dy) * 38));
      const grain = (nDetail(x * 0.9, y * 0.9) - 0.5) * 0.08;
      let col;
      if (v < 0) {
        const t = clamp01(-v / 0.32);
        col = t < 0.15 ? mix(C.reef, C.shallow, t / 0.15)
          : t < 0.45 ? mix(C.shallow, C.mid, (t - 0.15) / 0.3)
            : mix(C.mid, C.deep, (t - 0.45) / 0.55);
        const bright = 1 + shade * 0.05 + grain * 0.4;
        col = col.map((c) => c * bright);
      } else {
        if (v < 0.012) col = mix(C.wetSand, C.sand, v / 0.012);
        else if (v < 0.05) col = C.sand;
        else if (v < 0.07) col = mix(C.sand, C.grassLight, (v - 0.05) / 0.02);
        else if (v < 0.4) {
          col = mix(C.grassLight, C.grassDark, clamp01((v - 0.07) / 0.33));
          const f = forest[i];
          if (f > 0.5) col = mix(col, C.forest, clamp01((f - 0.5) * 5));
        } else {
          col = mix(C.grassDark, C.rock, clamp01((v - 0.4) / 0.06));
          if (v > 0.5) col = mix(C.rock, C.rockLight, clamp01((v - 0.5) / 0.12));
        }
        const bright = 1 + shade * 0.32 + grain;
        col = col.map((c) => c * bright);
      }
      px[i * 4] = col[0];
      px[i * 4 + 1] = col[1];
      px[i * 4 + 2] = col[2];
      px[i * 4 + 3] = 255;

      if ((x & 1) === 0 && (y & 1) === 0) {
        const j = ((y >> 1) * (RES / 2) + (x >> 1)) * 4;
        const edge = Math.min(1, Math.min(x, RES - x, y, RES - y) / 70);
        mImg.data[j + 3] = v < 0 ? Math.min(255, (-v / 0.05) * 255) * edge : 0;
        mImg.data[j] = mImg.data[j + 1] = mImg.data[j + 2] = 255;
        const fa = v < 0 && v > -0.03 ? (1 - -v / 0.03) * 230 : v >= 0 && v < 0.004 ? 140 : 0;
        fImg.data[j] = fImg.data[j + 1] = fImg.data[j + 2] = 255;
        fImg.data[j + 3] = fa;
      }
    }
  }
  tg.putImageData(img, 0, 0);
  mg.putImageData(mImg, 0, 0);
  fg.putImageData(fImg, 0, 0);

  const s = RES / WORLD; // 월드 → 텍스처 px
  const heightAt = (wx, wy) => at(Math.round(wx * s), Math.round(wy * s));
  const forestAt = (wx, wy) => forest[Math.min(RES - 1, Math.max(0, Math.round(wy * s))) * RES + Math.min(RES - 1, Math.max(0, Math.round(wx * s)))];

  /* ----- 오두막 + 오솔길 ----- */
  const huts = [];
  for (let tries = 0; tries < 4000 && huts.length < 6; tries++) {
    const wx = 150 + rand() * 700;
    const wy = 150 + rand() * 700;
    const v = heightAt(wx, wy);
    if (v < 0.1 || v > 0.34) continue;
    if (huts.some((o) => Math.hypot(o.x - wx, o.y - wy) < 150)) continue;
    huts.push({ x: wx, y: wy, rot: rand() * Math.PI, w: 16 + rand() * 8, h: 11 + rand() * 5 });
  }
  tg.save();
  tg.scale(s, s);
  tg.lineCap = 'round';
  for (let i = 1; i < huts.length; i++) {
    const a = huts[i - 1];
    const b = huts[i];
    const mx = (a.x + b.x) / 2 + (rand() - 0.5) * 120;
    const my = (a.y + b.y) / 2 + (rand() - 0.5) * 120;
    for (const [w, c] of [[6, 'rgba(110,86,50,.35)'], [3.2, 'rgba(176,146,98,.75)']]) {
      tg.strokeStyle = c;
      tg.lineWidth = w;
      tg.beginPath();
      tg.moveTo(a.x, a.y);
      tg.quadraticCurveTo(mx, my, b.x, b.y);
      tg.stroke();
    }
  }

  /* ----- 나무 / 야자수 / 바위 ----- */
  const trees = [];
  for (let i = 0; i < 9000; i++) {
    const wx = rand() * WORLD;
    const wy = rand() * WORLD;
    const v = heightAt(wx, wy);
    if (v < 0.004) continue;
    if (huts.some((o) => Math.hypot(o.x - wx, o.y - wy) < 26)) continue;
    const f = forestAt(wx, wy);
    if (v < 0.045) {
      if (rand() < 0.05) trees.push({ type: 'palm', x: wx, y: wy, r: 7 + rand() * 4, a: rand() * 6.28 });
    } else if (v < 0.4) {
      const p = f > 0.52 ? 0.75 : f > 0.45 ? 0.12 : 0.012;
      if (rand() < p) trees.push({ type: 'tree', x: wx, y: wy, r: 5 + rand() * 6 });
    } else if (rand() < 0.05) {
      trees.push({ type: 'rock', x: wx, y: wy, r: 3 + rand() * 6, a: rand() * 6.28 });
    }
  }
  trees.sort((a, b) => a.y - b.y);

  // 그림자 먼저
  for (const t of trees) {
    tg.fillStyle = t.type === 'rock' ? 'rgba(0,0,0,.25)' : 'rgba(10,30,10,.32)';
    tg.beginPath();
    tg.ellipse(t.x + t.r * 0.45, t.y + t.r * 0.45, t.r * 1.05, t.r * 0.9, 0, 0, Math.PI * 2);
    tg.fill();
  }
  for (const t of trees) {
    if (t.type === 'tree') {
      const g = tg.createRadialGradient(t.x - t.r * 0.35, t.y - t.r * 0.35, t.r * 0.1, t.x, t.y, t.r);
      const tone = 0.85 + rand() * 0.3;
      g.addColorStop(0, `rgb(${110 * tone},${160 * tone},${70 * tone})`);
      g.addColorStop(0.6, `rgb(${52 * tone},${108 * tone},${40 * tone})`);
      g.addColorStop(1, `rgb(${28 * tone},${66 * tone},${26 * tone})`);
      tg.fillStyle = g;
      tg.beginPath();
      // 울퉁불퉁한 수관
      const lobes = 7;
      for (let k = 0; k <= lobes * 2; k++) {
        const ang = (k / (lobes * 2)) * Math.PI * 2;
        const rr = t.r * (k % 2 ? 0.86 : 1);
        const X = t.x + Math.cos(ang) * rr;
        const Y = t.y + Math.sin(ang) * rr;
        if (k === 0) tg.moveTo(X, Y); else tg.lineTo(X, Y);
      }
      tg.fill();
    } else if (t.type === 'palm') {
      tg.save();
      tg.translate(t.x, t.y);
      tg.rotate(t.a);
      for (let k = 0; k < 7; k++) {
        tg.rotate((Math.PI * 2) / 7);
        const g = tg.createLinearGradient(0, 0, t.r * 1.3, 0);
        g.addColorStop(0, '#2f6a2a');
        g.addColorStop(1, '#7cb24a');
        tg.fillStyle = g;
        tg.beginPath();
        tg.moveTo(0, 0);
        tg.quadraticCurveTo(t.r * 0.7, -t.r * 0.35, t.r * 1.35, t.r * 0.1);
        tg.quadraticCurveTo(t.r * 0.7, t.r * 0.15, 0, 0);
        tg.fill();
      }
      tg.fillStyle = '#6b4a26';
      tg.beginPath();
      tg.arc(0, 0, 1.6, 0, Math.PI * 2);
      tg.fill();
      tg.restore();
    } else {
      tg.save();
      tg.translate(t.x, t.y);
      tg.rotate(t.a);
      const g = tg.createLinearGradient(-t.r, -t.r, t.r, t.r);
      g.addColorStop(0, '#c9c4b6');
      g.addColorStop(1, '#6d685e');
      tg.fillStyle = g;
      tg.beginPath();
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2;
        const rr = t.r * (0.75 + ((k * 37) % 10) / 30);
        if (k === 0) tg.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
        else tg.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      }
      tg.closePath();
      tg.fill();
      tg.restore();
    }
  }

  // 오두막 (공터 + 그림자 + 박공지붕)
  for (const o of huts) {
    tg.fillStyle = 'rgba(160,130,84,.55)';
    tg.beginPath();
    tg.ellipse(o.x, o.y, o.w * 1.3, o.w * 1.1, o.rot, 0, Math.PI * 2);
    tg.fill();
    tg.save();
    tg.translate(o.x, o.y);
    tg.rotate(o.rot);
    tg.fillStyle = 'rgba(0,0,0,.35)';
    tg.fillRect(-o.w / 2 + 4, -o.h / 2 + 4, o.w, o.h);
    tg.fillStyle = '#8a5a2b';
    tg.fillRect(-o.w / 2, -o.h / 2, o.w, o.h / 2);
    tg.fillStyle = '#6a4220';
    tg.fillRect(-o.w / 2, 0, o.w, o.h / 2);
    tg.strokeStyle = 'rgba(40,24,10,.6)';
    tg.lineWidth = 0.6;
    for (let k = -o.w / 2 + 2; k < o.w / 2; k += 2.5) {
      tg.beginPath();
      tg.moveTo(k, -o.h / 2);
      tg.lineTo(k, o.h / 2);
      tg.stroke();
    }
    tg.strokeStyle = '#c99a5a';
    tg.lineWidth = 1;
    tg.beginPath();
    tg.moveTo(-o.w / 2, 0);
    tg.lineTo(o.w / 2, 0);
    tg.stroke();
    tg.restore();
  }
  tg.restore();

  /* ----- 미니맵 ----- */
  const mini = document.createElement('canvas');
  mini.width = mini.height = 180;
  mini.getContext('2d').drawImage(terrain, 0, 0, 180, 180);

  /* ----- 걸어 다닐 수 있는 지점 ----- */
  const landPoints = [];
  for (let i = 0; i < 20000 && landPoints.length < 2500; i++) {
    const wx = rand() * WORLD;
    const wy = rand() * WORLD;
    const v = heightAt(wx, wy);
    if (v > 0.02 && v < 0.46) landPoints.push({ x: wx, y: wy });
  }

  // 섬 중심(육지 무게중심)
  let cx = 0;
  let cy = 0;
  for (const p of landPoints) { cx += p.x; cy += p.y; }
  cx /= landPoints.length || 1;
  cy /= landPoints.length || 1;

  return { terrain, mask, foam, mini, landPoints, heightAt, huts, center: { x: cx, y: cy } };
}

/** 물결 반짝임 텍스처 (이음새 없는 타일) */
export function makeCaustics(seed) {
  const rand = mulberry32(seed ^ 0x9e3779b9);
  const G = 64;
  const grid = new Float32Array(G * G);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();
  // 격자 인덱스를 per로 감싸서 타일 경계가 이어지게 한다
  const nz = (x, y, per) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const w = (k) => ((k % per) + per) % per;
    const a = grid[w(yi) * G + w(xi)];
    const b = grid[w(yi) * G + w(xi + 1)];
    const c = grid[w(yi + 1) * G + w(xi)];
    const d = grid[w(yi + 1) * G + w(xi + 1)];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let v = 0;
      let amp = 0.5;
      let norm = 0;
      for (let o = 0, per = 6; o < 3; o++, per *= 2) {
        v += amp * nz((x / S) * per, (y / S) * per, per);
        norm += amp;
        amp *= 0.5;
      }
      v /= norm;
      const ridge = 1 - Math.abs(v - 0.5) * 2; // 0.5 근처 = 물결 선
      const al = Math.max(0, ridge - 0.8) / 0.2;
      const i = (y * S + x) * 4;
      img.data[i] = 225;
      img.data[i + 1] = 250;
      img.data[i + 2] = 255;
      img.data[i + 3] = al * al * 170;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}
