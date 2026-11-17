import { Prisma, DocumentCategory, DocumentStatus } from '@prisma/client';
import { db } from '../../config/db';
import { AuthUser } from '../../middleware/auth.middleware';
import { AppError } from '../../middleware/error.middleware';
import {
  UploadDocumentDto,
  UpdateDocumentDto,
  DocumentFilterQuery,
  DocumentResponse,
  PaginatedDocumentsResponse,
  SignedUrlResponse,
} from './documents.types';
import {
  validateDocumentContent,
  generateUniqueFilename,
  buildStoragePath,
} from './documents.storage';
import {
  uploadToSupabase,
  createSignedUrl,
  deleteFromSupabase,
  downloadFromSupabase,
} from '../../config/supabase';
import { textExtractorService } from './text-extractor.service';

export class DocumentsService {
  /**
   * Transforms a Prisma Document record to a comprehensive, safe DocumentResponse DTO
   * with backward-compatible aliases for all required field names.
   */
  private formatDocument(doc: any): DocumentResponse {
    return {
      id: doc.id,
      title: doc.title,
      name: doc.title,
      description: doc.description,
      originalName: doc.originalName,
      storageKey: doc.storageKey,
      filePath: doc.storageKey,
      mimeType: doc.mimeType,
      fileType: doc.mimeType,
      fileSize: doc.fileSize,
      category: doc.category,
      status: doc.status,
      organizationId: doc.organizationId,
      departmentId: doc.departmentId,
      departmentName: doc.department ? doc.department.name : null,
      uploaderId: doc.uploaderId,
      uploadedBy: doc.uploaderId,
      uploaderName: doc.uploader ? doc.uploader.name : undefined,
      uploaderEmail: doc.uploader ? doc.uploader.email : undefined,
      extractedPages: doc.extractedPages,
      chunkCount: doc.chunkCount,
      processingError: doc.processingError,
      processedAt: doc.processedAt,
      hasExtractedText: Boolean(doc.extractedText && doc.extractedText.trim().length > 0),
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }

  /**
   * Upload and process a new PDF or DOCX document to Supabase Storage
   */
  async upload(
    authUser: AuthUser,
    file: Express.Multer.File | undefined,
    data: UploadDocumentDto
  ): Promise<DocumentResponse> {
    if (!file || !file.buffer) {
      throw new AppError('No document file was uploaded.', 400);
    }

    // 1. Verify binary magic signature for PDF or DOCX
    const validation = validateDocumentContent(file.buffer, file.originalname);
    if (!validation.isValid || !validation.detectedType) {
      throw new AppError(validation.error || 'Invalid document file content.', 400);
    }

    const detectedType = validation.detectedType;

    // 2. Validate title / name
    const title = (data.title || data.name || file.originalname).trim();
    if (!title) {
      throw new AppError('Document title or name is required.', 400);
    }

    // 3. Department scoping and authorization
    let targetDepartmentId: string | null = null;

    if (data.departmentId && data.departmentId !== 'null' && data.departmentId !== '') {
      const dept = await db.department.findFirst({
        where: {
          id: data.departmentId,
          organizationId: authUser.organizationId,
        },
      });

      if (!dept) {
        throw new AppError('Target department not found in your organization.', 404);
      }

      // Non-admins can only upload to their assigned department
      if (authUser.role === 'EMPLOYEE' && authUser.departmentId !== data.departmentId) {
        throw new AppError('Employees can only upload documents to their assigned department.', 403);
      }

      if (authUser.role === 'MANAGER' && authUser.departmentId !== data.departmentId) {
        throw new AppError('Managers can only upload documents to their managed department.', 403);
      }

      targetDepartmentId = dept.id;
    } else {
      // Trying to upload an org-wide document (departmentId = null)
      if (authUser.role === 'EMPLOYEE') {
        if (authUser.departmentId) {
          targetDepartmentId = authUser.departmentId;
        } else {
          throw new AppError('Employees without a department cannot publish organization-wide documents.', 403);
        }
      } else if (authUser.role === 'MANAGER') {
        if (authUser.departmentId) {
          targetDepartmentId = authUser.departmentId;
        }
      }
    }

    // 4. Validate Category
    let category: DocumentCategory = DocumentCategory.GENERAL;
    if (data.category && Object.values(DocumentCategory).includes(data.category)) {
      category = data.category;
    }

    // 5. Generate collision-resistant unique filename and Supabase path
    const { safeFilename } = generateUniqueFilename(file.originalname);
    const storagePath = buildStoragePath(authUser.organizationId, targetDepartmentId, safeFilename);

    // Standardize mimeType
    const mimeType =
      detectedType === 'docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/pdf';

    // 6. Upload file buffer directly to private Supabase Storage bucket
    await uploadToSupabase(storagePath, file.buffer, mimeType);

    // 7. Extract text content (modular for future AI semantic search)
    const extractionResult = await textExtractorService.extractText(file.buffer, detectedType);

    // 8. Persist document metadata in PostgreSQL using Prisma
    try {
      const document = await db.document.create({
        data: {
          title,
          description: data.description ? data.description.trim() : null,
          originalName: file.originalname,
          storageKey: storagePath,
          mimeType,
          fileSize: file.size,
          category,
          status: DocumentStatus.PUBLISHED,
          organizationId: authUser.organizationId,
          departmentId: targetDepartmentId,
          uploaderId: authUser.userId,
          extractedText: extractionResult.hasText ? extractionResult.text : null,
          extractedPages: extractionResult.pageCount,
          processingError:
            extractionResult.error ||
            (!extractionResult.hasText ? 'Document contains no extractable text layer' : null),
        },
        include: {
          uploader: {
            select: { id: true, name: true, email: true },
          },
          department: {
            select: { id: true, name: true },
          },
        },
      });

      return this.formatDocument(document);
    } catch (dbErr) {
      // Avoid orphaned files in Supabase Storage if the database write fails
      try {
        await deleteFromSupabase(storagePath);
      } catch (cleanupErr) {
        console.error('Failed to clean up orphaned Supabase file:', cleanupErr);
      }
      throw dbErr;
    }
  }

  /**
   * List documents with filtering, pagination, and strict organization/department scoping
   */
  async findAll(authUser: AuthUser, query: DocumentFilterQuery): Promise<PaginatedDocumentsResponse> {
    const page = Math.max(1, parseInt(String(query.page || 1), 10));
    const limit = Math.min(100, Math.max(1, parseInt(String(query.limit || 10), 10)));
    const skip = (page - 1) * limit;

    // Strict multi-tenant isolation
    const andConditions: Prisma.DocumentWhereInput[] = [
      { organizationId: authUser.organizationId },
    ];

    // Role-based visibility
    if (authUser.role === 'ADMIN') {
      // Admins see all documents in their organization
      if (query.departmentId) {
        if (query.departmentId === 'org-wide') {
          andConditions.push({ departmentId: null });
        } else {
          andConditions.push({ departmentId: query.departmentId });
        }
      }
    } else {
      // Managers and Employees: can see org-wide docs OR their department's docs
      if (authUser.departmentId) {
        andConditions.push({
          OR: [{ departmentId: null }, { departmentId: authUser.departmentId }],
        });
      } else {
        // User has no department assigned, can only see org-wide
        andConditions.push({ departmentId: null });
      }

      // If user explicitly filtered by department
      if (query.departmentId) {
        if (query.departmentId === 'org-wide') {
          andConditions.push({ departmentId: null });
        } else if (query.departmentId === authUser.departmentId) {
          andConditions.push({ departmentId: authUser.departmentId });
        } else {
          // Attempted to view another department: force empty result
          andConditions.push({ id: 'none' });
        }
      }
    }

    // Category filter
    if (query.category && Object.values(DocumentCategory).includes(query.category)) {
      andConditions.push({ category: query.category });
    }

    // Status filter
    if (query.status && Object.values(DocumentStatus).includes(query.status)) {
      andConditions.push({ status: query.status });
    } else {
      if (!query.status) {
        andConditions.push({ status: { not: DocumentStatus.ARCHIVED } });
      }
    }

    // Search filter across title, originalName, and description
    if (query.search && query.search.trim().length > 0) {
      const s = query.search.trim();
      andConditions.push({
        OR: [
          { title: { contains: s, mode: 'insensitive' } },
          { originalName: { contains: s, mode: 'insensitive' } },
          { description: { contains: s, mode: 'insensitive' } },
        ],
      });
    }

    const where: Prisma.DocumentWhereInput = { AND: andConditions };

    const [total, documents] = await Promise.all([
      db.document.count({ where }),
      db.document.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          uploader: {
            select: { id: true, name: true, email: true },
          },
          department: {
            select: { id: true, name: true },
          },
        },
      }),
    ]);

    return {
      documents: documents.map((doc) => this.formatDocument(doc)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Retrieve document by ID with permission verification
   */
  async findById(authUser: AuthUser, documentId: string): Promise<DocumentResponse> {
    const document = await db.document.findFirst({
      where: {
        id: documentId,
        organizationId: authUser.organizationId,
      },
      include: {
        uploader: {
          select: { id: true, name: true, email: true },
        },
        department: {
          select: { id: true, name: true },
        },
      },
    });

    if (!document) {
      throw new AppError('Document not found.', 404);
    }

    // Check department authorization
    if (document.departmentId !== null && authUser.role !== 'ADMIN') {
      if (document.departmentId !== authUser.departmentId) {
        throw new AppError('You do not have permission to view documents from this department.', 403);
      }
    }

    return this.formatDocument(document);
  }

  /**
   * Generates a temporary signed URL (60s expiry) for viewing a document.
   * Enforces role and department authorization.
   */
  async getSignedViewUrl(authUser: AuthUser, documentId: string): Promise<SignedUrlResponse> {
    const document = await db.document.findFirst({
      where: {
        id: documentId,
        organizationId: authUser.organizationId,
      },
      include: {
        uploader: { select: { id: true, name: true, email: true } },
        department: { select: { id: true, name: true } },
      },
    });

    if (!document) {
      throw new AppError('Document not found.', 404);
    }

    // Check department authorization
    if (document.departmentId !== null && authUser.role !== 'ADMIN') {
      if (document.departmentId !== authUser.departmentId) {
        throw new AppError('You do not have permission to view this document.', 403);
      }
    }

    const signedUrl = await createSignedUrl(document.storageKey, 60);

    return {
      signedUrl,
      expiresIn: 60,
      originalName: document.originalName,
      mimeType: document.mimeType,
      document: this.formatDocument(document),
    };
  }

  /**
   * Generates a temporary signed URL (60s expiry) for downloading a document.
   * Instructs Supabase to set Content-Disposition with the original filename.
   */
  async getSignedDownloadUrl(authUser: AuthUser, documentId: string): Promise<SignedUrlResponse> {
    const document = await db.document.findFirst({
      where: {
        id: documentId,
        organizationId: authUser.organizationId,
      },
      include: {
        uploader: { select: { id: true, name: true, email: true } },
        department: { select: { id: true, name: true } },
      },
    });

    if (!document) {
      throw new AppError('Document not found.', 404);
    }

    // Check department authorization
    if (document.departmentId !== null && authUser.role !== 'ADMIN') {
      if (document.departmentId !== authUser.departmentId) {
        throw new AppError('You do not have permission to download this document.', 403);
      }
    }

    const signedUrl = await createSignedUrl(document.storageKey, 60, document.originalName);

    return {
      signedUrl,
      expiresIn: 60,
      originalName: document.originalName,
      mimeType: document.mimeType,
      document: this.formatDocument(document),
    };
  }

  /**
   * Direct binary download stream from Supabase Storage for server-mediated downloads
   */
  async getDownloadBuffer(authUser: AuthUser, documentId: string) {
    const document = await db.document.findFirst({
      where: {
        id: documentId,
        organizationId: authUser.organizationId,
      },
    });

    if (!document) {
      throw new AppError('Document not found.', 404);
    }

    // Check department authorization
    if (document.departmentId !== null && authUser.role !== 'ADMIN') {
      if (document.departmentId !== authUser.departmentId) {
        throw new AppError('You do not have permission to download documents from this department.', 403);
      }
    }

    const buffer = await downloadFromSupabase(document.storageKey);

    return {
      buffer,
      originalName: document.originalName,
      mimeType: document.mimeType,
      fileSize: document.fileSize,
    };
  }

  /**
   * Update permitted document metadata
   */
  async update(
    authUser: AuthUser,
    documentId: string,
    data: UpdateDocumentDto
  ): Promise<DocumentResponse> {
    const existing = await db.document.findFirst({
      where: {
        id: documentId,
        organizationId: authUser.organizationId,
      },
    });

    if (!existing) {
      throw new AppError('Document not found.', 404);
    }

    // Permission check for modifying
    if (authUser.role === 'EMPLOYEE' && existing.uploaderId !== authUser.userId) {
      throw new AppError('Employees can only modify documents they uploaded.', 403);
    }

    if (authUser.role === 'MANAGER') {
      const isDeptDoc = existing.departmentId === authUser.departmentId;
      const isOwnDoc = existing.uploaderId === authUser.userId;
      if (!isDeptDoc && !isOwnDoc) {
        throw new AppError('Managers can only modify documents belonging to their department or uploaded by themselves.', 403);
      }
    }

    const updateData: Prisma.DocumentUpdateInput = {};
    const title = data.title || data.name;
    if (title && title.trim().length > 0) {
      updateData.title = title.trim();
    }

    if (data.description !== undefined) {
      updateData.description = data.description ? data.description.trim() : null;
    }

    if (data.category && Object.values(DocumentCategory).includes(data.category)) {
      updateData.category = data.category;
    }

    const updated = await db.document.update({
      where: { id: documentId },
      data: updateData,
      include: {
        uploader: {
          select: { id: true, name: true, email: true },
        },
        department: {
          select: { id: true, name: true },
        },
      },
    });

    return this.formatDocument(updated);
  }

  /**
   * Archive document
   */
  async archive(authUser: AuthUser, documentId: string): Promise<DocumentResponse> {
    const existing = await db.document.findFirst({
      where: {
        id: documentId,
        organizationId: authUser.organizationId,
      },
    });

    if (!existing) {
      throw new AppError('Document not found.', 404);
    }

    // Archive permissions: Admin, Manager of department, or original uploader
    if (authUser.role === 'EMPLOYEE' && existing.uploaderId !== authUser.userId) {
      throw new AppError('You do not have permission to archive this document.', 403);
    }

    if (authUser.role === 'MANAGER') {
      const isDeptDoc = existing.departmentId === authUser.departmentId;
      const isOwnDoc = existing.uploaderId === authUser.userId;
      if (!isDeptDoc && !isOwnDoc) {
        throw new AppError('You can only archive documents from your department or uploaded by you.', 403);
      }
    }

    const updated = await db.document.update({
      where: { id: documentId },
      data: { status: DocumentStatus.ARCHIVED },
      include: {
        uploader: {
          select: { id: true, name: true, email: true },
        },
        department: {
          select: { id: true, name: true },
        },
      },
    });

    return this.formatDocument(updated);
  }

  /**
   * Delete document: removes from Supabase Storage and deletes database record
   */
  async delete(authUser: AuthUser, documentId: string): Promise<{ message: string; id: string }> {
    const existing = await db.document.findFirst({
      where: {
        id: documentId,
        organizationId: authUser.organizationId,
      },
    });

    if (!existing) {
      throw new AppError('Document not found.', 404);
    }

    // Permission check for deletion
    if (authUser.role === 'EMPLOYEE' && existing.uploaderId !== authUser.userId) {
      throw new AppError('Employees can only delete documents they uploaded.', 403);
    }

    if (authUser.role === 'MANAGER') {
      const isDeptDoc = existing.departmentId === authUser.departmentId;
      const isOwnDoc = existing.uploaderId === authUser.userId;
      if (!isDeptDoc && !isOwnDoc) {
        throw new AppError('Managers can only delete documents from their department or uploaded by themselves.', 403);
      }
    }

    // 1. Delete physical file from Supabase Storage
    try {
      await deleteFromSupabase(existing.storageKey);
    } catch (storageErr: any) {
      console.warn('Supabase storage delete warning:', storageErr?.message || storageErr);
    }

    // 2. Delete database record
    await db.document.delete({
      where: { id: documentId },
    });

    return { message: 'Document deleted successfully.', id: documentId };
  }
}

export const documentsService = new DocumentsService();
