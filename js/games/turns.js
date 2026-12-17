// 차례 돌리기 게임 공용 도우미 (해적 술통 · 폭탄 돌리기)
// 당첨자는 시작 순간 crypto 로 먼저 정하고, "T번째 행동을 하는 사람"이 당첨자가 되도록 차례표를 만든다.
// 차례 이벤트(역회전, 더블 턴, 건너뛰기, 수호천사)는 차례표를 만들 때 미리 반영하므로 결과를 절대 바꾸지 않는다.
import { randomInt, shuffle } from '../random.js';
import { beep, tick, thud } from '../fx.js';
import { rnd, clamp } from './kit.js';

/* ---------- 차례표 ---------- */
export const TURN_EVENTS = {
  reverse: { emoji: '🔄', title: '순서 역회전!', sub: '돌아가는 방향이 반대로 바뀐다' },
  skip: { emoji: '⏭️', title: '건너뛰기!', sub: '다음 사람을 건너뛴다' },
  double: { emoji: '✌️', title: '더블 턴!', sub: '한 번 더 해야 한다' },
  angel: { emoji: '😇', title: '수호천사 패스!', sub: '천사가 이번 차례를 막아준다' },
};
export const FLAIRS = {
  hesitate: { emoji: '😰', title: '망설임 카운트다운' },
  pray: { emoji: '🙏', title: '간절한 기도' },
  blind: { emoji: '🙈', title: '눈 감고 하기' },
  cheer: { emoji: '📣', title: '응원단 등장' },
};
const FLAIR_KEYS = Object.keys(FLAIRS);

/**
 * @param participants [{id,name}]
 * @param {{minT:number,maxT:number,seats?:number}} o  seats: 원형 자리 수 (기본 전원)
 * 반환: { winner, T, m, cycle, turns:[{k, seat, person, dir, ev, flair}], queue(k,c) }
 */
export function planTurns(participants, { minT, maxT, seats }) {
  const n = participants.length;
  const m = Math.max(2, Math.min(n, seats ?? n));
  const winner = participants[randomInt(n)];
  const T = minT + randomInt(maxT - minT + 1);
  const mod = (p) => ((p % m) + m) % m;
  const turns = [];
  let cur = 0;
  let dir = 1;
  let lastEv = -9;
  for (let k = 0; k < T; k++) {
    let ev = null;
    if (k > 0) {
      let next = cur + dir;
      if (k - lastEv > 2 && rnd() < 0.26) {
        const opts = ['angel', 'double'];
        if (m > 2) opts.push('reverse', 'reverse', 'skip');
        const type = opts[Math.floor(rnd() * opts.length)];
        if (type === 'reverse') { dir = -dir; next = cur + dir; ev = { type }; }
        else if (type === 'skip') { ev = { type, other: next }; next += dir; }
        else if (type === 'double') { ev = { type }; next = cur; }
        else { ev = { type, other: next }; next += dir; }
        lastEv = k;
      }
      cur = next;
    }
    turns.push({ k, pos: cur, dir, ev });
  }
  const f = mod(turns[T - 1].pos);
  const others = shuffle(participants.filter((p) => p !== winner)).slice(0, m - 1);
  const cycle = new Array(m);
  cycle[f] = winner;
  for (let i = 0, j = 0; i < m; i++) if (i !== f) cycle[i] = others[j++];
  for (const t of turns) {
    t.seat = mod(t.pos);
    t.person = cycle[t.seat];
    if (t.ev && t.ev.other != null) t.ev.otherPerson = cycle[mod(t.ev.other)];
    const late = t.k / Math.max(1, T - 1);
    t.flair = !t.ev && t.k > 0 && rnd() < 0.1 + late * 0.22 ? FLAIR_KEYS[Math.floor(rnd() * FLAIR_KEYS.length)] : null;
  }
  return {
    winner, T, m, cycle, turns,
    queue(k, c = 3) {
      const t = turns[k];
      const out = [];
      for (let i = 1; i <= Math.min(c, m - 1); i++) out.push(cycle[mod(t.pos + t.dir * i)]);
      return out;
    },
  };
}

/** 긴장도 (차례 수와 무관하게 서서히 오르게 → 결말 시점을 드러내지 않는다) */
export function tensionAt(k) {
  return clamp(0.08 + (1 - Math.exp(-k / 7)) * 0.82 + (rnd() - 0.5) * 0.06, 0, 0.94);
}

