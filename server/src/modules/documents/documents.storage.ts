import crypto from 'crypto';
import path from 'path';
import multer from 'multer';
import { AppError } from '../../middleware/error.middleware';

// 10 MB maximum file size limit
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

// Allowed file extensions and MIME types
export const ALLOWED_EXTENSIONS = ['.pdf', '.docx'] as const;

export const MIME_TYPE_MAP: Record<string, 'pdf' | 'docx'> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  // Common fallback MIME types sometimes sent by browsers
  'application/msword': 'docx',
  'application/octet-stream': 'docx',
};

// Use Multer memory storage so buffers can be validated in-memory and uploaded directly to Supabase
const memoryStorage = multer.memoryStorage();

const fileFilter = (
  _req: Express.Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  const ext = path.extname(file.originalname).toLowerCase();

  if (!ALLOWED_EXTENSIONS.includes(ext as any)) {
    return cb(
      new AppError(
        `Unsupported file extension '${ext}'. Only PDF (.pdf) and DOCX (.docx) documents are permitted.`,
        400
      )
    );
  }

  cb(null, true);
};

export const documentUpload = multer({
  storage: memoryStorage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
  fileFilter,
});

/**
 * Validates file binary signatures (magic bytes) to guarantee the file matches its declared format.
 * - PDF: %PDF- (0x25 0x50 0x44 0x46 0x2D)
 * - DOCX: PK\x03\x04 (0x50 0x4B 0x03 0x04)
 */
export function validateDocumentContent(
  buffer: Buffer,
  originalName: string
): { isValid: boolean; detectedType: 'pdf' | 'docx' | null; error?: string } {
  if (!buffer || buffer.length < 4) {
    return { isValid: false, detectedType: null, error: 'File is empty or too small to be a valid document.' };
  }

  const ext = path.extname(originalName).toLowerCase();

  // Check PDF magic bytes "%PDF-"
  const isPdf =
    buffer.length >= 5 &&
    buffer[0] === 0x25 && // %
    buffer[1] === 0x50 && // P
    buffer[2] === 0x44 && // D
    buffer[3] === 0x46 && // F
    buffer[4] === 0x2d;   // -

  // Check DOCX magic bytes (Standard ZIP header "PK\x03\x04")
  const isZip =
    buffer.length >= 4 &&
    buffer[0] === 0x50 && // P
    buffer[1] === 0x4b && // K
    buffer[2] === 0x03 &&
    buffer[3] === 0x04;

  if (ext === '.pdf') {
    if (!isPdf) {
      return {
        isValid: false,
        detectedType: null,
        error: 'Invalid PDF content. The file does not have a genuine PDF binary signature (%PDF-).',
      };
    }
    return { isValid: true, detectedType: 'pdf' };
  }

  if (ext === '.docx') {
    if (!isZip) {
      return {
        isValid: false,
        detectedType: null,
        error: 'Invalid DOCX content. The file does not have a genuine DOCX/ZIP binary signature.',
      };
    }
    return { isValid: true, detectedType: 'docx' };
  }

  return {
    isValid: false,
    detectedType: null,
    error: `Unsupported document format for file '${originalName}'. Only PDF (.pdf) and DOCX (.docx) are permitted.`,
  };
}

/**
 * Generates collision-resistant safe filename: doc_<uuid>.<ext>
 */
export function generateUniqueFilename(originalName: string): { safeFilename: string; ext: string } {
  const ext = path.extname(originalName).toLowerCase();
  const cleanExt = ext === '.docx' ? '.docx' : '.pdf';
  const uniqueId = crypto.randomUUID();
  const safeFilename = `doc_${uniqueId}${cleanExt}`;
  return { safeFilename, ext: cleanExt };
}

/**
 * Constructs structured Supabase storage path:
 * organizationId/departmentId/unique-file-name.pdf
 * Prevents directory traversal attacks by strictly sanitizing all path components.
 */
export function buildStoragePath(
  organizationId: string,
  departmentId: string | null | undefined,
  safeFilename: string
): string {
  // Sanitize path segments to prevent traversal
  const cleanOrgId = organizationId.replace(/[^a-zA-Z0-9_-]/g, '');
  const cleanDeptId = departmentId
    ? departmentId.replace(/[^a-zA-Z0-9_-]/g, '')
    : 'org-wide';
  const cleanFilename = path.basename(safeFilename);

  return `${cleanOrgId}/${cleanDeptId}/${cleanFilename}`;
}
