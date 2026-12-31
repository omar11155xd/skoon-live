create table if not exists public.qorb_rooms (
  code text primary key,
  host_id uuid not null,
  play_mode text not null default 'ffa' check (play_mode in ('ffa','coop','teams','turns')),
  status text not null default 'waiting' check (status in ('waiting','playing','finished')),
  word text not null,
  normalized text not null,
  secret_vec jsonb,
  turn_index integer not null default 0,
  winner_id uuid,
  winner_name text,
  winner_team text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.qorb_room_players (
  room_code text not null references public.qorb_rooms(code) on delete cascade,
  user_id uuid not null,
  display_name text not null,
  avatar text not null default '😎',
  team text not null default 'A' check (team in ('A','B')),
  best_rank integer,
  guess_count integer not null default 0,
  joined_at timestamptz not null default now(),
  primary key (room_code, user_id)
);

create table if not exists public.qorb_room_attempts (
  id bigserial primary key,
  room_code text not null references public.qorb_rooms(code) on delete cascade,
  user_id uuid not null,
  display_name text not null,
  guess_text text not null,
  guess_norm text not null,
  rank_num integer not null,
  band text not null,
  created_at timestamptz not null default now(),
  unique (room_code, user_id, guess_norm)
);

alter table public.qorb_rooms enable row level security;
alter table public.qorb_room_players enable row level security;
alter table public.qorb_room_attempts enable row level security;

drop policy if exists qr_sel on public.qorb_rooms;
drop policy if exists qrp_sel on public.qorb_room_players;
create policy qrp_sel on public.qorb_room_players for select using (
  exists (select 1 from public.qorb_room_players me where me.room_code = room_code and me.user_id = auth.uid())
);
drop policy if exists qra_sel on public.qorb_room_attempts;
create policy qra_sel on public.qorb_room_attempts for select using (
  exists (select 1 from public.qorb_room_players me where me.room_code = room_code and me.user_id = auth.uid())
);

create or replace function public.pl_qorb_create_room(p_mode text default 'ffa')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_prof public.profiles;
  v_today date := public.pl_qorb_ensure_today();
  v_daily_norm text;
  v_pick public.qorb_word_bank;
  v_code text;
  v_mode text := case when p_mode in ('ffa','coop','teams','turns') then p_mode else 'ffa' end;
begin
  if v_me is null then raise exception 'يجب تسجيل الدخول لإنشاء غرفة قُرب'; end if;
  select * into v_prof from public.profiles where id = v_me;
  if not found then raise exception 'أكمل إعداد ملفك الشخصي أولاً'; end if;

  select normalized into v_daily_norm from public.qorb_daily_words where cycle_date = v_today;

  select * into v_pick from public.qorb_word_bank
  where normalized <> coalesce(v_daily_norm, '')
  order by random()
  limit 1;
  if not found then raise exception 'بنك كلمات قُرب فارغ'; end if;

  loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (select 1 from public.qorb_rooms where code = v_code);
  end loop;

  insert into public.qorb_rooms (code, host_id, play_mode, status, word, normalized)
  values (v_code, v_me, v_mode, 'waiting', v_pick.word, v_pick.normalized);

  insert into public.qorb_room_players (room_code, user_id, display_name, avatar, team)
  values (v_code, v_me, v_prof.display_name, v_prof.avatar, 'A');

  return jsonb_build_object('ok', true, 'code', v_code, 'play_mode', v_mode);
end;
$$;

create or replace function public.pl_qorb_join_room(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_prof public.profiles;
  v_c text := upper(trim(coalesce(p_code, '')));
  v_room public.qorb_rooms;
  v_cnt int;
  v_team text;
begin
  if v_me is null then raise exception 'يجب تسجيل الدخول للانضمام للغرفة'; end if;
  select * into v_prof from public.profiles where id = v_me;
  if not found then raise exception 'أكمل إعداد ملفك الشخصي أولاً'; end if;
  select * into v_room from public.qorb_rooms where code = v_c;
  if not found then raise exception 'كود الغرفة غير صحيح'; end if;

  if not exists (select 1 from public.qorb_room_players where room_code = v_c and user_id = v_me) then
    select count(*)::int into v_cnt from public.qorb_room_players where room_code = v_c;
    if v_cnt >= 8 then raise exception 'الغرفة ممتلئة (الحد 8 لاعبين)'; end if;
    v_team := case when (v_cnt % 2) = 0 then 'A' else 'B' end;
    insert into public.qorb_room_players (room_code, user_id, display_name, avatar, team)
    values (v_c, v_me, v_prof.display_name, v_prof.avatar, v_team);
  end if;

  return jsonb_build_object('ok', true, 'code', v_c);
end;
$$;

create or replace function public.pl_qorb_room_start(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_c text := upper(trim(coalesce(p_code, '')));
  v_room public.qorb_rooms;
begin
  if v_me is null then raise exception 'يجب تسجيل الدخول'; end if;
  select * into v_room from public.qorb_rooms where code = v_c;
  if not found then raise exception 'الغرفة غير موجودة'; end if;
  if v_room.host_id <> v_me then raise exception 'الهوست فقط يبدأ الجولة'; end if;
  update public.qorb_rooms set status = 'playing', updated_at = now() where code = v_c;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.pl_qorb_room_state(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_c text := upper(trim(coalesce(p_code, '')));
  v_room public.qorb_rooms;
  v_players jsonb;
  v_attempts jsonb;
begin
  if v_me is null then raise exception 'يجب تسجيل الدخول'; end if;
  if not exists (select 1 from public.qorb_room_players where room_code = v_c and user_id = v_me) then
    raise exception 'لست عضواً في هذه الغرفة';
  end if;
  select * into v_room from public.qorb_rooms where code = v_c;
  if not found then raise exception 'الغرفة غير موجودة'; end if;

  select coalesce(jsonb_agg(row_to_json(t) order by t.joined_at asc), '[]'::jsonb) into v_players from (
    select user_id, display_name, avatar, team, best_rank, guess_count, joined_at
    from public.qorb_room_players where room_code = v_c
  ) t;

  if v_room.play_mode in ('coop','turns') then
    select coalesce(jsonb_agg(row_to_json(t) order by t.rank_num asc), '[]'::jsonb) into v_attempts from (
      select user_id, display_name, guess_text as guess, rank_num as rank, band, created_at
      from public.qorb_room_attempts where room_code = v_c
      order by rank_num asc limit 120
    ) t;
  else
    select coalesce(jsonb_agg(row_to_json(t) order by t.rank_num asc), '[]'::jsonb) into v_attempts from (
      select user_id, display_name, guess_text as guess, rank_num as rank, band, created_at
      from public.qorb_room_attempts where room_code = v_c and user_id = v_me
      order by rank_num asc limit 120
    ) t;
  end if;

  return jsonb_build_object(
    'code', v_room.code,
    'host_id', v_room.host_id,
    'play_mode', v_room.play_mode,
    'status', v_room.status,
    'turn_index', v_room.turn_index,
    'winner_id', v_room.winner_id,
    'winner_name', v_room.winner_name,
    'winner_team', v_room.winner_team,
    'secret_word', case when v_room.status = 'finished' then v_room.word else null end,
    'players', v_players,
    'attempts', v_attempts
  );
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['qorb_rooms','qorb_room_players','qorb_room_attempts'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;

select public.pl_qorb_ensure_today();
