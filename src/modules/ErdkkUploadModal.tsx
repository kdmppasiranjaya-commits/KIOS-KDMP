import { useCallback, useRef, useState } from 'react';
import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import {
  FileText,
  FolderOpen,
  HardDrive,
  RefreshCw,
  Search,
  Upload,
} from 'lucide-react';
import {
  connectGoogleDrive,
  db,
  getDriveAccessToken,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  downloadGoogleDrivePdf,
  DriveAuthError,
  formatFileSize,
  listGoogleDrivePdfs,
  parseErdkkPdf,
  type DrivePdfFile,
  type ParsedErdkkRow,
} from '../lib/erdkkPdf';
import { cleanOptionalStrings, logAktivitas } from '../lib/kdmpData';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import { todayISO, type AnggotaDoc, type PengaturanDoc } from '../types/kdmp';

interface ErdkkUploadModalProps {
  open: boolean;
  onClose: () => void;
  existingAnggota: AnggotaDoc[];
  pengaturan: PengaturanDoc | null;
  onImported: () => Promise<void>;
}

interface ActiveSourceMeta {
  namaFile: string;
  sumber: 'file_explorer' | 'google_drive';
  driveFileId?: string;
  ukuranBytes: number;
  jumlahHalaman: number;
}

export function ErdkkUploadModal({
  open,
  onClose,
  existingAnggota,
  pengaturan,
  onImported,
}: ErdkkUploadModalProps) {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [sourceTab, setSourceTab] = useState<'explorer' | 'drive'>('explorer');
  const [driveFiles, setDriveFiles] = useState<DrivePdfFile[]>([]);
  const [driveSearch, setDriveSearch] = useState('');
  const [driveConnected, setDriveConnected] = useState(() => Boolean(getDriveAccessToken()));
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);

  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [sourceMeta, setSourceMeta] = useState<ActiveSourceMeta | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedErdkkRow[]>([]);
  const [rawText, setRawText] = useState('');
  const [showRaw, setShowRaw] = useState(false);

  const [defaultAlamat, setDefaultAlamat] = useState(
    pengaturan?.desa ? `Desa ${pengaturan.desa}` : pengaturan?.alamat || 'Desa Pasiran Jaya',
  );
  const [defaultPhone, setDefaultPhone] = useState('08000000000');
  const [poktan, setPoktan] = useState('');
  const [tahun, setTahun] = useState(String(new Date().getFullYear()));
  const [catatan, setCatatan] = useState('');

  const resetPreview = () => {
    setSourceMeta(null);
    setParsedRows([]);
    setRawText('');
    setShowRaw(false);
    setPoktan('');
    setCatatan('');
  };

  const handleClose = () => {
    if (importing) return;
    resetPreview();
    setDriveError(null);
    onClose();
  };

  const existingNiks = new Set(existingAnggota.map((a) => a.nik.trim()));

  const processPdfBuffer = useCallback(
    async (buffer: ArrayBuffer, meta: Omit<ActiveSourceMeta, 'jumlahHalaman'>) => {
      setParsing(true);
      setDriveError(null);
      try {
        const result = await parseErdkkPdf(buffer, existingNiks);
        setSourceMeta({ ...meta, jumlahHalaman: result.totalPages });
        setParsedRows(result.rows);
        setRawText(result.rawPreviewText);
        if (result.detectedYear) setTahun(result.detectedYear);
        if (result.detectedPoktan) setPoktan(result.detectedPoktan);
        if (result.rows.length === 0) {
          showToast(
            'Tidak ditemukan NIK 16 digit yang dapat dibaca otomatis. Cek pratinjau teks PDF (pastikan bukan hasil scan gambar).',
            'info',
          );
          setShowRaw(true);
        } else {
          const baru = result.rows.filter((r) => !r.isDuplicate).length;
          showToast(
            `Berhasil membaca ${result.rows.length} data dari PDF (${baru} anggota baru siap diimpor).`,
            'success',
          );
        }
      } catch (err) {
        console.error(err);
        showToast('File PDF tidak valid atau tidak dapat dibaca.', 'error');
      } finally {
        setParsing(false);
      }
    },
    [existingNiks, showToast],
  );

  const handleLocalFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      showToast('Hanya file berformat PDF (.pdf) yang diperbolehkan.', 'error');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      showToast('Ukuran file PDF maksimal 20 MB.', 'error');
      return;
    }
    const buffer = await file.arrayBuffer();
    await processPdfBuffer(buffer, {
      namaFile: file.name.slice(0, 180),
      sumber: 'file_explorer',
      ukuranBytes: file.size,
    });
  };

  const fetchDrivePdfs = useCallback(
    async (token: string, queryText = '') => {
      setLoadingDrive(true);
      setDriveError(null);
      try {
        const files = await listGoogleDrivePdfs(token, queryText);
        setDriveFiles(files);
        setDriveConnected(true);
      } catch (err) {
        if (err instanceof DriveAuthError) {
          setDriveConnected(false);
          setDriveError(err.message);
        } else {
          setDriveError(err instanceof Error ? err.message : 'Gagal memuat daftar PDF dari Google Drive.');
        }
      } finally {
        setLoadingDrive(false);
      }
    },
    [],
  );

  const handleConnectDrive = async () => {
    setLoadingDrive(true);
    setDriveError(null);
    try {
      const token = await connectGoogleDrive();
      setDriveConnected(true);
      await fetchDrivePdfs(token, driveSearch);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal menghubungkan Google Drive.';
      if (!message.includes('popup-closed-by-user')) {
        setDriveError(message);
      }
      setLoadingDrive(false);
    }
  };

  const handlePickDriveFile = async (file: DrivePdfFile) => {
    const token = getDriveAccessToken();
    if (!token) {
      setDriveConnected(false);
      setDriveError('Silakan hubungkan Google Drive terlebih dahulu.');
      return;
    }
    setParsing(true);
    setDriveError(null);
    try {
      const buffer = await downloadGoogleDrivePdf(token, file.id);
      await processPdfBuffer(buffer, {
        namaFile: file.name.slice(0, 180),
        sumber: 'google_drive',
        driveFileId: file.id,
        ukuranBytes: file.size || buffer.byteLength,
      });
    } catch (err) {
      setParsing(false);
      if (err instanceof DriveAuthError) {
        setDriveConnected(false);
        setDriveError(err.message);
      } else {
        setDriveError(err instanceof Error ? err.message : 'Gagal mengunduh file PDF dari Google Drive.');
      }
    }
  };

  const handleSwitchTab = (next: 'explorer' | 'drive') => {
    setSourceTab(next);
    if (next === 'drive') {
      const token = getDriveAccessToken();
      if (token && driveFiles.length === 0) {
        void fetchDrivePdfs(token, driveSearch);
      } else {
        setDriveConnected(Boolean(token));
      }
    }
  };

  const updateRow = (id: string, patch: Partial<ParsedErdkkRow>) => {
    setParsedRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const toggleAllNew = (checked: boolean) => {
    setParsedRows((prev) => prev.map((r) => (r.isDuplicate ? r : { ...r, selected: checked })));
  };

  const selectedRows = parsedRows.filter((r) => r.selected && !r.isDuplicate);

  const handleImport = async () => {
    if (!profile || !sourceMeta) return;
    if (selectedRows.length === 0 && parsedRows.length > 0) {
      showToast('Pilih minimal satu data anggota baru untuk diimpor.', 'info');
      return;
    }

    const fallbackAlamat = defaultAlamat.trim() || 'Desa Pasiran Jaya';
    const fallbackPhone = defaultPhone.trim().length >= 5 ? defaultPhone.trim() : '08000000000';

    for (const r of selectedRows) {
      if (!/^[0-9]{16}$/.test(r.nik.trim())) {
        showToast(`NIK ${r.nik || '(kosong)'} tidak valid (wajib tepat 16 digit angka).`, 'error');
        return;
      }
      if (r.namaLengkap.trim().length < 2) {
        showToast(`Nama untuk NIK ${r.nik} minimal 2 karakter.`, 'error');
        return;
      }
    }

    setImporting(true);
    try {
      const yearNum = new Date().getFullYear();
      let nextSeq = existingAnggota.length + 1;
      const chunks: ParsedErdkkRow[][] = [];
      for (let i = 0; i < selectedRows.length; i += 350) {
        chunks.push(selectedRows.slice(i, i + 350));
      }

      for (const chunk of chunks) {
        const batch = writeBatch(db);
        for (const r of chunk) {
          const nomorAnggota = `KDMP-${yearNum}-${String(nextSeq).padStart(3, '0')}`;
          nextSeq += 1;
          const ref = doc(collection(db, 'anggota'));
          batch.set(
            ref,
            cleanOptionalStrings({
              nomorAnggota,
              nik: r.nik.trim(),
              namaLengkap: r.namaLengkap.trim().slice(0, 120),
              jenisKelamin: r.jenisKelamin,
              alamat: (r.alamat.trim() || fallbackAlamat).slice(0, 250),
              noTelepon: (r.noTelepon.trim().length >= 5 ? r.noTelepon.trim() : fallbackPhone).slice(0, 25),
              pekerjaan: (r.pekerjaan.trim() || 'Petani').slice(0, 80),
              tanggalGabung: todayISO(),
              status: 'aktif' as const,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
          );
        }
        await batch.commit().catch((err) => handleFirestoreError(err, OperationType.WRITE, 'anggota:erdkk_import'));
      }

      const docRef = doc(collection(db, 'erdkk_dokumen'));
      const docBatch = writeBatch(db);
      docBatch.set(
        docRef,
        cleanOptionalStrings({
          namaFile: sourceMeta.namaFile.slice(0, 180),
          sumber: sourceMeta.sumber,
          driveFileId: sourceMeta.driveFileId,
          ukuranBytes: sourceMeta.ukuranBytes,
          jumlahHalaman: sourceMeta.jumlahHalaman,
          jumlahTerdeteksi: parsedRows.length,
          jumlahDiimpor: selectedRows.length,
          poktan: poktan.trim().slice(0, 120),
          tahun: tahun.trim().slice(0, 10),
          catatan: catatan.trim().slice(0, 250),
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
        }),
      );
      await docBatch.commit().catch((err) => handleFirestoreError(err, OperationType.CREATE, 'erdkk_dokumen'));

      await logAktivitas(
        profile,
        'Anggota',
        'Upload ERDKK PDF',
        `${sourceMeta.namaFile} (${selectedRows.length} diimpor dari ${parsedRows.length} terdeteksi)`,
      );

      showToast(
        selectedRows.length > 0
          ? `${selectedRows.length} anggota dari dokumen ERDKK berhasil diimpor.`
          : 'Dokumen ERDKK berhasil dicatat pada riwayat.',
        'success',
      );
      resetPreview();
      await onImported();
      onClose();
    } catch (err) {
      console.error(err);
      showToast('Gagal menyimpan data impor ERDKK.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const duplicateCount = parsedRows.filter((r) => r.isDuplicate).length;
  const newCount = parsedRows.length - duplicateCount;

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Upload Data ERDKK (PDF)"
      subtitle="Ambil dokumen ERDKK berformat PDF dari File Explorer perangkat atau Google Drive."
      size="xl"
    >
      <div className="space-y-5">
        {!sourceMeta ? (
          <>
            <div className="inline-flex p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => handleSwitchTab('explorer')}
                className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  sourceTab === 'explorer' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                <FolderOpen className="w-3.5 h-3.5" />
                File Explorer (PDF)
              </button>
              <button
                type="button"
                onClick={() => handleSwitchTab('drive')}
                className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  sourceTab === 'drive' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                <HardDrive className="w-3.5 h-3.5" />
                Google Drive
              </button>
            </div>

            {sourceTab === 'explorer' && (
              <div className="border-2 border-dashed border-slate-300 rounded-xl bg-slate-50/70 p-8 text-center space-y-4">
                <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center mx-auto">
                  <Upload className="w-5 h-5 text-red-700" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900">
                    Pilih file PDF ERDKK dari komputer atau HP Anda
                  </p>
                  <p className="text-xs text-slate-500">
                    Format didukung: <span className="font-mono">.pdf</span> (teks dapat diseleksi, maks. 20 MB).
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => void handleLocalFileChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={parsing}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4" />
                  {parsing ? 'Membaca isi PDF...' : 'Pilih File dari Explorer'}
                </button>
              </div>
            )}

            {sourceTab === 'drive' && (
              <div className="space-y-4">
                {driveError && (
                  <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span>{driveError}</span>
                    <button
                      type="button"
                      onClick={() => void handleConnectDrive()}
                      className="px-3 py-1.5 bg-white border border-red-200 text-red-700 font-semibold rounded-md cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      Hubungkan Ulang
                    </button>
                  </div>
                )}

                {!driveConnected ? (
                  <div className="border border-slate-200 rounded-xl bg-slate-50/60 p-8 text-center space-y-4">
                    <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center mx-auto">
                      <HardDrive className="w-5 h-5 text-slate-700" />
                    </div>
                    <div className="max-w-md mx-auto space-y-1">
                      <p className="text-sm font-semibold text-slate-900">Hubungkan Google Drive Anda</p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Dengan izin Anda, aplikasi hanya membaca daftar dan isi file PDF yang Anda pilih dari Google Drive untuk diimpor ke Manajemen Anggota.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={loadingDrive}
                      onClick={() => void handleConnectDrive()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold rounded-lg cursor-pointer shadow-xs"
                    >
                      <svg className="w-4 h-4" viewBox="0 0 48 48" aria-hidden="true">
                        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                      </svg>
                      {loadingDrive ? 'Menghubungkan...' : 'Masuk & Pilih dari Google Drive'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const token = getDriveAccessToken();
                        if (token) void fetchDrivePdfs(token, driveSearch);
                      }}
                      className="flex gap-2"
                    >
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={driveSearch}
                          onChange={(e) => setDriveSearch(e.target.value)}
                          placeholder="Cari nama file PDF ERDKK di Google Drive..."
                          className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={loadingDrive}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loadingDrive ? 'animate-spin' : ''}`} />
                        Cari
                      </button>
                    </form>

                    <div className="border border-slate-200 rounded-xl overflow-hidden max-h-72 overflow-y-auto">
                      {loadingDrive || parsing ? (
                        <div className="p-8 space-y-3">
                          <div className="h-9 bg-slate-100 rounded-lg animate-pulse" />
                          <div className="h-9 bg-slate-100 rounded-lg animate-pulse" />
                          <div className="h-9 bg-slate-100 rounded-lg animate-pulse" />
                        </div>
                      ) : driveFiles.length === 0 ? (
                        <div className="py-10 text-center text-xs text-slate-500">
                          Tidak ada file PDF ditemukan di Google Drive Anda.
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {driveFiles.map((f) => (
                            <div
                              key={f.id}
                              className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50 transition-colors"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <FileText className="w-4 h-4 text-red-700 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-slate-900 truncate">{f.name}</div>
                                  <div className="text-[11px] font-mono text-slate-500">
                                    {formatFileSize(f.size)}
                                    {f.modifiedTime ? ` · ${f.modifiedTime.slice(0, 10)}` : ''}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handlePickDriveFile(f)}
                                className="px-3 py-1.5 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-md cursor-pointer shrink-0 whitespace-nowrap"
                              >
                                Gunakan PDF
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-4">
            {/* Ringkasan Dokumen */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div className="flex items-start gap-3 min-w-0">
                <FileText className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">{sourceMeta.namaFile}</div>
                  <div className="text-xs text-slate-600 font-mono mt-0.5">
                    {sourceMeta.sumber === 'google_drive' ? 'Google Drive' : 'File Explorer'} ·{' '}
                    {formatFileSize(sourceMeta.ukuranBytes)} · {sourceMeta.jumlahHalaman} halaman ·{' '}
                    {newCount} baru / {duplicateCount} sudah terdaftar
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={resetPreview}
                className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
              >
                Ganti File
              </button>
            </div>

            {/* Metadata Default */}
            <div className="grid sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Kelompok Tani (Poktan)</label>
                <input
                  value={poktan}
                  onChange={(e) => setPoktan(e.target.value)}
                  placeholder="Contoh: Sri Rejeki"
                  maxLength={120}
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Tahun ERDKK</label>
                <input
                  value={tahun}
                  onChange={(e) => setTahun(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="2026"
                  maxLength={4}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Alamat Default (jika kosong)</label>
                <input
                  value={defaultAlamat}
                  onChange={(e) => setDefaultAlamat(e.target.value)}
                  maxLength={250}
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">No. HP Default</label>
                <input
                  value={defaultPhone}
                  onChange={(e) => setDefaultPhone(e.target.value)}
                  maxLength={25}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            {/* Tabel Pratinjau Data Terdeteksi */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs">
                <span className="font-semibold text-slate-800">
                  Pratinjau Data Terdeteksi ({parsedRows.length} baris)
                </span>
                <div className="flex items-center gap-3">
                  {newCount > 0 && (
                    <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedRows.length === newCount && newCount > 0}
                        onChange={(e) => toggleAllNew(e.target.checked)}
                      />
                      Pilih semua baru
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowRaw((v) => !v)}
                    className="font-semibold text-red-700 hover:text-red-800 cursor-pointer"
                  >
                    {showRaw ? 'Sembunyikan Teks PDF' : 'Lihat Teks PDF'}
                  </button>
                </div>
              </div>

              {showRaw && (
                <pre className="max-h-40 overflow-y-auto p-3 bg-slate-900 text-slate-100 text-[11px] font-mono whitespace-pre-wrap border-b border-slate-200">
                  {rawText || '(PDF tidak berisi teks yang dapat diseleksi — kemungkinan berupa hasil scan gambar.)'}
                </pre>
              )}

              <div className="max-h-64 overflow-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                      <th className="py-2 px-3 w-8"></th>
                      <th className="py-2 px-2">NIK (16 Digit)</th>
                      <th className="py-2 px-2">Nama Lengkap</th>
                      <th className="py-2 px-2 w-16">JK</th>
                      <th className="py-2 px-2">Alamat / Poktan</th>
                      <th className="py-2 px-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {parsedRows.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          Tidak ada NIK 16 digit yang terbaca otomatis. Anda tetap dapat menyimpan dokumen ini ke riwayat upload ERDKK.
                        </td>
                      </tr>
                    ) : (
                      parsedRows.map((row) => (
                        <tr key={row.id} className={row.isDuplicate ? 'bg-slate-50/70 opacity-70' : ''}>
                          <td className="py-2 px-3">
                            <input
                              type="checkbox"
                              disabled={row.isDuplicate}
                              checked={row.selected && !row.isDuplicate}
                              onChange={(e) => updateRow(row.id, { selected: e.target.checked })}
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              disabled={row.isDuplicate}
                              value={row.nik}
                              maxLength={16}
                              onChange={(e) => updateRow(row.id, { nik: e.target.value.replace(/\D/g, '') })}
                              className="w-36 px-2 py-1 font-mono text-[11px] border border-slate-200 rounded bg-white disabled:bg-slate-100"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              disabled={row.isDuplicate}
                              value={row.namaLengkap}
                              maxLength={120}
                              onChange={(e) => updateRow(row.id, { namaLengkap: e.target.value })}
                              className="w-full min-w-[150px] px-2 py-1 text-xs border border-slate-200 rounded bg-white disabled:bg-slate-100"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <select
                              disabled={row.isDuplicate}
                              value={row.jenisKelamin}
                              onChange={(e) => updateRow(row.id, { jenisKelamin: e.target.value as 'L' | 'P' })}
                              className="px-1.5 py-1 text-xs border border-slate-200 rounded bg-white disabled:bg-slate-100"
                            >
                              <option value="L">L</option>
                              <option value="P">P</option>
                            </select>
                          </td>
                          <td className="py-2 px-2">
                            <input
                              disabled={row.isDuplicate}
                              value={row.alamat}
                              placeholder={defaultAlamat}
                              maxLength={250}
                              onChange={(e) => updateRow(row.id, { alamat: e.target.value })}
                              className="w-full min-w-[140px] px-2 py-1 text-xs border border-slate-200 rounded bg-white disabled:bg-slate-100"
                            />
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap font-semibold">
                            {row.isDuplicate ? (
                              <span className="text-slate-400">Sudah Ada</span>
                            ) : (
                              <span className="text-emerald-700">Baru</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Catatan Dokumen (Opsional)</label>
              <input
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
                maxLength={250}
                placeholder="Contoh: ERDKK Tahap 1 Kecamatan / Desa"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={handleClose}
                disabled={importing}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => void handleImport()}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {importing
                  ? 'Mengimpor...'
                  : selectedRows.length > 0
                    ? `Impor ${selectedRows.length} Anggota Terpilih`
                    : 'Simpan ke Riwayat ERDKK'}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
