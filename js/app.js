import { GAMES } from './games/index.js';
import { createHostRoom, getRoomStats } from './room.js';
import { esc, uid } from './util.js';
import { confetti } from './fx.js';

const $app = document.getElementById('app');
const MANUAL_KEY = 'rg-manual-players';
const MAX_NAME = 20;
const MAX_PLAYERS = 200;

// 직접 입력 화면의 그룹 자동추가 버튼. 그룹을 늘리려면 여기에 추가한다.
const PRESETS = [
  {
    label: '5그룹 자동추가',
    names: [...Array.from({ length: 12 }, (_, i) => `${43 + i}남`), '편집'], // 43남 ~ 54남, 편집
  },
];

const state = {
  mode: null,          // 'manual' | 'qr'
  manual: loadManual(),
  room: null,          // QR 방 (room.js)
  excluded: new Set(), // '당첨자 빼고 다시'로 제외된 참가자 id
  cleanup: null,       // 현재 게임 정리 함수
  lastGame: null,
};

/* ---------- 공통 ---------- */

function loadManual() {
  try {
    const list = JSON.parse(localStorage.getItem(MANUAL_KEY));
    return Array.isArray(list) ? list.filter((p) => p && p.id && p.name) : [];
  } catch {
    return [];
  }
}

function saveManual() {
  localStorage.setItem(MANUAL_KEY, JSON.stringify(state.manual));
}

function allPlayers() {
  return state.mode === 'qr' && state.room ? state.room.list() : state.manual;
}

function pool() {
  return allPlayers().filter((p) => !state.excluded.has(p.id));
}

function show(html) {
  state.cleanup?.();
  state.cleanup = null;
  $app.innerHTML = html;
  window.scrollTo(0, 0);
}

const $ = (sel) => $app.querySelector(sel);

let toastTimer;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
}

function topbar(title, backLabel, backFn) {
  queueMicrotask(() => $('#back')?.addEventListener('click', backFn));
  return `
    <div class="topbar">
      <button class="btn ghost small" id="back">← ${esc(backLabel)}</button>
      <h2>${title}</h2>
    </div>`;
}

function leaveRoom() {
  state.room?.close();
  state.room = null;
}

window.addEventListener('beforeunload', (e) => {
  if (state.room && state.room.list().length) {
    e.preventDefault();
    e.returnValue = '';
  }
});

/* ---------- 홈 ---------- */

function home() {
  leaveRoom();
  state.mode = null;
  state.excluded.clear();
  show(`
    <header class="hero">
      <div class="hero-icon">🎲</div>
      <h1>랜덤 선택 게임</h1>
      <p>여러 명 중 한 명을 공정하게 뽑아요</p>
    </header>
    <div class="mode-grid">
      <button class="mode-card" data-mode="manual">
        <span class="mode-icon">✍️</span>
        <strong>직접 입력</strong>
        <span>참가자 이름이나 인원 수를 입력하고 바로 게임 시작</span>
      </button>
      <button class="mode-card" data-mode="qr">
        <span class="mode-icon">📱</span>
        <strong>QR 참가</strong>
        <span>QR 코드를 띄우고, 스캔해서 들어온 사람들로 게임 시작</span>
      </button>
    </div>
    <p class="room-stats" id="room-stats" hidden></p>
  `);
  $app.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => (btn.dataset.mode === 'manual' ? manualSetup() : qrLobby()));
  });
  watchRoomStats();
}

/** 첫 화면에 열린 QR 방 수 표시 (30초마다, 화면이 보일 때만) */
let statsTimer = 0;
function watchRoomStats() {
  clearTimeout(statsTimer);
  const el = $('#room-stats');
  if (!el) return;
  const tick = async () => {
    if (!el.isConnected) return;
    if (document.visibilityState !== 'hidden') {
      try {
        const st = await getRoomStats();
        if (!st || !el.isConnected) return;
        el.innerHTML = `<span class="dot ${st.live ? 'on' : ''}"></span>지금 진행 중인 QR 방 <b>${st.live}</b>개 · 접속 중 <b>${st.players}</b>명`
          + (st.open > st.live ? ` <small>(닫히지 않은 방 ${st.open}개)</small>` : '');
        el.hidden = false;
      } catch (err) {
        if (err.status === 404 || err.code === 'PGRST202') { el.hidden = true; return; } // stats.sql 미실행
      }
    }
    statsTimer = setTimeout(tick, 30000);
  };
  tick();
}

