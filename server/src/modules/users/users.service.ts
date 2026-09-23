import bcrypt from 'bcryptjs';
import { db } from '../../config/db';
import { AppError } from '../../middleware/error.middleware';
import { InviteUserDto } from './users.types';

export class UsersService {
  async inviteUser(organizationId: string, data: InviteUserDto) {
    const existingUser = await db.user.findUnique({
      where: { email: data.email },
    });

    if (existingUser) {
      throw new AppError(`User with email '${data.email}' already exists.`, 409);
    }

    if (data.departmentId) {
      const department = await db.department.findFirst({
        where: {
          id: data.departmentId,
          organizationId,
        },
      });

      if (!department) {
        throw new AppError('Specified department does not exist in your organization.', 400);
      }
    }

    const hashedPassword = await bcrypt.hash(data.password, 10);

    const user = await db.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          email: data.email,
          name: data.name,
          password: hashedPassword,
          role: data.role,
          organizationId,
          departmentId: data.departmentId || null,
          mustChangePassword: true,
        },
      });

      if (data.role === 'MANAGER' && data.departmentId) {
        await tx.department.update({
          where: { id: data.departmentId },
          data: { managerId: newUser.id },
        });
      }

      return newUser;
    });

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      organizationId: user.organizationId,
      departmentId: user.departmentId,
      createdAt: user.createdAt,
    };
  }

  async findAll(organizationId: string, departmentId?: string | null) {
    const whereClause: any = { organizationId };
    if (departmentId !== undefined) {
      whereClause.departmentId = departmentId;
    }

    const users = await db.user.findMany({
      where: whereClause,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        organizationId: true,
        departmentId: true,
        department: {
          select: {
            id: true,
            name: true,
          },
        },
        createdAt: true,
      },
      orderBy: {
        name: 'asc',
      },
    });

    return users.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      organizationId: u.organizationId,
      departmentId: u.departmentId,
      departmentName: u.department?.name || null,
      createdAt: u.createdAt,
    }));
  }
}

export const usersService = new UsersService();
