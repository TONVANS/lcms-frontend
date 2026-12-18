'use client';

import { Pencil, Plus, Trash2, Users, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/page-header';
import { AlertBanner } from '@/components/shared/alert-banner';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { DataTable, type DataTableColumn } from '@/components/shared/data-table';
import { FilterChips } from '@/components/shared/filter-chips';
import { ModuleAccessPills } from '@/components/shared/permission-matrix';
import { SearchInput } from '@/components/shared/search-input';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { normalizeError, toUserMessage } from '@/lib/api/errors';
import { lo } from '@/lib/i18n/lo';
import { rolesService } from '../api/roles.service';
import type { Role } from '../types';
import { RoleFormDialog } from './role-form-dialog';

const L = lo.rolesManagement;
const TYPE_ALL = 'all';

export function RolesView() {
  const [items, setItems] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>(TYPE_ALL);
  const [formOpen, setFormOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [toDelete, setToDelete] = useState<Role | null>(null);

  const reloadRoles = () => {
    setLoading(true);
    setError(null);
    setReloadTick((n) => n + 1);
  };

  useEffect(() => {
    let alive = true;
    void rolesService
      .list()
      .then((data) => {
        if (!alive) return;
        setItems(data);
        setError(null);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setError(toUserMessage(normalizeError(e)) || L.loadError);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [reloadTick]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((r) => {
      if (typeFilter === 'system' && !r.isSystem) return false;
      if (typeFilter === 'custom' && r.isSystem) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.title ?? '').toLowerCase().includes(q) ||
        (r.description ?? '').toLowerCase().includes(q)
      );
    });
  }, [items, search, typeFilter]);

  const hasFilters = Boolean(search.trim()) || typeFilter !== TYPE_ALL;

  const handleDelete = async () => {
    if (!toDelete) return;
    try {
      await rolesService.remove(toDelete.id);
      toast.success(L.deleted);
      setToDelete(null);
      reloadRoles();
    } catch (e) {
      const parsed = normalizeError(e);
      toast.error(toUserMessage(parsed) || L.deleteError);
    }
  };

  const columns = useMemo<DataTableColumn<Role>[]>(
    () => [
      {
        id: 'role',
        header: L.roleTitle,
        className: 'min-w-52 whitespace-normal',
        cell: (r) => (
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-(--text-strong)">{r.title || r.name}</span>
              <StatusBadge
                tone={r.isSystem ? 'amber' : 'blue'}
                label={r.isSystem ? L.systemRole : L.customRole}
              />
            </div>
            <span className="mt-0.5 block font-mono text-[11px] text-(--text-muted)">{r.name}</span>
            {r.description ? (
              <span className="mt-1 block text-xs text-(--text-secondary) xl:hidden">
                {r.description}
              </span>
            ) : null}
          </div>
        ),
      },
      {
        id: 'permissions',
        header: L.permissions,
        className: 'min-w-60 whitespace-normal',
        cell: (r) => (
          <ModuleAccessPills role={r.name} modulePermissions={r.permissions} />
        ),
      },
      {
        id: 'description',
        header: L.description,
        className: 'hidden min-w-52 whitespace-normal xl:table-cell',
        cell: (r) => (
          <span className="text-xs text-(--text-secondary)">{r.description || '—'}</span>
        ),
      },
      {
        id: 'userCount',
        header: L.userCount,
        className: 'min-w-24 text-center',
        cell: (r) => (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-(--border-subtle) bg-(--surface-inset) px-2.5 py-1 text-xs font-medium text-(--text-secondary) tabular-nums">
            <Users className="size-3 text-(--gold)" aria-hidden="true" />
            {r.userCount}
          </span>
        ),
      },
      {
        id: 'actions',
        header: lo.table.actions,
        cell: (r) => (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label={`${L.edit} ${r.title || r.name}`}
              onClick={() => {
                setEditingRole(r);
                setFormOpen(true);
              }}
            >
              <Pencil aria-hidden="true" />
            </Button>
            {!r.isSystem ? (
              <Button
                variant="ghost"
                size="icon"
                disabled={r.userCount > 0}
                title={r.userCount > 0 ? L.cannotDeleteWithUsers : L.delete}
                aria-label={`${L.delete} ${r.title || r.name}`}
                onClick={() => setToDelete(r)}
                className="text-destructive hover:bg-destructive/10"
              >
                <Trash2 aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        eyebrow={lo.admin.section}
        title={L.title}
        meta={!loading ? L.totalCount(items.length) : undefined}
        actions={
          <Button
            onClick={() => {
              setEditingRole(null);
              setFormOpen(true);
            }}
          >
            <Plus aria-hidden="true" />
            {L.add}
          </Button>
        }
      />

      <div className="glass flex flex-wrap items-center gap-3 rounded-2xl p-4 sm:p-5">
        <SearchInput
          className="w-full sm:w-72"
          value={search}
          onChange={setSearch}
          placeholder={L.searchPlaceholder}
          aria-label={L.searchLabel}
        />
        <FilterChips
          ariaLabel={L.typeFilter}
          value={typeFilter}
          onChange={setTypeFilter}
          options={[
            { value: TYPE_ALL, label: L.typeAll },
            { value: 'system', label: L.systemRole },
            { value: 'custom', label: L.customRole },
          ]}
        />
        {hasFilters ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch('');
              setTypeFilter(TYPE_ALL);
            }}
            className="ml-auto gap-1.5 text-xs text-(--text-muted)"
          >
            <X className="size-3.5" aria-hidden="true" />
            {lo.users.clearFilters}
          </Button>
        ) : null}
      </div>

      {error ? (
        <AlertBanner
          tone="rose"
          title={error}
          action={
            <Button variant="secondary" size="sm" onClick={reloadRoles}>
              {lo.common.retry}
            </Button>
          }
        />
      ) : null}

      <DataTable
        caption={L.caption}
        columns={columns}
        data={filteredItems}
        getRowId={(r) => r.id}
        total={filteredItems.length}
        page={1}
        pageSize={Math.max(filteredItems.length, 10)}
        onPageChange={() => {}}
        isLoading={loading}
        emptyTitle={L.emptyTitle}
        emptyDescription={L.emptyDescription}
      />

      <RoleFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        role={editingRole}
        onSaved={reloadRoles}
      />

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => {
          if (!open) setToDelete(null);
        }}
        title={L.deleteTitle}
        description={toDelete ? L.deleteDescription(toDelete.title || toDelete.name) : undefined}
        confirmLabel={L.delete}
        onConfirm={handleDelete}
      />
    </div>
  );
}
