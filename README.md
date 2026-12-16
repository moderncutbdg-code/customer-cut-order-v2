# LaserCut Manager

Aplikasi web untuk mengelola customer, order jasa **laser cutting kain**, pembayaran, produksi, pengeluaran, dan laporan pendapatan.

Dibangun dengan Node.js (Express + SQLite) di backend dan React + Vite + Tailwind CSS di frontend. Data tersimpan lokal di `server/data/app.db`.

## Menjalankan

```bash
npm install
npm run dev        # Vite di http://localhost:3000, API otomatis di :3001
```

Produksi:

```bash
npm run build      # hasil di dist/
npm start          # Express menyajikan dist/ + API di :3000
```

Variabel lingkungan opsional: `PORT`, `DB_PATH`, `BACKUP_DIR` (folder backup, default `server/backups`), `JWT_SECRET` (wajib diganti di produksi).

## Deploy ke VPS dengan Docker

Prasyarat: Docker Engine dan plugin Docker Compose sudah terpasang di VPS.

```bash
npm run setup:vps                  # port publik 3000
npm run setup:vps -- --port 8080   # port publik kustom (1-65535)
```

Perintah ini:

1. membuat `.env` (tidak ikut git, izin `600`) berisi `APP_PORT` dan `JWT_SECRET` acak; saat dijalankan ulang, `JWT_SECRET` yang sudah ada dipertahankan agar sesi login tidak putus;
2. membangun image multi-stage `lasercut-manager:latest` (Node 22.12.0-bookworm-slim, berjalan sebagai user non-root `node`);
3. menjalankan `docker compose up -d --build` dan menunggu `GET /api/health` sehat.

Setelah sehat, buka `http://IP-VPS:<port>/setup` untuk instalasi pertama (database kosong). Jika `--port` tidak diisi, skrip memakai `APP_PORT` di `.env` atau default `3000`.

Data tersimpan di volume bernama dan tetap ada saat image dibangun ulang:

- `lasercut-app-data` → `/app/data/app.db`
- `lasercut-app-backups` → `/app/backups` (backup harian & manual dari menu Pengaturan)

Konfigurasi runtime (`NODE_ENV`, `PORT`, `DB_PATH`, `BACKUP_DIR`, `JWT_SECRET`) diberikan lewat environment compose; secret tidak ditanam di image maupun build arg. Port publik hanya diatur lewat `APP_PORT`; port di dalam container tetap `3000`.

Perintah operasional:

```bash
docker compose ps
docker compose logs -f app
docker compose down        # hentikan container; volume data tidak terhapus
```

### Update dan rollback

Sebelum update, simpan image yang sedang berjalan:

```bash
docker image tag lasercut-manager:latest lasercut-manager:previous
git pull
npm run setup:vps -- --port 8080
```

Jika versi baru gagal sehat atau bermasalah, kembalikan image sebelumnya:

```bash
docker image tag lasercut-manager:previous lasercut-manager:latest
docker compose --env-file .env up -d --no-build
```

Rollback data: buka Pengaturan → Backup data → **Pulihkan** pada backup yang dipilih (aplikasi otomatis menyimpan backup darurat sebelum menimpa). Perubahan skema dari versi baru tidak otomatis dibatalkan oleh rollback image, jadi pulihkan backup bila perilaku data tidak sesuai.

## Instalasi pertama (database kosong)

Database baru **tidak lagi diisi data contoh otomatis**. Saat pertama kali dibuka, aplikasi mendeteksi database kosong dan menampilkan installer:

1. Buka aplikasi (mis. `http://localhost:3000`). Halaman masuk menampilkan "Database masih kosong — jalankan instalasi awal", atau buka langsung `/setup`.
2. **Profil usaha** — nama usaha (wajib), alamat, telepon/WhatsApp, email, target order per bulan, catatan kaki kuitansi.
3. **Akun admin** — nama, username, dan password (minimal 8 karakter). Akun ini punya semua izin; akun kasir/operator/supervisor dibuat setelah masuk lewat menu Pengguna.
4. **Opsi awal** — centang bila ingin 8 layanan umum dimuat sebagai titik awal (harga bisa diubah). Customer, order, dan pembayaran tetap kosong.
5. Setelah "Selesaikan instalasi", Anda otomatis masuk ke dashboard dengan data kosong.

Catatan:
- Installer hanya berjalan sekali: begitu ada akun, `/setup` menolak dan menampilkan "Aplikasi sudah terpasang" (server membalas `409`). Penjaga ini ada di server, bukan hanya di tampilan.
- Halaman installer juga punya tombol tema gelap/terang.
- Untuk data contoh (latihan/demo) pada database kosong: hapus `server/data/app.db`, jalankan `npm run seed`, lalu masuk dengan akun demo di bawah.
- Status instalasi bisa dicek tanpa login: `GET /api/setup/status` → `{"installed": false, "counts": {...}}`.

## Akun demo

Hanya ada bila Anda menjalankan `npm run seed` (lihat bagian Instalasi pertama). Database hasil installer tidak punya akun demo.

