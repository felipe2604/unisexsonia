"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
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

export default function InvoicingPage() {
  const toast = useToast();
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [operations, setOperations] = useState<OperationRow[]>([]);
  const [operationId, setOperationId] = useState("");
  const [documentType, setDocumentType] = useState<"COMPLETA" | "SIMPLIFICADA" | "RECTIFICATIVA">("COMPLETA");
  const [correctedInvoiceId, setCorrectedInvoiceId] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    const [documentResponse, operationResponse] = await Promise.all([
      fetch("/api/documents"),
      fetch("/api/operations"),
    ]);
    if (documentResponse.ok) setDocuments((await documentResponse.json()).documents ?? []);
    if (operationResponse.ok) setOperations((await operationResponse.json()).operations ?? []);
  }

  useEffect(() => {
    void load();
  }, []);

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

  return (
    <AppShell>
      <div className="mx-auto max-w-[1000px] px-4 py-8 lg:px-8">
        <h1 className="text-2xl font-semibold text-ink">Facturación</h1>
        <p className="mt-1 text-sm text-muted">Documentos internos de prueba</p>

        <section className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-5 text-amber-950">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <h2 className="font-semibold">Emisión fiscal real pendiente de validación</h2>
              <p className="mt-2 text-sm leading-6">
                Esta pantalla genera documentos internos numerados con PDF y ticket imprimible.
                Los documentos están marcados como NO FISCAL y no acreditan cumplimiento VERI*FACTU.
              </p>
            </div>
          </div>
        </section>

        <section className="mt-6 rounded-lg border border-olive/15 bg-paper-2 p-5">
          <h2 className="font-semibold text-ink">Crear documento de prueba</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <label className="text-sm font-medium text-ink/70">
              Operación
              <select className="mt-1 w-full rounded-md border px-3 py-2" value={operationId} onChange={(event) => setOperationId(event.target.value)}>
                <option value="">Selecciona una operación</option>
                {operations.filter((operation) => operation.status === "COBRADA" || operation.status === "PENDIENTE_COBRO").map((operation) => (
                  <option key={operation.id} value={operation.id}>{[operation.clientName, operation.clientLastName].filter(Boolean).join(" ")} - {operation.status}</option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium text-ink/70">
              Tipo
              <select className="mt-1 w-full rounded-md border px-3 py-2" value={documentType} onChange={(event) => setDocumentType(event.target.value as typeof documentType)}>
                <option value="COMPLETA">Factura completa</option>
                <option value="SIMPLIFICADA">Factura simplificada</option>
                <option value="RECTIFICATIVA">Factura rectificativa</option>
              </select>
            </label>
            {documentType === "RECTIFICATIVA" && (
              <label className="text-sm font-medium text-ink/70 md:col-span-2">
                Documento corregido
                <select className="mt-1 w-full rounded-md border px-3 py-2" value={correctedInvoiceId} onChange={(event) => setCorrectedInvoiceId(event.target.value)}>
                  <option value="">Selecciona una factura</option>
                  {documents.filter((document) => document.documentType !== "RECTIFICATIVA").map((document) => (
                    <option key={document.id} value={document.id}>{document.seriesName}-{document.number}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <button type="button" className="mt-4 rounded-md bg-olive px-4 py-2 text-sm font-semibold text-accent-ink" onClick={() => void createDocument()}>
            Crear documento interno
          </button>
          {notice && <p className="mt-3 text-sm text-olive">{notice}</p>}
        </section>

        <section className="mt-6 overflow-hidden rounded-lg border border-olive/15 bg-paper-2">
          <table className="w-full text-left text-sm">
            <thead className="bg-cream/70 text-ink/60">
              <tr><th className="px-4 py-3">Documento</th><th className="px-4 py-3">Tipo</th><th className="px-4 py-3">Total</th><th className="px-4 py-3">Acciones</th></tr>
            </thead>
            <tbody>
              {documents.map((document) => (
                <tr key={document.id} className="border-t border-olive/10">
                  <td className="px-4 py-3">{document.seriesName}-{String(document.number).padStart(5, "0")}</td>
                  <td className="px-4 py-3">{document.documentType === "COMPLETA" ? "Completa" : document.documentType === "SIMPLIFICADA" ? "Simplificada" : "Rectificativa"}</td>
                  <td className="px-4 py-3">{String(document.totalsSnapshot.total ?? "")}</td>
                  <td className="px-4 py-3">
                    <div className="flex gap-3">
                      <a className="inline-flex items-center gap-1 text-olive" href={`/api/documents/${document.id}/pdf`} target="_blank" rel="noreferrer"><Download className="h-4 w-4" />PDF</a>
                      <a className="inline-flex items-center gap-1 text-olive" href={`/api/documents/${document.id}/ticket`} target="_blank" rel="noreferrer"><Printer className="h-4 w-4" />Ticket</a>
                    </div>
                  </td>
                </tr>
              ))}
              {documents.length === 0 && <tr><td className="px-4 py-6 text-ink/50" colSpan={4}>Todavía no hay documentos de prueba.</td></tr>}
            </tbody>
          </table>
        </section>
      </div>
    </AppShell>
  );
}
