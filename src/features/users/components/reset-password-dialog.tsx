'use client';

import { KeyRound, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { AlertBanner } from '@/components/shared/alert-banner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useReturnFocus } from '@/hooks/use-return-focus';
import { normalizeError, toUserMessage } from '@/lib/api/errors';
import { lo } from '@/lib/i18n/lo';
import { usersService } from '../api/users.service';
import type { AdminUser } from '../types';

const L = lo.users;

export interface ResetPasswordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: AdminUser | null;
}

function ResetPasswordFormBody({
  user,
  onClose,
  onSubmittingChange,
}: {
  user: AdminUser;
  onClose: () => void;
  onSubmittingChange: (submitting: boolean) => void;
}) {
  const [newPassword, setNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    onSubmittingChange(true);
    setErrorBanner(null);

    try {
      await usersService.resetPassword(user.id, newPassword.trim() || undefined);
      toast.success(L.resetSuccess);
      onClose();
    } catch (err) {
      const parsed = normalizeError(err);
      setErrorBanner(toUserMessage(parsed) || L.resetPasswordError);
    } finally {
      setSubmitting(false);
      onSubmittingChange(false);
    }
  };

  const defaultHint = user.employeeCode ? L.resetPasswordDefaultHint(user.employeeCode) : '';

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-4 px-6 py-6 sm:px-8">
        {defaultHint ? (
          <div className="rounded-xl border border-amber-600/25 bg-amber-500/10 p-3 text-xs font-medium text-amber-800 dark:border-amber-400/25 dark:bg-amber-500/12 dark:text-amber-200">
            {defaultHint}
          </div>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="admin-new-password" className="text-xs text-(--text-secondary)">
            {L.newPasswordOptional}
          </Label>
          <Input
            id="admin-new-password"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder={L.resetPasswordPlaceholder}
            autoComplete="new-password"
          />
        </div>

        {errorBanner ? <AlertBanner tone="rose" title={errorBanner} /> : null}
      </div>

      <DialogFooter className="mx-0 mb-0 flex shrink-0 items-center justify-end gap-2.5 border-t border-(--border-subtle) bg-(--surface-inset) px-6 py-4 sm:px-8">
        <Button type="button" variant="ghost" disabled={submitting} onClick={onClose}>
          {lo.users.form.cancel}
        </Button>
        <Button type="submit" disabled={submitting} className="min-w-28 gap-2">
          {submitting ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <span>{lo.users.form.saving}</span>
            </>
          ) : (
            L.resetPassword
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ResetPasswordDialog({ open, onOpenChange, user }: ResetPasswordDialogProps) {
  const returnFocus = useReturnFocus(open);
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent
        onCloseAutoFocus={returnFocus}
        className="flex max-h-[92vh] max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden rounded-[26px] border border-(--border-glass) bg-(image:--surface-modal) p-0 shadow-2xl sm:max-w-[480px]"
      >
        <DialogHeader className="flex shrink-0 flex-row items-center gap-3.5 border-b border-(--border-subtle) px-6 py-4.5 sm:px-8">
          <div
            aria-hidden="true"
            className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-amber-600/30 bg-amber-500/15 text-amber-700 dark:border-amber-400/30 dark:text-amber-400"
          >
            <KeyRound className="size-5.5" />
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <DialogTitle className="font-serif text-xl font-semibold text-(--text-strong)">
              {L.resetPasswordTitle}
            </DialogTitle>
            <DialogDescription className="text-xs text-(--text-muted)">
              {L.resetPasswordDesc(user.fullName, user.employeeCode ?? '—')}
            </DialogDescription>
          </div>
        </DialogHeader>

        {open ? (
          <ResetPasswordFormBody
            key={user.id}
            user={user}
            onClose={() => onOpenChange(false)}
            onSubmittingChange={setBusy}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
