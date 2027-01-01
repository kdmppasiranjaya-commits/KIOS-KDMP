import { useState } from 'react';
import { LogIn, ShieldCheck, Store, Users, Wallet } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import heroKiosImg from '../assets/images/hero_kios_kdmp_1798780558500.jpg';
import logoKdmpImg from '../assets/images/logo_kdmp_emblem_1798780557837.jpg';

export function LoginScreen() {
  const { loginWithGoogle, loadingAuth, authError } = useAuth();
  const [heroError, setHeroError] = useState(false);
  const [logoError, setLogoError] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 grid lg:grid-cols-12 items-stretch">
      {/* Left Split Visual */}
      <div className="relative lg:col-span-7 bg-slate-900 overflow-hidden min-h-[280px] lg:min-h-screen flex flex-col justify-end">
        {!heroError ? (
          <img
            src={heroKiosImg}
            alt="Suasana modern KIOS KDMP Koperasi Desa Merah Putih"
            referrerPolicy="no-referrer"
            onError={() => setHeroError(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-red-950 via-red-900 to-slate-900" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/45 to-slate-900/20" />

        <div className="relative z-10 p-8 sm:p-12 lg:p-14 max-w-2xl">
          <p className="text-xs font-medium tracking-wider text-red-200 mb-3">
            Koperasi Desa / Kelurahan Merah Putih
          </p>
          <h1
            className="text-3xl sm:text-4xl lg:text-[42px] font-bold text-white leading-[1.15] tracking-tight mb-4"
            style={{ textWrap: 'balance' }}
          >
            Sistem Informasi Koperasi Terpadu dalam Satu Ruang Kerja
          </h1>
          <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-xl mb-8">
            Satukan layanan Kasir POS, manajemen anggota, persediaan gudang, pembelian, simpan pinjam, hingga pembukuan keuangan dan laporan SHU secara transparan.
          </p>

          <div className="grid sm:grid-cols-3 gap-5 pt-6 border-t border-white/20 text-white/90">
            <div>
              <Store className="w-5 h-5 text-red-300 mb-2" />
              <div className="text-sm font-semibold">11 Modul Terpadu</div>
              <div className="text-xs text-slate-300 mt-0.5">POS, Gudang, Pembelian & SHU</div>
            </div>
            <div>
              <Users className="w-5 h-5 text-red-300 mb-2" />
              <div className="text-sm font-semibold">9 Peran Hak Akses</div>
              <div className="text-xs text-slate-300 mt-0.5">Admin hingga Portal Anggota</div>
            </div>
            <div>
              <Wallet className="w-5 h-5 text-red-300 mb-2" />
              <div className="text-sm font-semibold">Akuntansi Rupiah</div>
              <div className="text-xs text-slate-300 mt-0.5">Kas, Bank & Jurnal Umum</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Split Authentication */}
      <div className="lg:col-span-5 bg-white flex flex-col justify-between p-8 sm:p-12 lg:p-14 border-l border-slate-200">
        <div className="flex items-center gap-3">
          {!logoError ? (
            <img
              src={logoKdmpImg}
              alt="Logo KIOS KDMP"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-red-700 text-white flex items-center justify-center font-bold text-sm shrink-0">
              KD
            </div>
          )}
          <span className="text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap">
            KIOS KDMP
          </span>
        </div>

        <div className="my-12 max-w-md w-full mx-auto lg:mx-0">
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight mb-2">
            Masuk ke Sistem
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed mb-8">
            Gunakan akun Google resmi koperasi atau akun anggota Anda untuk mengakses dashboard sesuai hak akses yang ditetapkan pengurus.
          </p>

          {authError && (
            <div className="mb-5 p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 leading-relaxed">
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={() => void loginWithGoogle()}
            disabled={loadingAuth}
            className="w-full flex items-center justify-center gap-3 px-5 py-3.5 bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogIn className="w-4 h-4 shrink-0" />
            {loadingAuth ? 'Menghubungkan ke Google...' : 'Masuk dengan Akun Google'}
          </button>

          <div className="mt-8 pt-6 border-t border-slate-200 space-y-2.5">
            <div className="flex items-start gap-2.5 text-xs text-slate-600">
              <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <span>
                Keamanan data dijamin dengan autentikasi Google dan pembatasan akses per peran pada database Firebase Firestore.
              </span>
            </div>
            <p className="text-xs text-slate-500 pl-6">
              Akun baru otomatis terdaftar sebagai <strong>Anggota</strong> dan dapat diperbarui perannya oleh Super Admin pada menu Pengaturan Sistem.
            </p>
          </div>
        </div>

        <div className="text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-6 border-t border-slate-100">
          <span>KIOS KDMP · Merah Putih</span>
          <span>Bahasa Indonesia · IDR</span>
        </div>
      </div>
    </div>
  );
}
