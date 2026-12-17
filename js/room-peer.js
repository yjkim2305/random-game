// QR 참가 모드용 실시간 방. PeerJS(WebRTC) 사용 → 별도 서버 없이 GitHub Pages에서 동작.
// 방장 브라우저가 peer id `PEER_PREFIX + 방코드`로 열리고, 참가자는 그 id로 접속한다.
//
// 프로토콜
//   참가자 → 방장 : {type:'join', clientId, name}
//   방장 → 참가자 : {type:'joined', name, phase, game}
//                   {type:'error', message}
//                   {type:'phase', phase:'lobby'|'playing'|'result', game}
//                   {type:'result', win, winnerName, game}
//                   {type:'kicked'} | {type:'closed'}

import { makeCode } from './util.js';

export const PEER_PREFIX = 'rgame-v1-';
const MAX_NAME = 20;

export function peerErrorText(err) {
  switch (err?.type) {
    case 'browser-incompatible': return '이 브라우저는 실시간 연결(WebRTC)을 지원하지 않습니다.';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed': return '연결 서버에 접속할 수 없습니다. 네트워크를 확인해 주세요.';
    case 'peer-unavailable': return '방을 찾을 수 없습니다. 방장 화면이 열려 있는지 확인해 주세요.';
    default: return `연결 오류: ${err?.message || err?.type || '알 수 없음'}`;
  }
}

export class PeerHostRoom {
  constructor({ onChange = () => {}, onError = () => {} } = {}) {
    this.onChange = onChange;
    this.onError = onError;
    this.transport = 'P2P (PeerJS)';
    this.players = new Map(); // clientId -> {id, name, conn, online, joinedAt}
    this.phase = 'lobby';
    this.game = null;
    this.lastWinner = null;
    this.peer = null;
    this.code = null;
  }

  open(attempt = 0) {
    return new Promise((resolve, reject) => {
      if (typeof Peer === 'undefined') {
        reject(new Error('PeerJS 라이브러리를 불러오지 못했습니다.'));
        return;
      }
      const code = makeCode();
      const peer = new Peer(PEER_PREFIX + code);
      let opened = false;

      peer.on('open', () => {
        opened = true;
        this.peer = peer;
        this.code = code;
        resolve(code);
      });
      peer.on('connection', (conn) => this._accept(conn));
      peer.on('disconnected', () => {
        // 시그널링 서버와만 끊긴 상태. 기존 데이터 연결은 유지되므로 재접속만 시도.
        if (!peer.destroyed) peer.reconnect();
      });
      peer.on('error', (err) => {
        if (!opened) {
          peer.destroy();
          if (err.type === 'unavailable-id' && attempt < 3) this.open(attempt + 1).then(resolve, reject);
          else reject(new Error(peerErrorText(err)));
          return;
        }
        this.onError(peerErrorText(err));
      });
    });
  }

  _accept(conn) {
    conn.on('data', (msg) => this._onData(conn, msg));
    conn.on('close', () => {
      for (const p of this.players.values()) {
        if (p.conn === conn) {
          p.conn = null;
          p.online = false;
          this.onChange();
        }
      }
    });
    conn.on('error', () => {});
  }

  _onData(conn, msg) {
    if (!msg || typeof msg !== 'object' || msg.type !== 'join') return;
    const reply = (m) => { try { conn.send(m); } catch { /* ignore */ } };

    const clientId = String(msg.clientId || '').slice(0, 64);
    const name = String(msg.name || '').trim().slice(0, MAX_NAME);
    if (!clientId || !name) return reply({ type: 'error', message: '이름을 입력해 주세요.' });

    const existing = this.players.get(clientId);
    if (!existing && this.phase !== 'lobby') {
      return reply({ type: 'error', message: '게임이 진행 중입니다. 잠시 후 다시 시도해 주세요.' });
    }
    const dup = [...this.players.values()].some((p) => p.id !== clientId && p.name === name);
    if (dup) return reply({ type: 'error', message: '이미 사용 중인 이름입니다. 다른 이름을 써 주세요.' });

    if (existing?.conn && existing.conn !== conn) existing.conn.close();
    this.players.set(clientId, {
      id: clientId,
      name,
      conn,
      online: true,
      joinedAt: existing?.joinedAt ?? Date.now(),
    });
    reply({ type: 'joined', name, phase: this.phase, game: this.game });
    if (this.phase === 'result' && this.lastWinner) {
      reply({ type: 'result', win: this.lastWinner.id === clientId, winnerName: this.lastWinner.name, game: this.game });
    }
    this.onChange();
  }

