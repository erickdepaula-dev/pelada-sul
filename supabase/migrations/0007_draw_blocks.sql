-- Sorteio por blocos de 6 + "quem perder completa".
--
-- Regras:
--  • Time completo = 6 de linha (+ goleiro, quando os goleiros são dos times).
--  • A linha é sorteada em blocos: enche o 1º time com 6, depois o 2º, e assim por diante;
--    o último fica com o que sobrar (ex.: 20 de linha → 6, 6, 6 e 2). Com menos de 12,
--    são 2 times divididos ao meio.
--  • Goleiros:
--      4 → um por time;
--      3 → um por time nos 3 primeiros; o 4º time (se houver) completa o gol com quem perder;
--      2 → ficam FIXOS, um em cada gol, sem time (signups.fixed_gk);
--      0–1 → revezamento no gol (pede confirmação do admin, como antes).
--  • O 1º jogo é entre times completos; os incompletos ficam no fim da fila.
--  • Quando um time perde (report_loss, aberto a todos), ele vai para o fim da fila, entra o
--    próximo, e se o time que entra (ou o que ficou) estiver incompleto, o app sorteia entre os
--    jogadores do perdedor quem completa. O empréstimo vale enquanto o time estiver em campo.
--
-- Estado do jogo em rounds.matchup:
--   { first, queue, gk_mode: 'teams'|'fixed'|'rotation',
--     state: { field: [t, t], queue: [t...], loans: { time: [signup...] }, game: n },
--     games: [{ n, winner, loser, entering, lent: { time: [signup...] }, at }],
--     history: [state anterior a cada jogo] }

alter table signups add column if not exists fixed_gk boolean not null default false;

-- Depois do sorteio, confirmado = tem time OU é goleiro fixo.
create or replace function _entries(p_round uuid)
returns table (signup_id uuid, player_id uuid, name text, whatsapp text, "position" player_position,
               team team, is_monthly boolean, created_at timestamptz, slot text, wait_pos int,
               attended boolean, payment payment_status, device_token_hash text, added_by_admin text)
