import { db } from '../../config/db';
import { env } from '../../config/env';
import { AuthUser } from '../../middleware/auth.middleware';
import { AppError } from '../../middleware/error.middleware';
import { canManageDepartment, getMembershipRole, isPrimaryAdmin } from '../../middleware/department-access';
import { aiService } from './ai.service';
import { GroundedSourceReference, RagAnswerResult } from './ai.types';
import { knowledgeGapsService } from '../knowledge-gaps/knowledge-gaps.service';
import { aiConversationsService } from './ai-conversations.service';

export interface SearchOptions {
  query: string;
  limit?: number;
  threshold?: number;
  departmentId?: string;
}

export interface AskOptions {
  question: string;
  departmentId?: string;
  conversationId?: string;
}

export interface SemanticSearchResult {
  query: string;
  results: GroundedSourceReference[];
  totalFound: number;
  provider: string;
}

export class AiSearchService {
  private readonly defaultLimit = env.MAX_RETRIEVAL_CHUNKS;
  private readonly defaultThreshold = env.SIMILARITY_THRESHOLD;

  /**
   * Performs semantic vector similarity search over document chunks.
   * Falls back to permission-filtered keyword search if vector retrieval is unavailable
   * or has no hits in the active embedding space.
   */
  async semanticSearch(authUser: AuthUser, options: SearchOptions): Promise<SemanticSearchResult> {
    const limit = Math.min(options.limit ?? this.defaultLimit, 20);
    const threshold = options.threshold ?? this.defaultThreshold;

    // Restrict retrieval to the caller's memberships unless the caller is the primary Admin.
    let departmentFilter = '';
    const params: any[] = [authUser.organizationId, limit];

    if (options.departmentId === 'org-wide') {
      departmentFilter = 'AND d."departmentId" IS NULL';
    } else if (options.departmentId) {
      if (isPrimaryAdmin(authUser)) {
        const department = await db.department.findFirst({
          where: { id: options.departmentId, organizationId: authUser.organizationId },
          select: { id: true },
        });
        if (!department) throw new AppError('Department not found in your organization.', 404);
      } else {
        const membershipRole = getMembershipRole(authUser, options.departmentId);
        if (!membershipRole) throw new AppError('You are not a member of the requested department.', 403);
      }
      departmentFilter = `AND d."departmentId" = $3`;
      params.push(options.departmentId);
    } else if (!isPrimaryAdmin(authUser)) {
      const membershipIds = authUser.departmentMemberships.map((membership) => membership.departmentId);
      if (membershipIds.length === 0) {
        departmentFilter = 'AND d."departmentId" IS NULL';
      } else {
        const departmentParams = membershipIds.map((_id, index) => `$${index + 3}`);
        departmentFilter =
          `AND (d."departmentId" IS NULL OR d."departmentId" IN (${departmentParams.join(', ')}))`;
        params.push(...membershipIds);
      }
    }

    const { embedding: queryVector, embeddingSpaceId } =
      await aiService.generateEmbeddingWithProvider(options.query, 'query');
    const vectorLiteral = `[${queryVector.join(',')}]`;

    let results: GroundedSourceReference[] = [];

    let vectorSearchFailed = false;
    try {
      // Try pgvector cosine similarity search
      const embeddingProviderParamIdx = params.length + 1;
      params.push(embeddingSpaceId);
      const thresholdParamIdx = params.length + 1;
      params.push(threshold);
      const vectorParamIdx = params.length + 1;

      const rawRows: any[] = await db.$queryRawUnsafe(
        `SELECT
          dc.id,
          dc."documentId",
          dc."chunkIndex",
          dc."chunkText",
          dc."pageNumber",
          dc."startPage",
          dc."endPage",
          dc."tokenCount",
          d.title as "documentTitle",
          d.category,
          1 - (dc.embedding <=> $${vectorParamIdx}::vector) AS similarity
        FROM document_chunks dc
        JOIN documents d ON d.id = dc."documentId"
        WHERE dc."organizationId" = $1
          AND d."organizationId" = $1
          AND dc.embedding IS NOT NULL
          AND dc."embeddingProvider" = $${embeddingProviderParamIdx}
          AND d.status = 'PUBLISHED'
          ${departmentFilter}
          AND 1 - (dc.embedding <=> $${vectorParamIdx}::vector) >= $${thresholdParamIdx}
        ORDER BY dc.embedding <=> $${vectorParamIdx}::vector
        LIMIT $2`,
        ...params,
        vectorLiteral
      );

      results = rawRows.map((row) => ({
        documentId: row.documentId,
        documentTitle: row.documentTitle,
        category: row.category,
        pageNumber: row.pageNumber,
        startPage: row.startPage,
        endPage: row.endPage,
        chunkIndex: row.chunkIndex,
        similarity: parseFloat(row.similarity),
        excerpt: row.chunkText,
      }));
    } catch (pgErr: any) {
      vectorSearchFailed = true;
      console.warn('pgvector search unavailable; trying permission-filtered keyword search:', pgErr?.message);
    }

    if (vectorSearchFailed || results.length === 0) {
      if (!vectorSearchFailed) {
        console.info('Vector search found no compatible matches; trying permission-filtered keyword search.');
      }
      results = await this.keywordFallbackSearch(authUser, options.query, limit, options.departmentId);
    }

    return {
      query: options.query,
      results,
      totalFound: results.length,
      provider: embeddingSpaceId.split(':', 1)[0],
    };
  }

