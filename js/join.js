// QR로 들어온 참가자 화면 (연결 방식은 room.js 가 정한다)
import { createGuest } from './room.js';
import { esc, uid } from './util.js';

const $root = document.getElementById('join');
const roomCode = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const CLIENT_KEY = 'rg-client-id';
const NAME_KEY = 'rg-client-name';
const clientId = localStorage.getItem(CLIENT_KEY) || uid(16);
localStorage.setItem(CLIENT_KEY, clientId);

let myName = '';

function render(html) {
  $root.innerHTML = html;
}

function header() {
  return `<header class="hero small"><div class="hero-icon">🎲</div><h1>랜덤 선택 게임</h1><p>방 코드 <strong>${esc(roomCode)}</strong></p></header>`;
}

function formScreen(error = '') {
  render(`
    ${header()}
    <form class="panel" id="form">
      <label class="label" for="name">이름</label>
      <input id="name" maxlength="20" autocomplete="nickname" placeholder="게임에 표시될 이름" value="${esc(localStorage.getItem(NAME_KEY) || '')}">
      ${error ? `<p class="error">${esc(error)}</p>` : ''}
      <button class="btn primary big" type="submit">참가하기</button>
    </form>
  `);
  const input = document.getElementById('name');
  input.focus();
  document.getElementById('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return input.focus();
    myName = name;
    localStorage.setItem(NAME_KEY, name);
    connect();
  });
}

/** title/body 는 HTML로 들어가므로 외부 값은 호출하는 쪽에서 esc() 해서 넘긴다 */
function messageScreen(icon, title, body = '', action = null) {
  render(`
    ${header()}
    <div class="panel center status">
      <div class="status-icon">${icon}</div>
      <h2>${title}</h2>
      ${body ? `<p class="muted">${body}</p>` : ''}
      ${action ? `<button class="btn primary" id="action">${esc(action.label)}</button>` : ''}
    </div>
  `);
  if (action) document.getElementById('action').addEventListener('click', action.fn);
}

function waitingScreen(phase, game) {
  if (phase === 'playing') {
    return messageScreen('🎲', `${esc(game || '게임')} 진행 중…`, '방장 화면을 확인하세요!');
  }
  messageScreen('✅', `${esc(myName)}님, 참가 완료!`, '방장이 게임을 시작할 때까지 기다려 주세요.');
}

function resultScreen(win, winnerName) {
  if (win) {
    render(`${header()}<div class="panel center status win"><div class="status-icon">🎉</div><h2>당첨!</h2><p>${esc(myName)}님이 뽑혔습니다!</p></div>`);
    navigator.vibrate?.([200, 100, 200, 100, 400]);
  } else {
    messageScreen('🍀', '아쉽게도 꽝', `당첨자: <strong>${esc(winnerName)}</strong>`);
  }
}

const guest = createGuest(roomCode, clientId, {
  onJoined(name, phase, game) {
    myName = name;
    waitingScreen(phase, game);
  },
  onPhase: waitingScreen,
  onResult: resultScreen,
  onError: (message) => formScreen(message),
  onNotFound: () => messageScreen('🔍', '방을 찾을 수 없습니다', '방장 화면이 열려 있는지, QR이 최신인지 확인해 주세요.', { label: '다시 시도', fn: connect }),
  onKicked: () => messageScreen('👋', '방에서 나가졌습니다', '방장이 참가 목록에서 제외했습니다.'),
  onClosed: () => messageScreen('🚪', '방이 종료되었습니다', '참여해 주셔서 감사합니다!'),
  onDisconnect: (reason) => messageScreen('📡', '연결이 끊겼습니다', esc(reason || ''), { label: '다시 연결', fn: connect }),
});

function connect() {
  messageScreen('<div class="spinner"></div>', '연결 중…');
  guest.join(myName);
}

// 화면이 꺼졌다 켜지면 바로 상태 확인 / 재연결
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') guest.wake();
});

if (!roomCode) {
  messageScreen('❓', '잘못된 접근입니다', '방장 화면의 QR 코드를 스캔해서 들어와 주세요.');
} else {
  formScreen();
}
