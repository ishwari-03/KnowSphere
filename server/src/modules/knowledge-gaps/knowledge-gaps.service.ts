import { db } from '../../config/db';
import { env } from '../../config/env';
import { AuthUser } from '../../middleware/auth.middleware';
import { AppError } from '../../middleware/error.middleware';
import { aiService } from '../ai/ai.service';
import {
  KnowledgeGapAnalytics,
  KnowledgeGapFilter,
  KnowledgeGapStatus,
  QuestionStatus,
  RecordQuestionInput,
  UpdateKnowledgeGapInput,
} from './knowledge-gaps.types';

function extractGapTitle(question: string): string {
  const cleaned = question.trim().replace(/[?!.]+$/, '');
  const prefixRegex =
    /^(does (our|the) company provide|is (there|our) (any|a)?|what (is|are) (the|our)?|how (do I|can I|to)|can (I|we) get|tell me about|explain (the|our)?|do we have (any|a)?)\s+/i;
  let title = cleaned.replace(prefixRegex, '').trim();

  if (title.length < 3) {
    title = cleaned;
  }

  // Capitalize title words nicely
  title = title.charAt(0).toUpperCase() + title.slice(1);
  if (title.length > 80) {
    title = title.slice(0, 77) + '...';
  }
  return title;
}

export class KnowledgeGapsService {
  private readonly similarityThreshold = env.GAP_SIMILARITY_THRESHOLD || 0.70;