  /**
   * Keyword-based full-text fallback when pgvector is unavailable or chunks lack embeddings.
   */
  private async keywordFallbackSearch(
    authUser: AuthUser,
    query: string,
    limit: number,
    departmentId?: string
  ): Promise<GroundedSourceReference[]> {
    const keywords = query
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2)
      .slice(0, 8);

    if (keywords.length === 0) return [];

    const whereConditions: string[] = [`dc."organizationId" = $1`, `d.status = 'PUBLISHED'`];
    const params: any[] = [authUser.organizationId];

    if (departmentId === 'org-wide') {
      whereConditions.push('d."departmentId" IS NULL');
    } else if (departmentId) {
      if (isPrimaryAdmin(authUser)) {
        const department = await db.department.findFirst({
          where: { id: departmentId, organizationId: authUser.organizationId },
          select: { id: true },
        });
        if (!department) throw new AppError('Department not found in your organization.', 404);
      } else {
        if (!getMembershipRole(authUser, departmentId)) {
          throw new AppError('You are not a member of the requested department.', 403);
        }
      }
      whereConditions.push(`d."departmentId" = $${params.length + 1}`);
      params.push(departmentId);
    } else if (isPrimaryAdmin(authUser)) {
      // The primary Admin can search all departments in the organization.
    } else {
      const membershipIds = authUser.departmentMemberships.map((membership) => membership.departmentId);
      if (membershipIds.length === 0) {
        whereConditions.push('d."departmentId" IS NULL');
      } else {
        const departmentParams = membershipIds.map((_id, index) => `$${params.length + index + 1}`);
        whereConditions.push(
          `(d."departmentId" IS NULL OR d."departmentId" IN (${departmentParams.join(', ')}))`
        );
        params.push(...membershipIds);
      }
    }

    // Build ILIKE conditions for each keyword
    const keywordConditions = keywords.map((kw, i) => {
      params.push(`%${kw}%`);
      return `dc."chunkText" ILIKE $${params.length}`;
    });
    whereConditions.push(`(${keywordConditions.join(' OR ')})`);

    params.push(limit);
    const limitParam = `$${params.length}`;

    const rows: any[] = await db.$queryRawUnsafe(
      `SELECT
        dc."documentId",
        dc."chunkIndex",
        dc."chunkText",
        dc."pageNumber",
        dc."startPage",
        dc."endPage",
        d.title as "documentTitle",
        d.category,
        0.5 AS similarity
      FROM document_chunks dc
      JOIN documents d ON d.id = dc."documentId"
      WHERE d."organizationId" = $1
        AND ${whereConditions.join(' AND ')}
      ORDER BY dc."chunkIndex" ASC
      LIMIT ${limitParam}`,
      ...params
    );

