import { Router } from 'express';
import { usersController } from './users.controller';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';

const router = Router();

// Invite user - ADMIN and MANAGER
router.post(
  '/invite',
  requireAuth,
  requireRole('ADMIN', 'MANAGER'),
  (req, res, next) => usersController.invite(req, res, next)
);

router.post(
  '/:id/departments',
  requireAuth,
  requireRole('ADMIN'),
  (req, res, next) => usersController.addMembership(req, res, next)
);

router.patch(
  '/:id/departments/:departmentId',
  requireAuth,
  requireRole('ADMIN'),
  (req, res, next) => usersController.updateMembership(req, res, next)
);

router.delete(
  '/:id/departments/:departmentId',
  requireAuth,
  requireRole('ADMIN'),
  (req, res, next) => usersController.removeMembership(req, res, next)
);

// List organization users - Authenticated users (scoped to organizationId)
router.get(
  '/',
  requireAuth,
  (req, res, next) => usersController.list(req, res, next)
);

export default router;
