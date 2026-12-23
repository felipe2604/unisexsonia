import { desc, eq, inArray } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { apiRequireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { clients, operationLines, operations, payments } from "@/lib/db/schema";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  if (!isUuid(id)) return NextResponse.json({ error: "Cliente no encontrado." }, { status: 404 });

  const [client] = await db.select({
    id: clients.id,
    firstName: clients.firstName,
    lastName: clients.lastName,
    phone: clients.phone,
    email: clients.email,
    notes: clients.notes,
  }).from(clients).where(eq(clients.id, id)).limit(1);
  if (!client) return NextResponse.json({ error: "Cliente no encontrado." }, { status: 404 });

  const operationRows = await db
    .select({
      id: operations.id,
      status: operations.status,
      openedAt: operations.openedAt,
      completedAt: operations.completedAt,
      notes: operations.notes,
    })
    .from(operations)
    .where(eq(operations.clientId, id))
    .orderBy(desc(operations.openedAt))
    .limit(100);

  const ids = operationRows.map((operation) => operation.id);
  const [lineRows, paymentRows] = await Promise.all([
    ids.length ? db.select().from(operationLines).where(inArray(operationLines.operationId, ids)) : [],
    ids.length ? db.select({
      operationId: payments.operationId,
      method: payments.method,
      amount: payments.amount,
      createdAt: payments.createdAt,
    }).from(payments).where(inArray(payments.operationId, ids)) : [],
  ]);

  const linesByOperation = new Map<string, typeof lineRows>();
  for (const line of lineRows) {
    const current = linesByOperation.get(line.operationId) ?? [];
    current.push(line);
    linesByOperation.set(line.operationId, current);
  }
  const paymentsByOperation = new Map<string, typeof paymentRows>();
  for (const payment of paymentRows) {
    const current = paymentsByOperation.get(payment.operationId) ?? [];
    current.push(payment);
    paymentsByOperation.set(payment.operationId, current);
  }

  return NextResponse.json({
    client,
    operations: operationRows.map((operation) => ({
      ...operation,
      lines: linesByOperation.get(operation.id) ?? [],
      payments: paymentsByOperation.get(operation.id) ?? [],
    })),
  });
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
