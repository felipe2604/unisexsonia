import { and, desc, eq, inArray } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { apiRequireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { auditLog, clients, operations, operationLines } from "@/lib/db/schema";
import { openOperationSchema } from "@/lib/validation/operation";

export async function GET(request: NextRequest) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;

  const status = request.nextUrl.searchParams.get("status");
  const id = request.nextUrl.searchParams.get("id");
  if (id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Operación no válida." }, { status: 400 });
  }
  const validStatuses = ["ABIERTA", "PENDIENTE_COBRO", "COBRADA", "CANCELADA"] as const;
  const conditions = status && validStatuses.includes(status as (typeof validStatuses)[number])
    ? [eq(operations.status, status as (typeof validStatuses)[number])]
    : [];
  if (id) conditions.push(eq(operations.id, id));
  const rows = await db
    .select({
      id: operations.id,
      status: operations.status,
      openedAt: operations.openedAt,
      completedAt: operations.completedAt,
      notes: operations.notes,
      clientId: clients.id,
      clientName: clients.firstName,
      clientLastName: clients.lastName,
    })
    .from(operations)
    .innerJoin(clients, eq(operations.clientId, clients.id))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(operations.openedAt))
    .limit(100);

  const ids = rows.map((row) => row.id);
  const lines = ids.length
    ? await db.select().from(operationLines).where(inArray(operationLines.operationId, ids))
    : [];
  const linesByOperation = new Map<string, typeof lines>();
  for (const line of lines) {
    const current = linesByOperation.get(line.operationId) ?? [];
    current.push(line);
    linesByOperation.set(line.operationId, current);
  }

  return NextResponse.json({
    operations: rows.map((operation) => ({
      ...operation,
      lines: linesByOperation.get(operation.id) ?? [],
    })),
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
  const parsed = openOperationSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Selecciona un cliente válido." }, { status: 400 });

  const [operation] = await db.transaction(async (tx) => {
    const [client] = await tx
      .select({ id: clients.id })
      .from(clients)
      .where(and(eq(clients.id, parsed.data.clientId), eq(clients.active, true)))
      .limit(1);
    if (!client) return [];

    const [created] = await tx
      .insert(operations)
      .values({
        clientId: client.id,
        openedBy: auth.user.id,
        notes: parsed.data.notes || null,
      })
      .returning();

    await tx.insert(auditLog).values({
      userId: auth.user.id,
      action: "OPERACION_ABIERTA",
      entity: "OPERACION",
      entityId: created.id,
    });

    return [created];
  });

  if (!operation) return NextResponse.json({ error: "El cliente no existe o está inactivo." }, { status: 404 });
  return NextResponse.json({ operation }, { status: 201 });
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return origin !== null && new URL(origin).origin === new URL(request.url).origin;
}
