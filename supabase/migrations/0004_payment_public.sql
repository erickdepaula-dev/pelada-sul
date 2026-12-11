-- Regra: o jogador avisa "Já paguei" (payment = 'claimed'), mas só conta como PAGO quando o
-- admin confirma ('confirmed'). A listagem pública mostra para todos apenas pago/pendente
-- ("paid"); o detalhe "avisou que pagou" continua visível só para o próprio jogador e o admin.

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

-- A chave Pix é configurada pelo painel (Admin → Config), não aqui.
