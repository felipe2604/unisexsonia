import assert from "node:assert/strict";
import test from "node:test";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { is } from "drizzle-orm";
import * as appSchema from "./db/schema.ts";
import {
  assertCompatible, assertSameOrigin, BACKUP_TABLES, BackupError, MAX_BACKUP_BYTES,
  parseBackup, readBackupRequest, schemaVersion, type Backup, type BackupSchema,
} from "./backup-format.ts";

function fixture(): Backup {
  const schema: BackupSchema = [{
    table: "clients",
    columns: [
      { name: "id", type: "uuid", nullable: false, default: null },
      { name: "first_name", type: "character varying(100)", nullable: false, default: null },
    ],
    constraints: [], indexes: [],
  }];
  return {
    format: "unisexsonia-backup", formatVersion: 1, createdAt: "2026-12-24T00:00:00.000Z",
    schema, schemaVersion: schemaVersion(schema), migrations: [{ hash: "migration", createdAt: "123" }],
    tables: { clients: [{ id: "00000000-0000-0000-0000-000000000001", first_name: "Ana" }] },
  };
}

test("backup allowlist covers every application table and no provider tables", () => {
  const names = Object.values(appSchema).filter((table) => is(table, PgTable)).map((table) => getTableConfig(table).name).sort();
  assert.deepEqual([...BACKUP_TABLES].sort(), names);
  assert.ok(BACKUP_TABLES.every((table) => !table.includes("neon_auth")));
});

test("round-trips backup metadata and rejects incompatible schema/history", () => {
  const data = fixture();
  assert.deepEqual(parseBackup(JSON.stringify(data)), data);
  assertCompatible(data, data.schema, data.migrations);
  assert.throws(() => assertCompatible(data, data.schema, []), /incompatibles/);
  assert.throws(() => assertCompatible(data, [], data.migrations), /incompatibles/);
});

test("rejects malformed, oversized, unexpected tables/columns, duplicate IDs and invalid types", () => {
  assert.throws(() => parseBackup("{"), /JSON/);
  assert.throws(() => parseBackup(" ".repeat(MAX_BACKUP_BYTES + 1)), /límite/);
  for (const mutate of [
    (data: Backup) => { data.formatVersion = 2 as 1; },
    (data: Backup) => { data.tables.neon_auth = []; },
    (data: Backup) => { data.tables.clients[0].password = "extra"; },
    (data: Backup) => { data.tables.clients.push({ ...data.tables.clients[0] }); },
    (data: Backup) => { data.tables.clients[0].first_name = 123; },
    (data: Backup) => { data.tables.clients[0].first_name = null; },
    (data: Backup) => { data.schemaVersion = "wrong"; },
    (data: Backup) => { delete data.tables.clients; },
  ]) {
    const data = fixture();
    mutate(data);
    assert.throws(() => parseBackup(JSON.stringify(data)), BackupError);
  }
  assert.throws(() => parseBackup(JSON.stringify(fixture()).replace('"Ana"', '{"__proto__":{}}')), /claves/);
  assert.throws(() => parseBackup(JSON.stringify(fixture()).replace('"Ana"', "[".repeat(45) + "null" + "]".repeat(45))), /anidadas/);
});

test("same-origin validation rejects absent, opaque, malformed, foreign and cross-site origins", () => {
  const request = (origin?: string, site?: string) => new Request("https://salon.example/api/backups/import", {
    headers: { ...(origin ? { Origin: origin } : {}), ...(site ? { "Sec-Fetch-Site": site } : {}) },
  });
  assert.doesNotThrow(() => assertSameOrigin(request("https://salon.example")));
  for (const origin of [undefined, "null", "broken", "https://evil.example", "https://salon.example/path"]) {
    assert.throws(() => assertSameOrigin(request(origin)), /Origen/);
  }
  assert.throws(() => assertSameOrigin(request("https://salon.example", "cross-site")), /Origen/);
});

test("bounded request reader validates MIME, UTF-8 and streaming bytes without Content-Length", async () => {
  const request = (body: BodyInit, headers = { "Content-Type": "application/json" }) =>
    new Request("https://salon.example/api/backups/import", { method: "POST", headers, body });
  assert.equal(await readBackupRequest(request('{"ok":true}')), '{"ok":true}');
  await assert.rejects(readBackupRequest(request("{}", { "Content-Type": "text/plain" })), /JSON/);
  await assert.rejects(readBackupRequest(request(new Uint8Array([0xff]))), /UTF-8/);
  await assert.rejects(readBackupRequest(request(new Uint8Array(MAX_BACKUP_BYTES + 1))), /límite/);
});
