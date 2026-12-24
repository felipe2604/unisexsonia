import { createHash } from "node:crypto";

export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;
export const MAX_BACKUP_ROWS = 100_000;
export const BACKUP_TABLES = [
  "users", "appointment_preferences", "clients", "tax_rates", "service_categories", "services",
  "service_bundles", "service_bundle_lines", "products", "service_product_usages",
  "operations", "appointments", "operation_lines", "inventory_movements",
  "cash_registers", "cash_movements", "payments", "invoice_series",
  "invoices", "invoice_lines", "business_settings", "audit_log",
] as const;

export type BackupRow = Record<string, unknown>;
export type BackupSchema = { table: string; columns: { name: string; type: string; nullable: boolean; default: string | null; enumValues?: string[] }[]; constraints: string[]; indexes: string[] }[];
export type Backup = {
  format: "unisexsonia-backup";
  formatVersion: 1;
  createdAt: string;
  schema: BackupSchema;
  schemaVersion: string;
  migrations: { hash: string; createdAt: string }[];
  tables: Record<string, BackupRow[]>;
};

export class BackupError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "BackupError";
    this.status = status;
  }
}

export function primaryKey(table: string) {
  return table === "appointment_preferences" ? "user_id" : "id";
}

export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function schemaVersion(schema: BackupSchema): string {
  return createHash("sha256").update(canonical(schema)).digest("hex");
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function parseBackup(text: string): Backup {
  if (Buffer.byteLength(text, "utf8") > MAX_BACKUP_BYTES) throw new BackupError("La copia supera el límite de 20 MiB.", 413);
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new BackupError("El archivo no contiene JSON válido."); }
  // Bound nesting before recursive canonicalization or database JSON conversion.
  let nodes = 0;
  function checkStructure(item: unknown, depth: number) {
    if (depth > 40 || ++nodes > 3_000_000) throw new BackupError("El archivo contiene estructuras demasiado complejas o anidadas.");
    if (item && typeof item === "object") {
      if (Array.isArray(item)) {
        for (const child of item) checkStructure(child, depth + 1);
      } else {
        for (const key in item) {
          if (["__proto__", "prototype", "constructor"].includes(key)) throw new BackupError("El archivo contiene claves no permitidas.");
          checkStructure((item as Record<string, unknown>)[key], depth + 1);
        }
      }
    }
  }
  checkStructure(value, 0);
  if (!object(value) || value.format !== "unisexsonia-backup" || value.formatVersion !== 1 ||
      typeof value.createdAt !== "string" || !Number.isFinite(Date.parse(value.createdAt)) ||
      typeof value.schemaVersion !== "string" || !Array.isArray(value.schema) ||
      !Array.isArray(value.migrations) || !object(value.tables) ||
      Object.keys(value).sort().join(",") !== "createdAt,format,formatVersion,migrations,schema,schemaVersion,tables") {
    throw new BackupError("Formato o versión de copia no compatible.");
  }
  for (const migration of value.migrations) {
    if (!object(migration) || typeof migration.hash !== "string" || typeof migration.createdAt !== "string" ||
        Object.keys(migration).sort().join(",") !== "createdAt,hash") throw new BackupError("Historial de migraciones no válido.");
  }
  if (value.schema.length > BACKUP_TABLES.length) throw new BackupError("Esquema no válido.");
  const names = new Set<string>();
  for (const table of value.schema) {
    if (!object(table) || typeof table.table !== "string" || !BACKUP_TABLES.includes(table.table as typeof BACKUP_TABLES[number]) ||
        names.has(table.table) || !Array.isArray(table.columns) || !table.columns.length || table.columns.length > 100 ||
        !Array.isArray(table.constraints) || !table.constraints.every((v) => typeof v === "string") ||
        !Array.isArray(table.indexes) || !table.indexes.every((v) => typeof v === "string")) throw new BackupError("Esquema no válido.");
    names.add(table.table);
    const columns = new Set<string>();
    for (const column of table.columns) {
      if (!object(column) || typeof column.name !== "string" || !/^[a-z][a-z0-9_]*$/.test(column.name) ||
          columns.has(column.name) || typeof column.type !== "string" || typeof column.nullable !== "boolean" ||
          (column.default !== null && typeof column.default !== "string") ||
          (column.enumValues !== undefined && (!Array.isArray(column.enumValues) || !column.enumValues.every((v) => typeof v === "string")))) throw new BackupError("Columnas no válidas.");
      columns.add(column.name);
    }
  }
  if (Object.keys(value.tables).sort().join(",") !== [...names].sort().join(",")) throw new BackupError("Faltan tablas o hay tablas no permitidas.");
  let count = 0;
  for (const table of value.schema as BackupSchema) {
    const rows = value.tables[table.table];
    if (!Array.isArray(rows) || (count += rows.length) > MAX_BACKUP_ROWS) throw new BackupError("Demasiados registros o tablas no válidas.");
    const ids = new Set<string>();
    for (const row of rows) {
      const key = object(row) ? row[primaryKey(table.table)] : null;
      if (!object(row) || typeof key !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key) ||
          ids.has(key.toLowerCase()) ||
          Object.keys(row).sort().join(",") !== table.columns.map((c) => c.name).sort().join(",")) throw new BackupError(`Registros o identificadores no válidos en ${table.table}.`);
      ids.add(key.toLowerCase());
      for (const column of table.columns) {
        const item = row[column.name];
        if (item === null) {
          if (!column.nullable) throw new BackupError(`Campo obligatorio vacío en ${table.table}.${column.name}.`);
        } else if (column.type === "boolean" ? typeof item !== "boolean"
          : column.type === "integer" ? !Number.isInteger(item) || Number(item) < -2147483648 || Number(item) > 2147483647
          : typeof item !== "string") {
          throw new BackupError(`Tipo de dato no válido en ${table.table}.${column.name}.`);
        }
        if (column.type === "jsonb" && item !== null) {
          try { JSON.parse(String(item)); } catch { throw new BackupError(`JSON no válido en ${table.table}.${column.name}.`); }
        }
      }
    }
  }
  const backup = value as Backup;
  if (schemaVersion(backup.schema) !== backup.schemaVersion) throw new BackupError("La versión del esquema no coincide con su contenido.");
  return backup;
}

