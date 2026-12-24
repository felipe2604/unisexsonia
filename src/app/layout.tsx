import type { Metadata } from "next";
import { Montserrat, Syne } from "next/font/google";
import { Providers } from "@/components/providers";
import { ToastProvider } from "@/components/toast-provider";
import "./globals.css";

const montserrat = Montserrat({
  variable: "--font-sans",
  weight: ["500", "600"],
  subsets: ["latin"],
});

const syne = Syne({
  variable: "--font-display",
  weight: ["600", "700"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Peluquería Unisex Sonia",
  description: "Gestión integral de la peluquería",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body className={`${montserrat.variable} ${syne.variable} antialiased`}>
        <Providers><ToastProvider>{children}</ToastProvider></Providers>
      </body>
    </html>
  );
}