language sql stable security definer set search_path = public as $$
  with s as (select monthly_enabled from settings where id = 1),
  act as (
    select su.*, p.name, p.whatsapp,
           exists (select 1 from signups x where x.round_id = su.round_id and x.cancelled_at is null
                     and (x.team is not null or x.fixed_gk)) as drawn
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
      case when r.drawn then r.team is not null or r.fixed_gk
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

create or replace function _round_json(p_round uuid, p_tokens text[], p_admin boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'round', (select to_jsonb(r) from rounds r where r.id = p_round),
    'entries', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', e.signup_id, 'name', e.name, 'position', e.position, 'team', e.team,
          'fixed_gk', (select su.fixed_gk from signups su where su.id = e.signup_id),
          'slot', e.slot, 'wait_pos', e.wait_pos, 'is_monthly', e.is_monthly,
          'mine', coalesce(e.device_token_hash = any (select _hash(t) from unnest(p_tokens) t), false),
          'paid', e.payment in ('confirmed', 'exempt'),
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

-- Quantos faltam para o time ficar completo (linha + gol, conforme o modo dos goleiros).
create or replace function _team_missing(p_round uuid, p_team team, p_mode text)
returns int language sql stable security definer set search_path = public as $$
  select greatest(0, 6 - count(*) filter (where position = 'field'))::int
       + case when p_mode = 'teams' and count(*) filter (where position = 'gk') = 0 then 1 else 0 end
    from signups where round_id = p_round and team = p_team and cancelled_at is null
$$;

create or replace function _draw(p_round uuid, p_actor text, p_force_rotation boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r rounds;
  gks uuid[]; fields uuid[];
  teams team[]; ord team[];
  n_gk int; n_f int; n_teams int; i int;
  mode text;
  m jsonb;
begin
  select * into r from rounds where id = p_round for update;
  if r.status in ('played', 'cancelled') then
    raise exception 'Essa rodada já foi encerrada.' using errcode = 'P0001';
  end if;

  -- Sorteio novo: limpa times anteriores e recalcula confirmados pela ordem de inscrição.
  update signups set team = null, fixed_gk = false where round_id = p_round;

  select array_agg(signup_id order by gen_random_uuid()) into gks
    from _entries(p_round) where slot = 'confirmed' and position = 'gk';
  select array_agg(signup_id order by gen_random_uuid()) into fields
    from _entries(p_round) where slot = 'confirmed' and position = 'field';
  n_gk := coalesce(array_length(gks, 1), 0);
  n_f := coalesce(array_length(fields, 1), 0);
  mode := case when n_gk >= 3 then 'teams' when n_gk = 2 then 'fixed' else 'rotation' end;

  if mode = 'rotation' and not (p_force_rotation or r.rotation_ok) then
    return jsonb_build_object('ok', false, 'reason', 'missing_gk', 'missing_gk', 2 - n_gk);
  end if;

  -- 2 a 4 times: quantos blocos de 6 a linha forma (e um time para cada goleiro, se forem 3 ou 4).
  n_teams := least(4, greatest(2, ceil(n_f / 6.0)::int, case when mode = 'teams' then n_gk else 0 end));
  select array_agg(t order by gen_random_uuid()) into teams
    from unnest(enum_range(null::team)) t;
  teams := teams[1:n_teams];

  for i in 1 .. n_f loop
    update signups
       set team = case when n_f < 12 then teams[((i - 1) % 2) + 1]
                       else teams[least((i - 1) / 6 + 1, n_teams)] end
     where id = fields[i];
  end loop;

  if mode = 'fixed' then
    update signups set fixed_gk = true where id = any (gks);
  else
    -- Os primeiros times (os completos) recebem os goleiros.
    for i in 1 .. least(n_gk, n_teams) loop
      update signups set team = teams[i] where id = gks[i];
    end loop;
  end if;

  -- Confronto: completos primeiro (ordem sorteada), incompletos no fim (o mais completo antes).
  select array_agg(t order by _team_missing(p_round, t, mode), gen_random_uuid()) into ord
    from unnest(teams) t;

  m := jsonb_build_object(
    'first', to_jsonb(ord[1:2]), 'queue', to_jsonb(coalesce(ord[3:4], '{}')), 'gk_mode', mode,
    'state', jsonb_build_object('field', to_jsonb(ord[1:2]), 'queue', to_jsonb(coalesce(ord[3:4], '{}')),
                                'loans', '{}'::jsonb, 'game', 1),
    'games', '[]'::jsonb, 'history', '[]'::jsonb);

  update rounds set status = 'drawn', drawn_at = now(),
                    rotation_ok = rotation_ok or p_force_rotation,
                    matchup = m
   where id = p_round;
  perform _log(p_round, p_actor, 'sorteio', jsonb_build_object('goleiros', n_gk, 'linha', n_f,
          'times', n_teams, 'goleiros_modo', mode, 'confronto', to_jsonb(ord)));
  return jsonb_build_object('ok', true, 'gk_mode', mode, 'matchup', m - 'state' - 'games' - 'history');
end $$;

-- ───────────────────────── "Time X perdeu" ─────────────────────────

create or replace function report_loss(p_round uuid, p_loser team)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r rounds; m jsonb; st jsonb; mode text;
  fld team[]; q team[]; winner team; entering team; t team;
  loans jsonb; lent jsonb := '{}'; pool uuid[]; pick uuid[]; on_team uuid[];
  n_field int; has_gk boolean; game int;
begin
  select * into r from rounds where id = p_round for update;
  if r.status <> 'drawn' or r.matchup -> 'state' is null then
    raise exception 'Os times ainda não foram sorteados.' using errcode = 'P0001';
  end if;
  m := r.matchup; st := m -> 'state'; mode := m ->> 'gk_mode';
  game := (st ->> 'game')::int;
  fld := array(select jsonb_array_elements_text(st -> 'field'))::team[];
  q := array(select jsonb_array_elements_text(st -> 'queue'))::team[];
  if not p_loser = any (fld) then
    raise exception 'Esse time não está em campo.' using errcode = 'P0001';
  end if;
  winner := case when fld[1] = p_loser then fld[2] else fld[1] end;

  if cardinality(q) = 0 then
    -- Só 2 times: ninguém sai, só conta o jogo.
    entering := p_loser;
    loans := coalesce(st -> 'loans', '{}');
  else
    entering := q[1];
    q := q[2:] || p_loser;
    -- Quem perdeu sai e devolve quem pegou emprestado; quem entra começa sem empréstimos;
    -- quem ficou devolve os jogadores do time que está entrando.
    loans := coalesce(st -> 'loans', '{}') - p_loser::text - entering::text;
    loans := jsonb_set(loans, array[winner::text], coalesce((
      select jsonb_agg(x) from jsonb_array_elements_text(loans -> winner::text) x
        join signups s on s.id = x::uuid
       where s.cancelled_at is null and s.team is distinct from entering), '[]'));

    -- Banco do perdedor: os jogadores dele que não estão emprestados a quem ficou.
    select array_agg(id order by gen_random_uuid()) into pool
      from signups
     where round_id = p_round and team = p_loser and cancelled_at is null
       and not coalesce(loans -> winner::text, '[]') ? id::text;
    pool := coalesce(pool, '{}');

    foreach t in array array[entering, winner] loop
      select array_agg(x::uuid) into on_team from jsonb_array_elements_text(loans -> t::text) x;
      on_team := coalesce(on_team, '{}') || coalesce(array(
        select id from signups where round_id = p_round and team = t and cancelled_at is null), '{}');
      select count(*) filter (where position = 'field'), bool_or(position = 'gk')
        into n_field, has_gk
        from signups where id = any (on_team) and cancelled_at is null;

      pick := array(
        (select id from signups where id = any (pool) and position = 'field'
          order by array_position(pool, id) limit greatest(0, 6 - n_field))
        union all
        (select id from signups where id = any (pool) and position = 'gk'
              and mode = 'teams' and not coalesce(has_gk, false)
          order by array_position(pool, id) limit 1));
      if cardinality(pick) > 0 then
        pool := array(select x from unnest(pool) x where not x = any (pick));
        loans := jsonb_set(loans, array[t::text], coalesce(loans -> t::text, '[]') || to_jsonb(pick));
        lent := lent || jsonb_build_object(t::text, to_jsonb(pick));
      end if;
    end loop;
  end if;

  m := jsonb_set(m, '{history}', coalesce(m -> 'history', '[]') || jsonb_build_array(st));
  m := jsonb_set(m, '{games}', coalesce(m -> 'games', '[]') || jsonb_build_array(jsonb_build_object(
         'n', game, 'winner', winner, 'loser', p_loser, 'entering', entering, 'lent', lent, 'at', now())));
  m := jsonb_set(m, '{state}', jsonb_build_object(
         'field', to_jsonb(array[winner, entering]), 'queue', to_jsonb(q), 'loans', loans, 'game', game + 1));
  update rounds set matchup = m where id = p_round;
  perform _log(p_round, 'publico', 'jogo', jsonb_build_object('jogo', game, 'vencedor', winner,
               'perdedor', p_loser, 'entra', entering, 'completam', lent));
  return jsonb_build_object('ok', true, 'winner', winner, 'entering', entering, 'lent', lent);
end $$;

create or replace function undo_game(p_round uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r rounds; m jsonb; n int;
begin
  select * into r from rounds where id = p_round for update;
  m := r.matchup;
  n := coalesce(jsonb_array_length(m -> 'history'), 0);
  if r.status <> 'drawn' or n = 0 then
    raise exception 'Não há jogo para desfazer.' using errcode = 'P0001';
  end if;
  m := jsonb_set(m, '{state}', m -> 'history' -> (n - 1));
  m := jsonb_set(m, '{history}', (m -> 'history') - (n - 1));
  m := jsonb_set(m, '{games}', (m -> 'games') - (jsonb_array_length(m -> 'games') - 1));
  update rounds set matchup = m where id = p_round;
  perform _log(p_round, 'publico', 'jogo_desfeito', jsonb_build_object('jogo', n));
  return jsonb_build_object('ok', true);
end $$;

-- ───────────────────────── ajustes nas funções existentes ─────────────────────────

create or replace function _cancel(p_signup uuid, p_actor text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s signups; rep uuid; r rounds;
begin
  select * into s from signups where id = p_signup and cancelled_at is null for update;
  if not found then raise exception 'Inscrição não encontrada.' using errcode = 'P0001'; end if;
  select * into r from rounds where id = s.round_id for update;
  if r.status in ('played', 'cancelled') then raise exception 'Rodada encerrada.' using errcode = 'P0001'; end if;

  update signups set cancelled_at = now() where id = p_signup;
  if s.team is not null or s.fixed_gk then
    select signup_id into rep from _entries(s.round_id)
     where slot = 'waitlist' and position = s.position order by wait_pos limit 1;
    if rep is not null then update signups set team = s.team, fixed_gk = s.fixed_gk where id = rep; end if;
  end if;
  perform _log(s.round_id, p_actor, 'cancelamento',
               jsonb_build_object('signup', p_signup, 'substituto', rep, 'time', s.team));
  return jsonb_build_object('ok', true, 'replacement', rep, 'team', s.team);
end $$;

create or replace function admin_set_team(p_signup uuid, p_team team) returns void
language plpgsql security definer set search_path = public as $$
declare me text := _require_admin();
begin
  update signups set team = p_team, fixed_gk = false where id = p_signup;
  perform _log(round_id, me, 'time_manual', jsonb_build_object('signup', p_signup, 'time', p_team))
     from signups where id = p_signup;
end $$;

create or replace function admin_set_fixed_gk(p_signup uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me text := _require_admin();
begin
  update signups set team = null, fixed_gk = true where id = p_signup and position = 'gk';
  perform _log(round_id, me, 'goleiro_fixo', jsonb_build_object('signup', p_signup))
     from signups where id = p_signup;
end $$;

create or replace function admin_set_round_status(p_round uuid, p_status round_status, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare me text := _require_admin();
begin
  update rounds set status = p_status, note = coalesce(p_note, note),
         rotation_ok = case when p_status = 'open' then false else rotation_ok end,
         matchup = case when p_status = 'open' then null else matchup end
   where id = p_round;
  if p_status = 'open' then update signups set team = null, fixed_gk = false where round_id = p_round; end if;
  perform _log(p_round, me, 'status_rodada', jsonb_build_object('status', p_status));
end $$;

revoke all on function _team_missing(uuid, team, text), report_loss(uuid, team), undo_game(uuid),
  admin_set_fixed_gk(uuid) from public, anon, authenticated;
grant execute on function report_loss(uuid, team), undo_game(uuid) to anon, authenticated;
grant execute on function admin_set_fixed_gk(uuid) to authenticated;