/* ---------- 모드 1: 직접 입력 ---------- */

function manualSetup() {
  state.mode = 'manual';
  show(`
    ${topbar('참가자 입력', '처음으로', home)}
    <section class="panel">
      <label class="label" for="names">이름 입력 <small>줄바꿈 또는 쉼표로 구분</small></label>
      <textarea id="names" rows="4" placeholder="홍길동, 김철수&#10;이영희"></textarea>
      <div class="row end"><button class="btn" id="add">추가</button></div>
      <div class="divider"><span>또는</span></div>
      <label class="label" for="count">인원 수로 만들기</label>
      <div class="row">
        <input id="count" type="number" min="2" max="${MAX_PLAYERS}" placeholder="예: 10" inputmode="numeric">
        <button class="btn" id="gen">1번 ~ N번 생성</button>
      </div>
      <div class="divider"><span>또는</span></div>
      <label class="label">그룹 자동추가</label>
      <div class="row wrap">
        ${PRESETS.map((p, i) => `<button class="btn" data-preset="${i}" title="${esc(p.names.join(', '))}">👥 ${esc(p.label)}</button>`).join('')}
      </div>
    </section>
    <section class="panel">
      <div class="panel-head">
        <h3>참가자 <span class="badge" id="cnt">0</span></h3>
        <button class="btn ghost small" id="clear">전체 삭제</button>
      </div>
      <ul class="chips" id="list"></ul>
    </section>
    <div class="actions"><button class="btn primary big" id="next">게임 선택 →</button></div>
  `);

  const renderList = () => {
    $('#cnt').textContent = state.manual.length;
    $('#list').innerHTML = state.manual.length
      ? state.manual.map((p) => `
          <li class="chip">${esc(p.name)}<button class="chip-x" data-id="${esc(p.id)}" aria-label="삭제">×</button></li>`).join('')
      : '<li class="empty">아직 참가자가 없습니다.</li>';
  };

  const addNames = (names) => {
    const existing = new Set(state.manual.map((p) => p.name));
    let skipped = 0;
    for (const raw of names) {
      const name = raw.trim().slice(0, MAX_NAME);
      if (!name) continue;
      if (existing.has(name) || state.manual.length >= MAX_PLAYERS) { skipped++; continue; }
      existing.add(name);
      state.manual.push({ id: uid(), name });
    }
    if (skipped) toast(`중복되었거나 최대 인원을 넘은 ${skipped}개는 건너뛰었습니다.`);
    saveManual();
    renderList();
  };

  $('#add').addEventListener('click', () => {
    addNames($('#names').value.split(/[\n,]/));
    $('#names').value = '';
    $('#names').focus();
  });
  $('#names').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('#add').click();
  });
  $('#gen').addEventListener('click', () => {
    const n = Number($('#count').value);
    if (!Number.isInteger(n) || n < 2 || n > MAX_PLAYERS) return toast(`2 ~ ${MAX_PLAYERS} 사이 숫자를 입력해 주세요.`);
    state.manual = Array.from({ length: n }, (_, i) => ({ id: uid(), name: `${i + 1}번` }));
    saveManual();
    renderList();
  });
  $app.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = PRESETS[Number(btn.dataset.preset)];
      const before = state.manual.length;
      addNames(preset.names);
      const added = state.manual.length - before;
      if (added) toast(`${preset.label}: ${added}명 추가했습니다.`);
    });
  });
  $('#list').addEventListener('click', (e) => {
    const id = e.target.closest('.chip-x')?.dataset.id;
    if (!id) return;
    state.manual = state.manual.filter((p) => p.id !== id);
    state.excluded.delete(id);
    saveManual();
    renderList();
  });
  $('#clear').addEventListener('click', () => {
    if (!state.manual.length || !confirm('참가자를 모두 삭제할까요?')) return;
    state.manual = [];
    state.excluded.clear();
    saveManual();
    renderList();
  });
  $('#next').addEventListener('click', () => {
    if (state.manual.length < 2) return toast('참가자가 2명 이상 필요합니다.');
    gameSelect();
  });

  renderList();
}

/* ---------- 모드 2: QR 참가 ---------- */

function joinUrl() {
  const url = new URL('join.html', location.href);
  url.searchParams.set('room', state.room.code);
  return url.toString();
}

function qrSvg(text) {
  if (typeof qrcode === 'undefined') return '<p class="muted">QR 라이브러리를 불러오지 못했습니다.</p>';
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
}

