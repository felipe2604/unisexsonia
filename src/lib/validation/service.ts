import { z } from "zod";

export const serviceInputSchema = z.object({
  name: z.string().trim().min(1, "El nombre es obligatorio").max(160),
  description: z.string().trim().max(2000).optional(),
  categoryId: z.union([z.uuid(), z.literal("")]).optional(),
  taxRateId: z.uuid("Selecciona un tipo impositivo"),
  price: z.string().regex(/^\d{1,8}([.,]\d{1,2})?$/, "Introduce un precio válido"),
  durationMinutes: z.number().int().positive().max(1440).optional(),
  favorite: z.boolean().default(false),
  active: z.boolean().default(true),
});

export type ServiceInput = z.infer<typeof serviceInputSchema>;
