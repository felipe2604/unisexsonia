import assert from "node:assert/strict";
import test from "node:test";
import { calculateInclusiveTotals, formatEuroCents } from "./money.ts";

test("separa correctamente la base y el IVA cuando el precio ya lo incluye", () => {
  const totals = calculateInclusiveTotals([
    { unitPrice: "12,10", quantity: "1", taxPercentage: "21" },
  ]);

  assert.equal(totals.taxableBaseCents, 1000n);
  assert.equal(totals.taxCents, 210n);
  assert.equal(totals.totalCents, 1210n);
});

test("aplica el descuento antes de calcular el impuesto incluido", () => {
  const totals = calculateInclusiveTotals([
    { unitPrice: "12.10", quantity: "1", taxPercentage: "21", discount: "1.10" },
  ]);

  assert.equal(totals.discountCents, 110n);
  assert.equal(totals.totalCents, 1100n);
  assert.equal(totals.taxCents, 191n);
});

test("formatea euros sin perder céntimos", () => {
  assert.equal(formatEuroCents(123456n), "1.234,56 €");
});

test("rechaza cantidades no positivas y descuentos superiores a la línea", () => {
  assert.throws(() =>
    calculateInclusiveTotals([{ unitPrice: "5", quantity: "0", taxPercentage: "21" }]),
  );
  assert.throws(() =>
    calculateInclusiveTotals([
      { unitPrice: "5", quantity: "1", taxPercentage: "21", discount: "5.01" },
    ]),
  );
});
