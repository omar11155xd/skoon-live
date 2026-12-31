-- ============================================================================
-- أَبْخَص (Abkhas) — Platform Migration v2.0
-- Unified Accounts, Profiles, Stats, Friends, Realtime Chat, Invites,
-- Notifications, Leaderboards, Anti-Repeat Question History, and قُرب (Daily)
--
-- SAFE & IDEMPOTENT:
--   * Never drops or alters any of the 66 existing game tables or RPCs.
--   * Uses `pl_*` prefix for all new RPCs and `qorb_*` for قُرب tables.
--   * Enforces Row Level Security (RLS) on every private table.
--   * Run once in Supabase Dashboard -> SQL Editor.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. PROFILES & SETTINGS (Linked to Supabase Auth UUID)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  display_name text not null,
  avatar text not null default '😎',
  bio text not null default '',
  privacy_last_seen boolean not null default true,
  last_seen_at timestamptz not null default now(),
  total_points bigint not null default 0,
  total_plays integer not null default 0,
  total_wins integer not null default 0,
  total_losses integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,24}$'),
  constraint profiles_display_len check (char_length(display_name) between 1 and 24)
);
create index if not exists idx_profiles_username_lower on public.profiles (lower(username));
create index if not exists idx_profiles_points on public.profiles (total_points desc);

-- ----------------------------------------------------------------------------
-- 2. GAME STATS, SESSIONS & ANTI-REPEAT QUESTION HISTORY
-- ----------------------------------------------------------------------------
create table if not exists public.game_stats (
  user_id uuid not null references public.profiles(id) on delete cascade,
  game_key text not null,
  plays integer not null default 0,
  wins integer not null default 0,
  losses integer not null default 0,
  points bigint not null default 0,
  best_score integer not null default 0,
  streak integer not null default 0,
  extra jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, game_key)
);
create index if not exists idx_game_stats_leaderboard on public.game_stats (game_key, points desc, wins desc);

create table if not exists public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  session_key text unique not null, -- idempotency key prevents double counting
  user_id uuid not null references public.profiles(id) on delete cascade,
  game_key text not null,
  room_code text,
  outcome text not null check (outcome in ('win','loss','draw','solved','surrendered','played')),
  points_awarded integer not null default 0,
  score integer not null default 0,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_game_sessions_user on public.game_sessions (user_id, created_at desc);
create index if not exists idx_game_sessions_game_time on public.game_sessions (game_key, created_at desc);

create table if not exists public.question_history (
  user_id uuid not null references public.profiles(id) on delete cascade,
  game_key text not null,
  question_id text not null,
  seen_at timestamptz not null default now(),
  primary key (user_id, game_key, question_id)
);
create index if not exists idx_qhist_user_game on public.question_history (user_id, game_key, seen_at asc);

-- ----------------------------------------------------------------------------
-- 3. ACHIEVEMENTS & BADGES
-- ----------------------------------------------------------------------------
create table if not exists public.achievements (
  id text primary key,
  title text not null,
  description text not null,
  icon text not null,
  points integer not null default 0
);

create table if not exists public.user_achievements (
  user_id uuid not null references public.profiles(id) on delete cascade,
  achievement_id text not null references public.achievements(id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, achievement_id)
);

insert into public.achievements (id, title, description, icon, points) values
  ('first_play',    'أول خطوة',     'أكملت أول مباراة لك في أَبْخَص',        '🎮', 20),
  ('first_win',     'أول انتصار',   'حققت أول فوز لك في أي لعبة',           '🏆', 50),
  ('veteran_25',    'مخضرم',        'لعبت ٢٥ جولة في منصة أَبْخَص',         '🔥', 100),
  ('social_star',   'اجتماعي',      'أضفت ٣ أصدقاء أو أكثر',                '🤝', 40),
  ('qorb_first',    'قارئ المعاني', 'حلّيت أول كلمة يومية في لعبة قُرب',    '🧭', 60),
  ('qorb_sharp',    'قنّاص قُرب',  'حلّيت كلمة قُرب في ١٥ تخمين أو أقل',   '🎯', 120),
  ('mundas_master', 'ثعلب المندس',  'فزت كمندس ٣ مرات',                     '🦊', 100),
  ('points_1000',   'نادي الألف',   'جمعت ١٠٠٠ نقطة في التصنيف العام',      '👑', 150)
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 4. SOCIAL: FRIENDS, REQUESTS & BLOCKS
-- ----------------------------------------------------------------------------
create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','rejected','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fr_no_self check (sender_id <> receiver_id),
  unique (sender_id, receiver_id)
);
create index if not exists idx_fr_receiver on public.friend_requests (receiver_id, status);
create index if not exists idx_fr_sender on public.friend_requests (sender_id, status);

create table if not exists public.friendships (
  user_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint f_no_self check (user_id <> friend_id),
  primary key (user_id, friend_id)
);

create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint blk_no_self check (blocker_id <> blocked_id),
  primary key (blocker_id, blocked_id)
);

