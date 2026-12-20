-- AutoPrint Supabase schema
-- Run this in Supabase SQL Editor.

create table if not exists public.print_jobs (
  job_id text primary key,
  user_id uuid not null,
  kiosk_id text,
  document_name text not null,
  storage_path text,
  local_file_name text,
  page_count integer not null check (page_count > 0),
  copies integer not null check (copies > 0),
  page_range_mode text not null check (page_range_mode in ('all','custom')),
  page_range_start integer,
  page_range_end integer,
  paper_size text not null default 'A4',
  colour_mode text not null default 'bw',
  duplex text not null default 'single',
  total_printed_pages integer not null,
  price_per_page numeric not null,
  total_amount numeric not null,
  payment_status text not null default 'awaiting_payment',
  job_status text not null default 'awaiting_payment',
  otp_hash text,
  otp_expiry timestamptz,
  otp_attempts integer not null default 0,
  otp_redeemed_at timestamptz,
  print_phase text,
  printer_status text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists print_jobs_user_id_created_at_idx on public.print_jobs (user_id, created_at desc);
create index if not exists print_jobs_paid_lookup_idx on public.print_jobs (payment_status, otp_redeemed_at);

-- Additive migration for existing installations (safe to re-run).
alter table public.print_jobs add column if not exists print_phase text;
alter table public.print_jobs add column if not exists printer_status text;

-- RLS: server uses service role key (bypasses RLS). Keep RLS enabled for safety.
alter table public.print_jobs enable row level security;

-- Optional: allow users to read their own jobs directly from client (not required; app uses API).
create policy "Users can read own jobs" on public.print_jobs
  for select using (auth.uid() = user_id);

-- No client inserts/updates/deletes: all sensitive writes go through server API.
create policy "No client insert" on public.print_jobs for insert with check (false);
create policy "No client update" on public.print_jobs for update using (false);
create policy "No client delete" on public.print_jobs for delete using (false);

-- STORAGE (create in Supabase Dashboard > Storage):
-- 1) Create a private bucket named: documents
-- 2) Add policies (Storage > Policies) for bucket 'documents':
--    - INSERT: authenticated users can upload to folder (auth.uid()::text || '/*')
--    - SELECT: authenticated users can read their own folder (auth.uid()::text || '/*')
--    - DELETE: service role only (server deletes after printing) / or owner
--
-- Example storage policies (SQL):
-- (run only if you use storage.objects policies)
-- create policy "Users upload own documents" on storage.objects
--   for insert to authenticated
--   with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
-- create policy "Users read own documents" on storage.objects
--   for select to authenticated
--   using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
-- create policy "Users delete own documents" on storage.objects
--   for delete to authenticated
--   using (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);
