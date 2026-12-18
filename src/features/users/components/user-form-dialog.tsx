'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  Building2,
  CheckCircle2,
  Loader2,
  Lock,
  Search,
  SlidersHorizontal,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { AlertBanner } from '@/components/shared/alert-banner';
import { PermissionMatrix, type PillarMatrixMap } from '@/components/shared/permission-matrix';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { rolesService, type Role } from '@/features/roles';
import { useReturnFocus } from '@/hooks/use-return-focus';
import { normalizeError, toUserMessage } from '@/lib/api/errors';
import { lo } from '@/lib/i18n/lo';
import { cn } from '@/lib/utils/cn';
import { usersService } from '../api/users.service';
import {
  clampMatrixForRole,
  diffUserUpdate,
  hrmToFormPatch,
  rolePermissionsToMatrix,
  toCreatePayload,
} from '../lib/user-mapper';
import {
  emptyUserForm,
  fromAdminUser,
  userCreateSchema,
  userEditSchema,
  type UserFormValues,
} from '../schemas/user.schema';
import { DIVISIONS, USER_ROLES, type AdminUser } from '../types';

const F = lo.users.form;
const NO_DIVISION = '__none__';

export interface UserFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Present = edit mode. */
  user?: AdminUser;
  onSaved: (u: AdminUser) => void;
}

function SectionHeading({ icon: Icon, title }: { icon: typeof UserCheck; title: string }) {
  return (
    <div className="flex items-center gap-2 border-b border-(--border-subtle) pb-2">
      <Icon className="size-3.5 shrink-0 text-(--gold)" aria-hidden="true" />
      <h3 className="text-xs font-semibold tracking-wide text-(--text-strong)">{title}</h3>
    </div>
  );
}

