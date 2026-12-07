import { DepartmentRole } from '@prisma/client';
import { AuthUser } from './auth.middleware';

export const isPrimaryAdmin = (authUser: AuthUser): boolean => authUser.isPrimaryAdmin;

export const getMembershipRole = (
  authUser: AuthUser,
  departmentId: string
): DepartmentRole | null =>
  authUser.departmentMemberships.find((membership) => membership.departmentId === departmentId)?.role || null;

export const canAccessDepartment = (
  authUser: AuthUser,
  departmentId: string | null
): boolean =>
  departmentId === null ||
  isPrimaryAdmin(authUser) ||
  getMembershipRole(authUser, departmentId) !== null;

export const canManageDepartment = (
  authUser: AuthUser,
  departmentId: string | null
): boolean =>
  isPrimaryAdmin(authUser) ||
  (departmentId !== null && getMembershipRole(authUser, departmentId) === 'MANAGER');

export const authorizedDepartmentIds = (authUser: AuthUser): string[] =>
  authUser.departmentMemberships.map((membership) => membership.departmentId);
