import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: "ADMINISTRADOR" | "EMPLEADO";
      sessionVersion?: number;
    } & DefaultSession["user"];
  }

  interface User {
    role: "ADMINISTRADOR" | "EMPLEADO";
    sessionVersion: number;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    role?: "ADMINISTRADOR" | "EMPLEADO";
    sessionVersion?: number;
  }
}