function Field({
  id,
  label,
  required,
  error,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs text-(--text-secondary)">
        {label}
        {required ? (
          <span aria-hidden="true" className="text-(--gold)">
            *
          </span>
        ) : null}
      </Label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-(--text-error)">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function findMatchingRole(roles: Role[], roleName?: string | null, roleId?: string | null): Role | undefined {
  if (roleId) {
    const byId = roles.find((r) => r.id === roleId);
    if (byId) return byId;
  }
  if (roleName) {
    const byName = roles.find((r) => r.name === roleName);
    if (byName) return byName;
  }
  return undefined;
}

function FormBody({
  user,
  onSaved,
  onCancel,
  registerBusy,
}: {
  user?: AdminUser;
  onSaved: (u: AdminUser) => void;
  onCancel: () => void;
  registerBusy: (busy: boolean) => void;
}) {
  const editing = Boolean(user);
  const form = useForm<UserFormValues>({
    resolver: zodResolver(editing ? userEditSchema : userCreateSchema),
    defaultValues: user ? fromAdminUser(user) : emptyUserForm(),
    shouldFocusError: true,
  });
  const { register, control, handleSubmit, setValue, getValues, reset, setError, clearErrors, formState } =
    form;
  const { errors, isSubmitting } = formState;

  const [banner, setBanner] = useState<string | null>(null);
  const [hrmNotice, setHrmNotice] = useState<'failed' | 'filled' | null>(null);
  const [looking, setLooking] = useState(false);
  const [roles, setRoles] = useState<Role[]>([]);
  const [loadingRoles, setLoadingRoles] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(editing);
  const [resolvedUser, setResolvedUser] = useState<AdminUser | undefined>(user);
  const alive = useRef(true);

  const modulePermissions = useWatch({ control, name: 'modulePermissions' });
  const currentRole = useWatch({ control, name: 'role' });
  const currentRoleId = useWatch({ control, name: 'roleId' });
  const useCustomPermissions = useWatch({ control, name: 'useCustomPermissions' });
  const currentDivision = useWatch({ control, name: 'division' });

  // Load dynamic roles (and fresh user detail when editing)
  useEffect(() => {
    alive.current = true;
    const userId = user?.id;

    void (async () => {
      if (userId) {
        const [rolesRes, detailRes] = await Promise.allSettled([
          rolesService.list(),
          usersService.get(userId),
        ]);
        if (!alive.current) return;

        const fetchedRoles = rolesRes.status === 'fulfilled' ? rolesRes.value : [];
        if (fetchedRoles.length > 0) {
          setRoles(fetchedRoles);
        }
        setLoadingRoles(false);

        const freshUser = detailRes.status === 'fulfilled' ? detailRes.value : user;
        setResolvedUser(freshUser);

        if (freshUser) {
          const nextValues = fromAdminUser(freshUser);
          const matched = findMatchingRole(fetchedRoles, freshUser.role, freshUser.roleId);
          if (matched) {
            nextValues.role = matched.name;
            nextValues.roleId = matched.id;
            if (!nextValues.useCustomPermissions) {
              nextValues.modulePermissions = rolePermissionsToMatrix(matched.name, matched.permissions);
            }
          }
          reset(nextValues);
        }
        setLoadingDetail(false);
      } else {
        try {
          const fetchedRoles = await rolesService.list();
          if (!alive.current) return;
          if (fetchedRoles.length > 0) {
            setRoles(fetchedRoles);
            const current = getValues();
            const matched =
              findMatchingRole(fetchedRoles, current.role, current.roleId) ??
              fetchedRoles.find((r) => r.name !== 'ADMIN') ??
              fetchedRoles[0];
            if (matched) {
              setValue('role', matched.name, { shouldDirty: false });
              setValue('roleId', matched.id, { shouldDirty: false });
              if (!current.useCustomPermissions) {
                setValue('modulePermissions', rolePermissionsToMatrix(matched.name, matched.permissions), {
                  shouldDirty: false,
                });
              }
            }
          }
        } catch {
          // Fallback to static USER_ROLES options
        } finally {
          if (alive.current) setLoadingRoles(false);
        }
      }
    })();

    return () => {
      alive.current = false;
    };
  }, [user, getValues, reset, setValue]);

  useEffect(() => registerBusy(isSubmitting), [isSubmitting, registerBusy]);

  const isAdminRole = currentRole === 'ADMIN';
  const matrixEditable = !isAdminRole && Boolean(useCustomPermissions) && !loadingDetail;

  const matchedRole = useMemo(
    () => findMatchingRole(roles, currentRole, currentRoleId),
    [roles, currentRole, currentRoleId],
  );

  // Include any non-standard division value from DB/HRM so Select renders it cleanly
  const divisionOptions = useMemo(() => {
    const base: string[] = [...DIVISIONS];
    const trimmed = currentDivision?.trim();
    if (trimmed && trimmed !== NO_DIVISION && !base.includes(trimmed)) {
      base.push(trimmed);
    }
    return base;
  }, [currentDivision]);

  const lookup = async () => {
    const code = getValues('employeeCode').trim();
    if (!code) {
      setError('employeeCode', { type: 'required', message: lo.users.validation.required });
      return;
    }
    clearErrors('employeeCode');
    setLooking(true);
    setHrmNotice(null);
    try {
      const emp = await usersService.hrmLookup(code);
      if (!alive.current) return;
      const patch = hrmToFormPatch(emp);
      for (const [k, v] of Object.entries(patch)) {
        setValue(k as keyof typeof patch, v, { shouldDirty: true, shouldValidate: false });
      }
      setHrmNotice('filled');
    } catch {
      if (alive.current) setHrmNotice('failed');
    } finally {
      if (alive.current) setLooking(false);
    }
  };

  const handleRoleChange = (roleValue: string) => {
    const matched = roles.find((r) => r.name === roleValue || r.id === roleValue);
    const nextRoleName = matched?.name ?? roleValue;

    setValue('role', nextRoleName, { shouldValidate: true, shouldDirty: true });
    setValue('roleId', matched?.id, { shouldDirty: true });
    setValue('useCustomPermissions', false, { shouldDirty: true });
    setValue('modulePermissions', rolePermissionsToMatrix(nextRoleName, matched?.permissions), {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const handleOverrideToggle = (nextEnabled: boolean) => {
    if (isAdminRole || loadingDetail) return;
    setValue('useCustomPermissions', nextEnabled, { shouldDirty: true });

    if (!nextEnabled) {
      // Revert matrix preview back to the selected Role's permissions
      setValue('modulePermissions', rolePermissionsToMatrix(currentRole, matchedRole?.permissions), {
        shouldDirty: true,
        shouldValidate: true,
      });
    }
  };

  const handleMatrixChange = (next: PillarMatrixMap) => {
    if (!matrixEditable) return;
    setValue('modulePermissions', clampMatrixForRole(currentRole, next), {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const onValid = async (values: UserFormValues) => {
    setBanner(null);
    try {
      const targetPrev = resolvedUser ?? user;
      const saved = targetPrev
        ? await usersService.update(targetPrev.id, diffUserUpdate(values, targetPrev))
        : await usersService.create(toCreatePayload(values));
      onSaved(saved);
      if (!alive.current) return;
      toast.success(targetPrev ? F.updated : F.created);
      onCancel();
    } catch (e) {
      if (!alive.current) return;
      const err = normalizeError(e);
      if (err.status === 409) {
        setError('employeeCode', { type: 'server', message: F.duplicate });
        document.getElementById('user-employeeCode')?.focus();
      } else {
        const text = toUserMessage(err);
        if (text) setBanner(text);
      }
    }
  };

  const overrideBadge = !isAdminRole ? (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
        useCustomPermissions
          ? 'border-amber-600/35 bg-amber-500/12 text-amber-800 dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-300'
          : 'border-sky-600/30 bg-sky-500/10 text-sky-800 dark:border-sky-400/30 dark:bg-sky-500/10 dark:text-sky-300',
      )}
    >
      {useCustomPermissions ? (
        <SlidersHorizontal className="size-3" aria-hidden="true" />
      ) : (
        <Lock className="size-3" aria-hidden="true" />
      )}
      {useCustomPermissions ? lo.users.overrideBadge : lo.users.inheritedBadge}
    </span>
  ) : null;

  const matrixTopSlot = (
    <>
      {loadingDetail ? (
        <div className="flex items-center gap-2 rounded-xl border border-(--border-subtle) bg-(--surface-glass) px-3.5 py-2.5 text-xs text-(--text-secondary)">
          <Loader2 className="size-4 animate-spin text-(--gold)" aria-hidden="true" />
          <span>{lo.users.loadingDetail}</span>
        </div>
      ) : null}

      {!isAdminRole ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-(--border-subtle) bg-(--surface-glass) px-3.5 py-3">
          <div className="min-w-0 flex-1">
            <span id="user-override-label" className="block text-xs font-semibold text-(--text-strong)">
              {lo.users.overrideToggle}
            </span>
            <span className="mt-0.5 block text-[11px] text-(--text-muted)">
              {useCustomPermissions ? lo.users.overrideEnabledHint : lo.users.overrideInheritedHint}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(useCustomPermissions)}
            aria-labelledby="user-override-label"
            disabled={loadingDetail}
            onClick={() => handleOverrideToggle(!useCustomPermissions)}
            className={cn(
              'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-150',
              'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus-ring)',
              'disabled:cursor-not-allowed disabled:opacity-50',
              useCustomPermissions
                ? 'border-(--gold)/60 bg-(--gold)'
                : 'border-(--border) bg-(--muted) dark:border-white/20 dark:bg-white/15',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'pointer-events-none inline-block size-4.5 rounded-full bg-white shadow-sm transition-transform duration-150',
                useCustomPermissions ? 'translate-x-5.5' : 'translate-x-0.5',
              )}
            />
          </button>
        </div>
      ) : null}
    </>
  );

  return (
    <form
      noValidate
      aria-busy={isSubmitting || loadingDetail}
      onSubmit={(e) => {
        void handleSubmit(onValid)(e);
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6 sm:px-8">
        {/* Section 1: Employee & HRM Lookup */}
        <section className="space-y-3.5">
          <SectionHeading icon={UserCheck} title={F.sectionEmployee} />
          <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4">
            <Field
              id="user-employeeCode"
              label={F.employeeCode}
              required={!editing}
              error={errors.employeeCode?.message}
            >
              <div className="flex gap-2">
                <Input
                  id="user-employeeCode"
                  disabled={editing}
                  aria-invalid={Boolean(errors.employeeCode)}
                  aria-describedby={errors.employeeCode ? 'user-employeeCode-error' : undefined}
                  autoComplete="off"
                  className="font-mono"
                  {...register('employeeCode')}
                />
                {editing ? null : (
                  <Button type="button" variant="secondary" onClick={() => void lookup()} disabled={looking}>
                    {looking ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Search aria-hidden="true" />
                    )}
                    {looking ? F.hrmLooking : F.hrmLookup}
                  </Button>
                )}
              </div>
            </Field>
            <Field id="user-fullName" label={F.fullName} error={errors.fullName?.message}>
              <Input id="user-fullName" disabled={editing} {...register('fullName')} />
            </Field>
          </div>

          {hrmNotice === 'failed' ? <AlertBanner tone="amber" title={F.hrmFailed} /> : null}
          {hrmNotice === 'filled' ? (
            <p
              role="status"
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600/25 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-800 dark:border-emerald-400/25 dark:bg-emerald-500/12 dark:text-emerald-300"
            >
              <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
              {F.hrmFilled}
            </p>
          ) : null}

          <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4">
            <Field id="user-email" label={F.email} error={errors.email?.message}>
              <Input id="user-email" type="email" disabled={editing} {...register('email')} />
            </Field>
            <Field id="user-phone" label={F.phone} error={errors.phone?.message}>
              <Input id="user-phone" type="tel" disabled={editing} {...register('phone')} />
            </Field>
          </div>
        </section>

        {/* Section 2: Organization & Role */}
        <section className="space-y-3.5">
          <SectionHeading icon={Building2} title={F.sectionOrgRole} />
          <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
            <Field id="user-department" label={F.department} error={errors.department?.message}>
              <Input id="user-department" {...register('department')} />
            </Field>
            <Field id="user-division" label={F.division} error={errors.division?.message}>
              <Controller
                control={control}
                name="division"
                render={({ field }) => (
                  <Select
                    value={field.value || NO_DIVISION}
                    onValueChange={(v) => field.onChange(v === NO_DIVISION ? '' : v)}
                  >
                    <SelectTrigger id="user-division" aria-label={F.division} className="h-10 w-full">
                      <SelectValue placeholder={F.divisionPlaceholder} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_DIVISION}>{F.divisionNone}</SelectItem>
                      {divisionOptions.map((d) => (
                        <SelectItem key={d} value={d}>
                          {d}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field id="user-role" label={F.role} required error={errors.role?.message}>
              <Controller
                control={control}
                name="role"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={handleRoleChange}
                    disabled={loadingRoles && roles.length === 0}
                  >
                    <SelectTrigger id="user-role" aria-label={F.role} className="h-10 w-full">
                      <SelectValue placeholder={loadingRoles ? lo.users.loadingRoles : undefined} />
                    </SelectTrigger>
                    <SelectContent>
                      {roles.length > 0
                        ? roles.map((r) => (
                            <SelectItem key={r.id} value={r.name}>
                              <div className="flex items-center gap-2">
                                <span>{r.title || r.name}</span>
                                <span className="font-mono text-[11px] text-(--text-muted)">
                                  ({r.name})
                                </span>
                              </div>
                            </SelectItem>
                          ))
                        : USER_ROLES.map((r) => (
                            <SelectItem key={r} value={r}>
                              {lo.roles[r] ?? r}
                            </SelectItem>
                          ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
          </div>
          {matchedRole?.description ? (
            <p className="rounded-xl border border-(--border-subtle) bg-(--surface-inset) px-3.5 py-2 text-xs text-(--text-muted)">
              <span className="font-semibold text-(--text-secondary)">
                {matchedRole.title || matchedRole.name}:
              </span>{' '}
              {matchedRole.description}
            </p>
          ) : null}
        </section>

        {/* Section 3: 3 Core Modules Permission Matrix */}
        <PermissionMatrix
          idPrefix="user-perm"
          value={modulePermissions}
          onChange={handleMatrixChange}
          roleName={currentRole}
          disabled={!matrixEditable}
          highlightedDivision={currentDivision}
          headerExtra={overrideBadge}
          topSlot={matrixTopSlot}
        />

        {editing ? (
          <Controller
            control={control}
            name="isActive"
            render={({ field }) => (
              <div className="flex items-center gap-2.5 rounded-xl border border-(--border-subtle) bg-(--surface-inset) px-3.5 py-3">
                <Checkbox
                  id="user-isActive"
                  checked={field.value}
                  onCheckedChange={(c) => field.onChange(c === true)}
                />
                <Label htmlFor="user-isActive" className="cursor-pointer text-sm font-medium text-(--text-strong)">
                  {F.isActive}
                </Label>
              </div>
            )}
          />
        ) : null}

        {banner ? <AlertBanner tone="rose" title={banner} /> : null}
      </div>
      <DialogFooter className="mx-0 mb-0 flex shrink-0 items-center justify-between border-t border-(--border-subtle) bg-(--surface-inset) px-6 py-4 sm:px-8">
        <span className="hidden text-xs text-(--text-muted) sm:inline">{F.requiredHint}</span>
        <div className="ml-auto flex items-center gap-2.5">
          <Button type="button" variant="ghost" disabled={isSubmitting} onClick={onCancel}>
            {F.cancel}
          </Button>
          <Button type="submit" disabled={isSubmitting || loadingDetail} className="min-w-28 gap-2">
            {isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>{F.saving}</span>
              </>
            ) : (
              F.save
            )}
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}

export function UserFormDialog({ open, onOpenChange, user, onSaved }: UserFormDialogProps) {
  const returnFocus = useReturnFocus(open);
  const busy = useRef(false);
  const close = (next: boolean) => {
    if (!next && busy.current) return;
    onOpenChange(next);
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        onCloseAutoFocus={returnFocus}
        className="flex max-h-[92vh] max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden rounded-[26px] border border-(--border-glass) bg-(image:--surface-modal) p-0 shadow-2xl sm:max-w-[min(900px,calc(100vw-2rem))]"
      >
        <DialogHeader className="flex shrink-0 flex-row items-center gap-3.5 border-b border-(--border-subtle) px-6 py-4.5 sm:px-8">
          <div
            aria-hidden="true"
            className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-(--gold)/30 bg-(--gold)/15 text-(--gold)"
          >
            <UserPlus className="size-5.5" />
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <DialogTitle className="font-serif text-xl font-semibold text-(--text-strong)">
              {user ? F.editTitle : F.createTitle}
            </DialogTitle>
            <DialogDescription className="text-xs text-(--text-muted)">
              {user ? F.editDescription : F.description}
            </DialogDescription>
          </div>
        </DialogHeader>
        <FormBody
          key={user?.id ?? 'new'}
          user={user}
          onSaved={onSaved}
          onCancel={() => onOpenChange(false)}
          registerBusy={(b) => {
            busy.current = b;
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
