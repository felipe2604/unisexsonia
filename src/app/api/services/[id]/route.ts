import { and, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { AuthenticationError, AuthorizationError, requireAdmin } from "@/lib/authz";
import { db } from "@/lib/db";
import { auditLog, services, taxRates } from "@/lib/db/schema";
import { serviceInputSchema } from "@/lib/validation/service";

async function currentAdmin() {
  try {
    return await requireAdmin();
  } catch (error) {
    if (error instanceof AuthenticationError) return NextResponse.json({ error: error.message }, { status: 401 });
    if (error instanceof AuthorizationError) return NextResponse.json({ error: error.message }, { status: 403 });
    throw error;
  }
}

function validId(id: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return origin !== null && new URL(origin).origin === new URL(request.url).origin;
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await currentAdmin();
  if (auth instanceof NextResponse) return auth;
  const user = auth;
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no válido." }, { status: 403 });
  const { id } = await context.params;
  if (!validId(id)) return NextResponse.json({ error: "Servicio no encontrado." }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido no es JSON válido." }, { status: 400 });
  }
  const parsed = serviceInputSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Revisa los datos del servicio." }, { status: 400 });
  const data = parsed.data;

  const updated = await db.transaction(async (tx) => {
    const [rate] = await tx
      .select({ id: taxRates.id })
      .from(taxRates)
      .where(and(eq(taxRates.id, data.taxRateId), eq(taxRates.active, true)))
      .limit(1);
    if (!rate) return { error: "TAX" as const };

    const [service] = await tx
      .update(services)
      .set({
        name: data.name,
        description: data.description || null,
        categoryId: data.categoryId || null,
        taxRateId: data.taxRateId,
        price: data.price.replace(",", "."),
        durationMinutes: data.durationMinutes ?? null,
        favorite: data.favorite,
        active: data.active,
        updatedAt: new Date(),
      })
      .where(eq(services.id, id))
      .returning();
    if (!service) return { error: "NOT_FOUND" as const };
    await tx.insert(auditLog).values({
      userId: user.id,
      action: "SERVICIO_ACTUALIZADO",
      entity: "SERVICIO",
      entityId: id,
    });
    return { service };
  });

  if ("error" in updated) {
    if (updated.error === "NOT_FOUND") return NextResponse.json({ error: "Servicio no encontrado." }, { status: 404 });
    return NextResponse.json({ error: "El impuesto seleccionado no está activo." }, { status: 400 });
  }
  return NextResponse.json({ service: updated.service });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await currentAdmin();
  if (auth instanceof NextResponse) return auth;
  const user = auth;
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no válido." }, { status: 403 });
  const { id } = await context.params;
  if (!validId(id)) return NextResponse.json({ error: "Servicio no encontrado." }, { status: 404 });

  const service = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(services)
      .set({ active: false, updatedAt: new Date() })
      .where(eq(services.id, id))
      .returning({ id: services.id });
    if (!updated) return null;
    await tx.insert(auditLog).values({
      userId: user.id,
      action: "SERVICIO_DESACTIVADO",
      entity: "SERVICIO",
      entityId: id,
    });
    return updated;
  });
  if (!service) return NextResponse.json({ error: "Servicio no encontrado." }, { status: 404 });
  return NextResponse.json({ success: true });
}
