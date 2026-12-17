-- 열린 방 수 통계 (첫 화면 표시용). SQL Editor 에서 이 파일만 실행하면 된다 (여러 번 실행해도 안전).
-- 방 코드, 이름, 토큰 같은 개인 정보는 돌려주지 않고 숫자만 돌려준다.
--   open    : 닫히지 않은 방 (진행자가 창을 그냥 닫은 방 포함, 하루 지나면 자동 삭제)
--   live    : 진행자 화면이 최근 3분 안에 응답한 방 (지금 실제로 진행 중인 방)
--   players : 최근 35초 안에 확인 요청을 보낸 참가자 수 (지금 접속 중)
create or replace function public.rg_stats()
returns json
language sql stable security definer set search_path = public
as $$
  select json_build_object(
    'open',    (select count(*) from rg_rooms where phase <> 'closed'),
    'live',    (select count(*) from rg_rooms where phase <> 'closed' and updated_at > now() - interval '3 minutes'),
    'players', (select count(*) from rg_players p join rg_rooms r on r.code = p.room_code
                where r.phase <> 'closed' and not p.kicked and p.last_seen > now() - interval '35 seconds')
  );
$$;

revoke all on function public.rg_stats() from public;
grant execute on function public.rg_stats() to anon, authenticated;
