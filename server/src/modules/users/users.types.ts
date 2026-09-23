import { Role } from '@prisma/client';

export interface InviteUserDto {
  email: string;
  name: string;
  password: string;
  role: Role;
  departmentId?: string;
}
