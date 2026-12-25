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
    <form onSubmit={submit} className="w-full max-w-[400px] rounded-lg border border-rule bg-surface p-7 shadow-sm sm:p-9">
      <div className="mb-7">
        <span className="grid h-10 w-10 place-items-center rounded-full bg-olive text-accent-ink">
          <Scissors className="h-[18px] w-[18px]" strokeWidth={1.7} aria-hidden="true" />
        </span>
        <h1 className="mt-5 text-2xl text-well-ink">Peluquería Unisex Sonia</h1>
        <p className="mt-1 text-sm text-well-muted">Acceso privado para el equipo</p>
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
        className="min-h-11 w-full rounded-md bg-olive px-4 text-sm font-semibold text-accent-ink transition-colors hover:bg-olive/90 disabled:opacity-60"
      >
        {busy ? "Entrando…" : "Iniciar sesión"}
      </button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-cream px-4 py-8">
      <Suspense fallback={<div className="text-sm text-olive">Cargando acceso…</div>}>
        <LoginForm />
      </Suspense>
    </main>
  );
}
