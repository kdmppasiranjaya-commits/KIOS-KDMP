import { useCallback, useEffect, useState } from 'react';
import { collection, doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { ArrowLeftRight, Plus } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { cleanOptionalStrings, listCollection, logAktivitas } from '../lib/kdmpData';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import {
  formatAngka,
  type GudangDoc,
  type ProdukDoc,
  type StokDoc,
  type StokMutasiDoc,
} from '../types/kdmp';
import gudangBannerImg from '../assets/images/kios_gudang_ilustrasi_1798780559630.jpg';

export function GudangModule() {
  const { profile, hasAnyRole } = useAuth();
  const { showToast } = useToast();
  const canEdit = hasAnyRole(['super_admin', 'gudang', 'pembelian']);

  const [tab, setTab] = useState<'stok' | 'mutasi' | 'lokasi'>('stok');
  const [gudangs, setGudangs] = useState<GudangDoc[]>([]);
  const [produks, setProduks] = useState<ProdukDoc[]>([]);
  const [stoks, setStoks] = useState<StokDoc[]>([]);
  const [mutasis, setMutasis] = useState<StokMutasiDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [imgErr, setImgErr] = useState(false);

  const [mutasiOpen, setMutasiOpen] = useState(false);
  const [gudangOpen, setGudangOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [mForm, setMForm] = useState({
    produkId: '',
    gudangId: '',
    tipe: 'masuk' as 'masuk' | 'keluar' | 'mutasi' | 'opname',
    jumlah: '',
    referensi: '',
    keterangan: '',
  });

  const [gForm, setGForm] = useState({
    kode: '',
    nama: '',
    alamat: '',
    penanggungJawab: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [g, p, s, m] = await Promise.all([
        listCollection<GudangDoc>('gudang', [], 30),
        listCollection<ProdukDoc>('produk', [], 150),
        listCollection<StokDoc>('stok', [], 150),
        listCollection<StokMutasiDoc>('stok_mutasi', [], 100),
      ]);
      setGudangs(g);
      setProduks(p);
      setStoks(s);
      setMutasis(m.reverse());
    } catch (err) {
      console.error(err);
      showToast('Gagal memuat data gudang & stok.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveMutasi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const prd = produks.find((x) => x.id === mForm.produkId);
    const gdg = gudangs.find((x) => x.id === mForm.gudangId);
    const qty = Math.max(0, Number(mForm.jumlah || 0));
    if (!prd || !gdg) {
      showToast('Pilih produk dan lokasi gudang.', 'error');
      return;
    }

    const stokSebelum = prd.stokTotal;
    let stokSesudah = stokSebelum;
    if (mForm.tipe === 'masuk') stokSesudah = stokSebelum + qty;
    else if (mForm.tipe === 'keluar') stokSesudah = Math.max(0, stokSebelum - qty);
    else if (mForm.tipe === 'opname') stokSesudah = qty;
    else stokSesudah = Math.max(0, stokSebelum);

    setSaving(true);
    try {
      const batch = writeBatch(db);
      const stokDocId = `${gdg.id}_${prd.id}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
      batch.set(doc(db, 'stok', stokDocId), {
        produkId: prd.id,
        produkNama: prd.nama,
        gudangId: gdg.id,
        gudangNama: gdg.nama,
        jumlah: stokSesudah,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'produk', prd.id), {
        stokTotal: stokSesudah,
        updatedAt: serverTimestamp(),
      });
      const mutRef = doc(collection(db, 'stok_mutasi'));
      batch.set(
        mutRef,
        cleanOptionalStrings({
          produkId: prd.id,
          produkNama: prd.nama,
          gudangId: gdg.id,
          gudangNama: gdg.nama,
          tipe: mForm.tipe,
          jumlah: qty,
          stokSebelum,
          stokSesudah,
          referensi: mForm.referensi,
          keterangan: mForm.keterangan,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
        }),
      );
      await batch.commit().catch((err) => handleFirestoreError(err, OperationType.WRITE, 'stok_mutasi'));
      await logAktivitas(profile, 'Gudang', `Stok ${mForm.tipe}`, `${prd.nama}: ${stokSebelum} -> ${stokSesudah}`);
      showToast('Pergerakan stok berhasil dicatat.', 'success');
      setMutasiOpen(false);
      setMForm({ produkId: '', gudangId: '', tipe: 'masuk', jumlah: '', referensi: '', keterangan: '' });
      await loadData();
    } catch (err) {
      console.error(err);
      showToast('Gagal menyimpan mutasi stok.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveGudang = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const ref = doc(collection(db, 'gudang'));
      await setDoc(
        ref,
        cleanOptionalStrings({
          kode: gForm.kode.trim().toUpperCase(),
          nama: gForm.nama.trim(),
          alamat: gForm.alamat,
          penanggungJawab: gForm.penanggungJawab,
          status: 'aktif',
          createdAt: serverTimestamp(),
        }),
      ).catch((err) => handleFirestoreError(err, OperationType.CREATE, 'gudang'));
      await logAktivitas(profile, 'Gudang', 'Tambah Gudang', gForm.nama);
      showToast('Lokasi gudang berhasil ditambahkan.', 'success');
      setGudangOpen(false);
      setGForm({ kode: '', nama: '', alamat: '', penanggungJawab: '' });
      await loadData();
    } catch (err) {
      console.error(err);
      showToast('Gagal menyimpan gudang.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-900 min-h-[140px] flex items-end">
        {!imgErr ? (
          <img
            src={gudangBannerImg}
            alt="Gudang persediaan KIOS KDMP"
            referrerPolicy="no-referrer"
            onError={() => setImgErr(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-900/70 to-transparent" />
        <div className="relative z-10 w-full p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight">05. Gudang dan Stok</h1>
            <p className="text-xs text-slate-200 mt-1">
              Kontrol stok masuk, stok keluar, mutasi antar lokasi, dan stok opname fisik.
            </p>
          </div>
          {canEdit && (
            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setGudangOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/25 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Lokasi Gudang
              </button>
              <button
                type="button"
                onClick={() => {
                  setMForm((f) => ({
                    ...f,
                    produkId: produks[0]?.id || '',
                    gudangId: gudangs[0]?.id || '',
                  }));
                  setMutasiOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Catat Mutasi / Opname
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="inline-flex p-1 bg-slate-100 rounded-lg">
        {(
          [
            ['stok', `Stok Gudang (${stoks.length})`],
            ['mutasi', `Riwayat Mutasi (${mutasis.length})`],
            ['lokasi', `Lokasi Gudang (${gudangs.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
              tab === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'stok' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-5">Produk</th>
                  <th className="py-3 px-4">Lokasi Gudang</th>
                  <th className="py-3 px-5 text-right">Jumlah Tersedia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {loading ? (
                  <tr>
                    <td colSpan={3} className="py-10 text-center text-xs text-slate-500">
                      Memuat persediaan...
                    </td>
                  </tr>
                ) : stoks.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-10 text-center text-xs text-slate-500">
                      Belum ada catatan stok per gudang.
                    </td>
                  </tr>
                ) : (
                  stoks.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-5 font-semibold text-slate-900">{s.produkNama}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{s.gudangNama}</td>
                      <td className="py-3 px-5 text-right font-mono font-bold text-slate-900 tabular-nums">
                        {formatAngka(s.jumlah)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'mutasi' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-5">Produk</th>
                  <th className="py-3 px-4">Gudang</th>
                  <th className="py-3 px-4">Tipe</th>
                  <th className="py-3 px-4 text-right">Qty</th>
                  <th className="py-3 px-4 text-right">Sebelum → Sesudah</th>
                  <th className="py-3 px-5">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {mutasis.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                      Belum ada riwayat mutasi stok.
                    </td>
                  </tr>
                ) : (
                  mutasis.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-5 font-semibold text-slate-900">{m.produkNama}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{m.gudangNama}</td>
                      <td className="py-3 px-4 text-xs font-semibold capitalize">
                        <span
                          className={
                            m.tipe === 'masuk'
                              ? 'text-emerald-700'
                              : m.tipe === 'keluar'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }
                        >
                          {m.tipe}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                        {formatAngka(m.jumlah)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {formatAngka(m.stokSebelum)} → {formatAngka(m.stokSesudah)}
                      </td>
                      <td className="py-3 px-5 text-xs text-slate-600">{m.keterangan || m.referensi || '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === 'lokasi' && (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-5">Kode</th>
                  <th className="py-3 px-4">Nama Gudang</th>
                  <th className="py-3 px-4">Penanggung Jawab</th>
                  <th className="py-3 px-5">Alamat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {gudangs.map((g) => (
                  <tr key={g.id}>
                    <td className="py-3 px-5 font-mono text-xs font-semibold">{g.kode}</td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{g.nama}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{g.penanggungJawab || '-'}</td>
                    <td className="py-3 px-5 text-xs text-slate-600">{g.alamat || '-'}</td>
                  </tr>
                ))}
                {gudangs.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-xs text-slate-500">
                      Belum ada lokasi gudang.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <Modal open={mutasiOpen} onClose={() => setMutasiOpen(false)} title="Catat Mutasi / Stok Opname" size="md">
        <form onSubmit={(e) => void handleSaveMutasi(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Pergerakan *</label>
            <select
              value={mForm.tipe}
              onChange={(e) => setMForm({ ...mForm, tipe: e.target.value as 'masuk' | 'keluar' | 'mutasi' | 'opname' })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="masuk">Stok Masuk (+)</option>
              <option value="keluar">Stok Keluar (-)</option>
              <option value="opname">Stok Opname (Set Nilai Fisik)</option>
              <option value="mutasi">Mutasi Catatan</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Produk *</label>
            <select
              required
              value={mForm.produkId}
              onChange={(e) => setMForm({ ...mForm, produkId: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
            >
              <option value="">Pilih produk...</option>
              {produks.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.kodeBarang} — {p.nama} (Stok: {p.stokTotal})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Lokasi Gudang *</label>
              <select
                required
                value={mForm.gudangId}
                onChange={(e) => setMForm({ ...mForm, gudangId: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                <option value="">Pilih gudang...</option>
                {gudangs.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nama}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {mForm.tipe === 'opname' ? 'Hasil Hitung Fisik *' : 'Jumlah *'}
              </label>
              <input
                type="number"
                required
                min={0}
                value={mForm.jumlah}
                onChange={(e) => setMForm({ ...mForm, jumlah: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Keterangan / Referensi</label>
            <input
              value={mForm.keterangan}
              onChange={(e) => setMForm({ ...mForm, keterangan: e.target.value })}
              placeholder="Contoh: Opname bulanan rak sembako"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setMutasiOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg cursor-pointer">
              Batal
            </button>
            <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-red-700 rounded-lg cursor-pointer">
              {saving ? 'Menyimpan...' : 'Simpan Mutasi'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={gudangOpen} onClose={() => setGudangOpen(false)} title="Tambah Lokasi Gudang" size="sm">
        <form onSubmit={(e) => void handleSaveGudang(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kode Gudang *</label>
            <input required value={gForm.kode} onChange={(e) => setGForm({ ...gForm, kode: e.target.value })} placeholder="GDG-03" className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Gudang *</label>
            <input required value={gForm.nama} onChange={(e) => setGForm({ ...gForm, nama: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Penanggung Jawab</label>
            <input value={gForm.penanggungJawab} onChange={(e) => setGForm({ ...gForm, penanggungJawab: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat</label>
            <input value={gForm.alamat} onChange={(e) => setGForm({ ...gForm, alamat: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setGudangOpen(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg cursor-pointer">Batal</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-semibold text-white bg-red-700 rounded-lg cursor-pointer">Simpan</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
