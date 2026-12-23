import { and, eq, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { apiRequireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { auditLog, cashMovements, cashRegisters, payments } from "@/lib/db/schema";
import { formatEuroCents, parseEuroCents } from "@/lib/money";
import { cashMovementSchema, closeCashSchema, openCashSchema } from "@/lib/validation/cash";

export async function GET(request: NextRequest) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;

  if (request.nextUrl.searchParams.get("history") === "1") {
    const history = await db
      .select({
        id: cashRegisters.id,
        businessDate: cashRegisters.businessDate,
        openingBalance: cashRegisters.openingBalance,
        countedBalance: cashRegisters.countedBalance,
        openedAt: cashRegisters.openedAt,
        closedAt: cashRegisters.closedAt,
      })
      .from(cashRegisters)
      .where(sql`${cashRegisters.closedAt} IS NOT NULL`)
      .orderBy(sql`${cashRegisters.closedAt} desc`)
      .limit(30);
    return NextResponse.json({ history });
  }

  const businessDate = madridBusinessDate();
  const [register] = await db
    .select()
    .from(cashRegisters)
    .where(and(eq(cashRegisters.businessDate, businessDate), sql`${cashRegisters.closedAt} IS NULL`))
    .limit(1);

  if (!register) return NextResponse.json({ register: null, summary: null, movements: [] });

  const movementTotals = await db
    .select({
      type: cashMovements.type,
      amount: sql<string>`coalesce(sum(${cashMovements.amount}), 0)`,
    })
    .from(cashMovements)
    .where(eq(cashMovements.cashRegisterId, register.id))
    .groupBy(cashMovements.type);

  const paymentTotals = await db
    .select({
      method: payments.method,
      amount: sql<string>`coalesce(sum(${payments.amount}), 0)`,
    })
    .from(payments)
    .where(eq(payments.cashRegisterId, register.id))
    .groupBy(payments.method);

  const movements = await db
    .select()
    .from(cashMovements)
    .where(eq(cashMovements.cashRegisterId, register.id))
    .orderBy(cashMovements.createdAt);

  const sumCents = (value: string | undefined) => parseEuroCents(value ?? "0");
  const movementTotal = (type: "ENTRADA" | "SALIDA") =>
    sumCents(movementTotals.find((movement) => movement.type === type)?.amount);
  const paymentTotal = (method: "EFECTIVO" | "TARJETA" | "BIZUM") =>
    sumCents(paymentTotals.find((payment) => payment.method === method)?.amount);

  const openingCents = sumCents(register.openingBalance);
  const cashPaymentsCents = paymentTotal("EFECTIVO");
  const cardCents = paymentTotal("TARJETA");
  const bizumCents = paymentTotal("BIZUM");
  const entriesCents = movementTotal("ENTRADA");
  const exitsCents = movementTotal("SALIDA");
  const expectedCashCents = openingCents + cashPaymentsCents + entriesCents - exitsCents;

  return NextResponse.json({
    register,
    summary: {
      openingBalance: formatEuroCents(openingCents),
      cashPayments: formatEuroCents(cashPaymentsCents),
      cardPayments: formatEuroCents(cardCents),
      bizumPayments: formatEuroCents(bizumCents),
      entries: formatEuroCents(entriesCents),
      exits: formatEuroCents(exitsCents),
      expectedCash: formatEuroCents(expectedCashCents),
    },
    movements,
  });
}

export async function POST(request: NextRequest) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no válido." }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido no es JSON válido." }, { status: 400 });
  }

  const parsed = openCashSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Introduce un saldo inicial válido." }, { status: 400 });

  const businessDate = madridBusinessDate();
  const existing = await db
    .select({ id: cashRegisters.id })
    .from(cashRegisters)
    .where(and(eq(cashRegisters.businessDate, businessDate), sql`${cashRegisters.closedAt} IS NULL`))
    .limit(1);
  if (existing.length) return NextResponse.json({ error: "La caja de hoy ya está abierta." }, { status: 409 });

  const [register] = await db.transaction(async (tx) => {
    const [opened] = await tx
      .insert(cashRegisters)
      .values({
        businessDate,
        openingBalance: parsed.data.openingBalance.replace(",", "."),
        openedBy: auth.user.id,
      })
      .returning();
    await tx.insert(auditLog).values({
      userId: auth.user.id,
      action: "CAJA_ABIERTA",
      entity: "CAJA",
      entityId: opened.id,
    });
    return [opened];
  });

  return NextResponse.json({ register }, { status: 201 });
}

