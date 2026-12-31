import { appointments, clients, operations, services } from "@/lib/db/schema";

export const appointmentFields = {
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
};
