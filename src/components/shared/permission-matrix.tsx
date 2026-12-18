'use client';

import {
  Check,
  CheckCheck,
  Download,
  Eye,
  FilePlus2,
  FileText,
  Lock,
  Pencil,
  RotateCcw,
  Scale,
  Shield,
  Trash2,
  Zap,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { lo } from '@/lib/i18n/lo';
import { cn } from '@/lib/utils/cn';
import {
  PILLAR_MODULES,
  type CoreModuleKey,
  type ModulePermission,
  type PermissionActionKey,
} from '@/types/domain';

export type PillarMatrixMap = Record<CoreModuleKey, ModulePermission>;

export const MATRIX_ACTION_KEYS: readonly PermissionActionKey[] = [
  'canView',
  'canUpload',
  'canEdit',
  'canDelete',
  'canDownload',
] as const;

const DEPT_HEAD_EDITABLE_KEYS: readonly PermissionActionKey[] = ['canView', 'canDownload'];

const PILLAR_VISUAL: Record<
  CoreModuleKey,
  {
    icon: typeof FileText;
    iconChipClass: string;
    pillClass: string;
    dotClass: string;
  }
> = {
  CONTRACTS: {
    icon: FileText,
    iconChipClass:
      'border-[#4338CA]/25 bg-[#4338CA]/10 text-[#4338CA] dark:border-[#8B9CFF]/30 dark:bg-[#8B9CFF]/15 dark:text-[#8B9CFF]',
    pillClass:
      'border-[#4338CA]/25 bg-[#4338CA]/10 text-[#3730A3] dark:border-[#8B9CFF]/30 dark:bg-[#8B9CFF]/12 dark:text-[#A5B4FC]',
    dotClass: 'bg-[#4338CA] dark:bg-[#8B9CFF]',
  },
  POWER_CONTRACTS: {
    icon: Zap,
    iconChipClass:
      'border-[#0369A1]/25 bg-[#0369A1]/10 text-[#0369A1] dark:border-[#5CC8FF]/30 dark:bg-[#5CC8FF]/15 dark:text-[#5CC8FF]',
    pillClass:
      'border-[#0369A1]/25 bg-[#0369A1]/10 text-[#075985] dark:border-[#5CC8FF]/30 dark:bg-[#5CC8FF]/12 dark:text-[#7DD3FC]',
    dotClass: 'bg-[#0369A1] dark:bg-[#5CC8FF]',
  },
  LEGAL_AND_DISPUTE: {
    icon: Scale,
    iconChipClass:
      'border-[#8A6A2F]/25 bg-[#8A6A2F]/10 text-[#8A6A2F] dark:border-[#D4B37A]/30 dark:bg-[#D4B37A]/15 dark:text-[#D4B37A]',
    pillClass:
      'border-[#8A6A2F]/25 bg-[#8A6A2F]/10 text-[#78571E] dark:border-[#D4B37A]/30 dark:bg-[#D4B37A]/12 dark:text-[#F3E3C2]',
    dotClass: 'bg-[#8A6A2F] dark:bg-[#D4B37A]',
  },
};

const ACTION_ICONS: Record<PermissionActionKey, typeof Eye> = {
  canView: Eye,
  canUpload: FilePlus2,
  canEdit: Pencil,
  canDelete: Trash2,
  canDownload: Download,
};

function emptyRow(): ModulePermission {
  return {
    canView: false,
    canUpload: false,
    canEdit: false,
    canDelete: false,
    canDownload: false,
  };
}

function fullRow(): ModulePermission {
  return {
    canView: true,
    canUpload: true,
    canEdit: true,
    canDelete: true,
    canDownload: true,
  };
}

function readOnlyRow(): ModulePermission {
  return {
    canView: true,
    canUpload: false,
    canEdit: false,
    canDelete: false,
    canDownload: true,
  };
}

/** Maps a Lao division string to its corresponding Core Pillar key, if any. */
export function getDivisionPillar(division?: string | null): CoreModuleKey | null {
  const trimmed = division?.trim();
  if (!trimmed) return null;
  const match = PILLAR_MODULES.find((p) => p.divisionLabel === trimmed);
  return match?.key ?? null;
}

/** Normalizes either a permissionsByModule map or modulePermissions array into 3 pillar rows. */
export function extractPillarMatrix(input: {
  role?: string;
  permissionsByModule?: Record<string, ModulePermission>;
  modulePermissions?: readonly {
    module: string;
    canView: boolean;
    canUpload: boolean;
    canEdit: boolean;
    canDelete: boolean;
    canDownload: boolean;
  }[];
}): PillarMatrixMap {
  if (input.role === 'ADMIN') {
    return {
      CONTRACTS: fullRow(),
      POWER_CONTRACTS: fullRow(),
      LEGAL_AND_DISPUTE: fullRow(),
    };
  }

  const out: PillarMatrixMap = {
    CONTRACTS: emptyRow(),
    POWER_CONTRACTS: emptyRow(),
    LEGAL_AND_DISPUTE: emptyRow(),
  };

  const applyRow = (rawMod: string, p: ModulePermission) => {
    const mod = rawMod.toUpperCase();
    if (mod === 'CONTRACTS' || mod === 'POWER_CONTRACTS' || mod === 'LEGAL_AND_DISPUTE') {
      out[mod] = {
        canView: p.canView,
        canUpload: p.canUpload,
        canEdit: p.canEdit,
        canDelete: p.canDelete,
        canDownload: p.canDownload,
      };
    } else if (mod === 'LEGAL_DOCUMENTS' || mod === 'LEGAL_CASES') {
      out.LEGAL_AND_DISPUTE = {
        canView: out.LEGAL_AND_DISPUTE.canView || p.canView,
        canUpload: out.LEGAL_AND_DISPUTE.canUpload || p.canUpload,
        canEdit: out.LEGAL_AND_DISPUTE.canEdit || p.canEdit,
        canDelete: out.LEGAL_AND_DISPUTE.canDelete || p.canDelete,
        canDownload: out.LEGAL_AND_DISPUTE.canDownload || p.canDownload,
      };
    }
  };

  if (input.permissionsByModule && Object.keys(input.permissionsByModule).length > 0) {
    for (const [k, v] of Object.entries(input.permissionsByModule)) {
      applyRow(k, v);
    }
  } else if (Array.isArray(input.modulePermissions) && input.modulePermissions.length > 0) {
    for (const p of input.modulePermissions) {
      applyRow(p.module, p);
    }
  } else if (input.role === 'DEPARTMENT_HEAD') {
    return {
      CONTRACTS: readOnlyRow(),
      POWER_CONTRACTS: readOnlyRow(),
      LEGAL_AND_DISPUTE: readOnlyRow(),
    };
  }

  if (input.role === 'DEPARTMENT_HEAD') {
    for (const p of PILLAR_MODULES) {
      out[p.key] = {
        canView: out[p.key].canView,
        canUpload: false,
        canEdit: false,
        canDelete: false,
        canDownload: out[p.key].canDownload,
      };
    }
  }

  return out;
}

export interface ModuleAccessPillsProps {
  role?: string;
  permissionsByModule?: Record<string, ModulePermission>;
  modulePermissions?: readonly {
    module: string;
    canView: boolean;
    canUpload: boolean;
    canEdit: boolean;
    canDelete: boolean;
    canDownload: boolean;
  }[];
  /** Optional fallback label when neither map nor array is present. */
  fallbackLabel?: string;
}

/** Compact color-coded 3-pillar access summary pills for Roles and Users tables. */
export function ModuleAccessPills({
  role,
  permissionsByModule,
  modulePermissions,
  fallbackLabel,
}: ModuleAccessPillsProps) {
  if (role === 'ADMIN') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-600/30 bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-300">
        <Shield className="size-3" aria-hidden="true" />
        {lo.users.permissionAll}
      </span>
    );
  }

  const hasStructured =
    (permissionsByModule && Object.keys(permissionsByModule).length > 0) ||
    (Array.isArray(modulePermissions) && modulePermissions.length > 0) ||
    role === 'DEPARTMENT_HEAD';

  if (!hasStructured) {
    return (
      <span className="text-xs text-(--text-muted)">
        {fallbackLabel || lo.users.permissionNone}
      </span>
    );
  }

  const matrix = extractPillarMatrix({ role, permissionsByModule, modulePermissions });
  const active = PILLAR_MODULES.map((pillar) => {
    const row = matrix[pillar.key];
    const count = MATRIX_ACTION_KEYS.filter((k) => row[k]).length;
    return { key: pillar.key, count, canView: row.canView };
  }).filter((item) => item.count > 0);

  if (active.length === 0) {
    return <span className="text-xs text-(--text-muted)">{lo.users.permissionNone}</span>;
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {active.map((item) => {
        const visual = PILLAR_VISUAL[item.key];
        return (
          <span
            key={item.key}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium',
              visual.pillClass,
            )}
          >
            <span aria-hidden="true" className={cn('size-1.5 rounded-full', visual.dotClass)} />
            <span>{lo.users.pillarShort[item.key]}</span>
            <span className="font-semibold tabular-nums opacity-80">{item.count}/5</span>
          </span>
        );
      })}
    </div>
  );
}