-- ----------------------------------------------------------------------------
-- 5. REALTIME CONVERSATIONS & PRIVATE MESSAGES
-- ----------------------------------------------------------------------------
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  pair_key text unique not null, -- sorted "uuidA:uuidB"
  last_message_at timestamptz not null default now(),
  last_message_preview text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.conversation_participants (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz not null default '1970-01-01'::timestamptz,
  primary key (conversation_id, user_id)
);
create index if not exists idx_cp_user on public.conversation_participants (user_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists idx_msg_conv_time on public.messages (conversation_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 6. UNIFIED NOTIFICATIONS & DIRECT GAME INVITES
-- ----------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null, -- friend_request, friend_accepted, message, game_invite, invite_accepted, invite_declined, achievement
  title text not null,
  body text not null default '',
  link_type text,     -- friends, chat, game, profile, qorb
  link_data jsonb not null default '{}'::jsonb,
  dedupe_key text,
  is_read boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index if not exists idx_notif_user on public.notifications (user_id, is_read, created_at desc);

create table if not exists public.game_invites (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  game_key text not null,
  game_name text not null,
  room_code text not null,
  room_id text,
  status text not null default 'pending' check (status in ('pending','accepted','declined','expired','cancelled')),
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  created_at timestamptz not null default now(),
  constraint inv_no_self check (sender_id <> receiver_id)
);
create index if not exists idx_inv_receiver on public.game_invites (receiver_id, status, expires_at desc);
create index if not exists idx_inv_sender on public.game_invites (sender_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 7. قُرب (DAILY ARABIC SEMANTIC WORD GAME — Asia/Riyadh 24h CYCLE)
-- ----------------------------------------------------------------------------
create table if not exists public.qorb_word_bank (
  id serial primary key,
  word text unique not null,
  normalized text unique not null,
  category text not null default 'عام',
  used_on date
);

create table if not exists public.qorb_daily_words (
  cycle_date date primary key, -- YYYY-MM-DD in Asia/Riyadh
  word text not null,
  normalized text not null,
  category text not null default 'عام',
  secret_vec jsonb,            -- cached embedding vector (SERVER ONLY!)
  created_at timestamptz not null default now()
);

create table if not exists public.qorb_word_cache (
  cycle_date date not null references public.qorb_daily_words(cycle_date) on delete cascade,
  guess_norm text not null,
  similarity real not null,
  rank_num integer not null,
  band text not null,          -- exact, very_close, close, mid, far, very_far
  created_at timestamptz not null default now(),
  primary key (cycle_date, guess_norm)
);

create table if not exists public.qorb_attempts (
  id uuid primary key default gen_random_uuid(),
  cycle_date date not null references public.qorb_daily_words(cycle_date) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  guess_text text not null,
  guess_norm text not null,
  rank_num integer not null,
  similarity real not null default 0,
  band text not null,
  attempt_no integer not null,
  created_at timestamptz not null default now(),
  unique (cycle_date, user_id, guess_norm)
);
create index if not exists idx_qorb_att_user_day on public.qorb_attempts (cycle_date, user_id, rank_num asc);

create table if not exists public.qorb_results (
  cycle_date date not null references public.qorb_daily_words(cycle_date) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('playing','solved','surrendered')),
  guess_count integer not null default 0,
  excluded_from_top10 boolean not null default false, -- true when solved on attempt #1
  solved_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (cycle_date, user_id)
);
create index if not exists idx_qorb_res_lb on public.qorb_results (cycle_date, status, excluded_from_top10, guess_count asc, solved_at asc);

-- Pre-seed 100 rich Arabic daily words for قُرب
insert into public.qorb_word_bank (word, normalized, category) values
  ('مطبخ','مطبخ','مكان'), ('مدرسة','مدرسه','مكان'), ('مستشفى','مستشفي','مكان'), ('مطار','مطار','مكان'), ('مسجد','مسجد','مكان'),
  ('مكتبة','مكتبه','مكان'), ('ملعب','ملعب','مكان'), ('مطعم','مطعم','مكان'), ('فندق','فندق','مكان'), ('حديقة','حديقه','مكان'),
  ('مفتاح','مفتاح','أداة'), ('ساعة','ساعه','أداة'), ('بوصلة','بوصله','أداة'), ('مظلة','مظله','أداة'), ('منظار','منظار','أداة'),
  ('مرآة','مراه','أداة'), ('مقص','مقص','أداة'), ('كاميرا','كاميرا','أداة'), ('هاتف','هاتف','أداة'), ('حاسوب','حاسوب','أداة'),
  ('قهوة','قهوه','طعام'), ('خبز','خبز','طعام'), ('عسل','عسل','طعام'), ('تمر','تمر','طعام'), ('زعفران','زعفران','طعام'),
  ('كمون','كمون','طعام'), ('فلفل','فلفل','طعام'), ('زيتون','زيتون','طعام'), ('رمان','رمان','طعام'), ('نعناع','نعناع','طعام'),
  ('بحر','بحر','طبيعة'), ('صحراء','صحراء','طبيعة'), ('جبل','جبل','طبيعة'), ('نهر','نهر','طبيعة'), ('واحة','واحه','طبيعة'),
  ('جزيرة','جزيره','طبيعة'), ('بركان','بركان','طبيعة'), ('غابة','غابه','طبيعة'), ('شلال','شلال','طبيعة'), ('غيوم','غيوم','طبيعة'),
  ('صقر','صقر','حيوان'), ('جمل','جمل','حيوان'), ('حصان','حصان','حيوان'), ('دلفين','دلفين','حيوان'), ('نحلة','نحله','حيوان'),
  ('فراشة','فراشه','حيوان'), ('بومة','بومه','حيوان'), ('ذئب','ذئب','حيوان'), ('بطريق','بطريق','حيوان'), ('سلحفاة','سلحفاه','حيوان'),
  ('سفينة','سفينه','نقل'), ('قطار','قطار','نقل'), ('دراجة','دراجه','نقل'), ('صاروخ','صاروخ','نقل'), ('قارب','قارب','نقل'),
  ('جسر','جسر','معلم'), ('ميناء','ميناء','معلم'), ('قلعة','قلعه','معلم'), ('منارة','مناره','معلم'), ('سوق','سوق','مكان'),
  ('طبيب','طبيب','مهنة'), ('مهندس','مهندس','مهنة'), ('طيار','طيار','مهنة'), ('بحار','بحار','مهنة'), ('فنان','فنان','مهنة'),
  ('نجار','نجار','مهنة'), ('خباز','خباز','مهنة'), ('قاضي','قاضي','مهنة'), ('مزارع','مزارع','مهنة'), ('غواص','غواص','مهنة'),
  ('كتاب','كتاب','ثقافة'), ('قصيدة','قصيده','ثقافة'), ('مسرح','مسرح','ثقافة'), ('متحف','متحف','ثقافة'), ('لوحة','لوحه','ثقافة'),
  ('خريطة','خريطه','ثقافة'), ('تاريخ','تاريخ','ثقافة'), ('لغة','لغه','ثقافة'), ('رسالة','رساله','ثقافة'), ('رواية','روايه','ثقافة'),
  ('شتاء','شتاء','زمن'), ('ربيع','ربيع','زمن'), ('رمضان','رمضان','زمن'), ('فجر','فجر','زمن'), ('غروب','غروب','زمن'),
  ('قمر','قمر','فضاء'), ('شمس','شمس','فضاء'), ('كوكب','كوكب','فضاء'), ('مجرة','مجره','فضاء'), ('نيزك','نيزك','فضاء'),
  ('ذهب','ذهب','مادة'), ('زمرد','زمرد','مادة'), ('لؤلؤ','لؤلؤ','مادة'), ('حرير','حرير','مادة'), ('نحاس','نحاس','مادة'),
  ('خيمة','خيمه','تراث'), ('دلة','دله','تراث'), ('فانوس','فانوس','تراث'), ('نخلة','نخله','طبيعة'), ('شماغ','شماغ','تراث')
on conflict (word) do nothing;

-- ----------------------------------------------------------------------------
-- 8. ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.game_stats enable row level security;
alter table public.game_sessions enable row level security;
alter table public.question_history enable row level security;
alter table public.achievements enable row level security;
alter table public.user_achievements enable row level security;
alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
alter table public.blocks enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_participants enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.game_invites enable row level security;
alter table public.qorb_word_bank enable row level security;
alter table public.qorb_daily_words enable row level security;
alter table public.qorb_word_cache enable row level security;
alter table public.qorb_attempts enable row level security;
alter table public.qorb_results enable row level security;

-- Public read policies (non-sensitive profile/leaderboard/badge metadata)
drop policy if exists profiles_select_all on public.profiles;
create policy profiles_select_all on public.profiles for select using (true);

drop policy if exists game_stats_select_all on public.game_stats;
create policy game_stats_select_all on public.game_stats for select using (true);

drop policy if exists achievements_select_all on public.achievements;
create policy achievements_select_all on public.achievements for select using (true);

drop policy if exists user_ach_select_all on public.user_achievements;
create policy user_ach_select_all on public.user_achievements for select using (true);

-- Strict private policies (NO direct client writes to points/stats/secret words!)
drop policy if exists qhist_own on public.question_history;
create policy qhist_own on public.question_history for select using (auth.uid() = user_id);

drop policy if exists sessions_own on public.game_sessions;
create policy sessions_own on public.game_sessions for select using (auth.uid() = user_id);

drop policy if exists fr_participant on public.friend_requests;
create policy fr_participant on public.friend_requests for select using (auth.uid() in (sender_id, receiver_id));

drop policy if exists friendships_own on public.friendships;
create policy friendships_own on public.friendships for select using (auth.uid() in (user_id, friend_id));

drop policy if exists blocks_own on public.blocks;
create policy blocks_own on public.blocks for select using (auth.uid() = blocker_id);

drop policy if exists cp_own on public.conversation_participants;
create policy cp_own on public.conversation_participants for select using (auth.uid() = user_id);

drop policy if exists conv_participant on public.conversations;
create policy conv_participant on public.conversations for select using (
  exists (select 1 from public.conversation_participants cp where cp.conversation_id = id and cp.user_id = auth.uid())
);

drop policy if exists msg_participant on public.messages;
create policy msg_participant on public.messages for select using (
  exists (select 1 from public.conversation_participants cp where cp.conversation_id = conversation_id and cp.user_id = auth.uid())
);

drop policy if exists notif_own on public.notifications;
create policy notif_own on public.notifications for select using (auth.uid() = user_id);

drop policy if exists inv_participant on public.game_invites;
create policy inv_participant on public.game_invites for select using (auth.uid() in (sender_id, receiver_id));

drop policy if exists qorb_att_own on public.qorb_attempts;
create policy qorb_att_own on public.qorb_attempts for select using (auth.uid() = user_id);

drop policy if exists qorb_res_own on public.qorb_results;
create policy qorb_res_own on public.qorb_results for select using (auth.uid() = user_id);

-- qorb_word_bank, qorb_daily_words, qorb_word_cache have ZERO client SELECT policies!
-- They are accessible ONLY via SECURITY DEFINER RPCs and Edge Functions (service_role).

-- ----------------------------------------------------------------------------
-- 9. HELPER FUNCTIONS
-- ----------------------------------------------------------------------------
create or replace function public.pl_riyadh_today()
returns date language sql stable as $$
  select (now() at time zone 'Asia/Riyadh')::date;
$$;

create or replace function public.pl_is_blocked(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = p_a and blocked_id = p_b)
       or (blocker_id = p_b and blocked_id = p_a)
  );
$$;

create or replace function public.pl_award_achievement(p_user uuid, p_ach_id text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_pts int;
  v_title text;
  v_icon text;
  v_inserted int;
begin
  select points, title, icon into v_pts, v_title, v_icon from public.achievements where id = p_ach_id;
  if not found then return; end if;
  insert into public.user_achievements (user_id, achievement_id)
  values (p_user, p_ach_id) on conflict do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted > 0 then
    update public.profiles set total_points = total_points + coalesce(v_pts, 0) where id = p_user;
    insert into public.notifications (user_id, type, title, body, link_type, dedupe_key)
    values (p_user, 'achievement', 'إنجاز جديد ' || v_icon, 'فتحت شارة: ' || v_title, 'profile', 'ach:' || p_ach_id)
    on conflict do nothing;
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 10. ACCOUNT & PROFILE RPCs
-- ----------------------------------------------------------------------------
create or replace function public.pl_check_username(p_username text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_u text := lower(trim(coalesce(p_username, '')));
begin
  if v_u !~ '^[a-z0-9_]{3,24}$' then
    return jsonb_build_object('ok', false, 'reason', 'أحرف إنجليزية صغيرة أو أرقام أو _ (من ٣ إلى ٢٤ خانة)');
  end if;
  if exists (select 1 from public.profiles where lower(username) = v_u and id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)) then
    return jsonb_build_object('ok', false, 'reason', 'اسم المستخدم محجوز');
  end if;
  return jsonb_build_object('ok', true, 'username', v_u);
end;
$$;

create or replace function public.pl_upsert_profile(
  p_username text,
  p_display_name text,
  p_avatar text default '😎',
  p_bio text default '',
  p_privacy_last_seen boolean default true
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_u text := lower(trim(coalesce(p_username, '')));
  v_dn text := left(trim(coalesce(p_display_name, '')), 24);
  v_row public.profiles;
begin
  if v_uid is null then raise exception 'يجب تسجيل الدخول أولاً'; end if;
  if v_u !~ '^[a-z0-9_]{3,24}$' then raise exception 'اسم المستخدم غير صالح (أحرف إنجليزية وأرقام فقط، ٣-٢٤ خانة)'; end if;
  if char_length(v_dn) < 1 then raise exception 'الرجاء كتابة اسم العرض'; end if;
  if exists (select 1 from public.profiles where lower(username) = v_u and id <> v_uid) then
    raise exception 'اسم المستخدم محجوز، جرّب غيره';
  end if;

  insert into public.profiles (id, username, display_name, avatar, bio, privacy_last_seen, last_seen_at, updated_at)
  values (v_uid, v_u, v_dn, coalesce(nullif(trim(p_avatar),''), '😎'), left(coalesce(p_bio,''), 140), coalesce(p_privacy_last_seen, true), now(), now())
  on conflict (id) do update set
    username = excluded.username,
    display_name = excluded.display_name,
    avatar = excluded.avatar,
    bio = excluded.bio,
    privacy_last_seen = excluded.privacy_last_seen,
    last_seen_at = now(),
    updated_at = now()
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.pl_heartbeat()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  update public.profiles set last_seen_at = now() where id = auth.uid();
end;
$$;

create or replace function public.pl_get_profile(p_user_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_target uuid := coalesce(p_user_id, auth.uid());
  v_prof public.profiles;
  v_stats jsonb;
  v_ach jsonb;
  v_activity jsonb;
  v_rank integer;
  v_online boolean;
  v_rel text := 'none';
begin
  if v_target is null then return null; end if;
  select * into v_prof from public.profiles where id = v_target;
  if not found then return null; end if;

  v_online := (v_prof.last_seen_at > now() - interval '2 minutes') and (v_prof.privacy_last_seen or v_target = v_me);

  select count(*)::int + 1 into v_rank
  from public.profiles where total_points > v_prof.total_points;

  select coalesce(jsonb_agg(gs order by gs.plays desc), '[]'::jsonb) into v_stats
  from (select game_key, plays, wins, losses, points, best_score, streak, extra from public.game_stats where user_id = v_target) gs;

  select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'description',a.description,'icon',a.icon,'points',a.points,'unlocked_at',ua.unlocked_at) order by ua.unlocked_at desc), '[]'::jsonb)
  into v_ach
  from public.user_achievements ua join public.achievements a on a.id = ua.achievement_id
  where ua.user_id = v_target;

  select coalesce(jsonb_agg(s), '[]'::jsonb) into v_activity
  from (select game_key, outcome, points_awarded, score, created_at from public.game_sessions where user_id = v_target order by created_at desc limit 15) s;

  if v_me is not null and v_me <> v_target then
    if exists (select 1 from public.blocks where blocker_id = v_me and blocked_id = v_target) then v_rel := 'blocked_by_me';
    elsif exists (select 1 from public.blocks where blocker_id = v_target and blocked_id = v_me) then v_rel := 'blocked_me';
    elsif exists (select 1 from public.friendships where user_id = v_me and friend_id = v_target) then v_rel := 'friend';
    elsif exists (select 1 from public.friend_requests where sender_id = v_me and receiver_id = v_target and status = 'pending') then v_rel := 'sent';
    elsif exists (select 1 from public.friend_requests where sender_id = v_target and receiver_id = v_me and status = 'pending') then v_rel := 'incoming';
    end if;
  end if;

  return jsonb_build_object(
    'id', v_prof.id,
    'username', v_prof.username,
    'display_name', v_prof.display_name,
    'avatar', v_prof.avatar,
    'bio', v_prof.bio,
    'privacy_last_seen', v_prof.privacy_last_seen,
    'online', v_online,
    'last_seen_at', case when v_prof.privacy_last_seen or v_target = v_me then v_prof.last_seen_at else null end,
    'total_points', v_prof.total_points,
    'total_plays', v_prof.total_plays,
    'total_wins', v_prof.total_wins,
    'total_losses', v_prof.total_losses,
    'win_rate', case when v_prof.total_plays > 0 then round((v_prof.total_wins::numeric / v_prof.total_plays::numeric) * 100, 1) else 0 end,
    'global_rank', v_rank,
    'created_at', v_prof.created_at,
    'relation', v_rel,
    'stats', v_stats,
    'achievements', v_ach,
    'activity', v_activity
  );
end;
$$;

create or replace function public.pl_search_users(p_query text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_q text := lower(trim(coalesce(p_query, '')));
begin
  if v_me is null then raise exception 'يجب تسجيل الدخول'; end if;
  if char_length(v_q) < 2 then return '[]'::jsonb; end if;

  return coalesce((
    select jsonb_agg(row_to_json(t)) from (
      select p.id, p.username, p.display_name, p.avatar,
             (p.last_seen_at > now() - interval '2 minutes' and p.privacy_last_seen) as online,
             case
               when exists (select 1 from public.friendships f where f.user_id = v_me and f.friend_id = p.id) then 'friend'
               when exists (select 1 from public.friend_requests r where r.sender_id = v_me and r.receiver_id = p.id and r.status = 'pending') then 'sent'
               when exists (select 1 from public.friend_requests r where r.sender_id = p.id and r.receiver_id = v_me and r.status = 'pending') then 'incoming'
               else 'none'
             end as relation
      from public.profiles p
      where p.id <> v_me
        and not public.pl_is_blocked(v_me, p.id)
        and (lower(p.username) like '%' || v_q || '%' or lower(p.display_name) like '%' || v_q || '%')
      order by (lower(p.username) = v_q) desc, p.last_seen_at desc
      limit 20
    ) t
  ), '[]'::jsonb);
end;
$$;

-- ----------------------------------------------------------------------------
-- 11. FRIENDS, REQUESTS & BLOCKS RPCs
-- ----------------------------------------------------------------------------
create or replace function public.pl_send_friend_request(p_target uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_me_name text;
begin
  if v_me is null then raise exception 'يجب تسجيل الدخول'; end if;
  if p_target = v_me then raise exception 'ما تقدر ترسل طلب صداقة لنفسك'; end if;
  if not exists (select 1 from public.profiles where id = p_target) then raise exception 'اللاعب غير موجود'; end if;
  if public.pl_is_blocked(v_me, p_target) then raise exception 'تعذر إرسال الطلب'; end if;
  if exists (select 1 from public.friendships where user_id = v_me and friend_id = p_target) then
    return jsonb_build_object('ok', true, 'status', 'already_friends');
  end if;
  -- If target already sent a pending request, accept automatically
  if exists (select 1 from public.friend_requests where sender_id = p_target and receiver_id = v_me and status = 'pending') then
    return public.pl_respond_friend_request(
      (select id from public.friend_requests where sender_id = p_target and receiver_id = v_me limit 1), true
    );
  end if;

  insert into public.friend_requests (sender_id, receiver_id, status, updated_at)
  values (v_me, p_target, 'pending', now())
  on conflict (sender_id, receiver_id) do update set status = 'pending', updated_at = now();

  select display_name into v_me_name from public.profiles where id = v_me;
  insert into public.notifications (user_id, type, title, body, link_type, link_data, dedupe_key)
  values (p_target, 'friend_request', 'طلب صداقة جديد', v_me_name || ' أرسل لك طلب صداقة', 'friends', jsonb_build_object('from', v_me), 'fr:' || v_me::text)
  on conflict (user_id, dedupe_key) do update set is_read = false, created_at = now(), body = excluded.body;

  return jsonb_build_object('ok', true, 'status', 'sent');
end;
$$;

create or replace function public.pl_respond_friend_request(p_req_id uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_req public.friend_requests;
  v_me_name text;
begin
  if v_me is null then raise exception 'يجب تسجيل الدخول'; end if;
  select * into v_req from public.friend_requests where id = p_req_id;
  if not found or v_req.receiver_id <> v_me then raise exception 'الطلب غير موجود'; end if;
  if v_req.status <> 'pending' then return jsonb_build_object('ok', false, 'reason', 'تم الرد على الطلب مسبقاً'); end if;

  if p_accept then
    update public.friend_requests set status = 'accepted', updated_at = now() where id = p_req_id;
    insert into public.friendships (user_id, friend_id) values (v_req.sender_id, v_me), (v_me, v_req.sender_id) on conflict do nothing;
    select display_name into v_me_name from public.profiles where id = v_me;
    insert into public.notifications (user_id, type, title, body, link_type, link_data, dedupe_key)
    values (v_req.sender_id, 'friend_accepted', 'تم قبول طلب الصداقة', v_me_name || ' قبل طلب صداقتك', 'friends', jsonb_build_object('friend_id', v_me), 'fra:' || v_me::text)
    on conflict (user_id, dedupe_key) do update set is_read = false, created_at = now();
    -- Achievement check
    if (select count(*) from public.friendships where user_id = v_me) >= 3 then perform public.pl_award_achievement(v_me, 'social_star'); end if;
    if (select count(*) from public.friendships where user_id = v_req.sender_id) >= 3 then perform public.pl_award_achievement(v_req.sender_id, 'social_star'); end if;
    return jsonb_build_object('ok', true, 'status', 'accepted');
  else
    update public.friend_requests set status = 'rejected', updated_at = now() where id = p_req_id;
    return jsonb_build_object('ok', true, 'status', 'rejected');
  end if;
end;
$$;

create or replace function public.pl_remove_friend(p_friend_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'يجب تسجيل الدخول'; end if;
  delete from public.friendships where (user_id = v_me and friend_id = p_friend_id) or (user_id = p_friend_id and friend_id = v_me);
  delete from public.friend_requests where (sender_id = v_me and receiver_id = p_friend_id) or (sender_id = p_friend_id and receiver_id = v_me);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.pl_block_user(p_target uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'يجب تسجيل الدخول'; end if;
  if p_target = v_me then raise exception 'لا يمكن حظر نفسك'; end if;
  insert into public.blocks (blocker_id, blocked_id) values (v_me, p_target) on conflict do nothing;
  perform public.pl_remove_friend(p_target);
  update public.game_invites set status = 'cancelled' where status = 'pending' and ((sender_id = v_me and receiver_id = p_target) or (sender_id = p_target and receiver_id = v_me));
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.pl_unblock_user(p_target uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
  delete from public.blocks where blocker_id = auth.uid() and blocked_id = p_target;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.pl_friends_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'يجب تسجيل الدخول'; end if;
  return jsonb_build_object(
    'friends', coalesce((
      select jsonb_agg(row_to_json(t) order by t.online desc, t.display_name asc) from (
        select p.id, p.username, p.display_name, p.avatar,
               (p.last_seen_at > now() - interval '2 minutes' and p.privacy_last_seen) as online,
               case when p.privacy_last_seen then p.last_seen_at else null end as last_seen_at
        from public.friendships f join public.profiles p on p.id = f.friend_id
        where f.user_id = v_me
      ) t
    ), '[]'::jsonb),
    'incoming', coalesce((
      select jsonb_agg(row_to_json(t) order by t.created_at desc) from (
        select r.id, r.sender_id as user_id, p.username, p.display_name, p.avatar, r.created_at
        from public.friend_requests r join public.profiles p on p.id = r.sender_id
        where r.receiver_id = v_me and r.status = 'pending'
      ) t
    ), '[]'::jsonb),
    'sent', coalesce((
      select jsonb_agg(row_to_json(t) order by t.created_at desc) from (
        select r.id, r.receiver_id as user_id, p.username, p.display_name, p.avatar, r.status, r.created_at
        from public.friend_requests r join public.profiles p on p.id = r.receiver_id
        where r.sender_id = v_me and r.status = 'pending'
      ) t
    ), '[]'::jsonb),
    'blocked', coalesce((
      select jsonb_agg(row_to_json(t) order by t.created_at desc) from (
        select b.blocked_id as user_id, p.username, p.display_name, p.avatar, b.created_at
        from public.blocks b join public.profiles p on p.id = b.blocked_id
        where b.blocker_id = v_me
      ) t
    ), '[]'::jsonb)
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 12. PRIVATE CHAT / MESSAGES RPCs
-- ----------------------------------------------------------------------------
create or replace function public.pl_get_or_create_conversation(p_other uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_pair text;
  v_cid uuid;
begin
  if v_me is null then raise exception 'يجب تسجيل الدخول'; end if;
  if p_other = v_me then raise exception 'لا يمكن مراسلة نفسك'; end if;
  if public.pl_is_blocked(v_me, p_other) then raise exception 'لا يمكن المراسلة بسبب الحظر'; end if;
  if not exists (select 1 from public.friendships where user_id = v_me and friend_id = p_other) then
    raise exception 'المراسلة متاحة بين الأصدقاء فقط';
  end if;

  v_pair := case when v_me::text < p_other::text then v_me::text || ':' || p_other::text else p_other::text || ':' || v_me::text end;
  select id into v_cid from public.conversations where pair_key = v_pair;
  if not found then
    insert into public.conversations (pair_key) values (v_pair) returning id into v_cid;
    insert into public.conversation_participants (conversation_id, user_id) values (v_cid, v_me), (v_cid, p_other) on conflict do nothing;
  end if;
  return v_cid;
end;
$$;

create or replace function public.pl_list_conversations()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'يجب تسجيل الدخول'; end if;
  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.last_message_at desc) from (
      select c.id, c.last_message_at, c.last_message_preview,
             p.id as other_id, p.username, p.display_name, p.avatar,
             (p.last_seen_at > now() - interval '2 minutes' and p.privacy_last_seen) as online,
             (select count(*)::int from public.messages m
              where m.conversation_id = c.id and m.sender_id <> v_me and m.created_at > me_cp.last_read_at) as unread_count
      from public.conversation_participants me_cp
      join public.conversations c on c.id = me_cp.conversation_id
      join public.conversation_participants oth_cp on oth_cp.conversation_id = c.id and oth_cp.user_id <> v_me
      join public.profiles p on p.id = oth_cp.user_id
      where me_cp.user_id = v_me
    ) t
  ), '[]'::jsonb);
end;
$$;

create or replace function public.pl_get_messages(p_conversation_id uuid, p_limit int default 60)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'يجب تسجيل الدخول'; end if;
  if not exists (select 1 from public.conversation_participants where conversation_id = p_conversation_id and user_id = v_me) then
    raise exception 'غير مصرح';
  end if;
  update public.conversation_participants set last_read_at = now() where conversation_id = p_conversation_id and user_id = v_me;
  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.created_at asc) from (
      select id, sender_id, body, created_at
      from public.messages
      where conversation_id = p_conversation_id
      order by created_at desc
      limit greatest(1, least(coalesce(p_limit, 60), 150))
    ) t
  ), '[]'::jsonb);
end;
$$;

create or replace function public.pl_send_message(p_conversation_id uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_other uuid;
  v_clean text := left(trim(coalesce(p_body, '')), 1000);
  v_msg public.messages;
  v_me_name text;
begin
  if v_me is null then raise exception 'يجب تسجيل الدخول'; end if;
  if char_length(v_clean) < 1 then raise exception 'الرسالة فارغة'; end if;
  if not exists (select 1 from public.conversation_participants where conversation_id = p_conversation_id and user_id = v_me) then
    raise exception 'غير مصرح';
  end if;
  select user_id into v_other from public.conversation_participants where conversation_id = p_conversation_id and user_id <> v_me limit 1;
  if v_other is null or public.pl_is_blocked(v_me, v_other) then
    raise exception 'لا يمكن إرسال الرسالة بسبب الحظر';
  end if;

  insert into public.messages (conversation_id, sender_id, body)
  values (p_conversation_id, v_me, v_clean) returning * into v_msg;

  update public.conversations set last_message_at = now(), last_message_preview = left(v_clean, 80) where id = p_conversation_id;
  update public.conversation_participants set last_read_at = now() where conversation_id = p_conversation_id and user_id = v_me;

  select display_name into v_me_name from public.profiles where id = v_me;
  insert into public.notifications (user_id, type, title, body, link_type, link_data, dedupe_key)
  values (v_other, 'message', 'رسالة جديدة من ' || v_me_name, left(v_clean, 80), 'chat', jsonb_build_object('conversation_id', p_conversation_id, 'other_id', v_me), 'msg:' || p_conversation_id::text)
  on conflict (user_id, dedupe_key) do update set is_read = false, created_at = now(), body = excluded.body, title = excluded.title;

  return to_jsonb(v_msg);
end;
$$;

-- ----------------------------------------------------------------------------
-- 13. DIRECT GAME INVITES & NOTIFICATIONS RPCs
-- ----------------------------------------------------------------------------
create or replace function public.pl_send_game_invite(
  p_receiver_id uuid,
  p_game_key text,
  p_game_name text,
  p_room_code text,
  p_room_id text default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_me_name text;
  v_inv public.game_invites;
begin
  if v_me is null then raise exception 'يجب تسجيل الدخول'; end if;
  if p_receiver_id = v_me then raise exception 'لا يمكنك دعوة نفسك'; end if;
  if public.pl_is_blocked(v_me, p_receiver_id) then raise exception 'تعذر إرسال الدعوة'; end if;
  if not exists (select 1 from public.friendships where user_id = v_me and friend_id = p_receiver_id) then
    raise exception 'يمكنك دعوة أصدقائك فقط';
  end if;
  -- Anti-spam: 1 active pending invite per (sender, receiver, room_code)
  if exists (
    select 1 from public.game_invites
    where sender_id = v_me and receiver_id = p_receiver_id and room_code = p_room_code
      and status = 'pending' and expires_at > now()
  ) then
    return jsonb_build_object('ok', true, 'status', 'already_sent');
  end if;

  insert into public.game_invites (sender_id, receiver_id, game_key, game_name, room_code, room_id, expires_at)
  values (v_me, p_receiver_id, p_game_key, p_game_name, p_room_code, p_room_id, now() + interval '5 minutes')
  returning * into v_inv;

  select display_name into v_me_name from public.profiles where id = v_me;
  insert into public.notifications (user_id, type, title, body, link_type, link_data, dedupe_key)
  values (
    p_receiver_id, 'game_invite', 'دعوة للعب ' || p_game_name,
    v_me_name || ' يدعوك للانضمام لغرفته الآن', 'game',
    jsonb_build_object('invite_id', v_inv.id, 'game_key', p_game_key, 'room_code', p_room_code, 'room_id', p_room_id),
    'inv:' || v_inv.id::text
  ) on conflict do nothing;

  return jsonb_build_object('ok', true, 'invite', to_jsonb(v_inv));
end;
$$;

create or replace function public.pl_respond_game_invite(p_invite_id uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_inv public.game_invites;
  v_me_name text;
begin
  if v_me is null then raise exception 'يجب تسجيل الدخول'; end if;
  select * into v_inv from public.game_invites where id = p_invite_id;
  if not found or v_inv.receiver_id <> v_me then raise exception 'الدعوة غير موجودة'; end if;
  if v_inv.status <> 'pending' then return jsonb_build_object('ok', false, 'reason', 'الدعوة لم تعد متاحة'); end if;
  if v_inv.expires_at < now() then
    update public.game_invites set status = 'expired' where id = p_invite_id;
    return jsonb_build_object('ok', false, 'reason', 'انتهت صلاحية الدعوة');
  end if;

  select display_name into v_me_name from public.profiles where id = v_me;
  if p_accept then
    update public.game_invites set status = 'accepted' where id = p_invite_id;
    insert into public.notifications (user_id, type, title, body, link_type, link_data, dedupe_key)
    values (v_inv.sender_id, 'invite_accepted', 'قبل الدعوة', v_me_name || ' انضم إلى لعبتك ' || v_inv.game_name, 'game', jsonb_build_object('game_key', v_inv.game_key, 'room_code', v_inv.room_code), 'inva:' || p_invite_id::text)
    on conflict do nothing;
    return jsonb_build_object('ok', true, 'status', 'accepted', 'game_key', v_inv.game_key, 'room_code', v_inv.room_code, 'room_id', v_inv.room_id);
  else
    update public.game_invites set status = 'declined' where id = p_invite_id;
    insert into public.notifications (user_id, type, title, body, link_type, dedupe_key)
    values (v_inv.sender_id, 'invite_declined', 'رفض الدعوة', v_me_name || ' اعتذر عن دعوة ' || v_inv.game_name, 'friends', 'invd:' || p_invite_id::text)
    on conflict do nothing;
    return jsonb_build_object('ok', true, 'status', 'declined');
  end if;
end;
$$;

create or replace function public.pl_list_notifications(p_limit int default 40)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'يجب تسجيل الدخول'; end if;
  return jsonb_build_object(
    'unread', (select count(*)::int from public.notifications where user_id = v_me and not is_read),
    'items', coalesce((
      select jsonb_agg(row_to_json(t)) from (
        select id, type, title, body, link_type, link_data, is_read, created_at
        from public.notifications
        where user_id = v_me
        order by created_at desc
        limit greatest(1, least(coalesce(p_limit, 40), 100))
      ) t
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.pl_mark_notifications_read(p_id uuid default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  if p_id is null then
    update public.notifications set is_read = true where user_id = auth.uid() and not is_read;
  else
    update public.notifications set is_read = true where user_id = auth.uid() and id = p_id;
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 14. STATS, IDEMPOTENT MATCH RECORDING & LEADERBOARDS
-- ----------------------------------------------------------------------------
create or replace function public.pl_record_game_result(
  p_session_key text,
  p_game_key text,
  p_outcome text,
  p_score integer default 0,
  p_room_code text default null,
  p_extra jsonb default '{}'::jsonb
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_pts integer;
  v_inserted integer;
  v_win int := 0;
  v_loss int := 0;
  v_total_plays int;
  v_total_pts bigint;
begin
  if v_me is null then return jsonb_build_object('ok', false, 'reason', 'not_authenticated'); end if;
  if p_outcome not in ('win','loss','draw','solved','surrendered','played') then
    raise exception 'نتيجة غير صالحة';
  end if;

  -- Server-calculated fair points (client cannot spoof points!)
  v_pts := case p_outcome
    when 'win' then 50
    when 'solved' then 60
    when 'draw' then 20
    when 'loss' then 10
    when 'surrendered' then 5
    else 10
  end;
  if p_outcome in ('win','solved') then v_win := 1; end if;
  if p_outcome in ('loss','surrendered') then v_loss := 1; end if;

  insert into public.game_sessions (session_key, user_id, game_key, room_code, outcome, points_awarded, score, meta)
  values (p_session_key, v_me, p_game_key, p_room_code, p_outcome, v_pts, greatest(0, least(coalesce(p_score,0), 10000)), coalesce(p_extra,'{}'::jsonb))
  on conflict (session_key) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  insert into public.game_stats (user_id, game_key, plays, wins, losses, points, best_score, streak, extra, updated_at)
  values (v_me, p_game_key, 1, v_win, v_loss, v_pts, greatest(0, coalesce(p_score,0)), v_win, coalesce(p_extra,'{}'::jsonb), now())
  on conflict (user_id, game_key) do update set
    plays = game_stats.plays + 1,
    wins = game_stats.wins + v_win,
    losses = game_stats.losses + v_loss,
    points = game_stats.points + v_pts,
    best_score = greatest(game_stats.best_score, greatest(0, coalesce(p_score,0))),
    streak = case when v_win = 1 then game_stats.streak + 1 else 0 end,
    updated_at = now();

  update public.profiles set
    total_plays = total_plays + 1,
    total_wins = total_wins + v_win,
    total_losses = total_losses + v_loss,
    total_points = total_points + v_pts,
    updated_at = now()
  where id = v_me
  returning total_plays, total_points into v_total_plays, v_total_pts;

  perform public.pl_award_achievement(v_me, 'first_play');
  if v_win = 1 then perform public.pl_award_achievement(v_me, 'first_win'); end if;
  if v_total_plays >= 25 then perform public.pl_award_achievement(v_me, 'veteran_25'); end if;
  if v_total_pts >= 1000 then perform public.pl_award_achievement(v_me, 'points_1000'); end if;

  return jsonb_build_object('ok', true, 'points_awarded', v_pts);
end;
$$;

create or replace function public.pl_leaderboard(
  p_game_key text default 'overall',
  p_period text default 'all', -- all, daily, weekly, monthly
  p_limit int default 50
)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_since timestamptz := case p_period
    when 'daily' then (public.pl_riyadh_today()::timestamp at time zone 'Asia/Riyadh')
    when 'weekly' then now() - interval '7 days'
    when 'monthly' then now() - interval '30 days'
    else '1970-01-01'::timestamptz
  end;
  v_rows jsonb;
  v_my_rank jsonb := null;
begin
  if p_game_key = 'overall' and p_period = 'all' then
    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows from (
      select row_number() over (order by total_points desc, total_wins desc)::int as rank,
             id as user_id, username, display_name, avatar, total_points as points, total_wins as wins, total_plays as plays
      from public.profiles
      order by total_points desc, total_wins desc
      limit greatest(1, least(coalesce(p_limit, 50), 100))
    ) t;
    if v_me is not null then
      select row_to_json(t)::jsonb into v_my_rank from (
        select rank, user_id, points, wins, plays from (
          select row_number() over (order by total_points desc, total_wins desc)::int as rank,
                 id as user_id, total_points as points, total_wins as wins, total_plays as plays
          from public.profiles
        ) x where x.user_id = v_me
      ) t;
    end if;
  elsif p_period = 'all' then
    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows from (
      select row_number() over (order by gs.points desc, gs.wins desc)::int as rank,
             p.id as user_id, p.username, p.display_name, p.avatar, gs.points, gs.wins, gs.plays
      from public.game_stats gs join public.profiles p on p.id = gs.user_id
      where gs.game_key = p_game_key
      order by gs.points desc, gs.wins desc
      limit greatest(1, least(coalesce(p_limit, 50), 100))
    ) t;
    if v_me is not null then
      select row_to_json(t)::jsonb into v_my_rank from (
        select rank, user_id, points, wins, plays from (
          select row_number() over (order by gs.points desc, gs.wins desc)::int as rank,
                 gs.user_id, gs.points, gs.wins, gs.plays
          from public.game_stats gs where gs.game_key = p_game_key
        ) x where x.user_id = v_me
      ) t;
    end if;
  else
    select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_rows from (
      select row_number() over (order by sum(s.points_awarded) desc, count(*) filter (where s.outcome in ('win','solved')) desc)::int as rank,
             p.id as user_id, p.username, p.display_name, p.avatar,
             sum(s.points_awarded)::bigint as points,
             count(*) filter (where s.outcome in ('win','solved'))::int as wins,
             count(*)::int as plays
      from public.game_sessions s join public.profiles p on p.id = s.user_id
      where s.created_at >= v_since and (p_game_key = 'overall' or s.game_key = p_game_key)
      group by p.id, p.username, p.display_name, p.avatar
      order by points desc, wins desc
      limit greatest(1, least(coalesce(p_limit, 50), 100))
    ) t;
  end if;

  return jsonb_build_object('rows', v_rows, 'me', v_my_rank, 'game_key', p_game_key, 'period', p_period);
end;
$$;

-- ----------------------------------------------------------------------------
-- 15. ANTI-REPEAT QUESTION HISTORY RPCs
-- ----------------------------------------------------------------------------
create or replace function public.pl_mark_question_seen(p_game_key text, p_question_id text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or p_game_key = 'qorb' then return; end if;
  insert into public.question_history (user_id, game_key, question_id, seen_at)
  values (auth.uid(), p_game_key, p_question_id, now())
  on conflict (user_id, game_key, question_id) do update set seen_at = now();
end;
$$;

create or replace function public.pl_get_seen_questions(p_game_key text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(question_id order by seen_at desc), '[]'::jsonb)
  from public.question_history
  where user_id = auth.uid() and game_key = p_game_key;
$$;

-- ----------------------------------------------------------------------------
-- 16. قُرب DAILY WORD & HISTORY RPCs (NEVER LEAKS SECRET WORD WHILE PLAYING!)
-- ----------------------------------------------------------------------------
create or replace function public.pl_qorb_ensure_today()
returns date language plpgsql security definer set search_path = public as $$
declare
  v_today date := public.pl_riyadh_today();
  v_pick public.qorb_word_bank;
begin
  if exists (select 1 from public.qorb_daily_words where cycle_date = v_today) then
    return v_today;
  end if;
  select * into v_pick from public.qorb_word_bank
  order by (used_on is not null), used_on asc nulls first, random()
  limit 1;
  if not found then raise exception 'بنك كلمات قُرب فارغ'; end if;
  insert into public.qorb_daily_words (cycle_date, word, normalized, category)
  values (v_today, v_pick.word, v_pick.normalized, v_pick.category)
  on conflict (cycle_date) do nothing;
  update public.qorb_word_bank set used_on = v_today where id = v_pick.id;
  return v_today;
end;
$$;

create or replace function public.pl_qorb_get_today()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_today date := public.pl_qorb_ensure_today();
  v_dw public.qorb_daily_words;
  v_res public.qorb_results;
  v_attempts jsonb := '[]'::jsonb;
  v_next_reset timestamptz := ((v_today + 1)::timestamp at time zone 'Asia/Riyadh');
begin
  select * into v_dw from public.qorb_daily_words where cycle_date = v_today;
  if v_me is not null then
    select * into v_res from public.qorb_results where cycle_date = v_today and user_id = v_me;
    select coalesce(jsonb_agg(jsonb_build_object(
      'guess', guess_text, 'rank', rank_num, 'band', band, 'attempt_no', attempt_no
    ) order by rank_num asc), '[]'::jsonb)
    into v_attempts
    from public.qorb_attempts where cycle_date = v_today and user_id = v_me;
  end if;

  return jsonb_build_object(
    'cycle_date', v_today,
    'next_reset_iso', v_next_reset,
    'status', coalesce(v_res.status, 'playing'),
    'guess_count', coalesce(v_res.guess_count, 0),
    'excluded_from_top10', coalesce(v_res.excluded_from_top10, false),
    'secret_word', case when v_res.status in ('solved','surrendered') then v_dw.word else null end,
    'attempts', v_attempts,
    'total_players', (select count(*)::int from public.qorb_results where cycle_date = v_today)
  );
end;
$$;

create or replace function public.pl_qorb_daily_leaderboard(p_date date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_date date := coalesce(p_date, public.pl_riyadh_today());
  v_today date := public.pl_riyadh_today();
  v_secret text := null;
  v_total int;
  v_solved int;
  v_surr int;
  v_best int;
begin
  -- Secret word revealed only AFTER day ends!
  if v_date < v_today then
    select word into v_secret from public.qorb_daily_words where cycle_date = v_date;
  end if;
  select count(*)::int,
         count(*) filter (where status = 'solved')::int,
         count(*) filter (where status = 'surrendered')::int,
         min(guess_count) filter (where status = 'solved' and not excluded_from_top10)
  into v_total, v_solved, v_surr, v_best
  from public.qorb_results where cycle_date = v_date;

  return jsonb_build_object(
    'cycle_date', v_date,
    'secret_word', v_secret,
    'total_players', coalesce(v_total, 0),
    'solved_count', coalesce(v_solved, 0),
    'surrendered_count', coalesce(v_surr, 0),
    'success_rate', case when coalesce(v_total,0) > 0 then round((v_solved::numeric / v_total::numeric) * 100, 1) else 0 end,
    'best_guesses', v_best,
    'top10', coalesce((
      select jsonb_agg(row_to_json(t)) from (
        select row_number() over (order by r.guess_count asc, r.solved_at asc)::int as rank,
               p.id as user_id, p.username, p.display_name, p.avatar, r.guess_count, r.solved_at
        from public.qorb_results r join public.profiles p on p.id = r.user_id
        where r.cycle_date = v_date and r.status = 'solved' and not r.excluded_from_top10
        order by r.guess_count asc, r.solved_at asc
        limit 10
      ) t
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.pl_qorb_history()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_today date := public.pl_riyadh_today();
begin
  if v_me is null then raise exception 'يجب تسجيل الدخول'; end if;
  return coalesce((
    select jsonb_agg(row_to_json(t) order by t.cycle_date desc) from (
      select r.cycle_date,
             case when r.status in ('solved','surrendered') or r.cycle_date < v_today then d.word else '؟؟؟' end as secret_word,
             r.status, r.guess_count, r.excluded_from_top10, r.solved_at,
             (select jsonb_agg(jsonb_build_object('guess',a.guess_text,'rank',a.rank_num,'band',a.band,'attempt_no',a.attempt_no) order by a.rank_num asc)
              from public.qorb_attempts a where a.cycle_date = r.cycle_date and a.user_id = v_me) as attempts
      from public.qorb_results r
      join public.qorb_daily_words d on d.cycle_date = r.cycle_date
      where r.user_id = v_me
      order by r.cycle_date desc
      limit 90
    ) t
  ), '[]'::jsonb);
end;
$$;

-- ----------------------------------------------------------------------------
-- 17. REALTIME PUBLICATION (Messages, Notifications, Requests, Invites)
-- ----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['messages','notifications','friend_requests','game_invites'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 18. OPTIONAL CRON (Asia/Riyadh 00:00 = 21:00 UTC)
-- Enable pg_cron extension in Supabase Dashboard -> Database -> Extensions, then run:
--   select cron.schedule('qorb-daily-rollover', '0 21 * * *', $$select public.pl_qorb_ensure_today();$$);
-- ----------------------------------------------------------------------------
