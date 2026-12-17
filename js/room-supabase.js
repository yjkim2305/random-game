// QR 방: Supabase (DB 함수 + 폴링).
// Realtime 대신 폴링을 쓰는 이유: 무료 플랜 Realtime은 초당 메시지 100개 한도라
// 방장이 100명에게 한 번 보내기만 해도 한도에 닿는다. 폴링은 이 한도와 무관하다.
// 모든 호출은 supabase/schema.sql 의 RPC 함수로만 한다.

import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { makeCode, uid } from './util.js';

const HOST_KEY = 'rg-supabase-host';
const HOST_POLL_MS = 2000;
const GUEST_POLL_MS = 2500;

async function rpc(fn, args) {
  const headers = { 'Content-Type': 'application/json', apikey: SUPABASE_KEY };
  // 예전 anon 키(JWT)는 Authorization 헤더도 필요. 새 publishable 키(sb_...)는 apikey만.
  if (!SUPABASE_KEY.startsWith('sb_')) headers.Authorization = `Bearer ${SUPABASE_KEY}`;
  const res = await fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(args),
    cache: 'no-store',
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const err = new Error(data?.message || `HTTP ${res.status}`);
    err.status = res.status;
    err.code = data?.code;
    throw err;
  }
  return data;
}

function setupHint(err) {
  if (err.status === 404 || err.code === 'PGRST202') return 'Supabase에 함수가 없습니다. supabase/schema.sql 을 SQL Editor에서 실행했는지 확인해 주세요.';
  if (err.status === 401 || err.status === 403) return 'Supabase 키가 올바르지 않습니다. js/config.js 를 확인해 주세요.';
  return `Supabase 연결 실패: ${err.message}`;
}

export class SupabaseHostRoom {
  constructor({ onChange = () => {}, onError = () => {} } = {}) {
    this.onChange = onChange;
    this.onError = onError;
    this.transport = 'Supabase';
    this.players = [];
    this.code = null;
    this.token = null;
    this.timer = null;
    this.failures = 0;
    this.sig = '';
    this.queue = Promise.resolve();
    this.lastState = '';
  }

  async open() {
    // 새로고침해도 같은 방을 이어서 쓴다 (탭을 닫으면 sessionStorage도 사라짐)
    try {
      const saved = JSON.parse(sessionStorage.getItem(HOST_KEY) || 'null');
      if (saved?.code && saved?.token) {
        this.code = saved.code;
        this.token = saved.token;
        await this._refresh(true);
        this._start();
        return this.code;
      }
    } catch {
      sessionStorage.removeItem(HOST_KEY);
    }

    let lastErr;
    for (let i = 0; i < 5; i++) {
      const code = makeCode();
      const token = uid(40);
      try {
        const created = await rpc('rg_create_room', { p_code: code, p_token: token });
        if (created) {
          this.code = code;
          this.token = token;
          sessionStorage.setItem(HOST_KEY, JSON.stringify({ code, token }));
          this._start();
          return code;
        }
      } catch (err) {
        lastErr = err;
        break;
      }
    }
    throw new Error(lastErr ? setupHint(lastErr) : '방을 만들지 못했습니다. 다시 시도해 주세요.');
  }

  _start() {
    clearInterval(this.timer);
    this.timer = setInterval(() => this._refresh().catch(() => {}), HOST_POLL_MS);
  }

  async _refresh(throwOnError = false) {
    try {
      const rows = await rpc('rg_list_players', { p_code: this.code, p_token: this.token });
      if (this.failures >= 3) this.onError('서버 연결이 복구되었습니다.');
      this.failures = 0;
      const list = (rows || []).map((r) => ({ id: r.client_id, name: r.name, online: r.online }));
      const sig = JSON.stringify(list);
      if (sig !== this.sig) {
        this.sig = sig;
        this.players = list;
        this.onChange();
      }
    } catch (err) {
      if (throwOnError) throw err;
      this.failures++;
      if (this.failures === 3) this.onError('서버 연결이 불안정합니다. 다시 연결하는 중…');
    }
  }

