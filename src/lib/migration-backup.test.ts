import assert from "node:assert/strict";
import test from "node:test";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { backupBeforeMigration } from "./migration-backup.ts";
import { schemaVersion, type Backup } from "./backup-format.ts";

const data: Backup = {
  format: "unisexsonia-backup", formatVersion: 1, createdAt: "2026-12-24T00:00:00Z",
  schema: [], schemaVersion: schemaVersion([]), migrations: [], tables: {},
};

test("migration starts only after a complete backup exists; a failed migration retains it", async () => {
  const directory = join(process.cwd(), "backups", `test-${randomUUID()}`);
  try {
    let called = false;
    await assert.rejects(backupBeforeMigration({
      directory, exportData: async () => data,
      migrate: async () => {
        const files = await readdir(directory);
        assert.equal(files.length, 1);
        assert.match(files[0], /^before-migrate-.*\.json$/);
        assert.deepEqual(JSON.parse(await readFile(join(directory, files[0]), "utf8")), data);
        called = true;
        throw new Error("migration failed");
      },
    }), /migration failed/);
    assert.equal(called, true);
    assert.equal((await readdir(directory)).length, 1);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("export failure and unwritable destination never launch migration", async () => {
  const directory = join(process.cwd(), "backups", `test-${randomUUID()}`);
  let called = false;
  const migrate = async () => { called = true; };
  await assert.rejects(backupBeforeMigration({
    directory, exportData: async () => { throw new Error("backup failed"); }, migrate,
  }), /backup failed/);
  await mkdir(join(process.cwd(), "backups"), { recursive: true });
  try {
    await writeFile(directory, "not a directory");
    await assert.rejects(backupBeforeMigration({ directory, exportData: async () => data, migrate }));
    assert.equal(called, false);
  } finally { await rm(directory, { force: true }); }
});
