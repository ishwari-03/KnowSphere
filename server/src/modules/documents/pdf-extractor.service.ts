import fs from 'fs';
import { textExtractorService, ExtractedDocumentResult } from './text-extractor.service';

export type ExtractedPdfResult = ExtractedDocumentResult;

export class PdfExtractorService {
  /**
   * Extracts text and page count from a PDF file on disk or Buffer.
   * Backward-compatible helper.
   */
  async extractText(source: string | Buffer): Promise<ExtractedPdfResult> {
    try {
      const buffer = typeof source === 'string'
        ? await fs.promises.readFile(source)
        : source;

      return textExtractorService.extractText(buffer, 'pdf');
    } catch (err: any) {
      return {
        text: '',
        pages: [],
        pageCount: null,
        hasText: false,
        error: err?.message || 'Failed to extract text from PDF.',
      };
    }
  }
}

export const pdfExtractorService = new PdfExtractorService();
