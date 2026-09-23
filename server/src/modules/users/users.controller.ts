import { Request, Response, NextFunction } from 'express';
import { usersService } from './users.service';
import { AppError } from '../../middleware/error.middleware';

export class UsersController {
  async invite(req: Request, res: Response, next: NextFunction) {
    try {
      const organizationId = req.user!.organizationId;
      const userRole = req.user!.role;
      let { email, name, password, role, departmentId } = req.body;

      if (!email || !name || !password || !role) {
        throw new AppError('email, name, password, and role are required.', 400);
      }

      if (!['ADMIN', 'MANAGER', 'EMPLOYEE'].includes(role)) {
        throw new AppError('Invalid role specified.', 400);
      }
      
      if (userRole === 'MANAGER') {
        role = 'EMPLOYEE';
        departmentId = req.user!.departmentId;
        
        if (!departmentId) {
          throw new AppError('Manager must belong to a department to invite users.', 400);
        }
      }

      const user = await usersService.inviteUser(organizationId, {
        email,
        name,
        password,
        role,
        departmentId,
      });

      return res.status(201).json(user);
    } catch (error) {
      next(error);
    }
  }

  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const organizationId = req.user!.organizationId;
      const userRole = req.user!.role;
      const departmentId = userRole === 'MANAGER' ? req.user!.departmentId : undefined;
      
      const users = await usersService.findAll(organizationId, departmentId);
      return res.status(200).json(users);
    } catch (error) {
      next(error);
    }
  }
}

export const usersController = new UsersController();
