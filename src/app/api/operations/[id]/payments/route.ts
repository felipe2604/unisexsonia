import { and, eq, inArray, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { apiRequireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import {
  auditLog,
  cashRegisters,
  operationLines,
  operations,
  payments,
} from "@/lib/db/schema";
import { calculateInclusiveTotals, formatEuroCents, parseEuroCents } from "@/lib/money";
import { paymentInputSchema } from "@/lib/validation/operation";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Origen no válido." }, { status: 403 });
  }

  const { id } = await context.params;
  if (!isUuid(id)) return NextResponse.json({ error: "Operación no encontrada." }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido no es JSON válido." }, { status: 400 });
  }
  const parsed = paymentInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Revisa los importes y métodos de pago." }, { status: 400 });
  }

  const businessDate = madridBusinessDate();
  const result = await db.transaction(async (tx) => {
    const [operation] = await tx
      .select({ id: operations.id, status: operations.status })
      .from(operations)
      .where(eq(operations.id, id))
      .for("update")
      .limit(1);
    if (!operation) return { error: "NOT_FOUND" as const };
    if (operation.status !== "PENDIENTE_COBRO") return { error: "NOT_READY" as const };

    const lines = await tx
      .select({
        unitPrice: operationLines.unitPrice,
        quantity: operationLines.quantity,
        taxPercentage: operationLines.taxPercentage,
        discount: operationLines.discount,
      })
      .from(operationLines)
      .where(eq(operationLines.operationId, id));

    const totals = calculateInclusiveTotals(lines);
    const tendered = parsed.data.payments.map((payment) => ({
      ...payment,
      amountCents: parseEuroCents(payment.amount),
    }));
    if (tendered.some((payment) => payment.amountCents <= 0n)) {
      return { error: "INVALID_AMOUNT" as const };
    }

    const tenderedTotal = tendered.reduce((sum, item) => sum + item.amountCents, 0n);
    if (tenderedTotal < totals.totalCents) return { error: "UNDERPAID" as const };
    const changeCents = tenderedTotal - totals.totalCents;
    const cashTendered = tendered.find((payment) => payment.method === "EFECTIVO")?.amountCents ?? 0n;
    if (changeCents > cashTendered) return { error: "CHANGE_REQUIRES_CASH" as const };

    const existingIdempotencyKeys = await tx
      .select({ id: payments.id })
      .from(payments)
      .where(inArray(payments.idempotencyKey, tendered.map((payment) => payment.idempotencyKey)))
      .limit(tendered.length);
    if (existingIdempotencyKeys.length > 0) return { error: "IDEMPOTENCY_REUSED" as const };

    const appliedPayments = tendered.map((payment) => ({
      ...payment,
      appliedAmount:
        payment.method === "EFECTIVO" ? payment.amountCents - changeCents : payment.amountCents,
    }));
    if (appliedPayments.some((payment) => payment.appliedAmount <= 0n)) {
      return { error: "INVALID_CHANGE" as const };
    }

    const [register] = await tx
      .select({ id: cashRegisters.id })
      .from(cashRegisters)
      .where(and(eq(cashRegisters.businessDate, businessDate), sql`${cashRegisters.closedAt} IS NULL`))
      .for("update")
      .limit(1);
    if (!register) return { error: "CASH_NOT_OPEN" as const };

    for (const payment of appliedPayments) {
      await tx.insert(payments).values({
        operationId: id,
        cashRegisterId: register.id,
        method: payment.method,
        amount: centsToDecimal(payment.appliedAmount),
        idempotencyKey: payment.idempotencyKey,
        createdBy: auth.user.id,
      });
    }

    await tx
      .update(operations)
      .set({ status: "COBRADA", updatedAt: new Date() })
      .where(and(eq(operations.id, id), eq(operations.status, "PENDIENTE_COBRO")));

    await tx.insert(auditLog).values({
      userId: auth.user.id,
      action: "OPERACION_COBRADA",
      entity: "OPERACION",
      entityId: id,
      details: {
        total: centsToDecimal(totals.totalCents),
        paymentCount: tendered.length,
      },
    });

    return {
      totalCents: totals.totalCents.toString(),
      changeCents: changeCents.toString(),
      fiscalDocumentAvailable: false,
    };
  });

  if ("error" in result) {
    const status = result.error === "NOT_FOUND" ? 404
      : result.error === "NOT_READY" || result.error === "CASH_NOT_OPEN" || result.error === "IDEMPOTENCY_REUSED" ? 409
        : 400;
    const error = result.error === "NOT_FOUND"
      ? "Operación no encontrada."
      : result.error === "NOT_READY"
        ? "La operación no está pendiente de cobro o ya fue cobrada."
        : result.error === "INVALID_AMOUNT"
          ? "Los importes deben ser mayores que cero."
          : result.error === "UNDERPAID"
            ? "El total de los pagos no cubre el importe de la operación."
            : result.error === "CHANGE_REQUIRES_CASH"
              ? "El cambio solo puede devolverse desde el pago en efectivo."
              : result.error === "CASH_NOT_OPEN"
                ? "Abre la caja del día antes de registrar cobros."
                : result.error === "INVALID_CHANGE"
                  ? "El reparto de pagos no es válido después de calcular el cambio."
                  : "Una clave de pago ya se utilizó previamente.";
    return NextResponse.json({ error }, { status });
  }

  return NextResponse.json({
    success: true,
    total: formatEuroCents(BigInt(result.totalCents)),
    change: formatEuroCents(BigInt(result.changeCents)),
    fiscalDocumentAvailable: result.fiscalDocumentAvailable,
    fiscalNotice: "La integración fiscal no está validada; este registro no genera una factura ni un ticket fiscal.",
  });
}

function centsToDecimal(cents: bigint) {
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, "0")}`;
}

function madridBusinessDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
