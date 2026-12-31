import { redirect } from "next/navigation";

export default function OpenOperationsRedirect() {
  redirect("/citas?operaciones=1");
}
