import { z } from "zod";

const optionalTrimmedString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .or(z.literal(""));

export const clientInputSchema = z.object({
  firstName: z.string().trim().min(1, "El nombre es obligatorio").max(100),
  lastName: optionalTrimmedString(150),
  phone: optionalTrimmedString(30),
  email: z.union([z.email("Introduce un correo válido"), z.literal("")]).optional(),
  taxId: optionalTrimmedString(20),
  billingAddress: optionalTrimmedString(1000),
  notes: optionalTrimmedString(2000),
  active: z.boolean().default(true),
});

export type ClientInput = z.infer<typeof clientInputSchema>;
