import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { apiRequireAdmin } from "@/lib/api-auth";
import { isSameOriginRequest, isUuid } from "@/lib/request-security";
import { db } from "@/lib/db";
import { auditLog, users } from "@/lib/db/schema";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await apiRequireAdmin();
  if ("response" in auth) return auth.response;
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origen no válido." }, { status: 403 });
  }

  const { id } = await context.params;
  if (!isUuid(id)) return NextResponse.json({ error: "Usuario no encontrado." }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El contenido no es JSON válido." }, { status: 400 });
  }

  const data = body as { name?: unknown; role?: unknown; active?: unknown; password?: unknown };
  const name = typeof data.name === "string" ? data.name.trim().slice(0, 160) : undefined;
  const role = data.role === "ADMINISTRADOR" || data.role === "EMPLEADO" ? data.role : undefined;
  const active = typeof data.active === "boolean" ? data.active : undefined;
  const password = typeof data.password === "string" ? data.password : undefined;

  if (name === "") return NextResponse.json({ error: "El nombre no puede estar vacío." }, { status: 400 });
  if (password !== undefined && (Buffer.byteLength(password, "utf8") < 12 || Buffer.byteLength(password, "utf8") > 72)) {
    return NextResponse.json({ error: "La contraseña debe tener entre 12 y 72 bytes." }, { status: 400 });
  }

  try {
    const result = await db.transaction(async (tx) => {
    const [current] = await tx
      .select({ id: users.id, role: users.role, active: users.active })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    if (!current) return null;
    if (auth.user.id === id && active === false) {
      throw new UserApiError("SELF_DEACTIVATE", "No puedes desactivar tu propia cuenta.");
    }
    if (auth.user.id === id && role === "EMPLEADO" && current.role === "ADMINISTRADOR") {
      throw new UserApiError("SELF_DEGRADE", "No puedes convertir tu propia cuenta en empleado.");
    }

    const values: Record<string, unknown> = { updatedAt: new Date() };
    let revokeSessions = false;
    if (name !== undefined) values.name = name;
    if (role !== undefined) {
      values.role = role;
      if (role !== current.role) revokeSessions = true;
    }
    if (active !== undefined) {
      values.active = active;
      if (active !== current.active) revokeSessions = true;
    }
    if (password !== undefined) {
      values.passwordHash = await bcrypt.hash(password, 12);
      revokeSessions = true;
    }
    if (revokeSessions) {
      values.sessionVersion = sql`${users.sessionVersion} + 1`;
    }

    const [updated] = await tx.update(users).set(values).where(eq(users.id, id)).returning({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      active: users.active,
    });
    if (updated) {
      await tx.insert(auditLog).values({
        userId: auth.user.id,
        action: "USUARIO_ACTUALIZADO",
        entity: "USUARIO",
        entityId: id,
        details: {
          name: name ?? null,
          role: role ?? null,
          active: active ?? null,
          passwordReset: password !== undefined,
        },
      });
    }
    return updated;
    });

    if (result === null) return NextResponse.json({ error: "Usuario no encontrado." }, { status: 404 });
    return NextResponse.json({ user: result });
  } catch (error) {
    if (error instanceof UserApiError) return NextResponse.json({ error: error.message }, { status: 409 });
    throw error;
  }
}

class UserApiError extends Error {
  constructor(_code: string, message: string) {
    super(message);
  }
}
