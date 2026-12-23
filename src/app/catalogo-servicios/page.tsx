"use client";

import { AppShell } from "@/components/app-shell";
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
  const [services, setServices] = useState<ServiceRecord[]>([]);
  const [rates, setRates] = useState<TaxRate[]>([]);
  const [editing, setEditing] = useState<ServiceRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [bundles, setBundles] = useState<BundleRecord[]>([]);
  const [bundleName, setBundleName] = useState("");
  const [bundleServiceIds, setBundleServiceIds] = useState<string[]>([]);

  const load = useCallback(async () => {
    setError("");
    try {
      const [serviceResponse, rateResponse, bundleResponse] = await Promise.all([
        fetch("/api/services"),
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
  }, []);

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
      active: true,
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
      setNotice(editing ? "Servicio actualizado." : "Servicio creado.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo guardar el servicio.");
    } finally {
      setBusy(false);
    }
  }

  async function deactivate(service: ServiceRecord) {
    if (!window.confirm(`¿Desactivar «${service.name}»? El historial no se borrará.`)) return;
    const response = await fetch(`/api/services/${service.id}`, { method: "DELETE" });
    const result = await response.json();
    if (!response.ok) {
      setError(result.error ?? "No se pudo desactivar el servicio.");
      return;
    }
    setNotice("Servicio desactivado.");
    await load();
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
      setNotice("Combinación creada.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo crear la combinación.");
    } finally {
      setBusy(false);
    }
  }

  const isAdmin = session?.user?.role === "ADMINISTRADOR";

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
        {notice && <p role="status" className="mt-4 text-sm text-olive">{notice}</p>}
        {!rates.length && !error && (
          <p className="mt-5 rounded-md border border-sand bg-paper-2 p-4 text-sm text-ink/70">
            Configura primero los tipos impositivos en Configuración para poder crear servicios.
          </p>
        )}
        <div className="mt-5 overflow-hidden rounded-lg border border-olive/10 bg-paper-2">
          {services.length === 0 ? (
            <p className="px-5 py-9 text-center text-sm text-ink/60">Aún no hay servicios en el catálogo.</p>
          ) : (
            <ul className="divide-y divide-olive/10">
              {services.map((service) => (
                <li key={service.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div>
                    <p className="font-medium text-ink">{service.name}{service.favorite ? " (Favorito)" : ""}</p>
                    <p className="mt-1 text-sm text-ink/60">
                      {service.durationMinutes ? `${service.durationMinutes} min; ` : ""}
                      IVA {service.taxPercentage ?? "—"}%; {service.description || "Sin descripción"}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <strong className="text-olive">{service.price} €</strong>
                    {isAdmin && (
                      <>
                        <button type="button" onClick={() => { setEditing(service); setFormOpen(true); setError(""); }} className="min-h-10 rounded border border-olive/20 px-3 text-sm text-olive">Editar</button>
                        <button type="button" onClick={() => void deactivate(service)} className="min-h-10 rounded px-2 text-sm text-red-700">Desactivar</button>
                      </>
                    )}
                  </div>

                  {isAdmin && (
                    <section className="mt-5 rounded-lg border border-olive/10 bg-paper-2 p-5">
                      <h2 className="font-semibold text-ink">Combinaciones de servicios</h2>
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
                          {services.map((service) => (
                            <option key={service.id} value={service.id}>{service.name}</option>
                          ))}
                        </select>
                        <button type="button" disabled={busy} onClick={() => void createBundle()} className="min-h-11 rounded bg-olive px-4 text-sm font-semibold text-accent-ink">Crear combinación</button>
                      </div>
                    </section>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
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
