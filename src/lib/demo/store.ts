import fs from "fs";
import path from "path";
import type { PrintJob, UserProfile } from "../types";

interface DemoDb {
  users: UserProfile[];
  jobs: PrintJob[];
}

const DATA_DIR = path.join(process.cwd(), ".data");
const DB_PATH = path.join(DATA_DIR, "db.json");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");

function ensure() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  if (!fs.existsSync(DB_PATH)) {
    const initial: DemoDb = { users: [], jobs: [] };
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2), "utf-8");
  }
}

function readDb(): DemoDb {
  ensure();
  const raw = fs.readFileSync(DB_PATH, "utf-8");
  return JSON.parse(raw) as DemoDb;
}

function writeDb(db: DemoDb) {
  ensure();
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), "utf-8");
}

export function demoGetJobsByUser(userId: string): PrintJob[] {
  const db = readDb();
  return db.jobs.filter((j) => j.userId === userId).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function demoGetAllJobs(): PrintJob[] {
  return readDb().jobs;
}

export function demoGetJob(jobId: string): PrintJob | null {
  const db = readDb();
  return db.jobs.find((j) => j.jobId === jobId) || null;
}

export function demoGetPaidJobsForOtpLookup(): PrintJob[] {
  const db = readDb();
  return db.jobs.filter((j) => j.paymentStatus === "paid" && j.otpHash && !j.otpRedeemedAt);
}

export function demoCreateJob(job: PrintJob): PrintJob {
  const db = readDb();
  db.jobs.push(job);
  writeDb(db);
  return job;
}

export function demoUpdateJob(jobId: string, patch: Partial<PrintJob>): PrintJob | null {
  const db = readDb();
  const idx = db.jobs.findIndex((j) => j.jobId === jobId);
  if (idx === -1) return null;
  db.jobs[idx] = { ...db.jobs[idx], ...patch, updatedAt: new Date().toISOString() };
  writeDb(db);
  return db.jobs[idx];
}

export function demoSaveUpload(fileName: string, bytes: Buffer): string {
  ensure();
  const safe = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const stored = `${Date.now()}-${safe}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, stored), bytes);
  return stored;
}

export function demoReadUpload(storedName: string): Buffer | null {
  ensure();
  const full = path.join(UPLOADS_DIR, storedName);
  if (!fs.existsSync(full)) return null;
  return fs.readFileSync(full);
}

export function demoUpsertUser(user: UserProfile): UserProfile {
  const db = readDb();
  const idx = db.users.findIndex((u) => u.uid === user.uid);
  if (idx === -1) db.users.push(user);
  else db.users[idx] = { ...db.users[idx], ...user };
  writeDb(db);
  return user;
}
