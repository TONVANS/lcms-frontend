import { toStr } from '@/lib/api/envelope';
import { lo } from '@/lib/i18n/lo';
import type { CoreModuleKey, ModulePermission } from '@/types/domain';
import type { UserFormValues } from '../schemas/user.schema';
import {
  PERMISSION_KEYS,
  type AdminUser,
  type HrmEmployee,
  type ModulePermissionDto,
  type PermissionFlags,
  type UserCreatePayload,
  type UserUpdatePayload,
} from '../types';

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Rec) : {});

export type PillarMatrix = Record<CoreModuleKey, ModulePermission>;

function emptyPerm(): ModulePermission {
  return {
    canView: false,
    canUpload: false,
    canEdit: false,
    canDelete: false,
    canDownload: false,
  };
}

function fullPerm(): ModulePermission {
  return {
    canView: true,
    canUpload: true,
    canEdit: true,
    canDelete: true,
    canDownload: true,
  };
}

export function emptyPillarMatrix(): PillarMatrix {
  return {
    CONTRACTS: emptyPerm(),
    POWER_CONTRACTS: emptyPerm(),
    LEGAL_AND_DISPUTE: emptyPerm(),
  };
}

export function fullPillarMatrix(): PillarMatrix {
  return {
    CONTRACTS: fullPerm(),
    POWER_CONTRACTS: fullPerm(),
    LEGAL_AND_DISPUTE: fullPerm(),
  };
}

function clampDeptHeadPerm(p: ModulePermission): ModulePermission {
  return {
    canView: p.canView,
    canUpload: false,
    canEdit: false,
    canDelete: false,
    canDownload: p.canDownload,
  };
}

/** Enforces role invariants (ADMIN = full access, DEPARTMENT_HEAD = read-only audit). */
export function clampMatrixForRole(role: string, matrix: PillarMatrix): PillarMatrix {
  if (role === 'ADMIN') {
    return fullPillarMatrix();
  }
  if (role === 'DEPARTMENT_HEAD') {
    return {
      CONTRACTS: clampDeptHeadPerm(matrix.CONTRACTS),
      POWER_CONTRACTS: clampDeptHeadPerm(matrix.POWER_CONTRACTS),
      LEGAL_AND_DISPUTE: clampDeptHeadPerm(matrix.LEGAL_AND_DISPUTE),
    };
  }
  return {
    CONTRACTS: { ...matrix.CONTRACTS },
    POWER_CONTRACTS: { ...matrix.POWER_CONTRACTS },
    LEGAL_AND_DISPUTE: { ...matrix.LEGAL_AND_DISPUTE },
  };
}

/** Builds a 3-pillar matrix preview from a backend Role's permissions array. */
export function rolePermissionsToMatrix(
  roleName: string,
  rolePermissions?: readonly ModulePermissionDto[],
): PillarMatrix {
  if (roleName === 'ADMIN') {
    return fullPillarMatrix();
  }

  const perms = rolePermissions ?? [];
  if (roleName === 'DEPARTMENT_HEAD' && perms.length === 0) {
    const audit: ModulePermission = {
      canView: true,
      canUpload: false,
      canEdit: false,
      canDelete: false,
      canDownload: true,
    };
    return {
      CONTRACTS: { ...audit },
      POWER_CONTRACTS: { ...audit },
      LEGAL_AND_DISPUTE: { ...audit },
    };
  }

  const out = emptyPillarMatrix();
  for (const p of perms) {
    const mod = String(p.module).toUpperCase();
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
  }

  return clampMatrixForRole(roleName, out);
}

/** Expands 3-pillar UI matrix into all 4 backend DB module rows (including all-false rows). */
export function toBackendModulePermissions(role: string, matrix: PillarMatrix): ModulePermissionDto[] {
  const clamped = clampMatrixForRole(role, matrix);
  return [
    { module: 'CONTRACTS', ...clamped.CONTRACTS },
    { module: 'POWER_CONTRACTS', ...clamped.POWER_CONTRACTS },
    { module: 'LEGAL_DOCUMENTS', ...clamped.LEGAL_AND_DISPUTE },
    { module: 'LEGAL_CASES', ...clamped.LEGAL_AND_DISPUTE },
  ];
}

function parseModulePerm(v: unknown): ModulePermission {
  const r = rec(v);
  return {
    canView: r.canView === true,
    canUpload: r.canUpload === true,
    canEdit: r.canEdit === true,
    canDelete: r.canDelete === true,
    canDownload: r.canDownload === true,
  };
}

