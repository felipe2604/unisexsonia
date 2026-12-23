import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { AuthenticationError, AuthorizationError, requireAdmin } from "@/lib/authz";
import { db } from "@/lib/db";
import { auditLog, taxRates } from "@/lib/db/schema";
import { taxRateInputSchema } from "@/lib/validation/tax-rate";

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
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no válido." }, { status: 403 });
  const { id } = await context.params;
  if (!isUuid(id)) return NextResponse.json({ error: "Tipo impositivo no encontrado." }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido no es JSON válido." }, { status: 400 });
  }
  const parsed = taxRateInputSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Revisa nombre y porcentaje." }, { status: 400 });

  const [rate] = await db
    .update(taxRates)
    .set({
      name: parsed.data.name,
      percentage: parsed.data.percentage.replace(",", "."),
      updatedAt: new Date(),
    })
    .where(eq(taxRates.id, id))
    .returning();
  if (!rate) return NextResponse.json({ error: "Tipo impositivo no encontrado." }, { status: 404 });

  await db.insert(auditLog).values({
    userId: user.id,
    action: "IMPUESTO_ACTUALIZADO",
    entity: "IMPUESTO",
    entityId: id,
  });
  return NextResponse.json({ taxRate: rate });
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await admin();
  if (user instanceof NextResponse) return user;
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no válido." }, { status: 403 });
  const { id } = await context.params;
  if (!isUuid(id)) return NextResponse.json({ error: "Tipo impositivo no encontrado." }, { status: 404 });

  const [rate] = await db
    .update(taxRates)
    .set({ active: false, updatedAt: new Date() })
    .where(eq(taxRates.id, id))
    .returning({ id: taxRates.id });
  if (!rate) return NextResponse.json({ error: "Tipo impositivo no encontrado." }, { status: 404 });
  await db.insert(auditLog).values({
    userId: user.id,
    action: "IMPUESTO_DESACTIVADO",
    entity: "IMPUESTO",
    entityId: id,
  });
  return NextResponse.json({ success: true });
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return origin !== null && new URL(origin).origin === new URL(request.url).origin;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
