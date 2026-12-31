"use client";

import { useState } from "react";
import { useToast } from "@/components/toast-provider";

export function DeleteRecordButton({ kind, id, name, active, disabled, onBusyChange, onComplete }: {
  kind: "clients" | "products" | "services";
  id: string;
  name: string;
  active: boolean;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onComplete: () => void | Promise<void>;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    if (!window.confirm(`¿Eliminar definitivamente «${name}»? Esta acción no se puede deshacer.`)) return;
    setBusy(true);
    onBusyChange(true);
    setError("");
    try {
      const response = await fetch(`/api/records/${kind}/${id}`, { method: "DELETE" });
      const result = await response.json();
      if (response.status === 409 && result.code === "HAS_REFERENCES") {
        if (!active) {
          setError("Hay datos relacionados. El registro ya está desactivado y se conserva su historial.");
          return;
        }
        if (!window.confirm("Hay datos relacionados, por lo que no se puede eliminar definitivamente. ¿Desactivarlo y conservar el historial?")) return;
        const deactivate = await fetch(`/api/${kind}/${id}`, { method: "DELETE" });
        const deactivated = await deactivate.json();
        if (!deactivate.ok) throw new Error(deactivated.error ?? "No se pudo desactivar el registro.");
        toast.success("Registro desactivado. Se conserva el historial.");
      } else {
        if (!response.ok) throw new Error(result.error ?? "No se pudo eliminar el registro.");
        toast.success("Registro eliminado definitivamente.");
      }
      await onComplete();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "No se pudo eliminar el registro.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  return (
    <div className="mr-auto">
      <button type="button" disabled={busy || disabled} onClick={() => void remove()} className="min-h-11 rounded-full px-4 text-sm font-semibold text-red-700 hover:bg-error-container disabled:opacity-50">
        {busy ? "Procesando…" : "Eliminar"}
      </button>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