export function toAdminUser(raw: unknown): AdminUser {
  const r = rec(raw);
  const roleObj = typeof r.role === 'object' && r.role !== null && !Array.isArray(r.role) ? rec(r.role) : null;
  const role = (roleObj ? toStr(roleObj.name) : toStr(r.role)) ?? 'VIEWER';
  const roleId = toStr(r.roleId) ?? (roleObj ? toStr(roleObj.id) : null);
  const roleTitle = toStr(r.roleTitle) ?? (roleObj ? toStr(roleObj.title) : null);

  // Parse permissionsByModule
  let permissionsByModule: Record<string, ModulePermission> | undefined;
  if (r.permissionsByModule && typeof r.permissionsByModule === 'object' && !Array.isArray(r.permissionsByModule)) {
    permissionsByModule = {};
    for (const [k, v] of Object.entries(r.permissionsByModule as Record<string, unknown>)) {
      permissionsByModule[k.toUpperCase()] = parseModulePerm(v);
    }
  }

  // Parse user-specific modulePermissions array
  const rawModulePerms = Array.isArray(r.modulePermissions)
    ? r.modulePermissions
    : Array.isArray(r.userModulePermissions)
      ? r.userModulePermissions
      : null;

  let modulePermissions: ModulePermissionDto[] | undefined;
  if (rawModulePerms) {
    modulePermissions = rawModulePerms.map((item) => {
      const it = rec(item);
      return {
        module: (toStr(it.module) ?? '').toUpperCase(),
        ...parseModulePerm(it),
      };
    });
  }

  return {
    id: toStr(r.id) ?? '',
    employeeCode: toStr(r.employeeCode),
    username: toStr(r.username),
    fullName: toStr(r.fullName) ?? '',
    email: toStr(r.email),
    phone: toStr(r.phone),
    department: toStr(r.department),
    division: toStr(r.division),
    unit: toStr(r.unit),
    position: toStr(r.position),
    role,
    roleId,
    roleTitle,
    canView: r.canView === true,
    canUpload: r.canUpload === true,
    canEdit: r.canEdit === true,
    canDelete: r.canDelete === true,
    canDownload: r.canDownload === true,
    isActive: r.isActive === false ? false : true,
    createdAt: toStr(r.createdAt),
    permissionsByModule,
    modulePermissions,
  };
}

export function toHrmEmployee(raw: unknown, requestedCode = ''): HrmEmployee {
  const r = rec(raw);
  const joined = [toStr(r.firstName), toStr(r.lastName)].filter(Boolean).join(' ');
  return {
    employeeCode: toStr(r.employeeCode) ?? toStr(r.empCode) ?? requestedCode,
    fullName: toStr(r.fullName) ?? toStr(r.name) ?? (joined || null),
    department: toStr(r.department),
    division: toStr(r.division),
    position: toStr(r.position),
    email: toStr(r.email),
    phone: toStr(r.phone),
  };
}

/** Form fields an HRM profile can fill; empty values are skipped. */
export function hrmToFormPatch(
  e: HrmEmployee,
): Partial<Pick<UserFormValues, 'fullName' | 'department' | 'division' | 'email' | 'phone'>> {
  const out: Partial<Pick<UserFormValues, 'fullName' | 'department' | 'division' | 'email' | 'phone'>> = {};
  if (e.fullName) out.fullName = e.fullName;
  if (e.department) out.department = e.department;
  if (e.division) out.division = e.division;
  if (e.email) out.email = e.email;
  if (e.phone) out.phone = e.phone;
  return out;
}

/** Only ADMIN holds full permissions automatically under RBAC v2. */
export function impliesAllPermissions(r: string): boolean {
  return r === 'ADMIN';
}

/** Returns true when a non-ADMIN user has explicit user-specific module permission overrides. */
export function hasCustomPermissionOverride(u: Pick<AdminUser, 'role' | 'modulePermissions'>): boolean {
  return u.role !== 'ADMIN' && Array.isArray(u.modulePermissions) && u.modulePermissions.length > 0;
}

export function resolveFlags(r: string, flags: PermissionFlags): PermissionFlags {
  if (impliesAllPermissions(r)) {
    return fullPerm();
  }
  if (r === 'DEPARTMENT_HEAD') {
    return {
      canView: flags.canView,
      canUpload: false,
      canEdit: false,
      canDelete: false,
      canDownload: flags.canDownload,
    };
  }
  return {
    canView: flags.canView,
    canUpload: flags.canUpload,
    canEdit: flags.canEdit,
    canDelete: flags.canDelete,
    canDownload: flags.canDownload,
  };
}

function summarizeFlagsFromMatrix(role: string, matrix: PillarMatrix): PermissionFlags {
  const clamped = clampMatrixForRole(role, matrix);
  const rows = [clamped.CONTRACTS, clamped.POWER_CONTRACTS, clamped.LEGAL_AND_DISPUTE];
  return resolveFlags(role, {
    canView: rows.some((m) => m.canView),
    canUpload: rows.some((m) => m.canUpload),
    canEdit: rows.some((m) => m.canEdit),
    canDelete: rows.some((m) => m.canDelete),
    canDownload: rows.some((m) => m.canDownload),
  });
}

