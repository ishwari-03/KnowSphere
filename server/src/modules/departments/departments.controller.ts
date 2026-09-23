import { Request, Response, NextFunction } from 'express';
import { departmentsService } from './departments.service';
import { AppError } from '../../middleware/error.middleware';

export class DepartmentsController {
  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const organizationId = req.user!.organizationId;
      const { name, managerId } = req.body;

      if (!name) {
        throw new AppError('Department name is required.', 400);
      }

      const department = await departmentsService.create(organizationId, { name, managerId });
      return res.status(201).json(department);
    } catch (error) {
      next(error);
    }
  }

  async assignManager(req: Request, res: Response, next: NextFunction) {
    try {
      const organizationId = req.user!.organizationId;
      const { id: departmentId } = req.params;
      const { managerId } = req.body;

      if (!managerId) {
        throw new AppError('managerId is required.', 400);
      }

      const department = await departmentsService.assignManager(organizationId, departmentId, { managerId });
      return res.status(200).json(department);
    } catch (error) {
      next(error);
    }
  }

  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const organizationId = req.user!.organizationId;
      const userRole = req.user!.role;
      const departmentId = userRole === 'MANAGER' ? req.user!.departmentId : undefined;

      const departments = await departmentsService.findAll(organizationId, departmentId);
      return res.status(200).json(departments);
    } catch (error) {
      next(error);
    }
  }
}

export const departmentsController = new DepartmentsController();
