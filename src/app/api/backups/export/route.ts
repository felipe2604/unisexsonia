import { apiRequireAdmin } from "@/lib/api-auth";
import { assertSameOrigin, BackupError } from "@/lib/backup-format";
import { db } from "@/lib/db";
import { backupConnection, directDatabaseUrl, exportBackup } from "@/lib/db/backup";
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
    const client = backupConnection(directDatabaseUrl(process.env.DATABASE_URL, process.env.DATABASE_URL_UNPOOLED));
    try {
      const backup = await exportBackup(client);
      const rowCount = Object.values(backup.tables).reduce((sum, rows) => sum + rows.length, 0);
      await db.insert(auditLog).values({
        userId: auth.user.id,
        action: "COPIA_SEGURIDAD_EXPORTADA",
        entity: "SISTEMA",
        details: { tables: Object.keys(backup.tables).length, rows: rowCount },
      });
      return new Response(JSON.stringify(backup), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="unisexsonia-${backup.createdAt.replaceAll(/[:.]/g, "-")}.json"`,
          "Cache-Control": "no-store, private",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } finally { await client.end(); }
  } catch (error) {
    if (!(error instanceof BackupError)) throw error;
    return Response.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });
  }
}
