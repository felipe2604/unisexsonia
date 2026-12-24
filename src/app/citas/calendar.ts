import type { AppointmentView } from "../../lib/validation/appointment-preference";

export function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date: Date, amount: number) {
  const result = startOfDay(date);
  result.setDate(result.getDate() + amount);
  return result;
}

export function startOfWeek(date: Date) {
  const result = startOfDay(date);
  result.setDate(result.getDate() - ((result.getDay() + 6) % 7));
  return result;
}

export function getRange(date: Date, view: AppointmentView) {
  const from = view === "day" ? startOfDay(date) : view === "week"
    ? startOfWeek(date) : new Date(date.getFullYear(), date.getMonth(), 1);
  const to = view === "month"
    ? new Date(date.getFullYear(), date.getMonth() + 1, 1)
    : addDays(from, view === "day" ? 1 : 7);
  return { from: from.toISOString(), to: to.toISOString() };
}

export function moveCalendarDate(date: Date, view: AppointmentView, amount: number) {
  if (view !== "month") return addDays(date, amount * (view === "day" ? 1 : 7));
  const first = new Date(date.getFullYear(), date.getMonth() + amount, 1);
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return new Date(first.getFullYear(), first.getMonth(), Math.min(date.getDate(), lastDay));
}

export function monthGrid(date: Date): (Date | null)[] {
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const count = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const cells = Math.ceil((offset + count) / 7) * 7;
  return Array.from({ length: cells }, (_, index) =>
    index < offset || index >= offset + count ? null : addDays(first, index - offset));
}

export function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
