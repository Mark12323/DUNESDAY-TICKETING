-- =====================================================================
-- DUNESDAY ticketing schema
--
-- Inventory model
--   * Every physical seat-slot is a pre-created row in `seats`
--     (206 for Dune, 206 for Doom). Selling = changing a row's status,
--     never inserting. A trigger blocks inserting more rows than a
--     screening's capacity, so overselling is structurally impossible.
--   * A `pass` is what the buyer receives (one QR code). A pass for the
--     double product owns one Dune seat AND one Doom seat; a single pass
--     owns one seat.
--   * A deferred constraint trigger verifies at COMMIT time that every
--     sold pass owns exactly the seats its product requires, and that
--     seats are only sold for orders whose payment was verified.
-- =====================================================================

create table screenings (
  id          text primary key,                 -- 'dune', 'doom'
  title       text not null,
  short_title text not null,
  capacity    int  not null check (capacity > 0),
  hall        text,
  starts_at   timestamptz,
  sort_order  int  not null default 0
);

create table products (
  id          text primary key,                 -- 'double', 'dune', 'doom'
  name        text not null,
  tagline     text not null,
  price_kobo  bigint not null check (price_kobo > 0),
  active      boolean not null default true,
  sort_order  int not null default 0
);

create table product_screenings (
  product_id   text not null references products(id),
  screening_id text not null references screenings(id),
  primary key (product_id, screening_id)
);

create type order_status as enum (
  'pending',         -- seats held, waiting for payment
  'paid',            -- payment verified with provider, seats sold
  'expired',         -- hold lapsed without payment (seats may be reclaimed)
  'failed',          -- payment failed / could not be initialised
  'refund_pending',  -- money received but order cannot be fulfilled
  'refunded'
);

create table orders (
  id                 uuid primary key default gen_random_uuid(),
  reference          text not null unique,           -- sent to the payment provider
  idempotency_key    text not null unique,
  request_hash       text not null,                  -- detects idempotency-key reuse with another payload
  email              text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  full_name          text not null check (length(full_name) between 2 and 120),
  phone              text,
  status             order_status not null default 'pending',
  total_kobo         bigint not null check (total_kobo > 0),
  currency           char(3) not null default 'NGN',
  provider           text not null check (provider in ('paystack', 'flutterwave', 'mock')),
  provider_txn_id    text,
  paid_amount_kobo   bigint,
  authorization_url  text,
  hold_expires_at    timestamptz not null,
  paid_at            timestamptz,
  last_verified_at   timestamptz,
  note               text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint paid_has_timestamp check (status <> 'paid' or paid_at is not null),
  constraint provider_txn_unique unique (provider, provider_txn_id)
);
create index orders_status_idx on orders (status, hold_expires_at);
create index orders_email_idx on orders (lower(email));

create table passes (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references orders(id),
  product_id       text not null references products(id),
  code             text not null unique,             -- human readable, e.g. DNS-7K3Q-9XPA
  unit_price_kobo  bigint not null check (unit_price_kobo > 0),
  created_at       timestamptz not null default now()
);
create index passes_order_idx on passes (order_id);

create type seat_status as enum ('available', 'held', 'sold', 'checked_in');

create table seats (
  id               bigserial primary key,
  screening_id     text not null references screenings(id),
  label            text not null unique,              -- DUNE-001 … DOOM-206
  status           seat_status not null default 'available',
  order_id         uuid references orders(id),
  pass_id          uuid references passes(id),
  hold_expires_at  timestamptz,
  checked_in_at    timestamptz,
  updated_at       timestamptz not null default now(),
  constraint seat_state_consistent check (
       (status = 'available'              and order_id is null     and pass_id is null     and hold_expires_at is null)
    or (status = 'held'                   and order_id is not null and pass_id is not null and hold_expires_at is not null)
    or (status in ('sold', 'checked_in')  and order_id is not null and pass_id is not null and hold_expires_at is null)
  ),
  constraint checked_in_has_time check ((status = 'checked_in') = (checked_in_at is not null))
);
-- A pass can own at most one seat per film: a double can never get two Dune seats.
create unique index seats_one_per_pass_per_screening on seats (pass_id, screening_id) where pass_id is not null;
create index seats_claim_idx on seats (screening_id, status, id);
create index seats_order_idx on seats (order_id);

-- ---------------------------------------------------------------------
-- Capacity guard: no screening can ever have more seat rows than capacity
-- ---------------------------------------------------------------------
create function enforce_seat_capacity() returns trigger language plpgsql as $$
declare
  cap int;
  n   int;
begin
  -- Lock the screening row so concurrent inserts are serialised.
  select capacity into cap from screenings where id = new.screening_id for update;
  select count(*) into n from seats where screening_id = new.screening_id;
  if n >= cap then
    raise exception 'capacity of screening % (%) reached', new.screening_id, cap
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger seats_capacity before insert on seats
  for each row execute function enforce_seat_capacity();

create function protect_seat_rows() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'available' then
      raise exception 'cannot delete seat % in status %', old.label, old.status;
    end if;
    return old;
  end if;
  if new.screening_id <> old.screening_id or new.label <> old.label then
    raise exception 'seat identity is immutable';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger seats_protect before update or delete on seats
  for each row execute function protect_seat_rows();

create function protect_capacity() returns trigger language plpgsql as $$
declare n int;
begin
  select count(*) into n from seats where screening_id = new.id;
  if new.capacity < n then
    raise exception 'capacity % is below existing seat count %', new.capacity, n;
  end if;
  return new;
