import { apiRequireAdmin } from "@/lib/api-auth";
import { assertSameOrigin, BackupError, parseBackup, readBackupRequest } from "@/lib/backup-format";
import { db } from "@/lib/db";
import { backupConnection, directDatabaseUrl, mergeBackup } from "@/lib/db/backup";
import { auditLog } from "@/lib/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const auth = await apiRequireAdmin();
    if ("response" in auth && auth.response) {
      auth.response.headers.set("Cache-Control", "no-store");
      return auth.response;
    }
    const backup = parseBackup(await readBackupRequest(request));
    const client = backupConnection(directDatabaseUrl(process.env.DATABASE_URL, process.env.DATABASE_URL_UNPOOLED));
    try {
      const result = await mergeBackup(client, backup);
      await db.insert(auditLog).values({
        userId: auth.user.id,
        action: "COPIA_SEGURIDAD_IMPORTADA",
        entity: "SISTEMA",
        details: { inserted: result.inserted, skipped: result.skipped },
      });
      return Response.json(result, { headers: { "Cache-Control": "no-store, private" } });
    } finally { await client.end(); }
  } catch (error) {
    if (!(error instanceof BackupError)) throw error;
    return Response.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });
  }
}
