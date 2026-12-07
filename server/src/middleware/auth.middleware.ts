import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { DepartmentRole, Role } from '@prisma/client';
import { db } from '../config/db';

export interface AuthDepartmentMembership {
  departmentId: string;
  departmentName: string;
  role: DepartmentRole;
}

export interface AuthUser {
  userId: string;
  organizationId: string;
  role: Role;
  isPrimaryAdmin: boolean;
  departmentId?: string | null;
  departmentMemberships: AuthDepartmentMembership[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Authentication required. No token provided.' });
  }

  const token = authHeader.split(' ')[1];

  let decoded: jwt.JwtPayload;
  try {
    const payload = jwt.verify(token, env.JWT_SECRET);
    if (typeof payload === 'string') {
      return res.status(401).json({ message: 'Invalid authentication token.' });
    }
    decoded = payload;
  } catch {
    return res.status(401).json({ message: 'Invalid or expired token.' });
  }

  if (typeof decoded.userId !== 'string') {
    return res.status(401).json({ message: 'Invalid authentication token.' });
  }

  try {
    const user = await db.user.findUnique({
      where: { id: decoded.userId },
      include: {
        organization: { select: { id: true, primaryAdminId: true } },
        departmentMemberships: {
          include: { department: { select: { id: true, name: true, organizationId: true } } },
          orderBy: { departmentId: 'asc' },
        },
      },
    });

    if (!user) {
      return res.status(401).json({ message: 'User session is no longer valid.' });
    }

    const isPrimaryAdmin = user.organization.primaryAdminId === user.id;
    const departmentMemberships = user.departmentMemberships
      .filter((membership) => membership.department.organizationId === user.organizationId)
      .map((membership) => ({
        departmentId: membership.departmentId,
        departmentName: membership.department.name,
        role: membership.role,
      }));

    const requestedDepartmentId =
      req.path === '/me' ? undefined : req.header('x-department-id') || undefined;
    let activeDepartmentId: string | null = null;
    if (requestedDepartmentId) {
      if (isPrimaryAdmin) {
        const department = await db.department.findFirst({
          where: { id: requestedDepartmentId, organizationId: user.organizationId },
          select: { id: true },
        });
        if (!department) {
          return res.status(403).json({ message: 'Department does not belong to your organization.' });
        }
        activeDepartmentId = department.id;
      } else {
        const membership = departmentMemberships.find(
          (item) => item.departmentId === requestedDepartmentId
        );
        if (!membership) {
          return res.status(403).json({ message: 'You are not a member of the requested department.' });
        }
        activeDepartmentId = membership.departmentId;
      }
    } else if (!isPrimaryAdmin) {
      activeDepartmentId = departmentMemberships[0]?.departmentId || null;
    }

    const activeMembership = departmentMemberships.find(
      (membership) => membership.departmentId === activeDepartmentId
    );
    req.user = {
      userId: user.id,
      organizationId: user.organizationId,
      role: isPrimaryAdmin ? 'ADMIN' : activeMembership?.role || 'EMPLOYEE',
      isPrimaryAdmin,
      departmentId: activeDepartmentId,
      departmentMemberships,
    };
    next();
  } catch (error) {
    next(error);
  }
};

export const requireRole = (...allowedRoles: Role[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized. User session not found.' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        message: `Forbidden. Role '${req.user.role}' does not have permission to access this resource.`,
      });
    }

    next();
  };
};
