-- Mudar horários nas Config também ajusta a rodada da semana que já fechou as inscrições mas
-- ainda não foi sorteada. Se o novo prazo ainda não passou, as inscrições reabrem.
-- (Antes só a rodada 'open' era ajustada: a rodada fechada ficava com o prazo antigo e o
-- "Reabrir inscrições" fechava de novo na hora.)

create or replace function _apply_schedule() returns void
language plpgsql security definer set search_path = public as $$
begin
  update rounds r set game_at = s.game_at, deadline_at = s.deadline_at, draw_at = s.draw_at,
         status = case when r.status = 'closed' and s.deadline_at > now() then 'open' else r.status end
    from _schedule_for(now()) s
   where r.status in ('open', 'closed')
     and not exists (select 1 from rounds x where x.game_at = s.game_at and x.id <> r.id)
     and r.game_at > now();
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
  perform _apply_schedule();
end $$;

revoke all on function _apply_schedule() from public, anon, authenticated;

-- Aplica agora os horários que já estão salvos nas Config à rodada desta semana.
select _apply_schedule();
