import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { closeDb, db } from "../src/lib/db";
import { clients, users } from "../src/lib/db/schema";

async function seed() {
  const name = process.env.ADMIN_NAME?.trim();
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;

  if (!name || !email || !password || password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Configura ADMIN_NAME, ADMIN_EMAIL y una ADMIN_PASSWORD de 12 a 72 bytes.");
  }

  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(users);
  if (count > 0) {
    throw new Error("Ya existe un usuario. El alta inicial solo se permite cuando no hay usuarios.");
  }

  await db.transaction(async (tx) => {
    await tx.insert(users).values({
      name,
      email,
      passwordHash: await bcrypt.hash(password, 12),
      role: "ADMINISTRADOR",
    });

    const [genericClient] = await tx
      .select({ id: clients.id })
      .from(clients)
      .where(eq(clients.isGeneric, true))
      .limit(1);

    if (!genericClient) {
      await tx.insert(clients).values({
        firstName: "Cliente ocasional",
        isGeneric: true,
      });
    }
  });
}

seed()
  .then(async () => {
    console.info("Usuario administrador inicial creado.");
    await closeDb();
  })
  .catch(async (error: unknown) => {
    console.error("No se pudo crear el usuario inicial:", error);
    await closeDb();
    process.exitCode = 1;
  });
