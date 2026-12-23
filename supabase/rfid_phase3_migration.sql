-- AutoPrint Phase 3: RFID tap bridge + card lifecycle (additive, service_role RPCs only)
-- Cards never store money. A tap only identifies a student; payment is always
-- authorised server-side against the student's wallet.

create table if not exists public.kiosk_rfid_taps (
  token text primary key,
  kiosk_id text not null,
  uid_hash text not null,
  user_id uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'consumed', 'expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz
);

create index if not exists kiosk_rfid_taps_pending_idx
  on public.kiosk_rfid_taps (kiosk_id, status, expires_at);

alter table public.kiosk_rfid_taps enable row level security;

-- Tables created outside the Supabase SQL editor may not inherit the default
-- service_role grants. Only the service role may read/write these rows.
revoke all on public.rfid_cards from public, anon, authenticated;
grant select, insert, update, delete on public.rfid_cards to service_role;
revoke all on public.kiosk_rfid_taps from public, anon, authenticated;
grant select, insert, update, delete on public.kiosk_rfid_taps to service_role;

-- One-time opaque tap token created by the Pi agent after reading a card.
create or replace function public.autoprint_create_rfid_tap(
  p_kiosk_id text,
  p_uid_hash text,
  p_token text,
  p_ttl_seconds integer default 45
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  card public.rfid_cards;
  w public.wallets;
begin
  if p_kiosk_id is null or length(p_kiosk_id) = 0 then
    raise exception 'INVALID_KIOSK';
  end if;
  if p_uid_hash is null or p_uid_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'INVALID_UID_HASH';
  end if;
  if p_token is null or length(p_token) < 16 then
    raise exception 'INVALID_TOKEN';
  end if;

  update public.kiosk_rfid_taps
    set status = 'expired'
    where kiosk_id = p_kiosk_id and status = 'pending' and expires_at <= now();

  select * into card from public.rfid_cards
    where uid_hash = p_uid_hash and status = 'active' limit 1;

  insert into public.kiosk_rfid_taps (token, kiosk_id, uid_hash, user_id, expires_at)
  values (p_token, p_kiosk_id, p_uid_hash, card.user_id, now() + (coalesce(p_ttl_seconds, 45) || ' seconds')::interval);

  if found and card.user_id is not null then
    select * into w from public.wallets where user_id = card.user_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'authorized', (card.user_id is not null),
    'ttl_seconds', coalesce(p_ttl_seconds, 45),
    'balance_kobo', coalesce(w.balance_kobo, 0),
    'available_kobo', coalesce(w.balance_kobo, 0) - coalesce(w.reserved_kobo, 0)
  );
end;
$$;

-- Atomically consumes a tap token and resolves the active card holder.
create or replace function public.autoprint_consume_rfid_tap(
  p_token text,
  p_kiosk_id text
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  tap public.kiosk_rfid_taps;
  card public.rfid_cards;
begin
  select * into tap from public.kiosk_rfid_taps where token = p_token for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'TAP_NOT_FOUND');
  end if;
  if tap.status <> 'pending' then
    return jsonb_build_object('ok', false, 'reason', 'TAP_ALREADY_USED');
  end if;
  if tap.expires_at <= now() then
    update public.kiosk_rfid_taps set status = 'expired' where token = p_token;
    return jsonb_build_object('ok', false, 'reason', 'TAP_EXPIRED');
  end if;
  if tap.kiosk_id <> p_kiosk_id then
    return jsonb_build_object('ok', false, 'reason', 'KIOSK_MISMATCH');
  end if;

  update public.kiosk_rfid_taps set status = 'consumed', consumed_at = now() where token = p_token;

  select * into card from public.rfid_cards
    where uid_hash = tap.uid_hash and status = 'active' limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'CARD_NOT_LINKED');
  end if;

  return jsonb_build_object(
    'ok', true,
    'user_id', card.user_id,
    'card_id', card.id,
    'label', card.label
  );
end;
$$;

