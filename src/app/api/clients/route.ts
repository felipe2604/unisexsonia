import { and, desc, eq, ilike, or } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { auditLog, clients } from "@/lib/db/schema";
import { AuthenticationError, requireUser } from "@/lib/authz";
import { clientInputSchema } from "@/lib/validation/client";

async function authenticatedUser() {
  try {
    return await requireUser();
  } catch (error) {
    if (error instanceof AuthenticationError) return null;
    throw error;
  }
}

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  return origin !== null && new URL(origin).origin === new URL(request.url).origin;
}

export async function GET(request: NextRequest) {
  if (!(await authenticatedUser())) {
    return NextResponse.json({ error: "Inicia sesión para consultar clientes." }, { status: 401 });
  }

  const query = request.nextUrl.searchParams.get("q")?.trim().slice(0, 100) ?? "";
  const conditions = request.nextUrl.searchParams.get("includeInactive") === "1"
    ? []
    : [eqActive()];
  if (query) {
    const pattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
    conditions.push(
      or(
        ilike(clients.firstName, pattern),
        ilike(clients.lastName, pattern),
        ilike(clients.phone, pattern),
        ilike(clients.email, pattern),
      )!,
    );
  }

  const records = await db
    .select({
      id: clients.id,
      firstName: clients.firstName,
      lastName: clients.lastName,
      phone: clients.phone,
      email: clients.email,
      taxId: clients.taxId,
      billingAddress: clients.billingAddress,
      notes: clients.notes,
      active: clients.active,
      isGeneric: clients.isGeneric,
      createdAt: clients.createdAt,
    })
    .from(clients)
    .where(and(...conditions))
    .orderBy(desc(clients.createdAt))
    .limit(100);

  return NextResponse.json({ clients: records });
}

export async function POST(request: NextRequest) {
  const user = await authenticatedUser();
  if (!user) return NextResponse.json({ error: "Inicia sesión para crear clientes." }, { status: 401 });
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen de solicitud no válido." }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido enviado no es JSON válido." }, { status: 400 });
  }

  const parsed = clientInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Revisa los datos del cliente.", details: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const [created] = await db.transaction(async (tx) => {
    const [client] = await tx
      .insert(clients)
      .values({
        firstName: data.firstName,
        lastName: data.lastName || null,
        phone: data.phone || null,
        email: data.email || null,
        taxId: data.taxId || null,
        billingAddress: data.billingAddress || null,
        notes: data.notes || null,
        active: true,
      })
      .returning();

    await tx.insert(auditLog).values({
      userId: user.id,
      action: "CLIENTE_CREADO",
      entity: "CLIENTE",
      entityId: client.id,
    });

    return [client];
  });

  return NextResponse.json({ client: created }, { status: 201 });
}

function eqActive() {
  return eq(clients.active, true);
}
