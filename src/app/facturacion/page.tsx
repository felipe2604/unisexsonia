import { AppShell } from "@/components/app-shell";
import { ShieldAlert } from "lucide-react";

export default function InvoicingPage() {
  return (
    <AppShell>
      <div className="mx-auto max-w-[900px] px-4 py-8 lg:px-8">
        <p className="text-sm text-olive/65">Documentos de venta</p>
        <h1 className="mt-1 text-3xl font-semibold text-ink">Facturación</h1>
        <section className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-5 text-amber-950">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="font-semibold">Emisión fiscal deshabilitada</h2>
              <p className="mt-2 text-sm leading-6">
                Esta versión no emite facturas completas, simplificadas, rectificativas, PDF ni tickets fiscales.
                Los cobros registrados no sustituyen esos documentos. No se ha implementado ni validado
                VERI*FACTU; no utilices este módulo como sistema de facturación fiscal definitivo.
              </p>
              <p className="mt-2 text-sm leading-6">
                La emisión se habilitará únicamente después de implementar y validar los requisitos fiscales
                aplicables, la numeración, la trazabilidad, las rectificaciones y la conservación de registros.
              </p>
            </div>
          </div>
        </section>
        <p className="mt-5 text-sm text-ink/60">
          Los datos de operaciones y pagos se conservan para trazabilidad interna; no se pueden descargar como factura desde aquí.
        </p>
      </div>
    </AppShell>
  );
}
