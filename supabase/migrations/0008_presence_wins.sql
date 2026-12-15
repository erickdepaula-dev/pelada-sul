-- Sorteio com presença + vitórias por formação.
--
-- Presença (o admin marca na aba Quadra, signups.attended):
--  • Se alguém já foi marcado presente na hora do sorteio, o sorteio usa a presença
--    (matchup.presence = true): os presentes são sorteados primeiro nos blocos de 6 e os
--    ausentes completam os últimos times. Se ninguém foi marcado, sorteia todos, como antes.
--  • O modo dos goleiros (um por time / fixos / revezamento) conta só os goleiros presentes.
--    Goleiro ausente vai para o gol do último time se ele não tiver goleiro; senão fica na espera.
--  • Enquanto não for marcado presente, o ausente não conta para o time: quem perder completa a
--    vaga dele, e ele não pode ser emprestado.
--
-- Vitórias: o time é a FORMAÇÃO (os jogadores em campo), não a cor. Cada jogo guarda em
-- games[].winner_lineup os jogadores do time que ganhou (sem goleiros fixos). A contagem e o
-- ranking são feitos na tela. Empate no topo: matchup.penalty guarda a formação que ganhou
-- nos pênaltis (só vale enquanto o empate continuar).

-- Presente de fato para o jogo: sem controle de presença, todos contam.
create or replace function _plays(p_attended boolean, p_presence boolean)
returns boolean language sql immutable set search_path = public as $$ select not coalesce(p_presence, false) or coalesce(p_attended, false) $$;

drop function if exists _team_missing(uuid, team, text);
create or replace function _team_missing(p_round uuid, p_team team, p_mode text, p_presence boolean)
returns int language sql stable security definer set search_path = public as $$
  select greatest(0, 6 - count(*) filter (where position = 'field'))::int
       + case when p_mode = 'teams' and count(*) filter (where position = 'gk') = 0 then 1 else 0 end
    from signups
   where round_id = p_round and team = p_team and cancelled_at is null and _plays(attended, p_presence)
$$;

create or replace function _draw(p_round uuid, p_actor text, p_force_rotation boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r rounds;
  gks uuid[]; away_gks uuid[]; fields uuid[];
  teams team[]; ord team[];
  n_gk int; n_f int; n_teams int; i int;
  mode text; presence boolean;
  m jsonb;
begin
  select * into r from rounds where id = p_round for update;
  if r.status in ('played', 'cancelled') then
    raise exception 'Essa rodada já foi encerrada.' using errcode = 'P0001';
  end if;

  -- Sorteio novo: limpa times anteriores e recalcula confirmados pela ordem de inscrição.
  update signups set team = null, fixed_gk = false where round_id = p_round;

  select bool_or(su.attended is true) into presence
    from _entries(p_round) e join signups su on su.id = e.signup_id where e.slot = 'confirmed';
  presence := coalesce(presence, false);

  -- Presentes primeiro (sorteados), ausentes no fim (sorteados entre si).
  select array_agg(e.signup_id order by gen_random_uuid()) into gks
    from _entries(p_round) e join signups su on su.id = e.signup_id
   where e.slot = 'confirmed' and e.position = 'gk' and _plays(su.attended, presence);
  select array_agg(e.signup_id order by gen_random_uuid()) into away_gks
    from _entries(p_round) e join signups su on su.id = e.signup_id
   where e.slot = 'confirmed' and e.position = 'gk' and not _plays(su.attended, presence);
  select array_agg(e.signup_id order by not _plays(su.attended, presence), gen_random_uuid()) into fields
    from _entries(p_round) e join signups su on su.id = e.signup_id
   where e.slot = 'confirmed' and e.position = 'field';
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
    -- Goleiro ausente: gol do último time, se estiver vazio. Os demais ficam na espera.
    if coalesce(array_length(away_gks, 1), 0) > 0 and not exists (
         select 1 from signups where round_id = p_round and team = teams[n_teams]
            and position = 'gk' and cancelled_at is null) then
      update signups set team = teams[n_teams] where id = away_gks[1];
    end if;
  end if;

  -- Confronto: completos primeiro (ordem sorteada), incompletos no fim (o mais completo antes).
  select array_agg(t order by _team_missing(p_round, t, mode, presence), gen_random_uuid()) into ord
    from unnest(teams) t;

  m := jsonb_build_object(
    'first', to_jsonb(ord[1:2]), 'queue', to_jsonb(coalesce(ord[3:4], '{}')), 'gk_mode', mode,
    'presence', presence,
    'state', jsonb_build_object('field', to_jsonb(ord[1:2]), 'queue', to_jsonb(coalesce(ord[3:4], '{}')),
                                'loans', '{}'::jsonb, 'game', 1),
    'games', '[]'::jsonb, 'history', '[]'::jsonb, 'penalty', null);

  update rounds set status = 'drawn', drawn_at = now(),
                    rotation_ok = rotation_ok or p_force_rotation,
                    matchup = m
   where id = p_round;
  perform _log(p_round, p_actor, 'sorteio', jsonb_build_object('goleiros', n_gk, 'linha', n_f,
          'times', n_teams, 'goleiros_modo', mode, 'presenca', presence, 'confronto', to_jsonb(ord)));
  return jsonb_build_object('ok', true, 'gk_mode', mode, 'matchup', m - 'state' - 'games' - 'history');
end $$;

-- Jogadores de um time em campo agora: os dele que estão jogando (não emprestados ao adversário)
-- + os que ele pegou emprestado.
create or replace function _lineup(p_round uuid, p_team team, p_loans jsonb, p_presence boolean)
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(id order by id), '{}') from (
    select id from signups
     where round_id = p_round and team = p_team and cancelled_at is null and _plays(attended, p_presence)
       and not exists (select 1 from jsonb_each(p_loans) l
                        where l.key <> p_team::text and l.value ? signups.id::text)
    union
    select x::uuid from jsonb_array_elements_text(coalesce(p_loans -> p_team::text, '[]')) x
      join signups s on s.id = x::uuid and s.cancelled_at is null
  ) l
