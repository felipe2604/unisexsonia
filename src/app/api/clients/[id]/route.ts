import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { AuthenticationError, requireUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { auditLog, clients } from "@/lib/db/schema";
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

function validId(id: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const user = await authenticatedUser();
  if (!user) return NextResponse.json({ error: "Inicia sesión para editar clientes." }, { status: 401 });
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen de solicitud no válido." }, { status: 403 });

  const { id } = await context.params;
  if (!validId(id)) {
    return NextResponse.json({ error: "Cliente no encontrado." }, { status: 404 });
  }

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
  const updated = await db.transaction(async (tx) => {
    const [client] = await tx
      .update(clients)
      .set({
        firstName: data.firstName,
        lastName: data.lastName || null,
        phone: data.phone || null,
        email: data.email || null,
        taxId: data.taxId || null,
        billingAddress: data.billingAddress || null,
        notes: data.notes || null,
        active: data.active,
        updatedAt: new Date(),
      })
      .where(eq(clients.id, id))
      .returning();

    if (client) {
      await tx.insert(auditLog).values({
        userId: user.id,
        action: "CLIENTE_ACTUALIZADO",
        entity: "CLIENTE",
        entityId: client.id,
      });
    }

    return client;
  });

  if (!updated) return NextResponse.json({ error: "Cliente no encontrado." }, { status: 404 });
  return NextResponse.json({ client: updated });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const user = await authenticatedUser();
  if (!user) return NextResponse.json({ error: "Inicia sesión para desactivar clientes." }, { status: 401 });
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen de solicitud no válido." }, { status: 403 });

  const { id } = await context.params;
  if (!validId(id)) return NextResponse.json({ error: "Cliente no encontrado." }, { status: 404 });
  const updated = await db.transaction(async (tx) => {
    const [client] = await tx
      .update(clients)
      .set({ active: false, updatedAt: new Date() })
      .where(eq(clients.id, id))
      .returning({ id: clients.id });

    if (client) {
      await tx.insert(auditLog).values({
        userId: user.id,
        action: "CLIENTE_DESACTIVADO",
        entity: "CLIENTE",
        entityId: client.id,
      });
    }

    return client;
  });

  if (!updated) return NextResponse.json({ error: "Cliente no encontrado." }, { status: 404 });
  return NextResponse.json({ success: true });
}
