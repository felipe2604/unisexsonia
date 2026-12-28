import { eq, ilike, inArray, sql } from "drizzle-orm";
import { closeDb, db } from "../src/lib/db";
import {
  appointments,
  auditLog,
  serviceBundleLines,
  serviceCategories,
  services,
  taxRates,
} from "../src/lib/db/schema";

const catalog: Array<{ category: string; name: string; price: string }> = [
  { category: "Servicios", name: "Corte señora pelo corto y secado", price: "15.00" },
  { category: "Servicios", name: "Corte señora pelo largo y secado", price: "18.00" },
  { category: "Servicios", name: "Corte caballero", price: "12.00" },
  { category: "Servicios", name: "Corte niño hasta 8 años", price: "10.00" },
  { category: "Servicios", name: "Mechones o reflejos", price: "22.00" },
  { category: "Servicios", name: "Mechas papel plata", price: "45.00" },
  { category: "Servicios", name: "Tinte y baño de color", price: "30.00" },
  { category: "Servicios", name: "Moldeador", price: "35.00" },
  { category: "Servicios", name: "Recogidos", price: "30.00" },
  { category: "Packs", name: "Corte señora y peinado", price: "30.00" },
  { category: "Packs", name: "Tinte, corte y peinado", price: "56.00" },
  { category: "Packs", name: "Moldeador, tinte, corte y peinado", price: "85.00" },
];

async function replaceServices() {
  const result = await db.transaction(async (tx) => {
    const [taxRate] = await tx
      .select({ id: taxRates.id, name: taxRates.name })
      .from(taxRates)
      .where(sql`${taxRates.active} = true AND ${taxRates.percentage} = 21.00`)
      .orderBy(sql`CASE WHEN lower(${taxRates.name}) LIKE 'prueba%' THEN 1 ELSE 0 END`)
      .limit(1);

    if (!taxRate) {
      throw new Error("No hay ningún tipo impositivo activo al 21%. Configúralo antes en Ajustes.");
    }

    const demoServices = await tx
      .select({ id: services.id, name: services.name })
      .from(services)
      .where(ilike(services.name, "PRUEBA%"));

    let deleted = 0;
    let deactivated = 0;
    for (const demo of demoServices) {
      const [appt] = await tx
        .select({ id: appointments.id })
        .from(appointments)
        .where(eq(appointments.serviceId, demo.id))
        .limit(1);
      const [bundleLine] = await tx
        .select({ id: serviceBundleLines.id })
        .from(serviceBundleLines)
        .where(eq(serviceBundleLines.serviceId, demo.id))
        .limit(1);

      if (appt || bundleLine) {
        await tx
          .update(services)
          .set({ active: false, updatedAt: new Date() })
          .where(eq(services.id, demo.id));
        deactivated++;
      } else {
        await tx.delete(services).where(inArray(services.id, [demo.id]));
        deleted++;
      }
    }

    const categoryIds = new Map<string, string>();
    for (const [index, categoryName] of ["Servicios", "Packs"].entries()) {
      let [category] = await tx
        .select({ id: serviceCategories.id })
        .from(serviceCategories)
        .where(sql`lower(${serviceCategories.name}) = lower(${categoryName})`)
        .limit(1);
      if (!category) {
        [category] = await tx
          .insert(serviceCategories)
          .values({ name: categoryName, sortOrder: index + 1, active: true })
          .returning({ id: serviceCategories.id });
      }
      categoryIds.set(categoryName, category.id);
    }

    let inserted = 0;
    let updated = 0;
    for (const item of catalog) {
      const categoryId = categoryIds.get(item.category)!;
      const [existing] = await tx
        .select({ id: services.id })
        .from(services)
        .where(sql`lower(${services.name}) = lower(${item.name})`)
        .limit(1);

      if (existing) {
        await tx
          .update(services)
          .set({ categoryId, taxRateId: taxRate.id, price: item.price, active: true, updatedAt: new Date() })
          .where(eq(services.id, existing.id));
        updated++;
      } else {
        await tx.insert(services).values({
          categoryId,
          taxRateId: taxRate.id,
          name: item.name,
          price: item.price,
          active: true,
        });
        inserted++;
      }
    }

    await tx.insert(auditLog).values({
      action: "CATALOGO_SERVICIOS_ACTUALIZADO",
      entity: "SERVICIO",
      details: { deleted, deactivated, inserted, updated, taxRate: taxRate.name },
    });

    return { deleted, deactivated, inserted, updated, taxRate: taxRate.name };
  });

  console.info("Catálogo actualizado:", result);
}

replaceServices()
  .then(async () => {
    await closeDb();
  })
  .catch(async (error: unknown) => {
    console.error("No se pudo actualizar el catálogo:", error);
    await closeDb();
    process.exitCode = 1;
  });
