"use client";

import { useEffect } from "react";
import { CheckCircle2, AlertTriangle, XCircle, X } from "lucide-react";

export interface ToastItem {
  id: string;
  tone: "success" | "error" | "warn";
  title: string;
  description?: string;
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none">
      {toasts.map((t) => (
        <ToastCard key={t.id} toast={t} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

function ToastCard({
  toast,
  onDismiss,
}: {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}) {
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(toast.id), 4500);
    return () => clearTimeout(timer);
  }, [toast.id, onDismiss]);

  const icon =
    toast.tone === "success" ? (
      <CheckCircle2 className="w-4 h-4 text-[#34d399] shrink-0 mt-0.5" />
    ) : toast.tone === "warn" ? (
      <AlertTriangle className="w-4 h-4 text-[#fbbf24] shrink-0 mt-0.5" />
    ) : (
      <XCircle className="w-4 h-4 text-[#fb7185] shrink-0 mt-0.5" />
    );

  return (
    <div className="pointer-events-auto animate-fade-up flex items-start gap-3 p-3.5 rounded-xl bg-[#141a25] border border-white/12 shadow-2xl">
      {icon}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-[#f2f4f8]">{toast.title}</p>
        {toast.description && (
          <p className="text-xs text-[#98a2b3] mt-0.5 break-words">
            {toast.description}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        className="text-[#667085] hover:text-[#f2f4f8] transition-colors cursor-pointer"
        aria-label="Dismiss"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
