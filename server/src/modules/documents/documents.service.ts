import { Prisma, DocumentCategory, DocumentStatus } from '@prisma/client';
import { db } from '../../config/db';
import { AuthUser } from '../../middleware/auth.middleware';
import { AppError } from '../../middleware/error.middleware';
import { canAccessDepartment, getMembershipRole, isPrimaryAdmin } from '../../middleware/department-access';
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
      organizationShareRequested: doc.organizationShareRequested,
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

      if (!canAccessDepartment(authUser, dept.id)) {
        throw new AppError('You are not a member of the target department.', 403);
      }

      targetDepartmentId = dept.id;
    } else {
      if (!isPrimaryAdmin(authUser)) {
        if (!authUser.departmentId) {
          throw new AppError('Select a department you belong to before uploading.', 403);
        }
        targetDepartmentId = authUser.departmentId;
      }
    }

    const requestOrganizationShare = data.requestOrganizationShare === true;
    if (requestOrganizationShare) {
      if (
        isPrimaryAdmin(authUser) ||
        !targetDepartmentId ||
        getMembershipRole(authUser, targetDepartmentId) !== 'MANAGER'
      ) {
        throw new AppError('Only a department Manager can request organization-wide sharing for a department document.', 403);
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
          organizationShareRequested: requestOrganizationShare,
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
    if (isPrimaryAdmin(authUser)) {
      // Admins see all documents in their organization
      if (query.departmentId) {
        if (query.departmentId === 'org-wide') {
          andConditions.push({ departmentId: null });
        } else {
          const department = await db.department.findFirst({
            where: { id: query.departmentId, organizationId: authUser.organizationId },
            select: { id: true },
          });
          if (!department) throw new AppError('Department not found in your organization.', 404);
          andConditions.push({ departmentId: query.departmentId });
        }
      }
    } else {
      if (query.departmentId) {
        if (query.departmentId === 'org-wide') {
          andConditions.push({ departmentId: null });
        } else if (authUser.departmentMemberships.some((item) => item.departmentId === query.departmentId)) {
          andConditions.push({ departmentId: query.departmentId });
        } else {
          throw new AppError('You are not a member of the requested department.', 403);
        }
      } else {
        const departmentIds = authUser.departmentMemberships.map((item) => item.departmentId);
        andConditions.push({
          OR: [{ departmentId: null }, { departmentId: { in: departmentIds } }],
        });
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
    if (!canAccessDepartment(authUser, document.departmentId)) {
      throw new AppError('You do not have permission to view documents from this department.', 403);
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
    if (!canAccessDepartment(authUser, document.departmentId)) {
      throw new AppError('You do not have permission to view this document.', 403);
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
    if (!canAccessDepartment(authUser, document.departmentId)) {
      throw new AppError('You do not have permission to download this document.', 403);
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
    if (!canAccessDepartment(authUser, document.departmentId)) {
      throw new AppError('You do not have permission to download documents from this department.', 403);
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

    if (!canAccessDepartment(authUser, existing.departmentId)) {
      throw new AppError('You do not have permission to modify this document.', 403);
    }
    if (
      !isPrimaryAdmin(authUser) &&
      getMembershipRole(authUser, existing.departmentId || '') !== 'MANAGER' &&
      existing.uploaderId !== authUser.userId
    ) {
      throw new AppError('Only a department Manager or the document uploader can modify this document.', 403);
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

    if (!canAccessDepartment(authUser, existing.departmentId)) {
      throw new AppError('You do not have permission to archive this document.', 403);
    }
    if (
      !isPrimaryAdmin(authUser) &&
      getMembershipRole(authUser, existing.departmentId || '') !== 'MANAGER' &&
      existing.uploaderId !== authUser.userId
    ) {
      throw new AppError('Only a department Manager or the document uploader can archive this document.', 403);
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

    if (!canAccessDepartment(authUser, existing.departmentId)) {
      throw new AppError('You do not have permission to delete this document.', 403);
    }
    if (
      !isPrimaryAdmin(authUser) &&
      getMembershipRole(authUser, existing.departmentId || '') !== 'MANAGER'
    ) {
      throw new AppError('Only the primary Admin or a Manager of this department can permanently delete documents.', 403);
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

  async requestOrganizationShare(authUser: AuthUser, documentId: string): Promise<DocumentResponse> {
    const existing = await db.document.findFirst({
      where: {
        id: documentId,
        organizationId: authUser.organizationId,
      },
    });

    if (!existing) {
      throw new AppError('Document not found.', 404);
    }
    if (
      !existing.departmentId ||
      getMembershipRole(authUser, existing.departmentId) !== 'MANAGER'
    ) {
      throw new AppError('Only a Manager of the document department can request organization-wide sharing.', 403);
    }
    if (existing.organizationShareRequested) {
      throw new AppError('An organization-wide sharing request is already pending.', 409);
    }

    const updated = await db.document.update({
      where: { id: documentId },
      data: { organizationShareRequested: true },
      include: {
        uploader: { select: { id: true, name: true, email: true } },
        department: { select: { id: true, name: true } },
      },
    });

    return this.formatDocument(updated);
  }

  async decideOrganizationShare(
    authUser: AuthUser,
    documentId: string,
    approved: boolean
  ): Promise<DocumentResponse> {
    if (!isPrimaryAdmin(authUser)) {
      throw new AppError('Only the primary Admin can approve or decline organization-wide sharing.', 403);
    }

    const existing = await db.document.findFirst({
      where: {
        id: documentId,
        organizationId: authUser.organizationId,
      },
    });

    if (!existing) {
      throw new AppError('Document not found.', 404);
    }
    if (!existing.organizationShareRequested || !existing.departmentId) {
      throw new AppError('This document has no pending organization-wide sharing request.', 409);
    }

    const updated = await db.document.update({
      where: { id: documentId },
      data: {
        organizationShareRequested: false,
        ...(approved ? { departmentId: null } : {}),
      },
      include: {
        uploader: { select: { id: true, name: true, email: true } },
        department: { select: { id: true, name: true } },
      },
    });

    return this.formatDocument(updated);
  }
}

export const documentsService = new DocumentsService();
