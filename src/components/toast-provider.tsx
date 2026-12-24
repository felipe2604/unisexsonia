"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { addToast, dismissToast, type Toast } from "@/lib/toasts";

type ToastApi = { success: (message: string) => void; error: (message: string) => void };

const ToastContext = createContext<ToastApi | null>(null);

function ToastMessage({ toast, dismiss }: { toast: Toast; dismiss: (toast: Toast) => void }) {
  useEffect(() => {
    if (toast.type === "error") return;
    const timer = window.setTimeout(() => dismiss(toast), 5000);
    return () => window.clearTimeout(timer);
  }, [dismiss, toast]);

  return (
    <div className={`pointer-events-auto flex items-start gap-3 rounded-lg border p-4 shadow-lg ${toast.type === "success" ? "border-green-300 bg-green-50 text-green-950" : "border-red-300 bg-red-50 text-red-950"}`}>
      <p className="min-w-0 flex-1 break-words text-sm">{toast.message}</p>
      <button type="button" onClick={() => dismiss(toast)} aria-label="Cerrar notificación" className="rounded px-1 text-lg leading-none">×</button>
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
