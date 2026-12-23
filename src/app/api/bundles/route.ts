import { desc, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { apiRequireAdmin, apiRequireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { auditLog, serviceBundleLines, serviceBundles, services } from "@/lib/db/schema";

export async function GET() {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  const bundles = await db.select().from(serviceBundles).orderBy(desc(serviceBundles.createdAt));
  const ids = bundles.map((bundle) => bundle.id);
  const lines = ids.length
    ? await db
        .select({
          id: serviceBundleLines.id,
          bundleId: serviceBundleLines.bundleId,
          serviceId: serviceBundleLines.serviceId,
          quantity: serviceBundleLines.quantity,
          serviceName: services.name,
        })
        .from(serviceBundleLines)
        .innerJoin(services, eq(serviceBundleLines.serviceId, services.id))
    : [];

  return NextResponse.json({
    bundles: bundles.map((bundle) => ({
      ...bundle,
      lines: lines.filter((line) => line.bundleId === bundle.id),
    })),
  });
}

export async function POST(request: NextRequest) {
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

  const data = body as { name?: unknown; serviceIds?: unknown };
  const name = typeof data.name === "string" ? data.name.trim().slice(0, 160) : "";
  const serviceIds = Array.isArray(data.serviceIds)
    ? data.serviceIds.filter((id): id is string => typeof id === "string" && isUuid(id))
    : [];
  if (!name) return NextResponse.json({ error: "Introduce un nombre para la combinación." }, { status: 400 });
  if (serviceIds.length === 0) return NextResponse.json({ error: "Añade al menos un servicio." }, { status: 400 });

  const created = await db.transaction(async (tx) => {
    const [bundle] = await tx.insert(serviceBundles).values({ name, active: true }).returning();
    for (const serviceId of [...new Set(serviceIds)]) {
      await tx.insert(serviceBundleLines).values({ bundleId: bundle.id, serviceId, quantity: 1 });
    }
    await tx.insert(auditLog).values({
      userId: auth.user.id,
      action: "COMBINACION_CREADA",
      entity: "COMBINACION",
      entityId: bundle.id,
    });
    return bundle;
  });
  return NextResponse.json({ bundle: created }, { status: 201 });
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
