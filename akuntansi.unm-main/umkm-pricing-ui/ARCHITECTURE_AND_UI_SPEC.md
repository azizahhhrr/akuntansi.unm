# Blueprint UI/UX & Arsitektur Backend — Artha ABC (1 Produk: Tas Tutup Botol)

Dokumen ini memetakan alur UI/UX yang telah disesuaikan untuk **1 produk UMKM awal (*Tas Tutup Botol Daur Ulang*)** ke skema backend.

## 1. Alur UI/UX Bahasa Indonesia
1. **Loading Page (`#loading-screen`)**: Layar pembuka saat aplikasi dimuat sebelum masuk ke Dashboard.
2. **Header Real-Time**:
   - **Kalender Real-time**: Tanggal & jam sistem Indonesia secara langsung.
   - **Masuk / Log Aktivitas**: Laci akses pengelola (`ownerName`, `ownerRole`) dan riwayat aktivitas pengguna.
3. **Alokasi dan Biaya**:
   - **Menu Dashboard**: Statistik ringkas (*HPP Saat Ini*, *Total Penjualan/Bulan*, *Laba Bersih*, *Margin Keuntungan*) dan tabel **Aktivitas Penjualan** dengan aksi **Kalkulasi Ulang**.
   - **Menu Kalkulator**:
     - Bar atas: *Pilih Produk Tersedia*, *Volume*, *Periode (1–12 bulan)*, *Total Biaya*, *HPP Unit*.
     - **Biaya Produksi**:
       - *Bahan Baku Langsung*: nama barang, volume, satuan (`kg`, `buah`, `meter`, `pcs`, `pax`), harga beli.
       - *Biaya Overhead Pabrik*: Listrik (`watt × jam` / `tagihan per bulan`), Air (`m³` + `tagihan per bulan`), Lainnya (`satuan` + `tagihan per bulan`).
       - *Biaya Tenaga Kerja*: `jumlah orang`, bayaran (`per jam / per hari / per produk`), `nominal`, `total gaji sebulan`.
     - **Biaya per Unit**: Ringkasan volume bahan & biaya untuk 1 produk (`HPP/unit`, `Margin/unit`, `Biaya Tenaga Kerja`, `BOP/unit`).
     - **Aktivitas dan BOP Berbasis ABC**: Rekapitulasi per aktivitas (*Cost Driver*) dan rekapitulasi ABC final.
     - **Target Keuntungan & Rekomendasi Harga Jual**: Cost-Plus + Nilai Tambah + Biaya Kanal, tombol *Simpan ke Katalog Produk*, *Simulasi Target Laba & BEP*, *Buka Drawer Formula*.
   - **Katalog Produk dan Harga Jual**: Daftar produk + laci **Edit Detail & Formula Harga**.
   - **Cost Pool & Cost Driver**: Tabel Konfigurasi Master Cost Pool (*nama aktivitas*, *pertanyaan sederhana*, *anggaran bulanan*, *kapasitas driver*) + simulator tarif driver.
4. **Analisis Lanjutan**:
   - **Simulasi Batch & BEP**: Input biaya tetap & target laba, BEP, target penjualan, dan simulasi volume.
   - **Cetak Biru Backend**: JSON payload *live* dari [calculator.js](file:///C:/Users/hp/.gemini/antigravity/scratch/umkm-pricing-ui/src/calculator.js).
