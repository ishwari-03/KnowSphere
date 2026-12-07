import { Request, Response, NextFunction } from 'express';
import { AppError } from '../../middleware/error.middleware';
import { knowledgeGapsService } from './knowledge-gaps.service';
import { KnowledgeGapStatus } from './knowledge-gaps.types';

export class KnowledgeGapsController {
  /**
   * GET /api/v1/knowledge-gaps
   * Query knowledge gaps with filtering and pagination.
   */
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new AppError('Unauthorized.', 401);

      const { departmentId, status, search, page, limit, sortBy, sortOrder } = req.query;

      const result = await knowledgeGapsService.getKnowledgeGaps(req.user, {
        departmentId: departmentId ? String(departmentId) : undefined,
        status: status ? (String(status) as KnowledgeGapStatus) : undefined,
        search: search ? String(search) : undefined,
        page: page ? parseInt(String(page), 10) : 1,
        limit: limit ? parseInt(String(limit), 10) : 10,
        sortBy: sortBy as any,
        sortOrder: sortOrder as any,
      });

      return res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/knowledge-gaps/analytics
   * Aggregated metrics for Admin and Manager dashboards.
   */
  async analytics(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new AppError('Unauthorized.', 401);

      const departmentId = req.query.departmentId ? String(req.query.departmentId) : undefined;
      const data = await knowledgeGapsService.getAnalytics(req.user, departmentId);

      return res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/knowledge-gaps/my-questions
   * Employee endpoint to view the status of their previously unanswered questions.
   */
  async myQuestions(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new AppError('Unauthorized.', 401);

      const questions = await knowledgeGapsService.getEmployeeQuestions(req.user);
      return res.status(200).json(questions);
    } catch (err) {
      next(err);
    }
  }

  /**
   * GET /api/v1/knowledge-gaps/:id
   * Get specific knowledge gap with all related questions and metadata.
   */
  async getById(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new AppError('Unauthorized.', 401);

      const gap = await knowledgeGapsService.getKnowledgeGapById(req.user, req.params.id);
      return res.status(200).json(gap);
    } catch (err) {
      next(err);
    }
  }

  /**
   * PATCH /api/v1/knowledge-gaps/:id
   * Update status, notes, or title.
   */
  async update(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new AppError('Unauthorized.', 401);

      const { status, title, notes, departmentId } = req.body;

      if (status && !Object.values(KnowledgeGapStatus).includes(status)) {
        throw new AppError(
          `Invalid status. Must be one of: ${Object.values(KnowledgeGapStatus).join(', ')}`,
          400
        );
      }

      const updated = await knowledgeGapsService.updateKnowledgeGap(req.user, req.params.id, {
        status,
        title,
        notes,
        departmentId,
      });

      return res.status(200).json(updated);
    } catch (err) {
      next(err);
    }
  }
}

export const knowledgeGapsController = new KnowledgeGapsController();
