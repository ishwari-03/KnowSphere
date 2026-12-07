import bcrypt from 'bcryptjs';
import { DepartmentRole } from '@prisma/client';
import { db } from '../../config/db';
import { AuthUser } from '../../middleware/auth.middleware';
import { AppError } from '../../middleware/error.middleware';
import { DepartmentAssignmentDto, InviteUserDto } from './users.types';

export class UsersService {
  private async validateAssignments(
    organizationId: string,
    memberships: DepartmentAssignmentDto[]
  ): Promise<void> {
    const departmentIds = memberships.map((membership) => membership.departmentId);
    if (new Set(departmentIds).size !== departmentIds.length) {
      throw new AppError('A user can only have one role per department.', 400);
    }

    if (memberships.some((membership) => !['MANAGER', 'EMPLOYEE'].includes(membership.role))) {
      throw new AppError('Only Employee or Manager department roles can be assigned.', 400);
    }

    if (departmentIds.length === 0) return;

    const departments = await db.department.findMany({
      where: { id: { in: departmentIds }, organizationId },
      select: { id: true },
    });
    if (departments.length !== departmentIds.length) {
      throw new AppError('Every department must belong to your organization.', 400);
    }
  }

  async inviteUser(organizationId: string, data: InviteUserDto) {
    const existingUser = await db.user.findUnique({
      where: { email: data.email },
    });

    if (existingUser) {
      throw new AppError(`User with email '${data.email}' already exists.`, 409);
    }

    const memberships = data.memberships || (
      data.departmentId ? [{ departmentId: data.departmentId, role: data.role }] : []
    );
    if (data.role === 'MANAGER' && memberships.length === 0) {
      throw new AppError('A Manager must be assigned to at least one department.', 400);
    }
    await this.validateAssignments(organizationId, memberships);

    const hashedPassword = await bcrypt.hash(data.password, 10);
    const user = await db.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          email: data.email,
          name: data.name,
          password: hashedPassword,
          role: 'EMPLOYEE',
          organizationId,
          departmentId: memberships[0]?.departmentId || null,
          mustChangePassword: true,
        },
      });

      if (memberships.length > 0) {
        await tx.departmentMembership.createMany({
          data: memberships.map((membership) => ({
            userId: newUser.id,
            departmentId: membership.departmentId,
            role: membership.role,
          })),
        });
      }

      for (const membership of memberships) {
        if (membership.role === 'MANAGER') {
          await tx.department.updateMany({
            where: { id: membership.departmentId, managerId: null },
            data: { managerId: newUser.id },
          });
        }
      }
      return newUser;
    });

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: memberships[0]?.role || 'EMPLOYEE',
      organizationId: user.organizationId,
      departmentId: memberships[0]?.departmentId || null,
      departmentMemberships: memberships,
      createdAt: user.createdAt,
    };
  }

  async addMembership(
    organizationId: string,
    userId: string,
    membership: DepartmentAssignmentDto
  ) {
    const targetUser = await db.user.findFirst({
      where: { id: userId, organizationId },
      include: { organization: { select: { primaryAdminId: true } } },
    });
    if (!targetUser) throw new AppError('User not found in your organization.', 404);
    if (targetUser.organization.primaryAdminId === targetUser.id) {
      throw new AppError('The primary Admin does not receive department memberships.', 400);
    }
    await this.validateAssignments(organizationId, [membership]);

    return db.$transaction(async (tx) => {
      const created = await tx.departmentMembership.create({
        data: { userId, ...membership },
        include: { department: { select: { id: true, name: true } } },
      });
      await tx.user.updateMany({
        where: { id: userId, organizationId, departmentId: null },
        data: { departmentId: membership.departmentId },
      });
      if (membership.role === 'MANAGER') {
        await tx.department.updateMany({
          where: { id: membership.departmentId, managerId: null },
          data: { managerId: userId },
        });
      }
      return created;
    });
  }

  async updateMembership(
    organizationId: string,
    userId: string,
    departmentId: string,
    role: DepartmentRole
  ) {
    const targetUser = await db.user.findFirst({
      where: { id: userId, organizationId },
      include: { organization: { select: { primaryAdminId: true } } },
    });
    if (!targetUser) throw new AppError('User not found in your organization.', 404);
    if (targetUser.organization.primaryAdminId === targetUser.id) {
      throw new AppError('The primary Admin does not receive department memberships.', 400);
    }
    await this.validateAssignments(organizationId, [{ departmentId, role }]);

    const existing = await db.departmentMembership.findUnique({
      where: { userId_departmentId: { userId, departmentId } },
    });
    if (!existing) throw new AppError('Department membership not found.', 404);

    return db.$transaction(async (tx) => {
      const updated = await tx.departmentMembership.update({
        where: { userId_departmentId: { userId, departmentId } },
        data: { role },
        include: { department: { select: { id: true, name: true } } },
      });
      if (role === 'MANAGER') {
        await tx.department.updateMany({
          where: { id: departmentId, managerId: null },
          data: { managerId: userId },
        });
      } else {
        await tx.department.updateMany({
          where: { id: departmentId, managerId: userId },
          data: { managerId: null },
        });
      }
      return updated;
    });
  }

  async removeMembership(organizationId: string, userId: string, departmentId: string) {
    const targetUser = await db.user.findFirst({
      where: { id: userId, organizationId },
      include: { organization: { select: { primaryAdminId: true } } },
    });
    if (!targetUser) throw new AppError('User not found in your organization.', 404);
    if (targetUser.organization.primaryAdminId === targetUser.id) {
      throw new AppError('The primary Admin does not receive department memberships.', 400);
    }

    const membership = await db.departmentMembership.findUnique({
      where: { userId_departmentId: { userId, departmentId } },
    });
    if (!membership) throw new AppError('Department membership not found.', 404);

    await db.$transaction(async (tx) => {
      await tx.departmentMembership.delete({
        where: { userId_departmentId: { userId, departmentId } },
      });
      await tx.department.updateMany({
        where: { id: departmentId, managerId: userId },
        data: { managerId: null },
      });
      const remainingMembership = await tx.departmentMembership.findFirst({
        where: { userId },
        orderBy: { departmentId: 'asc' },
        select: { departmentId: true },
      });
      await tx.user.update({
        where: { id: userId },
        data: { departmentId: remainingMembership?.departmentId || null },
      });
    });

    return { message: 'Department membership removed.' };
  }

  async findAll(authUser: AuthUser) {
    const activeDepartmentId = authUser.departmentId;
    const where: any = { organizationId: authUser.organizationId };
    if (authUser.role !== 'ADMIN') {
      where.departmentMemberships = activeDepartmentId
        ? { some: { departmentId: activeDepartmentId } }
        : { none: {} };
      if (!activeDepartmentId) where.id = authUser.userId;
    }

    const users = await db.user.findMany({
      where,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        organizationId: true,
        departmentId: true,
        organization: { select: { primaryAdminId: true } },
        departmentMemberships: {
          include: { department: { select: { id: true, name: true } } },
          orderBy: { departmentId: 'asc' },
        },
        createdAt: true,
      },
      orderBy: { name: 'asc' },
    });

    return users.map((user) => {
      const memberships = user.departmentMemberships.map((membership) => ({
        departmentId: membership.departmentId,
        departmentName: membership.department.name,
        role: membership.role,
      }));
      const activeMembership = memberships.find(
        (membership) => membership.departmentId === activeDepartmentId
      );
      const isPrimary = user.organization.primaryAdminId === user.id;
      return {
        id: user.id,
        email: user.email,
        name: user.name,
        role: isPrimary ? 'ADMIN' : activeMembership?.role || 'EMPLOYEE',
        organizationId: user.organizationId,
        departmentId: activeMembership?.departmentId || null,
        departmentName: activeMembership?.departmentName || null,
        departmentMemberships: memberships,
        isPrimaryAdmin: isPrimary,
        createdAt: user.createdAt,
      };
    });
  }
}

export const usersService = new UsersService();
