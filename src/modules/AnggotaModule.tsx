import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { CreditCard, FileText, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { cleanOptionalStrings, listCollection, logAktivitas, where } from '../lib/kdmpData';
import { formatFileSize } from '../lib/erdkkPdf';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import { MemberCardPreview } from '../components/PrintViews';
import { ErdkkUploadModal } from './ErdkkUploadModal';
import { todayISO, type AnggotaDoc, type ErdkkDokumenDoc, type PengaturanDoc } from '../types/kdmp';

export function AnggotaModule({ pengaturan }: { pengaturan: PengaturanDoc | null }) {
  const { profile, hasAnyRole } = useAuth();
  const { showToast } = useToast();

  const canManage = hasAnyRole(['super_admin', 'sekretaris', 'ketua']);
  const isAnggotaOnly = profile?.roleId === 'anggota';

  const [tab, setTab] = useState<'anggota' | 'erdkk'>('anggota');
  const [rows, setRows] = useState<AnggotaDoc[]>([]);
  const [erdkkDocs, setErdkkDocs] = useState<ErdkkDokumenDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'semua' | 'aktif' | 'nonaktif' | 'keluar'>('semua');

  const [modalOpen, setModalOpen] = useState(false);
  const [erdkkModalOpen, setErdkkModalOpen] = useState(false);
  const [editing, setEditing] = useState<AnggotaDoc | null>(null);
  const [cardTarget, setCardTarget] = useState<AnggotaDoc | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    nomorAnggota: '',
    nik: '',
    namaLengkap: '',
    tempatLahir: '',
    tanggalLahir: '',
    jenisKelamin: 'L' as 'L' | 'P',
    alamat: '',
    noTelepon: '',
    email: '',
    pekerjaan: '',
    tanggalGabung: todayISO(),
    status: 'aktif' as 'aktif' | 'nonaktif' | 'keluar',
    userId: '',
  });

  const loadData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const data = isAnggotaOnly
        ? await listCollection<AnggotaDoc>('anggota', [where('userId', '==', profile.uid)], 10)
        : await listCollection<AnggotaDoc>('anggota', [], 500);
      data.sort((a, b) => a.nomorAnggota.localeCompare(b.nomorAnggota));
      setRows(data);

      if (canManage) {
        const docs = await listCollection<ErdkkDokumenDoc>('erdkk_dokumen', [], 50).catch(() => [] as ErdkkDokumenDoc[]);
        setErdkkDocs(docs.reverse());
      }
    } catch (err) {
      console.error(err);
      showToast('Gagal memuat data anggota.', 'error');
    } finally {
      setLoading(false);
    }
  }, [canManage, isAnggotaOnly, profile, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditing(null);
    const seq = String(rows.length + 1).padStart(3, '0');
    setForm({
      nomorAnggota: `KDMP-${new Date().getFullYear()}-${seq}`,
      nik: '',
      namaLengkap: '',
      tempatLahir: '',
      tanggalLahir: '',
      jenisKelamin: 'L',
      alamat: '',
      noTelepon: '',
      email: '',
      pekerjaan: '',
      tanggalGabung: todayISO(),
      status: 'aktif',
      userId: '',
    });
    setModalOpen(true);
  };

  const openEdit = (item: AnggotaDoc) => {
    setEditing(item);
    setForm({
      nomorAnggota: item.nomorAnggota,
      nik: item.nik,
      namaLengkap: item.namaLengkap,
      tempatLahir: item.tempatLahir || '',
      tanggalLahir: item.tanggalLahir || '',
      jenisKelamin: item.jenisKelamin,
      alamat: item.alamat,
      noTelepon: item.noTelepon,
      email: item.email || '',
      pekerjaan: item.pekerjaan || '',
      tanggalGabung: item.tanggalGabung,
      status: item.status,
      userId: item.userId || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[A-Z0-9\-/]+$/.test(form.nomorAnggota.trim())) {
      showToast('Nomor anggota hanya boleh huruf besar, angka, "-", atau "/".', 'error');
      return;
    }
    if (!/^[0-9]{16}$/.test(form.nik.trim())) {
      showToast('NIK wajib tepat 16 digit angka.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = cleanOptionalStrings({
        nomorAnggota: form.nomorAnggota.trim().toUpperCase(),
        nik: form.nik.trim(),
        namaLengkap: form.namaLengkap.trim(),
        tempatLahir: form.tempatLahir,
        tanggalLahir: form.tanggalLahir,
        jenisKelamin: form.jenisKelamin,
        alamat: form.alamat.trim(),
        noTelepon: form.noTelepon.trim(),
        email: form.email,
        pekerjaan: form.pekerjaan,
        tanggalGabung: form.tanggalGabung,
        status: form.status,
        userId: form.userId,
      });

      if (editing) {
        await updateDoc(doc(db, 'anggota', editing.id), {
          ...payload,
          updatedAt: serverTimestamp(),
        }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `anggota/${editing.id}`));
        await logAktivitas(profile, 'Anggota', 'Perbarui Anggota', `${form.nomorAnggota} - ${form.namaLengkap}`);
        showToast('Data anggota berhasil diperbarui.', 'success');
      } else {
        const ref = doc(collection(db, 'anggota'));
        await setDoc(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((err) => handleFirestoreError(err, OperationType.CREATE, 'anggota'));
        await logAktivitas(profile, 'Anggota', 'Tambah Anggota', `${form.nomorAnggota} - ${form.namaLengkap}`);
        showToast('Anggota baru berhasil ditambahkan.', 'success');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      console.error(err);
      showToast('Gagal menyimpan data anggota.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: AnggotaDoc) => {
    if (!profile || profile.roleId !== 'super_admin') return;
    try {
      await deleteDoc(doc(db, 'anggota', item.id)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, `anggota/${item.id}`),
      );
      await logAktivitas(profile, 'Anggota', 'Hapus Anggota', `${item.nomorAnggota} - ${item.namaLengkap}`);
      showToast('Data anggota dihapus.', 'success');
      await loadData();
    } catch (err) {
      console.error(err);
      showToast('Gagal menghapus anggota.', 'error');
    }
  };

  const handleDeleteErdkkDoc = async (docItem: ErdkkDokumenDoc) => {
    if (!profile || profile.roleId !== 'super_admin') return;
    try {
      await deleteDoc(doc(db, 'erdkk_dokumen', docItem.id)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, `erdkk_dokumen/${docItem.id}`),
      );
      await logAktivitas(profile, 'Anggota', 'Hapus Riwayat ERDKK', docItem.namaFile);
      showToast('Riwayat dokumen ERDKK dihapus.', 'success');
      await loadData();
    } catch (err) {
      console.error(err);
      showToast('Gagal menghapus riwayat dokumen.', 'error');
    }
  };

  const filtered = rows.filter((r) => {
    const matchStatus = statusFilter === 'semua' || r.status === statusFilter;
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      r.namaLengkap.toLowerCase().includes(q) ||
      r.nomorAnggota.toLowerCase().includes(q) ||
      r.nik.includes(q);
    return matchStatus && matchSearch;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">02. Manajemen Anggota</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {isAnggotaOnly ? 'Data profil dan kartu anggota koperasi Anda.' : 'Database keanggotaan, status aktif, dan cetak kartu anggota.'}
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setErdkkModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4 text-red-700" />
              Upload Data ERDKK (PDF)
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Tambah Anggota
            </button>
          </div>
        )}
      </div>

      {canManage && (
        <div className="inline-flex p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('anggota')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
              tab === 'anggota' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Daftar Anggota ({rows.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('erdkk')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
              tab === 'erdkk' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Riwayat Upload ERDKK ({erdkkDocs.length})
          </button>
        </div>
      )}

      {tab === 'erdkk' && canManage ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-5">Nama File PDF</th>
                  <th className="py-3 px-4">Sumber</th>
                  <th className="py-3 px-4">Poktan / Tahun</th>
                  <th className="py-3 px-4">Ukuran &amp; Hal.</th>
                  <th className="py-3 px-4">Hasil Impor</th>
                  <th className="py-3 px-5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {erdkkDocs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                      Belum ada dokumen PDF ERDKK yang diunggah. Klik &ldquo;Upload Data ERDKK (PDF)&rdquo; untuk memulai.
                    </td>
                  </tr>
                ) : (
                  erdkkDocs.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-5">
                        <div className="flex items-center gap-2 font-semibold text-slate-900">
                          <FileText className="w-4 h-4 text-red-700 shrink-0" />
                          <span className="truncate max-w-[260px]">{d.namaFile}</span>
                        </div>
                        {d.catatan && <div className="text-[11px] text-slate-500 mt-0.5 pl-6">{d.catatan}</div>}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                        {d.sumber === 'google_drive' ? 'Google Drive' : 'File Explorer'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {d.poktan || '-'}{d.tahun ? ` · ${d.tahun}` : ''}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {formatFileSize(d.ukuranBytes)} · {d.jumlahHalaman} hal
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <span className="font-semibold text-emerald-700">{d.jumlahDiimpor} diimpor</span>
                        <span className="text-slate-400"> / {d.jumlahTerdeteksi} terdeteksi</span>
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        {profile?.roleId === 'super_admin' && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteErdkkDoc(d)}
                            title="Hapus riwayat"
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>
          {!isAnggotaOnly && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama, nomor anggota, atau NIK..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                />
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
                {(['semua', 'aktif', 'nonaktif', 'keluar'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer whitespace-nowrap ${
                      statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                <th className="py-3 px-5">No. Anggota</th>
                <th className="py-3 px-4">Nama Lengkap</th>
                <th className="py-3 px-4">NIK</th>
                <th className="py-3 px-4">No. Telepon</th>
                <th className="py-3 px-4">Bergabung</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500 text-xs">
                    Memuat data anggota...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500 text-xs">
                    {isAnggotaOnly
                      ? 'Akun Anda belum ditautkan ke data anggota oleh Sekretaris / Super Admin.'
                      : 'Belum ada data anggota yang sesuai.'}
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-5 font-mono text-xs font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {item.nomorAnggota}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{item.namaLengkap}</div>
                      <div className="text-xs text-slate-500 truncate max-w-[220px]">{item.alamat}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">{item.nik}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">{item.noTelepon}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {item.tanggalGabung}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-xs font-semibold capitalize ${
                          item.status === 'aktif'
                            ? 'text-emerald-700'
                            : item.status === 'nonaktif'
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setCardTarget(item)}
                          className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          title="Cetak Kartu Anggota"
                        >
                          <CreditCard className="w-4 h-4" />
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                            title="Edit Anggota"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {profile?.roleId === 'super_admin' && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(item)}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                            title="Hapus Anggota"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
        </>
      )}

      {/* Add/Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Perbarui Data Anggota' : 'Tambah Anggota Baru'}
        subtitle="Pastikan NIK terdiri dari tepat 16 digit angka."
        size="lg"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Anggota *</label>
              <input
                required
                value={form.nomorAnggota}
                onChange={(e) => setForm({ ...form, nomorAnggota: e.target.value.toUpperCase() })}
                placeholder="KDMP-2025-001"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">NIK (16 Digit) *</label>
              <input
                required
                maxLength={16}
                value={form.nik}
                onChange={(e) => setForm({ ...form, nik: e.target.value.replace(/\D/g, '') })}
                placeholder="180501xxxxxxxxxx"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap *</label>
              <input
                required
                value={form.namaLengkap}
                onChange={(e) => setForm({ ...form, namaLengkap: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Kelamin *</label>
              <select
                value={form.jenisKelamin}
                onChange={(e) => setForm({ ...form, jenisKelamin: e.target.value as 'L' | 'P' })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-red-600"
              >
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">No. Telepon / WA *</label>
              <input
                required
                value={form.noTelepon}
                onChange={(e) => setForm({ ...form, noTelepon: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Pekerjaan</label>
              <input
                value={form.pekerjaan}
                onChange={(e) => setForm({ ...form, pekerjaan: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Gabung *</label>
              <input
                type="date"
                required
                value={form.tanggalGabung}
                onChange={(e) => setForm({ ...form, tanggalGabung: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status Keanggotaan *</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as 'aktif' | 'nonaktif' | 'keluar' })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-red-600"
              >
                <option value="aktif">Aktif</option>
                <option value="nonaktif">Nonaktif</option>
                <option value="keluar">Keluar</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">UID Akun Google (Opsional)</label>
              <input
                value={form.userId}
                onChange={(e) => setForm({ ...form, userId: e.target.value })}
                placeholder="Untuk tautkan portal anggota"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat Lengkap *</label>
              <textarea
                required
                rows={2}
                value={form.alamat}
                onChange={(e) => setForm({ ...form, alamat: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Data'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Member Card Modal */}
      <Modal
        open={Boolean(cardTarget)}
        onClose={() => setCardTarget(null)}
        title="Kartu Anggota Koperasi"
        subtitle={cardTarget ? `${cardTarget.nomorAnggota} · ${cardTarget.namaLengkap}` : undefined}
        size="md"
      >
        {cardTarget && <MemberCardPreview anggota={cardTarget} pengaturan={pengaturan} />}
      </Modal>

      <ErdkkUploadModal
        open={erdkkModalOpen}
        onClose={() => setErdkkModalOpen(false)}
        existingAnggota={rows}
        pengaturan={pengaturan}
        onImported={loadData}
      />
    </div>
  );
}
