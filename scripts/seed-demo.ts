import { and, eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { closeDb, db } from "../src/lib/db";
import {
  auditLog,
  cashRegisters,
  clients,
  operations,
  operationLines,
  payments,
  products,
  serviceCategories,
  services,
  taxRates,
  users,
} from "../src/lib/db/schema";

async function seedDemo() {
  const [admin] = await db.select({ id: users.id }).from(users).limit(1);
  if (!admin) throw new Error("Crea primero el administrador con npm run db:seed.");

  let [tax21] = await db.select().from(taxRates).where(sql`lower(${taxRates.name}) = 'prueba iva 21%'`).limit(1);
  if (!tax21) {
    [tax21] = await db.insert(taxRates).values({ name: "PRUEBA IVA 21%", percentage: "21.00", active: true }).returning();
  }

  let [category] = await db.select().from(serviceCategories).where(sql`lower(${serviceCategories.name}) = 'prueba cabello'`).limit(1);
  if (!category) {
    [category] = await db.insert(serviceCategories).values({ name: "PRUEBA Cabello", sortOrder: 1, active: true }).returning();
  }

  const demoServices = [
    ["PRUEBA Corte dama", "Corte y acabado", "32.00", 45],
    ["PRUEBA Corte caballero", "Corte clásico", "18.00", 30],
    ["PRUEBA Coloración", "Coloración completa", "68.00", 120],
    ["PRUEBA Mechas", "Mechas de cabello", "78.00", 150],
    ["PRUEBA Peinado", "Peinado de ocasión", "28.00", 45],
  ] as const;
  const serviceRows = [];
  for (const [name, description, price, duration] of demoServices) {
    let [row] = await db.select().from(services).where(sql`lower(${services.name}) = lower(${name})`).limit(1);
    if (!row) {
      [row] = await db.insert(services).values({
        name,
        description,
        price,
        durationMinutes: duration,
        taxRateId: tax21.id,
        categoryId: category.id,
        favorite: name.includes("Corte"),
        active: true,
      }).returning();
    }
    serviceRows.push(row);
  }

  const demoProducts = [
    ["PRUEBA Champú profesional", "Marca Demo", "18.00", "12"],
    ["PRUEBA Mascarilla nutritiva", "Marca Demo", "24.00", "8"],
    ["PRUEBA Serum brillo", "Marca Demo", "14.50", "20"],
  ] as const;
  const productRows = [];
  for (const [name, brand, salePrice, stock] of demoProducts) {
    let [row] = await db.select().from(products).where(sql`lower(${products.name}) = lower(${name})`).limit(1);
    if (!row) {
      [row] = await db.insert(products).values({
        name,
        brand,
        category: "PRUEBA",
        internalCode: `DEMO-${productRows.length + 1}`,
        purchasePrice: "8.00",
        salePrice,
        taxRateId: tax21.id,
        stock,
        minimumStock: "2",
        unit: "unidad",
        active: true,
      }).returning();
    }
    productRows.push(row);
  }

  const demoClients = [
    ["PRUEBA Laura", "Martín", "600000001", "laura.prueba@example.com", "Calle Prueba 1, Madrid"],
    ["PRUEBA Carmen", "Ruiz", "600000002", "carmen.prueba@example.com", "Calle Prueba 2, Madrid"],
    ["PRUEBA Ana", "Sánchez", "600000003", "ana.prueba@example.com", "Calle Prueba 3, Madrid"],
    ["PRUEBA Marta", "Gil", "600000004", "marta.prueba@example.com", "Calle Prueba 4, Madrid"],
    ["PRUEBA Elena", "Moreno", "600000005", "elena.prueba@example.com", "Calle Prueba 5, Madrid"],
    ["PRUEBA Paula", "Díaz", "600000006", "paula.prueba@example.com", "Calle Prueba 6, Madrid"],
  ] as const;
  const clientRows = [];
  for (const [firstName, lastName, phone, email, billingAddress] of demoClients) {
    let [row] = await db.select().from(clients).where(sql`lower(${clients.firstName}) = lower(${firstName})`).limit(1);
    if (!row) {
      [row] = await db.insert(clients).values({
        firstName,
        lastName,
        phone,
        email,
        billingAddress,
        active: true,
      }).returning();
    }
    clientRows.push(row);
  }

  const businessDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  let [register] = await db
    .select()
    .from(cashRegisters)
    .where(and(eq(cashRegisters.businessDate, businessDate), sql`${cashRegisters.closedAt} is null`))
    .limit(1);
  if (!register) {
    [register] = await db.insert(cashRegisters).values({
      openedBy: admin.id,
      businessDate,
      openingBalance: "100.00",
    }).returning();
  }

  for (let index = 0; index < clientRows.length; index++) {
    const client = clientRows[index];
    const existing = await db
      .select({ id: operations.id })
      .from(operations)
      .where(and(eq(operations.clientId, client.id), eq(operations.notes, `Carga de prueba ${index + 1}`)))
      .limit(1);
    if (existing.length > 0) continue;

    const [operation] = await db.insert(operations).values({
      clientId: client.id,
      openedBy: admin.id,
      status: "COBRADA",
      notes: `Carga de prueba ${index + 1}`,
      discount: "0",
      completedAt: new Date(),
    }).returning();

    const service = serviceRows[index % serviceRows.length];
    await db.insert(operationLines).values({
      operationId: operation.id,
      type: "SERVICIO",
      serviceId: service.id,
      description: service.name,
      quantity: "1",
      unitPrice: service.price,
      taxPercentage: "21.00",
      discount: "0",
    });

    if (index % 2 === 0) {
      const product = productRows[index % productRows.length];
      await db.insert(operationLines).values({
        operationId: operation.id,
        type: "PRODUCTO",
        productId: product.id,
        description: product.name,
        quantity: "1",
        unitPrice: product.salePrice,
        taxPercentage: "21.00",
        discount: "0",
      });
    }

    const [lineTotal] = await db
      .select({ sum: sql<string>`coalesce(sum(unit_price * quantity - discount), 0)::text` })
      .from(operationLines)
      .where(eq(operationLines.operationId, operation.id));
    await db.insert(payments).values({
      operationId: operation.id,
      cashRegisterId: register.id,
      method: index % 3 === 0 ? "TARJETA" : "EFECTIVO",
      amount: normalizeAmount(lineTotal.sum),
      idempotencyKey: randomUUID(),
      createdBy: admin.id,
    });
  }

  await db.insert(auditLog).values({
    userId: admin.id,
    action: "DATOS_PRUEBA_CARGADOS",
    entity: "SISTEMA",
    details: { clients: clientRows.length, services: serviceRows.length, products: productRows.length },
  });
}

function normalizeAmount(value: string) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(2) : "0.00";
}

seedDemo()
  .then(async () => {
    console.info("Datos de prueba cargados.");
    await closeDb();
  })
  .catch(async (error: unknown) => {
    console.error("No se pudieron cargar los datos de prueba:", error);
    await closeDb();
    process.exitCode = 1;
  });
