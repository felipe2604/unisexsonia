import { and, asc, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { AuthenticationError, AuthorizationError, requireAdmin, requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { auditLog, inventoryMovements, products, taxRates } from "@/lib/db/schema";
import { productInputSchema } from "@/lib/validation/product";

export async function GET(request: NextRequest) {
  const includeInactive = request.nextUrl.searchParams.get("includeInactive") === "1";
  try {
    if (includeInactive) await requireAdmin();
    else await requireUser();
  } catch (error) {
    if (error instanceof AuthenticationError) return NextResponse.json({ error: error.message }, { status: 401 });
    if (error instanceof AuthorizationError) return NextResponse.json({ error: error.message }, { status: 403 });
    throw error;
  }
  const records = await db
    .select({
      id: products.id,
      name: products.name,
      brand: products.brand,
      category: products.category,
      internalCode: products.internalCode,
      purchasePrice: products.purchasePrice,
      salePrice: products.salePrice,
      taxRateId: products.taxRateId,
      taxPercentage: taxRates.percentage,
      stock: products.stock,
      minimumStock: products.minimumStock,
      unit: products.unit,
      active: products.active,
    })
    .from(products)
    .leftJoin(taxRates, eq(products.taxRateId, taxRates.id))
    .where(includeInactive ? undefined : eq(products.active, true))
    .orderBy(asc(products.name));

  return NextResponse.json({
    products: records,
    lowStock: records.filter((product) => product.active && Number(product.stock) <= Number(product.minimumStock)),
  });
}

export async function POST(request: NextRequest) {
  const auth = await adminOrResponse();
  if (auth instanceof NextResponse) return auth;
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no válido." }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido no es JSON válido." }, { status: 400 });
  }
  const parsed = productInputSchema.safeParse(body);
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
      .insert(products)
      .values({
        name: data.name,
        brand: data.brand || null,
        category: data.category || null,
        internalCode: data.internalCode || null,
        purchasePrice: data.purchasePrice.replace(",", "."),
        salePrice: data.salePrice.replace(",", "."),
        taxRateId: data.taxRateId,
        stock: data.initialStock.replace(",", "."),
        minimumStock: data.minimumStock.replace(",", "."),
        unit: data.unit,
      })
      .returning();

    if (Number(data.initialStock.replace(",", ".")) > 0) {
      await tx.insert(inventoryMovements).values({
        productId: product.id,
        type: "ENTRADA",
        quantity: product.stock,
        reason: "Existencias iniciales",
        createdBy: auth.id,
      });
    }
    await tx.insert(auditLog).values({
      userId: auth.id,
      action: "PRODUCTO_CREADO",
      entity: "PRODUCTO",
      entityId: product.id,
    });
    return { product };
  });

  if ("error" in result) return NextResponse.json({ error: "El impuesto seleccionado no está activo." }, { status: 400 });
  return NextResponse.json({ product: result.product }, { status: 201 });
}

async function adminOrResponse() {
  try {
    return await requireAdmin();
  } catch (error) {
    if (error instanceof AuthenticationError) return NextResponse.json({ error: error.message }, { status: 401 });
    if (error instanceof AuthorizationError) return NextResponse.json({ error: error.message }, { status: 403 });
    throw error;
  }
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return origin !== null && new URL(origin).origin === new URL(request.url).origin;
}
