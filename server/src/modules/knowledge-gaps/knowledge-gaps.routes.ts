import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { knowledgeGapsController } from './knowledge-gaps.controller';

const router = Router();

router.get('/analytics', requireAuth, (req, res, next) =>
  knowledgeGapsController.analytics(req, res, next)
);

router.get('/my-questions', requireAuth, (req, res, next) =>
  knowledgeGapsController.myQuestions(req, res, next)
);

router.get('/', requireAuth, (req, res, next) =>
  knowledgeGapsController.list(req, res, next)
);

router.get('/:id', requireAuth, (req, res, next) =>
  knowledgeGapsController.getById(req, res, next)
);

router.patch('/:id', requireAuth, (req, res, next) =>
  knowledgeGapsController.update(req, res, next)
);

export default router;
