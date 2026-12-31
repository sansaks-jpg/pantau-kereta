"use client";

import { useEffect, useState } from "react";

type Source = {
  name: string;
  use: string;
  license: string;
  home: string;
  probe: string;
  read?: (body: string) => string;
};

type ProbeRow = Source & {
  ok: boolean | null;
  status: string;
  ms: number;
  detail: string;
};

const day = (v: string) =>
  new Date(v).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });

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
  {
    name: "ShioriLabs commute API (TransJakarta Headway)",
    use: "Headway terukur (OBSERVED) TransJakarta per jam untuk sinkronisasi posisi bus live",
    license: "ODbL 1.0",
    home: "https://data.commute.shiorilabs.id/docs",
    probe: "https://api.commute.shiorilabs.id/stations/TJ/H00275P/headway",
    read: (b) => {
      const rows = (JSON.parse(b).data || []) as { line: string; headwayS: number | null; basis?: string }[];
      const obs = rows.filter((r) => r.headwayS != null).length;
      return obs ? `${obs} koridor aktif terukur di Halte Kota` : "Respons aktif";
    },
  },
  { name: "OpenFreeMap", use: "Peta dasar", license: "Data OSM (ODbL)", home: "https://openfreemap.org", probe: "https://tiles.openfreemap.org/styles/positron" },
  { name: "Photon (Komoot)", use: "Pencarian nama tempat", license: "Data OSM (ODbL)", home: "https://photon.komoot.io", probe: "https://photon.komoot.io/api/?q=manggarai&limit=1" },
];

export default function SumberChecker() {
  const [rows, setRows] = useState<ProbeRow[]>(() =>
    SOURCES.map((s) => ({ ...s, ok: null, status: "Memeriksa…", ms: 0, detail: "" })),
  );
  const [checkedAt, setCheckedAt] = useState<string>("");

  useEffect(() => {
    let active = true;
    const startedAt = new Date().toLocaleString("id-ID", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: "Asia/Jakarta",
    });
    Promise.all(
      SOURCES.map(async (s): Promise<ProbeRow> => {
        const t0 = performance.now();
        try {
          const r = await fetch(s.probe, { cache: "no-store", signal: AbortSignal.timeout(7000) });
          const body = await r.text();
          let detail = "";
          try {
            detail = r.ok && s.read ? s.read(body) : "";
          } catch {
            detail = "Format jawaban berubah";
          }
          return { ...s, ok: r.ok, status: `HTTP ${r.status}`, ms: Math.round(performance.now() - t0), detail };
        } catch {
          return { ...s, ok: false, status: "Tidak menjawab", ms: Math.round(performance.now() - t0), detail: "" };
        }
      }),
    ).then((res) => {
      if (active) {
        setCheckedAt(startedAt);
        setRows(res);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      {checkedAt && <p className="mt-2 text-xs text-[#4F5660]">Diperiksa dari browser pada {checkedAt} WIB</p>}
      <ul>
        {rows.map((r) => (
          <li key={r.name} className="grid gap-1 border-b border-[#D5D8DC] py-3 sm:grid-cols-[1fr_180px]">
            <div>
              <a href={r.home} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-4">
                {r.name}
              </a>
              <p className="text-sm text-[#4F5660]">
                {r.use} · {r.license}
              </p>
              {r.detail && <p className="text-sm">{r.detail}</p>}
            </div>
            <p className="text-sm sm:text-right">
              <span
                className={`inline-block border-l-4 pl-2 font-bold ${
                  r.ok === null ? "border-[#6B7280]" : r.ok ? "border-[#0F6E37]" : "border-[#B00020]"
                }`}
              >
                {r.ok === null ? "Memeriksa" : r.ok ? "Hidup" : "Bermasalah"}
              </span>
              <span className="block text-[#4F5660]">
                {r.status}
                {r.ms > 0 ? ` · ${r.ms} ms` : ""}
              </span>
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