| Username | Password | Role |
| --- | --- | --- |
| admin | admin123 | Administrator (semua izin) |
| supervisor | supervisor123 | Supervisor |
| kasir | kasir123 | Kasir |
| operator | operator123 | Operator produksi |
| viewer | viewer123 | Hanya baca |
| staff | staff123 | Role lama (setara kasir) |

Role diatur pada izin per aksi (`server/auth.js`): admin `*`, supervisor hampir penuh (audit, backup, hapus), kasir operasional, operator hanya status/penugasan produksi, viewer baca saja.

Selain role, izin bisa diatur **per pengguna** di Pengguna → ubah pengguna: hilangkan centang "Ikuti izin bawaan role" lalu pilih izin satu per satu (mis. kasir yang juga boleh melihat audit). Izin tersimpan di `users.permissions` (JSON); kosong berarti mengikuti role. Perubahan izin langsung berlaku tanpa perlu login ulang, dan dicatat di audit.

## Fitur

- **Dashboard** — pendapatan vs pengeluaran 6 bulan, target produksi, umur piutang, deadline terlewat, peringatan data tidak wajar (order selesai bersisa tagihan, order tanpa item).
- **Pencarian cepat** — kotak pencarian di header (desktop) langsung membuka daftar order dengan kata kunci nomor order, desain, atau nama customer.
- **Customer** — data kontak, riwayat order & pembayaran, **saldo customer**, sisa tagihan dengan **penanda umur piutang** (badge "X hari" bila piutang tertua sudah lewat 30 hari, ada filter "Piutang > 30 hari"), tautan WhatsApp dari template, cetak kartu piutang.
- **Order** — multi-item (layanan + qty + satuan + harga), diskon, prioritas, operator, deadline, lampiran desain (gambar/PDF), riwayat perubahan, filter lanjutan (customer, desain, status produksi/pembayaran, prioritas, rentang tanggal).
- **Pembayaran** — kuitansi otomatis (`KWT-…`), DP, pembayaran gabungan beberapa order (`BYR-…`) dengan alokasi otomatis ke tagihan terlama, status verifikasi (pending/terverifikasi/ditolak), bukti transfer, cetak kuitansi/nota, **bayar lebih → saldo** dan **pemakaian saldo** (sebagian atau seluruhnya).
- **Produksi** — jadwal kerja harian per prioritas, penugasan operator, pemantauan order terlambat, performa operator (order selesai, tepat waktu, rata-rata hari, nilai selesai), layanan terlaris pada performa produksi, target bulanan.
- **Pengeluaran** — kategori, metode bayar, filter periode.
- **Layanan** — harga default per satuan (meter, pcs, cm², lusin, kodi).
- **Laporan** — laba/rugi per periode, arus harian, metode pembayaran, pengeluaran per kategori, layanan terlaris, customer teratas, piutang; ekspor CSV (order, pembayaran, pengeluaran, laba rugi).
- **Audit** — catatan read-only setiap perubahan (aktor, waktu, nilai sebelum/sesudah). Hanya-baca benar-benar ditegakkan: endpoint ubah/hapus ditolak `405` dan trigger SQLite menolak `UPDATE`/`DELETE` pada `activity_logs`.
- **Pengguna** — kelola akun, role, izin per pengguna, nonaktifkan akun, dan **akhiri semua sesi** pengguna (mis. perangkat hilang).
- **Keamanan** — riwayat login/logout/gagal login beserta perangkat, IP, dan waktu (admin melihat semua pengguna; pengguna lain hanya miliknya), tombol **Keluar dari semua perangkat**.
- **Pengaturan** — profil usaha, logo (muncul di kuitansi dan panel), target produksi, template pesan WhatsApp (pengingat tagihan, order selesai, pesan umum dengan penanda `{nama}`, `{order}`, `{total}`, `{sisa}`, `{usaha}`), ganti password, backup database (otomatis harian saat aplikasi jalan).
- **Notifikasi** — lonceng notifikasi di header, notifikasi Telegram (diatur admin di Pengaturan), dan **notifikasi push (Web Push)** ke perangkat yang mengaktifkannya: tombol "Aktifkan" di lonceng atau tab **Pengaturan → Notifikasi Push**, tes kirim, dan sakelar admin untuk mengaktifkan/menonaktifkan pengiriman push. Kunci VAPID dibuat otomatis oleh server dan tidak pernah dikirim ke browser.
- **Aplikasi PWA** — bisa dipasang ke layar utama (manifest, ikon, tombol "Pasang aplikasi"), service worker dengan cache app shell dan halaman offline, serta penerima notifikasi push saat aplikasi tertutup.
- **Nota/kuitansi** — halaman cetak dengan logo usaha, footer kuitansi, dan aturan cetak A4 (header tabel berulang, baris tidak terpotong) sehingga bisa disimpan sebagai PDF dari dialog cetak browser.
- **Instalasi awal** — wizard 3 langkah pada database kosong: profil usaha, akun admin pertama, opsi daftar layanan awal. Hanya bisa dijalankan sekali (dijaga di server).
- **Tema gelap/terang** — tombol di header dan halaman login, pilihan disimpan per perangkat, default mode gelap (tema Precision Studio: latar biru gelap, aksen teal) dan mode terang tetap tersedia.

