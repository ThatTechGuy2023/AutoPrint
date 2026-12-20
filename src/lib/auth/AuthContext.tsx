"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { getSupabase } from "../supabase/client";
import { getFirebase } from "../firebase/client";
import { DEMO_MODE, isSupabaseConfigured, isFirebaseConfigured } from "../config";
import type { User as FirebaseUser } from "firebase/auth";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  updateProfile,
  GoogleAuthProvider,
  signInWithPopup,
} from "firebase/auth";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";

export interface AppUser {
  uid: string;
  email: string;
  fullName: string;
  provider: "password" | "google" | "demo";
  getIdToken: () => Promise<string>;
}

interface AuthContextValue {
  user: AppUser | null;
  loading: boolean;
  isDemo: boolean;
  signInEmail: (email: string, password: string) => Promise<void>;
  signUpEmail: (name: string, email: string, password: string) => Promise<void>;
  signInGoogle: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const DEMO_KEY = "autoprint_demo_user";
const DEMO_USERS_KEY = "autoprint_demo_users";
type DemoUserRecord = { uid: string; email: string; fullName: string; password: string; provider: "demo" };

function loadDemoUsers(): DemoUserRecord[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(DEMO_USERS_KEY) || "[]"); } catch { return []; }
}
function saveDemoUsers(users: DemoUserRecord[]) { localStorage.setItem(DEMO_USERS_KEY, JSON.stringify(users)); }
function toDemoAppUser(u: { uid: string; email: string; fullName: string; provider: AppUser["provider"] }): AppUser {
  return { ...u, getIdToken: async () => `demo-token:${u.uid}` };
}
function fromFirebaseUser(u: FirebaseUser): AppUser {
  return {
    uid: u.uid,
    email: u.email || "",
    fullName: u.displayName || u.email?.split("@")[0] || "Student",
    provider: (u.providerData[0]?.providerId === "google.com" ? "google" : "password"),
    getIdToken: () => u.getIdToken(),
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Supabase mode (preferred real mode)
    if (isSupabaseConfigured()) {
      const supabase = getSupabase();
      if (!supabase) { setLoading(false); return; }
      const map = (sUser: SupabaseUser): AppUser => ({
        uid: sUser.id,
        email: sUser.email || "",
        fullName: sUser.user_metadata?.full_name || sUser.user_metadata?.name || sUser.email?.split("@")[0] || "Student",
        provider: sUser.app_metadata?.provider === "google" ? "google" : "password",
        getIdToken: async () => {
          const { data } = await supabase.auth.getSession();
          return data.session?.access_token || "";
        },
      });

      supabase.auth.getSession().then(({ data }) => {
        setUser(data.session?.user ? map(data.session.user) : null);
        setLoading(false);
      });
      const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
        setUser(session?.user ? map(session.user) : null);
        setLoading(false);
      });
      return () => { sub.subscription.unsubscribe(); };
    }

    // Firebase legacy mode
    if (isFirebaseConfigured()) {
      const { auth, db } = getFirebase();
      if (!auth) { setLoading(false); return; }
      const unsub = onAuthStateChanged(auth, async (fu) => {
        setUser(fu ? fromFirebaseUser(fu) : null);
        setLoading(false);
        if (fu && db) {
          try {
            await setDoc(doc(db, "users", fu.uid), {
              uid: fu.uid,
              fullName: fu.displayName || fu.email?.split("@")[0] || "Student",
              email: fu.email || "",
              updatedAt: serverTimestamp(),
              createdAt: serverTimestamp(),
            }, { merge: true });
          } catch {}
        }
      });
      return () => unsub();
    }

    // Demo mode
    try {
      const raw = localStorage.getItem(DEMO_KEY);
      if (raw) setUser(toDemoAppUser(JSON.parse(raw)));
    } catch {}
    setLoading(false);
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    user,
    loading,
    isDemo: DEMO_MODE,
    async signInEmail(email, password) {
      if (isSupabaseConfigured()) {
        const supabase = getSupabase()!;
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw new Error(error.message);
        return;
      }
      if (isFirebaseConfigured()) {
        const { auth } = getFirebase();
        if (!auth) throw new Error("Firebase is not configured.");
        await signInWithEmailAndPassword(auth, email, password);
        return;
      }
      const users = loadDemoUsers();
      const found = users.find((u) => u.email.toLowerCase() === email.toLowerCase());
      if (!found || found.password !== password) throw new Error("Invalid email or password.");
      const appUser = toDemoAppUser({ uid: found.uid, email: found.email, fullName: found.fullName, provider: "demo" });
      localStorage.setItem(DEMO_KEY, JSON.stringify({ uid: appUser.uid, email: appUser.email, fullName: appUser.fullName, provider: appUser.provider }));
      setUser(appUser);
    },
    async signUpEmail(name, email, password) {
      if (isSupabaseConfigured()) {
        const supabase = getSupabase()!;
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: name } },
        });
        if (error) throw new Error(error.message);
        return;
      }
      if (isFirebaseConfigured()) {
        const { auth } = getFirebase();
        if (!auth) throw new Error("Firebase is not configured.");
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName: name });
        return;
      }
      const users = loadDemoUsers();
      if (users.some((u) => u.email.toLowerCase() === email.toLowerCase())) throw new Error("An account with this email already exists.");
      const rec: DemoUserRecord = { uid: `demo_${Date.now()}`, email, fullName: name, password, provider: "demo" };
      users.push(rec); saveDemoUsers(users);
      const appUser = toDemoAppUser({ uid: rec.uid, email: rec.email, fullName: rec.fullName, provider: "demo" });
      localStorage.setItem(DEMO_KEY, JSON.stringify({ uid: appUser.uid, email: appUser.email, fullName: appUser.fullName, provider: appUser.provider }));
      setUser(appUser);
    },
    async signInGoogle() {
      if (isSupabaseConfigured()) {
        const supabase = getSupabase()!;
        const { error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo: `${window.location.origin}/upload` },
        });
        if (error) throw new Error(error.message);
        return; // redirect happens
      }
      if (isFirebaseConfigured()) {
        const { auth } = getFirebase();
        if (!auth) throw new Error("Firebase is not configured.");
        await signInWithPopup(auth, new GoogleAuthProvider());
        return;
      }
      const email = "student@demo.autoprint.app";
      const users = loadDemoUsers();
      let found = users.find((u) => u.email === email);
      if (!found) { found = { uid: "demo_google_student", email, fullName: "Demo Student", password: "", provider: "demo" }; users.push(found); saveDemoUsers(users); }
      const appUser = toDemoAppUser({ uid: found.uid, email: found.email, fullName: found.fullName, provider: "demo" });
      localStorage.setItem(DEMO_KEY, JSON.stringify({ uid: appUser.uid, email: appUser.email, fullName: appUser.fullName, provider: appUser.provider }));
      setUser(appUser);
    },
    async logout() {
      if (isSupabaseConfigured()) {
        const supabase = getSupabase()!;
        await supabase.auth.signOut();
        setUser(null);
        return;
      }
      if (isFirebaseConfigured()) {
        const { auth } = getFirebase();
        if (auth) await signOut(auth);
        setUser(null);
        return;
      }
      localStorage.removeItem(DEMO_KEY);
      setUser(null);
    },
  }), [user, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
