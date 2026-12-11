-- Pelada SUL — regras de negócio no banco (fonte única da verdade).
-- Funções SECURITY DEFINER chamadas com a chave pública; as tabelas continuam fechadas.
-- As funções internas (prefixo _ e tick) aceitam p_now para testes; as públicas usam now().

-- ───────────────────────── utilidades ─────────────────────────

create or replace function _hash(t text) returns text
language sql immutable set search_path = public, extensions as $$
  select encode(extensions.digest(coalesce(t, ''), 'sha256'), 'hex')
$$;

create or replace function _norm_whatsapp(raw text) returns text
language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(raw, ''), '\D', '', 'g');
begin
  if length(d) in (10, 11) then d := '55' || d; end if;
  if length(d) not between 12 and 13 then
    raise exception 'WhatsApp inválido. Use DDD + número.' using errcode = 'P0001';
  end if;
  return d;
end $$;

create or replace function _is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where email = lower(coalesce(auth.jwt() ->> 'email', '')))
$$;

create or replace function _require_admin() returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not _is_admin() then raise exception 'Acesso restrito aos admins.' using errcode = '42501'; end if;
  return lower(auth.jwt() ->> 'email');
end $$;

create or replace function _log(p_round uuid, p_actor text, p_action text, p_detail jsonb default '{}')
returns void language sql security definer set search_path = public as $$
  insert into audit_log (round_id, actor, action, detail) values (p_round, p_actor, p_action, p_detail)
$$;

-- ───────────────────────── agenda ─────────────────────────

-- Próxima ocorrência do jogo que ainda não terminou (jogo dura 3h), em America/Sao_Paulo.
create or replace function _schedule_for(p_now timestamptz)
returns table (game_at timestamptz, deadline_at timestamptz, draw_at timestamptz)
language plpgsql stable set search_path = public as $$
declare
  s settings;
  loc timestamp := p_now at time zone 'America/Sao_Paulo';
  g timestamp; d timestamp; w timestamp;
begin
  select * into s from settings where id = 1;
  g := date_trunc('day', loc) + ((s.game_weekday - extract(dow from loc)::int + 7) % 7) * interval '1 day'
       + s.game_time::time;
  if g + interval '3 hours' <= loc then g := g + interval '7 days'; end if;
  if g - interval '7 days' + interval '3 hours' > loc then g := g - interval '7 days'; end if;

  d := date_trunc('day', g) - ((extract(dow from g)::int - s.deadline_weekday + 7) % 7) * interval '1 day'
       + s.deadline_time::time;
  if d > g then d := d - interval '7 days'; end if;
  w := date_trunc('day', g) - ((extract(dow from g)::int - s.draw_weekday + 7) % 7) * interval '1 day'
       + s.draw_time::time;
  if w > g then w := w - interval '7 days'; end if;
  if w < d then w := d; end if;

  return query select g at time zone 'America/Sao_Paulo', d at time zone 'America/Sao_Paulo',
                      w at time zone 'America/Sao_Paulo';
end $$;

-- ───────────────────────── vagas e espera ─────────────────────────

-- Cada inscrição ativa com seu "slot": confirmed | waitlist | overflow, e a posição na espera.
create or replace function _entries(p_round uuid)
returns table (signup_id uuid, player_id uuid, name text, whatsapp text, "position" player_position,
               team team, is_monthly boolean, created_at timestamptz, slot text, wait_pos int,
               attended boolean, payment payment_status, device_token_hash text, added_by_admin text)
language sql stable security definer set search_path = public as $$
  with s as (select monthly_enabled from settings where id = 1),
  act as (
    select su.*, p.name, p.whatsapp,
           exists (select 1 from signups x where x.round_id = su.round_id and x.cancelled_at is null and x.team is not null) as drawn
    from signups su join players p on p.id = su.player_id
    where su.round_id = p_round and su.cancelled_at is null
  ),
  ranked as (
    select a.*,
      row_number() over (partition by a.position
        order by case when (select monthly_enabled from s) and a.is_monthly then 0 else 1 end, a.created_at, a.id) as rn
    from act a
  ),
  conf as (
    select r.*,
      case when r.drawn then r.team is not null
           else r.rn <= case r.position when 'gk' then 4 else 24 end end as is_conf
    from ranked r
  ),
  w as (
    select c.*, case when c.is_conf then null
      else row_number() over (partition by c.is_conf order by
        case when (select monthly_enabled from s) and c.is_monthly then 0 else 1 end, c.created_at, c.id)::int end as wp
    from conf c
  )
  select id, player_id, name, whatsapp, position, team, is_monthly, created_at,
         case when is_conf then 'confirmed' when wp <= 6 then 'waitlist' else 'overflow' end,
         case when is_conf then null else wp end,
         attended, payment, device_token_hash, added_by_admin
  from w
  order by is_conf desc, position, coalesce(wp, 0), created_at
