"use client";

import { AppShell } from "@/components/app-shell";
import { DatabaseBackups } from "@/components/database-backups";
import { useToast } from "@/components/toast-provider";
import { useSession } from "next-auth/react";
import { FormEvent, useCallback, useEffect, useState } from "react";

type Settings = {
  commercialName: string;
  legalName: string | null;
  taxId: string | null;
  address: string | null;
  postalCode: string | null;
  locality: string | null;
  province: string | null;
  phone: string | null;
  email: string | null;
};
type TaxRate = { id: string; name: string; percentage: string };
type AppUser = { id: string; name: string; email: string; role: "ADMINISTRADOR" | "EMPLEADO"; active: boolean };
const blankSettings: Settings = {
  commercialName: "Peluquería Unisex Sonia",
  legalName: "",
  taxId: "",
  address: "",
  postalCode: "",
  locality: "",
  province: "",
  phone: "",
  email: "",
};

export default function SettingsPage() {
  const { data: session } = useSession();
  const toast = useToast();
  const [settings, setSettings] = useState<Settings>(blankSettings);
  const [rates, setRates] = useState<TaxRate[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [users, setUsers] = useState<AppUser[]>([]);

  const load = useCallback(async () => {
    try {
      const [settingsResponse, ratesResponse, usersResponse] = await Promise.all([
        fetch("/api/settings"),
        fetch("/api/tax-rates"),
        fetch("/api/users"),
      ]);
      const [settingsResult, ratesResult, usersResult] = await Promise.all([
        settingsResponse.json(),
        ratesResponse.json(),
        usersResponse.json(),
      ]);
      if (!settingsResponse.ok) throw new Error(settingsResult.error);
      if (!ratesResponse.ok) throw new Error(ratesResult.error);
      if (usersResponse.ok) setUsers(usersResult.users ?? []);
      if (settingsResult.settings) setSettings(settingsResult.settings);
      setRates(ratesResult.taxRates);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo cargar la configuración.");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo guardar la configuración.");
      setSettings(result.settings);
      toast.success("Datos de la peluquería guardados.");
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "No se pudo guardar la configuración.");
    } finally {
      setBusy(false);
    }
  }

  async function addTaxRate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/tax-rates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: formData.get("name"), percentage: formData.get("percentage") }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo crear el impuesto.");
      form.reset();
      toast.success("Tipo impositivo creado.");
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "No se pudo crear el impuesto.");
    } finally {
      setBusy(false);
    }
  }

  async function deactivateRate(rate: TaxRate) {
    if (!window.confirm(`¿Desactivar el impuesto «${rate.name}»? No afectará a operaciones ya registradas.`)) return;
    try {
      const response = await fetch(`/api/tax-rates/${rate.id}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo desactivar.");
      toast.success("Tipo impositivo desactivado.");
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "No se pudo desactivar el impuesto.");
    }
  }

  async function addUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.get("name"),
          email: formData.get("email"),
          password: formData.get("password"),
          role: formData.get("role"),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo crear el usuario.");
      form.reset();
      toast.success(`Usuario ${result.user.name} creado.`);
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "No se pudo crear el usuario.");
    } finally {
      setBusy(false);
    }
  }

  async function updateUser(id: string, patch: { active?: boolean; role?: "ADMINISTRADOR" | "EMPLEADO"; password?: string }) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/users/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo actualizar el usuario.");
      toast.success("Usuario actualizado.");
      await load();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "No se pudo actualizar el usuario.");
    } finally {
      setBusy(false);
    }
  }

  const isAdmin = session?.user?.role === "ADMINISTRADOR";

  return (
    <AppShell>
      <div className="mx-auto max-w-[950px] px-4 py-6 lg:px-8 lg:py-8">
        <h1 className="text-2xl font-semibold text-ink">Configuración</h1>
        <p className="mt-1 text-sm text-muted">Datos y preferencias de la peluquería</p>
        {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}

        <form onSubmit={saveSettings} className="mt-6 grid gap-4 rounded-lg border border-olive/10 bg-paper-2 p-5 sm:grid-cols-2">
          <h2 className="font-semibold text-ink sm:col-span-2">Datos del establecimiento</h2>
          <SettingsField label="Nombre comercial *" name="commercialName" value={settings.commercialName} onChange={(value) => setSettings({ ...settings, commercialName: value })} required />
          <SettingsField label="Razón social" name="legalName" value={settings.legalName ?? ""} onChange={(value) => setSettings({ ...settings, legalName: value })} />
          <SettingsField label="NIF" name="taxId" value={settings.taxId ?? ""} onChange={(value) => setSettings({ ...settings, taxId: value })} />
          <SettingsField label="Dirección" name="address" value={settings.address ?? ""} onChange={(value) => setSettings({ ...settings, address: value })} />
          <SettingsField label="Código postal" name="postalCode" value={settings.postalCode ?? ""} onChange={(value) => setSettings({ ...settings, postalCode: value })} />
          <SettingsField label="Localidad" name="locality" value={settings.locality ?? ""} onChange={(value) => setSettings({ ...settings, locality: value })} />
          <SettingsField label="Provincia" name="province" value={settings.province ?? ""} onChange={(value) => setSettings({ ...settings, province: value })} />
          <SettingsField label="Teléfono" name="phone" value={settings.phone ?? ""} onChange={(value) => setSettings({ ...settings, phone: value })} />
          <SettingsField label="Correo electrónico" name="email" type="email" value={settings.email ?? ""} onChange={(value) => setSettings({ ...settings, email: value })} />
          {isAdmin && <div className="flex justify-end sm:col-span-2"><button type="submit" disabled={busy} className="min-h-11 rounded bg-olive px-4 font-semibold text-accent-ink">Guardar datos</button></div>}
        </form>

        {isAdmin && (
          <section className="mt-5 rounded-lg border border-olive/10 bg-paper-2 p-5">
            <h2 className="font-semibold text-ink">Usuarios de la aplicación</h2>
            <ul className="mt-4 divide-y divide-olive/10">
              {users.map((user) => (
                <li key={user.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <span>
                    <strong>{user.name}</strong>, {user.email}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={user.role}
                      onChange={(event) => void updateUser(user.id, { role: event.target.value as "ADMINISTRADOR" | "EMPLEADO" })}
                      disabled={busy}
                      className="min-h-9 rounded border border-olive/20 px-2 text-xs"
                    >
                      <option value="EMPLEADO">Empleado</option>
                      <option value="ADMINISTRADOR">Administrador</option>
                    </select>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void updateUser(user.id, { active: !user.active })}
                      className={`min-h-9 rounded px-3 text-xs font-semibold ${user.active ? "text-red-700" : "text-olive"}`}
                    >
                      {user.active ? "Desactivar" : "Activar"}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const password = window.prompt("Nueva contraseña (12-72 caracteres)");
                        if (password) void updateUser(user.id, { password });
                      }}
                      className="min-h-9 rounded border border-olive/20 px-3 text-xs text-olive"
                    >
                      Restablecer contraseña
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <form onSubmit={addUser} className="mt-4 grid gap-3 border-t border-olive/10 pt-4 sm:grid-cols-2">
              <input name="name" required maxLength={160} placeholder="Nombre" className="min-h-11 rounded border border-olive/20 px-3 text-sm" />
              <input name="email" required type="email" maxLength={254} placeholder="Correo electrónico" className="min-h-11 rounded border border-olive/20 px-3 text-sm" />
              <input name="password" required type="password" minLength={12} maxLength={72} placeholder="Contraseña temporal" className="min-h-11 rounded border border-olive/20 px-3 text-sm" />
              <select name="role" required defaultValue="EMPLEADO" className="min-h-11 rounded border border-olive/20 px-3 text-sm">
                <option value="EMPLEADO">Empleado</option>
                <option value="ADMINISTRADOR">Administrador</option>
              </select>
              <button type="submit" disabled={busy} className="min-h-11 rounded bg-olive px-4 text-sm font-semibold text-accent-ink sm:col-span-2">Crear usuario</button>
            </form>
          </section>
        )}

        <section className="mt-5 rounded-lg border border-olive/10 bg-paper-2 p-5">
          <h2 className="font-semibold text-ink">Tipos impositivos</h2>
          <p className="mt-1 text-sm text-ink/60">Configura los tipos aplicables con asesoramiento fiscal. Los precios de catálogo se introducen con impuestos incluidos.</p>
          <ul className="mt-4 divide-y divide-olive/10">
            {rates.map((rate) => (
              <li key={rate.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span>{rate.name} — {rate.percentage}%</span>
                {isAdmin && <button type="button" onClick={() => void deactivateRate(rate)} className="min-h-9 rounded px-2 text-red-700">Desactivar</button>}
              </li>
            ))}
            {rates.length === 0 && <li className="py-4 text-sm text-ink/55">Aún no hay tipos impositivos configurados.</li>}
          </ul>
          {isAdmin && (
            <form onSubmit={addTaxRate} className="mt-4 grid gap-3 border-t border-olive/10 pt-4 sm:grid-cols-[1fr_180px_auto]">
              <input name="name" required maxLength={80} placeholder="Nombre (p. ej. IVA general)" className="min-h-11 rounded border border-olive/20 px-3 text-sm" />
              <input name="percentage" required inputMode="decimal" placeholder="Porcentaje" className="min-h-11 rounded border border-olive/20 px-3 text-sm" />
              <button type="submit" disabled={busy} className="min-h-11 rounded bg-olive px-4 text-sm font-semibold text-accent-ink">Añadir impuesto</button>
            </form>
          )}
        </section>

        {isAdmin && <DatabaseBackups />}

        <aside className="mt-5 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          El módulo de facturación fiscal, la validación de VERI*FACTU y la emisión de documentos están pendientes. No uses esta aplicación como sistema fiscal definitivo.
        </aside>
      </div>
    </AppShell>
  );
}

function SettingsField(props: { label: string; name: string; value: string; type?: string; required?: boolean; onChange: (value: string) => void }) {
  return (
    <label className="text-sm text-ink">{props.label}
      <input name={props.name} type={props.type ?? "text"} value={props.value} onChange={(event) => props.onChange(event.target.value)} required={props.required} maxLength={2000} className="mt-1 block min-h-11 w-full rounded border border-olive/20 px-3" />
    </label>
  );
}
