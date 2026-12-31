import { NextResponse } from "next/server";
import { apiRequireUser } from "@/lib/api-auth";
import { getAppointmentNotifications } from "@/lib/db/appointment-notifications";

export async function GET() {
  const auth = await apiRequireUser();
  if ("response" in auth) return auth.response;

  const notifications = await getAppointmentNotifications();
  return NextResponse.json({ notifications }, { headers: { "Cache-Control": "no-store" } });
}
