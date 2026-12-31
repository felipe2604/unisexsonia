import { and, eq, gt, inArray, lt } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import {
  findOverlappingAppointments,
  isScheduledAppointmentStatus,
  scheduledAppointmentStatuses,
} from "@/lib/appointment-overlap";
import { apiRequireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { appointments, auditLog, clients, services } from "@/lib/db/schema";
import {
  appointmentInputSchema,
  appointmentStatusUpdateSchema,
} from "@/lib/validation/appointment";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no válido." }, { status: 403 });

  const { id } = await context.params;
  if (!validId(id)) return NextResponse.json({ error: "Cita no encontrada." }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido no es JSON válido." }, { status: 400 });
  }

  const statusUpdate = appointmentStatusUpdateSchema.safeParse(body);
  if (statusUpdate.success) {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: appointments.id, status: appointments.status })
        .from(appointments)
        .where(eq(appointments.id, id))
        .for("update")
        .limit(1);
      if (!existing) return { type: "NOT_FOUND" as const };
      if (["CANCELADA", "COMPLETADA", "NO_PRESENTADO"].includes(existing.status)) {
        return { type: "CLOSED" as const };
      }

      const [updated] = await tx
        .update(appointments)
        .set({ status: statusUpdate.data.status, updatedAt: new Date() })
        .where(eq(appointments.id, id))
        .returning();
      await tx.insert(auditLog).values({
        userId: auth.user.id,
        action: `CITA_${statusUpdate.data.status}`,
        entity: "CITA",
        entityId: updated.id,
      });
      return { type: "UPDATED" as const, appointment: updated };
    });

    if (result.type === "NOT_FOUND") return NextResponse.json({ error: "Cita no encontrada." }, { status: 404 });
    if (result.type === "CLOSED") {
      return NextResponse.json({ error: "La cita ya está cerrada y no se puede modificar." }, { status: 409 });
    }
    return NextResponse.json({ appointment: result.appointment });
  }

  const parsed = appointmentInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Revisa los datos de la cita." }, { status: 400 });
  }

  const data = parsed.data;
  const startsAt = new Date(data.startsAt);
  const endsAt = new Date(startsAt.getTime() + data.durationMinutes * 60_000);
  const result = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: appointments.id, status: appointments.status, clientId: appointments.clientId, operationId: appointments.operationId })
      .from(appointments)
      .where(eq(appointments.id, id))
      .for("update")
      .limit(1);
    if (!existing) return { type: "NOT_FOUND" as const };
    if (!isScheduledAppointmentStatus(existing.status)) {
      return { type: "CLOSED" as const };
    }
    if (existing.operationId && existing.clientId !== data.clientId) {
      return { type: "CLIENT_LINKED" as const };
    }

    const [client] = await tx
      .select({ id: clients.id })
      .from(clients)
      .where(and(eq(clients.id, data.clientId), eq(clients.active, true)))
      .limit(1);
    if (!client) return { type: "RELATED_RECORD_NOT_FOUND" as const };

    const [service] = await tx
      .select({ id: services.id })
      .from(services)
      .where(and(eq(services.id, data.serviceId), eq(services.active, true)))
      .limit(1);
    if (!service) return { type: "RELATED_RECORD_NOT_FOUND" as const };

    const potentialConflicts = await tx
      .select({
        id: appointments.id,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
        status: appointments.status,
        clientName: clients.firstName,
        clientLastName: clients.lastName,
        serviceName: services.name,
      })
      .from(appointments)
      .innerJoin(clients, eq(appointments.clientId, clients.id))
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .where(and(
        lt(appointments.startsAt, endsAt),
        gt(appointments.endsAt, startsAt),
        inArray(appointments.status, [...scheduledAppointmentStatuses]),
      ));
    const conflicts = findOverlappingAppointments({ startsAt, endsAt }, potentialConflicts, id);
    if (conflicts.length > 0 && !data.confirmOverlap) {
      return { type: "OVERLAP" as const, conflicts };
    }

    const [updated] = await tx
      .update(appointments)
      .set({
        clientId: client.id,
        serviceId: service.id,
        startsAt,
        endsAt,
        durationMinutes: data.durationMinutes,
        notes: data.notes || null,
        updatedAt: new Date(),
      })
      .where(eq(appointments.id, id))
      .returning();
    await tx.insert(auditLog).values({
      userId: auth.user.id,
      action: "CITA_ACTUALIZADA",
      entity: "CITA",
      entityId: updated.id,
    });
    return { type: "UPDATED" as const, appointment: updated, hasOverlap: conflicts.length > 0 };
  });

  if (result.type === "NOT_FOUND") return NextResponse.json({ error: "Cita no encontrada." }, { status: 404 });
  if (result.type === "RELATED_RECORD_NOT_FOUND") {
    return NextResponse.json({ error: "El cliente o el servicio no existe o está inactivo." }, { status: 404 });
  }
  if (result.type === "CLOSED") {
    return NextResponse.json({ error: "Solo se pueden editar citas programadas o confirmadas." }, { status: 409 });
  }
  if (result.type === "CLIENT_LINKED") {
    return NextResponse.json({ error: "No se puede cambiar el cliente de una cita con una operación vinculada." }, { status: 409 });
  }
  if (result.type === "OVERLAP") {
    return NextResponse.json(
      { error: "La cita se solapa con otra cita activa.", conflicts: result.conflicts },
      { status: 409 },
    );
  }

  return NextResponse.json({ appointment: result.appointment, hasOverlap: result.hasOverlap });
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return origin !== null && new URL(origin).origin === new URL(request.url).origin;
}

function validId(id: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}
