import { DepartmentRole, Role } from '@prisma/client';

export interface UserDepartmentResponse {
  id: string;
  name: string;
  role: DepartmentRole;
}

export interface RegisterDto {
  orgName: string;
  adminName: string;
  email: string;
  password: string;
}

export interface LoginDto {
  email: string;
  password: string;
}

export interface UserResponse {
  id: string;
  email: string;
  name: string;
  role: Role;
  isPrimaryAdmin: boolean;
  organizationId: string;
  organizationName?: string;
  departmentId?: string | null;
  departmentName?: string | null;
  departmentMemberships: UserDepartmentResponse[];
  mustChangePassword?: boolean;
}

export interface ChangePasswordDto {
  currentPassword: string;
  newPassword: string;
}

export interface AuthResponse {
  token: string;
  user: UserResponse;
}
