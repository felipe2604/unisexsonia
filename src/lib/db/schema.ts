import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const timestamps = () => ({
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userRoleEnum = pgEnum("user_role", ["ADMINISTRADOR", "EMPLEADO"]);
export const operationStatusEnum = pgEnum("operation_status", [
  "ABIERTA",
  "PENDIENTE_COBRO",
  "COBRADA",
  "CANCELADA",
]);
export const operationLineTypeEnum = pgEnum("operation_line_type", ["SERVICIO", "PRODUCTO"]);
export const appointmentStatusEnum = pgEnum("appointment_status", [
  "PROGRAMADA",
  "CONFIRMADA",
  "COMPLETADA",
  "CANCELADA",
  "NO_PRESENTADO",
]);
export const paymentMethodEnum = pgEnum("payment_method", ["EFECTIVO", "TARJETA", "BIZUM"]);
export const invoiceTypeEnum = pgEnum("invoice_type", [
  "COMPLETA",
  "SIMPLIFICADA",
  "RECTIFICATIVA",
]);
export const invoiceStatusEnum = pgEnum("invoice_status", [
  "EMITIDA",
  "ANULADA",
  "RECTIFICADA",
]);
export const inventoryMovementTypeEnum = pgEnum("inventory_movement_type", [
  "ENTRADA",
  "CONSUMO",
  "VENTA",
  "AJUSTE",
  "DEVOLUCION",
]);
export const cashMovementTypeEnum = pgEnum("cash_movement_type", ["ENTRADA", "SALIDA"]);
export const appointmentViewEnum = pgEnum("appointment_view", ["day", "week", "month"]);

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: varchar("email", { length: 254 }).notNull(),
    name: varchar("name", { length: 160 }).notNull(),
    passwordHash: text("password_hash").notNull(),
    role: userRoleEnum("role").notNull().default("EMPLEADO"),
    active: boolean("active").notNull().default(true),
    sessionVersion: integer("session_version").notNull().default(0),
    ...timestamps(),
  },
  (table) => [uniqueIndex("users_email_unique").on(sql`lower(${table.email})`)],
);

export const appointmentPreferences = pgTable("appointment_preferences", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  defaultView: appointmentViewEnum("default_view").notNull().default("week"),
});

export const clients = pgTable(
  "clients",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    firstName: varchar("first_name", { length: 100 }).notNull(),
    lastName: varchar("last_name", { length: 150 }),
    phone: varchar("phone", { length: 30 }),
    email: varchar("email", { length: 254 }),
    taxId: varchar("tax_id", { length: 20 }),
    billingAddress: text("billing_address"),
    notes: text("notes"),
    active: boolean("active").notNull().default(true),
    isGeneric: boolean("is_generic").notNull().default(false),
    ...timestamps(),
  },
  (table) => [
    index("clients_name_idx").on(table.firstName, table.lastName),
    index("clients_phone_idx").on(table.phone),
    uniqueIndex("clients_single_generic_unique")
      .on(table.isGeneric)
      .where(sql`${table.isGeneric} = true`),
  ],
);

export const taxRates = pgTable("tax_rates", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 80 }).notNull(),
  percentage: numeric("percentage", { precision: 5, scale: 2 }).notNull(),
  active: boolean("active").notNull().default(true),
  ...timestamps(),
}, (table) => [
  uniqueIndex("tax_rates_name_unique").on(sql`lower(${table.name})`),
]);

export const serviceCategories = pgTable(
  "service_categories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 100 }).notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    ...timestamps(),
  },
  (table) => [uniqueIndex("service_categories_name_unique").on(sql`lower(${table.name})`)],
);

export const services = pgTable(
  "services",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    categoryId: uuid("category_id").references(() => serviceCategories.id, {
      onDelete: "restrict",
    }),
    taxRateId: uuid("tax_rate_id").references(() => taxRates.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 160 }).notNull(),
    description: text("description"),
    price: numeric("price", { precision: 10, scale: 2 }).notNull(),
    durationMinutes: integer("duration_minutes"),
    favorite: boolean("favorite").notNull().default(false),
    active: boolean("active").notNull().default(true),
    ...timestamps(),
  },
  (table) => [index("services_active_name_idx").on(table.active, table.name)],
);

export const serviceBundles = pgTable("service_bundles", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  active: boolean("active").notNull().default(true),
  ...timestamps(),
});

export const serviceBundleLines = pgTable(
  "service_bundle_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    bundleId: uuid("bundle_id")
      .notNull()
      .references(() => serviceBundles.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "restrict" }),
    quantity: integer("quantity").notNull().default(1),
  },
  (table) => [
    uniqueIndex("service_bundle_service_unique").on(table.bundleId, table.serviceId),
    check("service_bundle_quantity_positive", sql`${table.quantity} > 0`),
  ],
);

