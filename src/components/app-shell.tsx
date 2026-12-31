"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import {
  BarChart3,
  Banknote,
  CalendarDays,
  ConciergeBell,
  Menu,
  Package,
  Scissors,
  Settings,
  Users,
  X,
  LogOut,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { AppointmentNotifications } from "@/components/appointment-notifications";

const navigation = [
  { name: "Agenda", shortName: "Citas", group: "Jornada", href: "/citas", icon: CalendarDays },
  { name: "Clientes", shortName: "Clientes", group: "Catálogo", href: "/clientes", icon: Users },
  { name: "Servicios", shortName: "Servicios", group: "Catálogo", href: "/catalogo-servicios", icon: Scissors },
  { name: "Productos", shortName: "Productos", group: "Catálogo", href: "/productos", icon: Package },
  { name: "Caja y facturación", shortName: "Caja", group: "Caja y facturación", href: "/caja", icon: Banknote },
  { name: "Estadísticas", shortName: "Estadísticas", group: "Administración", href: "/estadisticas", icon: BarChart3 },
  { name: "Configuración", shortName: "Ajustes", group: "Administración", href: "/configuracion", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const { data: session, status } = useSession();
  const currentPage = navigation.find((item) =>
    item.href === "/" ? pathname === "/" : pathname.startsWith(item.href),
  );

  return (
    <div className="min-h-screen salon:grid salon:grid-cols-[96px_minmax(0,1fr)]">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-[280px] flex-col bg-surface text-ink shadow-xl transition-transform duration-200 salon:sticky salon:top-0 salon:h-screen salon:w-auto salon:translate-x-0 salon:border-r salon:border-rule salon:shadow-none",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-[76px] items-center justify-between border-b border-rule px-5 salon:h-[84px] salon:justify-center salon:px-2">
          <Link href="/" title="Inicio" aria-label="Inicio" aria-current={pathname === "/" ? "page" : undefined} className="flex items-center gap-3 salon:flex-col salon:gap-1" onClick={() => setOpen(false)}>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-olive text-accent-ink shadow-sm">
              <Scissors className="h-[18px] w-[18px]" strokeWidth={1.7} aria-hidden="true" />
            </span>
            <span className="min-w-0 salon:hidden">
              <span className="block text-[11px] leading-4 text-muted">Peluquería</span>
              <span className="block truncate text-[15px] font-semibold leading-5 text-ink">Unisex Sonia</span>
            </span>
          </Link>
          <button
            type="button"
            className="rounded-full p-2 text-ink hover:bg-paper-3 salon:hidden"
            aria-label="Cerrar menú"
            onClick={() => setOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-5 salon:px-2 salon:py-3" aria-label="Navegación principal">
          <div className="space-y-1 salon:space-y-1.5">
            {navigation.map((item, index) => {
              const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              const startsGroup = index === 0 || navigation[index - 1]?.group !== item.group;
              return (
                <div key={item.href} className={cn(startsGroup && index > 0 && "salon:mt-2 salon:border-t salon:border-rule/60 salon:pt-2")}>
                  {startsGroup ? (
                    <p className="mb-2 mt-5 px-3 text-xs font-semibold text-muted first:mt-0 salon:sr-only">
                      {item.group}
                    </p>
                  ) : null}
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    aria-current={active ? "page" : undefined}
                    title={item.name}
                    className={cn(
                      "group relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-[13px] font-medium transition-colors duration-state-change salon:min-h-[62px] salon:flex-col salon:justify-center salon:gap-1 salon:px-1 salon:text-center salon:text-[10.5px] salon:leading-3",
                      active
                        ? "bg-olive text-accent-ink shadow-sm ring-1 ring-olive/10"
                        : "text-muted hover:bg-paper-2 hover:text-ink",
                    )}
                  >
                    <item.icon className="h-[18px] w-[18px] shrink-0 transition-transform duration-state-change group-hover:scale-105" strokeWidth={1.8} aria-hidden="true" />
                    <span className="salon:hidden">{item.name}</span>
                    <span className="hidden salon:block">{item.shortName}</span>
                  </Link>
                </div>
              );
            })}
          </div>
        </nav>
        <div className="hidden border-t border-rule/70 px-2 py-4 text-center salon:block">
          <span className="mx-auto mb-1 block h-1 w-6 rounded-full bg-sand/70" aria-hidden="true" />
          <span className="text-[10px] font-semibold tracking-wide text-muted">Sonia</span>
        </div>
      </aside>

      {open && (
        <button
          type="button"
          aria-label="Cerrar menú"
          className="fixed inset-0 z-30 bg-ink/20 salon:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      <main className="min-w-0">
        <header className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-rule/80 bg-surface/95 px-4 backdrop-blur-sm sm:px-6 salon:px-8">
          <button
            type="button"
            className="grid h-10 w-10 place-items-center rounded-md border border-rule bg-surface text-ink salon:hidden"
            aria-label="Abrir menú"
            onClick={() => setOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="hidden items-center gap-2 text-xs text-muted sm:flex">
            <ConciergeBell className="h-4 w-4" />
            <span>Unisex Sonia</span>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-ink">{currentPage?.name ?? (pathname === "/" ? "Inicio" : "Gestión")}</span>
          </div>
          <div className="ml-auto flex items-center gap-3">
            {status === "authenticated" && <AppointmentNotifications />}
            <button
              type="button"
              onClick={() => void signOut({ callbackUrl: "/login" })}
              className="flex min-h-10 items-center gap-2 rounded-md px-2 text-xs font-semibold text-ink transition-colors hover:bg-paper-3/70"
              aria-label="Cerrar sesión"
            >
              <span className="grid h-7 w-7 place-items-center rounded-full bg-olive text-[11px] font-semibold text-accent-ink">
                {(status === "loading" ? "C" : session?.user?.name?.slice(0, 1) ?? "C").toUpperCase()}
              </span>
              <span className="hidden sm:inline">{status === "loading" ? "Cuenta" : session?.user?.name ?? "Cuenta"}</span>
              <LogOut className="h-4 w-4 text-muted" aria-hidden="true" />
            </button>
          </div>
        </header>
        {children}
      </main>
    </div>
  );
}
