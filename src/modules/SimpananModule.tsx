import { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { Plus } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { cleanOptionalStrings, listCollection, logAktivitas, where } from '../lib/kdmpData';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import { formatRupiah, generateCode, todayISO, type AnggotaDoc, type SimpananDoc } from '../types/kdmp';

export function SimpananModule() {
  const { profile, hasAnyRole } = useAuth();
  const { showToast } = useToast();
  const canCreate = hasAnyRole(['super_admin', 'bendahara', 'sekretaris']);
  const isAnggotaOnly = profile?.roleId === 'anggota';

  const [rows, setRows] = useState<SimpananDoc[]>([]);
  const [anggotas, setAnggotas] = useState<AnggotaDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterJenis, setFilterJenis] = useState<'semua' | 'pokok' | 'wajib' | 'sukarela'>('semua');

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    anggotaId: '',
    jenis: 'wajib' as 'pokok' | 'wajib' | 'sukarela',
    arah: 'setor' as 'setor' | 'tarik',
    jumlah: '',
    tanggal: todayISO(),
    keterangan: '',
  });

  const loadData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const smp = isAnggotaOnly
        ? await listCollection<SimpananDoc>('simpanan', [where('userId', '==', profile.uid)], 100)
        : await listCollection<SimpananDoc>('simpanan', [], 150);
      smp.sort((a, b) => (a.tanggal < b.tanggal ? 1 : -1));
      setRows(smp);

      if (!isAnggotaOnly) {
        const ang = await listCollection<AnggotaDoc>('anggota', [], 150);
        setAnggotas(ang.filter((a) => a.status === 'aktif'));
      }
    } catch (err) {
      console.error(err);
      showToast('Gagal memuat data simpanan.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isAnggotaOnly, profile, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const totals = useMemo(() => {
    const calc = (jenis: 'pokok' | 'wajib' | 'sukarela') =>
      rows
        .filter((r) => r.jenis === jenis)
        .reduce((acc, r) => acc + (r.arah === 'setor' ? r.jumlah : -r.jumlah), 0);
    return { pokok: calc('pokok'), wajib: calc('wajib'), sukarela: calc('sukarela') };
  }, [rows]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const ang = anggotas.find((a) => a.id === form.anggotaId);
    const jumlah = Number(form.jumlah || 0);
    if (!ang || jumlah <= 0) {
      showToast('Pilih anggota dan masukkan nominal lebih dari 0.', 'error');
      return;
    }

    setSaving(true);
    try {
      const nomorBukti = generateCode('SMP');
      const batch = writeBatch(db);
      const smpRef = doc(collection(db, 'simpanan'));
      batch.set(
        smpRef,
        cleanOptionalStrings({
          nomorBukti,
          anggotaId: ang.id,
          anggotaNama: ang.namaLengkap,
          userId: ang.userId,
          jenis: form.jenis,
          arah: form.arah,
          jumlah,
          tanggal: form.tanggal,
          keterangan: form.keterangan,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
        }),
      );
      batch.set(doc(collection(db, 'kas')), {
        nomorBukti: generateCode('KAS'),
        akunTipe: 'kas',
        arah: form.arah === 'setor' ? 'masuk' : 'keluar',
        kategori: `Simpanan ${form.jenis}`,
        jumlah,
        tanggal: form.tanggal,
        keterangan: `${form.arah === 'setor' ? 'Setor' : 'Tarik'} simpanan ${form.jenis} - ${ang.namaLengkap}`,
        referensiId: smpRef.id,
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
      });
      await batch.commit().catch((err) => handleFirestoreError(err, OperationType.WRITE, 'simpanan'));
      await logAktivitas(profile, 'Simpanan', `${form.arah} ${form.jenis}`, `${ang.namaLengkap} ${formatRupiah(jumlah)}`);
      showToast(`Transaksi ${nomorBukti} berhasil disimpan.`, 'success');
      setModalOpen(false);
      setForm({ anggotaId: '', jenis: 'wajib', arah: 'setor', jumlah: '', tanggal: todayISO(), keterangan: '' });
      await loadData();
    } catch (err) {
      console.error(err);
      showToast('Gagal menyimpan transaksi simpanan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const filtered = rows.filter((r) => filterJenis === 'semua' || r.jenis === filterJenis);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">08. Simpanan Anggota</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {isAnggotaOnly ? 'Rekap saldo simpanan pokok, wajib, dan sukarela Anda.' : 'Kelola setoran dan penarikan simpanan pokok, wajib, dan sukarela.'}
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setForm((f) => ({ ...f, anggotaId: anggotas[0]?.id || '' }));
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-sm font-semibold rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Catat Simpanan
          </button>
        )}
      </div>

      <div className="grid sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Simpanan Pokok</div>
          <div className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1.5">{formatRupiah(totals.pokok)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Simpanan Wajib</div>
          <div className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1.5">{formatRupiah(totals.wajib)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Simpanan Sukarela</div>
          <div className="font-mono text-xl font-bold text-red-700 tabular-nums mt-1.5">{formatRupiah(totals.sukarela)}</div>
        </div>
      </div>

      <div className="inline-flex p-1 bg-slate-100 rounded-lg">
        {(['semua', 'pokok', 'wajib', 'sukarela'] as const).map((j) => (
          <button
            key={j}
            type="button"
            onClick={() => setFilterJenis(j)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md capitalize cursor-pointer ${
              filterJenis === j ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {j}
          </button>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                <th className="py-3 px-5">No. Bukti</th>
                <th className="py-3 px-4">Tanggal</th>
                <th className="py-3 px-4">Nama Anggota</th>
                <th className="py-3 px-4">Jenis</th>
                <th className="py-3 px-4">Arah</th>
                <th className="py-3 px-5 text-right">Jumlah</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {loading ? (
                <tr><td colSpan={6} className="py-10 text-center text-xs text-slate-500">Memuat riwayat simpanan...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} className="py-10 text-center text-xs text-slate-500">Belum ada transaksi simpanan.</td></tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-5 font-mono text-xs font-semibold">{s.nomorBukti}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">{s.tanggal}</td>
                    <td className="py-3 px-4 font-medium text-slate-900">
                      {s.anggotaNama}
                      {s.keterangan && <div className="text-[11px] text-slate-500">{s.keterangan}</div>}
                    </td>
                    <td className="py-3 px-4 text-xs capitalize text-slate-700">{s.jenis}</td>
                    <td className={`py-3 px-4 text-xs font-semibold capitalize ${s.arah === 'setor' ? 'text-emerald-700' : 'text-red-700'}`}>
                      {s.arah}
                    </td>
                    <td className={`py-3 px-5 text-right font-mono font-bold tabular-nums ${s.arah === 'setor' ? 'text-emerald-700' : 'text-red-700'}`}>
                      {s.arah === 'setor' ? '+' : '-'}{formatRupiah(s.jumlah)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Catat Transaksi Simpanan" size="md">
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Anggota *</label>
            <select required value={form.anggotaId} onChange={(e) => setForm({ ...form, anggotaId: e.target.value })} className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg">
              <option value="">Pilih anggota...</option>
              {anggotas.map((a) => (
                <option key={a.id} value={a.id}>{a.nomorAnggota} — {a.namaLengkap}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Simpanan</label>
              <select value={form.jenis} onChange={(e) => setForm({ ...form, jenis: e.target.value as 'pokok' | 'wajib' | 'sukarela' })} className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg">
                <option value="pokok">Simpanan Pokok</option>
                <option value="wajib">Simpanan Wajib</option>
                <option value="sukarela">Simpanan Sukarela</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Transaksi</label>
              <select value={form.arah} onChange={(e) => setForm({ ...form, arah: e.target.value as 'setor' | 'tarik' })} className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg">
                <option value="setor">Setor (+)</option>
                <option value="tarik">Tarik (-)</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal *</label>
              <input type="date" required value={form.tanggal} onChange={(e) => setForm({ ...form, tanggal: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nominal (Rp) *</label>
              <input type="number" required min={1000} value={form.jumlah} onChange={(e) => setForm({ ...form, jumlah: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Keterangan</label>
            <input value={form.keterangan} onChange={(e) => setForm({ ...form, keterangan: e.target.value })} placeholder="Contoh: Setoran rutin bulan ini" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg cursor-pointer">Batal</button>
            <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-red-700 rounded-lg cursor-pointer">
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
