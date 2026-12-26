import type { Metadata } from "next";
import Link from "next/link";
import SumberChecker from "@/components/SumberChecker";

export const metadata: Metadata = { title: "Status sumber data · Pantau Kereta" };

const SNAPSHOTS = [
  ["podsni/sepur-live", "Basis aplikasi ini: engine posisi, perencana rute, geometri rel OSM", "MIT, data ODbL"],
  ["open-krl/pipeline", "Jadwal KRL lin Merak", "CC BY 4.0"],
  ["transportforbandung/Gapeka-parser", "KA antarkota, commuter daerah, bandara, dan barang (GAPEKA 2026 Jawa)", "Dokumen publik KAI"],
];

const REJECTED = [
  ["Comuline API", "Masih merespons, tetapi contoh data Manggarai bertanda November 2024 dan kodenya tidak diubah sejak Maret 2025. Tidak dipakai."],
  ["api-partner.krl.co.id", "Endpoint stasiun yang dipakai proyek-proyek lama menjawab 404 saat diperiksa. Tidak dipakai."],
  ["GPS kereta real-time", "Tidak ditemukan sumber terbuka. Karena itu posisi di peta selalu dihitung dari jadwal."],
];

export default function Sources() {
  const h2 = "mt-10 border-b-2 border-[#111418] pb-1 text-lg font-bold";
  return (
    <main className="min-h-screen bg-white text-[#111418] [font-family:Barlow,sans-serif]">
      <header className="bg-[#111418] text-white">
        <div className="mx-auto flex max-w-3xl items-end justify-between gap-4 px-5 py-5">
          <div>
            <Link href="/" className="text-sm text-[#FFB000] underline underline-offset-4">
              Kembali ke peta
            </Link>
            <h1 className="mt-2 text-3xl font-bold [font-family:'Barlow_Semi_Condensed',sans-serif]">Status sumber data</h1>
          </div>
          <p className="text-right text-sm text-[#aab1bb]">Pantau Kereta</p>
        </div>
      </header>
      <div className="mx-auto max-w-3xl px-5 pb-16">
        <h2 className={h2}>Diakses langsung, diperiksa saat halaman dibuka</h2>
        <SumberChecker />
        <h2 className={h2}>Salinan yang disertakan di aplikasi</h2>
        <ul>
          {SNAPSHOTS.map(([repo, use, license]) => (
            <li key={repo} className="border-b border-[#D5D8DC] py-3">
              <a href={`https://github.com/${repo}`} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-4">
                {repo}
              </a>
              <p className="text-sm text-[#4F5660]">
                {use} · {license}
              </p>
            </li>
          ))}
        </ul>
        <h2 className={h2}>Diperiksa lalu tidak dipakai (Desember 2026)</h2>
        <ul>
          {REJECTED.map(([name, why]) => (
            <li key={name} className="border-b border-[#D5D8DC] py-3">
              <p className="font-semibold">{name}</p>
              <p className="text-sm text-[#4F5660]">{why}</p>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-sm text-[#4F5660]">
          Batasan: MRT akhir pekan dan Whoosh adalah perkiraan dari pola frekuensi. Jadwal KA antarkota mengikuti GAPEKA 2026 tanpa informasi hari operasi. Keterlambatan hanya terlihat dari laporan penumpang.
        </p>
      </div>
    </main>
  );
}
