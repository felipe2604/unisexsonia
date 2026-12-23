const DECIMAL_PATTERN = /^\d+(?:[.,]\d+)?$/;

function parseScaledDecimal(value: string, scale: number): bigint {
  const normalized = value.trim().replace(",", ".");
  if (!DECIMAL_PATTERN.test(normalized)) {
    throw new Error("Importe decimal no válido.");
  }

  const [whole, fraction = ""] = normalized.split(".");
  if (fraction.length > scale) {
    throw new Error(`El importe admite un máximo de ${scale} decimales.`);
  }

  return BigInt(whole) * 10n ** BigInt(scale) +
    BigInt(fraction.padEnd(scale, "0") || "0");
}

export function parseEuroCents(value: string): bigint {
  return parseScaledDecimal(value, 2);
}

function roundDivide(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator / 2n) / denominator;
}

export type PricedLine = {
  unitPrice: string;
  quantity: string;
  taxPercentage: string;
  discount?: string;
};

export type TaxBreakdown = {
  percentage: string;
  taxableBaseCents: bigint;
  taxCents: bigint;
  totalCents: bigint;
};

export type Totals = {
  subtotalCents: bigint;
  discountCents: bigint;
  taxableBaseCents: bigint;
  taxCents: bigint;
  totalCents: bigint;
  taxBreakdown: TaxBreakdown[];
};

export function calculateInclusiveTotals(lines: PricedLine[]): Totals {
  const breakdown = new Map<string, TaxBreakdown>();
  let subtotalCents = 0n;
  let discountCents = 0n;

  for (const line of lines) {
    const unitPriceCents = parseScaledDecimal(line.unitPrice, 2);
    const quantityThousandths = parseScaledDecimal(line.quantity, 3);
    const rateHundredths = parseScaledDecimal(line.taxPercentage, 2);
    const lineDiscountCents = parseScaledDecimal(line.discount ?? "0", 2);

    if (unitPriceCents < 0n || quantityThousandths <= 0n || rateHundredths < 0n) {
      throw new Error("El precio, la cantidad o el impuesto no pueden ser negativos.");
    }

    const lineSubtotalCents = roundDivide(unitPriceCents * quantityThousandths, 1000n);
    if (lineDiscountCents > lineSubtotalCents) {
      throw new Error("El descuento no puede superar el importe de la línea.");
    }

    const lineTotalCents = lineSubtotalCents - lineDiscountCents;
    const lineTaxCents = roundDivide(
      lineTotalCents * rateHundredths,
      10_000n + rateHundredths,
    );
    const lineBaseCents = lineTotalCents - lineTaxCents;
    const rate = `${(rateHundredths / 100n).toString()}.${(rateHundredths % 100n)
      .toString()
      .padStart(2, "0")}`;
    const existing = breakdown.get(rate) ?? {
      percentage: rate,
      taxableBaseCents: 0n,
      taxCents: 0n,
      totalCents: 0n,
    };

    existing.taxableBaseCents += lineBaseCents;
    existing.taxCents += lineTaxCents;
    existing.totalCents += lineTotalCents;
    breakdown.set(rate, existing);
    subtotalCents += lineSubtotalCents;
    discountCents += lineDiscountCents;
  }

  const taxBreakdown = [...breakdown.values()];
  const taxableBaseCents = taxBreakdown.reduce((sum, item) => sum + item.taxableBaseCents, 0n);
  const taxCents = taxBreakdown.reduce((sum, item) => sum + item.taxCents, 0n);

  return {
    subtotalCents,
    discountCents,
    taxableBaseCents,
    taxCents,
    totalCents: subtotalCents - discountCents,
    taxBreakdown,
  };
}

export function formatEuroCents(cents: bigint): string {
  const negative = cents < 0n;
  const absolute = negative ? -cents : cents;
  const euros = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, "0");
  const formattedEuros = new Intl.NumberFormat("es-ES", { useGrouping: "always" }).format(euros);

  return `${negative ? "-" : ""}${formattedEuros},${fraction} €`;
}
