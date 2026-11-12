import { PDFParse, PasswordException, FormatError, InvalidPDFException } from 'pdf-parse';
import mammoth from 'mammoth';
import { cleanText } from './text-cleaner';

export interface ExtractedPageResult {
  pageNumber: number;
  text: string;
}

export interface ExtractedDocumentResult {
  text: string;
  pages: ExtractedPageResult[];
  pageCount: number;
  hasText: boolean;
  isScanned?: boolean;
  error?: string;
}

export class TextExtractorService {
  /**
   * Extracts text and page-by-page content from an in-memory document buffer (PDF or DOCX).
   * Never throws uncaught exceptions; returns structured result with diagnostics.
   */
  async extractDocument(
    buffer: Buffer,
    fileType: 'pdf' | 'docx'
  ): Promise<ExtractedDocumentResult> {
    if (fileType === 'docx') {
      return this.extractFromDocx(buffer);
    }
    return this.extractFromPdf(buffer);
  }

  /**
   * Backward-compatible alias
   */
  async extractText(
    buffer: Buffer,
    fileType: 'pdf' | 'docx'
  ): Promise<ExtractedDocumentResult> {
    return this.extractDocument(buffer, fileType);
  }

  /**
   * Extracts text page-by-page from a PDF buffer, preserving page numbers and detecting scanned/empty pages.
   */
  private async extractFromPdf(buffer: Buffer): Promise<ExtractedDocumentResult> {
    let parser: any = null;
    try {
      parser = new PDFParse({ data: buffer });
      await parser.load();

      const textData = await parser.getText();
      const pageCount =
        textData && typeof textData.total === 'number'
          ? textData.total
          : Array.isArray(textData?.pages)
          ? textData.pages.length
          : 1;

      const extractedPages: ExtractedPageResult[] = [];
      let aggregatedText = '';

      if (Array.isArray(textData?.pages)) {
        for (const p of textData.pages) {
          const pageNum = typeof p.num === 'number' ? p.num : extractedPages.length + 1;
          const cleanedPageText = cleanText(p.text || '');

          extractedPages.push({
            pageNumber: pageNum,
            text: cleanedPageText,
          });

          if (cleanedPageText) {
            aggregatedText += (aggregatedText ? '\n\n' : '') + cleanedPageText;
          }
        }
      } else {
        // Fallback if pages array is not populated
        const singleText = cleanText(textData?.text || '');
        extractedPages.push({ pageNumber: 1, text: singleText });
        aggregatedText = singleText;
      }

      const hasText = aggregatedText.trim().length >= 10;
      const isScanned = !hasText && pageCount > 0;

      return {
        text: aggregatedText,
        pages: extractedPages,
        pageCount,
        hasText,
        isScanned,
        error: isScanned
          ? 'This PDF appears to be a scanned document or image-only file with no extractable text layer. Optical Character Recognition (OCR) is required in a future enhancement to process scanned files.'
          : undefined,
      };
    } catch (err: any) {
      console.warn('PDF extraction notice:', err?.message || err);

      let errorMessage = 'Failed to extract text from PDF document.';
      if (err instanceof PasswordException || err?.name === 'PasswordException' || err?.message?.includes('password')) {
        errorMessage = 'PDF is password-protected. Decryption password required to process document.';
      } else if (err instanceof FormatError || err instanceof InvalidPDFException || err?.message?.includes('Invalid PDF')) {
        errorMessage = 'The file is corrupted or not a valid PDF format.';
      } else if (err?.message) {
        errorMessage = `PDF parsing error: ${err.message}`;
      }

      return {
        text: '',
        pages: [],
        pageCount: 1,
        hasText: false,
        error: errorMessage,
      };
    } finally {
      if (parser && typeof parser.destroy === 'function') {
        try {
          await parser.destroy();
        } catch {
          // ignore cleanup errors
        }
      }
    }
  }

  /**
   * Extracts paragraphs and text from a DOCX buffer in logical reading order.
   */
  private async extractFromDocx(buffer: Buffer): Promise<ExtractedDocumentResult> {
    try {
      const result = await mammoth.extractRawText({ buffer });
      const rawText = cleanText(result.value || '');
      const hasText = rawText.trim().length > 0;

      // Estimate page count for DOCX based on ~500 words per page
      const wordCount = rawText.split(/\s+/).filter(Boolean).length;
      const estimatedPages = Math.max(1, Math.ceil(wordCount / 500));

      const pages: ExtractedPageResult[] = [
        {
          pageNumber: 1,
          text: rawText,
        },
      ];

      return {
        text: rawText,
        pages,
        pageCount: estimatedPages,
        hasText,
        error: !hasText
          ? 'The DOCX document is empty or contains no readable text.'
          : result.messages && result.messages.length > 0
          ? result.messages.map((m: any) => m.message).join('; ')
          : undefined,
      };
    } catch (err: any) {
      console.warn('DOCX extraction notice:', err?.message || err);
      return {
        text: '',
        pages: [],
        pageCount: 1,
        hasText: false,
        error: `DOCX extraction failed: ${err?.message || 'Corrupted or invalid Word document.'}`,
      };
    }
  }
}

export const textExtractorService = new TextExtractorService();
