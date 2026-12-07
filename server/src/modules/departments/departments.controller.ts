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

      const department = await departmentsService.create(req.user!, { name, managerId });
      return res.status(201).json(department);
    } catch (error) {
      next(error);
    }
  }

  async assignManager(req: Request, res: Response, next: NextFunction) {
    try {
      const { id: departmentId } = req.params;
      const { managerId } = req.body;

      if (!managerId) {
        throw new AppError('managerId is required.', 400);
      }

      const department = await departmentsService.assignManager(req.user!, departmentId, { managerId });
      return res.status(200).json(department);
    } catch (error) {
      next(error);
    }
  }

  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const departments = await departmentsService.findAll(req.user!);
      return res.status(200).json(departments);
    } catch (error) {
      next(error);
    }
  }
}

export const departmentsController = new DepartmentsController();
