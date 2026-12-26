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
    <main className="min-h-screen bg-white text-[#111418] [font-family:'Plus_Jakarta_Sans',system-ui,sans-serif]">
      <header className="bg-[#111418] text-white">
        <div className="mx-auto flex max-w-3xl items-end justify-between gap-4 px-5 py-5">
          <div>
            <Link href="/" className="text-sm text-[#FFB000] underline underline-offset-4">
              Kembali ke peta
            </Link>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Status sumber data</h1>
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
          Batasan: MRT akhir pekan dan Whoosh adalah perkiraan dari pola frekuensi. Jadwal KA antarkota mengikuti GAPEKA 2026 tanpa informasi hari operasi. Keterlambatan langsung tampil ke seluruh pengguna jika minimal 1 penumpang terverifikasi berbagi Live GPS (dilindungi anti-cheat).
        </p>
        <section className="mt-8 rounded-xl border border-[#D5D8DC] bg-[#F7F8FA] p-5">
          <h2 className="text-base font-extrabold text-[#111418]">Proyek Open Source · Siapa Saja Boleh Kontribusi</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#4F5660]">
            Pantau Kereta bersifat open-source berlisensi MIT. Kamu bebas ikut menyumbang kode, pembaruan jadwal, perbaikan geometri rel, livery 3D, peningkatan UI/UX, atau melaporkan bug dan ide fitur.
          </p>
          <div className="mt-3 flex flex-wrap gap-3 text-sm font-bold">
            <a
              href="https://github.com/sansaks-jpg/pantau-kereta"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg bg-[#111418] px-3.5 py-2 text-white hover:opacity-90"
            >
              Repositori GitHub
            </a>
            <a
              href="https://github.com/sansaks-jpg/pantau-kereta/blob/main/CONTRIBUTING.md"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-[#D5D8DC] bg-white px-3.5 py-2 text-[#111418] hover:bg-[#ECEFF3]"
            >
              Panduan Kontribusi
            </a>
            <a
              href="https://github.com/sansaks-jpg/pantau-kereta/issues"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-[#D5D8DC] bg-white px-3.5 py-2 text-[#111418] hover:bg-[#ECEFF3]"
            >
              Laporkan Bug / Ide
            </a>
          </div>
        </section>
      </div>
    </main>
  );
}
