export const scheduledAppointmentStatuses = ["PROGRAMADA", "CONFIRMADA"] as const;
const scheduledStatusSet: ReadonlySet<string> = new Set(scheduledAppointmentStatuses);

export function isScheduledAppointmentStatus(
  status: string,
): status is (typeof scheduledAppointmentStatuses)[number] {
  return scheduledStatusSet.has(status);
}

export type AppointmentInterval = {
  id: string;
  startsAt: Date | string;
  endsAt: Date | string;
  status: string;
};

function time(value: Date | string) {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

export function findOverlappingAppointments<T extends AppointmentInterval>(
  candidate: Pick<AppointmentInterval, "startsAt" | "endsAt">,
  existing: T[],
  excludeId?: string,
) {
  const startsAt = time(candidate.startsAt);
  const endsAt = time(candidate.endsAt);

  if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) {
    throw new RangeError("El intervalo de la cita no es válido.");
  }

  return existing.filter((appointment) => {
    if (
      appointment.id === excludeId ||
      !isScheduledAppointmentStatus(appointment.status)
    ) {
      return false;
    }

    return time(appointment.startsAt) < endsAt && time(appointment.endsAt) > startsAt;
  });
}
