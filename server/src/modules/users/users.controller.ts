import { Request, Response, NextFunction } from 'express';
import { usersService } from './users.service';
import { AppError } from '../../middleware/error.middleware';

export class UsersController {
  async invite(req: Request, res: Response, next: NextFunction) {
    try {
      const organizationId = req.user!.organizationId;
      const userRole = req.user!.role;
      let { email, name, password, role, departmentId, memberships } = req.body;

      if (!email || !name || !password || (!role && !Array.isArray(memberships))) {
        throw new AppError('email, name, password, and a department role are required.', 400);
      }

      if (role && !['MANAGER', 'EMPLOYEE'].includes(role)) {
        throw new AppError('Only Employee or Manager department roles can be assigned.', 400);
      }

      if (userRole === 'MANAGER') {
        role = 'EMPLOYEE';
        departmentId = req.user!.departmentId;
        if (!departmentId) {
          throw new AppError('Manager must belong to a department to invite users.', 400);
        }
        memberships = [{ departmentId, role: 'EMPLOYEE' }];
      } else if (Array.isArray(memberships)) {
        if (
          memberships.length > 20 ||
          memberships.some(
            (membership: any) =>
              !membership ||
              typeof membership.departmentId !== 'string' ||
              !['MANAGER', 'EMPLOYEE'].includes(membership.role)
          )
        ) {
          throw new AppError('Provide up to 20 valid department memberships.', 400);
        }
      } else if (departmentId) {
        memberships = [{ departmentId, role: role || 'EMPLOYEE' }];
      } else {
        memberships = [];
      }

      const user = await usersService.inviteUser(organizationId, {
        email,
        name,
        password,
        role: role || memberships[0]?.role || 'EMPLOYEE',
        memberships,
      });

      return res.status(201).json(user);
    } catch (error) {
      next(error);
    }
  }

  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const users = await usersService.findAll(req.user!);
      return res.status(200).json(users);
    } catch (error) {
      next(error);
    }
  }

  async addMembership(req: Request, res: Response, next: NextFunction) {
    try {
      const { departmentId, role } = req.body;
      if (typeof departmentId !== 'string' || !['MANAGER', 'EMPLOYEE'].includes(role)) {
        throw new AppError('A valid departmentId and department role are required.', 400);
      }
      const membership = await usersService.addMembership(
        req.user!.organizationId,
        req.params.id,
        { departmentId, role }
      );
      return res.status(201).json(membership);
    } catch (error) {
      next(error);
    }
  }

  async updateMembership(req: Request, res: Response, next: NextFunction) {
    try {
      const { role } = req.body;
      if (!['MANAGER', 'EMPLOYEE'].includes(role)) {
        throw new AppError('Only Employee or Manager department roles can be assigned.', 400);
      }
      const membership = await usersService.updateMembership(
        req.user!.organizationId,
        req.params.id,
        req.params.departmentId,
        role
      );
      return res.status(200).json(membership);
    } catch (error) {
      next(error);
    }
  }

  async removeMembership(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await usersService.removeMembership(
        req.user!.organizationId,
        req.params.id,
        req.params.departmentId
      );
      return res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
}

export const usersController = new UsersController();