export const products = pgTable(
  "products",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 160 }).notNull(),
    brand: varchar("brand", { length: 100 }),
    category: varchar("category", { length: 100 }),
    internalCode: varchar("internal_code", { length: 80 }),
    purchasePrice: numeric("purchase_price", { precision: 10, scale: 2 }).notNull().default("0"),
    salePrice: numeric("sale_price", { precision: 10, scale: 2 }).notNull().default("0"),
    taxRateId: uuid("tax_rate_id").references(() => taxRates.id, { onDelete: "restrict" }),
    stock: numeric("stock", { precision: 12, scale: 3 }).notNull().default("0"),
    minimumStock: numeric("minimum_stock", { precision: 12, scale: 3 }).notNull().default("0"),
    unit: varchar("unit", { length: 20 }).notNull().default("unidad"),
    active: boolean("active").notNull().default(true),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("products_internal_code_unique")
      .on(table.internalCode)
      .where(sql`${table.internalCode} IS NOT NULL`),
    index("products_active_name_idx").on(table.active, table.name),
  ],
);

export const serviceProductUsages = pgTable(
  "service_product_usages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    quantity: numeric("quantity", { precision: 12, scale: 3 }).notNull(),
  },
  (table) => [
    uniqueIndex("service_product_usage_unique").on(table.serviceId, table.productId),
    check("service_product_usage_positive", sql`${table.quantity} > 0`),
  ],
);

export const operations = pgTable(
  "operations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    openedBy: uuid("opened_by").references(() => users.id, { onDelete: "set null" }),
    status: operationStatusEnum("status").notNull().default("ABIERTA"),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    notes: text("notes"),
    discount: numeric("discount", { precision: 10, scale: 2 }).notNull().default("0"),
    ...timestamps(),
  },
  (table) => [index("operations_status_opened_idx").on(table.status, table.openedAt)],
);

export const appointments = pgTable(
  "appointments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    operationId: uuid("operation_id").references(() => operations.id, { onDelete: "restrict" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "restrict" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    status: appointmentStatusEnum("status").notNull().default("PROGRAMADA"),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (table) => [
    index("appointments_starts_at_idx").on(table.startsAt),
    index("appointments_client_starts_at_idx").on(table.clientId, table.startsAt),
    uniqueIndex("appointments_operation_unique").on(table.operationId),
    check("appointment_duration_positive", sql`${table.durationMinutes} > 0`),
    check("appointment_end_after_start", sql`${table.endsAt} > ${table.startsAt}`),
  ],
);

export const operationLines = pgTable(
  "operation_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    operationId: uuid("operation_id")
      .notNull()
      .references(() => operations.id, { onDelete: "restrict" }),
    type: operationLineTypeEnum("type").notNull(),
    serviceId: uuid("service_id").references(() => services.id, { onDelete: "set null" }),
    productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
    description: varchar("description", { length: 240 }).notNull(),
    quantity: numeric("quantity", { precision: 10, scale: 3 }).notNull().default("1"),
    unitPrice: numeric("unit_price", { precision: 10, scale: 2 }).notNull(),
    taxPercentage: numeric("tax_percentage", { precision: 5, scale: 2 }).notNull(),
    discount: numeric("discount", { precision: 10, scale: 2 }).notNull().default("0"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("operation_lines_operation_idx").on(table.operationId),
    check("operation_line_quantity_positive", sql`${table.quantity} > 0`),
    check(
      "operation_line_product_or_service",
      sql`(${table.type} = 'SERVICIO' AND ${table.serviceId} IS NOT NULL AND ${table.productId} IS NULL)
        OR (${table.type} = 'PRODUCTO' AND ${table.productId} IS NOT NULL AND ${table.serviceId} IS NULL)`,
    ),
  ],
);

export const inventoryMovements = pgTable(
  "inventory_movements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    operationLineId: uuid("operation_line_id").references(() => operationLines.id, {
      onDelete: "restrict",
    }),
    type: inventoryMovementTypeEnum("type").notNull(),
    quantity: numeric("quantity", { precision: 12, scale: 3 }).notNull(),
    reason: text("reason"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("inventory_movements_product_date_idx").on(table.productId, table.createdAt),
    uniqueIndex("inventory_movement_operation_product_unique")
      .on(table.operationLineId, table.productId)
      .where(sql`${table.operationLineId} IS NOT NULL`),
  ],
);

