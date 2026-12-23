"use client";

import { AppShell } from "@/components/app-shell";
import { calculateInclusiveTotals, formatEuroCents, parseEuroCents } from "@/lib/money";
import {
  ArrowRight,
  Banknote,
  CirclePlus,
  Scissors,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type OperationSummary = {
  id: string;
  clientName: string;
  clientLastName: string | null;
  lines: { unitPrice: string; quantity: string; taxPercentage: string; discount: string }[];
};

export default function Home() {
  const [today, setToday] = useState("");
  const [openOperations, setOpenOperations] = useState<OperationSummary[]>([]);
  const [pendingOperations, setPendingOperations] = useState<OperationSummary[]>([]);
  const [income, setIncome] = useState("0");
  const [clientsAttended, setClientsAttended] = useState(0);
  const [error, setError] = useState("");

  const pendingTotal = useMemo(
    () => pendingOperations.reduce(
      (sum, operation) => sum + calculateInclusiveTotals(operation.lines).totalCents,
      0n,
    ),
    [pendingOperations],
  );

  useEffect(() => {
    setToday(new Intl.DateTimeFormat("es-ES", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Europe/Madrid",
    }).format(new Date()));
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Madrid",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    const date = `${fields.year}-${fields.month}-${fields.day}`;

    void Promise.all([
      fetch("/api/operations?status=ABIERTA").then((response) => response.json()),
      fetch("/api/operations?status=PENDIENTE_COBRO").then((response) => response.json()),
      fetch(`/api/stats?from=${date}&to=${date}`).then((response) => response.json()),
    ]).then(([open, pending, daily]) => {
      if (open.error || pending.error || daily.error) {
        throw new Error(open.error ?? pending.error ?? daily.error);
      }
      setOpenOperations(open.operations);
      setPendingOperations(pending.operations);
      setIncome(daily.income);
      setClientsAttended(daily.clientsAttended);
    }).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : "No se pudo cargar el resumen.");
    });
  }, []);

  return (
    <AppShell>
      <div className="mx-auto max-w-[1200px] px-4 py-6 lg:px-8 lg:py-8">
        <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-medium capitalize text-olive/70">{today}</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-ink">Buenos días, Sonia</h1>
          </div>
        </div>

        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Acciones rápidas">
          <Link href="/servicios-abiertos?nuevo=1" className="flex min-h-20 items-center gap-3 rounded-lg bg-olive px-4 text-left text-white shadow-sm">
            <CirclePlus className="h-5 w-5 shrink-0" />
            <span className="font-semibold">Nuevo servicio</span>
          </Link>
          <Link href="/clientes?nuevo=1" className="flex min-h-20 items-center gap-3 rounded-lg border border-olive/15 bg-white px-4 text-left text-olive">
            <Users className="h-5 w-5 shrink-0" />
            <span className="font-semibold">Nuevo cliente</span>
          </Link>
          <Link href="/caja" className="flex min-h-20 items-center gap-3 rounded-lg border border-olive/15 bg-white px-4 text-left text-olive">
            <Banknote className="h-5 w-5 shrink-0" />
            <span className="font-semibold">Caja</span>
          </Link>
          <Link href="/servicios-abiertos" className="flex min-h-20 items-center gap-3 rounded-lg border border-olive/15 bg-white px-4 text-left text-olive">
            <Scissors className="h-5 w-5 shrink-0" />
            <span className="font-semibold">Servicios abiertos</span>
          </Link>
        </section>

        <section className="mt-6 grid gap-4 lg:grid-cols-3">
          <article className="rounded-lg border border-olive/10 bg-white p-5">
            <p className="text-sm text-ink/60">Servicios abiertos</p>
            <p className="mt-2 text-3xl font-semibold text-olive">{openOperations.length}</p>
          </article>
          <article className="rounded-lg border border-olive/10 bg-white p-5">
            <p className="text-sm text-ink/60">Pendientes de cobro</p>
            <p className="mt-2 text-3xl font-semibold text-olive">{formatEuroCents(pendingTotal)}</p>
            <p className="mt-1 text-sm text-ink/55">{pendingOperations.length} operaciones</p>
          </article>
          <article className="rounded-lg border border-olive/10 bg-white p-5">
            <p className="text-sm text-ink/60">Ingresos del día</p>
            <p className="mt-2 text-3xl font-semibold text-olive">{formatEuroCents(parseEuroCents(income))}</p>
            <p className="mt-1 text-sm text-ink/55">{clientsAttended} clientes atendidos</p>
          </article>
        </section>

        {error && <p role="alert" className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}

        <section className="mt-6 rounded-lg border border-olive/10 bg-white">
          <div className="flex items-center justify-between border-b border-olive/10 px-5 py-4">
            <h2 className="font-semibold text-ink">Servicios abiertos</h2>
            <Link href="/servicios-abiertos" className="flex items-center gap-1 text-sm font-semibold text-olive">
              Ver todos <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          {openOperations.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-ink/55">No hay servicios abiertos ahora mismo.</p>
          ) : (
            <ul className="divide-y divide-olive/10">
              {openOperations.slice(0, 5).map((operation) => (
                <li key={operation.id} className="flex items-center justify-between gap-3 px-5 py-4">
                  <span className="font-medium text-ink">{operation.clientName} {operation.clientLastName ?? ""}</span>
                  <Link href="/servicios-abiertos" className="text-sm font-semibold text-olive">Continuar <ArrowRight className="inline h-4 w-4" /></Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}
