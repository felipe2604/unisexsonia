import { mkdir, open, unlink } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { MAX_BACKUP_BYTES, type Backup } from "./backup-format.ts";

export async function backupBeforeMigration(options: {
  directory: string;
  exportData: () => Promise<Backup>;
  migrate: () => Promise<void>;
}) {
  const backup = await options.exportData();
  const content = JSON.stringify(backup);
  if (Buffer.byteLength(content) > MAX_BACKUP_BYTES) throw new Error("La copia supera el límite de 20 MiB; migración cancelada.");
  await mkdir(options.directory, { recursive: true, mode: 0o700 });
  const filename = join(options.directory, `before-migrate-${new Date().toISOString().replaceAll(/[:.]/g, "-")}-${randomUUID()}.json`);
  const file = await open(filename, "wx", 0o600);
  try {
    await file.writeFile(content, "utf8");
    await file.sync();
  } catch (error) {
    await file.close();
    await unlink(filename);
    throw error;
  }
  await file.close();
  console.log(`Copia previa guardada: ${filename}. Contiene datos sensibles y hashes de contraseñas.`);
  await options.migrate();
  return filename;
}
