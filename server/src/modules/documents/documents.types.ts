import { DocumentCategory, DocumentStatus } from '@prisma/client';

export interface UploadDocumentDto {
  title?: string;
  name?: string;
  description?: string;
  category?: DocumentCategory;
  departmentId?: string | null;
  requestOrganizationShare?: boolean;
}

export interface UpdateDocumentDto {
  title?: string;
  name?: string;
  description?: string;
  category?: DocumentCategory;
  departmentId?: string | null;
}

export interface DocumentFilterQuery {
  search?: string;
  category?: DocumentCategory;
  status?: DocumentStatus;
  departmentId?: string;
  page?: string | number;
  limit?: string | number;
}

export interface DocumentResponse {
  id: string;
  title: string;
  name: string; // Alias for title
  description: string | null;
  originalName: string;
  storageKey: string;
  filePath: string; // Alias for storageKey (Supabase storage path)
  mimeType: string;
  fileType: string; // Alias for mimeType
  fileSize: number;
  category: DocumentCategory;
  status: DocumentStatus;
  organizationId: string;
  departmentId: string | null;
  organizationShareRequested: boolean;
  departmentName?: string | null;
  uploaderId: string;
  uploadedBy: string; // Alias for uploaderId
  uploaderName?: string;
  uploaderEmail?: string;
  extractedPages?: number | null;
  chunkCount?: number | null;
  processingError?: string | null;
  processedAt?: Date | null;
  hasExtractedText: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaginatedDocumentsResponse {
  documents: DocumentResponse[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface SignedUrlResponse {
  signedUrl: string;
  expiresIn: number;
  originalName?: string;
  mimeType?: string;
  document?: DocumentResponse;
}
