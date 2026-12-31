import type { AppointmentStatus } from "./validation/appointment.ts";

type OperationStatus = "ABIERTA" | "PENDIENTE_COBRO" | "COBRADA" | "CANCELADA";

export function confirmationOperationAction(
  status: OperationStatus | null,
  hasService: boolean,
): "create" | "add" | "existing" | "locked" {
  if (!status || status === "CANCELADA") return "create";
  if (hasService) return "existing";
  return status === "ABIERTA" ? "add" : "locked";
}

export function appointmentOperationAction(
  appointmentStatus: AppointmentStatus,
  operationStatus: OperationStatus | null,
): "create" | "existing" | "paid" | "closed" {
  if (operationStatus === "ABIERTA" || operationStatus === "PENDIENTE_COBRO") return "existing";
  if (operationStatus === "COBRADA") return "paid";
  if (appointmentStatus === "CANCELADA" || appointmentStatus === "NO_PRESENTADO") return "closed";
  return "create";
}
