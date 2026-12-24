import { and, asc, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { auditLog, serviceCategories, services, taxRates } from "@/lib/db/schema";
import { AuthenticationError, AuthorizationError, requireAdmin, requireUser } from "@/lib/authz";
import { serviceInputSchema } from "@/lib/validation/service";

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
      id: services.id,
      name: services.name,
      description: services.description,
      price: services.price,
      durationMinutes: services.durationMinutes,
      favorite: services.favorite,
      active: services.active,
      categoryId: services.categoryId,
      categoryName: serviceCategories.name,
      taxRateId: services.taxRateId,
      taxName: taxRates.name,
      taxPercentage: taxRates.percentage,
    })
    .from(services)
    .leftJoin(serviceCategories, eq(services.categoryId, serviceCategories.id))
    .leftJoin(taxRates, eq(services.taxRateId, taxRates.id))
    .where(includeInactive ? undefined : eq(services.active, true))
    .orderBy(asc(serviceCategories.sortOrder), asc(services.name));

  return NextResponse.json({ services: records });
}

export async function POST(request: NextRequest) {
  const auth = await currentAdmin();
  if (auth instanceof NextResponse) return auth;
  const user = auth;
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no válido." }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido no es JSON válido." }, { status: 400 });
  }
  const parsed = serviceInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Revisa nombre, precio e impuesto." }, { status: 400 });
  }

  const data = parsed.data;
  const result = await db.transaction(async (tx) => {
    const [rate] = await tx
      .select({ id: taxRates.id })
      .from(taxRates)
      .where(and(eq(taxRates.id, data.taxRateId), eq(taxRates.active, true)))
      .limit(1);
    if (!rate) return { error: "TAX" as const };
    if (data.categoryId) {
      const [category] = await tx
        .select({ id: serviceCategories.id })
        .from(serviceCategories)
        .where(and(eq(serviceCategories.id, data.categoryId), eq(serviceCategories.active, true)))
        .limit(1);
      if (!category) return { error: "CATEGORY" as const };
    }

    const [created] = await tx
      .insert(services)
      .values({
        name: data.name,
        description: data.description || null,
        categoryId: data.categoryId || null,
        taxRateId: data.taxRateId,
        price: data.price.replace(",", "."),
        durationMinutes: data.durationMinutes ?? null,
        favorite: data.favorite,
      })
      .returning();
    await tx.insert(auditLog).values({
      userId: user.id,
      action: "SERVICIO_CREADO",
      entity: "SERVICIO",
      entityId: created.id,
    });
    return { service: created };
  });

  if ("error" in result) {
    const message = result.error === "TAX"
      ? "El impuesto seleccionado no está activo."
      : "La categoría seleccionada no está activa.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
  return NextResponse.json({ service: result.service }, { status: 201 });
}

async function currentAdmin() {
  try {
    return await requireAdmin();
  } catch (error) {
    if (error instanceof AuthenticationError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof AuthorizationError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    throw error;
  }
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return origin !== null && new URL(origin).origin === new URL(request.url).origin;
}
