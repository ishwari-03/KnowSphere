import { DocumentStatus } from '@prisma/client';
import { db } from '../../config/db';
import { AuthUser } from '../../middleware/auth.middleware';
import { AppError } from '../../middleware/error.middleware';
import { downloadFromSupabase } from '../../config/supabase';
import { textExtractorService } from './text-extractor.service';
import { textChunkerService, ChunkingOptions } from './text-chunker.service';

export interface ProcessingSummary {
  success: boolean;
  documentId: string;
  status: 'PROCESSED' | 'FAILED' | 'PROCESSING';
  chunkCount: number;
  pageCount: number;
  totalWords: number;
  error?: string;
  processedAt?: Date;
}

export class DocumentProcessorService {
  /**
   * Orchestrates the complete Document Processing & Chunking pipeline:
   * 1. Retrieve metadata & verify authorization
   * 2. Download original file from Supabase Storage
   * 3. Update status to PROCESSING
   * 4. Extract text page-by-page (PDF) or paragraphs (DOCX)
   * 5. Clean text & detect empty or scanned image documents
   * 6. Generate overlapping chunks using sliding window
   * 7. Save chunks transactionally in PostgreSQL and update document status
   */
  async processDocument(
    authUser: AuthUser,
    documentId: string,
    options?: ChunkingOptions
  ): Promise<ProcessingSummary> {
    // 1. Fetch document metadata with multi-tenant check
    const document = await db.document.findFirst({
      where: {
        id: documentId,
        organizationId: authUser.organizationId,
      },
    });

    if (!document) {
      throw new AppError('Document not found in your organization.', 404);
    }

    // Role-based department check
    if (document.departmentId !== null && authUser.role !== 'ADMIN') {
      if (document.departmentId !== authUser.departmentId) {
        throw new AppError(
          'You do not have permission to process documents from this department.',
          403
        );
      }
    }

    // Prevent concurrent processing runs on the same document
    if (document.status === DocumentStatus.PROCESSING) {
      return {
        success: false,
        documentId: document.id,
        status: 'PROCESSING',
        chunkCount: document.chunkCount || 0,
        pageCount: document.extractedPages || 1,
        totalWords: 0,
        error: 'Document is currently being processed by another task.',
      };
    }

    // 2. Mark document as PROCESSING
    await db.document.update({
      where: { id: document.id },
      data: {
        status: DocumentStatus.PROCESSING,
        processingError: null,
      },
    });

    try {
      // 3. Download original file from Supabase Storage
      const fileBuffer = await downloadFromSupabase(document.storageKey);

      // 4. Extract text by file type
      const isDocx =
        document.originalName.toLowerCase().endsWith('.docx') ||
        document.mimeType.includes('wordprocessingml');
      const fileType = isDocx ? 'docx' : 'pdf';

      const extraction = await textExtractorService.extractDocument(fileBuffer, fileType);

      // 5. Check for extraction failure (scanned PDF, empty file, password protected, corrupt)
      if (!extraction.hasText || extraction.error) {
        const failureReason =
          extraction.error ||
          (extraction.isScanned
            ? 'Scanned or image-only document with no extractable text layer. Optical Character Recognition (OCR) is required.'
            : 'Document contains no extractable text.');

        await db.document.update({
          where: { id: document.id },
          data: {
            status: DocumentStatus.FAILED,
            processingError: failureReason,
            processedAt: new Date(),
            chunkCount: 0,
          },
        });

        return {
          success: false,
          documentId: document.id,
          status: 'FAILED',
          chunkCount: 0,
          pageCount: extraction.pageCount || 1,
          totalWords: 0,
          error: failureReason,
          processedAt: new Date(),
        };
      }

      // 6. Divide extracted text into intelligent overlapping chunks
      const chunks = textChunkerService.chunkDocument(extraction.pages, options);

      if (chunks.length === 0) {
        const failureReason = 'Document text was insufficient to generate semantic chunks.';
        await db.document.update({
          where: { id: document.id },
          data: {
            status: DocumentStatus.FAILED,
            processingError: failureReason,
            processedAt: new Date(),
            chunkCount: 0,
          },
        });

        return {
          success: false,
          documentId: document.id,
          status: 'FAILED',
          chunkCount: 0,
          pageCount: extraction.pageCount,
          totalWords: 0,
          error: failureReason,
          processedAt: new Date(),
        };
      }

      // 7. Persist chunks in PostgreSQL transactionally (clear old chunks to prevent duplicates upon reprocessing)
      await db.$transaction(async (tx) => {
        // Delete any existing chunks for this document
        await tx.documentChunk.deleteMany({
          where: { documentId: document.id },
        });

        // Insert fresh chunks
        await tx.documentChunk.createMany({
          data: chunks.map((c) => ({
            documentId: document.id,
            chunkIndex: c.chunkIndex,
            chunkText: c.chunkText,
            tokenCount: c.tokenCount,
            pageNumber: c.pageNumber,
            organizationId: document.organizationId,
            departmentId: document.departmentId,
          })),
        });

        // Update parent document record
        await tx.document.update({
          where: { id: document.id },
          data: {
            status: DocumentStatus.PUBLISHED, // Marked as PUBLISHED (fully processed and available)
            chunkCount: chunks.length,
            extractedPages: extraction.pageCount,
            extractedText: extraction.text.slice(0, 100000), // Preview layer up to 100kb
            processingError: null,
            processedAt: new Date(),
          },
        });
      });

      const totalWords = chunks.reduce((sum, c) => sum + c.wordCount, 0);

      return {
        success: true,
        documentId: document.id,
        status: 'PROCESSED',
        chunkCount: chunks.length,
        pageCount: extraction.pageCount,
        totalWords,
        processedAt: new Date(),
      };
    } catch (err: any) {
      console.error(`Document processing failed for document ${document.id}:`, err);

      const errorMessage = err?.message || 'Unexpected error occurred during document processing.';

      // Never leave document stuck in PROCESSING
      await db.document.update({
        where: { id: document.id },
        data: {
          status: DocumentStatus.FAILED,
          processingError: errorMessage,
          processedAt: new Date(),
        },
      });

      return {
        success: false,
        documentId: document.id,
        status: 'FAILED',
        chunkCount: 0,
        pageCount: 1,
        totalWords: 0,
        error: errorMessage,
        processedAt: new Date(),
      };
    }
  }

