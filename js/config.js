// QR 참가 모드 설정.
// Supabase 대시보드 → Project Settings → API 에서 복사해 넣는다.
//   SUPABASE_URL : Project URL (예: https://abcdefgh.supabase.co)
//   SUPABASE_KEY : anon public 키 또는 publishable 키 (sb_publishable_...)
// 이 키는 원래 브라우저에 공개되는 키라서 GitHub에 올려도 된다. (service_role / secret 키는 절대 넣지 말 것)
// 둘 다 비워 두면 Supabase 대신 PeerJS(서버 없는 P2P)로 동작한다.
// 먼저 supabase/schema.sql 을 SQL Editor 에서 실행해야 한다.

export const SUPABASE_URL = 'https://cdueuwpoboukjyrgucqu.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_LphwEzd9dqayBWCGjZhitQ_J_hDnJns';
