import React, { useState } from 'react'
import { BookOpen, ChevronDown, ClipboardList, CreditCard, Factory, Package, ShieldCheck, Users, Wallet } from 'lucide-react'
import { PageHeader } from '../components/ui'
import { useAuth } from '../auth'

const ROLE_LABELS = {
  admin: 'Administrator', supervisor: 'Supervisor', kasir: 'Kasir',
  operator: 'Operator', viewer: 'Viewer (hanya baca)', staff: 'Staff (lama)',
}

const DOCS = {
  admin: [
    {
      icon: Users, title: 'Customer',
      points: ['Tambah customer lengkap dengan nomor telepon untuk link WhatsApp.', 'Buka detail customer untuk melihat saldo, order, dan riwayat pembayarannya.', 'Gunakan filter "Piutang > 30 hari" untuk menagih customer lambat bayar.'],
    },
    {
      icon: ClipboardList, title: 'Order',
      points: ['Buat order dengan beberapa item; isi desain, bahan, dan tenggat produksi.', 'Status order: baru → diproduksi → selesai; batalkan bila order batal.', 'Gunakan pencarian di header untuk melompat ke nomor order.'],
    },
    {
      icon: CreditCard, title: 'Pembayaran & saldo',
      points: ['Catat pembayaran tunai/transfer/QRIS; lebih bayar otomatis menjadi saldo customer.', 'Pembayaran dapat diedit atau dihapus — hanya oleh admin.', 'Status "Terverifikasi" menghitung sisa tagihan; "Perlu ditinjau" untuk cek bukti transfer.'],
    },
    {
      icon: Factory, title: 'Produksi & penjadwalan',
      points: ['Jadwal harian menampilkan order berdasarkan tanggal produksi → tenggat → tanggal order.', 'Tugaskan operator, prioritas, dan catatan produksi di detail order.', "Ringkasan beban kerja membantu membagi tugas operator."],
    },
    {
      icon: Wallet, title: 'Pengeluaran & laporan',
      points: ['Catat biaya operasional agar laba bersih akurat.', 'Laporan dapat difilter per periode dan diekspor Excel/PDF.'],
    },
    {
      icon: ShieldCheck, title: 'Sistem',
      points: ['Pengaturan: profil usaha, logo, target bulanan, template WhatsApp, dan isi halaman Tentang.', 'Pengguna: atur role dan izin per pengguna; riwayat login dan logout semua perangkat.', 'Backup otomatis harian; admin dapat memulihkan backup dari halaman Pengaturan.'],
    },
  ],
  supervisor: [
    { icon: ClipboardList, title: 'Order', points: ['Pantau dan ubah status order, tambah catatan produksi.', 'Cari order lewat kolom pencarian di header.'] },
    { icon: Factory, title: 'Produksi', points: ['Susun jadwal harian, tugaskan operator, dan atur prioritas.', 'Periksa order terlambat dan tumpukan kerja tiap operator.'] },
    { icon: CreditCard, title: 'Pembayaran', points: ['Catat pembayaran customer; lebih bayar menjadi saldo.', 'Edit dan hapus pembayaran hanya bisa dilakukan admin.'] },
    { icon: Wallet, title: 'Laporan', points: ['Pantau pendapatan dan piutang lewat halaman Laporan; ekspor bila perlu.'] },
  ],
  kasir: [
    { icon: CreditCard, title: 'Pembayaran', points: ['Catat pembayaran tunai/transfer/QRIS; lebih bayar otomatis masuk saldo customer.', 'Edit, batal, dan hapus pembayaran hanya boleh admin — konfirmasi ke admin bila salah input.'] },
    { icon: Users, title: 'Customer', points: ['Tambah customer baru dan cek sisa saldo/piutangnya.', 'Gunakan link WhatsApp untuk menghubungi customer.'] },
    { icon: Wallet, title: 'Laporan', points: ['Lihat ringkasan penerimaan harian di halaman Laporan.'] },
  ],
  operator: [
    { icon: Factory, title: 'Produksi', points: ['Lihat jadwal kerja harian: desain, bahan, jumlah, dan tenggat.', 'Ubah status order menjadi "Selesai" setelah pekerjaan selesai.', 'Perhatikan prioritas dan catatan produksi pada kartu order.'] },
  ],
  viewer: [
    { icon: Package, title: 'Melihat data', points: ['Akun hanya-baca: dapat melihat order, produksi, dan laporan.', 'Tidak dapat mengubah data apa pun; hubungi admin bila ada koreksi.'] },
  ],
}

export default function Docs() {
  const { user } = useAuth()
  const role = user?.role || 'viewer'
  const sections = DOCS[role] || DOCS.viewer
  const [open, setOpen] = useState(0)

  return (
    <div>
      <PageHeader title="Dokumentasi" icon={BookOpen}
        description={`Panduan singkat penggunaan aplikasi untuk ${ROLE_LABELS[role] || role}.`} />

      <div className="max-w-3xl space-y-3">
        {sections.map((s, i) => (
          <div key={s.title} className="card overflow-hidden">
            <button type="button" className="w-full flex items-center gap-3 p-4 text-left" aria-expanded={open === i}
              onClick={() => setOpen(open === i ? -1 : i)}>
              <span className="w-9 h-9 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center shrink-0"><s.icon size={17} /></span>
              <span className="flex-1 font-semibold text-ink-900">{s.title}</span>
              <ChevronDown size={17} className={`text-ink-500 transition-transform ${open === i ? 'rotate-180' : ''}`} />
            </button>
            {open === i && (
              <ul className="px-4 pb-4 list-disc pl-11 space-y-1.5 text-sm text-ink-700">
                {s.points.map((p) => <li key={p}>{p}</li>)}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
