"use client";

import { AppShell } from "@/components/app-shell";
import { CatalogViewControls, NameSortButton } from "@/components/catalog-view-controls";
import { DeleteRecordButton } from "@/components/delete-record-button";
import { InactiveFilter } from "@/components/inactive-filter";
import { useToast } from "@/components/toast-provider";
import { visibleRecords } from "@/lib/active-records";
import { sortByName, type CatalogView, type NameOrder } from "@/lib/catalog-view";
import { Star } from "lucide-react";
import { useSession } from "next-auth/react";
import { FormEvent, useCallback, useEffect, useState } from "react";

type TaxRate = { id: string; name: string; percentage: string };
type ServiceRecord = {
  id: string;
  name: string;
  description: string | null;
  price: string;
  durationMinutes: number | null;
  favorite: boolean;
  active: boolean;
  categoryId: string | null;
  taxRateId: string | null;
  taxName: string | null;
  taxPercentage: string | null;
};
export default function ServicesPage() {
  const { data: session } = useSession();
  const toast = useToast();
  const isAdmin = session?.user?.role === "ADMINISTRADOR";
  const [services, setServices] = useState<ServiceRecord[]>([]);
  const [showInactive, setShowInactive] = useState(false);
  const [view, setView] = useState<CatalogView>("cards");
  const [nameOrder, setNameOrder] = useState<NameOrder>("asc");
  const [rates, setRates] = useState<TaxRate[]>([]);
  const [editing, setEditing] = useState<ServiceRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [togglingServiceId, setTogglingServiceId] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setError("");
    try {
      const [serviceResponse, rateResponse] = await Promise.all([
        fetch(isAdmin ? "/api/services?includeInactive=1" : "/api/services", { signal }),
        fetch("/api/tax-rates", { signal }),
      ]);
      const [serviceResult, rateResult] = await Promise.all([
        serviceResponse.json(),
        rateResponse.json(),
      ]);
      if (!serviceResponse.ok) throw new Error(serviceResult.error);
      if (!rateResponse.ok) throw new Error(rateResult.error);
      if (signal?.aborted) return;
      setServices(serviceResult.services);
      setRates(rateResult.taxRates);
    } catch (reason) {
      if (signal?.aborted) return;
      setError(reason instanceof Error ? reason.message : "No se pudo cargar el catálogo.");
    }
  }, [isAdmin]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const displayedServices = visibleRecords(services, isAdmin && showInactive);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    const payload = {
      name: data.get("name"),
      description: data.get("description"),
      categoryId: "",
      taxRateId: data.get("taxRateId"),
      price: data.get("price"),
      durationMinutes: data.get("durationMinutes") ? Number(data.get("durationMinutes")) : undefined,
      favorite: data.get("favorite") === "on",
      active: editing?.active ?? true,
    };
    try {
      const response = await fetch(editing ? `/api/services/${editing.id}` : "/api/services", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo guardar el servicio.");
      setFormOpen(false);
      setEditing(null);
      toast.success(editing ? "Servicio actualizado." : "Servicio creado.");
      await load();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "No se pudo guardar el servicio.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleService(service: ServiceRecord) {
    setError("");
    setTogglingServiceId(service.id);
    try {
      const response = await fetch(`/api/services/${service.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: service.name,
          description: service.description ?? "",
          categoryId: service.categoryId ?? "",
          taxRateId: service.taxRateId,
          price: service.price,
          durationMinutes: service.durationMinutes ?? undefined,
          favorite: service.favorite,
          active: !service.active,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo cambiar el estado del servicio.");
      const message = service.active ? "Servicio desactivado." : "Servicio activado.";
      toast.success(message);
      await load();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "No se pudo cambiar el estado del servicio.";
      setError(message);
      toast.error(message);
    } finally {
      setTogglingServiceId(null);
    }
  }

  function serviceActions(service: ServiceRecord) {
    if (!isAdmin) return null;
    return (
      <div className="flex items-center gap-2">
        <label className="flex min-h-9 items-center gap-1.5 text-xs text-muted">
          <input type="checkbox" checked={service.active} disabled={togglingServiceId === service.id}
            onChange={() => void toggleService(service)}
            aria-label={`${service.active ? "Desactivar" : "Activar"} ${service.name}`} className="h-4 w-4 accent-olive" />
          {service.active ? "Activo" : "Inactivo"}
        </label>
        <button type="button" onClick={() => { setEditing(service); setFormOpen(true); setError(""); }} className="min-h-9 rounded-full border border-rule/80 px-3 text-xs font-semibold text-olive hover:bg-paper-2">Editar</button>
      </div>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-[1100px] px-4 py-6 lg:px-8 lg:py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-ink">Servicios</h1>
            <p className="mt-1 text-sm text-muted">Catálogo configurable</p>
          </div>
          {isAdmin && (
            <button type="button" onClick={() => { setEditing(null); setFormOpen(true); setError(""); }} className="min-h-11 rounded-full bg-olive px-5 text-sm font-semibold text-accent-ink shadow-sm transition-colors hover:bg-olive/90">
              Añadir servicio
            </button>
          )}
        </div>
        {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
        {!rates.length && !error && (
          <p className="mt-5 rounded-xl border border-sand/60 bg-warning-container/60 p-4 text-sm text-on-warning-container">
            Configura primero los tipos impositivos en Configuración para poder crear servicios.
          </p>
        )}
        <CatalogViewControls view={view} onChange={setView} />
        {view === "list" && displayedServices.length > 0 ? (
          <div className="mt-5 overflow-x-auto rounded-xl border border-rule/70 bg-surface shadow-sm">
            <table className="w-full min-w-[650px] text-left text-sm">
              <thead className="border-b border-rule/50 bg-paper-2/60 text-xs text-muted">
                <tr>
                  <th scope="col" aria-sort={nameOrder === "asc" ? "ascending" : "descending"} className="px-5">
                    <NameSortButton order={nameOrder} onChange={setNameOrder} />
                  </th>
                  <th scope="col" className="px-4 py-3">Duración</th>
                  <th scope="col" className="px-4 py-3">Precio</th>
                  <th scope="col" className="px-4 py-3">Estado</th>
                  {isAdmin && <th scope="col" className="px-4 py-3">Acciones</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-rule/40">
                {sortByName(displayedServices, nameOrder).map((service) => (
                  <tr key={service.id} className={service.active ? "" : "opacity-65"}>
                    <td className="px-5 py-4">
                      <span className="flex items-center gap-2 font-semibold text-ink">
                        {service.name}
                        {service.favorite && <Star className="h-4 w-4 shrink-0 fill-sand/30 text-sand" aria-label="Favorito" />}
                      </span>
                      {service.description && <span className="block text-xs text-muted">{service.description}</span>}
                    </td>
                    <td className="px-4 py-4">{service.durationMinutes ? `${service.durationMinutes} min` : "—"}</td>
                    <td className="px-4 py-4 tabular-nums">{service.price} €<span className="block text-xs text-muted">IVA {service.taxPercentage ?? "—"}%</span></td>
                    <td className="px-4 py-4">{service.active ? "Activo" : "Inactivo"}</td>
                    {isAdmin && <td className="px-4 py-4">{serviceActions(service)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {displayedServices.length === 0 ? (
            <p className="rounded-xl border border-rule/70 bg-surface p-8 text-center text-sm text-muted shadow-sm sm:col-span-2 lg:col-span-3">{showInactive && isAdmin ? "No hay servicios en el catálogo." : "No hay servicios activos en el catálogo."}</p>
          ) : (
            displayedServices.map((service) => (
              <article key={service.id} className={`flex flex-col justify-between rounded-xl border border-rule/70 bg-surface p-5 shadow-sm transition-shadow hover:shadow-md ${service.active ? "" : "opacity-65"}`}>
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 font-semibold text-ink">
                        <span className="truncate">{service.name}</span>
                        {service.favorite && <Star className="h-4 w-4 shrink-0 fill-sand/30 text-sand" aria-label="Favorito" />}
                      </p>
                      <p className="mt-1 text-sm text-muted">
                        {service.durationMinutes ? `${service.durationMinutes} min · ` : ""}
                        IVA {service.taxPercentage ?? "—"}%
                      </p>
                    </div>
                    <span className={service.active ? "h-fit shrink-0 rounded-full bg-success-container px-2.5 py-0.5 text-xs font-semibold text-success" : "h-fit shrink-0 rounded-full bg-paper-3 px-2.5 py-0.5 text-xs font-semibold text-muted"}>
                      {service.active ? "Activo" : "Inactivo"}
                    </span>
                  </div>
                  {service.description && <p className="mt-2 line-clamp-2 text-xs text-muted">{service.description}</p>}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-rule/40 pt-3">
                  <p className="text-lg font-semibold tabular-nums text-olive">{service.price} €</p>
                  {serviceActions(service)}
                </div>
              </article>
            ))
          )}
        </div>
        )}
        {isAdmin && <InactiveFilter checked={showInactive} onChange={setShowInactive} />}
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink/30 p-4 backdrop-blur-[2px]">
          <form onSubmit={save} className="my-auto grid max-h-[92vh] w-full max-w-lg gap-4 overflow-y-auto rounded-xl border border-rule bg-surface p-6 shadow-xl">
            <h2 className="text-xl font-semibold text-ink">{editing ? "Editar servicio" : "Nuevo servicio"}</h2>
            <label className="text-sm font-medium text-ink">Nombre *
              <input name="name" required maxLength={160} defaultValue={editing?.name ?? ""} className="mt-1.5 block min-h-11 w-full rounded-md border border-rule px-3" />
            </label>
            <label className="text-sm font-medium text-ink">Descripción
              <textarea name="description" rows={2} defaultValue={editing?.description ?? ""} className="mt-1.5 block w-full rounded-md border border-rule p-3" />
            </label>
            <label className="text-sm font-medium text-ink">Precio al público (impuesto incluido) *
              <input name="price" inputMode="decimal" required pattern="[0-9]{1,8}([.,][0-9]{1,2})?" defaultValue={editing?.price ?? ""} className="mt-1.5 block min-h-11 w-full rounded-md border border-rule px-3 tabular-nums" />
            </label>
            <label className="text-sm font-medium text-ink">Tipo impositivo *
              <select name="taxRateId" required defaultValue={editing?.taxRateId ?? ""} className="mt-1.5 block min-h-11 w-full rounded-md border border-rule px-3">
                <option value="" disabled>Selecciona un impuesto</option>
                {rates.map((rate) => <option key={rate.id} value={rate.id}>{rate.name} — {rate.percentage}%</option>)}
              </select>
            </label>
            <label className="text-sm font-medium text-ink">Duración estimada (minutos)
              <input name="durationMinutes" type="number" min="1" max="1440" defaultValue={editing?.durationMinutes ?? ""} className="mt-1.5 block min-h-11 w-full rounded-md border border-rule px-3 tabular-nums" />
            </label>
            <label className="flex items-center gap-2 text-sm text-ink">
              <input name="favorite" type="checkbox" defaultChecked={editing?.favorite ?? false} className="accent-olive" /> Servicio favorito
            </label>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2 border-t border-rule/50 pt-3">
              {editing && <DeleteRecordButton kind="services" id={editing.id} name={editing.name} active={editing.active} disabled={busy} onBusyChange={setBusy} onComplete={async () => {
                setFormOpen(false);
                setEditing(null);
                await load();
              }} />}
              <button type="button" disabled={busy} onClick={() => setFormOpen(false)} className="min-h-11 rounded-full border border-rule px-5 text-sm font-medium hover:bg-paper-2 disabled:opacity-50">Cancelar</button>
              <button type="submit" disabled={busy || !rates.length} className="min-h-11 rounded-full bg-olive px-5 text-sm font-semibold text-accent-ink shadow-sm hover:bg-olive/90 disabled:opacity-50">{busy ? "Guardando…" : "Guardar"}</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
