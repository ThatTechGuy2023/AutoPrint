-- AutoPrint Wallet + RFID card foundation (additive, safe for existing installations)
-- Run this in Supabase SQL Editor. It does NOT alter any existing print_jobs rows.
-- Existing OTP payment and CUPS printing workflows continue to work unchanged.

-- 1) Additive columns on print_jobs
alter table public.print_jobs
  add column if not exists payment_method text not null default 'otp'
    check (payment_method in ('otp', 'wallet', 'simulated')),
  add column if not exists wallet_transaction_id uuid,
  add column if not exists authorized_at timestamptz;

create index if not exists print_jobs_wallet_method_idx
  on public.print_jobs (payment_method, payment_status, job_status);

-- 2) Student wallets (one per Supabase Auth user)
create table if not exists public.wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance_kobo bigint not null default 0 check (balance_kobo >= 0),
  reserved_kobo bigint not null default 0 check (reserved_kobo >= 0),
  currency text not null default 'NGN',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint wallets_available_nonnegative check (balance_kobo >= reserved_kobo)
);

-- 3) Immutable wallet ledger
do $$
begin
  if not exists (select 1 from pg_type where typname = 'wallet_tx_type') then
    create type public.wallet_tx_type as enum ('deposit', 'print_charge', 'refund', 'adjustment');
  end if;
  if not exists (select 1 from pg_type where typname = 'wallet_tx_status') then
    create type public.wallet_tx_status as enum ('reserved', 'posted', 'reversed', 'failed');
  end if;
end $$;

create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  type public.wallet_tx_type not null,
  amount_kobo bigint not null check (amount_kobo > 0),
  status public.wallet_tx_status not null default 'reserved',
  job_id text references public.print_jobs(job_id),
  deposit_reference text,
  idempotency_key text not null unique,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists wallet_transactions_user_created_idx
  on public.wallet_transactions (user_id, created_at desc);
-- A job can only ever have one active/posted print charge.
create unique index if not exists wallet_tx_one_charge_per_job_idx
  on public.wallet_transactions (job_id)
  where type = 'print_charge' and status in ('reserved', 'posted');

-- 4) Paystack deposit intents (created before redirect, credited only by verified webhook)
create table if not exists public.wallet_deposits (
  reference text primary key,
  user_id uuid not null references auth.users(id),
  amount_kobo bigint not null check (amount_kobo > 0),
  currency text not null default 'NGN',
  status text not null default 'pending'
    check (status in ('pending', 'verified', 'credited', 'failed', 'expired')),
  gateway_reference text,
  wallet_transaction_id uuid references public.wallet_transactions(id),
  created_at timestamptz not null default now(),
  verified_at timestamptz
);

create index if not exists wallet_deposits_user_created_idx
  on public.wallet_deposits (user_id, created_at desc);

-- 5) RFID cards (linked to student; stores NO monetary value)
create table if not exists public.rfid_cards (
  id uuid primary key default gen_random_uuid(),
  uid_hash text not null unique, -- HMAC-SHA256(uid, RFID_UID_SECRET); never store plaintext UID
  user_id uuid not null references auth.users(id),
  status text not null default 'active'
    check (status in ('active', 'lost', 'deactivated', 'replaced')),
  label text,
  issued_at timestamptz not null default now(),
  deactivated_at timestamptz,
  replaced_by_card_id uuid references public.rfid_cards(id),
  created_at timestamptz not null default now()
);

create index if not exists rfid_cards_user_idx on public.rfid_cards (user_id);
create index if not exists rfid_cards_active_uid_idx on public.rfid_cards (uid_hash) where status = 'active';

-- 6) RLS: service role only (same policy pattern as print_jobs)
alter table public.wallets enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.wallet_deposits enable row level security;
alter table public.rfid_cards enable row level security;

-- Tables created outside the Supabase SQL editor may not inherit default
-- service_role grants. RLS is enabled but no policies exist; service_role
-- needs explicit table grants (it bypasses RLS, but still needs privileges).
revoke all on public.wallets from public, anon, authenticated;
grant select, insert, update, delete on public.wallets to service_role;
revoke all on public.wallet_transactions from public, anon, authenticated;
grant select, insert, update, delete on public.wallet_transactions to service_role;
revoke all on public.wallet_deposits from public, anon, authenticated;
grant select, insert, update, delete on public.wallet_deposits to service_role;

