import { and, asc, eq, gt, inArray, lt } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { findOverlappingAppointments, scheduledAppointmentStatuses } from "@/lib/appointment-overlap";
import { apiRequireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { appointments, auditLog, clients, operations, services } from "@/lib/db/schema";
import { appointmentInputSchema } from "@/lib/validation/appointment";

const rangeSchema = z.object({
  from: z.iso.datetime({ offset: true }),
  to: z.iso.datetime({ offset: true }),
}).refine(({ from, to }) => {
  const duration = new Date(to).getTime() - new Date(from).getTime();
  return duration > 0 && duration <= 62 * 24 * 60 * 60 * 1000;
});

export async function GET(request: NextRequest) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;

  const parsedRange = rangeSchema.safeParse({
    from: request.nextUrl.searchParams.get("from"),
    to: request.nextUrl.searchParams.get("to"),
  });
  if (!parsedRange.success) {
    return NextResponse.json({ error: "Selecciona un intervalo de fechas válido." }, { status: 400 });
  }

  const from = new Date(parsedRange.data.from);
  const to = new Date(parsedRange.data.to);
  try {
    const records = await db
      .select({
        id: appointments.id,
        clientId: appointments.clientId,
        serviceId: appointments.serviceId,
        operationId: appointments.operationId,
        operationStatus: operations.status,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
        durationMinutes: appointments.durationMinutes,
        status: appointments.status,
        notes: appointments.notes,
        clientFirstName: clients.firstName,
        clientLastName: clients.lastName,
        serviceName: services.name,
      })
      .from(appointments)
      .innerJoin(clients, eq(appointments.clientId, clients.id))
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .leftJoin(operations, eq(appointments.operationId, operations.id))
      .where(and(lt(appointments.startsAt, to), gt(appointments.endsAt, from)))
      .orderBy(asc(appointments.startsAt))
      .limit(500);

    return NextResponse.json({ appointments: records });
  } catch (error) {
    if (isAppointmentsTableMissing(error)) {
      return NextResponse.json(
        { error: "Falta aplicar la migración de la agenda. Ejecuta npm run db:migrate antes de gestionar citas." },
        { status: 503 },
      );
    }
    throw error;
  }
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

  const parsed = appointmentInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Revisa los datos de la cita." }, { status: 400 });
  }

  const data = parsed.data;
  const startsAt = new Date(data.startsAt);
  const endsAt = new Date(startsAt.getTime() + data.durationMinutes * 60_000);
  const result = await db.transaction(async (tx) => {
    const [client] = await tx
      .select({ id: clients.id })
      .from(clients)
      .where(and(eq(clients.id, data.clientId), eq(clients.active, true)))
      .limit(1);
    if (!client) return { type: "NOT_FOUND" as const };

    const [service] = await tx
      .select({ id: services.id })
      .from(services)
      .where(and(eq(services.id, data.serviceId), eq(services.active, true)))
      .limit(1);
    if (!service) return { type: "NOT_FOUND" as const };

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
    const conflicts = findOverlappingAppointments({ startsAt, endsAt }, potentialConflicts);

    if (conflicts.length > 0 && !data.confirmOverlap) {
      return { type: "OVERLAP" as const, conflicts };
    }

    const [created] = await tx
      .insert(appointments)
      .values({
        clientId: client.id,
        serviceId: service.id,
        startsAt,
        endsAt,
        durationMinutes: data.durationMinutes,
        notes: data.notes || null,
        createdBy: auth.user.id,
      })
      .returning();

    await tx.insert(auditLog).values({
      userId: auth.user.id,
      action: "CITA_CREADA",
      entity: "CITA",
      entityId: created.id,
    });

    return { type: "CREATED" as const, appointment: created, hasOverlap: conflicts.length > 0 };
  });

  if (result.type === "NOT_FOUND") {
    return NextResponse.json({ error: "El cliente o el servicio no existe o está inactivo." }, { status: 404 });
  }
  if (result.type === "OVERLAP") {
    return NextResponse.json(
      { error: "La cita se solapa con otra cita activa.", conflicts: result.conflicts },
      { status: 409 },
    );
  }

  return NextResponse.json(
    { appointment: result.appointment, hasOverlap: result.hasOverlap },
    { status: 201 },
  );
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return origin !== null && new URL(origin).origin === new URL(request.url).origin;
}

function isAppointmentsTableMissing(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  if ("code" in error && error.code === "42P01" && "message" in error) {
    return typeof error.message === "string" &&
      error.message.toLowerCase().includes('relation "appointments" does not exist');
  }
  return "cause" in error && isAppointmentsTableMissing(error.cause);
}
