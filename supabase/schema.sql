-- 랜덤 선택 게임 · QR 참가용 스키마
-- Supabase 대시보드 → SQL Editor 에 전체를 붙여넣고 Run (여러 번 실행해도 안전).
--
-- 설계
--  * 테이블은 anon 이 직접 읽거나 쓸 수 없다 (RLS 켜고 정책 없음 + 권한 회수).
--  * 모든 접근은 아래 security definer 함수(RPC)로만 한다.
--  * 방장 함수는 방을 만들 때 받은 host_token 이 맞아야 동작한다 → 참가자가 결과를 조작할 수 없다.
--  * 참가자는 2~3초마다 rg_poll 로 상태를 가져간다 (Realtime 메시지 한도와 무관).

-- 기존 테이블 보호: 이 스크립트는 rg_rooms / rg_players 와 rg_* 함수만 만든다.
-- 같은 이름의 테이블이 이미 있는데 이 게임이 만든 것이 아니면, 아무것도 바꾸지 않고 중단한다.
do $$
begin
  if to_regclass('public.rg_rooms') is not null and not exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'rg_rooms' and column_name = 'host_token') then
    raise exception 'public.rg_rooms 테이블이 이미 있고 이 게임용이 아닙니다. 중단합니다.';
  end if;
  if to_regclass('public.rg_players') is not null and not exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'rg_players' and column_name = 'kicked') then
    raise exception 'public.rg_players 테이블이 이미 있고 이 게임용이 아닙니다. 중단합니다.';
  end if;
end $$;

