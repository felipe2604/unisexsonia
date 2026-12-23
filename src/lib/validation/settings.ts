import { z } from "zod";

const optionalField = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));

export const businessSettingsInputSchema = z.object({
  commercialName: z.string().trim().min(1).max(160),
  legalName: optionalField(200),
  taxId: optionalField(20),
  address: optionalField(2000),
  postalCode: optionalField(10),
  locality: optionalField(100),
  province: optionalField(100),
  phone: optionalField(30),
  email: z.union([z.email().max(254), z.literal("")]).optional(),
});
