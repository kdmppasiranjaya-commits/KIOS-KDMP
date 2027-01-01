# Spesifikasi Keamanan Firestore — KIOS KDMP

Dokumen ini mendefinisikan invarian data, daftar muatan uji (*Dirty Dozen*), dan cakupan RBAC 9 peran untuk seluruh 23 koleksi Firestore KIOS KDMP sebelum aturan produksi diterapkan.

## 1. Invarian Data Utama

1. **Identitas & Anti-Spoofing**: Semua operasi tulis mewajibkan `request.auth != null && request.auth.token.email_verified == true`. Super Admin bawaan (`kdmppasiranjaya@gmail.com`) hanya valid jika `email_verified == true`.
2. **Anti-Eskalasi Hak Akses**: Pengguna biasa tidak dapat menetapkan `roleId` selain `'anggota'` saat membuat profil `/users/{uid}` dan tidak dapat mengubah `roleId` atau `status` pada profil sendiri.
3. **Isolasi PII (`users`, `anggota`)**: Data pribadi (email, telepon, NIK, alamat) hanya dapat dibaca oleh pemilik (`uid == request.auth.uid` / `userId == request.auth.uid`) atau pengurus berwenang.
4. **Integritas Temporal**: Semua field `createdAt` saat `create` dan `updatedAt` saat `update` wajib menggunakan server timestamp (`request.time`), dan `createdAt` bersifat *immutable*.
5. **Integritas Transaksi & Akuntansi**:
   - `penjualan`: hanya `super_admin` atau `kasir`.
   - `pembelian` & `supplier`: hanya `super_admin`, `pembelian`, atau `ketua` (monitoring).
   - `gudang`, `stok`, `stok_mutasi`: hanya `super_admin`, `gudang`, `pembelian`, atau `kasir` (pengurangan stok saat transaksi POS).
   - `kas`, `akun_akuntansi`, `jurnal`, `jurnal_detail`, `simpanan`: hanya `super_admin`, `bendahara`, atau `sekretaris` (khusus simpanan anggota / read).
   - `pinjaman`: anggota boleh membaca milik sendiri; pengajuan & pengelolaan oleh `super_admin`, `pinjaman`, `bendahara`, dan persetujuan oleh `ketua`/`super_admin`. Status terminal `lunas` dan `ditolak` dikunci (kecuali koreksi `super_admin`).
6. **Validasi Skema Ketat & Anti-Shadow Field**: Setiap `create` wajib lolos `keys().hasAll(...) && keys().hasOnly(...)`, setiap `update` wajib lolos `isValid[Entity](incoming())` dan `affectedKeys().hasOnly(...)`, serta setiap string wajib dibatasi `.size()`.

## 2. The "Dirty Dozen" Payloads

1. **Privilege Escalation (Self Role Assignment)**: User baru mencoba menulis `users/{uid}` dengan `roleId: "super_admin"`. -> **PERMISSION_DENIED**
2. **Email Spoofing Admin**: Token dengan email `kdmppasiranjaya@gmail.com` tetapi `email_verified: false` mencoba membaca `anggota`. -> **PERMISSION_DENIED**
3. **Shadow Field Injection**: Penambahan field liar `isVerified: true` saat membuat `produk`. -> **PERMISSION_DENIED**
4. **ID Poisoning**: Dokumen ID `produk` sepanjang 300 karakter dengan karakter ilegal (`../../admin`). -> **PERMISSION_DENIED**
5. **PII Leak Cross-Member Read**: Pengguna `anggota` A mencoba `get` atau `list` dokumen `anggota` milik B. -> **PERMISSION_DENIED**
6. **Query Trust Bypass**: Pengguna `anggota` menjalankan `list` koleksi `simpanan` tanpa filter `userId == request.auth.uid`. -> **PERMISSION_DENIED**
7. **Temporal Tampering**: Kasir mengirim `createdAt: "2020-01-01"` palsu pada `penjualan` bukan `serverTimestamp()`. -> **PERMISSION_DENIED**
8. **Negative Price / Value Poisoning**: Mengirim `hargaJual: -50000` atau `jumlah: -100` pada `produk` / `simpanan`. -> **PERMISSION_DENIED**
9. **Unauthorized Loan Approval**: Kasir mencoba mengubah `status` dokumen `pinjaman` menjadi `"disetujui"`. -> **PERMISSION_DENIED**
10. **Terminal State Overwrite**: Petugas pinjaman mencoba membuka kembali pinjaman dengan `status: "lunas"` menjadi `"disetujui"`. -> **PERMISSION_DENIED**
11. **Unbalanced Journal Injection**: Mengirim `jurnal` dengan `totalDebit != totalKredit`. -> **PERMISSION_DENIED**
12. **Client-Side Log Forgery**: Pengguna mencoba membuat `log_aktivitas` dengan `userId` milik orang lain. -> **PERMISSION_DENIED**
