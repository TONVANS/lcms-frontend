import { z } from 'zod';
import { lo } from '@/lib/i18n/lo';
import type { CoreModuleKey, ModulePermission } from '@/types/domain';
import type { AdminUser } from '../types';

const v = lo.users.validation;

const optionalText = z.string(v.invalid).trim().max(200, v.textMax);

const modulePermissionShape = z.object({
  canView: z.boolean(),
  canUpload: z.boolean(),
  canEdit: z.boolean(),
  canDelete: z.boolean(),
  canDownload: z.boolean(),
});

const shape = {
  fullName: optionalText,
  department: optionalText,
  division: optionalText,
  email: z
    .string(v.invalid)
    .trim()
    .max(200, v.textMax)
    .refine((s) => s === '' || z.email().safeParse(s).success, v.emailInvalid),
  phone: z
    .string(v.invalid)
    .trim()
    .max(30, v.textMax)
    .refine((s) => s === '' || /^\+?[0-9][0-9\s-]{3,}$/.test(s), v.phoneInvalid),
  role: z.string(v.required).min(1, v.required),
  roleId: z.string().optional(),
  useCustomPermissions: z.boolean(),
  canView: z.boolean(),
  canUpload: z.boolean(),
  canEdit: z.boolean(),
  canDelete: z.boolean(),
  canDownload: z.boolean(),
  isActive: z.boolean(),
  modulePermissions: z.object({
    CONTRACTS: modulePermissionShape,
    POWER_CONTRACTS: modulePermissionShape,
    LEGAL_AND_DISPUTE: modulePermissionShape,
  }),
};

export const userCreateSchema = z.object(
  {
    employeeCode: z
      .string(v.required)
      .trim()
      .min(1, v.required)
      .max(50, v.textMax)
      .regex(/^[A-Za-z0-9_-]+$/, v.employeeCodeFormat),
    ...shape,
  },
  v.invalid,
);

/** Edit never changes the employee code, so it is not validated. */
export const userEditSchema = z.object({ employeeCode: z.string(), ...shape }, v.invalid);

export type UserFormValues = z.infer<typeof userCreateSchema>;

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

function mergePerms(a?: ModulePermission, b?: ModulePermission): ModulePermission {
  return {
    canView: Boolean(a?.canView || b?.canView),
    canUpload: Boolean(a?.canUpload || b?.canUpload),
    canEdit: Boolean(a?.canEdit || b?.canEdit),
    canDelete: Boolean(a?.canDelete || b?.canDelete),
    canDownload: Boolean(a?.canDownload || b?.canDownload),
  };
}

function clampDeptHead(perm: ModulePermission): ModulePermission {
  return {
    canView: perm.canView,
    canUpload: false,
    canEdit: false,
    canDelete: false,
    canDownload: perm.canDownload,
  };
}

export function emptyUserForm(): UserFormValues {
  return {
    employeeCode: '',
    fullName: '',
    department: '',
    division: '',
    email: '',
    phone: '',
    role: 'VIEWER',
    roleId: undefined,
    useCustomPermissions: false,
    canView: false,
    canUpload: false,
    canEdit: false,
    canDelete: false,
    canDownload: false,
    isActive: true,
    modulePermissions: {
      CONTRACTS: emptyPerm(),
      POWER_CONTRACTS: emptyPerm(),
      LEGAL_AND_DISPUTE: emptyPerm(),
    },
  };
}

export function fromAdminUser(u: AdminUser): UserFormValues {
  const isAdmin = u.role === 'ADMIN';
  const isDeptHead = u.role === 'DEPARTMENT_HEAD';
  const hasOverride = !isAdmin && Array.isArray(u.modulePermissions) && u.modulePermissions.length > 0;
  const hasEffectiveMap = Boolean(u.permissionsByModule && Object.keys(u.permissionsByModule).length > 0);

  const findOverridePerm = (key: CoreModuleKey): ModulePermission | null => {
    if (!hasOverride || !u.modulePermissions) return null;
    const direct = u.modulePermissions.find((m) => m.module.toUpperCase() === key);
    if (direct) {
      return {
        canView: direct.canView,
        canUpload: direct.canUpload,
        canEdit: direct.canEdit,
        canDelete: direct.canDelete,
        canDownload: direct.canDownload,
      };
    }
    if (key === 'LEGAL_AND_DISPUTE') {
      const docs = u.modulePermissions.find((m) => m.module.toUpperCase() === 'LEGAL_DOCUMENTS');
      const cases = u.modulePermissions.find((m) => m.module.toUpperCase() === 'LEGAL_CASES');
      if (docs || cases) {
        return mergePerms(docs, cases);
      }
    }
    return null;
  };

  const findEffectivePerm = (key: CoreModuleKey): ModulePermission | null => {
    if (!hasEffectiveMap || !u.permissionsByModule) return null;
    const direct = u.permissionsByModule[key];
    if (direct) return { ...direct };
    if (key === 'LEGAL_AND_DISPUTE') {
      const docs = u.permissionsByModule.LEGAL_DOCUMENTS;
      const cases = u.permissionsByModule.LEGAL_CASES;
      if (docs || cases) {
        return mergePerms(docs, cases);
      }
    }
    return null;
  };

  const getPillarPerm = (key: CoreModuleKey): ModulePermission => {
    if (isAdmin) return fullPerm();

    let resolved: ModulePermission;
    if (hasOverride) {
      resolved = findOverridePerm(key) ?? findEffectivePerm(key) ?? emptyPerm();
    } else if (hasEffectiveMap) {
      resolved = findEffectivePerm(key) ?? emptyPerm();
    } else {
      // Legacy fallback only when neither modulePermissions nor permissionsByModule was returned
      resolved = {
        canView: u.canView,
        canUpload: u.canUpload,
        canEdit: u.canEdit,
        canDelete: u.canDelete,
        canDownload: u.canDownload,
      };
    }

    return isDeptHead ? clampDeptHead(resolved) : resolved;
  };

  return {
    employeeCode: u.employeeCode ?? '',
    fullName: u.fullName,
    department: u.department ?? '',
    division: u.division ?? '',
    email: u.email ?? '',
    phone: u.phone ?? '',
    role: u.role,
    roleId: u.roleId ?? undefined,
    useCustomPermissions: hasOverride,
    canView: u.canView,
    canUpload: u.canUpload,
    canEdit: u.canEdit,
    canDelete: u.canDelete,
    canDownload: u.canDownload,
    isActive: u.isActive,
    modulePermissions: {
      CONTRACTS: getPillarPerm('CONTRACTS'),
      POWER_CONTRACTS: getPillarPerm('POWER_CONTRACTS'),
      LEGAL_AND_DISPUTE: getPillarPerm('LEGAL_AND_DISPUTE'),
    },
  };
}
