import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { apiRequireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { appointmentPreferences } from "@/lib/db/schema";
import { appointmentPreferenceSchema } from "@/lib/validation/appointment-preference";

export async function GET() {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;

  try {
    const [preference] = await db.select({ defaultView: appointmentPreferences.defaultView })
      .from(appointmentPreferences).where(eq(appointmentPreferences.userId, auth.user.id)).limit(1);
    return NextResponse.json({ defaultView: preference?.defaultView ?? "week" }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (missingPreferencesTable(error)) return migrationRequired();
    throw error;
  }
}

export async function PUT(request: NextRequest) {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;
  const origin = request.headers.get("origin");
  try {
    if (!origin || new URL(origin).origin !== new URL(request.url).origin) {
      return NextResponse.json({ error: "Origen no válido." }, { status: 403 });
    }
  } catch {
    return NextResponse.json({ error: "Origen no válido." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido no es JSON válido." }, { status: 400 });
  }
  const parsed = appointmentPreferenceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Selecciona una vista válida." }, { status: 400 });
  }
  try {
    const [preference] = await db.insert(appointmentPreferences)
      .values({ userId: auth.user.id, defaultView: parsed.data.defaultView })
      .onConflictDoUpdate({
        target: appointmentPreferences.userId,
        set: { defaultView: parsed.data.defaultView },
      })
      .returning({ defaultView: appointmentPreferences.defaultView });
    return NextResponse.json(preference);
  } catch (error) {
    if (missingPreferencesTable(error)) return migrationRequired();
    throw error;
  }
}

function missingPreferencesTable(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  if ("code" in error && error.code === "42P01" && "message" in error) {
    return typeof error.message === "string" &&
      error.message.toLowerCase().includes('relation "appointment_preferences" does not exist');
  }
  return "cause" in error && missingPreferencesTable(error.cause);
}

function migrationRequired() {
  return NextResponse.json(
    { error: "Falta aplicar la migración de preferencias de agenda." },
    { status: 503 },
  );
}
