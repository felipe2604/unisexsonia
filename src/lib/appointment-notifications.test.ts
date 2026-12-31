import assert from "node:assert/strict";
import test from "node:test";
import { appointmentNotificationReasons } from "./appointment-notifications.ts";

test("agrupa los avisos de una cita sin duplicar la ausencia de operación y servicio", () => {
  assert.deepEqual(appointmentNotificationReasons("PROGRAMADA", null, false), ["unconfirmed", "no-operation"]);
  assert.deepEqual(appointmentNotificationReasons("CONFIRMADA", "CANCELADA", true), ["no-operation"]);
  assert.deepEqual(appointmentNotificationReasons("PROGRAMADA", "ABIERTA", false), ["unconfirmed", "no-service"]);
  assert.deepEqual(appointmentNotificationReasons("CONFIRMADA", "PENDIENTE_COBRO", false), ["no-service"]);
  assert.deepEqual(appointmentNotificationReasons("CONFIRMADA", "COBRADA", true), []);
});
