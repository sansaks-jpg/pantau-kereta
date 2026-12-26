import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/plus-jakarta-sans/800.css";
import "./globals.css";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const THEME = `try{var t=localStorage.getItem('pantau-kereta:theme');document.documentElement.dataset.theme=t||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}catch(e){}`;

export const metadata: Metadata = {
  title: "Pantau Kereta · Peta & Jadwal Kereta Indonesia",
  description: "Peta, papan keberangkatan, dan perencana perjalanan KRL, MRT, LRT, KA Bandara, Whoosh, dan KA antarkota. Posisi dari jadwal yang dikalibrasi oleh laporan posisi penumpang.",
  icons: { icon: `${basePath}/icon.svg` },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#111418" };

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
