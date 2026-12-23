import { NextResponse } from "next/server";
import { AuthenticationError, AuthorizationError, requireAdmin, requireUser } from "@/lib/authz";

export async function apiRequireUser() {
  try {
    return { user: await requireUser() } as const;
  } catch (error) {
    if (error instanceof AuthenticationError) {
      return { response: NextResponse.json({ error: error.message }, { status: 401 }) } as const;
    }
    throw error;
  }
}

export async function apiRequireAdmin() {
  try {
    return { user: await requireAdmin() } as const;
  } catch (error) {
    if (error instanceof AuthenticationError) {
      return { response: NextResponse.json({ error: error.message }, { status: 401 }) } as const;
    }
    if (error instanceof AuthorizationError) {
      return { response: NextResponse.json({ error: error.message }, { status: 403 }) } as const;
    }
    throw error;
  }
}
