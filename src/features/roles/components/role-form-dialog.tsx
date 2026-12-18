'use client';

import { Loader2, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { AlertBanner } from '@/components/shared/alert-banner';
import {
  PermissionMatrix,
  extractPillarMatrix,
  type PillarMatrixMap,
} from '@/components/shared/permission-matrix';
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
import { Textarea } from '@/components/ui/textarea';
import { useReturnFocus } from '@/hooks/use-return-focus';
import { normalizeError, toUserMessage } from '@/lib/api/errors';
import { lo } from '@/lib/i18n/lo';
import { rolesService } from '../api/roles.service';
import { toRoleCreatePayload, toRoleUpdatePayload } from '../lib/role-mapper';
import type { Role } from '../types';

const L = lo.rolesManagement;
const ROLE_KEY_PATTERN = /^[A-Z0-9_]+$/;

function emptyMatrix(): PillarMatrixMap {
  return {
    CONTRACTS: { canView: false, canUpload: false, canEdit: false, canDelete: false, canDownload: false },
    POWER_CONTRACTS: { canView: false, canUpload: false, canEdit: false, canDelete: false, canDownload: false },
    LEGAL_AND_DISPUTE: { canView: false, canUpload: false, canEdit: false, canDelete: false, canDownload: false },
  };
}

export interface RoleFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role?: Role | null;
  onSaved: () => void;
}

function RoleFormBody({
  role,
  onSaved,
  onCancel,
  onSubmittingChange,
}: {
  role?: Role | null;
  onSaved: () => void;
  onCancel: () => void;
  onSubmittingChange: (submitting: boolean) => void;
}) {
  const editing = Boolean(role);
  const [name, setName] = useState(() => role?.name ?? '');
  const [title, setTitle] = useState(() => (role ? role.title || role.name : ''));
  const [description, setDescription] = useState(() => role?.description ?? '');
  const [permissions, setPermissions] = useState<PillarMatrixMap>(() =>
    role ? extractPillarMatrix({ role: role.name, modulePermissions: role.permissions }) : emptyMatrix(),
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim().toUpperCase();
    if (!trimmedName) {
      setErrorBanner(lo.users.validation.required);
      return;
    }
    if (!role?.isSystem && !ROLE_KEY_PATTERN.test(trimmedName)) {
      setErrorBanner(L.form.keyValidation);
      return;
    }

    setErrorBanner(null);
    setSubmitting(true);
    onSubmittingChange(true);

    try {
      if (editing && role) {
        const updatePayload = toRoleUpdatePayload(trimmedName, title, description, permissions);
        await rolesService.update(role.id, updatePayload);
        toast.success(L.updated);
      } else {
        const createPayload = toRoleCreatePayload(trimmedName, title, description, permissions);
        await rolesService.create(createPayload);
        toast.success(L.created);
      }
      onSaved();
      onCancel();
    } catch (err) {
      const parsed = normalizeError(err);
      setErrorBanner(toUserMessage(parsed) || L.saveError);
    } finally {
      setSubmitting(false);
      onSubmittingChange(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-5 overflow-y-auto px-6 py-6 sm:px-8">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="role-name" className="text-xs text-(--text-secondary)">
              {L.name} <span className="text-(--gold)">*</span>
            </Label>
            <Input
              id="role-name"
              value={name}
              onChange={(e) => setName(e.target.value.toUpperCase())}
              placeholder={L.form.namePlaceholder}
              disabled={editing && role?.isSystem}
              className="font-mono"
              required
            />
            {!role?.isSystem ? (
              <p className="text-[11px] text-(--text-muted)">{L.form.keyValidation}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="role-title" className="text-xs text-(--text-secondary)">
              {L.roleTitle}
            </Label>
            <Input
              id="role-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={L.form.titlePlaceholder}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="role-desc" className="text-xs text-(--text-secondary)">
            {L.description}
          </Label>
          <Textarea
            id="role-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={L.form.descPlaceholder}
          />
        </div>

        <PermissionMatrix
          idPrefix="role-perm"
          value={permissions}
          onChange={setPermissions}
          roleName={name.trim().toUpperCase()}
        />

        {errorBanner ? <AlertBanner tone="rose" title={errorBanner} /> : null}
      </div>

      <DialogFooter className="mx-0 mb-0 flex shrink-0 items-center justify-between border-t border-(--border-subtle) bg-(--surface-inset) px-6 py-4 sm:px-8">
        <span className="hidden text-xs text-(--text-muted) sm:inline">
          {lo.users.form.requiredHint}
        </span>
        <div className="ml-auto flex items-center gap-2.5">
          <Button
            type="button"
            variant="ghost"
            disabled={submitting}
            onClick={onCancel}
          >
            {lo.users.form.cancel}
          </Button>
          <Button type="submit" disabled={submitting} className="min-w-28 gap-2">
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>{lo.users.form.saving}</span>
              </>
            ) : (
              lo.users.form.save
            )}
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}

export function RoleFormDialog({ open, onOpenChange, role, onSaved }: RoleFormDialogProps) {
  const editing = Boolean(role);
  const returnFocus = useReturnFocus(open);
  const [busy, setBusy] = useState(false);

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent
        onCloseAutoFocus={returnFocus}
        className="flex max-h-[92vh] max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden rounded-[26px] border border-(--border-glass) bg-(image:--surface-modal) p-0 shadow-2xl sm:max-w-[min(900px,calc(100vw-2rem))]"
      >
        <DialogHeader className="flex shrink-0 flex-row items-center gap-3.5 border-b border-(--border-subtle) px-6 py-4.5 sm:px-8">
          <div
            aria-hidden="true"
            className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-(--gold)/30 bg-(--gold)/15 text-(--gold)"
          >
            <ShieldCheck className="size-5.5" />
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <DialogTitle className="font-serif text-xl font-semibold text-(--text-strong)">
              {editing ? L.form.editTitle : L.form.createTitle}
            </DialogTitle>
            <DialogDescription className="text-xs text-(--text-muted)">
              {L.form.description}
            </DialogDescription>
          </div>
        </DialogHeader>

        {open ? (
          <RoleFormBody
            key={role?.id ?? 'new'}
            role={role}
            onSaved={onSaved}
            onCancel={() => onOpenChange(false)}
            onSubmittingChange={setBusy}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
