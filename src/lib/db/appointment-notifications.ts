import { and, asc, eq, inArray, isNull, not, or, sql } from "drizzle-orm";
import { appointmentNotificationReasons } from "@/lib/appointment-notifications";
import { db } from "@/lib/db";
import { appointments, clients, operationLines, operations, services } from "@/lib/db/schema";

export async function getAppointmentNotifications() {
  const hasService = sql<boolean>`exists (
    select 1 from ${operationLines}
    where ${operationLines.operationId} = ${appointments.operationId}
      and ${operationLines.serviceId} = ${appointments.serviceId}
  )`;
  const records = await db.select({
    id: appointments.id,
    startsAt: appointments.startsAt,
    status: appointments.status,
    operationStatus: operations.status,
    clientFirstName: clients.firstName,
    clientLastName: clients.lastName,
    serviceName: services.name,
    hasService,
  }).from(appointments)
    .innerJoin(clients, eq(appointments.clientId, clients.id))
    .innerJoin(services, eq(appointments.serviceId, services.id))
    .leftJoin(operations, eq(appointments.operationId, operations.id))
    .where(and(
      inArray(appointments.status, ["PROGRAMADA", "CONFIRMADA"]),
      sql`${appointments.startsAt} >= (date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid')`,
      or(eq(appointments.status, "PROGRAMADA"), isNull(appointments.operationId), eq(operations.status, "CANCELADA"), not(hasService)),
    ))
    .orderBy(asc(appointments.startsAt), asc(appointments.id));

  return records.flatMap((record) => {
    if (record.status !== "PROGRAMADA" && record.status !== "CONFIRMADA") return [];
    const reasons = appointmentNotificationReasons(record.status, record.operationStatus, record.hasService);
    return reasons.length ? [{
      id: record.id,
      startsAt: record.startsAt,
      clientName: `${record.clientFirstName} ${record.clientLastName ?? ""}`.trim(),
      serviceName: record.serviceName,
      reasons,
    }] : [];
  });
}
