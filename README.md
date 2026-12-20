# AutoPrint — Student Printing Web Application

AutoPrint is a mobile-first web app for a campus self-service printing kiosk. Students upload a PDF, image, or Word document, choose print settings, see the price, complete a **simulated test payment** (for now), and receive a one-time OTP to collect at the physical kiosk.

## Stack

- Next.js (App Router) + TypeScript + Tailwind CSS
- Supabase (Auth + Postgres + Storage) for the real/"legit" mode
- Local demo mode fallback (no cloud creds) for development
- `pdf-lib` for PDF page count extraction
- React Hook Form + Zod, Lucide icons
- Dedicated touchscreen UI at `/kiosk` for Raspberry Pi 5 + 7" 1024×600 display

## What works

- Landing page, auth (email/password + Google), multi-format upload (drag/drop, preview, page count)
- Print settings + server-side price calculation
- Simulated test payment (clearly labeled; no real money)
- Server-side OTP generation (hashed, expiry, attempt-limited, shown once)
- Order history dashboard
- Kiosk API boundaries (OTP redemption, session-scoped status, queueing, completion + file deletion)
- Touchscreen kiosk flow at `/kiosk` (welcome → OTP → confirmation → printing → completed/error)
- Isolated development print simulation; disabled in production builds

## Local demo mode (no Supabase needed)

```bash
npm install
Copy-Item .env.example .env.local   # PowerShell (or: copy .env.example .env.local)
npm run dev
```

Open http://localhost:3000 for the student app and http://localhost:3000/kiosk for the kiosk UI. In local development, the kiosk simulates the printer lifecycle by default (`NEXT_PUBLIC_KIOSK_DEMO_MODE` defaults to enabled outside production); set it to `false` to exercise the real backend contract without a Pi agent.

Demo mode stores users in browser localStorage and jobs/uploads in `.data/`.

## Supabase setup (legit/production)

1. Create a Supabase project.
2. In **SQL Editor**, run `supabase/schema.sql` (safe to re-run; it adds the kiosk print-phase columns to existing tables).
3. In **Storage**, create a **private** bucket named `documents`.
4. Add Storage policies for `documents` (see comments in `supabase/schema.sql`) so authenticated users can upload/read their own folder (`{uid}/*`).
5. In **Authentication > Providers**, enable Email (and Google if desired). Set Site URL / Redirect URLs to your deployed domain (and `http://localhost:3000` for local dev).
6. In **Project Settings > API**, copy:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - anon public key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - service_role key → `SUPABASE_SERVICE_ROLE_KEY` (server-only)
7. Set env vars (see `.env.example`). Set a long random `OTP_SECRET`, `KIOSK_SESSION_SECRET`, `KIOSK_API_KEY`, and `KIOSK_AGENT_API_KEY`.

## Deploy (Vercel)

1. Push this folder to a GitHub repo.
2. Import the repo in Vercel.
3. Add env vars from `.env.example` (at minimum the 3 Supabase vars + `OTP_SECRET`).
4. Deploy.
5. Add your Vercel URL to Supabase Auth redirect URLs (e.g. `https://your-app.vercel.app/**`).
6. The kiosk is available at `https://nileautoprint.vercel.app/kiosk`.

## Kiosk and Raspberry Pi

See **`docs/KIOSK.md`** for the full implementation plan, API contract, Pi Chromium setup, and the list of outstanding hardware work.

Key points:

- The kiosk browser never receives Supabase service-role keys, `KIOSK_API_KEY`, `KIOSK_AGENT_API_KEY`, storage paths, or printer credentials.
- OTP entry uses a browser-facing wrapper around the existing redemption logic and sets a signed httpOnly session cookie scoped to one job.
- "Print now" only queues the job for the separate Python agent. It never talks to CUPS and never marks a job complete.
- The Python agent must call `POST /api/kiosk/jobs/:jobId/complete` only after physical printing is verified.

## Auto-delete after printing

When the kiosk/Raspberry Pi finishes printing, it should call:

`POST /api/kiosk/jobs/:jobId/complete` with header `x-agent-key: <KIOSK_AGENT_API_KEY>` when configured, otherwise `x-kiosk-key: <KIOSK_API_KEY>`.

The server marks the job `completed` and deletes the uploaded document from Supabase Storage to free space (best effort). Job metadata remains for records.

## Kiosk API boundaries

Browser-facing (session-scoped):

- `POST /api/kiosk/session/verify-otp` — body `{ "otp": "123456" }`; sets a signed httpOnly cookie; returns safe job details.
- `POST /api/kiosk/jobs/:jobId/print` — authorises/queues a redeemed job for the agent.
- `GET /api/kiosk/jobs/:jobId` — returns safe status/phase details for polling.
- `DELETE /api/kiosk/session` — clears the kiosk session.

Machine-to-machine:

- `POST /api/kiosk/verify-otp` — existing endpoint; body `{ "otp": "123456", "kioskId": "kiosk-01" }`; protected by `KIOSK_API_KEY` when set.
- `GET /api/kiosk/agent/jobs` — list confirmed jobs for the Pi agent.
- `POST /api/kiosk/agent/jobs/:jobId/claim` — claims a job so it is not printed twice.
- `GET /api/kiosk/agent/jobs/:jobId/download` — streams the stored document to the agent.
- `POST /api/kiosk/agent/jobs/:jobId/status` — reports real printing phases.
- `POST /api/kiosk/jobs/:jobId/complete` — marks completed and deletes the stored document.

Agent endpoints require `x-agent-key: <KIOSK_AGENT_API_KEY>` (falling back to `KIOSK_API_KEY`). They are disabled for unauthenticated production requests.

## Security notes

- Prices are recalculated on the server.
- Payment/OTP/job status changes happen on server routes using the Supabase service role key.
- OTPs are random, hashed (HMAC), expiring, attempt-limited, and shown once.
- Failed OTP attempts return the same generic message regardless of ownership.
- Browser sessions are signed, httpOnly, short-lived, and scoped to one job.
- Client uploads go directly to Supabase Storage (scoped by user folder); server deletes after print.
- Do not store card details. Real payment gateway can be added later.

## Scripts

```bash
npm run dev
npm run build
npm run start
npm run lint
```
