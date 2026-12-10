import { NextRequest, NextResponse } from "next/server";
import { getRequestUser } from "@/lib/serverAuth";
import { demoSaveUpload } from "@/lib/demo/store";
import { getPublicSettings } from "@/lib/config";
import { isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { isSupabaseAdminConfigured } from "@/lib/supabase/admin";

export async function POST(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // In production modes, clients upload directly to cloud storage.
  // This endpoint is for local demo mode.
  if (isSupabaseAdminConfigured() || isFirebaseAdminConfigured()) {
    return NextResponse.json({ error: "Use cloud storage upload in production mode." }, { status: 400 });
  }

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No file provided." }, { status: 400 });

  const settings = getPublicSettings();
  const maxBytes = settings.maximumFileSizeMb * 1024 * 1024;
  if (file.size > maxBytes) {
    return NextResponse.json({ error: `File is too large. Maximum size is ${settings.maximumFileSizeMb} MB.` }, { status: 400 });
  }
  if (!file.name.toLowerCase().endsWith(".pdf")) {
    return NextResponse.json({ error: "Only PDF files are allowed." }, { status: 400 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  // Basic PDF signature check
  if (bytes.subarray(0, 4).toString("utf-8") !== "%PDF") {
    return NextResponse.json({ error: "The uploaded file is not a valid PDF." }, { status: 400 });
  }

  const storedName = demoSaveUpload(file.name, bytes);
  return NextResponse.json({
    ok: true,
    storagePath: `demo:${storedName}`,
    localFileName: storedName,
    originalName: file.name,
    size: file.size,
  });
}
