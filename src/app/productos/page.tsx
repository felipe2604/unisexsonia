"use client";

import { AppShell } from "@/components/app-shell";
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
};

export default function ProductsPage() {
  const { data: session } = useSession();
  const [products, setProducts] = useState<Product[]>([]);
  const [rates, setRates] = useState<TaxRate[]>([]);
  const [editing, setEditing] = useState<Product | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [stockProduct, setStockProduct] = useState<Product | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [productResponse, rateResponse] = await Promise.all([
        fetch("/api/products"),
        fetch("/api/tax-rates"),
      ]);
      const [productResult, rateResult] = await Promise.all([productResponse.json(), rateResponse.json()]);
      if (!productResponse.ok) throw new Error(productResult.error);
      if (!rateResponse.ok) throw new Error(rateResult.error);
      setProducts(productResult.products);
      setRates(rateResult.taxRates);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo cargar el inventario.");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
      active: true,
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
      setNotice(editing ? "Producto actualizado." : "Producto creado.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo guardar el producto.");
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
      setNotice("Movimiento de inventario registrado.");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo registrar el movimiento.");
    } finally {
      setBusy(false);
    }
  }

  const isAdmin = session?.user?.role === "ADMINISTRADOR";

  return (
    <AppShell>
      <div className="mx-auto max-w-[1100px] px-4 py-6 lg:px-8 lg:py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-ink">Productos</h1>
            <p className="mt-1 text-sm text-muted">Existencias y venta de productos</p>
          </div>
          {isAdmin && <button type="button" onClick={() => { setEditing(null); setFormOpen(true); setError(""); }} className="min-h-11 rounded-md bg-olive px-4 font-semibold text-accent-ink">Añadir producto</button>}
        </div>
        {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="mt-4 text-sm text-olive">{notice}</p>}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((product) => {
            const low = Number(product.stock) <= Number(product.minimumStock);
            return (
              <article key={product.id} className="rounded-lg border border-olive/10 bg-paper-2 p-5">
                <div className="flex justify-between gap-3">
                  <div>
                    <h2 className="font-semibold text-ink">{product.name}</h2>
                    <p className="mt-1 text-sm text-ink/60">{product.brand || product.category || "Producto"}</p>
                  </div>
                  <span className={low ? "h-fit rounded bg-amber-50 px-2 py-1 text-xs text-amber-800" : "h-fit rounded bg-olive/10 px-2 py-1 text-xs text-olive"}>
                    {low ? "Stock bajo" : "Disponible"}
                  </span>
                </div>
                <p className="mt-4 text-sm text-ink/70">Stock: <strong>{product.stock} {product.unit}</strong>; mínimo: {product.minimumStock} {product.unit}</p>
                <p className="mt-1 text-sm text-ink/70">Venta: <strong>{product.salePrice} €</strong>; IVA {product.taxPercentage ?? "—"}%</p>
                {isAdmin && (
                  <div className="mt-4 flex gap-2">
                    <button type="button" onClick={() => { setEditing(product); setFormOpen(true); setError(""); }} className="min-h-10 rounded border border-olive/20 px-3 text-sm text-olive">Editar</button>
                    <button type="button" onClick={() => setStockProduct(product)} className="min-h-10 rounded bg-olive px-3 text-sm text-accent-ink">Ajustar stock</button>
                  </div>
                )}
              </article>
            );
          })}
          {products.length === 0 && <p className="rounded-lg border border-olive/10 bg-paper-2 p-8 text-sm text-ink/60 sm:col-span-2 lg:col-span-3">No hay productos activos en el catálogo.</p>}
        </div>
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/35 p-4">
          <form onSubmit={saveProduct} className="my-auto grid max-h-[92vh] w-full max-w-xl gap-3 overflow-y-auto rounded-lg bg-paper-2 p-6 shadow-xl">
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
              <button type="button" onClick={() => setFormOpen(false)} className="min-h-11 rounded border border-olive/20 px-4">Cancelar</button>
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
