import { z } from "zod";

export const appointmentInputSchema = z.object({
  clientId: z.uuid("Selecciona un cliente"),
  serviceId: z.uuid("Selecciona un servicio"),
  startsAt: z.iso.datetime({ offset: true }),
  durationMinutes: z.number().int().min(1).max(1440),
  notes: z.string().trim().max(2000).optional(),
  confirmOverlap: z.boolean().default(false),
});

export const appointmentStatusSchema = z.enum([
  "PROGRAMADA",
  "CONFIRMADA",
  "COMPLETADA",
  "CANCELADA",
  "NO_PRESENTADO",
]);

export type AppointmentStatus = z.infer<typeof appointmentStatusSchema>;

export const appointmentStatusUpdateSchema = z.object({
  status: z.enum(["CONFIRMADA", "COMPLETADA", "CANCELADA", "NO_PRESENTADO"]),
});
