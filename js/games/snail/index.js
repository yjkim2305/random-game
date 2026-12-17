// 달팽이 경주
// 12마리 이하면 바로 결승. 더 많으면 조별 예선(최대 10마리씩, 최대 4개 조 동시) → 각 조 1위(또는 꼴등)가 결승.
// 모든 달팽이는 같은 확률 규칙으로 달리고 난수는 crypto 기반 → 누구에게도 유리하지 않다.
import { randomInt, shuffle } from '../../random.js';
import { unlockAudio, tick, fanfare, beep } from '../../fx.js';
import { EVENTS, GLOBAL_EVENTS, BY_ID } from './events.js';
import * as D from './draw.js';
import { mulberry32 } from '../island/terrain.js';

const CANCEL = Symbol('cancel');
const HEAT_SIZE = 10;
const FINAL_MAX = 12;
const rand01 = () => randomInt(1_000_000) / 1_000_000;
const between = (a, b) => a + rand01() * (b - a);

const WEIGHTED = EVENTS.filter((e) => e.weight > 0);
const TOTAL_W = WEIGHTED.reduce((s, e) => s + e.weight, 0);
function pickEvent() {
  let r = rand01() * TOTAL_W;
  for (const e of WEIGHTED) {
    r -= e.weight;
    if (r <= 0) return e;
  }
  return WEIGHTED[WEIGHTED.length - 1];
}

/** 균등하게 나눈 조 */
function makeHeats(list) {
  const count = Math.ceil(list.length / HEAT_SIZE);
  const heats = Array.from({ length: count }, () => []);
  list.forEach((p, i) => heats[i % count].push(p));
  return heats;
}

