"use client";

import { AppShell } from "@/components/app-shell";
import { InvoicingPanel } from "@/components/invoicing-panel";
import { useToast } from "@/components/toast-provider";
import { cn } from "@/lib/utils";
import { FormEvent, useCallback, useEffect, useState } from "react";

type CashTab = "caja" | "facturacion";

type CashData = {
  register: { id: string; businessDate: string; openingBalance: string } | null;
  summary: Record<string, string> | null;
  movements: { id: string; type: "ENTRADA" | "SALIDA"; amount: string; reason: string; createdAt: string }[];
};

type CashHistory = {
  id: string;
  businessDate: string;
  openingBalance: string;
  countedBalance: string | null;
  closedAt: string | null;
};

export default function CashPage() {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<CashTab>("caja");
  const [cash, setCash] = useState<CashData | null>(null);
  const [history, setHistory] = useState<CashHistory[]>([]);
  const [movementOpen, setMovementOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("tab") === "facturacion") {
      setActiveTab("facturacion");
    }
  }, []);

  const selectTab = useCallback((tab: CashTab) => {
    setActiveTab(tab);
    const url = new URL(window.location.href);
    if (tab === "facturacion") {
      url.searchParams.set("tab", "facturacion");
    } else {
      url.searchParams.delete("tab");
    }
    window.history.replaceState(null, "", url.pathname + url.search);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cashResponse, historyResponse] = await Promise.all([fetch("/api/cash"), fetch("/api/cash?history=1")]);
      const [cashResult, historyResult] = await Promise.all([cashResponse.json(), historyResponse.json()]);
      if (!cashResponse.ok) throw new Error(cashResult.error);
      if (!historyResponse.ok) throw new Error(historyResult.error);
      setCash(cashResult);
      setHistory(historyResult.history);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo consultar la caja.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>, url: string, method: string, success: string) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const body = Object.fromEntries(formData.entries());
    setBusy(true);
    setError("");
    try {
      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo completar la operación.");
      setNotice(result.closed
        ? `Esperado: ${result.closed.expected}; contado: ${result.closed.counted}; diferencia: ${result.closed.difference}.`
        : "");
      toast.success(success);
      setMovementOpen(false);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo completar la operación.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-[1050px] px-4 py-6 lg:px-8 lg:py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-ink">Caja y facturación</h1>
            <p className="mt-1 text-sm text-muted">Control diario de efectivo, cobros y documentos internos</p>
          </div>
          <div
            role="tablist"
            aria-label="Secciones de caja y facturación"
            className="inline-flex rounded-full border border-rule/80 bg-surface p-1 shadow-sm"
          >
            <button
              id="tab-caja"
              type="button"
              role="tab"
              aria-selected={activeTab === "caja"}
              aria-controls="panel-caja"
              onClick={() => selectTab("caja")}
              className={cn(
                "min-h-10 rounded-full px-4 text-sm font-medium transition-colors",
                activeTab === "caja"
                  ? "bg-olive text-accent-ink shadow-sm"
                  : "text-muted hover:text-ink",
              )}
            >
              Caja
            </button>
            <button
              id="tab-facturacion"
              type="button"
              role="tab"
              aria-selected={activeTab === "facturacion"}
              aria-controls="panel-facturacion"
              onClick={() => selectTab("facturacion")}
              className={cn(
                "min-h-10 rounded-full px-4 text-sm font-medium transition-colors",
                activeTab === "facturacion"
                  ? "bg-olive text-accent-ink shadow-sm"
                  : "text-muted hover:text-ink",
              )}
            >
              Facturación
            </button>
          </div>
        </div>

        {activeTab === "facturacion" ? (
          <div id="panel-facturacion" role="tabpanel" aria-labelledby="tab-facturacion">
            <InvoicingPanel />
          </div>
        ) : (
          <div id="panel-caja" role="tabpanel" aria-labelledby="tab-caja">
            {error && <p role="alert" className="mt-4 rounded-xl border border-red-300/80 bg-error-container p-3 text-sm text-ink">{error}</p>}
            {notice && <p role="status" className="mt-4 rounded-xl border border-success/30 bg-success-container p-3 text-sm text-ink">{notice}</p>}

            {loading ? (
              <p role="status" className="mt-6 rounded-xl border border-rule/70 bg-surface p-6 text-sm text-muted shadow-sm">Cargando caja…</p>
            ) : !cash?.register ? (
              <form onSubmit={(event) => void submit(event, "/api/cash", "POST", "Caja abierta.")} className="mt-6 max-w-md rounded-xl border border-rule/70 bg-surface p-6 shadow-sm">
                <h2 className="font-semibold text-ink">Abrir caja de hoy</h2>
                <p className="mt-1 text-sm text-muted">Introduce el efectivo que hay al iniciar la jornada.</p>
                <label className="mt-4 block text-sm font-medium text-ink">Saldo inicial (€)
                  <input name="openingBalance" inputMode="decimal" defaultValue="0,00" required className="mt-1.5 block min-h-11 w-full rounded-md border border-rule px-3 tabular-nums" />
                </label>
                <button type="submit" disabled={busy} className="mt-4 min-h-11 rounded-full bg-olive px-5 text-sm font-semibold text-accent-ink shadow-sm transition-colors hover:bg-olive/90 disabled:opacity-60">{busy ? "Abriendo…" : "Abrir caja"}</button>
              </form>
            ) : (
              <>
                <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-rule/70 bg-surface p-5 shadow-sm">
                  <div>
                    <span className="inline-flex rounded-full bg-success-container px-2.5 py-0.5 text-xs font-semibold text-success">
                      Caja abierta · {cash.register.businessDate}
                    </span>
                    <p className="mt-2 text-lg font-semibold tabular-nums text-ink">Saldo inicial: {cash.summary?.openingBalance}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setMovementOpen(true)} className="min-h-11 rounded-full border border-rule px-4 text-sm font-medium text-olive transition-colors hover:bg-paper-2">Registrar movimiento</button>
                    <button type="button" onClick={() => setCloseOpen(true)} disabled={busy} className="min-h-11 rounded-full bg-olive px-5 text-sm font-semibold text-accent-ink shadow-sm transition-colors hover:bg-olive/90 disabled:opacity-60">Cerrar caja</button>
                  </div>
                </div>

                <section className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
                  {[
                    ["Efectivo cobrado", cash.summary?.cashPayments, false],
                    ["Tarjeta", cash.summary?.cardPayments, false],
                    ["Bizum", cash.summary?.bizumPayments, false],
                    ["Entradas", cash.summary?.entries, false],
                    ["Salidas", cash.summary?.exits, false],
                    ["Efectivo esperado", cash.summary?.expectedCash, true],
                  ].map(([label, amount, highlight]) => (
                    <article
                      key={String(label)}
                      className={cn(
                        "rounded-xl border p-4 shadow-sm",
                        highlight
                          ? "border-olive/25 bg-olive/[0.05]"
                          : "border-rule/70 bg-surface",
                      )}
                    >
                      <p className={cn("text-xs font-semibold uppercase tracking-wide", highlight ? "text-olive" : "text-muted")}>{label}</p>
                      <p className="mt-2 text-xl font-semibold tabular-nums text-olive">{amount ?? "—"}</p>
                    </article>
                  ))}
                </section>

                <section className="mt-5 overflow-hidden rounded-xl border border-rule/70 bg-surface shadow-sm">
                  <h2 className="border-b border-rule/50 bg-paper-2/60 px-5 py-3.5 text-sm font-semibold text-ink">Movimientos de efectivo</h2>
                  {cash.movements.length === 0 ? (
                    <p className="px-5 py-6 text-sm text-muted">No hay entradas ni salidas registradas.</p>
                  ) : (
                    <ul className="divide-y divide-rule/40">
                      {cash.movements.map((movement) => (
                        <li key={movement.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm transition-colors hover:bg-paper-2/40">
                          <span className="flex items-center gap-2">
                            <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", movement.type === "ENTRADA" ? "bg-success-container text-success" : "bg-warning-container text-on-warning-container")}>
                              {movement.type === "ENTRADA" ? "Entrada" : "Salida"}
                            </span>
                            <span className="text-ink">{movement.reason}</span>
                          </span>
                          <strong className="tabular-nums text-ink">{movement.amount} €</strong>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </>
            )}

            <section className="mt-6 overflow-hidden rounded-xl border border-rule/70 bg-surface shadow-sm">
              <h2 className="border-b border-rule/50 bg-paper-2/60 px-5 py-3.5 text-sm font-semibold text-ink">Cierres anteriores</h2>
              {history.length === 0 ? <p className="px-5 py-5 text-sm text-muted">Todavía no hay cierres registrados.</p> : (
                <ul className="divide-y divide-rule/40">
                  {history.map((item) => (
                    <li key={item.id} className="flex flex-wrap justify-between gap-2 px-5 py-3 text-sm tabular-nums transition-colors hover:bg-paper-2/40">
                      <span className="font-medium text-ink">{item.businessDate}</span>
                      <span className="text-muted">Inicial: {item.openingBalance} € · Contado: {item.countedBalance ?? "—"} €</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>

      {movementOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/30 p-4 backdrop-blur-[2px]">
          <form onSubmit={(event) => void submit(event, "/api/cash", "PUT", "Movimiento registrado.")} className="grid w-full max-w-md gap-4 rounded-xl border border-rule bg-surface p-6 shadow-xl">
            <h2 className="text-xl font-semibold text-ink">Movimiento de efectivo</h2>
            <label className="text-sm font-medium text-ink">Tipo
              <select name="type" className="mt-1.5 block min-h-11 w-full rounded-md border border-rule px-3"><option value="ENTRADA">Entrada</option><option value="SALIDA">Salida</option></select>
            </label>
            <label className="text-sm font-medium text-ink">Importe (€)<input name="amount" required inputMode="decimal" className="mt-1.5 block min-h-11 w-full rounded-md border border-rule px-3 tabular-nums" /></label>
            <label className="text-sm font-medium text-ink">Motivo<input name="reason" required minLength={3} maxLength={500} className="mt-1.5 block min-h-11 w-full rounded-md border border-rule px-3" /></label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setMovementOpen(false)} className="min-h-11 rounded-full border border-rule px-5 text-sm font-medium hover:bg-paper-2">Cancelar</button>
              <button type="submit" disabled={busy} className="min-h-11 rounded-full bg-olive px-5 text-sm font-semibold text-accent-ink shadow-sm hover:bg-olive/90">Guardar movimiento</button>
            </div>
          </form>
        </div>
      )}
      {closeOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/30 p-4 backdrop-blur-[2px]">
          <form onSubmit={(event) => {
            void submit(event, "/api/cash", "PATCH", "Caja cerrada.");
            setCloseOpen(false);
          }} className="grid w-full max-w-md gap-4 rounded-xl border border-rule bg-surface p-6 shadow-xl">
            <h2 className="text-xl font-semibold text-ink">Cerrar caja</h2>
            <p className="text-sm text-muted">Cuenta el efectivo físicamente. Se calculará y registrará cualquier diferencia.</p>
            <label className="text-sm font-medium text-ink">Efectivo contado (€)
              <input name="countedBalance" required inputMode="decimal" className="mt-1.5 block min-h-11 w-full rounded-md border border-rule px-3 tabular-nums" />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCloseOpen(false)} className="min-h-11 rounded-full border border-rule px-5 text-sm font-medium hover:bg-paper-2">Cancelar</button>
              <button type="submit" disabled={busy} className="min-h-11 rounded-full bg-olive px-5 text-sm font-semibold text-accent-ink shadow-sm hover:bg-olive/90">Confirmar cierre</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
