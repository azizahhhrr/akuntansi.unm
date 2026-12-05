# RCRAFT — Kalkulator HPP UMKM (Activity-Based Costing)

Aplikasi web untuk menghitung **HPP (Harga Pokok Produksi)** produk kerajinan daur ulang
*Tas Tutup Botol* dengan metode **Activity-Based Costing**, lalu menentukan **harga jual**,
**simulasi laba**, dan **titik impas (BEP)**. Data disimpan di database SQLite.

## Cara menjalankan

Butuh **Node.js 22.5 atau lebih baru** (memakai SQLite bawaan Node, tanpa `npm install`).

```powershell
cd umkm-pricing-ui
npm start
```

Lalu buka <http://127.0.0.1:8080>. Port bisa diganti dengan variabel `PORT`.
Di Windows juga bisa menjalankan `run-web.ps1`.

## Halaman

| Menu | Isi |
|---|---|
| Beranda | Ringkasan HPP, harga jual, laba, BEP, dan aktivitas terakhir |
| Hitung HPP | 4 tahap produksi: Pencucian, Pelubangan, Penyambungan, Finishing |
| Harga & Laba | Penetapan harga (Cost-Plus / Value-Based), simulasi laba & BEP, katalog harga tersimpan |

Akun pengelola, log aktivitas, dan reset data ada di menu **Akun**.

## Struktur folder

```
umkm-pricing-ui/
├── index.html          kerangka halaman (sidebar desktop, menu bawah di HP)
├── assets/             logo dan ikon tahap produksi
├── src/
│   ├── app.js          tampilan, routing halaman (#/beranda, #/hpp/..., #/harga), event
│   ├── api.js          pemanggil REST API backend
│   ├── calculator.js   rumus HPP ABC, harga jual, laba, BEP
│   ├── data.js         data awal produk Tas Tutup Botol
│   └── styles.css      gaya tambahan di luar Tailwind
├── backend/
│   ├── server.mjs      server HTTP + REST API (/api/...)
│   └── db.mjs          database SQLite (state, log aktivitas, katalog)
└── tests/              tes perhitungan dan backend
```

File database `backend/rcraft.db` tidak disimpan di git; dibuat otomatis berisi data awal
saat server pertama kali dijalankan.

## Tes

```powershell
node tests/verify_calculations.mjs
node tests/verify_backend.mjs
```
