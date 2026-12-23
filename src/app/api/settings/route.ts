import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { apiRequireAdmin, apiRequireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { auditLog, businessSettings } from "@/lib/db/schema";
import { businessSettingsInputSchema } from "@/lib/validation/settings";

export async function GET() {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  const [settings] = await db.select().from(businessSettings).limit(1);
  return NextResponse.json({ settings: settings ?? null });
}

export async function PUT(request: NextRequest) {
  const auth = await apiRequireAdmin();
  if ("response" in auth) return auth.response;
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Origen no válido." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido no es JSON válido." }, { status: 400 });
  }
  const parsed = businessSettingsInputSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Revisa los datos fiscales y de contacto." }, { status: 400 });
  const data = parsed.data;

  const result = await db.transaction(async (tx) => {
    const [existing] = await tx.select({ id: businessSettings.id }).from(businessSettings).limit(1);
    const values = {
      commercialName: data.commercialName,
      legalName: data.legalName || null,
      taxId: data.taxId || null,
      address: data.address || null,
      postalCode: data.postalCode || null,
      locality: data.locality || null,
      province: data.province || null,
      phone: data.phone || null,
      email: data.email || null,
      updatedAt: new Date(),
    };
    const [settings] = existing
      ? await tx.update(businessSettings).set(values).where(eq(businessSettings.id, existing.id)).returning()
      : await tx.insert(businessSettings).values(values).returning();

    await tx.insert(auditLog).values({
      userId: auth.user.id,
      action: existing ? "CONFIGURACION_ACTUALIZADA" : "CONFIGURACION_CREADA",
      entity: "CONFIGURACION",
      entityId: settings.id,
    });
    return settings;
  });

  return NextResponse.json({ settings: result });
}
