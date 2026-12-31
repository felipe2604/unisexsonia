import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { apiRequireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { invoiceLines, invoices, invoiceSeries } from "@/lib/db/schema";
import { createInternalDocumentPdf, type DocumentSnapshot } from "@/lib/documents";
import { isUuid } from "@/lib/request-security";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  if (!isUuid(id)) return NextResponse.json({ error: "Documento no encontrado." }, { status: 404 });

  const [row] = await db
    .select({
      id: invoices.id,
      documentType: invoices.documentType,
      number: invoices.number,
      issuedAt: invoices.issuedAt,
      issuerSnapshot: invoices.issuerSnapshot,
      customerSnapshot: invoices.customerSnapshot,
      totalsSnapshot: invoices.totalsSnapshot,
      correctedInvoiceId: invoices.correctedInvoiceId,
      seriesName: invoiceSeries.name,
    })
    .from(invoices)
    .innerJoin(invoiceSeries, eq(invoices.seriesId, invoiceSeries.id))
    .where(eq(invoices.id, id))
    .limit(1);
  if (!row) return NextResponse.json({ error: "Documento no encontrado." }, { status: 404 });

  const lines = await db.select().from(invoiceLines).where(eq(invoiceLines.invoiceId, id));
  const document: DocumentSnapshot = {
    id: row.id,
    documentType: row.documentType,
    number: row.number,
    seriesName: row.seriesName,
    issuedAt: row.issuedAt,
    issuerSnapshot: row.issuerSnapshot,
    customerSnapshot: row.customerSnapshot,
    totalsSnapshot: row.totalsSnapshot,
    correctedInvoiceId: row.correctedInvoiceId,
    lines: lines.map((line) => ({
      description: line.description,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      taxPercentage: line.taxPercentage,
      discount: line.discount,
    })),
  };

  const bytes = await createInternalDocumentPdf(document);
  const safeSeriesName = row.seriesName.replace(/[^A-Za-z0-9._-]/g, "_");
  const filename = `${safeSeriesName}-${row.number.toString().padStart(5, "0")}-no-fiscal.pdf`;
  return new NextResponse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