create table if not exists public.rg_rooms (
  code        text primary key,
  host_token  text not null,
  phase       text not null default 'lobby',   -- lobby | playing | result | closed
  game        text,
  winner_id   text,
  winner_name text,
  round       int  not null default 0,          -- 결과가 나올 때마다 +1
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.rg_players (
  room_code  text not null references public.rg_rooms(code) on delete cascade,
  client_id  text not null,
  name       text not null,
  kicked     boolean not null default false,
  joined_at  timestamptz not null default now(),
  last_seen  timestamptz not null default now(),
  primary key (room_code, client_id)
);

create unique index if not exists rg_players_name_uniq
  on public.rg_players (room_code, name) where not kicked;

alter table public.rg_rooms   enable row level security;
alter table public.rg_players enable row level security;
revoke all on public.rg_rooms, public.rg_players from anon, authenticated;

/* ---------- 방장 ---------- */

create or replace function public.rg_create_room(p_code text, p_token text)
returns boolean
language plpgsql security definer set search_path = public
as $$
begin
  if p_code !~ '^[A-Z0-9]{4,10}$' or length(coalesce(p_token, '')) < 20 then
    raise exception 'invalid room';
  end if;
  -- 하루 넘게 안 쓴 방 정리
  delete from rg_rooms where updated_at < now() - interval '1 day';
  insert into rg_rooms (code, host_token) values (p_code, p_token)
  on conflict (code) do nothing;
  return found;
end $$;

create or replace function public.rg_set_state(
  p_code text, p_token text, p_phase text,
  p_game text default null, p_winner_id text default null, p_winner_name text default null)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if p_phase not in ('lobby', 'playing', 'result', 'closed') then
    raise exception 'invalid phase';
  end if;
  update rg_rooms set
    phase       = p_phase,
    game        = left(p_game, 40),
    winner_id   = case when p_phase = 'result' then left(p_winner_id, 64) end,
    winner_name = case when p_phase = 'result' then left(p_winner_name, 20) end,
    round       = case when p_phase = 'result' then round + 1 else round end,
    updated_at  = now()
  where code = p_code and host_token = p_token;
  if not found then
    raise exception 'room not found';
  end if;
end $$;

create or replace function public.rg_list_players(p_code text, p_token text)
returns table (client_id text, name text, online boolean)
language plpgsql security definer set search_path = public
as $$
#variable_conflict use_column
begin
  if not exists (select 1 from rg_rooms r where r.code = p_code and r.host_token = p_token) then
    raise exception 'room not found';
  end if;
  update rg_rooms r set updated_at = now()
  where r.code = p_code and r.updated_at < now() - interval '1 minute';
  return query
    select p.client_id, p.name, p.last_seen > now() - interval '35 seconds'
    from rg_players p
    where p.room_code = p_code and not p.kicked
    order by p.joined_at;
end $$;

create or replace function public.rg_kick(p_code text, p_token text, p_client_id text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from rg_rooms r where r.code = p_code and r.host_token = p_token) then
    raise exception 'room not found';
  end if;
  update rg_players set kicked = true
  where room_code = p_code and client_id = p_client_id;
end $$;

/* ---------- 참가자 ---------- */

create or replace function public.rg_join(p_code text, p_client_id text, p_name text)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  r       rg_rooms;
  pl      rg_players;
  existed boolean;
  n       text := left(btrim(coalesce(p_name, '')), 20);
begin
  if n = '' then
    return json_build_object('ok', false, 'error', '이름을 입력해 주세요.');
  end if;
  if length(coalesce(p_client_id, '')) < 8 or length(p_client_id) > 64 then
    return json_build_object('ok', false, 'error', '잘못된 요청입니다.');
  end if;

  select * into r from rg_rooms where code = upper(p_code);
  if not found or r.phase = 'closed' then
    return json_build_object('ok', false, 'notFound', true, 'error', '방을 찾을 수 없습니다.');
  end if;

  select * into pl from rg_players where room_code = r.code and client_id = p_client_id;
  existed := found;

  if existed and pl.kicked then
    return json_build_object('ok', false, 'kicked', true, 'error', '방장이 참가를 막았습니다.');
  end if;
  if not existed and r.phase <> 'lobby' then
    return json_build_object('ok', false, 'error', '게임이 진행 중입니다. 잠시 후 다시 시도해 주세요.');
  end if;
  if exists (select 1 from rg_players
             where room_code = r.code and name = n and client_id <> p_client_id and not kicked) then
    return json_build_object('ok', false, 'error', '이미 사용 중인 이름입니다. 다른 이름을 써 주세요.');
  end if;
  if not existed and (select count(*) from rg_players where room_code = r.code) >= 300 then
    return json_build_object('ok', false, 'error', '참가 인원이 가득 찼습니다.');
  end if;

  insert into rg_players (room_code, client_id, name) values (r.code, p_client_id, n)
  on conflict (room_code, client_id) do update set name = excluded.name, last_seen = now();

  return json_build_object('ok', true, 'name', n, 'phase', r.phase, 'game', r.game);
exception when unique_violation then
  return json_build_object('ok', false, 'error', '이미 사용 중인 이름입니다. 다른 이름을 써 주세요.');
end $$;

create or replace function public.rg_poll(p_code text, p_client_id text)
returns json
language plpgsql security definer set search_path = public
as $$
declare
  r  rg_rooms;
  pl rg_players;
  me boolean;
begin
  select * into r from rg_rooms where code = upper(p_code);
  if not found then
    return json_build_object('exists', false);
  end if;
  -- 접속 표시 (10초에 한 번만 기록해서 쓰기 부하를 줄인다)
  update rg_players set last_seen = now()
  where room_code = r.code and client_id = p_client_id and last_seen < now() - interval '10 seconds';
  select * into pl from rg_players where room_code = r.code and client_id = p_client_id;
  me := found;
  return json_build_object(
    'exists',     r.phase <> 'closed',
    'joined',     me and not pl.kicked,
    'kicked',     me and pl.kicked,
    'phase',      r.phase,
    'game',       r.game,
    'round',      r.round,
    'winnerName', r.winner_name,
    'win',        r.phase = 'result' and r.winner_id = p_client_id
  );
end $$;

/* ---------- 실행 권한 ---------- */

revoke all on function public.rg_create_room(text, text)                        from public;
revoke all on function public.rg_set_state(text, text, text, text, text, text)  from public;
revoke all on function public.rg_list_players(text, text)                       from public;
revoke all on function public.rg_kick(text, text, text)                         from public;
revoke all on function public.rg_join(text, text, text)                         from public;
revoke all on function public.rg_poll(text, text)                               from public;

grant execute on function public.rg_create_room(text, text)                       to anon, authenticated;
grant execute on function public.rg_set_state(text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.rg_list_players(text, text)                      to anon, authenticated;
grant execute on function public.rg_kick(text, text, text)                        to anon, authenticated;
grant execute on function public.rg_join(text, text, text)                        to anon, authenticated;
grant execute on function public.rg_poll(text, text)                              to anon, authenticated;

/* ---------- 통계 (supabase/stats.sql 과 같은 내용) ---------- */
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
