import assert from "node:assert/strict";
import test from "node:test";
import { dateKey, getRange, monthGrid, moveCalendarDate } from "../app/citas/calendar.ts";
import { appointmentPreferenceSchema } from "./validation/appointment-preference.ts";

test("la cuadrícula del mes incluye todos los días, alineados desde el lunes", () => {
  const cells = monthGrid(new Date(2026, 1, 15));
  assert.equal(cells.length, 35);
  assert.equal(cells.slice(0, 6).every((day) => day === null), true);
  assert.equal(dateKey(cells[6]!), "2026-02-01");
  assert.equal(dateKey(cells[33]!), "2026-02-28");
  assert.equal(cells[34], null);
  assert.equal(monthGrid(new Date(2024, 1, 1)).filter(Boolean).length, 29);
  assert.equal(monthGrid(new Date(2026, 2, 1)).length, 42);
});

test("los límites mensuales permanecen en medianoche local durante el cambio horario", () => {
  const range = getRange(new Date(2026, 2, 29), "month");
  assert.equal(dateKey(new Date(range.from)), "2026-03-01");
  assert.equal(dateKey(new Date(range.to)), "2026-04-01");
  assert.equal(new Date(range.from).getHours(), 0);
  assert.equal(new Date(range.to).getHours(), 0);
});

test("los intervalos usan límites locales exclusivos para día, semana y mes", () => {
  const date = new Date(2026, 11, 31, 12);
  const check = (view: "day" | "week" | "month", from: string, to: string) => {
    const range = getRange(date, view);
    assert.equal(dateKey(new Date(range.from)), from);
    assert.equal(dateKey(new Date(range.to)), to);
    assert.equal(new Date(range.from).getHours(), 0);
    assert.equal(new Date(range.to).getHours(), 0);
  };
  check("day", "2026-12-31", "2027-01-01");
  check("week", "2026-12-28", "2027-01-04");
  check("month", "2026-12-01", "2027-01-01");
});

test("la navegación mensual limita el día y respeta cambios de año", () => {
  assert.equal(dateKey(moveCalendarDate(new Date(2024, 0, 31), "month", 1)), "2024-02-29");
  assert.equal(dateKey(moveCalendarDate(new Date(2026, 0, 31), "month", -1)), "2025-12-31");
  assert.equal(dateKey(moveCalendarDate(new Date(2026, 11, 31), "week", 1)), "2027-01-07");
});

test("solo acepta una vista predeterminada conocida y ningún campo adicional", () => {
  for (const defaultView of ["day", "week", "month"]) {
    assert.equal(appointmentPreferenceSchema.safeParse({ defaultView }).success, true);
  }
  for (const input of [{}, { defaultView: "year" }, { defaultView: "week", userId: "other" }, null]) {
    assert.equal(appointmentPreferenceSchema.safeParse(input).success, false);
  }
});
