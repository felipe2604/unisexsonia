import { getServerSession } from "next-auth";
import { eq } from "drizzle-orm";
import { authOptions } from "@/lib/auth";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { isSessionVersionCurrent } from "@/lib/session-version";

export class AuthenticationError extends Error {
  constructor() {
    super("Debes iniciar sesión para realizar esta acción.");
    this.name = "AuthenticationError";
  }
}

export class AuthorizationError extends Error {
  constructor() {
    super("No tienes permiso para realizar esta acción.");
    this.name = "AuthorizationError";
  }
}

export async function requireUser() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AuthenticationError();

  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      active: users.active,
      sessionVersion: users.sessionVersion,
    })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  if (!user?.active || !isSessionVersionCurrent(session.user.sessionVersion, user.sessionVersion)) {
    throw new AuthenticationError();
  }
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "ADMINISTRADOR") throw new AuthorizationError();
  return user;
}
