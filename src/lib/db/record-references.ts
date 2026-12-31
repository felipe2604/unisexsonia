import { sql } from "drizzle-orm";
import {
  appointments, inventoryMovements, operationLines, operations,
  serviceBundleLines, serviceProductUsages,
} from "./schema";

export type RecordKind = "clients" | "products" | "services";

export function recordReferencesQuery(kind: RecordKind, id: string) {
  const related = kind === "clients"
    ? sql<boolean>`exists(select 1 from ${appointments} where ${appointments.clientId} = ${id})
        or exists(select 1 from ${operations} where ${operations.clientId} = ${id})`
    : kind === "products"
      ? sql<boolean>`exists(select 1 from ${operationLines} where ${operationLines.productId} = ${id})
          or exists(select 1 from ${inventoryMovements} where ${inventoryMovements.productId} = ${id})
          or exists(select 1 from ${serviceProductUsages} where ${serviceProductUsages.productId} = ${id})`
      : sql<boolean>`exists(select 1 from ${appointments} where ${appointments.serviceId} = ${id})
          or exists(select 1 from ${operationLines} where ${operationLines.serviceId} = ${id})
          or exists(select 1 from ${serviceBundleLines} where ${serviceBundleLines.serviceId} = ${id})
          or exists(select 1 from ${serviceProductUsages} where ${serviceProductUsages.serviceId} = ${id})`;
  return sql`select ${related} as related`;
}
