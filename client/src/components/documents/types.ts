export type DocumentCategory =
  | 'POLICY'
  | 'TECHNICAL'
  | 'OPERATIONS'
  | 'TRAINING'
  | 'FINANCIAL'
  | 'GENERAL';

export type DocumentStatus =
  | 'UPLOADED'
  | 'PROCESSING'
  | 'PROCESSED'
  | 'PUBLISHED'
  | 'FAILED'
  | 'ARCHIVED';

export interface DocumentItem {
  id: string;
  title: string;
  description: string | null;
  originalName: string;
  mimeType: string;
  fileSize: number;
  category: DocumentCategory;
  status: DocumentStatus;
  organizationId: string;
  departmentId: string | null;
  organizationShareRequested: boolean;
  departmentName?: string | null;
  uploaderId: string;
  uploaderName?: string;
  uploaderEmail?: string;
  extractedPages?: number | null;
  hasExtractedText: boolean;
  chunkCount?: number | null;
  processingError?: string | null;
  processedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentDetails extends DocumentItem {
  extractedText?: string | null;
}

export interface DocumentChunkItem {
  id: string;
  chunkIndex: number;
  chunkText: string;
  tokenCount?: number | null;
  pageNumber?: number | null;
  startPage?: number | null;
  endPage?: number | null;
  createdAt: string;
}

export interface DocumentChunksResponse {
  documentId: string;
  documentTitle: string;
  originalName: string;
  status: string;
  totalChunks: number;
  chunks: DocumentChunkItem[];
}
