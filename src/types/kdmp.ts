export type RoleId =
  | 'super_admin'
  | 'ketua'
  | 'sekretaris'
  | 'bendahara'
  | 'kasir'
  | 'gudang'
  | 'pembelian'
  | 'pinjaman'
  | 'anggota';

export type ModuleId =
  | 'dashboard'
  | 'anggota'
  | 'kasir'
  | 'produk'
  | 'gudang'
  | 'pembelian'
  | 'keuangan'
  | 'simpanan'
  | 'pinjaman'
  | 'laporan'
  | 'pengaturan';

export interface MenuDefinition {
  id: ModuleId;
  number: string;
  label: string;
  shortLabel: string;
  description: string;
}

export const MENU_ITEMS: MenuDefinition[] = [
  { id: 'dashboard', number: '01', label: 'Dashboard', shortLabel: 'Dashboard', description: 'Ringkasan penjualan, saldo, stok, dan anggota' },
  { id: 'anggota', number: '02', label: 'Manajemen Anggota', shortLabel: 'Anggota', description: 'Data anggota, kartu anggota, dan status' },
  { id: 'kasir', number: '03', label: 'Kasir / POS', shortLabel: 'Kasir POS', description: 'Transaksi penjualan, barcode, diskon, dan cetak struk' },
  { id: 'produk', number: '04', label: 'Produk dan Barang', shortLabel: 'Produk', description: 'Kode barang, kategori, harga, dan barcode' },
  { id: 'gudang', number: '05', label: 'Gudang dan Stok', shortLabel: 'Gudang', description: 'Stok masuk, keluar, mutasi, dan stok opname' },
  { id: 'pembelian', number: '06', label: 'Pembelian Barang', shortLabel: 'Pembelian', description: 'Supplier, pesanan, faktur, dan pembayaran' },
  { id: 'keuangan', number: '07', label: 'Keuangan dan Akuntansi', shortLabel: 'Keuangan', description: 'Kas, bank, akun akuntansi, dan jurnal umum' },
  { id: 'simpanan', number: '08', label: 'Simpanan Anggota', shortLabel: 'Simpanan', description: 'Simpanan pokok, wajib, dan sukarela' },
  { id: 'pinjaman', number: '09', label: 'Pinjaman Anggota', shortLabel: 'Pinjaman', description: 'Pengajuan, persetujuan, dan angsuran' },
  { id: 'laporan', number: '10', label: 'Laporan', shortLabel: 'Laporan', description: 'Laporan penjualan, pembelian, keuangan, dan SHU' },
  { id: 'pengaturan', number: '11', label: 'Pengaturan Sistem', shortLabel: 'Pengaturan', description: 'Pengguna, hak akses, backup, dan log aktivitas' },
];

export interface RoleDoc {
  id: RoleId;
  nama: string;
  deskripsi: string;
  menus: ModuleId[];
  updatedAt?: unknown;
}

export const DEFAULT_ROLES: Record<RoleId, RoleDoc> = {
  super_admin: {
    id: 'super_admin',
    nama: 'Super Admin',
    deskripsi: 'Akses penuh ke seluruh 11 modul dan pengaturan hak akses sistem.',
    menus: ['dashboard', 'anggota', 'kasir', 'produk', 'gudang', 'pembelian', 'keuangan', 'simpanan', 'pinjaman', 'laporan', 'pengaturan'],
  },
  ketua: {
    id: 'ketua',
    nama: 'Ketua Koperasi',
    deskripsi: 'Monitoring seluruh unit usaha, laporan, SHU, dan persetujuan pinjaman.',
    menus: ['dashboard', 'anggota', 'produk', 'gudang', 'pembelian', 'keuangan', 'simpanan', 'pinjaman', 'laporan'],
  },
  sekretaris: {
    id: 'sekretaris',
    nama: 'Sekretaris',
    deskripsi: 'Administrasi keanggotaan, kartu anggota, dan rekap simpanan.',
    menus: ['dashboard', 'anggota', 'simpanan', 'laporan'],
  },
  bendahara: {
    id: 'bendahara',
    nama: 'Bendahara',
    deskripsi: 'Pengelolaan kas, bank, akuntansi, jurnal, simpanan, dan laporan keuangan.',
    menus: ['dashboard', 'anggota', 'keuangan', 'simpanan', 'pinjaman', 'laporan'],
  },
  kasir: {
    id: 'kasir',
    nama: 'Kasir',
    deskripsi: 'Pelayanan transaksi penjualan POS KIOS dan cetak struk.',
    menus: ['dashboard', 'kasir', 'produk'],
  },
  gudang: {
    id: 'gudang',
    nama: 'Petugas Gudang',
    deskripsi: 'Pengelolaan produk, stok gudang, mutasi, dan stok opname.',
    menus: ['dashboard', 'produk', 'gudang'],
  },
  pembelian: {
    id: 'pembelian',
    nama: 'Petugas Pembelian',
    deskripsi: 'Pengelolaan supplier, faktur pembelian barang, dan penerimaan stok.',
    menus: ['dashboard', 'produk', 'gudang', 'pembelian'],
  },
  pinjaman: {
    id: 'pinjaman',
    nama: 'Petugas Pinjaman',
    deskripsi: 'Pengelolaan pengajuan pinjaman dan pencatatan angsuran anggota.',
    menus: ['dashboard', 'anggota', 'pinjaman', 'laporan'],
  },
  anggota: {
    id: 'anggota',
    nama: 'Anggota',
    deskripsi: 'Melihat profil, kartu anggota, saldo simpanan, dan pinjaman miliknya.',
    menus: ['dashboard', 'anggota', 'simpanan', 'pinjaman'],
  },
};

