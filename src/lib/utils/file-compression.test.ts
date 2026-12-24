import { describe, expect, it, vi } from 'vitest';
import {
  CompressionAbortError,
  PdfEncryptedError,
  isCompressibleImageFile,
  isPdfFile,
  prepareFileForUpload,
  prepareFilesForUpload,
} from './file-compression';

const MB = 1024 * 1024;

function makeSizedFile(name: string, sizeBytes: number, type: string): File {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: sizeBytes });
  return file;
}

describe('file type helpers', () => {
  it('detects PDFs by mime or extension', () => {
    expect(isPdfFile(makeSizedFile('contract.pdf', 100, 'application/pdf'))).toBe(true);
    expect(isPdfFile(makeSizedFile('CONTRACT.PDF', 100, ''))).toBe(true);
    expect(isPdfFile(makeSizedFile('scan.jpg', 100, 'image/jpeg'))).toBe(false);
  });

  it('detects compressible images and skips GIFs', () => {
    expect(isCompressibleImageFile(makeSizedFile('photo.jpg', 100, 'image/jpeg'))).toBe(true);
    expect(isCompressibleImageFile(makeSizedFile('scan.png', 100, 'image/png'))).toBe(true);
    expect(isCompressibleImageFile(makeSizedFile('pic.webp', 100, 'image/webp'))).toBe(true);
    expect(isCompressibleImageFile(makeSizedFile('anim.gif', 100, 'image/gif'))).toBe(false);
    expect(isCompressibleImageFile(makeSizedFile('doc.docx', 100, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'))).toBe(false);
  });
});

describe('prepareFileForUpload', () => {
  it('returns small files untouched without running compression', async () => {
    const file = makeSizedFile('small.pdf', 12 * MB, 'application/pdf');
    const compressPdf = vi.fn();

    const outcome = await prepareFileForUpload(file, {
      thresholdMb: 20,
      maxRequestMb: 95,
      compressPdf,
    });

    expect(outcome).toEqual({ status: 'unchanged', file, originalSize: 12 * MB });
    expect(compressPdf).not.toHaveBeenCalled();
  });

  it('compresses PDFs above threshold and returns the smaller file', async () => {
    const original = makeSizedFile('scanned.pdf', 60 * MB, 'application/pdf');
    const shrunk = makeSizedFile('scanned.pdf', 14 * MB, 'application/pdf');
    const compressPdf = vi.fn().mockResolvedValue(shrunk);

    const outcome = await prepareFileForUpload(original, {
      thresholdMb: 20,
      maxRequestMb: 95,
      compressPdf,
    });

    expect(compressPdf).toHaveBeenCalledOnce();
    expect(outcome).toEqual({
      status: 'compressed',
      file: shrunk,
      originalSize: 60 * MB,
      compressedSize: 14 * MB,
    });
  });

  it('compresses large images above threshold', async () => {
    const original = makeSizedFile('scan.png', 28 * MB, 'image/png');
    const shrunk = makeSizedFile('scan.jpg', 3 * MB, 'image/jpeg');
    const compressImage = vi.fn().mockResolvedValue(shrunk);

    const outcome = await prepareFileForUpload(original, {
      thresholdMb: 20,
      maxRequestMb: 95,
      compressImage,
    });

    expect(compressImage).toHaveBeenCalledOnce();
    expect(outcome).toEqual({
      status: 'compressed',
      file: shrunk,
      originalSize: 28 * MB,
      compressedSize: 3 * MB,
    });
  });

  it('keeps the original file if compression produces a larger file that still fits', async () => {
    const original = makeSizedFile('vector.pdf', 25 * MB, 'application/pdf');
    const bloated = makeSizedFile('vector.pdf', 40 * MB, 'application/pdf');
    const compressPdf = vi.fn().mockResolvedValue(bloated);

    const outcome = await prepareFileForUpload(original, {
      thresholdMb: 20,
      maxRequestMb: 95,
      compressPdf,
    });

    expect(outcome).toEqual({
      status: 'unchanged',
      file: original,
      originalSize: 25 * MB,
    });
  });

  it('rejects a PDF that still exceeds maxRequestMb after compression', async () => {
    const original = makeSizedFile('huge-500p.pdf', 280 * MB, 'application/pdf');
    const stillLarge = makeSizedFile('huge-500p.pdf', 110 * MB, 'application/pdf');
    const compressPdf = vi.fn().mockResolvedValue(stillLarge);

    const outcome = await prepareFileForUpload(original, {
      thresholdMb: 20,
      maxRequestMb: 95,
      compressPdf,
    });

    expect(outcome).toEqual({
      status: 'rejected',
      reason: 'too_large',
      fileName: 'huge-500p.pdf',
      originalSize: 280 * MB,
      finalSize: 110 * MB,
      maxRequestMb: 95,
    });
  });

  it('passes through encrypted PDFs under ceiling and rejects encrypted PDFs over ceiling', async () => {
    const compressPdf = vi.fn().mockRejectedValue(new PdfEncryptedError());

    const underCeiling = makeSizedFile('locked-small.pdf', 30 * MB, 'application/pdf');
    const okOutcome = await prepareFileForUpload(underCeiling, {
      thresholdMb: 20,
      maxRequestMb: 95,
      compressPdf,
    });
    expect(okOutcome).toEqual({
      status: 'unchanged',
      file: underCeiling,
      originalSize: 30 * MB,
    });

    const overCeiling = makeSizedFile('locked-huge.pdf', 120 * MB, 'application/pdf');
    const failOutcome = await prepareFileForUpload(overCeiling, {
      thresholdMb: 20,
      maxRequestMb: 95,
      compressPdf,
    });
    expect(failOutcome).toEqual({
      status: 'rejected',
      reason: 'pdf_encrypted_too_large',
      fileName: 'locked-huge.pdf',
      originalSize: 120 * MB,
      finalSize: 120 * MB,
      maxRequestMb: 95,
    });
  });

  it('passes through non-compressible files under ceiling and rejects those over ceiling', async () => {
    const okGif = makeSizedFile('clip.gif', 30 * MB, 'image/gif');
    expect(
      await prepareFileForUpload(okGif, { thresholdMb: 20, maxRequestMb: 95 }),
    ).toEqual({ status: 'unchanged', file: okGif, originalSize: 30 * MB });

    const bigGif = makeSizedFile('huge.gif', 110 * MB, 'image/gif');
    expect(
      await prepareFileForUpload(bigGif, { thresholdMb: 20, maxRequestMb: 95 }),
    ).toEqual({
      status: 'rejected',
      reason: 'non_compressible_too_large',
      fileName: 'huge.gif',
      originalSize: 110 * MB,
      finalSize: 110 * MB,
      maxRequestMb: 95,
    });
  });

  it('returns cancelled when aborted via AbortController', async () => {
    const controller = new AbortController();
    const original = makeSizedFile('contract.pdf', 50 * MB, 'application/pdf');
    const compressPdf = vi.fn().mockImplementation(async () => {
      controller.abort();
      throw new CompressionAbortError();
    });

    const outcome = await prepareFileForUpload(original, {
      thresholdMb: 20,
      maxRequestMb: 95,
      signal: controller.signal,
      compressPdf,
    });

    expect(outcome).toEqual({ status: 'cancelled' });
  });
});

describe('prepareFilesForUpload', () => {
  it('batches files, forwards progress indices, and separates compressed vs rejected', async () => {
    const small = makeSizedFile('a.pdf', 5 * MB, 'application/pdf');
    const bigOk = makeSizedFile('b.pdf', 40 * MB, 'application/pdf');
    const bigOkCompressed = makeSizedFile('b.pdf', 12 * MB, 'application/pdf');
    const tooBig = makeSizedFile('c.pdf', 200 * MB, 'application/pdf');
    const tooBigAfter = makeSizedFile('c.pdf', 105 * MB, 'application/pdf');

    const progressEvents: number[] = [];
    const compressPdf = vi.fn().mockImplementation(async (f: File, opts) => {
      opts.onProgress?.({ fileName: f.name, percent: 50, currentPage: 5, totalPages: 10, dpi: 150 });
      return f.name === 'b.pdf' ? bigOkCompressed : tooBigAfter;
    });

    const result = await prepareFilesForUpload([small, bigOk, tooBig], {
      thresholdMb: 20,
      maxRequestMb: 95,
      compressPdf,
      onProgress: (p) => progressEvents.push(p.fileIndex),
    });

    expect(result.cancelled).toBe(false);
    expect(result.files).toEqual([small, bigOkCompressed]);
    expect(result.compressedSummaries).toEqual([
      { name: 'b.pdf', originalSize: 40 * MB, compressedSize: 12 * MB },
    ]);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0].fileName).toBe('c.pdf');
    expect(progressEvents).toEqual([2, 3]);
  });
});
