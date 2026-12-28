/** What each role is, and what it may do. Route rules are tested in src/modules/rbac/tests. */

import { describe, it, expect } from 'vitest';
import {
  UserRole,
  ROLE_PERMISSIONS,
  ROLE_HIERARCHY,
  ROLE_INFO,
  PermissionCategory,
  hasPermission,
  hasAnyPermission,
  hasAllPermissions,
  canManageRole,
  isValidRole,
  getRoleLevel,
} from '@/types/rbac';

// All defined roles in the system
const ALL_ROLES: UserRole[] = [
  'admin',
  'doctor',
  'nurse',
  'receptionist',
  'pharmacist',
  'lab_technician',
  'patient',
];

describe('Roles and permissions', () => {
  describe('Role Definitions', () => {
    it('should have exactly 7 roles defined', () => {
      expect(Object.keys(ROLE_HIERARCHY)).toHaveLength(7);
      expect(Object.keys(ROLE_PERMISSIONS)).toHaveLength(7);
      expect(Object.keys(ROLE_INFO)).toHaveLength(7);
    });

    it('should have all roles defined in ROLE_HIERARCHY', () => {
      ALL_ROLES.forEach((role) => {
        expect(ROLE_HIERARCHY[role]).toBeDefined();
        expect(typeof ROLE_HIERARCHY[role]).toBe('number');
      });
    });

    it('should have all roles defined in ROLE_PERMISSIONS', () => {
      ALL_ROLES.forEach((role) => {
        expect(ROLE_PERMISSIONS[role]).toBeDefined();
        expect(Array.isArray(ROLE_PERMISSIONS[role])).toBe(true);
      });
    });

    it('should have all roles defined in ROLE_INFO', () => {
      ALL_ROLES.forEach((role) => {
        expect(ROLE_INFO[role]).toBeDefined();
        expect(ROLE_INFO[role].label).toBeDefined();
        expect(ROLE_INFO[role].description).toBeDefined();
        expect(ROLE_INFO[role].color).toBeDefined();
        expect(ROLE_INFO[role].icon).toBeDefined();
      });
    });
  });

  describe('Role Hierarchy', () => {
    it('should have admin at the highest level', () => {
      const maxLevel = Math.max(...Object.values(ROLE_HIERARCHY));
      expect(ROLE_HIERARCHY.admin).toBe(maxLevel);
      expect(ROLE_HIERARCHY.admin).toBe(80);
    });

    it('should have patient at the lowest level', () => {
      const minLevel = Math.min(...Object.values(ROLE_HIERARCHY));
      expect(ROLE_HIERARCHY.patient).toBe(minLevel);
      expect(ROLE_HIERARCHY.patient).toBe(10);
    });

    it('should have unique hierarchy levels for all roles', () => {
      const levels = Object.values(ROLE_HIERARCHY);
      const uniqueLevels = new Set(levels);
      expect(uniqueLevels.size).toBe(levels.length);
    });

    it('should have correct hierarchy order', () => {
      expect(ROLE_HIERARCHY.admin).toBeGreaterThan(ROLE_HIERARCHY.doctor);
      expect(ROLE_HIERARCHY.doctor).toBeGreaterThan(ROLE_HIERARCHY.nurse);
      expect(ROLE_HIERARCHY.nurse).toBeGreaterThan(ROLE_HIERARCHY.receptionist);
      expect(ROLE_HIERARCHY.receptionist).toBeGreaterThan(ROLE_HIERARCHY.pharmacist);
      expect(ROLE_HIERARCHY.pharmacist).toBeGreaterThan(ROLE_HIERARCHY.lab_technician);
      expect(ROLE_HIERARCHY.lab_technician).toBeGreaterThan(ROLE_HIERARCHY.patient);
    });
  });

  describe('Permission System', () => {
    it('should have admin with most permissions', () => {
      const adminPerms = ROLE_PERMISSIONS.admin.length;
      ALL_ROLES.forEach((role) => {
        if (role !== 'admin') {
          expect(adminPerms).toBeGreaterThanOrEqual(ROLE_PERMISSIONS[role].length);
        }
      });
    });

    it('should have patient with fewest permissions', () => {
      const patientPerms = ROLE_PERMISSIONS.patient.length;
      ALL_ROLES.forEach((role) => {
        if (role !== 'patient') {
          expect(patientPerms).toBeLessThanOrEqual(ROLE_PERMISSIONS[role].length);
        }
      });
    });

    it('hasPermission should return false for undefined role', () => {
      expect(hasPermission(undefined, PermissionCategory.PATIENT_READ)).toBe(false);
    });

    it('hasAnyPermission should work correctly', () => {
      expect(
        hasAnyPermission('doctor', [
          PermissionCategory.CONSULTATION_START,
          PermissionCategory.PHARMACY_DISPENSE,
        ])
      ).toBe(true);

      expect(
        hasAnyPermission('patient', [
          PermissionCategory.STAFF_MANAGE,
          PermissionCategory.SYSTEM_MAINTENANCE,
        ])
      ).toBe(false);
    });

    it('hasAllPermissions should work correctly', () => {
      expect(
        hasAllPermissions('doctor', [
          PermissionCategory.PATIENT_READ,
          PermissionCategory.CONSULTATION_READ,
        ])
      ).toBe(true);

      expect(
        hasAllPermissions('patient', [
          PermissionCategory.PATIENT_READ,
          PermissionCategory.PATIENT_WRITE,
        ])
      ).toBe(false);
    });

    it('should give all staff roles settings:read permission', () => {
      const staffRoles: UserRole[] = [
        'admin',
        'doctor',
        'nurse',
        'receptionist',
        'pharmacist',
        'lab_technician',
      ];
      staffRoles.forEach((role) => {
        expect(hasPermission(role, PermissionCategory.SETTINGS_READ)).toBe(true);
      });
    });

    it('patient should have portal:access permission', () => {
      expect(hasPermission('patient', PermissionCategory.PORTAL_ACCESS)).toBe(true);
    });
  });

  describe('Role Access Control', () => {
    it('canManageRole should prevent managing higher roles', () => {
      expect(canManageRole('admin', 'doctor')).toBe(true);
      expect(canManageRole('doctor', 'admin')).toBe(false);
    });

    it('isValidRole should validate role strings', () => {
      ALL_ROLES.forEach((role) => {
        expect(isValidRole(role)).toBe(true);
      });
      expect(isValidRole('invalid_role')).toBe(false);
      expect(isValidRole('')).toBe(false);
    });

    it('getRoleLevel should return correct levels', () => {
      expect(getRoleLevel('admin')).toBe(80);
      expect(getRoleLevel('patient')).toBe(10);
    });
  });
});