/* ---------- 색 ---------- */
const PALETTE = ['#ff4d6d', '#ffb02e', '#ffe14d', '#3dffa8', '#29d3ff', '#7b6bff', '#d65bff', '#ff7a45', '#4dd4ac', '#ff8fd8', '#a0e426', '#5b8cff'];
export function colorOf(p) {
  const s = String(p.id ?? p.name);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return PALETTE[(h >>> 0) % PALETTE.length];
}
export const initialOf = (p) => Array.from(String(p.name).trim())[0] || '?';

/* ---------- HUD ---------- */
const CSS = `
.tb [hidden]{display:none!important}
.tb{position:absolute;inset:0;pointer-events:none;font-family:system-ui,-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif}
.tb-top{position:absolute;left:10px;top:10px;display:flex;gap:8px;align-items:stretch;max-width:calc(100% - 70px)}
.tb-turn{display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:54px;padding:4px 8px;border-radius:14px;
  background:linear-gradient(160deg,rgba(255,255,255,.18),rgba(255,255,255,.04));border:1px solid rgba(255,255,255,.25);backdrop-filter:blur(10px);
  box-shadow:0 6px 18px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.35)}
.tb-turn small{font-size:.58rem;font-weight:900;letter-spacing:.18em;opacity:.75}
.tb-turn b{font-size:1.35rem;line-height:1;font-weight:900;font-variant-numeric:tabular-nums;text-shadow:0 2px 0 rgba(0,0,0,.35)}
.tb-cur{display:flex;align-items:center;gap:9px;padding:5px 14px 5px 5px;border-radius:99px;min-width:0;
  background:linear-gradient(100deg,rgba(15,10,40,.78),rgba(15,10,40,.5));border:1px solid rgba(255,255,255,.22);backdrop-filter:blur(10px);
  box-shadow:0 8px 24px rgba(0,0,0,.4),0 0 0 2px color-mix(in srgb,var(--c) 55%,transparent),0 0 26px color-mix(in srgb,var(--c) 45%,transparent)}
.tb-av{flex:none;width:38px;height:38px;border-radius:50%;display:grid;place-items:center;font-weight:900;font-size:1.05rem;color:#fff;
  background:radial-gradient(circle at 32% 28%,#fff8 0,transparent 32%),radial-gradient(circle at 50% 60%,var(--c),color-mix(in srgb,var(--c) 55%,#000));
  box-shadow:inset 0 -3px 6px rgba(0,0,0,.35),0 2px 6px rgba(0,0,0,.4);text-shadow:0 1px 2px rgba(0,0,0,.5)}
.tb-cur-txt{display:flex;flex-direction:column;min-width:0}
.tb-cur-txt small{font-size:.62rem;font-weight:800;letter-spacing:.08em;color:color-mix(in srgb,var(--c) 70%,#fff)}
.tb-cur-txt b{font-size:1.02rem;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:38vw}
.tb-queue{position:absolute;left:10px;bottom:10px;display:flex;align-items:center;gap:5px;padding:4px 8px 4px 10px;border-radius:99px;
  background:rgba(10,8,30,.55);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(8px);font-size:.72rem;font-weight:800;max-width:calc(100% - 20px);overflow:hidden}
.tb-queue>small{opacity:.6;letter-spacing:.14em;font-size:.6rem;margin-right:2px}
.tb-q{display:flex;align-items:center;gap:4px;white-space:nowrap;opacity:.92}
.tb-q i{width:16px;height:16px;border-radius:50%;background:var(--c);display:grid;place-items:center;font-style:normal;font-size:.6rem;color:#fff;box-shadow:inset 0 -2px 3px rgba(0,0,0,.3)}
.tb-q span{max-width:70px;overflow:hidden;text-overflow:ellipsis}
.tb-arrow{opacity:.45;font-size:.65rem}
.tb-meter{position:absolute;right:20px;top:50%;transform:translateY(-50%);width:16px;height:min(46%,220px);border-radius:99px;
  background:rgba(10,8,30,.6);border:1px solid rgba(255,255,255,.2);box-shadow:inset 0 2px 6px rgba(0,0,0,.6),0 4px 14px rgba(0,0,0,.35);overflow:visible}
.tb-meter-fill{position:absolute;left:2px;right:2px;bottom:2px;border-radius:99px;height:10%;transition:height .5s cubic-bezier(.2,.9,.3,1.3);
  background:linear-gradient(0deg,#3dffa8,#ffe14d 45%,#ff7a45 75%,#ff2d55);background-size:100% var(--full,200px);background-position:bottom;
  box-shadow:0 0 12px rgba(255,90,70,.7)}
.tb-meter-ic{position:absolute;left:50%;top:-24px;transform:translateX(-50%);font-size:18px;filter:drop-shadow(0 0 6px #ff7a45)}
.tb-meter-lb{position:absolute;left:50%;bottom:-18px;transform:translateX(-50%);font-size:.55rem;font-weight:900;letter-spacing:.1em;opacity:.7;white-space:nowrap}
@media (max-width:600px){.tb-meter{right:7px;width:11px;height:36%}.tb-meter-lb{display:none}.tb-meter-ic{font-size:14px;top:-20px}
  .tb-av{width:32px;height:32px;font-size:.9rem}.tb-cur-txt b{font-size:.9rem}.tb-turn b{font-size:1.1rem}.tb-turn{min-width:46px}}
.tb-meter.hot{animation:tbHot .5s infinite}
@keyframes tbHot{50%{box-shadow:inset 0 2px 6px rgba(0,0,0,.6),0 0 22px rgba(255,45,85,.9)}}
.tb-fx{position:absolute;inset:0;overflow:hidden}
.tb-card{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:2px;
  padding:14px 26px 12px;border-radius:22px;text-align:center;white-space:nowrap;
  background:linear-gradient(160deg,rgba(40,24,90,.88),rgba(18,10,45,.88));border:1px solid rgba(255,255,255,.3);backdrop-filter:blur(12px);
  box-shadow:0 18px 50px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.35),0 0 40px var(--g,rgba(123,107,255,.55))}
.tb-card .e{font-size:clamp(2.2rem,8vw,3.4rem);line-height:1.1;filter:drop-shadow(0 4px 10px rgba(0,0,0,.4))}
.tb-card b{font-size:clamp(1.1rem,4.2vw,1.6rem);font-weight:900;letter-spacing:-.01em;
  background:linear-gradient(180deg,#fff,#ffd9a0);-webkit-background-clip:text;background-clip:text;color:transparent}
.tb-card small{font-size:clamp(.72rem,2.6vw,.88rem);font-weight:700;opacity:.85;max-width:72vw;overflow:hidden;text-overflow:ellipsis}
.tb-big{position:absolute;left:50%;top:45%;transform:translate(-50%,-50%);font-weight:900;font-size:clamp(4rem,18vw,8rem);color:#fff;
  text-shadow:0 0 30px rgba(255,90,90,.9),0 8px 0 rgba(0,0,0,.35)}
.tb-pop{position:absolute;font-size:30px;will-change:transform}
.tb-dark{position:absolute;inset:0;background:radial-gradient(ellipse 60% 18% at 50% 46%,transparent 0 60%,rgba(0,0,0,.94) 100%)}
`;
let cssDone = false;
function injectCss() {
  if (cssDone || document.getElementById('tb-style')) { cssDone = true; return; }
  const s = document.createElement('style');
  s.id = 'tb-style';
  s.textContent = CSS;
  document.head.appendChild(s);
  cssDone = true;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function createTurnHud(rt, ui, { meterLabel = '긴장도', meterIcon = '🔥' } = {}) {
  injectCss();
  ui.hud.innerHTML = `
    <div class="tb">
      <div class="tb-top" hidden>
        <div class="tb-turn"><small>TURN</small><b>01</b></div>
        <div class="tb-cur" style="--c:#7b6bff"><div class="tb-av">?</div><div class="tb-cur-txt"><small>지금 차례</small><b>-</b></div></div>
      </div>
      <div class="tb-queue" hidden></div>
      <div class="tb-meter" hidden><div class="tb-meter-fill"></div><span class="tb-meter-ic">${meterIcon}</span><span class="tb-meter-lb">${meterLabel}</span></div>
      <div class="tb-fx"></div>
    </div>`;
  const q = (s) => ui.hud.querySelector(s);
  const top = q('.tb-top');
  const turnB = q('.tb-turn b');
  const cur = q('.tb-cur');
  const av = q('.tb-av');
  const curName = q('.tb-cur-txt b');
  const curLbl = q('.tb-cur-txt small');
  const queueEl = q('.tb-queue');
  const meter = q('.tb-meter');
  const fill = q('.tb-meter-fill');
  const fxEl = q('.tb-fx');
  const dur = (ms) => ms / rt.speed;

  const anim = (el, frames, ms, easing = 'cubic-bezier(.2,.8,.2,1)') =>
    el.animate(frames, { duration: dur(ms), easing, fill: 'forwards' }).finished.then(() => rt.guard());

  const hud = {
    show() { top.hidden = false; queueEl.hidden = false; meter.hidden = false; },
    setTurn(k, person, queue = [], label = '지금 차례') {
      turnB.textContent = String(k + 1).padStart(2, '0');
      const c = colorOf(person);
      cur.style.setProperty('--c', c);
      av.textContent = initialOf(person);
      curName.textContent = person.name;
      curLbl.textContent = label;
      cur.animate([
        { transform: 'translateX(-30px) scale(.85)', opacity: 0 },
        { transform: 'translateX(4px) scale(1.06)', opacity: 1, offset: 0.6 },
        { transform: 'none', opacity: 1 },
      ], { duration: dur(420), easing: 'ease-out' });
      turnB.animate([{ transform: 'scale(1.6)' }, { transform: 'scale(1)' }], { duration: dur(350), easing: 'cubic-bezier(.3,1.6,.5,1)' });
      queueEl.innerHTML = queue.length
        ? `<small>NEXT</small>${queue.map((p, i) => `${i ? '<span class="tb-arrow">▸</span>' : ''}<span class="tb-q" style="--c:${colorOf(p)}"><i>${esc(initialOf(p))}</i><span>${esc(p.name)}</span></span>`).join('')}`
        : '';
    },
    setLabel(text) { curLbl.textContent = text; },
    setTension(v) {
      fill.style.height = `${Math.round(clamp(v, 0.04, 1) * 100)}%`;
      fill.style.setProperty('--full', `${meter.clientHeight}px`);
      meter.classList.toggle('hot', v > 0.72);
    },
    bump() {
      meter.animate([{ transform: 'translateY(-50%) scale(1)' }, { transform: 'translateY(-50%) scale(1.25,1.08)' }, { transform: 'translateY(-50%) scale(1)' }], { duration: dur(300) });
    },
    clearFx() { fxEl.innerHTML = ''; },

    /** 가운데 카드 연출 */
    async card(emoji, title, sub = '', ms = 1500, glow = 'rgba(123,107,255,.6)') {
      const el = document.createElement('div');
      el.className = 'tb-card';
      el.style.setProperty('--g', glow);
      el.innerHTML = `<div class="e">${emoji}</div><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}`;
      fxEl.appendChild(el);
      try {
        await anim(el, [
          { opacity: 0, transform: 'translate(-50%,-50%) scale(.4) rotate(-8deg)' },
          { opacity: 1, transform: 'translate(-50%,-50%) scale(1.08) rotate(2deg)', offset: 0.16 },
          { opacity: 1, transform: 'translate(-50%,-50%) scale(1) rotate(0)', offset: 0.26 },
          { opacity: 1, transform: 'translate(-50%,-50%) scale(1.02)', offset: 0.84 },
          { opacity: 0, transform: 'translate(-50%,-62%) scale(.9)' },
        ], ms);
      } finally { el.remove(); }
    },

    /** 이모지 파티클 (DOM) */
    pop(emoji, { x = 50, y = 50, dx = 0, dy = -80, size = 30, ms = 1100, rot = 0, delay = 0 } = {}) {
      const el = document.createElement('div');
      el.className = 'tb-pop';
      el.textContent = emoji;
      el.style.left = `${x}%`;
      el.style.top = `${y}%`;
      el.style.fontSize = `${size}px`;
      fxEl.appendChild(el);
      const a = el.animate([
        { transform: 'translate(-50%,-50%) scale(.2)', opacity: 0 },
        { transform: 'translate(-50%,-50%) scale(1.2)', opacity: 1, offset: 0.15 },
        { transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(1) rotate(${rot}deg)`, opacity: 0 },
      ], { duration: dur(ms), delay: dur(delay), easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' });
      a.finished.then(() => el.remove(), () => el.remove());
    },

    /** 차례 이벤트(순서 변경) 연출 */
    async turnEvent(ev, actor) {
      const d = TURN_EVENTS[ev.type];
      const other = ev.otherPerson?.name ?? '';
      let sub = d.sub;
      if (ev.type === 'angel') sub = `${other} 보호! 차례가 ${actor.name}에게 넘어간다`;
      if (ev.type === 'skip') sub = `${other} 통과~ ${actor.name} 차례!`;
      if (ev.type === 'double') sub = `${actor.name}, 한 번 더!`;
      if (ev.type === 'reverse') sub = `반대 방향으로! 다음은 ${actor.name}`;
      if (ev.type === 'angel') {
        for (let i = 0; i < 10; i++) hud.pop(i % 3 ? '✨' : '🪶', { x: 30 + rnd() * 40, y: 25 + rnd() * 30, dx: (rnd() - 0.5) * 120, dy: 60 + rnd() * 60, size: 18 + rnd() * 14, delay: i * 60, ms: 1400 });
        beep(1046, 0.12, 0.08); setTimeout(() => beep(1318, 0.2, 0.08), dur(120));
      } else if (ev.type === 'reverse') {
        hud.pop('🔄', { x: 50, y: 44, dy: 0, size: 120, rot: 540, ms: 1200 });
        beep(520, 0.08, 0.1); setTimeout(() => beep(390, 0.12, 0.1), dur(110));
      } else if (ev.type === 'double') {
        hud.pop('×2', { x: 72, y: 30, dy: -20, size: 64, rot: 12, ms: 1200 });
        tick(0.4);
      } else {
        hud.pop('💨', { x: 40, y: 50, dx: 160, dy: -10, size: 50, ms: 900 });
        tick(0.3);
      }
      await hud.card(d.emoji, d.title, sub, 1700, ev.type === 'angel' ? 'rgba(255,220,120,.7)' : 'rgba(41,211,255,.55)');
    },

    /** 분위기 연출 (결과에 영향 없음). blind 는 반환된 함수로 해제 */
    async flair(kind, person) {
      const name = person.name;
      if (kind === 'hesitate') {
        hud.setLabel('망설이는 중…');
        const big = document.createElement('div');
        big.className = 'tb-big';
        fxEl.appendChild(big);
        try {
          for (const n of ['3', '2', '1']) {
            big.textContent = n;
            beep(n === '1' ? 880 : 660, 0.12, 0.12);
            await anim(big, [
              { opacity: 0, transform: 'translate(-50%,-50%) scale(2.2)' },
              { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.3 },
              { opacity: 0, transform: 'translate(-50%,-50%) scale(.7)' },
            ], 640);
          }
        } finally { big.remove(); }
        hud.pop('😰', { x: 50, y: 40, dy: -40, size: 60, ms: 900 });
        hud.setLabel('지금 차례');
        return null;
      }
      if (kind === 'pray') {
        for (let i = 0; i < 12; i++) hud.pop(i % 2 ? '✨' : '⭐', { x: 50 + (rnd() - 0.5) * 40, y: 50 + (rnd() - 0.5) * 20, dx: (rnd() - 0.5) * 140, dy: -60 - rnd() * 90, size: 14 + rnd() * 16, delay: i * 70, ms: 1300 });
        beep(784, 0.25, 0.06); setTimeout(() => beep(988, 0.3, 0.06), dur(220));
        await hud.card('🙏', `${name}의 간절한 기도`, '제발… 제발 이번만은…', 1700, 'rgba(255,230,150,.6)');
        return null;
      }
      if (kind === 'cheer') {
        const em = ['📣', '🎉', '👏', '🙌', '🥁', '🎺', '💃', '🕺'];
        for (let i = 0; i < 14; i++) hud.pop(em[i % em.length], { x: 6 + i * 6.6, y: 98, dy: -70 - rnd() * 60, size: 26 + rnd() * 10, delay: i * 50, ms: 1500, rot: (rnd() - 0.5) * 40 });
        for (let i = 0; i < 4; i++) setTimeout(() => tick(0.35), dur(i * 160));
        await hud.card('📣', '응원단 등장!', `${name} 파이팅! 할 수 있다!`, 1600, 'rgba(255,120,200,.6)');
        return null;
      }
      if (kind === 'blind') {
        const dark = document.createElement('div');
        dark.className = 'tb-dark';
        fxEl.appendChild(dark);
        await anim(dark, [{ opacity: 0 }, { opacity: 1 }], 400);
        hud.pop('🙈', { x: 50, y: 46, dy: -10, size: 70, ms: 1300 });
        await hud.card('🙈', '눈 감고 도전!', `${name}, 앞이 안 보인다…`, 1400, 'rgba(0,0,0,.6)');
        return async () => {
          await anim(dark, [{ opacity: 1 }, { opacity: 0 }], 400);
          dark.remove();
        };
      }
      return null;
    },
  };
  return hud;
}

/** 쿵쾅 심장 소리 */
export function heartbeat(volume = 0.2) {
  thud(volume);
  setTimeout(() => thud(volume * 0.75), 170);
}
