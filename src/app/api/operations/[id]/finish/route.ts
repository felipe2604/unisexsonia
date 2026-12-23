import { and, eq, gte, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { apiRequireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import {
  auditLog,
  inventoryMovements,
  operationLines,
  operations,
  products,
  serviceProductUsages,
} from "@/lib/db/schema";

class InsufficientStockError extends Error {}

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
      if (operation.status !== "ABIERTA") return { error: "NOT_OPEN" as const };

      const lines = await tx.select().from(operationLines).where(eq(operationLines.operationId, id));
      if (lines.length === 0) return { error: "NO_LINES" as const };

      for (const line of lines) {
        const movements: { productId: string; quantity: string; type: "CONSUMO" | "VENTA" }[] = [];

        if (line.type === "PRODUCTO" && line.productId) {
          movements.push({
            productId: line.productId,
            quantity: line.quantity,
            type: "VENTA",
          });
        } else if (line.type === "SERVICIO" && line.serviceId) {
          const usages = await tx
            .select({
              productId: serviceProductUsages.productId,
              quantity: serviceProductUsages.quantity,
            })
            .from(serviceProductUsages)
            .where(eq(serviceProductUsages.serviceId, line.serviceId));
          for (const usage of usages) {
            movements.push({
              productId: usage.productId,
              quantity: multiplyQuantities(usage.quantity, line.quantity),
              type: "CONSUMO",
            });
          }
        }

        for (const movement of movements) {
          const [updatedProduct] = await tx
            .update(products)
            .set({
              stock: sql`${products.stock} - ${movement.quantity}`,
              updatedAt: new Date(),
            })
            .where(and(eq(products.id, movement.productId), gte(products.stock, movement.quantity)))
            .returning({ id: products.id });

          if (!updatedProduct) throw new InsufficientStockError();
          await tx.insert(inventoryMovements).values({
            productId: movement.productId,
            operationLineId: line.id,
            type: movement.type,
            quantity: movement.quantity,
            reason: movement.type === "VENTA" ? "Venta en operación" : "Consumo en servicio",
            createdBy: auth.user.id,
          });
        }
      }

      const [updated] = await tx
        .update(operations)
        .set({
          status: "PENDIENTE_COBRO",
          completedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(eq(operations.id, id), eq(operations.status, "ABIERTA")))
        .returning({ id: operations.id });

      if (!updated) return { error: "NOT_OPEN" as const };
      await tx.insert(auditLog).values({
        userId: auth.user.id,
        action: "OPERACION_FINALIZADA",
        entity: "OPERACION",
        entityId: id,
      });

      return { success: true as const };
    });

    if ("error" in result) {
      const status = result.error === "NOT_FOUND" ? 404 : result.error === "NOT_OPEN" ? 409 : 400;
      const error = result.error === "NOT_FOUND"
        ? "Operación no encontrada."
        : result.error === "NOT_OPEN"
          ? "La operación ya no está abierta."
          : "Añade al menos un servicio o producto antes de finalizar.";
      return NextResponse.json({ error }, { status });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof InsufficientStockError) {
      return NextResponse.json(
        { error: "No hay existencias suficientes para finalizar esta operación." },
        { status: 409 },
      );
    }
    throw error;
  }
}

function multiplyQuantities(left: string, right: string) {
  const leftThousandths = decimalToThousandths(left);
  const rightThousandths = decimalToThousandths(right);
  const product = (leftThousandths * rightThousandths + 500n) / 1000n;
  return `${product / 1000n}.${(product % 1000n).toString().padStart(3, "0")}`;
}

function decimalToThousandths(value: string) {
  const [whole, fraction = ""] = value.replace(",", ".").split(".");
  return BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, "0"));
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
