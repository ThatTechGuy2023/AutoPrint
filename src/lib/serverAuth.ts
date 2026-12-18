import { NextRequest } from "next/server";
import { isSupabaseAdminConfigured, getSupabaseAdmin } from "@/lib/supabase/admin";
import { isFirebaseAdminConfigured, getAdminAuth } from "@/lib/firebase/admin";

export interface RequestUser {
  uid: string;
  email?: string;
}

export async function getRequestUser(req: NextRequest): Promise<RequestUser | null> {
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice("Bearer ".length).trim() : null;

  // Supabase (preferred real mode)
  if (token && isSupabaseAdminConfigured()) {
    try {
      const { data, error } = await getSupabaseAdmin().auth.getUser(token);
      if (!error && data.user) {
        return { uid: data.user.id, email: data.user.email || undefined };
      }
    } catch {
      // fall through
    }
  }

  // Firebase Admin legacy mode
  if (token && isFirebaseAdminConfigured()) {
    try {
      const adminAuth = await getAdminAuth();
      const decoded = await adminAuth.verifyIdToken(token);
      return { uid: decoded.uid, email: decoded.email };
    } catch {
      return null;
    }
  }

  // Local demo mode fallback (only when no real admin backend is configured).
  if (!isSupabaseAdminConfigured() && !isFirebaseAdminConfigured()) {
    const uid = req.headers.get("x-demo-user-id");
    if (uid && uid.trim().length > 0) {
      return { uid: uid.trim(), email: req.headers.get("x-demo-user-email") || undefined };
    }
  }

  return null;
}

export async function requireUser(req: NextRequest): Promise<RequestUser> {
  const user = await getRequestUser(req);
  if (!user) throw new Error("UNAUTHORIZED");
  return user;
}
