import { z } from "zod";

export const taxRateInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  percentage: z
    .string()
    .regex(/^\d{1,3}([.,]\d{1,2})?$/, "Introduce un porcentaje válido")
    .refine((value) => Number(value.replace(",", ".")) <= 100, "El porcentaje máximo es 100"),
});
