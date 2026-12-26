import type { Metadata } from "next";
import { connection } from "next/server";

export const metadata: Metadata = { title: "Status sumber data · Pantau Kereta" };

type Source = { name: string; use: string; license: string; home: string; probe: string; read?: (body: string) => string };

const day = (v: string) => new Date(v).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });

const SOURCES: Source[] = [
  {
    name: "ShioriLabs commute API",
    use: "Jadwal KRL Jabodetabek (ditarik ulang tiap 24 jam), MRT, LRT, Skytrain",
    license: "ODbL 1.0",
    home: "https://github.com/ShioriLabs/commute",
    probe: "https://api.commute.shiorilabs.id/stations/KCI/MRI/timetable",
    read: (b) => {
      const latest = (JSON.parse(b).data as { updatedAt: string }[]).map((r) => r.updatedAt).sort().at(-1);
      return latest ? `Data Manggarai diperbarui ${day(latest.replace(" ", "T") + "Z")}` : "";
    },
  },
  { name: "OpenFreeMap", use: "Peta dasar", license: "Data OSM (ODbL)", home: "https://openfreemap.org", probe: "https://tiles.openfreemap.org/styles/positron" },
  { name: "Photon (Komoot)", use: "Pencarian nama tempat", license: "Data OSM (ODbL)", home: "https://photon.komoot.io", probe: "https://photon.komoot.io/api/?q=manggarai&limit=1" },
];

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

async function check(s: Source) {
  const t0 = Date.now();
  try {
    const r = await fetch(s.probe, { cache: "no-store", signal: AbortSignal.timeout(7000), headers: { "user-agent": "pantau-kereta-status/1.0" } });
    const body = await r.text();
    let detail = "";
    try {
      detail = r.ok && s.read ? s.read(body) : "";
    } catch {
      detail = "Format jawaban berubah";
    }
    return { ...s, ok: r.ok, status: `HTTP ${r.status}`, ms: Date.now() - t0, detail };
  } catch {
    return { ...s, ok: false, status: "Tidak menjawab", ms: Date.now() - t0, detail: "" };
  }
}

export default async function Sources() {
  await connection();
  const rows = await Promise.all(SOURCES.map(check));
  const now = new Date().toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Jakarta" });
  const h2 = "mt-10 border-b-2 border-[#111418] pb-1 text-lg font-bold";
  return (
    <main className="min-h-screen bg-white text-[#111418] [font-family:Barlow,sans-serif]">
      <header className="bg-[#111418] text-white">
        <div className="mx-auto flex max-w-3xl items-end justify-between gap-4 px-5 py-5">
          <div>
            <a href="/" className="text-sm text-[#FFB000] underline underline-offset-4">Kembali ke peta</a>
            <h1 className="mt-2 text-3xl font-bold [font-family:'Barlow_Semi_Condensed',sans-serif]">Status sumber data</h1>
          </div>
          <p className="text-right text-sm text-[#aab1bb]">Diperiksa {now} WIB</p>
        </div>
      </header>
      <div className="mx-auto max-w-3xl px-5 pb-16">
        <h2 className={h2}>Diakses langsung, diperiksa saat halaman dibuka</h2>
        <ul>
          {rows.map((r) => (
            <li key={r.name} className="grid gap-1 border-b border-[#D5D8DC] py-3 sm:grid-cols-[1fr_180px]">
              <div>
                <a href={r.home} className="font-semibold underline underline-offset-4">{r.name}</a>
                <p className="text-sm text-[#4F5660]">{r.use} · {r.license}</p>
                {r.detail && <p className="text-sm">{r.detail}</p>}
              </div>
              <p className="text-sm sm:text-right">
                <span className={`inline-block border-l-4 pl-2 font-bold ${r.ok ? "border-[#0F6E37]" : "border-[#B00020]"}`}>{r.ok ? "Hidup" : "Bermasalah"}</span>
                <span className="block text-[#4F5660]">{r.status} · {r.ms} ms</span>
              </p>
            </li>
          ))}
        </ul>
        <h2 className={h2}>Salinan yang disertakan di aplikasi</h2>
        <ul>
          {SNAPSHOTS.map(([repo, use, license]) => (
            <li key={repo} className="border-b border-[#D5D8DC] py-3">
              <a href={`https://github.com/${repo}`} className="font-semibold underline underline-offset-4">{repo}</a>
              <p className="text-sm text-[#4F5660]">{use} · {license}</p>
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
