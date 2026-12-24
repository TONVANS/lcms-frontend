import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { lo } from '@/lib/i18n/lo';
import { FileDropzone } from './file-dropzone';

const { prepareFilesMock, toastSuccess, toastInfo } = vi.hoisted(() => ({
  prepareFilesMock: vi.fn(),
  toastSuccess: vi.fn(),
  toastInfo: vi.fn(),
}));

vi.mock('@/lib/utils/file-compression', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/utils/file-compression')>();
  return {
    ...actual,
    prepareFilesForUpload: prepareFilesMock,
  };
});

vi.mock('sonner', () => ({
  toast: {
    success: toastSuccess,
    info: toastInfo,
    error: vi.fn(),
  },
}));

const MB = 1024 * 1024;

function makeSizedFile(name: string, sizeBytes: number, type: string): File {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: sizeBytes });
  return file;
}

describe('FileDropzone', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('emits small valid files immediately without running compression', () => {
    const onFilesSelected = vi.fn();
    const onReject = vi.fn();

    render(
      <FileDropzone
        accept=".pdf,.jpg"
        compressThresholdMb={20}
        maxRequestMb={95}
        onFilesSelected={onFilesSelected}
        onReject={onReject}
      />,
    );

    const input = screen.getByLabelText(lo.dropzone.prompt);
    const small = makeSizedFile('contract.pdf', 4 * MB, 'application/pdf');
    fireEvent.change(input, { target: { files: [small] } });

    expect(prepareFilesMock).not.toHaveBeenCalled();
    expect(onFilesSelected).toHaveBeenCalledWith([small]);
    expect(onReject).not.toHaveBeenCalled();
  });

  it('rejects unsupported file extensions immediately', () => {
    const onFilesSelected = vi.fn();
    const onReject = vi.fn();

    render(
      <FileDropzone
        accept=".pdf"
        onFilesSelected={onFilesSelected}
        onReject={onReject}
      />,
    );

    const input = screen.getByLabelText(lo.dropzone.prompt);
    const bad = makeSizedFile('script.exe', 1024, 'application/octet-stream');
    fireEvent.change(input, { target: { files: [bad] } });

    expect(onFilesSelected).not.toHaveBeenCalled();
    expect(onReject).toHaveBeenCalledWith([lo.dropzone.badType('script.exe')]);
  });

  it('shows progress while compressing large PDFs and emits compressed file with toast', async () => {
    const onFilesSelected = vi.fn();
    const compressed = makeSizedFile('scan.pdf', 15 * MB, 'application/pdf');

    let resolveBatch!: (value: unknown) => void;
    prepareFilesMock.mockImplementation((_files, opts) => {
      opts.onProgress?.({
        fileName: 'scan.pdf',
        fileIndex: 1,
        totalFiles: 1,
        percent: 50,
        currentPage: 10,
        totalPages: 20,
        dpi: 150,
      });
      return new Promise((resolve) => {
        resolveBatch = resolve;
      });
    });

    render(
      <FileDropzone
        accept=".pdf"
        compressThresholdMb={20}
        maxRequestMb={95}
        onFilesSelected={onFilesSelected}
      />,
    );

    const input = screen.getByLabelText(lo.dropzone.prompt);
    const large = makeSizedFile('scan.pdf', 65 * MB, 'application/pdf');
    fireEvent.change(input, { target: { files: [large] } });

    expect(await screen.findByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
    expect(screen.getByText(/ໜ້າ 10\/20/)).toBeInTheDocument();
    expect(screen.getByText(/150 DPI/)).toBeInTheDocument();

    resolveBatch({
      files: [compressed],
      compressedSummaries: [
        { name: 'scan.pdf', originalSize: 65 * MB, compressedSize: 15 * MB },
      ],
      rejected: [],
      cancelled: false,
    });

    await waitFor(() => expect(onFilesSelected).toHaveBeenCalledWith([compressed]));
    expect(toastSuccess).toHaveBeenCalledOnce();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('aborts compression when clicking Cancel and does not emit files', async () => {
    const onFilesSelected = vi.fn();

    prepareFilesMock.mockImplementation((_files, opts) => {
      return new Promise((resolve) => {
        opts.signal?.addEventListener('abort', () => {
          resolve({ files: [], compressedSummaries: [], rejected: [], cancelled: true });
        });
      });
    });

    render(
      <FileDropzone
        accept=".pdf"
        compressThresholdMb={20}
        maxRequestMb={95}
        onFilesSelected={onFilesSelected}
      />,
    );

    const input = screen.getByLabelText(lo.dropzone.prompt);
    fireEvent.change(input, {
      target: { files: [makeSizedFile('big.pdf', 50 * MB, 'application/pdf')] },
    });

    const cancelBtn = await screen.findByRole('button', { name: lo.dropzone.cancelCompression });
    fireEvent.click(cancelBtn);

    await waitFor(() => expect(toastInfo).toHaveBeenCalledWith(lo.dropzone.compressionCancelled));
    expect(onFilesSelected).not.toHaveBeenCalled();
  });

  it('calls onReject with localized stillTooLarge message when compressed file remains over ceiling', async () => {
    const onFilesSelected = vi.fn();
    const onReject = vi.fn();

    prepareFilesMock.mockResolvedValue({
      files: [],
      compressedSummaries: [],
      rejected: [
        {
          status: 'rejected',
          reason: 'too_large',
          fileName: 'mega.pdf',
          originalSize: 250 * MB,
          finalSize: 110 * MB,
          maxRequestMb: 95,
        },
      ],
      cancelled: false,
    });

    render(
      <FileDropzone
        accept=".pdf"
        compressThresholdMb={20}
        maxRequestMb={95}
        onFilesSelected={onFilesSelected}
        onReject={onReject}
      />,
    );

    const input = screen.getByLabelText(lo.dropzone.prompt);
    fireEvent.change(input, {
      target: { files: [makeSizedFile('mega.pdf', 250 * MB, 'application/pdf')] },
    });

    await waitFor(() =>
      expect(onReject).toHaveBeenCalledWith([lo.dropzone.stillTooLarge('mega.pdf', '110 MB', 95)]),
    );
    expect(onFilesSelected).not.toHaveBeenCalled();
  });
});
