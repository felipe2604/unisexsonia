import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { apiRequireUser } from "@/lib/api-auth";
import { appointmentOperationAction } from "@/lib/appointment-operation";
import { db } from "@/lib/db";
import { appointments, auditLog, clients, operations } from "@/lib/db/schema";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Origen no válido." }, { status: 403 });
  }
  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Cita no encontrada." }, { status: 404 });
  }

  const result = await db.transaction(async (tx) => {
    const [appointment] = await tx.select().from(appointments)
      .where(eq(appointments.id, id)).for("update").limit(1);
    if (!appointment) return { type: "NOT_FOUND" as const };
    let existing: { id: string; status: typeof operations.$inferSelect.status } | undefined;
    if (appointment.operationId) {
      [existing] = await tx.select({ id: operations.id, status: operations.status })
        .from(operations).where(eq(operations.id, appointment.operationId)).limit(1);
    }
    const action = appointmentOperationAction(appointment.status, existing?.status ?? null);
    if (action === "existing" && existing) return { type: "EXISTING" as const, operation: existing };
    if (action === "paid") return { type: "PAID" as const };
    if (action === "closed") return { type: "CLOSED" as const };
    const [client] = await tx.select({ id: clients.id }).from(clients)
      .where(and(eq(clients.id, appointment.clientId), eq(clients.active, true))).limit(1);
    if (!client) return { type: "CLIENT_NOT_FOUND" as const };

    const [operation] = await tx.insert(operations)
      .values({ clientId: client.id, openedBy: auth.user.id }).returning();
    await tx.update(appointments).set({ operationId: operation.id, updatedAt: new Date() })
      .where(eq(appointments.id, id));
    await tx.insert(auditLog).values({
      userId: auth.user.id,
      action: "OPERACION_ABIERTA",
      entity: "OPERACION",
      entityId: operation.id,
      details: { appointmentId: id },
    });
    return { type: "CREATED" as const, operation };
  });

  if (result.type === "NOT_FOUND") return NextResponse.json({ error: "Cita no encontrada." }, { status: 404 });
  if (result.type === "CLOSED") return NextResponse.json({ error: "No se puede abrir una operación para una cita cancelada o sin asistencia." }, { status: 409 });
  if (result.type === "CLIENT_NOT_FOUND") return NextResponse.json({ error: "El cliente no existe o está inactivo." }, { status: 404 });
  if (result.type === "PAID") {
    return NextResponse.json({ error: "La operación de esta cita ya se ha cobrado." }, { status: 409 });
  }
  return NextResponse.json({ operation: result.operation }, { status: result.type === "CREATED" ? 201 : 200 });
}