export async function PUT(request: NextRequest) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no válido." }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido no es JSON válido." }, { status: 400 });
  }
  const parsed = cashMovementSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Revisa el movimiento de caja." }, { status: 400 });

  const businessDate = madridBusinessDate();
  const result = await db.transaction(async (tx) => {
    const [register] = await tx
      .select({ id: cashRegisters.id })
      .from(cashRegisters)
      .where(and(eq(cashRegisters.businessDate, businessDate), sql`${cashRegisters.closedAt} IS NULL`))
      .for("update")
      .limit(1);
    if (!register) return null;

    const [movement] = await tx
      .insert(cashMovements)
      .values({
        cashRegisterId: register.id,
        type: parsed.data.type,
        amount: parsed.data.amount.replace(",", "."),
        reason: parsed.data.reason,
        createdBy: auth.user.id,
      })
      .returning();
    await tx.insert(auditLog).values({
      userId: auth.user.id,
      action: `CAJA_${parsed.data.type}`,
      entity: "CAJA",
      entityId: register.id,
      details: { movementId: movement.id, amount: movement.amount },
    });
    return movement;
  });

  if (!result) return NextResponse.json({ error: "Abre la caja antes de registrar movimientos." }, { status: 409 });
  return NextResponse.json({ movement: result }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no válido." }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido no es JSON válido." }, { status: 400 });
  }
  const parsed = closeCashSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Introduce el efectivo contado." }, { status: 400 });

  const businessDate = madridBusinessDate();
  const closed = await db.transaction(async (tx) => {
    const [register] = await tx
      .select()
      .from(cashRegisters)
      .where(and(eq(cashRegisters.businessDate, businessDate), sql`${cashRegisters.closedAt} IS NULL`))
      .for("update")
      .limit(1);
    if (!register) return null;

    const [totals] = await tx
      .select({
        cashPayments: sql<string>`coalesce(sum(${payments.amount}), 0)`,
      })
      .from(payments)
      .where(and(eq(payments.cashRegisterId, register.id), eq(payments.method, "EFECTIVO")));
    const [movementTotals] = await tx
      .select({
        entries: sql<string>`coalesce(sum(${cashMovements.amount}) filter (where ${cashMovements.type} = 'ENTRADA'), 0)`,
        exits: sql<string>`coalesce(sum(${cashMovements.amount}) filter (where ${cashMovements.type} = 'SALIDA'), 0)`,
      })
      .from(cashMovements)
      .where(eq(cashMovements.cashRegisterId, register.id));
    const expected =
      parseEuroCents(register.openingBalance) +
      parseEuroCents(totals.cashPayments) +
      parseEuroCents(movementTotals.entries) -
      parseEuroCents(movementTotals.exits);
    const counted = parseEuroCents(parsed.data.countedBalance);
    const [updated] = await tx
      .update(cashRegisters)
      .set({
        countedBalance: parsed.data.countedBalance.replace(",", "."),
        closedAt: new Date(),
        closedBy: auth.user.id,
        updatedAt: new Date(),
      })
      .where(eq(cashRegisters.id, register.id))
      .returning({ id: cashRegisters.id });
    await tx.insert(auditLog).values({
      userId: auth.user.id,
      action: "CAJA_CERRADA",
      entity: "CAJA",
      entityId: register.id,
      details: {
        expected: expected.toString(),
        counted: counted.toString(),
        difference: (counted - expected).toString(),
      },
    });

    return {
      id: updated.id,
      expected: formatEuroCents(expected),
      counted: formatEuroCents(counted),
      difference: formatEuroCents(counted - expected),
    };
  });

  if (!closed) return NextResponse.json({ error: "No hay una caja abierta para hoy." }, { status: 409 });
  return NextResponse.json({ closed });
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return origin !== null && new URL(origin).origin === new URL(request.url).origin;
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