  /**
   * Records an unanswered question and groups it into an existing or new KnowledgeGap.
   */
  async recordUnansweredQuestion(input: RecordQuestionInput) {
    const trimmedQuestion = input.question.trim();
    if (trimmedQuestion.length < 3) return null;

    // 1. De-duplication check: avoid duplicate records if the same user asks identical question in the last 15 minutes
    const recentDuplicate = await db.unansweredQuestion.findFirst({
      where: {
        organizationId: input.organizationId,
        userId: input.userId,
        question: {
          equals: trimmedQuestion,
          mode: 'insensitive',
        },
        createdAt: {
          gte: new Date(Date.now() - 15 * 60 * 1000),
        },
      },
    });

    if (recentDuplicate) {
      console.log('Skipping recording duplicate question within 15 minutes:', trimmedQuestion);
      return recentDuplicate;
    }

    // 2. Generate embedding vector for the question
    let queryVector: number[] | null = null;
    let embeddingSpaceId: string | null = null;

    try {
      const res = await aiService.generateEmbeddingWithProvider(trimmedQuestion, 'query');
      queryVector = res.embedding;
      embeddingSpaceId = res.embeddingSpaceId;
    } catch (err: any) {
      console.warn('Embedding generation skipped for unanswered question:', err?.message);
    }

    let matchedGapId: string | null = null;

    // 3. Search for semantically similar existing active knowledge gaps
    if (queryVector && queryVector.length === env.VECTOR_DIMENSION) {
      try {
        const vectorLiteral = `[${queryVector.join(',')}]`;
        const activeStatuses = ['NEW', 'UNDER_REVIEW', 'DOCUMENTATION_REQUIRED'];

        const matchedGaps: any[] = await db.$queryRawUnsafe(
          `SELECT id, title, occurrences, "distinctUsersCount", 1 - (embedding <=> $1::vector) AS similarity
           FROM knowledge_gaps
           WHERE "organizationId" = $2
             AND status IN ('NEW', 'UNDER_REVIEW', 'DOCUMENTATION_REQUIRED')
             AND embedding IS NOT NULL
             AND 1 - (embedding <=> $1::vector) >= $3
           ORDER BY embedding <=> $1::vector ASC
           LIMIT 1`,
          vectorLiteral,
          input.organizationId,
          this.similarityThreshold
        );

        if (matchedGaps && matchedGaps.length > 0) {
          matchedGapId = matchedGaps[0].id;
          const similarityScore = parseFloat(matchedGaps[0].similarity || '0');
          console.log(
            `Matched unanswered question to existing gap "${matchedGaps[0].title}" (similarity: ${(similarityScore * 100).toFixed(1)}%)`
          );
        }
      } catch (err: any) {
        console.warn('Vector comparison for knowledge gap failed, checking fallback:', err?.message);
      }
    }

    if (!matchedGapId) {
      const exactMatch = await db.unansweredQuestion.findFirst({
        where: {
          organizationId: input.organizationId,
          question: { equals: trimmedQuestion, mode: 'insensitive' },
          knowledgeGap: {
            is: {
              status: {
                in: [
                  KnowledgeGapStatus.NEW,
                  KnowledgeGapStatus.UNDER_REVIEW,
                  KnowledgeGapStatus.DOCUMENTATION_REQUIRED,
                ],
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        select: { knowledgeGapId: true },
      });

      matchedGapId = exactMatch?.knowledgeGapId || null;
    }

    // 4. Update existing KnowledgeGap or create a new one
    let targetGapId = matchedGapId;

    if (targetGapId) {
      // Check if user is a distinct new user for this gap
      const [existingUserQuestions, existingGap] = await Promise.all([
        db.unansweredQuestion.count({
          where: {
            knowledgeGapId: targetGapId,
            userId: input.userId,
          },
        }),
        db.knowledgeGap.findUnique({
          where: { id: targetGapId },
          select: { departmentId: true },
        }),
      ]);

      const isNewUser = existingUserQuestions === 0;

      await db.knowledgeGap.update({
        where: { id: targetGapId },
        data: {
          occurrences: { increment: 1 },
          distinctUsersCount: isNewUser ? { increment: 1 } : undefined,
          lastSeenAt: new Date(),
          departmentId: existingGap?.departmentId ? undefined : input.departmentId || undefined,
        },
      });
    } else {
      // Create a brand new KnowledgeGap
      const title = extractGapTitle(trimmedQuestion);
      const newGap = await db.knowledgeGap.create({
        data: {
          organizationId: input.organizationId,
          departmentId: input.departmentId || null,
          title,
          description: trimmedQuestion,
          status: KnowledgeGapStatus.NEW,
          occurrences: 1,
          distinctUsersCount: 1,
          embeddingProvider: embeddingSpaceId,
          firstSeenAt: new Date(),
          lastSeenAt: new Date(),
        },
      });

      targetGapId = newGap.id;

      // Store vector embedding on the gap if available
      if (queryVector) {
        try {
          const vectorLiteral = `[${queryVector.join(',')}]`;
          await db.$executeRawUnsafe(
            `UPDATE knowledge_gaps SET embedding = $1::vector WHERE id = $2`,
            vectorLiteral,
            targetGapId
          );
        } catch (err: any) {
          console.warn('Failed to save vector embedding on knowledge_gap:', err?.message);
        }
      }
    }

    // 5. Create the UnansweredQuestion record
    const recordedQuestion = await db.unansweredQuestion.create({
      data: {
        organizationId: input.organizationId,
        departmentId: input.departmentId || null,
        userId: input.userId,
        question: trimmedQuestion,
        answer: input.answer || null,
        confidence: input.confidence || 'INSUFFICIENT',
        status: QuestionStatus.UNANSWERED,
        knowledgeGapId: targetGapId,
        embeddingProvider: embeddingSpaceId,
      },
    });

    if (queryVector) {
      try {
        const vectorLiteral = `[${queryVector.join(',')}]`;
        await db.$executeRawUnsafe(
          `UPDATE unanswered_questions SET embedding = $1::vector WHERE id = $2`,
          vectorLiteral,
          recordedQuestion.id
        );
      } catch (err: any) {
        console.warn('Failed to save vector embedding on unanswered_question:', err?.message);
      }
    }

    return recordedQuestion;
  }

  /**
   * Retrieves paginated knowledge gaps with permission and filter support.
   */
  async getKnowledgeGaps(authUser: AuthUser, filter: KnowledgeGapFilter) {
    const where: any = {
      organizationId: authUser.organizationId,
    };

    // RBAC department check
    if (authUser.role === 'ADMIN') {
      if (filter.departmentId) {
        where.departmentId = filter.departmentId;
      }
    } else if (authUser.role === 'MANAGER') {
      if (authUser.departmentId) {
        // Managers can view gaps in their department and organization-wide gaps.
        if (filter.departmentId) {
          if (filter.departmentId !== authUser.departmentId) {
            throw new AppError('Forbidden. You can only view knowledge gaps in your department.', 403);
          }
        }
        where.OR = [
          { departmentId: authUser.departmentId },
          { departmentId: null },
        ];
      } else {
        where.departmentId = null;
      }
    } else {
      throw new AppError('Employees do not have access to organization-wide knowledge gap analytics.', 403);
    }

    // Status filter
    if (filter.status) {
      where.status = filter.status;
    }

    // Search filter
    if (filter.search && filter.search.trim()) {
      const s = filter.search.trim();
      where.AND = [
        ...(where.AND || []),
        {
          OR: [
            { title: { contains: s, mode: 'insensitive' } },
            { description: { contains: s, mode: 'insensitive' } },
            { notes: { contains: s, mode: 'insensitive' } },
          ],
        },
      ];
    }

    const page = Math.max(1, filter.page || 1);
    const limit = Math.min(50, Math.max(1, filter.limit || 10));
    const skip = (page - 1) * limit;

    const sortBy = filter.sortBy || 'lastSeenAt';
    const sortOrder = filter.sortOrder || 'desc';

    const [total, gaps] = await Promise.all([
      db.knowledgeGap.count({ where }),
      db.knowledgeGap.findMany({
        where,
        include: {
          department: {
            select: { id: true, name: true },
          },
          resolvedBy: {
            select: { id: true, name: true, email: true },
          },
          _count: {
            select: { questions: true },
          },
        },
        orderBy: {
          [sortBy]: sortOrder,
        },
        skip,
        take: limit,
      }),
    ]);

    return {
      gaps,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Retrieves full details of a specific knowledge gap including related questions.
   */
  async getKnowledgeGapById(authUser: AuthUser, gapId: string) {
    const gap = await db.knowledgeGap.findFirst({
      where: {
        id: gapId,
        organizationId: authUser.organizationId,
      },
      include: {
        department: {
          select: { id: true, name: true },
        },
        resolvedBy: {
          select: { id: true, name: true, email: true },
        },
        questions: {
          include: {
            user: {
              select: { id: true, name: true, email: true },
            },
            department: {
              select: { id: true, name: true },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!gap) {
      throw new AppError('Knowledge gap not found in your organization.', 404);
    }

    // Permission check for Manager
    if (
      authUser.role === 'MANAGER' &&
      gap.departmentId &&
      gap.departmentId !== authUser.departmentId
    ) {
      throw new AppError('Forbidden. You do not have permission to view this knowledge gap.', 403);
    }

    if (authUser.role === 'EMPLOYEE') {
      throw new AppError('Employees do not have access to knowledge gap details.', 403);
    }

    return gap;
  }

  /**
   * Updates status, internal notes, or title of a knowledge gap.
   */
  async updateKnowledgeGap(authUser: AuthUser, gapId: string, input: UpdateKnowledgeGapInput) {
    const existing = await db.knowledgeGap.findFirst({
      where: {
        id: gapId,
        organizationId: authUser.organizationId,
      },
    });

    if (!existing) {
      throw new AppError('Knowledge gap not found in your organization.', 404);
    }

    // RBAC: Manager can only manage gaps for their department or org-wide gaps
    if (
      authUser.role === 'MANAGER' &&
      existing.departmentId &&
      existing.departmentId !== authUser.departmentId
    ) {
      throw new AppError('Forbidden. You do not have permission to modify this knowledge gap.', 403);
    }

    if (authUser.role === 'EMPLOYEE') {
      throw new AppError('Employees cannot modify knowledge gaps.', 403);
    }

    const data: any = {};

    if (input.title !== undefined) {
      data.title = input.title.trim();
    }

    if (input.notes !== undefined) {
      data.notes = input.notes;
    }

    if (input.departmentId !== undefined) {
      if (authUser.role !== 'ADMIN') {
        throw new AppError('Only the primary Admin can reassign a knowledge gap department.', 403);
      }
      if (input.departmentId) {
        const department = await db.department.findFirst({
          where: { id: input.departmentId, organizationId: authUser.organizationId },
          select: { id: true },
        });
        if (!department) {
          throw new AppError('Department not found in your organization.', 404);
        }
      }
      data.departmentId = input.departmentId;
    }

    if (input.status) {
      data.status = input.status;
      if (input.status === KnowledgeGapStatus.RESOLVED) {
        data.resolvedAt = new Date();
        data.resolvedById = authUser.userId;

        // Also mark related unanswered questions as RESOLVED
        await db.unansweredQuestion.updateMany({
          where: { knowledgeGapId: gapId },
          data: { status: QuestionStatus.RESOLVED },
        });
      } else if (existing.status === KnowledgeGapStatus.RESOLVED) {
        data.resolvedAt = null;
        data.resolvedById = null;
        await db.unansweredQuestion.updateMany({
          where: { knowledgeGapId: gapId },
          data: { status: QuestionStatus.UNANSWERED },
        });
      }
    }

    const updated = await db.knowledgeGap.update({
      where: { id: gapId },
      data,
      include: {
        department: { select: { id: true, name: true } },
        resolvedBy: { select: { id: true, name: true, email: true } },
        _count: { select: { questions: true } },
      },
    });

    return updated;
  }

  /**
   * Returns aggregated analytics for dashboards.
   */
  async getAnalytics(authUser: AuthUser, departmentId?: string): Promise<KnowledgeGapAnalytics> {
    if (authUser.role === 'EMPLOYEE') {
      throw new AppError('Employees do not have access to knowledge gap analytics.', 403);
    }

    const where: any = {
      organizationId: authUser.organizationId,
    };

    if (authUser.role === 'MANAGER') {
      if (authUser.departmentId) {
        where.OR = [
          { departmentId: authUser.departmentId },
          { departmentId: null },
        ];
      } else {
        where.departmentId = null;
      }
    } else if (departmentId) {
      where.departmentId = departmentId;
    }

    // Counts by status
    const [
      totalGaps,
      newGaps,
      underReviewGaps,
      docRequiredGaps,
      resolvedGaps,
      dismissedGaps,
      recentGaps,
    ] = await Promise.all([
      db.knowledgeGap.count({ where }),
      db.knowledgeGap.count({ where: { ...where, status: KnowledgeGapStatus.NEW } }),
      db.knowledgeGap.count({ where: { ...where, status: KnowledgeGapStatus.UNDER_REVIEW } }),
      db.knowledgeGap.count({ where: { ...where, status: KnowledgeGapStatus.DOCUMENTATION_REQUIRED } }),
      db.knowledgeGap.count({ where: { ...where, status: KnowledgeGapStatus.RESOLVED } }),
      db.knowledgeGap.count({ where: { ...where, status: KnowledgeGapStatus.DISMISSED } }),
      db.knowledgeGap.findMany({
        where,
        include: {
          department: { select: { id: true, name: true } },
          _count: { select: { questions: true } },
        },
        orderBy: { lastSeenAt: 'desc' },
        take: 5,
      }),
    ]);

    // Total unanswered questions matching the scope
    const questionsWhere: any = {
      organizationId: authUser.organizationId,
    };
    if (authUser.role === 'MANAGER') {
      if (authUser.departmentId) {
        questionsWhere.OR = [
          { departmentId: authUser.departmentId },
          { departmentId: null },
        ];
      } else {
        questionsWhere.departmentId = null;
      }
    } else if (departmentId) {
      questionsWhere.departmentId = departmentId;
    }

    const totalUnansweredQuestions = await db.unansweredQuestion.count({
      where: questionsWhere,
    });

    // Top affected departments
    const allDepartments = await db.department.findMany({
      where: { organizationId: authUser.organizationId },
      select: { id: true, name: true },
    });

    const deptMap = new Map<string, { departmentName: string; gapCount: number; questionCount: number }>();
    for (const d of allDepartments) {
      if (authUser.role === 'ADMIN' || d.id === authUser.departmentId) {
        deptMap.set(d.id, { departmentName: d.name, gapCount: 0, questionCount: 0 });
      }
    }

    // Populate gap counts by department
    const gapGroups = await db.knowledgeGap.groupBy({
      by: ['departmentId'],
      where: {
        organizationId: authUser.organizationId,
        ...(authUser.role === 'MANAGER' && authUser.departmentId ? { departmentId: authUser.departmentId } : {}),
      },
      _count: { id: true },
    });

    for (const g of gapGroups) {
      if (g.departmentId && deptMap.has(g.departmentId)) {
        deptMap.get(g.departmentId)!.gapCount = g._count.id;
      }
    }

    // Populate question counts by department
    const qGroups = await db.unansweredQuestion.groupBy({
      by: ['departmentId'],
      where: {
        organizationId: authUser.organizationId,
        ...(authUser.role === 'MANAGER' && authUser.departmentId ? { departmentId: authUser.departmentId } : {}),
      },
      _count: { id: true },
    });

    for (const q of qGroups) {
      if (q.departmentId && deptMap.has(q.departmentId)) {
        deptMap.get(q.departmentId)!.questionCount = q._count.id;
      }
    }

    const topAffectedDepartments = Array.from(deptMap.entries())
      .map(([id, val]) => ({
        departmentId: id,
        departmentName: val.departmentName,
        gapCount: val.gapCount,
        questionCount: val.questionCount,
      }))
      .sort((a, b) => b.gapCount + b.questionCount - (a.gapCount + a.questionCount));

    // Daily trends over the last 14 days
    const trends: Array<{ date: string; count: number }> = [];
    const now = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const nextD = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i + 1);
      const dateStr = d.toISOString().split('T')[0];

      const count = await db.unansweredQuestion.count({
        where: {
          ...questionsWhere,
          createdAt: {
            gte: d,
            lt: nextD,
          },
        },
      });

      trends.push({ date: dateStr, count });
    }

    return {
      totalGaps,
      newGaps,
      underReviewGaps,
      docRequiredGaps,
      resolvedGaps,
      dismissedGaps,
      totalUnansweredQuestions,
      topAffectedDepartments,
      recentGaps,
      trends,
    };
  }

  /**
   * Employee endpoint: view questions asked by the authenticated user and their resolution status.
   */
  async getEmployeeQuestions(authUser: AuthUser) {
    const questions = await db.unansweredQuestion.findMany({
      where: {
        userId: authUser.userId,
        organizationId: authUser.organizationId,
      },
      include: {
        knowledgeGap: {
          select: {
            id: true,
            title: true,
            status: true,
            resolvedAt: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    return questions;
  }
}

export const knowledgeGapsService = new KnowledgeGapsService();