$$;

create or replace function report_loss(p_round uuid, p_loser team)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r rounds; m jsonb; st jsonb; mode text; presence boolean;
  fld team[]; q team[]; winner team; entering team; t team;
  loans jsonb; lent jsonb := '{}'; pool uuid[]; pick uuid[]; on_team uuid[]; winner_lineup uuid[];
  n_field int; has_gk boolean; game int;
begin
  select * into r from rounds where id = p_round for update;
  if r.status <> 'drawn' or r.matchup -> 'state' is null then
    raise exception 'Os times ainda não foram sorteados.' using errcode = 'P0001';
  end if;
  m := r.matchup; st := m -> 'state'; mode := m ->> 'gk_mode';
  presence := coalesce((m ->> 'presence')::boolean, false);
  game := (st ->> 'game')::int;
  fld := array(select jsonb_array_elements_text(st -> 'field'))::team[];
  q := array(select jsonb_array_elements_text(st -> 'queue'))::team[];
  if not p_loser = any (fld) then
    raise exception 'Esse time não está em campo.' using errcode = 'P0001';
  end if;
  winner := case when fld[1] = p_loser then fld[2] else fld[1] end;
  -- A formação que ganhou este jogo (antes de qualquer troca).
  winner_lineup := _lineup(p_round, winner, coalesce(st -> 'loans', '{}'), presence);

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

    -- Banco do perdedor: os jogadores dele presentes que não estão emprestados a quem ficou.
    select array_agg(id order by gen_random_uuid()) into pool
      from signups
     where round_id = p_round and team = p_loser and cancelled_at is null and _plays(attended, presence)
       and not coalesce(loans -> winner::text, '[]') ? id::text;
    pool := coalesce(pool, '{}');

    foreach t in array array[entering, winner] loop
      select array_agg(x::uuid) into on_team from jsonb_array_elements_text(loans -> t::text) x;
      on_team := coalesce(on_team, '{}') || coalesce(array(
        select id from signups where round_id = p_round and team = t and cancelled_at is null
           and _plays(attended, presence)), '{}');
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
         'n', game, 'winner', winner, 'loser', p_loser, 'entering', entering, 'lent', lent,
         'winner_lineup', to_jsonb(winner_lineup), 'at', now())));
  m := jsonb_set(m, '{state}', jsonb_build_object(
         'field', to_jsonb(array[winner, entering]), 'queue', to_jsonb(q), 'loans', loans, 'game', game + 1));
  update rounds set matchup = m where id = p_round;
  perform _log(p_round, 'publico', 'jogo', jsonb_build_object('jogo', game, 'vencedor', winner,
               'perdedor', p_loser, 'entra', entering, 'completam', lent));
  return jsonb_build_object('ok', true, 'winner', winner, 'entering', entering, 'lent', lent);
end $$;

-- Pênaltis: qual formação empatada no topo fica com o título (null desfaz).
create or replace function set_penalty_winner(p_round uuid, p_lineup uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare r rounds; key jsonb;
begin
  select * into r from rounds where id = p_round for update;
  if r.status not in ('drawn', 'played') or r.matchup is null then
    raise exception 'Os times ainda não foram sorteados.' using errcode = 'P0001';
  end if;
  key := case when p_lineup is null then null
              else (select to_jsonb(array_agg(x order by x)) from unnest(p_lineup) x) end;
  if key is not null and not exists (
       select 1 from jsonb_array_elements(r.matchup -> 'games') g
        where (select to_jsonb(array_agg(x::uuid order by x::uuid))
                 from jsonb_array_elements_text(g -> 'winner_lineup') x) = key) then
    raise exception 'Essa formação não ganhou nenhum jogo.' using errcode = 'P0001';
  end if;
  update rounds set matchup = jsonb_set(matchup, '{penalty}', coalesce(key, 'null'::jsonb)) where id = p_round;
  perform _log(p_round, 'publico', 'penaltis', jsonb_build_object('formacao', key));
end $$;

-- Ausente (sorteio com presença e ainda não marcado) aparece para todos, para o time saber quem falta.
create or replace function _round_json(p_round uuid, p_tokens text[], p_admin boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'round', (select to_jsonb(r) from rounds r where r.id = p_round),
    'entries', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', e.signup_id, 'name', e.name, 'position', e.position, 'team', e.team,
          'fixed_gk', (select su.fixed_gk from signups su where su.id = e.signup_id),
          'absent', not _plays(e.attended, (select coalesce((r.matchup ->> 'presence')::boolean, false)
                                              from rounds r where r.id = p_round)),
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

revoke all on function _plays(boolean, boolean), _team_missing(uuid, team, text, boolean),
  _lineup(uuid, team, jsonb, boolean), set_penalty_winner(uuid, uuid[]) from public, anon, authenticated;
grant execute on function set_penalty_winner(uuid, uuid[]) to anon, authenticated;
