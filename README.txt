LumiLibrary — Sistem Informasi Perpustakaan
==========================================

INSTALASI (XAMPP, PHP 8.1+ dan MySQL/MariaDB)
1. Salin folder LumiLibrary ke C:\xampp\htdocs\LumiLibrary\
2. Nyalakan Apache dan MySQL di XAMPP Control Panel.
3. Buka http://localhost/phpmyadmin/ lalu Import file LumiLibrary/database.sql.
4. Buka http://localhost/LumiLibrary/ melalui browser.
5. Login administrator bawaan: username `admin`, password `admin123`.

PERBAIKAN & FITUR UTAMA
1. Pengkodean Buku Otomatis per Kategori
   - Setiap kategori memiliki kode awalan (`code_prefix`, misalnya Sejarah -> `SJR`, Bahasa Indonesia -> `BIN`, Agama -> `AGM`, Fiksi -> `FKS`).
   - Saat menambah buku, kode buku otomatis dibuat sesuai kategori (`SJR001`, dst.) dan tetap bisa disesuaikan atau di-regenerate.

2. Kategori & Jenis Buku (Dropdown + Tambah Langsung + Pengaturan)
   - Kategori dan Jenis Buku (`Buku Teks`, `Buku Referensi`, `Monograf`, `Fiksi`, `Komik`, `Skripsi / Tugas Akhir`, `Artikel / Jurnal`, `E-Book`) dipilih lewat dropdown, tidak diketik manual bebas.
   - Tersedia tombol `＋ Tambah` langsung di formulir input buku tanpa harus meninggalkan halaman, serta pengelolaan master di menu `Kategori & Jenis` dan akses cepat di `Pengaturan`.

3. Tiga Aktor & Kategori Anggota
   - Role sistem: `Admin`, `Pustakawan`, dan `Anggota`.
   - Kategori Anggota: `Mahasiswa` (default 3 hari), `Dosen` (default 7 hari), dan `Masyarakat Umum` (default 0 hari / baca di tempat).
   - Pengaturan batas hari, maksimal buku, dan denda keterlambatan per hari diatur melalui menu `Pengaturan` oleh Admin dan otomatis mengunci tanggal jatuh tempo saat transaksi (tidak dapat diedit manual oleh peminjam).

4. Sirkulasi Peminjaman, Pengembalian, & Barcode
   - Pustakawan/Admin dapat mencatat peminjaman dan pengembalian cepat dengan mengetik/scan Kode Anggota (`NIM` / `LL-00001`) dan Kode Buku (`AP001`), serta menyetujui/menolak pengajuan peminjaman dari anggota.
   - Pengembalian buku hanya dapat dikonfirmasi oleh Pustakawan/Admin; anggota tidak bisa mengembalikan sendiri.
   - Kartu Anggota digital menampilkan barcode ID anggota (`LL-xxxxx`) dan detail buku menampilkan barcode kode buku.

5. Form Buku Lengkap & Fitur Promote
   - Formulir input buku mencakup sampul, judul, penulis, kode buku, kategori, jenis buku, penerbit, tahun, stok, ISBN, jumlah halaman, lokasi rak, tautan E-Book, deskripsi, dan checkbox `Promote` untuk menampilkan buku pada koleksi unggulan halaman depan.

6. Denda & Notifikasi Terlambat
   - Keterlambatan melewati jatuh tempo otomatis menghitung denda sesuai tarif pada Pengaturan.
   - Sistem membuat notifikasi keterlambatan otomatis pada akun anggota maupun akun petugas (serta email pengingat apabila SMTP pada `api/email_config.php` diaktifkan).

7. Verifikasi Email & Lupa Password
   - Pendaftaran anggota mewajibkan verifikasi kode email.
   - Tersedia fitur Lupa Password melalui verifikasi email untuk anggota dan pustakawan, serta verifikasi kode email saat ubah password (kecuali Administrator Super yang dikelola melalui konfigurasi sistem/database, dan Admin tetap dapat mereset password anggota lewat menu Anggota).
   - Catatan: Apabila SMTP pada `api/email_config.php` masih `enabled => false`, sistem tetap menjalankan alur verifikasi dan menampilkan kode simulasi lokal agar dapat diuji di localhost XAMPP.
