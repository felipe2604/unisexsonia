import assert from "node:assert/strict";
import test from "node:test";
import { findOverlappingAppointments } from "./appointment-overlap.ts";

const existing = [
  {
    id: "scheduled",
    startsAt: "2026-12-24T10:00:00.000Z",
    endsAt: "2026-12-24T10:45:00.000Z",
    status: "PROGRAMADA",
  },
  {
    id: "confirmed",
    startsAt: "2026-12-24T11:00:00.000Z",
    endsAt: "2026-12-24T11:30:00.000Z",
    status: "CONFIRMADA",
  },
  {
    id: "cancelled",
    startsAt: "2026-12-24T10:15:00.000Z",
    endsAt: "2026-12-24T10:50:00.000Z",
    status: "CANCELADA",
  },
];

test("detecta las citas activas que se solapan parcialmente", () => {
  const conflicts = findOverlappingAppointments(
    { startsAt: "2026-12-24T10:30:00.000Z", endsAt: "2026-12-24T11:15:00.000Z" },
    existing,
  );

  assert.deepEqual(conflicts.map(({ id }) => id), ["scheduled", "confirmed"]);
});

test("no considera solapamiento si las citas son consecutivas ni incluye canceladas", () => {
  const conflicts = findOverlappingAppointments(
    { startsAt: "2026-12-24T10:45:00.000Z", endsAt: "2026-12-24T11:00:00.000Z" },
    existing,
  );

  assert.deepEqual(conflicts, []);
});

test("excluye la propia cita al comprobar una edición", () => {
  const conflicts = findOverlappingAppointments(
    { startsAt: "2026-12-24T10:00:00.000Z", endsAt: "2026-12-24T10:45:00.000Z" },
    existing,
    "scheduled",
  );

  assert.deepEqual(conflicts, []);
});
