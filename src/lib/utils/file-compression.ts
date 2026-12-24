import { env } from '@/config/env';

const MB = 1024 * 1024;
const PDF_WORKER_SRC = '/workers/pdf.worker.min.mjs';
const MAX_PDF_CANVAS_SIDE = 3200;
const PDF_SAMPLE_MIN_PAGES = 10;
const PDF_ESTIMATE_OVERHEAD = 1.08;

export interface PdfCompressionTier {
  dpi: number;
  quality: number;
}

/**
 * Full-color adaptive PDF compression tiers (never grayscale, so colored stamps
 * and pen signatures stay intact).
 */
export const PDF_COMPRESSION_TIERS: readonly PdfCompressionTier[] = [
  { dpi: 150, quality: 0.78 },
  { dpi: 120, quality: 0.68 },
  { dpi: 96, quality: 0.58 },
] as const;

export interface ImageCompressionTier {
  maxDimension: number;
  quality: number;
}

export const IMAGE_COMPRESSION_TIERS: readonly ImageCompressionTier[] = [
  { maxDimension: 2400, quality: 0.82 },
  { maxDimension: 1920, quality: 0.72 },
  { maxDimension: 1440, quality: 0.6 },
] as const;

export interface FileCompressionProgress {
  fileName: string;
  /** 0..100 */
  percent: number;
  currentPage?: number;
  totalPages?: number;
  dpi?: number;
}

export interface BatchCompressionProgress extends FileCompressionProgress {
  fileIndex: number;
  totalFiles: number;
}

export type FileCompressionOutcome =
  | {
      status: 'unchanged';
      file: File;
      originalSize: number;
    }
  | {
      status: 'compressed';
      file: File;
      originalSize: number;
      compressedSize: number;
    }
  | {
      status: 'rejected';
      reason: 'too_large' | 'non_compressible_too_large' | 'pdf_encrypted_too_large';
      fileName: string;
      originalSize: number;
      finalSize: number;
      maxRequestMb: number;
    }
  | {
      status: 'cancelled';
    };

export type PdfTierCompressor = (
  file: File,
  tier: PdfCompressionTier,
  opts: {
    signal?: AbortSignal;
    onProgress?: (progress: FileCompressionProgress) => void;
  },
) => Promise<File>;

export type ImageTierCompressor = (
  file: File,
  tier: ImageCompressionTier,
  opts: {
    signal?: AbortSignal;
    onProgress?: (progress: FileCompressionProgress) => void;
  },
) => Promise<File>;

export interface PrepareFileOptions {
  thresholdMb?: number;
  maxRequestMb?: number;
  signal?: AbortSignal;
  onProgress?: (progress: FileCompressionProgress) => void;
  /** Internal testing/override hooks. */
  compressPdf?: (
    file: File,
    opts: {
      maxBytes: number;
      signal?: AbortSignal;
      onProgress?: (progress: FileCompressionProgress) => void;
    },
  ) => Promise<File>;
  compressImage?: (
    file: File,
    opts: {
      maxBytes: number;
      signal?: AbortSignal;
      onProgress?: (progress: FileCompressionProgress) => void;
    },
  ) => Promise<File>;
}

export class CompressionAbortError extends Error {
  constructor() {
    super('Compression cancelled');
    this.name = 'CompressionAbortError';
  }
}

export class PdfEncryptedError extends Error {
  constructor() {
    super('PDF is password-protected');
    this.name = 'PdfEncryptedError';
  }
}

export function isAbortError(err: unknown): boolean {
  if (err instanceof CompressionAbortError) return true;
  if (err instanceof DOMException && err.name === 'AbortError') return true;
  return typeof err === 'object' && err !== null && (err as { name?: string }).name === 'AbortError';
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new CompressionAbortError();
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

export function isCompressibleImageFile(file: File): boolean {
  const mime = file.type.toLowerCase();
  if (mime === 'image/gif' || /\.gif$/i.test(file.name)) return false;
  if (mime === 'image/jpeg' || mime === 'image/png' || mime === 'image/webp') return true;
  return /\.(jpe?g|png|webp)$/i.test(file.name);
}

function replaceExtension(fileName: string, newExt: string): string {
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0) return `${fileName}${newExt}`;
  return `${fileName.slice(0, dot)}${newExt}`;
}

