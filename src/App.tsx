/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { Menu } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/Toast';
import { LoginScreen } from './components/LoginScreen';
import { Sidebar } from './components/Sidebar';
import { getPengaturan } from './lib/kdmpData';
import { DEFAULT_ROLES, MENU_ITEMS, type ModuleId, type PengaturanDoc } from './types/kdmp';

import { DashboardModule } from './modules/DashboardModule';
import { AnggotaModule } from './modules/AnggotaModule';
import { KasirPosModule } from './modules/KasirPosModule';
import { ProdukModule } from './modules/ProdukModule';
import { GudangModule } from './modules/GudangModule';
import { PembelianModule } from './modules/PembelianModule';
import { KeuanganModule } from './modules/KeuanganModule';
import { SimpananModule } from './modules/SimpananModule';
import { PinjamanModule } from './modules/PinjamanModule';
import { LaporanModule } from './modules/LaporanModule';
import { PengaturanModule } from './modules/PengaturanModule';

function WorkspaceShell() {
  const { authReady, firebaseUser, profile, canAccess } = useAuth();
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pengaturan, setPengaturan] = useState<PengaturanDoc | null>(null);

  const loadConfig = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      const cfg = await getPengaturan();
      setPengaturan(cfg);
    } catch {
      setPengaturan(null);
    }
  }, [firebaseUser]);

  useEffect(() => {
    if (authReady && firebaseUser) {
      void loadConfig();
    }
  }, [authReady, firebaseUser, loadConfig]);

  useEffect(() => {
    if (profile && !canAccess(activeModule)) {
      setActiveModule('dashboard');
    }
  }, [activeModule, canAccess, profile]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-red-700 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-600">Memuat Sistem KIOS KDMP...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <LoginScreen />;
  }

  const activeMeta = MENU_ITEMS.find((m) => m.id === activeModule) || MENU_ITEMS[0];
  const roleLabel = DEFAULT_ROLES[profile.roleId]?.nama || profile.roleId;
  const namaKoperasi = pengaturan?.namaKoperasi || 'Koperasi Desa Merah Putih';

  const renderModule = () => {
    switch (activeModule) {
      case 'dashboard':
        return <DashboardModule pengaturan={pengaturan} onNavigate={setActiveModule} onConfigUpdated={loadConfig} />;
      case 'anggota':
        return <AnggotaModule pengaturan={pengaturan} />;
      case 'kasir':
        return <KasirPosModule pengaturan={pengaturan} />;
      case 'produk':
        return <ProdukModule />;
      case 'gudang':
        return <GudangModule />;
      case 'pembelian':
        return <PembelianModule />;
      case 'keuangan':
        return <KeuanganModule />;
      case 'simpanan':
        return <SimpananModule />;
      case 'pinjaman':
        return <PinjamanModule />;
      case 'laporan':
        return <LaporanModule pengaturan={pengaturan} />;
      case 'pengaturan':
        return <PengaturanModule pengaturan={pengaturan} onConfigUpdated={loadConfig} />;
      default:
        return <DashboardModule pengaturan={pengaturan} onNavigate={setActiveModule} onConfigUpdated={loadConfig} />;
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <Sidebar
        activeModule={activeModule}
        onSelect={setActiveModule}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        namaKoperasi={namaKoperasi}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
              aria-label="Buka navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">KIOS KDMP</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-semibold text-slate-900 truncate whitespace-nowrap">
                {activeMeta.number}. {activeMeta.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0 text-xs">
            <span className="text-slate-500 hidden md:inline whitespace-nowrap">
              {profile.displayName} <span aria-hidden="true">·</span> {roleLabel}
            </span>
            {canAccess('kasir') && activeModule !== 'kasir' && (
              <button
                type="button"
                onClick={() => setActiveModule('kasir')}
                className="px-3.5 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Buka Kasir POS
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {renderModule()}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <WorkspaceShell />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
