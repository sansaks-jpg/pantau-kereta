# Pantau Kereta 🚆

[![License: MIT](https://img.shields.io/badge/License-MIT-18a957.svg)](LICENSE)
[![Open Source](https://img.shields.io/badge/Open%20Source-Kontribusi%20Terbuka-1a73e8.svg)](CONTRIBUTING.md)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-0f766e.svg)](https://sansaks-jpg.github.io/pantau-kereta/)
[![Next.js](https://img.shields.io/badge/Next.js-16-111418.svg)](https://nextjs.org/)
[![MapLibre GL](https://img.shields.io/badge/MapLibre%20GL-5-396cb0.svg)](https://maplibre.org/)

Peta langsung, papan keberangkatan, perencana rute, dan pelacakan 3D kereta api Indonesia: **KRL Commuter Line**, **MRT Jakarta**, **LRT Jakarta**, **LRT Jabodebek**, **KA Bandara & Skytrain Soekarno-Hatta**, **Whoosh**, **KA Feeder**, **KA Jarak Jauh & Lokal**, serta **KA Barang** di Pulau Jawa.

🌐 **Coba langsung:** [sansaks-jpg.github.io/pantau-kereta](https://sansaks-jpg.github.io/pantau-kereta/)

> **Proyek ini 100% Open Source (MIT) — siapa saja boleh ikut berkontribusi!**
> Baik kamu developer, railfans, desainer UI/UX, ataupun penumpang harian yang ingin melaporkan jadwal/jalur meleset, kontribusimu sangat diterima. Baca [CONTRIBUTING.md](CONTRIBUTING.md) untuk mulai.

Turunan dari proyek terbuka [podsni/sepur-live](https://github.com/podsni/sepur-live) (MIT, lihat [LICENSE.sepur-live](LICENSE.sepur-live)), dibangun ulang di atas Next.js dengan mesin jalur bebas tabrakan, 3D WebGL halus, kontrol GPS ala Google Maps, dan sistem Live GPS 1 penumpang berproteksi anti-cheat.

---

## 🚌 Bus, BRT, JakLingko & Angkot

| Cakupan | Sumber | Isi |
| --- | --- | --- |
| TransJakarta, Mikrotrans/JakLingko, Transjabodetabek | GTFS resmi PT Transportasi Jakarta | rute, halte, tarif, jarak antar bus |
| Kota lain, angkot, LRT Palembang, rel luar Jawa | OpenStreetMap (ODbL) | lintasan dan halte yang sudah dipetakan, tanpa jadwal |
| Trans Semarang | Dokumen trayek Dishub Kota Semarang | daftar koridor resmi |

Perbarui data: `node scripts/build-transit.mjs` (butuh `unzip`).

## ✨ Fitur Utama

### 1. Mesin Jadwal & Jalur Akurat Bebas Tabrakan (`sched.js` & `tracks.js`)
- **Penjadwalan presisi per stasiun resmi**: seluruh jam berhenti & melintas resmi GAPEKA/KRL dipertahankan tanpa pergeseran (*0 detik drift*), dengan kurva percepatan/pengereman realistis per jenis armada.
- **Pembersihan anomali geometri rel**: otomatis menyaring spike U-turn ujung stasiun dari data OSM agar rangkaian 3D tidak terlipat saat masuk/keluar stasiun (tetap mendukung emplasemen putar balik asli seperti Surabaya Kota & Solo Balapan).
- **Pemisahan jalur ganda (*sepur kanan*) & 4 jalur DDT**: kereta berlawanan arah otomatis memakai jalur kanan (`4,8 m` antar sumbu), KA Jarak Jauh & KA Barang di koridor perkotaan bersama (seperti Manggarai–Bekasi–Cikarang) memakai jalur ekspres DDT, serta resolver spasial otomatis mengalokasikan jalur paralel/wesel halus di stasiun & titik susul sehingga **tidak ada kereta yang saling bertabrakan**.

### 2. Visual 3D Halus Tanpa Patah-Patah (`models3d.js` & `stock.js`)
- **Sinkronisasi WebGL 0-lag**: pose gerbong 3D dihitung sinkron langsung di dalam pass render MapLibre, sehingga saat zoom in/out, pan, tilt 3D, atau mengikuti kereta tidak terasa *stutter* / *mendet-mendet*.
- **Detail armada lengkap**: formasi gerbong tampak samping, showroom 3D interaktif, serta grafik profil kecepatan perjalanan.

### 3. Live GPS 1 Penumpang + Perlindungan Anti-Cheat (`live.js`, `livematch.mjs`, `/api/live`)
- **Cukup 1 penumpang terverifikasi**: begitu 1 penumpang di dalam kereta lolos verifikasi gerak, posisi live kereta langsung tampil ke **seluruh pengguna lain** dan bertahan hingga 3 jam walau sinyal GPS penumpang putus.
- **Notifikasi UI Live GPS**: indikator langsung (`● N Kereta Live GPS`) di peta (PC & Mobile), header, tab Kereta, dan tab Info agar pengguna selalu tahu berapa kereta yang aktif terpantau Live GPS.
- **Anti-Cheat Multi-Lapis**:
  1. **Verifikasi koridor & arah rel**: wajib berakurasi GPS ≤ 80 m, berada ≤ 120 m dari jalur rel kereta yang dipilih, dan melaju maju searah rute ≥ 50 m.
  2. **Batas kecepatan fisik per jenis kereta**: Whoosh ≤ 365 km/jam, KA Jarak Jauh ≤ 145 km/jam, KA Bandara ≤ 125 km/jam, KRL/MRT/LRT/Lokal ≤ 115 km/jam, KA Barang ≤ 95 km/jam, Skytrain ≤ 70 km/jam.
  3. **Deteksi Mock GPS & konsistensi geodesik**: menolak koordinat buatan/integer, sampel kadaluarsa (> 90 detik dari jam server), jarak *chord* tidak wajar, dan ketidakcocokan dengan sensor kecepatan perangkat.
  4. **Anti-Teleport & Anti-Lonjakan Delay**: menolak lonjakan koordinat antar laporan yang melampaui kecepatan fisik, cooldown pindah kereta, serta batas perubahan keterlambatan wajar.
  5. **Proteksi konsensus & Rate Limit**: jika sudah ada ≥ 2 penumpang lain yang sepakat, laporan tunggal yang menyimpang > 12 menit ditolak; dibatasi rate limit per perangkat & jaringan.
  6. **Flag Komunitas**: jika 2 pengguna independen melaporkan posisi kalibrasi 1 penumpang yang terasa meleset, kalibrasi tersebut otomatis dikembalikan ke jadwal resmi.
- **Privasi terjaga**: tanpa login/akun — koordinat GPS penumpang hanya dipakai untuk mencocokkan posisi di rel lalu langsung dibuang; hanya selisih waktu (*delay*) yang disimpan sementara.

### 4. Navigasi GPS Ala Google Maps & Nyaman di Mobile maupun PC
- **Tombol GPS interaktif**: klik pertama mengunci posisi titik biru (*North-Up*), geser peta untuk melepas, klik lagi untuk memusatkan kembali, dan klik lagi saat terpusat untuk masuk **mode Kompas 3D** dengan pancaran arah hadap (*heading cone*).
- **Responsif penuh**: bar pencarian melayang di mobile, panel samping yang bisa dilipat di desktop, mode terang & gelap, filter multi-mode satu baris, dan atribusi peta ringkas yang tidak menghalangi tampilan.

---

## 🏗️ Arsitektur Singkat

```text
src/
├── app/
│   ├── page.tsx                  # Halaman utama aplikasi peta
│   ├── sumber/page.tsx           # Pemeriksa status sumber data secara langsung
│   └── api/
│       ├── jadwal/route.ts       # Cache & sinkronisasi jadwal KRL harian
│       ├── live/route.ts         # API Live GPS 1 penumpang + anti-cheat + flag komunitas
│       └── laporan/route.ts      # Laporan kondisi penumpang (lancar/padat/telat/gangguan)
├── db/                           # Koneksi & skema PostgreSQL (Drizzle ORM)
├── lib/
│   ├── livematch.mjs             # Verifikasi kinematika & anti-cheat server-side
│   ├── krl.mjs                   # Penarik & penggabung jadwal KRL ShioriLabs
│   └── timetable.ts              # Snapshot jadwal ke Postgres / fallback statis
└── engine/
    ├── sched.js                  # Engine jadwal, profil kecepatan, & perencana rute (CSA)
    ├── tracks.js                 # Pemisahan jalur ganda (sepur kanan), DDT, & resolver bebas tabrakan
    ├── match.js                  # Pencocokan koordinat GPS ke polyline rel + helper anti-cheat
    ├── live.js                   # Pelacakan Live GPS client-side + sinkronisasi stasiun
    ├── models3d.js               # Renderer kereta 3D Three.js + showroom interaktif
    ├── stock.js & art.js         # Formasi gerbong, livery, dan pose 3D
    ├── main.js                   # Controller peta MapLibre, GPS Google Maps, & seluruh UI
    ├── shell.ts & app.css        # Kerangka HTML & gaya responsif Mobile/PC (terang & gelap)
    └── laporan.js                # UI laporan kondisi penumpang
public/data/                      # Geometri rel OSM, jadwal GAPEKA/KRL/Freight, JPL, terminal
```

---

## 🚀 Menjalankan di Komputer Lokal

Prasyarat: **Node.js ≥ 20.9** (disarankan Node.js 22) dan npm.

1. **Fork & clone repositori**
   ```bash
   git clone https://github.com/sansaks-jpg/pantau-kereta.git
   cd pantau-kereta
   ```

2. **Install dependensi**
   ```bash
   npm install
   ```

3. **Konfigurasi environment (opsional)**
   ```bash
   cp .env.example .env
   ```
   - Tanpa `DATABASE_URL`, aplikasi **tetap berjalan normal** memakai jadwal bawaan di `public/data/` dan kalibrasi Live GPS lokal.
   - Dengan PostgreSQL, fitur Live GPS global antar pengguna, laporan penumpang, dan pembaruan otomatis jadwal KRL harian akan aktif. Terapkan skema dengan:
     ```bash
     npx drizzle-kit push
     ```

4. **Jalankan server pengembangan**
   ```bash
   npm run dev
   ```
   Buka `http://localhost:3000` di browser.

---

## 🛠️ Perintah yang Tersedia

| Perintah | Kegunaan |
| --- | --- |
| `npm run dev` | Menjalankan dev server Next.js |
| `npm run typecheck` | Mengecek tipe TypeScript (`tsc --noEmit`) |
| `npm run lint` | Menjalankan ESLint di seluruh kode |
| `npm run build` | Build produksi Next.js (mode server lengkap dengan API) |
| `npm run build:static` | Build ekspor statis (`out/`) untuk GitHub Pages / Cloudflare Pages |
| `node scripts/sync-krl.mjs` | Memperbarui salinan jadwal KRL bawaan dari ShioriLabs |
| `npx drizzle-kit push` | Menerapkan skema tabel ke PostgreSQL |

---

## 🤝 Cara Berkontribusi

Pantau Kereta adalah proyek komunitas **open-source** — siapa saja boleh ikut berkontribusi! Beberapa hal yang sangat membantu:
- 🗺️ Perbaikan geometri rel, posisi stasiun, atau perlintasan sebidang (JPL)
- 📅 Pembaruan jadwal KRL, GAPEKA KA Jarak Jauh/Lokal, LRT, MRT, dan Whoosh
- 🎨 Livery & model gerbong 3D baru, atau peningkatan UI/UX mobile & desktop
- 🛡️ Penguatan anti-cheat Live GPS & pengujian otomatis
- 🐛 Laporan bug atau usulan fitur lewat [GitHub Issues](https://github.com/sansaks-jpg/pantau-kereta/issues)

Lihat panduan langkah demi langkah di **[CONTRIBUTING.md](CONTRIBUTING.md)** dan pedoman komunitas di **[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)**.

---

## 📚 Sumber Data & Batasan

- Posisi dasar kereta **dihitung dari jadwal**, lalu dikalibrasi secara *real-time* begitu ada minimal 1 penumpang terverifikasi berbagi Live GPS.
- KRL Jabodetabek ditarik dari ShioriLabs commute API (ODbL 1.0); Lin Merak dari Open-KRL (CC BY 4.0).
- KA Jarak Jauh, Komuter daerah, Bandara, dan Barang dari GAPEKA 2026 via Gapeka-parser.
- MRT akhir pekan dan Whoosh adalah perkiraan dari pola frekuensi resmi.
- Peta dasar menggunakan OpenStreetMap (ODbL 1.0) & OpenFreeMap; pencarian tempat oleh Photon.
- Cek status langsung setiap sumber data di halaman `/sumber`, dan lihat kredit lengkap foto armada & peta di **[ATTRIBUTION.md](ATTRIBUTION.md)**.

---

## 📄 Lisensi

Kode sumber berlisensi **[MIT License](LICENSE)** (turunan dari [podsni/sepur-live](LICENSE.sepur-live)). Data peta, jadwal, dan foto armada mempertahankan lisensi sumber masing-masing sebagaimana tercantum di [ATTRIBUTION.md](ATTRIBUTION.md).

*Pantau Kereta adalah proyek independen buatan komunitas dan tidak berafiliasi dengan PT KAI, KAI Commuter, MRT Jakarta, LRT Jakarta, LRT Jabodebek, KCIC, maupun InJourney.*
