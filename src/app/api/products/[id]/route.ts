import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { AuthenticationError, AuthorizationError, requireAdmin } from "@/lib/authz";
import { isSameOriginRequest } from "@/lib/request-security";
import { db } from "@/lib/db";
import { auditLog, products, taxRates } from "@/lib/db/schema";
import { productUpdateInputSchema } from "@/lib/validation/product";

async function admin() {
  try {
    return await requireAdmin();
  } catch (error) {
    if (error instanceof AuthenticationError) return NextResponse.json({ error: error.message }, { status: 401 });
    if (error instanceof AuthorizationError) return NextResponse.json({ error: error.message }, { status: 403 });
    throw error;
  }
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await admin();
  if (user instanceof NextResponse) return user;
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Origen no válido." }, { status: 403 });
  const { id } = await context.params;
  if (!isUuid(id)) return NextResponse.json({ error: "Producto no encontrado." }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido no es JSON válido." }, { status: 400 });
  }
  const parsed = productUpdateInputSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Revisa los datos del producto." }, { status: 400 });
  const data = parsed.data;

  const result = await db.transaction(async (tx) => {
    const [rate] = await tx
      .select({ id: taxRates.id })
      .from(taxRates)
      .where(and(eq(taxRates.id, data.taxRateId), eq(taxRates.active, true)))
      .limit(1);
    if (!rate) return { error: "TAX" as const };

    const [product] = await tx
      .update(products)
      .set({
        name: data.name,
        brand: data.brand || null,
        category: data.category || null,
        internalCode: data.internalCode || null,
        purchasePrice: data.purchasePrice.replace(",", "."),
        salePrice: data.salePrice.replace(",", "."),
        taxRateId: data.taxRateId,
        minimumStock: data.minimumStock.replace(",", "."),
        unit: data.unit,
        active: data.active,
        updatedAt: new Date(),
      })
      .where(eq(products.id, id))
      .returning();
    if (!product) return { error: "NOT_FOUND" as const };
    await tx.insert(auditLog).values({
      userId: user.id,
      action: "PRODUCTO_ACTUALIZADO",
      entity: "PRODUCTO",
      entityId: id,
    });
    return { product };
  });

  if ("error" in result) {
    const status = result.error === "NOT_FOUND" ? 404 : 400;
    return NextResponse.json(
      { error: result.error === "NOT_FOUND" ? "Producto no encontrado." : "El impuesto seleccionado no está activo." },
      { status },
    );
  }
  return NextResponse.json({ product: result.product });
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await admin();
  if (user instanceof NextResponse) return user;
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Origen no válido." }, { status: 403 });
  const { id } = await context.params;
  if (!isUuid(id)) return NextResponse.json({ error: "Producto no encontrado." }, { status: 404 });

  const product = await db.transaction(async (tx) => {
    const [updated] = await tx.update(products)
      .set({ active: false, updatedAt: new Date() })
      .where(eq(products.id, id)).returning({ id: products.id });
    if (!updated) return null;
    await tx.insert(auditLog).values({
      userId: user.id, action: "PRODUCTO_DESACTIVADO", entity: "PRODUCTO", entityId: id,
    });
    return updated;
  });
  if (!product) return NextResponse.json({ error: "Producto no encontrado." }, { status: 404 });
  return NextResponse.json({ success: true });
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
