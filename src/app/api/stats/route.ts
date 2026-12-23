import { and, eq, gte, lte, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { apiRequireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { clients, operationLines, operations, payments } from "@/lib/db/schema";

export async function GET(request: NextRequest) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;

  const today = madridDate(new Date());
  const monthStart = `${today.slice(0, 7)}-01`;
  const from = request.nextUrl.searchParams.get("from") ?? monthStart;
  const to = request.nextUrl.searchParams.get("to") ?? today;
  if (!isDate(from) || !isDate(to) || from > to) {
    return NextResponse.json({ error: "Selecciona un intervalo de fechas válido." }, { status: 400 });
  }

  const localDate = sql`(${payments.createdAt} at time zone 'Europe/Madrid')::date`;
  const filter = and(gte(localDate, sql`${from}::date`), lte(localDate, sql`${to}::date`));

  const [income] = await db
    .select({
      total: sql<string>`coalesce(sum(${payments.amount}), 0)`,
      paymentCount: sql<number>`count(distinct ${payments.operationId})::int`,
    })
    .from(payments)
    .where(filter);

  const [clientTotal] = await db
    .select({ count: sql<number>`count(distinct ${operations.clientId})::int` })
    .from(operations)
    .innerJoin(payments, eq(payments.operationId, operations.id))
    .where(filter);

  const byMethod = await db
    .select({
      method: payments.method,
      total: sql<string>`coalesce(sum(${payments.amount}), 0)`,
    })
    .from(payments)
    .where(filter)
    .groupBy(payments.method);

  const daily = await db
    .select({
      date: sql<string>`to_char((${payments.createdAt} at time zone 'Europe/Madrid')::date, 'YYYY-MM-DD')`,
      total: sql<string>`coalesce(sum(${payments.amount}), 0)`,
    })
    .from(payments)
    .where(filter)
    .groupBy(sql`(${payments.createdAt} at time zone 'Europe/Madrid')::date`)
    .orderBy(sql`(${payments.createdAt} at time zone 'Europe/Madrid')::date`);

  const operationLocalDate = sql`(${operations.openedAt} at time zone 'Europe/Madrid')::date`;
  const topServices = await db
    .select({
      name: operationLines.description,
      quantity: sql<string>`sum(${operationLines.quantity})`,
    })
    .from(operationLines)
    .innerJoin(operations, eq(operationLines.operationId, operations.id))
    .where(and(eq(operations.status, "COBRADA"), gte(operationLocalDate, sql`${from}::date`), lte(operationLocalDate, sql`${to}::date`), eq(operationLines.type, "SERVICIO")))
    .groupBy(operationLines.description)
    .orderBy(sql`sum(${operationLines.quantity}) desc`)
    .limit(5);

  const frequentClients = await db
    .select({
      name: clients.firstName,
      lastName: clients.lastName,
      visits: sql<number>`count(distinct ${operations.id})::int`,
    })
    .from(operations)
    .innerJoin(clients, eq(operations.clientId, clients.id))
    .innerJoin(payments, eq(payments.operationId, operations.id))
    .where(and(gte(localDate, sql`${from}::date`), lte(localDate, sql`${to}::date`)))
    .groupBy(clients.id)
    .orderBy(sql`count(distinct ${operations.id}) desc`)
    .limit(5);

  return NextResponse.json({
    period: { from, to },
    income: income.total,
    paidOperations: income.paymentCount,
    clientsAttended: clientTotal.count,
    byMethod,
    daily,
    topServices,
    frequentClients,
  });
}

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function madridDate(value: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const fields = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}
