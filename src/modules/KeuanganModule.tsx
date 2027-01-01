import { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { Plus } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { listCollection, logAktivitas } from '../lib/kdmpData';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import {
  formatRupiah,
  generateCode,
  todayISO,
  type AkunAkuntansiDoc,
  type JurnalDoc,
  type KasDoc,
} from '../types/kdmp';

export function KeuanganModule() {
  const { profile, hasAnyRole } = useAuth();
  const { showToast } = useToast();
  const canEdit = hasAnyRole(['super_admin', 'bendahara']);

  const [tab, setTab] = useState<'kas' | 'akun' | 'jurnal'>('kas');
  const [kasList, setKasList] = useState<KasDoc[]>([]);
  const [akuns, setAkuns] = useState<AkunAkuntansiDoc[]>([]);
  const [jurnals, setJurnals] = useState<JurnalDoc[]>([]);
  const [loading, setLoading] = useState(true);

  const [kasModal, setKasModal] = useState(false);
  const [jurnalModal, setJurnalModal] = useState(false);
  const [akunModal, setAkunModal] = useState(false);
  const [saving, setSaving] = useState(false);

  const [kForm, setKForm] = useState({
    akunTipe: 'kas' as 'kas' | 'bank',
    arah: 'masuk' as 'masuk' | 'keluar',
    kategori: 'Operasional',
    jumlah: '',
    tanggal: todayISO(),
    keterangan: '',
  });

  const [aForm, setAForm] = useState({
    kodeAkun: '',
    namaAkun: '',
    tipe: 'aset' as AkunAkuntansiDoc['tipe'],
    saldoNormal: 'debit' as 'debit' | 'kredit',
    saldo: '0',
  });

  const [jForm, setJForm] = useState({
    tanggal: todayISO(),
    keterangan: '',
    debitAkunId: '',
    kreditAkunId: '',
    nominal: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [k, a, j] = await Promise.all([
        listCollection<KasDoc>('kas', [], 120),
        listCollection<AkunAkuntansiDoc>('akun_akuntansi', [], 80),
        listCollection<JurnalDoc>('jurnal', [], 80),
      ]);
      k.sort((x, y) => (x.tanggal < y.tanggal ? 1 : -1));
      a.sort((x, y) => x.kodeAkun.localeCompare(y.kodeAkun));
      j.sort((x, y) => (x.tanggal < y.tanggal ? 1 : -1));
      setKasList(k);
      setAkuns(a);
      setJurnals(j);
    } catch (err) {
      console.error(err);
      showToast('Gagal memuat data keuangan.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const saldoKasTunai = useMemo(
    () =>
      kasList
        .filter((k) => k.akunTipe === 'kas')
        .reduce((acc, k) => acc + (k.arah === 'masuk' ? k.jumlah : -k.jumlah), 0),
    [kasList],
  );
  const saldoBank = useMemo(
    () =>
      kasList
        .filter((k) => k.akunTipe === 'bank')
        .reduce((acc, k) => acc + (k.arah === 'masuk' ? k.jumlah : -k.jumlah), 0),
    [kasList],
  );

  const handleSaveKas = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const jumlah = Number(kForm.jumlah || 0);
    if (jumlah <= 0) {
      showToast('Nominal kas wajib lebih dari 0.', 'error');
      return;
    }
    setSaving(true);
    try {
      const nomorBukti = generateCode(kForm.akunTipe === 'kas' ? 'KAS' : 'BNK');
      await setDoc(doc(collection(db, 'kas')), {
        nomorBukti,
        akunTipe: kForm.akunTipe,
        arah: kForm.arah,
        kategori: kForm.kategori.trim(),
        jumlah,
        tanggal: kForm.tanggal,
        keterangan: kForm.keterangan.trim(),
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.CREATE, 'kas'));
      await logAktivitas(profile, 'Keuangan', `Kas ${kForm.arah}`, `${nomorBukti} ${formatRupiah(jumlah)}`);
      showToast('Transaksi kas/bank berhasil dicatat.', 'success');
      setKasModal(false);
      setKForm({ akunTipe: 'kas', arah: 'masuk', kategori: 'Operasional', jumlah: '', tanggal: todayISO(), keterangan: '' });
      await loadData();
    } catch (err) {
      console.error(err);
      showToast('Gagal menyimpan transaksi kas.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAkun = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await setDoc(doc(collection(db, 'akun_akuntansi')), {
        kodeAkun: aForm.kodeAkun.trim(),
        namaAkun: aForm.namaAkun.trim(),
        tipe: aForm.tipe,
        saldoNormal: aForm.saldoNormal,
        saldo: Number(aForm.saldo || 0),
        createdAt: serverTimestamp(),
      }).catch((err) => handleFirestoreError(err, OperationType.CREATE, 'akun_akuntansi'));
      await logAktivitas(profile, 'Keuangan', 'Tambah Akun COA', `${aForm.kodeAkun} ${aForm.namaAkun}`);
      showToast('Akun akuntansi ditambahkan.', 'success');
      setAkunModal(false);
      setAForm({ kodeAkun: '', namaAkun: '', tipe: 'aset', saldoNormal: 'debit', saldo: '0' });
      await loadData();
    } catch (err) {
      console.error(err);
      showToast('Gagal menyimpan akun.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveJurnal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const nominal = Number(jForm.nominal || 0);
    const debitAkun = akuns.find((a) => a.id === jForm.debitAkunId);
    const kreditAkun = akuns.find((a) => a.id === jForm.kreditAkunId);
    if (!debitAkun || !kreditAkun || debitAkun.id === kreditAkun.id || nominal <= 0) {
      showToast('Pilih 2 akun berbeda dan nominal lebih dari 0.', 'error');
      return;
    }

    setSaving(true);
    try {
      const nomorJurnal = generateCode('JRN');
      const jRef = doc(collection(db, 'jurnal'));
      const batch = writeBatch(db);
      batch.set(jRef, {
        nomorJurnal,
        tanggal: jForm.tanggal,
        keterangan: jForm.keterangan.trim(),
        totalDebit: nominal,
        totalKredit: nominal,
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(collection(db, 'jurnal_detail')), {
        jurnalId: jRef.id,
        akunId: debitAkun.id,
        kodeAkun: debitAkun.kodeAkun,
        namaAkun: debitAkun.namaAkun,
        debit: nominal,
        kredit: 0,
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(collection(db, 'jurnal_detail')), {
        jurnalId: jRef.id,
        akunId: kreditAkun.id,
        kodeAkun: kreditAkun.kodeAkun,
        namaAkun: kreditAkun.namaAkun,
        debit: 0,
        kredit: nominal,
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
      });
      await batch.commit().catch((err) => handleFirestoreError(err, OperationType.WRITE, 'jurnal'));
      await logAktivitas(profile, 'Keuangan', 'Posting Jurnal', `${nomorJurnal} ${formatRupiah(nominal)}`);
      showToast(`Jurnal ${nomorJurnal} berhasil diposting (seimbang).`, 'success');
      setJurnalModal(false);
      await loadData();
    } catch (err) {
      console.error(err);
      showToast('Gagal memposting jurnal.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">07. Keuangan dan Akuntansi</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Pantau arus kas & bank, daftar akun akuntansi (COA), dan jurnal umum double-entry.
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAkunModal(true)}
              className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
            >
              + Akun COA
            </button>
            <button
              type="button"
              onClick={() => {
                setJForm({
                  tanggal: todayISO(),
                  keterangan: '',
                  debitAkunId: akuns[0]?.id || '',
                  kreditAkunId: akuns[1]?.id || '',
                  nominal: '',
                });
                setJurnalModal(true);
              }}
              className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
            >
              + Posting Jurnal
            </button>
            <button
              type="button"
              onClick={() => setKasModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Catat Kas / Bank
            </button>
          </div>
        )}
      </div>

      <div className="grid sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Saldo Kas Tunai</div>
          <div className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1.5">{formatRupiah(saldoKasTunai)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Saldo Rekening Bank</div>
          <div className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1.5">{formatRupiah(saldoBank)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Likuiditas</div>
          <div className="font-mono text-xl font-bold text-red-700 tabular-nums mt-1.5">
            {formatRupiah(saldoKasTunai + saldoBank)}
          </div>
        </div>
      </div>

      <div className="inline-flex p-1 bg-slate-100 rounded-lg">
        {(
          [
            ['kas', `Kas & Bank (${kasList.length})`],
            ['akun', `Akun Akuntansi (${akuns.length})`],
            ['jurnal', `Jurnal Umum (${jurnals.length})`],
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

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'kas' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-5">No. Bukti</th>
                  <th className="py-3 px-4">Tanggal</th>
                  <th className="py-3 px-4">Akun</th>
                  <th className="py-3 px-4">Kategori & Keterangan</th>
                  <th className="py-3 px-4">Arus</th>
                  <th className="py-3 px-5 text-right">Jumlah</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {loading ? (
                  <tr><td colSpan={6} className="py-10 text-center text-xs text-slate-500">Memuat buku kas...</td></tr>
                ) : kasList.length === 0 ? (
                  <tr><td colSpan={6} className="py-10 text-center text-xs text-slate-500">Belum ada transaksi kas atau bank.</td></tr>
                ) : (
                  kasList.map((k) => (
                    <tr key={k.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-5 font-mono text-xs font-semibold">{k.nomorBukti}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">{k.tanggal}</td>
                      <td className="py-3 px-4 text-xs uppercase font-medium text-slate-600">{k.akunTipe}</td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{k.kategori}</div>
                        <div className="text-xs text-slate-500">{k.keterangan}</div>
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold capitalize">
                        <span className={k.arah === 'masuk' ? 'text-emerald-700' : 'text-red-700'}>
                          {k.arah}
                        </span>
                      </td>
                      <td className={`py-3 px-5 text-right font-mono font-bold tabular-nums ${k.arah === 'masuk' ? 'text-emerald-700' : 'text-red-700'}`}>
                        {k.arah === 'masuk' ? '+' : '-'}{formatRupiah(k.jumlah)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'akun' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-5">Kode</th>
                  <th className="py-3 px-4">Nama Akun</th>
                  <th className="py-3 px-4">Tipe</th>
                  <th className="py-3 px-4">Saldo Normal</th>
                  <th className="py-3 px-5 text-right">Saldo Awal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {akuns.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3 px-5 font-mono text-xs font-semibold">{a.kodeAkun}</td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{a.namaAkun}</td>
                    <td className="py-3 px-4 text-xs capitalize text-slate-600">{a.tipe}</td>
                    <td className="py-3 px-4 text-xs capitalize text-slate-600">{a.saldoNormal}</td>
                    <td className="py-3 px-5 text-right font-mono font-semibold tabular-nums">{formatRupiah(a.saldo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'jurnal' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-5">No. Jurnal</th>
                  <th className="py-3 px-4">Tanggal</th>
                  <th className="py-3 px-4">Keterangan</th>
                  <th className="py-3 px-4 text-right">Total Debit</th>
                  <th className="py-3 px-5 text-right">Total Kredit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {jurnals.length === 0 ? (
                  <tr><td colSpan={5} className="py-10 text-center text-xs text-slate-500">Belum ada jurnal umum yang diposting.</td></tr>
                ) : (
                  jurnals.map((j) => (
                    <tr key={j.id}>
                      <td className="py-3 px-5 font-mono text-xs font-semibold">{j.nomorJurnal}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">{j.tanggal}</td>
                      <td className="py-3 px-4 text-slate-800">{j.keterangan}</td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">{formatRupiah(j.totalDebit)}</td>
                      <td className="py-3 px-5 text-right font-mono font-semibold tabular-nums">{formatRupiah(j.totalKredit)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <Modal open={kasModal} onClose={() => setKasModal(false)} title="Catat Transaksi Kas / Bank" size="md">
        <form onSubmit={(e) => void handleSaveKas(e)} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Akun</label>
              <select value={kForm.akunTipe} onChange={(e) => setKForm({ ...kForm, akunTipe: e.target.value as 'kas' | 'bank' })} className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg">
                <option value="kas">Kas Tunai</option>
                <option value="bank">Rekening Bank</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Arus Kas</label>
              <select value={kForm.arah} onChange={(e) => setKForm({ ...kForm, arah: e.target.value as 'masuk' | 'keluar' })} className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg">
                <option value="masuk">Pemasukan (+)</option>
                <option value="keluar">Pengeluaran (-)</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal *</label>
              <input type="date" required value={kForm.tanggal} onChange={(e) => setKForm({ ...kForm, tanggal: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jumlah (Rp) *</label>
              <input type="number" required min={1} value={kForm.jumlah} onChange={(e) => setKForm({ ...kForm, jumlah: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori *</label>
            <input required value={kForm.kategori} onChange={(e) => setKForm({ ...kForm, kategori: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Keterangan *</label>
            <input required value={kForm.keterangan} onChange={(e) => setKForm({ ...kForm, keterangan: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setKasModal(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg cursor-pointer">Batal</button>
            <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-red-700 rounded-lg cursor-pointer">Simpan</button>
          </div>
        </form>
      </Modal>

      <Modal open={akunModal} onClose={() => setAkunModal(false)} title="Tambah Akun Akuntansi (COA)" size="sm">
        <form onSubmit={(e) => void handleSaveAkun(e)} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kode Akun *</label>
            <input required value={aForm.kodeAkun} onChange={(e) => setAForm({ ...aForm, kodeAkun: e.target.value })} placeholder="5-102" className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Akun *</label>
            <input required value={aForm.namaAkun} onChange={(e) => setAForm({ ...aForm, namaAkun: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tipe</label>
              <select value={aForm.tipe} onChange={(e) => setAForm({ ...aForm, tipe: e.target.value as AkunAkuntansiDoc['tipe'] })} className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg">
                <option value="aset">Aset</option>
                <option value="kewajiban">Kewajiban</option>
                <option value="modal">Modal</option>
                <option value="pendapatan">Pendapatan</option>
                <option value="beban">Beban</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Saldo Normal</label>
              <select value={aForm.saldoNormal} onChange={(e) => setAForm({ ...aForm, saldoNormal: e.target.value as 'debit' | 'kredit' })} className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg">
                <option value="debit">Debit</option>
                <option value="kredit">Kredit</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Saldo Awal (Rp)</label>
            <input type="number" value={aForm.saldo} onChange={(e) => setAForm({ ...aForm, saldo: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAkunModal(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg cursor-pointer">Batal</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-semibold text-white bg-red-700 rounded-lg cursor-pointer">Simpan</button>
          </div>
        </form>
      </Modal>

      <Modal open={jurnalModal} onClose={() => setJurnalModal(false)} title="Posting Jurnal Umum Double-Entry" size="md">
        <form onSubmit={(e) => void handleSaveJurnal(e)} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal *</label>
              <input type="date" required value={jForm.tanggal} onChange={(e) => setJForm({ ...jForm, tanggal: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nominal Seimbang (Rp) *</label>
              <input type="number" required min={1} value={jForm.nominal} onChange={(e) => setJForm({ ...jForm, nominal: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Akun Debit *</label>
            <select required value={jForm.debitAkunId} onChange={(e) => setJForm({ ...jForm, debitAkunId: e.target.value })} className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg">
              {akuns.map((a) => <option key={a.id} value={a.id}>{a.kodeAkun} — {a.namaAkun}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Akun Kredit *</label>
            <select required value={jForm.kreditAkunId} onChange={(e) => setJForm({ ...jForm, kreditAkunId: e.target.value })} className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg">
              {akuns.map((a) => <option key={a.id} value={a.id}>{a.kodeAkun} — {a.namaAkun}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Keterangan Jurnal *</label>
            <input required value={jForm.keterangan} onChange={(e) => setJForm({ ...jForm, keterangan: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setJurnalModal(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg cursor-pointer">Batal</button>
            <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-red-700 rounded-lg cursor-pointer">Posting Jurnal</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
