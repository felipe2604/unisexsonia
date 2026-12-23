import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { formatEuroCents, parseEuroCents, PricedLine } from "@/lib/money";

export type DocumentSnapshot = {
  id: string;
  documentType: "COMPLETA" | "SIMPLIFICADA" | "RECTIFICATIVA";
  number: number;
  seriesName: string;
  issuedAt: Date;
  issuerSnapshot: Record<string, unknown>;
  customerSnapshot: Record<string, unknown>;
  totalsSnapshot: Record<string, unknown>;
  correctedInvoiceId: string | null;
  lines: Array<PricedLine & { description: string }>;
};

export async function createInternalDocumentPdf(document: DocumentSnapshot) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([595, 842]);
  const { height } = page.getSize();
  let y = height - 50;

  const draw = (text: string, size = 10, isBold = false) => {
    page.drawText(text.slice(0, 180), {
      x: 50,
      y,
      size,
      font: isBold ? bold : font,
      color: rgb(0.12, 0.12, 0.11),
    });
    y -= size + 8;
  };

  draw("Peluqueria Unisex Sonia", 18, true);
  const issuerName = String(document.issuerSnapshot.commercialName ?? "Peluqueria Unisex Sonia");
  draw(String(document.issuerSnapshot.taxId ? `NIF: ${document.issuerSnapshot.taxId}` : issuerName), 10);
  if (document.issuerSnapshot.address) draw(String(document.issuerSnapshot.address), 9);

  y -= 8;
  draw("DOCUMENTO INTERNO - NO FISCAL", 14, true);
  draw(`Tipo: ${documentTypeLabel(document.documentType)}`, 11, true);
  draw(`${document.seriesName}-${document.number.toString().padStart(5, "0")}`, 12, true);
  draw(`Fecha: ${document.issuedAt.toLocaleString("es-ES", { timeZone: "Europe/Madrid" })}`, 9);

  y -= 8;
  draw("Cliente", 11, true);
  draw(String(document.customerSnapshot.name ?? "Cliente no identificado"), 10);
  if (document.customerSnapshot.taxId) draw(`NIF: ${document.customerSnapshot.taxId}`, 9);
  if (document.customerSnapshot.billingAddress) draw(String(document.customerSnapshot.billingAddress), 9);

  y -= 8;
  draw("Conceptos", 11, true);
  for (const line of document.lines) {
    const quantity = calculateQuantity(line.quantity);
    const unit = parseEuroCents(line.unitPrice);
    const discount = parseEuroCents(line.discount ?? "0");
    const gross = divideQuantity(unit, line.quantity) - discount;
    const sign = document.documentType === "RECTIFICATIVA" ? -1n : 1n;
    draw(`${line.description} | ${quantity.toFixed(quantity % 1 ? 3 : 0)} x ${formatEuroCents(unit)} | ${formatEuroCents(gross * sign)}`, 9);
  }

  y -= 8;
  draw(`Base imponible: ${String(document.totalsSnapshot.taxableBase ?? "")}`, 10, true);
  draw(`IVA: ${String(document.totalsSnapshot.tax ?? "")}`, 10);
  draw(`Total: ${String(document.totalsSnapshot.total ?? "")}`, 13, true);

  y -= 18;
  draw("Este documento no sustituye una factura fiscal ni acredita cumplimiento VERI*FACTU.", 9, true);
  draw("No utilizar para obligaciones fiscales reales.", 9);

  pdf.setTitle(`Documento interno ${document.seriesName}-${document.number}`);
  pdf.setSubject("Documento interno no fiscal");
  return pdf.save();
}

function calculateQuantity(value: string) {
  const normalized = value.replace(",", ".");
  return Number(normalized);
}

function divideQuantity(unitCents: bigint, quantity: string) {
  const normalized = quantity.trim().replace(",", ".");
  const [whole, fraction = ""] = normalized.split(".");
  const thousandths = BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, "0").slice(0, 3));
  return (unitCents * thousandths + 500n) / 1000n;
}

function documentTypeLabel(type: DocumentSnapshot["documentType"]) {
  return type === "COMPLETA" ? "Factura completa" : type === "SIMPLIFICADA" ? "Factura simplificada" : "Factura rectificativa";
}
