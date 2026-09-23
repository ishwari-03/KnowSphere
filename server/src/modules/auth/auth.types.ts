import { Role } from '@prisma/client';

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
  organizationId: string;
  organizationName?: string;
  departmentId?: string | null;
  departmentName?: string | null;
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
