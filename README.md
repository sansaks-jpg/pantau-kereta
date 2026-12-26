# Pantau Kereta

Pantau perjalanan kereta Indonesia: KRL, MRT, LRT, KA Bandara, Whoosh, KA antarkota, commuter daerah, dan KA barang di Jawa.

Turunan dari [podsni/sepur-live](https://github.com/podsni/sepur-live) (MIT, lihat `LICENSE.sepur-live`), dipindahkan ke Next.js dengan tampilan baru.

## Fitur utama
- **Filter multi-mode**: pilih jenis kereta (KRL, MRT, LRT, Jarak Jauh, Lokal, Bandara, Whoosh, Barang) lewat tombol di atas peta; boleh lebih dari satu.
- **Tab Kereta & model 3D**: daftar kereta hari ini lengkap dengan status perjalanan, formasi gerbong dari atas (`art.js`), dan model kereta 3D prosedural (`models3d.js`).
- **Kalibrasi posisi anti-iseng (persisten)**: laporan posisi tidak pernah menggeser kereta dalam 1 klik. Sistem memverifikasi 2 sampel GPS berakurasi ≤ 80 m di koridor rel (≤ 120 m) yang membuktikan gerak maju ≥ 80 m searah rute pada kecepatan kereta (12–360 km/jam), lalu membutuhkan kuorum ≥ 2 penumpang independen untuk menggeser posisi global. Kalibrasi terverifikasi bertahan hingga 3 jam walau GPS terputus.
- **Pelacakan GPS biru kontinu**: titik lokasi pengguna di peta otomatis mengikuti pergerakan asli lewat `watchPosition` dengan interpolasi halus.

## Yang perlu diketahui
- Posisi dasar kereta **dihitung dari jadwal**, lalu dikalibrasi jika ada laporan posisi penumpang.
- MRT akhir pekan dan Whoosh adalah perkiraan frekuensi.
- KRL Jabodetabek ditarik dari API ShioriLabs; server memperbaruinya bila snapshot berumur lebih dari 24 jam (tabel `timetable_snapshots`).
- MRT, LRT, antarkota, dan barang adalah salinan statis di `public/data`.
- Laporan penumpang (tabel `reports`) tidak diverifikasi dan hanya tampil 6 jam.

## Menjalankan lokal
1. Salin `.env.example` menjadi `.env` dan isi `DATABASE_URL` (opsional: tanpa PostgreSQL, aplikasi tetap berjalan memakai jadwal bawaan dan kalibrasi lokal).
2. Install dependensi dan jalankan dev server:
   ```bash
   npm install
   npm run dev
   ```

## Perintah
- `node scripts/sync-krl.mjs` memperbarui salinan jadwal KRL bawaan.
- `npx drizzle-kit push` menerapkan skema database.
- Halaman `/sumber` memeriksa sumber data secara langsung.

Atribusi data lengkap ada di `ATTRIBUTION.md`.
