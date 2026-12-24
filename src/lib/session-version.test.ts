import assert from "node:assert/strict";
import test from "node:test";
import { isSessionVersionCurrent } from "./session-version.ts";

test("acepta el token con la versión de sesión vigente", () => {
  assert.equal(isSessionVersionCurrent(3, 3), true);
});

test("rechaza las versiones de sesión antiguas o ausentes", () => {
  assert.equal(isSessionVersionCurrent(2, 3), false);
  assert.equal(isSessionVersionCurrent(undefined, 0), false);
  assert.equal(isSessionVersionCurrent("3", 3), false);
});