-- 7) Atomic RPC functions (service role only)

create or replace function public.autoprint_ensure_wallet(p_user_id uuid)
returns public.wallets
language plpgsql security definer set search_path = public
as $$
declare w public.wallets;
begin
  insert into public.wallets (user_id) values (p_user_id) on conflict (user_id) do nothing;
  select * into w from public.wallets where user_id = p_user_id;
  return w;
end;
$$;

-- Idempotent webhook credit. Only callable after gateway verification.
create or replace function public.autoprint_credit_wallet_deposit(
  p_reference text,
  p_amount_kobo bigint
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  d public.wallet_deposits;
  w public.wallets;
  tx public.wallet_transactions;
begin
  if p_amount_kobo is null or p_amount_kobo <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;

  select * into d from public.wallet_deposits where reference = p_reference for update;
  if not found then raise exception 'DEPOSIT_NOT_FOUND'; end if;
  if d.amount_kobo <> p_amount_kobo then raise exception 'AMOUNT_MISMATCH'; end if;
  if d.status = 'credited' then
    select * into w from public.wallets where user_id = d.user_id;
    return jsonb_build_object('ok', true, 'already_credited', true, 'balance_kobo', w.balance_kobo);
  end if;
  if d.status not in ('pending', 'verified') then
    raise exception 'DEPOSIT_NOT_CREDITABLE';
  end if;

  w := public.autoprint_ensure_wallet(d.user_id);
  select * into w from public.wallets where user_id = d.user_id for update;

  insert into public.wallet_transactions
    (user_id, type, amount_kobo, status, deposit_reference, idempotency_key, metadata)
  values
    (d.user_id, 'deposit', p_amount_kobo, 'posted', d.reference, 'deposit:' || d.reference,
     jsonb_build_object('gateway_reference', d.gateway_reference))
  returning * into tx;

  update public.wallets
    set balance_kobo = balance_kobo + p_amount_kobo, updated_at = now()
    where user_id = d.user_id
  returning * into w;

  update public.wallet_deposits
    set status = 'credited', wallet_transaction_id = tx.id, verified_at = coalesce(verified_at, now())
    where reference = d.reference;

  return jsonb_build_object(
    'ok', true, 'already_credited', false,
    'transaction_id', tx.id, 'balance_kobo', w.balance_kobo
  );
end;
$$;

-- Atomic reservation: checks available balance and holds funds for one print job.
create or replace function public.autoprint_reserve_wallet_funds(
  p_user_id uuid,
  p_job_id text,
  p_amount_kobo bigint,
  p_idempotency_key text
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  w public.wallets;
  tx public.wallet_transactions;
begin
  if p_amount_kobo is null or p_amount_kobo <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;

  select * into tx from public.wallet_transactions
    where job_id = p_job_id and type = 'print_charge'
    order by created_at desc limit 1;
  if found and tx.status in ('reserved', 'posted') then
    select * into w from public.wallets where user_id = p_user_id;
    return jsonb_build_object(
      'ok', true, 'already_reserved', true,
      'transaction_id', tx.id,
      'balance_kobo', w.balance_kobo,
      'reserved_kobo', w.reserved_kobo
    );
  end if;

  perform public.autoprint_ensure_wallet(p_user_id);
  select * into w from public.wallets where user_id = p_user_id for update;

  if (w.balance_kobo - w.reserved_kobo) < p_amount_kobo then
    raise exception 'INSUFFICIENT_FUNDS';
  end if;

  insert into public.wallet_transactions
    (user_id, type, amount_kobo, status, job_id, idempotency_key)
  values
    (p_user_id, 'print_charge', p_amount_kobo, 'reserved', p_job_id, p_idempotency_key)
  returning * into tx;

  update public.wallets
    set reserved_kobo = reserved_kobo + p_amount_kobo, updated_at = now()
    where user_id = p_user_id
  returning * into w;

  return jsonb_build_object(
    'ok', true, 'already_reserved', false,
    'transaction_id', tx.id,
    'balance_kobo', w.balance_kobo,
    'reserved_kobo', w.reserved_kobo
  );
end;
$$;

-- Called only when the print agent reports verified CUPS completion.
create or replace function public.autoprint_capture_wallet_reservation(p_job_id text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  tx public.wallet_transactions;
  w public.wallets;
begin
  select * into tx from public.wallet_transactions
    where job_id = p_job_id and type = 'print_charge'
    order by created_at desc limit 1 for update;
  if not found then raise exception 'RESERVATION_NOT_FOUND'; end if;
  if tx.status = 'posted' then
    return jsonb_build_object('ok', true, 'already_captured', true, 'transaction_id', tx.id);
  end if;
  if tx.status <> 'reserved' then raise exception 'RESERVATION_NOT_ACTIVE'; end if;

  select * into w from public.wallets where user_id = tx.user_id for update;
  update public.wallets
    set reserved_kobo = reserved_kobo - tx.amount_kobo,
        balance_kobo = balance_kobo - tx.amount_kobo,
        updated_at = now()
    where user_id = tx.user_id
  returning * into w;

  update public.wallet_transactions
    set status = 'posted', updated_at = now()
    where id = tx.id;

  return jsonb_build_object('ok', true, 'already_captured', false, 'transaction_id', tx.id, 'balance_kobo', w.balance_kobo);
end;
$$;

-- Called on agent failure/interruption or watchdog timeout: release hold or refund captured funds.
create or replace function public.autoprint_release_wallet_reservation(
  p_job_id text,
  p_reason text default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  tx public.wallet_transactions;
  w public.wallets;
  refund_tx public.wallet_transactions;
begin
  select * into tx from public.wallet_transactions
    where job_id = p_job_id and type = 'print_charge'
    order by created_at desc limit 1 for update;
  if not found then
    return jsonb_build_object('ok', true, 'nothing_to_release', true);
  end if;
  if tx.status = 'reversed' then
    return jsonb_build_object('ok', true, 'already_reversed', true, 'transaction_id', tx.id);
  end if;

  select * into w from public.wallets where user_id = tx.user_id for update;

  if tx.status = 'reserved' then
    update public.wallets
      set reserved_kobo = reserved_kobo - tx.amount_kobo, updated_at = now()
      where user_id = tx.user_id
    returning * into w;
    update public.wallet_transactions
      set status = 'reversed', reason = coalesce(p_reason, reason), updated_at = now()
      where id = tx.id;
    return jsonb_build_object('ok', true, 'action', 'released', 'transaction_id', tx.id, 'balance_kobo', w.balance_kobo);
  end if;

  if tx.status = 'posted' then
    update public.wallet_transactions
      set status = 'reversed', reason = coalesce(p_reason, reason), updated_at = now()
      where id = tx.id;
    insert into public.wallet_transactions
      (user_id, type, amount_kobo, status, job_id, idempotency_key, reason)
    values
      (tx.user_id, 'refund', tx.amount_kobo, 'posted', p_job_id, 'refund:' || tx.id::text,
       coalesce(p_reason, 'print failed or interrupted'))
    returning * into refund_tx;
    update public.wallets
      set balance_kobo = balance_kobo + tx.amount_kobo, updated_at = now()
      where user_id = tx.user_id
    returning * into w;
    return jsonb_build_object('ok', true, 'action', 'refunded', 'transaction_id', refund_tx.id, 'balance_kobo', w.balance_kobo);
  end if;

  raise exception 'RESERVATION_NOT_RELEASABLE';
end;
$$;

-- Lock down RPC execution to service_role only.
revoke all on function
  public.autoprint_ensure_wallet(uuid),
  public.autoprint_credit_wallet_deposit(text, bigint),
  public.autoprint_reserve_wallet_funds(uuid, text, bigint, text),
  public.autoprint_capture_wallet_reservation(text),
  public.autoprint_release_wallet_reservation(text, text)
from public, anon, authenticated;

grant execute on function
  public.autoprint_ensure_wallet(uuid),
  public.autoprint_credit_wallet_deposit(text, bigint),
  public.autoprint_reserve_wallet_funds(uuid, text, bigint, text),
  public.autoprint_capture_wallet_reservation(text),
  public.autoprint_release_wallet_reservation(text, text)
to service_role;
