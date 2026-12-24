import assert from "node:assert/strict";
import test from "node:test";
import { addToast, dismissToast } from "./toasts.ts";

test("evita notificaciones duplicadas sin mezclar éxito y error", () => {
  const success = { type: "success", message: "Guardado" } as const;
  const error = { type: "error", message: "Guardado" } as const;
  const first = addToast([], success);
  assert.strictEqual(addToast(first, { ...success }), first);
  assert.deepEqual(addToast(first, error), [success, error]);
});

test("permite volver a mostrar una notificación después de cerrarla", () => {
  const toast = { type: "success", message: "Guardado" } as const;
  const dismissed = dismissToast(addToast([], toast), toast);
  assert.deepEqual(dismissed, []);
  assert.deepEqual(addToast(dismissed, toast), [toast]);
});
