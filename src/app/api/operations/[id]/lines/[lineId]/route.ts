import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { apiRequireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { auditLog, operationLines, operations } from "@/lib/db/schema";
import { operationLineInputSchema } from "@/lib/validation/operation";

type RouteContext = { params: Promise<{ id: string; lineId: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no válido." }, { status: 403 });
  const { id, lineId } = await context.params;
  if (!isUuid(id) || !isUuid(lineId)) return NextResponse.json({ error: "Línea no encontrada." }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido no es JSON válido." }, { status: 400 });
  }
  const parsed = operationLineInputSchema.pick({ quantity: true }).safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Introduce una cantidad válida mayor que cero." }, { status: 400 });

  const result = await db.transaction(async (tx) => {
    const [operation] = await tx.select({ status: operations.status }).from(operations).where(eq(operations.id, id)).for("update").limit(1);
    if (!operation) return { error: "NOT_FOUND" as const };
    if (operation.status !== "ABIERTA") return { error: "NOT_OPEN" as const };

    const [line] = await tx
      .update(operationLines)
      .set({ quantity: parsed.data.quantity.replace(",", ".") })
      .where(and(eq(operationLines.id, lineId), eq(operationLines.operationId, id)))
      .returning();
    if (!line) return { error: "LINE_NOT_FOUND" as const };
    await tx.insert(auditLog).values({
      userId: auth.user.id,
      action: "LINEA_OPERACION_ACTUALIZADA",
      entity: "OPERACION",
      entityId: id,
      details: { lineId, quantity: line.quantity },
    });
    return { line };
  });

  if ("error" in result) {
    const status = result.error === "NOT_FOUND" || result.error === "LINE_NOT_FOUND" ? 404 : 409;
    return NextResponse.json(
      { error: result.error === "NOT_OPEN" ? "Solo se pueden editar líneas de una operación abierta." : "Operación o línea no encontrada." },
      { status },
    );
  }
  return NextResponse.json({ line: result.line });
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no válido." }, { status: 403 });
  const { id, lineId } = await context.params;
  if (!isUuid(id) || !isUuid(lineId)) return NextResponse.json({ error: "Línea no encontrada." }, { status: 404 });

  const result = await db.transaction(async (tx) => {
    const [operation] = await tx.select({ status: operations.status }).from(operations).where(eq(operations.id, id)).for("update").limit(1);
    if (!operation) return { error: "NOT_FOUND" as const };
    if (operation.status !== "ABIERTA") return { error: "NOT_OPEN" as const };

    const [line] = await tx
      .delete(operationLines)
      .where(and(eq(operationLines.id, lineId), eq(operationLines.operationId, id)))
      .returning({ id: operationLines.id });
    if (!line) return { error: "LINE_NOT_FOUND" as const };
    await tx.insert(auditLog).values({
      userId: auth.user.id,
      action: "LINEA_OPERACION_ELIMINADA",
      entity: "OPERACION",
      entityId: id,
      details: { lineId },
    });
    return { success: true };
  });

  if ("error" in result) {
    const status = result.error === "NOT_FOUND" || result.error === "LINE_NOT_FOUND" ? 404 : 409;
    return NextResponse.json(
      { error: result.error === "NOT_OPEN" ? "Solo se pueden eliminar líneas de una operación abierta." : "Operación o línea no encontrada." },
      { status },
    );
  }
  return NextResponse.json({ success: true });
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return origin !== null && new URL(origin).origin === new URL(request.url).origin;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
