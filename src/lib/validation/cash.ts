import { z } from "zod";

const moneyAmount = z
  .string()
  .regex(/^\d{1,8}([.,]\d{1,2})?$/, "Introduce un importe válido");

export const openCashSchema = z.object({
  openingBalance: moneyAmount,
});

export const cashMovementSchema = z.object({
  type: z.enum(["ENTRADA", "SALIDA"]),
  amount: moneyAmount,
  reason: z.string().trim().min(3).max(500),
});

export const closeCashSchema = z.object({
  countedBalance: moneyAmount,
});
