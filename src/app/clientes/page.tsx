"use client";

import { AppShell } from "@/components/app-shell";
import { DeleteRecordButton } from "@/components/delete-record-button";
import { InactiveFilter } from "@/components/inactive-filter";
import { useToast } from "@/components/toast-provider";
import { visibleRecords } from "@/lib/active-records";
import type { ClientInput } from "@/lib/validation/client";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { Search, UserRoundPlus, X } from "lucide-react";

type ClientRecord = Omit<ClientInput, "active"> & {
  id: string;
  active: boolean;
  isGeneric: boolean;
};
type ClientHistory = {
  client: { firstName: string; lastName: string | null };
  operations: Array<{
    id: string;
    status: string;
    openedAt: string;
    completedAt: string | null;
    lines: Array<{ description: string; quantity: string; unitPrice: string }>;
  }>;
};

const emptyClient: ClientInput = {
  firstName: "",
  lastName: "",
  phone: "",
  email: "",
  taxId: "",
  billingAddress: "",
  notes: "",
  active: true,
};

export default function ClientsPage() {
  const toast = useToast();
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [query, setQuery] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<ClientRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingClientId, setTogglingClientId] = useState<string | null>(null);
  const [history, setHistory] = useState<ClientHistory | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const loadClients = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/clients?q=${encodeURIComponent(query)}${showInactive ? "&includeInactive=1" : ""}`, { signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudieron cargar los clientes.");
      if (signal?.aborted) return;
      setClients(result.clients);
    } catch (reason) {
      if (signal?.aborted) return;
      setError(reason instanceof Error ? reason.message : "No se pudieron cargar los clientes.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [query, showInactive]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void loadClients(controller.signal), 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loadClients]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("nuevo") === "1") {
      setEditorOpen(true);
      window.history.replaceState({}, "", "/clientes");
    }
  }, []);

  function startCreate() {
    setEditing(null);
    setEditorOpen(true);
  }

  function startEdit(client: ClientRecord) {
    setEditing(client);
    setEditorOpen(true);
  }

  async function saveClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    const formData = new FormData(event.currentTarget);
    const payload = {
      firstName: formData.get("firstName"),
      lastName: formData.get("lastName"),
      phone: formData.get("phone"),
      email: formData.get("email"),
      taxId: formData.get("taxId"),
      billingAddress: formData.get("billingAddress"),
      notes: formData.get("notes"),
      active: formData.get("active") === "on",
    };

    try {
      const response = await fetch(editing ? `/api/clients/${editing.id}` : "/api/clients", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo guardar el cliente.");
      setEditorOpen(false);
      setEditing(null);
      toast.success(editing ? "Cliente actualizado." : "Cliente creado.");
      await loadClients();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "No se pudo guardar el cliente.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  async function openHistory(client: ClientRecord) {
    setError("");
    try {
      const response = await fetch(`/api/clients/${client.id}/history`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo cargar el historial.");
      setHistory(result);
      setHistoryOpen(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo cargar el historial.");
    }
  }

  async function toggleClient(client: ClientRecord) {
    setError("");
    setTogglingClientId(client.id);
    try {
      const active = !client.active;
      const response = await fetch(`/api/clients/${client.id}`, {
        method: active ? "PATCH" : "DELETE",
        ...(active && {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            firstName: client.firstName,
            lastName: client.lastName ?? "",
            phone: client.phone ?? "",
            email: client.email ?? "",
            taxId: client.taxId ?? "",
            billingAddress: client.billingAddress ?? "",
            notes: client.notes ?? "",
            active: true,
          }),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo cambiar el estado del cliente.");
      const message = active ? "Cliente activado." : "Cliente desactivado. Su historial se conserva.";
      toast.success(message);
      await loadClients();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "No se pudo cambiar el estado del cliente.";
      setError(message);
      toast.error(message);
    } finally {
      setTogglingClientId(null);
    }
  }

  const formValues = editing ?? emptyClient;
  const displayedClients = visibleRecords(clients, showInactive);

  return (
    <AppShell>
      <div className="mx-auto max-w-[1100px] px-4 py-6 lg:px-8 lg:py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">Clientes</h1>
            <p className="mt-1 text-sm text-muted">Agenda y ficha de clientes</p>
          </div>
          <button
            type="button"
            onClick={startCreate}
            className="flex min-h-11 items-center gap-2 rounded-full bg-olive px-5 text-sm font-semibold text-accent-ink shadow-sm transition-colors hover:bg-olive/90"
          >
            <UserRoundPlus className="h-4 w-4" aria-hidden="true" />
            Nuevo cliente
          </button>
        </div>

        <div className="mt-6 flex min-h-11 items-center gap-2 rounded-full border border-rule/80 bg-surface px-4 shadow-sm">
          <Search className="h-4 w-4 text-muted" aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Buscar clientes por nombre, teléfono o correo"
            placeholder="Buscar por nombre, teléfono o correo"
            className="min-h-11 w-full border-0 bg-transparent text-sm outline-none focus:outline-none"
          />
        </div>

        <InactiveFilter checked={showInactive} onChange={setShowInactive} />

        {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}

        <section className="mt-4 overflow-hidden rounded-xl border border-rule/70 bg-surface shadow-sm">
          <div className="hidden grid-cols-[1.4fr_1fr_1.2fr_auto] gap-4 border-b border-rule/50 bg-paper-2/60 px-5 py-3 text-xs font-semibold text-muted sm:grid">
            <span>Cliente</span><span>Teléfono</span><span>Correo</span><span>Acciones</span>
          </div>
          {loading ? (
            <p className="px-5 py-8 text-sm text-muted" role="status">Cargando clientes…</p>
          ) : displayedClients.length === 0 ? (
            <div className="px-5 py-10 text-center">
              <p className="font-medium text-ink">No hay clientes que mostrar</p>
              <p className="mt-1 text-sm text-muted">
                {query ? "Prueba con otro término de búsqueda." : "Añade un cliente para empezar."}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-rule/40">
              {displayedClients.map((client) => {
                const initials = `${client.firstName?.[0] ?? ""}${client.lastName?.[0] ?? ""}`.toUpperCase() || "C";
                return (
                <li key={client.id} className="grid gap-3 px-5 py-4 transition-colors hover:bg-paper-2/40 sm:grid-cols-[1.4fr_1fr_1.2fr_auto] sm:items-center sm:gap-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-semibold ${client.isGeneric ? "bg-sand/20 text-on-warning-container" : "bg-paper-3 text-olive"}`} aria-hidden="true">
                      {initials}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">{client.firstName} {client.lastName}</p>
                      {client.isGeneric && <span className="text-xs text-muted">Cliente genérico</span>}
                    </div>
                  </div>
                  <p className="text-sm tabular-nums text-muted">{client.phone || "Sin teléfono"}</p>
                  <p className="truncate text-sm text-muted">{client.email || "Sin correo"}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {!client.isGeneric && (
                      <label className="flex min-h-9 items-center gap-2 rounded px-2 text-xs text-muted">
                        <input
                          type="checkbox"
                          checked={client.active}
                          disabled={togglingClientId === client.id}
                          onChange={() => void toggleClient(client)}
                          aria-label={`${client.active ? "Desactivar" : "Activar"} a ${client.firstName} ${client.lastName ?? ""}`}
                          className="h-4 w-4 accent-olive"
                        />
                        {client.active ? "Activo" : "Inactivo"}
                      </label>
                    )}
                    <button type="button" onClick={() => void openHistory(client)} className="min-h-9 rounded-full border border-rule/80 px-3 text-xs font-semibold text-olive transition-colors hover:bg-paper-2">
                      Historial
                    </button>
                    <button type="button" onClick={() => startEdit(client)} className="min-h-9 rounded-full border border-rule/80 px-3 text-xs font-semibold text-olive transition-colors hover:bg-paper-2">
                      Editar
                    </button>
                  </div>
                </li>
              );})}
            </ul>
          )}
        </section>
      </div>

      {historyOpen && history && (
        <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink/30 p-4 backdrop-blur-[2px]">
          <section role="dialog" aria-modal="true" className="my-auto max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-rule bg-surface p-5 shadow-xl sm:p-7">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-semibold text-ink">
                Historial de {history.client.firstName} {history.client.lastName ?? ""}
              </h2>
              <button type="button" onClick={() => setHistoryOpen(false)} aria-label="Cerrar historial" className="grid h-9 w-9 place-items-center rounded-full bg-paper-2 text-muted hover:bg-paper-3">
                <X className="h-4 w-4" />
              </button>
            </div>
            {history.operations.length === 0 ? (
              <p className="mt-5 text-sm text-muted">Este cliente todavía no tiene operaciones.</p>
            ) : (
              <ul className="mt-5 divide-y divide-rule/40">
                {history.operations.map((operation) => {
                  const badge =
                    operation.status === "COBRADA"
                      ? ["Cobrada", "bg-success-container text-success"]
                      : operation.status === "PENDIENTE_COBRO"
                        ? ["Pendiente de cobro", "bg-warning-container text-on-warning-container"]
                        : operation.status === "CANCELADA"
                          ? ["Cancelada", "bg-error-container text-red-800"]
                          : ["Abierta", "bg-paper-3 text-ink"];
                  return (
                  <li key={operation.id} className="py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge[1]}`}>{badge[0]}</span>
                      <span className="text-xs tabular-nums text-muted">{new Date(operation.openedAt).toLocaleString("es-ES")}</span>
                    </div>
                    {operation.lines.length > 0 ? (
                      <ul className="mt-2 space-y-1 text-sm tabular-nums text-muted">
                        {operation.lines.map((line) => (
                          <li key={line.description}>{line.description}, {line.quantity} × {line.unitPrice} €</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-muted">Sin conceptos registrados.</p>
                    )}
                  </li>
                );})}
              </ul>
            )}
          </section>
        </div>
      )}

      {editorOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink/30 p-4 backdrop-blur-[2px]" role="presentation">
          <section role="dialog" aria-modal="true" aria-labelledby="client-editor-title" className="my-auto max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border border-rule bg-surface p-5 shadow-xl sm:p-7">
            <div className="mb-5 flex items-center justify-between">
              <h2 id="client-editor-title" className="text-xl font-semibold text-ink">{editing ? "Editar cliente" : "Nuevo cliente"}</h2>
              <button type="button" disabled={saving} onClick={() => setEditorOpen(false)} aria-label="Cerrar formulario" className="grid h-9 w-9 place-items-center rounded-full bg-paper-2 text-muted hover:bg-paper-3 disabled:opacity-50"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={saveClient} className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre *" name="firstName" required defaultValue={formValues.firstName} />
              <Field label="Apellidos" name="lastName" defaultValue={formValues.lastName ?? ""} />
              <Field label="Teléfono" name="phone" type="tel" defaultValue={formValues.phone ?? ""} />
              <Field label="Correo electrónico" name="email" type="email" defaultValue={formValues.email ?? ""} />
              <Field label="NIF/NIE" name="taxId" defaultValue={formValues.taxId ?? ""} />
              <Field label="Dirección fiscal" name="billingAddress" defaultValue={formValues.billingAddress ?? ""} />
              <label className="text-sm font-medium text-ink sm:col-span-2">
                Observaciones
                <textarea name="notes" rows={3} defaultValue={formValues.notes ?? ""} maxLength={2000} className="mt-1.5 w-full rounded-md border border-rule px-3 py-2 outline-none focus:border-olive" />
              </label>
              {editing && (
                <label className="flex items-center gap-2 text-sm text-ink sm:col-span-2">
                  <input type="checkbox" name="active" defaultChecked={editing.active} />
                  Cliente activo
                </label>
              )}
              {error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
              <div className="flex justify-end gap-2 border-t border-rule/50 pt-4 sm:col-span-2">
                {editing && !editing.isGeneric && (
                  <DeleteRecordButton kind="clients" id={editing.id} name={`${editing.firstName} ${editing.lastName ?? ""}`.trim()} active={editing.active} disabled={saving} onBusyChange={setSaving} onComplete={async () => {
                    setEditorOpen(false);
                    setEditing(null);
                    await loadClients();
                  }} />
                )}
                <button type="button" disabled={saving} onClick={() => setEditorOpen(false)} className="min-h-11 rounded-full border border-rule px-5 text-sm font-medium hover:bg-paper-2 disabled:opacity-50">Cancelar</button>
                <button type="submit" disabled={saving} className="min-h-11 rounded-full bg-olive px-5 text-sm font-semibold text-accent-ink shadow-sm hover:bg-olive/90 disabled:opacity-60">
                  {saving ? "Guardando…" : "Guardar cliente"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </AppShell>
  );
}

function Field({
  label,
  name,
  defaultValue,
  type = "text",
  required = false,
}: {
  label: string;
  name: string;
  defaultValue: string;
  type?: string;
  required?: boolean;
}) {
  return (
    <label className="text-sm font-medium text-ink">
      {label}
      <input
        name={name}
        type={type}
        defaultValue={defaultValue}
        required={required}
        maxLength={name === "billingAddress" ? 1000 : 254}
        className="mt-1.5 min-h-11 w-full rounded-md border border-olive/20 px-3 outline-none focus:border-olive"
      />
    </label>
  );
}
