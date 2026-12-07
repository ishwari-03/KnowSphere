import { Request, Response, NextFunction } from 'express';
import { authService } from './auth.service';
import { AppError } from '../../middleware/error.middleware';

export class AuthController {
  async register(req: Request, res: Response, next: NextFunction) {
    try {
      const { orgName, adminName, email, password } = req.body;

      if (!orgName || !adminName || !email || !password) {
        throw new AppError('orgName, adminName, email, and password are required fields.', 400);
      }

      const result = await authService.register({ orgName, adminName, email, password });
      return res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  }

  async login(req: Request, res: Response, next: NextFunction) {
    try {
      const { email, password } = req.body;

      if (!email || !password) {
        throw new AppError('email and password are required fields.', 400);
      }

      const result = await authService.login({ email, password });
      return res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  async me(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError('Unauthorized.', 401);
      }

      const user = await authService.getMe(req.user.userId, req.user.departmentId);
      return res.status(200).json(user);
    } catch (error) {
      next(error);
    }
  }

  async changePassword(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError('Unauthorized.', 401);
      }
      
      const { currentPassword, newPassword } = req.body;
      
      if (!currentPassword || !newPassword) {
        throw new AppError('currentPassword and newPassword are required.', 400);
      }

      await authService.changePassword(req.user.userId, { currentPassword, newPassword });
      return res.status(200).json({ message: 'Password changed successfully.' });
    } catch (error) {
      next(error);
    }
  }
}

export const authController = new AuthController();