export interface PermissionMatrixProps {
  value: PillarMatrixMap;
  onChange: (next: PillarMatrixMap) => void;
  roleName?: string;
  disabled?: boolean;
  highlightedDivision?: string | null;
  idPrefix: string;
  headerExtra?: ReactNode;
  topSlot?: ReactNode;
}

export function PermissionMatrix({
  value,
  onChange,
  roleName,
  disabled = false,
  highlightedDivision,
  idPrefix,
  headerExtra,
  topSlot,
}: PermissionMatrixProps) {
  const isAdminRole = roleName === 'ADMIN';
  const isDeptHead = roleName === 'DEPARTMENT_HEAD';
  const editable = !isAdminRole && !disabled;
  const matchedPillar = getDivisionPillar(highlightedDivision);

  const activeCount = isAdminRole
    ? 15
    : PILLAR_MODULES.reduce((acc, p) => {
        const row = value[p.key];
        if (!row) return acc;
        return (
          acc +
          MATRIX_ACTION_KEYS.filter((k) => {
            if (isDeptHead && (k === 'canUpload' || k === 'canEdit' || k === 'canDelete')) {
              return false;
            }
            return row[k];
          }).length
        );
      }, 0);

  const applyAll = (preset: 'full' | 'readonly' | 'clear') => {
    if (!editable) return;
    const makeRow = () => {
      if (preset === 'clear') return emptyRow();
      if (preset === 'readonly' || isDeptHead) return readOnlyRow();
      return fullRow();
    };
    onChange({
      CONTRACTS: makeRow(),
      POWER_CONTRACTS: makeRow(),
      LEGAL_AND_DISPUTE: makeRow(),
    });
  };

  const toggleRow = (pKey: CoreModuleKey) => {
    if (!editable) return;
    const row = value[pKey] ?? emptyRow();
    const keys = isDeptHead ? DEPT_HEAD_EDITABLE_KEYS : MATRIX_ACTION_KEYS;
    const allChecked = keys.every((k) => row[k]);
    const nextVal = !allChecked;
    const nextRow: ModulePermission = isDeptHead
      ? {
          canView: nextVal,
          canUpload: false,
          canEdit: false,
          canDelete: false,
          canDownload: nextVal,
        }
      : {
          canView: nextVal,
          canUpload: nextVal,
          canEdit: nextVal,
          canDelete: nextVal,
          canDownload: nextVal,
        };
    onChange({ ...value, [pKey]: nextRow });
  };

  const toggleAction = (pKey: CoreModuleKey, action: PermissionActionKey, nextChecked: boolean) => {
    if (!editable) return;
    if (isDeptHead && (action === 'canUpload' || action === 'canEdit' || action === 'canDelete')) {
      return;
    }

    const current = value[pKey] ?? emptyRow();
    const updated: ModulePermission = { ...current, [action]: nextChecked };

    // Smart dependency rules: enabling any write/download action enables canView;
    // disabling canView clears all other actions in that pillar.
    if (nextChecked && action !== 'canView') {
      updated.canView = true;
    }
    if (!nextChecked && action === 'canView') {
      updated.canUpload = false;
      updated.canEdit = false;
      updated.canDelete = false;
      updated.canDownload = false;
    }

    onChange({ ...value, [pKey]: updated });
  };

  return (
    <fieldset className="space-y-4 rounded-2xl border border-(--border-subtle) bg-(--surface-inset) p-4 sm:p-5">
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-(--border-subtle) pb-3.5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Shield className="size-4 shrink-0 text-(--gold)" aria-hidden="true" />
            <legend className="text-sm font-semibold text-(--text-strong)">
              {lo.users.matrixTitle}
            </legend>
            {!isAdminRole ? (
              <span className="shrink-0 whitespace-nowrap rounded-full border border-(--gold)/25 bg-(--gold)/12 px-2 py-0.5 text-[11px] font-semibold text-(--gold) tabular-nums">
                {lo.users.matrixCount(activeCount, 15)}
              </span>
            ) : null}
            {headerExtra}
          </div>
          <p className="mt-0.5 text-xs text-(--text-muted)">{lo.users.matrixDesc}</p>
        </div>

        {editable ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {!isDeptHead ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1.5 px-2.5 text-xs font-medium text-emerald-700 hover:border-emerald-600/40 hover:bg-emerald-500/10 dark:text-emerald-300 dark:hover:border-emerald-400/40"
                onClick={() => applyAll('full')}
              >
                <CheckCheck className="size-3.5" aria-hidden="true" />
                {lo.users.selectAll}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 px-2.5 text-xs font-medium text-sky-700 hover:border-sky-600/40 hover:bg-sky-500/10 dark:text-sky-300 dark:hover:border-sky-400/40"
              onClick={() => applyAll('readonly')}
            >
              <Eye className="size-3.5" aria-hidden="true" />
              {lo.users.presetReadOnly}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 px-2.5 text-xs font-medium text-(--text-muted) hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-700 dark:hover:text-rose-300"
              onClick={() => applyAll('clear')}
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              {lo.users.clearAll}
            </Button>
          </div>
        ) : null}
      </div>

      {topSlot}

      {isAdminRole ? (
        <div className="flex items-center gap-2 rounded-xl border border-amber-600/25 bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/12 dark:text-amber-200">
          <Lock className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{lo.users.adminFullAccess}</span>
        </div>
      ) : null}

      {isDeptHead ? (
        <div className="flex items-center gap-2 rounded-xl border border-sky-600/25 bg-sky-500/10 px-3.5 py-2.5 text-xs font-medium text-sky-800 dark:border-sky-400/30 dark:bg-sky-500/12 dark:text-sky-200">
          <Eye className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{lo.users.deptHeadAudit}</span>
        </div>
      ) : null}

      {/* Matrix table */}
      <div
        role="region"
        aria-label={lo.users.matrixTitle}
        tabIndex={0}
        className={cn(
          'overflow-x-auto rounded-xl border border-(--border-subtle) bg-(--surface-glass) transition-opacity duration-150 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus-ring)',
          !isAdminRole && disabled && 'opacity-80',
        )}
      >
        <table className="w-full min-w-[740px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-(--border-subtle) bg-(--surface-inset) text-(--text-secondary)">
              <th className="py-3 pr-3 pl-3.5 font-semibold whitespace-nowrap">
                {lo.users.matrixPillarHeader}
              </th>
              {MATRIX_ACTION_KEYS.map((k) => {
                const ActionIcon = ACTION_ICONS[k];
                const lockedCol = isDeptHead && (k === 'canUpload' || k === 'canEdit' || k === 'canDelete');
                return (
                  <th
                    key={k}
                    className={cn(
                      'w-16 px-1.5 py-3 text-center font-semibold whitespace-nowrap',
                      lockedCol && 'opacity-45',
                    )}
                  >
                    <div className="flex flex-col items-center gap-1">
                      <ActionIcon className="size-3.5 shrink-0 opacity-80" aria-hidden="true" />
                      <span className="whitespace-nowrap">{lo.users.permissions[k]}</span>
                    </div>
                  </th>
                );
              })}
              <th className="w-[74px] py-3 pr-3.5 pl-2 text-center font-semibold whitespace-nowrap">
                {lo.users.matrixRowHeader}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-(--border-subtle)">
            {PILLAR_MODULES.map((pillar) => {
              const pKey = pillar.key;
              const visual = PILLAR_VISUAL[pKey];
              const PillarIcon = visual.icon;
              const row = value[pKey] ?? emptyRow();
              const editableKeys = isDeptHead ? DEPT_HEAD_EDITABLE_KEYS : MATRIX_ACTION_KEYS;
              const allRow = editableKeys.every((k) => row[k]);
              const rowCount = isAdminRole
                ? 5
                : MATRIX_ACTION_KEYS.filter((k) => {
                    if (isDeptHead && (k === 'canUpload' || k === 'canEdit' || k === 'canDelete')) {
                      return false;
                    }
                    return row[k];
                  }).length;
              const isMatchedDivision = matchedPillar === pKey;

              return (
                <tr
                  key={pKey}
                  className={cn(
                    'transition-colors duration-150 hover:bg-(--row-hover)',
                    isMatchedDivision && 'bg-(--gold)/[0.05]',
                  )}
                >
                  <td className="py-3.5 pr-3 pl-3.5">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={cn(
                          'flex size-8 shrink-0 items-center justify-center rounded-lg border',
                          visual.iconChipClass,
                        )}
                      >
                        <PillarIcon className="size-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-(--text-strong) whitespace-nowrap">
                            {lo.users.pillars[pKey] ?? pillar.label}
                          </span>
                          <span className="shrink-0 rounded-md bg-(--surface-inset) px-1.5 py-0.5 text-[10px] font-semibold text-(--text-muted) tabular-nums whitespace-nowrap">
                            {rowCount}/5
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-(--text-muted) whitespace-nowrap">
                            {lo.users.pillarDivisions[pKey] ?? pillar.divisionLabel}
                          </span>
                          {isMatchedDivision ? (
                            <span className="shrink-0 rounded-full border border-(--gold)/30 bg-(--gold)/12 px-1.5 py-0.5 text-[10px] font-semibold text-(--gold) whitespace-nowrap">
                              {lo.users.divisionMatchBadge}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </td>

                  {MATRIX_ACTION_KEYS.map((k) => {
                    const isLockedByDeptHead =
                      isDeptHead && (k === 'canUpload' || k === 'canEdit' || k === 'canDelete');
                    const isChecked = isAdminRole || (!isLockedByDeptHead && row[k]);
                    const isDisabled = !editable || isLockedByDeptHead;

                    return (
                      <td
                        key={k}
                        className={cn(
                          'px-2 py-3.5 text-center transition-colors duration-150',
                          !isDisabled && 'cursor-pointer hover:bg-(--row-hover)',
                          isChecked && !isLockedByDeptHead && 'bg-(--gold)/[0.04]',
                        )}
                        onClick={() => {
                          if (!isDisabled) {
                            toggleAction(pKey, k, !row[k]);
                          }
                        }}
                      >
                        <div className="flex items-center justify-center">
                          <Checkbox
                            id={`${idPrefix}-${pKey}-${k}`}
                            checked={isChecked}
                            disabled={isDisabled}
                            onCheckedChange={(checked) => {
                              toggleAction(pKey, k, checked === true);
                            }}
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`${lo.users.pillars[pKey] ?? pillar.label} ${lo.users.permissions[k]}`}
                          />
                        </div>
                      </td>
                    );
                  })}

                  <td className="py-3.5 pr-3.5 pl-2 text-center">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={!editable}
                      onClick={() => toggleRow(pKey)}
                      title={allRow ? lo.users.rowClearTitle : lo.users.rowSelectTitle}
                      aria-label={`${allRow ? lo.users.rowClearTitle : lo.users.rowSelectTitle} ${lo.users.pillars[pKey] ?? pillar.label}`}
                      className={cn(
                        'h-7 px-2.5 text-[11px] font-medium whitespace-nowrap transition-colors',
                        allRow &&
                          'bg-emerald-500/15 text-emerald-700 hover:bg-rose-500/15 hover:text-rose-700 dark:text-emerald-300 dark:hover:text-rose-300',
                      )}
                    >
                      {allRow ? (
                        <Check className="size-3.5" aria-hidden="true" />
                      ) : (
                        lo.users.rowSelectShort
                      )}
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </fieldset>
  );
}
