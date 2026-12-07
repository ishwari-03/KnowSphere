import { Router } from 'express';
import { aiController } from './ai.controller';
import { requireAuth } from '../../middleware/auth.middleware';

const router = Router();

router.get('/conversations', requireAuth, (req, res, next) => aiController.listConversations(req, res, next));
router.get('/conversations/:id', requireAuth, (req, res, next) => aiController.getConversation(req, res, next));
router.post('/search', requireAuth, (req, res, next) => aiController.search(req, res, next));
router.post('/ask', requireAuth, (req, res, next) => aiController.ask(req, res, next));
router.post('/embed/:documentId', requireAuth, (req, res, next) => aiController.embedDocument(req, res, next));
router.post('/embed-all', requireAuth, (req, res, next) => aiController.embedAll(req, res, next));
router.get('/status', requireAuth, (req, res, next) => aiController.status(req, res, next));

export default router;
