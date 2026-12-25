import bcrypt from "bcryptjs";
import { sql } from "drizzle-orm";
import { closeDb, db } from "../src/lib/db";
import { users } from "../src/lib/db/schema";

async function resetAdmin() {
  const name = process.env.ADMIN_NAME?.trim();
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;

  if (!name || !email || !password || password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Configura ADMIN_NAME, ADMIN_EMAIL y una ADMIN_PASSWORD válida.");
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const updated = await db
    .update(users)
    .set({
      name,
      passwordHash,
      sessionVersion: sql`${users.sessionVersion} + 1`,
      updatedAt: new Date(),
    })
    .where(sql`lower(${users.email}) = ${email} and ${users.role} = 'ADMINISTRADOR'`)
    .returning({ id: users.id });

  if (updated.length !== 1) {
    throw new Error("No se encontró exactamente un administrador con ese correo.");
  }
}

resetAdmin()
  .then(async () => {
    console.info("Contraseña del administrador actualizada.");
    await closeDb();
  })
  .catch(async (error: unknown) => {
    console.error("No se pudo actualizar el administrador:", error);
    await closeDb();
    process.exitCode = 1;
  });
