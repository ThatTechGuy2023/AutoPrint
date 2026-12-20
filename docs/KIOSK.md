# AutoPrint Kiosk — Implementation & Integration Guide

This document describes the touchscreen kiosk at `/kiosk`, the API contract for the Raspberry Pi printing agent, and what remains to be done on the hardware.

## 1. Scope and implementation plan

The student app was **not rewritten**. The kiosk was added as an isolated route and additive backend endpoints.

1. Inspected the existing App Router structure, Supabase schema, OTP helpers, job store, and kiosk endpoints.
2. Kept `POST /api/kiosk/verify-otp` and `POST /api/kiosk/jobs/:jobId/complete` intact and reused their behaviour.
3. Added a browser-facing OTP wrapper that uses the same redemption logic but stores only a signed httpOnly session cookie.
4. Extended the job model additively with `print_phase` and `printer_status` so real printer states can be reported.
5. Rebuilt `/kiosk` as a touchscreen state machine: welcome, OTP, confirmation, printing, completed, and error.
6. Added agent-only endpoints to discover, claim, download, and report jobs.
7. Kept printing progress honest: the browser polls backend state; it never invents progress or marks completion.
8. Added a clearly isolated development simulation, disabled in production builds.

## 2. Target device

- Raspberry Pi 5 (2 GB), Raspberry Pi OS 64-bit
- 7" HDMI touchscreen, 1024×600
- HP LaserJet Pro M404dn registered in CUPS as `AutoPrint_HP_M404`
- Arduino Nano V3 (ATmega328P) — not used by the web kiosk
- Chromium in full-screen kiosk mode

The UI uses a 1024×600-safe layout with large touch targets, no hover-dependent controls, no site header/footer, and high-contrast dark styling.

## 3. Architecture

```
Kiosk browser (Chromium, /kiosk)
        |  OTP -> signed httpOnly session
        |  print authorisation / status polling
        v
AutoPrint Next.js backend (Vercel)
        |  agent-only REST contract
        v
Raspberry Pi Python printing agent
        |  downloads document, validates, submits to CUPS, tracks lifecycle
        v
CUPS (AutoPrint_HP_M404)
        v
HP LaserJet Pro M404dn
```

Rules:

- The browser never accesses CUPS directly.
- The browser never receives Supabase service-role keys, kiosk agent keys, storage paths, OTP hashes, or printer credentials.
- CUPS submission is **not** physical completion. Only the trusted agent calls the completion endpoint after verifying the printer lifecycle.

## 4. Browser flow and routes

### OTP entry

`POST /api/kiosk/session/verify-otp`

Request:

```json
{ "otp": "123456" }
```

Response (success):

```json
{
  "ok": true,
  "job": {
    "jobId": "AP-...",
    "documentName": "assignment.pdf",
    "copies": 1,
    "pageRangeMode": "all",
    "pageCount": 4,
    "paperSize": "A4",
    "colourMode": "bw",
    "duplex": "single",
    "totalPrintedPages": 4,
    "totalAmount": 200,
    "jobStatus": "queued",
    "paymentStatus": "paid",
    "printPhase": null,
    "printerStatus": null
  }
}
```

On success the response sets `autoprint_kiosk_session`, an httpOnly, `SameSite=Lax`, short-lived (10 minute), HMAC-signed cookie. The cookie is scoped to `/api/kiosk` and contains only the job id, kiosk id, expiry, and a nonce. It is cleared on cancel, completion, idle timeout, and via `DELETE /api/kiosk/session`.

Failures use generic messages: invalid/expired/already-used codes are indistinguishable; rate limiting and per-job attempt limits are preserved from the existing backend.

### Print authorisation

`POST /api/kiosk/jobs/:jobId/print`

- Requires the signed session cookie for that exact job.
- Requires a paid, OTP-redeemed job.
- Rejects duplicate requests with `409`.
- Sets `jobStatus: "queued"`, `printPhase: "received"`, `printerStatus: "waiting_for_agent"`.
- Does not call CUPS and does not mark the job complete.

### Status polling

`GET /api/kiosk/jobs/:jobId`

- Authorised by the signed session cookie or the existing `KIOSK_API_KEY`.
- Returns safe fields only; no storage path, user id, OTP hash, or attempt count.
- The UI maps `printPhase` and `printerStatus` to labelled stages and messages.

### Completion

`POST /api/kiosk/jobs/:jobId/complete`

- Agent-only in practice; protected by `KIOSK_API_KEY` / `KIOSK_AGENT_API_KEY`.
- Requires a paid, OTP-redeemed job.
- Idempotent: repeated calls return `alreadyCompleted: true`.
- Marks `jobStatus: "completed"`, `printPhase: "completed"`, `printerStatus: "completed"`.
- Deletes the stored document (best effort).

## 5. Python agent contract (to be implemented on the Pi)

The agent does not exist in this repository yet. The backend endpoints below **do** exist and implement this contract; the Python daemon and CUPS integration are outstanding.

Auth header for every agent endpoint:

```
x-agent-key: <KIOSK_AGENT_API_KEY>
```

If `KIOSK_AGENT_API_KEY` is not set, the backend falls back to `KIOSK_API_KEY`. If neither is set, agent endpoints are allowed only when `NODE_ENV !== "production"`.

### 5.1 Discover confirmed jobs

`GET /api/kiosk/agent/jobs?kioskId=kiosk-01`

Returns paid, OTP-redeemed jobs that were confirmed at the kiosk (`print_phase` not null) and not yet completed.

