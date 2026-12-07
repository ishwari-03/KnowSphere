import { db } from '../../config/db';
import { AppError } from '../../middleware/error.middleware';
import { AuthUser } from '../../middleware/auth.middleware';
import { CreateDepartmentDto, AssignManagerDto } from './departments.types';

export class DepartmentsService {
  async create(authUser: AuthUser, data: CreateDepartmentDto) {
    const organizationId = authUser.organizationId;
    const existing = await db.department.findUnique({
      where: {
        organizationId_name: {
          organizationId,
          name: data.name,
        },
      },
    });

    if (existing) {
      throw new AppError(`Department '${data.name}' already exists in this organization.`, 409);
    }

    if (data.managerId) {
      const managerUser = await db.user.findFirst({
        where: {
          id: data.managerId,
          organizationId,
        },
        include: { organization: { select: { primaryAdminId: true } } },
      });

      if (!managerUser) {
        throw new AppError('Specified manager does not exist in your organization.', 400);
      }
      if (managerUser.organization.primaryAdminId === managerUser.id) {
        throw new AppError('The primary Admin cannot be assigned a department Manager role.', 400);
      }
    }

    const department = await db.$transaction(async (tx) => {
      const dept = await tx.department.create({
        data: {
          name: data.name,
          organizationId,
          managerId: data.managerId || null,
        },
      });

      if (data.managerId) {
        await tx.departmentMembership.upsert({
          where: { userId_departmentId: { userId: data.managerId, departmentId: dept.id } },
          create: { userId: data.managerId, departmentId: dept.id, role: 'MANAGER' },
          update: { role: 'MANAGER' },
        });
        await tx.user.updateMany({
          where: { id: data.managerId, organizationId, departmentId: null },
          data: { departmentId: dept.id },
        });
      }

      return dept;
    });

    return department;
  }

  async assignManager(authUser: AuthUser, departmentId: string, data: AssignManagerDto) {
    const organizationId = authUser.organizationId;
    const department = await db.department.findFirst({
      where: {
        id: departmentId,
        organizationId,
      },
    });

    if (!department) {
      throw new AppError('Department not found in your organization.', 404);
    }

    const managerUser = await db.user.findFirst({
      where: {
        id: data.managerId,
        organizationId,
      },
      include: { organization: { select: { primaryAdminId: true } } },
    });

    if (!managerUser) {
      throw new AppError('Specified manager does not exist in your organization.', 400);
    }
    if (managerUser.organization.primaryAdminId === managerUser.id) {
      throw new AppError('The primary Admin cannot be assigned a department Manager role.', 400);
    }

    const existingManagerDepartment = await db.department.findFirst({
      where: { managerId: data.managerId, id: { not: departmentId } },
      select: { id: true },
    });
    if (existingManagerDepartment) {
      throw new AppError('This user is already the designated manager of another department.', 409);
    }

    const updatedDepartment = await db.$transaction(async (tx) => {
      if (department.managerId && department.managerId !== data.managerId) {
        await tx.departmentMembership.updateMany({
          where: {
            userId: department.managerId,
            departmentId,
            role: 'MANAGER',
          },
          data: { role: 'EMPLOYEE' },
        });
      }

      const dept = await tx.department.update({
        where: { id: departmentId },
        data: {
          managerId: data.managerId,
        },
        include: {
          manager: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
            },
          },
        },
      });

      await tx.departmentMembership.upsert({
        where: { userId_departmentId: { userId: data.managerId, departmentId } },
        create: { userId: data.managerId, departmentId, role: 'MANAGER' },
        update: { role: 'MANAGER' },
      });
      await tx.user.updateMany({
        where: { id: data.managerId, organizationId, departmentId: null },
        data: { departmentId },
      });

      return dept;
    });

    return updatedDepartment;
  }

  async findAll(authUser: AuthUser) {
    const whereClause: any = { organizationId: authUser.organizationId };
    if (authUser.role !== 'ADMIN') {
      whereClause.id = { in: authUser.departmentMemberships.map((membership) => membership.departmentId) };
    }

    const departments = await db.department.findMany({
      where: whereClause,
      include: {
        manager: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
        _count: {
          select: {
            memberships: true,
          },
        },
      },
      orderBy: {
        name: 'asc',
      },
    });

    return departments.map((dept) => ({
      id: dept.id,
      name: dept.name,
      organizationId: dept.organizationId,
      manager: dept.manager,
      memberCount: dept._count.memberships,
      createdAt: dept.createdAt,
      updatedAt: dept.updatedAt,
    }));
  }
}

export const departmentsService = new DepartmentsService();
