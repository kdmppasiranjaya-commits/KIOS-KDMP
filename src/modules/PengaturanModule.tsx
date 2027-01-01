import { useCallback, useEffect, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Copy, Database, Download, ExternalLink, Globe, Link2, Plus, Trash2, UserPlus } from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { cleanOptionalStrings, listCollection, logAktivitas, seedInitialCooperativeData } from '../lib/kdmpData';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import {
  DEFAULT_ROLES,
  emailToDocId,
  MENU_ITEMS,
  ROLE_LIST,
  type AnggotaDoc,
  type LogAktivitasDoc,
  type PengaturanDoc,
  type RoleId,
  type UndanganAkunDoc,
  type UserDoc,
} from '../types/kdmp';

function normalizeDomainUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed.replace(/\/+$/, '');
  }
  return `https://${trimmed.replace(/\/+$/, '')}`;
}

export function PengaturanModule({
  pengaturan,
  onConfigUpdated,
}: {
  pengaturan: PengaturanDoc | null;
  onConfigUpdated: () => Promise<void>;
}) {
  const { profile, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const isSuperAdmin = profile?.roleId === 'super_admin';

  const [tab, setTab] = useState<'profil' | 'users' | 'domain' | 'rbac' | 'log'>('profil');
  const [users, setUsers] = useState<UserDoc[]>([]);
  const [invitations, setInvitations] = useState<UndanganAkunDoc[]>([]);
  const [anggotaList, setAnggotaList] = useState<AnggotaDoc[]>([]);
  const [logs, setLogs] = useState<LogAktivitasDoc[]>([]);
  const [saving, setSaving] = useState(false);

  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<UndanganAkunDoc | null>(null);
  const [inviteForm, setInviteForm] = useState({
    displayName: '',
    email: '',
    roleId: 'kasir' as RoleId,
    anggotaId: '',
    catatan: '',
  });

  const [cfg, setCfg] = useState({
    namaKoperasi: pengaturan?.namaKoperasi || 'Koperasi Desa Merah Putih',
    badanHukum: pengaturan?.badanHukum || '',
    alamat: pengaturan?.alamat || '',
    desa: pengaturan?.desa || '',
    kecamatan: pengaturan?.kecamatan || '',
    kabupaten: pengaturan?.kabupaten || '',
    telepon: pengaturan?.telepon || '',
    email: pengaturan?.email || '',
    persenShuJasaUsaha: String(pengaturan?.persenShuJasaUsaha ?? 25),
    persenShuJasaModal: String(pengaturan?.persenShuJasaModal ?? 20),
    persenShuCadangan: String(pengaturan?.persenShuCadangan ?? 25),
    pajakPpnPersen: String(pengaturan?.pajakPpnPersen ?? 0),
    footerStruk: pengaturan?.footerStruk || '',
    domainKustom: pengaturan?.domainKustom || '',
  });

  useEffect(() => {
    if (pengaturan) {
      setCfg({
        namaKoperasi: pengaturan.namaKoperasi || '',
        badanHukum: pengaturan.badanHukum || '',
        alamat: pengaturan.alamat || '',
        desa: pengaturan.desa || '',
        kecamatan: pengaturan.kecamatan || '',
        kabupaten: pengaturan.kabupaten || '',
        telepon: pengaturan.telepon || '',
        email: pengaturan.email || '',
        persenShuJasaUsaha: String(pengaturan.persenShuJasaUsaha ?? 25),
        persenShuJasaModal: String(pengaturan.persenShuJasaModal ?? 20),
        persenShuCadangan: String(pengaturan.persenShuCadangan ?? 25),
        pajakPpnPersen: String(pengaturan.pajakPpnPersen ?? 0),
        footerStruk: pengaturan.footerStruk || '',
        domainKustom: pengaturan.domainKustom || '',
      });
    }
  }, [pengaturan]);

  const loadAdminData = useCallback(async () => {
    if (!isSuperAdmin) return;
    try {
      const [u, inv, ang, l] = await Promise.all([
        listCollection<UserDoc>('users', [], 100),
        listCollection<UndanganAkunDoc>('undangan_akun', [], 100).catch(() => [] as UndanganAkunDoc[]),
        listCollection<AnggotaDoc>('anggota', [], 150).catch(() => [] as AnggotaDoc[]),
        listCollection<LogAktivitasDoc>('log_aktivitas', [], 80),
      ]);
      setUsers(u);
      setInvitations(inv);
      setAnggotaList(ang);
      setLogs(l.reverse());
    } catch (err) {
      console.error(err);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !isSuperAdmin) return;
    setSaving(true);
    try {
      const payload = cleanOptionalStrings({
        namaKoperasi: cfg.namaKoperasi.trim(),
        badanHukum: cfg.badanHukum,
        alamat: cfg.alamat,
        desa: cfg.desa,
        kecamatan: cfg.kecamatan,
        kabupaten: cfg.kabupaten,
        telepon: cfg.telepon,
        email: cfg.email,
        persenShuJasaUsaha: Number(cfg.persenShuJasaUsaha || 0),
        persenShuJasaModal: Number(cfg.persenShuJasaModal || 0),
        persenShuCadangan: Number(cfg.persenShuCadangan || 0),
        pajakPpnPersen: Number(cfg.pajakPpnPersen || 0),
        footerStruk: cfg.footerStruk,
        domainKustom: cfg.domainKustom.trim(),
        seeded: pengaturan?.seeded ?? false,
        updatedBy: profile.uid,
      });
      await setDoc(doc(db, 'pengaturan', 'config'), {
        ...payload,
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.WRITE, 'pengaturan/config'));
      await logAktivitas(profile, 'Pengaturan', 'Perbarui Profil', cfg.namaKoperasi);
      await onConfigUpdated();
      showToast('Konfigurasi KIOS KDMP berhasil disimpan.', 'success');
    } catch (err) {
      console.error(err);
      showToast('Gagal menyimpan konfigurasi.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !isSuperAdmin) return;
    const cleanedDomain = cfg.domainKustom.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    if (cleanedDomain && !/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(cleanedDomain)) {
      showToast('Format domain tidak valid. Contoh: kios.kdmp-pasiranjaya.id', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = cleanOptionalStrings({
        namaKoperasi: (cfg.namaKoperasi || 'Koperasi Desa Merah Putih').trim(),
        badanHukum: cfg.badanHukum,
        alamat: cfg.alamat,
        desa: cfg.desa,
        kecamatan: cfg.kecamatan,
        kabupaten: cfg.kabupaten,
        telepon: cfg.telepon,
        email: cfg.email,
        persenShuJasaUsaha: Number(cfg.persenShuJasaUsaha || 25),
        persenShuJasaModal: Number(cfg.persenShuJasaModal || 20),
        persenShuCadangan: Number(cfg.persenShuCadangan || 25),
        pajakPpnPersen: Number(cfg.pajakPpnPersen || 0),
        footerStruk: cfg.footerStruk,
        domainKustom: cleanedDomain,
        seeded: pengaturan?.seeded ?? false,
        updatedBy: profile.uid,
      });
      await setDoc(doc(db, 'pengaturan', 'config'), {
        ...payload,
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.WRITE, 'pengaturan/config'));
      setCfg((prev) => ({ ...prev, domainKustom: cleanedDomain }));
      await logAktivitas(profile, 'Pengaturan', 'Perbarui Domain', cleanedDomain || 'Domain dikosongkan');
      await onConfigUpdated();
      showToast(cleanedDomain ? `Domain kustom ${cleanedDomain} disimpan.` : 'Domain kustom dihapus.', 'success');
    } catch (err) {
      console.error(err);
      showToast('Gagal menyimpan domain kustom.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !isSuperAdmin) return;
    const normalizedEmail = inviteForm.email.trim().toLowerCase();
    const displayName = inviteForm.displayName.trim();
    if (!normalizedEmail || !normalizedEmail.includes('@') || normalizedEmail.length > 120) {
      showToast('Masukkan alamat email Google yang valid (maks. 120 karakter).', 'error');
      return;
    }
    if (!displayName) {
      showToast('Nama lengkap wajib diisi.', 'error');
      return;
    }
    if (users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      showToast('Email tersebut sudah terdaftar. Ubah perannya di tabel Akun Terdaftar.', 'info');
      return;
    }
    const emailKey = emailToDocId(normalizedEmail);
    if (invitations.some((inv) => inv.id === emailKey || inv.email.toLowerCase() === normalizedEmail)) {
      showToast('Email tersebut sudah ada di daftar pra-registrasi. Hapus terlebih dahulu jika ingin membuat ulang.', 'info');
      return;
    }
    setSaving(true);
    try {
      const payload = cleanOptionalStrings({
        email: normalizedEmail,
        displayName: displayName.slice(0, 120),
        roleId: inviteForm.roleId,
        anggotaId: inviteForm.anggotaId,
        catatan: inviteForm.catatan.trim().slice(0, 200),
        status: 'menunggu' as const,
        createdBy: profile.uid,
      });
      await setDoc(doc(db, 'undangan_akun', emailKey), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.WRITE, `undangan_akun/${emailKey}`));
      await logAktivitas(
        profile,
        'Pengaturan',
        'Buat Akun Pra-Registrasi',
        `${normalizedEmail} (${DEFAULT_ROLES[inviteForm.roleId].nama})`,
      );
      showToast(`Akun ${displayName} berhasil disiapkan sebagai ${DEFAULT_ROLES[inviteForm.roleId].nama}.`, 'success');
      setInviteForm({ displayName: '', email: '', roleId: 'kasir', anggotaId: '', catatan: '' });
      setInviteModalOpen(false);
      await loadAdminData();
    } catch (err) {
      console.error(err);
      showToast('Gagal membuat pra-registrasi akun.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleInviteStatus = async (inv: UndanganAkunDoc) => {
    if (!profile || !isSuperAdmin || inv.status === 'terdaftar') return;
    const nextStatus = inv.status === 'menunggu' ? 'nonaktif' : 'menunggu';
    try {
      await updateDoc(doc(db, 'undangan_akun', inv.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `undangan_akun/${inv.id}`));
      await logAktivitas(profile, 'Pengaturan', 'Ubah Status Undangan', `${inv.email} -> ${nextStatus}`);
      showToast(`Status akun ${inv.displayName} diubah menjadi ${nextStatus}.`, 'success');
      await loadAdminData();
    } catch (err) {
      console.error(err);
      showToast('Gagal memperbarui status undangan.', 'error');
    }
  };

  const handleDeleteInvite = async () => {
    if (!profile || !isSuperAdmin || !deleteTarget) return;
    setSaving(true);
    try {
      await deleteDoc(doc(db, 'undangan_akun', deleteTarget.id)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, `undangan_akun/${deleteTarget.id}`),
      );
      await logAktivitas(profile, 'Pengaturan', 'Hapus Undangan Akun', deleteTarget.email);
      showToast(`Pra-registrasi ${deleteTarget.email} dihapus.`, 'success');
      setDeleteTarget(null);
      await loadAdminData();
    } catch (err) {
      console.error(err);
      showToast('Gagal menghapus pra-registrasi akun.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} disalin ke papan klip.`, 'success');
    } catch {
      showToast(`Tidak dapat menyalin otomatis. Salin manual: ${text}`, 'info');
    }
  };

  const handleChangeUserRole = async (target: UserDoc, newRole: RoleId) => {
    if (!profile || !isSuperAdmin) return;
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        roleId: newRole,
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`));
      await logAktivitas(profile, 'Pengaturan', 'Ubah Hak Akses', `${target.email} -> ${DEFAULT_ROLES[newRole].nama}`);
      showToast(`Peran ${target.displayName} diubah menjadi ${DEFAULT_ROLES[newRole].nama}.`, 'success');
      await loadAdminData();
      if (target.uid === profile.uid) await refreshProfile();
    } catch (err) {
      console.error(err);
      showToast('Gagal memperbarui peran pengguna.', 'error');
    }
  };

  const handleBackupJSON = async () => {
    if (!isSuperAdmin) return;
    try {
      const cols = ['anggota', 'kategori_produk', 'produk', 'supplier', 'gudang', 'stok', 'pembelian', 'penjualan', 'simpanan', 'pinjaman', 'angsuran', 'kas', 'akun_akuntansi', 'jurnal'];
      const dump: Record<string, unknown> = { exportedAt: new Date().toISOString(), pengaturan };
      for (const c of cols) {
        dump[c] = await listCollection(c, [], 200);
      }
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup-kios-kdmp-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      await logAktivitas(profile, 'Pengaturan', 'Backup Data', 'Ekspor cadangan JSON berhasil');
      showToast('Backup JSON berhasil diunduh.', 'success');
    } catch (err) {
      console.error(err);
      showToast('Gagal membuat backup JSON.', 'error');
    }
  };

  const handleSeed = async () => {
    if (!profile || !isSuperAdmin) return;
    setSaving(true);
    try {
      const res = await seedInitialCooperativeData(profile);
      showToast(res.alreadySeeded ? 'Data awal sudah ada sebelumnya.' : 'Data awal berhasil diinisialisasi.', res.alreadySeeded ? 'info' : 'success');
      await onConfigUpdated();
      await loadAdminData();
    } catch (err) {
      console.error(err);
      showToast('Gagal menginisialisasi data.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const activeOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const inviteBaseUrl = normalizeDomainUrl(cfg.domainKustom) || activeOrigin;
  const firebaseHostingUrl = `https://${firebaseConfig.projectId}.web.app`;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">11. Pengaturan Sistem</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Profil koperasi, pembuat akun &amp; peran, domain publikasi, pembagian SHU, backup JSON, dan log aktivitas.
          </p>
        </div>
        {isSuperAdmin && (
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleSeed()}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              Inisialisasi Data
            </button>
            <button
              type="button"
              onClick={() => void handleBackupJSON()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Backup JSON
            </button>
          </div>
        )}
      </div>

      <div className="inline-flex flex-wrap p-1 bg-slate-100 rounded-lg">
        {(
          [
            ['profil', 'Profil & SHU'],
            ['users', `Akun & Pengguna (${users.length + invitations.length})`],
            ['domain', 'Domain & Publikasi'],
            ['rbac', 'Matriks Hak Akses (9 Peran)'],
            ['log', `Log Aktivitas (${logs.length})`],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
              tab === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {tab === 'profil' && (
        <form onSubmit={(e) => void handleSaveConfig(e)} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 max-w-3xl">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Koperasi *</label>
              <input required disabled={!isSuperAdmin} value={cfg.namaKoperasi} onChange={(e) => setCfg({ ...cfg, namaKoperasi: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Badan Hukum</label>
              <input disabled={!isSuperAdmin} value={cfg.badanHukum} onChange={(e) => setCfg({ ...cfg, badanHukum: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Telepon</label>
              <input disabled={!isSuperAdmin} value={cfg.telepon} onChange={(e) => setCfg({ ...cfg, telepon: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat Lengkap</label>
              <input disabled={!isSuperAdmin} value={cfg.alamat} onChange={(e) => setCfg({ ...cfg, alamat: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">SHU Jasa Usaha (%)</label>
              <input type="number" disabled={!isSuperAdmin} value={cfg.persenShuJasaUsaha} onChange={(e) => setCfg({ ...cfg, persenShuJasaUsaha: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">SHU Jasa Modal (%)</label>
              <input type="number" disabled={!isSuperAdmin} value={cfg.persenShuJasaModal} onChange={(e) => setCfg({ ...cfg, persenShuJasaModal: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">SHU Dana Cadangan (%)</label>
              <input type="number" disabled={!isSuperAdmin} value={cfg.persenShuCadangan} onChange={(e) => setCfg({ ...cfg, persenShuCadangan: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">PPN POS (%)</label>
              <input type="number" disabled={!isSuperAdmin} value={cfg.pajakPpnPersen} onChange={(e) => setCfg({ ...cfg, pajakPpnPersen: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Catatan Kaki Struk POS</label>
              <input disabled={!isSuperAdmin} value={cfg.footerStruk} onChange={(e) => setCfg({ ...cfg, footerStruk: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
            </div>
          </div>
          {isSuperAdmin && (
            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button type="submit" disabled={saving} className="px-5 py-2 bg-red-700 hover:bg-red-800 text-white text-sm font-semibold rounded-lg cursor-pointer">
                {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
            </div>
          )}
        </form>
      )}

      {tab === 'users' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-5">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900">Pembuat Akun &amp; Pra-Registrasi Peran</h2>
              <p className="text-xs text-slate-600 mt-1">
                Daftarkan email Google pengurus, kasir, gudang, atau anggota terlebih dahulu. Saat pemilik email login pertama kali, peran hak akses langsung aktif otomatis.
              </p>
            </div>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setInviteModalOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-lg cursor-pointer shrink-0 whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Buat Akun Baru
              </button>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50/60">
              <h3 className="text-xs font-bold text-slate-900">Daftar Akun Pra-Registrasi ({invitations.length})</h3>
              <span className="text-[11px] font-mono text-slate-500">
                Tautan undangan: {inviteBaseUrl}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/40 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 px-5">Nama &amp; Catatan</th>
                    <th className="py-3 px-4">Email Google</th>
                    <th className="py-3 px-4">Peran Ditetapkan</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[13px]">
                  {invitations.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-xs text-slate-500">
                        Belum ada akun pra-registrasi. Klik &ldquo;Buat Akun Baru&rdquo; untuk menyiapkan akun petugas atau anggota.
                      </td>
                    </tr>
                  ) : (
                    invitations.map((inv) => {
                      const roleName = DEFAULT_ROLES[inv.roleId]?.nama || inv.roleId;
                      const statusLabel =
                        inv.status === 'terdaftar'
                          ? 'Sudah Terdaftar'
                          : inv.status === 'nonaktif'
                            ? 'Nonaktif'
                            : 'Menunggu Login';
                      const statusColor =
                        inv.status === 'terdaftar'
                          ? 'text-emerald-700'
                          : inv.status === 'nonaktif'
                            ? 'text-slate-400'
                            : 'text-amber-700';
                      const linkedAnggota = inv.anggotaId ? anggotaList.find((a) => a.id === inv.anggotaId) : null;
                      return (
                        <tr key={inv.id}>
                          <td className="py-3 px-5">
                            <div className="font-semibold text-slate-900">{inv.displayName}</div>
                            {(linkedAnggota || inv.catatan) && (
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {linkedAnggota ? `Anggota: ${linkedAnggota.nomorAnggota}` : ''}
                                {linkedAnggota && inv.catatan ? ' · ' : ''}
                                {inv.catatan || ''}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-700">{inv.email}</td>
                          <td className="py-3 px-4 text-xs font-medium text-slate-800">{roleName}</td>
                          <td className={`py-3 px-4 text-xs font-semibold ${statusColor}`}>{statusLabel}</td>
                          <td className="py-3 px-5">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void copyText(
                                    `${inviteBaseUrl}\nAkun KIOS KDMP Anda telah disiapkan.\nEmail: ${inv.email}\nPeran: ${roleName}\nSilakan masuk menggunakan Google.`,
                                    'Pesan undangan',
                                  )
                                }
                                title="Salin tautan & pesan undangan"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
                              >
                                <Copy className="w-3 h-3" />
                                Salin
                              </button>
                              {isSuperAdmin && inv.status !== 'terdaftar' && (
                                <button
                                  type="button"
                                  onClick={() => void handleToggleInviteStatus(inv)}
                                  className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
                                >
                                  {inv.status === 'menunggu' ? 'Nonaktifkan' : 'Aktifkan'}
                                </button>
                              )}
                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(inv)}
                                  title="Hapus undangan"
                                  className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/60">
              <h3 className="text-xs font-bold text-slate-900">Akun Terdaftar Aktif ({users.length})</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/40 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 px-5">Nama Pengguna</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">UID</th>
                    <th className="py-3 px-5">Peran Hak Akses</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[13px]">
                  {users.map((u) => (
                    <tr key={u.uid}>
                      <td className="py-3 px-5 font-semibold text-slate-900">{u.displayName}</td>
                      <td className="py-3 px-4 text-xs text-slate-600 font-mono">{u.email}</td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500">{u.uid.slice(0, 12)}...</td>
                      <td className="py-3 px-5">
                        <select
                          value={u.roleId}
                          disabled={!isSuperAdmin || u.uid === profile?.uid}
                          onChange={(e) => void handleChangeUserRole(u, e.target.value as RoleId)}
                          className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md disabled:bg-slate-50"
                        >
                          {ROLE_LIST.map((r) => (
                            <option key={r.id} value={r.id}>{r.nama}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 leading-relaxed">
            <span className="font-semibold text-slate-900">Catatan Metode Login:</span>{' '}
            Saat ini sistem menggunakan Login Google terverifikasi sehingga aman tanpa perlu menyimpan kata sandi di database. Jika ingin menambahkan login manual menggunakan Email &amp; Kata Sandi, aktifkan penyedia <span className="font-mono text-slate-800">Email/Password</span> di Firebase Console &rarr; Authentication &rarr; Sign-in method.
          </div>
        </div>
      )}

      {tab === 'domain' && (
        <div className="space-y-5 max-w-4xl">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <Globe className="w-3.5 h-3.5 text-slate-400" />
                Alamat Aplikasi Aktif Saat Ini
              </div>
              <div className="font-mono text-xs text-slate-900 break-all bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                {activeOrigin}
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-slate-500">Dipakai otomatis saat ini</span>
                <button
                  type="button"
                  onClick={() => void copyText(activeOrigin, 'Alamat aplikasi')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-800 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  Salin URL
                </button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <Link2 className="w-3.5 h-3.5 text-slate-400" />
                Domain Autentikasi Firebase
              </div>
              <div className="font-mono text-xs text-slate-900 break-all bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                {firebaseConfig.authDomain}
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-slate-500 font-mono">Project: {firebaseConfig.projectId}</span>
                <button
                  type="button"
                  onClick={() => void copyText(firebaseConfig.authDomain, 'Domain autentikasi')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-800 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  Salin
                </button>
              </div>
            </div>
          </div>

          <form onSubmit={(e) => void handleSaveDomain(e)} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Domain Kustom Koperasi</h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Simpan domain resmi koperasi Anda agar otomatis digunakan pada tautan undangan akun baru.
              </p>
            </div>
            <div className="grid sm:grid-cols-[1fr_auto] gap-3 items-end">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Domain Kustom (tanpa https://)
                </label>
                <input
                  type="text"
                  disabled={!isSuperAdmin}
                  placeholder="contoh: kios.kdmp-pasiranjaya.id"
                  value={cfg.domainKustom}
                  onChange={(e) => setCfg({ ...cfg, domainKustom: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50"
                />
              </div>
              {isSuperAdmin && (
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-red-700 hover:bg-red-800 text-white text-sm font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Domain'}
                </button>
              )}
            </div>
            <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-xs">
              <div>
                <div className="text-slate-500">Domain Bawaan Firebase Hosting</div>
                <div className="font-mono text-slate-900 mt-0.5 flex items-center gap-2">
                  <span>{firebaseHostingUrl}</span>
                  <button
                    type="button"
                    onClick={() => void copyText(firebaseHostingUrl, 'URL Firebase Hosting')}
                    className="text-red-700 hover:text-red-800 cursor-pointer"
                    aria-label="Salin URL Firebase Hosting"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <div>
                <div className="text-slate-500">Tautan Undangan Aktif</div>
                <div className="font-mono text-slate-900 mt-0.5 flex items-center gap-2 break-all">
                  <span>{inviteBaseUrl}</span>
                  <button
                    type="button"
                    onClick={() => void copyText(inviteBaseUrl, 'Tautan undangan')}
                    className="text-red-700 hover:text-red-800 cursor-pointer shrink-0"
                    aria-label="Salin tautan undangan"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Panduan Menghubungkan Domain Sendiri di Firebase</h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Ikuti 4 langkah berikut di Firebase Console untuk mengaktifkan domain resmi koperasi dengan SSL gratis.
                </p>
              </div>
              <a
                href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/hosting`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg shrink-0 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Firebase Console
              </a>
            </div>
            <ol className="space-y-3 text-xs text-slate-700">
              <li className="flex gap-3">
                <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-800 font-mono text-[11px] font-bold flex items-center justify-center shrink-0">1</span>
                <span>
                  Buka <strong>Firebase Console</strong> pada proyek <span className="font-mono text-slate-900">{firebaseConfig.projectId}</span>, lalu pilih menu <strong>Hosting &rarr; Add custom domain</strong>.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-800 font-mono text-[11px] font-bold flex items-center justify-center shrink-0">2</span>
                <span>
                  Masukkan domain koperasi Anda (contoh: <span className="font-mono text-slate-900">{cfg.domainKustom || 'kios.namadesa.id'}</span>), lalu salin DNS record (<strong>A</strong> dan <strong>TXT</strong>) ke pengelola domain (Cloudflare / Niagahoster / DomaiNesia).
                </span>
              </li>
              <li className="flex gap-3">
                <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-800 font-mono text-[11px] font-bold flex items-center justify-center shrink-0">3</span>
                <span>
                  Buka menu <strong>Authentication &rarr; Settings &rarr; Authorized domains</strong>, lalu tambahkan domain kustom tersebut agar login Google di domain baru dapat berjalan tanpa error.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-800 font-mono text-[11px] font-bold flex items-center justify-center shrink-0">4</span>
                <span>
                  Klik tombol <strong>Publish</strong> pada panel aplikasi untuk menerbitkan aplikasi ke alamat publik yang siap dibagikan kepada pengurus dan anggota.
                </span>
              </li>
            </ol>
          </div>
        </div>
      )}

      {tab === 'rbac' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-5">Peran</th>
                  <th className="py-3 px-4">Hak Akses & Deskripsi</th>
                  <th className="py-3 px-5">Modul Terbuka</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {ROLE_LIST.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 px-5 font-semibold text-slate-900 whitespace-nowrap">{r.nama}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{r.deskripsi}</td>
                    <td className="py-3 px-5 text-xs text-slate-700 leading-relaxed">
                      {r.menus.map((m) => MENU_ITEMS.find((i) => i.id === m)?.shortLabel || m).join(' · ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'log' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-5">Pengguna</th>
                  <th className="py-3 px-4">Modul</th>
                  <th className="py-3 px-4">Aksi</th>
                  <th className="py-3 px-5">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {logs.length === 0 ? (
                  <tr><td colSpan={4} className="py-10 text-center text-xs text-slate-500">Belum ada log aktivitas tercatat.</td></tr>
                ) : (
                  logs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2.5 px-5">
                        <div className="font-medium text-slate-900">{l.userNama}</div>
                        <div className="text-[11px] text-slate-500 capitalize">{l.roleId.replace('_', ' ')}</div>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-700">{l.modul}</td>
                      <td className="py-2.5 px-4 text-xs font-semibold text-slate-900">{l.aksi}</td>
                      <td className="py-2.5 px-5 text-xs text-slate-600">{l.detail}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <Modal
        open={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        title="Buat Akun Baru (Pra-Registrasi)"
        subtitle="Tetapkan email Google dan peran RBAC sebelum pengguna pertama kali masuk."
        size="md"
      >
        <form onSubmit={(e) => void handleCreateInvite(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap *</label>
            <input
              required
              maxLength={120}
              placeholder="Contoh: Siti Rahmawati"
              value={inviteForm.displayName}
              onChange={(e) => setInviteForm({ ...inviteForm, displayName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Email Google *</label>
            <input
              required
              type="email"
              maxLength={120}
              placeholder="contoh: kasir.kdmp@gmail.com"
              value={inviteForm.email}
              onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Peran Hak Akses *</label>
            <select
              value={inviteForm.roleId}
              onChange={(e) => setInviteForm({ ...inviteForm, roleId: e.target.value as RoleId })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            >
              {ROLE_LIST.map((r) => (
                <option key={r.id} value={r.id}>{r.nama}</option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 mt-1">
              {DEFAULT_ROLES[inviteForm.roleId].deskripsi}
            </p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tautkan Data Anggota (Opsional)</label>
            <select
              value={inviteForm.anggotaId}
              onChange={(e) => setInviteForm({ ...inviteForm, anggotaId: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="">-- Tidak ditautkan --</option>
              {anggotaList.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nomorAnggota} · {a.namaLengkap}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Catatan (Opsional)</label>
            <input
              maxLength={200}
              placeholder="Contoh: Shift pagi KIOS Pasar Desa"
              value={inviteForm.catatan}
              onChange={(e) => setInviteForm({ ...inviteForm, catatan: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setInviteModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {saving ? 'Menyimpan...' : 'Simpan Akun'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Hapus Pra-Registrasi Akun?"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Undangan akun untuk <strong className="text-slate-900">{deleteTarget?.displayName}</strong> (<span className="font-mono text-xs">{deleteTarget?.email}</span>) akan dihapus permanen.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleDeleteInvite()}
              className="px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
            >
              {saving ? 'Menghapus...' : 'Hapus'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
