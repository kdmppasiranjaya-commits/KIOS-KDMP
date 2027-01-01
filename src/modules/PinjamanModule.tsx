import { useCallback, useEffect, useState } from 'react';
import { collection, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { Check, Plus, X, ReceiptText } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { cleanOptionalStrings, listCollection, logAktivitas, where } from '../lib/kdmpData';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import {
  formatRupiah,
  generateCode,
  todayISO,
  type AnggotaDoc,
  type AngsuranDoc,
  type PinjamanDoc,
} from '../types/kdmp';

export function PinjamanModule() {
  const { profile, hasAnyRole } = useAuth();
  const { showToast } = useToast();
  const isAnggotaOnly = profile?.roleId === 'anggota';
  const canApprove = hasAnyRole(['super_admin', 'ketua', 'pinjaman']);
  const canPay = hasAnyRole(['super_admin', 'pinjaman', 'bendahara']);

  const [rows, setRows] = useState<PinjamanDoc[]>([]);
  const [anggotas, setAnggotas] = useState<AnggotaDoc[]>([]);
  const [angsurans, setAngsurans] = useState<AngsuranDoc[]>([]);
  const [loading, setLoading] = useState(true);

  const [applyModal, setApplyModal] = useState(false);
  const [payTarget, setPayTarget] = useState<PinjamanDoc | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    anggotaId: '',
    jumlahPokok: '',
    bungaPersen: '1.5',
    tenorBulan: '12',
    keperluan: '',
    tanggalPengajuan: todayISO(),
  });

  const [payForm, setPayForm] = useState({
    tanggalBayar: todayISO(),
    metode: 'tunai' as 'tunai' | 'transfer' | 'simpanan',
    totalBayar: '',
  });

  const loadData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const [pj, ag] = await Promise.all([
        isAnggotaOnly
          ? listCollection<PinjamanDoc>('pinjaman', [where('userId', '==', profile.uid)], 50)
          : listCollection<PinjamanDoc>('pinjaman', [], 100),
        isAnggotaOnly
          ? listCollection<AngsuranDoc>('angsuran', [where('userId', '==', profile.uid)], 100)
          : listCollection<AngsuranDoc>('angsuran', [], 120),
      ]);
      pj.sort((a, b) => (a.tanggalPengajuan < b.tanggalPengajuan ? 1 : -1));
      setRows(pj);
      setAngsurans(ag);

      if (!isAnggotaOnly) {
        const members = await listCollection<AnggotaDoc>('anggota', [], 150);
        setAnggotas(members.filter((m) => m.status === 'aktif'));
      }
    } catch (err) {
      console.error(err);
      showToast('Gagal memuat data pinjaman.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isAnggotaOnly, profile, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const pokokNum = Math.max(0, Number(form.jumlahPokok || 0));
  const bungaNum = Math.max(0, Number(form.bungaPersen || 0));
  const tenorNum = Math.max(1, Number(form.tenorBulan || 1));
  const totalBunga = Math.round(pokokNum * (bungaNum / 100) * tenorNum);
  const totalKewajiban = pokokNum + totalBunga;
  const angsuranBulanan = Math.round(totalKewajiban / tenorNum);

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const member = isAnggotaOnly
      ? { id: profile.anggotaId || profile.uid, namaLengkap: profile.displayName, userId: profile.uid }
      : anggotas.find((a) => a.id === form.anggotaId);

    if (!member || pokokNum <= 0) {
      showToast('Pilih anggota dan masukkan nominal pinjaman yang valid.', 'error');
      return;
    }

    setSaving(true);
    try {
      const nomorPinjaman = generateCode('PNJ');
      await setDoc(
        doc(collection(db, 'pinjaman')),
        cleanOptionalStrings({
          nomorPinjaman,
          anggotaId: member.id,
          anggotaNama: member.namaLengkap,
          userId: isAnggotaOnly ? profile.uid : member.userId,
          jumlahPokok: pokokNum,
          bungaPersen: bungaNum,
          tenorBulan: tenorNum,
          angsuranBulanan,
          totalKewajiban,
          sisaPinjaman: totalKewajiban,
          keperluan: form.keperluan.trim(),
          tanggalPengajuan: form.tanggalPengajuan,
          status: 'menunggu',
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      ).catch((err) => handleFirestoreError(err, OperationType.CREATE, 'pinjaman'));
      await logAktivitas(profile, 'Pinjaman', 'Pengajuan Pinjaman', `${nomorPinjaman} - ${member.namaLengkap} ${formatRupiah(pokokNum)}`);
      showToast(`Pengajuan ${nomorPinjaman} berhasil dikirim.`, 'success');
      setApplyModal(false);
      await loadData();
    } catch (err) {
      console.error(err);
      showToast('Gagal menyimpan pengajuan pinjaman.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDecision = async (item: PinjamanDoc, decision: 'disetujui' | 'ditolak') => {
    if (!profile) return;
    try {
      await updateDoc(doc(db, 'pinjaman', item.id), {
        status: decision,
        disetujuiOleh: profile.displayName.slice(0, 120),
        updatedAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `pinjaman/${item.id}`));
      await logAktivitas(profile, 'Pinjaman', `Status ${decision}`, `${item.nomorPinjaman} - ${item.anggotaNama}`);
      showToast(`Pinjaman ${item.nomorPinjaman} ${decision}.`, 'success');
      await loadData();
    } catch (err) {
      console.error(err);
      showToast('Gagal memperbarui status pinjaman.', 'error');
    }
  };

  const handlePayInstallment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !payTarget) return;
    const bayar = Math.min(payTarget.sisaPinjaman, Math.max(0, Number(payForm.totalBayar || 0)));
    if (bayar <= 0) {
      showToast('Nominal pembayaran harus lebih dari 0.', 'error');
      return;
    }

    const existingCount = angsurans.filter((a) => a.pinjamanId === payTarget.id).length;
    const sisaSetelah = Math.max(0, payTarget.sisaPinjaman - bayar);
    const bungaPorsi = Math.round(payTarget.jumlahPokok * (payTarget.bungaPersen / 100));
    const pokokPorsi = Math.max(0, bayar - bungaPorsi);

    setSaving(true);
    try {
      const batch = writeBatch(db);
      const angRef = doc(collection(db, 'angsuran'));
      batch.set(
        angRef,
        cleanOptionalStrings({
          pinjamanId: payTarget.id,
          nomorPinjaman: payTarget.nomorPinjaman,
          anggotaId: payTarget.anggotaId,
          userId: payTarget.userId,
          angsuranKe: existingCount + 1,
          pokok: pokokPorsi,
          bunga: Math.min(bungaPorsi, bayar),
          totalBayar: bayar,
          sisaSetelahBayar: sisaSetelah,
          tanggalBayar: payForm.tanggalBayar,
          metode: payForm.metode,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
        }),
      );
      batch.update(doc(db, 'pinjaman', payTarget.id), {
        sisaPinjaman: sisaSetelah,
        status: sisaSetelah === 0 ? 'lunas' : 'disetujui',
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(collection(db, 'kas')), {
        nomorBukti: generateCode('ANG'),
        akunTipe: payForm.metode === 'tunai' ? 'kas' : 'bank',
        arah: 'masuk',
        kategori: 'Angsuran Pinjaman',
        jumlah: bayar,
        tanggal: payForm.tanggalBayar,
        keterangan: `Angsuran ke-${existingCount + 1} ${payTarget.nomorPinjaman} (${payTarget.anggotaNama})`,
        referensiId: payTarget.id,
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
      });
      await batch.commit().catch((err) => handleFirestoreError(err, OperationType.WRITE, 'angsuran'));
      await logAktivitas(profile, 'Pinjaman', 'Bayar Angsuran', `${payTarget.nomorPinjaman} ke-${existingCount + 1} ${formatRupiah(bayar)}`);
      showToast(`Angsuran ${payTarget.nomorPinjaman} tercatat.`, 'success');
      setPayTarget(null);
      await loadData();
    } catch (err) {
      console.error(err);
      showToast('Gagal menyimpan pembayaran angsuran.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">09. Pinjaman Anggota</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Pengajuan pinjaman, simulasi angsuran, persetujuan pengurus, dan pelunasan cicilan.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setForm((f) => ({ ...f, anggotaId: anggotas[0]?.id || '' }));
            setApplyModal(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-sm font-semibold rounded-lg cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Ajukan Pinjaman
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                <th className="py-3 px-5">No. Pinjaman</th>
                <th className="py-3 px-4">Anggota</th>
                <th className="py-3 px-4 text-right">Pokok</th>
                <th className="py-3 px-4 text-right">Tenor / Cicilan</th>
                <th className="py-3 px-4 text-right">Sisa Kewajiban</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {loading ? (
                <tr><td colSpan={7} className="py-10 text-center text-xs text-slate-500">Memuat data pinjaman...</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={7} className="py-10 text-center text-xs text-slate-500">Belum ada pengajuan pinjaman.</td></tr>
              ) : (
                rows.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80">
                    <td className="py-3 px-5 font-mono text-xs font-semibold">
                      {p.nomorPinjaman}
                      <div className="text-[11px] text-slate-500 font-normal">{p.tanggalPengajuan}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{p.anggotaNama}</div>
                      <div className="text-xs text-slate-500 truncate max-w-[200px]">{p.keperluan}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">{formatRupiah(p.jumlahPokok)}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {p.tenorBulan} bln · {formatRupiah(p.angsuranBulanan)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-bold tabular-nums">
                      {formatRupiah(p.sisaPinjaman)}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold capitalize">
                      <span
                        className={
                          p.status === 'lunas' || p.status === 'disetujui'
                            ? 'text-emerald-700'
                            : p.status === 'menunggu'
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      {p.status === 'menunggu' && canApprove && (
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDecision(p, 'disetujui')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" /> Setujui
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDecision(p, 'ditolak')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-red-800 bg-red-50 hover:bg-red-100 rounded cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" /> Tolak
                          </button>
                        </div>
                      )}
                      {p.status === 'disetujui' && canPay && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayTarget(p);
                            setPayForm({
                              tanggalBayar: todayISO(),
                              metode: 'tunai',
                              totalBayar: String(Math.min(p.angsuranBulanan, p.sisaPinjaman)),
                            });
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded cursor-pointer"
                        >
                          <ReceiptText className="w-3.5 h-3.5" /> Bayar Angsuran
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

      {/* Pengajuan Modal */}
      <Modal open={applyModal} onClose={() => setApplyModal(false)} title="Formulir Pengajuan Pinjaman" size="md">
        <form onSubmit={(e) => void handleApply(e)} className="space-y-4">
          {!isAnggotaOnly && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Anggota Pemohon *</label>
              <select required value={form.anggotaId} onChange={(e) => setForm({ ...form, anggotaId: e.target.value })} className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg">
                <option value="">Pilih anggota...</option>
                {anggotas.map((a) => (
                  <option key={a.id} value={a.id}>{a.nomorAnggota} — {a.namaLengkap}</option>
                ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jumlah Pokok (Rp) *</label>
              <input type="number" required min={50000} value={form.jumlahPokok} onChange={(e) => setForm({ ...form, jumlahPokok: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Pengajuan</label>
              <input type="date" required value={form.tanggalPengajuan} onChange={(e) => setForm({ ...form, tanggalPengajuan: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bunga / Bulan (%)</label>
              <input type="number" step="0.1" min={0} value={form.bungaPersen} onChange={(e) => setForm({ ...form, bungaPersen: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tenor (Bulan)</label>
              <input type="number" min={1} max={60} value={form.tenorBulan} onChange={(e) => setForm({ ...form, tenorBulan: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Keperluan Pinjaman *</label>
            <input required value={form.keperluan} onChange={(e) => setForm({ ...form, keperluan: e.target.value })} placeholder="Contoh: Modal usaha pertanian / warung" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          {pokokNum > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs space-y-1 tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-600">Total Kewajiban</span>
                <span className="font-mono font-semibold">{formatRupiah(totalKewajiban)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Estimasi Angsuran / Bulan</span>
                <span className="font-mono font-bold text-red-700">{formatRupiah(angsuranBulanan)}</span>
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setApplyModal(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg cursor-pointer">Batal</button>
            <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-red-700 rounded-lg cursor-pointer">Kirim Pengajuan</button>
          </div>
        </form>
      </Modal>

      {/* Angsuran Modal */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title="Catat Pembayaran Angsuran"
        subtitle={payTarget ? `${payTarget.nomorPinjaman} · Sisa ${formatRupiah(payTarget.sisaPinjaman)}` : undefined}
        size="sm"
      >
        <form onSubmit={(e) => void handlePayInstallment(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Bayar *</label>
            <input type="date" required value={payForm.tanggalBayar} onChange={(e) => setPayForm({ ...payForm, tanggalBayar: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Metode Pembayaran</label>
            <select value={payForm.metode} onChange={(e) => setPayForm({ ...payForm, metode: e.target.value as 'tunai' | 'transfer' | 'simpanan' })} className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg">
              <option value="tunai">Tunai</option>
              <option value="transfer">Transfer</option>
              <option value="simpanan">Potong Simpanan</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nominal Bayar (Rp) *</label>
            <input type="number" required min={1} value={payForm.totalBayar} onChange={(e) => setPayForm({ ...payForm, totalBayar: e.target.value })} className="w-full px-3 py-2 text-sm font-mono font-semibold border border-slate-200 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayTarget(null)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg cursor-pointer">Batal</button>
            <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-red-700 rounded-lg cursor-pointer">Simpan Angsuran</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