export const cashRegisters = pgTable(
  "cash_registers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    openedBy: uuid("opened_by").references(() => users.id, { onDelete: "set null" }),
    closedBy: uuid("closed_by").references(() => users.id, { onDelete: "set null" }),
    businessDate: date("business_date").notNull(),
    openingBalance: numeric("opening_balance", { precision: 10, scale: 2 }).notNull(),
    countedBalance: numeric("counted_balance", { precision: 10, scale: 2 }),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("cash_register_one_open_per_day")
      .on(table.businessDate)
      .where(sql`${table.closedAt} IS NULL`),
  ],
);

export const cashMovements = pgTable(
  "cash_movements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    cashRegisterId: uuid("cash_register_id")
      .notNull()
      .references(() => cashRegisters.id, { onDelete: "restrict" }),
    type: cashMovementTypeEnum("type").notNull(),
    amount: numeric("amount", { precision: 10, scale: 2 }).notNull(),
    reason: text("reason").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("cash_movements_register_idx").on(table.cashRegisterId)],
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    operationId: uuid("operation_id")
      .notNull()
      .references(() => operations.id, { onDelete: "restrict" }),
    cashRegisterId: uuid("cash_register_id").references(() => cashRegisters.id, {
      onDelete: "restrict",
    }),
    method: paymentMethodEnum("method").notNull(),
    amount: numeric("amount", { precision: 10, scale: 2 }).notNull(),
    idempotencyKey: uuid("idempotency_key").notNull().unique(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("payments_operation_idx").on(table.operationId)],
);

export const invoiceSeries = pgTable(
  "invoice_series",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 40 }).notNull(),
    documentType: invoiceTypeEnum("document_type").notNull(),
    nextNumber: integer("next_number").notNull().default(1),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("invoice_series_name_unique").on(table.name)],
);

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    operationId: uuid("operation_id")
      .notNull()
      .references(() => operations.id, { onDelete: "restrict" }),
    seriesId: uuid("series_id")
      .notNull()
      .references(() => invoiceSeries.id, { onDelete: "restrict" }),
    correctedInvoiceId: uuid("corrected_invoice_id"),
    documentType: invoiceTypeEnum("document_type").notNull(),
    status: invoiceStatusEnum("status").notNull().default("EMITIDA"),
    number: integer("number").notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
    issuerSnapshot: jsonb("issuer_snapshot").$type<Record<string, unknown>>().notNull(),
    customerSnapshot: jsonb("customer_snapshot").$type<Record<string, unknown>>().notNull(),
    totalsSnapshot: jsonb("totals_snapshot").$type<Record<string, unknown>>().notNull(),
    fiscalValidationStatus: varchar("fiscal_validation_status", { length: 40 })
      .notNull()
      .default("PENDIENTE_VALIDACION"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("invoice_series_number_unique").on(table.seriesId, table.number),
    uniqueIndex("invoice_one_active_per_operation")
      .on(table.operationId)
      .where(sql`${table.status} = 'EMITIDA'`),
    index("invoices_issued_at_idx").on(table.issuedAt),
  ],
);

export const invoiceLines = pgTable(
  "invoice_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "restrict" }),
    description: varchar("description", { length: 240 }).notNull(),
    quantity: numeric("quantity", { precision: 10, scale: 3 }).notNull(),
    unitPrice: numeric("unit_price", { precision: 10, scale: 2 }).notNull(),
    taxPercentage: numeric("tax_percentage", { precision: 5, scale: 2 }).notNull(),
    discount: numeric("discount", { precision: 10, scale: 2 }).notNull().default("0"),
    total: numeric("total", { precision: 10, scale: 2 }).notNull(),
  },
  (table) => [
    index("invoice_lines_invoice_idx").on(table.invoiceId),
    check("invoice_line_quantity_positive", sql`${table.quantity} > 0`),
  ],
);

export const businessSettings = pgTable(
  "business_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    commercialName: varchar("commercial_name", { length: 160 }).notNull(),
    legalName: varchar("legal_name", { length: 200 }),
    taxId: varchar("tax_id", { length: 20 }),
    address: text("address"),
    postalCode: varchar("postal_code", { length: 10 }),
    locality: varchar("locality", { length: 100 }),
    province: varchar("province", { length: 100 }),
    phone: varchar("phone", { length: 30 }),
    email: varchar("email", { length: 254 }),
    fiscalIntegrationValidated: boolean("fiscal_integration_validated").notNull().default(false),
    ...timestamps(),
  },
  () => [uniqueIndex("business_settings_singleton_unique").on(sql`(true)`)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    action: varchar("action", { length: 100 }).notNull(),
    entity: varchar("entity", { length: 100 }).notNull(),
    entityId: uuid("entity_id"),
    details: jsonb("details").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("audit_log_entity_date_idx").on(table.entity, table.entityId, table.createdAt)],
);
