export type AppointmentNotificationReason = "unconfirmed" | "no-operation" | "no-service";

export const APPOINTMENTS_CHANGED_EVENT = "appointments-changed";

export type AppointmentNotification = {
  id: string;
  startsAt: string;
  clientName: string;
  serviceName: string;
  reasons: AppointmentNotificationReason[];
};

export function appointmentNotificationReasons(
  status: "PROGRAMADA" | "CONFIRMADA",
  operationStatus: "ABIERTA" | "PENDIENTE_COBRO" | "COBRADA" | "CANCELADA" | null,
  hasService: boolean,
): AppointmentNotificationReason[] {
  const reasons: AppointmentNotificationReason[] = [];
  if (status === "PROGRAMADA") reasons.push("unconfirmed");
  if (!operationStatus || operationStatus === "CANCELADA") {
    reasons.push("no-operation");
  } else if (!hasService) {
    reasons.push("no-service");
  }
  return reasons;
}
