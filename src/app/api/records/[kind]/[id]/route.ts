import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { AuthenticationError, AuthorizationError, requireAdmin, requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { auditLog, clients, products, services } from "@/lib/db/schema";
import { recordReferencesQuery } from "@/lib/db/record-references";
import { deleteUnreferencedRecord } from "@/lib/permanent-deletion";
import { isSameOriginRequest, isUuid } from "@/lib/request-security";

export async function DELETE(request: NextRequest, context: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await context.params;
  if ((kind !== "clients" && kind !== "products" && kind !== "services") || !isUuid(id)) {
    return NextResponse.json({ error: "Registro no encontrado." }, { status: 404 });
  }
  const recordKind = kind;
  let user;
  try {
    user = kind === "clients" ? await requireUser() : await requireAdmin();
  } catch (error) {
    if (error instanceof AuthenticationError) return NextResponse.json({ error: error.message }, { status: 401 });
    if (error instanceof AuthorizationError) return NextResponse.json({ error: error.message }, { status: 403 });
    throw error;
  }
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Origen no válido." }, { status: 403 });

  const entity = kind === "clients" ? "CLIENTE" : kind === "products" ? "PRODUCTO" : "SERVICIO";
  const result = await db.transaction(async (tx) => deleteUnreferencedRecord({
    lock: async () => {
      if (kind === "clients") {
        const [record] = await tx.select({ protected: clients.isGeneric }).from(clients)
          .where(eq(clients.id, id)).for("update").limit(1);
        return record ?? null;
      }
      const table = kind === "products" ? products : services;
      const [record] = await tx.select({ id: table.id }).from(table)
        .where(eq(table.id, id)).for("update").limit(1);
      return record ? { protected: false } : null;
    },
    hasReferences: async () => {
      const [row] = await tx.execute<{ related: boolean }>(recordReferencesQuery(recordKind, id));
      return row.related;
    },
    remove: async () => {
      if (kind === "clients") await tx.delete(clients).where(eq(clients.id, id));
      else if (kind === "products") await tx.delete(products).where(eq(products.id, id));
      else await tx.delete(services).where(eq(services.id, id));
    },
    audit: async () => {
      await tx.insert(auditLog).values({
        userId: user.id, action: `${entity}_ELIMINADO`, entity, entityId: id,
      });
    },
  }));
  if (result === "not_found") return NextResponse.json({ error: "Registro no encontrado." }, { status: 404 });
  if (result === "protected") return NextResponse.json({ error: "El cliente genérico no se puede eliminar." }, { status: 409 });
  if (result === "referenced") {
    return NextResponse.json({ code: "HAS_REFERENCES", error: "Existen datos relacionados; no se puede eliminar definitivamente." }, { status: 409 });
  }
  return NextResponse.json({ success: true });
}
