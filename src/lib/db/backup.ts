import postgres, { type Sql, type TransactionSql } from "postgres";
import {
  assertCompatible, BACKUP_TABLES, BackupError, canonical, MAX_BACKUP_BYTES,
  MAX_BACKUP_ROWS, primaryKey, schemaVersion, type Backup, type BackupRow, type BackupSchema,
} from "../backup-format.ts";

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
const relation = (name: string) => `"public".${quote(name)}`;

export function directDatabaseUrl(databaseUrl?: string, unpooledUrl?: string) {
  const value = unpooledUrl || databaseUrl;
  if (!value) throw new Error("Falta DATABASE_URL. Configura PostgreSQL en el entorno.");

  const url = new URL(value);
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("La URL de base de datos no es válida.");
  }
  if (!unpooledUrl) url.hostname = url.hostname.replace(/-pooler(?=\.|$)/, "");
  return url.toString();
}

export function backupConnection(url: string) {
  return postgres(url, { prepare: false, max: 1, connect_timeout: 10, idle_timeout: 10 });
}

async function metadata(tx: TransactionSql) {
  const schema: BackupSchema = [];
  for (const table of BACKUP_TABLES) {
    const columns = await tx<BackupSchema[number]["columns"]>`
      SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type,
        NOT a.attnotnull AS nullable, pg_get_expr(d.adbin, d.adrelid) AS default,
        ARRAY(SELECT e.enumlabel FROM pg_enum e WHERE e.enumtypid = a.atttypid ORDER BY e.enumsortorder) AS "enumValues"
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
      WHERE n.nspname = 'public' AND c.relname = ${table}
        AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`;
    if (!columns.length) continue;
    const constraints = await tx<{ definition: string }[]>`
      SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
      WHERE conrelid = ${`public.${table}`}::regclass ORDER BY definition`;
    const indexes = await tx<{ definition: string }[]>`
      SELECT indexdef AS definition FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = ${table} ORDER BY indexdef`;
    schema.push({ table, columns: [...columns], constraints: constraints.map((c) => c.definition).sort(), indexes: indexes.map((i) => i.definition).sort() });
  }
  const [history] = await tx`SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS present`;
  const migrations = history.present
    ? [...await tx<Backup["migrations"]>`SELECT hash, created_at::text AS "createdAt" FROM drizzle.__drizzle_migrations ORDER BY created_at, hash`]
    : [];
  return { schema, migrations };
}

function rowExpression(table: BackupSchema[number]) {
  // Numeric and JSONB values remain strings: never round money through JS numbers.
  return `jsonb_build_object(${table.columns.map((column) => {
    const field = quote(column.name);
    const value = column.type === "boolean" || column.type === "integer" ? field : `${field}::text`;
    return `'${column.name.replaceAll("'", "''")}', ${value}`;
  }).join(",")})`;
}

async function sessionSettings(tx: TransactionSql) {
  await tx`SET LOCAL timezone = 'UTC'`;
  await tx`SET LOCAL datestyle = 'ISO, YMD'`;
  await tx`SET LOCAL statement_timeout = '60s'`;
  await tx`SET LOCAL lock_timeout = '5s'`;
}

export async function exportBackup(client: Sql): Promise<Backup> {
  const [backup] = await client.begin("isolation level repeatable read read only", async (tx) => {
    await sessionSettings(tx);
    const { schema, migrations } = await metadata(tx);
    const result: Backup = {
      format: "unisexsonia-backup", formatVersion: 1, createdAt: new Date().toISOString(),
      schema, schemaVersion: schemaVersion(schema), migrations, tables: {},
    };
    let rows = 0;
    let bytes = Buffer.byteLength(JSON.stringify(result));
    for (const table of schema) {
      result.tables[table.table] = [];
      // Fetch incrementally so an oversized database is rejected before buffering it all.
      for await (const batch of tx.unsafe(`SELECT ${rowExpression(table)} AS row FROM ${relation(table.table)} ORDER BY ${quote(primaryKey(table.table))}`).cursor(100)) {
        for (const item of batch) {
          bytes += Buffer.byteLength(JSON.stringify(item.row)) + 1;
          if (++rows > MAX_BACKUP_ROWS || bytes > MAX_BACKUP_BYTES - 1024) throw new BackupError("La copia supera el límite de 20 MiB o 100.000 registros.", 413);
          result.tables[table.table].push(item.row);
        }
      }
    }
    if (Buffer.byteLength(JSON.stringify(result)) > MAX_BACKUP_BYTES) throw new BackupError("La copia supera el límite de 20 MiB.", 413);
    return [result];
  });
  return backup;
}

export async function mergeBackup(client: Sql, backup: Backup) {
  let currentTable = "";
  try {
    const [result] = await client.begin("isolation level serializable", async (tx) => {
      await sessionSettings(tx);
      // Lock existing allowlisted relations, never names supplied by a backup.
      const before = await metadata(tx);
      if (before.schema.length) await tx.unsafe(`LOCK TABLE ${before.schema.map((table) => relation(table.table)).join(",")} IN SHARE ROW EXCLUSIVE MODE`);
      const { schema, migrations } = await metadata(tx);
      assertCompatible(backup, schema, migrations);
      let inserted = 0;
      let skipped = 0;
      const tables: Record<string, { inserted: number; skipped: number }> = {};
      for (const table of schema) {
        currentTable = table.table;
        const counts = { inserted: 0, skipped: 0 };
        tables[table.table] = counts;
        for (const row of backup.tables[table.table]) {
          const key = primaryKey(table.table);
          const existing = await tx.unsafe<{ row: BackupRow }[]>(`SELECT ${rowExpression(table)} AS row FROM ${relation(table.table)} WHERE ${quote(key)} = $1::uuid`, [String(row[key])]);
          if (existing.length) {
            if (canonical(existing[0].row) !== canonical(row)) {
              throw new BackupError(`Conflicto en ${table.table}, id ${row[key]}: ya existe con datos diferentes. No se ha importado ningún registro.`, 409);
            }
            skipped++;
            counts.skipped++;
            continue;
          }
          const columns = table.columns.map((column) => quote(column.name)).join(",");
          const values = table.columns.map((column) => column.type === "jsonb"
            ? `($1::jsonb->>'${column.name.replaceAll("'", "''")}')::jsonb`
            : quote(column.name)).join(",");
          await tx.unsafe(`INSERT INTO ${relation(table.table)} (${columns}) SELECT ${values} FROM jsonb_populate_record(NULL::${relation(table.table)}, $1::jsonb)`, [JSON.stringify(row)]);
          inserted++;
          counts.inserted++;
        }
      }
      return [{ inserted, skipped, tables }];
    });
    return result;
  } catch (error) {
    if (error instanceof BackupError) throw error;
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (["23505", "23503", "23514", "23502", "22P02", "22001", "22003", "22007", "22008"].includes(code)) {
      throw new BackupError(`Conflicto de unicidad, referencia o dato no válido en ${currentTable}. No se ha importado ningún registro; no se reasignan identificadores ni se sobrescriben datos.`, 409);
    }
    if (["40001", "40P01", "55P03", "57014"].includes(code)) {
      throw new BackupError("La base de datos está ocupada o la importación ha excedido el tiempo permitido. No se ha importado ningún registro; inténtalo en mantenimiento.", 409);
    }
    throw error;
  }
}
