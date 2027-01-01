import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

export class DriveAuthError extends Error {
  constructor(message = 'Sesi akses Google Drive berakhir. Silakan hubungkan kembali.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export interface DrivePdfFile {
  id: string;
  name: string;
  size: number;
  modifiedTime: string;
  webViewLink?: string;
}

export interface ParsedErdkkRow {
  id: string;
  selected: boolean;
  nik: string;
  namaLengkap: string;
  jenisKelamin: 'L' | 'P';
  alamat: string;
  noTelepon: string;
  pekerjaan: string;
  isDuplicate: boolean;
}

export interface ParsedErdkkResult {
  totalPages: number;
  rows: ParsedErdkkRow[];
  rawPreviewText: string;
  detectedYear?: string;
  detectedPoktan?: string;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function listGoogleDrivePdfs(
  accessToken: string,
  searchQuery = '',
): Promise<DrivePdfFile[]> {
  const escaped = searchQuery.trim().replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const qParts = ["mimeType = 'application/pdf'", 'trashed = false'];
  if (escaped) {
    qParts.push(`name contains '${escaped}'`);
  }
  const params = new URLSearchParams({
    q: qParts.join(' and '),
    fields: 'files(id, name, size, modifiedTime, webViewLink)',
    orderBy: 'modifiedTime desc',
    pageSize: '30',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    throw new DriveAuthError();
  }
  if (!res.ok) {
    throw new Error(`Gagal membaca daftar file Google Drive (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as {
    files?: Array<{
      id: string;
      name: string;
      size?: string;
      modifiedTime?: string;
      webViewLink?: string;
    }>;
  };

  return (data.files || []).map((f) => ({
    id: f.id,
    name: f.name,
    size: Number(f.size || 0),
    modifiedTime: f.modifiedTime || '',
    webViewLink: f.webViewLink,
  }));
}

export async function downloadGoogleDrivePdf(
  accessToken: string,
  fileId: string,
): Promise<ArrayBuffer> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (res.status === 401) {
    throw new DriveAuthError();
  }
  if (!res.ok) {
    throw new Error(`Gagal mengunduh file PDF dari Google Drive (HTTP ${res.status}).`);
  }

  return res.arrayBuffer();
}

function cleanCandidateName(raw: string): string {
  const cleaned = raw
    .replace(/\b\d{1,4}\b(?=\s|$)/g, ' ')
    .replace(/\b(urea|npk|za|sp-?36|organik|phonska|ponska|padi|jagung|kedelai|cabe|cabai|karet|sawit|tebu|kopi|kakao|hortikultura|petani|pemilik|penggarap|sewa|ha|kg|mt|mt1|mt2|mt3|sub|total|jumlah|kec|desa|kel|poktan|gapoktan|rt|rw)\b/gi, ' ')
    .replace(/[^a-zA-Z.'\-\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 120);
}

function extractNameAroundNik(line: string, nik: string): string {
  const nikIndex = line.indexOf(nik);
  if (nikIndex === -1) return '';

  const beforeNik = cleanCandidateName(line.slice(0, nikIndex));
  const afterNik = cleanCandidateName(line.slice(nikIndex + nik.length));

  // Pada tabel ERDKK Indonesia biasanya kolom Nama berada tepat sebelum atau sesudah NIK.
  const beforeWords = beforeNik.split(' ').filter((w) => w.length >= 2);
  if (beforeWords.length >= 1 && beforeNik.length >= 3 && beforeNik.length <= 60) {
    return beforeWords.slice(-4).join(' ');
  }
  const afterWords = afterNik.split(' ').filter((w) => w.length >= 2);
  if (afterWords.length >= 1) {
    return afterWords.slice(0, 4).join(' ');
  }
  return '';
}

function titleCaseIndonesian(input: string): string {
  return input
    .toLowerCase()
    .split(' ')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export async function parseErdkkPdf(
  buffer: ArrayBuffer,
  existingNiks: Set<string>,
): Promise<ParsedErdkkResult> {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const totalPages = pdf.numPages;

  const allLines: string[] = [];

  for (let p = 1; p <= totalPages; p += 1) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();

    const buckets = new Map<number, Array<{ x: number; text: string }>>();
    for (const rawItem of content.items) {
      if (!('str' in rawItem) || !rawItem.str || !rawItem.str.trim()) continue;
      const y = Array.isArray(rawItem.transform) ? Number(rawItem.transform[5] || 0) : 0;
      const x = Array.isArray(rawItem.transform) ? Number(rawItem.transform[4] || 0) : 0;
      const bucketKey = Math.round(y / 3) * 3;
      const arr = buckets.get(bucketKey) || [];
      arr.push({ x, text: rawItem.str.trim() });
      buckets.set(bucketKey, arr);
    }

    const sortedYs = Array.from(buckets.keys()).sort((a, b) => b - a);
    for (const yKey of sortedYs) {
      const items = buckets.get(yKey) || [];
      items.sort((a, b) => a.x - b.x);
      const line = items.map((i) => i.text).join(' ').replace(/\s+/g, ' ').trim();
      if (line) allLines.push(line);
    }
  }

  const fullTextSample = allLines.slice(0, 60).join('\n');

  let detectedYear: string | undefined;
  const yearMatch = fullTextSample.match(/\b(202[0-9]|203[0-5])\b/);
  if (yearMatch) detectedYear = yearMatch[1];

  let detectedPoktan: string | undefined;
  for (const line of allLines.slice(0, 35)) {
    const poktanMatch = line.match(/(?:kelompok\s+tani|poktan|gapoktan)\s*[:\-]?\s*([a-zA-Z0-9\s.'-]{3,60})/i);
    if (poktanMatch && poktanMatch[1]) {
      detectedPoktan = poktanMatch[1].trim().slice(0, 80);
      break;
    }
  }

  const seenNiks = new Set<string>();
  const rows: ParsedErdkkRow[] = [];

  for (let idx = 0; idx < allLines.length; idx += 1) {
    const line = allLines[idx];
    const matches = line.match(/\b\d{16}\b/g);
    if (!matches) continue;

    for (const nik of matches) {
      if (seenNiks.has(nik)) continue;
      seenNiks.add(nik);

      let rawName = extractNameAroundNik(line, nik);
      if (!rawName && idx > 0) {
        const prev = cleanCandidateName(allLines[idx - 1]);
        if (prev.length >= 3 && prev.length <= 50) rawName = prev;
      }

      const phoneMatch = line.match(/\b(08\d{7,12})\b/);
      const isDuplicate = existingNiks.has(nik);

      // Kode digit ke-7 dan ke-8 NIK > 40 menandakan perempuan (standar Dukcapil Indonesia).
      const birthDay = Number(nik.slice(6, 8));
      const jenisKelamin: 'L' | 'P' = birthDay > 40 && birthDay <= 71 ? 'P' : 'L';

      rows.push({
        id: `erdkk_${nik}`,
        selected: !isDuplicate,
        nik,
        namaLengkap: rawName ? titleCaseIndonesian(rawName) : `Petani ${nik.slice(-4)}`,
        jenisKelamin,
        alamat: detectedPoktan ? `Poktan ${detectedPoktan}` : '',
        noTelepon: phoneMatch ? phoneMatch[1] : '',
        pekerjaan: 'Petani',
        isDuplicate,
      });
    }
  }

  return {
    totalPages,
    rows,
    rawPreviewText: allLines.slice(0, 80).join('\n'),
    detectedYear,
    detectedPoktan,
  };
}
