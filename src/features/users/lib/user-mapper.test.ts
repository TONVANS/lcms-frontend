import { describe, expect, it } from 'vitest';
import {
  emptyUserForm,
  fromAdminUser,
  userCreateSchema,
  userEditSchema,
  type UserFormValues,
} from '../schemas/user.schema';
import type { AdminUser } from '../types';
import {
  clampMatrixForRole,
  diffUserUpdate,
  hasCustomPermissionOverride,
  hrmToFormPatch,
  impliesAllPermissions,
  permissionSummary,
  rolePermissionsToMatrix,
  toAdminUser,
  toCreatePayload,
} from './user-mapper';

const EMPTY_PERM = {
  canView: false,
  canUpload: false,
  canEdit: false,
  canDelete: false,
  canDownload: false,
};

const FULL_PERM = {
  canView: true,
  canUpload: true,
  canEdit: true,
  canDelete: true,
  canDownload: true,
};

function makeAdminUser(overrides: Partial<AdminUser> = {}): AdminUser {
  return {
    id: 'usr-1',
    employeeCode: 'EDL-001',
    username: 'edl001',
    fullName: 'Somsak Sisouvanh',
    email: 'somsak@edl.com.la',
    phone: '02055555555',
    department: 'ຫ້ອງການສຳນັກງານໃຫຍ່',
    division: 'ພະແນກສັນຍາທົ່ວໄປ',
    position: 'ວິຊາການ',
    role: 'MAIN_USER',
    roleId: 'role-main-1',
    roleTitle: 'ຜູ້ໃຊ້ຫຼັກ',
    isActive: true,
    createdAt: null,
    canView: true,
    canUpload: false,
    canEdit: false,
    canDelete: false,
    canDownload: false,
    ...overrides,
  };
}

