import { asc, eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { AuthenticationError, AuthorizationError, requireAdmin, requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { auditLog, taxRates } from "@/lib/db/schema";
import { taxRateInputSchema } from "@/lib/validation/tax-rate";

export async function GET() {
  try {
    await requireUser();
  } catch (error) {
    if (error instanceof AuthenticationError) return NextResponse.json({ error: error.message }, { status: 401 });
    throw error;
  }
  const rates = await db.select().from(taxRates).where(eq(taxRates.active, true)).orderBy(asc(taxRates.name));
  return NextResponse.json({ taxRates: rates });
}

export async function POST(request: NextRequest) {
  let user;
  try {
    user = await requireAdmin();
  } catch (error) {
    if (error instanceof AuthenticationError) return NextResponse.json({ error: error.message }, { status: 401 });
    if (error instanceof AuthorizationError) return NextResponse.json({ error: error.message }, { status: 403 });
    throw error;
  }
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no válido." }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido no es JSON válido." }, { status: 400 });
  }
  const parsed = taxRateInputSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Revisa nombre y porcentaje." }, { status: 400 });

  const [rate] = await db
    .insert(taxRates)
    .values({
      name: parsed.data.name,
      percentage: parsed.data.percentage.replace(",", "."),
    })
    .returning();
  await db.insert(auditLog).values({
    userId: user.id,
    action: "IMPUESTO_CREADO",
    entity: "IMPUESTO",
    entityId: rate.id,
  });
  return NextResponse.json({ taxRate: rate }, { status: 201 });
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return origin !== null && new URL(origin).origin === new URL(request.url).origin;
}