export default {
  id: 'snail',
  name: '달팽이 경주',
  icon: '🐌',
  description: '느릿느릿 달팽이들의 대혼돈 레이스. 졸음, 소금, 터보 부스터!',
  minPlayers: 2,

  mount(el, { participants, finish }) {
    const n = participants.length;

    el.innerHTML = `
      <div class="sn">
        <div class="sn-scene">
          <canvas class="sn-canvas"></canvas>
          <div class="sn-stage-label"></div>
          <div class="br-banner sn-banner"></div>
        </div>
        <div class="sn-caption"><span class="sn-cap-icon">🐌</span><span class="sn-cap-text"></span></div>
        <div class="sn-controls">
          <div class="seg" id="sn-rule">
            <button class="seg-btn on" data-rule="first">🏆 1등 당첨</button>
            <button class="seg-btn" data-rule="last">🐢 꼴등 당첨</button>
          </div>
          <p class="muted small sn-info"></p>
          <button class="btn primary big" id="sn-start">🏁 경주 시작!</button>
          <button class="btn small" id="sn-speed" hidden>⏩ 1배속</button>
        </div>
        <ol class="br-log sn-log"></ol>
      </div>
    `;
    const q = (s) => el.querySelector(s);
    const scene = q('.sn-scene');
    const canvas = q('.sn-canvas');
    const ctx = canvas.getContext('2d');
    const stageLabel = q('.sn-stage-label');
    const bannerEl = q('.sn-banner');
    const capIcon = q('.sn-cap-icon');
    const capText = q('.sn-cap-text');
    const capEl = q('.sn-caption');
    const logEl = q('.sn-log');
    const startBtn = q('#sn-start');
    const speedBtn = q('#sn-speed');

    let alive = true;
    let speed = 1;
    let rule = 'first';
    let raf = 0;
    let t = 0;
    let vw = 0;
    let vh = 0;
    let dpr = 1;
    const timers = new Set();

    // 달팽이 외형은 참가자마다 고정 (예선 → 결승 같은 모습)
    const look = new Map();
    shuffle(participants).forEach((p, i) => {
      look.set(p.id, {
        shell: D.SHELLS[i % D.SHELLS.length],
        body: D.BODIES[randomInt(D.BODIES.length)],
        acc: D.ACCESSORIES[randomInt(D.ACCESSORIES.length)],
      });
    });

    /* ---------- 유틸 ---------- */
    const guard = () => { if (!alive) throw CANCEL; };
    const sleep = (ms) => new Promise((resolve) => {
      const id = setTimeout(() => { timers.delete(id); resolve(); }, ms / speed);
      timers.add(id);
    }).then(guard);

    let lastCap = 0;
    const say = (emoji, text, force = false) => {
      const now = performance.now();
      if (!force && now - lastCap < 1100 / speed) return;
      lastCap = now;
      capIcon.textContent = emoji;
      capText.textContent = text;
      capEl.classList.remove('pop');
      void capEl.offsetWidth;
      capEl.classList.add('pop');
    };
    const log = (emoji, text, tag) => {
      const li = document.createElement('li');
      li.append(`${emoji} ${text}`);
      if (tag) {
        const b = document.createElement('b');
        b.className = tag.cls;
        b.textContent = tag.text;
        li.append(' ', b);
      }
      logEl.prepend(li);
    };
    const banner = async (text, ms = 900) => {
      bannerEl.textContent = text;
      await bannerEl.animate([
        { opacity: 0, transform: 'translate(-50%,-50%) scale(1.8)' },
        { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.25 },
        { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.75 },
        { opacity: 0, transform: 'translate(-50%,-50%) scale(.9)' },
      ], { duration: ms / speed, easing: 'ease-out', fill: 'forwards' }).finished;
      guard();
    };

    /* ---------- 경주 상태 ---------- */
    let tracks = []; // 현재 화면에 보이는 경주들
    let bgCache = null;

    function makeTrack(list, title, final) {
      return {
        title,
        final,
        L: 1000,
        baseSpeed: 1000 / (final ? 30 : 20), // 평균 완주 시간(초)
        finishCount: 0,
        firstFinishT: null,
        done: false,
        result: null,
        global: null,
        nextGlobal: between(6, 10),
        snails: list.map((p) => ({
          id: p.id,
          name: p.name,
          ...look.get(p.id),
          pos: 0,
          phase: rand01() * 6,
          ph: [rand01() * 6.28, rand01() * 6.28, rand01() * 6.28],
          base: between(0.96, 1.04),
          ev: null,
          evUntil: 0,
          nextEvent: between(2.5, 6),
          finishedAt: null,
          rank: null,
          blink: 0,
          nextBlink: between(1, 4),
          bubble: null, // {emoji,label,until}
          rainbowFrom: null,
        })),
        rect: null,
        geo: null,
      };
    }

    function layout() {
      const r = scene.getBoundingClientRect();
      vw = r.width;
      vh = r.height;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      const k = tracks.length;
      const cols = k >= 2 && vw >= 700 ? 2 : 1;
      const rows = Math.ceil(k / cols) || 1;
      const gap = k > 1 ? 8 : 0;
      const cw = (vw - gap * (cols - 1)) / cols;
      const ch = (vh - gap * (rows - 1)) / rows;
      tracks.forEach((tr, i) => {
        tr.rect = { x: (i % cols) * (cw + gap), y: Math.floor(i / cols) * (ch + gap), w: cw, h: ch };
      });
      // 배경 캐시
      bgCache = document.createElement('canvas');
      bgCache.width = canvas.width;
      bgCache.height = canvas.height;
      const bg = bgCache.getContext('2d');
      bg.setTransform(dpr, 0, 0, dpr, 0, 0);
      bg.fillStyle = '#5aa845';
      bg.fillRect(0, 0, vw, vh);
      for (const tr of tracks) {
        const r2 = tr.rect;
        const labelW = Math.min(110, Math.max(54, r2.w * 0.13));
        const startX = r2.x + labelW + 6;
        const finishX = r2.x + r2.w - 26;
        const g = D.drawTrackBg(bg, r2, tr.snails.length, startX, finishX, mulberry32(7), tracks.length > 1 ? tr.title : '');
        tr.geo = { ...g, startX, finishX, labelW };
        // 이름표
        const fs = Math.max(9, Math.min(15, g.laneH * 0.36));
        bg.font = `700 ${fs}px system-ui, "Malgun Gothic", sans-serif`;
        bg.textBaseline = 'middle';
        bg.textAlign = 'left';
        tr.snails.forEach((s, i) => {
          const y = g.top + i * g.laneH + g.laneH / 2;
          bg.fillStyle = s.shell[1];
          bg.beginPath();
          bg.arc(r2.x + 10, y, Math.min(5, g.laneH * 0.2), 0, Math.PI * 2);
          bg.fill();
          bg.fillStyle = '#3b2a1a';
          let label = s.name;
          while (label.length > 1 && bg.measureText(label).width > labelW - 16) label = label.slice(0, -1);
          if (label !== s.name) label = `${label.slice(0, -1)}…`;
          bg.fillText(label, r2.x + 18, y);
        });
      }
    }

    /* ---------- 시뮬레이션 ---------- */
    function startEvent(tr, s, ev, other) {
      s.ev = ev;
      s.evUntil = t + between(ev.dur[0], ev.dur[1]);
      s.bubble = { emoji: ev.emoji, label: ev.label, until: s.evUntil };
      if (ev.fx === 'rainbow') s.rainbowFrom = s.pos;
      if (tr.final || tracks.length === 1) {
        const text = ev.text(s.name, other);
        say(ev.emoji, text);
        if (ev.weight > 0) log(ev.emoji, text);
      }
      tick(tr.final ? 0.18 : 0.06);
    }

    function step(tr, dt) {
      if (tr.done) return;
      // 전체 이벤트 (결승에서만)
      if (tr.final) {
        if (tr.global && t > tr.global.until) tr.global = null;
        if (!tr.global && t > tr.nextGlobal && !tr.firstFinishT) {
          const g = GLOBAL_EVENTS[randomInt(GLOBAL_EVENTS.length)];
          tr.global = { ...g, until: t + g.dur };
          tr.nextGlobal = t + between(10, 16);
          say(g.emoji, g.text, true);
          log(g.emoji, g.text);
        }
      }
      const lead = Math.max(...tr.snails.map((s) => s.pos));
      const crossed = [];
      for (const s of tr.snails) {
        // 깜빡임
        s.blink -= dt;
        if (t > s.nextBlink) { s.blink = 0.15; s.nextBlink = t + between(2, 5); }
        if (s.finishedAt !== null) {
          s.pos += tr.baseSpeed * 0.25 * dt; // 결승 후 천천히 계속
          s.phase += dt * 2;
          continue;
        }
        if (s.ev && t > s.evUntil) {
          const next = s.ev.then ? BY_ID[s.ev.then] : null;
          s.ev = null;
          if (s.rainbowFrom !== null) s.rainbowFrom = null;
          if (next) startEvent(tr, s, next);
        }
        if (!s.ev && t > s.nextEvent && s.pos < tr.L * 0.97) {
          const ev = pickEvent();
          const others = tr.snails.filter((o) => o !== s);
          startEvent(tr, s, ev, others.length ? others[randomInt(others.length)].name : '옆 달팽이');
          s.nextEvent = s.evUntil + between(tr.final ? 3 : 2.5, tr.final ? 7 : 6);
        }
        let mult = s.ev ? s.ev.mult : 1;
        const noise = 1 + 0.14 * Math.sin(t * 0.8 + s.ph[0]) + 0.07 * Math.sin(t * 2.1 + s.ph[1]) + 0.04 * Math.sin(t * 5 + s.ph[2]);
        if (tr.global) mult *= tr.global.mult;
        if (mult > 0 && lead - s.pos > tr.L * 0.18) mult *= 1.15; // 너무 뒤처지면 살짝 힘냄 (모두에게 같은 규칙)
        if (tr.firstFinishT !== null) mult = Math.max(mult, 0.5) * 1.6; // 마무리 가속
        const v = tr.baseSpeed * s.base * noise * mult;
        s.pos = Math.max(0, s.pos + v * dt);
        s.phase += Math.min(3, Math.abs(v) / tr.baseSpeed) * dt * 7;
        if (s.pos >= tr.L) crossed.push(s);
      }
      // 같은 프레임에 들어오면 더 많이 넘은 쪽이 먼저
      crossed.sort((a, b) => b.pos - a.pos);
      for (const s of crossed) {
        s.finishedAt = t;
        s.rank = ++tr.finishCount;
        s.ev = null;
        s.bubble = s.rank === 1 ? { emoji: '🏆', label: '1등!', until: t + 99 } : null;
        if (tr.firstFinishT === null) tr.firstFinishT = t;
        if (tr.final || tracks.length === 1) tick(0.3);
      }
      const need = rule === 'first' ? 1 : tr.snails.length - 1;
      if (tr.finishCount >= need && !tr.result) {
        tr.result = rule === 'first'
          ? tr.snails.find((s) => s.rank === 1)
          : tr.snails.find((s) => s.finishedAt === null);
        if (rule === 'last') tr.result.bubble = { emoji: '🐢', label: '꼴등!', until: t + 99 };
        tr.doneAt = t + 1.2;
      }
      if (tr.result && t > tr.doneAt) tr.done = true;
    }

    /* ---------- 그리기 ---------- */
    function drawTrack(tr) {
      const { top, laneH, startX, finishX } = tr.geo;
      const span = finishX - startX;
      const size = Math.min(laneH * 0.92, 90);
      // 1. 슬라임 자국
      tr.snails.forEach((s, i) => {
        const y = top + i * laneH + laneH * 0.82;
        const x = startX + (Math.min(s.pos, tr.L * 1.08) / tr.L) * span;
        ctx.fillStyle = 'rgba(255,255,255,.35)';
        ctx.fillRect(startX, y - laneH * 0.05, Math.max(0, x - startX - size * 0.4), laneH * 0.1);
        if (s.rainbowFrom !== null) {
          const rx = startX + (s.rainbowFrom / tr.L) * span;
          const g = ctx.createLinearGradient(rx, 0, x, 0);
          ['#ff6b6b', '#ffd36b', '#6bff8a', '#6bc6ff', '#a56bff'].forEach((c, k) => g.addColorStop(k / 4, c));
          ctx.fillStyle = g;
          ctx.fillRect(rx, y - laneH * 0.07, Math.max(0, x - rx - size * 0.4), laneH * 0.14);
        }
      });
      // 2. 달팽이
      tr.snails.forEach((s, i) => {
        const y = top + i * laneH + laneH * 0.86;
        const x = startX + (Math.min(s.pos, tr.L * 1.08) / tr.L) * span;
        const fx = s.ev?.fx || null;
        drawExtrasBehind(fx, x, y, size, s);
        D.drawSnail(ctx, x, y, size, { ...s, fx }, t);
        drawExtrasFront(fx, x, y, size, s);
      });
      // 3. 말풍선 + 순위
      const ranks = [...tr.snails].sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || b.pos - a.pos);
      tr.snails.forEach((s, i) => {
        const y = top + i * laneH + laneH * 0.86;
        const x = startX + (Math.min(s.pos, tr.L * 1.08) / tr.L) * span;
        const place = ranks.indexOf(s) + 1;
        if (laneH >= 22) {
          const br = Math.max(7, Math.min(11, laneH * 0.22));
          const bx = Math.min(x - size * 1.15, finishX + 40);
          const by = y - laneH * 0.3;
          ctx.fillStyle = place === 1 ? '#ffcc33' : place === 2 ? '#d0d6de' : place === 3 ? '#e0a36b' : 'rgba(60,40,20,.55)';
          ctx.beginPath();
          ctx.arc(bx, by, br, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = place <= 3 ? '#3a2a10' : '#fff';
          ctx.font = `800 ${br * 1.1}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(place), bx, by + 0.5);
        }
        if (s.bubble && t < s.bubble.until) drawBubble(x + size * 0.2, y - laneH * 0.5, s.bubble, laneH, tr.rect.x + tr.rect.w - 4);
      });
      // 결과 강조
      if (tr.result) {
        const i = tr.snails.indexOf(tr.result);
        ctx.strokeStyle = rule === 'first' ? 'rgba(255,204,51,.95)' : 'rgba(120,200,255,.95)';
        ctx.lineWidth = 3;
        ctx.strokeRect(tr.rect.x + 3, top + i * laneH + 1, tr.rect.w - 6, laneH - 2);
      }
      // 전체 이벤트 표시
      if (tr.global) {
        if (tr.global.id === 'rain') {
          ctx.strokeStyle = 'rgba(80,140,220,.45)';
          ctx.lineWidth = 1.2;
          for (let k = 0; k < 80; k++) {
            const rx = tr.rect.x + ((k * 97 + t * 260) % tr.rect.w);
            const ry = tr.rect.y + ((k * 53 + t * 520) % tr.rect.h);
            ctx.beginPath();
            ctx.moveTo(rx, ry);
            ctx.lineTo(rx - 3, ry + 9);
            ctx.stroke();
          }
        } else {
          ctx.fillStyle = 'rgba(255,200,80,.12)';
          ctx.fillRect(tr.rect.x, tr.rect.y, tr.rect.w, tr.rect.h);
        }
      }
    }

    function emoji(txt, x, y, size, alpha = 1) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `${size}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, x, y);
      ctx.restore();
    }

    function drawExtrasBehind(fx, x, y, size, s) {
      const u = size / 100;
      if (fx === 'flame') {
        for (let k = 0; k < 3; k++) {
          const fl = 0.7 + Math.random() * 0.5;
          const g = ctx.createRadialGradient(x - 105 * u, y - 10 * u, 0, x - 105 * u, y - 10 * u, 30 * u * fl);
          g.addColorStop(0, 'rgba(255,240,140,.95)');
          g.addColorStop(0.5, 'rgba(255,130,30,.7)');
          g.addColorStop(1, 'rgba(255,60,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(x - 110 * u - k * 8 * u, y - 10 * u, 34 * u * fl, 12 * u * fl, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (fx === 'flame' || fx === 'skate' || fx === 'slide' || fx === 'roll' || fx === 'bubble') {
        ctx.strokeStyle = 'rgba(255,255,255,.7)';
        ctx.lineWidth = Math.max(1, 2 * u);
        for (let k = 0; k < 3; k++) {
          const yy = y - (20 + k * 18) * u;
          const off = ((t * 300 + k * 40) % 60) * u;
          ctx.beginPath();
          ctx.moveTo(x - 120 * u - off, yy);
          ctx.lineTo(x - 150 * u - off, yy);
          ctx.stroke();
        }
      }
      if (fx === 'slide') emoji('💦', x - 100 * u, y - 6 * u, 26 * u);
      if (fx === 'leaves') {
        for (let k = 0; k < 3; k++) emoji('🍃', x - 120 * u + ((t * 120 + k * 40) % 120) * u, y - (30 + k * 20) * u, 18 * u);
      }
      if (fx === 'ants') {
        for (let k = 0; k < 4; k++) emoji('🐜', x + 30 * u, y - 10 * u - ((t * 40 + k * 22) % 90) * u + 40 * u, 16 * u);
      }
    }

    function drawExtrasFront(fx, x, y, size, s) {
      const u = size / 100;
      const head = { x: x - 5 * u, y: y - 80 * u };
      switch (fx) {
        case 'sleep':
          for (let k = 0; k < 3; k++) {
            const p = (t * 0.8 + k / 3) % 1;
            emoji('💤', head.x + 15 * u + p * 25 * u, head.y - p * 40 * u, (14 + p * 10) * u, 1 - p);
          }
          break;
        case 'sweat':
          for (let k = 0; k < 2; k++) {
            const p = (t * 1.5 + k / 2) % 1;
            emoji('💦', head.x + 18 * u, head.y + 20 * u + p * 20 * u, 16 * u, 1 - p);
          }
          emoji('🧂', x - 40 * u, y - 2 * u, 18 * u);
          break;
        case 'eat':
          emoji(s.ev.id === 'strawberry' ? '🍓' : '🥬', x + 18 * u, y - 14 * u, 26 * u);
          break;
        case 'hide':
          emoji('🐦', x - 40 * u + Math.sin(t * 3) * 30 * u, y - 110 * u, 30 * u);
          emoji('❗', x - 10 * u, y - 70 * u, 20 * u);
          break;
        case 'hearts':
          for (let k = 0; k < 3; k++) {
            const p = (t * 0.7 + k / 3) % 1;
            D.drawHeart(ctx, head.x + (k - 1) * 14 * u, head.y - p * 40 * u, (6 + p * 4) * u, `rgba(255,80,130,${1 - p})`);
          }
          break;
        case 'stun':
          for (let k = 0; k < 3; k++) {
            const a = t * 6 + (k * Math.PI * 2) / 3;
            emoji('⭐', head.x + Math.cos(a) * 20 * u, head.y - 10 * u + Math.sin(a) * 6 * u, 12 * u);
          }
          emoji('🪨', x + 18 * u, y - 8 * u, 18 * u);
          break;
        case 'bubble': {
          ctx.strokeStyle = 'rgba(180,220,255,.9)';
          ctx.fillStyle = 'rgba(200,235,255,.25)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x - 45 * u, y - 55 * u - Math.sin(t * 3) * 4 * u, 70 * u, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          break;
        }
        case 'flash': {
          const p = (t * 2) % 1;
          if (p < 0.15) {
            ctx.fillStyle = 'rgba(255,255,255,.75)';
            ctx.beginPath();
            ctx.arc(head.x, head.y, 50 * u, 0, Math.PI * 2);
            ctx.fill();
          }
          emoji('📸', head.x + 22 * u, head.y + 5 * u, 22 * u);
          break;
        }
        case 'cold':
          emoji('❄️', head.x + 20 * u, head.y - 10 * u, 16 * u);
          break;
        case 'notes':
          for (let k = 0; k < 2; k++) {
            const p = (t * 0.9 + k / 2) % 1;
            emoji(k ? '🎶' : '🎵', head.x - 30 * u + k * 30 * u, head.y - p * 35 * u, 16 * u, 1 - p);
          }
          break;
        case 'zap':
          emoji('⚡', head.x, head.y - 30 * u, 30 * u, 0.6 + Math.random() * 0.4);
          break;
        case 'jitter':
          emoji('☕', x + 20 * u, y - 14 * u, 18 * u);
          break;
        case 'sparkle':
          for (let k = 0; k < 3; k++) {
            const a = t * 3 + (k * Math.PI * 2) / 3;
            emoji('✨', x - 45 * u + Math.cos(a) * 50 * u, y - 45 * u + Math.sin(a) * 30 * u, 14 * u);
          }
          break;
        case 'lost':
          emoji('❓', head.x - 30 * u, head.y - 10 * u, 20 * u);
          break;
        default:
      }
    }

    /** 달팽이 머리 오른쪽, 자기 레인 안에 표시 (x = 왼쪽 끝, y = 세로 가운데) */
    function drawBubble(x, y, b, laneH, maxX) {
      const small = laneH < 34;
      ctx.save();
      ctx.font = small ? `${Math.max(10, laneH * 0.5)}px "Segoe UI Emoji",sans-serif` : '700 12px system-ui, "Malgun Gothic", sans-serif';
      const text = small ? b.emoji : `${b.emoji} ${b.label}`;
      const w = ctx.measureText(text).width + (small ? 6 : 14);
      const h = small ? Math.max(12, laneH * 0.6) : 20;
      const bx = Math.max(2, Math.min(x, maxX - w));
      const by = y - h / 2;
      ctx.fillStyle = 'rgba(255,255,255,.95)';
      ctx.strokeStyle = 'rgba(90,60,30,.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx, by, w, h, h / 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#3b2a1a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + w / 2, by + h / 2 + 0.5);
      ctx.restore();
    }

    let last = performance.now();
    let running = false;
    function frame(now) {
      if (!alive) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000) * speed;
      last = now;
      t += dt;
      if (running) for (const tr of tracks) step(tr, dt);
      else for (const tr of tracks) for (const s of tr.snails) { // 출발 전: 숨쉬기 + 깜빡임
        s.phase += dt * 1.5;
        s.blink -= dt;
        if (t > s.nextBlink) { s.blink = 0.15; s.nextBlink = t + between(2, 5); }
      }
      if (!bgCache) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(bgCache, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const tr of tracks) drawTrack(tr);
    }

    /* ---------- 진행 ---------- */
    const setTracks = (list) => {
      tracks = list;
      layout();
    };

    const raceUntilDone = () => new Promise((resolve) => {
      running = true;
      const check = () => {
        if (!alive) return;
        if (tracks.every((tr) => tr.done)) {
          running = false;
          resolve();
        } else {
          const id = setTimeout(check, 100);
          timers.add(id);
        }
      };
      check();
    }).then(guard);

    const countdown = async () => {
      for (const c of ['3', '2', '1']) {
        beep(520, 0.12);
        await banner(c, 700);
      }
      beep(880, 0.3);
      banner('출발!', 800).catch(() => {});
    };

    const heats = n > FINAL_MAX ? makeHeats(shuffle(participants)) : null;
    const batchSize = () => (vw >= 700 ? 4 : 2);

    const run = async () => {
      startBtn.hidden = true;
      q('#sn-rule').hidden = true;
      q('.sn-info').hidden = true;
      speedBtn.hidden = false;
      let finalists = participants;

      if (heats) {
        finalists = [];
        const bs = batchSize();
        const batches = Math.ceil(heats.length / bs);
        for (let b = 0; b < batches; b++) {
          const slice = heats.slice(b * bs, b * bs + bs);
          setTracks(slice.map((h, i) => makeTrack(h, `${b * bs + i + 1}조`, false)));
          stageLabel.textContent = `예선 ${b + 1} / ${batches}  ·  각 조 ${rule === 'first' ? '1등' : '꼴등'} 결승 진출`;
          say('🏁', `예선 ${b * bs + 1}~${b * bs + slice.length}조 출발 준비!`, true);
          await sleep(1200);
          await countdown();
          await raceUntilDone();
          const winners = tracks.map((tr) => tr.result);
          for (let i = 0; i < winners.length; i++) {
            const w = winners[i];
            log('🎟️', `${tracks[i].title} ${rule === 'first' ? '1등' : '꼴등'}: ${w.name}`, { cls: 'br-win', text: '결승 진출' });
          }
          say('🎟️', `결승 진출: ${winners.map((w) => w.name).join(', ')}`, true);
          finalists.push(...winners.map((w) => participants.find((p) => p.id === w.id)));
          await sleep(2200);
        }
      }

      setTracks([makeTrack(finalists, '결승', true)]);
      stageLabel.textContent = heats ? `🏆 결승전 · ${finalists.length}마리` : `🏁 ${finalists.length}마리 레이스`;
      say('🎙️', `${heats ? '결승전' : '레이스'} 출발 준비! ${rule === 'first' ? '1등' : '꼴등'}이 당첨입니다`, true);
      await sleep(1500);
      await countdown();
      await raceUntilDone();
      const w = tracks[0].result;
      fanfare();
      const msg = rule === 'first' ? `${w.name} 우승!` : `${w.name} 꼴등 당첨!`;
      say(rule === 'first' ? '🏆' : '🐢', msg, true);
      log(rule === 'first' ? '🏆' : '🐢', msg, { cls: 'br-win', text: '당첨' });
      await banner(rule === 'first' ? '🏆 우승!' : '🐢 꼴등!', 1800);
      await sleep(800);
      finish({ id: w.id, name: w.name });
    };

    /* ---------- 준비 화면 ---------- */
    const preview = heats ? heats[0] : participants;
    setTracks([makeTrack(preview.slice(0, FINAL_MAX), heats ? '1조' : '', !heats)]);
    stageLabel.textContent = heats ? '예선 미리보기' : `🏁 ${n}마리 출전`;
    q('.sn-info').textContent = heats
      ? `${n}명 → ${heats.length}개 조 예선 (조당 ${Math.min(...heats.map((h) => h.length))}~${Math.max(...heats.map((h) => h.length))}마리) → 각 조 1등(꼴등 모드면 꼴등)이 결승`
      : `${n}마리가 한 번에 달립니다`;
    say('🐌', '귀여운 달팽이들이 출발선에 모였어요');

    q('#sn-rule').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-rule]');
      if (!btn) return;
      rule = btn.dataset.rule;
      el.querySelectorAll('[data-rule]').forEach((b) => b.classList.toggle('on', b === btn));
    });
    speedBtn.addEventListener('click', () => {
      speed = speed === 1 ? 2 : speed === 2 ? 4 : 1;
      speedBtn.textContent = `⏩ ${speed}배속`;
    });
    startBtn.addEventListener('click', () => {
      unlockAudio();
      run().catch((err) => { if (err !== CANCEL) console.error(err); });
    });

    const ro = new ResizeObserver(() => layout());
    ro.observe(scene);
    raf = requestAnimationFrame(frame);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      for (const id of timers) clearTimeout(id);
      timers.clear();
      ro.disconnect();
    };
  },
};
