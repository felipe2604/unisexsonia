"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import {
  BarChart3,
  Banknote,
  ClipboardPlus,
  ConciergeBell,
  LayoutDashboard,
  Menu,
  Package,
  Scissors,
  Settings,
  Users,
  X,
  LogOut,
  ReceiptText,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

const navigation = [
  { name: "Inicio", href: "/", icon: LayoutDashboard },
  { name: "Servicios abiertos", href: "/servicios-abiertos", icon: ClipboardPlus },
  { name: "Clientes", href: "/clientes", icon: Users },
  { name: "Servicios", href: "/catalogo-servicios", icon: Scissors },
  { name: "Productos", href: "/productos", icon: Package },
  { name: "Caja", href: "/caja", icon: Banknote },
  { name: "Facturación", href: "/facturacion", icon: ReceiptText },
  { name: "Estadísticas", href: "/estadisticas", icon: BarChart3 },
  { name: "Configuración", href: "/configuracion", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const { data: session, status } = useSession();

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[240px_1fr]">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 w-[280px] bg-olive text-white transition-transform lg:static lg:w-auto lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-20 items-center justify-between px-5">
          <Link href="/" className="flex items-center gap-3" onClick={() => setOpen(false)}>
            <span className="grid h-10 w-10 place-items-center rounded-full border border-sand/60">
              <Scissors className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-sm font-semibold leading-tight">PELUQUERÍA</span>
              <span className="block font-serif text-xl leading-tight tracking-wide">Unisex Sonia</span>
            </span>
          </Link>
          <button
            type="button"
            className="rounded-md p-2 lg:hidden"
            aria-label="Cerrar menú"
            onClick={() => setOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <nav className="px-3 py-4" aria-label="Navegación principal">
          {navigation.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className={cn(
                  "mb-1 flex min-h-11 items-center gap-3 rounded-md px-3 text-sm transition-colors",
                  active ? "bg-white text-olive" : "text-white/85 hover:bg-white/10 hover:text-white",
                )}
              >
                <item.icon className="h-4 w-4" aria-hidden="true" />
                {item.name}
              </Link>
            );
          })}
        </nav>
      </aside>

      {open && (
        <button
          type="button"
          aria-label="Cerrar menú"
          className="fixed inset-0 z-30 bg-black/30 lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      <main className="min-w-0">
        <header className="flex h-16 items-center justify-between border-b border-olive/10 bg-white px-4 lg:px-8">
          <button
            type="button"
            className="rounded-md border border-olive/15 p-2 lg:hidden"
            aria-label="Abrir menú"
            onClick={() => setOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="hidden items-center gap-2 text-sm text-ink/60 sm:flex">
            <ConciergeBell className="h-4 w-4" />
            Gestión diaria
          </div>
          <button
            type="button"
            onClick={() => void signOut({ callbackUrl: "/login" })}
            className="flex items-center gap-2 rounded-full bg-sand/35 px-3 py-2 text-sm font-semibold text-olive"
            aria-label="Cerrar sesión"
          >
            <span>{status === "loading" ? "Cuenta" : session?.user?.name ?? "Cuenta"}</span>
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>
        {children}
      </main>
    </div>
  );
}
