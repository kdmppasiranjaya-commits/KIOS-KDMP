import { Printer } from 'lucide-react';
import { formatRupiah, type AnggotaDoc, type PengaturanDoc } from '../types/kdmp';
import logoKdmpImg from '../assets/images/logo_kdmp_emblem_1798780557837.jpg';

export interface PrintableReceiptItem {
  nama: string;
  qty: number;
  hargaSatuan: number;
  diskonItem: number;
  subtotal: number;
}

export interface PrintableReceiptData {
  nomorStruk: string;
  tanggal: string;
  kasirNama: string;
  anggotaNama?: string;
  metodeBayar: string;
  items: PrintableReceiptItem[];
  subtotal: number;
  diskon: number;
  pajak: number;
  grandTotal: number;
  bayar: number;
  kembalian: number;
}

export function ReceiptPreview({
  receipt,
  pengaturan,
}: {
  receipt: PrintableReceiptData;
  pengaturan: PengaturanDoc | null;
}) {
  return (
    <div>
      <div className="max-w-xs mx-auto bg-white border border-slate-200 rounded-lg p-5 font-mono text-xs text-slate-900 print-card">
        <div className="text-center pb-3 border-b border-dashed border-slate-300">
          <div className="font-sans font-bold text-sm text-slate-900">
            {pengaturan?.namaKoperasi || 'KIOS KDMP Merah Putih'}
          </div>
          {pengaturan?.alamat && <div className="text-[11px] text-slate-600 mt-0.5">{pengaturan.alamat}</div>}
          {pengaturan?.telepon && <div className="text-[11px] text-slate-500">Telp: {pengaturan.telepon}</div>}
        </div>

        <div className="py-2.5 border-b border-dashed border-slate-300 space-y-1 text-[11px]">
          <div className="flex justify-between">
            <span>No. Struk</span>
            <span className="font-semibold">{receipt.nomorStruk}</span>
          </div>
          <div className="flex justify-between">
            <span>Tanggal</span>
            <span>{receipt.tanggal}</span>
          </div>
          <div className="flex justify-between">
            <span>Kasir</span>
            <span>{receipt.kasirNama}</span>
          </div>
          <div className="flex justify-between">
            <span>Pembeli</span>
            <span>{receipt.anggotaNama || 'Pelanggan Umum'}</span>
          </div>
          <div className="flex justify-between">
            <span>Metode</span>
            <span className="uppercase">{receipt.metodeBayar}</span>
          </div>
        </div>

        <div className="py-2.5 border-b border-dashed border-slate-300 space-y-2">
          {receipt.items.map((item, idx) => (
            <div key={idx} className="space-y-0.5">
              <div className="font-sans text-[12px] font-medium text-slate-900">{item.nama}</div>
              <div className="flex justify-between text-[11px] text-slate-600 tabular-nums">
                <span>
                  {item.qty} x {formatRupiah(item.hargaSatuan)}
                  {item.diskonItem > 0 ? ` (-${formatRupiah(item.diskonItem)})` : ''}
                </span>
                <span className="text-slate-900 font-medium">{formatRupiah(item.subtotal)}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="py-2.5 space-y-1 text-[11px] tabular-nums border-b border-dashed border-slate-300">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{formatRupiah(receipt.subtotal)}</span>
          </div>
          {receipt.diskon > 0 && (
            <div className="flex justify-between">
              <span>Diskon</span>
              <span>-{formatRupiah(receipt.diskon)}</span>
            </div>
          )}
          {receipt.pajak > 0 && (
            <div className="flex justify-between">
              <span>PPN</span>
              <span>{formatRupiah(receipt.pajak)}</span>
            </div>
          )}
          <div className="flex justify-between font-bold text-sm pt-1.5 text-slate-900">
            <span>Total</span>
            <span>{formatRupiah(receipt.grandTotal)}</span>
          </div>
          <div className="flex justify-between pt-1">
            <span>Bayar</span>
            <span>{formatRupiah(receipt.bayar)}</span>
          </div>
          <div className="flex justify-between">
            <span>Kembalian</span>
            <span>{formatRupiah(receipt.kembalian)}</span>
          </div>
        </div>

        <div className="pt-3 text-center text-[10px] text-slate-500 font-sans leading-relaxed">
          {pengaturan?.footerStruk || 'Terima kasih atas kepercayaan Anda berbelanja di KIOS KDMP.'}
        </div>
      </div>

      <div className="mt-5 flex justify-center no-print">
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-red-700 hover:bg-red-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          Cetak Struk
        </button>
      </div>
    </div>
  );
}

export function MemberCardPreview({
  anggota,
  pengaturan,
}: {
  anggota: AnggotaDoc;
  pengaturan: PengaturanDoc | null;
}) {
  return (
    <div>
      <div className="max-w-md mx-auto rounded-2xl overflow-hidden relative text-white aspect-[1.586/1] p-6 flex flex-col justify-between bg-gradient-to-br from-red-900 via-red-800 to-rose-950 border border-red-950 print-card">
        {/* Subtle geometric songket SVG accent */}
        <svg
          className="absolute right-0 top-0 h-full w-48 opacity-15 pointer-events-none"
          viewBox="0 0 180 260"
          fill="none"
          aria-hidden="true"
        >
          <path d="M90 10L170 90L90 170L10 90L90 10Z" stroke="#FECACA" strokeWidth="1.5" />
          <path d="M90 40L140 90L90 140L40 90L90 40Z" stroke="#FECACA" strokeWidth="1" />
          <path d="M90 110L170 190L90 270L10 190L90 110Z" stroke="#FECACA" strokeWidth="1.5" />
          <circle cx="90" cy="90" r="14" stroke="#FECACA" strokeWidth="1" />
          <circle cx="90" cy="190" r="14" stroke="#FECACA" strokeWidth="1" />
        </svg>

        <div className="relative z-10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={logoKdmpImg}
              alt="Logo KDMP"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover bg-white p-0.5 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[10px] tracking-wider text-red-200 font-medium">
                KARTU ANGGOTA KOPERASI
              </div>
              <div className="text-xs font-bold truncate">
                {pengaturan?.namaKoperasi || 'KIOS KDMP Merah Putih'}
              </div>
            </div>
          </div>
          <div className="text-[11px] font-medium text-red-100 shrink-0 capitalize">
            {anggota.status}
          </div>
        </div>

        <div className="relative z-10 space-y-3">
          <div>
            <div className="text-[10px] text-red-200">Nomor Anggota</div>
            <div className="font-mono text-base font-semibold tracking-wider tabular-nums">
              {anggota.nomorAnggota}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/20">
            <div>
              <div className="text-[10px] text-red-200">Nama Lengkap</div>
              <div className="text-sm font-bold truncate">{anggota.namaLengkap}</div>
            </div>
            <div>
              <div className="text-[10px] text-red-200">Bergabung</div>
              <div className="font-mono text-xs font-medium mt-0.5 tabular-nums">
                {anggota.tanggalGabung}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-5 flex justify-center no-print">
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-red-700 hover:bg-red-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          Cetak Kartu Anggota
        </button>
      </div>
    </div>
  );
}
