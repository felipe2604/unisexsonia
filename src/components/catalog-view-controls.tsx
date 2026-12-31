"use client";

import type { CatalogView, NameOrder } from "@/lib/catalog-view";

export function CatalogViewControls({ view, onChange }: { view: CatalogView; onChange: (view: CatalogView) => void }) {
  return (
    <div role="group" aria-label="Vista del catálogo" className="mt-4 inline-flex rounded-full border border-rule bg-surface p-1">
      {([["cards", "Tarjetas"], ["list", "Listado"]] as const).map(([value, label]) => (
        <button key={value} type="button" aria-pressed={view === value} onClick={() => onChange(value)}
          className={`min-h-10 rounded-full px-4 text-sm font-semibold ${view === value ? "bg-olive text-accent-ink" : "text-muted hover:bg-paper-2"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function NameSortButton({ order, onChange }: { order: NameOrder; onChange: (order: NameOrder) => void }) {
  return (
    <button type="button" onClick={() => onChange(order === "asc" ? "desc" : "asc")}
      className="min-h-10 text-left font-semibold text-olive hover:underline">
      Nombre {order === "asc" ? "↑" : "↓"}
      <span className="sr-only">{order === "asc" ? ", ordenar de Z a A" : ", ordenar de A a Z"}</span>
    </button>
  );
}