describe('User Mapper — RBAC v2 (roleId, inherit vs override, 3 pillars)', () => {
  it('maps raw backend user including roleId, roleTitle, permissionsByModule and modulePermissions', () => {
    const raw = {
      id: 'usr-1',
      employeeCode: 'EDL-001',
      fullName: 'John Doe',
      role: 'POWER_AUDITOR',
      roleId: 'role-123',
      roleTitle: 'ນາຍຊ່າງກວດສອບສັນຍາໄຟຟ້າ',
      permissionsByModule: {
        POWER_CONTRACTS: { canView: true, canUpload: true, canEdit: false, canDelete: false, canDownload: true },
      },
      modulePermissions: [
        { module: 'power_contracts', canView: true, canUpload: true, canEdit: false, canDelete: false, canDownload: true },
      ],
    };

    const user = toAdminUser(raw);
    expect(user.id).toBe('usr-1');
    expect(user.role).toBe('POWER_AUDITOR');
    expect(user.roleId).toBe('role-123');
    expect(user.roleTitle).toBe('ນາຍຊ່າງກວດສອບສັນຍາໄຟຟ້າ');
    expect(user.permissionsByModule?.POWER_CONTRACTS.canView).toBe(true);
    expect(user.modulePermissions).toHaveLength(1);
    expect(user.modulePermissions?.[0].module).toBe('POWER_CONTRACTS');
    expect(hasCustomPermissionOverride(user)).toBe(true);
  });

  it('impliesAllPermissions returns true ONLY for ADMIN (not MAIN_USER)', () => {
    expect(impliesAllPermissions('ADMIN')).toBe(true);
    expect(impliesAllPermissions('MAIN_USER')).toBe(false);
    expect(impliesAllPermissions('DEPARTMENT_HEAD')).toBe(false);
    expect(impliesAllPermissions('CUSTOM_ROLE')).toBe(false);
  });

  it('toCreatePayload (inherit mode): sends roleId, role, HRM fallback fields, and OMITS modulePermissions', () => {
    const formValues: UserFormValues = {
      ...emptyUserForm(),
      employeeCode: 'EDL-44652',
      fullName: 'ສົມສັກ ສີສຸວັນ',
      department: 'ຫ້ອງການສຳນັກງານໃຫຍ່',
      division: 'ພະແນກສັນຍາທົ່ວໄປ',
      email: 'somsak@edl.com.la',
      phone: '02055555555',
      role: 'MAIN_USER',
      roleId: 'role-999',
      useCustomPermissions: false,
      modulePermissions: {
        CONTRACTS: { ...FULL_PERM, canDelete: false },
        POWER_CONTRACTS: { ...EMPTY_PERM },
        LEGAL_AND_DISPUTE: { ...EMPTY_PERM },
      },
    };

    const payload = toCreatePayload(formValues);
    expect(payload).toEqual({
      employeeCode: 'EDL-44652',
      role: 'MAIN_USER',
      roleId: 'role-999',
      division: 'ພະແນກສັນຍາທົ່ວໄປ',
      department: 'ຫ້ອງການສຳນັກງານໃຫຍ່',
      fullName: 'ສົມສັກ ສີສຸວັນ',
      email: 'somsak@edl.com.la',
      phone: '02055555555',
      canView: true,
      canUpload: true,
      canEdit: true,
      canDelete: false,
      canDownload: true,
    });
    expect(payload.modulePermissions).toBeUndefined();
  });

  it('toCreatePayload (override mode): sends all 4 backend module rows including all-false modules', () => {
    const formValues: UserFormValues = {
      ...emptyUserForm(),
      employeeCode: 'EDL-001',
      division: 'ພະແນກສັນຍາທົ່ວໄປ',
      role: 'MAIN_USER',
      roleId: 'role-1',
      useCustomPermissions: true,
      modulePermissions: {
        CONTRACTS: { ...EMPTY_PERM },
        POWER_CONTRACTS: { canView: true, canUpload: false, canEdit: false, canDelete: false, canDownload: true },
        LEGAL_AND_DISPUTE: { ...FULL_PERM },
      },
    };

    const payload = toCreatePayload(formValues);
    expect(payload).toEqual({
      employeeCode: 'EDL-001',
      role: 'MAIN_USER',
      roleId: 'role-1',
      division: 'ພະແນກສັນຍາທົ່ວໄປ',
      canView: true,
      canUpload: true,
      canEdit: true,
      canDelete: true,
      canDownload: true,
      modulePermissions: [
        { module: 'CONTRACTS', ...EMPTY_PERM },
        {
          module: 'POWER_CONTRACTS',
          canView: true,
          canUpload: false,
          canEdit: false,
          canDelete: false,
          canDownload: true,
        },
        { module: 'LEGAL_DOCUMENTS', ...FULL_PERM },
        { module: 'LEGAL_CASES', ...FULL_PERM },
      ],
    });
  });

  it('toCreatePayload clamps DEPARTMENT_HEAD overrides to read-only audit (canView & canDownload only)', () => {
    const formValues: UserFormValues = {
      ...emptyUserForm(),
      employeeCode: 'EDL-HEAD',
      role: 'DEPARTMENT_HEAD',
      roleId: 'role-head',
      useCustomPermissions: true,
      modulePermissions: {
        CONTRACTS: { ...FULL_PERM },
        POWER_CONTRACTS: { canView: true, canUpload: true, canEdit: false, canDelete: false, canDownload: false },
        LEGAL_AND_DISPUTE: { ...EMPTY_PERM },
      },
    };

    const payload = toCreatePayload(formValues);
    expect(payload.canView).toBe(true);
    expect(payload.canDownload).toBe(true);
    expect(payload.canUpload).toBe(false);
    expect(payload.canEdit).toBe(false);
    expect(payload.canDelete).toBe(false);
    expect(payload.modulePermissions).toEqual([
      { module: 'CONTRACTS', canView: true, canUpload: false, canEdit: false, canDelete: false, canDownload: true },
      { module: 'POWER_CONTRACTS', canView: true, canUpload: false, canEdit: false, canDelete: false, canDownload: false },
      { module: 'LEGAL_DOCUMENTS', ...EMPTY_PERM },
      { module: 'LEGAL_CASES', ...EMPTY_PERM },
    ]);
  });

  it('toCreatePayload for ADMIN forces all flags true and omits modulePermissions even if toggle flag was set', () => {
    const formValues: UserFormValues = {
      ...emptyUserForm(),
      employeeCode: 'EDL-ADMIN',
      role: 'ADMIN',
      roleId: 'role-admin',
      useCustomPermissions: true,
    };

    const payload = toCreatePayload(formValues);
    expect(payload.canView).toBe(true);
    expect(payload.canUpload).toBe(true);
    expect(payload.canEdit).toBe(true);
    expect(payload.canDelete).toBe(true);
    expect(payload.canDownload).toBe(true);
    expect(payload.modulePermissions).toBeUndefined();
  });

  it('diffUserUpdate sends modulePermissions: [] when override is OFF to clear overrides on backend', () => {
    const prev = makeAdminUser({
      role: 'MAIN_USER',
      roleId: 'role-main-1',
      division: 'ພະແນກສັນຍາທົ່ວໄປ',
      department: 'ຫ້ອງການສຳນັກງານໃຫຍ່',
      modulePermissions: [{ module: 'CONTRACTS', ...FULL_PERM }],
    });

    const values: UserFormValues = {
      ...fromAdminUser(prev),
      role: 'POWER_AUDITOR',
      roleId: 'role-auditor-2',
      department: 'ຝ່າຍກົດໝາຍ',
      useCustomPermissions: false,
      modulePermissions: {
        CONTRACTS: { ...EMPTY_PERM },
        POWER_CONTRACTS: { canView: true, canUpload: false, canEdit: false, canDelete: false, canDownload: true },
        LEGAL_AND_DISPUTE: { ...EMPTY_PERM },
      },
    };

    const patch = diffUserUpdate(values, prev);
    expect(patch).toEqual({
      role: 'POWER_AUDITOR',
      roleId: 'role-auditor-2',
      isActive: true,
      department: 'ຝ່າຍກົດໝາຍ',
      canView: true,
      canUpload: false,
      canEdit: false,
      canDelete: false,
      canDownload: true,
      modulePermissions: [],
    });
  });

  it('diffUserUpdate sends all 4 module rows when override is ON', () => {
    const prev = makeAdminUser();
    const values: UserFormValues = {
      ...fromAdminUser(prev),
      useCustomPermissions: true,
      modulePermissions: {
        CONTRACTS: { canView: true, canUpload: true, canEdit: false, canDelete: false, canDownload: true },
        POWER_CONTRACTS: { ...EMPTY_PERM },
        LEGAL_AND_DISPUTE: { ...EMPTY_PERM },
      },
    };

    const patch = diffUserUpdate(values, prev);
    expect(patch.roleId).toBe('role-main-1');
    expect(patch.modulePermissions).toEqual([
      { module: 'CONTRACTS', canView: true, canUpload: true, canEdit: false, canDelete: false, canDownload: true },
      { module: 'POWER_CONTRACTS', ...EMPTY_PERM },
      { module: 'LEGAL_DOCUMENTS', ...EMPTY_PERM },
      { module: 'LEGAL_CASES', ...EMPTY_PERM },
    ]);
  });

  it('fromAdminUser detects override state and does not smear legacy flat flags across pillars', () => {
    const inheritedUser = makeAdminUser({
      role: 'MAIN_USER',
      canView: true,
      canUpload: true,
      canEdit: true,
      canDelete: true,
      canDownload: true,
      permissionsByModule: {
        CONTRACTS: { ...FULL_PERM },
        POWER_CONTRACTS: { ...EMPTY_PERM },
      },
      modulePermissions: [],
    });

    const formInherited = fromAdminUser(inheritedUser);
    expect(formInherited.useCustomPermissions).toBe(false);
    expect(formInherited.modulePermissions.CONTRACTS.canView).toBe(true);
    expect(formInherited.modulePermissions.POWER_CONTRACTS.canView).toBe(false);
    expect(formInherited.modulePermissions.LEGAL_AND_DISPUTE.canView).toBe(false);

    const overrideUser = makeAdminUser({
      role: 'EDITOR',
      modulePermissions: [
        { module: 'LEGAL_DOCUMENTS', canView: true, canUpload: true, canEdit: false, canDelete: false, canDownload: false },
      ],
    });
    const formOverride = fromAdminUser(overrideUser);
    expect(formOverride.useCustomPermissions).toBe(true);
    expect(formOverride.modulePermissions.LEGAL_AND_DISPUTE.canView).toBe(true);
    expect(formOverride.modulePermissions.LEGAL_AND_DISPUTE.canUpload).toBe(true);
    expect(formOverride.modulePermissions.CONTRACTS.canView).toBe(false);
  });

  it('rolePermissionsToMatrix builds 3-pillar preview from Role permissions and clamps DEPARTMENT_HEAD', () => {
    const customMatrix = rolePermissionsToMatrix('POWER_AUDITOR', [
      { module: 'POWER_CONTRACTS', canView: true, canUpload: false, canEdit: false, canDelete: false, canDownload: true },
      { module: 'LEGAL_CASES', canView: true, canUpload: false, canEdit: false, canDelete: false, canDownload: false },
    ]);
    expect(customMatrix.CONTRACTS.canView).toBe(false);
    expect(customMatrix.POWER_CONTRACTS).toEqual({
      canView: true,
      canUpload: false,
      canEdit: false,
      canDelete: false,
      canDownload: true,
    });
    expect(customMatrix.LEGAL_AND_DISPUTE.canView).toBe(true);

    const deptHeadFromRole = rolePermissionsToMatrix('DEPARTMENT_HEAD', [
      { module: 'CONTRACTS', ...FULL_PERM },
    ]);
    expect(deptHeadFromRole.CONTRACTS).toEqual({
      canView: true,
      canUpload: false,
      canEdit: false,
      canDelete: false,
      canDownload: true,
    });
    expect(deptHeadFromRole.POWER_CONTRACTS.canView).toBe(false);

    const deptHeadFallback = rolePermissionsToMatrix('DEPARTMENT_HEAD', []);
    expect(deptHeadFallback.CONTRACTS.canView).toBe(true);
    expect(deptHeadFallback.POWER_CONTRACTS.canDownload).toBe(true);
    expect(deptHeadFallback.LEGAL_AND_DISPUTE.canUpload).toBe(false);

    const clamped = clampMatrixForRole('DEPARTMENT_HEAD', {
      CONTRACTS: { ...FULL_PERM },
      POWER_CONTRACTS: { ...FULL_PERM },
      LEGAL_AND_DISPUTE: { ...FULL_PERM },
    });
    expect(clamped.CONTRACTS.canUpload).toBe(false);
    expect(clamped.CONTRACTS.canDownload).toBe(true);
  });

  it('allows non-core divisions from HRM / DB without failing validation', () => {
    const patch = hrmToFormPatch({
      employeeCode: 'EDL-99',
      fullName: 'IT Staff',
      department: 'ຝ່າຍໄອທີ',
      division: 'ພະແນກພັດທະນາລະບົບ',
      position: 'Engineer',
      email: 'it@edl.com.la',
      phone: '02099999999',
    });
    expect(patch.division).toBe('ພະແນກພັດທະນາລະບົບ');

    const createParsed = userCreateSchema.safeParse({
      ...emptyUserForm(),
      employeeCode: 'EDL-99',
      division: 'ພະແນກພັດທະນາລະບົບ',
    });
    expect(createParsed.success).toBe(true);

    const editParsed = userEditSchema.safeParse({
      ...emptyUserForm(),
      employeeCode: 'EDL-99',
      division: 'ພະແນກພັດທະນາລະບົບ',
    });
    expect(editParsed.success).toBe(true);
  });

  it('correctly provides permissionSummary for ADMIN, MAIN_USER, and Custom Roles', () => {
    const adminUser = makeAdminUser({ role: 'ADMIN' });
    expect(permissionSummary(adminUser)).toContain('ທຸກສິດທິ');

    const mainUser = makeAdminUser({
      role: 'MAIN_USER',
      permissionsByModule: {
        CONTRACTS: { ...FULL_PERM },
        POWER_CONTRACTS: { ...EMPTY_PERM },
        LEGAL_AND_DISPUTE: { ...EMPTY_PERM },
      },
    });
    expect(permissionSummary(mainUser)).toBe('ສັນຍາທົ່ວໄປ');

    const customNoAccess = makeAdminUser({
      role: 'CUSTOM_ROLE',
      permissionsByModule: {
        CONTRACTS: { ...EMPTY_PERM },
        POWER_CONTRACTS: { ...EMPTY_PERM },
        LEGAL_AND_DISPUTE: { ...EMPTY_PERM },
      },
    });
    expect(permissionSummary(customNoAccess)).toBe('ບໍ່ມີສິດທິ');
  });
});
