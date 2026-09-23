import { Router } from 'express';
import { departmentsController } from './departments.controller';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';

const router = Router();

// Create department - ADMIN only
router.post(
  '/',
  requireAuth,
  requireRole('ADMIN'),
  (req, res, next) => departmentsController.create(req, res, next)
);

// Assign manager to department - ADMIN only
router.patch(
  '/:id/assign-manager',
  requireAuth,
  requireRole('ADMIN'),
  (req, res, next) => departmentsController.assignManager(req, res, next)
);

// List departments - All authenticated roles (scoped to organizationId)
router.get(
  '/',
  requireAuth,
  (req, res, next) => departmentsController.list(req, res, next)
);

export default router;