    return rows.map((row) => ({
      documentId: row.documentId,
      documentTitle: row.documentTitle,
      category: row.category,
      pageNumber: row.pageNumber,
      startPage: row.startPage,
      endPage: row.endPage,
      chunkIndex: row.chunkIndex,
      similarity: parseFloat(row.similarity),
      excerpt: row.chunkText,
    }));
  }

  /**
   * RAG: Semantic search + AI-generated grounded answer.
   */
  async askQuestion(authUser: AuthUser, options: AskOptions): Promise<RagAnswerResult & { conversationId: string }> {
    await aiConversationsService.assertConversationAccess(authUser, options.conversationId);

    const searchResults = await this.semanticSearch(authUser, {
      query: options.question,
      limit: env.MAX_RETRIEVAL_CHUNKS,
      departmentId: options.departmentId,
    });

    const { answer, hasSufficientEvidence, provider } = await aiService.generateAnswer(
      options.question,
      searchResults.results
    );

    const confidence: RagAnswerResult['confidence'] =
      !hasSufficientEvidence
        ? 'INSUFFICIENT'
        : searchResults.results.length >= 4
          ? 'HIGH'
          : searchResults.results.length >= 2
            ? 'MEDIUM'
            : 'LOW';

    let unansweredQuestionId: string | undefined;
    if (!hasSufficientEvidence || confidence === 'INSUFFICIENT') {
      const unansweredQuestion = await knowledgeGapsService.recordUnansweredQuestion({
        userId: authUser.userId,
        organizationId: authUser.organizationId,
        departmentId:
          options.departmentId === 'org-wide'
            ? null
            : options.departmentId || authUser.departmentId || null,
        question: options.question,
        answer,
        confidence,
      });
      unansweredQuestionId = unansweredQuestion?.id;
    }

    const result: RagAnswerResult = {
      answer,
      hasSufficientEvidence,
      sources: searchResults.results,
      confidence,
      provider,
    };
    const conversationId = await aiConversationsService.saveTurn(authUser, {
      conversationId: options.conversationId,
      departmentId:
        options.departmentId === 'org-wide'
          ? null
          : options.departmentId || authUser.departmentId || null,
      question: options.question,
      result,
      unansweredQuestionId,
    });

    return { ...result, conversationId };
  }

  /**
   * Generates and stores embeddings for all chunks of a specific document.
   */
  async embedDocumentChunks(
    authUser: AuthUser,
    documentId: string
  ): Promise<{ success: boolean; embedded: number; skipped: number; error?: string }> {
    const document = await db.document.findFirst({
      where: { id: documentId, organizationId: authUser.organizationId },
    });

    if (!document) throw new AppError('Document not found in your organization.', 404);
    if (!canManageDepartment(authUser, document.departmentId)) {
      throw new AppError('Only the primary Admin or a Manager of this department can generate embeddings.', 403);
    }

    const chunks = await db.documentChunk.findMany({
      where: { documentId },
      select: { id: true, chunkText: true },
    });

    let embedded = 0;
    let skipped = 0;

    for (const chunk of chunks) {
      try {
        const { embedding: vector, embeddingSpaceId } =
          await aiService.generateEmbeddingWithProvider(chunk.chunkText, 'document');
        const vectorLiteral = `[${vector.join(',')}]`;

        await db.$executeRawUnsafe(
          `UPDATE document_chunks SET embedding = $1::vector, "embeddingProvider" = $2 WHERE id = $3`,
          vectorLiteral,
          embeddingSpaceId,
          chunk.id
        );
        embedded++;
      } catch (err: any) {
        console.warn(`Embedding failed for chunk ${chunk.id}:`, err?.message);
        skipped++;
      }
    }

    return { success: true, embedded, skipped };
  }

  /**
   * Generates embeddings for unembedded chunks and chunks indexed in an old embedding space.
   */
  async embedAllChunks(
    authUser: AuthUser
  ): Promise<{ success: boolean; embedded: number; skipped: number }> {
    const currentSpaces = aiService.getEmbeddingSpaceIds();
    const staleSpaceFilter = currentSpaces.length > 0
      ? `(embedding IS NULL OR "embeddingProvider" IS NULL OR "embeddingProvider" NOT IN (${currentSpaces
          .map((_space, index) => `$${index + 2}`)
          .join(', ')}))`
      : '(embedding IS NULL OR "embeddingProvider" IS NULL)';
    const limitParam = currentSpaces.length + 2;
    const chunks: { id: string; chunkText: string }[] = await db.$queryRawUnsafe(
      `SELECT id, "chunkText" FROM document_chunks
       WHERE "organizationId" = $1 AND ${staleSpaceFilter}
       ORDER BY "createdAt" ASC
       LIMIT $${limitParam}`,
      authUser.organizationId,
      ...currentSpaces,
      500
    );

    let embedded = 0;
    let skipped = 0;

    for (const chunk of chunks) {
      try {
        const { embedding: vector, embeddingSpaceId } =
          await aiService.generateEmbeddingWithProvider(chunk.chunkText, 'document');
        const vectorLiteral = `[${vector.join(',')}]`;
        await db.$executeRawUnsafe(
          `UPDATE document_chunks SET embedding = $1::vector, "embeddingProvider" = $2 WHERE id = $3`,
          vectorLiteral,
          embeddingSpaceId,
          chunk.id
        );
        embedded++;
      } catch (err: any) {
        console.warn(`Embedding failed for chunk ${chunk.id}:`, err?.message);
        skipped++;
      }
    }

    return { success: true, embedded, skipped };
  }

  /**
   * Returns AI engine status and chunk embedding coverage stats.
   */
  async getStatus(authUser: AuthUser) {
    const totalChunks = await db.documentChunk.count({
      where: { organizationId: authUser.organizationId },
    });

    let embeddedChunks = 0;
    const currentSpaces = aiService.getEmbeddingSpaceIds();
    try {
      if (currentSpaces.length > 0) {
        const spaceParams = currentSpaces.map((_space, index) => `$${index + 2}`).join(', ');
        const rows: any[] = await db.$queryRawUnsafe(
          `SELECT COUNT(*) as cnt FROM document_chunks
           WHERE "organizationId" = $1
             AND embedding IS NOT NULL
             AND "embeddingProvider" IN (${spaceParams})`,
          authUser.organizationId,
          ...currentSpaces
        );
        embeddedChunks = parseInt(rows[0]?.cnt ?? '0', 10);
      }
    } catch {
      console.warn('Could not read pgvector embedding coverage for AI status.');
    }

    const totalDocs = await db.document.count({
      where: { organizationId: authUser.organizationId },
    });

    const publishedDocs = await db.document.count({
      where: { organizationId: authUser.organizationId, status: 'PUBLISHED' },
    });

    return {
      provider: aiService.getProviderName(),
      vectorDimension: env.VECTOR_DIMENSION,
      similarityThreshold: env.SIMILARITY_THRESHOLD,
      embeddingModel: env.EMBEDDING_MODEL,
      llmModel: env.LLM_MODEL,
      openAiEmbeddingModel: env.OPENAI_EMBEDDING_MODEL,
      openAiLlmModel: env.OPENAI_LLM_MODEL,
      embeddingSpaces: currentSpaces,
      stats: {
        totalDocuments: totalDocs,
        publishedDocuments: publishedDocs,
        totalChunks,
        embeddedChunks,
        coveragePercent: totalChunks > 0 ? Math.round((embeddedChunks / totalChunks) * 100) : 0,
      },
    };
  }
}

export const aiSearchService = new AiSearchService();
