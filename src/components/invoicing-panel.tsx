"use client";

import { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/toast-provider";
import { Download, Printer, ShieldAlert } from "lucide-react";

type DocumentRow = {
  id: string;
  operationId: string;
  documentType: "COMPLETA" | "SIMPLIFICADA" | "RECTIFICATIVA";
  status: string;
  number: number;
  issuedAt: string;
  totalsSnapshot: Record<string, string>;
  correctedInvoiceId: string | null;
  seriesName: string;
};

type OperationRow = { id: string; status: string; clientName: string; clientLastName: string | null };

export function InvoicingPanel() {
  const toast = useToast();
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [operations, setOperations] = useState<OperationRow[]>([]);
  const [operationId, setOperationId] = useState("");
  const [documentType, setDocumentType] = useState<"COMPLETA" | "SIMPLIFICADA" | "RECTIFICATIVA">("COMPLETA");
  const [correctedInvoiceId, setCorrectedInvoiceId] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const [documentResponse, operationResponse] = await Promise.all([
      fetch("/api/documents"),
      fetch("/api/operations"),
    ]);
    if (documentResponse.ok) setDocuments((await documentResponse.json()).documents ?? []);
    if (operationResponse.ok) setOperations((await operationResponse.json()).operations ?? []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function createDocument() {
    setNotice("");
    const response = await fetch("/api/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        operationId,
        documentType,
        correctedInvoiceId: documentType === "RECTIFICATIVA" ? correctedInvoiceId : undefined,
      }),
    });
    const body = await response.json();
    if (!response.ok) {
      setNotice(body.error ?? "No se pudo crear el documento.");
      return;
    }
    toast.success("Documento interno creado. No tiene validez fiscal.");
    await load();
  }

  const statusLabel = (status: string) =>
    status === "COBRADA" ? "Cobrada" : status === "PENDIENTE_COBRO" ? "Pendiente de cobro" : status;

  return (
    <div className="mt-6">
      <section className="rounded-xl border border-warning/30 bg-warning-container p-5 text-on-warning-container shadow-sm">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
          <div>
            <h2 className="font-semibold">Emisión fiscal real pendiente de validación</h2>
            <p className="mt-1.5 text-sm leading-6">
              Esta pantalla genera documentos internos numerados con PDF y ticket imprimible.
              Los documentos están marcados como NO FISCAL y no acreditan cumplimiento VERI*FACTU.
            </p>
          </div>
        </div>
      </section>

      <section className="mt-6 rounded-xl border border-rule/70 bg-surface p-5 shadow-sm">
        <h2 className="font-semibold text-ink">Crear documento de prueba</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="text-sm font-medium text-ink">
            Operación
            <select className="mt-1.5 min-h-11 w-full rounded-md border border-rule px-3" value={operationId} onChange={(event) => setOperationId(event.target.value)}>
              <option value="">Selecciona una operación</option>
              {operations.filter((operation) => operation.status === "COBRADA" || operation.status === "PENDIENTE_COBRO").map((operation) => (
                <option key={operation.id} value={operation.id}>{[operation.clientName, operation.clientLastName].filter(Boolean).join(" ")} — {statusLabel(operation.status)}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-ink">
            Tipo
            <select className="mt-1.5 min-h-11 w-full rounded-md border border-rule px-3" value={documentType} onChange={(event) => setDocumentType(event.target.value as typeof documentType)}>
              <option value="COMPLETA">Factura completa</option>
              <option value="SIMPLIFICADA">Factura simplificada</option>
              <option value="RECTIFICATIVA">Factura rectificativa</option>
            </select>
          </label>
          {documentType === "RECTIFICATIVA" && (
            <label className="text-sm font-medium text-ink md:col-span-2">
              Documento corregido
              <select className="mt-1.5 min-h-11 w-full rounded-md border border-rule px-3" value={correctedInvoiceId} onChange={(event) => setCorrectedInvoiceId(event.target.value)}>
                <option value="">Selecciona una factura</option>
                {documents.filter((document) => document.documentType !== "RECTIFICATIVA").map((document) => (
                  <option key={document.id} value={document.id}>{document.seriesName}-{String(document.number).padStart(5, "0")}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        <button type="button" className="mt-4 min-h-11 rounded-full bg-olive px-5 text-sm font-semibold text-accent-ink shadow-sm transition-colors hover:bg-olive/90" onClick={() => void createDocument()}>
          Crear documento interno
        </button>
        {notice && <p className="mt-3 text-sm font-medium text-olive">{notice}</p>}
      </section>

      <section className="mt-6 overflow-x-auto rounded-xl border border-rule/70 bg-surface shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-rule/50 bg-paper-2/60 text-xs font-semibold text-muted">
            <tr><th className="px-4 py-3">Documento</th><th className="px-4 py-3">Tipo</th><th className="px-4 py-3 text-right">Total</th><th className="px-4 py-3">Acciones</th></tr>
          </thead>
          <tbody className="divide-y divide-rule/40">
            {documents.map((document) => (
              <tr key={document.id} className="transition-colors hover:bg-paper-2/40">
                <td className="px-4 py-3.5 font-medium tabular-nums text-ink">{document.seriesName}-{String(document.number).padStart(5, "0")}</td>
                <td className="px-4 py-3.5">
                  <span className="rounded-full bg-paper-3 px-2.5 py-0.5 text-xs font-semibold text-ink">
                    {document.documentType === "COMPLETA" ? "Completa" : document.documentType === "SIMPLIFICADA" ? "Simplificada" : "Rectificativa"}
                  </span>
                </td>
                <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-olive">{String(document.totalsSnapshot.total ?? "")}</td>
                <td className="px-4 py-3.5">
                  <div className="flex flex-wrap gap-2">
                    <a className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-rule/80 px-3 text-xs font-semibold text-olive transition-colors hover:bg-paper-2" href={`/api/documents/${document.id}/pdf`} target="_blank" rel="noreferrer"><Download className="h-3.5 w-3.5" aria-hidden="true" />PDF</a>
                    <a className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-rule/80 px-3 text-xs font-semibold text-olive transition-colors hover:bg-paper-2" href={`/api/documents/${document.id}/ticket`} target="_blank" rel="noreferrer"><Printer className="h-3.5 w-3.5" aria-hidden="true" />Ticket</a>
                  </div>
                </td>
              </tr>
            ))}
            {documents.length === 0 && <tr><td className="px-4 py-8 text-center text-muted" colSpan={4}>Todavía no hay documentos de prueba.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
