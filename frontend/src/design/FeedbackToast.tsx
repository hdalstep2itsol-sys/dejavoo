"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, CircleAlert, X } from "lucide-react";

export function FeedbackToast({ message, tone = "error" }: { message: string; tone?: "success" | "error" }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!message) return;
    const show = window.setTimeout(() => setVisible(true), 0);
    const hide = window.setTimeout(() => setVisible(false), 6000);
    return () => { window.clearTimeout(show); window.clearTimeout(hide); };
  }, [message]);

  if (!message || !visible) return null;

  const success = tone === "success";
  return (
    <div role={success ? "status" : "alert"} className={`fixed bottom-4 left-4 right-4 z-[60] mx-auto flex max-w-sm items-start gap-3 rounded-xl border bg-white p-4 text-sm shadow-lg sm:left-auto sm:mx-0 sm:right-5 ${success ? "border-[#C5DBC9] text-[#285638]" : "border-red-200 text-red-700"}`}>
      {success ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <CircleAlert className="mt-0.5 size-4 shrink-0" />}
      <span className="flex-1">{message}</span>
      <button type="button" aria-label="Dismiss notification" onClick={() => setVisible(false)} className="rounded p-0.5 hover:bg-[#F5F7F5] focus-visible:outline-2 focus-visible:outline-[#356B45]"><X className="size-4" /></button>
    </div>
  );
}

export function FieldError({ message }: { message?: string }) {
  return message ? <span className="text-xs font-medium text-red-700">{message}</span> : null;
}
