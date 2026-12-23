import { and, eq, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { apiRequireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { auditLog, inventoryMovements, operationLines, operations, products } from "@/lib/db/schema";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Origen no válido." }, { status: 403 });
  }

  const { id } = await context.params;
  if (!isUuid(id)) return NextResponse.json({ error: "Operación no encontrada." }, { status: 404 });

  try {
    const result = await db.transaction(async (tx) => {
      const [operation] = await tx
        .select({ id: operations.id, status: operations.status })
        .from(operations)
        .where(eq(operations.id, id))
        .for("update")
        .limit(1);
      if (!operation) return { error: "NOT_FOUND" as const };
      if (operation.status === "COBRADA" || operation.status === "CANCELADA") {
        return { error: "NOT_CANCELLABLE" as const };
      }

      if (operation.status === "PENDIENTE_COBRO") {
        const allMovements = await tx
          .select({
            productId: inventoryMovements.productId,
            quantity: inventoryMovements.quantity,
          })
          .from(inventoryMovements)
          .innerJoin(
            operationLines,
            eq(inventoryMovements.operationLineId, operationLines.id),
          )
          .where(eq(operationLines.operationId, id));

        for (const movement of allMovements) {
          await tx
            .update(products)
            .set({
              stock: sql`${products.stock} + ${movement.quantity}`,
              updatedAt: new Date(),
            })
            .where(eq(products.id, movement.productId));
          await tx.insert(inventoryMovements).values({
            productId: movement.productId,
            operationLineId: null,
            type: "DEVOLUCION",
            quantity: movement.quantity,
            reason: "Devolución por cancelación de operación",
            createdBy: auth.user.id,
          });
        }
      }

      await tx
        .update(operations)
        .set({ status: "CANCELADA", updatedAt: new Date() })
        .where(and(eq(operations.id, id), eq(operations.status, operation.status)));
      await tx.insert(auditLog).values({
        userId: auth.user.id,
        action: "OPERACION_CANCELADA",
        entity: "OPERACION",
        entityId: id,
      });
      return { success: true as const };
    });

    if ("error" in result) {
      return NextResponse.json({
        error: result.error === "NOT_FOUND"
          ? "Operación no encontrada."
          : "Una operación cobrada o ya cancelada no puede cancelarse.",
      }, { status: result.error === "NOT_FOUND" ? 404 : 409 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    throw error;
  }
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
