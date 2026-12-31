"use client";

import { AppShell } from "@/components/app-shell";
import { calculateInclusiveTotals, formatEuroCents, parseEuroCents } from "@/lib/money";
import { mondayOfWeek } from "@/lib/week-summary";
import {
  ArrowRight,
  Banknote,
  CalendarPlus,
  Clock3,
  Scissors,
  Users,
} from "lucide-react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type OperationSummary = {
  id: string;
  clientName: string;
  clientLastName: string | null;
  lines: { description: string; unitPrice: string; quantity: string; taxPercentage: string; discount: string }[];
};
type WeeklySummary = {
  income: string;
  completedOperations: number;
  completedClients: number;
  completedServices: { name: string; quantity: string }[];
};

export default function Home() {
  const { data: session } = useSession();
  const [today, setToday] = useState("");
  const [greeting, setGreeting] = useState("Hola");
  const [openOperations, setOpenOperations] = useState<OperationSummary[]>([]);
  const [pendingOperations, setPendingOperations] = useState<OperationSummary[]>([]);
  const [income, setIncome] = useState("0");
  const [clientsAttended, setClientsAttended] = useState(0);
  const [weekly, setWeekly] = useState<WeeklySummary | null>(null);
  const [error, setError] = useState("");

  const firstName = session?.user?.name?.trim().split(/\s+/)[0] ?? "";

  const pendingTotal = useMemo(
    () => pendingOperations.reduce(
      (sum, operation) => sum + calculateInclusiveTotals(operation.lines).totalCents,
      0n,
    ),
    [pendingOperations],
  );

  useEffect(() => {
    const now = new Date();
    setToday(new Intl.DateTimeFormat("es-ES", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Europe/Madrid",
    }).format(now));
    const hour = Number(new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hour12: false,
      timeZone: "Europe/Madrid",
    }).format(now));
    setGreeting(hour < 13 ? "Buenos días" : hour < 20 ? "Buenas tardes" : "Buenas noches");
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Madrid",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    const date = `${fields.year}-${fields.month}-${fields.day}`;

    void Promise.all([
      fetch("/api/operations?status=ABIERTA").then((response) => response.json()),
      fetch("/api/operations?status=PENDIENTE_COBRO").then((response) => response.json()),
      fetch(`/api/stats?from=${date}&to=${date}`).then((response) => response.json()),
      fetch(`/api/stats?from=${mondayOfWeek(date)}&to=${date}`).then((response) => response.json()),
    ]).then(([open, pending, daily, week]) => {
      if (open.error || pending.error || daily.error || week.error) {
        throw new Error(open.error ?? pending.error ?? daily.error ?? week.error);
      }
      setOpenOperations(open.operations);
      setPendingOperations(pending.operations);
      setIncome(daily.income);
      setClientsAttended(daily.clientsAttended);
      setWeekly(week);
    }).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : "No se pudo cargar el resumen.");
    });
  }, []);

  return (
    <AppShell>
      <div className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6 sm:py-8 salon:px-8">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4 border-b border-rule/60 pb-5">
          <div>
            <p className="text-sm capitalize text-muted">{today}</p>
            <h1 className="mt-1 text-[28px] leading-tight text-ink">
              {greeting}{firstName ? `, ${firstName}` : ""}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/citas?nueva=1"
              aria-label="Agendar cita"
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-olive px-4 text-sm font-semibold text-accent-ink transition-colors hover:bg-olive/90"
            >
              <CalendarPlus className="h-4 w-4" />
              <span className="hidden sm:inline">Agendar cita</span>
            </Link>
            <Link
              href="/clientes?nuevo=1"
              aria-label="Nuevo cliente"
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-rule bg-surface px-3 text-sm font-semibold text-ink transition-colors hover:bg-paper-2"
            >
              <Users className="h-4 w-4" />
              <span className="hidden sm:inline">Nuevo cliente</span>
            </Link>
          </div>
        </div>

        {error && <p role="alert" className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}

        <section aria-labelledby="weekly-title" className="mb-8 rounded-lg bg-olive p-6 text-accent-ink sm:p-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold">Peluquería Unisex Sonia</p>
              <h2 id="weekly-title" className="mt-2 text-display-lg-mobile sm:text-display-lg">Tu semana en el salón</h2>
              <p className="mt-2 text-sm text-accent-ink/80">Trabajo finalizado e ingresos desde el lunes hasta hoy.</p>
            </div>
            <Link href="/estadisticas" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-accent-ink/50 px-4 text-sm font-semibold hover:bg-accent-ink/10">
              Ver estadísticas <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          {weekly ? (
            <div className="mt-6 grid gap-4 border-t border-accent-ink/20 pt-6 sm:grid-cols-3">
              <div><p className="text-sm text-accent-ink/80">Operaciones finalizadas</p><p className="mt-2 text-3xl font-semibold">{weekly.completedOperations}</p></div>
              <div><p className="text-sm text-accent-ink/80">Clientes atendidos</p><p className="mt-2 text-3xl font-semibold">{weekly.completedClients}</p></div>
              <div><p className="text-sm text-accent-ink/80">Ingresos cobrados</p><p className="mt-2 text-3xl font-semibold">{formatEuroCents(parseEuroCents(weekly.income))}</p></div>
            </div>
          ) : !error ? <p role="status" className="mt-6 text-sm">Cargando resumen semanal…</p> : null}
          {weekly && (
            <div className="mt-6 border-t border-accent-ink/20 pt-4">
              <h3 className="text-sm font-semibold">Servicios realizados</h3>
              {weekly.completedServices.length ? (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {weekly.completedServices.map((service) => (
                    <li key={service.name} className="rounded-full border border-accent-ink/30 px-3 py-2 text-sm">
                      {service.name} · {Number(service.quantity).toLocaleString("es-ES", { maximumFractionDigits: 3 })}
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-accent-ink/80">Todavía no hay servicios finalizados esta semana.</p>}
            </div>
          )}
        </section>

        <div className="grid gap-8 salon:grid-cols-[minmax(0,1.65fr)_minmax(260px,0.8fr)]">
          <section aria-labelledby="open-services-title" className="min-w-0">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 id="open-services-title" className="text-lg text-ink">Servicios abiertos</h2>
              <Link href="/citas?operaciones=1" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-olive hover:underline">
                Ver todos <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <div className="overflow-hidden rounded-xl border border-rule/70 bg-surface shadow-sm">
              {openOperations.length === 0 ? (
                <div className="flex flex-col items-center px-4 py-9 text-center">
                  <span className="mb-3 grid h-11 w-11 place-items-center rounded-full bg-paper-2 text-olive">
                    <Scissors className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <p className="font-semibold text-well-ink">No hay servicios abiertos</p>
                  <p className="mt-1 text-sm text-well-muted">Las nuevas operaciones aparecerán aquí.</p>
                </div>
              ) : (
                <>
                  <div className="hidden grid-cols-[minmax(0,1fr)_120px_100px_92px] gap-4 border-b border-rule/50 bg-paper-2/60 px-4 py-2.5 text-xs font-semibold text-well-muted sm:grid">
                    <span>Cliente y servicio</span>
                    <span>Conceptos</span>
                    <span className="text-right">Total</span>
                    <span />
                  </div>
                  <ul className="divide-y divide-rule/40">
                    {openOperations.slice(0, 8).map((operation) => {
                      const total = calculateInclusiveTotals(operation.lines).totalCents;
                      return (
                        <li key={operation.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3.5 transition-colors hover:bg-paper-2/50 sm:grid-cols-[minmax(0,1fr)_120px_100px_92px] sm:gap-4">
                          <div className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-well-ink">{operation.clientName} {operation.clientLastName ?? ""}</span>
                            <span className="mt-0.5 block truncate text-xs text-well-muted sm:hidden">
                              {operation.lines[0]?.description ?? "Servicio en curso"}
                            </span>
                          </div>
                          <span className="hidden truncate text-sm text-well-muted sm:block">
                            {operation.lines[0]?.description ?? "—"}
                          </span>
                          <span className="hidden text-right text-sm tabular-nums text-well-ink sm:block">{operation.lines.length}</span>
                          <div className="flex items-center justify-end gap-3">
                            <span className="text-sm font-semibold tabular-nums text-well-ink">{formatEuroCents(total)}</span>
                            <Link href={`/citas?operacion=${encodeURIComponent(operation.id)}`} className="text-sm font-semibold text-accent-deep hover:underline" aria-label={`Continuar servicio de ${operation.clientName}`}>
                              Abrir
                            </Link>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
            </div>
            <section aria-labelledby="pending-services-title" className="mt-7">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h2 id="pending-services-title" className="text-lg text-ink">Pendiente de cobro</h2>
                  {pendingOperations.length > 0 && (
                    <span className="rounded-full bg-warning-container px-2.5 py-0.5 text-xs font-semibold tabular-nums text-on-warning-container">
                      {pendingOperations.length}
                    </span>
                  )}
                </div>
                <Link href="/citas?operaciones=1" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-olive hover:underline">
                  Ver operaciones <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
              <div className="overflow-hidden rounded-xl border border-rule/70 bg-surface shadow-sm">
                {pendingOperations.length === 0 ? (
                  <div className="flex items-center gap-3 px-4 py-5 text-sm text-well-muted">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-paper-2 text-sand">
                      <Clock3 className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>No hay cobros pendientes.</span>
                  </div>
                ) : (
                  <ul className="divide-y divide-rule/40">
                    {pendingOperations.slice(0, 5).map((operation) => {
                      const total = calculateInclusiveTotals(operation.lines).totalCents;
                      return (
                        <li key={operation.id} className="flex items-center justify-between gap-4 border-l-4 border-sand/70 px-4 py-3.5 transition-colors hover:bg-paper-2/50">
                          <div className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-well-ink">
                              {operation.clientName} {operation.clientLastName ?? ""}
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-well-muted">
                              {operation.lines[0]?.description ?? "Operación pendiente"}
                            </span>
                          </div>
                          <span className="shrink-0 text-sm font-semibold tabular-nums text-well-ink">{formatEuroCents(total)}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>
          </section>

          <aside aria-labelledby="cash-summary-title" className="min-w-0">
            <h2 id="cash-summary-title" className="mb-3 text-lg text-ink">Resumen de caja</h2>
            <div className="overflow-hidden rounded-xl border border-rule/70 bg-surface shadow-sm">
              <div className="border-b border-rule/50 bg-olive/[0.04] px-5 py-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-olive">Ingresos del día</p>
                <p className="mt-1.5 text-3xl font-semibold tabular-nums tracking-tight text-olive">{formatEuroCents(parseEuroCents(income))}</p>
              </div>
              <dl className="divide-y divide-rule/40 px-5">
                <div className="flex items-center justify-between gap-3 py-3.5">
                  <dt className="text-sm text-well-muted">Clientes atendidos</dt>
                  <dd className="text-sm font-semibold tabular-nums text-well-ink">{clientsAttended}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-3.5">
                  <dt className="text-sm text-well-muted">Pendiente de cobro</dt>
                  <dd className="text-sm font-semibold tabular-nums text-well-ink">{formatEuroCents(pendingTotal)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-3.5">
                  <dt className="text-sm text-well-muted">Operaciones pendientes</dt>
                  <dd className="text-sm font-semibold tabular-nums text-well-ink">{pendingOperations.length}</dd>
                </div>
              </dl>
              <Link href="/caja" className="flex min-h-12 items-center gap-2 border-t border-rule/50 bg-paper-2/60 px-5 text-sm font-semibold text-accent-deep transition-colors hover:bg-paper-2">
                <Banknote className="h-4 w-4" />
                Abrir caja y facturación
                <ArrowRight className="ml-auto h-4 w-4" />
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