async function qrLobby() {
  state.mode = 'qr';
  if (state.room) return renderLobby();

  show('<div class="center"><div class="spinner"></div><p>방을 만드는 중…</p></div>');
  const room = createHostRoom({
    onChange: refreshPlayers,
    onError: toast,
    onIdleClose: () => {
      if (state.room !== room) return;
      state.room = null;
      home();
      toast('1시간 동안 활동이 없어 QR 방을 자동으로 닫았습니다.');
    },
  });
  try {
    await room.open();
    state.room = room;
    renderLobby();
  } catch (err) {
    show(`
      ${topbar('QR 참가', '처음으로', home)}
      <div class="panel center">
        <p class="error">${esc(err.message)}</p>
        <button class="btn primary" id="retry">다시 시도</button>
      </div>`);
    $('#retry').addEventListener('click', qrLobby);
  }
}

function renderLobby() {
  room().setPhase('lobby');
  const url = joinUrl();
  show(`
    ${topbar('QR 참가', '처음으로', () => {
      if (!state.room.list().length || confirm('방을 닫고 처음으로 돌아갈까요? 참가자 연결이 끊어집니다.')) home();
    })}
    <div class="lobby">
      <section class="panel qr-panel">
        <button class="qr qr-btn" id="qr-zoom" title="크게 보기">${qrSvg(url)}</button>
        <p class="room-code">방 코드 <strong>${esc(state.room.code)}</strong></p>
        <button class="btn" id="qr-zoom-btn">🔍 QR 크게 보기</button>
        <div class="row">
          <input class="url" value="${esc(url)}" readonly>
          <button class="btn small" id="copy">복사</button>
        </div>
        <p class="muted small">휴대폰 카메라로 QR을 스캔해 참가하세요.</p>
        <p class="muted small">연결 방식: ${esc(state.room.transport || '')}</p>
      </section>
      <section class="panel">
        <div class="panel-head">
          <h3>참가자 <span class="badge" data-count>0</span></h3>
        </div>
        <ul class="chips" id="players"></ul>
      </section>
    </div>
    <div class="actions"><button class="btn primary big" id="next">게임 선택 →</button></div>
    <div class="qr-full" id="qr-full" hidden>
      <div class="qr-full-box">
        <div class="qr qr-big">${qrSvg(url)}</div>
        <div class="qr-full-side">
          <p class="qr-full-title">📱 QR을 찍어 참가하세요</p>
          <p class="room-code big">방 코드 <strong>${esc(state.room.code)}</strong></p>
          <p class="qr-full-count">참가자 <strong data-count>0</strong>명</p>
          <button class="btn" id="qr-close">닫기 (Esc)</button>
        </div>
      </div>
    </div>
  `);
  const full = $('#qr-full');
  const openFull = () => { full.hidden = false; };
  const closeFull = () => { full.hidden = true; };
  $('#qr-zoom').addEventListener('click', openFull);
  $('#qr-zoom-btn').addEventListener('click', openFull);
  $('#qr-close').addEventListener('click', closeFull);
  full.addEventListener('click', (e) => { if (e.target === full) closeFull(); });
  const onKey = (e) => {
    if (!full.isConnected) return document.removeEventListener('keydown', onKey);
    if (e.key === 'Escape') closeFull();
  };
  document.addEventListener('keydown', onKey);
  $('#copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast('링크를 복사했습니다.');
    } catch {
      $('.url').select();
    }
  });
  $('#players').addEventListener('click', (e) => {
    const id = e.target.closest('.chip-x')?.dataset.id;
    if (id && confirm('이 참가자를 내보낼까요?')) state.room.remove(id);
  });
  $('#next').addEventListener('click', () => {
    if (state.room.list().length < 2) return toast('참가자가 2명 이상 필요합니다.');
    gameSelect();
  });
  refreshPlayers();
}

function room() {
  return state.room;
}

/** 참가자 입·퇴장 시 화면의 목록과 인원 수만 갱신 */
function refreshPlayers() {
  if (state.mode !== 'qr' || !state.room) return;
  const list = state.room.list();
  for (const id of state.excluded) if (!list.some((p) => p.id === id)) state.excluded.delete(id);

  $app.querySelectorAll('[data-count]').forEach((el) => { el.textContent = list.length; });
  $app.querySelectorAll('[data-pool]').forEach((el) => { el.textContent = pool().length; });

  const ul = $('#players');
  if (ul) {
    ul.innerHTML = list.length
      ? list.map((p) => `
          <li class="chip ${p.online ? '' : 'offline'}" title="${p.online ? '' : '연결 끊김'}">
            ${esc(p.name)}<button class="chip-x" data-id="${esc(p.id)}" aria-label="내보내기">×</button>
          </li>`).join('')
      : '<li class="empty">QR을 스캔해 들어오는 사람을 기다리는 중…</li>';
  }
  updateGameCards();
}

