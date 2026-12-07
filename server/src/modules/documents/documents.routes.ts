import { Router } from 'express';
import { documentsController } from './documents.controller';
import { documentUpload } from './documents.storage';
import { requireAuth } from '../../middleware/auth.middleware';
import { AppError } from '../../middleware/error.middleware';

const router = Router();

router.param('id', (req, _res, next, id) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return next(new AppError('Invalid document ID.', 400));
  }
  return next();
});

// Upload document (authenticated users: Admin, Manager, Employee with role-scoping)
// Supports both POST / and POST /upload
router.post(
  '/upload',
  requireAuth,
  documentUpload.single('file'),
  (req, res, next) => documentsController.upload(req, res, next)
);

router.post(
  '/',
  requireAuth,
  documentUpload.single('file'),
  (req, res, next) => documentsController.upload(req, res, next)
);

// List accessible documents (filtered & paginated)
router.get(
  '/',
  requireAuth,
  (req, res, next) => documentsController.list(req, res, next)
);

// View document via temporary signed URL
router.get(
  '/:id/view',
  requireAuth,
  (req, res, next) => documentsController.view(req, res, next)
);

// Download document file (signed URL or stream)
router.get(
  '/:id/download',
  requireAuth,
  (req, res, next) => documentsController.download(req, res, next)
);

// Process / Reprocess document: extraction, cleaning, and text chunking
router.post(
  '/:id/process',
  requireAuth,
  (req, res, next) => documentsController.process(req, res, next)
);

// Get extracted chunks for an authorized document
router.get(
  '/:id/chunks',
  requireAuth,
  (req, res, next) => documentsController.getChunks(req, res, next)
);

// Get document processing status
router.get(
  '/:id/processing-status',
  requireAuth,
  (req, res, next) => documentsController.getProcessingStatus(req, res, next)
);

// Get single document metadata
router.get(
  '/:id',
  requireAuth,
  (req, res, next) => documentsController.getById(req, res, next)
);

// Update document metadata
router.patch(
  '/:id',
  requireAuth,
  (req, res, next) => documentsController.update(req, res, next)
);

// Archive document
router.patch(
  '/:id/archive',
  requireAuth,
  (req, res, next) => documentsController.archive(req, res, next)
);

router.post(
  '/:id/share-request',
  requireAuth,
  (req, res, next) => documentsController.requestOrganizationShare(req, res, next)
);

router.patch(
  '/:id/share-request',
  requireAuth,
  (req, res, next) => documentsController.decideOrganizationShare(req, res, next)
);

// Delete document (Supabase storage file + PostgreSQL metadata)
router.delete(
  '/:id',
  requireAuth,
  (req, res, next) => documentsController.delete(req, res, next)
);

export default router;
