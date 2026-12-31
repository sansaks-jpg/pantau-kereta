import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/plus-jakarta-sans/800.css";
import "./globals.css";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const THEME = `try{var t=localStorage.getItem('pantau-kereta:theme');document.documentElement.dataset.theme=t||'light'}catch(e){document.documentElement.dataset.theme='light'}`;

export const metadata: Metadata = {
  title: "Pantau Kereta · Peta Transportasi Umum Indonesia",
  description: "Peta dan jadwal KRL, MRT, LRT, Whoosh, kereta antarkota, TransJakarta, JakLingko, BRT kota, dan angkot di Indonesia, dari data publik yang sumbernya dicantumkan.",
  icons: { icon: `${basePath}/icon.svg` },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