export function toCreatePayload(values: UserFormValues): UserCreatePayload {
  const flags = summarizeFlagsFromMatrix(values.role, values.modulePermissions);

  const out: UserCreatePayload = {
    employeeCode: values.employeeCode.trim(),
    role: values.role,
    canView: flags.canView,
    canUpload: flags.canUpload,
    canEdit: flags.canEdit,
    canDelete: flags.canDelete,
    canDownload: flags.canDownload,
  };

  const roleId = values.roleId?.trim();
  if (roleId) {
    out.roleId = roleId;
  }

  const division = values.division?.trim();
  if (division && division !== '__none__') {
    out.division = division;
  }

  const department = values.department?.trim();
  if (department) {
    out.department = department;
  }

  const fullName = values.fullName?.trim();
  if (fullName) {
    out.fullName = fullName;
  }

  const email = values.email?.trim();
  if (email) {
    out.email = email;
  }

  const phone = values.phone?.trim();
  if (phone) {
    out.phone = phone;
  }

  // Only send modulePermissions when user-specific override is enabled for non-ADMIN
  if (values.role !== 'ADMIN' && values.useCustomPermissions) {
    out.modulePermissions = toBackendModulePermissions(values.role, values.modulePermissions);
  }

  return out;
}

/** Builds UpdateUserDto with roleId, optional org fields, and override/clear modulePermissions. */
export function diffUserUpdate(values: UserFormValues, prev: AdminUser): UserUpdatePayload {
  const flags = summarizeFlagsFromMatrix(values.role, values.modulePermissions);

  const out: UserUpdatePayload = {
    role: values.role,
    isActive: values.isActive,
    canView: flags.canView,
    canUpload: flags.canUpload,
    canEdit: flags.canEdit,
    canDelete: flags.canDelete,
    canDownload: flags.canDownload,
    modulePermissions:
      values.role !== 'ADMIN' && values.useCustomPermissions
        ? toBackendModulePermissions(values.role, values.modulePermissions)
        : [],
  };

  const roleId = values.roleId?.trim();
  if (roleId) {
    out.roleId = roleId;
  }

  const division = values.division?.trim();
  if (division && division !== '__none__' && division !== (prev.division ?? '')) {
    out.division = division;
  }

  const department = values.department?.trim();
  if (department && department !== (prev.department ?? '')) {
    out.department = department;
  }

  return out;
}

export function permissionSummary(u: AdminUser): string {
  if (impliesAllPermissions(u.role)) return lo.users.permissionAll;

  if (u.permissionsByModule && Object.keys(u.permissionsByModule).length > 0) {
    const activePillars: string[] = [];
    if (u.permissionsByModule.CONTRACTS?.canView) {
      activePillars.push(lo.users.pillarShort.CONTRACTS);
    }
    if (u.permissionsByModule.POWER_CONTRACTS?.canView) {
      activePillars.push(lo.users.pillarShort.POWER_CONTRACTS);
    }
    if (
      u.permissionsByModule.LEGAL_AND_DISPUTE?.canView ||
      u.permissionsByModule.LEGAL_DOCUMENTS?.canView ||
      u.permissionsByModule.LEGAL_CASES?.canView
    ) {
      activePillars.push(lo.users.pillarShort.LEGAL_AND_DISPUTE);
    }
    return activePillars.length > 0 ? activePillars.join(', ') : lo.users.permissionNone;
  }

  if (Array.isArray(u.modulePermissions) && u.modulePermissions.length > 0) {
    const activePillars: string[] = [];
    const byMod = new Map(u.modulePermissions.map((m) => [m.module.toUpperCase(), m]));
    if (byMod.get('CONTRACTS')?.canView) {
      activePillars.push(lo.users.pillarShort.CONTRACTS);
    }
    if (byMod.get('POWER_CONTRACTS')?.canView) {
      activePillars.push(lo.users.pillarShort.POWER_CONTRACTS);
    }
    if (
      byMod.get('LEGAL_AND_DISPUTE')?.canView ||
      byMod.get('LEGAL_DOCUMENTS')?.canView ||
      byMod.get('LEGAL_CASES')?.canView
    ) {
      activePillars.push(lo.users.pillarShort.LEGAL_AND_DISPUTE);
    }
    return activePillars.length > 0 ? activePillars.join(', ') : lo.users.permissionNone;
  }

  const parts = PERMISSION_KEYS.filter((k) => u[k]).map((k) => lo.users.permissions[k]);
  return parts.length ? parts.join(' · ') : lo.users.permissionNone;
}