async function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Failed to encode canvas as ${mimeType}`));
      },
      mimeType,
      quality,
    );
  });
}

async function renderPdfPageToJpeg(
  page: import('pdfjs-dist').PDFPageProxy,
  canvas: HTMLCanvasElement,
  tier: PdfCompressionTier,
): Promise<{ jpegBytes: Uint8Array; pageWidth: number; pageHeight: number }> {
  const baseViewport = page.getViewport({ scale: 1 });
  const targetScale = tier.dpi / 72;
  const maxSide = Math.max(baseViewport.width, baseViewport.height);
  const cappedScale = maxSide > 0 ? Math.min(targetScale, MAX_PDF_CANVAS_SIDE / maxSide) : targetScale;
  const viewport = page.getViewport({ scale: cappedScale });

  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Unable to acquire 2D canvas context');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  try {
    await page.render({
      canvas,
      viewport,
      background: 'rgb(255,255,255)',
    }).promise;

    const blob = await canvasToBlob(canvas, 'image/jpeg', tier.quality);
    const jpegBytes = new Uint8Array(await blob.arrayBuffer());
    return {
      jpegBytes,
      pageWidth: baseViewport.width,
      pageHeight: baseViewport.height,
    };
  } finally {
    page.cleanup();
    canvas.width = 0;
    canvas.height = 0;
  }
}

function pickSamplePageNumbers(totalPages: number): number[] {
  if (totalPages <= 3) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const mid = Math.ceil(totalPages / 2);
  return [...new Set([1, mid, totalPages])];
}

/**
 * Compresses a PDF in-browser by rendering pages in full color and rebuilding
 * via pdf-lib. Automatically chooses / steps down DPI tiers to fit under `maxBytes`.
 */
export async function compressPdfAdaptive(
  file: File,
  opts: {
    maxBytes: number;
    signal?: AbortSignal;
    onProgress?: (progress: FileCompressionProgress) => void;
    tiers?: readonly PdfCompressionTier[];
  },
): Promise<File> {
  const { maxBytes, signal, onProgress, tiers = PDF_COMPRESSION_TIERS } = opts;
  throwIfAborted(signal);

  onProgress?.({ fileName: file.name, percent: 0 });

  const [pdfjs, { PDFDocument }] = await Promise.all([import('pdfjs-dist'), import('pdf-lib')]);
  throwIfAborted(signal);

  if (pdfjs.GlobalWorkerOptions.workerSrc !== PDF_WORKER_SRC) {
    pdfjs.GlobalWorkerOptions.workerSrc = PDF_WORKER_SRC;
  }

  const sourceBytes = new Uint8Array(await file.arrayBuffer());
  throwIfAborted(signal);

  const loadingTask = pdfjs.getDocument({
    data: sourceBytes.slice(),
  });

  const onAbort = () => {
    void loadingTask.destroy();
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  let pdfDoc: import('pdfjs-dist').PDFDocumentProxy;
  try {
    pdfDoc = await loadingTask.promise;
  } catch (err) {
    signal?.removeEventListener('abort', onAbort);
    if (signal?.aborted) throw new CompressionAbortError();
    if (
      typeof err === 'object' &&
      err !== null &&
      (err as { name?: string }).name === 'PasswordException'
    ) {
      throw new PdfEncryptedError();
    }
    throw err;
  }

  const canvas = document.createElement('canvas');
  let bestFile: File | null = null;

  try {
    const totalPages = pdfDoc.numPages;
    if (totalPages <= 0) return file;

    // For large multi-page PDFs that exceed maxBytes, sample 3 pages to pick
    // the right starting tier so we avoid wasting multiple full-document passes.
    let startTierIndex = 0;
    if (totalPages >= PDF_SAMPLE_MIN_PAGES && file.size > maxBytes * 0.8 && tiers.length > 1) {
      const samplePages = pickSamplePageNumbers(totalPages);
      for (let t = 0; t < tiers.length - 1; t++) {
        throwIfAborted(signal);
        let sampleTotalBytes = 0;
        for (const pageNum of samplePages) {
          throwIfAborted(signal);
          const page = await pdfDoc.getPage(pageNum);
          const rendered = await renderPdfPageToJpeg(page, canvas, tiers[t]);
          sampleTotalBytes += rendered.jpegBytes.byteLength;
          await yieldToMainThread();
        }
        const estimatedTotal = (sampleTotalBytes / samplePages.length) * totalPages * PDF_ESTIMATE_OVERHEAD;
        if (estimatedTotal <= maxBytes) {
          startTierIndex = t;
          break;
        }
        startTierIndex = t + 1;
      }
    }

    for (let t = startTierIndex; t < tiers.length; t++) {
      throwIfAborted(signal);
      const tier = tiers[t];
      const outDoc = await PDFDocument.create();

      for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        throwIfAborted(signal);
        const page = await pdfDoc.getPage(pageNum);
        const { jpegBytes, pageWidth, pageHeight } = await renderPdfPageToJpeg(page, canvas, tier);
        throwIfAborted(signal);

        const embedded = await outDoc.embedJpg(jpegBytes);
        const outPage = outDoc.addPage([pageWidth, pageHeight]);
        outPage.drawImage(embedded, {
          x: 0,
          y: 0,
          width: pageWidth,
          height: pageHeight,
        });

        onProgress?.({
          fileName: file.name,
          percent: Math.min(99, Math.round((pageNum / totalPages) * 100)),
          currentPage: pageNum,
          totalPages,
          dpi: tier.dpi,
        });

        await yieldToMainThread();
      }

      throwIfAborted(signal);
      const savedBytes = await outDoc.save({ useObjectStreams: true });
      const candidate = new File([new Uint8Array(savedBytes)], file.name, {
        type: 'application/pdf',
        lastModified: file.lastModified,
      });

      if (!bestFile || candidate.size < bestFile.size) {
        bestFile = candidate;
      }

      if (candidate.size <= maxBytes) {
        onProgress?.({
          fileName: file.name,
          percent: 100,
          currentPage: totalPages,
          totalPages,
          dpi: tier.dpi,
        });
        return bestFile;
      }
    }

    return bestFile ?? file;
  } finally {
    signal?.removeEventListener('abort', onAbort);
    canvas.width = 0;
    canvas.height = 0;
    await pdfDoc.cleanup().catch(() => undefined);
    await loadingTask.destroy().catch(() => undefined);
  }
}

async function loadImageElement(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      cleanup: () => bitmap.close(),
    };
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image'));
      el.src = url;
    });
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

/**
 * Compresses JPG/PNG/WEBP images in full color using an adaptive dimension &
 * quality ladder. Oversized PNGs are re-encoded as JPEG (with matching `.jpg`
 * filename) so scanned photos shrink dramatically while staying within the
 * backend whitelist.
 */
export async function compressImageAdaptive(
  file: File,
  opts: {
    maxBytes: number;
    signal?: AbortSignal;
    onProgress?: (progress: FileCompressionProgress) => void;
    tiers?: readonly ImageCompressionTier[];
  },
): Promise<File> {
  const { maxBytes, signal, onProgress, tiers = IMAGE_COMPRESSION_TIERS } = opts;
  throwIfAborted(signal);
  onProgress?.({ fileName: file.name, percent: 10 });

  const isWebp = file.type.toLowerCase() === 'image/webp' || /\.webp$/i.test(file.name);
  const outMime = isWebp ? 'image/webp' : 'image/jpeg';
  const outName = isWebp
    ? file.name
    : /\.jpe?g$/i.test(file.name)
      ? file.name
      : replaceExtension(file.name, '.jpg');

  const source = await loadImageElement(file);
  const canvas = document.createElement('canvas');
  let bestFile: File | null = null;

  try {
    for (let i = 0; i < tiers.length; i++) {
      throwIfAborted(signal);
      const tier = tiers[i];
      const longestSide = Math.max(source.width, source.height);
      const scale = longestSide > tier.maxDimension ? tier.maxDimension / longestSide : 1;
      const targetW = Math.max(1, Math.round(source.width * scale));
      const targetH = Math.max(1, Math.round(source.height * scale));

      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d', { alpha: outMime === 'image/webp' });
      if (!ctx) throw new Error('Unable to acquire 2D canvas context');

      if (outMime === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
      }
      source.draw(ctx, targetW, targetH);

      const blob = await canvasToBlob(canvas, outMime, tier.quality);
      throwIfAborted(signal);

      const candidate = new File([blob], outName, {
        type: outMime,
        lastModified: file.lastModified,
      });

      if (!bestFile || candidate.size < bestFile.size) {
        bestFile = candidate;
      }

      onProgress?.({
        fileName: file.name,
        percent: Math.round(((i + 1) / tiers.length) * 100),
      });

      if (candidate.size <= maxBytes && candidate.size < file.size) {
        return bestFile;
      }
    }

    return bestFile ?? file;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    source.cleanup();
  }
}

/**
 * Prepares a single file for upload:
 * - Files <= thresholdMb (and <= maxRequestMb) are returned untouched.
 * - Larger PDFs and images are compressed adaptively in full color.
 * - If compression produces a file larger than or equal to the original, the original is kept.
 * - Files that still exceed maxRequestMb after compression are rejected so they don't hit HTTP 413.
 */
export async function prepareFileForUpload(
  file: File,
  options: PrepareFileOptions = {},
): Promise<FileCompressionOutcome> {
  const thresholdMb = options.thresholdMb ?? env.NEXT_PUBLIC_COMPRESS_THRESHOLD_MB;
  const maxRequestMb = options.maxRequestMb ?? env.NEXT_PUBLIC_MAX_REQUEST_MB;
  const thresholdBytes = thresholdMb * MB;
  const maxBytes = maxRequestMb * MB;
  const { signal, onProgress } = options;

  if (signal?.aborted) return { status: 'cancelled' };

  const pdf = isPdfFile(file);
  const image = !pdf && isCompressibleImageFile(file);

  // Small files pass straight through untouched.
  if (file.size <= thresholdBytes && file.size <= maxBytes) {
    return { status: 'unchanged', file, originalSize: file.size };
  }

  // Non-compressible formats (e.g. GIF, DOC, DOCX)
  if (!pdf && !image) {
    if (file.size <= maxBytes) {
      return { status: 'unchanged', file, originalSize: file.size };
    }
    return {
      status: 'rejected',
      reason: 'non_compressible_too_large',
      fileName: file.name,
      originalSize: file.size,
      finalSize: file.size,
      maxRequestMb,
    };
  }

  try {
    const compressed = pdf
      ? await (options.compressPdf ?? compressPdfAdaptive)(file, { maxBytes, signal, onProgress })
      : await (options.compressImage ?? compressImageAdaptive)(file, {
          maxBytes,
          signal,
          onProgress,
        });

    if (signal?.aborted) return { status: 'cancelled' };

    // Never replace with a larger or equal-sized result.
    const best = compressed.size < file.size ? compressed : file;

    if (best.size > maxBytes) {
      return {
        status: 'rejected',
        reason: 'too_large',
        fileName: file.name,
        originalSize: file.size,
        finalSize: best.size,
        maxRequestMb,
      };
    }

    if (best === file) {
      return { status: 'unchanged', file, originalSize: file.size };
    }

    return {
      status: 'compressed',
      file: best,
      originalSize: file.size,
      compressedSize: best.size,
    };
  } catch (err) {
    if (isAbortError(err) || signal?.aborted) {
      return { status: 'cancelled' };
    }
    if (err instanceof PdfEncryptedError) {
      if (file.size <= maxBytes) {
        return { status: 'unchanged', file, originalSize: file.size };
      }
      return {
        status: 'rejected',
        reason: 'pdf_encrypted_too_large',
        fileName: file.name,
        originalSize: file.size,
        finalSize: file.size,
        maxRequestMb,
      };
    }
    // Graceful fallback: if the original fits within maxBytes, don't block the user.
    if (file.size <= maxBytes) {
      return { status: 'unchanged', file, originalSize: file.size };
    }
    return {
      status: 'rejected',
      reason: 'too_large',
      fileName: file.name,
      originalSize: file.size,
      finalSize: file.size,
      maxRequestMb,
    };
  }
}

export interface PrepareFilesResult {
  files: File[];
  compressedSummaries: Array<{ name: string; originalSize: number; compressedSize: number }>;
  rejected: Array<Extract<FileCompressionOutcome, { status: 'rejected' }>>;
  cancelled: boolean;
}

export async function prepareFilesForUpload(
  files: File[],
  options: Omit<PrepareFileOptions, 'onProgress'> & {
    onProgress?: (progress: BatchCompressionProgress) => void;
  } = {},
): Promise<PrepareFilesResult> {
  const ready: File[] = [];
  const compressedSummaries: PrepareFilesResult['compressedSummaries'] = [];
  const rejected: PrepareFilesResult['rejected'] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const outcome = await prepareFileForUpload(file, {
      ...options,
      onProgress: (p) =>
        options.onProgress?.({
          ...p,
          fileIndex: i + 1,
          totalFiles: files.length,
        }),
    });

    if (outcome.status === 'cancelled') {
      return { files: [], compressedSummaries: [], rejected: [], cancelled: true };
    }
    if (outcome.status === 'unchanged') {
      ready.push(outcome.file);
    } else if (outcome.status === 'compressed') {
      ready.push(outcome.file);
      compressedSummaries.push({
        name: outcome.file.name,
        originalSize: outcome.originalSize,
        compressedSize: outcome.compressedSize,
      });
    } else {
      rejected.push(outcome);
    }
  }

  return { files: ready, compressedSummaries, rejected, cancelled: false };
}
