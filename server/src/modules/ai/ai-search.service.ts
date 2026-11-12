import { db } from '../../config/db';
import { env } from '../../config/env';
import { AuthUser } from '../../middleware/auth.middleware';
import { AppError } from '../../middleware/error.middleware';
import { aiService } from './ai.service';
import { GroundedSourceReference, RagAnswerResult } from './ai.types';

export interface SearchOptions {
  query: string;
  limit?: number;
  threshold?: number;
  departmentId?: string;
}

export interface AskOptions {
  question: string;
  departmentId?: string;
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
   * Falls back to full-text keyword search if pgvector is unavailable.
   */
  async semanticSearch(authUser: AuthUser, options: SearchOptions): Promise<SemanticSearchResult> {
    const limit = Math.min(options.limit ?? this.defaultLimit, 20);
    const threshold = options.threshold ?? this.defaultThreshold;

    // Generate query embedding
    const queryVector = await aiService.generateEmbedding(options.query);
    const vectorLiteral = `[${queryVector.join(',')}]`;

    // Build multi-tenant department filter
    let departmentFilter = '';
    const params: any[] = [authUser.organizationId, limit];

    if (authUser.role !== 'ADMIN') {
      if (authUser.departmentId) {
        // Employee/Manager: see org-wide docs + their department docs
        departmentFilter = `AND (dc."departmentId" IS NULL OR dc."departmentId" = $3)`;
        params.push(authUser.departmentId);
      } else {
        departmentFilter = `AND dc."departmentId" IS NULL`;
      }
    } else if (options.departmentId) {
      departmentFilter = `AND dc."departmentId" = $3`;
      params.push(options.departmentId);
    }

    let results: GroundedSourceReference[] = [];

    try {
      // Try pgvector cosine similarity search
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
          dc."tokenCount",
          d.title as "documentTitle",
          d.category,
          1 - (dc.embedding <=> $${vectorParamIdx}::vector) AS similarity
        FROM document_chunks dc
        JOIN documents d ON d.id = dc."documentId"
        WHERE dc."organizationId" = $1
          AND dc.embedding IS NOT NULL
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
        chunkIndex: row.chunkIndex,
        similarity: parseFloat(row.similarity),
        excerpt: row.chunkText,
      }));
    } catch (pgErr: any) {
      // pgvector not available — fall back to keyword search
      console.warn('pgvector search unavailable, falling back to keyword search:', pgErr?.message);
      results = await this.keywordFallbackSearch(authUser, options.query, limit, options.departmentId);
    }

    return {
      query: options.query,
      results,
      totalFound: results.length,
      provider: aiService.getProviderName(),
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

    if (authUser.role !== 'ADMIN') {
      if (authUser.departmentId) {
        whereConditions.push(`(dc."departmentId" IS NULL OR dc."departmentId" = $${params.length + 1})`);
        params.push(authUser.departmentId);
      } else {
        whereConditions.push(`dc."departmentId" IS NULL`);
      }
    } else if (departmentId) {
      whereConditions.push(`dc."departmentId" = $${params.length + 1}`);
      params.push(departmentId);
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
        d.title as "documentTitle",
        d.category,
        0.5 AS similarity
      FROM document_chunks dc
      JOIN documents d ON d.id = dc."documentId"
      WHERE ${whereConditions.join(' AND ')}
      ORDER BY dc."chunkIndex" ASC
      LIMIT ${limitParam}`,
      ...params
    );

    return rows.map((row) => ({
      documentId: row.documentId,
      documentTitle: row.documentTitle,
      category: row.category,
      pageNumber: row.pageNumber,
      chunkIndex: row.chunkIndex,
      similarity: parseFloat(row.similarity),
      excerpt: row.chunkText,
    }));
  }

  /**
   * RAG: Semantic search + AI-generated grounded answer.
   */
  async askQuestion(authUser: AuthUser, options: AskOptions): Promise<RagAnswerResult> {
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

    return {
      answer,
      hasSufficientEvidence,
      sources: searchResults.results,
      confidence,
      provider: provider as any,
    };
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

    const chunks = await db.documentChunk.findMany({
      where: { documentId },
      select: { id: true, chunkText: true },
    });

    let embedded = 0;
    let skipped = 0;

    for (const chunk of chunks) {
      try {
        const vector = await aiService.generateEmbedding(chunk.chunkText);
        const vectorLiteral = `[${vector.join(',')}]`;

        await db.$executeRawUnsafe(
          `UPDATE document_chunks SET embedding = $1::vector WHERE id = $2`,
          vectorLiteral,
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
   * Generates embeddings for all un-embedded chunks in the organization.
   */
  async embedAllChunks(
    authUser: AuthUser
  ): Promise<{ success: boolean; embedded: number; skipped: number }> {
    const chunks: { id: string; chunkText: string }[] = await db.$queryRawUnsafe(
      `SELECT id, "chunkText" FROM document_chunks
       WHERE "organizationId" = $1 AND embedding IS NULL
       ORDER BY "createdAt" ASC
       LIMIT 500`,
      authUser.organizationId
    );

    let embedded = 0;
    let skipped = 0;

    for (const chunk of chunks) {
      try {
        const vector = await aiService.generateEmbedding(chunk.chunkText);
        const vectorLiteral = `[${vector.join(',')}]`;
        await db.$executeRawUnsafe(
          `UPDATE document_chunks SET embedding = $1::vector WHERE id = $2`,
          vectorLiteral,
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
    try {
      const rows: any[] = await db.$queryRawUnsafe(
        `SELECT COUNT(*) as cnt FROM document_chunks
         WHERE "organizationId" = $1 AND embedding IS NOT NULL`,
        authUser.organizationId
      );
      embeddedChunks = parseInt(rows[0]?.cnt ?? '0', 10);
    } catch {
      // pgvector column may not exist yet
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
