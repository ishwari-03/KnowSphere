import { cleanText, cleanParagraphs } from './text-cleaner';

export interface DocumentPageContent {
  pageNumber?: number | null;
  text: string;
}

export interface ChunkingOptions {
  chunkSizeWords?: number; // Approximate words per chunk (default: 500)
  chunkOverlapWords?: number; // Words to overlap between adjacent chunks (default: 50)
  minChunkWords?: number; // Minimum words to form a distinct chunk (default: 15)
}

export interface GeneratedChunk {
  chunkIndex: number;
  chunkText: string;
  wordCount: number;
  tokenCount: number;
  pageNumber: number | null;
  startPage: number | null;
  endPage: number | null;
}

interface SentenceItem {
  text: string;
  words: number;
  pageNumber: number | null;
}

export class TextChunkerService {
  private readonly DEFAULT_CHUNK_SIZE = 500;
  private readonly DEFAULT_CHUNK_OVERLAP = 50;
  private readonly DEFAULT_MIN_CHUNK_WORDS = 15;

  /**
   * Splits a paragraph or block of text into meaningful sentences while preserving punctuation.
   */
  private splitIntoSentences(text: string, pageNumber: number | null): SentenceItem[] {
    const cleaned = cleanText(text);
    if (!cleaned) return [];

    // Regex matching sentence terminators (. ? !) followed by whitespace and an uppercase letter, number, or quote
    const rawSentences = cleaned.split(/(?<=[.!?])\s+(?=[A-Z0-9"'])/g);
    const items: SentenceItem[] = [];

    for (const raw of rawSentences) {
      const trimmed = raw.trim();
      if (!trimmed) continue;

      const words = trimmed.split(/\s+/).filter(Boolean);

      // Handle rare case where a single sentence exceeds 600 words without punctuation
      if (words.length > 550) {
        let i = 0;
        while (i < words.length) {
          const slice = words.slice(i, i + 350).join(' ');
          items.push({
            text: slice,
            words: slice.split(/\s+/).filter(Boolean).length,
            pageNumber,
          });
          i += 350;
        }
      } else {
        items.push({
          text: trimmed,
          words: words.length,
          pageNumber,
        });
      }
    }

    return items;
  }

  /**
   * Chunks multi-page document content using sliding window with configurable word count and overlap.
   * Respects paragraph and sentence boundaries, avoiding awkward cuts.
   */
  chunkDocument(
    pages: DocumentPageContent[],
    options?: ChunkingOptions
  ): GeneratedChunk[] {
    const chunkSize = options?.chunkSizeWords ?? this.DEFAULT_CHUNK_SIZE;
    const overlapSize = options?.chunkOverlapWords ?? this.DEFAULT_CHUNK_OVERLAP;
    const minWords = options?.minChunkWords ?? this.DEFAULT_MIN_CHUNK_WORDS;

    // 1. Gather all sentences across all pages, preserving page attribution
    const allSentences: SentenceItem[] = [];

    for (const page of pages) {
      const paragraphs = cleanParagraphs(page.text);
      for (const p of paragraphs) {
        const sentences = this.splitIntoSentences(p, page.pageNumber ?? null);
        allSentences.push(...sentences);
      }
    }

    if (allSentences.length === 0) {
      return [];
    }

    const chunks: GeneratedChunk[] = [];
    let currentBuffer: SentenceItem[] = [];
    let currentWords = 0;

    for (let i = 0; i < allSentences.length; i++) {
      const sentence = allSentences[i];

      // If adding this sentence exceeds chunk size and we already have sufficient content
      if (currentWords + sentence.words > chunkSize && currentWords >= minWords) {
        // Emit chunk
        const chunk = this.createChunkRecord(chunks.length, currentBuffer);
        chunks.push(chunk);

        // Calculate overlap for the next chunk:
        // Collect sentences from the tail of currentBuffer summing to approximately overlapSize
        const overlapBuffer: SentenceItem[] = [];
        let accumulatedOverlap = 0;

        if (overlapSize > 0) {
          for (let j = currentBuffer.length - 1; j >= 0; j--) {
            const prevSent = currentBuffer[j];
            overlapBuffer.unshift(prevSent);
            accumulatedOverlap += prevSent.words;
            if (accumulatedOverlap >= overlapSize) {
              break;
            }
          }
        }

        // Start new buffer with the overlap sentences
        currentBuffer = [...overlapBuffer];
        currentWords = currentBuffer.reduce((sum, s) => sum + s.words, 0);
      }

      currentBuffer.push(sentence);
      currentWords += sentence.words;
    }

    // Flush any remaining sentences in the buffer
    if (currentBuffer.length > 0) {
      const remainingChunkText = currentBuffer.map((s) => s.text).join(' ').trim();
      const lastChunkText = chunks.length > 0 ? chunks[chunks.length - 1].chunkText : '';

      // Avoid creating an identical chunk if the buffer only contains the overlap
      if (remainingChunkText && remainingChunkText !== lastChunkText) {
        // If remaining is very tiny (< minWords) and we already have a previous chunk,
        // we can either append it or emit as final chunk. Emitting ensures full completeness.
        const chunk = this.createChunkRecord(chunks.length, currentBuffer);
        chunks.push(chunk);
      }
    }

    return chunks;
  }

  /**
   * Constructs a typed GeneratedChunk record from a list of sentence items
   */
  private createChunkRecord(
    chunkIndex: number,
    sentences: SentenceItem[]
  ): GeneratedChunk {
    const chunkText = sentences.map((s) => s.text).join(' ').trim();
    const words = chunkText.split(/\s+/).filter(Boolean);
    const wordCount = words.length;

    // Estimate token count (~1.3 tokens per English word)
    const tokenCount = Math.round(wordCount * 1.3);

    // Calculate page span
    const pages = sentences
      .map((s) => s.pageNumber)
      .filter((p): p is number => p !== null && p !== undefined);

    const startPage = pages.length > 0 ? Math.min(...pages) : null;
    const endPage = pages.length > 0 ? Math.max(...pages) : null;
    const pageNumber = startPage === endPage ? startPage : null;

    return {
      chunkIndex,
      chunkText,
      wordCount,
      tokenCount,
      pageNumber,
      startPage,
      endPage,
    };
  }
}

export const textChunkerService = new TextChunkerService();
