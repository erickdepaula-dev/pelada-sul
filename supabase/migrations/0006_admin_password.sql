-- Login dos admins com e-mail + senha (sem depender de envio de e-mail).
-- Um admin logado define a senha de qualquer e-mail da lista de admins. Se a pessoa ainda
-- não tem conta no Supabase Auth, a conta é criada já confirmada. A senha fica só como
-- hash bcrypt (o mesmo formato do Supabase Auth) e nunca vai para o audit_log.

create or replace function admin_set_password(p_email text, p_password text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  me text := _require_admin();
  em text := lower(trim(p_email));
  uid uuid;
begin
  if not exists (select 1 from admins where email = em) then
    raise exception 'Esse e-mail não está na lista de admins.' using errcode = 'P0001';
  end if;
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'A senha precisa ter pelo menos 8 caracteres.' using errcode = 'P0001';
  end if;

  select id into uid from auth.users where lower(email) = em limit 1;
  if uid is not null then
    update auth.users
       set encrypted_password = crypt(p_password, gen_salt('bf')),
           email_confirmed_at = coalesce(email_confirmed_at, now()),
           updated_at = now()
     where id = uid;
  else
    uid := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
            crypt(p_password, gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at)
    values (gen_random_uuid(), uid, uid::text, 'email',
            jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), now(), now(), now());
  end if;

  perform _log(null, me, 'senha_admin', jsonb_build_object('email', em));
end $$;

revoke all on function admin_set_password(text, text) from public, anon;
grant execute on function admin_set_password(text, text) to authenticated;
