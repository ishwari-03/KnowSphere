import { db } from '../../config/db';
import { AppError } from '../../middleware/error.middleware';
import { CreateDepartmentDto, AssignManagerDto } from './departments.types';

export class DepartmentsService {
  async create(organizationId: string, data: CreateDepartmentDto) {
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
      });

      if (!managerUser) {
        throw new AppError('Specified manager does not exist in your organization.', 400);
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
        await tx.user.update({
          where: { id: data.managerId },
          data: {
            departmentId: dept.id,
            role: 'MANAGER',
          },
        });
      }

      return dept;
    });

    return department;
  }

  async assignManager(organizationId: string, departmentId: string, data: AssignManagerDto) {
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
    });

    if (!managerUser) {
      throw new AppError('Specified manager does not exist in your organization.', 400);
    }

    const updatedDepartment = await db.$transaction(async (tx) => {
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

      await tx.user.update({
        where: { id: data.managerId },
        data: {
          departmentId: departmentId,
          role: managerUser.role === 'EMPLOYEE' ? 'MANAGER' : managerUser.role,
        },
      });

      return dept;
    });

    return updatedDepartment;
  }

  async findAll(organizationId: string, departmentId?: string | null) {
    const whereClause: any = { organizationId };
    if (departmentId !== undefined) {
      whereClause.id = departmentId;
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
            members: true,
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
      memberCount: dept._count.members,
      createdAt: dept.createdAt,
      updatedAt: dept.updatedAt,
    }));
  }
}

export const departmentsService = new DepartmentsService();
