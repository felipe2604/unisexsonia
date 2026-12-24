import assert from "node:assert/strict";
import test from "node:test";
import type { Sql } from "postgres";
import { directDatabaseUrl, exportBackup, mergeBackup } from "./db/backup.ts";
import { parseBackup, schemaVersion, type Backup, type BackupRow } from "./backup-format.ts";

const first = "00000000-0000-0000-0000-000000000001";
const second = "00000000-0000-0000-0000-000000000002";
const schema: Backup["schema"] = [{
  table: "clients",
  columns: [{ name: "id", type: "uuid", nullable: false, default: null }, { name: "first_name", type: "text", nullable: false, default: null }],
  constraints: [], indexes: [],
}];
const backup = (rows: BackupRow[]): Backup => ({
  format: "unisexsonia-backup", formatVersion: 1, createdAt: new Date().toISOString(),
  schema, schemaVersion: schemaVersion(schema), migrations: [], tables: { clients: rows },
});

test("prefers an explicit unpooled URL and safely derives one from a pooled host", () => {
  const pooled = "postgres://salon:password@ep-example-pooler.region.aws.neon.tech/salon?sslmode=require";
  assert.equal(new URL(directDatabaseUrl(pooled)).hostname, "ep-example.region.aws.neon.tech");
  assert.equal(directDatabaseUrl(pooled, "postgresql://direct.example/db"), "postgresql://direct.example/db");
  assert.throws(() => directDatabaseUrl(undefined), /Falta DATABASE_URL/);
});

function database(initial: BackupRow[] = [], failure?: string) {
  let committed = structuredClone(initial);
  const statements: string[] = [];
  const client = {
    begin: async (_options: string, callback: (tx: unknown) => Promise<unknown>) => {
      const working = structuredClone(committed);
      const tx = Object.assign(async (strings: TemplateStringsArray, ...params: unknown[]) => {
        const query = strings.join("?");
        if (query.includes("pg_attribute")) return params[0] === "clients" ? schema[0].columns : [];
        if (query.includes("pg_constraint") || query.includes("pg_indexes")) return [];
        if (query.includes("to_regclass")) return [{ present: false }];
        return [];
      }, {
        unsafe: async (query: string, params: string[] = []) => {
          statements.push(query);
          if (query.startsWith("LOCK")) return [];
          if (query.startsWith("SELECT")) return working.filter((row) => row.id === params[0]).map((row) => ({ row }));
          if (query.startsWith("INSERT")) {
            if (failure) throw Object.assign(new Error("sensitive database detail"), { code: failure });
            working.push(JSON.parse(params[0]));
            return [];
          }
          throw new Error("Unexpected query");
        },
      });
      const result = await callback(tx);
      committed = working;
      return result;
    },
  } as unknown as Sql;
  return { client, rows: () => committed, statements };
}

test("merge inserts missing records, skips identical IDs and never updates/deletes", async () => {
  const row = { id: first, first_name: "Ana" };
  const db = database([row]);
  const result = await mergeBackup(db.client, backup([row, { id: second, first_name: "Eva" }]));
  assert.equal(result.inserted, 1);
  assert.equal(result.skipped, 1);
  assert.equal(db.rows().length, 2);
  assert.ok(db.statements[0].startsWith("LOCK TABLE"));
  assert.ok(db.statements.every((sql) => !/\b(UPDATE|DELETE|TRUNCATE|ON CONFLICT)\b/.test(sql)));
});

test("changed same-ID data rolls back earlier inserts", async () => {
  const row = { id: first, first_name: "Ana" };
  const db = database([row]);
  await assert.rejects(mergeBackup(db.client, backup([{ id: second, first_name: "Eva" }, { ...row, first_name: "Changed" }])), /datos diferentes/);
  assert.deepEqual(db.rows(), [row]);
});

test("unique/FK/constraint failures and concurrent writes report safe conflicts with rollback", async () => {
  for (const code of ["23505", "23503", "23514", "40001", "55P03"]) {
    const db = database([], code);
    await assert.rejects(mergeBackup(db.client, backup([{ id: first, first_name: "Ana" }])), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.ok(!error.message.includes("sensitive"));
      return true;
    });
    assert.deepEqual(db.rows(), []);
  }
});

test("incompatible metadata fails before inserting", async () => {
  const db = database();
  const data = backup([{ id: first, first_name: "Ana" }]);
  data.migrations = [{ hash: "different", createdAt: "1" }];
  await assert.rejects(mergeBackup(db.client, data), /incompatibles/);
  assert.deepEqual(db.rows(), []);
});

test("export uses a consistent read-only snapshot and preserves numeric/JSON precision as text", async () => {
  const columns = [...schema[0].columns,
    { name: "amount", type: "numeric(20,2)", nullable: false, default: null },
    { name: "snapshot", type: "jsonb", nullable: true, default: null },
  ];
  const row = { id: first, first_name: "Ana", amount: "999999999999999999.12", snapshot: '{"amount":999999999999999999.12}' };
  const queries: string[] = [];
  const client = {
    begin: async (options: string, callback: (tx: unknown) => Promise<unknown>) => {
      assert.equal(options, "isolation level repeatable read read only");
      const tx = Object.assign(async (strings: TemplateStringsArray, ...params: unknown[]) => {
        const query = strings.join("?");
        if (query.includes("pg_attribute")) return params[0] === "clients" ? columns : [];
        if (query.includes("to_regclass")) return [{ present: false }];
        return [];
      }, {
        unsafe: (query: string) => {
          queries.push(query);
          return {
            cursor: async function* () { yield [{ row }]; },
          };
        },
      });
      return callback(tx);
    },
  } as unknown as Sql;
  const result = await exportBackup(client);
  assert.deepEqual(parseBackup(JSON.stringify(result)).tables.clients, [row]);
  assert.ok(queries[0].includes('"amount"::text'));
  assert.ok(queries[0].includes('"snapshot"::text'));
  assert.ok(!queries.join("").includes("neon_auth"));
});
