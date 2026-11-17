export interface EmbeddingResult {
  embedding: number[];
  dimension: number;
}

export type EmbeddingPurpose = 'query' | 'document';

export interface GroundedSourceReference {
  documentId: string;
  documentTitle: string;
  category?: string;
  pageNumber?: number | null;
  startPage?: number | null;
  endPage?: number | null;
  chunkIndex: number;
  similarity: number;
  excerpt: string;
}

export interface RagAnswerResult {
  answer: string;
  hasSufficientEvidence: boolean;
  sources: GroundedSourceReference[];
  confidence: 'HIGH' | 'MEDIUM' | 'LOW' | 'INSUFFICIENT';
  provider: 'gemini' | 'openai';
}

export interface AiProvider {
  name: 'gemini' | 'openai';
  embeddingSpaceId: string;
  generateEmbedding(text: string, purpose: 'query' | 'document'): Promise<number[]>;
  generateAnswer(question: string, contextPassages: GroundedSourceReference[]): Promise<{
    answer: string;
    hasSufficientEvidence: boolean;
  }>;
}
