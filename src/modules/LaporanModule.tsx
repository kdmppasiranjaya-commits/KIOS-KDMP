import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend } from 'recharts';
import { listCollection } from '../lib/kdmpData';
import { useToast } from '../components/Toast';
import {
  downloadCSV,
  formatRupiah,
  type KasDoc,
  type PembelianDoc,
  type PengaturanDoc,
  type PenjualanDoc,
  type SimpananDoc,
} from '../types/kdmp';

const PIE_COLORS = ['#B91C1C', '#0F172A', '#D97706', '#64748B'];

export function LaporanModule({ pengaturan }: { pengaturan: PengaturanDoc | null }) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'penjualan' | 'pembelian' | 'keuangan' | 'shu'>('penjualan');
  const [sales, setSales] = useState<PenjualanDoc[]>([]);
  const [purchases, setPurchases] = useState<PembelianDoc[]>([]);
  const [kas, setKas] = useState<KasDoc[]>([]);
  const [simpanan, setSimpanan] = useState<SimpananDoc[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [s, p, k, sm] = await Promise.all([
        listCollection<PenjualanDoc>('penjualan', [], 150).catch(() => []),
        listCollection<PembelianDoc>('pembelian', [], 150).catch(() => []),
        listCollection<KasDoc>('kas', [], 150).catch(() => []),
        listCollection<SimpananDoc>('simpanan', [], 150).catch(() => []),
      ]);
      setSales(s);
      setPurchases(p);
      setKas(k);
      setSimpanan(sm);
    } catch (err) {
      console.error(err);
      showToast('Sebagian laporan gagal dimuat sesuai hak akses Anda.', 'info');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const totalPenjualan = useMemo(() => sales.filter((s) => s.status === 'selesai').reduce((a, b) => a + b.grandTotal, 0), [sales]);
  const totalPembelian = useMemo(() => purchases.filter((p) => p.status !== 'batal').reduce((a, b) => a + b.grandTotal, 0), [purchases]);
  const kasMasuk = useMemo(() => kas.filter((k) => k.arah === 'masuk').reduce((a, b) => a + b.jumlah, 0), [kas]);
  const kasKeluar = useMemo(() => kas.filter((k) => k.arah === 'keluar').reduce((a, b) => a + b.jumlah, 0), [kas]);
  const totalSimpanan = useMemo(() => simpanan.reduce((a, b) => a + (b.arah === 'setor' ? b.jumlah : -b.jumlah), 0), [simpanan]);

  const shuBersih = Math.max(0, totalPenjualan - totalPembelian);
  const pUsaha = pengaturan?.persenShuJasaUsaha ?? 25;
  const pModal = pengaturan?.persenShuJasaModal ?? 20;
  const pCadangan = pengaturan?.persenShuCadangan ?? 25;
  const pPengurus = Math.max(0, 100 - pUsaha - pModal - pCadangan);

  const shuBreakdown = [
    { name: `Jasa Usaha (${pUsaha}%)`, value: Math.round((shuBersih * pUsaha) / 100) },
    { name: `Jasa Modal (${pModal}%)`, value: Math.round((shuBersih * pModal) / 100) },
    { name: `Dana Cadangan (${pCadangan}%)`, value: Math.round((shuBersih * pCadangan) / 100) },
    { name: `Pengurus & Sosial (${pPengurus}%)`, value: Math.round((shuBersih * pPengurus) / 100) },
  ];

  const handleExport = () => {
    if (tab === 'penjualan') {
      downloadCSV(
        'laporan-penjualan-kdmp.csv',
        ['No Struk', 'Tanggal', 'Kasir', 'Pembeli', 'Metode', 'Grand Total'],
        sales.map((s) => [s.nomorStruk, s.tanggal, s.kasirNama, s.anggotaNama || 'Umum', s.metodeBayar, s.grandTotal]),
      );
    } else if (tab === 'pembelian') {
      downloadCSV(
        'laporan-pembelian-kdmp.csv',
        ['No Faktur', 'Tanggal', 'Supplier', 'Status', 'Grand Total'],
        purchases.map((p) => [p.nomorFaktur, p.tanggal, p.supplierNama, p.status, p.grandTotal]),
      );
    } else if (tab === 'keuangan') {
      downloadCSV(
        'laporan-keuangan-kdmp.csv',
        ['No Bukti', 'Tanggal', 'Akun', 'Arah', 'Kategori', 'Keterangan', 'Jumlah'],
        kas.map((k) => [k.nomorBukti, k.tanggal, k.akunTipe, k.arah, k.kategori, k.keterangan, k.jumlah]),
      );
    } else {
      downloadCSV(
        'laporan-shu-kdmp.csv',
        ['Komponen SHU', 'Estimasi Alokasi (IDR)'],
        shuBreakdown.map((b) => [b.name, b.value]),
      );
    }
    showToast('Berkas CSV laporan berhasil diunduh.', 'success');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">10. Laporan & SHU</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Rekapitulasi penjualan, pembelian, arus keuangan, dan estimasi pembagian Sisa Hasil Usaha (SHU).
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak Laporan
          </button>
        </div>
      </div>

      <div className="inline-flex flex-wrap p-1 bg-slate-100 rounded-lg no-print">
        {(
          [
            ['penjualan', 'Penjualan'],
            ['pembelian', 'Pembelian'],
            ['keuangan', 'Keuangan'],
            ['shu', 'Pembagian SHU'],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              tab === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Total Penjualan</div>
          <div className="font-mono text-lg font-bold text-slate-900 tabular-nums mt-1">{formatRupiah(totalPenjualan)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Total Pembelian</div>
          <div className="font-mono text-lg font-bold text-slate-900 tabular-nums mt-1">{formatRupiah(totalPembelian)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Kas Masuk / Keluar</div>
          <div className="font-mono text-sm font-bold text-emerald-700 tabular-nums mt-1">+{formatRupiah(kasMasuk)}</div>
          <div className="font-mono text-xs font-medium text-red-700 tabular-nums">-{formatRupiah(kasKeluar)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Total Simpanan Anggota</div>
          <div className="font-mono text-lg font-bold text-red-700 tabular-nums mt-1">{formatRupiah(totalSimpanan)}</div>
        </div>
      </div>

      {tab === 'shu' ? (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-sm font-bold text-slate-900">Estimasi Pembagian Sisa Hasil Usaha (SHU)</h2>
            <p className="text-xs text-slate-500 mt-0.5 mb-5">
              Dihitung dari selisih pendapatan penjualan terhadap pembelian barang berdasarkan rasio di Pengaturan Sistem.
            </p>
            <div className="divide-y divide-slate-100 text-sm">
              <div className="py-3 flex justify-between font-bold text-slate-900">
                <span>SHU Bruto Estimasi</span>
                <span className="font-mono tabular-nums text-red-700">{formatRupiah(shuBersih)}</span>
              </div>
              {shuBreakdown.map((item) => (
                <div key={item.name} className="py-3 flex justify-between">
                  <span className="text-slate-700">{item.name}</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">{formatRupiah(item.value)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
            <h2 className="text-sm font-bold text-slate-900 mb-3">Proporsi Distribusi SHU</h2>
            {shuBersih > 0 ? (
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={shuBreakdown} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2}>
                      {shuBreakdown.map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => formatRupiah(Number(v))} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center border border-dashed border-slate-200 rounded-lg py-10 px-4 text-center text-xs text-slate-500">
                Belum terdapat surplus penjualan untuk simulasi pembagian SHU.
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            {tab === 'penjualan' && (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 px-5">No. Struk</th>
                    <th className="py-3 px-4">Tanggal</th>
                    <th className="py-3 px-4">Kasir</th>
                    <th className="py-3 px-4">Pembeli</th>
                    <th className="py-3 px-5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[13px]">
                  {loading ? <tr><td colSpan={5} className="py-8 text-center text-xs text-slate-500">Memuat...</td></tr> : sales.length === 0 ? <tr><td colSpan={5} className="py-8 text-center text-xs text-slate-500">Belum ada data penjualan.</td></tr> : sales.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 px-5 font-mono text-xs font-semibold">{s.nomorStruk}</td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums">{s.tanggal}</td>
                      <td className="py-2.5 px-4 text-slate-700">{s.kasirNama}</td>
                      <td className="py-2.5 px-4 text-slate-600">{s.anggotaNama || 'Umum'}</td>
                      <td className="py-2.5 px-5 text-right font-mono font-semibold tabular-nums">{formatRupiah(s.grandTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {tab === 'pembelian' && (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 px-5">No. Faktur</th>
                    <th className="py-3 px-4">Tanggal</th>
                    <th className="py-3 px-4">Supplier</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[13px]">
                  {purchases.length === 0 ? <tr><td colSpan={5} className="py-8 text-center text-xs text-slate-500">Belum ada data pembelian.</td></tr> : purchases.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 px-5 font-mono text-xs font-semibold">{p.nomorFaktur}</td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums">{p.tanggal}</td>
                      <td className="py-2.5 px-4 text-slate-700">{p.supplierNama}</td>
                      <td className="py-2.5 px-4 text-xs capitalize">{p.status}</td>
                      <td className="py-2.5 px-5 text-right font-mono font-semibold tabular-nums">{formatRupiah(p.grandTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {tab === 'keuangan' && (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 px-5">No. Bukti</th>
                    <th className="py-3 px-4">Tanggal</th>
                    <th className="py-3 px-4">Kategori</th>
                    <th className="py-3 px-4">Arah</th>
                    <th className="py-3 px-5 text-right">Jumlah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[13px]">
                  {kas.length === 0 ? <tr><td colSpan={5} className="py-8 text-center text-xs text-slate-500">Belum ada data arus kas.</td></tr> : kas.map((k) => (
                    <tr key={k.id}>
                      <td className="py-2.5 px-5 font-mono text-xs font-semibold">{k.nomorBukti}</td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums">{k.tanggal}</td>
                      <td className="py-2.5 px-4 text-slate-700">{k.kategori}</td>
                      <td className={`py-2.5 px-4 text-xs font-semibold capitalize ${k.arah === 'masuk' ? 'text-emerald-700' : 'text-red-700'}`}>{k.arah}</td>
                      <td className="py-2.5 px-5 text-right font-mono font-semibold tabular-nums">{formatRupiah(k.jumlah)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
