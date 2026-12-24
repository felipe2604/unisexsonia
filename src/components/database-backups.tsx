"use client";

import { useState } from "react";
import { useToast } from "@/components/toast-provider";

const MAX_BYTES = 20 * 1024 * 1024;

export function DatabaseBackups() {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);

  async function run(action: "export" | "import") {
    if (!acknowledged || (action === "import" && !file)) return;
    if (action === "import" && !window.confirm("Importar solo desde una copia de confianza. Se añadirán registros y usuarios con sus permisos y contraseñas. Los conflictos cancelan toda la importación. ¿Continuar?")) return;
    setBusy(true);
    try {
      if (action === "import" && file!.size > MAX_BYTES) throw new Error("El archivo supera el límite de 20 MiB.");
      const response = await fetch(`/api/backups/${action}`, {
        method: "POST",
        headers: action === "import" ? { "Content-Type": "application/json" } : undefined,
        body: action === "import" ? file : undefined,
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error ?? `No se pudo completar la operación (${response.status}).`);
      }
      if (action === "export") {
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement("a");
        link.href = url;
        link.download = `unisexsonia-${new Date().toISOString().replaceAll(/[:.]/g, "-")}.json`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        toast.success("Copia descargada. Guárdala en un lugar protegido.");
      } else {
        const result = await response.json();
        toast.success(`Importación completada: ${result.inserted} registros añadidos; ${result.skipped} registros idénticos omitidos. Recarga la página para ver los datos.`);
      }
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "No se pudo completar la operación.");
    } finally { setBusy(false); }
  }

  return (
    <section className="mt-5 rounded-lg border border-olive/10 bg-paper-2 p-5">
      <h2 className="font-semibold text-ink">Copias de seguridad</h2>
      <p className="mt-2 text-sm text-amber-900">Los archivos contienen datos sensibles de clientes y negocio, usuarios y hashes de contraseñas. No están cifrados. No los compartas y conserva las copias con acceso restringido.</p>
      <p className="mt-2 text-sm text-muted">La importación solo añade registros y omite identificadores con datos idénticos. No elimina ni sobrescribe datos; cualquier conflicto cancela todo. Requiere el mismo esquema y migraciones. No incluye Neon Auth. Límite: 20 MiB y 100.000 registros.</p>
      <label className="mt-4 flex items-start gap-2 text-sm">
        <input type="checkbox" checked={acknowledged} disabled={busy} onChange={(event) => setAcknowledged(event.target.checked)} />
        Entiendo la sensibilidad de las copias e importaré únicamente archivos de confianza.
      </label>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || !acknowledged} onClick={() => void run("export")} className="min-h-11 rounded bg-olive px-4 text-sm font-semibold text-accent-ink disabled:opacity-50">Descargar copia</button>
        <label className="text-sm">Archivo JSON
          <input type="file" accept=".json,application/json" disabled={busy} onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="ml-2 max-w-full" />
        </label>
        <button type="button" disabled={busy || !acknowledged || !file} onClick={() => void run("import")} className="min-h-11 rounded border border-olive/30 px-4 text-sm font-semibold disabled:opacity-50">Importar y combinar</button>
      </div>
      {busy && <p role="status" className="mt-3 text-sm">Procesando copia…</p>}
    </section>
  );
}
