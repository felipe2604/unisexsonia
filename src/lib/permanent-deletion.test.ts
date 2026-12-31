import assert from "node:assert/strict";
import test from "node:test";
import { deleteUnreferencedRecord } from "./permanent-deletion.ts";

function store(record: { protected: boolean } | null, referenced: boolean) {
  const calls: string[] = [];
  return {
    calls,
    adapter: {
      lock: async () => { calls.push("lock"); return record; },
      hasReferences: async () => { calls.push("references"); return referenced; },
      remove: async () => { calls.push("remove"); },
      audit: async () => { calls.push("audit"); },
    },
  };
}

test("elimina y registra solo después de comprobar las referencias", async () => {
  const sample = store({ protected: false }, false);
  assert.equal(await deleteUnreferencedRecord(sample.adapter), "deleted");
  assert.deepEqual(sample.calls, ["lock", "references", "remove", "audit"]);
});

test("conserva registros protegidos, inexistentes o relacionados", async () => {
  for (const [record, referenced, result, calls] of [
    [null, false, "not_found", ["lock"]],
    [{ protected: true }, false, "protected", ["lock"]],
    [{ protected: false }, true, "referenced", ["lock", "references"]],
  ] as const) {
    const sample = store(record, referenced);
    assert.equal(await deleteUnreferencedRecord(sample.adapter), result);
    assert.deepEqual(sample.calls, calls);
  }
});

test("propaga fallos al eliminar y no registra una eliminación fallida", async () => {
  const sample = store({ protected: false }, false);
  sample.adapter.remove = async () => { throw new Error("database error"); };
  await assert.rejects(deleteUnreferencedRecord(sample.adapter), /database error/);
  assert.deepEqual(sample.calls, ["lock", "references"]);
});
