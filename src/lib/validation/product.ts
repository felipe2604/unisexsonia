import { z } from "zod";

const amount = z.string().regex(/^\d{1,8}([.,]\d{1,2})?$/, "Introduce un importe válido");
const quantity = z.string().regex(/^\d{1,9}([.,]\d{1,3})?$/, "Introduce una cantidad válida");

export const productInputSchema = z.object({
  name: z.string().trim().min(1).max(160),
  brand: z.string().trim().max(100).optional(),
  category: z.string().trim().max(100).optional(),
  internalCode: z.string().trim().max(80).optional(),
  purchasePrice: amount,
  salePrice: amount,
  taxRateId: z.uuid(),
  initialStock: quantity.default("0"),
  minimumStock: quantity.default("0"),
  unit: z.string().trim().min(1).max(20).default("unidad"),
  active: z.boolean().default(true),
});

export const productUpdateInputSchema = productInputSchema.omit({ initialStock: true });

export const stockMovementInputSchema = z.object({
  direction: z.enum(["ENTRADA", "SALIDA"]),
  quantity: quantity.refine((value) => Number(value.replace(",", ".")) > 0),
  reason: z.string().trim().min(3).max(500),
});
