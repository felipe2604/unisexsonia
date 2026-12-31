"use client";

import { useToast } from "@/components/toast-provider";
import { calculateInclusiveTotals, formatEuroCents } from "@/lib/money";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type Client = {
  id: string;
  firstName: string;
  lastName: string | null;
  phone: string | null;
  email: string | null;
  isGeneric: boolean;
};
type CatalogItem = { id: string; name: string; price?: string; salePrice?: string; taxPercentage?: string };
type Line = {
  id: string;
  type: "SERVICIO" | "PRODUCTO";
  description: string;
  quantity: string;
  unitPrice: string;
  taxPercentage: string;
  discount: string;
};
type Operation = {
  id: string;
  status: "ABIERTA" | "PENDIENTE_COBRO";
  openedAt: string;
  clientName: string;
  clientLastName: string | null;
  lines: Line[];
};

const paymentMethods = [
  { method: "EFECTIVO", label: "Efectivo" },
  { method: "TARJETA", label: "Tarjeta" },
  { method: "BIZUM", label: "Bizum" },
] as const;

export function OpenOperations({ initialOperationId = "", initialServiceId = "", onOperationsChanged }: {
  initialOperationId?: string;
  initialServiceId?: string;
  onOperationsChanged?: () => void;
}) {
  const toast = useToast();
  const [clients, setClients] = useState<Client[]>([]);
  const [services, setServices] = useState<CatalogItem[]>([]);
  const [products, setProducts] = useState<CatalogItem[]>([]);
  const [operations, setOperations] = useState<Operation[]>([]);
  const [selectedId, setSelectedId] = useState(initialOperationId);
  const [query, setQuery] = useState("");
  const [clientId, setClientId] = useState("");
  const [itemType, setItemType] = useState<"SERVICIO" | "PRODUCTO">("SERVICIO");
  const [itemId, setItemId] = useState(initialServiceId);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [lineQuantities, setLineQuantities] = useState<Record<string, string>>({});
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [clientSearchOpen, setClientSearchOpen] = useState(false);

  const selected = operations.find((operation) => operation.id === selectedId);
  const totals = useMemo(
    () => selected ? calculateInclusiveTotals(selected.lines) : null,
    [selected],
  );
  const itemList = itemType === "SERVICIO" ? services : products;

  const load = useCallback(async () => {
    setError("");
    try {
      const [clientsResponse, servicesResponse, productsResponse, openResponse, pendingResponse, selectedResponse] = await Promise.all([
        fetch(`/api/clients?q=${encodeURIComponent(query)}`),
        fetch("/api/services"),
        fetch("/api/products"),
        fetch("/api/operations?status=ABIERTA"),
        fetch("/api/operations?status=PENDIENTE_COBRO"),
        selectedId ? fetch(`/api/operations?id=${encodeURIComponent(selectedId)}`) : Promise.resolve(null),
      ]);
      const responses = [clientsResponse, servicesResponse, productsResponse, openResponse, pendingResponse, ...(selectedResponse ? [selectedResponse] : [])];
      const results = await Promise.all(responses.map((response) => response.json()));
      const failed = responses.findIndex((response) => !response.ok);
      if (failed >= 0) throw new Error(results[failed].error ?? "No se pudo cargar la información.");

      setClients(results[0].clients);
      setServices(results[1].services);
      setProducts(results[2].products);
      const allOperations: Operation[] = [...results[3].operations, ...results[4].operations];
      const selectedOperation: Operation | undefined = results[5]?.operations?.[0];
      if (selectedOperation && ["ABIERTA", "PENDIENTE_COBRO"].includes(selectedOperation.status) &&
          !allOperations.some((operation) => operation.id === selectedOperation.id)) {
        allOperations.push(selectedOperation);
      }
      setOperations(allOperations);
      if (!allOperations.some((operation) => operation.id === selectedId)) {
        setSelectedId(allOperations[0]?.id ?? "");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo cargar la información.");
    }
  }, [query, selectedId]);

  useEffect(() => { void load(); }, [load]);
  async function createOperation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/operations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo abrir la operación.");
      setNotice("");
      toast.success("Servicio abierto.");
      setClientId("");
      setQuery("");
      setClientSearchOpen(false);
      await load();
      setSelectedId(result.operation.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo abrir la operación.");
    } finally {
      setBusy(false);
    }
  }

  async function addLine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/operations/${selected.id}/lines`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: itemType,
          itemId,
          quantity: quantities[selected.id] || "1",
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo añadir la línea.");
      setNotice("");
      toast.success("Línea añadida.");
      await load();
      onOperationsChanged?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo añadir la línea.");
    } finally {
      setBusy(false);
    }
  }

  async function finishOperation() {
    if (!selected || !window.confirm("¿Finalizar el servicio y confirmar los consumos de stock?")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/operations/${selected.id}/finish`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo finalizar la operación.");
      setNotice("");
      toast.success("Servicio finalizado; ya está pendiente de cobro.");
      await load();
      onOperationsChanged?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo finalizar la operación.");
    } finally {
      setBusy(false);
    }
  }

  async function cancelOperation() {
    if (!selected || !window.confirm("¿Cancelar esta operación? Los consumos de stock pendientes de cobro se revertirán.")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/operations/${selected.id}/cancel`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo cancelar la operación.");
      setNotice("");
      toast.success("Operación cancelada.");
      setSelectedId("");
      await load();
      onOperationsChanged?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo cancelar la operación.");
    } finally {
      setBusy(false);
    }
  }

  async function changeLine(line: Line, action: "PATCH" | "DELETE") {
    if (!selected || (action === "DELETE" && !window.confirm(`¿Quitar «${line.description}» de la operación?`))) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/operations/${selected.id}/lines/${line.id}`, {
        method: action,
        headers: action === "PATCH" ? { "Content-Type": "application/json" } : undefined,
        body: action === "PATCH"
          ? JSON.stringify({ quantity: lineQuantities[line.id] ?? line.quantity })
          : undefined,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo actualizar la línea.");
      setNotice("");
      toast.success(action === "DELETE" ? "Línea eliminada." : "Línea actualizada.");
      await load();
      onOperationsChanged?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo actualizar la línea.");
    } finally {
      setBusy(false);
    }
  }

  async function pay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const formData = new FormData(event.currentTarget);
    const payments = paymentMethods.flatMap(({ method }) => {
      const amount = String(formData.get(method) ?? "").trim();
      return amount ? [{ method, amount, idempotencyKey: crypto.randomUUID() }] : [];
    });
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/operations/${selected.id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payments }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo registrar el cobro.");
      setPaymentOpen(false);
      setNotice(`Cambio: ${result.change}. ${result.fiscalNotice}`);
      toast.success("Cobro registrado.");
      await load();
      onOperationsChanged?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo registrar el cobro.");
    } finally {
      setBusy(false);
    }
  }

  return (
      <div id="operaciones" className="mt-8 scroll-mt-20">
        <div>
          <h1 className="text-2xl font-semibold text-ink">Servicios abiertos</h1>
          <p className="mt-1 text-sm text-muted">Trabajo en curso y operaciones por cobrar</p>
        </div>
        {error && <p role="alert" className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {notice && <p role="status" className="mt-4 rounded-md bg-olive/10 p-3 text-sm text-olive">{notice}</p>}

        <div className="mt-6 grid gap-5 lg:grid-cols-[300px_1fr]">
          <aside className="space-y-4">
            <form onSubmit={createOperation} className="rounded-lg border border-olive/10 bg-paper-2 p-4">
              <h2 className="font-semibold text-ink">Abrir un servicio</h2>
              <input
                id="new-operation-client"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setClientId("");
                  setClientSearchOpen(true);
                }}
                onFocus={() => setClientSearchOpen(true)}
                placeholder="Buscar cliente"
                aria-label="Buscar cliente"
                className="mt-3 min-h-11 w-full rounded border border-olive/20 px-3 text-sm"
              />
              {clientSearchOpen && (
                <div className="mt-2 max-h-52 overflow-y-auto rounded border border-olive/20 bg-paper-2">
                  {clients.length === 0 ? (
                    <p className="px-3 py-3 text-sm text-ink/55">Sin coincidencias.</p>
                  ) : (
                    clients.slice(0, 20).map((client) => (
                      <button
                        key={client.id}
                        type="button"
                        onClick={() => {
                          setClientId(client.id);
                          setQuery(`${client.firstName} ${client.lastName ?? ""}`.trim());
                          setClientSearchOpen(false);
                        }}
                        className="w-full border-b border-olive/10 px-3 py-2 text-left text-sm last:border-0 hover:bg-cream"
                      >
                        <strong className="block text-ink">{client.firstName} {client.lastName ?? ""}</strong>
                        {(client.phone || client.email) && (
                          <span className="block truncate text-xs text-ink/55">{[client.phone, client.email].filter(Boolean).join(" / ")}</span>
                        )}
                      </button>
                    ))
                  )}
                </div>
              )}
              <button type="submit" disabled={busy || !clientId} className="mt-3 min-h-11 w-full rounded bg-olive px-4 font-semibold text-accent-ink disabled:opacity-50">
                Abrir operación
              </button>
            </form>

            <section className="overflow-hidden rounded-xl border border-rule/70 bg-surface shadow-sm">
              <h2 className="border-b border-rule/50 bg-paper-2/60 px-4 py-3 text-sm font-semibold text-ink">En curso ({operations.length})</h2>
              <ul className="max-h-[55vh] divide-y divide-rule/40 overflow-y-auto">
                {operations.map((operation) => {
                  const isSelected = selectedId === operation.id;
                  const isPending = operation.status === "PENDIENTE_COBRO";
                  return (
                    <li key={operation.id}>
                      <button
                        type="button"
                        onClick={() => { setSelectedId(operation.id); setItemId(""); }}
                        className={`w-full border-l-4 px-4 py-3 text-left ${isSelected ? "border-olive bg-olive/[0.05]" : "border-transparent hover:bg-paper-2/50"}`}
                      >
                        <span className="block font-medium text-ink">{operation.clientName} {operation.clientLastName ?? ""}</span>
                        <span className="mt-2 flex items-center gap-2 text-xs text-muted">
                          <span className={`rounded-full px-2 py-1 font-semibold ${isPending ? "bg-warning-container text-on-warning-container" : "bg-success-container text-success"}`}>
                            {isPending ? "Pendiente de cobro" : "Abierto"}
                          </span>
                          <span className="tabular-nums">{operation.lines.length} líneas</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
                {operations.length === 0 && <li className="px-4 py-5 text-sm text-ink/55">No hay servicios abiertos.</li>}
              </ul>
            </section>
          </aside>

          <section className="min-w-0 overflow-hidden rounded-xl border border-rule/70 bg-surface shadow-sm">
            {!selected ? (
              <div className="grid min-h-64 place-items-center px-6 text-center">
                <p className="text-sm text-ink/60">Abre una operación o selecciona una de la lista.</p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule/50 bg-paper-2/40 px-5 py-4">
                  <div>
                    <h2 className="font-semibold text-ink">{selected.clientName} {selected.clientLastName ?? ""}</h2>
                    <span className={`mt-2 inline-flex rounded-full px-2 py-1 text-xs font-semibold ${selected.status === "ABIERTA" ? "bg-success-container text-success" : "bg-warning-container text-on-warning-container"}`}>
                      {selected.status === "ABIERTA" ? "En curso" : "Pendiente de cobro"}
                    </span>
                  </div>
                  <strong className="text-2xl font-semibold tabular-nums text-olive">{totals ? formatEuroCents(totals.totalCents) : "0,00 €"}</strong>
                </div>

                {selected.status === "ABIERTA" && (
                  <form onSubmit={addLine} className="grid gap-2 border-b border-olive/10 bg-cream/50 p-4 sm:grid-cols-[130px_1fr_100px_auto]">
                    <select value={itemType} onChange={(event) => { setItemType(event.target.value as "SERVICIO" | "PRODUCTO"); setItemId(""); }} className="min-h-11 rounded border border-olive/20 bg-paper-2 px-2 text-sm">
                      <option value="SERVICIO">Servicio</option>
                      <option value="PRODUCTO">Producto vendido</option>
                    </select>
                    <select value={itemId} onChange={(event) => setItemId(event.target.value)} required className="min-h-11 rounded border border-olive/20 bg-paper-2 px-2 text-sm">
                      <option value="">Selecciona {itemType === "SERVICIO" ? "un servicio" : "un producto"}</option>
                      {itemList.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select>
                    <input
                      aria-label="Cantidad"
                      inputMode="decimal"
                      value={quantities[selected.id] ?? "1"}
                      onChange={(event) => setQuantities((current) => ({ ...current, [selected.id]: event.target.value }))}
                      className="min-h-11 rounded border border-olive/20 bg-paper-2 px-3 text-sm"
                    />
                    <button type="submit" disabled={busy || !itemId} className="min-h-11 rounded bg-olive px-4 text-sm font-semibold text-accent-ink disabled:opacity-50">Añadir</button>
                  </form>
                )}

                <ul className="divide-y divide-olive/10">
                  {selected.lines.map((line) => (
                    <li key={line.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
                      <div>
                        <p className="font-medium text-ink">{line.description}</p>
                        <p className="mt-1 text-sm text-ink/55">{line.quantity} × {line.unitPrice} € (IVA incluido, {line.taxPercentage}%)</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {selected.status === "ABIERTA" && (
                          <>
                            <input
                              aria-label={`Cantidad de ${line.description}`}
                              inputMode="decimal"
                              value={lineQuantities[line.id] ?? line.quantity}
                              onChange={(event) => setLineQuantities((current) => ({ ...current, [line.id]: event.target.value }))}
                              className="min-h-10 w-20 rounded border border-olive/20 px-2 text-sm"
                            />
                            <button type="button" disabled={busy} onClick={() => void changeLine(line, "PATCH")} className="min-h-10 rounded border border-olive/20 px-2 text-xs text-olive">Guardar</button>
                            <button type="button" disabled={busy} onClick={() => void changeLine(line, "DELETE")} className="min-h-10 rounded px-2 text-xs text-red-700">Quitar</button>
                          </>
                        )}
                        <strong className="whitespace-nowrap text-ink">{formatEuroCents(calculateInclusiveTotals([line]).totalCents)}</strong>
                      </div>
                    </li>
                  ))}
                  {selected.lines.length === 0 && <li className="px-5 py-8 text-center text-sm text-ink/55">Añade servicios para empezar a acumular el importe.</li>}
                </ul>

                {selected.status === "ABIERTA" && (
                  <div className="flex flex-wrap justify-between gap-3 border-t border-olive/10 p-4">
                    <button type="button" disabled={busy} onClick={() => void cancelOperation()} className="min-h-11 rounded px-4 text-sm text-red-700">Cancelar operación</button>
                    <button type="button" disabled={busy || !selected.lines.length} onClick={() => void finishOperation()} className="min-h-11 rounded bg-olive px-5 font-semibold text-accent-ink disabled:opacity-50">Finalizar servicio</button>
                  </div>
                )}
                {selected.status === "PENDIENTE_COBRO" && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-olive/10 p-4">
                    <p className="text-sm text-amber-800">Se registrará el pago; la factura/ticket fiscal aún no está habilitado.</p>
                    <div className="flex gap-2">
                      <button type="button" disabled={busy} onClick={() => void cancelOperation()} className="min-h-11 rounded px-4 text-sm text-red-700">Cancelar</button>
                      <button type="button" onClick={() => setPaymentOpen(true)} className="min-h-11 rounded bg-olive px-5 font-semibold text-accent-ink">Cobrar</button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      {paymentOpen && selected && totals && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/35 p-4">
          <form onSubmit={pay} className="grid w-full max-w-md gap-4 rounded-lg bg-paper-2 p-6 shadow-xl">
            <div>
              <h2 className="text-xl font-semibold text-ink">Registrar cobro</h2>
              <p className="mt-1 text-sm text-ink/60">Total: {formatEuroCents(totals.totalCents)}</p>
            </div>
            {paymentMethods.map(({ method, label }) => (
              <label key={method} className="text-sm">{label} (€)
                <input name={method} inputMode="decimal" placeholder="0,00" className="mt-1 block min-h-11 w-full rounded border border-olive/20 px-3" />
              </label>
            ))}
            <p className="text-xs text-amber-800">Si el efectivo supera el saldo pendiente, el cambio se calculará automáticamente. No se emitirá documento fiscal.</p>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPaymentOpen(false)} className="min-h-11 rounded border border-olive/20 px-4">Cancelar</button>
              <button type="submit" disabled={busy} className="min-h-11 rounded bg-olive px-4 font-semibold text-accent-ink">{busy ? "Procesando…" : "Confirmar cobro"}</button>
            </div>
          </form>
        </div>
      )}
      </div>
  );
}
