// QR 방 생성 진입점. js/config.js 에 Supabase 설정이 있으면 Supabase, 없으면 PeerJS(P2P).
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { PeerHostRoom, PeerGuest } from './room-peer.js';
import { SupabaseHostRoom, SupabaseGuest, fetchRoomStats } from './room-supabase.js';

export const useSupabase = Boolean(SUPABASE_URL && SUPABASE_KEY);

export function createHostRoom(handlers) {
  return useSupabase ? new SupabaseHostRoom(handlers) : new PeerHostRoom(handlers);
}

export function createGuest(code, clientId, handlers) {
  return useSupabase ? new SupabaseGuest(code, clientId, handlers) : new PeerGuest(code, clientId, handlers);
}

/** 열린 방 통계. Supabase 를 쓰지 않으면 null */
export function getRoomStats() {
  return useSupabase ? fetchRoomStats() : Promise.resolve(null);
}