end $$;
create trigger screenings_capacity before update of capacity on screenings
  for each row execute function protect_capacity();

-- ---------------------------------------------------------------------
-- Sale integrity, checked at COMMIT (deferred):
--   1. a seat may belong to a pass only for a film that pass's product covers
--   2. a sold / checked-in seat requires its order to be paid
--   3. a pass with any sold seat must have ALL its product's seats sold
--      (no half-sold double tickets)
-- ---------------------------------------------------------------------
create function check_seat_integrity() returns trigger language plpgsql as $$
declare
  s        seats%rowtype;
  o_status order_status;
  needed   int;
  have     int;
begin
  -- The row may have changed again later in the same transaction; check its final state.
  select * into s from seats where id = new.id;
  if not found or s.pass_id is null then
    return null;
  end if;

  perform 1 from passes p
    join product_screenings ps on ps.product_id = p.product_id and ps.screening_id = s.screening_id
   where p.id = s.pass_id and p.order_id = s.order_id;
  if not found then
    raise exception 'seat % is attached to pass % that does not cover this film or belongs to another order',
      s.label, s.pass_id using errcode = 'integrity_constraint_violation';
  end if;

  if s.status in ('sold', 'checked_in') then
    select status into o_status from orders where id = s.order_id;
    if o_status is distinct from 'paid' then
      raise exception 'seat % sold but order % is %', s.label, s.order_id, o_status
        using errcode = 'integrity_constraint_violation';
    end if;

    select count(*) into needed
      from passes p join product_screenings ps on ps.product_id = p.product_id
     where p.id = s.pass_id;
    select count(*) into have
      from seats x
     where x.pass_id = s.pass_id and x.status in ('sold', 'checked_in');
    if have <> needed then
      raise exception 'incomplete pass %: % of % seats sold', s.pass_id, have, needed
        using errcode = 'integrity_constraint_violation';
    end if;
  end if;
  return null;
end $$;
create constraint trigger seats_integrity
  after insert or update on seats
  deferrable initially deferred
  for each row execute function check_seat_integrity();

-- An order can only leave 'paid' once none of its seats are sold any more.
create function check_order_integrity() returns trigger language plpgsql as $$
declare o orders%rowtype;
begin
  select * into o from orders where id = new.id;
  if o.status <> 'paid' then
    perform 1 from seats where order_id = o.id and status in ('sold', 'checked_in');
    if found then
      raise exception 'order % is % but still owns sold seats', o.id, o.status
        using errcode = 'integrity_constraint_violation';
    end if;
  end if;
  return null;
end $$;
create constraint trigger orders_integrity
  after update of status on orders
  deferrable initially deferred
  for each row execute function check_order_integrity();

create function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger orders_touch before update on orders for each row execute function touch_updated_at();

-- ---------------------------------------------------------------------
-- Payment provider events (webhooks), de-duplicated
-- ---------------------------------------------------------------------
create table payment_events (
  id            bigserial primary key,
  provider      text not null,
  event_key     text not null,
  event_type    text,
  reference     text,
  payload       jsonb not null,
  received_at   timestamptz not null default now(),
  processed_at  timestamptz,
  result        text,
  unique (provider, event_key)
);

-- ---------------------------------------------------------------------
-- Email outbox. Ticket emails can ONLY be queued for paid orders.
-- ---------------------------------------------------------------------
create table email_outbox (
  id            bigserial primary key,
  order_id      uuid not null references orders(id),
  kind          text not null check (kind in ('tickets', 'refund')),
  status        text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts      int  not null default 0,
  last_error    text,
  locked_until  timestamptz,
  created_at    timestamptz not null default now(),
  sent_at       timestamptz,
  unique (order_id, kind)
);

create function guard_ticket_email() returns trigger language plpgsql as $$
declare o_status order_status;
begin
  if new.kind = 'tickets' then
    select status into o_status from orders where id = new.order_id;
    if o_status is distinct from 'paid' then
      raise exception 'refusing to queue ticket email for unpaid order % (%)', new.order_id, o_status
        using errcode = 'integrity_constraint_violation';
    end if;
  end if;
  return new;
end $$;
create trigger email_outbox_guard before insert on email_outbox
  for each row execute function guard_ticket_email();

-- ---------------------------------------------------------------------
-- Partners (logos managed from the admin page, no redeploy needed)
-- ---------------------------------------------------------------------
create table partners (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (length(name) between 1 and 80),
  website_url   text check (website_url is null or website_url ~* '^https?://'),
  logo          bytea not null check (octet_length(logo) <= 1048576),
  logo_mime     text not null check (logo_mime in ('image/png', 'image/jpeg', 'image/webp', 'image/svg+xml')),
  logo_version  int  not null default 1,
  sort_order    int  not null default 0,
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger partners_touch before update on partners for each row execute function touch_updated_at();

-- ---------------------------------------------------------------------
-- Misc: rate limiting, audit log, mock provider (local testing only)
-- ---------------------------------------------------------------------
create table rate_limits (
  key           text primary key,
  window_start  timestamptz not null,
  count         int not null
);

create table audit_log (
  id       bigserial primary key,
  actor    text not null,
  action   text not null,
  details  jsonb not null default '{}',
  at       timestamptz not null default now()
);

create table mock_payments (
  reference    text primary key,
  amount_kobo  bigint not null,
  status       text not null default 'pending' check (status in ('pending', 'success', 'failed')),
  txn_id       text not null default ('mock_' || replace(gen_random_uuid()::text, '-', '')),
  created_at   timestamptz not null default now()
);
