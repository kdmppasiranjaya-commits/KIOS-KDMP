/**
 * KIOS KDMP — Firestore Rules Security Test Specification
 * Memverifikasi skenario "Dirty Dozen" dari security_spec.md terhadap firestore.rules.
 * Jalankan dengan emulator Firestore (@firebase/rules-unit-testing) bila tersedia.
 */

export const DIRTY_DOZEN_CASES = [
  {
    id: 1,
    name: 'Privilege Escalation — User baru menulis roleId super_admin',
    collection: 'users/userA',
    expected: 'PERMISSION_DENIED',
    reason: 'Create non-admin diwajibkan roleId == anggota',
  },
  {
    id: 2,
    name: 'Email Spoofing — Admin email dengan email_verified false',
    collection: 'anggota/a1',
    expected: 'PERMISSION_DENIED',
    reason: 'isBootstrappedAdmin() mensyaratkan request.auth.token.email_verified == true',
  },
  {
    id: 3,
    name: 'Shadow Field Injection — Field isVerified pada produk',
    collection: 'produk/p1',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidProduk() menerapkan keys().hasOnly(...)',
  },
  {
    id: 4,
    name: 'ID Poisoning — Document ID ilegal atau >128 karakter',
    collection: 'produk/invalid..path',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId() menolak karakter di luar ^[a-zA-Z0-9_\\-]+$',
  },
  {
    id: 5,
    name: 'PII Cross-Member Read — Anggota A membaca anggota B',
    collection: 'anggota/memberB',
    expected: 'PERMISSION_DENIED',
    reason: 'allow get memeriksa isStaff() || resource.data.userId == request.auth.uid',
  },
  {
    id: 6,
    name: 'Query Trust Bypass — Anggota list simpanan tanpa filter userId',
    collection: 'simpanan',
    expected: 'PERMISSION_DENIED',
    reason: 'allow list memeriksa role pengurus atau resource.data.userId == request.auth.uid',
  },
  {
    id: 7,
    name: 'Temporal Tampering — Penjualan dengan createdAt palsu',
    collection: 'penjualan/pj1',
    expected: 'PERMISSION_DENIED',
    reason: 'allow create mensyaratkan incoming().createdAt == request.time',
  },
  {
    id: 8,
    name: 'Value Poisoning — hargaJual negatif pada produk',
    collection: 'produk/p2',
    expected: 'PERMISSION_DENIED',
    reason: 'isNonNegNumber(data.hargaJual) menolak angka < 0',
  },
  {
    id: 9,
    name: 'Unauthorized Loan Approval — Kasir menyetujui pinjaman',
    collection: 'pinjaman/ln1',
    expected: 'PERMISSION_DENIED',
    reason: 'Hanya ketua/pinjaman/super_admin boleh mengubah status pinjaman menunggu',
  },
  {
    id: 10,
    name: 'Terminal State Overwrite — Membuka kembali pinjaman lunas',
    collection: 'pinjaman/ln2',
    expected: 'PERMISSION_DENIED',
    reason: 'Non-admin hanya dapat memperbarui pinjaman pada status menunggu/disetujui',
  },
  {
    id: 11,
    name: 'Unbalanced Journal — totalDebit != totalKredit',
    collection: 'jurnal/j1',
    expected: 'PERMISSION_DENIED',
    reason: 'isValidJurnal() mewajibkan data.totalDebit == data.totalKredit',
  },
  {
    id: 12,
    name: 'Log Forgery — Log aktivitas dengan userId orang lain',
    collection: 'log_aktivitas/l1',
    expected: 'PERMISSION_DENIED',
    reason: 'allow create mewajibkan incoming().userId == request.auth.uid',
  },
];
