import assert from "node:assert/strict";
import test from "node:test";
import { visibleRecords } from "./active-records.ts";

test("muestra solo activos por defecto y todos al incluir inactivos", () => {
  const records = [{ id: "active", active: true }, { id: "inactive", active: false }];
  assert.deepEqual(visibleRecords(records, false).map((record) => record.id), ["active"]);
  assert.deepEqual(visibleRecords(records, true).map((record) => record.id), ["active", "inactive"]);
  assert.deepEqual(visibleRecords([{ id: "inactive", active: false }], false), []);
});
