import { and, eq, gt, inArray, lt } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import {
  findOverlappingAppointments,
  isScheduledAppointmentStatus,
  scheduledAppointmentStatuses,
} from "@/lib/appointment-overlap";
import { confirmationOperationAction } from "@/lib/appointment-operation";
import { apiRequireUser } from "@/lib/api-auth";
import { isSameOriginRequest } from "@/lib/request-security";
import { db } from "@/lib/db";
import { appointmentFields } from "@/lib/db/appointment-fields";
import { appointments, auditLog, clients, operationLines, operations, services } from "@/lib/db/schema";
import { serviceLineSnapshot } from "@/lib/db/service-line";
import {
  appointmentInputSchema,
  appointmentStatusUpdateSchema,
} from "@/lib/validation/appointment";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  if (!validId(id)) return NextResponse.json({ error: "Cita no encontrada." }, { status: 404 });

  const [appointment] = await db.select(appointmentFields).from(appointments)
    .innerJoin(clients, eq(appointments.clientId, clients.id))
    .innerJoin(services, eq(appointments.serviceId, services.id))
    .leftJoin(operations, eq(appointments.operationId, operations.id))
    .where(eq(appointments.id, id)).limit(1);
  if (!appointment) return NextResponse.json({ error: "Cita no encontrada." }, { status: 404 });
  return NextResponse.json({ appointment }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Origen no válido." }, { status: 403 });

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
        .select({
          id: appointments.id,
          status: appointments.status,
          clientId: appointments.clientId,
          serviceId: appointments.serviceId,
          operationId: appointments.operationId,
        })
        .from(appointments)
        .where(eq(appointments.id, id))
        .for("update")
        .limit(1);
      if (!existing) return { type: "NOT_FOUND" as const };
      if (["CANCELADA", "COMPLETADA", "NO_PRESENTADO"].includes(existing.status)) {
        return { type: "CLOSED" as const };
      }

      let operationId = existing.operationId;
      if (statusUpdate.data.status === "CONFIRMADA") {
        let operation: { id: string; status: typeof operations.$inferSelect.status } | undefined;
        if (operationId) {
          [operation] = await tx.select({ id: operations.id, status: operations.status })
            .from(operations).where(eq(operations.id, operationId)).for("update").limit(1);
          if (!operation) throw new Error("La operación vinculada a la cita no existe.");
        }
        let hasService = false;
        if (operation && operation.status !== "CANCELADA") {
          const [line] = await tx.select({ id: operationLines.id }).from(operationLines)
            .where(and(eq(operationLines.operationId, operation.id), eq(operationLines.serviceId, existing.serviceId)))
            .limit(1);
          hasService = !!line;
        }
        const action = confirmationOperationAction(operation?.status ?? null, hasService);
        if (action === "locked") return { type: "OPERATION_LOCKED" as const };
        if (action === "create" || action === "add") {
          if (action === "create") {
            const [client] = await tx.select({ id: clients.id }).from(clients)
              .where(and(eq(clients.id, existing.clientId), eq(clients.active, true))).limit(1);
            if (!client) return { type: "CLIENT_NOT_FOUND" as const };
          }
          const snapshot = await serviceLineSnapshot(tx, existing.serviceId);
          if (snapshot.error) return { type: snapshot.error };

          if (action === "create") {
            const [created] = await tx.insert(operations)
              .values({ clientId: existing.clientId, openedBy: auth.user.id }).returning();
            operationId = created.id;
            await tx.insert(auditLog).values({
              userId: auth.user.id,
              action: "OPERACION_ABIERTA",
              entity: "OPERACION",
              entityId: created.id,
              details: { appointmentId: id },
            });
          }
          if (!operationId) throw new Error("No se pudo determinar la operación de la cita.");
          const [line] = await tx.insert(operationLines).values({
            operationId,
            type: "SERVICIO",
            serviceId: snapshot.service.id,
            description: snapshot.service.name,
            quantity: "1",
            unitPrice: snapshot.service.price,
            taxPercentage: snapshot.taxPercentage,
          }).returning();
          await tx.insert(auditLog).values({
            userId: auth.user.id,
            action: "LINEA_OPERACION_ANADIDA",
            entity: "OPERACION",
            entityId: operationId,
            details: { lineId: line.id, type: line.type },
          });
        }
      }

      const [updated] = await tx
        .update(appointments)
        .set({ status: statusUpdate.data.status, operationId, updatedAt: new Date() })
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
    if (result.type === "OPERATION_LOCKED") {
      return NextResponse.json({ error: "La operación está pendiente de cobro o cobrada y no contiene el servicio de la cita. Revisa la operación antes de confirmar." }, { status: 409 });
    }
    if (result.type === "CLIENT_NOT_FOUND") {
      return NextResponse.json({ error: "El cliente no existe o está inactivo." }, { status: 404 });
    }
    if (result.type === "SERVICE_NOT_AVAILABLE") {
      return NextResponse.json({ error: "El servicio no existe, está inactivo o no tiene un impuesto configurado." }, { status: 400 });
    }
    if (result.type === "TAX_NOT_AVAILABLE") {
      return NextResponse.json({ error: "El tipo impositivo no está disponible." }, { status: 400 });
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

function validId(id: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}