### 5.2 Claim a job

`POST /api/kiosk/agent/jobs/:jobId/claim`

- Sets `jobStatus: "printing"`, `printPhase: "downloading"`, `printerStatus: "agent_claimed"`.
- Idempotent for a retrying agent.
- Returns `409` if the job was not confirmed, is completed, or has failed.

### 5.3 Download the document

`GET /api/kiosk/agent/jobs/:jobId/download`

- Streams the stored file with a safe `Content-Disposition`.
- Requires the job to be claimed.
- Returns `502` for storage/download failure and `501` for legacy Firebase storage (not part of the Pi contract).

The agent must write bytes to a temporary file, verify the extension/signature, and only then submit to CUPS.

### 5.4 Report lifecycle

`POST /api/kiosk/agent/jobs/:jobId/status`

Request:

```json
{ "phase": "submitted", "printerStatus": "submitted_to_cups" }
```

Allowed phases: `downloading`, `submitted`, `printing`, `failed`.

Allowed `printerStatus` codes: `waiting_for_agent`, `agent_claimed`, `downloading`, `submitted_to_cups`, `printing`, `printer_unavailable`, `paper_error`, `download_failed`, `submission_failed`, `interrupted`, `completed`.

`phase: "completed"` is rejected. Physical completion must use the completion endpoint below.

Suggested agent sequence:

1. `claim`
2. `download`
3. `status { phase: "downloading", printerStatus: "downloading" }`
4. `lp -d AutoPrint_HP_M404 ...` (with copies, A4, monochrome, duplex/page range mapped from the job)
5. `status { phase: "submitted", printerStatus: "submitted_to_cups" }`
6. Poll CUPS with `lpstat -W completed` / job state reasons until the job is physically finished.
7. `status { phase: "printing", printerStatus: "printing" }` while active.
8. On verified completion: `POST /api/kiosk/jobs/:jobId/complete`.
9. On failure: `status { phase: "failed", printerStatus: "<controlled code>" }`.

### 5.5 Security requirements for the agent

- Store `KIOSK_AGENT_API_KEY` in a root-only systemd environment file, not in the web app.
- Do not store Supabase service-role keys on the Pi; downloads go through the backend.
- Never expose CUPS admin credentials to the browser.
- Use a dedicated service user with access only to the spool and temp directory.
- Reject jobs whose `paymentStatus` is not `paid` or whose `otpRedeemedAt` is null.
- Treat claim as a lock; do not print a job that was already claimed by another agent.

## 6. Database changes

`supabase/schema.sql` adds:

```sql
alter table public.print_jobs add column if not exists print_phase text;
alter table public.print_jobs add column if not exists printer_status text;
```

Run the schema file once on existing Supabase projects. Demo mode stores the same fields in `.data/db.json`.

## 7. Development and testing mode

- In `npm run dev`, the kiosk uses an isolated simulation after the real print-authorisation endpoint succeeds. It walks through received/downloading/submitted/printing and then shows success **without calling the completion endpoint**.
- Set `NEXT_PUBLIC_KIOSK_DEMO_MODE=false` to disable simulation and test against a real agent.
- In production builds (`npm run build`), simulation is always disabled; an unconfirmed job will time out with a friendly error rather than showing fake success.

## 8. Raspberry Pi deployment (not performed here)

1. Install Raspberry Pi OS 64-bit and Chromium.
2. Create a dedicated `kiosk` user with auto-login.
3. Configure CUPS and confirm the printer is `AutoPrint_HP_M404`.
4. Add a Chromium autostart entry:

```ini
[Desktop Entry]
Type=Application
Name=AutoPrint Kiosk
Exec=/usr/bin/chromium-browser --kiosk --incognito --noerrdialogs --disable-session-crashed-bubble --disable-infobars --check-for-update-interval=31536000 --window-size=1024,600 https://nileautoprint.vercel.app/kiosk
X-GNOME-Autostart-enabled=true
```

5. Add a systemd service that restarts Chromium if it exits:

```ini
[Unit]
Description=AutoPrint Chromium Kiosk
After=graphical.target

[Service]
Type=simple
User=kiosk
Environment=DISPLAY=:0
ExecStart=/usr/bin/chromium-browser --kiosk --incognito --noerrdialogs --disable-session-crashed-bubble --disable-infobars --window-size=1024,600 https://nileautoprint.vercel.app/kiosk
Restart=always
RestartSec=5

[Install]
WantedBy=graphical.target
```

6. Disable screen blanking, mouse pointers, and desktop notifications.
7. Install the Python agent as a separate systemd service (outstanding).
8. Verify the kiosk returns to welcome automatically after each completed session.

## 9. Outstanding work

- [ ] Implement the Python printing agent using the contract in section 5.
- [ ] Map job settings to CUPS options (copies, A4, B&W, duplex, custom page range).
- [ ] Verify physical completion using CUPS job state, not submission success.
- [ ] Test with the HP LaserJet Pro M404dn on the Raspberry Pi.
- [ ] Configure Pi auto-login, Chromium kiosk autostart, crash recovery, and screen settings.
- [ ] Run the Supabase schema migration on the deployed project.
- [ ] Set `KIOSK_API_KEY`, `KIOSK_AGENT_API_KEY`, `KIOSK_SESSION_SECRET`, and `KIOSK_ID` in Vercel and on the Pi.
- [ ] End-to-end test a real job from student payment simulation through physical collection.

Physical printing integration is **not** claimed complete until these items are done on the Pi.
