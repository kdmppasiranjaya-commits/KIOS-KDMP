import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { Minus, Plus, Search, Trash2, ShoppingBag, Barcode } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { listCollection, logAktivitas } from '../lib/kdmpData';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import { ReceiptPreview, type PrintableReceiptData } from '../components/PrintViews';
import {
  formatAngka,
  formatRupiah,
  generateCode,
  todayISO,
  type AnggotaDoc,
  type KategoriDoc,
  type PengaturanDoc,
  type ProdukDoc,
} from '../types/kdmp';

interface CartItem {
  produk: ProdukDoc;
  qty: number;
  diskonItem: number;
}

export function KasirPosModule({ pengaturan }: { pengaturan: PengaturanDoc | null }) {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [produks, setProduks] = useState<ProdukDoc[]>([]);
  const [kategoris, setKategoris] = useState<KategoriDoc[]>([]);
  const [anggotas, setAnggotas] = useState<AnggotaDoc[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [selectedKategori, setSelectedKategori] = useState('semua');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedAnggotaId, setSelectedAnggotaId] = useState('');
  const [diskonGlobal, setDiskonGlobal] = useState(0);
  const [metodeBayar, setMetodeBayar] = useState<'tunai' | 'qris' | 'transfer' | 'simpanan'>('tunai');
  const [uangBayar, setUangBayar] = useState('');
  const [processing, setProcessing] = useState(false);

  const [receipt, setReceipt] = useState<PrintableReceiptData | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [p, k, a] = await Promise.all([
        listCollection<ProdukDoc>('produk', [], 150),
        listCollection<KategoriDoc>('kategori_produk', [], 50),
        listCollection<AnggotaDoc>('anggota', [], 150),
      ]);
      setProduks(p.filter((x) => x.status === 'aktif'));
      setKategoris(k);
      setAnggotas(a.filter((x) => x.status === 'aktif'));
    } catch (err) {
      console.error(err);
      showToast('Gagal memuat katalog kasir.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const addToCart = useCallback(
    (produk: ProdukDoc) => {
      if (produk.stokTotal <= 0) {
        showToast(`Stok "${produk.nama}" sedang habis.`, 'error');
        return;
      }
      setCart((prev) => {
        const existing = prev.find((i) => i.produk.id === produk.id);
        if (existing) {
          if (existing.qty >= produk.stokTotal) {
            showToast(`Jumlah melebihi stok tersedia (${produk.stokTotal}).`, 'error');
            return prev;
          }
          return prev.map((i) => (i.produk.id === produk.id ? { ...i, qty: i.qty + 1 } : i));
        }
        return [...prev, { produk, qty: 1, diskonItem: 0 }];
      });
    },
    [showToast],
  );

  const handleBarcodeEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const code = search.trim().toLowerCase();
    if (!code) return;
    const match = produks.find(
      (p) => (p.barcode && p.barcode.toLowerCase() === code) || p.kodeBarang.toLowerCase() === code,
    );
    if (match) {
      addToCart(match);
      setSearch('');
      showToast(`${match.nama} ditambahkan ke keranjang.`, 'success');
    }
  };

  const subtotal = useMemo(
    () => cart.reduce((acc, i) => acc + Math.max(0, i.produk.hargaJual * i.qty - i.diskonItem), 0),
    [cart],
  );

  const pajakPersen = pengaturan?.pajakPpnPersen || 0;
  const afterDiskon = Math.max(0, subtotal - diskonGlobal);
  const pajak = Math.round((afterDiskon * pajakPersen) / 100);
  const grandTotal = afterDiskon + pajak;
  const bayarNum = metodeBayar === 'tunai' ? Number(uangBayar || 0) : grandTotal;
  const kembalian = Math.max(0, bayarNum - grandTotal);

  const filteredProduks = produks.filter((p) => {
    const matchKat = selectedKategori === 'semua' || p.kategoriId === selectedKategori;
    const q = search.trim().toLowerCase();
    const matchQ =
      !q ||
      p.nama.toLowerCase().includes(q) ||
      p.kodeBarang.toLowerCase().includes(q) ||
      (p.barcode && p.barcode.toLowerCase().includes(q));
    return matchKat && matchQ;
  });

  const handleCheckout = async () => {
    if (!profile) return;
    if (cart.length === 0) {
      showToast('Keranjang masih kosong.', 'error');
      return;
    }
    if (metodeBayar === 'tunai' && bayarNum < grandTotal) {
      showToast('Nominal pembayaran tunai kurang dari total belanja.', 'error');
      return;
    }

    setProcessing(true);
    try {
      const nomorStruk = generateCode('STR');
      const tanggal = todayISO();
      const anggotaObj = anggotas.find((a) => a.id === selectedAnggotaId);
      const penjualanRef = doc(collection(db, 'penjualan'));
      const batch = writeBatch(db);

      const headerPayload: Record<string, unknown> = {
        nomorStruk,
        tanggal,
        kasirId: profile.uid,
        kasirNama: profile.displayName.slice(0, 120),
        subtotal,
        diskon: diskonGlobal,
        pajak,
        grandTotal,
        bayar: bayarNum,
        kembalian,
        metodeBayar,
        status: 'selesai',
        createdAt: serverTimestamp(),
      };
      if (anggotaObj) {
        headerPayload.anggotaId = anggotaObj.id;
        headerPayload.anggotaNama = anggotaObj.namaLengkap;
      }
      batch.set(penjualanRef, headerPayload);

      const receiptItems = cart.map((item) => {
        const lineSubtotal = Math.max(0, item.produk.hargaJual * item.qty - item.diskonItem);
        const detailRef = doc(collection(db, 'penjualan_detail'));
        batch.set(detailRef, {
          penjualanId: penjualanRef.id,
          produkId: item.produk.id,
          produkNama: item.produk.nama,
          ...(item.produk.barcode ? { barcode: item.produk.barcode } : {}),
          qty: item.qty,
          hargaSatuan: item.produk.hargaJual,
          diskonItem: item.diskonItem,
          subtotal: lineSubtotal,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
        });

        const newStock = Math.max(0, item.produk.stokTotal - item.qty);
        batch.update(doc(db, 'produk', item.produk.id), {
          stokTotal: newStock,
          updatedAt: serverTimestamp(),
        });

        const mutasiRef = doc(collection(db, 'stok_mutasi'));
        batch.set(mutasiRef, {
          produkId: item.produk.id,
          produkNama: item.produk.nama,
          gudangId: 'gdg_kios',
          gudangNama: 'Etalase KIOS Depan',
          tipe: 'keluar',
          jumlah: item.qty,
          stokSebelum: item.produk.stokTotal,
          stokSesudah: newStock,
          referensi: nomorStruk,
          keterangan: `Penjualan POS ${nomorStruk}`,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
        });

        return {
          nama: item.produk.nama,
          qty: item.qty,
          hargaSatuan: item.produk.hargaJual,
          diskonItem: item.diskonItem,
          subtotal: lineSubtotal,
        };
      });

      const bayarRef = doc(collection(db, 'pembayaran'));
      batch.set(bayarRef, {
        referensiTipe: 'penjualan',
        referensiId: penjualanRef.id,
        nomorReferensi: nomorStruk,
        jumlah: grandTotal,
        metode: metodeBayar,
        tanggal,
        keterangan: `Pembayaran POS ${anggotaObj ? anggotaObj.namaLengkap : 'Umum'}`,
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
      });

      if (grandTotal > 0) {
        const kasRef = doc(collection(db, 'kas'));
        batch.set(kasRef, {
          nomorBukti: generateCode('KAS'),
          akunTipe: metodeBayar === 'tunai' ? 'kas' : 'bank',
          arah: 'masuk',
          kategori: 'Penjualan KIOS',
          jumlah: grandTotal,
          tanggal,
          keterangan: `Penjualan POS ${nomorStruk}`,
          referensiId: penjualanRef.id,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit().catch((err) => handleFirestoreError(err, OperationType.WRITE, 'penjualan'));
      await logAktivitas(profile, 'Kasir POS', 'Transaksi Penjualan', `${nomorStruk} total ${formatRupiah(grandTotal)}`);

      setReceipt({
        nomorStruk,
        tanggal,
        kasirNama: profile.displayName,
        anggotaNama: anggotaObj?.namaLengkap,
        metodeBayar,
        items: receiptItems,
        subtotal,
        diskon: diskonGlobal,
        pajak,
        grandTotal,
        bayar: bayarNum,
        kembalian,
      });

      setCart([]);
      setDiskonGlobal(0);
      setUangBayar('');
      setSelectedAnggotaId('');
      showToast(`Transaksi ${nomorStruk} berhasil disimpan.`, 'success');
      await loadData();
    } catch (err) {
      console.error(err);
      showToast('Gagal menyelesaikan transaksi penjualan.', 'error');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">03. Kasir / POS</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Scan barcode atau pilih barang untuk transaksi cepat, hitung kembalian, dan cetak struk.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Left: Product Catalog */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Barcode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleBarcodeEnter}
                placeholder="Scan barcode atau ketik nama / kode barang, lalu Enter..."
                className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
              />
            </div>
            <div className="relative sm:w-48">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={selectedKategori}
                onChange={(e) => setSelectedKategori(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              >
                <option value="semua">Semua Kategori</option>
                {kategoris.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.nama}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading ? (
            <div className="bg-white border border-slate-200 rounded-xl py-16 text-center text-xs text-slate-500">
              Memuat katalog barang...
            </div>
          ) : filteredProduks.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl py-16 text-center text-xs text-slate-500">
              Barang tidak ditemukan. Pastikan produk aktif tersedia di modul Produk dan Barang.
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredProduks.map((p) => {
                const inCart = cart.find((c) => c.produk.id === p.id)?.qty || 0;
                const habis = p.stokTotal <= 0;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={habis}
                    onClick={() => addToCart(p)}
                    className={`text-left bg-white border rounded-xl p-4 transition-colors cursor-pointer ${
                      habis
                        ? 'border-slate-200 opacity-55 cursor-not-allowed'
                        : inCart > 0
                          ? 'border-red-600 ring-1 ring-red-600/20'
                          : 'border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {p.kodeBarang}
                      </span>
                      <span
                        className={`text-[11px] font-mono tabular-nums font-medium ${
                          habis ? 'text-red-700' : p.stokTotal <= p.stokMin ? 'text-amber-700' : 'text-slate-500'
                        }`}
                      >
                        Stok {formatAngka(p.stokTotal)}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-slate-900 mt-1.5 line-clamp-2 min-h-[2.5rem]">
                      {p.nama}
                    </div>
                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between">
                      <span className="font-mono text-sm font-bold text-red-700 tabular-nums">
                        {formatRupiah(p.hargaJual)}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {inCart > 0 ? `Di keranjang: ${inCart}` : `/ ${p.satuan}`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Active Cart & Payment */}
        <div className="lg:col-span-5 xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 sticky top-20 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-red-700" />
              <h2 className="text-sm font-bold text-slate-900">Keranjang Belanja</h2>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-xs text-slate-500 hover:text-red-700 cursor-pointer"
              >
                Kosongkan
              </button>
            )}
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
            {cart.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                Klik barang atau scan barcode untuk memulai transaksi.
              </div>
            ) : (
              cart.map((item) => (
                <div key={item.produk.id} className="py-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">{item.produk.nama}</div>
                      <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {formatRupiah(item.produk.hargaJual)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCart((prev) => prev.filter((x) => x.produk.id !== item.produk.id))}
                      className="text-slate-400 hover:text-red-700 cursor-pointer shrink-0"
                      aria-label="Hapus item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center border border-slate-200 rounded-md overflow-hidden">
                      <button
                        type="button"
                        onClick={() =>
                          setCart((prev) =>
                            prev
                              .map((x) =>
                                x.produk.id === item.produk.id ? { ...x, qty: x.qty - 1 } : x,
                              )
                              .filter((x) => x.qty > 0),
                          )
                        }
                        className="px-2 py-1 hover:bg-slate-100 text-slate-700 cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="px-3 py-1 font-mono text-xs font-semibold tabular-nums">
                        {item.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => addToCart(item.produk)}
                        className="px-2 py-1 hover:bg-slate-100 text-slate-700 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                      {formatRupiah(Math.max(0, item.produk.hargaJual * item.qty - item.diskonItem))}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="space-y-3 pt-3 border-t border-slate-200">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Anggota (Opsional)</label>
              <select
                value={selectedAnggotaId}
                onChange={(e) => setSelectedAnggotaId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
              >
                <option value="">Pelanggan Umum</option>
                {anggotas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nomorAnggota} — {a.namaLengkap}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Diskon (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={diskonGlobal || ''}
                  onChange={(e) => setDiskonGlobal(Math.max(0, Number(e.target.value || 0)))}
                  placeholder="0"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Metode Bayar</label>
                <select
                  value={metodeBayar}
                  onChange={(e) =>
                    setMetodeBayar(e.target.value as 'tunai' | 'qris' | 'transfer' | 'simpanan')
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
                >
                  <option value="tunai">Tunai</option>
                  <option value="qris">QRIS</option>
                  <option value="transfer">Transfer</option>
                  <option value="simpanan">Potong Simpanan</option>
                </select>
              </div>
            </div>

            {metodeBayar === 'tunai' && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Uang Diterima (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={uangBayar}
                  onChange={(e) => setUangBayar(e.target.value)}
                  placeholder={String(grandTotal)}
                  className="w-full px-3 py-2 text-sm font-mono font-semibold border border-slate-200 rounded-lg focus:outline-none focus:border-red-600"
                />
                {grandTotal > 0 && (
                  <div className="flex gap-1.5 mt-1.5">
                    {[grandTotal, 50000, 100000].map((val, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setUangBayar(String(val))}
                        className="px-2 py-1 text-[11px] font-mono bg-slate-100 hover:bg-slate-200 text-slate-700 rounded cursor-pointer"
                      >
                        {idx === 0 ? 'Uang Pas' : formatRupiah(val)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs tabular-nums">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono">{formatRupiah(subtotal)}</span>
              </div>
              {diskonGlobal > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Diskon</span>
                  <span className="font-mono">-{formatRupiah(diskonGlobal)}</span>
                </div>
              )}
              {pajakPersen > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>PPN ({pajakPersen}%)</span>
                  <span className="font-mono">{formatRupiah(pajak)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-slate-900 pt-1.5 border-t border-slate-200">
                <span>Total</span>
                <span className="font-mono text-red-700">{formatRupiah(grandTotal)}</span>
              </div>
              {metodeBayar === 'tunai' && Number(uangBayar || 0) >= grandTotal && grandTotal > 0 && (
                <div className="flex justify-between text-xs font-semibold text-emerald-700">
                  <span>Kembalian</span>
                  <span className="font-mono">{formatRupiah(kembalian)}</span>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={processing || cart.length === 0}
              onClick={() => void handleCheckout()}
              className="w-full py-3 bg-red-700 hover:bg-red-800 disabled:opacity-50 text-white text-sm font-bold rounded-lg transition-colors cursor-pointer"
            >
              {processing ? 'Memproses Transaksi...' : 'Bayar & Cetak Struk'}
            </button>
          </div>
        </div>
      </div>

      <Modal
        open={Boolean(receipt)}
        onClose={() => setReceipt(null)}
        title="Struk Pembayaran POS"
        subtitle={receipt?.nomorStruk}
        size="sm"
      >
        {receipt && <ReceiptPreview receipt={receipt} pengaturan={pengaturan} />}
      </Modal>
    </div>
  );
}