  /**
   * Retrieves all extracted chunks for an authorized document
   */
  async getDocumentChunks(authUser: AuthUser, documentId: string) {
    const document = await db.document.findFirst({
      where: {
        id: documentId,
        organizationId: authUser.organizationId,
      },
      select: {
        id: true,
        title: true,
        originalName: true,
        departmentId: true,
        status: true,
        chunkCount: true,
        extractedPages: true,
      },
    });

    if (!document) {
      throw new AppError('Document not found in your organization.', 404);
    }

    // Role-based department access check
    if (document.departmentId !== null && authUser.role !== 'ADMIN') {
      if (document.departmentId !== authUser.departmentId) {
        throw new AppError(
          'You do not have permission to access chunks from this department.',
          403
        );
      }
    }

    const chunks = await db.documentChunk.findMany({
      where: { documentId: document.id },
      orderBy: { chunkIndex: 'asc' },
      select: {
        id: true,
        chunkIndex: true,
        chunkText: true,
        tokenCount: true,
        pageNumber: true,
        createdAt: true,
      },
    });

    return {
      documentId: document.id,
      documentTitle: document.title,
      originalName: document.originalName,
      status: document.status === DocumentStatus.PUBLISHED ? 'PROCESSED' : document.status,
      totalChunks: chunks.length,
      chunks,
    };
  }

  /**
   * Retrieves current processing status and diagnostics
   */
  async getProcessingStatus(authUser: AuthUser, documentId: string) {
    const document = await db.document.findFirst({
      where: {
        id: documentId,
        organizationId: authUser.organizationId,
      },
      select: {
        id: true,
        title: true,
        status: true,
        chunkCount: true,
        extractedPages: true,
        processedAt: true,
        processingError: true,
        departmentId: true,
      },
    });

    if (!document) {
      throw new AppError('Document not found in your organization.', 404);
    }

    // Role-based department check
    if (document.departmentId !== null && authUser.role !== 'ADMIN') {
      if (document.departmentId !== authUser.departmentId) {
        throw new AppError(
          'You do not have permission to view processing status for this department.',
          403
        );
      }
    }

    const readableStatus =
      document.status === DocumentStatus.PUBLISHED
        ? 'PROCESSED'
        : document.status;

    return {
      documentId: document.id,
      documentTitle: document.title,
      status: readableStatus,
      rawStatus: document.status,
      chunkCount: document.chunkCount || 0,
      extractedPages: document.extractedPages || 1,
      processedAt: document.processedAt,
      processingError: document.processingError,
    };
  }
}

export const documentProcessorService = new DocumentProcessorService();
