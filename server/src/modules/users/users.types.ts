import { DepartmentRole } from '@prisma/client';

export interface DepartmentAssignmentDto {
  departmentId: string;
  role: DepartmentRole;
}

export interface InviteUserDto {
  email: string;
  name: string;
  password: string;
  role: DepartmentRole;
  departmentId?: string;
  memberships?: DepartmentAssignmentDto[];
}