  _send(p, msg) {
    if (p.conn?.open) {
      try { p.conn.send(msg); } catch { /* ignore */ }
    }
  }

  broadcast(msg) {
    for (const p of this.players.values()) this._send(p, msg);
  }

  /** 참가자 목록 (입장 순) */
  list() {
    return [...this.players.values()]
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map(({ id, name, online }) => ({ id, name, online }));
  }

  remove(id) {
    const p = this.players.get(id);
    if (!p) return;
    this._send(p, { type: 'kicked' });
    const conn = p.conn;
    this.players.delete(id);
    if (conn) setTimeout(() => conn.close(), 300);
    this.onChange();
  }

  setPhase(phase, game = null) {
    this.phase = phase;
    this.game = game;
    if (phase !== 'result') this.lastWinner = null;
    this.broadcast({ type: 'phase', phase, game });
  }

  sendResult(winner) {
    this.phase = 'result';
    this.lastWinner = { id: winner.id, name: winner.name };
    for (const p of this.players.values()) {
      this._send(p, { type: 'result', win: p.id === winner.id, winnerName: winner.name, game: this.game });
    }
  }

  close() {
    this.broadcast({ type: 'closed' });
    const peer = this.peer;
    this.peer = null;
    if (peer) setTimeout(() => peer.destroy(), 300);
  }
}

/** 참가자 (handlers 형식은 room-supabase.js 의 SupabaseGuest 와 같다) */
export class PeerGuest {
  constructor(code, clientId, handlers) {
    this.code = code;
    this.clientId = clientId;
    this.h = handlers;
    this.peer = null;
    this.conn = null;
    this.name = '';
    this.joined = false;
    this.ended = false;
  }

  join(name) {
    if (typeof Peer === 'undefined') return this.h.onDisconnect('연결 라이브러리를 불러오지 못했습니다. 새로고침해 주세요.');
    this.stop();
    this.name = name;
    this.ended = false;
    const peer = new Peer();
    this.peer = peer;
    peer.on('open', () => {
      const conn = peer.connect(PEER_PREFIX + this.code, { reliable: true });
      this.conn = conn;
      conn.on('open', () => conn.send({ type: 'join', clientId: this.clientId, name }));
      conn.on('data', (msg) => this._onMessage(msg));
      conn.on('close', () => this._lost());
      conn.on('error', () => this._lost());
    });
    peer.on('error', (err) => {
      if (err.type === 'peer-unavailable') {
        this.ended = true;
        this.stop();
        return this.h.onNotFound();
      }
      this._lost(peerErrorText(err));
    });
  }

  _onMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.type) {
      case 'joined':
        this.joined = true;
        this.h.onJoined(msg.name, msg.phase, msg.game);
        break;
      case 'error':
        this.ended = true;
        this.stop();
        this.h.onError(msg.message);
        break;
      case 'phase':
        if (this.joined) this.h.onPhase(msg.phase, msg.game);
        break;
      case 'result':
        if (this.joined) this.h.onResult(msg.win, msg.winnerName);
        break;
      case 'kicked':
        this.ended = true;
        this.stop();
        this.h.onKicked();
        break;
      case 'closed':
        this.ended = true;
        this.stop();
        this.h.onClosed();
        break;
    }
  }

  _lost(reason) {
    if (this.ended) return;
    this.ended = true;
    this.stop();
    this.h.onDisconnect(typeof reason === 'string' ? reason : '연결이 끊겼습니다.');
  }

  /** 화면이 다시 켜졌을 때 끊겨 있으면 재접속 */
  wake() {
    if (this.joined && !this.conn?.open && this.name) this.join(this.name);
  }

  get active() {
    return Boolean(this.conn?.open);
  }

  stop() {
    const { conn, peer } = this;
    this.conn = null;
    this.peer = null;
    try { conn?.close(); } catch { /* ignore */ }
    try { peer?.destroy(); } catch { /* ignore */ }
  }
}
