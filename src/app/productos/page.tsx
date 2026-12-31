"use client";

import { AppShell } from "@/components/app-shell";
import { CatalogViewControls, NameSortButton } from "@/components/catalog-view-controls";
import { DeleteRecordButton } from "@/components/delete-record-button";
import { InactiveFilter } from "@/components/inactive-filter";
import { useToast } from "@/components/toast-provider";
import { visibleRecords } from "@/lib/active-records";
import { sortByName, type CatalogView, type NameOrder } from "@/lib/catalog-view";
import { useSession } from "next-auth/react";
import { FormEvent, useCallback, useEffect, useState } from "react";

type TaxRate = { id: string; name: string; percentage: string };
type Product = {
  id: string;
  name: string;
  brand: string | null;
  category: string | null;
  internalCode: string | null;
  purchasePrice: string;
  salePrice: string;
  taxRateId: string | null;
  taxPercentage: string | null;
  stock: string;
  minimumStock: string;
  unit: string;
  active: boolean;
};

export default function ProductsPage() {
  const { data: session } = useSession();
  const toast = useToast();
  const isAdmin = session?.user?.role === "ADMINISTRADOR";
  const [products, setProducts] = useState<Product[]>([]);
  const [showInactive, setShowInactive] = useState(false);
  const [view, setView] = useState<CatalogView>("cards");
  const [nameOrder, setNameOrder] = useState<NameOrder>("asc");
  const [rates, setRates] = useState<TaxRate[]>([]);
  const [editing, setEditing] = useState<Product | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [stockProduct, setStockProduct] = useState<Product | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [togglingProductId, setTogglingProductId] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const [productResponse, rateResponse] = await Promise.all([
        fetch(isAdmin ? "/api/products?includeInactive=1" : "/api/products", { signal }),
        fetch("/api/tax-rates", { signal }),
      ]);
      const [productResult, rateResult] = await Promise.all([productResponse.json(), rateResponse.json()]);
      if (!productResponse.ok) throw new Error(productResult.error);
      if (!rateResponse.ok) throw new Error(rateResult.error);
      if (signal?.aborted) return;
      setProducts(productResult.products);
      setRates(rateResult.taxRates);
    } catch (reason) {
      if (signal?.aborted) return;
      setError(reason instanceof Error ? reason.message : "No se pudo cargar el inventario.");
    }
  }, [isAdmin]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const displayedProducts = visibleRecords(products, isAdmin && showInactive);

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const formData = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    const payload = {
      name: formData.get("name"),
      brand: formData.get("brand"),
      category: formData.get("category"),
      internalCode: formData.get("internalCode"),
      purchasePrice: formData.get("purchasePrice"),
      salePrice: formData.get("salePrice"),
      taxRateId: formData.get("taxRateId"),
      initialStock: formData.get("initialStock") || "0",
      minimumStock: formData.get("minimumStock") || "0",
      unit: formData.get("unit"),
      active: editing?.active ?? true,
    };
    try {
      const response = await fetch(editing ? `/api/products/${editing.id}` : "/api/products", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo guardar el producto.");
      setFormOpen(false);
      setEditing(null);
      toast.success(editing ? "Producto actualizado." : "Producto creado.");
      await load();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "No se pudo guardar el producto.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function registerStock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stockProduct) return;
    const formData = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/products/${stockProduct.id}/stock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          direction: formData.get("direction"),
          quantity: formData.get("quantity"),
          reason: formData.get("reason"),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo registrar el movimiento.");
      setStockProduct(null);
      toast.success("Movimiento de inventario registrado.");
      await load();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "No se pudo registrar el movimiento.";
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleProduct(product: Product) {
    setError("");
    setTogglingProductId(product.id);
    try {
      const response = await fetch(`/api/products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: product.name,
          brand: product.brand ?? "",
          category: product.category ?? "",
          internalCode: product.internalCode ?? "",
          purchasePrice: product.purchasePrice,
          salePrice: product.salePrice,
          taxRateId: product.taxRateId,
          minimumStock: product.minimumStock,
          unit: product.unit,
          active: !product.active,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "No se pudo cambiar el estado del producto.");
      const message = product.active ? "Producto desactivado." : "Producto activado.";
      toast.success(message);
      await load();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "No se pudo cambiar el estado del producto.";
      setError(message);
      toast.error(message);
    } finally {
      setTogglingProductId(null);
    }
  }

  function productActions(product: Product) {
    if (!isAdmin) return null;
    return (
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-9 items-center gap-1.5 text-xs text-muted">
          <input type="checkbox" checked={product.active} disabled={togglingProductId === product.id}
            onChange={() => void toggleProduct(product)}
            aria-label={`${product.active ? "Desactivar" : "Activar"} ${product.name}`} className="h-4 w-4 accent-olive" />
          {product.active ? "Activo" : "Inactivo"}
        </label>
        <button type="button" onClick={() => { setEditing(product); setFormOpen(true); setError(""); }} className="min-h-9 rounded-full border border-rule/80 px-3 text-xs font-semibold text-olive hover:bg-paper-2">Editar</button>
        {product.active && <button type="button" onClick={() => setStockProduct(product)} className="min-h-9 rounded-full bg-olive px-3 text-xs font-semibold text-accent-ink shadow-sm hover:bg-olive/90">Stock</button>}
      </div>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-[1100px] px-4 py-6 lg:px-8 lg:py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-ink">Productos</h1>
            <p className="mt-1 text-sm text-muted">Existencias y venta de productos</p>
          </div>
          {isAdmin && <button type="button" onClick={() => { setEditing(null); setFormOpen(true); setError(""); }} className="min-h-11 rounded-full bg-olive px-5 text-sm font-semibold text-accent-ink shadow-sm transition-colors hover:bg-olive/90">Añadir producto</button>}
        </div>
        {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
        <CatalogViewControls view={view} onChange={setView} />
        {view === "list" && displayedProducts.length > 0 ? (
          <div className="mt-5 overflow-x-auto rounded-xl border border-rule/70 bg-surface shadow-sm">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="border-b border-rule/50 bg-paper-2/60 text-xs text-muted">
                <tr>
                  <th scope="col" aria-sort={nameOrder === "asc" ? "ascending" : "descending"} className="px-5">
                    <NameSortButton order={nameOrder} onChange={setNameOrder} />
                  </th>
                  <th scope="col" className="px-4 py-3">Stock</th>
                  <th scope="col" className="px-4 py-3">Precio</th>
                  <th scope="col" className="px-4 py-3">Estado</th>
                  {isAdmin && <th scope="col" className="px-4 py-3">Acciones</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-rule/40">
                {sortByName(displayedProducts, nameOrder).map((product) => {
                  const low = Number(product.stock) <= Number(product.minimumStock);
                  return (
                    <tr key={product.id} className={product.active ? "" : "opacity-65"}>
                      <td className="px-5 py-4"><span className="font-semibold text-ink">{product.name}</span><span className="block text-xs text-muted">{product.brand || product.category || "Producto"}</span></td>
                      <td className="px-4 py-4 tabular-nums">{product.stock} {product.unit}<span className="block text-xs text-muted">Mín: {product.minimumStock}</span></td>
                      <td className="px-4 py-4 tabular-nums">{product.salePrice} €<span className="block text-xs text-muted">IVA {product.taxPercentage ?? "—"}%</span></td>
                      <td className="px-4 py-4">{!product.active ? "Inactivo" : low ? "Stock bajo" : "Disponible"}</td>
                      {isAdmin && <td className="px-4 py-4">{productActions(product)}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {displayedProducts.map((product) => {
            const stockVal = Number(product.stock);
            const minVal = Number(product.minimumStock);
            const low = stockVal <= minVal;
            const ratio = minVal > 0 ? Math.min(100, Math.round((stockVal / (minVal * 2)) * 100)) : stockVal > 0 ? 100 : 0;
            return (
              <article key={product.id} className={`flex flex-col justify-between rounded-xl border border-rule/70 bg-surface p-5 shadow-sm transition-shadow hover:shadow-md ${product.active ? "" : "opacity-65"}`}>
                <div>
                  <div className="flex justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="truncate font-semibold text-ink">{product.name}</h2>
                      <p className="mt-1 text-xs text-muted">{product.brand || product.category || "Producto"}</p>
                    </div>
                    <span className={product.active ? (low ? "h-fit shrink-0 rounded-full bg-warning-container px-2.5 py-0.5 text-xs font-semibold text-on-warning-container" : "h-fit shrink-0 rounded-full bg-success-container px-2.5 py-0.5 text-xs font-semibold text-success") : "h-fit shrink-0 rounded-full bg-paper-3 px-2.5 py-0.5 text-xs font-semibold text-muted"}>
                      {!product.active ? "Inactivo" : low ? "Stock bajo" : "Disponible"}
                    </span>
                  </div>
                  <div className="mt-4">
                    <div className="flex justify-between text-xs tabular-nums text-muted">
                      <span>Stock: <strong className="text-ink">{product.stock} {product.unit}</strong></span>
                      <span>Mín: {product.minimumStock}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-paper-3">
                      <div className={`h-full rounded-full transition-all ${low ? "bg-sand" : "bg-success"}`} style={{ width: `${ratio}%` }} />
                    </div>
                  </div>
                </div>
                <div className="mt-4 border-t border-rule/40 pt-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-lg font-semibold tabular-nums text-olive">{product.salePrice} €</p>
                    <span className="text-xs tabular-nums text-muted">IVA {product.taxPercentage ?? "—"}%</span>
                  </div>
                  {isAdmin && <div className="mt-3">{productActions(product)}</div>}
                </div>
              </article>
            );
          })}
          {displayedProducts.length === 0 && <p className="rounded-xl border border-rule/70 bg-surface p-8 text-center text-sm text-muted shadow-sm sm:col-span-2 lg:col-span-3">{showInactive && isAdmin ? "No hay productos en el catálogo." : "No hay productos activos en el catálogo."}</p>}
        </div>
        )}
        {isAdmin && <InactiveFilter checked={showInactive} onChange={setShowInactive} />}
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink/30 p-4 backdrop-blur-[2px]">
          <form onSubmit={saveProduct} className="my-auto grid max-h-[92vh] w-full max-w-xl gap-3 overflow-y-auto rounded-xl border border-rule bg-surface p-6 shadow-xl">
            <h2 className="text-xl font-semibold text-ink">{editing ? "Editar producto" : "Nuevo producto"}</h2>
            <Input name="name" label="Nombre *" required defaultValue={editing?.name ?? ""} />
            <Input name="brand" label="Marca" defaultValue={editing?.brand ?? ""} />
            <Input name="category" label="Categoría" defaultValue={editing?.category ?? ""} />
            <Input name="internalCode" label="Código interno" defaultValue={editing?.internalCode ?? ""} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input name="purchasePrice" label="Precio de compra (€)" required defaultValue={editing?.purchasePrice ?? "0"} />
              <Input name="salePrice" label="Precio de venta (€)" required defaultValue={editing?.salePrice ?? ""} />
            </div>
            <label className="text-sm">Impuesto *
              <select name="taxRateId" required defaultValue={editing?.taxRateId ?? ""} className="mt-1 block min-h-11 w-full rounded border border-olive/20 px-3">
                <option value="" disabled>Selecciona un impuesto</option>
                {rates.map((rate) => <option key={rate.id} value={rate.id}>{rate.name} — {rate.percentage}%</option>)}
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              {!editing && <Input name="initialStock" label="Stock inicial" defaultValue="0" />}
              <Input name="minimumStock" label="Stock mínimo" defaultValue={editing?.minimumStock ?? "0"} />
              <Input name="unit" label="Unidad de medida" required defaultValue={editing?.unit ?? "unidad"} />
            </div>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2 pt-2">
              {editing && <DeleteRecordButton kind="products" id={editing.id} name={editing.name} active={editing.active} disabled={busy} onBusyChange={setBusy} onComplete={async () => {
                setFormOpen(false);
                setEditing(null);
                await load();
              }} />}
              <button type="button" disabled={busy} onClick={() => setFormOpen(false)} className="min-h-11 rounded border border-olive/20 px-4 disabled:opacity-50">Cancelar</button>
              <button type="submit" disabled={busy || !rates.length} className="min-h-11 rounded bg-olive px-4 font-semibold text-accent-ink disabled:opacity-50">{busy ? "Guardando…" : "Guardar"}</button>
            </div>
          </form>
        </div>
      )}

      {stockProduct && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/35 p-4">
          <form onSubmit={registerStock} className="grid w-full max-w-md gap-4 rounded-lg bg-paper-2 p-6 shadow-xl">
            <h2 className="text-xl font-semibold text-ink">Movimiento de stock</h2>
            <p className="text-sm text-ink/65">{stockProduct.name} — actual: {stockProduct.stock} {stockProduct.unit}</p>
            <label className="text-sm">Movimiento
              <select name="direction" className="mt-1 block min-h-11 w-full rounded border border-olive/20 px-3">
                <option value="ENTRADA">Entrada</option><option value="SALIDA">Ajuste de salida</option>
              </select>
            </label>
            <Input name="quantity" label={`Cantidad (${stockProduct.unit})`} required />
            <Input name="reason" label="Motivo obligatorio" required />
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setStockProduct(null)} className="min-h-11 rounded border border-olive/20 px-4">Cancelar</button>
              <button type="submit" disabled={busy} className="min-h-11 rounded bg-olive px-4 font-semibold text-accent-ink">{busy ? "Guardando…" : "Registrar"}</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}

function Input(props: { name: string; label: string; defaultValue?: string; required?: boolean }) {
  return (
    <label className="text-sm">
      {props.label}
      <input name={props.name} defaultValue={props.defaultValue} required={props.required} className="mt-1 block min-h-11 w-full rounded border border-olive/20 px-3" />
    </label>
  );
}
