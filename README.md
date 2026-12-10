# AutoPrint — Student Printing Web Application

AutoPrint is a mobile-first web app for a campus self-service printing kiosk. Students upload a PDF, choose print settings, see the price, complete a **simulated test payment** (for now), and receive a one-time OTP to enter at the physical kiosk.

## Stack

- Next.js (App Router) + TypeScript + Tailwind CSS
- Supabase (Auth + Postgres + Storage) for the real/"legit" mode
- Local demo mode fallback (no cloud creds) for development
- `pdf-lib` for PDF page count extraction
- React Hook Form + Zod, Lucide icons

## What works

- Landing page, auth (email/password + Google), PDF upload (drag/drop, validation, preview, page count)
- Print settings + server-side price calculation
- Simulated test payment (clearly labeled; no real money)
- Server-side OTP generation (hashed, expiry, attempt-limited, shown once)
- Order history dashboard
- Kiosk API boundaries (verify OTP, mark completed + delete file)

## Local demo mode (no Supabase needed)

```bash
npm install
Copy-Item .env.example .env.local   # PowerShell (or: copy .env.example .env.local)
npm run dev
```

Open http://localhost:3000. Demo mode stores users in browser localStorage and jobs/uploads in `.data/`.

## Supabase setup (legit/production)

1. Create a Supabase project.
2. In **SQL Editor**, run `supabase/schema.sql`.
3. In **Storage**, create a **private** bucket named `documents`.
4. Add Storage policies for `documents` (see comments in `supabase/schema.sql`) so authenticated users can upload/read their own folder (`{uid}/*`).
5. In **Authentication > Providers**, enable Email (and Google if desired). Set Site URL / Redirect URLs to your deployed domain (and `http://localhost:3000` for local dev).
6. In **Project Settings > API**, copy:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - anon public key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - service_role key → `SUPABASE_SERVICE_ROLE_KEY` (server-only)
7. Set env vars (see `.env.example`). Set a long random `OTP_SECRET`.

## Deploy (Vercel)

1. Push this folder to a GitHub repo.
2. Import the repo in Vercel.
3. Add env vars from `.env.example` (at minimum the 3 Supabase vars + `OTP_SECRET`).
4. Deploy.
5. Add your Vercel URL to Supabase Auth redirect URLs (e.g. `https://your-app.vercel.app/**`).

## Auto-delete after printing

When the kiosk/Raspberry Pi finishes printing, it should call:

`POST /api/kiosk/jobs/:jobId/complete` with header `x-kiosk-key: <KIOSK_API_KEY>`.

The server marks the job `completed` and deletes the PDF from Supabase Storage to free space (best effort). Job metadata remains for records.

## Kiosk API boundaries

- `POST /api/kiosk/verify-otp` — body `{ "otp": "123456", "kioskId": "kiosk-01" }` → returns job print details; marks job queued.
- `POST /api/kiosk/jobs/:jobId/complete` — marks completed and deletes the stored document.
- Both accept optional `x-kiosk-key` (required when `KIOSK_API_KEY` is set).

## Security notes

- Prices are recalculated on the server.
- Payment/OTP/job status changes happen on server routes using the Supabase service role key.
- OTPs are random, hashed (HMAC), expiring, attempt-limited, and shown once.
- Client uploads go directly to Supabase Storage (scoped by user folder); server deletes after print.
- Do not store card details. Real payment gateway can be added later.

## Scripts

```bash
npm run dev
npm run build
npm run start
```