$$;

-- ───────────────────────── sorteio ─────────────────────────

create or replace function _draw(p_round uuid, p_actor text, p_force_rotation boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r rounds;
  gks uuid[]; fields uuid[];
  teams team[];
  field_order team[];
  n_gk int; i int;
begin
  select * into r from rounds where id = p_round for update;
  if r.status in ('played', 'cancelled') then
    raise exception 'Essa rodada já foi encerrada.' using errcode = 'P0001';
  end if;

  -- Sorteio novo: limpa times anteriores e recalcula confirmados pela ordem de inscrição.
  update signups set team = null where round_id = p_round;

  select array_agg(signup_id order by gen_random_uuid()) into gks
    from _entries(p_round) where slot = 'confirmed' and position = 'gk';
  select array_agg(signup_id order by gen_random_uuid()) into fields
    from _entries(p_round) where slot = 'confirmed' and position = 'field';
  n_gk := coalesce(array_length(gks, 1), 0);

  if n_gk < 4 and not (p_force_rotation or r.rotation_ok) then
    return jsonb_build_object('ok', false, 'reason', 'missing_gk', 'missing_gk', 4 - n_gk);
  end if;

  select array_agg(t order by gen_random_uuid()) into teams
    from unnest(enum_range(null::team)) t;

  for i in 1 .. least(n_gk, 4) loop
    update signups set team = teams[i] where id = gks[i];
  end loop;
  -- Linha em rodízio: primeiro os times sem goleiro, garantindo diferença máxima de 1.
  field_order := teams[least(n_gk, 4) + 1 : 4] || teams[1 : least(n_gk, 4)];
  for i in 1 .. coalesce(array_length(fields, 1), 0) loop
    update signups set team = field_order[((i - 1) % 4) + 1] where id = fields[i];
  end loop;

  update rounds set status = 'drawn', drawn_at = now(),
                    rotation_ok = rotation_ok or p_force_rotation
   where id = p_round;
  perform _log(p_round, p_actor, 'sorteio', jsonb_build_object('goleiros', n_gk,
          'linha', coalesce(array_length(fields, 1), 0)));
  return jsonb_build_object('ok', true, 'teams_without_gk', to_jsonb(teams[least(n_gk, 4) + 1 : 4]));
end $$;

-- ───────────────────────── avanço automático (cron + a cada visita) ─────────────────────────

create or replace function tick(p_now timestamptz default now())
returns uuid language plpgsql security definer set search_path = public as $$
declare
  sch record; rid uuid; r rounds;
begin
  -- Rodadas cujo jogo já acabou viram histórico.
  update rounds set status = 'played'
   where status in ('open', 'closed', 'drawn') and game_at + interval '3 hours' <= p_now;

  select * into sch from _schedule_for(p_now);
  insert into rounds (game_at, deadline_at, draw_at)
       values (sch.game_at, sch.deadline_at, sch.draw_at)
  on conflict (game_at) do nothing;
  select * into r from rounds where game_at = sch.game_at;
  rid := r.id;

  if r.status = 'open' and p_now >= r.deadline_at then
    update rounds set status = 'closed' where id = rid;
    perform _log(rid, 'sistema', 'inscricoes_encerradas');
    r.status := 'closed';
  end if;
  if r.status = 'closed' and p_now >= r.draw_at then
    perform _draw(rid, 'sistema');
  end if;
  return rid;
end $$;

-- ───────────────────────── leitura pública ─────────────────────────

create or replace function _round_json(p_round uuid, p_tokens text[], p_admin boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'round', (select to_jsonb(r) from rounds r where r.id = p_round),
    'entries', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', e.signup_id, 'name', e.name, 'position', e.position, 'team', e.team,
          'slot', e.slot, 'wait_pos', e.wait_pos, 'is_monthly', e.is_monthly,
          'mine', coalesce(e.device_token_hash = any (select _hash(t) from unnest(p_tokens) t), false),
          'attended', case when p_admin then to_jsonb(e.attended) end,
          'created_at', e.created_at
        )
        || case when p_admin or coalesce(e.device_token_hash = any (select _hash(t) from unnest(p_tokens) t), false)
             then jsonb_build_object('payment', e.payment) else '{}' end
        || case when p_admin then jsonb_build_object('whatsapp', e.whatsapp, 'player_id', e.player_id,
             'added_by_admin', e.added_by_admin) else '{}' end
      ) from _entries(p_round) e), '[]')
  )
