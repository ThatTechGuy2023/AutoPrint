"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, FileText, X, ArrowRight, Loader2, AlertCircle, CheckCircle2 } from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { ref, uploadBytesResumable } from "firebase/storage";
import { useAuth } from "@/lib/auth/AuthContext";
import { apiFetch } from "@/lib/client/api";
import { getPublicSettings, isFirebaseConfigured, isSupabaseConfigured } from "@/lib/config";
import { formatNaira } from "@/lib/pricing";
import { getFirebase } from "@/lib/firebase/client";
import { getSupabase } from "@/lib/supabase/client";
import type { PublicJob } from "@/lib/types";

const settings = getPublicSettings();

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function UploadPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [pageCountLoading, setPageCountLoading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [stage, setStage] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/auth/signin?next=/upload");
    }
  }, [loading, user, router]);

  useEffect(() => {
    return () => { if (previewUrl) URL.revokeObjectURL(previewUrl); };
  }, [previewUrl]);

  const reset = useCallback(() => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPageCount(null);
    setPreviewUrl(null);
    setError(null);
    setUploadProgress(0);
    setStage(null);
    if (inputRef.current) inputRef.current.value = "";
  }, [previewUrl]);

  const handleFile = useCallback(async (f: File | null) => {
    setError(null);
    setPageCount(null);
    if (!f) return;
    if (f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")) {
      setError("Only PDF files are supported. Please select a .pdf document.");
      return;
    }
    const maxBytes = settings.maximumFileSizeMb * 1024 * 1024;
    if (f.size > maxBytes) {
      setError(`This file is too large (${formatBytes(f.size)}). Maximum allowed size is ${settings.maximumFileSizeMb} MB.`);
      return;
    }
    if (f.size === 0) {
      setError("The selected file is empty.");
      return;
    }

    setPageCountLoading(true);
    try {
      const bytes = await f.arrayBuffer();
      const header = new TextDecoder().decode(bytes.slice(0, 4));
      if (header !== "%PDF") {
        setError("This file does not appear to be a valid PDF.");
        setPageCountLoading(false);
        return;
      }
      const pdf = await PDFDocument.load(bytes, { ignoreEncryption: false });
      const count = pdf.getPageCount();
      if (count < 1) {
        setError("Could not detect any pages in this PDF.");
        setPageCountLoading(false);
        return;
      }
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const url = URL.createObjectURL(f);
      setFile(f);
      setPageCount(count);
      setPreviewUrl(url);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "";
      if (msg.toLowerCase().includes("encrypt")) {
        setError("This PDF is encrypted/password-protected. Please upload an unlocked PDF.");
      } else {
        setError("We couldn't read this PDF. Please check the file and try again.");
      }
    } finally {
      setPageCountLoading(false);
    }
  }, [previewUrl]);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0] || null;
    void handleFile(f);
  };

  const canContinue = !!file && !!pageCount && !uploading && !pageCountLoading;

  const onContinue = async () => {
    if (!file || !pageCount || !user) return;
    setError(null);
    setUploading(true);
    setUploadProgress(0);
    try {
      let storagePath: string | null = null;
      let localFileName: string | null = null;

      if (isSupabaseConfigured()) {
        // Legit mode (Supabase): upload directly to Supabase Storage.
        setStage("Uploading document to secure storage...");
        const supabase = getSupabase();
        if (!supabase) throw new Error("Supabase is not configured.");
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = `${user.uid}/${Date.now()}-${safeName}`;
        setUploadProgress(20);
        const { error: upErr } = await supabase.storage.from("documents").upload(path, file, {
          contentType: "application/pdf",
          upsert: false,
        });
        if (upErr) throw new Error(upErr.message);
        setUploadProgress(100);
        storagePath = path;
      } else if (isFirebaseConfigured()) {
        // Legacy Firebase mode: upload directly to Firebase Storage.
        setStage("Uploading document to secure storage...");
        const { storage } = getFirebase();
        if (!storage) throw new Error("Firebase Storage is not available.");
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = `users/${user.uid}/jobs/${Date.now()}-${safeName}`;
        const storageRef = ref(storage, path);
        await new Promise<void>((resolve, reject) => {
          const task = uploadBytesResumable(storageRef, file, { contentType: "application/pdf" });
          task.on("state_changed", (snap) => {
            const pct = Math.round((snap.bytesTransferred / snap.totalBytes) * 100);
            setUploadProgress(pct);
          }, (err) => reject(err), () => resolve());
        });
        storagePath = path;
      } else {
        // Demo mode: upload to local server endpoint.
        setStage("Uploading document...");
        const form = new FormData();
        form.append("file", file);
        const uploadResult = await new Promise<{ storagePath: string; localFileName: string }>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open("POST", "/api/upload");
          xhr.setRequestHeader("x-demo-user-id", user.uid);
          if (user.email) xhr.setRequestHeader("x-demo-user-email", user.email);
          xhr.upload.onprogress = (evt) => {
            if (evt.lengthComputable) setUploadProgress(Math.round((evt.loaded / evt.total) * 100));
          };
          xhr.onload = () => {
            try {
              const data = JSON.parse(xhr.responseText);
              if (xhr.status >= 200 && xhr.status < 300) resolve(data);
              else reject(new Error(data.error || "Upload failed."));
            } catch { reject(new Error("Upload failed.")); }
          };
          xhr.onerror = () => reject(new Error("Network error during upload."));
          xhr.send(form);
        });
        storagePath = uploadResult.storagePath;
        localFileName = uploadResult.localFileName;
      }

      // Create print job (server calculates pricing defaults)
      setStage("Creating your print job...");
      setUploadProgress(100);
      const jobRes = await apiFetch<{ job: PublicJob }>("/api/jobs", {
        method: "POST",
        user,
        body: JSON.stringify({
          documentName: file.name,
          storagePath,
          localFileName,
          pageCount,
          copies: 1,
          pageRangeMode: "all",
          paperSize: "A4",
          colourMode: "bw",
          duplex: "single",
          kioskId: null,
        }),
      });

      router.push(`/print/${jobRes.job.jobId}/settings`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
      setStage(null);
    } finally {
      setUploading(false);
    }
  };

  if (loading || !user) {
    return <div className="container-page py-16 text-muted">Loading...</div>;
  }

  return (
    <div className="container-page py-10 sm:py-14">
      <div className="max-w-5xl mx-auto">
        <div className="mb-8">
          <p className="text-sm font-semibold text-brand mb-2">Step 1 of 3</p>
          <h1 className="text-3xl font-semibold tracking-tight text-ink">Upload your document</h1>
          <p className="mt-2 text-muted max-w-2xl">Upload a PDF, confirm the page count, then choose your print settings. Your file stays private to your account.</p>
        </div>

        <div className="grid gap-6 lg:grid-cols-5">
          <div className="lg:col-span-3 space-y-5">
            {!file ? (
              <div
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={onDrop}
                className={`card p-8 sm:p-10 border-2 border-dashed transition-colors ${dragOver ? "border-brand bg-blue-50/40" : "border-slate-200 hover:border-slate-300"}`}
              >
                <div className="flex flex-col items-center text-center">
                  <div className="h-14 w-14 rounded-2xl bg-brand-light text-brand flex items-center justify-center mb-4">
                    <FileUp size={26} />
                  </div>
                  <h2 className="text-lg font-semibold text-ink">Drop your PDF here</h2>
                  <p className="mt-2 text-sm text-muted max-w-sm">
                    Drag and drop your document, or choose a file from your device.
                  </p>
                  <button onClick={() => inputRef.current?.click()} className="btn-primary mt-6">
                    Choose PDF file
                  </button>
                  <p className="mt-4 text-xs text-muted">PDF only • Max {settings.maximumFileSizeMb} MB</p>
                  <input
                    ref={inputRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={(e) => void handleFile(e.target.files?.[0] || null)}
                  />
                </div>
              </div>
            ) : (
              <div className="card p-5 sm:p-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="h-12 w-12 rounded-xl bg-blue-50 text-brand flex items-center justify-center shrink-0">
                      <FileText size={22} />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-ink truncate" title={file.name}>{file.name}</p>
                      <p className="text-sm text-muted mt-0.5">
                        {formatBytes(file.size)}
                        {pageCountLoading && <span className="ml-2">• Reading pages...</span>}
                        {pageCount !== null && <span className="ml-2">• {pageCount} {pageCount === 1 ? "page" : "pages"}</span>}
                      </p>
                      {pageCount !== null && (
                        <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-green-700">
                          <CheckCircle2 size={14} /> PDF validated
                        </p>
                      )}
                    </div>
                  </div>
                  <button onClick={reset} className="p-2 rounded-lg text-muted hover:text-ink hover:bg-slate-100" aria-label="Remove file" disabled={uploading}>
                    <X size={18} />
                  </button>
                </div>

                {uploading && (
                  <div className="mt-5">
                    <div className="flex justify-between text-xs text-muted mb-2">
                      <span>{stage || "Uploading..."}</span>
                      <span>{uploadProgress}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full bg-brand rounded-full transition-all duration-200" style={{ width: `${uploadProgress}%` }} />
                    </div>
                  </div>
                )}

                <div className="mt-5 flex flex-col-reverse sm:flex-row gap-3">
                  <button onClick={() => inputRef.current?.click()} className="btn-secondary w-full sm:w-auto" disabled={uploading}>
                    Replace file
                  </button>
                  <button onClick={onContinue} disabled={!canContinue} className="btn-primary w-full sm:w-auto sm:ml-auto">
                    {uploading ? <><Loader2 size={16} className="animate-spin" /> Working...</> : <>Continue to print settings <ArrowRight size={16} /></>}
                  </button>
                  <input ref={inputRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => void handleFile(e.target.files?.[0] || null)} />
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-sm text-red-700 flex gap-3">
                <AlertCircle size={18} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {previewUrl && (
              <div className="card overflow-hidden">
                <div className="px-5 py-4 border-b border-border flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">Document preview</h3>
                    <p className="text-xs text-muted mt-0.5">Confirm this is the right file before continuing.</p>
                  </div>
                </div>
                <div className="bg-slate-100">
                  <iframe src={previewUrl} title="PDF preview" className="w-full h-[420px] sm:h-[560px] bg-white" />
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-2">
            <div className="card p-6 sticky top-24">
              <h3 className="font-semibold text-ink mb-4">Upload checklist</h3>
              <ul className="space-y-3 text-sm">
                <li className="flex gap-3"><span className={`mt-0.5 h-5 w-5 rounded-full flex items-center justify-center text-xs ${file ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-500"}`}>1</span><span className={file ? "text-ink" : "text-muted"}>Select a PDF document</span></li>
                <li className="flex gap-3"><span className={`mt-0.5 h-5 w-5 rounded-full flex items-center justify-center text-xs ${pageCount ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-500"}`}>2</span><span className={pageCount ? "text-ink" : "text-muted"}>Confirm page count{pageCount ? ` (${pageCount} pages)` : ""}</span></li>
                <li className="flex gap-3"><span className={`mt-0.5 h-5 w-5 rounded-full flex items-center justify-center text-xs bg-slate-100 text-slate-500`}>3</span><span className="text-muted">Choose print settings &amp; pay</span></li>
              </ul>
              <div className="mt-6 pt-5 border-t border-border space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-muted">Accepted format</span><span className="text-ink font-medium">PDF</span></div>
                <div className="flex justify-between"><span className="text-muted">Max file size</span><span className="text-ink font-medium">{settings.maximumFileSizeMb} MB</span></div>
                <div className="flex justify-between"><span className="text-muted">Price per page</span><span className="text-ink font-medium">{formatNaira(settings.pricePerPage)}/page</span></div>
              </div>
              <p className="mt-5 text-xs text-muted leading-5">
                Your PDF is uploaded securely and linked to your account. Price is confirmed on the server before payment.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
