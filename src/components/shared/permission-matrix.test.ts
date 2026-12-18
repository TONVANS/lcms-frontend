import { describe, expect, it } from 'vitest';
import { extractPillarMatrix, getDivisionPillar } from './permission-matrix';

describe('PermissionMatrix helpers', () => {
  it('maps each of the 3 Core Divisions to its matching Pillar key', () => {
    expect(getDivisionPillar('ພະແນກສັນຍາທົ່ວໄປ')).toBe('CONTRACTS');
    expect(getDivisionPillar('ພະແນກສັນຍາຊື້-ຂາຍໄຟຟ້າ')).toBe('POWER_CONTRACTS');
    expect(getDivisionPillar('ພະແນກນິຕິກຳ ແລະ ແກ້ໄຂຂໍ້ຂັດແຍ່ງ')).toBe('LEGAL_AND_DISPUTE');
    expect(getDivisionPillar('ພະແນກໄອທີ')).toBeNull();
    expect(getDivisionPillar(null)).toBeNull();
  });

  it('extractPillarMatrix merges LEGAL_DOCUMENTS and LEGAL_CASES into LEGAL_AND_DISPUTE', () => {
    const matrix = extractPillarMatrix({
      role: 'LEGAL_OFFICER',
      modulePermissions: [
        { module: 'LEGAL_DOCUMENTS', canView: true, canUpload: true, canEdit: false, canDelete: false, canDownload: false },
        { module: 'LEGAL_CASES', canView: true, canUpload: false, canEdit: false, canDelete: false, canDownload: true },
      ],
    });

    expect(matrix.CONTRACTS.canView).toBe(false);
    expect(matrix.POWER_CONTRACTS.canView).toBe(false);
    expect(matrix.LEGAL_AND_DISPUTE).toEqual({
      canView: true,
      canUpload: true,
      canEdit: false,
      canDelete: false,
      canDownload: true,
    });
  });

  it('extractPillarMatrix gives ADMIN full access and clamps DEPARTMENT_HEAD to read-only audit', () => {
    const admin = extractPillarMatrix({ role: 'ADMIN' });
    expect(admin.CONTRACTS.canDelete).toBe(true);
    expect(admin.POWER_CONTRACTS.canUpload).toBe(true);
    expect(admin.LEGAL_AND_DISPUTE.canEdit).toBe(true);

    const head = extractPillarMatrix({
      role: 'DEPARTMENT_HEAD',
      modulePermissions: [
        { module: 'CONTRACTS', canView: true, canUpload: true, canEdit: true, canDelete: true, canDownload: true },
      ],
    });
    expect(head.CONTRACTS).toEqual({
      canView: true,
      canUpload: false,
      canEdit: false,
      canDelete: false,
      canDownload: true,
    });
    expect(head.POWER_CONTRACTS.canView).toBe(false);
  });
});