$$;

create or replace function _settings_public() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('location', location, 'daily_price_cents', daily_price_cents,
         'monthly_price_cents', monthly_price_cents, 'pix_key', pix_key, 'pix_name', pix_name,
         'monthly_enabled', monthly_enabled)
  from settings where id = 1
$$;

-- Quadro da rodada atual. p_tokens = tokens guardados no aparelho (identificam "minha inscrição").
create or replace function get_board(p_tokens text[] default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare rid uuid := tick();
begin
  return _round_json(rid, p_tokens, false) || jsonb_build_object('settings', _settings_public());
end $$;

create or replace function get_history(p_limit int default 12)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by (x -> 'round' ->> 'game_at') desc), '[]')
  from (select _round_json(r.id, '{}', false) as x
          from rounds r where r.status in ('played', 'cancelled', 'drawn')
         order by r.game_at desc limit p_limit) h
$$;

-- ───────────────────────── ações do jogador ─────────────────────────

create or replace function _signup(p_name text, p_whatsapp text, p_position player_position,
                                  p_token text, p_now timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  rid uuid := tick(p_now);
  r rounds; pid uuid; wa text := _norm_whatsapp(p_whatsapp);
  nm text := initcap(regexp_replace(trim(p_name), '\s+', ' ', 'g'));
  monthly boolean; sid uuid; e record;
  lim int := case p_position when 'gk' then 4 else 24 end;
begin
  if length(coalesce(p_token, '')) < 16 then raise exception 'Token inválido.' using errcode = 'P0001'; end if;
  select * into r from rounds where id = rid for update; -- serializa inscrições da rodada
  if r.status <> 'open' then
    raise exception 'As inscrições desta semana estão encerradas.' using errcode = 'P0001';
  end if;

  insert into players (name, whatsapp) values (nm, wa)
  on conflict (whatsapp) do update set name = excluded.name
  returning id, is_monthly into pid, monthly;

  if exists (select 1 from signups where round_id = rid and player_id = pid and cancelled_at is null) then
    raise exception 'Esse WhatsApp já está inscrito nesta semana.' using errcode = 'P0001';
  end if;
  if (select count(*) from _entries(rid) where slot <> 'confirmed') >= 6
     and (select count(*) from _entries(rid) where slot = 'confirmed' and position = p_position) >= lim then
    raise exception 'Lista e espera cheias para essa posição.' using errcode = 'P0001';
  end if;

  insert into signups (round_id, player_id, position, is_monthly, device_token_hash, payment)
  values (rid, pid, p_position, monthly, _hash(p_token), case when monthly then 'exempt' else 'pending' end::payment_status)
  returning id into sid;
  perform _log(rid, 'jogador', 'inscricao', jsonb_build_object('nome', nm, 'posicao', p_position));

  select * into e from _entries(rid) where signup_id = sid;
  return jsonb_build_object('id', sid, 'slot', e.slot, 'wait_pos', e.wait_pos, 'name', nm);
end $$;

create or replace function signup(p_name text, p_whatsapp text, p_position player_position, p_token text)
returns jsonb language sql security definer set search_path = public as $$
  select _signup(p_name, p_whatsapp, p_position, p_token, now())
$$;

-- Cancela e, se o sorteio já saiu, coloca o 1º da espera da mesma posição no mesmo time.
create or replace function _cancel(p_signup uuid, p_actor text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s signups; rep uuid; r rounds;
begin
  select * into s from signups where id = p_signup and cancelled_at is null for update;
  if not found then raise exception 'Inscrição não encontrada.' using errcode = 'P0001'; end if;
  select * into r from rounds where id = s.round_id for update;
  if r.status in ('played', 'cancelled') then raise exception 'Rodada encerrada.' using errcode = 'P0001'; end if;

  update signups set cancelled_at = now() where id = p_signup;
  if s.team is not null then
    select signup_id into rep from _entries(s.round_id)
     where slot = 'waitlist' and position = s.position order by wait_pos limit 1;
    if rep is not null then update signups set team = s.team where id = rep; end if;
  end if;
  perform _log(s.round_id, p_actor, 'cancelamento',
               jsonb_build_object('signup', p_signup, 'substituto', rep, 'time', s.team));
  return jsonb_build_object('ok', true, 'replacement', rep, 'team', s.team);
end $$;

create or replace function cancel_signup(p_signup uuid, p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from signups where id = p_signup and device_token_hash = _hash(p_token)) then
    raise exception 'Só quem se inscreveu (ou um admin) pode cancelar.' using errcode = '42501';
  end if;
  return _cancel(p_signup, 'jogador');
end $$;

create or replace function claim_payment(p_signup uuid, p_token text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update signups set payment = 'claimed'
   where id = p_signup and device_token_hash = _hash(p_token) and payment = 'pending';
  if not found then raise exception 'Não foi possível marcar o pagamento.' using errcode = 'P0001'; end if;
  perform _log(round_id, 'jogador', 'pagamento_avisado', jsonb_build_object('signup', p_signup))
     from signups where id = p_signup;
end $$;

-- ───────────────────────── admin ─────────────────────────

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$ select _is_admin() $$;

create or replace function admin_board(p_round uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  perform _require_admin();
  rid := coalesce(p_round, tick());
  return _round_json(rid, '{}', true)
    || jsonb_build_object('settings', (select to_jsonb(s) from settings s where id = 1),
                          'admins', (select jsonb_agg(email order by email) from admins));
end $$;

create or replace function admin_add(p_name text, p_whatsapp text, p_position player_position,
                                     p_round uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me text := _require_admin(); rid uuid := coalesce(p_round, tick()); pid uuid; monthly boolean; sid uuid;
  wa text := case when coalesce(trim(p_whatsapp), '') = '' then 'sem-whatsapp-' || gen_random_uuid()
                  else _norm_whatsapp(p_whatsapp) end;
  nm text := initcap(regexp_replace(trim(p_name), '\s+', ' ', 'g'));
begin
  perform 1 from rounds where id = rid for update;
  insert into players (name, whatsapp) values (nm, wa)
  on conflict (whatsapp) do update set name = excluded.name
  returning id, is_monthly into pid, monthly;
  if exists (select 1 from signups where round_id = rid and player_id = pid and cancelled_at is null) then
    raise exception 'Esse jogador já está na lista.' using errcode = 'P0001';
  end if;
  insert into signups (round_id, player_id, position, is_monthly, added_by_admin, payment)
  values (rid, pid, p_position, monthly, me, case when monthly then 'exempt' else 'pending' end::payment_status)
  returning id into sid;
  perform _log(rid, me, 'admin_adicionou', jsonb_build_object('nome', nm));
  return jsonb_build_object('id', sid);
end $$;

create or replace function admin_remove(p_signup uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin return _cancel(p_signup, _require_admin()); end $$;

create or replace function admin_set_position(p_signup uuid, p_position player_position) returns void
language plpgsql security definer set search_path = public as $$
declare me text := _require_admin();
begin
  update signups set position = p_position where id = p_signup;
  perform _log(round_id, me, 'posicao', jsonb_build_object('signup', p_signup, 'posicao', p_position))
     from signups where id = p_signup;
end $$;

create or replace function admin_set_team(p_signup uuid, p_team team) returns void
language plpgsql security definer set search_path = public as $$
declare me text := _require_admin();
begin
  update signups set team = p_team where id = p_signup;
  perform _log(round_id, me, 'time_manual', jsonb_build_object('signup', p_signup, 'time', p_team))
     from signups where id = p_signup;
end $$;

create or replace function admin_draw(p_force_rotation boolean default false, p_round uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me text := _require_admin();
begin return _draw(coalesce(p_round, tick()), me, p_force_rotation); end $$;

create or replace function admin_set_round_status(p_round uuid, p_status round_status, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare me text := _require_admin();
begin
  update rounds set status = p_status, note = coalesce(p_note, note),
         rotation_ok = case when p_status = 'open' then false else rotation_ok end
   where id = p_round;
  if p_status = 'open' then update signups set team = null where round_id = p_round; end if;
  perform _log(p_round, me, 'status_rodada', jsonb_build_object('status', p_status));
end $$;

create or replace function admin_set_attended(p_signup uuid, p_attended boolean) returns void
language plpgsql security definer set search_path = public as $$
begin perform _require_admin(); update signups set attended = p_attended where id = p_signup; end $$;

create or replace function admin_set_payment(p_signup uuid, p_payment payment_status) returns void
language plpgsql security definer set search_path = public as $$
declare me text := _require_admin();
begin
  update signups set payment = p_payment where id = p_signup;
  perform _log(round_id, me, 'pagamento', jsonb_build_object('signup', p_signup, 'status', p_payment))
     from signups where id = p_signup;
end $$;

create or replace function admin_update_settings(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _require_admin();
  update settings set
    game_weekday = coalesce((p ->> 'game_weekday')::int, game_weekday),
    game_time = coalesce(p ->> 'game_time', game_time),
    deadline_weekday = coalesce((p ->> 'deadline_weekday')::int, deadline_weekday),
    deadline_time = coalesce(p ->> 'deadline_time', deadline_time),
    draw_weekday = coalesce((p ->> 'draw_weekday')::int, draw_weekday),
    draw_time = coalesce(p ->> 'draw_time', draw_time),
    location = coalesce(p ->> 'location', location),
    daily_price_cents = coalesce((p ->> 'daily_price_cents')::int, daily_price_cents),
    monthly_price_cents = coalesce((p ->> 'monthly_price_cents')::int, monthly_price_cents),
    pix_key = coalesce(p ->> 'pix_key', pix_key),
    pix_name = coalesce(p ->> 'pix_name', pix_name),
    monthly_enabled = coalesce((p ->> 'monthly_enabled')::boolean, monthly_enabled),
    updated_at = now()
  where id = 1;
  -- Atualiza datas da rodada aberta que ainda não teve inscrição encerrada.
  update rounds r set game_at = s.game_at, deadline_at = s.deadline_at, draw_at = s.draw_at
    from _schedule_for(now()) s
   where r.status = 'open'
     and not exists (select 1 from rounds x where x.game_at = s.game_at and x.id <> r.id)
     and r.game_at > now();
end $$;

create or replace function admin_players() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when _is_admin() then coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.name, 'whatsapp', p.whatsapp, 'is_monthly', p.is_monthly,
      'games', (select count(*) from signups s join rounds r on r.id = s.round_id
                 where s.player_id = p.id and s.cancelled_at is null and s.team is not null and r.status = 'played'),
      'absences', (select count(*) from signups s where s.player_id = p.id and s.attended = false)
    ) order by p.is_monthly desc, p.name), '[]') end
  from players p
$$;

create or replace function admin_set_monthly(p_player uuid, p_monthly boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me text := _require_admin();
begin
  update players set is_monthly = p_monthly where id = p_player;
  perform _log(null, me, 'mensalista', jsonb_build_object('player', p_player, 'mensalista', p_monthly));
end $$;

create or replace function admin_set_admins(p_emails text[]) returns void
language plpgsql security definer set search_path = public as $$
declare me text := _require_admin();
begin
  if not (me = any (select lower(trim(e)) from unnest(p_emails) e)) then
    raise exception 'Você não pode remover a si mesmo.' using errcode = 'P0001';
  end if;
  delete from admins where email <> all (select lower(trim(e)) from unnest(p_emails) e);
  insert into admins (email) select distinct lower(trim(e)) from unnest(p_emails) e where trim(e) <> ''
  on conflict do nothing;
end $$;

-- ───────────────────────── permissões ─────────────────────────

revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function get_board(text[]), get_history(int),
  signup(text, text, player_position, text), cancel_signup(uuid, text),
  claim_payment(uuid, text), is_admin() to anon, authenticated;
grant execute on function admin_board(uuid), admin_add(text, text, player_position, uuid),
  admin_remove(uuid), admin_set_position(uuid, player_position), admin_set_team(uuid, team),
  admin_draw(boolean, uuid), admin_set_round_status(uuid, round_status, text),
  admin_set_attended(uuid, boolean), admin_set_payment(uuid, payment_status),
  admin_update_settings(jsonb), admin_players(), admin_set_monthly(uuid, boolean),
  admin_set_admins(text[]) to authenticated;
-- Funções novas não ficam executáveis por padrão.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- ───────────────────────── cron: avança a rodada a cada 5 minutos ─────────────────────────
create extension if not exists pg_cron;
select cron.schedule('pelada-tick', '*/5 * * * *', $$select public.tick()$$);