/* ---------- 게임 선택 ---------- */

function setupScreen() {
  return state.mode === 'qr' ? qrLobby() : manualSetup();
}

function gameSelect() {
  state.room?.setPhase('lobby');
  const excludedCount = state.excluded.size;
  show(`
    ${topbar('게임 선택', state.mode === 'qr' ? '대기실' : '참가자 입력', setupScreen)}
    <p class="summary">
      참가 인원 <strong data-pool>${pool().length}</strong>명
      ${excludedCount ? `<span class="muted">(당첨 제외 ${excludedCount}명)</span> <button class="btn ghost small" id="reset-ex">제외 초기화</button>` : ''}
    </p>
    ${GAMES.length ? `<div class="game-grid">
      ${GAMES.map((g) => `
        <button class="game-card" data-game="${esc(g.id)}" data-min="${g.minPlayers || 2}">
          <span class="game-icon">${g.icon || '🎮'}</span>
          <strong>${esc(g.name)}</strong>
          <span class="muted">${esc(g.description || '')}</span>
          <span class="game-min">${g.minPlayers || 2}명 이상</span>
        </button>`).join('')}
    </div>` : '<div class="panel center muted">등록된 게임이 없습니다.</div>'}
  `);
  $('#reset-ex')?.addEventListener('click', () => {
    state.excluded.clear();
    gameSelect();
  });
  $app.querySelectorAll('[data-game]').forEach((btn) => {
    btn.addEventListener('click', () => play(GAMES.find((g) => g.id === btn.dataset.game)));
  });
  updateGameCards();
}

function updateGameCards() {
  const n = pool().length;
  $app.querySelectorAll('[data-game]').forEach((btn) => {
    btn.disabled = n < Number(btn.dataset.min);
  });
}

/* ---------- 게임 진행 ---------- */

function play(game) {
  const players = pool();
  const min = game.minPlayers || 2;
  if (players.length < min) {
    toast(`${game.name}은(는) ${min}명 이상 필요합니다.`);
    return gameSelect();
  }
  state.lastGame = game;
  state.room?.setPhase('playing', game.name);

  show(`
    ${topbar(`${game.icon || '🎮'} ${esc(game.name)}`, '게임 선택', gameSelect)}
    <div class="stage" id="stage"></div>
  `);

  let done = false;
  const cleanup = game.mount($('#stage'), {
    participants: players.map(({ id, name }) => ({ id, name })),
    finish(winner) {
      if (done || !winner) return;
      done = true;
      result(winner);
    },
  });
  state.cleanup = typeof cleanup === 'function' ? cleanup : null;
}

/* ---------- 결과 ---------- */

function result(winner) {
  state.room?.sendResult(winner);
  show(`
    <div class="result">
      <div class="result-burst">🎉</div>
      <p class="muted">${esc(state.lastGame?.name || '')} 당첨자</p>
      <div class="winner">${esc(winner.name)}</div>
    </div>
    <div class="actions col">
      <button class="btn primary big" id="again">🔁 같은 게임 다시</button>
      <button class="btn big" id="exclude">🙅 당첨자 빼고 다시</button>
      <button class="btn big" id="exclude-select">🙅🎮 당첨자 빼고 다른 게임 선택</button>
      <button class="btn big" id="select">🎮 다른 게임 선택</button>
      <button class="btn ghost" id="home">처음으로</button>
    </div>
  `);
  state.cleanup = confetti();
  $('#again').addEventListener('click', () => play(state.lastGame));
  $('#exclude').addEventListener('click', () => {
    state.excluded.add(winner.id);
    play(state.lastGame);
  });
  $('#exclude-select').addEventListener('click', () => {
    state.excluded.add(winner.id);
    gameSelect();
  });
  $('#select').addEventListener('click', gameSelect);
  $('#home').addEventListener('click', () => {
    if (state.mode !== 'qr' || confirm('방을 닫고 처음으로 돌아갈까요?')) home();
  });
}

home();
