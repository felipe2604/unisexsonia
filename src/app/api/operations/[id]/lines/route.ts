import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { apiRequireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { auditLog, operationLines, operations, products, services, taxRates } from "@/lib/db/schema";
import { operationLineInputSchema } from "@/lib/validation/operation";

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
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido no es JSON válido." }, { status: 400 });
  }
  const parsed = operationLineInputSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Revisa el servicio o producto y la cantidad." }, { status: 400 });

  const created = await db.transaction(async (tx) => {
    const [operation] = await tx
      .select({ id: operations.id, status: operations.status })
      .from(operations)
      .where(eq(operations.id, id))
      .for("update")
      .limit(1);
    if (!operation) return { error: "NOT_FOUND" as const };
    if (operation.status !== "ABIERTA") return { error: "NOT_OPEN" as const };

    let description: string;
    let unitPrice: string;
    let taxPercentage: string;
    let serviceId: string | null = null;
    let productId: string | null = null;
    const quantity = parsed.data.quantity.replace(",", ".");

    if (parsed.data.type === "SERVICIO") {
      const [service] = await tx
        .select({
          id: services.id,
          name: services.name,
          price: services.price,
          taxRateId: services.taxRateId,
        })
        .from(services)
        .where(and(eq(services.id, parsed.data.itemId), eq(services.active, true)))
        .limit(1);
      if (!service?.taxRateId) return { error: "SERVICE_NOT_AVAILABLE" as const };
      const [rate] = await tx
        .select({ percentage: taxRates.percentage })
        .from(taxRates)
        .where(and(eq(taxRates.id, service.taxRateId), eq(taxRates.active, true)))
        .limit(1);
      if (!rate) return { error: "TAX_NOT_AVAILABLE" as const };
      serviceId = service.id;
      description = service.name;
      unitPrice = service.price;
      taxPercentage = rate.percentage;
    } else {
      const [product] = await tx
        .select({
          id: products.id,
          name: products.name,
          salePrice: products.salePrice,
          taxRateId: products.taxRateId,
        })
        .from(products)
        .where(and(eq(products.id, parsed.data.itemId), eq(products.active, true)))
        .limit(1);
      if (!product?.taxRateId) return { error: "PRODUCT_NOT_AVAILABLE" as const };
      const [rate] = await tx
        .select({ percentage: taxRates.percentage })
        .from(taxRates)
        .where(and(eq(taxRates.id, product.taxRateId), eq(taxRates.active, true)))
        .limit(1);
      if (!rate) return { error: "TAX_NOT_AVAILABLE" as const };
      productId = product.id;
      description = product.name;
      unitPrice = product.salePrice;
      taxPercentage = rate.percentage;
    }

    const [line] = await tx
      .insert(operationLines)
      .values({
        operationId: id,
        type: parsed.data.type,
        serviceId,
        productId,
        description,
        quantity,
        unitPrice,
        taxPercentage,
      })
      .returning();

    await tx.insert(auditLog).values({
      userId: auth.user.id,
      action: "LINEA_OPERACION_ANADIDA",
      entity: "OPERACION",
      entityId: id,
      details: { lineId: line.id, type: line.type },
    });

    return { line };
  });

  if ("error" in created) {
    const status = created.error === "NOT_FOUND" ? 404 : created.error === "NOT_OPEN" ? 409 : 400;
    const message = created.error === "NOT_FOUND"
      ? "Operación no encontrada."
      : created.error === "NOT_OPEN"
        ? "Solo se pueden añadir líneas a una operación abierta."
        : created.error === "SERVICE_NOT_AVAILABLE"
          ? "El servicio no existe, está inactivo o no tiene un impuesto configurado."
          : created.error === "PRODUCT_NOT_AVAILABLE"
            ? "El producto no existe, está inactivo o no tiene un impuesto configurado."
            : "El tipo impositivo no está disponible.";
    return NextResponse.json({ error: message }, { status });
  }

  return NextResponse.json({ line: created.line }, { status: 201 });
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
