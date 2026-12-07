import { Request, Response, NextFunction } from 'express';
import { AppError } from '../../middleware/error.middleware';
import { aiSearchService } from './ai-search.service';
import { aiConversationsService } from './ai-conversations.service';

export class AiController {
  /**
   * POST /api/v1/ai/search
   * Performs semantic vector similarity search over chunked documents.
   */
  async search(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new AppError('Unauthorized.', 401);

      const { query, limit, threshold, departmentId } = req.body;

      if (!query || typeof query !== 'string' || query.trim().length < 3) {
        throw new AppError('A search query of at least 3 characters is required.', 400);
      }

      const results = await aiSearchService.semanticSearch(req.user, {
        query: query.trim(),
        limit: limit ? parseInt(limit, 10) : 5,
        threshold: threshold ? parseFloat(threshold) : undefined,
        departmentId: departmentId || undefined,
      });

      return res.status(200).json(results);
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/v1/ai/ask
   * RAG: Performs semantic search then synthesizes a grounded answer using the AI provider.
   */
  async ask(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new AppError('Unauthorized.', 401);

      const { question, departmentId, conversationId } = req.body;

      if (!question || typeof question !== 'string' || question.trim().length < 5) {
        throw new AppError('A question of at least 5 characters is required.', 400);
      }
      if (conversationId !== undefined && (typeof conversationId !== 'string' || !conversationId.trim())) {
        throw new AppError('conversationId must be a non-empty string.', 400);
      }

      const result = await aiSearchService.askQuestion(req.user, {
        question: question.trim(),
        departmentId: departmentId || undefined,
        conversationId,
      });

      return res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }

  async listConversations(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new AppError('Unauthorized.', 401);
      const conversations = await aiConversationsService.listConversations(req.user);
      return res.status(200).json(conversations);
    } catch (err) {
      next(err);
    }
  }

  async getConversation(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new AppError('Unauthorized.', 401);
      const conversation = await aiConversationsService.getConversation(req.user, req.params.id);
      return res.status(200).json(conversation);
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/v1/ai/embed/:documentId
   * Triggers embedding generation for all chunks of a specific document.
   */
  async embedDocument(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new AppError('Unauthorized.', 401);
      if (
        !req.user.isPrimaryAdmin &&
        !req.user.departmentMemberships.some((membership) => membership.role === 'MANAGER')
      ) {
        throw new AppError('Only Admins and Managers can trigger document embedding.', 403);
      }

      const result = await aiSearchService.embedDocumentChunks(req.user, req.params.documentId);
      return res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }

  /**
   * POST /api/v1/ai/embed-all
   * Admin-only: Triggers embedding for all un-embedded chunks in the organization.
   */
  async embedAll(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new AppError('Unauthorized.', 401);
      if (!req.user.isPrimaryAdmin) {
        throw new AppError('Only Admins can trigger organization-wide re-embedding.', 403);
      }

      const result = await aiSearchService.embedAllChunks(req.user);
      return res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/ai/status
   * Returns AI provider status and embedding coverage stats.
   */
  async status(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new AppError('Unauthorized.', 401);

      const statusData = await aiSearchService.getStatus(req.user);
      return res.status(200).json(statusData);
    } catch (err) {
      next(err);
    }
  }
}

export const aiController = new AiController();
