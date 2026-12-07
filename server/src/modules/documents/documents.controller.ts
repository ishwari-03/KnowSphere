import { Request, Response, NextFunction } from 'express';
import { documentsService } from './documents.service';
import { documentProcessorService } from './document-processor.service';
import { AppError } from '../../middleware/error.middleware';

export class DocumentsController {
  async upload(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError('Unauthorized.', 401);
      }

      const { title, name, description, category, departmentId, requestOrganizationShare } = req.body;
      if (
        requestOrganizationShare !== undefined &&
        requestOrganizationShare !== 'true' &&
        requestOrganizationShare !== 'false'
      ) {
        throw new AppError('requestOrganizationShare must be true or false.', 400);
      }
      const document = await documentsService.upload(req.user, req.file, {
        title,
        name,
        description,
        category,
        departmentId,
        requestOrganizationShare: requestOrganizationShare === 'true',
      });

      // Automatically trigger initial document processing and chunking
      try {
        await documentProcessorService.processNewlyUploadedDocument(req.user, document.id);
        // Refresh document with updated chunkCount and status
        const updated = await documentsService.findById(req.user, document.id);
        return res.status(201).json(updated);
      } catch (procErr) {
        console.warn(`Automatic post-upload processing notice for doc ${document.id}:`, procErr);
        // Return created document record even if asynchronous processing logged an issue
        return res.status(201).json(document);
      }
    } catch (error) {
      next(error);
    }
  }

  async list(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError('Unauthorized.', 401);
      }

      const result = await documentsService.findAll(req.user, req.query);
      return res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  async getById(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError('Unauthorized.', 401);
      }

      const document = await documentsService.findById(req.user, req.params.id);
      return res.status(200).json(document);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Starts document processing and chunking
   * POST /api/documents/:id/process
   */
  async process(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError('Unauthorized.', 401);
      }

      const { chunkSizeWords, chunkOverlapWords, minChunkWords } = req.body || {};
      const parseOption = (value: unknown, name: string): number | undefined => {
        if (value === undefined) return undefined;
        const parsed = typeof value === 'number' ? value : Number(value);
        if (!Number.isInteger(parsed)) {
          throw new AppError(`${name} must be an integer.`, 400);
        }
        return parsed;
      };
      const chunkSize = parseOption(chunkSizeWords, 'chunkSizeWords');
      const chunkOverlap = parseOption(chunkOverlapWords, 'chunkOverlapWords');
      const minChunk = parseOption(minChunkWords, 'minChunkWords');
      const effectiveChunkSize = chunkSize ?? 500;
      const effectiveChunkOverlap = chunkOverlap ?? 50;
      const effectiveMinChunk = minChunk ?? 15;
      if (
        effectiveChunkSize < 1 ||
        effectiveChunkSize > 2000 ||
        effectiveChunkOverlap < 0 ||
        effectiveChunkOverlap >= effectiveChunkSize ||
        effectiveMinChunk < 1 ||
        effectiveMinChunk > effectiveChunkSize
      ) {
        throw new AppError('Chunk settings are outside the allowed range.', 400);
      }
      const summary = await documentProcessorService.processDocument(
        req.user,
        req.params.id,
        {
          chunkSizeWords: chunkSize,
          chunkOverlapWords: chunkOverlap,
          minChunkWords: minChunk,
        }
      );

      return res.status(200).json(summary);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Retrieves extracted chunks of an authorized document
   * GET /api/documents/:id/chunks
   */
  async getChunks(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError('Unauthorized.', 401);
      }

      const chunksData = await documentProcessorService.getDocumentChunks(
        req.user,
        req.params.id
      );

      return res.status(200).json(chunksData);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Retrieves current processing status of a document
   * GET /api/documents/:id/processing-status
   */
  async getProcessingStatus(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError('Unauthorized.', 401);
      }

      const statusData = await documentProcessorService.getProcessingStatus(
        req.user,
        req.params.id
      );

      return res.status(200).json(statusData);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Generates a temporary signed URL for viewing private document
   */
  async view(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError('Unauthorized.', 401);
      }

      const viewInfo = await documentsService.getSignedViewUrl(req.user, req.params.id);

      // If client requests direct browser navigation redirect
      if (req.query.redirect === 'true') {
        return res.redirect(viewInfo.signedUrl);
      }

      return res.status(200).json(viewInfo);
    } catch (error) {
      next(error);
    }
  }

  /**
   * Generates a temporary signed URL or streams download
   */
  async download(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError('Unauthorized.', 401);
      }

      // If streaming is requested (e.g., in automated tests or server-proxy setups)
      if (req.query.stream === 'true' || req.headers.accept?.includes('application/octet-stream')) {
        const fileInfo = await documentsService.getDownloadBuffer(req.user, req.params.id);
        const safeFilename = fileInfo.originalName.replace(/["\r\n]/g, '_');

        res.setHeader('Content-Type', fileInfo.mimeType || 'application/octet-stream');
        res.setHeader('Content-Length', fileInfo.fileSize);
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${safeFilename}"; filename*=UTF-8''${encodeURIComponent(fileInfo.originalName)}`
        );
        return res.status(200).send(fileInfo.buffer);
      }

      // Default: Return temporary signed URL for direct secure download from Supabase Storage
      const downloadInfo = await documentsService.getSignedDownloadUrl(req.user, req.params.id);

      if (req.query.redirect === 'true') {
        return res.redirect(downloadInfo.signedUrl);
      }

      return res.status(200).json(downloadInfo);
    } catch (error) {
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError('Unauthorized.', 401);
      }

      const updated = await documentsService.update(req.user, req.params.id, req.body);
      return res.status(200).json(updated);
    } catch (error) {
      next(error);
    }
  }

  async archive(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError('Unauthorized.', 401);
      }

      const archived = await documentsService.archive(req.user, req.params.id);
      return res.status(200).json(archived);
    } catch (error) {
      next(error);
    }
  }

  async requestOrganizationShare(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError('Unauthorized.', 401);
      }

      const document = await documentsService.requestOrganizationShare(req.user, req.params.id);
      return res.status(200).json(document);
    } catch (error) {
      next(error);
    }
  }

  async decideOrganizationShare(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError('Unauthorized.', 401);
      }
      if (typeof req.body?.approved !== 'boolean') {
        throw new AppError('approved must be a boolean.', 400);
      }

      const document = await documentsService.decideOrganizationShare(
        req.user,
        req.params.id,
        req.body.approved
      );
      return res.status(200).json(document);
    } catch (error) {
      next(error);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) {
        throw new AppError('Unauthorized.', 401);
      }

      const result = await documentsService.delete(req.user, req.params.id);
      return res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }
}

export const documentsController = new DocumentsController();
