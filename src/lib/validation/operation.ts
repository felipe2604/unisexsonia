import { z } from "zod";

export const openOperationSchema = z.object({
  clientId: z.uuid("Selecciona un cliente"),
  notes: z.string().trim().max(2000).optional(),
});

export const operationLineInputSchema = z.object({
  type: z.enum(["SERVICIO", "PRODUCTO"]),
  itemId: z.uuid(),
  quantity: z
    .string()
    .regex(/^\d{1,7}([.,]\d{1,3})?$/, "Introduce una cantidad válida")
    .refine((value) => Number(value.replace(",", ".")) > 0, "La cantidad debe ser mayor que cero"),
});

export const paymentInputSchema = z.object({
  payments: z
    .array(
      z.object({
        method: z.enum(["EFECTIVO", "TARJETA", "BIZUM"]),
        amount: z.string().regex(/^\d{1,8}([.,]\d{1,2})?$/, "Introduce un importe válido"),
        idempotencyKey: z.uuid(),
      }),
    )
    .min(1)
    .max(3),
}).refine(
  ({ payments }) =>
    new Set(payments.map((payment) => payment.method)).size === payments.length &&
    new Set(payments.map((payment) => payment.idempotencyKey)).size === payments.length,
  "No repitas métodos de pago ni identificadores.",
);
