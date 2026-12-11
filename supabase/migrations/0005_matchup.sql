-- Confronto "quem ganha fica" sorteado junto com os times:
-- matchup = {"first": [time, time], "queue": [time, time]} (1º jogo + ordem de quem entra).

alter table rounds add column if not exists matchup jsonb;

create or replace function _draw(p_round uuid, p_actor text, p_force_rotation boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r rounds;
  gks uuid[]; fields uuid[];
  teams team[];
  field_order team[];
  order_teams team[];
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

  -- Confronto "quem ganha fica": sorteio independente do dos goleiros.
  select array_agg(t order by gen_random_uuid()) into order_teams
    from unnest(enum_range(null::team)) t;

  update rounds set status = 'drawn', drawn_at = now(),
                    rotation_ok = rotation_ok or p_force_rotation,
                    matchup = jsonb_build_object('first', to_jsonb(order_teams[1:2]), 'queue', to_jsonb(order_teams[3:4]))
   where id = p_round;
  perform _log(p_round, p_actor, 'sorteio', jsonb_build_object('goleiros', n_gk,
          'linha', coalesce(array_length(fields, 1), 0), 'confronto', to_jsonb(order_teams)));
  return jsonb_build_object('ok', true, 'teams_without_gk', to_jsonb(teams[least(n_gk, 4) + 1 : 4]),
                            'matchup', jsonb_build_object('first', to_jsonb(order_teams[1:2]), 'queue', to_jsonb(order_teams[3:4])));
end $$;

create or replace function admin_set_round_status(p_round uuid, p_status round_status, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare me text := _require_admin();
begin
  update rounds set status = p_status, note = coalesce(p_note, note),
         rotation_ok = case when p_status = 'open' then false else rotation_ok end,
         matchup = case when p_status = 'open' then null else matchup end
   where id = p_round;
  if p_status = 'open' then update signups set team = null where round_id = p_round; end if;
  perform _log(p_round, me, 'status_rodada', jsonb_build_object('status', p_status));
end $$;
