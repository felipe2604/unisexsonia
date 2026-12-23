"use client";

import { AppShell } from "@/components/app-shell";
import { FormEvent, useCallback, useEffect, useState } from "react";

type Stats = {
  period: { from: string; to: string };
  income: string;
  paidOperations: number;
  byMethod: { method: string; total: string }[];
  daily: { date: string; total: string }[];
  topServices: { name: string; quantity: string }[];
  frequentClients: { name: string; lastName: string | null; visits: number }[];
};

function isoDate(date: Date) {
  const fields = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(fields.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export default function StatisticsPage() {
  const today = isoDate(new Date());
  const firstDay = `${today.slice(0, 7)}-01`;
  const [from, setFrom] = useState(firstDay);
  const [to, setTo] = useState(today);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`/api/stats?from=${from}&to=${to}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudieron cargar las estadísticas.");
      setStats(result);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudieron cargar las estadísticas.");
    }
  }, [from, to]);

  useEffect(() => { void load(); }, [load]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void load();
  }

  const maxDaily = Math.max(1, ...(stats?.daily.map((item) => Number(item.total)) ?? []));
  const euro = (value: string) => `${Number(value).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

  return (
    <AppShell>
      <div className="mx-auto max-w-[1100px] px-4 py-6 lg:px-8 lg:py-8">
        <h1 className="text-2xl font-semibold text-ink">Estadísticas</h1>
        <p className="mt-1 text-sm text-muted">Ingresos reales y actividad registrada</p>
        <form onSubmit={apply} className="mt-5 flex flex-wrap items-end gap-3 rounded-lg border border-olive/10 bg-paper-2 p-4">
          <label className="text-sm">Desde<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="mt-1 block min-h-10 rounded border border-olive/20 px-2" /></label>
          <label className="text-sm">Hasta<input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="mt-1 block min-h-10 rounded border border-olive/20 px-2" /></label>
          <button type="submit" className="min-h-10 rounded bg-olive px-4 text-sm font-semibold text-accent-ink">Aplicar</button>
        </form>
        {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
        {stats && (
          <>
            <section className="mt-4 grid gap-3 sm:grid-cols-2">
              <article className="rounded-lg border border-olive/10 bg-paper-2 p-5"><p className="text-sm text-ink/60">Ingresos cobrados</p><p className="mt-2 text-2xl font-semibold text-olive">{euro(stats.income)}</p></article>
              <article className="rounded-lg border border-olive/10 bg-paper-2 p-5"><p className="text-sm text-ink/60">Operaciones cobradas</p><p className="mt-2 text-2xl font-semibold text-olive">{stats.paidOperations}</p></article>
            </section>
            <section className="mt-4 grid gap-4 lg:grid-cols-2">
              <article className="rounded-lg border border-olive/10 bg-paper-2 p-5">
                <h2 className="font-semibold text-ink">Ingresos por día</h2>
                <ul className="mt-4 space-y-3">
                  {stats.daily.map((day) => <li key={day.date} className="grid grid-cols-[90px_1fr_auto] items-center gap-3 text-sm">
                    <span>{day.date}</span><span className="h-2 overflow-hidden rounded bg-cream"><span className="block h-full rounded bg-olive" style={{ width: `${Math.min(100, Number(day.total) / maxDaily * 100)}%` }} /></span><strong>{euro(day.total)}</strong>
                  </li>)}
                  {stats.daily.length === 0 && <li className="text-sm text-ink/55">No hay ingresos en el periodo.</li>}
                </ul>
              </article>
              <article className="rounded-lg border border-olive/10 bg-paper-2 p-5">
                <h2 className="font-semibold text-ink">Métodos de pago</h2>
                <ul className="mt-4 divide-y divide-olive/10">
                  {stats.byMethod.map((item) => <li key={item.method} className="flex justify-between py-3 text-sm"><span>{item.method}</span><strong>{euro(item.total)}</strong></li>)}
                </ul>
                <h2 className="mt-5 font-semibold text-ink">Servicios más realizados</h2>
                <ul className="mt-2 divide-y divide-olive/10">
                  {stats.topServices.map((item) => <li key={item.name} className="flex justify-between py-2 text-sm"><span>{item.name}</span><strong>{item.quantity}</strong></li>)}
                  {stats.topServices.length === 0 && <li className="py-2 text-sm text-ink/55">Sin datos</li>}
                </ul>
              </article>
            </section>
            <section className="mt-4 rounded-lg border border-olive/10 bg-paper-2 p-5">
              <h2 className="font-semibold text-ink">Clientes frecuentes en el periodo</h2>
              <ul className="mt-3 divide-y divide-olive/10">
                {stats.frequentClients.map((client, index) => <li key={`${client.name}-${index}`} className="flex justify-between py-3 text-sm"><span>{client.name} {client.lastName ?? ""}</span><strong>{client.visits} visitas</strong></li>)}
                {stats.frequentClients.length === 0 && <li className="py-3 text-sm text-ink/55">Sin datos</li>}
              </ul>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
