"use client";

import { AppShell } from "@/components/app-shell";
import { useToast } from "@/components/toast-provider";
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
type BundleRecord = {
  id: string;
  name: string;
  active: boolean;
  lines: Array<{ serviceId: string; serviceName: string; quantity: number }>;
};

export default function ServicesPage() {
  const { data: session } = useSession();
  const toast = useToast();
  const isAdmin = session?.user?.role === "ADMINISTRADOR";
  const [services, setServices] = useState<ServiceRecord[]>([]);
  const [rates, setRates] = useState<TaxRate[]>([]);
  const [editing, setEditing] = useState<ServiceRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [bundles, setBundles] = useState<BundleRecord[]>([]);
  const [bundleName, setBundleName] = useState("");
  const [bundleServiceIds, setBundleServiceIds] = useState<string[]>([]);
  const [togglingServiceId, setTogglingServiceId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const [serviceResponse, rateResponse, bundleResponse] = await Promise.all([
        fetch(isAdmin ? "/api/services?includeInactive=1" : "/api/services"),
        fetch("/api/tax-rates"),
        fetch("/api/bundles"),
      ]);
      const [serviceResult, rateResult, bundleResult] = await Promise.all([
        serviceResponse.json(),
        rateResponse.json(),
        bundleResponse.json(),
      ]);
      if (!serviceResponse.ok) throw new Error(serviceResult.error);
      if (!rateResponse.ok) throw new Error(rateResult.error);
      setServices(serviceResult.services);
      setRates(rateResult.taxRates);
      if (bundleResponse.ok) setBundles(bundleResult.bundles);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo cargar el catálogo.");
    }
  }, [isAdmin]);

  useEffect(() => { void load(); }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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

  async function createBundle() {
    if (!bundleName.trim() || bundleServiceIds.length === 0) {
      setError("Introduce un nombre y añade al menos un servicio.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/bundles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: bundleName, serviceIds: bundleServiceIds }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo crear la combinación.");
      setBundleName("");
      setBundleServiceIds([]);
      toast.success("Combinación creada.");
      await load();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "No se pudo crear la combinación.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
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
            <button type="button" onClick={() => { setEditing(null); setFormOpen(true); setError(""); }} className="min-h-11 rounded-md bg-olive px-4 font-semibold text-accent-ink">
              Añadir servicio
            </button>
          )}
        </div>
        {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
        {!rates.length && !error && (
          <p className="mt-5 rounded-md border border-sand bg-paper-2 p-4 text-sm text-ink/70">
            Configura primero los tipos impositivos en Configuración para poder crear servicios.
          </p>
        )}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {services.length === 0 ? (
            <p className="rounded-lg border border-olive/10 bg-paper-2 p-8 text-sm text-ink/60 sm:col-span-2 lg:col-span-3">Aún no hay servicios en el catálogo.</p>
          ) : (
            services.map((service) => (
              <article key={service.id} className={`rounded-lg border border-olive/10 bg-paper-2 p-5 ${service.active ? "" : "opacity-65"}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-ink">{service.name}{service.favorite ? " (Favorito)" : ""}</p>
                    <p className="mt-1 text-sm text-ink/60">
                      {service.durationMinutes ? `${service.durationMinutes} min; ` : ""}
                      IVA {service.taxPercentage ?? "—"}%; {service.description || "Sin descripción"}
                    </p>
                  </div>
                  <span className={service.active ? "h-fit rounded bg-olive/10 px-2 py-1 text-xs text-olive" : "h-fit rounded bg-ink/10 px-2 py-1 text-xs text-ink/60"}>
                    {service.active ? "Activo" : "Inactivo"}
                  </span>
                </div>
                <p className="mt-4 text-lg font-semibold text-olive">{service.price} €</p>
                {isAdmin && (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <label className="flex min-h-10 items-center gap-2 rounded px-2 text-sm text-ink/70">
                      <input
                        type="checkbox"
                        checked={service.active}
                        disabled={togglingServiceId === service.id}
                        onChange={() => void toggleService(service)}
                        aria-label={`${service.active ? "Desactivar" : "Activar"} ${service.name}`}
                        className="h-4 w-4 accent-olive"
                      />
                      {service.active ? "Activo" : "Inactivo"}
                    </label>
                    <button type="button" onClick={() => { setEditing(service); setFormOpen(true); setError(""); }} className="min-h-10 rounded border border-olive/20 px-3 text-sm text-olive">Editar</button>
                  </div>
                )}
              </article>
            ))
          )}
        </div>

        {isAdmin && (
          <section className="mt-5 rounded-lg border border-olive/10 bg-paper-2 p-5">
            <h2 className="font-semibold text-ink">Combinaciones de servicios</h2>
            <p className="mt-1 text-sm text-ink/60">Permiten guardar juntos servicios que se suelen ofrecer en conjunto. Por ahora son una referencia del catálogo: no se añaden automáticamente a una operación ni tienen un precio de paquete.</p>
            <ul className="mt-3 divide-y divide-olive/10">
              {bundles.map((bundle) => (
                <li key={bundle.id} className="py-3 text-sm">
                  <strong>{bundle.name}</strong>
                  <p className="mt-1 text-ink/60">{bundle.lines.map((line) => line.serviceName).join(" + ")}</p>
                </li>
              ))}
              {bundles.length === 0 && <li className="py-3 text-sm text-ink/55">Aún no hay combinaciones.</li>}
            </ul>
            <div className="mt-4 grid gap-3 border-t border-olive/10 pt-4 md:grid-cols-[1fr_1fr_auto]">
              <input value={bundleName} onChange={(event) => setBundleName(event.target.value)} maxLength={160} placeholder="Nombre de la combinación" className="min-h-11 rounded border border-olive/20 px-3 text-sm" />
              <select
                multiple
                value={bundleServiceIds}
                onChange={(event) => setBundleServiceIds([...event.currentTarget.selectedOptions].map((option) => option.value))}
                className="min-h-11 rounded border border-olive/20 px-3 text-sm"
              >
                {services.filter((service) => service.active).map((service) => (
                  <option key={service.id} value={service.id}>{service.name}</option>
                ))}
              </select>
              <button type="button" disabled={busy} onClick={() => void createBundle()} className="min-h-11 rounded bg-olive px-4 text-sm font-semibold text-accent-ink">Crear combinación</button>
            </div>
          </section>
        )}
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/35 p-4">
          <form onSubmit={save} className="my-auto grid max-h-[92vh] w-full max-w-lg gap-4 overflow-y-auto rounded-lg bg-paper-2 p-6 shadow-xl">
            <h2 className="text-xl font-semibold text-ink">{editing ? "Editar servicio" : "Nuevo servicio"}</h2>
            <label className="text-sm">Nombre *
              <input name="name" required maxLength={160} defaultValue={editing?.name ?? ""} className="mt-1 block min-h-11 w-full rounded border border-olive/20 px-3" />
            </label>
            <label className="text-sm">Descripción
              <textarea name="description" rows={2} defaultValue={editing?.description ?? ""} className="mt-1 block w-full rounded border border-olive/20 p-3" />
            </label>
            <label className="text-sm">Precio al público (impuesto incluido) *
              <input name="price" inputMode="decimal" required pattern="[0-9]{1,8}([.,][0-9]{1,2})?" defaultValue={editing?.price ?? ""} className="mt-1 block min-h-11 w-full rounded border border-olive/20 px-3" />
            </label>
            <label className="text-sm">Tipo impositivo *
              <select name="taxRateId" required defaultValue={editing?.taxRateId ?? ""} className="mt-1 block min-h-11 w-full rounded border border-olive/20 px-3">
                <option value="" disabled>Selecciona un impuesto</option>
                {rates.map((rate) => <option key={rate.id} value={rate.id}>{rate.name} — {rate.percentage}%</option>)}
              </select>
            </label>
            <label className="text-sm">Duración estimada (minutos)
              <input name="durationMinutes" type="number" min="1" max="1440" defaultValue={editing?.durationMinutes ?? ""} className="mt-1 block min-h-11 w-full rounded border border-olive/20 px-3" />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input name="favorite" type="checkbox" defaultChecked={editing?.favorite ?? false} /> Servicio favorito
            </label>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setFormOpen(false)} className="min-h-11 rounded border border-olive/20 px-4">Cancelar</button>
              <button type="submit" disabled={busy || !rates.length} className="min-h-11 rounded bg-olive px-4 font-semibold text-accent-ink disabled:opacity-50">{busy ? "Guardando…" : "Guardar"}</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
