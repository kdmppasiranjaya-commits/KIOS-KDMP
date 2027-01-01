import { useCallback, useEffect, useState } from 'react';
import { collection, doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { Plus, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { cleanOptionalStrings, listCollection, logAktivitas } from '../lib/kdmpData';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import {
  formatRupiah,
  generateCode,
  todayISO,
  type GudangDoc,
  type PembelianDoc,
  type ProdukDoc,
  type SupplierDoc,
} from '../types/kdmp';

interface LineItem {
  produkId: string;
  qty: number;
  hargaSatuan: number;
}

export function PembelianModule() {
  const { profile, hasAnyRole } = useAuth();
  const { showToast } = useToast();
  const canCreate = hasAnyRole(['super_admin', 'pembelian']);

  const [tab, setTab] = useState<'faktur' | 'supplier'>('faktur');
  const [pembelians, setPembelians] = useState<PembelianDoc[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierDoc[]>([]);
  const [produks, setProduks] = useState<ProdukDoc[]>([]);
  const [gudangs, setGudangs] = useState<GudangDoc[]>([]);
  const [loading, setLoading] = useState(true);

  const [fakturModal, setFakturModal] = useState(false);
  const [supplierModal, setSupplierModal] = useState(false);
  const [saving, setSaving] = useState(false);

  const [supForm, setSupForm] = useState({ kode: '', nama: '', kontak: '', noTelepon: '', email: '', alamat: '' });
  const [fForm, setFForm] = useState({
    supplierId: '',
    gudangId: '',
    tanggal: todayISO(),
    diskon: 0,
    metodeBayar: 'tunai' as 'tunai' | 'transfer' | 'tempo',
    status: 'diterima' as 'dipesan' | 'diterima' | 'lunas' | 'batal',
    catatan: '',
  });
  const [lines, setLines] = useState<LineItem[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pb, sp, pr, gd] = await Promise.all([
        listCollection<PembelianDoc>('pembelian', [], 100),
        listCollection<SupplierDoc>('supplier', [], 60),
        listCollection<ProdukDoc>('produk', [], 150),
        listCollection<GudangDoc>('gudang', [], 30),
      ]);
      pb.sort((a, b) => (a.tanggal < b.tanggal ? 1 : -1));
      setPembelians(pb);
      setSuppliers(sp);
      setProduks(pr);
      setGudangs(gd);
    } catch (err) {
      console.error(err);
      showToast('Gagal memuat data pembelian.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openNewFaktur = () => {
    setFForm({
      supplierId: suppliers[0]?.id || '',
      gudangId: gudangs[0]?.id || '',
      tanggal: todayISO(),
      diskon: 0,
      metodeBayar: 'tunai',
      status: 'diterima',
      catatan: '',
    });
    setLines(
      produks[0] ? [{ produkId: produks[0].id, qty: 10, hargaSatuan: produks[0].hargaBeli }] : [],
    );
    setFakturModal(true);
  };

  const totalLines = lines.reduce((acc, l) => acc + l.qty * l.hargaSatuan, 0);
  const grandTotal = Math.max(0, totalLines - fForm.diskon);

  const handleSaveFaktur = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const sup = suppliers.find((s) => s.id === fForm.supplierId);
    const gdg = gudangs.find((g) => g.id === fForm.gudangId);
    if (!sup || !gdg || lines.length === 0) {
      showToast('Lengkapi supplier, gudang, dan minimal 1 item barang.', 'error');
      return;
    }

    setSaving(true);
    try {
      const nomorFaktur = generateCode('PO');
      const pbRef = doc(collection(db, 'pembelian'));
      const batch = writeBatch(db);

      batch.set(
        pbRef,
        cleanOptionalStrings({
          nomorFaktur,
          supplierId: sup.id,
          supplierNama: sup.nama,
          gudangId: gdg.id,
          tanggal: fForm.tanggal,
          total: totalLines,
          diskon: fForm.diskon,
          grandTotal,
          metodeBayar: fForm.metodeBayar,
          status: fForm.status,
          catatan: fForm.catatan,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
        }),
      );

      for (const l of lines) {
        const prd = produks.find((p) => p.id === l.produkId);
        if (!prd || l.qty <= 0) continue;
        const dRef = doc(collection(db, 'pembelian_detail'));
        batch.set(dRef, {
          pembelianId: pbRef.id,
          produkId: prd.id,
          produkNama: prd.nama,
          qty: l.qty,
          hargaSatuan: l.hargaSatuan,
          subtotal: l.qty * l.hargaSatuan,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
        });

        if (fForm.status === 'diterima' || fForm.status === 'lunas') {
          const newStock = prd.stokTotal + l.qty;
          batch.update(doc(db, 'produk', prd.id), {
            stokTotal: newStock,
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(collection(db, 'stok_mutasi')), {
            produkId: prd.id,
            produkNama: prd.nama,
            gudangId: gdg.id,
            gudangNama: gdg.nama,
            tipe: 'masuk',
            jumlah: l.qty,
            stokSebelum: prd.stokTotal,
            stokSesudah: newStock,
            referensi: nomorFaktur,
            keterangan: `Penerimaan pembelian ${nomorFaktur} (${sup.nama})`,
            createdBy: profile.uid,
            createdAt: serverTimestamp(),
          });
        }
      }

      if (fForm.metodeBayar !== 'tempo' && grandTotal > 0) {
        batch.set(doc(collection(db, 'pembayaran')), {
          referensiTipe: 'pembelian',
          referensiId: pbRef.id,
          nomorReferensi: nomorFaktur,
          jumlah: grandTotal,
          metode: fForm.metodeBayar,
          tanggal: fForm.tanggal,
          keterangan: `Pembayaran supplier ${sup.nama}`,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
        });
        batch.set(doc(collection(db, 'kas')), {
          nomorBukti: generateCode('KLR'),
          akunTipe: fForm.metodeBayar === 'tunai' ? 'kas' : 'bank',
          arah: 'keluar',
          kategori: 'Pembelian Barang',
          jumlah: grandTotal,
          tanggal: fForm.tanggal,
          keterangan: `Pembelian ${nomorFaktur} dari ${sup.nama}`,
          referensiId: pbRef.id,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit().catch((err) => handleFirestoreError(err, OperationType.WRITE, 'pembelian'));
      await logAktivitas(profile, 'Pembelian', 'Buat Faktur', `${nomorFaktur} - ${formatRupiah(grandTotal)}`);
      showToast(`Faktur ${nomorFaktur} berhasil disimpan.`, 'success');
      setFakturModal(false);
      await loadData();
    } catch (err) {
      console.error(err);
      showToast('Gagal menyimpan faktur pembelian.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const ref = doc(collection(db, 'supplier'));
      await setDoc(
        ref,
        cleanOptionalStrings({
          kode: supForm.kode.trim().toUpperCase(),
          nama: supForm.nama.trim(),
          kontak: supForm.kontak,
          noTelepon: supForm.noTelepon.trim(),
          email: supForm.email,
          alamat: supForm.alamat.trim(),
          status: 'aktif',
          createdAt: serverTimestamp(),
        }),
      ).catch((err) => handleFirestoreError(err, OperationType.CREATE, 'supplier'));
      await logAktivitas(profile, 'Pembelian', 'Tambah Supplier', supForm.nama);
      showToast('Supplier berhasil ditambahkan.', 'success');
      setSupplierModal(false);
      setSupForm({ kode: '', nama: '', kontak: '', noTelepon: '', email: '', alamat: '' });
      await loadData();
    } catch (err) {
      console.error(err);
      showToast('Gagal menyimpan supplier.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">06. Pembelian Barang</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Kelola pemasok, pesanan pembelian, faktur masuk, dan pembaruan stok otomatis.
          </p>
        </div>
        {canCreate && (
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSupplierModal(true)}
              className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
            >
              + Supplier
            </button>
            <button
              type="button"
              onClick={openNewFaktur}
              className="inline-flex items-center gap-2 px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Buat Faktur Pembelian
            </button>
          </div>
        )}
      </div>

      <div className="inline-flex p-1 bg-slate-100 rounded-lg">
        <button
          type="button"
          onClick={() => setTab('faktur')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
            tab === 'faktur' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Faktur Pembelian ({pembelians.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('supplier')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
            tab === 'supplier' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          Supplier ({suppliers.length})
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'faktur' ? (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-5">No. Faktur</th>
                  <th className="py-3 px-4">Tanggal</th>
                  <th className="py-3 px-4">Supplier</th>
                  <th className="py-3 px-4">Metode</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Grand Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                      Memuat faktur pembelian...
                    </td>
                  </tr>
                ) : pembelians.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                      Belum ada transaksi pembelian.
                    </td>
                  </tr>
                ) : (
                  pembelians.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-5 font-mono text-xs font-semibold text-slate-900">{p.nomorFaktur}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">{p.tanggal}</td>
                      <td className="py-3 px-4 font-medium text-slate-900">{p.supplierNama}</td>
                      <td className="py-3 px-4 text-xs capitalize text-slate-600">{p.metodeBayar}</td>
                      <td className="py-3 px-4 text-xs font-semibold capitalize">
                        <span
                          className={
                            p.status === 'lunas' || p.status === 'diterima'
                              ? 'text-emerald-700'
                              : p.status === 'dipesan'
                                ? 'text-amber-700'
                                : 'text-red-700'
                          }
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right font-mono font-bold text-slate-900 tabular-nums">
                        {formatRupiah(p.grandTotal)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-5">Kode</th>
                  <th className="py-3 px-4">Nama Supplier</th>
                  <th className="py-3 px-4">Kontak</th>
                  <th className="py-3 px-4">No. Telepon</th>
                  <th className="py-3 px-5">Alamat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {suppliers.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 px-5 font-mono text-xs font-semibold">{s.kode}</td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{s.nama}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{s.kontak || '-'}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums">{s.noTelepon}</td>
                    <td className="py-3 px-5 text-xs text-slate-600">{s.alamat}</td>
                  </tr>
                ))}
                {suppliers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-xs text-slate-500">
                      Belum ada data supplier.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <Modal open={fakturModal} onClose={() => setFakturModal(false)} title="Buat Faktur Pembelian Baru" size="xl">
        <form onSubmit={(e) => void handleSaveFaktur(e)} className="space-y-4">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Supplier *</label>
              <select required value={fForm.supplierId} onChange={(e) => setFForm({ ...fForm, supplierId: e.target.value })} className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg">
                <option value="">Pilih...</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.nama}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Gudang Tujuan *</label>
              <select required value={fForm.gudangId} onChange={(e) => setFForm({ ...fForm, gudangId: e.target.value })} className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg">
                <option value="">Pilih...</option>
                {gudangs.map((g) => <option key={g.id} value={g.id}>{g.nama}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal *</label>
              <input type="date" required value={fForm.tanggal} onChange={(e) => setFForm({ ...fForm, tanggal: e.target.value })} className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status & Bayar</label>
              <div className="grid grid-cols-2 gap-1.5">
                <select value={fForm.status} onChange={(e) => setFForm({ ...fForm, status: e.target.value as 'dipesan' | 'diterima' | 'lunas' | 'batal' })} className="px-2 py-2 text-xs bg-white border border-slate-200 rounded-lg">
                  <option value="diterima">Diterima</option>
                  <option value="lunas">Lunas</option>
                  <option value="dipesan">Dipesan</option>
                </select>
                <select value={fForm.metodeBayar} onChange={(e) => setFForm({ ...fForm, metodeBayar: e.target.value as 'tunai' | 'transfer' | 'tempo' })} className="px-2 py-2 text-xs bg-white border border-slate-200 rounded-lg">
                  <option value="tunai">Tunai</option>
                  <option value="transfer">Transfer</option>
                  <option value="tempo">Tempo</option>
                </select>
              </div>
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Rincian Barang</span>
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    { produkId: produks[0]?.id || '', qty: 1, hargaSatuan: produks[0]?.hargaBeli || 0 },
                  ])
                }
                className="text-xs font-semibold text-red-700 hover:text-red-800 cursor-pointer"
              >
                + Tambah Baris
              </button>
            </div>
            {lines.map((l, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={l.produkId}
                  onChange={(e) => {
                    const p = produks.find((x) => x.id === e.target.value);
                    setLines((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, produkId: e.target.value, hargaSatuan: p?.hargaBeli || 0 } : item,
                      ),
                    );
                  }}
                  className="col-span-5 px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                >
                  {produks.map((p) => (
                    <option key={p.id} value={p.id}>{p.nama}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={l.qty}
                  onChange={(e) =>
                    setLines((prev) => prev.map((item, i) => (i === idx ? { ...item, qty: Number(e.target.value || 1) } : item)))
                  }
                  className="col-span-2 px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
                <input
                  type="number"
                  min={0}
                  value={l.hargaSatuan}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, hargaSatuan: Number(e.target.value || 0) } : item)),
                    )
                  }
                  className="col-span-3 px-2.5 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
                <div className="col-span-2 flex items-center justify-end gap-1.5">
                  <span className="font-mono text-[11px] font-semibold tabular-nums truncate">
                    {formatRupiah(l.qty * l.hargaSatuan)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-slate-400 hover:text-red-700 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-3">
              <label className="text-xs text-slate-600">Diskon (Rp)</label>
              <input
                type="number"
                min={0}
                value={fForm.diskon}
                onChange={(e) => setFForm({ ...fForm, diskon: Math.max(0, Number(e.target.value || 0)) })}
                className="w-32 px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div className="text-right">
              <div className="text-xs text-slate-500">Grand Total Faktur</div>
              <div className="font-mono text-lg font-bold text-red-700 tabular-nums">{formatRupiah(grandTotal)}</div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFakturModal(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg cursor-pointer">Batal</button>
            <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-red-700 rounded-lg cursor-pointer">
              {saving ? 'Menyimpan...' : 'Simpan Faktur'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={supplierModal} onClose={() => setSupplierModal(false)} title="Tambah Supplier Baru" size="md">
        <form onSubmit={(e) => void handleSaveSupplier(e)} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kode *</label>
              <input required value={supForm.kode} onChange={(e) => setSupForm({ ...supForm, kode: e.target.value })} placeholder="SUP-003" className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">No. Telepon *</label>
              <input required value={supForm.noTelepon} onChange={(e) => setSupForm({ ...supForm, noTelepon: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Perusahaan / Supplier *</label>
            <input required value={supForm.nama} onChange={(e) => setSupForm({ ...supForm, nama: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Kontak</label>
            <input value={supForm.kontak} onChange={(e) => setSupForm({ ...supForm, kontak: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat *</label>
            <textarea required rows={2} value={supForm.alamat} onChange={(e) => setSupForm({ ...supForm, alamat: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSupplierModal(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg cursor-pointer">Batal</button>
            <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-red-700 rounded-lg cursor-pointer">Simpan Supplier</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
