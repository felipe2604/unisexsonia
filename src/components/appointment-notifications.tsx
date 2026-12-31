"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { APPOINTMENTS_CHANGED_EVENT, type AppointmentNotificationReason } from "@/lib/appointment-notifications";

const responseSchema = z.object({
  notifications: z.array(z.object({
    id: z.string().uuid(),
    startsAt: z.iso.datetime({ offset: true }),
    clientName: z.string(),
    serviceName: z.string(),
    reasons: z.array(z.enum(["unconfirmed", "no-operation", "no-service"])),
  })),
});

const labels: Record<AppointmentNotificationReason, string> = {
  unconfirmed: "Pendiente de confirmar",
  "no-operation": "Sin operación",
  "no-service": "Servicio no añadido a la operación",
};

const dateFormatter = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export function AppointmentNotifications() {
  const [notifications, setNotifications] = useState<z.infer<typeof responseSchema>["notifications"]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const request = ++requestId.current;
    try {
      const response = await fetch("/api/appointments/notifications", { cache: "no-store" });
      if (!response.ok) throw new Error("No se pudieron cargar los avisos de citas.");
      const parsed = responseSchema.safeParse(await response.json());
      if (!parsed.success) throw new Error("El servidor devolvió avisos de citas no válidos.");
      if (request === requestId.current) {
        setNotifications(parsed.data.notifications);
        setError("");
      }
    } catch (reason) {
      if (request === requestId.current) {
        setError(reason instanceof Error ? reason.message : "No se pudieron cargar los avisos de citas.");
      }
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const counter = requestId;
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    window.addEventListener(APPOINTMENTS_CHANGED_EVENT, refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      counter.current++;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(APPOINTMENTS_CHANGED_EVENT, refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: MouseEvent) => {
      if (event.target instanceof Node && !containerRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button type="button" aria-label={`Notificaciones de citas${error ? ", error al cargar" : `, ${notifications.length} pendientes`}`} aria-expanded={open} aria-controls="appointment-notifications" onClick={() => setOpen((value) => !value)} className="relative grid h-10 w-10 place-items-center rounded-md text-ink hover:bg-paper-3/70">
        <Bell className="h-5 w-5" aria-hidden="true" />
        {notifications.length > 0 && (
          <span aria-hidden="true" className="absolute right-0 top-0 grid min-h-5 min-w-5 place-items-center rounded-full bg-olive px-1 text-[10px] font-semibold text-accent-ink">
            {notifications.length > 99 ? "99+" : notifications.length}
          </span>
        )}
        {error && <span aria-hidden="true" className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full bg-red-700" />}
      </button>
      {open && (
        <section id="appointment-notifications" aria-label="Avisos de citas" className="absolute right-0 top-12 z-30 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-lg border border-rule bg-surface shadow-xl">
          <div className="border-b border-rule px-4 py-3">
            <h2 className="text-label-lg text-ink">Avisos de citas</h2>
            <p className="mt-1 text-body-sm text-muted">Citas de hoy en adelante</p>
          </div>
          {error ? (
            <div role="alert" className="p-4 text-body-sm text-red-700">
              <p>{error}</p>
              <button type="button" onClick={() => void load()} className="mt-2 font-semibold underline">Reintentar</button>
            </div>
          ) : loading ? (
            <p className="p-4 text-body-sm text-muted">Cargando avisos…</p>
          ) : notifications.length === 0 ? (
            <p className="p-4 text-body-sm text-muted">No hay citas pendientes de revisión.</p>
          ) : (
            <ul className="max-h-[min(28rem,60vh)] overflow-y-auto">
              {notifications.map((item) => (
                <li key={item.id} className="border-b border-rule last:border-0">
                  <Link href={{ pathname: "/citas", query: { editar: item.id } }} onClick={() => setOpen(false)} className="block px-4 py-3 hover:bg-paper-2 focus:bg-paper-2">
                    <span className="block text-label-lg text-ink">{item.clientName}</span>
                    <span className="mt-1 block text-body-sm text-muted">{dateFormatter.format(new Date(item.startsAt))} · {item.serviceName}</span>
                    <span className="mt-1 block text-body-sm text-olive">{item.reasons.map((reason) => labels[reason]).join(" · ")}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
