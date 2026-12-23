"use client";

import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useState } from "react";
import { Scissors } from "lucide-react";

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

      const destination = searchParams.get("callbackUrl");
      router.replace(destination?.startsWith("/") ? destination : "/");
      router.refresh();
    } catch {
      setError("No se pudo iniciar sesión. Inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="w-full max-w-sm rounded-xl border border-olive/10 bg-white p-7 shadow-sm">
      <div className="mb-7 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-olive text-white">
          <Scissors className="h-5 w-5" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-2xl font-semibold text-olive">Peluquería Unisex Sonia</h1>
        <p className="mt-1 text-sm text-ink/60">Acceso privado para el equipo</p>
      </div>
      <label className="mb-4 block text-sm font-medium text-ink">
        Correo electrónico
        <input
          name="email"
          type="email"
          autoComplete="username"
          required
          maxLength={254}
          className="mt-1.5 min-h-11 w-full rounded-md border border-olive/20 px-3 outline-none focus:border-olive"
        />
      </label>
      <label className="mb-5 block text-sm font-medium text-ink">
        Contraseña
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={128}
          className="mt-1.5 min-h-11 w-full rounded-md border border-olive/20 px-3 outline-none focus:border-olive"
        />
      </label>
      {error && <p role="alert" className="mb-4 text-sm text-red-700">{error}</p>}
      <button
        type="submit"
        disabled={busy}
        className="min-h-11 w-full rounded-md bg-olive px-4 font-semibold text-white hover:bg-olive/90 disabled:opacity-60"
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
