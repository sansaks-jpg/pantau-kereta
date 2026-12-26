# Pantau Kereta

Pantau perjalanan kereta Indonesia: KRL, MRT, LRT, KA Bandara, Whoosh, KA antarkota, commuter daerah, dan KA barang di Jawa.

Turunan dari [podsni/sepur-live](https://github.com/podsni/sepur-live) (MIT, lihat `LICENSE.sepur-live`), dipindahkan ke Next.js dengan tampilan baru.

## Yang perlu diketahui
- Posisi kereta **dihitung dari jadwal**, bukan GPS. Tidak ada sumber GPS terbuka.
- MRT akhir pekan dan Whoosh adalah perkiraan frekuensi.
- KRL Jabodetabek ditarik dari API ShioriLabs; server memperbaruinya bila snapshot berumur lebih dari 24 jam (tabel `timetable_snapshots`).
- MRT, LRT, antarkota, dan barang adalah salinan statis di `public/data`.
- Laporan penumpang (tabel `reports`) tidak diverifikasi dan hanya tampil 6 jam.

## Menjalankan lokal
1. Salin `.env.example` menjadi `.env` dan isi `DATABASE_URL` (opsional: tanpa PostgreSQL, aplikasi tetap berjalan memakai jadwal bawaan di `public/data/trips.json`, namun laporan penumpang dan penyimpanan snapshot KRL membutuhkan PostgreSQL).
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
