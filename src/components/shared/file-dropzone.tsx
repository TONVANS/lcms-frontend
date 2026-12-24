'use client';

import { Loader2, UploadCloud, X } from 'lucide-react';
import { type ChangeEvent, type DragEvent, useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { env } from '@/config/env';
import { lo } from '@/lib/i18n/lo';
import { cn } from '@/lib/utils/cn';
import {
  prepareFilesForUpload,
  type BatchCompressionProgress,
  type FileCompressionOutcome,
} from '@/lib/utils/file-compression';
import { formatBytes } from '@/lib/utils/number';

const MB = 1024 * 1024;

export interface FileDropzoneProps {
  onFilesSelected: (files: File[]) => void;
  onReject?: (messages: string[]) => void;
  accept?: string;
  compressThresholdMb?: number;
  maxRequestMb?: number;
  disabled?: boolean;
  className?: string;
}

function acceptLabel(accept: string): string {
  const exts = accept
    .split(',')
    .map((t) => t.trim())
    .filter((t) => t.startsWith('.'))
    .map((t) => t.slice(1).toUpperCase());
  return [...new Set(exts)].join(', ');
}

function matchesAccept(file: File, accept: string): boolean {
  const tokens = accept
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return true;
  const name = file.name.toLowerCase();
  const mime = file.type.toLowerCase();
  return tokens.some((t) => {
    if (t.startsWith('.')) return name.endsWith(t);
    if (t.endsWith('/*')) return mime.startsWith(t.slice(0, -1));
    return mime === t;
  });
}

function formatRejectionMessage(
  rejected: Extract<FileCompressionOutcome, { status: 'rejected' }>,
): string {
  if (rejected.reason === 'pdf_encrypted_too_large') {
    return lo.dropzone.pdfEncryptedTooLarge(rejected.fileName, rejected.maxRequestMb);
  }
  if (rejected.reason === 'non_compressible_too_large') {
    return lo.dropzone.tooLargeNonCompressible(
      rejected.fileName,
      formatBytes(rejected.finalSize),
      rejected.maxRequestMb,
    );
  }
  return lo.dropzone.stillTooLarge(
    rejected.fileName,
    formatBytes(rejected.finalSize),
    rejected.maxRequestMb,
  );
}

export function FileDropzone({
  onFilesSelected,
  onReject,
  accept = '.pdf,.doc,.docx,.jpg,.jpeg,.png',
  compressThresholdMb = env.NEXT_PUBLIC_COMPRESS_THRESHOLD_MB,
  maxRequestMb = env.NEXT_PUBLIC_MAX_REQUEST_MB,
  disabled = false,
  className,
}: FileDropzoneProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [progress, setProgress] = useState<BatchCompressionProgress | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const hintId = useId();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const isCompressing = progress !== null;
  const isLocked = disabled || isCompressing;

  const handleFiles = async (files: File[]) => {
    if (files.length === 0 || isCompressing) return;

    const accepted: File[] = [];
    const rejectedMessages: string[] = [];
    for (const file of files) {
      if (!matchesAccept(file, accept)) {
        rejectedMessages.push(lo.dropzone.badType(file.name));
      } else {
        accepted.push(file);
      }
    }

    if (accepted.length === 0) {
      if (rejectedMessages.length > 0) onReject?.(rejectedMessages);
      return;
    }

    const thresholdBytes = compressThresholdMb * MB;
    const maxBytes = maxRequestMb * MB;
    const needsProcessing = accepted.some((f) => f.size > thresholdBytes || f.size > maxBytes);

    if (!needsProcessing) {
      if (rejectedMessages.length > 0) onReject?.(rejectedMessages);
      onFilesSelected(accepted);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setProgress({
      fileName: accepted[0].name,
      fileIndex: 1,
      totalFiles: accepted.length,
      percent: 0,
    });

    try {
      const result = await prepareFilesForUpload(accepted, {
        thresholdMb: compressThresholdMb,
        maxRequestMb,
        signal: controller.signal,
        onProgress: (p) => {
          if (mountedRef.current) setProgress(p);
        },
      });

      if (!mountedRef.current) return;

      if (result.cancelled) {
        toast.info(lo.dropzone.compressionCancelled);
        return;
      }

      for (const summary of result.compressedSummaries) {
        toast.success(
          lo.dropzone.compressedSummary(
            summary.name,
            formatBytes(summary.originalSize),
            formatBytes(summary.compressedSize),
          ),
        );
      }

      const allRejected = [
        ...rejectedMessages,
        ...result.rejected.map(formatRejectionMessage),
      ];
      if (allRejected.length > 0) onReject?.(allRejected);
      if (result.files.length > 0) onFilesSelected(result.files);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      if (mountedRef.current) {
        setProgress(null);
      }
    }
  };

  const handleCancelCompression = () => {
    abortRef.current?.abort();
  };

  const handleDragOver = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    if (isLocked) return;
    setIsDragOver(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (isLocked) return;
    void handleFiles(Array.from(e.dataTransfer.files ?? []));
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    e.target.value = '';
    void handleFiles(selected);
  };

  if (progress) {
    const detailParts: string[] = [];
    if (progress.totalFiles > 1) {
      detailParts.push(`${progress.fileIndex}/${progress.totalFiles}`);
    }
    if (progress.currentPage && progress.totalPages) {
      detailParts.push(lo.dropzone.compressingPages(progress.currentPage, progress.totalPages));
    }
    if (progress.dpi) {
      detailParts.push(lo.dropzone.compressingTier(progress.dpi));
    }
    detailParts.push(`${progress.percent}%`);

    return (
      <div
        role="status"
        aria-live="polite"
        aria-busy="true"
        className={cn(
          'relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center select-none',
          'border-[#d4b37a] bg-[rgba(212,179,122,0.06)]',
          className,
        )}
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#d4b37a]/30 bg-[#d4b37a]/15 text-[#d4b37a]">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        </div>

        <p className="mt-3 max-w-full truncate text-sm font-semibold text-[var(--text-strong)]">
          {lo.dropzone.compressingFile(progress.fileName)}
        </p>

        <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
          {detailParts.join(' · ')}
        </p>

        <div
          role="progressbar"
          aria-label={lo.dropzone.compressing}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress.percent}
          className="mt-3 h-2 w-full max-w-xs overflow-hidden rounded-full bg-[var(--surface-inset)]"
        >
          <div
            className="h-full rounded-full bg-[#d4b37a] transition-[width] duration-200 motion-reduce:transition-none"
            style={{ width: `${Math.max(4, progress.percent)}%` }}
          />
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleCancelCompression}
          className="mt-3 gap-1.5 text-xs"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          {lo.dropzone.cancelCompression}
        </Button>
      </div>
    );
  }

  return (
    <label
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      aria-disabled={isLocked || undefined}
      className={cn(
        'group relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center select-none',
        'border-[rgba(212,179,122,0.45)] bg-[rgba(212,179,122,0.03)] hover:border-[#d4b37a] hover:bg-[rgba(212,179,122,0.06)]',
        'focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-(--focus-ring) focus-within:outline-solid',
        isDragOver && 'scale-[1.01] border-[#d4b37a] bg-[rgba(212,179,122,0.1)]',
        isLocked && 'cursor-not-allowed opacity-50',
        className,
      )}
    >
      <input
        type="file"
        multiple
        accept={accept}
        onChange={handleInputChange}
        className="sr-only"
        disabled={isLocked}
        aria-label={lo.dropzone.prompt}
        aria-describedby={hintId}
      />

      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#d4b37a]/30 bg-[#d4b37a]/10 text-[#d4b37a] transition-transform duration-200 group-hover:scale-110">
        <UploadCloud className="h-6 w-6 stroke-[1.8]" />
      </div>

      <p className="mt-3 text-sm font-semibold text-[var(--text-strong)]">
        {isDragOver ? lo.dropzone.dragActive : lo.dropzone.prompt}
      </p>

      <p id={hintId} className="mt-1 text-xs text-[var(--text-muted)]">
        {lo.dropzone.hint(acceptLabel(accept))}
      </p>
    </label>
  );
}
