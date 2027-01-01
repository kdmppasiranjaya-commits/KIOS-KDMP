import { useState } from 'react';
import {
  LayoutDashboard,
  Users,
  ShoppingCart,
  Package,
  Warehouse,
  Truck,
  Landmark,
  PiggyBank,
  HandCoins,
  FileBarChart2,
  Settings,
  LogOut,
  X,
} from 'lucide-react';
import { DEFAULT_ROLES, MENU_ITEMS, type ModuleId } from '../types/kdmp';
import { useAuth } from '../context/AuthContext';
import logoKdmpImg from '../assets/images/logo_kdmp_emblem_1798780557837.jpg';

const MODULE_ICONS: Record<ModuleId, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  anggota: Users,
  kasir: ShoppingCart,
  produk: Package,
  gudang: Warehouse,
  pembelian: Truck,
  keuangan: Landmark,
  simpanan: PiggyBank,
  pinjaman: HandCoins,
  laporan: FileBarChart2,
  pengaturan: Settings,
};

interface SidebarProps {
  activeModule: ModuleId;
  onSelect: (moduleId: ModuleId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  namaKoperasi: string;
}

export function Sidebar({ activeModule, onSelect, mobileOpen, onCloseMobile, namaKoperasi }: SidebarProps) {
  const { profile, canAccess, logout } = useAuth();
  const [logoError, setLogoError] = useState(false);

  const visibleItems = MENU_ITEMS.filter((item) => canAccess(item.id));
  const roleLabel = profile ? DEFAULT_ROLES[profile.roleId]?.nama || profile.roleId : '-';

  const content = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {!logoError ? (
            <img
              src={logoKdmpImg}
              alt="Logo KIOS KDMP"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-red-700 text-white flex items-center justify-center text-xs font-bold shrink-0">
              KD
            </div>
          )}
          <span className="text-base font-extrabold tracking-tight text-slate-900 whitespace-nowrap truncate">
            KIOS KDMP
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          aria-label="Tutup menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-4 py-3 border-b border-slate-100">
        <p className="text-[11px] font-medium text-slate-500 truncate">{namaKoperasi}</p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
        {visibleItems.map((item) => {
          const Icon = MODULE_ICONS[item.id];
          const active = activeModule === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left text-[13px] transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-red-700 text-white font-semibold'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 font-medium'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
              <span className="font-mono text-[11px] tabular-nums shrink-0 opacity-75">
                {item.number}
              </span>
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 shrink-0">
        <div className="px-2.5 py-2 mb-1">
          <div className="text-xs font-semibold text-slate-900 truncate">
            {profile?.displayName || 'Pengguna'}
          </div>
          <div className="text-[11px] text-slate-500 truncate mt-0.5">
            {roleLabel}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          Keluar Akun
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[256px] shrink-0 h-screen sticky top-0 no-print">
        {content}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-slate-900/40" onClick={onCloseMobile} />
          <div className="relative w-[272px] max-w-[85vw] h-full">{content}</div>
        </div>
      )}
    </>
  );
}
