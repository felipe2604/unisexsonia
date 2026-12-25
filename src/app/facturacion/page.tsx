import { redirect } from "next/navigation";

export default function InvoicingRedirectPage() {
  redirect("/caja?tab=facturacion");
}
