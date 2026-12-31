"use client";

import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useState } from "react";
import { Scissors } from "lucide-react";
import { safeRedirectPath } from "@/lib/request-security";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);

    const formData = new FormData(event.currentTarget);
    try {
      const result = await signIn("credentials", {
        email: formData.get("email"),
        password: formData.get("password"),
        redirect: false,
      });

      if (!result || result.error) {
        setError("Correo electrónico o contraseña incorrectos.");
        return;
      }

      const destination = safeRedirectPath(searchParams.get("callbackUrl"));
      router.replace(destination);
      router.refresh();
    } catch {
      setError("No se pudo iniciar sesión. Inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="w-full max-w-[420px] rounded-xl border border-rule/80 bg-surface p-7 shadow-[0_20px_50px_-24px_rgba(21,66,46,0.28)] sm:p-9"
    >
      <div className="mb-7">
        <span className="grid h-12 w-12 place-items-center rounded-full bg-olive text-accent-ink shadow-sm ring-4 ring-olive/10">
          <Scissors className="h-5 w-5" strokeWidth={1.7} aria-hidden="true" />
        </span>
        <h1 className="mt-5 text-2xl text-well-ink">Peluquería Unisex Sonia</h1>
        <p className="mt-1 text-sm text-well-muted">Acceso privado para el equipo</p>
        <span className="mt-4 block h-0.5 w-10 rounded-full bg-sand" aria-hidden="true" />
      </div>
      <label className="mb-4 block text-sm font-medium text-well-ink">
        Correo electrónico
        <input
          name="email"
          type="email"
          autoComplete="username"
          required
          maxLength={254}
          className="mt-1.5 min-h-11 w-full border px-3 text-sm outline-none"
        />
      </label>
      <label className="mb-5 block text-sm font-medium text-well-ink">
        Contraseña
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={128}
          className="mt-1.5 min-h-11 w-full border px-3 text-sm outline-none"
        />
      </label>
      {error && <p role="alert" className="mb-4 text-sm text-red-700">{error}</p>}
      <button
        type="submit"
        disabled={busy}
        className="min-h-11 w-full rounded-full bg-olive px-4 text-sm font-semibold text-accent-ink shadow-sm transition-colors duration-state-change hover:bg-olive/90 disabled:opacity-60"
      >
        {busy ? "Entrando…" : "Iniciar sesión"}
      </button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="salon-ambient-bg grid min-h-screen place-items-center px-4 py-8">
      <Suspense fallback={<div className="text-sm text-olive">Cargando acceso…</div>}>
        <LoginForm />
      </Suspense>
    </main>
  );
}
