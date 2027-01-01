import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { cleanOptionalStrings, listCollection, logAktivitas } from '../lib/kdmpData';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import { formatAngka, formatRupiah, type KategoriDoc, type ProdukDoc } from '../types/kdmp';

export function ProdukModule() {
  const { profile, hasAnyRole } = useAuth();
  const { showToast } = useToast();
  const canEdit = hasAnyRole(['super_admin', 'gudang', 'pembelian']);

  const [tab, setTab] = useState<'produk' | 'kategori'>('produk');
  const [produks, setProduks] = useState<ProdukDoc[]>([]);
  const [kategoris, setKategoris] = useState<KategoriDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [produkModal, setProdukModal] = useState(false);
  const [editingProduk, setEditingProduk] = useState<ProdukDoc | null>(null);
  const [kategoriModal, setKategoriModal] = useState(false);
  const [saving, setSaving] = useState(false);

  const [pForm, setPForm] = useState({
    kodeBarang: '',
    barcode: '',
    nama: '',
    kategoriId: '',
    satuan: 'Pcs',
    hargaBeli: '',
    hargaJual: '',
    stokTotal: '0',
    stokMin: '5',
    status: 'aktif' as 'aktif' | 'nonaktif',
  });

  const [kForm, setKForm] = useState({ kode: '', nama: '', deskripsi: '' });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [p, k] = await Promise.all([
        listCollection<ProdukDoc>('produk', [], 150),
        listCollection<KategoriDoc>('kategori_produk', [], 50),
      ]);
      p.sort((a, b) => a.kodeBarang.localeCompare(b.kodeBarang));
      k.sort((a, b) => a.kode.localeCompare(b.kode));
      setProduks(p);
      setKategoris(k);
    } catch (err) {
      console.error(err);
      showToast('Gagal memuat data produk.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreateProduk = () => {
    setEditingProduk(null);
    const seq = String(produks.length + 1).padStart(3, '0');
    setPForm({
      kodeBarang: `BRG-${seq}`,
      barcode: '',
      nama: '',
      kategoriId: kategoris[0]?.id || '',
      satuan: 'Pcs',
      hargaBeli: '',
      hargaJual: '',
      stokTotal: '0',
      stokMin: '5',
      status: 'aktif',
    });
    setProdukModal(true);
  };

  const openEditProduk = (p: ProdukDoc) => {
    setEditingProduk(p);
    setPForm({
      kodeBarang: p.kodeBarang,
      barcode: p.barcode || '',
      nama: p.nama,
      kategoriId: p.kategoriId,
      satuan: p.satuan,
      hargaBeli: String(p.hargaBeli),
      hargaJual: String(p.hargaJual),
      stokTotal: String(p.stokTotal),
      stokMin: String(p.stokMin),
      status: p.status,
    });
    setProdukModal(true);
  };

  const handleSaveProduk = async (e: React.FormEvent) => {
    e.preventDefault();
    const kat = kategoris.find((k) => k.id === pForm.kategoriId);
    if (!kat) {
      showToast('Pilih kategori produk terlebih dahulu.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = cleanOptionalStrings({
        kodeBarang: pForm.kodeBarang.trim().toUpperCase(),
        barcode: pForm.barcode,
        nama: pForm.nama.trim(),
        kategoriId: kat.id,
        kategoriNama: kat.nama,
        satuan: pForm.satuan.trim(),
        hargaBeli: Math.max(0, Number(pForm.hargaBeli || 0)),
        hargaJual: Math.max(0, Number(pForm.hargaJual || 0)),
        stokTotal: Math.max(0, Number(pForm.stokTotal || 0)),
        stokMin: Math.max(0, Number(pForm.stokMin || 0)),
        status: pForm.status,
      });

      if (editingProduk) {
        await updateDoc(doc(db, 'produk', editingProduk.id), {
          ...payload,
          updatedAt: serverTimestamp(),
        }).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `produk/${editingProduk.id}`));
        await logAktivitas(profile, 'Produk', 'Edit Produk', `${pForm.kodeBarang} - ${pForm.nama}`);
        showToast('Produk berhasil diperbarui.', 'success');
      } else {
        const ref = doc(collection(db, 'produk'));
        await setDoc(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((err) => handleFirestoreError(err, OperationType.CREATE, 'produk'));
        await logAktivitas(profile, 'Produk', 'Tambah Produk', `${pForm.kodeBarang} - ${pForm.nama}`);
        showToast('Produk baru berhasil ditambahkan.', 'success');
      }
      setProdukModal(false);
      await loadData();
    } catch (err) {
      console.error(err);
      showToast('Gagal menyimpan produk.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveKategori = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const ref = doc(collection(db, 'kategori_produk'));
      await setDoc(
        ref,
        cleanOptionalStrings({
          kode: kForm.kode.trim().toUpperCase(),
          nama: kForm.nama.trim(),
          deskripsi: kForm.deskripsi,
          createdAt: serverTimestamp(),
        }),
      ).catch((err) => handleFirestoreError(err, OperationType.CREATE, 'kategori_produk'));
      await logAktivitas(profile, 'Produk', 'Tambah Kategori', kForm.nama);
      setKategoriModal(false);
      setKForm({ kode: '', nama: '', deskripsi: '' });
      showToast('Kategori baru berhasil disimpan.', 'success');
      await loadData();
    } catch (err) {
      console.error(err);
      showToast('Gagal menyimpan kategori.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduk = async (p: ProdukDoc) => {
    try {
      await deleteDoc(doc(db, 'produk', p.id)).catch((err) =>
        handleFirestoreError(err, OperationType.DELETE, `produk/${p.id}`),
      );
      await logAktivitas(profile, 'Produk', 'Hapus Produk', `${p.kodeBarang} - ${p.nama}`);
      showToast('Produk dihapus.', 'success');
      await loadData();
    } catch (err) {
      console.error(err);
      showToast('Gagal menghapus produk.', 'error');
    }
  };

  const filtered = produks.filter((p) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      p.nama.toLowerCase().includes(q) ||
      p.kodeBarang.toLowerCase().includes(q) ||
      (p.barcode && p.barcode.toLowerCase().includes(q)) ||
      p.kategoriNama.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">04. Produk dan Barang</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Kelola kode barang, barcode, kategori, harga pokok, dan harga jual KIOS.
          </p>
        </div>
        {canEdit && (
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setKategoriModal(true)}
              className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
            >
              + Kategori
            </button>
            <button
              type="button"
              onClick={openCreateProduk}
              className="inline-flex items-center gap-2 px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Tambah Produk
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setTab('produk')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              tab === 'produk' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Daftar Produk ({produks.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('kategori')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              tab === 'kategori' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Kategori ({kategoris.length})
          </button>
        </div>

        {tab === 'produk' && (
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari produk atau barcode..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
            />
          </div>
        )}
      </div>

      {tab === 'produk' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="py-3 px-5">Kode / Barcode</th>
                  <th className="py-3 px-4">Nama Produk</th>
                  <th className="py-3 px-4">Kategori</th>
                  <th className="py-3 px-4 text-right">Harga Beli</th>
                  <th className="py-3 px-4 text-right">Harga Jual</th>
                  <th className="py-3 px-4 text-right">Stok</th>
                  <th className="py-3 px-4">Status</th>
                  {canEdit && <th className="py-3 px-5 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-xs text-slate-500">
                      Memuat daftar produk...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-xs text-slate-500">
                      Belum ada data produk.
                    </td>
                  </tr>
                ) : (
                  filtered.map((p) => {
                    const low = p.stokTotal <= p.stokMin;
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-5 font-mono text-xs tabular-nums">
                          <div className="font-semibold text-slate-900">{p.kodeBarang}</div>
                          {p.barcode && <div className="text-[11px] text-slate-500">{p.barcode}</div>}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          {p.nama}
                          <div className="text-[11px] font-normal text-slate-500">Satuan: {p.satuan}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-600 text-xs">{p.kategoriNama}</td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {formatRupiah(p.hargaBeli)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {formatRupiah(p.hargaJual)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-bold tabular-nums">
                          <span className={p.stokTotal === 0 ? 'text-red-700' : low ? 'text-amber-700' : 'text-slate-900'}>
                            {formatAngka(p.stokTotal)}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold capitalize">
                          <span className={p.status === 'aktif' ? 'text-emerald-700' : 'text-slate-500'}>
                            {p.status}
                          </span>
                        </td>
                        {canEdit && (
                          <td className="py-3 px-5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openEditProduk(p)}
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteProduk(p)}
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer ml-1"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                <th className="py-3 px-5">Kode</th>
                <th className="py-3 px-4">Nama Kategori</th>
                <th className="py-3 px-4">Deskripsi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[13px]">
              {kategoris.map((k) => (
                <tr key={k.id}>
                  <td className="py-3 px-5 font-mono text-xs font-semibold text-slate-900">{k.kode}</td>
                  <td className="py-3 px-4 font-semibold text-slate-900">{k.nama}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">{k.deskripsi || '-'}</td>
                </tr>
              ))}
              {kategoris.length === 0 && (
                <tr>
                  <td colSpan={3} className="py-8 text-center text-xs text-slate-500">
                    Belum ada kategori produk.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={produkModal}
        onClose={() => setProdukModal(false)}
        title={editingProduk ? 'Edit Produk' : 'Tambah Produk Baru'}
        size="lg"
      >
        <form onSubmit={(e) => void handleSaveProduk(e)} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kode Barang *</label>
              <input
                required
                value={pForm.kodeBarang}
                onChange={(e) => setPForm({ ...pForm, kodeBarang: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Barcode</label>
              <input
                value={pForm.barcode}
                onChange={(e) => setPForm({ ...pForm, barcode: e.target.value })}
                placeholder="899xxxxxxxxxx"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Produk *</label>
              <input
                required
                value={pForm.nama}
                onChange={(e) => setPForm({ ...pForm, nama: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori *</label>
              <select
                required
                value={pForm.kategoriId}
                onChange={(e) => setPForm({ ...pForm, kategoriId: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              >
                <option value="">Pilih Kategori...</option>
                {kategoris.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.nama}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Satuan *</label>
              <input
                required
                value={pForm.satuan}
                onChange={(e) => setPForm({ ...pForm, satuan: e.target.value })}
                placeholder="Pcs, Kg, Botol, Sak"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Harga Beli (Rp) *</label>
              <input
                type="number"
                required
                min={0}
                value={pForm.hargaBeli}
                onChange={(e) => setPForm({ ...pForm, hargaBeli: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Harga Jual (Rp) *</label>
              <input
                type="number"
                required
                min={0}
                value={pForm.hargaJual}
                onChange={(e) => setPForm({ ...pForm, hargaJual: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Stok Saat Ini *</label>
              <input
                type="number"
                required
                min={0}
                value={pForm.stokTotal}
                onChange={(e) => setPForm({ ...pForm, stokTotal: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Stok Minimum *</label>
              <input
                type="number"
                required
                min={0}
                value={pForm.stokMin}
                onChange={(e) => setPForm({ ...pForm, stokMin: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setProdukModal(false)}
              className="px-4 py-2 text-sm font-medium bg-slate-100 text-slate-700 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan Produk'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={kategoriModal} onClose={() => setKategoriModal(false)} title="Tambah Kategori Produk" size="sm">
        <form onSubmit={(e) => void handleSaveKategori(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kode Kategori *</label>
            <input
              required
              value={kForm.kode}
              onChange={(e) => setKForm({ ...kForm, kode: e.target.value })}
              placeholder="KAT-ELK"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Kategori *</label>
            <input
              required
              value={kForm.nama}
              onChange={(e) => setKForm({ ...kForm, nama: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Deskripsi</label>
            <input
              value={kForm.deskripsi}
              onChange={(e) => setKForm({ ...kForm, deskripsi: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setKategoriModal(false)} className="px-4 py-2 text-sm bg-slate-100 rounded-lg cursor-pointer">
              Batal
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-semibold text-white bg-red-700 rounded-lg cursor-pointer">
              Simpan
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