describe('Role-Specific Tests', () => {
  describe('Doctor Role', () => {
    const role: UserRole = 'doctor';

    it('should have consultation:start permission', () => {
      expect(hasPermission(role, PermissionCategory.CONSULTATION_START)).toBe(true);
    });

    it('should have prescription:write permission', () => {
      expect(hasPermission(role, PermissionCategory.PRESCRIPTION_WRITE)).toBe(true);
    });

    it('should have lab:write permission', () => {
      expect(hasPermission(role, PermissionCategory.LAB_WRITE)).toBe(true);
    });

    it('should have telemedicine:write permission', () => {
      expect(hasPermission(role, PermissionCategory.TELEMEDICINE_WRITE)).toBe(true);
    });

    it('should not have staff:manage permission', () => {
      expect(hasPermission(role, PermissionCategory.STAFF_MANAGE)).toBe(false);
    });
  });

  describe('Nurse Role', () => {
    const role: UserRole = 'nurse';

    it('should have vitals:write permission', () => {
      expect(hasPermission(role, PermissionCategory.VITALS_WRITE)).toBe(true);
    });

    it('should have appointment:check_in permission', () => {
      expect(hasPermission(role, PermissionCategory.APPOINTMENT_CHECK_IN)).toBe(true);
    });

    it('should have queue:manage permission', () => {
      expect(hasPermission(role, PermissionCategory.QUEUE_MANAGE)).toBe(true);
    });

    it('should not have consultation:start permission', () => {
      expect(hasPermission(role, PermissionCategory.CONSULTATION_START)).toBe(false);
    });
  });

  describe('Pharmacist Role', () => {
    const role: UserRole = 'pharmacist';

    it('should have pharmacy:dispense permission', () => {
      expect(hasPermission(role, PermissionCategory.PHARMACY_DISPENSE)).toBe(true);
    });

    it('should have pharmacy:inventory permission', () => {
      expect(hasPermission(role, PermissionCategory.PHARMACY_INVENTORY)).toBe(true);
    });

    it('should have prescription:dispense permission', () => {
      expect(hasPermission(role, PermissionCategory.PRESCRIPTION_DISPENSE)).toBe(true);
    });

    it('should have inventory:manage permission', () => {
      expect(hasPermission(role, PermissionCategory.INVENTORY_MANAGE)).toBe(true);
    });
  });

  describe('Lab Technician Role', () => {
    const role: UserRole = 'lab_technician';

    it('should have lab:process permission', () => {
      expect(hasPermission(role, PermissionCategory.LAB_PROCESS)).toBe(true);
    });

    it('should have lab:upload_results permission', () => {
      expect(hasPermission(role, PermissionCategory.LAB_UPLOAD_RESULTS)).toBe(true);
    });

    it('should have patient:read permission', () => {
      expect(hasPermission(role, PermissionCategory.PATIENT_READ)).toBe(true);
    });

    it('should not have prescription:write permission', () => {
      expect(hasPermission(role, PermissionCategory.PRESCRIPTION_WRITE)).toBe(false);
    });
  });

  describe('Receptionist Role', () => {
    const role: UserRole = 'receptionist';

    it('should have appointment:check_in permission', () => {
      expect(hasPermission(role, PermissionCategory.APPOINTMENT_CHECK_IN)).toBe(true);
    });

    it('should have billing:process permission', () => {
      expect(hasPermission(role, PermissionCategory.BILLING_PROCESS)).toBe(true);
    });

    it('should have queue:manage permission', () => {
      expect(hasPermission(role, PermissionCategory.QUEUE_MANAGE)).toBe(true);
    });

    it('should not have consultation:write permission', () => {
      expect(hasPermission(role, PermissionCategory.CONSULTATION_WRITE)).toBe(false);
    });
  });

  describe('Patient Role', () => {
    const role: UserRole = 'patient';

    it('should have portal:access permission', () => {
      expect(hasPermission(role, PermissionCategory.PORTAL_ACCESS)).toBe(true);
    });

    it('should have appointment:read permission', () => {
      expect(hasPermission(role, PermissionCategory.APPOINTMENT_READ)).toBe(true);
    });

    it('should have prescription:read permission', () => {
      expect(hasPermission(role, PermissionCategory.PRESCRIPTION_READ)).toBe(true);
    });

    it('should have limited permissions only', () => {
      expect(ROLE_PERMISSIONS[role].length).toBeLessThanOrEqual(10);
    });

    it('should not have any write permissions for clinical data', () => {
      expect(hasPermission(role, PermissionCategory.PATIENT_WRITE)).toBe(false);
      expect(hasPermission(role, PermissionCategory.CONSULTATION_WRITE)).toBe(false);
      expect(hasPermission(role, PermissionCategory.PRESCRIPTION_WRITE)).toBe(false);
    });
  });
});