  _setState(phase, game = null, winner = null) {
    const key = JSON.stringify([phase, game, winner?.id]);
    if (phase !== 'result' && key === this.lastState) return this.queue;
    this.lastState = key;
    // 순서가 뒤바뀌지 않도록 한 줄로 보낸다
    this.queue = this.queue.then(() => rpc('rg_set_state', {
      p_code: this.code,
      p_token: this.token,
      p_phase: phase,
      p_game: game,
      p_winner_id: winner?.id ?? null,
      p_winner_name: winner?.name ?? null,
    })).catch((err) => this.onError(setupHint(err)));
    return this.queue;
  }

  list() {
    return this.players;
  }

  remove(id) {
    this.players = this.players.filter((p) => p.id !== id);
    this.sig = JSON.stringify(this.players);
    this.onChange();
    rpc('rg_kick', { p_code: this.code, p_token: this.token, p_client_id: id }).catch((err) => this.onError(setupHint(err)));
  }

  setPhase(phase, game = null) {
    this._setState(phase, game);
  }

  sendResult(winner) {
    const game = JSON.parse(this.lastState || '[]')[1] ?? null;
    this._setState('result', game, winner);
  }

  close() {
    clearInterval(this.timer);
    sessionStorage.removeItem(HOST_KEY);
    if (this.code) this._setState('closed');
  }
}

/**
 * 참가자. handlers:
 *  onJoined(name, phase, game) onPhase(phase, game) onResult(win, winnerName)
 *  onError(message)  onNotFound()  onKicked()  onClosed()  onDisconnect(reason)
 */
export class SupabaseGuest {
  constructor(code, clientId, handlers) {
    this.code = code;
    this.clientId = clientId;
    this.h = handlers;
    this.timer = null;
    this.running = false;
    this.failures = 0;
    this.phase = null;
    this.round = null;
  }

  async join(name) {
    this.stop();
    let r;
    try {
      r = await rpc('rg_join', { p_code: this.code, p_client_id: this.clientId, p_name: name });
    } catch (err) {
      return this.h.onDisconnect(err.status ? setupHint(err) : '서버에 연결할 수 없습니다. 네트워크를 확인해 주세요.');
    }
    if (!r?.ok) {
      if (r?.notFound) return this.h.onNotFound();
      if (r?.kicked) return this.h.onKicked();
      return this.h.onError(r?.error || '참가하지 못했습니다.');
    }
    this.phase = r.phase;
    this.round = null;
    this.failures = 0;
    this.running = true;
    this.h.onJoined(r.name, r.phase, r.game);
    this._schedule(300);
  }

  _schedule(ms = GUEST_POLL_MS + Math.random() * 600) { // 100명이 같은 순간에 몰리지 않게 흩뿌림
    clearTimeout(this.timer);
    if (this.running) this.timer = setTimeout(() => this._poll(), ms);
  }

  async _poll() {
    if (!this.running) return;
    let s;
    try {
      s = await rpc('rg_poll', { p_code: this.code, p_client_id: this.clientId });
      this.failures = 0;
    } catch {
      this.failures++;
      if (this.failures >= 5) {
        this.stop();
        return this.h.onDisconnect('서버 연결이 끊겼습니다.');
      }
      return this._schedule(GUEST_POLL_MS * 1.5);
    }
    if (!this.running) return;
    if (!s.exists) { this.stop(); return this.h.onClosed(); }
    if (s.kicked || !s.joined) { this.stop(); return this.h.onKicked(); }

    if (s.phase === 'result') {
      if (s.round !== this.round) {
        this.round = s.round;
        this.phase = s.phase;
        this.h.onResult(s.win, s.winnerName);
      }
    } else if (s.phase !== this.phase) {
      this.phase = s.phase;
      this.h.onPhase(s.phase, s.game);
    }
    this._schedule();
  }

  /** 화면이 다시 켜졌을 때 바로 확인 */
  wake() {
    if (this.running) this._schedule(0);
  }

  get active() {
    return this.running;
  }

  stop() {
    this.running = false;
    clearTimeout(this.timer);
  }
}
