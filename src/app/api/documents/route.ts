import { and, desc, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { apiRequireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import {
  auditLog,
  businessSettings,
  clients,
  invoiceLines,
  invoices,
  invoiceSeries,
  operationLines,
  operations,
} from "@/lib/db/schema";
import { calculateInclusiveTotals, formatEuroCents } from "@/lib/money";

export async function GET() {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  const rows = await db
    .select({
      id: invoices.id,
      operationId: invoices.operationId,
      documentType: invoices.documentType,
      status: invoices.status,
      number: invoices.number,
      issuedAt: invoices.issuedAt,
      totalsSnapshot: invoices.totalsSnapshot,
      correctedInvoiceId: invoices.correctedInvoiceId,
      seriesName: invoiceSeries.name,
    })
    .from(invoices)
    .innerJoin(invoiceSeries, eq(invoices.seriesId, invoiceSeries.id))
    .orderBy(desc(invoices.issuedAt))
    .limit(100);
  return NextResponse.json({ documents: rows });
}

export async function POST(request: NextRequest) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Origen no válido." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido no es JSON válido." }, { status: 400 });
  }

  const operationId = typeof body === "object" && body !== null && "operationId" in body
    ? String((body as { operationId?: unknown }).operationId)
    : "";
  const documentType = typeof body === "object" && body !== null && "documentType" in body
    ? String((body as { documentType?: unknown }).documentType)
    : "";
  const typedDocumentType = documentType as "COMPLETA" | "SIMPLIFICADA" | "RECTIFICATIVA";
  const correctedInvoiceId = typeof body === "object" && body !== null && "correctedInvoiceId" in body
    ? String((body as { correctedInvoiceId?: unknown }).correctedInvoiceId)
    : null;

  if (!isUuid(operationId)) return NextResponse.json({ error: "Operación no encontrada." }, { status: 404 });
  if (!["COMPLETA", "SIMPLIFICADA", "RECTIFICATIVA"].includes(typedDocumentType)) {
    return NextResponse.json({ error: "Tipo de documento no válido." }, { status: 400 });
  }
  if (documentType === "RECTIFICATIVA" && !correctedInvoiceId) {
    return NextResponse.json({ error: "Selecciona la factura rectificada." }, { status: 400 });
  }

  try {
    const created = await db.transaction(async (tx) => {
      const [operation] = await tx
        .select({
          id: operations.id,
          status: operations.status,
          clientId: operations.clientId,
          discount: operations.discount,
          clientFirstName: clients.firstName,
          clientLastName: clients.lastName,
          taxId: clients.taxId,
          billingAddress: clients.billingAddress,
        })
        .from(operations)
        .innerJoin(clients, eq(operations.clientId, clients.id))
        .where(eq(operations.id, operationId))
        .for("update")
        .limit(1);

      if (!operation) throw new DocumentApiError("NOT_FOUND", "Operación no encontrada.", 404);
      if (operation.status !== "COBRADA" && operation.status !== "PENDIENTE_COBRO") {
        throw new DocumentApiError("NOT_READY", "Solo se pueden documentar operaciones cobrada o pendiente de cobro.", 409);
      }

      const existing = await tx
        .select({ id: invoices.id })
        .from(invoices)
        .where(and(eq(invoices.operationId, operationId), eq(invoices.status, "EMITIDA")))
        .limit(1);
      if (existing.length > 0 && documentType !== "RECTIFICATIVA") {
        throw new DocumentApiError("DOCUMENT_EXISTS", "Esta operación ya tiene un documento emitido.", 409);
      }

      if (documentType === "RECTIFICATIVA") {
        if (!isUuid(correctedInvoiceId ?? "")) {
          throw new DocumentApiError("CORRECTED_NOT_FOUND", "Factura rectificada no encontrada.", 404);
        }
        const [corrected] = await tx
          .select({ id: invoices.id, operationId: invoices.operationId })
          .from(invoices)
          .where(eq(invoices.id, correctedInvoiceId ?? ""))
          .limit(1);
        if (!corrected) throw new DocumentApiError("CORRECTED_NOT_FOUND", "Factura rectificada no encontrada.", 404);
      }

      const [settings] = await tx.select().from(businessSettings).limit(1);
      const lines = await tx
        .select({
          description: operationLines.description,
          quantity: operationLines.quantity,
          unitPrice: operationLines.unitPrice,
          taxPercentage: operationLines.taxPercentage,
          discount: operationLines.discount,
        })
        .from(operationLines)
        .where(eq(operationLines.operationId, operationId));
      if (lines.length === 0) throw new DocumentApiError("NO_LINES", "La operación no tiene conceptos.", 400);

      const normalizedLines = lines;
      const totals = calculateInclusiveTotals(normalizedLines);

      const seriesName = `PRUEBA-${documentType}`;
      let [series] = await tx
        .select()
        .from(invoiceSeries)
        .where(and(eq(invoiceSeries.name, seriesName), eq(invoiceSeries.active, true)))
        .for("update")
        .limit(1);
      if (!series) {
        [series] = await tx
          .insert(invoiceSeries)
          .values({ name: seriesName, documentType: typedDocumentType, nextNumber: 1, active: true })
          .returning();
      }
      const number = series.nextNumber;
      await tx.update(invoiceSeries).set({ nextNumber: number + 1 }).where(eq(invoiceSeries.id, series.id));

      const issuerSnapshot = {
        commercialName: settings?.commercialName ?? "Peluqueria Unisex Sonia",
        legalName: settings?.legalName ?? null,
        taxId: settings?.taxId ?? null,
        address: [settings?.address, settings?.postalCode, settings?.locality, settings?.province].filter(Boolean).join(", "),
      };
      const customerSnapshot = {
        name: [operation.clientFirstName, operation.clientLastName].filter(Boolean).join(" "),
        taxId: operation.taxId,
        billingAddress: operation.billingAddress,
      };
      const sign = documentType === "RECTIFICATIVA" ? -1n : 1n;
      const totalsSnapshot = {
        subtotal: formatEuroCents(totals.subtotalCents * sign),
        discount: formatEuroCents(totals.discountCents * sign),
        taxableBase: formatEuroCents(totals.taxableBaseCents * sign),
        tax: formatEuroCents(totals.taxCents * sign),
        total: formatEuroCents(totals.totalCents * sign),
        taxBreakdown: totals.taxBreakdown.map((item) => ({
          percentage: item.percentage,
          taxableBase: formatEuroCents(item.taxableBaseCents * sign),
          tax: formatEuroCents(item.taxCents * sign),
          total: formatEuroCents(item.totalCents * sign),
        })),
      };

      const [invoice] = await tx
        .insert(invoices)
        .values({
          operationId,
          seriesId: series.id,
          correctedInvoiceId: documentType === "RECTIFICATIVA" ? correctedInvoiceId : null,
          documentType: typedDocumentType,
          status: "EMITIDA",
          number,
          issuerSnapshot,
          customerSnapshot,
          totalsSnapshot,
          fiscalValidationStatus: "DOCUMENTO_INTERNO_NO_FISCAL",
          createdBy: auth.user.id,
        })
        .returning();

      for (const line of normalizedLines) {
        const lineTotals = calculateInclusiveTotals([line]);
        await tx.insert(invoiceLines).values({
          invoiceId: invoice.id,
          description: line.description,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          taxPercentage: line.taxPercentage,
          discount: line.discount,
          total: documentType === "RECTIFICATIVA"
            ? `-${centsToDecimal(lineTotals.totalCents)}`
            : centsToDecimal(lineTotals.totalCents),
        });
      }

      await tx.insert(auditLog).values({
        userId: auth.user.id,
        action: "DOCUMENTO_INTERNO_CREADO",
        entity: "DOCUMENTO",
        entityId: invoice.id,
        details: { documentType, operationId, number, seriesName },
      });

      return invoice;
    });

    return NextResponse.json({ document: created }, { status: 201 });
  } catch (error) {
    if (error instanceof DocumentApiError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    throw error;
  }
}

class DocumentApiError extends Error {
  constructor(_code: string, message: string, readonly status: number) {
    super(message);
  }
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function centsToDecimal(cents: bigint) {
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, "0")}`;
}