-- Links a card to a student. Never stores a plaintext UID.
-- Optionally deactivates a lost/replaced card in the same transaction.
create or replace function public.autoprint_link_rfid_card(
  p_user_id uuid,
  p_uid_hash text,
  p_label text default null,
  p_replace_card_id uuid default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  existing public.rfid_cards;
  old_card public.rfid_cards;
  new_card public.rfid_cards;
begin
  if p_uid_hash is null or p_uid_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'INVALID_UID_HASH';
  end if;

  select * into existing from public.rfid_cards where uid_hash = p_uid_hash limit 1;
  if found and existing.user_id <> p_user_id then
    raise exception 'CARD_IN_USE';
  end if;
  if found and existing.status = 'active' then
    return jsonb_build_object('ok', true, 'already_linked', true, 'card_id', existing.id);
  end if;

  if p_replace_card_id is not null then
    select * into old_card from public.rfid_cards
      where id = p_replace_card_id and user_id = p_user_id for update;
    if not found then
      raise exception 'CARD_NOT_OWNED';
    end if;
    if old_card.status = 'active' then
      raise exception 'ACTIVE_CARD_CANNOT_BE_REPLACED';
    end if;
  end if;

  if found then
    update public.rfid_cards
      set status = 'active', user_id = p_user_id, label = coalesce(p_label, label),
          issued_at = now(), deactivated_at = null, replaced_by_card_id = null
      where id = existing.id
      returning * into new_card;
  else
    insert into public.rfid_cards (uid_hash, user_id, status, label)
    values (p_uid_hash, p_user_id, 'active', p_label)
    returning * into new_card;
  end if;

  if p_replace_card_id is not null then
    update public.rfid_cards
      set replaced_by_card_id = new_card.id
      where id = p_replace_card_id;
  end if;

  return jsonb_build_object('ok', true, 'already_linked', false, 'card_id', new_card.id);
end;
$$;

-- Marks a student's card as lost/deactivated so taps stop identifying them.
create or replace function public.autoprint_deactivate_rfid_card(
  p_user_id uuid,
  p_card_id uuid,
  p_reason text default 'lost'
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  card public.rfid_cards;
  status_value text;
begin
  if p_reason not in ('lost', 'deactivated', 'replaced') then
    raise exception 'INVALID_REASON';
  end if;
  select * into card from public.rfid_cards
    where id = p_card_id and user_id = p_user_id for update;
  if not found then
    raise exception 'CARD_NOT_OWNED';
  end if;
  if card.status <> 'active' then
    return jsonb_build_object('ok', true, 'already_inactive', true);
  end if;

  update public.rfid_cards
    set status = p_reason, deactivated_at = now()
    where id = p_card_id;

  update public.kiosk_rfid_taps
    set status = 'expired'
    where uid_hash = card.uid_hash and status = 'pending';

  return jsonb_build_object('ok', true, 'already_inactive', false);
end;
$$;

-- Links the most recent unlinked card tapped at a kiosk to a signed-in student.
-- Plaintext UIDs are never needed: the Pi sends only the HMAC hash on tap.
create or replace function public.autoprint_enroll_rfid_tap(
  p_user_id uuid,
  p_kiosk_id text,
  p_label text default null,
  p_replace_card_id uuid default null
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  tap public.kiosk_rfid_taps;
  linked jsonb;
begin
  select * into tap from public.kiosk_rfid_taps
    where kiosk_id = p_kiosk_id and status = 'pending' and user_id is null and expires_at > now()
    order by created_at desc limit 1
    for update skip locked;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'NO_RECENT_TAP');
  end if;

  linked := public.autoprint_link_rfid_card(p_user_id, tap.uid_hash, p_label, p_replace_card_id);

  update public.kiosk_rfid_taps
    set status = 'consumed', consumed_at = now(), user_id = p_user_id
    where token = tap.token;

  return linked;
end;
$$;

revoke all on function
  public.autoprint_create_rfid_tap(text, text, text, integer),
  public.autoprint_consume_rfid_tap(text, text),
  public.autoprint_link_rfid_card(uuid, text, text, uuid),
  public.autoprint_deactivate_rfid_card(uuid, uuid, text),
  public.autoprint_enroll_rfid_tap(uuid, text, text, uuid)
from public, anon, authenticated;

grant execute on function
  public.autoprint_create_rfid_tap(text, text, text, integer),
  public.autoprint_consume_rfid_tap(text, text),
  public.autoprint_link_rfid_card(uuid, text, text, uuid),
  public.autoprint_deactivate_rfid_card(uuid, uuid, text),
  public.autoprint_enroll_rfid_tap(uuid, text, text, uuid)
to service_role;
