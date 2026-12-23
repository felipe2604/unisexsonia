import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { apiRequireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { invoiceLines, invoices, invoiceSeries } from "@/lib/db/schema";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const [row] = await db
    .select({
      id: invoices.id,
      documentType: invoices.documentType,
      number: invoices.number,
      issuedAt: invoices.issuedAt,
      issuerSnapshot: invoices.issuerSnapshot,
      customerSnapshot: invoices.customerSnapshot,
      totalsSnapshot: invoices.totalsSnapshot,
      seriesName: invoiceSeries.name,
    })
    .from(invoices)
    .innerJoin(invoiceSeries, eq(invoices.seriesId, invoiceSeries.id))
    .where(eq(invoices.id, id))
    .limit(1);
  if (!row) return NextResponse.json({ error: "Documento no encontrado." }, { status: 404 });
  const lines = await db.select().from(invoiceLines).where(eq(invoiceLines.invoiceId, id));
  const typeLabel = row.documentType === "COMPLETA" ? "Factura completa" : row.documentType === "SIMPLIFICADA" ? "Factura simplificada" : "Factura rectificativa";
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${row.seriesName}-${row.number}</title><style>@page{size:80mm auto;margin:5mm}body{font-family:monospace;width:70mm;margin:0 auto;color:#111}h1,h2,p{margin:4px 0}.center{text-align:center}.muted{color:#555}.line{border-top:1px dashed #777;margin:7px 0}.row{display:flex;justify-content:space-between;gap:8px}.concept{font-size:12px}@media print{.no-print{display:none}}</style></head><body><div class="center"><h2>Peluqueria Unisex Sonia</h2><p>${typeLabel}</p><p><strong>${row.seriesName}-${String(row.number).padStart(5,"0")}</strong></p></div><p class="muted">${row.issuedAt.toLocaleString("es-ES",{timeZone:"Europe/Madrid"})}</p><div class="line"></div>${lines.map((line)=>`<div class="concept"><p>${escapeHtml(line.description)}</p><div class="row"><span>${line.quantity} x ${line.unitPrice} EUR</span><strong>${line.total} EUR</strong></div></div>`).join("")}<div class="line"></div><p>Base: ${String(row.totalsSnapshot.taxableBase ?? "")}</p><p>IVA: ${String(row.totalsSnapshot.tax ?? "")}</p><p class="row"><strong>TOTAL</strong><strong>${String(row.totalsSnapshot.total ?? "")}</strong></p><div class="line"></div><p class="center"><strong>TICKET INTERNO - NO FISCAL</strong></p><p class="center muted">No acredita cumplimiento VERI*FACTU ni sustituye una factura fiscal.</p><p class="no-print center"><button onclick="window.print()">Imprimir</button></p></body></html>`;

  return new NextResponse(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" },
  });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) =>
    char === "&" ? "&amp;" : char === "<" ? "&lt;" : char === ">" ? "&gt;" : char === '"' ? "&quot;" : "&#039;",
  );
}