export function assertCompatible(backup: Backup, schema: BackupSchema, migrations: Backup["migrations"]) {
  if (backup.schemaVersion !== schemaVersion(schema) || canonical(backup.schema) !== canonical(schema) ||
      canonical(backup.migrations) !== canonical(migrations)) {
    throw new BackupError("Esquema o migraciones incompatibles. Usa una instalación con exactamente la misma versión.", 409);
  }
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  try {
    if (!origin || new URL(origin).origin !== new URL(request.url).origin ||
        new URL(origin).origin !== origin ||
        request.headers.get("sec-fetch-site") === "cross-site") throw new Error();
  } catch {
    throw new BackupError("Origen no válido.", 403);
  }
}

export async function readBackupRequest(request: Request): Promise<string> {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json" ||
      (request.headers.get("content-encoding") && request.headers.get("content-encoding") !== "identity")) {
    throw new BackupError("Envía un archivo JSON sin comprimir.", 415);
  }
  const length = request.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || Number(length) > MAX_BACKUP_BYTES)) throw new BackupError("La copia supera el límite de 20 MiB.", 413);
  if (!request.body) throw new BackupError("El archivo está vacío.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BACKUP_BYTES) {
        await reader.cancel();
        throw new BackupError("La copia supera el límite de 20 MiB.", 413);
      }
      chunks.push(value);
    }
    try { return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)); }
    catch { throw new BackupError("El archivo no es UTF-8 válido."); }
  } finally { reader.releaseLock(); }
}
