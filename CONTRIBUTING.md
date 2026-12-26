# Panduan Kontribusi — Pantau Kereta 🚆

Terima kasih telah tertarik ikut membangun **Pantau Kereta**! Proyek ini bersifat **open-source (lisensi MIT)** dan terbuka bagi siapa saja — developer, desainer, railfans, maupun pengguna harian.

## 🌟 Apa Saja yang Bisa Kamu Kontribusikan?

Kamu tidak harus jago semua bagian untuk mulai berkontribusi:
- **Perbaikan bug & UI/UX**: tampilan mobile/PC, aksesibilitas, tema gelap/terang, performa peta & 3D.
- **Akurasi jalur & jadwal**: perbaikan geometri rel OSM, pembaruan jadwal KRL/GAPEKA/MRT/LRT/Whoosh, perbaikan stasiun atau JPL.
- **Armada & visual 3D**: penambahan livery, formasi rangkaian, atau detail gerbong di `src/engine/stock.js`, `art.js`, dan `models3d.js`.
- **Live GPS & Anti-Cheat**: peningkatan akurasi pencocokan rel (`match.js`), penguatan deteksi fake GPS (`livematch.mjs` & `src/app/api/live/route.ts`), dan pengujian skenario nyata.
- **Dokumentasi & Laporan**: laporkan bug, jadwal meleset, atau ide fitur baru melalui [GitHub Issues](https://github.com/sansaks-jpg/pantau-kereta/issues).

---

## 🚀 Alur Kerja Pull Request (PR)

1. **Fork repositori** [`sansaks-jpg/pantau-kereta`](https://github.com/sansaks-jpg/pantau-kereta) ke akun GitHub kamu.
2. **Clone fork milikmu** ke komputer lokal:
   ```bash
   git clone https://github.com/<username-kamu>/pantau-kereta.git
   cd pantau-kereta
   ```
3. **Tambahkan remote upstream** agar mudah sinkronisasi:
   ```bash
   git remote add upstream https://github.com/sansaks-jpg/pantau-kereta.git
   ```
4. **Buat branch baru** dari `main` dengan nama deskriptif:
   ```bash
   git checkout -b fix/jalur-manggarai
   # atau: git checkout -b feat/livery-baru
   ```
5. **Install dependensi & jalankan dev server**:
   ```bash
   npm install
   npm run dev
   ```
6. **Kerjakan perubahanmu**, lalu pastikan **semua pemeriksaan lulus** sebelum commit:
   ```bash
   npm run typecheck
   npm run lint
   npm run build
   npm run build:static
   ```
   > **Penting:** Pantau Kereta mendukung mode server (dengan API & PostgreSQL) **dan** mode statis (GitHub Pages). Pastikan kode client selalu aman saat `NEXT_PUBLIC_STATIC_EXPORT=1` dan tetap berjalan mulus tanpa database.
7. **Commit & push ke fork-mu**:
   ```bash
   git add .
   git commit -m "fix: perbaiki jalur keberangkatan di stasiun X"
   git push origin fix/jalur-manggarai
   ```
8. **Buka Pull Request** ke branch `main` di `sansaks-jpg/pantau-kereta` dan isi template PR (sertakan screenshot untuk perubahan UI/peta!).

---

## 🧭 Panduan Kode & Data

- **Bahasa UI**: gunakan Bahasa Indonesia yang singkat, jelas, dan mudah dipahami penumpang.
- **Geometri & mesin jadwal (`src/engine/sched.js`, `tracks.js`, `match.js`)**: pertahankan agar tetap *pure JavaScript* tanpa ketergantungan DOM sehingga bisa diuji langsung di Node.js maupun dipakai di sisi server (`src/lib/livematch.mjs`).
- **Privasi & keamanan**:
  - Jangan pernah menyimpan koordinat mentah pengguna atau alamat IP mentah di database/log.
  - Perubahan pada sistem Live GPS wajib menjaga perlindungan anti-cheat (validasi koridor rel, arah, batas kecepatan fisik, dan anti-teleport).
- **Lisensi data & media**:
  - Jangan memasukkan data jadwal/foto/JPL dari sumber tertutup tanpa izin terbuka.
  - Setiap tambahan aset media atau sumber data wajib dicantumkan kredit dan lisensinya di [ATTRIBUTION.md](ATTRIBUTION.md).

---

## 💬 Konvensi Pesan Commit

Gunakan awalan ringkas agar riwayat perubahan mudah dibaca:
- `feat:` fitur baru (contoh: `feat: tambah indikator jumlah kereta Live GPS`)
- `fix:` perbaikan bug (contoh: `fix: cegah kereta bertabrakan di jalur DDT Bekasi`)
- `perf:` peningkatan performa (contoh: `perf: sinkronisasi render 3D tanpa stutter`)
- `docs:` perubahan dokumentasi
- `style:` penyesuaian tampilan / CSS
- `refactor:` perapian kode tanpa ubah perilaku

---

## ❤️ Pedoman Komunitas

Dengan berkontribusi di proyek ini, kamu setuju mengikuti [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) agar ruang kolaborasi tetap ramah dan inklusif untuk semua orang.
