import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { backupConnection, directDatabaseUrl, exportBackup } from "../src/lib/db/backup.ts";
import { backupBeforeMigration } from "../src/lib/migration-backup.ts";

const require = createRequire(import.meta.url);
const { loadEnvConfig } = require("@next/env") as typeof import("@next/env");
loadEnvConfig(process.cwd());

async function main() {
  const url = directDatabaseUrl(process.env.DATABASE_URL, process.env.DATABASE_URL_UNPOOLED);
  const stateDirectory = process.env.LOCALAPPDATA ?? process.env.XDG_STATE_HOME ?? join(homedir(), ".local", "state");
  const backupDirectory = process.env.APP_BACKUP_DIR
    ? resolve(process.env.APP_BACKUP_DIR)
    : join(stateDirectory, "peluqueria-unisex-sonia", "backups");
  await backupBeforeMigration({
    directory: backupDirectory,
    exportData: async () => {
      const client = backupConnection(url);
      try { return await exportBackup(client); }
      finally { await client.end(); }
    },
    migrate: () => new Promise<void>((resolve, reject) => {
      const child = spawn(process.execPath, [join(dirname(require.resolve("drizzle-kit")), "bin.cjs"), "migrate"], { stdio: "inherit" });
      child.once("error", reject);
      child.once("exit", (code, signal) => {
        if (code === 0) resolve();
        else reject(new Error(`Drizzle terminó con ${signal ?? code}. Se conserva la copia previa.`));
      });
    }),
  });
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Migración cancelada.");
  process.exitCode = 1;
});
