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

Variabel lingkungan opsional: `PORT`, `DB_PATH`, `JWT_SECRET` (wajib diganti di produksi).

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

## Fitur

- **Dashboard** — pendapatan vs pengeluaran 6 bulan, target produksi, umur piutang, deadline terlewat, peringatan data tidak wajar (order selesai bersisa tagihan, order tanpa item).
- **Customer** — data kontak, riwayat order & pembayaran, **saldo customer**, sisa tagihan, tautan WhatsApp, cetak kartu piutang.
- **Order** — multi-item (layanan + qty + satuan + harga), diskon, prioritas, operator, deadline, lampiran desain (gambar/PDF), riwayat perubahan, filter lanjutan (customer, desain, status produksi/pembayaran, prioritas, rentang tanggal).
- **Pembayaran** — kuitansi otomatis (`KWT-…`), DP, pembayaran gabungan beberapa order (`BYR-…`) dengan alokasi otomatis ke tagihan terlama, status verifikasi (pending/terverifikasi/ditolak), bukti transfer, cetak kuitansi/nota, **bayar lebih → saldo** dan **pemakaian saldo** (sebagian atau seluruhnya).
- **Produksi** — jadwal kerja harian per prioritas, penugasan operator, pemantauan order terlambat, performa operator (order selesai, tepat waktu, rata-rata hari, nilai selesai), target bulanan.
- **Pengeluaran** — kategori, metode bayar, filter periode.
- **Layanan** — harga default per satuan (meter, pcs, cm², lusin, kodi).
- **Laporan** — laba/rugi per periode, arus harian, metode pembayaran, pengeluaran per kategori, layanan terlaris, customer teratas, piutang; ekspor CSV (order, pembayaran, pengeluaran, laba rugi).
- **Audit** — catatan read-only setiap perubahan (aktor, waktu, nilai sebelum/sesudah).
- **Pengguna** — kelola akun & role, nonaktifkan akun.
- **Pengaturan** — profil usaha, logo (muncul di kuitansi), target produksi, ganti password, backup database (otomatis harian saat aplikasi jalan).
- **Instalasi awal** — wizard 3 langkah pada database kosong: profil usaha, akun admin pertama, opsi daftar layanan awal. Hanya bisa dijalankan sekali (dijaga di server).
- **Tema gelap/terang** — tombol di header dan halaman login, pilihan disimpan per perangkat, default mengikuti preferensi sistem.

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
  routes/          auth, customers, services, orders, payments, expenses,
                   dashboard, production, reports, admin (users/audit/settings/backup)
  data/app.db      database (dibuat otomatis)
  backups/         file backup .db
src/               React
  components/      Layout, UI (Modal/Toast/Badge/…), Chart, PaymentModal
  pages/           Login, Dashboard, Orders, OrderForm, OrderDetail, Customers,
                   CustomerDetail, Payments, Receipt, Expenses, Services,
                   Production, Reports, Audit, Users, Settings
```

## Backup & pemulihan

Backup harian dibuat otomatis ke `server/backups/` saat server mulai, dan bisa dibuat manual di Pengaturan → Backup data. Untuk memulihkan: hentikan aplikasi, salin file backup ke `server/data/app.db`, lalu jalankan ulang. Unduhan backup juga tersedia dari halaman pengaturan.

## Catatan

- Sesi login berupa JWT berlaku 12 jam; akun nonaktif langsung ditolak.
- Perhitungan pendapatan memakai pembayaran berstatus **diverifikasi**; pembayaran pending tidak dihitung sebagai pelunasan.
- `payments.amount` adalah jumlah yang **diterapkan ke order**, bukan uang yang diterima. Uang lebih dicatat di `overpay_credit` dan baru dihitung sebagai pendapatan ketika saldo itu dipakai pada pembayaran berikutnya (tercatat `credit_used`). Kartu Piutang di dashboard juga menampilkan total saldo customer yang belum terpakai (`customer_credit`).
- Diskon tidak boleh melebihi total item dan total order tidak boleh lebih kecil dari pembayaran terverifikasi.
