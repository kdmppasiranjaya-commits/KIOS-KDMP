import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type QueryConstraint,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_ROLES,
  ROLE_LIST,
  todayISO,
  type PengaturanDoc,
  type RoleId,
  type UserDoc,
} from '../types/kdmp';

export async function listCollection<T>(
  collectionName: string,
  constraints: QueryConstraint[] = [],
  maxDocs = 100,
): Promise<T[]> {
  try {
    const q = query(collection(db, collectionName), ...constraints, limit(maxDocs));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as T);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionName);
  }
}

export async function getDocument<T>(collectionName: string, id: string): Promise<T | null> {
  try {
    const snap = await getDoc(doc(db, collectionName, id));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Record<string, unknown>) } as T;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${collectionName}/${id}`);
  }
}

export async function getPengaturan(): Promise<PengaturanDoc | null> {
  return getDocument<PengaturanDoc>('pengaturan', 'config');
}

export async function logAktivitas(
  user: UserDoc | null,
  modul: string,
  aksi: string,
  detail: string,
): Promise<void> {
  if (!user) return;
  try {
    const ref = doc(collection(db, 'log_aktivitas'));
    await setDoc(ref, {
      userId: user.uid,
      userNama: (user.displayName || user.email || 'Pengguna').slice(0, 120),
      roleId: user.roleId,
      modul: modul.slice(0, 60),
      aksi: aksi.slice(0, 80),
      detail: detail.slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Gagal mencatat log aktivitas:', error);
  }
}

export function cleanOptionalStrings<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'string' && v.trim() === '') continue;
    out[k] = typeof v === 'string' ? v.trim() : v;
  }
  return out;
}

/**
 * Inisialisasi data awal KIOS KDMP secara eksplisit (hanya dijalankan atas klik pengguna).
 * Menggunakan batch terpisah dan flag `pengaturan/config.seeded` agar tidak duplikat.
 */
export async function seedInitialCooperativeData(adminUser: UserDoc): Promise<{ alreadySeeded: boolean }> {
  const [
    configSnap,
    roleSnap,
    katSnap,
    produkSnap,
    anggotaSnap,
    akunSnap,
    kasSnap,
    simpananSnap,
  ] = await Promise.all([
    getDoc(doc(db, 'pengaturan', 'config')),
    getDoc(doc(db, 'roles', 'super_admin')),
    getDoc(doc(db, 'kategori_produk', 'kat_sembako')),
    getDoc(doc(db, 'produk', 'prd_beras5')),
    getDoc(doc(db, 'anggota', 'ang_001')),
    getDoc(doc(db, 'akun_akuntansi', 'akun_101')),
    getDoc(doc(db, 'kas', 'kas_awal_1')),
    getDoc(doc(db, 'simpanan', 'smp_awal_1')),
  ]);

  const existingConfig = configSnap.exists() ? (configSnap.data() as PengaturanDoc) : null;
  const hasRoles = roleSnap.exists();
  const hasKat = katSnap.exists();
  const hasProduk = produkSnap.exists();
  const hasAnggota = anggotaSnap.exists();
  const hasAkun = akunSnap.exists();
  const hasKas = kasSnap.exists();
  const hasSimpanan = simpananSnap.exists();

  if (existingConfig?.seeded && hasRoles && hasKat && hasProduk && hasAnggota && hasAkun && hasKas && hasSimpanan) {
    return { alreadySeeded: true };
  }

  const today = todayISO();
  const uid = adminUser.uid;
  let currentStep = 'batch1_roles';

  try {
    // Batch 1: 9 Roles (idempotent)
    if (!hasRoles) {
      const batch1 = writeBatch(db);
      for (const role of ROLE_LIST) {
        batch1.set(doc(db, 'roles', role.id), {
          id: role.id,
          nama: role.nama,
          deskripsi: role.deskripsi,
          menus: role.menus,
          updatedAt: serverTimestamp(),
        });
      }
      await batch1.commit();
    }

    // Batch 2: Kategori + Gudang + Supplier (idempotent)
    currentStep = 'batch2_master';
    if (!hasKat) {
      const batch2 = writeBatch(db);
      const kategoris = [
        { id: 'kat_sembako', kode: 'KAT-SMB', nama: 'Sembako', deskripsi: 'Beras, minyak goreng, gula, tepung' },
        { id: 'kat_minuman', kode: 'KAT-MNM', nama: 'Minuman & Susu', deskripsi: 'Air mineral, teh, kopi, susu kemasan' },
        { id: 'kat_rt', kode: 'KAT-RT', nama: 'Kebutuhan Rumah Tangga', deskripsi: 'Sabun, deterjen, pembersih, gas' },
        { id: 'kat_pertanian', kode: 'KAT-PRT', nama: 'Sarana Pertanian', deskripsi: 'Pupuk, benih, pakan ternak' },
      ];
      for (const k of kategoris) {
        batch2.set(doc(db, 'kategori_produk', k.id), {
          kode: k.kode,
          nama: k.nama,
          deskripsi: k.deskripsi,
          createdAt: serverTimestamp(),
        });
      }

      batch2.set(doc(db, 'gudang', 'gdg_utama'), {
        kode: 'GDG-01',
        nama: 'Gudang Utama Desa',
        alamat: 'Kompleks Kantor Koperasi Pasiran Jaya',
        penanggungJawab: 'Pengurus Gudang',
        status: 'aktif',
        createdAt: serverTimestamp(),
      });
      batch2.set(doc(db, 'gudang', 'gdg_kios'), {
        kode: 'GDG-02',
        nama: 'Etalase KIOS Depan',
        alamat: 'Area Pelayanan Kasir KIOS KDMP',
        penanggungJawab: 'Petugas Kasir',
        status: 'aktif',
        createdAt: serverTimestamp(),
      });

      batch2.set(doc(db, 'supplier', 'sup_bulog'), {
        kode: 'SUP-001',
        nama: 'Distributor Sembako Nusantara',
        kontak: 'H. Bambang Pratama',
        noTelepon: '0813-7788-9900',
        email: 'order@sembakonusantara.example',
        alamat: 'Jl. Lintas Timur No. 45',
        status: 'aktif',
        createdAt: serverTimestamp(),
      });
      batch2.set(doc(db, 'supplier', 'sup_tani'), {
        kode: 'SUP-002',
        nama: 'CV Mitra Tani Sejahtera',
        kontak: 'Ibu Ratna Sari',
        noTelepon: '0852-1122-3344',
        alamat: 'Pasar Induk Agrobisnis Blok B',
        status: 'aktif',
        createdAt: serverTimestamp(),
      });
      await batch2.commit();
    }

    // Batch 3: 8 Produk Awal + Stok Awal (idempotent)
    currentStep = 'batch3_produk_stok';
    if (!hasProduk) {
      const batch3 = writeBatch(db);
      const produks = [
        { id: 'prd_beras5', kodeBarang: 'BRG-001', barcode: '8991001000011', nama: 'Beras Medium 5 kg', kategoriId: 'kat_sembako', kategoriNama: 'Sembako', satuan: 'Sak', hargaBeli: 62000, hargaJual: 69000, stokTotal: 45, stokMin: 10 },
        { id: 'prd_minyak1', kodeBarang: 'BRG-002', barcode: '8991001000028', nama: 'Minyak Goreng 1 L', kategoriId: 'kat_sembako', kategoriNama: 'Sembako', satuan: 'Botol', hargaBeli: 15500, hargaJual: 18000, stokTotal: 60, stokMin: 15 },
        { id: 'prd_gula1', kodeBarang: 'BRG-003', barcode: '8991001000035', nama: 'Gula Pasir 1 kg', kategoriId: 'kat_sembako', kategoriNama: 'Sembako', satuan: 'Bungkus', hargaBeli: 15000, hargaJual: 17500, stokTotal: 38, stokMin: 12 },
        { id: 'prd_telur1', kodeBarang: 'BRG-004', barcode: '8991001000042', nama: 'Telur Ayam Ras 1 kg', kategoriId: 'kat_sembako', kategoriNama: 'Sembako', satuan: 'Kg', hargaBeli: 25000, hargaJual: 28000, stokTotal: 18, stokMin: 10 },
        { id: 'prd_terigu1', kodeBarang: 'BRG-005', barcode: '8991001000059', nama: 'Tepung Terigu 1 kg', kategoriId: 'kat_sembako', kategoriNama: 'Sembako', satuan: 'Bungkus', hargaBeli: 10500, hargaJual: 12500, stokTotal: 25, stokMin: 8 },
        { id: 'prd_kopi', kodeBarang: 'BRG-006', barcode: '8991001000066', nama: 'Kopi Bubuk Kapal 165 g', kategoriId: 'kat_minuman', kategoriNama: 'Minuman & Susu', satuan: 'Bungkus', hargaBeli: 12000, hargaJual: 14500, stokTotal: 8, stokMin: 10 },
        { id: 'prd_sabun', kodeBarang: 'BRG-007', barcode: '8991001000073', nama: 'Deterjen Bubuk 800 g', kategoriId: 'kat_rt', kategoriNama: 'Kebutuhan Rumah Tangga', satuan: 'Bungkus', hargaBeli: 16500, hargaJual: 19500, stokTotal: 22, stokMin: 8 },
        { id: 'prd_pupuk', kodeBarang: 'BRG-008', barcode: '8991001000080', nama: 'Pupuk NPK Kemasan 5 kg', kategoriId: 'kat_pertanian', kategoriNama: 'Sarana Pertanian', satuan: 'Sak', hargaBeli: 72000, hargaJual: 82000, stokTotal: 6, stokMin: 8 },
      ];
      for (const p of produks) {
        const { id: produkDocId, ...produkData } = p;
        batch3.set(doc(db, 'produk', produkDocId), {
          ...produkData,
          status: 'aktif',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch3.set(doc(db, 'stok', `gdg_kios_${produkDocId}`), {
          produkId: produkDocId,
          produkNama: produkData.nama,
          gudangId: 'gdg_kios',
          gudangNama: 'Etalase KIOS Depan',
          jumlah: produkData.stokTotal,
          updatedAt: serverTimestamp(),
        });
      }
      await batch3.commit();
    }

    // Batch 4: Anggota Awal + Akun Akuntansi + Simpanan + Kas Awal + Flag Konfigurasi
    currentStep = 'batch4_anggota_keuangan';
    const batch4 = writeBatch(db);
    if (!hasAnggota) {
      const anggotas = [
        { id: 'ang_001', nomorAnggota: 'KDMP-2025-001', nik: '1805011204880001', namaLengkap: 'Ahmad Suryadi', jenisKelamin: 'L', alamat: 'Dusun I RT 02/RW 01, Pasiran Jaya', noTelepon: '081270001101', pekerjaan: 'Petani', tanggalGabung: '2025-01-10', status: 'aktif' },
        { id: 'ang_002', nomorAnggota: 'KDMP-2025-002', nik: '1805015506920002', namaLengkap: 'Siti Aminah', jenisKelamin: 'P', alamat: 'Dusun II RT 04/RW 02, Pasiran Jaya', noTelepon: '081270001102', pekerjaan: 'Pedagang', tanggalGabung: '2025-01-15', status: 'aktif' },
        { id: 'ang_003', nomorAnggota: 'KDMP-2025-003', nik: '1805010811850003', namaLengkap: 'Budi Santoso', jenisKelamin: 'L', alamat: 'Dusun III RT 01/RW 03, Pasiran Jaya', noTelepon: '081270001103', pekerjaan: 'Wirausaha', tanggalGabung: '2025-02-01', status: 'aktif' },
      ];
      for (const a of anggotas) {
        const { id: anggotaDocId, ...anggotaData } = a;
        batch4.set(doc(db, 'anggota', anggotaDocId), {
          ...anggotaData,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (!hasAkun) {
      const akuns = [
        { id: 'akun_101', kodeAkun: '1-101', namaAkun: 'Kas KIOS', tipe: 'aset', saldoNormal: 'debit', saldo: 12500000 },
        { id: 'akun_102', kodeAkun: '1-102', namaAkun: 'Bank Koperasi', tipe: 'aset', saldoNormal: 'debit', saldo: 45000000 },
        { id: 'akun_103', kodeAkun: '1-103', namaAkun: 'Piutang Pinjaman Anggota', tipe: 'aset', saldoNormal: 'debit', saldo: 10000000 },
        { id: 'akun_104', kodeAkun: '1-104', namaAkun: 'Persediaan Barang KIOS', tipe: 'aset', saldoNormal: 'debit', saldo: 8500000 },
        { id: 'akun_201', kodeAkun: '2-101', namaAkun: 'Simpanan Sukarela Anggota', tipe: 'kewajiban', saldoNormal: 'kredit', saldo: 3000000 },
        { id: 'akun_301', kodeAkun: '3-101', namaAkun: 'Simpanan Pokok & Wajib', tipe: 'modal', saldoNormal: 'kredit', saldo: 73000000 },
        { id: 'akun_401', kodeAkun: '4-101', namaAkun: 'Pendapatan Penjualan KIOS', tipe: 'pendapatan', saldoNormal: 'kredit', saldo: 0 },
        { id: 'akun_501', kodeAkun: '5-101', namaAkun: 'Beban Operasional Koperasi', tipe: 'beban', saldoNormal: 'debit', saldo: 0 },
      ];
      for (const ak of akuns) {
        const { id: akunDocId, ...akunData } = ak;
        batch4.set(doc(db, 'akun_akuntansi', akunDocId), {
          ...akunData,
          createdAt: serverTimestamp(),
        });
      }
    }

    if (!hasKas) {
      batch4.set(doc(db, 'kas', 'kas_awal_1'), {
        nomorBukti: 'KAS-AWAL-001',
        akunTipe: 'kas',
        arah: 'masuk',
        kategori: 'Modal Awal',
        jumlah: 12500000,
        tanggal: today,
        keterangan: 'Saldo kas operasional awal KIOS KDMP',
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
      batch4.set(doc(db, 'kas', 'kas_awal_2'), {
        nomorBukti: 'BNK-AWAL-001',
        akunTipe: 'bank',
        arah: 'masuk',
        kategori: 'Modal Awal',
        jumlah: 45000000,
        tanggal: today,
        keterangan: 'Saldo rekening bank awal Koperasi Desa Merah Putih',
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    }

    if (!hasSimpanan) {
      batch4.set(doc(db, 'simpanan', 'smp_awal_1'), {
        nomorBukti: 'SMP-2025-001',
        anggotaId: 'ang_001',
        anggotaNama: 'Ahmad Suryadi',
        jenis: 'pokok',
        arah: 'setor',
        jumlah: 250000,
        tanggal: today,
        keterangan: 'Simpanan pokok keanggotaan',
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
      batch4.set(doc(db, 'simpanan', 'smp_awal_2'), {
        nomorBukti: 'SMP-2025-002',
        anggotaId: 'ang_002',
        anggotaNama: 'Siti Aminah',
        jenis: 'wajib',
        arah: 'setor',
        jumlah: 100000,
        tanggal: today,
        keterangan: 'Simpanan wajib bulanan',
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
      batch4.set(doc(db, 'simpanan', 'smp_awal_3'), {
        nomorBukti: 'SMP-2025-003',
        anggotaId: 'ang_003',
        anggotaNama: 'Budi Santoso',
        jenis: 'sukarela',
        arah: 'setor',
        jumlah: 500000,
        tanggal: today,
        keterangan: 'Setoran simpanan sukarela',
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    }

    // Mark pengaturan/config seeded only AFTER all data batches pass
    batch4.set(doc(db, 'pengaturan', 'config'), {
      namaKoperasi: 'Koperasi Desa Merah Putih Pasiran Jaya',
      badanHukum: 'AHU-0001234.AH.01.29.TAHUN 2025',
      alamat: 'Jl. Raya Desa Pasiran Jaya No. 01',
      desa: 'Pasiran Jaya',
      kecamatan: 'Dente Teladas',
      kabupaten: 'Tulang Bawang',
      telepon: '0812-3456-7890',
      email: 'kdmppasiranjaya@gmail.com',
      persenShuJasaUsaha: 25,
      persenShuJasaModal: 20,
      persenShuCadangan: 25,
      pajakPpnPersen: 0,
      footerStruk: 'Terima kasih telah berbelanja di KIOS KDMP. Dari Anggota, Oleh Anggota, Untuk Anggota.',
      seeded: true,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
    await batch4.commit();

    await logAktivitas(adminUser, 'Pengaturan', 'Inisialisasi Data', 'Data awal koperasi, produk, akun, dan 9 peran berhasil diinisialisasi.');
    return { alreadySeeded: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `seed_initial_data:${currentStep}`);
  }
}

export async function getAllowedMenusForRole(roleId: RoleId) {
  try {
    const snap = await getDoc(doc(db, 'roles', roleId));
    if (snap.exists()) {
      const data = snap.data() as { menus?: string[] };
      if (Array.isArray(data.menus) && data.menus.length > 0) {
        return data.menus;
      }
    }
  } catch {
    // fallback to static defaults
  }
  return DEFAULT_ROLES[roleId].menus;
}

export { where };