export const ROLE_LIST: RoleDoc[] = Object.values(DEFAULT_ROLES);

export const BOOTSTRAPPED_ADMIN_EMAIL = 'kdmppasiranjaya@gmail.com';

export interface UserDoc {
  id?: string;
  uid: string;
  email: string;
  displayName: string;
  roleId: RoleId;
  anggotaId?: string;
  status: 'aktif' | 'nonaktif';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AnggotaDoc {
  id: string;
  nomorAnggota: string;
  userId?: string;
  nik: string;
  namaLengkap: string;
  tempatLahir?: string;
  tanggalLahir?: string;
  jenisKelamin: 'L' | 'P';
  alamat: string;
  noTelepon: string;
  email?: string;
  pekerjaan?: string;
  tanggalGabung: string;
  status: 'aktif' | 'nonaktif' | 'keluar';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface KategoriDoc {
  id: string;
  kode: string;
  nama: string;
  deskripsi?: string;
  createdAt?: unknown;
}

export interface ProdukDoc {
  id: string;
  kodeBarang: string;
  barcode?: string;
  nama: string;
  kategoriId: string;
  kategoriNama: string;
  satuan: string;
  hargaBeli: number;
  hargaJual: number;
  stokTotal: number;
  stokMin: number;
  status: 'aktif' | 'nonaktif';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SupplierDoc {
  id: string;
  kode: string;
  nama: string;
  kontak?: string;
  noTelepon: string;
  email?: string;
  alamat: string;
  status: 'aktif' | 'nonaktif';
  createdAt?: unknown;
}

export interface GudangDoc {
  id: string;
  kode: string;
  nama: string;
  alamat?: string;
  penanggungJawab?: string;
  status: 'aktif' | 'nonaktif';
  createdAt?: unknown;
}

export interface StokDoc {
  id: string;
  produkId: string;
  produkNama: string;
  gudangId: string;
  gudangNama: string;
  jumlah: number;
  updatedAt?: unknown;
}

export interface PembelianDoc {
  id: string;
  nomorFaktur: string;
  supplierId: string;
  supplierNama: string;
  gudangId: string;
  tanggal: string;
  total: number;
  diskon: number;
  grandTotal: number;
  metodeBayar: 'tunai' | 'transfer' | 'tempo';
  status: 'dipesan' | 'diterima' | 'lunas' | 'batal';
  catatan?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface PembelianDetailDoc {
  id: string;
  pembelianId: string;
  produkId: string;
  produkNama: string;
  qty: number;
  hargaSatuan: number;
  subtotal: number;
  createdBy: string;
  createdAt?: unknown;
}

export interface PenjualanDoc {
  id: string;
  nomorStruk: string;
  tanggal: string;
  kasirId: string;
  kasirNama: string;
  anggotaId?: string;
  anggotaNama?: string;
  subtotal: number;
  diskon: number;
  pajak: number;
  grandTotal: number;
  bayar: number;
  kembalian: number;
  metodeBayar: 'tunai' | 'qris' | 'transfer' | 'simpanan';
  status: 'selesai' | 'batal';
  createdAt?: unknown;
}

export interface PenjualanDetailDoc {
  id: string;
  penjualanId: string;
  produkId: string;
  produkNama: string;
  barcode?: string;
  qty: number;
  hargaSatuan: number;
  diskonItem: number;
  subtotal: number;
  createdBy: string;
  createdAt?: unknown;
}

export interface PembayaranDoc {
  id: string;
  referensiTipe: 'penjualan' | 'pembelian' | 'angsuran' | 'simpanan';
  referensiId: string;
  nomorReferensi: string;
  jumlah: number;
  metode: 'tunai' | 'qris' | 'transfer' | 'simpanan' | 'tempo';
  tanggal: string;
  keterangan?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface SimpananDoc {
  id: string;
  nomorBukti: string;
  anggotaId: string;
  anggotaNama: string;
  userId?: string;
  jenis: 'pokok' | 'wajib' | 'sukarela';
  arah: 'setor' | 'tarik';
  jumlah: number;
  tanggal: string;
  keterangan?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface PinjamanDoc {
  id: string;
  nomorPinjaman: string;
  anggotaId: string;
  anggotaNama: string;
  userId?: string;
  jumlahPokok: number;
  bungaPersen: number;
  tenorBulan: number;
  angsuranBulanan: number;
  totalKewajiban: number;
  sisaPinjaman: number;
  keperluan: string;
  tanggalPengajuan: string;
  status: 'menunggu' | 'disetujui' | 'ditolak' | 'lunas';
  disetujuiOleh?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AngsuranDoc {
  id: string;
  pinjamanId: string;
  nomorPinjaman: string;
  anggotaId: string;
  userId?: string;
  angsuranKe: number;
  pokok: number;
  bunga: number;
  totalBayar: number;
  sisaSetelahBayar: number;
  tanggalBayar: string;
  metode: 'tunai' | 'transfer' | 'simpanan';
  createdBy: string;
  createdAt?: unknown;
}

export interface KasDoc {
  id: string;
  nomorBukti: string;
  akunTipe: 'kas' | 'bank';
  arah: 'masuk' | 'keluar';
  kategori: string;
  jumlah: number;
  tanggal: string;
  keterangan: string;
  referensiId?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface AkunAkuntansiDoc {
  id: string;
  kodeAkun: string;
  namaAkun: string;
  tipe: 'aset' | 'kewajiban' | 'modal' | 'pendapatan' | 'beban';
  saldoNormal: 'debit' | 'kredit';
  saldo: number;
  createdAt?: unknown;
}

export interface JurnalDoc {
  id: string;
  nomorJurnal: string;
  tanggal: string;
  keterangan: string;
  totalDebit: number;
  totalKredit: number;
  referensiTipe?: string;
  referensiId?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface JurnalDetailDoc {
  id: string;
  jurnalId: string;
  akunId: string;
  kodeAkun: string;
  namaAkun: string;
  debit: number;
  kredit: number;
  createdBy: string;
  createdAt?: unknown;
}

export interface StokMutasiDoc {
  id: string;
  produkId: string;
  produkNama: string;
  gudangId: string;
  gudangNama: string;
  tipe: 'masuk' | 'keluar' | 'mutasi' | 'opname';
  jumlah: number;
  stokSebelum: number;
  stokSesudah: number;
  referensi?: string;
  keterangan?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface PengaturanDoc {
  namaKoperasi: string;
  badanHukum?: string;
  alamat?: string;
  desa?: string;
  kecamatan?: string;
  kabupaten?: string;
  telepon?: string;
  email?: string;
  persenShuJasaUsaha: number;
  persenShuJasaModal: number;
  persenShuCadangan: number;
  pajakPpnPersen: number;
  footerStruk?: string;
  domainKustom?: string;
  seeded?: boolean;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface UndanganAkunDoc {
  id: string;
  email: string;
  displayName: string;
  roleId: RoleId;
  anggotaId?: string;
  catatan?: string;
  status: 'menunggu' | 'terdaftar' | 'nonaktif';
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ErdkkDokumenDoc {
  id: string;
  namaFile: string;
  sumber: 'file_explorer' | 'google_drive';
  driveFileId?: string;
  ukuranBytes: number;
  jumlahHalaman: number;
  jumlahTerdeteksi: number;
  jumlahDiimpor: number;
  poktan?: string;
  tahun?: string;
  catatan?: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface LogAktivitasDoc {
  id: string;
  userId: string;
  userNama: string;
  roleId: string;
  modul: string;
  aksi: string;
  detail: string;
  createdAt?: unknown;
}

export function formatRupiah(value: number | undefined | null): string {
  const num = Number.isFinite(Number(value)) ? Number(value) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatAngka(value: number | undefined | null): string {
  const num = Number.isFinite(Number(value)) ? Number(value) : 0;
  return new Intl.NumberFormat('id-ID').format(num);
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateCode(prefix: string): string {
  const now = new Date();
  const ymd = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${ymd}-${rand}`;
}

export function safeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || `id_${Date.now()}`;
}

export function emailToDocId(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 120);
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
