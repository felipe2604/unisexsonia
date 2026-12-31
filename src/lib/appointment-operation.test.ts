import assert from "node:assert/strict";
import test from "node:test";
import { appointmentOperationAction } from "./appointment-operation.ts";

test("una cita reutiliza la operación abierta o pendiente, incluso si se cerró la cita", () => {
  assert.equal(appointmentOperationAction("CONFIRMADA", "ABIERTA"), "existing");
  assert.equal(appointmentOperationAction("COMPLETADA", "PENDIENTE_COBRO"), "existing");
  assert.equal(appointmentOperationAction("CANCELADA", "ABIERTA"), "existing");
});

test("una operación cobrada no se duplica; una cancelada puede sustituirse si la cita lo permite", () => {
  assert.equal(appointmentOperationAction("COMPLETADA", "COBRADA"), "paid");
  assert.equal(appointmentOperationAction("CONFIRMADA", "CANCELADA"), "create");
  assert.equal(appointmentOperationAction("CANCELADA", "CANCELADA"), "closed");
  assert.equal(appointmentOperationAction("NO_PRESENTADO", null), "closed");
  assert.equal(appointmentOperationAction("PROGRAMADA", null), "create");
});
