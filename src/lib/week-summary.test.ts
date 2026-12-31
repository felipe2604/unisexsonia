import assert from "node:assert/strict";
import test from "node:test";
import { mondayOfWeek } from "./week-summary.ts";

test("la semana empieza el lunes incluso en domingo y al cambiar de año", () => {
  assert.equal(mondayOfWeek("2026-12-28"), "2026-12-28");
  assert.equal(mondayOfWeek("2027-01-03"), "2026-12-28");
  assert.equal(mondayOfWeek("2027-01-04"), "2027-01-04");
});
