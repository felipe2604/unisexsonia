import { and, eq } from "drizzle-orm";
import type { db } from "@/lib/db";
import { services, taxRates } from "@/lib/db/schema";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function serviceLineSnapshot(tx: Transaction, serviceId: string) {
  const [service] = await tx.select({
    id: services.id,
    name: services.name,
    price: services.price,
    taxRateId: services.taxRateId,
  }).from(services).where(and(eq(services.id, serviceId), eq(services.active, true))).limit(1);
  if (!service?.taxRateId) return { error: "SERVICE_NOT_AVAILABLE" as const };

  const [rate] = await tx.select({ percentage: taxRates.percentage }).from(taxRates)
    .where(and(eq(taxRates.id, service.taxRateId), eq(taxRates.active, true))).limit(1);
  if (!rate) return { error: "TAX_NOT_AVAILABLE" as const };
  return { service, taxPercentage: rate.percentage };
}
