import { and, eq, gte, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { AuthenticationError, AuthorizationError, requireAdmin } from "@/lib/authz";
import { db } from "@/lib/db";
import { auditLog, inventoryMovements, products } from "@/lib/db/schema";
import { stockMovementInputSchema } from "@/lib/validation/product";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  let user;
  try {
    user = await requireAdmin();
  } catch (error) {
    if (error instanceof AuthenticationError) return NextResponse.json({ error: error.message }, { status: 401 });
    if (error instanceof AuthorizationError) return NextResponse.json({ error: error.message }, { status: 403 });
    throw error;
  }
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Origen no válido." }, { status: 403 });
  }
  const { id } = await context.params;
  if (!isUuid(id)) return NextResponse.json({ error: "Producto no encontrado." }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido no es JSON válido." }, { status: 400 });
  }
  const parsed = stockMovementInputSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Revisa cantidad, dirección y motivo." }, { status: 400 });
  const quantity = parsed.data.quantity.replace(",", ".");
  const isEntry = parsed.data.direction === "ENTRADA";

  const result = await db.transaction(async (tx) => {
    const [product] = await tx
      .update(products)
      .set({
        stock: isEntry ? sql`${products.stock} + ${quantity}` : sql`${products.stock} - ${quantity}`,
        updatedAt: new Date(),
      })
      .where(and(eq(products.id, id), isEntry ? eq(products.active, true) : gte(products.stock, quantity)))
      .returning({ id: products.id });
    if (!product) return null;

    const [movement] = await tx
      .insert(inventoryMovements)
      .values({
        productId: id,
        type: isEntry ? "ENTRADA" : "AJUSTE",
        quantity: isEntry ? quantity : `-${quantity}`,
        reason: parsed.data.reason,
        createdBy: user.id,
      })
      .returning();
    await tx.insert(auditLog).values({
      userId: user.id,
      action: isEntry ? "STOCK_ENTRADA" : "STOCK_AJUSTADO",
      entity: "PRODUCTO",
      entityId: id,
      details: { movementId: movement.id, quantity: movement.quantity, reason: movement.reason },
    });
    return movement;
  });

  if (!result) {
    return NextResponse.json(
      { error: "Producto inexistente, inactivo o con stock insuficiente para el ajuste." },
      { status: 409 },
    );
  }
  return NextResponse.json({ movement: result }, { status: 201 });
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
