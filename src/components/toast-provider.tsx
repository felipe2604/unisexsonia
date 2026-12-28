"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";
import { addToast, dismissToast, type Toast } from "@/lib/toasts";

type ToastApi = { success: (message: string) => void; error: (message: string) => void };

const ToastContext = createContext<ToastApi | null>(null);

function ToastMessage({ toast, dismiss }: { toast: Toast; dismiss: (toast: Toast) => void }) {
  useEffect(() => {
    if (toast.type === "error") return;
    const timer = window.setTimeout(() => dismiss(toast), 5000);
    return () => window.clearTimeout(timer);
  }, [dismiss, toast]);

  const isSuccess = toast.type === "success";
  return (
    <div
      className={`animate-toast-in pointer-events-auto flex items-start gap-3 rounded-xl border p-4 shadow-lg backdrop-blur-sm ${
        isSuccess
          ? "border-success/30 bg-success-container text-ink"
          : "border-red-300/80 bg-error-container text-ink"
      }`}
    >
      {isSuccess ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
      ) : (
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
      )}
      <p className="min-w-0 flex-1 break-words text-sm font-medium leading-snug">{toast.message}</p>
      <button
        type="button"
        onClick={() => dismiss(toast)}
        aria-label="Cerrar notificación"
        className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-ink/65 transition-colors hover:bg-ink/10 hover:text-ink"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const add = useCallback((type: Toast["type"], message: string) => {
    setToasts((current) => addToast(current, { type, message }));
  }, []);
  const dismiss = useCallback((toast: Toast) => {
    setToasts((current) => dismissToast(current, toast));
  }, []);
  const api = useMemo(() => ({
    success: (message: string) => add("success", message),
    error: (message: string) => add("error", message),
  }), [add]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-4 bottom-4 z-[100] ml-auto flex max-w-sm flex-col gap-2">
        <div role="status" aria-live="polite" aria-relevant="additions" className="flex flex-col gap-2">
          {toasts.filter((toast) => toast.type === "success").map((toast) => <ToastMessage key={toast.message} toast={toast} dismiss={dismiss} />)}
        </div>
        <div role="alert" aria-live="assertive" aria-relevant="additions" className="flex flex-col gap-2">
          {toasts.filter((toast) => toast.type === "error").map((toast) => <ToastMessage key={toast.message} toast={toast} dismiss={dismiss} />)}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within a ToastProvider");
  return context;
}
