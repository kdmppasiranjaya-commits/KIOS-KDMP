import { useCallback, useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { RefreshCw, Database, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { listCollection, seedInitialCooperativeData, where } from '../lib/kdmpData';
import {
  DEFAULT_ROLES,
  formatAngka,
  formatRupiah,
  type AnggotaDoc,
  type KasDoc,
  type ModuleId,
  type PengaturanDoc,
  type PenjualanDoc,
  type PinjamanDoc,
  type ProdukDoc,
  type SimpananDoc,
} from '../types/kdmp';

interface DashboardProps {
  pengaturan: PengaturanDoc | null;
  onNavigate: (moduleId: ModuleId) => void;
  onConfigUpdated: () => Promise<void>;
}

export function DashboardModule({ pengaturan, onNavigate, onConfigUpdated }: DashboardProps) {
  const { profile, canAccess, hasAnyRole } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const [totalPenjualan, setTotalPenjualan] = useState(0);
  const [jumlahTransaksi, setJumlahTransaksi] = useState(0);
  const [saldoKas, setSaldoKas] = useState(0);
  const [totalSimpanan, setTotalSimpanan] = useState(0);
  const [pinjamanAktif, setPinjamanAktif] = useState(0);
  const [jumlahAnggota, setJumlahAnggota] = useState(0);
  const [totalProduk, setTotalProduk] = useState<number | null>(null);
  const [stokMenipis, setStokMenipis] = useState<ProdukDoc[]>([]);
  const [recentSales, setRecentSales] = useState<PenjualanDoc[]>([]);
  const [chartData, setChartData] = useState<{ label: string; nominal: number }[]>([]);

  const loadSummary = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const isAnggotaOnly = profile.roleId === 'anggota';

      if (isAnggotaOnly) {
        const [smp, pnj, prd] = await Promise.all([
          listCollection<SimpananDoc>('simpanan', [where('userId', '==', profile.uid)], 50),
          listCollection<PinjamanDoc>('pinjaman', [where('userId', '==', profile.uid)], 30),
          listCollection<ProdukDoc>('produk', [where('status', '==', 'aktif')], 30),
        ]);
        const saldoSmp = smp.reduce((acc, x) => acc + (x.arah === 'setor' ? x.jumlah : -x.jumlah), 0);
        const sisaPnj = pnj
          .filter((x) => x.status === 'disetujui')
          .reduce((acc, x) => acc + x.sisaPinjaman, 0);
        setTotalSimpanan(saldoSmp);
        setPinjamanAktif(sisaPnj);
        setStokMenipis(prd.slice(0, 6));
        setLoading(false);
        return;
      }

      const tasks: Promise<void>[] = [];

      if (hasAnyRole(['super_admin', 'ketua', 'bendahara', 'kasir', 'sekretaris'])) {
        tasks.push(
          listCollection<PenjualanDoc>('penjualan', [], 60).then((rows) => {
            const valid = rows.filter((r) => r.status === 'selesai');
            setJumlahTransaksi(valid.length);
            setTotalPenjualan(valid.reduce((acc, r) => acc + r.grandTotal, 0));
            const sorted = [...valid].sort((a, b) => (a.tanggal < b.tanggal ? 1 : -1));
            setRecentSales(sorted.slice(0, 6));

            const byDate = new Map<string, number>();
            valid.forEach((s) => {
              byDate.set(s.tanggal, (byDate.get(s.tanggal) || 0) + s.grandTotal);
            });
            const series = Array.from(byDate.entries())
              .sort(([a], [b]) => (a < b ? -1 : 1))
              .slice(-7)
              .map(([tgl, nominal]) => ({ label: tgl.slice(5), nominal }));
            setChartData(series);
          }),
        );
      }

      if (hasAnyRole(['super_admin', 'ketua', 'bendahara'])) {
        tasks.push(
          listCollection<KasDoc>('kas', [], 100).then((rows) => {
            const net = rows.reduce((acc, r) => acc + (r.arah === 'masuk' ? r.jumlah : -r.jumlah), 0);
            setSaldoKas(net);
          }),
        );
      }

      if (hasAnyRole(['super_admin', 'ketua', 'bendahara', 'sekretaris'])) {
        tasks.push(
          listCollection<SimpananDoc>('simpanan', [], 100).then((rows) => {
            const net = rows.reduce((acc, r) => acc + (r.arah === 'setor' ? r.jumlah : -r.jumlah), 0);
            setTotalSimpanan(net);
          }),
        );
      }

      if (hasAnyRole(['super_admin', 'ketua', 'bendahara', 'pinjaman'])) {
        tasks.push(
          listCollection<PinjamanDoc>('pinjaman', [], 100).then((rows) => {
            const sisa = rows
              .filter((r) => r.status === 'disetujui')
              .reduce((acc, r) => acc + r.sisaPinjaman, 0);
            setPinjamanAktif(sisa);
          }),
        );
      }

      tasks.push(
        listCollection<AnggotaDoc>('anggota', [], 100).then((rows) => {
          setJumlahAnggota(rows.filter((a) => a.status === 'aktif').length);
        }),
      );

      tasks.push(
        listCollection<ProdukDoc>('produk', [], 100).then((rows) => {
          setTotalProduk(rows.length);
          const low = rows.filter((p) => p.status === 'aktif' && p.stokTotal <= p.stokMin);
          setStokMenipis(low);
        }),
      );

      await Promise.all(tasks);
    } catch (err) {
      console.error(err);
      showToast('Sebagian data ringkasan gagal dimuat.', 'error');
    } finally {
      setLoading(false);
    }
  }, [hasAnyRole, profile, showToast]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const handleSeed = async () => {
    if (!profile || profile.roleId !== 'super_admin') return;
    setSeeding(true);
    try {
      const res = await seedInitialCooperativeData(profile);
      if (res.alreadySeeded) {
        showToast('Data awal koperasi sudah pernah diinisialisasi.', 'info');
      } else {
        showToast('Data awal KIOS KDMP berhasil dibuat di Firestore.', 'success');
      }
      await onConfigUpdated();
      await loadSummary();
    } catch (err) {
      console.error(err);
      showToast('Gagal menginisialisasi data awal.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const roleInfo = profile ? DEFAULT_ROLES[profile.roleId] : null;
  const needsSeed =
    profile?.roleId === 'super_admin' && (!pengaturan?.seeded || (!loading && totalProduk === 0));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Selamat Datang, {profile?.displayName}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {roleInfo?.nama} · {pengaturan?.namaKoperasi || 'Koperasi Desa Merah Putih'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {needsSeed && (
            <button
              type="button"
              onClick={() => void handleSeed()}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-2 bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              {seeding ? 'Membuat Data Awal...' : 'Inisialisasi Data Awal'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadSummary()}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
        </div>
      </div>

      {needsSeed && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-sm font-bold text-red-950">Database Firestore Siap Diinisialisasi</h2>
            <p className="text-xs text-red-800 mt-1 leading-relaxed">
              Klik <strong>Inisialisasi Data Awal</strong> untuk mengisi profil koperasi, definisi 9 peran hak akses, 4 kategori produk, 8 barang sembako/pertanian, 2 gudang, 2 supplier, 3 contoh anggota, 8 akun akuntansi, serta saldo kas dan simpanan awal.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleSeed()}
            disabled={seeding}
            className="px-4 py-2.5 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {seeding ? 'Memproses...' : 'Jalankan Sekarang'}
          </button>
        </div>
      )}

      {/* KPI Row */}
      {profile?.roleId === 'anggota' ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">Total Saldo Simpanan Saya</div>
            <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-2">
              {loading ? '...' : formatRupiah(totalSimpanan)}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('simpanan')}
              className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-800 cursor-pointer"
            >
              Lihat Riwayat <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">Sisa Pinjaman Berjalan</div>
            <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-2">
              {loading ? '...' : formatRupiah(pinjamanAktif)}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('pinjaman')}
              className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-800 cursor-pointer"
            >
              Detail Pinjaman <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">Kartu Keanggotaan</div>
            <div className="text-lg font-bold text-slate-900 mt-2">Siap Dicetak</div>
            <button
              type="button"
              onClick={() => onNavigate('anggota')}
              className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-800 cursor-pointer"
            >
              Buka Profil Anggota <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">Total Penjualan POS</div>
            <div className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-2">
              {loading ? '...' : formatRupiah(totalPenjualan)}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
              {formatAngka(jumlahTransaksi)} transaksi selesai
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">Saldo Kas & Bank</div>
            <div className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-2">
              {loading ? '...' : formatRupiah(saldoKas)}
            </div>
            <div className="text-xs text-slate-500 mt-1.5">Posisi kas bersih tercatat</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">Total Simpanan Anggota</div>
            <div className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-2">
              {loading ? '...' : formatRupiah(totalSimpanan)}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
              Pokok, wajib & sukarela
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">Anggota Aktif · Piutang</div>
            <div className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-2">
              {loading ? '...' : `${formatAngka(jumlahAnggota)} Anggota`}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
              Pinjaman: {formatRupiah(pinjamanAktif)}
            </div>
          </div>
        </div>
      )}

      {/* Main Analytics Split */}
      {profile?.roleId !== 'anggota' && (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Tren Penjualan KIOS</h2>
                <p className="text-xs text-slate-500 mt-0.5">Rekap harian transaksi selesai (IDR)</p>
              </div>
              {canAccess('kasir') && (
                <button
                  type="button"
                  onClick={() => onNavigate('kasir')}
                  className="text-xs font-semibold text-red-700 hover:text-red-800 cursor-pointer whitespace-nowrap"
                >
                  Buka Kasir POS
                </button>
              )}
            </div>

            {chartData.length > 0 ? (
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `${Math.round(Number(v) / 1000)}rb`}
                    />
                    <Tooltip
                      formatter={(value) => [formatRupiah(Number(value)), 'Penjualan']}
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #E2E8F0',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="nominal" fill="#B91C1C" radius={[4, 4, 0, 0]} maxBarSize={42} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[260px] flex flex-col items-center justify-center text-center border border-dashed border-slate-200 rounded-lg px-4">
                <p className="text-sm font-medium text-slate-700">Belum ada data penjualan</p>
                <p className="text-xs text-slate-500 mt-1 max-w-xs">
                  Transaksi yang selesai diproses melalui menu Kasir / POS akan tampil sebagai grafik di sini.
                </p>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Peringatan Stok Menipis</h2>
                <p className="text-xs text-slate-500 mt-0.5">Barang di bawah batas minimum</p>
              </div>
              {canAccess('gudang') && (
                <button
                  type="button"
                  onClick={() => onNavigate('gudang')}
                  className="text-xs font-semibold text-red-700 hover:text-red-800 cursor-pointer whitespace-nowrap"
                >
                  Kelola Stok
                </button>
              )}
            </div>

            {stokMenipis.length === 0 ? (
              <div className="flex-1 flex items-center justify-center border border-dashed border-slate-200 rounded-lg py-10 px-4 text-center">
                <p className="text-xs text-slate-500">Seluruh stok barang berada di atas batas minimum.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {stokMenipis.map((p) => (
                  <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">{p.nama}</div>
                      <div className="text-xs text-slate-500 font-mono tabular-nums">
                        {p.kodeBarang} · Min {formatAngka(p.stokMin)} {p.satuan}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className={`font-mono text-sm font-bold tabular-nums ${p.stokTotal === 0 ? 'text-red-700' : 'text-amber-700'}`}>
                        {formatAngka(p.stokTotal)} {p.satuan}
                      </div>
                      <div className={`text-[11px] font-medium ${p.stokTotal === 0 ? 'text-red-700' : 'text-amber-700'}`}>
                        {p.stokTotal === 0 ? 'Stok Habis' : 'Menipis'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Recent Sales Table */}
      {profile?.roleId !== 'anggota' && recentSales.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Transaksi Penjualan Terbaru</h2>
            {canAccess('laporan') && (
              <button
                type="button"
                onClick={() => onNavigate('laporan')}
                className="text-xs font-semibold text-red-700 hover:text-red-800 cursor-pointer"
              >
                Lihat Semua Laporan
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-5">No. Struk</th>
                  <th className="py-2.5 px-4">Tanggal</th>
                  <th className="py-2.5 px-4">Kasir</th>
                  <th className="py-2.5 px-4">Pembeli</th>
                  <th className="py-2.5 px-4">Metode</th>
                  <th className="py-2.5 px-5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13px]">
                {recentSales.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-5 font-mono text-xs font-medium text-slate-900 tabular-nums">
                      {s.nomorStruk}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums">{s.tanggal}</td>
                    <td className="py-2.5 px-4 text-slate-700">{s.kasirNama}</td>
                    <td className="py-2.5 px-4 text-slate-600">{s.anggotaNama || 'Umum'}</td>
                    <td className="py-2.5 px-4 text-xs font-medium text-slate-700 uppercase">{s.metodeBayar}</td>
                    <td className="py-2.5 px-5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      {formatRupiah(s.grandTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
