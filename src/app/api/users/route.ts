import bcrypt from "bcryptjs";
import { desc, sql } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { apiRequireAdmin } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { auditLog, users } from "@/lib/db/schema";

export async function GET() {
  const auth = await apiRequireAdmin();
  if ("response" in auth) return auth.response;

  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      active: users.active,
      createdAt: users.createdAt,
    })
    .from(users)
    .orderBy(desc(users.createdAt));

  return NextResponse.json({ users: rows });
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

  const data = body as { name?: unknown; email?: unknown; password?: unknown; role?: unknown };
  const name = typeof data.name === "string" ? data.name.trim().slice(0, 160) : "";
  const email = typeof data.email === "string" ? data.email.trim().toLowerCase().slice(0, 254) : "";
  const password = typeof data.password === "string" ? data.password : "";
  const role = data.role === "ADMINISTRADOR" ? "ADMINISTRADOR" : data.role === "EMPLEADO" ? "EMPLEADO" : "";

  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Introduce un nombre y correo válidos." }, { status: 400 });
  }
  if (Buffer.byteLength(password, "utf8") < 12 || Buffer.byteLength(password, "utf8") > 72) {
    return NextResponse.json({ error: "La contraseña debe tener entre 12 y 72 bytes." }, { status: 400 });
  }
  if (!role) return NextResponse.json({ error: "Selecciona un rol válido." }, { status: 400 });

  try {
    const created = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.email}) = ${email}`)
        .limit(1);
      if (existing) throw new UserApiError("EMAIL_EXISTS", "Ya existe una cuenta con ese correo.");

      const [user] = await tx
        .insert(users)
        .values({
          name,
          email,
          passwordHash: await bcrypt.hash(password, 12),
          role,
          active: true,
        })
        .returning({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          active: users.active,
          createdAt: users.createdAt,
        });

      await tx.insert(auditLog).values({
        userId: auth.user.id,
        action: "USUARIO_CREADO",
        entity: "USUARIO",
        entityId: user.id,
        details: { role, name, email },
      });
      return user;
    });
    return NextResponse.json({ user: created }, { status: 201 });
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