## Saldo customer

Customer boleh membayar melebihi nominal tagihan. Kelebihan itu tidak hilang — otomatis masuk **saldo** customer dan bisa dipakai pada pembayaran berikutnya.

- **Lebih bayar → saldo.** Saat mencatat pembayaran, hanya sebesar sisa tagihan yang dihitung sebagai pelunasan order; sisanya dicatat sebagai kelebihan dan menambah `customers.balance`.
- **Pakai saldo.** Di modal pembayaran muncul kotak saldo customer. Centang *Pakai saldo*, isi nominalnya (tombol **Maksimal** mengisi sampai batas sisa tagihan/saldo, **Lunasi dengan saldo** mengisi seluruh sisa tagihan bila saldo cukup), lalu tambahkan pembayaran tunai/transfer bila masih kurang. Pembayaran bisa seluruhnya dari saldo (metode tercatat `Saldo`) atau sebagian saldo + sebagian tunai.
- **Batch.** Pembayaran gabungan beberapa order memakai saldo lebih dulu (order terlama dulu), sisanya dari tunai. Batch tidak boleh melebihi total tunggakan, jadi batch tidak menghasilkan saldo baru.
- **Riwayat saldo.** Halaman detail customer punya tab **Saldo** berisi ledger `balance_transactions` (tambah dari lebih bayar, pakai saldo, penyesuaian/pembalikan) beserta order dan pembayaran terkait.
- **Pembalikan otomatis.** Saldo dikembalikan/ditarik saat pembayaran dihapus atau status verifikasinya dibatalkan, dan saat order dihapus: saldo yang terpakai dikembalikan, kelebihan bayar ditarik kembali (sebatas saldo yang masih tersedia).
- **Kuitansi** menampilkan baris "Termasuk saldo customer" (saldo terpakai) dan "Kelebihan bayar masuk saldo customer".
- **Pembayaran pending** tidak boleh memakai saldo atau menghasilkan kelebihan; menyimpan pembayaran dengan saldo/kelebihan otomatis berstatus terverifikasi.

## Struktur

```
server/            Express API + SQLite
  db.js            skema & migrasi ringan
  seed.js          data contoh (deterministik)
  auth.js          JWT, role, middleware izin
  helpers.js       log aktivitas, notifikasi, total order
  routes/          auth, security (log login), customers, services, orders,
                   payments, expenses, dashboard, production, reports,
                   admin (users/izin/audit/settings/backup+restore)
  data/app.db      database (dibuat otomatis)
  backups/         file backup .db
src/               React
  components/      Layout, UI (Modal/Toast/Badge/…), Chart, PaymentModal
  pages/           Login, Dashboard, Orders, OrderForm, OrderDetail, Customers,
                   CustomerDetail, Payments, Receipt, Expenses, Services,
                   Production, Reports, Audit, Users, Settings
```

## Backup & pemulihan

Backup harian dibuat otomatis ke `server/backups/` (atau `BACKUP_DIR`) saat server mulai, dan bisa dibuat manual di Pengaturan → Backup data.

**Pemulihan dari aplikasi:** buka Pengaturan → Backup data, klik **Pulihkan** pada backup yang dipilih, lalu ketik `PULIHKAN`. Hanya admin yang boleh melakukannya. Sebelum menimpa data, aplikasi:

1. memeriksa file backup (`integrity_check`, tabel wajib, ada admin aktif);
2. menyimpan kondisi database saat itu sebagai **backup darurat**;
3. menyalin isi backup dalam satu transaksi (gagal di tengah = tidak ada yang berubah);
4. memeriksa relasi antar tabel sebelum menyimpan hasil;
5. mengakhiri semua sesi login supaya setiap orang masuk dengan data hasil pemulihan.

Cara manual tetap bisa: hentikan aplikasi, salin file backup ke `server/data/app.db`, lalu jalankan ulang. Unduhan backup juga tersedia dari halaman pengaturan.

## Catatan

- Sesi login berupa JWT berlaku 12 jam; akun nonaktif langsung ditolak. Ganti password dan tombol "Keluar dari semua perangkat" menaikkan `users.token_version`, sehingga token lain langsung tidak berlaku.
- Perhitungan pendapatan memakai pembayaran berstatus **diverifikasi**; pembayaran pending tidak dihitung sebagai pelunasan.
- `payments.amount` adalah jumlah yang **diterapkan ke order**, bukan uang yang diterima. Uang lebih dicatat di `overpay_credit` dan baru dihitung sebagai pendapatan ketika saldo itu dipakai pada pembayaran berikutnya (tercatat `credit_used`). Kartu Piutang di dashboard juga menampilkan total saldo customer yang belum terpakai (`customer_credit`).
- Diskon tidak boleh melebihi total item dan total order tidak boleh lebih kecil dari pembayaran terverifikasi.
