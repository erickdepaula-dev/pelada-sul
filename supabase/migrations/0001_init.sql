-- Pelada SUL — esquema inicial.
-- Todo acesso passa pelo servidor Next.js com a service role; o RLS fica ligado SEM
-- políticas, então as chaves públicas (anon/publishable) não leem nem escrevem nada.

create extension if not exists pgcrypto;

create table settings (
  id                int primary key default 1 check (id = 1),
  game_weekday      int  not null default 2 check (game_weekday between 0 and 6),
  game_time         text not null default '22:30',
  deadline_weekday  int  not null default 2 check (deadline_weekday between 0 and 6),
  deadline_time     text not null default '12:00',
  draw_weekday      int  not null default 2 check (draw_weekday between 0 and 6),
  draw_time         text not null default '22:00',
  location          text not null default '',
  daily_price_cents int  not null default 0,
  monthly_price_cents int not null default 0,
  pix_key           text not null default '',
  pix_name          text not null default '',
  monthly_enabled   boolean not null default false,
  updated_at        timestamptz not null default now()
);
insert into settings (id) values (1);

create table admins (
  email      text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);

create table players (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) between 2 and 40),
  whatsapp   text not null unique, -- só dígitos com DDI, ex.: 5561999998888
  is_monthly boolean not null default false,
  created_at timestamptz not null default now()
);

create type round_status as enum ('open', 'closed', 'drawn', 'played', 'cancelled');
create type team as enum ('preto', 'azul', 'verde', 'amarelo');
create type player_position as enum ('gk', 'field');
create type payment_status as enum ('pending', 'claimed', 'confirmed', 'exempt');

create table rounds (
  id          uuid primary key default gen_random_uuid(),
  game_at     timestamptz not null unique,
  deadline_at timestamptz not null,
  draw_at     timestamptz not null,
  status      round_status not null default 'open',
  rotation_ok boolean not null default false, -- admin autorizou sortear sem 4 goleiros
  drawn_at    timestamptz,
  note        text not null default '',
  created_at  timestamptz not null default now()
);

create table signups (
  id                uuid primary key default gen_random_uuid(),
  round_id          uuid not null references rounds(id) on delete cascade,
  player_id         uuid not null references players(id) on delete cascade,
  position          player_position not null,
  team              team,
  is_monthly        boolean not null default false,
  cancelled_at      timestamptz,
  device_token_hash text,
  added_by_admin    text,
  attended          boolean,
  payment           payment_status not null default 'pending',
  created_at        timestamptz not null default clock_timestamp()
);
-- Um WhatsApp por rodada (inscrições canceladas não contam).
create unique index signups_one_active_per_player on signups (round_id, player_id) where cancelled_at is null;
create index signups_round on signups (round_id, created_at);

create table monthly_payments (
  player_id uuid not null references players(id) on delete cascade,
  month     text not null check (month ~ '^\d{4}-\d{2}$'),
  status    payment_status not null default 'pending',
  primary key (player_id, month)
);

create table audit_log (
  id         bigint generated always as identity primary key,
  round_id   uuid references rounds(id) on delete cascade,
  actor      text not null, -- e-mail do admin, 'jogador' ou 'sistema'
  action     text not null,
  detail     jsonb not null default '{}',
  created_at timestamptz not null default now()
);

alter table settings         enable row level security;
alter table admins           enable row level security;
alter table players          enable row level security;
alter table rounds           enable row level security;
alter table signups          enable row level security;
alter table monthly_payments enable row level security;
alter table audit_log        enable row level security;
